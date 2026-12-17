# 불사의 문(GATE OF WISDOM) — 개발 지시문 (이어서 개발하기)

> **사용법:** 대표님이 「**불사의문 개발합니다**」(또는 「불사의 문 개발 이어서」)라고 하면, 개발 담당 AI는 이 문서를 처음부터 끝까지 읽고 **§2 시작 절차**대로 바로 개발을 이어간다.
> 마지막 갱신: 2026-12-17 (v28 — 3단계 인연의 가르침, 아직 배포 안 함) · 이 문서는 버전이 올라갈 때마다 **§6 현재 상태**와 **§7 다음 할 일**을 반드시 고친다.

---

## 1. 반드시 지킬 규칙 (대표님 지시 — 어기지 말 것)

1. **답변은 항상 한국어.** 쉬운 말, 표·목록으로 짧게.
2. **확인하지 않은 것은 PASS 라고 하지 않는다.** 보고할 때 **샌드박스 에뮬레이터 결과**와 **실제 휴대폰 확인(대표님 몫)**을 항상 나눠서 쓴다.
3. **배포는 BYOK만:** `setup_cloudflare_api_key` → `source ~/.bashrc` → `wrangler pages deploy`. `wrangler login` 금지.
   - Cloudflare 프로젝트 이름: **`gate-of-wisdom`** (meta_info 키 `cloudflare_project_name_gate`).
   - ⚠️ `meta_info` 의 `cloudflare_project_name` 은 **brain-touch-games** 용이다. 바꾸지 말 것.
4. **절대 건드리지 않는 것:** Cloudflare `webapp` 프로젝트, `webapp-production` DB, 뉴로메트릭·하이텔·함께성장·원브레인월드 코드.
5. **비밀값(토큰·키)은 화면·로그·파일에 출력하지 않는다.**
6. 불사의 문은 brain-touch-games 와 **완전히 별개**다(코드 `gate/` 폴더, CF 프로젝트, 앞으로 DB도 별도 `gate-of-wisdom` 계열). 로그인은 나중에 **원브레인월드 로그인을 연동**한다.
7. 그림·영상·소리는 **Genspark 생성 도구**로 만든다(GPT 이미지, Kling 영상, ElevenLabs 효과음 등 사용 가능). **품질과 소리가 가장 중요.** 대표님이 크레딧 사용을 승인했다(큰 작업 전 간단히 알리고 진행).
8. Workers **유료 플랜** 사용 중.
9. 문제(퀴즈)는 **AI 검증 후 바로 출시**, 나중에 고칠 수 있는 구조를 유지한다(§5-4).
10. brain-touch-games 관련 규칙(혹시 같이 다룰 때): D1 `brain-touch-games-db`, 공동 테스트는 계정 1·10만(8번 금지, 닉네임 변경 금지), 보상 금액 올리기 전 World 에 먼저 알림.

---

## 2. 시작 절차 (「불사의문 개발합니다」를 들으면)

### 2-1. 샌드박스에 코드가 그대로 있을 때 (`/home/user/webapp/gate` 존재)
```bash
cd /home/user/webapp && git log --oneline -5          # 마지막 버전 확인 (v7 = d5ad4e5 이후)
cd /home/user/webapp/gate && npm run build             # content-check 자동 실행 → dist/
pm2 start ecosystem.config.cjs 2>/dev/null || pm2 restart gate   # 미리보기 서버 :3100 (pm2 이름 gate)
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3100/
```
- pm2 `webapp`(:3000)은 **brain-touch-games** 이다. 끄지 말 것.

### 2-2. 새 샌드박스일 때 (코드가 없음)
1. GitHub 저장소 **https://github.com/jungmichoi1004/game-center** (브랜치 `master`, 불사의 문은 `gate/` 폴더)를 `/home/user/webapp` 으로 받는다. `setup_github_environment` 먼저 호출.
   - GitHub 가 아직 연결 안 됐으면 SB-Git(프로젝트 기본 저장소)에서 받는다.
2. 의존성: `cd /home/user/webapp && npm install` (상위 폴더에 esbuild·typescript·wrangler·playwright 가 있어야 함) → `cd gate && npm install` (three).
3. **원본 자원(raw)** 은 저장소에 없다(155MB). AI Drive 의 `/mnt/aidrive/gate_of_wisdom/gate_src_raw_<날짜>.tar.gz` 를 `/home/user/` 에 풀면 `/home/user/gate-src/` 가 생긴다. (게임 실행에는 필요 없고, **자원을 다시 가공할 때만** 필요. 결과물 `gate/public/assets/` 는 저장소에 있다.)
4. 2-1 과 같이 빌드·미리보기.

### 2-3. 그다음 할 일
1. 대표님께 **§6 현재 상태**와 **§7 다음 할 일 후보**를 3~5줄로 보여 주고, 지난번에 부탁드린 확인 결과(휴대폰 체감, fps 숫자 등)를 여쭌다.
2. 대표님이 고른 일부터 진행. 진행 순서는 §4 작업 방식대로.

---

## 3. 프로젝트 구조

| 경로 | 내용 |
|---|---|
| `gate/client/` | 게임 소스(TypeScript, Three.js) |
| ├ `main.ts` | 화면·버튼·설정 연결, 시작 흐름 |
| ├ `world.ts` | 3D 장면 전체(땅·강·다리·나무·일주문·연꽃·카메라·안개·소리 섞기) |
| ├ `track.ts` | **산길 모양**: 굽이(TURNS)·오르막(GRADE)·양옆 비탈(SIDES)·강(RIVER)·다리(BRIDGE), 지형 격자, 길 따라 휘는 띠 |
| ├ `course.ts` | 구역(ZONES)·멈춤 지점(STOP_D=114)·일주문(GATE_D=133)·나무/풀/석등/연꽃 배치(고정 시드 20261213) |
| ├ `player.ts` | 수행자 스프라이트(walk/hapjang/sit) |
| ├ `keeper.ts` | 도인(문지기) 스프라이트 — 합장 답례 |
| ├ `gateui.ts` · `quiz.ts` | 관문 물음 화면 · 문제 고르기/섞기/신고/기록 |
| ├ `billboard.ts` | 그림판 수백 개를 한 번에 그리는 셰이더(원통형 빌보드) |
| ├ `audio.ts` | Web Audio(음악/자연/효과 3채널, 장소별 섞기) |
| ├ `quality.ts` | 화질 단계(low/mid/high) + 자동 낮춤 |
| └ `assets.ts` | 받을 그림·소리 목록(새 자원 추가 시 여기 등록) |
| `gate/content/w1.json` | 제1세계 문제 20개(§5-4) · `content/README.md` 구조 설명 |
| `gate/assets-src/` | 자원 가공 파이썬(`build_sprites.py`·`build_images.py`·`build_audio.py`) + `SOURCES.md`(모든 원본 다운로드 주소) |
| `gate/public/assets/` | 가공된 결과(webp·mp3) — 저장소에 포함 |
| `gate/tests/` | `e2e.mjs`(3기기 78항목), `content-check.mjs`(빌드 때 자동), `_fpshots.mjs`(1인칭 구역 사진), `_bob.mjs` |
| `gate/scripts/` | `build.mjs`(esbuild, 버전 문자열·파일 크기 주입), `serve.mjs`(미리보기 정적 서버 :3100) |
| `gate/docs/SPEC_원본지시서.md` | **대표님 원본 기획서 전체(64장)** — 세계관·모드·인연 시스템·개발 단계 |
| `gate/README.md` | 버전별 변경 기록(v0~v7) |

---

## 4. 작업 방식 (매번 이 순서)

1. **TodoWrite** 로 할 일 나누기.
2. 자원이 필요하면 생성 → `/home/user/gate-src/raw/` 에 저장 → 가공 스크립트에 추가 → `npm run assets`(또는 해당 스크립트만) → `client/assets.ts` 등록 → `assets-src/SOURCES.md` 에 원본 주소 기록.
   - 캐릭터 동작 영상: Kling v3, **녹색 배경(#00B140) 고정 카메라 전신**으로 생성 → `build_sprites.py` 의 `CLIPS` 에 (영상, 시작, 끝, 간격, 열, fps) 추가.
   - 배경 제거가 필요한 그림도 녹색 배경으로 생성(`chroma()` 사용).
3. 코드 수정 → `npm run typecheck` → `npm run build`.
4. 미리보기 재시작 `pm2 restart gate` → **스크린샷으로 직접 눈으로 확인**(Playwright, `window.__gow.world` 로 위치 이동. 예: `w.d = 53` 다리 위, `w.view='first'; w.fp=1` 1인칭, 자동 1인칭 막기는 시작 전 `window.__noAutoFp = true`).
5. `tests/e2e.mjs` 에 새 기능 검사 추가 → 실행(약 7분, **백그라운드로**):
   `setsid -f bash -c 'cd /home/user/webapp/gate && node tests/e2e.mjs > /tmp/e2e.log 2>&1; echo EXIT=$? >> /tmp/e2e.log' < /dev/null`
6. **배포(BYOK)** — 상위 폴더 `wrangler.jsonc`(brain-touch-games D1)를 읽지 않도록 **/tmp 로 복사해서** 배포:
   ```bash
   source ~/.bashrc && cd /home/user/webapp/gate && npm run build && rm -rf /tmp/gate-deploy && mkdir -p /tmp/gate-deploy && cp -r dist /tmp/gate-deploy/ \
   && cd /tmp/gate-deploy && npx --prefix /home/user/webapp wrangler pages deploy dist --project-name gate-of-wisdom --branch main --commit-dirty=true
   ```
   배포 후 `https://gate-of-wisdom.pages.dev/` 의 `game.js?v=` 값이 `dist/index.html` 과 같은지 확인(반영까지 수십 초 걸릴 수 있음).
7. `gate/README.md` 에 버전 기록 추가, **이 문서 §6·§7 갱신**, `git commit`.
8. 대표님께 한국어 보고: 바뀐 점 / 에뮬레이터 결과 / **휴대폰으로 확인할 것** / 다음 후보.

---

## 5. 핵심 설계 메모

### 5-1. 걷기와 화면 속도 일치
- 걷기 영상 18프레임 12fps = 1.5초에 두 걸음 = **1.5m** → `WALK_SPEED = 1.0 m/s`. 영상 재생 속도와 이동 속도에 **같은 배율**을 쓴다(1인칭 1.15배, 오르막 최대 약 19% 감속). 이 규칙을 깨면 발이 미끄러져 보인다(v0 때 지적받음).

### 5-2. 시점
- 기본은 **1인칭**(대표님 선호, 출발 5.2초 뒤 자동 전환). 합장·도착 때는 잠시 뒷모습(3인칭)으로 빠져 동작을 보여 준다(`bowPending`).
- 1인칭 흔들림: 발 닿는 순간 가장 낮은 부드러운 곡선(진폭 1.6cm), 설정에서 끌 수 있음(`gow.bob`).

### 5-3. 산길(v6~v7)
- 길은 `d`(걸어온 거리)로 정의. 위치는 `toWorld(d, x)`, 땅 높이 `groundAt(X,Z)`, 수행자 발 높이 `walkY(d)`(다리 위면 널판 높이).
- 거리값은 **`course.ts`(구역·멈춤·연꽃·석등)와 `track.ts`(굽이·오르막·강·다리)** 두 곳에서만 고친다.
- 현재 코스(114m, 1인칭 약 1분 50초): 입구 0 → 벚꽃길 16 → 계곡 40(다리 45~62, 강 48.5~58.5) → 대나무 숲 66 → 쉼터 88 → 일주문 길 104 → 도착 114 → 도인 117.4 → 일주문 133. 오르막 약 6m.

### 5-4. 문제(퀴즈) 구조
- 파일: `content/w<세계번호>.json`. 문제마다 `id, concept, field, level(1~3), q, choices[4], answer, hints[2], explain, refs, status, version, review[]`.
- **원본은 정답이 항상 0번** → 게임이 매번 섞는다(`quiz.ts present()`).
- `status`: `ai_draft` → `ai_verified` → `expert_reviewed` → `retired`. 게임에는 `ai_verified`·`expert_reviewed` 만 나온다.
- 고칠 때: JSON 수정 → `version` +1 → `review[]` 에 기록 추가 → 빌드(검사 자동) → 배포.
- 신고(「이 문제가 이상해요」)는 지금 기기 localStorage(`gow.reports`)에만 저장 → **서버(D1) 생기면 전송하도록** 바꿀 것.
- ⚠️ GPT 교차 검증은 `~/.genspark_llm.yaml` 이 401 이라 아직 못 함. 다시 시도해 볼 것.

### 5-5. 성능
- 조명 계산 없음(MeshBasic), 그림판 묶음 그리기, draw call 약 20. 화질 자동: 메모리·코어로 시작 단계 결정(아이폰은 low 로 시작), fps < 26 이면 한 단계 낮춤.
- 대표님 실기기: v2 때 375×627 low 에서 **60fps**. 「높음」 fps 는 아직 못 들음.
- 받을 파일 약 9.2MB(v7).

### 5-6. 저장 키(localStorage)
`gow.quality`, `gow.view`, `gow.bob`, `gow.vol`, `gow.muted`, `gow.seen`(본 문제), `gow.qstats`, `gow.reports`.

---

## 6. 현재 상태 (v7, 2026-12-13)

**배포:** https://gate-of-wisdom.pages.dev (최근 https://3154f899.gate-of-wisdom.pages.dev) · 커밋 `d5ad4e5`

| 버전 | 내용 | 대표님 반응 |
|---|---|---|
| v0 | 첫 시제품(직선 숲길) | 속도 불일치·버튼 조잡·나무 부자연 → 다시 |
| v2 | 걸음-화면 속도 일치, 1인칭, 고정 코스, 새 버튼, 설정 fps | **확인·만족**(1인칭 유지) |
| v3 | 대나무/계곡 하얗게 뜨는 것 수정, 1인칭 흔들림 부드럽게 | 의견 없음 |
| v4 | 일주문 문지기 물음(합장→물음→정답 문 열림/오답 앉아 숨 고르기, 등불 힌트, 신고, 20문항) | 의견 없음 |
| v5 | 코스 339m → 114m 압축 | 「앞으로만 가서 이상」 → v6 |
| v6 | 굽이 6곳·오르막·양옆 비탈 산길 | 「강 건너기·도인 합장 필요」 → v7 |
| v7 | 강 + 무지개 나무다리(나무 발소리), 도인과 서로 합장(도인 답례 영상) | **휴대폰 확인 기다리는 중** |
| v8 | 일주문 안 경내 길(전나무 숲길·연못 가운데 돌길·돌계단·석탑 마당), 문 통과 빛, 여정 마침 카드 | 개발 브랜치(`claude/gate-v8-precinct`) · **배포 안 함** |
| v8.1 | 화질 1단계: 아이폰도 높음으로 시작, 화면 배율 2~2.5, 안티앨리어싱, 먼 숲 판 테두리 지움 | 개발 브랜치(`claude/gate-quality-1`) · **배포 안 함**, 휴대폰 fps 확인 필요 |
| v9 | 한 손가락 조작: 화면 아무 곳 누르면 원, 위로=걷기·더=달리기·옆=몸 돌리기(360°)·떼면 멈춤, 길 위 자유 이동 | 개발 브랜치(`claude/gate-touch-controls`) · **배포 안 함** |
| v10 | 톡=점프, 장애물(바윗돌 2·물웅덩이·통나무 2·큰 쓰러진 나무=합장하면 열림), v10.1 달리기 3.2배 | 개발 브랜치(`claude/gate-obstacles-jump`) · **배포 안 함** |
| v11 | 살아 있는 숲: 바람 흔들림, 새 떼·나비·학, 새소리, 햇살 | 개발 브랜치(`claude/gate-nature-life`) · **배포 안 함** |
| v12 | 도인 목소리: 기기 한국어 음성으로 말·물음·풀이 읽기, 다시 듣기 버튼, 설정 켜기/끄기 | 개발 브랜치(`claude/gate-keeper-voice`) · **배포 안 함** |
| v13 | 아이템 5종 7개(황금 연꽃·청정의 보석·마음의 방패·동행의 바람·지혜의 두루마리), 수행 주머니, 크레딧(기기 저장) | 개발 브랜치(`claude/gate-items`) · **배포 안 함** |
| v14 | 제2관문: 석탑 마당에서 석탑에 새겨진 두 번째 물음 → 풀면 여정 마침 | 개발 브랜치(`claude/gate-second-gate`) · **배포 안 함** |
| v15 | 첫 화면 메뉴(지혜 경주·수행일지, 세계지도·인연·보관함·설정), 7세계 지도, 수행일지 기록 | 개발 브랜치(`claude/gate-home-map`) · **배포 안 함** |
| v16 | ChatGPT 그림: 동자승 주인공(걷기·합장·앉기 8장씩), 제2관문 천왕문(열림), 다람쥐, 나무 8종·바위 6종 추가 | 개발 브랜치(`claude/gate-ai-art`) · **배포 안 함** |
| v17 | 시작 화면 아이 고르기(동자승·호랑이 꼬마·우비 소녀·꼬마 선비·섬 소녀, 고른 아이 그림만 따로 받음), 숲 바닥 소품 8종(진달래·고사리·들국화·버섯·석등·이끼 통나무·나리·열매 덤불), 산토끼, 새 떼가 3마리로 잘리던 문제 고침 | 개발 브랜치(`claude/gate-char-select`) · **배포 안 함** |
| v18 | 고를 수 있는 사람 12명(한복 소녀·꼬마 나그네·달리기 소녀·꼬마 비구니·나무꾼 소년·연 소년·큰스님 추가, 고르기 줄은 옆으로 넘김), 큰스님이 천왕문 앞 문지기로 서서 답례, 키 큰 주인공은 카메라를 조금 뒤·위로 | 개발 브랜치(`claude/gate-12chars`) · **배포 안 함** |
| v19 | 장애물을 ChatGPT 그림으로(이끼 통나무·바위 두 개·큰 쓰러진 나무, 길을 가로지르는 세운 판), 꿩(가까이 가면 날아오름)·너구리, 움직이는 안개(계곡·대숲·전나무 숲·연못에서 짙게, 화질 낮음에서는 끔) | 개발 브랜치(`claude/gate-stage1-finish`) · **배포 안 함** |
| v20 | 서버 연결(코드만): `functions/api` (손님 토큰·여정 저장·크레딧 서버 계산·문제 신고·회원 입장권 aud "gate"), DB `gate-of-wisdom-db` (`migrations/0001_init.sql`), 게임은 끊겨도 기기 저장 후 다음에 보냄, 시작 화면에 회원/손님 표시 | 2026-12-17 운영 배포 29f2147c (대표님 승인), DB `gate-of-wisdom-db` · 비밀키 설정, 트레이닝센터 입장 버튼(master PR #22) 연결 |
| v21 | 조작 가림 줄이기(대표님 2안): 걷기 원은 화면 아래쪽 절반에서만·작고 흐리게(136→92px, 글자 없음), 위쪽을 끌면 몸만 돎, 카메라를 조금 올려 캐릭터가 화면 위쪽에. 뒷모습이 기본(자동 1인칭 전환 없앰), 1인칭은 '내 눈으로' 버튼 | 개발 브랜치(`claude/gate-thumb-camera`) · 배포 안 함 |
| v22 | 폰 피드백: 캐릭터를 화면 더 위쪽에(카메라 y 3.2·lookY 0·ahead 3, 발 82%→67%), 걷기 원 구역 55% 아래. 도인 목소리: 앞 말이 끝난 뒤 다음 말(Voice.say 가 Promise), 해설 글은 소리 없이 글로만, 말과 말 사이 잠깐 쉼 | 2026-12-17 운영 배포 174bd10b (대표님 승인) |
| v23 | 풀이 읽기에서 같은 말 반복 고침: 괄호 속 한자·영어(고(苦), 사띠(sati) 등)를 기기 음성이 한 번 더 읽던 것 → `speechText` 로 빼고 읽음(화면 글은 그대로), · 는 쉼표로. 풀이에 정답 말이 이미 있으면 「답은 …」 생략. `npm run test:speech` | 2026-12-17 운영 배포 35f3b57a (대표님 승인), master PR #26 으로 합침 |
| v24 | 2단계 함께 걷기: 같은 때 숲길에 있는 다른 수행자가 보임(가까운 순 4명, 낮은 화질 2명·그림자 없음 → 사람이 있을 때 그리기 +1~2회), 머리 위 이름표(회원 별명 / 손님 '길벗'), 화면 아래 '지금 함께 걷는 사람 N명', 6m 안에서 8초 안에 서로 합장하면 인사. 서버 `POST /api/presence` (2초마다, 9초 소식 없으면 떠난 것, 1분 지나면 지움, 수행자 번호 대신 임시 번호) + `migrations/0002_presence.sql`. 미리보기 주소(서버 없음)에서는 미리보기 길벗 2명 | 개발 브랜치(`claude/gate-together`) · 배포 안 함, **배포 전 원격 DB 에 0002 마이그레이션 필요** |
| v26 | **열 개의 세계 바탕**(대표님 2026-12-17 「10단계까지 먼저 다 만들어 두고 디테일은 함께」): 세계지도 10세계(앞 세계 여정을 마치면 다음 세계가 열림, 지도에서 열린 세계 고르기), 여정 마침 카드에 「다음 세계로 떠나기」. 모든 세계가 제1세계 길(숲길 6구역 → 일주문 → 경내 → 천왕문)을 함께 쓰고 세계마다 구역 이름 10개·제1관문 이름·색(canvas CSS filter)·날씨(CSS 겹침: 물안개·모래바람·동굴 어둠·구름·눈·꽃비·금빛)·물음(content/w2~w10.json, 6문제씩)이 다름. **세계별 그림**: ChatGPT 그림(ai-art/worldN/cut, 나무 16·큰 소품 6·풀꽃 16·시설 6·먼 배경) → `assets-src/build_worlds.py` → `wartN.webp`(2048² 한 장)·`wfarN.webp`·`client/worldart.json`, 세계에 들어갈 때만 받아서 나무·풀꽃·먼 숲·대나무 묶음의 그림만 바꿈(`Batch.restyle`, 그리기 횟수 그대로). **경치 풍부하게**: `course.ts richer()` 가운데 나무 줄·먼 숲 줄·떨기나무 층·꽃무더기·바위·석등·큰 시설 자리(lod 높게 → 화질 낮음에서는 덜 그림) | 개발 브랜치(`claude/gate-10-worlds`) · 배포 안 함. 미리보기 artifact 「불사의 문 미리보기 · 열 개의 세계」(10세계 모두 열어 둠) |
| v27 | **세계마다 다른 길**(혜화 님 「길이 1단계부터 대부분 같다 — 오르막·낭떠러지 길 등 단계별로 달라야」): `client/paths.ts` 에 세계별 굽이·기울기·양옆 높이·절벽 폭·좁은 길·강 건너기(다리/징검돌/언 강)·돌계단·난간·돌담·동굴 천장·땅 무늬. 일주문 안 경내와 구역 자리(d)는 모든 세계 공통. 1 숲: 꽃길 언덕·왼쪽 낮은 벼랑+난간·대숲 오르막·일주문 돌계단 / 2 계곡: 깊은 협곡으로 내려가 징검돌, 이끼 비탈 / 3 호수: 호수 위 긴 나무 데크 / 4 사막: 모래언덕 오르내림, 오아시스 징검돌 / 5 동굴: 벽·천장 있는 좁은 통로, 넓은 굴 쉼터, 지하 강 징검돌 / 6 산맥: 오른쪽 낭떠러지 벼랑길+난간, 골짜기 위 구름다리, 능선 돌계단 / 7 설산: 지그재그 가파른 눈 비탈, 언 강 / 8 정원: 층층 꽃밭 계단, 연꽃 개울 징검돌 / 9 성: 돌담길, 큰 돌계단 셋 / 10 구름 위 좁은 길. 세계를 바꾸면 장면을 새로 만든다(`World.dispose` → 새 World). 가파른 땅은 바위 무늬로 섞음(지형 셰이더), 가파른 면엔 나무를 세우지 않음. 땅·바위 무늬 = ChatGPT 그림(ai-art/terrain) → `assets-src/build_terrain.py` → `t_*.webp` | 개발 브랜치(`claude/gate-10-worlds`, PR #29에 이어서) · 배포 안 함 |
| v27.1 | **절벽 오르기·세계별 문지기**(혜화 님 「절벽도 타고 올라가야」「문지기가 2명뿐 — 노스님·걸인 등 한국 정서, 불교 중심」): `paths.ts climbs` 짧은 거리에서 길이 수직으로 솟는 바위 벽 + 밧줄(10세계 모두), 벽에서는 오르기 동작(`climb*.webp`, `assets-src/build_climb.py`, 12명), 오르는 빠르기 ≈ 걷기 0.8배, 달리기·점프 안 됨, 카메라가 낮게 올려다봄. 길 바닥 세계별(`roadTex`: 이끼 돌·동굴 바위·눈·박석·구름), 좁은 길은 흙길도 좁게, 흙길 조각 한 묶음. 문지기 10명(`worlds.ts KEEPERS`, `kbow_{id}.webp`, `assets-src/build_keepers.py`): 노스님·탁발 스님·비구니 스님·걸인 노인·등불 든 학승·나무꾼 노인·선방 노스님·보살 할머니·강백 스님·큰 선사. 천왕문 큰스님은 공통 | 개발 브랜치 · 배포 안 함 |
| v28 | **개발 3단계 「인연의 가르침」**(원본 지시서 §19~28·§58): 서로 합장하거나 25초 넘게 가까이 함께 걸으면 풍경 소리와 함께 스님·도인이 길 앞에 나타나 초대(함께 배우기 / 다음에 배우기, 걸어가 버려도 거절로 봄) → 모두 그 자리에 앉고 스님이 앞에 서서 음성+자막 다섯 마디(다시 듣기·자막 크게·그만 듣기) → 함께 푸는 물음(길벗이 고른 답이 얼굴로 보임, 함께 맞히면 크레딧 +1 더) → 마침(지혜의 두루마리·크레딧 1~2, 같은 가르침 하루 한 번·하루 3번까지, 수행일지 기록, 참고자료). 이미 배우는 사람 곁에 오면 합류 권함. 혼자면 쉼터에서 권함. 수행일지 「배운 가르침」에서 다시 보기(보상 없음). 관문 물음에 배운 개념(concept)의 다른 문제를 섞음(방금 배웠으면 꼭 한 번, 그 밖엔 25%), 물음 위에 「길에서 배운 「…」과 이어진 물음」. 가르침 11개 `content/teachings.json`(ai_draft, 인물은 지어낸 인물, 운영 전 전문가 검수 필요), 스님 그림은 문지기 그림 재사용(그 세계 문지기는 빼고). 서버: `/api/presence` 에 world(세계별 방)·learn(T04:q:2 등)·you(내 임시 번호, 작은 쪽이 가르침을 고름), `/api/learn`(보상 서버 재계산), `migrations/0003_learn.sql`. 시험: `tests/learn.mjs`(미리보기 길벗), `tests/learn-two.mjs`(로컬 서버 + 브라우저 둘), `tests/api.mjs` | 개발 브랜치(`claude/gate-learn`, PR #29 위에) · 배포 안 함 · 실제 휴대폰 두 대 확인 전 |
| v29 | **개발 4단계 「전문 문제 은행과 지혜 공유」**(원본 지시서 §29~40·§52·§54·§59): ① 전문 문제 은행 `content/bank.json` 46문제(불교 13·명상 8·뇌과학 15·융합 10 / 초급~심화 / 객관식 4지·참거짓·복수 정답·순서 배열, 보기마다 「왜 아닌가」, 실제 참고문헌만) — 모두 `ai_draft`, **운영에서는 관리자 승인 전까지 나오지 않음**, 미리보기(claude 주소·`?drafts=1`)에서만 「검수 전 시험 문제」 표시와 함께 나옴. 세계가 깊어질수록 높은 난이도·은행 문제 비율이 커짐(`LEVELS`·`BANK_SHARE`). ② 문제 화면: 분야·세부 주제·난이도 5단계, 보유 크레딧, 정답 제출(복수·순서), 풀이에 「다른 보기는 왜 아닐까요」. ③ 힌트·크레딧(§37): 1단계 5·2단계 10·문제 바꾸기 15, 지혜의 등불(처음 2개, 여정마다 +1, 최대 5)이 있으면 무료. 크레딧 없으면 친구에게 묻기(무료)·보충 학습으로 계속. 서버 `POST /api/spend`(남은 크레딧 확인, 장부에 −). ④ 오답(§36): 첫 오답 15초·두 번째 20초 숨 고르기(자유 여행이라 기다리지 않아도 됨), 두 번 넘게 틀리면 「보충 학습 후 새 물음」(무료). ⑤ 친구에게 묻기(§38~40·§52): 카카오톡(Kakao SDK, 빌드 때 `KAKAO_JS_KEY` 있을 때만)·휴대폰 공유창·문자·링크 복사·문제 그림 저장, 친구 페이지 `ask.html?k=<32자 열쇠>`(로그인 없음, 열려 있는 동안 정답 비공개, 끝나면 정답·풀이·혼자 풀기), 게임 화면에 2초마다 참여 인원·보기별 비율·서버 시각 경과 시간, 다수 의견으로 도전(표시만, 자동 제출 안 함), 새 물음이면 앞 물음 닫힘(답 섞임 방지). 자유 여행 응답 시간 30분·지혜 경주 60초(관리자에서 바꿈). ⑥ 관리자 `admin.html`(§54): 120문제 목록·필터·상세(정답·오답 설명·참고문헌·이어진 가르침)·승인(검수자 이름 필수)/고칠 것/빼기, 출제 횟수·정답률·평균 풀이 시간·신고, JSON 내려받기. 서버 `/api/admin/*`(`ADMIN_KEY`), `GET /api/content/review` 를 게임이 받아 출제에 반영. `migrations/0004_bank_ask.sql`. 시험: `tests/bank-ask.mjs`(미리보기), `tests/ask-api.mjs`·`tests/ask-live.mjs`(로컬 서버) | 개발 브랜치(`claude/gate-bank-share`, PR #30 위에) · 배포 안 함 · **배포 전: 원격 DB 0004 마이그레이션, `ADMIN_KEY` 비밀값, (카카오톡 버튼) Kakao JavaScript 키 + 사이트 도메인 등록** · 실제 휴대폰·카카오톡 확인 전 |
| v25 | 풀이 음성 끊김: 안드로이드 크롬은 15초 넘는 긴 말을 중간에 끊음 → 풀이를 문장(50자 넘으면 쉼표)마다 나눠 차례로 읽음(`speechChunks`, 조각마다 안전 시간). 조작 쏠림: 앞으로 밀 때 엄지가 15px만 옆으로 휘어도 9° 돌던 것 → 옆 24px까지는 돌지 않음(`TURN_DEAD`), 걷는 중 엄지를 옆으로 안 움직이면 길 방향(±20° 안)으로 살며시 정렬. e2e 201/201 | 개발 브랜치(`claude/gate-v25-voice`) · 배포 안 함, 마이그레이션 없음 |

**에뮬레이터:** e2e 78/78 PASS(v7). **휴대폰 확인 안 된 것:** v3~v7 전부(소리, 다리, 도인 인사, 굽이 어지러움, fps, 첫 로딩).

**대표님께 여쭤 놓은 것(답 기다림):**
1. 휴대폰으로 다리 건너기·도인 인사가 자연스러운지
2. 강을 더 넓힐지 / 다리 위에서 잠시 멈춰 강을 보는 장면 넣을지
3. 화질 「낮음」「높음」 fps 숫자 (50 이상이면 기본 화질 올리기)
4. (v6 때 제안) 돌계단·징검다리 / 갈림길(계곡길·대숲길) / 길 위의 작은 일(쓰러진 나무 앞 합장 등) 중 무엇부터

---

## 7. 다음 할 일 (원본 지시서 §56 「1단계 — 아름다운 여행 게임」 기준)

| 항목(§56) | 상태 | 메모 |
|---|---|---|
| 모바일 세로형 메인 화면 | ✅(v15) | §48 메뉴·세계지도·수행일지. 지혜 경주·인연은 다음 단계 |
| 실제 공간 이동 | ✅ | 굽은 산길·오르막·다리 |
| 걷기와 **달리기** | 일부(v9) | 손가락 더 밀면 달리기(3.2배, v10.1). 달리기 전용 영상은 아직 |
| 좌우 이동과 **점프** | ✅(v9·v10) | 톡=점프. 점프 전용 영상은 아직(걷기 한 장면으로 대신) |
| 아름다운 숲길 / 움직이는 자연 | ✅(v11·v19) | 꽃잎·물 흐름·바람 흔들림·햇살·흐르는 안개(v19) |
| **동물과 새** | ✅(v11·v16·v17·v19) | 흰 사슴, 새 떼·나비·학, 다람쥐, 산토끼, 꿩, 너구리 |
| 자연음 | ✅ | 숲·계곡·대숲·다리 발소리 |
| **장애물** | 일부(v10) | 돌·쓰러진 나무·웅덩이·큰 나무(합장). 그림은 ChatGPT 그림(v19). 나뭇가지·움직이는 장애물은 아직 |
| 아이템 발견 | 일부(v13) | 연꽃 + 5종. 친구·정원 아이템은 2단계 이후 |
| **소량의 크레딧** | 일부(v13·v20) | 서버 장부(v20, 여정마다 서버가 다시 계산). 원브레인월드로 실제 지급은 아직(대표님·월드 합의 후) |
| 산사 도착 / 합장과 절 / 기본 문지기 | ✅ | 도인 서로 합장(v7). **절(큰절)** 동작은 없음 |
| 문제 풀이 / 오답 명상 / 관문 개방 | ✅ | v4 |
| **다음 구간 이동** | 일부(v8·v14) | 문 통과 → 경내 → 석탑 마당, 석탑의 물음(제2관문 대신). 천왕문 그림·제2세계 연결은 아직 |
| 문지기 음성(§47) | 일부(v12) | 기기 음성(Web Speech). 전용 도인 목소리 파일은 아직 |

**추천 순서(대표님 승인 후):**
1. v7 휴대폰 피드백 반영
2. ~~문 통과 → 일주문 안쪽 다음 구간~~ → v8 에서 석탑 마당까지. 남은 것: 천왕문 그림(Genspark 생성) + 제2관문 물음, 경내 전용 그림(돌계단·박석 실사 그림으로 바꾸기)
3. **장애물 + 점프/달리기**(게임성) — 쓰러진 나무 앞에서 합장하면 길이 열리는 식의 「명상형 장애물」 포함
4. 동물·새·학 이벤트, 숨겨진 암자
5. 도인 음성(TTS), 문제 해설 낭독
6. 서버(D1 `gate-of-wisdom` 계열 별도 DB): 진행 저장, 신고 수집, 크레딧 → 원브레인월드 로그인 연동
7. 2단계(§57): 실제 접속자·인연

---

## 7-1. 서버 켜는 순서 (v20, 대표님 승인 후 Mac 에서)

서버 코드는 `functions/api/[[path]].ts`. DB 가 없으면 서버는 503 `server_off` 를 돌려주고 게임은 기기 저장으로 그대로 돈다.

1. DB 만들기: `cd gate && npx wrangler d1 create gate-of-wisdom-db` → 나온 `database_id` 를 `wrangler.jsonc` 에 넣는다:
   `"d1_databases": [{ "binding": "DB", "database_name": "gate-of-wisdom-db", "database_id": "<id>", "migrations_dir": "migrations" }]`
2. 표 만들기: `npx wrangler d1 migrations apply gate-of-wisdom-db --remote` (v28 부터 `0003_learn.sql` 포함)
3. (회원 입장) 입장권 서명 키: `npx wrangler pages secret put GATE_TICKET_SECRET --project-name gate-of-wisdom` (32자 이상, 트레이닝센터 쪽에도 같은 값). 키 값은 화면·파일에 남기지 않는다.
4. (v29 관리자 페이지) 관리자 키: `npx wrangler pages secret put ADMIN_KEY --project-name gate-of-wisdom` (24자 이상). `/admin.html` 에서 이 키로 들어가 문제를 승인한다.
5. (v29 카카오톡 공유 버튼) developers.kakao.com 에서 앱을 만들고 [플랫폼 > Web] 에 사이트 도메인(예: https://gate-of-wisdom.pages.dev) 등록 → JavaScript 키를 빌드 때 넣는다: `KAKAO_JS_KEY=<키> npm run deploy`. 키가 없으면 카카오톡 버튼만 숨고, 휴대폰 공유창(카카오톡 포함)·문자·링크 복사는 그대로 된다.
6. 배포는 지금처럼 대표님 승인 후 `npm run deploy`.

로컬 시험: `/tmp/gtest` 처럼 dist·functions·migrations 를 복사하고 가짜 id 로 wrangler.jsonc 를 만든 뒤
`npx wrangler d1 migrations apply gate-of-wisdom-db --local` → `npx wrangler pages dev dist --port 3200` →
`API=http://127.0.0.1:3200 SECRET=<.dev.vars 값> node tests/api.mjs`, 게임 시험은 `BASE='http://127.0.0.1:3200/?api=1'`.
게임은 localhost·미리보기 주소에서는 서버를 부르지 않는다(`?api=1` 이면 부름).

## 8. 자원 원본 백업 위치

- GitHub: https://github.com/jungmichoi1004/game-center (`master`) — 작업 끝날 때마다 `git push origin master`
- 저장소: 가공 결과(`gate/public/assets/`), 가공 스크립트, 원본 다운로드 주소(`gate/assets-src/SOURCES.md`).
- AI Drive: `/mnt/aidrive/gate_of_wisdom/` — 원본 그림·영상·소리 묶음(tar.gz) + 이 문서 사본.
- 지난 대화 기록: 허브 「단호 코딩」 세션 기록(`hub_session_tool` 로 「불사의 문」 검색).
