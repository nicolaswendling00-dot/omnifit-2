// OmniFit : carte du corps (face et dos), muscles colorés selon l'intensité.
//
// Les tracés sont décalqués du corps 3D de la page Progression : c'est le même
// modèle partout. Ils sont fabriqués par outils/decalque.mjs (utils/bodyTrace.js).
//
// Tout est défini une seule fois dans un sprite SVG caché ; chaque carte n'est
// ensuite qu'une poignée de <use> (un calendrier affiche des dizaines de corps).
//
// Repère : 120 × 306, axe de symétrie en x = 60.
import { TRACE } from './bodyTrace.js';

const W = 120;
const H = 306;
const PAD = 7;
const FIG_W = W + 2 * PAD;

let spriteReady = false;
// Injecte une seule fois le sprite dans la page (idempotent).
export function ensureBodySprite(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || spriteReady || doc.getElementById('bm-sprite')) { spriteReady = true; return; }
  const defs = [];
  for (const v of ['f', 'b']) {
    const t = TRACE[v];
    defs.push(`<path id="bm-${v}-sil" d="${t.sil}"/><clipPath id="bm-${v}-clip"><path d="${t.sil}"/></clipPath>`);
    for (const [m, d] of Object.entries(t.muscles)) defs.push(`<path id="bm-${v}-${m}" d="${d}"/>`);
    for (const k of ['shade', 'ink', 'hair', 'fade']) defs.push(`<path id="bm-${v}-${k}" d="${t[k]}"/>`);
  }
  const holder = doc.createElement('div');
  holder.innerHTML = `<svg id="bm-sprite" xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs>${defs.join('')}</defs></svg>`;
  doc.body.appendChild(holder.firstElementChild);
  spriteReady = true;
}

export const FRONT_MUSCLES = Object.keys(TRACE.f.muscles);
export const BACK_MUSCLES = Object.keys(TRACE.b.muscles);

// Intensité en quatre paliers : jaune pâle (effleuré), jaune, orange, rouge
// orangé (le plus travaillé).
export const LEVELS = ['#F6DC8C', '#FFC832', '#FF9320', '#FF5222'];
const levelOf = (t) => Math.min(LEVELS.length - 1, Math.floor(Math.max(0, t) * LEVELS.length));

// En dessous de ce seuil, un muscle n'est pas coloré (sollicitation anecdotique).
const MIN_T = 0.06;

function figure(v, muscles, intensity, x, { small, flat }) {
  const line = 'var(--body-line)';
  const layers = muscles.map((m) => {
    const t = intensity[m] || 0;
    return `<use data-m="${m}" href="#bm-${v}-${m}" fill="${t >= MIN_T ? (flat || LEVELS[levelOf(t)]) : 'transparent'}"/>`;
  }).join('');
  // Sur les petites cartes, les traits sont épaissis pour rester lisibles.
  return `<g transform="translate(${x + PAD} 0)" stroke-linejoin="round" fill-rule="evenodd">
    <use href="#bm-${v}-sil" fill="${line}" stroke="${line}" stroke-width="${small ? 5 : 2.2}"/>
    <use href="#bm-${v}-sil" fill="var(--body-hi)"/>
    <g clip-path="url(#bm-${v}-clip)">${layers}
      <use class="bm-nohit" href="#bm-${v}-hair" fill="var(--body-hair)"/><use class="bm-nohit" href="#bm-${v}-fade" fill="var(--body-fade)"/>
      <use class="bm-nohit" href="#bm-${v}-shade" fill="var(--body-shade)"/>
    </g>
    <use class="bm-nohit" href="#bm-${v}-ink" fill="${line}"${small ? ` stroke="${line}" stroke-width="0.7"` : ''}/>
  </g>`;
}

// Carte complète, face à gauche et dos à droite, ou une seule vue.
//   intensity : { muscleId: 0..1 }
//   opts.size : hauteur en px (la largeur suit) ; opts.cls : classe CSS
//   opts.view : 'f' ou 'b' pour une seule silhouette ; opts.crop : [x, y, l, h]
//   du repère de la silhouette ; opts.flat : couleur unique
export function bodyMapSVG(intensity = {}, opts = {}) {
  ensureBodySprite();
  const h = opts.size || 200;
  const gap = opts.gap ?? 4;
  const o = { small: h < 110 && !opts.crop, flat: opts.flat };
  const single = opts.view;
  const [cx, cy, cw, ch] = opts.crop || [-3, -3, (single ? FIG_W : FIG_W * 2 + gap) + 6, H + 6];
  const a11y = opts.label ? `role="img" aria-label="${opts.label}"` : 'aria-hidden="true"';
  return `<svg class="body-map ${opts.cls || ''}" viewBox="${cx} ${cy} ${cw} ${ch}" width="${Math.round((h * cw) / ch)}" height="${h}" ${a11y}>
    ${single !== 'b' ? figure('f', FRONT_MUSCLES, intensity, 0, o) : ''}
    ${single !== 'f' ? figure('b', BACK_MUSCLES, intensity, single ? 0 : FIG_W + gap, o) : ''}
  </svg>`;
}

// Accueil : le même corps, bras tendu devant et poing fermé, en short
export function homeFigureSVG() {
  const t = TRACE.home; const line = 'var(--fig-line)';
  return `<svg class="body-map" viewBox="20 -12 160 316" stroke-linejoin="round" fill-rule="evenodd" aria-hidden="true">
    <defs><path id="hf-sil" d="${t.sil}"/><clipPath id="hf-clip"><path d="${t.sil}"/></clipPath>
      <pattern id="hf-grain" width="51" height="51" patternUnits="userSpaceOnUse"><image href="./assets/grain.png" width="51" height="51"/></pattern></defs>
    <use href="#hf-sil" fill="${line}" stroke="var(--fig-edge)" stroke-width="2"/>
    <use href="#hf-sil" fill="${line}" stroke="${line}" stroke-width="1.3"/>
    <use href="#hf-sil" fill="var(--fig-skin)"/>
    <g clip-path="url(#hf-clip)"><path d="${t.cloth}" fill="var(--fig-cloth)"/><path d="${t.hair}" fill="var(--fig-hair)"/><path d="${t.fade}" fill="var(--fig-fade)"/>
      <path d="${t.shade}" fill="var(--fig-shade)"/></g>
    <path d="${t.ink}" fill="${line}"/>
    <use href="#hf-sil" fill="url(#hf-grain)"/>
  </svg>`;
}

// Cadrages d'une vignette : la vue et la zone où se trouve le muscle principal
const ZONES = {
  chest: ['f', [22, 46, 90, 68]], arms: ['f', [62, 58, 72, 54]], forearm: ['f', [62, 100, 72, 54]], shoulder: ['f', [62, 40, 72, 54]], shoulderBack: ['b', [62, 40, 72, 54]], abs: ['f', [27, 88, 80, 60]], thighs: ['f', [30, 148, 74, 56]],
  back: ['b', [22, 48, 90, 68]], armsBack: ['b', [62, 58, 72, 54]], legsBack: ['b', [30, 134, 74, 56]], calves: ['b', [22, 206, 90, 68]],
};
const ZONE_OF = {
  upperChest: 'chest', lowerChest: 'chest', frontDelts: 'shoulder', sideDelts: 'shoulder', biceps: 'arms', forearms: 'forearm', abs: 'abs', obliques: 'abs',
  quads: 'thighs', adductors: 'thighs', traps: 'back', rhomboids: 'back', lats: 'back', rearDelts: 'shoulderBack', lowerback: 'back',
  triceps: 'armsBack', glutes: 'legsBack', hamstrings: 'legsBack', calves: 'calves',
};
// Vue où un ensemble de muscles se lit le mieux
export const bestView = (intensity) => {
  const sum = (list) => list.reduce((a, m) => a + (intensity[m] || 0), 0);
  return sum(BACK_MUSCLES) > sum(FRONT_MUSCLES) * 1.15 ? 'b' : 'f';
};
// Séance de jambes : on cadre le bas du corps plutôt que le torse
const LEGS = ['quads', 'hamstrings', 'glutes', 'calves', 'adductors'];
export const isLegDay = (intensity) => {
  const all = Object.entries(intensity);
  const sum = (l) => l.reduce((a, [, t]) => a + t, 0);
  return sum(all.filter(([m]) => LEGS.includes(m))) > sum(all) / 2;
};
// Vignette d'un exercice : le corps cadré sur le muscle principal
export function muscleThumbSVG(intensity, size = 56) {
  const top = Object.entries(intensity).sort((a, b) => b[1] - a[1])[0];
  const [view, crop] = ZONES[(top && ZONE_OF[top[0]]) || 'chest'];
  return bodyMapSVG(intensity, { view, crop, size, cls: 'bm-thumb' });
}
