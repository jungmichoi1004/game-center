// v35 가까이 대화: 나쁜 말·개인 정보는 🙏 로 바꾼다. 서버(functions)와 화면(client)이 같은 목록을 쓴다
//  · 글자 사이에 띄어쓰기·점·숫자를 끼워 넣어도 걸러진다(시.발, 시 발 등)
//  · 전화번호·주소(링크)·메신저 아이디 같은 개인 정보도 가린다(어린이 안전)
export const TALK_MAX = 60
const BAD = [
  '시발', '씨발', '씨바', '시바', '씨팔', '시팔', '쓰발', 'ㅅㅂ', 'ㅆㅂ', 'ㅅ ㅂ', '병신', '븅신', '빙신', 'ㅂㅅ', '좆', '존나', '졸라', 'ㅈㄴ', '개새끼', '개새', '새끼', 'ㅅㄲ',
  '지랄', 'ㅈㄹ', '미친놈', '미친년', '미친', 'ㅁㅊ', '닥쳐', '꺼져', '엿먹', '느금', '니애미', '니미', '애미', '애비', '썅', '쌍년', '년아', '놈아', '등신', '찐따', '장애인새',
  '섹스', '야동', '변태', '죽어', '죽여', '자살', '뒤져', '뒤질', '꼴통', '멍청이', '바보야',
  'fuck', 'shit', 'bitch', 'sex', 'porn', 'damn', 'dick', 'pussy', 'asshole',
]
const GAP = '[\\s.,_\\-*~!?^+=/\\\\|0-9ㆍ·]*'
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const BAD_RE = new RegExp(BAD.map(w => [...w.replace(/\s/g, '')].map(esc).join(GAP)).join('|'), 'gi')
/** 개인 정보: 전화번호(숫자 7개 이상) · 링크 · 메신저/누리소통망 아이디 묻기 */
const PRIV_RE = /(\d[\d\s\-.]{5,}\d)|(https?:\/\/\S+)|(www\.\S+)|(\S+\.(com|net|kr|io|me|gg|ly)\S*)|(카톡|카카오톡|kakao|인스타|insta|라인\s*아이디|텔레그램|telegram|디엠|(?<![a-z])dm(?![a-z])|오픈채팅|번호\s*(줘|알려|뭐))/gi

/** 보낼 글 다듬기: 줄바꿈·제어 문자 없애고 60자까지, 나쁜 말은 🙏 */
export function cleanTalk(v: unknown): { text: string; hit: boolean } {
  if (typeof v !== 'string') return { text: '', hit: false }
  let t = v.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, TALK_MAX)
  let hit = false
  t = t.replace(BAD_RE, () => { hit = true; return '🙏' }).replace(PRIV_RE, () => { hit = true; return '🙏' })
  return { text: t.trim(), hit }
}
