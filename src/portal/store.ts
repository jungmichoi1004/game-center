/**
 * 트레이닝센터 메인(앱스토어형 시안 A)에서 쓰는 쉬운 이름·설명·미리보기 화면.
 * 훈련 자체 정보(경로·능력·시간 등)는 games.ts 레지스트리가 기준이고, 여기는 보여 주는 글만 담는다.
 * 미리보기 화면: public/static/shots/<id><1~4>.webp (실제 훈련 화면 캡처, 330px 폭)
 */
export interface StoreInfo {
  /** 어르신용 쉬운 이름 */
  name: string
  /** 이름 아래 작은 설명 */
  sub: string
  /** 한 줄 소개 */
  line: string
  /** 대표 훈련 능력 (한 단어) */
  good: string
  /** 단계 수 표시 */
  stage: string
  /** 하는 방법 3줄 */
  how: string[]
  /** 미리보기 화면 4장의 설명 (파일은 <id>1~4.webp) */
  shots: string[]
  badge?: 'NEW'
  /** 상단 배너를 꽉 채우는 그림 (미리보기 화면 대신) */
  art?: string
}

export const STORE: Record<string, StoreInfo> = {
  memory: {
    name: '기억의 마을', sub: '일상 기억 훈련', line: '잠깐 본 물건·번호·길을 기억해서 눌러요', good: '기억력', stage: '30단계',
    how: ['잠깐 보여 주는 물건과 길을 봐요', '사라지면 기억나는 대로 눌러요', '시간 제한이 없어요'],
    shots: ['물건 위치 기억', '같은 그림 짝 찾기', '마을 지도 30단계', '점수와 별 확인'],
  },
  hidden: {
    name: '숨은그림', sub: '틀린그림 · 숨은그림 찾기', line: '정겨운 그림 속 다른 곳과 숨은 물건을 찾아요', good: '관찰력', stage: '100단계',
    how: ['위아래 그림에서 다른 곳을 눌러요', '돋보기로 크게 볼 수 있어요', '막히면 힌트를 써요'],
    shots: ['틀린 곳 5곳 찾기', '숨은 물건 8개 찾기', '그림 50장 지도', '별 3개 도전'], badge: 'NEW',
  },
  bubble: {
    name: '버블바다', sub: '이어서 터뜨리는 퍼즐', line: '같은 색 방울을 손가락으로 쭉 이어요', good: '순발력', stage: '30단계',
    how: ['같은 색 방울 3개 이상을 이어요', '길게 이을수록 점수가 커져요', '목표 점수를 넘으면 통과'],
    shots: ['길게 이어 터뜨리기', '문어 왕 보스', '바다 지도 30단계', '단계 통과 보상'],
  },
  stroop: {
    name: '색깔 맞히기', sub: '스트룹 · 집중 훈련', line: '글자에 속지 말고 글자 색깔을 골라요', good: '집중력', stage: '15단계',
    how: ['가운데 글자의 색깔을 봐요', '같은 색 버튼을 눌러요', '빠르고 정확할수록 높은 점수'],
    shots: ['글자 색 고르기', '월드 지도', '스테이지 클리어', '처음 화면'],
  },
  blockflow: {
    name: '블록 맞추기', sub: 'BLOCK FLOW 퍼즐', line: '블록을 판에 놓아 한 줄을 채워요', good: '사고력', stage: '끝없이',
    how: ['아래 블록을 끌어서 판에 놓아요', '한 줄을 채우면 사라져요', '시간 제한이 없어요'],
    shots: ['블록 놓기', '처음 화면', '내 점수 기록', '데일리 미션'],
  },
  meditation: {
    name: '포켓명상', sub: '함께 숨쉬기', line: '화면 속 동그라미를 보며 사람들과 함께 숨을 쉬어요', good: '집중력', stage: '호흡 4가지',
    how: ['하고 싶은 호흡을 골라요', '동그라미가 커지면 들이쉬고, 작아지면 내쉬어요', '같은 시간에 온 사람들과 같은 숨을 쉬어요'],
    shots: [], badge: 'NEW', art: '/static/shots/meditation-hero.svg',
  },
  gate: {
    name: '불사의 문', sub: '명상 여행 · 준비 중', line: '꽃길과 산길을 걸어 일주문에 올라요', good: '사고력', stage: '준비 중',
    how: [], shots: [], art: '/static/shots/gate-hero.webp',
  },
  merge: { name: '숫자 합치기', sub: 'MERGE · 준비 중', line: '같은 숫자를 합쳐 큰 수를 만들어요', good: '사고력', stage: '준비 중', how: [], shots: [] },
  rhythm: { name: '리듬 터치', sub: 'RHYTHM · 준비 중', line: '음악에 맞춰 화면을 톡톡 눌러요', good: '순발력', stage: '준비 중', how: [], shots: [] },
}

/** 메인에 보여 줄 순서 (출시 훈련) */
export const STORE_ORDER = ['memory', 'hidden', 'bubble', 'stroop', 'blockflow', 'meditation']

export const shotUrl = (id: string, n: number) => `/static/shots/${id}${n}.webp`
