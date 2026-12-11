// Renders the STROOP flow mockups to PNG (one per screen + combined strip).
import { chromium } from 'playwright'
const b = await chromium.launch()
const p = await b.newPage({ viewport: { width: 2300, height: 1100 }, deviceScaleFactor: 2 })
await p.goto('http://localhost:3000/mockups/stroop/', { waitUntil: 'networkidle' })
await p.waitForTimeout(300)
for (let i = 1; i <= 5; i++) await (await p.$(`#s${i}`)).evaluateHandle((el) => el.parentElement).then((h) => h.asElement().screenshot({ path: `screenshots/stroop_mock_${i}.png` }))
await p.screenshot({ path: 'screenshots/stroop_mock_all.png', fullPage: true })
await b.close()
