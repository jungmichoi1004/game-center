# [회신 + 요청] 트레이닝센터 → 원브레인월드 — 허브 안 열기 적용 완료 · 회원·크레딧 연동 요청 (통합본)

받는 곳: 원브레인월드 (허브 `https://world.ilovebrain.kr`)
보내는 곳: 트레이닝센터 (`https://training.ilovebrain.kr`, Cloudflare Pages `brain-touch-games`)
날짜: 2026-12-12

> 이 문서 하나로 ① 보내 주신 「허브 안에서 앱 열기 — 허용 주소 한 줄 추가」 요청에 대한 **적용 완료 회신**과 ② 트레이닝센터가 원브레인월드에 드리는 **회원·크레딧 연동 요청**을 함께 전달합니다. 이전 요청서는 보내지 않았으므로 이 문서만 보시면 됩니다.
> 원브레인월드 운영 배포는 그쪽 규칙대로 대표님 「승인합니다」 후 진행해 주세요. 비밀 키 값은 이 문서·코드·채팅 어디에도 적지 않습니다.

---

## 1부. 회신 — 허브 안에서 열기 (적용 완료)

### 1-1. 허용 주소 추가 — 적용 완료

트레이닝센터 응답 헤더 `Content-Security-Policy` 의 `frame-ancestors` 끝에 `https://world.ilovebrain.kr` 을 추가했습니다. 기존 주소는 그대로입니다.

```
지금: frame-ancestors 'self' https://neuro.ilovebrain.kr https://ilovebrain.kr https://www.ilovebrain.kr https://neurometric-member.pages.dev https://*.neurometric-member.pages.dev https://world.ilovebrain.kr
```

확인 방법(보내 주신 방법 그대로):
```
curl -sI https://training.ilovebrain.kr/ | grep -i frame-ancestors
```
※ 트레이닝센터 작업 환경에서는 `training.ilovebrain.kr` 이 403으로 막혀 있어 같은 서버인 `brain-touch-games.pages.dev` 로 확인했습니다. 원브레인월드 쪽에서 위 명령으로 한 번 더 확인 부탁드립니다.

### 1-2. 확인 요청에 대한 답

| 항목 | 답 |
|---|---|
| 카메라·마이크 | 트레이닝센터는 쓰지 않습니다. `Permissions-Policy: camera=(), microphone=()` 는 **그대로 둡니다**. 허브 iframe에 카메라·마이크를 열어 주지 않으셔도 됩니다. |
| 다른 창 안에서 막는 동작 | **없습니다.** `window.top !== window` 일 때 막거나 로그아웃하는 코드는 없습니다. (카카오톡 외부 브라우저 전환은 iframe 안에서는 하지 않도록 되어 있습니다.) |
| 로그인 | 트레이닝센터는 쿠키가 아니라 **자체 기기 토큰**을 씁니다. 허브와 같은 ilovebrain.kr 이라 iframe 안에서도 저장이 유지됩니다. 다만 원브레인월드 회원으로 인식하려면 2부의 **입장권**이 필요합니다(입장권 전에는 손님 계정으로 열립니다). |

### 1-3. 선택 항목(홈으로 돌아가기 신호) — 적용 완료

- 허브 안에서 열리면 트레이닝센터 상단에 노란 **「허브로」** 버튼이 나타납니다.
- 누르면 `window.parent.postMessage({ type: 'obw:home' }, 'https://world.ilovebrain.kr')` 를 보냅니다(허브 주소에만 보냄, `'*'` 사용 안 함).
- 뉴로메트릭 앱 안에서 열릴 때는 지금처럼 「앱으로」 버튼 + `training-close` 신호 그대로입니다.

### 1-4. 그 밖에 함께 바뀐 것(참고)

- 트레이닝센터 메인 화면을 새 디자인(게임 앱스토어형)으로 바꾸고, 이름을 「원브레인센터」 → **「트레이닝센터」** 로 바꿨습니다. 게임 안 나가기 창·결과 화면의 버튼도 「트레이닝센터 메인으로」 입니다.
- 허브의 앱 이름·아이콘 설명을 「트레이닝센터」로 맞춰 주시면 좋겠습니다.

---

## 2부. 요청 — 원브레인월드 회원으로 순위·기록 저장, 크레딧 적용

### 2-0. 한눈에 보기

| # | 할 일 | 누가 |
|---|---|---|
| ① | 입장권 발급(로그인 연결) | **원브레인월드** |
| ② | 허브의 트레이닝센터 칸을 입장권 주소로 열기 | **원브레인월드** |
| ③ | 순위·내 기록 저장 | 트레이닝센터 (이미 있음, 회원 이름으로 저장) |
| ④ | 크레딧 API 4개(잔액·지급·차감·내역) — 서버끼리만 | **원브레인월드** |
| ⑤ | 회원 탈퇴 알림 | **원브레인월드** (받는 주소는 트레이닝센터가 만듦) |
| ⑥ | 비밀 키 2개 등록 | 함께 |
| ⑦ | 개인정보 처리방침 문구 확인 | **원브레인월드** |

트레이닝센터로 넘기는 정보는 **`sub`(회원을 구분하는 바꾼 값)와 `nick`(닉네임)만**입니다. 이름·이메일·전화번호·아이디·회원 번호 원본은 보내지 않습니다.

### 2-1. ① 입장권 발급 주소 (신규)

뉴로메트릭 앱과 **같은 형식**입니다(트레이닝센터가 이미 받고 있는 방식). 원브레인월드 회원은 `sub` 앞 글자를 `w` 로 구분합니다.

```
GET https://world.ilovebrain.kr/api/member/training-ticket?ret=<돌아갈 주소>
  - 로그인 안 됨 → 허브 로그인 화면 → 로그인 후 다시 이 주소로
  - 로그인 됨    → 302 <ret 또는 기본 주소>#t=<입장권>
```
(경로는 원브레인월드가 정하셔도 됩니다. 정해지면 알려 주세요.)

- 기본 주소: `https://training.ilovebrain.kr/`
- `ret` 은 아래로 시작할 때만 허용, 그 밖은 기본 주소로(열린 리다이렉트 방지)
  - `https://training.ilovebrain.kr/`
  - `https://brain-touch-games.pages.dev/`
- 임시 비밀번호 상태 회원은 비밀번호 변경을 먼저 거치게 해 주세요.
- 응답 헤더: `cache-control: no-store`, `referrer-policy: no-referrer`
- 입장권은 주소의 **`#` 뒤에만** 싣습니다(서버 로그·Referer로 새지 않음).

입장권 형식:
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
- `aud` 는 반드시 `"training"`, `sub` 는 `w` + 소문자 16진수 32자.
- **같은 회원은 항상 같은 `sub`** 여야 기록이 이어집니다 → 키를 바꾸면 기록이 새 계정으로 갈라지니 바꾸지 마세요.
- 닉네임은 그대로 보내면 됩니다(트레이닝센터가 2~12자, 한글·영문·숫자·공백·`_ . -` 로 정리, 2자 미만이면 「회원XXXX」).
- 트레이닝센터는 입장권을 **한 번만** 받고, 재사용·만료·서명 오류·다른 용도 입장권은 거절합니다.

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

### 2-2. ② 허브에서 여는 방법

- 허브의 트레이닝센터 칸 iframe 주소를 **`https://world.ilovebrain.kr/api/member/training-ticket`** 로 바꿔 주세요. 로그인한 회원이면 바로 트레이닝센터가 회원으로 열립니다.
- 로그인 안 한 상태에서 누르면 **허브의 로그인 화면을 먼저** 보여 준 뒤 iframe을 열어 주세요(로그인 화면을 iframe 안에서 띄우지 않는 편이 안전합니다).
- 트레이닝센터 안의 「허브로」 버튼은 1-3의 `obw:home` 을 보냅니다.

### 2-3. ④ 크레딧 API (서버끼리만)

트레이닝센터 서버만 부릅니다. **브라우저에서는 부르지 않습니다.**

- 인증: `Authorization: Bearer <TRAINING_CREDIT_KEY>` (입장권 키와 **다른 값**). 본문 HMAC 서명 방식을 원하시면 정해 주세요, 맞추겠습니다.
- 회원 지정: 입장권의 `sub`(`w…`). 원브레인월드가 `sub` → 회원번호를 다시 계산해 찾습니다.

| 기능 | 요청 | 응답 |
|---|---|---|
| 잔액 | `GET /balance?sub=w…` | `{ ok, balance }` |
| 지급 | `POST /grant` `{ sub, amount, ref, reason, memo }` | `{ ok, granted, balance, duplicate }` |
| 차감 | `POST /spend` `{ sub, amount, ref, reason, memo }` | `{ ok, balance }` / 잔액 부족 `409 insufficient` |
| 내역 | `GET /history?sub=w…&limit=30` | `{ ok, items:[{ amount, reason, memo, at }] }` |

꼭 지켜 주세요:
1. **같은 `ref` 는 한 번만** 처리(다시 오면 이전 결과 + `duplicate:true`). 트레이닝센터는 `mission:<회원>:<날짜>:<미션>`, `weekly:<회원>:<주>` 같은 고유 `ref` 를 씁니다.
2. **하루 지급 한도**를 원브레인월드에서도 막기(넘으면 `granted` 를 줄여서 응답).
3. 내역에 「트레이닝센터 · 데일리 미션」처럼 **어디서 받았는지** 표시.
4. **시험 모드**(테스트 계정 또는 `test:true` — 실제 잔액에 반영 안 함).
5. 요청 횟수 제한, 실패 로그(키·개인정보 제외).

트레이닝센터에서 크레딧이 생기는 곳(지금은 시험용으로만 작동): 데일리 미션(`mission`), 레벨 업(`level_up`), 하루 첫 최고 기록(`best_record`), 주간 순위 보상(`weekly_rank`). 실제 지급량은 대표님이 정하신 뒤 트레이닝센터 설정만 바꾸면 됩니다.

### 2-4. ⑤ 회원 탈퇴 알림

```
POST https://training.ilovebrain.kr/api/partner/world/withdraw
Authorization: Bearer <TRAINING_CREDIT_KEY>
{ "sub": "w…", "at": <밀리초> }
→ 200 { ok:true }   (이미 없으면 200 { ok:true, missing:true })
```
- 받는 주소는 **트레이닝센터가 만듭니다.** 원브레인월드는 탈퇴(또는 관리자 삭제) 처리 마지막에 한 번 부르고, 실패하면 다시 보내면 됩니다(여러 번 와도 안전).

### 2-5. ⑥ 비밀 키 (두 프로젝트에 같은 값)

| 이름 | 쓰임 |
|---|---|
| `TRAINING_TOKEN_SECRET_WORLD` | 입장권 서명 |
| `TRAINING_CREDIT_KEY` | 크레딧 API · 탈퇴 알림 인증 |

- 뉴로메트릭용 `TRAINING_TOKEN_SECRET` 과 **다른 값**. `wrangler secret put` 으로만 넣고, 문서·코드·채팅에 적지 않습니다.
- 값 전달 방법(직접 등록 / 대표님이 양쪽에 등록)은 대표님과 정해 주세요.

### 2-6. ⑦ 개인정보 처리방침

- 넘어가는 정보: `sub`, 닉네임. 트레이닝센터에 저장: 게임 기록(점수·단계·시간), 순위, 크레딧 지급 기록.
- 「제휴 서비스(트레이닝센터)에 닉네임과 회원 구분값 제공」 문구가 필요한지 확인해 주세요.

### 2-7. 트레이닝센터 쪽이 이어서 할 일(참고)

- `w` 입장권 받기(`provider='world'`), 탈퇴 알림 받는 주소, 「내 기록」 회원 표시·로그인 안내, 실제 크레딧 연결.
- 원브레인월드 쪽 경로·키가 정해지는 대로 진행합니다.

---

## 3부. 대표님이 정하실 것

1. **크레딧 정책** — 무엇에 몇 크레딧, 하루 최대, 게임 안에서 크레딧을 쓰게 할지.
2. **같은 분의 두 계정** — 뉴로메트릭 회원(`n…`)과 원브레인월드 회원(`w…`)이 같은 분일 때 기록을 합칠지(지금 설계는 **따로**).
3. **손님 기록** — 로그인 전 기록을 회원 계정으로 옮길지(뉴로메트릭 연결은 지금 **옮김**).

---

## 4부. 함께 시험할 순서 (원브레인월드 작업 후)

1. 허브 → 트레이닝센터 칸 → 허브 안에서 화면 가득 열리는지, 「허브로」 누르면 허브 홈으로 가는지
2. 로그인 안 한 상태 → 허브 로그인 → 트레이닝센터가 회원 닉네임으로 열리는지
3. 게임 한 판 → 순위·내 기록에 그 닉네임이 뜨는지
4. 같은 입장권 재사용 거절, 10분 지난 입장권 거절, `ret` 에 다른 주소 → 기본 주소
5. 시험 모드 지급 → 잔액·내역 → 같은 `ref` 재전송 시 중복 없음 → 차감·잔액 부족
6. 시험 계정 탈퇴 → 트레이닝센터 순위·기록에서 사라지는지
7. 실제 휴대폰(아이폰·갤럭시, 카카오톡에서 허브를 열었을 때 포함)에서 1~3번 다시 확인

---

## 5부. 그대로 붙여 넣기용 짧은 회신

> 트레이닝센터입니다. 요청하신 허브 안 열기, **적용 완료**했습니다.
> - `frame-ancestors` 끝에 `https://world.ilovebrain.kr` 추가(기존 주소 유지). `curl -sI https://training.ilovebrain.kr/ | grep -i frame-ancestors` 로 확인 부탁드립니다.
> - 카메라·마이크는 쓰지 않아 `Permissions-Policy` 는 그대로 둡니다. iframe 안에서 막는 동작은 없습니다.
> - 허브 안에서 열리면 「허브로」 버튼이 나타나고, 누르면 `{ type: 'obw:home' }` 를 world.ilovebrain.kr 로만 보냅니다.
>
> 이어서 원브레인월드 회원으로 순위·기록·크레딧을 쓰기 위해 아래를 요청드립니다(자세한 형식은 첨부 문서 2부).
> 1. 입장권 발급 주소 `GET /api/member/training-ticket?ret=…` (10분, `aud:"training"`, `sub:"w"+HMAC 32자`, `nick`, `ret` 은 training.ilovebrain.kr·brain-touch-games.pages.dev 만 허용)
> 2. 허브의 트레이닝센터 칸 iframe 주소를 위 1번 주소로(로그인 전이면 허브 로그인 먼저)
> 3. 서버끼리만 쓰는 크레딧 API 4개(잔액·지급·차감·내역) — 같은 `ref` 한 번만, 하루 한도, 내역에 「트레이닝센터 · 이유」, 시험 모드
> 4. 회원 탈퇴 시 `POST https://training.ilovebrain.kr/api/partner/world/withdraw` 로 알림
> 5. 비밀 키 2개(`TRAINING_TOKEN_SECRET_WORLD`, `TRAINING_CREDIT_KEY`) 두 프로젝트에 같은 값으로 등록(뉴로메트릭 키와 다른 값)
> 6. 개인정보 처리방침에 닉네임·회원 구분값 제공 문구 필요 여부 확인
