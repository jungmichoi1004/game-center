# 원브레인센터 · BRAIN TOUCH 시리즈

모바일 세로 화면 전용 두뇌 게임 시리즈. 현재 플레이 가능한 게임:
- **BLOCK FLOW** (`/games/block-flow`) — 8×8 블록 퍼즐 (시리즈 1편)
- **STROOP** (`/games/stroop`) — 색과 글자의 대결, 5장 15단계 · 목표 점수 잠금 (시리즈 2편, 40~60대 대상)

## 0. BRAIN TOUCH : STROOP

| 영역 | 내용 | 상태 |
|---|---|---|
| 5장 15단계 | 1장 기초(4색) → 2장 함정 버튼(6색·버튼 글자색 함정·위치 섞기) → 3장 뒤집기(색↔뜻 규칙 전환) → 4장 참기(멈춤 카드 누르지 않기) → 5장 기억("방금 전 색은?") · 장마다 3단계째는 보스 | ✅ |
| **목표 점수 잠금** | 단계 N의 서버 검증 최고 점수가 목표 이상일 때만 N+1 세션 발급 (`403 stage_locked`). 건너뛰기 없음 | ✅ |
| 점수 | 정답 100 + 속도 보너스 0~150, 콤보 배율 +5%/연속, 10콤보부터 피버 ×2, 남은 하트 ×200 보너스 | ✅ |
| 하트 3개 | 실수·시간초과·멈춤 카드 누름 시 1개 감소. **0개여도 끝까지 풀고**, 이후 실수는 −100점 | ✅ |
| 별 기준 | ★ 통과 / ★★ 우수 / ★★★ 완벽 (단계별 목표 점수, `src/stroop/targets.ts`) | ✅ |
| 목표 점수 보정 | `scripts/stroop-calibrate.ts` 몬테카를로: 통과 = "정확도 85%·평균 반응 1.3초" 기준 플레이어가 약 60% 확률로 통과, ★★★ = 40~60대 모델 집단 상위 약 15% | ✅ (모델 기반, 실사용 데이터 보정 필요) |
| 플레이 횟수 | 무제한. 클리어한 단계는 언제든 재도전(별 3개 다시 따기) 가능, 최고 기록은 내려가지 않음 | ✅ |
| 화면 | 홈(로고·오늘의 도전·연속 출석) / 월드 맵(장 탭·길·보스 왕관·잠금) / 목표 점수 팝업 / NEW RULE 튜토리얼 + 연습 3문제 / 플레이(목표선 점수 막대·하트·콤보·피버) / 결과(클리어·미달 원인·집중 유지 지수) / 내 기록 / 랭킹 / 설정 | ✅ |
| 두뇌 지표 | 정확도, 평균 반응, 간섭 차이(다른 색−같은 색 반응), 전환 지연, 참기 성공률, 기억 정답률, 집중 유지 지수 — 세션별 D1 저장 (뉴로메트릭 연동용) | ✅ |
| 서버 검증 | 서버 seed로 문제 재생성 + 응답 전체 재채점, 점수 위조·다른 seed·too_fast·180ms 미만 반응 다수(봇) 거부, 멱등 제출 | ✅ |
| 효과음 · 진동 | Web Audio 합성 효과음(배경음악 없음), 진동 ON/OFF | ✅ (청감·실기기 미검증) |
| 뉴로메트릭 회원 연동 | `users.external_id` 예약, 지표 컬럼 준비 | ❌ 미구현 |

## 1. 구현된 기능

| 영역 | 상태 |
|---|---|
| 8×8 보드, 3블록 트레이, 회전/낙하/시간제한 없음, 가로·세로·교차 동시 제거, 게임오버 판정 | ✅ |
| 37종 블록 (1~5칸 직선, 2×2, 3×3, 2×3, L3/L4/L5, T, S/Z 계단형) | ✅ |
| 드래그 조작 (Pointer Events, 들어올림 오프셋, 고스트 미리보기, 완성 줄 강조, 스냅, 실패 시 복귀) | ✅ |
| 터치 보조 모드 (블록 탭 → 보드 탭으로 위치 확인 → 한 번 더 탭해 배치) | ✅ (설정) |
| 점수/콤보 (콤보 배율, 3수 유예, PERFECT CLEAR 보너스) | ✅ |
| 블록 생성 엔진 (난이도 곡선, 풀이 가능성 탐색, 줄 제거 도우미, 반복 방지, 시드 재현) | ✅ |
| 자동 저장 (IndexedDB, 매 수마다, 백그라운드 전환 시) + 이어하기/새 게임 확인 | ✅ |
| 합성 효과음 + **적응형 배경음악** (거의 안 들리는 바탕음, 콤보에 따라 아르페지오→리듬→벨 레이어, 스테이지마다 조성·템포·코드 진행 변경, 게임마다 다른 변주, 효과음이 현재 코드에 맞춰 연주됨), 리미터, 개별 음량/ON-OFF, 스타일(은은하게/리듬감 있게) | ✅ |
| 햅틱 (Android Vibration API / iOS 18+ switch 대체 방식) | ✅ (실기기 미검증) |
| 모드: FLOW(랭킹), 데일리 챌린지(전원 동일 시드), 연습(쉬운 생성, 미기록) | ✅ |
| 게스트 계정, 서버 리플레이 점수 검증, 일/주/월/전체/챌린지 랭킹 (KST) | ✅ |
| 개인 레벨/XP/등급, 통계 + 점수 추이 그래프 | ✅ |
| 데일리 미션, 테스트 크레딧 (원장, 멱등 지급, 일일 한도), 주간 랭킹 보상 | ✅ |
| 테마 6종 (Crystal, Classic, Ocean, Soft Jelly, Aurora, Nature) 레벨 해제 · 점수 영향 없음 | ✅ |
| 그래픽 품질(자동/고품질/절전), 애니메이션 효과(기본/줄임/최소) | ✅ |
| PWA (manifest, 서비스워커 오프라인 셸, 아이콘) | ✅ |
| 관리자 설정 API (보상량/한도/검증 임계값) | ✅ (UI 없음, API만) |

## 2. 접속 경로 (URI)

- `/` — **원브레인센터 메인페이지** (시안 C · 게임 갤러리). 탭: 홈 / 게임(`#games`) / 랭킹(`#ranking`) / 내 정보(`#me`)
- `/games/stroop` — STROOP 게임 (`#world|records|ranking` 해당 탭 열기, `/stroop` → 301)
- `/games/block-flow` — BLOCK FLOW 게임 (`?resume=1` 저장된 게임 바로 이어하기, `#ranking|missions|records|rewards|settings` 해당 시트 열기)
- `/block-flow`, `/games/block-flow/` → `/games/block-flow` 301
- `/mockups/` — 메인페이지 시안 A/B/C (디자인 참고용 정적 파일)
- `/api/*` — REST API, 상세는 [`docs/API.md`](docs/API.md)
  - `POST /api/auth/guest`, `GET|PATCH /api/me`
  - `POST /api/sessions`, `POST /api/sessions/:id/submit`
  - `GET /api/rankings?period=day|week|month|all`, `GET /api/rankings?mode=daily`
  - `GET /api/missions`, `POST /api/missions/:id/claim`
  - `GET /api/rewards`, `POST /api/rewards/weekly/claim`, `GET /api/stats`
  - `GET|PUT /api/admin/settings` (헤더 `x-admin-key`)
  - STROOP: `GET /api/stroop/progress`, `POST /api/stroop/sessions`, `POST /api/stroop/sessions/:id/submit`, `GET /api/stroop/stats`, `GET /api/stroop/rankings?period=day|week|month|all`
- `/mockups/stroop/` (v1), `/mockups/stroop/v2.html`, `/mockups/stroop/v3.html`(확정 디자인), `/mockups/stroop/v3-gate.html`(목표 점수 화면) — 스트룹 시안

## 3. 구조

### 메인페이지 (원브레인센터 포털)
- 게임 목록은 `src/portal/games.ts` 레지스트리 하나에서 관리합니다. **새 게임 추가 = 항목 1개 추가 + `src/portal/art.ts`에 썸네일 추가.** 출시 시 `status: 'live'`와 `path`를 지정합니다.
- 서버가 HTML을 렌더링하고(`src/portal/page.ts`), `client/portal.ts`가 탭·검색·능력별 필터·상세 시트·이어하기 카드·랭킹·내 정보를 담당합니다.
- 게스트 계정과 저장 게임(IndexedDB)을 게임과 공유하므로, 메인에서 바로 "이어서 하기"와 내 기록·랭킹이 보입니다.
- "준비 중" 게임(MEMORY, BUBBLE, MERGE, RHYTHM)은 시리즈 계획용 자리입니다. "출시되면 알려 주세요"는 이 기기에만 관심 표시를 저장합니다(서버 알림 없음).

```
src/engine/          ← 순수 TS 게임 엔진 (브라우저·Workers 공용, DOM 없음)
  rng.ts             mulberry32 시드 PRNG (상태 1개 uint32 → 저장/재현)
  shapes.ts          블록 카탈로그 + 패밀리별 출현 가중치 (append-only 인덱스)
  board.ts           비트마스크 보드 연산, 풀이 가능성 DFS
  generator.ts       블록 생성 엔진 (난이도 정책)
  scoring.ts         점수·콤보 규칙
  game.ts            규칙 엔진: newGame / applyMove / replay, ENGINE_VERSION
  progression.ts     XP·레벨·등급, 미션 카탈로그, KST 날짜/주, 데일리 시드
src/server/          ← Hono API (Cloudflare Pages Functions + D1)
  api.ts auth.ts config.ts util.ts
src/index.tsx        라우팅 + 보안 헤더,  src/page.ts  게임 HTML 셸 + SVG 로고
src/portal/          메인페이지: games.ts(레지스트리) art.ts(썸네일) page.ts(HTML)
client/              ← 브라우저 (esbuild → public/static/game.js + portal.js, 의존성 0)
  portal.ts          메인페이지 동작,  avatar.ts  공용 아바타
  view.ts            Canvas 2D 렌더러 + 입력 + 이펙트 (온디맨드 렌더)
  audio.ts           Web Audio 엔진 (합성 SFX, 리미터, 오프라인 미리듣기 렌더)
  music.ts           적응형 음악 (STAGE 정의, 콤보 레이어, 화성 공유)
  haptics.ts storage.ts net.ts theme.ts main.ts
migrations/          D1 스키마
tests/               engine.test.ts, api.int.test.ts, e2e.mjs, perf.mjs, audio-stress.mjs, drag-shot.mjs
docs/                API.md, LICENSES.md
```

### 기술 선택 근거
- **Canvas 2D (PixiJS 대신)**: 장면이 셀 64개 + 블록 3개 + 파티클 풀(140) 수준이라 사전 렌더 스프라이트 `drawImage`로 충분합니다. 측정 결과 프레임당 중앙값 0.1ms이고, 번들 크기는 0KB 증가(PixiJS는 약 450KB)입니다. 움직임이 없으면 RAF 루프가 완전히 멈춰(유휴 0fps) 발열과 배터리 소모를 최소화합니다.
- **GSAP 대신 자체 애니메이션**: 이징 3종만 쓰므로 자체 구현으로 충분합니다.
- **효과음 합성**: 음원 파일이 없어 라이선스 리스크와 다운로드가 0이고, 테마별 악기 교체도 쉽습니다.
- **엔진 공유**: 같은 TS 코드가 브라우저(플레이)와 Workers(검증)에서 돌아가므로, 규칙이 갈라질 위험이 없습니다.

## 4. 게임 규칙·밸런스 (튜닝값 위치)

**점수** (`src/engine/scoring.ts`): 배치 1점/칸 · 동시 제거 1/2/3/4/5/6줄 = 100/250/450/700/1000/1350 · 콤보 배율 `(4+min(combo−1,12))/4` (×1.25씩 증가, 최대 ×4) · 퍼펙트 클리어 +1000

**콤보**: 줄을 제거할 때마다 +1. 제거 없이 **3수 연속** 배치하면 0으로 초기화됩니다(HUD에 남은 유예 3칸 표시). 속도 경쟁은 없습니다.
표시: COMBO 2~5 → SUPER COMBO(6~7) → AMAZING(8+) / PERFECT CLEAR

**블록 생성 정책** (`src/engine/generator.ts`)
- 난이도 `d`는 지급한 트레이 수 기준으로 40트레이까지 smoothstep 곡선으로 상승합니다. 결제·크레딧·레벨과는 무관합니다.
- 패밀리별 가중치는 쉬움에서 어려움으로 선형 보간됩니다(작은 블록↓, 3×3·5칸·L5↑).
- 트레이 3개 전부를 배치할 수 있는지 DFS(예산 2,500)로 확인합니다. 이 보장 확률은 초반 100%에서 후반 72%로 낮아져, 게임이 끝없이 쉬워지지 않습니다. 보장하지 않을 때도 최소 1개는 배치 가능해야 합니다.
- 보드 점유율이 높을수록 "줄 완성 도우미" 블록 삽입 확률이 18%에서 45%로 올라갑니다.
- 한 트레이 안에서 같은 패밀리는 ×0.25, 직전 트레이와 같은 블록은 ×0.45로 가중치를 낮춰 반복을 줄입니다.
- 연습 모드는 난이도 상한 0.3, 풀이 보장 100%, 도우미 60%입니다.
- 랭킹 모드는 모두 동일 정책입니다. 시드는 서버가 발급하고 엔진 버전을 기록합니다.

탐욕 봇 40게임 시뮬레이션: 생존 중앙값 80수 (최소 32, 최대 203), 40게임 모두 종료됨(무한 게임 없음).

### 음악 시스템 (client/music.ts)
- **STAGE**: 한 게임 안에서 제거한 줄 수로 오릅니다 (6, 14, 24, 36, 50, 66, 84줄…). 7개 팔레트를 순환하며 조성이 C→D→E→F→G→A→B♭로 올라가고, 템포는 66에서 76 BPM 사이로 아주 조금씩 빨라집니다. 스테이지가 오르면 다음 박에 조가 바뀌고 차임과 `STAGE n` 배너가 나옵니다. 점수·블록 생성과는 무관합니다.
- **바탕음만 사용**: 사인파 화음(로우패스 650Hz, 약 −44dB)만 깔립니다. 멜로디·리듬·벨 레이어는 꺼져 있습니다(`music.ts`의 `layersEnabled = false`, 코드는 향후 옵션용으로 남김). 콤보와 관계없이 음량이 일정합니다.
- **매 게임 다름**: 코드 진행, 아르페지오 패턴, 벨 리듬, 모티프를 게임마다 무작위로 고르고, 사이클마다 약간씩 변주합니다.
- **효과음 화성 연동**: 배치음 액센트와 줄 제거 화음이 현재 코드음을 사용하고, 콤보가 오를수록 코드음 사다리를 따라 올라갑니다. 줄 제거 순간에는 음악을 잠시 낮춰(ducking) 효과음이 또렷하게 들립니다.
- 미리듣기/QA: `node tests/music-render.mjs` → `screenshots/audio/*.wav` (서버 실행 필요)

## 5. 데이터 아키텍처 (Cloudflare D1)

- `users` — 게스트 토큰 해시, `external_id`(원브레인월드 회원 ID 예약), 닉네임, 아바타, xp, best_score
- `sessions` — 서버 발급 seed, mode, engine_version, status(open/verified/rejected), 검증된 통계, KST day/week/month
- `credit_ledger` — 모든 크레딧 이동. `ref` UNIQUE로 멱등 지급, `is_test=1`. 잔액은 SUM으로 계산
- `settings` — 관리자 설정 (JSON)
- `rate_limits` — 분 단위 고정 윈도 요청 제한
- `stroop_sessions` — STROOP 세션 (seed, stage, 검증 점수·별·통과 여부, 정확도·평균 반응·간섭·전환·참기·기억·집중 지수) — `migrations/0002_stroop.sql`
- `stroop_progress` — 사용자×단계 최고 점수·별·플레이 수·첫 클리어 시각 (잠금 판정 기준)
- `user_tokens` — 뉴로메트릭 회원의 기기별 토큰 해시 (회원당 최대 10개) — `migrations/0005_member_link.sql`
- `used_tickets` — 한 번 쓴 입장 티켓 해시 (재사용 차단, 만료 후 자동 삭제)

클라이언트 저장: IndexedDB(`save`, `token`, `submitQueue`). 실패 시 localStorage로 대체합니다. 오프라인에서 끝난 랭킹 게임은 큐에 넣었다가 온라인이 되면 제출합니다(서버 멱등 처리).

## 6. 실행 / 빌드 / 테스트

```bash
npm install
npm run db:migrate:local            # 로컬 D1 스키마
echo 'ADMIN_KEY=<16자 이상 임의 문자열>' > .dev.vars
npm run build                       # esbuild(client) + vite(worker) → dist/
npx wrangler pages dev dist --local --port 3000

npm test                            # 엔진 유닛 테스트 (vitest)
npm run test:api                    # API 통합 테스트 (서버 실행 필요)
npx playwright install chromium && node tests/e2e.mjs   # 게임 모바일 E2E + 스크린샷
node tests/portal-e2e.mjs           # 메인페이지 E2E
node tests/bf-layout.mjs            # BLOCK FLOW 화면 크기 5종 배치·글자 크기 검사
N=25 node tests/bf-drag-repro.mjs   # BLOCK FLOW 첫 드래그 반복 재현 (기기 2종 × N회)
node tests/bf-improve.mjs           # BLOCK FLOW 개선 5종 (손가락 안내·놓을 곳 없음·큰 글씨·연습 되돌리기·지난 기록 비교)
npx vitest run tests/stroop.test.ts            # STROOP 엔진 유닛
npx vitest run tests/stroop-api.int.test.ts    # STROOP API 통합 (서버 실행 필요, 약 1분)
node tests/stroop-e2e.mjs                      # STROOP 모바일 E2E (실제 플레이)
npx esbuild scripts/stroop-calibrate.ts --bundle --platform=node --format=esm --outfile=/tmp/cal.mjs && node /tmp/cal.mjs --write   # 목표 점수 재보정
node tests/perf.mjs                 # 렌더 프레임 시간 측정
```

Genspark 전용 구조가 아닙니다. 일반 Node 22 + wrangler 환경이나 Codex에서 그대로 빌드할 수 있습니다.

## 7. 배포

- 플랫폼: Cloudflare Pages + D1 (사용자 본인 Cloudflare 계정)
- 상태: ✅ **배포됨** (2026-12-11)
- 주소: **https://training.ilovebrain.kr** (2차 도메인, Cloudflare DNS CNAME → brain-touch-games.pages.dev, SSL 활성)
  - 기본 주소: https://brain-touch-games.pages.dev (같은 사이트)
  - ⚠️ ilovebrain.kr 영역 전체에 Cloudflare 보안 확인(challenge)이 걸려 있어 해외(샌드박스, 미국)에서는 API 요청이 403으로 막힘. 기존 bc.·touch. 하위 도메인도 동일. 한국 실기기 확인 필요. 현재 API 토큰에는 방화벽 규칙 읽기/수정 권한이 없음.
  - 메인(원브레인센터): `/` · BLOCK FLOW: `/games/block-flow` · STROOP: `/games/stroop` · 상태 확인: `/api/health`
- Pages 프로젝트: `brain-touch-games` (production branch `main`)
- D1 DB: `brain-touch-games-db` (id `5b35a19f-de74-4620-b744-bae6b4be8c5a`), 마이그레이션 0001~0005 적용 완료
- 같은 계정의 기존 `webapp` 프로젝트(hasri.co.kr 연결)와 `webapp-production` DB는 다른 서비스용이라 **건드리지 않았습니다**.
- 관리자 API(`/api/admin/*`): `ADMIN_KEY` 비밀값을 넣지 않아 **꺼진 상태**입니다(항상 403). 필요할 때 `echo "<16자 이상>" | npx wrangler pages secret put ADMIN_KEY --project-name brain-touch-games` 후 재배포.
- 접속 제한: 같은 IP(같은 와이파이) 기준 1분에 100회 (`src/server/config.ts` `rateLimitPerMin`, 관리자 API로 변경 가능)
- 재배포: `npm run deploy` · 새 마이그레이션: `npm run db:migrate:prod`

## 8. 테스트 결과 (2026-12-11, 샌드박스)

| 항목 | 방법 | 결과 |
|---|---|---|
| 규칙 엔진 (배치/중복 불가/범위 밖/줄 제거/교차 1회 처리/다중 제거/콤보 유지·초기화/게임오버/결정성/저장 왕복/리플레이) | vitest 20개 | **20/20 PASS** |
| 서버 API (인증, 닉네임 검증, 관리자 보호, 정상 검증, 중복·동시 제출 1회 지급, 점수 위조 거부, 다른 시드 리플레이 거부, 미종료 게임/타인 세션 거부, 엔진 버전, too_fast, 데일리 동일 시드, 랭킹 정렬·중복 없음, 미션 동시 수령 1회, 일일 한도) | vitest 18개 (실제 서버+D1) | **18/18 PASS** |
| 모바일 E2E — iPhone 13 / iPhone SE(320×568) / Pixel 7 에뮬레이션: 스크롤 없음, 실제 터치 드래그 배치, 정확한 드롭 위치, 보드 밖 드롭 복귀, 겹침 불가, 새로고침 후 동일 상태 복구, 게임오버, 서버 검증 표시, 5개 시트, JS 오류 0 | Playwright headless Chromium | **55/55 PASS** |
| 렌더 성능 | perf.mjs (헤드리스 데스크톱 CPU) | 프레임 중앙값 0.1ms, p95 0.2ms, 유휴 시 0fps, JS 힙 14MB |
| 오디오 과부하 (0.6초간 120개 동시 이벤트) | audio-stress.mjs | 출력 피크 0.89 (클리핑 없음), 동시 발음 22개로 제한, 버퍼 45개 사전 렌더 |
| 배경음악 (오프라인 렌더 측정, 음악만) | music-render.mjs | 바탕음 −44dB 일정 (콤보 중에도 −43dB), 클리핑 없음, 게임마다 다른 화음 진행 |
| 메인페이지 E2E — iPhone 13 / SE(320px) / Pixel 7: 레지스트리 목록, 가로 스크롤 없음, 탭바가 내용 가리지 않음, 상세 시트, 능력 필터·검색, 랭킹·내 정보, 게임과 계정 공유, 이어하기 카드 → `?resume=1` 정확한 복원, `#missions` 딥링크, JS 오류 0 | portal-e2e.mjs | **61/61 PASS** |
| STROOP 엔진 (15단계 구성, 목표 점수 순서, 결정성, 장별 특수 카드 생성·정답 규칙, 함정 버튼 글자색, 콤보/피버, 하트→감점·끝까지 진행, 멈춤 카드, 간섭 지표, 서버 재채점 일치, 잘못된 응답 거부) | vitest 13개 | **13/13 PASS** |
| STROOP API (인증, 신규 사용자 1단계만 열림, **목표 미달 시 다음 단계 403**, 목표 달성 시 해금, 재도전 허용·최고 기록 유지, 멱등 제출, 점수 위조/다른 seed/too_fast/봇 반응 거부, 타인 세션 거부, 통계·랭킹) | vitest 11개 (실제 서버+D1) | **11/11 PASS** |
| STROOP 모바일 E2E — iPhone SE / Pixel 7: 홈·월드·잠금 시트·목표 팝업·튜토리얼·연습→본게임·일시정지, **나쁜 플레이 → 미달·2단계 잠김 유지**, 완벽 플레이 → 클리어·별 3개·2단계 열림, 기록·랭킹, 포털 연결, JS 오류 0 | stroop-e2e.mjs | **51/51 PASS** |
| STROOP 특수 단계 실플레이 — 14단계까지 서버 해금 후 4·6·7·9·10·12·13·15단계 플레이: 함정 버튼·뜻 규칙·멈춤 카드·기억 문제 표시/정답 판정, 규칙 띠 문구, 버튼 라벨, 화면 안 배치, 결과 특별 지표, 서버 지표 저장 | stroop-full.mjs | **89/89 PASS** |
| STROOP 화면 크기 5종(iPhone SE 375×667, 320×568, iPhone 13, Pixel 7, Galaxy S9+) — 6색 보스 단계를 실제 터치로만 끝까지 플레이: 버튼 전부 화면 안, 카드·버튼 겹침 없음, 버튼 높이 ≥52px, 글자 ≥48px, 알림이 카드·버튼을 가리지 않음, 목표 팝업 시작 버튼 스크롤 없이 보임 | stroop-layout.mjs | **56/56 PASS** |
| BLOCK FLOW 화면 크기 5종(320×568, iPhone SE, iPhone 13, Pixel 7, Galaxy S9+): 홈 요소 화면 안, 하단 메뉴 터치 높이 ≥44px, 글자 ≥13px(TEST 표시 ≥12px), 게임 화면 스크롤 없음, 칸 ≥34px, 블록 트레이 화면 안, 상단 버튼 ≥40px, 결과 버튼 보임, 5개 시트 닫기 버튼 보임, JS 오류 0 | bf-layout.mjs | **71/71 PASS** |
| BLOCK FLOW 첫 드래그 반복 재현 — Pixel 7 / iPhone SE 각 25회, 타이밍을 바꿔 가며 새 게임 직후 첫 블록 드래그 | bf-drag-repro.mjs | **실패 0/50**, JS 오류 0 (수정 전 15/50 실패) |
| BLOCK FLOW 개선 5종 — ① 첫 게임 손가락 시연(실제 터치 드래그로 첫 블록 → 시연 종료·칭찬 안내, 두 번째 게임엔 없음, 설정에서 다시 보기) ② 놓을 곳 없는 블록 흐리게 + "놓을 곳 없음" 표시 + 1회 안내 ③ 큰 글씨 켜기(글자 커짐, 새로고침 후 유지, 320px에서도 잘림·스크롤 없음) ④ 연습 모드 되돌리기 1회(보드 정확히 복원, 2회째 불가, 게임 오버 화면에서도 가능, 랭킹 모드엔 버튼 없음, 320px HUD 겹침 없음) ⑤ 결과 화면 "첫 기록 / 지난번보다 ±N점 / 최고 기록까지 N점" | bf-improve.mjs | **32/32 PASS** |
| **iPhone Safari / Android Chrome 실기기** | — | ⚠️ **미검증** |
| 실기기 터치감·햅틱·오디오 지연·발열·60FPS·장시간 플레이 | — | ⚠️ **미검증** |
| 음향의 청감 품질 | — | ⚠️ **미검증** (헤드리스 환경이라 소리 청취 불가) |

## 9. 미완성 / 알려진 제한

- 실기기 검증 전체 (위 표의 ⚠️ 항목)
- 뉴로메트릭 회원 연동은 트레이닝센터 쪽만 완료했습니다. 앱 쪽(티켓 발급 API·iframe 화면)은 작업지시문(`docs/neurometric-training-instruction.md`)대로 앱 개발 쪽에서 해야 작동합니다. 크레딧 API는 미연동(테스트 크레딧)입니다.
- 관리자 화면(UI) 없음. 설정은 API로만 변경합니다.
- 기기를 바꾸면 게스트 계정은 이어지지 않습니다. 뉴로메트릭 앱으로 들어온 회원은 어느 기기에서나 같은 계정입니다.
- 서버 검증은 "합법적인 플레이인지"를 보장하지만 봇 플레이까지 막지는 못합니다(최소 소요시간 검사만 있음). 정교한 이상치 탐지는 향후 과제입니다.
- 주간 랭킹 보상은 사용자가 직접 수령하는 방식이며, 자동 정산(cron)은 없습니다.
- 특수 블록, 친구·소셜, 음성 대화는 범위 밖입니다(구조상 확장 가능).

- STROOP 목표 점수는 시뮬레이션 모델로 정한 값입니다. 실제 40~60대 플레이 데이터로 재보정이 필요합니다.
- STROOP 반응시간은 브라우저 `performance.now()` 기준이라 기기별 터치 지연이 섞입니다(의학적 측정값 아님).

## 10. 권장 다음 단계
1. iPhone/Android 실기기에서 터치 오프셋(`liftFor`), 햅틱, 오디오 지연, 프레임 측정 → 수치 보정
2. 실제 이용자 플레이 데이터로 `GEN_PARAMS`, `FAMILY_WEIGHTS`, 콤보 유예 튜닝
3. 원브레인월드 인증 provider 추가 (`external_id` 매핑) 및 크레딧 API 연동
4. 관리자 대시보드, 이상 기록 탐지 (점수/시간 분포)
5. 테마별 BGM, 다이내믹 오디오 레이어
6. STROOP: 실사용 점수 분포로 `targets.ts` 재보정, 뉴로메트릭 회원 연동(지표 전달), 끝없는 모드·오늘의 도전(연령대별 순위)

## 기억의 마을 (MEMORY VILLAGE) — 2차 완료 (2026-12-12)
- 경로: `/games/memory` (포털 타일 live, 포털 랭킹에서 선택 가능)
- 10장 30단계 전부 공개 + 오늘의 기억(매일 같은 문제)
  - 1장 집(물건 둔 곳) · 2장 현관(불빛 순서) · 3장 휴대폰(번호 기억) · 4장 카페(카드 짝) · 5장 마트(장보기 목록)
  - 6장 공원(길 기억) · 7장 모임(얼굴과 이름) · 8장 달력(약속 기억) · 9장 거실(무엇이 바뀌었나) · 10장 마을 축제(9가지 게임 종합 보스)
- 규칙: 목표 점수를 넘어야 다음 단계 열림(1→30 순서), 별 3단계, 하트 3개 이후 감점, 무제한 재도전, 서버에서 탭 기록 재채점(점수 조작·너무 빠른 제출·로봇 속도 거부)
- 엔진 버전: m1.1.0 (src/memory/engine.ts, 브라우저와 서버가 같은 코드 사용)
- API: `GET /api/memory/progress`, `POST /api/memory/sessions`, `POST /api/memory/sessions/:id/submit`, `GET /api/memory/stats`, `GET /api/memory/rankings?period=daily|day|week|month|all`
- DB: D1 `memory_sessions`, `memory_progress` (migrations/0003_memory.sql, 0004_memory_v2.sql — 원격 적용 완료)
- 목표 점수: scripts/memory-calibrate.ts 모의 계산 → src/memory/targets.ts (실사용 기록으로 재조정 권장)
- 테스트: `tests/memory.test.ts`(엔진 15), `tests/memory-api.int.test.ts`(API 6), `tests/memory-e2e.mjs`(실제 탭 플레이 42), `tests/memory-layout.mjs`(5개 화면 크기 141)

## 뉴로메트릭 멤버십 앱 회원 연동 (2026-12-12, 트레이닝센터 쪽 완료)
- 흐름: 앱 더보기 → 트레이닝 센터 → 앱 서버가 10분짜리 입장 티켓 발급 → `https://training.ilovebrain.kr/#t=<티켓>&app=1` 을 앱 안 iframe으로 열기 → 트레이닝센터가 `POST /api/auth/neuro`로 티켓을 교환해 자체 로그인 토큰 받음
- 티켓: `base64url(JSON) + "." + base64url(HMAC-SHA256(TRAINING_TOKEN_SECRET, 앞부분))`, 내용 `{sub:"n"+32자리 16진수, nick, role:"member", aud:"training", exp(ms)}`. 한 번만 사용 가능, 만료 24시간 이내
- 회원 처리: 처음 들어오면 그 기기의 게스트 기록을 회원 계정으로 옮김. 닉네임은 앱 닉네임을 그대로 쓰고 들어올 때마다 갱신, 트레이닝센터에서는 바꿀 수 없음(403 `nickname_managed`). 프로필 그림은 바꿀 수 있음
- 랭킹: 모든 게임 랭킹이 회원 닉네임으로 표시됨
- 앱 안(iframe)에서: 상단 "앱으로" 버튼 → 앱에 `training-close` 메시지, 로딩이 끝나면 `training-ready` 메시지, 카카오톡 외부 브라우저 전환은 하지 않음
- 앱 안에 띄울 수 있는 곳(CSP frame-ancestors): neuro.ilovebrain.kr, ilovebrain.kr, www.ilovebrain.kr, neurometric-member.pages.dev(+미리보기 주소)
- 비밀값: `TRAINING_TOKEN_SECRET` — brain-touch-games·neurometric-member 두 프로젝트 production에 같은 값으로 등록 완료(값은 어디에도 저장하지 않음)
- 코드: `src/server/member-link.ts`, `src/server/api.ts`(`/auth/neuro`), `client/member.ts`
- 테스트: `tests/member-link.int.test.ts`(6), `tests/member-browser.mjs`(직접 열기 + 가짜 앱 iframe, 12)
- 운영 확인(2026-12-12, 샌드박스에서 brain-touch-games.pages.dev 대상): 잘못된 티켓 401, 정상 티켓 로그인·닉네임 반영, 재사용 401 `ticket_used`, 다른 용도 티켓 401, 만료 티켓 401, 닉네임 변경 403, CSP 헤더 확인. 확인용 계정은 삭제함
- 앱 개발 쪽 작업지시문: `docs/neurometric-training-instruction.md`

## 버블바다 (BUBBLE SEA) — 출시 (2026-12-12)
- 경로: `/games/bubble` (포털 타일 live, 포털 랭킹에서 선택 가능). 마스코트: 복어 **까꿍이**, 보스: **문어 왕**
- 10장 30단계 + 오늘의 바다(매일 같은 문제, 도움 아이템 없음)
  - 1 얕은 바다(3색) · 2 산호초(4색) · 3 해초숲(5개 이상 → 성게 폭탄) · 4 난파선(얼음 2번) · 5 보물섬(색 미션)
  - 6 해파리 동굴(비슷한 색) · 7 물고기 학교(깃발 색만 점수, 시간 제한) · 8 깊은 바다(산소 시간) · 9 진주 조개밭(조개 속 색 기억) · 10 문어 왕(먹물 방해, 체력=통과 점수)
- 조작: 같은 색 3개 이상을 손가락으로 이어 긋기(벌집 6방향). 1~6장 횟수 제한, 7~9장 시간 제한, 10장 횟수 제한
- 도움 아이템: 무지개 버블(40진주)·섞기(30)·+3번(50). 신규 회원 시작 지급 2/1/1. 진주는 게임 보상이며 크레딧과 무관
- 검증: 서버 seed + 모든 이동 재생 채점(점수 조작·다른 판·너무 빠른 제출·로봇 속도 거부), 아이템은 세션 시작 시 서버에서 차감
- 조개 없이 보이는 연결이나 성게 폭탄이 없으면 무료로 섞습니다. 5초, 8초, 12초에 힌트를 강화하며 조개는 등장 후 1.5초간 색을 보여줍니다.
- 새 세션은 `engineVersion`을 전달합니다. 버전이 없는 기존 탭은 `b1.0.0`으로 처리하고 제출 시 세션에 저장한 규칙으로 검증합니다.
- 엔진 `b1.1.0` (src/bubble/engine.ts, 브라우저·서버 공용), 목표 점수 `scripts/bubble-calibrate.ts` → `src/bubble/targets.ts` (모의 계산값, 실사용 재보정 권장)
- API: `GET /api/bubble/progress`, `POST /api/bubble/shop`, `POST /api/bubble/sessions`, `POST /api/bubble/sessions/:id/submit`, `GET /api/bubble/stats`, `GET /api/bubble/rankings?period=daily|day|week|month|all`
- DB: `bubble_sessions`, `bubble_progress`, `bubble_wallet` (migrations/0006_bubble.sql — 원격 적용 완료)
- 테스트(샌드박스): 엔진 12, API 7(실서버+D1), 모바일 E2E 49(실제 터치 드래그), 화면 5종 배치 120 — 모두 통과. 실기기 미검증

## 숨은그림 (HIDDEN PICTURE) — 출시 (2026-12-12)
- 경로: `/games/hidden` (포털 타일 live, 포털 랭킹에서 선택 가능). 마스코트 **까꿍이**가 모든 판에 1마리 숨어 있음 (찾으면 +150점)
- 그림 50장면 × 2 = **100단계**: 단계 2n−1 = 틀린그림(두 그림에서 다른 곳 5곳), 단계 2n = 숨은그림(물건 8개 목록)
  - 6장: 1 우리 집 · 2 우리 동네 · 3 장보기와 외식 · 4 계절과 명절 · 5 나들이와 건강 · 6 국내 여행
  - 원브레인센터 간판·광고(13·14·35·42), 「최정미의 뇌과학」 유튜브 광고(14·21), 산사·스님(27·41·45·49) — 한글은 PIL + 나눔 글꼴 합성
- 규칙: 시간 제한 없음, 하트 5개(엉뚱한 곳 누르면 −1), 힌트 3번(−50점), 찾음 +100점, 시간 보너스, 별 3개 = 힌트 0 · 틀림 1 이하 · 기준 시간 안
- 조작: 그림을 손가락으로 누르기, 두 손가락 벌리기 / 돋보기 + − 버튼으로 최대 3배 확대 · 끌어서 이동
- 잠금: 앞 단계를 끝내야(모두 찾기) 다음 단계가 열림. 다시 하기 무제한
- 검증: 서버가 장면 데이터(번들 포함)로 모든 터치를 다시 채점 — 점수 조작·미완료·너무 빠른 제출·장면 바뀜 거부
- 엔진 `h1.0.0` (src/hidden/engine.ts, 브라우저·서버 공용), 장면 데이터 public/static/hidden/scenes.json (src/hidden/scenes.ts가 서버에 포함)
- 그림 제작·교체: docs/hidden-scenes.md (장면별 설정 assets-src/hidden/scenes/sNN.json → `python3 scripts/hidden_build.py`)
- API: `GET /api/hidden/progress`, `POST /api/hidden/sessions`, `POST /api/hidden/sessions/:id/submit`, `GET /api/hidden/stats`, `GET /api/hidden/rankings?period=day|week|month|all`
- DB: `hidden_sessions`, `hidden_progress` (migrations/0007_hidden.sql)
- 나가기 창: 크림색 그림책 테마(`theme: 'hidden'`), 서비스워커 캐시 `bt-portal-v12`
- 테스트(샌드박스): 엔진 10, API 4(실서버+D1), 모바일 E2E 40(iPhone 13 · Pixel 7 에뮬레이션, 실제 터치) — 모두 통과. 실기기 미검증
- 배포: 2026-12-12 BYOK https://c842faa2.brain-touch-games.pages.dev (D1 0007 원격 적용). prod E2E 40/40 (iPhone 13·Pixel 7 에뮬레이션), 나가기 셸 prod 48/48

## 트레이닝센터 메인 — 앱스토어형 시안 A 적용 (2026-12-12)
- 메인(`/`)을 시안 A(다크 네이비 게임 스토어)로 교체. 상단 이름 「원브레인센터」 → **「트레이닝센터」** (제목·앱 이름·manifest 포함)
- 구성: 능력 칩 → 오늘의 게임 캐러셀(실제 게임 화면) → 이어서 하기 → 모든 게임(‘시작’ 버튼) → 새 게임 숨은그림 미리보기 → 게임 자세히 보기(화면 4장·하는 방법) → 능력별 고르기 → 앱 소개·3단계 사용법
- 아래 탭: 투데이 / 게임 / 내 기록(게임별 진행·시험용 크레딧) / 순위 — 기존 계정·순위 API 그대로 사용
- 쉬운 이름·설명: `src/portal/store.ts`, 미리보기 화면: `public/static/shots/*.webp`, 서비스워커 캐시 `bt-portal-v13`
- 게임 화면 안의 「원브레인센터 메인으로」 버튼 글자는 아직 그대로(다음 작업 후보)
- 원브레인월드 회원·크레딧 연동 요청서: `docs/world-training-request.md` (원브레인월드 쪽 작업 후 트레이닝센터 쪽 `w` 입장권·탈퇴 알림 구현 예정)
- 테스트(샌드박스 모의 기기): portal-e2e 61/61. 실기기 미검증

## 원브레인월드 허브 안에서 열기 (2026-12-12)
- CSP `frame-ancestors` 끝에 `https://world.ilovebrain.kr` 추가 (기존 주소 유지) — `src/index.tsx`
- 허브 iframe 안에서 열리면 상단 「허브로」 버튼 → `postMessage({type:'obw:home'}, 'https://world.ilovebrain.kr')` (허브 주소에만) — `client/member.ts` `hostKind()`/`notifyApp()`
- 뉴로메트릭 앱 안 동작(「앱으로」, `training-ready`/`training-close`)은 그대로. 카메라·마이크 `Permissions-Policy` 는 그대로(사용 안 함)
- 게임 안 「원브레인센터 메인으로」 → 「트레이닝센터 메인으로」 (나가기 창·결과 화면·뒤로 버튼·안내 문구)
- 원브레인월드 통합 회신·요청서: `docs/world-training-request.md` (1부 허브 열기 적용 회신, 2부 회원·크레딧 연동 요청)
- 테스트(샌드박스): member-browser 16/16(허브 iframe 4개 추가), exit-e2e 48/48, portal-e2e 61/61. 실기기·실제 허브 미검증

## 원브레인월드 회원·크레딧 연동 — 트레이닝센터 쪽 준비 완료 (2026-12-13, 스위치 꺼짐)
- 근거: 월드 「회원·크레딧 연동 확정 지시문」(2026-12-13). 회신서: `docs/world-training-ready.md`
- 입장권: `POST /api/auth/member` (`/api/auth/neuro` 도 같음) — `sub` 첫 글자 `w` → `TRAINING_TOKEN_SECRET_WORLD` 로 검증, `provider='world'`, `external_id='world:<sub>'`. 월드 회원은 손님 기록을 옮기지 않음. 닉네임 변경 불가(월드 것)
- 손님 입장 금지: env `MEMBERS_ONLY=1` → 손님 API 403 `members_only`, 화면은 안내(`client/member.ts` `showMembersGate`). 뉴로메트릭(`n`) 경로는 그대로
- 월드 지갑 지급: env `WORLD_API_ON=1` + `TRAINING_CREDIT_KEY` → `POST {WORLD_PAY_BASE}/internal/training/grant` (`x-service-key`). 보관함 `world_grants`, 실패 시 같은 ref 재전송. 잔액 `GET /api/world/balance`
- 탈퇴: 24시간마다(요청 시 `waitUntil`) `/internal/training/status` → withdrawn 이면 순위·로그인에서 숨김(`users.hidden_at`), `purge_after` 지나면 기록 삭제. 점검 `POST /api/admin/world/run`(관리자 키)
- 코드: `src/server/world.ts`, `src/server/member-link.ts`, `src/server/api.ts`, `migrations/0008_world.sql`(원격 적용 완료, 적용 전 백업 `~/backup-private/brain-touch-games-db_2026-12-13_pre0008.sql`)
- 시험(샌드박스, 가짜 월드 서버 `tests/world-mock.mjs`): `tests/world.int.test.ts` 12/12, `tests/world-browser.mjs` 9/9 + `GATE=1` 12/12. 기존 회귀 단위 70·통합 64·회원 16·메인 61·나가기 48 통과. 실제 월드 서버와는 미시험
- 운영 env 현재: `TRAINING_TOKEN_SECRET` 만 있음 (월드 키 2개 미등록, `MEMBERS_ONLY`·`WORLD_API_ON` 꺼짐)

- (2026-12-13 추가) 월드 답변 반영: `granted:0`도 `ok:true`·`limited:true`(완료), `withdrawn_at`·`purge_after` ISO 8601 UTC, `resets_at` 초·다음 KST 06:00. 허브 안 손님 「원브레인월드 로그인」 → `obw:login`(새 창 없음), 허브 밖 → world.ilovebrain.kr/hub
- (2026-12-13 14:22:27 KST) 월드가 14:16:17 KST 에 등록한 `TRAINING_TOKEN_SECRET_WORLD`·`TRAINING_CREDIT_KEY` 반영을 위해 재배포 → https://00611593.brain-touch-games.pages.dev. 운영 확인: 가짜 `w` 입장권 응답이 `503 not_configured` → `401 invalid_ticket` 으로 바뀜(월드 키 읽힘). `MEMBERS_ONLY`·`WORLD_API_ON` 꺼짐 유지. 지급 키는 스위치를 켜야 쓰이므로 합동 시험 ⑥에서 확인

## 원브레인월드 앱 안에서 메인 디자인 깨짐 수정 (2026-12-13)
- 원인: 서비스워커가 `/static/portal.css?v=<새 빌드>` 를 처음 볼 때 **주소만 같은 옛 portal.css(시안 A 이전)** 를 먼저 내줌 → 새 HTML + 옛 CSS 로 아이콘이 가로로 커지고 글자가 뭉침. 한 번 이상 들어온 기기(월드 앱 WebView 포함)에서만 생김
- 수정: `public/sw.js` v16 — `?v=` 붙은 요청은 정확히 그 버전만 사용(옛 파일은 오프라인 비상용), 설치 시 `cache:'reload'`. 모든 페이지 머리에 옛 서비스워커 감지 스크립트(`src/inapp.ts`, 버전 응답 없으면 캐시·옛 워커 지우고 한 번 새로고침, 세션당 1번)
- 시험(운영 대상, 모의 기기): `tests/sw-stale.mjs` PASS(아이콘 64px·가로 줄), `tests/sw-upgrade.mjs` 옛 v14 워커가 깔린 상태 → 자동 복구 PASS. 회귀 portal-e2e 61/61, member-browser 17/17

## 2026-12-13 합동 시험 ② · 시험 지급 주소 제거
- 월드 요청으로 `POST /api/admin/world/grant-test` 를 코드에서 뺐다 (커밋 4b8eac5 되돌림). 운영 ADMIN_KEY 는 등록하지 않는다.
- ⑥ 은 일반 미션 보상 1건 + 같은 ref 재전송(보관함 행을 pending 으로 돌려 다음 정리 작업이 같은 ref 로 다시 보내게 함)으로만 확인한다.

## 2026-12-13 합동 시험 ② MEMBERS_ONLY 켬 · ⑥ 확인용 로그
- 15:28:01 KST `MEMBERS_ONLY=1` (배포 3bed0bda). 손님 → `/api/auth/guest` 403 `members_only` + 안내 화면 (에뮬레이터 확인)
- 월드 지급 성공 시 한 줄 로그 `[world] grant {ref(sub 가림), attempt, duplicate, granted, limited, day_used, day_left}` — 운영은 `wrangler pages deployment tail` 로 본다
- ⑥ 같은 ref 재전송 방법: `world_grants` 해당 행을 `status='pending'` 으로, `world_jobs` flush 의 `last_run=0` 으로 바꾼 뒤 `/api/rankings` 한 번 호출 → 정리 작업이 같은 ref 로 다시 보냄

## 2026-12-13 메인 상단 버튼 정리
- 대표님 요청: 메인 상단의 「허브로」·검색·? 삭제 (허브 자체 버튼과 겹침)
- 상단 오른쪽에는 내 기록(닉네임 첫 글자) 버튼만 남김. 뉴로메트릭 앱 안에서만 「앱으로」 버튼 유지
- 원브레인월드 허브 안에서는 더 이상 `obw:home` 을 보내지 않음 (허브의 돌아가기 버튼 사용). 손님 로그인 `obw:login` 은 그대로
- 게임 찾기는 하단 「게임」 탭의 검색창, 이용 방법은 투데이 맨 아래 안내로 그대로 이용

## 2026-12-13 원브레인월드 캐릭터 얼굴 (char_id, A안)
- 입장권에 `char_id` (^[a-z0-9_]{1,24}$) 가 오면 `users.char_id` 에 저장 (D1 0009). 들어올 때마다 월드 값으로 갱신, 형식이 틀리거나 없으면 NULL
- 모르는 입장권 항목은 무시 (오류 없음)
- 화면: `faceHtml(charId)` — `https://world.ilovebrain.kr/static/metaverse/char_<id>.webp` (160x224) 의 (7,2) 29x29 를 동그랗게 확대, `image-rendering: pixelated`. 그림이 안 오면 덮개를 지워 기본 표시(첫 글자/기호)
- 적용 위치: 메인 상단 내 기록 버튼, 내 기록, 메인 순위, 블록 맞추기·기억의 마을·색깔 맞히기·버블바다·숨은그림의 내 표시와 순위
- 시험: `tests/charid-browser.mjs` (가짜 그림) 11/11

## 2026-12-13 대표님 계정 합치기 (월드만 사용)
- 뉴로메트릭 단호(id 26) 의 기록을 원브레인월드 단호(id 71) 로 옮기고 26 삭제. 겹치는 단계 없음 확인 후 진행
- 옮긴 것: 블록 맞추기 2(미완료), 색깔 맞히기 4판·2단계, 버블바다 2판·1단계, 버블 지갑(진주 80 등 합산), XP 390 합산 → 662
- 백업: ~/backup-private/brain-touch-games-db_2026-12-13_pre0009_merge.sql (운영 0009 적용·합치기 직전)
- 손님 기록은 순위에 그대로 둔다 (대표님 결정). 뉴로메트릭 닉네임 요청은 하지 않음 (월드만 사용)

## 2026-12-13 char_id 실제 그림 확인 (월드 반영 16:50:28 KST 이후)
- 샌드박스에서 실제 월드 그림 `char_monk_m2.webp`(200, 160x224) → 얼굴 표시, `char_nope_zz.webp`(404) → 기본 표시(첫 글자). JS 오류 없음 (`tests/_charid-real.mjs`)
- 운영 1번 계정(id 71)은 17:09 KST 현재 char_id 미저장 — 마지막 입장 16:25 (월드 반영 전 입장권). 허브에서 트레이닝센터를 다시 열면 저장됨

## 2026-12-13 합동 시험 ⑥ 진행 기록
- 17:30:56 KST 대표님 블록 맞추기 한 판 완료 (스위치 꺼짐) → 레벨 5 보상 20 은 센터 장부에만 (`levelup:71:5`, reason `level_up`), world_grants 0
- 17:32:23 KST `WORLD_API_ON=1` (배포 a5704872, 월드 "켜도 됨" 회신 후). 17:32:25 상태 확인 1회 → 1번 `active`. world_grants 0 유지
- 17:34:18 KST 대표님 「오늘 첫 게임 완료」(10) 수령 → 17:34:19 월드 지급 done, granted 10, limited 0, attempts 1 (`mission:<sub>:2026-12-13:first_game`, reason `mission`). world_grants 1건
- 17:40:04 KST 월드 D1 확인: training_grants 1, 장부 +10 1건, 1번 칸 10, 249행·131,390 (기대값 일치)
- 17:42:32 KST 같은 ref 재전송 1회 (보관함 행을 pending 으로 → 정리 작업이 같은 sub·amount 10·reason mission·ref 로 다시 보냄)
  → 17:42:33 응답 `duplicate:true`, granted 10, limited false, day_used 10, day_left 1490 (운영 로그 `[world] grant` attempt 2). 센터 보관함 1건 done·attempts 2, 센터 장부 그대로
- 17:45:06 KST 월드 D1 재확인: 재전송 뒤 새 행 0, 기대값 일치 → ⑥ 월드 통과 판정
- ⑦ 17:49:21 KST 상태 확인 응답 모양 로그 배포(7a40cb76, sub 남기지 않음). 17:49:59 상태 확인 1회 (월드 회원 1명 = 1번)
  → HTTP 200, 최상위 `{ok, items}`, 항목 `{sub, status}`, status `active`, 보낸 sub 와 일치, withdrawn_at·purge_after 없음. 센터 users.world_status=active, 숨김 없음
- 17:51:32 KST 월드 재확인: 상태 확인 뒤에도 장부 변화 없음(마지막 번호 1357) → ⑦ 월드 통과 판정
- 상태 확인의 suspended·unknown 처리 (월드 요청): 코드 변경 없이 이미 처리됨을 시험으로 확인
  - suspended: users.world_status='suspended' 저장, 기록·순위·로그인 유지, 지급은 월드가 member_inactive 로 거절 → 다시 보내지 않음. 다시 active 가 오면 그대로 되돌아옴
  - unknown: world_status='unknown' 저장 + 경고 로그(회원 번호만, sub 없음), 기록·순위·로그인 유지, 지급은 unknown_sub → 다시 보내지 않음
  - withdrawn 만 바로 숨김 + purge_after 뒤 삭제
  - 시험: tests/world.int.test.ts 14/14 (샌드박스 + 가짜 월드)
- 월드 질문 (전송 실패 시 재전송 여부): 코드 변경 없이 이미 재전송함을 시험으로 확인
  - 대상: 연결 끊김·응답 없음(network), 4초 시간 초과(timeout), 5xx(JSON 아닌 화면 포함), busy·rate_limited·grant_off, 경로 404
  - 방법: 처음 보낼 때 world_grants 에 sub·amount·reason·ref 를 먼저 저장 → 실패하면 pending → 정리 작업(요청이 올 때 10분마다)이 저장된 값 그대로 다시 보냄
  - 30번 실패하면 failed 로 멈춤 (자동 재전송 끝). 거절(unknown_sub·member_inactive·bad_input·ref_conflict)은 다시 보내지 않음
  - 시험: tests/world.int.test.ts 18/18 (가짜 월드에 5xx 화면·연결 끊김·늦은 응답·30번 연속 실패 추가)
- 월드 회신 반영 (2026-12-13 18시대): 404 `not_found`(월드 TRAINING_API 닫힘)·401 `unauthorized`(서비스 키 틀림)도 다시 보냄. 404 는 `unknown_sub`(거절)와 오류 이름으로 구분
  - 재전송 한도: 30회 → 처음 저장 뒤 7일 (월드가 스위치를 닫은 동안 보상이 사라지지 않게). 7일 지나면 failed + 경고 로그
  - limited:true(granted < amount, 0 포함)는 done 으로 끝 — 부족분을 새 ref 로 보내지 않음 (원래 동작, 시험 추가)
  - 시험: tests/world.int.test.ts 21/21 (샌드박스 + 가짜 월드)

## 2026-12-13 디자인 수정 (대표님 실기기 스크린샷)
- 블록 맞추기 상단: TEST 표시 삭제(월드 회원 보상 창의 「TEST 크레딧」도 숨김). 프로필 칩이 남은 자리를 쓰고 이름·레벨은 한 줄·왼쪽 정렬 (세로로 쪼개지던 문제)
- 캐릭터 얼굴: `<img>` 확대 대신 배경 그림(background-size 551.72%, 위치 5.344% 1.026%)으로 바꿔 iOS 에서도 동그랗게 잘림. 404 감지는 숨은 1px img 가 덮개를 지움
- 메인 「모든 게임」: 능력·시간 칩은 항상 한 줄 (블록 맞추기만 3줄이던 문제). 좁은 화면(≤400px, ≤350px)에서 간격·버튼 폭 줄임
- 시험: tests/_design-check.mjs 18/18 (320·360·375·390·414px, 긴 닉네임 포함, 실제 월드 그림 monk_m2), 회귀 e2e 55 · bf-layout 71 · charid 11 · member 17 · portal 61

## 2026-12-13 한도 1,500 · 한 번 지급 상한 150 (월드·대표님 결정)
- 센터 하루 한도(dailyCreditCap): 150 → 1,500 (운영 D1 settings). 설정 상한 1,500 (DB 에 더 큰 값이 있어도 1,500 으로 씀)
- 한 번 지급 상한 `MAX_REWARD_PER_GRANT = 150` (src/server/config.ts): levelUpReward·bestRecordReward·missionRewards·weeklyRankRewards 는 150 초과로 설정 불가(400), 월드로 보내기 직전에도 150 초과·정수 아님이면 보내지 않음(world_grants failed, last_error over_cap, 경고 로그)
- 크레딧 보상은 블록 맞추기에만 있음 (다른 게임은 크레딧 없음)
- 시험: tests/world.int.test.ts 23/23, api.int 18/18 (샌드박스)

## 2026-12-13 색깔 맞히기(스트룹) 함정 버튼 없앰 (대표님 결정)
- 문제: 4단계부터 버튼 이름을 일부러 다른 색 글씨로 써서(예: 「주황」 버튼이 노란 글씨, 「초록」 버튼이 주황 글씨) 정답이 오류처럼 보임
- 수정: 모든 단계에서 함정 끔 → 버튼은 항상 자기 색 (4·5·6·9·12·15단계). 4~6단계 이름 「6가지 색」「버튼이 섞여요」「6색 보스」, 2장 안내 창을 「6가지 색으로 늘어나요」로
- 카드 순서·정답·채점은 예전과 같게 유지 (예전 함정 단계는 난수 한 번 소비만 남김) → 진행 중 세션·기존 기록 검증 그대로, 엔진 버전 그대로 s1.0.0
- 위쪽 안내 띄어쓰기 「글자 색을 고르세요」
- 목표 점수 다시 계산 (scripts/stroop-calibrate.ts --write): 4·5·6·9·12·15단계 100~200점 올라감, 나머지 그대로
- 시험 (샌드박스): 카드 480,000장 예전과 동일·함정 0, 채점 동일, stroop unit 13 · api 11 · e2e 51 · full 89 · layout 56

## 2026-12-13 월드·대표님 결정 (주간 보상·하루 경계)
- 주간 순위 보상: 센터 하루 한도 1,500 밖 그대로. 주간 보상 받는 날 최대 1,600 → 월드가 1,500 넘는 부분만 limited, 그 건은 끝(부족분 새 ref 금지)
- 하루 경계: 센터 자정(00:00 KST) 그대로, 월드 06:00 KST 그대로
- 다시 정하는 때: 보상 금액을 크게 올려 하루 1,500 에 가까워질 수 있을 때 (경계 06:00 맞추기·주간 보상 한도 포함). **보상 금액을 올리기 전에 월드에 먼저 알린다** (src/server/config.ts 주석)
- ⑧ 실기기: 대표님 스크린샷으로 확인된 것 — 허브 입장·닉네임·캐릭터 얼굴·Lv.5·크레딧 30·메인 목록·스트룹 플레이 (모두 수정 배포 전 화면). 18:13 디자인 수정, 18:33 한도 1,500, 19:09 스트룹 함정 없앰은 실기기 미확인

---
## 2026-12-13 새 게임 「불사의 문」 0단계 시제품 (별도 프로젝트)
- 위치: `gate/` (자체 package.json·빌드·README). brain-touch-games 코드/DB/배포에는 영향 없음.
- 배포: https://gate-of-wisdom.pages.dev (CF Pages `gate-of-wisdom`, BYOK)
- 자세한 내용: `gate/README.md`
- **이어서 개발하기: `gate/DEVELOP.md`** — 「불사의문 개발합니다」라고 하면 이 문서대로 바로 이어서 개발 (규칙·시작 절차·구조·현재 상태 v7·다음 할 일)
- 원본 기획서 전체: `gate/docs/SPEC_원본지시서.md`


## 2026-12-14 순위 탭: 「종합」 순위 추가 + 게임별 크레딧 안내
- 순위 탭 맨 앞에 **종합** 칩(기본 선택). 전체 게임의 순위 점수를 합산해 순위를 매김
  - 합산 기준: 블록 맞추기=기간 내 한 판 최고(FLOW) · 색깔 맞히기·기억의 마을·버블바다·숨은그림=기간 내 단계별 최고 점수의 합
  - 챌린지(오늘의 기억·오늘의 바다·데일리)는 합산하지 않음 → 종합에서는 「챌린지」 기간 버튼 숨김
  - 동점이면 먼저 도달한 사람이 위. 탈퇴·숨김 회원 제외
  - API: `GET /api/rankings/overall?period=day|week|month|all` → `{ top[], me{…, breakdown{게임id:점수}}, participants }`
  - 내 순위 위에 「내 점수 구성」(게임별 합산 내역) 표시
- 게임별 순위는 기존 그대로 (칩으로 선택). 각 순위 화면 아래에 **크레딧 받는 경우** 안내 박스
  - 크레딧은 **블록 맞추기에서만** 지급: 레벨업 20 · 개인 최고 갱신 10(하루 1회) · 일일 미션 10~25 · 지난주 순위 1~10위 100/70/50/30/30/20×5 · 센터 하루 한도 1,500(주간 보상은 한도 밖)
  - 기억의 마을·숨은그림·버블바다·색깔 맞히기: 크레딧 없음 (점수·별·경험치만, 버블바다 진주는 크레딧 아님)
- 파일: `src/server/api.ts`(overall), `client/portal.ts`(칩·안내), `src/portal/page.ts`, `public/static/portal.css`

## 크레딧 지급 개선 (2026-12-14)
지금 방식 그대로(서버가 기록을 검증한 뒤 바로 지급) 5개 게임 모두에서 크레딧을 받도록 넓혔습니다.
- **코드**: `src/server/credits.ts`(지급 공통, ref 중복 방지·하루 한도), `src/server/rewards.ts`(게임별 규칙), `client/rewards.ts`(알림창).
- **규칙**: 단계 첫 클리어(색깔 10/16/24, 기억·버블 5/8/12, 숨은그림 3/4), 별 승급(2★·3★ 각 1회), 돌파 기념(색깔 5·10·15단계 20/30/50, 기억·버블 10·20·30단계 20/30/50, 숨은그림 10단계마다 10), 오늘의 도전(기억·버블 8), 레벨업 20(전 게임 공통, ref `levelup:{uid}:{lv}` 로 블록 맞추기와 중복 없음), 하루 첫 훈련 10.
- **한도**: 위 보상은 모두 하루 한도(`dailyCreditCap`, 최대 1,500)에 포함. 단계 보상은 한도가 모자라면 통째로 넘기고 ref 를 남기지 않아 다음 날 다시 받을 수 있음.
- **월드**: `worldRef` 에 `stage/star/miles/daily/dchal` 머리말 추가. 월드가 모르는 새 사유는 월드로 `mission` 으로 보냄. **보상량을 실제로 늘리기 전에 월드에 먼저 알릴 것** (config.ts 결정 사항).
- **알림창**: 합계 30 미만은 4초 뒤 저절로 닫히는 안내, 30 이상이거나 레벨업·돌파 기념이 있으면 "확인"을 눌러야 닫힘. 순위 탭 안내문과 크레딧 내역 이름도 갱신.
- **시험**: `tests/credits-games.int.test.ts` 추가.

## 2026-12-14 메인: 불사의 문(준비 중) 추가 · 상단 배너 무작위 · 개선안 3가지
- `불사의 문`을 레지스트리에 `status: 'soon'`으로 추가 (`src/portal/games.ts`, `store.ts`, 아이콘 `art.ts`)
- 상단 배너: 출시 게임 5개 + 불사의 문. **열 때마다 순서가 무작위**(배너 바로 뒤의 작은 인라인 스크립트가 그리기 전에 섞으므로 깜빡임 없음). 첫 장 그림만 먼저 받음
- 불사의 문 배너는 일주문 그림이 배너를 꽉 채우고 천천히 확대됨. 버튼은 「알림」(나오면 알려 주세요 저장, `bt:notify`)
- 그림: `public/static/shots/gate-hero.webp`(배너), `gate-wide.webp`(시안 C), `gate-mark.webp`(아이콘) — `gate/public/assets/title.webp`·`gate.webp`에서 잘라 만듦
- 서비스워커 캐시 `bt-portal-v17`
- 개선안 3가지(정적 시안): `/mockups/main/` — A 시네마 배너+오늘의 훈련, B 밝은 웰니스, C 게임 매거진
- 시험(샌드박스 모의 기기): portal-e2e 61/61 (게임 수 7→8, 기억력 필터 2→3으로 기대값 수정), 배너 순서 4번 열어 모두 다름, JS 오류 0. 실기기 미확인. **운영 배포 안 함**
- (2026-12-14) 운영 배포: https://e55a7d04.brain-touch-games.pages.dev (BYOK). 운영 확인(샌드박스): 메인 200, 불사의 문 배너·그림 200, 배너 순서 새로 열 때마다 다름, 서비스워커 v17, /api/health 200, JS 오류 0. training.ilovebrain.kr 는 해외 보안 확인으로 샌드박스에서 403(기존과 같음). 알림 버튼 누르기는 운영의 회원 전용 안내 화면이 손님을 가려서 샌드박스에서 못 함 → 실기기 확인 필요

## 2026-12-14 (2) 상단 배너 열린 채로 무작위 전환 · 알림 확인 카드 개선 (대표님 실기기 피드백)
- 배너: 앱이 열려 있는 동안 **5초마다 무작위 배너로** 넘어감(같은 배너 연속 안 나옴). 손가락으로 만지면 9초 멈춤, 상세 창·다른 탭·배너가 화면 밖일 때·앱이 뒤에 있을 때 멈춤. 앱으로 돌아오거나 투데이 탭으로 돌아오면 바로 다른 배너. 넘어갈 그림은 미리 받아 둠 (`client/portal.ts` initCarousel)
- 알림: 아래쪽 한 줄 문구 → **화면 가운데 확인 카드**(종 아이콘·「알림 신청 완료」·「불사의 문이 나오면 바로 알려 드릴게요」·확인 버튼, 뒤 어둡게, 누르면 닫힘). 조사 이/가 자동. 신청한 버튼은 「✓ 신청됨」, 다시 누르면 「이미 알림을 신청했어요」
- 서비스워커 캐시 `bt-portal-v18`
- 시험(샌드박스 모의 기기): `tests/_bannerauto.mjs` 13/13, portal-e2e 61/61. 실기기 미확인

## 2026-12-14 (3) 대표님 결정
- 배너 넘어가는 간격: **5초 유지**
- 메인 개선안 A·B·C: **채택 안 함**(디자인이 조잡함) → 지금 메인 디자인 그대로 사용. 시안 파일 `public/mockups/main/`과 시안 C에만 쓰던 `gate-wide.webp`는 지움(git 기록에는 남아 있음). 운영에서는 다음 배포 때 같이 빠짐

## 2026-12-14 (4) 포켓명상(함께 숨쉬기) 최종 개발문서
- **새 창에서 「포켓명상 개발합니다」 → `docs/POCKET_MEDITATION_DEVELOP.md` 대로 바로 개발**
- 내용: 혼자 하다가 누가 들어오면 화면에 함께 보이는 호흡 훈련. 서버 시계 하나로 모든 사람이 같은 숨. 호흡 3가지(박스·4-7-8·벌)는 논문 값 그대로(Balban 2023, Vierra 2022, Nivethitha 2017). 점수·순위 없음
- 참고로 받은 기존 뉴로메트릭 지시문: `docs/pocket-meditation-old-spec.md` (참고만)

## 2026-12-14 (5) 포켓명상(함께 숨쉬기) 1~3단계 구현 (샌드박스 시험 완료 · 운영 배포 전)
- **주소** `/games/meditation` (`?program=box|breathing_478|bhramari` 는 고르기 없이 준비 창으로, `/meditation` → 301)
- **화면 3개**: ① 고르기(카드 4장, 방마다 「지금 n명이 함께 숨쉬고 있어요」 10초마다 갱신, 논문 근거 창, 이름 없이 함께하기·소리 켜기) ② 함께 숨쉬기(동그라미·단계 글 40px·셈·남은 시간 막대·함께하는 사람 얼굴·소리/진동 버튼·그만하기 확인) ③ 마침(「잘하셨어요」 또는 「n분 함께했어요」, 오늘 몇 분·연속 며칠, 함께한 사람 얼굴)
- **호흡 3가지는 논문 그대로**: 박스 4·4·4·4/5분(Balban 2023) · 4-7-8 6번×3세트·쉼 1분·462초(Vierra 2022) · 벌 호흡 1분 6번/5분(Nivethitha 2017). 벌(4+6초) 나누기는 논문에 초가 없어 정한 값 【구현값】. `tests/meditation.test.ts` 「논문 값 불변 시험」이 바뀌면 실패
- **카메라 실험(직원용)** `/games/meditation/lab` — 카메라로 숨·입·머리·깜빡임 신호를 읽어 보는 실험 화면(MediaPipe Face Landmarker, 기기 안에서만 처리·저장/전송 없음). 화면 3가지 `?design=mirror|gauge|calm`, 호흡 `?program=`, 모의 신호 `?mock=1`. 점수·보상·완료 판정에는 쓰지 않음. 기준값은 임시. 진짜 사람 영상 확인 전. 시험: `tests/meditation-signals.test.ts`, `tests/lab-e2e.mjs`, `tests/lab-realcam.mjs`, 화면 캡처 `tests/lab-shots.mjs`
- **함께하는 원리**: 서버 시계 하나(`EPOCH` + 한 숨 길이)로 모두 같은 숨. 5초마다 `beat` 로 출석(D1 `meditation_presence`), 15초 안 출석 = 방에 있음. 새로 온 사람은 **다음 들이쉬기 시작 순간**에 나타남. 서버 시계는 5번 재서 왕복이 가장 짧은 값으로 맞추고 beat 로 100ms 이하씩 보정
- **서버가 판정**: 시간·완료는 서버가 계산(위조 불가). 완료하면 기존 「오늘의 첫 훈련」(하루 1번, 새 금액 없음)만. 점수·순위·XP 없음, 순위 탭에서 제외
- **개인정보**: 다른 사람에게 보이는 건 대화명·캐릭터 얼굴·상태뿐. `uid` 는 세션마다 바뀌는 임시 번호. 「이름 없이 함께하기」를 켜면 「명상 친구」
- **메인**: 상단 배너 + 모든 게임 목록에 「포켓명상」(NEW), 배너 문구 「지금 n명이 함께 숨쉬고 있어요」(0명이면 「함께 숨쉬는 명상 방」, 15초마다 갱신). 서비스워커 캐시 `bt-portal-v19`
- **파일**: `src/meditation/{programs,rules,page}.ts` · `src/server/meditation-api.ts` · `client/meditation/{main,breath,room,clock,sound,copy,state}.ts` · `public/static/meditation.css` · `public/static/meditation/*.mp3`(불사의 문 소리를 다듬음) · `migrations/0010_meditation.sql`
- **시험(샌드박스)**: 단위 29개, API 통합 11개, 화면 시험(`tests/meditation-e2e.mjs`, 두 사람 합류·같은 단계·시계 차이·4-7-8 세트·레이아웃·움직임 줄이기·JS 오류) iPhone 13 / iPhone SE 320px / Pixel 7 각 38/38, 메인 회귀(`portal-e2e`) 61/61(게임 수 기대값 8→9). **실기기(휴대폰 2대) 확인은 아직 안 했음**
- **개발 미리보기 전용** `?speed=N`(localhost 에서만 동작, 운영에서는 무시): 시험용 빠른 시계
- **아직 안 한 것**: ① 음성 안내 파일(처음 2번의 숨에만) — 만들기 전 대표님께 알림 필요 ② 메인 배너 그림은 임시 SVG(`public/static/shots/meditation-hero.svg`) — 이미지 생성 전 대표님께 알림 필요 ③ 운영 마이그레이션·배포(대표님 승인 후) ④ 실기기 확인
