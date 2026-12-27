// Other vehicles. Each one follows a real lane from the map, keeps its distance, obeys the
// lights and stop signs, and takes turns at junctions. They always face the way the lane runs.
export const BUSLEN = 12.36, NB = 9; // NB = number of bus colours
const LEN = [4.75, 5.6, 4.5], GREEN = 22, YEL = 3.2, RED = 1.6;
class Seg { constructor(p) { const n = p.length / 3; this.p = p; this.s = new Float32Array(n); for (let i = 1; i < n; i++) this.s[i] = this.s[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]); this.L = this.s[n - 1] || 0.01; this.cars = []; } }
export class Traffic {
  constructor(world, settings) {
    this.w = world; this.set = settings; world.traffic = this; const A = world.area; this.cars = []; this.t = 0; this.id = 0; this.nb = 0;
    this.lanes = A.lanes.map((l) => Object.assign(new Seg(l.p), { l, v: l.v, lane: true })); this.cons = A.con.map((c, i) => Object.assign(new Seg(c.p), { c, i, v: c.t === 's' ? 11 : c.t === 'l' ? 6.2 : 4.8, hold: null }));
    const has = new Set(A.tiles.map((t) => t.join())), inside = (p, i) => has.has(Math.floor(p[i] / 200) + ',' + Math.floor(-p[i + 2] / 200)); A.lanes.forEach((l) => { l.out = !inside(l.p, l.p.length - 3) || !inside(l.p, 0); }); A.con.forEach((c) => { c.out = A.lanes[c.to].out; });
    this.byJ = new Map(); this.cons.forEach((c) => { if (!this.byJ.has(c.c.j)) this.byJ.set(c.c.j, []); this.byJ.get(c.c.j).push(c); }); this.feed = new Map(); A.lanes.forEach((l) => l.n.forEach((k) => this.feed.set(k, l.id)));
    this.lines = (A.routes || []).filter((r) => r.path?.length > 4).map((r) => this.busLine(r));
    this.spots = A.lanes.filter((l) => !l.b && !l.x && !l.out && l.n.length && this.lanes[l.id].L > 25).map((l) => l.id);
    // where cars and buses can appear, in 200 m squares, so only nearby streets are tried
    this.gs = new Map(); this.gb = new Map(); const put = (g, p, v) => { const m = Math.floor(p.length / 6) * 3, k = Math.floor(p[m] / 200) * 100003 + Math.floor(p[m + 2] / 200); if (!g.has(k)) g.set(k, []); g.get(k).push(v); }; for (const i of this.spots) put(this.gs, this.lanes[i].p, i); this.lines.forEach((l) => l.ok.forEach((pi) => put(this.gb, l.it[pi].seg.p, [l, pi])));
  }
  // a bus route as a list of lanes and turns, with each stop placed on its lane
  busLine(r) {
    const it = [], c0 = r.cut?.[0] || 0, c1 = r.cut?.[1] ?? 1e9; let tot = 0; r.path.forEach((c, i) => { const k = c % 3, seg = (k === 1 ? this.cons : this.lanes)[(c - k) / 3], a = (k === 2 ? 0.55 : 0) * seg.L, b = (r.path[i + 1] % 3 === 2 ? 0.45 : 1) * seg.L; it.push({ seg, hop: k === 2, a, s0: tot, s1: tot + Math.max(0, b - a) }); tot += Math.max(0, b - a); });
    const stops = r.stops.map(([name, s]) => { const f = s + c0; let i = it.findIndex((q) => f <= q.s1); if (i < 0) i = it.length - 1; const q = it[i]; return { name, i, s: q.a + f - q.s0 }; });
    return { r, it, stops, ok: it.map((q, i) => (q.seg.lane && !q.seg.l.out && q.s0 >= c0 && q.s1 <= c1 && q.seg.L > 34 && !q.hop && !it[i + 1]?.hop ? i : -1)).filter((i) => i >= 0) };
  }
  busNext(c, i) { const q = c.bus.line.it[i]; return !q || q.hop ? null : q.seg.lane && q.seg.l.out ? null : q.seg; }
  setBusNext(c) { c.next = this.busNext(c, c.pi + 1); c.next2 = c.next && this.busNext(c, c.pi + 2); }
  nearby(g, x, z) { const k = Math.floor(x / 200) * 100003 + Math.floor(z / 200); let c = g.near; if (!c || c.k !== k) { c = g.near = { k, l: [] }; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const q = g.get(k + i * 100003 + j); if (q) c.l.push(...q); } } return c.l; }
  spawnBus(bus, first) {
    const near = this.nearby(this.gb, bus.x, bus.z); if (!near.length) return false; for (let k = 0; k < 10; k++) {
      const [line, pi] = near[Math.floor(Math.random() * near.length)]; if (this.cars.some((c) => c.bus && c.bus.line === line && Math.random() < 0.8)) continue; const seg = line.it[pi].seg, s = 16 + Math.random() * (seg.L - 30), q = this.at(seg, s), dx = q[0] - bus.x, dz = q[2] - bus.z, d = Math.hypot(dx, dz), ahead = -dx * Math.sin(bus.yaw) - dz * Math.cos(bus.yaw);
      if (d > 400 || d < (first ? 45 : ahead > 0 ? 230 : 90) || seg.cars.some((c) => Math.abs(c.s - s) < 17)) continue;
      const c = { id: ++this.id, seg, prev: null, s, v: seg.v * 0.5, a: 0, kind: 3, paint: Math.floor(Math.random() * NB), len: BUSLEN, still: 0, f: 0.86, stopped: false, x: q[0], y: q[1], z: q[2], yaw: 0, pitch: 0, bus: { line }, pi, off: 0 }; c.bus.k = line.stops.findIndex((t) => t.i > pi || (t.i === pi && t.s > s + 25)); if (c.bus.k < 0) c.bus.k = line.stops.length;
      this.setBusNext(c); seg.cars.push(c); this.cars.push(c); this.pose(c); return true;
    } return false;
  }
  // stops and lane changes: returns how far ahead the bus must halt
  driveBus(c, dt) {
    const b = c.bus, it = b.line.it; let halt = 1e9; const st = b.line.stops[b.k]; b.dwell = Math.max(0, (b.dwell || 0) - dt);
    if (b.dwell > 0) return c.len / 2; // doors open
    if (st) { let d = -1; if (st.i === c.pi) d = st.s - c.s; else if (st.i > c.pi && st.i < c.pi + 4) { d = c.seg.L - c.s; for (let i = c.pi + 1; i < st.i; i++) d += it[i].seg.L; d += st.s; } else if (st.i < c.pi) b.k++; const nose = d - c.len / 2 + 0.6; if (st.i === c.pi && nose < -7) b.k++; else if (d >= 0 && nose < 1.2 && c.v < 0.4) { b.dwell = 6 + Math.random() * 7; b.k++; b.count = (b.count || 0) + 1; return c.len / 2; } else if (d >= 0 && nose < 60) halt = Math.max(0, nose) + c.len / 2 - 0.4; }
    const h = it[c.pi + 1]; if (h?.hop) { const B = h.seg, t = (c.s / c.seg.L) * B.L; if (c.s > c.seg.L * 0.3 && !(st && st.i === c.pi) && !B.cars.some((o) => o !== c && Math.abs(o.s - t) < (o.len + c.len) / 2 + 2 + (o.s < t ? o.v * 0.8 : 1))) { const p = this.at(c.seg, c.s), q = this.at(B, t); c.lat = [p[0] - q[0], p[2] - q[2]]; const l = c.seg.cars, i = l.indexOf(c); if (i >= 0) l.splice(i, 1); c.prev = null; c.prev2 = null; c.seg = B; c.s = t; c.pi++; B.cars.push(c); this.setBusNext(c); } else halt = Math.min(halt, c.seg.L - c.s - 0.5); }
    return halt;
  }
  // 0 green, 1 yellow, 2 red
  light(g, ph) { const C = 2 * (GREEN + YEL + RED), t = (((this.t + g * 7.7 - ph * (C / 2)) % C) + C) % C; return t < GREEN ? 0 : t < GREEN + YEL ? 1 : 2; }
  at(seg, s) { const S = seg.s, p = seg.p; let a = 0, b = S.length - 1; if (b < 1) return [p[0], p[1], p[2], 0, -1]; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; } const f = (s - S[a]) / (S[b] - S[a] || 1), i = a * 3, j = b * 3, L = Math.hypot(p[j] - p[i], p[j + 2] - p[i + 2]) || 1; return [p[i] + (p[j] - p[i]) * f, p[i + 1] + (p[j + 1] - p[i + 1]) * Math.min(1, Math.max(0, f)), p[i + 2] + (p[j + 2] - p[i + 2]) * f, (p[j] - p[i]) / L, (p[j + 2] - p[i + 2]) / L]; }
  along(c, s) { if (s < 0 && c.prev) { const q = c.prev.L + s; return q < 0 && c.prev2 ? this.at(c.prev2, Math.max(0, c.prev2.L + q)) : this.at(c.prev, Math.max(q, 0)); } if (s > c.seg.L && c.next) return s - c.seg.L > c.next.L && c.next2 ? this.at(c.next2, s - c.seg.L - c.next.L) : this.at(c.next, s - c.seg.L); return this.at(c.seg, s); }
  choose(seg) { if (seg.lane) { const n = seg.l.n.filter((k) => { const c = this.w.area.con[k], t = this.lanes[c.to].l; return !c.x && !t.b && !t.x && !c.out; }); if (!n.length) return null; const r = Math.random() * n.reduce((a, k) => a + (this.cons[k].c.t === 's' ? 3 : 1), 0); let q = 0; for (const k of n) { q += this.cons[k].c.t === 's' ? 3 : 1; if (r <= q) return this.cons[k]; } return this.cons[n[0]]; } return this.lanes[seg.c.to]; }
  // do two paths through a junction cross or join?
  clash(a, b) { if (a === b || a.c.fr === b.c.fr) return false; const m = (a.cl ??= new Map()); let v = m.get(b.i); if (v !== undefined) return v; v = a.c.to === b.c.to; if (!v) for (let i = 0; i < a.p.length && !v; i += 3) for (let j = 0; j < b.p.length; j += 3) if (Math.hypot(a.p[i] - b.p[j], a.p[i + 2] - b.p[j + 2]) < 2.3 && Math.abs(a.p[i + 1] - b.p[j + 1]) < 3) { v = true; break; } m.set(b.i, v); return v; }
  spawn(bus, first) {
    const near = this.nearby(this.gs, bus.x, bus.z); if (!near.length) return false;
    for (let k = 0; k < 14; k++) {
      const seg = this.lanes[near[Math.floor(Math.random() * near.length)]]; const n = seg.p.length / 3, m = Math.floor(n / 2) * 3, d0 = Math.hypot(seg.p[m] - bus.x, seg.p[m + 2] - bus.z); if (d0 > 430 || seg.l.r < 3 && Math.random() < 0.55) { continue; }
      const s = 6 + Math.random() * (seg.L - 18), q = this.at(seg, s), dx = q[0] - bus.x, dz = q[2] - bus.z, d = Math.hypot(dx, dz), ahead = -dx * Math.sin(bus.yaw) - dz * Math.cos(bus.yaw); if (d > 380 || d < (first ? 22 : ahead > 0 ? 210 : 70)) continue; if (seg.cars.some((c) => Math.abs(c.s - s) < 13)) continue;
      const r = Math.random(), kind = r < 0.2 ? 0 : r < 0.4 ? 1 : 2, c = { id: ++this.id, seg, prev: null, s, v: seg.v * 0.6, a: 0, kind, paint: Math.floor(Math.random() * 14), len: LEN[kind], still: 0, f: 0.88 + Math.random() * 0.24, stopped: false, x: q[0], y: q[1], z: q[2], yaw: 0, pitch: 0 }; c.next = this.choose(seg); c.next2 = c.next && this.choose(c.next); seg.cars.push(c); this.cars.push(c); this.pose(c); return true;
    } return false;
  }
  remove(c) { const l = c.seg.cars, i = l.indexOf(c); if (i >= 0) l.splice(i, 1); for (const k of [c.res, c.seg, c.prev]) if (k?.hold === c) k.hold = null; c.dead = true; }
  clear() { for (const c of this.cars) this.remove(c); this.cars = []; this.first = true; }
  pose(c) { if (c.bus) return this.poseBus(c); const b = c.len * 0.3, f = this.along(c, c.s + b), r = this.along(c, c.s - b), dx = f[0] - r[0], dz = f[2] - r[2], L = Math.hypot(dx, dz) || 1; if (L > 0.3) { c.yaw = Math.atan2(-dx, -dz); c.pitch = Math.atan2(f[1] - r[1], L); } c.x = (f[0] + r[0]) / 2; c.y = (f[1] + r[1]) / 2; c.z = (f[2] + r[2]) / 2; }
  poseBus(c) { // the origin of the bus model is its rear axle
    const f = this.along(c, c.s + 3.82), r = this.along(c, c.s - 3.27); if (c.lat) { f[0] += c.lat[0]; f[2] += c.lat[1]; r[0] += c.lat[0]; r[2] += c.lat[1]; } const dx = f[0] - r[0], dz = f[2] - r[2], L = Math.hypot(dx, dz) || 1; if (L > 1) { c.yaw = Math.atan2(-dx, -dz); c.pitch = Math.atan2(f[1] - r[1], L); } c.rx = r[0]; c.ry = r[1]; c.rz = r[2]; c.x = r[0] - Math.sin(c.yaw) * 3.27; c.z = r[2] - Math.cos(c.yaw) * 3.27; c.y = (f[1] + r[1]) / 2;
  }
  *obstacles(x, z, r) { for (const c of this.cars) if (Math.hypot(c.x - x, c.z - z) < r + (c.bus ? 7 : 3)) { const q = Math.cos(c.yaw), s = Math.sin(c.yaw); yield { cx: c.x, cz: c.z, hx: c.bus ? 1.28 : 0.9, hz: c.len / 2, ux: q, uz: -s, vx: s, vz: q, y0: c.y, y1: c.y + (c.bus ? 3 : 1.6), kind: 'car', car: c }; } }
  update(dt, bus) {
    this.t += dt; const want = Math.round(this.set.maxCars), wb = Math.round(this.set.maxBuses ?? 8), st = this.w.mats?.lampState; if (st) { const N = st.length / 2; for (let g = 0; g < N; g++) { st[g] = this.light(g, 0); st[g + N] = this.light(g, 1); } this.w.mats.lampTex.needsUpdate = true; }
    this.nb = 0; for (const c of this.cars) if (c.bus) this.nb++; for (let i = 0, n = this.first ? wb * 6 : 1; i < n && this.nb < wb; i++) if (this.spawnBus(bus, this.first)) this.nb++; for (let i = 0, n = this.first ? want * 3 : 2; i < n && this.cars.length - this.nb < want; i++) this.spawn(bus, this.first); this.first = false; const steps = dt > 0.05 ? 2 : 1; for (let i = 0; i < steps; i++) this.step(dt / steps, bus);
  }
  step(dt, bus) {
    const sy = Math.sin(bus.yaw), cy = Math.cos(bus.yaw), T = this.set.followTime || 1.5, spd = this.set.trafficSpeed || 1; for (const c of this.cars) {
      const nose = c.len / 2; let gap = 1e9, dv = 0, stopAt = 1e9; if (c.bus) { const h = this.driveBus(c, dt); if (h < 1e8) stopAt = h - nose; if (c.lat) { const k = Math.exp(-dt * 0.9); c.lat[0] *= k; c.lat[1] *= k; if (Math.hypot(...c.lat) < 0.02) c.lat = null; } }
      const seg = c.seg, left = seg.L - c.s, v0 = Math.min(seg.v * c.f * spd, 25);
      const lead = (sg, off) => { for (const o of sg.cars) { if (o === c) continue; const d = off + o.s - c.s; if (d <= 0.01) continue; const g = d - nose - o.len / 2; if (g < gap) { gap = g; dv = c.v - o.v; } } };
      lead(seg, 0); if (c.next && left < 70) { lead(c.next, seg.L); if (c.next2 && left + c.next.L < 70) lead(c.next2, seg.L + c.next.L); }
      if (!seg.lane) for (const q of this.byJ.get(seg.c.j)) if (q !== seg && q.c.to === seg.c.to) for (const o of q.cars) { const d = (seg.L - c.s) - (q.L - o.s); if (d > 0.5 || (d > -0.5 && o.id < c.id)) { const g = d - nose - o.len / 2; if (g < gap) { gap = Math.max(g, 0.1); dv = c.v - o.v; } } }
      let v1 = v0; if (c.next && !c.next.lane) { const b = 2.2, d = Math.max(0, left - 1); v1 = Math.min(v0, Math.sqrt(c.next.v * c.next.v + 2 * b * d)); }
      // the bus: is it anywhere on the path ahead?
      const bd = Math.hypot(bus.x - c.x, bus.z - c.z); if (bd < 45 && Math.abs(bus.bodyY - c.y) < 4) { const look = Math.min(34, 8 + c.v * 2.4); for (let d = nose; d < look; d += 1.2) { const q = this.along(c, c.s + d), dx = q[0] - bus.x, dz = q[2] - bus.z, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy; if (Math.abs(lx) < 1.3 + 1.05 && lz > -9.45 - 0.7 && lz < 2.91 + 0.7) { const g = d - nose - 0.8; if (g < gap) { gap = Math.max(0.05, g); dv = c.v - Math.max(0, bus.v * (-sy * q[3] - cy * q[4])); } break; } } }
      // junction ahead: lights, signs, and nobody else crossing
      if (seg.lane && c.next && c.res !== c.next && left - nose < 42) {
        const l = seg.l, n = c.next, brake = (c.v * c.v) / 4.4 + 1; let go = true; if (l.g >= 0 && l.c === 'g') { const q = this.light(l.g, l.ph); if (q === 2 || (q === 1 && left - nose > brake)) go = false; }
        if (l.c === 's' && !c.stopped) { if (c.v < 0.35 && left - nose < 3.5) c.wait = (c.wait || 0) + dt; if ((c.wait || 0) > 0.8) c.stopped = true; else go = false; }
        if (go && seg.cars.some((o) => o !== c && o.s > c.s)) go = false; // the car in front goes first
        if (go && left - nose < Math.max(brake + 5, 12)) {
          const riv = this.byJ.get(n.c.j), minor = l.c === 's' || l.c === 'y' || n.c.t === 'l'; for (const q of riv) { if (!this.clash(n, q)) continue; if (q.hold && q.hold !== c && !(q.hold.clr === q && q.hold.still > 18 && c.still > 22)) { go = false; break; } /* someone whose tail is stuck in the junction does not block it for ever */ { const w = this.lanes[this.feed.get(q.i)], o = w && w.cars.length && w.cars.reduce((a, b) => (b.s > a.s ? b : a)); if (o && o.next === q && o.still > 9 && o.still < 45 && o.still > c.still + 4 && !o.full && w.L - o.s < 12 && !(w.l.c === 'g' && this.light(w.l.g, w.l.ph) !== 0) && !(l.c === 'g' && minor === false && w.l.c !== 'g')) { go = false; break; } } /* take turns with someone who has waited long */ if (minor && (c.still || 0) < 12) { const f = this.lanes[this.feed.get(q.i)], fl = f?.l; if (!fl || (fl.c === 's') || (fl.c === 'y' && l.c === 'y' && fl.r <= l.r)) continue; if (fl.c === 'g' && this.light(fl.g, fl.ph) !== 0) continue; if (l.c === 'g' && n.c.t === 'l' && q.c.t === 'l') continue; for (const o of f.cars) if (o.next === q && !o.dead && f.L - o.s < 6 + o.v * 4.2 && (o.v > 1 || o.id < c.id)) { go = false; break; } if (!go) break; } }
          if (go) { const out = this.lanes[n.c.to], tail = out.cars.reduce((m, o) => (o.v < 2 ? Math.min(m, o.s - o.len / 2) : m), 1e9); c.full = tail < c.len + 1.5; if (c.full) go = false; }
          if (go) for (const q of riv) if (this.clash(n, q) || q === n) { const j = this.busIn(q, bus); if (j) { go = false; break; } }
          if (go) { c.res = n; n.hold = c; }
        }
        if (!go || c.res !== n) stopAt = Math.min(stopAt, left - nose - 0.8);
      }
      if (stopAt < gap && stopAt < 45) { gap = Math.max(stopAt + 1.6, 0.05); dv = c.v; } const s0 = 1.9, ss = s0 + Math.max(0, c.v * T + (c.v * dv) / (2 * Math.sqrt(1.6 * 2.4))); let a = (c.bus ? 1.15 : 1.6) * (1 - (c.v / Math.max(v1, 0.5)) ** 4 - (gap < 1e8 ? (ss / Math.max(gap, 0.15)) ** 2 : 0)); a = Math.max(-7.5, Math.min(1.7, a)); c.a += Math.max(-14 * dt, Math.min(5 * dt, a - c.a)); if (a < -3) c.a = a; c.v = Math.max(0, c.v + c.a * dt); if (gap < 0.4) c.v = 0; c.s += c.v * dt; c.still = c.v < 0.25 ? c.still + dt : 0;
      if (c.s >= seg.L) { if (!c.next) { this.remove(c); continue; } c.s -= seg.L; const i = seg.cars.indexOf(c); if (i >= 0) seg.cars.splice(i, 1); if (!seg.lane && seg.hold === c) c.clr = seg; c.prev2 = c.prev; c.prev = seg; c.seg = c.next; if (c.bus) { c.pi++; this.setBusNext(c); } else { c.next = c.next2; c.next2 = c.next && this.choose(c.next); } c.seg.cars.push(c); c.stopped = false; c.wait = 0; if (c.seg.lane) c.res = null; }
      if (c.clr && c.s > Math.min(c.len / 2 + 0.3, c.seg.L * 0.5)) { if (c.clr.hold === c) c.clr.hold = null; c.clr = null; } this.pose(c); if (bd > 460 || (c.still > 70 && bd > 90)) this.remove(c);
    } if (this.cars.some((c) => c.dead)) this.cars = this.cars.filter((c) => !c.dead);
    for (const q of this.cons) if (q.hold?.dead) q.hold = null;
  }
  busIn(q, bus) { if (Math.hypot(q.p[0] - bus.x, q.p[2] - bus.z) > 60 || Math.abs(q.p[1] - bus.bodyY) > 4) return false; const sy = Math.sin(bus.yaw), cy = Math.cos(bus.yaw), f = Math.max(0.5, bus.v * 2); for (let i = 0; i < q.p.length; i += 3) { const dx = q.p[i] - bus.x, dz = q.p[i + 2] - bus.z, lx = dx * cy - dz * sy, lz = dx * sy + dz * cy; if (Math.abs(lx) < 2.4 && lz > -9.45 - f && lz < 3.2) return true; } return false; }
}
