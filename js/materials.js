// One material draws the whole city: every surface carries a number that picks its photo texture here.
import * as T from 'three';
//        texture layer, metres per repeat, colour, roughness x, bump, 0 = lies flat (map from above) / 1 = wall or roof, dirt
const DEF = {
  0: [0, 3.2, 0x8b8b8e, 1, 1, 0, .5], 1: [1, 4, 0xffffff, 1.5, .5, 0, .3, 1.7], 2: [2, 2.4, 0xffffff, 1, 1, 0, .35, 1.3], 3: [0, 2.4, 0xe9e2d4, 1, .5, 0, .35, 1.25], 4: [0, 1.6, 0xd9d4c8, 1, .5, 0, .5, 1.15],
  5: [4, 5, 0xb6dc9c, 1, 1, 0, .5, 1.0], 6: [5, 4, 0x8f9c78, 1, 1, 0, .6, .8], 7: [6, 3, 0x9aa09c, 1.5, 1, 0, .4, .95], 8: [4, 6, 0xa8d088, 1, .4, 0, .2, 1.1], 9: [3, 2.6, 0xf0ece4, 1, .7, 0, .3, 1.2],
  10: [1, 3, 0xffffff, 1.5, .5, 1, .6, 1.9], 11: [13, 2, 0x5f7f94, 1, .1, 1, .5], 12: [13, 2, 0xc9b26a, 1, .1, 1, .4], 13: [13, 1, 0x9aa0a4, .8, 0, 1, .3],
  14: [7, 1.35, 0xffffff, 1, 1, 1, .3, .95], 15: [8, 1.6, 0xffffff, 1, 1, 1, .16, .95], 16: [9, 2.2, 0xffffff, 1, 1, 1, .3, 1.7], 17: [10, 3, 0xffffff, 1.3, .6, 1, .3, 1.35], 18: [11, 2.6, 0xffffff, 1, 1, 1, .4, 1.15], 19: [0, 4, 0x77736e, 1, .5, 0, .5, .8],
  27: [13, 2, 0xe9b93c, 1, .1, 1, .3],
  20: [13, 1, 0xf2f0ea, 1, 0, 0, 0], 21: [13, 1, 0xf0b828, 1, 0, 0, 0], 22: [13, 2, 0xffffff, 1, .1, 1, .12], 23: [12, 2.4, 0xffffff, 1, 1, 1, .35], 24: [14, 1.5, 0xffffff, 1.4, 1, 1, .3, 1.5], 25: [13, 1, 0xffffff, 1.5, 0, 1, .4], 26: [13, 1, 0xffffff, 1.4, 0, 0, .4],
};
const NL = 16;
async function layers(kind, size, srgb, onOne) {
  const data = new Uint8Array(size * size * 4 * NL), cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d', { willReadFrequently: true });
  const im = await Promise.all(Array.from({ length: NL }, (_, i) => new Promise((ok, no) => { const m = new Image(); m.onload = () => { onOne?.(); ok(m); }; m.onerror = () => no(new Error(`missing assets/tex/${kind}${i}.jpg`)); m.src = `./assets/tex/${kind}${i}.jpg`; })));
  im.forEach((m, i) => { g.drawImage(m, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4); });
  const t = new T.DataArrayTexture(data, size, size, NL); t.format = T.RGBAFormat; t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; }; return t;
}
const NOISE = `
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return .55*n2(p)+.28*n2(p*2.1+7.)+.17*n2(p*4.3+3.);}`;
export async function cityMaterials(onOne) {
  const [dif, nor] = await Promise.all([layers('d', 1024, true, onOne), layers('n', 512, false, onOne)]);
  const N = 28, A = [], B = []; for (let i = 0; i < N; i++) { const d = DEF[i], c = new T.Color(d[2]).multiplyScalar(d[7] ?? 1); A.push(new T.Vector4(d[0], 1 / d[1], d[5], d[4])); B.push(new T.Vector4(c.r, c.g, c.b, d[3] + 10 * Math.round(d[6] * 100))); }
  const make = (tint, marks) => {
    const m = new T.MeshStandardMaterial({ vertexColors: tint, roughness: 1, metalness: 0, envMapIntensity: .8 }); if (marks) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6; }
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uD: { value: dif }, uN: { value: nor }, uA: { value: A }, uB: { value: B } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 nm4;varying float vM;varying vec3 vP,vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM=floor(nm4.w*127.+.5);vP=(modelMatrix*vec4(position,1.)).xyz;vNw=normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
precision highp sampler2DArray;uniform sampler2DArray uD,uN;uniform vec4 uA[${N}],uB[${N}];varying float vM;varying vec3 vP,vNw;vec3 nm;vec3 wT,wB;float rg,bump;${NOISE}`).replace('#include <map_fragment>', `
{int id=int(vM+.5);vec4 a=uA[id],b=uB[id];vec3 n=normalize(vNw);vec2 uv;
 if(a.z<.5){uv=vec2(vP.x,-vP.z);wT=vec3(1,0,0);wB=vec3(0,0,-1);}else{float l=length(n.xz);vec2 t=l>.05?vec2(n.z,-n.x)/l:vec2(1,0);wT=vec3(t.x,0,t.y);wB=normalize(cross(n,wT));uv=vec2(dot(vP.xz,t),l>.05?vP.y/max(l,.2):vP.z);}
 vec2 q=uv*a.y;vec3 c=texture(uD,vec3(q,a.x)).rgb;vec3 nr=texture(uN,vec3(q,a.x)).rgb;float dirt=floor(b.w/10.)/100.;
 if(a.z<.5&&dirt>.01){vec2 q2=mat2(.8,.6,-.6,.8)*q*.37+3.7;float k=smoothstep(.35,.65,n2(uv*.11));c=mix(c,texture(uD,vec3(q2,a.x)).rgb,k*.6);}
 float d=fb(uv*(a.z<.5?.42:.6))+.6*fb(uv*.07+9.);c*=b.rgb*(1.+dirt*(d-.8)*1.5);
 if(id==0){float w=fb(uv*vec2(.9,.9)+31.);c*=1.-.1*smoothstep(.58,.72,w);}
 if(id==20||id==21){float w=fb(uv*7.)*.7+.3*fb(uv*31.);if(w<.3)discard;c*=.82+.25*w;}
 diffuseColor.rgb*=c;rg=clamp(nr.b*mod(b.w,10.),.12,1.);bump=a.w;nm=vec3((nr.rg*2.-1.)*bump,1.);}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rg;').replace('#include <normal_fragment_maps>', `{vec3 wn=normalize(vNw)*(gl_FrontFacing?1.:-1.);normal=normalize((viewMatrix*vec4(normalize(wT*nm.x+wB*nm.y+wn*nm.z),0.)).xyz);}`);
    }; m.customProgramCacheKey = () => `city${tint}${marks}`; return m;
  };
  // windows and doors: drawn by formula so they stay sharp near and smooth far away
  const win = new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, envMapIntensity: 1 });
  win.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float seed;attribute vec4 nm4;attribute vec4 wuv;varying vec4 vU;varying float vK,vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=wuv;vK=floor(nm4.w*127.+.5);vS=seed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vU;varying float vK,vS;float gl;${NOISE}
float bx(vec2 p,vec2 c,vec2 h,vec2 w){vec2 d=(h-abs(p-c))/max(w,1e-4)+.5;d=clamp(d,0.,1.)*min(vec2(1.),2.*h/max(w,1e-4));return d.x*d.y;}`).replace('#include <color_fragment>', `
{int k=int(vK+.5);vec2 id=floor(vU.xy),f=fract(vU.xy);vec2 fw=fwidth(vU.xy);float far=clamp(max(fw.x,fw.y)*1.6-.5,0.,1.);vec2 c=vec2(.5,k==4||k==2||k==5||k==0?.5:.52),h=vU.zw*.5;float al=bx(f,c,h,fw);vec2 p=(f-c)/h;vec2 pw=fw/h;float r=h2(id+floor(vS+.5));vec3 fr=vColor.rgb,g=mix(vec3(.05,.065,.08),vec3(.09,.11,.13),n2(p*1.3+r*9.));gl=0.;vec3 col=fr;
 if(k==0){float a=bx(p,vec2(0,.5),vec2(.84,.42),pw)+bx(p,vec2(0,-.49),vec2(.84,.43),pw);a=min(a,1.);float bl=smoothstep(-.02,.02,p.y-(1.-r*1.7));g=mix(g,vec3(.52,.5,.45)*(.75+.25*r),bl*.8*step(.3,r));gl=a*(1.-.75*bl*step(.3,r));col=mix(fr,g,a);}
 else if(k==1){float a=bx(p,vec2(-.48,0),vec2(.45,.94),pw)+bx(p,vec2(.48,0),vec2(.45,.94),pw);g=mix(g,vec3(.35,.35,.33),step(.62,r)*smoothstep(-.02,.02,p.y-(1.-r))*.7);gl=min(a,1.);col=mix(fr,g*1.5,gl);}
 else if(k==2){float a=bx(p,vec2(-.49,.62),vec2(.46,.33),pw)+bx(p,vec2(.49,.62),vec2(.46,.33),pw)+bx(p,vec2(0,-.2),vec2(.95,.44),pw);a=min(a,1.);float it=n2(p*vec2(3.,2.)+r*30.);g=mix(g,vec3(.34,.27,.19)*(.25+it),.4);gl=a*.8;col=mix(fr,g,a);}
 else if(k==3){float y=p.y;float w=y>.6?sqrt(max(0.,1.-pow((y-.6)/.4,2.))):1.;al*=smoothstep(0.,pw.x*2.+.01,w-abs(p.x));float a=1.-smoothstep(.0,.03+pw.x,abs(abs(p.x)-.0)-.0)*0.;a=min(1.,bx(p,vec2(-.46,0),vec2(.38,.95),pw)+bx(p,vec2(.46,0),vec2(.38,.95),pw));a*=1.-.8*bx(p,vec2(0,.2),vec2(1.,.03),pw);gl=a*.7;col=mix(fr*.7,mix(g,vec3(.12,.09,.12),.4),a);}
 else if(k==4){float a=bx(p,vec2(0,.42),vec2(.6,.36),pw);float b=bx(p,vec2(-.33,-.45),vec2(.24,.36),pw)+bx(p,vec2(.33,-.45),vec2(.24,.36),pw);col=mix(fr,fr*.62,min(b,1.));gl=a;col=mix(col,g,a);}
 else if(k==5){float y=fract(p.y*2.),l=smoothstep(.0,.08+pw.y*2.,y);float b=bx(vec2(fract(p.x*2.),y),vec2(.5),vec2(.4,.34),pw*2.);col=fr*(.72+.28*l)*(1.-.1*b*(1.-far));}
 else{al*=.96;col=vec3(.035);}
 col=mix(col,mix(fr,g,k==0?.62:.8),far*float(k<2)*.0);
 diffuseColor=vec4(col,al*diffuseColor.a);if(al<.004)discard;}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.6,.07,gl);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=0.;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor=mix(material.specularColor,vec3(.32,.35,.38),gl);\n');
  };
  // traffic light lamps: which one glows depends on the controller and phase
  const state = new Float32Array(4096).fill(2); const stTex = new T.DataTexture(state, 2048, 2, T.RedFormat, T.FloatType); stTex.needsUpdate = true;
  const lamp = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: true }); lamp.onBeforeCompile = (s) => { s.uniforms.uS = { value: stTex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 nm4;attribute vec2 wuv;uniform sampler2D uS;varying float vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn=abs(texelFetch(uS,ivec2(int(wuv.x+.5),int(wuv.y+.5)),0).r-floor(nm4.w*127.+.5))<.5?1.:0.;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOn;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(.06,4.5,vOn);'); };
  return { ground: make(false, false), marks: make(false, true), build: make(true, false), win, lamp, lampState: state, lampTex: stTex };
}
