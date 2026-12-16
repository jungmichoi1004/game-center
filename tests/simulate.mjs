// No server required. Run deterministic replay checks without writing build artifacts.
import { build } from 'esbuild'
const result = await build({
  entryPoints:['tests/simulation/rounds.ts'], bundle:true, platform:'node', format:'esm', write:false
})
await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'))
