// Sculpte le corps 3D et l'écrit dans assets/corps.bin : node outils/corps3d.mjs
// Chaque muscle est un volume simple (fuseau, capsule) ; on les fond ensemble,
// puis on en tire un maillage. Même repère que le dessin : hauteur 0 à 306 vers
// le bas, x depuis l'axe du corps, z vers l'avant. Seule la moitié x >= 0 est
// écrite, utils/body3d.js fait le miroir.
import fs from 'node:fs';
import { PARTS } from '../utils/body3d.js';

const H = 1.4; // finesse du maillage
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// Ellipsoïde droit
const ell = (c, r) => (p) => {
  const x = (p[0] - c[0]) / r[0]; const y = (p[1] - c[1]) / r[1]; const z = (p[2] - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z); const k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
// Fuseau de A à B : largeur w, épaisseur d dans la direction `face`
const spin = (a, b, w, d, face) => {
  const u = norm(sub(b, a)); const f = norm(sub(face, mul(u, dot(face, u)))); const s = cross(u, f);
  const c = mul(add(a, b), 0.5); const e = ell([0, 0, 0], [w, Math.hypot(...sub(b, a)) / 2, d]);
  return (p) => { const q = sub(p, c); return e([dot(q, s), dot(q, u), dot(q, f)]); };
};
// Capsule effilée
const cap = (a, b, r1, r2) => {
  const ab = sub(b, a); const l2 = dot(ab, ab);
  return (p) => { const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)); return Math.hypot(...sub(p, add(a, mul(ab, t)))) - (r1 + (r2 - r1) * t); };
};

const F = [0, 0, 1]; const B = [0, 0, -1]; const R = [1, 0, 0];
// Charpente, fondue largement
const BASE = [
  ell([0, 20, -0.5], [13, 14.6, 15.6]), ell([0, 31, 4], [10.4, 13, 10.6]), ell([0, 41.5, 9], [5.6, 4.2, 4.6]),
  cap([0, 36, -2], [0, 62, -5], 9.2, 10.5),
  cap([0, 57, -6], [35, 68, -2.5], 9, 6.4),
  ell([0, 82, -2], [29, 31, 15.5]), ell([0, 116, -1], [21, 26, 11.5]), ell([0, 143, -1], [24.5, 17, 13.5]),
  cap([38, 69, -2], [44, 108, -1.5], 7, 4.8), cap([44, 108, -1.5], [48.4, 147, 3], 5, 3.3),
  cap([15, 150, 0], [16.5, 210, 0], 12.5, 7.6), cap([16.5, 210, 0], [17, 284, -4], 7.4, 4.4),
  cap([17, 285, -5], [17, 297, -8], 4.6, 5), cap([17, 297, -6], [19.5, 299.5, 13], 4.8, 3.6),
];
// Détails de peau : nets, sans muscle
const SKIN = [
  ell([13.6, 27, -1.5], [1.7, 4.8, 3]), spin([0, 20, 14.6], [0, 31.5, 16.6], 1.8, 1.8, F), spin([1, 20.6, 13.8], [9.6, 20.4, 10.4], 1.7, 1.6, F),
  cap([11, 34, -3], [2.6, 61, 5], 2.3, 1.7), cap([3, 63.5, 7], [34, 60.4, 2.4], 1.5, 1.4), ell([36.6, 61.6, -1.6], [6.6, 2.6, 6.4]), spin([16.5, 204, 7.4], [16.5, 217, 7.4], 5, 3, F),
  spin([48.6, 144, 4], [49.4, 165, 5.4], 5.8, 2.7, R),
  ...[9.6, 6.7, 3.8, 1.2].flatMap((z, i) => { const l = [13, 15, 14, 10.5][i]; return [cap([49.8, 161, z], [50, 161 + l * 0.52, z], 1.65, 1.5), cap([50, 161 + l * 0.52, z], [48, 161 + l, z + 0.3], 1.5, 1.15)]; }),
  cap([48.6, 150, 8.6], [47.4, 158, 12.6], 2, 1.7), cap([47.4, 158, 12.6], [46.6, 165, 13], 1.7, 1.25),
  ...[0, 1, 2, 3, 4].map((i) => cap([15.4 + i * 2.5, 300, 12 - i * 1.1], [15.6 + i * 2.8, 301, 18.4 - i * 1.7], i ? 1.35 : 1.9, i ? 1.15 : 1.6)),
];
const M = [
  ['traps', spin([5.5, 41, -6], [34, 62, -3], 7.4, 5, [0.3, -0.8, 0.1])], ['traps', spin([3, 60, -13.5], [3.5, 106, -14], 8, 4, B)], ['traps', spin([2, 64, -14], [33, 65, -11], 7.5, 4, B)],
  ['rhomboids', spin([5, 92, -13], [22, 74, -14.5], 6, 3.6, B)],
  ['rearDelts', spin([12, 86, -14.6], [34, 75, -12], 7.4, 4.6, B)], ['rearDelts', spin([31, 63, -7], [44, 92, -4.5], 7.2, 6.2, [0.3, 0, -1])],
  ['lats', spin([31, 78, -8.5], [9, 126, -11], 12, 5.4, [0.5, 0, -1])], ['lats', spin([33.5, 76, -5], [23, 118, -5], 7.6, 5, [1, 0, -0.3])],
  ['lowerback', spin([5, 98, -12.5], [5.4, 144, -11.5], 5, 4, B)],
  ['glutes', spin([9, 133, -8], [16.5, 163, -9], 13.4, 10.6, B)], ['glutes', spin([22, 126, -4], [22, 154, -6], 8, 5.6, [1, 0, -0.6])],
  ['upperChest', spin([1, 69, 10], [35, 69, 5], 7.6, 5.6, [0, -0.25, 1])], ['lowerChest', spin([0.6, 84, 11], [36, 78, 5.4], 11.4, 7.6, F)],
  ['frontDelts', spin([31, 61, 3.4], [43.4, 93, 1.8], 7, 6.4, [0.2, 0, 1])], ['sideDelts', spin([38, 61.4, -1.4], [46.6, 95, -1.2], 7, 6.4, R)],
  ['biceps', spin([39.4, 79, 4], [44, 111, 3.8], 4.4, 6, F)], ['biceps', spin([43.4, 80, 3], [46.2, 109, 3.4], 3.8, 5, [0.5, 0, 1])],
  ['triceps', spin([38, 78, -6.6], [42.6, 110, -5.4], 5, 5.6, B)], ['triceps', spin([44.6, 79, -5.4], [47, 108, -5], 4.6, 5.2, [0.7, 0, -1])],
  ['forearms', spin([47.6, 101, 1.4], [49, 135, 4.4], 4.4, 4.8, [0.7, 0, 1])], ['forearms', spin([42.4, 107, 0.6], [46.6, 144, 3], 4.8, 5, [-0.4, 0, 1])], ['forearms', spin([47.6, 107, -4], [50, 144, 0.4], 4.6, 4.6, [0.4, 0, -1])],
  ...[[98.6, 11.2], [110.4, 10.6], [122.2, 10]].map(([y, z]) => ['abs', ell([6, y, z], [6.4, 6.2, 4])]), ['abs', spin([5.2, 126, 9.6], [3.6, 156, 9], 5.6, 4.2, F)],
  ...[[90, 25, 31.4, 7.6], [97, 23.6, 30, 7.4], [104, 22, 27.6, 7]].map(([y, a, b, z]) => ['obliques', spin([a - 3, y + 3, z + 1], [b, y - 3, z - 6], 3.4, 2.6, [0.8, 0, 0.6])]),
  ['obliques', spin([18, 104, 5.6], [18.4, 139, 6], 7.4, 5, [0.6, 0, 0.8])], ['obliques', spin([20.6, 106, -3], [22.6, 137, -2.4], 7.4, 4.4, R)],
  ['quads', spin([17.6, 139, 6.6], [17.4, 206, 7], 7.6, 7, F)], ['quads', spin([24, 142, 2], [22.6, 208, 3.4], 7.8, 8, [1, 0, 0.35])], ['quads', spin([11, 172, 5], [10.6, 212, 5.4], 5.8, 6.4, [-0.5, 0, 1])],
  ['adductors', spin([5.4, 148, 3.6], [10.6, 200, 0.6], 7, 9, [-0.6, 0, 1])],
  ['hamstrings', spin([19, 156, -7], [23, 214, -5.6], 6.6, 7.2, [0.3, 0, -1])], ['hamstrings', spin([10.6, 156, -7], [10.4, 214, -5.6], 6.4, 7.2, [-0.3, 0, -1])],
  ['calves', spin([21, 212, -5.6], [21.6, 254, -7], 6, 7, [0.4, 0, -1])], ['calves', spin([12.6, 211, -5.6], [12.4, 258, -7.4], 6.4, 7.4, [-0.4, 0, -1])], ['calves', spin([17, 236, -6], [17, 280, -6.6], 7.4, 4.4, B)],
];
const id = Object.fromEntries(PARTS.map((p, i) => [p, i]));
// Ces muscles là sont d'un seul tenant : leurs volumes se fondent, sans trait entre eux
for (const n of ['traps', 'lats', 'glutes']) {
  const fs_ = M.filter((m) => m[0] === n).map((m) => m[1]);
  M.splice(M.findIndex((m) => m[0] === n), fs_.length, [n, (p) => fs_.reduce((d, f) => smin(d, f(p), 5), 1e9)]);
}

// Valeur du volume en un point ; `full` : aussi le muscle et la distance au voisin
function field(p, full) {
  const m = [Math.abs(p[0]), p[1], p[2]];
  let base = 1e9; for (const f of BASE) base = smin(base, f(m), 6);
  let best = 1e9; let two = 1e9; let who = -1; let mus = 1e9;
  for (let i = 0; i < M.length; i++) {
    const d = M[i][1](m); mus = smin(mus, d, 1.3);
    if (d < best) { two = best; best = d; who = i; } else if (d < two) two = d;
  }
  let skin = 1e9; for (const f of SKIN) skin = smin(skin, f(m), 0.9);
  let d = smin(smin(base, mus, 2.6), skin, 1.8);
  d = Math.max(d, p[1] - 303); // plante des pieds à plat
  if (!full) return d;
  // Trait : là où deux volumes se touchent, et sur l'axe du corps
  const hidden = Math.min(base, skin);
  let part = 0; let gap = 9;
  if (best < hidden + 0.5) {
    part = id[M[who][0]];
    gap = Math.min(two - best, Math.abs(hidden + 0.5 - best));
    if (m[0] < 8) gap = Math.min(gap, M[who][1]([-m[0], m[1], m[2]]) - best);
  } else gap = Math.min(9, best - hidden - 0.5);
  // Cheveux : calotte au dessus d'une ligne qui descend vers la nuque
  if (p[1] < 40 && Math.abs(p[0]) < 13.2) { const line = p[2] > 4 ? 14.5 : p[2] > -3 ? 14.5 + (4 - p[2]) * 1.1 : 22.2 + (-3 - p[2]) * 0.9; if (p[1] < line) part = id.hair; gap = 9; }
  return { part, gap: Math.max(0, gap) };
}

const NX = 46; const NY = 221; const NZ = 45; const Y0 = 2; const Z0 = -29;
const X = (i) => (i - 0.5) * H; // la première colonne de cases est à cheval sur l'axe
const at = (i, j, k) => (i * (NY + 1) + j) * (NZ + 1) + k;
const V = new Float32Array((NX + 1) * (NY + 1) * (NZ + 1));
for (let i = 0; i <= NX; i++) for (let j = 0; j <= NY; j++) for (let k = 0; k <= NZ; k++) V[at(i, j, k)] = field([X(i), Y0 + j * H, Z0 + k * H]);

const cell = new Map(); const pts = [];
for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) for (let k = 0; k < NZ; k++) {
  const c = []; let neg = 0;
  for (let n = 0; n < 8; n++) { const v = V[at(i + (n & 1), j + ((n >> 1) & 1), k + (n >> 2))]; c.push(v); if (v < 0) neg++; }
  if (!neg || neg === 8) continue;
  const s = [0, 0, 0]; let n = 0;
  for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
    const b = a | bit; if (b === a || (c[a] < 0) === (c[b] < 0)) continue;
    const t = c[a] / (c[a] - c[b]);
    s[0] += (a & 1) + (bit === 1 ? t : 0); s[1] += ((a >> 1) & 1) + (bit === 2 ? t : 0); s[2] += (a >> 2) + (bit === 4 ? t : 0); n++;
  }
  cell.set(at(i, j, k), pts.length);
  pts.push([i ? X(i + s[0] / n) : 0, Y0 + (j + s[1] / n) * H, Z0 + (k + s[2] / n) * H]);
}
const tri = [];
const quad = (a, b, c, d, flip) => { if ([a, b, c, d].some((q) => q === undefined)) return; tri.push(...(flip ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); };
for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) for (let k = 0; k < NZ; k++) {
  const v = V[at(i, j, k)] < 0; const g = (x, y, z) => cell.get(at(x, y, z));
  if (i && j && k && v !== (V[at(i + 1, j, k)] < 0)) quad(g(i, j - 1, k - 1), g(i, j, k - 1), g(i, j, k), g(i, j - 1, k), !v);
  if (i && k && v !== (V[at(i, j + 1, k)] < 0)) quad(g(i - 1, j, k - 1), g(i - 1, j, k), g(i, j, k), g(i, j, k - 1), !v);
  if (i && j && v !== (V[at(i, j, k + 1)] < 0)) quad(g(i - 1, j - 1, k), g(i, j - 1, k), g(i, j, k), g(i - 1, j, k), !v);
}

if (pts.length > 32767) throw new Error(`trop de points : ${pts.length}`); // le miroir double, indices sur 16 bits
const out = Buffer.alloc(8 + pts.length * 12 + tri.length * 2);
out.writeUInt32LE(pts.length, 0); out.writeUInt32LE(tri.length, 4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));
pts.forEach((p, n) => {
  const e = 0.35; const g = (q) => field(q);
  // Deux pas vers la vraie surface, puis la pente donne la normale
  let N;
  for (let s = 0; s < 3; s++) {
    N = norm([g([p[0] + e, p[1], p[2]]) - g([p[0] - e, p[1], p[2]]), g([p[0], p[1] + e, p[2]]) - g([p[0], p[1] - e, p[2]]), g([p[0], p[1], p[2] + e]) - g([p[0], p[1], p[2] - e])]);
    if (s < 2) { const d = clamp(g(p) * 100, -70, 70) / 100; for (let a = 0; a < 3; a++) p[a] -= N[a] * d; if (Math.abs(p[0]) < 1e-3) p[0] = 0; }
  }
  // Un point proche d'un trait y est posé exactement : le trait reste continu
  let { part, gap } = field(p, true);
  if (gap < 2) {
    const q = [...p];
    for (let s = 0; s < 6; s++) {
      const G = [0, 1, 2].map((a) => { const u = [...q]; const v = [...q]; u[a] += 0.15; v[a] -= 0.15; return (field(u, true).gap - field(v, true).gap) / 0.3; });
      const T = sub(G, mul(N, dot(G, N))); const l2 = dot(T, T); if (l2 < 0.02) break;
      const k = Math.min(field(q, true).gap / l2, 0.5 / Math.sqrt(l2)); for (let a = 0; a < 3; a++) q[a] -= T[a] * k;
      const d = clamp(g(q) * 100, -50, 50) / 100; for (let a = 0; a < 3; a++) q[a] -= N[a] * d;
    }
    const e2 = field(q, true).gap;
    if (e2 < 0.3 && Math.hypot(...sub(q, p)) < H * 0.75) { if (p[0] === 0) q[0] = 0; for (let a = 0; a < 3; a++) p[a] = q[a]; gap = 0; part = field(p, true).part; }
  }
  // Creux : la surface se referme au dessus du point
  let ao = 0; for (const h of [1.5, 3, 5]) ao += Math.max(0, h - g(add(p, mul(N, h)))) / h;
  const o = 8 + n * 12;
  p.forEach((v, a) => out.writeInt16LE(clamp(v * 100, -32767, 32767), o + a * 2));
  N.forEach((v, a) => out.writeInt8(clamp(v * 127, -127, 127), o + 6 + a));
  out.writeUInt8(clamp(gap * 60, 0, 255), o + 9); out.writeUInt8(clamp((ao / 3) * 255, 0, 255), o + 10); out.writeUInt8(part, o + 11);
});
// Un point entouré seulement de traits ferait un pâté : on l'éclaircit
const gapAt = (n) => 8 + n * 12 + 9; const free = new Uint8Array(pts.length);
for (let i = 0; i < tri.length; i += 3) if ([0, 1, 2].some((a) => out[gapAt(tri[i + a])])) for (let a = 0; a < 3; a++) free[tri[i + a]] = 1;
free.forEach((ok, n) => { if (!ok) out[gapAt(n)] = 90; });
tri.forEach((v, n) => out.writeUInt16LE(v, 8 + pts.length * 12 + n * 2));
fs.writeFileSync(new URL('../assets/corps.bin', import.meta.url), out);
console.log(`${pts.length} points, ${tri.length / 3} triangles, ${Math.round(out.length / 1024)} Ko`);
