# 뉴로메트릭 개발자 지시문 — 더보기 「트레이닝센터」 연결 (BRAIN TOUCH 트레이닝센터)

작성일 2026-12-12 · 대상 저장소 `neurometric-member` · 상대 시스템 트레이닝센터(`training.ilovebrain.kr`, Cloudflare Pages 프로젝트 `brain-touch-games`)

> 이 문서는 **뉴로메트릭 쪽 개발자**가 할 일만 적었습니다. 트레이닝센터 쪽 작업은 **이미 끝나 운영에 배포**되어 있습니다(「6. 트레이닝센터 쪽 — 이미 완료」).
> 방식은 하이텔·터치와 **같은 입장권 방식**입니다. `hitel-ticket.js` / `touch-ticket.js` 를 그대로 본떠 만들면 됩니다.

---

## 0. 한눈에 보기

| 항목 | 내용 |
|---|---|
| 입구 | 더보기 → 「외부 연결」 → **트레이닝센터 카드**(`#more-training`, 이미 있음). 지금은 「곧 문을 엽니다」 토스트만 뜸 → **입장권 받아 열기**로 바꾼다 |
| 화면 | 하이텔처럼 **앱 안 전체 화면 iframe** (하이텔 하위 화면 재사용) |
| 회원 정보 | 로그인 회원의 **마이페이지 대화명**을 닉네임으로 사용 → 트레이닝센터 랭킹·기록에 그 이름으로 표시. 트레이닝센터에서는 닉네임을 바꿀 수 없음(앱 대화명을 따라감) |
| 넘기는 정보 | `sub`(회원 ID를 HMAC으로 바꾼 값) + `nick`(대화명) **만**. 이름·이메일·전화번호·회원 ID 원본은 절대 보내지 않는다 |
| 뉴로메트릭이 만드는 것 | ① 입장권 발급 API ② 카드 → iframe 열기/닫기 ③ 메시지 처리 ④ 시험 |
| 뉴로메트릭이 만들지 **않는** 것 | 게임·랭킹·기록·회원 연결 처리(전부 트레이닝센터에 이미 있음) |

---

## 1. 입장권 발급 API (신규) — `functions/api/training-ticket.js`

`hitel-ticket.js` / `touch-ticket.js` 와 **같은 방식**.

```
POST /api/training-ticket        body 없음
→ 200 { ok:true, url, expiresAt }
   url = TRAINING_BASE_URL + "/#t=<입장권>&app=1"
```

- 로그인 + 승인 회원만(`authenticate`, `memberOnly`). 아니면 401/403.
- 환경변수 `TRAINING_TOKEN_SECRET`, `TRAINING_BASE_URL` 이 없으면 `503 not_configured`. **비밀키는 하이텔·터치와 따로**(재사용 금지).
- 입장권 형식(하이텔 `signHitelToken` 과 동일): `base64url(JSON 바이트)` + `.` + `base64url(HMAC-SHA256(TRAINING_TOKEN_SECRET, <앞부분 문자열>))`
- 내용(JSON):
  ```json
  { "sub":  "n<HMAC-SHA256(TRAINING_TOKEN_SECRET, 'training-sub:' + 회원ID) 앞 16바이트를 16진수 32자로>",
    "nick": "<마이페이지 대화명>",
    "role": "member",
    "aud":  "training",
    "exp":  <지금 + 10분, 밀리초> }
  ```
  - `aud:"training"` 필수(하이텔·터치 입장권을 여기에 쓰지 못하게 하는 장치).
  - `sub` 는 반드시 `n` + 16진수(소문자) 32자. 같은 회원은 항상 같은 값이어야 기록이 이어진다 → **비밀키를 바꾸면 회원 기록이 새 계정으로 갈라진다**(바꾸지 말 것).
  - 만료는 **10분** 권장(트레이닝센터는 입장권을 열자마자 1회만 쓰고 지움. 최대 24시간까지 받아 주지만 짧을수록 안전).
- **대화명(`nick`)**: 터치와 똑같이 `hitelMember()` → `hitelAs(m, '/api/me/nick')` 로 읽는다. 실패해도 입장권은 발급하고 `nick:""` 로 보낸다(트레이닝센터가 「회원XXXX」로 대체).
  - 트레이닝센터는 2~12자, 한글·영문·숫자·공백·`_ . -` 만 쓴다. 그 밖의 글자(이모지 등)는 빼고, 12자를 넘으면 자르고, 2자 미만이면 「회원XXXX」로 바꾼다. 앱에서 따로 자를 필요는 없다.
- 입장권은 **주소의 `#` 뒤에만** 싣는다(서버 로그·Referer로 나가지 않음).

참고 구현(Pages Functions, Web Crypto — `_hitel.js` 에 같은 도우미가 있으면 그것을 쓴다):

```js
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(text));
}
async function signTrainingTicket(env, memberId, nick) {
  const subBytes = new Uint8Array(await hmac(env.TRAINING_TOKEN_SECRET, 'training-sub:' + memberId)).slice(0, 16);
  const sub = 'n' + [...subBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const exp = Date.now() + 10 * 60 * 1000;
  const p = b64u(enc.encode(JSON.stringify({ sub, nick: nick || '', role: 'member', aud: 'training', exp })));
  const s = b64u(await hmac(env.TRAINING_TOKEN_SECRET, p));
  return { ticket: p + '.' + s, exp };
}
```

---

## 2. 앱(`app.html`) 쪽 — 트레이닝센터 열기

### 2-1. 카드
- `#more-training` 의 `openTrainingCenter()` 를 「토스트」에서 **입장권 → iframe 열기**로 바꾼다.
- 부제 「두뇌 트레이닝 · 곧 오픈」 → **「두뇌 트레이닝 게임」** 등으로 변경(문구는 소유자 확인).
- 비로그인/미승인 회원이 누르면 하이텔과 같은 안내(로그인 / 승인 대기).

### 2-2. iframe
하이텔의 `#sub-hitel` 하위 화면을 **재사용**(주소만 바꿔 끼움). 로딩 12초 제한, 실패 시 「다시 시도」 — `_hitelShow` 와 동일.
```js
f.setAttribute('allow', 'autoplay; fullscreen; screen-wake-lock');
f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
```
- 카메라·마이크는 쓰지 않는다(게임 효과음 = Web Audio, 진동 = 지원 기기만).
- 닫을 때는 하이텔처럼 iframe 을 `about:blank` 로 비운다(효과음 즉시 멈춤).

### 2-3. 메시지 규약
모두 `e.source === iframe.contentWindow` **그리고** `e.origin === new URL(TRAINING_BASE_URL).origin` 일 때만 처리(하이텔과 같은 검사).

| 방향 | `type` | 앱이 할 일 |
|---|---|---|
| 트레이닝센터 → 앱 | `training-ready` | 로딩 화면 걷기 (입장권 처리가 끝나면 보냄 — 실패해도 보냄) |
| 〃 | `training-close` | 트레이닝센터 닫기 (트레이닝센터 메인 오른쪽 위 **「앱으로」** 버튼) |

- 기기 **뒤로가기**는 앱이 처리한다: 트레이닝센터 iframe 을 닫고 더보기로 돌아간다(트레이닝센터 쪽 뒤로가기 메시지는 없음). 게임 도중 닫으면 그 판은 기록되지 않는다(정상).
- 앱 → 트레이닝센터로 보내는 메시지는 없다.

### 2-4. 카카오톡
- 트레이닝센터는 **iframe 안에서는 카카오톡 탈출을 하지 않는다**(이미 처리됨). 앱 자체가 카카오톡 인앱에서 열린 경우의 처리는 앱 규칙(하이텔 `kakao-escape.js`)을 따른다.
- 트레이닝센터 주소를 직접 카톡으로 열면(앱 밖) 기본 브라우저로 넘어가고, **게스트**로 플레이된다. 회원 닉네임으로 랭킹에 참여하려면 앱 → 더보기 → 트레이닝센터로 들어와야 한다.

---

## 3. 환경변수 / 비밀키 (값은 문서·채팅·커밋에 쓰지 말 것)

| 위치 | 이름 | 상태 |
|---|---|---|
| 뉴로메트릭 Pages `neurometric-member` (production) | `TRAINING_TOKEN_SECRET` | **이미 등록됨(2026-12-12, 64자).** 트레이닝센터와 같은 값. 새 배포부터 적용된다 |
| 〃 | `TRAINING_BASE_URL` | 직접 등록: `https://training.ilovebrain.kr` (일반 변수로 충분) |
| 트레이닝센터 Pages `brain-touch-games` (production) | `TRAINING_TOKEN_SECRET` | **이미 등록·배포됨.** 위와 같은 값 |

- 값이 다르면 모든 입장이 `401 invalid_ticket` 으로 거부되고, 사용자는 **게스트로** 들어가게 된다(오류 화면은 안 뜸).
- 미리보기(preview) 배포에서 시험하려면 preview 환경에도 같은 두 값을 넣는다. 값을 모르면 **양쪽을 새 값으로 함께 교체**(`wrangler pages secret put TRAINING_TOKEN_SECRET --project-name neurometric-member` / `--project-name brain-touch-games`, 이후 두 프로젝트 모두 재배포). 단, 운영 값을 바꾸면 기존 회원 기록이 새 계정으로 갈라지므로 **운영 값은 바꾸지 말 것**.
- **Cloudflare 확인 화면 주의**: `ilovebrain.kr` 영역에 Cloudflare 확인(Managed Challenge)이 켜져 있다. 앱 iframe 안에서 「Just a moment…」가 뜨면 입장이 막힐 수 있다. 실기기 확인(§5-6)에서 뜨면 ① 소유자가 `training.ilovebrain.kr` 을 확인 규칙에서 제외하거나 ② 임시로 `TRAINING_BASE_URL=https://brain-touch-games.pages.dev` 로 바꾼다(같은 사이트·같은 기록, iframe 허용도 되어 있음).

---

## 4. 시험 (뉴로메트릭 저장소)

`tools/touch-link/` 옆에 `tools/training-link/training-ticket.test.mjs` 를 만들어:
1. 비로그인 401 ② 미승인 403 ③ 환경변수 없음 503
2. 정상 발급: 서명 검증, `aud === 'training'`, `exp` ≈ 지금+10분, `url` 이 `TRAINING_BASE_URL + '/#t='` 로 시작하고 `&app=1` 로 끝남
3. `sub` 가 `^n[0-9a-f]{32}$` 이고 같은 회원은 두 번 발급해도 같은 값, 다른 회원은 다른 값
4. 입장권 안에 회원 ID 원본·이름·이메일·전화번호가 **없음**
5. 대화명 조회 실패 시 `nick:""` 로 발급
6. 앱 쪽: `openTrainingCenter()` 마크업에 고정 주소(`http`)가 없고, 메시지 처리기가 `e.origin`·`e.source` 를 검사함

**연동 확인(배포 후, 실제 서버 대상)** — 발급받은 `url` 의 `#t=` 뒤 입장권으로:
```
curl -s -X POST https://training.ilovebrain.kr/api/auth/neuro -H 'content-type: application/json' -d '{"ticket":"<입장권>"}'
→ 200 { token, user:{ nickname:"<대화명>", provider:"neuro" } }   (같은 입장권을 두 번 보내면 401 ticket_used — 정상)
```

---

## 5. 실기기 확인 체크리스트 (사람이 폰으로)
1. 아이폰 Safari / 아이폰 홈화면 앱 / 안드로이드 Chrome: 더보기 → 트레이닝센터 → 메인이 뜨고 로딩 화면이 걷히는지
2. 트레이닝센터 메인 → 내 정보: **닉네임이 마이페이지 대화명과 같은지**, 「뉴로메트릭 회원으로 연결되어 있어요」 문구
3. 기억의 마을 한 판 → 랭킹에 대화명으로 나오는지
4. 마이페이지에서 대화명을 바꾼 뒤 다시 트레이닝센터에 들어가면 바뀐 이름으로 나오는지
5. 「앱으로」 버튼과 기기 뒤로가기가 모두 더보기로 돌아오는지, 닫은 뒤 효과음이 남지 않는지
6. iframe 안에서 Cloudflare 「Just a moment…」 화면 없이 바로 뜨는지(처음 접속·재접속)
7. 주소창/iframe 주소에 `#t=` 가 남지 않는지(트레이닝센터가 읽은 뒤 지움)
8. 다른 폰에서 같은 회원으로 들어가면 같은 기록·같은 랭킹이 보이는지

---

## 6. 트레이닝센터 쪽 — 이미 완료 (참고, 뉴로메트릭이 하지 않음)

| 항목 | 내용 |
|---|---|
| 입장 처리 | `POST /api/auth/neuro { ticket }` — 서명·`aud`·만료 검증, **입장권 1회용**, 이 사이트 전용 기기 토큰 발급 |
| 기존 기록 | 이 기기에서 게스트로 하던 기록은 **첫 회원 입장 때 그대로 회원 계정으로 옮겨짐**. 다른 기기에서는 회원 계정을 그대로 사용 |
| 닉네임 | 입장할 때마다 앱 대화명으로 갱신. 트레이닝센터에서는 변경 불가(`403 nickname_managed`), 아바타는 변경 가능 |
| 저장 | 회원 = `users.external_id = 'neuro:<sub>'` (회원 ID 원본은 저장하지 않음). 회원당 기기 토큰 최대 10개 |
| 화면 | 메인·블록플로우·STROOP·기억의 마을 모두 `#t=` 를 읽고 즉시 지움. iframe 안이면 카카오톡 탈출을 하지 않고, 메인에 「앱으로」 버튼 표시 |
| iframe 허용 | `Content-Security-Policy: frame-ancestors 'self' https://neuro.ilovebrain.kr https://ilovebrain.kr https://www.ilovebrain.kr https://neurometric-member.pages.dev https://*.neurometric-member.pages.dev` |
| 메시지 | `training-ready` / `training-close` 를 **부모 주소가 위 목록일 때만** 그 주소로 보냄(`'*'` 사용 안 함) |
| 시험 | 입장권 검증 단위시험 + 서버 연동 시험 6건, 브라우저(직접 열기 / 다른 주소의 iframe 안) 12건 통과 |

---

## 7. 시험 · 배포 규칙 (뉴로메트릭 저장소 규칙 그대로)
- `bash tools/check.sh` 전부 통과 + 새 시험(§4).
- `js/common.js` `APP_VERSION` 올리기, `scripts/check-version.js` 통과, README 갱신(트레이닝센터 연동, 환경변수 이름, 메시지 표).
- 배포는 **BYOK `wrangler` 로만.** 운영 배포는 소유자 승인 후. 비밀키·토큰은 코드/문서/로그에 쓰지 않는다.

## 8. 소유자 확인 필요
- 카드 부제 문구(예: 「두뇌 트레이닝 게임」), 아이콘(현재 덤벨 임시)
- Cloudflare 확인 화면이 iframe 에서 뜰 경우 처리(§3)
