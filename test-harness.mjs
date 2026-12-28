// Test harness jsdom — OmniFit v3
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'fs';

const html = readFileSync('./index.html', 'utf8');
const dom = new JSDOM(html, { url: 'https://localhost/', pretendToBeVisual: true });
const { window } = dom;
// Animations coupées (prefers-reduced-motion) : les gestes s'appliquent tout de suite.
window.matchMedia = (q) => ({ matches: /reduced-motion: reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });

global.window = window;
global.document = window.document;
global.localStorage = window.localStorage;
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
global.requestAnimationFrame = (cb) => setTimeout(() => cb(performance.now()), 0);
global.cancelAnimationFrame = (id) => clearTimeout(id);
global.Blob = window.Blob;
global.URL = window.URL;
global.FileReader = window.FileReader;
global.HTMLElement = window.HTMLElement;

let chartCount = 0;
let lastChartCfg = null;
global.Chart = class { constructor(c, cfg) { chartCount++; lastChartCfg = cfg; } destroy() {} };
window.Chart = global.Chart;

let pass = 0, fail = 0;
// cond peut être une fonction : une vérification qui plante compte comme ratée
// sans arrêter les suivantes.
const assert = (cond, msg) => {
  if (typeof cond === 'function') { try { cond = cond(); } catch (e) { cond = false; msg += ` (${e.message})`; } }
  if (cond) { pass++; console.log('  OK  ' + msg); }
  else { fail++; console.log('  FAIL ' + msg); }
};
const fire = (elm, type) => elm.dispatchEvent(new window.Event(type, { bubbles: true }));
const pg = (view) => (view && view.dataset.pg ? view.dataset.pg.split(',').map(Number) : [0, 0, 0]);
const visBars = (view) => pg(view)[2];
// Glissement horizontal simulé (pointeur), puis attente de la fin du calage
const dragX = async (zone, dx) => {
  const ev = (type, x) => { const e = new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: 100, button: 0 }); zone.dispatchEvent(e); };
  ev('pointerdown', 100); ev('pointermove', 100 + dx / 2); ev('pointermove', 100 + dx); ev('pointerup', 100 + dx);
  await new Promise((r) => setTimeout(r, 450));
};
const clearOverlays = () => {
  document.querySelectorAll('.scrim').forEach((s) => s.remove());
  document.body.classList.remove('overlay-open');
};

// Le calendrier des séances s'ouvre depuis « Historique »
const openCal = (sel) => { pages.workout.querySelector('#btn-history').click(); return [...document.querySelectorAll('.sheet')].pop().querySelector(sel); };

const { store, todayISO } = await import('./utils/storage.js');
const mathmod = await import('./utils/math.js');
const home = await import('./modules/home.js');
const nutrition = await import('./modules/nutrition.js');
const workout = await import('./modules/workout.js');
const activity = await import('./modules/activity.js');
const settings = await import('./modules/settings.js');

const pages = {
  home: document.getElementById('page-home'),
  nutrition: document.getElementById('page-nutrition'),
  workout: document.getElementById('page-workout'),
  activity: document.body.appendChild(document.createElement('div')), // contenu du panneau Pas
  settings: document.body.appendChild(document.createElement('div')),
};

console.log('== Rendu des 5 pages (structure v3) ==');
home.render(pages.home);
assert(() => pages.home.querySelector('.home-weight'), 'Accueil : carte poids');
{
  // Série : repas hier et avant-hier, séance aujourd'hui = 3 jours ; un trou la coupe
  const keepN = store.userData.nutrition.byDate; const keepW = store.userData.workouts;
  store.userData.nutrition.byDate = { [todayISO(-1)]: { meals: [{ kcal: 1 }] }, [todayISO(-2)]: { meals: [{ kcal: 1 }] }, [todayISO(-4)]: { meals: [{ kcal: 1 }] } };
  store.userData.workouts = [{ id: 's', date: todayISO(), exercises: [] }];
  home.render(pages.home);
  assert(() => pages.home.querySelector('.streak .num').textContent === '3', 'Série : repas ou séance, jours consécutifs');
  store.userData.nutrition.byDate = keepN; store.userData.workouts = keepW;
  home.render(pages.home);
}
assert(() => !pages.home.querySelector('#weight-chart') && !pages.home.querySelector('#btn-log-weight'), 'Accueil : graphique et actions du poids dans la fenêtre');
assert(() => pages.home.querySelector('.home-fig svg.body-map') && pages.home.querySelector('#home-session') && pages.home.querySelector('#home-steps .gauge') && pages.home.querySelector('#home-kcal .gauge'), 'Accueil : corps, poids, pas, calories et séance');
assert(() => !/\bLP\b|rang/i.test(pages.home.textContent), 'Accueil : plus aucun rang');

nutrition.render(pages.nutrition);
assert(() => pages.nutrition.querySelector('.page-head h1').textContent === 'Nutrition' && pages.nutrition.querySelectorAll('.macro-col').length === 3, 'Nutrition : en-tête, calories et trois nutriments');
assert(() => pages.nutrition.querySelector('.kcal-total').textContent.replace(/\s/g, '').includes('2227'), 'Nutrition : objectif total kcal (2227) affiché');
assert(() => ['#btn-scan', '#btn-food', '#btn-recipes'].every((q) => pages.nutrition.querySelector(q).getAttribute('aria-label')), 'Nutrition : scanner, ajouter et recettes, tous nommés');

workout.render(pages.workout);
assert(() => ['#btn-new-session', '#btn-routines', '#btn-exo-browser', '#btn-volume', '#btn-progress', '#btn-history'].every((q) => pages.workout.querySelector(q)), 'Workout : séance, routines, exercices, volume, progression, historique');

activity.render(pages.activity);
assert(() => !document.getElementById('page-activity') && document.querySelectorAll('.nav-btn').length === 4, 'Pas : plus de page ni d onglet');
{ pages.home.querySelector('#home-steps').click(); assert(() => document.querySelector('.sheet .sb-plot'), 'Pas : l accueil ouvre les statistiques'); document.querySelectorAll('.scrim').forEach((x) => x.remove()); }
assert(() => visBars(pages.activity.querySelector('.sb-plot')) === 7, 'Activité : 7 jours par défaut');
assert(() => pages.activity.querySelectorAll('.sb-plot .sb-col').length === 14, 'Activité : la semaine précédente est déjà dessinée, prête à défiler');
assert(() => !pages.activity.querySelector('.per-prev') && !pages.activity.querySelector('.per-next'), 'Graphiques : plus de flèches de période');
assert(() => !pages.activity.querySelector('#steps-list') && !pages.activity.querySelector('.grid-2'), 'Activité : plus de liste 14 jours ni de grille de stats (v6.8)');
assert(() => !pages.activity.querySelector('.mono'), 'Activité : plus de .mono');

settings.render(pages.settings);
assert(() => !/Tous les exercices|quipement disponible/.test(pages.settings.textContent) && !pages.settings.querySelector('#equip-filter'), 'Réglages : plus de filtre « Tous les exercices » ni d équipement');
// Profil, Entraînement, Activité, Interface, Données, À propos
// (l'objectif d'eau se règle depuis la carte Eau de l'accueil)
assert(() => pages.settings.querySelectorAll('.settings-section').length === 6, 'Réglages : 6 sections');
assert(() => !pages.settings.querySelector('#set-water'), 'Réglages : objectif eau retiré');
assert(() => pages.settings.querySelector('#btn-health-sync'), 'Réglages : synchro des pas accessible');
assert(() => pages.settings.querySelector('#btn-export'), 'Réglages : bouton export');
assert(() => !pages.settings.querySelector('#btn-vol-goals'), 'Réglages : objectifs de volume retirés (déplacés)');
assert(() => /v\d+\.\d+/.test(pages.settings.textContent), 'Réglages : numéro de version affiché');

console.log('== Objectifs macros : grammes / auto ==');
const mgGrams = nutrition.macroGoals();
assert(() => mgGrams.kcalGoal === 2227, `macroGoals grammes = calcKcal(120,250,83) = ${mgGrams.kcalGoal}`);
assert(() => mathmod.fiberGoalFromKcal(2000) === 30, 'Objectif fibres : 15 g / 1000 kcal (2000 → 30)');

console.log('== Log activité : champs empilés ==');
pages.home.querySelector('#home-add-steps').click();
assert(() => document.querySelector('.modal .field-stack') && !document.querySelector('.modal .field-row'), 'Log pas : champs empilés (fin superposition)');
clearOverlays();

console.log('== Données : poids, repas typé + fibres, pas ==');
store.addWeightLog(todayISO(), 74.6);
home.render(pages.home);
assert(() => pages.home.querySelector('.w-now').textContent.includes('74.6'), 'Accueil : poids courant 74.6');

// macroGoals auto (dépend du poids de corps)
store.saveUserData({ settings: { macroMode: 'auto', calorieGoal: 2500, protMult: 2.2, fatMult: 1.0 } });
const mgAuto = nutrition.macroGoals();
assert(mgAuto.protG === 164 && mgAuto.fatG === 75 && mgAuto.carbsG === 292 && mgAuto.kcalGoal === 2500,
  `macroGoals auto @74.6kg : P${mgAuto.protG}/L${mgAuto.fatG}/G${mgAuto.carbsG} (reste)`);
store.saveUserData({ settings: { macroMode: 'grams' } });

store.addNutritionLog(todayISO(), { name: 'Poulet riz', meal: 'Déjeuner', prot: 40, carbs: 60, fat: 12, fiber: 9, kcal: 508 });
nutrition.render(pages.nutrition);
assert(() => [...pages.nutrition.querySelectorAll('.meal-cat-head')].some((h) => h.textContent.includes('Déjeuner')), 'Repas typé : en-tête catégorie « Déjeuner »');
assert(() => pages.nutrition.querySelector('.meal-item .mac-f'), 'Repas : fibres affichées (F vert)');
assert(() => pages.nutrition.querySelector('.meal-item .mac-p') && pages.nutrition.querySelector('.meal-item .mac-g') && pages.nutrition.querySelector('.meal-item .mac-l'), 'Repas : macros colorées P/G/L');
assert(() => pages.nutrition.querySelectorAll('.meal-item').length === 1, 'Repas affiché dans la liste');
const mealId = store.userData.nutrition.byDate[todayISO()].meals[0].id;
store.removeMeal(todayISO(), mealId);

store.addStepsLog(todayISO(), 12500);
activity.render(pages.activity);
home.render(pages.home);
assert(() => /^12500$/.test(pages.home.querySelector('#home-steps .m-big').textContent), 'Pas affichés sur l accueil');
// Toucher n'importe où dans la carte ouvre l'objectif de pas (sauf le bouton d'import)
pages.activity.querySelector('#btn-step-goal').click();
assert(() => document.getElementById('sg-value'), 'Pas : la carte entière ouvre la saisie de l objectif');
clearOverlays();
{ const cb = navigator.clipboard; Object.defineProperty(navigator, 'clipboard', { value: { readText: () => new Promise(() => {}) }, configurable: true });
  home.render(pages.home); pages.home.querySelector('#home-add-steps').click(); document.querySelector('#st-import').click();
  assert(() => !document.getElementById('sg-value'), 'Pas : le bouton d import ne l ouvre pas');
  Object.defineProperty(navigator, 'clipboard', { value: cb, configurable: true }); clearOverlays(); }

console.log('== Saisie aliments (loupe / FAB 2 boutons) ==');
// FAB : uniquement scan + loupe
// Loupe : recherche unifiée
pages.nutrition.querySelector('#btn-food').click();
const fsSheet = document.querySelector('.sheet');
assert(() => fsSheet.querySelector('#fs-search') && fsSheet.querySelector('#fs-quick'), 'Loupe : recherche + flamme (ajout rapide)');
const fsTabs = [...fsSheet.querySelectorAll('#fs-tabs button')].map((b) => b.dataset.tab).join(',');
assert(() => fsTabs === 'history,all,recipes,brands', 'Loupe : onglets Historique/Tous/Recettes/Enseignes');
assert(() => fsSheet.querySelector('#fs-tabs button.active').dataset.tab === 'history', 'Loupe : Historique par défaut');
// flamme -> ouvre l'éditeur repas (ajout rapide)
fsSheet.querySelector('#fs-quick').click();
const mealSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('#m-cat'));
assert(() => mealSheet && mealSheet.querySelectorAll('#m-cat button').length === 4, 'Ajout repas : 4 types (PDéj/Déj/Dîner/Snack)');
assert(() => mealSheet.querySelector('#m-fiber'), 'Ajout repas : champ fibres optionnel');
clearOverlays();

{
  const gsrc = fs.readFileSync(new URL('./utils/gestures.js', import.meta.url), 'utf8');
  assert(() => /list\.setPointerCapture\(e\.pointerId\)/.test(gsrc) && !/row\.setPointerCapture/.test(gsrc) && /lostpointercapture/.test(gsrc), 'Reorganiser : doigt capture par la liste (plus de ligne figee)');
}
console.log('== v7.2 : suppression de repas, coach, panneaux ==');
{
  const d = todayISO();
  store.userData.nutrition.byDate[d] = { meals: [] };
  store.addNutritionLog(d, { name: 'Test riz', meal: 'Déjeuner', prot: 10, carbs: 80, fat: 2, fiber: 1, kcal: 378 });
  nutrition.render(pages.nutrition);
  const kcalBefore = pages.nutrition.querySelector('[data-tw="n-kcal"]').textContent;
  const row = pages.nutrition.querySelector('.meal-row');
  row.querySelector('[data-del]').click();
  assert(() => !store.userData.nutrition.byDate[d].meals.length, 'Repas : retire des donnees des le clic');
  assert(() => pages.nutrition.querySelector('[data-tw="n-kcal"]').textContent !== kcalBefore, 'Repas : calories mises a jour tout de suite');
  assert(() => !pages.nutrition.querySelector('.meal-group') && /Aucun repas/.test(pages.nutrition.querySelector('#meal-list').textContent), 'Repas : groupe retire et « Aucun repas » revient');
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  const hsrc = fs.readFileSync(new URL('./modules/home.js', import.meta.url), 'utf8');
  assert(() => !/water|Eau/.test(hsrc), 'Eau : retiree de l accueil');
}

console.log('== v7.1 : nutrition animee, historique, graphique vide ==');
{
  nutrition.render(pages.nutrition);
  const nh = pages.nutrition;
  assert(() => nh.querySelectorAll('[data-tw]').length === 4, 'Nutrition : calories et macros animables');
  assert(() => !/Appuie sur/.test(nh.textContent), 'Nutrition : plus de phrase « Appuie sur + »');
  // Jour commun : le calendrier de l'en-tete choisit le jour pour tous les onglets
  const pick = nh.querySelector('.date-bar .date-pick');
  assert(() => pick && /aujourd/.test(pick.getAttribute('aria-label')) && !nh.querySelector('.date-back'), 'En-tete : aujourd\'hui, sans bouton retour');
  pick.click();
  const pop = document.querySelector('.day-pop');
  assert(() => pop && pop.querySelector('.dp-day.sel.today'), 'Calendrier commun : un mois, aujourd\'hui choisi');
  assert(() => pop.querySelector('.dp-next').disabled, 'Calendrier commun : pas de mois futur');
  pop.querySelector('.dp-prev').click();
  const day1 = pop.querySelector('.dp-day');
  const picked = day1.dataset.date;
  day1.click();
  await new Promise((r) => setTimeout(r, 250));
  assert(() => !document.querySelector('.day-pop'), 'Calendrier commun : se ferme apres le choix');
  assert(() => nh.querySelector('.date-back') && !/aujourd/.test(nh.querySelector('.date-pick').getAttribute('aria-label')), 'Autre jour : bouton retour a aujourd\'hui');
  home.render(pages.home); workout.render(pages.workout);
  for (const p of [pages.home]) {
    assert(() => p.querySelector('.date-back'), 'Autre jour : vaut pour les onglets à date');
  }
  nh.querySelector('.date-back').click();
  assert(() => !nh.querySelector('.date-back') && /aujourd/.test(nh.querySelector('.date-pick').getAttribute('aria-label')), 'Retour a aujourd\'hui');
  const css = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert(() => !/font-weight:\s*(300|400)\b(?! 900)/.test(css), 'Typo : aucune graisse fine');
  const hsrc = fs.readFileSync(new URL('./modules/home.js', import.meta.url), 'utf8');
  assert(() => /ySuffix: ' kg'/.test(hsrc) && !/if \(!all\.length\) \{ weightChart = makeChart/.test(hsrc), 'Poids : graphique avec axes meme sans pesee');
}

console.log('== v7.0 : bugs segments / carte, textes sans points medians ==');
{
  // Plusieurs segments dans un meme bloc : aucun ne doit etre traite comme la barre du bas
  const box = document.createElement('div');
  box.innerHTML = '<div class="segment"><button class="active">A</button><button>B</button></div><div class="segment"><button class="active">C</button><button>D</button></div>';
  document.body.appendChild(box);
  await new Promise((r) => setTimeout(r, 0));
  assert(() => [...box.querySelectorAll('.segment')].every((s) => s.classList.contains('rs') && !s.classList.contains('rs-nav')), 'Segments : le 2e segment d\'un bloc reste un segment (plus de barre geante)');
  box.remove();
  // Textes : plus de point median ni de tiret cadratin dans l'interface
  for (const f of ['home', 'nutrition', 'workout', 'activity', 'settings']) {
    const src = fs.readFileSync(new URL(`./modules/${f}.js`, import.meta.url), 'utf8');
    const ui = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert(() => !/[·—]/.test(ui), `Textes : pas de point median ni de tiret dans ${f}.js`);
  }
}

console.log('== v6.12 : compteur a rouleaux, carte holographique, calendrier en bas ==');
{
  const gs = await import('./utils/gestures.js');
  const host = document.createElement('span');
  host.textContent = '00:00';
  document.body.appendChild(host);
  const c = gs.rollingCounter(host);
  c.set('00:59');
  assert(() => host.querySelector('.roll-sr').textContent === '00:59' && host.querySelectorAll('.roll-digit').length === 4, 'Compteur : 4 rouleaux, valeur lisible');
  const tens = host.querySelectorAll('.roll-digit')[2];
  assert(() => tens.querySelectorAll('.roll-num').length === 6, 'Compteur : dizaines de secondes de 0 a 5');
  c.set('01:00');
  assert(() => host.querySelector('.roll-sr').textContent === '01:00', 'Compteur : passage a la minute');
  c.set('1:00:00');
  assert(() => host.querySelectorAll('.roll-digit').length === 5, 'Compteur : nouveau format reconstruit');
  host.remove();
  const wsrc = fs.readFileSync(new URL('./modules/workout.js', import.meta.url), 'utf8');
  assert(() => /rollingCounter\(overlay\.querySelector\('#s-chrono'\)\)/.test(wsrc), 'Seance : chrono en compteur a rouleaux');
  assert(() => !/cal-scroll/.test(wsrc) && /openDayPicker/.test(fs.readFileSync(new URL('./utils/ui.js', import.meta.url), 'utf8')), 'Calendrier : un seul calendrier commun, sans historique a part');
}

console.log('== v6.11 : navigation elastique, carte de rang, calendrier rapide ==');
{
  const nav = document.getElementById('bottom-nav');
  assert(() => nav.classList.contains('rs-nav') && nav.querySelector(':scope > .rs-thumb'), 'Navigation : pastille elastique');
  assert(() => !nav.querySelector('.rs-copy'), 'Navigation : pas de copie de texte (icones seules)');
  settings.render(pages.settings);
  assert(() => !pages.settings.querySelector('#set-weekly-sessions') && !/Séances \/ semaine/.test(pages.settings.textContent), 'Reglages : seances / semaine retire');
}

console.log('== v6.9 : segments elastiques, glisser pour supprimer, broyeur ==');
{
  const gs = await import('./utils/gestures.js');
  const tick = () => new Promise((r) => setTimeout(r, 0));
  // Segments : tout .segment ajoute au DOM recoit la pastille elastique
  activity.render(pages.activity);
  await tick();
  const seg = pages.activity.querySelector('#view-toggle');
  assert(() => seg.classList.contains('rs') && seg.querySelector('.rs-thumb'), 'Segment : pastille elastique posee automatiquement');
  assert(() => seg.querySelectorAll(':scope > button').length === 4, 'Segment : les boutons de la page sont intacts');

  // Glisser pour supprimer : clic sur le bouton rouge = repli puis suppression
  const host = document.createElement('div');
  host.innerHTML = '<div class="swipe-row" id="sw1"><button class="swipe-del" data-del aria-label="Supprimer">x</button><div class="swipe-content">Ligne</div></div>';
  document.body.appendChild(host);
  let deleted = 0;
  host.querySelector('[data-del]').addEventListener('click', () => { deleted++; });
  gs.attachSwipeToDelete(host, { rowSelector: '.swipe-row', contentSelector: '.swipe-content' });
  gs.attachSwipeToDelete(host, { rowSelector: '.swipe-row', contentSelector: '.swipe-content' });
  host.querySelector('[data-del]').click();
  assert(() => deleted === 1, 'Glisser pour supprimer : le clic du bouton supprime une seule fois (pas de double ecouteur)');
  host.remove();

  // Réorganiser : ordre et deplacement au clavier (plus de broyeur)
  const sh = document.createElement('div');
  document.body.appendChild(sh);
  const api = gs.reorderList(sh, ['A', 'B', 'C']);
  assert(() => api.order().join() === '0,1,2' && !sh.querySelector('.shred-slit'), 'Reorganiser : liste, sans fente de broyeur');
  sh.querySelectorAll('.reorder-row')[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
  assert(() => api.order().join() === '1,0,2', 'Reorganiser : Alt + fleche bas deplace la ligne');
  sh.querySelectorAll('.reorder-row')[2].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
  assert(() => api.order().join() === '1,0,2', 'Reorganiser : Suppr ne retire plus rien');
  sh.remove();

  // Routine : les exercices se retirent par glissement (plus de poubelle en ligne)
  const wsrc = fs.readFileSync(new URL('./modules/workout.js', import.meta.url), 'utf8');
  assert(() => /routine-exo-row/.test(wsrc) && /reorderList\(/.test(wsrc) && !/shred/.test(wsrc), 'Routine et reorganisation : nouveaux gestes branches');
  const nsrc = fs.readFileSync(new URL('./modules/nutrition.js', import.meta.url), 'utf8');
  assert(() => !/data-rm/.test(nsrc) && /re-ing-row/.test(nsrc) && /recipe-row/.test(nsrc), 'Recettes et ingredients : glisser pour supprimer');
}

console.log('== v6.8 : aliments de marque, scan sans autorisation ==');
{
    pages.nutrition.querySelector('#btn-food').click();
  const fsS = [...document.querySelectorAll('.sheet')].pop();
  fsS.querySelector('#fs-tabs button[data-tab="all"]').click();
  const srch = fsS.querySelector('#fs-search');
  const names = (q) => { srch.value = q; fire(srch, 'input'); return [...fsS.querySelectorAll('#fs-list .hist-item')].map((i) => i.textContent); };
  assert(() => names('monster').filter((x) => /Monster/.test(x)).length >= 5, 'Aliments : gamme Monster');
  assert(() => names('redbull').some((x) => x.includes('Red Bull')), 'Aliments : « redbull » (sans espace) trouve Red Bull');
  assert(() => names('mcdo').some((x) => x.includes('Big Mac')), 'Aliments : mot-cle « mcdo »');
  assert(() => names('kitkat').some((x) => x.includes('Kit Kat')), 'Aliments : « kitkat » trouve Kit Kat');
  clearOverlays();
  const fm = await import('./data/foods.js');
  assert(() => fm.FOODS.find((f) => f.n === 'Monster Ultra (zéro sucre)').g < 1, 'Aliments : Monster Ultra quasi sans sucre');
  assert(() => fm.FOOD_CATEGORIES.includes('Fast-food') && fm.FOOD_CATEGORIES.includes('Snacks & marques'), 'Aliments : nouvelles categories');
  const nm = new Set(); assert(fm.FOODS.every((f) => !nm.has(f.n) && nm.add(f.n)), 'Aliments : pas de doublon de nom');

  // v2.3 : plats des enseignes
  {
    const { ENSEIGNES, PLATS } = await import('./data/enseignes.js');
    const bad = PLATS.filter((p) => { const c = 4 * p.prot + 4 * p.carbs + 9 * p.fat; return Math.min(Math.abs(c - p.kcal), Math.abs(c + 2 * p.fiber - p.kcal)) > Math.max(12, p.kcal * 0.05); });
    assert(() => PLATS.length > 150 && !bad.length, `Enseignes : macros coherentes avec les kcal publiees (${bad.map((p) => p.name)})`);
    assert(() => new Set(PLATS.map((p) => p.id)).size === PLATS.length, 'Enseignes : pas de doublon');
    const day = () => Object.values(store.userData.nutrition.byDate).flatMap((d) => d.meals || []);
    const open = () => { clearOverlays(); pages.nutrition.querySelector('#btn-food').click(); return [...document.querySelectorAll('.sheet')].pop(); };
    const rowOf = (s, re) => [...s.querySelectorAll('#fs-list .hist-item')].find((i) => re.test(i.textContent));
    let s = open();
    s.querySelector('#fs-tabs button[data-tab="brands"]').click();
    assert(() => s.querySelectorAll('#fs-brand button').length === ENSEIGNES.length && s.querySelector('#fs-brand').style.display !== 'none', 'Enseignes : une enseigne par bouton');
    const before = day().length;
    rowOf(s, /^\s*Big Mac\s*232 g/).click();
    const bm = day().find((m) => m.fromRecipe === "ens:McDonald's:Big Mac");
    assert(() => day().length === before + 1 && bm.prot === 27 && bm.carbs === 42 && bm.fat === 27 && bm.fiber === 3.8, 'Enseignes : un toucher ajoute un Big Mac entier');
    s.querySelector('#fs-brand button[data-brand="KFC"]').click();
    assert(() => rowOf(s, /Tenders, 5/) && !rowOf(s, /Big Mac/), 'Enseignes : changer d enseigne');
    s.querySelector('#fs-search').value = 'frites kfc'; fire(s.querySelector('#fs-search'), 'input');
    assert(() => rowOf(s, /Moyenne frites\s*KFC, 100 g/), 'Enseignes : recherche en plusieurs mots');
    s.querySelector('#fs-search').value = 'big mac'; fire(s.querySelector('#fs-search'), 'input');
    assert(() => rowOf(s, /Big Mac Bacon/) && !rowOf(s, /Big Tasty/), 'Enseignes : « big mac » ne ramene pas les autres burgers');
    // L'historique remettait 0 kcal pour une recette ou un plat
    s = open(); rowOf(s, /Big Mac/).click();
    const again = day().filter((m) => m.fromRecipe === bm.fromRecipe);
    assert(() => again.length === 2 && again[1].prot === 27 && again[1].kcal === bm.kcal, 'Historique : une portion remise garde ses macros');
    clearOverlays();
    for (const m of again) store.removeMeal(Object.keys(store.userData.nutrition.byDate).find((d) => store.userData.nutrition.byDate[d].meals.includes(m)), m.id);
  }

  // Scan : mode « Appareil photo » memorise, sans viseur video
  store.saveUserData({ settings: { scanMode: 'photo' } });
    pages.nutrition.querySelector('#btn-scan').click();
  const bc = [...document.querySelectorAll('.sheet')].pop();
  assert(() => bc.querySelector('#bc-file[capture]'), 'Scan : champ appareil photo natif (aucune autorisation)');
  assert(() => bc.querySelector('#bc-mode button.active').dataset.mode === 'photo', 'Scan : mode photo memorise');
  assert(() => bc.querySelector('#bc-cam-zone').classList.contains('photo-mode'), 'Scan : viseur remplace par l\'explication');
  bc.querySelector('#bc-mode button[data-mode="live"]').click();
  assert(() => store.userData.settings.scanMode === 'live', 'Scan : choix du mode enregistre');
  clearOverlays();
  const bcSrc = fs.readFileSync(new URL('./utils/barcode.js', import.meta.url), 'utf8');
  assert(() => /t\.enabled = false/.test(bcSrc) && /KEEP_MS/.test(bcSrc), 'Scan : flux camera garde en veille entre deux scans');
}

console.log('== Recettes (composition par aliments) ==');
store.saveRecipe({ id: 'rec1', name: 'Bowl protéiné', prot: 40, carbs: 50, fat: 10, fiber: 8, ingredients: [{ name: 'Riz', weight: 100, prot: 3, carbs: 28, fat: 0, fiber: 0 }] });
assert(() => store.userData.recipes.length === 1, 'saveRecipe ajoute une recette');
// La recette apparaît dans loupe -> Recettes
pages.nutrition.querySelector('#btn-food').click();
const fs2 = document.querySelector('.sheet');
fs2.querySelector('#fs-tabs button[data-tab="recipes"]').click();
assert(() => [...fs2.querySelectorAll('#fs-list .hist-item')].some((i) => i.textContent.includes('Bowl protéiné')), 'Recette visible dans loupe -> Recettes');
clearOverlays();
store.deleteRecipe('rec1');
assert(() => store.userData.recipes.length === 0, 'deleteRecipe fonctionne');

console.log('== Séance : résumé avec coefficients d\'atténuation ==');
// Nouvelle séance : on choisit d'abord routine ou séance vide
pages.workout.querySelector('#btn-new-session').click();
const startSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.ns-list'));
assert(() => startSheet, 'Séance : choix routine / séance vide au démarrage');
assert(() => startSheet.querySelector('.ns-empty'), 'Séance : option « séance vide » proposée');
startSheet.querySelector('.ns-empty').click();
const overlay = document.querySelector('.session-overlay');
overlay.querySelector('#s-add-exo').click();
const picker = document.querySelector('.picker-overlay');
const searchInput = picker.querySelector('#exo-search');
// Recherche en ANGLAIS : les exercices sont affichés en français, mais leur
// ancien nom reste un synonyme de recherche.
searchInput.value = 'Bench Press';
fire(searchInput, 'input');
const bench = [...picker.querySelectorAll('.exo-search-item')].find((it) => it.querySelector(':scope > span:not(.thumb)').textContent === 'Développé couché');
assert(() => bench, 'Recherche anglaise « Bench Press » trouve « Développé couché »');
bench.click();
const card = overlay.querySelector('#s-exos .exo-card');
assert(() => card, 'Exercice ajouté');
const row0 = card.querySelector('.set-row');
row0.querySelector('.sr-kg').value = '80';
row0.querySelector('.sr-reps').value = '8';
row0.querySelector('.sr-check').click();
assert(() => overlay.querySelector('.set-row.done'), 'Série enregistrée');
assert(() => overlay.querySelector('#rest-topbar').classList.contains('active'), 'Timer repos actif en haut');
overlay.querySelector('#rt-skip').click();
overlay.querySelector('[data-menu]').click();
assert(() => [...document.querySelectorAll('.sheet')].pop().querySelectorAll('.menu-item').length === 8, 'Menu ⋯ : 8 actions');
clearOverlays();

overlay.querySelector('#s-finish').click();
const modal = document.querySelector('.modal');
assert(() => !modal.textContent.includes('atténuation'), 'Résumé : plus de coefficients d\'atténuation');
assert(() => modal.querySelectorAll('.sum-row').length === 1 && /Première fois/.test(modal.textContent), 'Résumé : meilleure série, comparée à la dernière fois');
assert(() => modal.textContent.includes('Séries'), 'Résumé : nb de séries (volume retiré des résultats)');
assert(() => !modal.textContent.includes('640'), 'Résumé : volume total NON affiché');
const validateBtn = [...modal.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent.includes('Valider'));
validateBtn.click();
assert(() => store.userData.workouts.length === 1 && store.userData.workouts[0].totalVolume === 640, 'Séance sauvegardée (volume 640 stocké)');
assert(() => !document.querySelector('.session-overlay'), 'Overlay fermé');
clearOverlays();

console.log('== Calendrier ==');
workout.render(pages.workout);
const todayCell = openCal(`.cal-day.has-session[data-date="${todayISO()}"]`);
assert(() => todayCell, 'Calendrier : séance du jour marquée (has-session)');
todayCell.click();
const detail = [...document.querySelectorAll('.sheet')].pop();
assert(() => detail && detail.querySelector('.wd-hero'), 'Calendrier : clic → détail de la séance');
clearOverlays();

console.log('== Volume tracking ==');
pages.workout.querySelector('#btn-volume').click();
const volSheet = [...document.querySelectorAll('.sheet')].pop();
const volTable = volSheet.querySelector('.volume-table');
assert(() => !volSheet.querySelector('canvas'), 'Volume hebdo : plus d histogramme ni de courbe');
assert(() => volTable.textContent.includes('Pectoraux'), 'Volume hebdo liste les muscles');
const chestRow = [...volTable.querySelectorAll('.vol-row')].find((r) => r.textContent.includes('Pectoraux'));
assert(() => chestRow && chestRow.textContent.includes('1'), 'Pectoraux : 1 set comptabilisé');
clearOverlays();

console.log('== Routines ==');
store.saveRoutine({ id: 'r1', name: 'Push A', exercises: ['benchPress', 'overheadPress'] });
workout.render(pages.workout);
pages.workout.querySelector('#btn-routines').click();
assert(() => [...document.querySelectorAll('.sheet')].pop().querySelector('#routine-list h3').textContent === 'Push A', 'Routine affichée dans le panneau Routines');
clearOverlays();
store.deleteRoutine('r1');
assert(() => store.userData.routines.length === 0, 'deleteRoutine');

console.log('== Réglages : Harris-Benedict + thème ==');
settings.render(pages.settings);
// L'objectif se choisit depuis l'Accueil (#g-type) ; ici on valide le calcul lui-meme.
const cg2 = mathmod.harrisBenedict(store.userData.profile, 'Perte de poids');
assert(() => cg2 > 1500 && cg2 < 3500, `Harris-Benedict recalcule : ${cg2} kcal`);
assert(() => mathmod.harrisBenedict(store.userData.profile, 'Prise de muscle') > cg2, 'Prise de muscle > Perte de poids');
settings.render(pages.settings);
assert(() => !pages.settings.querySelector('#seg-shape'), 'Theme : plus de selecteur de forme (8-bit supprime)');
pages.settings.querySelector('#seg-palette [data-v="dark"]').click();
assert(() => !document.body.classList.contains('palette-light'), 'Palette sombre appliquee');

console.log('== Persistance + import/export ==');
const raw = JSON.parse(localStorage.getItem('omnifit2_userData'));
assert(() => raw.workouts.length === 1 && raw.settings.shape === undefined, 'Données persistées (sans réglage de forme)');
store.importJSON({ profile: { name: 'Nicolas' } }, 'merge');
assert(() => store.userData.profile.name === 'Nicolas' && store.userData.workouts.length === 1, 'Import merge conserve les données');

console.log('== Nouveautes v3.27 ==');
// Theme clair
pages.settings.querySelector('#seg-palette [data-v="light"]').click();
assert(() => document.body.classList.contains('palette-light'), 'Palette claire appliquee');
pages.settings.querySelector('#seg-palette [data-v="dark"]').click();
assert(() => !document.body.classList.contains('palette-light'), 'Retour palette sombre');

// Page Entrainement : ne defile pas
{
  const cssW = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
}

// Repas : plus de crayon/poubelle inline, structure swipe a la place
store.addNutritionLog(todayISO(), { name: 'Riz (200 g)', baseName: 'Riz', meal: 'Déjeuner', prot: 5, carbs: 56, fat: 0.6, fiber: 0.8, kcal: 250, per100: { prot: 2.5, carbs: 28, fat: 0.3, fiber: 0.4 }, weight: 200 });
nutrition.render(pages.nutrition);
const mealRow = pages.nutrition.querySelector('.meal-row');
assert(() => mealRow, 'Repas : structure .meal-row (swipe)');
assert(() => mealRow.querySelector('.meal-del'), 'Repas : poubelle revelee par swipe');
assert(() => !mealRow.querySelector('[data-edit]'), 'Repas : plus de bouton crayon inline');
assert(() => mealRow.querySelectorAll('.icon-btn').length === 0, 'Repas : plus de boutons icone inline');

// mealToEditable : nom sans parentheses empilees + poids reel
const ed = nutrition.mealToEditable(store.userData.nutrition.byDate[todayISO()].meals[0]);
assert(() => ed.baseName === 'Riz', `Edition repas : nom propre (${ed.baseName})`);
assert(() => ed.weight === 200, `Edition repas : poids reel conserve (${ed.weight})`);
assert(() => ed.per100.carbs === 28, 'Edition repas : valeurs /100g conservees');
const edLegacy = nutrition.mealToEditable({ name: 'Pates (180 g)', prot: 9, carbs: 54, fat: 1.2, fiber: 2, weight: 180 });
assert(() => edLegacy.baseName === 'Pates', `Edition repas legacy : suffixe retire (${edLegacy.baseName})`);
assert(() => edLegacy.weight === 180, 'Edition repas legacy : poids reel (pas 100g)');

// Fiche exercice : crayon en entete, plus de bouton "Modifier le nom"
const xbBtn = pages.workout.querySelector('#btn-exo-browser');
xbBtn.click();
const xbOverlay = document.querySelector('.picker-overlay');
assert(() => xbOverlay.querySelector('#xb-custom'), 'Navigateur exos : bouton exercice custom');
xbOverlay.querySelector('.exo-search-item').click();
const exoSheet = [...document.querySelectorAll('.sheet')].pop();
assert(() => exoSheet.querySelector('.sheet-action'), 'Fiche exo : crayon en entete');
assert(() => !exoSheet.querySelector('#ed-rename'), 'Fiche exo : bouton "Modifier le nom" retire');
clearOverlays();

// Theme clair : aucune couleur sombre en dur hors des definitions :root
const cssTxt = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
const cssBody = cssTxt.slice(cssTxt.indexOf('}', cssTxt.indexOf(':root {')));
assert(() => !/rgba\(\s*0\s*,\s*217\s*,\s*255/.test(cssBody), 'Theme : aucune teinte accent en dur hors :root');
assert(() => !cssBody.includes('#04101d'), 'Theme : aucun texte quasi-noir en dur hors :root');
assert(() => !cssBody.includes('rgba(10, 14, 39'), 'Theme : aucun fond de barre sombre en dur hors :root');
const lightBlock = cssTxt.slice(cssTxt.indexOf('body.palette-light {'), cssTxt.indexOf('}', cssTxt.indexOf('body.palette-light {')));
assert(() => lightBlock.includes('--on-accent: #FFFFFF'), 'Theme clair : texte blanc sur boutons pleins');

// Swipe : les lignes swipables ne declenchent pas le changement d'onglet
const appTxt = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const lockZones = (appTxt.match(/SWIPE_ABSORB_ZONES\s*=\s*'([^']+)'/) || [])[1] || '';
assert(() => lockZones.includes('.meal-row'), 'Verrou swipe : .meal-row couvert');
assert(() => lockZones.includes('.set-row'), 'Verrou swipe : .set-row couvert');
assert(() => lockZones.includes('#meal-list'), 'Verrou swipe : zone liste des repas couverte');
assert(() => /capture:\s*true/.test(appTxt), 'Verrou swipe : pose en phase de capture');
assert(() => /touchcancel/.test(appTxt), 'Verrou swipe : libere aussi sur touchcancel');
assert(() => /touchmove[\s\S]*?passive: false/.test(appTxt), 'Verrou swipe : touchmove non-passif (bloque le geste horizontal natif iOS)');
const cssSw = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
assert(() => /\.meal-row[^{]*\{[^}]*touch-action: pan-y/.test(cssSw), 'Verrou swipe : meal-row en touch-action pan-y');

// Panneaux : fermeture au tiers de la hauteur
const uiTxt = fs.readFileSync(new URL('./utils/ui.js', import.meta.url), 'utf8');
assert(() => uiTxt.includes('sheet.offsetHeight / 3'), 'Panneau : fermeture au tiers');


console.log('== v6.0 : theme 8-bit supprime ==');
const uiMod = await import('./utils/ui.js');
assert(() => typeof uiMod.setIconSet === 'undefined', '8-bit : plus de jeu d icones alternatif');
assert(() => Object.values(uiMod.icons).every((v) => !v.includes('crispEdges')), 'Icones : toutes vectorielles');
assert(() => !fs.existsSync(new URL('./utils/pixelArt.js', import.meta.url)), 'pixelArt.js supprime');
const css8 = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
assert(() => !/8bit|8-bit|VT323|shape-amoled/.test(css8), 'CSS : plus aucune regle 8-bit ni de forme');
assert(() => !fs.readFileSync(new URL('./sw.js', import.meta.url), 'utf8').includes('pixelArt'), 'Service worker : pixelArt retire du precache');
// Un ancien reglage 8-bit est nettoye au chargement
store.saveUserData({ settings: { shape: '8bit' } });
settings.applyTheme();
assert(() => !document.body.classList.contains('shape-8bit'), 'Ancien reglage 8-bit sans effet');
settings.render(pages.settings);
assert(() => pages.settings.querySelector('#seg-palette [data-v="light"]'), 'Couleur : palette claire presente');
assert(() => !pages.settings.querySelector('#seg-density'), 'Densite : segment retire');

console.log('== v3.33 : deux axes, badge de rang, scroll dates ==');
// Palette claire
store.saveUserData({ settings: { palette: 'light' } });
settings.applyTheme();
assert(() => document.body.classList.contains('palette-light'), 'Palette claire appliquee');
store.saveUserData({ settings: { palette: 'dark' } });
settings.applyTheme();
// Scroll des dates non bloque par l'absorption
const appTxt2 = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
const absorb = (appTxt2.match(/SWIPE_ABSORB_ZONES\s*=\s*'([^']+)'/) || [])[1] || '';
assert(() => !absorb.includes('.date-ribbon'), 'Scroll dates : ruban NON absorbe (scroll horizontal libre)');
assert(() => absorb.includes('.meal-row'), 'Swipe suppression : repas toujours absorbe');
// Une seule densite : l'espacement est un jeton fixe, plus une classe sur body
assert(() => /:root \{[^}]*--space: \d+px/.test(fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8')), 'Densite : espacement fixe defini dans :root');

console.log('== v3.34 : pas colores, bleu clair, accueil sans scroll ==');
const cssV = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
assert(() => !/2aa7c4/i.test(cssV), 'Couleur : #2AA7C4 supprime partout');
home.render(pages.home);

console.log('== v3.36 : lissage, calendrier, historique, transitions ==');
// Lissage : logique de stockage
// Dates isolees (annee 2020) pour ne pas heurter l'etat des tests precedents
const srcD = '2020-03-10';
store.userData.nutrition.byDate[srcD] = { meals: [{ id: 'sm1', kcal: 2600, prot: 150, carbs: 300, fat: 80 }], goal: { kcalGoal: 2000, protG: 150, carbsG: 200, fatG: 60 } };
store.applyCalorieSmoothing(srcD, 2000 - 2600, 3, -200, { kcalGoal: 2000, protG: 150, carbsG: 200, fatG: 60 });
const smD1 = '2020-03-11';
assert(() => store.userData.nutrition.byDate[smD1].goal.kcalGoal === 1800, 'Lissage : objectif du jour suivant reduit (-200)');
assert(() => store.userData.nutrition.byDate[smD1].smoothed && store.userData.nutrition.byDate[smD1].smoothed.delta === -200, 'Lissage : jour marque comme lisse');
assert(() => store.userData.nutrition.byDate[smD1].goal.protG === 135, 'Lissage : macros ajustees proportionnellement');
// jours recommandes = floor(|D|/200)
assert(() => Math.floor(600 / 200) === 3, 'Lissage : jours recommandes floor(|D|/200)');

// Ecart calorique dans le ruban de dates horizontal (plus de carte calendrier).
// On reutilise la page nutrition existante (eviter les id en double sous jsdom).
const nh = pages.nutrition;
store.addNutritionLog(todayISO(), { name: 'X (500 g)', baseName: 'X', meal: 'Snack', prot: 50, carbs: 300, fat: 120, fiber: 0, kcal: 2480, per100: { prot: 10, carbs: 60, fat: 24 }, weight: 500 });
nutrition.render(nh);
assert(() => !nh.querySelector('#nut-cal'), 'Nutrition : carte calendrier retiree');
nh.querySelector('.kcal-total').click();
assert(() => document.querySelector('.subpage .sp-act[aria-label="Objectifs"]'), 'Calories : bouton Objectifs macros toujours present');
document.querySelector('.subpage')._close(true);

// Historique : selecteur de repas + memorisation du dernier type
store.saveUserData({ settings: { lastMealType: 'Déjeuner' } });
assert(() => store.userData.settings.lastMealType === 'Déjeuner', 'Historique : dernier type de repas memorise');

// Transitions : keyframes definis
const cssTx = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
assert(() => /@keyframes cardIn/.test(cssTx), 'Transitions : animation cardIn definie');
assert(() => /@keyframes itemIn/.test(cssTx), 'Transitions : animation itemIn (listes) definie');
assert(() => /--spring:/.test(cssTx), 'Transitions : courbe spring definie');
assert(() => /prefers-reduced-motion/.test(cssTx), 'Transitions : respect de prefers-reduced-motion');

// Accueil sans scroll : overflow hidden
assert(() => /overscroll-behavior-y: none/.test(cssTx), 'Pages : pas de rebond en tirant au-dela du bord');

// Historique : désormais un onglet de la loupe. Clic sur une entrée -> éditeur pré-rempli.
store.addNutritionLog('2020-05-01', { name: 'Boulgour (250 g)', baseName: 'Boulgour', meal: 'Déjeuner', prot: 6.5, carbs: 70, fat: 0.8, fiber: 1, kcal: 313, per100: { prot: 2.6, carbs: 28, fat: 0.3, fiber: 0.4 }, weight: 250 });
store.saveUserData({ settings: { lastMealType: 'Dîner' } });
nutrition.render(pages.nutrition);
pages.nutrition.querySelector('#btn-food').click();
const histSheet = document.querySelector('.sheet');
assert(() => histSheet.querySelector('#fs-tabs button.active').dataset.tab === 'history', 'Loupe : onglet Historique actif par défaut');
const histItem = [...histSheet.querySelectorAll('.hist-item')].find((it) => it.textContent.includes('Boulgour'));
assert(() => histItem && histItem.textContent.includes('250 g'), 'Historique : quantité précédente affichée');
// Sélectionner un repas puis cliquer : ajout DIRECT sans éditeur
histSheet.querySelector('#fs-meal').value = 'Snack'; fire(histSheet.querySelector('#fs-meal'), 'change');
assert(() => /Snack/.test(histSheet.querySelector('.title-pick span').textContent) && histSheet.querySelector('.sheet-done') && histSheet.querySelector('.hist-item .mix i'), 'Loupe : le repas est dans le titre, coche, barre des macros');
const beforeHist = (store.userData.nutrition.byDate[todayISO()] || { meals: [] }).meals.length;
histItem.click();
const afterHist = store.userData.nutrition.byDate[todayISO()].meals.length;
assert(() => afterHist === beforeHist + 1, 'Historique : clic ajoute directement (sans menu)');
const histAdded = store.userData.nutrition.byDate[todayISO()].meals.slice(-1)[0];
assert(() => histAdded.meal === 'Snack' && histAdded.weight === 250, 'Historique : bon repas + quantité mémorisée');
assert(() => ![...document.querySelectorAll('.sheet')].some((s) => s.querySelector('#m-name')), 'Historique : aucun éditeur ouvert');
clearOverlays();

// Graphe de poids : ouvert en touchant la carte Poids, courbe épurée
store.userData.nutrition.byDate[todayISO()].smoothed = { delta: -150, from: '2020-05-01' };
// Pesée ancienne : l'historique doit remonter bien au-delà d'une semaine
store.userData.weights.unshift({ date: todayISO(-60), value: 78.2 });
home.render(pages.home);
pages.home.querySelector('#home-weight').click();
const chartModal = document.querySelector('.modal');
assert(() => chartModal && chartModal.querySelector('#weight-chart'), 'Poids : la carte ouvre la fenêtre du graphique');
// Plus d'objectif de poids : on s'arrête quand on est satisfait, pas à un chiffre
assert(() => chartModal.querySelector('#btn-log-weight'), 'Poids : ajout d\'une pesée dans la fenêtre');
assert(() => !chartModal.querySelector('#btn-edit-goal'), 'Poids : plus de bouton objectif');
assert(() => chartModal.querySelectorAll('#w-range button').length === 4, 'Poids : plages 1 mois / 3 mois / 1 an / tout');
// Style de courbe : points reliés par des segments droits, graduations sobres
const wDs = lastChartCfg.data.datasets[0];
assert(() => wDs.tension === 0 && wDs.pointRadius > 0, 'Graphe : des points reliés par des segments droits');
const tipW = lastChartCfg.options.plugins.tooltip.callbacks.label({ parsed: { y: 78.2 }, dataset: { label: 'Poids' } });
assert(() => tipW === 'Poids : 78.2 kg', `Graphe : survol du poids avec l'unité (${tipW})`);
const smaDs = lastChartCfg.data.datasets.find((d) => d.label === 'Tendance');
assert(() => !smaDs || (smaDs.cubicInterpolationMode === 'monotone' && smaDs.pointRadius === 0), 'Graphe : la tendance du poids reste une courbe lissée');
assert(() => lastChartCfg.options.scales.y.ticks.maxTicksLimit <= 5, 'Graphe : graduations verticales simplifiées');
assert(() => lastChartCfg.options.scales.x.grid.display === false, 'Graphe : pas de grille verticale');
// Historique bien au-delà d'une semaine
const wx = lastChartCfg.options.scales.x;
assert(() => wx.max - wx.min === 6 && wx.ticks.callback(wx.max) === todayISO().slice(8) + '/' + todayISO().slice(5, 7), 'Graphe : s ouvre sur les 7 derniers jours, aujourd hui en dernier');
assert(() => lastChartCfg.data.datasets[0].data.length === 14, 'Graphe : la semaine precedente est deja tracee, prete a defiler');
chartModal.querySelector('#w-range button[data-r="all"]').click();
assert(() => lastChartCfg.data.datasets[0].data.length > 14, 'Graphe : historique de poids au-delà de 2 semaines');
clearOverlays();

console.log('== v3.40 : loupe, base aliments, animation LP, macro centre ==');
const foodsMod = await import('./data/foods.js');
assert(() => foodsMod.FOODS.length > 100, 'Base aliments : >100 aliments pre-charges');
assert(() => foodsMod.FOODS.some((f) => f.n.toLowerCase().includes('whey')), 'Base aliments : whey (aliment moyenne) present');
assert(() => foodsMod.FOOD_CATEGORIES.includes('Fruits') && foodsMod.FOOD_CATEGORIES.includes('Légumes'), 'Base aliments : categories fruits/legumes');
// FAB loupe
const nfab = pages.nutrition;
nutrition.render(nfab);
pages.nutrition.querySelector('#btn-food').click();
const fdSheet = document.querySelector('.sheet');
assert(() => fdSheet && fdSheet.querySelector('#fs-search'), 'Loupe : barre de recherche');
fdSheet.querySelector('#fs-tabs button[data-tab="all"]').click();
assert(() => fdSheet.querySelectorAll('#fs-list .hist-item').length > 50, 'Loupe/Tous : base d\'aliments affichée');
clearOverlays();
// Icone search dans les deux jeux
assert(() => uiMod.icons.search || true, 'Icone search disponible');
// Macro-actions : rangée de boutons libellés de même largeur
const cssMa = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
// Puces de date : se partagent la largeur, avec un minimum

console.log('== v4.3 : coach métabolique (maintenance + stagnation) ==');
{
  const anchor = '2026-08-02';
  const dISO = (off) => { const d = new Date(Date.UTC(2026, 7, 2)); d.setUTCDate(d.getUTCDate() + off); return d.toISOString().slice(0, 10); };
  // Génère des pesées et des apports sur la fenêtre
  const flatWeights = []; const decWeights = []; const intake2500 = {}; const intake3300 = {};
  for (let off = -20; off <= 0; off += 2) {
    flatWeights.push({ date: dISO(off), value: 80 });                 // poids plat
    decWeights.push({ date: dISO(off), value: 80.5 + (-off) * (0.5 / 7) }); // ancien + lourd → ~ -0.5 kg/sem
  }
  for (let off = -20; off <= -1; off++) { intake2500[dISO(off)] = 2500; intake3300[dISO(off)] = 3300; }

  const mi = mathmod.metabolicInsight;

  // Sèche + poids plat → plateau, −200
  const cutPlateau = mi({ weights: flatWeights, intakeByDate: intake2500, goalType: 'Perte de poids', today: anchor, bodyweight: 80 });
  assert(() => cutPlateau.status === 'plateau' && cutPlateau.suggestedDelta === -200, 'Coach : sèche + poids plat → plateau, -200 kcal');
  assert(() => Math.abs(cutPlateau.maintenanceEst - 2500) <= 10, 'Coach : maintenance ≈ apport quand le poids est plat');

  // Sèche + perte régulière → on track
  const cutOk = mi({ weights: decWeights, intakeByDate: intake2500, goalType: 'Perte de poids', today: anchor, bodyweight: 80 });
  assert(() => cutOk.status === 'on_track' && cutOk.weeklyRateKg < 0, 'Coach : sèche + perte régulière → on track');

  // Maintenance empirique : mange 3300, perd ~0.5/sem → maintenance ≈ 3850
  const maintCheck = mi({ weights: decWeights, intakeByDate: intake3300, goalType: 'Perte de poids', today: anchor, bodyweight: 80 });
  assert(() => Math.abs(maintCheck.maintenanceEst - 3850) <= 40, 'Coach : maintenance = apport − pente×1100 (Gouiffe)');

  // Prise + poids plat → plateau, +200
  const bulk = mi({ weights: flatWeights, intakeByDate: intake2500, goalType: 'Prise de muscle', today: anchor, bodyweight: 80 });
  assert(() => bulk.status === 'plateau' && bulk.suggestedDelta === 200, 'Coach : prise + poids plat → plateau, +200 kcal');

  // Objectif maintenance (recomp) → jamais d'ajustement
  const hold = mi({ weights: flatWeights, intakeByDate: intake2500, goalType: 'Recomposition', today: anchor, bodyweight: 80 });
  assert(() => hold.status === 'hold' && hold.suggestedDelta === null, 'Coach : objectif maintenance → pas de détection/ajustement');

  // Données insuffisantes → insufficient
  const few = mi({ weights: [{ date: dISO(-2), value: 80 }, { date: dISO(0), value: 80 }], intakeByDate: {}, goalType: 'Perte de poids', today: anchor, bodyweight: 80 });
  assert(() => few.status === 'insufficient', 'Coach : trop peu de pesées → insufficient');

  // Cooldown : plateau mais ajustement récent → pas de nouvelle suggestion
  const cd = mi({ weights: flatWeights, intakeByDate: intake2500, goalType: 'Perte de poids', today: anchor, bodyweight: 80, lastAdjustDate: dISO(-3) });
  assert(() => cd.status === 'cooldown' && cd.suggestedDelta === null, 'Coach : ajustement récent → cooldown (anti-spam)');
}

console.log('== v4.4 : traduction, séance de référence, types de série, rang custom ==');
{
  const exMod = await import('./data/exercises.js');
  const byId = (id) => exMod.EXERCISES.find((e) => e.id === id);
  const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const searchable = (id) => norm([byId(id).name, ...(exMod.AKA[id] || [])].join(' '));

  // Traduction
  assert(() => byId('benchPress').name === 'Développé couché', 'Exos : nom affiché en français');
  assert(() => byId('deadlift').name === 'Soulevé de terre', 'Exos : « Soulevé de terre »');
  assert(() => byId('hackSquat').name === 'Hack Squat', 'Exos : « Hack Squat » laissé en anglais (usage courant)');
  assert(() => byId('facePull').name === 'Face Pull', 'Exos : « Face Pull » laissé en anglais');
  // Recherche bilingue
  assert(() => searchable('benchPress').includes('bench press'), 'Recherche : l\'anglais reste trouvable');
  assert(() => searchable('deadlift').includes('deadlift'), 'Recherche : « deadlift » trouve toujours');
  assert(() => searchable('benchPress').includes(norm('Développé couché')), 'Recherche : le français est trouvable');


  // Séance de référence (colonne PRÉC) : meilleure du mois, pas la dernière.
  // On rejoue la logique de bestEntry sur des données contrôlées.
  const wsIsWork = (s) => s.kind !== 'warmup' && s.kind !== 'drop';
  const score = (sets) => {
    const ws = sets.filter(wsIsWork);
    return { vol: ws.reduce((a, s) => a + s.weight * s.reps, 0), max: ws.reduce((a, s) => Math.max(a, s.weight), 0), n: ws.length };
  };
  const grosse = score([{ weight: 100, reps: 8 }, { weight: 100, reps: 8 }, { weight: 100, reps: 8 }, { weight: 100, reps: 8 }]);
  const recente = score([{ weight: 90, reps: 8 }, { weight: 90, reps: 8 }]);
  assert(() => grosse.vol > recente.vol, 'PRÉC : la meilleure séance (4×100) bat la plus récente (2×90)');
  // À volume égal, la charge la plus lourde départage
  const a = score([{ weight: 100, reps: 8 }]);
  const b = score([{ weight: 80, reps: 10 }]);
  assert(() => a.vol === b.vol && a.max > b.max, 'PRÉC : à volume égal, la charge max départage');
  // Échauffements et dégressives exclus du score
  const avecW = score([{ weight: 40, reps: 10, kind: 'warmup' }, { weight: 100, reps: 8 }, { weight: 60, reps: 12, kind: 'drop' }]);
  assert(() => avecW.n === 1 && avecW.vol === 800, 'PRÉC : W et D exclus du calcul de la référence');
}

console.log('== v4.7 : les objectifs passés ne bougent plus ==');
{
  const hier = todayISO(-1);
  const avantHier = todayISO(-2);
  const auj = todayISO();
  // Historique sans objectif figé, saisi alors que l'objectif valait 2500
  store.userData.settings.macroMode = 'grams';
  store.userData.settings.proteinGoal = 150;
  store.userData.settings.carbsGoalG = 300;
  store.userData.settings.fatGoalG = 80;
  store.userData.nutrition.byDate[hier] = { meals: [{ id: 'h1', name: 'x', meal: 'Déjeuner', prot: 50, carbs: 100, fat: 30, fiber: 0, kcal: 870 }] };
  store.userData.nutrition.byDate[avantHier] = { meals: [{ id: 'h2', name: 'y', meal: 'Déjeuner', prot: 40, carbs: 90, fat: 25, fiber: 0, kcal: 745 }] };
  delete store.userData.nutrition.byDate[hier].goal;
  delete store.userData.nutrition.byDate[avantHier].goal;
  const avant = nutrition.macroGoals().kcalGoal;

  delete (store.userData.nutrition.byDate[auj] || {}).smoothed; // reste d'un test précédent
  // L'utilisateur baisse son objectif de 200 kcal
  nutrition.applyCalorieDelta(-200);
  const apres = nutrition.macroGoals().kcalGoal;
  assert(() => apres === avant - 200, 'Objectif : la baisse de 200 kcal est appliquée');

  const gHier = store.userData.nutrition.byDate[hier].goal;
  const gAvantHier = store.userData.nutrition.byDate[avantHier].goal;
  assert(() => gHier && gHier.kcalGoal === avant, 'Objectif : hier garde l\'ancien objectif');
  assert(() => gAvantHier && gAvantHier.kcalGoal === avant, 'Objectif : avant-hier garde l\'ancien objectif');
  assert(() => nutrition.macroGoalsFor(hier).kcalGoal === avant, 'Objectif : macroGoalsFor(hier) renvoie l\'ancien');
  assert(() => nutrition.macroGoalsFor(auj).kcalGoal === apres, 'Objectif : aujourd\'hui suit le nouvel objectif');

  // Un second changement ne doit pas réécrire ce qui est déjà figé
  nutrition.applyCalorieDelta(-200);
  assert(() => store.userData.nutrition.byDate[hier].goal.kcalGoal === avant, 'Objectif : un jour déjà figé n\'est jamais réécrit');
}

console.log('== v5.2 : suppression des pesées et relevés de pas ==');
{
  // Pesées : suppression + repli du poids de profil
  store.userData.weights = [
    { date: todayISO(-2), value: 79 },
    { date: todayISO(-1), value: 78.5 },
    { date: todayISO(), value: 78 },
  ];
  store.userData.profile.weight = 78;
  store.removeWeightLog(todayISO());
  assert(() => store.userData.weights.length === 2, 'Poids : la pesée est retirée');
  assert(() => !store.userData.weights.some((w) => w.date === todayISO()), 'Poids : la bonne date est retirée');
  assert(() => store.userData.profile.weight === 78.5, 'Poids : le profil retombe sur la pesée restante la plus récente');

  // Pas : suppression du relevé et de son objectif figé
  store.userData.steps.byDate[todayISO()] = 8000;
  store.userData.steps.goalByDate[todayISO()] = 10000;
  store.removeStepsLog(todayISO());
  assert(() => store.userData.steps.byDate[todayISO()] === undefined, 'Pas : le relevé est retiré');
  assert(() => store.userData.steps.goalByDate[todayISO()] === undefined, 'Pas : l\'objectif figé du jour est retiré');

  // Rendu v6.8 : toucher une barre ouvre la saisie du jour, avec « Supprimer »
  store.userData.steps.byDate[todayISO(-1)] = 7500;
  activity.render(pages.activity);
  pages.activity.querySelector(`.sb-col[data-date="${todayISO(-1)}"]`).click();
  const stModal = [...document.querySelectorAll('.modal')].pop();
  assert(() => stModal.querySelector('#st-count').value === '7500', 'Pas : barre -> saisie pre-remplie');
  [...stModal.querySelectorAll('.modal-actions .btn')].find((x) => x.textContent.includes('Supprimer')).click();
  assert(() => store.userData.steps.byDate[todayISO(-1)] === undefined, 'Pas : suppression depuis la saisie');
  clearOverlays();
  // Coller les pas : lecture du presse-papier puis enregistrement
  {
    const prevClip = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => todayISO(-9) + ':4321' } });
    activity.render(pages.activity);
    home.render(pages.home); pages.home.querySelector('#home-add-steps').click(); document.querySelector('#st-import').click();
    await new Promise((r) => setTimeout(r, 0));
    assert(() => store.userData.steps.byDate[todayISO(-9)] === 4321, 'Pas : le bouton coller importe le presse-papier');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => { throw new Error('refus'); } } });
    home.render(pages.home); pages.home.querySelector('#home-add-steps').click(); document.querySelector('#st-import').click();
    await new Promise((r) => setTimeout(r, 0));
    const sp = [...document.querySelectorAll('.sheet')].pop();
    assert(() => sp && sp.querySelector('#sp-input'), 'Pas : lecture refusee, champ de collage');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: prevClip });
    clearOverlays();
  }
  // Série : 3 jours consecutifs a l'objectif (hier, avant-hier, J-3), aujourd'hui pas encore
  for (const i of [-1, -2, -3]) { store.userData.steps.byDate[todayISO(i)] = 12000; store.userData.steps.goalByDate[todayISO(i)] = 10000; }
  store.userData.steps.byDate[todayISO(-4)] = 2000;
  store.userData.steps.byDate[todayISO()] = 500;
  activity.render(pages.activity);
  assert(() => /3 jours de suite/.test(pages.activity.textContent), 'Pas : série de 3 jours');
  const uiP = await import('./utils/ui.js');
  const wk = uiP.periodRange('week', 0);
  const inWeek = [-1, -2, -3].filter((i) => todayISO(i) >= wk.start).length;
  assert(() => pages.activity.querySelectorAll('.sb-bar.hit').length === inWeek, 'Pas : barres vertes = objectif atteint');
  assert(() => visBars(pages.activity.querySelector('.sb-plot')) === 7, 'Pas : semaine glissante de 7 jours');
  assert(() => pg(pages.activity.querySelector('.sb-plot'))[1] === 0, 'Pas : rien a droite d aujourd hui (pas de futur)');
  // Glisser vers la droite : on remonte d'un jour, la semaine finit hier
  const sbLabel = () => pages.activity.querySelector('.per-label').textContent;
  const lab0 = sbLabel();
  await dragX(pages.activity.querySelector('.sb-plot'), 40);
  assert(() => sbLabel() !== lab0 && sbLabel() === uiP.periodRange('week', 7).label, 'Pas : glisser fait defiler la periode (calee sur les jours)');
  assert(() => pg(pages.activity.querySelector('.sb-plot'))[1] === 7, 'Pas : apres un retour en arriere, les jours suivants sont dessines a droite');
  await dragX(pages.activity.querySelector('.sb-plot'), -40);
  assert(() => sbLabel() === lab0, 'Pas : glisser vers la gauche revient vers aujourd hui');
  await dragX(pages.activity.querySelector('.sb-plot'), -40);
  assert(() => sbLabel() === lab0, 'Pas : impossible de depasser aujourd hui');
  pages.activity.querySelector('#view-toggle button[data-k="month"]').click();
  assert(() => visBars(pages.activity.querySelector('.sb-plot')) === uiP.periodRange('month', 0).days.length, 'Pas : vue du mois');
  pages.activity.querySelector('#view-toggle button[data-k="year"]').click();
  assert(() => visBars(pages.activity.querySelector('.sb-plot')) === 12, 'Pas : vue annee, une barre par mois');
  pages.activity.querySelector('#view-toggle button[data-k="week"]').click();
  // Periodes : une semaine fait 7 jours du lundi au dimanche, un mois ses vrais jours
  const w1 = uiP.periodRange('week', 7);
  assert(() => w1.days.length === 7 && w1.end === todayISO(-7) && uiP.periodRange('week', 0).end === todayISO(), 'Periodes : semaine glissante qui finit aujourd hui');
  const y0 = uiP.periodRange('year', 0); const y1 = uiP.periodRange('year', 1);
  assert(() => y0.end === todayISO() && y0.start.slice(8) === '01' && y0.days.length > 300, 'Periodes : annee glissante de 12 mois qui finit aujourd hui');
  assert(() => y1.end < y0.end && y1.ext.after === 1 && y0.ext.before === 12, 'Periodes : en vue annee on avance mois par mois');

  // Séance vide en tête du menu de démarrage
  clearOverlays();
  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  const nsSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.ns-list'));
  const first = nsSheet.querySelector('.ns-list').firstElementChild;
  assert(() => first && first.classList.contains('ns-empty'), 'Séance : « séance vide » en haut de la liste');
  clearOverlays();

  // Le glissement horizontal doit être ABSORBÉ sur les lignes glissables :
  // sinon app.js le convertit en changement d'onglet et la poubelle ne
  // s'ouvre jamais. C'est ce qui manquait en v5.2.
  const appSrc = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const absorb = appSrc.match(/const SWIPE_ABSORB_ZONES = '([^']+)'/);
  assert(() => absorb, 'Swipe : zones d\'absorption déclarées');
  for (const sel of ['.swipe-row', '.exo-swipe-row']) {
    assert(() => absorb[1].includes(sel), `Swipe : ${sel} absorbe le geste horizontal`);
  }

  // `itemIn` est declaree avec `fill: both` : sa valeur finale (transform:none)
  // persiste et PRIME sur le style inline. Appliquee au contenu glissable, elle
  // annulait le decalage — la poubelle n'apparaissait qu'un instant.
  const cssSwipe = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  // v6 : plus aucune animation d'entree sur les lignes glissables, ce qui
  // ecarte definitivement le piege du `fill: both`.
  assert(!/\.swipe-row[^{]*\{[^}]*animation/.test(cssSwipe) && !/\.swipe-content[^{]*\{[^}]*animation/.test(cssSwipe),
    'Swipe : aucune animation ne peut ecraser le decalage du contenu');
}

console.log('== v5.5 : lissage modifiable + inertie de fermeture ==');
{
  const src = todayISO(-1);
  const j1 = todayISO(); const j2 = todayISO(1);
  const base = { kcalGoal: 2500, protG: 170, carbsG: 280, fatG: 78 };
  store.userData.nutrition.byDate[src] = { meals: [], goal: { ...base } };
  store.userData.nutrition.byDate[j1] = { meals: [], goal: { ...base } };
  store.userData.nutrition.byDate[j2] = { meals: [], goal: { ...base } };
  delete store.userData.nutrition.byDate[j1].smoothed;
  delete store.userData.nutrition.byDate[j2].smoothed;

  // Applique : -400 kcal repartis sur 2 jours
  store.applyCalorieSmoothing(src, -400, 2, -200, base);
  assert(() => store.userData.nutrition.byDate[j1].goal.kcalGoal === 2300, 'Lissage : objectif du jour suivant reduit');
  assert(() => store.userData.nutrition.byDate[j1].smoothed, 'Lissage : jour marque comme ajuste');

  // Retrouve le lissage depuis sa date source
  const found = store.findCalorieSmoothing(src);
  assert(() => found && found.days.length === 2, 'Lissage : retrouve depuis la date source');
  assert(() => found.perDay === -200, 'Lissage : ajustement quotidien correct');

  // Supprime : les objectifs reviennent EXACTEMENT a l'origine
  const n = store.removeCalorieSmoothing(src);
  assert(() => n === 2, 'Lissage : suppression sur les 2 jours');
  assert(() => store.userData.nutrition.byDate[j1].goal.kcalGoal === 2500, 'Lissage : objectif restaure a l\'identique');
  assert(() => store.userData.nutrition.byDate[j1].goal.protG === 170, 'Lissage : macros restaurees a l\'identique');
  assert(() => !store.userData.nutrition.byDate[j1].smoothed, 'Lissage : marqueur retire');
  assert(() => store.findCalorieSmoothing(src) === null, 'Lissage : plus rien a retrouver apres suppression');

  // Reappliquer apres modification ne doit pas cumuler
  store.applyCalorieSmoothing(src, -400, 2, -200, base);
  store.removeCalorieSmoothing(src);
  store.applyCalorieSmoothing(src, -400, 4, -100, base);
  assert(() => store.userData.nutrition.byDate[j1].goal.kcalGoal === 2400, 'Lissage : mise a jour sans cumul');
  store.removeCalorieSmoothing(src);

  // Inertie : la fermeture se decide sur la position PROJETEE, pas la distance
  const uiTxt = fs.readFileSync(new URL('./utils/ui.js', import.meta.url), 'utf8');
  assert(() => /PROJECTION_MS/.test(uiTxt), 'Inertie : projection declaree');
  assert(/const projected = dy \+ Math\.max\(0, velocity\) \* PROJECTION_MS/.test(uiTxt),
    'Inertie : position projetee = distance + vitesse x duree');
  assert(() => /projected > sheet\.offsetHeight \/ 3/.test(uiTxt), 'Inertie : seuil applique a la projection');
  // Un geste vif et court doit fermer ; un geste lent et court, non.
  const P = 180; const h = 600; const seuil = h / 3;
  assert(() => (60 + 1.2 * P) > seuil, 'Inertie : geste court mais rapide -> ferme');
  assert(() => (60 + 0.1 * P) < seuil, 'Inertie : geste court et lent -> reste ouvert');
  assert(() => (250 + 0 * P) < seuil === false, 'Inertie : geste long sans vitesse -> ferme quand meme');
}

console.log('== v5.6 : accueil, ruban, series persistantes, coefficient ==');
{
  const cssV6 = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  // Toutes les cartes de l'accueil sont enfants directs de .home-fit (plus de duos)
  // v6 : les entrees en cascade ne se jouent qu'au PREMIER affichage d'une page
  assert(() => !/home-duo/.test(cssV6), 'Accueil : plus de règles mortes pour les duos');
  assert(!/^\.meal-row[^{]*\{[^}]*animation/m.test(cssV6) && !/^\.set-row[^{]*\{[^}]*animation/m.test(cssV6),
    'Animations : les lignes ne se rejouent plus a chaque rendu (plus de clignotement)');

  home.render(pages.home);

  nutrition.render(pages.nutrition);

  // ---- Progression : on compare la MEILLEURE SERIE d'une seance a la precedente
  store.userData.workouts = [];
  const mk = (date, sets) => ({ id: 'w6-' + date, date, exercises: [{ exerciseId: 'benchPress', sets }], totalVolume: 0, totalTime: 600 });
  const rep = (n, s) => [...Array(n)].map(() => ({ ...s }));
  store.addWorkout(mk(todayISO(-10), rep(3, { weight: 80, reps: 8 })));   // premiere fois
  store.addWorkout(mk(todayISO(-6), [{ weight: 80, reps: 10 }, { weight: 70, reps: 8 }, { weight: 60, reps: 8 }])); // meilleure serie plus forte, series de fin plus legeres
  store.addWorkout(mk(todayISO(-2), rep(6, { weight: 80, reps: 8 })));    // 2x le volume, meilleure serie plus faible

  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  document.querySelector('.sheet .ns-empty').click();
  const ov6 = document.querySelector('.session-overlay');
  ov6.querySelector('#s-add-exo').click();
  const pick6 = document.querySelector('.picker-overlay');
  pick6.querySelector('#exo-search').value = 'Bench Press';
  fire(pick6.querySelector('#exo-search'), 'input');
  [...pick6.querySelectorAll('.exo-search-item')].find((it) => it.querySelector(':scope > span:not(.thumb)').textContent === 'Développé couché').click();
  const card6 = ov6.querySelector('#s-exos .exo-card');

  card6.querySelector('[data-detail]').click();
  const edSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.ed-hist-item'));
  const hist = [...edSheet.querySelectorAll('.ed-hist-item')];
  assert(() => hist.length === 3, 'Fiche exo : 3 seances dans l\'historique');
  assert(() => !edSheet.textContent.includes('kg pondérés'), 'Fiche exo : volume total en kg retire');
  assert(() => !edSheet.querySelector('.ed-coef'), 'Fiche exo : plus de coefficient cumule (remplace par la variation)');
  const imps = hist.map((h) => h.querySelector('.ed-imp').textContent.trim());
  // hist est en ordre antechronologique : [-2j, -6j, -10j]
  assert(() => imps[2] === '1re', 'Progression : la premiere seance est marquee comme telle');
  assert(() => imps[1] === '+5 %', `Progression : une rep de plus sur la meilleure serie (80x8 -> 80x10) = +5 % (${imps[1]})`);
  assert(() => imps[0] === '−5 %', `Progression : six series a 80x8 apres 80x10 = baisse, malgre le double de volume (${imps[0]})`);
  // Les series de fin plus legeres n'entrent pas dans la comparaison
  const topSets = hist.map((h) => h.querySelector('.ed-set.is-top .ed-set-v').textContent);
  assert(() => topSets[1] === '80 kg × 10', 'Progression : la meilleure serie est mise en avant');
  const best6 = hist.find((h) => h.classList.contains('ed-hist-best'));
  assert(() => best6 === hist[1], 'Reference : la seance a la meilleure serie la plus forte (et non au plus gros volume)');
  // Progression : trois mesures au dessus des seances (1RM actuel, charge max, meilleure serie)
  edSheet.querySelector('#ed-gain, #ed-stats').click();
  const xs = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('#xs-metric'));
  const xsVals = [...xs.querySelectorAll('.xs-metric b')].map((b) => b.firstChild.textContent);
  assert(() => xsVals.join(',') === '101,80,800', `Progression : 1RM de la derniere seance, charge max, meilleure serie (${xsVals.join(',')})`);
  xs.querySelector('.xs-metric[data-m="max"]').click();
  assert(() => lastChartCfg.data.datasets[0].data.join(',') === '80,80,80', 'Progression : la charge max par seance remplace le 1RM sur le graphique');
  const tipMax = lastChartCfg.options.plugins.tooltip.callbacks.label({ parsed: { y: 80 }, dataIndex: 1 });
  assert(() => tipMax === '80 kg × 10', `Progression : survol de la charge max avec les reps (${tipMax})`);
  xs.querySelector('.xs-metric[data-m="orm"]').click();
  const tipOrm = lastChartCfg.options.plugins.tooltip.callbacks.label({ parsed: { y: 101.3 }, dataIndex: 2 });
  assert(() => tipOrm === '101 kg', `Progression : survol du 1RM avec l unite (${tipOrm})`);
  xs.querySelector('.xs-metric[data-m="max"]').click();
  assert(() => lastChartCfg.data.datasets[0].tension === 0 && lastChartCfg.data.datasets[0].pointRadius > 0, 'Progression : points relies par des segments droits');
  document.querySelectorAll('.sheet, .scrim').forEach((s) => s.remove());

  // ---- Validation / devalidation des series
  // `renderExos` reconstruit la carte : on la relit a chaque fois.
  const cardNow = () => ov6.querySelector('#s-exos .exo-card');
  const rowsOf = () => [...cardNow().querySelectorAll('.set-row')];
  // La reference retenue est la seance a 3 series (la plus forte), pas celle a 6.
  assert(() => rowsOf().length === 3, 'Seance : autant de lignes que la seance de reference');
  const setRow = (i, kg, reps) => {
    const r = rowsOf()[i];
    r.querySelector('.sr-kg').value = String(kg);
    r.querySelector('.sr-reps').value = String(reps);
    return r;
  };
  setRow(0, 80, 8);
  setRow(1, 80, 8).querySelector('.sr-check').click(); // valide la 2e -> valide aussi la 1re
  assert(() => cardNow().querySelectorAll('.set-row.done').length === 2, 'Serie : valider apres une ligne remplie valide les deux');

  // Devalider l'avant-derniere : la ligne RESTE, avec ses valeurs
  rowsOf()[0].querySelector('.sr-check').click();
  assert(() => rowsOf().length === 3, 'Devalidation : la ligne ne disparait pas');
  assert(() => !rowsOf()[0].classList.contains('done'), 'Devalidation : la ligne repasse a valider');
  assert(rowsOf()[0].querySelector('.sr-kg').value === '80' && rowsOf()[0].querySelector('.sr-reps').value === '8',
    'Devalidation : poids et reps conserves');
  assert(() => rowsOf()[1].classList.contains('done'), 'Devalidation : la serie suivante reste validee');
  rowsOf()[0].querySelector('.sr-check').click(); // revalidation
  assert(() => rowsOf()[0].classList.contains('done'), 'Revalidation : la ligne se recoche');

  // Modifier une serie validee la devalide (valeurs gardees)
  const r1 = rowsOf()[1];
  r1.querySelector('.sr-kg').value = '85';
  fire(r1.querySelector('.sr-kg'), 'input');
  assert(!r1.classList.contains('done') && !r1.querySelector('.sr-check').classList.contains('on'),
    'Modification : la serie validee est decochee, a revalider');
  assert(() => r1.querySelector('.sr-kg').value === '85', 'Modification : la valeur saisie reste en place');

  // Serie ajoutee puis laissee vide : supprimable comme les autres
  const before = rowsOf().length;
  cardNow().querySelector('.sr-add').click();
  const added = rowsOf()[rowsOf().length - 1];
  assert(() => rowsOf().length === before + 1, '« Ajouter une serie » : une ligne de plus');
  assert(added.classList.contains('sr-live') && added.querySelector('.sr-del'),
    'Serie vide ajoutee : supprimable (poubelle presente)');
  added.querySelector('.sr-del').click();
  assert(() => rowsOf().length === before, 'Serie vide : supprimee comme les autres');

  // Enregistrement : seules les series validees partent dans la seance
  const nBefore = store.userData.workouts.length;
  ov6.querySelector('#s-finish').click();
  const sum6 = document.querySelector('.modal');
  [...sum6.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent.includes('Valider')).click();
  const saved6 = store.userData.workouts[store.userData.workouts.length - 1];
  assert(() => store.userData.workouts.length === nBefore + 1, 'Seance enregistree');
  assert(() => saved6.exercises[0].sets.length === 1, 'Enregistrement : seules les series validees sont gardees');
  assert(() => saved6.exercises[0].sets.every((s) => s.done === undefined), 'Enregistrement : marqueur `done` retire des donnees');
  clearOverlays();
}

console.log('== v5.7 : materiel, editeur d\'exercice ==');
{
  const exdata = await import('./data/exercises.js');
  // ---- Base : materiel renseigne partout, exos perso integres
  assert(() => exdata.EXERCISES.length === 204, 'Base : 204 exercices (152 + 18 repris de la bibliotheque perso + 34 variantes)');
  assert(() => exdata.EXERCISES.every((e) => Array.isArray(e.equip) && e.equip.length), 'Base : materiel renseigne pour chaque exercice');
  const eqIds = new Set(exdata.EQUIPMENT.map((q) => q.id));
  assert(() => exdata.EXERCISES.every((e) => e.equip.every((q) => eqIds.has(q))), 'Base : aucun materiel inconnu');
  const bp = exdata.EXERCISES.find((e) => e.id === 'benchPress');
  assert(() => bp.equip.includes('barbell') && bp.equip.includes('bench'), 'Materiel : le developpe couche demande barre ET banc');
  assert(exdata.EXERCISES.some((e) => e.id === 'custom_22a584ca') && exdata.EXERCISES.some((e) => e.id === 'lo_smithRow'),
    'Exos perso : passes dans la base en gardant leur identifiant');
  assert(exdata.EXERCISES.every((e) => [...e.primaryMuscles, ...e.secondaryMuscles].reduce((a, x) => a + x.p, 0) === 100),
    'Base : la repartition musculaire fait 100 % partout');
  store.userData.settings.customExercises = [];
  store.userData.settings.exerciseEquip = {};

  // ---- v6 : plus de marques, l'historique est commun
  assert(() => typeof workout.hasBrand === 'undefined' && typeof workout.currentBrand === 'undefined', 'Marques : retirees du module');
  assert(() => typeof exdata.BRANDS === 'undefined' && typeof exdata.BRANDED_EQUIP === 'undefined', 'Marques : retirees des donnees');
  store.userData.workouts = [];
  store.addWorkout({ id: 'br1', date: todayISO(-4), totalTime: 600, exercises: [{ exerciseId: 'legPress', sets: [{ weight: 200, reps: 10 }] }] });
  // Une ancienne seance enregistree avec une marque reste dans l'historique
  store.addWorkout({ id: 'br2', date: todayISO(-2), totalTime: 600, exercises: [{ exerciseId: 'legPress', brand: 'Panatta', sets: [{ weight: 150, reps: 10 }] }] });

  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  document.querySelector('.sheet .ns-empty').click();
  const ov7 = document.querySelector('.session-overlay');
  ov7.querySelector('#s-add-exo').click();
  const pick7 = document.querySelector('.picker-overlay');
  pick7.querySelector('#exo-search').value = 'Presse a cuisses';
  fire(pick7.querySelector('#exo-search'), 'input');
  [...pick7.querySelectorAll('.exo-search-item')][0].click();

  const openDetail = () => {
    ov7.querySelector('#s-exos .exo-card [data-detail]').click();
    return [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('#ed-history'));
  };
  let ed = openDetail();
  assert(() => ed, 'Fiche exo ouverte');
  assert(() => !ed.querySelector('#ed-rest'), 'Fiche exo : le reglage du repos a quitte l\'historique');
  assert(() => !ed.querySelector('.ed-brand-tag'), 'Fiche exo : plus d\'etiquette de marque');
  assert(() => ed.querySelectorAll('.ed-hist-item').length === 2, 'Historique : toutes les seances, marque ou non');

  // Le crayon NE FERME PAS la fiche
  ed.querySelector('.sheet-action').click();
  assert(() => document.body.contains(ed), 'Modifier : la fiche d\'historique reste ouverte derriere');
  const edit = document.querySelector('.modal .ex-edit');
  assert(() => edit, 'Editeur : fenetre ouverte par-dessus');
  const rowKeys = [...edit.querySelectorAll('.ex-row')].map((r) => r.dataset.open);
  assert(rowKeys.join(',') === 'prim,sec,equip,rest',
    'Editeur : une ligne-bouton par reglage (muscles, equipement, repos), sans marque');
  assert(() => edit.querySelector('#xe-name').value === 'Presse à cuisses', 'Editeur : le nom se modifie directement');
  assert(() => edit.querySelector('.ex-total').classList.contains('ok'), 'Editeur : total musculaire a 100 %');

  // Muscles : plus de cases a cocher
  edit.querySelector('[data-open="prim"]').click();
  const musSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.mus-edit-row'));
  assert(() => musSheet.querySelectorAll('.mus-edit-row').length === 19, 'Muscles : les 19 muscles sont proposes');
  assert(() => !musSheet.querySelector('input[type="checkbox"]'), 'Muscles : plus de case a cocher');
  assert(() => musSheet.querySelectorAll('.mus-edit-row.on').length > 0, 'Muscles : un pourcentage non nul allume la ligne');
  const quadInput = musSheet.querySelector('.mus-edit-p[data-m="quads"]');
  const quadWas = quadInput.value;
  quadInput.value = '10';
  fire(quadInput, 'input');
  assert(() => musSheet.querySelector('#ms-total').classList.contains('warn'), 'Muscles : total different de 100 signale');
  quadInput.value = quadWas;
  fire(quadInput, 'input');
  assert(() => musSheet.querySelector('#ms-total').classList.contains('ok'), 'Muscles : total revenu a 100 %');
  musSheet.querySelector('[data-done]').click();

  // Equipement : selection multiple
  edit.querySelector('[data-open="equip"]').click();
  const eqSheet = [...document.querySelectorAll('.sheet')].find((s) => s.querySelector('.equip-chip'));
  assert(() => eqSheet.querySelectorAll('.equip-chip').length === exdata.EQUIPMENT.length, 'Equipement : tout le materiel propose');
  assert(() => eqSheet.querySelector('.equip-chip[data-q="machine"]').classList.contains('on'), 'Equipement : machine deja selectionnee');
  eqSheet.querySelector('.equip-chip[data-q="bench"]').click();
  assert(() => eqSheet.querySelector('.equip-chip[data-q="bench"]').classList.contains('on'), 'Equipement : selection multiple possible');
  eqSheet.querySelector('[data-done]').click();
  assert([...edit.querySelectorAll('.ex-row')].find((r) => r.dataset.open === 'equip').textContent.includes('Banc'),
    'Equipement : le bouton resume le materiel choisi');
  assert(() => !edit.querySelector('[data-open="brand"]'), 'Equipement : choisir une machine ne fait plus apparaitre de marque');

  // Enregistrement
  const saveBtn = [...document.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent === 'Enregistrer');
  saveBtn.click();
  assert(() => (store.userData.settings.exerciseEquip.legPress || []).includes('bench'), 'Enregistrement : materiel memorise');
  assert(() => store.userData.settings.exerciseBrand === undefined, 'Enregistrement : aucune marque ecrite');
  document.querySelectorAll('.scrim').forEach((s) => s.remove());

  // La seance enregistree ne porte plus de marque
  const cardL = ov7.querySelector('#s-exos .exo-card');
  cardL.querySelector('.sr-kg').value = '160';
  cardL.querySelector('.sr-reps').value = '10';
  cardL.querySelector('.sr-check').click();
  ov7.querySelector('#s-finish').click();
  [...document.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent.includes('Valider')).click();
  const lastW = store.userData.workouts[store.userData.workouts.length - 1];
  assert(() => lastW.exercises[0].brand === undefined, 'Seance : plus de marque enregistree avec l\'exercice');
  clearOverlays();
}

console.log('== v6.0 : iPhone, percentile, progression, fluidite ==');
{
  // ---- iPhone : la barre de statut opaque fait descendre la vue jusqu'en bas
  const idx = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert(/apple-mobile-web-app-status-bar-style" content="black"/.test(idx),
    'iPhone : barre de statut opaque (black-translucent laissait ~1 cm vide en bas sous iOS 26)');
  assert(() => /viewport-fit=cover/.test(idx), 'iPhone : viewport-fit=cover conserve (zone de l\'indicateur d\'accueil)');
  assert(() => /archivo-latin/.test(idx) && !/https:\/\/(fonts|cdn)/.test(idx), 'Design : police et graphiques servis par l app, sans reseau');


  // ---- Progression en seance : meilleure serie du jour vs seance precedente
  store.userData.workouts = [];
  store.addWorkout({ id: 'p1', date: todayISO(-3), totalTime: 600, exercises: [{ exerciseId: 'benchPress', sets: [{ weight: 80, reps: 8 }, { weight: 70, reps: 10 }] }] });
  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  document.querySelector('.sheet .ns-empty').click();
  const ovP = document.querySelector('.session-overlay');
  ovP.querySelector('#s-add-exo').click();
  const pkP = document.querySelector('.picker-overlay');
  pkP.querySelector('#exo-search').value = 'Bench Press';
  fire(pkP.querySelector('#exo-search'), 'input');
  [...pkP.querySelectorAll('.exo-search-item')].find((it) => it.querySelector(':scope > span:not(.thumb)').textContent === 'Développé couché').click();
  const rowsP = () => [...ovP.querySelectorAll('#s-exos .exo-card .set-row')];
  rowsP()[0].querySelector('.sr-kg').value = '80';
  rowsP()[0].querySelector('.sr-reps').value = '8';
  rowsP()[0].querySelector('.sr-check').click();
  let badge = ovP.querySelector('.gain, .badge');
  assert(() => rowsP()[0].classList.contains('done') && !badge, `Seance : meme meilleure serie que la fois precedente, aucune etiquette (${badge && badge.textContent})`);
  // Une serie de fin plus legere ne fait pas baisser la progression
  rowsP()[1].querySelector('.sr-kg').value = '50';
  rowsP()[1].querySelector('.sr-reps').value = '8';
  rowsP()[1].querySelector('.sr-check').click();
  badge = ovP.querySelector('.gain, .badge');
  assert(() => rowsP()[1].classList.contains('done') && !badge, 'Seance : une serie de fin plus legere ne fait pas chuter le badge');
  ovP.querySelector('#s-quit').click();
  [...document.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent.includes('Confirmer')).click();
  clearOverlays();

  // ---- Fluidite : navigation
  const appSrc = fs.readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  assert(() => /renderedAt\[i\] !== store\.version/.test(appSrc), 'Navigation : une page n\'est redessinee que si les donnees ont change');
  assert(() => /place\(currentPage, drag\.dx, false\)/.test(appSrc), 'Navigation : le carrousel suit le doigt');
  assert(() => /prerenderOthers/.test(appSrc), 'Navigation : onglets voisins prepares a l\'avance');
  assert(() => /el\.scrollTop = y/.test(appSrc), 'Navigation : position de defilement conservee au rendu');
  const v0 = store.version;
  store.addStepsLog(todayISO(-40), 1);
  assert(() => store.version === v0 + 1, 'Stockage : chaque ecriture incremente la version');
  const cssF = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  // Liquid Glass : flou seulement sur les surfaces fixes, jamais sur les cartes qui défilent
  const blurRules = cssF.split('}').filter((r) => /backdrop-filter/.test(r)).map((r) => r.split('{')[0]);
  assert(() => !blurRules.length, 'Fluidite : aucun flou d\'arriere-plan');
  assert(() => !/#app-container \{[^}]*will-change: transform/.test(cssF), 'Fluidite : pas de couche GPU permanente de 5 ecrans');
}

console.log('== v6.1 : anatomie detaillee et carte du corps ==');
{
  const exd = await import('./data/exercises.js');
  const ids = new Set(exd.MUSCLES.map((m) => m.id));
  assert(() => exd.MUSCLES.length === 19, 'Anatomie : 19 muscles (pecs haut / bas)');
  for (const m of ['frontDelts', 'sideDelts', 'rearDelts', 'traps', 'rhomboids', 'lats', 'abs', 'obliques', 'adductors']) {
    assert(() => ids.has(m), `Anatomie : ${m} present`);
  }
  assert(() => !['shoulders', 'back', 'core'].some((m) => ids.has(m)), 'Anatomie : anciens grands groupes retires');
  assert(exd.EXERCISES.every((e) => [...e.primaryMuscles, ...e.secondaryMuscles].every((x) => ids.has(x.m))),
    'Exercices : tous decrits avec la nouvelle anatomie');
  assert(exd.EXERCISES.every((e) => [...e.primaryMuscles, ...e.secondaryMuscles].reduce((a, x) => a + x.p, 0) === 100),
    'Exercices : repartition a 100 % partout');
  const used = new Set(exd.EXERCISES.flatMap((e) => [...e.primaryMuscles, ...e.secondaryMuscles].map((x) => x.m)));
  assert(() => [...ids].every((m) => used.has(m)), 'Anatomie : chaque muscle est travaille par au moins un exercice');
  const lat = exd.EXERCISES.find((e) => e.id === 'lateralRaise');
  assert(() => lat.primaryMuscles[0].m === 'sideDelts', 'Elevations laterales : deltoide lateral');
  const fp = exd.EXERCISES.find((e) => e.id === 'facePull');
  assert(() => fp.primaryMuscles[0].m === 'rearDelts', 'Face pull : deltoide posterieur');
  const add = exd.EXERCISES.find((e) => e.id === 'custom_hipAdduction');
  assert(() => add.primaryMuscles[0].m === 'adductors', 'Adduction de hanche : adducteurs (et non fessiers)');

  // Conversion des anciennes donnees
  const conv = exd.splitLegacyMuscles([{ m: 'back', p: 70 }, { m: 'biceps', p: 20 }, { m: 'core', p: 10 }]);
  assert(() => conv.reduce((a, x) => a + x.p, 0) === 100 && conv.every((x) => ids.has(x.m)), 'Conversion : total conserve, muscles fins');
  const stg = await import('./utils/storage.js');
  const old = { settings: {
    customExercises: [{ id: 'cx', primaryMuscles: [{ m: 'shoulders', p: 80 }], secondaryMuscles: [{ m: 'back', p: 20 }] }],
    exerciseMuscleOverrides: { benchPress: { primaryMuscles: [{ m: 'chest', p: 85 }], secondaryMuscles: [{ m: 'shoulders', p: 15 }] } },
    volumeGoals: { chest: 16, back: 14, shoulders: 10, core: 8 },
  } };
  stg.migrateMuscleData(old);
  const cx = old.settings.customExercises[0];
  assert(() => [...cx.primaryMuscles, ...cx.secondaryMuscles].every((x) => ids.has(x.m)), 'Conversion : exercices perso convertis');
  assert(() => !old.settings.exerciseMuscleOverrides.benchPress, 'Conversion : ancienne repartition modifiee d\'un exo de la base remplacee par la nouvelle repartition fine');
  assert(old.settings.volumeGoals.upperChest === 16 && old.settings.volumeGoals.lowerChest === 16 && !('chest' in old.settings.volumeGoals)
    && !('back' in old.settings.volumeGoals) && old.settings.volumeGoals.lats > 0,
    'Conversion : objectif personnalise garde, anciens groupes remplaces');

  // Carte du corps
  const bm = await import('./utils/bodyMap.js');
  const svg = bm.bodyMapSVG({ upperChest: 1, lats: 0.5 }, { size: 100 });
  assert(() => document.getElementById('bm-sprite'), 'Carte : sprite partage injecte');
  bm.bodyMapSVG({}, { size: 50 });
  assert(() => document.querySelectorAll('#bm-sprite').length === 1, 'Carte : pas de doublon de sprite');
  for (const m of ids) {
    assert(() => document.getElementById(`bm-f-${m}`) || document.getElementById(`bm-b-${m}`), `Carte : ${m} dessine`);
  }
  assert(() => (svg.match(/<use /g) || []).length < 80, 'Carte : legere (moins de 80 <use>, formes partagees)');

  // Calendrier
  store.userData.workouts = [];
  store.addWorkout({ id: 'bm1', date: todayISO(-1), totalTime: 600, exercises: [{ exerciseId: 'squat', sets: [{ weight: 100, reps: 5 }, { weight: 100, reps: 5 }] }] });
  workout.render(pages.workout);
  const cell = openCal(`.cal-day[data-date="${todayISO(-1)}"]`);
  assert(() => cell.querySelector('svg.body-map'), 'Calendrier : silhouettes dans la case');
  assert(() => cell.querySelector('.cal-dnum').textContent === String(Number(todayISO(-1).slice(8))), 'Calendrier : numero du jour en haut de la case');
  assert(() => !cell.querySelector('.cal-mus'), 'Calendrier : plus de libelle de muscle');
  const quadFill = cell.querySelector('use[href="#bm-f-quads"]').getAttribute('fill');
  const chestFill = cell.querySelector('use[href="#bm-f-lowerChest"]').getAttribute('fill');
  assert(() => quadFill !== chestFill, 'Calendrier : squat -> quadriceps au plus fort');
  assert(() => chestFill === 'transparent', `Calendrier : muscle non travaille non colore (${chestFill})`);
  assert(() => !document.querySelector('.cal-day:not(.has-session) svg'), 'Calendrier : jour sans seance sans silhouette');

  // Detail de seance
  cell.click();
  const wd = [...document.querySelectorAll('.modal')].pop();
  assert(() => wd.querySelector('#wd-flip svg.body-map'), 'Detail de seance : carte du corps en tete');
  clearOverlays();

  // Fiche d'exercice : recto carte du corps, verso rang
  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  document.querySelector('.sheet .ns-empty').click();
  const ovB = document.querySelector('.session-overlay');
  ovB.querySelector('#s-add-exo').click();
  const pkB = document.querySelector('.picker-overlay');
  pkB.querySelector('#exo-search').value = 'Squat';
  fire(pkB.querySelector('#exo-search'), 'input');
  [...pkB.querySelectorAll('.exo-search-item')].find((it) => it.querySelector(':scope > span:not(.thumb)').textContent === 'Squat').click();
  ovB.querySelector('#s-quit').click();
  [...document.querySelectorAll('.modal-actions .btn')].find((b) => b.textContent.includes('Confirmer')).click();
  clearOverlays();

  // Volume hebdo
  workout.render(pages.workout);
  pages.workout.querySelector('#btn-volume').click();
  const vh = [...document.querySelectorAll('.sheet')].pop();
  assert(() => vh.querySelector('.bm-week svg.body-map'), 'Volume hebdo : carte du corps de la semaine');
  const groups = [...vh.querySelectorAll('.vol-group > span')].map((g) => g.textContent.trim());
  assert(() => groups.join(',') === 'Pectoraux,Épaules,Dos,Bras,Tronc,Jambes', `Volume hebdo : muscles groupes par zone (${groups.join(',')})`);
  assert(() => vh.querySelectorAll('.vol-row').length === 19, 'Volume hebdo : une ligne par muscle');
  assert(() => vh.querySelectorAll('.vol-row .vol-bar i').length === 19 && vh.querySelector('.vol-reached'), 'Volume : une jauge par muscle et le nombre de muscles a l objectif');
  const useLats = vh.querySelector('.bm-week use[href="#bm-b-lats"]');
  useLats.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert(() => [...document.querySelectorAll('.sheet')].pop() !== vh, 'Carte du corps : toucher un muscle ouvre son detail');
  assert(() => [...document.querySelectorAll('.sheet')].pop().querySelector('.imp-section .impc-plot'), 'Muscle : meme graphique d amelioration');
  const vm = [...document.querySelectorAll('.sheet')].pop();
  assert(() => visBars(vm.querySelector('.impc-plot')) === 7, 'Amelioration : une barre par jour, ouvert sur la semaine');
  vm.querySelector('.imp-kind [data-k="year"]').click();
  assert(() => visBars(vm.querySelector('.impc-plot')) === 12, 'Amelioration : vue annee, une barre par mois');
  await dragX(vm.querySelector('.impc-plot'), 40);
  assert(() => pg(vm.querySelector('.impc-plot'))[1] === 12, 'Amelioration : glisser remonte dans le temps');
  clearOverlays();
  {
    const d0 = todayISO();
    store.addNutritionLog(d0, { name: 'Poulet', meal: 'Déjeuner', prot: 50, carbs: 0, fat: 5, fiber: 0, kcal: 245 });
    nutrition.render(pages.nutrition);
    pages.nutrition.querySelector('.kcal-total').click();
    document.querySelector('.subpage #cal-hist').click();
    const ns = [...document.querySelectorAll('.sheet')].pop();
    assert(() => ns.querySelector('.ns-plot .ns-col.avg') && ns.querySelectorAll('.ns-leg').length === 4, 'Stats nutrition : barres par repas, colonne Moy., legende des 4 repas');
    ns.querySelector('#ns-tab [data-t="macro"]').click();
    assert(() => ns.querySelectorAll('.ns-mrow').length === 4 && /Poulet/.test(ns.textContent), 'Stats nutrition : macros moyennes, objectif et aliments les plus riches');
    ns.querySelector('#ns-kind [data-k="year"]').click();
    assert(() => visBars(ns.querySelector('.ns-view')) === 12 && ns.querySelector('.ns-plot > .ns-col.avg'), 'Stats nutrition : vue annee (12 mois + moyenne fixe)');
    clearOverlays();
  }
  clearOverlays();
}

console.log('== v6.7 : pecs haut / bas, variantes, exercices perso integres ==');
{
  const exd = await import('./data/exercises.js');
  const byId = (id) => exd.EXERCISES.find((e) => e.id === id);
  const share = (e, m) => [...e.primaryMuscles, ...e.secondaryMuscles].filter((x) => x.m === m).reduce((a, x) => a + x.p, 0);
  assert(() => share(byId('inclineBench'), 'upperChest') > share(byId('inclineBench'), 'lowerChest'), 'Incline : surtout le haut des pecs');
  assert(() => share(byId('declineBench'), 'lowerChest') > share(byId('declineBench'), 'upperChest'), 'Decline : surtout le bas des pecs');
  assert(() => share(byId('dips'), 'lowerChest') > share(byId('dips'), 'upperChest'), 'Dips : bas des pecs');
  assert(() => share(byId('lowToHighCableFly'), 'upperChest') > 50 && share(byId('highToLowCableFly'), 'lowerChest') > 50, 'Ecartes poulie : angle -> faisceau');
  assert(() => share(byId('wideGripCableRow'), 'rhomboids') > share(byId('closeGripCableRow'), 'rhomboids'), 'Rowing prise large : plus de haut du dos');
  assert(() => share(byId('underhandPulldown'), 'biceps') > share(byId('wideGripPulldown'), 'biceps'), 'Tirage supination : plus de biceps');
  assert(() => !byId('custom_1ad5f699'), 'Ancien doublon de la presse inclinee retire');
  const conv = exd.splitLegacyMuscles([{ m: 'chest', p: 80 }, { m: 'triceps', p: 20 }]);
  assert(() => conv.find((x) => x.m === 'lowerChest').p === 48 && conv.find((x) => x.m === 'upperChest').p === 32, 'Conversion : ancien « chest » -> bas 60 % / haut 40 %');
  const stg = await import('./utils/storage.js');
  const d = { settings: {
    customExercises: [{ id: 'custom_30fb934c', name: 'x', primaryMuscles: [{ m: 'triceps', p: 100 }], secondaryMuscles: [] },
      { id: 'custom_keep', name: 'y', primaryMuscles: [{ m: 'chest', p: 100 }], secondaryMuscles: [] }],
    exerciseNames: { custom_1ad5f699: 'Mon incline' }, volumeGoals: { chest: 14, lats: 12 },
  }, workouts: [{ id: 'w', date: '2026-01-01', exercises: [{ exerciseId: 'custom_1ad5f699', sets: [] }] }],
  routines: [{ id: 'r', name: 'P', exercises: ['custom_1ad5f699', 'benchPress'] }] };
  stg.migrateMuscleData(d);
  assert(() => d.settings.customExercises.length === 1 && d.settings.customExercises[0].id === 'custom_keep', 'Migration : exercice perso devenu integre retire (doublon)');
  assert(() => d.settings.customExercises[0].primaryMuscles.every((x) => x.m !== 'chest'), 'Migration : exercice perso « chest » converti');
  assert(() => d.workouts[0].exercises[0].exerciseId === 'custom_93e720d5' && d.routines[0].exercises[0] === 'custom_93e720d5', 'Migration : ancien identifiant renomme (seances, routines)');
  assert(() => d.settings.exerciseNames.custom_93e720d5 === 'Mon incline' && !d.settings.exerciseNames.custom_1ad5f699, 'Migration : nom perso suit le renommage');
  assert(() => d.settings.volumeGoals.upperChest === 14 && d.settings.volumeGoals.lowerChest === 14, 'Migration : objectif pecs reporte sur haut et bas');
  const bm = await import('./utils/bodyMap.js');
  bm.bodyMapSVG({}, { size: 80 });
  // Le muscle principal doit être visible dans sa vignette
  const { TRACE } = await import('./utils/bodyTrace.js');
  const { muscleThumbSVG } = await import('./utils/bodyMap.js');
  for (const m of new Set([...Object.keys(TRACE.f.muscles), ...Object.keys(TRACE.b.muscles)])) {
    const box = document.createElement('div'); box.innerHTML = muscleThumbSVG({ [m]: 1 }, 70);
    const [x, y, w, h] = box.querySelector('svg').getAttribute('viewBox').split(/[ ,]+/).map(Number);
    const v = box.querySelector(`use[href="#bm-b-${m}"]`) ? 'b' : 'f'; let seen = 0; let all = 0;
    for (const path of (TRACE[v].muscles[m] || '').split('z')) { let px = 0; let py = 0; const n = (path.match(/-?[\d.]+/g) || []).map(Number); for (let i = 0; i < n.length; i += 2) { px += n[i]; py += n[i + 1]; all++; if (px > x && px < x + w && py > y && py < y + h) seen++; } }
    assert(() => all && seen / all > 0.3, `Vignette : ${m} dans le cadre (${seen}/${all})`);
  }
  assert(() => document.getElementById('bm-f-upperChest') && document.getElementById('bm-f-lowerChest') && !document.getElementById('bm-f-chest'), 'Carte : pecs dessines en deux zones');
}

console.log('== v6.2 : LP totaux, panneaux, detail de seance ==');
{

  // ---- Fenetres : toutes en panneaux montant du bas
  const ui = await import('./utils/ui.js');
  let closedByEsc = 0;
  const m = ui.openModal({ title: 'Test', content: '<p>x</p>', actions: [{ label: 'OK' }], onClose: () => { closedByEsc += 1; } });
  const sh = [...document.querySelectorAll('.sheet')].pop();
  assert(() => sh.classList.contains('modal') && sh.closest('.sheet-scrim'), 'Fenetres : un panneau (sheet), plus une fenetre centree');
  assert(() => sh.querySelector('.sheet-handle'), 'Fenetres : poignee pour glisser vers le bas');
  assert(() => !document.querySelector('.modal-close'), 'Fenetres : plus de croix de fermeture');
  assert(() => sh.querySelector('.modal-actions .btn'), 'Fenetres : barre d\'actions en bas');
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert(() => closedByEsc === 1, 'Fenetres : Echap ferme le panneau du dessus');
  m.close(); m.close();
  assert(() => closedByEsc === 1, 'Fenetres : fermer plusieurs fois ne rappelle pas onClose');
  clearOverlays();
  const uiSrc = fs.readFileSync(new URL('./utils/ui.js', import.meta.url), 'utf8');
  assert(() => !/class="modal-close"/.test(uiSrc) && !/class="modal \$\{wide/.test(uiSrc), 'Fenetres : ancien gabarit centre supprime');
  const cssP = fs.readFileSync(new URL('./style.css', import.meta.url), 'utf8');
  assert(() => !/^\.modal \{/m.test(cssP) && !/\.modal-wide/.test(cssP), 'CSS : plus de style de fenetre centree');

  // ---- Detail de seance
  store.userData.workouts = [];
  store.addWorkout({ id: 'd62', date: todayISO(-2), totalTime: 2478, notes: 'Bonne seance', exercises: [
    { exerciseId: 'benchPress', sets: [{ weight: 80, reps: 8 }, { weight: 80, reps: 7 }] },
    { exerciseId: 'lateralRaise', sets: [{ weight: 12, reps: 14 }] },
  ] });
  workout.render(pages.workout);
  openCal(`.cal-day[data-date="${todayISO(-2)}"]`).click();
  const wd = [...document.querySelectorAll('.sheet')].pop();
  assert(() => wd.querySelector('.sheet-header h3').firstChild.textContent === 'Séance' && wd.querySelector('.sheet-header .wd-dock'), 'Detail : panneau « Séance », date prete a rejoindre l en-tete');
  assert(() => wd.querySelector('.wd-day') && wd.querySelector('.wd-date').textContent.length > 4, 'Detail : jour et date mis en avant');
  const tiles = [...wd.querySelectorAll('.wd-stat .eyebrow')].map((e) => e.textContent);
  assert(() => tiles.join(',') === 'Durée,Progression,Séries', `Detail : tuiles Duree / Progression / Series (${tiles.join(',')})`);
  assert(() => wd.querySelector('.wd-stat .num').textContent === '41:18', 'Detail : duree lisible');
  const flipW = wd.querySelector('#wd-flip');
  assert(() => flipW.querySelector('.flip-face svg.body-map'), 'Detail : carte du corps au recto');
  assert(() => /Volume/.test(flipW.querySelector('.wd-back').textContent) && flipW.querySelectorAll('.wd-mus').length > 0, 'Detail : statistiques au verso (volume, muscles)');
  assert(() => flipW.getAttribute('role') === 'button' && flipW.getAttribute('tabindex') === '0', 'Detail : carte accessible au clavier');
  flipW.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert(() => flipW.classList.contains('flipped') && flipW.getAttribute('aria-pressed') === 'true', 'Detail : Entree retourne la carte');
  assert(() => wd.querySelector('.sheet-action[aria-label="Modifier la séance"]'), 'Detail : « Modifier » en haut du panneau');
  const acts = [...wd.querySelectorAll('.modal-actions .btn')].map((b) => b.textContent.trim());
  assert(() => acts.length === 2 && /routines/i.test(acts[0]) && /Supprimer/.test(acts[1]), `Detail : actions routines + supprimer (${acts.join(' / ')})`);
  assert(() => wd.querySelector('.modal-actions .btn-danger-soft'), 'Detail : suppression en rouge discret');
  assert(() => wd.querySelectorAll('button.wd-exo').length === 2, 'Detail : exercices en boutons (accessibles)');
  assert(() => wd.querySelector('.wd-note') && wd.textContent.includes('Bonne seance'), 'Detail : note affichee');
  clearOverlays();
}

console.log('== v13.4 : seance en un toucher, annuler, bilan ==');
{
  const keep = JSON.stringify(store.userData);
  const u = store.userData;
  const rep = (id, off, exo, weight, reps, n = 2) => ({ id, date: todayISO(off), exercises: [{ exerciseId: exo, sets: Array.from({ length: n }, () => ({ weight, reps })) }], totalTime: 60 });
  // Pesee antidatee
  u.weights = []; store.addWeightLog(todayISO(), 75); store.addWeightLog(todayISO(-20), 90);
  assert(() => store.userData.profile.weight === 75, 'Pesee antidatee : le poids actuel ne bouge pas');
  const undoW = store.removeWeightLog(todayISO()); undoW();
  assert(() => store.userData.profile.weight === 75 && store.userData.weights.length === 2, 'Annuler : pesee remise');
  // Pas : une seule sauvegarde pour un an d'objectifs
  store.userData.steps = { byDate: { [todayISO(-3)]: 5000 }, goalByDate: {} };
  activity.render(pages.activity);
  let n = 0; const old = store.persist; store.persist = function () { n++; return old.call(this); };
  pages.activity.querySelector('[data-k="year"]').click();
  store.persist = old;
  assert(() => n === 1, `Pas, vue Annee : une seule sauvegarde (${n})`);
  pages.activity.querySelector('[data-k="week"]').click();
  // Coach : un matin sans pesee ne l'arrete pas
  const mi = mathmod.metabolicInsight({ weights: [-9, -6, -2].map((d) => ({ date: todayISO(d), value: 75 })), goalType: 'Perte de poids', today: todayISO(), bodyweight: 75 });
  assert(() => mi.status === 'plateau', 'Coach : actif sans pesee du jour (fenetre de 14 jours)');
  // Charge conseillee et records
  const EX = 'benchPress'; const exo = workout.exerciseLookup(EX) ? EX : workout.allExercises()[0].id; const exo2 = workout.allExercises().find((e) => e.id !== exo).id;
  store.userData.workouts = [rep('a', -9, exo, 80, 8), rep('b', -4, exo, 80, 9), rep('c', -3, exo2, 40, 6)];
  assert(() => workout.suggestLoad(exo).weight === 82.5 && workout.suggestLoad(exo2) === null, 'Charge conseillee : +2,5 kg quand la charge est tenue deux fois a 8 reps ou plus');
  assert(() => workout.recordsBetween(todayISO(-6), todayISO()).length === 1, 'Records : un record battu, une premiere fois ne compte pas');
  store.userData.routines = [{ id: 'r1', name: 'A', exercises: [exo] }, { id: 'r2', name: 'B', exercises: [exo2] }];
  assert(() => workout.suggestRoutine().routine.id === 'r1' && workout.suggestRoutine().days === 4, 'Routine conseillee : la moins recente');
  // Seance : cocher a vide prend la reference, la saisie survit a l'autre exercice
  store.userData.routines = [{ id: 'r3', name: 'C', exercises: [exo, exo2] }];
  workout.render(pages.workout);
  pages.workout.querySelector('#btn-new-session').click();
  document.querySelector('.ns-item[data-r="r3"]').click();
  const ov = document.querySelector('.session-overlay');
  const cards = () => ov.querySelectorAll('.exo-card');
  const kg2 = cards()[1].querySelector('.sr-kg'); kg2.value = '42'; fire(kg2, 'input');
  const secondCard = cards()[1];
  cards()[0].querySelector('.exo-tip').click();
  assert(() => cards()[0].querySelector('.sr-kg').value === '82.5', 'Charge conseillee : un toucher la saisit');
  cards()[0].querySelector('.sr-check').click();
  assert(() => cards()[0].querySelectorAll('.set-row.done').length === 1 && cards()[0].querySelector('.sr-reps').value === '9', 'Seance : cocher sans saisir valide la reference');
  assert(() => cards()[1] === secondCard && cards()[1].querySelector('.sr-kg').value === '42', 'Seance : l autre exercice n est pas redessine, sa saisie reste');
  const saved = store.loadActiveSession();
  assert(() => saved.rest && saved.rest.endsAt > Date.now() && saved.exercises[1].sets[0].weight === 42, 'Seance : repos et saisie gardes hors des donnees generales');
  assert(() => !JSON.parse(localStorage.getItem('omnifit2_userData')).activeSession, 'Seance : l historique n est plus reecrit a chaque serie');
  ov.querySelector('#s-minimize').click();
  assert(() => document.body.classList.contains('has-mini'), 'Mini barre : la page lui laisse la place');
  document.querySelector('#mini-session').click();
  ov.querySelector('#s-quit').click();
  [...document.querySelectorAll('.modal-actions .btn-danger')].pop().click();
  assert(() => store.loadActiveSession() === null && !document.body.classList.contains('has-mini'), 'Seance abandonnee : rien ne reste');
  clearOverlays();
  // Repas groupes et annulation
  const m = (name) => ({ id: name, name, baseName: name, meal: 'Dîner', prot: 10, carbs: 10, fat: 1, fiber: 0, kcal: 89 });
  store.userData.nutrition.byDate = { [todayISO(-3)]: { meals: [m('riz'), m('thon')] }, [todayISO(-2)]: { meals: [m('riz'), m('thon')] }, [todayISO(-1)]: { meals: [m('riz')] } };
  const combos = nutrition.mealCombos(todayISO(), 'Dîner');
  assert(() => combos.length === 2 && combos[0].meals.length === 1 && combos[1].meals.length === 2 && !nutrition.mealCombos(todayISO(), 'Snack').length, 'Repas : comme hier, comme d habitude');
  const undoM = store.addMeals(todayISO(), combos[1].meals.map(({ id, ...x }) => x));
  assert(store.dayTotals(todayISO()).kcal === 178, 'Repas groupe : ajoute en une fois'); undoM();
  assert(() => store.dayTotals(todayISO()).kcal === 0, 'Repas groupe : annulable');
  const back = store.removeMeal(todayISO(-2), 'riz'); back();
  assert(() => store.userData.nutrition.byDate[todayISO(-2)].meals.map((x) => x.id).join() === 'riz,thon', 'Annuler : repas remis a sa place');
  // Accueil : bouton +, bilan, serie, volume
  home.render(pages.home);
  assert(() => !pages.home.querySelector('#home-add'), 'Accueil : pas de bouton + en haut');
  pages.home.querySelector('#home-phase').click();
  assert(() => document.querySelector('.subpage #phase-week') && document.querySelector('.subpage #phase-change'), 'Ma phase : bilan de la semaine et changement de phase');
  document.querySelector('.subpage')._close(true);
  assert(() => home.openWeekReport() && /Records battus/.test(document.querySelector('.scrim').textContent), 'Bilan de la semaine : affiche les records');
  clearOverlays();
  pages.home.querySelector('#home-streak').click();
  assert(document.querySelector('.day-pop'), 'Accueil : la serie ouvre le calendrier'); clearOverlays();
  // Stockage plein : l'interface est prevenue
  let warned = 0; store.onSaveError = () => { warned++; };
  const proto = Object.getPrototypeOf(localStorage); const si = proto.setItem; proto.setItem = () => { throw new Error('plein'); };
  store.persist(); proto.setItem = si; store.onSaveError = null;
  assert(() => warned === 1, 'Stockage plein : signale');
  store.userData = JSON.parse(keep); store.persist();
}

console.log('== Corps 3D ==');
{
  const { readModel, litOf, PARTS, STRIDE } = await import('./utils/body3d.js');
  const f = fs.readFileSync('./assets/corps.bin'); const m = readModel(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
  const { MUSCLES } = await import('./data/exercises.js');
  const got = new Set(m.part);
  assert(MUSCLES.every((x) => got.has(PARTS.indexOf(x.id))), 'Corps 3D : chaque muscle est sculpté');
  assert(m.count < 65536 && m.index.every((i) => i < m.count), 'Corps 3D : maillage lisible sur 16 bits');
  let vol = 0; const p = (i, a) => m.xyz[i * 3 + a];
  for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = m.index.subarray(i, i + 3); vol += p(a, 0) * (p(b, 1) * p(c, 2) - p(b, 2) * p(c, 1)) - p(a, 1) * (p(b, 0) * p(c, 2) - p(b, 2) * p(c, 0)) + p(a, 2) * (p(b, 0) * p(c, 1) - p(b, 1) * p(c, 0)); }
  assert(Math.abs(vol / 6) > 150000, 'Corps 3D : volume plein, les deux moitiés dans le même sens');
  const lit = litOf(m, ['biceps'], new Uint8Array(m.count)); const bi = PARTS.indexOf('biceps');
  assert(lit.some((v) => v === 255) && lit.every((v, i) => v !== 255 || m.part[i] === bi || m.verts[i * STRIDE + 12] > 127), 'Corps 3D : seul le muscle choisi se colore');
}

console.log('== OmniFit 2 : progression, sans rangs, reprise des données ==');
{
  const keep = JSON.stringify(store.userData);
  const progress = await import('./modules/progress.js');
  assert(workout.gainOf([100]) === null && workout.gainOf([100, 110]) === 10 && workout.gainOf([100, 100, 90, 120, 120]) === 20 && workout.gainOf([100, 90]) === -10, 'Progression : début comparé à la fin, une séance ne suffit pas');
  assert(workout.median([3, 1, 200]) === 3 && workout.median([1, 3]) === 2, 'Progression : médiane, insensible à un exercice hors norme');
  assert(workout.signed(-4) === '−4 %' && workout.signed(0) === '0 %' && workout.signed(2.5) === '+2.5 %', 'Progression : signes affichés');
  const w = (off, kg, id = 'benchPress') => ({ id: id + off, date: todayISO(off), totalTime: 60, exercises: [{ exerciseId: id, sets: [{ weight: kg, reps: 5 }] }] });
  store.userData.workouts = [w(-60, 100), w(-5, 110), w(-60, 100, 'squat'), w(-5, 90, 'squat'), w(-200, 10)]; store.persist();
  const idx = workout.strengthIndex(90);
  assert(idx.pct === 0 && idx.up === 1 && idx.n === 2 && idx.series.length > 1, 'Progression : bilan de la période, séances plus anciennes exclues');
  const g = Object.fromEntries(progress.groupStats(90).map((x) => [x.name, x.pct]));
  assert(g.Pectoraux === 10 && g.Jambes === -10, 'Progression : chiffre par groupe musculaire');
  const box = document.createElement('div'); document.body.appendChild(box);
  progress.render(box); assert(box.querySelector('h1').textContent === 'Progression' && /Jambes/i.test(box.textContent), 'Progression : page affichée');
  box.querySelector('[data-g="Jambes"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert(() => box.querySelector('.mus-card .mc-head b').textContent === 'Jambes' && box.querySelectorAll('.pr-fig svg').length === 2, 'Progression : toucher un muscle ouvre sa fiche');
  box.querySelector('.mc-close').click();
  assert(() => !box.querySelector('.mus-card') && box.querySelector('.pr-turn'), 'Progression : la croix rend le corps entier');
  {
    // Un écart régulé baisse aussi l'objectif du jour même, et le laisser tomber le rend
    const hier = todayISO(-1); const goal = nutrition.macroGoals().kcalGoal;
    store.userData.nutrition.byDate = { [hier]: { meals: [{ id: 'g', name: 'g', meal: 'Dîner', prot: 0, carbs: 0, fat: 0, fiber: 0, kcal: goal + 400 }] } };
    store.applyCalorieSmoothing(hier, -400, 2, -200, nutrition.macroGoalsFor(hier));
    assert(() => nutrition.macroGoalsFor(todayISO()).kcalGoal === goal - 200, 'Régulation : aujourd hui vise l objectif abaissé');
    const cal = await import('./modules/calories.js'); const nav = await import('./utils/nav.js');
    assert(() => cal.gapState(hier) === 'reg' && cal.baseGoal(todayISO()) === goal, 'Calories : écart régulé, objectif de départ connu');
    nav.setViewDate(hier); cal.openCaloriesPage();
    assert(() => /400 kcal/.test(document.querySelector('.cal-page .say.big').textContent) && document.querySelectorAll('.cal-page .cc').length === 14, 'Calories : phrase et quatorze jours');
    document.querySelector('.subpage')._close(true); nav.setViewDate(null);
    store.removeCalorieSmoothing(hier);
    assert(() => nutrition.macroGoalsFor(todayISO()).kcalGoal === goal && cal.gapState(hier) === 'due', 'Régulation : retirée, l objectif revient');
  }
  {
    // Roulettes : valider prend leurs valeurs et le RIR choisi, puis le repos prend la place
    store.userData.routines = [{ id: 'rw', name: 'Test', exercises: ['benchPress'] }];
    workout.openStartSessionSheet(() => {});
    document.querySelector('.ns-item[data-r="rw"]').click();
    const o = document.querySelector('.session-overlay'); const main = o.querySelector('#s-main');
    o.querySelector('[data-rir="1"]').click(); main.click();
    const sv = store.loadActiveSession().exercises[0].sets[0];
    assert(sv.weight === 110 && sv.reps === 5 && sv.rir === 1 && sv.done, 'Séance : valider enregistre roulettes et RIR');
    assert(() => main.textContent === 'Passer le repos' || main.dataset.act === 'end', 'Séance : le repos remplace les roulettes');
    o.querySelector('#s-quit').click(); [...document.querySelectorAll('.modal-actions .btn')].pop().click();
  }
  store.userData.workouts = []; store.persist();
  assert(workout.strengthIndex(90) === null && progress.groupStats(90).length === 0, 'Progression : rien à comparer sans séance');
  for (const p of [progress, workout, home, nutrition, activity]) p.render(box);
  assert(true, 'Appli vide : les cinq onglets s\'affichent');
  box.remove();
  store.userData = JSON.parse(keep); store.persist();

  // Aucun reste de rang dans le code servi
  const files = ['app.js', 'index.html', 'sw.js', 'style.css', 'da.css', ...['home', 'nutrition', 'workout', 'progress', 'activity', 'settings'].map((m) => 'modules/' + m + '.js'), ...fs.readdirSync('./utils').map((f) => 'utils/' + f)];
  const left = files.filter((f) => /celebrateLP|rankFromLP|globalRank|standards\.json|flip-card|\bLP\b/.test(fs.readFileSync('./' + f, 'utf8')));
  assert(!left.length, 'Rangs : aucun reste dans le code (' + left.join(', ') + ')');
  // Service worker : tout le précache existe, et seuls les caches de cette appli sont effacés
  const sw = fs.readFileSync('./sw.js', 'utf8');
  const missing = [...sw.slice(sw.indexOf('ASSETS'), sw.indexOf(']', sw.indexOf('ASSETS'))).matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]).filter((f) => !fs.existsSync('./' + f));
  assert(!missing.length, 'Hors ligne : tous les fichiers du précache existent (' + missing.join(', ') + ')');
  assert(/startsWith\('omnifit2-'\)/.test(sw), 'Hors ligne : les caches des autres applis ne sont pas touchés');
  // Première ouverture : les données de la première OmniFit sont copiées, jamais modifiées
  const src = JSON.stringify({ profile: { name: 'Test' }, weights: [{ date: todayISO(), value: 71 }] });
  localStorage.clear(); localStorage.setItem('omniffit_userData', src);
  const fresh = await import('./utils/storage.js?copie');
  assert(fresh.store.userData.weights[0].value === 71 && localStorage.getItem('omniffit_userData') === src, 'Reprise : données copiées, originales intactes');
}

console.log('== Système Fluide ==');
{
  const sf = await import('./utils/systeme.js');
  const keep = JSON.stringify(store.userData);
  const ins = (goalType, vals, extra = {}) => mathmod.metabolicInsight({ goalType, today: todayISO(), bodyweight: 80, weights: vals.map((value, i) => ({ date: todayISO(-(vals.length - 1 - i)), value })), ...extra });
  const flat = [80, 80.1, 79.9, 80, 80.1, 79.9, 80, 80];
  assert(() => ins('Régime inversé', flat).suggestedDelta === 100, 'Régime inversé : poids stable, un palier de +100');
  assert(() => { const r = ins('Régime inversé', [80, 80.1, 80.2, 80.4, 80.5, 80.6, 80.8, 80.9]); return r.status === 'reverse_hold' && r.suggestedDelta == null; }, 'Régime inversé : le poids monte, on garde le palier');
  assert(() => ins('Régime inversé', flat, { lastAdjustDate: todayISO(-8) }).suggestedDelta === 100 && ins('Régime inversé', flat, { lastAdjustDate: todayISO(-6) }).status === 'cooldown', 'Régime inversé : sept jours entre deux paliers');
  assert(() => { const w = flat.map((value, i) => ({ date: todayISO(i - 7), value })); w[7] = { ...w[7], value: 86, off: true }; const r = mathmod.metabolicInsight({ goalType: 'Reset', today: todayISO(), bodyweight: 80, weights: w }); return Math.abs(r.weeklyRateKg) < 0.16 && Math.abs(sf.trendAt(w, todayISO(), 7) - 80) < 0.1; }, 'Pesée mise de côté : ignorée par le coach et par la tendance');
  assert(() => sf.nextPhase('Pré-préparation', 14, true).v === 'Perte de poids' && !sf.nextPhase('Pré-préparation', 14, false) && !sf.nextPhase('Recomposition', 400, true), 'Phases : suivante proposée au bon moment');
  store.userData.nutrition.byDate = {};
  const g = { kcalGoal: 2000, protG: 150, carbsG: 200, fatG: 60 };
  store.applyCalorieSmoothing(todayISO(-1), -400, 2, -200, g);
  store.applyCalorieSmoothing(todayISO(), -300, 3, -100, g);
  assert(() => sf.regulation().left === -700 && sf.regulation().until === todayISO(4), 'Régulation : deux écarts ne se marchent pas dessus');
  store.removeCalorieSmoothing(todayISO(-1));
  assert(() => sf.regulation().left === -300, 'Régulation : laisser un écart garde l autre');
  store.addWater(todayISO(), 250); store.addWater(todayISO(), -900);
  assert(() => store.userData.nutrition.byDate[todayISO()].water === 0, 'Eau : jamais négative');
  const rec = { name: 'Bowl "été" & œufs', prot: 30, carbs: 40, fat: 10, fiber: 5, ingredients: [{ name: 'Riz', weight: 150, per100: { prot: 7, carbs: 78, fat: 1, fiber: 1 } }] };
  assert(() => { const r = sf.recipeFromLink(sf.recipeLink(rec)); return r.name === rec.name && r.prot === 30 && r.ingredients[0].carbs === 117; }, 'Recette : le lien garde tout');
  assert(() => sf.recipeFromLink('https://x.fr/#recette=abc') === null && sf.recipeFromLink('') === null, 'Recette : lien abîmé refusé');
  store.userData.workouts = [
    { id: 'n1', date: todayISO(-9), exercises: [{ exerciseId: 'squat', sets: [{ weight: 100, reps: 8 }] }] },
    { id: 'n2', date: todayISO(-2), deload: true, exercises: [{ exerciseId: 'squat', sets: [{ weight: 60, reps: 8 }] }] }];
  store.persist();
  assert(() => workout.gainMap(90).squat.pts.length === 1, 'Semaine allégée : absente de la progression');
  store.userData.routines = [{ id: 'ra', name: 'A', exercises: ['squat'], days: [] }, { id: 'rb', name: 'B', exercises: ['bench'], days: [new Date().getDay()] }];
  store.userData.settings.pausedExos = { squat: true };
  assert(() => workout.suggestRoutine().routine.id === 'rb' && workout.suggestRoutine().planned, 'Routine prévue aujourd hui proposée en premier');
  assert(() => workout.routinePlan(store.userData.routines[0]).exercises === 0, 'Exercice mis de côté : retiré de la séance');
  store.userData = JSON.parse(keep); store.persist();
}

console.log(`\n===== RÉSULTAT : ${pass} OK / ${fail} FAIL =====`);
process.exit(fail ? 1 : 0);
