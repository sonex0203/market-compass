"use strict";
/* 마켓나침반 서버 — Node.js 표준 라이브러리만 사용 (의존성 없음)
   실행: node server.js  (PORT 환경변수, 기본 3000)
   GEMINI_API_KEY가 있으면 채팅에 Gemini API 사용, 없으면 규칙 기반 응답 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

const readJson = (rel, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8")); }
  catch { return fallback; }
};
const services = readJson("data/services.json", []);
const prices = readJson("data/prices.json", []);
const media = readJson("data/media.json", []);
const LEADS_FILE = path.join(ROOT, "data", "leads.json");

const MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8",
  ".md":"text/markdown; charset=utf-8", ".png":"image/png", ".jpg":"image/jpeg",
  ".svg":"image/svg+xml", ".ico":"image/x-icon" };

function sendJson(res, status, obj){
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type":"application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}
function readBody(req){
  return new Promise((resolve, reject)=>{
    let data=""; req.on("data",c=>{ data+=c; if(data.length>1e6) req.destroy(); });
    req.on("end",()=>{ try{ resolve(data?JSON.parse(data):{}); }catch(e){ reject(e); } });
    req.on("error", reject);
  });
}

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
  let arr=[]; try{ arr=JSON.parse(fs.readFileSync(LEADS_FILE,"utf8")); if(!Array.isArray(arr)) arr=[]; }catch{}
  const record={ id: Date.now().toString(36)+Math.random().toString(36).slice(2,7),
                 receivedAt:new Date().toISOString(), ...lead };
  arr.push(record);
  fs.mkdirSync(path.dirname(LEADS_FILE),{recursive:true});
  fs.writeFileSync(LEADS_FILE, JSON.stringify(arr,null,2)+"\n");
  return record;
}

/* ---------- 라우팅 ---------- */
const server = http.createServer(async (req,res)=>{
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  try{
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
    if(p==="/api/diagnosis" && req.method==="POST"){
      const body=await readBody(req);
      const name=String(body.name||"").trim(), type=String(body.type||"기타");
      if(!name) return sendJson(res,400,{error:"매장명을 입력하세요."});
      return sendJson(res,200,diagnose(name,type));
    }
    if(p==="/api/leads" && req.method==="POST"){
      const body=await readBody(req);
      if(!body.contact) return sendJson(res,400,{error:"연락처가 필요합니다."});
      const record=saveLead(body);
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
    let file = p==="/" ? "/index.html" : decodeURIComponent(p);
    const full = path.normalize(path.join(ROOT,file));
    if(!full.startsWith(ROOT) || full.includes(`${path.sep}data${path.sep}`) && full.endsWith("leads.json"))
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
server.listen(PORT,()=>console.log(`마켓나침반 실행 중: http://localhost:${PORT} (Gemini ${GEMINI_API_KEY?"연결됨":"미연결-규칙 기반"})`));
