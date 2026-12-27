// Bus routes are stored as a list of lanes and turns. This turns them back into one driving line.
const seg2 = (p) => { const n = p.length / 3, s = new Float64Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]); return s; };
export function cutPart(p, f0, f1) { // the stretch of a line between two fractions of its length
  const s = seg2(p), L = s[s.length - 1], a = f0 * L, b = f1 * L, out = [], at = (d) => { let k = 1; while (k < s.length - 1 && s[k] < d) k++; const f = (d - s[k - 1]) / (s[k] - s[k - 1] || 1), i = k * 3 - 3; for (let c = 0; c < 3; c++) out.push(p[i + c] + (p[i + 3 + c] - p[i + c]) * f); };
  if (!(f1 > f0)) return out; at(a); for (let k = 0; k < s.length; k++) if (s[k] > a + 0.01 && s[k] < b - 0.01) out.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); at(b); return out;
}
// path codes: 3*lane = drive the lane, 3*turn+1 = drive the turn, 3*lane+2 = change over to this lane halfway along
export function routeLine(area, path) {
  const o = []; path.forEach((c, i) => { const k = c % 3, id = (c - k) / 3, p = (k === 1 ? area.con : area.lanes)[id].p, q = cutPart(p, k === 2 ? 0.55 : 0, i + 1 < path.length && path[i + 1] % 3 === 2 ? 0.45 : 1); for (let j = 0; j < q.length; j += 3) { const n = o.length; if (!n || Math.hypot(q[j] - o[n - 3], q[j + 2] - o[n - 1]) > 0.05) o.push(q[j], q[j + 1], q[j + 2]); } }); return o;
}
export function expandRoute(area, r) {
  if (r.p) return r; const full = routeLine(area, r.path), s = seg2(full), L = s[s.length - 1]; r.p = r.cut ? cutPart(full, r.cut[0] / L, Math.min(1, r.cut[1] / L)) : full; return r;
}
