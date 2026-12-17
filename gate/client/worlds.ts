// v26 열 개의 세계(원본 지시서 §5). 지금은 「바탕」 단계: 모든 세계가 제1세계의 길(숲길 6구역 → 일주문 → 경내 → 천왕문)을
// 같이 쓰고, 세계마다 색·안개·날씨·구역 이름·문지기·물음만 다르다. 세계 전용 그림·지형·이동 방식은 다음 단계에서 하나씩 바꾼다.
// 색은 장면(canvas)에 CSS filter 를 입혀서 바꾼다(그림을 새로 받지 않아도 되고, 화질 「낮음」에서는 날씨 효과를 끈다).

export type Fx = 'none' | 'mist' | 'lake' | 'sand' | 'cave' | 'cloud' | 'snow' | 'petals' | 'warm' | 'gold'
export interface Zone2 { name: string; sub: string }
export interface WorldDef {
  name: string; keeper: string; col: string; sub: string
  /** 제1관문 이름(세계마다), 제2관문은 모든 세계 천왕문 */
  gate: string
  /** 장면에 입힐 색(CSS filter). 제1세계는 없음 */
  filter: string
  /** 세계 그림(wartN)이 있을 때의 색(나무·소품은 이미 그 세계 색이라 땅·하늘만 맞추도록 더 약하게) */
  artFilter?: string
  fx: Fx
  /** 일주문 앞까지 6구역 + 경내 4구역 = 10개 이름 */
  zones: [string, string][]
}

export const WORLDS: WorldDef[] = [
  { name: '알아차림의 숲', keeper: '지혜로운 노스님', col: '#5f9a4e', sub: '소나무·대나무 숲, 꽃길, 계곡, 천불암', gate: '천불암', filter: '', fx: 'none', zones: [] },
  { name: '감정의 계곡', keeper: '명상 지도 스님', col: '#4c9c97', sub: '폭포, 맑은 강, 징검다리, 물안개', gate: '계곡의 문',
    filter: 'hue-rotate(32deg) saturate(1.15) brightness(1.02) contrast(1.03)', artFilter: 'hue-rotate(18deg) saturate(1.05)', fx: 'mist',
    zones: [['물안개 들머리', '계곡 물소리가 가까워집니다'], ['물보라 꽃길', '바람에 물방울이 반짝입니다'], ['맑은 강', '흔들리는 다리를 건넙니다'],
      ['폭포 옆 대숲', '떨어지는 물소리가 마음을 흔듭니다'], ['물가 쉼터', '흐르는 물처럼 감정도 흘려보냅니다'], ['계곡의 문 가는 길', '물안개 너머로 문이 보입니다'],
      ['젖은 전나무 길', '촉촉한 숲 냄새가 납니다'], ['고요한 소', '물이 잔잔해집니다'], ['이끼 돌계단', '미끄러우니 천천히 오릅니다'], ['계곡 절 마당', '물소리 가운데 고요가 있습니다']] },
  { name: '기억의 호수', keeper: '기억과 지혜를 연구하는 스님', col: '#4f7fb8', sub: '연꽃 호수, 작은 섬, 선착장, 물새', gate: '호수의 문',
    filter: 'hue-rotate(62deg) saturate(0.9) brightness(1.06) contrast(0.96)', artFilter: 'hue-rotate(35deg) saturate(0.95) brightness(1.04)', fx: 'lake',
    zones: [['호숫가 길', '물에 비친 하늘이 고요합니다'], ['연꽃 길', '연잎 위로 이슬이 구릅니다'], ['선착장 다리', '물새가 날아오릅니다'],
      ['갈대숲', '바람이 지난 일을 속삭입니다'], ['작은 섬 쉼터', '잊었던 것이 떠오릅니다'], ['호수의 문 가는 길', '물 위로 문이 비칩니다'],
      ['물안개 숲길', '기억처럼 흐릿한 길'], ['연못 가운데 돌길', '한 걸음씩 되새기며'], ['돌계단', '천천히 떠올리며 오릅니다'], ['호수 절 마당', '맑은 물처럼 마음이 비칩니다']] },
  { name: '집착의 사막', keeper: '집착을 내려놓는 수행을 가르치는 스님', col: '#c79a52', sub: '모래언덕, 오아시스, 신기루, 황금빛 노을', gate: '사막의 문',
    filter: 'sepia(0.75) saturate(1.45) hue-rotate(-14deg) brightness(1.06) contrast(1.02)', artFilter: 'sepia(0.5) saturate(1.25) hue-rotate(-10deg) brightness(1.04)', fx: 'sand',
    zones: [['모래언덕 들머리', '발밑에서 모래가 사각거립니다'], ['신기루 길', '반짝이는 것이 다 물은 아닙니다'], ['오아시스', '목마름을 잠시 내려놓습니다'],
      ['모래바람 골짜기', '붙잡을수록 모래는 흘러내립니다'], ['고대 유적 쉼터', '오래된 돌이 말없이 서 있습니다'], ['사막의 문 가는 길', '노을 속에 문이 보입니다'],
      ['마른 나무 길', '가진 것을 하나씩 내려놓습니다'], ['작은 샘', '조금으로도 충분합니다'], ['모래 돌계단', '가볍게 오릅니다'], ['사막 절 마당', '빈손이 가장 가볍습니다']] },
  { name: '무명의 동굴', keeper: '문수보살을 모티브로 한 지혜의 문지기', col: '#6c5a8e', sub: '수정, 등불, 지하 호수, 여러 갈래 통로', gate: '동굴의 문',
    filter: 'brightness(0.62) saturate(0.75) hue-rotate(205deg) contrast(1.12)', fx: 'cave',
    zones: [['동굴 입구', '빛이 점점 멀어집니다'], ['수정 길', '희미한 빛이 벽에서 반짝입니다'], ['지하 강', '보이지 않는 물소리를 따라갑니다'],
      ['갈림길', '어느 길이 맞는지 잘 살핍니다'], ['등불 쉼터', '작은 빛 하나로도 충분합니다'], ['동굴의 문 가는 길', '저 끝에 빛이 새어 나옵니다'],
      ['종유석 길', '착각은 그림자처럼 따라옵니다'], ['지하 호수', '어둠 속 물이 거울이 됩니다'], ['돌계단', '빛을 향해 오릅니다'], ['빛의 마당', '밝음이 돌아옵니다']] },
  { name: '연기의 산맥', keeper: '불교 교학에 정통한 스님', col: '#8c6a4a', sub: '단풍 든 산맥, 구름다리, 산속 사찰, 긴 돌계단', gate: '산맥의 문',
    filter: 'sepia(0.35) saturate(1.5) hue-rotate(-28deg) contrast(1.05)', artFilter: 'sepia(0.25) saturate(1.25) hue-rotate(-16deg)', fx: 'cloud',
    zones: [['산기슭', '모든 길은 이어져 있습니다'], ['진달래 능선', '꽃 하나도 많은 것에 기대어 핍니다'], ['구름다리', '구름 위를 건넙니다'],
      ['바람 고개', '바람이 산과 숲을 잇습니다'], ['산마루 쉼터', '산 아래 마을이 보입니다'], ['산맥의 문 가는 길', '구름 사이로 문이 보입니다'],
      ['구름 숲길', '이것이 있어 저것이 있습니다'], ['높은 못', '하늘이 물에 담깁니다'], ['긴 돌계단', '한 계단이 다음 계단을 부릅니다'], ['산사 마당', '모든 것이 서로 기대어 있습니다']] },
  { name: '고요의 설산', keeper: '깊은 명상을 수행하는 스님', col: '#9fb6cc', sub: '눈 덮인 산, 얼어붙은 호수, 소나무, 작은 암자', gate: '설산의 문',
    filter: 'grayscale(0.88) brightness(1.36) contrast(0.86)', artFilter: 'grayscale(0.75) brightness(1.3) contrast(0.9)', fx: 'snow',
    zones: [['눈길 들머리', '발자국 소리마저 고요합니다'], ['눈꽃 길', '나뭇가지에 눈꽃이 피었습니다'], ['얼어붙은 강', '얼음 아래로 물이 흐릅니다'],
      ['설송 숲', '눈 쌓인 소나무 사이로'], ['작은 암자 쉼터', '따뜻한 등불이 기다립니다'], ['설산의 문 가는 길', '하얀 고요 너머 문이 보입니다'],
      ['눈 덮인 전나무 길', '숨이 하얗게 피어오릅니다'], ['언 연못', '마음이 거울처럼 맑습니다'], ['눈 계단', '미끄러우니 천천히'], ['설산 절 마당', '깊은 고요에 듭니다']] },
  { name: '자비의 정원', keeper: '관세음보살을 모티브로 한 자비의 문지기', col: '#c77f9a', sub: '꽃길, 연꽃 연못, 나비, 작은 동물', gate: '정원의 문',
    filter: 'saturate(1.4) hue-rotate(-22deg) brightness(1.07)', artFilter: 'saturate(1.15) hue-rotate(-8deg) brightness(1.04)', fx: 'petals',
    zones: [['정원 들머리', '꽃향기가 반겨 줍니다'], ['꽃비 길', '꽃잎이 축복처럼 내립니다'], ['연꽃 개울', '작은 생명들이 물을 마십니다'],
      ['나비 숲', '나비가 길을 안내합니다'], ['돌봄의 쉼터', '지친 이에게 자리를 내어 줍니다'], ['정원의 문 가는 길', '꽃 사이로 문이 보입니다'],
      ['동백 길', '따뜻한 마음이 피어납니다'], ['연꽃 연못', '모두가 행복하기를'], ['꽃 돌계단', '함께 오르면 가볍습니다'], ['자비의 마당', '마음이 넓어집니다']] },
  { name: '지혜의 성', keeper: '보현보살을 모티브로 한 실천의 문지기', col: '#a8803a', sub: '전통 사찰, 경전 도서관, 거대한 범종, 돌담길', gate: '성의 문',
    filter: 'sepia(0.4) saturate(1.25) hue-rotate(-12deg) brightness(0.94) contrast(1.1)', artFilter: 'sepia(0.25) saturate(1.1) hue-rotate(-6deg) contrast(1.06)', fx: 'warm',
    zones: [['돌담길', '오래된 돌담이 길을 이끕니다'], ['배롱나무 길', '붉은 꽃이 여름을 지킵니다'], ['범종 다리', '멀리서 종소리가 울립니다'],
      ['경전 숲', '바람이 경전을 넘깁니다'], ['도서관 쉼터', '배운 것을 되새깁니다'], ['성의 문 가는 길', '웅장한 문이 보입니다'],
      ['회랑 길', '아는 것을 행합니다'], ['연지', '바른 견해가 맑게 비칩니다'], ['큰 돌계단', '팔정도를 한 걸음씩'], ['성 안 마당', '지혜가 실천이 됩니다']] },
  { name: '불사의 문', keeper: '부처님의 가르침과 지혜를 상징하는 존재', col: '#d9b45a', sub: '구름 위의 길, 황금빛 여명, 하늘 연꽃 연못, 학', gate: '불사의 문',
    filter: 'sepia(0.62) saturate(1.5) brightness(1.2) hue-rotate(-8deg) contrast(0.92)', artFilter: 'sepia(0.45) saturate(1.3) brightness(1.15) contrast(0.95)', fx: 'gold',
    zones: [['구름 위의 길', '발밑으로 구름이 흐릅니다'], ['여명의 꽃길', '황금빛이 꽃잎에 번집니다'], ['하늘 강', '빛의 다리를 건넙니다'],
      ['학의 숲', '학이 천천히 날아오릅니다'], ['하늘 연꽃 쉼터', '모든 여정을 돌아봅니다'], ['불사의 문 가는 길', '마지막 문이 빛납니다'],
      ['빛의 숲길', '두려움이 사라집니다'], ['하늘 연못', '마음이 고요히 빛납니다'], ['마지막 계단', '한 걸음, 또 한 걸음'], ['불사의 마당', '새로운 세계가 열립니다']] },
]
export const WORLD_N = WORLDS.length

/** v27.1 세계마다 다른 문지기(혜화 님: 노스님·걸인 등 한국 정서, 불교 중심). id = 그림 이름(kbow_{id}.webp), h = 키(m).
 *  그림이 아직 없으면 제1세계 도인 그림으로 서 있고 이름만 바뀐다. 천왕문 큰스님은 모든 세계 같음 */
export interface KeeperDef { id: string; short: string; h: number }
export const KEEPERS: KeeperDef[] = [
  { id: 'oldmonk', short: '노스님', h: 1.74 },
  { id: 'wanderer', short: '탁발 스님', h: 1.76 },
  { id: 'nun', short: '비구니 스님', h: 1.66 },
  { id: 'beggar', short: '걸인 노인', h: 1.68 },
  { id: 'lantern', short: '등불 든 학승', h: 1.74 },
  { id: 'woodcutter', short: '나무꾼 노인', h: 1.7 },
  { id: 'danho', short: '단호스님', h: 1.7 },   // 혜화 님: 허름한 승복에 늘 웃는 통통한 선 수행자(선방 노스님 그림 seonmonk 은 남겨 둠)
  { id: 'bosal', short: '보살 할머니', h: 1.58 },
  { id: 'gangbaek', short: '강백 스님', h: 1.76 },
  { id: 'seonsa', short: '큰 선사', h: 1.8 },
]

const CUR = 'gow.world', OPEN = 'gow.open'
const num = (k: string, d: number) => { const v = Number(localStorage.getItem(k)); return Number.isInteger(v) && v >= 1 && v <= WORLD_N ? v : d }
/** 열린 세계 수(1 = 제1세계만) */
export const openCount = () => num(OPEN, 1)
/** 지금 고른 세계(1부터). 열리지 않은 세계는 고를 수 없다 */
export const currentWorld = () => Math.min(num(CUR, 1), openCount())
export function setWorld(n: number) { if (n >= 1 && n <= openCount()) localStorage.setItem(CUR, String(n)) }
/** 세계 n 의 여정을 마치면 다음 세계가 열린다. 새로 열렸으면 true */
export function unlockAfter(n: number) {
  if (n >= WORLD_N || n < openCount()) return false
  localStorage.setItem(OPEN, String(n + 1)); return true
}
/** v34 서버에 저장된 열린 세계 수가 더 크면 이 기기에도 연다(다른 기기·브라우저에서 마친 세계) */
export function raiseOpen(n: number | undefined) {
  if (!n || !Number.isInteger(n)) return false
  const v = Math.min(WORLD_N, n)
  if (v <= openCount()) return false
  localStorage.setItem(OPEN, String(v)); return true
}
/** 「는/은」「로/으로」 고르기(받침) */
export const josa = (w: string, a: string, b: string) => {
  const c = w.charCodeAt(w.length - 1) - 0xac00
  if (c < 0 || c > 11171) return a
  const j = c % 28
  if (a === '로') return j === 0 || j === 8 ? '로' : '으로'
  return j ? b : a
}
