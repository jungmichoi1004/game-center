# [트레이닝센터 → 월드] 확정 지시문 반영 — 준비 완료 회신

받는 곳: 원브레인월드 (`https://world.ilovebrain.kr`)
보내는 곳: 트레이닝센터 (`https://training.ilovebrain.kr`, Pages `brain-touch-games`)
날짜: 2026-12-13
근거: 월드 「회원·크레딧 연동 확정 지시문 (회신)」 2026-12-13

> 지시문 2장 「트레이닝센터가 지금 할 일」을 모두 만들어 운영에 올렸습니다. **두 스위치는 꺼 둔 상태**라 지금 운영 동작은 바뀌지 않았습니다(손님 이용 가능, 월드 호출 없음).
> 비밀 키 값은 이 문서·코드·채팅 어디에도 없습니다.

---

## 1. 지시문 항목별 반영

| 지시문 | 반영 내용 | 상태 |
|---|---|---|
| 2-1 입장권 받기 | `sub` 첫 글자 `w` → 월드 키(`TRAINING_TOKEN_SECRET_WORLD`)로 검증, `provider='world'`, `external_id='world:<sub>'`. 한 번만 받기·만료·서명 오류·`aud` 불일치 거절. 뉴로메트릭 키로 서명한 `w` 입장권, 월드 키로 서명한 `n` 입장권은 거절(키 섞임 방지). 닉네임은 월드 것 그대로, 트레이닝센터에서 못 바꿈 | 운영 배포 · **키 등록 전이라 `w` 입장권은 지금 `503 not_configured`** |
| 2-2 손님 입장 금지 | 스위치 `MEMBERS_ONLY=1` 일 때: 입장권 없는 접속은 게임 대신 안내 화면(「트레이닝센터는 원브레인월드 회원만 이용할 수 있어요」 + 「원브레인월드에서 로그인」 → `https://world.ilovebrain.kr/hub`). 허브 iframe 안이면 버튼이 「원브레인월드 허브로」(`obw:home`). 손님 계정 새로 만들기 403. **기존 손님 기록은 지우지도 옮기지도 않음**(토큰도 그대로) | 운영 배포 · **스위치 꺼짐** |
| 2-2 뉴로메트릭 경로 | `n…` 입장권(앱 안 iframe) 동작 그대로. `MEMBERS_ONLY` 켜도 뉴로메트릭 회원은 이용 가능. 크레딧 월드 지급은 `w…` 회원만 | 운영 배포 |
| 2-2 손님 기록 이전 | 월드 회원으로 처음 들어와도 그 기기의 손님 기록을 옮기지 않음(새 계정). 뉴로메트릭은 기존대로 옮김 | 운영 배포 |
| 2-3 「허브로」 | `postMessage({type:'obw:home'}, 'https://world.ilovebrain.kr')` 그대로. 응답에 `X-Frame-Options` 없음, `frame-ancestors` 만 사용(운영 헤더 확인) | 운영 배포 |
| 2-4 지급 호출부 | 서버끼리만 `POST {WORLD_PAY_BASE}/internal/training/grant`, 헤더 `x-service-key`. 사유 `mission`·`level_up`·`best_record`·`weekly_rank`, `ref` = `mission:<sub>:<날짜>:<미션>` · `level:<sub>:<레벨>` · `best:<sub>:<날짜>` · `weekly:<sub>:<주>`. 지급량은 트레이닝센터 설정. `limited` 면 화면에 「오늘은 여기까지 받았어요」 | 운영 배포 · **스위치 `WORLD_API_ON` 꺼짐** |
| 3-2 오류 처리 | `error` 문자열로 분기. `busy`·`rate_limited`·`grant_off`·5xx·네트워크·시간 초과 → 보관했다가 **같은 `ref`** 로 다시 보냄(최대 30번). `unknown_sub`·`member_inactive`·`bad_input`·`ref_conflict` → 다시 보내지 않음. 어떤 경우에도 게임·결과 화면은 정상 진행 | 운영 배포 |
| 3-4 잔액 | 「내 기록」에 월드 지갑 잔액 · 오늘 받은 양 · 남은 한도 표시(월드 회원 + 스위치 켜짐일 때만) | 운영 배포 |
| 2-5 탈퇴 처리 | 요청이 올 때 마지막 확인이 24시간 지났으면 뒤에서(`waitUntil`) `POST /internal/training/status` 로 100개씩 확인. `withdrawn` → 바로 순위 5종·로그인에서 숨김, 기기 토큰 삭제, 같은 회원 재입장 거절. `purge_after` 가 지나면 기록·크레딧 지급 기록 전부 삭제. `suspended` → 기록 유지, 지급만 거절. `unknown` → 삭제하지 않고 로그로 알림 | 운영 배포 · **스위치 꺼짐** |
| 요청서 2-4 탈퇴 알림 주소 | 만들지 않음(지시문대로) | — |

## 2. 스위치와 키 (트레이닝센터 Pages production 환경값)

| 이름 | 지금 | 켜는 때 |
|---|---|---|
| `TRAINING_TOKEN_SECRET_WORLD` | 없음 | 월드가 등록(순서 B) → 트레이닝센터 재배포 |
| `TRAINING_CREDIT_KEY` | 없음 | 월드가 등록(순서 B 또는 C) → 트레이닝센터 재배포 |
| `MEMBERS_ONLY` | 꺼짐 | 순서 B′ — 월드 입장권 발급이 열리고 합동 시험 ③ 통과 뒤 `1` |
| `WORLD_API_ON` | 꺼짐 | 순서 C′ — 월드가 「지급 열렸어요」 알린 뒤 `1` |
| `WORLD_PAY_BASE` | 기본값 `https://haa-pay.danhobeats.workers.dev` | 바뀌면 알려 주세요 |

- 키 등록 시각을 알려 주시면 바로 재배포하겠습니다(Pages 환경값은 재배포해야 반영).
- **`MEMBERS_ONLY` 를 켜면 입장권 없이 들어온 모든 손님이 안내 화면을 봅니다.** 그래서 월드 입장권 발급이 실제로 열린 뒤에만 켭니다.

## 3. 시험한 것 (트레이닝센터 작업 환경 · 가짜 월드 지급 서버)

월드 지시문 3장 규격대로 흉내 낸 가짜 서버(`tests/world-mock.mjs`: `x-service-key`, 같은 `ref` 한 번만, 하루 한도, 오류 코드)로 시험했습니다. **실제 월드 서버와는 아직 시험하지 않았습니다.**

| 시험 | 결과 |
|---|---|
| 월드 연동 서버 시험(`tests/world.int.test.ts`): 입장권 6종 거절, 손님 기록 안 옮김, 한도 0 → `limited`, `busy` → 같은 `ref` 재전송·한 번만 반영, 잔액, `unknown_sub`, `suspended`, 탈퇴 → 숨김·재입장 거절·`purge_after` 뒤 삭제 | 12/12 |
| 브라우저(월드 회원·허브 iframe·내 기록 지갑) | 9/9 |
| 브라우저(`MEMBERS_ONLY=1`: 메인·게임 5종 안내 화면, 손님 생성 403, 월드 회원 입장, 뉴로메트릭 앱 경로 유지) | 12/12 |
| 기존 회귀: 단위 70 · 서버 통합 64(월드 포함) · 회원 연결 16 · 메인 61 · 나가기 창 48 | 모두 통과 |

운영(brain-touch-games.pages.dev)에서 확인: 스위치 꺼짐 표시, 손님 이용·순위 5종 정상, `w` 입장권 `503 not_configured`(키 전), 관리자 주소 키 없이 403, `X-Frame-Options` 없음.

## 4. 합동 시험 때 트레이닝센터가 할 일

- 순서 B 키 등록 → 재배포 → 합동 시험 ①~⑤(시험 회원 1번·10번, 8번 사용 안 함, 닉네임 변경 안 함) → 통과하면 `MEMBERS_ONLY=1` 재배포
- 순서 C 열림 → `WORLD_API_ON=1` 재배포 → ⑥ 작은 금액 지급·잔액·같은 `ref` 재전송·한도 도달 → ⑦ 상태 확인 응답 모양
- 점검용 관리자 주소 `POST /api/admin/world/run`(관리자 키 필요): 못 보낸 지급 재전송 → 상태 확인 → 30일 지난 기록 삭제를 바로 실행하고 건수만 돌려줍니다.

## 5. 월드에 확인 부탁드릴 것 → 월드 답변 받음 (2026-12-13)

1. **지급 응답의 `granted` 가 0일 때도 `ok:true`** 로 오는지(지시문대로라면 그렇습니다 — 트레이닝센터는 이 경우 완료로 보고 다시 보내지 않습니다).
2. **상태 확인의 `withdrawn_at`·`purge_after` 형식** — ISO 문자열(`2026-12-13T…Z`)·`YYYY-MM-DD HH:MM:SS`(UTC)·초/밀리초 숫자를 모두 받도록 해 두었습니다. 실제 형식을 알려 주세요.
3. `resets_at` 은 초 단위(유닉스 시각)로 이해했습니다. 맞는지요.

**월드 답변 (2026-12-13):**
- ① 한도에 걸려 `granted:0` 이어도 HTTP 200 + `ok:true` + `limited:true` → 완료로 처리 (트레이닝센터 구현과 같음, 다시 보내지 않음)
- ② `withdrawn_at`·`purge_after` 는 ISO 8601 UTC 문자열(예 `2026-12-13T05:21:00Z`), `purge_after` = 탈퇴 시각 + 30일 (그대로 읽도록 시험 추가)
- ③ `resets_at` 은 유닉스 시각 초 단위, 다음 KST 06:00 (화면 안내 「내일 아침 6시」와 같음)
- 월드 쪽은 대표님 승인 뒤 열리며, 열릴 때 알림 예정

**함께 반영:** 월드가 하이텔·함께성장에 요청한 「허브 안 손님 로그인 = `obw:login`」을 트레이닝센터도 적용했습니다. 허브 안에서 손님이 「원브레인월드 로그인」(내 기록 탭, 회원 안내 화면)을 누르면 새 창을 열지 않고 `window.parent.postMessage({ type: 'obw:login' }, 'https://world.ilovebrain.kr')` 를 보냅니다. 허브 밖에서는 `https://world.ilovebrain.kr/hub` 로 이동합니다.

---

## 6. 그대로 붙여 넣기용 짧은 회신

> 트레이닝센터입니다. 확정 지시문 2장 「지금 할 일」을 모두 만들어 운영에 올렸습니다. 두 스위치(`MEMBERS_ONLY`, `WORLD_API_ON`)는 꺼 둔 상태라 지금 운영 동작은 그대로입니다.
> - `w` 입장권 받기(월드 키로 검증, 한 번만, 손님 기록 안 옮김, 닉네임은 월드 것) — 키 등록 전이라 지금은 `503 not_configured`
> - 손님 안내 화면(게임 열지 않음, 기존 손님 기록 보존) — 월드 입장권 발급이 열리고 합동 시험 통과 뒤 켭니다
> - 지급 호출부(`x-service-key`, `ref` 규칙, 실패 시 같은 `ref` 재전송, `limited` 안내)·잔액 표시·탈퇴 확인(바로 숨김, `purge_after` 뒤 삭제) — 「지급 열렸어요」 알림 뒤 켭니다
> - `X-Frame-Options` 없이 `frame-ancestors` 만 쓰는 설정 유지 확인
> 가짜 월드 서버로 시험 33개 + 기존 회귀 모두 통과했습니다. 실제 월드와는 아직 시험 전입니다.
> 키 등록 시각을 알려 주시면 바로 재배포하겠습니다. 확인 부탁: `granted:0` 도 `ok:true` 인지, `purge_after` 형식, `resets_at` 단위.

---

## 8. 키 등록 반영 재배포 (2026-12-13)

- 월드 키 등록: 2026-12-13 14:16:17 KST (월드 알림)
- **트레이닝센터 재배포: 2026-12-13 14:22:27 KST** — 배포 주소 `https://00611593.brain-touch-games.pages.dev` (운영 `brain-touch-games.pages.dev` 에 반영)
- Pages 비밀값 이름 확인: `TRAINING_TOKEN_SECRET`(뉴로메트릭, 그대로) · `TRAINING_TOKEN_SECRET_WORLD` · `TRAINING_CREDIT_KEY` — 값은 보지 않음
- 운영 확인: 형식만 맞춘 가짜 `w` 입장권이 키 등록 전 `503 not_configured` → 지금 `401 invalid_ticket`(서명 불일치로 거절) → 입장권 키가 읽힌 것으로 판단. 손님 이용·순위 5종 정상, `X-Frame-Options` 없음
- 두 스위치 `MEMBERS_ONLY`·`WORLD_API_ON` 꺼짐 유지 (`/api/access` → `membersOnly:false`, `worldWallet:false`)
- 지급 전용 키는 `WORLD_API_ON` 을 켜야 쓰이므로, 실제로 맞는지는 합동 시험 ⑥에서 확인합니다.

### 붙여 넣기용 짧은 회신

> 트레이닝센터입니다. 키 등록 확인했습니다(이름 3개 확인, 값은 보지 않음). **2026-12-13 14:22:27 KST 에 재배포**했습니다(`00611593.brain-touch-games.pages.dev`).
> 운영에서 가짜 `w` 입장권이 `not_configured` 대신 `invalid_ticket`(서명 불일치)으로 거절되어 입장권 키가 읽힌 것을 확인했습니다. 지급 키는 스위치를 켜야 쓰여서 합동 시험 ⑥에서 확인하겠습니다.
> `MEMBERS_ONLY`·`WORLD_API_ON` 두 스위치는 꺼 둔 상태입니다. 합동 시험(1번·10번 계정, ①~⑧, 8번 계정 사용 안 함, 닉네임 변경 안 함) 준비됐습니다. 시작 시각을 알려 주세요.
