import * as T from 'three'
const rnd=n=>{const t=Math.sin(n*127.1+311.7)*43758.5453;return t-Math.floor(t)}

export function makeBlessing(scene){
 const surface=document.createElement('canvas');surface.width=720;surface.height=164
 const c=surface.getContext('2d',{willReadFrequently:true})
 c.fillStyle='white';c.strokeStyle='white';c.lineWidth=1.15;c.lineJoin='round';c.textAlign='center';c.textBaseline='middle'
 const font='"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
 c.font='700 72px '+font;c.strokeText('新 年 快 乐',360,42);c.fillText('新 年 快 乐',360,42)
 c.font='700 51px '+font;c.strokeText('平安顺遂 · 继续出发',360,122);c.fillText('平安顺遂 · 继续出发',360,122)
 const mask=c.getImageData(0,0,720,164).data
 const pos=[],info=[]
 // A sub-stroke lattice avoids random holes in thin Chinese strokes. Each
 // particle has a tiny individual offset, glow, depth and twinkle seed.
 const step=1.82
 let n=0
 for(let y=1;y<163;y+=step)for(let x=1;x<719;x+=step){
  const seed=rnd(++n),j=rnd(n*13),px=x+(seed-.5)*1.25,py=y+(j-.5)*1.25
  const a=mask[(Math.floor(py)*720+Math.floor(px))*4+3]/255
  if(a<.24)continue
  pos.push((px-360)/720,(py-42)/720,(rnd(n*7)-.5)*.04)
  info.push(seed,py<81?0:1,a,j)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 g.setAttribute('info',new T.Float32BufferAttribute(info,4))
 const m=new T.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,blending:T.NormalBlending,
  uniforms:{aspect:{value:1},shortSide:{value:720},time:{value:0},gather:{value:new T.Vector2()},fade:{value:1}},
  vertexShader:`
   attribute vec4 info;uniform float aspect,shortSide,time,fade;uniform vec2 gather;
   varying float opacity,glint;varying vec3 color;
   void main(){
    float k=info.y<.5?gather.x:gather.y;
    float phase=info.x*6.2831853,spread=1.-k;
    vec2 fit=vec2(min(1.,1./aspect),min(1.,aspect));
    // Both lines gather from their own star cloud and hold their exact
    // front-facing glyph position. No rotation or screen drift after arrival.
    vec2 cloud=vec2(cos(phase+spread*2.),sin(phase+spread*2.))*(.10+.19*info.w);
    vec2 pt=vec2(.5,.40)+vec2(0.,.225)*fit+(position.xy+cloud*spread)*fit;
    gl_Position=vec4(pt.x*2.-1.,1.-pt.y*2.,0.,1.);
    float twinkle=.86+.14*sin(time*2.3+phase*9.);
    glint=step(.93,info.x);
    float depth=1.+position.z*.35;
    gl_PointSize=clamp(shortSide/720.*(3.05+1.15*pow(info.w,6.))*depth,1.5,5.);
    color=mix(vec3(1.,.73,.30),vec3(1.,.99,.86),.50+.50*info.w);
    opacity=fade*smoothstep(0.,.35,k)*(.88+.12*info.z)*twinkle;
   }`,
  fragmentShader:`
   varying float opacity,glint;varying vec3 color;
   void main(){
    vec2 p=(gl_PointCoord-.5)*2.;float r=dot(p,p);
    if(r>1.||opacity<.005)discard;
    float core=exp(-2.7*r),halo=.32*exp(-2.1*r);
    float rays=glint*.22*(exp(-28.*p.x*p.x-3.*p.y*p.y)+exp(-28.*p.y*p.y-3.*p.x*p.x));
    gl_FragColor=vec4(color,opacity*min(1.,core+halo+rays)*(1.-smoothstep(.7,1.,r)));
   }`
 })
 const p=new T.Points(g,m);p.frustumCulled=false;p.renderOrder=20;p.visible=false;scene.add(p);return p
}
