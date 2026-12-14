// Bundles browser code into public/static/:
//   client/main.ts   → game.js    (BRAIN TOUCH : BLOCK FLOW)
//   client/portal.ts → portal.js  (OneBrain Center main page)
//   client/stroop/main.ts → stroop.js (BRAIN TOUCH : STROOP)
//   client/memory/main.ts → memory.js (BRAIN TOUCH : 기억의 마을)
//   client/bubble/main.ts → bubble.js (BRAIN TOUCH : 버블바다)
//   client/hidden/main.ts → hidden.js (BRAIN TOUCH : 숨은그림)
//   client/meditation/main.ts → meditation.js (포켓명상 · 함께 숨쉬기)
//   client/meditation/lab/main.ts → meditation-lab.js (포켓명상 카메라 실험)
import { build, context } from 'esbuild'

const watch = process.argv.includes('--watch')
const opts = {
  entryPoints: { game: 'client/main.ts', portal: 'client/portal.ts', stroop: 'client/stroop/main.ts', memory: 'client/memory/main.ts', bubble: 'client/bubble/main.ts', hidden: 'client/hidden/main.ts', meditation: 'client/meditation/main.ts', 'meditation-lab': 'client/meditation/lab/main.ts' },
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  outdir: 'public/static',
  legalComments: 'none',
  logLevel: 'info',
}
if (watch) await (await context(opts)).watch()
else await build(opts)
