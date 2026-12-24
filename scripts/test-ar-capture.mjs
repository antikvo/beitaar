// AR integration: actual browser/worker/renderer/recorder, only camera source is fixture images.
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
const fixtures=process.env.HAND_FIXTURES||'/tmp/r7-ar-qa',out=process.env.AR_QA_DIR||'/tmp/r7-ar-qa'
await mkdir(out,{recursive:true})
const images=await Promise.all(['right_hands.jpg','fist.jpg','pointing_up.jpg'].map(async f=>'data:image/jpeg;base64,'+await readFile(fixtures+'/'+f,'base64')))
const base='http://127.0.0.1:4398/'
const server=await preview({appType:'mpa',build:{outDir:'docs'},preview:{host:'127.0.0.1',port:4398,strictPort:true}})
let browser
try{
 browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
 const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,acceptDownloads:true})
 p.setDefaultTimeout(20000)
 const errors=[],external=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.on('console',e=>{if(e.type()==='error'&&!e.text().includes('INFO:')){console.log('console',e.text().slice(0,250));if(/shader|WebGLProgram/i.test(e.text()))errors.push(e.text())}})
 await p.route('**/*',route=>{const url=route.request().url();if(!url.startsWith(base)&&!url.startsWith('data:')&&!url.startsWith('blob:')){external.push(url);return route.abort()}return route.continue()})
 await p.addInitScript(async sources=>{
  const images=Promise.all(sources.map(async src=>{const i=new Image();i.src=src;await i.decode();return i}))
  window.fixture='neutral';window.fixtureTracks=[];window.fixtureSamples=[]
  const NativeWorker=window.Worker
  window.Worker=class extends NativeWorker{constructor(...args){super(...args);this.addEventListener('message',({data})=>{if('sample' in data){fixtureSamples.push({fixture:window.fixture,sample:data.sample&&{pose:data.sample.pose,point:data.sample.point,x:data.sample.x,y:data.sample.y,ambiguous:data.sample.ambiguous,palmSpan:data.sample.palmSpan,fingerSpread:data.sample.fingerSpread,palmYaw:data.sample.palmYaw,palmPitch:data.sample.palmPitch,palmRoll:data.sample.palmRoll}});if(fixtureSamples.length>180)fixtureSamples.shift()}})}}
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia({video,audio}){
   assertVideoOnly(audio,video)
   const [palm,fist,pointing]=await images,c=document.createElement('canvas');c.width=c.height=400
   const ctx=c.getContext('2d')
   const draw=()=>{
    if(window.fixture==='palm'||window.fixture==='palmLeft'||window.fixture==='palmRight'||window.fixture==='palmZoom'||window.fixture==='palmTilt'){
     ctx.fillStyle='#d1d3d4';ctx.fillRect(0,0,400,400)
     const x=window.fixture==='palmLeft'?15:window.fixture==='palmRight'?155:85
     if(window.fixture==='palmZoom'||window.fixture==='palmTilt'){
      ctx.save();ctx.translate(200,200)
      if(window.fixture==='palmTilt')ctx.rotate(.48)
      const scale=window.fixture==='palmZoom'?1.33:1
      ctx.scale(scale,scale);ctx.drawImage(palm,350,0,370,382,-115,-119,230,238);ctx.restore()
     }else ctx.drawImage(palm,350,0,370,382,x,65,230,238)
    }
    else if(window.fixture==='pointLeft'||window.fixture==='pointRight'||window.fixture==='pointSweep'){
     ctx.fillStyle='#d1d3d4';ctx.fillRect(0,0,400,400)
     ctx.drawImage(pointing,window.fixture==='pointLeft'?35:window.fixture==='pointRight'?112:35+77*Math.min(1,(performance.now()-window.pointStart)/1400),55,250,263)
    }
    else if(window.fixture==='fist')ctx.drawImage(fist,0,0,400,400)
    else {ctx.fillStyle='#536e78';ctx.fillRect(0,0,400,400);ctx.fillStyle='#e4c085';ctx.fillRect(40,230,320,100);ctx.fillStyle='#223942';ctx.fillRect(70,70,260,155)}
   }
   draw();const stream=c.captureStream(20),track=stream.getVideoTracks()[0];window.fixtureTracks.push(track)
   const timer=setInterval(()=>track.readyState==='ended'?clearInterval(timer):draw(),50)
   return stream
  }}})
  function assertVideoOnly(audio,video){if(audio!==false||!video)throw Error('Expected video only')}
 },images)
 await p.goto(base)
 assert.equal(await p.title(),'AR 拍摄 · 贝塔不会开车')
 await p.goto(base+'?review=1')
 await p.screenshot({path:out+'/mobile-initial.png',fullPage:true})
 await p.click('#start')
 await p.waitForFunction(()=>!document.querySelector('#record').disabled)
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('手势就绪'),{},{timeout:90000})
 assert.equal(await p.evaluate(()=>fixtureTracks[0].readyState),'live')
 console.log('PASS camera, model and real hand recognizer ready')
 await p.evaluate(()=>fixture='fist')
 await p.waitForTimeout(800)
 assert.equal(await p.evaluate(()=>arReview.stats().phase),'idle')
 await p.evaluate(()=>fixture='pointLeft')
 await p.waitForTimeout(800)
 assert.equal(await p.evaluate(()=>arReview.stats().phase),'idle')
 console.log('PASS fist and pointing cannot summon before palm')
 await p.evaluate(()=>fixture='palmLeft')
 await p.waitForFunction(()=>arReview.stats().phase==='car',{},{timeout:30000})
 await p.waitForTimeout(1300)
 const left=await p.evaluate(()=>arReview.stats())
 assert.ok(Math.abs(left.bottomScreen.x-left.anchor.x)<.012&&Math.abs(left.bottomScreen.y-left.anchor.y)<.025,JSON.stringify(left))
 await p.screenshot({path:out+'/palm-left.png',fullPage:true})
 await p.evaluate(()=>fixture='palmRight')
 await p.waitForFunction(()=>arReview.stats().target.x>.56,{},{timeout:30000})
 await p.waitForTimeout(650)
 const right=await p.evaluate(()=>arReview.stats())
 assert.ok(Math.abs(right.bottomScreen.x-right.anchor.x)<.012&&Math.abs(right.bottomScreen.y-right.anchor.y)<.025,JSON.stringify(right))
 assert.ok(right.frameHz===60||right.frameHz===30);assert.equal(right.phase,'car');assert.ok(right.anchor.x-left.anchor.x>.15,JSON.stringify({left,right}))
 await p.screenshot({path:out+'/palm-right.png',fullPage:true})
 console.log('PASS open palm summons, follows and car bottom contacts palm',JSON.stringify({left:left.anchor,right:right.anchor,contact:right.bottomScreen,maskSegments:right.maskCount,particles:right.budget,fps:right.fps}))
 await p.evaluate(()=>fixture='palm')
 await p.waitForTimeout(900)
 const before=await p.evaluate(()=>arReview.stats())
 await p.evaluate(()=>fixture='palmZoom')
 await p.waitForFunction(z=>arReview.stats().zoomTarget>z+.12,before.zoomTarget,{timeout:12000}).catch(async e=>{console.log('gesture samples',JSON.stringify(await p.evaluate(()=>fixtureSamples.slice(-12))));throw e})
 await p.waitForTimeout(500)
 const zoomed=await p.evaluate(()=>arReview.stats())
 assert.ok(zoomed.zoom>before.zoom+.10)
 await p.screenshot({path:out+'/palm-zoom.png',fullPage:true})
 await p.evaluate(()=>fixture='palmTilt')
 await p.waitForFunction(r=>Math.abs(arReview.stats().rollTarget-r)>.15,before.rollTarget,{timeout:12000}).catch(async e=>{console.log('gesture samples',JSON.stringify(await p.evaluate(()=>fixtureSamples.slice(-12))));throw e})
 await p.waitForTimeout(500)
 const rotated=await p.evaluate(()=>arReview.stats())
 assert.ok(Math.abs(rotated.roll-before.roll)>.12)
 await p.screenshot({path:out+'/palm-tilt.png',fullPage:true})
 console.log('PASS actual palm zoom and tilt',JSON.stringify({before,zoomed,rotated}))
 await p.evaluate(()=>fixture='pointLeft')
 await p.waitForTimeout(700)
 const pointBefore=await p.evaluate(()=>arReview.stats())
 await p.evaluate(()=>{pointStart=performance.now();fixture='pointSweep'})
 await p.waitForTimeout(1800)
 const pointed=await p.evaluate(()=>arReview.stats())
 assert.equal(pointed.phase,'car');assert.equal(pointed.yawTarget,pointBefore.yawTarget);assert.equal(pointed.zoomTarget,pointBefore.zoomTarget)
 assert.ok(await p.locator('#burst').isDisabled())
 console.log('PASS pointing and manual burst in live mode do not change phase or rotate')
 await p.click('#record')
 await p.waitForSelector('#liveRec',{state:'visible'})
 await p.evaluate(()=>fixture='fist')
 await p.waitForFunction(()=>arReview.stats().phase==='scatter')
 console.log('PASS fist causes particle scatter')
 for(const d of [3,2,1]){
  await p.waitForFunction(d=>arReview.stats().digit===d,d)
  await p.waitForTimeout(555)
  await p.locator('#output').screenshot({path:out+'/particle-'+d+'.png'})
 }
 await p.waitForFunction(()=>arReview.stats().phase==='fireworks')
 console.log('PASS 3,2,1 particle countdown and automatic fireworks after fist')
 await p.waitForTimeout(900)
 await p.locator('#output').screenshot({path:out+'/fireworks-burst.png'})
 await p.waitForFunction(()=>arReview.stats().titleTurn>1&&arReview.stats().titleTurn<5)
 await p.locator('#output').screenshot({path:out+'/title-turn.png'})
 await p.waitForFunction(()=>arReview.stats().titleTurn>=2*Math.PI&&arReview.stats().captionAlpha>.95)
 await p.locator('#output').screenshot({path:out+'/mobile-fireworks.png'})
 const finale=await p.evaluate(()=>arReview.stats())
 assert.equal(finale.glyph,2027)
 assert.ok(finale.burstParticles>20000&&finale.fps>23)
 assert.ok(finale.blessingParticles>1000&&finale.captionAlpha===1&&finale.wishAlpha===1)
 await p.waitForTimeout(1000)
 assert.equal(await p.evaluate(()=>arReview.stats().titleTurn),2*Math.PI)
 assert.deepEqual(await p.evaluate(()=>[arReview.stats().captionAlpha,arReview.stats().wishAlpha]),[1,1])
 await p.locator('#output').screenshot({path:out+'/title-hold.png'})
 console.log('PASS stable one-turn year, readable blessing, enhanced GPU bursts',JSON.stringify(finale))
 await p.click('#record')
 await p.waitForSelector('#download',{state:'visible'})
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('#download')])
 const target=out+'/'+download.suggestedFilename()
 await download.saveAs(target);console.log('PASS saved',target)
 await p.click('#stop')
 assert.equal(await p.evaluate(()=>fixtureTracks[0].readyState),'ended')
 assert.equal(await p.evaluate(()=>document.querySelector('#camera').srcObject),null)
 console.log('PASS camera released')
 await p.setViewportSize({width:1280,height:800})
 await p.selectOption('#format','landscape')
 await p.click('#demo')
 await p.waitForFunction(()=>!document.querySelector('#burst').disabled)
 await p.waitForTimeout(1400)
 await p.screenshot({path:out+'/desktop-preview.png',fullPage:true})
 assert.equal(await p.locator('canvas#output').getAttribute('width'),'1280')
 await p.click('#burst')
 assert.equal(await p.evaluate(()=>arReview.stats().phase),'scatter')
 await p.waitForFunction(()=>arReview.stats().phase==='fireworks')
 // Every one of the existing public showroom point clouds is selectable
 // and actually reconstructs a model in AR mode.
 const groups=await p.locator('#model optgroup').evaluateAll(gs=>gs.map(g=>({brand:g.label,ids:[...g.children].map(o=>o.value)})))
 assert.equal(groups.length,5);assert.equal(groups.flatMap(g=>g.ids).length,22)
 for(const group of groups){
  for(const [i,id] of group.ids.entries()){
   if(await p.locator('#model').inputValue()===id){await p.click('#reset');await p.waitForFunction(()=>!document.querySelector('#summon').disabled)}
   else {await p.selectOption('#model',id)
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('粒子车就绪')&&!document.querySelector('#summon').disabled)}
   await p.click('#summon')
   await p.waitForFunction(()=>arReview.stats().phase==='car')
   if(i===0){await p.waitForTimeout(1350);await p.locator('#output').screenshot({path:out+'/fleet-'+id+'.png'})}
   console.log('PASS model',group.brand,id)
  }
 }
 assert.deepEqual(errors,[])
 assert.deepEqual(external,[])
 console.log('PASS desktop demo, no unexpected network request, no page errors')
}finally{await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve))}
