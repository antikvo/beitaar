import * as T from 'three'
const rnd=n=>{const t=Math.sin(n*127.1+311.7)*43758.5453;return t-Math.floor(t)}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
// Asymmetric volleys, overlapping shells, and a broad final fan. Distances
// are in fractions of the short canvas side, independent of its orientation.
const shots=[
 [.50,.30,0,.86,0,0],[.17,.18,.23,.68,1,1],[.84,.18,.47,.72,2,0],
 [.25,.57,.95,.76,3,2],[.79,.54,1.25,.70,4,1],[.50,.10,1.65,.70,5,1],
 [.10,.39,2.10,.58,6,0],[.90,.37,2.38,.64,1,2],[.48,.73,2.75,.65,0,2],
 [.21,.27,3.05,.80,2,0],[.82,.25,3.38,.78,3,0],[.51,.13,3.75,.84,4,1],
 [.12,.68,4.22,.65,5,2],[.88,.69,4.47,.67,6,1],
 [.27,.23,4.95,.85,0,2],[.74,.23,5.10,.85,1,2],[.50,.35,5.38,.94,2,1]
]
const colors=[[1,.66,.14],[1,.14,.30],[.16,.77,1],[.18,1,.56],[1,.28,.78],[.53,.32,1],[1,.43,.12]]
export function makeCelebration(scene){
 const positions=[],bursts=[],rays=[],details=[],inks=[]
 function add(b,r,d,col){positions.push(0,0,0);bursts.push(...b);rays.push(...r);details.push(...d);inks.push(...col)}
 for(let j=0;j<shots.length;j++){
  const [x,y,at,power,color,style]=shots[j],b=[x,y,at,power],c=colors[color]
  // Fibonacci sphere projection, or a layered petal/ring shell.
  for(let i=0;i<175;i++){
   const k=j*177+i,phi=i*2.399963+j*.37,z=1-2*(i+.5)/175
   const sphere=Math.sqrt(1-z*z)
   let radius=style===1?.67+.31*rnd(k*3):style===2?(.44+.53*rnd(k*3))*(.87+.13*Math.cos(phi*7)):sphere*(.85+.15*rnd(k*3))
   const speed=radius*(.86+.28*rnd(k+79)),dir=[Math.cos(phi),Math.sin(phi)]
   const brightness=.62+.38*rnd(k*7),lifetime=style===2?3.4:2.75+.6*rnd(k*11)
   const col=i%7===0?[1,.90,.52]:i%11===0?[.72,.9,1]:c
   for(let tail=0;tail<9;tail++)add(b,[dir[0],dir[1],speed,brightness],[tail,lifetime,style,0],col)
  }
  // Shooting comets reach the shell centre just before it opens.
  for(let tail=0;tail<18;tail++)add(b,[.06*(j%2?1:-1),0,0,1],[tail,.85,0,1],c)
 }
 // Gold foil drifts mostly around the edges after the initial flash.
 for(let i=0;i<180;i++){
  const side=i%2===0?0:1,x=side?.76+.22*rnd(i*41):.02+.22*rnd(i*41)
  add([x,-.04,1.8+3.5*rnd(i*9),1],[rnd(i*17),rnd(i*19),.12+.26*rnd(i*23),.6+.4*rnd(i*37)],[0,4,0,2],colors[(i%4===0)?i%colors.length:0])
 }
 const g=new T.BufferGeometry()
 for(const [name,data,size] of [['position',positions,3],['burst',bursts,4],['ray',rays,4],['detail',details,4],['ink',inks,3]])
  g.setAttribute(name,new T.Float32BufferAttribute(data,size))
 const m=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{age:{value:0},aspect:{value:1},shortSide:{value:720}},
  vertexShader:`
   attribute vec4 burst,ray,detail;attribute vec3 ink;
   uniform float age,aspect,shortSide;varying vec3 col;varying float opacity,kind,angle,head;
   void main(){
    float t=age-burst.z,tail=detail.x;kind=detail.w;col=ink;head=1.-step(.5,tail);
    vec2 aspectFit=vec2(min(1.,1./aspect),min(1.,aspect));
    vec2 pt=burst.xy;float size=1.;
    if(kind<.5){
     float lag=tail*(detail.z>1.5?.055:.032),s=t-lag;
     float p=max(0.,s),drag=1.-exp(-1.95*p);
     float r=.63*burst.w*ray.z*drag;
     pt+=vec2(ray.x,ray.y)*r*aspectFit+vec2(0.,.042*p*p*aspectFit.y);
     float decay=1.-smoothstep(.80,detail.y,t);
     float trailFall=pow(1.-tail/9.,1.45);
     float twinkle=.76+.24*sin(t*18.+ray.w*67.);
     opacity=step(0.,s)*step(t,detail.y)*decay*ray.w*trailFall*(.46+.54*head)*twinkle;
     size=mix(shortSide*.009,shortSide*.015,head)*(.62+.48*ray.w);
     angle=atan(ray.y*exp(-1.95*p)*.7+.084*p,ray.x*exp(-1.95*p)*.7);
    }else if(kind<1.5){
     float s=t+.78-tail*.019,prog=clamp(s/.78,0.,1.);
     pt=vec2(burst.x+ray.x*(1.-prog),mix(1.08,burst.y,1.-pow(1.-prog,2.)) );
     opacity=step(0.,s)*step(t,0.)*(1.-tail/19.)*.95;
     size=shortSide*.012*(1.-tail/25.);angle=-1.45;
    }else{
     float s=max(0.,t),sway=sin(s*2.8+ray.x*18.);
     pt+=vec2((ray.x-.5)*.08*s+.04*sway,.19*s+.035*s*s);
     opacity=step(0.,t)*(1.-smoothstep(2.5,4.,t))*(.3+.55*ray.w)*(.60+.40*abs(cos(s*6.+ray.y*33.)));
     size=shortSide*.010*(.55+.45*ray.z*2.);angle=s*2.+ray.x*9.;
    }
    if(opacity<=.002){gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;return;}
    gl_Position=vec4(pt.x*2.-1.,1.-pt.y*2.,0.,1.);
    gl_PointSize=clamp(size,1.5,13.);
   }`,
  fragmentShader:`
   varying vec3 col;varying float opacity,kind,angle,head;
   void main(){
    vec2 p=(gl_PointCoord-.5)*2.;float r=dot(p,p);
    if(r>1.||opacity<.002)discard;
    vec2 v=vec2(cos(angle),-sin(angle));float side=dot(p,vec2(-v.y,v.x)),along=dot(p,v);
    if(kind>1.5){
     float mask=(1.-smoothstep(.18,.50,abs(side)))*(1.-smoothstep(.55,.86,abs(along)));
     gl_FragColor=vec4(mix(col,vec3(1.,.98,.78),.2),opacity*mask);return;
    }
    float glow=.40*exp(-2.6*r),core=exp(-10.*r);
    float streak=exp(-14.*side*side-2.2*along*along);
    float crossGlint=head*.35*exp(-32.*along*along-3.8*side*side);
    vec3 rgb=mix(col,vec3(1.,.98,.86),core*(.3+.45*head));
    float fade=(1.-smoothstep(.72,1.,r));
    gl_FragColor=vec4(rgb,opacity*min(1.,glow+core*.75+streak*.75+crossGlint)*fade);
   }`
 })
 const points=new T.Points(g,m);points.frustumCulled=false;points.renderOrder=-10;points.visible=false;scene.add(points)
 return points
}

// Orbital rays, moving dashes and a subtle expanding pulse around each
// newly gathered numeral. Composited underneath the particle numbers.
export function drawCountdownHalo(ctx,w,h,x,y,st){
 const side=Math.min(w,h),r=side*.33,a=st.age
 ctx.save();ctx.translate(x*w,y*h)
 const pulse=clamp((a-.35)/.55),strength=.12+.60*Math.sin(Math.PI*clamp(a/.9))
 ctx.globalAlpha=strength
 ctx.strokeStyle='#ffcf7b';ctx.lineWidth=Math.max(1,side*.003)
 for(let i=0;i<3;i++){
  const angle=(3-st.digit+a)*1.8+i*Math.PI*2/3
  ctx.beginPath();ctx.arc(0,0,r,angle,angle+.65);ctx.stroke()
 }
 ctx.strokeStyle='#7be9ff';ctx.lineWidth=Math.max(1,side*.0015)
 ctx.setLineDash([side*.011,side*.014]);ctx.beginPath();ctx.arc(0,0,r*.92,-a*1.8,Math.PI*2-a*1.8);ctx.stroke();ctx.setLineDash([])
 ctx.globalAlpha=(1-pulse)*.4*clamp((a-.25)/.1);ctx.strokeStyle='#fff4cb';ctx.lineWidth=side*.004
 ctx.beginPath();ctx.arc(0,0,r*(.92+.72*pulse),0,Math.PI*2);ctx.stroke()
 ctx.restore()
}
