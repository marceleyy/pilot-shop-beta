/* =============================================================================
   PILOT-SHOP — etalonnage.js
   Étalonnage mensuel des thermomètres et des sondes (plan d'actions du
   pré-audit : « étalonnage non tracé », P1 critique). Chaque mois, chaque
   appareil passe le test du point de glace : plongé dans un mélange d'eau et
   de glace pilée, il doit lire 0 °C, à la tolérance près. Le test est archivé
   ici, avec qui, quand, la valeur lue et l'action si l'appareil est faux.

   Stockage : « etalonnage:AAAA-MM », une liste de tests en ajout seul (table
   checklists, aucune migration). Une ligne n'est jamais effacée : une erreur
   de saisie est marquée « supprime » par le manager, et reste lisible barrée.
   Test : { k, jour, at, appareil, valeur, conforme, action, par, id,
            supprime?: { par, at } }
   Qui a annulé tient DANS « supprime » : la fusion (unirListes) ne recopie
   d'un autre iPad que ce champ-là.
   « valeur » et non « lu » : la fusion des listes (unirListes, app.js) prend
   « lu » pour la case « message lu » et le remplacerait par true.

   Branché ailleurs : Ma journée et la Tour de contrôle (alerteEtalonnage),
   l'écran Frigos (ligneEtalonnageFrigos), l'écran Réception (carte ajoutée).
   Chargé après app.js et modules.js.
   ============================================================================= */

'use strict';

const ETALONNAGE = {
  prefixe: 'etalonnage:',
  tolerance: 0.5,          // °C autour de 0 : au-delà, l'appareil est faux
  plage: 5,                // au-delà de ±5 °C, une saisie demande confirmation
  appareilsDef: ['Sonde à piquer (réception)', 'Thermomètre de la chambre froide'],
  moisHistorique: 24
};

PAGES.etalonnage = { titre:'Étalonnage', sous:'Thermomètres et sondes, test du point de glace chaque mois' };
if (MENU_PLUS.equipe.indexOf('etalonnage') < 0) MENU_PLUS.equipe.push('etalonnage');
if (MENU_PLUS.manager.indexOf('etalonnage') < 0) {
  const i = MENU_PLUS.manager.indexOf('histo');
  MENU_PLUS.manager.splice(i >= 0 ? i : MENU_PLUS.manager.length, 0, 'etalonnage');
}

const etCle = mois => ETALONNAGE.prefixe + mois;
const etDeg = v => (v > 0 ? '+' : '') + String(v).replace('.', ',') + ' °C';
const etConforme = v => Math.abs(v) <= ETALONNAGE.tolerance + 1e-9;
/* Un même appareil s'écrit de plusieurs façons (accents, majuscules) : on
   compare une forme simplifiée, on affiche le dernier libellé saisi. */
const etNorm = a => String(a || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const etMoisPrec = mois => monthKey(addD(mois + '-01', -1));

async function etLire(mois) {
  const l = await DB.get(etCle(mois), []);
  return (Array.isArray(l) ? l : []).filter(t => t && !t.supprime);
}

/* Dernier test de chaque appareil (clé : nom simplifié), dans l'ordre de saisie. */
function etParAppareil(tests) {
  const d = {};
  tests.slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .forEach(t => { d[etNorm(t.appareil)] = t; });
  return d;
}

/* État du mois : fait quand au moins un appareil est testé, qu'aucun appareil
   testé le mois d'avant ne manque, et que le dernier test de chacun est
   conforme. Un appareil faux le mois d'avant et pas encore retesté reste
   faux : changer de mois ne le remet pas en service. */
async function etatEtalonnage(mois) {
  mois = mois || monthKey(today());
  const lus = await Promise.all([etLire(mois), etLire(etMoisPrec(mois))]);
  const tests = lus[0];
  const der = etParAppareil(tests), derPrec = etParAppareil(lus[1]);
  const pasRetestes = Object.keys(derPrec).filter(n => !der[n]);
  const faux = Object.keys(der).filter(n => !der[n].conforme).map(n => der[n].appareil)
    .concat(pasRetestes.filter(n => !derPrec[n].conforme).map(n => derPrec[n].appareil));
  const manquants = pasRetestes.filter(n => derPrec[n].conforme).map(n => derPrec[n].appareil);
  return { mois:mois, tests:tests, der:der, faux:faux, manquants:manquants,
           fait: tests.length > 0 && !faux.length && !manquants.length };
}

/* Ma journée et Tour de contrôle : même format que leurs autres alertes. */
async function alerteEtalonnage() {
  try {
    const e = await etatEtalonnage();
    if (e.faux.length) {
      return ['bad', e.faux.length + ' ' + accord(e.faux.length, 'appareil faux', 'appareils faux') + ' au point de glace',
        e.faux.join(', ') + ' : ne plus l’utiliser, le remplacer puis refaire le test.', 'etalonnage'];
    }
    if (!e.tests.length) {
      return ['warn', 'Étalonnage des thermomètres du mois à faire',
        'Aucun test du point de glace en ' + fmtM(today()) + '. Il en faut un par mois et par appareil.', 'etalonnage'];
    }
    if (e.manquants.length) {
      return ['warn', e.manquants.length + ' ' + accord(e.manquants.length, 'thermomètre', 'thermomètres') + ' à étalonner ce mois-ci',
        'Testés le mois dernier, pas encore en ' + fmtM(today()) + ' : ' + e.manquants.join(', ') + '.', 'etalonnage'];
    }
  } catch (x) { console.warn('Étalonnage indisponible', x); }
  return null;
}

/* Une ligne sous le relevé des Frigos (modules.js, V.temp). */
async function ligneEtalonnageFrigos() {
  let e;
  try { e = await etatEtalonnage(); } catch (x) { return ''; }
  const c = e.faux.length ? 'bad' : e.fait ? 'ok' : 'warn';
  const txt = e.faux.length ? 'Appareil faux : ' + e.faux.join(', ')
            : e.fait ? 'Fait en ' + fmtM(today())
            : e.manquants.length && e.tests.length ? 'Reste en ' + fmtM(today()) + ' : ' + e.manquants.join(', ')
            : 'À faire en ' + fmtM(today());
  return '<div class="alerte ' + c + '" style="margin-top:16px">' +
    '<div style="flex:1;min-width:0"><b>Étalonnage des thermomètres</b><p>' + esc(txt) + '</p></div>' +
    '<button type="button" class="btn clair sm" data-go-etal>Ouvrir</button></div>';
}
function brancherLigneEtalonnage() {
  $$('[data-go-etal]').forEach(b => b.onclick = () => rendre('etalonnage'));
}

/* Appareils proposés : ceux déjà testés (12 derniers mois), puis la liste d'usine. */
async function etAppareilsConnus() {
  const mois = [];
  for (let i = 0, m = monthKey(today()); i < 12; i++, m = etMoisPrec(m)) mois.push(m);
  /* En parallèle : douze lectures l'une après l'autre faisaient attendre la feuille. */
  const lus = await Promise.all(mois.map(etLire));
  const vus = [], cles = [];
  const ajouter = a => { const n = etNorm(a); if (n && cles.indexOf(n) < 0) { cles.push(n); vus.push(a); } };
  lus.forEach(l => l.slice().sort((a, b) => String(b.at).localeCompare(String(a.at))).forEach(t => ajouter(t.appareil)));
  ETALONNAGE.appareilsDef.forEach(ajouter);
  return vus;
}

let _etOuverture = false;
function formulaireEtalonnage(appareil, apres) {
  if (_etOuverture) return;
  _etOuverture = true;
  etAppareilsConnus().catch(() => ETALONNAGE.appareilsDef.slice()).then(connus => {
    _etOuverture = false;
    showSheet(
      '<h2 id="sheet-titre">Test du point de glace</h2>' +
      '<p class="sub">Glace pilée + un peu d’eau froide, mélanger, attendre 3 minutes. Sonde au centre, ' +
      'sans toucher le fond ni les bords, jusqu’à ce que la valeur ne bouge plus.</p>' +
      '<div class="champ"><label class="f" for="et-a">Appareil testé</label>' +
      '<input type="text" id="et-a" list="et-liste" maxlength="80" value="' + esc(appareil || '') + '" placeholder="Ex. Sonde à piquer (réception)">' +
      '<datalist id="et-liste">' + connus.map(a => '<option value="' + esc(a) + '">').join('') + '</datalist></div>' +
      '<div class="chips" style="margin-top:8px">' + connus.slice(0, 6).map((a, i) =>
        '<button type="button" class="chip" data-et-a="' + i + '">' + esc(a) + '</button>').join('') + '</div>' +
      '<div class="champ" style="margin-top:14px"><label class="f" for="et-v">Valeur lue (°C)</label>' +
      '<input type="number" step="0.1" id="et-v" inputmode="decimal" style="font-size:30px;text-align:center" placeholder="0,0"></div>' +
      '<div id="et-res"></div>' +
      '<div class="champ" id="et-act-z" hidden style="margin-top:14px"><label class="f" for="et-act">Action corrective (obligatoire)</label>' +
      '<textarea id="et-act" maxlength="300" placeholder="Ex. sonde retirée du service, ' +
      esc(typeof nomManager === 'function' ? nomManager() : 'le manager') + ' prévenu, sonde de rechange testée."></textarea></div>' +
      '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
      '<button class="btn menthe" id="et-ok">Enregistrer le test</button></div>');

    $$('[data-et-a]').forEach(b => b.onclick = () => { $('#et-a').value = connus[+b.dataset.etA]; });
    const lire = () => { const v = $('#et-v').value; return v === '' ? null : Math.round(num(v) * 10) / 10; };
    const montrer = () => {
      const lu = lire();
      if (lu === null) { $('#et-res').innerHTML = ''; $('#et-act-z').hidden = true; return; }
      const ok = etConforme(lu);
      $('#et-act-z').hidden = ok;
      $('#et-res').innerHTML = '<div class="alerte ' + (ok ? 'ok' : 'bad') + '" style="margin-top:14px"><div><b>' +
        (ok ? 'Conforme' : 'Hors tolérance') + '</b><p>Écart de ' + String(Math.abs(lu)).replace('.', ',') +
        ' °C pour une tolérance de ±' + String(ETALONNAGE.tolerance).replace('.', ',') + ' °C.' +
        (ok ? '' : ' Ne plus utiliser cet appareil pour les relevés.') + '</p></div></div>';
    };
    $('#et-v').oninput = montrer;

    let envoi = false;
    $('#et-ok').onclick = async () => {
      if (envoi) return;
      let app = $('#et-a').value.trim().replace(/\s+/g, ' ');
      /* Même appareil qu'un connu, autrement écrit : on garde le libellé connu. */
      app = connus.filter(a => etNorm(a) === etNorm(app))[0] || app;
      const lu = lire();
      if (!app) return toast('Indiquez l’appareil testé', 'erreur');
      if (lu === null || !isFinite(lu)) return toast('Saisissez la valeur lue', 'erreur');
      const bt = $('#et-ok');
      if (Math.abs(lu) > ETALONNAGE.plage && bt.dataset.confirme !== String(lu)) {
        bt.dataset.confirme = String(lu);
        bt.textContent = 'Confirmer ' + etDeg(lu);
        return toast(etDeg(lu) + ' dans de la glace fondante semble impossible : vérifiez, puis confirmez', 'erreur');
      }
      const ok = etConforme(lu);
      const action = ok ? '' : $('#et-act').value.trim();
      if (!ok && !action) { $('#et-act').focus(); return toast('Renseignez l’action corrective', 'erreur'); }
      envoi = true;
      const j = today();
      try {
        await DB.push(etCle(monthKey(j)), { k:uid(), jour:j, at:nowISO(), appareil:app, valeur:lu, conforme:ok,
          action:action, par:STATE.user.prenom, id:STATE.user.id });
      } catch (x) {
        envoi = false;
        console.warn('Étalonnage non enregistré', x);
        return toast('Test non enregistré : réessayez', 'erreur');
      }
      feed(ok ? 'ok' : 'bad', STATE.user.prenom + ' a étalonné « ' + app + ' » : ' + etDeg(lu) +
        (ok ? ', conforme' : ', hors tolérance'));
      closeSheet();
      toast(ok ? 'Test enregistré : conforme' : 'Test enregistré : appareil hors tolérance', ok ? undefined : 'erreur');
      if (apres) apres();
    };
  });
}

/* Manager : une saisie erronée est barrée, jamais effacée. */
function annulerTestEtalonnage(mois, k, apres) {
  confirmer('Annuler ce test ?', 'Il restera visible, barré, avec votre nom. Refaites le test si besoin.',
    'Annuler le test', async () => {
      const cle = etCle(mois);
      const l = await DB.get(cle, [], true);
      const t = (Array.isArray(l) ? l : []).filter(x => x && x.k === k)[0];
      if (!t) return toast('Test introuvable', 'erreur');
      t.supprime = { par:STATE.user.prenom, at:nowISO() };
      await DB.set(cle, l);
      toast('Test annulé');
      if (apres) apres();
    });
}

V.etalonnage = async function () {
  const moisAuj = monthKey(today());
  const e = await etatEtalonnage(moisAuj);
  const cles = (await DB.list(ETALONNAGE.prefixe)).filter(c => /^etalonnage:\d{4}-\d{2}$/.test(c))
    .sort().reverse().slice(0, ETALONNAGE.moisHistorique);
  if (cles.indexOf(etCle(moisAuj)) < 0) cles.unshift(etCle(moisAuj));
  DB.prelire(cles);
  const mois = [];
  for (const c of cles) {
    const l = await DB.get(c, []);
    mois.push({ m:c.slice(ETALONNAGE.prefixe.length),
                tests:(Array.isArray(l) ? l : []).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))) });
  }
  if (STATE.view !== 'etalonnage') return;
  const manager = STATE.user && STATE.user.role === 'manager';

  $('#vue-actions').innerHTML = '<button class="btn sm" id="et-new">Nouveau test</button>';

  const etatC = e.faux.length ? 'bad' : e.fait ? 'ok' : 'warn';
  const ligneTest = (t, m) =>
    '<div class="dl"' + (t.supprime ? ' style="text-decoration:line-through;opacity:.55"' : '') + '>' +
    '<span class="c1">' + esc(t.appareil) + '<span class="mini" style="display:block">' + esc(fmtDC(t.jour)) + ' à ' + esc(heure(t.at)) + ' · ' + esc(t.par) +
    (t.action ? ' · ' + esc(t.action) : '') +
    (t.supprime ? ' · annulé par ' + esc(t.supprime.par || '—') : '') + '</span></span>' +
    '<span class="c w num">' + esc(etDeg(t.valeur)) + '</span>' +
    '<span class="c ww">' + (t.supprime ? '' : pastille(t.conforme ? 'ok' : 'bad', t.conforme ? 'Conforme' : 'Faux')) +
    (manager && !t.supprime ? ' <button type="button" class="btn fantome sm" data-et-x="' + esc(m + '|' + t.k) + '" aria-label="Annuler ce test">✕</button>' : '') +
    '</span></div>';

  $('#page').innerHTML =
    carte('<div class="rang"><div style="flex:1;min-width:0"><h2>' + esc(fmtM(today())) + '</h2>' +
      '<div class="cs">' + (e.tests.length ? Object.keys(e.der).length + ' ' + accord(Object.keys(e.der).length, 'appareil testé', 'appareils testés') : 'Aucun test ce mois-ci') + '</div></div>' +
      pastille(etatC, e.faux.length ? 'Appareil faux' : e.fait ? 'Fait' : 'À faire') + '</div>' +
      (e.faux.length ? '<p class="mini" style="margin-top:8px"><b>Hors tolérance :</b> ' + esc(e.faux.join(', ')) + '. Remplacez l’appareil puis refaites le test.</p>' : '') +
      (e.manquants.length ? '<p class="mini" style="margin-top:8px">Testés le mois dernier, pas encore ce mois-ci : ' + esc(e.manquants.join(', ')) + '.</p>' : '') +
      '<div class="chips" style="margin-top:10px">' + e.manquants.map((a, i) =>
        '<button type="button" class="chip" data-et-m="' + i + '">Tester ' + esc(a) + '</button>').join('') + '</div>', etatC === 'ok' ? 'menthe' : etatC === 'bad' ? 'corail' : 'ambre') +

    carte(entete('🧊', 'Méthode du point de glace',
      'Glace pilée + un peu d’eau froide, mélanger, attendre 3 minutes. Plonger la sonde au centre, sans toucher ' +
      'le fond ni les bords. Lecture attendue : 0 °C, à ±' + String(ETALONNAGE.tolerance).replace('.', ',') +
      ' °C. Au-delà, l’appareil ne sert plus aux relevés tant qu’il n’est pas remplacé.')) +

    '<div class="entete"><h3>Registre</h3>' +
    '<button class="btn fantome sm pousse" id="et-csv">CSV</button>' +
    '<button class="btn fantome sm" id="et-pdf">PDF</button></div>' +
    (mois.some(x => x.tests.length)
      ? mois.filter(x => x.tests.length).map(x =>
          '<p class="f" style="margin:14px 0 6px"><b>' + esc(fmtM(x.m + '-01')) + '</b></p>' +
          '<div class="dense"><div class="dense-h"><span class="c1">Appareil</span><span class="c w">Lu</span><span class="c ww">Résultat</span></div>' +
          x.tests.map(t => ligneTest(t, x.m)).join('') + '</div>').join('')
      : vide('🌡️', 'Aucun test enregistré pour l’instant.'));

  const redessiner = () => rendre('etalonnage');
  $('#et-new').onclick = () => formulaireEtalonnage('', redessiner);
  $$('[data-et-m]').forEach(b => b.onclick = () => formulaireEtalonnage(e.manquants[+b.dataset.etM], redessiner));
  $$('[data-et-x]').forEach(b => b.onclick = () => {
    const p = b.dataset.etX.split('|');
    annulerTestEtalonnage(p[0], p[1], redessiner);
  });

  /* Export pour l'audit : toutes les lignes, annulées comprises (traçabilité). */
  const entetes = ['Date', 'Heure', 'Appareil', 'Valeur lue (°C)', 'Résultat', 'Action corrective', 'Par', 'Annulé'];
  const lignes = [];
  mois.forEach(x => x.tests.slice().reverse().forEach(t => lignes.push([fmtDC(t.jour) + '/' + t.jour.slice(0, 4), heure(t.at), t.appareil,
    String(t.valeur).replace('.', ','), t.conforme ? 'Conforme' : 'Hors tolérance', t.action || '', t.par || '',
    t.supprime ? 'Annulé par ' + (t.supprime.par || '—') : ''])));
  $('#et-csv').onclick = () => {
    if (!lignes.length) return toast('Aucun test à exporter', 'erreur');
    const q = x => { x = String(x == null ? '' : x);
                     if (/^[=+\-@\t\r]/.test(x) && !/^-[\d\s.,]+$/.test(x)) x = "'" + x;
                     return '"' + x.replace(/"/g, '""') + '"'; };
    const csv = [entetes.map(q).join(';')].concat(lignes.map(l => l.map(q).join(';'))).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type:'text/csv;charset=utf-8' }));
    a.download = 'pilot-shop-etalonnage-' + today() + '.csv';
    a.click();
    toast('Export CSV téléchargé');
  };
  $('#et-pdf').onclick = () => {
    if (!lignes.length) return toast('Aucun test à imprimer', 'erreur');
    $('#printview').innerHTML =
      '<div class="pv-h"><h1>Étalonnage des thermomètres · ' + esc(APP.nom) + '</h1>' +
      '<div>' + esc(APP.site) + ' · test du point de glace, tolérance ±' + String(ETALONNAGE.tolerance).replace('.', ',') + ' °C' +
      '<br>Édité le ' + new Date().toLocaleString(APP.locale) + ' par ' + esc(STATE.user.prenom) + '</div></div>' +
      '<table class="pv-histo"><thead><tr>' + entetes.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
      lignes.map(l => '<tr' + (l[4] !== 'Conforme' && !l[7] ? ' style="font-weight:700"' : '') + '>' +
        l.map(c => '<td>' + esc(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    toast('Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression');
    setTimeout(() => window.print(), 200);
  };
};

/* Réception : le relevé à réception se fait à la sonde, son étalonnage est
   rappelé sous le formulaire. */
const V_reception_avantEtalonnage = V.reception;
V.reception = async function () {
  await V_reception_avantEtalonnage.apply(this, arguments);
  if (STATE.view !== 'reception') return;
  const page = $('#page');
  if (!page || page.querySelector('[data-go-etal]')) return;
  const html = await ligneEtalonnageFrigos();
  if (!html || STATE.view !== 'reception' || page.querySelector('[data-go-etal]')) return;
  const premiere = page.querySelector('.card');
  const bloc = document.createElement('div');
  bloc.innerHTML = html;
  if (premiere && premiere.nextSibling) page.insertBefore(bloc, premiere.nextSibling); else page.appendChild(bloc);
  brancherLigneEtalonnage();
};
