// OmniFit : page Aujourd'hui. Le corps à gauche, la journée à droite.
import { store, todayISO } from '../utils/storage.js';
import { PHASES, phaseOf, setPhase, trendAt } from '../utils/systeme.js';
import { el, esc, icons, openModal, openSheet, toast, haptic, makeChart, fmtDateFull, attachSwipeToDelete, dateBar, metricHTML, periodRange, PERIODS, periodHead, attachPeriodPager, fmtNum, openDayPicker, openPage, tweenValues } from '../utils/ui.js';
import { lineChartOptions, lineDataset } from '../utils/charts.js';
import { goToPage, PAGE_WORKOUT, getViewDate, setViewDate, isViewingToday } from '../utils/nav.js';
import { weeklySetsByMuscle } from '../utils/math.js';
import { bodyMapSVG, bestView, homeFigureSVG, isLegDay } from '../utils/bodyMap.js';
import { exerciseLookup, openStartSessionSheet, openWorkoutDetail, recordsBetween, suggestRoutine, routinePlan, workoutTitle, workoutIntensity } from './workout.js';
import { macroGoalsFor, coachState, renderCoachCard } from './nutrition.js';
import { baseGoal, openCaloriesPage } from './calories.js';
import { openSettings } from './settings.js';
import { openStepsSheet, openLogStepsModal, stepGoalFor } from './activity.js';

let weightChart = null;
let smaVisible = true;
let caloriesVisible = false;


function openLogWeightModal(rerender, prefill = null) {
  const form = el(`<div class="field-stack">
    <label class="field"><span>Poids (kg)</span><input id="w-value" type="number" step="0.1" inputmode="decimal" placeholder="75.2" value="${prefill ? prefill.value : ''}" autofocus></label>
    <label class="field"><span>Date</span><input id="w-date" type="date" value="${prefill ? prefill.date : getViewDate()}"></label>
    <label class="settings-row"><span><span class="row-label">Mettre de côté</span><span class="row-sub" style="display:block">Gardée sur la courbe, ignorée par la tendance</span></span><span class="switch"><input id="w-off" type="checkbox" ${prefill && prefill.off ? 'checked' : ''}><span class="slider"></span></span></label>
  </div>`);
  openModal({
    title: prefill ? 'Modifier le poids' : 'Ajouter une pesée',
    content: form,
    actions: [
      { label: 'Annuler' },
      {
        label: 'Enregistrer', variant: 'btn-primary',
        onClick: (body) => {
          const v = parseFloat(body.querySelector('#w-value').value);
          const d = body.querySelector('#w-date').value;
          if (!v || !d) { toast('Valeur invalide', 'error'); return 'keep'; }
          store.addWeightLog(d, v, body.querySelector('#w-off').checked);
          haptic();
          rerender();
        },
      },
    ],
  });
}

function openChartModal(rerender) {
  const recent = [...store.userData.weights].slice(-8).reverse();
  const content = el(`<div>
    <div class="segment" id="w-range" style="margin-bottom:10px">
      ${PERIODS.map(([v, lbl]) => `<button data-r="${v}" class="${v === weightRange ? 'active' : ''}">${lbl}</button>`).join('')}
    </div>
    <div id="w-head"></div>
    <div class="chart-wrap" id="w-zone" style="height:240px"><canvas id="weight-chart"></canvas></div>
    <div class="chart-chips">
      <button type="button" class="chart-chip" id="btn-toggle-sma" aria-pressed="${smaVisible}" style="--c:#F2BF56"><i></i>Tendance</button>
      <button type="button" class="chart-chip" id="btn-toggle-cal" aria-pressed="${caloriesVisible}" style="--c:#1AB2AE"><i></i>Calories</button>
    </div>
    <div class="trend-pick"><span>Tendance sur</span><div class="segment" id="w-trend">${[3, 5, 7].map((n) => `<button data-n="${n}" class="${n === store.userData.settings.trendDays ? 'active' : ''}">${n} jours</button>`).join('')}</div></div>
    <div class="w-modal-actions">
      <button class="btn btn-primary btn-sm" id="btn-log-weight">${icons.plus} Ajouter une pesée</button>
    </div>
    <h3 class="sheet-h">Pesées récentes</h3>
    <div id="w-recent">${recent.length ? '' : '<div class="empty-state">Aucune pesée</div>'}</div>
  </div>`);
  // À la fermeture, on détruit le graphique : sans ça il garde une référence sur
  // un canvas retiré du DOM (et ses écouteurs de redimensionnement).
  const modal = openModal({
    title: 'Poids',
    content,
    actions: [],
    onClose: () => {
      if (weightChart) { try { weightChart.destroy(); } catch (_) { /* déjà détruit */ } weightChart = null; }
    },
  });
  let wOffset = 0;
  let R = null;
  const draw = (still = false) => {
    R = periodRange(weightRange, wOffset, store.userData.weights.reduce((m, w) => (!m || w.date < m ? w.date : m), null));
    const ws = store.userData.weights.filter((w) => w.date >= R.start && w.date <= R.end);
    const avg = ws.length ? (ws.reduce((a, w) => a + w.value, 0) / ws.length).toFixed(1) : null;
    content.querySelector('#w-head').innerHTML = periodHead(R, `<span class="per-avg">${avg ? `<b class="num">${fmtNum(avg)}</b> kg en moyenne` : 'Aucune pesée'}</span>`);
    renderWeightChart(content.querySelector('#weight-chart'), R, still);
  };
  // Glisser la courbe : l'axe des dates suit le doigt (jour par jour, ou mois
  // par mois en vue Année), la courbe des jours voisins est déjà dessinée.
  const perDay = () => { const a = weightChart && weightChart.chartArea; return a ? a.width / Math.max(1, R.days.length - 1) : 1; };
  attachPeriodPager(content.querySelector('#w-zone'), {
    pitch: () => (weightRange === 'year' ? perDay() * R.days.length / 12 : perDay()),
    before: () => R.ext.before,
    after: () => R.ext.after,
    move: (px) => {
      if (!weightChart || !weightChart.options) return;
      const x = weightChart.options.scales.x; const i0 = R.ext.days.indexOf(R.start);
      x.min = i0 - px / perDay(); x.max = x.min + R.days.length - 1;
      weightChart.update('none');
    },
    commit: (n) => { wOffset += n; draw(true); },
  });
  content.querySelector('#w-range').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    weightRange = b.dataset.r;
    wOffset = 0;
    content.querySelectorAll('#w-range button').forEach((x) => x.classList.toggle('active', x === b));
    draw();
    haptic();
  });
  // Les actions poids vivent ici plutôt que sur l'accueil, qui reste un écran
  // de lecture : on ouvre la carte Poids, on voit la courbe, on agit.
  content.querySelector('#btn-log-weight').addEventListener('click', () => {
    modal.close();
    openLogWeightModal(rerender || (() => {}));
  });
  content.querySelector('#w-trend').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    store.saveUserData({ settings: { trendDays: +b.dataset.n } });
    content.querySelectorAll('#w-trend button').forEach((x) => x.classList.toggle('active', x === b));
    draw(); haptic(); if (rerender) rerender();
  });
  content.querySelector('#btn-toggle-sma').addEventListener('click', (e) => {
    smaVisible = !smaVisible;
    e.currentTarget.setAttribute('aria-pressed', smaVisible);
    draw();
  });
  content.querySelector('#btn-toggle-cal').addEventListener('click', (e) => {
    caloriesVisible = !caloriesVisible;
    e.currentTarget.setAttribute('aria-pressed', caloriesVisible);
    draw();
  });
  const rec = content.querySelector('#w-recent');
  const drawRecent = () => {
    const list = [...store.userData.weights].slice(-8).reverse();
    rec.innerHTML = list.length ? '' : '<div class="empty-state">Aucune pesée</div>';
    for (const w of list) {
      // Glisser vers la gauche révèle la poubelle, comme pour un repas.
      const row = el(`<div class="swipe-row" data-date="${w.date}">
        <button class="swipe-del" data-del aria-label="Supprimer la pesée">${icons.trash}</button>
        <div class="steps-list-item swipe-content">
          <span>${fmtDateFull(w.date)}${w.off ? '<small class="w-off">de côté</small>' : ''}</span>
          <span class="num">${fmtNum(w.value)} kg</span>
        </div>
      </div>`);
      row.querySelector('.swipe-content').addEventListener('click', () => {
        if (row.classList.contains('swiped')) return; // poubelle ouverte : on ne modifie pas
        openLogWeightModal(() => { drawRecent(); draw(); if (rerender) rerender(); }, w);
      });
      row.querySelector('[data-del]').addEventListener('click', () => {
        const undo = store.removeWeightLog(w.date);
        const refresh = () => { if (content.isConnected) { drawRecent(); draw(); } if (rerender) rerender(); };
        haptic();
        toast('Pesée supprimée', 'info', { label: 'Annuler', onClick: () => { undo(); refresh(); } });
        refresh();
      });
      rec.appendChild(row);
    }
  };
  drawRecent();
  attachSwipeToDelete(rec, { rowSelector: '.swipe-row', contentSelector: '.swipe-content' });
  draw();
}

// Plage affichée dans la fenêtre Poids (en jours). `0` = tout l'historique.
let weightRange = 'week'; // 'week' | 'month' | 'year' | 'all'

// La courbe couvre la période élargie (R.ext) ; l'axe n'en montre que la
// période visible, ce qui permet de la faire glisser sans bord vide.
function renderWeightChart(canvas, R, still = false) {
  const all = store.userData.weights;
  const days = R.ext.days;
  const nDays = R.days.length;
  const map = Object.fromEntries(all.map((w) => [w.date, w.value]));
  const pts = (arr) => arr.map((y, x) => ({ x, y }));
  const values = pts(days.map((d) => map[d] ?? null));

  // Tendance : moyenne des derniers jours, sans les pesées mises de côté. C'est
  // elle qui montre la vraie direction, sans le bruit quotidien.
  const smaMap = {};
  all.forEach((w) => { if (!w.off) smaMap[w.date] = trendAt(all, w.date, store.userData.settings.trendDays); });
  const smaValues = pts(days.map((d) => (smaMap[d] != null ? Math.round(smaMap[d] * 10) / 10 : null)));

  const calValues = pts(days.map((d) => {
    const t = store.dayTotals(d);
    return t.kcal ? Math.round(t.kcal) : null;
  }));

  const datasets = [lineDataset('Poids', values, '#FF8A1F', { yAxisID: 'y' })];
  if (smaVisible) {
    datasets.push(lineDataset('Tendance', smaValues, '#F2BF56', { smooth: true, fill: false, borderWidth: 2, borderDash: [5, 4], yAxisID: 'y' }));
  }
  if (caloriesVisible) {
    datasets.push(lineDataset('Calories', calValues, '#1AB2AE', { fill: false, borderWidth: 2, yAxisID: 'y1' }));
  }

  // Étiquettes : jour/mois sur les courtes plages, mois seul au-delà.
  const fmtDay = (d) => (nDays > 120 ? d.slice(5, 7) + '/' + d.slice(2, 4) : d.slice(8) + '/' + d.slice(5, 7));

  const options = lineChartOptions({ legend: false, ySuffix: ' kg', yTicks: 4, xTicks: 5 });
  // Survol : la valeur avec son unité (kg pour le poids et la tendance, kcal)
  options.plugins.tooltip.callbacks = {
    label: (c) => `${c.dataset.label} : ${Math.round(c.parsed.y * 10) / 10} ${c.dataset.label === 'Calories' ? 'kcal' : 'kg'}`,
  };
  const i0 = days.indexOf(R.start);
  Object.assign(options.scales.x, { type: 'linear', min: i0, max: i0 + nDays - 1 });
  options.scales.x.ticks.callback = (v) => (Number.isInteger(v) && days[v] ? fmtDay(days[v]) : '');
  options.plugins.tooltip.callbacks.title = (items) => (items.length && days[items[0].parsed.x] ? fmtDateFull(days[items[0].parsed.x]) : '');
  if (still) options.animation = false;
  // Échelle calée sur toute la courbe tracée (période visible et voisines) :
  // elle ne saute pas pendant le glissement, ni sur une semaine sans pesée.
  // Sans aucune pesée, autour du poids du profil.
  const ys = [...values, ...smaValues].map((p) => p.y).filter((v) => v != null);
  const bw = Math.round(store.userData.profile.weight || 75);
  options.scales.y.min = ys.length ? Math.floor(Math.min(...ys) - 0.5) : bw - 3;
  options.scales.y.max = ys.length ? Math.ceil(Math.max(...ys) + 0.5) : bw + 3;
  if (caloriesVisible) {
    options.scales.y1 = {
      position: 'left',
      grid: { display: false, drawBorder: false },
      border: { display: false },
      ticks: { color: '#1AB2AE', font: { size: 10, family: 'Archivo' }, maxTicksLimit: 4, padding: 6 },
    };
  }

  weightChart = makeChart(canvas, { type: 'line', data: { datasets }, options }, weightChart);
}

// Série : jours consécutifs avec au moins un repas ou une séance saisis.
// Aujourd'hui compte s'il est renseigné ; sinon la série court jusqu'à hier.
function filledDay() {
  const meals = store.userData.nutrition.byDate;
  const sessions = new Set(store.userData.workouts.map((w) => w.date));
  return (d) => sessions.has(d) || !!(meals[d] && meals[d].meals && meals[d].meals.length);
}
function entryStreak() {
  const has = filledDay();
  let n = 0;
  for (let i = has(todayISO()) ? 0 : -1; has(todayISO(i)); i--) n++;
  return n;
}
const FLAME = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.2 2c.6 3.4-1 5-2.6 6.9C9 10.8 7 12.6 7 15.6 7 19.2 9.6 22 12.4 22c3.6 0 6.1-2.6 6.1-6 0-2.4-1-4.2-2.2-5.8-.3 1.5-1 2.5-2.1 3C14.8 9.3 15.6 5 13.2 2Z"/></svg>';

// Bilan des 7 derniers jours, comparés aux 7 précédents. Rend false s'il n'y a
// rien à montrer.
export function openWeekReport() {
  const u = store.userData;
  const span = (a, b) => { const out = []; for (let i = a; i <= b; i++) out.push(todayISO(i)); return out; };
  const now = span(-6, 0); const before = span(-13, -7);
  const mean = (l) => (l.length ? l.reduce((a, v) => a + v, 0) / l.length : null);
  const weightOf = (days) => mean(u.weights.filter((w) => days.includes(w.date)).map((w) => w.value));
  // La journée en cours n'est pas finie : elle ne compte pas dans les moyennes
  const past = now.slice(0, -1);
  const kcalDays = past.filter((d) => store.dayTotals(d).kcal > 0);
  const stepDays = past.filter((d) => u.steps.byDate[d] != null);
  const sessions = u.workouts.filter((w) => now.includes(w.date));
  const w1 = weightOf(now); const w0 = weightOf(before);
  const fr = (v) => Math.round(v).toFixed(0);
  const rows = [];
  if (w1 != null) {
    const diff = w0 != null ? Math.round((w1 - w0) * 10) / 10 : null;
    rows.push(['Poids moyen', `${fmtNum(w1.toFixed(1))} kg`, diff == null ? '' : diff === 0 ? 'stable sur la semaine' : `${fmtNum(Math.abs(diff))} kg de ${diff > 0 ? 'plus' : 'moins'} que la semaine d'avant`]);
  }
  if (kcalDays.length) rows.push(['Calories', `${fr(mean(kcalDays.map((d) => store.dayTotals(d).kcal)))} kcal par jour`, `objectif ${fr(mean(kcalDays.map((d) => macroGoalsFor(d).kcalGoal)))} kcal`]);
  if (sessions.length) {
    const sets = Object.values(weeklySetsByMuscle(u.workouts, exerciseLookup, now[0], now[6], u.settings.secondaryRatio)).reduce((a, b) => a + b, 0);
    rows.push(['Entraînement', `${sessions.length} séance${sessions.length > 1 ? 's' : ''}`, `${Math.round(sets)} séries comptées par muscle`]);
  }
  if (stepDays.length) rows.push(['Pas', `${fr(mean(stepDays.map((d) => u.steps.byDate[d])))} par jour`, `objectif atteint ${stepDays.filter((d) => u.steps.byDate[d] >= (u.settings.stepsGoal || 10000)).length} jour(s) sur ${stepDays.length}`]);
  if (!rows.length) return false;
  const recs = recordsBetween(now[0], now[6]);
  const row = (name, val, sub) => `<div class="sum-row"><div><div class="sum-name">${esc(name)}</div>${sub ? `<div class="muted">${sub}</div>` : ''}</div><span class="sum-res">${val}</span></div>`;
  openSheet({
    title: 'Bilan de la semaine',
    content: `<div><div class="sum-perf">${rows.map((r) => row(...r)).join('')}</div>
      ${recs.length ? `<h3 class="sum-h">Records battus</h3><div class="sum-perf">${recs.map((r) => row(r.name, r.set.weight ? `${fmtNum(r.set.weight)} kg × ${r.set.reps}` : `${r.set.reps} reps`)).join('')}</div>` : ''}</div>`,
  });
  return true;
}

const LOGO = '<span class="logo" aria-hidden="true"></span>';
const initials = (name) => (name || '').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

// La carte du bas : la séance du jour consulté si elle est faite, sinon la
// prochaine à faire. L'aperçu montre les muscles concernés.
function sessionCard(today, rerender) {
  const done = store.userData.workouts.filter((w) => w.date === today).pop();
  const tip = !done && isViewingToday() ? suggestRoutine() : null;
  const plan = tip && routinePlan(tip.routine);
  const load = done ? workoutIntensity(done) : plan ? plan.load : {};
  const n = done ? done.exercises.reduce((a, x) => a + x.sets.length, 0) : 0;
  const title = done ? workoutTitle(done) : tip ? tip.routine.name : isViewingToday() ? 'Séance libre' : 'Repos';
  const sub = done ? `${n} série${n > 1 ? 's' : ''}` : plan ? `${plan.exercises} exercices, ${plan.sets} séries` : isViewingToday() ? 'Démarrer sans routine' : 'Aucune séance ce jour';
  const view = bestView(load);
  const b = el(`<button type="button" class="home-session${done ? ' done' : ''}" id="home-session">
    <span class="hs-t"><b>${esc(title)}</b><small>${esc(sub)}</small></span>
    <span class="hs-fig">${bodyMapSVG(load, { view, crop: [5, isLegDay(load) ? 128 : 37, 124, 72], size: 84 })}${done ? '<i class="stamp">Fait</i>' : ''}</span>${!done && isViewingToday() ? `<span class="hs-play">${icons.play}</span>` : ''}
  </button>`);
  b.addEventListener('click', () => {
    if (done) openWorkoutDetail(done);
    else if (isViewingToday()) openStartSessionSheet(rerender);
    else goToPage(PAGE_WORKOUT);
  });
  return b;
}

export function render(container) {
  const rerender = () => render(container);
  const { profile, goal } = store.userData;
  const today = getViewDate(); // jour consulté, commun à tous les onglets
  const totals = store.dayTotals(today);
  const mg = macroGoalsFor(today);
  const steps = store.userData.steps.byDate[today] || 0;
  const stepsGoal = stepGoalFor(today);
  // Poids : la dernière pesée faite ce jour là ou avant, face à la première des
  // deux semaines qui précèdent.
  const upTo = store.userData.weights.filter((w) => w.date <= today);
  const now = upTo.length ? upTo[upTo.length - 1].value : profile.weight;
  const from = new Date(today + 'T12:00:00'); from.setDate(from.getDate() - 14);
  const first = upTo.find((w) => w.date >= from.toISOString().slice(0, 10));
  const phase = phaseOf(goal.type);
  const coach = coachState();
  // Le coach lit la tendance des 14 jours, pas les deux bouts : quand les deux
  // pesées disent l'inverse, on ne montre que la dernière.
  const rate = coach ? coach.ins.weeklyRateKg : 0;
  const showFrom = first && first.value !== now && (now - first.value) * rate >= 0;
  const streak = entryStreak();
  // Le bandeau s'allume quand le coach a quelque chose à proposer
  const ask = coach && isViewingToday() && (coach.delta || coach.maint || coach.steps || coach.next);

  container.innerHTML = '';
  const root = el(`<div class="home">
    <header class="home-top">
      <h1 class="sr-only">Aujourd'hui</h1>
      ${LOGO}
      <button type="button" class="streak${filledDay()(todayISO()) ? ' on' : ''}" id="home-streak" aria-label="Série : ${streak} jour${streak > 1 ? 's' : ''} de suite">${FLAME}<b class="num">${streak}</b></button>
      <button type="button" class="avatar" id="home-me" aria-label="Profil et réglages">${esc(initials(profile.name)) || icons.user}</button>
    </header>
    <div class="home-stage"><div class="stage-in">
      <div class="home-fig">${homeFigureSVG()}</div>
      <button type="button" class="home-phase${ask ? ' ask' : ''}" id="home-phase"><b>${phase.t}</b><small>${coach ? `${isViewingToday() ? 'ce matin' : 'ce jour là'}, tendance sur 14 jours` : 'pas encore de tendance'}</small>${ask ? '<i aria-hidden="true">!</i>' : ''}</button>
      <div class="home-band">
        <button type="button" class="say" id="home-coach">${coach ? `${coach.say}${showFrom ? `<span class="say-why">Je compare à ta pesée du ${new Date(first.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })}, la première de ces 14 jours.</span>` : ''}` : `Encore <b>${Math.max(1, 5 - coachDays())} jour${5 - coachDays() > 1 ? 's' : ''}</b> de pesée pour lire ta tendance.`}</button>
        <button type="button" class="home-weight" id="home-weight" aria-label="Poids, voir la courbe">
          ${showFrom ? `<span class="num w-from">${fmtNum(first.value)}</span><span class="w-arrow">→</span>` : ''}<b class="num w-now ${coach ? { good: 'up', warn: 'warn', neutral: '' }[coach.tone] : ''}">${fmtNum(now)}</b><small>kg</small>${icons.chevron}
        </button>
      </div>
      <div class="home-nums"><div class="steps-add"><button type="button" class="metric c-steps" id="home-steps" aria-label="Pas, voir les statistiques">${metricHTML({ value: steps, goal: stepsGoal, unit: 'pas', tw: 'h-steps' })}</button><button type="button" id="home-add-steps" aria-label="Ajouter des pas">${icons.plus}</button></div>
      <button type="button" class="metric c-kcal" id="home-kcal" aria-label="Calories">${metricHTML({ value: totals.kcal, goal: mg.kcalGoal, unit: 'kcal', tw: 'h-kcal', base: baseGoal(today) })}${icons.chevron}</button></div>
    </div></div>
  </div>`);
  container.appendChild(root);
  root.appendChild(sessionCard(today, rerender));

  // Point sous les jours renseignés (repas ou séance), comme pour la série
  const filled = filledDay();
  const mark = (d) => (filled(d) ? 'on' : '');
  root.querySelector('.home-top').after(dateBar({ mark, onChange: rerender }));
  const on = (id, fn) => root.querySelector(id).addEventListener('click', fn);
  // La série ouvre le calendrier des jours renseignés
  on('#home-streak', () => openDayPicker(root.querySelector('.date-pick'), { mark, onPick: (d) => { if (setViewDate(d)) { haptic(); rerender(); } } }));
  on('#home-me', () => openSettings(rerender));
  on('#home-weight', () => openChartModal(rerender));
  on('#home-steps', () => openStepsSheet(rerender));
  on('#home-add-steps', () => openLogStepsModal(rerender));
  on('#home-kcal', () => openCaloriesPage(rerender));
  on('#home-phase', () => openPhasePage(rerender));
  on('#home-coach', () => openPhasePage(rerender));
  tweenValues(root);
}

// Choix de la phase (sèche, maintenance, prise de masse)
function openGoalModal(rerender) {
  const { goal } = store.userData;
  const form = el(`<div class="goal-choices">
    ${PHASES.map((c) => `<button class="goal-choice${c.v === goal.type ? ' active' : ''}" data-v="${c.v}">
      <span class="goal-choice-t">${c.t}</span>
      <span class="goal-choice-d">${c.d}</span>
    </button>`).join('')}
  </div>`);
  const sh = openSheet({ title: 'Phase', content: form });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('.goal-choice');
    if (!b) return;
    if (b.dataset.v !== goal.type) setPhase(b.dataset.v);
    haptic();
    sh.close();
    if (rerender) rerender();
  });
}

function coachDays() {
  const ws = [...store.userData.weights].sort((a, b) => a.date.localeCompare(b.date)).filter((w) => w.date > todayISO(-14));
  if (!ws.length) return 0;
  const span = (new Date(ws[ws.length - 1].date) - new Date(ws[0].date)) / 86400000;
  // Il faut aussi 3 pesées : 5 jours veut dire que le coach est prêt
  return Math.min(ws.length < 3 ? 4 : 5, Math.round(span) + 1);
}

// « Ma phase » : le bilan du coach, sa proposition et les autres choix
function openPhasePage(rerender) {
  let pg = null;
  const body = el('<div class="coach-sheet"></div>');
  const draw = () => {
    const done = () => { rerender(); draw(); };
    body.innerHTML = `<div class="phase-t"><b>${phaseOf(store.userData.goal.type).t}</b><small>ce matin, tendance sur 14 jours</small></div>`;
    const card = renderCoachCard(done);
    if (card) body.appendChild(card);
    else {
      body.appendChild(el(`<div class="coach-card"><p class="say big">Pèse toi <b>3 fois en 5 jours</b> pour lancer le coach.</p><p class="say small">Il regarde ensuite tes 14 derniers jours, un matin oublié ne l'arrête pas.</p>
        <div class="picks"><button type="button" class="pick-btn main" id="phase-weigh"><b>Ajouter une pesée</b></button></div></div>`));
      body.querySelector('#phase-weigh').addEventListener('click', () => openLogWeightModal(done));
    }
    const more = el(`<div class="picks"><button type="button" class="pick-btn" id="phase-change"><b>Changer de phase</b><small>Choisir moi même la suite</small></button>
      <button type="button" class="pick-btn" id="phase-week"><b>Bilan de la semaine</b><small>Mes 7 derniers jours face aux 7 d'avant</small></button></div>`);
    more.querySelector('#phase-change').addEventListener('click', () => openGoalModal(done));
    more.querySelector('#phase-week').addEventListener('click', () => { if (!openWeekReport()) toast('Rien à résumer sur les 7 derniers jours'); });
    body.appendChild(more);
  };
  draw();
  pg = openPage({
    title: 'Ma phase', content: body,
    right: { icon: icons.info, label: 'Comment je décide', onClick: () => openSheet({ title: 'Comment je décide', content: '<div><p class="say">Je lis la <b>tendance</b> de tes 14 derniers jours, jamais la pesée d\'un seul matin.</p><p class="say small" style="margin-top:12px">Si elle ne suit pas ta phase, je te propose un palier de calories ou de pas. Après un changement, j\'attends quelques jours avant d\'en proposer un autre. Tu décides toujours.</p></div>' }) },
  });
  return pg;
}
