# 마켓나침반 🧭

AI 마케팅 에이전트 웹앱입니다. 기존 서비스의 **구조와 기능만 벤치마킹**해 브랜드·문구·데이터는 모두 새로 만든 오리지널 구현입니다.

- 사업 유형(오프라인 매장 / 온라인 셀러 / 스타트업·기업) 전환 시 헤드라인·예시 질문·메뉴 교체 (localStorage 유지)
- AI 에이전트 채팅: 슬롯 채우기(사업명 → 목표 → 예산), Gemini API 연결 시 실제 AI 응답, 없으면 규칙 기반 폴백
- 전체 서비스 카탈로그: 검색 + 사업 유형/카테고리 필터 (6개 카테고리, 24개 서비스)
- 가격표: 공개가(정가 취소선+할인가, 부가세 포함) / 견적형 / 무료 구분
- 매장 진단: 입력 기반 결정적 점수 산출 (같은 매장은 항상 같은 점수), 샘플 데이터임을 화면에 명시
- 방송·PPL 섭외: 매체 필터, 단가 범위, 추천 신청 → 서버에 리드 저장
- 플로팅 상담 패널 (메인 대화와 맥락 공유), 반응형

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

## API 목록

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/api/health` | 상태 확인 (Gemini 연결 여부 포함) |
| GET | `/api/services?q=&biz=&category=` | 서비스 카탈로그 검색/필터 (`biz`: offline·online·startup) |
| GET | `/api/prices?category=` | 가격표 조회 |
| GET | `/api/media?type=` | 방송·PPL 매체 조회 (`type`: 방송·라디오·연예인·인플루언서) |
| POST | `/api/diagnosis` | 매장 진단 `{name, type}` → 점수 리포트 |
| POST | `/api/leads` | 상담/섭외 신청 접수 → `data/leads.json`에 저장 |
| POST | `/api/chat` | 에이전트 채팅 `{message, biz, slots, messages}` → `{reply, stage, slots, engine}` |

데이터 파일: `data/services.json`, `data/prices.json`, `data/media.json` (수정하면 서버 재시작 시 반영).
리드 파일 `data/leads.json`은 개인정보가 담기므로 `.gitignore`에 포함되어 있습니다.

## 환경변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `GEMINI_API_KEY` | (없음) | 있으면 채팅에 Gemini API 사용 |
| `GEMINI_MODEL` | `gemini-2.5-flash` | 사용할 Gemini 모델 |

## 배포

Node 서버가 필요하므로 정적 호스팅만으로는 API가 동작하지 않습니다.

- **Render / Railway / Fly.io**: 저장소 연결 후 Start Command `node server.js`, 환경변수 `GEMINI_API_KEY` 설정. `PORT`는 플랫폼이 주입합니다.
- **Vercel**: 정적 파일은 그대로 배포되지만 API는 서버리스 함수로 옮겨야 합니다. 이 저장소 구조 그대로는 Render/Railway를 권장합니다.
- 리드 저장이 파일 기반이라 재배포 시 초기화될 수 있습니다. 실서비스에서는 DB로 교체하세요.
