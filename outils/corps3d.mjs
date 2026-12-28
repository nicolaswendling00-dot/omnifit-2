// Sculpte le corps 3D et l'écrit dans assets/corps.bin : node outils/corps3d.mjs
// outils/decalque.mjs en tire ensuite tous les dessins à plat (à relancer après).
//
// Une silhouette (torse, bras, fesse, jambe : des profils empilés en hauteur),
// puis chaque muscle est une plaque découpée dans sa peau déroulée : un méplat
// et un biseau, qui donnent deux tons francs à la lumière. L'encre suit les
// plis. Repère : hauteur 0 à 306 vers le bas, x depuis l'axe, z vers l'avant.
// Seule la moitié x >= 0 est écrite, utils/body3d.js fait le miroir.
import fs from 'node:fs';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { PARTS, STRIDE } from '../utils/body3d.js';

const RAD = Math.PI / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const ell = (c, r) => (p) => {
  const x = (p[0] - c[0]) / r[0]; const y = (p[1] - c[1]) / r[1]; const z = (p[2] - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z); const k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
};
const cap = (a, b, r1, r2) => {
  const ab = sub(b, a); const l2 = dot(ab, ab);
  return (p) => { const t = clamp(dot(sub(p, a), ab) / l2, 0, 1); return Math.hypot(...sub(p, add(a, mul(ab, t)))) - (r1 + (r2 - r1) * t); };
};
// Interpolation douce d'un tableau [y, ...valeurs]
const table = (rows) => (y) => {
  let i = 0; while (i < rows.length - 2 && y > rows[i + 1][0]) i++;
  const a = rows[i]; const b = rows[i + 1]; const p = rows[i - 1] || a; const n = rows[i + 2] || b;
  const w = b[0] - a[0]; const t = clamp((y - a[0]) / w, 0, 1); const t2 = t * t; const t3 = t2 * t;
  return a.slice(1).map((v, k) => {
    const c = k + 1; const m0 = i ? ((b[c] - p[c]) / (b[0] - p[0])) * w : b[c] - v; const m1 = n !== b ? ((n[c] - v) / (n[0] - a[0])) * w : b[c] - v;
    return (2 * t3 - 3 * t2 + 1) * v + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * m1;
  });
};

// ------------------------------------------------------------------ VOLUMES
// rows : [y, centre x, centre z, demi largeur, épaisseur avant, épaisseur arrière]
function volume(name, rows, power) {
  const at = table(rows); const y0 = rows[0][0]; const y1 = rows.at(-1)[0];
  const V = { name, plates: [], strokes: [] };
  V.frame = (p) => { // point → angle autour de l'axe (0 devant, 90 dehors, 180 derrière)
    const [cx, cz, rx, rf, rb] = at(p[1]); const dx = p[0] - cx; const dz = p[2] - cz; const rz = Math.max(0.3, dz > 0 ? rf : rb); const r = Math.max(0.3, rx);
    const phi = Math.atan2(dx / r, dz / rz);
    return { phi, dx, dz, rx: r, rz, scale: Math.max(2, Math.hypot(r * Math.cos(phi), rz * Math.sin(phi))) };
  };
  V.base = (p) => {
    const f = V.frame(p); const rho = (Math.abs(f.dx / f.rx) ** power + Math.abs(f.dz / f.rz) ** power) ** (1 / power);
    const u = at(p[1] + 0.5); const v = at(p[1] - 0.5); const slope = Math.max(Math.abs(u[2] - v[2]), Math.abs(u[3] - v[3]) * 0.6);
    const d = ((rho - 1) * Math.min(f.rx, f.rz)) / Math.hypot(1, Math.min(3, slope));
    return Math.max(d, y0 - p[1], p[1] - y1);
  };
  // Abscisse de face (x) ou de dos → angle
  V.angle = (x, y, back) => { const [cx, , rx] = at(y); const k = clamp((x - cx) / rx, -0.999, 0.999); const a = Math.atan2(k, (1 - Math.abs(k) ** power) ** (1 / power)) / RAD; return back ? 180 - a : a; };
  return V;
}
const T = volume('torse', [
  [30, 0, 0, 9.6, 7, 9.4], [38, 0, -0.6, 10.6, 7.4, 9.6], [43, 0, -1.6, 12, 7.6, 9.4], [47, 0, -2.2, 17, 8.2, 9.8], [51, 0, -2.6, 25.4, 9.6, 10.6], [55, 0, -2.6, 31, 11.4, 11.4],
  [62, 0, -2.4, 34, 13.4, 12.2], [69, 0, -2, 35, 14.8, 12.8], [77, 0, -2, 35, 15.6, 13.2], [84, 0, -2, 34.2, 15.2, 13.2], [92, 0, -2, 32.4, 14, 12.2], [100, 0, -1.6, 29.8, 12.8, 10.8],
  [108, 0, -1.2, 27.2, 11.8, 9.4], [116, 0, -1, 25.8, 11.2, 8.6], [124, 0, -1, 26.6, 11, 8.8], [132, 0, -1, 28.4, 10.8, 10], [140, 0, -1, 29.6, 10.4, 11.4], [148, 0, -1, 27, 9.8, 11], [157, 0, -1, 17.4, 8.4, 9], [165, 0, -1, 7, 5, 6], [168, 0, -1, 1, 1, 1],
], 2.35);
const A = volume('bras', [
  [50.8, 36.6, -1.5, 0.4, 0.4, 0.4], [51.8, 37, -1.5, 4.2, 4.4, 4.4], [54.4, 38, -1.5, 7.4, 8, 8], [59.5, 39.4, -1.5, 9.8, 10.8, 10.8], [66.5, 40.8, -1.5, 10.6, 11.8, 11.8], [74.5, 42.8, -1.4, 10.2, 10.8, 11],
  [82, 45, -1.2, 9.4, 10, 10.2], [91, 47.6, -1, 9, 9.8, 9.6], [101, 50, -0.8, 8, 8.4, 8], [107, 51.2, -0.6, 7.4, 7.2, 7.2], [114, 52.4, 0, 8.6, 7.4, 7.2], [122, 53.2, 1, 8.8, 7.2, 7], [131, 53.6, 2.2, 7.6, 6.2, 6], [141, 53.8, 3.6, 5.7, 4.6, 4.6], [149, 53.6, 4.8, 4.6, 3.6, 3.6], [155, 53.2, 5.6, 4.7, 3, 3],
], 2.1);
const G = volume('fesse', [[127, 13, -6, 1, 1, 1], [130, 13, -6, 8, 5, 5.4], [136, 13.6, -6.4, 13, 8, 9], [145, 14.4, -6.8, 15.4, 9, 11.4], [154, 14.8, -6.6, 15.2, 9, 12], [161, 15, -6, 13, 8, 10], [166, 15, -5, 8, 6, 6], [169, 15, -4, 1, 1, 1]], 2.1);
const L = volume('jambe', [
  [130, 20, -1, 6, 6, 5], [136, 20, -1, 11.4, 10, 9], [144, 20, -1, 14.6, 13.4, 12], [154, 20.4, -0.6, 15.8, 15, 13.6], [166, 21, 0, 15.8, 15.2, 14.2], [178, 22, 0.2, 15.2, 14.2, 13.6], [190, 23.2, 0.4, 13.2, 12.8, 12], [200, 24.2, 0.4, 11.4, 11.4, 10.4],
  [208, 25, 0.4, 10.2, 10.8, 9.2], [215, 25.4, 0, 9.6, 10, 9], [222, 25.8, -1, 10, 9.6, 10.2], [231, 26.4, -1.8, 11, 9.6, 12], [241, 26.8, -2, 10.4, 9.2, 11.4], [252, 27.2, -2, 8.2, 8, 9], [264, 27.6, -2, 6.2, 6.6, 6.8], [276, 28, -2.4, 5.4, 5.6, 6], [286, 28.2, -2.8, 5.4, 6, 6.2], [296, 28.4, -3, 5.4, 6.4, 6],
], 2.15);

// ----------------------------------------------------------------- MUSCLES
// Point : [degrés, y], ou F(x, y) vu de face, B(x, y) vu de dos (torse seul).
const F = (x, y) => [T.angle(x, y), y]; const B = (x, y) => [T.angle(x, y, true), y];
// Le bras est dessiné sur un patron plus long que lui : on le ramène à ses hauteurs
const ARM_Y = [[50, 44.4], [57.4, 51.6], [70, 64], [88, 80], [98, 88.5], [105, 101], [112, 109.5], [120, 119], [138, 138], [160, 160]];
const fit = (V, pts) => (V !== A ? pts : pts.map(([a, y]) => { const i = ARM_Y.findIndex((r) => y <= r[0]); const [u, v] = [ARM_Y[i - 1], ARM_Y[i]]; return [a, u[1] + ((y - u[0]) / (v[0] - u[0])) * (v[1] - u[1])]; }));
const plate = (V, part, raw, high = 2, bevel = 3.4, o = {}, pts = fit(V, raw)) => V.plates.push({ part, high, bevel, ...o, pts, mid: pts.reduce((s, p) => s + p[0], 0) / pts.length, ys: [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))] });
const stroke = (V, w, raw, pts = fit(V, raw)) => V.strokes.push({ w, pts, mid: pts.reduce((s, p) => s + p[0], 0) / pts.length });

plate(T, 'upperChest', [F(0.8, 54.8), F(9, 53.8), F(23, 53.4), F(29.4, 57.2), F(33, 67), F(33.4, 75.6), F(27, 82.6), F(14.6, 86.6), F(5, 84.4), F(0.8, 79.4)], 4.2, 6, { split: [66, 'lowerChest'] });
plate(T, 'abs', [F(0.7, 86), F(5.6, 87.6), F(12.6, 87.2), F(15, 89), F(13.6, 92.6), F(0.7, 91.6)], 1.7, 2.2);
plate(T, 'abs', [F(0.7, 92.4), F(13.6, 93.4), F(15.2, 96.6), F(14, 103.4), F(0.7, 102.6)], 1.8, 2.5);
plate(T, 'abs', [F(0.7, 103.4), F(13.8, 104.2), F(14.8, 108), F(13, 115), F(0.7, 114.6)], 1.8, 2.5);
plate(T, 'abs', [F(0.05, 116.4), F(12.6, 116.8), F(15.4, 124), F(15.2, 134), F(11.4, 147), F(6, 157), F(0.05, 161)], 1.7, 3.4, { mid: 0, open: true });
plate(T, 'obliques', [F(16.4, 87.6), F(23, 84.6), F(29.4, 83), F(27, 88), F(18, 92.4)], 1.7, 2);
plate(T, 'obliques', [F(16.8, 94.4), F(24, 90.6), F(29, 89.6), F(26, 95), F(17.6, 99.4)], 1.7, 2);
plate(T, 'obliques', [F(16.8, 101.6), F(23, 97.8), F(27, 97), F(24.6, 102), F(17.2, 106.4)], 1.7, 2);
plate(T, 'obliques', [F(16, 109), F(22.4, 105), [72, 102.6], [104, 108], [110, 122], [98, 133], [70, 134], F(20.6, 137), F(17, 131), F(17, 121)], 1.3, 5);
plate(T, 'traps', [F(11.4, 42), F(14.6, 46), F(23, 50), F(29.4, 53.6), F(20, 52.4), F(10, 52.6), F(6.4, 52)], 1, 2);
plate(T, 'traps', [B(0.6, 37), B(8, 39), [96, 43], [92, 48], [93, 54.4], B(31, 59.4), B(20.6, 66.6), B(12.4, 79.6), B(7, 94), B(0.6, 109)], 2.2, 4);
plate(T, 'rhomboids', [B(13, 80.4), B(21, 67.6), B(31.8, 60.8), B(33.6, 71), B(31, 80.6), B(23, 87), B(13.4, 90.4), B(8.4, 93.4)], 2.4, 4.4);
plate(T, 'lats', [[74, 82], [98, 77], B(31.4, 81.6), B(23.4, 88), B(13.6, 91.6), B(8, 95.4), B(4.2, 111.4), B(8, 118.4), B(17, 116), [112, 109], [84, 104], [76, 93]], 2.6, 5);
plate(T, 'lowerback', [B(0.6, 111), B(3.6, 112.4), B(7.4, 119.8), B(9.4, 128), B(6.6, 138), B(0.6, 145)], 1.8, 3);
plate(T, 'skin', [F(1.6, 53.8), F(4.6, 53), F(10, 43), F(9.8, 35), F(7, 38.6)], 1.3, 1.8); // cou

plate(A, 'frontDelts', [[-40, 60], [36, 57.4], [44, 70], [60, 86], [80, 98], [44, 93], [4, 88], [-36, 82], [-62, 70]], 2.4, 4);
plate(A, 'sideDelts', [[36, 57.4], [128, 57.4], [128, 70], [110, 87], [88, 100], [80, 98], [60, 86], [44, 70]], 2.6, 4);
plate(A, 'rearDelts', [[128, 57.4], [206, 60], [222, 70], [204, 82], [166, 88], [130, 93], [88, 100], [110, 87], [128, 70]], 2.4, 4);
plate(A, 'biceps', [[4, 88.6], [44, 93.6], [64, 97], [58, 104], [36, 112], [10, 117], [-24, 113], [-54, 104], [-56, 92], [-36, 83]], 2.6, 4.4);
plate(A, 'skin', [[70, 99], [92, 101], [86, 108], [64, 113], [42, 112.6], [62, 104.6]], 1.3, 2.2);
plate(A, 'triceps', [[96, 100.6], [130, 94], [164, 89.4], [172, 100], [160, 110], [136, 112], [112, 108.6]], 2.3, 3.6);
plate(A, 'triceps', [[168, 89], [206, 83.4], [240, 86], [262, 92], [256, 103], [226, 110.6], [180, 112], [173, 100]], 2.3, 3.8);
plate(A, 'forearms', [[32, 104.6], [62, 113.6], [86, 109], [93, 115], [78, 126], [52, 138], [28, 149], [16, 139], [14, 123], [18, 112]], 2.2, 3.8);
plate(A, 'forearms', [[12, 119], [14, 139], [22, 152], [-20, 152], [-52, 143], [-86, 130], [-95, 115], [-60, 108.6], [-22, 115]], 1.9, 3.8);
plate(A, 'forearms', [[95, 113], [124, 112.6], [142, 120], [136, 136], [114, 152], [80, 152], [46, 148], [56, 138.6], [81, 126]], 1.9, 3.6);
plate(A, 'forearms', [[145, 116], [186, 113.6], [226, 114], [262, 119], [272, 131], [232, 149], [150, 152], [120, 152], [139, 136]], 1.8, 3.6);

plate(G, 'glutes', [[72, 137], [112, 130.4], [180, 130.4], [236, 134], [264, 145], [264, 158], [232, 165.6], [180, 167], [122, 164], [84, 153]], 2, 5);

plate(L, 'quads', [[12, 140], [28, 143], [35, 160], [31, 180], [20, 196], [5, 201], [-8, 187], [-13, 167], [-3, 152]], 2.6, 4.6);
plate(L, 'quads', [[31, 143], [70, 139], [92, 151], [96, 172], [82, 191], [60, 205], [38, 207], [22, 198], [33, 181], [37, 160]], 2.4, 5);
plate(L, 'quads', [[-15, 171], [-10, 187], [3, 202], [-6, 209], [-32, 212], [-60, 206], [-67, 195], [-50, 181], [-30, 172]], 3, 4.4);
plate(L, 'adductors', [[8, 141], [-6, 152], [-16, 168], [-33, 170], [-54, 180], [-72, 194], [-92, 188], [-102, 170], [-102, 156], [-62, 148], [-24, 143]], 1.6, 4.6);
plate(L, 'hamstrings', [[118, 166], [178, 169], [180, 190], [176, 204], [160, 215], [130, 215], [108, 205], [99, 190], [103, 174]], 2.4, 4.6);
plate(L, 'hamstrings', [[182, 169], [238, 166], [256, 176], [262, 192], [250, 208], [216, 217], [190, 212], [183, 200]], 2.4, 4.6);
plate(L, 'skin', [[-12, 205], [14, 205], [22, 211], [12, 220], [-8, 220], [-20, 212]], 2.2, 3); // rotule
plate(L, 'calves', [[8, 224], [46, 219], [70, 227], [62, 246], [42, 262], [18, 276], [5, 268], [4, 242]], 1.7, 3.6);
plate(L, 'calves', [[74, 223], [100, 221], [108, 240], [92, 262], [66, 274], [46, 264], [66, 246]], 1.6, 3.2);
plate(L, 'calves', [[112, 216], [176, 213], [179, 236], [170, 252], [142, 257], [116, 247], [107, 231]], 2.8, 4.6);
plate(L, 'calves', [[180, 213], [240, 213], [276, 221], [286, 236], [264, 253], [226, 261], [190, 255], [181, 238]], 2.8, 4.8);
plate(L, 'calves', [[110, 251], [140, 260], [172, 256], [188, 258], [226, 265], [264, 257], [262, 267], [226, 276], [180, 282], [136, 276], [102, 266]], 1.4, 3.4);
plate(L, 'skin', [[0, 224], [1, 268], [-4, 282], [-34, 279], [-60, 262], [-68, 244], [-62, 228], [-30, 221]], 1.4, 3.2); // tibia

// Coups de pinceau libres
// Lignes médianes
stroke(T, 0.62, [[0, 54], [0, 64], [0, 74], [0, 85]]); stroke(T, 0.5, [[0, 85], [0, 98], [0, 115]]);
stroke(T, 0.75, [[180, 60], [180, 84], [180, 108]]); stroke(T, 0.7, [[180, 110], [180, 128], [180, 146]]);
stroke(T, 0.75, [F(27.4, 135), F(21, 141.6), F(13, 149), F(5, 157)]); // pli de l'aine
stroke(T, 0.55, [F(33, 71), F(28, 70), F(23.6, 72.6)]);
stroke(T, 0.5, [F(0.4, 45), F(1.4, 50), F(0.6, 53)]);
stroke(A, 0.5, [[60, 60], [66, 70], [72, 80]]); stroke(A, 0.5, [[100, 60], [98, 72], [92, 84]]);
stroke(A, 0.5, [[-8, 95], [0, 103], [-4, 111]]); stroke(A, 0.45, [[-20, 124], [-12, 134], [-2, 146]]); stroke(A, 0.45, [[112, 119], [110, 130], [98, 143]]);
stroke(T, 0.5, [F(1.6, 117.6), F(0.4, 119), F(0.05, 119.4)]); // nombril
stroke(L, 0.7, [[62, 156], [66, 174], [54, 192]]); stroke(L, 0.5, [[10, 156], [13, 172], [9, 188]]); stroke(L, 0.5, [[-58, 158], [-50, 170], [-60, 182]]);
stroke(L, 0.5, [[-28, 208], [-20, 216], [-16, 224]]); stroke(L, 0.5, [[30, 206], [28, 214], [16, 223]]);
stroke(L, 0.5, [[142, 176], [146, 190], [138, 204]]); stroke(L, 0.5, [[220, 176], [222, 190], [226, 204]]);

// ------------------------------------------------- TÊTE, MAINS, PIEDS (sans muscle)
const HEADV = volume('tete', [[0.6, 0, -1, 0.4, 0.4, 0.4], [2, 0, -1, 6, 6.6, 7], [6, 0, -1, 10.2, 11.4, 12.4], [12, 0, -1, 12.9, 14.4, 15.4], [19, 0, -1, 13.3, 15.4, 16], [26, 0, -1, 12.8, 15.4, 13.6], [32, 0, 0, 11.6, 14.4, 9], [37, 0, 2, 9.2, 12.4, 6.4], [41, 0, 5, 6, 9.4, 5.4], [43.6, 0, 7, 3, 5.6, 4], [44.4, 0, 7.6, 0.4, 0.4, 0.4]], 2.5);
const turned = (p, c, a) => { const x = p[0] - c[0]; const z = p[2] - c[2]; return [c[0] + x * Math.cos(a) - z * Math.sin(a), p[1], c[2] + x * Math.sin(a) + z * Math.cos(a)]; };
const FOOT = [cap([28.4, 290, -4], [28.4, 297.4, -7.4], 4.8, 4.8), cap([28.4, 291, 0], [29.2, 299, 13], 5, 3.4), cap([26.4, 298.6, 4], [26.2, 299.6, 13], 3.4, 2.9), cap([31.2, 299, 0], [32.4, 300, 11], 3.2, 2.6),
  ...[0, 1, 2, 3, 4].map((i) => cap([25.8 + i * 2.05, 300, 13.4 - i * 1.1], [25.6 + i * 2.2, 301, 18.6 - i * 1.6], i ? 1.5 : 2.2, i ? 1.3 : 1.9))];
const HAND = [cap([53.2, 152, 5.6], [52.8, 161, 7], 3.2, 3.6), cap([53, 156, 4], [52.6, 164.4, 3.6], 2.6, 2.4), cap([52.8, 156, 8.6], [52.4, 164.4, 10.4], 2.4, 2.4),
  ...[11, 8.3, 5.6, 3.2].flatMap((z, i) => { const l = [15, 17, 16, 12.6][i]; return [cap([52.6, 163.6, z], [51.8, 163.6 + l * 0.5, z + 0.4], 1.75, 1.6), cap([51.8, 163.6 + l * 0.5, z + 0.4], [49.2, 163.6 + l, z + 0.6], 1.6, 1.2)]; }),
  cap([52.4, 154, 9], [50.2, 162, 13.4], 2.3, 2), cap([50.2, 162, 13.4], [48.4, 169.4, 14.4], 1.9, 1.4)];
// Poing fermé, même repère : paume vers x négatif, pouce vers z positif
const FIST = [[ell([53.6, 162, 6], [4.6, 7.4, 7.2]), cap([53.2, 152, 5.6], [53.6, 158, 6], 4, 5)],
  ...[11, 7.7, 4.4, 1.3].map((z, i) => { const y = 168.6 - i * 0.7; return [cap([54.4, 162, z], [51.6, y, z], 2.3, 2.3), cap([51.6, y, z], [47.6, y - 1.2, z], 2.3, 2.1), cap([47.6, y - 1.2, z], [47, y - 6.4, z], 2.1, 1.8)]; }),
  [cap([52.4, 155, 10.6], [48.6, 161, 14.4], 2.9, 2.6), cap([48.6, 161, 14.4], [45.4, 166, 10.6], 2.5, 2.1)]];
const blend = (list, p, k) => { let d = 1e9; for (const f of list) d = smin(d, f(p), k); return d; };

// ------------------------------------------------------------------- POSES
// Au repos, tout est symétrique. À l'accueil, le bras de droite se plie devant,
// poing fermé, la tête se tourne et le corps porte un short.
let posed = false;
const base3 = (y, f) => { const Y = norm(y); const Z = norm(sub(f, mul(Y, dot(f, Y)))); const c = [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]]; return [c, Y, Z]; };
const back = (axes, from, to) => (p) => { const v = sub(p, from); return add(to, axes.map((a) => dot(a, v))); };
const SHOULDER = [40, 62, -1.5]; const REST_ELBOW = [51.2, 107, -0.6]; const ELBOW = [47.6, 95.5, 14]; const WRIST = [87, 100.5, 32];
const REST_ARM = norm(sub(REST_ELBOW, SHOULDER)); // le bras au repos n'est pas tout à fait vertical
const lean = base3(REST_ARM, [0, 0, 1]); const unlean = (axes) => [0, 1, 2].map((k) => add(add(mul(axes[0], lean[0][k]), mul(axes[1], lean[1][k])), mul(axes[2], lean[2][k])));
const REACH = norm(sub(WRIST, ELBOW));
const UPPER = back(unlean(base3(sub(ELBOW, SHOULDER), add(mul(REACH, 0.4), [0, 0, 0.8]))), SHOULDER, SHOULDER);
const FORE = back(base3(REACH, [-0.1, -1, 0.1]), ELBOW, REST_ELBOW);
const HEAD_TURN = 0.22; const HEAD_SIZE = 1.22;
const CLOTH = 100; // le short n'est pas un muscle
const cloth = (m) => {
  if (m[1] < 112 || m[1] > 192) return 1e9;
  const flare = (2.7 + clamp((m[1] - 122) / 60, 0, 1) ** 1.3 * 4) * (m[1] < 142 ? 1 : 0.35 + 0.65 * clamp((m[0] - 8) / 12, 0, 1)); // peu d'ampleur à l'entrejambe
  return Math.max(smin(smin(T.base(m) + Math.max(0, m[1] - 150) * 0.8, L.base(m), 8), G.base(m) + Math.max(0, m[1] - 156) * 0.8, 9) - flare, 121 - m[1], m[1] - 182);
};
const FOLDS = [[0.8, [[3, 126], [4, 133], [3.2, 142]]], [0.8, [[1, 146], [0.4, 154], [0.8, 162]]], [0.75, [[3, 160], [10, 153], [19, 150]]], [0.7, [[5, 166], [14, 162], [23, 163]]], [0.7, [[31, 142], [28, 152], [21, 157]]], [0.6, [[11, 127], [13, 134], [11, 141]]], [0.6, [[21, 127], [22, 133], [19, 139]]], [0.7, [[35, 174], [29, 169], [24, 170]]]];

// Les doigts repliés : l'encre se pose entre deux doigts voisins
const fist = (q) => { let d = 1e9; let a = 1e9; let b = 1e9; for (const f of FIST) { const e = blend(f, q, 1.6); d = smin(d, e, 0.7); if (e < a) { b = a; a = e; } else if (e < b) b = e; } return { d, gap: b - a }; };

// Tout ce qui n'est pas muscle : tête, mains, pieds
const EXTRA = (p, m) => {
  const h = posed && p[1] < 60 ? (() => { const q = turned(p, [0, 0, -2], HEAD_TURN * clamp((50 - p[1]) / 14, 0, 1)); const k = 1 + (HEAD_SIZE - 1) * clamp((46 - p[1]) / 6, 0, 1); return [Math.abs(q[0]) / k, 42 + (q[1] - 42) / k, q[2] / k]; })() : m;
  let d = HEADV.base(h);
  d = smin(d, ell([0, 27.4, 13.6], [1.4, 4.2, 1.9])(h), 3); d = smin(d, ell([13.1, 25, -1.6], [1.7, 4.6, 3])(h), 0.8);
  if (m[1] > 280) d = Math.min(d, blend(FOOT, turned(m, [28.4, 0, -4], 0.5), 1.4));
  if (posed && p[0] > 0) { if (p[0] > 60) d = Math.min(d, fist(FORE(p)).d); } else if (m[0] > 40 && m[1] > 140) d = Math.min(d, blend(HAND, m, 1));
  return d;
};

// ------------------------------------------------------------------- CHAMP
const noise = (a, b) => 0.5 + 0.28 * Math.sin(a * 0.071 + b * 0.31 + 1.3) + 0.22 * Math.sin(b * 0.53 - a * 0.043);
// Distance d'un point de la peau déroulée au bord d'une plaque (> 0 dedans)
function toPlate(m, phi, y, scale) {
  const D = RAD * scale; const w = phi - 360 * Math.round((phi - m.mid) / 360); const n = m.pts.length;
  let best = 1e9; let inside = false; let ink = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = (m.pts[j][0] - w) * D; const ay = m.pts[j][1] - y; const bx = (m.pts[i][0] - w) * D; const by = m.pts[i][1] - y;
    if (ay > 0 !== by > 0 && 0 < ((bx - ax) * -ay) / (by - ay) + ax) inside = !inside;
    if (m.open && Math.abs(m.pts[i][0]) < 1 && Math.abs(m.pts[j][0]) < 1) continue; // l'axe du corps n'est pas un bord
    const ex = bx - ax; const ey = by - ay; const t = clamp(-(ax * ex + ay * ey) / (ex * ex + ey * ey || 1), 0, 1);
    const fx = ax + ex * t; const fy = ay + ey * t; const d = Math.hypot(fx, fy);
    if (d < best) {
      best = d; const l = Math.hypot(ex, ey) || 1; const s = m.turn ??= Math.sign(m.pts.reduce((q, p, k) => { const r = m.pts[(k + 1) % n]; return q + p[0] * r[1] - r[0] * p[1]; }, 0));
      const down = (-ex / l) * s; const side = Math.abs(ey / l); // le dessous d'un muscle s'encre, le dessus non
      ink = clamp(0.05 + 0.8 * Math.max(0, down) + 0.3 * side - 0.4 * Math.max(0, -down), 0, 1) * (0.25 + 1.1 * noise(w + fx / D, y + fy));
    }
  }
  return { e: inside ? best : -best, ink: ink * 0.9 };
}
const JOIN = { torse: 2.2, bras: 2.6, fesse: 4, jambe: 7 };
// Volumes à l'endroit p : [volume, point ramené dans sa pose de repos, coupe]
const limbs = (p, m) => (posed && p[0] > 0
  ? [[T, m], [A, UPPER(p), (q) => q[1] - 112], [A, FORE(p), (q) => 102 - q[1]], [G, m], [L, m]]
  : [[T, m], [A, m], [G, m], [L, m]]);
function skin(V, p, base) {
  const f = V.frame(p); const phi = f.phi / RAD; let lift = 0; let near = null; let edge = 1e9; let ink = 0;
  for (const m of V.plates) {
    if (p[1] < m.ys[0] - 5 || p[1] > m.ys[1] + 5) continue;
    const r = toPlate(m, phi, p[1], f.scale);
    if (r.e > 0) { const t = Math.min(1, r.e / m.bevel); lift = Math.max(lift, m.high * (t < 0.85 ? t : t - ((t - 0.85) ** 2) / 0.3) + Math.min(1.2, r.e * 0.05)); }
    const a = Math.abs(r.e); if (a < edge + 0.35) ink = Math.max(a < edge - 0.35 ? 0 : ink, r.ink);
    if (a < edge) edge = a;
    if (!near || r.e > near.e) near = { e: r.e, m };
  }
  return { d: base - lift, near, edge, ink, phi, scale: f.scale };
}
function field(p, full) {
  const m = [Math.abs(p[0]), p[1], p[2]];
  let d = EXTRA(p, m); let top = d; let who = null; let at3 = m; let next = 1e9;
  for (const [V, q, trim] of limbs(p, m)) {
    const b = V.base(q); let s = { d: b };
    if (b < 5 && b > -4) s = skin(V, q, b);
    if (trim) s.d = Math.max(s.d, trim(q));
    if (full && s.d < top) { next = who ? top : 1e9; top = s.d; who = V; at3 = q; } else if (full) next = Math.min(next, s.d);
    d = smin(d, s.d, trim ? 4.5 : JOIN[V.name]);
  }
  d = Math.max(d, p[1] - 303);
  if (posed) {
    let c = cloth(m);
    if (c < 1e9 && m[0] < 41) c = smin(c, Math.max(d - 1.3, 121 - m[1], m[1] - 182), 2); // la peau ne traverse jamais le tissu
    if (c < d + 0.01) {
      if (!full) return c;
      let gap = Math.min(Math.abs(p[1] - 126), Math.abs(p[1] - 179.4)); let ink = gap < 3 ? 0.5 : 0;
      if (p[2] > 0) for (const [w, f] of FOLDS) for (let i = 0; i < f.length - 1; i++) { const a = [...f[i], 0]; const e = sub([...f[i + 1], 0], a); const v = sub([m[0], m[1], 0], a); const t = clamp(dot(v, e) / dot(e, e), 0, 1); const g = Math.hypot(...sub(v, mul(e, t))); if (g < gap) { gap = g; ink = w * Math.sin(Math.PI * clamp((i + t) / (f.length - 1), 0.03, 0.97)); } }
      return { d: c, part: CLOTH, gap, line: 9, ink, e: -9, seam: 9 };
    }
    d = Math.min(d, c);
  }
  if (!full) return d;
  if (!who) { const g = posed && p[0] > 60 ? fist(FORE(p)).gap : 9; return { d, part: 0, gap: g, line: 9, ink: g < 9 ? 0.75 : 0, e: -9 }; }
  const s = skin(who, at3, who.base(at3)); const n = s.near; let gap = s.edge; let { ink } = s; let line = 9;
  for (const k of who.strokes) {
    const w = s.phi - 360 * Math.round((s.phi - k.mid) / 360); const D = RAD * s.scale; const segs = k.pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const ax = (k.pts[i][0] - w) * D; const ay = k.pts[i][1] - at3[1]; const ex = (k.pts[i + 1][0] - k.pts[i][0]) * D; const ey = k.pts[i + 1][1] - k.pts[i][1];
      const t = clamp(-(ax * ex + ay * ey) / (ex * ex + ey * ey), 0, 1); const dd = Math.hypot(ax + ex * t, ay + ey * t); const u = (i + t) / segs;
      if (dd < line) { line = dd; if (dd < gap) ink = k.w * Math.sin(Math.PI * clamp(u, 0.02, 0.98)) ** 0.7; }
    }
  }
  const on = n && n.e > -0.6 ? n.m : null; const part = on ? (on.split && at3[1] > on.split[0] ? on.split[1] : on.part) : 'skin';
  return { d, part: PARTS.indexOf(part), gap: Math.min(gap, line), line, ink, V: who, m: n && n.m, e: n ? n.e : -9, seam: next - top };
}
// Distance au bord d'une plaque donnée, pour poser un point dessus
const edgeOf = (vol, plate_) => (p) => {
  const m = [Math.abs(p[0]), p[1], p[2]]; let best = null;
  for (const [V, q, trim] of limbs(p, m)) if (V === vol) { const b = Math.max(V.base(q), trim ? trim(q) : -9); if (!best || b < best.b) best = { b, q }; }
  const r = vol.frame(best.q); return toPlate(plate_, r.phi / RAD, best.q[1], r.scale).e;
};

// ---------------------------------------------------------------- MAILLAGE
const E = 0.3;
const slope = (f, p) => [0, 1, 2].map((a) => { const u = [...p]; const v = [...p]; u[a] += E; v[a] -= E; return (f(u) - f(v)) / (2 * E); });
const settle = (p, times, most) => { let N; for (let s = 0; s < times; s++) { const S = slope(field, p); const l2 = Math.max(0.2, dot(S, S)); N = norm(S); const d = clamp(field(p) / Math.sqrt(l2), -most, most); for (let a = 0; a < 3; a++) p[a] -= N[a] * d; } return N; };
// Un point brut du maillage → [x, y, z, normale x, y, z, trait, encre, creux, muscle, bord]
function finish(p, H) {
  if (posed && Math.abs(p[0]) < H * 0.45 && p[1] > 52 && p[1] < 118) p[0] = 0;
  const axis = p[0] === 0; let N = settle(p, 3, 0.7); if (axis) p[0] = 0;
  let f = field(p, true); let onEdge = false;
  const slide = (g, times, most) => { const q = [...p]; for (let s = 0; s < times; s++) { const S = slope(g, q); const t = sub(S, mul(N, dot(S, N))); const l2 = dot(t, t); if (l2 < 0.05) break; const k = clamp(g(q) / l2, -most, most); for (let a = 0; a < 3; a++) q[a] -= t[a] * k; settle(q, 1, 0.5); } return q; };
  // Rencontre de deux volumes (bras et torse, jambe et torse) : le même soin
  if (f.V && f.seam < 1.4 && f.seam < f.gap && !axis) {
    const g = (w) => field(w, true).seam ?? 9; const q = slide(g, 5, 0.6);
    if (g(q) < 0.3 && Math.hypot(...sub(q, p)) < H * 0.95) { p = q; f = { ...field(p, true), gap: 0 }; f.ink = p[1] < 138 && p[1] > 122 ? 0 : 0.62 * noise(p[0] * 9, p[1] * 1.4); onEdge = true; }
  }
  // Un point proche d'un bord de muscle y est posé exactement : couleur et encre restent nettes
  if (!onEdge && f.V && f.gap < H * 0.75) {
    const free = f.line < Math.abs(f.e); const g = free ? (q) => field(q, true).line ?? 9 : edgeOf(f.V, f.m); const q = slide(g, 4, 0.8);
    if (Math.abs(g(q)) < 0.2 && Math.hypot(...sub(q, p)) < H * 0.95) { if (axis) q[0] = 0; p = q; f = { ...field(p, true), gap: 0 }; onEdge = !free; }
  }
  // Pente prise un peu plus large : des méplats sans grain
  N = norm([0, 1, 2].map((a) => { const u = [...p]; const v = [...p]; u[a] += 0.8; v[a] -= 0.8; return field(u) - field(v); })); if (axis) N = norm([0, N[1], N[2]]);
  let ao = 0; for (const h of [2, 4, 7]) ao += Math.max(0, h - field(add(p, mul(N, h)))) / h; // creux et parties cachées
  return [...p, ...N, f.gap ?? 9, f.ink, ao / 3, f.part, onEdge ? 1 : 0];
}
const WIDE = 11;

if (!isMainThread && workerData && workerData.sculpt) {
  parentPort.on('message', ({ id, pose, H, o, n, i0, i1, pts }) => {
    posed = pose; let out;
    if (pts) { out = new Float32Array((pts.length / 3) * WIDE); for (let i = 0; i < pts.length; i += 3) out.set(finish([pts[i], pts[i + 1], pts[i + 2]], H), (i / 3) * WIDE); } else {
      out = new Float32Array((i1 - i0) * (n[1] + 1) * (n[2] + 1)); let c = 0;
      for (let i = i0; i < i1; i++) for (let j = 0; j <= n[1]; j++) for (let k = 0; k <= n[2]; k++) { const y = o[1] + j * H; out[c++] = pose && o[0] + i * H > 62 && (y < 78 || y > 126) ? 9 : field([o[0] + i * H, y, o[2] + k * H]); }
    }
    parentPort.postMessage({ id, out }, [out.buffer]);
  });
}
// Le calcul est réparti sur les coeurs, en en laissant deux au reste de l'ordinateur
async function share(jobs) {
  const res = []; let next = 0;
  await Promise.all(Array.from({ length: clamp(os.cpus().length - 2, 1, 6) }, () => new Promise((ok, ko) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { sculpt: true } });
    const go = () => { if (next < jobs.length) w.postMessage({ id: next, ...jobs[next++] }); else w.terminate().then(ok); };
    w.on('message', ({ id, out }) => { res[id] = out; go(); }); w.on('error', ko); go();
  })));
  return res;
}

// Maillage : { v: Float32Array (WIDE nombres par point), tri }. Sans pose, seule la moitié x >= 0.
export async function sculpt({ H = 1.2, pose = false } = {}) {
  const o = [pose ? -(Math.round(30 / H) + 0.5) * H : -0.5 * H, pose ? -12 : -1, -24]; const n = [Math.ceil((pose ? 142 : 66) / H), Math.ceil((pose ? 317 : 306) / H), Math.ceil((pose ? 72 : 50) / H)];
  const grid = await share(Array.from({ length: Math.ceil((n[0] + 1) / 4) }, (_, s) => ({ pose, H, o, n, i0: s * 4, i1: Math.min(n[0] + 1, s * 4 + 4) })));
  const layer = (n[1] + 1) * (n[2] + 1); const val = (i, j, k) => grid[i >> 2][(i & 3) * layer + j * (n[2] + 1) + k];
  const key = (i, j, k) => (i * (n[1] + 1) + j) * (n[2] + 1) + k; const cell = new Map(); const pts = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const c = []; let neg = 0;
    for (let q = 0; q < 8; q++) { const v = val(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2)); c.push(v); if (v < 0) neg++; }
    if (!neg || neg === 8) continue;
    const s = [0, 0, 0]; let q = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit; if (b === a || (c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]);
      s[0] += (a & 1) + (bit === 1 ? t : 0); s[1] += ((a >> 1) & 1) + (bit === 2 ? t : 0); s[2] += (a >> 2) + (bit === 4 ? t : 0); q++;
    }
    cell.set(key(i, j, k), pts.length / 3);
    pts.push(i || pose ? o[0] + (i + s[0] / q) * H : 0, o[1] + (j + s[1] / q) * H, o[2] + (k + s[2] / q) * H);
  }
  const tri = [];
  const quad = (a, b, c, d, flip) => { if ([a, b, c, d].some((q) => q === undefined)) return; tri.push(...(flip ? [a, b, c, a, c, d] : [a, c, b, a, d, c])); };
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const v = val(i, j, k) < 0; const g = (x, y, z) => cell.get(key(x, y, z));
    if (i + pose && j && k && v !== (val(i + 1, j, k) < 0)) quad(g(i, j - 1, k - 1), g(i, j, k - 1), g(i, j, k), g(i, j - 1, k), !v);
    if (i && k && v !== (val(i, j + 1, k) < 0)) quad(g(i - 1, j, k - 1), g(i - 1, j, k), g(i, j, k), g(i, j, k - 1), !v);
    if (i && j && v !== (val(i, j, k + 1) < 0)) quad(g(i - 1, j - 1, k), g(i, j - 1, k), g(i, j, k), g(i - 1, j, k), !v);
  }
  const parts = await share(Array.from({ length: Math.ceil(pts.length / 1500) }, (_, s) => ({ pose, H, pts: new Float64Array(pts.slice(s * 1500, s * 1500 + 1500)) })));
  const v = new Float32Array((pts.length / 3) * WIDE); let at = 0; for (const p of parts) { v.set(p, at); at += p.length; }
  // Normales lissées avec les voisines : le passage de la lumière à l'ombre est net, sans dents
  const count = v.length / WIDE; let nor = Array.from({ length: count }, (_, i) => [...v.subarray(i * WIDE + 3, i * WIDE + 6)]);
  for (let s = 0; s < Math.round(3.6 / H); s++) {
    const sum = nor.map((q) => mul(q, 2));
    for (let i = 0; i < tri.length; i += 3) for (let a = 0; a < 3; a++) { const t = sum[tri[i + a]]; const q = nor[tri[i + ((a + 1) % 3)]]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; }
    nor = sum.map((q, i) => norm(v[i * WIDE] === 0 ? [0, q[1], q[2]] : q));
  }
  nor.forEach((q, i) => v.set(q, i * WIDE + 3));
  return { v, tri, count };
}
export { WIDE, HEAD_TURN, HEAD_SIZE, CLOTH };

if (isMainThread && process.argv[1] && import.meta.url.endsWith('/corps3d.mjs') && process.argv[1].endsWith('corps3d.mjs')) {
  const { v, tri, count } = await sculpt();
  if (count > 32767) throw new Error(`trop de points : ${count}`); // le miroir double, indices sur 16 bits
  const out = Buffer.alloc(8 + count * STRIDE + tri.length * 2); const R = (x, a, b) => clamp(Math.round(x), a, b);
  out.writeUInt32LE(count, 0); out.writeUInt32LE(tri.length, 4);
  for (let i = 0; i < count; i++) {
    const q = v.subarray(i * WIDE, i * WIDE + WIDE); const o = 8 + i * STRIDE;
    for (let a = 0; a < 3; a++) { out.writeInt16LE(R(q[a] * 100, -32767, 32767), o + a * 2); out.writeInt8(R(q[3 + a] * 127, -127, 127), o + 6 + a); }
    out.writeUInt8(R(q[6] * 60, 0, 255), o + 9); out.writeUInt8(R(q[7] * 200, 0, 255), o + 10); out.writeUInt8(R(q[8] * 255, 0, 255), o + 11); out.writeUInt8(q[9] + q[10] * 128, o + 12);
  }
  tri.forEach((x, i) => out.writeUInt16LE(x, 8 + count * STRIDE + i * 2));
  fs.writeFileSync(new URL('../assets/corps.bin', import.meta.url), out);
  console.log(`${count} points, ${tri.length / 3} triangles, ${Math.round(out.length / 1024)} Ko`);
}
