// Sculpte le corps 3D et l'écrit dans assets/corps.bin : node outils/corps3d.mjs
//
// Une silhouette (torse, bras, fesse, jambe : des profils empilés en hauteur),
// puis chaque muscle est une plaque découpée dans sa peau déroulée : un méplat
// et un biseau, qui donnent deux tons francs à la lumière. L'encre suit les
// plis. Repère : hauteur 0 à 306 vers le bas, x depuis l'axe, z vers l'avant.
// Seule la moitié x >= 0 est écrite, utils/body3d.js fait le miroir.
import fs from 'node:fs';
import { PARTS, STRIDE } from '../utils/body3d.js';

const H = 1.2; // finesse du maillage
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
  [30, 0, 0, 8.6, 6, 9], [40, 0, -1, 8.8, 6.4, 8.6], [46, 0, -2, 9.4, 7, 8.4], [50, 0, -2.4, 12, 7.4, 9], [54, 0, -2.6, 17.4, 8.8, 10], [58, 0, -2.6, 24.4, 10.8, 11],
  [62, 0, -2.4, 30.4, 12.6, 11.8], [68, 0, -2, 34, 14.4, 12.6], [76, 0, -2, 35.6, 15.8, 13.2], [84, 0, -2, 35, 15.4, 13.2], [92, 0, -2, 33, 14, 12.2], [100, 0, -1.6, 30, 12.8, 10.8],
  [108, 0, -1.2, 27, 11.8, 9.4], [116, 0, -1, 25.4, 11.2, 8.6], [124, 0, -1, 27, 11, 8.8], [132, 0, -1, 29.6, 10.8, 10], [140, 0, -1, 31, 10.4, 11.4], [148, 0, -1, 27, 9.8, 11], [156, 0, -1, 18, 8.4, 9], [163, 0, -1, 7, 5, 6], [166, 0, -1, 1, 1, 1],
], 2.35);
const A = volume('bras', [
  [56.6, 37, -1.5, 0.4, 0.4, 0.4], [57.6, 37.4, -1.5, 4.2, 4.4, 4.4], [60, 38.4, -1.5, 7.6, 8, 8], [65, 40.4, -1.5, 10.6, 11, 11], [72, 42.4, -1.5, 11.6, 12, 12], [80, 44, -1.4, 10.6, 10.8, 11], [88, 45, -1.2, 8.8, 9.6, 9.8],
  [97, 46.8, -1, 8.4, 9.6, 9.2], [105, 48.4, -0.8, 7.6, 8.2, 7.8], [110, 49.4, -0.6, 7.4, 7.2, 7.2], [116, 50.4, 0, 8.6, 7.4, 7.2], [123, 51, 1, 8.8, 7.2, 7], [131, 51.6, 2.2, 7.6, 6.2, 6], [141, 52, 3.6, 5.6, 4.6, 4.6], [149, 52, 4.8, 4.5, 3.6, 3.6], [155, 51.8, 5.6, 4.6, 3, 3],
], 2.1);
const G = volume('fesse', [[127, 13, -6, 1, 1, 1], [130, 13, -6, 8, 5, 5.4], [136, 13.6, -6.4, 13, 8, 9], [145, 14.4, -6.8, 15.4, 9, 11.4], [154, 14.8, -6.6, 15.2, 9, 12], [161, 15, -6, 13, 8, 10], [166, 15, -5, 8, 6, 6], [169, 15, -4, 1, 1, 1]], 2.1);
const L = volume('jambe', [
  [130, 20, -1, 6, 6, 5], [136, 20, -1, 11.4, 10, 9], [144, 20, -1, 14.6, 13.4, 12], [154, 20.4, -0.6, 15.8, 15, 13.6], [166, 21, 0, 15.8, 15.2, 14.2], [178, 22.2, 0.2, 15.2, 14.2, 13.6], [190, 24, 0.4, 13.2, 12.8, 12], [200, 25.4, 0.4, 11.2, 11.4, 10.4],
  [208, 26.4, 0.4, 9.9, 10.8, 9.2], [215, 27, 0, 9.4, 10, 9], [222, 27.6, -1, 10, 9.6, 10.2], [231, 28.4, -1.8, 11, 9.6, 12], [241, 29.2, -2, 10.4, 9.2, 11.4], [252, 30.2, -2, 8.2, 8, 9], [264, 31.2, -2, 6.2, 6.6, 6.8], [276, 32, -2.4, 5.2, 5.6, 6], [286, 32.4, -2.8, 5.3, 6, 6.2], [296, 32.6, -3, 5.4, 6.4, 6],
], 2.15);

// ----------------------------------------------------------------- MUSCLES
// Point : [degrés, y], ou F(x, y) vu de face, B(x, y) vu de dos (torse seul).
const F = (x, y) => [T.angle(x, y), y]; const B = (x, y) => [T.angle(x, y, true), y];
const plate = (V, part, pts, high = 2, bevel = 3.4, o = {}) => V.plates.push({ part, high, bevel, ...o, pts, mid: pts.reduce((s, p) => s + p[0], 0) / pts.length, ys: [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))] });
const stroke = (V, w, pts) => V.strokes.push({ w, pts, mid: pts.reduce((s, p) => s + p[0], 0) / pts.length });

plate(T, 'upperChest', [F(0.8, 57), F(9, 55.8), F(24, 55.4), F(30.4, 59.4), F(33.4, 69), F(33.8, 78), F(27, 85.6), F(14.6, 89.6), F(5, 87.4), F(0.8, 82)], 4.2, 6, { split: [69, 'lowerChest'] });
plate(T, 'abs', [F(0.7, 89), F(5.6, 90.6), F(12.6, 90.4), F(15.4, 93), F(13.8, 99.2), F(0.7, 98)], 1.8, 2.5);
plate(T, 'abs', [F(0.7, 98.8), F(13.6, 100), F(15.2, 103.6), F(13.8, 110), F(0.7, 109)], 1.8, 2.5);
plate(T, 'abs', [F(0.7, 109.8), F(13.6, 110.8), F(14.8, 114.6), F(12.8, 121), F(0.7, 120.4)], 1.8, 2.5);
plate(T, 'abs', [F(0.05, 121.6), F(12.4, 122), F(13.6, 130), F(11.4, 141), F(6.6, 151), F(0.05, 156)], 1.5, 3.2, { mid: 0, open: true });
plate(T, 'obliques', [F(16.4, 91.6), F(23, 88), F(29.6, 86.6), F(27, 92), F(18, 96.4)], 1.7, 2);
plate(T, 'obliques', [F(16.8, 98.4), F(24, 94.6), F(29, 93.6), F(26, 99), F(17.6, 103.4)], 1.7, 2);
plate(T, 'obliques', [F(16.8, 105.6), F(23, 101.8), F(27, 101), F(24.6, 106), F(17.4, 110.4)], 1.7, 2);
plate(T, 'obliques', [F(16.2, 113), F(22.6, 109), [72, 106.4], [104, 111], [110, 124], [98, 133], [70, 134], F(19, 138.6), F(14.8, 133), F(15.6, 121)], 1.3, 5);
plate(T, 'traps', [F(8.8, 45), F(10.6, 49.4), F(17, 53.4), F(26, 57.2), F(19, 54.9), F(9, 54.8), F(5.6, 54)], 1, 2);
plate(T, 'traps', [B(0.6, 41), B(7, 42), [96, 47], [92, 53], [93, 58.4], B(30, 62.4), B(20.6, 67.6), B(12.4, 79.6), B(7, 94), B(0.6, 109)], 2.2, 4);
plate(T, 'rhomboids', [B(13, 80.4), B(21, 68.4), B(31.6, 63.8), B(33.6, 71), B(31, 80.6), B(23, 87), B(13.4, 90.4), B(8.4, 93.4)], 2.4, 4.4);
plate(T, 'lats', [[74, 82], [98, 77], B(31.4, 81.6), B(23.4, 88), B(13.6, 91.6), B(8, 95.4), B(4.2, 111.4), B(8, 118.4), B(17, 116), [112, 109], [84, 104], [76, 93]], 2.6, 5);
plate(T, 'lowerback', [B(0.6, 111), B(3.6, 112.4), B(7.4, 119.8), B(9.4, 128), B(6.6, 138), B(0.6, 145)], 1.8, 3);
plate(T, 'skin', [F(1.6, 56.4), F(4.4, 55.4), F(8.6, 44), F(8.2, 37), F(6, 40)], 1.3, 1.8); // cou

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
stroke(T, 0.62, [[0, 57], [0, 66], [0, 76], [0, 88]]); stroke(T, 0.5, [[0, 88], [0, 100], [0, 121]]);
stroke(T, 0.75, [[180, 60], [180, 84], [180, 108]]); stroke(T, 0.7, [[180, 110], [180, 128], [180, 146]]);
stroke(T, 0.75, [F(27.4, 135), F(21, 141.6), F(13, 149), F(5, 157)]); // pli de l'aine
stroke(T, 0.55, [F(33, 74), F(28, 73), F(23.6, 75.6)]);
stroke(T, 0.5, [F(0.4, 47), F(1.4, 52), F(0.6, 55.6)]);
stroke(A, 0.5, [[60, 60], [66, 70], [72, 80]]); stroke(A, 0.5, [[100, 60], [98, 72], [92, 84]]);
stroke(A, 0.5, [[-8, 95], [0, 103], [-4, 111]]); stroke(A, 0.45, [[-20, 124], [-12, 134], [-2, 146]]); stroke(A, 0.45, [[112, 119], [110, 130], [98, 143]]);
stroke(L, 0.7, [[62, 156], [66, 174], [54, 192]]); stroke(L, 0.5, [[10, 156], [13, 172], [9, 188]]); stroke(L, 0.5, [[-58, 158], [-50, 170], [-60, 182]]);
stroke(L, 0.5, [[-28, 208], [-20, 216], [-16, 224]]); stroke(L, 0.5, [[30, 206], [28, 214], [16, 223]]);
stroke(L, 0.5, [[142, 176], [146, 190], [138, 204]]); stroke(L, 0.5, [[220, 176], [222, 190], [226, 204]]);

// ------------------------------------------------- TÊTE, MAINS, PIEDS (sans muscle)
const HEADV = volume('tete', [[0.6, 0, -1, 0.4, 0.4, 0.4], [2, 0, -1, 6, 6.6, 7], [6, 0, -1, 10.2, 11.4, 12.4], [12, 0, -1, 12.2, 14.4, 15.4], [19, 0, -1, 12.6, 15.4, 16], [26, 0, -1, 12, 15.4, 13.6], [32, 0, 0, 10.8, 14.4, 9], [37, 0, 2, 8.8, 12.4, 6.4], [41, 0, 5, 6, 9.4, 5.4], [43.6, 0, 7, 3, 5.6, 4], [44.4, 0, 7.6, 0.4, 0.4, 0.4]], 2.5);
const turned = (p, c, a) => { const x = p[0] - c[0]; const z = p[2] - c[2]; return [c[0] + x * Math.cos(a) - z * Math.sin(a), p[1], c[2] + x * Math.sin(a) + z * Math.cos(a)]; };
const FOOT = [cap([32.6, 290, -4], [32.6, 297.4, -7.4], 4.8, 4.8), cap([32.6, 291, 0], [33.4, 299, 13], 5, 3.4), cap([30.6, 298.6, 4], [30.4, 299.6, 13], 3.4, 2.9), cap([35.4, 299, 0], [36.6, 300, 11], 3.2, 2.6),
  ...[0, 1, 2, 3, 4].map((i) => cap([30 + i * 2.05, 300, 13.4 - i * 1.1], [29.8 + i * 2.2, 301, 18.6 - i * 1.6], i ? 1.5 : 2.2, i ? 1.3 : 1.9))];
const HAND = [cap([51.6, 152, 5.6], [51, 161, 7], 3.2, 3.6), cap([51.4, 156, 4], [50.8, 164.4, 3.6], 2.6, 2.4), cap([51.2, 156, 8.6], [50.6, 164.4, 10.4], 2.4, 2.4),
  ...[11, 8.3, 5.6, 3.2].flatMap((z, i) => { const l = [15, 17, 16, 12.6][i]; return [cap([50.8, 163.6, z], [50, 163.6 + l * 0.5, z + 0.4], 1.75, 1.6), cap([50, 163.6 + l * 0.5, z + 0.4], [47.4, 163.6 + l, z + 0.6], 1.6, 1.2)]; }),
  cap([50.6, 154, 9], [48.4, 162, 13.4], 2.3, 2), cap([48.4, 162, 13.4], [46.6, 169.4, 14.4], 1.9, 1.4)];
const EXTRA = (p) => {
  let d = HEADV.base(p);
  d = smin(d, ell([0, 27.4, 13.6], [1.4, 4.2, 1.9])(p), 3); d = smin(d, ell([12.4, 25, -1.6], [1.7, 4.6, 3])(p), 0.8);
  if (p[1] > 280) { const q = turned(p, [32.6, 0, -4], 0.3); for (const f of FOOT) d = smin(d, f(q), 1.4); }
  if (p[0] > 40 && p[1] > 140) for (const f of HAND) d = smin(d, f(p), 1);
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
const VOL = [T, A, G, L];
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
const JOIN = { torse: 2.2, bras: 2.6, fesse: 4, jambe: 7 };
function field(p, full) {
  const m = [Math.abs(p[0]), p[1], p[2]];
  let d = EXTRA(m); let top = d; let who = null; let next = 1e9;
  for (const V of VOL) {
    const b = V.base(m); let s = { d: b };
    if (b < 5 && b > -4) s = skin(V, m, b);
    if (full && s.d < top) { next = who ? top : 1e9; top = s.d; who = V; } else if (full) next = Math.min(next, s.d);
    d = smin(d, s.d, JOIN[V.name]);
  }
  d = Math.max(d, p[1] - 303);
  if (!full) return d;
  if (!who) return { d, part: 0, edge: 9, ink: 0, e: -9 };
  const s = skin(who, m, who.base(m)); const n = s.near; let gap = s.edge; let { ink } = s; let line = 9;
  for (const k of who.strokes) {
    const w = s.phi - 360 * Math.round((s.phi - k.mid) / 360); const D = RAD * s.scale; const segs = k.pts.length - 1;
    for (let i = 0; i < segs; i++) {
      const ax = (k.pts[i][0] - w) * D; const ay = k.pts[i][1] - m[1]; const ex = (k.pts[i + 1][0] - k.pts[i][0]) * D; const ey = k.pts[i + 1][1] - k.pts[i][1];
      const t = clamp(-(ax * ex + ay * ey) / (ex * ex + ey * ey), 0, 1); const dd = Math.hypot(ax + ex * t, ay + ey * t); const u = (i + t) / segs;
      if (dd < line) { line = dd; if (dd < gap) ink = k.w * Math.sin(Math.PI * clamp(u, 0.02, 0.98)) ** 0.7; }
    }
  }
  const on = n && n.e > -0.6 ? n.m : null; const part = on ? (on.split && m[1] > on.split[0] ? on.split[1] : on.part) : 'skin';
  return { d, part: PARTS.indexOf(part), gap: Math.min(gap, line), line, ink, V: who, m: n && n.m, e: n ? n.e : -9, seam: next - top };
}

// ---------------------------------------------------------------- MAILLAGE
const NX = Math.ceil(66 / H); const NY = Math.ceil(306 / H); const NZ = Math.ceil(50 / H); const Y0 = -1; const Z0 = -24;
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

const E = 0.3;
const slope = (f, p) => [0, 1, 2].map((a) => { const u = [...p]; const v = [...p]; u[a] += E; v[a] -= E; return (f(u) - f(v)) / (2 * E); });
const settle = (p, times, most) => { let N; for (let s = 0; s < times; s++) { const S = slope(field, p); const l2 = Math.max(0.2, dot(S, S)); N = norm(S); const d = clamp(field(p) / Math.sqrt(l2), -most, most); for (let a = 0; a < 3; a++) p[a] -= N[a] * d; } return N; };
const out = Buffer.alloc(8 + pts.length * STRIDE + tri.length * 2);
out.writeUInt32LE(pts.length, 0); out.writeUInt32LE(tri.length, 4);
const R = (v, a, b) => clamp(Math.round(v), a, b);
pts.forEach((p, n) => {
  const axis = p[0] === 0; let N = settle(p, 3, 0.7); if (axis) p[0] = 0;
  let f = field(p, true); let onEdge = false;
  // Rencontre de deux volumes (bras et torse, jambe et torse) : le même soin
  if (f.V && f.seam < 1.4 && f.seam < f.gap) {
    const q = [...p]; const g = (w) => field(w, true).seam;
    for (let s = 0; s < 5; s++) { const S = slope(g, q); const t = sub(S, mul(N, dot(S, N))); const l2 = dot(t, t); if (l2 < 0.05) break; const k = clamp(g(q) / l2, -0.6, 0.6); for (let a = 0; a < 3; a++) q[a] -= t[a] * k; settle(q, 1, 0.5); }
    if (g(q) < 0.3 && Math.hypot(...sub(q, p)) < H * 0.95 && !axis) { for (let a = 0; a < 3; a++) p[a] = q[a]; f = { ...field(p, true), gap: 0 }; f.ink = p[1] < 138 && p[1] > 122 ? 0 : 0.62 * noise(p[0] * 9, p[1] * 1.4); onEdge = true; }
  }
  // Un point proche d'un bord de muscle y est posé exactement : couleur et encre restent nettes
  if (!onEdge && f.V && f.gap < H * 0.75) {
    const free = f.line < Math.abs(f.e); const { V: vol, m } = f;
    const g = free ? (q) => field(q, true).line : (q) => { const w = [Math.abs(q[0]), q[1], q[2]]; const r = vol.frame(w); return toPlate(m, r.phi / RAD, q[1], r.scale).e; };
    const q = [...p];
    for (let s = 0; s < 4; s++) {
      const S = slope(g, q); const t = sub(S, mul(N, dot(S, N))); const l2 = dot(t, t); if (l2 < 0.05) break;
      const k = clamp(g(q) / l2, -0.8, 0.8); for (let a = 0; a < 3; a++) q[a] -= t[a] * k; settle(q, 1, 0.5);
    }
    if (Math.abs(g(q)) < 0.2 && Math.hypot(...sub(q, p)) < H * 0.95) { if (axis) q[0] = 0; for (let a = 0; a < 3; a++) p[a] = q[a]; f = { ...field(p, true), gap: 0 }; onEdge = !free; }
  }
  // Pente prise un peu plus large : des méplats sans grain
  N = norm([0, 1, 2].map((a) => { const u = [...p]; const v = [...p]; u[a] += 0.8; v[a] -= 0.8; return field(u) - field(v); })); if (axis) N = norm([0, N[1], N[2]]);
  let ao = 0; for (const h of [2, 4, 7]) ao += Math.max(0, h - field(add(p, mul(N, h)))) / h; // creux et parties cachées
  const o = 8 + n * STRIDE;
  p.forEach((v, a) => out.writeInt16LE(R(v * 100, -32767, 32767), o + a * 2));
  N.forEach((v, a) => out.writeInt8(R(v * 127, -127, 127), o + 6 + a));
  out.writeUInt8(R((f.gap ?? 9) * 60, 0, 255), o + 9); out.writeUInt8(R(f.ink * 200, 0, 255), o + 10); out.writeUInt8(R((ao / 3) * 255, 0, 255), o + 11);
  out.writeUInt8(f.part + (onEdge ? 128 : 0), o + 12);
});
// Normales lissées avec les voisines : le passage de la lumière à l'ombre est net, sans dents
let nor = pts.map((_, n) => [0, 1, 2].map((a) => out.readInt8(8 + n * STRIDE + 6 + a)));
for (let s = 0; s < 3; s++) {
  const sum = nor.map((v) => mul(v, 2));
  for (let i = 0; i < tri.length; i += 3) for (let a = 0; a < 3; a++) { const t = sum[tri[i + a]]; const o = nor[tri[i + ((a + 1) % 3)]]; t[0] += o[0]; t[1] += o[1]; t[2] += o[2]; }
  nor = sum.map((v, n) => mul(norm(pts[n][0] === 0 ? [0, v[1], v[2]] : v), 127));
}
nor.forEach((v, n) => v.forEach((c, a) => out.writeInt8(R(c, -127, 127), 8 + n * STRIDE + 6 + a)));
tri.forEach((v, n) => out.writeUInt16LE(v, 8 + pts.length * STRIDE + n * 2));
fs.writeFileSync(new URL('../assets/corps.bin', import.meta.url), out);
console.log(`${pts.length} points, ${tri.length / 3} triangles, ${Math.round(out.length / 1024)} Ko`);
