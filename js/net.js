// The road network file: lanes, turns, streets and bus routes of the whole city, packed small.
const unzip = async (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
export async function readNet(js, bin) { // both are gzip files, as ArrayBuffers
  const A = JSON.parse(new TextDecoder().decode(await unzip(js))), q = new Int32Array(await unzip(bin)), P = new Float32Array(q.length); for (let i = 0; i < q.length; i++) P[i] = q[i] / 100;
  let o = 0, k = 0; const take = (c, n) => { const key = Object.keys(c), out = new Array(n); for (let i = 0; i < n; i++) { const l = {}; for (const f of key) l[f] = c[f][i]; const m = A.npts[k++] * 3; l.p = P.subarray(o, o + m); o += m; out[i] = l; } return out; };
  A.lanes = take(A.lanes, A.lanes.v.length); A.con = take(A.con, A.con.to.length); return A;
}
