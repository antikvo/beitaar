// Coordinates from the shared worker are mirrored. Rear camera video is not.
export function coverRect(sw,sh,w,h) {
 const scale=Math.max(w/sw,h/sh),dw=sw*scale,dh=sh*scale
 return {x:(w-dw)/2,y:(h-dh)/2,w:dw,h:dh}
}
export function mapHand(s,r,w,h,mirror) {
 const clamp=v=>Math.max(.12,Math.min(.88,v))
 return {x:clamp((r.x+(mirror?s.x:1-s.x)*r.w)/w),
         y:clamp((r.y+s.y*r.h)/h)}
}
export function palmAnchor(s,r,w,h,mirror) {
 const p=mapHand({x:s.palmX??s.x,y:s.palmY??s.y},r,w,h,mirror)
 return {x:Math.max(.14,Math.min(.86,p.x)),y:Math.max(.19,Math.min(.81,p.y-.12))}
}
// Camera crop and mirror are shared by the palm support point and all finger
// occlusion landmarks. Unlike the model target, the mask is never clamped.
export function palmContact(s,r,w,h,mirror){
 const project=(x,y,z=0)=>({x:(r.x+(mirror?x:1-x)*r.w)/w,y:(r.y+y*r.h)/h,z})
 const palm=project(s.palmX??s.x,s.palmY??s.y)
 const fingers=s.landmarks?.length===21?s.landmarks.map(p=>project(...p)):[]
 const depth=fingers.length?[0,5,9,13,17].reduce((a,i)=>a+fingers[i].z,0)/5:0
 return {...palm,fingers,depth,span:Math.max(0,(s.palmSpan||0)*Math.max(r.w,r.h)),spanSource:s.palmSpan||0}
}
// Phase gated: only a classified open palm can summon; the geometric
// continuation is permitted solely for a car already in the palm.
export function handAction(action,phase){
 if(action==='palm')return phase==='idle'?'summon':phase==='car'?'control':null
 if(action==='adjust')return phase==='car'?'control':null
 return phase==='car'&&action==='fist'?'fireworks':null
}
export function makeTrigger(emit) {
 let candidate='',since=0,last=-Infinity,latched='',lastSeen=-Infinity,lastPalm=-Infinity
 return (s,time)=>{
  const pose=s?.pose||''
  const kind=pose==='Open_Palm'?'palm':pose==='Closed_Fist'?'fist':
    (!pose||pose==='None')&&validPalm(s)&&s.openness>=.62&&!s.point&&!s.grip&&!s.ambiguous?'adjust':''
  if(time-last>300||time<last){candidate='';since=time}
  if(time-lastSeen>650){latched='';lastPalm=-Infinity}
  last=time
  if(!s){candidate='';return}
  lastSeen=time
  if(kind!==candidate){candidate=kind;since=time}
  if(kind==='palm'){
   if(time-since>=150||time-lastPalm<350){lastPalm=time;latched='palm';emit('palm',s)}
   return
  }
  if(kind==='adjust'){
   if(time-lastPalm<350){lastPalm=time;emit('adjust',s)}
   return
  }
  if(kind==='fist'&&time-since>=200&&latched!=='fist'){latched='fist';lastPalm=-Infinity;emit('fist',s)}
  else if(!kind&&time-since>=150){latched='';lastPalm=-Infinity}
 }
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
const deltaAngle=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
export const validPalm=s=>!!s&&[s.palmSpan,s.fingerSpread,s.palmYaw,s.palmPitch,s.palmRoll].every(Number.isFinite)&&s.palmSpan>.01&&s.fingerSpread>.1
export function palmControlFrame(base,s,mirror){
 if(!validPalm(base)||!validPalm(s))return null
 const dir=mirror?-1:1
 const dead=(v,d)=>Math.abs(v)<=d?0:Math.sign(v)*(Math.abs(v)-d)
 const zoom=clamp(Math.pow(s.palmSpan/base.palmSpan,.80)*Math.pow(s.fingerSpread/base.fingerSpread,1.15),.50,1.70)
 return {zoom,yaw:.7+dir*clamp(dead(deltaAngle(s.palmYaw,base.palmYaw),.035)*2.4,-1.8,1.8),
  pitch:clamp(.12+dead(deltaAngle(s.palmPitch,base.palmPitch),.035)*1.65,-.72,.82),
  roll:dir*clamp(dead(deltaAngle(s.palmRoll,base.palmRoll),.035)*.8,-.52,.52)}
}
// Every numeral has its own explosion/assembly; no direct 3-to-2 silhouette interpolation.
export function stardustFrame(st){
 if(!st)return {glyph:3,disperse:0,mix:0}
 if(st.phase==='countdown'){
  const a=st.age
  if(st.digit===3)return {glyph:3,disperse:1-clamp(a/.36,0,1),mix:clamp(a/.26,0,1)}
  if(a<.19)return {glyph:st.digit+1,disperse:clamp(a/.19,0,1),mix:1}
  return {glyph:st.digit,disperse:1-clamp((a-.19)/.23,0,1),mix:1}
 }
 if(st.phase==='fireworks'){
  if(st.age<.48)return {glyph:1,disperse:clamp(st.age/.48,0,1),mix:1}
  return {glyph:2027,disperse:1-clamp((st.age-.48)/.8,0,1),mix:1}
 }
 return {glyph:3,disperse:0,mix:0}
}
export const scatterDuration=.7
export function phaseAt(t,countdown=true) {
 if(!countdown)return {phase:'fireworks',age:Math.max(0,t)}
 if(t<scatterDuration)return {phase:'scatter',age:Math.max(0,t)}
 const elapsed=t-scatterDuration
 if(elapsed<3){const second=Math.floor(elapsed);return {phase:'countdown',digit:3-second,age:elapsed-second}}
 return {phase:'fireworks',age:elapsed-3}
}

// One deliberately slow revolution; no oscillation after the title settles.
export function finaleMotion(age) {
 const s=x=>{const t=clamp(x,0,1);return t*t*(3-2*t)}
 const turn=2*Math.PI*s((age-1.25)/3)
 return {turn,tilt:age>=4.25?0:.07*Math.sin(turn),caption:s((age-1.65)/.8),wish:s((age-2.45)/.9)}
}
