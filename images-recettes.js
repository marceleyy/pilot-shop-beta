/* =============================================================================
   PILOT-SHOP — images-recettes.js
   L'image du produit dans sa fiche recette : Bibliothèque, loupe et base de
   connaissances.

   Aucune image n'est dans le code ni sur le site : le dépôt est public, et ces
   photos viennent des supports de formation. Chaque image est une ligne
   « recette-img:<nom> » de la table reglages, { img, at } : seul un appareil
   rattaché à la boutique peut la lire (même règle que le reste de la base).
   Le manager les envoie depuis « Base de connaissances » > « Images » ; le nom
   du fichier dit de quel produit il s'agit (crepe-parfaite.jpg).

   Hors ligne : une copie vit dans IndexedDB, pas dans la mémoire locale
   (5 Mo au plus, réservés aux saisies). Pour la même raison, ces clés ne
   passent pas par DB.get / DB.set, qui recopient tout en mémoire locale.

   Une image absente ne laisse aucun trou : la fiche s'affiche comme avant.

   Chargé après savoir.js (svMots, DB, STATE, chargerImage…).
   ============================================================================= */

'use strict';

const IMG_REC = {
  prefixe: 'recette-img:',
  table: 'reglages',
  base: 'pilotshop-images',
  cote: 600,             // plus grand côté, en pixels
  cibleCar: 70000,       // ≈ 50 Ko par image
  paquet: 4,             // images demandées par requête
  relireMs: 10 * 60000
};

/* s : nom du fichier ; n : nom affiché ; f : fiches de la Bibliothèque
   (config.js) ; m : autres titres d'entrées de la base qui la montrent. */
const IMAGES_RECETTES = [
  { s:'espresso', n:'Espresso', f:['f07', 'f24'] },
  { s:'ristretto', n:'Ristretto', f:['f21'] },
  { s:'double-ristretto', n:'Double ristretto', f:['f22'] },
  { s:'double-espresso', n:'Double espresso', f:['f23'] },
  { s:'americano', n:'Americano', f:['f25'] },
  { s:'espresso-macchiato', n:'Espresso macchiato' },
  { s:'cappuccino', n:'Cappuccino', f:['f09'] },
  { s:'latte-macchiato', n:'Latte macchiato', f:['f10'] },
  { s:'latte-gourmand', n:'Latte gourmand', f:['f26'] },
  { s:'the-et-infusion', n:'Thé et infusion', f:['f11'] },
  { s:'latte-matcha', n:'Latte matcha', f:['f27'] },
  { s:'iced-latte-matcha', n:'Iced latte matcha', f:['f27'] },
  { s:'chocolat-chaud', n:'Chocolat chaud', f:['f08'] },
  { s:'fontaine-a-chocolat', n:'Fontaine à chocolat', f:['f08'] },
  { s:'iced-americano', n:'Iced americano', f:['f20'] },
  { s:'iced-latte-macchiato', n:'Iced latte macchiato', f:['f33'] },
  { s:'iced-latte-gourmand', n:'Iced latte gourmand', f:['f34'] },
  { s:'espresso-frappe', n:'Espresso frappé', f:['f35'] },
  { s:'milkshake', n:'Milkshake', f:['f16'] },
  { s:'milkshake-gourmand', n:'Milkshake gourmand', f:['f28'] },
  { s:'vegan-shake', n:'Vegan shake', f:['f29'] },
  { s:'sorbet-drink', n:'Sorbet drink', f:['f30'] },
  { s:'affogato-caffe', n:'Affogato caffè', f:['f31'] },
  { s:'affogato-cioccolato', n:'Affogato cioccolato', f:['f32'] },
  { s:'coupe-gourmande', n:'Coupe gourmande' },
  { s:'coupe-a-composer', n:'Coupe à composer' },
  { s:'crepe-au-sucre', n:'Crêpe au sucre', m:['crêpes recettes'] },
  { s:'crepe-coulis', n:'Crêpe coulis', m:['crêpes recettes'] },
  { s:'crepe-traditionnelle', n:'Crêpe Traditionnelle', m:['crêpes recettes'] },
  { s:'crepe-gelato-glace', n:'Crêpe gelato', m:['crêpes recettes'] },
  { s:'crepe-delicieuse', n:'Crêpe Délicieuse', m:['crêpes recettes'] },
  { s:'crepe-parfaite', n:'Crêpe Parfaite', m:['crêpes recettes'] },
  { s:'gaufre-au-sucre', n:'Gaufre au sucre', m:['gaufres recettes'] },
  { s:'gaufre-coulis', n:'Gaufre coulis', m:['gaufres recettes'] },
  { s:'gaufre-traditionnelle', n:'Gaufre Traditionnelle', m:['gaufres recettes'] },
  { s:'gaufre-gelato-2-glaces', n:'Gaufre gelato', m:['gaufres recettes'] },
  { s:'gaufre-delicieuse', n:'Gaufre Délicieuse', m:['gaufres recettes'] },
  { s:'gaufre-parfaite', n:'Gaufre Parfaite', m:['gaufres recettes'] },
  { s:'waffle-sticks', n:'Waffle sticks' },
  { s:'incontournable', n:'Incontournable' },
  { s:'cookie-gelato', n:'Cookie gelato' },
  { s:'panettone-gelato', n:'Panettone gelato' },
  { s:'chantilly', n:'Chantilly', f:['f03'] },
  { s:'topping-pistache', n:'Topping pistache', m:['toppings vitrine'] },
  { s:'topping-noisette', n:'Topping noisette', m:['toppings vitrine'] },
  { s:'topping-cafe', n:'Topping café', m:['toppings vitrine'] },
  { s:'topping-caramel', n:'Topping caramel', m:['toppings vitrine'] },
  { s:'nappage-amarena', n:'Nappage amarena', m:['toppings vitrine'] },
  { s:'tiramisu-cacao', n:'Tiramisu cacao', m:['toppings vitrine'] },
  { s:'tiramisu-individuel', n:'Tiramisu individuel' },
  { s:'cornets-petit-classique-grand', n:'Cornets petit, classique et grand', f:['f14'], m:['poids cornets'] },
  { s:'cornet-enfant', n:'Cornet enfant', f:['f14'], m:['poids cornets'] },
  { s:'pots-petit-a-geant', n:'Pots, du petit au géant', f:['f14'], m:['poids pots'] },
  { s:'pot-enfant', n:'Pot enfant', f:['f14'], m:['poids pots'] },
  { s:'choco-cone-cornet-sans-gluten', n:'Choco-cône, cornet, cornet sans gluten', m:['cornets allergènes'] },
  { s:'pot-et-choco-cup', n:'Pot et choco-cup', m:['choco cup'] },
  { s:'bacs-550-et-1-100-ml', n:'Bacs 550 ml et 1 100 ml', m:['bacs 550'] }
];

/* ---------------------------------------------------------------------------
   Copie de l'appareil : en mémoire pour dessiner sans attendre, dans
   IndexedDB pour le hors-ligne. Clé « boutique|nom ».
   ------------------------------------------------------------------------ */
let _irImages = {};          // nom -> { img, at }
let _irSite = null;          // boutique des images en mémoire
let _irLuA = 0, _irEnCours = null;
let _irEnvoi = false;        // envoi en cours : une synchro remettrait l'ancienne image

let _irSansBase = false;     // IndexedDB muette ou refusée : plus d'essai jusqu'au rechargement
function irOuvrir() {
  if (_irSansBase) return Promise.reject(new Error('IndexedDB indisponible'));
  return new Promise((ok, ko) => {
    const r = indexedDB.open(IMG_REC.base, 1);
    /* Certains Safari laissent l'ouverture sans réponse : la Bibliothèque
       attendrait pour toujours. */
    const to = setTimeout(() => { _irSansBase = true; ko(new Error('IndexedDB muette')); }, 2000);
    r.onupgradeneeded = () => r.result.createObjectStore('images');
    r.onerror = () => { clearTimeout(to); ko(r.error); };
    r.onsuccess = () => { clearTimeout(to); ok(r.result); };
  });
}
/* Une transaction, puis fermeture : une connexion gardée ouverte bloquerait
   l'effacement demandé par « Réinitialiser cet appareil ». */
async function irTransaction(mode, travail) {
  const b = await irOuvrir();
  try {
    return await new Promise((ok, ko) => {
      const t = b.transaction('images', mode);
      const res = travail(t.objectStore('images'));
      t.oncomplete = () => ok(res && res.result);
      t.onerror = t.onabort = () => ko(t.error || new Error('IndexedDB'));
    });
  } finally { b.close(); }
}

async function irCharger() {
  const site = APP.site;
  if (_irSite === site) return;
  const lues = {};
  try {
    (await irTransaction('readonly', s => s.getAll())).forEach(v => {
      if (v && v.site === site && v.s && v.img) lues[v.s] = { img:v.img, at:v.at };
    });
  } catch (e) { /* navigation privée, quota : les images viendront du réseau */ }
  if (APP.site !== site || _irSite === site) return;
  _irImages = lues; _irSite = site;
}

/* Tout effacer de l'appareil (réinitialisation, changement de boutique).
   Attendu une seconde au plus : la page se recharge juste après. */
function irEffacer() {
  _irImages = {}; _irSite = null;
  _irSansBase = true;   // une synchro en cours ne réécrit rien d'ici le rechargement
  return new Promise(ok => {
    setTimeout(ok, 1000);
    try {
      const r = indexedDB.deleteDatabase(IMG_REC.base);
      r.onsuccess = r.onerror = () => ok();
    } catch (e) { ok(); }
  });
}

/* Seule une image JPEG en base64 entre dans une page. */
const irValide = img => typeof img === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img);

async function irGarder(site, l) {
  if (_irSite === site) l.forEach(x => { _irImages[x.s] = { img:x.img, at:x.at }; });
  try {
    await irTransaction('readwrite', st => {
      l.forEach(x => st.put({ site:site, s:x.s, img:x.img, at:x.at }, site + '|' + x.s));
    });
  } catch (e) { /* gardée en mémoire jusqu'à la fermeture */ }
}

/* Images nouvelles ou changées depuis la dernière fois. Un paquet qui échoue
   arrête tout : on n'insiste pas sur un Wi-Fi faible, la suite viendra à la
   prochaine relecture. */
function irSynchro() {
  if (_irEnCours) return _irEnCours;
  if (_irEnvoi) return Promise.resolve();
  if (Date.now() - _irLuA < IMG_REC.relireMs) return Promise.resolve();
  if (!DB.configure || !STATE.enLigne || !appareilRattache()) return Promise.resolve();
  _irEnCours = (async () => {
    await irCharger();
    const site = APP.site, groupe = { compte:false };
    let nouvelles = 0;
    try {
      const l = (await DB._appel(IMG_REC.table + '?id=like.' + encodeURIComponent(IMG_REC.prefixe + '*') +
        '&select=id,at:data->>at&limit=500', { _groupe:groupe })) || [];
      if (APP.site !== site) return;
      const nom = id => String(id).slice(IMG_REC.prefixe.length);
      const connue = s => IMAGES_RECETTES.some(x => x.s === s);
      const manquent = l.filter(r => connue(nom(r.id)) &&
        !(_irImages[nom(r.id)] && _irImages[nom(r.id)].at === r.at)).map(r => r.id);
      for (let i = 0; i < manquent.length; i += IMG_REC.paquet) {
        const ids = manquent.slice(i, i + IMG_REC.paquet).map(x => '"' + x + '"').join(',');
        const recues = (await DB._appel(IMG_REC.table + '?id=in.' + encodeURIComponent('(' + ids + ')') +
          '&select=id,data', { _groupe:groupe })) || [];
        if (APP.site !== site) return;
        const bonnes = recues.filter(r => r.data && irValide(r.data.img))
          .map(r => ({ s:nom(r.id), img:r.data.img, at:r.data.at }));
        await irGarder(site, bonnes);
        nouvelles += bonnes.length;
      }
      _irLuA = Date.now();
    } catch (e) { /* hors ligne ou refus : on garde les images déjà là */ }
    /* La Bibliothèque ouverte montre les vignettes qui viennent d'arriver,
       sauf si une fiche est en cours de lecture. */
    if (nouvelles && STATE.view === 'fiches' && $('#sheet').hidden) rendre('fiches');
  })().finally(() => { _irEnCours = null; });
  return _irEnCours;
}

/* ---------------------------------------------------------------------------
   Quelle image pour quelle fiche
   ------------------------------------------------------------------------ */
const irContient = (mots, cherches) => cherches.length > 0 && cherches.every(m => mots.indexOf(m) >= 0);

/* Une fiche de la Bibliothèque : les images de son id. */
const irPourFiche = id => IMAGES_RECETTES.filter(x => (x.f || []).indexOf(id) >= 0);

/* Une entrée de la base : le titre nomme le produit (« Crêpe Parfaite »).
   Le plus précis l'emporte : « Milkshake gourmand » ne montre pas aussi le
   milkshake simple. À défaut, les titres d'ensemble (« Crêpes et gaufres :
   recettes ») montrent toute la série. */
function irPourTitre(titre) {
  /* « Machine à chantilly », « DLC chantilly » : pas une recette. */
  const t0 = svNorm(titre);
  if (/\b(nettoy|machine|dlc|conservation)/.test(t0) && !/recett/.test(t0)) return [];
  const mots = svMots(titre);
  const nommees = IMAGES_RECETTES.map(x => ({ x:x, m:svMots(x.n) })).filter(o => irContient(mots, o.m));
  if (nommees.length) {
    return nommees.filter(o => !nommees.some(p => p.m.length > o.m.length && irContient(p.m, o.m))).map(o => o.x);
  }
  return IMAGES_RECETTES.filter(x => (x.m || []).some(t => irContient(mots, svMots(t))));
}

/* d : fiche de la Bibliothèque (étapes), ou entrée de la loupe. */
function irImagesDe(d) {
  if (!d || d.regle || _irSite !== APP.site) return [];
  const l = d.fiche ? irPourFiche(d.fiche) : d.etapes ? irPourFiche(d.id) : irPourTitre(d.titre);
  return l.filter(x => _irImages[x.s]).map(x => ({ n:x.n, img:_irImages[x.s].img }));
}

/* Dans la fiche, sous le titre : une image, ou une série légendée. */
function irBloc(d) {
  const l = irImagesDe(d);
  if (!l.length) return '';
  return '<div class="ir-bloc' + (l.length > 1 ? ' ir-serie' : '') + '">' + l.map(x =>
    '<figure><img src="' + esc(x.img) + '" alt="' + esc(x.n) + '" decoding="async">' +
    (l.length > 1 ? '<figcaption>' + esc(x.n) + '</figcaption>' : '') + '</figure>').join('') + '</div>';
}

/* Dans une liste : la première image, décorative (le titre est à côté). */
function irVignette(d) {
  const x = irImagesDe(d)[0];
  return x ? '<img class="ir-vig" src="' + esc(x.img) + '" alt="" decoding="async">' : '';
}

/* ---------------------------------------------------------------------------
   Envoi des images (manager)
   ------------------------------------------------------------------------ */

/* « Crepe Parfaite (1).JPG » → crepe-parfaite : accents, espaces et numéro de
   copie ne comptent pas. */
function irReconnaitre(nomFichier) {
  const n = String(nomFichier || '').replace(/\.[a-z0-9]+$/i, '').replace(/\s*\(\d+\)$/, '');
  const s = svNorm(n).replace(/ /g, '-');
  return IMAGES_RECETTES.filter(x => x.s === s || svNorm(x.n).replace(/ /g, '-') === s)[0] || null;
}

async function irPreparer(fichier) {
  const src = (await chargerImage(fichier, IMG_REC.cote)).canvas;
  const cv = document.createElement('canvas');
  const dessiner = r => {
    cv.width = Math.max(1, Math.round(src.width * r)); cv.height = Math.max(1, Math.round(src.height * r));
    const c = cv.getContext('2d');
    /* Fond blanc : un PNG détouré sortait sur fond noir en JPEG. */
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    c.imageSmoothingQuality = 'high';
    c.drawImage(src, 0, 0, cv.width, cv.height);
  };
  let url = '';
  for (const [r, q] of [[1, 0.78], [1, 0.62], [0.75, 0.62], [0.6, 0.5]]) {
    dessiner(r);
    url = cv.toDataURL('image/jpeg', q);
    if (url.length <= IMG_REC.cibleCar) break;
  }
  cv.width = src.width = 0;
  return url;
}

function ouvrirImagesRecettes() {
  if (!svEstManager()) return toast('Réservé au manager', 'erreur');
  showSheet(
    '<h2 id="sheet-titre">Images des recettes</h2>' +
    '<p class="sub"><span id="ir-compte"></span>Choisissez une ou plusieurs images : ' +
    'le nom du fichier dit de quel produit il s’agit (crepe-parfaite.jpg). Renvoyer une image la remplace.</p>' +
    '<button class="btn ciel bloc" id="ir-choisir">Choisir les images</button>' +
    '<input type="file" id="ir-fichiers" accept="image/*" multiple hidden>' +
    '<div id="ir-etat" role="status" style="margin-top:12px"></div>' +
    '<div id="ir-manque"></div>' +
    '<div class="actions"><button class="btn clair" data-fermer>Fermer</button></div>');
  const bouton = $('#ir-choisir'), champ = $('#ir-fichiers'), etat = $('#ir-etat');
  /* Compté après la synchro : sur un iPad pas encore à jour, tout semblait
     manquer. Refait après chaque envoi. */
  const compter = () => {
    if ($('#ir-choisir') !== bouton) return;   // feuille fermée ou remplacée
    const manquent = IMAGES_RECETTES.filter(x => !_irImages[x.s]);
    $('#ir-compte').textContent = (IMAGES_RECETTES.length - manquent.length) + ' sur ' + IMAGES_RECETTES.length + ' en place. ';
    $('#ir-manque').innerHTML = manquent.length ? '<details style="margin-top:14px"><summary class="mini">Noms des images qui manquent (' +
      manquent.length + ')</summary><p class="mini" style="margin-top:8px">' + esc(manquent.map(x => x.s).join(', ')) + '</p></details>' : '';
  };
  etat.innerHTML = '<p class="mini">Mise à jour des images…</p>';
  irCharger().then(irSynchro).then(() => { if (!_irEnvoi) etat.innerHTML = ''; compter(); });
  bouton.onclick = () => champ.click();
  champ.onchange = async () => {
    const fichiers = Array.from(champ.files || []);
    if (!fichiers.length) return;
    if (!DB.configure || !STATE.enLigne) { champ.value = ''; return toast('Il faut du réseau pour envoyer les images', 'erreur'); }
    if (_irEnvoi) { champ.value = ''; return toast('Un envoi est déjà en cours', 'erreur'); }
    _irEnvoi = true;
    bouton.disabled = true;
    const site = APP.site, inconnus = [], rates = [], groupe = { compte:false };
    let n = 0, muets = 0;
    etat.innerHTML = '<p class="mini">Mise à jour des images…</p>';
    await irCharger();
    if (_irEnCours) await _irEnCours;
    for (let i = 0; i < fichiers.length; i++) {
      const f = fichiers[i], x = irReconnaitre(f.name);
      etat.innerHTML = '<p class="mini">Envoi ' + (i + 1) + ' / ' + fichiers.length + '…</p>';
      if (!x) { inconnus.push(f.name); continue; }
      try {
        const img = await irPreparer(f);
        if (!irValide(img)) throw new Error('Image illisible');
        if (APP.site !== site) throw new Error('Boutique changée');
        const at = nowISO();
        await DB._appel(IMG_REC.table, {
          method: 'POST',
          _groupe: groupe,
          headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ id:IMG_REC.prefixe + x.s, site:site, data:{ img:img, at:at } })
        });
        await irGarder(site, [{ s:x.s, img:img, at:at }]);
        n++; muets = 0;
      } catch (e) {
        rates.push(f.name);
        /* Réseau perdu, ou deux délais dépassés de suite : inutile de faire
           attendre chaque image suivante. */
        muets = e && e.name === 'AbortError' ? muets + 1 : 0;
        if (!STATE.enLigne || muets >= 2) { fichiers.slice(i + 1).forEach(r => rates.push(r.name)); break; }
      }
    }
    _irEnvoi = false;
    bouton.disabled = false; champ.value = '';
    compter();
    const ligne = (t, l) => l.length ? '<p class="mini" style="margin-top:6px"><b>' + t + '</b> : ' + esc(l.join(', ')) + '</p>' : '';
    etat.innerHTML = '<p><b>' + n + ' ' + accord(n, 'image envoyée', 'images envoyées') + '</b></p>' +
      ligne('Nom non reconnu', inconnus) + ligne('Pas envoyées, à refaire', rates);
  };
}

/* ---------------------------------------------------------------------------
   Styles et démarrage
   ------------------------------------------------------------------------ */
(function () {
  const st = document.createElement('style');
  st.textContent =
    '.ir-bloc{margin:0 0 14px}' +
    '.ir-bloc figure{margin:0}' +
    '.ir-bloc img{display:block;width:auto;max-width:100%;max-height:260px;margin:0 auto;border-radius:16px}' +
    '.ir-serie{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}' +
    '.ir-serie img{width:100%;height:110px;object-fit:cover;border-radius:12px}' +
    '.ir-serie figcaption{font-size:13px;line-height:1.3;text-align:center;margin-top:5px;color:var(--chocolat,#4a2f1d)}' +
    '.ir-vig{flex:0 0 auto;width:56px;height:56px;object-fit:cover;border-radius:12px}' +
    /* Résultat de la loupe : la ligne est une grille « texte, flèche ». */
    '.menu-item.ir-avec{grid-template-columns:auto minmax(0,1fr) auto}';
  document.head.appendChild(st);
})();

irCharger();
/* Après le démarrage : la journée d'abord, les images ensuite. */
setTimeout(() => irSynchro(), 12000);
