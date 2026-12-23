'use strict';

// Depuis la racine : node --test scripts/inventaire-partiel.test.cjs (Node 20+).
// Inventaire partiel du sec : ce qui n'est pas saisi garde son stock.
// Données fictives, vrai stock.js, sans navigateur ni synchronisation.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'stock.js'), 'utf8');
const T0 = '2026-03-01T09:00:00Z';   // dernier inventaire confirmé
const T1 = '2026-03-02T09:00:00Z';   // comptage en attente
const AVANT_T1 = '2026-03-01T15:00:00Z';
const APRES_T1 = '2026-03-02T11:00:00Z';
const g = v => 'sec|gobelet|' + v;
const co = v => 'sec|coulis|' + v;
const simple = o => JSON.parse(JSON.stringify(o));

function boutique(docs = {}) {
  const b = {
    V: {}, docs, num: x => Number(x) || 0, n1: String,
    today: () => '2026-03-02', nowISO: () => '2026-03-02T12:00:00Z',
    accord: (n, s, p) => n > 1 ? (p || s + 's') : s, fmtD: String,
    STATE: { user: { id: 'm1', prenom: 'Test', role: 'manager' }, view: 'inventaire' },
    toast() {}, async feed() {}, async rendre() {},
    FOURNISSEUR: { poidsMoyenLitre: 0.5 },
    FAMILLES_PRODUIT: [
      { id: 'glace', libelle: 'Glaces' },
      { id: 'macaron', libelle: 'Macarons', saveurs: ['Citron', 'Mangue'] },
      { id: 'coulis', libelle: 'Coulis', lieu: 'sec', saveurs: ['Pistache', 'Caramel'] }
    ],
    INVENTAIRE_SEC: [
      { id: 'gobelet', nom: 'Gobelets', unite: 'pack', variantes: ['Expresso', 'Petit', 'Moyen', 'Grand'] },
      { id: 'coulis', nom: 'Coulis', unite: 'flacon', variantes: ['Pistache', 'Caramel'] },
      { id: 'paille', nom: 'Pailles', unite: 'carton' }
    ],
    PAGES: {}, MENU_PLUS: { manager: [] },
    DB: {
      prelire() {},
      async get(k, d) { return Object.hasOwn(docs, k) ? simple(docs[k]) : d; },
      async set(k, v) { docs[k] = simple(v); },
      async del(k) { delete docs[k]; }
    }
  };
  vm.runInNewContext(source, b, { filename: 'stock.js', timeout: 2000 });
  return b;
}

const stockSec = lignes => ({ jour: '2026-03-01', at: T0, lignes });
const attente = (lignes, avant, plus) =>
  Object.assign({ jour: '2026-03-02', at: T1, par: 'Test', lignes, avant }, plus);
const TROIS = { [g('Expresso')]: 4, [g('Petit')]: 10, [g('Moyen')]: 6 };

async function confirmer(docs) {
  const b = boutique(docs);
  await b.chargerCatalogueSec();
  await b.confirmerInventaire(docs['stock:attente-sec'], 'sec');
  assert.equal(docs['stock:attente-sec'], undefined, 'le comptage n’attend plus');
  return docs['stock:sec'];
}

test('sec : seul Expresso saisi, les autres tailles ne bougent pas (écarts et résumé)', async () => {
  const b = boutique();
  await b.chargerCatalogueSec();
  const a = attente({ [g('Expresso')]: 2 }, TROIS);
  assert.deepEqual(simple(b.lignesAttente(a, 'sec')),
    [{ c: g('Expresso'), compte: 2, attendu: 4, d: -2 }]);
  assert.equal(await b.resumeAttente(a, 'sec'), '1 référence a changé.');
});

test('sec : seul Expresso saisi, les autres tailles restent après validation', async () => {
  const inv = await confirmer({ 'stock:sec': stockSec(TROIS), 'stock:attente-sec': attente({ [g('Expresso')]: 2 }, TROIS) });
  assert.deepEqual(inv.lignes, { [g('Expresso')]: 2, [g('Petit')]: 10, [g('Moyen')]: 6 });
  assert.deepEqual(inv.comptees, [g('Expresso')]);
});

test('sec : un zéro saisi reste un vrai zéro', async () => {
  const lignes = { [g('Expresso')]: 2, [g('Petit')]: 0 };
  const b = boutique();
  await b.chargerCatalogueSec();
  assert.equal(b.lignesAttente(attente(lignes, TROIS), 'sec').find(x => x.c === g('Petit')).d, -10);
  const inv = await confirmer({ 'stock:sec': stockSec(TROIS), 'stock:attente-sec': attente(lignes, TROIS) });
  assert.equal(inv.lignes[g('Petit')], 0);
  assert.equal(inv.lignes[g('Moyen')], 6);
});

test('sec : inventaire complet, toutes les lignes prennent le compté', async () => {
  const complet = { [g('Expresso')]: 1, [g('Petit')]: 2, [g('Moyen')]: 0, [g('Grand')]: 3, 'sec|paille|': 5 };
  const inv = await confirmer({ 'stock:sec': stockSec(Object.assign({ 'sec|paille|': 9 }, TROIS)),
    'stock:attente-sec': attente(complet, Object.assign({ 'sec|paille|': 9 }, TROIS)) });
  assert.deepEqual(inv.lignes, complet);
});

test('sec : premier inventaire, sans stock précédent', async () => {
  const inv = await confirmer({ 'stock:attente-sec': attente({ [g('Petit')]: 3 }, undefined) });
  assert.deepEqual(inv.lignes, { [g('Petit')]: 3 });
});

test('sec : déclinaison retirée et référence non comptée gardent leur stock', async () => {
  const st = Object.assign({ 'sec|paille|': 7 }, TROIS);
  const inv = await confirmer({ 'catalogue:sec': { retirees: [g('Moyen')] },
    'stock:sec': stockSec(st), 'stock:attente-sec': attente({ [g('Expresso')]: 1 }, st) });
  assert.deepEqual(inv.lignes, { [g('Expresso')]: 1, [g('Petit')]: 10, [g('Moyen')]: 6, 'sec|paille|': 7 });
});

test('sec : livraisons avant et après le comptage', async () => {
  const docs = { 'stock:sec': stockSec(TROIS), 'stock:attente-sec': attente({ [g('Expresso')]: 2 }, TROIS),
    'stock:sec-mv': [
      { id: 'a|0', at: AVANT_T1, cle: g('Petit'), q: 5 },    // confirmée après le comptage
      { id: 'b|0', at: APRES_T1, cle: g('Petit'), q: 3 },
      { id: 'b|1', at: APRES_T1, cle: g('Expresso'), q: 1 }
    ] };
  const inv = await confirmer(docs);
  assert.equal(inv.lignes[g('Petit')], 15);
  const { lignes } = await boutique(docs).stockSecAttendu(inv);
  assert.equal(lignes[g('Petit')], 18);
  assert.equal(lignes[g('Expresso')], 3);
  assert.equal(lignes[g('Moyen')], 6);
});

test('sec : un coulis non saisi garde son stock vivant, ouvertures comprises', async () => {
  const st = { [co('Pistache')]: 5, [co('Caramel')]: 4 };
  const docs = { 'stock:sec': stockSec(st), 'stock:attente-sec': attente({ [co('Pistache')]: 5 }, st),
    'stock:mouvements': [
      { t: 'ouverture', q: 1, a: AVANT_T1, c: 'coulis|Caramel|' },
      { t: 'ouverture', q: 1, a: APRES_T1, c: 'coulis|Caramel|' }
    ] };
  const inv = await confirmer(docs);
  assert.equal(inv.lignes[co('Caramel')], 3);
  const b = boutique(docs);
  assert.equal((await b.stockReel()).articles['coulis|Caramel|'], 2);
});

test('sec : référence passée à des déclinaisons, l’ancienne ligne part au comptage complet', async () => {
  const cat = { modifs: { paille: { nom: 'Pailles', unite: 'carton', variantes: ['Droite', 'Coudée'] } } };
  const st = { 'sec|paille|': 10 };
  const passer = l => confirmer({ 'catalogue:sec': cat, 'stock:sec': stockSec(st), 'stock:attente-sec': attente(l, st) });
  const tout = { 'sec|paille|Droite': 4, 'sec|paille|Coudée': 6 };
  assert.deepEqual((await passer(tout)).lignes, tout);
  assert.deepEqual((await passer({ 'sec|paille|Droite': 4 })).lignes, { 'sec|paille|': 10, 'sec|paille|Droite': 4 });
});

test('sec : un ancien doublon sans accent est remplacé par la ligne comptée, gardé sinon', async () => {
  const st = { 'sec|coulis|pistache': 5, [co('Caramel')]: 4 };
  const passer = l => confirmer({ 'stock:sec': stockSec(st), 'stock:attente-sec': attente(l, st) });
  assert.deepEqual((await passer({ [co('Pistache')]: 3 })).lignes, { [co('Pistache')]: 3, [co('Caramel')]: 4 });
  assert.deepEqual((await passer({ [co('Caramel')]: 1 })).lignes, { 'sec|coulis|pistache': 5, [co('Caramel')]: 1 });
});

test('sec : un coulis livré mais jamais compté n’est pas perdu', async () => {
  const st = { [co('Caramel')]: 4 };
  const docs = { 'stock:sec': stockSec(st), 'stock:attente-sec': attente({ [co('Caramel')]: 4 }, st),
    'stock:mouvements': [
      { t: 'reception', q: 3, a: AVANT_T1, c: 'coulis|Pistache|' },
      { t: 'ouverture', q: 1, a: APRES_T1, c: 'coulis|Pistache|' }
    ] };
  assert.deepEqual((await confirmer(docs)).lignes, { [co('Caramel')]: 4, [co('Pistache')]: 3 });
  assert.equal((await boutique(docs).stockReel()).articles['coulis|Pistache|'], 2);
});

test('sec : une saveur retirée, livrée mais jamais comptée, garde son stock', async () => {
  const st = { [co('Caramel')]: 4 };
  const inv = await confirmer({ 'catalogue:sec': { retirees: [co('Pistache')] },
    'stock:sec': stockSec(st), 'stock:attente-sec': attente({ [co('Caramel')]: 4 }, st),
    'stock:mouvements': [{ t: 'reception', q: 3, a: AVANT_T1, c: 'coulis|Pistache|' }] });
  assert.deepEqual(inv.lignes, { [co('Caramel')]: 4, [co('Pistache')]: 3 });
});

test('sec : deux écritures d’une même saveur ne doublent pas le stock', async () => {
  const st = { [co('Pistache')]: 5, 'sec|coulis|pistache': 3, [co('Caramel')]: 4 };
  const inv = await confirmer({ 'stock:sec': stockSec(st), 'stock:attente-sec': attente({ [co('Caramel')]: 1 }, st) });
  assert.deepEqual(inv.lignes, { [co('Pistache')]: 5, [co('Caramel')]: 1 });
});

test('sec : comptage en attente d’avant la correction, recomptage du manager gardé', async () => {
  /* Même format qu'avant : une taille recomptée à 0 par le manager reste à 0. */
  const inv = await confirmer({ 'stock:sec': stockSec(TROIS), 'stock:attente-sec':
    attente({ [g('Expresso')]: 2, [g('Moyen')]: 0 }, TROIS, { corrections: { [g('Moyen')]: { q: 0, par: 'Test', at: APRES_T1 } } }) });
  assert.deepEqual(inv.lignes, { [g('Expresso')]: 2, [g('Petit')]: 10, [g('Moyen')]: 0 });
});

test('chambre froide : inchangée, un vide vaut 0 dans une famille comptée seulement', async () => {
  const gl = t => 'glace|Vanille|' + t;
  const b = boutique({ 'catalogue:froid': { retires: ['glace|Amarena'] } });
  await b.chargerCatalogueSec();
  const theo = { [gl(3)]: 2, [gl(5)]: 4, 'glace|Amarena|3': 1, 'macaron|Citron|': 8 };
  const a = attente({ [gl(3)]: 1 }, theo);
  assert.deepEqual(simple(b.lignesAReprendre(a, 'froid', theo)),
    { [gl(3)]: 1, 'glace|Amarena|3': 1, 'macaron|Citron|': 8 });
  assert.deepEqual(simple(b.lignesAttente(a, 'froid')).map(x => [x.c, x.d]), [[gl(5), -4], [gl(3), -1]]);
});
