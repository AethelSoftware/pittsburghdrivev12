// Final picture: soft shadows in corners (worked out from depth, no extra drawing of the
// city), a little glow on bright lights, film-like colours.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const AO = { uniforms: { tDepth: { value: null }, inv: { value: new T.Matrix4() }, prj: { value: new T.Matrix4() }, px: { value: new T.Vector2() } }, vertexShader: VS, fragmentShader: `
varying vec2 vUv;uniform sampler2D tDepth;uniform mat4 inv,prj;uniform vec2 px;
vec3 P(vec2 u){vec4 q=inv*vec4(vec3(u,texture2D(tDepth,u).x)*2.-1.,1.);return q.xyz/q.w;}
void main(){float d=texture2D(tDepth,vUv).x;if(d>=1.){gl_FragColor=vec4(1.);return;}vec3 p=P(vUv);
 vec3 l=p-P(vUv-vec2(px.x,0.)),r=P(vUv+vec2(px.x,0.))-p,b=p-P(vUv-vec2(0.,px.y)),t=P(vUv+vec2(0.,px.y))-p;vec3 dx=abs(l.z)<abs(r.z)?l:r,dy=abs(b.z)<abs(t.z)?b:t;vec3 n=normalize(cross(dx,dy));
 float R=clamp(-p.z*.05,.12,1.1),rot=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,o=0.;float sr=min(R*prj[1][1]*.5/-p.z,.12);float as=px.x/px.y;
 for(int i=0;i<12;i++){float f=(float(i)+.5)/12.,a=rot+float(i)*2.4;vec3 v=P(vUv+vec2(cos(a)*as,sin(a))*sr*sqrt(f))-p;float q=dot(v,v);o+=max(0.,dot(v,n)-.02-.0015*-p.z)/(q+.01*R)*smoothstep(R*R*2.,0.,q);}
 float ao=clamp(1.-o*R*.22,.25,1.);gl_FragColor=vec4(mix(ao,1.,smoothstep(60.,140.,-p.z)),clamp(-p.z/200.,0.,1.),0.,1.);}` };
const MIX = { uniforms: { tDiffuse: { value: null }, tScene: { value: null }, tAO: { value: null }, px: { value: new T.Vector2() }, on: { value: 1 } }, vertexShader: VS, fragmentShader: `
varying vec2 vUv;uniform sampler2D tScene,tAO;uniform vec2 px;uniform float on;
void main(){vec4 c=texture2D(tScene,vUv);if(on>.5){vec4 z=texture2D(tAO,vUv);float s=z.x*1.01,w=1.01;for(int x=-2;x<=1;x++)for(int y=-2;y<=1;y++){vec4 q=texture2D(tAO,vUv+(vec2(x,y)+.5)*px*1.2);float k=1./(1.+abs(q.y-z.y)*900.);s+=q.x*k;w+=k;}c.rgb*=mix(1.,s/w,.85);}gl_FragColor=vec4(c.rgb,1.);}` };
const GRADE = { uniforms: { tDiffuse: { value: null } }, vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.05);c=(c-.5)*1.05+.5;c*=vec3(1.012,1.,.988);vec2 d=vUv-.5;c*=1.-.22*smoothstep(.25,.85,dot(d,d)*2.2);gl_FragColor=vec4(clamp(c,0.,1.),1.);}` };
export function createPost(renderer, scene) {
  const s = renderer.getDrawingBufferSize(new T.Vector2()), rt = new T.WebGLRenderTarget(s.x, s.y, { type: T.HalfFloatType, samples: 4 }); rt.depthTexture = new T.DepthTexture(s.x, s.y); rt.depthTexture.type = T.UnsignedIntType;
  const ao = new T.WebGLRenderTarget(s.x >> 1, s.y >> 1, { type: T.HalfFloatType, depthBuffer: false }), aoM = new T.ShaderMaterial(AO), fs = new T.Mesh(new T.PlaneGeometry(2, 2), aoM), fsS = new T.Scene(), fsC = new T.Camera(); fs.frustumCulled = false; fsS.add(fs);
  const comp = new EffectComposer(renderer, new T.WebGLRenderTarget(s.x, s.y, { type: T.HalfFloatType, depthBuffer: false })), mix = new ShaderPass(MIX); comp.addPass(mix); comp.addPass(new UnrealBloomPass(new T.Vector2(s.x / 2, s.y / 2), 0.16, 0.5, 1.6)); comp.addPass(new OutputPass()); comp.addPass(new ShaderPass(GRADE)); let q = 'high';
  const size = () => { const z = renderer.getDrawingBufferSize(new T.Vector2()); rt.setSize(z.x, z.y); ao.setSize(z.x >> 1, z.y >> 1); comp.setPixelRatio(1); comp.setSize(z.x, z.y); aoM.uniforms.px.value.set(1 / z.x, 1 / z.y); mix.uniforms.px.value.set(2 / z.x, 2 / z.y); }; size();
  return { setQuality(v) { q = v; }, setSize: size, render(cam) {
    if (q === 'low') { renderer.setRenderTarget(null); renderer.render(scene, cam); return; }
    renderer.setRenderTarget(rt); renderer.render(scene, cam); mix.uniforms.on.value = q === 'high' ? 1 : 0;
    if (q === 'high') { aoM.uniforms.tDepth.value = rt.depthTexture; aoM.uniforms.inv.value.copy(cam.projectionMatrixInverse); aoM.uniforms.prj.value.copy(cam.projectionMatrix); renderer.setRenderTarget(ao); renderer.render(fsS, fsC); }
    mix.uniforms.tScene.value = rt.texture; mix.uniforms.tAO.value = ao.texture; renderer.setRenderTarget(null); comp.render(); } };
}
