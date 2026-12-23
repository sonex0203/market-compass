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
const { createPaymentGateway } = require("./payment");
const { createDataSources, buildRealDiagnosis } = require("./data-sources");

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const ADMIN_PASSWORD_EFFECTIVE = ADMIN_PASSWORD || "admin1234"; // 개발용 기본값
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const SESSION_COOKIE = "mc_admin";
const USER_COOKIE = "mc_user";
const USER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ORDER_STATUSES = ["주문접수", "결제대기", "결제완료", "진행중", "완료", "취소"];
const SIGNUP_POINT = 1000;
const POINT_EARN_RATE = 0.01; // 결제액 1% 적립
const paymentGateway = createPaymentGateway(process.env);
const dataSources = createDataSources(process.env,
  { cacheFile: path.join(ROOT, "data", "cache.json") });
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LEAD_STATUSES = ["신규", "상담중", "완료", "보류"];

const DATA_FILES = {
  services: path.join(ROOT, "data", "services.json"),
  prices: path.join(ROOT, "data", "prices.json"),
  media: path.join(ROOT, "data", "media.json"),
  leads: path.join(ROOT, "data", "leads.json"),
  diagnoses: path.join(ROOT, "data", "diagnoses.json"),
  conversations: path.join(ROOT, "data", "conversations.json"),
  users: path.join(ROOT, "data", "users.json"),
  orders: path.join(ROOT, "data", "orders.json"),
  points: path.join(ROOT, "data", "points.json"),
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
  const payload = Buffer.from(JSON.stringify({ type: "admin", exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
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
  try { const d = JSON.parse(Buffer.from(payload, "base64url").toString());
        return d.type === "admin" && d.exp > Date.now(); }
  catch { return false; }
}
const sessionCookie = value =>
  `${SESSION_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS/1000)}`;
const clearCookie = `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;

/* ---------- 회원 / 주문 / 포인트 ---------- */
const readUsers = () => { const a = readJsonFile(DATA_FILES.users, []); return Array.isArray(a) ? a : []; };
const readOrders = () => { const a = readJsonFile(DATA_FILES.orders, []); return Array.isArray(a) ? a : []; };
const readPoints = () => { const a = readJsonFile(DATA_FILES.points, []); return Array.isArray(a) ? a : []; };
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
const normalizeEmail = v => String(v || "").trim().toLowerCase();

function hashPassword(password){
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return { salt, hash, algo: "scrypt", N: 16384, r: 8, p: 1 };
}
function verifyPassword(password, stored){
  if (!stored || !stored.salt || !stored.hash) return false;
  const calc = crypto.scryptSync(String(password), stored.salt, 64,
    { N: stored.N || 16384, r: stored.r || 8, p: stored.p || 1 });
  const expected = Buffer.from(stored.hash, "hex");
  return calc.length === expected.length && crypto.timingSafeEqual(calc, expected);
}
function signUserSession(userId){
  const payload = Buffer.from(JSON.stringify(
    { type: "user", uid: userId, exp: Date.now() + USER_SESSION_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update("user:" + payload).digest("base64url");
  return payload + "." + sig;
}
const userCookie = value =>
  `${USER_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(USER_SESSION_TTL_MS/1000)}`;
const clearUserCookie = `${USER_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
function currentUser(req){
  const token = parseCookies(req)[USER_COOKIE] || "";
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update("user:" + payload).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (d.type !== "user" || d.exp <= Date.now()) return null;
    return readUsers().find(u => u.id === d.uid) || null;
  } catch { return null; }
}
const publicUser = u => ({ id: u.id, email: u.email, name: u.name || "",
  bizName: u.bizName || "", bizType: u.bizType || "offline", createdAt: u.createdAt });

function pointBalance(userId){
  return readPoints().filter(x => x.userId === userId)
    .reduce((sum, x) => sum + (Number(x.amount) || 0), 0);
}
function addPoint(userId, amount, reason, orderId){
  const arr = readPoints();
  const balanceAfter = arr.filter(x => x.userId === userId)
    .reduce((sum, x) => sum + (Number(x.amount) || 0), 0) + amount;
  const entry = { id: crypto.randomBytes(8).toString("hex"), userId, amount,
                  balanceAfter, reason, orderId: orderId || null, at: new Date().toISOString() };
  arr.push(entry); writeJsonAtomic(DATA_FILES.points, arr);
  return entry;
}
function setOrderStatus(order, status, by){
  order.status = status;
  order.updatedAt = new Date().toISOString();
  order.history = order.history || [];
  order.history.push({ status, by: by || "system", at: order.updatedAt });
}
/* 취소 시 포인트 반환/적립 회수 (중복 방지 플래그) */
function settleOrderPointsOnCancel(order){
  if (order.pointsUsed > 0 && !order.pointsRefunded){
    addPoint(order.userId, order.pointsUsed, "주문 취소 포인트 반환", order.id);
    order.pointsRefunded = true;
  }
  if (order.pointsEarned > 0 && !order.pointsEarnRevoked){
    addPoint(order.userId, -order.pointsEarned, "주문 취소 적립 회수", order.id);
    order.pointsEarnRevoked = true;
  }
}
function earnPointsForOrder(order){
  if (order.pointsEarned > 0 || order.totalAmount <= 0) return;
  const earn = Math.floor(order.totalAmount * POINT_EARN_RATE);
  if (earn > 0){ addPoint(order.userId, earn, "결제 적립 1%", order.id); order.pointsEarned = earn; }
}
const publicOrder = o => o; // 주문에는 민감정보 없음 (결제 키는 paymentKey만 보관)


/* ---------- 매장 진단: 입력 기반 결정적 점수 ---------- */
function hashCode(s){ let h=2166136261; for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,16777619);} return h>>>0; }
function diagnoseSample(name, type){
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

/* 실데이터 진단: 키가 있으면 네이버·카카오 조회 결과를 반영하고,
   전부 실패/미설정이면 샘플 점수로 폴백합니다 (sample:true + 사유 표시). */
async function diagnoseSmart(name, type, opts){
  opts = opts || {};
  const sample = diagnoseSample(name, type);
  if (!dataSources.status().anyConfigured) return sample;
  const wantShopping = opts.biz === "online" || /쇼핑|셀러|스토어/.test(type || "");
  const [local, blog, kakao, shopping] = await Promise.all([
    dataSources.searchLocal(name, 5),
    dataSources.searchBlog(name, 5),
    dataSources.searchKakao(name, 5),
    wantShopping ? dataSources.searchShopping(name, 10) : Promise.resolve(null),
  ]);
  const real = buildRealDiagnosis({ name, type, candidate: opts.candidate || null,
    local, blog, kakao, shopping, sampleScores: sample.scores });
  if (real) return real;
  return { ...sample, fallbackReason: "실데이터 조회에 실패해 샘플 점수로 대체했습니다.",
           sources: [local, blog, kakao, shopping].filter(Boolean)
             .map(r => dataSources.sourceSummary(r)),
           checkedAt: new Date().toISOString() };
}

/* ---------- 대화 세션 저장소 (메모리 + 파일 기록) ---------- */
const BIZ_LABELS = { offline:"오프라인 매장", online:"온라인 셀러", startup:"스타트업·기업" };
let conversations = (() => {
  const arr = readJsonFile(DATA_FILES.conversations, []);
  return Array.isArray(arr) ? arr : [];
})();
const convById = new Map(conversations.map(c => [c.id, c]));
function persistConversations(){
  conversations = conversations.slice(-200);
  try { writeJsonAtomic(DATA_FILES.conversations, conversations); } catch(e) { /* 기록 실패해도 대화는 계속 */ }
}
function newSlots(){ return { stage:"start", name:"", goal:"", budget:"", budgetAmount:null,
  contact:"", selectedService:"", pending:"", diagType:"" }; }
function createConversation(biz){
  const conv = { id: crypto.randomBytes(16).toString("hex"),
    biz: BIZ_LABELS[biz] ? biz : "offline", slots: newSlots(), messages: [],
    leadId: null, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  conversations.push(conv); convById.set(conv.id, conv); persistConversations();
  return conv;
}
function getConversation(id, biz){
  if (id && /^[a-f0-9]{32}$/.test(String(id)) && convById.has(String(id)))
    return convById.get(String(id));
  return createConversation(biz);
}
function pushMessage(conv, role, text, extra){
  conv.messages.push({ role, text, at: new Date().toISOString(), ...(extra || {}) });
  conv.messages = conv.messages.slice(-100);
  conv.updatedAt = new Date().toISOString();
}

/* ---------- 예산 파싱 / 연락처 검증 ---------- */
function parseBudget(text){
  const t = String(text || "").replace(/,/g, "");
  const range = t.match(/(\d+(?:\.\d+)?)\s*만\s*(?:원)?\s*[~\-–]\s*(\d+(?:\.\d+)?)\s*만/);
  if (range) return Math.round(parseFloat(range[2]) * 10000);
  const man = t.match(/(\d+(?:\.\d+)?)\s*만\s*원?/);
  if (man) return Math.round(parseFloat(man[1]) * 10000);
  const wonM = t.match(/(\d{4,})\s*원/);
  if (wonM) return parseInt(wonM[1], 10);
  if (/무료|0원|없/.test(t)) return 0;
  return null;
}
const validContact = v => {
  const t = String(v || "").trim();
  return /^01[016789]-?\d{3,4}-?\d{4}$/.test(t) ||
         /^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(t) ||
         /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t);
};
const fmtWon = n => n == null ? "" : Number(n).toLocaleString("ko-KR") + "원";

/* ---------- 서비스 추천 엔진 ---------- */
const INTENT_KEYWORDS = [
  [/리뷰/, ["리뷰 관리 코칭"]], [/플레이스|네이버.*순위|순위.*올/, ["플레이스 최적화","플레이스 광고 세팅","상품 순위 진단"]],
  [/사진|촬영/, ["매장 사진 촬영"]], [/숏폼|릴스|틱톡|영상/, ["숏폼 영상 제작","SNS 광고 운영"]],
  [/상세페이지/, ["상세페이지 제작"]], [/홈페이지|웹사이트|랜딩/, ["홈페이지 제작"]],
  [/챗봇|자동응답|문의.*자동/, ["AI 챗봇 구축"]], [/보도자료|언론|기사/, ["보도자료 배포"]],
  [/인플루언서|크리에이터/, ["인플루언서 마케팅"]], [/ppl|방송/i, ["방송 PPL"]],
  [/연예인|섭외/, ["연예인 섭외","인플루언서 마케팅"]], [/라디오/, ["라디오 광고"]],
  [/검색\s*광고|키워드\s*광고/, ["검색 광고 대행"]], [/sns|인스타|소셜/i, ["SNS 광고 운영"]],
  [/지역|동네|근처|상권/, ["지역 커뮤니티 홍보","상권 분석 리포트","플레이스 광고 세팅"]],
  [/상권|입지/, ["상권 분석 리포트"]], [/키워드|검색량/, ["키워드 도구"]],
  [/ai.*추천|추천.*노출|geo/i, ["AI 추천 노출 점검"]], [/손익|마진|객단가/, ["손익 시뮬레이터"]],
  [/광고비|예산.*계산/, ["광고비 계산기"]], [/가이드|방법|노하우/, ["마케팅 가이드"]],
  [/손님|고객.*늘|방문|유입|매출/, ["플레이스 최적화","SNS 광고 운영","지역 커뮤니티 홍보","검색 광고 대행"]],
  [/브랜드|런칭|인지도|알리/, ["보도자료 배포","인플루언서 마케팅","방송 PPL","AI 추천 노출 점검"]],
  [/판매|주문|전환|구매/, ["상세페이지 제작","검색 광고 대행","숏폼 영상 제작"]],
];
const WEAK_AREA_SERVICES = {
  "리뷰": ["리뷰 관리 코칭"], "노출": ["플레이스 최적화","플레이스 광고 세팅","AI 추천 노출 점검"],
  "사진": ["매장 사진 촬영","플레이스 최적화"], "SNS": ["SNS 광고 운영","숏폼 영상 제작","인플루언서 마케팅"],
  "채널 다양성": ["지역 커뮤니티 홍보","홈페이지 제작","AI 챗봇 구축"],
};
function priceForService(service){
  const norm = s => String(s).replace(/\s|\(.*?\)/g, "");
  return prices.find(p => p.title === service.title) ||
         prices.find(p => norm(p.title).startsWith(norm(service.title))) ||
         prices.find(p => norm(service.title).startsWith(norm(p.title))) || null;
}
function priceLabel(p){
  if (!p) return "상담 후 견적";
  if (p.type === "free") return "무료";
  if (p.type === "quote") return "견적형 · 상담 후 확정";
  return fmtWon(p.price) + " (부가세 포함)";
}
function recommendServices({ biz, goal, budgetAmount, text, weakAreas, limit }){
  const hay = [goal || "", text || ""].join(" ");
  const intentTitles = new Map();
  for (const [re, titles] of INTENT_KEYWORDS)
    if (re.test(hay)) titles.forEach((t, i) => intentTitles.set(t, Math.max(intentTitles.get(t) || 0, 40 - i * 6)));
  const weakTitles = new Map();
  for (const area of weakAreas || [])
    (WEAK_AREA_SERVICES[area] || []).forEach((t, i) => weakTitles.set(t, Math.max(weakTitles.get(t) || 0, 38 - i * 6)));
  return services.map(s => {
    let score = 0; const reasons = [];
    if (biz && s.biz.includes(biz)) { score += 25; reasons.push((BIZ_LABELS[biz] || biz) + "에 맞는 서비스"); }
    else if (biz) score -= 30;
    if (intentTitles.has(s.title)) { score += intentTitles.get(s.title); reasons.push("말씀하신 목표·키워드와 직접 연결"); }
    if (weakTitles.has(s.title)) { score += weakTitles.get(s.title); reasons.push("진단 약점 영역 보완"); }
    for (const w of hay.split(/\s+/).filter(w => w.length >= 2))
      if ((s.title + s.desc + s.category).includes(w)) score += 4;
    const p = priceForService(s);
    if (budgetAmount != null && p){
      if (p.type === "free") { score += 12; reasons.push("무료로 시작 가능"); }
      else if (p.type === "fixed" && p.price <= budgetAmount) { score += 15; reasons.push("예산 " + fmtWon(budgetAmount) + " 안"); }
      else if (p.type === "fixed") score -= 12;
    }
    if ((s.badges || []).includes("무료")) score += 5;
    if ((s.badges || []).includes("NEW")) score += 3;
    if (!reasons.length) reasons.push(s.category + " 영역 기본 정비");
    return { serviceId: s.id, icon: s.icon, title: s.title, desc: s.desc, category: s.category,
             price: p ? p.price : null, priceType: p ? p.type : "quote",
             priceLabel: priceLabel(p), score, reason: reasons.slice(0, 2).join(" · ") };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit || 3);
}
function buildQuote(recommendations, budgetAmount){
  const items = []; let total = 0;
  for (const r of recommendations){
    if (r.priceType === "quote") { items.push({ ...r, included: false, note: "견적형 — 상담 후 확정" }); continue; }
    if (budgetAmount == null || total + (r.price || 0) <= budgetAmount){
      total += r.price || 0; items.push({ ...r, included: true });
    } else items.push({ ...r, included: false, note: "예산 초과로 제외" });
  }
  return { type: "quote", budgetAmount, items, total,
           remaining: budgetAmount == null ? null : budgetAmount - total,
           rangeLabel: total ? fmtWon(total) + " ~ " + fmtWon(Math.round(total * 1.2 / 1000) * 1000) + " 예상 (견적형 제외, 부가세 포함)"
                             : "공개가 항목 없음 — 견적 상담 필요" };
}
const QUICK = {
  goal: ["신규 손님 늘리기", "상품 순위 올리기", "브랜드 알리기", "매출·전환 늘리기"],
  budget: ["30만 원 이하", "30만~50만 원", "50만~100만 원", "100만 원 이상"],
  afterRecommend: ["상담 신청하기", "매장 진단 받아보기", "다른 서비스 보기"],
  yesNo: ["네, 신청할게요", "아니요, 더 볼게요"],
  done: ["새 대화 시작", "다른 서비스 보기"],
};

/* ---------- 채팅 규칙 엔진 (단계 흐름 + 카드) ---------- */
async function chatReply(conv, message){
  const t = String(message || "").trim();
  const slots = conv.slots;
  const biz = conv.biz;
  const out = (reply, stage, cards, quickReplies) => {
    if (stage) slots.stage = stage;
    return { reply, stage: slots.stage, slots: { ...slots },
             cards: cards || [], quickReplies: quickReplies || [] };
  };
  const recommendOut = (intro, weakAreas) => {
    const recs = recommendServices({ biz, goal: slots.goal, budgetAmount: slots.budgetAmount,
                                     text: t, weakAreas, limit: 3 });
    const cards = [{ type: "recommendations", title: "맞춤 추천 서비스", items: recs }];
    if (slots.budgetAmount != null) cards.push(buildQuote(recs, slots.budgetAmount));
    return out(intro, "recommend", cards, QUICK.afterRecommend);
  };
  const runDiagnosis = async name => {
    const type = slots.diagType || (biz === "offline" ? "소매·상점" : "기타");
    const result = await diagnoseSmart(name, type, { biz });
    try { recordDiagnosis(result); } catch(e) {}
    slots.name = name;
    const recs = recommendServices({ biz, goal: slots.goal, budgetAmount: slots.budgetAmount,
                                     text: "", weakAreas: result.weak, limit: 3 });
    return out(`'${name}' ${result.sample ? "샘플 " : ""}진단 결과예요. 종합 ${result.total}점(${result.grade}등급)` +
      (result.weak.length ? `, 약점은 ${result.weak.join(", ")} 영역이에요.` : "으로 전 영역이 고른 편이에요.") +
      " 약점을 보완할 서비스도 함께 골라봤어요.",
      "recommend",
      [{ ...result, type: "diagnosis", diagType: result.type }, { type: "recommendations", title: "약점 보완 추천", items: recs }],
      QUICK.afterRecommend);
  };

  /* 새 대화 / 초기화 */
  if (/^(새 대화|처음부터|초기화)/.test(t)){
    conv.slots = newSlots();
    return out("새 대화를 시작해요. 사업명(매장명 또는 브랜드명)부터 알려주세요.", "name", [], []);
  }
  /* 상담 신청 의도 (서비스 카드 버튼 포함) */
  const consultMatch = t.match(/^(.+?)\s*상담\s*(신청|하고 싶어|할게요|부탁)/);
  if (consultMatch && services.some(s => s.title === consultMatch[1].trim())){
    slots.selectedService = consultMatch[1].trim();
    return out(`'${slots.selectedService}' 상담 신청을 도와드릴게요. 연락받을 휴대폰 번호나 이메일을 알려주세요.`,
               "contact", [], []);
  }
  if (/상담 신청|신청할게요|연락.*주세요/.test(t) && slots.stage !== "contact"){
    if (!slots.selectedService){
      const recs = recommendServices({ biz, goal: slots.goal, budgetAmount: slots.budgetAmount, text: t, limit: 1 });
      if (recs[0]) slots.selectedService = recs[0].title;
    }
    return out((slots.selectedService ? `'${slots.selectedService}' 기준으로 ` : "") +
               "상담 신청을 접수할게요. 연락받을 휴대폰 번호나 이메일을 알려주세요.", "contact", [], []);
  }
  /* 연락처 단계 */
  if (slots.stage === "contact"){
    if (!validContact(t))
      return out("연락처 형식을 확인해 주세요. 예: 010-1234-5678 또는 name@example.com", "contact", [], []);
    slots.contact = t;
    const record = saveLead({ kind: "chat", contact: t, name: slots.name, biz,
      budget: slots.budget || (slots.budgetAmount != null ? fmtWon(slots.budgetAmount) : ""),
      service: slots.selectedService,
      message: [slots.goal && "목표: " + slots.goal, slots.name && "사업: " + slots.name].filter(Boolean).join(" / ") });
    conv.leadId = record.id;
    return out(`상담 신청이 접수됐어요. 입력하신 연락처(${t})로 담당자가 연락드릴게요.` +
               (slots.selectedService ? ` 신청 서비스: ${slots.selectedService}` : ""),
               "done", [], QUICK.done);
  }
  /* 진단 의도 */
  if (/진단/.test(t)){
    const m = t.match(/^(.{2,30}?)(?:\s*(?:매장|가게|브랜드))?\s*(?:을|를)?\s*진단/);
    const extracted = m && !/^(우리|내|매장|가게|상품|순위)/.test(m[1].trim()) ? m[1].trim() : "";
    const name = extracted || slots.name;
    if (name) return await runDiagnosis(name);
    slots.pending = "diagnosis";
    return out("진단할 매장명(또는 브랜드명)을 알려주세요.", "diag_name", [], []);
  }
  if (slots.stage === "diag_name"){
    slots.pending = "";
    return await runDiagnosis(t);
  }
  /* 가격·견적 의도 */
  if (/가격|비용|견적|얼마/.test(t)){
    const amount = parseBudget(t);
    if (amount != null){ slots.budget = t; slots.budgetAmount = amount; }
    if (slots.budgetAmount != null)
      return recommendOut(`예산 ${fmtWon(slots.budgetAmount)} 기준으로 맞는 서비스와 예상 비용을 계산했어요. 공개가는 부가세 포함이고, 견적형은 상담 후 확정돼요.`);
    slots.pending = "quote";
    return out("월 예산은 어느 정도로 생각하세요? 구간을 고르거나 직접 입력해 주세요.", "budget", [], QUICK.budget);
  }
  /* 방송·PPL 의도 */
  if (/ppl|방송|섭외|인플루언서/i.test(t) && slots.stage !== "budget"){
    slots.goal = slots.goal || t;
    return recommendOut("방송·PPL·섭외 쪽으로 맞는 서비스를 골라봤어요. 매체별 단가 범위는 '방송·PPL 섭외' 메뉴에서도 볼 수 있어요.");
  }
  /* 다른 서비스 보기 */
  if (/다른 서비스|더 볼게요|다른 추천/.test(t))
    return recommendOut("다른 각도로 다시 골라봤어요. 목표나 예산을 바꾸고 싶으면 그대로 말씀해 주세요.");
  /* 단계 흐름 */
  if (slots.stage === "name" || slots.stage === "start"){
    if (slots.stage === "start" && t.length > 40 && !slots.name){
      /* 긴 첫 문장은 목표로 보고 사업명을 묻는다 */
      slots.goal = t;
      return out("좋아요, 목표를 접수했어요. 맞춤 추천을 위해 사업명(매장명 또는 브랜드명)을 알려주세요.", "name", [], []);
    }
    slots.name = t;
    return out(`'${t}' 확인했어요. 이번 마케팅으로 이루고 싶은 목표는 무엇인가요?`, "goal", [], QUICK.goal);
  }
  if (slots.stage === "goal"){
    slots.goal = t;
    return out("목표 접수했어요. 월 예산은 어느 정도로 생각하세요?", "budget", [], QUICK.budget);
  }
  if (slots.stage === "budget"){
    const amount = parseBudget(t);
    if (amount == null && !/이상|미정|모르/.test(t))
      return out("예산 구간을 고르거나 '50만 원'처럼 입력해 주세요.", "budget", [], QUICK.budget);
    slots.budget = t; slots.budgetAmount = amount;
    const pending = slots.pending; slots.pending = "";
    return recommendOut(
      (slots.name ? `'${slots.name}'` : "사업") + " 맞춤 추천이에요." +
      (amount != null ? ` 예산 ${fmtWon(amount)} 안에서 조합과 예상 비용까지 계산했어요.` : " 예산이 정해지면 조합 비용도 계산해 드릴게요.") +
      (pending === "quote" ? "" : ""));
  }
  if (slots.stage === "recommend" || slots.stage === "done"){
    const amount = parseBudget(t);
    if (amount != null && /예산|만\s*원|원/.test(t)){
      slots.budget = t; slots.budgetAmount = amount;
      return recommendOut(`예산을 ${fmtWon(amount)}로 바꿔 다시 계산했어요.`);
    }
    if (/목표|바꾸|변경/.test(t)) return out("새 목표를 알려주세요.", "goal", [], QUICK.goal);
    return recommendOut("말씀하신 내용을 반영해 추천을 다시 정리했어요. 상담을 원하시면 아래 버튼을 눌러주세요.");
  }
  return out("맞춤으로 안내하려면 사업명부터 알려주세요.", "name", [], []);
}

/* ---------- Gemini API (키가 있을 때만, 실패 시 규칙 엔진 폴백) ---------- */
async function geminiPolish(conv, message, ruled){
  const catalog = services.map(s => {
    const p = priceForService(s);
    return `- ${s.title} (${s.category}, ${priceLabel(p)}): ${s.desc}`;
  }).join("\n");
  const cardSummary = (ruled.cards || []).map(c =>
    c.type === "recommendations" ? "추천 카드: " + c.items.map(i => `${i.title}(${i.priceLabel}, 이유: ${i.reason})`).join(", ")
    : c.type === "diagnosis" ? `진단 카드: ${c.name} ${c.total}점 ${c.grade}등급, 약점 ${c.weak.join(",") || "없음"}${c.sample ? " (샘플 점수)" : " (실데이터 기반)"}`
    : c.type === "quote" ? `견적 카드: ${c.rangeLabel}` : "").filter(Boolean).join("\n");
  const system = "당신은 '마켓나침반'의 마케팅 에이전트 '나침'입니다. 한국어로 짧고 실용적으로 답하세요.\n" +
    "사업 유형: " + (BIZ_LABELS[conv.biz] || conv.biz) + "\n수집된 정보: " + JSON.stringify(conv.slots) +
    "\n아래 규칙 엔진이 만든 답변 초안의 사실·숫자·질문 의도를 그대로 유지하면서 자연스럽게 다듬으세요. " +
    "가격을 지어내지 말고, 카드에 있는 내용은 반복 나열하지 말고 한두 문장으로 안내하세요.\n" +
    "서비스 카탈로그:\n" + catalog + (cardSummary ? "\n이번 답변 카드:\n" + cardSummary : "") +
    "\n답변 초안: " + ruled.reply;
  const contents = [];
  for (const m of conv.messages.slice(-10))
    contents.push({ role: m.role === "user" ? "user" : "model", parts: [{ text: String(m.text) }] });
  contents.push({ role: "user", parts: [{ text: String(message) }] });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, { method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents }),
    signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Gemini API " + res.status);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
  if (!text) throw new Error("Gemini 빈 응답");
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

function convSummary(c){
  const last = c.messages[c.messages.length - 1];
  return { id: c.id, biz: c.biz, name: c.slots?.name || "", goal: c.slots?.goal || "",
           stage: c.slots?.stage || "", messageCount: c.messages.length,
           leadId: c.leadId || null, createdAt: c.createdAt, updatedAt: c.updatedAt,
           lastMessage: last ? String(last.text).slice(0, 80) : "" };
}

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
    const users = readUsers(), orders = readOrders();
    const paidOrders = orders.filter(o => ["결제완료", "진행중", "완료"].includes(o.status));
    const byStatus = Object.fromEntries(LEAD_STATUSES.map(s => [s, 0]));
    for (const l of leads) if (byStatus[l.status] !== undefined) byStatus[l.status]++;
    return sendJson(res, 200, {
      leads: { total: leads.length, byStatus, recent: leads.slice(-5).reverse() },
      conversations: { total: conversations.length,
                       recent: conversations.slice(-5).reverse().map(convSummary) },
      services: services.length, prices: prices.length, media: media.length,
      users: { total: users.length },
      orders: { total: orders.length,
                byStatus: Object.fromEntries(ORDER_STATUSES.map(st =>
                  [st, orders.filter(o => o.status === st).length])),
                salesTotal: paidOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0),
                recent: orders.slice(-5).reverse() },
      dataSources: dataSources.status(),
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

  if (p === "/api/admin/conversations" && req.method === "GET"){
    const id = url.searchParams.get("id");
    if (id){
      const conv = convById.get(id);
      if (!conv) return sendJson(res, 404, { error: "대화를 찾을 수 없습니다." });
      return sendJson(res, 200, { conversation: conv });
    }
    return sendJson(res, 200, { conversations: conversations.slice().reverse().map(convSummary) });
  }
  const convMatch = p.match(/^\/api\/admin\/conversations\/([a-f0-9]{32})$/);
  if (convMatch && req.method === "GET"){
    const conv = convById.get(convMatch[1]);
    if (!conv) return sendJson(res, 404, { error: "대화를 찾을 수 없습니다." });
    return sendJson(res, 200, { conversation: conv });
  }


  if (p === "/api/admin/users" && req.method === "GET"){
    const orders = readOrders();
    return sendJson(res, 200, { users: readUsers().slice().reverse().map(u => ({
      ...publicUser(u), pointBalance: pointBalance(u.id),
      orderCount: orders.filter(o => o.userId === u.id).length })) });
  }
  if (p === "/api/admin/orders" && req.method === "GET"){
    const status = url.searchParams.get("status");
    const users = readUsers();
    const list = readOrders().filter(o => !status || o.status === status).slice().reverse()
      .map(o => ({ ...o, userEmail: (users.find(u => u.id === o.userId) || {}).email || "" }));
    return sendJson(res, 200, { orders: list });
  }
  if (p === "/api/admin/orders" && req.method === "PATCH"){
    const body = await readBody(req);
    const orders = readOrders();
    const order = orders.find(o => o.id === str(body.id, 64));
    if (!order) return sendJson(res, 404, { error: "주문을 찾을 수 없습니다." });
    if (!ORDER_STATUSES.includes(body.status))
      return sendJson(res, 400, { error: "올바른 주문 상태가 아닙니다." });
    if (order.status === "취소" && body.status !== "취소")
      return sendJson(res, 400, { error: "취소된 주문은 되돌릴 수 없습니다." });
    if (body.status === "취소") settleOrderPointsOnCancel(order);
    if (body.status === "결제완료") earnPointsForOrder(order);
    setOrderStatus(order, body.status, "admin");
    writeJsonAtomic(DATA_FILES.orders, orders);
    return sendJson(res, 200, { ok: true, order });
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
    if(p==="/api/health") return sendJson(res,200,{ok:true,gemini:!!GEMINI_API_KEY,paymentMode:paymentGateway.mode,
      dataMode:dataSources.status().anyConfigured?"live":"sample"});

    /* ----- 회원 ----- */
    if(p==="/api/auth/signup" && req.method==="POST"){
      const body=await readBody(req);
      const email=normalizeEmail(body.email), password=String(body.password||"");
      if(!validEmail(email)) return sendJson(res,400,{error:"이메일 형식이 올바르지 않습니다."});
      if(password.length<8) return sendJson(res,400,{error:"비밀번호는 8자 이상이어야 합니다."});
      const bizType=["offline","online","startup"].includes(body.bizType)?body.bizType:"offline";
      const users=readUsers();
      if(users.some(u=>u.email===email)) return sendJson(res,409,{error:"이미 가입된 이메일입니다."});
      const user={id:crypto.randomBytes(10).toString("hex"),email,
        password:hashPassword(password),name:str(body.name,60),
        bizName:str(body.bizName,80),bizType,createdAt:new Date().toISOString()};
      users.push(user); writeJsonAtomic(DATA_FILES.users,users);
      addPoint(user.id,SIGNUP_POINT,"회원가입 적립",null);
      return sendJson(res,201,{ok:true,user:publicUser(user),pointBalance:pointBalance(user.id)},
        {"Set-Cookie":userCookie(signUserSession(user.id))});
    }
    if(p==="/api/auth/login" && req.method==="POST"){
      const body=await readBody(req);
      const user=readUsers().find(u=>u.email===normalizeEmail(body.email));
      if(!user || !verifyPassword(body.password||"",user.password))
        return sendJson(res,401,{error:"이메일 또는 비밀번호가 올바르지 않습니다."});
      return sendJson(res,200,{ok:true,user:publicUser(user),pointBalance:pointBalance(user.id)},
        {"Set-Cookie":userCookie(signUserSession(user.id))});
    }
    if(p==="/api/auth/logout" && req.method==="POST")
      return sendJson(res,200,{ok:true},{"Set-Cookie":clearUserCookie});
    if(p==="/api/auth/me" && req.method==="GET"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      return sendJson(res,200,{user:publicUser(user),pointBalance:pointBalance(user.id)});
    }
    if(p==="/api/auth/me" && req.method==="PATCH"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const body=await readBody(req);
      const users=readUsers(); const idx=users.findIndex(u=>u.id===user.id);
      if(body.name!==undefined) users[idx].name=str(body.name,60);
      if(body.bizName!==undefined) users[idx].bizName=str(body.bizName,80);
      if(body.bizType!==undefined){
        if(!["offline","online","startup"].includes(body.bizType))
          return sendJson(res,400,{error:"사업 유형이 올바르지 않습니다."});
        users[idx].bizType=body.bizType;
      }
      writeJsonAtomic(DATA_FILES.users,users);
      return sendJson(res,200,{ok:true,user:publicUser(users[idx])});
    }
    if(p==="/api/auth/change-password" && req.method==="POST"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const body=await readBody(req);
      if(!verifyPassword(body.currentPassword||"",user.password))
        return sendJson(res,401,{error:"현재 비밀번호가 올바르지 않습니다."});
      if(String(body.newPassword||"").length<8)
        return sendJson(res,400,{error:"새 비밀번호는 8자 이상이어야 합니다."});
      const users=readUsers(); const idx=users.findIndex(u=>u.id===user.id);
      users[idx].password=hashPassword(body.newPassword);
      writeJsonAtomic(DATA_FILES.users,users);
      return sendJson(res,200,{ok:true});
    }
    if(p==="/api/points" && req.method==="GET"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const history=readPoints().filter(x=>x.userId===user.id).slice().reverse();
      return sendJson(res,200,{balance:pointBalance(user.id),history});
    }

    /* ----- 주문 ----- */
    if(p==="/api/orders" && req.method==="POST"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"주문하려면 로그인이 필요합니다."});
      const body=await readBody(req);
      const itemsIn=Array.isArray(body.items)?body.items:[];
      if(!itemsIn.length) return sendJson(res,400,{error:"주문 항목이 없습니다."});
      const items=[]; let subtotal=0;
      for(const it of itemsIn){
        const price=prices.find(x=>Number(x.id)===Number(it.priceId));
        const qty=Math.floor(Number(it.qty)||0);
        if(!price) return sendJson(res,400,{error:"존재하지 않는 상품이 포함되어 있습니다."});
        if(price.type==="quote") return sendJson(res,400,{error:`'${price.title}'은 견적형이라 상담 후 주문할 수 있습니다.`});
        if(qty<1||qty>99) return sendJson(res,400,{error:"수량은 1~99개여야 합니다."});
        const unit=price.type==="free"?0:price.price;
        items.push({priceId:price.id,title:price.title,category:price.category,
                    unitPrice:unit,qty,amount:unit*qty});
        subtotal+=unit*qty;
      }
      const contact=str(body.contact,100);
      if(!validContact(contact)) return sendJson(res,400,{error:"연락처 형식이 올바르지 않습니다."});
      const pointsUsed=Math.floor(Number(body.pointsUsed)||0);
      if(pointsUsed<0) return sendJson(res,400,{error:"사용 포인트가 올바르지 않습니다."});
      if(pointsUsed>pointBalance(user.id)) return sendJson(res,400,{error:"포인트 잔액이 부족합니다."});
      if(pointsUsed>subtotal) return sendJson(res,400,{error:"사용 포인트는 주문 금액을 넘을 수 없습니다."});
      const totalAmount=subtotal-pointsUsed;
      const now=new Date();
      const order={id:"MC-"+now.toISOString().slice(0,10).replace(/-/g,"")+"-"+
                     crypto.randomBytes(4).toString("hex").toUpperCase(),
        userId:user.id,items,subtotal,pointsUsed,totalAmount,contact,
        request:str(body.request,500),status:"결제대기",
        payment:null,pointsEarned:0,pointsRefunded:false,pointsEarnRevoked:false,
        history:[],createdAt:now.toISOString(),updatedAt:now.toISOString()};
      setOrderStatus(order,"주문접수","user");
      setOrderStatus(order,"결제대기","system");
      if(pointsUsed>0) addPoint(user.id,-pointsUsed,"주문 포인트 사용",order.id);
      if(totalAmount===0){ /* 무료/전액 포인트 주문은 결제 없이 완료 처리 */
        order.payment={paymentKey:null,method:pointsUsed>0?"포인트 결제":"무료",approvedAt:now.toISOString()};
        setOrderStatus(order,"결제완료","system");
      }
      const orders=readOrders(); orders.push(order); writeJsonAtomic(DATA_FILES.orders,orders);
      return sendJson(res,201,{ok:true,order:publicOrder(order),
                               payment:paymentGateway.publicConfig()});
    }
    if(p==="/api/orders" && req.method==="GET"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      return sendJson(res,200,{orders:readOrders().filter(o=>o.userId===user.id).slice().reverse()});
    }
    const orderMatch=p.match(/^\/api\/orders\/([A-Za-z0-9-]+)(\/cancel)?$/);
    if(orderMatch && req.method==="GET" && !orderMatch[2]){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const order=readOrders().find(o=>o.id===orderMatch[1]);
      if(!order || order.userId!==user.id) return sendJson(res,404,{error:"주문을 찾을 수 없습니다."});
      return sendJson(res,200,{order:publicOrder(order)});
    }
    if(orderMatch && req.method==="POST" && orderMatch[2]){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const orders=readOrders();
      const order=orders.find(o=>o.id===orderMatch[1]);
      if(!order || order.userId!==user.id) return sendJson(res,404,{error:"주문을 찾을 수 없습니다."});
      /* 취소 규칙: 진행중 이전(주문접수/결제대기/결제완료)까지 가능.
         결제완료 취소 시 포인트 반환+적립 회수, PG 환불은 관리자 확인 후 처리(refundPending). */
      if(!["주문접수","결제대기","결제완료"].includes(order.status))
        return sendJson(res,400,{error:`'${order.status}' 상태에서는 취소할 수 없습니다. 상담으로 문의해 주세요.`});
      if(order.status==="결제완료" && order.payment && order.payment.paymentKey)
        order.refundPending=true;
      settleOrderPointsOnCancel(order);
      setOrderStatus(order,"취소","user");
      writeJsonAtomic(DATA_FILES.orders,orders);
      return sendJson(res,200,{ok:true,order:publicOrder(order)});
    }

    /* ----- 결제 ----- */
    if(p==="/api/payments/config" && req.method==="GET")
      return sendJson(res,200,paymentGateway.publicConfig());
    if(p==="/api/payments/confirm" && req.method==="POST"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const body=await readBody(req);
      const orders=readOrders();
      const order=orders.find(o=>o.id===str(body.orderId,64));
      if(!order || order.userId!==user.id) return sendJson(res,404,{error:"주문을 찾을 수 없습니다."});
      const amount=Math.floor(Number(body.amount));
      const paymentKey=str(body.paymentKey,200) ||
        (paymentGateway.mode==="test" ? paymentGateway.newTestPaymentKey() : "");
      /* 멱등성: 이미 승인된 주문에 같은 키로 재요청하면 성공으로 응답 */
      if(["결제완료","진행중","완료"].includes(order.status)){
        if(order.payment && order.payment.paymentKey && order.payment.paymentKey===paymentKey)
          return sendJson(res,200,{ok:true,duplicate:true,order:publicOrder(order)});
        return sendJson(res,409,{error:"이미 결제된 주문입니다."});
      }
      if(order.status!=="결제대기")
        return sendJson(res,400,{error:`'${order.status}' 상태에서는 결제할 수 없습니다.`});
      if(!Number.isFinite(amount) || amount!==order.totalAmount)
        return sendJson(res,400,{error:"결제 금액이 주문 금액과 일치하지 않습니다."});
      let result;
      try{ result=await paymentGateway.confirm({paymentKey,orderId:order.id,amount}); }
      catch(e){ return sendJson(res,e.status||402,{error:e.message,code:e.code||"PAYMENT_FAILED"}); }
      order.payment={paymentKey:result.paymentKey,method:result.method,
                     approvedAt:result.approvedAt,mode:paymentGateway.mode};
      earnPointsForOrder(order);
      setOrderStatus(order,"결제완료","payment");
      writeJsonAtomic(DATA_FILES.orders,orders);
      return sendJson(res,200,{ok:true,order:publicOrder(order),
                               pointBalance:pointBalance(user.id)});
    }
    if(p==="/api/payments/fail" && req.method==="POST"){
      const user=currentUser(req);
      if(!user) return sendJson(res,401,{error:"로그인이 필요합니다."});
      const body=await readBody(req);
      const orders=readOrders();
      const order=orders.find(o=>o.id===str(body.orderId,64));
      if(!order || order.userId!==user.id) return sendJson(res,404,{error:"주문을 찾을 수 없습니다."});
      if(order.status==="결제대기"){
        order.paymentFailure={code:str(body.code,60),message:str(body.message,200),
                              at:new Date().toISOString()};
        order.updatedAt=new Date().toISOString();
        writeJsonAtomic(DATA_FILES.orders,orders);
      }
      return sendJson(res,200,{ok:true,order:publicOrder(order)});
    }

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
    if(p==="/api/data-sources" && req.method==="GET"){
      const st=dataSources.status();
      return sendJson(res,200,{anyConfigured:st.anyConfigured,
        naverConfigured:st.naverConfigured,kakaoConfigured:st.kakaoConfigured,
        mode:st.anyConfigured?"live":"sample"});
    }
    if(p==="/api/stores/search" && req.method==="GET"){
      const q=str(url.searchParams.get("q"), 80);
      if(!q) return sendJson(res,400,{error:"검색어를 입력하세요."});
      return sendJson(res,200,await dataSources.searchStores(q));
    }
    if(p==="/api/shopping/search" && req.method==="GET"){
      const q=str(url.searchParams.get("q"), 80);
      if(!q) return sendJson(res,400,{error:"검색어를 입력하세요."});
      const r=await dataSources.searchShopping(q, 10);
      return sendJson(res,200,{query:q,configured:r.configured,ok:r.ok,cached:!!r.cached,
        checkedAt:r.fetchedAt,total:r.ok?r.data.total:null,
        priceRange:r.ok?r.data.priceRange:null,items:r.ok?r.data.items:[],
        error:r.ok?null:r.error});
    }
    if(p==="/api/rank-check" && (req.method==="POST" || req.method==="GET")){
      const body=req.method==="POST" ? await readBody(req) : {};
      const keyword=str(body.keyword || url.searchParams.get("keyword"), 80);
      const storeName=str(body.storeName || url.searchParams.get("storeName"), 80);
      if(!keyword || !storeName)
        return sendJson(res,400,{error:"키워드와 매장명을 모두 입력하세요."});
      return sendJson(res,200,await dataSources.checkRank(keyword, storeName));
    }
    if((p==="/api/diagnosis" || p==="/api/diagnose") && req.method==="POST"){
      const body=await readBody(req);
      const name=str(body.name, 80), type=str(body.type, 40) || "기타";
      if(!name) return sendJson(res,400,{error:"매장명을 입력하세요."});
      const candidate=(body.candidate && typeof body.candidate==="object")
        ? { source:str(body.candidate.source,20), name:str(body.candidate.name,80),
            category:str(body.candidate.category,80), telephone:str(body.candidate.telephone,40),
            address:str(body.candidate.address,200), roadAddress:str(body.candidate.roadAddress,200),
            link:str(body.candidate.link,300) } : null;
      const result = await diagnoseSmart(name, type,
        { biz:["offline","online","startup"].includes(body.biz)?body.biz:null, candidate });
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
    if(p==="/api/chat/session" && req.method==="POST"){
      const body=await readBody(req);
      const conv=createConversation(body.biz);
      return sendJson(res,201,{sessionId:conv.id,biz:conv.biz,slots:conv.slots,messages:[]});
    }
    if(p==="/api/chat/history" && req.method==="GET"){
      const id=url.searchParams.get("sessionId")||"";
      const conv=convById.get(id);
      if(!conv) return sendJson(res,404,{error:"세션을 찾을 수 없습니다."});
      return sendJson(res,200,{sessionId:conv.id,biz:conv.biz,slots:conv.slots,messages:conv.messages});
    }
    if(p==="/api/chat/reset" && req.method==="POST"){
      const body=await readBody(req);
      const conv=createConversation(body.biz);
      return sendJson(res,201,{sessionId:conv.id,biz:conv.biz,slots:conv.slots,messages:[]});
    }
    if(p==="/api/chat" && req.method==="POST"){
      const body=await readBody(req);
      const message=String(body.message||"").trim().slice(0,1000);
      if(!message) return sendJson(res,400,{error:"메시지가 비어 있습니다."});
      const conv=getConversation(body.sessionId, body.biz);
      if(body.biz && BIZ_LABELS[body.biz]) conv.biz=body.biz;
      const ruled=await chatReply(conv, message);
      let reply=ruled.reply, engine="rule";
      if(GEMINI_API_KEY){
        try{ reply=await geminiPolish(conv, message, ruled); engine="gemini"; }
        catch(e){ /* 규칙 엔진 폴백 */ }
      }
      pushMessage(conv,"user",message);
      pushMessage(conv,"agent",reply,{cards:ruled.cards,quickReplies:ruled.quickReplies});
      persistConversations();
      return sendJson(res,200,{sessionId:conv.id,reply,stage:ruled.stage,slots:ruled.slots,
                              cards:ruled.cards,quickReplies:ruled.quickReplies,engine});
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
  console.log(`결제 모드: ${paymentGateway.mode === "toss" ? "토스페이먼츠" : "테스트(모의 승인)"}`);
  const ds=dataSources.status();
  console.log(`실데이터: ${ds.anyConfigured
    ? "연결됨 (네이버 " + (ds.naverConfigured?"O":"X") + " / 카카오 " + (ds.kakaoConfigured?"O":"X") + ")"
    : "미연결 — 매장 진단은 샘플 모드로 동작합니다"}`);
  if(!ADMIN_PASSWORD)
    console.warn("⚠️  ADMIN_PASSWORD 환경변수가 없어 개발용 기본 비밀번호(admin1234)를 사용 중입니다. 배포 전 반드시 설정하세요.");
});
