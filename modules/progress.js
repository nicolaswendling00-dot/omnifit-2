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
// Hauteur de chaque groupe sur le dessin (306 de haut) : le remplissage et le
// zoom s'y calent. x : point d'où part le trait vers la fiche.
const ZONE = { 'Épaules': [58, 100, 100], Pectoraux: [60, 100, 84], Bras: [88, 152, 104], Tronc: [90, 156, 70], Jambes: [138, 272, 86], Dos: [40, 148, 84] };
let days = 90;
let picked = null;   // groupe ouvert (aucun : le corps entier)
let side = 'f';
let scanned = false; // le balayage d'arrivée ne se joue qu'une fois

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
  const card = el(`<div class="mus-card">
    <button type="button" class="round mc-close" aria-label="Revoir tout le corps">${icons.close}</button>
    <button type="button" class="mc-head"><b>${g.name}</b>${icons.chevron}</button>
    <div class="mc-line">${g.priority ? '<span class="tag-hot">Priorité</span>' : `<span class="mc-vol">${Math.round(g.ratio * 100)} % du volume visé</span>`}<span>${WINDOWS.find(([d]) => d === days)[1]}</span></div>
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

// Le corps arrive par un balayage : deux faisceaux le dessinent des pieds à la tête
function playScan(stage) {
  const svg = bodyMapSVG({}, { view: 'f', flat: 'var(--kcal)' });
  const scan = el(`<div class="pr-scan" aria-hidden="true">
    <div class="rise"><div class="unrise"><div class="pr-fig">${svg}</div></div></div>
    <svg class="beams" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0,0 L36,100 L45,100Z M0,0 L56,100 L64,100Z M100,0 L64,100 L55,100Z M100,0 L44,100 L36,100Z"/></svg>
    </div>`);
  const skip = el('<button type="button" class="btn btn-secondary btn-sm pr-skip">Passer</button>');
  stage.append(scan, skip);
  stage.classList.add('scanning');
  const opt = { duration: 1300, easing: 'cubic-bezier(0.45, 0, 0.35, 1)', fill: 'both' };
  scan.querySelector('.rise').animate([{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], opt);
  scan.querySelector('.unrise').animate([{ transform: 'translate3d(0,-100%,0)' }, { transform: 'none' }], opt);
  const beams = scan.querySelector('.beams').animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.04)' }], opt);
  let over = false;
  const stop = () => {
    if (over) return; over = true;
    skip.remove(); stage.classList.remove('scanning');
    scan.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'both' }).onfinish = () => scan.remove();
  };
  beams.onfinish = stop;
  skip.addEventListener('click', () => { haptic(); stop(); });
}

const canMove = () => !!document.body.animate && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function muscleSection(groups) {
  const sec = el(`<section class="pr-mus"><h2 class="big-h">Par muscle</h2>
    <div class="pr-stage no-swipe"></div></section>`);
  const stage = sec.querySelector('.pr-stage');
  const draw = (moves) => {
    const g = groups.find((x) => x.name === picked);
    if (g) side = BACK.has(g.name) ? 'b' : 'f';
    const lit = g ? Object.fromEntries(MUSCLES.filter((m) => m.group === g.name).map((m) => [m.id, 1])) : {};
    const [y0, y1, x] = g ? ZONE[g.name] : [0, 306, 60];
    const top = (y0 / 306) * 100; const tall = ((y1 - y0) / 306) * 100;
    stage.classList.toggle('open', !!g);
    stage.style.setProperty('--mid', `${((y0 + y1) / 612) * 100}%`);
    stage.innerHTML = `<div class="pr-zoom"><div class="pr-fig">${bodyMapSVG({}, { view: side })}
        ${g ? `<div class="fill" style="top:${top}%;height:${tall}%"><div class="fill-in" style="height:${(100 / tall) * 100}%;top:${(-top / tall) * 100}%">${bodyMapSVG(lit, { view: side, flat: 'var(--hot)' })}</div></div>` : ''}</div></div>
      ${g ? '' : `<button type="button" class="round pr-turn" aria-label="Voir ${side === 'f' ? 'le dos' : 'la face'}">${icons.turn}</button><p class="pr-hint">Touche un muscle</p>`}`;
    // Chaque muscle se touche, au doigt comme au clavier : un arrêt par groupe
    const seen = new Set();
    stage.querySelectorAll('.pr-fig > svg [data-m]').forEach((u) => {
      const m = MUSCLES.find((k) => k.id === u.dataset.m); if (!m) return;
      u.dataset.g = m.group;
      if (seen.has(m.group)) return; seen.add(m.group);
      u.setAttribute('role', 'button'); u.setAttribute('tabindex', '0'); u.setAttribute('aria-label', m.group);
    });
    stage.firstElementChild.parentNode.querySelectorAll('.pr-fig > svg').forEach((v) => v.removeAttribute('aria-hidden'));
    if (g) {
      const card = muscleCard(g);
      card.querySelector('.mc-close').addEventListener('click', () => { picked = null; haptic(); draw(true); });
      const line = el(`<svg class="callout" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${50 + (x - 60) * 0.55},40 L82,62 L82,100" vector-effect="non-scaling-stroke"/></svg>`);
      stage.append(line, card);
      if (moves && canMove()) {
        const ease = 'cubic-bezier(0.32, 0.72, 0, 1)';
        const up = { duration: 520, easing: ease, fill: 'backwards' };
        stage.querySelector('.fill').animate([{ transform: 'translate3d(0,100%,0)' }, { transform: 'none' }], up);
        stage.querySelector('.fill-in').animate([{ transform: `translate3d(0,${-tall}%,0)` }, { transform: 'none' }], up);
        stage.querySelector('.pr-zoom').animate([{ transform: 'none' }, { transform: 'none', offset: 0.35 }, {}], { duration: 900, easing: ease });
        line.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 620, fill: 'backwards' });
        card.animate([{ opacity: 0, transform: 'translate3d(0,40px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 640, easing: ease, fill: 'backwards' });
      }
    }
  };
  const open = (t) => {
    const u = t.closest && t.closest('[data-g]');
    if (!u || u.dataset.g === picked) return false;
    picked = u.dataset.g; haptic(); draw(true);
    const c = stage.querySelector('.mc-head'); if (c) c.focus({ preventScroll: true });
    return true;
  };
  stage.addEventListener('click', (e) => {
    if (e.target.closest('.pr-turn')) { side = side === 'f' ? 'b' : 'f'; haptic(); draw(); return; }
    open(e.target);
  });
  stage.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && open(e.target)) e.preventDefault(); });
  draw();
  return { sec, stage };
}

export function render(container) {
  const rerender = () => render(container);
  const idx = strengthIndex(days);
  const groups = groupStats(days);
  container.innerHTML = '';
  const root = el('<div class="pr-page"></div>');
  root.prepend(pageHead({ title: 'Progression', right: [{ id: 'pr-search', icon: icons.search, label: 'Chercher un exercice' }] }));
  container.appendChild(root);
  root.querySelector('#pr-search').addEventListener('click', openExerciseBrowser);
  const windows = el(`<div class="slants center" id="pr-win">${WINDOWS.map(([d, l]) => `<button data-d="${d}" class="${d === days ? 'on' : ''}" aria-pressed="${d === days}"><span>${l}</span></button>`).join('')}</div>`);
  windows.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || +b.dataset.d === days) return;
    days = +b.dataset.d; haptic();
    const y = container.scrollTop; rerender(); container.scrollTop = y;
  });

  if (!groups.length) {
    const none = store.userData.workouts.length ? 'Aucune séance sur cette période.' : 'Fais une première séance pour voir ta progression.';
    root.appendChild(windows);
    root.appendChild(el(`<div class="pr-empty">${bodyMapSVG({}, { view: 'f', shorts: true, crop: [0, 0, 134, 190], size: 330 })}<p class="say big">${none}</p><button type="button" class="btn btn-go btn-block">Ouvrir la musculation</button></div>`));
    root.querySelector('.pr-empty .btn').addEventListener('click', () => goToPage(PAGE_WORKOUT));
    return;
  }

  const mus = muscleSection(groups);
  root.appendChild(mus.sec);
  // Le balayage attend que la page soit vraiment à l'écran
  if (!scanned && !picked && canMove() && window.IntersectionObserver) {
    const io = new IntersectionObserver((seen) => {
      if (scanned || !seen.some((x) => x.isIntersecting)) return;
      scanned = true; io.disconnect();
      if (mus.stage.isConnected && canMove()) playScan(mus.stage);
    }, { threshold: 0.6 });
    io.observe(mus.stage);
  }

  // Par séance : la force d'ensemble, puis chaque séance
  const recent = [...store.userData.workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const secS = el('<section><h2 class="big-h">Par séance</h2></section>');
  secS.appendChild(windows);
  secS.appendChild(el(`<div class="band pr-global">
    ${idx ? `<b class="num pr-big ${trendCls(idx.pct)}">${signed(idx.pct)}</b>
      <p class="say">${idx.pct > 0 ? `Tu es <b class="up">plus fort</b> sur ${idx.up} exercice${idx.up > 1 ? 's' : ''} sur ${idx.n}.` : idx.pct < 0 ? `Tu as progressé sur ${idx.up} exercice${idx.up > 1 ? 's' : ''} sur ${idx.n}, <b class="warn">le reste recule</b>.` : 'Ta force est <b>stable</b>.'}</p>
      <div class="pr-curve">${sparkSVG(idx.series)}</div>` : '<p class="say">Il faut <b>deux séances</b> du même exercice pour mesurer ta progression.</p>'}
  </div>`));
  secS.appendChild(improvementSection(sessionImprovementsByDate(), sessionImpState));
  recent.forEach((w) => secS.appendChild(workoutRow(w)));
  root.appendChild(secS);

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

}
