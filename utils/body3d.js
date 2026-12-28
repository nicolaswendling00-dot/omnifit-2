// Corps en 3D de la page Progression, dessiné en WebGL sans bibliothèque.
// Le modèle (assets/corps.bin) est fabriqué par outils/corps3d.mjs.
// Un seul canevas pour toute l'appli : un téléphone en limite le nombre.
export const PARTS = ['skin', 'hair', 'traps', 'rhomboids', 'rearDelts', 'lats', 'lowerback', 'glutes', 'upperChest', 'lowerChest', 'frontDelts', 'sideDelts', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'quads', 'adductors', 'hamstrings', 'calves'];

export const STRIDE = 14; // octets par point : position 6, normale 3, trait, encre, creux, muscle, vide
const REST = 0.3; // au repos, le corps est de trois quarts
const MID = 154;      // milieu du corps
const FAR = 900;      // recul de l'oeil : une perspective légère
const TILT = 1.45;    // on regarde presque d'aplomb, sans passer la tête en bas

const VERT = `#version 300 es
in vec3 pos; in vec3 nor; in vec3 info; in float lit; // info : distance au trait, largeur d'encre, creux
uniform vec4 view; uniform vec3 cam; uniform vec2 size;
out vec3 vN; out vec3 vInfo; out float vLit; out vec3 vP;
vec3 turn(vec3 p) {
  float cy = cos(view.x), sy = sin(view.x), cx = cos(view.y), sx = sin(view.y);
  p = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
  return vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
}
void main() {
  vec3 p = pos * 327.67;
  vP = p; vInfo = info; vLit = lit;
  vN = turn(vec3(nor.x, -nor.y, nor.z));
  vec3 q = turn(vec3(p.x, cam.x - p.y, p.z));
  float s = cam.z / (1.0 - q.z / ${FAR}.0);
  gl_Position = vec4(q.x * s * 2.0 / size.x, 1.0 - (cam.y - q.y * s) * 2.0 / size.y, -q.z / 500.0, 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vInfo; in float vLit; in vec3 vP;
uniform vec3 cHot, cScan;
uniform float fill, reveal, scan;
out vec4 color;
void main() {
  if (vP.y < reveal) discard;
  vec3 n = normalize(vN);
  // Deux gris francs, comme un lavis : la face éclairée et la face à l'ombre
  float l = dot(n, normalize(vec3(0.44, 0.48, 0.76))) - vInfo.z * 0.45;
  l += 0.45 * smoothstep(41.0, 35.0, vP.y) * smoothstep(1.0, 7.0, vP.z); // le visage reste clair
  float w = fwidth(l) * 0.7 + 0.004;
  float sun = smoothstep(0.61 - w, 0.61 + w, l);
  // Cheveux : coupe courte, tempe droite, dégradé plus clair vers le bas
  float X = abs(vP.x), Y = vP.y, Z = vP.z;
  float edge = Z > 7.5 ? 11.0 - X * 0.08 : Z > 0.5 ? 18.5 : 18.5 + min(9.0, (0.5 - Z) * 0.75);
  float hair = step(X, 13.9) * (1.0 - smoothstep(-0.15, 0.15, Y - edge));
  vec3 hi = mix(vec3(0.875, 0.87, 0.86), mix(vec3(0.46), vec3(0.57), smoothstep(-0.3, 0.3, Y - 11.5)), hair);
  vec3 lo = mix(vec3(0.63, 0.625, 0.615), hi * 0.86, hair);
  float on = smoothstep(0.45, 0.55, vLit) * step(fill, Y);
  hi = mix(hi, cHot, on); lo = mix(lo, cHot * 0.87, on);
  vec3 c = mix(lo, hi, sun);
  // Encre au pinceau, plus large dans l'ombre
  float g = vInfo.x * 4.25, ink = vInfo.y * 1.275 * mix(1.0, 0.62, sun);
  float a = fwidth(g) * 0.6 + 0.05;
  c = mix(c, vec3(0.11, 0.105, 0.10), (1.0 - smoothstep(ink - a, ink + a, g)) * smoothstep(0.14, 0.34, ink));
  c = mix(c, mix(cScan * 0.35, cScan * 1.25, dot(c, vec3(0.34))), scan);
  color = vec4(c, 1.0);
}`;

const COLORS = { cHot: '--hot', cScan: '--kcal' };
const still = () => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => 1 - (1 - t) ** 3;

// Les deux moitiés du corps, prêtes pour la carte graphique
export function readModel(buf) {
  const h = new DataView(buf); const n = h.getUint32(0, true); const m = h.getUint32(4, true);
  const half = new Uint8Array(buf, 8, n * STRIDE); const idx = new Uint16Array(buf.slice(8 + n * STRIDE, 8 + n * STRIDE + m * 2));
  const verts = new Uint8Array(n * 2 * STRIDE); verts.set(half); verts.set(half, n * STRIDE);
  const v = new DataView(verts.buffer); const index = new Uint16Array(m * 2); index.set(idx);
  for (let i = n; i < n * 2; i++) { const o = i * STRIDE; v.setInt16(o, -v.getInt16(o, true), true); v.setInt8(o + 6, -v.getInt8(o + 6)); }
  for (let i = 0; i < m; i += 3) { index[m + i] = idx[i] + n; index[m + i + 1] = idx[i + 2] + n; index[m + i + 2] = idx[i + 1] + n; }
  const xyz = new Float32Array(n * 6); const part = new Uint8Array(n * 2);
  for (let i = 0; i < n * 2; i++) { for (let a = 0; a < 3; a++) xyz[i * 3 + a] = v.getInt16(i * STRIDE + a * 2, true) / 100; part[i] = verts[i * STRIDE + 12] & 127; }
  return { verts, index, xyz, part, count: n * 2 };
}

// 255 dans les muscles choisis, 0 ailleurs, 128 pile sur leur contour
export function litOf({ verts, index, part, count }, ids, out) {
  const on = PARTS.map((p) => ids.includes(p)); const seen = new Uint8Array(count);
  const line = (i) => verts[i * STRIDE + 12] > 127;
  for (let i = 0; i < index.length; i += 3) for (let a = 0; a < 3; a++) {
    const v = index[i + a]; if (line(v)) continue;
    for (let b = 0; b < 3; b++) seen[index[i + b]] |= on[part[v]] ? 1 : 2;
  }
  for (let i = 0; i < count; i++) out[i] = !line(i) ? (on[part[i]] ? 255 : 0) : seen[i] === 3 ? 128 : seen[i] === 1 ? 255 : seen[i] ? 0 : on[part[i]] ? 255 : 0;
  return out;
}

let one = null;
// null si le téléphone ne sait pas faire : la page garde alors le corps dessiné
export function body3d() {
  if (one) return one;
  const canvas = document.createElement('canvas');
  if (!window.WebGL2RenderingContext) return null;
  let gl = null;
  try { gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); } catch (_) { /* repli */ }
  if (!gl) return null;
  canvas.className = 'pr-3d'; canvas.setAttribute('aria-hidden', 'true');

  let model = null; let U = {}; let litBuf = null;
  // yaw, pitch : orientation ; py : hauteur visée ; sy : où elle tombe à l'écran
  // (part de la hauteur) ; zoom ; fill : niveau de l'orange ; reveal : balayage
  const S = { yaw: REST, pitch: 0, py: MID, sy: 0.5, zoom: 1, fill: 0, reveal: 0, scan: 0 };
  const moves = {}; // une transition par grandeur
  let spin = null; let raf = 0; let css = {}; let onMove = null; let onPick = null; let aim = null;

  const setup = () => {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'WebGL');
    gl.useProgram(prog);
    U = new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(prog, k)) });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, model.verts, gl.STATIC_DRAW);
    const attr = (name, n, type, stride, off) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, type, true, stride, off); };
    attr('pos', 3, gl.SHORT, STRIDE, 0); attr('nor', 3, gl.BYTE, STRIDE, 6); attr('info', 3, gl.UNSIGNED_BYTE, STRIDE, 9);
    litBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, litBuf); gl.bufferData(gl.ARRAY_BUFFER, lit, gl.DYNAMIC_DRAW);
    attr('lit', 1, gl.UNSIGNED_BYTE, 1, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.index, gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  };
  let lit = null;

  const scale = () => ((canvas.clientHeight - 20) / 300) * S.zoom;
  const paint = () => {
    raf = 0;
    if (!model || !canvas.isConnected || !canvas.clientHeight || gl.isContextLost()) return;
    const now = performance.now();
    for (const [k, m] of Object.entries(moves)) {
      const t = Math.max(0, Math.min(1, (now - m.at) / m.ms));
      S[k] = m.from + (m.to - m.from) * (m.linear ? t : ease(t));
      if (t === 1) { delete moves[k]; if (m.end) m.end(); }
    }
    if (spin) {
      S.yaw += spin.x; S.pitch = Math.max(-TILT, Math.min(TILT, S.pitch + spin.y));
      spin.x *= 0.94; spin.y *= 0.9;
      if (Math.abs(spin.x) + Math.abs(spin.y) < 0.0008) spin = null;
    }
    const W = canvas.clientWidth; const H = canvas.clientHeight; const d = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(U.view, S.yaw, S.pitch, 0, 0); gl.uniform3f(U.cam, S.py, S.sy * H, scale()); gl.uniform2f(U.size, W, H);
    gl.uniform1f(U.fill, S.fill); gl.uniform1f(U.reveal, S.reveal); gl.uniform1f(U.scan, S.scan);
    for (const k of Object.keys(COLORS)) gl.uniform3fv(U[k], css[k]);
    gl.cullFace(gl.BACK); gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_SHORT, 0);
    if (onMove) onMove(aim && place(aim));
    if (spin || Object.keys(moves).length) ask();
  };
  const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };

  const to = (target, ms = 650, opt = {}) => {
    const now = performance.now(); spin = null;
    for (const [k, v] of Object.entries(target)) {
      if (!ms || still()) { S[k] = v; delete moves[k]; continue; }
      // Tourner par le plus court chemin
      const goal = k === 'yaw' ? v + Math.round((S.yaw - v) / (2 * Math.PI)) * 2 * Math.PI : v;
      moves[k] = { from: S[k], to: goal, at: now + (opt.delay || 0), ms, linear: opt.linear, end: opt.end };
    }
    if ((!ms || still()) && opt.end) opt.end();
    ask();
  };

  const place = ([x, y, z]) => {
    const Y = S.py - y; const cy = Math.cos(S.yaw); const sy = Math.sin(S.yaw); const cx = Math.cos(S.pitch); const sx = Math.sin(S.pitch);
    const X = x * cy + z * sy; const Z = z * cy - x * sy;
    const q = [X, Y * cx - Z * sx, Y * sx + Z * cx]; const s = scale() / (1 - q[2] / FAR);
    return [canvas.clientWidth / 2 + q[0] * s, S.sy * canvas.clientHeight - q[1] * s, q[2]];
  };
  // Partie du corps sous un point de l'écran
  const hit = (px, py) => {
    const P = new Float32Array(model.count * 3);
    for (let i = 0; i < model.count; i++) P.set(place([model.xyz[i * 3], model.xyz[i * 3 + 1], model.xyz[i * 3 + 2]]), i * 3);
    let deep = -1e9; let who = null;
    for (let i = 0; i < model.index.length; i += 3) {
      const a = model.index[i] * 3; const b = model.index[i + 1] * 3; const c = model.index[i + 2] * 3;
      const e0 = (P[b] - P[a]) * (py - P[a + 1]) - (P[b + 1] - P[a + 1]) * (px - P[a]);
      const e1 = (P[c] - P[b]) * (py - P[b + 1]) - (P[c + 1] - P[b + 1]) * (px - P[b]);
      const e2 = (P[a] - P[c]) * (py - P[c + 1]) - (P[a + 1] - P[c + 1]) * (px - P[c]);
      if (!((e0 >= 0 && e1 >= 0 && e2 >= 0) || (e0 <= 0 && e1 <= 0 && e2 <= 0))) continue;
      const z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
      if (z > deep) { deep = z; who = PARTS[model.part[model.index[i]]]; }
    }
    // Doigt posé sur un os ou un tendon : le muscle visible le plus proche
    if (who && PARTS.indexOf(who) < 2) {
      let near = 24;
      for (let i = 0; i < model.count; i++) {
        if (model.part[i] < 2 || P[i * 3 + 2] < deep - 12) continue;
        const d = Math.hypot(P[i * 3] - px, P[i * 3 + 1] - py); if (d < near) { near = d; who = PARTS[model.part[i]]; }
      }
    }
    return who;
  };

  // Un doigt posé sur le corps le fait tourner ; à côté, la page défile
  let grab = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (!model || !e.isPrimary) return;
    const box = canvas.getBoundingClientRect(); const x = e.clientX - box.left; const y = e.clientY - box.top;
    const on = Math.abs(x - box.width / 2) < 62 * scale() && y > place([0, -4, 0])[1] - 10 && y < place([0, 306, 0])[1] + 10;
    if (!on && e.pointerType === 'touch') return;
    grab = { x, y, x0: x, y0: y, t: e.timeStamp, vx: 0, vy: 0, far: false };
    spin = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* rien */ }
  });
  canvas.addEventListener('touchstart', (e) => { if (grab && e.cancelable) e.preventDefault(); }, { passive: false });
  canvas.addEventListener('pointermove', (e) => {
    if (!grab || !e.isPrimary) return;
    const box = canvas.getBoundingClientRect(); const x = e.clientX - box.left; const y = e.clientY - box.top;
    if (!grab.far && Math.hypot(x - grab.x0, y - grab.y0) < 7) return;
    grab.far = true; delete moves.yaw; delete moves.pitch;
    const dt = Math.max(1, e.timeStamp - grab.t); const dx = (x - grab.x) * 0.011; const dy = (y - grab.y) * 0.011;
    S.yaw += dx; S.pitch = Math.max(-TILT, Math.min(TILT, S.pitch + dy));
    grab.vx = (dx / dt) * 16; grab.vy = (dy / dt) * 16; grab.x = x; grab.y = y; grab.t = e.timeStamp;
    ask();
  });
  const drop = (e) => {
    if (!grab || !e.isPrimary) return;
    const g = grab; grab = null;
    if (e.type === 'pointercancel') return;
    if (!g.far) { const who = hit(g.x0, g.y0); if (who && onPick) onPick(who); return; }
    if (e.timeStamp - g.t < 60 && !still()) { spin = { x: g.vx, y: g.vy }; ask(); }
  };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  // iOS reprend la mémoire graphique des applis en arrière plan : on refait tout
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { if (model) { setup(); ask(); } });
  if (window.ResizeObserver) new ResizeObserver(ask).observe(canvas);

  const ready = fetch('./assets/corps.bin').then((r) => { if (!r.ok) throw new Error(`corps ${r.status}`); return r.arrayBuffer(); }).then((b) => {
    model = readModel(b); lit = new Uint8Array(model.count); setup();
  });

  one = {
    canvas, ready, to, place, state: S,
    turn: (x, y = 0) => { to({ yaw: S.yaw + x, pitch: Math.max(-TILT, Math.min(TILT, S.pitch + y)) }, 420); },
    // Muscles à colorer (aucun : le corps nu)
    light(ids) {
      if (!model) return;
      litOf(model, ids, lit);
      gl.bindBuffer(gl.ARRAY_BUFFER, litBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lit); ask();
    },
    // Tourne ces muscles vers soi, s'en approche et les remplit ; null : tout le corps
    frame(ids, moves) {
      let low = 0; let high = 306; // étendue de tout ce qui est coloré
      for (let i = 0; i < model.count; i++) if (lit[i]) { low = Math.max(low, model.xyz[i * 3 + 1]); high = Math.min(high, model.xyz[i * 3 + 1]); }
      const ms = moves ? 800 : 0;
      if (!ids) { aim = null; to({ yaw: REST, pitch: 0, py: MID, sy: 0.5, zoom: 1, fill: 0 }, ms); return; }
      let y0 = 1e9; let y1 = 0; let z = 0; let n = 0; const mid = [0, 0, 0];
      for (let i = 0; i < model.count; i++) {
        if (!ids.includes(PARTS[model.part[i]])) continue;
        const y = model.xyz[i * 3 + 1]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++;
        z += new Int8Array(model.verts.buffer)[i * STRIDE + 8]; mid[0] += Math.abs(model.xyz[i * 3]); mid[1] += y; mid[2] += model.xyz[i * 3 + 2];
      }
      if (!n) return;
      const back = z < 0; const flank = ids.some((id) => id.endsWith('Delts')); // les épaules se lisent de profil
      aim = [mid[0] / n * (back || flank ? -1 : 1), mid[1] / n, mid[2] / n];
      to({ yaw: flank ? (ids.join() === 'rearDelts' ? 2.1 : 1.05) : back ? Math.PI - 0.3 : REST, pitch: 0.08, py: (y0 + y1) / 2, sy: 165 / canvas.clientHeight, zoom: 1.2 }, ms);
      to({ fill: 0 }, 0);
      if (ms && !still()) { S.fill = low; to({ fill: high - 1 }, 520); }
    },
    mount(host, { pick, move }) {
      onPick = pick; onMove = move; spin = null;
      host.prepend(canvas);
      const s = getComputedStyle(host);
      css = Object.fromEntries(Object.entries(COLORS).map(([k, v]) => { const n = parseInt(s.getPropertyValue(v).trim().slice(1), 16); return [k, [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]]; }));
      ask();
    },
  };
  return one;
}
