// Simulated camera, actual worker and renderer. Deliberately hold independent
// downloads, reverse their completion order, then fail gesture initialization.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
const base='http://127.0.0.1:4397/'
const server=await preview({appType:'mpa',build:{outDir:'docs'},preview:{host:'127.0.0.1',port:4397,strictPort:true}})
const image='data:image/jpeg;base64,'+await readFile((process.env.HAND_FIXTURES||'/tmp/r7-ar-qa')+'/right_hands.jpg','base64')
let browser
try{
 browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--disable-backgrounding-occluded-windows']})
 for(const mode of ['model-slow','gesture-slow','gesture-fail']){
  const p=await browser.newPage({viewport:{width:390,height:844}})
  let release,held=new Promise(r=>release=r)
  const matches=url=>url.includes('/gestures/')||url.includes('/assets/gesture-worker-')
  await p.route('**/*',async route=>{
   const url=route.request().url()
   if(!url.startsWith(base)&&!url.startsWith('data:')&&!url.startsWith('blob:'))return route.abort()
   if(mode==='model-slow'&&url.includes('/clouds/'))await held
   if(mode==='gesture-slow'&&matches(url))await held
   if(mode==='gesture-fail'&&url.includes('/gestures/'))return route.abort()
   return route.continue()
  })
  await p.addInitScript(src=>{
   const NativeWorker=window.Worker
   window.gestureReady=false;window.palmNow=false
   window.Worker=class extends NativeWorker{constructor(...args){super(...args);this.addEventListener('message',({data})=>{if(data.ready)window.gestureReady=true})}}
   Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){
    const c=document.createElement('canvas');c.width=c.height=400;const ctx=c.getContext('2d'),i=new Image();i.src=src;await i.decode()
    const draw=()=>{ctx.fillStyle='#d1d3d4';ctx.fillRect(0,0,400,400);if(window.palmNow)ctx.drawImage(i,350,0,370,382,85,65,230,238)}
    draw();const stream=c.captureStream(20),track=stream.getVideoTracks()[0];const timer=setInterval(()=>track.readyState==='ended'?clearInterval(timer):draw(),50);return stream
   }}})
  },image)
  try{
   await p.goto(base+'?review=1')
   await p.click('#start')
   if(mode==='model-slow'){
    await p.waitForFunction(()=>window.gestureReady,{},{timeout:90000})
    const status=await p.locator('#status').textContent()
    console.log(mode,'interim:',status)
    assert.ok(!/张掌召唤|张开手掌召唤/.test(status),status)
    assert.ok(await p.locator('#record').isDisabled())
    release()
   }else if(mode==='gesture-slow'){
    await p.waitForFunction(()=>arReview.stats().phase==='idle'&&document.querySelector('#status').textContent.includes('车型')&&window.gestureReady===false)
    // model arrives while worker script is held; wait enough to finish decoding.
    await p.waitForTimeout(2500)
    const status=await p.locator('#status').textContent()
    console.log(mode,'interim:',status)
    assert.ok(!/张掌召唤|张开手掌召唤/.test(status),status)
    assert.ok(await p.locator('#record').isDisabled())
    release()
   }else{
    await p.waitForFunction(()=>/手势.*(?:不可用|失败)/.test(document.querySelector('#status').textContent),{},{timeout:90000})
    await p.waitForTimeout(2500)
    const status=await p.locator('#status').textContent()
    console.log(mode,'settled:',status)
    assert.ok(/手势.*(?:不可用|失败)/.test(status),status)
    assert.ok(!/张掌召唤|张开手掌召唤/.test(status),status)
    assert.ok(await p.locator('#record').isDisabled())
    continue
   }
   await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('手势就绪')&&!document.querySelector('#record').disabled,{},{timeout:90000})
   await p.evaluate(()=>palmNow=true)
   await p.waitForFunction(()=>arReview.stats().phase==='car',{},{timeout:30000})
   console.log('PASS',mode,'summoned after both ready')
  }finally{release();await p.close()}
 }
}finally{await browser?.close();await new Promise(r=>server.httpServer.close(r))}
