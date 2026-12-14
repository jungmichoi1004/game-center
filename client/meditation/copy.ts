/** 포켓명상 — 안내 문구 (쉬운 말). 건강 효과를 약속하는 문구는 쓰지 않는다. */
import type { ProgramId } from '../../src/meditation/programs'

export const HOW: Record<ProgramId, string[]> = {
  box: ['들이쉬기 4초 · 멈추기 4초 · 내쉬기 4초 · 멈추기 4초', '가능하면 모두 코로 해요. 힘들면 입으로 바꿔도 돼요', '5분 동안 이어서 해요'],
  breathing_478: ['먼저 입으로 「후~」 끝까지 내쉬어요', '입을 다물고 코로 조용히 4초 들이쉬고, 7초 멈추고, 입으로 「후~」 8초 내쉬어요', '6번이 1세트, 모두 3세트예요. 세트 사이 1분은 평소처럼 쉬어요'],
  bhramari: ['양쪽 콧구멍으로 4초 들이쉬어요', '입을 다문 채 「흠~」 벌 소리를 내며 6초 내쉬어요', '1분에 6번, 5분 동안 해요'],
  sigh: ['코로 들이쉬고, 한 번 더 짧게 코로 들이쉬어요', '입으로 천천히 끝까지 내쉬어요 (모두 코로 해도 돼요)', '5분 동안 해요'],
}

export const EVIDENCE: Record<ProgramId, { cite: string; short: string; url: string; lines: string[] }> = {
  box: {
    cite: 'Balban MY 외 (2023). Brief structured respiration practices enhance mood and reduce physiological arousal. Cell Reports Medicine 4(1):100895.',
    short: 'Balban 외, 2023',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9873947/',
    lines: ['이 연구에서는 하루 한 번 5분씩, 28일 동안 호흡 연습을 했어요.', '박스 호흡은 들이쉬기·멈추기·내쉬기·멈추기를 같은 길이로 해요. 연구에서 예로 든 길이가 4초씩이에요.', '힘들면 길이를 줄여도 돼요. 가능하면 코로 쉬어요.'],
  },
  breathing_478: {
    cite: 'Vierra J 외 (2022). Effects of sleep deprivation and 4-7-8 breathing control on heart rate variability, blood pressure, blood glucose, and endothelial function in healthy young adults. Physiological Reports 10(13):e15389.',
    short: 'Vierra 외, 2022',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9277512/',
    lines: ['한 번에 「입으로 후~ 내쉬기 → 코로 4초 들이쉬기 → 7초 멈추기 → 입으로 8초 내쉬기」를 해요.', '6번을 1세트로 3세트, 세트 사이 1분은 평소처럼 숨쉬어요.', '연구에서는 누운 자세로, 눈을 가볍게 감고, 조용한 방에서 했어요.'],
  },
  bhramari: {
    cite: 'Nivethitha L 외 (2017). Heart Rate Variability Changes During and after the Practice of Bhramari Pranayama. International Journal of Yoga 10(2).',
    short: 'Nivethitha 외, 2017',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5433120/',
    lines: ['양쪽 콧구멍으로 들이쉬고, 내쉴 때 입을 다문 채 벌 소리(허밍)를 내요. 1분에 6번, 5분 동안 해요.', '들이쉬기와 내쉬기를 몇 초씩 나눌지는 논문에 없어서, 4초와 6초로 정했어요.', '하는 동안에는 심박이 오를 수 있어요. 편안하게, 무리하지 않게 해요.'],
  },
  sigh: {
    cite: 'Balban MY 외 (2023). Brief structured respiration practices enhance mood and reduce physiological arousal. Cell Reports Medicine 4(1):100895.',
    short: 'Balban 외, 2023',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9873947/',
    lines: ['천천히 들이쉬고, 폐가 차면 한 번 더 들이쉬어 끝까지 채운 뒤, 천천히 끝까지 내쉬어요. 두 번째는 짧고 작아도 돼요.', '들이쉬기는 코, 내쉬기는 입이 좋지만 모두 코로 해도 돼요.', '연구에서는 하루 한 번 5분씩 했어요. 몇 초씩 할지는 정해져 있지 않아서, 2초·1초·6초로 정했어요.'],
  },
}

export const SAFETY = '숨 참기가 불편하면 참지 말고 편하게 쉬세요. 어지러우면 바로 멈추세요.'
export const DISCLAIMER = '의학적 진단·치료를 대신하지 않습니다.'
