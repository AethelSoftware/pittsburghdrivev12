// Runs in the background: unpacks one map tile and builds its houses, poles, wires and signals.
// Map axes here are east, north, up; `out()` turns them into the game's x, y, z (x = east, z = south).
const TS = 200, PAD = 20, QX = (TS + 2 * PAD) / 65535;
const M = { ASPH: 0, CONC: 1, STONE: 16, BRICK: 14, SIDING: 15, STUCCO: 17, SHINGLE: 18, FLAT: 19, TRIM: 22, METAL: 23, BRICK2: 24, WOOD: 25, PARA: 10, RAIL: 13 };
const lin = (h) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return Math.round(255 * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); });
const COL = new Map(); const col = (h) => { let c = COL.get(h); if (!c) COL.set(h, (c = lin(h))); return c; };
class Mesh {
  constructor(extra) { this.p = []; this.n = []; this.m = []; this.c = []; this.i = []; this.x = extra ? [] : null; }
  tri(a, b, c, m, h = 0xffffff, nn) {
    let nx, ny, nz;
    if (nn) [nx, ny, nz] = nn; else {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    }
    const q = col(h), k = this.p.length / 3; for (const v of [a, b, c]) { this.p.push(v[0], v[2], -v[1]); this.n.push(nx * 127, nz * 127, -ny * 127, 0); this.m.push(m); this.c.push(q[0], q[1], q[2], 255); } this.i.push(k, k + 1, k + 2);
  }
  quad(a, b, c, d, m, h = 0xffffff) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-7) return; nx /= l; ny /= l; nz /= l;
    const q = col(h), k = this.p.length / 3; for (const v of [a, b, c, d]) { this.p.push(v[0], v[2], -v[1]); this.n.push(nx * 127, nz * 127, -ny * 127, 0); this.m.push(m); this.c.push(q[0], q[1], q[2], 255); } this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  // box from a base point: along (u), outward (v), sizes and height range; skip = faces to leave out
  box(o, u, v, l, d, z0, z1, m, h, bottom = true) {
    const P = (s, t, z) => [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, z], a = -l / 2, b = l / 2, c = -d / 2, e = d / 2;
    const s = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : -1, Q = (p, q, r, t) => (s > 0 ? this.quad(p, q, r, t, m, h) : this.quad(t, r, q, p, m, h));
    Q(P(a, c, z0), P(b, c, z0), P(b, c, z1), P(a, c, z1)); Q(P(b, e, z0), P(a, e, z0), P(a, e, z1), P(b, e, z1)); Q(P(b, c, z0), P(b, e, z0), P(b, e, z1), P(b, c, z1)); Q(P(a, e, z0), P(a, c, z0), P(a, c, z1), P(a, e, z1));
    Q(P(a, c, z1), P(b, c, z1), P(b, e, z1), P(a, e, z1)); if (bottom) Q(P(a, e, z0), P(b, e, z0), P(b, c, z0), P(a, c, z0));
  }
  cyl(x, y, z0, z1, r0, r1, n, m, h) { for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; this.quad([x + Math.cos(a) * r0, y + Math.sin(a) * r0, z0], [x + Math.cos(b) * r0, y + Math.sin(b) * r0, z0], [x + Math.cos(b) * r1, y + Math.sin(b) * r1, z1], [x + Math.cos(a) * r1, y + Math.sin(a) * r1, z1], m, h); } }
  out(ox, oy) {
    if (!this.i.length) return null; const n = this.p.length / 3, p = new Float32Array(this.p); for (let i = 0; i < n; i++) { p[i * 3] -= ox; p[i * 3 + 2] += oy; }
    const nn = new Int8Array(this.n); for (let i = 0; i < n; i++) nn[i * 4 + 3] = this.m[i];
    return { p, n: nn, c: new Uint8Array(this.c), i: n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), x: this.x && new Float32Array(this.x) };
  }
}
const rng = (s) => { let a = (s * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const BRICKC = [0xffffff, 0xf0dcd0, 0xe6c8bc, 0xffe6d8, 0xd8c0b8, 0xf4e0c4], SIDC = [0xf4f2ec, 0xe9e4d4, 0xd5dbd8, 0xc9d3da, 0xdfd3b8, 0xb9c4b0, 0x9fb0bd, 0xe8dcd0, 0xa89f94, 0xf4f2ec], STUC = [0xf0e8da, 0xe2d8c8, 0xd6d2ca, 0xefe2cc], TRIMC = [0xf2f0ea, 0xf2f0ea, 0xeee8d8, 0x6e7f73, 0x7a3b34, 0x4c5560], DOORC = [0x5a1f1a, 0x20303c, 0x2e3b2a, 0xe6e2d8, 0x3a2417, 0x6b2a22, 0x25405c], ROOFC = [0xffffff, 0xd8d0c8, 0xe8e0dc, 0xc4c8cc, 0xe8d0c0], SHOPC = [0x23402f, 0x7a1f1f, 0x1f2f4a, 0x2a2a2a, 0xc8a24a, 0xe8e2d4, 0x5b2e4a, 0x3d5a6b];
// one flat sheet of repeated windows on a wall: x = [u, v, nu, nv, kind, frameTint, w, h]
function sheet(G, a, b, o, z0, z1, nu, nv, kind, w, h, seed, tint = 0xf2f0ea, off = 0.03) {
  const e = [o[0] * off, o[1] * off], A = [a[0] + e[0], a[1] + e[1]], B = [b[0] + e[0], b[1] + e[1]]; G.quad([...A, z0], [...B, z0], [...B, z1], [...A, z1], kind, tint);
  G.x.push(0, 0, w, h, nu, 0, w, h, nu, nv, w, h, 0, nv, w, h); G.sd ??= []; for (let i = 0; i < 4; i++) G.sd.push(seed);
}
function facade(b, S, W, D, G, r, a, q, o, L, z0, z1, isFront, st) {
  // a->q wall, o outward, z0 street level, z1 lowest wall top
  const H = z1 - z0; if (L < 1.6 || H < 2) return; const u = [(q[0] - a[0]) / L, (q[1] - a[1]) / L], at = (s, t = 0) => [a[0] + u[0] * s + o[0] * t, a[1] + u[1] * s + o[1] * t];
  const ty = b.t, seed = Math.floor(r() * 1000);
  if (ty === 'garage') { if (isFront) { const n = Math.max(1, Math.round(L / 3.2)); sheet(G, at(0.15), at(L - 0.15), o, z0, z0 + Math.min(2.4, H - 0.3), n, 1, 5, Math.min(0.86, 2.6 / (L / n)), 0.94, seed, pick(r, [0xf0eee8, 0xe2ddd0, 0x8a8f94, 0x7a5a44])); } return; }
  if (ty === 'parking') { const n = Math.max(1, Math.round(H / 3)); sheet(G, a, q, o, z0 + 0.6, z0 + 0.6 + n * (H / n) - 0.7, 1, n, 6, 0.985, 0.42, seed, 0x222222); return; }
  if (ty === 'shed') { if (isFront) sheet(G, at(L * 0.1), at(L * 0.9), o, z0, z0 + Math.min(4, H * 0.75), Math.max(1, Math.round(L / 7)), 1, 5, 0.6, 0.95, seed, 0xc8ccd0); else if (r() < 0.5) sheet(G, a, q, o, z0 + H * 0.55, z0 + H * 0.9, Math.max(1, Math.round(L / 4)), 1, 1, 0.7, 0.75, seed, 0x55585a); return; }
  if (ty === 'church') { const n = Math.max(1, Math.round(L / 4)); if (H > 4) sheet(G, a, q, o, z0 + 1.4, z0 + Math.min(H - 0.6, 7.5), n, 1, 3, Math.min(0.42, 1.5 / (L / n)), 0.92, seed, 0xd8d2c4); if (isFront) sheet(G, at(L / 2 - 1.1), at(L / 2 + 1.1), o, z0, z0 + 2.7, 1, 1, 4, 0.95, 0.97, seed, 0x5a2a1c, 0.05); return; }
  let g = z0, first = 0;
  if (ty === 'shop' && isFront) {
    const gh = Math.min(3.9, H * 0.6), c = pick(r, SHOPC), n = Math.max(1, Math.round(L / 3.4)); sheet(G, at(0.35), at(L - 0.35), o, z0 + 0.05, z0 + gh - 0.85, n, 1, 2, 0.93, 0.97, seed, c, 0.04);
    W.box(at(L / 2, 0.09), u, o, L - 0.2, 0.18, z0 + gh - 0.85, z0 + gh - 0.12, M.TRIM, c); D.box(at(L / 2, 0.14), u, o, L, 0.28, z0 + gh - 0.12, z0 + gh, M.TRIM, st.trim);
    D.box(at(0.17, 0.08), u, o, 0.34, 0.16, z0, z0 + gh - 0.85, M.TRIM, c); D.box(at(L - 0.17, 0.08), u, o, 0.34, 0.16, z0, z0 + gh - 0.85, M.TRIM, c);
    if (r() < 0.45) { const k = pick(r, SHOPC), y = z0 + gh - 0.9; D.quad([...at(0.4, 0.1), y], [...at(0.4, 1.3), y - 0.75], [...at(L - 0.4, 1.3), y - 0.75], [...at(L - 0.4, 0.1), y], M.TRIM, k); D.quad([...at(L - 0.4, 0.1), y], [...at(L - 0.4, 1.3), y - 0.75], [...at(0.4, 1.3), y - 0.75], [...at(0.4, 0.1), y], M.TRIM, k); D.quad([...at(0.4, 1.3), y - 1], [...at(L - 0.4, 1.3), y - 1], [...at(L - 0.4, 1.3), y - 0.75], [...at(0.4, 1.3), y - 0.75], M.TRIM, k); }
    g = z0 + gh; first = 1;
  }
  const up = z1 - g; let fh, sp, w, h, kind, tint = st.win;
  if (ty === 'big' || ty === 'flats') { fh = st.fh; sp = st.sp; w = st.ww; h = st.wh; kind = st.kind; if (kind === 1) tint = 0x50555a; } else { fh = 3.0; sp = ty === 'house' ? 2.7 : 2.1; w = 0.95; h = 1.65; kind = 0; }
  const nv = Math.max(first ? 0 : 1, Math.floor((up + (ty === 'big' ? 0.4 : 0.55)) / fh)); if (!nv) return; const cell = Math.min(fh, up / nv), nu = Math.max(1, Math.floor(L / sp)), cw = L / nu;
  if (ty === 'big' || ty === 'flats') { sheet(G, a, q, o, g + (cell - h) * 0.0, g + nv * cell, nu, nv, kind, Math.min(0.94, w / cw), Math.min(0.92, h / cell), seed, tint); if (isFront) sheet(G, at(L / 2 - 1.5), at(L / 2 + 1.5), o, z0, z0 + 2.6, 1, 1, 2, 0.95, 0.97, seed, 0x333638, 0.06); return; }
  const wl = Math.min(w, cw * 0.72), dn = isFront && !first ? (b.t === 'row' ? (st.dl ? 0 : nu - 1) : Math.floor(nu / 2)) : -1, side = !isFront && r() < (b.t === 'row' ? 0.35 : 0.1); if (side && b.t === 'row') return;
  const zb = st.sill;       // window height above the floor
  for (let f = 0; f < nv; f++) {
    const y = g + f * cell + (first ? 0.55 : zb), ht = Math.min(h, g + (f + 1) * cell - y - 0.12); if (ht < 0.7) continue;
    if (f === 0 && dn >= 0) { // ground floor with a front door
      if (dn > 0) sheet(G, at(0), at(dn * cw), o, y, y + ht, dn, 1, 0, wl / cw, 1, seed, tint); if (dn < nu - 1) sheet(G, at((dn + 1) * cw), at(L), o, y, y + ht, nu - 1 - dn, 1, 0, wl / cw, 1, seed + 5, tint);
    } else sheet(G, at(0), at(L), o, y, y + ht, nu, 1, 0, wl / cw, 1, seed + f * 7, tint);
    for (let i = 0; i < nu; i++) { if (f === 0 && i === dn) continue; const s = (i + 0.5) * cw; D.box(at(s, 0.06), u, o, wl + 0.2, 0.12, y - 0.1, y, M.TRIM, st.lint); D.box(at(s, 0.045), u, o, wl + 0.24, 0.09, y + ht, y + ht + (st.brick ? 0.2 : 0.12), M.TRIM, st.lint); if (!st.brick) for (const e of [-1, 1]) D.box(at(s + e * (wl / 2 + 0.05), 0.035), u, o, 0.1, 0.07, y, y + ht, M.TRIM, st.lint, false); }
  }
  if (dn >= 0) {
    const s = (dn + 0.5) * cw, base = z0 + st.step, dc = pick(r, DOORC); sheet(G, at(s - 0.5), at(s + 0.5), o, base, base + 2.1, 1, 1, 4, 0.94, 0.98, seed, dc, 0.035); D.box(at(s, 0.06), u, o, 1.3, 0.12, base + 2.1, base + 2.3, M.TRIM, st.trim); for (const e of [-0.58, 0.58]) D.box(at(s + e, 0.05), u, o, 0.13, 0.1, base, base + 2.1, M.TRIM, st.trim, false);
    const room = b.fr ? b.fr[1] - 1.9 : 0;
    if (b.t === 'house' && room > 2.2) { // porch
      const d = Math.min(2.2, room - 0.6), top = base + 2.65, x0 = 0.2, x1 = L - 0.2, ln = x1 - x0, mid = (x0 + x1) / 2; D.box(at(mid, d / 2), u, o, ln, d, base - 0.14, base, M.TRIM, 0x9a958c); D.box(at(mid, d / 2), u, o, ln - 0.15, d - 0.12, b.b - 0.3, base - 0.14, M.STONE, 0xffffff, false);
      const e = [at(x0 - 0.2, d + 0.25), at(x1 + 0.2, d + 0.25), at(x1 - 0.2, 0), at(x0 + 0.2, 0), at(x0 - 0.2, 0), at(x1 + 0.2, 0)], y = top + 0.2, Y = top + 1.05; W.quad([...e[0], y], [...e[1], y], [...e[2], Y], [...e[3], Y], M.SHINGLE, st.roof); W.tri([...e[4], y], [...e[0], y], [...e[3], Y], M.SHINGLE, st.roof); W.tri([...e[1], y], [...e[5], y], [...e[2], Y], M.SHINGLE, st.roof);
      W.box(at(mid, d - 0.05), u, o, ln + 0.3, 0.2, top - 0.05, y, M.TRIM, st.trim); W.quad([...e[4], y - 0.02], [...e[5], y - 0.02], [...e[1], y - 0.02], [...e[0], y - 0.02], M.TRIM, 0xb8b4aa); const nc = ln > 6 ? 4 : 3; for (let i = 0; i < nc; i++) { const c = x0 + 0.2 + ((ln - 0.4) * i) / (nc - 1); if (st.brick) D.box(at(c, d - 0.24), u, o, 0.42, 0.42, base, base + 0.95, st.wall, st.wc, false); D.box(at(c, d - 0.24), u, o, 0.18, 0.18, base, top, M.TRIM, st.trim, false); }
      for (const [p, t] of [[x0 + 0.3, s - 0.75], [s + 0.75, x1 - 0.3]]) if (t - p > 0.4) { D.box(at((p + t) / 2, d - 0.22), u, o, t - p, 0.06, base + 0.84, base + 0.9, M.TRIM, st.trim); D.box(at((p + t) / 2, d - 0.22), u, o, t - p, 0.05, base + 0.1, base + 0.15, M.TRIM, st.trim); for (let x = p + 0.1; x < t; x += 0.2) D.box(at(x, d - 0.22), u, o, 0.035, 0.035, base + 0.15, base + 0.84, M.TRIM, st.trim, false); }
      for (let i = 0, k = Math.round(st.step / 0.17); i < k; i++) D.box(at(s, d + 0.15 + 0.28 * i), u, o, 1.4, 0.3, b.b - 0.2, base - 0.16 * (i + 1), M.CONC, 0xffffff, false);
    } else for (let i = 0, k = Math.round(st.step / 0.17); i < k; i++) D.box(at(s, 0.35 + 0.27 * i), u, o, 1.35, i ? 0.27 : 0.7, b.b - 0.2, base - 0.17 * i - 0.02, M.CONC, 0xffffff, false);
  }
}
function building(b, W, D, G) {
  const r = rng(b.s + 1), ty = b.t, ct = /Cathedral of Learning/.test(b.n || ''), x = r(), st = { trim: pick(r, TRIMC), win: r() < 0.8 ? 0xf2f0ea : 0x4a4038, roof: pick(r, ROOFC), dl: r() < 0.5, sill: 0.95, step: ty === 'house' ? 0.5 : 0.34 };
  const wall = (m, c, brick) => { st.wall = m; st.wc = c; st.brick = brick; };
  if (ty === 'garage') x < 0.45 ? wall(M.BRICK, pick(r, BRICKC), 1) : wall(M.SIDING, pick(r, SIDC)); else if (ty === 'shed') x < 0.6 ? wall(M.METAL, pick(r, [0xffffff, 0xd8d0c0, 0xb8c4cc])) : wall(M.BRICK2, 0xffffff, 1);
  else if (ty === 'church') x < 0.6 ? wall(M.STONE, 0xffffff) : wall(M.BRICK2, pick(r, BRICKC), 1); else if (ty === 'parking') wall(M.CONC, 0xffffff);
  else if (ty === 'row') x < 0.62 ? wall(x < 0.35 ? M.BRICK : M.BRICK2, pick(r, BRICKC), 1) : x < 0.88 ? wall(M.SIDING, pick(r, SIDC)) : wall(M.STUCCO, pick(r, STUC));
  else if (ty === 'house') x < 0.6 ? wall(x < 0.42 ? M.BRICK : M.BRICK2, pick(r, BRICKC), 1) : wall(M.SIDING, pick(r, SIDC)); else if (ty === 'shop') x < 0.8 ? wall(x < 0.45 ? M.BRICK : M.BRICK2, pick(r, BRICKC), 1) : wall(M.STUCCO, pick(r, STUC));
  else x < 0.45 ? wall(M.BRICK2, pick(r, [0xffffff, 0xf4d8b8, 0xf0e0c8]), 1) : x < 0.7 ? wall(M.STUCCO, pick(r, [0xe8dcc4, 0xd8d0c4, 0xcfcfcb, 0xc4b8a4])) : x < 0.88 ? wall(M.CONC, 0xffffff) : wall(M.BRICK, pick(r, BRICKC), 1);
  const y = r(); Object.assign(st, ty === 'flats' ? { fh: 3.05, sp: 2.6, ww: 1.3, wh: 1.6, kind: 0 } : y < 0.45 ? { fh: 3.8, sp: 3.1, ww: 1.7, wh: 2.0, kind: 1 } : y < 0.75 ? { fh: 3.8, sp: 1.9, ww: 1.65, wh: 1.9, kind: 1 } : { fh: 3.7, sp: 2.6, ww: 1.2, wh: 2.0, kind: 0 });
  if (ct) { wall(M.STUCCO, 0xf2e6cc); Object.assign(st, { fh: 3.9, sp: 2.5, ww: 0.95, wh: 3.1, kind: 3 }); }
  st.lint = st.brick ? pick(r, [0xd8d0c0, 0xcfc8ba, 0xe6e2d8, st.trim]) : st.trim;
  const flatRoof = b.r === 'flat' || b.p;
  if (b.p) {
    b.p.forEach((p, k) => {
      const n = p.r.length / 2; for (let i = 0; i < n; i++) {
        const a = [p.r[i * 2], p.r[i * 2 + 1]], j = (i + 1) % n, q = [p.r[j * 2], p.r[j * 2 + 1]], L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L < 0.05) continue; const o = [(q[1] - a[1]) / L, -(q[0] - a[0]) / L], top = p.z1 + 0.6;
        W.quad([...a, p.z0], [...q, p.z0], [...q, top], [...a, top], st.wall, st.wc); W.quad([...q, p.z1], [...a, p.z1], [...a, top], [...q, top], st.wall, st.wc); const gz = Math.max(p.z0, b.f); if (p.z1 - gz > 2.4) facade(b, 0, W, D, G, r, a, q, o, L, gz + 0.2, p.z1, k === 0 && b.fr && b.fr[0] === i, st);
      }
      for (let i = 0; i < p.t.length; i += 6) W.tri([p.t[i], p.t[i + 1], p.z1], [p.t[i + 2], p.t[i + 3], p.z1], [p.t[i + 4], p.t[i + 5], p.z1], M.FLAT);
    }); return;
  }
  const par = flatRoof && !['garage', 'shed'].includes(ty) ? (ty === 'house' ? 0.2 : 0.45) : 0;
  b.w.forEach((w, i) => {
    const a = [w[0], w[1]], q = [w[2], w[3]], L = Math.hypot(q[0] - a[0], q[1] - a[1]), o = [(q[1] - a[1]) / L, -(q[0] - a[0]) / L], [c, z] = b.wt[i], at = (f) => [a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f], lo = Math.min(...z), front = b.fr && b.fr[0] === i;
    for (let k = 0; k + 1 < c.length; k++) { W.quad([...at(c[k]), b.b - 0.4], [...at(c[k + 1]), b.b - 0.4], [...at(c[k + 1]), z[k + 1] + par], [...at(c[k]), z[k] + par], st.wall, st.wc); if (par) W.quad([...at(c[k + 1]), z[k + 1]], [...at(c[k]), z[k]], [...at(c[k]), z[k] + par], [...at(c[k + 1]), z[k + 1] + par], st.wall, st.wc); }
    if (w[4]) return; const u = [(q[0] - a[0]) / L, (q[1] - a[1]) / L], m = at(0.5);
    if (ty === 'house' || ty === 'row') D.box([m[0] + o[0] * 0.02, m[1] + o[1] * 0.02], u, o, L + 0.02, 0.07, b.b - 0.4, b.f + st.step - 0.12, M.STONE, 0xffffff, false);
    if (par && (ty === 'row' || ty === 'shop') && front) { const t = lo + par; W.box([m[0] + o[0] * 0.16, m[1] + o[1] * 0.16], u, o, L, 0.34, t - 0.5, t - 0.2, M.TRIM, st.trim); W.box([m[0] + o[0] * 0.24, m[1] + o[1] * 0.24], u, o, L, 0.5, t - 0.2, t + 0.05, M.TRIM, st.trim); for (let s = 0.3; s < L; s += 0.6) D.box([a[0] + u[0] * s + o[0] * 0.15, a[1] + u[1] * s + o[1] * 0.15], u, o, 0.12, 0.3, t - 0.75, t - 0.5, M.TRIM, st.trim); } else if (par) D.box(m, u, o, L + 0.1, 0.4, lo + par, lo + par + 0.08, M.TRIM, 0xb8b2a6);
    facade(b, 0, W, D, G, r, a, q, o, L, b.f, lo - (flatRoof ? 0.15 : 0), front, st);
  });
  // roof, with a pale edge board where nothing joins it
  const E = new Map(), R = b.rt, pitched = !flatRoof && !(b.r.startsWith('shed') && ty !== 'house'), rm = pitched ? M.SHINGLE : M.FLAT;
  for (let i = 0; i < R.length; i += 9) {
    const v = [0, 3, 6].map((k) => [R[i + k], R[i + k + 1], R[i + k + 2]]); W.tri(v[0], v[1], v[2], rm, pitched ? st.roof : 0xffffff);
    if (!par) for (let k = 0; k < 3; k++) { const a = v[k], q = v[(k + 1) % 3], f = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2), s = f(q) + '|' + f(a); if (E.has(s)) E.delete(s); else E.set(f(a) + '|' + f(q), [a, q]); }
  }
  for (const [a, q] of E.values()) { const d = 0.2; W.quad([a[0], a[1], a[2] - d], [q[0], q[1], q[2] - d], q, a, M.TRIM, st.trim); W.quad([q[0], q[1], q[2] - d], [a[0], a[1], a[2] - d], [a[0] * 0.94 + b.c[0] * 0.06, a[1] * 0.94 + b.c[1] * 0.06, a[2] - d], [q[0] * 0.94 + b.c[0] * 0.06, q[1] * 0.94 + b.c[1] * 0.06, q[2] - d], M.TRIM, 0xa8a49a); }
  if ((ty === 'house' || ty === 'row') && r() < 0.8) { let i = Math.floor(r() * (R.length / 9)) * 9, x = (R[i] + R[i + 3] + R[i + 6]) / 3, yy = (R[i + 1] + R[i + 4] + R[i + 7]) / 3, z = Math.max(R[i + 2], R[i + 5], R[i + 8]), w = b.w[0], L = Math.hypot(w[2] - w[0], w[3] - w[1]), u = [(w[2] - w[0]) / L, (w[3] - w[1]) / L]; W.box([x, yy], u, [-u[1], u[0]], 0.65, 0.5, z - 2.5, z + 1.0, M.BRICK2, 0xffffff, false); D.box([x, yy], u, [-u[1], u[0]], 0.78, 0.62, z + 1.0, z + 1.1, M.CONC, 0xffffff, false); }
  if (flatRoof && b.a > 250) for (let k = 0; k < Math.min(4, b.a / 400); k++) { const i = Math.floor(r() * (R.length / 9)) * 9; if (R.length) D.box([(R[i] + R[i + 3] + R[i + 6]) / 3, (R[i + 1] + R[i + 4] + R[i + 7]) / 3], [1, 0], [0, 1], 2.2, 1.6, R[i + 2], R[i + 2] + 1.3, M.METAL, 0xd0d4d6, false); }
}
function furniture(J, D, S) {
  const GREY = 0x8f9498, WOODC = 0x6a5746;
  for (const p of J.poles) { D.cyl(p[0], p[1], p[2] - 0.3, p[2] + 9.8, 0.15, 0.11, 7, M.WOOD, WOODC); const u = [-Math.sin(p[3]), Math.cos(p[3])]; D.box([p[0], p[1]], u, [-u[1], u[0]], 2.2, 0.1, p[2] + 9.2, p[2] + 9.32, M.WOOD, WOODC); }
  for (const w of J.wires) {
    const dx = w[3] - w[0], dy = w[4] - w[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L]; for (const [o, h, sag, t] of [[-1, 9.35, 0.7, 0.022], [0.95, 9.35, 0.7, 0.022], [0.1, 7.4, 0.8, 0.045], [0.1, 6.7, 0.9, 0.05]]) for (let k = 0; k < 8; k++) { const q = (f) => [w[0] + dx * f + n[0] * o, w[1] + dy * f + n[1] * o, w[2] + (w[5] - w[2]) * f + h - sag * 4 * f * (1 - f)], a = q(k / 8), b = q((k + 1) / 8), up = (p, e) => [p[0], p[1], p[2] + e]; D.quad(a, b, up(b, t), up(a, t), M.WOOD, 0x1c1a18); D.quad(b, a, up(a, t), up(b, t), M.WOOD, 0x1c1a18); }
  }
  for (const l of J.lamps) { const d = [Math.cos(l[3]), Math.sin(l[3])], v = [-d[1], d[0]]; D.cyl(l[0], l[1], l[2] - 0.2, l[2] + 8.2, 0.1, 0.06, 6, M.RAIL, GREY); D.box([l[0] + d[0] * 1.05, l[1] + d[1] * 1.05], d, v, 2.1, 0.07, l[2] + 8.15, l[2] + 8.22, M.RAIL, GREY); D.box([l[0] + d[0] * 2.2, l[1] + d[1] * 2.2], d, v, 0.7, 0.26, l[2] + 8.1, l[2] + 8.24, M.TRIM, 0x54585c); }
  for (const h of J.heads) { // mast, arm, and lamp housings facing the driver; h[3] = driver's heading
    const f = [Math.cos(h[3]), Math.sin(h[3])], left = [-f[1], f[0]], z = h[2]; D.cyl(h[0], h[1], z - 0.2, z + 6.3, 0.14, 0.1, 8, M.RAIL, GREY); D.box([h[0] + (left[0] * h[4]) / 2, h[1] + (left[1] * h[4]) / 2], left, f, h[4], 0.11, z + 5.95, z + 6.07, M.RAIL, GREY);
    const spots = [[h[4] - 0.3, 5.1]]; if (h[4] > 6) spots.push([h[4] - 3.7, 5.1]); spots.push([0, 2.9]);
    for (const [s, y] of spots) { const c = [h[0] + left[0] * s - f[0] * 0.22, h[1] + left[1] * s - f[1] * 0.22]; D.box(c, left, f, 0.36, 0.22, z + y, z + y + 1.05, M.TRIM, 0x1d1f1c); D.box([c[0] + f[0] * 0.02, c[1] + f[1] * 0.02], left, f, 0.62, 0.03, z + y - 0.13, z + y + 1.18, M.TRIM, 0x16181a);
      for (let k = 0; k < 3; k++) { const y0 = z + y + 0.18 + k * 0.345, p = [c[0] - f[0] * 0.125, c[1] - f[1] * 0.125], rr = 0.135, P = (a) => [p[0] - left[0] * Math.cos(a) * rr, p[1] - left[1] * Math.cos(a) * rr, y0 + Math.sin(a) * rr]; for (let q = 0; q < 8; q++) { const a = (q / 8) * 6.2832, b = ((q + 1) / 8) * 6.2832; S.tri([p[0], p[1], y0], P(a), P(b), k, [0x20ff70, 0xffb010, 0xff2018][k]); for (let e = 0; e < 3; e++) S.x.push(h[5], h[6]); } } }
  }
  for (const s of J.signs) if (s[0] === 'h') { D.cyl(s[1], s[2], s[3] - 0.05, s[3] + 0.6, 0.13, 0.11, 8, M.TRIM, 0xb8201c); D.cyl(s[1], s[2], s[3] + 0.6, s[3] + 0.74, 0.12, 0.03, 8, M.TRIM, 0xb8201c); D.box([s[1], s[2]], [1, 0], [0, 1], 0.4, 0.13, s[3] + 0.38, s[3] + 0.5, M.TRIM, 0xb8201c); } else D.cyl(s[1], s[2], s[3] - 0.1, s[3] + 2.9, 0.03, 0.03, 5, M.RAIL, GREY);
  for (const s of J.stops) D.cyl(s[0], s[1], s[2] - 0.1, s[2] + 2.9, 0.03, 0.03, 5, M.RAIL, GREY);
}
self.onmessage = async (e) => {
  const { url, kx, ky } = e.data;
  try {
    const raw = await (await fetch(url)).arrayBuffer(), h2 = new Uint8Array(raw, 0, 2), buf = h2[0] === 31 && h2[1] === 139 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw, jl = new DataView(buf).getUint32(0, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl))), at = 4 + jl, R = { kx, ky }, ox = kx * TS, oy = ky * TS;
    for (const n in J.m) {
      const [a, b, c, nv, ni] = J.m[n], q = new Uint16Array(buf.slice(at + a, at + a + nv * 8)), nr = new Int8Array(buf.slice(at + b, at + b + nv * 4)), idx = nv > 65535 ? new Uint32Array(buf.slice(at + c, at + c + ni * 4)) : new Uint16Array(buf.slice(at + c, at + c + ni * 2)), p = new Float32Array(nv * 3), m = new Uint8Array(nv);
      for (let i = 0; i < nv; i++) { p[i * 3] = q[i * 4] * QX - PAD; p[i * 3 + 1] = q[i * 4 + 1] * J.qz + J.z; p[i * 3 + 2] = q[i * 4 + 2] * QX - PAD - TS; m[i] = nr[i * 4 + 3]; }
      R[n] = { p, n: nr, m, i: idx };
    }
    // drivable triangles in a 4 m grid, for the wheels
    const T = [], TM = [], N = 60, cells = Array.from({ length: N * N }, () => []);
    for (const n of ['g0', 'st']) { const g = R[n]; if (!g) continue; const { p, i, m } = g; for (let k = 0; k < i.length; k += 3) { const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], ny = uz * vx - ux * vz, l = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx); if (n === 'st' ? (m[i[k]] > 1 || ny < 0.5 * l) : ny < 0.3 * l) continue; const id = TM.length; TM.push(n === 'st' && m[i[k]] === 1 ? 100 : m[i[k]]); T.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]); const f = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + PAD) / 4))), x0 = f(Math.min(p[a], p[b], p[c])), x1 = f(Math.max(p[a], p[b], p[c])), z0 = f(TS + Math.min(p[a + 2], p[b + 2], p[c + 2])), z1 = f(TS + Math.max(p[a + 2], p[b + 2], p[c + 2])); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * N + x].push(id); } }
    const st = new Uint32Array(N * N + 1); let t = 0; cells.forEach((c, i) => { st[i] = t; t += c.length; }); st[N * N] = t; const li = new Uint16Array(t); cells.forEach((c, i) => li.set(c, st[i])); R.surf = { t: new Float32Array(T), m: new Uint8Array(TM), st, li };
    const W = new Mesh(), D = new Mesh(), G = new Mesh(1), S = new Mesh(1); for (const b of J.b) building(b, W, D, G); furniture(J, D, S);
    R.W = W.out(ox, oy); R.D = D.out(ox, oy); R.G = G.out(ox, oy); if (R.G) R.G.s = new Float32Array(G.sd); R.S = S.out(ox, oy);
    R.obs = J.obs; R.cars = J.cars; R.trees = J.tr; R.signs = J.signs.filter((s) => s[0] === 's'); R.stops = J.stops; R.poles = [...J.poles, ...J.lamps, ...J.heads].map((p) => [p[0], p[1], p[2]]);
    R.bw = []; for (const b of J.b) for (const w of b.w) if (!w[4] && !w[5]) R.bw.push([w[0], w[1], w[2], w[3], b.b, b.b + b.h]);
    const tr = []; for (const k of ['g0', 'g1', 'st', 'mk', 'W', 'D', 'G', 'S']) if (R[k]) for (const v of Object.values(R[k])) if (v?.buffer && !tr.includes(v.buffer)) tr.push(v.buffer); for (const v of Object.values(R.surf)) tr.push(v.buffer); self.postMessage(R, tr);
  } catch (err) { self.postMessage({ kx, ky, error: String(err) + (err.stack || '') }); }
};
