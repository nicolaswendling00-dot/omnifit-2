// Roulette de valeurs : trois lignes visibles, la valeur retenue au milieu.
// On la fait défiler, on touche une ligne pour la prendre, ou on touche celle
// du milieu pour taper le nombre.
import { el, haptic } from './ui.js';

const ROW = 42; // hauteur d'une ligne, la même que --row dans da.css

export function wheel({ label, unit, values, value, last = null, tip = null, onChange }) {
  const list = [...new Set([...values, value, last, tip].filter((v) => v != null && v >= 0))].sort((a, b) => a - b);
  const node = el(`<div class="wheel" role="spinbutton" tabindex="0" aria-label="${label}">
    <div class="wh-list">${list.map((v) => `<div class="wh-row${v === last ? ' last' : ''}${v === tip ? ' tip' : ''}">${v}</div>`).join('')}</div>
    <span class="wh-unit" aria-hidden="true">${unit}</span></div>`);
  const box = node.firstElementChild;
  let at = 0; let timer = null;
  const mark = (i) => {
    box.children[at].classList.remove('on');
    at = i;
    box.children[at].classList.add('on');
    node.setAttribute('aria-valuenow', list[at]);
    node.setAttribute('aria-valuetext', `${list[at]} ${unit}`);
  };
  const nearest = (v) => list.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(list[b] - v) ? i : b), 0);
  // Placer sans prévenir : la valeur vient de la séance, pas du doigt
  const set = (v) => { mark(nearest(v)); clearTimeout(timer); box.scrollTop = at * ROW; };
  const choose = (i) => {
    i = Math.max(0, Math.min(list.length - 1, i));
    if (i === at) return;
    mark(i); box.scrollTop = at * ROW; haptic(); onChange(list[at]);
  };
  let told = value;
  box.addEventListener('scroll', () => {
    if (!box.clientHeight) return; // cachée pendant le repos : son retour à zéro n'est pas un choix
    const i = Math.max(0, Math.min(list.length - 1, Math.round(box.scrollTop / ROW)));
    if (i !== at) mark(i);
    clearTimeout(timer);
    timer = setTimeout(() => { if (box.clientHeight && list[at] !== told) { told = list[at]; haptic(); onChange(told); } }, 120);
  }, { passive: true });
  box.addEventListener('click', (e) => {
    const row = e.target.closest('.wh-row');
    if (!row) return;
    const i = [...box.children].indexOf(row);
    if (i !== at) { box.scrollTo ? box.scrollTo({ top: i * ROW, behavior: 'smooth' }) : choose(i); return; }
    const inp = el(`<input class="wh-type" type="number" inputmode="decimal" min="0" step="any" value="${list[at]}" aria-label="${label}">`);
    const done = (keep) => {
      if (!inp.isConnected) return;
      const v = Math.round(parseFloat(inp.value) * 100) / 100;
      inp.remove();
      if (!keep || Number.isNaN(v) || v < 0 || v > 9999 || v === list[at]) return;
      // Une valeur hors de la roulette y prend sa place
      if (!list.includes(v)) {
        const k = list.findIndex((x) => x > v); const j = k < 0 ? list.length : k;
        box.children[at].classList.remove('on');
        list.splice(j, 0, v);
        box.insertBefore(el(`<div class="wh-row">${v}</div>`), box.children[j] || null);
        at = j;
      }
      set(v); told = v; haptic(); onChange(v);
    };
    inp.addEventListener('blur', () => done(true));
    inp.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); });
    node.appendChild(inp); inp.focus(); inp.select();
  });
  node.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (d) { e.preventDefault(); choose(at + d); told = list[at]; }
  });
  mark(nearest(value));
  return { node, set: (v) => { told = v; set(v); }, get value() { return list[at]; } };
}
