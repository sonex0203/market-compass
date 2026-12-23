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
- 매장 진단: 입력 기반 결정적 점수 산출 (같은 매장은 항상 같은 점수), 샘플 데이터임을 화면에 명시
- 방송·PPL 섭외: 매체 필터, 단가 범위, 추천 신청 → 서버에 리드 저장
- 플로팅 상담 패널 (메인 대화와 맥락 공유), 반응형
- 관리자 페이지(`/admin`): 대시보드 통계, 상담 신청 상태 관리, 채팅 대화 기록 조회, 서비스·가격표·매체 CRUD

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

## API 목록

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 상태 확인 (Gemini 연결 여부 포함) |
| GET | `/api/services?q=&biz=&category=` | 서비스 카탈로그 검색/필터 (`biz`: offline·online·startup) |
| GET | `/api/prices?category=` | 가격표 조회 |
| GET | `/api/media?type=` | 방송·PPL 매체 조회 (`type`: 방송·라디오·연예인·인플루언서) |
| POST | `/api/diagnosis` (`/api/diagnose` 별칭) | 매장 진단 `{name, type}` → 점수 리포트, 실행 기록 저장 |
| POST | `/api/leads` | 상담/섭외 신청 접수 → `data/leads.json`에 저장 |
| POST | `/api/chat/session` | 새 대화 세션 생성 `{biz}` → `{sessionId, slots, messages}` |
| GET | `/api/chat/history?sessionId=` | 세션 대화 히스토리 복원 |
| POST | `/api/chat/reset` | 새 세션으로 초기화 `{biz}` |
| POST | `/api/chat` | 에이전트 채팅 `{message, biz, sessionId}` → `{sessionId, reply, stage, slots, cards, quickReplies, engine}` (카드: 추천/진단/견적) |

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

## 배포

Node 서버가 필요하므로 정적 호스팅만으로는 API가 동작하지 않습니다.

- **Render / Railway / Fly.io**: 저장소 연결 후 Start Command `node server.js`, 환경변수 `GEMINI_API_KEY` 설정. `PORT`는 플랫폼이 주입합니다.
- **Vercel**: 정적 파일은 그대로 배포되지만 API는 서버리스 함수로 옮겨야 합니다. 이 저장소 구조 그대로는 Render/Railway를 권장합니다.
- 리드 저장이 파일 기반이라 재배포 시 초기화될 수 있습니다. 실서비스에서는 DB로 교체하세요.
