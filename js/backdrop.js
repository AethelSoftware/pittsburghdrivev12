// Hills, woods and simple buildings wherever the detailed map has no square, or has not loaded it yet.
import * as T from 'three';
const B = 1600, NEAR = 5200, FAR = 6200;
export async function addBackdrop(scene, set, area) {
  const r = await fetch('./map/far/list.json'); if (!r.ok) return; const list = await r.json(), uR = { value: 1100 }, have = new Map();
  const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.7, flatShading: false, side: T.DoubleSide });
  m.onBeforeCompile = (q) => { Object.assign(q.uniforms, { uR }); q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 kc;varying float vT;varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=kc.w;vW=(modelMatrix*vec4(position,1.)).xyz;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>
varying float vT;varying vec3 vW;uniform float uR;float hq(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float nq(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hq(i),hq(i+vec2(1,0)),f.x),mix(hq(i+vec2(0,1)),hq(i+vec2(1,1)),f.x),f.y);}`).replace('#include <color_fragment>', `#include <color_fragment>
 float kT=vT;if(kT>7.5){if(distance(vW.xz,cameraPosition.xz)<uR)discard;kT-=8.;}
 if(kT<.5)diffuseColor.rgb*=.5+1.*(.4*nq(vW.xz*.05)+.35*nq(vW.xz*.16)+.25*nq(vW.xz*.7));else if(kT<1.5){float f=fract(vW.y/3.6);diffuseColor.rgb*=mix(1.,.62,smoothstep(.25,.35,f)*(1.-smoothstep(.75,.85,f))*.8);}
 else if(kT>2.5){vec3 wn=normalize(cross(dFdx(vW),dFdy(vW)));float al=dot(vW.xz,normalize(vec2(-wn.z,wn.x)+1e-5)),u=fract(al/3.1),v=fract(vW.y/3.);diffuseColor.rgb*=mix(1.,.3,step(.36,u)*step(u,.64)*step(.35,v)*step(v,.8));}`).replace('#include <normal_fragment_begin>', 'vec3 fN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));\n#include <normal_fragment_begin>\nif(vT>8.5||(vT>.5&&vT<7.5))normal=fN;nonPerturbedNormal=normal;'); };
  const load = async (k, e) => {
    const b = await new Response((await fetch(`./map/far/${e[0]}_${e[1]}.bin`)).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); if (have.get(k) !== 1) return; const d = new DataView(b), nv = d.getUint32(0, true), ni = d.getUint32(4, true), q = new Int16Array(b, 8, nv * 4), c = new Uint8Array(b, 8 + nv * 8, nv * 4), ix = new Uint32Array(b.slice(8 + nv * 12)), p = new Float32Array(nv * 3), lin = new Uint8Array(nv * 4);
    for (let i = 0; i < nv; i++) { p[i * 3] = q[i * 4] / 10; p[i * 3 + 1] = q[i * 4 + 1] / 100; p[i * 3 + 2] = q[i * 4 + 2] / 10; for (let j = 0; j < 3; j++) lin[i * 4 + j] = Math.round(255 * Math.pow(c[i * 4 + j] / 255, 2.2)); lin[i * 4 + 3] = 255; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('color', new T.BufferAttribute(lin, 4, true)); g.setAttribute('kc', new T.BufferAttribute(c.slice(), 4)); g.setIndex(new T.BufferAttribute(ix.subarray(0, ni), 1)); g.computeVertexNormals(); g.computeBoundingSphere(); const h = new T.Mesh(g, m); h.position.set(e[0] * B, -0.12, -e[1] * B); h.receiveShadow = false; scene.add(h); have.set(k, h);
  };
  uR.update = (x, z) => { for (const e of list) { const k = e.join(), h = have.get(k), d = Math.hypot(Math.max(e[0] * B - x, 0, x - e[0] * B - B), Math.max(e[1] * B + z, 0, -z - e[1] * B - B)); if (!h && d < NEAR) { have.set(k, 1); load(k, e).catch(() => have.delete(k)); } else if (h && h !== 1 && d > FAR) { scene.remove(h); h.geometry.dispose(); have.delete(k); } } };
  uR.ready = () => ![...have.values()].includes(1); return uR;
}
