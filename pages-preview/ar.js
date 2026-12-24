import {createAR} from './ar-render.js'
import {makeTrigger,handAction} from './ar-logic.js'
import {loadModel} from './model-source.js'
const $=id=>document.getElementById(id),video=$('camera'),canvas=$('output')
const cars=JSON.parse($('fleet').textContent)
for(const brand of ['智界','问界','享界','尊界','尚界']){
 const group=document.createElement('optgroup');group.label=brand
 for(const car of cars.filter(c=>c.brand===brand)){
  const o=document.createElement('option');o.value=car.id;o.textContent=car.full+' · '+car.paints[0][0];group.append(o)
 }
 if(group.children.length)$('model').append(group)
}
const selected=()=>cars.find(c=>c.id===$('model').value)
if(cars.some(c=>c.id==='r7-2024'))$('model').value='r7-2024'
let view
try{view=createAR(canvas,video)}catch(e){$('status').textContent='此浏览器不支持 WebGL，请使用较新的系统浏览器。';throw e}
let cameraSession=null,modelAbort=null,loaded=null,recorder=null,recordStream=null,recordUrl=null,partialUrl=null,activeTake=null,recordStarted=0,recTimer=0,recording=false,finalizing=false,live=false,preview=false,modelState='idle',modelProgress=''
const status=s=>{$('status').textContent=s}
const modelReady=()=>view.ready&&loaded===selected()?.id
const liveReady=()=>live&&modelReady()&&cameraSession?.gestureState==='ready'
function readiness(){
 const model=modelReady()?'车型已就绪':modelState==='error'?'车型加载失败，请重新选择车型':'加载车型'+(modelProgress?' · '+modelProgress:'…')
 if(live){
  const state=cameraSession?.gestureState
  if(liveReady())status('手势就绪：张掌召唤，五指控车，握拳倒数')
  else{
   const g=state==='ready'?'手势已初始化':state==='error'?'手势识别不可用，请关闭相机重试或使用效果预览':'启动本地手势识别'+(cameraSession?.gestureProgress?' · '+cameraSession.gestureProgress:'…')
   status(model+'；'+g)
  }
 }else if(preview)status(modelReady()?'粒子车就绪 · 点击召唤':model)
 sync()
}
function sync(){
 $('summon').textContent='召唤 '+(selected()?.model||'爱车')
 $('start').disabled=!!cameraSession||recording||finalizing;$('stop').disabled=!cameraSession
 $('facing').disabled=!!cameraSession||recording||finalizing;$('format').disabled=recording||finalizing;$('model').disabled=recording||finalizing
 $('demo').disabled=!!cameraSession||recording||finalizing
 $('summon').disabled=!view.ready||loaded!==selected()?.id||!preview||view.phase!=='idle'
 $('burst').disabled=!preview||!view.ready||loaded!==selected()?.id||view.phase!=='car'
 $('record').disabled=finalizing||(!recording&&(!liveReady()||!canvas.captureStream||!window.MediaRecorder))
}
async function load(){
 const car=selected()
 if(loaded===car.id){modelState='ready';readiness();return true}
 modelAbort?.abort();const c=new AbortController();modelAbort=c;loaded=null;modelState='loading';modelProgress='';view.reset();readiness()
 try{
  const data=await loadModel(car,c.signal,p=>{if(c===modelAbort){modelProgress=Math.floor(p*100)+'%';readiness()}})
  if(c!==modelAbort||c.signal.aborted)return false
  view.setModel(data,car);loaded=car.id;modelState='ready';readiness()
  return true
 }catch(e){if(c===modelAbort&&!c.signal.aborted){modelState='error';readiness()};return false}
 finally{sync()}
}
function trackStop(stream){stream?.getTracks().forEach(t=>t.stop())}
function stop(reason=''){
 const session=cameraSession,wasRecording=!!activeTake;cameraSession=null;live=false
 if(session){clearTimeout(session.loop);clearTimeout(session.timeout);session.worker?.terminate();trackStop(session.stream)}
 modelAbort?.abort();modelAbort=null;modelState='idle';modelProgress='';video.pause();video.srcObject=null;view.reset();view.cameraMode(false,false);preview=false
 if(wasRecording)stopRecording(reason)
 $('sourceBadge').textContent='相机未开启';if(!wasRecording)status(reason.replace(/，录像中断$/,'')||'相机已关闭');sync()
}
function gesture(session){
 session.gestureState='loading';session.gestureProgress='';readiness()
 if(!window.Worker||!window.createImageBitmap){session.gestureState='error';readiness();return}
 let worker
 try{worker=new Worker(new URL('../src/gesture-worker.js',import.meta.url),{type:'module'})}
 catch{session.gestureState='error';readiness();return}
 session.worker=worker;let busy=false,last=-1
 const trigger=makeTrigger((action,s)=>{
  if(cameraSession!==session||!liveReady())return
  const command=handAction(action,view.phase)
  if(command==='summon')summon(view.transform(s),s)
  else if(command==='control')view.control(s)
  else if(command==='fireworks')fireworks()
 })
 function fail(){
  if(cameraSession!==session||session.gestureState==='error')return
  session.gestureState='error';clearTimeout(session.loop);clearTimeout(session.timeout);worker.terminate();readiness()
 }
 worker.onerror=worker.onmessageerror=fail
 const capture=async()=>{
  if(cameraSession!==session||session.gestureState!=='ready')return
  // One inference in flight, at most 25 fps. Avoid the previous 80 ms sampling ceiling.
  session.loop=setTimeout(capture,40)
  if(busy||video.readyState<2||last===video.currentTime)return
  busy=true;last=video.currentTime
  try{
   // Downsample inference only; recording remains full resolution.
   const ratio=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight))
   const rw=Math.max(1,Math.round(video.videoWidth*ratio)),rh=Math.max(1,Math.round(video.videoHeight*ratio))
   let frame
   try{frame=await createImageBitmap(video,{resizeWidth:rw,resizeHeight:rh,resizeQuality:'low'})}
   catch{
    const tmp=session.inferenceCanvas??=(document.createElement('canvas'))
    if(tmp.width!==rw||tmp.height!==rh){tmp.width=rw;tmp.height=rh}
    tmp.getContext('2d').drawImage(video,0,0,rw,rh);frame=await createImageBitmap(tmp)
   }
   if(cameraSession!==session||session.gestureState!=='ready'){frame.close();return}
   worker.postMessage({frame,time:performance.now()},[frame])
  }catch{fail()}
 }
 worker.onmessage=({data})=>{
  if(cameraSession!==session)return
  if(data.error)return fail()
  if(data.stage){session.gestureProgress=data.percent!=null?data.percent+'%':'初始化';readiness();return}
  if(data.ready){clearTimeout(session.timeout);session.gestureState='ready';readiness();capture();return}
  busy=false
  trigger(performance.now()-data.time>300?null:data.sample,data.time)
 }
 session.timeout=setTimeout(fail,90000)
 worker.postMessage({base:new URL('gestures/',document.baseURI).href})
}
async function start(){
 if(cameraSession)return
 if(!navigator.mediaDevices?.getUserMedia){status('摄像头仅支持 HTTPS 或本机地址，请使用安全连接。');return}
 const session={gestureState:'loading'};cameraSession=session;preview=false;view.reset();view.cameraMode(false,false);sync()
 status('等待相机权限…')
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:$('facing').value},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30,max:30}}})
  if(cameraSession!==session){trackStop(stream);return}
  session.stream=stream
  const track=stream.getVideoTracks()[0]
  if(!track)throw Error('无相机')
  track.addEventListener('ended',()=>{if(cameraSession===session)stop('相机已断开，录像中断')})
  const facing=track.getSettings().facingMode,mirror=facing==='user'||(!facing&&$('facing').value==='user')
  view.cameraMode(mirror);video.srcObject=stream;await video.play()
  if(cameraSession!==session)return
  live=true;$('sourceBadge').textContent=facing==='environment'?'后置相机 · 实拍':facing==='user'?'前置相机 · 实拍':'设备相机 · 实拍'
  status('相机已连接');sync()
  gesture(session)
  await load()
 }catch(e){if(cameraSession!==session)return;stop();status(e.name==='NotAllowedError'?'相机未授权，可以开启效果预览。':'无法启动相机，请检查设备或尝试效果预览。')}
}
async function demo(){preview=true;view.cameraMode(false,true);$('sourceBadge').textContent='效果预览 · 非实拍';if(await load())summon()}
function summon(p,s){
 if(!live&&!preview||!modelReady()||live&&(!s||!liveReady()))return
 if(view.summon(p,s)){
  status('爱车已召唤 · 转动手掌旋转，收放五指或前后移动缩放，握拳倒数');sync()
 }
}
function fireworks(){
 if(view.fireworks(true)){
  status('车身星尘散开 · 3、2、1 聚散后绽放烟花');sync()
 }
}
function size(){const landscape=$('format').value==='landscape';$('viewfinder').classList.toggle('landscape',landscape);view.resize(landscape?1280:720,landscape?720:1280)}
function endRecordUI(){
 clearInterval(recTimer);recording=false;$('record').classList.remove('recording');$('record').innerHTML='<i></i>录制合成视频';$('liveRec').hidden=true
}
function finishTake(t){
 if(t.finished)return
 t.finished=true;clearTimeout(t.watchdog);trackStop(t.stream)
 if(recordStream===t.stream)recordStream=null
 if(activeTake!==t)return
 activeTake=null;recorder=null;finalizing=false;endRecordUI()
 const keep=recordUrl?' · 上次成功录像仍可保存':''
 try{
  const type=t.recorder.mimeType||t.mime||'video/webm',blob=new Blob(t.chunks,{type})
  const ext=type.includes('mp4')?'mp4':'webm'
  if(t.issue||!t.stopRequested){
   const issue=t.issue||'录像意外中断'
   if(blob.size){
    const next=URL.createObjectURL(blob),old=partialUrl;partialUrl=next
    const a=$('partialDownload');a.href=next;a.download=t.name+'-可能不完整.'+ext;a.hidden=false
    if(old)URL.revokeObjectURL(old)
   }
   status(issue+(blob.size?' · 可尝试保存中断片段':'')+keep);sync();return
  }
  if(!blob.size){status('录像为空，请重新录制'+keep);sync();return}
  // A failed/empty attempt must never invalidate the last successful clip.
  // Only replace it after this normal stop has produced a nonempty Blob.
  const next=URL.createObjectURL(blob),old=recordUrl;recordUrl=next
  const a=$('download');a.href=next;a.download=t.name+'.'+ext;a.textContent='保存录像 ↓';a.hidden=false
  if(old)URL.revokeObjectURL(old)
  status('录像已完成 · 点击保存录像')
 }catch(e){status('本次录像保存失败，请重新录制'+keep)}
 sync()
}
function stopRecording(reason=''){
 const t=activeTake;if(!t||t.finished)return
 if(reason&&!t.issue)t.issue=reason
 if(t.stopRequested){if(t.issue){status(t.issue+' · 正在处理录像');if(!t.watchdog)t.watchdog=setTimeout(()=>finishTake(t),5000)}return}
 t.stopRequested=true;finalizing=true;endRecordUI();sync()
 if(t.issue)status(t.issue+' · 正在处理录像')
 try{if(t.recorder.state!=='inactive')t.recorder.stop()}
 catch(e){t.issue=t.issue||'录像中断';finishTake(t);return}
 // Normal encoders may need time to flush. A recorder error is expected to
 // deliver dataavailable/stop; recover the UI if a broken implementation does not.
 if(t.issue&&!t.finished)t.watchdog=setTimeout(()=>finishTake(t),5000)
}
function startRecording(){
 if(recording){stopRecording();return}
 if(finalizing)return
 if(!liveReady()||!canvas.captureStream||!window.MediaRecorder){status('浏览器不支持合成录像，请使用系统录屏');return}
 const types=['video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm']
 const mime=types.find(t=>MediaRecorder.isTypeSupported(t))
 let t
 try{
  recordStream=canvas.captureStream(30)
  const local=new MediaRecorder(recordStream,mime?{mimeType:mime,videoBitsPerSecond:6000000}:{videoBitsPerSecond:6000000})
  recorder=local
  t={recorder:local,stream:recordStream,mime,chunks:[],issue:'',finished:false,stopRequested:false,name:'beitaar-'+(selected()?.id||'car')+'-'+new Date().toISOString().replace(/[:.]/g,'-')}
  activeTake=t
  local.ondataavailable=e=>{if(!t.finished&&e.data?.size)t.chunks.push(e.data)}
  local.onstop=()=>finishTake(t)
  local.onerror=()=>{
   if(activeTake!==t||t.finished)return
   stopRecording('录像失败')
  }
  local.start(300);recording=true;recordStarted=performance.now()
  // Keep the previous download reachable until the new file is confirmed.
  if(recordUrl)$('download').textContent='保存上次成功录像 ↓'
  $('record').classList.add('recording');$('record').innerHTML='<i></i>停止录制';$('liveRec').hidden=false;$('duration').textContent='00:00'
  recTimer=setInterval(()=>{const elapsed=Math.floor((performance.now()-recordStarted)/1000);$('duration').textContent=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0')},250);sync()
 }catch(e){
  if(t)t.finished=true;activeTake=null;recorder=null;trackStop(recordStream);recordStream=null;finalizing=false;endRecordUI();sync()
  status('当前浏览器不能录制，请用系统录屏'+(recordUrl?' · 上次成功录像仍可保存':''))
 }
}
$('start').onclick=start;$('stop').onclick=()=>stop();$('demo').onclick=demo;$('summon').onclick=()=>summon();$('burst').onclick=()=>{if(preview)fireworks()}
$('reset').onclick=()=>{view.reset();if(live&&!liveReady())readiness();else{status('特效已清空 · 重新召唤');sync()}}
$('format').onchange=size;$('model').onchange=()=>{sync();if(live||preview)load()}
$('record').onclick=startRecording
canvas.addEventListener('pointerdown',e=>{if(!preview)return;const r=canvas.getBoundingClientRect();const p={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};view.place(p);if(view.phase==='idle')summon(p)})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&cameraSession)stop('页面离开前台，录像中断')})
window.addEventListener('pagehide',e=>{stop('页面离开前台，录像中断');if(e.persisted)return;modelAbort?.abort();view.dispose();if(recordUrl)URL.revokeObjectURL(recordUrl);if(partialUrl)URL.revokeObjectURL(partialUrl)})
size();sync()
if(new URLSearchParams(location.search).has('review'))window.arReview={stats:()=>view.stats()}
