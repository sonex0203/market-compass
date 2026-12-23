"use strict";
/* 마켓나침반 관리자 페이지 */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const fmtDate = iso => iso ? new Date(iso).toLocaleString("ko-KR") : "-";
const won = n => n === null || n === undefined ? "-" : Number(n).toLocaleString("ko-KR") + "원";

async function api(path, options){
  const res = await fetch(path, { credentials: "same-origin",
    headers: { "Content-Type": "application/json" }, ...options });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || ("요청 실패 " + res.status)), { status: res.status });
  return data;
}

/* ---------- 로그인 ---------- */
function showLogin(){ $("#loginView").hidden = false; $("#adminView").hidden = true; }
function showAdmin(){ $("#loginView").hidden = true; $("#adminView").hidden = false; loadDashboard(); }

$("#loginForm").onsubmit = async e => {
  e.preventDefault();
  const err = $("#loginError"); err.hidden = true;
  try {
    await api("/api/admin/login", { method: "POST",
      body: JSON.stringify({ password: $("#loginPassword").value }) });
    $("#loginPassword").value = "";
    showAdmin();
  } catch (ex) { err.textContent = ex.message; err.hidden = false; }
};
$("#logoutBtn").onclick = async () => {
  await api("/api/admin/logout", { method: "POST" }).catch(() => {});
  showLogin();
};

/* ---------- 탭 ---------- */
const loaders = { dashboard: loadDashboard, leads: loadLeads, conversations: loadConversations,
  services: () => loadCollection("services"), prices: () => loadCollection("prices"),
  media: () => loadCollection("media") };
$("#tabs").addEventListener("click", e => {
  const tab = e.target.dataset.tab; if (!tab) return;
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b === e.target));
  for (const name of Object.keys(loaders)) $("#tab-" + name).hidden = name !== tab;
  loaders[tab]();
});

/* ---------- 대시보드 ---------- */
async function loadDashboard(){
  let s;
  try { s = await api("/api/admin/stats"); }
  catch (e) { if (e.status === 401) return showLogin(); throw e; }
  const cards = [
    [s.leads.total, "상담 신청 (신규 " + s.leads.byStatus["신규"] + ")"],
    [s.diagnoses.total, "진단 실행" + (s.diagnoses.avgScore !== null ? " · 평균 " + s.diagnoses.avgScore + "점" : "")],
    [s.conversations ? s.conversations.total : 0, "채팅 대화"],
    [s.services, "서비스"], [s.prices, "가격 항목"], [s.media, "매체"],
  ];
  $("#statCards").innerHTML = cards.map(([n, label]) =>
    `<div class="card"><div class="num">${n}</div><div class="label">${esc(label)}</div></div>`).join("");
  $("#recentLeads").innerHTML = s.leads.recent.length
    ? s.leads.recent.map(l => `<p><span class="badge">${esc(l.status)}</span>
        <strong>${esc(l.contact || "-")}</strong> ${esc(l.media || l.service || "")}
        <span class="muted">${fmtDate(l.receivedAt)}</span></p>`).join("")
    : '<p class="muted">아직 신청이 없습니다.</p>';
  $("#recentDiagnoses").innerHTML = s.diagnoses.recent.length
    ? s.diagnoses.recent.map(d => `<p><strong>${esc(d.name)}</strong> ${d.total}점 (${esc(d.grade)})
        <span class="muted">${fmtDate(d.at)}</span></p>`).join("")
    : '<p class="muted">아직 진단 기록이 없습니다.</p>';
}

/* ---------- 리드 ---------- */
$("#leadStatusFilter").onchange = loadLeads;
async function loadLeads(){
  const status = $("#leadStatusFilter").value;
  const { leads } = await api("/api/admin/leads" + (status ? "?status=" + encodeURIComponent(status) : ""));
  if (!leads.length) { $("#leadTable").innerHTML = '<div class="empty">신청 내역이 없습니다.</div>'; return; }
  const statuses = ["신규", "상담중", "완료", "보류"];
  $("#leadTable").innerHTML = `<table><thead><tr>
    <th>접수 시각</th><th>연락처</th><th>내용</th><th>상태</th><th></th></tr></thead><tbody>` +
    leads.map(l => `<tr>
      <td>${fmtDate(l.receivedAt)}</td>
      <td><strong>${esc(l.contact || "-")}</strong>${l.name ? "<br>" + esc(l.name) : ""}</td>
      <td>${esc([l.media, l.service, l.budget, l.schedule, l.message].filter(Boolean).join(" · ") || "-")}</td>
      <td><select data-lead-status="${esc(l.id)}">
        ${statuses.map(s => `<option ${s === l.status ? "selected" : ""}>${s}</option>`).join("")}
      </select></td>
      <td><button class="danger" data-lead-delete="${esc(l.id)}">삭제</button></td>
    </tr>`).join("") + "</tbody></table>";
  document.querySelectorAll("[data-lead-status]").forEach(sel => sel.onchange = async () => {
    await api("/api/admin/leads", { method: "PATCH",
      body: JSON.stringify({ id: sel.dataset.leadStatus, status: sel.value }) });
  });
  document.querySelectorAll("[data-lead-delete]").forEach(btn => btn.onclick = async () => {
    if (!confirm("이 신청을 삭제할까요?")) return;
    await api("/api/admin/leads", { method: "DELETE",
      body: JSON.stringify({ id: btn.dataset.leadDelete }) });
    loadLeads();
  });
}

/* ---------- 대화 기록 ---------- */
async function loadConversations(){
  const { conversations } = await api("/api/admin/conversations");
  if (!conversations.length) {
    $("#conversationList").innerHTML = '<div class="empty">대화 기록이 없습니다.</div>'; return;
  }
  $("#conversationList").innerHTML = `<table><thead><tr>
    <th>최근 대화</th><th>사업/목표</th><th>메시지</th><th></th></tr></thead><tbody>` +
    conversations.map(c => `<tr>
      <td>${fmtDate(c.updatedAt)}<br><span class="muted">${esc(c.lastMessage)}</span></td>
      <td><strong>${esc(c.name || "-")}</strong><br>${esc(c.goal || "")}
        ${c.leadId ? '<br><span class="badge">상담 신청됨</span>' : ""}</td>
      <td>${c.messageCount}개<br><span class="muted">${esc(c.stage)}</span></td>
      <td><button data-conv="${esc(c.id)}">보기</button></td></tr>`).join("") + "</tbody></table>";
  document.querySelectorAll("[data-conv]").forEach(b => b.onclick = () => loadConversationDetail(b.dataset.conv));
}
async function loadConversationDetail(id){
  const { conversation: c } = await api("/api/admin/conversations/" + id);
  $("#conversationDetail").innerHTML =
    `<p class="muted">${esc(BIZ_LABELS[c.biz] || c.biz)} · ${fmtDate(c.createdAt)} 시작` +
    (c.slots.name ? ` · 사업: ${esc(c.slots.name)}` : "") +
    (c.slots.goal ? ` · 목표: ${esc(c.slots.goal)}` : "") +
    (c.slots.budget ? ` · 예산: ${esc(c.slots.budget)}` : "") + `</p>` +
    c.messages.map(m => `<div class="conv-msg ${m.role}"><strong>${m.role === "user" ? "사용자" : "나침"}</strong>
      <span class="muted">${fmtDate(m.at)}</span><p>${esc(m.text)}</p>` +
      (m.cards && m.cards.length ? `<p class="muted">카드: ${m.cards.map(x =>
        x.type === "recommendations" ? "추천(" + x.items.map(i => esc(i.title)).join(", ") + ")"
        : x.type === "diagnosis" ? `진단 ${x.total}점`
        : x.type === "quote" ? "견적 " + esc(x.rangeLabel) : esc(x.type)).join(" · ")}</p>` : "") +
      `</div>`).join("");
}

/* ---------- 카탈로그 CRUD ---------- */
const BIZ_LABELS = { offline: "오프라인 매장", online: "온라인 셀러", startup: "스타트업·기업" };
const COLUMNS = {
  services: { el: "#serviceTable", head: ["", "제목", "카테고리", "사업 유형", "배지", ""],
    row: s => `<td>${esc(s.icon)}</td><td><strong>${esc(s.title)}</strong><br>
      <span class="muted">${esc(s.desc)}</span></td><td>${esc(s.category)}</td>
      <td>${(s.biz || []).map(b => BIZ_LABELS[b] || b).join(", ")}</td>
      <td>${(s.badges || []).map(b => `<span class="badge">${esc(b)}</span>`).join(" ")}</td>` },
  prices: { el: "#priceTable", head: ["제목", "카테고리", "유형", "가격", "정가", ""],
    row: p => `<td><strong>${esc(p.title)}</strong></td><td>${esc(p.category)}</td>
      <td>${{ free: "무료", fixed: "공개가", quote: "견적형" }[p.type] || esc(p.type)}</td>
      <td>${won(p.price)}</td><td>${won(p.listPrice)}</td>` },
  media: { el: "#mediaTable", head: ["", "제목", "유형", "단가 범위", "설명", ""],
    row: m => `<td>${esc(m.icon)}</td><td><strong>${esc(m.title)}</strong></td>
      <td>${esc(m.type)}</td><td>${esc(m.priceRange)}</td><td>${esc(m.desc)}</td>` },
};
let cache = { services: [], prices: [], media: [] };

async function loadCollection(name){
  const data = await api("/api/admin/" + name);
  cache[name] = data[name];
  const col = COLUMNS[name];
  if (!cache[name].length) { $(col.el).innerHTML = '<div class="empty">항목이 없습니다.</div>'; return; }
  $(col.el).innerHTML = `<table><thead><tr>${col.head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>` +
    cache[name].map(item => `<tr>${col.row(item)}
      <td><div class="row-actions">
        <button data-edit="${name}:${item.id}">수정</button>
        <button class="danger" data-delete="${name}:${item.id}">삭제</button>
      </div></td></tr>`).join("") + "</tbody></table>";
  document.querySelectorAll(`[data-edit^="${name}:"]`).forEach(b => b.onclick = () => {
    const id = Number(b.dataset.edit.split(":")[1]);
    openEditor(name, cache[name].find(x => x.id === id));
  });
  document.querySelectorAll(`[data-delete^="${name}:"]`).forEach(b => b.onclick = async () => {
    if (!confirm("이 항목을 삭제할까요?")) return;
    await api("/api/admin/" + name, { method: "DELETE",
      body: JSON.stringify({ id: Number(b.dataset.delete.split(":")[1]) }) });
    loadCollection(name);
  });
}
document.querySelectorAll("[data-add]").forEach(b =>
  b.onclick = () => openEditor(b.dataset.add, null));

/* ---------- 편집 모달 ---------- */
const FIELDS = {
  services: [
    ["icon", "아이콘 (이모지)", "text"], ["title", "제목 *", "text"],
    ["desc", "설명", "textarea"], ["category", "카테고리 *", "text"],
    ["biz", "사업 유형 *", "biz"], ["badges", "배지 (쉼표 구분)", "badges"],
  ],
  prices: [
    ["title", "제목 *", "text"], ["category", "카테고리 *", "text"],
    ["type", "유형 *", "priceType"], ["price", "가격 (원, 견적형은 비움)", "number"],
    ["listPrice", "정가 (원, 없으면 비움)", "number"],
  ],
  media: [
    ["icon", "아이콘 (이모지)", "text"], ["title", "제목 *", "text"],
    ["type", "매체 유형 * (방송/라디오/연예인/인플루언서)", "text"],
    ["priceRange", "단가 범위", "text"], ["desc", "설명", "textarea"],
  ],
};
const TITLES = { services: "서비스", prices: "가격", media: "매체" };
let editing = null;

function fieldHtml([key, label, kind], item){
  const v = item ? item[key] : "";
  if (kind === "textarea")
    return `<div class="field"><label>${label}</label><textarea name="${key}" rows="2">${esc(v)}</textarea></div>`;
  if (kind === "biz")
    return `<div class="field"><label>${label}</label><div class="checks">` +
      Object.entries(BIZ_LABELS).map(([k, l]) =>
        `<label><input type="checkbox" name="biz" value="${k}" ${(v || []).includes(k) ? "checked" : ""}>${l}</label>`).join("") +
      "</div></div>";
  if (kind === "badges")
    return `<div class="field"><label>${label}</label><input name="${key}" value="${esc((v || []).join(", "))}"></div>`;
  if (kind === "priceType")
    return `<div class="field"><label>${label}</label><select name="${key}">` +
      [["free", "무료"], ["fixed", "공개가"], ["quote", "견적형"]]
        .map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${l}</option>`).join("") +
      "</select></div>";
  return `<div class="field"><label>${label}</label>
    <input name="${key}" type="${kind}" value="${esc(v ?? "")}"></div>`;
}
function openEditor(name, item){
  editing = { name, id: item ? item.id : null };
  $("#modalTitle").textContent = TITLES[name] + (item ? " 수정" : " 추가");
  $("#modalFields").innerHTML = FIELDS[name].map(f => fieldHtml(f, item)).join("");
  $("#modalError").hidden = true;
  $("#modalWrap").hidden = false;
}
$("#modalCancel").onclick = () => { $("#modalWrap").hidden = true; };
$("#editForm").onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const body = {};
  for (const [key, , kind] of FIELDS[editing.name]){
    if (kind === "biz") body.biz = fd.getAll("biz");
    else if (kind === "badges") body.badges = String(fd.get("badges") || "").split(",").map(s => s.trim()).filter(Boolean);
    else if (kind === "number") body[key] = fd.get(key) === "" ? null : Number(fd.get(key));
    else body[key] = fd.get(key);
  }
  try {
    if (editing.id === null)
      await api("/api/admin/" + editing.name, { method: "POST", body: JSON.stringify(body) });
    else
      await api("/api/admin/" + editing.name, { method: "PUT",
        body: JSON.stringify({ id: editing.id, ...body }) });
    $("#modalWrap").hidden = true;
    loadCollection(editing.name);
  } catch (ex) {
    const err = $("#modalError"); err.textContent = ex.message; err.hidden = false;
  }
};

/* ---------- 초기화: 세션 있으면 바로 관리자 화면 ---------- */
(async () => {
  try { await api("/api/admin/stats"); showAdmin(); }
  catch { showLogin(); }
})();
