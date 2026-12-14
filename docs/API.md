# BLOCK FLOW API 명세 (v1, engine 1.0.0)

Base: `/api` · JSON · 인증: `Authorization: Bearer <64-hex token>` · 모든 응답 `Cache-Control: no-store`

오류 형식: `{ "error": "<code>", ...extra }`

| 코드 | 의미 |
|---|---|
| 401 `unauthorized` | 토큰 없음/무효 |
| 403 `forbidden` | 관리자 키 불일치 |
| 404 `session_not_found` / `mission_not_today` | 대상 없음 (타인 세션 포함) |
| 409 `already_claimed` / `session_rejected` | 중복 수령 / 이미 거부된 세션 |
| 422 `rejected` + `reason` | 서버 검증 실패 (`score_mismatch`, `illegal_move_N`, `too_fast`, `session_expired`) |
| 429 `rate_limited` | 분당 요청 한도 초과 (기본 60/분/사용자) |

## 인증 / 프로필
| Method | Path | 설명 |
|---|---|---|
| GET | `/health` | `{ ok, engineVersion, supported[] }` |
| POST | `/auth/guest` | body `{ nickname?, avatar? }` → `{ token, user }`. 토큰은 1회만 반환, 서버엔 SHA-256 해시만 저장 |
| GET | `/me` | `{ user }` (level, tier, xp, bestScore, credits, creditsAreTest) |
| PATCH | `/me` | body `{ nickname?, avatar? }` 닉네임 2–12자 (문자/숫자/공백/_.-) |

## 게임 세션 (서버 점수 검증)
| Method | Path | 설명 |
|---|---|---|
| POST | `/sessions` | body `{ mode: "flow" \| "daily" }` → `{ sessionId, seed, mode, engineVersion, challengeDate }`. seed는 서버가 생성 (daily는 KST 날짜별 고정) |
| POST | `/sessions/:id/submit` | body `{ moves: [[slot,row,col],...], score, engineVersion }` |

**검증 절차**: 세션 소유자 확인 → 엔진 버전 지원 확인 → 세션 유효기간(기본 7일) → 최소 소요시간(`moves × minMsPerMove`) → 서버에서 seed로 **전체 게임 재시뮬레이션** (모든 수의 합법성, 블록 생성 순서 동일성) → 게임 종료 상태 확인 → 클라이언트 점수와 서버 계산 점수 일치 확인 → `open→verified` 원자적 전환(UPDATE … WHERE status='open') → XP/레벨/보상 지급.

재제출은 멱등: 이미 verified면 `{ status:"verified", duplicate:true }` 반환, 추가 지급 없음. 동시 4중 제출 테스트에서 1회만 지급됨을 확인.

응답 예: `{ status, score, stats, xp, isBest, levelBefore, levelAfter, rewards:[{reason,amount}], user }`

## 랭킹
`GET /rankings?period=day|week|month|all` · `GET /rankings?mode=daily[&date=YYYY-MM-DD]`

- 기준: 기간 내 **한 게임 최고 점수** (사용자당 1행). 누적 점수/플레이 시간 아님
- 동점: 먼저 달성(submitted_at 빠른 순) → 세션 id
- 기간 경계: KST (일: 00:00, 주: 월요일 00:00 ISO week, 월: 1일)
- 응답: `{ period, key, participants, top[50]: {rank,userId,nickname,avatar,level,score,at}, me }`

## 미션 / 보상 (테스트 크레딧)
| Method | Path | 설명 |
|---|---|---|
| GET | `/missions` | 오늘(KST)의 미션 3개 + 진행도 (서버 검증 게임만 집계) |
| POST | `/missions/:id/claim` | 완료 미션 보상. ref `mission:{user}:{day}:{id}` UNIQUE → 중복 불가 |
| GET | `/rewards` | 잔액, 지난주 순위 보상 정보, 원장 30건, 정책 |
| POST | `/rewards/weekly/claim` | 지난주 FLOW 랭킹 보상 (ref `weekly:{user}:{week}`) |
| GET | `/stats` | 전체/오늘/주/월 최고, 게임 수, 평균, 최대 콤보, 제거 블록, 퍼펙트, 최근 30게임 |

크레딧 잔액 = `credit_ledger` 합계 (비정규화 컬럼 없음). 미션·레벨업·최고기록 보상은 일일 한도(`dailyCreditCap`) 적용. 모든 행 `is_test=1`.

## 관리자
헤더 `x-admin-key: <ADMIN_KEY>` (Cloudflare secret, 16자 이상, 상수시간 비교)

| Method | Path | 설명 |
|---|---|---|
| GET | `/admin/settings` | 현재 설정 |
| PUT | `/admin/settings` | 부분 갱신, 키/값 검증. `dailyCreditCap, levelUpReward, bestRecordReward, weeklyRankRewards[], missionRewards{id:n}, minMsPerMove, maxSessionAgeMs, rateLimitPerMin` |

## STROOP (`/api/stroop/*`, 모두 Bearer 토큰 필요)

| Method | Path | 설명 |
|---|---|---|
| GET | `/stroop/progress` | 15단계 `{stage, chapter, boss, targets{pass,s2,s3}, best, stars, plays, cleared, unlocked}` + `summary{cleared, stars, maxStars, recommended, bestScore, todayPlays, streak, lastFocus}` |
| POST | `/stroop/sessions` | body `{stage}`. 잠긴 단계면 **403** `{error:'stage_locked', requires:{stage, score, best}}`. 성공 시 `{sessionId, seed, stage, engineVersion, targets}` |
| POST | `/stroop/sessions/:id/submit` | body `{responses:[[answer,rtMs]...], score, engineVersion}`. answer −1 = 누르지 않음/시간초과. 서버가 seed로 문제를 재생성해 재채점. 응답 `{status:'verified', score, stars, passed, targets, prevBest, isBest, firstClear, xp, next{stage, unlocked, newlyUnlocked}, metrics, prev}`. 거부 시 422 `{reason: bad_length|bad_response|bad_answer|bad_rt|score_mismatch|too_fast|implausible_rt|session_expired}`. 재제출은 `duplicate:true` |
| GET | `/stroop/stats` | 전체 평균 지표(정확도, 평균 반응, 간섭 차이, 전환 지연, 참기 실패율, 기억 정답률) + 최근 20판 |
| GET | `/stroop/rankings?period=day\|week\|month\|all` | 점수 = 기간 내 단계별 최고 점수의 합. 동점 → 별 많은 순 → 먼저 달성 |

해금 규칙: `stage N+1 unlocked ⇔ stroop_progress(N).best_score ≥ targets[N].pass`. 엔진 버전 `s1.0.0` (`src/stroop/engine.ts`, 클라이언트·서버 공용).

## 포켓명상 (`/api/meditation/*`, 로그인 필요 — `leave` 만 예외)

| Method | Path | 설명 |
|---|---|---|
| GET | `/meditation/clock` | `{ now }` 서버 시각. 클라이언트가 5번 재서 왕복이 가장 짧은 값으로 시계를 맞춘다 |
| GET | `/meditation/rooms` | `{ now, rooms: { box, breathing_478, bhramari, sigh } }` 방별 인원 (15초 안에 출석한 사람) |
| POST | `/meditation/start` | body `{ program, anon }`. 없는 프로그램 400 `invalid_program`. 이전에 열려 있던 판은 닫는다(같은 사람은 나중 것만 출석). 응답 `{ sessionId, startAt, now, program }` — `startAt` 은 지금부터 3초 이상 남은 가장 가까운 「들이쉬기 시작」 시각 |
| POST | `/meditation/beat` | body `{ sessionId, state: preparing\|breathing\|resting }`. 5초마다. 응답 `{ now, count, people: [{ uid, nick, charId, avatar, state, since, me }] }`. `uid` 는 세션마다 바뀌는 임시 번호(실제 회원 번호 아님), `anon` 인 사람은 `nick:'명상 친구'`·`charId:null`. 남의 세션 403, 없는 세션 404, 닫힌 세션 409 `session_closed` |
| POST | `/meditation/leave` | body `{ sessionId }` (text/plain 도 받음, `sendBeacon` 용, 로그인 헤더 없이 가능 — 추측 불가한 128비트 sessionId 가 열쇠). 출석 즉시 삭제 + 판 닫기 |
| POST | `/meditation/finish` | body `{ sessionId, stoppedEarly }`. **서버가 판정**: `sec = min(now, last_beat+5s) − started_at`, 완료 = `sec ≥ totalMs×0.95 − 5초` 그리고 `beats ≥ (sec/5)×0.6`. 클라이언트가 보낸 시간·완료는 무시. 응답 `{ completed, sec, duplicate, together, togetherFaces[≤6]{nick,charId,avatar}, today{sec,min,sessions}, streak, rewards, credits }`. 완료 시 기존 공통 「오늘의 첫 훈련」(하루 1번)만 지급 — 새 보상 금액 없음 |
| GET | `/meditation/me` | `{ todayMin, todaySec, streak, days[14]{day,min}, total }` |

- 공통 규칙·상수: `src/meditation/programs.ts`(호흡 4가지, `phaseAt`, `nextCycleStart`, `buildTimeline`), `src/meditation/rules.ts`(15초 만료, 완료 판정, 연속 일수). 클라이언트·서버가 같은 파일을 쓴다.
- 같은 방의 모든 사람은 `EPOCH(2026-12-15 00:00 KST)` + 한 숨 길이로 계산한 하나의 시계를 따른다 → 서로 신호를 주고받지 않아도 같은 순간에 들이쉬고 내쉰다.
- 출석 횟수는 3.5초 이상 간격의 요청만 센다(연타로 부풀릴 수 없음). 1.5초 안에 다시 오면 쓰기 없이 목록만 돌려준다.
- 점수·순위·XP 없음. 순위 탭에는 나오지 않는다.
