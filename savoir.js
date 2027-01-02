/* =============================================================================
   PILOT-SHOP — savoir.js
   La loupe : une recherche toujours à portée de main, en haut de chaque écran,
   dans la base de connaissances de la boutique (procédures, DLC, recettes,
   allergènes, check-lists) et dans les fiches de la Bibliothèque.

   Pas d'IA ici : la loupe cherche et montre le passage avec sa source. Elle ne
   répond jamais de mémoire ; si rien ne correspond, elle le dit.

   La base n'est PAS dans le code : le dépôt est public, et les supports de
   formation ne doivent pas l'être. Chaque entrée est un document
   « savoir:<id> » de la boutique, lu derrière la session de l'appareil, et
   gardé en local pour chercher hors ligne. Le manager ajoute, modifie ou
   importe des entrées (texte collé ou fichier .md / .txt découpé par titres).

   Entrée : { id, titre, categorie, texte, source, par, at, supprimee? }
   Questions restées sans réponse : « savoirmq:<jour> » { questions:[{q, at}] },
   sans nom ni prénom, effacées après 30 jours. Elles montrent au manager ce
   qui manque dans la base.

   Chargé après app.js (ROUTES, PAGES, MENU_PLUS, DB, showSheet…).
   ============================================================================= */

'use strict';

ROUTES.push(['savoir:', 'reglages'], ['savoirmq:', 'reglages']);
PAGES.savoir = { titre:'Base de connaissances', sous:'Ce que la loupe sait retrouver' };
if (MENU_PLUS.manager.indexOf('savoir') < 0) MENU_PLUS.manager.push('savoir');
TRACES.loupe = 'M11 4a7 7 0 100 14 7 7 0 000-14zM20 20l-4.2-4.2';

const SAVOIR = {
  prefixe: 'savoir:',
  prefixeMq: 'savoirmq:',
  resultats: 20,
  joursMq: 30,
  texteMax: 20000,
  suggestions: ['Recettes', 'Boissons', 'DLC cake', 'kit allergène', 'Bactalim', 'chantilly', 'poids Classico', 'température livraison'],
  /* Mots qui ne disent rien de ce qu'on cherche. « dlc », « 0 », « 4 » restent. */
  vides: ('le la les l un une des du de d au aux a et ou en dans sur pour par avec sans ' +
    'est sont ce cet cette ces se sa son ses mon ma mes ton ta tes on il elle je tu nous vous ' +
    'que qui quoi quel quelle quels quelles comment combien quand faut doit dois peut ' +
    'y ne pas plus c j qu s t n m preparation preparer prepare faire fait').split(' ')
};

const svCle = id => SAVOIR.prefixe + id;
const svEstManager = () => !!(STATE.user && STATE.user.role === 'manager');

/* Minuscules, sans accents, sans ponctuation : « Crêpes » et « crepe » se
   trouvent. Les pluriels simples aussi (« cakes » → « cake »). */
function svNorm(s) {
  return String(s == null ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const svRacine = m => (m.length > 3 && /[sx]$/.test(m) ? m.slice(0, -1) : m);
/* Deux orthographes, un seul mot : « espresso » trouve les fiches
   « expresso », et l'inverse. Appliqué au texte comme à la question. */
const SV_ALIAS = { espresso:'expresso', ristreto:'ristretto', capuccino:'cappuccino', cappucino:'cappuccino',
  frappuccino:'frappe', duree:'dlc', conservation:'dlc' };
const svAlias = m => (Object.prototype.hasOwnProperty.call(SV_ALIAS, m) ? SV_ALIAS[m] : m);
function svMots(s) {
  /* Mot vide tel quel (« dans », « nous ») ou une fois au singulier
     (« préparations ») : écarté. */
  const vide = m => SAVOIR.vides.indexOf(m) >= 0;
  return svNorm(s).split(' ').filter(m => m && !vide(m) && !vide(svRacine(m))).map(svRacine).map(svAlias);
}

/* ---------------------------------------------------------------------------
   Lecture de la base
   ------------------------------------------------------------------------ */
async function lireSavoir() {
  /* Un lot de lecture : hors d'un dessin d'écran (la loupe s'ouvre depuis la
     barre), prelire() ne regroupe rien sans lui, et chaque entrée partait en
     requête séparée. */
  const n = DB.ouvrirLot();
  try {
    const cles = (await DB.list(SAVOIR.prefixe)).filter(k => k.indexOf(SAVOIR.prefixe) === 0);
    DB.prelire(cles);
    const l = await Promise.all(cles.map(k => DB.get(k, null)));
    return l.filter(e => e && e.id && e.titre && !e.supprimee);
  } finally { DB.fermerLot(n); }
}

/* Les fiches de la Bibliothèque (config.js) entrent dans la recherche telles
   quelles : rien à recopier, et une fiche corrigée l'est aussi dans la loupe. */
function svFiches() {
  return (typeof FICHES === 'undefined' ? [] : FICHES).map(f => ({
    id: 'fiche-' + f.id, fiche: f.id, titre: f.titre,
    recette: f.cat === 'Cafétéria' || /recette/i.test(f.titre),
    categorie: 'Bibliothèque · ' + f.cat, source: 'Fiche de la Bibliothèque',
    texte: [f.resume].concat(f.etapes || [],
      f.securite ? ['Sécurité : ' + f.securite] : [],
      f.validite ? ['Validité : ' + f.validite] : []).filter(Boolean).join('\n')
  }));
}

/* Une recette : fiche de la Cafétéria, fiche ou entrée dont le titre ou la
   catégorie parle de recette (« Recettes et poids » de la base importée). Le
   mot « recette » s'ajoute alors à sa catégorie : « recette cappuccino »
   trouve la fiche, et « recettes » seul les liste toutes. */
const svEstRecette = d => !!d.recette || /recett/.test(svNorm((d.categorie || '') + ' ' + (d.titre || '')));
/* Une boisson : fiche de la Cafétéria, ou titre qui nomme une boisson.
   « boissons » seul les liste toutes, comme « recettes ». */
const SV_BOISSONS = /\b(boisson|cafe|expresso|espresso|ristretto|americano|cappuccino|latte|macchiato|the|matcha|chocolat chaud|milkshake|shake|frappe|affogato|sorbet drink|smoothie|limonade)(?![a-z])/;
const svEstBoisson = d => !d.regle && ((d.fiche ? /Caf[ée]t[ée]ria/.test(d.categorie || '') : false) ||
  SV_BOISSONS.test(svNorm(d.titre).split(' ').map(svRacine).join(' ')));

/* Les durées de conservation de l'appli (DLC_RULES, config.js) entrent
   aussi dans la loupe : « café » trouve les recettes ET la durée du lait
   ouvert. Chaque règle porte en plus les produits ou boissons qui
   l'utilisent (SV_LIES), cherchés sans être affichés. */
const SV_LIES = {
  lait: 'café cappuccino latte macchiato matcha chocolat chaud milkshake affogato boisson',
  vegetal: 'lait avoine vegan café cappuccino latte matcha chocolat chaud milkshake boisson',
  chantilly: 'café latte chocolat chaud crêpe gaufre coupe milkshake gourmand',
  coulis: 'café latte gourmand crêpe gaufre coupe milkshake',
  coulis_ambiant: 'café latte gourmand crêpe gaufre coupe milkshake',
  coulis_seau: 'crêpe gaufre coupe',
  topping: 'café latte gourmand crêpe gaufre coupe milkshake croquant',
  matcha_poudre: 'thé latte boisson',
  matcha_concentre: 'thé latte boisson',
  chocolat_fontaine: 'chocolat chaud boisson',
  eau_minerale: 'boisson', eau_carafe: 'boisson',
  gelato: 'glace parfum affogato milkshake coupe', crepe: 'crêpe', crepe_negatif: 'crêpe'
};
const SV_ZONES = { positif:'au frigo 0/+4 °C', negatif:'à −13 °C', ambiant:'à température ambiante' };
function svDuree(h) {
  if (h % 24 || h < 72) return h + ' h';
  const j = h / 24;
  return j % 30 === 0 && j >= 60 ? (j / 30) + ' mois' : j + ' jours';
}
function svRegles() {
  if (typeof DLC_RULES === 'undefined') return [];
  return Object.keys(DLC_RULES).filter(k => k !== 'defaut' && DLC_RULES[k] && DLC_RULES[k].h).map(k => {
    const r = DLC_RULES[k];
    return {
      id: 'dlc-' + k, regle: k, titre: 'DLC : ' + r.label,
      categorie: 'Durées de conservation', source: 'Règles DLC de l’appli',
      lies: SV_LIES[k] || '',
      texte: 'Durée de conservation : ' + svDuree(r.h) + ', ' + (SV_ZONES[r.zone] || 'zone non précisée') + '.\n' +
        'Comptée depuis l’ouverture, la fabrication ou la sortie du congélateur, comme sur l’étiquette du frigo virtuel.'
    };
  });
}

/* Index préparé une fois par ouverture de la loupe. */
function svIndexer(docs) {
  return docs.map(d => ({
    d: d,
    t: svMots(d.titre),
    c: svMots((d.categorie || '') + ' ' + (d.source || '') + (svEstRecette(d) ? ' recette' : '') +
      (svEstBoisson(d) ? ' boisson' : '')),
    l: svMots(d.lies || ''),
    x: svMots(d.texte)
  }));
}

/* Un mot cherché de 4 lettres ou plus trouve aussi le début d'un mot
   (« allerg » → « allergene ») ; plus court, il doit être exact (« 4 », « dlc »,
   « kit »). */
/* Le féminin aussi : « chaude » trouve « chaud », « glacee » trouve « glace ». */
const svVa = (w, m) => w === m || (m.length >= 4 && w.indexOf(m) === 0) ||
  (w.length >= 4 && m.length === w.length + 1 && m.charAt(w.length) === 'e' && m.indexOf(w) === 0);
const svTouche = (m, mots) => mots.some(w => svVa(w, m));
const svCompte = (m, mots) => mots.reduce((n, w) => n + (svVa(w, m) ? 1 : 0), 0);

/* Mots-thèmes : seuls, ils listent tout le thème ; à côté d'autres mots, ils
   ne font que pousser le thème en tête (« recette crêpe » doit parler de
   crêpe, pas lister toutes les recettes). */
const svEstDlc = d => !!d.regle || /\b(dlc|duree|conservation)/.test(svNorm((d.categorie || '') + ' ' + (d.titre || '')));
const SV_THEMES = { recette: d => svEstRecette(d), boisson: d => svEstBoisson(d), dlc: d => svEstDlc(d) };
const svEstTheme = m => Object.prototype.hasOwnProperty.call(SV_THEMES, m);

function svChercher(index, q) {
  const mots = svMots(q).filter((m, i, a) => a.indexOf(m) === i);
  if (!mots.length) return { mots:[], liste:[] };
  const themes = mots.filter(svEstTheme);
  /* « recettes » ou « boissons » seul : tout le thème ; les deux : les
     recettes de boissons. Par
     ordre alphabétique, sans la limite de 12 résultats. Les « recettes CB »
     de la clôture de caisse ne sont pas des recettes. */
  if (themes.length === mots.length) {
    const parTitre = (a, b) => String(a.titre).localeCompare(String(b.titre), 'fr');
    return { mots:mots, liste:index.map(e => e.d)
      .filter(d => themes.every(m => SV_THEMES[m](d))).sort(parTitre).map(d => ({ d:d })) };
  }
  return { mots:mots, liste:svClasser(index, mots, mots.filter(m => !svEstTheme(m))).slice(0, SAVOIR.resultats) };
}

/* Au moins la moitié des mots comptés : « combien de temps tiramisu »
   trouve le tiramisu même si « temps » n'est pas écrit. */
function svClasser(index, mots, comptes) {
  const exige = Math.max(1, Math.ceil(comptes.length / 2));
  /* Un mot rare pèse plus qu'un mot courant : dans « combien de temps
     tiramisu », c'est « tiramisu » qui compte, pas « temps ». */
  const touche = (m, e) => svTouche(m, e.t) || svTouche(m, e.c) || svTouche(m, e.x) || svTouche(m, e.l);
  const poids = {};
  mots.forEach(m => {
    const df = index.reduce((n, e) => n + (touche(m, e) ? 1 : 0), 0);
    poids[m] = Math.log(1 + index.length / (1 + df));
  });
  const liste = [];
  index.forEach(e => {
    let trouves = 0, couverture = 0, score = 0;
    mots.forEach(m => {
      /* Produit lié (SV_LIES) : trouvé, mais après les recettes qui le
         nomment. */
      const dansT = svTouche(m, e.t), dansC = svTouche(m, e.c), nX = Math.min(3, svCompte(m, e.x)),
        dansL = svTouche(m, e.l);
      if ((dansT || dansC || nX || dansL) && comptes.indexOf(m) >= 0) { trouves++; couverture += poids[m]; }
      score += poids[m] * ((dansT ? 6 : 0) + (dansC ? 2 : 0) + nX + (dansL ? 0.5 : 0));
    });
    if (trouves >= exige) liste.push({ d:e.d, couverture:couverture, score:score });
  });
  /* Le score compte d'abord le titre : « DLC cake au frais » met la fiche
     Cakes avant une entrée qui contient « frais » dans son texte. */
  liste.sort((a, b) => (b.score - a.score) || (b.couverture - a.couverture) ||
    String(a.d.titre).localeCompare(String(b.d.titre), 'fr'));
  return liste;
}

/* Texte échappé, mots cherchés surlignés. On découpe le texte d'origine en
   mots et on compare chaque mot normalisé : le surlignage tombe juste même
   avec les accents. */
function svSurligner(texte, mots) {
  return String(texte || '').split(/(\s+)/).map(bout => {
    if (!bout.trim()) return esc(bout);
    const n = svNorm(bout).split(' ').filter(Boolean).map(svRacine).map(svAlias);
    const touche = mots.length && n.some(w => mots.some(m => svVa(w, m)));
    return touche ? '<mark>' + esc(bout) + '</mark>' : esc(bout);
  }).join('');
}

/* Extrait autour du premier mot trouvé dans le texte. */
function svExtrait(texte, mots) {
  const brut = String(texte || '').replace(/\s+/g, ' ').trim();
  const w = brut.split(' ');
  let i = w.findIndex(x => {
    const n = svNorm(x).split(' ').filter(Boolean).map(svRacine).map(svAlias);
    return n.some(y => mots.some(m => svVa(y, m)));
  });
  if (i < 0) i = 0;
  const debut = Math.max(0, i - 8), fin = Math.min(w.length, debut + 30);
  return (debut > 0 ? '… ' : '') + svSurligner(w.slice(debut, fin).join(' '), mots) + (fin < w.length ? ' …' : '');
}

/* ---------------------------------------------------------------------------
   Questions sans réponse : anonymes, une liste par jour, 30 jours.
   ------------------------------------------------------------------------ */
const _svDejaNote = {};
async function svNoterManque(q) {
  const t = String(q || '').trim().slice(0, 120);
  if (t.length < 3 || _svDejaNote[svNorm(t)]) return;
  _svDejaNote[svNorm(t)] = 1;
  /* Sans heure ni nom : le jour est dans la clé. Une heure exacte, croisée
     avec la pointeuse, dirait qui a posé la question. */
  try { await DB.patch(SAVOIR.prefixeMq + today(), {}, { questions:[{ q:t }] }); }
  catch (e) { /* une question non notée n'empêche rien */ }
}

/* Ménage des questions de plus de 30 jours, en base et sur l'iPad. Il part
   à chaque ouverture de la loupe (une fois par jour et par appareil) : une
   question n'est écrite que depuis la loupe, donc rien ne peut s'accumuler
   sans que le ménage passe. */
let _svPurgeLe = '';
async function svPurgerManques(cles) {
  _svPurgeLe = today();
  const limite = addD(today(), -SAVOIR.joursMq);
  cles = cles || (await DB.list(SAVOIR.prefixeMq)).filter(k => k.indexOf(SAVOIR.prefixeMq) === 0);
  const vieilles = cles.filter(k => k.slice(SAVOIR.prefixeMq.length) < limite);
  vieilles.forEach(k => DB.del(k));
  return cles.filter(k => vieilles.indexOf(k) < 0);
}

async function svLireManques() {
  const gardees = await svPurgerManques();
  DB.prelire(gardees);
  const docs = await Promise.all(gardees.map(k => DB.get(k, null)));
  const vus = {}, out = [];
  docs.forEach(d => (d && d.questions || []).forEach(x => {
    const n = svNorm(x.q);
    if (!n) return;
    if (vus[n]) { vus[n].n++; return; }
    vus[n] = { q:x.q, n:1 };
    out.push(vus[n]);
  }));
  return out.sort((a, b) => b.n - a.n);
}

/* ---------------------------------------------------------------------------
   La loupe
   ------------------------------------------------------------------------ */
let _svIndex = null;
/* Index gardé 5 minutes : « Retour » depuis une entrée ne relit pas tout.
   Remis à zéro à chaque écriture de ce module. */
let _svLuA = 0;

/* Catégorie affichée : celle de l'entrée, sans le « Bibliothèque · » des
   fiches (« Cafétéria » regroupe fiches et entrées de la base). */
/* Catégories voisines regroupées : la base importée et les fiches ne les
   nomment pas pareil (« Hygiène » / « Hygiène et nettoyage »). */
const SV_FAMILLES = [
  [/conservation|\bdlc\b|duree/, 'Durées de conservation'],
  [/hygiene|nettoyage/, 'Hygiène et nettoyage'],
  [/cafeteria|recette|boisson/, 'Recettes et boissons'],
  [/allergen/, 'Allergènes'],
  [/temperature|froid/, 'Températures et froid']
];
const svCategorie = d => {
  const c = String(d.categorie || 'Sans catégorie').replace(/^Biblioth[èe]que · /, '');
  const n = svNorm(c), f = SV_FAMILLES.filter(x => x[0].test(n))[0];
  return f ? f[1] : c;
};
function svCategories(index) {
  const n = {};
  (index || []).forEach(e => { const c = svCategorie(e.d); n[c] = (n[c] || 0) + 1; });
  return Object.keys(n).sort((a, b) => a.localeCompare(b, 'fr')).map(c => ({ nom:c, n:n[c] }));
}

async function ouvrirLoupe(qInitiale, catInitiale) {
  irSynchro();   // images des recettes (images-recettes.js), en arrière-plan
  let q = qInitiale || '';
  showSheet(
    '<h2 id="sheet-titre">Loupe</h2>' +
    '<p class="sub">Procédures, DLC, recettes, allergènes et fiches de la boutique.</p>' +
    '<div class="champ"><input type="search" id="sv-q" data-autofocus enterkeyhint="search" ' +
    'autocomplete="off" aria-label="Que cherchez-vous ?" placeholder="Ex. DLC cake au frais" value="' + esc(q) + '"></div>' +
    '<p class="mini" style="margin-top:-6px">Pas de nom de client ni de collègue : les recherches sans résultat sont gardées 30 jours, sans votre nom.</p>' +
    '<div id="sv-res" aria-live="polite"><div class="vide">Un instant…</div></div>' +
    '<div class="actions"><button class="btn clair" data-fermer>Fermer</button></div>');
  /* Fiches tout de suite, base de la boutique dès qu'elle est lue. */
  const fiches = svFiches().concat(svRegles());
  if (!_svIndex) { _svIndex = svIndexer(fiches); _svLuA = 0; }
  let derniere = null, cat = catInitiale || '';
  const afficher = () => {
    const zone = $('#sv-res');
    if (!zone) return;
    q = $('#sv-q') ? $('#sv-q').value : q;
    if (!svMots(q).length && !cat) {
      const cats = svCategories(_svIndex);
      zone.innerHTML =
        '<div class="entete"><h3>Catégories</h3></div><div class="chips">' +
        cats.map(c => '<button type="button" class="chip" data-sv-c="' + esc(c.nom) + '">' + esc(c.nom) +
          ' <span class="mini">' + c.n + '</span></button>').join('') + '</div>' +
        '<div class="entete"><h3>Exemples</h3></div><div class="chips">' +
        SAVOIR.suggestions.map(s => '<button type="button" class="chip" data-sv-s="' + esc(s) + '">' + esc(s) + '</button>').join('') +
        '</div>';
      $$('#sv-res [data-sv-s]').forEach(b => b.onclick = () => { $('#sv-q').value = b.dataset.svS; afficher(); });
      $$('#sv-res [data-sv-c]').forEach(b => b.onclick = () => { cat = b.dataset.svC; afficher(); });
      derniere = null;
      return;
    }
    const enCat = !!cat && !svMots(q).length;
    const r = enCat
      ? { mots:[], liste:_svIndex.map(e => e.d).filter(d => svCategorie(d) === cat)
          .sort((a, b) => String(a.titre).localeCompare(String(b.titre), 'fr')).map(d => ({ d:d })) }
      : svChercher(_svIndex, q);
    if (enCat && !r.liste.length && baseLue) { cat = ''; afficher(); return; }
    derniere = { q:q, n:r.liste.length };
    if (!r.liste.length) {
      zone.innerHTML =
        '<div class="alerte info" style="margin-top:6px"><span class="ai">•</span><div>' +
        '<b>Rien dans la base pour « ' + esc(q.trim()) + ' »</b>' +
        '<p>Essayez un autre mot, ou demandez à votre manager. Ne devinez pas une DLC ou un allergène.</p></div></div>' +
        (svEstManager() ? '<button class="btn menthe bloc" id="sv-aj" style="margin-top:12px">Ajouter cette info à la base</button>' : '');
      const aj = $('#sv-aj');
      if (aj) aj.onclick = () => ouvrirFormulaireSavoir({ titre:q.trim() }, () => ouvrirLoupe(q));
      return;
    }
    zone.innerHTML = (enCat ? '<div class="entete"><h3>' + esc(cat) + '</h3>' +
      '<button type="button" class="btn fantome" id="sv-cats">‹ Catégories</button></div>' : '') +
      '<div class="stack">' + r.liste.map((x, i) => { const vig = irVignette(x.d); return (
      '<button type="button" class="menu-item' + (vig ? ' ir-avec' : '') + '" data-sv-i="' + i + '" style="text-align:left">' + vig +
      '<span class="mi-tx"><span class="mi-t">' + svSurligner(x.d.titre, r.mots) + '</span>' +
      '<span class="mi-s">' + esc(x.d.categorie || 'Sans catégorie') + '</span>' +
      '<span class="mi-s" style="margin-top:4px">' + svExtrait(x.d.texte, r.mots) + '</span></span>' +
      '<span class="mi-fl">›</span></button>'); }).join('') + '</div>';
    if ($('#sv-cats')) $('#sv-cats').onclick = () => { cat = ''; afficher(); };
    const c0 = enCat ? cat : '';
    $$('#sv-res [data-sv-i]').forEach(b => b.onclick = () => {
      noterSiVide();
      svMontrer(r.liste[+b.dataset.svI].d, r.mots, () => ouvrirLoupe(q, c0));
    });
  };
  /* Une question sans réponse n'est notée qu'une fois la saisie finie
     (Entrée, sortie du champ ou fermeture), pas à chaque lettre. */
  /* Tant que la base n'est pas lue, l'index ne tient que les fiches : une
     question à laquelle la base répond serait notée à tort. */
  let baseLue = false;
  const noterSiVide = () => { if (baseLue && derniere && !derniere.n) svNoterManque(derniere.q); };
  let minuteur = null;
  const champ = $('#sv-q');
  champ.oninput = () => { cat = ''; clearTimeout(minuteur); minuteur = setTimeout(afficher, 120); };
  champ.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(minuteur); afficher(); noterSiVide(); champ.blur(); } };
  champ.onchange = noterSiVide;
  afficher();
  if (_svPurgeLe !== today()) svPurgerManques().catch(() => {});
  if (_svIndex && Date.now() - _svLuA < 5 * 60000) { baseLue = true; return; }
  try {
    const base = await lireSavoir();
    _svIndex = svIndexer(base.concat(fiches));
    _svLuA = Date.now();
  } catch (e) { /* hors ligne sans copie locale : les fiches suffisent */ }
  baseLue = true;
  if ($('#sv-q') === champ) afficher();
}

/* ---------------------------------------------------------------------------
   Mise en forme d'une fiche ou d'une entrée : la même pour la loupe, l'écran
   Base de connaissances et la Bibliothèque. Un bloc de texte se lisait mal
   au comptoir : on en tire un résumé, des étapes numérotées, des sections,
   des quantités en gras et des alertes en couleur.
   ------------------------------------------------------------------------ */

/* Quantités et durées à repérer d'un coup d'œil (10 jours, J+9, −13, 70 °C,
   0/+4, 5 ml, 2 × 50 g…), et mots qui interdisent. */
/* Fin de mot qui connaît les accents (\b ne les connaît pas : « 20 h »
   aurait été pris dans « 20 hébergements »). Lookahead seulement : un
   vieux Safari d'iPad ne lit pas les lookbehind. */
const SV_FIN = "(?![\\wÀ-ÿ’'])";
const SV_QTE = '(?:J\\+\\d+|0\\/\\+4|−\\d+(?:[.,]\\d+)?(?:\\s?°C)?|\\d+(?:[.,]\\d+)?(?:\\s?[×x]\\s?\\d+)?\\s?' +
  '(?:°C|%|jours?' + SV_FIN + '|heures?' + SV_FIN + '|(?:h|min(?:utes?)?)(?:\\s?\\d+(?:\\s?s)?)?' + SV_FIN +
  '|mois' + SV_FIN + '|semaines?' + SV_FIN + '|secondes?' + SV_FIN + '|s' + SV_FIN + '|kg' + SV_FIN + '|g' + SV_FIN +
  '|ml' + SV_FIN + '|cl' + SV_FIN + '|L' + SV_FIN + '|cm' + SV_FIN + '|mm' + SV_FIN + '))';
const SV_NON = '(?:[Nn]e\\s+jamais|[Jj]amais|JAMAIS|[Ii]nterdite?s?|INTERDITE?S?|[Oo]bligatoires?|[Cc]ritiques?|CRITIQUES?|KO)';
const svRegexForme = new RegExp('(' + SV_QTE + ')|(^|[^\\wÀ-ÿ])(' + SV_NON + ')' + SV_FIN, 'g');
const svRegexAlerte = new RegExp('(^|[^\\wÀ-ÿ])' + SV_NON + SV_FIN);

function svEnrichir(texte, mots) {
  const t = String(texte || ''), m = mots || [];
  let html = '', i = 0, r;
  svRegexForme.lastIndex = 0;
  while ((r = svRegexForme.exec(t))) {
    if (r[1]) {
      html += svSurligner(t.slice(i, r.index), m) + '<b class="fx-q">' + svSurligner(r[1], m) + '</b>';
    } else {
      const debut = r.index + r[2].length;
      html += svSurligner(t.slice(i, debut), m) + '<b class="fx-non">' + svSurligner(r[3], m) + '</b>';
    }
    i = svRegexForme.lastIndex;
    if (r[0] === '') svRegexForme.lastIndex++;
  }
  return html + svSurligner(t.slice(i), m);
}

/* « Rose : contact avec les aliments » → libellé en gras, puis le reste. */
const svRegexCle = /^([^:]{1,42}?)\s:\s+(.+)$/;
function svLigneHtml(l, mots) {
  const k = svRegexCle.exec(l);
  return k ? '<b>' + svEnrichir(k[1], mots) + '</b> : ' + svEnrichir(k[2], mots) : svEnrichir(l, mots);
}

/* Plusieurs « clé : valeur » collées dans une phrase : une par ligne. */
function svDeplier(lignes) {
  const out = [];
  lignes.forEach(l => {
    if ((l.match(/\s:\s/g) || []).length >= 2) {
      /* Sans lookbehind : les iPad sous un vieux Safari ne le lisent pas. */
      const morceaux = l.split(/\.\s+(?=[A-ZÀ-Ý0-9−])/);
      morceaux.forEach((x, i) => { x = x.trim(); if (x) out.push(i < morceaux.length - 1 ? x + '.' : x); });
    } else out.push(l);
  });
  return out;
}

const svBoite = (cls, icone, titre, corps) =>
  '<div class="alerte ' + cls + ' fx-boite"><span class="ai" aria-hidden="true">' + icone + '</span><div>' +
  (titre ? '<b>' + esc(titre) + '</b>' : '') + '<p>' + corps + '</p></div></div>';

const svEtapes = (liste, mots) => '<ol class="fx-etapes">' + liste.map((x, i) =>
  '<li><span class="fx-n" aria-hidden="true">' + (i + 1) + '</span><span class="fx-t">' + svLigneHtml(x, mots) + '</span></li>').join('') + '</ol>';

/* Étapes qui ouvrent une autre section : « Après usage : … ». */
/* Seulement ce qui vient après les étapes : une « Avant : » sortie de la
   liste aurait changé l'ordre de lecture. */
const svRegexSection = /^(après usage|après le service|à la fermeture)\s:\s+(.+)$/i;

function ficheHtml(f, mots) {
  const etapes = [], sections = [];
  (f.etapes || []).forEach(x => {
    const s = svRegexSection.exec(x);
    if (s) sections.push({ titre:s[1].charAt(0).toUpperCase() + s[1].slice(1), texte:s[2] });
    else etapes.push(x);
  });
  return '<h2 id="sheet-titre">' + svSurligner(f.titre, mots || []) + '</h2>' +
    '<div class="fx-meta">' + pastille('n', f.cat) + (f.duree ? pastille('ciel', f.duree) : '') + '</div>' + irBloc(f) +
    (f.resume ? '<p class="fx-lead">' + svEnrichir(f.resume, mots) + '</p>' : '') +
    (etapes.length ? '<h3 class="fx-h">Étapes</h3>' + svEtapes(etapes, mots) : '') +
    sections.map(s => '<h3 class="fx-h">' + esc(s.titre) + '</h3><div class="card fx-bloc">' + svEnrichir(s.texte, mots) + '</div>').join('') +
    (f.securite ? svBoite('warn', '!', 'Sécurité', svEnrichir(f.securite, mots)) : '') +
    (f.validite ? svBoite('info', '⏱', 'Validité', svEnrichir(f.validite, mots)) : '');
}

/* Une entrée de la base : texte libre, tel que tapé ou importé. */
function entreeHtml(d, mots) {
  const lignes = svDeplier(String(d.texte || '').split('\n').map(l => l.trim()).filter(Boolean));
  let html = '', i = 0;
  /* Première ligne en résumé, si c'est une phrase et pas une valeur. */
  if (lignes.length > 1 && !svRegexCle.test(lignes[0]) && !/^•/.test(lignes[0]) && !svRegexAlerte.test(lignes[0])) {
    html += '<p class="fx-lead">' + svEnrichir(lignes[0], mots) + '</p>';
    i = 1;
  }
  const corps = [];
  for (; i < lignes.length; i++) {
    const l = lignes[i];
    const type = /^•/.test(l) ? 'puce' : svRegexCle.test(l) ? 'cle' : svRegexAlerte.test(l) ? 'alerte' : 'texte';
    const der = corps[corps.length - 1];
    if (der && der.type === type && type !== 'alerte') der.l.push(l);
    else corps.push({ type:type, l:[l] });
  }
  corps.forEach(b => {
    if (b.type === 'puce') html += '<ul class="fx-puces">' + b.l.map(x => '<li>' + svLigneHtml(x.replace(/^•\s*/, ''), mots) + '</li>').join('') + '</ul>';
    else if (b.type === 'cle') html += '<div class="fx-kv">' + b.l.map(x => {
      const k = svRegexCle.exec(x);
      return '<div class="fx-kr"><span class="fx-k">' + svEnrichir(k[1], mots) + '</span><span class="fx-v">' + svEnrichir(k[2], mots) + '</span></div>';
    }).join('') + '</div>';
    else if (b.type === 'alerte') html += svBoite('warn', '!', '', svEnrichir(b.l[0], mots));
    else html += b.l.map(x => '<p class="fx-p">' + svEnrichir(x, mots) + '</p>').join('');
  });
  return '<h2 id="sheet-titre">' + svSurligner(d.titre, mots || []) + '</h2>' +
    '<div class="fx-meta">' + pastille('n', d.categorie || 'Sans catégorie') + '</div>' + irBloc(d) + html;
}

/* Une fiche de la Bibliothèque, ouverte depuis la Bibliothèque. */
function montrerFiche(f) {
  showSheet(ficheHtml(f, []) + '<div class="actions"><button class="btn clair" data-fermer>Fermer</button></div>');
}

/* Une entrée (ou une fiche trouvée par la loupe) en entier, avec sa source. */
function svMontrer(d, mots, retour) {
  const peutModifier = svEstManager() && !d.fiche && !d.regle;
  const f = d.fiche && typeof FICHES !== 'undefined' ? FICHES.filter(x => x.id === d.fiche)[0] : null;
  showSheet(
    (f ? ficheHtml(f, mots || []) : entreeHtml(d, mots || [])) +
    '<p class="mini fx-source">Source : ' + esc(d.source || 'non précisée') +
    (d.par ? ' · ajoutée par ' + esc(d.par) : '') +
    (d.at ? ' le ' + esc(fmtDC(isoOf(new Date(d.at)))) : '') + '</p>' +
    '<div class="actions">' +
    (peutModifier ? '<button class="btn fantome" id="sv-mod">Modifier</button>' : '') +
    (retour ? '<button class="btn clair" id="sv-ret">Retour</button>' : '') +
    '<button class="btn clair" data-fermer>Fermer</button></div>');
  const r = $('#sv-ret');
  if (r) r.onclick = retour;
  const m = $('#sv-mod');
  if (m) m.onclick = () => ouvrirFormulaireSavoir(d, retour);
}

/* Le bouton, posé une fois dans la barre du haut, à gauche du compte. */
function svPoserBouton() {
  const barre = $('#topbar'), compte = $('#compte');
  if (!barre || $('#loupe')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'loupe';
  b.setAttribute('aria-label', 'Loupe : chercher une procédure, une DLC, un allergène');
  b.innerHTML = ic('loupe', 22);
  b.onclick = () => { if (STATE.user) ouvrirLoupe(); };
  barre.insertBefore(b, compte || null);
  const st = document.createElement('style');
  st.textContent =
    '#loupe{flex:0 0 auto;width:48px;height:48px;border-radius:50%;margin-left:8px;' +
    'display:flex;align-items:center;justify-content:center;background:var(--porcelaine,#fff);' +
    'color:var(--cacao,#3b2a20);box-shadow:0 0 0 1px rgba(0,0,0,.08)}' +
    '#loupe:active{transform:scale(.93)}' +
    '@media(max-width:600px){#loupe{order:2;margin-left:0}}' +
    '#sheet-corps mark{background:#f7e3a1;color:inherit;border-radius:3px;padding:0 1px}' +
    /* Fiches et entrées mises en forme */
    '.fx-meta{display:flex;gap:6px;flex-wrap:wrap;margin:-4px 0 14px}' +
    '.fx-lead{font-size:16.5px;line-height:1.5;font-weight:550;color:var(--chocolat,#4a2f1d);' +
    'background:var(--porcelaine,#fffaf3);border-left:4px solid var(--or,#c9a96a);border-radius:12px;padding:12px 14px;margin:0 0 6px}' +
    '.fx-h{font-size:12.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--noisette,#8a6a4f);margin:18px 0 8px}' +
    '.fx-etapes{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}' +
    '.fx-etapes li{display:flex;gap:12px;align-items:flex-start;background:var(--porcelaine,#fffaf3);' +
    'border:1px solid var(--filet,rgba(0,0,0,.08));border-radius:14px;padding:11px 13px;line-height:1.45;font-size:15px}' +
    '.fx-n{flex:0 0 auto;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;' +
    'background:var(--chocolat,#4a2f1d);color:#fff;font-weight:700;font-size:13.5px}' +
    '.fx-t{flex:1;min-width:0;padding-top:3px}' +
    '.fx-bloc{line-height:1.5;font-size:15px}' +
    '.fx-kv{background:var(--porcelaine,#fffaf3);border:1px solid var(--filet,rgba(0,0,0,.08));border-radius:14px;overflow:hidden;margin:10px 0}' +
    '.fx-kr{display:flex;gap:12px;padding:10px 13px;font-size:15px;line-height:1.4}' +
    '.fx-kr + .fx-kr{border-top:1px solid var(--filet,rgba(0,0,0,.08))}' +
    '.fx-k{flex:0 0 38%;font-weight:650;color:var(--chocolat,#4a2f1d)}' +
    '.fx-v{flex:1;min-width:0}' +
    '.fx-puces{margin:10px 0;padding-left:20px;line-height:1.5;font-size:15px}' +
    '.fx-p{margin:8px 0;line-height:1.5;font-size:15px}' +
    '.fx-boite{margin-top:12px}' +
    /* Dans une alerte, <b> est un titre en bloc : les quantités et les
       « jamais » restent dans la phrase. */
    '.fx-boite p{font-size:15px;line-height:1.45;opacity:1}' +
    '.fx-boite p b{display:inline;font-size:inherit;line-height:inherit}' +
    '.fx-q{font-weight:700;color:var(--chocolat,#4a2f1d);white-space:nowrap}' +
    '.fx-non{font-weight:700;color:var(--corail-d,#c25850)}' +
    '.fx-source{margin-top:14px}' +
    '@media(max-width:600px){.fx-k{flex-basis:42%}}';
  document.head.appendChild(st);
}
svPoserBouton();

/* ---------------------------------------------------------------------------
   Formulaire d'une entrée (manager)
   ------------------------------------------------------------------------ */
function ouvrirFormulaireSavoir(pre, apres) {
  if (!svEstManager()) return toast('Réservé au manager', 'erreur');
  pre = pre || {};
  const modif = !!(pre.id && pre.at);
  const cats = [];
  (_svIndex || []).forEach(e => { const c = e.d.categorie; if (c && !e.d.fiche && !e.d.regle && cats.indexOf(c) < 0) cats.push(c); });
  showSheet(
    '<h2 id="sheet-titre">' + (modif ? 'Modifier l’info' : 'Ajouter une info') + '</h2>' +
    '<div class="champ"><label class="f" for="sv-t">Titre</label>' +
    '<input type="text" id="sv-t" value="' + esc(pre.titre || '') + '" placeholder="Ex. DLC des crêpes"></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="sv-c">Catégorie</label>' +
    '<input type="text" id="sv-c" list="sv-cats" value="' + esc(pre.categorie || '') + '" placeholder="Ex. Durées de conservation">' +
    '<datalist id="sv-cats">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="sv-x">Ce qu’il faut savoir</label>' +
    '<textarea id="sv-x" rows="8" placeholder="Écrivez la règle comme dans le support officiel.">' + esc(pre.texte || '') + '</textarea></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="sv-s">Source</label>' +
    '<input type="text" id="sv-s" value="' + esc(pre.source || '') + '" placeholder="Ex. Check-list ouverture 2026"></div>' +
    '<div class="actions">' +
    (modif ? '<button class="btn fantome" id="sv-sup">Supprimer</button>' : '') +
    '<button class="btn clair" id="sv-ann">Annuler</button>' +
    '<button class="btn menthe" id="sv-ok">Enregistrer</button></div>');
  /* Depuis la loupe : on y revient. Sinon : la feuille se ferme et l'écran
     Base de connaissances se redessine s'il est ouvert. */
  const fin = () => {
    if (apres) return apres();
    closeSheet();
    if (STATE.view === 'savoir') rendre('savoir');
  };
  $('#sv-ann').onclick = fin;
  const lire = () => ({
    titre: $('#sv-t').value.trim().slice(0, 160),
    categorie: $('#sv-c').value.trim().slice(0, 80),
    texte: $('#sv-x').value.trim().slice(0, SAVOIR.texteMax),
    source: $('#sv-s').value.trim().slice(0, 160)
  });
  $('#sv-ok').onclick = async () => {
    const f = lire();
    if (!f.titre || !f.texte) return toast('Il faut un titre et un texte', 'erreur');
    $('#sv-ok').disabled = true;
    const id = modif ? pre.id : uid();
    await DB.patch(svCle(id), Object.assign(f, { id:id, par:STATE.user.prenom, at:nowISO() }));
    _svIndex = null;
    toast(modif ? 'Info modifiée' : 'Info ajoutée');
    fin();
  };
  const sup = $('#sv-sup');
  if (sup) sup.onclick = () => confirmer('Supprimer cette info ?', '« ' + pre.titre + ' » ne sortira plus dans la loupe.',
    'Supprimer', async () => {
      /* Un drapeau plutôt qu'un effacement : une modification hors ligne
         rejouée plus tard ne fait pas revenir l'entrée. */
      await DB.patch(svCle(pre.id), { supprimee:true, at:nowISO() });
      _svIndex = null;
      toast('Info supprimée');
      fin();
    },
    () => ouvrirFormulaireSavoir(pre, apres));
}

/* ---------------------------------------------------------------------------
   Import d'un document : « # Catégorie », « ## Titre », texte dessous.
   Une ligne « Source : … » dans le texte devient la source de l'entrée.
   ------------------------------------------------------------------------ */
function svDecouper(txt, sourceParDefaut, categorieParDefaut) {
  const out = [];
  let cat = categorieParDefaut || '', cur = null;
  const finir = () => {
    if (!cur) return;
    const lignes = cur.lignes.slice();
    let source = sourceParDefaut || '';
    const i = lignes.findIndex(l => /^\s*source\s*:/i.test(l));
    if (i >= 0) { source = lignes[i].replace(/^\s*source\s*:\s*/i, '').trim() || source; lignes.splice(i, 1); }
    const texte = lignes.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (cur.titre && texte) out.push({ titre:cur.titre.slice(0, 160), categorie:cat.slice(0, 80),
      texte:texte.slice(0, SAVOIR.texteMax), source:source.slice(0, 160) });
    cur = null;
  };
  String(txt || '').replace(/\r\n?/g, '\n').split('\n').forEach(l => {
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(l);
    if (m && m[1].length === 1) { finir(); cat = m[2].trim(); return; }
    if (m) { finir(); cur = { titre:m[2].trim(), lignes:[] }; return; }
    if (!cur) {
      if (!l.trim()) return;
      cur = { titre:cat || 'Sans titre', lignes:[] };
    }
    cur.lignes.push(l.replace(/^\s*[-*•]\s+/, '• '));
  });
  finir();
  return out;
}

/* Identifiant tiré de la catégorie et du titre : réimporter un fichier corrigé
   met les entrées à jour au lieu de les dupliquer. */
function svIdImport(e) {
  const s = svNorm(e.categorie) + '|' + svNorm(e.titre);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return 'imp-' + h.toString(36) + '-' + svNorm(e.titre).replace(/ /g, '-').slice(0, 24);
}

function ouvrirImportSavoir() {
  if (!svEstManager()) return toast('Réservé au manager', 'erreur');
  let texte = '', nomFichier = '';
  const apercu = () => {
    const l = svDecouper(texte, $('#sv-is').value.trim(), '');
    $('#sv-ia').innerHTML = !texte.trim() ? '' : l.length
      ? '<p class="mini"><b>' + l.length + ' ' + accord(l.length, 'entrée') + '</b> : ' +
        esc(l.slice(0, 6).map(e => e.titre).join(', ')) + (l.length > 6 ? '…' : '') + '</p>'
      : '<p class="mini">Aucune entrée trouvée : ajoutez des titres « ## » ou collez un texte.</p>';
    $('#sv-io').disabled = !l.length;
    return l;
  };
  showSheet(
    '<h2 id="sheet-titre">Importer un document</h2>' +
    '<p class="sub">Chaque titre « ## » devient une entrée, rangée sous le dernier titre « # ». ' +
    'Réimporter le même document met les entrées à jour.</p>' +
    '<button class="btn ciel bloc" id="sv-if">Choisir un fichier .md ou .txt</button>' +
    '<input type="file" id="sv-ifi" accept=".md,.txt,text/plain,text/markdown" hidden>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="sv-ix">Ou collez le texte</label>' +
    '<textarea id="sv-ix" rows="8" placeholder="# Hygiène&#10;## Bactalim&#10;Dilution 1 % : 10 ml pour 1 L."></textarea></div>' +
    '<div class="champ" style="margin-top:14px"><label class="f" for="sv-is">Source si le texte n’en donne pas</label>' +
    '<input type="text" id="sv-is" placeholder="Ex. Formation Amorino Academy"></div>' +
    '<div id="sv-ia" style="margin-top:10px"></div>' +
    '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
    '<button class="btn menthe" id="sv-io" disabled>Importer</button></div>');
  $('#sv-if').onclick = () => $('#sv-ifi').click();
  $('#sv-ifi').onchange = () => {
    const f = $('#sv-ifi').files[0];
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return toast('Fichier trop gros (2 Mo au plus)', 'erreur');
    const r = new FileReader();
    r.onload = () => {
      texte = String(r.result || ''); nomFichier = f.name;
      $('#sv-ix').value = texte;
      $('#sv-if').textContent = '✓ ' + f.name;
      apercu();
    };
    r.onerror = () => toast('Fichier illisible', 'erreur');
    r.readAsText(f, 'utf-8');
  };
  $('#sv-ix').oninput = () => { texte = $('#sv-ix').value; apercu(); };
  $('#sv-is').oninput = apercu;
  $('#sv-io').onclick = async () => {
    const l = apercu();
    if (!l.length) return;
    const b = $('#sv-io');
    b.disabled = true;
    let n = 0;
    const vus = {};
    for (const e of l) {
      /* Deux « ## » de même titre dans une catégorie : deux entrées, pas une
         qui écrase l'autre. Une entrée supprimée à la main n'est pas
         réactivée par un réimport (le drapeau n'est pas touché). */
      let id = svIdImport(e);
      vus[id] = (vus[id] || 0) + 1;
      if (vus[id] > 1) id += '-' + vus[id];
      await DB.patch(svCle(id), Object.assign({}, e, { id:id, par:STATE.user.prenom, at:nowISO(),
        importe:nomFichier || 'texte collé' }));
      n++;
      b.textContent = n + ' / ' + l.length + '…';
    }
    _svIndex = null;
    toast(n + ' ' + accord(n, 'entrée importée', 'entrées importées'));
    closeSheet();
    if (STATE.view === 'savoir') rendre('savoir');
  };
}

/* ---------------------------------------------------------------------------
   Écran « Base de connaissances » (manager)
   ------------------------------------------------------------------------ */
V.savoir = async function () {
  $('#vue-actions').innerHTML =
    '<button class="btn clair sm" id="sv-img">Images</button>' +
    '<button class="btn clair sm" id="sv-imp">Importer</button>' +
    '<button class="btn amorino sm" id="sv-add">+ Ajouter</button>';
  $('#sv-img').onclick = ouvrirImagesRecettes;
  $('#sv-imp').onclick = ouvrirImportSavoir;
  $('#sv-add').onclick = () => ouvrirFormulaireSavoir({}, () => rendre('savoir'));

  const [base, manques] = await Promise.all([lireSavoir(), svLireManques()]);
  if (STATE.view !== 'savoir') return;
  const fiches = svFiches();
  _svIndex = svIndexer(base.concat(fiches, svRegles()));
  _svLuA = Date.now();
  const cats = base.map(e => e.categorie || 'Sans catégorie').filter((c, i, a) => a.indexOf(c) === i)
    .sort((a, b) => a.localeCompare(b, 'fr'));

  $('#page').innerHTML =
    carte(entete('', base.length + ' ' + accord(base.length, 'info') + ' dans la base',
      'Plus les ' + fiches.length + ' fiches de la Bibliothèque. Toute l’équipe les retrouve avec la loupe, en haut de chaque écran, même sans réseau.') +
      '<button class="btn ciel bloc" id="sv-test" style="margin-top:6px">Essayer la loupe</button>', 'solide') +
    (manques.length ? '<div class="entete"><h3>Cherché sans résultat (30 derniers jours)</h3></div>' +
      carte('<p class="mini" style="margin-bottom:8px">Anonyme. Touchez une question pour ajouter la réponse à la base.</p>' +
        '<div class="chips">' + manques.slice(0, 30).map((m, i) =>
          '<button type="button" class="chip" data-sv-m="' + i + '">' + esc(m.q) + (m.n > 1 ? ' ×' + m.n : '') + '</button>').join('') +
        '</div>') : '') +
    (base.length ? cats.map(c =>
      '<div class="entete"><h3>' + esc(c) + '</h3></div><div class="stack">' +
      base.filter(e => (e.categorie || 'Sans catégorie') === c)
        .sort((a, b) => String(a.titre).localeCompare(String(b.titre), 'fr'))
        .map(e => carte('<div class="rang"><div style="flex:1;min-width:0"><b>' + esc(e.titre) + '</b>' +
          '<div class="mini">' + esc(String(e.texte).replace(/\s+/g, ' ').slice(0, 110)) +
          (String(e.texte).length > 110 ? '…' : '') + '</div></div>' +
          '<span class="mi-fl">›</span></div>', 'tap').replace('<div class="card', '<div data-sv-e="' + esc(e.id) + '" class="card'))
        .join('') + '</div>').join('')
      : carte('<div class="vide">La base est vide. Touchez « Importer » pour charger un document ' +
          '(par exemple la base de départ Amorino), ou « + Ajouter » pour écrire une info.</div>'));

  $('#sv-test').onclick = () => ouvrirLoupe();
  $$('#page [data-sv-m]').forEach(b => b.onclick = () =>
    ouvrirFormulaireSavoir({ titre:manques[+b.dataset.svM].q }, () => rendre('savoir')));
  $$('#page [data-sv-e]').forEach(b => b.onclick = () => {
    const e = base.filter(x => x.id === b.dataset.svE)[0];
    if (e) svMontrer(e, [], null);
  });
};
