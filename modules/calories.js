// Page Calories, ouverte depuis l'accueil et Nutrition : la journée, son écart
// en une phrase, et deux semaines de barres face à l'objectif.
import { store, todayISO } from '../utils/storage.js';
import { el, icons, dateBar, fmtDateLong, fmtDateShort, fmtInt, haptic, metricHTML, openPage, tweenValues } from '../utils/ui.js';
import { getViewDate, goToPage, setViewDate, PAGE_NUTRITION } from '../utils/nav.js';
import { macroGoalsFor, openMacroGoalsSheet, openNutritionStats, openSmoothingSheet } from './nutrition.js';

const DAYS = 14;
const ASK_DAYS = 3;   // au delà, un écart laissé sans réponse est oublié
const NEAR = 100;     // à 100 kcal près, l'objectif est atteint

// Objectif du jour avant qu'une régulation ne l'abaisse (0 sinon)
export function baseGoal(date) {
  const day = store.userData.nutrition.byDate[date];
  return day && day.smoothed && day.smoothed.delta < 0 ? macroGoalsFor(date).kcalGoal - day.smoothed.delta : 0;
}

const shift = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Où en est l'écart d'un jour : '' (rien à dire), 'ok', 'reg', 'due' ou 'off'
export function gapState(date) {
  const day = store.userData.nutrition.byDate[date];
  if (!day || !day.meals || !day.meals.length) return '';
  const gap = store.dayTotals(date).kcal - macroGoalsFor(date).kcalGoal;
  if (Math.abs(gap) <= NEAR) return 'ok';
  if (store.findCalorieSmoothing(date)) return 'reg';
  if (day.gapOff) return 'off';
  return date < todayISO() && date >= todayISO(-ASK_DAYS) ? 'due' : '';
}

function words(date) {
  const today = date === todayISO();
  const day = store.userData.nutrition.byDate[date];
  const goal = macroGoalsFor(date).kcalGoal;
  const eaten = Math.round(store.dayTotals(date).kcal);
  const gap = eaten - goal;
  const kcal = `<b>${fmtInt(Math.abs(gap))} kcal</b>`;
  if (!day || !day.meals || !day.meals.length) return { say: today ? 'Rien de noté pour l\'instant.' : 'Rien de noté ce jour là.', msg: `Ton objectif ${today ? 'est' : 'était'} de ${fmtInt(goal)} kcal.` };
  const state = gapState(date);
  const aim = day.smoothed ? `ta régulation ${today ? 'vise' : 'visait'} ${fmtInt(goal)} kcal` : `ton objectif ${today ? 'est' : 'était'} de ${fmtInt(goal)} kcal`;
  let msg = `${today ? 'Aujourd\'hui' : 'Ce jour là'}, ${aim} : tu en as mangé ${fmtInt(eaten)}.`;
  if (state === 'reg') { const r = store.findCalorieSmoothing(date).days; msg += ` Écart réparti jusqu'au ${fmtDateShort(r[r.length - 1].date)}.`; }
  if (state === 'due') msg += ' Répartis cet écart sur les jours suivants, ou laisse le.';
  if (state === 'off') msg += ' Tu as laissé tomber cet écart.';
  if (state === 'ok') return { say: `Ton objectif <b class="up">est atteint</b>.`, msg };
  if (gap > 0) return { say: today ? `Tu as ${kcal} en trop.` : `Le soir, tu avais ${kcal} en trop.`, msg };
  return { say: today ? `Il te reste ${kcal}.` : `Le soir, il te restait ${kcal}.`, msg };
}

const short = (v) => (v >= 1000 ? `${String(Math.round(v / 100) / 10)}k` : String(v));

function chartHTML(sel) {
  const end = shift(sel, 2) < todayISO() ? shift(sel, 2) : todayISO();
  const cols = Array.from({ length: DAYS }, (_, i) => {
    const d = shift(end, i - DAYS + 1);
    return { d, v: store.dayTotals(d).kcal, goal: macroGoalsFor(d).kcalGoal, state: gapState(d) };
  });
  const max = Math.max(...cols.map((c) => Math.max(c.v, c.goal))) * 1.05 || 1;
  const pc = (v) => `${((v / max) * 100).toFixed(2)}%`;
  const goal = cols.find((c) => c.d === sel) || cols[cols.length - 1];
  return `<div class="cal-chart"><div class="cal-cols">${cols.map((c) => {
    const low = Math.min(c.v, c.goal);
    const label = `${fmtDateLong(c.d)}, ${fmtInt(c.v)} kcal sur ${fmtInt(c.goal)}`;
    return `<button type="button" class="cc${c.d === sel ? ' sel' : ''}${c.v > c.goal ? ' over' : ''} s-${c.state || 'none'}" data-d="${c.d}" aria-label="${label}" ${c.d === sel ? 'aria-current="date"' : ''}>
      ${c.v ? `<i class="cc-bar" style="height:${pc(low)}"></i><i class="cc-gap" style="bottom:${pc(low)};height:${pc(Math.abs(c.v - c.goal))}"></i>` : ''}
      <i class="cc-goal" style="bottom:${pc(c.goal)}"></i></button>`;
  }).join('')}</div><span class="cal-axis" style="bottom:${pc(goal.goal)}">${short(goal.goal)}</span><span class="cal-axis" style="bottom:0">0</span></div>
  <div class="cal-legend"><span><i class="lg-reg"></i>régulé</span><span><i class="lg-due"></i>encore dû</span><span><i class="lg-off"></i>lâché</span></div>`;
}

export function openCaloriesPage(onClose = null) {
  const root = el('<div class="cal-page"><div class="cal-date"></div><div class="cal-zone"></div></div>');
  let shown = getViewDate();

  const day = (date) => {
    const goal = macroGoalsFor(date).kcalGoal;
    const eaten = Math.round(store.dayTotals(date).kcal);
    const w = words(date);
    const state = gapState(date);
    const first = Object.entries(store.userData.nutrition.byDate).filter(([, x]) => x.meals && x.meals.length).map(([d]) => d).sort()[0];
    // Sous l'objectif en pleine journée, il n'y a encore rien à répartir
    const can = eaten > 0 && Math.abs(eaten - goal) > NEAR && (eaten > goal || date < todayISO() || new Date().getHours() >= 20);
    const node = el(`<div class="kc-day">
      <button type="button" class="band metric c-kcal" id="cal-total" aria-label="Voir les repas">${metricHTML({ value: eaten, goal, unit: 'kcal', tw: 'c-kcal', base: baseGoal(date) })}${icons.chevron}</button>
      <p class="say big">${w.say}</p><p class="say small">${w.msg}</p>
      ${can ? `<button type="button" class="btn btn-secondary btn-sm" id="cal-reg">${state === 'reg' ? 'Modifier la régulation' : 'Réguler cet écart'}</button>` : ''}
      ${chartHTML(date)}
      <button type="button" class="outline-card c-kcal" id="cal-hist"><span class="oc-t"><b>Historique</b><small>Les calories et les macros${first ? ` depuis le ${fmtDateShort(first)}` : ''}</small></span>${icons.chevron}</button>
    </div>`);
    node.querySelector('#cal-total').addEventListener('click', () => { pg.close(); goToPage(PAGE_NUTRITION); });
    node.querySelector('#cal-hist').addEventListener('click', openNutritionStats);
    const reg = node.querySelector('#cal-reg');
    if (reg) reg.addEventListener('click', () => openSmoothingSheet(draw, date, goal - eaten));
    node.querySelector('.cal-cols').addEventListener('click', (e) => {
      const b = e.target.closest('.cc');
      if (b && setViewDate(b.dataset.d === todayISO() ? null : b.dataset.d)) { haptic(); draw(); }
    });
    return node;
  };

  // Changer de jour : la journée part d'un côté, l'autre arrive en face
  const draw = () => {
    const date = getViewDate();
    const zone = root.querySelector('.cal-zone');
    const dir = Math.sign(date.localeCompare(shown));
    shown = date;
    root.querySelector('.cal-date').replaceChildren(dateBar({ onChange: draw, mark: (d) => ({ ok: 'ok', '': store.dayTotals(d).kcal ? 'on' : '' }[gapState(d)] ?? 'on') }));
    const old = zone.lastElementChild;
    const next = day(date);
    const still = !next.animate || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!old || !dir || still) { zone.replaceChildren(next); tweenValues(zone); return; }
    zone.replaceChildren(old, next);
    old.classList.add('gone'); old.inert = true;
    const opt = { duration: 380, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };
    next.animate([{ transform: `translate3d(${dir * 100}%,0,0)` }, { transform: 'none' }], opt);
    old.animate([{ transform: 'none' }, { transform: `translate3d(${-dir * 100}%,0,0)` }], opt).onfinish = () => old.remove();
  };

  const pg = openPage({
    title: 'Calories', content: root, onClose,
    right: { icon: icons.edit, label: 'Objectifs', onClick: () => openMacroGoalsSheet(draw) },
  });
  draw();
  return pg;
}
