// Rubik's Cube solver: Kociemba two-phase search, budgeted by deterministic
// node count (never the clock), always keeping a valid best-so-far solution.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Cubie moves for U R F D L B (corners URF UFL ULB UBR DFR DLF DBL DRB,
// edges UR UF UL UB DR DF DL DB FR FL BL BR).
const CP = [[3,0,1,2,4,5,6,7],[4,1,2,0,7,5,6,3],[1,5,2,3,0,4,6,7],
  [0,1,2,3,5,6,7,4],[0,2,6,3,4,1,5,7],[0,1,3,7,4,5,2,6]];
const CO = [[0,0,0,0,0,0,0,0],[2,0,0,1,1,0,0,2],[1,2,0,0,2,1,0,0],
  [0,0,0,0,0,0,0,0],[0,1,2,0,0,2,1,0],[0,0,1,2,0,0,2,1]];
const EP = [[3,0,1,2,4,5,6,7,8,9,10,11],[8,1,2,3,11,5,6,7,4,9,10,0],
  [0,9,2,3,4,8,6,7,1,5,10,11],[0,1,2,3,5,6,7,4,8,9,10,11],
  [0,1,10,3,4,5,9,7,8,2,6,11],[0,1,2,11,4,5,6,10,8,9,3,7]];
const EO = [[0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0,0,0,0,0],
  [0,1,0,0,0,1,0,0,1,1,0,0],[0,0,0,0,0,0,0,0,0,0,0,0],
  [0,0,0,0,0,0,0,0,0,0,0,0],[0,0,0,1,0,0,0,1,0,0,1,1]];
// The 18 moves: face = m/3 (U R F D L B), power = m%3 (quarter, half, prime).
const MCP = [], MCO = [], MEP = [], MEO = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) {
  let cp = [0,1,2,3,4,5,6,7], co = [0,0,0,0,0,0,0,0];
  let ep = [0,1,2,3,4,5,6,7,8,9,10,11], eo = new Array(12).fill(0);
  for (let k = 0; k <= p; k++) {
    cp = CP[f].map((s) => cp[s]);
    co = CO[f].map((d, i) => (co[CP[f][i]] + d) % 3);
    ep = EP[f].map((s) => ep[s]);
    eo = EO[f].map((d, i) => eo[EP[f][i]] ^ d);
  }
  MCP.push(cp); MCO.push(co); MEP.push(ep); MEO.push(eo);
}
const P2 = [0,1,2,9,10,11,4,7,13,16]; // phase-2 moves U U2 U' D D2 D' R2 F2 L2 B2

// Facelet positions and colours (faces U=0 R=1 F=2 D=3 L=4 B=5).
const CF = [[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const CC = [[0,1,2],[0,2,4],[0,4,5],[0,5,1],[3,2,1],[3,4,2],[3,5,4],[3,1,5]];
const EF = [[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
const EC = [[0,1],[0,2],[0,4],[0,5],[3,1],[3,2],[3,4],[3,5],[2,1],[2,4],[5,4],[5,1]];
function parse(s) {
  const a = [...s.trim()].map((c) => 'URFDLB'.indexOf(c));
  const cp = [], co = [], ep = [], eo = [];
  for (let i = 0; i < 8; i++) {
    const cols = CF[i].map((x) => a[x]);
    const j = CC.findIndex((c) => c.every((x) => cols.includes(x)));
    cp.push(j); co.push(cols.indexOf(CC[j][0]));
  }
  for (let i = 0; i < 12; i++) {
    const cols = EF[i].map((x) => a[x]);
    const j = EC.findIndex((c) => c.every((x) => cols.includes(x)));
    ep.push(j); eo.push(cols[0] === EC[j][0] ? 0 : 1);
  }
  return { cp, co, ep, eo };
}
function apply(c, m) {
  return {
    cp: MCP[m].map((s) => c.cp[s]),
    co: MCO[m].map((d, i) => (c.co[MCP[m][i]] + d) % 3),
    ep: MEP[m].map((s) => c.ep[s]),
    eo: MEO[m].map((d, i) => c.eo[MEP[m][i]] ^ d),
  };
}

// Coordinates.
const twistOf = (co) => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; };
const flipOf = (eo) => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; };
const BIN = [[1,0,0,0,0],[1,1,0,0,0],[1,2,1,0,0],[1,3,3,1,0],[1,4,6,4,1],[1,5,10,10,5],
  [1,6,15,20,15],[1,7,21,35,35],[1,8,28,56,70],[1,9,36,84,126],[1,10,45,120,210],[1,11,55,165,330],[1,12,66,220,495]];
function sliceOf(ep) {
  let r = 0, k = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) r += BIN[i][++k];
  return r; // solved slice edges at 8..11 give 494
}
function permRank(a) {
  let r = 0;
  for (let i = 0; i < a.length; i++) {
    let c = 0;
    for (let j = i + 1; j < a.length; j++) if (a[j] < a[i]) c++;
    r = r * (a.length - i) + c;
  }
  return r;
}
function permOf(r, n) {
  const a = [], rest = [...Array(n).keys()];
  const fact = [1,1,2,6,24,120,720,5040,40320];
  for (let i = n - 1; i >= 0; i--) {
    const q = Math.floor(r / fact[i]); r -= q * fact[i];
    a.push(rest.splice(q, 1)[0]);
  }
  return a;
}
// Move tables, built once at startup (deterministic work, no stored tables).
function moveTable(n, decode, encode, moves) {
  const t = new Int32Array(n * moves.length);
  for (let x = 0; x < n; x++) {
    const c = decode(x);
    for (let k = 0; k < moves.length; k++) t[x * moves.length + k] = encode(apply(c, moves[k]));
  }
  return t;
}
const ALL = [...Array(18).keys()];
const idCube = () => ({ cp: [0,1,2,3,4,5,6,7], co: [0,0,0,0,0,0,0,0],
  ep: [0,1,2,3,4,5,6,7,8,9,10,11], eo: new Array(12).fill(0) });
const twistMove = moveTable(2187, (x) => {
  const c = idCube(); let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = x % 3; s += c.co[i]; x = Math.floor(x / 3); }
  c.co[7] = (3 - (s % 3)) % 3; return c;
}, (c) => twistOf(c.co), ALL);
const flipMove = moveTable(2048, (x) => {
  const c = idCube(); let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = x & 1; s += c.eo[i]; x >>= 1; }
  c.eo[11] = s & 1; return c;
}, (c) => flipOf(c.eo), ALL);
const sliceMove = moveTable(495, (x) => {
  const c = idCube(); const pos = [];
  for (let k = 4, i = 11; k >= 1; k--) {
    while (BIN[i][k] > x) i--;
    pos.push(i); x -= BIN[i][k]; i--;
  }
  c.ep = new Array(12).fill(0);
  let u = 0, s = 8;
  for (let i = 0; i < 12; i++) c.ep[i] = pos.includes(i) ? s++ : u++;
  return c;
}, (c) => sliceOf(c.ep), ALL);
const cpMove = moveTable(40320, (x) => { const c = idCube(); c.cp = permOf(x, 8); return c; },
  (c) => permRank(c.cp), P2);
const udMove = moveTable(40320, (x) => { const c = idCube(); c.ep = [...permOf(x, 8), 8, 9, 10, 11]; return c; },
  (c) => permRank(c.ep.slice(0, 8)), P2);
const spMove = moveTable(24, (x) => { const c = idCube(); c.ep = [0,1,2,3,4,5,6,7, ...permOf(x, 4).map((v) => v + 8)]; return c; },
  (c) => permRank(c.ep.slice(8).map((v) => v - 8)), P2);
// Pruning tables by BFS from the goal coordinate pair.
function prune(n1, t1, n2, t2, nm, s1, s2) {
  const d = new Uint8Array(n1 * n2).fill(255);
  const q = new Int32Array(n1 * n2);
  let head = 0, tail = 0;
  d[s1 * n2 + s2] = 0; q[tail++] = s1 * n2 + s2;
  while (head < tail) {
    const cur = q[head++], a = Math.floor(cur / n2), b = cur % n2, nd = d[cur] + 1;
    for (let k = 0; k < nm; k++) {
      const idx = t1[a * nm + k] * n2 + t2[b * nm + k];
      if (d[idx] === 255) { d[idx] = nd; q[tail++] = idx; }
    }
  }
  return d;
}
const tsPrun = prune(2187, twistMove, 495, sliceMove, 18, 0, 494);
const fsPrun = prune(2048, flipMove, 495, sliceMove, 18, 0, 494);
const csPrun = prune(40320, cpMove, 24, spMove, 10, 0, 0);
const esPrun = prune(40320, udMove, 24, spMove, 10, 0, 0);

// Search. A fixed node budget per cube bounds the work deterministically;
// the first complete solution is always found before the budget can bite,
// and every later improvement replaces it, so a valid answer always exists.
const BUDGET = 20000000; // nodes per cube, split across the six views
function solveView(cube, budget, initBest) {
  let best = initBest, bestMoves = null, nodes = 0, aborted = false;
  // The budget only bites once a valid solution exists somewhere, so the
  // first view always completes a solution however hard the cube is.
  const have = () => bestMoves !== null || initBest < 31;
  const path1 = [], path2 = [];
  function dfs2(cp, ud, sp, d, limit, prevFace) {
    if (aborted) return false;
    if (++nodes > budget && have()) { aborted = true; return false; }
    const h = Math.max(csPrun[cp * 24 + sp], esPrun[ud * 24 + sp]);
    if (h > limit - d) return false;
    if (d === limit) return h === 0;
    for (let k = 0; k < 10; k++) {
      const m = P2[k], f = Math.floor(m / 3);
      if (f === prevFace) continue;
      if (d > 0 && f % 3 === prevFace % 3 && f < prevFace) continue;
      path2[d] = m;
      if (dfs2(cpMove[cp * 10 + k], udMove[ud * 10 + k], spMove[sp * 10 + k], d + 1, limit, f)) return true;
      if (aborted) return false;
    }
    return false;
  }
  function evaluate(d1) {
    let c = cube;
    for (let i = 0; i < d1; i++) c = apply(c, path1[i]);
    const cp = permRank(c.cp), ud = permRank(c.ep.slice(0, 8));
    const sp = permRank(c.ep.slice(8).map((v) => v - 8));
    const h2 = Math.max(csPrun[cp * 24 + sp], esPrun[ud * 24 + sp]);
    for (let d2 = h2; d1 + d2 < best; d2++) {
      if (dfs2(cp, ud, sp, 0, d2, d1 ? Math.floor(path1[d1 - 1] / 3) : -1)) {
        best = d1 + d2;
        bestMoves = [...path1.slice(0, d1), ...path2.slice(0, d2)];
        return;
      }
      if (aborted) return;
    }
  }
  function dfs1(tw, fl, sl, d, limit, prevFace) {
    if (aborted || best <= 14) return;
    if (++nodes > budget && have()) { aborted = true; return; }
    const h = Math.max(tsPrun[tw * 495 + sl], fsPrun[fl * 495 + sl]);
    if (h > limit - d) return;
    if (d === limit) { if (h === 0) evaluate(d); return; }
    if (h === 0) return; // shorter phase 1 was enumerated at a smaller limit
    for (let m = 0; m < 18; m++) {
      const f = Math.floor(m / 3);
      if (f === prevFace) continue;
      if (prevFace >= 0 && f % 3 === prevFace % 3 && f < prevFace) continue;
      path1[d] = m;
      dfs1(twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m], d + 1, limit, f);
      if (aborted || best <= 14) return;
    }
  }
  const tw = twistOf(cube.co), fl = flipOf(cube.eo), sl = sliceOf(cube.ep);
  const lb = Math.max(tsPrun[tw * 495 + sl], fsPrun[fl * 495 + sl]);
  for (let d1 = lb; d1 < best && d1 <= 12 && !aborted && best > 14; d1++) {
    dfs1(tw, fl, sl, 0, d1, -1);
  }
  return bestMoves;
}
function inverse(c) {
  const cp = [], co = [], ep = [], eo = [];
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}
const invMove = (m) => Math.floor(m / 3) * 3 + [2, 1, 0][m % 3];
// Rotated views: the same cube with another axis as U/D. Facelet geometry
// (position + normal per facelet) defines each rotation exactly.
const DIR = [[0,1,0],[1,0,0],[0,0,1],[0,-1,0],[-1,0,0],[0,0,-1]];
function faceletCoord(i) {
  const f = Math.floor(i / 9), n = i % 9, r = Math.floor(n / 3) - 1, c = (n % 3) - 1;
  const p = [[c,1,r],[1,-r,-c],[c,-r,1],[c,-1,-r],[-1,-r,c],[-c,-r,-1]][f];
  return [p, DIR[f]];
}
function coordIndex(p, d) {
  const f = DIR.findIndex((x) => x[0] === d[0] && x[1] === d[1] && x[2] === d[2]);
  const rc = [[p[2],p[0]],[-p[1],-p[2]],[-p[1],p[0]],[-p[2],p[0]],[-p[1],p[2]],[-p[1],-p[0]]][f];
  return f * 9 + (rc[0] + 1) * 3 + (rc[1] + 1);
}
const ROTS = [(v) => v, (v) => [v[1], -v[0], v[2]], (v) => [v[0], v[2], -v[1]]];
function rotated(s, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const [p, d] = faceletCoord(i);
    const colDir = rot(DIR['URFDLB'.indexOf(s[i])]);
    const g = DIR.findIndex((x) => x[0] === colDir[0] && x[1] === colDir[1] && x[2] === colDir[2]);
    out[coordIndex(rot(p), rot(d))] = 'URFDLB'[g];
  }
  return out.join('');
}
function moveBack(rot, m) {
  const g = Math.floor(m / 3);
  for (let f = 0; f < 6; f++) {
    const d = rot(DIR[f]);
    if (d[0] === DIR[g][0] && d[1] === DIR[g][1] && d[2] === DIR[g][2]) return f * 3 + (m % 3);
  }
  return m;
}
function solve(s) {
  let best = null;
  for (const rot of ROTS) {
    const cube = parse(rotated(s, rot));
    for (const inv of [false, true]) {
      if (best && best.length <= 14) return best;
      const moves = solveView(inv ? inverse(cube) : cube, BUDGET / 6, best ? best.length : 31);
      if (!moves) continue;
      const mapped = (inv ? moves.slice().reverse().map(invMove) : moves)
        .map((m) => moveBack(rot, m));
      if (!best || mapped.length < best.length) best = mapped;
    }
  }
  return best ?? [];
}
const NAMES = [];
for (const f of 'URFDLB') for (const p of ['', '2', "'"]) NAMES.push(f + p);
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const moves = solve(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map((m) => NAMES[m]).join(' ') + '\n');
}
