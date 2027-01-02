/* =============================================================================
   PILOT-SHOP — modules.js
   Chargé APRÈS app.js : redéfinit certaines vues et en ajoute de nouvelles.
   Contient les cinq lots de la réunion d'équipe.
   ============================================================================= */

   'use strict';

   /* =============================================================================
      A. NAVIGATION — nouvelles entrées
      ========================================================================== */
   PAGES.reception  = { titre:'Réception',   sous:'Livraison, DLC et stock fermé' };
PAGES.stock      = { titre:'Stock réel', sous:'Ce qui reste en chambre froide' };
PAGES.inventaire = { titre:'Faire l’inventaire', sous:'Compter ce qui est physiquement là' };
PAGES.catalogue  = { titre:'Produits Amorino', sous:'Toute la gamme : activez ce que la boutique vend' };
PAGES.cklistes   = { titre:'Check-lists', sous:'Les lignes que la boutique garde, et les siennes' };
PAGES.parametres = { titre:'Réglages', sous:'Tâches, horaires, unités froides et catalogues' };
/* Un seul endroit pour paramétrer : Réglages réunit l'ancien Back-office
   (tâches, horaires, unités froides) et les deux catalogues. */
PAGES.reglages.sous = 'Tâches, horaires, unités froides et catalogues';
PAGES.hebdo      = { titre:'Tâches du jour', sous:'Plan hebdomadaire de la boutique' };
PAGES.lots.titre = 'Traçabilité';
PAGES.lots.sous  = 'Ouverture de tout nouveau produit';
   
   if (MENU_PLUS.equipe.indexOf('reception') < 0)  MENU_PLUS.equipe.splice(2, 0, 'reception', 'stock', 'inventaire');
if (MENU_PLUS.manager.indexOf('reception') < 0) MENU_PLUS.manager.splice(2, 0, 'reception', 'stock', 'inventaire');
/* L'ancien écran « Glace et sec » faisait doublon avec « Faire l'inventaire »,
   dans une autre table : un comptage fait dans l'un n'alimentait pas l'autre,
   et rien ne disait lequel choisir. On le retire du menu ; ses données restent
   en base pour l'historique. */
['equipe', 'manager'].forEach(r => {
  const i = MENU_PLUS[r].indexOf('inv');
  if (i >= 0) MENU_PLUS[r].splice(i, 1);
});
/* Le manager n'avait aucun accès à l'écran Anomalie : ni dans sa barre, ni dans
   son menu. Les signalements de l'équipe étaient donc enregistrés sans que
   personne ne puisse les consulter ni les marquer traités. */
if (MENU_PLUS.manager.indexOf('anomalie') < 0) MENU_PLUS.manager.unshift('anomalie');
/* Catalogues et Back-office ne sont plus des entrées du menu : on les
   ouvre depuis Réglages (réservés au manager, voir vueAutorisee). */
/* Les tâches hebdomadaires méritent leur onglet : c'est le tableau que l'équipe
   consultait au mur, consulté plusieurs fois par jour. */
if (MENU_PLUS.equipe.indexOf('hebdo') < 0)  MENU_PLUS.equipe.unshift('hebdo');
if (MENU_PLUS.manager.indexOf('hebdo') < 0) MENU_PLUS.manager.unshift('hebdo');
   
   /* =============================================================================
      B. PHOTO DE PREUVE
      Compression agressive : une preuve de nettoyage n'a pas besoin d'être nette,
      elle doit tenir dans le quota du navigateur. 640 px / qualité 0,45 ≈ 40 Ko.
      ========================================================================== */
   function prendrePhoto() {
     return new Promise(resolve => {
       const cam = document.getElementById('cam');
       cam.value = '';
       /* Appareil photo annulé : sans réponse, le bouton restait occupé. */
       cam.oncancel = () => resolve(null);
       cam.onchange = async () => {
         const f = cam.files && cam.files[0];
         if (!f) return resolve(null);
         try {
           const { canvas } = await chargerImage(f, PREUVE.cotePx);
           const url = compresserPreuve(canvas);
           canvas.width = 0; canvas.height = 0;
           resolve({ img:url, at:nowISO(), par:STATE.user.prenom, poids:Math.round(url.length * 0.75 / 1024) });
         } catch (e) { toast('Photo illisible', 'erreur'); resolve(null); }
       };
       cam.click();
     });
   }
   
   /* Une scène chargée (terrasse, inox plein de reflets) sortait à 120 Ko au
      lieu des 40 Ko prévus : quatre photos remplissaient la journée et la
      cinquième était refusée (14/12, Paccard : 488 Ko pour 4 photos). On
      baisse la qualité, puis la taille, jusqu'à passer sous la cible. */
   function compresserPreuve(canvas) {
     let url = canvas.toDataURL('image/jpeg', PREUVE.qualite);
     for (const q of [0.35, 0.28]) {
       if (url.length <= PREUVE.cibleCar) return url;
       url = canvas.toDataURL('image/jpeg', q);
     }
     for (const cote of [480, 400]) {
       if (url.length <= PREUVE.cibleCar) return url;
       const r = cote / Math.max(canvas.width, canvas.height);
       if (r >= 1) continue;
       const pt = document.createElement('canvas');
       pt.width = Math.round(canvas.width * r); pt.height = Math.round(canvas.height * r);
       const ctx = pt.getContext('2d');
       ctx.imageSmoothingQuality = 'high';
       ctx.drawImage(canvas, 0, 0, pt.width, pt.height);
       url = pt.toDataURL('image/jpeg', 0.35);
       pt.width = 0; pt.height = 0;
     }
     return url;
   }

   async function attacherPreuve(jour, cleTache, libelle) {
     const p = await prendrePhoto();
     if (!p) return null;
     const cle = 'preuves:' + jour;
     const l = await DB.get(cle, []);

     /* Le plafond au NOMBRE ne protégeait pas : douze photos de 82 Ko font
        984 Ko, au-dessus du seuil de 879 Ko au-delà duquel une clé cesse d'être
        envoyée à Supabase. La journée entraînait alors sa propre disparition,
        en silence. Mesuré le 14 septembre : 511 Ko pour neuf photos, il n'en
        restait que six avant blocage.
        On borne donc au poids, avec une marge sous le seuil. */
     /* 0,65 ne laissait que quatre photos lourdes ; 0,8 garde 180 Ko de marge
        sous le seuil d'envoi pour les libellés et la réunion avec la base. */
     const POIDS_MAX = Math.round(OFFLINE.tailleMaxOctets * 0.8);    // ~720 Ko
     const poidsActuel = JSON.stringify(l).length;
     const poidsNouvelle = (p.img || '').length;

     if (poidsActuel + poidsNouvelle > POIDS_MAX) {
       toast('Journée pleine : touchez une photo ratée ou en double pour la supprimer, puis reprenez-en une', 'erreur');
       await feed('warn', 'Photo refusée : la journée atteint ' +
         Math.round(poidsActuel / 1024) + ' Ko. Supprimez-en une pour en reprendre.');
       return null;
     }
     if (l.filter(x => !x.supprime).length >= PREUVE.maxParJour) {
       toast('Maximum de ' + PREUVE.maxParJour + ' photos par jour atteint', 'erreur');
       return null;
     }

     l.push(Object.assign({ id:uid(), tache:cleTache, libelle:libelle }, p));
     await DB.set(cle, l);
     await feed('ok', STATE.user.prenom + ' a photographié : ' + libelle);
     return p;
   }

   /* -----------------------------------------------------------------------------
      VOIR ET SUPPRIMER UNE PREUVE
      Une vignette de 58 px ne permet pas de vérifier qu'on a bien cadré le joint
      ou le fond du bac. Et une photo ratée — floue, dans le vide, prise par
      erreur — restait dans le registre sans moyen de la retirer.
      -------------------------------------------------------------------------- */
   function voirPreuve(jour, idPreuve, apresSuppression, lectureSeule) {
     (async function () {
       const cle = 'preuves:' + jour;
       const l = await DB.get(cle, []);
       const p = l.filter(x => x.id === idPreuve && !x.supprime)[0];
       if (!p) return toast('Photo introuvable', 'erreur');

       showSheet(
         '<h2 id="sheet-titre">' + esc(p.libelle || 'Photo') + '</h2>' +
         '<p class="cs">' + esc(p.par || '—') + ' · ' + fmtD(jour) +
         (p.at ? ' à ' + heure(p.at) : '') + '</p>' +
         '<img src="' + esc(p.img) + '" alt="" class="preuve-plein">' +
         '<div class="actions">' +
         '<button class="btn clair" data-fermer>Fermer</button>' +
         /* Jour en consultation seule : on regarde, on ne supprime pas. */
         (lectureSeule ? '' : '<button class="btn corail" id="pv-suppr">Supprimer</button>') + '</div>');

       if (lectureSeule) return;
       $('#pv-suppr').onclick = () => {
         confirmer('Supprimer cette photo ?',
           'Elle ne servira plus de preuve pour « ' + (p.libelle || 'cette tâche') + ' ». ' +
           'La tâche reste cochée, mais si la photo était obligatoire il faudra ' +
           'en reprendre une.',
           'Supprimer', async () => {
             const l2 = await DB.get(cle, []);
             /* Marquée, pas retirée : la liste est réunie avec celle du
                serveur, une ligne retirée reviendrait. La photo elle-même est
                effacée pour libérer la place. */
             await DB.set(cle, l2.map(x => x.id === idPreuve
               ? Object.assign({}, x, { supprime:{ par:STATE.user.prenom, at:nowISO() }, img:'' }) : x));
             await feed('warn', STATE.user.prenom + ' a supprimé une photo : ' +
               (p.libelle || 'sans libellé'));
             closeSheet();
             toast('Photo supprimée');
             if (typeof apresSuppression === 'function') apresSuppression();
           });
       };
     })();
   }

   /* Vignettes cliquables, factorisées : quatre écrans les affichaient chacun
      à sa façon, et aucun ne permettait de les ouvrir. */
   function vignettes(liste, jour) {
     if (!liste || !liste.length) return '';
     return '<div class="rang vignettes">' + liste.map(p =>
       '<button type="button" class="vign" data-vign="' + esc(p.id) + '" ' +
       'data-vjour="' + esc(jour) + '" aria-label="Voir la photo">' +
       '<img src="' + esc(p.img) + '" alt=""></button>').join('') + '</div>';
   }

   /* À appeler après chaque rendu qui contient des vignettes. */
   function brancherVignettes(revenir, lectureSeule) {
     $$('[data-vign]').forEach(b => b.onclick = () =>
       voirPreuve(b.dataset.vjour, b.dataset.vign, revenir, lectureSeule));
   }
   
   /* =============================================================================
      C. STOCK FERMÉ / OUVERT
      Réception → stock fermé. Ouverture → sortie du stock fermé, entrée en
      produits ouverts. Le croisement des deux donne les alertes DLC.
      ========================================================================== */
   async function stockFerme() {
     /* La réception n'écrit plus « stock:ferme » mais le journal du stock : la
        liste restait à « 0 article(s) » et les alertes DLC ne partaient jamais.
        Ce qui reste fermé se déduit maintenant du journal (stock.js). */
     if (typeof stockFermeJournal === 'function') {
       let l = [];
       try { l = await stockFermeJournal(); } catch (e) {}
       /* Livré mais pas encore confirmé : physiquement en réserve, sa DLC
          doit alerter comme le reste. */
       (await receptionsEnAttente()).forEach(r => (r.lignes || []).forEach((x, i) => l.push({
         id: r.id + '|' + i, cle: x.cle, produit: x.produit + ' (à confirmer)', qte: x.qte,
         unite: '', lot: x.lot || '', dlc: x.dlc || '', recuLe: r.jour, attente: true, famille: x.famille || '' })));
       return l;
     }
     const l = await DB.get('stock:ferme', []);
     return l.filter(x => !x.ouvert && !x.jete);
   }

   /* Écran Réception : TOUT le stock fermé, froid et sec séparés.
      stockFerme() ne garde que les lots à DLC connue (il sert aux alertes) :
      le stock compté à l'inventaire sans réception tracée, et tout le sec,
      n'y figuraient pas. On ajoute ici le reste du stock du jour (sans DLC)
      et le stock attendu du sec (dernier comptage + livraisons depuis). */
   async function stockFermeParLieu() {
     const lots = await stockFerme();
     const froid = [], sec = [];
     const estSec = c => /^sec\|/.test(String(c || '')) || (typeof articleEstSec === 'function' && articleEstSec(c));
     const enLots = {};
     lots.forEach(a => {
       (a.famille === 'sec' || estSec(a.cle) ? sec : froid).push(a);
       if (!a.attente && a.cle) enLots[a.cle] = num(enLots[a.cle]) + num(a.qte);
     });
     /* Même lecture que la carte « Valeur du stock » : froid = stock réel sans
        les familles du sec ; sec = comptage + livraisons, chantilly, coulis et
        toppings lus dans le stock vivant (qteSec). */
     if (typeof stockDuJourParZone !== 'function') return { froid: froid, sec: sec, partiel: true };
     if (typeof chargerCatalogueSec === 'function') { try { await chargerCatalogueSec(); } catch (e) {} }
     let secPrec = null;
     try { secPrec = await DB.get('stock:sec', null); } catch (e) {}
     const dz = await stockDuJourParZone(secPrec);
     /* Stock illisible : on le dit plutôt que de montrer un sec vide. */
     if (!dz) return { froid: froid, sec: sec, partiel: true };
     /* La part non couverte par un lot daté s'affiche sans DLC. */
     Object.keys(dz.froid).forEach(c => {
       const reste = Math.round((num(dz.froid[c]) - num(enLots[c])) * 1000) / 1000;
       if (!(reste > 0)) return;
       froid.push({ id: c + '|sans-dlc', cle: c, produit: libelleArticle(c), qte: reste,
         unite: litArticle(c).taille ? 'bac' : '', lot: '', dlc: '' });
     });
     /* Une ligne du sec suivie à l'ouverture (chantilly…) a ses lots datés
        sous sa clé de famille : on ne les recompte pas. */
     const fams = FAMILLES_PRODUIT.filter(f => f.lieu === 'sec' || f.stock === 'sec');
     const cleVivante = c => {
       const p = String(c).split('|');
       const f = fams.filter(x => (x.refSec || x.id) === p[1])[0];
       if (f && !(f.saveurs && f.saveurs.length)) return cleArticle(f.id, '', '');
       return typeof cleVivanteSec === 'function' ? cleVivanteSec(c, (secPrec && secPrec.lignes) || dz.sec) : null;
     };
     const deduits = new Set();
     Object.keys(dz.sec).forEach(c => {
       let q = num(dz.sec[c]);
       const v = cleVivante(c) || c;
       if (v && enLots[v] && !deduits.has(v)) { q -= num(enLots[v]); deduits.add(v); }
       q = Math.round(q * 1000) / 1000;
       if (!(q > 0)) return;
       const r = catalogueSec().filter(x => typeof x === 'object' && x.id === String(c).split('|')[1])[0];
       sec.push({ id: c, cle: c, produit: libelleSec(c), qte: q, unite: (r && r.unite) || '', lot: '', dlc: '' });
     });
     /* DLC la plus proche d'abord, puis le reste par ordre alphabétique. */
     const tri = (a, b) => (a.dlc ? 0 : 1) - (b.dlc ? 0 : 1) ||
       String(a.dlc).localeCompare(String(b.dlc)) || String(a.produit).localeCompare(String(b.produit), 'fr');
     return { froid: froid.sort(tri), sec: sec.sort(tri), partiel: false };
   }
   
   async function alertesDLC() {
     const ferme = await stockFerme();
     const out = [];
     for (const a of ferme) {
       if (!a.dlc) continue;
       const reste = Math.round((new Date(a.dlc + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 864e5);
       if (reste > STOCK.alerteDlcJours) continue;
       out.push(Object.assign({}, a, {
         reste: reste,
         niveau: reste < 0 ? 'rouge' : reste <= STOCK.alerteCritiqueJours ? 'orange' : 'jaune'
       }));
     }
     return out.sort((x, y) => x.reste - y.reste);
   }
   
   async function ouvrirArticle(id, lot) {
     const l = await DB.get('stock:ferme', []);
     const a = l.filter(x => x.id === id)[0];
     if (!a) return null;
     a.ouvert = true; a.ouvertLe = today(); a.ouvertPar = STATE.user.prenom;
     a.lotOuverture = lot || a.lot || '';
     a.qte = Math.max(0, num(a.qte) - 1);
     if (a.qte > 0) {                       // il reste des unités fermées du même lot
       l.push(Object.assign({}, a, { id:uid(), ouvert:false, qte:a.qte, ouvertLe:null, ouvertPar:null }));
       a.qte = 1;
     }
     await DB.set('stock:ferme', l);
     await feed('ok', STATE.user.prenom + ' a ouvert ' + a.produit + ' (lot ' + a.lotOuverture + ')');
     return a;
   }
   
   /* =============================================================================
      D. RÉCEPTION DE LIVRAISON
      ========================================================================== */
   /* -----------------------------------------------------------------------------
      RÉCEPTION À CONFIRMER
      Comme l'inventaire : ce que l'équipe réceptionne ne touche pas le stock
      réel tant qu'un manager ne l'a pas confirmé. Un bon mal lu (12 bacs au
      lieu de 2) ajoutait sinon des bacs fantômes que seul le prochain
      inventaire révélait, en perte. La réception elle-même (température,
      conformités, DLC) est tracée tout de suite : c'est le registre sanitaire.
      Plusieurs réceptions peuvent attendre en même temps (deux livraisons).
      -------------------------------------------------------------------------- */
   const CLE_RECEPTION_ATTENTE = 'reception:attente';

   /* La liste n'est jamais vidée : une réception traitée est marquée
      « traite » (confirmée ou écartée). Sous « reception: », la liste est
      réunie avec celle du serveur à chaque écriture ; une ligne retirée y
      reviendrait, et serait confirmée une seconde fois. */
   async function receptionsEnAttente() {
     try { return (await DB.get(CLE_RECEPTION_ATTENTE, [])).filter(r => r && r.id && !r.traite && (r.lignes || []).length); }
     catch (e) { return []; }
   }

   function bandeauReceptions(liste) {
     if (!liste.length) return '';
     const n = liste.length;
     return '<div class="alerte warn" style="margin-bottom:14px"><div style="flex:1;min-width:0">' +
       '<b>' + n + ' ' + accord(n, 'réception', 'réceptions') + ' à confirmer</b>' +
       '<p>' + liste.map(r => esc(r.fournisseur) + ' · ' + esc(r.numero || 'sans n°') + ' (' + esc(r.par || '—') + ')').join(', ') +
       '. Le stock ne change qu’après la confirmation d’un manager.</p></div>' +
       (STATE.user && STATE.user.role === 'manager'
         ? '<button class="btn menthe sm" id="rc-verif">Vérifier</button>' : '') + '</div>';
   }

   /* Écran du manager : quantités modifiables, puis confirmer ou écarter. */
   async function verifierReceptions() {
     if (!(STATE.user && STATE.user.role === 'manager')) {
       return toast('Seul un manager peut confirmer une réception', 'erreur');
     }
     const liste = await receptionsEnAttente();
     if (!liste.length) { toast('Aucune réception à confirmer'); return rendre(STATE.view); }
     const r = liste[0];
     const qtes = r.lignes.map(l => l.qte);
     /* Sec non reconnu : le manager dit si c'est un article existant, un
        nouveau (ajouté au catalogue), ou rien (compté au prochain inventaire). */
     if (typeof chargerCatalogueSec === 'function') { try { await chargerCatalogueSec(); } catch (e) {} }
     const rappro = r.lignes.map(() => '');
     const optionsSec = () => '<option value="">Ne pas l’ajouter (compté au prochain inventaire)</option>' +
       '<optgroup label="Nouvel article, dans la section…">' + (typeof SEC_SECTIONS !== 'undefined' ? SEC_SECTIONS : []).map(sc => {
         const id = typeof sc === 'string' ? sc : sc.id;
         return '<option value="neuf|' + esc(id) + '">Nouveau · ' + esc(id) + '</option>'; }).join('') + '</optgroup>' +
       '<optgroup label="Article existant">' + (typeof catalogueSec === 'function' ? catalogueSec() : [])
         .filter(x => x && typeof x === 'object' && !x.masque)
         .map(x => (x.variantes && x.variantes.length ? x.variantes : ['']).filter(v => !cleVivanteSecSeule('sec|' + x.id + '|' + v)).map(v =>
           '<option value="' + esc('sec|' + x.id + '|' + v) + '">' + esc(x.nom + (v ? ' · ' + v : '')) + '</option>').join('')).join('') +
       '</optgroup>';
     const lieuLigne = (l, i) => l.famille === 'sec'
       ? (l.cle ? 'au stock du sec : ' + esc(libelleSec(l.cle)) + ' · '
         : '</div><select data-rap="' + i + '" style="margin-top:6px;width:100%">' + optionsSec() + '</select><div class="mini">')
       : (l.cle && typeof libelleArticle === 'function' ? 'au stock : ' + esc(libelleArticle(l.cle)) + ' · ' : '');
     showSheet(
       '<h2 id="sheet-titre">Réception à confirmer</h2>' +
       '<p class="sub">' + esc(r.fournisseur) + ' · ' + esc(r.numero || 'sans n°') + ' · saisie par ' + esc(r.par || '—') +
       ' le ' + esc(fmtD(r.jour)) + (liste.length > 1 ? ' · ' + (liste.length - 1) + ' autre' + (liste.length > 2 ? 's' : '') + ' ensuite' : '') + '</p>' +
       '<div class="alerte info"><span class="ai">•</span><div><b>Comparez au bon papier</b>' +
       '<p>Corrigez une quantité si besoin. Mettre 0 retire la ligne. Le stock ne change pas tant que vous ne confirmez pas.</p></div></div>' +
       '<div class="stack" style="margin-top:14px">' + r.lignes.map((l, i) =>
         '<div class="rang"><div style="flex:1;min-width:0"><b>' + esc(l.produit) + '</b>' +
         '<div class="mini">' + lieuLigne(l, i) + (l.lot ? 'lot ' + esc(l.lot) : 'sans lot') + ' · ' + (l.dlc ? 'DLC ' + esc(fmtD(l.dlc)) : 'sans DLC') + '</div></div>' +
         '<input type="number" min="0" step="1" inputmode="numeric" data-q="' + i + '" value="' + esc(qtes[i]) + '" style="width:76px;text-align:center"></div>').join('') +
       '</div>' +
       '<div class="actions"><button class="btn clair" data-fermer>Laisser en attente</button>' +
       '<button class="btn menthe" id="rv-ok">Confirmer l’entrée en stock</button></div>' +
       '<button class="btn clair bloc" id="rv-ecarter" style="margin-top:10px">Écarter cette réception</button>');
     $$('[data-q]').forEach(inp => inp.oninput = () => { qtes[+inp.dataset.q] = inp.value; });
     $$('[data-rap]').forEach(sel => sel.onchange = () => { rappro[+sel.dataset.rap] = sel.value; });
     $('#rv-ecarter').onclick = () => confirmer('Écarter cette réception ?',
       'Rien n’entrera au stock pour ce bon. La réception reste tracée au registre.', 'Écarter',
       async () => {
         if (!(await marquerReceptionTraitee(r.id, 'ecartee'))) return;
         if (typeof retirerReceptionSec === 'function') { try { await retirerReceptionSec(r.id); } catch (e) {} }
         await feed('warn', STATE.user.prenom + ' a écarté l’entrée en stock du bon ' + (r.numero || 'sans n°') + ' (' + (r.par || '—') + ')');
         toast('Réception écartée du stock');
         if ((await receptionsEnAttente()).length) return verifierReceptions();
         rendre(STATE.view);
       }, verifierReceptions, 'Retour');
     let enCours = false;
     $('#rv-ok').onclick = async () => {
       if (enCours) return;
       if (qtes.some(q => q === '' || !(num(q) >= 0) || !Number.isInteger(num(q)))) return toast('Quantité invalide : un nombre entier', 'erreur');
       enCours = true;
       try {
         /* Articles nouveaux créés avant de marquer : un échec laisse la
            réception en attente plutôt que perdue. */
         const cles = r.lignes.map(l => l.cle);
         for (let i = 0; i < r.lignes.length; i++) {
           const l = r.lignes[i];
           if (l.famille !== 'sec' || l.cle || !(num(qtes[i]) > 0)) continue;
           if (/^neuf\|/.test(rappro[i])) {
             /* Retenue dans rappro : un nouvel essai ne la recrée pas. */
             try { cles[i] = rappro[i] = await ajouterArticleSecRecu(l.produit, rappro[i].slice(5)); }
             catch (e) { return toast('Ajout au catalogue impossible, réessayez', 'erreur'); }
           } else cles[i] = rappro[i];
         }
         /* Sec écrit avant de marquer : un échec laisse la réception en
            attente. Id par ligne du bon : un second iPad n'ajoute rien. */
         const secRecus = [];
         r.lignes.forEach((l, i) => { if (l.famille === 'sec' && cles[i] && num(qtes[i]) > 0) secRecus.push({ cle:cles[i], q:num(qtes[i]), i:i }); });
         if (secRecus.length) await ajouterReceptionSec(secRecus, { id:r.id, at:r.at, bl:r.numero, par:STATE.user.prenom });
         /* Marquée d'abord : un second iPad qui confirme ensuite la trouve
            traitée et n'ajoute pas les bacs une seconde fois. */
         if (!(await marquerReceptionTraitee(r.id, 'confirmee'))) {
           /* Écartée entre-temps sur un autre appareil : le sec écrit à
              l'instant ne doit pas rester au stock. */
           const deja = (await DB.get(CLE_RECEPTION_ATTENTE, [])).filter(x => x && x.id === r.id)[0];
           if (secRecus.length && (!deja || deja.traite !== 'confirmee')) { try { await retirerReceptionSec(r.id); } catch (e) {} }
           return;
         }
         let n = 0;
         for (let i = 0; i < r.lignes.length; i++) {
           const l = r.lignes[i], q = num(qtes[i]);
           if (!(q > 0)) continue;
           /* Sec : journal du sec (stock attendu = comptage + réceptions). */
           if (l.famille === 'sec') {
             if (cles[i]) n += q;
             continue;
           }
           /* Daté de la livraison, pas de la confirmation (voir ajouterMouvement). */
           await ajouterMouvement('reception', l.cle, q, { lot:l.lot, bl:r.numero, dlc:l.dlc, famille:l.famille, at:r.at });
           n += q;
         }
         const corrige = r.lignes.some((l, i) => num(qtes[i]) !== num(l.qte));
         /* Le manager a validé chaque ligne gardée : l'appli retient l'article
            de chaque référence pour les prochains bons. */
         if (typeof apprendreBL === 'function') {
           try { await apprendreBL(r.lignes.map((l, i) => Object.assign({}, l, { cle:cles[i] })).filter((l, i) => num(qtes[i]) > 0)); } catch (e) {}
         }
         await feed('ok', STATE.user.prenom + ' a confirmé l’entrée en stock du bon ' + (r.numero || 'sans n°') +
           ' (' + (r.par || '—') + ')' + (corrige ? ', quantités corrigées' : ''));
         closeSheet();
         /* Livraison antérieure au dernier inventaire : il l'a déjà comptée,
            le journal écarte le mouvement. */
         const toutSec = r.lignes.every((l, i) => !(num(qtes[i]) > 0) || l.famille === 'sec');
         const inv = await DB.get(toutSec ? 'stock:sec' : 'stock:inventaire', null);
         toast(inv && inv.at && inv.at >= r.at
           ? 'Confirmée. L’inventaire du ' + fmtD(inv.jour) + ' comptait déjà cette livraison : stock inchangé'
           : n + ' ' + accord(n, 'unité ajoutée', 'unités ajoutées') + ' au stock');
         if ((await receptionsEnAttente()).length) return verifierReceptions();
         rendre(STATE.view);
       } finally { enCours = false; }
     };
   }

   /* Marque une réception traitée. false si elle l'est déjà (confirmée ou
      écartée entre-temps sur un autre appareil). */
   async function marquerReceptionTraitee(id, etat) {
     const liste = await DB.get(CLE_RECEPTION_ATTENTE, []);
     const r = liste.filter(x => x && x.id === id)[0];
     if (!r || r.traite) {
       toast('Cette réception a déjà été confirmée ou écartée', 'erreur');
       rendre(STATE.view);
       return false;
     }
     r.traite = etat; r.traitePar = STATE.user.prenom; r.traiteAt = nowISO();
     await DB.set(CLE_RECEPTION_ATTENTE, liste);
     return true;
   }
   /* Historique : l'écran ne montrait que « Reçu aujourd'hui ». Chaque
      réception est pourtant gardée par jour (« reception:<jour> ») : on relit
      les 30 jours précédents, par paquets de cinq (Wi-Fi lent). */
   let _histoJeton = 0;
   async function historiqueReceptions() {
     const jeton = ++_histoJeton;
     const jours = [];
     for (let i = 1; i <= 30; i++) jours.push(addD(today(), -i));
     showSheet('<h2 id="sheet-titre">Historique des réceptions</h2><p class="sub" id="rh-sub">Chargement…</p>');
     /* Lot de lectures : hors rendu, prelire ne fait rien sans lui. */
     const lot = typeof DB.ouvrirLot === 'function' ? DB.ouvrirLot() : null;
     const lus = [];
     let attente = [];
     try {
       if (typeof DB.prelire === 'function') DB.prelire(jours.map(d => 'reception:' + d).concat([CLE_RECEPTION_ATTENTE]));
       attente = await DB.get(CLE_RECEPTION_ATTENTE, []).catch(() => []);
       for (let i = 0; i < jours.length; i += 5) {
         lus.push(...await Promise.all(jours.slice(i, i + 5).map(d => DB.get('reception:' + d, []).catch(() => []))));
       }
     } finally { if (lot !== null) DB.fermerLot(lot); }
     if (jeton !== _histoJeton) return;   // rouvert entre-temps : seul le dernier affiche
     /* Même statut que « Reçu aujourd'hui » : stock à confirmer, écarté. */
     const traite = {};
     (attente || []).forEach(x => { if (x && x.id) traite[x.id] = x.traite || 'attente'; });
     const statut = r => r.refuse ? pastille('bad', 'Refusée')
       : traite[r.id] === 'attente' ? pastille('warn', 'Stock à confirmer')
       : traite[r.id] && traite[r.id] !== 'confirmee' ? pastille('warn', 'Stock écarté')
       : pastille('ok', 'Conforme');
     const blocs = jours.map((d, i) => ({ d: d, l: (lus[i] || []).filter(r => r && typeof r === 'object') }))
       .filter(x => x.l.length);
     const type = r => r.type === 'sec' ? 'Sec, sans sonde'
       : (r.type === 'mixte' ? 'Froid et sec' : 'Froid') + ' · sonde ' + (r.temp === '' || r.temp === undefined ? '—' : esc(r.temp) + ' °C');
     const html = blocs.length ? blocs.map(x =>
       '<div class="entete"><h4>' + fmtD(x.d) + '</h4><span class="pousse mini num">' + x.l.length + ' ' + accord(x.l.length, 'bon') + '</span></div>' +
       '<div class="stack">' + x.l.map(r => {
         const lignes = r.lignes || [];
         return carte('<div class="rang"><div style="flex:1;min-width:0"><b>' + esc(r.fournisseur || '—') + ' · ' + esc(r.numero || 'sans n°') + '</b>' +
           '<div class="mini">' + type(r) + ' · ' + esc(r.par || '—') + (r.at ? ' à ' + heure(r.at) : '') + '</div></div>' +
           statut(r) + '</div>' +
           (lignes.length ? '<details style="margin-top:8px"><summary class="mini">' + lignes.length + ' ' + accord(lignes.length, 'référence') + '</summary>' +
             '<div class="dense"><div class="dense-scroll">' + lignes.map(l =>
               '<div class="dl"><span class="c1">' + esc(l.produit || '') + (l.lot ? ' · ' + esc(l.lot) : '') + '</span>' +
               '<span class="c w num">' + esc(l.qte === undefined ? '' : l.qte) + '</span>' +
               '<span class="c ww">' + (l.dlc ? fmtDC(l.dlc) : '—') + '</span></div>').join('') + '</div></div></details>' : ''),
           r.refuse ? 'corail' : 'menthe');
       }).join('') + '</div>').join('')
       : vide('🗂️', 'Aucune réception sur les 30 derniers jours.');
     const sub = document.getElementById('rh-sub');
     if (!sub) return;   // feuille fermée entre-temps
     sub.textContent = 'Les 30 jours précédents. Les réceptions du jour sont sur l’écran.';
     sub.insertAdjacentHTML('afterend', html);
   }

   V.reception = async function () {
     const j = STATE.jour;
     const recus = (await DB.get('reception:' + j, []));
     const ferme = await stockFermeParLieu();
     const enAttente = await receptionsEnAttente();
     /* Lecture plus longue : l'utilisateur a pu changer d'écran entre-temps. */
     if (STATE.view !== 'reception') return;
     const nFerme = ferme.froid.length + ferme.sec.length;
     const tableFerme = (titre, l) =>
       '<div class="entete"><h4>' + titre + '</h4><span class="pousse mini num">' + l.length + ' ' + accord(l.length, 'article') + '</span></div>' +
       (l.length
         ? '<div class="dense"><div class="dense-h"><span class="c1">Produit</span>' +
           '<span class="c w">Qté</span><span class="c ww">DLC</span></div><div class="dense-scroll">' +
           l.map(a =>
             '<div class="dl"><span class="c1">' + esc(a.produit) + (a.lot ? ' · ' + esc(a.lot) : '') + '</span>' +
             '<span class="c w num">' + a.qte + ' ' + esc(a.unite ? accord(a.qte, a.unite) : '') + '</span>' +
             '<span class="c ww">' + (a.dlc ? fmtDC(a.dlc) : '—') + '</span></div>').join('') + '</div></div>'
         : '<p class="mini">Rien en stock.</p>');
   
     $('#page').innerHTML =
       bandeauReceptions(enAttente) +
       carte(entete('🚚', 'Réception d’une livraison',
         'Deux scans : le bon de livraison, puis la DLC de chaque produit entrant.') +
         '<button class="btn ciel bloc xl" id="scan-bl">1. Scanner le bon de livraison</button>' +
         '<button class="btn clair bloc" id="saisie-bl" style="margin-top:10px">Saisir sans scanner</button>', 'ciel') +
   
       (recus.length
         ? '<div class="entete"><h3>Reçu aujourd’hui</h3></div><div class="stack">' + recus.map(r =>
             carte('<div class="rang">' +
               '<div style="flex:1;min-width:0"><b>' + esc(r.fournisseur) + ' · ' + esc(r.numero) + '</b>' +
               '<div class="mini">' + r.lignes.length + ' ' + accord(r.lignes.length, 'référence') + (r.type === 'sec' ? ' · sec, sans sonde' : ' · sonde ' + (r.temp === '' ? '—' : r.temp + ' °C')) +
               ' · ' + esc(r.par) + ' à ' + heure(r.at) + '</div></div>' +
               (r.refuse ? pastille('bad', 'Refusée') : enAttente.some(x => x.id === r.id) ? pastille('warn', 'Stock à confirmer') : pastille('ok', 'Conforme')) + '</div>',
               r.refuse ? 'corail' : 'menthe')).join('') + '</div>'
         : '') +
   
       '<button class="btn clair bloc" id="rc-histo" style="margin-top:12px">Historique des réceptions (30 jours)</button>' +

       '<div class="entete"><h3>Stock fermé</h3><span class="pousse mini num">' + nFerme + ' ' + accord(nFerme, 'article') + '</span></div>' +
       (nFerme
         ? tableFerme('Froid', ferme.froid) + tableFerme('Sec', ferme.sec) +
           '<p class="mini">DLC « — » : compté à l’inventaire sans réception datée.</p>'
         : vide('📦', 'Aucun article en stock fermé.')) +
       (ferme.partiel ? '<p class="mini">Stock du jour illisible : seuls les lots datés sont affichés.</p>' : '');
   
     const bv = $('#rc-verif'); if (bv) bv.onclick = verifierReceptions;
     $('#rc-histo').onclick = historiqueReceptions;
     $('#scan-bl').onclick = async () => {
       const r = await scannerPhoto('bl');
       if (!r) return;
       formulaireReception({ fournisseur:r.fournisseur || FOURNISSEUR.nom, numero:r.numero || r.lot || '', lignes:r.lignes || [] });
     };
     $('#saisie-bl').onclick = () => formulaireReception({ fournisseur:FOURNISSEUR.nom, numero:'', lignes:[] });
   
     const TYPES_LIVRAISON = [
       { id:'froid', label:'❄️ Froid' }, { id:'sec', label:'📦 Sec' }, { id:'mixte', label:'❄️ + 📦 Froid et sec' }];
     function formulaireReception(bl) {
       showSheet(
         '<h2 id="sheet-titre">Contrôle à réception</h2>' +
         '<p class="sub">Ce contrôle est exigé par la fiche de traçabilité. Il conditionne l’acceptation.</p>' +
         '<div class="grid g2">' +
         '<div class="champ"><label class="f">Fournisseur</label><input type="text" id="rc-f" value="' + esc(bl.fournisseur) + '"></div>' +
         '<div class="champ"><label class="f">N° de bon</label><input type="text" id="rc-n" value="' + esc(bl.numero) + '"></div></div>' +
         /* Sec et froid séparés : la sonde ne concerne que le froid. Une
            livraison de sec seul n'a pas de température à prendre. */
         '<div style="margin-top:14px"><label class="f">Type de livraison</label><div class="chips" id="rc-type">' +
         TYPES_LIVRAISON.map(x => '<button type="button" class="chip' + (x.id === 'froid' ? ' on' : '') + '" data-type="' + x.id + '">' + x.label + '</button>').join('') +
         '</div></div>' +
         '<div class="champ" id="rc-t-champ" style="margin-top:14px"><label class="f" id="rc-t-lib">Température du produit froid sondé (°C)</label>' +
         '<input type="number" step="0.1" id="rc-t" placeholder="Ex. −18"></div>' +
         '<p class="mini" id="rc-t-sec" style="margin-top:14px;display:none">Livraison de sec : pas de température à prendre.</p>' +
         '<div style="margin-top:14px"><label class="f">Conformités</label><div class="chips" id="rc-c">' +
         RECEPTION.conformites.map(c => '<button type="button" class="chip menthe on" data-c="' + c.id + '">✅ ' + esc(c.label) + '</button>').join('') +
         '</div></div>' +
         '<div id="rc-alerte"></div>' +
         '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
         '<button class="btn menthe" id="rc-ok">Saisir les produits</button></div>');
   
       const conf = {}; RECEPTION.conformites.forEach(c => conf[c.id] = true);
       $$('#rc-c [data-c]').forEach(b => b.onclick = () => {
         const on = !b.classList.contains('on');
         b.classList.toggle('on', on);
         b.textContent = (on ? '✅ ' : '❌ ') + RECEPTION.conformites.filter(x => x.id === b.dataset.c)[0].label;
         conf[b.dataset.c] = on;
         controle();
       });
       $('#rc-t').oninput = controle;
       let type = 'froid';
       $$('#rc-type [data-type]').forEach(b => b.onclick = () => {
         type = b.dataset.type;
         $$('#rc-type [data-type]').forEach(x => x.classList.toggle('on', x === b));
         $('#rc-t-champ').style.display = type === 'sec' ? 'none' : '';
         $('#rc-t-sec').style.display = type === 'sec' ? '' : 'none';
         $('#rc-t-lib').textContent = type === 'mixte' ? 'Température d’un produit froid de la livraison (°C)' : 'Température du produit froid sondé (°C)';
         sansTempVu = false;
         controle();
       });
       /* Sec : une température tapée avant de changer de type n'est ni
          contrôlée ni enregistrée. */
       const tempSaisie = () => type === 'sec' ? '' : $('#rc-t').value;

       function controle() {
         const t = tempSaisie();
         const tropChaud = t !== '' && num(t) > RECEPTION.tempMax;
         const nonConf = Object.keys(conf).filter(k => !conf[k]);
         $('#rc-alerte').innerHTML = (tropChaud || nonConf.length)
           ? '<div class="alerte bad" style="margin-top:14px"><span class="ai">▲</span><div><b>Livraison à refuser</b>' +
             '<p>' + (tropChaud ? 'Produit relevé à ' + t + ' °C, au-dessus de ' + RECEPTION.tempMax + ' °C. ' : '') +
             (nonConf.length ? nonConf.length + ' ' + accord(nonConf.length, 'point de conformité non validé', 'points de conformité non validés') + '. ' : '') +
             'Notez le motif et prévenez le manager.</p></div></div>'
           : '';
       }
   
       let ouvre = false, sansTempVu = false;
       $('#rc-ok').onclick = async () => {
         if (ouvre) return;
         /* Température prise à la sonde : obligatoire dès qu'il y a du froid
            (point critique de l'audit). Un second appui passe outre (sonde
            absente) ; le pré-audit le signalera. Sec seul : rien à prendre. */
         if (type !== 'sec' && $('#rc-t').value === '' && !sansTempVu) {
           sansTempVu = true;
           return toast('Température non saisie : obligatoire pour le froid. Touchez encore pour continuer sans', 'erreur');
         }
         /* Type et température figés avant l'attente : un changement de type
            pendant le chargement passerait sans le rappel ci-dessus. */
         const typeChoisi = type, t = tempSaisie();
         ouvre = true;
         const memo = typeof memoBL === 'function' ? await memoBL() : {};
         if (typeof chargerCatalogueSec === 'function') { try { await chargerCatalogueSec(); } catch (e) {} }
         ouvre = false;
         const refuseConf = Object.keys(conf).some(k => !conf[k]);
         const refuse = (t !== '' && num(t) > RECEPTION.tempMax) || refuseConf;
         lignesReception({ fournisseur:$('#rc-f').value.trim(), numero:$('#rc-n').value.trim(),
                           type:typeChoisi, temp:t, conf:conf, refuse:refuse, refuseConf:refuseConf, lignes:bl.lignes }, memo);
       };
     }
   
     /* Saveur de fam.saveurs reconnue dans un libellé de bon de livraison.
        D'abord la saveur entière contenue dans le libellé, sinon un mot du
        libellé qui partage ses cinq premières lettres avec la saveur. */
     function saveurDepuisLibelle(saveurs, libelle) {
       const nrm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z]/g,'');
       /* Le bon écrit « Vanille » en français, le catalogue « Vaniglia » :
          les cinq premières lettres diffèrent (vanil / vanig). */
       libelle = String(libelle || '').replace(/vanille/gi, 'Vaniglia');
       const tout = nrm(libelle);
       if (!tout) return null;
       const exact = saveurs.filter(sv => nrm(sv) && tout.indexOf(nrm(sv)) >= 0)
         .sort((a, b) => nrm(b).length - nrm(a).length)[0];
       if (exact) return exact;
       const mots = String(libelle).split(/[\s,;:\/\-]+/).map(nrm).filter(m => m.length >= 5);
       return saveurs.filter(sv => {
         const a = nrm(sv);
         return a.length >= 5 && mots.some(m => m.slice(0,5) === a.slice(0,5));
       })[0] || null;
     }

     /* Produits proposés à la saisie d'une ligne, rangés froid ou sec.
        fam : famille de FAMILLES_PRODUIT, l'article entre au stock à la
        confirmation. Sans fam : référence du catalogue du sec, qui ne se
        suit pas en mouvements mais se compte à l'inventaire du sec. */
     function catalogueReception() {
       const out = [];
       const auSec = f => f.lieu === 'sec' || f.stock === 'sec';
       /* Parfums et saveurs retirés au catalogue : plus proposés à la main. */
       const actif = (f, sv) => typeof froidActif !== 'function' || froidActif(f, sv);
       PARFUMS.filter(p => actif('glace', p)).forEach(p => out.push({ nom:'Glace ' + p, lieu:'froid', fam:'glace', parfum:p, unite:'bac' }));
       FAMILLES_PRODUIT.filter(f => f.id !== 'glace').forEach(f => {
         const lieu = auSec(f) ? 'sec' : 'froid';
         const unite = STOCK.unites.indexOf(f.unite) >= 0 ? f.unite : 'unité';
         if (f.parfums && f.saveurs && f.saveurs.length) {
           f.saveurs.filter(sv => actif(f.id, sv)).forEach(sv => out.push({ nom:f.libelle + ' ' + sv, lieu:lieu, fam:f.id, parfum:sv, unite:unite }));
         } else if (actif(f.id, '')) {
           out.push({ nom:f.libelle, lieu:lieu, fam:f.id, parfum:'', unite:unite });
         }
       });
       /* Les références du sec déjà couvertes par une famille (crème,
          coulis, toppings) ne sont pas proposées deux fois. */
       const dejaFam = FAMILLES_PRODUIT.filter(auSec).map(f => f.refSec || f.id);
       (typeof catalogueSec === 'function' ? catalogueSec() : []).forEach(r => {
         if (!r || r.masque || dejaFam.indexOf(r.id) >= 0) return;
         const unite = STOCK.unites.indexOf(r.unite) >= 0 ? r.unite : 'unité';
         (r.variantes && r.variantes.length ? r.variantes : ['']).forEach(v =>
           out.push({ nom:r.nom + (v ? ' · ' + v : ''), lieu:'sec', fam:'', parfum:'', unite:unite, cle:'sec|' + r.id + '|' + v }));
       });
       return out;
     }

     function lignesReception(bl, memo) {
       const catalogue = catalogueReception();
       const nrmC = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
       const propositions = (l, texte) => {
         const mots = nrmC(texte).split(/\s+/).filter(Boolean);
         return catalogue.filter(c => c.lieu === (l.lieu || 'froid') &&
           mots.every(m => nrmC(c.nom).indexOf(m) >= 0)).slice(0, 8);
       };
       const puces = (l, i, texte) => propositions(l, texte).map(c =>
         '<button type="button" class="chip' + (l.choix && l.choix.nom === c.nom ? ' on' : '') +
         '" data-choix="' + i + '" data-nom="' + esc(c.nom) + '">' + esc(c.nom) + '</button>').join('');
       const lignes = (bl.lignes || []).map(l => ({
         /* Lot et unité lus sur le bon ; quantité illisible laissée vide, pour
            qu'elle soit saisie plutôt qu'enregistrée à 1 par défaut. */
         produit:l.parfum || l.ref || '', ref:l.ref || '', lu:l.parfum || l.ref || '', qte:l.bacs || '', unite:l.unite || 'bac', lot:l.lot || '', lotCorrige:!!l.lotCorrige, qteDouteuse:!!l.qteDouteuse, tailleDeduite:!!l.tailleDeduite, dlc:'', taille:l.taille || ''
       }));
       /* Livraison déclarée sec seul : les lignes partent au sec. Une ligne
          remise au froid (ou un article de froid reconnu) fait apparaître la
          température ici : pas de froid reçu sans sonde. */
       const secSeul = bl.type === 'sec';
       const froidDansSec = () => secSeul && lignes.some(l => String(l.produit || '').trim() && (l.lieu || 'froid') !== 'sec');
       let sansTemp2Vu = false;
       const nouvelleLigne = () => secSeul ? { produit:'', qte:1, unite:'unité', lot:'', dlc:'', lieu:'sec' }
                                           : { produit:'', qte:1, unite:'bac', lot:'', dlc:'' };
       if (secSeul) lignes.forEach(l => { l.lieu = 'sec'; });
       if (!lignes.length) lignes.push(nouvelleLigne());
       /* Référence déjà confirmée par un manager : l'article appris remplace
          le nom lu, souvent abîmé (voir apprendreBL). */
       /* Sec : référence Amorino connue (CODES_AMORINO) ou déjà confirmée
          par un manager → article du sec choisi d'office, quantité du bon
          convertie en unités comptées (« par »). Aucun prix n'est touché. */
       const choixSec = (l, cle, par) => {
         const c = catalogue.filter(x => x.cle === cle)[0] ||
           { nom:libelleSec(cle), lieu:'sec', fam:'', parfum:'', unite:'unité', cle:cle };
         l.lieu = 'sec'; l.choix = c; l.produit = l.lu = c.nom; l.unite = c.unite; l.facteur = par || 1;
       };
       lignes.forEach(l => {
         if (!l.ref || typeof secDepuisCode !== 'function') return;
         const sd = secDepuisCode(l.ref);
         const a = memo && typeof cleMemoRef === 'function' ? memo[cleMemoRef(l.ref)] : null;
         if (sd && sd.vivante) {
           /* Coulis, toppings… : entrée de la famille, comme un choix au catalogue. */
           const f = litArticle(sd.vivante);
           const c = catalogue.filter(x => x.fam === f.famille && x.parfum === f.parfum)[0];
           if (c) { l.codeSec = 'code'; l.lieu = c.lieu; l.choix = c; l.produit = l.lu = c.nom; l.unite = c.unite; l.facteur = sd.par; }
         } else if (sd) { l.codeSec = 'code'; choixSec(l, sd.cle, sd.par); }
         else if (a && /^sec\|/.test(a.cle || '') && clesSecConnues().has(a.cle) && !cleVivanteSecSeule(a.cle)) { l.codeSec = 'memo'; choixSec(l, a.cle, 1); }
       });
       lignes.forEach(l => {
         if (l.codeSec) return;
         const a = memo && l.ref && typeof cleMemoRef === 'function' ? memo[cleMemoRef(l.ref)] : null;
         if (!a || !a.cle || /^sec\|/.test(a.cle)) return;
         /* Une seule confirmation ne suffit pas à passer outre un nom bien lu :
            une association fausse s'imposerait à chaque bon. */
         if (!((a.vu || 1) >= 2 || !parfumDepuisDesignation(l.lu))) return;
         const art = litArticle(a.cle);
         l.appris = a.cle;
         /* Article de froid déjà confirmé : il reste au froid, même sur un
            bon déclaré sec (la température sera alors demandée). */
         if (secSeul) {
           const fa = FAMILLES_PRODUIT.filter(f => f.id === art.famille)[0];
           if (!fa || !(fa.lieu === 'sec' || fa.stock === 'sec')) l.lieu = 'froid';
         }
         l.produit = l.lu = libelleArticle(a.cle);
         if (art.taille) { l.taille = art.taille; l.tailleDeduite = false; }
       });
   
       /* showSheet et non #sheet-corps : le scan d'une DLC remplace la feuille
          par celle du cadrage puis la ferme. Réécrite dans une feuille fermée,
          la réception en cours (bon, conformités, lignes) disparaissait. */
       const rendre2 = () => {
         showSheet(
           '<h2 id="sheet-titre">Produits entrants</h2>' +
           '<p class="sub">' + esc(bl.fournisseur) + ' · ' + esc(bl.numero) +
           (bl.refuse ? ' · <b style="color:var(--corail-d)">livraison refusée</b>' : '') + '</p>' +
           (froidDansSec()
             ? '<div class="alerte warn" style="margin-bottom:12px"><span class="ai">❄️</span><div><b>Produit de froid dans cette livraison</b>' +
               '<p>Elle sera enregistrée « froid et sec ». Sondez un produit froid.</p>' +
               '<div class="champ" style="margin-top:8px"><label class="f">Température du produit froid sondé (°C)</label>' +
               '<input type="number" step="0.1" id="rl-t" value="' + esc(bl.temp) + '" placeholder="Ex. −18"></div></div></div>'
             : '') +
           '<div class="stack">' + lignes.map((l, i) =>
             '<div class="card plat"><div class="champ"><label class="f">Produit</label>' +
             ('<div class="chips" style="margin-bottom:8px">' +
             ['froid', 'sec'].map(z => '<button type="button" class="chip' + ((l.lieu || 'froid') === z ? ' on' : '') +
               '" data-lieu="' + i + '" data-z="' + z + '">' + (z === 'froid' ? 'Froid' : 'Sec') + '</button>').join('') + '</div>') +
             '<input type="search" data-r="' + i + '.produit" value="' + esc(l.produit) + '" placeholder="Chercher dans le catalogue ou écrire le nom" autocomplete="off">' +
             '<div class="chips" data-sugg="' + i + '" style="margin-top:6px">' + (l.choix && l.produit === l.choix.nom ? '' : puces(l, i, l.produit)) + '</div>' +
             (l.appris && l.produit === l.lu ? '<p class="mini" style="margin-top:4px">Reconnu grâce aux livraisons précédentes (' + esc(l.ref) + ')</p>' : '') +
             (l.codeSec && l.choix && l.produit === l.choix.nom ? '<p class="mini" style="margin-top:4px">' +
               (l.codeSec === 'memo' ? 'Reconnu grâce aux livraisons précédentes (' + esc(l.ref) + '), à vérifier'
                 : 'Référence Amorino ' + esc(l.ref)) +
               (num(l.facteur) > 1 ? ' · 1 sur le bon = ' + num(l.facteur) + ' comptés à l’inventaire' : '') + '</p>' : '') + '</div>' +
             '<div class="grid g3" style="margin-top:10px">' +
             '<div class="champ"><label class="f">Quantité' + (l.qteDouteuse ? ' <b style="color:var(--corail-d)">à vérifier</b>' : '') + '</label><input type="number" min="1" data-r="' + i + '.qte" value="' + l.qte + '"></div>' +
             '<div class="champ"><label class="f">Unité</label><select data-r="' + i + '.unite">' +
             STOCK.unites.map(u => '<option' + (u === l.unite ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></div>' +
             '<div class="champ"><label class="f">N° de lot' + (l.lotCorrige ? ' <b style="color:var(--corail-d)">à vérifier</b>' : '') + '</label><input type="text" data-r="' + i + '.lot" value="' + esc(l.lot) + '"></div></div>' +
             '<div class="grid g2" style="margin-top:10px">' +
             '<div class="champ"><label class="f">DLC / DLUO</label>' +
             '<input type="date" data-r="' + i + '.dlc" value="' + l.dlc + '"></div>' +
             /* Sans ce choix, tout bac de glace reçu était compté en 5 L. */
             '<div class="champ"><label class="f">Taille du bac (glace)' + (l.tailleDeduite ? ' <b style="color:var(--corail-d)">à vérifier</b>' : '') + '</label><select data-r="' + i + '.taille">' +
             '<option value="">Lue dans le nom, sinon ' + FOURNISSEUR.tailleParDefaut + ' L</option>' +
             FOURNISSEUR.taillesBac.map(t => '<option value="' + t + '"' + (String(l.taille) === String(t) ? ' selected' : '') + '>' + t + ' L</option>').join('') +
             '</select></div></div>' +
             '<button class="btn clair sm bloc" data-scandlc="' + i + '" style="margin-top:10px">Scanner la DLC</button>' +
             '</div>').join('') + '</div>' +
           '<button class="btn clair bloc" id="rl-plus" style="margin-top:12px">+ Ajouter un produit</button>' +
           '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
           '<button class="btn menthe" id="rl-ok">Enregistrer la réception</button></div>');
         /* showSheet tient tout contenu pour neuf : sans cette ligne, un
            toucher du voile jetait sans confirmation le bon, la température,
            les conformités et les lignes déjà saisis. À cette étape, il y a
            toujours une saisie à perdre : celle de l'étape 1. */
         _feuilleModifiee = true;

         $$('[data-r]').forEach(inp => inp.oninput = () => {
           const [i, k] = inp.dataset.r.split('.');
           lignes[+i][k] = inp.value;
           /* Lot retapé à la main : il n'est plus « corrigé par la lecture ». */
           if (k === 'lot') lignes[+i].lotCorrige = false;
           if (k === 'qte') lignes[+i].qteDouteuse = false;
          if (k === 'taille') lignes[+i].tailleDeduite = false;
           if (k === 'produit') {
             const z = $('[data-sugg="' + i + '"]');
             if (z) { z.innerHTML = puces(lignes[+i], i, inp.value); brancherChoix(); }
           }
         });
         function brancherChoix() {
           $$('[data-choix]').forEach(b => b.onclick = () => {
             const l = lignes[+b.dataset.choix];
             const c = catalogue.filter(x => x.lieu === (l.lieu || 'froid') && x.nom === b.dataset.nom)[0];
             if (!c) return;
             l.choix = c; l.produit = c.nom; l.unite = c.unite;
             const sd = l.ref && typeof secDepuisCode === 'function' ? secDepuisCode(l.ref) : null;
             l.facteur = sd && (sd.cle === c.cle || (sd.vivante && c.fam && cleArticle(c.fam, c.parfum, '') === sd.vivante)) ? sd.par : 1;
             /* Le nom choisi ne porte pas de taille : sans taille saisie, le
                bac par défaut est signalé à vérifier. */
             if (c.fam === 'glace' && !num(l.taille)) l.tailleDeduite = true;
             rendre2();
           });
         }
         brancherChoix();
         $$('[data-lieu]').forEach(b => b.onclick = () => {
           const l = lignes[+b.dataset.lieu];
           /* Un produit choisi dans l'autre zone ne vaut plus. */
           if ((l.lieu || 'froid') !== b.dataset.z) l.choix = null;
           l.lieu = b.dataset.z;
           rendre2();
         });
         $$('[data-scandlc]').forEach(b => b.onclick = async () => {
           const i = +b.dataset.scandlc;
           const r = await scannerPhoto('etiquette');
           if (!r) return rendre2();          // scan annulé : la réception revient telle quelle
           /* La lecture « code » ne garde que chiffres et majuscules : « 15/11/2026 »
              revient « 15112026 », et l'expression jj/mm/aaaa ne trouvait jamais
              rien. extraireCarton lit les deux formes et retient l'expiration. */
           const c = (typeof extraireCarton === 'function') ? extraireCarton(r.texte || '') : null;
           const dlc = (c && c.expiration) || r.dluo || '';
           if (dlc) lignes[i].dlc = dlc;
           if (r.lot) lignes[i].lot = r.lot;
           if (r.parfum && !lignes[i].produit) lignes[i].produit = r.parfum;
           if (dlc) toast('DLC lue : ' + fmtD(dlc) + '. Vérifiez-la sur l’étiquette');
           else toast('Aucune date lisible : saisissez-la à la main', 'erreur');
           rendre2();
         });
         $('#rl-plus').onclick = () => { lignes.push(nouvelleLigne()); rendre2(); };
         const rlT = $('#rl-t');
         if (rlT) rlT.oninput = () => {
           bl.temp = rlT.value;
           bl.refuse = !!bl.refuseConf || (bl.temp !== '' && num(bl.temp) > RECEPTION.tempMax);
         };
         /* Alerte en quittant le champ : pendant la frappe, « −1 » avant « −18 »
            passait au-dessus de la limite. */
         if (rlT) rlT.onchange = () => {
           if (bl.temp !== '' && num(bl.temp) > RECEPTION.tempMax) toast('Produit relevé à ' + bl.temp + ' °C, au-dessus de ' + RECEPTION.tempMax + ' °C : livraison à refuser', 'erreur');
         };
         $('#rl-ok').onclick = enregistrer;
       };
   
       let enCours = false, sansDlcVu = '';
       async function enregistrer() {
         /* Double appui : une seule réception à la fois. */
         if (enCours) return;
         enCours = true;
         try { await enregistrer1(); } finally { enCours = false; }
       }
       async function enregistrer1() {
         const valides = lignes.filter(l => l.produit.trim());
         if (!valides.length) return toast('Saisissez au moins un produit', 'erreur');
         /* Bon déclaré sec mais produit de froid : température exigée comme
            à l'étape 1 (second appui passe outre). La livraison devient mixte. */
         const froidRecu = secSeul && valides.some(l => (l.lieu || 'froid') !== 'sec');
         if (froidRecu && bl.temp === '' && !sansTemp2Vu) {
           sansTemp2Vu = true;
           rendre2();
           return toast('Produit de froid : température obligatoire. Touchez encore pour continuer sans', 'erreur');
         }
         /* « 0 » enregistrait 1 bac (num(0) || 1). */
         const aZero = valides.filter(l => !(num(l.qte) > 0)).length;
         if (aZero) return toast(aZero + ' ' + accord(aZero, 'produit') + ' sans quantité : indiquez au moins 1', 'erreur');
         /* La DLC n'est pas sur le bon : elle est sur l'étiquette de chaque
            carton. La bloquer obligeait à 24 saisies pour un bon de 24 lignes.
            Premier appui : rappel ; second appui (mêmes lignes sans DLC) :
            on enregistre, ces lignes n'auront pas d'alerte de péremption. */
         const sansDlc = valides.filter(l => !l.dlc).length;
         const signature = valides.map((l, i) => l.dlc ? '' : i + ':' + l.produit).join('|');
         if (sansDlc && sansDlcVu !== signature) {
           sansDlcVu = signature;
           return toast(sansDlc + ' ' + accord(sansDlc, 'produit') + ' sans DLC : touchez encore « Enregistrer » pour continuer sans', 'erreur');
         }
   
         /* Après toutes les vérifications : un arrêt plus haut ne doit pas
            effacer la température saisie. */
         if (secSeul) {
           if (froidRecu) bl.type = 'mixte';
           else { bl.type = 'sec'; bl.temp = ''; bl.refuse = !!bl.refuseConf; }
         }
         const rec = { id:uid(), fournisseur:bl.fournisseur, numero:bl.numero, type:bl.type || 'froid', temp:bl.temp,
                       conf:bl.conf, refuse:bl.refuse, lignes:valides,
                       par:STATE.user.prenom, at:nowISO(), jour:today() };
         /* Ce qui entrera au stock, préparé maintenant mais écrit seulement à
            la confirmation d'un manager (même principe que l'inventaire). */
         const aStocker = [];
   
         /* Glace non reconnue (lait, cornets, parfum hors catalogue) : tracée pour
            sa DLC, mais pas ajoutée aux bacs de la chambre froide. */
         const horsStock = [], auSecSeul = []; let auStock = 0;
         if (!bl.refuse) {
        /* La réception incrémente le stock réel. C'est le seul enregistrement :
           l'ancien « stock fermé » tenait une comptabilité parallèle que les
           ouvertures ne décrémentaient pas — elle dérivait en silence. */
        for (const l of valides) {
          /* Article appris pour cette référence, nom non retouché : pris tel
             quel, sans redeviner famille, parfum ni taille. */
          if (l.appris && l.produit === l.lu) {
            const a = litArticle(l.appris);
            /* Taille changée à la main : même article, autre bac. */
            const cleA = a.taille && num(l.taille) && String(num(l.taille)) !== String(a.taille)
              ? cleArticle(a.famille, a.parfum, num(l.taille)) : l.appris;
            auStock++;
            aStocker.push({ cle:cleA, produit:l.produit.trim(), qte:num(l.qte), ref:l.ref || '',
                            lot:l.lot || '', dlc:l.dlc || '', famille:a.famille });
            continue;
          }
          /* Produit choisi dans le catalogue, nom non retouché : l'article est
             connu, sans rien deviner. Sec hors famille : tracé au registre,
             compté à l'inventaire du sec. */
          if (l.choix && l.produit === l.choix.nom) {
            const c = l.choix;
            if (!c.fam) {
              if (!c.cle) { auSecSeul.push(l.produit.trim()); continue; }
              /* Sec : entre au stock du sec à la confirmation, en unités
                 comptées (carton de 8 ramettes → 8). */
              auStock++;
              aStocker.push({ cle:c.cle, produit:l.produit.trim(), qte:num(l.qte) * (num(l.facteur) || 1), ref:l.ref || '',
                              lot:l.lot || '', dlc:l.dlc || '', famille:'sec' });
              continue;
            }
            const cleC = cleArticle(c.fam, c.parfum, c.fam === 'glace' ? (num(l.taille) || FOURNISSEUR.tailleParDefaut) : '');
            auStock++;
            aStocker.push({ cle:cleC, produit:l.produit.trim(), qte:num(l.qte) * (num(l.facteur) || 1), ref:l.ref || '',
                            lot:l.lot || '', dlc:l.dlc || '', famille:c.fam });
            continue;
          }
          const fam = devinerFamille(l.produit);
          /* Rangé au sec sans article choisi : le manager dit, à la
             confirmation, si c'est un article existant ou un nouveau. */
          /* Libellé ambigu (devinerFamille → null) : rapproché à la main aussi. */
          if (!fam || (l.lieu === 'sec' && !(fam.lieu === 'sec' || fam.stock === 'sec'))) {
            auStock++;
            aStocker.push({ cle:'', produit:l.produit.trim(), qte:num(l.qte), ref:l.ref || '',
                            lot:l.lot || '', dlc:l.dlc || '', famille:'sec', aRapprocher:true });
            continue;
          }
          /* Même clé que l'ouverture : « Gelato pistache 3 litres » doit
             alimenter glace|Pistache|3, pas un article fantôme en 5 L que
             l'inventaire ne compte jamais. Seules les glaces ont une taille. */
          const glace = fam.id === 'glace';
          /* Glace : parfum du catalogue seulement, sans tenir compte de la casse
             ni des accents (« chocolat noir » créait un 2e article). Un libellé
             qui n'est aucun parfum (lait, cornets…) n'entre pas dans les bacs de
             la chambre froide : la réception reste tracée pour sa DLC. */
          const nrmP = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
          /* Un parfum ajouté par la boutique (« Myrtille ») n'est dans aucun
             libellé fournisseur connu : « Glace Myrtille 5 litres » était
             rejeté et les bacs livrés n'entraient jamais au stock. Ordre :
             nom exact, puis nom du catalogue comme mot entier (le plus long
             d'abord, et seulement parmi les parfums ajoutés, pour que « Fraise
             Basilic » ne devienne pas « Citron vert basilic »), puis les
             mots-clés d'usine, puis tout nom du catalogue en mot entier. Le mot
             entier n'est cherché que sur un libellé de bac (glace, sorbet ou
             taille de bac) : « Lait d'amande 1 L » n'est pas le parfum Amande. */
          const sansTaille = l.produit.replace(/\d+(?:[.,]\d+)?\s*(?:litres?|lt|l)\b/i, '');
          const libre = ' ' + nrmP(sansTaille).replace(/[^a-z0-9]+/g, ' ') + ' ';
          const bac = /\b(glace|sorbet|gelato|creme glacee)\b/.test(libre) || tailleDepuisDesignation(l.produit) != null;
          const motEntier = liste => bac ? liste.slice().sort((a, b) => b.length - a.length)
            .filter(p => { const m = nrmP(p).replace(/[^a-z0-9]+/g, ' ').trim(); return m && libre.indexOf(' ' + m + ' ') >= 0; })[0] : null;
          const usine = typeof PARFUMS_USINE !== 'undefined' ? PARFUMS_USINE : [];
          const connu = glace ? (
            PARFUMS.filter(p => nrmP(p) === nrmP(sansTaille))[0] ||
            motEntier(PARFUMS.filter(p => usine.indexOf(p) < 0)) ||
            parfumDepuisDesignation(l.produit) ||
            /* La référence ne sert que si le libellé vient du bon tel quel :
               un libellé retapé à la main dit ce que la personne a voulu. */
            (l.ref && l.produit === l.lu ? parfumDepuisReference(l.ref) : null) ||
            motEntier(PARFUMS) ||
            null) : null;
          if (glace && !connu) { horsStock.push(l.produit.trim()); continue; }
          auStock++;
          let parfum = glace ? (connu || l.produit.trim()) : l.produit.trim();
          /* Macarons, gianduiotti, coulis, toppings : la saveur est retrouvée
             dans fam.saveurs avec la même normalisation que confirmerOuverture
             (sans accent ni casse, cinq premières lettres), pour tomber sur la
             même clé « famille|Saveur| » que l'ouverture. Sans correspondance,
             on garde le libellé tel quel, comme avant. */
          if (!glace && fam.saveurs && fam.saveurs.length) {
            const sv = saveurDepuisLibelle(fam.saveurs, l.produit);
            if (sv) parfum = sv;
          }
          const cle = cleArticle(fam.id, fam.parfums ? parfum : '',
                                 glace ? (num(l.taille) || tailleDepuisDesignation(l.produit) ||
                                          FOURNISSEUR.tailleParDefaut) : '');
          aStocker.push({ cle:cle, produit:l.produit.trim(), qte:num(l.qte), ref:l.ref || '',
                          lot:l.lot || '', dlc:l.dlc || '', famille:fam.id });
        }
      }
         /* La réception (contrôle, température, DLC) est tracée tout de suite :
            c'est le registre sanitaire. Le stock réel, lui, attend. */
         rec.aConfirmer = aStocker.length > 0;
         await DB.push('reception:' + today(), rec);
         if (aStocker.length) {
           await DB.push(CLE_RECEPTION_ATTENTE, { id:rec.id, jour:rec.jour, at:rec.at, par:rec.par,
             fournisseur:rec.fournisseur, numero:rec.numero, lignes:aStocker });
         }
         await feed(bl.refuse ? 'bad' : 'ok',
           STATE.user.prenom + (bl.refuse ? ' a REFUSÉ la livraison ' : ' a réceptionné ') + bl.numero +
           ' (' + valides.length + ' réf.)');
         if (bl.refuse && typeof feedEcrit === 'function') await feedEcrit();
         if (typeof signalerManager === 'function') {
           if (bl.refuse) signalerManager('incident', 'refus:' + rec.id, 'Livraison refusée : ' + bl.numero,
             'Refusée par ' + STATE.user.prenom + (bl.fournisseur ? ' · ' + bl.fournisseur : ''), 'reception');
           else if (rec.aConfirmer && STATE.user.role !== 'manager') signalerManager('valider', 'reception:' + rec.id,
             'Réception à confirmer : ' + bl.numero,
             aStocker.length + ' ' + accord(aStocker.length, 'produit') + ' attendent un manager pour entrer au stock', 'reception');
         }
         closeSheet();
         toast(bl.refuse ? 'Réception refusée et tracée'
           : (auStock ? 'Réception tracée. ' + auStock + ' ' + accord(auStock, 'produit entrera', 'produits entreront') + ' au stock après confirmation d’un manager' : 'Réception tracée, DLC suivie') +
             (auSecSeul.length ? '. Sec, compté à l’inventaire du sec : ' + auSecSeul.join(', ') : '') +
             (horsStock.length ? '. Non reconnu, hors stock (choisissez-le dans le catalogue) : ' + horsStock.join(', ') : ''));
         rendre('reception');
       }
   
       rendre2();
     }
   };
   
   /* =============================================================================
      E. STOCK FERMÉ — vue et alertes
      ========================================================================== */
/* V.stock : version retirée — elle était remplacée au chargement. */
   
   async function ouvertureGuidee(id) {
     const l = await DB.get('stock:ferme', []);
     const a = l.filter(x => x.id === id)[0];
     if (!a) return;
   
     showSheet(
       '<h2 id="sheet-titre">Ouvrir ' + esc(a.produit) + '</h2>' +
       '<p class="sub">Le produit sort du stock fermé et entre en traçabilité des produits ouverts.</p>' +
       '<button class="btn ciel bloc" id="og-scan">Scanner l’étiquette</button>' +
       '<div class="champ" style="margin-top:14px"><label class="f">N° de lot</label>' +
       '<input type="text" id="og-lot" value="' + esc(a.lot || '') + '" autocapitalize="characters"></div>' +
       '<div class="champ" style="margin-top:14px"><label class="f">Produit confirmé</label>' +
       '<select id="og-prod"><option value="' + esc(a.produit) + '" selected>' + esc(a.produit) + '</option>' +
       PARFUMS.filter(p => p !== a.produit).map(p => '<option>' + esc(p) + '</option>').join('') + '</select></div>' +
       '<div class="alerte info" style="margin-top:14px"><span class="ai">⏱️</span><div><b>Durée de vie après ouverture</b>' +
       '<p>' + esc(DLC_RULES[regleDLC(a.produit, 'g')].label) + ' : ' +
       Math.round(DLC_RULES[regleDLC(a.produit, 'g')].h / 24) + ' jours.</p></div></div>' +
       '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
       '<button class="btn menthe" id="og-ok">Confirmer l’ouverture</button></div>');
   
     $('#og-scan').onclick = async () => {
       const r = await scannerPhoto('etiquette');
       if (!r) return;
       if (r.lot) $('#og-lot').value = r.lot;
       if (r.parfum) { const s = $('#og-prod'); if ([...s.options].some(o => o.value === r.parfum)) s.value = r.parfum; }
     };
     $('#og-ok').onclick = async () => {
       const lot = $('#og-lot').value.trim().toUpperCase();
       if (!lot) return toast('Le numéro de lot est obligatoire', 'erreur');

       /* Le lot n'identifie pas un bac : deux bacs d'une même production portent
          souvent le même numéro, et c'est l'inventaire qui donne la quantité.
          Le vrai signal est donc le stock, pas le lot. */
       if (typeof stockInsuffisant === 'function') {
         /* Cet écran n'ouvre que des glaces, la taille est donc légitime ici. */
         const cle = cleArticle('glace', $('#og-prod').value, FOURNISSEUR.tailleParDefaut);
         const manque = await stockInsuffisant(cle).catch(() => null);
         if (manque) {
           return confirmer('Ce bac n’est plus au stock',
             'L’application n’a plus de ' + manque.article + ' en réserve' +
             (manque.reste < 0 ? ' : le compte est déjà à ' + manque.reste + '.' : '.') +
             ' Soit une ouverture précédente n’a pas été scannée, soit une livraison ' +
             'n’a pas été saisie. Confirmez si le bac est bien là.',
             'Confirmer l’ouverture', async () => { await validerOuverture(lot); });
         }
       }
       await validerOuverture(lot);
     };

     async function validerOuverture(lot) {
       a.produit = $('#og-prod').value;
       await ouvrirArticle(id, lot);
       const m = monthKey(today());
       const lots = await DB.get('lots:' + m, {});
       lots['g_' + a.produit] = { lot:lot, ouv:today(), par:STATE.user.prenom, at:nowISO() };
       await DB.set('lots:' + m, lots);
       closeSheet();
       toast(a.produit + ' ouvert et tracé');
       rendre(STATE.view === 'stock' ? 'stock' : 'lots');
     };
   }
   
   /* =============================================================================
      F. MA JOURNÉE — check-listes officielles
      ========================================================================== */
   /* Check-lists choisies par la boutique, sous « catalogue:checklists » :
      { retirees:[id], actives:[id], ajouts:[{ id, phase, t, cree, par }] }.
      retirees : lignes d'usine que le manager a retirées ; actives : lignes
      officielles facultatives (option:true) qu'il a activées ; ajouts : ses
      propres lignes. Les étapes obligatoires (relevé, bacs, caisse) restent. */
   let _ckBoutique = { retirees:[], actives:[], ajouts:[] };
   function normCkBoutique(m) {
     m = (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
     return { retirees: Array.isArray(m.retirees) ? m.retirees : [],
              actives:  Array.isArray(m.actives)  ? m.actives  : [],
              ajouts:   Array.isArray(m.ajouts)
                ? m.ajouts.filter(a => a && /^[\w-]{1,40}$/.test(String(a.id)) && a.t && CHECKLISTS[a.phase])
                    .map(a => Object.assign({}, a, { t: String(a.t).slice(0, 120) })) : [] };
   }
   /* Une erreur de lecture garde le dernier choix connu. */
   async function chargerChecklistsBoutique() {
     try { _ckBoutique = normCkBoutique(await DB.get('catalogue:checklists', null)); } catch (e) {}
     return _ckBoutique;
   }
   function ligneCkActive(t, ck) {
     if (t.obligatoire) return true;
     if (t.option) return ck.actives.indexOf(t.id) >= 0;
     return ck.retirees.indexOf(t.id) < 0;
   }

   function tachesChecklist(phase, jour) {
     const j = jourISO(jour);
     const mois = +String(jour).slice(5, 7);
     /* Cette ligne ne connaissait que deux phases : tout ce qui n'était pas
        « fermeture » retombait sur « ouverture ». La liste du service existait
        bien, mais on affichait celle de l'ouverture à sa place. */
     const src0 = CHECKLISTS[phase];
     if (!src0) return [];
     /* Choix de la boutique (Réglages › Check-lists) : lignes officielles
        retirées ou activées, lignes ajoutées en fin de liste. */
     const ck = _ckBoutique;
     const ajouts = ck.ajouts.filter(a => a.phase === phase).map(a => ({ id:a.id, t:a.t, perso:true }));
     const src = src0.map((b, i) => ({ bloc: b.bloc,
       taches: b.taches.filter(t => ligneCkActive(t, ck)).concat(i === src0.length - 1 ? ajouts : []) }));
     return src.map(b => ({
       bloc: b.bloc,
       taches: b.taches.filter(t =>
         (!t.jours || t.jours.indexOf(j) >= 0) &&
         (!t.joursSauf || t.joursSauf.indexOf(j) < 0) &&
         /* Filtrage saisonnier : la machine à chocolat chaud ne tourne pas
            l'été, et une tâche qu'on ne peut pas faire décourage de cocher
            les autres. */
         (!t.mois || t.mois.indexOf(mois) >= 0))
     })).filter(b => b.taches.length);
   }
   
   V.accueil = async function () {
   const j = STATE.jour;
   STATE.phase = STATE.phase || phaseCourante();
   /* Toutes les lectures de l'écran en une fois (voir DB.prelire). */
   DB.prelire(clesEtatJour(j).concat(['checklist:' + j, 'preuves:' + j, 'releve',
     'stock:inventaire', 'stock:mois', 'stock:sec', 'catalogue:checklists', 'asynchrones', 'catalogue:decong', 'async:decong']));
   const e = await etatJour(j);
   const rec = await DB.get('checklist:' + j, {});
   const preuves = (await DB.get('preuves:' + j, [])).filter(p => !p.supprime);
   const alertes = await alertesDLC();
   const releve = await DB.get('releve', []);
   /* Lu par moi, pas par n'importe qui : un seul « J'ai lu » retirait le
      message de l'accueil de toute l'équipe. */
   const luParMoi = m => m.luPar ? m.luPar.indexOf(STATE.user.prenom) >= 0 : !!m.lu;
   const msgs = releve.filter(m => !luParMoi(m) || m.epingle).slice(-3).reverse();

  /* Trois étapes ne se cochent pas à la main : elles se constatent. Le relevé
     des températures, le contrôle des bacs et le comptage de caisse doivent avoir été réellement
     faits dans leur écran. Cocher à la main un registre sanitaire sans l'avoir
     rempli, c'est exactement ce que l'outil doit empêcher. */
  const tempJour = await DB.get('temp:' + j, {});
  const caisseJour = await DB.get('caisse:' + j, {});
  const bacsJour = typeof controleBacsDu === 'function' ? await controleBacsDu(j).catch(() => null) : null;
  const etatLie = (t, phase) => {
    if (!t.lien || !t.obligatoire) return null;
    if (t.lien === 'bacs') {
      return { fait: !!bacsJour, ou: 'bacs', quoi: 'le contrôle des bacs',
               par: bacsJour ? bacsJour.par : null, at: bacsJour ? bacsJour.at : null };
    }
    if (t.lien === 'temp') {
      const mom = (phase === 'fermeture') ? 's' : 'm';
      const v = tempJour.valide && tempJour.valide[mom];
      /* Signé sans aucune mesure : pas fait (voir releveMesure). */
      return { fait: !!v && releveMesure(tempJour, mom), ou: 'temp',
               quoi: 'le relevé des températures du ' + (mom === 'm' ? 'matin' : 'soir'),
               par: v ? v.par : null, at: v ? v.at : null };
    }
    if (t.lien === 'caisse') {
      /* La caisse a changé de nommage : m_fond, s_cb, s_esp, s_tpe, s_retrait,
         s_fond. Cette vérification cherchait encore fi, cb, esp, tpe, depot, ff
         — les anciens champs — si bien que l'étape ne se cochait JAMAIS, même
         après un comptage validé. On lit les deux nommages. */
      const rempli = k => caisseJour[k] !== undefined && caisseJour[k] !== '';
      if (phase === 'fermeture') {
        const nouveau = ['s_cb', 's_esp', 's_tpe', 's_retrait', 's_fond'].every(rempli);
        const ancien  = ['cb', 'esp', 'tpe', 'depot', 'ff'].every(rempli);
        const v = caisseJour.s_valide;
        return { fait: nouveau || ancien, ou: 'caisse', quoi: 'la clôture de caisse',
                 par: v ? v.par : caisseJour.par, at: v ? v.at : caisseJour.at };
      }
      const v = caisseJour.m_valide;
      return { fait: rempli('m_fond') || rempli('fi'), ou: 'caisse',
               quoi: 'le comptage du fond de caisse',
               par: v ? v.par : caisseJour.par, at: v ? v.at : caisseJour.at };
    }
    return null;
  };
   
     $('#vue-actions').innerHTML = STATE.service
       ? '<button class="btn corail sm" id="ptg">Fin de service</button>'
       : '<button class="btn menthe sm" id="ptg">Début de service</button>';
   
     /* Boutique fermée ce jour (Réglages > Fermeture, ou jour hors semaine) :
        ni relevé ni procédure attendus, la journée l'affiche simplement. */
     const fermeJ = jourOuvert(j) ? null : (fermetureDu(j) || {});
     const R = [];
     if (!e.tempM && !fermeJ) R.push(['bad', 'Frigos du matin non relevés', 'À faire dès l’ouverture, avant la mise en vitrine.', 'temp', 'm']);
     if (e.tempCrit) R.push(['bad', e.tempCrit + ' ' + accord(e.tempCrit, 'frigo') + ' en limite critique', 'Transférez les produits et prévenez ' + (typeof nomManager === 'function' ? nomManager() : 'le manager') + '.', 'temp',
       /* Le moment du dépassement (le soir s'il y en a un), pas celui de l'heure. */
       ENCEINTES.some(en => etatTemp(en, tempJour['s_' + en.id]) === 'crit') ? 's' : 'm']);
     alertes.filter(a => a.niveau !== 'jaune').forEach(a => R.push(['bad',
       'DLC ' + (a.reste < 0 ? 'dépassée' : 'dans ' + a.reste + ' j') + ' : ' + a.produit,
       'Produit non ouvert reçu le ' + fmtDC(a.recuLe) + '. À écouler ou à jeter.', 'stock']));
     /* Étalonnage mensuel des thermomètres (etalonnage.js). */
     if (typeof alerteEtalonnage === 'function') {
       const ae = await alerteEtalonnage();
       if (ae) R.push(ae);
     }
     /* Bac trouvé dépassé ou sans date (bacs.js). */
     if (typeof alerteBacs === 'function') {
       const ab = await alerteBacs(true);
       if (ab) R.push(ab);
     }
   
     const phase = STATE.phase === 'service' ? 'service' : STATE.phase;
     /* Le service a désormais sa propre liste : réassort, remontée des glaces,
        remplissage des biberons et des sucres. Elle était vide jusqu'ici. */
     await chargerChecklistsBoutique();
     const blocs = tachesChecklist(phase, j);
     /* Recomptage déclenché par un écart de stock : il s'ajoute à la journée
        au lieu d'attendre que quelqu'un pense à ouvrir l'écran Stock. */
     const recompte = (typeof tacheRecomptage === 'function')
       ? await tacheRecomptage().catch(() => null) : null;
     if (recompte && blocs.length) {
       blocs[0] = { bloc: blocs[0].bloc,
                    taches: [recompte].concat(blocs[0].taches) };
     } else if (recompte) {
       blocs.push({ bloc: 'À faire en priorité', taches: [recompte] });
     }
     /* Tâches à rythme propre activées par le manager, dues aujourd'hui. */
     try { appliquerAsynchrones(await DB.get('asynchrones', null)); } catch (e) {}
     const rythme = fermeJ ? [] : await asyncPourJournee(j, phase).catch(() => []);
     if (rythme.length) blocs.push({ bloc: 'Tâches à rythme propre', taches: rythme });
     const total = blocs.reduce((s, b) => s + b.taches.length, 0);
     /* Une étape liée compte comme faite quand l'action réelle a eu lieu, pas
      quand la case est cochée — elle ne l'est plus à la main. */
   const estFaite = t => {
     const lie = etatLie(t, phase);
     return lie ? lie.fait : !!(rec[t.id] && rec[t.id].ok);
   };
   const faits = blocs.reduce((s, b) => s + b.taches.filter(estFaite).length, 0);
   
     const ligne = (t, n) => {
     const v = rec[t.id] || {};
     const clichés = preuves.filter(p => p.tache === t.id);
     const preuve = clichés[0];
     const lie = etatLie(t, phase);
     const besoinPhoto = PREUVE.actif && !t.sansPhoto &&
     (PREUVE.tachesObligatoires.indexOf(t.id) >= 0 ||
     (PREUVE.hebdoObligatoire && (t.jours || t.joursSauf || t.async)));
     /* Une étape liée n'est cochée que si l'action a vraiment eu lieu. */
     const faite = lie ? lie.fait : !!v.ok;
     /* Une tâche urgente porte son explication : un appui sur son libellé
        l'affiche en clair — pourquoi elle est là, quel inventaire faire — au
        lieu de renvoyer vers un écran muet. Le bouton « Y aller » ouvre
        ensuite l'inventaire sur le bon onglet. */
     const urgente = !!t.urgent;
     return '<div class="tache' + (faite ? ' on' : '') + (lie ? ' liee' : '') +
       (urgente ? ' urgente' : '') + '" data-ordre="' + n + '">' +
     '<span class="tnum">' + (urgente ? '!' : n) + '</span>' +
     (lie || urgente
       ? '<span class="box" aria-hidden="true">' + (urgente ? '' : '✓') + '</span>'
       : '<button class="box" data-t="' + t.id + '">✓</button>') +
     '<span class="tx">' +
     (urgente
       ? '<button type="button" class="tn tn-btn" data-explique="' + esc(t.id) + '">' + esc(t.t) + '</button>'
       : '<span class="tn">' + esc(t.t) + '</span>') +
     (urgente ? '<span class="tm">Touchez pour comprendre · puis « Y aller »</span>' : '') +
     (lie
       ? '<span class="tm">' + (lie.fait
           ? (lie.par ? esc(lie.par) + ' · ' + heure(lie.at) : 'fait')
           : 'À faire dans l’écran dédié') + '</span>'
       : (faite || besoinPhoto
         ? '<span class="tm">' + (faite ? esc(v.par) + ' · ' + heure(v.at) : '') +
           (besoinPhoto ? (faite ? ' · ' : '') + 'photo requise' : '') + '</span>'
         : '')) +
     '</span>' +
     (t.minuteur ? '<button class="btn clair sm" data-min="' + t.minuteur + '" data-nom="' + esc(t.t) + '">⏱️</button>' : '') +
     (besoinPhoto && !lie ? '<button class="btn ' + (preuve ? 'menthe' : 'clair') + ' sm" data-photo="' + t.id +
       '" data-lib="' + esc(t.t) + '">' +
       (clichés.length ? '✓ ' + clichés.length : 'Photo') + '</button>' : '') +
     (t.lien ? '<button class="btn ' + (lie && !lie.fait ? 'menthe' : urgente ? 'corail' : 'clair') + ' sm" data-go="' + t.lien + '"' +
       (t.partie ? ' data-partie="' + esc(t.partie) + '"' : '') +
       /* Relevé ou caisse : le moment de la phase, comme etatLie. */
       (t.lien === 'temp' || t.lien === 'caisse' ? ' data-moment="' + (phase === 'fermeture' ? 's' : 'm') + '"' : '') + '>' +
       /* Même mot que la consigne « puis « Y aller » » de la tâche urgente. */
       ((lie && !lie.fait) || urgente ? 'Y aller' : '→') + '</button>' : '') +
         '</div>' +
         /* Vignettes sous la tâche : plusieurs clichés possibles, avant et après.
            Cliquables pour voir en grand et supprimer. */
         vignettes(clichés, j);
  };
   
     /* Sans attendre open-meteo (#49) : voir meteoRapide. */
     const mt = (typeof meteoRapide === 'function') ? await meteoRapide() : { m:null, suite:null };
     const m = mt.m;
     const meteoMini = m => {
       if (!m || m.source === 'indisponible') return '';
       const c = METEO.codes[m.code] || METEO.codes[3];
       return '<div class="meteo-mini"><span class="mm-t">' + m.t + '°</span>' +
              '<span class="mm-d">' + esc(c.l) + '</span>' +
              '<span class="mm-p">max ' + m.max + '° · pluie ' + m.pluie + ' %</span></div>';
     };

  $('#page').innerHTML =
     /* Salutation et météo sur une seule bande : le prénom parce qu'on tient
        un outil qui sait qui on est, la météo parce qu'elle détermine
        l'affluence — et donc ce qu'il faut sortir en vitrine. Elle n'était
        visible que du manager, alors qu'elle sert surtout en boutique. */
     '<div class="accueil-haut">' +
     '<div class="salut-bloc"><b>Bonjour ' + esc(STATE.user.prenom) + '</b>' +
     '<span>' + nomJour(j) + ' ' + fmtD(j) + ' · ' +
     (STATE.service ? 'en service depuis ' + heure(STATE.service.debut) : 'pas encore pointé') +
     '</span></div>' +
     (m ? meteoMini(m) : '') +
     '</div>' +

       (R.length
         ? '<div class="stack">' + R.slice(0, 4).map(r =>
             '<div class="alerte ' + r[0] + '"><div style="flex:1;min-width:0">' +
             '<b>' + esc(r[1]) + '</b><p>' + esc(r[2]) + '</p></div>' +
             '<button class="btn clair sm" data-go="' + r[3] + '"' + (r[4] ? ' data-moment="' + r[4] + '"' : '') +
             '>Ouvrir</button></div>').join('') + '</div>'
         : '<div class="alerte ok"><div style="flex:1"><b>Tout est à jour</b>' +
           '<p>Aucun relevé ni contrôle en retard.</p></div></div>') +
   
       (msgs.length ? '<div class="entete"><h3>Messagerie</h3>' +
         '<button class="btn fantome sm pousse" data-go="releve">Tout voir</button></div>' +
         '<div class="stack">' + msgs.map(m => carte('<div class="rang">' +
           '<div style="flex:1"><b>' + esc(m.texte) + '</b><div class="mini">' + esc(m.par) + ' · ' +
           fmtDC(m.jour) + '</div></div></div>', 'ambre')).join('') + '</div>' : '') +
   
       '<div class="phase-nav" style="margin-top:18px">' + PHASES.map(p =>
       '<button type="button" data-ph="' + p.id + '" class="' + (STATE.phase === p.id ? 'on' : '') + '">' +
       ic(p.id === 'ouverture' ? 'matin' : p.id === 'fermeture' ? 'soir' : 'service', 20) +
     '<span>' + esc(p.label) + '</span></button>').join('') + '</div>' +
   
       /* Le service affichait un menu de raccourcis À LA PLACE de la check-liste :
          l'écran restait donc vide de tâches, alors que les sept existaient bien.
          On dessine maintenant la check-liste pour les trois phases, et les
          raccourcis viennent en dessous — ils restent utiles pendant le service,
          où tout arrive sans prévenir. */
       (fermeJ
         ? carte(entete('🔒', 'Boutique fermée',
             fermeJ.au ? 'Du ' + fmtD(fermeJ.du) + ' au ' + fmtD(fermeJ.au) : 'Jour de fermeture') +
             (fermeJ.motif ? '<p class="mini">' + esc(fermeJ.motif) + '</p>' : '') +
             '<p class="mini">Aucune procédure ni relevé à saisir aujourd’hui.</p>', 'solide')
   
         : (function () {
         /* Numérotation continue sur toute la procédure, tous blocs confondus :
            chaque tâche garde son numéro d'origine même une fois déplacée. */
         let n = 0;
         const lignes = blocs.map(b => b.taches.map(t => ({ t: t, n: ++n })));
         /* Dans chaque bloc : urgentes, puis à faire, puis faites en bas. */
         const rang = x => (x.t.urgent ? 0 : estFaite(x.t) ? 2 : 1);
         const trier = l => l.slice().sort((a, b) => rang(a) - rang(b) || a.n - b.n);
         const vp = rec['_valide_' + phase];
         return carte(entete(PHASES.filter(p => p.id === phase)[0].icone,
           (phase === 'ouverture' ? 'Procédure d’ouverture'
            : phase === 'service' ? 'Pendant le service'
            : 'Procédure de fermeture'),
         faits + ' sur ' + total + ' tâches') +
            '<div class="jauge" style="margin-bottom:16px"><i style="width:' +
            (total ? Math.round(faits / total * 100) : 0) + '%"></i></div>' +
            (vp ? '<div class="alerte ok" style="margin-bottom:14px"><span class="ai">•</span>' +
              '<div><b>Procédure validée</b><p>Par ' + esc(vp.par) + ' à ' + heure(vp.at) + '.</p></div></div>' : '') +
            blocs.map((b, i) => (blocs.length > 1 ? '<div class="entete"><h3>' + esc(b.bloc) + '</h3></div>' : '') +
              '<div class="stack">' + trier(lignes[i]).map(x => ligne(x.t, x.n)).join('') + '</div>').join('') +
            '<button class="btn ' + (vp ? 'clair' : 'menthe') + ' bloc xl" id="valproc" style="margin-top:18px">' +
            (vp ? '✓ Déjà validée, revalider'
                : 'Valider la procédure' + (faits < total ? ' (' + (total - faits) + ' restante' + (total - faits > 1 ? 's' : '') + ')' : '')) +
            '</button>', 'solide');
        })()) +

       (phase === 'service'
         ? '<div class="entete"><h3>À tout moment</h3></div><div class="stack">' +
           ['clean|Nettoyage en cours de service', 'pertes|Déclarer une perte',
            'lots|Traçabilité à l’ouverture d’un produit',
            'reception|Réceptionner une livraison', 'reas|Signaler une rupture',
            'anomalie|Signaler un problème'].map(x => {
             const [id, lb] = x.split('|');
             return '<button type="button" class="menu-item" data-go="' + id + '">' +
               '<span class="mi-tx"><span class="mi-t">' + lb + '</span></span>' +
               '<span class="mi-fl">›</span></button>';
           }).join('') + '</div>'
         : '');
   
     $('#ptg').onclick = () => pointer(!STATE.service);
     $$('[data-ph]').forEach(b => b.onclick = () => { STATE.phase = b.dataset.ph; rendre('accueil'); });
   
     $$('[data-t]').forEach(b => b.onclick = async () => {
     const id = b.dataset.t, actif = !b.parentElement.classList.contains('on');
     const tache = blocs.reduce((a, bl) => a.concat(bl.taches), []).filter(t => t.id === id)[0] || {};
     const besoinPhoto = PREUVE.actif && !tache.sansPhoto &&
     (PREUVE.tachesObligatoires.indexOf(id) >= 0 ||
        (PREUVE.hebdoObligatoire && (tache.jours || tache.joursSauf || tache.async)));
    if (actif && besoinPhoto && !preuves.filter(p => p.tache === id)[0]) {
      toast('Photographiez d’abord le résultat', 'erreur');
      const ph = $('[data-photo="' + id + '"]');
      if (ph) ph.click();
      return;
    }
       rec[id] = actif ? { ok:1, par:STATE.user.prenom, at:nowISO() } : { ok:0 };

       /* Mise à jour sur place : pas de redessin de la page, donc pas de saut
          ni de clignotement. Sur téléphone, cocher la tâche 20 renvoyait en haut. */
         const ligne2 = b.parentElement;
    ligne2.classList.toggle('on', actif);
    const tm = ligne2.querySelector('.tm');
    if (tm) tm.textContent = actif ? STATE.user.prenom + ' · ' + heure(nowISO()) : '';
    vibrer(UI.vibration.ok);
    /* Faite : elle descend en bas de son bloc ; décochée : elle reprend sa
       place parmi celles à faire. Même règle que le tri du premier affichage,
       et ses vignettes photo la suivent. Le déplacement attend un instant :
       on voit la coche, et un second appui rapide ne tombe pas sur la tâche
       suivante remontée sous le doigt. */
    clearTimeout(ligne2._deplace);
    ligne2._deplace = setTimeout(() => {
      const pile = ligne2.parentElement;
      if (!pile) return;
      const avaitFocus = document.activeElement === b;
      const vg = ligne2.nextElementSibling;
      const suit = vg && vg.classList.contains('vignettes') ? vg : null;
      const cle = el => [el.classList.contains('urgente') ? 0 : el.classList.contains('on') ? 2 : 1, +el.dataset.ordre || 0];
      const k = cle(ligne2);
      const apres = Array.from(pile.children).filter(x => x !== ligne2 && x.classList.contains('tache'))
        .filter(x => { const c = cle(x); return c[0] > k[0] || (c[0] === k[0] && c[1] > k[1]); })[0];
      pile.insertBefore(ligne2, apres || null);
      if (suit) pile.insertBefore(suit, ligne2.nextSibling);
      if (avaitFocus) b.focus({ preventScroll: true });
    }, 400);

    /* Compteur et barre d'avancement, recalculés sans tout reconstruire — avec
       la MÊME règle que l'affichage initial. Compter les cases du DOM oubliait
       les tâches liées et urgentes (« 0 sur 10 » devenait « 1 sur 8 »), et le
       libellé « Valider la procédure (N restantes) » ne bougeait jamais. */
    const toutes2 = blocs.reduce((a, bl) => a.concat(bl.taches), []);
    const total2 = toutes2.length;
    const faits2 = toutes2.filter(estFaite).length;
    const cs = $('#page .card .cs');
    /* Texte recalculé en entier : en anglais, l'écran affiche « 0 of 10 tasks »
       (i18n.js) et un remplacement sur le texte français ne trouvait rien. */
    if (cs && /^\d+ (sur|of) \d+ (tâches|tasks)$/.test(cs.textContent.trim())) {
      cs.textContent = faits2 + ' sur ' + total2 + ' tâches';
    }
    const barre = $('#page .jauge i');
    if (barre && total2) barre.style.width = Math.round(faits2 / total2 * 100) + '%';
    const vpb = $('#valproc');
    if (vpb && !rec['_valide_' + phase]) {
      const reste2 = total2 - faits2;
      vpb.textContent = 'Valider la procédure' + (reste2 > 0 ? ' (' + reste2 + ' restante' + (reste2 > 1 ? 's' : '') + ')' : '');
    }

    await DB.set('checklist:' + j, rec);
    /* Tâche à rythme propre : son dernier passage fait partir le prochain.
       Décochée le jour même : on revient au passage précédent. */
    if (tache.asyncId) {
      try {
        const cleA = 'async:' + tache.asyncId;
        const avant = await DB.get(cleA, null);
        /* Un passage plus récent (rejeu hors ligne d'un vieux jour) n'est pas écrasé. */
        if (actif && !(avant && avant.jour && avant.jour >= j)) {
          await DB.set(cleA, { jour: j, par: STATE.user.prenom, at: nowISO(),
            prec: avant && avant.jour ? { jour: avant.jour, par: avant.par, at: avant.at } : null });
        } else if (!actif && avant && avant.jour === j) {
          await DB.set(cleA, avant.prec || { jour: null });
        }
      } catch (e) { toast('Passage non enregistré, réessayez', 'erreur'); }
    }
    /* Libellé lu dans la donnée, pas dans la page : traduite (i18n.js), elle
       écrivait le journal partagé en anglais. */
    if (actif) await feed('ok', STATE.user.prenom + ' : ' + (tache.t || ligne2.querySelector('.tn').textContent));
  });
   
     brancherVignettes(() => rendre('accueil'));
     await carteDecongelation();

     /* Tâche urgente : un appui sur son libellé ouvre l'explication. On
        retrouve la tâche par son identifiant dans les blocs dessinés. */
     $$('[data-explique]').forEach(b => b.onclick = () => {
       const t = blocs.flatMap(x => x.taches).filter(x => x.id === b.dataset.explique)[0];
       if (!t) return;
       showSheet('<h2 id="sheet-titre">' + esc(t.t) + '</h2>' +
         '<p style="margin-top:12px;font-size:15px;line-height:1.55">' + esc(t.detail || '') + '</p>' +
         '<div class="actions"><button class="btn clair" data-fermer>Plus tard</button>' +
         (t.lien ? '<button class="btn menthe" id="exp-go">Y aller maintenant</button>' : '') + '</div>');
       const g = $('#exp-go');
       if (g) g.onclick = () => { closeSheet(); if (t.partie) STATE.inventairePartie = t.partie; rendre(t.lien); };
     });
     /* Le bouton « Y aller » d'une tâche de recomptage ouvre l'inventaire
        directement sur le bon onglet — sec ou chambre froide. */
     $$('[data-go][data-partie]').forEach(b => b.onclick = () => {
       STATE.inventairePartie = b.dataset.partie; rendre(b.dataset.go);
     });
     $$('[data-photo]').forEach(b => b.onclick = async () => {
       const p = await attacherPreuve(j, b.dataset.photo, b.dataset.lib);
       if (p) { toast('Photo enregistrée (' + p.poids + ' Ko)'); rendre('accueil'); }
     });
   
     $$('[data-min]').forEach(b => b.onclick = () => minuteur(+b.dataset.min, b.dataset.nom));

  const vp = $('#valproc');
  if (vp) vp.onclick = async () => {
    const toutes = blocs.reduce((a, b) => a.concat(b.taches), []);

    /* Blocage dur sur les étapes constatées : on ne valide pas une procédure
       en affirmant qu'un relévé a été fait alors qu'il n'existe pas. */
    const manquantes = toutes.map(t => ({ t:t, lie:etatLie(t, phase) }))
      .filter(x => x.lie && !x.lie.fait);
    if (manquantes.length) {
      const premier = manquantes[0];
      showSheet(
        '<h2 id="sheet-titre">Il manque ' + esc(premier.lie.quoi) + '</h2>' +
        '<p class="sub">Cette étape ne peut pas être cochée à la main.</p>' +
        '<div class="alerte bad"><span class="ai">•</span><div>' +
        '<b>' + manquantes.length + ' ' + accord(manquantes.length, 'étape') + ' à faire dans leur écran</b><p>' +
        esc(manquantes.map(x => x.lie.quoi).join(' · ')) +
        '. Ce sont des étapes constatées : elles doivent porter des ' +
        'valeurs réelles et une signature.</p></div></div>' +
        '<div class="actions"><button class="btn clair" data-fermer>Fermer</button>' +
        '<button class="btn menthe" id="vp-go">' + esc('Aller à ' + premier.t.t) + '</button></div>');
      $('#vp-go').onclick = () => { closeSheet(); rendre(premier.lie.ou, false, null, phase === 'fermeture' ? 's' : 'm'); };
      return;
    }

    const restants = toutes.filter(t => !estFaite(t));
    const finir = async () => {
      rec['_valide_' + phase] = { par:STATE.user.prenom, id:STATE.user.id, at:nowISO() };
      await DB.set('checklist:' + j, rec);
      await feed('ok', STATE.user.prenom + ' a validé ' +
        (phase === 'ouverture' ? 'la procédure d’ouverture'
         : phase === 'service' ? 'les tâches du service'
         : 'la procédure de fermeture'));
      toast('Procédure validée');
      rendre('accueil');
    };
    if (restants.length) {
      confirmer('Valider avec ' + restants.length + ' ' + accord(restants.length, 'tâche non faite', 'tâches non faites') + ' ?',
        'Non faites : ' + restants.map(t => t.t).join(' · ') + '.',
        'Valider quand même', finir);
      return;
    }
    finir();
  };

  /* Météo arrivée après le dessin (meteoRapide) : la bande du haut se
     complète, sans redessiner la page ni toucher une case en cours. */
  if (mt.suite) mt.suite.then(mm => {
    const h = document.querySelector('#page .accueil-haut');
    if (!mm || !h || STATE.view !== 'accueil') return;
    const ancien = h.querySelector('.meteo-mini');
    if (ancien) ancien.outerHTML = meteoMini(mm);
    else h.insertAdjacentHTML('beforeend', meteoMini(mm));
  });
};
   
   /* Minuteur des 10 minutes de contact du Bactalim */
   function minuteur(secondes, nom) {
     let reste = secondes;
     const html = () => '<h2 id="sheet-titre">⏱️ ' + esc(nom) + '</h2>' +
       '<p class="sub">Temps de contact obligatoire avant rinçage.</p>' +
       '<div style="text-align:center;font-size:64px;font-weight:700;font-variant-numeric:tabular-nums;margin:24px 0">' +
       Math.floor(reste / 60) + ':' + String(reste % 60).padStart(2, '0') + '</div>' +
       '<div class="actions"><button class="btn clair" data-fermer>Fermer</button></div>';
     showSheet(html());
     /* Marqueur du minuteur : le voile ferme la feuille sans passer par le
        bouton qui arrêtait l'intervalle. Si une autre feuille s'ouvre ensuite,
        showSheet efface le marqueur et le tick s'arrête au lieu d'écraser
        son contenu. */
     const idMin = uid();
     $('#sheet').dataset.minuteur = idMin;
     const t = setInterval(() => {
       reste--;
       const box = document.getElementById('sheet-corps');
       if (!box || $('#sheet').hidden || $('#sheet').dataset.minuteur !== idMin) return clearInterval(t);
       if (reste <= 0) {
         clearInterval(t);
         vibrer([200, 100, 200]);
         box.innerHTML = '<h2>Temps écoulé</h2><p class="sub">Vous pouvez rincer.</p>' +
           '<div class="actions"><button class="btn menthe" data-fermer>Terminé</button></div>';
         $$('#sheet-corps [data-fermer]').forEach(b => b.onclick = closeSheet);
         return;
       }
       box.innerHTML = html();
       $$('#sheet-corps [data-fermer]').forEach(b => b.onclick = () => { clearInterval(t); closeSheet(); });
     }, 1000);
     $$('#sheet-corps [data-fermer]').forEach(b => b.onclick = () => { clearInterval(t); closeSheet(); });
   }
   
   /* =============================================================================
      G. CAISSE — comptage d'ouverture et équilibre de fermeture
      Équilibre vérifié :
          TPE + dépôt espèces + fond final  ==  fond initial + CA total
      Vérifié sur l'exemple : 300 + 100 + 150 = 150 + 400 = 550.
      ========================================================================== */
   /* =============================================================================
    G. CAISSE — mêmes champs matin et soir
   Trois saisies seulement : espèces comptées, TPE compté, fond de caisse.
    Les contrôles se font en arrière-plan et se résument à une phrase.

    Nommage : m_* pour le matin, s_* pour le soir, z_* pour le ticket Z.
    Les anciennes clés (fi, ff, cb, esp, tpe, depot, ret) sont relues en secours
    pour ne pas invalider les feuilles déjà signées.
   ========================================================================== */
function equilibreCaisse(o) {
  /* Compatibilité : les feuilles antérieures à modules.js stockent le dépôt sous
     « ret ». On lit les deux plutôt que de réécrire un historique déjà signé. */
  const depot = (o.depot !== undefined && o.depot !== '') ? o.depot : o.ret;
  const gauche = num(o.tpe) + num(depot) + num(o.ff);
  const droite = num(o.fi) + num(o.cb) + num(o.esp);
  const ecart = +(gauche - droite).toFixed(2);
  return { gauche, droite, ecart, conforme: Math.abs(ecart) < 0.01,
           depot: num(depot), ca: num(o.cb) + num(o.esp) };
}

V.caisse = async function () {
  const j = STATE.jour;
  /* Jeton de cet affichage : après une validation, on ne redessine que si
     c'est toujours cette caisse, ce jour-là, qui est à l'écran. */
  const jeton = V.caisse._jeton = {};
  const r = await DB.get('caisse:' + j, {});
  /* Reprise d'une saisie interrompue. Safari décharge les onglets sous pression
     mémoire, et l'application vient de prendre 7,7 Mo pour le moteur de lecture :
     une personne qui compte sa caisse ne doit pas tout retaper pour autant. */
  try {
    const brouillon = JSON.parse(localStorage.getItem('pilotshop.v3:brouillon:caisse:' + j) || 'null');
    /* Le brouillon ne complète un moment que s'il a été tapé sous la même
       signature. Arrêté par le pré-contrôle, le manager voyait sinon la
       validation de Lucas avec son propre commentaire, repris du brouillon,
       et sa correction l'archivait comme celui de Lucas. */
    const signature = (o, m) => (o[m + '_valide'] && o[m + '_valide'].at) ||
      (o[m + '_avant'] && 'avant ' + o[m + '_avant'].at) || '';
    const momentDe = k => /^m_/.test(k) ? 'm'
      : (/^s_/.test(k) || CHAMPS_CAISSE_SOIR.indexOf(k) >= 0) ? 's' : null;
    if (brouillon) Object.keys(brouillon).forEach(k => {
      const m = momentDe(k);
      if (m && signature(brouillon, m) !== signature(r, m)) return;
      if (r[k] === undefined || r[k] === '') r[k] = brouillon[k];
    });
  } catch (e) {}
  const veille = await DB.get('caisse:' + addD(j, -1), null);

  /* Fond laissé hier soir : nouvelle clé, sinon l'ancienne. */
  const fondVeille = veille
    ? (veille.s_fond !== undefined && veille.s_fond !== '' ? num(veille.s_fond)
       : (veille.ff !== undefined && veille.ff !== '' ? num(veille.ff) : null))
    : null;

  /* Moment imposé par un lien vers un autre jour : il ne vaut que ce jour-là.
     Sinon, de retour à aujourd'hui le matin, la caisse s'ouvrait sur le soir. */
  if (V.caisse._mJour && V.caisse._mJour !== j) { V.caisse._m = null; V.caisse._mJour = null; }
  if (!V.caisse._m) V.caisse._m = (!soirCommence() && !r.m_valide) ? 'm' : (r.s_valide ? 'm' : 's');
  let mom = V.caisse._m;

  /* Relecture des anciennes clés pour préremplir sans rien perdre */
  const legacy = { m_fond:'fi', s_fond:'ff', s_tpe:'tpe', s_cb:'cb', s_retrait:'depot' };
  const lire = k => {
    if (r[k] !== undefined && r[k] !== '') return r[k];
    const a = legacy[k];
    return (a && r[a] !== undefined) ? r[a] : '';
  };

  $('#vue-actions').innerHTML = '';

  const champ = (k, l, ph) =>
    '<div class="champ"><label class="f">' + l + '</label>' +
    '<input type="number" inputmode="decimal" step="0.01" data-k="' + k + '" value="' +
    lire(k) + '" placeholder="' + (ph || '') + '"></div>';

  const dessiner = () => {
    const p = mom + '_';
    const valide = r[mom + '_valide'];
    const verrou = verrouille();

    $('#page').innerHTML =
      navJour(j) +
      '<div class="tseg" id="caisse-tseg">' +
      [['m', 'Ouverture', 'matin'], ['s', 'Fermeture', 'soir']].map(x =>
        '<button class="' + (x[0] === mom ? 'on' : '') + '" data-mom="' + x[0] + '">' +
        ic(x[2], 20) + '<span class="tsl">' + x[1] + '</span>' +
        '<small>' + (r[x[0] + '_valide'] ? '✓ ' + heure(r[x[0] + '_valide'].at) : 'à faire') +
        '</small></button>').join('') + '</div>' +

      /* Rappel discret du fond laissé la veille, à l'ouverture seulement */
      (mom === 'm' && fondVeille !== null
        ? '<p class="rappel">Fond de caisse final d’hier soir : <b>' + eur(fondVeille) + '</b>' +
          (veille.s_valide ? ' · ' + esc(veille.s_valide.par) : '') + '</p>'
        : '') +

      (verrou
        ? (valide
          ? '<p class="lecture">Comptage validé par ' + esc(valide.par) + ' à ' + heure(valide.at) +
            '. Seul le manager peut le corriger.</p>'
          : '<p class="lecture">Comptage en cours de correction par le manager. ' +
            'Il sera de nouveau lisible une fois revalidé.</p>')
        : '') +

      carte(
        (mom === 'm'
          ? '<div class="champ">' +
            '<label class="f">Fond de caisse initial</label>' +
            '<input type="number" inputmode="decimal" step="0.01" data-k="m_fond" value="' +
            lire('m_fond') + '" placeholder="compté à l’ouverture"></div>'

          /* Le soir, l'ordre suit le geste : les recettes, puis ce qu'on
             retire, puis ce qu'on laisse dans le tiroir. */
          : '<div class="grid g2">' +
            champ('s_cb',  'Recettes CB sur la caisse') +
            champ('s_esp', 'Recettes espèces sur la caisse') + '</div>' +
            '<div style="margin-top:14px">' + champ('s_tpe', 'Recettes sur le TPE') + '</div>' +
            '<div style="margin-top:14px">' + champ('s_retrait', 'Retrait d’espèces') + '</div>' +
            '<p class="aide">Retirez uniquement des billets, pour un montant rond : ' +
            '50, 55, 60 €… La monnaie reste dans le tiroir pour le lendemain.</p>' +
            '<div style="margin-top:14px"><div class="champ">' +
            '<label class="f">Fond de caisse final</label>' +
            '<input type="number" inputmode="decimal" step="0.01" data-k="s_fond" value="' +
            lire('s_fond') + '" placeholder="laissé pour demain"></div></div>')) +

      '<div id="cverdict"></div>' +

      carte('<div class="champ"><label class="f">Commentaire</label>' +
        '<textarea data-k="' + p + 'com" placeholder="Toute explication utile.">' +
        esc(r[p + 'com'] || '') + '</textarea></div>', 'plat') +

      (verrou ? '' :
      '<button class="btn ' + (valide ? 'clair' : 'menthe') + ' bloc xl" id="cv" style="margin-top:16px">' +
      (valide ? '✓ Déjà validé, revalider'
              : 'Valider le comptage ' + (mom === 'm' ? 'd’ouverture' : 'de fermeture')) + '</button>') +

      /* Le manager voit le détail du calcul, pas seulement le verdict.
         Un équipier a besoin de savoir si ça tombe juste ; un manager a besoin
         de savoir POURQUOI ça ne tombe pas, et où chercher. */
      (STATE.user.role === 'manager' ? blocManager() : '');

    brancher();
    verdict();
  };

  /* Détail réservé au manager : les deux contrôles posés en clair. */
  function blocManager() {
    const fi = num(lire('m_fond')), cb = num(lire('s_cb')), esp = num(lire('s_esp'));
    const tpe = num(lire('s_tpe')), ret = num(lire('s_retrait')), ff = num(lire('s_fond'));
    const rempli = ['s_cb','s_esp','s_tpe','s_retrait','s_fond'].some(k => lire(k) !== '');
    if (!rempli) return '';

    const dCarte = tpe - cb;
    const attendu = fi + esp - ret;
    const dEsp = ff - attendu;
    const seuil = (typeof SEUILS !== 'undefined' && SEUILS.ecartFondEur) ? SEUILS.ecartFondEur : 5;
    const ligne = (lb, v, fort) =>
      '<div class="rang detail-l"><span>' + lb + '</span>' +
      '<b class="num' + (fort ? ' fort' : '') + '">' + eur(v) + '</b></div>';

    return '<div class="entete" style="margin-top:22px"><h3>Détail du contrôle</h3>' +
      '<span class="pousse mini">manager</span></div>' +

      carte('<b class="detail-t">Carte</b>' +
        ligne('Encaissé sur la caisse', cb) +
        ligne('Relevé sur le TPE', tpe) +
        '<div class="detail-sep"></div>' +
        ligne('Écart', dCarte, true) +
        '<p class="mini">' + (Math.abs(dCarte) < 0.01
          ? 'Les deux totaux concordent.'
          : dCarte > 0
          ? 'Le TPE a encaissé plus que ce qui est saisi en caisse : une vente n’a pas été enregistrée.'
          : 'La caisse annonce plus que le TPE : une vente a été saisie en carte sans passer par le terminal.') +
        '</p>',
        Math.abs(dCarte) >= seuil ? 'corail' : Math.abs(dCarte) < 0.01 ? '' : 'ambre') +

      carte('<b class="detail-t">Espèces</b>' +
        ligne('Fond du matin', fi) +
        ligne('Recettes espèces', esp) +
        ligne('Retrait', -ret) +
        '<div class="detail-sep"></div>' +
        ligne('Fond attendu ce soir', attendu) +
        ligne('Fond compté', ff) +
        ligne('Écart', dEsp, true) +
        '<p class="mini">' + (Math.abs(dEsp) < 0.01
          ? 'Le tiroir correspond exactement au calcul.'
          : dEsp < 0
          ? 'Il manque ' + eur(-dEsp) + ' : rendu de monnaie, vente non saisie, ou erreur de comptage.'
          : 'Il y a ' + eur(dEsp) + ' de trop : monnaie rendue en moins, ou recette non déclarée.') +
        '</p>',
        Math.abs(dEsp) >= seuil ? 'corail' : Math.abs(dEsp) < 0.01 ? '' : 'ambre') +

      carte('<b class="detail-t">Journée</b>' +
        ligne('Recettes totales', cb + esp) +
        ligne('dont carte', cb) +
        ligne('dont espèces', esp) +
        '<div class="detail-sep"></div>' +
        '<div class="rang detail-l"><span>Part carte</span><b class="num">' +
        ((cb + esp) ? Math.round(cb / (cb + esp) * 100) : 0) + ' %</b></div>' +
        (r.m_valide ? '<p class="mini">Ouverture validée par ' + esc(r.m_valide.par) +
          ' à ' + heure(r.m_valide.at) + '.</p>' : '') +
        (r.s_valide ? '<p class="mini">Fermeture validée par ' + esc(r.s_valide.par) +
          ' à ' + heure(r.s_valide.at) + '.</p>' : '') +
        (r.m_ecartSignale ? '<p class="mini">Écart du matin signalé par ' +
          esc(r.m_ecartSignale.par) + ' : ' + eur(r.m_ecartSignale.montant) + '.</p>' : ''),
        'plat');
  }

  /* --- Les deux contrôles, réduits à une phrase ------------------------- */
  function verdict() {
    const p = mom + '_';
    const box = $('#cverdict');
    if (!box) return;

    if (mom === 'm') {
      const compte = r.m_fond;
      if (fondVeille === null || compte === undefined || compte === '') { box.innerHTML = ''; return; }
      const d = +(num(compte) - fondVeille).toFixed(2);
      const seuil = (typeof SEUILS !== 'undefined' && SEUILS.ecartFondEur) ? SEUILS.ecartFondEur : 5;
      /* En deçà du seuil, on le dit sans dramatiser. À partir du seuil, en rouge
         et avec la possibilité de prévenir le manager. */
      const grave = Math.abs(d) >= seuil;

      if (Math.abs(d) < 0.01) {
        box.innerHTML = '<p class="verdict ok">Fond conforme au fond de caisse final d’hier soir.</p>';
      } else if (!grave) {
        box.innerHTML = '<p class="verdict n">Écart de ' + eur(d) + ' avec hier soir.</p>';
      } else {
        box.innerHTML =
          '<div class="verdict bad"><b>Écart de ' + eur(d) + ' avec hier soir</b>' +
          '<span>' + eur(fondVeille) + ' laissés hier, ' + eur(num(compte)) + ' comptés ce matin. ' +
          'L’écart date de la veille, pas de votre comptage.</span>' +
          '<button class="btn corail sm" id="signaler-ecart">Signaler au manager</button></div>';
      }
      const sg = $('#signaler-ecart');
      if (sg) sg.onclick = async () => {
        await feed('bad', STATE.user.prenom + ' signale un écart de fond de caisse : ' +
          eur(fondVeille) + ' laissés hier, ' + eur(num(compte)) + ' comptés ce matin (' + eur(d) + ')');
        if (typeof signalerManager === 'function') signalerManager('caisse', 'fond:' + today(),
          'Écart de fond de caisse : ' + eur(d),
          eur(fondVeille) + ' laissés hier, ' + eur(num(compte)) + ' comptés ce matin par ' + STATE.user.prenom, 'caisse');
        await DB.push('anomalies', { id:uid(), categorie:'autre', gravite:'gene',
          titre:'Écart de fond de caisse : ' + eur(d),
          detail: eur(fondVeille) + ' laissés hier soir' +
            (veille && veille.s_valide ? ' par ' + veille.s_valide.par : '') +
            ', ' + eur(num(compte)) + ' comptés ce matin.',
          jour:today(), par:STATE.user.prenom, employe:STATE.user.id, at:nowISO(), resolue:false });
        r.m_ecartSignale = { par:STATE.user.prenom, at:nowISO(), montant:d };
        /* Le seul champ du signalement : la fiche entière, lue avant une
           correction du manager, serait refusée avec lui (garderComptagesValides). */
        await DB.patch('caisse:' + j, { m_ecartSignale:r.m_ecartSignale });
        toast(messageEnvoi('anomalies', 'Signalement transmis au manager'));
        dessiner();
      };
      if (r.m_ecartSignale) {
        box.innerHTML += '<p class="verdict ok">Signalé par ' + esc(r.m_ecartSignale.par) +
          ' à ' + heure(r.m_ecartSignale.at) + '.</p>';
      }
      return;
    }

    /* Soir : deux contrôles indépendants.
       Carte   — ce que la caisse a enregistré doit égaler ce que le TPE a encaissé.
       Espèces — fond initial + recettes espèces − retrait doit donner le fond final. */
    const cb = r.s_cb, tpe = r.s_tpe, esp = r.s_esp, fond = r.s_fond, ret = r.s_retrait;
    const lignes = [];

    if (cb !== '' && cb !== undefined && tpe !== '' && tpe !== undefined) {
      const dC = +(num(tpe) - num(cb)).toFixed(2);
      lignes.push(Math.abs(dC) < 0.01
        ? { ok:true,  t:'Carte : caisse et TPE au même montant.' }
        : { ok:false, montant:dC, t:'Carte : ' + eur(dC) + ' d’écart. ' + eur(num(cb)) +
                        ' sur la caisse, ' + eur(num(tpe)) + ' sur le TPE.' });
    }

    const fondOuv = (r.m_fond !== undefined && r.m_fond !== '') ? num(r.m_fond)
                  : (fondVeille !== null ? fondVeille : null);
    if (fondOuv !== null && esp !== '' && esp !== undefined &&
        fond !== '' && fond !== undefined && ret !== '' && ret !== undefined) {
      const attendu = +(fondOuv + num(esp) - num(ret)).toFixed(2);
      const dE = +(num(fond) - attendu).toFixed(2);
      lignes.push(Math.abs(dE) < 0.01
        ? { ok:true,  t:'Espèces : le tiroir tombe juste.' }
        : { ok:false, montant:dE, t:'Espèces : ' + eur(dE) + ' d’écart. ' + eur(fondOuv) + ' au départ + ' +
                        eur(num(esp)) + ' encaissés − ' + eur(num(ret)) + ' retirés = ' +
                        eur(attendu) + ' attendus, ' + eur(num(fond)) + ' laissés.' });
    }

    if (!lignes.length) {
      box.innerHTML = '<p class="verdict n">Renseignez les recettes pour le contrôle.</p>';
      return;
    }
    /* Le rouge est réservé aux écarts qui dépassent le seuil de 5 €. En
       dessous, un écart de quelques centimes se dit sans dramatiser — la
       même règle que le matin. Avant, le soir passait au rouge dès un
       centime, et l'équipe voyait une alerte tous les jours : quand tout est
       rouge, plus rien ne l'est. */
    const seuil = (typeof SEUILS !== 'undefined' && SEUILS.ecartFondEur) ? SEUILS.ecartFondEur : 5;
    const soucis = lignes.filter(l => !l.ok);
    const graves = soucis.filter(l => Math.abs(l.montant || 0) >= seuil);
    if (!soucis.length) {
      box.innerHTML = '<p class="verdict ok">' + lignes.map(l => esc(l.t)).join(' ') + '</p>';
    } else if (!graves.length) {
      box.innerHTML = '<p class="verdict n">' + soucis.map(l => esc(l.t)).join('<br>') +
        '<br>Sous le seuil de ' + eur(seuil) + ' : pas de justification demandée.</p>';
    } else {
      box.innerHTML = '<div class="verdict bad"><b>' + graves.length + ' ' + accord(graves.length, 'écart') + ' de ' +
        eur(seuil) + ' ou plus</b><span>' + soucis.map(l => esc(l.t)).join('<br>') +
        '<br>Expliquez-le dans le commentaire.</span></div>';
    }
  }

  /* Champs de saisie UNIQUEMENT. Le sélecteur large [data-k] ramassait aussi
     les touches du pavé numérique de l'écran de connexion, qui portent le même
     attribut : la caisse enregistrait douze champs parasites nommés 0 à 9,
     annuler et effacer. Sans conséquence sur les calculs, mais chaque relevé
     en était pollué et le diagnostic devenait illisible. */
  const champsSaisie = () =>
    $$('#page input[data-k], #page textarea[data-k], #page select[data-k]');

  /* r est tenu à jour par oninput : l'enregistrement différé ne relit plus
     l'écran. 400 ms après la frappe, #page pouvait montrer un autre jour :
     « Jour précédent » touché aussitôt, le fond de la veille (999 €) partait
     sous aujourd'hui, prêt à être validé. */
  const sauver = debounce(() => DB.set('caisse:' + j, r), 400);

  /* Un comptage déjà validé ne se corrige que par le manager. Un équipier le
     réécrivait sans trace : signature et montants d'origine perdus, journal
     muet. L'équipe corrige librement un comptage tant qu'il n'est pas validé. */
  function verrouille() {
    /* Pendant une correction du manager, la signature vaut null mais
       <moment>_avant garde l'ancienne : le comptage reste fermé à l'équipe.
       Sinon, un équipier qui ouvrait l'écran à ce moment saisissait des
       montants qui écrasaient ensuite la nouvelle signature. */
    return !!(r[mom + '_valide'] || r[mom + '_avant']) && STATE.user.role !== 'manager';
  }
  const LIBELLES_CAISSE = { m_fond:'fond initial', s_cb:'recettes CB', s_esp:'recettes espèces',
    s_tpe:'TPE', s_retrait:'retrait', s_fond:'fond final' };
  const champsMoment = m => (m === 'm' ? ['m_fond'] : ['s_cb', 's_esp', 's_tpe', 's_retrait', 's_fond']).concat([m + '_com']);
  const instantane = m => {
    const v = {};
    champsMoment(m).forEach(k => { v[k] = String(lire(k)); });
    return v;
  };

  function brancher() {
    brancherNavJour('caisse');
    if (!peutModifier(j)) return;
    $$('[data-mom]').forEach(b => b.onclick = () => {
      if (b.dataset.mom === mom) return;
      mom = b.dataset.mom; V.caisse._m = mom; dessiner();
    });
    if (verrouille()) champsSaisie().forEach(i => { i.disabled = true; });
    else champsSaisie().forEach(i => i.oninput = () => {
      /* Correction d'un comptage validé : la signature et les montants
         d'origine sont gardés jusqu'à la revalidation, qui les journalise. */
      if (r[mom + '_valide'] && !r[mom + '_avant']) {
        r[mom + '_avant'] = Object.assign({ valeurs:instantane(mom) }, r[mom + '_valide']);
      }
      /* Numéro de saisie : une copie lue pendant la correction en porte un plus
         petit, et la fusion ne la laisse pas remettre ses montants. */
      if (r[mom + '_avant']) r[mom + '_avant'] = Object.assign({}, r[mom + '_avant'], { n:(+r[mom + '_avant'].n || 0) + 1 });
      r[i.dataset.k] = i.value;
      /* null et non delete : la fusion avec la copie du serveur ferait revenir
         une clé supprimée, et l'ancienne signature avec elle. */
      if (r[mom + '_valide']) r[mom + '_valide'] = null;
      /* Écriture locale IMMÉDIATE, avant l'enregistrement différé : si l'onglet
         est déchargé entre deux frappes, rien n'est perdu. */
      try { localStorage.setItem('pilotshop.v3:brouillon:caisse:' + j, JSON.stringify(r)); } catch (e) {}
      sauver();
      verdict();
    });
    if ($('#cv')) $('#cv').onclick = async () => {
      const bouton = $('#cv'), libelle = bouton.textContent;
      if (bouton.disabled) return;
      try { await validerComptage(bouton); }
      finally {
        /* Erreur imprévue : le bouton ne reste pas figé sur « Enregistrement… ».
           Après un succès, dessiner() l'a déjà remplacé (isConnected faux). */
        if (bouton.isConnected) { bouton.disabled = false; bouton.textContent = libelle; }
      }
    };
    async function validerComptage(bouton) {
      /* Moment et montants pris au clic : la relecture ci-dessous peut durer
         8 s, et l'équipier peut entre-temps changer d'onglet, de jour ou
         d'écran. Relus après, c'était l'autre onglet qui était signé, et les
         montants affichés (ceux de la veille) partaient sous ce jour. */
      const mo = mom, p = mo + '_';
      /* L'écran d'abord, puis le contrôle des champs vides : une fiche à
         anciennes clés (fi, cb, tpe…) s'affiche remplie sans que r le soit, et
         sauver ne recopie plus l'écran. « Renseignez… » arrêtait alors une
         validation dont tous les montants étaient à l'écran. Avant le
         contrôle, seuls les champs remplis : un champ vide recopié ('') partait
         avec la frappe suivante et effaçait, à la fusion, le montant saisi
         entre-temps sur un autre iPad (vérifié : CB 300 de Lucas effacé par un
         commentaire de Marie après « Renseignez… »). */
      champsSaisie().forEach(i => { if (i.value !== '') r[i.dataset.k] = i.value; });
      const requis = (mo === 'm') ? ['m_fond'] : ['s_cb', 's_esp', 's_tpe', 's_retrait', 's_fond'];
      const vides = requis.filter(k => r[k] === undefined || r[k] === '');
      if (vides.length) return toast(mo === 'm'
        ? 'Renseignez le fond de caisse initial'
        : 'Renseignez tous les montants du soir', 'erreur');
      /* Un fond de « -150 » se validait. */
      if (requis.some(k => num(r[k]) < 0)) return toast('Un montant ne peut pas être négatif', 'erreur');
      champsSaisie().forEach(i => { r[i.dataset.k] = i.value; });
      /* Bouton bloqué pour tout le monde pendant l'envoi : l'écran ne part
         plus vers l'accueil, et un double appui signait deux fois (la seconde
         passait pour une « revalidation » au journal). */
      bouton.disabled = true; bouton.textContent = 'Vérification…';
      /* Écran ouvert avant une validation ou une correction faite sur un autre
         iPad : la fusion refuserait cette validation (correction en cours) ou la
         laisserait remplacer celle du collègue (comptage validé), et le fil
         annoncerait « a validé ». On relit d'abord la fiche. L'équipier s'arrête
         devant toute signature. Le manager, qui peut corriger, devant une
         signature que son écran ne connaît pas : il voit d'abord ce qui a été
         validé, puis corrige s'il le faut (Lucas valide 150 €, Marie, écran
         resté ouvert, validait 155 € par-dessus sans le savoir).
         Une saisie de cette fiche encore en file d'attente (réponse perdue,
         réseau tout juste revenu) : DB.get rendait la copie de l'iPad, qui
         ignore la validation du collègue, et laissait tout passer (vérifié :
         une réponse perdue sur la saisie de Marie, Lucas valide 150 €, Marie
         valide 155 € sans arrêt). La file part d'abord, un délai réseau au
         plus : la relecture lit alors le serveur, et l'écran rechargé après
         un arrêt montre la validation. */
      if (STATE.enLigne && fileLire().some(x => x.cle === 'caisse:' + j)) {
        /* Une synchro déjà en cours, celle que lance le retour du réseau 800 ms
           après : journaliserSync rendait la main aussitôt, et la fiche, encore
           en file jusqu'à la fin de cette synchro, était relue sur l'iPad
           (vérifié : réseau revenu, Wi-Fi lent, Marie validait 155 € par-dessus
           Lucas sans arrêt). On attend qu'elle finisse, puis on vide la file
           s'il le faut, le tout dans un seul délai réseau. */
        const fin = Date.now() + OFFLINE.timeoutReseauMs;
        const pause = ms => new Promise(ok => setTimeout(ok, ms));
        try {
          while (syncEnCours && Date.now() < fin) await pause(100);
          if (!syncEnCours && fileLire().some(x => x.cle === 'caisse:' + j)) {
            await Promise.race([journaliserSync(), pause(Math.max(0, fin - Date.now()))]);
          }
        } catch (e) {}
      }
      const frais = await DB.get('caisse:' + j, null);
      const sig = frais && (frais[p + 'valide'] || frais[p + 'avant']);
      const manager = STATE.user.role === 'manager';
      const connue = s => [r[p + 'valide'], r[p + 'avant']]
        .concat(Array.isArray(r[p + 'corrections']) ? r[p + 'corrections'] : [])
        .some(x => x && x.at === s.at);
      if (sig && (!manager || !connue(sig))) {
        toast(manager
          ? (frais[p + 'valide']
            ? 'Comptage validé entre-temps par ' + (sig.par || 'un collègue') + ' : vérifiez-le avant de le corriger'
            : 'Comptage en cours de correction sur un autre iPad')
          : (frais[p + 'valide']
            ? 'Comptage déjà validé par ' + (sig.par || 'un collègue') + ' : seul le manager peut le modifier'
            : 'Comptage en cours de correction par le manager'), 'erreur');
        /* Parti entre-temps sur un autre onglet, un autre jour ou un autre
           écran : le message suffit, on ne l'en arrache pas. */
        return bouton.isConnected ? rendre('caisse') : undefined;
      }
      /* Revalidation d'un comptage déjà signé, corrigé ou non : l'ancienne
         signature et les anciens montants vont au journal et restent dans la
         fiche (p_corrections), au lieu d'être écrasés sans trace. */
      bouton.textContent = 'Enregistrement…';
      const avant = r[p + 'avant'] ||
        (r[p + 'valide'] ? Object.assign({ valeurs:instantane(mo) }, r[p + 'valide']) : null);
      r[mo + '_valide'] = { par:STATE.user.prenom, id:STATE.user.id, at:nowISO() };
      let correction = '';
      if (avant) {
        const apres = instantane(mo), av = avant.valeurs || {};
        const change = k => k === p + 'com' ? (av[k] || '') !== (apres[k] || '') : num(av[k]) !== num(apres[k]);
        const diffs = champsMoment(mo).filter(change).map(k =>
          k === p + 'com' ? 'commentaire modifié'
            : LIBELLES_CAISSE[k] + ' ' + eur(num(av[k])) + ' → ' + eur(num(apres[k])));
        correction = ' (déjà validé par ' + (avant.par || '?') + (avant.at ? ' à ' + heure(avant.at) : '') +
          ') : ' + (diffs.length ? diffs.join(', ') : 'montants inchangés');
        r[p + 'corrections'] = (Array.isArray(r[p + 'corrections']) ? r[p + 'corrections'] : []).concat([{
          par:avant.par || null, id:avant.id || null, at:avant.at || null, valeurs:avant.valeurs || {},
          corrigePar:STATE.user.prenom, le:nowISO() }]);
        r[p + 'avant'] = null;
      }
      /* Le tableau de bord, l'historique et les tendances lisent encore
         ecart / par : sans eux, chaque soir s'affichait à 0 €, sans écart. */
      if (mo === 's') {
        const fondOuv = (r.m_fond !== undefined && r.m_fond !== '') ? num(r.m_fond)
                      : (fondVeille !== null ? fondVeille : null);
        /* ecart garde son ancien sens : carte + espèces, comme les fiches
           d'avant, pour que les tendances comparent des choses comparables. */
        r.ecartCB = +(num(r.s_tpe) - num(r.s_cb)).toFixed(2);
        r.ecartEsp = fondOuv === null ? null
          : +(num(r.s_fond) - (fondOuv + num(r.s_esp) - num(r.s_retrait))).toFixed(2);
        r.ecart = +(r.ecartCB + (r.ecartEsp || 0)).toFixed(2);
        r.par = STATE.user.prenom;
      }
      await DB.set('caisse:' + j, r);
      /* Téléphone ou SMS du manager (alertes.js), sans attendre qu'un équipier
         appuie sur « Signaler ». Une seule alerte par jour et par moment. */
      if (typeof signalerManager === 'function') {
        const au = (x, seuil) => x !== null && x !== undefined && Math.abs(x) > seuil;
        if (mo === 's' && (au(r.ecart, SEUILS.caisseJourEur) || au(r.ecartCB, SEUILS.caisseJourEur) ||
                           au(r.ecartEsp, SEUILS.caisseJourEur))) {
          /* Le plus gros des deux écarts : +15 € carte et −15 € espèces font 0 au total. */
          const pire = r.ecartEsp !== null && Math.abs(r.ecartEsp) > Math.abs(r.ecartCB) ? r.ecartEsp : r.ecartCB;
          signalerManager('caisse', 'cloture:' + j, 'Écart de caisse à la fermeture : ' + eur(Math.abs(pire) > Math.abs(r.ecart) ? pire : r.ecart),
            'Carte ' + eur(r.ecartCB) + (r.ecartEsp !== null ? ', espèces ' + eur(r.ecartEsp) : '') +
            ' · validé par ' + STATE.user.prenom, 'caisse');
        }
        const seuilFond = SEUILS.ecartFondEur || 5;
        if (mo === 'm' && fondVeille !== null && r.m_fond !== undefined && r.m_fond !== '' &&
            Math.abs(num(r.m_fond) - fondVeille) >= seuilFond - 0.005) {
          const d = +(num(r.m_fond) - fondVeille).toFixed(2);
          signalerManager('caisse', 'fond:' + j, 'Écart de fond de caisse : ' + eur(d),
            eur(fondVeille) + ' laissés hier, ' + eur(num(r.m_fond)) + ' comptés ce matin par ' + STATE.user.prenom, 'caisse');
        }
      }
      await feed(avant ? 'warn' : 'ok', STATE.user.prenom + (avant ? ' a revalidé' : ' a validé') + ' le comptage ' +
        (mo === 'm' ? 'd’ouverture' : 'de fermeture') + correction);
      toast('Comptage validé');
      /* On reste sur la caisse : le renvoi vers l'accueil passait pour un bug
         et cachait la confirmation. L'écran redessiné montre « ✓ validé » sur
         l'onglet, et l'équipier voit la fiche verrouillée à son nom. Parti
         entre-temps sur un autre écran ou un autre jour, on ne l'en arrache pas. */
      if (V.caisse._jeton === jeton && $('#caisse-tseg')) dessiner();
    }
  }

  dessiner();
};

   /* =============================================================================
      H. TRAÇABILITÉ — libellé et liste déroulante de confirmation
      ========================================================================== */
   /* Même situation que pour V.reglages : la version d'app.js a été retirée,
      et stock.js redéfinit complètement V.lots. Cette enveloppe ne sert donc
      plus à rien, mais elle doit rester inoffensive. */
   const V_lots_origine = (typeof V.lots === 'function') ? V.lots : null;
/* V.lots : version retirée — elle était remplacée au chargement. */
   
   /* Ouverture d'un produit absent du stock fermé : on avertit sans bloquer.
   Bloquer empêcherait de tracer un bac réellement ouvert, ce qui serait pire
   qu'un stock inexact lors d'un contrôle sanitaire. */
function confirmerHorsStock(produit, lot) {
  return new Promise(resolve => {
    showSheet(
      '<h2 id="sheet-titre">Absent du stock fermé</h2>' +
      '<p class="sub">' + esc(produit) + ' · lot ' + esc(lot) + '</p>' +
      '<div class="alerte warn"><span class="ai">●</span><div>' +
      '<b>Aucun bac correspondant en stock</b>' +
      '<p>Ce lot n’a jamais été entré en stock. Trois explications courantes : ' +
      'la livraison n’a pas été saisie, le bac vient d’une autre boutique, ou le ' +
      'numéro de lot a été mal lu.</p></div></div>' +
      '<div class="alerte info" style="margin-top:10px"><span class="ai">ℹ️</span><div>' +
      '<b>Si vous continuez</b><p>L’ouverture sera tracée normalement (c’est ce qui ' +
      'compte pour un contrôle), mais le stock ne sera pas décrémenté et l’écart de ' +
      'période s’en ressentira. ' + esc((m => m.charAt(0).toUpperCase() + m.slice(1))(typeof nomManager === 'function' ? nomManager() : 'le manager')) + ' verra le signalement dans le fil.</p></div></div>' +
      '<div class="actions"><button class="btn clair" id="hs-x">Vérifier le lot</button>' +
      '<button class="btn ambre" id="hs-ok">Tracer quand même</button></div>' +
      '<button class="btn clair bloc" id="hs-rec" style="margin-top:10px">' +
      'Saisir d’abord la réception</button>');
    $('#hs-x').onclick   = () => { closeSheet(); resolve(false); };
    $('#hs-ok').onclick  = () => { resolve(true); };
    $('#hs-rec').onclick = () => { closeSheet(); resolve(false); rendre('reception'); };
  });
}

/* =============================================================================
   M. TÂCHES HEBDOMADAIRES
   Le tableau affiché en boutique, en version numérique. L'équipier ne choisit
   rien : il se connecte, on est samedi, il voit les tâches du samedi. C'est le
   manager qui a décidé du jour et, si besoin, de la personne.
   ========================================================================== */
async function planHebdo() {
  const perso = await DB.get('hebdo:plan', null);
  return TACHES_HEBDO.map(t => {
    const p = perso && perso[t.id];
    const f = Object.assign({}, t, p || {});
    /* Compatibilité avec l'ancien format à jour unique. Les jours sont
       COPIÉS : l'éditeur de la semaine les modifie sur place, et ces tableaux
       étaient ceux de TACHES_HEBDO_DEF (copie superficielle). « Annuler »
       laissait donc la bascule appliquée, et « Rétablir le tableau
       d'origine » repartait d'une référence d'usine déjà altérée. */
    f.jours = Array.isArray(f.jours) ? f.jours.slice() : (f.jour ? [+f.jour] : []);
    return f;
  }).filter(t => !t.retiree);
}
async function tachesHebdoDuJour(jour) {
  const j = jourISO(jour);
  return (await planHebdo())
    /* Déjà faite chaque jour par la procédure : on ne la redemande pas ici. */
    .filter(t => !t.procedure && t.jours.indexOf(j) >= 0)
    .sort((a, b) => (a.rang || 0) - (b.rang || 0));
}

V.hebdo = async function () {
  const j = STATE.jour;
  const taches = await tachesHebdoDuJour(j);
  const rec = await DB.get('hebdo:' + j, {});
  const preuves = (await DB.get('preuves:' + j, [])).filter(p => !p.supprime);
  const resp = await DB.get('hebdo:responsables', {});
  appliquerRoles(await DB.get('hebdo:roles', null));
  const faits = taches.filter(t => rec[t.id] && rec[t.id].ok).length;

  $('#vue-actions').innerHTML = '';

  const photosDe = id => preuves.filter(p => p.tache === id);

  $('#page').innerHTML =
    navJour(j) +
    carte('<div class="cs">' + (taches.length
        ? faits + ' sur ' + taches.length + ' tâches du jour'
        : 'Aucune tâche hebdomadaire prévue ce jour') + '</div>' +
      (taches.length
        ? '<div class="jauge" style="margin-top:10px"><i style="width:' + Math.round(faits / taches.length * 100) + '%"></i></div>'
        : ''), 'solide') +

    (taches.length
      /* Faites en bas, à faire en haut ; chacune garde son numéro d'origine. */
      ? '<div class="stack" style="margin-top:12px">' + taches.map((t, i) => ({ t: t, n: i + 1 }))
          .sort((a, b) => (!!(rec[a.t.id] && rec[a.t.id].ok) - !!(rec[b.t.id] && rec[b.t.id].ok)) || a.n - b.n)
          .map(({ t, n }) => {
          const v = rec[t.id] || {};
          const ph = photosDe(t.id);
          const assignee = t.assignee ? (EQUIPE.filter(e => e.id === t.assignee)[0] || {}).prenom : null;
          return carte(
            '<div class="rang" style="align-items:flex-start">' +
            '<span class="stepnum">' + n + '</span>' +
            '<div style="flex:1;min-width:0">' +
            '<b style="font-size:15.5px;line-height:1.3;display:block">' + esc(t.libelle) + '</b>' +
            '<div class="mini" style="margin-top:4px">' +
            (v.ok ? '✓ ' + esc(v.par) + ' · ' + heure(v.at)
                  : (assignee ? 'Attribuée à ' + esc(assignee)
                              : (t.perso ? 'Aucune personne attribuée' : 'À faire aujourd’hui'))) +
            ' · ' + ph.length + '/' + HEBDO.photosMax + ' ' + accord(HEBDO.photosMax, 'photo') + '</div></div>' +
            (v.ok ? pastille('ok', 'Fait') : pastille('n', 'À faire')) + '</div>' +

            /* Vignettes communes : un appui agrandit la photo et permet de
               retirer une photo ratée. Ici, de simples images ne s'ouvraient pas. */
            vignettes(ph, j) +

            '<div class="btn-row" style="margin-top:12px">' +
            '<button class="btn ' + (ph.length ? 'clair' : 'ciel') + '" data-ph="' + t.id + '"' +
            (ph.length >= HEBDO.photosMax ? ' disabled' : '') + '>' +
            (ph.length ? 'Ajouter une photo' : 'Photographier') + '</button>' +
            '<button class="btn ' + (v.ok ? 'clair' : 'menthe') + '" data-v="' + t.id + '">' +
            (v.ok ? 'Annuler' : '✓ Valider') + '</button></div>',
            v.ok ? 'menthe' : '');
        }).join('') + '</div>'
      : vide('🗓️', 'Rien de prévu ce jour dans le plan hebdomadaire.')) +

    '<div class="entete"><h3>Responsables de la semaine</h3></div>' +
    '<div class="stack">' + RESPONSABLES.map(r => {
      const qui = resp[r.id] ? (EQUIPE.filter(e => e.id === resp[r.id])[0] || {}).prenom : null;
      return carte('<div class="rang">' +
        '<div style="flex:1;min-width:0"><b>' + esc(r.libelle) + '</b></div>' +
        (qui ? pastille('ok', esc(qui)) : pastille('n', 'non attribué')) + '</div>',
        qui ? 'menthe' : 'sable');
    }).join('') + '</div>';

  brancherNavJour('hebdo');
  brancherVignettes(() => rendre('hebdo'), !peutModifier(j));
  if (!peutModifier(j)) return;

  $$('[data-ph]').forEach(b => b.onclick = async () => {
    const p = await attacherPreuve(j, b.dataset.ph,
      taches.filter(t => t.id === b.dataset.ph)[0].libelle);
    if (p) { toast('Photo ajoutée (' + p.poids + ' Ko)'); rendre('hebdo'); }
  });

  $$('[data-v]').forEach(b => b.onclick = async () => {
    const id = b.dataset.v, actif = !(rec[id] && rec[id].ok);
    if (actif && HEBDO.photosObligatoires && photosDe(id).length < HEBDO.photosMin) {
      toast('Photographiez d’abord le résultat', 'erreur');
      const ph = $('[data-ph="' + id + '"]');
      if (ph) ph.click();
      return;
    }
    rec[id] = actif
      ? { ok:1, par:STATE.user.prenom, employe:STATE.user.id, at:nowISO(),
          photos:photosDe(id).length }
      : { ok:0 };
    await DB.set('hebdo:' + j, rec);
    if (actif) {
      const t = taches.filter(x => x.id === id)[0];
      await feed('ok', STATE.user.prenom + ' : ' + t.libelle);
    }
    rendre('hebdo');
  });
};

/* =============================================================================
   N. TEMPÉRATURES — saisie au pas, pas en liste
   L'ancien écran affichait jusqu'à quinze boutons par enceinte sur dix
   enceintes : illisible et interminable à faire défiler. Ici, une valeur par
   défaut, deux flèches, un bouton hors service, une saisie libre, et un
   bouton de validation unique en bas qui ramène à l'accueil.
   ========================================================================== */
/* Le soir commence avec la phase de fermeture de la boutique, comme dans la
   check-liste. Températures et Caisse basculaient à 15 h fixes : une demi-heure
   après une ouverture à 14:30, elles ouvraient le soir, matin pas encore fait. */
function soirCommence() {
  const d = new Date(), bf = HORAIRES.debutFermeture;
  return /^\d{2}:\d{2}$/.test(bf || '')
    ? d.getHours() * 60 + d.getMinutes() >= +bf.slice(0, 2) * 60 + +bf.slice(3, 5)
    : d.getHours() >= 15;
}

function defautEnceinte(e) {
  return Math.round((e.vert[0] + e.vert[1]) / 2);
}

V.temp = async function () {
  /* L'iPad reste ouvert plusieurs jours : au changement de date, on revient au
     jour en cours au lieu de rester bloqué sur la veille, verrouillée. */
  if (!V.temp._d || V.temp._auj !== today()) {
    if (V.temp._auj) STATE.jour = today();   // sinon la saisie resterait verrouillée
    V.temp._d = today(); V.temp._auj = today();
  }
  const j = V.temp._d;
  const rec = await DB.get('temp:' + j, {});
  if (!rec.valide) rec.valide = {};
  /* État de l'étalonnage du mois, sous le relevé (etalonnage.js). */
  const ligneEtal = typeof ligneEtalonnageFrigos === 'function' ? await ligneEtalonnageFrigos() : '';

  /* Un seul moment à l'écran : le matin ou le soir, jamais les deux.
     Le moment proposé dépend de l'heure et de ce qui reste à faire. */
  const moments = RELEVES.moments;
  /* Un lien demande un moment précis (voir rendre) : il passe avant ce choix. */
  if (V.temp._voulu) { V.temp._m = V.temp._voulu; V.temp._j = j; V.temp._voulu = null; }
  else if (!V.temp._m || V.temp._j !== j) {
    V.temp._j = j;
    const soir = soirCommence();
    if (!rec.valide.m && !soir)       V.temp._m = 'm';
    else if (!rec.valide.s)           V.temp._m = 's';
    else if (!rec.valide.m)           V.temp._m = 'm';
    else                              V.temp._m = soir ? 's' : 'm';
  }
  /* « let » et non « const » : le moment change quand on bascule, et toutes
     les fonctions ci-dessous doivent suivre. Avec const, le clic sur « Soir »
     changeait la mémoire mais l'écran restait sur le matin. */
  let mom = moments.filter(x => x.id === V.temp._m)[0] || moments[0];

  const cle = e => mom.id + '_' + e.id;
  const brut = e => rec[cle(e)];
  const saisi = e => { const v = brut(e); return v !== undefined && v !== ''; };
  const val = e => {
    const v = brut(e);
    if (v === 'HS') return 'HS';
    return (v === undefined || v === '') ? defautEnceinte(e) : Number(v);
  };
  const valideMoment = () => rec.valide[mom.id];

  $('#vue-actions').innerHTML = '';

  const manquants = () => ENCEINTES.filter(e => !saisi(e));

  const ligne = e => {
    const v = val(e), hs = v === 'HS', ok = saisi(e);
    /* Pas encore relevée : on n'affiche pas la valeur cible en vert, ce qui
       laissait croire à un relevé conforme. « — » et aucune classe d'état. */
    const etat = (hs || !ok) ? '' : etatTemp(e, v);
    /* Trois états lisibles d'un coup d'œil : à relever, relevé, validé. */
    const cls = valideMoment() && ok ? 'tligne valide' : ok ? 'tligne saisi' : 'tligne';
    return '<div class="' + cls + '">' +
      '<div class="tl-haut"><b>' + esc(e.nom) + '</b>' +
      '<span class="tl-cible">' + esc(e.cible) + '</span>' +
      '<span class="tl-etat">' + (valideMoment() && ok ? '✓ validé' : ok ? 'relevé' : 'à relever') + '</span></div>' +
      '<div class="tl-bas">' +
      (hs
        ? '<span class="tm-hs">Hors service</span>'
        : '<button class="tm-pas" data-pas="-1" data-e="' + esc(e.id) + '">−</button>' +
          '<button class="tm-val ' + etat + '" data-libre="' + esc(e.id) + '">' +
          (ok ? esc(v) + '<small>°C</small>' : '—') + '</button>' +
          '<button class="tm-pas" data-pas="1" data-e="' + esc(e.id) + '">+</button>') +
      '<button class="tm-off' + (hs ? ' on' : '') + '" data-hs="' + esc(e.id) + '">HS</button>' +
      '</div></div>';
  };

  const dessiner = () => {
    const reste = manquants();
    const vm = valideMoment();

    $('#page').innerHTML =
      navJour(j) +
      /* Sélecteur matin / soir, avec l'état de chacun */
      '<div class="tseg">' + moments.map(m => {
        const v = rec.valide[m.id];
        return '<button class="' + (m.id === mom.id ? 'on' : '') + '" data-mom="' + m.id + '">' +
          ic(m.id === 'm' ? 'matin' : 'soir', 20) +
          '<span class="tsl">' + m.label + '</span>' +
          '<small>' + (v ? '✓ validé à ' + heure(v.at) : 'à faire') + '</small></button>';
      }).join('') + '</div>' +

      (vm
        ? '<div class="alerte ok" style="margin-bottom:12px"><span class="ai">•</span><div>' +
          '<b>Relevé du ' + mom.label.toLowerCase() + ' validé</b>' +
          '<p>Par ' + esc(vm.par) + ' à ' + heure(vm.at) + '. Toute modification demandera ' +
          'une nouvelle validation.</p></div></div>'
        : '') +

      '<div class="stack">' + ENCEINTES.map(ligne).join('') + '</div>' +

      carte(entete('📝', 'Action corrective',
        'Obligatoire dès qu’une enceinte dépasse sa limite critique.') +
        '<textarea id="obs" aria-label="Action corrective" placeholder="Ex. vitrine à −9 °C : bacs transférés en chambre froide, ' +
        esc((typeof nomManager === 'function' ? nomManager() : 'le manager')) + ' prévenu.">' +
        esc(obsDe(mom.id)) + '</textarea>') +

      '<button class="btn ' + (vm ? 'clair' : 'menthe') + ' bloc xl" id="tvalider" style="margin-top:16px">' +
      (vm ? '✓ Déjà validé, revalider'
          : reste.length ? 'Valider le ' + mom.label.toLowerCase() + ' (' + reste.length + ' manquante' + (reste.length > 1 ? 's' : '') + ')'
                         : 'Valider le relevé du ' + mom.label.toLowerCase()) +
      '</button>' + ligneEtal;

    brancher();
    if (ligneEtal) brancherLigneEtalonnage();
  };

  /* Une action corrective par moment : un champ commun validait une valeur
     critique du soir avec le texte du matin. « obs » reste lu pour les anciens
     relevés (matin). */
  const obsDe = m => rec['obs_' + m] !== undefined ? (rec['obs_' + m] || '') : (m === 'm' ? (rec.obs || '') : '');
  /* rec['obs_<moment>'] suit la frappe (voir #obs plus bas) : l'enregistrement
     ne relit plus l'écran, qui peut être déjà celui d'un autre jour. */
  const sauver = () => DB.set('temp:' + j, rec);

  /* Modifier une valeur après validation annule celle-ci : le registre doit
     porter la signature de la personne qui a vu la dernière valeur. */
  const invalider = () => { if (rec.valide[mom.id]) rec.valide[mom.id] = null; };   // null : voir caisse

  function brancher() {
    brancherNavJour('temp');
    if (!peutModifier(j)) return;
    $$('[data-mom]').forEach(b => b.onclick = () => {
      if (b.dataset.mom === mom.id) return;
      V.temp._m = b.dataset.mom;
      mom = moments.filter(x => x.id === V.temp._m)[0] || moments[0];
      dessiner();
    });

    $$('[data-pas]').forEach(b => b.onclick = async () => {
      const e = ENCEINTES.filter(x => x.id === b.dataset.e)[0];
      const actuel = val(e);
      /* Premier appui sur une enceinte non relevée : il pose la cible telle
         quelle (affichée « — » jusque-là) ; les appuis suivants font ±1. */
      const nv = !saisi(e) ? defautEnceinte(e)
               : (actuel === 'HS' ? defautEnceinte(e) : actuel) + (+b.dataset.pas);
      /* Hors de la plage des flèches (ex. 20 °C tapé au lieu de −20), elles
         restaient muettes. On laisse revenir vers la plage ; s'éloigner encore
         est refusé, mais en le disant et en indiquant la saisie libre. */
      const bas = e.lo - 5, haut = e.hi + 5;
      if ((nv < bas && nv < actuel) || (nv > haut && nv > actuel)) {
        return toast('Valeur hors de la plage des flèches : touchez la température pour la saisir', 'erreur');
      }
      rec[cle(e)] = nv;
      invalider();
      vibrer(UI.vibration.ok);
      await sauver();
      dessiner();
      if (etatTemp(e, nv) === 'crit') alerteCritique(e, nv);
    });

    $$('[data-hs]').forEach(b => b.onclick = async () => {
      const e = ENCEINTES.filter(x => x.id === b.dataset.hs)[0];
      /* HS puis HS de nouveau effaçait la température déjà relevée : on garde
         la valeur d'avant pour la remettre si l'on revient sur le HS.
         Gardée dans le relevé du jour (rec.avantHS), plus en mémoire vive :
         un rechargement de l'application la perdait (B5). null plutôt que
         delete : la fusion de « temp: » garderait sinon la valeur de la base.
         « avantHS » ne commence ni par m_ ni par s_ : il ne compte pas comme
         une mesure (releveMesure). */
      const memo = rec.avantHS || (rec.avantHS = {});
      const k = cle(e);
      if (rec[k] === 'HS') {
        rec[k] = (memo[k] !== undefined && memo[k] !== null) ? memo[k] : '';
        memo[k] = null;
      } else {
        memo[k] = saisi(e) ? rec[k] : null;
        rec[k] = 'HS';
      }
      invalider();
      await sauver();
      dessiner();
    });

    $$('[data-libre]').forEach(b => b.onclick = () => {
      const e = ENCEINTES.filter(x => x.id === b.dataset.libre)[0];
      showSheet(
        '<h2 id="sheet-titre">' + esc(e.nom) + '</h2>' +
        '<p class="sub">' + mom.label + ' · cible ' + esc(e.cible) + '</p>' +
        '<div class="champ"><label class="f">Température relevée (°C)</label>' +
        '<input type="number" step="0.1" id="tl" data-autofocus value="' +
        (val(e) === 'HS' ? '' : val(e)) + '" style="font-size:30px;text-align:center"></div>' +
        '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
        '<button class="btn menthe" id="tlok">Enregistrer</button></div>');
      $('#tlok').onclick = async () => {
        const v = $('#tl').value;
        if (v === '') return toast('Saisissez une température', 'erreur');
        /* 999 °C, ou 20 tapé pour −20, entrait au registre sans question :
           loin de la plage de l'enceinte, un second appui confirme. */
        const t = num(v), loin = t < e.lo - 15 || t > e.hi + 15;
        const bt = $('#tlok');
        if (loin && bt.dataset.confirme !== String(t)) {
          bt.dataset.confirme = String(t);
          bt.textContent = 'Confirmer ' + String(t).replace('.', ',') + ' °C';
          return toast(String(t).replace('.', ',') + ' °C semble impossible pour ' + e.nom + ' : vérifiez, puis confirmez', 'erreur');
        }
        rec[cle(e)] = t;
        invalider();
        await sauver();
        closeSheet();
        dessiner();
        if (etatTemp(e, num(v)) === 'crit') alerteCritique(e, num(v));
      };
    });

    /* L'action corrective entre dans rec à chaque frappe ; seule l'écriture est
       différée. Relue 600 ms plus tard, #obs pouvait être celui d'un autre jour
       (« Jour précédent » touché aussitôt) : son texte partait sous ce jour. Et
       « Valider » touché dans ce délai demandait une action déjà tapée. */
    const ecrireObs = debounce(sauver, 600);
    if ($('#obs')) $('#obs').oninput = ev => { rec['obs_' + mom.id] = ev.target.value; ecrireObs(); };

    $('#tvalider').onclick = async () => {
      const reste = manquants();
      const crit = ENCEINTES.filter(e => etatTemp(e, brut(e)) === 'crit');
      if ($('#obs')) rec['obs_' + mom.id] = $('#obs').value;
      if (crit.length && !obsDe(mom.id).trim()) {
        toast('Renseignez l’action corrective', 'erreur');
        if ($('#obs')) $('#obs').focus();
        return;
      }
      /* Aucune enceinte relevée : « Valider quand même » signait un registre
         vide, que Ma journée et la Tour de contrôle comptaient comme fait. */
      if (ENCEINTES.length && reste.length === ENCEINTES.length) {
        return toast('Aucune température relevée : relevez au moins une enceinte (ou marquez-la HS)', 'erreur');
      }
      if (reste.length) {
        confirmer('Valider avec ' + reste.length + ' ' + accord(reste.length, 'enceinte non relevée', 'enceintes non relevées') + ' ?',
          'Manquantes : ' + reste.map(e => e.nom).join(', ') + '. Un registre incomplet ' +
          'est contestable lors d’un contrôle.',
          'Valider quand même', finir);
        return;
      }
      finir();
    };

    async function finir() {
      rec.valide[mom.id] = { par:STATE.user.prenom, id:STATE.user.id, at:nowISO() };
      await sauver();
      await feed('ok', STATE.user.prenom + ' a validé les températures du ' + mom.label.toLowerCase());
      /* Téléphone du manager (alertes.js) : une alerte par relevé validé. */
      const critiques = ENCEINTES.filter(e => etatTemp(e, brut(e)) === 'crit');
      if (critiques.length && typeof signalerManager === 'function') {
        signalerManager('temp', j + ':' + mom.id,
          critiques.length + ' ' + accord(critiques.length, 'enceinte') + ' en limite critique',
          critiques.map(e => e.nom).join(', ') + ' · relevé du ' + mom.label.toLowerCase() + ' par ' + STATE.user.prenom, 'temp');
      }
      toast('Relevé du ' + mom.label.toLowerCase() + ' validé');
      /* Le manager revient à sa Tour de contrôle, pas à la vue équipier. */
      rendre(vueAccueil());
    }
  }

  dessiner();
};

/* =============================================================================
   I. BACK-OFFICE
   ========================================================================== */
V.parametres = async function () {
     const h = await DB.get('horaires', HORAIRES);
     Object.assign(HORAIRES, h);
     /* Les fermetures passées depuis plus de 30 jours ne s'affichent plus. */
     const fermetures = (Array.isArray(HORAIRES.fermetures) ? HORAIRES.fermetures : [])
       .filter(f => f && f.du && f.au && f.au >= addD(today(), -30))
       .sort((a, b) => a.du.localeCompare(b.du));
     const ench = await DB.get('enceintes', null);
     if (ench) ENCEINTES = ench;
     const hebdo = await DB.get('hebdo', null);
     appliquerAsynchrones(await DB.get('asynchrones', null));
     const decong = await DB.get('catalogue:decong', null).catch(() => null);
     const congeles = await chargerCongeles().catch(() => new Set(CONGELES_DEFAUT));
     /* Surgelés pouvant rester au −20 une fois entamés (glaces exclues :
        elles vont en vitrine). */
     const famCongel = FAMILLES_PRODUIT.filter(f => f.id !== 'glace' && f.id !== 'cremini' &&
       DLC_RULES[f.dlc] && DLC_RULES[f.dlc].zone === 'negatif');
   
     $('#page').innerHTML =
       carte(entete('🗓️', 'Tâches hebdomadaires', 'Qui fait quoi, et quel jour.') +
      '<p class="mini">Le tableau du mur, en numérique. L’équipier ne choisit rien : ' +
      'il voit les tâches du jour où il se connecte. Vous seul décidez du jour et, ' +
      'quand c’est utile, de la personne.</p>' +
      '<button class="btn clair bloc" id="hb-ouvrir" style="margin-top:14px">Organiser la semaine</button>' +
      '<button class="btn clair bloc" id="hb-resp" style="margin-top:8px">Attribuer les responsables</button>', 'solide') +

    /* Même gabarit que la carte du dessus : le détail vit sur sa page. */
    carte(entete('✅', 'Check-lists', 'Ouverture, service et fermeture.') +
      '<p class="mini">Gardez ou retirez les lignes officielles, activez celles de la formation ' +
      'qui vous manquent et ajoutez les vôtres. Le relevé des températures, le contrôle des bacs et la caisse restent obligatoires.</p>' +
      '<button class="btn clair bloc" id="ck-ouvrir" style="margin-top:14px">Choisir les lignes</button>', 'solide') +

    carte(entete('⏲️', 'Minuteurs de décongélation', 'Fiche f15, à 0/+4 °C.') +
      '<p class="mini">' + DECONGELATION.map(d => esc(d.nom) + ' ' + d.h + ' h').join(' · ') +
      '. L’équipe lance le minuteur depuis Ma journée et est prévenue quand c’est prêt.</p>' +
      '<label class="mini" style="display:flex;gap:8px;align-items:center;margin-top:12px">' +
      '<input type="checkbox" id="dc-actif"' + (decong && decong.actif ? ' checked' : '') + '> Afficher les minuteurs dans Ma journée</label>', 'solide') +

    carte(entete('❄️', 'Gardés au congélateur −20 °C', 'Pas de date limite après ouverture.') +
      '<p class="mini">Cochez ce qui reste au −20 °C une fois entamé : seule la DLC du fabricant compte. ' +
      'Le Frigo et la Traçabilité ne les mettent jamais en « à jeter » ; l’équipe les déclare finis depuis le Frigo.</p>' +
      famCongel.map(f => '<label class="mini" style="display:flex;gap:8px;align-items:center;margin-top:10px">' +
        '<input type="checkbox" data-congel="' + esc(f.id) + '"' + (congeles.has(f.id) ? ' checked' : '') + '> ' +
        esc(f.libelle) + '</label>').join(''), 'solide') +

    /* Horaires et fermeture temporaire dans la même carte : le manager cherchait
       la fermeture à côté des horaires et ne voyait pas la carte suivante. */
    carte(entete('🕐', 'Horaires et fermeture', 'Bornes des phases de la journée, congés et intersaison.') +
         '<div class="grid g2">' +
         '<div class="champ"><label class="f">Ouverture boutique</label><input type="time" id="h1" value="' + esc(HORAIRES.ouverture) + '"></div>' +
         '<div class="champ"><label class="f">Fermeture boutique</label><input type="time" id="h2" value="' + esc(HORAIRES.fermeture) + '"></div>' +
         '<div class="champ"><label class="f">Début phase ouverture</label><input type="time" id="h3" value="' + esc(HORAIRES.debutOuverture) + '"></div>' +
         '<div class="champ"><label class="f">Fin phase ouverture</label><input type="time" id="h4" value="' + esc(HORAIRES.finOuverture) + '"></div>' +
         '<div class="champ"><label class="f">Début phase fermeture</label><input type="time" id="h5" value="' + esc(HORAIRES.debutFermeture) + '"></div>' +
         '<div class="champ"><label class="f">Fin phase fermeture</label><input type="time" id="h6" value="' + esc(HORAIRES.finFermeture) + '"></div></div>' +
         '<button class="btn menthe bloc" id="hv" style="margin-top:14px">Enregistrer les horaires</button>' +

       /* Fermeture sur une période : plus rien n'est attendu ces jours-là. */
         '<div id="fermeture" style="margin-top:22px;padding-top:16px;border-top:1px solid var(--line)">' +
         '<b>🔒 Fermeture temporaire</b>' +
         '<p class="mini">Congés, travaux, intersaison : aucune saisie attendue, aucune alerte. ' +
         'L’historique affiche « Boutique fermée » sur la période.</p>' +
         (fermetures.length
           ? '<div class="stack">' + fermetures.map((f, i) =>
               '<div class="tache"><span class="tx"><span class="tn">Du ' + esc(fmtD(f.du)) + ' au ' + esc(fmtD(f.au)) + '</span>' +
               (f.motif ? '<span class="tm">' + esc(f.motif) + '</span>' : '') + '</span>' +
               '<button class="btn clair sm" data-fsupp="' + i + '">Retirer</button></div>').join('') + '</div>'
           : '<p class="mini">Aucune fermeture prévue.</p>') +
         '<div class="grid g2" style="margin-top:12px">' +
         '<div class="champ"><label class="f">Fermée du</label><input type="date" id="fdu"></div>' +
         '<div class="champ"><label class="f">Au (inclus)</label><input type="date" id="fau"></div></div>' +
         '<div class="champ" style="margin-top:10px"><label class="f">Motif (facultatif)</label>' +
         '<input type="text" id="fmotif" maxlength="80" placeholder="Congés annuels"></div>' +
         '<button class="btn menthe bloc" id="fajout" style="margin-top:12px">Fermer la boutique sur cette période</button></div>', 'solide') +
   
       carte(entete('❄️', 'Unités frigorifiques', 'Nom, cible et plage de boutons du relevé de températures.') +
         '<div class="stack">' + ENCEINTES.map((e, i) =>
           '<div class="card plat"><div class="champ"><label class="f">Nom</label>' +
           '<input type="text" data-e="' + i + '.nom" value="' + esc(e.nom) + '"></div>' +
           '<div class="grid g3" style="margin-top:10px">' +
           '<div class="champ"><label class="f">Cible affichée</label><input type="text" data-e="' + i + '.cible" value="' + esc(e.cible) + '"></div>' +
           '<div class="champ"><label class="f">Vert de</label><input type="number" data-e="' + i + '.v0" value="' + esc(e.vert[0]) + '"></div>' +
           '<div class="champ"><label class="f">Vert à</label><input type="number" data-e="' + i + '.v1" value="' + esc(e.vert[1]) + '"></div></div>' +
           '<div class="grid g3" style="margin-top:10px">' +
           '<div class="champ"><label class="f">Critique au-dessus de</label><input type="number" data-e="' + i + '.crit" value="' + esc(e.crit) + '"></div>' +
           '<div class="champ"><label class="f">Bouton min</label><input type="number" data-e="' + i + '.lo" value="' + esc(e.lo) + '"></div>' +
           '<div class="champ"><label class="f">Bouton max</label><input type="number" data-e="' + i + '.hi" value="' + esc(e.hi) + '"></div></div>' +
           '<button class="btn fantome bloc sm" data-supp="' + i + '" style="margin-top:8px">Supprimer cette unité</button></div>').join('') + '</div>' +
         '<button class="btn clair bloc" id="ea" style="margin-top:12px">+ Ajouter une unité</button>' +
         '<button class="btn menthe bloc" id="ev" style="margin-top:8px">Enregistrer les unités</button>') +
   
       /* Une seconde carte « Tâches hebdomadaires » proposait ici un jour pour
          les tâches du plan de nettoyage et répondait « Jours enregistrés » :
          aucun écran ne lit ces jours (Tâches du jour et Nettoyage suivent
          « Organiser la semaine », ci-dessus). On ne garde que le rappel des
          tâches qui ont leur propre rythme, que le manager modifie, ajoute
          ou retire. */
       carte(entete('🔁', 'Tâches à rythme propre', 'Hors tableau de la semaine : jours fixes ou intervalle.') +
         '<p class="mini">Les modèles officiels sont désactivés au départ : « Modifier » pour les activer, ' +
         'changer leur rythme ou leur moment. Une tâche active apparaît dans Ma journée le jour où elle est due.</p>' +
         NETTOYAGE.asynchrones.map(a =>
           '<div class="tache"><span class="tx"><span class="tn">' + esc(a.nom) + '</span>' +
           '<span class="tm">' + (a.type === 'jours-fixes'
             ? a.jours.map(x => JOURS_SEMAINE[x]).join(', ')
             : 'tous les ' + a.intervalleJours + ' jours') +
           (a.actif ? ' · rappelée dans Ma journée' : ' · désactivée' + (a.modele ? ' (modèle officiel)' : '')) + '</span></span>' +
           '<button class="btn clair sm" data-asyn="' + esc(a.id) + '">Modifier</button></div>').join('') +
         '<button class="btn clair bloc" id="asyn-ajout" style="margin-top:12px">+ Ajouter une tâche</button>');
   
     $('#hv').onclick = async () => {
     /* Contrôle de cohérence avant d'enregistrer : un début de phase à 18:00
        et une fin à 09:00 étaient acceptés, et Ma journée ne trouvait plus la
        phase en cours. Les heures « HH:MM » se comparent comme du texte. */
     /* Une fin après minuit (09:30 → 00:30) est refusée, et c'est voulu : Ma
        journée (phaseCourante) et la date des saisies coupent la journée à
        minuit. Le message le dit et donne la parade, au lieu de laisser
        croire à une faute de frappe (B3). */
     const h = ['#h1', '#h2', '#h3', '#h4', '#h5', '#h6'].map(x => $(x).value);
     const apresMinuit = (de, a) => a < de && a <= '06:00';    // 22:00 → 00:30, pas 18:00 → 17:00
     if (h.some(x => !/^\d\d:\d\d$/.test(x))) return toast('Renseignez les six horaires', 'erreur');
     if (!(h[0] < h[1])) return toast(apresMinuit(h[0], h[1])
       ? 'Fermeture après minuit non prise en charge (' + h[0] + ' → ' + h[1] + ') : indiquez 23:59 au plus tard'
       : 'La boutique doit fermer après son ouverture (' + h[0] + ' → ' + h[1] + ')', 'erreur');
     if (!(h[2] < h[3])) return toast('La phase d’ouverture doit finir après son début (' + h[2] + ' → ' + h[3] + ')', 'erreur');
     if (!(h[3] <= h[4])) return toast('La phase de fermeture doit commencer après la fin de l’ouverture (' + h[3] + ')', 'erreur');
     if (!(h[4] < h[5])) return toast(apresMinuit(h[4], h[5])
       ? 'La phase de fermeture ne peut pas finir après minuit (' + h[4] + ' → ' + h[5] + ') : indiquez 23:59 au plus tard'
       : 'La phase de fermeture doit finir après son début (' + h[4] + ' → ' + h[5] + ')', 'erreur');
     Object.assign(HORAIRES, { ouverture:$('#h1').value, fermeture:$('#h2').value,
     debutOuverture:$('#h3').value, finOuverture:$('#h4').value,
     debutFermeture:$('#h5').value, finFermeture:$('#h6').value });
     PHASES[0].de = HORAIRES.debutOuverture; PHASES[0].a = HORAIRES.finOuverture;
     PHASES[1].de = HORAIRES.finOuverture;   PHASES[1].a = HORAIRES.debutFermeture;
     PHASES[2].de = HORAIRES.debutFermeture; PHASES[2].a = HORAIRES.finFermeture;
     /* Fermetures relues en base : un autre appareil a pu en ajouter ou en
        retirer depuis l'ouverture de l'écran. */
     const hb = await DB.get('horaires', null);
     if (hb && Array.isArray(hb.fermetures)) HORAIRES.fermetures = hb.fermetures;
     await DB.set('horaires', HORAIRES);
     toast('Horaires enregistrés');
     };

  /* Relit les horaires en base avant d'écrire : un autre appareil a pu
     ajouter une fermeture depuis l'ouverture de l'écran. */
  const ecrireFermetures = async modif => {
    const enBase = (await DB.get('horaires', null)) || {};
    const l = modif(Array.isArray(enBase.fermetures) ? enBase.fermetures.slice() : []);
    HORAIRES.fermetures = l;
    await DB.set('horaires', Object.assign({}, HORAIRES, enBase, { fermetures:l }));
    rendre(STATE.view);
  };
  $('#fajout').onclick = async () => {
    const du = $('#fdu').value, au = $('#fau').value, motif = $('#fmotif').value.trim().slice(0, 80);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(du) || !/^\d{4}-\d{2}-\d{2}$/.test(au)) return toast('Indiquez les deux dates', 'erreur');
    if (au < du) return toast('La fin de la fermeture doit suivre son début', 'erreur');
    await ecrireFermetures(l => l.concat([{ du:du, au:au, motif:motif }]));
    toast('Boutique fermée du ' + fmtD(du) + ' au ' + fmtD(au));
  };
  $$('[data-fsupp]').forEach(b => b.onclick = () => {
    const f = fermetures[+b.dataset.fsupp];
    confirmer('Retirer cette fermeture ?',
      'Du ' + fmtD(f.du) + ' au ' + fmtD(f.au) + ' : les saisies redeviennent attendues ces jours-là.',
      'Retirer', async () => {
        await ecrireFermetures(l => l.filter(x => !(x && x.du === f.du && x.au === f.au)));
        toast('Fermeture retirée');
      });
  });

  $('#hb-ouvrir').onclick = organiserSemaine;
  $('#ck-ouvrir').onclick = () => rendre('cklistes');
  $('#dc-actif').onchange = async e => {
    const on = e.target.checked;
    try {
      const m = Object.assign({}, await DB.get('catalogue:decong', null), { actif: on });
      await DB.set('catalogue:decong', m);
      toast(on ? 'Minuteurs affichés dans Ma journée' : 'Minuteurs retirés de Ma journée');
    } catch (err) { e.target.checked = !on; toast('Enregistrement impossible, réessayez', 'erreur'); }
  };
  $$('[data-congel]').forEach(cb => cb.onchange = async () => {
    const familles = $$('[data-congel]').filter(x => x.checked).map(x => x.dataset.congel);
    try {
      await DB.set('catalogue:congeles', { familles: familles });
      await chargerCongeles();
      toast('Réglage enregistré');
    } catch (err) { cb.checked = !cb.checked; toast('Enregistrement impossible, réessayez', 'erreur'); }
  });
  $('#hb-resp').onclick   = attribuerResponsables;
  $$('[data-asyn]').forEach(b => b.onclick = () => modifierAsynchrone(b.dataset.asyn));
  $('#asyn-ajout').onclick = () => modifierAsynchrone(null);
   
     $$('[data-supp]').forEach(b => b.onclick = () => {
       const e = ENCEINTES[+b.dataset.supp];
       confirmer('Supprimer ' + e.nom + ' ?',
         'L’unité disparaîtra du relevé de températures. L’historique déjà saisi est conservé.',
         'Supprimer', async () => {
           ENCEINTES.splice(+b.dataset.supp, 1);
           await DB.set('enceintes', ENCEINTES);
           toast('Unité supprimée'); rendre(STATE.view);
         });
     });
     $('#ea').onclick = async () => {
       /* Le redessin effaçait sans prévenir un nom ou une plage modifiés mais
          pas encore enregistrés : on les remet dans leurs champs, toujours à
          enregistrer avec « Enregistrer les unités ». */
       const enCours = {};
       $$('[data-e]').forEach(i => { enCours[i.dataset.e] = i.value; });
       ENCEINTES.push({ id:'u' + uid().slice(0, 4), nom:'Nouvelle unité', cible:'—',
                        lo:-24, hi:8, pas:1, vert:[-20, -17], crit:-15, zone:'boutique' });
       await DB.set('enceintes', ENCEINTES);
       await rendre(STATE.view);
       $$('[data-e]').forEach(i => { if (enCours[i.dataset.e] !== undefined) i.value = enCours[i.dataset.e]; });
     };
     $('#ev').onclick = async () => {
       /* Contrôlé sur une copie avant d'écrire : un champ vidé devenait 0 °C
          (frigo toujours « critique ») et une plage verte inversée passait. */
       const copie = ENCEINTES.map(e => Object.assign({}, e, { vert:(e.vert || []).slice() }));
       let vide = false;
       $$('[data-e]').forEach(i => {
         const [k, f] = i.dataset.e.split('.');
         const e = copie[+k];
         const chiffre = ['v0','v1','crit','lo','hi'].indexOf(f) >= 0;
         if (chiffre && String(i.value).trim() === '') { vide = true; return; }
         if (f === 'v0') e.vert[0] = num(i.value);
         else if (f === 'v1') e.vert[1] = num(i.value);
         else if (chiffre) e[f] = num(i.value);
         else e[f] = i.value;
       });
       if (vide) return toast('Une température est vide : renseignez-la', 'erreur');
       const faux = copie.filter(e => !(e.vert[0] <= e.vert[1]) || !(e.lo < e.hi) || !(e.crit > e.vert[1]))[0];
       if (faux) return toast(faux.nom + ' : plage verte, limite critique ou bornes incohérentes', 'erreur');
       copie.forEach((e, i) => Object.assign(ENCEINTES[i], e));
       await DB.set('enceintes', ENCEINTES);
       toast('Unités enregistrées');
     };
   };
   
   /* Organisation de la semaine : le manager déplace les tâches d'un jour à
   l'autre et désigne qui s'en charge. L'équipe ne voit que le résultat. */
async function organiserSemaine() {
  const plan = await planHebdo();
  const JOURS_COURTS = ['', 'L', 'M', 'M', 'J', 'V', 'S', 'D'];

  const rendreEditeur = () => {
    const programmees = plan.filter(t => !t.procedure && t.jours.length);
    const libres      = plan.filter(t => !t.procedure && !t.jours.length);
    const enProcedure = plan.filter(t => t.procedure);

    const ligne = t =>
      '<div class="card plat" style="margin-bottom:10px">' +
      '<b style="font-size:14px;line-height:1.3;display:block">' + esc(t.libelle) + '</b>' +
      '<div class="jours" style="margin-top:10px">' +
      [1,2,3,4,5,6,7].map(k =>
        '<button type="button" class="jbtn' + (t.jours.indexOf(k) >= 0 ? ' on' : '') +
        '" data-j="' + esc(t.id) + '.' + k + '">' + JOURS_COURTS[k] + '</button>').join('') + '</div>' +
      '<div class="champ" style="margin-top:10px"><label class="f">Attribuée à</label>' +
      '<select data-a="' + esc(t.id) + '"><option value="">Toute l’équipe</option>' +
      EQUIPE.map(e => '<option value="' + esc(e.id) + '"' +
        (t.assignee === e.id ? ' selected' : '') + '>' + esc(e.prenom) + '</option>').join('') +
      '</select></div></div>';

    $('#sheet-corps').innerHTML =
      '<h2 id="sheet-titre">Organiser la semaine</h2>' +
      '<p class="sub">Cochez les jours où chaque tâche doit être faite.</p>' +

      '<div style="max-height:58vh;overflow:auto">' +

      '<div class="entete"><h3>Programmées</h3>' +
      '<span class="pousse mini num">' + programmees.length + '</span></div>' +
      (programmees.length ? programmees.map(ligne).join('') : '<p class="mini">Aucune</p>') +

      '<div class="entete"><h3>Non programmées</h3>' +
      '<span class="pousse mini num">' + libres.length + '</span></div>' +
      (libres.length ? libres.map(ligne).join('') : '<p class="mini">Aucune</p>') +

      (enProcedure.length
        ? '<div class="entete"><h3>Déjà faites chaque jour</h3></div>' +
          '<p class="mini" style="margin-bottom:10px">Ces postes figurent dans la procédure ' +
          'd’ouverture ou de fermeture. Les programmer ici les ferait demander deux fois.</p>' +
          enProcedure.map(t =>
            '<div class="tache"><span class="tx"><span class="tn">' + esc(t.libelle) + '</span>' +
            '<span class="tm">Procédure ' + (t.procedure === 'ouverture' ? 'd’ouverture' : 'de fermeture') +
            '</span></span></div>').join('')
        : '') +

      '</div>' +
      '<div class="actions"><button class="btn clair" id="os-x">Annuler</button>' +
      '<button class="btn menthe" id="os-ok">Enregistrer</button></div>' +
      '<button class="btn fantome bloc" id="os-raz" style="margin-top:8px">' +
      'Rétablir le tableau d’origine</button>';

    $('#os-x').onclick = closeSheet;

    $$('[data-j]').forEach(b => b.onclick = () => {
      const [id, k] = b.dataset.j.split('.');
      const t = plan.filter(x => x.id === id)[0];
      if (!t) return;
      const n = +k, i = t.jours.indexOf(n);
      if (i >= 0) t.jours.splice(i, 1); else t.jours.push(n);
      t.jours.sort();
      b.classList.toggle('on', i < 0);
    });
    $$('[data-a]').forEach(s => s.onchange = () => {
      const t = plan.filter(x => x.id === s.dataset.a)[0];
      if (t) t.assignee = s.value || null;
    });

    $('#os-ok').onclick = async () => {
      const out = {};
      plan.forEach(t => { out[t.id] = { jours:t.jours, assignee:t.assignee || null }; });
      await DB.set('hebdo:plan', out);
      TACHES_HEBDO.forEach(t => { if (out[t.id]) Object.assign(t, out[t.id]); });
      await feed('ok', STATE.user.prenom + ' a réorganisé les tâches de la semaine');
      closeSheet();
      toast('Semaine enregistrée');
      rendre(STATE.view);
    };

    $('#os-raz').onclick = () => confirmer('Rétablir le tableau d’origine ?',
      'Les jours et les attributions reviendront à la transcription du tableau ' +
      'affiché en boutique. Les tâches déjà validées ne sont pas touchées.',
      'Rétablir', async () => {
        await DB.del('hebdo:plan');
        TACHES_HEBDO = TACHES_HEBDO_DEF.map(t => Object.assign({}, t, { jours:(t.jours || []).slice() }));
        closeSheet(); toast('Tableau rétabli'); rendre(STATE.view);
      },
      /* La confirmation occupe la même feuille : « Annuler » fermait tout et
         perdait l'organisation en cours. On y revient, bascules comprises. */
      () => rendreEditeur());
  };

  showSheet('<div class="vide">Chargement…</div>');
  rendreEditeur();
}

/* Changements du manager ({ id: { nom, type, jours, intervalleJours } })
   appliqués sur la référence d'usine : une tâche ajoutée ou une consigne
   corrigée dans config.js arrive quand même dans les boutiques.
   Une tâche ajoutée par le manager porte « cree » ; une tâche retirée garde
   une entrée { supprime:true } : la fusion par champ, à l'écriture comme au
   rejeu hors ligne, ferait sinon revenir une clé simplement effacée. */
function appliquerAsynchrones(surcharges) {
  const sc = surcharges || {};
  const usine = ASYNCHRONES_DEF.map(a =>
    Object.assign({}, a, { jours:(a.jours || []).slice() }, sc[a.id] || {}));
  const ajouts = Object.keys(sc)
    .filter(id => sc[id] && sc[id].cree && !ASYNCHRONES_DEF.some(a => a.id === id))
    .map(id => Object.assign({ id:id, icone:'🔁', phase:'fermeture', jours:[] }, sc[id]))
    .sort((x, y) => String(x.cree).localeCompare(String(y.cree)));
  /* Modèle d'usine : rappelé seulement si le manager l'a activé. Tâche créée
     par le manager : active sauf s'il l'a désactivée. */
  NETTOYAGE.asynchrones = usine.concat(ajouts).filter(a => !a.supprime)
    .map(a => Object.assign(a, { actif: a.modele ? a.actif === true : a.actif !== false }));
  /* L'ancienne ligne o17 de la check-list (lavettes neuves) est devenue cette
     tâche : une boutique qui l'avait activée la garde. */
  const ln = NETTOYAGE.asynchrones.filter(a => a.id === 'lavettes_neuves')[0];
  if (ln && !sc.lavettes_neuves && typeof _ckBoutique !== 'undefined' &&
      _ckBoutique.actives.indexOf('o17') >= 0) ln.actif = true;
}

/* Tâches à rythme propre dues ce jour-là pour cette phase (Ma journée).
   Dernier passage sous « async:<id> » ({ jour, par, at, prec }). Une tâche
   faite ce jour-là reste affichée, cochée. Jamais faite : due tout de suite. */
async function asyncPourJournee(jour, phase) {
  const out = [];
  for (const a of NETTOYAGE.asynchrones) {
    if (!a.actif || (a.phase || 'fermeture') !== phase) continue;
    const dernier = await DB.get('async:' + a.id, null).catch(() => null);
    const dj = dernier && /^\d{4}-\d{2}-\d{2}$/.test(dernier.jour) ? dernier.jour : null;
    let du = false, retard = 0;
    if (dj === jour) du = true;
    else if (a.type === 'jours-fixes') du = (a.jours || []).indexOf(jourISO(jour)) >= 0;
    else if (!dj || dj > jour) du = !dj;
    else {
      const e = Math.round((new Date(jour + 'T12:00:00') - new Date(dj + 'T12:00:00')) / 864e5);
      du = e >= (a.intervalleJours || 7);
      retard = Math.max(0, e - (a.intervalleJours || 7));
    }
    if (du) out.push({ id: 'as_' + a.id, asyncId: a.id, async: true, sansPhoto: !!a.sansPhoto,
      t: (a.icone ? a.icone + ' ' : '') + a.nom + (retard ? ' (en retard de ' + retard + ' j)' : '') });
  }
  return out;
}

/* Même principe pour les rôles des responsables de la semaine
   ({ id: { libelle } | { supprime:true } | { libelle, cree } }). On
   reconstruit RESPONSABLES en place : c'est une constante partagée. */
function appliquerRoles(surcharges) {
  const sc = surcharges || {};
  const usine = RESPONSABLES_DEF.map(r => Object.assign({}, r, sc[r.id] || {}));
  const ajouts = Object.keys(sc)
    .filter(id => sc[id] && sc[id].cree && !RESPONSABLES_DEF.some(r => r.id === id))
    .map(id => Object.assign({ id:id, icone:'👤' }, sc[id]))
    .sort((x, y) => String(x.cree).localeCompare(String(y.cree)));
  RESPONSABLES.splice(0, RESPONSABLES.length, ...usine.concat(ajouts).filter(r => !r.supprime));
}

/* Tâche à rythme propre : nom, jours fixes ou intervalle glissant. On
   travaille sur une copie ; rien n'est écrit tant que ce n'est pas valide.
   L'identifiant ne change pas, le dernier passage (« async: ») reste lié.
   id null : nouvelle tâche. */
function modifierAsynchrone(id) {
  const nouvelle = !id;
  const a = nouvelle
    ? { id:'a_' + uid(), nom:'', type:'jours-fixes', jours:[], intervalleJours:7 }
    : NETTOYAGE.asynchrones.filter(x => x.id === id)[0];
  if (!a) return;
  const t = Object.assign({}, a, { jours:(a.jours || []).slice() });
  const JOURS_COURTS = ['', 'L', 'M', 'M', 'J', 'V', 'S', 'D'];

  const dessiner = () => {
    showSheet(
      '<h2 id="sheet-titre">' + (nouvelle ? 'Nouvelle tâche' : 'Modifier la tâche') + '</h2>' +
      '<div class="champ" style="margin-top:14px"><label class="f">Nom</label>' +
      '<input type="text" id="as-nom" maxlength="80" value="' + esc(t.nom) + '"></div>' +
      '<div class="champ" style="margin-top:14px"><label class="f">Rythme</label>' +
      '<select id="as-type">' +
      '<option value="jours-fixes"' + (t.type === 'jours-fixes' ? ' selected' : '') + '>Jours fixes</option>' +
      '<option value="intervalle"' + (t.type !== 'jours-fixes' ? ' selected' : '') + '>Tous les X jours</option>' +
      '</select></div>' +
      '<div class="champ" style="margin-top:14px"><label class="f">Moment de la journée</label>' +
      '<select id="as-phase">' + PHASES.map(p => '<option value="' + p.id + '"' +
        ((t.phase || 'fermeture') === p.id ? ' selected' : '') + '>' + esc(p.label) + '</option>').join('') + '</select></div>' +
      '<label class="mini" style="display:flex;gap:8px;align-items:center;margin-top:14px">' +
      '<input type="checkbox" id="as-actif"' + (t.actif !== false ? ' checked' : '') + '> Rappeler dans Ma journée</label>' +
      (t.type === 'jours-fixes'
        ? '<div class="jours" style="margin-top:14px">' + [1,2,3,4,5,6,7].map(k =>
            '<button type="button" class="jbtn' + (t.jours.indexOf(k) >= 0 ? ' on' : '') +
            '" data-asj="' + k + '">' + JOURS_COURTS[k] + '</button>').join('') + '</div>'
        : '<div class="champ" style="margin-top:14px"><label class="f">Intervalle (jours)</label>' +
          '<input type="number" id="as-int" min="1" max="366" step="1" value="' +
          esc(t.intervalleJours || 7) + '"></div>') +
      '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
      '<button class="btn menthe" id="as-ok">Enregistrer</button></div>' +
      (nouvelle ? '' : '<button class="btn fantome bloc" id="as-supp" style="margin-top:8px">Supprimer cette tâche</button>'));

    /* Changer de rythme redessine la feuille : on garde le nom en cours. */
    $('#as-type').onchange = () => {
      t.nom = $('#as-nom').value;
      t.phase = $('#as-phase').value; t.actif = $('#as-actif').checked;
      if ($('#as-int')) t.intervalleJours = $('#as-int').value;
      t.type = $('#as-type').value;
      dessiner();
      _feuilleModifiee = true;
    };
    $$('[data-asj]').forEach(b => b.onclick = () => {
      const k = +b.dataset.asj, p = t.jours.indexOf(k);
      if (p >= 0) t.jours.splice(p, 1); else t.jours.push(k);
      t.jours.sort();
      b.classList.toggle('on', p < 0);
    });

    $('#as-ok').onclick = async () => {
      const nom = $('#as-nom').value.trim();
      if (!nom) return toast('Donnez un nom à la tâche', 'erreur');
      const out = { nom:nom, type:t.type, jours:t.jours, intervalleJours:null,
                    phase: $('#as-phase').value, actif: $('#as-actif').checked };
      if (t.type === 'jours-fixes') {
        if (!t.jours.length) return toast('Choisissez au moins un jour', 'erreur');
      } else {
        const n = Number($('#as-int').value);
        if (!Number.isInteger(n) || n < 1 || n > 366) return toast('Intervalle entre 1 et 366 jours', 'erreur');
        out.intervalleJours = n;
        out.jours = [];
      }
      /* Relu juste avant d'écrire : un changement fait entre-temps sur un
         autre appareil, pour une autre tâche, n'est pas effacé. */
      const sc = Object.assign({}, await DB.get('asynchrones', null));
      if (nouvelle || (sc[a.id] && sc[a.id].cree)) out.cree = (sc[a.id] && sc[a.id].cree) || nowISO();
      sc[a.id] = out;
      await DB.set('asynchrones', sc);
      appliquerAsynchrones(sc);
      await feed('ok', STATE.user.prenom + (nouvelle ? ' a ajouté' : ' a modifié') + ' la tâche « ' + nom + ' »');
      closeSheet();
      toast(nouvelle ? 'Tâche ajoutée' : 'Tâche modifiée');
      rendre(STATE.view);
    };

    if ($('#as-supp')) $('#as-supp').onclick = () => {
      t.nom = $('#as-nom').value;
      if ($('#as-int')) t.intervalleJours = $('#as-int').value;
      confirmer('Supprimer « ' + a.nom + ' » ?',
        'La tâche disparaîtra des Paramètres et du registre exporté. Les passages déjà enregistrés sont conservés.',
        'Supprimer', async () => {
          const sc = Object.assign({}, await DB.get('asynchrones', null));
          sc[a.id] = { supprime:true };
          await DB.set('asynchrones', sc);
          appliquerAsynchrones(sc);
          await feed('ok', STATE.user.prenom + ' a supprimé la tâche « ' + a.nom + ' »');
          closeSheet(); toast('Tâche supprimée'); rendre(STATE.view);
        },
        /* « Annuler » revient à la feuille, saisie en cours comprise. */
        () => { dessiner(); _feuilleModifiee = true; });
    };
  };
  dessiner();
}

/* Les responsabilités de la semaine, en bas du tableau du mur. Le manager
   désigne qui s'en charge, et peut renommer, retirer ou ajouter un rôle. */
async function attribuerResponsables() {
  const resp = await DB.get('hebdo:responsables', {}) || {};
  appliquerRoles(await DB.get('hebdo:roles', null));
  /* Copie de travail : rien n'est écrit avant « Enregistrer ». */
  const roles = RESPONSABLES.map(r => ({ id:r.id, libelle:r.libelle, icone:r.icone,
                                         qui:resp[r.id] || '', cree:r.cree || null }));
  const retires = [];

  /* Redessiner la feuille (ajout, retrait) ne doit rien perdre de la saisie. */
  const relire = () => {
    $$('[data-rl]').forEach(i => {
      const r = roles.filter(x => x.id === i.dataset.rl)[0];
      if (r) r.libelle = i.value;
    });
    $$('[data-r]').forEach(s => {
      const r = roles.filter(x => x.id === s.dataset.r)[0];
      if (r) r.qui = s.value;
    });
  };

  const dessiner = () => {
    showSheet(
      '<h2 id="sheet-titre">Responsables de la semaine</h2>' +
      '<p class="sub">Les rôles du bas du tableau : qui s’en charge cette semaine.</p>' +
      roles.map(r =>
        '<div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line)">' +
        '<div class="champ"><label class="f">' + esc(r.icone) + ' Rôle</label>' +
        '<input type="text" maxlength="120" data-rl="' + esc(r.id) + '" value="' + esc(r.libelle) + '"></div>' +
        '<div class="champ" style="margin-top:10px"><label class="f">Responsable</label>' +
        '<select data-r="' + esc(r.id) + '"><option value="">Personne</option>' +
        EQUIPE.map(e => '<option value="' + esc(e.id) + '"' +
          (r.qui === e.id ? ' selected' : '') + '>' + esc(e.prenom) + '</option>').join('') +
        '</select></div>' +
        '<button class="btn fantome bloc sm" data-rs="' + esc(r.id) + '" style="margin-top:8px">Retirer ce rôle</button></div>').join('') +
      '<button class="btn clair bloc" id="ar-ajout" style="margin-top:12px">+ Ajouter un rôle</button>' +
      '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
      '<button class="btn menthe" id="ar-ok">Enregistrer</button></div>');

    $('#ar-ajout').onclick = () => {
      relire();
      roles.push({ id:'r_' + uid(), libelle:'', icone:'👤', qui:'', cree:nowISO() });
      dessiner();
      _feuilleModifiee = true;   // showSheet l'a remis à zéro : toucher le voile demandera confirmation
      const champs = $$('[data-rl]');
      if (champs.length) champs[champs.length - 1].focus();
    };
    $$('[data-rs]').forEach(b => b.onclick = () => {
      relire();
      const k = roles.findIndex(x => x.id === b.dataset.rs);
      if (k < 0) return;
      retires.push(roles[k]);
      roles.splice(k, 1);
      dessiner();
      _feuilleModifiee = true;
    });

    $('#ar-ok').onclick = async () => {
      relire();
      roles.forEach(r => { r.libelle = String(r.libelle || '').trim(); });
      if (roles.some(r => !r.libelle)) return toast('Donnez un nom à chaque rôle', 'erreur');
      /* Relu juste avant d'écrire, comme les tâches à rythme propre. */
      const sc = Object.assign({}, await DB.get('hebdo:roles', null));
      roles.forEach(r => {
        const usine = RESPONSABLES_DEF.filter(d => d.id === r.id)[0];
        sc[r.id] = usine ? { libelle:r.libelle } : { libelle:r.libelle, cree:r.cree || nowISO() };
      });
      retires.forEach(r => { sc[r.id] = { supprime:true }; });
      /* « hebdo:responsables » est fusionné champ par champ : une clé
         absente gardait l'ancien responsable. On écrit donc '' pour
         « Personne » et pour un rôle retiré. */
      const out = {};
      roles.forEach(r => { out[r.id] = r.qui || ''; });
      retires.forEach(r => { out[r.id] = ''; });
      await DB.set('hebdo:roles', sc);
      await DB.set('hebdo:responsables', out);
      appliquerRoles(sc);
      await feed('ok', STATE.user.prenom + ' a mis à jour les responsables de la semaine');
      closeSheet();
      toast('Responsables enregistrés');
      rendre(STATE.view);
    };
  };
  dessiner();
}

/* =============================================================================
   P. NETTOYAGE — le tableau hebdomadaire, et rien d'autre
   L'écran montre les tâches du jour telles qu'elles figurent sur le tableau
   affiché en boutique. Un jour, une colonne. Le registre quotidien des postes
   7/7 reste dans l'historique mais n'encombre plus cet écran.
   ========================================================================== */
V.clean = async function () {
  const j = STATE.jour;
  const taches = await tachesHebdoDuJour(j);
  const rec = await DB.get('hebdo:' + j, {});
  const preuves = (await DB.get('preuves:' + j, [])).filter(p => !p.supprime);
  const photosDe = id => preuves.filter(p => p.tache === id);
  const faits = taches.filter(t => rec[t.id] && rec[t.id].ok).length;

  $('#vue-actions').innerHTML = '';

  /* Fermeture datée (Réglages › Horaires et fermeture) : rien n'est dû, et
     l'écran proposait quand même le tableau pendant l'intersaison. On affiche
     « Boutique fermée » et on replie la liste, que l'équipe peut rouvrir pour
     consigner un nettoyage fait malgré tout. Un jour hors semaine n'est pas
     concerné : le manager peut y avoir placé un grand nettoyage. Si quelque
     chose est déjà enregistré ce jour-là, la liste reste visible. Horaires
     relus d'abord : une fermeture ajoutée ou retirée ailleurs compte tout de suite. */
  const hz = await DB.get('horaires', null);
  if (hz && Array.isArray(hz.fermetures)) HORAIRES.fermetures = hz.fermetures;
  const fermeJ = fermetureDu(j);
  const dejaSaisi = Object.keys(rec).length > 0 || preuves.length > 0;
  const bandeauFerme = fermeJ
    ? carte(entete('🔒', 'Boutique fermée', 'Du ' + fmtD(fermeJ.du) + ' au ' + fmtD(fermeJ.au)) +
        (fermeJ.motif ? '<p class="mini">' + esc(fermeJ.motif) + '</p>' : '') +
        '<p class="mini">Aucun nettoyage n’est attendu pendant la fermeture.</p>' +
        (!dejaSaisi && STATE.cleanFermeVoir !== j && taches.length && peutModifier(j)
          ? '<button class="btn clair sm" id="cl-voir" style="margin-top:10px">Afficher les tâches quand même</button>' : ''),
        'solide')
    : '';
  if (fermeJ && !dejaSaisi && STATE.cleanFermeVoir !== j) {
    $('#page').innerHTML = navJour(j) + bandeauFerme;
    brancherNavJour('clean');
    const bv = $('#cl-voir');
    if (bv) bv.onclick = () => { STATE.cleanFermeVoir = j; rendre('clean'); };
    return;
  }

  $('#page').innerHTML =
    navJour(j) + bandeauFerme +
    /* L'avancement tient dans une bande plutôt que dans une carte à moitié
       vide : une ligne de texte et une jauge ne justifiaient pas soixante
       pixels de hauteur à elles seules. */
    '<div class="avanc"><span>' + (taches.length
      ? faits + ' sur ' + taches.length + ' tâches faites'
      : 'Aucune tâche prévue ce jour') + '</span>' +
    (taches.length
      ? '<div class="jauge"><i style="width:' +
        Math.round(faits / taches.length * 100) + '%"></i></div>'
      : '') + '</div>' +

    (taches.length
      /* Faites en bas, à faire en haut ; chacune garde son numéro d'origine. */
      ? '<div class="stack" style="margin-top:12px">' + taches.map((t, i) => ({ t: t, n: i + 1 }))
          .sort((a, b) => (!!(rec[a.t.id] && rec[a.t.id].ok) - !!(rec[b.t.id] && rec[b.t.id].ok)) || a.n - b.n)
          .map(({ t, n }) => {
          const v = rec[t.id] || {};
          const ph = photosDe(t.id);
          const qui = t.assignee ? (EQUIPE.filter(e => e.id === t.assignee)[0] || {}).prenom : null;
          return carte(
            '<div class="tache' + (v.ok ? ' on' : '') + '">' +
            '<span class="tnum">' + n + '</span>' +
            '<button class="box" data-hb="' + esc(t.id) + '">✓</button>' +
            '<span class="tx"><span class="tn">' + esc(t.libelle) + '</span>' +
            '<span class="tm">' + (v.ok ? esc(v.par) + ' · ' + heure(v.at)
              : (qui ? 'Attribuée à ' + esc(qui) : 'Photo obligatoire')) +
            (ph.length ? ' · ' + ph.length + ' ' + accord(ph.length, 'photo') : '') + '</span></span>' +
            '<button class="btn ' + (ph.length ? 'menthe' : 'clair') + ' sm" data-hbp="' + esc(t.id) + '"' +
            (ph.length >= HEBDO.photosMax ? ' disabled' : '') + '>' +
            (ph.length ? '✓ Photo' : 'Photo') + '</button></div>' +
            /* Vignettes communes, cliquables (voir en grand, supprimer). */
            vignettes(ph, j),
            v.ok ? 'menthe' : '');
        }).join('') + '</div>'
      : vide('', 'Rien de prévu au tableau ce jour.'));

  brancherNavJour('clean');
  brancherVignettes(() => rendre('clean'), !peutModifier(j));
  if (!peutModifier(j)) return;

  $$('[data-hbp]').forEach(b => b.onclick = async () => {
    const t = taches.filter(x => x.id === b.dataset.hbp)[0];
    const p = await attacherPreuve(j, t.id, t.libelle);
    if (p) { toast('Photo ajoutée'); rendre('clean'); }
  });

  $$('[data-hb]').forEach(b => b.onclick = async () => {
    const id = b.dataset.hb, actif = !(rec[id] && rec[id].ok);
    if (actif && HEBDO.photosObligatoires && photosDe(id).length < HEBDO.photosMin) {
      toast('Photographiez d’abord le résultat', 'erreur');
      const ph = $('[data-hbp="' + id + '"]');
      if (ph) ph.click();
      return;
    }
    rec[id] = actif ? { ok:1, par:STATE.user.prenom, employe:STATE.user.id, at:nowISO() } : { ok:0 };
    await DB.set('hebdo:' + j, rec);
    if (actif) {
      const t = taches.filter(x => x.id === id)[0];
      await feed('ok', STATE.user.prenom + ' : ' + t.libelle);
    }
    rendre('clean');
  });
};

/* =============================================================================
   O. ANOMALIES
   Tout ce qui ne rentre dans aucun registre : une panne, un carreau cassé, un
   client mécontent. Sans cet endroit, ces choses se disent à l'oral et se
   perdent — ou finissent dans le carnet de relève, où personne ne les suit.
   ========================================================================== */
PAGES.anomalie = { titre:'Anomalie', sous:'Signaler un problème constaté en boutique' };

V.anomalie = async function () {
  const liste = (await DB.get('anomalies', [])).slice().reverse();
  const ouvertes = liste.filter(a => !a.resolue);
  const traitees = liste.filter(a => a.resolue).slice(0, 10);

  $('#vue-actions').innerHTML = '';
  $('#page').innerHTML =
    carte('<h2>Signaler un problème</h2>' +
      '<div class="cs">Panne, casse, produit non conforme, incident client.</div>' +
      '<button class="btn corail bloc xl" id="an-new" style="margin-top:14px">Signaler</button>', 'solide') +

    (ouvertes.length
      ? '<div class="entete"><h3>En cours</h3><span class="pousse mini num">' + ouvertes.length + '</span></div>' +
        '<div class="stack">' + ouvertes.map(carteAnomalie).join('') + '</div>'
      : carte('<div class="alerte ok"><span class="ai">•</span><div><b>Aucune anomalie en cours</b>' +
        '<p>Tout ce qui a été signalé a été traité.</p></div></div>', 'plat')) +

    (traitees.length
      ? '<div class="entete"><h3>Traitées</h3></div><div class="stack">' +
        traitees.map(carteAnomalie).join('') + '</div>'
      : '');

  $('#an-new').onclick = formulaireAnomalie;
  /* Photo en grand, avec la possibilité de la retirer du signalement. */
  $$('[data-anoph]').forEach(im => im.onclick = async () => {
    const l = await DB.get('anomalies', []);
    const a = l.filter(x => x.id === im.dataset.anoph)[0];
    if (!a || !a.photo) return;
    const plein = document.createElement('div');
    plein.className = 'photo-plein';
    plein.innerHTML = '<img src="' + esc(a.photo) + '" alt="">' +
      '<div class="pp-barre">' +
      '<button type="button" class="btn clair sm" data-pp-fermer>Fermer</button>' +
      (a.resolue ? '' : '<button type="button" class="btn corail sm" data-pp-suppr>Retirer la photo</button>') +
      '</div>';
    document.body.appendChild(plein);
    plein.querySelector('[data-pp-fermer]').onclick = () => plein.remove();
    const bs = plein.querySelector('[data-pp-suppr]');
    if (bs) bs.onclick = () => {
      plein.remove();
      confirmer('Retirer la photo ?',
        'Le signalement « ' + (a.titre || '') + ' » restera, sans son illustration.',
        'Retirer', async () => {
          const l2 = await DB.get('anomalies', []);
          const a2 = l2.filter(x => x.id === a.id)[0];
          if (a2) delete a2.photo;
          await DB.set('anomalies', l2);
          await feed('warn', STATE.user.prenom + ' a retiré la photo de : ' + a.titre);
          toast('Photo retirée');
          rendre('anomalie');
        });
    };
  });
  /* Un seul appui, sans confirmation, et ouvert à toute l'équipe : un
     signalement quittait « En cours » avant que le manager l'ait vu. On
     confirme, et l'équipier ne clôt que ce qu'il a lui-même signalé. */
  $$('[data-res]').forEach(b => b.onclick = () => {
    const vue = liste.filter(x => x.id === b.dataset.res)[0];
    if (!vue || !peutClore(vue)) return;
    confirmer('Marquer comme traitée ?',
      '« ' + (vue.titre || '') + ' » passera dans « Traitées »' +
      (STATE.user.role === 'manager' ? '.' : ' et ne sera plus suivi par ' +
        (typeof nomManager === 'function' ? nomManager() : 'le manager') + '.'),
      'Marquer traitée', async () => {
        const l = await DB.get('anomalies', []);
        const a = l.filter(x => x.id === b.dataset.res)[0];
        if (a) { a.resolue = true; a.resoluePar = STATE.user.prenom; a.resolueAt = nowISO(); }
        await DB.set('anomalies', l);
        if (a) await feed('ok', STATE.user.prenom + ' a traité : ' + a.titre);
        rendre('anomalie');
      });
  });
};

/* Le manager clôt tout signalement ; l'équipier, seulement les siens. */
function peutClore(a) {
  if (!STATE.user || !a) return false;
  return STATE.user.role === 'manager' || (!!a.employe && a.employe === STATE.user.id);
}

function carteAnomalie(a) {
  const c = ANOMALIES.categories.filter(x => x.id === a.categorie)[0] || ANOMALIES.categories[6];
  const g = ANOMALIES.gravites.filter(x => x.id === a.gravite)[0] || ANOMALIES.gravites[2];
  return carte(
    '<div class="rang" style="align-items:flex-start">' +
    '<div style="flex:1;min-width:0"><b>' + esc(a.titre) + '</b>' +
    '<div class="mini" style="margin-top:3px">' + esc(c.libelle) + '</div>' +
    (a.detail ? '<p class="mini" style="margin-top:4px">' + esc(a.detail) + '</p>' : '') +
    '<div class="mini" style="margin-top:4px">' + esc(a.par) + ' · ' + fmtDC(a.jour) + ' ' + heure(a.at) +
    (a.resolue ? ' · traitée par ' + esc(a.resoluePar) : '') + '</div></div>' +
    pastille(a.resolue ? 'n' : g.couleur, a.resolue ? 'Traitée' : g.id) + '</div>' +
    /* Cliquable : l'aperçu est rogné en hauteur, et c'est justement le détail
       qu'on a photographié — une fuite, un joint, une pièce cassée — qu'on a
       besoin de voir en entier. */
    (a.photo ? '<img src="' + esc(a.photo) + '" alt="" data-anoph="' + esc(a.id) + '" ' +
      'style="width:100%;max-height:190px;object-fit:cover;border-radius:10px;' +
      'margin-top:10px;cursor:pointer">' : '') +
    (a.resolue || !peutClore(a) ? '' : '<button class="btn clair bloc sm" data-res="' + esc(a.id) +
      '" style="margin-top:10px">Marquer comme traitée</button>'),
    a.resolue ? 'plat' : (g.couleur === 'bad' ? 'corail' : g.couleur === 'warn' ? 'ambre' : ''));
}

function formulaireAnomalie() {
  let categorie = null, gravite = 'gene', photo = null;
  const memo = { titre:'', detail:'' };
  const garder = () => {
    if ($('#an-t')) memo.titre = $('#an-t').value.trim();
    if ($('#an-d')) memo.detail = $('#an-d').value.trim();
  };

  const dessiner = () => {
    $('#sheet-corps').innerHTML =
      '<h2 id="sheet-titre">Signaler un problème</h2>' +
      '<p class="sub">' + esc((m => m.charAt(0).toUpperCase() + m.slice(1))(typeof nomManager === 'function' ? nomManager() : 'le manager')) + ' le verra immédiatement dans sa tour de contrôle.</p>' +

      '<div class="entete"><h3>De quoi s’agit-il ?</h3></div>' +
      '<div class="chips" id="an-cat">' + ANOMALIES.categories.map(c =>
        '<button type="button" class="chip' + (categorie === c.id ? ' on' : '') +
        '" data-c="' + c.id + '">' + esc(c.libelle) + '</button>').join('') + '</div>' +

      '<div class="champ" style="margin-top:16px"><label class="f">En une phrase</label>' +
      '<input type="text" id="an-t" value="' + esc(memo.titre) + '" placeholder="Ex. la crêpière ne chauffe plus"></div>' +

      '<div class="champ" style="margin-top:14px"><label class="f">Détail (facultatif)</label>' +
      '<textarea id="an-d" placeholder="Depuis quand, ce qui a été tenté, conséquence sur le service.">' +
      esc(memo.detail) + '</textarea>' +
      '<p class="mini" style="margin-top:6px">' + esc(CONSIGNE_TEXTE_LIBRE) + '</p></div>' +

      '<div class="entete"><h3>Gravité</h3></div>' +
      '<div class="stack">' + ANOMALIES.gravites.map(g =>
        '<button type="button" class="menu-item" data-g="' + g.id + '"' +
        (gravite === g.id ? ' style="border-color:var(--encre);border-width:1.5px"' : '') + '>' +
        '<span class="mi-tx"><span class="mi-t">' + esc(g.libelle) + '</span></span>' +
        '<span class="mi-fl">' + (gravite === g.id ? '✓' : '') + '</span></button>').join('') + '</div>' +

      '<button class="btn ' + (photo ? 'menthe' : 'ciel') + ' bloc" id="an-ph" style="margin-top:14px">' +
      (photo ? '✓ Photo jointe (en reprendre une)' : 'Photographier le problème') + '</button>' +
      /* On peut la voir en grand et la retirer : une photo ratée ne doit pas
         rester attachée à un signalement qu'on transmet au manager. */
      (photo
        ? '<img src="' + photo + '" alt="" id="an-apercu" style="width:100%;max-height:200px;' +
          'object-fit:cover;border-radius:10px;margin-top:10px;cursor:pointer">' +
          '<button class="btn fantome bloc sm" id="an-ph-suppr" style="margin-top:6px">' +
          'Retirer la photo</button>'
        : '') +

      '<div class="actions"><button class="btn clair" data-fermer>Annuler</button>' +
      '<button class="btn corail" id="an-ok">Signaler</button></div>';

    $$('#sheet-corps [data-fermer]').forEach(b => b.onclick = closeSheet);
    $$('#an-cat [data-c]').forEach(b => b.onclick = () => { garder(); categorie = b.dataset.c; dessiner(); });
    $$('[data-g]').forEach(b => b.onclick = () => { garder(); gravite = b.dataset.g; dessiner(); });
    $('#an-ph').onclick = async () => {
      garder();
      const p = await prendrePhoto();
      if (p) photo = p.img;
      dessiner();
    };
    /* Voir en grand : l'aperçu est rogné, on ne vérifie pas dessus qu'on a bien
       cadré la fuite ou la pièce cassée. */
    const ap = $('#an-apercu');
    if (ap) ap.onclick = () => {
      const plein = document.createElement('div');
      plein.className = 'photo-plein';
      plein.innerHTML = '<img src="' + photo + '" alt="">' +
        '<button type="button" class="pp-fermer" aria-label="Fermer">✕</button>';
      plein.onclick = () => plein.remove();
      document.body.appendChild(plein);
    };
    const sup = $('#an-ph-suppr');
    if (sup) sup.onclick = () => {
      garder();
      photo = null;
      dessiner();
      toast('Photo retirée');
    };
    $('#an-ok').onclick = async () => {
      garder();
      if (!categorie) return toast('Choisissez une catégorie', 'erreur');
      if (!memo.titre) return toast('Décrivez le problème en une phrase', 'erreur');
      /* Toute la liste est une seule ligne en base : vers la 19e photo elle
         dépassait la taille d'envoi, et les signalements suivants n'arrivaient
         plus. Les photos des anomalies résolues, les plus anciennes d'abord,
         sont retirées tant que la liste est trop lourde. */
      const liste = await DB.get('anomalies', []);
      liste.push({ id:uid(), categorie:categorie, gravite:gravite,
        titre:memo.titre, detail:memo.detail, photo:photo, jour:today(),
        par:STATE.user.prenom, employe:STATE.user.id, at:nowISO(), resolue:false });
      const poids = () => { try { return JSON.stringify(liste).length; } catch (e) { return 0; } };
      const plafond = OFFLINE.tailleMaxOctets * 0.85;
      for (const a of liste) {
        if (poids() <= plafond) break;
        if (a && a.resolue && a.photo) { a.photo = ''; a.photoRetiree = true; }
      }
      await DB.set('anomalies', liste);
      await feed(gravite === 'bloquant' ? 'bad' : 'warn',
        STATE.user.prenom + ' signale : ' + memo.titre);
      if (gravite === 'bloquant' && typeof signalerManager === 'function') {
        signalerManager('incident', 'anomalie:' + liste[liste.length - 1].id, 'Anomalie bloquante',
          memo.titre + ' · signalée par ' + STATE.user.prenom, 'controle');
      }
      closeSheet();
      toast(messageEnvoi('anomalies', 'Signalement transmis'));
      rendre('anomalie');
    };
  };

  showSheet('<div class="vide">…</div>');
  dessiner();
}

/* =============================================================================
   J. RESTAURATION DES RÉGLAGES AU DÉMARRAGE
   ========================================================================== */
   /* Les réglages partagés sont relus périodiquement, pas une seule fois au
      démarrage. Sans cela, un manager qui réorganise la semaine ou change une
      enceinte sur son iPad laissait toute l'équipe sur l'ancienne version
      jusqu'à ce que chacun ferme et rouvre l'application — ce que personne ne
      fait en plein service. */
   async function appliquerReglages() {
     /* Appareil pas encore rattaché : la base refuse (401 en console). */
     if (typeof appareilRattache === 'function' && !appareilRattache()) return;
     try {
       const h = await DB.get('horaires', null);
       if (h) {
         Object.assign(HORAIRES, h);
         PHASES[0].de = HORAIRES.debutOuverture; PHASES[0].a = HORAIRES.finOuverture;
         PHASES[1].de = HORAIRES.finOuverture;   PHASES[1].a = HORAIRES.debutFermeture;
         PHASES[2].de = HORAIRES.debutFermeture; PHASES[2].a = HORAIRES.finFermeture;
       }
       const e = await DB.get('enceintes', null);
       if (e && e.length) ENCEINTES = e;
       const hb = await DB.get('hebdo', null);
       if (hb) NETTOYAGE.zones.forEach(z => z.taches.forEach(t => { if (hb[t.id]) t.jours = hb[t.id]; }));
       appliquerAsynchrones(await DB.get('asynchrones', null));
       appliquerRoles(await DB.get('hebdo:roles', null));
       /* Plan hebdomadaire décidé par le manager. On repart de la référence
          d'usine avant d'appliquer : sinon une tâche retirée du plan gardait
          ses anciens jours, puisqu'on ne faisait qu'ajouter par-dessus. */
       const plan = await DB.get('hebdo:plan', null);
       TACHES_HEBDO = TACHES_HEBDO_DEF.map(t => Object.assign({}, t));
       if (plan) TACHES_HEBDO.forEach(t => { if (plan[t.id]) Object.assign(t, plan[t.id]); });
     } catch (err) { /* réglages d'usine */ }
   }
   appliquerReglages();
   /* Toutes les deux minutes : assez pour qu'un changement de planning arrive
      dans la même heure, assez peu pour ne rien coûter en réseau. */
   setInterval(appliquerReglages, 120000);
   /* Et immédiatement quand on revient sur l'application. */
   document.addEventListener('visibilitychange', function () {
     if (document.visibilityState === 'visible') appliquerReglages();
   });
   
   /* =============================================================================
      K. INVENTAIRE GLACE — plusieurs tailles pour un même parfum
      La chambre froide contient couramment de la pistache en 5 L et en 3 L.
      L'ancien modèle imposait une taille unique par parfum : le comptage était
      donc faux dès qu'un parfum existait en deux formats.
      Nouveau modèle : rec.l['p3'] = { t:{ '3':2, '5':7 }, ent:1.5 }
      ========================================================================== */
   function migrerInventaire(rec) {
     /* Conversion silencieuse de l'ancien format vers le nouveau */
     Object.keys(rec.l || {}).forEach(k => {
       const v = rec.l[k];
       if (v && v.t === undefined && (v.taille !== undefined || v.n !== undefined)) {
         const taille = String(num(v.taille) || FOURNISSEUR.tailleParDefaut);
         rec.l[k] = { t: num(v.n) ? { [taille]: num(v.n) } : {}, ent: v.ent };
       }
       if (rec.l[k] && !rec.l[k].t) rec.l[k].t = {};
     });
     return rec;
   }
   
   async function invGlace(per) {
     const cle = 'invglace:' + per.id;
     const rec = migrerInventaire(await DB.get(cle, { l:{}, valide:false }));
     if (!rec.l) rec.l = {};
   
     const ligne = i => rec.l['p' + i] || { t:{}, ent:'' };
     const calc = () => {
       let bacs = 0, litres = 0;
       PARFUMS.forEach((p, i) => {
         const v = ligne(i);
         TAILLES_BAC.forEach(t => { const n = num(v.t[t]); bacs += n; litres += n * t; });
         litres += num(v.ent);
       });
       return { bacs, litres, kg: litres * FOURNISSEUR.poidsMoyenLitre };
     };
     const c = calc();
     const parTaille = t => PARFUMS.reduce((s, p, i) => s + num(ligne(i).t[t]), 0);
   
     $('#page').innerHTML =
       carte(entete('🍦', 'Inventaire glace · ' + libellePeriode(per),
         'Un parfum peut exister en plusieurs formats : saisissez chaque taille séparément.') +
         (rec.valide
           ? '<div class="alerte ok"><span class="ai">•</span><div><b>Validé</b><p>' + esc(rec.par) + ' · ' +
             fmtD(rec.jour) + ' ' + heure(rec.at) + ' · ' + rec.bacs + ' ' + accord(rec.bacs, 'bac') + ', ' + n1(rec.kg) + ' kg</p></div>' +
             '<span class="go"><button class="btn clair sm" id="rouvrir">Rouvrir</button></span></div>'
           : '<div class="grid g3">' +
             kpi('Bacs comptés', '<span id="tb">' + c.bacs + '</span>', '', 'Toutes tailles') +
             kpi('Litres', '<span id="tl">' + n1(c.litres) + '</span>', '', 'Bacs + entamés') +
             kpi('Poids', '<span id="tk">' + n1(c.kg) + '</span><span class="u">kg</span>', '', 'Stock réel') + '</div>' +
             '<div class="dense" style="margin-top:14px"><div class="dense-h"><span class="c1">Répartition</span>' +
             TAILLES_BAC.map(t => '<span class="c w">' + t + ' L</span>').join('') + '</div>' +
             '<div class="dl"><span class="c1">Nombre de bacs</span>' +
             TAILLES_BAC.map(t => '<span class="c w num" data-pt="' + t + '">' + parTaille(t) + '</span>').join('') +
             '</div></div>'), 'solide') +
   
       '<div class="entete"><h3>Parfums</h3><span class="pousse mini">' + PARFUMS.length + '</span></div>' +
       '<div class="stack">' + PARFUMS.map((p, i) => {
         const v = ligne(i);
         const tot = TAILLES_BAC.reduce((s, t) => s + num(v.t[t]), 0);
         const lit = TAILLES_BAC.reduce((s, t) => s + num(v.t[t]) * t, 0) + num(v.ent);
         return carte(
           '<div class="rang"><b style="flex:1">' + esc(p) + '</b>' +
           (tot ? pastille('ok', tot + ' bac' + (tot > 1 ? 's' : '')) : pastille('n', '—')) +
           '<span class="mini num" data-lg="p' + i + '">' + n1(lit) + ' L</span></div>' +
           '<div class="grid g4" style="margin-top:12px;gap:8px">' +
           TAILLES_BAC.map(t =>
             '<div class="champ"><label class="f">' + t + ' L</label>' +
             '<input type="number" min="0" step="1" aria-label="' + esc(p) + ', bacs de ' + t + ' L" data-g="p' + i + '.' + t + '" value="' +
             (v.t[t] === undefined || v.t[t] === '' ? '' : v.t[t]) + '"' + (rec.valide ? ' disabled' : '') + '></div>').join('') +
           '</div>' +
           '<div class="champ" style="margin-top:10px"><label class="f">Entamé, tous formats confondus (L)</label>' +
           '<input type="number" min="0" step="0.5" aria-label="' + esc(p) + ', entamé, tous formats confondus (L)" data-e="p' + i + '" value="' +
           (v.ent === undefined ? '' : v.ent) + '"' + (rec.valide ? ' disabled' : '') + '></div>',
           tot ? 'menthe' : '');
       }).join('') + '</div>' +
   
       (rec.valide ? '' : carte(entete('✅', 'Confirmation du comptage',
         'Recomptez les bacs présents toutes chambres et tous formats confondus.') +
         '<div class="grid g2"><div class="champ"><label class="f">Total recompté</label>' +
         '<input type="number" min="0" id="cf" placeholder="Ex. 120"></div>' +
         '<div class="champ"><label class="f">Total calculé</label>' +
         '<input type="text" id="cc" value="' + c.bacs + '" readonly></div></div>' +
         '<button class="btn menthe bloc xl" id="val" style="margin-top:16px">Valider l’inventaire</button>' +
         '<div id="vm" style="margin-top:14px"></div>', 'ambre'));
   
     const refresh = () => {
       $$('[data-g]').forEach(inp => {
         const [k, t] = inp.dataset.g.split('.');
         if (!rec.l[k]) rec.l[k] = { t:{}, ent:'' };
         if (!rec.l[k].t) rec.l[k].t = {};
         rec.l[k].t[t] = inp.value;
       });
       $$('[data-e]').forEach(inp => {
         const k = inp.dataset.e;
         if (!rec.l[k]) rec.l[k] = { t:{}, ent:'' };
         rec.l[k].ent = inp.value;
       });
       PARFUMS.forEach((p, i) => {
         const v = ligne(i);
         const lit = TAILLES_BAC.reduce((s, t) => s + num(v.t[t]) * t, 0) + num(v.ent);
         const el = $('[data-lg="p' + i + '"]');
         if (el) el.textContent = n1(lit) + ' L';
       });
       const c2 = calc();
       if ($('#tb')) { $('#tb').textContent = c2.bacs; $('#tl').textContent = n1(c2.litres); $('#tk').textContent = n1(c2.kg); }
       TAILLES_BAC.forEach(t => { const e = $('[data-pt="' + t + '"]'); if (e) e.textContent = parTaille(t); });
       if ($('#cc')) $('#cc').value = c2.bacs;
       DB.set(cle, rec);
     };
     $$('[data-g],[data-e]').forEach(i => { i.oninput = refresh; i.onchange = refresh; });
   
     const rv = $('#rouvrir');
     if (rv) rv.onclick = () => confirmer('Rouvrir l’inventaire ?',
       'Les chiffres redeviennent modifiables et la clôture de période sera bloquée.',
       'Rouvrir', async () => { rec.valide = false; await DB.set(cle, rec); rendre('inv'); });
   
     const vb = $('#val');
     if (vb) vb.onclick = async () => {
       const c2 = calc(), saisi = num($('#cf').value);
       if ($('#cf').value === '') {
         $('#vm').innerHTML = '<div class="alerte warn"><span class="ai">●</span><div><b>Confirmation manquante</b>' +
           '<p>Saisissez le nombre total de bacs recomptés.</p></div></div>';
         return;
       }
       if (saisi !== c2.bacs) {
         $('#vm').innerHTML = '<div class="alerte bad"><span class="ai">▲</span><div><b>Les comptages ne correspondent pas</b>' +
           '<p>Vous avez compté ' + saisi + ' bacs, l’application en totalise ' + c2.bacs + '. ' +
           'Détail par format : ' + TAILLES_BAC.map(t => parTaille(t) + ' en ' + t + ' L').join(', ') +
           '. Recomptez ou corrigez avant de valider.</p></div></div>';
         vibrer(UI.vibration.erreur);
         return;
       }
       const par = {}; TAILLES_BAC.forEach(t => par[t] = parTaille(t));
       let ent = 0;
       PARFUMS.forEach((p, i) => ent += num(ligne(i).ent));
       Object.assign(rec, { valide:true, par:STATE.user.prenom, jour:today(), at:nowISO(),
                            bacs:c2.bacs, litres:c2.litres, kg:c2.kg, parTaille:par });
       await DB.set(cle, rec);
       await DB.patch('ecart:' + per.id, { fin:{ bacs:par, entames:ent, kg:c2.kg } });
       await feed('ok', STATE.user.prenom + ' a validé l’inventaire glace (' + c2.bacs + ' bacs, ' + n1(c2.kg) + ' kg)');
       toast('Inventaire validé et reporté dans les écarts');
       rendre('inv');
     };
   }
   
   /* =============================================================================
      L. DIAGNOSTIC DE SYNCHRONISATION
      Ajouté à Réglages : au lieu d'un bandeau qui dit « Table introuvable » sans
      dire laquelle, on affiche la dernière requête refusée et un bouton de test.
      ========================================================================== */
   /* La version d'app.js a été retirée lors du nettoyage du code mort. Or cette
      vue-ci la COMPLÈTE au lieu de la remplacer : elle ajoute le bloc Diagnostic
      sous les réglages existants. Sans garde, l'écran ne s'ouvrait plus du tout
      — « Cannot read properties of undefined (reading 'call') ».
      On dessine donc les réglages nous-mêmes si la version d'origine a disparu. */
   const V_reglages_origine = V.reglages;
   V.reglages = async function () {
     if (typeof V_reglages_origine === 'function') {
       await V_reglages_origine.call(this);
     } else {
       $('#vue-actions').innerHTML = '';
       /* Réglages = un seul endroit : les catalogues en tête, puis les
          tâches, horaires et unités froides (ancien Back-office). */
       await V.parametres();
       const p0 = $('#page');
       if (p0) p0.insertAdjacentHTML('afterbegin',
         /* Même gabarit que « Tâches hebdomadaires » et « Horaires » (entête,
            texte, bouton pleine largeur). Le catalogue reste sur sa propre
            page : déplié ici, il rallongeait trop les Réglages. */
         carte(entete('📦', 'Produits Amorino', 'Toute la gamme : cherchez un produit, activez-le ou désactivez-le pour la boutique.') +
           '<p class="mini">Prix et stock minimum au même endroit. L’inventaire, la réception, la valeur du stock et les écarts les lisent.</p>' +
           '<button class="btn clair bloc" data-go="catalogue" style="margin-top:14px">Ouvrir les produits</button>', 'solide'));
       $$('#page [data-go]').forEach(b => b.onclick = () => rendre(b.dataset.go));
     }
     const page = $('#page');
     if (!page) return;

     /* Diagnostic technique replié : utile au dépannage seulement. */
     const ouvrirDiag = document.createElement('div');
     ouvrirDiag.innerHTML = '<p class="mini" style="text-align:center;margin-top:18px">' +
       esc(APP.site) + ' · version ' + esc(APP.version) + ' · ' +
       '<button type="button" class="lien" id="dg-ouvrir" style="background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit">diagnostic technique</button></p>';
     page.appendChild(ouvrirDiag.firstChild);
     const bloc = document.createElement('div');
     bloc.innerHTML = carte(entete('🩺', 'Diagnostic de la base',
       'Pour vérifier que cet appareil communique bien avec la base. Utile surtout quand quelque chose ne s’enregistre pas.') +
       '<div class="dense"><div class="dl"><span class="c1">Base connectée</span>' +
       '<span class="c ww">' + esc(String(SUPABASE.url).replace('https://', '').split('.')[0] || 'non configuré') + '</span></div>' +
       /* Présence seulement : le début de la clé n'aide pas au diagnostic et
          s'affichait à quiconque regardait l'écran. */
       '<div class="dl"><span class="c1">Clé d’accès</span><span class="c ww">' +
       (SUPABASE.anonKey ? 'présente (masquée)' : 'absente') + '</span></div>' +
       '<div class="dl"><span class="c1">Saisies pas encore envoyées</span><span class="c ww num">' + STATE.fileAttente + '</span></div>' +
       '<div class="dl"><span class="c1">Dernière erreur</span><span class="c ww">' +
       (STATE.erreurBase ? esc(STATE.erreurBase) : 'aucune') + '</span></div>' +
       (STATE.dernierEchec
       ? '<div class="dl"><span class="c1">Requête refusée</span><span class="c ww">' +
       esc(STATE.dernierEchec.methode + ' ' + STATE.dernierEchec.chemin) + '</span></div>' +
       '<div class="dl"><span class="c1">Code HTTP</span><span class="c ww num">' + STATE.dernierEchec.status + '</span></div>' +
         (STATE.dernierEchec.motif
             ? '<div class="dl"><span class="c1">Motif renvoyé</span><span class="c ww">' +
            esc(STATE.dernierEchec.motif.slice(0, 120)) + '</span></div>' : '')
      : '') +
    '</div>' +
    (Object.keys(DB._gros || {}).length
      ? '<div class="alerte warn" style="margin-top:12px"><span class="ai">●</span><div>' +
        '<b>' + Object.keys(DB._gros).length + ' ' + accord(Object.keys(DB._gros).length, 'donnée trop lourde', 'données trop lourdes') + ' pour la base</b>' +
        '<p>' + esc(Object.keys(DB._gros).slice(0, 4).join(', ')) + '. Ces éléments (des ' +
        'journées de photos, en pratique) restent sur cet appareil et ne remonteront pas. ' +
        'Le passage à Supabase Storage réglera ce point.</p></div></div>'
      : '') +
       /* Mode local : aucune base, rien à tester — le test envoyait des
          requêtes vers « /rest/v1/… » sur l'hôte de l'application. */
       (DB.configure
         ? '<button class="btn clair bloc" id="dg-test" style="margin-top:14px">Tester lecture et écriture</button>'
         : '<p class="mini" style="margin-top:14px">Mode local : aucune base configurée, rien à tester.</p>') +
       '<div id="dg-res" style="margin-top:12px"></div>' +
       '<button class="btn fantome bloc" id="dg-purge" style="margin-top:8px">Vider la file d’attente</button>', 'plat');
     const diag = bloc.firstChild;
     /* Reste ouvert d'un rafraîchissement à l'autre (test, file vidée). */
     diag.hidden = !V.reglages._diag;
     page.appendChild(diag);
     $('#dg-ouvrir').onclick = () => { diag.hidden = !diag.hidden; V.reglages._diag = !diag.hidden; };
   
     /* Le test écrit puis efface une ligne dans des tables du registre : on le
        dit avant de le faire, au lieu de le découvrir après. */
     if ($('#dg-test')) $('#dg-test').onclick = () => confirmer('Tester la base ?',
       'Le test lit quatre tables, puis y écrit et efface aussitôt une ligne « diagnostic:test ».',
       'Lancer le test', testerBase);
     const testerBase = async () => {
       $('#dg-res').innerHTML = '<div class="vide">Test en cours…</div>';
       const lignes = [];
       for (const t of ['journal', 'taches_nettoyage', 'checklists', 'reglages']) {
         let lect = '—', ecr = '—';
         try { await DB._appel(t + '?select=id&limit=1'); lect = '200'; }
         catch (e) { lect = e.http || 'réseau'; }
         try {
         await DB._appel(t, { method:'POST',
         headers:{ 'Prefer':'resolution=merge-duplicates,return=minimal' },
         body: JSON.stringify({ id:'diagnostic:test', site:APP.site, data:{ at:nowISO() } }) });
         ecr = '200';
           /* On retire immédiatement la ligne de test : un registre sanitaire ne
           doit pas conserver les traces de nos propres essais techniques. */
        try { await DB._appel(t + '?id=eq.diagnostic%3Atest', { method:'DELETE' }); } catch (x) {}
      } catch (e) { ecr = e.http || 'réseau'; }
         lignes.push([t, lect, ecr]);
       }
       const ok = lignes.every(l => l[1] === '200' && l[2] === '200');
       $('#dg-res').innerHTML =
         '<div class="dense"><div class="dense-h"><span class="c1">Table</span>' +
         '<span class="c w">Lecture</span><span class="c w">Écriture</span></div>' +
         lignes.map(l => '<div class="dl"><span class="c1">' + l[0] + '</span>' +
           '<span class="c w">' + pastille(l[1] === '200' ? 'ok' : 'bad', String(l[1])) + '</span>' +
           '<span class="c w">' + pastille(l[2] === '200' ? 'ok' : 'bad', String(l[2])) + '</span></div>').join('') +
         '</div>' +
         (ok ? '<div class="alerte ok" style="margin-top:12px"><span class="ai">•</span><div>' +
               '<b>Tout passe</b><p>Lecture et écriture fonctionnent sur les quatre tables testées.</p></div></div>'
             : '<div class="alerte bad" style="margin-top:12px"><span class="ai">▲</span><div>' +
               '<b>Blocage identifié</b><p>401 : droits manquants ou RLS active. 404 : table absente ou cache de schéma ' +
               'à recharger dans Supabase.</p></div></div>');
       if (ok) { STATE.erreurBase = null; STATE.dernierEchec = null; majBandeau(); }
     };
   
     $('#dg-purge').onclick = () => confirmer('Vider la file d’attente ?',
       STATE.fileAttente + ' ' + accord(STATE.fileAttente, 'écriture en attente sera abandonnée', 'écritures en attente seront abandonnées') + '. Les données restent sur cet appareil ' +
       'mais ne remonteront jamais dans la base.', 'Vider', async () => {
         await DB.del(OFFLINE.fileAttente);
         STATE.fileAttente = 0; STATE.erreurBase = null; STATE.dernierEchec = null;
         majBandeau(); toast('File vidée'); rendre('reglages');
       });
   };
/* =============================================================================
   CHECK-LISTS DE LA BOUTIQUE (manager)
   Une page par phase, comme le catalogue : chaque ligne officielle se garde ou
   se retire, les lignes facultatives de la formation s'activent, et le manager
   ajoute les siennes. Enregistré à chaque changement, relu juste avant.
   ========================================================================== */
V.cklistes = async function () {
  if (!STATE.user || STATE.user.role !== 'manager') {
    $('#page').innerHTML = vide('', 'Réservé au manager.'); return;
  }
  let ck;
  try { ck = normCkBoutique(await DB.get('catalogue:checklists', null)); }
  catch (e) { $('#page').innerHTML = vide('', 'Check-lists illisibles, réessayez.'); return; }
  _ckBoutique = ck;
  let phase = CHECKLISTS[STATE.ckPhase] ? STATE.ckPhase : 'ouverture';
  const nrm = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const JRS = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
  const precision = t => [
    t.obligatoire ? 'obligatoire' : '',
    t.option ? 'formation officielle, facultative' : '',
    t.jours ? 'le ' + t.jours.map(x => JRS[x]).join(', ') : '',
    t.mois ? 'saison froide' : ''].filter(Boolean).join(' · ');
  const nbActives = p => CHECKLISTS[p].reduce((s, b) => s + b.taches.filter(t => ligneCkActive(t, ck)).length, 0) +
    ck.ajouts.filter(a => a.phase === p).length;

  /* Relu juste avant d'écrire : un autre manager garde ses choix. */
  let enCours = false;
  const ecrire = async modif => {
    if (enCours) { toast('Un instant, enregistrement en cours'); return false; }
    enCours = true;
    try {
      const frais = normCkBoutique(await DB.get('catalogue:checklists', null));
      modif(frais);
      await DB.set('catalogue:checklists', frais);
      ck = _ckBoutique = frais;
      return true;
    } catch (e) {
      toast('Enregistrement impossible, réessayez', 'erreur');
      return false;
    } finally { enCours = false; }
  };

  const dessiner = () => {
    const lignes = CHECKLISTS[phase].reduce((a, b) => a.concat(b.taches), []);
    const perso = ck.ajouts.filter(a => a.phase === phase);
    $('#vue-actions').innerHTML = '';
    $('#page').innerHTML =
      '<div class="tseg">' + PHASES.filter(p => CHECKLISTS[p.id]).map(p => {
        const n = nbActives(p.id);
        return '<button class="' + (p.id === phase ? 'on' : '') + '" data-ckph="' + p.id + '">' +
          '<span class="tsl">' + esc(p.label) + '</span><small>' + n + ' ' + accord(n, 'ligne') + '</small></button>';
      }).join('') + '</div>' +
      '<input type="search" id="ck-rech" placeholder="Chercher une ligne" autocomplete="off" aria-label="Chercher une ligne">' +
      '<p class="cs" style="margin-top:12px">Cochée : la ligne apparaît dans Ma journée. Les étapes obligatoires ne se retirent pas.</p>' +
      carte('<div class="cat-liste">' + lignes.map(t => {
        const on = ligneCkActive(t, ck);
        const pr = precision(t);
        return '<div class="cat-ligne' + (on ? '' : ' off') + '" data-q="' + esc(nrm(t.t)) + '">' +
          '<label class="cat-nom"><input type="checkbox" data-ck="' + esc(t.id) + '"' + (on ? ' checked' : '') +
          (t.obligatoire ? ' disabled' : '') + '><span>' + esc(t.t) +
          (pr ? '<small class="mini">' + esc(pr) + '</small>' : '') + '</span></label></div>';
      }).join('') + '</div>', 'solide') +
      '<div class="entete" style="margin-top:16px"><h3>Lignes de la boutique</h3></div>' +
      carte((perso.length
        ? '<div class="cat-liste">' + perso.map(a =>
            '<div class="cat-ligne" data-q="' + esc(nrm(a.t)) + '"><span class="cat-nom"><span>' + esc(a.t) +
            '<small class="mini">ajoutée' + (a.par ? ' par ' + esc(a.par) : '') + '</small></span></span>' +
            '<button class="btn clair sm" data-cksupp="' + esc(a.id) + '" aria-label="Retirer cette ligne" title="Retirer cette ligne">✕</button></div>').join('') + '</div>'
        : '<p class="mini">Aucune ligne ajoutée pour cette phase.</p>') +
        '<div class="champ" style="margin-top:12px"><label class="f" for="ck-txt">Nouvelle ligne</label>' +
        '<input type="text" id="ck-txt" maxlength="120" placeholder="Ex. : Arroser les plantes de la terrasse"></div>' +
        '<button class="btn menthe bloc" id="ck-ajout" style="margin-top:10px">+ Ajouter à la check-list</button>', 'solide');
    brancher();
  };

  const brancher = () => {
    $$('[data-ckph]').forEach(b => b.onclick = () => { phase = STATE.ckPhase = b.dataset.ckph; dessiner(); });
    $('#ck-rech').oninput = e => {
      const q = nrm(e.target.value.trim());
      $$('#page [data-q]').forEach(r => { r.style.display = !q || r.dataset.q.indexOf(q) >= 0 ? '' : 'none'; });
    };
    $$('[data-ck]').forEach(i => i.onchange = async () => {
      const id = i.dataset.ck;
      const t = CHECKLISTS[phase].reduce((a, b) => a.concat(b.taches), []).filter(x => x.id === id)[0];
      if (!t || t.obligatoire) return;
      const on = i.checked;
      i.disabled = true;
      const ok = await ecrire(m => {
        const ret = new Set(m.retirees), act = new Set(m.actives);
        if (t.option) { if (on) act.add(id); else act.delete(id); }
        else { if (on) ret.delete(id); else ret.add(id); }
        m.retirees = [...ret]; m.actives = [...act];
      });
      if (!ok) i.checked = !on;
      i.disabled = false;
      i.closest('.cat-ligne').classList.toggle('off', !i.checked);
      if (!ok) return;
      toast(on ? 'Ligne ajoutée à Ma journée' : 'Ligne retirée de Ma journée');
      /* Le compteur de l'onglet suit. */
      const n = $('[data-ckph="' + phase + '"] small');
      if (n) { const c = nbActives(phase); n.textContent = c + ' ' + accord(c, 'ligne'); }
    });
    $('#ck-ajout').onclick = async () => {
      const txt = $('#ck-txt').value.trim().replace(/\s+/g, ' ').slice(0, 120);
      if (!txt) return toast('Écrivez la ligne à ajouter', 'erreur');
      const ok = await ecrire(m => {
        m.ajouts.push({ id: 'ck_' + uid(), phase: phase, t: txt, cree: nowISO(), par: STATE.user.prenom });
      });
      if (!ok) return;
      try { await feed('ok', STATE.user.prenom + ' a ajouté à la check-list : ' + txt); } catch (e) {}
      toast('Ligne ajoutée');
      dessiner();
    };
    $$('[data-cksupp]').forEach(b => b.onclick = () => {
      const a = ck.ajouts.filter(x => x.id === b.dataset.cksupp)[0];
      if (!a) return;
      confirmer('Retirer cette ligne ?', a.t + ' : elle disparaît de Ma journée. Les jours déjà cochés restent dans l’historique.',
        'Retirer', async () => {
          if (await ecrire(m => { m.ajouts = m.ajouts.filter(x => x.id !== a.id); })) {
            toast('Ligne retirée');
            dessiner();
          }
        });
    });
  };

  dessiner();
};

/* =============================================================================
   MINUTEURS DE DÉCONGÉLATION (fiche f15)
   Affichés dans Ma journée seulement si le manager les a activés
   (« catalogue:decong » = { actif }). Les minuteurs en cours sont partagés
   entre les iPads sous « async:decong » = { items:[{ id, p, nom, debut, fin, par }] }
   et relus juste avant chaque écriture. Prévenu par un message quand c'est
   prêt, tant que l'application est ouverte ; sinon « Prêt » à la réouverture.
   ========================================================================== */
let _decongMinuteurs = [];
async function carteDecongelation() {
  _decongMinuteurs.forEach(clearTimeout);
  _decongMinuteurs = [];
  const page = $('#page');
  if (!page || typeof DECONGELATION === 'undefined') return;
  const reglage = await DB.get('catalogue:decong', null).catch(() => null);
  if (!reglage || !reglage.actif || STATE.view !== 'accueil') return;
  const lire = async () => {
    const m = await DB.get('async:decong', null).catch(() => null);
    const l = m && Array.isArray(m.items) ? m.items : [];
    /* Un minuteur prêt depuis plus de 24 h ne sert plus à rien. */
    return l.filter(x => x && x.id && x.fin && Date.now() - new Date(x.fin).getTime() < 864e5);
  };
  const items = await lire();
  /* L'écran a pu changer pendant la lecture ; deux rendus ne font qu'une carte. */
  if (STATE.view !== 'accueil' || !$('#page')) return;
  $$('#page .dc-carte').forEach(x => x.remove());
  const reste = x => new Date(x.fin).getTime() - Date.now();
  const enClair = ms => { const mn = Math.ceil(ms / 6e4); return mn >= 60 ? Math.floor(mn / 60) + ' h ' + String(mn % 60).padStart(2, '0') : mn + ' min'; };
  const html = '<div class="dc-carte"><div class="entete" style="margin-top:18px"><h3>Décongélation à 0/+4 °C</h3></div>' +
    carte('<div class="duo compact" style="flex-wrap:wrap;gap:8px">' + DECONGELATION.map(d =>
      '<button class="btn clair sm" data-dcl="' + esc(d.id) + '">' + esc(d.nom) + ' · ' + d.h + ' h</button>').join('') + '</div>' +
      (items.length ? '<div class="stack" style="margin-top:12px">' + items.map(x => {
        const r = reste(x);
        return '<div class="tache' + (r <= 0 ? ' on' : '') + '"><span class="tx"><span class="tn">' + esc(x.nom) + '</span>' +
          '<span class="tm">' + (r <= 0 ? 'Prêt depuis ' + heure(x.fin) : 'Prêt à ' + heure(x.fin) + ' (dans ' + enClair(r) + ')') +
          (x.par ? ' · lancé par ' + esc(x.par) : '') + '</span></span>' +
          '<button class="btn clair sm" data-dcx="' + esc(x.id) + '" aria-label="Retirer ce minuteur" title="Retirer">✕</button></div>';
      }).join('') + '</div>' : '<p class="mini" style="margin-top:10px">Aucun minuteur en cours.</p>'), 'solide') + '</div>';
  $('#page').insertAdjacentHTML('beforeend', html);

  /* Prévenir quand c'est prêt, si la journée est encore à l'écran. */
  items.forEach(x => {
    const r = reste(x);
    if (r > 0 && r < 2147483647) _decongMinuteurs.push(setTimeout(() => {
      toast(x.nom + ' : décongélation terminée', 'erreur');
      if (typeof vibrer === 'function') vibrer(UI.vibration.erreur);
      /* Pas de redessin sous une feuille ouverte (photo, minuteur). */
      const sh = $('#sheet');
      if (STATE.view === 'accueil' && (!sh || sh.hidden)) rendre('accueil');
    }, r));
  });

  let enCours = false;
  const ecrire = async modif => {
    if (enCours) return false;
    enCours = true;
    try {
      const l = await lire();
      await DB.set('async:decong', { items: modif(l) });
      rendre('accueil');
      return true;
    } catch (e) { toast('Enregistrement impossible, réessayez', 'erreur'); return false; }
    finally { enCours = false; }
  };
  $$('[data-dcl]').forEach(b => b.onclick = () => {
    const d = DECONGELATION.filter(x => x.id === b.dataset.dcl)[0];
    if (!d) return;
    const debut = new Date();
    ecrire(l => l.concat([{ id: uid(), p: d.id, nom: d.nom, debut: debut.toISOString(),
      fin: new Date(debut.getTime() + d.h * 3600e3).toISOString(), par: STATE.user ? STATE.user.prenom : '' }]))
      .then(ok => { if (ok) toast(d.nom + ' : prêt dans ' + d.h + ' h'); });
  });
  $$('[data-dcx]').forEach(b => b.onclick = () => ecrire(l => l.filter(x => x.id !== b.dataset.dcx)));
}
