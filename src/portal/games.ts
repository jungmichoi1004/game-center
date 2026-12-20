/**
 * BRAIN TOUCH game registry — single source of truth for the portal
 * (server-rendered main page + client detail sheets).
 *
 * To add a game: append an entry here, add its thumbnail to art.ts and
 * (when it is playable) set status 'live' + path.
 */
export type AbilityId = 'memory' | 'focus' | 'think' | 'speed'

export interface Ability {
  id: AbilityId
  label: string
  color: string
  /** inline SVG inner markup (24×24 viewBox, stroke icon) */
  icon: string
}

export const ABILITIES: Ability[] = [
  { id: 'memory', label: '기억력', color: '#3A74E6', icon: '<rect x="4" y="5" width="7" height="10" rx="2"/><rect x="13" y="9" width="7" height="10" rx="2"/>' },
  { id: 'focus', label: '집중력', color: '#1A9BB3', icon: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>' },
  { id: 'think', label: '사고력', color: '#6D45D9', icon: '<path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5"/>' },
  { id: 'speed', label: '순발력', color: '#E0803A', icon: '<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>' },
]

export interface GameInfo {
  id: string
  name: string
  ko: string
  tagline: string
  desc: string
  howTo: string[]
  features: string[]
  abilities: AbilityId[]
  time: string
  status: 'live' | 'soon'
  path?: string
  featured: boolean
  /** slide background gradient */
  bg: [string, string]
}

export const GAMES: GameInfo[] = [
  {
    id: 'blockflow',
    name: 'BLOCK FLOW',
    ko: '블록 플로우',
    tagline: '블록 퍼즐',
    desc: '세 개의 블록을 8×8 판에 배치해 가로·세로 줄을 완성하세요. 시간제한 없이 내 속도로 즐기는 차분한 퍼즐입니다.',
    howTo: [
      '아래의 블록을 손가락으로 끌어 판 위에 놓아요',
      '가로나 세로 한 줄을 채우면 블록이 사라져요',
      '연달아 줄을 지우면 콤보 점수가 올라가요',
      '놓을 곳이 없으면 훈련이 끝나요',
    ],
    features: ['FLOW · 데일리 챌린지 · 연습 모드', '일간·주간·월간 랭킹', '데일리 미션 · 레벨'],
    abilities: ['think', 'focus'],
    time: '5~10분',
    status: 'live',
    path: '/games/block-flow',
    featured: true,
    bg: ['#3566D6', '#22396A'],
  },
  {
    id: 'stroop',
    name: 'STROOP',
    ko: '스트룹',
    tagline: '색과 글자의 대결',
    desc: '글자에 속지 말고 색을 고르세요. 6가지 색, 규칙 뒤집기, 멈춤 카드, 기억 문제까지 5장 15단계로 이어지는 두뇌 집중 훈련입니다. 목표 점수를 넘어야 다음 단계가 열려요.',
    howTo: [
      '가운데 글자의 색깔과 같은 버튼을 눌러요',
      '빠르고 정확하게, 연속으로 맞힐수록 점수가 커져요',
      '단계마다 목표 점수를 넘어야 다음 단계가 열려요',
      '장이 바뀔 때마다 새로운 규칙이 추가돼요',
    ],
    features: ['5장 15단계 · 목표 점수 잠금', '집중 유지 지수 · 두뇌 지표 기록', '일간·주간·월간 랭킹'],
    abilities: ['focus', 'speed', 'think'],
    time: '2~3분',
    status: 'live',
    path: '/games/stroop',
    featured: true,
    bg: ['#5B3BC4', '#24175E'],
  },
  {
    id: 'memory',
    name: 'MEMORY VILLAGE',
    ko: '기억의 마을',
    tagline: '일상 기억 훈련',
    desc: '집, 현관, 휴대폰, 카페, 마트, 공원, 모임, 달력, 거실… 마을 곳곳을 돌며 일상 속 기억을 훈련해 보세요.',
    howTo: [
      '잠깐 보여 주는 물건·불빛·번호·카드·길을 기억해요',
      '사라진 뒤 기억나는 대로 눌러서 답해요 · 시간 제한 없음',
      '단계마다 목표 점수를 넘어야 다음 단계가 열려요',
      '매일 모두 같은 문제로 겨루는 오늘의 기억도 있어요',
    ],
    features: ['10장 30단계 마을 지도 · 9가지 기억 훈련', '기억 지수 · 기억 종류별 리포트', '오늘의 기억 · 주간·월간 랭킹'],
    abilities: ['memory', 'focus'],
    time: '3~5분',
    status: 'live',
    path: '/games/memory',
    featured: true,
    bg: ['#4A92F0', '#2558B5'],
  },
  {
    id: 'bubble',
    name: 'BUBBLE SEA',
    ko: '버블바다',
    tagline: '이어서 터뜨리는 바닷속 퍼즐',
    desc: '같은 색 버블을 손가락으로 이어 터뜨리는 바닷속 두뇌 퍼즐입니다. 마스코트 까꿍이와 함께 얕은 바다에서 깊은 바다까지 10장 30단계를 내려가며, 성게 폭탄·얼음·물고기 깃발·조개 기억을 지나 문어 왕을 물리쳐 보세요.',
    howTo: [
      '같은 색 버블 3개 이상을 손가락으로 이어서 터뜨려요 (옆·대각선 6방향)',
      '길게 이을수록 점수가 훨씬 커지고, 5개 이상이면 성게 폭탄이 생겨요',
      '앞쪽 장은 횟수 제한, 뒤쪽 장은 산소(시간) 제한이에요',
      '단계마다 목표 점수를 넘어야 다음 단계가 열려요 · 진주로 도움 아이템을 사요',
    ],
    features: ['10장 30단계 바다 지도 · 문어 왕 보스', '도움 아이템 3종 · 진주 보상 (크레딧과 무관)', '오늘의 바다 · 주간·월간 랭킹'],
    abilities: ['speed', 'focus', 'think'],
    time: '2~4분',
    status: 'live',
    path: '/games/bubble',
    featured: true,
    bg: ['#1FA9D6', '#0B4A86'],
  },
  {
    id: 'hidden',
    name: 'HIDDEN PICTURE',
    ko: '숨은그림',
    tagline: '틀린그림 · 숨은그림 찾기',
    desc: '우리 집, 동네, 시장, 명절, 나들이, 국내 여행까지 정겨운 그림 50장면에서 틀린 곳과 숨은 물건을 찾는 관찰력 훈련입니다. 그림마다 틀린그림 1단계와 숨은그림 1단계, 모두 100단계이고, 모든 그림에 까꿍이가 숨어 있어요.',
    howTo: [
      '틀린그림: 위아래 두 그림에서 다른 곳 5곳을 찾아 눌러요',
      '숨은그림: 아래 목록의 물건 8개를 그림에서 찾아 눌러요',
      '두 손가락이나 돋보기 버튼으로 그림을 크게 볼 수 있어요 · 시간 제한 없음',
      '엉뚱한 곳을 누르면 하트가 줄어요 · 막히면 힌트(3번)를 써요',
    ],
    features: ['그림 50장 · 100단계 · 6장 구성', '까꿍이 찾기 보너스 · 별 3개 도전', '정확도 · 평균 시간 기록 · 주간·월간 랭킹'],
    abilities: ['focus', 'memory'],
    time: '2~4분',
    status: 'live',
    path: '/games/hidden',
    featured: true,
    bg: ['#FF9A4D', '#B85A1E'],
  },
  {
    id: 'meditation',
    name: 'POCKET MEDITATION',
    ko: '포켓명상',
    tagline: '함께 숨쉬기',
    desc: '화면 가운데 동그라미를 보며 숨을 따라 하는 호흡 훈련입니다. 혼자 시작해도, 같은 시간에 들어온 사람들이 화면에 나타나 같은 순간에 함께 숨을 쉬어요. 박스 호흡·벌 호흡·4-7-8 호흡, 논문에 나온 방법 그대로예요.',
    howTo: [
      '하고 싶은 호흡을 고르고 「시작」을 눌러요',
      '동그라미가 커지면 들이쉬고, 작아지면 내쉬어요',
      '글자와 종소리를 따라 하면 돼요 · 소리를 꺼도 괜찮아요',
      '숨 참기가 불편하면 참지 말고 편하게 쉬세요',
    ],
    features: ['호흡 4가지 · 5분 (4-7-8 호흡은 7분 42초)', '같은 시간에 들어온 사람과 함께 숨쉬기', '점수·순위 없이 오늘 몇 분 · 연속 며칠만'],
    abilities: ['focus'],
    time: '5~8분',
    status: 'live',
    path: '/games/meditation',
    featured: true,
    bg: ['#1C5A78', '#0B1A2E'],
  },
  {
    id: 'gate',
    name: 'GATE OF WISDOM',
    ko: '불사의 문',
    tagline: '산길을 걸어 산사에 오르는 명상 여행',
    desc: '벚꽃 숲길과 계곡, 대나무 숲을 지나 굽이진 산길을 천천히 걸어 오르는 여행 훈련입니다. 일주문의 도인과 천왕문의 큰스님께 합장하고, 물음에 답하면 문이 열려요. 원브레인월드 회원으로 들어가면 여정과 크레딧이 저장돼요.',
    howTo: [
      '화면 아무 곳에 손가락을 대고 위로 밀면 걷고, 더 밀면 달려요',
      '옆으로 밀면 몸이 돌아가고, 톡 치면 점프해요',
      '길에서 연꽃과 보물을 모으고, 문 앞에서 합장해요',
      '문지기의 물음에 답하면 다음 길이 열려요',
    ],
    features: ['함께 걸을 사람 12명 중 고르기', '벚꽃 숲 · 계곡 · 대숲 · 전나무 숲 · 석탑 마당', '일주문 · 천왕문 두 관문의 물음 · 합장'],
    abilities: ['think', 'memory'],
    time: '5~10분',
    status: 'live',
    path: '/games/gate',
    featured: true,
    bg: ['#F08A5D', '#5B2A55'],
  },
  {
    id: 'merge',
    name: 'MERGE',
    ko: '머지',
    tagline: '숫자 합치기',
    desc: '같은 숫자를 합쳐 더 큰 수를 만들어 가는 전략 퍼즐입니다.',
    howTo: [],
    features: [],
    abilities: ['think'],
    time: '5분',
    status: 'soon',
    featured: false,
    bg: ['#D9763A', '#6B3519'],
  },
  {
    id: 'rhythm',
    name: 'RHYTHM',
    ko: '리듬',
    tagline: '리듬 터치',
    desc: '음악에 맞춰 화면을 터치하며 리듬을 이어가세요.',
    howTo: [],
    features: [],
    abilities: ['focus', 'speed'],
    time: '2~3분',
    status: 'soon',
    featured: false,
    bg: ['#1A9BB3', '#124858'],
  },
]

export function gameById(id: string): GameInfo | undefined {
  return GAMES.find((g) => g.id === id)
}

export function abilityLabel(ids: AbilityId[]): string {
  return ids.map((id) => ABILITIES.find((a) => a.id === id)?.label || id).join(' · ')
}

export function searchText(g: GameInfo): string {
  return [g.name, g.ko, g.tagline, g.desc, abilityLabel(g.abilities)].join(' ').toLowerCase()
}
