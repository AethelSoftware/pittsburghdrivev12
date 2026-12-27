// The map: loads 200 m squares around the bus, answers "how high is the road here?"
// and "what could I hit?", and draws the repeated things (cars, trees, signs).
import * as T from 'three';
import { cityMaterials } from './materials.js';
import { expandRoute } from './routes.js';
import { readNet } from './net.js';
const TS = 200, WATER = -0.4;
const hash = (a, b) => { let h = (Math.floor(a * 10) * 73856093) ^ (Math.floor(b * 10) * 19349663); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const PAINT = [0xe8e8e6, 0xe8e8e6, 0x1b1d20, 0x1b1d20, 0x8f959b, 0x8f959b, 0x55595e, 0x55595e, 0x6d1518, 0x1b2f52, 0x34505f, 0x3c4a3a, 0x8d8064, 0x7a1f1f].map((c) => new T.Color(c));
const BUSPAINT = [0xb3161b, 0x123f8f, 0x0f6b3a, 0xe0a012, 0x0d7f86, 0x5a2a7d, 0xd9dcdd, 0xc2417a, 0x2f8fd0].map((c) => new T.Color(c));
const loadTex = (u, srgb = true) => new Promise((ok, no) => new T.TextureLoader().load(u, (t) => { if (srgb) t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, () => no(new Error('missing ' + u))));

class Pool { // many copies of one shape, drawn in a single call
  constructor(scene, geo, mat, max, { shadow = false, colors = false } = {}) {
    this.m = new T.InstancedMesh(geo, mat, max); this.m.frustumCulled = false; this.m.castShadow = shadow; this.m.receiveShadow = true; this.m.count = 0; this.max = max; if (colors) this.m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3); this.m.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(this.m);
  }
  begin() { this.n = 0; }
  add(x, y, z, yaw, sx = 1, sy = 1, sz = 1, pitch = 0, col) {
    if (this.n >= this.max) return; const a = this.m.instanceMatrix.array, o = this.n * 16, c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    a[o] = c * sx; a[o + 1] = 0; a[o + 2] = -s * sx; a[o + 3] = 0; a[o + 4] = s * sp * sy; a[o + 5] = cp * sy; a[o + 6] = c * sp * sy; a[o + 7] = 0; a[o + 8] = s * cp * sz; a[o + 9] = -sp * sz; a[o + 10] = c * cp * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
    if (col) { const q = this.m.instanceColor.array; q[this.n * 3] = col.r; q[this.n * 3 + 1] = col.g; q[this.n * 3 + 2] = col.b; } this.n++;
  }
  end() { this.m.count = this.n; this.m.visible = this.n > 0; const u = (b, k) => { b.clearUpdateRanges(); b.addUpdateRange(0, this.n * k); b.needsUpdate = true; }; u(this.m.instanceMatrix, 16); if (this.m.instanceColor) u(this.m.instanceColor, 3); }
}

export class World {
  static async create(scene, renderer, settings, onProgress = () => {}) {
    const w = new World(); w.scene = scene; w.settings = settings; w.renderer = renderer; let n = 0; const step = () => onProgress(Math.min(1, ++n / 40));
    const get = async (u, t) => { const r = await fetch(u); if (!r.ok) throw new Error('missing ' + u); step(); return r[t](); };
    const [area, mats, mj, mb, bj, bb, ...tx] = await Promise.all([Promise.all([get('./map/net.json', 'arrayBuffer'), get('./map/net.bin', 'arrayBuffer')]).then(([a, b]) => readNet(a, b)), cityMaterials(step), get('./assets/models/models.json', 'json'), get('./assets/models/models.bin', 'arrayBuffer'), get('./assets/models/bus.json', 'json'), get('./assets/models/bus.bin', 'arrayBuffer'), ...['suv.jpg', 'pickup.jpg', 'prius.jpg', 'leaves.png', 'bark.jpg'].map((f) => loadTex('./assets/models/' + f))]);
    w.area = area; w.mats = mats; w.tiles = new Map(); w.have = new Set(area.tiles.map((t) => t.join())); w.queue = []; w.busy = 0;
    w.workers = Array.from({ length: 3 }, () => { const k = new Worker(new URL('./tileworker.js', import.meta.url)); k.onmessage = (e) => { k.idle = true; w.busy--; w.arrive(e.data); w.pump(); }; k.idle = true; return k; });
    for (const r of area.routes) expandRoute(area, r); w.buildModels(mj, mb, tx); w.buildBuses(bj, bb); w.water(); w.laneIndex(); return w;
  }
  geometry(d, extra) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(d.p, 3)); const n = new T.BufferAttribute(d.n, 4, true); g.setAttribute('normal', n); g.setAttribute('nm4', n); if (d.c) g.setAttribute('color', new T.BufferAttribute(d.c, 4, true)); if (d.x) g.setAttribute('wuv', new T.BufferAttribute(d.x, extra)); if (d.s) g.setAttribute('seed', new T.BufferAttribute(d.s, 1)); g.setIndex(new T.BufferAttribute(d.i, 1)); g.computeBoundingSphere(); return g;
  }
  // ---------- streaming ----------
  dist(kx, ky, x, z) { const dx = Math.max(kx * TS - x, 0, x - (kx + 1) * TS), dy = Math.max(ky * TS + z, 0, -z - (ky + 1) * TS); return Math.hypot(dx, dy); }
  update(x, z, view) {
    const R = this.settings.viewDistance, near = this.settings.detailRadius, a = Math.floor((x - R) / TS), b = Math.floor((x + R) / TS), c = Math.floor((-z - R) / TS), d = Math.floor((-z + R) / TS); this.queue.length = 0;
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const k = i + ',' + j; if (this.tiles.has(k) || !this.have.has(k)) continue; const q = this.dist(i, j, x, z); if (q < R) this.queue.push([q, i, j]); }
    this.queue.sort((p, q) => p[0] - q[0]); let lr = this.queue.length ? this.queue[0][0] : R; for (const t of this.tiles.values()) if (!t.g) lr = Math.min(lr, this.dist(t.kx, t.ky, x, z)); this.loadedR = lr; this.pump();
    for (const [k, t] of this.tiles) {
      if (!t.g) continue; const q = this.dist(t.kx, t.ky, x, z); if (q > R + 250) { this.drop(k, t); continue; }
      const n = q < near; for (const [name, m] of Object.entries(t.g)) m.visible = q < R && (name === 'g1' ? !n : name === 'g0' || name === 'D' || name === 'S' ? n : name === 'mk' ? q < near * 2 : true); t.near = n;
    }
    if (!this.px || Math.hypot(x - this.px, z - this.pz) > 12 || this.dirty) { this.px = x; this.pz = z; this.dirty = false; this.fillStatic(x, z); }
  }
  pump() { for (const w of this.workers) { if (!w.idle || !this.queue.length) continue; const [, kx, ky] = this.queue.shift(); this.tiles.set(kx + ',' + ky, { kx, ky }); w.idle = false; this.busy++; w.postMessage({ url: new URL(`../map/${kx}_${ky}.bin`, import.meta.url).href, kx, ky }); } }
  async settle(x, z, r, onProgress) { this.px = null; for (;;) { this.update(x, z); let n = 0, ok = 0; for (let i = Math.floor((x - r) / TS); i <= (x + r) / TS; i++) for (let j = Math.floor((-z - r) / TS); j <= (-z + r) / TS; j++) { const k = i + ',' + j; if (!this.have.has(k) || this.dist(i, j, x, z) > r) continue; n++; if (this.tiles.get(k)?.g) ok++; } onProgress?.(ok / Math.max(n, 1)); if (ok >= n) break; await new Promise((f) => setTimeout(f, 15)); } this.px = null; this.update(x, z); }
  arrive(d) {
    const key = d.kx + ',' + d.ky, t = this.tiles.get(key); if (d.error) { console.error('map square', key, d.error); t.g = {}; return; }
    const M = this.mats, g = {}, grp = new T.Group(); grp.position.set(d.kx * TS, 0, -d.ky * TS); const put = (n, mat, cast, recv, x) => { if (!d[n]) return; const m = new T.Mesh(this.geometry(d[n], x), mat); m.castShadow = cast; m.receiveShadow = recv; m.visible = false; m.matrixAutoUpdate = false; grp.add(m); g[n] = m; };
    put('g0', M.ground, false, true); put('g1', M.ground, false, true); put('st', M.ground, true, true); put('mk', M.marks, false, true); put('W', M.build, true, true); put('D', M.build, true, true); put('G', M.win, false, true, 4); put('S', M.lamp, false, false, 2); if (g.mk) g.mk.renderOrder = 1; if (g.G) g.G.renderOrder = 2;
    grp.updateMatrixWorld(true); this.scene.add(grp); Object.assign(t, { g, grp, surf: d.surf, trees: d.trees, cars: d.cars, signs: d.signs, stops: d.stops }); this.dirty = true;
    // things the bus can hit, in 10 m cells
    const cells = new Map(), add = (o) => { const r = Math.hypot(o.hx, o.hz); for (let i = Math.floor((o.cx - r) / 10); i <= Math.floor((o.cx + r) / 10); i++) for (let j = Math.floor((o.cz - r) / 10); j <= Math.floor((o.cz + r) / 10); j++) { const k = i * 100003 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); } };
    const box = (x, y, l, w, a, y0, y1, kind) => add({ cx: x, cz: -y, hx: l, hz: w, ux: Math.cos(a), uz: -Math.sin(a), vx: Math.sin(a), vz: Math.cos(a), y0, y1, kind });
    for (const o of d.obs) box(o[1], o[2], o[3], o[4], o[5], o[6], o[7], 'wall'); for (const w of d.bw) { const L = Math.hypot(w[2] - w[0], w[3] - w[1]); for (let s = 0, n = Math.ceil(L / 15); s < n; s++) { const f = (s + 0.5) / n; box(w[0] + (w[2] - w[0]) * f, w[1] + (w[3] - w[1]) * f, L / n / 2, 0.12, Math.atan2(w[3] - w[1], w[2] - w[0]), w[4], w[5], 'building'); } }
    for (const p of d.poles) box(p[0], p[1], 0.14, 0.14, 0, p[2], p[2] + 8, 'pole'); for (const c of d.cars) box(c[0], c[1], 2.3, 0.92, c[3], c[2], c[2] + 1.6, 'parked'); for (const c of d.trees) box(c[0], c[1], 0.18, 0.18, 0, c[2], c[2] + 5, 'tree'); t.cells = cells;
  }
  drop(k, t) { this.scene.remove(t.grp); t.grp.traverse((o) => o.geometry?.dispose()); this.tiles.delete(k); this.dirty = true; }
  // ---------- questions the physics asks ----------
  // height and material of the road/ground nearest to yRef (so you stay on the bridge or under it)
  surfaceAt(x, z, yRef) {
    const kx = Math.floor(x / TS), ky = Math.floor(-z / TS), near = (q) => q && !(Math.abs(q[0] - yRef) > 0.8), closer = (q, b) => q && (!b || Math.abs(q[0] - yRef) < Math.abs(b[0] - yRef)); let b = this.surfaceIn(x, z, yRef, kx, ky); if (near(b)) return b;
    // pieces that start in the next square reach a few metres into this one
    const lx = x - kx * TS, ln = -z - ky * TS, ex = lx < 6 ? -1 : lx > TS - 6 ? 1 : 0, ey = ln < 6 ? -1 : ln > TS - 6 ? 1 : 0; for (const [i, j] of [[ex, 0], [0, ey], [ex, ey]]) if (i || j) { const q = this.surfaceIn(x, z, yRef, kx + i, ky + j); if (closer(q, b)) b = q; } if (near(b)) return b;
    for (const [i, j] of [[0.05, 0.03], [-0.05, -0.03], [0.03, -0.05], [-0.03, 0.05], [0.3, 0.1], [-0.3, -0.1], [0.1, -0.3], [-0.1, 0.3]]) { const q = this.surfaceIn(x + i, z + j, yRef, kx, ky); if (closer(q, b)) b = q; } return b; // hairline cracks
  }
  surfaceIn(x, z, yRef, kx, ky) {
    const s = this.tiles.get(kx + ',' + ky)?.surf; if (!s) return null; const lx = x - kx * TS, lz = z + ky * TS, col = Math.floor((lx + 20) / 4), row = Math.floor((lz + 220) / 4); if (col < 0 || row < 0 || col > 59 || row > 59) return null; const c = row * 60 + col, P = s.t; let best = null, bd = 1e9;
    for (let q = s.st[c]; q < s.st[c + 1]; q++) {
      const id = s.li[q], o = id * 9, ax = P[o], az = P[o + 2], d1x = P[o + 3] - ax, d1z = P[o + 5] - az, d2x = P[o + 6] - ax, d2z = P[o + 8] - az, den = d1x * d2z - d2x * d1z; if (Math.abs(den) < 1e-9) continue; const px = lx - ax, pz = lz - az, u = (px * d2z - d2x * pz) / den, v = (d1x * pz - px * d1z) / den; if (u < -0.002 || v < -0.002 || u + v > 1.004) continue;
      const h = P[o + 1] + u * (P[o + 4] - P[o + 1]) + v * (P[o + 7] - P[o + 1]), d = Number.isNaN(yRef) ? -h + 1e6 : Math.abs(h - yRef); if (d < bd - (s.m[id] === 100 ? 0.05 : 0)) { bd = d; best = [h, s.m[id]]; }
    } return best;
  }
  surface(x, z, yRef) {
    const s = this.surfaceAt(x, z, yRef), o = (this._s ??= {}); o.edge = !s && !this.have?.has(Math.floor(x / TS) + ',' + Math.floor(-z / TS)); if (!s) { o.h = Number.isNaN(yRef) ? 0 : yRef; o.curb = 0; o.water = o.edge; return o; }
    const road = s[1] <= 2 || s[1] === 7 || s[1] === 100; o.curb = road ? 0 : 0.15; o.h = s[0] - o.curb; o.water = s[0] < WATER + 0.15; return o;
  }
  heightAt(x, z, y) { return this.surfaceAt(x, z, y)?.[0] ?? y; }
  *queryObstacles(x, z, r) {
    const seen = new Set(); for (let i = Math.floor((x - r) / 10); i <= Math.floor((x + r) / 10); i++) for (let j = Math.floor((z - r) / 10); j <= Math.floor((z + r) / 10); j++) { const k = i * 100003 + j; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t = this.tiles.get(Math.floor((i * 10 + 5 + a * 9) / TS) + ',' + Math.floor((-j * 10 - 5 + b * 9) / TS)); const l = t?.cells?.get(k); if (l) for (const o of l) if (!seen.has(o)) { seen.add(o); if (o.kind !== 'parked' || !this.settings.noParked) yield o; } } }
    if (this.traffic) yield* this.traffic.obstacles(x, z, r);
  }
  blocked(x, y, z) { for (const o of this.queryObstacles(x, z, 1)) if (o.kind === 'building' && y < o.y1 + 0.5 && y > o.y0) { const dx = x - o.cx, dz = z - o.cz; if (Math.abs(dx * o.ux + dz * o.uz) < o.hx + 0.6 && Math.abs(dx * o.vx + dz * o.vz) < o.hz + 0.6) return true; } return false; }
  // ---------- lanes ----------
  laneIndex() {
    const A = this.area; this.lg = new Map(); A.lanes.forEach((l, id) => { l.id = id; for (let i = 0; i < l.p.length; i += 3) { const k = Math.floor(l.p[i] / 25) * 100003 + Math.floor(l.p[i + 2] / 25); if (!this.lg.has(k)) this.lg.set(k, []); this.lg.get(k).push(id, i); } });
  }
  nearestLane(x, z, y = NaN, maxD = 60, ok = () => true) {
    let best = null, bd = maxD; const A = this.area.lanes, r = Math.ceil(maxD / 25); for (let i = Math.floor(x / 25) - r; i <= Math.floor(x / 25) + r; i++) for (let j = Math.floor(z / 25) - r; j <= Math.floor(z / 25) + r; j++) {
      const c = this.lg.get(i * 100003 + j); if (c) for (let q = 0; q < c.length; q += 2) { const l = A[c[q]], n = c[q + 1]; if (!ok(l)) continue; const p = l.p; for (const m of [n - 3, n]) { if (m < 0 || m + 3 >= p.length) continue; const dx = p[m + 3] - p[m], dz = p[m + 5] - p[m + 2], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p[m]) * dx + (z - p[m + 2]) * dz) / L2)), d = Math.hypot(p[m] + dx * t - x, p[m + 2] + dz * t - z) + (Number.isNaN(y) ? 0 : Math.max(0, Math.abs(p[m + 1] - y) - 2) * 3); if (d < bd) { bd = d; const L = Math.sqrt(L2); best = { lane: l, d, x: p[m] + dx * t, y: p[m + 1] + (p[m + 4] - p[m + 1]) * t, z: p[m + 2] + dz * t, dx: dx / L, dz: dz / L }; } } } } return best;
  }
  streetName(x, z, y) { const n = this.nearestLane(x, z, y, 25); return n && n.lane.w >= 0 ? this.area.names[n.lane.w] : ''; }
  // ---------- models ----------
  buildModels(mj, mb, [suv, pickup, prius, leaves, bark]) {
    const S = this.scene, geo = (n) => { const q = mj.parts[n], g = new T.BufferGeometry(); let o = q.off; const f = (k, c) => { const a = new Float32Array(mb, o, q.nv * c); o += q.nv * c * 4; g.setAttribute(k, new T.BufferAttribute(a, c)); }; f('position', 3); f('normal', 3); f('uv', 2); g.setIndex(new T.BufferAttribute(new Uint32Array(mb, o, q.ni), 1)); return g; };
    const carMat = (map) => { const m = new T.MeshStandardMaterial({ map, roughness: 0.3, metalness: 0.1, envMapIntensity: 1.1, side: T.DoubleSide }); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
 bool body=vMapUv.x<.5;if(body){vec3 c=diffuseColor.rgb;float l=max(c.r,max(c.g,c.b)),q=l-min(c.r,min(c.g,c.b));float k=smoothstep(.12,.45,l)*(1.-smoothstep(.1,.3,q/max(l,.01)));diffuseColor.rgb=mix(c,c*vColor.rgb*1.05,k);}`).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=body?.28:.5;'); }; m.customProgramCacheKey = () => 'car'; return m; };
    this.kinds = ['suv', 'pickup', 'prius']; this.carPools = this.kinds.map((k, i) => { const m = carMat([suv, pickup, prius][i]); return [new Pool(S, geo(k), m, 160, { shadow: true, colors: true }), new Pool(S, geo(k + '_far'), m, 1400, { colors: true })]; });
    bark.wrapS = bark.wrapT = T.RepeatWrapping; const bm = new T.MeshStandardMaterial({ map: bark, roughness: 0.95 }), lm = new T.MeshStandardMaterial({ map: leaves, alphaTest: 0.45, side: T.DoubleSide, roughness: 1, color: 0xcad6a8, envMapIntensity: 0.65 });
    this.leafFade = { value: 0 }; lm.onBeforeCompile = (s) => { s.uniforms.uFade = this.leafFade; s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(position-vec3(.15,2.4,.5));').replace('#include <common>', '#include <common>\nvarying float vH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvH=length(position-vec3(.15,2.8,.5));'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH;uniform float uFade;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=.45+.5*smoothstep(.2,1.9,vH);{float nd=length(vViewPosition);if(nd<uFade&&fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5)>(nd-uFade+3.)/3.)discard;}').replace('#include <normal_fragment_begin>', T.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')); };
    const parts = [[geo('bark_trunk'), bm], [geo('bark_branches'), bm], [geo('leaf'), lm]]; this.treePools = parts.map(([g, m]) => new Pool(S, g, m, 420, { shadow: true, colors: m === lm })); this.treePools[2].m.receiveShadow = false; this.bakeTree(parts);
    // stop signs and bus stop signs
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const q = cv.getContext('2d'); q.fillStyle = '#b01c1c'; q.fillRect(0, 0, 256, 256); q.strokeStyle = '#fff'; q.lineWidth = 9; q.beginPath(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + (i * Math.PI) / 4; q.lineTo(128 + 119 * Math.cos(a), 128 + 119 * Math.sin(a)); } q.closePath(); q.stroke(); q.fillStyle = '#fff'; q.textAlign = 'center'; q.font = '700 84px Arial'; q.fillText('STOP', 128, 158); q.fillStyle = '#17233f'; q.fillRect(256, 0, 256, 256); q.fillStyle = '#ffd23c'; q.fillRect(256, 0, 256, 64); q.fillStyle = '#17233f'; q.font = '800 46px Arial'; q.fillText('BUS STOP', 384, 49, 236); q.fillStyle = '#fff'; q.font = '800 92px Arial'; q.textAlign = 'center'; q.fillText('PRT', 384, 176);
    const sm = new T.MeshStandardMaterial({ map: Object.assign(new T.CanvasTexture(cv), { colorSpace: T.SRGBColorSpace, anisotropy: 8 }), roughness: 0.5 }), oct = new T.CircleGeometry(0.38, 8, Math.PI / 8); { const u = oct.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, u.getX(i) / 2); }
    const pl = new T.PlaneGeometry(0.46, 0.46); { const u = pl.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, 0.5 + u.getX(i) / 2); } this.signPool = new Pool(S, oct, sm, 300); this.backPool = new Pool(S, oct, new T.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.5 }), 300); this.stopPool = new Pool(S, pl, sm, 200);
  }
  // computer-driven buses: one shape, many paint colours, plus a lit sign per route
  buildBuses(j, b) {
    const geo = (n) => { const q = j[n], g = new T.BufferGeometry(); let o = q.off; g.setAttribute('position', new T.BufferAttribute(new Float32Array(b, o, q.nv * 3), 3)); o += q.nv * 12; g.setAttribute('normal', new T.BufferAttribute(new Float32Array(b, o, q.nv * 3), 3)); o += q.nv * 12; g.setAttribute('bcol', new T.BufferAttribute(new Uint8Array(b, o, q.nv * 4), 4, true)); o += q.nv * 4; g.setIndex(new T.BufferAttribute(new Uint32Array(b, o, q.ni), 1)); return g; };
    const m = new T.MeshStandardMaterial({ roughness: 0.35, metalness: 0, envMapIntensity: 1.1, side: T.DoubleSide }); m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bcol;varying vec4 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=bcol;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vB;').replace('#include <color_fragment>', 'diffuseColor.rgb=mix(vB.rgb,vColor.rgb,step(.5,vB.a));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vB.a>.5?.32:(vB.r<.03&&vB.b>vB.r*1.05?.06:.6);'); }; m.customProgramCacheKey = () => 'aibus';
    this.busPools = [new Pool(this.scene, geo('near'), m, 30, { shadow: true, colors: true }), new Pool(this.scene, geo('far'), m, 40, { colors: true })]; this.busSigns = new Map(); this.signBox = j.signs; this.signFree = [];
  }
  busSign(r) { // front, side and rear signs share one picture
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d'); g.fillStyle = '#060606'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#ff9e14'; g.textBaseline = 'middle'; g.font = '700 104px Arial'; const to = r.head.split('-').slice(1).join('-') || r.head; g.fillText(r.id, 18, 70, 190); const w = Math.min(190, g.measureText(r.id).width); g.font = '700 82px Arial'; g.fillText(to, 50 + w, 70, 700 - w); g.textAlign = 'center'; g.font = '700 112px Arial'; g.fillText(r.id, 896, 70, 236);
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; const m = new T.MeshBasicMaterial({ map: t, side: T.DoubleSide }), G = new T.Group(), { front: f, rear: k, side: d } = this.signBox, P = [], U = [], q = (a, b, c, e, u0, u1) => { P.push(...a, ...b, ...c, ...a, ...c, ...e); U.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1); };
    const zf = f[0][2] - 0.02, zg = f[1][2] - 0.02; q([f[1][0], f[0][1], zf], [f[0][0], f[0][1], zf], [f[0][0], f[1][1], zg], [f[1][0], f[1][1], zg], 0, 0.75); q([k[0][0], k[0][1], k[1][2] + 0.02], [k[1][0], k[0][1], k[1][2] + 0.02], [k[1][0], k[1][1], k[1][2] + 0.02], [k[0][0], k[1][1], k[1][2] + 0.02], 0.752, 0.998); const x = d[1][0] + 0.02; q([x, d[0][1], d[1][2]], [x, d[0][1], d[0][2]], [x, d[1][1], d[0][2]], [x, d[1][1], d[1][2]], 0, 0.75);
    const e = new T.BufferGeometry(); e.setAttribute('position', new T.Float32BufferAttribute(P, 3)); e.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); G.add(new T.Mesh(e, m)); return G;
  }
  drawBuses(x, z, cars) {
    const [A, B] = this.busPools; A.begin(); B.begin(); const live = new Set(); for (const c of cars) { if (!c.bus) continue; const d = Math.hypot(c.x - x, c.z - z); (d < 75 ? A : B).add(c.rx, c.ry, c.rz, c.yaw, 1, 1, 1, c.pitch, BUSPAINT[c.paint % BUSPAINT.length]); if (d < 260) { let g = this.busSigns.get(c); if (!g) { g = this.busSign(c.bus.line.r); g.rotation.order = 'YXZ'; this.busSigns.set(c, g); this.scene.add(g); } g.position.set(c.rx, c.ry, c.rz); g.rotation.set(c.pitch, c.yaw, 0); live.add(c); } }
    A.end(); B.end(); for (const [c, g] of this.busSigns) if (!live.has(c)) { this.scene.remove(g); const m = g.children[0]; m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); this.busSigns.delete(c); }
  }
  bakeTree(parts) { // photograph the tree from 8 sides, so distant trees can be flat cards
    const N = 8, R = this.renderer, W = 256, s = new T.Scene(); s.add(new T.AmbientLight(0xffffff, 3.1)); for (const [g, m] of parts) s.add(new T.Mesh(g, m)); const rt = new T.WebGLRenderTarget(W * N, W, { samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, anisotropy: 4 }), cam = new T.OrthographicCamera(-2.6, 2.6, 4.75, -0.05, 0.1, 30), old = R.toneMapping, cc = R.getClearColor(new T.Color()).clone(), ca = R.getClearAlpha(); R.toneMapping = T.NoToneMapping; R.setClearColor(0x66803f, 0); R.setRenderTarget(rt); R.clear(); R.autoClear = false;
    for (let i = 0; i < N; i++) { const a = (i / N) * 6.28318; cam.position.set(Math.sin(a) * 12, 0, Math.cos(a) * 12); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(); rt.viewport.set(i * W, 0, W, W); rt.scissor.set(i * W, 0, W, W); rt.scissorTest = true; R.setRenderTarget(rt); R.render(s, cam); } rt.scissorTest = false; rt.viewport.set(0, 0, W * N, W); R.setRenderTarget(null); R.autoClear = true; R.toneMapping = old; R.setClearColor(cc, ca);
    const g = new T.PlaneGeometry(5.2, 4.8); g.translate(0, 2.35, 0); const m = new T.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.35, roughness: 0.95, envMapIntensity: 0.6 });
    m.onBeforeCompile = (S) => { S.vertexShader = S.vertexShader.replace('#include <uv_vertex>', '').replace('#include <common>', '#include <common>\nvec2 fr;float vw;').replace('#include <beginnormal_vertex>', `vec3 ip=instanceMatrix[3].xyz;vec2 dv=normalize(cameraPosition.xz-ip.xz);fr=vec2(dv.y,-dv.x);float rot=atan(instanceMatrix[2].x,instanceMatrix[2].z);float an=atan(dv.x,dv.y)-rot;vw=mod(floor(an/6.28318*8.+.5),8.);vMapUv=vec2((vw+clamp(uv.x,.01,.99))/8.,uv.y);vec3 objectNormal=normalize(vec3(fr.x*(uv.x-.5)*1.6+dv.x*.55,.35+uv.y*.5,fr.y*(uv.x-.5)*1.6+dv.y*.55));`).replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal=normalMatrix*objectNormal;').replace('#include <begin_vertex>', 'float sc=length(instanceMatrix[1].xyz),sw=length(instanceMatrix[0].xyz);vec3 transformed=vec3(position.x*fr.x*sw,position.y*sc,position.x*fr.y*sw);').replace('#include <project_vertex>', 'vec4 mvPosition=viewMatrix*vec4(transformed+ip,1.);gl_Position=projectionMatrix*mvPosition;').replace('#include <worldpos_vertex>', 'vec4 worldPosition=vec4(transformed+ip+vec3(dv.x,0.,dv.y)*1.5,1.);'); };
    m.customProgramCacheKey = () => 'treecard'; this.cards = new Pool(this.scene, g, m, 24000, { colors: true });
  }
  water() { const g = new T.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), m = new T.MeshStandardMaterial({ color: 0x3d4a40, roughness: 0.12, metalness: 0, envMapIntensity: 0.9 }); this.time = { value: 0 }; m.onBeforeCompile = (s) => { s.uniforms.uT = this.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform float uT;float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}').replace('#include <normal_fragment_maps>', 'float dd=length(vW-cameraPosition);vec2 q=vW.xz;vec2 gr=vec2(vn(q*.9+uT*.5)+.5*vn(q*2.3-uT*.7),vn(q*.9+40.+uT*.4)+.5*vn(q*2.3+17.+uT*.6))-.75;normal=normalize((viewMatrix*vec4(gr.x*.16/(1.+dd*.006),1.,gr.y*.16/(1.+dd*.006),0.)).xyz);'); }; const w = new T.Mesh(g, m); w.position.y = WATER; w.receiveShadow = false; this.scene.add(w); this.waterMesh = w; }
  // ---------- filling the pools ----------
  fillStatic(x, z) {
    const P = this.treePools, C = this.cards; for (const p of [...P, C, this.signPool, this.backPool, this.stopPool]) p.begin(); const col = (this._c ??= new T.Color()); this.parkedNear = []; const R = this.settings.viewDistance, near = this.settings.treeRadius ?? 75; let shapes = [];
    for (const t of this.tiles.values()) { if (!t.trees) continue; if (this.dist(t.kx, t.ky, x, z) > R) continue; for (const q of t.trees) shapes.push(q); }
    for (const q of shapes) { const d = Math.hypot(q[0] - x, -q[1] - z); if (d > R) continue; const r = hash(q[0], q[1]), k = q[3] / 4.53, w = k * (0.85 + 0.35 * r), a = r * 6.28, v = hash(q[1], q[0]); col.setRGB(0.78 + 0.3 * v, 0.85 + 0.25 * r, 0.7 + 0.25 * v); if (d < near && P[0].n < P[0].max) for (const p of P) p.add(q[0], q[2] - 0.05, -q[1], a, w, k, w, 0, p.m.instanceColor ? col : null); else if (d < 700 || r > 0.35) C.add(q[0], q[2] - 0.1, -q[1], a, w * (d < 700 ? 1 : 1.25), k, w, 0, col); }
    for (const t of this.tiles.values()) { if (!t.cars || this.dist(t.kx, t.ky, x, z) > 420) continue; if (!this.settings.noParked) for (const c of t.cars) { const d = Math.hypot(c[0] - x, -c[1] - z); if (d < 420) this.parkedNear.push(c); } for (const s of t.signs) { const yaw = s[4] - Math.PI / 2, dx = Math.cos(s[4]) * 0.035, dy = Math.sin(s[4]) * 0.035; this.signPool.add(s[1] - dx, s[3] + 2.5, -(s[2] - dy), yaw); this.backPool.add(s[1] + dx, s[3] + 2.5, -(s[2] + dy), yaw + Math.PI); } for (const s of t.stops) { const n = this.nearestLane(s[0], -s[1], s[2], 20), yaw = n ? Math.atan2(-n.dx, -n.dz) : 0; this.stopPool.add(s[0], s[2] + 2.55, -s[1] + 0, yaw); const bx = n ? n.dx * 0.07 : 0, bz = n ? n.dz * 0.07 : 0; this.stopPool.add(s[0] + bx, s[2] + 2.55, -s[1] + bz, yaw + Math.PI); } }
    for (const p of [...P, C, this.signPool, this.backPool, this.stopPool]) p.end();
  }
  drawCars(x, z, moving) {
    for (const [a, b] of this.carPools) { a.begin(); b.begin(); } const nr = 55;
    const put = (px, py, pz, yaw, pitch, kind, paint) => { const d = Math.hypot(px - x, pz - z), P = this.carPools[kind]; (d < nr ? P[0] : P[1]).add(px, py, pz, yaw, 1, 1, 1, pitch, PAINT[paint]); };
    for (const c of this.parkedNear || []) { const r = hash(c[0], c[1]), q = hash(c[1] + 3, c[0]); put(c[0], c[2], -c[1], c[3] - Math.PI / 2, c[4] || 0, r < 0.2 ? 0 : r < 0.4 ? 1 : 2, Math.floor(q * PAINT.length)); }
    for (const c of moving) if (!c.bus) put(c.x, c.y, c.z, c.yaw, c.pitch, c.kind, c.paint); for (const [a, b] of this.carPools) { a.end(); b.end(); }
  }
}
export { PAINT };
