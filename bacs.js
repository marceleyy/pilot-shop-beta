/* =============================================================================
   PILOT-SHOP — bacs.js
   Contrôle quotidien des bacs de glace, vitrine et armoire −13.
   Un bac jamais scanné n'existe pas dans l'application : aucune alerte de DLC
   ne peut le voir. Chaque jour à l'ouverture, l'équipe compte donc les bacs
   présents et les compare à la liste. L'étape « Contrôler les bacs » de Ma
   journée se constate : elle n'est faite qu'une fois ce contrôle validé.

   Stockage : « bacs:AAAA-MM », une liste en ajout seul (table checklists,
   aucune migration), réunie entre iPads comme « stock:m13: » (UNIR, app.js) :
     { k, at, t:'controle', jour, nv, nm, n, par, id }
         nv / nm : bacs comptés en vitrine et au −13 ; n : bacs trouvés ce jour
     { k, at, t:'bac', jour, lieu:'vitrine'|'m13', p:parfum, tl:taille,
       j:date de sortie du −20 ou '', l:lot, rempOuv, rempCle, rempMois, rempLot,
       direct, par, id }
         remp… : ligne de « lots: » que l'application avait pour ce parfum ;
         direct : bac du −13 noté aussitôt à l'armoire, rien à suivre ici
     { k, at, t:'sortie', r:k du bac, v:'enregistre'|'fini'|'jete'|'erreur', par, id }
   Un bac trouvé reste affiché, en rouge s'il est dépassé ou sans date, tant
   qu'il n'a pas de sortie.

   Chargé après app.js, modules.js et stock.js.
   ============================================================================= */

'use strict';

const BACS = { prefixe: 'bacs:', moisLus: 3, historique: 30 };

PAGES.bacs = { titre:'Contrôle des bacs', sous:'Vitrine et armoire −13, chaque jour' };
['equipe', 'manager'].forEach(r => {
  if (MENU_PLUS[r].indexOf('bacs') >= 0) return;
  const i = MENU_PLUS[r].indexOf('lots');
  MENU_PLUS[r].splice(i >= 0 ? i + 1 : MENU_PLUS[r].length, 0, 'bacs');
});

const bcCle = jour => BACS.prefixe + monthKey(jour || today());
const bcLieu = l => l === 'm13' ? 'à l’armoire −13' : 'en vitrine';
const bcDateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= today();

async function bcNoter(ev) {
  return DB.push(bcCle(), Object.assign(
    { k:uid(), at:nowISO(), par:STATE.user.prenom, id:STATE.user.id }, ev));
}

/* Journal des derniers mois : un bac trouvé le 31 reste suivi le 1er. */
async function bcJournal() {
  const cles = [];
  for (let i = 0, m = monthKey(today()); i < BACS.moisLus; i++, m = moisPrecedent(m)) cles.push(BACS.prefixe + m);
  const blocs = await Promise.all(cles.map(c => DB.get(c, [])));
  return [].concat(...blocs.map(l => Array.isArray(l) ? l : [])).filter(x => x && x.k);
}

/* Bacs trouvés en boutique et pas encore réglés. */
function bcTrouves(journal) {
  const sortis = new Set(journal.filter(x => x.t === 'sortie').map(x => x.r));
  const h = (DLC_RULES.gelato || DLC_RULES.defaut).h;
  return journal.filter(x => x.t === 'bac' && !x.direct && !sortis.has(x.k)).map(x => {
    const limite = x.j ? limiteDLC(x.j, h) : null;
    return Object.assign({}, x, { limite: limite ? isoOf(limite) : '',
                                  aJeter: !limite || limite.getTime() < Date.now() });
  });
}

/* Ceux à retirer de la vente (Ma journée, Tour de contrôle, pré-audit). */
async function bacsTrouvesAJeter() {
  return bcTrouves(await bcJournal()).filter(b => b.aJeter);
}

/* Ce que l'application croit en boutique, plus les bacs trouvés. */
async function bcEtat() {
  const [fifo, armoire, journal] = await Promise.all(
    [calculFIFO(monthKey(today()), 4), bacsArmoire(), bcJournal()]);
  return { vitrine: fifo.filter(f => f.type === 'g' || f.famille === 'glace')
             .sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
           armoire: armoire, trouves: bcTrouves(journal), journal: journal };
}

/* Dernier contrôle validé d'un jour, ou null (Ma journée). */
async function controleBacsDu(jour) {
  const l = await DB.get(bcCle(jour), []);
  return (Array.isArray(l) ? l : []).filter(x => x && x.t === 'controle' && x.jour === jour)
    .sort((a, b) => String(a.at).localeCompare(String(b.at))).pop() || null;
}

/* Ma journée et Tour de contrôle : même format que leurs autres alertes.
   seulementGrave : Ma journée a déjà l'étape dans sa liste. */
async function alerteBacs(seulementGrave) {
  try {
    const graves = await bacsTrouvesAJeter();
    if (graves.length) {
      return ['bad', graves.length + ' ' + accord(graves.length, 'bac trouvé dépassé ou sans date', 'bacs trouvés dépassés ou sans date'),
        graves.map(b => b.p + ' ' + bcLieu(b.lieu) + (b.j ? ' (sorti du −20 le ' + fmtDC(b.j) + ')' : ' (sans date)')).join(', ') +
        '. À retirer de la vente.', 'bacs'];
    }
    if (seulementGrave || !jourOuvert(today())) return null;
    const p = String(HORAIRES.ouverture || '09:30').split(':'), d = new Date();
    if (d.getHours() * 60 + d.getMinutes() < +p[0] * 60 + (+p[1] || 0) + 60) return null;
    if (!await controleBacsDu(today())) {
      return ['warn', 'Contrôle des bacs du jour à faire',
        'Personne n’a encore comparé la vitrine et l’armoire −13 avec l’application.', 'bacs'];
    }
  } catch (x) { console.warn('Contrôle des bacs indisponible', x); }
  return null;
}

/* Un seul enregistrement à la fois, et un message clair en cas d'échec. */
let _bcEnCours = false;
async function bcFaire(action) {
  if (_bcEnCours) return;
  _bcEnCours = true;
  try { await action(); }
  catch (e) { console.warn('Contrôle des bacs', e); toast('Enregistrement impossible, réessayez', 'erreur'); }
  finally { _bcEnCours = false; }
}

function bcDejaRegle(apres) {
  closeSheet();
  toast('La liste a changé sur un autre appareil : vérifiez-la', 'erreur');
  apres();
}
/* La ligne de la vitrine est-elle encore celle affichée ? */
async function bcToujoursLa(f) {
  return (await calculFIFO(monthKey(today()), 4)).some(x => x.cle === f.cle && x.lot === f.lot && x.ouv === f.ouv);
}
/* « Autre date » notée par erreur : le bac que l'application avait redevient
   ouvert, sauf si une autre ouverture a pris sa place. null plutôt que
   suppression : « lots: » est fusionné avec la copie du serveur. */
async function bcRemettre(t) {
  const cle = 'lots:' + t.rempMois, rec = await DB.get(cle, {}), v = rec[t.rempCle];
  if (!v || !v.jete || !v.fini || v.lot !== t.rempLot || v.ouv !== t.rempOuv) return;
  rec[t.rempCle] = Object.assign({}, v, { jete:null, jeteLot:null, jetePar:null, fini:false });
  await DB.set(cle, rec);
}

/* Écritures d'une même feuille : après un échec, le nouvel essai reprend à
   celle qui manque, sans refaire les autres. */
function bcEtapes() {
  const faites = {};
  const etape = async (nom, ecrire) => { if (!faites[nom]) { await ecrire(); faites[nom] = true; } };
  etape.faite = nom => !!faites[nom];
  return etape;
}

/* Bac vu en boutique et inconnu de l'application. pre : { lieu, parfum,
   remplace } quand on vient d'une ligne dont la date ne correspond pas. */
function bcAjouter(pre, apres) {
  pre = pre || {};
  const tailles = FOURNISSEUR.taillesCourantes || FOURNISSEUR.taillesBac || TAILLES_BAC;
  let lieu = pre.lieu || '', taille = FOURNISSEUR.tailleScan || FOURNISSEUR.tailleParDefaut, sansDate = false;
  const etape = bcEtapes();
  showSheet('<h2 id="sheet-titre">' + (pre.remplace ? 'Le bac n’a pas la même date' : 'Bac absent de la liste') + '</h2>' +
    '<p class="sub">Recopiez ce qui est écrit sur le bac.</p>' +
    (pre.remplace ? '' : '<div class="champ"><label class="f">Où est-il ?</label><div class="pastilles">' +
      [['vitrine', 'Vitrine'], ['m13', ARMOIRE.nom]].map(x => '<button type="button" class="pas' + (x[0] === lieu ? ' on' : '') +
        '" data-bc-lieu="' + x[0] + '">' + esc(x[1]) + '</button>').join('') + '</div></div>') +
    '<div class="champ" style="margin-top:14px"><label class="f" for="bc-p">Parfum</label><select id="bc-p"' + (pre.remplace ? ' disabled' : '') + '>' +
    '<option value="">— choisir —</option>' + PARFUMS.concat(pre.parfum && PARFUMS.indexOf(pre.parfum) < 0 ? [pre.parfum] : [])
      .map(p => '<option' + (p === pre.parfum ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="bc-j">Sorti du −20 le</label>' +
    '<input type="date" id="bc-j" max="' + today() + '">' +
    '<div class="pastilles" style="margin-top:8px"><button type="button" class="pas" id="bc-sans" aria-pressed="false">Aucune date sur le bac</button></div></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f">Taille du bac</label><div class="pastilles">' +
    tailles.map(t => '<button type="button" class="pas' + (num(t) === num(taille) ? ' on' : '') + '" data-bc-t="' + t + '">' + t + ' L</button>').join('') + '</div></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="bc-l">Numéro de lot (facultatif)</label>' +
    '<input type="text" id="bc-l" maxlength="40" autocapitalize="characters" spellcheck="false" placeholder="14001A"></div>' +
    '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
    '<button class="btn menthe" id="bc-ok">Ajouter ce bac</button></div>');

  const choisir = (sel, b) => $$(sel).forEach(x => x.classList.toggle('on', x === b));
  $$('[data-bc-lieu]').forEach(b => b.onclick = () => { lieu = b.dataset.bcLieu; choisir('[data-bc-lieu]', b); });
  $$('[data-bc-t]').forEach(b => b.onclick = () => { taille = b.dataset.bcT; choisir('[data-bc-t]', b); });
  const majSans = v => { sansDate = v; $('#bc-sans').classList.toggle('on', v); $('#bc-sans').setAttribute('aria-pressed', v); };
  $('#bc-sans').onclick = () => { majSans(!sansDate); if (sansDate) $('#bc-j').value = ''; };
  $('#bc-j').onchange = () => { if ($('#bc-j').value) majSans(false); };

  $('#bc-ok').onclick = () => bcFaire(async () => {
    const p = $('#bc-p').value, j = $('#bc-j').value, l = $('#bc-l').value.trim().toUpperCase();
    if (!lieu) return toast('Choisissez : vitrine ou armoire −13', 'erreur');
    if (!p) return toast('Choisissez le parfum', 'erreur');
    if (!sansDate && !bcDateOk(j)) return toast('Indiquez la date, ou « Aucune date sur le bac »', 'erreur');
    if (pre.remplace && j === pre.remplace.ouv) return toast('C’est la date déjà connue de l’application', 'erreur');
    if (pre.remplace && !await bcToujoursLa(pre.remplace)) return bcDejaRegle(apres);
    /* Au −13 avec une date : l'armoire sait le suivre, il y entre tout de suite. */
    const direct = lieu === 'm13' && !sansDate;
    if (direct) await etape('armoire', () => noterArmoire({ t:'entree', c:cleArticle('glace', p, taille), l:l, j:j }));
    await etape('bac', () => bcNoter({ t:'bac', jour:today(), lieu:lieu, p:p, tl:String(taille), j:sansDate ? '' : j, l:l,
                    rempOuv:pre.remplace ? pre.remplace.ouv : '', rempCle:pre.remplace ? pre.remplace.cle : '',
                    rempMois:pre.remplace ? pre.remplace.mois : '', rempLot:pre.remplace ? pre.remplace.lot : '',
                    direct:direct }));
    /* La liste portait un autre bac du même parfum : il n'est plus là. */
    if (pre.remplace) await retirerLotOuvert(pre.remplace, false, true);
    const perime = !sansDate && limiteDLC(j, (DLC_RULES.gelato || DLC_RULES.defaut).h).getTime() < Date.now();
    const quoi = 'Bac ' + p + ' trouvé ' + bcLieu(lieu) + ', inconnu de l’application' +
      (sansDate ? ', sans date' : ', sorti du −20 le ' + fmtDC(j) + (perime ? ', durée dépassée' : ''));
    feed(sansDate || perime ? 'bad' : 'warn', STATE.user.prenom + ' : ' + quoi).catch(() => {});
    if ((sansDate || perime) && typeof signalerManager === 'function' && STATE.user.role !== 'manager') {
      signalerManager('incident', 'bac:' + uid(), 'Bac de glace à jeter', quoi, 'bacs');
    }
    closeSheet();
    toast(sansDate || perime ? 'Bac ajouté : à retirer de la vente' : 'Bac ajouté', sansDate || perime ? 'erreur' : undefined);
    apres();
  });
}

/* Ligne de la vitrine que l'on ne voit pas, ou dont la date est fausse. */
function bcVitrine(f, apres) {
  showSheet('<h2 id="sheet-titre">' + esc(f.nom) + '</h2>' +
    '<p class="sub">Dans l’application : sorti du −20 le ' + esc(fmtDC(f.ouv)) + ' · lot ' + esc(f.lot) + '</p>' +
    '<div class="stack">' +
    '<button class="btn clair bloc" id="bc-fini">Le bac n’est plus là : il est fini</button>' +
    '<button class="btn corail bloc" id="bc-jete">' + (f.c === 'rouge' ? 'Le bac est jeté' : 'Le bac est abîmé : jeté') + '</button>' +
    '<button class="btn clair bloc" id="bc-date">Le bac est là, mais avec une autre date</button></div>' +
    '<div class="actions"><button class="btn clair" data-fermer>Annuler</button></div>');
  const etape = bcEtapes();
  const retirer = voulu => bcFaire(async () => {
    /* Perte déjà inscrite avant une panne : le bac reste jeté. */
    const perte = voulu || etape.faite('perte');
    if (!await bcToujoursLa(f)) return bcDejaRegle(apres);
    await retirerLotOuvert(f, perte, !perte, null, etape);
    closeSheet();
    apres();
  });
  $('#bc-fini').onclick = () => retirer(false);
  $('#bc-jete').onclick = () => retirer(true);
  $('#bc-date').onclick = () => bcAjouter({ lieu:'vitrine', parfum:f.nom, remplace:f }, apres);
}

/* Ligne de l'armoire −13 : montée en vitrine sans scan, jetée ou erreur. */
function bcArmoire(b, apres) {
  const a = litArticle(b.cle);
  retirerDeArmoire(b, apres, async () => {
    if (!(await bacsArmoire()).some(x => x.id === b.id)) return bcDejaRegle(apres);
    closeSheet();
    await confirmerOuverture({ lot:b.lot, parfum:a.parfum, volume:a.taille, familleDetectee:'glace', dest:'vitrine', orig:'m13', bacId:b.id });
    apres();
  });
}

/* Un bac trouvé en vitrine s'enregistre comme une ouverture normale (il sort
   du stock), sauf : date dépassée ou absente ; autre bac du même parfum déjà
   suivi, que l'ouverture effacerait ; bac plus ancien que celui que
   l'application avait, dont l'ouverture avait déjà été déduite. */
function bcPeutEnregistrer(t, vitrine) {
  return t.lieu === 'vitrine' && !t.aJeter && !(t.rempOuv && t.j <= t.rempOuv) &&
    !vitrine.some(f => f.nom === t.p);
}

function bcTrouve(t, vitrine, apres) {
  const peut = bcPeutEnregistrer(t, vitrine);
  showSheet('<h2 id="sheet-titre">' + esc(t.p) + '</h2>' +
    '<p class="sub">Trouvé ' + esc(bcLieu(t.lieu)) + ' le ' + esc(fmtDC(t.jour)) + ' par ' + esc(t.par) +
    (t.j ? ' · sorti du −20 le ' + esc(fmtDC(t.j)) : ' · sans date') + (t.l ? ' · lot ' + esc(t.l) : '') + '</p>' +
    (t.aJeter ? '<div class="alerte bad"><span class="ai">●</span><div><b>À jeter</b><p>' +
      (t.j ? 'Il a dépassé sa durée de vie.' : 'Sans date, on ne peut pas prouver qu’il est encore bon.') + '</p></div></div>' : '') +
    '<div class="stack" style="margin-top:14px">' +
    (peut ? '<button class="btn menthe bloc" id="bt-enr">Enregistrer l’ouverture</button>' : '') +
    '<button class="btn corail bloc" id="bt-jete">' + (t.aJeter ? 'Jeté' : 'Abîmé : jeté') + '</button>' +
    /* Au −13, un bac est encore au stock : il ne finit pas là. */
    (t.lieu === 'm13' ? '' : '<button class="btn clair bloc" id="bt-fini">Fini, pas jeté</button>') +
    '<button class="btn clair bloc" id="bt-err">Noté par erreur</button></div>' +
    '<p class="mini" style="margin-top:10px">' + (t.lieu === 'm13' ? 'Jeté : le bac sort du stock.'
      : 'Jeté ou fini : le stock ne change pas. Recomptez ce parfum si ce bac n’avait jamais été scanné.') + '</p>' +
    '<div class="actions"><button class="btn clair" data-fermer>Annuler</button></div>');
  const etape = bcEtapes();
  let choix = '';
  const sortir = voulu => bcFaire(async () => {
    /* Nouvel essai : la sortie déjà écrite décide, quel que soit le bouton. */
    const v = choix || voulu;
    /* Déjà réglé depuis un autre iPad : pas deux fois la même perte. */
    if (!etape.faite('sortie') && !bcTrouves(await bcJournal()).some(x => x.k === t.k)) return bcDejaRegle(apres);
    /* La sortie d'abord : un second essai ne compte pas la perte deux fois. */
    await etape('sortie', () => bcNoter({ t:'sortie', r:t.k, v:v }));
    choix = v;
    if (v === 'erreur' && t.rempCle) await bcRemettre(t);
    /* À l'armoire, le bac compte encore au stock : même sortie que
       retirerDeArmoire. En vitrine : registre des pertes, comme le Frigo. */
    if (v === 'jete' && t.lieu === 'm13') {
      await etape('perte', () => ajouterMouvement('perte', cleArticle('glace', t.p, t.tl), 1, { lot:t.l, motif:'armoire' }));
    } else if (v === 'jete') {
      await etape('perte', () => DB.push('pertes:' + today(), { id:uid(), produit:t.p + (t.l ? ' (lot ' + t.l + ')' : ''), nombre:1,
        litrage:num(t.tl) || FOURNISSEUR.tailleParDefaut, parUnite:true, motif:t.aJeter ? 'perime' : 'casse',
        par:STATE.user.prenom, employe:STATE.user.id, at:nowISO() }));
      await cumulerPertesMois(today());
    }
    feed(v === 'jete' ? 'warn' : 'ok', STATE.user.prenom + (v === 'jete' ? ' a jeté le bac ' : v === 'fini' ? ' a déclaré fini le bac '
      : ' a retiré (erreur de saisie) le bac ') + t.p + ' trouvé au contrôle').catch(() => {});
    closeSheet();
    apres();
  });
  if (peut) $('#bt-enr').onclick = () => bcFaire(async () => {
    /* Relu : réglé ailleurs, ou même parfum ouvert entre-temps, que cette
       ouverture effacerait du suivi. */
    const frais = await bcEtat();
    if (!frais.trouves.some(x => x.k === t.k) || !bcPeutEnregistrer(t, frais.vitrine)) return bcDejaRegle(apres);
    closeSheet();
    const ok = await confirmerOuverture({ lot:t.l, parfum:t.p, volume:t.tl, familleDetectee:'glace', ouv:t.j, dest:'vitrine' });
    if (ok) {
      const noter = () => bcNoter({ t:'sortie', r:t.k, v:'enregistre' });
      /* L'ouverture est faite : seule cette ligne se réessaie. */
      try { await noter().catch(noter); }
      catch (x) { toast('Ouverture enregistrée. Touchez la ligne « ajouté au contrôle », puis « Noté par erreur » pour la retirer.', 'erreur'); }
    }
    apres();
  });
  $('#bt-jete').onclick = () => sortir('jete');
  if ($('#bt-fini')) $('#bt-fini').onclick = () => sortir('fini');
  $('#bt-err').onclick = () => sortir('erreur');
}

/* Ce qui empêche de valider, ou '' : un bac à jeter encore là, ou un compte
   qui ne tombe pas juste. */
function bcBlocage(e, nv, nm) {
  const perimes = e.vitrine.filter(f => f.c === 'rouge').map(f => f.nom)
    .concat(e.armoire.filter(b => b.resteH < 0).map(b => litArticle(b.cle).parfum),
            e.trouves.filter(t => t.aJeter).map(t => t.p));
  if (perimes.length) return 'À retirer avant de valider : ' + perimes.join(', ');
  const ecart = (n, liste, lieu) => n === liste ? ''
    : n > liste ? lieu + ' : vous en voyez ' + (n - liste) + ' de plus que la liste. Ajoutez ' + (n - liste > 1 ? 'les bacs absents' : 'le bac absent') + ' de la liste.'
    : lieu + ' : vous en voyez ' + (liste - n) + ' de moins que la liste. Touchez celui que vous ne voyez pas.';
  const t = l => e.trouves.filter(x => x.lieu === l).length;
  return ecart(nv, e.vitrine.length + t('vitrine'), 'Vitrine') || ecart(nm, e.armoire.length + t('m13'), ARMOIRE.nom);
}

V.bacs = async function () {
  const e = await bcEtat();
  if (STATE.view !== 'bacs') return;
  const jour = today();
  const controles = e.journal.filter(x => x.t === 'controle').sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const fait = controles.filter(c => c.jour === jour)[0];
  const seuilH = seuilOrangeHeures((DLC_RULES.gelato || DLC_RULES.defaut).h);
  /* Nombres déjà tapés : gardés quand une correction redessine l'écran. */
  const saisi = V.bacs._n && V.bacs._n.jour === jour ? V.bacs._n : (V.bacs._n = { jour:jour, v:'', m:'' });

  const ligne = (type, i, nom, ouv, limite, resteH, lot, trouve) =>
    '<button type="button" class="lotl bacl" data-bc="' + type + '|' + i + '"><span class="invn">' + esc(nom) + '<small>' +
    esc([ouv ? 'sorti du −20 le ' + fmtDC(ouv) : 'sans date', lot ? 'lot ' + lot : '', trouve ? 'ajouté au contrôle' : ''].filter(Boolean).join(' · ')) +
    '</small></span><span class="invc">' +
    (resteH < 0 ? pastille('bad', 'À jeter') : pastille(resteH <= seuilH ? 'warn' : 'ok', 'Jusqu’au ' + fmtDC(limite))) +
    '</span></button>';
  const lignesTrouves = lieu => e.trouves.map((t, i) => t.lieu !== lieu ? ''
    : ligne('t', i, t.p, t.j, t.limite, t.aJeter ? -1 : Infinity, t.l, true)).join('');
  const zone = (lieu, titre, id, val, html) =>
    '<div class="entete" style="margin-top:22px"><h3>' + esc(titre) + '</h3></div>' +
    '<div class="champ"><label class="f" for="' + id + '">Bacs de glace que vous voyez</label>' +
    '<input type="number" id="' + id + '" inputmode="numeric" min="0" max="99" step="1" value="' + esc(val) + '" ' +
    'style="font-size:26px;text-align:center"></div>' +
    (html ? '<div class="stack" style="margin-top:12px">' + html + '</div>'
      : '<p class="cs" style="margin-top:12px">Aucun bac noté ' + esc(bcLieu(lieu)) + '.</p>');

  $('#vue-actions').innerHTML = '';
  $('#page').innerHTML =
    carte('<div class="rang"><div style="flex:1;min-width:0"><h2>Contrôle du jour</h2>' +
      '<div class="cs">' + (fait ? 'Fait par ' + esc(fait.par) + ' à ' + esc(heure(fait.at))
        : 'Comptez les bacs et comparez leur date avec la liste. Touchez un bac s’il n’est plus là ou si sa date est différente.') + '</div></div>' +
      pastille(fait ? 'ok' : 'warn', fait ? 'Fait' : 'À faire') + '</div>' +
      '<p class="mini" style="margin-top:8px">Un bac sorti du −20 n’y retourne jamais.</p>', 'solide') +
    zone('vitrine', 'Vitrine', 'bc-nv', saisi.v,
      e.vitrine.map((f, i) => ligne('v', i, f.nom, f.ouv, f.limite, f.resteH, f.lot)).join('') + lignesTrouves('vitrine')) +
    zone('m13', ARMOIRE.nom, 'bc-nm', saisi.m,
      e.armoire.map((b, i) => ligne('a', i, litArticle(b.cle).parfum || libelleArticle(b.cle), b.jour, b.limite, b.resteH, b.lot)).join('') + lignesTrouves('m13')) +
    '<button type="button" class="btn clair bloc" id="bc-plus" style="margin-top:18px">Ajouter un bac absent de la liste</button>' +
    '<button type="button" class="btn menthe bloc xl" id="bc-val" style="margin-top:10px">' +
    (fait ? 'Valider un nouveau contrôle' : 'Tout correspond, valider') + '</button>' +
    '<div id="bc-msg" role="status"></div>' +
    (controles.length ? '<div class="entete" style="margin-top:26px"><h3>Derniers contrôles</h3></div><div class="stack">' +
      controles.slice(0, BACS.historique).map(c => '<div class="lotl"><span class="invn">' + esc(fmtD(c.jour)) + '<small>' +
        esc(c.par + ' à ' + heure(c.at)) + '</small></span><span class="invc">' + num(c.nv) + ' en vitrine · ' + num(c.nm) + ' au −13' +
        (c.n ? '<br>' + num(c.n) + ' ' + accord(num(c.n), 'bac trouvé', 'bacs trouvés') : '') + '</span></div>').join('') + '</div>' : '');

  const redessiner = () => { if (STATE.view === 'bacs') rendre('bacs'); };
  $('#bc-nv').oninput = () => { saisi.v = $('#bc-nv').value; };
  $('#bc-nm').oninput = () => { saisi.m = $('#bc-nm').value; };
  $('#bc-plus').onclick = () => bcAjouter(null, redessiner);
  $$('[data-bc]').forEach(b => b.onclick = () => {
    const [type, i] = b.dataset.bc.split('|');
    if (type === 'v') bcVitrine(e.vitrine[+i], redessiner);
    else if (type === 'a') bcArmoire(e.armoire[+i], redessiner);
    else bcTrouve(e.trouves[+i], e.vitrine, redessiner);
  });
  $('#bc-val').onclick = () => bcFaire(async () => {
    const lire = v => /^\d{1,2}$/.test(String(v).trim()) ? +v : null;
    const nv = lire(saisi.v), nm = lire(saisi.m);
    const dire = t => { $('#bc-msg').innerHTML = '<div class="alerte bad" style="margin-top:12px"><span class="ai">●</span><div><p>' + esc(t) + '</p></div></div>'; };
    if (nv === null || nm === null) return dire('Tapez le nombre de bacs vus en vitrine et au −13 (0 si aucun).');
    /* Relu juste avant : un autre iPad a pu scanner un bac entre-temps. */
    const frais = await bcEtat();
    const signature = x => JSON.stringify([x.vitrine.map(f => [f.cle, f.ouv, f.lot]), x.armoire.map(b => b.id), x.trouves.map(t => t.k)]);
    if (signature(frais) !== signature(e)) {
      toast('La liste vient de changer : vérifiez-la, puis validez', 'erreur');
      return redessiner();
    }
    const bloque = bcBlocage(frais, nv, nm);
    if (bloque) return dire(bloque);
    const erreurs = new Set(frais.journal.filter(x => x.t === 'sortie' && x.v === 'erreur').map(x => x.r));
    const n = frais.journal.filter(x => x.t === 'bac' && x.jour === jour && !erreurs.has(x.k)).length;
    await bcNoter({ t:'controle', jour:jour, nv:nv, nm:nm, n:n });
    V.bacs._n = null;
    feed('ok', STATE.user.prenom + ' a contrôlé les bacs : ' + nv + ' en vitrine, ' + nm + ' au −13').catch(() => {});
    toast('Contrôle des bacs validé');
    redessiner();
  });
};
