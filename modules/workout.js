// OmniFit — PAGE 2 : Entraînement v2
// Séance minimisable, timer sticky, menu ⋯ (suppr/réorg/superset/remplacer),
// détail exo (muscles, historique, repos perso), coefficients d'amélioration.
import { store, todayISO } from '../utils/storage.js';
import { EXERCISES, MUSCLES, muscleLabel, AKA, EQUIPMENT, equipLabel } from '../data/exercises.js';
import { reorderList, rollingCounter } from '../utils/gestures.js';
import { wheel } from '../utils/wheel.js';
import { formatTime, workoutMuscleVolume, weeklySetsByMuscle } from '../utils/math.js';
import { el, esc, icons, openModal, openSheet, toast, confirmModal, beep, primeAudio, fmtNum, haptic, fmtDateShort, fmtDateFull, makeChart, normalizeStr, closeAllOverlays, attachSwipeToDelete, pageHead, segBar, sparkSVG, periodRange, monthBuckets, PERIODS, periodHead, pagerAttrs, pageBars } from '../utils/ui.js';
import { lineChartOptions, lineDataset } from '../utils/charts.js';
import { bodyMapSVG, muscleThumbSVG, bestView, isLegDay } from '../utils/bodyMap.js';
import { PAGE_PROGRESS, goToPage } from '../utils/nav.js';

let pageRerender = null;
let session = null; // { elapsed, running, date, notes, exercises:[{exerciseId, sets:[{weight,reps}], ss}] }
let sessionUI = null; // { overlay, renderExos, close }
let chronoInterval = null;
let restInterval = null;
let restRemaining = 0;

// Temps écoulé de la séance en secondes, calculé sur l'horloge murale : le
// chrono continue donc d'avancer même si l'app est mise en arrière-plan / gelée
// par iOS (aucun setInterval fiable pendant ce temps).
function elapsedSeconds() {
  if (!session) return 0;
  let s = session.accumulated || 0;
  if (session.running && session.startedAt) s += Math.floor((Date.now() - session.startedAt) / 1000);
  return s;
}
// Persiste l'état de la séance pour la retrouver après avoir quitté l'app.
function persistSession() {
  if (session) store.saveActiveSession(session);
}

// ---------- Écran allumé pendant la séance ----------
let wakeLock = null;
async function keepAwake() {
  if (!session || !navigator.wakeLock || document.hidden) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { return; /* économie d'énergie */ }
  if (!session) letSleep(); // séance fermée entre temps
}
function letSleep() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}
// Le système rend le verrou dès que l'app est quittée : on le reprend au retour
document.addEventListener('visibilitychange', keepAwake);

// ---------- Lookup ----------
export function allExercises() {
  return [...EXERCISES, ...(store.userData.settings.customExercises || [])];
}
export function exerciseLookup(id) {
  const e = allExercises().find((x) => x.id === id);
  if (!e) return undefined;
  const s = store.userData.settings;
  const nameOv = s.exerciseNames;
  const muscleOv = s.exerciseMuscleOverrides && s.exerciseMuscleOverrides[id];
  const equipOv = s.exerciseEquip && s.exerciseEquip[id];
  if (!nameOv?.[id] && !muscleOv && !equipOv) return e;
  return {
    ...e,
    ...(nameOv?.[id] ? { name: nameOv[id] } : null),
    ...(muscleOv ? { primaryMuscles: muscleOv.primaryMuscles, secondaryMuscles: muscleOv.secondaryMuscles } : null),
    ...(equipOv ? { equip: equipOv } : null),
  };
}

// ---------- Matériel ----------
// Le matériel vit dans la définition de l'exercice (base ou custom) et peut
// être redéfini par l'utilisateur (settings.exerciseEquip).
export function exerciseEquip(id) {
  const def = exerciseLookup(id);
  return (def && def.equip) || [];
}
// ---------- Progression ----------
// Une seule question par exercice : de combien ai je progressé sur la période ?
// On compare la moyenne des deux premières séances à celle des deux dernières
// (une seule de chaque côté sous quatre séances), pour qu'un jour sans ne
// change pas tout. Passe unique sur l'historique, gardée tant que rien ne change.
let gainMemo = { v: -1 };
export function gainMap(days = 90) {
  const since = todayISO(-days);
  if (gainMemo.v === store.version && gainMemo.since === since && gainMemo.data === store.userData.workouts) return gainMemo.map;
  const pts = {};
  for (const w of [...store.userData.workouts].sort((a, b) => a.date.localeCompare(b.date))) {
    if (w.date < since || w.deload) continue;
    for (const wx of w.exercises) {
      const v = exoScore(wx);
      if (v > 0) (pts[wx.exerciseId] = pts[wx.exerciseId] || []).push({ date: w.date, v });
    }
  }
  const map = {};
  for (const [id, p] of Object.entries(pts)) map[id] = { pts: p, pct: gainOf(p.map((x) => x.v)) };
  gainMemo = { v: store.version, since, data: store.userData.workouts, map };
  return map;
}
export function gainOf(vals) {
  if (vals.length < 2) return null;
  const k = vals.length >= 4 ? 2 : 1;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return Math.round((mean(vals.slice(-k)) / mean(vals.slice(0, k)) - 1) * 1000) / 10;
}
// Un exercice qui explose (débutant, charge ajoutée au poids du corps) ne doit
// pas gonfler l'ensemble : on résume toujours par la médiane.
export function median(vals) {
  const s = [...vals].sort((a, b) => a - b); const k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}
export const signed = (v, unit = ' %') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${fmtNum(Math.abs(v))}${unit}`;
export const trendCls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
const gainChip = (id) => {
  const g = gainMap()[id];
  return g && g.pct != null ? `<span class="gain num ${trendCls(g.pct)}" title="Sur 3 mois">${signed(g.pct)}</span>` : '';
};
export const exoThumb = (id, size = 56) => {
  const def = exerciseLookup(id);
  return `<span class="thumb">${def ? muscleThumbSVG(exerciseIntensity(def), size) : ''}</span>`;
};

// Synonymes anglais/familiers par muscle et catégorie (recherche inclusive)
const MUSCLE_SYN = {
  upperChest: 'chest pecs pectoraux haut upper chest clavicular',
  lowerChest: 'chest pecs pectoraux bas lower chest sternal',
  frontDelts: 'shoulders epaules delts deltoides anterieurs front delt',
  sideDelts: 'shoulders epaules delts deltoides lateraux side delt',
  rearDelts: 'shoulders epaules delts deltoides posterieurs rear delt',
  traps: 'back dos traps trapezes', rhomboids: 'back dos rhomboides', lats: 'back dos lats dorsaux',
  lowerback: 'lower back lombaires', biceps: 'biceps', triceps: 'triceps', forearms: 'forearms avant-bras grip',
  abs: 'core abs abdos abdominaux', obliques: 'core obliques abdos',
  quads: 'quads quadriceps legs jambes cuisses', hamstrings: 'hamstrings ischios legs jambes',
  glutes: 'glutes fessiers', adductors: 'adductors adducteurs legs jambes', calves: 'calves mollets',
};
const CAT_SYN = {
  Chest: 'chest pecs', Back: 'back dos', Shoulders: 'shoulders epaules', Biceps: 'biceps', Triceps: 'triceps',
  Forearms: 'forearms avant-bras', Quads: 'quads legs jambes', Hamstrings: 'hamstrings ischios',
  Glutes: 'glutes fessiers', Calves: 'calves mollets', Core: 'core abs', 'Lower Back': 'lower back lombaires', FullBody: 'full body cardio',
};
function exoKeywords(e) {
  const parts = [(exerciseLookup(e.id) || e).name, e.category, CAT_SYN[e.category] || '', ...(AKA[e.id] || [])];
  // Les exercices créés par l'utilisateur répondent à « custom » / « perso ».
  if (e.isCustom) parts.push('custom perso personnalise mes exercices');
  // Le matériel est cherchable : « poulie », « banc », « smith »…
  for (const q of (e.equip || [])) parts.push(q, equipLabel(q));
  for (const m of [...e.primaryMuscles, ...e.secondaryMuscles]) {
    parts.push(m.m, muscleLabel(m.m), MUSCLE_SYN[m.m] || '');
  }
  return normalizeStr(parts.join(' '));
}
function exoMatches(e, nq) {
  return !nq || exoKeywords(e).includes(nq);
}

function exoRestDuration(exerciseId) {
  const s = store.userData.settings;
  return (s.restByExercise && s.restByExercise[exerciseId]) || s.restTimerDefault;
}

// ---------- Types de série ----------
// Une série est normale par défaut. Elle peut être marquée « échauffement »
// (W, orange) ou « dégressive » (D, bleu clair). Ces deux types ne reflètent
// pas la performance réelle : ils sont EXCLUS du calcul de la séance de
// référence affichée dans la colonne RÉF.
const SET_KINDS = [
  { id: 'normal', label: 'Normal', short: '', cls: '' },
  { id: 'warmup', label: 'Échauffement', short: 'W', cls: 'sk-warmup' },
  { id: 'drop', label: 'Dégressive', short: 'D', cls: 'sk-drop' },
];
const isWorkSet = (s) => !s || (s.kind !== 'warmup' && s.kind !== 'drop');

// Étiquettes des séries : les normales sont numérotées séquentiellement, les
// autres portent leur lettre. On obtient « 1 · W · 2 » plutôt que « 1 · W · 3 »,
// qui laisserait croire à une série manquante.
function setLabels(sets) {
  let n = 0;
  return (sets || []).map((s) => {
    const k = SET_KINDS.find((x) => x.id === (s && s.kind)) || SET_KINDS[0];
    if (k.short) return { text: k.short, cls: k.cls };
    n += 1;
    return { text: String(n), cls: '' };
  });
}

// ---------- Séries validées ----------
// Pendant une séance, une ligne peut exister sans être validée : l'utilisateur
// a saisi (ou décoché) des valeurs mais n'a pas coché la case. Ces séries-là
// restent dans `sets` pour ne pas perdre la saisie, mais ne comptent nulle part
// et sont retirées à l'enregistrement. Les séances déjà enregistrées n'ont pas
// de marqueur `done` : elles sont donc toutes considérées comme validées.
const isDone = (s) => !!s && s.done !== false;
const doneSets = (wx) => (wx && wx.sets ? wx.sets.filter(isDone) : []);
// Séries à enregistrer : les validées, sans le marqueur de séance.
const savedSets = (wx) => doneSets(wx).map(({ done, ...rest }) => rest);

// Exercice prêt à être enregistré : uniquement ses séries validées.
function savedExercise(wx) {
  const out = { exerciseId: wx.exerciseId, sets: savedSets(wx) };
  if (wx.ss) out.ss = wx.ss;
  return out;
}

// Volume total d'un exo dans un workout
const exoVolume = (wx) => doneSets(wx).reduce((a, s) => a + s.weight * s.reps, 0);

// Occurrences passées d'un exo, de la plus ancienne à la plus récente.
function exoEntries(exerciseId) {
  const out = [];
  for (const w of store.userData.workouts) {
    if (w.deload) continue; // séance allégée : ni référence, ni progression
    const wx = w.exercises.find((x) => x.exerciseId === exerciseId);
    if (wx && wx.sets.length) out.push({ workout: w, wx });
  }
  return out;
}

// ---------- Semaine allégée, exercices mis de côté, exercices au temps ----------
const deloadOn = () => (store.userData.settings.deloadUntil || '') >= todayISO();
const pausedExos = () => store.userData.settings.pausedExos || {};
const activeExos = (ids) => ids.filter((id) => !pausedExos()[id]);
const TIMED = ['plank', 'sidePlank', 'deadHang', 'wallSit'];
const isTimed = (id) => (store.userData.settings.timedExos || {})[id] ?? TIMED.includes(id);
const setTxt = (id, s) => (isTimed(id) ? `${s.weight ? `${fmtNum(s.weight)} kg, ` : ''}${s.reps} s` : `${fmtNum(s.weight)} kg × ${s.reps}`);
const rirTxt = (s) => (s.rir == null ? '' : ` <small class="rir">RIR ${s.rir === 4 ? '4+' : s.rir}</small>`);
// Séries à reproduire dans la séance ouverte : la référence, ou en semaine
// allégée la moitié des séries à 90 % de la charge.
function refEntry(id) {
  const best = bestEntry(id);
  if (!best || !session || !session.deload) return best;
  return { ...best, sets: best.sets.slice(0, Math.ceil(best.sets.length / 2)).map((s) => ({ ...s, weight: Math.round(s.weight * 1.8) / 2 })) };
}

// Dernier workout contenant l'exo → { workout, wx }
function lastEntry(exerciseId) {
  const all = exoEntries(exerciseId);
  return all.length ? all[all.length - 1] : null;
}

// ---------- Séance de référence (colonne RÉF) ----------
// On n'affiche pas la DERNIÈRE séance, mais la MEILLEURE du dernier mois :
// celle dont la meilleure série est la plus forte (cf. exoScore). Les séries
// d'échauffement et dégressives sont exclues, elles ne disent rien de la force.
const REFERENCE_WINDOW_DAYS = 30;

function workSets(wx) {
  return doneSets(wx).filter(isWorkSet);
}

// ---------- Performance d'une séance ----------
// Une séance vaut ce que vaut sa MEILLEURE SÉRIE, ramenée à un 1RM estimé
// (Epley : poids × (1 + reps/30)). C'est la lecture qu'on fait naturellement :
// « 82,5 × 8 la semaine dernière, 85 × 8 aujourd'hui → j'ai progressé ».
//   - mêmes charges, mêmes reps            → 0 %
//   - une rep de plus à la même charge     → ≈ +3 %
//   - 2,5 kg de plus aux mêmes reps        → ≈ +3 % sur 80 kg
//   - une série de plus, ou une série de
//     fin plus légère (fatigue)            → ne change rien
// Les anciennes versions faisaient la moyenne de toutes les séries : une
// dernière série plus faible suffisait à afficher une baisse alors qu'on avait
// fait mieux sur la série principale. Séries au poids du corps (0 kg) : on
// compare le nombre de répétitions.
const setScore = (s) => (s.weight > 0 ? s.weight * (1 + s.reps / 30) : s.reps);

// Meilleure série de travail d'un exercice dans une séance (ou null).
function topSet(wx) {
  let best = null;
  for (const s of workSets(wx)) {
    if (!(s.reps > 0)) continue;
    if (!best || setScore(s) > setScore(best)) best = s;
  }
  return best;
}

function exoScore(wx) {
  const s = topSet(wx);
  return s ? setScore(s) : 0;
}

// Variation (en %) entre deux prestations, arrondie à l'unité.
function pctChange(cur, prev) {
  if (!cur || !prev) return null;
  return Math.round(((cur / prev) - 1) * 100);
}

// Meilleure prestation de l'exo sur les 30 derniers jours → { workout, wx, sets }
// `sets` ne contient que les séries de travail, prêtes à servir de référence.
function bestEntry(exerciseId, refDate = null) {
  const end = refDate || todayISO();
  const start = todayISO(-REFERENCE_WINDOW_DAYS);
  let best = null;
  for (const { workout: w, wx } of exoEntries(exerciseId)) {
    if (w.date > end || w.date < start) continue;
    const sets = workSets(wx);
    if (!sets.length) continue;
    const score = exoScore(wx);
    const cand = { workout: w, wx, sets, score };
    // À score égal (mêmes charges, mêmes reps), la séance qui compte le plus de
    // séries l'emporte, puis la plus récente.
    if (!best
      || cand.score > best.score
      || (cand.score === best.score && cand.sets.length > best.sets.length)
      || (cand.score === best.score && cand.sets.length === best.sets.length && cand.workout.date > best.workout.date)) {
      best = cand;
    }
  }
  // Rien dans la fenêtre : on retombe sur la dernière séance connue, pour ne
  // pas laisser la colonne RÉF vide après une longue interruption.
  if (!best) {
    const last = lastEntry(exerciseId);
    if (!last) return null;
    const sets = workSets(last.wx);
    if (!sets.length) return null;
    return { workout: last.workout, wx: last.wx, sets, fallback: true };
  }
  return best;
}

// Amélioration d'un exo EN COURS de séance : meilleure série du jour vs celle
// de la séance précédente. Quand on corrige une ancienne séance, « précédente »
// veut dire avant ELLE (et jamais elle-même), pas la dernière en date.
function exoImprovement(wx) {
  if (session && session.deload) return null;
  const date = session ? session.date : todayISO();
  const selfId = session ? session.editingId : null;
  const prev = exoEntries(wx.exerciseId)
    .filter((e) => e.workout.id !== selfId && e.workout.date <= date)
    .pop();
  return prev ? pctChange(exoScore(wx), exoScore(prev.wx)) : null;
}

// Charge conseillée : les deux dernières séances ont la même meilleure charge,
// tenue sans perdre de répétitions et à 8 ou plus. On propose le cran suivant
// (2,5 kg, ou 1 kg sous 20 kg).
export function suggestLoad(exerciseId, selfId = null) {
  const [prev, last] = exoEntries(exerciseId).filter((e) => e.workout.id !== selfId).slice(-2).map((e) => topSet(e.wx));
  if (!prev || !last || !(last.weight > 0) || last.weight !== prev.weight) return null;
  if (last.reps < 8 || last.reps < prev.reps) return null;
  return { weight: last.weight + (last.weight >= 20 ? 2.5 : 1), from: last };
}

// Un exercice bat il son record (1RM estimé) d'avant cette date ? Il faut un
// passé : une première fois n'est pas un record.
function isRecord(wx, date, selfId = null) {
  const past = exoEntries(wx.exerciseId).filter((e) => e.workout.id !== selfId && e.workout.date <= date && e.wx !== wx).map((e) => exoScore(e.wx));
  return past.length > 0 && exoScore(wx) > Math.max(...past);
}

// Records battus entre deux dates : [{ name, set }], un par exercice (le plus récent)
export function recordsBetween(start, end) {
  const out = new Map();
  for (const w of store.userData.workouts) {
    if (w.date < start || w.date > end) continue;
    for (const wx of w.exercises) {
      if (isRecord(wx, w.date, w.id)) out.set(wx.exerciseId, { name: (exerciseLookup(wx.exerciseId) || { name: wx.exerciseId }).name, set: topSet(wx) });
    }
  }
  return [...out.values()];
}

// Routine conseillée : la moins récente, en avançant celles dont les muscles
// sont loin de leur objectif de la semaine. Une séance passée compte pour une
// routine si elle reprend au moins la moitié de ses exercices.
export function suggestRoutine() {
  const pct = Object.fromEntries(volumeRows().rows.filter((r) => r.goal).map((r) => [r.m.id, Math.min(1, r.done / r.goal)]));
  let best = null;
  for (const r of store.userData.routines) {
    const ids = new Set(activeExos(r.exercises));
    if (!ids.size) continue;
    const planned = (r.days || []).includes(new Date().getDay());
    const last = [...store.userData.workouts].reverse().find((w) => w.exercises.filter((x) => ids.has(x.exerciseId)).length >= ids.size / 2);
    const days = last ? Math.round((parseISO(todayISO()) - parseISO(last.date)) / 86400000) : null;
    if (days === 0) continue; // déjà faite aujourd'hui
    const muscles = new Set([...ids].flatMap((id) => ((exerciseLookup(id) || {}).primaryMuscles || []).map((x) => x.m)).filter((m) => m in pct));
    const late = [...muscles].sort((a, b) => pct[a] - pct[b])[0];
    const lag = muscles.size ? [...muscles].reduce((a, m) => a + 1 - pct[m], 0) / muscles.size : 0;
    const score = Math.min(14, days ?? 14) / 14 + lag + (planned ? 10 : 0);
    if (!best || score > best.score) best = { routine: r, days, late: late && pct[late] < 0.7 ? late : null, planned, score };
  }
  return best;
}

// ---------- Nom d'une séance ----------
// Celui de la routine lancée ; à défaut la routine dont elle reprend au moins
// la moitié des exercices ; sinon les deux zones du corps les plus travaillées.
export function workoutTitle(w) {
  if (w.name) return w.name;
  const ids = w.exercises.map((x) => x.exerciseId);
  const r = store.userData.routines.find((x) => x.exercises.length
    && ids.filter((id) => x.exercises.includes(id)).length >= Math.max(x.exercises.length, ids.length) / 2);
  if (r) return r.name;
  const by = {};
  for (const [m, v] of Object.entries(muscleLoad(w.exercises))) {
    const g = (MUSCLES.find((x) => x.id === m) || {}).group;
    if (g) by[g] = (by[g] || 0) + v;
  }
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => g);
  return top.length ? top.join(' et ') : 'Séance';
}

// Une étiquette seulement quand quelque chose a bougé
const impBadge = (imp, small = true) => {
  if (!imp) return '';
  const cls = imp > 0 ? 'green' : 'red';
  return `<span class="badge ${cls}" style="${small ? 'font-size:0.62rem;padding:2px 6px' : ''}">${signed(imp)}</span>`;
};

// ---------- Carte du corps ----------
// Charge de chaque muscle sur une liste d'exercices : chaque série validée
// compte pour la part du muscle (principal p %, secondaire p % × ratio). Les
// valeurs sont ensuite ramenées entre 0 et 1, le muscle le plus sollicité
// valant 1 : c'est ce qui donne le dégradé de couleur.
export function muscleLoad(exercises) {
  const ratio = store.userData.settings.secondaryRatio ?? 0.5;
  const acc = {};
  for (const wx of exercises) {
    const def = exerciseLookup(wx.exerciseId);
    const n = doneSets(wx).length;
    if (!def || !n) continue;
    for (const pm of def.primaryMuscles) acc[pm.m] = (acc[pm.m] || 0) + (pm.p / 100) * n;
    for (const sm of def.secondaryMuscles) acc[sm.m] = (acc[sm.m] || 0) + (sm.p / 100) * ratio * n;
  }
  return acc;
}
function normalizeLoad(acc) {
  const max = Math.max(0, ...Object.values(acc));
  const out = {};
  if (max > 0) for (const [m, v] of Object.entries(acc)) out[m] = v / max;
  return out;
}
export const workoutIntensity = (w) => normalizeLoad(muscleLoad(w.exercises));
// Muscles d'un exercice seul, d'après sa répartition (secondaires atténués)
export function exerciseIntensity(def) {
  const acc = {};
  for (const pm of def.primaryMuscles) acc[pm.m] = pm.p;
  for (const sm of def.secondaryMuscles) acc[sm.m] = sm.p * 0.6;
  return normalizeLoad(acc);
}

// Historique {date, id, score, imp} d'un exo, trié par date. `imp` est la
// variation (%) de la meilleure série par rapport à la séance précédente.
function exoHistory(exerciseId) {
  const h = exoEntries(exerciseId)
    .map(({ workout: w, wx }) => ({ date: w.date, id: w.id, vol: exoVolume(wx), score: exoScore(wx) }));
  h.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  h.forEach((e, i) => { e.imp = i > 0 ? pctChange(e.score, h[i - 1].score) : null; });
  return h;
}

// Amélioration (%) d'un exo dans une séance donnée vs l'occurrence précédente
function exoImprovementAt(exerciseId, workout) {
  const e = exoHistory(exerciseId).find((x) => x.id === workout.id);
  return e ? e.imp : null;
}

// Coefficient d'amélioration d'une séance = moyenne des améliorations d'exos ayant un précédent
export function sessionImprovement(workout) {
  const vals = [];
  for (const wx of workout.exercises) {
    const imp = exoImprovementAt(wx.exerciseId, workout);
    if (imp != null) vals.push(imp);
  }
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}

// ============================================================
// PICKER PLEIN ÉCRAN (recherche en haut → jamais derrière le clavier)
// ============================================================
export function openExercisePicker(onPick, title = 'Ajouter un exercice') {
  const overlay = el(`<div class="picker-overlay">
    <div class="picker-topbar">
      <input id="exo-search" type="text" placeholder="Rechercher" autocomplete="off">
    </div>
    <div class="picker-list" id="exo-list"></div>
    <button class="btn btn-secondary btn-block" id="btn-custom" style="margin:8px 0 0">${icons.plus} Exercice custom</button>
  </div>`);
  const { close } = openSheet({ title, content: overlay, variant: 'tall' });
  const list = overlay.querySelector('#exo-list');
  const renderList = (q = '') => {
    const nq = normalizeStr(q);
    const items = allExercises().filter((e) => exoMatches(e, nq));
    list.innerHTML = items.length ? '' : '<div class="empty-state">Aucun résultat</div>';
    for (const e of items.slice(0, 80)) {
      const b = el(`<button class="exo-search-item">${exoThumb(e.id, 40)}<span>${esc((exerciseLookup(e.id) || e).name)}</span>${gainChip(e.id)}</button>`);
      b.addEventListener('click', () => { const picked = exerciseLookup(e.id) || e; close(); onPick(picked); });
      list.appendChild(b);
    }
  };
  renderList();
  const input = overlay.querySelector('#exo-search');
  input.addEventListener('input', (e) => renderList(e.target.value));
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) setTimeout(() => input.focus(), 450); // au doigt, le focus coupait la montée du panneau
  overlay.querySelector('#btn-custom').addEventListener('click', () => {
    close();
    openExerciseEditor((exo) => onPick(exo));
  });
}

// ============================================================
// ÉDITEUR D'EXERCICE
// ============================================================
// existing = null pour créer, ou la définition de l'exercice pour la modifier.
// onSaved(exo) est appelé avec l'exercice créé/modifié (forme allExercises()).
//
// Chaque réglage est une LIGNE-BOUTON qui ouvre son propre petit panneau : la
// fenêtre reste lisible d'un coup d'œil (on voit l'état de tout l'exercice)
// et chaque réglage a la place qu'il lui faut quand on l'ouvre. Seul le nom se
// modifie directement, puisqu'il n'a besoin que d'un champ.
// Rien n'est écrit tant qu'on n'a pas validé : tout vit dans `draft`.
function openExerciseEditor(onSaved, existing = null) {
  const draft = {
    name: existing ? existing.name : '',
    primary: existing ? existing.primaryMuscles.map((x) => ({ ...x })) : [],
    secondary: existing ? existing.secondaryMuscles.map((x) => ({ ...x })) : [],
    equip: existing && existing.equip ? [...existing.equip] : [],
    rest: existing ? exoRestDuration(existing.id) : store.userData.settings.restTimerDefault,
  };

  const muscleSummary = (list) => (list.length
    ? list.map((x) => `${muscleLabel(x.m)} ${x.p}%`).join(', ')
    : 'Aucun');
  const equipSummary = () => (draft.equip.length ? draft.equip.map(equipLabel).join(', ') : 'Non renseigné');
  const totalPct = () => [...draft.primary, ...draft.secondary].reduce((a, x) => a + x.p, 0);

  const row = (key, label, value) => `<button type="button" class="ex-row" data-open="${key}">
      <span class="ex-row-l">${label}</span>
      <span class="ex-row-v">${esc(value)}</span>
      ${icons.chevron}
    </button>`;

  const form = el(`<div class="ex-edit">
    <label class="field ex-edit-name"><span>Nom</span>
      <input id="xe-name" type="text" placeholder="Mon exercice" value="${existing ? esc(existing.name) : ''}">
    </label>
    <div id="xe-rows"></div>
    <div class="ex-total" id="xe-total"></div>
  </div>`);

  const rowsHost = form.querySelector('#xe-rows');
  const totalEl = form.querySelector('#xe-total');
  const paint = () => {
    rowsHost.innerHTML = row('prim', 'Muscles principaux', muscleSummary(draft.primary))
      + row('sec', 'Muscles secondaires', muscleSummary(draft.secondary))
      + row('equip', 'Équipement', equipSummary())
      + row('rest', 'Repos', `${draft.rest}s`);
    const t = totalPct();
    totalEl.className = `ex-total ${t === 100 ? 'ok' : 'warn'}`;
    totalEl.textContent = t === 100
      ? 'Répartition musculaire : 100 %'
      : `Répartition musculaire : ${t} % (il faut 100 %)`;
  };
  paint();

  // ---- Panneau « Muscles » : plus de cases à cocher, un pourcentage suffit ----
  // Un muscle est retenu dès qu'il porte un pourcentage non nul. Le total des
  // deux listes doit faire 100 % : il est affiché en direct, avec ce qui reste.
  const openMuscleSheet = (kind) => {
    const list = kind === 'prim' ? draft.primary : draft.secondary;
    const other = kind === 'prim' ? draft.secondary : draft.primary;
    const otherTotal = other.reduce((a, x) => a + x.p, 0);
    const c = el(`<div>
      <div class="mus-edit">
        ${MUSCLES.map((m, i) => {
    const f = list.find((x) => x.m === m.id);
    const head = i === 0 || MUSCLES[i - 1].group !== m.group ? `<div class="mus-group">${m.group}</div>` : '';
    return `${head}<div class="mus-edit-row${f ? ' on' : ''}" data-m="${m.id}">
            <span class="mus-edit-l">${m.label}</span>
            <input class="mus-edit-p" type="number" inputmode="numeric" min="0" max="100" step="5"
              data-m="${m.id}" placeholder="0" value="${f ? f.p : ''}">
            <span class="mus-edit-u">%</span>
          </div>`;
  }).join('')}
      </div>
      <div class="ex-total" id="ms-total"></div>
      <button type="button" class="btn btn-primary btn-block" data-done style="margin-top:10px">Terminé</button>
    </div>`);
    const tot = c.querySelector('#ms-total');
    const read = () => [...c.querySelectorAll('.mus-edit-p')]
      .map((i) => ({ m: i.dataset.m, p: parseFloat(i.value) || 0 }))
      .filter((x) => x.p > 0);
    const upd = () => {
      const here = read().reduce((a, x) => a + x.p, 0);
      const t = here + otherTotal;
      tot.className = `ex-total ${t === 100 ? 'ok' : 'warn'}`;
      tot.textContent = t === 100
        ? 'Total 100 %'
        : `Total ${t} %, ${t < 100 ? `${100 - t} % à répartir` : `${t - 100} % de trop`}`;
      for (const r of c.querySelectorAll('.mus-edit-row')) {
        const v = parseFloat(r.querySelector('.mus-edit-p').value) || 0;
        r.classList.toggle('on', v > 0);
      }
    };
    upd();
    c.addEventListener('input', upd);
    const apply = () => {
      const vals = read();
      if (kind === 'prim') draft.primary = vals; else draft.secondary = vals;
      paint();
    };
    const sh = openSheet({
      title: kind === 'prim' ? 'Muscles principaux' : 'Muscles secondaires',
      content: c,
      onClose: apply,
    });
    c.querySelector('[data-done]').addEventListener('click', () => sh.close());
    return sh;
  };

  // ---- Panneau « Équipement » : sélection multiple ----
  const openEquipSheet = () => {
    const c = el(`<div>
      <div class="equip-grid">
        ${EQUIPMENT.map((q) => `<button type="button" class="equip-chip${draft.equip.includes(q.id) ? ' on' : ''}" data-q="${q.id}">${q.label}</button>`).join('')}
      </div>
      <button type="button" class="btn btn-primary btn-block" data-done style="margin-top:14px">Terminé</button>
    </div>`);
    const sh = openSheet({ title: 'Équipement', content: c, onClose: paint });
    c.querySelector('[data-done]').addEventListener('click', () => sh.close());
    c.addEventListener('click', (e) => {
      const b = e.target.closest('.equip-chip');
      if (!b) return;
      const id = b.dataset.q;
      if (draft.equip.includes(id)) draft.equip = draft.equip.filter((x) => x !== id);
      else draft.equip = [...draft.equip, id];
      b.classList.toggle('on');
      haptic();
    });
    return sh;
  };

  // ---- Panneau « Repos » ----
  const openRestSheet = () => {
    const c = el(`<div>
      <div class="card-row">
        <span style="font-size:0.85rem">Temps de repos entre les séries</span>
        <span class="num" id="xrest-val" style="color:var(--accent)">${draft.rest}s</span>
      </div>
      <input id="xrest" type="range" min="30" max="300" step="15" value="${draft.rest}">
      <button type="button" class="btn btn-primary btn-block" data-done style="margin-top:14px">Terminé</button>
    </div>`);
    c.querySelector('#xrest').addEventListener('input', (e) => {
      draft.rest = +e.target.value;
      c.querySelector('#xrest-val').textContent = `${draft.rest}s`;
    });
    const sh = openSheet({ title: 'Repos', content: c, onClose: paint });
    c.querySelector('[data-done]').addEventListener('click', () => sh.close());
    return sh;
  };

  rowsHost.addEventListener('click', (e) => {
    const b = e.target.closest('.ex-row');
    if (!b) return;
    haptic();
    if (b.dataset.open === 'prim') openMuscleSheet('prim');
    else if (b.dataset.open === 'sec') openMuscleSheet('sec');
    else if (b.dataset.open === 'equip') openEquipSheet();
    else if (b.dataset.open === 'rest') openRestSheet();
  });

  // Repos propre à l'exercice : stocké par identifiant, donc écrit une fois
  // l'exercice créé.
  const saveById = (id) => {
    const rbe = { ...(store.userData.settings.restByExercise || {}) };
    rbe[id] = draft.rest;
    store.saveUserData({ settings: { restByExercise: rbe } });
  };

  openModal({
    title: existing ? 'Modifier l\'exercice' : 'Créer un exercice',
    content: form,
    actions: [
      { label: 'Annuler' },
      {
        label: existing ? 'Enregistrer' : 'Créer',
        variant: 'btn-primary',
        onClick: (body) => {
          const name = body.querySelector('#xe-name').value.trim();
          if (!name) { toast('Nom requis', 'error'); return 'keep'; }
          if (!draft.primary.length) { toast('Au moins 1 muscle principal', 'error'); return 'keep'; }
          const t = totalPct();
          if (t !== 100) { toast(`Répartition à ${t} %, il faut 100 %`, 'error'); return 'keep'; }

          if (existing) {
            if (existing.isCustom) {
              const list = (store.userData.settings.customExercises || []).map((e) =>
                (e.id === existing.id
                  ? {
                    ...e,
                    name,
                    primaryMuscles: draft.primary,
                    secondaryMuscles: draft.secondary,
                    equip: draft.equip,
                  }
                  : e));
              store.saveUserData({ settings: { customExercises: list } });
            } else {
              // Exercice de la base intégrée : on empile des surcouches par
              // identifiant, sans jamais toucher à la base elle-même.
              const s = store.userData.settings;
              const namesOv = { ...(s.exerciseNames || {}) };
              namesOv[existing.id] = name;
              const musclesOv = { ...(s.exerciseMuscleOverrides || {}) };
              musclesOv[existing.id] = { primaryMuscles: draft.primary, secondaryMuscles: draft.secondary };
              const equipOv = { ...(s.exerciseEquip || {}) };
              equipOv[existing.id] = draft.equip;
              store.saveUserData({
                settings: {
                  exerciseNames: namesOv,
                  exerciseMuscleOverrides: musclesOv,
                  exerciseEquip: equipOv,
                },
              });
            }
            saveById(existing.id);
            toast('Exercice modifié', 'success');
            if (onSaved) onSaved(exerciseLookup(existing.id));
          } else {
            const exo = {
              id: 'custom_' + crypto.randomUUID().slice(0, 8),
              name,
              category: 'Custom',
              isCustom: true,
              primaryMuscles: draft.primary,
              secondaryMuscles: draft.secondary,
              equip: draft.equip,
              difficulty: 'Custom',
              equipment: draft.equip.includes('machine') ? 'Machine' : 'Other',
            };
            store.saveUserData({ settings: { customExercises: [...(store.userData.settings.customExercises || []), exo] } });
            saveById(exo.id);
            if (onSaved) onSaved(exo);
          }
        },
      },
    ],
  });
}

// ============================================================
// RÉORGANISATION (drag & drop tactile, réutilisé séance + routines)
// ============================================================
function openReorderSheet(labels, onDone) {
  const form = el(`<div>
    <div id="reorder-list" class="no-sheet-drag"></div>
    <button class="btn btn-primary btn-block" id="reorder-save" style="margin-top:6px">Valider l'ordre</button>
  </div>`);
  const sheet = openSheet({ title: 'Réorganiser', content: form });
  // Glisser une ligne pour la déplacer (ligne soulevée, voisines qui s'écartent)
  const reorder = reorderList(form.querySelector('#reorder-list'), labels, { dragIcon: icons.drag });
  form.querySelector('#reorder-save').addEventListener('click', () => {
    const order = reorder.order();
    sheet.close();
    onDone(order);
  });
}

// ============================================================
// TIMER DE REPOS — barre sticky en haut, toujours visible
// ============================================================
// Le repos est calculé sur l'horloge murale (instant de fin), et non par
// décrémentation d'un compteur : iOS gèle les setInterval quand la PWA passe en
// arrière-plan, ce qui faisait revenir sur un timer figé à la valeur qu'il avait
// au moment de quitter l'app. Même principe que le chrono de séance.
// resume : { endsAt, total } gardés avec la séance, pour reprendre le repos
// quand iOS a rechargé l'app entre deux séries.
function startRestTimer(exerciseId, resume = null) {
  if (!sessionUI) return;
  if (!resume) primeAudio(); // on est dans un toucher : le son de fin pourra jouer
  clearInterval(restInterval);
  const bar = sessionUI.overlay.querySelector('#rest-topbar');
  let total = resume ? resume.total : exoRestDuration(exerciseId);
  let endsAt = resume ? resume.endsAt : Date.now() + total * 1000;
  restRemaining = Math.ceil((endsAt - Date.now()) / 1000);
  const keep = () => { session.rest = { endsAt, total }; persistSession(); };
  keep();

  bar.classList.add('active');
  bar.classList.remove('pulse');
  const rtEl = bar.querySelector('.rt-time');
  const rtCounter = rtEl._roll || (rtEl._roll = rollingCounter(rtEl));
  const render = () => {
    rtCounter.set(formatTime(restRemaining).replace(/^0(\d:)/, '$1'));
    bar.querySelector('.progress-bar > div').style.transform = `translate3d(${Math.min(0, (restRemaining / total) * 100 - 100)}%, 0, 0)`;
  };
  render();

  const finish = () => {
    stopRestTimer();
    if (store.userData.settings.restSound) { beep(880); setTimeout(() => beep(880), 220); setTimeout(() => beep(1320, 0.35), 440); }
    haptic();
    toast('Repos terminé', 'success');
    // Éclair de couleur : visible téléphone posé, même son coupé
    const flash = el('<div class="rest-flash" aria-hidden="true"></div>');
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 1200);
  };

  restInterval = setInterval(() => {
    restRemaining = Math.ceil((endsAt - Date.now()) / 1000);
    if (restRemaining <= 0) { finish(); return; }
    render();
    if (restRemaining <= 5) bar.classList.add('pulse');
  }, 250);
  sessionUI.paint();

  bar.querySelector('#rt-skip').onclick = () => stopRestTimer();
  bar.querySelector('#rt-plus').onclick = () => {
    endsAt += 30000; total += 30;
    keep();
    restRemaining = Math.ceil((endsAt - Date.now()) / 1000);
    render();
  };
}
function stopRestTimer() {
  clearInterval(restInterval);
  restInterval = null;
  restRemaining = 0;
  if (session && session.rest) { delete session.rest; persistSession(); }
  if (sessionUI) {
    const bar = sessionUI.overlay.querySelector('#rest-topbar');
    if (bar) { bar.classList.remove('active', 'pulse'); }
    sessionUI.paint();
  }
}

// ============================================================
// MINI-BARRE (séance minimisée)
// ============================================================
function showMiniBar() {
  removeMiniBar();
  const bar = el(`<div id="mini-session">
    <span class="ms-label">${icons.play} Séance en cours <span class="ms-rest" id="ms-rest"></span></span>
    <span class="num ms-time" id="ms-time">${formatTime(elapsedSeconds())}</span>
  </div>`);
  bar.addEventListener('click', () => restoreSession());
  document.body.appendChild(bar);
  document.body.classList.add('has-mini');
}
function removeMiniBar() {
  document.body.classList.remove('has-mini');
  const b = document.getElementById('mini-session');
  if (b) b.remove();
}
function minimizeSession() {
  if (!sessionUI) return;
  if (pageRerender) pageRerender(); // le bouton + devient « Reprendre »
  sessionUI.overlay.classList.add('minimized');
  document.body.classList.remove('overlay-open');
  showMiniBar();
}
function restoreSession() {
  if (!sessionUI) return;
  sessionUI.overlay.classList.remove('minimized');
  document.body.classList.add('overlay-open');
  removeMiniBar();
}

// ============================================================
// DÉTAIL EXO (muscles, matériel, historique)
// ============================================================
// Le contenu est redessiné SUR PLACE (`paint`) plutôt que par réouverture :
// modifier l'exercice depuis le crayon laisse donc la fiche ouverte, à jour,
// là où on l'avait laissée.
export function openExerciseDetailSheet(exerciseId) {
  if (!exerciseLookup(exerciseId)) return;
  const host = el('<div></div>');
  let sheet = null;
  const paint = () => {
    host.innerHTML = '';
    host.appendChild(buildExerciseDetail(exerciseId));
    if (sheet) sheet.setTitle(exerciseLookup(exerciseId).name);
  };
  sheet = openSheet({
    title: exerciseLookup(exerciseId).name,
    content: host,
    // Crayon en haut à droite : édition complète de l'exercice. La fiche reste
    // ouverte derrière et se met à jour à l'enregistrement.
    headerAction: {
      icon: icons.edit,
      label: 'Modifier l\'exercice',
      onClick: () => openExerciseEditor(paint, exerciseLookup(exerciseId)),
    },
  });
  paint();
  return sheet;
}

const STATS_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19h16"/><path d="m5 15 4.5-4.5 3.5 3L19 7"/></svg>';

// Progression d'un exercice : meilleur 1RM estimé de chaque séance, sur la
// période choisie. Pas d'unité sur l'axe : on lit la pente, pas la valeur
// (au poids du corps, le score est un nombre de répétitions).
const exoStatsState = { scope: 'last10', metric: 'orm' };
// Les trois mesures d'une séance, sur les séries de travail
const liftSets = (wx) => workSets(wx).filter((s) => s.reps > 0);
const EXO_METRICS = {
  orm: ['1RM', exoScore],
  max: ['Charge max', (wx) => Math.max(0, ...liftSets(wx).map((s) => s.weight))],
  vol: ['Meilleure série', (wx) => Math.max(0, ...liftSets(wx).map((s) => s.weight * s.reps))],
};
function exerciseScoresByDate(exerciseId, metric = 'orm') {
  const fn = EXO_METRICS[metric][1];
  const by = {};
  for (const { workout: w, wx } of exoEntries(exerciseId)) {
    const v = fn(wx);
    if (v > 0) by[w.date] = Math.max(by[w.date] || 0, Math.round(v * 10) / 10);
  }
  return by;
}

// Une valeur par séance (abscisse = séances, pas le calendrier)
function openExerciseStatsSheet(exerciseId) {
  const st = exoStatsState;
  const series = Object.fromEntries(Object.keys(EXO_METRICS).map((k) => [k, exerciseScoresByDate(exerciseId, k)]));
  // 1RM actuel = celui de la dernière séance ; charge et série : les records
  const lastOf = (by) => { const d = Object.keys(by).sort(); return d.length ? by[d[d.length - 1]] : 0; };
  const bestOf = (by) => Math.max(0, ...Object.values(by));
  const current = { orm: lastOf(series.orm), max: bestOf(series.max), vol: bestOf(series.vol) };
  // Au poids du corps, le « 1RM » est un nombre de répétitions
  const unit = (k) => (k === 'orm' && !current.max ? 'reps' : 'kg');
  // Répétitions faites à la charge max de chaque séance (affichées au survol)
  const repsAtMax = {};
  for (const { workout: w, wx } of exoEntries(exerciseId)) {
    const top = series.max[w.date];
    for (const s of liftSets(wx)) if (s.weight === top) repsAtMax[w.date] = Math.max(repsAtMax[w.date] || 0, s.reps);
  }
  const SCOPES = [['last10', '10 dernières séances'], ['all', 'Toutes les séances']];
  const content = el(`<div>
    <div class="xs-metrics" id="xs-metric">
      ${Object.entries(EXO_METRICS).map(([k, [l]]) => `<button type="button" data-m="${k}" class="xs-metric${k === st.metric ? ' active' : ''}" aria-pressed="${k === st.metric}">
        <span>${l}</span><b class="num">${Math.round(current[k]).toFixed(0)}<small> ${unit(k)}</small></b>
      </button>`).join('')}
    </div>
    <div class="segment" id="xs-range" style="margin-bottom:10px">
      ${SCOPES.map(([v, l]) => `<button data-r="${v}" class="${v === st.scope ? 'active' : ''}">${l}</button>`).join('')}
    </div>
    <div class="period-head"><div class="per-mid" id="xs-head"></div></div>
    <div class="chart-wrap" id="xs-zone" style="height:240px"><canvas></canvas></div>
  </div>`);
  let chart = null;
  openSheet({
    title: exerciseLookup(exerciseId).name,
    content,
    onClose: () => { if (chart) { try { chart.destroy(); } catch (_) { /* déjà détruit */ } chart = null; } },
  });
  const draw = () => {
    const by = series[st.metric];
    const dates = Object.keys(by).sort();
    const pts = st.scope === 'last10' ? dates.slice(-10) : dates;
    let mid = 'Aucune séance';
    if (pts.length > 1) {
      const pct = Math.round(((by[pts[pts.length - 1]] - by[pts[0]]) / by[pts[0]]) * 100);
      mid = `<b class="num ${pct > 0 ? 'up' : pct < 0 ? 'down' : ''}">${signed(pct)}</b> depuis le ${fmtDateShort(pts[0])}`;
    } else if (pts.length === 1) mid = '1 séance';
    content.querySelector('#xs-head').innerHTML = `<span class="per-avg">${mid}</span>`;
    const labels = pts.map((d) => d.slice(8) + '/' + d.slice(5, 7));
    const options = lineChartOptions({ yTicks: 4, xTicks: 5 });
    options.scales.y.ticks.callback = (v) => Math.round(v);
    const kg = (v) => String(Math.round(v * 10) / 10);
    options.plugins.tooltip.callbacks = {
      label: (c) => (st.metric === 'max'
        ? `${kg(c.parsed.y)} kg × ${repsAtMax[pts[c.dataIndex]] || 0}`
        : `${Math.round(c.parsed.y).toFixed(0)} ${unit(st.metric)}`),
    };
    const ds = lineDataset(EXO_METRICS[st.metric][0], pts.map((d) => by[d]), '#FF8A1F');
    chart = makeChart(content.querySelector('canvas'), { type: 'line', data: { labels, datasets: [ds] }, options }, chart);
  };
  content.querySelector('#xs-metric').addEventListener('click', (e) => {
    const b = e.target.closest('.xs-metric'); if (!b || b.dataset.m === st.metric) return;
    st.metric = b.dataset.m;
    content.querySelectorAll('.xs-metric').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    haptic();
    draw();
  });
  content.querySelector('#xs-range').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    st.scope = b.dataset.r;
    content.querySelectorAll('#xs-range button').forEach((x) => x.classList.toggle('active', x === b));
    haptic();
    draw();
  });
  draw();
}

function buildExerciseDetail(exerciseId) {
  const def = exerciseLookup(exerciseId);
  const entries = exoEntries(exerciseId);
  const history = [...entries].sort((a, b) => b.workout.date.localeCompare(a.workout.date));

  // Meilleur 1RM estimé (Epley : poids × (1 + reps/30)) sur cet historique
  let best1rm = null;
  for (const { workout: w, wx } of entries) {
    for (const s of wx.sets) {
      if (!s.weight || !s.reps) continue;
      const orm = s.weight * (1 + s.reps / 30);
      if (!best1rm || orm > best1rm.orm) best1rm = { orm, weight: s.weight, reps: s.reps, date: w.date };
    }
  }

  const g = gainMap()[exerciseId];
  const spark = g && g.pts.length > 1 ? sparkSVG(g.pts.map((p) => p.v)) : '';
  const form = el(`<div>
    <div class="ed-body">${bodyMapSVG(exerciseIntensity(def), { size: 214, label: 'Muscles sollicités par l\'exercice' })}</div>
    ${g && g.pct != null ? `<button type="button" class="outline-card c-work" id="ed-gain"><span class="oc-t"><b>Progression</b><small>3 mois</small></span><span class="oc-spark">${spark}</span><b class="oc-v num">${signed(g.pct)}</b>${icons.chevron}</button>` : ''}
    ${best1rm ? `<div class="orm-card">
      <div class="orm-head">Meilleure série</div>
      <div class="orm-value">${fmtNum(best1rm.weight)} kg × ${best1rm.reps}</div>
      <div class="orm-sub">${fmtDateFull(best1rm.date)}</div>
    </div>` : ''}
    <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:14px">
      ${def.primaryMuscles.map((m) => `<span class="badge">${muscleLabel(m.m)} ${m.p}%</span>`).join('')}
      ${def.secondaryMuscles.map((m) => `<span class="badge violet">${muscleLabel(m.m)} ${m.p}%</span>`).join('')}
      ${(def.equip || []).map((q) => `<span class="badge equip-badge">${esc(equipLabel(q))}</span>`).join('')}
    </div>
    ${entries.length && !(g && g.pct != null) ? `<button type="button" class="btn btn-secondary btn-block" id="ed-stats" style="margin-bottom:14px">${STATS_ICON} Progression</button>` : ''}
    <div class="ed-hist-title">
      <h3 style="margin:0">Historique</h3>
    </div>
    <div id="ed-history">${history.length
    ? ''
    : '<div class="empty-state">Jamais réalisé</div>'}</div>
  </div>`);

  const statsBtn = form.querySelector('#ed-stats');
  if (statsBtn) statsBtn.addEventListener('click', () => openExerciseStatsSheet(exerciseId));
  const gainEl = form.querySelector('#ed-gain');
  if (gainEl) gainEl.addEventListener('click', () => openExerciseStatsSheet(exerciseId));

  const hostH = form.querySelector('#ed-history');
  // Séance retenue comme référence (colonne RÉF) : on la met en évidence.
  const refEntry = bestEntry(exerciseId);
  const refId = refEntry && refEntry.workout ? refEntry.workout.id : null;
  // Variation de la meilleure série par rapport à la séance précédente
  const impById = {};
  for (const e of exoHistory(exerciseId)) impById[e.id] = e.imp;
  for (const h of history) {
    const w = h.workout; const wx = h.wx;
    const imp = impById[w.id];
    const isRef = refId && w.id === refId;
    // La série qui sert à la comparaison est mise en avant : on voit tout de
    // suite CE QUI a progressé (ou non) d'une séance à l'autre.
    const top = topSet(wx);
    const labels = setLabels(wx.sets);
    const setsHtml = wx.sets.map((s, i) => `<div class="ed-set${s === top ? ' is-top' : ''}">
      <span class="ed-set-n ${labels[i].cls}">${labels[i].text}</span>
      <span class="ed-set-v">${setTxt(wx.exerciseId, s)}${rirTxt(s)}</span>
      ${s === top ? '<span class="ed-set-tag">Meilleure</span>' : ''}
    </div>`).join('');
    const row = el(`<div class="ed-hist-item${isRef ? ' ed-hist-best' : ''}">
      ${isRef ? '<span class="ed-best-tag">Référence</span>' : ''}
      <div class="ed-hist-head">
        <span class="ed-hist-date">${fmtDateFull(w.date)}</span>
        <span style="display:flex;align-items:center;gap:6px">
          ${imp == null ? '<span class="ed-imp first">1re</span>' : `<span class="ed-imp ${imp > 0 ? 'up' : imp < 0 ? 'down' : 'flat'}" title="Meilleure série vs séance précédente">${signed(imp)}</span>`}
          <button class="icon-btn" aria-label="Voir la séance" style="width:38px;height:38px">${icons.history}</button>
        </span>
      </div>
      <div class="ed-sets">${setsHtml}</div>
    </div>`);
    row.querySelector('.icon-btn').addEventListener('click', () => openWorkoutDetail(w, exerciseId));
    hostH.appendChild(row);
  }
  return form;
}

// La date du haut de la fiche glisse dans l'en-tête, à côté de « Séance »,
// au fil du défilement (transform et opacité, liés au scroll).
function dockDateOnScroll(content, short) {
  const sheet = content.closest('.sheet');
  const hero = content.querySelector('.wd-hero');
  if (!sheet || !hero) return;
  const body = sheet.querySelector('.sheet-body');
  const h3 = sheet.querySelector('.sheet-header h3');
  const tag = el(`<span class="wd-dock" aria-hidden="true">${esc(short)}</span>`);
  h3.appendChild(tag);
  const update = () => {
    const p = Math.max(0, Math.min(1, body.scrollTop / (hero.offsetHeight || 1)));
    hero.style.opacity = String(1 - p);
    hero.style.transform = `translate3d(0, ${(p * 14).toFixed(1)}px, 0) scale(${(1 - p * 0.25).toFixed(3)})`;
    tag.style.opacity = String(p);
    tag.style.transform = `translate3d(0, ${((1 - p) * 18).toFixed(1)}px, 0)`;
  };
  body.addEventListener('scroll', update, { passive: true });
  update();
}

// Vue d'une séance complète, en panneau :
//   en-tête (jour, date) · chiffres clés · carte du corps qui se retourne sur
//   les statistiques · exercices · actions (modifier en haut, routines /
//   supprimer en bas).
export function openWorkoutDetail(w, highlightId = null) {
  const sessImp = sessionImprovement(w);
  const d = parseISO(w.date);
  const weekday = d.toLocaleDateString('fr-FR', { weekday: 'long' });

  // ---- Statistiques de la séance (séries validées uniquement)
  const sets = w.exercises.flatMap((wx) => doneSets(wx));
  const nSets = sets.length;
  const nReps = sets.reduce((a, s) => a + (s.reps || 0), 0);
  const volume = Math.round(w.exercises.reduce((a, wx) => a + exoVolume(wx), 0));
  const load = muscleLoad(w.exercises);
  const loadTotal = Object.values(load).reduce((a, v) => a + v, 0) || 1;
  const topMuscles = Object.entries(load).sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([m, v]) => ({ m, pct: Math.round((v / loadTotal) * 100) }));
  const records = w.exercises.filter((wx) => isRecord(wx, w.date, w.id)).length;
  // Meilleure progression de la séance
  let bestProg = null;
  for (const wx of w.exercises) {
    const imp = exoImprovementAt(wx.exerciseId, w);
    if (imp != null && (!bestProg || imp > bestProg.imp)) bestProg = { id: wx.exerciseId, imp };
  }
  const nameOf = (id) => (exerciseLookup(id) || { name: id }).name;
  const impTxt = (v) => signed(v);
  const impCls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');

  const content = el(`<div class="wd">
    <div class="wd-hero">
      <div class="wd-date">${fmtDateFull(w.date)}</div>
      <div class="wd-day">${esc(workoutTitle(w))}, ${weekday}</div>
    </div>

    <div class="wd-stats">
      <div class="wd-stat"><span class="eyebrow">Durée</span><b class="num">${formatTime(w.totalTime || 0)}</b></div>
      <div class="wd-stat"><span class="eyebrow">Progression</span>
        ${sessImp != null ? `<b class="num ${impCls(sessImp)}">${impTxt(sessImp)}</b>` : '<b class="num flat">1re</b>'}</div>
      <div class="wd-stat"><span class="eyebrow">Séries</span><b class="num">${nSets}</b></div>
    </div>

    <div class="flip wd-flip" id="wd-flip" role="button" tabindex="0" aria-pressed="false"
      aria-label="Carte du corps. Toucher pour afficher les statistiques de la séance">
      <div class="flip-inner">
        <div class="flip-face">
          ${bodyMapSVG(workoutIntensity(w), { size: 280, label: 'Muscles travaillés pendant la séance' })}
          <div class="flip-hint">${icons.swap} Stats</div>
        </div>
        <div class="flip-face flip-back wd-back">
          <div class="wd-back-grid">
            <div><span class="eyebrow">Volume</span><b class="num">${volume.toFixed(0)}<small> kg</small></b></div>
            <div><span class="eyebrow">Répétitions</span><b class="num">${nReps}</b></div>
            <div><span class="eyebrow">Exercices</span><b class="num">${w.exercises.length}</b></div>
            <div><span class="eyebrow">Records</span><b class="num">${records}</b></div>
          </div>
          <div class="wd-muscles">
            <span class="eyebrow">Muscles les plus sollicités</span>
            ${topMuscles.map((t) => `<div class="wd-mus"><span>${muscleLabel(t.m)}</span><i><b style="width:${t.pct}%"></b></i><em class="num">${t.pct} %</em></div>`).join('')}
          </div>
          ${bestProg ? `<div class="wd-best"><span class="eyebrow">Meilleure progression</span><span class="wd-best-v">${esc(nameOf(bestProg.id))} <b class="${impCls(bestProg.imp)}">${impTxt(bestProg.imp)}</b></span></div>` : ''}
        </div>
      </div>
    </div>

    ${w.notes ? `<div class="wd-note"><span class="eyebrow">Note</span>${esc(w.notes)}</div>` : ''}

    <div class="wd-list-head"><h3>Exercices</h3><span class="muted num">${w.exercises.length}</span></div>
    ${w.exercises.map((wx) => {
      const def = exerciseLookup(wx.exerciseId) || { name: wx.exerciseId };
      const hl = wx.exerciseId === highlightId;
      const imp = exoImprovementAt(wx.exerciseId, w);
      const labels = setLabels(wx.sets);
      const top = topSet(wx);
      return `<button type="button" class="wd-exo${hl ? ' hl' : ''}" data-exo="${wx.exerciseId}" aria-label="${esc(def.name)}, voir le détail">
        <span class="wd-exo-head">
          ${exoThumb(wx.exerciseId, 44)}
          <span class="wd-exo-title">
            <span class="wd-exo-name">${esc(def.name)}</span>
            <span class="wd-exo-sub">${wx.sets.length} série${wx.sets.length > 1 ? 's' : ''}</span>
          </span>
          <span class="wd-exo-meta">
            ${wx.ss ? `<span class="ss-chip">SS${wx.ss}</span>` : ''}
            ${imp != null ? `<span class="ed-imp ${impCls(imp)}">${impTxt(imp)}</span>` : '<span class="ed-imp first">1re</span>'}
          </span>
        </span>
        <span class="wd-sets">
          ${wx.sets.map((s, j) => `<span class="wd-set${s === top ? ' is-top' : ''}"><span class="wd-set-n ${labels[j].cls}">${labels[j].text}</span><span class="wd-set-v">${setTxt(wx.exerciseId, s)}${rirTxt(s)}</span></span>`).join('')}
        </span>
      </button>`;
    }).join('')}
  </div>`);

  const flip = content.querySelector('#wd-flip');
  const toggleFlip = () => {
    flip.classList.toggle('flipped');
    flip.setAttribute('aria-pressed', flip.classList.contains('flipped') ? 'true' : 'false');
    haptic();
  };
  flip.addEventListener('click', toggleFlip);
  flip.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFlip(); } });
  content.addEventListener('click', (e) => {
    const exo = e.target.closest('.wd-exo');
    if (exo) openExerciseDetailSheet(exo.dataset.exo);
  });

  openModal({
    title: 'Séance',
    content,
    // Modifier : en haut à droite, comme sur les fiches d'exercice
    headerAction: {
      icon: icons.edit,
      label: 'Modifier la séance',
      onClick: ({ close }) => {
        close();
        // On vient souvent d'une fiche exercice restée ouverte derrière : sans
        // ça, la séance s'ouvrirait sous elle.
        closeAllOverlays();
        if (pageRerender) openSession(pageRerender, null, w);
      },
    },
    actions: [
      { label: `${icons.plus} Ajouter aux routines`, variant: 'btn-secondary', onClick: () => { addSessionToRoutine(w); } },
      { label: `${icons.trash} Supprimer`, variant: 'btn-danger-soft', onClick: (body, closeModal) => {
        closeModal();
        const undo = store.deleteWorkout(w.id);
        toast('Séance supprimée', 'info', { label: 'Annuler', onClick: () => { undo(); if (pageRerender) pageRerender(); } });
        if (pageRerender) pageRerender();
        return 'keep';
      } },
    ],
  });
  dockDateOnScroll(content, d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
}

// Crée une routine à partir d'une séance (les séries seront pré-remplies via la colonne RÉF)
function addSessionToRoutine(w) {
  const ids = w.exercises.map((wx) => wx.exerciseId);
  const input = el(`<div class="field-stack">
    <label class="field"><span>Nom de la routine</span><input type="text" class="rt-name-input" placeholder="Push A" value="Séance du ${fmtDateFull(w.date)}" autofocus></label>
    <div class="muted" style="font-size:0.75rem">${ids.length} exercice${ids.length > 1 ? 's' : ''}</div>
  </div>`);
  openModal({
    title: 'Ajouter aux routines',
    content: input,
    actions: [
      { label: 'Annuler' },
      {
        label: 'Créer', variant: 'btn-primary',
        onClick: (body) => {
          const name = body.querySelector('.rt-name-input').value.trim();
          if (!name) { toast('Nom requis', 'error'); return 'keep'; }
          store.saveRoutine({ id: crypto.randomUUID(), name, exercises: ids });
          toast('Routine créée', 'success');
          if (pageRerender) pageRerender();
        },
      },
    ],
  });
}

// ============================================================
// MENU ⋯ D'UN EXO
// ============================================================
function openExoMenu(idx) {
  const wx = session.exercises[idx];
  const def = exerciseLookup(wx.exerciseId) || { name: '?' };
  const form = el(`<div>
    <button class="menu-item" data-a="kind">${icons.edit} Type de la série</button>
    <button class="menu-item" data-a="drop">${icons.trash} Supprimer la série</button>
    <button class="menu-item" data-a="reorder">${icons.drag} Réorganiser les exercices</button>
    <button class="menu-item" data-a="superset">${icons.link} Superset…</button>
    <button class="menu-item" data-a="replace">${icons.swap} Remplacer l'exercice</button>
    <button class="menu-item" data-a="timed">${icons.play} ${isTimed(wx.exerciseId) ? 'Compter en répétitions' : 'Compter en secondes'}</button>
    <button class="menu-item" data-a="rest">${icons.pause} Mettre de côté (blessure)</button>
    <button class="menu-item danger" data-a="delete">${icons.trash} Supprimer</button>
  </div>`);
  const sheet = openSheet({ title: def.name, content: form });

  form.addEventListener('click', (e) => {
    const btn = e.target.closest('.menu-item');
    if (!btn) return;
    const a = btn.dataset.a;
    sheet.close();

    if (a === 'kind' || a === 'drop') sessionUI[a]();
    else if (a === 'delete') {
      confirmModal('Supprimer', `Retirer « ${esc(def.name)} » de la séance ?`, () => {
        session.exercises.splice(idx, 1);
        sessionUI.renderExos();
      }, true);
    } else if (a === 'replace') {
      openExercisePicker((exo) => {
        session.exercises[idx].exerciseId = exo.id;
        sessionUI.renderExos();
        toast(`Remplacé par ${exo.name}`, 'success');
      }, 'Remplacer par…');
    } else if (a === 'timed') {
      store.saveUserData({ settings: { timedExos: { [wx.exerciseId]: !isTimed(wx.exerciseId) } } });
      sessionUI.renderExos();
    } else if (a === 'rest') {
      store.saveUserData({ settings: { pausedExos: { [wx.exerciseId]: true } } });
      const [gone] = session.exercises.splice(idx, 1);
      sessionUI.renderExos();
      toast('Mis de côté, retiré des prochaines séances', 'info', { label: 'Annuler', onClick: () => {
        store.saveUserData({ settings: { pausedExos: { [wx.exerciseId]: false } } });
        if (session && sessionUI) { session.exercises.splice(idx, 0, gone); sessionUI.renderExos(); }
      } });
    } else if (a === 'reorder') {
      const labels = session.exercises.map((x) => (exerciseLookup(x.exerciseId) || { name: '?' }).name);
      openReorderSheet(labels, (order) => {
        session.exercises = order.map((i) => session.exercises[i]);
        sessionUI.renderExos();
      });
    } else if (a === 'superset') {
      openSupersetSheet(idx);
    }
  });
}

// Choix du type d'une série. Un appui sur un des trois boutons applique et
// referme aussitôt (pas de validation supplémentaire).
const RIR_BTNS = [0, 1, 2, 3, 4].map((n) => `<button type="button" data-rir="${n}" aria-label="${n === 4 ? '4 ou plus' : n} en réserve">${n === 4 ? '4+' : n}</button>`).join('');
const markRir = (host, s) => host.querySelectorAll('[data-rir]').forEach((b) => b.setAttribute('aria-pressed', !!s && s.rir === +b.dataset.rir));
// Toucher la valeur déjà choisie l'efface
const setRir = (s, n) => { if (s.rir === n) delete s.rir; else s.rir = n; };
function openSetKindSheet(set, onDone) {
  const current = set.kind || 'normal';
  const form = el(`<div>
    <div class="muted" style="font-size:0.78rem;line-height:1.5;margin-bottom:12px">
      Les séries d'échauffement et dégressives ne comptent pas comme performance :
      elles sont exclues de la séance de référence affichée en colonne RÉF.
    </div>
    <div class="set-kind-list">
      ${SET_KINDS.map((k) => `<button class="set-kind-btn ${k.cls} ${k.id === current ? 'active' : ''}" data-k="${k.id}">
        <span class="set-kind-badge ${k.cls}">${k.short || '#'}</span>
        <span>${k.label}</span>
      </button>`).join('')}
    </div>
    <div class="rir-bar in-sheet"><span>Reps en réserve</span>${RIR_BTNS}</div>
  </div>`);
  markRir(form, set);
  const sheet = openSheet({ title: 'Type de série', content: form });
  form.addEventListener('click', (e) => {
    const rir = e.target.closest('[data-rir]');
    if (rir) { setRir(set, +rir.dataset.rir); haptic(); sheet.close(); if (onDone) onDone(); return; }
    const b = e.target.closest('.set-kind-btn');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'normal') delete set.kind; else set.kind = k;
    haptic();
    sheet.close();
    if (onDone) onDone();
  });
}

function openSupersetSheet(idx) {
  const wx = session.exercises[idx];
  const others = session.exercises.map((x, i) => ({ x, i })).filter((o) => o.i !== idx);
  if (!others.length) { toast('Ajoute d\'abord un autre exercice', 'error'); return; }

  const form = el(`<div>
    <div class="muted" style="margin-bottom:10px">Exercices à lier</div>
    ${others.map((o) => {
      const d = exerciseLookup(o.x.exerciseId) || { name: '?' };
      const checked = wx.ss && o.x.ss === wx.ss;
      return `<label class="settings-row" style="cursor:pointer">
        <span class="row-label">${d.name} ${o.x.ss ? `<span class="ss-chip">SS${o.x.ss}</span>` : ''}</span>
        <input type="checkbox" data-i="${o.i}" ${checked ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--accent)">
      </label>`;
    }).join('')}
    <button class="btn btn-primary btn-block" id="ss-save" style="margin-top:10px">Lier</button>
  </div>`);
  const sheet = openSheet({ title: 'Superset', content: form });

  form.querySelector('#ss-save').addEventListener('click', () => {
    const selected = [...form.querySelectorAll('input:checked')].map((c) => +c.dataset.i);
    // Groupe : réutilise celui de l'exo s'il existe, sinon nouveau numéro
    const used = new Set(session.exercises.map((x) => x.ss).filter(Boolean));
    const group = wx.ss || (Math.max(0, ...used) + 1);
    // Détacher les anciens membres de ce groupe
    session.exercises.forEach((x, i) => { if (x.ss === group && i !== idx && !selected.includes(i)) delete x.ss; });
    if (selected.length) {
      wx.ss = group;
      selected.forEach((i) => { session.exercises[i].ss = group; });
      toast(`Superset SS${group} créé`, 'success');
    } else {
      delete wx.ss;
    }
    sheet.close();
    sessionUI.renderExos();
  });
}

// Choix au démarrage : partir d'une routine (les exercices sont déjà en place)
// ou d'une séance vide. Évite d'avoir à passer par la liste des routines.
export function openStartSessionSheet(rerender) {
  if (session) { restoreSession(); return; } // une séance est déjà en cours
  const tip = suggestRoutine();
  const tipText = tip && `Conseillée : ${tip.days == null ? 'jamais faite' : `dernière fois il y a ${tip.days} j`}${tip.late ? `, ${muscleLabel(tip.late).toLowerCase()} en retard` : ''}`;
  // La routine conseillée passe en tête de liste
  const routines = [...(store.userData.routines || [])].sort((a, b) => (tip && b === tip.routine) - (tip && a === tip.routine));
  const form = el(`<div class="ns-list">
    <button class="ns-item ns-empty" data-r="">${icons.plus} Séance vide</button>
    ${routines.map((r) => {
      const noms = r.exercises.map((id) => (exerciseLookup(id) || { name: id }).name);
      const isTip = tip && r === tip.routine;
      return `<button class="ns-item${isTip ? ' ns-tip' : ''}" data-r="${r.id}">
        <span class="ns-item-t">${esc(r.name)}</span>
        ${isTip ? `<span class="ns-tip-why">${esc(tipText)}</span>` : ''}
        ${noms.length ? `<span class="ns-item-exos">${noms.map((n) => `<i>${esc(n)}</i>`).join('')}</span>` : ''}
      </button>`;
    }).join('')}
  </div>`);
  const sheet = openSheet({ title: 'Nouvelle séance', content: form });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('.ns-item');
    if (!b) return;
    const routine = b.dataset.r ? routines.find((r) => r.id === b.dataset.r) : null;
    haptic();
    sheet.close();
    // La séance plein écran passe SOUS les panneaux (z-index inférieur) :
    // on retire ceux-ci tout de suite plutôt que d'attendre l'animation.
    closeAllOverlays();
    openSession(rerender, routine);
  });
}

// ============================================================
// MODE SÉANCE
// ============================================================
function openSession(rerenderPage, fromRoutine = null, editWorkout = null, resumeState = null) {
  if (session && sessionUI) { restoreSession(); return; }

  if (resumeState) {
    // Reprise d'une séance persistée (retour dans l'app après l'avoir quittée)
    session = resumeState;
  } else {
    session = {
      accumulated: editWorkout ? (editWorkout.totalTime || 0) : 0, // secondes déjà écoulées (hors période active en cours)
      startedAt: editWorkout ? null : Date.now(),                  // instant (epoch ms) du début de la période active en cours, ou null si en pause
      running: !editWorkout,
      date: editWorkout ? editWorkout.date : todayISO(),
      notes: editWorkout ? (editWorkout.notes || '') : '',
      editingId: editWorkout ? editWorkout.id : null,
      name: editWorkout ? workoutTitle(editWorkout) : (fromRoutine ? fromRoutine.name : ''),
      cur: 0, // exercice à l'écran
      deload: editWorkout ? !!editWorkout.deload : deloadOn(),
      exercises: editWorkout
        ? editWorkout.exercises.map((wx) => ({ exerciseId: wx.exerciseId, ss: wx.ss, sets: wx.sets.map((s) => ({ ...s })) }))
        : (fromRoutine ? activeExos(fromRoutine.exercises).map((id) => ({ exerciseId: id, sets: [] })) : []),
    };
  }
  persistSession();
  primeAudio(); // préparé ici : l'initialiser à la première série la faisait attendre

  const overlay = el(`<div class="session-overlay">
    <div class="session-top">
      <div class="session-header">
        <button class="round" id="s-minimize" aria-label="Réduire la séance">${icons.chevronDown}</button>
        <div class="s-title"><b>${esc(session.name || 'Séance libre')}</b><span class="num session-chrono" id="s-chrono">00:00</span></div>
        <button class="round" id="s-playpause" aria-label="Pause">${icons.pause}</button>
        <button class="round" id="s-finish" aria-label="${session.editingId ? 'Valider les modifications' : 'Terminer la séance'}">${icons.check}</button>
      </div>
      <div class="s-strip no-swipe"><div id="s-thumbs"></div><button id="s-add-exo" aria-label="Ajouter un exercice">${icons.plus}</button></div>
    </div>
    <div id="s-exos"></div>
    <section class="s-pick" id="s-pick" hidden>
      <div class="rest-topbar" id="rest-topbar">
        <span class="rt-label">Repos</span>
        <span class="num rt-time">0:00</span>
        <div class="progress-bar"><div></div></div>
        <button class="btn btn-ghost btn-sm" id="rt-plus">+30 s</button>
        <button id="rt-skip" hidden>Passer</button>
      </div>
      <div class="pick-body">
        <div class="wheels"></div>
        <h3 class="rir-h">RIR ressenti</h3>
        <div class="rir-cells" role="group" aria-label="Répétitions en réserve">${RIR_BTNS}<button type="button" data-warm>Échauffement</button></div>
        <p class="pick-legend"><i class="lg-last"></i>Dernière performance enregistrée</p>
      </div>
    </section>
    <button class="btn btn-ghost btn-block" id="s-quit">${session.editingId ? 'Annuler les modifications' : 'Abandonner la séance'}</button>
    <div class="s-foot"><button class="btn btn-cream btn-block" id="s-main"></button></div>
  </div>`);
  document.body.appendChild(overlay);
  document.body.classList.add('overlay-open');

  // Chrono en compteur à rouleaux : chaque seconde, le chiffre défile.
  const chrono = rollingCounter(overlay.querySelector('#s-chrono'));
  const tick = () => {
    if (!session) return;
    const secs = elapsedSeconds();
    chrono.set(formatTime(secs));
    const msTime = document.getElementById('ms-time');
    if (msTime) msTime.textContent = formatTime(secs);
    const msRest = document.getElementById('ms-rest');
    if (msRest) msRest.textContent = restInterval ? `Repos ${formatTime(restRemaining)}` : '';
  };
  tick(); // affichage immédiat (utile à la reprise)
  chronoInterval = setInterval(tick, 1000);
  keepAwake();
  // À la reprise (retour dans l'app), recale l'affichage tout de suite
  overlay.querySelector('#s-playpause').innerHTML = session.running ? icons.pause : icons.play;

  const closeSession = () => {
    clearInterval(chronoInterval);
    stopRestTimer();
    store.clearActiveSession();
    session = null;
    sessionUI = null;
    letSleep();
    removeMiniBar();
    document.body.classList.remove('overlay-open');
    overlay.remove();
    rerenderPage();
  };

  // ---------- Série en cours : roulettes, RIR, repos ----------
  const panel = overlay.querySelector('#s-pick');
  let chosen = null;  // série touchée (sinon la première à faire)
  let shown = null;   // { key, reps, kg } : roulettes à l'écran
  let feel = {};      // RIR ou échauffement choisi avant de valider
  const curRows = () => [...overlay.querySelectorAll('.exo-card.cur .set-row')];
  const curRow = () => (chosen == null ? openRow() : curRows()[chosen]);
  const typed = (row) => ({ kg: parseFloat(row.querySelector('.sr-kg').value), reps: parseInt(row.querySelector('.sr-reps').value, 10) });
  // Ce qu'on a fait la dernière fois à cette série
  const lastSet = (wx, i) => {
    const e = exoEntries(wx.exerciseId).filter((x) => x.workout.id !== session.editingId).pop();
    return (e && e.wx.sets[i]) || null;
  };
  const paintFeel = (last) => {
    panel.querySelectorAll('[data-rir]').forEach((b) => {
      b.setAttribute('aria-pressed', feel.rir === +b.dataset.rir);
      b.classList.toggle('last', !!last && last.rir === +b.dataset.rir);
    });
    panel.querySelector('[data-warm]').setAttribute('aria-pressed', !!feel.warm);
  };
  const paintPick = () => {
    const row = curRow(); const resting = !!restInterval;
    curRows().forEach((r) => r.classList.toggle('next', r === row));
    panel.hidden = !row && !resting;
    panel.classList.toggle('resting', resting && (chosen == null || !row));
    if (!row) return;
    const wx = session.exercises[+row.dataset.idx]; const i = +row.dataset.set;
    const timed = isTimed(wx.exerciseId);
    const ref = refEntry(wx.exerciseId); const last = lastSet(wx, i);
    const t = typed(row);
    // Déjà saisi, sinon la même série de la référence, sinon celle d'avant
    const like = (ref && ref.sets[i]) || last || doneSets(wx).pop() || (ref && ref.sets[ref.sets.length - 1]) || { weight: timed ? 0 : 20, reps: timed ? 30 : 10 };
    const kg = Number.isNaN(t.kg) ? like.weight : t.kg; const reps = t.reps || like.reps;
    const key = `${row.dataset.idx}:${i}:${wx.exerciseId}:${timed}`;
    if (!shown || shown.key !== key) {
      const s = wx.sets[i] || {};
      feel = { rir: s.rir, warm: s.kind === 'warmup' };
      const tip = suggestLoad(wx.exerciseId, session.editingId);
      const change = () => {
        const r = curRow(); if (!r) return;
        r.querySelector('.sr-reps').value = shown.reps.value; r.querySelector('.sr-kg').value = shown.kg.value;
        keepTyped(r);
      };
      const upTo = (n, step) => Array.from({ length: Math.floor(n / step) + 1 }, (_, k) => k * step);
      shown = {
        key,
        reps: wheel({ label: timed ? 'Durée' : 'Répétitions', unit: timed ? 'sec' : 'reps', values: upTo(timed ? Math.max(300, reps * 2) : Math.max(50, reps + 20), 1).slice(1), value: reps, last: last && last.reps, onChange: change }),
        kg: wheel({ label: 'Charge', unit: 'kg', values: upTo(Math.max(150, kg * 2), 0.5), value: kg, last: last && last.weight, tip: tip && tip.weight, onChange: change }),
      };
      panel.querySelector('.wheels').replaceChildren(shown.reps.node, el('<span class="wh-x" aria-hidden="true">×</span>'), shown.kg.node);
    }
    shown.reps.set(reps); shown.kg.set(kg);
    panel.querySelector('.pick-legend').hidden = !last;
    paintFeel(last);
  };
  panel.querySelector('.rir-cells').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    haptic();
    if (b.dataset.rir) feel = { rir: feel.rir === +b.dataset.rir ? undefined : +b.dataset.rir };
    else feel = { warm: !feel.warm };
    const row = curRow(); const wx = session.exercises[session.cur];
    // Une série déjà validée garde le changement tout de suite
    if (row && isDone(wx.sets[+row.dataset.set])) { applyFeel(wx.sets[+row.dataset.set]); renderExo(session.cur); }
    paintFeel(lastSet(wx, row ? +row.dataset.set : 0));
  });
  const applyFeel = (s) => {
    if (feel.rir == null) delete s.rir; else s.rir = feel.rir;
    if (feel.warm) s.kind = 'warmup'; else if (s.kind === 'warmup') delete s.kind;
  };
  const validate = () => {
    const row = curRow(); if (!row || !shown) return;
    row.querySelector('.sr-reps').value = shown.reps.value; row.querySelector('.sr-kg').value = shown.kg.value;
    keepTyped(row);
    applyFeel(session.exercises[+row.dataset.idx].sets[+row.dataset.set]);
    chosen = null;
    row.querySelector('.sr-check').click();
  };

  // Une case penchée par série : répétitions et charge, puis RIR
  const chipHTML = (wx, s, prev) => {
    const v = s && s.reps ? s : prev; const rir = s && s.rir != null ? s.rir : prev && prev.rir;
    const kind = s && s.kind === 'warmup' ? 'É' : s && s.kind === 'drop' ? 'D' : rir == null ? '' : rir === 4 ? '4+' : rir;
    const txt = !v ? 'À faire' : isTimed(wx.exerciseId) ? `${v.reps} s` : `${v.reps}×${fmtNum(v.weight ?? 0)}${isDone(s) ? ' kg' : ''}`;
    return `<span>${txt}</span>${kind === '' ? '' : `<i>${kind}</i>`}`;
  };

  // Carte d'un exercice (null si l'exercice n'existe plus)
  const exoCard = (wx, idx) => {
      const def = exerciseLookup(wx.exerciseId);
      if (!def) return null;
      // Référence = meilleure séance du dernier mois (séries de travail seules)
      const best = refEntry(wx.exerciseId);
      const timed = isTimed(wx.exerciseId);
      const prevSets = best ? best.sets : [];
      const imp = exoImprovement(wx);
      // Conseil affiché tant qu'aucune série n'est validée
      const tip = doneSets(wx).length || session.deload || timed ? null : suggestLoad(wx.exerciseId, session.editingId);

      // Une ligne par série de l'exo — validée ou non : dévalider ne fait donc
      // pas disparaître la ligne, ses valeurs restent en place et il suffit de
      // la revalider. On complète ensuite avec des lignes vides jusqu'au nombre
      // de séries de la référence, à reproduire.
      const rowSets = [...wx.sets];
      while (rowSets.length < prevSets.length) rowSets.push(null);
      if (!rowSets.length) rowSets.push(null); // exo sans historique : une ligne pour démarrer
      let rowsHtml = '';
      rowSets.forEach((s, i) => {
        const live = i < wx.sets.length; // série réelle (supprimable), même vide
        const done = isDone(s);
        const prev = prevSets[i];
        // Les champs cachés gardent les valeurs de la série, les roulettes les écrivent
        rowsHtml += `<div class="set-row${done ? ' done' : ''}${live ? ' sr-live' : ''}" data-idx="${idx}" data-set="${i}">
          <span hidden>
            <input class="sr-kg" type="number" step="any" min="0" value="${s && s.weight != null ? s.weight : ''}">
            <input class="sr-reps" type="number" min="1" value="${s && s.reps != null ? s.reps : ''}">
            <button class="sr-check${done ? ' on' : ''}" data-check="${i}">Valider</button>
            ${live ? '<button class="sr-del" data-del>Supprimer</button>' : ''}
          </span>
          <button type="button" class="chip" data-pick="${i}" aria-label="Série ${i + 1}${done ? ', validée' : ''}">${chipHTML(wx, s, prev)}</button>
        </div>`;
      });
      const lastOne = exoEntries(wx.exerciseId).filter((x) => x.workout.id !== session.editingId).pop();
      const lastTop = lastOne && topSet(lastOne.wx); const bestTop = best && topSet(best.wx);
      const perf = (x) => (timed ? `<b class="num">${x.reps}</b> s` : `${x.reps} × <b class="num">${fmtNum(x.weight)}</b> kg`);

      const muscles = def.primaryMuscles.map((m) => muscleLabel(m.m)).join(', ');
      const cur = idx === session.cur;
      return el(`<div class="exo-card${cur ? ' cur' : ''}" data-exo="${idx}">
        <div class="exo-hero" aria-hidden="true">${muscleThumbSVG(exerciseIntensity(def), 250)}</div>
        <div class="exo-head">
          <button class="exo-name-btn" data-detail="${idx}">
            <span class="exo-big">${esc(def.name)}</span>
            <span class="exo-mus">${esc(muscles)} ${wx.ss ? `<span class="ss-chip">SS${wx.ss}</span>` : ''} ${impBadge(imp)}</span>
          </button>
          <button class="round" data-menu="${idx}" aria-label="Options">${icons.dots}</button>
        </div>
        <div class="set-table no-swipe">${rowsHtml}<button class="sr-add" data-add="${idx}" aria-label="Ajouter une série">${icons.plus}</button></div>
        ${lastTop ? `<p class="perf-line"><span><small>Dernière perf.</small> ${perf(lastTop)}</span>${bestTop ? `<span class="perf-best">${icons.star} ${perf(bestTop)}</span>` : ''}</p>` : ''}
        ${tip ? `<button type="button" class="exo-tip" data-tip="${tip.weight}"><i></i>Charge conseillée : <b>${fmtNum(tip.weight)} kg</b></button>` : ''}
        ${timed && rowSets.some((s) => !isDone(s)) ? `<button type="button" class="btn btn-secondary btn-block hold-btn" data-hold="${idx}">${icons.play} <span>Lancer le chrono</span></button>` : ''}
      </div>`);
  };
  const renderExos = () => {
    const exosHost = overlay.querySelector('#s-exos');
    exosHost.innerHTML = session.exercises.length ? '' : '<div class="empty-state">Ajoute un premier exercice</div>';
    session.cur = Math.max(0, Math.min(session.exercises.length - 1, session.cur || 0));
    session.exercises.forEach((wx, idx) => { const c = exoCard(wx, idx); if (c) exosHost.appendChild(c); });
    paintStrip();
    persistSession();
  };
  // Une action sur une série ne redessine que son exercice
  const renderExo = (idx) => {
    const old = overlay.querySelector(`.exo-card[data-exo="${idx}"]`);
    old.replaceWith(exoCard(session.exercises[idx], idx));
    paintStrip();
    persistSession();
  };
  // Bandeau des exercices : une case par série, pleine une fois validée. Un seul
  // exercice à l'écran, et un seul gros bouton qui dit toujours la suite.
  const setCount = (wx) => Math.max(wx.sets.length, (refEntry(wx.exerciseId) || { sets: [] }).sets.length, 1);
  const openRow = () => overlay.querySelector('.exo-card.cur .set-row:not(.done)');
  const paintStrip = () => {
    overlay.querySelector('#s-thumbs').innerHTML = session.exercises.map((wx, i) => {
      const def = exerciseLookup(wx.exerciseId);
      if (!def) return '';
      const n = setCount(wx); const done = doneSets(wx).length;
      return `<button class="s-thumb${i === session.cur ? ' cur' : ''}" data-go="${i}" aria-label="${esc(def.name)}, ${done} série${done > 1 ? 's' : ''} sur ${n}" ${i === session.cur ? 'aria-current="true"' : ''}>
        <span class="s-pic">${muscleThumbSVG(exerciseIntensity(def), 62)}</span>
        <span class="s-dots">${Array.from({ length: Math.min(n, 6) }, (_, k) => `<i class="${k < done ? 'on' : ''}"></i>`).join('')}</span>
      </button>`;
    }).join('');
    paintPick();
    const row = curRow();
    const main = overlay.querySelector('#s-main');
    const last = session.cur >= session.exercises.length - 1;
    main.dataset.act = !session.exercises.length ? 'add' : row && restInterval && chosen == null ? 'rest' : row ? 'set' : last ? 'end' : 'next';
    main.textContent = { add: 'Ajouter un exercice', set: 'Valider la série', rest: 'Passer le repos', next: 'Exercice suivant', end: session.editingId ? 'Valider les modifications' : 'Terminer la séance' }[main.dataset.act];
    main.classList.toggle('btn-go', main.dataset.act === 'end');
    main.classList.toggle('quiet', main.dataset.act === 'rest');
  };
  const goExo = (i) => {
    session.cur = i; chosen = null;
    overlay.querySelectorAll('.exo-card').forEach((c) => c.classList.toggle('cur', +c.dataset.exo === i));
    paintStrip();
    persistSession();
    overlay.scrollTop = 0;
    const t = overlay.querySelector('.s-thumb.cur');
    if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', inline: 'center' });
  };

  // Menu ⋯ : ce qui touche la série en cours
  const curSet = () => {
    const row = curRow() || curRows().pop(); if (!row) return null;
    const { sets } = session.exercises[session.cur]; const i = +row.dataset.set;
    while (sets.length <= i) sets.push({ weight: null, reps: null, done: false });
    return { sets, i };
  };
  sessionUI = {
    overlay, renderExos, paint: paintStrip, close: closeSession,
    kind: () => { const c = curSet(); if (c) openSetKindSheet(c.sets[c.i], () => { shown = null; renderExo(session.cur); }); },
    drop: () => { const c = curSet(); if (c) { chosen = null; shown = null; renderExo(session.cur); curRows()[c.i].querySelector('.sr-del').click(); } },
  };
  renderExos();

  overlay.querySelector('#s-exos').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (chip) { chosen = +chip.dataset.pick; haptic(); paintStrip(); return; }
    // « Ajouter une série » : ajoute une série vide, non validée. C'est une
    // vraie ligne (et non un compteur) : si la série n'est finalement pas
    // faite, elle se supprime au doigt comme n'importe quelle autre.
    const addBtn = e.target.closest('.sr-add');
    if (addBtn) {
      const wxa = session.exercises[+addBtn.dataset.add];
      const refA = bestEntry(wxa.exerciseId);
      // Les lignes issues de la référence sont d'abord matérialisées, sinon le
      // bouton n'ajouterait rien de visible tant qu'elles ne sont pas remplies.
      const target = Math.max(wxa.sets.length, refA ? refA.sets.length : 0) + 1;
      while (wxa.sets.length < target) wxa.sets.push({ weight: null, reps: null, done: false });
      haptic();
      renderExo(+addBtn.dataset.add);
      return;
    }
    const checkBtn = e.target.closest('.sr-check');
    if (checkBtn) {
      const row = checkBtn.closest('.set-row');
      const exoIdx = +row.dataset.idx; const i = +row.dataset.set;
      const wxx = session.exercises[exoIdx];
      if (isDone(wxx.sets[i])) {
        // Dévalider : la ligne RESTE, avec les valeurs saisies. Il faudra la
        // revalider pour qu'elle recompte dans l'amélioration de l'exercice.
        const s = wxx.sets[i];
        const kg = parseFloat(row.querySelector('.sr-kg').value);
        const reps = parseInt(row.querySelector('.sr-reps').value, 10);
        if (!isNaN(kg)) s.weight = kg;
        if (reps) s.reps = reps;
        s.done = false;
        haptic();
        renderExo(exoIdx);
      } else {
        // Valider une série située après des lignes remplies mais non cochées
        // (ex. on saisit la série 1 sans la valider, puis on valide la série 2) :
        // on enregistre AUSSI ces lignes intermédiaires remplies, dans l'ordre,
        // sinon le re-rendu effacerait leurs valeurs restées dans le DOM.
        const card = row.closest('.exo-card');
        const rows = [...card.querySelectorAll('.set-row')];
        const captured = [];
        for (const r of rows) {
          const j = +r.dataset.set;
          if (j > i || isDone(wxx.sets[j])) continue; // au-delà, ou déjà validée
          let kg = parseFloat(r.querySelector('.sr-kg').value);
          let reps = parseInt(r.querySelector('.sr-reps').value, 10);
          // Cocher sans saisir valide la référence affichée en gris
          const ref = j === i ? (refEntry(wxx.exerciseId) || { sets: [] }).sets[j] : null;
          if (ref && isNaN(kg)) kg = ref.weight;
          if (ref && !reps) reps = ref.reps;
          if (isNaN(kg) && reps && isTimed(wxx.exerciseId)) kg = 0;
          if (j === i && (isNaN(kg) || !reps)) { toast(isTimed(wxx.exerciseId) ? 'Durée requise' : 'Poids et reps requis', 'error'); return; }
          if (isNaN(kg) || !reps) continue; // ligne intermédiaire vide : ignorée
          captured.push({ j, weight: kg, reps });
        }
        captured.sort((a, b) => a.j - b.j);
        for (const c of captured) {
          // Les lignes vides qui précèdent (venues de la référence) deviennent
          // de vraies séries non validées : chaque série garde ainsi son rang.
          while (wxx.sets.length <= c.j) wxx.sets.push({ weight: null, reps: null, done: false });
          const s = wxx.sets[c.j];
          s.weight = c.weight; s.reps = c.reps; s.done = true;
        }
        haptic();
        renderExo(exoIdx);
        startRestTimer(wxx.exerciseId);
      }
      return;
    }
    const delBtn = e.target.closest('.sr-del');
    if (delBtn) {
      const row = delBtn.closest('.set-row');
      const wxd = session.exercises[+row.dataset.idx]; const at = +row.dataset.set;
      const [gone] = wxd.sets.splice(at, 1);
      renderExo(+row.dataset.idx);
      toast('Série supprimée', 'info', { label: 'Annuler', onClick: () => { if (!session) return; wxd.sets.splice(at, 0, gone); renderExos(); } });
      return;
    }
    const holdBtn = e.target.closest('[data-hold]');
    if (holdBtn) {
      const paint = (icon, txt) => { holdBtn.innerHTML = `${icon} <span>${txt}</span>`; };
      const row = holdBtn.closest('.exo-card').querySelector('.set-row:not(.done)');
      if (!holdBtn._from) {
        // L'heure de départ, pas un compteur : juste même si iOS gèle la page
        holdBtn._from = Date.now();
        const show = () => { if (!holdBtn.isConnected) { clearInterval(holdBtn._t); return; } paint(icons.pause, `Arrêter, ${formatTime((Date.now() - holdBtn._from) / 1000)}`); };
        show(); holdBtn._t = setInterval(show, 250);
      } else {
        clearInterval(holdBtn._t);
        row.querySelector('.sr-reps').value = Math.max(1, Math.round((Date.now() - holdBtn._from) / 1000));
        holdBtn._from = null; paint(icons.play, 'Relancer le chrono');
        keepTyped(row); paintPick();
      }
      haptic();
      return;
    }
    const tipBtn = e.target.closest('.exo-tip');
    if (tipBtn) {
      const row = tipBtn.closest('.exo-card').querySelector('.set-row');
      row.querySelector('.sr-kg').value = tipBtn.dataset.tip;
      keepTyped(row); paintPick();
      haptic();
      return;
    }
    const detailBtn = e.target.closest('[data-detail]');
    if (detailBtn) { openExerciseDetailSheet(session.exercises[+detailBtn.dataset.detail].exerciseId); return; }
    const menuBtn = e.target.closest('[data-menu]');
    if (menuBtn) openExoMenu(+menuBtn.dataset.menu);
  });

  // Chaque frappe est gardée dans la séance, série validée ou non : redessiner
  // la carte ou quitter l'app ne fait rien perdre. On ne redessine pas ici, le
  // clavier est ouvert.
  function keepTyped(row) {
    const sets = session.exercises[+row.dataset.idx].sets; const i = +row.dataset.set;
    while (sets.length <= i) sets.push({ weight: null, reps: null, done: false });
    const s = sets[i];
    const w = parseFloat(row.querySelector('.sr-kg').value);
    s.weight = isNaN(w) ? null : w;
    s.reps = parseInt(row.querySelector('.sr-reps').value, 10) || null;
    // Modifier une série validée la dévalide : il faut recocher pour que la
    // performance de l'exercice soit recalculée.
    if (isDone(s)) {
      s.done = false;
      row.classList.remove('done');
      row.querySelector('.sr-check').classList.remove('on');
    }
    row.querySelector('.chip').innerHTML = chipHTML(session.exercises[+row.dataset.idx], s, null);
    persistSession();
  }
  overlay.querySelector('#s-exos').addEventListener('input', (e) => {
    const inp = e.target.closest('.sr-kg, .sr-reps');
    if (inp) keepTyped(inp.closest('.set-row'));
  });

  overlay.querySelector('#s-playpause').addEventListener('click', (e) => {
    if (session.running) {
      // On met en pause : on banque le temps couru dans accumulated
      session.accumulated = elapsedSeconds();
      session.startedAt = null;
      session.running = false;
    } else {
      // On reprend : nouvelle période active
      session.startedAt = Date.now();
      session.running = true;
    }
    e.currentTarget.innerHTML = session.running ? icons.pause : icons.play;
    persistSession();
    tick();
  });
  overlay.querySelector('#s-minimize').addEventListener('click', minimizeSession);
  overlay.querySelector('#s-thumbs').addEventListener('click', (e) => {
    const b = e.target.closest('.s-thumb');
    if (b) { haptic(); goExo(+b.dataset.go); }
  });
  overlay.querySelector('#s-main').addEventListener('click', (e) => {
    const act = e.currentTarget.dataset.act;
    if (act === 'set') validate();
    else if (act === 'rest') { haptic(); stopRestTimer(); }
    else if (act === 'next') goExo(session.cur + 1);
    else overlay.querySelector(act === 'add' ? '#s-add-exo' : '#s-finish').click();
  });
  overlay.querySelector('#s-quit').addEventListener('click', () => {
    confirmModal(
      session.editingId ? 'Annuler les modifications' : 'Abandonner',
      session.editingId ? 'Les modifications ne seront pas enregistrées. Continuer ?' : 'La séance sera perdue. Continuer ?',
      closeSession, true,
    );
  });
  overlay.querySelector('#s-add-exo').addEventListener('click', () => {
    openExercisePicker((exo) => {
      session.exercises.push({ exerciseId: exo.id, sets: [] });
      session.cur = session.exercises.length - 1;
      renderExos();
    });
  });
  overlay.querySelector('#s-finish').addEventListener('click', () => {
    // Seules les séries validées partent au résumé (et donc à l'enregistrement) :
    // les lignes ouvertes puis laissées en plan ne comptent pas.
    const withSets = session.exercises
      .map(savedExercise)
      .filter((x) => x.sets.length);
    if (!withSets.length) { toast('Aucune série enregistrée', 'error'); return; }
    showSummary(withSets, closeSession);
  });
}

function showSummary(exercises, closeSession) {
  const totalVolume = exercises.reduce((a, x) => a + exoVolume(x), 0);
  const totalSets = exercises.reduce((a, x) => a + x.sets.length, 0);
  // Meilleure série de chaque exercice, comparée à la séance précédente
  const perf = exercises.map((wx) => ({
    name: (exerciseLookup(wx.exerciseId) || { name: wx.exerciseId }).name,
    id: wx.exerciseId, top: topSet(wx), imp: exoImprovement(wx), record: isRecord(wx, session.date, session.editingId),
  })).filter((p) => p.top).sort((a, b) => b.record - a.record);

  const imps = perf.map((p) => p.imp).filter((v) => v != null);
  const mean = imps.length ? Math.round(imps.reduce((a, b) => a + b, 0) / imps.length) : null;
  const nRec = perf.filter((p) => p.record).length;
  const verdict = mean == null ? 'Première séance de ce type, elle servira de <b>repère</b>.'
    : mean > 0 ? `Tu es <b class="up">plus fort</b> que la dernière fois.${nRec ? ` ${nRec} record${nRec > 1 ? 's' : ''} battu${nRec > 1 ? 's' : ''}.` : ''}`
      : mean === 0 ? 'Tu <b>tiens</b> ton niveau.' : 'Un peu <b class="warn">en dessous</b> de la dernière fois, ça arrive.';

  const content = el(`<div>
    <p class="say">${verdict}</p>
    <div class="trio">
      <div><b class="num">${formatTime(elapsedSeconds())}</b><span>Durée</span></div>
      <div><b class="num">${totalSets}</b><span>Séries</span></div>
      <div><b class="num ${mean == null ? '' : trendCls(mean)}">${mean == null ? '1re' : signed(mean)}</b><span>Progression</span></div>
    </div>
    <h3 style="margin:14px 0 6px">Meilleures séries</h3>
    <div class="sum-perf">${perf.map((p) => `<div class="sum-row">
      <div><div class="sum-name">${esc(p.name)}</div><div class="muted">${p.top.weight || isTimed(p.id) ? setTxt(p.id, p.top) : `${p.top.reps} reps`}</div></div>
      <span class="sum-res${p.record ? ' rec' : ''}">${p.record ? 'Record' : session.deload ? 'Allégée' : p.imp == null ? 'Première fois' : p.imp === 0 ? 'Comme la dernière fois' : `${signed(p.imp)}`}</span>
    </div>`).join('')}</div>
    <button class="btn btn-secondary btn-block" id="sum-note" style="margin-top:14px">${icons.edit} <span id="sum-note-lbl">${session.notes ? 'Modifier la note' : 'Note de séance'}</span></button>
    ${session.notes ? `<div class="wd-note" id="sum-note-preview" style="margin-top:8px">${esc(session.notes)}</div>` : '<div id="sum-note-preview"></div>'}
  </div>`);

  content.querySelector('#sum-note').addEventListener('click', () => {
    const ta = el(`<textarea class="note-input" rows="4" placeholder="Ressenti, charges, douleurs…">${esc(session.notes)}</textarea>`);
    openModal({
      title: 'Note de séance',
      content: ta,
      actions: [
        { label: 'Annuler' },
        {
          label: 'Enregistrer', variant: 'btn-primary',
          onClick: (body) => {
            session.notes = body.querySelector('.note-input').value.trim();
            persistSession();
            content.querySelector('#sum-note-lbl').textContent = session.notes ? 'Modifier la note' : 'Note de séance';
            content.querySelector('#sum-note-preview').outerHTML = session.notes
              ? `<div class="wd-note" id="sum-note-preview" style="margin-top:8px">${esc(session.notes)}</div>`
              : '<div id="sum-note-preview"></div>';
          },
        },
      ],
    });
  });

  openModal({
    title: 'Résumé de séance',
    content,
    actions: [
      { label: 'Retour' },
      {
        label: 'Valider', variant: 'btn-primary',
        onClick: () => {
          const save = (totalTime) => {
            const payload = {
              id: session.editingId || crypto.randomUUID(),
              date: session.date,
              notes: session.notes,
              ...(session.name ? { name: session.name } : null),
              ...(session.deload ? { deload: true } : null),
              exercises,
              totalVolume: Math.round(totalVolume),
              totalTime,
            };
            if (session.editingId) store.updateWorkout(payload);
            else store.addWorkout(payload);
            toast(session.editingId ? 'Séance mise à jour' : 'Séance enregistrée', 'success');
            closeSession();
          };
          const secs = elapsedSeconds();
          // Au-delà de 2 h, on demande confirmation : le cas typique est d'avoir
          // oublié d'arrêter le chrono. On propose alors de saisir la vraie durée.
          if (secs > 7200) confirmSessionDuration(secs, save);
          else save(secs);
        },
      },
    ],
  });
}

// Séance anormalement longue (> 2 h) : on demande si la durée est correcte.
// « Oui » -> enregistrement classique. « Corriger » -> saisie h / min / s.
function confirmSessionDuration(seconds, onConfirm) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const content = el(`<div>
    <p class="confirm-text" style="margin-bottom:12px">
      Cette séance a duré <b style="color:var(--accent)">${formatTime(seconds)}</b>.
      Est-ce la bonne durée ? Si tu as oublié d'arrêter le chrono, corrige-la ci-dessous.
    </p>
    <div class="field-row" id="sd-fields" style="display:none">
      <label class="field"><span>Heures</span><input id="sd-h" type="number" inputmode="numeric" min="0" max="23" value="${h}"></label>
      <label class="field"><span>Minutes</span><input id="sd-m" type="number" inputmode="numeric" min="0" max="59" value="${m}"></label>
      <label class="field"><span>Secondes</span><input id="sd-s" type="number" inputmode="numeric" min="0" max="59" value="${s}"></label>
    </div>
  </div>`);

  openModal({
    title: 'Durée de la séance',
    content,
    actions: [
      {
        label: 'Corriger', variant: 'btn-secondary',
        onClick: (body) => {
          const fields = body.querySelector('#sd-fields');
          if (fields.style.display === 'none') {
            // 1er appui : on révèle les champs sans fermer la fenêtre
            fields.style.display = '';
            body.querySelector('#sd-h').focus();
            return 'keep';
          }
          const hh = Math.max(0, parseInt(body.querySelector('#sd-h').value, 10) || 0);
          const mm = Math.max(0, parseInt(body.querySelector('#sd-m').value, 10) || 0);
          const ss = Math.max(0, parseInt(body.querySelector('#sd-s').value, 10) || 0);
          const total = hh * 3600 + mm * 60 + ss;
          if (total <= 0) { toast('Durée invalide', 'error'); return 'keep'; }
          onConfirm(total);
        },
      },
      { label: 'Oui, c\'est correct', variant: 'btn-primary', onClick: () => onConfirm(seconds) },
    ],
  });
}

// ============================================================
// ROUTINES
// ============================================================
function openRoutineEditor(routine, rerender) {
  const r = routine
    ? { ...routine, exercises: [...routine.exercises] }
    : { id: crypto.randomUUID(), name: '', exercises: [] };
  const form = el(`<div>
    <label class="field"><span>Nom</span><input id="r-name" type="text" value="${esc(r.name)}" placeholder="Push A"></label>
    <div class="field"><span>Jours prévus</span><div class="day-chips" id="r-days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" data-d="${d}" aria-pressed="${(r.days || []).includes(d)}" aria-label="${['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][d]}">${'DLMMJVS'[d]}</button>`).join('')}</div></div>
    <div id="r-exos"></div>
    <div class="routine-editor-actions">
      <button class="btn btn-secondary btn-sm" id="r-add">${icons.plus} Exercice</button>
      <button class="btn btn-secondary btn-sm" id="r-reorder">${icons.drag} Réorganiser</button>
    </div>
  </div>`);

  form.querySelector('#r-days').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const d = +b.dataset.d; const on = b.getAttribute('aria-pressed') !== 'true';
    r.days = (r.days || []).filter((x) => x !== d).concat(on ? d : []);
    b.setAttribute('aria-pressed', on); haptic();
  });
  const listEl = form.querySelector('#r-exos');
  const renderList = () => {
    listEl.innerHTML = r.exercises.length ? '' : '<div class="empty-state">Aucun exercice</div>';
    r.exercises.forEach((id, i) => {
      const def = exerciseLookup(id);
      const row = el(`<div class="swipe-row routine-exo-row">
        <button class="swipe-del" data-del aria-label="Retirer l'exercice">${icons.trash}</button>
        <div class="swipe-content routine-exo">${i + 1}. ${esc(def ? def.name : id)}</div>
      </div>`);
      row.querySelector('[data-del]').addEventListener('click', () => { r.exercises.splice(i, 1); renderList(); });
      listEl.appendChild(row);
    });
  };
  renderList();
  attachSwipeToDelete(listEl, { rowSelector: '.routine-exo-row', contentSelector: '.swipe-content' });
  form.querySelector('#r-add').addEventListener('click', () => {
    openExercisePicker((exo) => { r.exercises.push(exo.id); renderList(); });
  });
  form.querySelector('#r-reorder').addEventListener('click', () => {
    if (r.exercises.length < 2) return;
    const labels = r.exercises.map((id) => (exerciseLookup(id) || { name: id }).name);
    openReorderSheet(labels, (order) => {
      r.exercises = order.map((i) => r.exercises[i]);
      renderList();
    });
  });

  openModal({
    title: routine ? 'Modifier la routine' : 'Nouvelle routine',
    content: form,
    actions: [
      { label: 'Annuler' },
      ...(routine ? [{ label: 'Supprimer', variant: 'btn-danger', onClick: () => { store.deleteRoutine(r.id); rerender(); } }] : []),
      {
        label: 'Enregistrer', variant: 'btn-primary',
        onClick: (body) => {
          r.name = body.querySelector('#r-name').value.trim() || 'Routine';
          store.saveRoutine(r);
          rerender();
        },
      },
    ],
  });
}

// ============================================================
// VOLUME DASHBOARD
// ============================================================
// ============================================================
// OBJECTIFS DE VOLUME (déplacés depuis les réglages)
// ============================================================
function openVolumeGoalsModal(rerender) {
  const goals = store.userData.settings.volumeGoals;
  const form = el(`<div>${MUSCLES.map((m, i) => `
    ${i === 0 || MUSCLES[i - 1].group !== m.group ? `<div class="mus-group">${m.group}</div>` : ''}
    <div class="settings-row" style="padding:7px 0">
      <span class="row-label">${m.label}</span>
      <input type="number" inputmode="numeric" data-m="${m.id}" min="0" max="40" value="${goals[m.id] || 0}" style="width:80px;min-height:40px">
    </div>`).join('')}
    <div class="muted" style="margin-top:8px">Sets / semaine / muscle</div>
  </div>`);
  openModal({
    title: 'Objectifs de volume',
    content: form,
    actions: [
      { label: 'Annuler' },
      {
        label: 'Enregistrer', variant: 'btn-primary',
        onClick: (body) => {
          const vg = {};
          body.querySelectorAll('input[data-m]').forEach((inp) => { vg[inp.dataset.m] = parseInt(inp.value, 10) || 0; });
          store.saveUserData({ settings: { volumeGoals: vg } });
          rerender();
        },
      },
    ],
  });
}

// ============================================================
// CALENDRIER DES SÉANCES
// ============================================================
const WD = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const pad2 = (n) => String(n).padStart(2, '0');

function workoutsByDate() {
  const map = {};
  for (const w of store.userData.workouts) (map[w.date] = map[w.date] || []).push(w);
  return map;
}
function isoOf(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function parseISO(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
function mondayOf(d) { const x = new Date(d); const off = (x.getDay() + 6) % 7; x.setDate(x.getDate() - off); return x; }

function dayCell(iso, byDate, todayIso, dim) {
  const ws = byDate[iso];
  const has = ws && ws.length;
  // Plusieurs séances le même jour : on cumule leurs muscles.
  const body = has ? bodyMapSVG(normalizeLoad(muscleLoad(ws.flatMap((w) => w.exercises))), { size: 64, gap: 4, cls: 'bm-cal' }) : '';
  return el(`<button class="cal-day${has ? ' has-session' : ''}${iso === todayIso ? ' is-today' : ''}${dim ? ' dim' : ''}" ${has ? '' : 'disabled'} data-date="${iso}">
    ${body}
    <span class="cal-dnum">${Number(iso.slice(8))}</span>
  </button>`);
}

// Les cinq dernières semaines, un corps par jour de séance
const CAL_WEEKS = 5;
function calendarBlock() {
  const byDate = workoutsByDate();
  const todayIso = isoOf(new Date());
  const start = mondayOf(parseISO(todayIso));
  start.setDate(start.getDate() - 7 * (CAL_WEEKS - 1));

  const card = el(`<div class="cal-block">
    <div class="cal-wd">${WD.map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="cal-grid" id="cal-grid"></div>
  </div>`);
  const grid = card.querySelector('#cal-grid');
  for (let i = 0; i < CAL_WEEKS * 7; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const iso = isoOf(d);
    grid.appendChild(dayCell(iso, byDate, todayIso, iso > todayIso));
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.cal-day'); if (!b || b.disabled) return;
    const ws = byDate[b.dataset.date]; if (!ws) return;
    openWorkoutDetail(ws[ws.length - 1]);
  });
  return card;
}

// Toutes les séances : le calendrier, puis la liste de la plus récente à la plus ancienne
function openHistorySheet() {
  const all = [...store.userData.workouts].sort((a, b) => b.date.localeCompare(a.date));
  const content = el(`<div><div id="calendar-host"></div><h3 class="big-h">Historique</h3><div id="hist-list">${all.length ? '' : '<div class="empty-state">Ta première séance s\'affichera ici</div>'}</div></div>`);
  content.querySelector('#calendar-host').appendChild(calendarBlock());
  const list = content.querySelector('#hist-list');
  let shown = 0;
  const more = () => {
    for (const w of all.slice(shown, shown + 20)) list.appendChild(workoutRow(w));
    shown += 20;
    if (shown < all.length) {
      const b = el('<button class="btn btn-secondary btn-block">Voir plus</button>');
      b.addEventListener('click', () => { b.remove(); more(); });
      list.appendChild(b);
    }
  };
  more();
  openSheet({ title: 'Séances', content });
}

// Une séance passée en une ligne : corps, nom, date, évolution
export function workoutRow(w) {
  const imp = sessionImprovement(w);
  const load = workoutIntensity(w);
  const n = w.exercises.reduce((a, wx) => a + doneSets(wx).length, 0);
  const b = el(`<button type="button" class="line-row">
    <span class="thumb">${muscleThumbSVG(load, 52)}</span>
    <span class="lr-t"><b>${esc(workoutTitle(w))}</b><small>${fmtDateShort(w.date)}, ${n} série${n > 1 ? 's' : ''}</small></span>
    ${imp == null ? '<span class="gain flat">1re</span>' : `<span class="gain num ${trendCls(imp)}">${signed(imp)}</span>`}
  </button>`);
  b.addEventListener('click', () => openWorkoutDetail(w));
  return b;
}

// Avancement de la semaine par muscle (séries faites sur 7 jours / objectif)
export function volumeRows() {
  const s = store.userData.settings;
  const sets = weeklySetsByMuscle(store.userData.workouts, exerciseLookup, todayISO(-6), todayISO(), s.secondaryRatio);
  const rows = MUSCLES.map((m) => {
    const done = Math.round((sets[m.id] || 0) * 10) / 10;
    const goal = s.volumeGoals[m.id] || 0;
    return { m, done, goal, pct: goal ? Math.round((done / goal) * 100) : 0 };
  });
  const progress = {};
  for (const r of rows) if (r.goal) progress[r.m.id] = Math.min(1, r.done / r.goal);
  return { rows, progress };
}

// byDate : { 'AAAA-MM-JJ': [variations en %] } ; chaque graphique garde sa
// propre période (state).
function improvementBuckets(kind, offset, byDate) {
  const R = periodRange(kind, offset, Object.keys(byDate).sort()[0]);
  const inR = (d) => d >= R.start && d <= R.end;
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const buckets = [];
  const add = (days, label) => buckets.push({ v: avg(days.flatMap((d) => byDate[d] || [])), label });
  // Barres sur la période élargie (défilement), moyenne sur la période visible
  const ext = R.ext.days;
  if (R.days.length <= 7) ext.forEach((d) => add([d], 'DLMMJVS'[new Date(d + 'T12:00:00').getDay()]));
  else if (kind === 'month' || (kind === 'all' && R.days.length <= 31)) ext.forEach((d) => { const n = +d.slice(8); add([d], n === 1 || n % 7 === 1 ? String(n) : ''); });
  else for (const b of monthBuckets(ext)) add(b.days, b.label);
  const all = Object.keys(byDate).filter(inR).flatMap((d) => byDate[d]);
  return { R, buckets, mean: avg(all), up: all.filter((v) => v > 0).length, down: all.filter((v) => v < 0).length, n: all.length };
}
function improvementChartHTML(state, byDate) {
  const { R, buckets, mean, up, down, n } = improvementBuckets(state.kind, state.offset, byDate);
  const max = Math.max(10, ...buckets.map((b) => Math.abs(b.v || 0)));
  return `${periodHead(R, `<span class="per-avg">${mean == null ? 'Aucune séance comparée' : `<b class="num ${mean > 0 ? 'up' : mean < 0 ? 'down' : ''}">${signed(mean)}</b> en moyenne`}</span>`)}
    <div class="impc-zone">
      <div class="impc-plot pg-view" ${pagerAttrs(R.ext.before, buckets.length, buckets.length - R.ext.before - R.ext.after, 2)}><div class="pg-track">${buckets.map((b) => `<div class="impc-col" title="${b.v == null ? '' : signed(b.v)}">
        <span class="impc-up">${b.v > 0 ? `<i style="height:${((b.v / max) * 100).toFixed(1)}%"></i>` : ''}</span>
        <span class="impc-down">${b.v < 0 ? `<i style="height:${((-b.v / max) * 100).toFixed(1)}%"></i>` : ''}${b.v === 0 ? '<i class="flat"></i>' : ''}</span>
        <span class="impc-lbl">${b.label}</span>
      </div>`).join('')}</div></div>
    </div>
    <div class="imp-sum"><b class="up">${up} en hausse</b><b class="down">${down} en baisse</b>${n - up - down ? `<b class="flat">${n - up - down} stable${n - up - down > 1 ? 's' : ''}</b>` : ''}</div>`;
}
// Bloc complet : choix de la période et graphique navigable.
export function improvementSection(byDate, state = { kind: 'week', offset: 0 }) {
  const sec = el(`<div class="imp-section">
    <div class="segment imp-kind">
      ${PERIODS.map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}
    </div>
    <div class="imp-box"></div>
  </div>`);
  const box = sec.querySelector('.imp-box');
  const seg = sec.querySelector('.imp-kind');
  const draw = () => {
    box.innerHTML = improvementChartHTML(state, byDate);
    pageBars(box.querySelector('.impc-plot'), (n) => { state.offset += n; draw(); });
  };
  seg.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.k === state.kind));
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.k === state.kind) return;
    state.kind = b.dataset.k; state.offset = 0;
    seg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
    draw();
  });
  draw();
  return sec;
}
export const sessionImpState = { kind: 'week', offset: 0 };
export function sessionImprovementsByDate() {
  const out = {};
  for (const w of store.userData.workouts) {
    const si = sessionImprovement(w);
    if (si != null) (out[w.date] = out[w.date] || []).push(si);
  }
  return out;
}

// Volume de la semaine, muscle par muscle : une jauge par muscle jusqu'à son
// objectif (verte une fois atteint), regroupées par zone avec le total de la
// zone. Toucher un muscle, sur la liste ou sur la carte du corps, ouvre son détail.
export function openVolumeSheet(rerender) {
  const { rows, progress } = volumeRows();
  const reached = rows.filter((r) => r.goal && r.done >= r.goal).length;
  const withGoal = rows.filter((r) => r.goal).length;
  const groups = [];
  for (const r of rows) {
    let g = groups[groups.length - 1];
    if (!g || g.name !== r.m.group) groups.push(g = { name: r.m.group, rows: [] });
    g.rows.push(r);
  }
  const fmt = (v) => String(Math.round(v * 10) / 10);
  const content = el(`<div>
    <div class="bm-card bm-week">${bodyMapSVG(progress, { size: 190, label: 'Avancement des objectifs de la semaine. Toucher un muscle pour son détail' })}
      <div class="bm-legend"><span>0 %</span><i></i><span>Objectif atteint</span></div>
    </div>
    <div class="vol-reached"><b class="num">${reached}</b> / ${withGoal} muscles à l'objectif sur 7 jours</div>
    <div class="volume-table" id="vol-table">
      ${groups.map((g) => {
        const done = g.rows.reduce((a, r) => a + r.done, 0); const goal = g.rows.reduce((a, r) => a + r.goal, 0);
        return `<div class="vol-block">
          <div class="vol-group"><span>${g.name}</span><small class="num">${fmt(done)} / ${goal}</small></div>
          ${g.rows.map((r) => `<button type="button" class="vol-row${r.goal && r.done >= r.goal ? ' ok' : ''}" data-m="${r.m.id}">
            <span class="vol-name">${r.m.label}</span>
            <span class="vol-bar"><i style="width:${r.goal ? Math.min(100, r.pct) : 0}%"></i></span>
            <span class="vol-val num">${fmt(r.done)}<small> / ${r.goal}</small></span>
          </button>`).join('')}
        </div>`;
      }).join('')}
    </div>
  </div>`);
  const sh = openSheet({
    title: 'Volume hebdo',
    content,
    headerAction: { icon: icons.edit, label: 'Objectifs de volume', onClick: ({ close }) => { close(); openVolumeGoalsModal(rerender); } },
  });
  content.querySelector('#vol-table').addEventListener('click', (e) => {
    const row = e.target.closest('.vol-row');
    if (row) openMuscleChart(row.dataset.m);
  });
  // Carte du corps : chaque muscle est une forme du sprite (#bm-f-lats…)
  const ids = new Set(MUSCLES.map((m) => m.id));
  content.querySelector('.bm-week').addEventListener('click', (e) => {
    const u = e.target.closest('use');
    const m = u && (u.getAttribute('href') || '').match(/^#bm-[fb]-(\w+)$/);
    if (m && ids.has(m[1])) openMuscleChart(m[1]);
  });
  return sh;
}

function openRoutinesSheet(rerender) {
  const routines = store.userData.routines;
  const content = el(`<div>
    <div id="routine-list">${routines.length ? '' : '<div class="empty-state">Aucune routine</div>'}</div>
    <button class="btn btn-secondary btn-block" id="btn-new-routine">${icons.plus} Nouvelle routine</button>
  </div>`);
  const sh = openSheet({ title: 'Routines', content });
  const rlist = content.querySelector('#routine-list');
  for (const r of routines) {
    const names = r.exercises.map((id) => (exerciseLookup(id) || { name: id }).name);
    const listHtml = names.length
      ? `<ol class="routine-exos">${names.map((n) => `<li>${esc(n)}</li>`).join('')}</ol>`
      : '<div class="muted" style="margin:4px 0 10px">Vide</div>';
    const card = el(`<div class="card" style="background:var(--surface-2);padding:12px">
      <div class="card-row"><h3 style="margin:0">${esc(r.name)}</h3>
        <button class="icon-btn" aria-label="Modifier">${icons.edit}</button></div>
      ${listHtml}
      <button class="btn btn-primary btn-sm btn-block">Lancer</button>
    </div>`);
    card.querySelector('.icon-btn').addEventListener('click', () => { sh.close(); openRoutineEditor(r, rerender); });
    card.querySelector('.btn-primary').addEventListener('click', () => { sh.close(); openSession(rerender, r); });
    rlist.appendChild(card);
  }
  content.querySelector('#btn-new-routine').addEventListener('click', () => { sh.close(); openRoutineEditor(null, rerender); });
}

// Navigateur d'exercices : liste + recherche (sans accents) + tri → statistiques
export function openExerciseBrowser() {
  let sortMode = 'alpha'; // 'alpha' | 'gain'
  const overlay = el(`<div class="picker-overlay">
    <div class="picker-topbar">
      <input id="xb-search" type="text" placeholder="Rechercher un exercice" autocomplete="off">
    </div>
    <div class="segment" id="xb-sort">
      <button data-s="alpha" class="active">A → Z</button>
      <button data-s="gain">Par progrès</button>
    </div>
    <div class="picker-list" id="xb-list"></div>
    <button class="btn btn-secondary btn-block" id="xb-custom" style="margin:8px 0 0">${icons.plus} Ajouter un exercice custom</button>
  </div>`);
  const { close } = openSheet({ title: 'Exercices', content: overlay, variant: 'tall' });
  const list = overlay.querySelector('#xb-list');
  let drawId = 0;
  const draw = (q = '', first = 150) => {
    const id = ++drawId;
    const nq = normalizeStr(q);
    const gains = gainMap();
    const pct = (x) => (gains[x.e.id] && gains[x.e.id].pct != null ? gains[x.e.id].pct : -Infinity);
    const items = allExercises()
      .map((e) => ({ e, name: (exerciseLookup(e.id) || e).name }))
      .filter((x) => exoMatches(x.e, nq));
    if (sortMode === 'gain') {
      items.sort((a, b) => (pct(b) === pct(a) ? 0 : pct(b) - pct(a)) || a.name.localeCompare(b.name));
    } else {
      items.sort((a, b) => a.name.localeCompare(b.name));
    }
    list.innerHTML = items.length ? '' : '<div class="empty-state">Aucun résultat</div>';
    const addRows = (rows) => { for (const { e, name } of rows) {
      const chip = gainChip(e.id); const thumb = exoThumb(e.id, 40);
      // Un exercice custom est glissable vers la gauche pour révéler une
      // poubelle (même geste que la suppression d'un repas ou d'une série).
      // Les exercices de la base intégrée ne sont pas supprimables.
      if (e.isCustom) {
        const wrap = el(`<div class="exo-swipe-row" data-cx="${e.id}">
          <button class="exo-del" data-del aria-label="Supprimer l'exercice">${icons.trash}</button>
          <button class="exo-search-item">${thumb}<span>${esc(name)}</span>${chip}</button>
        </div>`);
        wrap.querySelector('.exo-search-item').addEventListener('click', () => {
          if (wrap.classList.contains('swiped')) return; // poubelle ouverte : on n'ouvre pas la fiche
          openExerciseDetailSheet(e.id);
        });
        wrap.querySelector('[data-del]').addEventListener('click', () => {
          confirmModal('Supprimer l\'exercice', `Supprimer définitivement « ${esc(name)} » ? Les séances déjà enregistrées le conserveront.`, () => {
            const rest = (store.userData.settings.customExercises || []).filter((x) => x.id !== e.id);
            store.saveUserData({ settings: { customExercises: rest } });
            toast('Exercice supprimé', 'success');
            draw(overlay.querySelector('#xb-search').value);
          }, true);
        });
        list.appendChild(wrap);
      } else {
        const b = el(`<button class="exo-search-item">${thumb}<span>${esc(name)}</span>${chip}</button>`);
        b.addEventListener('click', () => { openExerciseDetailSheet(e.id); });
        list.appendChild(b);
      }
    } };
    addRows(items.slice(0, first));
    // Le reste après la montée du panneau (420 ms) : des dizaines de vignettes
    // dessinées pendant l'animation la faisaient saccader sur iPhone.
    if (items.length > first) setTimeout(() => { if (id === drawId && overlay.isConnected) addRows(items.slice(first, 150)); }, 450);
  };
  draw('', 14);

  // Exercices custom : glisser pour supprimer (avec confirmation)
  attachSwipeToDelete(list, { rowSelector: '.exo-swipe-row', contentSelector: '.exo-search-item', collapse: false });
  const searchInput = overlay.querySelector('#xb-search');
  searchInput.addEventListener('input', (e) => draw(e.target.value));
  overlay.querySelector('#xb-sort').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-s]');
    if (!btn) return;
    sortMode = btn.dataset.s;
    overlay.querySelectorAll('#xb-sort button').forEach((b) => b.classList.toggle('active', b === btn));
    draw(searchInput.value);
  });
  overlay.querySelector('#xb-custom').addEventListener('click', () => {
    openExerciseEditor((exo) => {
      toast(`« ${exo.name} » créé`, 'success');
      draw(searchInput.value); // rafraîchit la liste avec le nouvel exo
    });
  });
  // Pas de focus automatique au doigt : sur iPhone il fait défiler la page
  // (voire ouvre le clavier) en pleine montée du panneau, qui se coupe.
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) setTimeout(() => searchInput.focus(), 450);
}

// Clic sur un muscle : exercices de la semaine qui l'ont travaillé + amélioration dans le temps
export function openMuscleChart(muscleId) {
  const ratio = store.userData.settings.secondaryRatio;
  const sorted = [...store.userData.workouts].sort((a, b) => a.date.localeCompare(b.date));

  const weekStart = todayISO(-6);
  const perExo = {};
  for (const w of store.userData.workouts) {
    if (w.date < weekStart) continue;
    for (const wx of w.exercises) {
      const def = exerciseLookup(wx.exerciseId);
      if (!def) continue;
      const pm = def.primaryMuscles.find((m) => m.m === muscleId);
      const sm = def.secondaryMuscles.find((m) => m.m === muscleId);
      if (!pm && !sm) continue;
      const share = pm ? pm.p / 100 : (sm.p / 100) * ratio;
      const e = perExo[wx.exerciseId] || (perExo[wx.exerciseId] = { name: def.name, sets: 0, vol: 0, primary: !!pm });
      e.sets += wx.sets.length;
      e.vol += exoVolume(wx) * share;
    }
  }
  const exoRows = Object.entries(perExo).sort((a, b) => b[1].sets - a[1].sets);

  const series = [];
  for (const w of sorted) {
    const bm = workoutMuscleVolume(w, exerciseLookup, ratio);
    if (bm[muscleId]) series.push({ date: w.date, v: bm[muscleId] });
  }
  let pts = [];
  for (let i = 1; i < series.length; i++) {
    if (!series[i - 1].v) continue;
    pts.push({ date: series[i].date, v: Math.max(-100, Math.min(100, Math.round(((series[i].v / series[i - 1].v) - 1) * 100))) });
  }
  const muscleByDate = {};
  for (const p of pts) (muscleByDate[p.date] = muscleByDate[p.date] || []).push(p.v);

  const content = el(`<div>
    <h3 style="margin:0 0 4px">Exercices cette semaine</h3>
    <div id="mus-exos">${exoRows.length ? '' : '<div class="empty-state">Aucun exercice cette semaine</div>'}</div>
    <h3 style="margin:16px 0 8px">Amélioration</h3>
    <div id="mus-imp"></div>
  </div>`);
  const listHost = content.querySelector('#mus-exos');
  for (const [id, e] of exoRows) {
    const row = el(`<div class="mus-exo-row" data-exo="${id}">
      <div>
        <div class="mus-exo-name">${esc(e.name)} ${e.primary ? '' : '<span class="badge violet" style="font-size:0.56rem">secondaire</span>'}</div>
        <div class="muted">${e.sets} série${e.sets > 1 ? 's' : ''}, ${Math.round(e.vol).toFixed(0)} kg pondérés</div>
      </div>
      ${icons.chevron}
    </div>`);
    row.addEventListener('click', () => openExerciseDetailSheet(id));
    listHost.appendChild(row);
  }

  content.querySelector('#mus-imp').replaceWith(improvementSection(muscleByDate));
  openModal({
    title: `${muscleLabel(muscleId)}`,
    content,
    actions: [{ label: 'Fermer', variant: 'btn-primary' }],
  });
}

// ============================================================
// PAGE MUSCULATION : la prochaine séance en grand, puis trois portes
// ============================================================
let heroId = null; // routine choisie dans le bandeau (sinon la conseillée)

// Force d'ensemble : l'exercice médian, 100 = sa première séance de la période
export function strengthIndex(days = 90) {
  const all = Object.values(gainMap(days)).filter((g) => g.pct != null);
  if (!all.length) return null;
  const STEPS = 12;
  const series = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = todayISO(-Math.round(days * (1 - i / STEPS)));
    const vals = all.map((g) => { const p = g.pts.filter((x) => x.date <= t); return p.length ? p[p.length - 1].v / g.pts[0].v : null; }).filter((v) => v != null);
    if (vals.length) series.push(median(vals) * 100);
  }
  return { pct: Math.round(median(all.map((g) => g.pct)) * 10) / 10, series, up: all.filter((g) => g.pct > 0).length, n: all.length };
}

// Nom géant : deux lignes au plus, à la largeur de l'écran quel que soit le mot
export function giantTitle(name) {
  const words = name.toUpperCase().split(/\s+/).filter(Boolean);
  let lines = [words.join(' ')];
  if (words.length > 1) {
    let best = null;
    for (let i = 1; i < words.length; i++) {
      const l = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const m = Math.max(l[0].length, l[1].length);
      if (!best || m < best.m) best = { l, m };
    }
    lines = best.l;
  }
  const longest = Math.max(...lines.map((l) => l.length), 3);
  return `<span class="giant" style="--fit:${(92 / longest).toFixed(2)}">${lines.map((l) => `<span>${esc(l)}</span>`).join('')}</span>`;
}

// Le titre remplit la largeur, sans jamais toucher les bords
function fitGiant(root) {
  const g = root.querySelector('.giant');
  const fit = () => {
    const w = Math.max(...[...g.children].map((l) => l.getBoundingClientRect().width));
    if (w) g.style.setProperty('--fit', ((parseFloat(getComputedStyle(g).fontSize) / w) * 91).toFixed(2));
  };
  fit();
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (g.isConnected) fit(); });
}

const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
export function muscleNames(load, n = 3) {
  const names = [...new Set(Object.entries(load).sort((a, b) => b[1] - a[1]).map(([m]) => muscleLabel(m).replace(/ \(.*\)/, '').toLowerCase()))].slice(0, n);
  const s = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] || '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// Ce qu'une routine va faire travailler, avec autant de séries que la référence
export function routinePlan(r) {
  const exercises = activeExos(r.exercises).map((id) => ({ exerciseId: id, sets: Array.from({ length: Math.ceil((bestEntry(id) || { sets: [1, 1, 1] }).sets.length / (deloadOn() ? 2 : 1)) }, () => ({ reps: 1, weight: 1 })) }));
  const load = normalizeLoad(muscleLoad(exercises));
  return { load, sets: exercises.reduce((a, x) => a + x.sets.length, 0), muscles: Object.keys(load).length, exercises: exercises.length };
}

export function render(container) {
  const rerender = () => render(container);
  pageRerender = rerender;
  const { routines } = store.userData;
  const usable = routines.filter((r) => r.exercises.length);
  const tip = suggestRoutine();
  const hero = usable.find((r) => r.id === heroId) || (tip && tip.routine) || usable[0] || null;
  const plan = hero && routinePlan(hero);
  const { rows, progress } = volumeRows();
  const volDone = Math.round(rows.reduce((a, r) => a + r.done, 0));
  const volGoal = rows.reduce((a, r) => a + r.goal, 0);
  const load = plan ? plan.load : progress;
  const idx = strengthIndex();
  let why = '';
  if (hero && tip && tip.routine === hero) {
    why = tip.planned ? 'Prévue aujourd\'hui.' : tip.days == null ? 'Jamais faite.' : `Dernière fois il y a ${plural(tip.days, 'jour')}${tip.late ? `, <b>${muscleLabel(tip.late).toLowerCase()} en retard</b>` : ''}.`;
  }
  // Cinq semaines de séances, une colonne par jour de la semaine
  const wDates = new Set(store.userData.workouts.map((w) => w.date));
  const mon = mondayOf(new Date()); mon.setDate(mon.getDate() - 28);
  const today = todayISO();
  const cells = Array.from({ length: 35 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return isoOf(d); });
  const nMonth = cells.filter((d) => wDates.has(d)).length;

  container.innerHTML = '';
  const root = el(`<div class="wk-page">
    <div class="wk-hero">
      ${usable.length > 1 ? `<div class="slants no-swipe" id="hero-pick">${usable.map((r) => `<button data-r="${r.id}" class="${r === hero ? 'on' : ''}" aria-pressed="${r === hero}"><span>${esc(r.name)}</span></button>`).join('')}</div>` : ''}
      <div class="wk-stage">
        ${bodyMapSVG(load, { view: bestView(load), crop: [-3, isLegDay(load) ? 104 : 14, 140, 168], size: 366, cls: 'wk-fig', dim: true })}
        <h2>${giantTitle(session ? session.name || 'Séance libre' : hero ? hero.name : 'Séance libre')}</h2>
      </div>
      <p class="say">${hero ? esc(muscleNames(load)) : 'Choisis tes exercices au fil de la séance.'}</p>
      ${plan ? `<p class="wk-meta">${plural(plan.exercises, 'exercice')}, ${plural(plan.muscles, 'muscle')}, ${plural(plan.sets, 'série')}</p>` : ''}
      ${why ? `<p class="say small">${why}</p>` : ''}
      <button type="button" class="btn btn-go btn-block" id="btn-start">${icons.play} ${session ? 'Reprendre la séance' : 'Démarrer la séance'}</button>
      ${hero ? '' : '<button type="button" class="btn btn-ghost btn-block" id="btn-first-routine">Créer une routine</button>'}
    </div>
    <button type="button" class="outline-card c-work" id="btn-progress">
      <span class="oc-t"><b>Progression</b><small>3 mois</small></span>
      ${idx ? `<span class="oc-spark">${sparkSVG(idx.series)}</span><b class="oc-v num">${signed(Math.round(idx.pct))}</b>` : '<small class="oc-none">Après deux séances</small>'}
      ${icons.chevron}
    </button>
    <button type="button" class="outline-card c-work" id="btn-volume">
      <span class="oc-t"><b>Volume</b><small>7 jours</small></span>
      <span class="oc-seg">${segBar(volDone, volGoal, 12)}</span>
      <b class="oc-v num">${volDone}<small> / ${volGoal}</small></b>
      ${icons.chevron}
    </button>
    <button type="button" class="outline-card c-work" id="btn-history">
      <span class="oc-t"><b>Séances</b><small>${nMonth} en 5 semaines</small></span>
      <span class="oc-grid" aria-hidden="true">${cells.map((d) => `<i class="${wDates.has(d) ? 'on' : d > today ? 'off' : ''}"></i>`).join('')}</span>
      ${icons.chevron}
    </button>
    <label class="settings-row wk-row"><span><span class="row-label">Semaine allégée</span><span class="row-sub">${deloadOn() ? `Jusqu'au ${fmtDateFull(store.userData.settings.deloadUntil)}` : 'Moitié moins de séries, 90 % des charges, 7 jours'}</span></span><span class="switch"><input type="checkbox" id="wk-deload" ${deloadOn() ? 'checked' : ''}><span class="slider"></span></span></label>
    ${Object.keys(pausedExos()).filter((id) => pausedExos()[id] && exerciseLookup(id)).map((id) => `<div class="settings-row wk-row row-tap"><span><span class="row-label">${esc(exerciseLookup(id).name)}</span><span class="row-sub">Mis de côté</span></span><button type="button" class="btn btn-secondary btn-sm" data-back="${id}">Reprendre</button></div>`).join('')}
  </div>`);
  container.appendChild(root);
  fitGiant(root);
  root.prepend(pageHead({
    title: 'Musculation',
    left: [{ id: 'btn-routines', icon: icons.library, label: 'Routines' }],
    right: [{ id: 'btn-exo-browser', icon: icons.search, label: 'Exercices' }, { id: 'btn-new-session', icon: icons.plus, label: 'Autre séance' }],
  }));

  root.querySelector('#btn-start').addEventListener('click', () => { haptic(); openSession(rerender, session ? null : hero); });
  root.querySelector('#wk-deload').addEventListener('change', (e) => {
    store.saveUserData({ settings: { deloadUntil: e.target.checked ? todayISO(6) : '' } }); haptic(); rerender();
  });
  root.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => {
    store.saveUserData({ settings: { pausedExos: { [b.dataset.back]: false } } }); haptic(); rerender();
  }));
  root.querySelector('#btn-new-session').addEventListener('click', () => openStartSessionSheet(rerender));
  const first = root.querySelector('#btn-first-routine');
  if (first) first.addEventListener('click', () => openRoutineEditor(null, rerender));
  const pick = root.querySelector('#hero-pick');
  if (pick) pick.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const x = pick.scrollLeft;
    heroId = b.dataset.r; haptic(); rerender();
    container.querySelector('#hero-pick').scrollLeft = x;
  });
  root.querySelector('#btn-routines').addEventListener('click', () => openRoutinesSheet(rerender));
  root.querySelector('#btn-progress').addEventListener('click', () => goToPage(PAGE_PROGRESS));
  root.querySelector('#btn-volume').addEventListener('click', () => openVolumeSheet(rerender));
  root.querySelector('#btn-history').addEventListener('click', openHistorySheet);
  root.querySelector('#btn-exo-browser').addEventListener('click', openExerciseBrowser);
}

// Restaure une séance en cours persistée (retour dans l'app après l'avoir
// quittée). Rouvre l'overlay puis le minimise : l'utilisateur voit la mini-barre
// « Séance en cours » et n'a qu'à la toucher pour reprendre. Appelée au boot.
export function resumeActiveSession(rerenderPage) {
  if (session) return; // déjà une séance en mémoire
  const saved = store.loadActiveSession();
  if (!saved || !saved.exercises) return;
  const { rest } = saved;
  openSession(rerenderPage || (() => {}), null, null, saved);
  if (rest && rest.endsAt > Date.now()) startRestTimer(null, rest);
  minimizeSession();
}

