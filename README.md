# BRAIN TOUCH : BLOCK FLOW

**Touch. Match. Flow.** — 모바일 세로 화면 전용 8×8 블록 퍼즐 웹 게임 (브레인터치 시리즈 1편)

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
| 합성 효과음 13종 + 생성형 앰비언트 BGM, 리미터, 개별 음량/ON-OFF | ✅ |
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

- `/` — 게임 (SPA)
- `/api/*` — REST API, 상세는 [`docs/API.md`](docs/API.md)
  - `POST /api/auth/guest`, `GET|PATCH /api/me`
  - `POST /api/sessions`, `POST /api/sessions/:id/submit`
  - `GET /api/rankings?period=day|week|month|all`, `GET /api/rankings?mode=daily`
  - `GET /api/missions`, `POST /api/missions/:id/claim`
  - `GET /api/rewards`, `POST /api/rewards/weekly/claim`, `GET /api/stats`
  - `GET|PUT /api/admin/settings` (헤더 `x-admin-key`)

## 3. 구조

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
src/index.tsx        라우팅 + 보안 헤더,  src/page.ts  HTML 셸 + SVG 로고
client/              ← 브라우저 (esbuild → public/static/game.js, 의존성 0)
  view.ts            Canvas 2D 렌더러 + 입력 + 이펙트 (온디맨드 렌더)
  audio.ts           Web Audio 엔진 (합성 SFX, 생성형 BGM, 리미터)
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

## 5. 데이터 아키텍처 (Cloudflare D1)

- `users` — 게스트 토큰 해시, `external_id`(원브레인월드 회원 ID 예약), 닉네임, 아바타, xp, best_score
- `sessions` — 서버 발급 seed, mode, engine_version, status(open/verified/rejected), 검증된 통계, KST day/week/month
- `credit_ledger` — 모든 크레딧 이동. `ref` UNIQUE로 멱등 지급, `is_test=1`. 잔액은 SUM으로 계산
- `settings` — 관리자 설정 (JSON)
- `rate_limits` — 분 단위 고정 윈도 요청 제한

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
npx playwright install chromium && node tests/e2e.mjs   # 모바일 에뮬레이션 E2E + 스크린샷
node tests/perf.mjs                 # 렌더 프레임 시간 측정
```

Genspark 전용 구조가 아닙니다. 일반 Node 22 + wrangler 환경이나 Codex에서 그대로 빌드할 수 있습니다.

## 7. 배포

- 플랫폼: Cloudflare Pages + D1
- 상태: ❌ **아직 배포하지 않음** (샌드박스 미리보기만)
- 절차: `wrangler d1 create webapp-production` → 출력된 id를 `wrangler.jsonc`의 `database_id`에 입력 → `npm run db:migrate:prod` → `wrangler pages secret put ADMIN_KEY` → `npm run deploy`

## 8. 테스트 결과 (2026-12-11, 샌드박스)

| 항목 | 방법 | 결과 |
|---|---|---|
| 규칙 엔진 (배치/중복 불가/범위 밖/줄 제거/교차 1회 처리/다중 제거/콤보 유지·초기화/게임오버/결정성/저장 왕복/리플레이) | vitest 20개 | **20/20 PASS** |
| 서버 API (인증, 닉네임 검증, 관리자 보호, 정상 검증, 중복·동시 제출 1회 지급, 점수 위조 거부, 다른 시드 리플레이 거부, 미종료 게임/타인 세션 거부, 엔진 버전, too_fast, 데일리 동일 시드, 랭킹 정렬·중복 없음, 미션 동시 수령 1회, 일일 한도) | vitest 18개 (실제 서버+D1) | **18/18 PASS** |
| 모바일 E2E — iPhone 13 / iPhone SE(320×568) / Pixel 7 에뮬레이션: 스크롤 없음, 실제 터치 드래그 배치, 정확한 드롭 위치, 보드 밖 드롭 복귀, 겹침 불가, 새로고침 후 동일 상태 복구, 게임오버, 서버 검증 표시, 5개 시트, JS 오류 0 | Playwright headless Chromium | **55/55 PASS** |
| 렌더 성능 | perf.mjs (헤드리스 데스크톱 CPU) | 프레임 중앙값 0.1ms, p95 0.2ms, 유휴 시 0fps, JS 힙 14MB |
| 오디오 과부하 (0.6초간 120개 동시 이벤트) | audio-stress.mjs | 출력 피크 0.89 (클리핑 없음), 동시 발음 22개로 제한, 버퍼 45개 사전 렌더 |
| **iPhone Safari / Android Chrome 실기기** | — | ⚠️ **미검증** |
| 실기기 터치감·햅틱·오디오 지연·발열·60FPS·장시간 플레이 | — | ⚠️ **미검증** |
| 음향의 청감 품질 | — | ⚠️ **미검증** (헤드리스 환경이라 소리 청취 불가) |

## 9. 미완성 / 알려진 제한

- 실기기 검증 전체 (위 표의 ⚠️ 항목)
- 원브레인월드 회원 인증·크레딧 API는 미연동입니다. 게스트 토큰과 테스트 크레딧으로 동작하며, 연동 지점은 `src/server/auth.ts` 주석에 정리했습니다.
- 관리자 화면(UI) 없음. 설정은 API로만 변경합니다.
- 기기를 바꾸면 게스트 계정이 이어지지 않습니다(회원 연동 시 해결).
- 서버 검증은 "합법적인 플레이인지"를 보장하지만 봇 플레이까지 막지는 못합니다(최소 소요시간 검사만 있음). 정교한 이상치 탐지는 향후 과제입니다.
- 주간 랭킹 보상은 사용자가 직접 수령하는 방식이며, 자동 정산(cron)은 없습니다.
- 다이내믹 BGM은 콤보에 따라 필터와 음표 밀도만 변하며, 악기 레이어 추가는 향후 과제입니다.
- 특수 블록, 친구·소셜, 음성 대화는 범위 밖입니다(구조상 확장 가능).

## 10. 권장 다음 단계
1. iPhone/Android 실기기에서 터치 오프셋(`liftFor`), 햅틱, 오디오 지연, 프레임 측정 → 수치 보정
2. 실제 이용자 플레이 데이터로 `GEN_PARAMS`, `FAMILY_WEIGHTS`, 콤보 유예 튜닝
3. 원브레인월드 인증 provider 추가 (`external_id` 매핑) 및 크레딧 API 연동
4. 관리자 대시보드, 이상 기록 탐지 (점수/시간 분포)
5. 테마별 BGM, 다이내믹 오디오 레이어
