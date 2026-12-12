# 원브레인월드 → 트레이닝센터 회원·크레딧 연동 요청서

작성일 2026-12-12 · 보내는 곳: 트레이닝센터(`training.ilovebrain.kr`, Cloudflare Pages `brain-touch-games`) · 받는 곳: 원브레인월드(`cn.haa.kr`, 프로젝트 「(단호코딩) 원브레인센터_홈페이지」)

> 이 문서는 **원브레인월드 쪽에서 할 일**만 적었습니다. 게임, 순위, 내 기록 저장은 트레이닝센터에 **이미 있고 운영 중**입니다.
> 원브레인월드 운영 배포는 그쪽 규칙대로 **대표님 「승인합니다」 후**에 진행해 주세요.
> 비밀 키 값은 이 문서, 코드, 로그 어디에도 적지 않습니다.

---

## 0. 한눈에 보기

| 항목 | 누가 | 내용 |
|---|---|---|
| ① 로그인 연결(입장권) | **원브레인월드** | 허브/로그인 → 10분짜리 입장권 발급 → 트레이닝센터로 보냄 |
| ② 순위·내 기록 저장 | 트레이닝센터(완료) | 입장권으로 들어온 회원 이름으로 저장·표시 |
| ③ 크레딧 주고받기 | **원브레인월드** | 서버끼리 쓰는 크레딧 API 4개(잔액·지급·차감·내역) |
| ④ 탈퇴 알림 | **원브레인월드** | 회원 탈퇴 시 트레이닝센터에 알려 기록 삭제 |
| ⑤ 비밀 키 2개 | 함께 | 입장권용·크레딧용을 **서로 다른 키**로 두 프로젝트에 등록 |
| ⑥ 개인정보 처리방침 | **원브레인월드** | 트레이닝센터로 넘어가는 정보 문구 확인 |

**넘기는 정보는 `sub`(회원을 구분하는 바꾼 값)와 `nick`(닉네임)만입니다.** 이름·이메일·전화번호·아이디·회원 번호 원본은 보내지 않습니다.

---

## 1. 입장권(로그인 연결) — 원브레인월드가 만들 것

뉴로메트릭 앱과 **똑같은 형식**입니다(트레이닝센터 `src/server/member-link.ts` 가 이미 받고 있음). 원브레인월드 회원만 `sub` 앞 글자를 `w` 로 구분합니다.

### 1-1. 입장권 발급 주소 (신규)

```
GET https://cn.haa.kr/api/member/training-ticket?ret=<돌아갈 주소>
  - 로그인 안 됨  → 302 /hub/login?next=<이 주소>   (로그인 후 다시 여기로)
  - 로그인 됨     → 302 <ret 또는 기본 주소>#t=<입장권>
```

- 기본 주소: `https://training.ilovebrain.kr/`
- `ret` 은 **아래 주소로 시작할 때만** 허용, 그 밖은 기본 주소로 보냄(열린 리다이렉트 방지):
  - `https://training.ilovebrain.kr/`
  - `https://brain-touch-games.pages.dev/`
- 임시 비밀번호 상태(`must_change_pw`)인 회원은 비밀번호 변경 화면을 먼저 거치게 해 주세요.
- 응답에 `cache-control: no-store`, `referrer-policy: no-referrer` 를 붙여 주세요.
- 입장권은 **주소의 `#` 뒤에만** 싣습니다(서버 로그·Referer로 새지 않음).

### 1-2. 입장권 형식

```
입장권 = base64url(JSON 바이트) + "." + base64url(HMAC-SHA256(TRAINING_TOKEN_SECRET_WORLD, <앞부분 문자열>))
JSON  = {
  "sub":  "w" + HMAC-SHA256(TRAINING_TOKEN_SECRET_WORLD, "training-sub:" + 회원번호) 앞 16바이트를 소문자 16진수 32자로,
  "nick": "<원브레인월드 닉네임>",
  "role": "member",
  "aud":  "training",
  "exp":  <지금 + 10분, 밀리초>
}
```

- `aud` 는 반드시 `"training"`.
- `sub` 는 `w` + 소문자 16진수 32자. **같은 회원은 항상 같은 값**이어야 기록이 이어집니다 → 키를 바꾸면 기록이 새 계정으로 갈라지므로 바꾸지 마세요.
- 닉네임은 그대로 보내면 됩니다. 트레이닝센터가 2~12자, 한글·영문·숫자·공백·`_ . -` 만 남기고 정리합니다(2자 미만이면 「회원XXXX」).
- 트레이닝센터는 입장권을 **한 번만** 받고(재사용 401 `ticket_used`), 만료·서명 오류·다른 용도 입장권은 거절합니다.

참고 구현(Workers / Web Crypto):

```js
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hmac(secret, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(text));
}
async function trainingTicket(env, memberId, nick) {
  const secret = env.TRAINING_TOKEN_SECRET_WORLD;
  const sub = 'w' + hex(await hmac(secret, 'training-sub:' + memberId)).slice(0, 32);
  const body = b64u(enc.encode(JSON.stringify({ sub, nick: nick || '', role: 'member', aud: 'training', exp: Date.now() + 10 * 60 * 1000 })));
  return body + '.' + b64u(await hmac(secret, body));
}
```

### 1-3. 허브·화면 연결

- 허브 `APPS` 의 트레이닝센터(`train`) 칸 주소를 `/api/member/training-ticket` 으로 바꿔 주세요(지금은 `training.ilovebrain.kr` 로 바로 감 → 손님으로 들어감).
- 트레이닝센터 「내 기록」 화면의 **「원브레인월드로 로그인」 버튼**은 아래 주소로 보냅니다. 같은 주소를 쓰면 됩니다.
  `https://cn.haa.kr/api/member/training-ticket?ret=https://training.ilovebrain.kr/%23me`

### 1-4. 트레이닝센터 쪽이 할 일(참고 · 원브레인월드 작업 아님)

- `sub` 앞 글자 `w` 허용, `external_id = 'world:' + sub`, `provider = 'world'` 로 저장(지금은 `n`/뉴로메트릭만 받음).
- 원브레인월드 비밀 키(`TRAINING_TOKEN_SECRET_WORLD`)로 서명 확인.
- 「내 기록」에 로그인 버튼·회원 표시 추가. 손님 기록을 회원으로 옮길지는 대표님 결정(아래 6번)에 따름.

---

## 2. 크레딧 API — 원브레인월드가 만들 것 (서버끼리만)

트레이닝센터 서버(Worker)만 부릅니다. **브라우저에서는 부르지 않습니다.**

### 2-1. 공통

- 주소 예: `https://cn.haa.kr/api/pay/partner/...` (경로는 원브레인월드가 정해 주세요)
- 인증: 헤더 `Authorization: Bearer <TRAINING_CREDIT_KEY>` (입장권 키와 **다른 값**)
  - 더 안전하게 하려면 `X-Timestamp` + 본문 HMAC 서명(`X-Signature`)도 좋습니다. 원브레인월드가 정해 주면 트레이닝센터가 맞춥니다.
- 회원 지정: 입장권의 `sub` 값(`w...`)으로 합니다. 원브레인월드가 `sub` → 회원번호를 다시 계산해서 찾습니다.
- 응답은 JSON, 금액은 정수(크레딧 단위).

### 2-2. 필요한 4가지

| 기능 | 요청 | 응답 |
|---|---|---|
| 잔액 | `GET /balance?sub=w…` | `{ ok, balance }` |
| 지급(적립) | `POST /grant` `{ sub, amount, ref, reason, memo }` | `{ ok, granted, balance, duplicate }` |
| 차감 | `POST /spend` `{ sub, amount, ref, reason, memo }` | `{ ok, balance }` / 잔액 부족 `409 insufficient` |
| 내역 | `GET /history?sub=w…&limit=30` | `{ ok, items:[{ amount, reason, memo, at }] }` |

### 2-3. 꼭 지켜 주세요

1. **같은 `ref` 는 한 번만 처리** — 같은 `ref` 가 다시 오면 이미 처리된 결과를 돌려주고 `duplicate:true`(돈이 두 번 들어가지 않게). 트레이닝센터는 이미 `ref` 를 고유하게 만들어 씁니다(예: `mission:<회원>:<날짜>:<미션>`, `weekly:<회원>:<주>`).
2. **하루 지급 한도**를 원브레인월드 쪽에서도 막아 주세요(트레이닝센터에도 한도가 있지만 이중 안전장치). 한도를 넘으면 `granted` 를 줄여서 돌려주면 됩니다.
3. 내역에 **어디서 받은 크레딧인지** 보이게 해 주세요. 예: 「트레이닝센터 · 데일리 미션」, 「트레이닝센터 · 주간 순위 3위」.
4. **시험 모드** — 실제 크레딧이 움직이기 전에 시험할 수 있게 테스트 계정 또는 `test:true` 플래그(실제 잔액에 반영 안 함)를 마련해 주세요.
5. 요청 횟수 제한(예: 회원당 분당 30회)과 실패 로그(키 값·개인정보 제외).

### 2-4. 트레이닝센터에서 크레딧이 생기는 곳(지금 시험용으로 작동 중)

| 이유(`reason`) | 지금 시험용 값 |
|---|---|
| `mission` 데일리 미션 | 미션별 지정값 |
| `level_up` 레벨 업 | 설정값 |
| `best_record` 하루 첫 최고 기록 | 설정값(하루 1번) |
| `weekly_rank` 주간 순위 보상 | 순위별 설정값 |

실제 몇 크레딧을 줄지는 **대표님이 정하신 뒤** 트레이닝센터 설정만 바꾸면 됩니다(아래 6번).

---

## 3. 회원 탈퇴 알림 — 원브레인월드가 만들 것

- 원브레인월드에서 회원이 탈퇴(또는 관리자 삭제)하면 트레이닝센터로 알려 주세요.
  ```
  POST https://training.ilovebrain.kr/api/partner/world/withdraw
  Authorization: Bearer <TRAINING_CREDIT_KEY>
  { "sub": "w…", "at": <밀리초> }
  → 200 { ok:true }   (이미 없으면 200 { ok:true, missing:true })
  ```
- 트레이닝센터는 그 회원의 기록·순위·로그인 토큰을 지웁니다. **이 주소는 트레이닝센터가 만듭니다.** 원브레인월드는 탈퇴 처리 마지막에 한 번 부르고, 실패하면 나중에 다시 보내면 됩니다(여러 번 와도 안전).

---

## 4. 비밀 키 (두 프로젝트에 같은 값으로 등록)

| 이름 | 쓰임 | 등록 위치 |
|---|---|---|
| `TRAINING_TOKEN_SECRET_WORLD` | 입장권 서명 | 원브레인월드 Worker + 트레이닝센터 Pages(production) |
| `TRAINING_CREDIT_KEY` | 크레딧 API·탈퇴 알림 인증 | 원브레인월드 Worker + 트레이닝센터 Pages(production) |

- 뉴로메트릭용 `TRAINING_TOKEN_SECRET` 과 **다른 값**이어야 합니다.
- 값은 `wrangler secret put` 으로만 넣고, 문서·코드·채팅에 적지 않습니다.

---

## 5. 개인정보 처리방침 확인

- 트레이닝센터로 넘어가는 정보: `sub`(회원을 구분하는 바꾼 값), 닉네임.
- 트레이닝센터에 저장되는 정보: 게임 기록(점수, 단계, 시간), 순위, 크레딧 지급 기록.
- 처리방침에 「제휴 서비스(트레이닝센터)에 닉네임과 회원 구분값을 제공」 문구가 필요한지 확인해 주세요.

---

## 6. 대표님이 정하실 것

1. **크레딧 정책** — 무엇에 몇 크레딧, 하루 최대 몇 크레딧, 게임에서 크레딧을 쓰게 할지(예: 도움 아이템 구매).
2. **같은 분의 두 계정** — 뉴로메트릭 회원과 원브레인월드 회원이 같은 분일 때 기록을 합칠지 따로 둘지. (지금 설계는 **따로**: `n…` 과 `w…` 는 다른 계정)
3. **손님 기록** — 로그인 전에 쌓은 기록을 회원 계정으로 옮길지. (뉴로메트릭 연결은 지금 **옮김**)

---

## 7. 시험 순서 (원브레인월드 작업이 끝난 뒤 함께)

1. 로그인 안 된 상태에서 허브 → 트레이닝센터 → 로그인 화면 → 로그인 후 트레이닝센터로 돌아오는지
2. 트레이닝센터 「내 기록」에 원브레인월드 닉네임이 보이는지, 게임 한 판 후 순위에 그 닉네임이 뜨는지
3. 같은 입장권 주소를 다시 열면 거절되는지, 10분 지난 입장권이 거절되는지, `ret` 에 다른 도메인을 넣으면 기본 주소로 가는지
4. 시험 모드로 지급 → 잔액·내역 확인 → 같은 `ref` 재전송 시 두 번 들어가지 않는지 → 차감·잔액 부족 응답
5. 시험 계정 탈퇴 → 트레이닝센터 순위·기록에서 사라지는지
6. 실제 휴대폰(아이폰·갤럭시, 카카오톡에서 열었을 때 포함)에서 1~2번 다시 확인

---

## 8. 원브레인월드에 보낼 짧은 요청문 (그대로 붙여 넣기용)

> 트레이닝센터(training.ilovebrain.kr) 회원·크레딧 연동을 위해 아래를 요청드립니다. 자세한 형식은 첨부한 `world-training-request.md` 를 따라 주세요. 운영 배포는 대표님 승인 후 진행해 주세요.
> 1. `GET /api/member/training-ticket?ret=…` — 로그인 회원에게 10분짜리 입장권(`aud:"training"`, `sub:"w"+HMAC 32자`, `nick`)을 만들어 `ret#t=입장권` 으로 보내기. 로그인 안 됐으면 허브 로그인 후 다시 이 주소로. `ret` 은 training.ilovebrain.kr, brain-touch-games.pages.dev 만 허용.
> 2. 허브의 트레이닝센터 칸 주소를 위 1번 주소로 변경.
> 3. 서버끼리만 쓰는 크레딧 API 4개(잔액·지급·차감·내역). 같은 `ref` 는 한 번만 처리, 하루 지급 한도, 내역에 「트레이닝센터 · 이유」 표시, 시험 모드.
> 4. 회원 탈퇴 시 `POST training.ilovebrain.kr/api/partner/world/withdraw` 로 알림.
> 5. 비밀 키 2개(`TRAINING_TOKEN_SECRET_WORLD`, `TRAINING_CREDIT_KEY`)를 두 프로젝트에 같은 값으로 등록(뉴로메트릭 키와 다른 값).
> 6. 개인정보 처리방침에 닉네임·회원 구분값 제공 문구 필요 여부 확인.
