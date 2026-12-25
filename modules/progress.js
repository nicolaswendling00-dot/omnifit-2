// OmniFit 2 : page Progression. Aucun classement, seulement soi même : de
// combien la force a changé, par muscle, par exercice, puis séance par séance.
import { store, todayISO } from '../utils/storage.js';
import { MUSCLES } from '../data/exercises.js';
import { weeklySetsByMuscle } from '../utils/math.js';
import { el, esc, icons, fmtNum, haptic, pageHead, segBar, sparkSVG } from '../utils/ui.js';
import { bodyMapSVG } from '../utils/bodyMap.js';
import { goToPage, PAGE_WORKOUT } from '../utils/nav.js';
import {
  gainMap, strengthIndex, signed, median, trendCls, exoThumb, exerciseLookup, workoutRow,
  openExerciseDetailSheet, openMuscleChart, openExerciseBrowser, improvementSection, sessionImprovementsByDate, sessionImpState,
} from './workout.js';

const WINDOWS = [[30, '1 mois'], [90, '3 mois'], [365, '1 an']];
const GROUPS = [...new Set(MUSCLES.map((m) => m.group))];
const BACK = new Set(['Dos']);
let days = 90;
let picked = null; // groupe affiché (sinon le prioritaire)

const topGroup = (def) => {
  const p = [...def.primaryMuscles].sort((a, b) => b.p - a.p)[0];
  return p ? MUSCLES.find((m) => m.id === p.m)?.group : null;
};

// Pour chaque groupe : séries par semaine, part de l'objectif de volume,
// évolution médiane de ses exercices et ses exercices les plus faits.
export function groupStats(win = days) {
  const { workouts, settings } = store.userData;
  const from = todayISO(-win);
  const inWin = workouts.filter((w) => w.date >= from);
  if (!inWin.length) return [];
  const first = inWin.reduce((a, w) => (w.date < a ? w.date : a), todayISO());
  const weeks = Math.max(1, (new Date(todayISO()) - new Date(first)) / 86400000 / 7);
  const byMuscle = weeklySetsByMuscle(inWin, exerciseLookup, from, todayISO(), settings.secondaryRatio);
  const gains = gainMap(win);
  const out = GROUPS.map((name) => ({ name, sets: 0, done: 0, goal: 0, exos: {}, pct: null }));
  const of = (n) => out.find((g) => g.name === n);
  for (const m of MUSCLES) { const g = of(m.group); g.done += (byMuscle[m.id] || 0) / weeks; g.goal += settings.volumeGoals[m.id] || 0; }
  for (const w of inWin) {
    for (const wx of w.exercises) {
      const def = exerciseLookup(wx.exerciseId);
      const g = def && of(topGroup(def));
      if (!g) continue;
      g.sets += wx.sets.length / weeks;
      g.exos[wx.exerciseId] = (g.exos[wx.exerciseId] || 0) + 1;
    }
  }
  for (const g of out) {
    const p = Object.keys(g.exos).map((id) => gains[id] && gains[id].pct).filter((v) => v != null);
    if (p.length) g.pct = Math.round(median(p) * 10) / 10;
    g.ratio = g.goal ? g.done / g.goal : 1;
    g.exos = Object.entries(g.exos).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }
  // Prioritaire : le plus loin de son objectif de volume, s'il en est vraiment loin
  const late = [...out].sort((a, b) => a.ratio - b.ratio)[0];
  if (late.ratio < 0.8) late.priority = true;
  return out;
}

function muscleCard(g) {
  const label = WINDOWS.find(([d]) => d === days)[1];
  const card = el(`<div class="mus-card">
    <button type="button" class="mc-head"><b>${g.name}</b>${icons.chevron}</button>
    <div class="mc-line">${g.priority ? '<span class="tag-hot">Priorité</span>' : `<span class="mc-vol">${Math.round(g.ratio * 100)} % du volume visé</span>`}<span class="mc-win">${label}</span></div>
    <div class="mc-nums"><span><b class="num hot">${fmtNum(Math.round(g.sets))}</b> séries / sem.</span>
      <span>${g.pct == null ? '<b class="num">à suivre</b>' : `<b class="num">${signed(g.pct)}</b> de charge`}</span></div>
    ${segBar(Math.min(g.done, g.goal), g.goal)}
    <div class="mc-exos">${g.exos.length ? g.exos.slice(0, 5).map((id) => `<button type="button" data-x="${id}" aria-label="${esc(exerciseLookup(id).name)}">${exoThumb(id, 54)}</button>`).join('') : '<span class="muted">Aucun exercice sur la période</span>'}</div>
  </div>`);
  card.querySelector('.mc-head').addEventListener('click', () => {
    // Le muscle du groupe le plus travaillé par ses exercices
    const def = g.exos.length && exerciseLookup(g.exos[0]);
    const m = (def && def.primaryMuscles.find((x) => MUSCLES.find((y) => y.id === x.m).group === g.name));
    openMuscleChart(m ? m.m : MUSCLES.find((x) => x.group === g.name).id);
  });
  card.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', () => openExerciseDetailSheet(b.dataset.x)));
  return card;
}

export function render(container) {
  const rerender = () => render(container);
  const idx = strengthIndex(days);
  const groups = groupStats(days);
  container.innerHTML = '';
  const root = el(`<div class="pr-page">
    <div class="slants center" id="pr-win">${WINDOWS.map(([d, l]) => `<button data-d="${d}" class="${d === days ? 'on' : ''}" aria-pressed="${d === days}"><span>${l}</span></button>`).join('')}</div>
  </div>`);
  root.prepend(pageHead({ title: 'Progression', right: [{ id: 'pr-search', icon: icons.search, label: 'Chercher un exercice' }] }));
  container.appendChild(root);
  root.querySelector('#pr-search').addEventListener('click', openExerciseBrowser);
  root.querySelector('#pr-win').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || +b.dataset.d === days) return;
    days = +b.dataset.d; haptic(); rerender();
  });

  if (!groups.length) {
    const none = store.userData.workouts.length ? 'Aucune séance sur cette période.' : 'Ta progression s\'écrit séance après séance.';
    root.appendChild(el(`<div class="pr-empty">${bodyMapSVG({}, { view: 'f', shorts: true, crop: [0, 0, 134, 190], size: 330 })}<p class="say big">${none}</p><button type="button" class="btn btn-go btn-block">Ouvrir la musculation</button></div>`));
    root.querySelector('.pr-empty .btn').addEventListener('click', () => goToPage(PAGE_WORKOUT));
    return;
  }

  // La force d'ensemble
  root.appendChild(el(`<section class="band pr-global">
    ${idx ? `<b class="num pr-big ${trendCls(idx.pct)}">${signed(idx.pct)}</b>
      <p class="say">${idx.pct > 0 ? `Tu es <b class="up">plus fort</b> sur ${idx.up} exercice${idx.up > 1 ? 's' : ''} sur ${idx.n}.` : idx.pct < 0 ? `Tu as progressé sur ${idx.up} exercice${idx.up > 1 ? 's' : ''} sur ${idx.n}, <b class="warn">le reste recule</b>.` : 'Ta force est <b>stable</b>.'}</p>
      <div class="pr-curve">${sparkSVG(idx.series)}</div>` : '<p class="say">Refais un même exercice <b>une deuxième fois</b> et ta courbe commence.</p>'}
  </section>`));

  // Par muscle
  const g = groups.find((x) => x.name === picked) || groups.find((x) => x.priority) || groups[0];
  const lit = Object.fromEntries(MUSCLES.filter((m) => m.group === g.name).map((m) => [m.id, 1]));
  const secM = el(`<section class="pr-mus">
    <h2 class="big-h">Par muscle</h2>
    <div class="slants no-swipe" id="pr-groups">${groups.map((x) => `<button data-g="${x.name}" class="${x === g ? 'on' : ''}" aria-pressed="${x === g}"><span>${x.name}</span></button>`).join('')}</div>
    <div class="pr-body">${bodyMapSVG(lit, { view: BACK.has(g.name) ? 'b' : 'f', size: 520, flat: 'var(--hot)' })}</div>
  </section>`);
  secM.appendChild(muscleCard(g));
  root.appendChild(secM);
  const strip = secM.querySelector('#pr-groups');
  strip.scrollLeft = strip.querySelector('.on').offsetLeft - 60; // le groupe choisi est visible
  const pick = (name) => {
    const x = secM.querySelector('#pr-groups').scrollLeft;
    picked = name; haptic(); rerender();
    container.querySelector('#pr-groups').scrollLeft = x;
  };
  secM.querySelector('#pr-groups').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b.dataset.g); });
  secM.querySelector('.pr-body').addEventListener('click', (e) => {
    const u = e.target.closest('[data-m]');
    const m = u && MUSCLES.find((x) => x.id === u.dataset.m);
    if (m) pick(m.group);
  });

  // Par exercice, du plus progressé au moins progressé
  const list = Object.entries(gainMap(days)).filter(([id, x]) => x.pct != null && exerciseLookup(id)).sort((a, b) => b[1].pct - a[1].pct);
  const secE = el(`<section><h2 class="big-h">Par exercice</h2><div id="pr-exos">${list.length ? '' : '<div class="empty-state">Il faut deux séances du même exercice</div>'}</div></section>`);
  const host = secE.querySelector('#pr-exos');
  const add = (rows) => rows.forEach(([id, x]) => {
    const b = el(`<button type="button" class="line-row">${exoThumb(id, 52)}<span class="lr-t"><b>${esc(exerciseLookup(id).name)}</b><small>${x.pts.length} séances</small></span><span class="lr-spark">${sparkSVG(x.pts.map((p) => p.v))}</span><span class="gain num ${trendCls(x.pct)}">${signed(x.pct)}</span></button>`);
    b.addEventListener('click', () => openExerciseDetailSheet(id));
    host.appendChild(b);
  });
  add(list.slice(0, 6));
  if (list.length > 6) {
    const more = el(`<button type="button" class="btn btn-secondary btn-block">Voir les ${list.length} exercices</button>`);
    more.addEventListener('click', () => { more.remove(); add(list.slice(6)); });
    secE.appendChild(more);
  }
  root.appendChild(secE);

  // Par séance
  const recent = [...store.userData.workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const secS = el('<section><h2 class="big-h">Par séance</h2></section>');
  secS.appendChild(improvementSection(sessionImprovementsByDate(), sessionImpState));
  recent.forEach((w) => secS.appendChild(workoutRow(w)));
  root.appendChild(secS);
}
