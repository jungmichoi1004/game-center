import {chromium} from 'playwright'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const read=f=>fs.readFileSync(f,'utf8')
const original=read('page.html')
const code=original.split('\n')
const body=original.split('</style>')[0].replace('내 기록 · 시안 비교','내 기록 · 크레딧 우선 시안')+read('credit.css')+'</style><main></main><script>'+read('art.js')+'\n'+[21,22,23,25,26,27,28,29,30,31,34,35,37,40,41,42,44].map(i=>code[i-1]).join('\n')+'\n'+read('credit-end.txt')
fs.writeFileSync('credit.html',body.replaceAll('206','160').replace('const a=v===','const v="A",a=v==='))
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
try{
const p=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2})
p.on('pageerror',e=>console.log(e.message))
await p.goto(pathToFileURL(process.cwd()+'/credit.html').href)
await p.evaluate(()=>document.body.className='capture')
await p.screenshot({path:'credit-top.png'})
await p.evaluate(()=>document.body.className='capture long')
await p.screenshot({path:'credit-full.png',fullPage:true})
await p.screenshot({path:'credit-preview.png',fullPage:true,scale:'css'})
for(const width of [320,360,376,390,412]){
await p.setViewportSize({width,height:800})
for(let i=0;i<4;i++){
await p.locator('.tabs button').nth(i).click({timeout:2500})
assert.equal(await p.locator('h1').textContent(),'+'+[25,85,135,185][i]+' C')
if(i)await p.locator('.all').click()
const check=await p.evaluate(()=>[...document.querySelectorAll('article *')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.className))
if(check.length)console.log(width,check)
assert.equal(await p.locator('.receipt .line').count(),[3,10,15,20][i])
}
console.log('checked',width)
}
}finally{await browser.close()}
