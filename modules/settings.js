// OmniFit : réglages, dans un panneau ouvert depuis l'accueil
import { store, parseStepsPayload } from '../utils/storage.js';
import { PHASES } from '../utils/systeme.js';
import { harrisBenedict } from '../utils/math.js';
import { el, esc, icons, openModal, openSheet, toast, confirmModal, fmtNum, fmtDateFull } from '../utils/ui.js';
import { backfillNutritionGoals, freezePastGoals } from './nutrition.js';

const VERSION = '2.0';

// 120 → « 2 min », 105 → « 1 min 45 »
const fmtRest = (s) => `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}` : ''}`;

function toggleRow(label, key, sub = '') {
  const s = store.userData.settings;
  const row = el(`<div class="settings-row">
    <div><div class="row-label">${label}</div>${sub ? `<div class="row-sub">${sub}</div>` : ''}</div>
    <label class="switch"><input type="checkbox" ${s[key] ? 'checked' : ''}><span class="slider"></span></label>
  </div>`);
  row.querySelector('input').addEventListener('change', (e) => {
    store.saveUserData({ settings: { [key]: e.target.checked } });
  });
  return row;
}

function applyCalorieAuto() {
  const u = store.userData;
  if (u.settings.calorieAuto) {
    // Le profil change → l'objectif auto change. On fige d'abord l'historique
    // pour qu'il garde l'objectif réellement en vigueur jusqu'à maintenant.
    freezePastGoals();
    store.saveUserData({ settings: { calorieGoal: harrisBenedict(u.profile, u.goal.type) } });
  }
}

// welcome : premier lancement. Champs vides (les valeurs par défaut en gris) et
// choix de la phase, pour que les calories partent d'un vrai profil.
export function openProfileModal(rerender, welcome = false) {
  const p = store.userData.profile;
  const val = (v) => (welcome ? `placeholder="${v}"` : `value="${v}"`);
  if (welcome) store.persist(); // ne se représente pas au lancement suivant
  const form = el(`<div class="field-stack">
    ${welcome ? `<p class="confirm-text">Quelques repères pour calculer tes calories. Tout se modifie ensuite dans Réglages.</p>
    <button type="button" class="btn btn-secondary btn-block" style="margin:14px 0 18px" id="p-import">${icons.upload} J'ai une sauvegarde OmniFit</button>
    <input type="file" id="p-file" accept="application/json" hidden>` : ''}
    <label class="field"><span>Nom</span><input id="p-name" type="text" value="${esc(p.name)}"></label>
    <label class="field"><span>Âge</span><input id="p-age" type="number" inputmode="numeric" min="10" max="100" ${val(p.age)}></label>
    <label class="field"><span>Sexe</span>
      <select id="p-sex">${['M', 'F', 'Autre'].map((x) => `<option ${x === p.sex ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label class="field"><span>Poids initial (kg)</span><input id="p-weight" type="number" inputmode="decimal" step="0.1" ${val(p.weight)}></label>
    <label class="field"><span>Taille (cm)</span><input id="p-height" type="number" inputmode="numeric" ${val(p.height)}></label>
    ${welcome ? `<label class="field"><span>Objectif</span>
      <select id="p-goal">${PHASES.map(({ v, t }) => `<option value="${v}" ${v === store.userData.goal.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
  </div>`);
  const modal = openModal({
    title: welcome ? 'Bienvenue' : 'Profil',
    content: form,
    actions: [
      { label: welcome ? 'Plus tard' : 'Annuler' },
      {
        label: 'Enregistrer', variant: 'btn-primary',
        onClick: (body) => {
          store.saveUserData({ profile: {
            name: body.querySelector('#p-name').value.trim(),
            age: parseInt(body.querySelector('#p-age').value, 10) || p.age,
            sex: body.querySelector('#p-sex').value,
            weight: parseFloat(body.querySelector('#p-weight').value) || p.weight,
            height: parseInt(body.querySelector('#p-height').value, 10) || p.height,
          } });
          if (welcome) store.saveUserData({ goal: { type: body.querySelector('#p-goal').value } });
          applyCalorieAuto();
          rerender();
        },
      },
    ],
  });
  if (!welcome) return;
  const file = form.querySelector('#p-file');
  form.querySelector('#p-import').addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    if (file.files[0]) readImport(file.files[0], () => { modal.close(); rerender(); });
    file.value = '';
  });
}

// Une sauvegarde d'OmniFit ou d'OmniFit 2 : même format
function readImport(file, done) {
  const reader = new FileReader();
  reader.onload = () => {
    let data = null;
    try { data = JSON.parse(reader.result); } catch (_) { /* traité juste après */ }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { toast('Fichier illisible', 'error'); return; }
    const run = (mode) => { store.importJSON(data, mode); backfillNutritionGoals(); applyTheme(); toast('Données importées', 'success'); done(); };
    openModal({
      title: 'Importer',
      content: '<p class="confirm-text">Fusionner avec les données existantes, ou tout écraser ?</p>',
      actions: [
        { label: 'Fusionner', variant: 'btn-secondary', onClick: () => run('merge') },
        { label: 'Écraser', variant: 'btn-danger', onClick: () => run('overwrite') },
      ],
    });
  };
  reader.readAsText(file);
}

export function openSettings(onClose) {
  const host = el('<div class="settings"></div>');
  render(host);
  openSheet({ title: 'Réglages', content: host, onClose });
}

export function render(container) {
  const rerender = () => render(container);
  const u = store.userData;
  const s = u.settings;
  const sizeKB = (store.getStorageSize() / 1024).toFixed(0);

  container.innerHTML = '';
  const root = el(`<div>
    <!-- 1. PROFIL -->
    <div class="card settings-section">
      <div class="card-row row-tap">
        <div style="display:flex;align-items:center;gap:12px">
          <div>
            <h3 style="margin:0">${u.profile.name ? esc(u.profile.name) : 'Profil'}</h3>
            <div class="muted">${u.profile.age} ans, ${fmtNum(u.profile.weight)} kg, ${u.profile.height} cm</div>
          </div>
        </div>
        <button class="icon-btn" id="btn-edit-profile" aria-label="Modifier">${icons.edit}</button>
      </div>
    </div>

    <!-- 3. ENTRAÎNEMENT -->
    <div class="card settings-section">
      <h3>Entraînement</h3>
      <div class="settings-row" style="flex-direction:column;align-items:stretch">
        <div class="card-row"><span class="row-label">Repos par défaut</span><span class="num" id="rest-val" >${fmtRest(s.restTimerDefault)}</span></div>
        <input id="set-rest" type="range" min="60" max="300" step="15" value="${s.restTimerDefault}">
      </div>
    </div>

    <!-- 4. ACTIVITÉ -->
    <div class="card settings-section">
      <h3>Activité</h3>
      <div class="settings-row row-tap">
        <span class="row-label">Pas depuis Santé</span>
        <button class="btn btn-secondary btn-sm" id="btn-health-sync" aria-label="Récupérer les pas">${icons.steps}</button>
      </div>
    </div>


    <!-- 5. INTERFACE -->
    <div class="card settings-section">
      <h3>Interface</h3>
      <div class="settings-row">
        <span class="row-label">Couleur</span>
        <div class="segment" style="max-width:230px" id="seg-palette">
          <button data-v="dark" class="${(s.palette || 'dark') === 'dark' ? 'active' : ''}">Sombre</button>
          <button data-v="light" class="${s.palette === 'light' ? 'active' : ''}">Clair</button>
        </div>
      </div>
      <div id="rows-interface"></div>
    </div>

    <!-- 6. DONNÉES -->
    <div class="card settings-section">
      <h3>Données</h3>
      <div class="settings-row"><span class="row-label">Place utilisée</span><span class="num">${fmtNum(sizeKB)} Ko</span></div>
      <div class="settings-row row-tap">
        <div><div class="row-label">Exporter mes données</div><div class="row-sub">${s.lastExport ? `Dernier : ${fmtDateFull(s.lastExport)}` : 'Aucun export pour le moment'}</div></div>
        <button class="btn btn-secondary btn-sm" id="btn-export" aria-label="Exporter">${icons.download}</button>
      </div>
      <div class="settings-row row-tap">
        <span class="row-label">Importer des données</span>
        <button class="btn btn-secondary btn-sm" id="btn-import" aria-label="Importer">${icons.upload}</button>
        <input type="file" id="import-file" accept="application/json" style="display:none">
      </div>
      <div class="settings-row">
        <span class="row-label">Effacer l'historique</span>
        <button class="btn btn-secondary btn-sm" id="btn-clear-history">Effacer</button>
      </div>
      <div class="settings-row">
        <div><div class="row-label" style="color:var(--danger)">Tout supprimer</div></div>
        <button class="btn btn-danger btn-sm" id="btn-reset">Supprimer</button>
      </div>
    </div>

    <!-- 7. À PROPOS -->
    <div class="card settings-section">
      <div class="settings-row"><div><div class="row-label">Système Fluide</div><div class="row-sub">Appli personnelle, non officielle. La méthode est celle de Lucas Gouiffes : <a href="https://www.systeme-fluide.com/" target="_blank" rel="noopener">site officiel</a></div></div><span class="num">v${VERSION}</span></div>
    </div>
  </div>`);
  container.appendChild(root);

  const rowsInt = root.querySelector('#rows-interface');
  rowsInt.appendChild(toggleRow('Son de fin de repos', 'restSound'));

  root.querySelector('#btn-edit-profile').addEventListener('click', () => openProfileModal(rerender));
  root.querySelector('#btn-health-sync').addEventListener('click', () => openHealthSyncModal());

  const bindRange = (id, valId, key, fmt = (v) => v, parse = parseFloat) => {
    const inp = root.querySelector(id);
    inp.addEventListener('input', () => { root.querySelector(valId).textContent = fmt(inp.value); });
    inp.addEventListener('change', () => { store.saveUserData({ settings: { [key]: parse(inp.value) } }); });
  };
  bindRange('#set-rest', '#rest-val', 'restTimerDefault', fmtRest, (v) => parseInt(v, 10));

  root.querySelector('#seg-palette').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    store.saveUserData({ settings: { palette: b.dataset.v } });
    applyTheme();
    rerender();
  });

  root.querySelector('#btn-export').addEventListener('click', () => openExportModal());

  const fileInput = root.querySelector('#import-file');
  root.querySelector('#btn-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const f = fileInput.files[0];
    if (!f) return;
    readImport(f, rerender);
    fileInput.value = '';
  });

  root.querySelector('#btn-clear-history').addEventListener('click', () => openClearHistoryModal(rerender));
  root.querySelector('#btn-reset').addEventListener('click', () => {
    confirmModal('Tout supprimer', 'Séances, repas, pesées, pas et réglages seront effacés pour de bon. Exporte tes données avant si tu veux les garder.', () => {
      store.resetAll();
      applyTheme();
      rerender();
    }, true);
  });
}

// Une seule forme d'interface ; seule la palette (sombre / claire) se choisit.
export function applyTheme() {
  const palette = store.userData.settings.palette || 'dark'; // 'dark' | 'light'
  document.body.classList.toggle('palette-light', palette === 'light');
  // La barre de statut iOS suit la palette (elle est opaque, cf. index.html).
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', palette === 'light' ? '#F3EFE7' : '#0C0C0B');
}

export function openExportModal() {
  const cats = [
    { key: 'weights', label: 'Poids' },
    { key: 'steps', label: 'Pas' },
    { key: 'nutrition', label: 'Nutrition' },
    { key: 'workouts', label: 'Entraînements' },
  ];
  const content = el(`<div>
    <div class="muted" style="font-size:0.78rem;margin-bottom:10px">Toujours inclus : réglages, profil, routines, recettes</div>
    <div class="field-stack">
      ${cats.map((c) => `<label class="settings-row" style="cursor:pointer">
        <span class="row-label">${c.label}</span>
        <input type="checkbox" class="exp-check" data-cat="${c.key}" checked style="width:20px;height:20px">
      </label>`).join('')}
    </div>
  </div>`);
  openModal({
    title: 'Export JSON',
    content,
    actions: [
      { label: 'Annuler' },
      {
        label: 'Exporter', variant: 'btn-primary',
        onClick: (body) => {
          const opts = {};
          body.querySelectorAll('.exp-check').forEach((cb) => { opts[cb.dataset.cat] = cb.checked; });
          if (!Object.values(opts).some(Boolean)) { toast('Coche au moins une catégorie', 'error'); return 'keep'; }
          store.exportJSONSelective(opts);
          toast('Export téléchargé', 'success');
        },
      },
    ],
  });
}

function openHealthSyncModal() {
  // URL de base de l'app (sans query ni hash).
  const base = window.location.origin + window.location.pathname;

  const content = el(`<div>
    <div class="muted" style="font-size:0.82rem;line-height:1.5;margin-bottom:14px">
      iOS n'autorise pas une app web à lire l'app Santé directement. On passe par un <b>raccourci iOS</b> qui lit tes pas des <b>7 derniers jours</b> et les transmet à OmniFit. Lancé une fois, il remplit la semaine ; via une automatisation quotidienne, il garde tout à jour.
    </div>

    <div class="hs-method">
      <div class="hs-method-h">Méthode A, app installée</div>
      <div class="muted" style="font-size:0.8rem;line-height:1.5;margin-bottom:10px">Le raccourci <b>copie</b> les 7 jours, tu les colles ici. C'est la méthode fiable pour l'app installée sur l'écran d'accueil.</div>
      <button class="btn btn-primary btn-block" id="hs-paste">${icons.copy} Coller les pas depuis le presse-papier</button>
      <div class="hs-steps" style="margin-top:12px">
        <div class="hs-step"><span class="hs-num">1</span><div>Raccourcis → <b>+</b>. Ajoute une action <b>Texte</b> vide (variable « Lignes »).</div></div>
        <div class="hs-step"><span class="hs-num">2</span><div><b>Répéter 7 fois</b> : calcule <b>Date = aujourd'hui − (Index−1) jours</b>, formate-la en <code>aaaa-MM-jj</code>, puis <b>« Rechercher des échantillons de Santé »</b> (Pas, <b>Somme</b>, filtré sur ce jour). Ajoute à « Lignes » le texte <code>[date]:[somme]</code>.</div></div>
        <div class="hs-step"><span class="hs-num">3</span><div>Après la boucle : <b>« Combiner le texte »</b> (Lignes, avec <b>nouvelles lignes</b>) → <b>« Copier dans le presse-papiers »</b>.</div></div>
        <div class="hs-step"><span class="hs-num">4</span><div>Lance-le, ouvre Système Fluide, touche le bouton ci-dessus. Automatise-le ensuite (Automatisation → Heure de la journée).</div></div>
      </div>
    </div>

    <div class="hs-method">
      <div class="hs-method-h">Méthode B, dans Safari</div>
      <div class="muted" style="font-size:0.8rem;line-height:1.5;margin-bottom:10px">Si tu ouvres Système Fluide dans Safari. Le raccourci ouvre cette adresse avec les 7 jours en paramètre (paires séparées par <code>;</code>).</div>
      <div class="hs-url">
        <div class="hs-url-label">Adresse à composer</div>
        <code id="hs-url-code">${base}?steps=</code><span style="color:var(--text-2)">‹Lignes, avec ; ›</span>
        <button class="btn btn-secondary btn-sm" id="hs-copy" style="margin-top:8px">${icons.copy} Copier l'adresse</button>
      </div>
      <div class="muted" style="font-size:0.76rem;margin-top:8px">Même boucle qu'en A, mais combine les paires avec <code>;</code> puis <b>« Ouvrir les URL »</b> sur <code>${base}?steps=</code>+‹Lignes›.</div>
    </div>

    <div class="muted" style="font-size:0.76rem;margin-top:4px;line-height:1.5">
      Format attendu : un <code>aaaa-MM-jj:pas</code> par ligne (méthode A) ou séparés par <code>;</code> (méthode B). Un simple nombre seul compte pour aujourd'hui. Chaque envoi <b>remplace</b> le total de chaque jour concerné (cohérent avec le cumul de Santé).
    </div>
  </div>`);

  openModal({ title: 'Pas depuis Santé', content, actions: [{ label: 'Fermer' }] });

  // Méthode A : lecture du presse-papier → enregistrement multi-jours
  content.querySelector('#hs-paste').addEventListener('click', async () => {
    let text = '';
    try { text = await navigator.clipboard.readText(); }
    catch (_) { toast('Presse-papier inaccessible. Autorise le collage ou utilise la méthode B.', 'error'); return; }
    const entries = parseStepsPayload(text);
    if (!entries.length) { toast('Aucune donnée de pas trouvée dans le presse-papier', 'error'); return; }
    for (const { date, count } of entries) store.addStepsLog(date, count);
    const n = entries.length;
    toast(n === 1 ? `${entries[0].count.toLocaleString('fr-FR')} pas enregistrés` : `${n} jours de pas importés`, 'success');
  });

  content.querySelector('#hs-copy').addEventListener('click', async () => {
    const url = `${base}?steps=`;
    try { await navigator.clipboard.writeText(url); toast('Adresse copiée', 'success'); }
    catch (_) {
      const code = content.querySelector('#hs-url-code');
      const range = document.createRange(); range.selectNodeContents(code);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
      toast('Copie manuelle : texte sélectionné', 'info');
    }
  });
}

function openClearHistoryModal(rerender) {
  const cats = [
    { key: 'workouts', label: 'Entraînement', sub: 'Séances enregistrées' },
    { key: 'nutrition', label: 'Nutrition', sub: 'Repas et objectifs figés' },
    { key: 'weights', label: 'Poids', sub: 'Historique de pesée' },
    { key: 'steps', label: 'Pas', sub: 'Compteur de pas quotidien' },
  ];
  const content = el(`<div>
    <div class="muted" style="font-size:0.78rem;margin-bottom:10px">Toujours conservés : réglages, profil, routines, recettes</div>
    <div class="field-stack">
      ${cats.map((c) => `<label class="settings-row" style="cursor:pointer">
        <div><div class="row-label">${c.label}</div><div class="row-sub">${c.sub}</div></div>
        <input type="checkbox" class="clr-check" data-cat="${c.key}" style="width:20px;height:20px">
      </label>`).join('')}
    </div>
  </div>`);
  openModal({
    title: 'Effacer l\'historique',
    content,
    actions: [
      { label: 'Annuler' },
      {
        label: 'Effacer', variant: 'btn-danger',
        onClick: (body) => {
          const opts = {};
          body.querySelectorAll('.clr-check').forEach((cb) => { if (cb.checked) opts[cb.dataset.cat] = true; });
          if (!Object.keys(opts).length) { toast('Coche au moins une catégorie', 'error'); return 'keep'; }
          const labels = cats.filter((c) => opts[c.key]).map((c) => c.label).join(', ');
          confirmModal('Confirmer', `Effacer définitivement : ${labels} ?`, () => {
            store.clearHistory(opts);
            toast('Historique effacé', 'success');
            rerender();
          }, true);
        },
      },
    ],
  });
}
