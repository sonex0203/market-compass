"use strict";
/* 실제 키 없이 모의 fetch로 데이터 소스 모듈을 검증합니다. 실행: node --test tests/data-sources.test.js */
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createDataSources, buildRealDiagnosis } = require("../data-sources");

const ENV = { NAVER_CLIENT_ID: "id", NAVER_CLIENT_SECRET: "secret", KAKAO_REST_API_KEY: "kakao" };
const jsonRes = (body, ok = true, status = 200) =>
  ({ ok, status, json: async () => body });

function mockFetch(calls){
  return async (url, opts) => {
    calls.push(String(url));
    if (String(url).includes("naverapihub")) {
      assert.equal(opts.headers["X-NCP-APIGW-API-KEY-ID"], "id");
      assert.equal(opts.headers["X-NCP-APIGW-API-KEY"], "secret");
    }
    if (url.includes("/search/v1/local")) return jsonRes({ total: 12, items: [
      { title: "다른약국", category: "의료>약국", telephone: "02-111-1111",
        address: "서울 동대문구 제기동 1", roadAddress: "서울 동대문구 약령시로 1", link: "" },
      { title: "<b>경동약령상회</b>", category: "쇼핑>건강식품", telephone: "02-222-2222",
        address: "서울 동대문구 제기동 2", roadAddress: "서울 동대문구 약령시로 2", link: "https://example.com" },
    ]});
    if (url.includes("/search/v1/blog")){
      const d = new Date(); const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
      return jsonRes({ total: 340, items: [
        { title: "경동약령상회 후기", link: "https://blog.example/1", description: "좋아요",
          bloggername: "블로거", postdate: ymd },
        { title: "옛날 글", link: "https://blog.example/2", description: "",
          bloggername: "블로거2", postdate: "20200101" },
      ]});
    }
    if (url.includes("/search/v1/webkr")) return jsonRes({ total: 87, items: [
      { title: "건대추 600g", link: "https://example.com/1", description: "상품 소개" },
      { title: "건대추 선물세트", link: "https://example.com/2", description: "" },
    ]});
    if (url.includes("dapi.kakao.com")) return jsonRes({ meta: { total_count: 3 }, documents: [
      { place_name: "경동약령상회", category_name: "음식점 > 건강식품", phone: "02-222-2222",
        address_name: "서울 동대문구 제기동 2", road_address_name: "서울 동대문구 약령시로 2",
        place_url: "https://place.map.kakao.com/1", x: "127.0", y: "37.5" },
    ]});
    throw new Error("예상 못한 URL: " + url);
  };
}

test("키 없으면 비활성 + 샘플 폴백 신호", async () => {
  const ds = createDataSources({}, { fetchImpl: async () => { throw new Error("호출되면 안 됨"); } });
  const r = await ds.searchLocal("경동약령상회");
  assert.equal(r.ok, false); assert.equal(r.disabled, true);
  assert.equal(ds.status().anyConfigured, false);
  const rank = await ds.checkRank("경동시장 약재", "경동약령상회");
  assert.equal(rank.ok, false); assert.match(rank.error, /키가 설정되지 않아/);
});

test("모의 응답으로 검색·순위·진단 실데이터 산정", async () => {
  const calls = [];
  const ds = createDataSources(ENV, { fetchImpl: mockFetch(calls) });
  const stores = await ds.searchStores("경동약령상회");
  assert.equal(stores.candidates.length, 2); // 네이버 2곳, 카카오는 중복 제거
  assert.equal(stores.candidates[1].name, "경동약령상회"); // <b> 태그 제거

  const rank = await ds.checkRank("경동시장 약재", "경동약령상회");
  assert.equal(rank.ok, true); assert.equal(rank.found, true); assert.equal(rank.rank, 2);

  const [local, blog, kakao, web] = await Promise.all([
    ds.searchLocal("경동약령상회"), ds.searchBlog("경동약령상회"),
    ds.searchKakao("경동약령상회"), ds.searchWeb("건대추")]);
  assert.equal(web.data.total, 87);
  const sampleScores = ["리뷰", "노출", "사진", "SNS", "채널 다양성"]
    .map(area => ({ area, score: 50 }));
  const diag = buildRealDiagnosis({ name: "경동약령상회", type: "소매·상점",
    local, blog, kakao, web, sampleScores });
  assert.equal(diag.sample, false);
  assert.ok(diag.total > 0 && diag.total <= 100);
  assert.equal(diag.scores.find(s => s.area === "사진").basis, "추정");
  assert.equal(diag.scores.find(s => s.area === "노출").basis, "실데이터");
  assert.match(diag.scores.find(s => s.area === "노출").detail, /상위 2위/);
  assert.equal(diag.blog.total, 340);
  assert.equal(diag.blog.recentPosts, 1);
  assert.ok(diag.channels.includes("네이버 플레이스"));
  assert.ok(diag.sources.every(s => s.ok));
});

test("캐시: 같은 조회는 1시간 내 재호출하지 않음", async () => {
  const calls = [];
  const cacheFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "mc-cache-")), "cache.json");
  const ds = createDataSources(ENV, { fetchImpl: mockFetch(calls), cacheFile });
  const first = await ds.searchLocal("경동약령상회");
  const second = await ds.searchLocal("경동약령상회");
  assert.equal(first.cached, false); assert.equal(second.cached, true);
  assert.equal(calls.length, 1);
  assert.ok(fs.existsSync(cacheFile));
  const st = ds.status().sources.find(s => s.key === "naverLocal");
  assert.equal(st.calls, 1); assert.equal(st.cacheHits, 1);
  assert.ok(st.lastSuccessAt);
});

test("잘못된 키(401)면 오류 폴백 + 상태 기록", async () => {
  const ds = createDataSources(ENV, { fetchImpl: async () =>
    jsonRes({ errorMessage: "Authentication failed" }, false, 401) });
  const r = await ds.searchBlog("경동약령상회");
  assert.equal(r.ok, false); assert.match(r.error, /Authentication failed/);
  const st = ds.status().sources.find(s => s.key === "naverBlog");
  assert.ok(st.lastFailureAt); assert.match(st.lastError, /Authentication failed/);
  const diag = buildRealDiagnosis({ name: "경동약령상회", type: "소매·상점",
    local: r, blog: r, kakao: null, web: null, sampleScores: [] });
  assert.equal(diag, null); // 전부 실패 → 호출 쪽 샘플 폴백
});

test("2027-01-25 검색 API 축소 대응: sort=date 미사용·display 상한·날짜 재정렬·total 상한 점수", async () => {
  const calls = [];
  const ds = createDataSources(ENV, { fetchImpl: async url => {
    calls.push(String(url));
    // 정확도순 응답이라 옛 글이 먼저 올 수 있음
    return jsonRes({ total: 200, items: [
      { title: "옛날 글", link: "", description: "", bloggername: "a", postdate: "20200101" },
      { title: "최근 글", link: "", description: "", bloggername: "b", postdate: "20261201" },
    ]});
  }});
  const r = await ds.searchBlog("경동약령상회", 100); // 상한 20으로 잘려야 함
  assert.match(calls[0], /sort=sim/);
  assert.doesNotMatch(calls[0], /sort=date/);
  assert.match(calls[0], /display=20/);
  assert.equal(r.data.items[0].title, "최근 글"); // 작성일 내림차순 재정렬

  // total이 상한(200)이든 그 이상이든 리뷰 점수는 같아야 함 (적용 전후 점수 급락 방지)
  const mkDiag = total => buildRealDiagnosis({ name: "경동약령상회", type: "소매·상점",
    local: null, kakao: null, web: null, sampleScores: [],
    blog: { ok: true, source: "naverBlog", label: "네이버 블로그 검색", configured: true,
            cached: false, fetchedAt: new Date().toISOString(),
            data: { total, items: r.data.items } } });
  const capped = mkDiag(200), uncapped = mkDiag(100000);
  assert.equal(capped.scores.find(s => s.area === "리뷰").score,
               uncapped.scores.find(s => s.area === "리뷰").score);
  assert.ok(capped.scores.find(s => s.area === "리뷰").score >= 85);
});
