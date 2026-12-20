# game-center — Claude Code 필독 (2026-12-20)

이 저장소 = **트레이닝센터**(루트, Pages `brain-touch-games`, training.ilovebrain.kr) + **불사의 문**(`gate/`, Pages `gate-of-wisdom`, gate-of-wisdom.pages.dev).
자세한 내용(10개 항목 + Git 점검)은 **`docs/HANDOFF-2026-12-20.md`** 를 먼저 읽는다. 불사의 문 설계·서버 켜는 순서는 `gate/DEVELOP.md`, 버전 기록은 `gate/README.md`, 트레이닝 기록은 루트 `README.md`.
원브레인월드 전체 규칙은 상위 폴더 `/Users/danho/claud_work/CLAUDE.md`. 다르면 **대표님이 대화에서 한 말 → 이 파일 → 상위 파일** 순서.

## 운영 소스 (12-20)
| 앱 | 운영 커밋 | GitHub 브랜치 | Mac 폴더 |
|---|---|---|---|
| 불사의 문 v49.6.1 | `a1d3776` | `claude/gate-ara-shop` | `game-center-deploy` (`gate-v49-deploy`) |
| 트레이닝센터 | `a6343ca` | `claude/project-thread-p660rx` (PR #48) | `game-center-statsfix` |
- **12-20 저녁: 두 운영 커밋이 모두 GitHub `master` 에 합쳐졌다**(PR #48 → `90f01d7`, PR #49 → `abc8f9f`). **새 작업은 `master` 에서 시작한다.**
- 단 Mac 폴더 `game-center-deploy`(`gate-v49-deploy`)에는 트레이닝 `a6343ca` 가 없다 → 그 폴더에서 루트(트레이닝)를 배포하지 않는다. 배포는 `master`(또는 그 뒤 커밋)를 새 폴더에 풀어서.
- 배포 전 `git merge-base --is-ancestor <운영 커밋> HEAD` 확인.

## 규칙 (꼭)
- 대표님(혜화)께 한국어·쉬운 말·짧게. 보고는 「확인한 것 / 확인하지 못한 것」, 에뮬레이터 결과와 휴대폰 확인을 나눠 쓴다.
- **운영 배포·D1 쓰기는 대표님 글 승인 뒤에만**(그 건에만). D1 쓰기는 백업(`~/backup-private/`, 600) 뒤.
- **푸시는 「올려 주세요」·「깃허브 백업」 때만**, 강제 푸시 금지, 내가 바꾼 파일만 커밋.
- 비밀값은 문서·로그·채팅에 쓰지 않는다. `.dev.vars`·`불사의문-관리자키.txt` 는 열지 않는다.
- 시험 계정 8번 금지, 닉네임 변경 금지, 운영은 손님으로만 확인.
- 불필요한 구조 변경 금지. `gate/DEVELOP.md` 의 Genspark 샌드박스·BYOK·pm2 절차는 옛 환경 — 지금은 Mac wrangler(OAuth).

## 빠른 명령
- 트레이닝: `npm ci && npm test && npm run build` → (승인 뒤) `npm run deploy`
- 불사의 문: 루트 `npm ci` → `cd gate && npm ci && npm run typecheck && npm run build` → `node tests/e2e.mjs`(백그라운드) → (승인 뒤) `npm run deploy`
- 배포 뒤 불사의 문 `https://gate-of-wisdom.pages.dev/` 의 `game.js?v=` 가 `gate/dist/index.html` 과 같은지 확인.

## 자원
- 불사의 문 그림·소리: `gate/public/assets/`(가공 결과), 배치 `gate/client/*.json`, 가공 `gate/assets-src/build_*.py`, 원본 주소 `gate/assets-src/SOURCES.md`.
- 트레이닝: `public/static/`, `assets-src/`.
