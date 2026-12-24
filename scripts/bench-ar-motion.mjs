// Isolated real-browser benchmark: supplied public fixture only, never physical camera.
import {readFile,writeFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
const base='http://127.0.0.1:4396/'
const server=await preview({appType:'mpa',build:{outDir:'docs'},preview:{host:'127.0.0.1',port:4396,strictPort:true}})
const image='data:image/jpeg;base64,'+await readFile((process.env.HAND_FIXTURES||'/tmp/r7-ar-qa')+'/right_hands.jpg','base64')
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding']})
try{
 const p=await browser.newPage({viewport:{width:1280,height:800}})
 await p.route('**/*',r=>r.request().url().startsWith(base)||r.request().url().startsWith('data:')||r.request().url().startsWith('blob:')?r.continue():r.abort())
 await p.addInitScript(src=>{
  window.bench={active:false,frames:[],samples:[],stats:[]}
  const native=HTMLCanvasElement.prototype.getContext
  const oldDraw=CanvasRenderingContext2D.prototype.drawImage
  CanvasRenderingContext2D.prototype.drawImage=function(source,...args){
   if(bench.active&&this.canvas.id==='output'&&source.tagName==='VIDEO'&&bench.lastTick!==document.timeline.currentTime){
    bench.lastTick=document.timeline.currentTime
    bench.frames.push(performance.now());let s=window.arReview?.stats();if(s)bench.stats.push({time:performance.now(),roll:s.roll,yaw:s.yaw,rollTarget:s.rollTarget,yawTarget:s.yawTarget,budget:s.budget})
   }
   return oldDraw.call(this,source,...args)
  }
  const NativeWorker=window.Worker
  window.Worker=class extends NativeWorker{constructor(...a){super(...a);this.addEventListener('message',({data})=>{if(bench.active&&'sample' in data)bench.samples.push({time:performance.now(),latency:performance.now()-data.time,pose:data.sample?.pose,openness:data.sample?.openness,roll:data.sample?.palmRoll})})}}
  Object.defineProperty(navigator,'mediaDevices',{value:{async getUserMedia(){
   const c=document.createElement('canvas');c.width=1280;c.height=720;const ctx=c.getContext('2d'),i=new Image();i.src=src;await i.decode()
   const draw=()=>{
    const t=bench.active?(performance.now()-bench.start)/1000:0
    ctx.fillStyle='#d1d3d4';ctx.fillRect(0,0,1280,720);ctx.save();ctx.translate(640+110*Math.sin(t*2.2),360);ctx.rotate(.57*Math.sin(t*2.5));const scale=1+.14*Math.sin(t*1.8)
    ctx.scale(scale,scale);ctx.drawImage(i,350,0,370,382,-185,-191,370,382);ctx.restore()
   }
   draw();const stream=c.captureStream(30),track=stream.getVideoTracks()[0];const timer=setInterval(()=>track.readyState==='ended'?clearInterval(timer):draw(),1000/30);return stream
  }}})
 },image)
 await p.goto(base+'?review=1')
 await p.click('#start');await p.waitForFunction(()=>arReview.stats().phase==='car',{},{timeout:90000})
 await p.waitForTimeout(1800)
 const gpu=await p.evaluate(()=>{const g=document.createElement('canvas').getContext('webgl2'),ext=g?.getExtension('WEBGL_debug_renderer_info');return ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'})
 await p.evaluate(()=>{bench.start=performance.now();bench.active=true})
 await p.waitForTimeout(8000)
 const b=await p.evaluate(()=>{bench.active=false;return bench})
 const gaps=a=>a.slice(1).map((x,i)=>x-a[i]),pct=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.min(a.length-1,Math.floor(a.length*p))]
 const fg=gaps(b.frames),sg=gaps(b.samples.map(s=>s.time)),open=b.samples.filter(s=>s.pose==='Open_Palm')
 const changes=b.stats.slice(1).map((s,i)=>Math.abs(s.roll-b.stats[i].roll)+Math.abs(s.yaw-b.stats[i].yaw))
 const report={gpu,renderHz:b.frames.length/8,renderGapP95:pct(fg,.95),renderGapMax:Math.max(...fg),
  inferHz:b.samples.length/8,inferGapP95:pct(sg,.95),inferLatencyP95:pct(b.samples.map(s=>s.latency),.95),openRatio:open.length/b.samples.length,
  changingFrames:changes.filter(v=>v>.001).length,stillFrames:changes.filter(v=>v<=.001).length,budget:b.stats.at(-1)?.budget}
 console.log(JSON.stringify(report,null,2));if(process.env.BENCH_OUTPUT)await writeFile(process.env.BENCH_OUTPUT,JSON.stringify({report,...b}))
 await p.close()
}finally{await browser.close();await new Promise(r=>server.httpServer.close(r))}
