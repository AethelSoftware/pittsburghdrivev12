// The remodelled bus: loads assets/bus/bus.glb, sorts parts into camera layers, sets up glass,
// paint (with road dirt), plastic grain, mirrors and lights. Same interface as the old bus.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export const LAYER_EXT = 1, LAYER_INT = 2;
export const BUS = { length: 12.2, width: 2.59, wheelbase: 7.09, front: 9.45, rear: 2.91, wheelRadius: 0.49, eye: new THREE.Vector3(-0.705, 1.99, -7.90) };
const NOISE = `varying vec3 vBp;float bh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float bn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(bh(i),bh(i+vec3(1,0,0)),f.x),mix(bh(i+vec3(0,1,0)),bh(i+vec3(1,1,0)),f.x),f.y),mix(mix(bh(i+vec3(0,0,1)),bh(i+vec3(1,0,1)),f.x),mix(bh(i+vec3(0,1,1)),bh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float bf(vec3 p){return .5*bn(p)+.28*bn(p*2.3+5.)+.22*bn(p*5.1+9.);}`;
// road film: heavier near the skirt, streaks running down, soft blotches everywhere
function weather(m, low, all, rough) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uInv = m.userData.inv;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBp;uniform mat4 uInv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBp=(uInv*modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + 'float gD;')
      .replace('#include <map_fragment>', `#include <map_fragment>
 {float hgt=1.-smoothstep(.3,1.25,vBp.y+.35*(bf(vBp*vec3(3.,1.,3.))-.5));float st=bf(vBp*vec3(14.,.8,14.));gD=clamp(${low.toFixed(2)}*hgt*(.45+.9*st)+${all.toFixed(2)}*bf(vBp*1.3)*(.5+st),0.,.85);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.125,.112,.096),gD);}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,${rough.toFixed(2)},min(1.,gD*1.6));`);
    if (m.isMeshPhysicalMaterial) s.fragmentShader = s.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>').replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat;');
  };
  m.customProgramCacheKey = () => `w${low}${all}${rough}`;
}
export function buildBus({ busGltf, grain }) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const model = busGltf.scene; body.add(model);
  const inv = { value: new THREE.Matrix4() };
  const layerOf = (o) => { for (let p = o; p && p !== model; p = p.parent) { if (p.name.startsWith('ext_')) return LAYER_EXT; if (p.name.startsWith('int_')) return LAYER_INT; } return 0; };
  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  const glass = {
    mat_glass: P({ color: 0x0a0e0f, roughness: .03, metalness: 0, transparent: true, opacity: .90, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: .01, depthWrite: false, specularIntensity: 1 }),
    mat_windshield_ext: P({ color: 0x0d1614, roughness: .02, transparent: true, opacity: .56, envMapIntensity: 1.9, clearcoat: 1, clearcoatRoughness: .01, depthWrite: false }),
    mat_doorglass: P({ color: 0x0c1412, roughness: .03, transparent: true, opacity: .55, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: .01, depthWrite: false }),
  };
  const glassInt = P({ color: 0xa9bcc0, roughness: .06, transparent: true, opacity: .045, envMapIntensity: .5, depthWrite: false, side: 2 });
  const mats = {}, clones = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const L = layerOf(o); if (L) o.layers.set(L);
    const m = o.material, n = m.name;
    if (glass[n]) { o.material = glass[n]; o.castShadow = false; clones.push(o); return; }
    if (!mats[n]) {
      mats[n] = m; if (/decal/.test(n)) { m.transparent = true; m.side = THREE.FrontSide; } m.userData.inv = inv; if (m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial) m.envMapIntensity = 1;
      if (n === 'mat_paint') { m.clearcoat = 1; m.clearcoatRoughness = .06; m.roughness = .42; m.envMapIntensity = 1.05; weather(m, .42, .10, .75); }
      else if (n === 'mat_bumper' || n === 'mat_gasket') weather(m, .13, .10, .85);
      else if (n === 'mat_tire') weather(m, .22, .10, .95);
      else if (n === 'mat_rim' || n === 'mat_hub' || n === 'mat_alu') { m.roughness = n === 'mat_rim' ? .22 : .34; weather(m, .30, .12, .6); }
      else if (/mat_int_(dash|dashtop|wheel|driverseat|farebox|knob|deck|grey)$/.test(n) && grain) { m.normalMap = grain; m.normalScale = new THREE.Vector2(.16, .16); }
      if (/decal/.test(n)) { m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; o.renderOrder = 5; }
      if (m.map) m.map.anisotropy = 16;
    }
    o.material = mats[n]; if (/decal/.test(n)) o.renderOrder = 5;
    o.castShadow = false; o.receiveShadow = !/led_|lcd|mdt/.test(n);
  });
  for (const o of clones) { o.layers.set(LAYER_EXT); o.renderOrder = 3; const c = new THREE.Mesh(o.geometry, glassInt); c.layers.set(LAYER_INT); o.add(c); }
  // box-projected texture coordinates for the plastic grain
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh || !o.material.normalMap || o.material.normalMap !== grain) return;
    const g = o.geometry, p = g.attributes.position, nr = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const a = [Math.abs(nr.getX(i)), Math.abs(nr.getY(i)), Math.abs(nr.getZ(i))], k = a.indexOf(Math.max(...a)); const q = [p.getX(i), p.getY(i), p.getZ(i)]; uv[i * 2] = q[(k + 1) % 3] * 13; uv[i * 2 + 1] = q[(k + 2) % 3] * 13; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
  const find = (n) => model.getObjectByName(n);
  const wheels = ['FL', 'FR', 'RL', 'RR'].map((n) => { const o = find('wheel_' + n); o.rotation.order = 'YXZ'; return { o, steer: n[0] === 'F' }; });
  const sw = find('int_steering_wheel');
  const mirrors = [];
  const mk = (side, target) => {
    const g = find('mirror_' + side), gl = find('mirror_glass_' + side); const rt = new THREE.WebGLRenderTarget(300, 480, { type: THREE.HalfFloatType });
    gl.material = new THREE.MeshBasicMaterial({ map: rt.texture }); const uv = gl.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); uv.needsUpdate = true;
    const cam = new THREE.PerspectiveCamera(side === 'L' ? 26 : 32, .25 / .40, .1, 400); cam.layers.enable(LAYER_EXT); g.add(cam); cam.position.set(0, 0, .06); g.updateMatrixWorld(true); cam.lookAt(target); mirrors.push({ side, rt, cam, glass: gl });
  };
  mk('L', new THREE.Vector3(-2.1, 1.2, 8)); mk('R', new THREE.Vector3(2.3, 1.1, 6));
  const eye = new THREE.Object3D(); eye.position.copy(BUS.eye); body.add(eye);
  // ---- fewer pieces: everything that never moves is joined into one mesh per material ----
  const doors = [['door_front_0', 1], ['door_front_1', -1]].map(([n, d]) => ({ o: find(n), d })).filter((q) => q.o), needle = find('int_needle_0'), needleQ = needle?.quaternion.clone();
  const moving = new Set([...wheels.map((w) => w.o), sw, ...doors.map((q) => q.o), needle, ...mirrors.map((m) => m.glass)].filter(Boolean));
  root.updateMatrixWorld(true); const joinIn = (home) => {
    const sets = new Map(), M0 = home.matrixWorld.clone().invert(), gone = [];
    const walk = (o) => { if (o !== home && moving.has(o)) return; if (o.isMesh && !Array.isArray(o.material)) { const k = o.material.uuid + o.layers.mask + '|' + o.renderOrder; if (!sets.has(k)) sets.set(k, { o, g: [] }); let g = o.geometry.clone(); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const q = new THREE.BufferGeometry(), n = g.attributes.position.count, F = (A, c) => { const v = new Float32Array(n * c); if (A) for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) v[i * c + j] = A.getComponent(i, j); return new THREE.BufferAttribute(v, c); }; if (!g.attributes.normal) g.computeVertexNormals(); q.setAttribute('position', F(g.attributes.position, 3)); q.setAttribute('normal', F(g.attributes.normal, 3)); q.setAttribute('uv', F(g.attributes.uv, 2)); const m = M0.clone().multiply(o.matrixWorld); q.setIndex([...g.index.array]); q.applyMatrix4(m); if (m.determinant() < 0) { const ix = q.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } } sets.get(k).g.push(q); gone.push(o); } for (const c of [...o.children]) walk(c); };
    walk(home); for (const o of gone) { if (o === home) { o.geometry = new THREE.BufferGeometry(); o.visible = true; } else { for (const c of [...o.children]) if (!gone.includes(c)) o.parent.attach(c); o.removeFromParent(); } }
    for (const { o, g } of sets.values()) { const m = new THREE.Mesh(mergeGeometries(g), o.material); m.layers.mask = o.layers.mask; m.renderOrder = o.renderOrder; m.receiveShadow = o.receiveShadow; m.castShadow = false; home.add(m); }
  };
  joinIn(model); for (const w of wheels) joinIn(w.o); if (sw) joinIn(sw); for (const q of doors) joinIn(q.o);
  // simple hidden boxes cast the bus's shadow (much cheaper than its 130,000 triangles)
  const hid = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), cast = (w, h, l, x, y, z, layer) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), hid); m.position.set(x, y, z); m.castShadow = true; m.layers.set(layer); body.add(m); };
  const zc = (BUS.rear - BUS.front) / 2; cast(2.3, 2.45, 11.7, 0, 1.6, zc, LAYER_EXT); cast(2.5, .06, 12, 0, 2.98, zc, LAYER_INT); for (const x of [-1.25, 1.25]) { cast(.04, 1.0, 12, x, .85, zc, LAYER_INT); cast(.04, .35, 12, x, 2.75, zc, LAYER_INT); } cast(2.5, 2.5, .05, 0, 1.7, BUS.rear - .1, LAYER_INT);
  let spin = 0, blink = 0, door = 0; const yAxis = new THREE.Vector3(0, 1, 0), dq = new THREE.Quaternion(), door0 = doors.map((q) => q.o.position.clone());
  function update(s, dt = 1 / 60) {
    root.position.set(s.x, 0, s.z); root.rotation.y = s.yaw; body.position.y = s.bodyY || 0; body.rotation.set(s.pitch || 0, 0, s.roll || 0, 'YXZ');
    spin = (spin - (s.v / BUS.wheelRadius) * dt) % (Math.PI * 2);
    for (const w of wheels) { w.o.rotation.y = w.steer ? -s.roadWheelAngle : 0; w.o.rotation.x = spin; }
    if (sw) sw.rotation.y = -s.wheelAngle;
    door += ((s.doorOpen ? 1 : 0) - door) * (1 - Math.exp(-dt * 4)); doors.forEach((q, i) => { q.o.rotation.y = q.d * door * 1.5; q.o.position.set(door0[i].x - .2 * door, door0[i].y, door0[i].z + q.d * .2 * door); });
    if (needle) { dq.setFromAxisAngle(yAxis, -(Math.min(Math.abs(s.v) * 2.237, 80) - 13) / 80 * 4.712); needle.quaternion.copy(needleQ).multiply(dq); }
    blink = (blink + dt) % .72; const on = blink < .36, L = on && (s.signal === 'left' || s.signal === 'hazard'), R = on && (s.signal === 'right' || s.signal === 'hazard');
    mats.mat_amberL.emissiveIntensity = L ? 3 : .01; mats.mat_amberR.emissiveIntensity = R ? 3 : .01; for (const n in mats) if (/tail|brake|stop/.test(n) && mats[n].emissive) mats[n].emissiveIntensity = s.brake > .05 || s.parkingBrake ? 2.6 : .5;
    root.updateMatrixWorld(true); inv.value.copy(body.matrixWorld).invert(); return on && s.signal !== 'off';
  }
  // glow: 0 = day, 1 = night
  function night(k) {
    const E = { mat_int_panel: [.05, 1.0], mat_int_shift: [.2, 1], mat_int_lampB: [.5, 1.2], mat_int_lcdo: [.35, .7], mat_int_lcdg: [.5, .9], mat_int_lcdc: [.35, .9], mat_int_mdt: [.55, .7], mat_led_front: [1.3, 1.6], mat_led_side: [1.2, 1.5], mat_led_rear: [1.2, 1.5], mat_int_needle: [.15, .8], mat_int_lampA: [.7, 1.6], mat_int_lampG: [.6, 1.3], mat_int_lampR: [.6, 1.3], mat_int_light: [.25, 0], mat_head: [2, 12], mat_marker: [.35, 2] };
    for (const n in E) if (mats[n]) { mats[n].emissiveIntensity = E[n][0] + (E[n][1] - E[n][0]) * k; if (/lcd|mdt|led_/.test(n)) mats[n].color.setScalar(.25); }
  }
  night(0);
  // ---- signs and screens show the route you are driving ----
  const screens = {}, screen = (mat, w, h) => { if (!screens[mat]) { const m = mats['mat_' + mat]; if (!m) return null; const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; m.map = m.emissiveMap = t; m.needsUpdate = true; screens[mat] = { c, t, g: c.getContext('2d') }; } return screens[mat]; };
  const led = (mat, cols, rows, parts) => {
    const s = screen(mat, cols * 6, rows * 6); if (!s) return; const k = document.createElement('canvas'); k.width = cols; k.height = rows; const q = k.getContext('2d', { willReadFrequently: true }); let gap = 5, sq = 1; const fit = () => parts.map(([t, h, f]) => { q.font = `700 ${Math.round(h * 1.36)}px Arial`; return q.measureText(t).width * f * sq; }); let w = fit(), tot = w.reduce((a, b) => a + b, 0) + gap * (parts.length - 1); if (tot > cols - 4) { sq = (cols - 4 - gap * (parts.length - 1)) / (tot - gap * (parts.length - 1)); w = fit(); tot = cols - 4; }
    let x = (cols - tot) / 2; q.fillStyle = '#fff'; q.textBaseline = 'alphabetic'; parts.forEach(([t, h, f], i) => { q.save(); q.font = `700 ${Math.round(h * 1.36)}px Arial`; q.translate(x, (rows + h) / 2 - 0.5); q.scale(f * sq, 1); q.fillText(t, 0, 0); q.restore(); x += w[i] + gap; });
    const d = q.getImageData(0, 0, cols, rows).data, g = s.g; g.fillStyle = '#050506'; g.fillRect(0, 0, s.c.width, s.c.height); for (let y = 0; y < rows; y++) for (let i = 0; i < cols; i++) { const on = d[(y * cols + i) * 4 + 3] > 110; g.fillStyle = on ? '#ff9e14' : '#14110d'; g.beginPath(); g.arc(i * 6 + 3, y * 6 + 3, on ? 2.7 : 1.8, 0, 7); g.fill(); } s.t.needsUpdate = true;
  };
  let rt = ['', '']; function setRoute(id, to) { rt = [id, to]; const T = to.toUpperCase(); led('led_front', 236, 28, id ? [[id, 23, .9], [T, 18, .8]] : [['NOT IN SERVICE', 18, .85]]); led('led_side', 104, 18, id ? [[id, 14, .9], [T, 12, .75]] : [['NOT IN SERVICE', 12, .75]]); led('led_rear', 56, 26, [[id || '--', 20, .95]]); const o = screen('int_lcdo', 400, 110); if (o) { o.g.fillStyle = '#807e1e'; o.g.fillRect(0, 0, 400, 110); o.g.fillStyle = '#181804'; o.g.font = '700 40px Arial'; o.g.fillText('DISPATCH  CH 04', 14, 46); o.g.fillText(id ? 'ROUTE ' + id : 'NO ROUTE', 14, 96); o.t.needsUpdate = true; } setNext('', 0); }
  function setNext(name, left) { const s = screen('int_mdt', 640, 420); if (!s) return; const g = s.g, clip = (t, w) => { while (t.length > 3 && g.measureText(t).width > w) t = t.slice(0, -1); return t; }; g.fillStyle = '#0d0e10'; g.fillRect(0, 0, 640, 420); g.strokeStyle = '#2cbe6e'; g.lineWidth = 14; g.beginPath(); g.arc(152, 208, 103, 0, 7); g.stroke(); g.textAlign = 'center'; g.fillStyle = '#f0f0ee'; g.font = '700 92px Arial'; g.fillText(rt[0] ? left : '-', 152, 220); g.fillStyle = '#969ca0'; g.font = '700 26px Arial'; g.fillText('STOPS LEFT', 152, 262); g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = '700 66px Arial'; g.fillText(rt[0] || 'No route', 296, 140); g.fillStyle = '#e1e2e2'; g.font = '700 38px Arial'; g.fillText(clip(rt[1], 330), 296, 200); g.fillStyle = '#8c9296'; g.font = '400 28px Arial'; g.fillText(rt[0] ? 'Next stop' : '', 296, 258); g.fillStyle = '#e1e2e2'; g.font = '700 34px Arial'; const [a, b = ''] = name.split(' + '); g.fillText(clip(a, 330), 296, 300); g.fillText(clip(b && '+ ' + b, 330), 296, 342); s.t.needsUpdate = true; }
  return { setRoute, setNext, root, body, eye, wheels, sw, doors, needle, mirrors, update, night, mats, glass, glassInt };
}
