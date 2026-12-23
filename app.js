"use strict";
/* 마켓나침반 - 벤치마킹 학습용 오리지널 구현
   기본 경로는 server.js API 호출, 서버 없이 파일로 열면 내장 폴백 데이터로 동작합니다. */

const BIZ = {
  offline: { label:"오프라인 매장", icon:"🏪",
    title:"안녕하세요, 나침이에요.\n우리 매장 마케팅,\n무엇부터 할지 정해 드릴게요.",
    sub:"매장 진단 · 대표키워드 순위 · AI 추천 여부까지\n바로 확인해 드려요.",
    examples:["우리 매장 진단해줘","네이버 플레이스 순위를 올리고 싶어","리뷰를 늘리는 방법이 궁금해","근처 손님에게 광고하고 싶어"],
    menu:[["chat","💬 나침과 대화"],["catalog","🧩 전체 서비스"],["diagnosis","🔎 매장 진단"],["casting","📺 방송·PPL 섭외"],["pricing","💳 가격표"]] },
  online: { label:"온라인 셀러", icon:"🛒",
    title:"안녕하세요, 나침이에요.\n상품이 팔리는 순서,\n같이 정해 드릴게요.",
    sub:"상품 순위 · 상세페이지 · 광고 효율까지\n숫자로 확인해 드려요.",
    examples:["내 상품 순위 진단해줘","상세페이지를 개선하고 싶어","광고비를 어디에 써야 할까?","숏폼으로 상품을 알리고 싶어"],
    menu:[["chat","💬 나침과 대화"],["catalog","🧩 전체 서비스"],["pricing","💳 가격표"],["casting","📺 방송·PPL 섭외"],["diagnosis","🔎 매장 진단"]] },
  startup: { label:"스타트업·기업", icon:"🚀",
    title:"안녕하세요, 나침이에요.\n브랜드를 알리는 길,\n단계별로 설계해 드릴게요.",
    sub:"언론 보도 · PPL · 인플루언서 섭외까지\n한 번에 비교해 드려요.",
    examples:["브랜드 런칭 홍보 계획을 짜줘","방송 PPL 단가가 궁금해","인플루언서 섭외를 하고 싶어","보도자료 배포를 도와줘"],
    menu:[["chat","💬 나침과 대화"],["casting","📺 방송·PPL 섭외"],["catalog","🧩 전체 서비스"],["pricing","💳 가격표"],["diagnosis","🔎 매장 진단"]] }
};
const CATEGORIES = ["AI·진단","플레이스·리뷰","방송·PPL·섭외","광고·홍보","제작·개발","도구·정보"];

/* 서버 없이 열 때 쓰는 폴백 데이터 (서버의 data/*.json과 동일 구조) */
const FALLBACK_SERVICES = [
 ["🤖","AI 마케팅 진단","사업 현황을 입력하면 우선순위를 정리해 드려요.","AI·진단",["offline","online","startup"],["무료"]],
 ["🧭","AI 추천 노출 점검","AI 답변에 우리 브랜드가 나오는지 확인해요.","AI·진단",["offline","online","startup"],["NEW"]],
 ["📈","상품 순위 진단","검색 순위와 경쟁 상품을 비교해요.","AI·진단",["online"],["Beta"]],
 ["🗺️","상권 분석 리포트","주변 상권과 유동 인구를 요약해요.","AI·진단",["offline","startup"],[]],
 ["📍","플레이스 최적화","대표키워드·사진·소개글을 다듬어요.","플레이스·리뷰",["offline"],[]],
 ["⭐","리뷰 관리 코칭","리뷰 답글과 요청 문구를 설계해요.","플레이스·리뷰",["offline","online"],[]],
 ["📸","매장 사진 촬영","메뉴·공간 사진을 전문가가 촬영해요.","플레이스·리뷰",["offline"],[]],
 ["🧾","플레이스 광고 세팅","지역 광고 초기 세팅값을 잡아드려요.","플레이스·리뷰",["offline"],["NEW"]],
 ["📺","방송 PPL","예능·교양 프로그램 노출을 연결해요.","방송·PPL·섭외",["startup","online"],[]],
 ["🎙️","라디오 광고","지역·전국 라디오 스팟을 제안해요.","방송·PPL·섭외",["offline","startup"],[]],
 ["🌟","연예인 섭외","행사·촬영용 섭외를 중개해요.","방송·PPL·섭외",["startup"],[]],
 ["📱","인플루언서 마케팅","업종에 맞는 크리에이터를 매칭해요.","방송·PPL·섭외",["offline","online","startup"],["NEW"]],
 ["🎯","검색 광고 대행","키워드 광고 운영을 맡아드려요.","광고·홍보",["online","startup"],[]],
 ["📣","SNS 광고 운영","인스타·틱톡 광고를 기획·운영해요.","광고·홍보",["offline","online"],[]],
 ["📰","보도자료 배포","언론 보도자료 작성과 배포를 도와요.","광고·홍보",["startup"],[]],
 ["🏘️","지역 커뮤니티 홍보","동네 채널 홍보 글을 설계해요.","광고·홍보",["offline"],["Beta"]],
 ["🎬","숏폼 영상 제작","촬영 없이 만드는 숏폼 광고 영상.","제작·개발",["offline","online"],[]],
 ["🖼️","상세페이지 제작","전환을 높이는 상세페이지를 만들어요.","제작·개발",["online"],[]],
 ["🌐","홈페이지 제작","예약·문의가 되는 홈페이지를 구축해요.","제작·개발",["offline","startup"],[]],
 ["💬","AI 챗봇 구축","문의 자동응답 챗봇을 설치해요.","제작·개발",["offline","online","startup"],["NEW"]],
 ["🔤","키워드 도구","검색량과 경쟁도를 조회해요.","도구·정보",["online","startup"],["무료"]],
 ["💰","광고비 계산기","예산별 예상 노출을 계산해요.","도구·정보",["offline","online","startup"],["무료"]],
 ["📚","마케팅 가이드","업종별 실행 가이드를 제공해요.","도구·정보",["offline","online","startup"],[]],
 ["🧮","손익 시뮬레이터","객단가·전환율로 매출을 추정해요.","도구·정보",["offline","online"],["Beta"]]
].map((s,i)=>({id:i+1,icon:s[0],title:s[1],desc:s[2],category:s[3],biz:s[4],badges:s[5]}));

const FALLBACK_PRICES = [
 ["AI 마케팅 진단","AI·진단","free",0,null],["매장 진단 리포트","AI·진단","fixed",49000,79000],
 ["플레이스 최적화","플레이스·리뷰","fixed",149000,199000],["리뷰 관리 코칭 (월)","플레이스·리뷰","fixed",99000,null],
 ["방송 PPL","방송·PPL·섭외","quote",null,null],["인플루언서 마케팅","방송·PPL·섭외","quote",null,null],
 ["검색 광고 대행 (월)","광고·홍보","fixed",300000,400000],["보도자료 배포","광고·홍보","fixed",250000,null],
 ["숏폼 영상 1편","제작·개발","fixed",29000,49000],["상세페이지 제작","제작·개발","fixed",149000,199000],
 ["AI 챗봇 구축","제작·개발","fixed",99000,149000],["키워드 도구","도구·정보","free",0,null]
].map((p,i)=>({id:i+1,title:p[0],category:p[1],type:p[2],price:p[3],listPrice:p[4]}));

const FALLBACK_MEDIA = [
 ["📺","지상파 예능 PPL","방송","3,000만 원~","전국 노출, 브랜드 인지도용"],
 ["📺","케이블 교양 PPL","방송","800만 원~","정보성 노출에 적합"],
 ["🎙️","지역 라디오 스팟","라디오","50만 원~","상권 중심 반복 노출"],
 ["🎙️","전국 라디오 캠페인","라디오","500만 원~","운전자 타깃에 강함"],
 ["🌟","연예인 행사 섭외","연예인","견적","오픈·기념 행사용"],
 ["🌟","모델 촬영 섭외","연예인","견적","광고 소재 촬영용"],
 ["📱","인스타 크리에이터","인플루언서","30만 원~","업종 맞춤 매칭"],
 ["🎵","틱톡 크리에이터","인플루언서","20만 원~","숏폼 확산용"]
].map((m,i)=>({id:i+1,icon:m[0],title:m[1],type:m[2],priceRange:m[3],desc:m[4]}));

let biz = localStorage.getItem("mn-biz") || "offline";
if (!BIZ[biz]) biz = "offline";
let services = FALLBACK_SERVICES, prices = FALLBACK_PRICES, media = FALLBACK_MEDIA;
let catalogBiz = "all", catalogCat = "all", pricingCat = "all", castingType = "all";
const $ = (s)=>document.querySelector(s);
const won = (n)=> n==null ? "" : n.toLocaleString("ko-KR")+"원";
const esc = (s)=> String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

async function api(path, options){
  const res = await fetch(path, { credentials:"same-origin", ...(options||{}) });
  const data = await res.json().catch(()=>({}));
  if(!res.ok) throw Object.assign(new Error(data.error||("API "+res.status)), { status:res.status, data });
  return data;
}
const postJson = (path, body) => api(path, { method:"POST",
  headers:{"Content-Type":"application/json"}, body:JSON.stringify(body||{}) });

/* ---------- 뷰 전환 ---------- */
function showView(name){
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active", v.id==="view-"+name));
  document.querySelectorAll("#sideNav button").forEach(b=>b.classList.toggle("active", b.dataset.view===name));
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
  window.scrollTo({top:0});
  if(name==="cart") renderCart();
  if(name==="mypage") renderMypage();
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-view]"); if(b) showView(b.dataset.view);
});
$("#openSide").onclick=()=>{$("#sidebar").classList.add("open");$("#scrim").classList.add("show");};
$("#closeSide").onclick=()=>showView(document.querySelector(".view.active").id.replace("view-",""));
$("#scrim").onclick=()=>{$("#sidebar").classList.remove("open");$("#scrim").classList.remove("show");};
$("#loginBtn").onclick=()=>{ if(currentUser) showView("mypage"); else openAuth("login"); };

/* ---------- 사업 유형 ---------- */
function renderBiz(){
  $("#bizChips").innerHTML = Object.entries(BIZ).map(([k,v])=>
    `<button class="chip ${k===biz?"active":""}" data-biz="${k}">${v.icon} ${v.label}</button>`).join("");
  document.querySelectorAll("[data-biz]").forEach(c=>c.onclick=()=>{biz=c.dataset.biz;localStorage.setItem("mn-biz",biz);renderBiz();});
  const b=BIZ[biz];
  $("#heroTitle").textContent=b.title; $("#heroSub").textContent=b.sub;
  $("#topBizBadge").textContent=b.icon+" "+b.label;
  $("#exampleGrid").innerHTML=b.examples.map(q=>`<button class="example">💬 ${esc(q)}</button>`).join("");
  document.querySelectorAll(".example").forEach(el=>el.onclick=()=>sendChat(el.textContent.replace(/^💬\s*/,"")));
  $("#sideNav").innerHTML=b.menu.map(m=>`<button data-view="${m[0]}">${m[1]}</button>`).join("");
  renderCatalogFilters();
}

/* ---------- 채팅 ---------- */
let messages=[]; // {role, text, cards?, quickReplies?}
let slots={stage:"start", name:"", goal:"", budget:""};
let sessionId=localStorage.getItem("mn-session-id")||"";
const PLACEHOLDERS={start:"무엇을 도와드릴까요?",name:"사업명(매장명/브랜드명)을 입력하세요",diag_name:"진단할 매장명을 입력하세요",goal:"목표를 입력하세요 (예: 신규 손님 늘리기)",budget:"월 예산을 입력하세요 (예: 50만 원)",recommend:"궁금한 점을 입력하세요",contact:"휴대폰 번호 또는 이메일을 입력하세요",done:"궁금한 점을 입력하세요"};
function setPlaceholder(){ $("#chatInput").placeholder=PLACEHOLDERS[slots.stage]||PLACEHOLDERS.done; $("#panelInput").placeholder=PLACEHOLDERS[slots.stage]||PLACEHOLDERS.done; }

function cardHtml(card){
  if(card.type==="recommendations"){
    return `<div class="chat-card"><div class="chat-card-title">🧭 ${esc(card.title||"추천 서비스")}</div>`+
      card.items.map(i=>`<div class="rec-item"><div class="rec-head"><span>${i.icon||"🧭"}</span>
        <strong>${esc(i.title)}</strong><span class="badge">${esc(i.category)}</span></div>
        <p>${esc(i.desc)}</p><p class="rec-reason">${esc(i.reason)}</p>
        <div class="rec-foot"><strong>${esc(i.priceLabel)}</strong>
        <button class="btn" data-chat-consult="${esc(i.title)}">상담 신청</button></div></div>`).join("")+`</div>`;
  }
  if(card.type==="diagnosis"){
    return `<div class="chat-card"><div class="chat-card-title">🔎 ${esc(card.name)} 진단 리포트</div>
      <div class="score-head"><div class="score-num">${card.total}</div>
      <div><div class="grade">${card.grade}등급</div><div>종합 점수 (100점 만점)</div></div></div>`+
      card.scores.map(s=>`<div class="bar-row"><span>${esc(s.area)}${s.basis?` <small class="basis">${esc(s.basis)}</small>`:""}</span><div class="bar"><i style="width:${s.score}%"></i></div><strong>${s.score}</strong></div>`).join("")+
      (card.weak.length?`<p>약점 영역: ${card.weak.map(w=>`<span class="weak">${esc(w)}</span>`).join("")}</p>`:"")+
      `<div class="comment">${esc(card.comment)}</div>`+
      diagNoteHtml(card)+`</div>`;
  }
  if(card.type==="quote"){
    return `<div class="chat-card"><div class="chat-card-title">💰 예상 견적${card.budgetAmount!=null?` (예산 ${won(card.budgetAmount)})`:""}</div>`+
      card.items.map(i=>`<div class="quote-row ${i.included?"":"excluded"}"><span>${esc(i.title)}</span>
        <strong>${i.included?esc(i.priceLabel):esc(i.note||"제외")}</strong></div>`).join("")+
      `<div class="quote-total"><span>예상 비용 범위</span><strong>${esc(card.rangeLabel)}</strong></div>`+
      (card.remaining!=null?`<p class="rec-reason">예산 잔액 ${won(card.remaining)} — 광고 테스트 등에 쓸 수 있어요.</p>`:"")+`</div>`;
  }
  return "";
}
function renderMessages(){
  const lastAgent=[...messages].map((m,i)=>m.role==="agent"?i:-1).filter(i=>i>=0).pop();
  const html=messages.map((m,i)=>{
    let h=`<div class="msg ${m.role}">${esc(m.text)}</div>`;
    if(m.cards&&m.cards.length) h+=`<div class="chat-cards">${m.cards.map(cardHtml).join("")}</div>`;
    if(i===lastAgent&&m.quickReplies&&m.quickReplies.length)
      h+=`<div class="quick-row">${m.quickReplies.map(q=>`<button class="quick-chip" data-quick="${esc(q)}">${esc(q)}</button>`).join("")}</div>`;
    return h;
  }).join("");
  $("#messages").innerHTML=html; $("#panelMessages").innerHTML=html;
  document.querySelectorAll("[data-quick]").forEach(b=>b.onclick=()=>sendChat(b.dataset.quick));
  document.querySelectorAll("[data-chat-consult]").forEach(b=>b.onclick=()=>sendChat(b.dataset.chatConsult+" 상담 신청"));
  $("#panelMessages").scrollTop=$("#panelMessages").scrollHeight;
  const main=$("#view-chat"); if(main.classList.contains("active")) window.scrollTo({top:document.body.scrollHeight});
}
function pushMsg(role,text,extra){ messages.push({role,text,...(extra||{})}); renderMessages(); }

/* 서버 없이 열 때 쓰는 간이 폴백 (추천 카드 포함) */
function localRecommend(text){
  const scored=services.filter(s=>s.biz.includes(biz)).map(s=>{
    let score=0; for(const w of text.split(/\s+/).filter(w=>w.length>=2))
      if((s.title+s.desc+s.category).includes(w)) score+=10;
    return {s,score};
  }).sort((a,b)=>b.score-a.score).slice(0,3);
  return {type:"recommendations",title:"맞춤 추천 서비스",items:scored.map(({s})=>{
    const p=prices.find(x=>x.title===s.title);
    return {icon:s.icon,title:s.title,desc:s.desc,category:s.category,
      priceLabel:!p?"상담 후 견적":p.type==="free"?"무료":p.type==="quote"?"견적형 · 상담 후 확정":won(p.price)+" (부가세 포함)",
      reason:"사업 유형에 맞는 서비스"};
  })};
}
function localReply(text){
  const t=text.trim();
  if(/진단/.test(t)){ slots.stage="diag_name"; return {reply:"진단할 매장명을 알려주세요.",quickReplies:[]}; }
  if(slots.stage==="diag_name"){ slots.name=t; slots.stage="recommend";
    const d=localDiagnosis(t,"소매·상점");
    return {reply:`'${t}' 샘플 진단 결과예요. 종합 ${d.total}점(${d.grade}등급)입니다.`,
      cards:[{type:"diagnosis",...d},localRecommend(d.weak.join(" "))],
      quickReplies:["상담 신청하기","다른 서비스 보기"]}; }
  if(/상담 신청/.test(t)){ slots.stage="contact"; return {reply:"연락받을 휴대폰 번호나 이메일을 알려주세요.",quickReplies:[]}; }
  if(slots.stage==="contact"){
    if(!/^01[016789]-?\d{3,4}-?\d{4}$/.test(t)&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(t))
      return {reply:"연락처 형식을 확인해 주세요. 예: 010-1234-5678",quickReplies:[]};
    slots.stage="done";
    const arr=JSON.parse(localStorage.getItem("mn-leads")||"[]");
    arr.push({kind:"chat",contact:t,name:slots.name,goal:slots.goal,budget:slots.budget,biz});
    localStorage.setItem("mn-leads",JSON.stringify(arr));
    return {reply:"상담 신청이 이 브라우저에 저장됐어요. (서버 연결 시 서버에 접수됩니다)",quickReplies:["새 대화 시작"]};
  }
  if(slots.stage==="start"||slots.stage==="name"){ slots.name=t; slots.stage="goal";
    return {reply:`'${t}' 확인했어요. 이번 마케팅으로 이루고 싶은 목표는 무엇인가요?`,
      quickReplies:["신규 손님 늘리기","상품 순위 올리기","브랜드 알리기","매출·전환 늘리기"]}; }
  if(slots.stage==="goal"){ slots.goal=t; slots.stage="budget";
    return {reply:"목표 접수했어요. 월 예산은 어느 정도로 생각하세요?",
      quickReplies:["30만 원 이하","30만~50만 원","50만~100만 원","100만 원 이상"]}; }
  if(slots.stage==="budget"){ slots.budget=t; slots.stage="recommend";
    return {reply:`예산 ${t} 기준으로 추천을 정리했어요.`,cards:[localRecommend(slots.goal)],
      quickReplies:["상담 신청하기","매장 진단 받아보기","다른 서비스 보기"]}; }
  slots.stage="recommend";
  return {reply:"말씀하신 내용을 반영해 추천을 정리했어요.",cards:[localRecommend(t+" "+slots.goal)],
    quickReplies:["상담 신청하기","다른 서비스 보기"]};
}

async function sendChat(text){
  text=(text||"").trim(); if(!text) return;
  showView("chat"); $("#hero").style.display="none";
  pushMsg("user",text);
  pushMsg("agent loading","생각 중");
  const loadingIdx=messages.length-1;
  let out;
  try{
    const data=await api("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:text,biz,sessionId})});
    if(data.sessionId){ sessionId=data.sessionId; localStorage.setItem("mn-session-id",sessionId); }
    if(data.slots) slots={...slots,...data.slots};
    out={reply:data.reply,cards:data.cards||[],quickReplies:data.quickReplies||[]};
  }catch(e){
    await new Promise(r=>setTimeout(r,500));
    out=localReply(text);
  }
  messages[loadingIdx]={role:"agent",text:out.reply,cards:out.cards||[],quickReplies:out.quickReplies||[]};
  renderMessages(); setPlaceholder();
}
async function restoreChat(){
  if(!sessionId) return;
  try{
    const data=await api("/api/chat/history?sessionId="+encodeURIComponent(sessionId));
    if(data.messages&&data.messages.length){
      messages=data.messages; slots={...slots,...data.slots};
      $("#hero").style.display="none"; renderMessages(); setPlaceholder();
    }
  }catch(e){ sessionId=""; localStorage.removeItem("mn-session-id"); }
}
$("#composer").onsubmit=e=>{e.preventDefault();const v=$("#chatInput").value;$("#chatInput").value="";sendChat(v);};
$("#panelComposer").onsubmit=e=>{e.preventDefault();const v=$("#panelInput").value;$("#panelInput").value="";sendChat(v);};
$("#newChat").onclick=async()=>{
  messages=[];slots={stage:"start",name:"",goal:"",budget:""};
  try{
    const data=await api("/api/chat/reset",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({biz})});
    sessionId=data.sessionId; localStorage.setItem("mn-session-id",sessionId);
  }catch(e){ sessionId=""; localStorage.removeItem("mn-session-id"); }
  $("#hero").style.display="";renderMessages();setPlaceholder();showView("chat");
};

/* 플로팅 패널 */
$("#fab").onclick=()=>{$("#panel").classList.add("open");$("#panel").setAttribute("aria-hidden","false");renderMessages();};
$("#closePanel").onclick=()=>{$("#panel").classList.remove("open");$("#panel").setAttribute("aria-hidden","true");};

/* ---------- 카탈로그 ---------- */
function chipRow(el, items, current, onPick){
  el.innerHTML=items.map(([v,l])=>`<button class="filter-chip ${v===current?"active":""}" data-v="${v}">${l}</button>`).join("");
  el.querySelectorAll("button").forEach(b=>b.onclick=()=>onPick(b.dataset.v));
}
function renderCatalogFilters(){
  chipRow($("#catalogBizFilter"),[["all","전체 유형"],...Object.entries(BIZ).map(([k,v])=>[k,v.label])],catalogBiz,v=>{catalogBiz=v;renderCatalogFilters();loadCatalog();});
  chipRow($("#catalogCatFilter"),[["all","전체 카테고리"],...CATEGORIES.map(c=>[c,c])],catalogCat,v=>{catalogCat=v;renderCatalogFilters();loadCatalog();});
}
async function loadCatalog(){
  const q=$("#catalogSearch").value.trim();
  let list;
  try{
    const p=new URLSearchParams(); if(q)p.set("q",q); if(catalogBiz!=="all")p.set("biz",catalogBiz); if(catalogCat!=="all")p.set("category",catalogCat);
    list=(await api("/api/services?"+p)).services;
  }catch(e){
    list=services.filter(s=>(catalogBiz==="all"||s.biz.includes(catalogBiz))&&(catalogCat==="all"||s.category===catalogCat)&&(!q||(s.title+s.desc+s.category).includes(q)));
  }
  $("#catalogGrid").innerHTML=list.map(s=>`<article class="card"><div class="ic">${s.icon}</div>
    <div class="badges"><span class="badge">${esc(s.category)}</span>${(s.badges||[]).map(b=>`<span class="badge ${b==="NEW"?"new":b==="무료"?"free":"beta"}">${esc(b)}</span>`).join("")}</div>
    <h3>${esc(s.title)}</h3><p>${esc(s.desc)}</p>
    <div class="card-actions"><button class="btn" data-consult="${esc(s.title)}">상담 시작</button>
    ${orderButtonHtml(s)}</div></article>`).join("");
  $("#catalogEmpty").hidden=list.length>0;
  document.querySelectorAll("[data-consult]").forEach(b=>b.onclick=()=>sendChat(b.dataset.consult+" 상담하고 싶어"));
  bindOrderButtons();
}
$("#catalogSearch").addEventListener("input",loadCatalog);

/* ---------- 가격표 ---------- */
function renderPricingFilters(){
  chipRow($("#pricingFilter"),[["all","전체"],...CATEGORIES.map(c=>[c,c])],pricingCat,v=>{pricingCat=v;renderPricingFilters();loadPricing();});
}
async function loadPricing(){
  let list;
  try{ const p=new URLSearchParams(); if(pricingCat!=="all")p.set("category",pricingCat);
    list=(await api("/api/prices?"+p)).prices;
  }catch(e){ list=prices.filter(p=>pricingCat==="all"||p.category===pricingCat); }
  $("#pricingList").innerHTML=list.map(p=>`<div class="price-row"><div><h3>${esc(p.title)}</h3><span class="cat">${esc(p.category)}</span></div>
    <div class="price">${p.type==="quote"?`<strong>견적형</strong><small>상담 후 확정 · 부가세 포함</small>`
      :p.type==="free"?`<strong>무료</strong><small>부가세 포함</small>`
      :`${p.listPrice?`<del>${won(p.listPrice)}</del>`:""}<strong>${won(p.price)}</strong><small>부가세 포함</small>`}
      ${p.type==="quote"?`<button class="btn" data-quote-consult="${esc(p.title)}">상담 신청</button>`
        :`<button class="btn primary" data-add-cart="${p.id}">주문하기</button>`}</div></div>`).join("")
    ||`<p class="empty">해당 카테고리 가격이 없어요.</p>`;
  bindOrderButtons();
  document.querySelectorAll("[data-quote-consult]").forEach(b=>b.onclick=()=>sendChat(b.dataset.quoteConsult+" 상담 신청"));
}

/* ---------- 매장 진단 ---------- */
function hashCode(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function localDiagnosis(name,type){
  const areas=["리뷰","노출","사진","SNS","채널 다양성"];
  const scores=areas.map((a,i)=>({area:a,score:35+(hashCode(name+"|"+type+"|"+a)%61)}));
  const total=Math.round(scores.reduce((s,x)=>s+x.score,0)/scores.length);
  const grade=total>=85?"A":total>=70?"B":total>=55?"C":total>=40?"D":"E";
  const weak=scores.filter(s=>s.score<55).map(s=>s.area);
  return {name,type,total,grade,scores,weak,sample:true,
    comment:`'${name}'의 강점은 ${scores.reduce((a,b)=>a.score>b.score?a:b).area} 영역이에요. ${weak.length?weak.join(", ")+" 영역부터 보완하면 전체 점수가 빠르게 오를 수 있어요.":"전 영역이 고르게 갖춰져 있어요. 광고 테스트로 노출을 넓혀보세요."}`};
}
let diagCandidates=[], diagSelected=null, dataMode="sample";
function diagNoteHtml(d){
  if(d.sample)
    return `<p class="sample-note">⚠️ ${esc(d.fallbackReason||"입력값으로 생성한 샘플 점수이며 실제 매장 데이터가 아닙니다.")}</p>`;
  const when=d.checkedAt?new Date(d.checkedAt).toLocaleString("ko-KR"):"";
  const src=(d.sources||[]).map(x=>`<li>${x.ok?"✅":"⚠️"} ${esc(x.label)}${x.cached?" (캐시)":""} — ${esc(x.summary||x.error||"")}</li>`).join("");
  return `<div class="source-note"><strong>데이터 출처</strong> · 조회 ${esc(when)}<ul>${src}</ul>
    <p>${esc(d.note||"")}</p></div>`;
}
function diagReportHtml(d){
  return `<div class="report">
    <div class="score-head"><div class="score-num">${d.total}</div>
      <div><div class="grade">${esc(d.name)} · ${d.grade}등급</div><div>${esc(d.type)} 종합 점수 (100점 만점)${d.sample?" · 샘플":" · 실데이터 기반"}</div></div></div>
    ${d.store?`<p class="store-info">📍 ${esc(d.store.name)} ${d.store.category?`· ${esc(d.store.category)}`:""}<br>${esc(d.store.roadAddress||d.store.address||"")}${d.store.telephone?` · ${esc(d.store.telephone)}`:""}</p>`:""}
    ${d.scores.map(s=>`<div class="bar-row"><span>${esc(s.area)}${s.basis?` <small class="basis">${esc(s.basis)}</small>`:""}</span><div class="bar"><i style="width:${s.score}%"></i></div><strong>${s.score}</strong></div>
      ${s.detail?`<p class="score-detail">${esc(s.detail)}</p>`:""}`).join("")}
    ${d.weak.length?`<p>약점 영역: ${d.weak.map(w=>`<span class="weak">${esc(w)}</span>`).join("")}</p>`:""}
    ${d.blog&&d.blog.recent&&d.blog.recent.length?`<div class="comment">최근 블로그 언급<ul>${d.blog.recent.map(p=>`<li>${esc(p.title)} <span class="basis">${esc(p.postDate)}</span></li>`).join("")}</ul></div>`:""}
    <div class="comment">🧭 나침 코멘트<br>${esc(d.comment)}</div>
    ${diagNoteHtml(d)}</div>`;
}
async function runDiagnosis(name,type,candidate){
  $("#diagResult").innerHTML=`<p class="empty">진단 중이에요…</p>`;
  let d;
  try{ d=await api("/api/diagnosis",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name,type,biz,candidate:candidate||undefined})}); }
  catch(err){ d=localDiagnosis(name,type); }
  $("#diagResult").innerHTML=diagReportHtml(d);
}
$("#diagSearchBtn").onclick=async()=>{
  const q=$("#diagName").value.trim();
  if(!q){ $("#diagCandidates").innerHTML=`<p class="empty">매장명을 먼저 입력하세요.</p>`; return; }
  $("#diagCandidates").innerHTML=`<p class="empty">매장 검색 중이에요…</p>`;
  try{
    const r=await api("/api/stores/search?q="+encodeURIComponent(q));
    diagCandidates=r.candidates||[]; diagSelected=null;
    if(!r.configured){
      $("#diagCandidates").innerHTML=`<p class="sample-note">실데이터 API 키가 연결되지 않아 매장 검색을 쓸 수 없어요. 매장명을 직접 입력해 샘플 진단을 실행하세요.</p>`;
      return;
    }
    if(!diagCandidates.length){
      $("#diagCandidates").innerHTML=`<p class="empty">'${esc(q)}' 검색 결과가 없어요. 플레이스에 등록되지 않았거나 이름이 다를 수 있어요. 그대로 진단하기를 눌러보세요.</p>`;
      return;
    }
    $("#diagCandidates").innerHTML=`<p class="view-sub">검색 후보 ${diagCandidates.length}곳 — 선택하면 바로 진단해요.</p>`+
      diagCandidates.map((c,i)=>`<button class="candidate" data-candidate="${i}">
        <strong>${esc(c.name)}</strong> <span class="badge">${c.source==="kakao"?"카카오맵":"네이버"}</span>
        <span>${esc(c.category||"")}</span><small>${esc(c.roadAddress||c.address||"")}${c.telephone?" · "+esc(c.telephone):""}</small>
      </button>`).join("");
    document.querySelectorAll("[data-candidate]").forEach(b=>b.onclick=()=>{
      diagSelected=diagCandidates[Number(b.dataset.candidate)];
      $("#diagName").value=diagSelected.name;
      document.querySelectorAll("[data-candidate]").forEach(x=>x.classList.toggle("active",x===b));
      runDiagnosis(diagSelected.name,$("#diagType").value,diagSelected);
    });
  }catch(err){
    $("#diagCandidates").innerHTML=`<p class="empty">매장 검색에 실패했어요: ${esc(err.message)}</p>`;
  }
};
$("#diagForm").onsubmit=e=>{
  e.preventDefault();
  const name=$("#diagName").value.trim(), type=$("#diagType").value;
  if(!name) return;
  runDiagnosis(name,type,diagSelected&&diagSelected.name===name?diagSelected:null);
};
$("#rankForm").onsubmit=async e=>{
  e.preventDefault();
  const keyword=$("#rankKeyword").value.trim(), storeName=$("#rankStore").value.trim();
  if(!keyword||!storeName) return;
  $("#rankResult").innerHTML=`<p class="empty">순위 확인 중이에요…</p>`;
  try{
    const r=await api("/api/rank-check",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({keyword,storeName})});
    if(!r.ok){
      $("#rankResult").innerHTML=`<p class="sample-note">⚠️ ${esc(r.error||"순위를 확인할 수 없어요.")}</p>`;
      return;
    }
    $("#rankResult").innerHTML=`<div class="report">
      <div class="grade">${r.found?`'${esc(keyword)}' 상위 5개 중 ${r.rank}위 노출`:`'${esc(keyword)}' 상위 5개에 미노출`}</div>
      <p>${esc(r.note||"")}</p>
      <ol class="rank-list">${r.results.map(x=>`<li class="${r.matched&&x.rank===r.rank?"mine":""}">
        <strong>${esc(x.name)}</strong> <span>${esc(x.category||"")}</span>
        <small>${esc(x.roadAddress||x.address||"")}</small></li>`).join("")}</ol>
      <p class="basis">네이버 지역검색 기준 · 조회 ${new Date(r.checkedAt).toLocaleString("ko-KR")} · 전체 결과 ${Number(r.total||0).toLocaleString("ko-KR")}건 중 상위 5개</p>
    </div>`;
  }catch(err){
    $("#rankResult").innerHTML=`<p class="sample-note">⚠️ 순위 조회에 실패했어요: ${esc(err.message)}</p>`;
  }
};
async function initDataMode(){
  try{
    const d=await api("/api/data-sources");
    dataMode=d.mode;
    $("#diagSub").textContent=d.mode==="live"
      ? "네이버·카카오 실데이터로 진단해요. 매장 검색으로 후보를 골라보세요."
      : "실데이터 API 키가 연결되지 않아 샘플 점수로 진단해요. 키를 연결하면 실제 데이터로 바뀝니다.";
  }catch(e){ /* 서버 없음 — 샘플 모드 유지 */ }
}

/* ---------- 방송·PPL 섭외 ---------- */
function renderCastingFilters(){
  const types=[...new Set(media.map(m=>m.type))];
  chipRow($("#castingFilter"),[["all","전체"],...types.map(t=>[t,t])],castingType,v=>{castingType=v;renderCastingFilters();loadCasting();});
}
async function loadCasting(){
  let list;
  try{ const p=new URLSearchParams(); if(castingType!=="all")p.set("type",castingType);
    list=(await api("/api/media?"+p)).media;
  }catch(e){ list=media.filter(m=>castingType==="all"||m.type===castingType); }
  $("#castingGrid").innerHTML=list.map(m=>`<article class="card"><div class="ic">${m.icon}</div>
    <div class="badges"><span class="badge">${esc(m.type)}</span></div>
    <h3>${esc(m.title)}</h3><p>${esc(m.desc)}</p><strong>${esc(m.priceRange)}</strong>
    <button class="btn" data-casting="${esc(m.title)}">추천받기</button></article>`).join("");
  document.querySelectorAll("[data-casting]").forEach(b=>b.onclick=()=>{
    $("#castingMedia").value=b.dataset.casting; $("#castingOk").hidden=true; $("#modalWrap").hidden=false;});
}
$("#closeModal").onclick=()=>$("#modalWrap").hidden=true;
$("#modalWrap").addEventListener("click",e=>{if(e.target.id==="modalWrap")$("#modalWrap").hidden=true;});
$("#castingForm").onsubmit=async e=>{
  e.preventDefault();
  const fd=new FormData(e.target);
  const lead={kind:"casting",media:fd.get("media"),budget:fd.get("budget"),schedule:fd.get("schedule"),contact:fd.get("contact"),biz,createdAt:new Date().toISOString()};
  let saved="서버";
  try{ await api("/api/leads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(lead)}); }
  catch(err){
    const arr=JSON.parse(localStorage.getItem("mn-leads")||"[]"); arr.push(lead);
    localStorage.setItem("mn-leads",JSON.stringify(arr)); saved="이 브라우저";
  }
  const ok=$("#castingOk"); ok.hidden=false;
  ok.textContent=`신청이 ${saved}에 저장됐어요. (데모: 실제 상담으로 이어지지 않습니다)`;
};

/* ---------- 회원 · 장바구니 · 주문 · 결제 ---------- */
let currentUser=null, pointBalance=0, paymentConfig={mode:"test",clientKey:null};
let cart=[]; try{ cart=JSON.parse(localStorage.getItem("mn-cart")||"[]"); }catch(e){ cart=[]; }
let pendingOrder=null; // 결제 대기 주문 (주문서 화면 상태)

function saveCart(){ localStorage.setItem("mn-cart",JSON.stringify(cart)); renderCartCount(); }
function renderCartCount(){
  const n=cart.reduce((s,i)=>s+i.qty,0);
  $("#cartCount").textContent=n?`(${n})`:"";
}
function priceForTitle(title){
  const norm=x=>String(x).replace(/\s|\(.*?\)/g,"");
  return prices.find(p=>p.title===title)||
         prices.find(p=>norm(p.title).startsWith(norm(title)))||
         prices.find(p=>norm(title).startsWith(norm(p.title)))||null;
}
function orderButtonHtml(service){
  const p=priceForTitle(service.title);
  if(!p||p.type==="quote") return "";
  return `<button class="btn primary" data-add-cart="${p.id}">주문하기</button>`;
}
function bindOrderButtons(){
  document.querySelectorAll("[data-add-cart]").forEach(b=>b.onclick=()=>addToCart(Number(b.dataset.addCart)));
}
function addToCart(priceId){
  const found=cart.find(i=>i.priceId===priceId);
  if(found) found.qty=Math.min(99,found.qty+1); else cart.push({priceId,qty:1});
  saveCart(); showView("cart");
}
function cartItems(){
  return cart.map(i=>{ const p=prices.find(x=>x.id===i.priceId); if(!p) return null;
    const unit=p.type==="free"?0:p.price;
    return {...i,title:p.title,category:p.category,unitPrice:unit,amount:unit*i.qty}; })
    .filter(Boolean);
}
function renderCart(){
  const items=cartItems();
  if(!items.length){
    $("#cartList").innerHTML=`<p class="empty">장바구니가 비어 있어요. 가격표에서 상품을 담아보세요.</p>`;
    $("#cartSummary").innerHTML=`<button class="btn primary" data-view="pricing">가격표 보기</button>`;
    return;
  }
  $("#cartList").innerHTML=items.map(i=>`<div class="price-row"><div><h3>${esc(i.title)}</h3>
    <span class="cat">${esc(i.category)} · ${won(i.unitPrice)}</span></div>
    <div class="qty-box"><button class="btn" data-qty="${i.priceId}:-1">−</button>
    <strong>${i.qty}</strong><button class="btn" data-qty="${i.priceId}:1">＋</button>
    <strong>${won(i.amount)}</strong>
    <button class="btn" data-remove="${i.priceId}">삭제</button></div></div>`).join("");
  const total=items.reduce((s,i)=>s+i.amount,0);
  $("#cartSummary").innerHTML=`<div class="quote-total"><span>합계 (부가세 포함)</span><strong>${won(total)}</strong></div>
    <button class="btn primary full" id="goCheckout">주문서 작성하기</button>`;
  document.querySelectorAll("[data-qty]").forEach(b=>b.onclick=()=>{
    const [id,d]=b.dataset.qty.split(":").map(Number);
    const it=cart.find(x=>x.priceId===id); if(it) it.qty=Math.max(1,Math.min(99,it.qty+d));
    saveCart(); renderCart(); });
  document.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{
    cart=cart.filter(x=>x.priceId!==Number(b.dataset.remove)); saveCart(); renderCart(); });
  $("#goCheckout").onclick=()=>{ if(!currentUser){ openAuth("login"); return; } renderCheckout(); showView("checkout"); };
}

/* 인증 모달 */
let authMode="login";
function openAuth(mode){
  authMode=mode;
  $("#authTitle").textContent=mode==="login"?"로그인":"회원가입";
  $("#authSubmit").textContent=mode==="login"?"로그인":"가입하고 시작하기";
  $("#signupFields").hidden=mode==="login";
  $("#authTabLogin").classList.toggle("active",mode==="login");
  $("#authTabSignup").classList.toggle("active",mode==="signup");
  $("#authError").hidden=true; $("#authWrap").hidden=false;
}
$("#closeAuth").onclick=()=>$("#authWrap").hidden=true;
$("#authWrap").addEventListener("click",e=>{if(e.target.id==="authWrap")$("#authWrap").hidden=true;});
$("#authTabLogin").onclick=()=>openAuth("login");
$("#authTabSignup").onclick=()=>openAuth("signup");
$("#authForm").onsubmit=async e=>{
  e.preventDefault();
  const fd=new FormData(e.target);
  const body={email:fd.get("email"),password:fd.get("password")};
  if(authMode==="signup"){ body.name=fd.get("name"); body.bizName=fd.get("bizName"); body.bizType=fd.get("bizType"); }
  try{
    const data=await postJson(authMode==="login"?"/api/auth/login":"/api/auth/signup",body);
    currentUser=data.user; pointBalance=data.pointBalance||0;
    $("#authWrap").hidden=true; renderAuthState();
    if(cart.length) renderCheckout(), showView("checkout"); else showView("mypage");
  }catch(err){
    const el=$("#authError"); el.hidden=false;
    el.textContent=err.message==="API 404"||err instanceof TypeError
      ? "서버 연결이 필요해요. node server.js로 실행한 주소에서 이용해 주세요." : err.message;
  }
};
function renderAuthState(){
  $("#loginBtn").textContent=currentUser?`👤 ${currentUser.name||currentUser.email}`:"로그인";
}
async function refreshMe(){
  try{ const d=await api("/api/auth/me"); currentUser=d.user; pointBalance=d.pointBalance; }
  catch(e){ currentUser=null; pointBalance=0; }
  renderAuthState();
}

/* 주문서 + 결제 */
function renderCheckout(){
  const items=cartItems();
  const subtotal=items.reduce((s,i)=>s+i.amount,0);
  $("#checkoutBody").innerHTML=`
    ${items.map(i=>`<div class="quote-row"><span>${esc(i.title)} × ${i.qty}</span><strong>${won(i.amount)}</strong></div>`).join("")}
    <form id="orderForm">
      <label>연락처<input name="contact" required placeholder="휴대폰 또는 이메일" value="${esc(currentUser?currentUser.email:"")}"></label>
      <label>요청사항<textarea name="request" rows="3" placeholder="진행에 필요한 내용을 적어주세요"></textarea></label>
      <label>포인트 사용 (보유 ${pointBalance.toLocaleString("ko-KR")}P)
        <input name="pointsUsed" type="number" min="0" max="${Math.min(pointBalance,subtotal)}" value="0"></label>
      <div class="quote-total"><span>주문 합계</span><strong id="checkoutTotal">${won(subtotal)}</strong></div>
      <p class="tiny">취소 규칙: 진행중 이전까지 마이페이지에서 취소할 수 있어요. 결제완료 후 취소하면 포인트는 반환·회수되고, 카드 환불은 관리자 확인 후 처리됩니다.</p>
      <p class="form-err" id="orderError" hidden></p>
      <button class="btn primary full" type="submit">주문하기</button>
    </form>
    <div id="paymentBox"></div>`;
  const form=$("#orderForm");
  form.pointsUsed.oninput=()=>{
    const use=Math.max(0,Math.min(Number(form.pointsUsed.value)||0,pointBalance,subtotal));
    $("#checkoutTotal").textContent=won(subtotal-use);
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const fd=new FormData(form);
    try{
      const data=await postJson("/api/orders",{
        items:cart.map(i=>({priceId:i.priceId,qty:i.qty})),
        contact:fd.get("contact"), request:fd.get("request"),
        pointsUsed:Number(fd.get("pointsUsed"))||0 });
      pendingOrder=data.order; paymentConfig=data.payment||paymentConfig;
      cart=[]; saveCart();
      renderPaymentBox();
    }catch(err){ const el=$("#orderError"); el.hidden=false; el.textContent=err.message; }
  };
}
function renderPaymentBox(){
  const o=pendingOrder; if(!o) return;
  const box=$("#paymentBox");
  if(o.status==="결제완료"){
    box.innerHTML=`<div class="comment">✅ 주문 ${esc(o.id)} 결제까지 완료됐어요. 마이페이지에서 진행 상태를 확인할 수 있어요.</div>
      <button class="btn primary full" data-view="mypage">마이페이지로 가기</button>`;
    return;
  }
  const test=paymentConfig.mode!=="toss";
  box.innerHTML=`<div class="report"><h3>결제</h3>
    <div class="quote-row"><span>주문번호</span><strong>${esc(o.id)}</strong></div>
    <div class="quote-row"><span>결제 금액</span><strong>${won(o.totalAmount)}</strong></div>
    ${test?`<p class="sample-note">🧪 테스트 결제 모드입니다. 실제 돈이 빠져나가지 않고 모의 승인으로 처리돼요.</p>`:""}
    <p class="form-err" id="payError" hidden></p>
    <button class="btn primary full" id="payBtn">${test?"테스트 결제하기":"카드로 결제하기"}</button></div>`;
  $("#payBtn").onclick=()=>payOrder(o);
}
async function payOrder(order){
  const errEl=$("#payError");
  try{
    if(paymentConfig.mode==="toss"&&paymentConfig.clientKey){
      await loadTossSdk();
      const toss=TossPayments(paymentConfig.clientKey);
      const payment=toss.payment({customerKey:currentUser.id});
      await payment.requestPayment({method:"CARD",amount:{currency:"KRW",value:order.totalAmount},
        orderId:order.id,orderName:order.items.map(i=>i.title).join(", ").slice(0,100),
        successUrl:location.origin+"/?payment=success",failUrl:location.origin+"/?payment=fail"});
      return; // 리다이렉트 후 handlePaymentReturn에서 승인
    }
    const data=await postJson("/api/payments/confirm",
      {orderId:order.id,amount:order.totalAmount,paymentKey:"test_"+Date.now()});
    pendingOrder=data.order; pointBalance=data.pointBalance;
    renderPaymentBox();
  }catch(err){
    if(errEl){ errEl.hidden=false; errEl.textContent=err.message; }
    postJson("/api/payments/fail",{orderId:order.id,code:"CLIENT_ERROR",message:err.message}).catch(()=>{});
  }
}
function loadTossSdk(){
  return new Promise((resolve,reject)=>{
    if(window.TossPayments) return resolve();
    const sc=document.createElement("script");
    sc.src="https://js.tosspayments.com/v2/standard";
    sc.onload=resolve; sc.onerror=reject; document.head.appendChild(sc);
  });
}
/* 토스 결제 후 돌아온 경우 승인 처리 */
async function handlePaymentReturn(){
  const q=new URLSearchParams(location.search);
  if(!q.get("payment")) return;
  history.replaceState(null,"",location.pathname);
  await refreshMe();
  if(q.get("payment")==="success"&&q.get("paymentKey")){
    try{
      const data=await postJson("/api/payments/confirm",{orderId:q.get("orderId"),
        paymentKey:q.get("paymentKey"),amount:Number(q.get("amount"))});
      pendingOrder=data.order; pointBalance=data.pointBalance;
      showView("checkout"); $("#checkoutBody").innerHTML=""; renderPaymentBox();
    }catch(err){ alert("결제 승인 실패: "+err.message); showView("mypage"); }
  }else{
    await postJson("/api/payments/fail",{orderId:q.get("orderId"),
      code:q.get("code")||"",message:q.get("message")||"결제 취소"}).catch(()=>{});
    alert("결제가 완료되지 않았어요. 마이페이지에서 다시 결제할 수 있어요.");
    showView("mypage");
  }
}

/* 마이페이지 */
async function renderMypage(){
  const body=$("#mypageBody");
  if(!currentUser){
    body.innerHTML=`<p class="empty">로그인하면 주문 내역과 포인트를 볼 수 있어요.</p>
      <button class="btn primary" id="mypageLogin">로그인 / 회원가입</button>`;
    $("#mypageLogin").onclick=()=>openAuth("login");
    return;
  }
  body.innerHTML=`<p>불러오는 중…</p>`;
  try{
    const [ordersData,pointsData]=await Promise.all([api("/api/orders"),api("/api/points")]);
    pointBalance=pointsData.balance; renderAuthState();
    const u=currentUser;
    body.innerHTML=`
      <div class="report"><h3>${esc(u.name||"회원")}님</h3>
        <p>${esc(u.email)} · 포인트 <strong>${pointBalance.toLocaleString("ko-KR")}P</strong></p>
        <form id="profileForm">
          <label>이름<input name="name" value="${esc(u.name||"")}"></label>
          <label>사업명<input name="bizName" value="${esc(u.bizName||"")}"></label>
          <label>사업 유형<select name="bizType">
            ${Object.entries(BIZ).map(([k,v])=>`<option value="${k}" ${u.bizType===k?"selected":""}>${v.label}</option>`).join("")}
          </select></label>
          <button class="btn" type="submit">내 정보 저장</button>
          <span class="form-ok" id="profileOk" hidden>저장됐어요.</span>
        </form>
        <form id="passwordForm">
          <label>현재 비밀번호<input name="currentPassword" type="password" required></label>
          <label>새 비밀번호<input name="newPassword" type="password" required minlength="8"></label>
          <button class="btn" type="submit">비밀번호 변경</button>
          <span class="form-ok" id="passwordOk" hidden>변경됐어요.</span>
          <p class="form-err" id="passwordErr" hidden></p>
        </form>
        <button class="btn outline" id="logoutBtn">로그아웃</button>
      </div>
      <h3>주문 내역</h3>
      ${ordersData.orders.length?ordersData.orders.map(o=>`<div class="report order-card">
        <div class="quote-row"><span><strong>${esc(o.id)}</strong> · ${new Date(o.createdAt).toLocaleString("ko-KR")}</span>
        <span class="badge">${esc(o.status)}</span></div>
        ${o.items.map(i=>`<div class="quote-row"><span>${esc(i.title)} × ${i.qty}</span><strong>${won(i.amount)}</strong></div>`).join("")}
        <div class="quote-row"><span>포인트 사용 / 적립</span><strong>-${(o.pointsUsed||0).toLocaleString("ko-KR")}P / +${(o.pointsEarned||0).toLocaleString("ko-KR")}P</strong></div>
        <div class="quote-total"><span>결제 금액</span><strong>${won(o.totalAmount)}</strong></div>
        ${o.refundPending?`<p class="sample-note">환불 처리 대기 중입니다. 관리자 확인 후 처리돼요.</p>`:""}
        <div class="card-actions">
          ${o.status==="결제대기"?`<button class="btn primary" data-pay-order="${esc(o.id)}">결제하기</button>`:""}
          ${["주문접수","결제대기","결제완료"].includes(o.status)?`<button class="btn" data-cancel-order="${esc(o.id)}">주문 취소</button>`:""}
        </div></div>`).join(""):`<p class="empty">아직 주문이 없어요.</p>`}
      <h3>포인트 내역</h3>
      ${pointsData.history.length?pointsData.history.slice(0,20).map(x=>
        `<div class="quote-row"><span>${esc(x.reason)} · ${new Date(x.at).toLocaleString("ko-KR")}</span>
         <strong>${x.amount>0?"+":""}${x.amount.toLocaleString("ko-KR")}P</strong></div>`).join("")
        :`<p class="empty">포인트 내역이 없어요.</p>`}`;
    $("#profileForm").onsubmit=async e=>{
      e.preventDefault(); const fd=new FormData(e.target);
      const d=await api("/api/auth/me",{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name:fd.get("name"),bizName:fd.get("bizName"),bizType:fd.get("bizType")})});
      currentUser=d.user; renderAuthState(); $("#profileOk").hidden=false;
    };
    $("#passwordForm").onsubmit=async e=>{
      e.preventDefault(); const fd=new FormData(e.target);
      try{ await postJson("/api/auth/change-password",
        {currentPassword:fd.get("currentPassword"),newPassword:fd.get("newPassword")});
        $("#passwordOk").hidden=false; $("#passwordErr").hidden=true; e.target.reset();
      }catch(err){ const el=$("#passwordErr"); el.hidden=false; el.textContent=err.message; }
    };
    $("#logoutBtn").onclick=async()=>{
      await postJson("/api/auth/logout",{}).catch(()=>{});
      currentUser=null; pointBalance=0; renderAuthState(); renderMypage();
    };
    document.querySelectorAll("[data-cancel-order]").forEach(b=>b.onclick=async()=>{
      if(!confirm("주문을 취소할까요?")) return;
      try{ await postJson("/api/orders/"+b.dataset.cancelOrder+"/cancel",{}); renderMypage(); }
      catch(err){ alert(err.message); }
    });
    document.querySelectorAll("[data-pay-order]").forEach(b=>b.onclick=async()=>{
      const o=ordersData.orders.find(x=>x.id===b.dataset.payOrder);
      pendingOrder=o; showView("checkout"); $("#checkoutBody").innerHTML=`<div id="paymentBox"></div>`;
      renderPaymentBox();
    });
  }catch(err){
    body.innerHTML=`<p class="empty">불러오지 못했어요: ${esc(err.message)}</p>`;
  }
}

/* ---------- 초기화 ---------- */
(async function init(){
  renderBiz(); setPlaceholder(); renderMessages(); restoreChat();
  try{ services=(await api("/api/services")).services; }catch(e){}
  try{ prices=(await api("/api/prices")).prices; }catch(e){}
  try{ media=(await api("/api/media")).media; }catch(e){}
  renderCatalogFilters(); renderPricingFilters(); renderCastingFilters();
  loadCatalog(); loadPricing(); loadCasting();
  renderCartCount(); refreshMe(); initDataMode();
  try{ paymentConfig=await api("/api/payments/config"); }catch(e){}
  handlePaymentReturn();
})();
