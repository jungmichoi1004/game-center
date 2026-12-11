// Bundles the browser game (client/main.ts + shared engine) into public/static/game.js
import { build } from 'esbuild'

const watch = process.argv.includes('--watch')
const opts = {
  entryPoints: ['client/main.ts'],
  bundle: true,
  format: 'esm',
  target: ['es2020'],
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  outfile: 'public/static/game.js',
  legalComments: 'none',
  logLevel: 'info',
}
if (watch) {
  const { context } = await import('esbuild')
  const ctx = await context(opts)
  await ctx.watch()
} else {
  await build(opts)
}
