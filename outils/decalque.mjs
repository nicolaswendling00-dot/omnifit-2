// Décalque le corps 3D en dessins vectoriels : node outils/decalque.mjs
// (ou un seul : f, b, home). Écrit utils/bodyTrace.js : la face, le dos et la pose de l'accueil. Tous les
// corps à plat de l'appli sortent donc du même modèle que celui de Progression.
// Lumière, seuils et cheveux : les mêmes que dans le shader de utils/body3d.js.
import fs from 'node:fs';
import { PARTS } from '../utils/body3d.js';
import { sculpt, WIDE, HEAD_TURN, HEAD_SIZE, CLOTH } from './corps3d.mjs';

const K = 8; // points par unité
const TOP = 12; // marge en haut
const LIGHT = (() => { const v = [0.44, 0.48, 0.76]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Image du modèle : un champ par calque, > 0 à l'intérieur
function shoot({ v, tri, count }, { yaw, x0, x1, y1, mirror, posed }) {
  const W = Math.round((x1 - x0) * K); const HH = Math.round((y1 + TOP + 1) * K); const size = W * HH;
  const z = new Float32Array(size).fill(-1e9); const sun = new Float32Array(size).fill(NaN); const ink = new Float32Array(size).fill(-1); const part = new Uint8Array(size).fill(255);
  const hair = new Float32Array(size).fill(-1); const fade = new Float32Array(size).fill(-1);
  const c = Math.cos(yaw); const s = Math.sin(yaw);
  for (const m of mirror ? [1, -1] : [1]) {
    const P = new Float32Array(count * 3); const L = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const o = i * WIDE; const x = v[o] * m; const nx = v[o + 3] * m; const zz = v[o + 2];
      P[i * 3] = (x * c + zz * s - x0) * K; P[i * 3 + 1] = (v[o + 1] + TOP) * K; P[i * 3 + 2] = zz * c - x * s;
      const X = nx * c + v[o + 5] * s; const Z = v[o + 5] * c - nx * s;
      L[i] = X * LIGHT[0] - v[o + 4] * LIGHT[1] + Z * LIGHT[2] - v[o + 8] * 0.45 + 0.45 * step(41, 35, v[o + 1]) * step(1, 7, zz);
    }
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, d] = [tri[t], tri[t + 1], tri[t + 2]]; const [ax, ay, bx, by, dx, dy] = [P[a * 3], P[a * 3 + 1], P[b * 3], P[b * 3 + 1], P[d * 3], P[d * 3 + 1]];
      const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax); if (Math.abs(area) < 1e-6 || area * m > 0) continue;
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, dy))); y <= Math.min(HH - 1, Math.max(ay, by, dy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, dx))); x <= Math.min(W - 1, Math.max(ax, bx, dx)); x++) {
        const w1 = ((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / area; const w2 = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area; const w0 = 1 - w1 - w2;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const q = y * W + x; const deep = w0 * P[a * 3 + 2] + w1 * P[b * 3 + 2] + w2 * P[d * 3 + 2]; if (deep <= z[q]) continue; z[q] = deep;
        const mix = (k) => w0 * v[a * WIDE + k] + w1 * v[b * WIDE + k] + w2 * v[d * WIDE + k];
        sun[q] = w0 * L[a] + w1 * L[b] + w2 * L[d] - 0.61;
        const wide = mix(7) * 0.255 * 200 / 51 * (sun[q] > 0 ? 0.66 : 1); ink[q] = Math.min(wide - mix(6), (wide - 0.2) * 3);
        // Le muscle du triangle est celui de ses points qui ne sont pas sur un contour
        const free = [[a, w0], [b, w1], [d, w2]].filter(([i]) => !v[i * WIDE + 10]).sort((l, r) => r[1] - l[1])[0]; part[q] = v[(free ? free[0] : a) * WIDE + 9];
        if (posed && Math.abs(mix(0)) < 42) { const Y = mix(1); if (Y > 121.2 && Y < 182.3) part[q] = CLOTH; else if (part[q] === CLOTH) part[q] = 0; }
        let hx = mix(0) * m; let Y = mix(1); let Z = mix(2);
        if (posed && Y < 45) { const A = HEAD_TURN * Math.min(1, (50 - Y) / 14); const e = Z + 2; Z = -2 + hx * Math.sin(A) + e * Math.cos(A); hx = (hx * Math.cos(A) - e * Math.sin(A)) / HEAD_SIZE; Z /= HEAD_SIZE; Y = 42 + (Y - 42) / HEAD_SIZE; }
        const edge = Z > 7.5 ? 11 - Math.abs(hx) * 0.08 : Z > 0.5 ? 18.5 : 18.5 + Math.min(9, (0.5 - Z) * 0.75);
        if (Math.abs(hx) < 13.9 && Y < 32) { hair[q] = Math.min(edge - Y, 1); fade[q] = Math.min(hair[q], Y - 11.5); }
      }
    }
  }
  return { W, HH, sun, ink, part, hair, fade, z };
}

// Contours d'un champ (marching squares), allégés, en coordonnées du dessin
function trace(f, W, HH, { x0, tol = 0.1, least = 0.5 }) {
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= HH ? -1 : f[y * W + x]); const next = new Map();
  const cut = (x, y, side) => { // milieu exact d'un côté de case
    const [a, b, c, d] = [[x, y, x + 1, y], [x + 1, y, x + 1, y + 1], [x, y + 1, x + 1, y + 1], [x, y, x, y + 1]][side]; const u = at(a, b); const w = at(c, d); const t = u / (u - w);
    return { key: side === 0 ? `${x},${y},h` : side === 2 ? `${x},${y + 1},h` : side === 3 ? `${x},${y},v` : `${x + 1},${y},v`, p: [a + (c - a) * t, b + (d - b) * t] };
  };
  const CASES = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
  for (let y = -1; y < HH; y++) for (let x = -1; x < W; x++) {
    const n = (at(x, y) > 0 ? 1 : 0) | (at(x + 1, y) > 0 ? 2 : 0) | (at(x + 1, y + 1) > 0 ? 4 : 0) | (at(x, y + 1) > 0 ? 8 : 0);
    for (const [i, o] of CASES[n] || []) { const a = cut(x, y, i); const b = cut(x, y, o); next.set(a.key, { p: a.p, to: b.key }); }
  }
  const thin = (p) => { // Douglas et Peucker
    if (p.length < 3) return p; const [a, b] = [p[0], p.at(-1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); let far = 0; let at_ = 0;
    for (let i = 1; i < p.length - 1; i++) { const d = l < 1e-6 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l; if (d > far) { far = d; at_ = i; } }
    return far > tol * K ? [...thin(p.slice(0, at_ + 1)).slice(0, -1), ...thin(p.slice(at_))] : [a, b];
  };
  let d = '';
  for (const first of next.keys()) {
    const loop = []; let k = first; while (next.has(k)) { const e = next.get(k); next.delete(k); loop.push(e.p); k = e.to; }
    let area = 0; loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; area += p[0] * q[1] - q[0] * p[1]; });
    if (loop.length < 4 || Math.abs(area) / 2 / K / K < least) continue;
    const half = loop.length >> 1; const p = [...thin(loop.slice(0, half + 1)).slice(0, -1), ...thin([...loop.slice(half), loop[0]]).slice(0, -1)]; if (p.length < 3) continue;
    // Écrit en décalages au dixième : trois fois plus court
    let [px, py] = [0, 0]; d += p.map((q, i) => { const X = Math.round((q[0] / K + x0 + 60) * 10); const Y = Math.round((q[1] / K - TOP) * 10); const o = i ? `${(X - px) / 10} ${(Y - py) / 10}` : `M${X / 10} ${Y / 10}l`; px = X; py = Y; return o; }).join(' ').replace('l ', 'l').replace(/ -/g, '-') + 'z';
  }
  return d;
}
const blur = (m, W, HH, r) => { let a = m; for (const [dx, dy] of [[1, 0], [0, 1]]) { const b = new Float32Array(a.length); for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { let s = 0; for (let i = -r; i <= r; i++) { const X = Math.max(0, Math.min(W - 1, x + i * dx)); const Y = Math.max(0, Math.min(HH - 1, y + i * dy)); s += a[Y * W + X]; } b[y * W + x] = s / (2 * r + 1); } a = b; } return a; };
const mask = (f, W, HH, test) => blur(Float32Array.from(f, (x) => (test(x) ? 0.5 : -0.5)), W, HH, 2);
// Les bords du corps débordent un peu : le découpage se fait à la silhouette
const spread = (f, W, HH, n) => { let a = f; for (let s = 0; s < n; s++) { const b = Float32Array.from(a); for (let y = 1; y < HH - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (Number.isNaN(a[i])) for (const j of [i - 1, i + 1, i - W, i + W]) if (!Number.isNaN(a[j])) { b[i] = a[j]; break; } } a = b; } return a.map((x) => (Number.isNaN(x) ? 1 : x)); };

function draw(mesh, view) {
  const { W, HH, sun, ink, part, hair, fade } = shoot(mesh, view); const o = { x0: view.x0 }; const out = {};
  out.sil = trace(mask(part, W, HH, (x) => x !== 255), W, HH, { ...o, least: 4 });
  out.shade = trace(blur(spread(sun, W, HH, 8), W, HH, 1).map((x) => -x), W, HH, { ...o, tol: 0.13, least: 1.4 });
  out.ink = trace(ink, W, HH, { ...o, tol: 0.07, least: 0.35 });
  out.hair = trace(hair, W, HH, o); out.fade = trace(fade, W, HH, o);
  if (view.posed) out.cloth = trace(mask(part, W, HH, (x) => x === CLOTH), W, HH, o);
  else { out.muscles = {}; for (const m of PARTS.slice(2)) { const i = PARTS.indexOf(m); let n = 0; for (const x of part) if (x === i) n++; if (n > 25 * K * K) out.muscles[m] = trace(mask(part, W, HH, (x) => x === i), W, HH, { ...o, least: 2 }); } }
  return out;
}
const only = process.argv[2]; const file = new URL('../utils/bodyTrace.js', import.meta.url);
const TRACE = only ? { ...(await import(file)).TRACE } : {};
const todo = (k) => !only || only === k;
const rest = (todo('f') || todo('b')) && await sculpt({ H: 1 });
const views = {
  f: () => draw(rest, { yaw: 0, x0: -66, x1: 66, y1: 305, mirror: true }), b: () => draw(rest, { yaw: Math.PI, x0: -66, x1: 66, y1: 305, mirror: true }),
  home: async () => draw(await sculpt({ H: 1.1, pose: true }), { yaw: 0.3, x0: -36, x1: 122, y1: 304, posed: true }),
};
for (const k of Object.keys(views)) if (todo(k)) TRACE[k] = await views[k]();
fs.writeFileSync(file, `// Fabriqué par outils/decalque.mjs, ne pas retoucher à la main.\nexport const TRACE = ${JSON.stringify(TRACE)};\n`);
for (const [k, d] of Object.entries(TRACE)) console.log(k, Object.entries(d).map(([n, p]) => `${n} ${typeof p === 'string' ? p.length : `${Object.keys(p)} ${JSON.stringify(p).length}`}`).join(', '));
