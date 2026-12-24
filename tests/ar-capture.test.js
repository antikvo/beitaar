import test from 'node:test'
import assert from 'node:assert/strict'
import {coverRect,mapHand,makeTrigger,phaseAt,palmAnchor,scatterDuration,handAction,palmControlFrame,stardustFrame,finaleMotion,palmContact} from '../pages-preview/ar-logic.js'
test('camera crop maps rear and mirrored front coordinates correctly',()=>{
 const r=coverRect(1280,720,720,1280)
 assert.equal(r.h,1280);assert.ok(r.x<0)
 assert.deepEqual(mapHand({x:.5,y:.5},r,720,1280,false),{x:.5,y:.5})
 assert.ok(mapHand({x:.6,y:.5},r,720,1280,false).x<.5)
 assert.ok(mapHand({x:.6,y:.5},r,720,1280,true).x>.5)
})
test('only palm summons or controls; only fist triggers from car',()=>{
 assert.equal(handAction('palm','idle'),'summon')
 assert.equal(handAction('point','idle'),null)
 assert.equal(handAction('fist','idle'),null)
 assert.equal(handAction('victory','car'),null)
 assert.equal(handAction('rotate','car'),null)
 assert.equal(handAction('palm','car'),'control')
 assert.equal(handAction('fist','car'),'fireworks')
 assert.equal(handAction('fist','countdown'),null)
})
test('stable palm emits continuously; pointing and victory ignored; fist edge fires once',()=>{
 const out=[],f=makeTrigger((a,s)=>out.push([a,s]))
 const palm={pose:'Open_Palm',palmX:.5,palmY:.5},point={pose:'Pointing_Up',x:.5,y:.5}
 f(palm,0);f(palm,200);f({...palm,palmX:.6},300)
 f(point,400);f(point,600);f({...point,x:.6,y:.55},700)
 f({pose:'Victory'},800);f({pose:'Victory'},1000)
 const fist={pose:'Closed_Fist'};f(fist,1100);f(fist,1300);f(fist,1500)
 assert.deepEqual(out.map(a=>a[0]),['palm','palm','fist'])
})
test('whole-hand control is relative, bounded, and does not drift',()=>{
 const base={palmSpan:.15,fingerSpread:1.4,palmYaw:0,palmPitch:0,palmRoll:0}
 const pose={...base,palmSpan:.24,fingerSpread:1.65,palmYaw:.3,palmPitch:-.35,palmRoll:.3}
 assert.deepEqual(palmControlFrame(base,base,false),{zoom:1,yaw:.7,pitch:.12,roll:0})
 const a=palmControlFrame(base,pose,false)
 assert.ok(a.zoom>1.25&&a.zoom<=1.7&&a.yaw>.7&&a.pitch<.12&&a.roll>.1)
 assert.ok(Math.abs(palmControlFrame(base,pose,true).yaw-(1.4-a.yaw))<1e-9)
 assert.deepEqual(palmControlFrame(base,pose,false),a)
 assert.ok(palmControlFrame(base,{...base,palmSpan:.05},false).zoom>=.50)
})
test('each digit breaks apart before the next gathers, then finale uses particles',()=>{
 const start=stardustFrame({phase:'countdown',digit:2,age:0})
 const split=stardustFrame({phase:'countdown',digit:2,age:.19})
 const formed=stardustFrame({phase:'countdown',digit:2,age:.65})
 assert.equal(start.glyph,3);assert.equal(start.disperse,0)
 assert.ok(split.disperse>.85)
 assert.equal(formed.glyph,2);assert.equal(formed.disperse,0)
 assert.equal(stardustFrame({phase:'fireworks',age:2}).glyph,2027)
 assert.equal(stardustFrame({phase:'fireworks',age:2}).disperse,0)
})
test('palm center rather than fingertip, slightly above palm',()=>{
 const r=coverRect(720,1280,720,1280),a=palmAnchor({x:.9,y:.1,palmX:.5,palmY:.6},r,720,1280,true)
 assert.equal(a.x,.5);assert.ok(Math.abs(a.y-.48)<1e-6)
})
test('scatter, morph to 3,2,1 and finale with no skipped digit',()=>{
 assert.equal(phaseAt(0).phase,'scatter')
 assert.equal(phaseAt(scatterDuration+.1).digit,3)
 assert.equal(phaseAt(scatterDuration+1.1).digit,2)
 assert.equal(phaseAt(scatterDuration+2.9).digit,1)
 assert.equal(phaseAt(scatterDuration+3.05).phase,'fireworks')
 assert.deepEqual(phaseAt(0,false),{phase:'fireworks',age:0})
})

test('the year turns exactly once after assembling and holds front-facing',()=>{
 const poses=[0,.5,1.25,1.6,2.5,3.5,4.25,6,9].map(finaleMotion)
 assert.equal(poses[2].turn,0)
 assert.ok(poses[4].turn>0&&poses[4].turn<2*Math.PI)
 for(let i=1;i<poses.length;i++)assert.ok(poses[i].turn>=poses[i-1].turn)
 assert.equal(poses[6].turn,2*Math.PI)
 assert.equal(poses[8].turn,2*Math.PI)
 assert.equal(poses[6].tilt,0)
 assert.equal(poses[6].caption,1)
})

test('each blessing gathers independently and remains completely stationary',()=>{
 const start=finaleMotion(1.2),first=finaleMotion(2.2),second=finaleMotion(2.9),held=finaleMotion(4.3),later=finaleMotion(6.4)
 assert.equal(start.caption,0);assert.equal(start.wish,0)
 assert.ok(first.caption>0&&first.caption<1);assert.equal(first.wish,0)
 assert.equal(second.caption,1);assert.ok(second.wish>0&&second.wish<1)
 assert.deepEqual([held.caption,held.wish],[1,1])
 assert.deepEqual([later.caption,later.wish],[1,1])
})

test('temporary palm classifier uncertainty does not interrupt established five-finger control',()=>{
 const s={pose:'Open_Palm',palmSpan:.16,fingerSpread:1.3,palmYaw:.1,palmPitch:.2,palmRoll:0,openness:.86}
 const out=[],trigger=makeTrigger((a,x)=>out.push(a))
 trigger(s,0);trigger(s,170);trigger({...s,pose:'',palmRoll:.1},215)
 trigger({...s,pose:'Pointing_Up',point:true},260);trigger({...s,pose:'Closed_Fist',openness:.1},300);trigger({...s,pose:'Closed_Fist',openness:.1},520)
 assert.deepEqual(out,['palm','adjust','fist'])
 assert.equal(handAction('adjust','idle'),null)
 assert.equal(handAction('adjust','car'),'control')
})
test('palm contact uses the actual cropped camera coordinates and preserves the unclamped finger geometry',()=>{
 const r=coverRect(1280,720,720,1280)
 const s={palmX:.55,palmY:.6,palmSpan:.12,landmarks:Array.from({length:21},(_,i)=>[.50+i*.002,.6,-.02])}
 const a=palmContact(s,r,720,1280,true)
 assert.ok(Math.abs(a.x-(r.x+.55*r.w)/720)<1e-8)
 assert.equal(a.y,.6)
 assert.equal(a.fingers.length,21)
 assert.ok(a.fingers[0].x<a.x)
})
