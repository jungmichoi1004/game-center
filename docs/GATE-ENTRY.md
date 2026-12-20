# 불사의 문 입장 (트레이닝센터 → 불사의 문)

2026-12-17 대표님 결정: 불사의 문은 **트레이닝센터를 거쳐** 들어간다.

1. 원브레인월드 회원이 트레이닝센터 첫 화면에서 불사의 문 「시작」을 누르면 안내 창이 열린다.
2. 「여행 떠나기」 → `POST /api/gate/ticket` → 5분짜리 서명 입장권(aud `gate`)을 만든다.
3. `https://gate-of-wisdom.pages.dev/#t=<입장권>` 으로 이동 → 불사의 문 서버(`gate/functions/api`)가 같은 키로 확인하고 회원으로 묶는다.

- 월드 회원이 아니면 403 `world_member_only`, 키가 없으면 503 `gate_off` (안내 문구만 보이고 이동하지 않는다).
- 입장권은 주소의 `#` 뒤에 붙여 서버 로그·Referer 에 남지 않게 한다.

## 켜는 순서 (대표님 허락 후, Mac 에서)

1. 불사의 문 서버를 먼저 켠다: `gate/DEVELOP.md` §7-1 (D1 만들기 → 마이그레이션 → `GATE_TICKET_SECRET`).
2. **같은 값**을 트레이닝센터에도 넣는다: `npx wrangler pages secret put GATE_TICKET_SECRET --project-name brain-touch-games` (값은 화면·파일에 남기지 않는다, 32자 이상).
3. (선택) 불사의 문 주소가 바뀌면 `GATE_URL` 변수(https 만).
4. 그 다음에 이 변경을 운영에 배포한다. 키가 없는 채로 배포하면 버튼은 보이지만 "곧 열려요" 안내만 나온다.

시험: `node tests/gate-entry.mjs`, `npx vitest run tests/gate-ticket.test.ts` (둘 다 `npm test` 에 포함).
