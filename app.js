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
  const res = await fetch(path, options);
  if(!res.ok) throw new Error("API "+res.status);
  return res.json();
}

/* ---------- 뷰 전환 ---------- */
function showView(name){
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active", v.id==="view-"+name));
  document.querySelectorAll("#sideNav button").forEach(b=>b.classList.toggle("active", b.dataset.view===name));
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show");
  window.scrollTo({top:0});
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-view]"); if(b) showView(b.dataset.view);
});
$("#openSide").onclick=()=>{$("#sidebar").classList.add("open");$("#scrim").classList.add("show");};
$("#closeSide").onclick=()=>showView(document.querySelector(".view.active").id.replace("view-",""));
$("#scrim").onclick=()=>{$("#sidebar").classList.remove("open");$("#scrim").classList.remove("show");};
$("#loginBtn").onclick=()=>alert("데모입니다. 실제 로그인은 연결되어 있지 않아요.");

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
      card.scores.map(s=>`<div class="bar-row"><span>${esc(s.area)}</span><div class="bar"><i style="width:${s.score}%"></i></div><strong>${s.score}</strong></div>`).join("")+
      (card.weak.length?`<p>약점 영역: ${card.weak.map(w=>`<span class="weak">${esc(w)}</span>`).join("")}</p>`:"")+
      `<div class="comment">${esc(card.comment)}</div>
      <p class="sample-note">⚠️ 입력값으로 생성한 샘플 점수이며 실제 매장 데이터가 아닙니다.</p></div>`;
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
    <button class="btn" data-consult="${esc(s.title)}">상담 시작</button></article>`).join("");
  $("#catalogEmpty").hidden=list.length>0;
  document.querySelectorAll("[data-consult]").forEach(b=>b.onclick=()=>sendChat(b.dataset.consult+" 상담하고 싶어"));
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
      :`${p.listPrice?`<del>${won(p.listPrice)}</del>`:""}<strong>${won(p.price)}</strong><small>부가세 포함</small>`}</div></div>`).join("")
    ||`<p class="empty">해당 카테고리 가격이 없어요.</p>`;
}

/* ---------- 매장 진단 ---------- */
function hashCode(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function localDiagnosis(name,type){
  const areas=["리뷰","노출","사진","SNS","채널 다양성"];
  const scores=areas.map((a,i)=>({area:a,score:35+(hashCode(name+"|"+type+"|"+a)%61)}));
  const total=Math.round(scores.reduce((s,x)=>s+x.score,0)/scores.length);
  const grade=total>=85?"A":total>=70?"B":total>=55?"C":total>=40?"D":"E";
  const weak=scores.filter(s=>s.score<55).map(s=>s.area);
  return {name,type,total,grade,scores,weak,
    comment:`'${name}'의 강점은 ${scores.reduce((a,b)=>a.score>b.score?a:b).area} 영역이에요. ${weak.length?weak.join(", ")+" 영역부터 보완하면 전체 점수가 빠르게 오를 수 있어요.":"전 영역이 고르게 갖춰져 있어요. 광고 테스트로 노출을 넓혀보세요."}`};
}
$("#diagForm").onsubmit=async e=>{
  e.preventDefault();
  const name=$("#diagName").value.trim(), type=$("#diagType").value;
  if(!name) return;
  let d;
  try{ d=await api("/api/diagnosis",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,type})}); }
  catch(err){ d=localDiagnosis(name,type); }
  $("#diagResult").innerHTML=`<div class="report">
    <div class="score-head"><div class="score-num">${d.total}</div>
      <div><div class="grade">${esc(d.name)} · ${d.grade}등급</div><div>${esc(d.type)} 종합 점수 (100점 만점)</div></div></div>
    ${d.scores.map(s=>`<div class="bar-row"><span>${esc(s.area)}</span><div class="bar"><i style="width:${s.score}%"></i></div><strong>${s.score}</strong></div>`).join("")}
    ${d.weak.length?`<p>약점 영역: ${d.weak.map(w=>`<span class="weak">${esc(w)}</span>`).join("")}</p>`:""}
    <div class="comment">🧭 나침 코멘트<br>${esc(d.comment)}</div>
    <p class="sample-note">⚠️ 이 리포트는 입력값으로 생성한 샘플 점수이며 실제 매장 데이터가 아닙니다.</p></div>`;
};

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

/* ---------- 초기화 ---------- */
(async function init(){
  renderBiz(); setPlaceholder(); renderMessages(); restoreChat();
  try{ services=(await api("/api/services")).services; }catch(e){}
  try{ prices=(await api("/api/prices")).prices; }catch(e){}
  try{ media=(await api("/api/media")).media; }catch(e){}
  renderCatalogFilters(); renderPricingFilters(); renderCastingFilters();
  loadCatalog(); loadPricing(); loadCasting();
})();
