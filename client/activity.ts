// Only foreground time counts. This metric never determines scores or rewards.
let elapsed = 0
let since = 0
let playing = false
function update() {
  const t = performance.now()
  if (since) elapsed += t - since
  since = playing && !document.hidden ? t : 0
}
document.addEventListener('visibilitychange', update)
export function startActivity(saved = 0) {
  elapsed = saved
  since = 0
  setPlaying(true)
}
export function setPlaying(value: boolean) {
  playing = value
  update()
}
export function activeMs() {
  update()
  return Math.round(elapsed)
}
