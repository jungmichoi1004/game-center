import {chromium} from 'playwright'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const file='ranking.html'
fs.writeFileSync(file,fs.readFileSync('page.html','utf8').replace('/*ART*/',()=>fs.readFileSync('art.js','utf8')))
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'})
try{
const p=await browser.newPage({viewport:{width:1258,height:840}, deviceScaleFactor:1})
p.on('pageerror',e=>console.log(e.message))
await p.goto(pathToFileURL(process.cwd()+'/'+file).href)
for(const el of await p.locator(".switch").all()){await el.click(); if(await el.locator("xpath=../..").locator(".entry").count()!==10)throw Error("toggle");await el.click()}
await p.evaluate(()=>document.body.className='capture summary')
await p.screenshot({path:'compare.png',fullPage:true})
await p.evaluate(()=>document.body.className='capture')
await p.screenshot({path:'full.png',fullPage:true})
await p.setViewportSize({width:390,height:800})
for(let k=1;k<=3;k++){
await p.evaluate(k=>{document.body.className='capture single';display(k)},k)
console.log(k,await p.evaluate(()=>[document.documentElement.scrollHeight,[...document.querySelectorAll('article *')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.className)]))
await p.screenshot({path:'ABC'[k-1]+'.png',fullPage:true})
}
for(const width of [320,360,412]){
 await p.setViewportSize({width,height:800})
 for (let i=1;i<=3;i++)console.log(width,i,await p.evaluate(k=>{display(k);return [...document.querySelectorAll('article *')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.className)},i))
}
}finally{await browser.close()}
