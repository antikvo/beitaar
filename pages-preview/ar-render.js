import * as T from 'three'
import {decode} from './vehicle.js'
import {makeCelebration,drawCountdownHalo} from './ar-celebration.js'
import {coverRect,palmAnchor,phaseAt,scatterDuration,stardustFrame,palmControlFrame,validPalm,finaleMotion} from './ar-logic.js'
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
const ease=v=>1-Math.pow(1-clamp(v),3)
const rnd=(n)=>{const t=Math.sin(n*127.1+311.7)*43758.5453;return t-Math.floor(t)}
export function createAR(canvas,video){
 const ctx=canvas.getContext('2d'),renderer=new T.WebGLRenderer({alpha:true,antialias:false,preserveDrawingBuffer:false})
 renderer.setClearColor(0,0);renderer.setPixelRatio(1)
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100)
 camera.position.z=8
 const root=new T.Group();scene.add(root)
 let points,created=0,started=null,anchor={x:.5,y:.48},target={...anchor},phase='idle',mirror=false,preview=false,frame=0,now=0,ready=false,countdown=true
 let lastDraw=0,nextDraw=0,samples=0,windowStart=0,fps=0,budget=180000,slow=0,fast=0
 let yaw=.7,pitch=.12,yawTarget=.7,pitchTarget=.12,roll=0,rollTarget=0,zoom=1,zoomTarget=1,digit=0,palmBase=null,glyph=0,disperse=0,titleTurn=0,captionAlpha=0
 const captions=new Map()
  function resize(w,h){
  canvas.width=w;canvas.height=h
  const a=w/h
  camera.left=-2.6*a;camera.right=2.6*a;camera.top=2.6;camera.bottom=-2.6;camera.updateProjectionMatrix()
  renderer.setSize(w,h,false);captions.clear()
  burstFx.material.uniforms.aspect.value=w/h
  burstFx.material.uniforms.shortSide.value=Math.min(w,h)
 }
 function glyphPoints(value,n){
  // Raster only for sampling. Actual instanced points have depth, soft edges and
  // variable sizes; no opaque text or canvas overlay is drawn.
  const finale=value===2027
  const surface=document.createElement('canvas');surface.width=640;surface.height=320
  const c=surface.getContext('2d',{willReadFrequently:true})
  c.fillStyle='white';c.textAlign='center';c.textBaseline='middle'
  if(finale){
   c.font='700 220px Arial, sans-serif';c.fillText('2027',320,160)
  }else{
   c.font='600 276px Arial, sans-serif';c.fillText(String(value),320,160)
  }
  const data=c.getImageData(0,0,640,320).data,pts=[]
  let minX=640,maxX=0,minY=320,maxY=0
  for(let y=0;y<320;y++)for(let x=0;x<640;x++)if(data[(y*640+x)*4+3]>70){
   pts.push([x,y]);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)
  }
  const q=new Float32Array(n*3),h=Math.max(1,maxY-minY),cx=(minX+maxX)/2,cy=(minY+maxY)/2
  for(let i=0;i<n;i++){
   const pt=pts[Math.floor(rnd(i*13+value*17)*pts.length)]
   q[i*3]=(pt[0]-cx+(rnd(i+value)-.5)*5)/h
   q[i*3+1]=(cy-pt[1]+(rnd(i+value*23)-.5)*5)/h
   q[i*3+2]=(rnd(i*17+value*31)-.5)*(finale?.18:.36)
  }
  return new T.BufferAttribute(q,3)
 }
 function setModel(buffer,item){
  if(points){root.remove(points);points.geometry.dispose();points.material.dispose()}
  const original=decode(buffer),position=original.getAttribute('position'),info=original.getAttribute('info'),tint=original.getAttribute('tint')
  original.computeBoundingBox()
  const b=original.boundingBox,center=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3()),span=Math.max(size.x,size.y,size.z)
  const n=Math.min(180000,position.count),p=new Float32Array(n*3),colors=new Float32Array(n*3),seeds=new Float32Array(n)
  const paint=new T.Color(item.paints[0][1]).convertLinearToSRGB(),headlight=new T.Color(1,.95,.8),taillight=new T.Color(1,.23,.16)
  for(let i=0;i<n;i++){
   const j=Math.floor(i*position.count/n),k=i*3,part=info.getX(j)
   p[k]=(position.getX(j)-center.x)*2.1/span;p[k+1]=(position.getY(j)-center.y)*2.1/span;p[k+2]=(position.getZ(j)-center.z)*2.1/span
   const col=part===1?paint:part===3?headlight:part===4?taillight:null
   colors[k]=col?col.r:Math.max(.18,tint.getX(j)*.95)
   colors[k+1]=col?col.g:Math.max(.18,tint.getY(j)*.95)
   colors[k+2]=col?col.b:Math.max(.22,tint.getZ(j)*.95)
   seeds[i]=rnd(j+1)
  }
  original.dispose()
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('ink',new T.BufferAttribute(colors,3));g.setAttribute('seed',new T.BufferAttribute(seeds,1))
  g.setAttribute('digit3',glyphPoints(3,n));g.setAttribute('digit2',glyphPoints(2,n));g.setAttribute('digit1',glyphPoints(1,n));g.setAttribute('year',glyphPoints(2027,n))
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.NormalBlending,
   uniforms:{time:{value:0},gather:{value:0},scatter:{value:0},pixels:{value:1},fade:{value:1},numbering:{value:0},digit:{value:3},digitDisperse:{value:0},glyphTime:{value:0},yearTurn:{value:0},yearTilt:{value:0},numCenter:{value:new T.Vector2()},numScale:{value:new T.Vector2(1,1)}},
   vertexShader:`
    attribute vec3 ink;attribute float seed;attribute vec3 digit3,digit2,digit1,year;
    uniform float time,gather,scatter,pixels,fade,numbering,digit,digitDisperse,glyphTime,yearTurn,yearTilt;
    uniform vec2 numCenter,numScale;varying vec3 rgb;varying float opacity;varying float star;varying float starMode;
    void main(){
     float a=seed*6.28318,b=fract(seed*23.75)*6.28318;vec3 dir=normalize(vec3(cos(a)*sin(b),cos(b),sin(a)*sin(b))+.001);
     vec3 origin=dir*(.6+seed*2.2);vec3 p=mix(origin,position,gather)+dir*scatter*(1.1+2.5*seed);
     p.y+=.04*sin(time*2.+seed*54.)*(1.-gather+scatter);
     vec4 car=projectionMatrix*modelViewMatrix*vec4(p,1.);
     float finale=step(50.,digit),d=smoothstep(0.,1.,digitDisperse);
     vec3 shape=finale>.5?year:digit>2.5?digit3:digit>1.5?digit2:digit1;
     // At full dispersion all silhouettes converge to the same moving cloud,
     // so changing the glyph cannot cause an abrupt snap.
     vec3 q=shape*(1.-d)*mix(1.,.49,finale)+dir*d*(.65+seed*.78);
     q+=dir*mix(.014,.003,finale)*sin(seed*75.+time*2.);
     float turn=mix(sin(glyphTime*3.5)*.48,yearTurn,finale),tilt=mix(sin(glyphTime*1.8)*.12,yearTilt,finale);
     q=vec3(q.x*cos(turn)+q.z*sin(turn),q.y,-q.x*sin(turn)+q.z*cos(turn));
     q=vec3(q.x,q.y*cos(tilt)-q.z*sin(tilt),q.y*sin(tilt)+q.z*cos(tilt));
     float perspective=1./max(.72,1.-q.z*.26);
     vec2 digitPos=numCenter+(q.xy*perspective+vec2(.095*sin(glyphTime*3.5),.025*cos(glyphTime*2.2))*(1.-finale))*numScale;
     gl_Position=mix(car,vec4(digitPos,0.,1.),numbering);
     float starSize=(2.35+3.3*pow(fract(seed*928.67),7.))*perspective;
     gl_PointSize=clamp(mix(1.85+2.6*pow(seed,12.)+scatter*.6,starSize,numbering)*pixels,1.,7.);
     rgb=mix(ink*1.12+vec3(.10,.08,.15),vec3(1.,.75,.33),scatter*.7);
     rgb=mix(rgb,vec3(1.,.96,.83),smoothstep(.985,.999,seed)*.85);
     float glint=fract(seed*442.97),twinkle=.62+.38*sin(seed*74.+time*4.);
     vec3 gold=mix(vec3(1.,.65,.24),vec3(1.,.98,.87),glint);
     gold=mix(gold,vec3(.95,.85,1.),step(.95,glint)*.45);
     rgb=mix(rgb,gold,numbering*.98);
     // Keep the dense car, but only a randomized few thousand glitter points
     // form each numeral; the rest disappear gradually as the car scatters.
     float sparse=1.-step(mix(.035,.055,finale),seed);
     float nebula=(1.-step(.10,seed))*d*.15;
     opacity=fade*mix(.67+twinkle*.30,(sparse*(.60+twinkle*.40)+nebula)*mix(.65,1.,perspective),numbering);
     star=numbering*step(.84,glint);starMode=numbering;
    }`,
   fragmentShader:`varying vec3 rgb;varying float opacity,star,starMode;void main(){
    vec2 p=(gl_PointCoord-.5)*2.;float r=dot(p,p);
    if(r>1.||opacity<.01)discard;
    float core=exp(-3.5*r),halo=.40*exp(-1.9*r);
    float rays=star*.35*(exp(-30.*p.x*p.x-3.*p.y*p.y)+exp(-30.*p.y*p.y-3.*p.x*p.x));
    float shape=mix(exp(-2.8*r),min(1.,core+halo+rays)*(1.-smoothstep(.58,1.,r)),starMode);
    gl_FragColor=vec4(rgb,opacity*shape);
   }`

  })
  points=new T.Points(g,m);points.frustumCulled=false;root.add(points);points.renderOrder=10;ready=true;points.geometry.setDrawRange(0,Math.min(budget,n));reset()
 }
 function follow(p){target={x:clamp(p.x,.14,.86),y:clamp(p.y,.19,.81)}}
 function place(p){follow(p);anchor={...target}}
 function summon(p,s){if(!ready||phase!=='idle')return false;if(p)place(p);palmBase=validPalm(s)?{...s}:null;phase='car';created=performance.now()/1000;started=null;digit=0;return true}
 function fireworks(shouldCountdown=true){if(phase!=='car'||!ready)return false;countdown=shouldCountdown;phase=countdown?'scatter':'fireworks';started=performance.now()/1000;return true}
 function cancelCountdown(){if(phase==='countdown'||phase==='scatter'){phase='car';started=null;digit=0;return true}return false}
 function control(s){
  follow(transform(s))
  if(!palmBase&&validPalm(s))palmBase={...s}
  const p=palmControlFrame(palmBase,s,mirror)
  if(p){yawTarget=p.yaw;pitchTarget=p.pitch;rollTarget=p.roll;zoomTarget=p.zoom}
 }
 function reset(){phase='idle';started=null;digit=0;yaw=yawTarget=.7;pitch=pitchTarget=.12;roll=rollTarget=0;zoom=zoomTarget=1;palmBase=null;glyph=0;disperse=0;titleTurn=0;captionAlpha=0;place({x:.5,y:.48});if(burstFx)burstFx.visible=false}
 function cameraMode(isMirror,isPreview=false){mirror=isMirror;preview=isPreview}
 function background(w,h){
  ctx.fillStyle='#0a1013';ctx.fillRect(0,0,w,h)
  if(video.readyState>=2&&video.videoWidth&&video.srcObject){
   const r=coverRect(video.videoWidth,video.videoHeight,w,h)
   ctx.save();if(mirror){ctx.translate(w,0);ctx.scale(-1,1)}
   ctx.drawImage(video,r.x,r.y,r.w,r.h);ctx.restore()
  }else if(preview){
   const g=ctx.createRadialGradient(w*.5,h*.42,0,w*.5,h*.42,h*.7)
   g.addColorStop(0,'#23303a');g.addColorStop(1,'#071016');ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
   ctx.fillStyle='#bac9c6';ctx.font= Math.round(Math.max(20,w*.028))+'px system-ui';ctx.textAlign='center';ctx.fillText('效果预览 · 非实拍',w/2,h*.92)
  }else{
   ctx.fillStyle='#9eaeac';ctx.font=Math.round(Math.max(20,w*.032))+'px system-ui';ctx.textAlign='center';ctx.fillText('开启相机，开始拍摄',w/2,h*.5)
  }
 }
 // Two cached sharply readable gold-letter stamps. Tiny bright edge
 // sparkles match the particle numerals without breaking the glyph strokes.
 function captionStamp(value,size,weight){
  const px=Math.round(size),key=value+'-'+px
  if(captions.has(key))return captions.get(key)
  const stamp=document.createElement('canvas'),s=stamp.getContext('2d')
  const font=weight+' '+px+'px "PingFang SC","Noto Sans CJK SC",sans-serif'
  s.font=font;stamp.width=Math.ceil(s.measureText(value).width+px*.8);stamp.height=Math.ceil(px*1.8)
  s.font=font;s.textAlign='center';s.textBaseline='middle'
  const x=stamp.width/2,y=stamp.height/2
  s.lineJoin='round';s.strokeStyle='rgba(18,12,8,.82)';s.lineWidth=Math.max(2,px*.065);s.strokeText(value,x,y)
  s.shadowColor='#ffb23b';s.shadowBlur=px*.15
  const g=s.createLinearGradient(0,y-px*.5,0,y+px*.5)
  g.addColorStop(0,'#fffbe8');g.addColorStop(.48,'#ffe5a6');g.addColorStop(1,'#ffbc55')
  s.fillStyle=g;s.fillText(value,x,y);s.shadowBlur=0
  // Crisp face and a light dusting on the edges, rather than dense, unreadable particles.
  s.fillStyle=g;s.fillText(value,x,y)
  captions.set(key,stamp);return stamp
 }
 function drawBlessing(w,h,st,fade){
  const motion=finaleMotion(st.age),short=Math.min(w,h),yearY=h*.40
  captionAlpha=motion.caption*fade
  if(captionAlpha<=.01)return
  const y=yearY+short*.225
  const stamp=captionStamp('新 年 快 乐',short*.085,700)
  const wish=captionStamp('平安顺遂 · 继续出发',short*.049,600)
  ctx.save();ctx.globalAlpha=captionAlpha
  // Local contrast curtain, leaving the surrounding fireworks and camera visible.
  const g=ctx.createRadialGradient(w*.5,y,short*.035,w*.5,y,short*.40)
  g.addColorStop(0,'rgba(12,7,4,.62)');g.addColorStop(.6,'rgba(12,7,4,.30)');g.addColorStop(1,'rgba(12,7,4,0)')
  ctx.fillStyle=g;ctx.fillRect(w*.5-short*.42,y-short*.25,short*.84,short*.58)
  ctx.drawImage(stamp,w*.5-stamp.width*.5,y-stamp.height*.5)
  ctx.strokeStyle='rgba(255,218,142,.75)';ctx.lineWidth=Math.max(1,short*.0015)
  const line=short*.13,edge=stamp.width*.5+short*.018
  for(const sign of [-1,1]){ctx.beginPath();ctx.moveTo(w*.5+sign*edge,y);ctx.lineTo(w*.5+sign*(edge+line),y);ctx.stroke()}
  ctx.globalAlpha=motion.wish*fade
  ctx.drawImage(wish,w*.5-wish.width*.5,y+short*.092-wish.height*.5)
  ctx.restore()
 }
 const burstFx=makeCelebration(scene)
 function draw(ms){
  frame=requestAnimationFrame(draw)
  // Camera and output are 30 FPS. Skip redundant 60/120Hz copies.
  if(ms+1<nextDraw)return
  nextDraw=Math.max(nextDraw+1000/30,ms-5)
  const delta=lastDraw?Math.min(.2,(ms-lastDraw)/1000):1/30;lastDraw=ms
  if(!windowStart)windowStart=ms
  samples++
  if(ms-windowStart>=1000){
   fps=samples*1000/(ms-windowStart);samples=0;windowStart=ms
   if(fps<23){slow++;fast=0}else if(fps>28){fast++;slow=0}else{slow=fast=0}
   if(slow>=2){budget=Math.max(85000,Math.round(budget*.78));slow=0}
   if(fast>=5){budget=Math.min(180000,Math.round(budget*1.12));fast=0}
   if(points)points.geometry.setDrawRange(0,Math.min(budget,points.geometry.attributes.position.count))
   canvas.dataset.fps=String(Math.round(fps))
  }
  now=ms/1000;const w=canvas.width,h=canvas.height
  const a=1-Math.exp(-delta/.085)
  anchor.x+=(target.x-anchor.x)*a;anchor.y+=(target.y-anchor.y)*a
  yaw+=(yawTarget-yaw)*a;pitch+=(pitchTarget-pitch)*a;roll+=(rollTarget-roll)*a;zoom+=(zoomTarget-zoom)*a
  background(w,h)
  const time=started===null?null:now-started,st=time===null?null:phaseAt(time,countdown)
  if(st){phase=st.phase;digit=st.phase==='countdown'?st.digit:0}
  if(st){ctx.fillStyle='rgba(1,4,10,'+(st.phase==='fireworks'?.46:.24)+')';ctx.fillRect(0,0,w,h)}
  if(st?.phase==='countdown')drawCountdownHalo(ctx,w,h,clamp(anchor.x,.29,.71),clamp(anchor.y,.25,.75),st)
  if(st?.phase==='fireworks'&&st.age<.40){
   const light=1-ease(st.age/.4),r=Math.min(w,h)*.72
   const g=ctx.createRadialGradient(w*.5,h*.30,0,w*.5,h*.30,r)
   g.addColorStop(0,'rgba(255,214,127,'+(.39*light)+')');g.addColorStop(1,'rgba(255,214,127,0)')
   ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
  }
  const showCar=points&&phase!=='idle'
  const fade=st?.phase==='fireworks'?1-ease(Math.max(0,(st.age-7.1)/1.7)):1
  root.visible=Boolean(showCar&&fade>.01)
  burstFx.visible=st?.phase==='fireworks'&&st.age<9.2
  if(burstFx.visible)burstFx.material.uniforms.age.value=st.age
  if(root.visible){
   const age=Math.max(0,now-created)
   const spread=st?.phase==='scatter'?ease(st.age/scatterDuration):st?.phase==='countdown'?1:st?.phase==='fireworks'?ease(st.age/1.15):0
   const effect=stardustFrame(st)
   const u=points.material.uniforms;u.time.value=now;u.gather.value=ease(age/1.25);u.scatter.value=spread;u.fade.value=fade
   u.pixels.value=Math.max(1,Math.min(w,h)/650)
   glyph=effect.glyph;disperse=effect.disperse
   u.numbering.value=countdown?effect.mix:0
   u.digit.value=effect.glyph;u.digitDisperse.value=effect.disperse
   u.glyphTime.value=st?.phase==='countdown'?(3-st.digit)+st.age:st?.phase==='fireworks'?3+st.age:0
   const finale=effect.glyph===2027
   const motion=finaleMotion(finale?st.age:0);titleTurn=motion.turn
   u.yearTurn.value=motion.turn;u.yearTilt.value=motion.tilt
   const titleCenter=finale?ease((st.age-.48)/.36):0
   u.numCenter.value.set((clamp(anchor.x,.29,.71)*2-1)*(1-titleCenter),(1-clamp(anchor.y,.25,.75)*2)*(1-titleCenter)+.20*titleCenter)
   const side=Math.min(w,h)*1.12
   u.numScale.value.set(side/w,side/h)
   root.position.set((anchor.x-.5)*(camera.right-camera.left),(.5-anchor.y)*5.2,0)
   root.rotation.set(pitch,yaw,roll);root.scale.setScalar(Math.min(1,(camera.right-camera.left)/2.8)*.88*zoom)
  }
  if(root.visible||burstFx.visible){renderer.render(scene,camera);ctx.drawImage(renderer.domElement,0,0,w,h)}
  if(st?.phase==='fireworks'&&st.age>1.65&&fade>.01)drawBlessing(w,h,st,fade)
  if(root.visible&&phase==='car'){ctx.save();ctx.translate(anchor.x*w,(anchor.y+.085)*h);ctx.scale(1,.26);ctx.strokeStyle='rgba(255,221,149,'+(.42*fade)+')';ctx.lineWidth=Math.max(1,w*.003);ctx.beginPath();ctx.arc(0,0,w*2.1*root.scale.x/(camera.right-camera.left)*.56,0,Math.PI*2);ctx.stroke();ctx.restore()}
 }
 resize(canvas.width,canvas.height);frame=requestAnimationFrame(draw)
 function transform(s){
   const r=coverRect(video.videoWidth||canvas.width,video.videoHeight||canvas.height,canvas.width,canvas.height)
   return palmAnchor(s,r,canvas.width,canvas.height,mirror)
 }
 return {resize,setModel,summon,fireworks,cancelCountdown,follow,control,reset,place,cameraMode,transform,
 get phase(){return phase},get ready(){return ready},
 stats(){return {phase,digit,fps,budget,yaw,pitch,roll,zoom,yawTarget,pitchTarget,rollTarget,zoomTarget,glyph,disperse,titleTurn,captionAlpha,burstParticles:burstFx.geometry.attributes.position.count,anchor:{...anchor},target:{...target}}},
 dispose(){cancelAnimationFrame(frame);renderer.dispose();points?.geometry.dispose();points?.material.dispose();burstFx.geometry.dispose();burstFx.material.dispose()}}
}
