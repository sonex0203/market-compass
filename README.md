# 마켓나침반 🧭

AI 마케팅 에이전트 웹앱입니다. 기존 서비스의 **구조와 기능만 벤치마킹**해 브랜드·문구·데이터는 모두 새로 만든 오리지널 구현입니다.

- 사업 유형(오프라인 매장 / 온라인 셀러 / 스타트업·기업) 전환 시 헤드라인·예시 질문·메뉴 교체 (localStorage 유지)
- AI 에이전트 채팅 고도화:
  - 세션 단위 대화 맥락 유지(서버 메모리 + `data/conversations.json` 기록), 새로고침 시 최근 대화 복원, "새 대화"로 초기화
  - 서비스 추천 엔진: 사업 유형·목표·예산·키워드로 카탈로그를 점수화해 추천 카드(가격·이유·상담 신청 버튼) 제시
  - 채팅 안 매장 진단: 매장명을 받으면 진단 점수 카드를 표시하고 약점 영역 기반 추천을 이어서 제시
  - 견적 안내: 예산을 말하면 예산 내 서비스 조합과 예상 비용 범위 계산
  - 상담 신청 연동: 채팅에서 연락처(형식 검증)를 받아 리드로 접수
  - 단계별 빠른 답변 버튼(퀵 리플라이)
  - Gemini API 키가 있으면 대화 히스토리+카탈로그를 컨텍스트로 응답을 다듬고, 타임아웃·오류 시 규칙 엔진 폴백
- 전체 서비스 카탈로그: 검색 + 사업 유형/카테고리 필터 (6개 카테고리, 24개 서비스)
- 가격표: 공개가(정가 취소선+할인가, 부가세 포함) / 견적형 / 무료 구분
- 매장 진단 실데이터 연동 (`data-sources.js`):
  - NAVER API HUB 지역검색(매장 검색·플레이스 등록 여부), 블로그 검색(언급 수·최근 글),
    웹문서 검색(웹 언급량, 셀러·브랜드용), 카카오 로컬(장소 교차 확인)
    (쇼핑 검색 API는 2026-07-31 종료되어 웹문서 언급량으로 대체)
    (2027-01-25 검색 API 축소 대응 완료: 일 5,000건·초당 20건, display 최대 20,
    sort=date 미제공이라 블로그는 정확도순 20건을 받아 날짜순 재정렬,
    total 상한 200에 맞춰 언급량 표기·점수식 보정)
  - 키가 있으면 조회 결과를 점수에 반영하고 영역별 근거(실데이터/추정)와
    데이터 출처·조회 시각을 리포트에 표시. 키가 없거나 조회 실패 시 샘플 점수로
    폴백하고 화면에 샘플임을 명시
  - 진단 화면 매장 검색: 실제 검색 후보 목록에서 선택하면 바로 진단
  - 플레이스 순위 조회: 키워드+매장명으로 네이버 지역검색 상위 5개 노출 순위 확인
  - 같은 조회는 1시간 캐시(`data/cache.json`)해 API 호출 절약
  - 관리자 대시보드에 데이터 소스 연결 상태(키 설정, 호출/캐시, 최근 성공·실패) 표시
- 방송·PPL 섭외: 매체 필터, 단가 범위, 추천 신청 → 서버에 리드 저장
- 플로팅 상담 패널 (메인 대화와 맥락 공유), 반응형
- 관리자 페이지(`/admin`): 대시보드 통계, 상담 신청 상태 관리, 채팅 대화 기록 조회, 서비스·가격표·매체 CRUD
- 회원·주문·결제:
  - 이메일+비밀번호 가입/로그인 (scrypt 해시+솔트 저장, 회원 세션은 관리자 세션과 분리)
  - 장바구니 → 주문서(연락처·요청사항·포인트 사용) → 결제 → 마이페이지 주문 내역
  - 주문 상태 흐름: 주문접수 → 결제대기 → 결제완료 → 진행중 → 완료 / 취소
  - 결제 모듈(`payment.js`) 분리: `TOSS_SECRET_KEY`가 있으면 토스페이먼츠 승인 API 호출,
    없으면 테스트 결제 모드(모의 승인, 실제 돈이 움직이지 않음)
  - 포인트: 가입 1,000P, 결제액 1% 적립, 주문 시 사용, 취소 시 반환·적립 회수
  - 관리자: 회원 목록, 주문 목록·상태 변경, 대시보드 회원 수·주문 수·매출 합계

## 실행 방법

의존성이 없습니다. Node.js 18 이상만 있으면 됩니다.

```bash
node server.js          # 또는 npm start
# http://localhost:3000
```

Gemini API를 붙이려면 환경변수로 키를 주세요 (코드에 하드코딩하지 않습니다).

```bash
GEMINI_API_KEY=발급받은키 node server.js
```

`.env.example` 참고. 키가 없으면 채팅은 규칙 기반 엔진으로 동작합니다.

서버 없이 `index.html`을 파일로 열어도 내장 폴백 데이터로 화면이 동작합니다(기본 경로는 API).

## 관리자 페이지

`http://localhost:3000/admin`에서 관리자 비밀번호로 로그인합니다.

```bash
ADMIN_PASSWORD=강한비밀번호 node server.js
```

- `ADMIN_PASSWORD`를 설정하지 않으면 개발용 기본 비밀번호(`admin1234`)가 쓰이고 서버 로그에 경고가 출력됩니다. **배포 전 반드시 설정하세요.**
- 로그인하면 서명된 세션 쿠키(HttpOnly, 8시간)가 발급되고, 로그아웃하면 즉시 무효화됩니다.
- 대시보드: 상담 신청 수(상태별), 진단 실행 수·평균 점수, 최근 신청/진단
- 상담 신청: 목록 조회, 상태 변경(신규/상담중/완료/보류), 삭제
- 서비스·가격표·매체: 추가/수정/삭제가 `data/*.json`에 저장되어 공개 API와 사이트에 바로 반영됩니다.
- 매장 진단 실행은 `data/diagnoses.json`에, 채팅 대화는 `data/conversations.json`에 기록됩니다. 리드와 함께 `.gitignore`에 포함되어 있습니다.
- 대화 기록 탭에서 세션별 대화 내용과 추천·진단·견적 카드를 확인할 수 있습니다.

## 실제 데이터 연동 (매장 진단·순위 조회)

기본 상태에서는 API 키가 없어 매장 진단이 **샘플 모드**(입력 기반 결정적 점수)로
동작하고 화면에도 샘플임이 표시됩니다. 아래 키를 설정하면 실데이터 모드로 바뀝니다.

### 네이버 검색 API 키 발급 (NAVER API HUB)

2026-07-31부터 검색 API 신규 발급은 네이버 개발자센터가 아닌
네이버클라우드 **NAVER API HUB**에서 이뤄집니다.

1. [네이버클라우드 콘솔](https://console.ncloud.com)에 로그인 (가입 시 결제수단 등록 필요, API 자체는 현재 무료)
2. **Menu > Application Services > NAVER API HUB** → **Subscription**에서 서비스 이용 신청
3. **Application > Application 등록** → 사용할 API(지역·블로그·웹문서 등) 선택 → 이름 입력
4. 등록한 Application의 **인증 정보**에서 **Client ID / Client Secret**을 확인해 환경변수로 설정

### 카카오 로컬 API 키 발급 (선택)

1. [카카오 디벨로퍼스](https://developers.kakao.com)에 로그인 → **내 애플리케이션 > 애플리케이션 추가**
2. 앱 키 중 **REST API 키**를 환경변수로 설정

```bash
NAVER_CLIENT_ID=발급받은ID NAVER_CLIENT_SECRET=발급받은Secret \
KAKAO_REST_API_KEY=REST_API_키 node server.js
```

- 점수 산정: 노출(지역검색 순위+카카오 교차 확인), 리뷰(블로그 언급량 대리 지표),
  SNS(최근 90일 블로그 글), 채널 다양성(확인된 채널 수)은 실데이터 기반이고,
  사진처럼 공개 API로 확인할 수 없는 영역은 추정값으로 표시됩니다.
- 일부 소스만 실패하면 나머지로 진단하고 리포트에 출처별 성공/실패를 남깁니다.
  전부 실패하면 샘플 점수로 폴백합니다.
- 같은 매장/키워드 조회는 `DATA_CACHE_TTL_MS`(기본 1시간) 동안
  `data/cache.json` 캐시를 재사용합니다. 캐시 파일은 `.gitignore`에 포함되어 있습니다.
- 실제 키 없이 검증하려면 `npm test` — 모의 응답으로 검색·순위·진단·캐시·오류 폴백을 확인합니다.

## 회원·주문·결제

사이드바의 로그인 버튼으로 가입/로그인합니다. 가격표와 서비스 카드의 **주문하기**로
장바구니에 담고, 주문서에서 연락처·요청사항·포인트 사용액을 입력하면 주문이 생성됩니다.
견적형 상품은 주문할 수 없고 상담으로 연결됩니다.

- **취소 규칙**: 진행중 이전(주문접수/결제대기/결제완료)까지 마이페이지에서 취소할 수 있습니다.
  결제완료 후 취소하면 사용 포인트는 반환되고 적립 포인트는 회수되며,
  실제 PG 환불은 관리자 확인 후 처리됩니다(주문에 `refundPending` 표시).
- **금액 검증**: 결제 금액은 서버가 주문 금액과 대조합니다. 이미 승인된 주문에 같은
  결제 키로 다시 요청하면 중복 승인 없이 성공으로 응답합니다(멱등성).
- **테스트 결제 모드**: `TOSS_SECRET_KEY`가 없으면 모의 승인으로 동작해 전체 흐름을
  검증할 수 있습니다. 화면에도 테스트 모드임이 표시됩니다.
- **토스페이먼츠 연동**: `TOSS_CLIENT_KEY`(프론트 결제위젯용)와 `TOSS_SECRET_KEY`(서버 승인용)를
  환경변수로 설정하면 실제 결제 흐름으로 바뀝니다. 시크릿 키는 절대 프론트로 내려보내지 않습니다.

```bash
TOSS_CLIENT_KEY=live_ck_... TOSS_SECRET_KEY=live_sk_... node server.js
```

회원·주문·포인트 데이터는 `data/users.json`, `data/orders.json`, `data/points.json`에
저장되며 개인정보·비밀번호 해시가 담기므로 `.gitignore`에 포함되어 있습니다.

## API 목록

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 상태 확인 (Gemini 연결 여부 포함) |
| GET | `/api/services?q=&biz=&category=` | 서비스 카탈로그 검색/필터 (`biz`: offline·online·startup) |
| GET | `/api/prices?category=` | 가격표 조회 |
| GET | `/api/media?type=` | 방송·PPL 매체 조회 (`type`: 방송·라디오·연예인·인플루언서) |
| POST | `/api/diagnosis` (`/api/diagnose` 별칭) | 매장 진단 `{name, type, biz, candidate}` → 점수 리포트(실데이터/샘플 구분·출처 포함), 실행 기록 저장 |
| GET | `/api/data-sources` | 실데이터 연결 여부 (`mode`: live/sample, 키 자체는 노출 안 함) |
| GET | `/api/stores/search?q=` | 매장 후보 검색 (네이버 지역검색 + 카카오 로컬, 중복 제거) |
| GET | `/api/web/search?q=` | 네이버 웹문서 언급량 (셀러·브랜드용) |
| POST/GET | `/api/rank-check` | 플레이스 순위 조회 `{keyword, storeName}` → 상위 5개 노출 순위 |
| POST | `/api/leads` | 상담/섭외 신청 접수 → `data/leads.json`에 저장 |
| POST | `/api/chat/session` | 새 대화 세션 생성 `{biz}` → `{sessionId, slots, messages}` |
| GET | `/api/chat/history?sessionId=` | 세션 대화 히스토리 복원 |
| POST | `/api/chat/reset` | 새 세션으로 초기화 `{biz}` |
| POST | `/api/chat` | 에이전트 채팅 `{message, biz, sessionId}` → `{sessionId, reply, stage, slots, cards, quickReplies, engine}` (카드: 추천/진단/견적) |
| POST | `/api/auth/signup` | 회원가입 `{email, password, name, bizName, bizType}` → 세션 쿠키 + 가입 포인트 |
| POST | `/api/auth/login` / `/api/auth/logout` | 로그인 / 로그아웃 |
| GET/PATCH | `/api/auth/me` | 내 정보 조회 / 수정 (이름·사업명·사업 유형) |
| POST | `/api/auth/change-password` | 비밀번호 변경 `{currentPassword, newPassword}` |
| GET | `/api/points` | 포인트 잔액·내역 |
| POST | `/api/orders` | 주문 생성 `{items:[{priceId, qty}], contact, request, pointsUsed}` (금액은 서버 계산) |
| GET | `/api/orders` / `/api/orders/:id` | 내 주문 목록 / 상세 (본인 것만) |
| POST | `/api/orders/:id/cancel` | 주문 취소 (진행중 이전까지) |
| GET | `/api/payments/config` | 결제 모드·클라이언트 키 (시크릿 제외) |
| POST | `/api/payments/confirm` | 결제 승인 `{orderId, paymentKey, amount}` (금액 대조·멱등성) |
| POST | `/api/payments/fail` | 결제 실패/취소 콜백 기록 |

### 관리자 API (로그인 쿠키 필요, 없으면 401)

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/admin/login` | `{password}` → 세션 쿠키 발급 |
| POST | `/api/admin/logout` | 세션 쿠키 삭제 |
| GET | `/api/admin/stats` | 대시보드 통계 (대화 수 포함) |
| GET | `/api/admin/conversations` | 채팅 대화 목록 (최신순 요약) |
| GET | `/api/admin/conversations/:id` | 대화 상세 (메시지·카드 포함) |
| GET | `/api/admin/leads?status=` | 상담 신청 목록 (최신순) |
| PATCH | `/api/admin/leads` | `{id, status}` 상태 변경 |
| DELETE | `/api/admin/leads` | `{id}` 삭제 |
| GET/POST/PUT/DELETE | `/api/admin/services` | 서비스 카탈로그 CRUD (`data/services.json` 저장) |
| GET/POST/PUT/DELETE | `/api/admin/prices` | 가격표 CRUD (`data/prices.json` 저장) |
| GET/POST/PUT/DELETE | `/api/admin/media` | 매체 CRUD (`data/media.json` 저장) |
| GET | `/api/admin/users` | 회원 목록 (포인트·주문 수 포함, 비밀번호 해시 제외) |
| GET | `/api/admin/orders?status=` | 주문 목록 |
| PATCH | `/api/admin/orders` | `{id, status}` 주문 상태 변경 (취소 시 포인트 정산) |

데이터 파일: `data/services.json`, `data/prices.json`, `data/media.json` (관리자 페이지에서 수정하면 즉시 반영).
리드 파일 `data/leads.json`, 진단 기록 `data/diagnoses.json`, 대화 기록 `data/conversations.json`은 개인정보가 담길 수 있어 `.gitignore`에 포함되어 있습니다.

## 환경변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `GEMINI_API_KEY` | (없음) | 있으면 채팅에 Gemini API 사용 |
| `GEMINI_MODEL` | `gemini-2.5-flash` | 사용할 Gemini 모델 |
| `ADMIN_PASSWORD` | (없음 → 개발용 `admin1234` + 경고) | 관리자 페이지 비밀번호. 배포 전 필수 설정 |
| `SESSION_SECRET` | (서버 시작마다 무작위) | 세션 쿠키 서명 키. 고정하면 재시작 후에도 로그인 유지 |
| `TOSS_CLIENT_KEY` | (없음) | 토스페이먼츠 클라이언트 키 (프론트 결제위젯용) |
| `TOSS_SECRET_KEY` | (없음 → 테스트 결제 모드) | 토스페이먼츠 시크릿 키 (서버 승인용). 설정 시 실제 결제 |
| `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET` | (없음 → 샘플 모드) | NAVER API HUB 검색 API 키 (지역·블로그·웹문서). 둘 다 설정해야 활성화 |
| `KAKAO_REST_API_KEY` | (없음) | 카카오 로컬 장소검색 REST API 키 (선택, 교차 확인용) |
| `DATA_CACHE_TTL_MS` | `3600000` | 실데이터 조회 캐시 유지 시간 |
| `DATA_API_TIMEOUT_MS` | `5000` | 실데이터 API 호출 타임아웃 |

## 배포

Node 서버가 필요하므로 정적 호스팅만으로는 API가 동작하지 않습니다.

- **Render / Railway / Fly.io**: 저장소 연결 후 Start Command `node server.js`, 환경변수 `GEMINI_API_KEY` 설정. `PORT`는 플랫폼이 주입합니다.
- **Vercel**: 정적 파일은 그대로 배포되지만 API는 서버리스 함수로 옮겨야 합니다. 이 저장소 구조 그대로는 Render/Railway를 권장합니다.
- 리드 저장이 파일 기반이라 재배포 시 초기화될 수 있습니다. 실서비스에서는 DB로 교체하세요.
