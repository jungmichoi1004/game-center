// 트레이닝센터 메인 개선안 공용 데이터 (시안 전용 · 실제 서비스와 무관)
window.MG = [
  { id: 'gate', name: '불사의 문', line: '꽃길과 산길을 걸어 일주문에 올라요', good: '사고력', time: '5~10분', stage: '준비 중', soon: true, img: '/static/shots/gate-hero.webp', c: ['#F08A5D', '#5B2A55'] },
  { id: 'memory', name: '기억의 마을', line: '잠깐 본 물건·번호·길을 기억해요', good: '기억력', time: '3~5분', stage: '30단계', img: '/static/shots/memory1.webp', c: ['#4A92F0', '#2558B5'] },
  { id: 'hidden', name: '숨은그림', line: '정겨운 그림 속 다른 곳을 찾아요', good: '관찰력', time: '2~4분', stage: '100단계', img: '/static/shots/hidden1.webp', c: ['#FF9A4D', '#B85A1E'], isNew: true },
  { id: 'bubble', name: '버블바다', line: '같은 색 방울을 쭉 이어요', good: '순발력', time: '2~4분', stage: '30단계', img: '/static/shots/bubble1.webp', c: ['#1FA9D6', '#0B4A86'] },
  { id: 'stroop', name: '색깔 맞히기', line: '글자에 속지 말고 색깔을 골라요', good: '집중력', time: '2~3분', stage: '15단계', img: '/static/shots/stroop1.webp', c: ['#5B3BC4', '#24175E'] },
  { id: 'blockflow', name: '블록 맞추기', line: '블록을 놓아 한 줄을 채워요', good: '사고력', time: '5~10분', stage: '끝없이', img: '/static/shots/blockflow1.webp', c: ['#3566D6', '#22396A'] },
]
window.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
window.ICO = {
  play: '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
}
// 배너: 자동으로 넘어가고(6초), 점 표시
window.autoCarousel = (car, dotsEl) => {
  const slides = [...car.children]
  dotsEl.innerHTML = slides.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')
  const dots = [...dotsEl.children]
  let cur = 0
  car.addEventListener('scroll', () => {
    const i = Math.round(car.scrollLeft / (slides[0].offsetWidth + 12))
    if (i !== cur) { cur = i; dots.forEach((d, k) => d.classList.toggle('on', k === i)) }
  }, { passive: true })
  setInterval(() => { const n = (cur + 1) % slides.length; car.scrollTo({ left: slides[n].offsetLeft - slides[0].offsetLeft, behavior: 'smooth' }) }, 6000)
}
