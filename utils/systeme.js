// Méthode du Système Fluide (Lucas Gouiffes) : des phases enchaînées, un palier
// à la fois, des écarts régulés. Les phases viennent du site officiel ; les
// seuils chiffrés (durées, tailles de palier) n'y sont pas publiés, ce sont les nôtres.
import { store, todayISO } from './storage.js';

export const PHASES = [
  { v: 'Pré-préparation', t: 'Pré préparation', d: 'Stabiliser ton poids et monter tes pas avant la sèche' },
  { v: 'Perte de poids', t: 'Descente calorique', d: 'La sèche : le poids descend, un palier à la fois' },
  { v: 'Régime inversé', t: 'Régime inversé', d: 'Remonter les calories par petits paliers' },
  { v: 'Prise de muscle', t: 'Prise de masse', d: 'Construire du muscle, poids en hausse' },
  { v: 'Reset', t: 'Reset', d: 'Souffler à ta maintenance avant de repartir' },
  { v: 'Recomposition', t: 'Maintenance', d: 'Poids stable, recomposition corporelle' },
];
export const phaseOf = (type) => PHASES.find((p) => p.v === type) || PHASES[5];
export const setPhase = (type) => store.saveUserData({ goal: { type, since: todayISO() } });

const dayNum = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
export const daysSince = (iso) => (iso ? dayNum(todayISO()) - dayNum(iso) : null);

// Phase suivante à proposer, ou null. `stable` : poids sans tendance nette.
export function nextPhase(type, days, stable) {
  if (days == null) return null;
  if (type === 'Pré-préparation' && days >= 14 && stable) return { v: 'Perte de poids', why: 'Ton poids est stable depuis deux semaines, tu peux couper.' };
  if (type === 'Perte de poids' && days >= 84) return { v: 'Régime inversé', why: 'Douze semaines de déficit : remonte tes calories petit à petit.' };
  if (type === 'Régime inversé' && days >= 56) return { v: 'Prise de muscle', why: 'Tes calories sont remontées, tu peux construire.' };
  if (type === 'Prise de muscle' && days >= 112) return { v: 'Pré-préparation', why: 'Seize semaines de prise : prépare la sèche.' };
  if (type === 'Reset' && days >= 14) return { v: 'Perte de poids', why: 'Deux semaines de pause, tu peux repartir.' };
  return null;
}

// Moyenne des pesées sur les `n` jours qui finissent à `date`, sans celles mises de côté
export function trendAt(weights, date, n) {
  const end = dayNum(date);
  const v = weights.filter((w) => { const d = dayNum(w.date); return !w.off && d <= end && d > end - n; }).map((w) => w.value);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

// Solde des écarts en cours de régulation : ce qu'il reste à partir d'aujourd'hui
export function regulation() {
  const days = Object.entries(store.userData.nutrition.byDate).filter(([d, x]) => d >= todayISO() && x && x.smoothed).sort(([a], [b]) => a.localeCompare(b));
  return days.length ? { left: days.reduce((a, [, x]) => a + x.smoothed.delta, 0), until: days[days.length - 1][0] } : null;
}

// ---------- Recette partagée par un lien ----------
// Tout est dans l'ancre du lien : rien ne passe par un serveur.
const NUMS = ['prot', 'carbs', 'fat', 'fiber'];
const num = (v) => (Number.isFinite(+v) && +v > 0 ? Math.min(1e5, +v) : 0);
const macros = (o) => Object.fromEntries(NUMS.map((k) => [k, num(o && o[k])]));
export function recipeLink(r) {
  const data = { n: r.name, ...macros(r), i: (r.ingredients || []).map((x) => ({ n: x.name, w: x.weight, p: macros(x.per100) })) };
  const bin = Array.from(new TextEncoder().encode(JSON.stringify(data)), (c) => String.fromCharCode(c)).join('');
  return `${window.location.origin}${window.location.pathname}#recette=${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
// Le lien vient d'ailleurs : on ne garde que des champs connus, bornés.
export function recipeFromLink(text) {
  const m = /#recette=([\w-]+)/.exec(text || '');
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    const name = String(d.n || '').trim().slice(0, 80);
    if (!name) return null;
    const ingredients = (Array.isArray(d.i) ? d.i : []).slice(0, 60).map((x) => {
      const per100 = macros(x.p); const weight = num(x.w);
      return { name: String(x.n || '').slice(0, 80), per100, weight, ...Object.fromEntries(NUMS.map((k) => [k, Math.round(per100[k] * weight / 10) / 10])) };
    });
    return { name, ...macros(d), ingredients };
  } catch (_) { return null; }
}
