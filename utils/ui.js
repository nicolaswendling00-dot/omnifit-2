// OmniFit — Helpers UI partagés (modals, sheets, toasts, icônes SVG)
import { channel } from './gestures.js';
import { getViewDate, isViewingToday, setViewDate } from './nav.js';

const reducedMotion = () => !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ICONS_LINE = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/></svg>',
  nutrition: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5a4.5 4.5 0 0 0-4.5 4.5"/><path d="M20.5 4 17 7.5"/></svg>',
  workout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11M4 9v6M17.5 6.5v11M20 9v6M6.5 12h11"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  steps: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5c1.8 0 3 2 3 4.6 0 2.2-.8 3.3-.8 4.9H5.8c0-1.6-.8-2.7-.8-4.9C5 5.5 6.2 3.5 8 3.5Z"/><path d="M5.9 15.5h4.2v1.2a2.1 2.1 0 0 1-4.2 0Z"/><path d="M16 7c1.8 0 3 2 3 4.6 0 2.2-.8 3.3-.8 4.9h-4.4c0-1.6-.8-2.7-.8-4.9C13 9 14.2 7 16 7Z"/><path d="M13.9 19h4.2v.2a2.1 2.1 0 0 1-4.2 0Z"/></svg>',
  water: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5S5.5 10 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 10 12 2.5 12 2.5Z"/></svg>',
  flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5Z"/></svg>',
  barcode: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="butt"><path d="M4 5v14" stroke-width="1.4"/><path d="M7 5v14" stroke-width="2.6"/><path d="M10 5v14" stroke-width="1.4"/><path d="M12.5 5v14" stroke-width="1.4"/><path d="M15 5v14" stroke-width="2.6"/><path d="M18 5v14" stroke-width="1.4"/><path d="M20 5v14" stroke-width="1.4"/></svg>',
  protein: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="13.5" rx="7.5" ry="6"/><path d="M12 7.5C12 5 14 3 16.5 3 15 4.5 15 7 15 7"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3m0 0L8 7m4-4 4 4M4 17v3h16v-3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5 10 18 19.5 6.5"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 21c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
  chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  drag: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5"/><path d="M12 7.5V12l3 2"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h13m0 0-3.5-3.5M17 8l-3.5 3.5M20 16H7m0 0 3.5-3.5M7 16l3.5 3.5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/></svg>',
  library: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="6" width="4.5" height="14" rx="1"/><rect x="8" y="3.5" width="4.5" height="16.5" rx="1"/><path d="m14.2 7.4 3.6-1 3 12.6-3.6 1Z"/><path d="M3.5 10h4.5M8 8h4.5M15.2 11.4l3.6-1"/></svg>',
  last: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 6 6 6-6 6M13 6l6 6-6 6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9h18M8 2.5v4M16 2.5v4"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H6a2 2 0 0 0-2 2Z"/><path d="M4 19.5A2 2 0 0 1 6 18h13v3H6a2 2 0 0 1-2-1.5Z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  walk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="3.6" r="2" fill="currentColor" stroke="none"/><path d="M12.6 8 11 14l3.6 3 1 5M11 14l-1.200 4L7 22M12.600 8 8.600 10l-1 3.500M12.600 8l2.200 3.400 3.200 1"/></svg>',
  burn: '<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12.500 1.500c.6 4 6.500 6.300 6.500 12.700A7.100 7.100 0 0 1 12 21.500a7.100 7.100 0 0 1-7-7.300c0-2.900 1.300-5 2.900-6.600.2 1.500.8 2.500 1.700 3 .1-3.600.9-6.700 2.900-9.100Zm-.3 11.300c-1.600 1.200-2.500 2.400-2.500 3.900a2.500 2.500 0 0 0 5 0c0-1.600-1.100-2.600-2.500-3.900Z"/></svg>',
  mass: '<svg viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 2.500a3.700 3.700 0 0 1 3.400 5.200h1.900a1.700 1.700 0 0 1 1.600 1.300l2.300 10a1.700 1.700 0 0 1-1.600 2H4.400a1.700 1.700 0 0 1-1.600-2l2.300-10a1.700 1.700 0 0 1 1.600-1.300h1.900A3.700 3.700 0 0 1 12 2.500Zm0 2.200a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3Z"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M9 10.500h3.200V18M8.500 18h7.400"/><circle cx="11.800" cy="5.800" r="1.300" fill="currentColor" stroke="none"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 2.500 2.900 6.300 6.900.8-5.100 4.700 1.400 6.800L12 17.700l-6.100 3.400 1.400-6.800L2.200 9.600l6.900-.8Z"/></svg>',
  turn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.500 9.500C19.400 7.400 16 6 12 6c-4.700 0-8.500 2-8.500 4.500S7.300 15 12 15h1"/><path d="m10 11.500 3.500 3.500-3.500 3.500"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
};

export const icons = { ...ICONS_LINE };

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// Échappe une chaîne destinée à être injectée en innerHTML. À utiliser pour
// TOUT texte venant de l'utilisateur ou d'une source externe : noms d'aliments,
// de recettes, d'exercices custom, notes de séance, produits Open Food Facts.
// Sans ça, une apostrophe ou un « < » casse le rendu de la carte.
// Couvre aussi les guillemets, car ces valeurs servent parfois d'attribut.
export function esc(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Décimale à la française : 75.9 → « 75,9 »
export const fmtNum = (v) => String(v);
// Entier avec espace des milliers : 10 000
export const fmtInt = (v) => String(Math.round(v));

export function haptic() {
  if (navigator.vibrate) navigator.vibrate(10);
}

let audioCtx = null;
// iOS n'autorise le son qu'après un geste : à appeler pendant un toucher pour
// que beep() puisse sonner plus tard, à la fin du repos.
export function primeAudio() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state !== 'running') audioCtx.resume();
  } catch (e) { /* pas de son */ }
}
export function beep(freq = 880, duration = 0.12) {
  try {
    primeAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (e) { /* silencieux */ }
}

// ---------- Toast ----------
// action (facultatif) : { label, onClick }, par exemple « Annuler ». Un seul
// message à la fois : le nouveau remplace le précédent.
export function toast(message, type = 'info', action = null) {
  document.querySelectorAll('.toast').forEach((x) => x.remove());
  const t = el(`<div class="toast toast-${type}" role="status"><span>${esc(message)}</span></div>`);
  if (action) {
    const b = el(`<button type="button" class="toast-action">${esc(action.label)}</button>`);
    b.addEventListener('click', () => { t.remove(); action.onClick(); });
    t.appendChild(b);
  }
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('visible'));
  setTimeout(() => {
    t.classList.remove('visible');
    setTimeout(() => t.remove(), 300);
  }, action ? 5000 : 2400);
}

// Les panneaux peuvent s'empiler (une feuille par-dessus une fenêtre, par ex.
// le choix des muscles au-dessus de l'éditeur d'exercice). Fermer celui du
// dessus ne doit donc pas rendre son défilement à la page tant qu'il en reste
// un ouvert dessous.
function releaseOverlayLock() {
  if (!document.querySelector('.scrim, .picker-overlay')) {
    document.body.classList.remove('overlay-open');
  }
}

// ---------- Fenêtres ----------
// Il n'y a plus de fenêtre centrée avec une croix : toutes les fenêtres sont
// des panneaux qui montent du bas et se referment en glissant vers le bas,
// comme les autres menus de l'app. `openModal` garde sa signature (titre,
// contenu, boutons d'action) ; les actions forment une barre fixe en bas du
// panneau, toujours accessible même quand le contenu défile.
export function openModal({ title, content, actions = [], onClose = null, headerAction = null }) {
  const sh = openSheet({ title, content, onClose, headerAction, variant: 'modal', done: !actions.length });
  if (actions.length) {
    const bar = el('<div class="modal-actions"></div>');
    for (const a of actions) {
      const btn = el(`<button class="btn ${a.variant || 'btn-secondary'}">${a.label}</button>`);
      btn.addEventListener('click', () => {
        const keep = a.onClick ? a.onClick(sh.body, sh.close) : null;
        if (keep !== 'keep') sh.close();
      });
      bar.appendChild(btn);
    }
    sh.sheet.appendChild(bar);
  }
  return { close: sh.close, body: sh.body, setTitle: sh.setTitle };
}

export function confirmModal(title, message, onConfirm, danger = false) {
  openModal({
    title,
    content: `<p class="confirm-text">${message}</p>`,
    actions: [
      { label: 'Annuler', variant: 'btn-secondary' },
      { label: 'Confirmer', variant: danger ? 'btn-danger' : 'btn-primary', onClick: () => onConfirm() },
    ],
  });
}

// Chiffres qui changent d'un rendu à l'autre : au lieu de sauter
// à la nouvelle valeur, les chiffres défilent en 0,6 s.
//   [data-tw="clé"]      : élément dont le texte est un nombre entier
const twPrev = new Map();
const TW_MS = 600;
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
function countTo(node, from, to) {
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / TW_MS);
    node.textContent = fmtInt(from + (to - from) * easeOutCubic(k));
    if (k < 1 && node.isConnected) window.requestAnimationFrame(step);
  };
  node.textContent = fmtInt(from);
  window.requestAnimationFrame(step);
}
export function tweenValues(root) {
  const still = reducedMotion();
  root.querySelectorAll('[data-tw]').forEach((n) => {
    const key = n.dataset.tw;
    const to = parseInt(n.textContent.replace(/\s/g, ''), 10);
    if (Number.isNaN(to)) return;
    const from = twPrev.get(key);
    twPrev.set(key, to);
    if (!still && from != null && from !== to) countTo(n, from, to);
  });
}

// Ferme d'un coup toutes les fenêtres et panneaux ouverts.
// Utile avant d'ouvrir un écran plein comme le mode séance : celui-ci passe
// SOUS les panneaux (z-index inférieur), et l'utilisateur devrait sinon fermer
// à la main la fiche ou la fenêtre depuis laquelle il vient.
export function closeAllOverlays() {
  // `.picker-overlay` (navigateur d'exercices, calendrier complet) compte aussi :
  // il est en z-index 150 et recouvrirait la séance, qui est en 90.
  document.querySelectorAll('.scrim, .picker-overlay').forEach((s) => s.remove());
  closePages();
  document.body.classList.remove('overlay-open');
}

// ---------- Bottom Sheet ----------
// headerAction (facultatif) : { icon, label, onClick } -> bouton en haut à droite.
// Une liste est « en haut » quand on ne peut plus la faire défiler vers le
// haut. En column-reverse (historiques ouverts sur le mois en cours), le
// défilement part du bas : scrollTop vaut 0 en bas et devient négatif en montant.
function atTop(s) {
  if (s.scrollHeight - s.clientHeight <= 1) return true;
  if (window.getComputedStyle(s).flexDirection === 'column-reverse') return -s.scrollTop >= s.scrollHeight - s.clientHeight - 1;
  return s.scrollTop <= 0;
}

export function openSheet({ title, content, onClose = null, headerAction = null, variant = '', done = true }) {
  document.body.classList.add('overlay-open');
  const t = esc(title); // texte brut chez tous les appelants (cf. openModal)
  const scrim = el(`
    <div class="scrim sheet-scrim">
      <div class="sheet${variant ? ` ${variant}` : ''}" role="dialog" aria-modal="true" aria-label="${t}">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h3>${t}</h3>
          ${headerAction ? `<button class="icon-btn sheet-action" aria-label="${esc(headerAction.label || 'Action')}">${headerAction.icon}</button>`
    : done ? `<button type="button" class="round sheet-done" aria-label="Fermer">${icons.check}</button>` : ''}
        </div>
        <div class="sheet-body"></div>
      </div>
    </div>`);
  const body = scrim.querySelector('.sheet-body');
  if (typeof content === 'string') body.innerHTML = content;
  else body.appendChild(content);

  const sheet = scrim.querySelector('.sheet');
  // Un formulaire a son propre bouton : une coche qui ferme sans enregistrer tromperait
  const doneBtn = scrim.querySelector('.sheet-done');
  if (doneBtn && body.querySelector('input[type="number"], textarea')) doneBtn.remove();
  // Contenu qui change de taille (mode d'un réglage, section qui apparaît) :
  // la hauteur du panneau suit en gelée (ressort qui rebondit) au lieu de sauter.
  if (window.ResizeObserver) {
    let lastH = 0; let run = 0;
    const hCh = channel((h) => { sheet.style.height = `${h}px`; });
    new ResizeObserver(() => {
      const from = run ? hCh.x : lastH;
      sheet.style.height = '';
      const to = sheet.offsetHeight;
      lastH = to;
      if (!from || Math.abs(to - from) < 2 || !scrim.classList.contains('visible') || reducedMotion()) return;
      const id = ++run;
      sheet.style.height = `${from}px`;
      hCh.jump(from);
      hCh.to(to, { duration: 0.5, bounce: 0.3 }).then(() => { if (run === id) { run = 0; sheet.style.height = ''; } });
    }).observe(body.firstElementChild || body);
  }
  let closed = false;
  const close = () => {
    if (closed) return; // déjà fermé (clic sur le fond après une action, etc.)
    closed = true;
    scrim.classList.remove('visible');
    setTimeout(() => { scrim.remove(); releaseOverlayLock(); }, 210);
    if (onClose) onClose();
  };
  scrim._close = close; // pour la touche Échap
  // Le titre peut changer sans rouvrir le panneau (renommage d'un exercice
  // depuis la fiche restée ouverte).
  const setTitle = (txt) => { sheet.querySelector('.sheet-header h3').textContent = txt; };
  scrim.addEventListener('click', (e) => { if (e.target === scrim || e.target.closest('.sheet-done')) close(); });

  if (headerAction) {
    sheet.querySelector('.sheet-action').addEventListener('click', () => headerAction.onClick({ close }));
  }

  // ---- Swipe-down pour fermer : le panneau SUIT LE DOIGT ----
  // Le geste ne démarre que si le contenu est déjà en haut (scrollTop <= 0),
  // sinon on laisse le scroll interne faire son travail. Au relâchement : si on
  // a dépassé la moitié de la hauteur du panneau, il finit de se fermer ;
  // sinon il revient en place.
  let startY = null; let dy = 0; let dragging = false;
  let activeScroller = null;
  let lastY = 0; let lastT = 0; let velocity = 0; // px/ms, pour l'inertie
  const setY = (px) => { sheet.style.transform = `translate3d(0, ${px}px, 0)`; };

  // Remonte de `node` jusqu'à la sheet pour trouver le conteneur qui défile
  // réellement sous le doigt. Une sheet peut contenir ses propres listes à
  // hauteur fixe (liste d'aliments, de recettes) : c'est leur scrollTop qui
  // compte, pas celui du panneau.
  const scrollerFor = (node) => {
    let n = node;
    while (n && n !== sheet.parentElement) {
      if (n.scrollHeight - n.clientHeight > 1) {
        const oy = getComputedStyle(n).overflowY;
        if (oy === 'auto' || oy === 'scroll') return n;
      }
      if (n === sheet) break;
      n = n.parentElement;
    }
    return sheet;
  };

  sheet.addEventListener('touchstart', (e) => {
    // Un geste qui démarre sur un champ de saisie (textarea/input/zone éditable)
    // ne doit PAS être capté par le glisser-pour-fermer : sinon l'appui long et
    // le menu « Coller » d'iOS sont bloqués.
    if (e.target.closest('textarea, input, [contenteditable="true"], .no-sheet-drag')) { startY = null; return; }
    activeScroller = scrollerFor(e.target);
    // Si la zone touchée est déjà défilée, le geste lui appartient : on ne
    // capte pas le glisser-pour-fermer, sinon remonter dans une liste interne
    // (recettes, aliments) referme le panneau au lieu de la faire défiler.
    if (!atTop(activeScroller)) { startY = null; return; }
    startY = e.touches[0].clientY; dy = 0; dragging = false;
    lastY = startY; lastT = e.timeStamp || Date.now(); velocity = 0;
  }, { passive: true });

  sheet.addEventListener('touchmove', (e) => {
    if (startY == null) return;
    const y = e.touches[0].clientY;
    dy = y - startY;
    // Vitesse instantanée lissée (px/ms). Le lissage évite qu'une micro-pause
    // juste avant le relâchement n'annule tout l'élan du geste.
    const t = e.timeStamp || Date.now();
    const dt = t - lastT;
    if (dt > 0) {
      const v = (y - lastY) / dt;
      velocity = velocity * 0.6 + v * 0.4;
      lastY = y; lastT = t;
    }
    if (dy <= 0) { // remontée : on ne déplace pas, on laisse le scroll reprendre
      if (dragging) { sheet.style.transition = ''; setY(0); dragging = false; }
      return;
    }
    // La liste interne a pu défiler entre-temps (doigt remonté puis redescendu) :
    // on lui rend la main plutôt que de fermer le panneau.
    if (!dragging && activeScroller && !atTop(activeScroller)) { startY = null; return; }
    if (!dragging) {
      if (dy < 6) return;      // petit seuil pour ne pas gêner les taps
      dragging = true;
      sheet.style.transition = 'none'; // suivi immédiat du doigt
    }
    e.preventDefault();        // empêche le rebond de la page pendant le glissement
    setY(dy);
  }, { passive: false });

  // Inertie : on ne décide pas sur la distance parcourue, mais sur la position
  // PROJETÉE si le doigt continuait sur sa lancée. Un geste vif referme donc
  // sur une courte distance, tandis qu'un geste lent doit descendre plus bas.
  // PROJECTION_MS = durée d'élan simulée après le relâchement.
  const PROJECTION_MS = 180;
  const endDrag = () => {
    if (startY == null) { return; }
    const wasDragging = dragging;
    startY = null; dragging = false;
    if (!wasDragging) return;
    sheet.style.transition = 'transform 130ms var(--ease)';
    const projected = dy + Math.max(0, velocity) * PROJECTION_MS;
    if (projected > sheet.offsetHeight / 3) {
      // Le geste (élan compris) dépasse le tiers : on termine la fermeture
      setY(sheet.offsetHeight);
      setTimeout(close, 110);
    } else {
      setY(0); // retour en place, le panneau reste ouvert
      setTimeout(() => { sheet.style.transition = ''; sheet.style.transform = ''; }, 150);
    }
  };
  sheet.addEventListener('touchend', endDrag, { passive: true });
  sheet.addEventListener('touchcancel', endDrag, { passive: true });

  document.body.appendChild(scrim);
  requestAnimationFrame(() => scrim.classList.add('visible'));
  return { close, body, setTitle, sheet };
}

// Échap ferme le panneau du dessus (clavier, lecteurs d'écran).
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const top = [...document.querySelectorAll('.scrim')].pop() || document.querySelector('.subpage.on');
    if (top && top._close) top._close();
  });
}

// Normalise une chaîne pour la recherche : minuscules, sans accents ni signes
// diacritiques. Permet de trouver « Phở bò » en tapant « pho », ou « Petit-
// Déjeuner » en tapant « dejeuner ». NFD sépare la lettre de son accent, que
// l'on retire ensuite.
export function normalizeStr(s) {
  return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// ---------- Glisser pour supprimer ----------
// Moteur commun (élastique, suppression au glisser complet) : utils/gestures.js.
// L'import charge aussi les sélecteurs segmentés élastiques, partout.
export { attachSwipeToDelete } from './gestures.js';

// ---------- Graphiques ----------
// Crée un graphique en détruisant systématiquement l'instance précédente (sinon
// Chart.js garde le canvas et ses écouteurs en mémoire à chaque re-rendu).
// Chart.js est servi par un CDN : s'il n'a pas pu être chargé (premier lancement
// hors ligne), on affiche un repli discret au lieu de laisser l'exception
// remonter et casser le rendu de TOUTE la page.
export function makeChart(canvas, config, previous = null) {
  if (previous && typeof previous.destroy === 'function') {
    try { previous.destroy(); } catch (_) { /* instance déjà morte */ }
  }
  if (!canvas) return null;
  const Ctor = typeof Chart !== 'undefined' ? Chart : null;
  if (!Ctor) {
    const wrap = canvas.parentElement;
    if (wrap) wrap.innerHTML = '<div class="empty-state">Graphique indisponible hors ligne</div>';
    return null;
  }
  try { return new Ctor(canvas, config); } catch (_) { return null; }
}

export function fmtDateShort(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
}

// Date complète en français : « 3 août 2026 ». Format retenu partout où une
// date est affichée telle quelle (au lieu du brut « 2026-08-03 »).
export function fmtDateFull(iso) {
  if (!iso) return '';
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function fmtDateLong(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

// ---------- Jour consulté : en-tête de date et calendrier, communs aux onglets ----------
const isoLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ARROW_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>';

// ---------- Périodes des graphiques (comme l'app Santé) ----------
// Semaine et mois : 7 ou 30 jours glissants qui finissent aujourd'hui, offset
// en JOURS. Année : 12 mois glissants, offset en MOIS. Tout : depuis la
// première donnée (first), sans navigation.
// ext : la période élargie d'une période de chaque côté (jamais au delà
// d'aujourd'hui), pour que le graphique défile sous le doigt sans bord vide.
// ext.before / ext.after : unités disponibles avant / après la période visible.
const MONTH_FMT = { month: 'short' };
const daySpan = (s, e) => {
  const out = [];
  for (const d = new Date(s); d <= e; d.setDate(d.getDate() + 1)) out.push(isoLocal(d));
  return out;
};
export function periodRange(kind, offset = 0, first = null) {
  const t = new Date(); t.setHours(12, 0, 0, 0);
  let s; let e; let ext = null;
  if (kind === 'week' || kind === 'month') {
    const n = kind === 'week' ? 7 : 30;
    e = new Date(t); e.setDate(t.getDate() - offset);
    s = new Date(e); s.setDate(e.getDate() - n + 1);
    const after = Math.min(n, offset);
    const xs = new Date(s); xs.setDate(s.getDate() - n);
    const xe = new Date(e); xe.setDate(e.getDate() + after);
    ext = { days: daySpan(xs, xe), before: n, after };
  } else if (kind === 'year') {
    s = new Date(t.getFullYear(), t.getMonth() - 11 - offset, 1, 12);
    e = new Date(t.getFullYear(), t.getMonth() - offset + 1, 0, 12);
    if (e > t) e = new Date(t);
    const after = Math.min(12, offset);
    const xs = new Date(s.getFullYear(), s.getMonth() - 12, 1, 12);
    let xe = new Date(t.getFullYear(), t.getMonth() - offset + after + 1, 0, 12);
    if (xe > t) xe = new Date(t);
    ext = { days: daySpan(xs, xe), before: 12, after };
  } else {
    e = new Date(t);
    s = first ? new Date(first + 'T12:00:00') : new Date(t);
    const min = new Date(t); min.setDate(t.getDate() - 6);
    if (s > min) s = min;
  }
  const days = daySpan(s, e);
  if (!ext) ext = { days, before: 0, after: 0 };
  const y = e.getFullYear();
  const label = kind === 'year'
    ? `${cap(s.toLocaleDateString('fr-FR', MONTH_FMT))} ${s.getFullYear() !== y ? s.getFullYear() + ' ' : ''}à ${e.toLocaleDateString('fr-FR', MONTH_FMT)} ${y}`
    : `${s.getDate()} ${s.getMonth() !== e.getMonth() ? s.toLocaleDateString('fr-FR', MONTH_FMT) + ' ' : ''}au ${e.getDate()} ${e.toLocaleDateString('fr-FR', MONTH_FMT)} ${y}`;
  return { start: days[0], end: days[days.length - 1], days, label, all: kind === 'all', ext };
}

// Jours d'une période regroupés par mois (graphiques en barres, Année et Tout)
export function monthBuckets(days) {
  const by = new Map();
  for (const d of days) {
    const k = d.slice(0, 7);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(d);
  }
  return [...by.entries()].map(([k, ds]) => ({ days: ds, label: new Date(k + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'narrow' }) }));
}

// Libellés des périodes, communs à tous les graphiques
export const PERIODS = [['week', 'Semaine'], ['month', 'Mois'], ['year', 'Année'], ['all', 'Tout']];

// En-tête d'un graphique : valeur moyenne de la période et ses dates.
export function periodHead(range, avgHtml) {
  return `<div class="period-head"><div class="per-mid">${avgHtml}<span class="per-label">${range.label}</span></div></div>`;
}

// Barres d'un graphique défilant : B barres avant la période visible, T au
// total, V visibles. Le rail (.pg-track) déborde de la vue (.pg-view) des deux
// côtés ; data-pg garde B, A (barres après) et V pour pageBars.
export function pagerAttrs(B, T, V, gap) {
  return `data-pg="${B},${T - B - V},${V}" style="--pg-b:${B};--pg-t:${T};--pg-v:${V};--pg-gap:${gap}px"`;
}

// Glisser un graphique remonte le temps unité par unité (un jour, ou un mois
// en vue Année), comme dans l'app Santé : le tracé suit le doigt, garde son
// élan au lâcher, puis se cale sur l'unité la plus proche.
//   pitch() : pixels par unité ; before() / after() : unités disponibles à
//   gauche (passé) et à droite (jamais au delà d'aujourd'hui) ;
//   move(px) : décale le tracé ; commit(n) : n unités vers le passé (n < 0 :
//   vers aujourd'hui), le graphique se redessine à la nouvelle place.
const fnOf = (x) => (typeof x === 'function' ? x : () => x);
export function attachPeriodPager(zone, { pitch, before, after, move, commit }) {
  const bef = fnOf(before); const aft = fnOf(after);
  zone.classList.add('no-swipe');
  let st = null; let anim = 0; let draggedAt = 0;
  // Après un glissement, le clic qui suit n'ouvre pas la barre touchée
  zone.addEventListener('click', (e) => { if (Date.now() - draggedAt < 400) { e.stopPropagation(); e.preventDefault(); } }, true);
  const limit = (px) => {
    const p = pitch(); const hi = bef() * p; const lo = -aft() * p;
    return px > hi ? hi + (px - hi) * 0.3 : px < lo ? lo + (px - lo) * 0.3 : px;
  };
  zone.addEventListener('pointerdown', (e) => {
    if ((e.pointerType === 'mouse' && e.button !== 0) || (!bef() && !aft())) return;
    cancelAnimationFrame(anim);
    st = { id: e.pointerId, x: e.clientX, y: e.clientY, dir: null, px: 0, v: 0, lx: e.clientX, lt: e.timeStamp };
  });
  zone.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x; const dy = e.clientY - st.y;
    if (!st.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.dir = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
      if (st.dir === 'h' && zone.setPointerCapture) { try { zone.setPointerCapture(e.pointerId); } catch (_) { /* déjà relâché */ } }
    }
    if (st.dir !== 'h') return;
    const dt = e.timeStamp - st.lt;
    if (dt > 0) { st.v = st.v * 0.5 + ((e.clientX - st.lx) / dt) * 0.5; st.lx = e.clientX; st.lt = e.timeStamp; }
    st.px = limit(dx);
    move(st.px);
  });
  const end = (e) => {
    if (!st || e.pointerId !== st.id) return;
    const s = st; st = null;
    if (s.dir !== 'h') return;
    draggedAt = Date.now();
    const p = pitch();
    // L'élan prolonge le geste d'environ 150 ms, puis on se cale sur une unité
    const n = Math.max(-aft(), Math.min(bef(), Math.round((s.px + s.v * 150) / p)));
    const from = s.px; const to = n * p;
    const dur = reducedMotion() ? 0 : Math.min(320, Math.max(160, Math.abs(to - from) * 1.5));
    const t0 = performance.now();
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true; cancelAnimationFrame(anim);
      if (n) { haptic(); commit(n); } else move(0);
    };
    const step = (now) => {
      const k = dur ? Math.min(1, (now - t0) / dur) : 1;
      move(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) anim = requestAnimationFrame(step); else finish();
    };
    anim = requestAnimationFrame(step);
    setTimeout(finish, dur + 120); // l'appli passée en arrière-plan n'anime plus : on conclut quand même
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}

// Raccourci pour les graphiques en barres HTML (vue .pg-view et son rail).
export function pageBars(view, commit) {
  if (!view || !view.dataset.pg) return;
  const [B, A, V] = view.dataset.pg.split(',').map(Number);
  const track = view.querySelector('.pg-track');
  const gap = parseFloat(view.style.getPropertyValue('--pg-gap')) || 0;
  attachPeriodPager(view, {
    pitch: () => (view.clientWidth + gap) / V,
    before: B,
    after: A,
    move: (px) => { track.style.transform = px ? `translate3d(${px}px, 0, 0)` : ''; },
    commit,
  });
}

// ---------- Page posée par dessus un onglet ----------
// Elle arrive de la droite, l'onglet recule un peu, la barre du bas reste là.
// On la quitte par la flèche, en tirant depuis le bord gauche, ou par la barre.
export function openPage({ title, content, right = null, onClose = null }) {
  closePages();
  const page = el(`<section class="subpage" role="dialog" aria-label="${esc(title)}">
    <div class="sp-scroll"><header class="page-head">
      <div class="ph-side"><button type="button" class="round sp-back" aria-label="Retour">${ARROW_L}</button></div>
      <h2>${esc(title)}</h2>
      <div class="ph-side ph-right">${right ? `<button type="button" class="round sp-act" aria-label="${esc(right.label)}">${right.icon}</button>` : ''}</div>
    </header></div></section>`);
  page.firstElementChild.appendChild(content);
  const under = document.getElementById('app-container');
  let closed = false;
  const close = (still = false) => {
    if (closed) return;
    closed = true;
    page.style.transform = ''; page.style.transition = '';
    page.classList.remove('on');
    document.body.classList.remove('has-subpage');
    if (under) under.inert = false;
    if (still === true) page.remove(); else setTimeout(() => page.remove(), 400);
    if (onClose) onClose();
  };
  page._close = close;
  page.querySelector('.sp-back').addEventListener('click', () => { haptic(); close(); });
  if (right) page.querySelector('.sp-act').addEventListener('click', right.onClick);
  let x0 = null; let dx = 0;
  page.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX < 28 ? e.touches[0].clientX : null; dx = 0; }, { passive: true });
  page.addEventListener('touchmove', (e) => {
    if (x0 == null) return;
    if (e.cancelable) e.preventDefault(); // sinon le navigateur fait aussi son « retour » et quitte l'appli
    dx = Math.max(0, e.touches[0].clientX - x0);
    page.style.transition = 'none'; page.style.transform = `translate3d(${dx}px,0,0)`;
  }, { passive: false });
  const end = () => { if (x0 == null) return; x0 = null; if (dx > 90) close(); else { page.style.transition = ''; page.style.transform = ''; } };
  page.addEventListener('touchend', end); page.addEventListener('touchcancel', end);
  document.body.appendChild(page);
  void page.offsetWidth; // position de départ peinte avant de glisser
  page.classList.add('on');
  document.body.classList.add('has-subpage');
  if (under) under.inert = true;
  page.querySelector('.sp-back').focus({ preventScroll: true });
  return { close, page };
}
export function closePages() { document.querySelectorAll('.subpage').forEach((p) => p._close && p._close(true)); }

// ---------- Pièces communes de l'interface ----------
// Tête d'onglet : titre au centre, boutons ronds de chaque côté. Deux boutons à
// droite partagent une même capsule. items : [{ id, icon, label }]
export function pageHead({ title, left = [], right = [] }) {
  const btns = (l) => l.map((b) => `<button type="button" id="${b.id}" aria-label="${b.label}">${b.icon}</button>`).join('');
  return el(`<header class="page-head">
    <div class="ph-side">${left.length ? `<span class="ph-pill">${btns(left)}</span>` : ''}</div>
    <h1>${esc(title)}</h1>
    <div class="ph-side ph-right">${right.length ? `<span class="ph-pill">${btns(right)}</span>` : ''}</div>
  </header>`);
}

// Jauge à coupe oblique. Sous l'objectif : ce qui est fait, puis le reste en
// sourdine. Au delà : la coupe marque l'objectif, l'excédent continue plus clair.
// base : l'objectif d'avant régulation, la part retirée est hachurée au bout.
export function gaugeBar(v, goal, base = 0) {
  const over = goal > 0 && v > goal;
  const full = Math.max(v, goal * 1.06, base) || 1; // la coupe marque l'objectif, un peu avant le bout
  const pc = (x) => `${((Math.max(0, x) / full) * 100).toFixed(1)}%`;
  return `<span class="gauge${over ? ' over' : ''}" style="--p:${pc(Math.min(v, goal))};--g:${pc(goal)}">${!over && base > goal ? '<em></em>' : ''}<i></i><u></u></span>`;
}
const gap = (v, goal) => { const d = Math.round(v - goal); return `${d > 0 ? '+' : d < 0 ? '−' : ''}${fmtInt(Math.abs(d))}`; };
// Grand chiffre, jauge, objectif et écart. tw : clé d'animation (tweenValues)
export function metricHTML({ value, goal, unit, tw = '', base = 0 }) {
  return `<b class="num m-big"${tw ? ` data-tw="${tw}"` : ''}>${fmtInt(value)}</b>
    ${gaugeBar(value, goal, base)}
    <span class="m-foot"><span>sur <b>${fmtInt(goal)}</b> ${unit}</span><span class="m-gap"><b>${gap(value, goal)}</b> ${unit}</span></span>`;
}
export const gapText = gap;

// Barre segmentée en parallélogrammes, du jaune au rouge
export function segBar(v, goal, n = 20) {
  const on = goal ? Math.min(n, Math.round((v / goal) * n)) : 0;
  return `<span class="segs" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i${i < on ? ` style="background:hsl(${Math.round(50 - (36 * i) / (n - 1))} 100% ${Math.round(66 - (10 * i) / (n - 1))}%)"` : ''}></i>`).join('')}</span>`;
}

// Courbe miniature, point sur la dernière valeur
let sparkUid = 0;
export function sparkSVG(values) {
  if (!values || values.length < 2) return '';
  const min = Math.min(...values); const span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * 100, 34 - ((v - min) / span) * 28]);
  const id = `sp${++sparkUid}`;
  const [x, y] = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"><stop offset="0" stop-color="var(--go-a)"/><stop offset="1" stop-color="var(--go-b)"/></linearGradient></defs>
    <path d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="url(#${id})" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    <path d="M${x} ${y}h0.01" stroke="var(--hot)" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
}

// Jour consulté : jour précédent, date (ouvre le calendrier), puis retour à
// aujourd'hui et jour suivant quand on est sur un jour passé. Le jour choisi
// vaut pour tous les onglets. mark(iso) → '' | 'on' | 'ok' : point sous le jour
// dans le calendrier.
export function dateBar({ mark = null, onChange }) {
  const iso = getViewDate();
  const dt = new Date(iso + 'T12:00:00');
  const now = isViewingToday();
  const bar = el(`<div class="date-bar">
    <button type="button" class="round sm date-prev" aria-label="Jour précédent">${ARROW_L}</button>
    <button type="button" class="date-pick" aria-haspopup="dialog" aria-expanded="false" aria-label="${fmtDateLong(iso)}${now ? ', aujourd\'hui' : ''}, choisir un jour">${now ? 'Aujourd\'hui' : dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })}</button>
    <span class="date-next">${now ? '' : `<button type="button" class="round sm date-back" aria-label="Revenir à aujourd'hui">${icons.last}</button>`}<button type="button" class="round sm date-fwd" aria-label="Jour suivant" ${now ? 'disabled' : ''}>${icons.chevron}</button></span>
  </div>`);
  const change = (d) => { if (setViewDate(d)) { haptic(); onChange(); } };
  const shift = (n) => { const d = new Date(dt); d.setDate(d.getDate() + n); change(isoLocal(d)); };
  const pick = bar.querySelector('.date-pick');
  pick.addEventListener('click', () => openDayPicker(pick, { mark, onPick: change }));
  bar.querySelector('.date-prev').addEventListener('click', () => shift(-1));
  if (!now) {
    bar.querySelector('.date-back').addEventListener('click', () => change(null));
    bar.querySelector('.date-fwd').addEventListener('click', () => shift(1));
  }
  return bar;
}

export function openDayPicker(anchor, { mark = null, onPick }) {
  const today = isoLocal(new Date());
  const sel = getViewDate();
  let [y, m] = sel.split('-').map(Number); m -= 1;
  const [ty, tm] = today.split('-').map(Number);

  document.body.classList.add('overlay-open');
  const scrim = el(`<div class="scrim day-scrim">
    <div class="day-pop" role="dialog" aria-modal="true" aria-label="Choisir un jour">
      <div class="dp-head">
        <span class="dp-title" aria-live="polite"></span>
        <button type="button" class="icon-btn dp-prev" aria-label="Mois précédent">${ARROW_L}</button>
        <button type="button" class="icon-btn dp-next" aria-label="Mois suivant">${icons.chevron}</button>
      </div>
      <div class="dp-wd" aria-hidden="true">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="dp-grid"></div>
    </div>
  </div>`);
  const pop = scrim.querySelector('.day-pop');
  const grid = scrim.querySelector('.dp-grid');
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${Math.round(r.bottom + 8)}px`;

  const draw = () => {
    const first = new Date(y, m, 1);
    scrim.querySelector('.dp-title').textContent = cap(first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));
    scrim.querySelector('.dp-next').disabled = y > ty || (y === ty && m >= tm - 1);
    const offset = (first.getDay() + 6) % 7; // semaine commençant lundi
    const n = new Date(y, m + 1, 0).getDate();
    let html = '<span></span>'.repeat(offset);
    for (let d = 1; d <= n; d++) {
      const iso = isoLocal(new Date(y, m, d));
      const k = mark && iso <= today ? mark(iso) : '';
      const cls = `dp-day${iso === sel ? ' sel' : ''}${iso === today ? ' today' : ''}`;
      html += `<button type="button" class="${cls}" data-date="${iso}" ${iso > today ? 'disabled' : ''}
        aria-label="${fmtDateLong(iso)}" ${iso === sel ? 'aria-current="date"' : ''}>${d}${k ? `<i class="dp-mark ${k}"></i>` : ''}</button>`;
    }
    grid.innerHTML = html;
  };
  draw();

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    anchor.setAttribute('aria-expanded', 'false');
    scrim.classList.remove('visible');
    setTimeout(() => { scrim.remove(); releaseOverlayLock(); anchor.focus({ preventScroll: true }); }, 200);
  };
  scrim._close = close; // touche Échap
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) { close(); return; }
    if (e.target.closest('.dp-prev')) { m--; if (m < 0) { m = 11; y--; } draw(); return; }
    if (e.target.closest('.dp-next')) { m++; if (m > 11) { m = 0; y++; } draw(); return; }
    const b = e.target.closest('.dp-day');
    if (!b || b.disabled) return;
    close();
    onPick(b.dataset.date);
  });
  document.body.appendChild(scrim);
  anchor.setAttribute('aria-expanded', 'true');
  requestAnimationFrame(() => {
    scrim.classList.add('visible');
    (grid.querySelector('.dp-day.sel') || grid.querySelector('.dp-day')).focus({ preventScroll: true });
  });
  return { close };
}
