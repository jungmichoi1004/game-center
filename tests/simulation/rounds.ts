import * as F from '../../src/engine/game'
import * as M from '../../src/memory/engine'
import * as S from '../../src/stroop/engine'
import * as B from '../../src/bubble/engine'
import * as H from '../../src/hidden/engine'
import {SCENES,sceneByNo} from '../../src/hidden/scenes'
import {Rng} from '../../src/engine/rng'
import {botMove} from '../../scripts/bubble-calibrate'
import {existsSync} from 'node:fs'
const checks={}
function check(game,k,fn){const c=checks[game]??={total:0,failed:0};c.total++;try{if(!fn())throw Error('mismatch')}catch(e){if(c.failed++<4)console.log(game,k,e.message)}}
for(let i=1;i<=100;i++){
 const seed=7919*i
 for(const mode of ['daily','flow'])check('block',i,()=>{
 let g=F.newGame(seed,mode);let moves=[]
 while(!g.over&&moves.length<1000){
 let mv
 for(let j=0;j<192;j++){let x=(j+seed+moves.length)%192
 if(F.canPlacePiece(g,x>>6,(x>>3)%8,x%8)){mv=[x>>6,(x>>3)%8,x%8];break}}
 if(!mv||!F.applyMove(g,mv).ok)return false
 moves.push(mv);if(moves.length%5===0)g=JSON.parse(JSON.stringify(g))
 }
 const rep=F.replay(seed,mode,moves);return g.over&&rep.valid&&JSON.stringify(rep.state)===JSON.stringify(g)})
 for(let n=1;n<=15;n++) check('stroop',[i,n],()=>{
 const ts=S.generateTrials(seed,n),g=new S.StroopRun(n,ts)
 ts.forEach((t,k)=>g.apply(i%2&&k%4===0?-1:t.answer,t.nogo?t.limitMs:360))
 const rep=S.replayRun(seed,n,g.responses);return rep.valid&&g.score===rep.run.score})
 for(let n=0;n<=30;n++){
 check('memory',[i,n],()=>{
 const rs=M.generateRounds(seed,n),g=new M.MemRun(n,rs)
 for(const r of rs){for(const t of M.perfectTaps(r))if(g.input(t)===null)return false;if(!g.endRound(3000))return false}
 const rep=M.replayMemory(seed,n,g.responses);return rep.valid&&g.score===rep.run.score})
 check('bubble',[i,n],()=>{
 const boosts=n&&i%2?{plus:true,rainbow:true}:{},g=new B.BubbleRun(n,seed,boosts),rng=new Rng(seed^99)
 let t=0
 while(!g.finished&&t<500000){t+=g.timed?2500:1500;if(g.timed&&t>g.limitMs)break
 if(!g.apply([t,...botMove(g,rng,0.85)]))return false}
 g.timeUp();const rep=B.replayBubble(seed,n,boosts,g.responses);return rep.valid&&rep.run.score===g.score})
 }
 check('hidden',i,()=>{
 const scene=sceneByNo(H.sceneNoOf(i)),mode=H.modeOf(i),g=new H.HiddenRun(scene,mode)
 let t=0;for(const target of g.targets.slice(0,g.need))if(g.apply([t+=2000,0,target.cx,target.cy])?.kind!=='hit')return false
 const rep=H.replayHidden(scene,mode,g.events);return g.cleared&&rep.valid&&rep.run.score===g.score})
}
for(const x of JSON.stringify(SCENES).match(/[^"]+\.webp/g))check('asset',x,()=>existsSync('public/static/hidden/'+x))
console.log(checks)
if (Object.values(checks).some(row=>row.failed)) process.exitCode=1
