"use strict";
/* 실제 데이터 소스 모듈 — NAVER API HUB 검색 API + 카카오 로컬 API
   키가 없으면 해당 소스는 비활성 상태로 두고, 호출 오류·타임아웃 시
   예외를 던지지 않고 { ok:false } 로 반환해 호출 쪽이 샘플 모드로 폴백하게 합니다.
   fetchImpl / now / cacheFile 을 주입할 수 있어 실제 키 없이 모의 응답으로 검증 가능합니다.
   실제 키는 환경변수로만 주입하세요. 코드에 하드코딩 금지. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000; // 1시간

const stripHtml = s => String(s || "").replace(/<[^>]*>/g, "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const normalizeName = s => stripHtml(s).replace(/[\s()\[\]·・.,-]/g, "").toLowerCase();
const clampScore = n => Math.max(5, Math.min(98, Math.round(n)));

/* 2027-01-25부터 검색 API total은 200 초과 시 200으로 반환됩니다.
   적용일 이후 total이 정확히 200이면 실제 언급량은 200건 이상이라는 뜻이라
   표기를 그렇게 바꾸고, 점수 산정도 200을 상한으로 맞춰 적용 전후 점수가
   갑자기 떨어지지 않게 합니다. */
const TOTAL_CAP = 200;
const TOTAL_CAP_FROM = Date.UTC(2027, 0, 24, 15, 0, 0); // 2027-01-25 00:00 KST
const isTotalAtCap = total => total === TOTAL_CAP && Date.now() >= TOTAL_CAP_FROM;
const formatMentionTotal = total =>
  isTotalAtCap(total) ? "200건 이상" : Number(total || 0).toLocaleString("ko-KR") + "건";

function createDataSources(env, options){
  env = env || {};
  options = options || {};
  const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch : null);
  const now = options.now || (() => Date.now());
  const timeoutMs = options.timeoutMs || Number(env.DATA_API_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  const cacheTtlMs = options.cacheTtlMs != null ? options.cacheTtlMs
    : (Number(env.DATA_CACHE_TTL_MS) || DEFAULT_CACHE_TTL_MS);
  const cacheFile = options.cacheFile || null;

  const naverId = env.NAVER_CLIENT_ID || "";
  const naverSecret = env.NAVER_CLIENT_SECRET || "";
  const kakaoKey = env.KAKAO_REST_API_KEY || "";

  const sources = {
    naverLocal:    { label: "네이버 지역검색", configured: !!(naverId && naverSecret) },
    naverBlog:     { label: "네이버 블로그 검색", configured: !!(naverId && naverSecret) },
    naverWeb:      { label: "네이버 웹문서 검색", configured: !!(naverId && naverSecret) },
    kakaoLocal:    { label: "카카오 로컬 장소검색", configured: !!kakaoKey },
  };
  for (const s of Object.values(sources))
    Object.assign(s, { calls: 0, cacheHits: 0, lastSuccessAt: null, lastFailureAt: null, lastError: null });

  /* ---------- 캐시 (메모리 + 선택적 파일) ---------- */
  let cache = {};
  if (cacheFile){
    try { const v = JSON.parse(fs.readFileSync(cacheFile, "utf8")); if (v && typeof v === "object") cache = v; }
    catch { cache = {}; }
  }
  function cacheGet(key){
    const hit = cache[key];
    if (!hit) return null;
    if (now() - hit.at > cacheTtlMs){ delete cache[key]; return null; }
    return hit;
  }
  function cacheSet(key, value){
    cache[key] = { at: now(), value };
    /* 오래된 항목 정리 (최대 500개) */
    const keys = Object.keys(cache);
    if (keys.length > 500)
      keys.sort((a, b) => cache[a].at - cache[b].at).slice(0, keys.length - 500)
        .forEach(k => delete cache[k]);
    if (cacheFile){
      try {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        const tmp = cacheFile + ".tmp-" + crypto.randomBytes(6).toString("hex");
        fs.writeFileSync(tmp, JSON.stringify(cache));
        fs.renameSync(tmp, cacheFile);
      } catch { /* 캐시 저장 실패는 무시 */ }
    }
  }

  /* ---------- 공통 호출 (캐시·상태 기록·폴백) ---------- */
  async function callSource(sourceKey, cacheKey, requestFn, parseFn){
    const src = sources[sourceKey];
    const base = { source: sourceKey, label: src.label, configured: src.configured,
                   cached: false, fetchedAt: new Date(now()).toISOString() };
    if (!src.configured) return { ...base, ok: false, disabled: true, error: "API 키 미설정" };
    if (!fetchImpl) return { ...base, ok: false, error: "fetch 사용 불가 (Node 18 이상 필요)" };
    const hit = cacheGet(cacheKey);
    if (hit){
      src.cacheHits++;
      return { ...base, ok: true, cached: true,
               fetchedAt: new Date(hit.at).toISOString(), data: hit.value };
    }
    src.calls++;
    try {
      const res = await requestFn();
      const body = await res.json().catch(() => ({}));
      if (!res.ok){
        const msg = (body && (body.errorMessage || body.message || body.msg)) || ("HTTP " + res.status);
        throw new Error(src.label + " 오류: " + msg);
      }
      const data = parseFn(body);
      src.lastSuccessAt = new Date(now()).toISOString();
      src.lastError = null;
      cacheSet(cacheKey, data);
      return { ...base, ok: true, data };
    } catch (e) {
      src.lastFailureAt = new Date(now()).toISOString();
      src.lastError = String(e.message || e).slice(0, 200);
      return { ...base, ok: false, error: src.lastError };
    }
  }
  const naverHeaders = () => ({ "X-NCP-APIGW-API-KEY-ID": naverId, "X-NCP-APIGW-API-KEY": naverSecret });
  const naverGet = url => fetchImpl(url, { headers: naverHeaders(),
    signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined });
  const qs = params => new URLSearchParams(params).toString();

  /* ---------- 네이버 지역검색: 매장 검색 / 플레이스 등록 여부 ---------- */
  function searchLocal(query, display){
    const q = String(query || "").trim();
    const n = Math.min(5, Math.max(1, display || 5)); // 지역검색 display 최대 5
    return callSource("naverLocal", `naverLocal:${q}:${n}`,
      () => naverGet("https://naverapihub.apigw.ntruss.com/search/v1/local?" +
                     qs({ query: q, display: n, sort: "random" })),
      body => ({
        total: Number(body.total) || 0,
        items: (body.items || []).map(it => ({
          source: "naver", name: stripHtml(it.title), category: stripHtml(it.category),
          description: stripHtml(it.description), telephone: it.telephone || "",
          address: it.address || "", roadAddress: it.roadAddress || "",
          link: it.link || "", mapx: it.mapx || "", mapy: it.mapy || "",
        })),
      }));
  }

  /* ---------- 네이버 블로그 검색: 언급 수 / 최근 글 ----------
     2027-01-25부터 NAVER API HUB 검색 API에서 sort=date(날짜순)가 미제공되고
     display 최대 20, total 최대 200으로 축소됩니다 (2026-12-24 공지).
     그래서 정확도순(sim)으로 받아온 뒤 작성일 내림차순으로 다시 정렬하고,
     최근 글 표본을 확보하려고 display 상한을 20으로 둡니다. */
  function searchBlog(query, display){
    const q = String(query || "").trim();
    const n = Math.min(20, Math.max(1, display || 5));
    return callSource("naverBlog", `naverBlog:${q}:${n}`,
      () => naverGet("https://naverapihub.apigw.ntruss.com/search/v1/blog?" +
                     qs({ query: q, display: n, sort: "sim" })),
      body => ({
        total: Number(body.total) || 0,
        items: (body.items || []).map(it => ({
          title: stripHtml(it.title), link: it.link || "",
          description: stripHtml(it.description), bloggerName: stripHtml(it.bloggername),
          postDate: it.postdate || "", // YYYYMMDD
        })).sort((a, b) => String(b.postDate).localeCompare(String(a.postDate))),
      }));
  }

  /* ---------- 네이버 웹문서 검색: 웹 언급량 (셀러·브랜드용) ----------
     쇼핑 검색 API는 2026-07-31 종료되어 웹문서(webkr) 언급량으로 대체합니다. */
  function searchWeb(query, display){
    const q = String(query || "").trim();
    const n = Math.min(20, Math.max(1, display || 10));
    return callSource("naverWeb", `naverWeb:${q}:${n}`,
      () => naverGet("https://naverapihub.apigw.ntruss.com/search/v1/webkr?" +
                     qs({ query: q, display: n, sort: "sim" })),
      body => ({
        total: Number(body.total) || 0,
        items: (body.items || []).map(it => ({
          title: stripHtml(it.title), link: it.link || "",
          description: stripHtml(it.description),
        })),
      }));
  }

  /* ---------- 카카오 로컬: 장소 교차 확인 ---------- */
  function searchKakao(query, size){
    const q = String(query || "").trim();
    const n = Math.min(15, Math.max(1, size || 5));
    return callSource("kakaoLocal", `kakaoLocal:${q}:${n}`,
      () => fetchImpl("https://dapi.kakao.com/v2/local/search/keyword.json?" +
                      qs({ query: q, size: n }),
                      { headers: { Authorization: "KakaoAK " + kakaoKey },
                        signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined }),
      body => ({
        total: Number(body.meta && body.meta.total_count) || 0,
        items: (body.documents || []).map(d => ({
          source: "kakao", name: d.place_name || "", category: d.category_name || "",
          telephone: d.phone || "", address: d.address_name || "",
          roadAddress: d.road_address_name || "", link: d.place_url || "",
          x: d.x || "", y: d.y || "",
        })),
      }));
  }

  /* ---------- 매장 후보 통합 검색 (네이버 + 카카오) ---------- */
  async function searchStores(query){
    const [local, kakao] = await Promise.all([searchLocal(query, 5), searchKakao(query, 5)]);
    const seen = new Set(); const candidates = [];
    for (const r of [local, kakao]){
      if (!r.ok) continue;
      for (const item of r.data.items){
        const key = normalizeName(item.name) + "|" + normalizeName(item.roadAddress || item.address);
        if (seen.has(key)) continue;
        seen.add(key); candidates.push(item);
      }
    }
    return { query: String(query || "").trim(), candidates,
             configured: local.configured || kakao.configured,
             sources: [sourceSummary(local), sourceSummary(kakao)],
             checkedAt: new Date(now()).toISOString() };
  }

  /* ---------- 키워드 노출 순위 체크 (네이버 지역검색 상위 5) ---------- */
  async function checkRank(keyword, storeName){
    const kw = String(keyword || "").trim(), name = String(storeName || "").trim();
    const local = await searchLocal(kw, 5);
    const out = { keyword: kw, storeName: name, configured: local.configured,
                  checkedRange: 5, checkedAt: new Date(now()).toISOString(),
                  sources: [sourceSummary(local)] };
    if (!local.ok)
      return { ...out, ok: false, found: false, rank: null, results: [],
               error: local.disabled ? "네이버 API 키가 설정되지 않아 순위를 확인할 수 없습니다."
                                     : local.error };
    const target = normalizeName(name);
    const results = local.data.items.map((it, i) => ({ rank: i + 1, ...it }));
    const match = results.find(r => {
      const rn = normalizeName(r.name);
      return rn === target || rn.includes(target) || target.includes(rn);
    });
    return { ...out, ok: true, total: local.data.total, results,
             found: !!match, rank: match ? match.rank : null,
             matched: match || null,
             note: match ? `'${kw}' 검색 상위 5개 중 ${match.rank}위에 노출되고 있어요.`
                         : `'${kw}' 검색 상위 5개 안에 '${name}'이(가) 보이지 않아요. 플레이스 정보 정비와 리뷰 확보부터 점검해 보세요.` };
  }

  function sourceSummary(r){
    return { source: r.source, label: r.label, configured: r.configured, ok: r.ok,
             cached: !!r.cached, fetchedAt: r.fetchedAt,
             error: r.ok ? null : (r.error || null) };
  }

  function status(){
    const list = Object.entries(sources).map(([key, s]) => ({ key, ...s }));
    return { anyConfigured: list.some(s => s.configured),
             naverConfigured: sources.naverLocal.configured,
             kakaoConfigured: sources.kakaoLocal.configured,
             cacheTtlMs, sources: list };
  }

  return { searchLocal, searchBlog, searchWeb, searchKakao,
           searchStores, checkRank, status, sourceSummary };
}

/* ---------- 실데이터 기반 진단 점수 산정 ----------
   입력: { name, type, candidate, local, blog, kakao, web, sampleScores }
   local/blog/kakao/web 은 createDataSources 메서드의 반환값.
   하나라도 실제 조회에 성공하면 sample:false, 전부 실패/비활성이면 null 반환(샘플 폴백).
   사진처럼 API로 확인할 수 없는 영역은 sampleScores를 추정값으로 쓰고 basis로 구분합니다. */
function buildRealDiagnosis(input){
  const { name, type, candidate, local, blog, kakao, web, sampleScores } = input;
  const results = [local, blog, kakao, web].filter(Boolean);
  const okResults = results.filter(r => r.ok);
  if (!okResults.length) return null;

  const target = normalizeName(candidate && candidate.name ? candidate.name : name);
  const matchIn = items => (items || []).findIndex(it => {
    const n = normalizeName(it.name);
    return n === target || n.includes(target) || target.includes(n);
  });
  const localItems = local && local.ok ? local.data.items : [];
  const kakaoItems = kakao && kakao.ok ? kakao.data.items : [];
  const localRank = matchIn(localItems);           // -1 = 미노출/미확인
  const kakaoRank = matchIn(kakaoItems);
  const store = candidate || (localRank >= 0 ? localItems[localRank]
                             : kakaoRank >= 0 ? kakaoItems[kakaoRank] : null);
  const blogTotal = blog && blog.ok ? blog.data.total : null;
  const recentPosts = blog && blog.ok
    ? blog.data.items.filter(it => {
        if (!/^\d{8}$/.test(it.postDate)) return false;
        const d = new Date(+it.postDate.slice(0, 4), +it.postDate.slice(4, 6) - 1, +it.postDate.slice(6, 8));
        return Date.now() - d.getTime() <= 90 * 24 * 60 * 60 * 1000;
      }).length
    : null;
  const webTotal = web && web.ok ? web.data.total : null;

  const sampleOf = area => {
    const s = (sampleScores || []).find(x => x.area === area);
    return s ? s.score : 50;
  };
  const logScore = (count, base, per) =>
    count == null ? null : clampScore(base + Math.log10(count + 1) * per);

  /* 리뷰: 블로그 언급량을 대리 지표로 사용 (실제 리뷰 수는 공개 API로 확인 불가).
     total 상한 200에 맞춰 200건 이상이면 만점에 가깝게 봅니다. */
  const blogTotalCapped = blogTotal != null ? Math.min(blogTotal, TOTAL_CAP) : null;
  const reviewScore = blogTotalCapped != null ? logScore(blogTotalCapped, 25, 27) : sampleOf("리뷰");
  /* 노출: 지역검색 노출 순위 + 카카오 교차 확인 */
  let exposureScore, exposureDetail;
  if (local && local.ok){
    exposureScore = localRank >= 0 ? [92, 84, 76, 68, 60][localRank] : 28;
    exposureDetail = localRank >= 0
      ? `네이버 지역검색 '${name}' 상위 ${localRank + 1}위 노출`
      : `네이버 지역검색 상위 5개에 '${name}' 미노출`;
    if (kakao && kakao.ok){
      exposureScore += kakaoRank >= 0 ? 5 : -5;
      exposureDetail += kakaoRank >= 0 ? " · 카카오맵에도 등록 확인" : " · 카카오맵 미확인";
    }
  } else if (kakao && kakao.ok){
    exposureScore = kakaoRank >= 0 ? 70 : 30;
    exposureDetail = kakaoRank >= 0 ? "카카오맵 장소 등록 확인 (네이버 미조회)" : "카카오맵에서 장소를 찾지 못함";
  } else {
    exposureScore = sampleOf("노출"); exposureDetail = "노출 데이터 조회 불가 — 추정값";
  }
  exposureScore = clampScore(exposureScore);
  /* 사진: 공개 API로 확인 불가 → 추정 */
  const photoScore = sampleOf("사진");
  /* SNS: 정확도순 상위 글 중 최근 90일 글 수(최대 5건까지 반영) + 전체 언급량(상한 200) */
  const snsScore = recentPosts != null
    ? clampScore(25 + Math.min(recentPosts, 5) * 11 + Math.log10((blogTotalCapped || 0) + 1) * 8)
    : sampleOf("SNS");
  /* 채널 다양성: 확인된 채널 수 (네이버 플레이스/블로그/카카오/웹문서) */
  const channels = [];
  if (localRank >= 0) channels.push("네이버 플레이스");
  if (blogTotal > 0) channels.push("블로그");
  if (kakaoRank >= 0) channels.push("카카오맵");
  if (webTotal > 0) channels.push("웹문서");
  const channelScore = clampScore(20 + channels.length * 19);

  const scores = [
    { area: "리뷰", score: reviewScore, basis: blogTotal != null ? "실데이터" : "추정",
      detail: blogTotal != null
        ? `블로그 언급 ${formatMentionTotal(blogTotal)} 기준 대리 지표 (실제 리뷰 수 아님)`
        : "블로그 데이터 조회 불가 — 추정값" },
    { area: "노출", score: exposureScore,
      basis: (local && local.ok) || (kakao && kakao.ok) ? "실데이터" : "추정",
      detail: exposureDetail },
    { area: "사진", score: photoScore, basis: "추정",
      detail: "사진 수·품질은 공개 API로 확인 불가 — 추정값" },
    { area: "SNS", score: snsScore, basis: recentPosts != null ? "실데이터" : "추정",
      detail: recentPosts != null
        ? `정확도순 상위 ${blog.data.items.length}건 중 최근 90일 블로그 글 ${recentPosts}건`
        : "블로그 데이터 조회 불가 — 추정값" },
    { area: "채널 다양성", score: channelScore, basis: "실데이터",
      detail: channels.length ? "확인된 채널: " + channels.join(", ") : "확인된 온라인 채널 없음" },
  ];
  const total = Math.round(scores.reduce((s, x) => s + x.score, 0) / scores.length);
  const grade = total >= 85 ? "A" : total >= 70 ? "B" : total >= 55 ? "C" : total >= 40 ? "D" : "E";
  const weak = scores.filter(s => s.score < 55).map(s => s.area);
  const best = scores.reduce((a, b) => a.score > b.score ? a : b).area;
  const comment = `'${name}'의 강점은 ${best} 영역이에요. ` +
    (weak.length ? `${weak.join(", ")} 영역부터 보완하면 전체 점수가 빠르게 오를 수 있어요.`
                 : "전 영역이 고르게 갖춰져 있어요. 광고 테스트로 노출을 넓혀보세요.") +
    (local && local.ok && localRank < 0
      ? " 특히 네이버 지역검색에 매장이 보이지 않아 플레이스 등록·정보 정비부터 확인해 보세요." : "");

  const sourceRows = results.map(r => ({
    source: r.source, label: r.label, ok: r.ok, configured: r.configured,
    cached: !!r.cached, fetchedAt: r.fetchedAt, error: r.ok ? null : (r.error || null),
    summary: !r.ok ? (r.disabled ? "키 미설정으로 조회 안 함" : "조회 실패 — " + (r.error || ""))
      : r.source === "naverLocal" ? `지역검색 결과 ${r.data.total.toLocaleString("ko-KR")}건 중 상위 ${r.data.items.length}건 확인`
      : r.source === "naverBlog" ? `블로그 언급 ${formatMentionTotal(r.data.total)}`
      : r.source === "naverWeb" ? `웹문서 언급 ${formatMentionTotal(r.data.total)}`
      : `카카오 장소 ${r.data.total.toLocaleString("ko-KR")}건 중 상위 ${r.data.items.length}건 확인`,
  }));

  return { name, type, total, grade, scores, weak, comment,
           sample: false, partial: okResults.length < results.length,
           store, channels,
           blog: blog && blog.ok ? { total: blogTotal, totalAtCap: isTotalAtCap(blogTotal),
                                     recentPosts,
                                     recent: blog.data.items.slice(0, 3) } : null,
           web: web && web.ok ? { total: webTotal, totalAtCap: isTotalAtCap(webTotal) } : null,
           sources: sourceRows, checkedAt: new Date().toISOString(),
           note: "네이버·카카오 공개 API 조회 결과를 반영한 점수입니다. 사진 등 일부 영역은 추정값이며, 영역별 근거를 함께 표시했습니다." };
}

module.exports = { createDataSources, buildRealDiagnosis, stripHtml, normalizeName,
                   formatMentionTotal, isTotalAtCap };
