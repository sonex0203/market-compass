"use strict";
/* 마켓나침반 서버 — Node.js 표준 라이브러리만 사용 (의존성 없음)
   실행: node server.js  (PORT 환경변수, 기본 3000)
   GEMINI_API_KEY가 있으면 채팅에 Gemini API 사용, 없으면 규칙 기반 응답
   관리자: /admin (ADMIN_PASSWORD 환경변수, 미설정 시 개발용 기본값 + 경고) */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const ADMIN_PASSWORD_EFFECTIVE = ADMIN_PASSWORD || "admin1234"; // 개발용 기본값
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const SESSION_COOKIE = "mc_admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LEAD_STATUSES = ["신규", "상담중", "완료", "보류"];

const DATA_FILES = {
  services: path.join(ROOT, "data", "services.json"),
  prices: path.join(ROOT, "data", "prices.json"),
  media: path.join(ROOT, "data", "media.json"),
  leads: path.join(ROOT, "data", "leads.json"),
  diagnoses: path.join(ROOT, "data", "diagnoses.json"),
};

function readJsonFile(file, fallback){
  try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return v; }
  catch { return fallback; }
}
/* 원자적 쓰기: 임시 파일에 쓰고 rename으로 교체 */
function writeJsonAtomic(file, data){
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + crypto.randomBytes(6).toString("hex");
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

let services = readJsonFile(DATA_FILES.services, []);
let prices = readJsonFile(DATA_FILES.prices, []);
let media = readJsonFile(DATA_FILES.media, []);
if (!Array.isArray(services)) services = [];
if (!Array.isArray(prices)) prices = [];
if (!Array.isArray(media)) media = [];

const readLeads = () => {
  const arr = readJsonFile(DATA_FILES.leads, []);
  return (Array.isArray(arr) ? arr : []).map(l => ({ status: "신규", ...l }));
};
const readDiagnoses = () => {
  const arr = readJsonFile(DATA_FILES.diagnoses, []);
  return Array.isArray(arr) ? arr : [];
};

const MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8",
  ".md":"text/markdown; charset=utf-8", ".png":"image/png", ".jpg":"image/jpeg",
  ".svg":"image/svg+xml", ".ico":"image/x-icon" };

function sendJson(res, status, obj, extraHeaders){
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type":"application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body), ...(extraHeaders || {}) });
  res.end(body);
}
function readBody(req){
  return new Promise((resolve, reject)=>{
    let data=""; req.on("data",c=>{ data+=c; if(data.length>1e6) req.destroy(); });
    req.on("end",()=>{ try{ resolve(data?JSON.parse(data):{}); }catch(e){ reject(e); } });
    req.on("error", reject);
  });
}

/* ---------- 입력 검증 헬퍼 ---------- */
const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max || 200);
const numOrNull = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : undefined; // undefined = 검증 실패
};
const nextId = arr => arr.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;

/* ---------- 관리자 인증 ---------- */
function passwordMatches(input){
  const a = crypto.createHash("sha256").update(String(input || "")).digest();
  const b = crypto.createHash("sha256").update(ADMIN_PASSWORD_EFFECTIVE).digest();
  return crypto.timingSafeEqual(a, b);
}
function signSession(){
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return payload + "." + sig;
}
function parseCookies(req){
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")){
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function isAdmin(req){
  const token = parseCookies(req)[SESSION_COOKIE] || "";
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Date.now(); }
  catch { return false; }
}
const sessionCookie = value =>
  `${SESSION_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS/1000)}`;
const clearCookie = `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;

/* ---------- 매장 진단: 입력 기반 결정적 점수 ---------- */
function hashCode(s){ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; }
function diagnose(name, type){
  const areas=["리뷰","노출","사진","SNS","채널 다양성"];
  const scores=areas.map(a=>({area:a, score:35+(hashCode(name+"|"+type+"|"+a)%61)}));
  const total=Math.round(scores.reduce((s,x)=>s+x.score,0)/scores.length);
  const grade= total>=85?"A":total>=70?"B":total>=55?"C":total>=40?"D":"E";
  const weak=scores.filter(s=>s.score<55).map(s=>s.area);
  const best=scores.reduce((a,b)=>a.score>b.score?a:b).area;
  const comment=`'${name}'의 강점은 ${best} 영역이에요. ` +
    (weak.length ? `${weak.join(", ")} 영역부터 보완하면 전체 점수가 빠르게 오를 수 있어요.`
                 : "전 영역이 고르게 갖춰져 있어요. 광고 테스트로 노출을 넓혀보세요.");
  return { name, type, total, grade, scores, weak, comment,
           sample:true, note:"입력값으로 생성한 샘플 점수이며 실제 매장 데이터가 아닙니다." };
}
function recordDiagnosis(result){
  const arr = readDiagnoses();
  arr.push({ id: Date.now().toString(36) + crypto.randomBytes(3).toString("hex"),
             name: result.name, type: result.type, total: result.total, grade: result.grade,
             at: new Date().toISOString() });
  writeJsonAtomic(DATA_FILES.diagnoses, arr.slice(-1000));
}

/* ---------- 채팅 규칙 엔진 ---------- */
function ruleReply(message, slots){
  const t=String(message||"").trim();
  slots = Object.assign({stage:"start",name:"",goal:"",budget:""}, slots||{});
  if(/진단/.test(t)) return {reply:"좋아요. 먼저 사업명(매장명 또는 브랜드명)을 알려주세요. 왼쪽 '매장 진단' 메뉴에서 샘플 리포트도 바로 볼 수 있어요.",stage:"name",slots};
  if(/가격|비용|얼마/.test(t)) return {reply:"가격표 메뉴에서 공개가와 견적형을 나눠 볼 수 있어요. 대략의 월 예산을 알려주시면 맞는 조합을 골라드릴게요.",stage:"budget",slots};
  if(/ppl|방송|섭외|인플루언서/i.test(t)) return {reply:"방송·PPL 섭외 메뉴에서 매체별 단가 범위를 확인할 수 있어요. 희망 매체와 예산을 알려주시면 추천 신청을 도와드릴게요.",stage:"budget",slots};
  if(slots.stage==="name"){ slots.name=t;
    return {reply:`'${t}' 확인했어요. 이번 마케팅으로 이루고 싶은 목표는 무엇인가요? (예: 신규 손님 늘리기, 상품 순위 올리기)`,stage:"goal",slots}; }
  if(slots.stage==="goal"){ slots.goal=t;
    return {reply:"목표 접수했어요. 월 예산은 어느 정도로 생각하세요? (예: 30만 원, 100만 원)",stage:"budget",slots}; }
  if(slots.stage==="budget"){ slots.budget=t;
    return {reply:`정리해 드릴게요.\n· 사업: ${slots.name||"(미입력)"}\n· 목표: ${slots.goal||"(미입력)"}\n· 예산: ${t}\n추천 순서: ① 무료 AI 진단으로 우선순위 확인 ② 플레이스/상세페이지 기본 정비 ③ 남은 예산으로 지역·SNS 광고 테스트. 전체 서비스 메뉴에서 각 항목을 눌러 상담을 이어갈 수 있어요.`,stage:"done",slots}; }
  return {reply:"좋아요. 맞춤으로 안내하려면 사업명부터 알려주세요. 예시 질문을 눌러 시작해도 돼요.",stage:"name",slots};
}

/* ---------- Gemini API (키가 있을 때만) ---------- */
async function geminiReply(message, biz, slots, history){
  const system = "당신은 '마켓나침반'의 마케팅 에이전트 '나침'입니다. 한국어로 짧고 실용적으로 답하세요. " +
    "사업 유형: " + (biz||"offline") + ". 현재 수집된 정보: " + JSON.stringify(slots||{}) +
    ". 부족한 정보(사업명, 목표, 예산)가 있으면 한 번에 하나씩 물어보세요. 가격을 지어내지 마세요.";
  const contents = [];
  for(const m of (history||[]).slice(-8)){
    if(!m || !m.text || m.text==="생각 중") continue;
    contents.push({ role: m.role==="user" ? "user" : "model", parts:[{text:String(m.text)}] });
  }
  contents.push({ role:"user", parts:[{text:String(message)}] });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, { method:"POST",
    headers:{ "Content-Type":"application/json", "x-goog-api-key": GEMINI_API_KEY },
    body: JSON.stringify({ systemInstruction:{parts:[{text:system}]}, contents }) });
  if(!res.ok) throw new Error("Gemini API "+res.status);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("").trim();
  if(!text) throw new Error("Gemini 빈 응답");
  return text;
}

/* ---------- 리드 저장 ---------- */
function saveLead(lead){
  const arr = readLeads();
  const record = { id: Date.now().toString(36) + crypto.randomBytes(3).toString("hex"),
                   receivedAt: new Date().toISOString(), status: "신규", ...lead };
  if (!LEAD_STATUSES.includes(record.status)) record.status = "신규";
  arr.push(record);
  writeJsonAtomic(DATA_FILES.leads, arr);
  return record;
}

/* ---------- 관리자 CRUD 검증 ---------- */
const BIZ_TYPES = ["offline", "online", "startup"];
function validateService(body, base){
  const title = str(body.title, 80), category = str(body.category, 40);
  if (!title || !category) return { error: "제목과 카테고리는 필수입니다." };
  const biz = Array.isArray(body.biz) ? body.biz.filter(b => BIZ_TYPES.includes(b)) : (base?.biz || []);
  if (!biz.length) return { error: "사업 유형을 하나 이상 선택하세요." };
  const badges = Array.isArray(body.badges)
    ? body.badges.map(b => str(b, 12)).filter(Boolean).slice(0, 4) : [];
  return { value: { icon: str(body.icon, 8) || "🧭", title, desc: str(body.desc, 200),
                    category, biz, badges } };
}
function validatePrice(body){
  const title = str(body.title, 80), category = str(body.category, 40);
  const type = ["free", "fixed", "quote"].includes(body.type) ? body.type : null;
  if (!title || !category || !type) return { error: "제목·카테고리·유형(free/fixed/quote)은 필수입니다." };
  const price = numOrNull(body.price), listPrice = numOrNull(body.listPrice);
  if (price === undefined || listPrice === undefined) return { error: "가격은 0 이상의 숫자여야 합니다." };
  if (type === "fixed" && price === null) return { error: "공개가 유형은 가격이 필요합니다." };
  return { value: { title, category, type,
                    price: type === "free" ? 0 : price, listPrice } };
}
function validateMedia(body){
  const title = str(body.title, 80), type = str(body.type, 20);
  if (!title || !type) return { error: "제목과 매체 유형은 필수입니다." };
  return { value: { icon: str(body.icon, 8) || "📺", title, type,
                    priceRange: str(body.priceRange, 40), desc: str(body.desc, 200) } };
}
const COLLECTIONS = {
  services: { get: () => services, set: v => { services = v; }, validate: validateService },
  prices:   { get: () => prices,   set: v => { prices = v; },   validate: validatePrice },
  media:    { get: () => media,    set: v => { media = v; },    validate: validateMedia },
};

/* ---------- 관리자 API ---------- */
async function handleAdmin(req, res, url, p){
  if (p === "/api/admin/login" && req.method === "POST"){
    const body = await readBody(req);
    if (!passwordMatches(body.password))
      return sendJson(res, 401, { error: "비밀번호가 올바르지 않습니다." });
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(signSession()) });
  }
  if (p === "/api/admin/logout" && req.method === "POST")
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": clearCookie });
  if (!isAdmin(req)) return sendJson(res, 401, { error: "관리자 로그인이 필요합니다." });

  if (p === "/api/admin/stats" && req.method === "GET"){
    const leads = readLeads(), diagnoses = readDiagnoses();
    const byStatus = Object.fromEntries(LEAD_STATUSES.map(s => [s, 0]));
    for (const l of leads) if (byStatus[l.status] !== undefined) byStatus[l.status]++;
    return sendJson(res, 200, {
      leads: { total: leads.length, byStatus, recent: leads.slice(-5).reverse() },
      services: services.length, prices: prices.length, media: media.length,
      diagnoses: { total: diagnoses.length,
                   avgScore: diagnoses.length
                     ? Math.round(diagnoses.reduce((s, d) => s + (d.total || 0), 0) / diagnoses.length)
                     : null,
                   recent: diagnoses.slice(-5).reverse() },
    });
  }
  if (p === "/api/admin/leads" && req.method === "GET"){
    const status = url.searchParams.get("status");
    const leads = readLeads().filter(l => !status || l.status === status);
    return sendJson(res, 200, { leads: leads.slice().reverse() });
  }
  if (p === "/api/admin/leads" && (req.method === "PATCH" || req.method === "DELETE")){
    const body = await readBody(req);
    const id = str(body.id, 64);
    const leads = readLeads();
    const idx = leads.findIndex(l => String(l.id) === id);
    if (idx < 0) return sendJson(res, 404, { error: "리드를 찾을 수 없습니다." });
    if (req.method === "DELETE"){
      leads.splice(idx, 1);
      writeJsonAtomic(DATA_FILES.leads, leads);
      return sendJson(res, 200, { ok: true });
    }
    if (!LEAD_STATUSES.includes(body.status))
      return sendJson(res, 400, { error: "상태는 신규/상담중/완료/보류 중 하나여야 합니다." });
    leads[idx] = { ...leads[idx], status: body.status, updatedAt: new Date().toISOString() };
    writeJsonAtomic(DATA_FILES.leads, leads);
    return sendJson(res, 200, { ok: true, lead: leads[idx] });
  }

  const m = p.match(/^\/api\/admin\/(services|prices|media)$/);
  if (m){
    const col = COLLECTIONS[m[1]];
    if (req.method === "GET") return sendJson(res, 200, { [m[1]]: col.get() });
    const body = await readBody(req);
    const arr = col.get().slice();
    if (req.method === "POST"){
      const { value, error } = col.validate(body);
      if (error) return sendJson(res, 400, { error });
      const item = { id: nextId(arr), ...value };
      arr.push(item); col.set(arr); writeJsonAtomic(DATA_FILES[m[1]], arr);
      return sendJson(res, 201, { ok: true, item });
    }
    if (req.method === "PUT"){
      const idx = arr.findIndex(x => Number(x.id) === Number(body.id));
      if (idx < 0) return sendJson(res, 404, { error: "항목을 찾을 수 없습니다." });
      const { value, error } = col.validate(body, arr[idx]);
      if (error) return sendJson(res, 400, { error });
      arr[idx] = { id: arr[idx].id, ...value };
      col.set(arr); writeJsonAtomic(DATA_FILES[m[1]], arr);
      return sendJson(res, 200, { ok: true, item: arr[idx] });
    }
    if (req.method === "DELETE"){
      const idx = arr.findIndex(x => Number(x.id) === Number(body.id));
      if (idx < 0) return sendJson(res, 404, { error: "항목을 찾을 수 없습니다." });
      arr.splice(idx, 1); col.set(arr); writeJsonAtomic(DATA_FILES[m[1]], arr);
      return sendJson(res, 200, { ok: true });
    }
  }
  return sendJson(res, 404, { error: "없는 관리자 API입니다." });
}

/* ---------- 라우팅 ---------- */
const server = http.createServer(async (req,res)=>{
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  try{
    if(p.startsWith("/api/admin/")) return await handleAdmin(req, res, url, p);
    if(p==="/api/health") return sendJson(res,200,{ok:true,gemini:!!GEMINI_API_KEY});
    if(p==="/api/services" && req.method==="GET"){
      const q=url.searchParams.get("q")||"", biz=url.searchParams.get("biz"), cat=url.searchParams.get("category");
      const list=services.filter(s=>(!biz||s.biz.includes(biz))&&(!cat||s.category===cat)&&(!q||(s.title+s.desc+s.category).includes(q)));
      return sendJson(res,200,{services:list});
    }
    if(p==="/api/prices" && req.method==="GET"){
      const cat=url.searchParams.get("category");
      return sendJson(res,200,{prices: prices.filter(x=>!cat||x.category===cat)});
    }
    if(p==="/api/media" && req.method==="GET"){
      const type=url.searchParams.get("type");
      return sendJson(res,200,{media: media.filter(x=>!type||x.type===type)});
    }
    if((p==="/api/diagnosis" || p==="/api/diagnose") && req.method==="POST"){
      const body=await readBody(req);
      const name=str(body.name, 80), type=str(body.type, 40) || "기타";
      if(!name) return sendJson(res,400,{error:"매장명을 입력하세요."});
      const result = diagnose(name, type);
      try { recordDiagnosis(result); } catch(e) { /* 기록 실패해도 결과는 반환 */ }
      return sendJson(res,200,result);
    }
    if(p==="/api/leads" && req.method==="POST"){
      const body=await readBody(req);
      if(!str(body.contact, 100)) return sendJson(res,400,{error:"연락처가 필요합니다."});
      const lead = {};
      for (const k of ["kind","contact","name","media","budget","schedule","message","service","biz"])
        if (body[k] !== undefined) lead[k] = str(body[k], 500);
      const record=saveLead(lead);
      return sendJson(res,201,{ok:true,id:record.id});
    }
    if(p==="/api/chat" && req.method==="POST"){
      const body=await readBody(req);
      const message=String(body.message||"").trim();
      if(!message) return sendJson(res,400,{error:"메시지가 비어 있습니다."});
      const ruled=ruleReply(message, body.slots);
      ruled.slots.stage=ruled.stage;
      if(GEMINI_API_KEY){
        try{
          const reply=await geminiReply(message, body.biz, ruled.slots, body.messages);
          return sendJson(res,200,{reply,stage:ruled.stage,slots:ruled.slots,engine:"gemini"});
        }catch(e){ /* 폴백 */ }
      }
      return sendJson(res,200,{...ruled,engine:"rule"});
    }
    if(p.startsWith("/api/")) return sendJson(res,404,{error:"없는 API입니다."});

    /* 정적 파일 */
    let file = p==="/" ? "/index.html" : p==="/admin" ? "/admin.html" : decodeURIComponent(p);
    const full = path.normalize(path.join(ROOT,file));
    if(!full.startsWith(ROOT) || full.startsWith(path.join(ROOT, "data") + path.sep))
      { res.writeHead(403); return res.end("Forbidden"); }
    fs.readFile(full,(err,data)=>{
      if(err){ res.writeHead(404,{"Content-Type":"text/plain; charset=utf-8"}); return res.end("Not Found"); }
      res.writeHead(200,{"Content-Type":MIME[path.extname(full)]||"application/octet-stream"});
      res.end(data);
    });
  }catch(e){
    sendJson(res,500,{error:"서버 오류",detail:String(e.message||e)});
  }
});
server.listen(PORT,()=>{
  console.log(`마켓나침반 실행 중: http://localhost:${PORT} (Gemini ${GEMINI_API_KEY?"연결됨":"미연결-규칙 기반"})`);
  console.log(`관리자 페이지: http://localhost:${PORT}/admin`);
  if(!ADMIN_PASSWORD)
    console.warn("⚠️  ADMIN_PASSWORD 환경변수가 없어 개발용 기본 비밀번호(admin1234)를 사용 중입니다. 배포 전 반드시 설정하세요.");
});
