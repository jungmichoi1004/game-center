// Renders the STROOP flow mockups to PNG. Usage: node tests/stroop-mock-shots.mjs [page] [prefix]
import { chromium } from 'playwright'
const page = process.argv[2] || ''
const prefix = process.argv[3] || 'stroop_mock'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 2300, height: 1100 }, deviceScaleFactor: 2 })
await p.goto(`http://localhost:3000/mockups/${process.env.DIR || "stroop"}/${page}`, { waitUntil: 'networkidle' })
await p.waitForTimeout(400)
const n = Number(process.argv[4] || 5)
for (let i = 1; i <= n; i++) await (await p.$(`#s${i}`)).evaluateHandle((el) => el.parentElement).then((h) => h.asElement().screenshot({ path: `screenshots/${prefix}_${i}.png` }))
await p.screenshot({ path: `screenshots/${prefix}_all.png`, fullPage: true })
await b.close()
