import * as T from 'three'
import {particleShader} from '../src/particles.js'

// Decoding is independent of the source meshes. No indices, textures or
// triangle data are shipped to the player.
export function decode(buffer) {
  const d=new DataView(buffer),n=d.getUint32(8,true)
  if(d.getUint32(0)!==0x53544152||d.getUint32(4,true)!==1||d.getUint32(12,true)!==16||
     !n||n>300000||n*16+16!==d.byteLength)throw Error('粒子文件不完整')
  const pos=new Float32Array(n*3),norm=new Int8Array(n*3),tints=new Uint8Array(n*4),info=new Float32Array(n*3)
  for(let i=0;i<n;i++){
    const off=i*16+16
    for(let j=0;j<3;j++){
      pos[i*3+j]=d.getInt16(off+2*j,true)/8192
      norm[i*3+j]=d.getInt8(off+6+j)
      tints[i*4+j]=d.getUint8(off+10+j)
    }
    tints[i*4+3]=d.getUint8(off+13)
    info[i*3]=d.getUint8(off+9)
    info[i*3+1]=d.getUint16(off+14,true)/1e6
    info[i*3+2]=i
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(pos,3))
  geo.setAttribute('normal',new T.BufferAttribute(norm,3,true))
  geo.setAttribute('tint',new T.BufferAttribute(tints,4,true))
  geo.setAttribute('info',new T.BufferAttribute(info,3))
  return geo
}

// Shared by the point cloud and the optional showroom meshes. The contact
// and each vertex are in the original model's coordinate system.
export const elasticResponse=`
  vec3 delta=position-contact;
  float radius=length(delta);
  vec3 local=position,localNormal=normal;
  float crest=0.;
  if(elastic>.5){
    // Damped response to displacement. A raised lip travels out from the
    // contact patch; the opposite side and distant wheels stay anchored.
    float age=max(0.,releaseAge);
    float compression=smoothstep(.0,.145,contactAge);
    float axial=dot(delta,push);
    vec3 side=delta-axial*push;
    float fall=exp(-3.15*dot(side,side)-4.5*axial*axial);
    float spring=compression*exp(-5.1*age)*(cos(20.*age)+.255*sin(20.*age));
    float q=radius-.39-2.7*age;
    crest=exp(-29.*q*q-2.5*age)*compression;
    float dent=.38*spring*fall-.074*crest;
    local+=push*dent-side*fall*spring*.34;
    // A lower-frequency mode flexes the cabin, pinning the tyre contact patches.
    float flex=exp(-.72*radius*radius)*smoothstep(.0,.42,position.y);
    float wobble=compression*exp(-4.6*age)*(cos(15.*age)+.31*sin(15.*age));
    local.y-=.135*flex*wobble;
    local.z+=.057*position.z*flex*wobble;
    vec3 grad=-2.66*spring*fall*side+4.814*q*crest*delta/max(.01,radius);
    localNormal=normalize(normal-push*dot(grad,normal)-grad*dot(push,normal));
  }
`

const vertex=`
attribute vec4 tint;
attribute vec3 info;
uniform vec3 paint,accent,whiteGold,contact,push;
uniform float driftAngle,aspect,density,contactAge,releaseAge,elastic,quickSpread,handFlow;
uniform float t,spread,carAngle,pixelHeight,pointScale,px,body,offset,carScale,hasDecal,ignition;
uniform sampler2D decal;
varying vec3 rgb;
varying vec2 axis;
varying float squeeze,opacity,spark,glint;
 varying vec3 vPanel;
 varying vec4 jacobian;
 varying float lamp;
vec3 turn(vec3 p,float a){
  return vec3(p.x*cos(a)+p.z*sin(a),p.y,p.z*cos(a)-p.x*sin(a));
}
// The shared destination shader also rotates by azimuth. Keep the two
// endpoints independent, as in the tree shader, to avoid doubling a turn.
const float azimuth=0.;
${particleShader}
void main(){
  float kind=info.x;
  float seed=fract(tint.w+.03791*info.z);
  float rand=fract(seed*57.41);
${elasticResponse}
  vec3 point=turn(local*carScale,carAngle)+vec3(0.,offset,0.);
  vec3 n=normalize(normalMatrix*turn(localNormal,carAngle)+vec3(.00001));
  vec4 mv=modelViewMatrix*vec4(point,1.);
  float facing=dot(n,normalize(-mv.xyz));
  axis=normalize(n.xy+vec2(.0001));
  squeeze=mix(.34,1.,abs(facing));
  float edge=pow(1.-abs(facing),2.);
  float wave=sin(t*1.4-position.x*2.8);
  float halfLight=.55+.45*max(0.,dot(n,normalize(vec3(-.4,.95,.38))));
  float strip=pow(max(0.,1.-abs(n.y-.28)*4.),3.)+.7*pow(max(0.,1.-abs(n.y-.84)*7.),2.);
  float flare=pow(max(0.,cos(t*1.2+position.x*1.42)),26.);
  float noise=.961+.063*seed;
  rgb=tint.rgb*halfLight*.82+vec3(.12,.15,.28)*(.5+edge*1.6+strip);
  spark=step(.925,seed);
  float scale=1.;
  float vinyl=0.;
  lamp=0.;
  vPanel=vec3(0.);
  jacobian=vec4(0.);
  if(kind==1.||kind==8.){
    vec3 base=kind==1.?paint:tint.rgb;
    rgb=base*(halfLight+.02+.062*wave)+vec3(.32,.42,.68)*(edge*.94+strip*.81+.14*flare);
    rgb+=vec3(.44,.27,.6)*.09;
    if(kind==1.&&hasDecal>.5&&abs(position.z)>.71&&abs(normal.z)>.42){
      vec2 uv=vec2(.5+position.x*carScale/2.1,(position.y*carScale-.34)/.635);
      if(uv.y>0.&&uv.y<1.&&uv.x>0.&&uv.x<1.){
        vPanel=vec3(uv.x,(uv.y+step(0.,position.z))*.5,1.);
        vec4 ink=texture2D(decal,vPanel.xy);
        vinyl=ink.a;
        rgb=mix(rgb,ink.rgb*(1.19+.21*flare),vinyl);
      }
    }
  }else if(kind==2.){
    rgb=vec3(.048,.092,.175)+vec3(.23,.38,.58)*(strip*.68+edge*.8);
    spark*=.28;
  }else if(kind==3.||kind==4.||kind==5.){
    float sweep=1.-smoothstep(.0,.28,abs(abs(position.z)-mod(t*.88,3.)));
    rgb=(kind==3.?vec3(.61,.89,1.32):kind==4.?vec3(1.3,.057,.11):vec3(1.,.84,.56))*(1.15+sweep+.8*ignition);
    scale=1.52; spark=1.;lamp=1.;
  }else if(kind==6.){
    rgb=vec3(.62,.75,.94)*(.066+.91*tint.r*tint.r+.13*strip+.05*wave);
    scale=.82;spark*=.45;
  }else if(kind==7.)rgb=vec3(.086,.097,.16)+vec3(.17,.24,.42)*(edge+strip*.23);
  rgb*=mix(noise,1.,vinyl);
  float glow=.45+.55*pow(.5+.5*cos(t*2.+seed*80.),3.);
  rgb+=vec3(.35,.63,1.)*(crest*.38+.13*spark*glow*(1.-vinyl));
  // Keep the full surface only for depth and picking. Each visible point
  // has a permanent rank so the constellation stays attached during rotation.
  #ifndef DEPTH_ONLY
    float narrow=1.-smoothstep(.4,1.,aspect);
    float glass=kind==2.?1.:0.;
    float keep=density*mix(.32,.16,glass)+edge*.20+.07*strip;
    keep*=1.-.27*narrow;
    keep=mix(keep,.49*sqrt(density),smoothstep(.27,.8,spread));
    keep=mix(keep,1.03,max(lamp,vinyl));
    float coverage=1.-smoothstep(keep-.025,keep+.025,tint.w);
    if(coverage<=0.){
      gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
    }
    float twinkle=.5+.5*sin(6.283*rand+t*(2.7+3.1*seed));
    float pulse=pow(twinkle,6.);
    glint=step(.981,seed)*pow(twinkle,12.)*(1.-vinyl);
    vec3 ice=vec3(.8,.89,1.);
    float lit=.7+.39*rand+.44*pulse+.26*flare;
    if(kind==1.&&vinyl<.01){
      vec3 jewel=mix(vec3(dot(paint,vec3(.3,.6,.1))),paint,1.55);
      rgb=max(jewel,vec3(.035))*(.93+.16*wave+.35*halfLight);
    }
    rgb=mix(rgb*lit+ice*(.035+.37*edge+.12*strip+.14*pulse+spark*.48),rgb,max(lamp,vinyl));
    spark*=.25+.75*pulse;
  #endif
  float delay=mix(.23*rand,.1*rand+min(.56,radius*.145),elastic);
  float flight=smoothstep(delay,.77+.225*rand,spread);
  float departure=.72*fract(237.81*seed);
  flight=mix(flight,smoothstep(departure,departure+.28,spread),handFlow);
  if(quickSpread>0.){
    // Scatter along the panel normals with tangential variation. Particles
    // keep their own paint and retrace this path instead of seeking a shape.
    float lag=min(.35,radius*.08)+rand*.18;
    flight=smoothstep(lag,1.,quickSpread);
    float a=TAU*fract(seed*139.11);
    float h=2.*fract(seed*971.43)-1.;
    float r=sqrt(max(0.,1.-h*h));
    vec3 spray=vec3(cos(a)*r,h,sin(a)*r);
    point+=turn((.32*normal+spray)*(.14+1.05*rand*rand),carAngle)*flight;
    point.y=abs(point.y+.12*flight);
    mv=modelViewMatrix*vec4(point,1.);
    squeeze=mix(squeeze,1.,flight);
  }else if(flight>.0){
    vec3 dest,col;float gain;
    destination(pattern,seed,rand,fract(417.3*seed),dest,col,gain);
    point=mix(point,turn(dest,driftAngle),flight);
    point.y+=sin(3.14159*flight)*(.6+1.35*rand);
    point=turn(point,sin(3.14159*flight)*1.33);
    mv=modelViewMatrix*vec4(point,1.);
    rgb=mix(rgb,col*(.7+gain),flight);
    squeeze=mix(squeeze,1.,flight);
  }
  float dia=info.y*carScale*pixelHeight*projectionMatrix[1][1]/(-2.*mv.z);
  float size=clamp(dia*2.88*pointScale*scale,1.6,52.);
  #ifndef DEPTH_ONLY
    float pin=clamp(dia*1.34*pointScale*scale*(.76+.46*seed),1.45-.39*narrow,4.1*px);
    if(lamp>.5)pin=min(pin,2.1*px);
    size=mix(pin,size,vinyl);
    squeeze=mix(max(.77,squeeze),squeeze,vinyl);
  #endif
  // Reproject each door splat onto its own tangent patch. Microdots can
  // resolve Chinese glyphs without floating a decal plane above the surface.
  if(vPanel.z>.0){
    float span=size*(-mv.z)/(pixelHeight*projectionMatrix[1][1]);
    mat3 m=normalMatrix*mat3(turn(vec3(1,0,0),carAngle),vec3(0,1,0),turn(vec3(0,0,1),carAngle));
    vec2 slope=-n.xy/max(abs(n.z),.35)*sign(n.z);
    jacobian=span*vec4((m[0].xy+slope*m[0].z)/2.1,(m[1].xy+slope*m[1].z)/1.27);
    vPanel.z=1.-smoothstep(.0,.34,flight);
  }
  gl_PointSize=mix(size,(1.12+1.5*seed)*px,flight);
  opacity=body*mix(mix(.28,1.,smoothstep(-.3,.16,facing)),.82,flight);
  gl_Position=projectionMatrix*mv;
  #ifndef DEPTH_ONLY
    opacity*=coverage;
    glint*=1.-.36*flight;
    if(glint>.025)gl_PointSize=max(gl_PointSize,px*(6.+glint*20.)*(1.-.42*narrow));
    // Let neighbouring splats blend while the depth pass masks the far side.
    gl_Position.z-=(.000065+.00042*lamp)*gl_Position.w;
  #endif
}`
const fragment=`
uniform float spread;
uniform sampler2D decal;
varying vec3 rgb;
varying vec2 axis;
varying float squeeze,opacity,spark,glint;
 varying vec3 vPanel;
 varying vec4 jacobian;
 varying float lamp;
void main(){
  vec2 d=(gl_PointCoord-.5)*vec2(2.,-2.);
  float r=dot(d,d)+dot(d,axis)*dot(d,axis)/(squeeze*squeeze)*(1.-squeeze*squeeze);
  if(r>1.)discard;
  #ifdef DEPTH_ONLY
    if(r>.71||lamp>.5)discard;
    gl_FragColor=vec4(.022,.014,.055,.41*opacity*(1.-smoothstep(.02,.14,spread)));
  #else
    if(glint>.025){
      vec2 a=abs(d);
      float rays=exp(-27.*min(a.x,a.y)-2.7*max(a.x,a.y));
      float shine=exp(-110.*r)+glint*(rays+.29*exp(-9.*r));
      gl_FragColor=vec4(mix(rgb,vec3(1.3,1.24,1.42),.66),opacity*min(1.,shine*1.8));
      return;
    }
    float alpha=exp(-mix(3.9,3.1,max(vPanel.z,spread))*r);
    vec3 col=rgb+spark*.84*exp(-145.*r);
    if(vPanel.z>0.){
      vec2 uv=vPanel.xy+vec2(dot(jacobian.xy,d),dot(jacobian.zw,d));
      vec2 grid=vec2(430.,250.);
      vec4 ink=texture2D(decal,(floor(uv*grid)+.5)/grid);
      vec2 cell=fract(uv*grid)-.5;
      col=mix(col,ink.rgb*(1.21-.64*dot(cell,cell)),vPanel.z*ink.a);
    }
    gl_FragColor=vec4(col,min(.99,alpha*opacity*1.93));
  #endif
}`

export function vehicle(buffer,car,fx){
  const geometry=decode(buffer),root=new T.Group()
  const cloud=new T.Group(),body={value:1}
  root.add(cloud)
  const paint={value:new T.Color()},scale=1/(car.fit||1)
  const uniforms={...fx,carAngle:fx.azimuth,body,paint,carScale:{value:scale},pointScale:{value:1}}
  function pass(depth){
    const mat=new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,
      defines:depth?{DEPTH_ONLY:1}:{},depthWrite:depth,transparent:true})
    const points=new T.Points(geometry,mat)
    points.frustumCulled=false
    points.renderOrder=depth?7:8
    cloud.add(points)
    return points
  }
  const depth=pass(true),color=pass(false)
  const recolor=i=>paint.value.set(car.paints[i][1]).convertLinearToSRGB()
  recolor(0)
  // Lenses lie in front of the emitters. Draw the luminous points last,
  // with a small depth bias, so smoked cover glass cannot bury the ribbon.
  const ids=[]
  for(let i=0;i<geometry.attributes.info.count;i++){
    const part=geometry.attributes.info.getX(i)
    if(part===3||part===4||part===5)ids.push(i)
  }
  const lightGeo=new T.BufferGeometry()
  for(const [key,a] of Object.entries(geometry.attributes))lightGeo.setAttribute(key,a)
  lightGeo.setIndex(ids)
  const lights=new T.Points(lightGeo,color.material)
  lights.frustumCulled=false;lights.renderOrder=9;cloud.add(lights)
  // Match the largest radius of the surface picker. Touching empty sky,
  // including the first finger of a pinch, can skip the entire point scan.
  geometry.computeBoundingBox()
  const pickBounds=geometry.boundingBox.clone().expandByScalar(.12)
  return {root,recolor,geometry,scale,pickBounds,id:car.id,
    update(quality,weight=1){
      const f=Math.max(fx.spread.value,fx.quickSpread.value)
      root.visible=fx.body.value>.002
      body.value=fx.body.value*weight
      cloud.visible=body.value>.002
      lights.visible=f<.22;depth.visible=f<.14&&body.value>.45
      const count=Math.round(T.MathUtils.lerp([68000,136000,240000][quality],38000,T.MathUtils.smoothstep(f,.35,.95)))
      uniforms.pointScale.value=Math.sqrt(240000/[68000,136000,240000][quality])
      geometry.setDrawRange(0,count)
    },
    dispose(){lightGeo.dispose();depth.material.dispose();color.material.dispose();geometry.dispose()}
  }
}
