'use strict';

// Depuis la racine : node --test scripts/stock.test.cjs (Node 20+).
// On charge le vrai stock.js, sans démarrer le navigateur ni la synchronisation.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '..', 'stock.js'), 'utf8');
const cle = 'glace|Vanille|3';
const avant = '2026-03-01T07:00:00Z';
const borne = '2026-03-01T09:00:00Z';
const apres = '2026-03-01T11:00:00Z';
const inventaire = () => ({ jour: '2026-03-01', at: borne, lignes: { [cle]: 10 } });
const mouvement = (t, q, a = apres, c = cle) => ({ t, q, a, c });

function boutique(docs = {}) {
  // Un contexte par essai, y compris pour le cache de trois secondes.
  const contexte = {
    V: {},
    num: Number, // Les quantités et prix des fixtures sont déjà numériques.
    today: () => '2026-03-02',
    FOURNISSEUR: { poidsMoyenLitre: 0.5 },
    FAMILLES_PRODUIT: [{ id: 'glace' }, { id: 'creme', stock: 'sec', refSec: 'pot' }],
    INVENTAIRE_SEC: [],
    // Pages enregistrées au chargement de stock.js (Écart du sec, manager).
    PAGES: {},
    MENU_PLUS: { manager: [] },
    DB: {
      prelire() {},
      async get(k, defaut) { return Object.hasOwn(docs, k) ? docs[k] : defaut; }
    }
  };
  vm.runInNewContext(source, contexte, { filename: 'stock.js', timeout: 2000 });
  return contexte;
}

test('10 bacs comptés, 10 reçus, 2 ouverts donnent 18 bacs', async () => {
  const b = boutique({
    'stock:inventaire': inventaire(),
    'stock:mv:2026-03': [mouvement('reception', 10), mouvement('ouverture', 2)]
  });
  const { articles } = await b.stockReel();
  assert.equal(articles[cle], 18);
  assert.equal(b.totauxStock(articles).litres, 54);
});

test('un inventaire absorbe les mouvements antérieurs et simultanés', async () => {
  const b = boutique({
    'stock:inventaire': inventaire(),
    'stock:mouvements': [mouvement('reception', 8, avant), mouvement('perte', 1, borne),
      mouvement('perte', 2)]
  });
  assert.equal((await b.stockReel()).articles[cle], 8);
});

test('ancien journal et format court mensuel se cumulent sans inventaire', async () => {
  const b = boutique({
    'stock:mouvements': [{ type: 'reception', cle, qte: 6, at: '2026-02-28T11:00:00Z' }],
    'stock:mois': ['stock:mv:2026-03'],
    'stock:mv:2026-03': [mouvement('ouverture', 2)]
  });
  assert.equal((await b.stockReel()).articles[cle], 4);
});

test('les articles du sec suivent la date de leur propre comptage', async () => {
  const b = boutique({
    'stock:inventaire': inventaire(),
    'stock:sec': { at: avant, jour: '2026-03-01', lignes: { 'sec|pot|': 4 } },
    'stock:mouvements': [mouvement('ouverture', 1, borne, 'creme||'), mouvement('ouverture', 1, borne)]
  });
  const { articles } = await b.stockReel();
  assert.equal(articles['creme||'], 3);
  assert.equal(articles[cle], 10);
});

test('un mouvement inconnu ne retranche rien et un manque reste visible', async () => {
  const b = boutique({ 'stock:mouvements': [mouvement('inconnu', 9), mouvement('perte', 1)] });
  assert.equal((await b.stockReel()).articles[cle], -1);
});

test('une nouvelle lecture après invalidation intègre le dernier mouvement', async () => {
  const journal = [];
  const b = boutique({ 'stock:inventaire': inventaire(), 'stock:mouvements': journal });
  assert.equal((await b.stockReel()).articles[cle], 10);
  journal.push(mouvement('ouverture', 1));
  b.invaliderStock();
  assert.equal((await b.stockReel()).articles[cle], 9);
});

test('bacs de différentes tailles et unités du sec restent distincts', () => {
  const b = boutique();
  const t = b.totauxStock({ [cle]: 3, 'glace|Vanille|5': 2, 'creme||': 7 });
  assert.deepEqual({ ...t }, { bacs: 5, unites: 7, litres: 19, kg: 9.5 });
});

test('le seuil inclut l’égalité, cumule les tailles et ignore le seuil désactivé', () => {
  const b = boutique();
  const seuils = { 'glace|Vanille': 3, 'glace|Fraise': 0 };
  const articles = { [cle]: 1, 'glace|Vanille|5': 2 };
  const alertes = b.articlesSousSeuil(seuils, articles, {});
  assert.equal(alertes.length, 1);
  assert.equal(alertes[0].q, 3);
  articles[cle]++;
  assert.equal(b.articlesSousSeuil(seuils, articles, {}).length, 0);
});

test('les prix figés distinguent valeur connue, prix manquant et quantité nulle', () => {
  const b = boutique();
  const lignes = { [cle]: 3, 'creme||': 2, 'glace|Fraise|3': 0 };
  const prix = { [cle]: 12.5, 'creme||': 0 };
  assert.deepEqual({ ...b.valeurStock(lignes, prix) }, { total: 37.5, sansPrix: 1 });
});
