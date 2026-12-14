# 포켓명상(함께 숨쉬기) — 최종 개발문서

> **사용법:** 대표님이 새 창에서 「**포켓명상 개발합니다**」라고 하면, 개발 담당 AI는 이 문서를 처음부터 끝까지 읽고 **§2 시작 절차**대로 바로 개발을 시작한다.
> 작성 2026-12-14 · 대상: 트레이닝센터(`brain-touch-games`, https://training.ilovebrain.kr) 안의 새 훈련 `/games/meditation`
> 참고 문서: `docs/pocket-meditation-old-spec.md`(뉴로메트릭 기존 포켓명상 게임화 지시문). **참고만 한다. 이 문서가 기준이다.**
> 문서 표시: **【확정】** 대표님이 정한 것 · **【논문】** 논문에 적힌 값(바꾸지 않음) · **【구현값】** 논문에 숫자가 없어 개발에서 정한 값(대표님 확인 필요) · **【기본값】** 대표님 답이 없으면 이대로 진행

---

## 0. 한눈에 보기

| 항목 | 내용 |
|---|---|
| 한 줄 정의 | 화면 가운데 동그라미를 보며 숨을 따라 하는 **단순한 호흡 훈련**. 혼자 하다가 **누군가 들어오면 그 사람이 화면에 나타나 같은 숨을 함께 쉰다** 【확정】 |
| 느낌 | 게임이 아니라 **진짜로 사람들이 모여 함께 명상하는 방**. 점수·레벨·배지·정원·순위 없음 【확정】 |
| 호흡법·초·단위 | **논문 그대로** 【확정】 — 박스 호흡, 4-7-8 호흡, 벌 호흡, 한숨 호흡 4가지 (§3) |
| 함께하는 원리 | 모든 사람의 숨이 **서버 시계 하나**에 맞춰 돌아간다. 그래서 같은 호흡 방에 있는 사람은 따로 신호를 주고받지 않아도 **정확히 같은 순간에 들이쉬고 내쉰다** (§4) |
| 사람 보이기 | 5초마다 「나 여기 있어요」를 서버에 보내고(D1), 같은 방 사람 목록을 받는다. 들어온 사람은 **다음 들숨 시작 순간**에 화면에 나타난다 (§5) |
| 화면 | 3개뿐: ① 고르기(방마다 「지금 n명」) ② 함께 숨쉬기 ③ 마침 (§6) |
| 기록 | 날짜·호흡 종류·한 시간·함께한 사람 수만. 오늘 몇 분, 연속 며칠 (§7) |
| 만드는 곳 | 트레이닝센터 저장소(`/home/user/webapp`), Hono + Cloudflare Pages + D1. 회원·로그인·크레딧·메인 화면이 이미 있음 |
| 하지 않는 것 | 점수, 싱크 %, 감정 고르기, 순위, 다른 사람 소리 듣기, 채팅 |

---

## 1. 반드시 지킬 규칙 (대표님 지시 — 어기지 말 것)

1. **답변은 항상 한국어.** 쉬운 말, 표·목록으로 짧게.
2. **확인하지 않은 것은 PASS 라고 하지 않는다.** 보고할 때 **샌드박스 에뮬레이터 결과**와 **실제 휴대폰 확인(대표님 몫)**을 항상 나눠 쓴다.
3. **호흡 초·횟수·세트·총 시간·코/입 방법은 §3 표 그대로.** 【논문】 값은 대표님 허락 없이 바꾸지 않는다. 바꾸면 시험(§9-1 「논문 값 불변 시험」)이 실패해야 한다.
4. **배포는 BYOK만:** `setup_cloudflare_api_key` → `source ~/.bashrc` → `npx wrangler pages deploy dist --project-name brain-touch-games --branch main`. `wrangler login` 금지. **운영 배포는 대표님 승인 후.**
5. **D1:** `brain-touch-games-db`. 새 마이그레이션은 `migrations/0010_meditation.sql`. 운영 적용은 `npm run db:migrate:prod`.
6. **공동 테스트 계정은 1·10번만**(8번 금지, 닉네임 변경 금지). 시험 데이터는 가상 회원만.
7. **보상 금액을 올리기 전 원브레인월드에 먼저 알린다.** 이 훈련은 새 보상 금액을 만들지 않는다(§7-3).
8. **절대 건드리지 않는 것:** Cloudflare `webapp` 프로젝트, `webapp-production` DB, 불사의 문(`gate/`, CF `gate-of-wisdom`), 뉴로메트릭·하이텔·함께성장·원브레인월드 코드.
9. 비밀값(토큰·키)·개인정보(이름·전화·이메일)는 화면·로그·파일에 출력하지 않는다. 함께하는 사람에게 보이는 것은 **대화명과 캐릭터 얼굴뿐**.
10. 운영은 `MEMBERS_ONLY=1`(회원만)이다. 손님은 안내 화면이 뜬다 — 이 훈련도 같은 규칙을 따른다.
11. 건강 효과를 약속하는 문구를 쓰지 않는다(「불안이 사라집니다」 등 금지). 메인 하단의 「의학적 진단·치료를 대신하지 않습니다」 안내를 이 화면에도 둔다.

---

## 2. 시작 절차 (「포켓명상 개발합니다」를 들으면)

### 2-1. 샌드박스에 코드가 있을 때 (`/home/user/webapp` 존재)
```bash
cd /home/user/webapp && git log --oneline -5 && git status --short | head
npm run build && (pm2 restart webapp || pm2 start ecosystem.config.cjs)
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/
npm run db:migrate:local   # 0010 이 생기면 로컬에 적용
```
- pm2 `webapp`(:3000) = 트레이닝센터. pm2 `gate`(:3100) = 불사의 문. **gate 는 끄지 말 것.**

### 2-2. 새 샌드박스일 때
1. 프로젝트 SB-Git 저장소(기본 원격 `genspark`, 브랜치 `main`) 또는 GitHub `jungmichoi1004/game-center`(브랜치 `master`, `setup_github_environment` 먼저)를 `/home/user/webapp` 으로 받는다.
2. `cd /home/user/webapp && npm install && npm run db:migrate:local && npm run build`
3. 2-1 처럼 미리보기를 켠다.

### 2-3. 그다음
1. 대표님께 **§12 진행 상태**와 **§11 결정 남은 것**을 3~5줄로 보여 드린다(답이 없으면 【기본값】으로 진행).
2. **§10 단계 순서대로** 진행. 단계가 끝날 때마다 미리보기 주소·샌드박스 시험 결과를 보고하고, 이 문서의 **§12 진행 상태를 고친다.**

---

## 3. 호흡 프로그램 4가지 【논문】

> 원칙: **방법(코/입/허밍), 초, 한 판 길이, 세트 구성은 논문에 적힌 대로.** 논문에 초가 없는 경우만 【구현값】으로 정하고 이유를 적었다.
> 기존 뉴로메트릭 포켓명상의 「긴급 이완(4·0·6·2)」「집중 호흡(4·2·6·2)」은 근거 논문이 없어 **넣지 않는다.** 바디스캔·수면 명상(음성 3분)도 넣지 않는다(단순하게).

### 3-1. 프로그램 표

| id | 이름 | 근거 논문 | 한 숨(사이클) | 한 판 | 코/입 |
|---|---|---|---|---|---|
| `box` | 박스 호흡 | Balban 외, 2023 【논문】 | 들이쉬기 **4초** · 멈추기 **4초** · 내쉬기 **4초** · 멈추기 **4초** = **16초** | **5분** (끝까지 반복) | 가능하면 **모두 코로**(힘들면 입으로 바꿔도 됨) |
| `breathing_478` | 4-7-8 호흡 | Vierra 외, 2022 【논문】 | 들이쉬기 **4초** · 멈추기 **7초** · 내쉬기 **8초** = **19초** | **6번 = 1세트, 3세트**, 세트 사이 **1분 평소 호흡** → 19×18 + 60×2 = **462초(7분 42초)** | 시작 전 **입으로 「후~」 끝까지 내쉬기** → **입 다물고 코로 조용히** 들이쉬기 → 멈추기 → **입으로 「후~」** 내쉬기 |
| `bhramari` | 벌 호흡 | Nivethitha 외, 2017 【논문】 | **1분에 6번 = 10초**: 들이쉬기 4초 · 「흠~」 허밍 내쉬기 6초 (4:6 나누기는 【구현값】) | **5분** | **양쪽 콧구멍으로** 들이쉬고, 내쉴 때 **입을 다문 채 벌 소리「흠~」** |
| `sigh` | 한숨 호흡 (사이클릭 한숨) | Balban 외, 2023 【논문】 | 코로 들이쉬기 2초 → **코로 한 번 더 짧게** 1초 → **입으로 천천히 끝까지** 내쉬기 6초 = 9초 (초는 【구현값】) | **5분** | 두 번 들이쉬기는 **코**, 내쉬기는 **입**(원하면 모두 코로) |

### 3-2. 논문 원문 요약 (개발자가 확인한 내용)

**① Balban MY 외 (2023). Brief structured respiration practices enhance mood and reduce physiological arousal. *Cell Reports Medicine* 4(1):100895.** https://pmc.ncbi.nlm.nih.gov/articles/PMC9873947/
- 원격 무작위 대조 시험. **하루 한 번 5분, 28일.** 의자에 앉거나 누워서, **5분 타이머**를 맞추고 한다.
- **한숨 호흡(cyclic sighing):** 천천히 들이쉬고, 폐가 차면 **한 번 더 들이쉬어 끝까지 채운 뒤**(두 번째는 짧고 작아도 됨), **천천히 끝까지 내쉰다.** 들이쉬기는 코, 내쉬기는 입이 좋지만 모두 코로 해도 된다. → **논문은 초를 정하지 않았다(각자 속도).**
- **박스 호흡:** 들이쉬기·멈추기·내쉬기·멈추기를 **같은 길이로.** 길이는 「한 번 깊이 들이쉬고 최대한 천천히 내쉬는 데 걸린 시간(CO₂ 배출 시간)」으로 정한다: 0~20초 → **3~4초**, 25~45초 → 5~6초, 50~75초 이상 → 8~10초. 예시로 **4초·4초·4초·4초**를 든다. **힘들면 길이를 줄인다.** 가능하면 코로.
- 이 연구의 「빠른 과호흡(cyclic hyperventilation)」은 **넣지 않는다**(어르신 대상에 부적합).

**② Vierra J, Boonla O, Prasertsri P (2022). Effects of sleep deprivation and 4-7-8 breathing control on heart rate variability, blood pressure, blood glucose, and endothelial function in healthy young adults. *Physiological Reports* 10(13):e15389.** https://pmc.ncbi.nlm.nih.gov/articles/PMC9277512/
- 한 사이클: (1) 입술로 「후~」 소리 내며 **입으로 끝까지 내쉰다** (2) 입을 다물고 **코로 조용히 4까지 세며** 들이쉬고 **7초 멈춘다** (3) 다시 「후~」 하며 **입으로 8까지 세며** 내쉰다.
- **6사이클 = 1세트, 3세트, 세트 사이 1분 평소 호흡.** 누운 자세, 눈을 가볍게 감고, 조용한 방. 이때 호흡 속도는 **1분에 약 3번.**

**③ Nivethitha L 외 (2017). Heart Rate Variability Changes During and after the Practice of Bhramari Pranayama. *International Journal of Yoga* 10(2).** https://pmc.ncbi.nlm.nih.gov/articles/PMC5433120/
- **양쪽 콧구멍으로 들이쉬고, 내쉴 때 벌 소리(허밍)를 낸다. 1분에 6번, 5분.**
- 들이쉬기·내쉬기 각각의 초, 자세, 귀를 막는지는 **논문에 없다.** → 1분 6번(10초)은 지키고, 허밍 내쉬기를 길게 4:6 으로 나눈 것은 【구현값】. 귀 막기는 하지 않는다(단순하게).
- 이 논문에서는 **하는 동안 심박이 올랐다.** 그러므로 화면에 「바로 진정돼요」 같은 효과 문구를 쓰지 않는다.

**④ 배경(문구 근거용):** Zaccaro A 외 (2018). How Breath-Control Can Change Your Life: A Systematic Review on Psycho-Physiological Correlates of Slow Breathing. *Frontiers in Human Neuroscience* 12:353. — 「1분에 10번보다 느린 호흡」 연구 정리. 네 프로그램 모두 1분 10번 미만(박스 3.75번, 4-7-8 약 3.2번, 벌 6번, 한숨 약 6.7번).

### 3-3. 코드로 옮길 정의 (`src/meditation/programs.ts`, 클라이언트·서버 공용)

```ts
export type PhaseKind = 'in' | 'in2' | 'hold' | 'out' | 'hum' | 'hold2' | 'rest'
export interface Phase { kind: PhaseKind; ms: number; label: string; sub: string }
export interface Program {
  id: 'box' | 'breathing_478' | 'bhramari' | 'sigh'
  name: string; short: string
  cycle: Phase[]                 // 한 숨
  cyclesPerSet: number           // 세트 안 숨 수 (세트가 없으면 Infinity 대신 총 시간으로 끝)
  sets: number
  restBetweenSetsMs: number      // 세트 사이 평소 호흡
  totalMs: number                // 한 판 길이 (서버 완료 판정 기준)
  prep?: { label: string; sub: string }   // 시작 전 준비 동작
  source: string                 // 논문 표기 (화면 「근거 보기」)
}

export const PROGRAMS: Program[] = [
  { id: 'box', name: '박스 호흡', short: '4초씩 네모 모양으로',
    cycle: [
      { kind: 'in',    ms: 4000, label: '들이쉬기', sub: '코로 천천히' },
      { kind: 'hold',  ms: 4000, label: '멈추기',   sub: '그대로 잠깐' },
      { kind: 'out',   ms: 4000, label: '내쉬기',   sub: '코로 천천히' },
      { kind: 'hold2', ms: 4000, label: '멈추기',   sub: '숨을 비운 채 잠깐' },
    ],
    cyclesPerSet: 0, sets: 1, restBetweenSetsMs: 0, totalMs: 5 * 60_000,
    source: 'Balban 외, Cell Reports Medicine, 2023' },
  { id: 'breathing_478', name: '4-7-8 호흡', short: '4초 들이쉬고 7초 멈추고 8초 내쉬기',
    cycle: [
      { kind: 'in',   ms: 4000, label: '들이쉬기', sub: '입 다물고 코로 조용히' },
      { kind: 'hold', ms: 7000, label: '멈추기',   sub: '그대로 7초' },
      { kind: 'out',  ms: 8000, label: '내쉬기',   sub: '입으로 「후~」 길게' },
    ],
    cyclesPerSet: 6, sets: 3, restBetweenSetsMs: 60_000, totalMs: 19_000 * 18 + 60_000 * 2, // 462,000
    prep: { label: '먼저 내쉬기', sub: '입으로 「후~」 끝까지 내쉬세요' },
    source: 'Vierra 외, Physiological Reports, 2022' },
  { id: 'bhramari', name: '벌 호흡', short: '1분에 6번, 「흠~」 허밍',
    cycle: [
      { kind: 'in',  ms: 4000, label: '들이쉬기',  sub: '양쪽 코로' },
      { kind: 'hum', ms: 6000, label: '흠~',      sub: '입 다물고 벌 소리 내며 내쉬기' }, // 4:6 = 구현값
    ],
    cyclesPerSet: 0, sets: 1, restBetweenSetsMs: 0, totalMs: 5 * 60_000,
    source: 'Nivethitha 외, International Journal of Yoga, 2017' },
  { id: 'sigh', name: '한숨 호흡', short: '두 번 들이쉬고 길게 내쉬기',
    cycle: [
      { kind: 'in',  ms: 2000, label: '들이쉬기',     sub: '코로' },               // 구현값
      { kind: 'in2', ms: 1000, label: '한 번 더',     sub: '코로 짧게 끝까지' },     // 구현값
      { kind: 'out', ms: 6000, label: '길게 내쉬기',  sub: '입으로 천천히 끝까지' }, // 구현값
    ],
    cyclesPerSet: 0, sets: 1, restBetweenSetsMs: 0, totalMs: 5 * 60_000,
    source: 'Balban 외, Cell Reports Medicine, 2023' },
]
export const cycleMs = (p: Program) => p.cycle.reduce((a, x) => a + x.ms, 0)
```

> 순서(고르기 화면): 박스 → 한숨 → 벌 → 4-7-8. 처음 하는 분은 박스부터 권한다(멈춤 4초로 가장 고름).

---

## 4. 「함께」의 원리 — 서버 시계 하나로 모두 같은 숨

### 4-1. 방
- **호흡 프로그램 하나 = 방 하나.** (방 4개: `box`, `breathing_478`, `bhramari`, `sigh`)
- 방의 숨은 **끊임없이** 돌아간다. 아무도 없을 때도 시계상으로는 돌고 있다.

### 4-2. 지금 어느 숨인지 계산 (모든 기기 같은 공식)
```ts
export const EPOCH = Date.UTC(2026, 11, 14, 15, 0, 0)   // 2026-12-15 00:00 KST (고정, 바꾸지 말 것)
export function phaseAt(p: Program, serverNow: number) {
  const c = cycleMs(p)
  const t = ((serverNow - EPOCH) % c + c) % c           // 한 숨 안의 위치(ms)
  let acc = 0
  for (let i = 0; i < p.cycle.length; i++) {
    const ph = p.cycle[i]
    if (t < acc + ph.ms) return { index: i, phase: ph, into: t - acc, left: acc + ph.ms - t, cycleStart: serverNow - t }
    acc += ph.ms
  }
}
```
- 같은 방 사람은 `serverNow` 만 맞으면 **같은 단계·같은 초**를 본다. 서로 메시지를 주고받을 필요가 없다.

### 4-3. 기기 시계를 서버에 맞추기
- `GET /api/meditation/clock` → `{ now }` 를 **5번** 부르고, 왕복 시간(RTT)이 가장 짧은 값으로 `offset = now + RTT/2 − Date.now()` 를 정한다.
- 이후 `serverNow = Date.now() + offset`. 5초마다 오는 `beat` 응답의 `now` 로 조금씩 보정(급하게 바꾸지 않고 100ms 이하씩).
- 목표: 기기끼리 **0.2초 이내** 차이(시험 §9-3).

### 4-4. 들어오는 순간
- 「시작」을 누르면 **다음 한 숨의 처음(들이쉬기 시작)**부터 함께한다. 그때까지 「준비」 화면:
  - 4-7-8: 논문 첫 동작인 **「입으로 후~ 끝까지 내쉬세요」**를 보여 준다.
  - 그 외: 「편하게 앉아 어깨 힘을 빼세요 · n초 뒤 함께 시작해요」.
  - 다음 숨까지 3초도 안 남았으면 그다음 숨에서 시작(준비가 너무 짧지 않게).
- 내 「한 판」(5분 또는 7분 42초)은 **내가 시작한 숨부터** 센다. 다른 사람과 끝나는 시각은 달라도 된다.

### 4-5. 4-7-8 의 세트와 쉼
- 숨(19초)은 방 전체가 같다. **세트(6번)와 세트 사이 1분 평소 호흡은 각자** 센다.
- 내가 쉬는 1분 동안에도 화면의 다른 사람들은 계속 숨쉰다. 쉬는 사람의 얼굴은 흐리게 「쉬는 중」으로 보인다(§5-2 상태).
- 쉼이 끝나면 **다음 한 숨의 처음**에 다시 맞춰 들어간다(최대 19초 더 쉴 수 있음 — 1분 쉼 뒤에 붙는 「다시 준비」로 보여 준다). 그래서 내 실제 한 판은 462초에서 최대 38초 길어질 수 있다. **숨 수(6×3=18번)와 쉼(1분×2)은 논문 그대로 지켜진다.**

---

## 5. 사람 보이기 (출석)

### 5-1. 방식 — 1단계: 5초 출석 (D1)
- 함께 숨쉬기 화면에 있는 동안 **5초마다** `POST /api/meditation/beat` 를 보낸다. 응답으로 **같은 방 사람 목록**을 받는다(쓰기·읽기를 한 요청에).
- **15초 동안 출석이 없으면** 나간 것으로 본다. 페이지를 닫으면 `navigator.sendBeacon('/api/meditation/leave')` 로 바로 나간다.
- 숨 맞추기는 시계로 하므로 출석은 5초 늦어도 괜찮다(사람이 나타나는 데만 최대 5초).
- 부하: 1명당 1분에 12번. 동시 100명이면 1분에 1,200번 — D1 로 충분. 기존 전역 요청 제한(1분 100번)에 걸리지 않게 `beat` 는 제한 계산에서 빼거나 별도 한도(1분 30번)를 둔다.
- **2단계(나중, 사람이 많아지면):** Durable Object + WebSocket(별도 Worker) 으로 바꾼다. 화면·공식은 그대로.

### 5-2. 다른 사람에게 보이는 것
| 보임 | 안 보임 |
|---|---|
| 대화명(원브레인월드·뉴로메트릭 이름), 캐릭터 얼굴(`faceHtml`, 없으면 기존 동그라미 아바타), 상태(`준비 중` / `숨쉬는 중` / `쉬는 중`), 함께한 지 몇 분 | 회원 번호, 레벨, 점수, 기록, 이메일·전화 |

- 【기본값】 이름이 보인다. 설정에 **「이름 없이 함께하기」**(켜면 다른 사람에게 「명상 친구」 + 기본 동그라미로만 보임).

### 5-3. 들어오고 나갈 때 연출
- 새 사람 목록에 누가 생기면 **바로 그리지 않고, 다음 들이쉬기 시작 순간**에 그 자리로 천천히(1.2초) 나타난다 → 「같은 숨에 합류했다」는 느낌.
- 화면 위에 작은 알림 3초: **「○○님이 함께해요」** + 아주 작은 풍경 소리(소리 켜짐일 때). 연달아 여러 명이면 「○○님 외 2명이 함께해요」로 묶는다.
- 나갈 때는 알림 없이 3초에 걸쳐 흐려져 사라진다.
- 혼자일 때: 빈 방석 3개가 희미하게 보이고 아래에 「지금은 혼자 숨쉬고 있어요 · 누군가 들어오면 여기 함께 보여요」.
- 한 화면에 최대 **12명**(나 포함, 내가 항상 가운데 아래). 넘으면 「외 n명」.

---

## 6. 화면 (3개)

### 6-1. 공통
- 주소: `/games/meditation` (딥링크 `?program=box|breathing_478|bhramari|sigh` 는 고르기 없이 준비 화면으로).
- 색: 깊은 밤 남색~청록(`#0B1A2E` → `#12344A`), 동그라미는 부드러운 하늘·연노랑 빛. 트레이닝센터 메인과 같은 Pretendard, **글자 최소 18px, 단계 글 40px 이상, 버튼 높이 56px 이상**(어르신용).
- 상단 왼쪽 「‹ 트레이닝센터」(기존 나가기 창 `client/shell.ts` 규칙 따름), 하단 탭 없음.

### 6-2. ① 고르기
- 큰 카드 4장(한 줄에 1장). 카드: 이름, 한 줄 설명(`short`), 「5분」/「7분 42초」, 그리고 **「지금 n명이 함께 숨쉬고 있어요」**(0명이면 「먼저 시작해 보세요」).
  - 인원은 `GET /api/meditation/rooms`, 고르기 화면에 있는 동안 **10초마다** 새로 받는다.
- 카드 아래 작은 글씨 「근거: Balban 외, 2023」(누르면 §3-2 쉬운 요약 창).
- 맨 위 한 줄: 「오늘 n분 · 연속 n일」(기록 없으면 숨김).
- 처음 한 번만: 「멈추기가 불편하면 숨을 참지 말고 편하게 쉬세요. 어지러우면 바로 멈추세요.」 확인 창.

### 6-3. ② 함께 숨쉬기 (핵심)
```
┌─────────────────────────────┐
│ ‹ 그만하기     박스 호흡   함께 4명 │
│                             │
│          ( 동그라미 )          │  ← 들이쉬면 커지고, 멈추면 그대로, 내쉬면 작아짐
│           들이쉬기             │  ← 40px+
│            코로 천천히           │
│              3               │  ← 1,2,3,4 로 셈(논문: 마음속으로 세기)
│                             │
│   (얼굴)(얼굴)(얼굴)(나)(얼굴)    │  ← 함께하는 사람: 모두 같은 숨으로 은은하게 커졌다 작아짐
│   영희   철수  …    나          │
│                             │
│  ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬ │  ← 남은 시간 막대 + 「3분 12초 남음」
│  [ 소리 켜짐 ]                  │
└─────────────────────────────┘
```
- **동그라미 크기:** 들이쉬기 0.55→1.0(편안한 곡선), 멈추기 그대로, 내쉬기 1.0→0.55. 한숨 호흡은 들이쉬기 0.55→0.85, 한 번 더 0.85→1.0(빠르게), 내쉬기 →0.55. 벌 호흡 「흠~」 동안 동그라미 둘레에 **물결 원**이 퍼짐.
- **함께하는 사람 얼굴**도 같은 값으로 아주 조금(1.0~1.08) 커졌다 작아지고 빛남 — 컨테이너에 CSS 변수 `--breath` 하나를 매 프레임 넣고 모두 따라가게(성능).
- 4-7-8: 아래에 「2세트 · 4번째 숨」. 세트 사이: 동그라미 멈추고 「평소처럼 편하게 숨쉬세요 · 0:42」, 내 얼굴은 「쉬는 중」.
- **일시정지 버튼은 없다**(함께하는 방이라). 「그만하기」를 누르면 「지금 그만할까요?」 → 예: 마침 화면(완료 아님 표시).
- 앱을 내려 다른 화면에 갔다가: **30초 이내**에 돌아오면 그대로 이어짐(숨은 시계로 계속 돌았으므로 바로 맞음). **30초가 넘으면** 「다시 함께하기」 버튼 화면(그 판은 그만큼만 기록).
- 화면 꺼짐 막기: `navigator.wakeLock.request('screen')`(안 되는 기기는 그대로 둠, 처음에 「화면이 꺼지지 않게 해 주세요」 안내 1회).
- 소리 켜짐/꺼짐은 기억(`localStorage pm:sound`).

### 6-4. ③ 마침
- 큰 글씨 「잘하셨어요」, 아래 「박스 호흡 5분 · 오늘 함께한 분 3명」.
- 한 줄: 「오늘 8분 · 연속 3일」.
- 함께한 사람 얼굴 줄(최대 6명) + 「함께해 주셔서 고마워요」.
- 보상이 있으면 기존 공통 보상 알림창(`client/rewards.ts`) 그대로.
- 버튼 2개: **「한 번 더」**(같은 방 준비 화면) / **「끝내기」**(고르기).
- 완료가 아니면 「3분 함께했어요」처럼 한 시간만 보여 준다(실패 표현 금지).

### 6-5. 소리
| 때 | 소리 | 파일 |
|---|---|---|
| 들이쉬기 시작(in) | 맑은 작은 종 | `/static/meditation/bell_in.mp3` — 불사의 문 `gate/public/assets/sfx_chime.mp3` 를 다듬어 사용 |
| 내쉬기 시작(out, hum) | 낮은 종 | `bell_out.mp3` — `sfx_bell.mp3` 를 낮게·짧게 |
| 멈추기·한 번 더 | 없음(조용히) | — |
| 누군가 들어옴 | 아주 작은 풍경 | `join.mp3` — `sfx_lotus.mp3` 짧게 |
| 마침 | 목탁 한 번 | `done.mp3` — `sfx_moktak.mp3` |
- 【기본값】 **음성 안내는 처음 2번의 숨에만**(「코로 들이쉬고」「멈추고」「입으로 후~ 내쉬고」「흠~」「한 번 더」), 그 뒤는 종소리만. 음성 파일은 §10 3단계에서 **만들기 전 대표님께 알리고** ElevenLabs/MiniMax 로 생성(차분한 여성 목소리, 한 문장씩 mp3). 음성이 없어도 1~2단계는 진행 가능.
- iOS: 「시작」 누를 때 오디오 잠금 해제(기존 `client/audio.ts` 방식). 안드로이드는 단계 바뀔 때 짧은 진동 옵션(기존 `client/haptics.ts`).
- 다른 사람의 소리는 절대 들리지 않는다(마이크 사용 없음).

### 6-6. 접근성·안전
- `prefers-reduced-motion`: 동그라미 크기 변화만 남기고 물결·얼굴 빛남·나타남 효과 끔.
- 소리를 꺼도 글과 동그라미만으로 따라 할 수 있어야 함. 눈을 감고 할 사람은 소리를 켜면 종으로 따라 할 수 있어야 함.
- 화면 하단 작은 글씨: 「숨 참기가 불편하면 참지 말고 편하게 쉬세요. 의학적 진단·치료를 대신하지 않습니다.」

---

## 7. 데이터·API

### 7-1. 마이그레이션 `migrations/0010_meditation.sql`
```sql
-- 포켓명상: 한 판 기록
CREATE TABLE IF NOT EXISTS meditation_sessions (
  id TEXT PRIMARY KEY,                 -- randomToken
  user_id INTEGER NOT NULL,
  program TEXT NOT NULL,               -- box | breathing_478 | bhramari | sigh
  started_at INTEGER NOT NULL,         -- 서버 시각(ms): 함께 시작한 숨의 처음
  last_beat INTEGER NOT NULL,
  beats INTEGER NOT NULL DEFAULT 0,
  ended_at INTEGER,
  sec INTEGER,                         -- 실제 함께한 초 (서버 계산)
  completed INTEGER NOT NULL DEFAULT 0,
  max_together INTEGER NOT NULL DEFAULT 1,   -- 그 판에서 가장 많이 함께한 인원(나 포함)
  together_ids TEXT,                   -- 함께한 user_id JSON (최대 30, 마침 화면용)
  status TEXT NOT NULL DEFAULT 'open', -- open | done | left
  day TEXT, week TEXT, month TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_ms_user ON meditation_sessions(user_id, day);

-- 포켓명상: 지금 방에 있는 사람 (회원당 1행)
CREATE TABLE IF NOT EXISTS meditation_presence (
  user_id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  program TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'breathing',  -- preparing | breathing | resting
  anon INTEGER NOT NULL DEFAULT 0,          -- 이름 없이 함께하기
  joined_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mp_room ON meditation_presence(program, last_seen);
```

### 7-2. API (`src/server/meditation-api.ts`, `api.route('/meditation', meditationApi)`, 모두 로그인 필요)

| 요청 | 하는 일 | 응답 |
|---|---|---|
| `GET /api/meditation/clock` | 서버 시각 | `{ now }` |
| `GET /api/meditation/rooms` | 방별 인원(15초 안 출석) | `{ now, rooms: { box: 3, breathing_478: 0, bhramari: 1, sigh: 0 } }` |
| `POST /api/meditation/start` `{ program, anon }` | 프로그램 확인 → 다음 숨 처음 시각 계산(3초 미만이면 그다음) → 세션·출석 행 만듦(이전 열린 세션은 `left`) | `{ sessionId, startAt, now, program }` |
| `POST /api/meditation/beat` `{ sessionId, state }` | 출석 갱신, `beats+1`, 방 사람 목록, `max_together`·`together_ids` 갱신. 가끔(1/50) 1시간 지난 출석 행 지우기 | `{ now, people: [{ uid, nick, charId, avatar, state, since, me }], count }` (`uid` 는 화면용 임시 번호 — 세션마다 바뀌는 해시, 실제 회원 번호 아님) |
| `POST /api/meditation/leave` `{ sessionId }` | 출석 행 지우기(`sendBeacon` 용, 본문 text/plain 도 받기) | `{ ok: true }` |
| `POST /api/meditation/finish` `{ sessionId, stoppedEarly }` | **서버가 판정**: `sec = min(now, last_beat+5s) − started_at`. 완료 = `sec ≥ totalMs×0.95 − 5초` **그리고** `beats ≥ (sec/5)×0.6`. 출석 행 지우기. 완료면 보상(§7-3) | `{ completed, sec, together, togetherFaces: [...최대 6], today: { min, sessions }, streak, rewards, credits }` |
| `GET /api/meditation/me` | 오늘 분, 연속 일수, 최근 14일 분(달력용), 총 횟수 | `{ todayMin, streak, days: [{ day, min }], total }` |

- 프로그램 id 는 `PROGRAMS` 에 있는 것만. 숫자는 서버가 계산(클라이언트가 보낸 시간·완료를 믿지 않는다).
- 연속 일수: 완료한 판이 있는 KST 날짜가 오늘(또는 어제)부터 끊김 없이 이어진 수.
- 같은 사람이 두 기기에서 열면 나중 것만 출석(회원당 1행).
- 손님(`MEMBERS_ONLY`) 처리는 기존 `api.use` 가 이미 함.

### 7-3. 보상 【기본값】
- 새 보상 금액은 만들지 않는다. **완료한 판**이 있으면 기존 공통 **「오늘의 첫 훈련」(`awardDailyFirst`, 10, 하루 1번 — 다른 게임과 공유)** 만 적용한다.
- 레벨 경험치(XP) 없음, **순위·종합 순위에 넣지 않음**(메인 순위 탭의 게임 고르기에서 `meditation` 은 빠지게).
- 대표님이 「보상 없음」을 고르면 `finish` 의 보상 호출만 끈다.

---

## 8. 파일 구성 (만들 것 / 고칠 것)

| 파일 | 내용 |
|---|---|
| `src/meditation/programs.ts` (신규) | §3-3 정의, `cycleMs`, `phaseAt`, `EPOCH`, `nextCycleStart(p, now, minLeadMs=3000)` |
| `src/meditation/page.ts` (신규) | HTML 껍데기(다른 게임 page.ts 처럼 `INAPP_SCRIPT`, `?v=BUILD_ID`) |
| `src/server/meditation-api.ts` (신규) | §7-2 |
| `src/server/api.ts` | `api.route('/meditation', meditationApi)`, `beat` 요청 제한 예외 |
| `src/index.tsx` | `/games/meditation` (+ `/games/meditation/`, `/meditation` 301) |
| `client/meditation/main.ts` | 화면 전환·시작·마침 |
| `client/meditation/clock.ts` | §4-3 시계 맞추기 |
| `client/meditation/room.ts` | 출석·사람 목록·들어옴 연출 대기열(다음 들숨에 등장) |
| `client/meditation/breath.ts` | rAF 루프: `phaseAt` → 동그라미·글·셈·`--breath`·소리 신호 |
| `client/meditation/sound.ts` | 종·음성 재생(미리 받아 두기, 소리 끄기) |
| `public/static/meditation.css`, `public/static/meditation/*.mp3` | 화면·소리 |
| `scripts/build-client.mjs` | 진입점 `meditation: 'client/meditation/main.ts'` |
| `public/sw.js` + `src/inapp.ts` | SHELL 에 `/games/meditation`, `/static/meditation.css`, `/static/meditation.js` 추가, 캐시 버전 올림(`bt-portal-v19`) |
| `src/portal/games.ts` · `store.ts` · `art.ts` | 메인에 「포켓명상」 추가(`status: 'live'`, `path: '/games/meditation'`, 아이콘). 배너 문구는 **「지금 n명이 함께 숨쉬고 있어요」**(메인에서 `/api/meditation/rooms` 합계, 0명이면 「함께 숨쉬는 명상 방」) |
| `client/portal.ts` | 순위 탭 게임 고르기에서 `meditation` 제외, 배너 인원 표시 |
| `migrations/0010_meditation.sql` | §7-1 |
| `docs/API.md`, `README.md` | API·기능 기록 |

> 메인 배너 그림이 필요하다(미리보기 화면 대신 그림이 꽉 찬 배너 `art`). 3단계에서 **만들기 전 대표님께 알리고** 이미지 생성(밤 산사 마루에 여러 사람이 둘러앉아 명상, 가운데 은은한 빛, 세로 9:10).

---

## 9. 시험

### 9-1. 단위 시험 `tests/meditation.test.ts` (vitest)
- **논문 값 불변 시험**: 박스 4·4·4·4 / 5분, 4-7-8 4·7·8 / 6번×3세트 / 쉼 60초 / 462,000ms, 벌 한 숨 10,000ms(1분 6번) / 5분, 한숨 두 번 들이쉬기(코)+내쉬기(입) / 5분. 값이 바뀌면 실패.
- `phaseAt`: 경계값(0, 단계 끝 −1ms, 한 숨 끝), 음수 시간, 아주 큰 시간.
- `nextCycleStart`: 3초 미만 남았을 때 그다음 숨.
- 4-7-8 세트 진행 계산(6번째 숨 뒤 60초 쉼 → 다음 숨 처음에 다시 들어감, 숨 수 18번 보장).
- 완료 판정·연속 일수(자정 KST 경계, 어제까지 이어짐, 끊김).

### 9-2. API 통합 시험 `tests/meditation-api.int.test.ts`
- 로그인 없음 401, 없는 프로그램 400, 남의 세션 403.
- 두 회원이 같은 방 → 서로 목록에 보임, 다른 방 → 안 보임, 15초 지나면 사라짐, `leave` 즉시 사라짐.
- 응답에 회원 번호·이메일 등이 없음(`uid` 는 임시값), `anon` 이면 이름이 「명상 친구」.
- 너무 일찍 `finish` → `completed:false`, 출석이 너무 적음 → `completed:false`, 정상 → `completed:true` + 「오늘의 첫 훈련」 1번만.
- 같은 사람 두 기기 → 나중 세션만 출석.

### 9-3. 화면 시험 `tests/meditation-e2e.mjs` (Playwright, 모의 기기 iPhone 13·SE 320px·Pixel 7)
- **두 사람 시험(핵심):** 브라우저 두 개로 다른 회원 로그인 → A 먼저 시작 → B 시작 → **6초 안에 A 화면에 B 얼굴**, B 화면에 A 얼굴. B 얼굴은 **들이쉬기 시작 순간**에 나타남.
- 두 화면의 단계 글·동그라미 크기를 같은 순간 찍어 비교 → **단계 같고 시간 차 0.2초 이내.**
- 혼자일 때 빈 방석 안내, 고르기 카드의 「지금 n명」이 바뀜.
- 4-7-8 시험용 빠른 시계(`?speed=20`, 개발 미리보기 전용, 운영에서는 무시)로 세트·쉼·마침 흐름 확인.
- 가로 넘침 없음, 글자 18px 이상, JS 오류 0, `prefers-reduced-motion` 에서 물결 없음.
- 기존 회귀: `tests/portal-e2e.mjs`(메인 게임 수 기대값 8 → 9 로 수정), `tests/_bannerauto.mjs`.

### 9-4. 실기기 확인 (대표님 몫 — 샌드박스에서 PASS 라고 쓰지 말 것)
- **휴대폰 2대**(아이폰·안드로이드)로 같은 방 → 서로 보이는지, 숨이 같이 가는지(눈으로).
- 소리: 종 타이밍, 무음 모드, 이어폰. 화면 꺼짐 막기. 앱 전환 후 복귀. 원브레인월드 앱 안(iframe)에서.

---

## 10. 진행 순서

| 단계 | 내용 | 끝났다는 기준 |
|---|---|---|
| **1** | `programs.ts` + 단위 시험, 혼자 숨쉬기 화면(서버 시계만), 고르기·마침 화면 뼈대 | 미리보기에서 4가지 따라 하기 가능, 단위 시험 통과 |
| **2** | 마이그레이션·API·출석, 함께 보이기·들어옴 연출, API 통합 시험, 두 사람 화면 시험 | 두 사람 시험 통과(샌드박스) |
| **3** | 소리(종 다듬기), 음성·배너 그림 생성(**대표님께 먼저 알림**), 기록(오늘·연속), 메인 등록·배너 인원 | 메인에서 들어가 끝까지 됨, 회귀 시험 통과 |
| **4** | 대표님 미리보기 확인 → **승인 후** `db:migrate:prod` + 운영 배포 → 운영 확인 | 운영 주소 확인 + 대표님 실기기 2대 확인 |
| 나중 | 뉴로메트릭 앱 「포켓 명상」 타일·센터 패드에서 입장권으로 열기, 사람이 많아지면 Durable Object, 박스 호흡 5~6초·8~10초 방(논문의 CO₂ 시험) | 대표님 요청 시 |

---

## 11. 대표님 결정 남은 것 (답이 없으면 【기본값】으로 진행)

| 번호 | 질문 | 【기본값】 |
|---|---|---|
| 1 | 한숨 호흡(2초+1초+6초)·벌 호흡(4초+6초 나누기)은 논문에 초가 없어 정한 값인데 괜찮은지. 안 되면 **두 가지는 빼고** 박스·4-7-8 만 | 정한 값으로 넣음 |
| 2 | 보상 | 기존 「오늘의 첫 훈련」만(새 금액 없음) |
| 3 | 다른 사람에게 이름 보이기 | 보임(「이름 없이 함께하기」 선택 가능) |
| 4 | 음성 안내 | 처음 2번의 숨만 음성, 그 뒤 종소리 |
| 5 | 이름 | 「포켓명상」 (부제 「함께 숨쉬기」) |

---

## 12. 진행 상태 (개발하면서 반드시 고칠 것)

| 날짜 | 단계 | 내용 | 샌드박스 | 실기기 |
|---|---|---|---|---|
| 2026-12-14 | 0 | 최종 개발문서 작성(이 문서), 참고 지시문 `docs/pocket-meditation-old-spec.md` 저장 | — | — |
| 2026-12-14 | 1 | `programs.ts`(호흡 4가지·`phaseAt`·`nextCycleStart`·세트 일정)·`rules.ts`, 단위 시험 29개(논문 값 불변 포함), 고르기·숨쉬기·마침 화면 | 단위 29/29 통과 | 미확인 |
| 2026-12-14 | 2 | `0010_meditation.sql`, `meditation-api.ts`(clock·rooms·start·beat·leave·finish·me), 출석·함께 보이기·합류 연출(다음 들숨), API 통합 시험 11개, 두 사람 화면 시험 | API 11/11, 화면 시험 iPhone 13·SE·Pixel 7 각 38/38 (모의 기기) | 미확인 |
| 2026-12-14 | 3(일부) | 종소리 4종(불사의 문 소리 다듬음), 오늘·연속 기록, 메인 등록(목록·배너·배너 인원)·순위 제외, 서비스워커 v19, 회귀 시험 | portal-e2e 61/61(게임 수 8→9), 기존 단위 시험 통과 | 미확인 |

**현재 운영 메인 상태(2026-12-14):** 게임 5개 + 불사의 문(준비 중) 배너, 배너는 열 때·열린 동안 5초마다 무작위, 서비스워커 `bt-portal-v18`, 운영 배포 `a848dd05`. 메인 개선안 A·B·C 는 채택 안 함(기존 디자인 유지).

**남은 일(단계 3·4):** ① 음성 안내(처음 2번의 숨) — 만들기 전 대표님께 알림 ② 메인 배너 그림(지금은 임시 SVG) — 만들기 전 대표님께 알림 ③ 대표님 미리보기 확인 → 승인 후 `db:migrate:prod` + 운영 배포 ④ 휴대폰 2대 실기기 확인(§9-4). 운영 배포는 아직 하지 않았다.
