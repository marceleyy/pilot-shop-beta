/* =============================================================================
   PILOT-SHOP — config.js
   Toute la donnée de paramétrage. Aucun appel réseau, aucune logique d'UI.
   Un autre point de vente ne modifie que ce fichier.
   ============================================================================= */

'use strict';

/* -----------------------------------------------------------------------------
   1. APPLICATION
   -------------------------------------------------------------------------- */
const APP = {
  nom:        'Pilot-Shop',
  site:       'Paccard',
  version:    '3.2.2-beta',
  build:      '2026-10-08',
  locale:     'fr-FR',
  fuseau:     'Europe/Paris',
  devise:     'EUR',
  beta:       true          // « Signaler un souci » dans le menu Tout le reste
};

/* -----------------------------------------------------------------------------
   2. BACKEND — Supabase
   Les clés sont injectées au build par Vercel (variables d'environnement).
   La clé anon est publique par nature : toute la sécurité repose sur les
   policies RLS côté Supabase, jamais sur ce fichier.
   -------------------------------------------------------------------------- */
const SUPABASE = {
  url:     (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_URL)      || '',
  anonKey: (typeof window !== 'undefined' && window.__ENV__ && window.__ENV__.SUPABASE_ANON_KEY) || '',
  schema:  'public',
  tables: {
    sites:        'sites',
    employes:     'employes',
    sessions:     'sessions',        // pointeuse : début / fin de service
    temperatures: 'releves_temperature',
    nettoyage:    'taches_nettoyage',
    reassort:     'reassort',
    ruptures:     'ruptures',
    pertes:       'pertes',
    lots:         'lots',
    inventaires:  'inventaires',
    caisse:       'caisse',
    ventes:       'ventes',
    periodes:     'periodes',
    releve:       'carnet_releve',   // messages de passation
    feed:         'journal',
    /* Alias : du code référençait SUPABASE.tables.journal et .reglages, qui
       n'existaient pas. Résultat, des appels vers « /rest/v1/undefined » qui
       rallumaient le bandeau « Table introuvable » en boucle. Plutôt que de
       traquer chaque usage, on nomme les deux entrées manquantes. */
    journal:      'journal',
    reglages:     'reglages',
    feedback:     'feedback'
  },
  realtime: ['journal', 'ruptures', 'carnet_releve'],
  /* Colonnes de scoping multi-boutique — présentes sur chaque table */
  scope: { site: 'site_id', horodatage: 'created_at', auteur: 'employe_id' }
};

/* -----------------------------------------------------------------------------
   3. MODE HORS-LIGNE
   Le réseau tombe systématiquement dans la chambre froide et la réserve.
   Toute écriture part d'abord dans la file locale, puis se synchronise.
   -------------------------------------------------------------------------- */
const OFFLINE = {
  actif: true,
  storeLocal: 'pilotshop.v3',         // préfixe IndexedDB / fallback localStorage
  fileAttente: 'pilotshop.queue',
  tentatives: 5,                      // essais avant abandon d'une écriture
  backoffMs: [1000, 4000, 15000, 60000, 300000],
  intervalleSyncMs: 20000,
  purgeLocaleJours: 120,              // conservation du cache local
  /* Au-delà, l'écriture reste locale : c'est le cas des journées de photos en
     base64, dont l'envoi échouait en boucle et rallumait le bandeau d'erreur. */
  tailleMaxOctets: 900000,
  /* Les lectures servies depuis le cache si le réseau ne répond pas à temps.
     3,5 s était trop court : sur le Wi-Fi d'une boutique de montagne, une
     écriture dépassait régulièrement ce délai, partait en file d'attente, et
     l'application se déclarait hors ligne alors qu'elle ne l'était pas. */
  timeoutReseauMs: 8000,
  /* Écritures autorisées hors-ligne (les autres sont bloquées avec message) */
  ecrituresOffline: ['temperatures','nettoyage','reassort','ruptures','pertes','lots','caisse','releve','feed'],
  /* Résolution de conflit : la saisie terrain gagne, l'historique est conservé */
  strategieConflit: 'dernier-ecrivain-gagne-avec-trace'
};

const PWA = {
  nomCourt:      'Pilot-Shop',
  nomComplet:    'Pilot-Shop · Chamonix',
  description:   'Registres et pilotage du point de vente',
  display:       'standalone',
  orientation:   'any',              // l'iPad tourne pendant le rush
  themeColor:    '#F2E9DB',
  backgroundColor: '#F2E9DB',
  startUrl:      '/',
  scope:         '/',
  serviceWorker: '/sw.js',
  precache:      ['/', '/index.html', '/style.css', '/config.js', '/app.js'],
  /* Réveil visuel quand l'app repart après une coupure */
  bannerOffline: 'Hors ligne, vos saisies sont gardées et partiront toutes seules'
};

/* -----------------------------------------------------------------------------
   4. ÉQUIPE ET ACCÈS
   Les PIN ci-dessous ne sont qu'un fallback de démonstration hors-ligne.
   En production, l'authentification est faite par Supabase : ce tableau ne
   contient alors que id / prénom / rôle, et le champ pin reste vide.
   -------------------------------------------------------------------------- */
const ROLES = {
  equipe:  { label: 'Équipier', pages: ['accueil','temp','clean','reas','pertes','lots','inv','caisse','fiches','releve'] },
  manager: { label: 'Manager',  pages: ['controle','temp','clean','reas','pertes','lots','inv','caisse','fiches','releve','ecarts','periodes','histo','reglages'] }
};

/* L'équipe est chargée depuis la table « equipe » au démarrage, pour un appareil
   rattaché. Le tableau part vide : les codes PIN ne sont plus écrits dans le
   code source, où n'importe quel visiteur pouvait les lire. Sans rattachement,
   l'écran des prénoms reste vide et la base ne répond rien. */
let EQUIPE = [];
const POINTEUSE = {
  actif: true,
  etats: ['hors-service', 'en-service', 'pause'],
  /* Rappel si quelqu'un oublie de pointer la sortie */
  alerteOubliHeures: 12,
  /* Une session ouverte trop longtemps est clôturée d'office à cette heure */
  fermetureAutomatique: '23:59',
  arrondiMinutes: 5
};

/* -----------------------------------------------------------------------------
   5. DLC — durée de vie après ouverture
   Exprimée en HEURES pour gérer la chantilly au plus juste.
   -------------------------------------------------------------------------- */
/* Source : Fiche de traçabilité Amorino 2025, onglet CONSERVATION.
   Deux régimes selon la zone de stockage : négatif −13 °C ou positif 0/+4 °C. */
const DLC_RULES = {
  chantilly:            { h: 48,        label: 'Crème chantilly maison',     zone: 'positif' },
  gaufre:               { h: 10 * 24,   label: 'Gaufres −13 °C',             zone: 'negatif' },
  gelato:               { h: 10 * 24,   label: 'Gelati / sorbets −13 °C',    zone: 'negatif' },
  macaron_gelato:       { h: 10 * 24,   label: 'Macarons al gelato −13 °C',  zone: 'negatif' },
  gianduiotto:          { h: 10 * 24,   label: 'Gianduiotto al gelato',      zone: 'negatif' },
  macaron_traditionnel: { h: 90 * 24,   label: 'Macarons traditionnels −13 °C', zone: 'negatif' },
  macaron_trad_positif: { h: 3 * 24,    label: 'Macarons traditionnels 0/+4 °C', zone: 'positif' },
  crepe_negatif:        { h: 4 * 24,    label: 'Crêpes −13 °C',              zone: 'negatif' },
  lait:                 { h: 2 * 24,    label: 'Lait',                       zone: 'positif' },
  vegetal:              { h: 5 * 24,    label: 'Alternative végétale',       zone: 'positif' },
  /* Compléments repris des registres papier, recalés le 11/12/2026 sur le
     tableau officiel des durées de conservation (formation interne). */
  brioche:              { h: 4 * 24,   label: 'Brioche',                    zone: 'ambiant' },
  /* Une crêpe n'est jamais gardée à température ambiante : 4 j à −13 °C
     (crepe_negatif) ou 48 h à 0/+4 °C. */
  crepe:                { h: 48,       label: 'Crêpes 0/+4 °C',             zone: 'positif' },
  coulis:               { h: 5 * 24,   label: 'Coulis (squeezer jour/nuit)', zone: 'positif' },
  coulis_ambiant:       { h: 3 * 24,   label: 'Coulis (squeezer ambiant)',  zone: 'ambiant' },
  coulis_seau:          { h: 60 * 24,  label: 'Coulis (seau ambiant)',      zone: 'ambiant' },
  /* Cakes : 6 j à 0/+4 °C, 5 j jour ambiant / nuit au froid, 4 j toujours
     à l'ambiant (8 j auparavant : au-delà de tous les maxima officiels).
     La check-list officielle de fermeture remet cakes et coulis au frigo
     positif chaque soir : c'est le régime jour/nuit, 5 j. */
  cake:                 { h: 5 * 24,   label: 'Cakes (jour ambiant, nuit au froid)', zone: 'ambiant' },
  cake_ambiant:         { h: 4 * 24,   label: 'Cakes (toujours à l’ambiant)', zone: 'ambiant' },
  cake_positif:         { h: 6 * 24,   label: 'Cakes 0/+4 °C',              zone: 'positif' },
  cookie:               { h: 7 * 24,   label: 'Cookies',                    zone: 'ambiant' },
  tarte:                { h: 5 * 24,   label: 'Tartes (jour/nuit)',         zone: 'positif' },
  tarte_ambiant:        { h: 48,       label: 'Tartes (ambiant)',           zone: 'ambiant' },
  topping:              { h: 60 * 24,  label: 'Toppings',                   zone: 'ambiant' },
  amarena:              { h: 30 * 24,  label: 'Topping Amarena 0/+4 °C',    zone: 'positif' },
  /* Billes de chocolat : 2 mois à l'ambiant en boîte hermétique (formation
     officielle). Règle à part : « a_topping » sans saveur serait écrasée par
     les ouvertures de toppings. */
  creaspearl:           { h: 60 * 24,  label: 'Creaspearls (billes de chocolat)', zone: 'ambiant' },
  panettone:            { h: 4 * 24,   label: 'Panettone en tranches',      zone: 'ambiant' },
  /* Créations glacées : même durée que les gelati, une règle chacune pour
     que leurs ouvertures ne s'écrasent pas (clé a_<règle>). */
  angelo:               { h: 10 * 24,  label: 'Angelo −13 °C',              zone: 'negatif' },
  dado:                 { h: 10 * 24,  label: 'Dado al gelato −13 °C',      zone: 'negatif' },
  tiramisu:             { h: 5 * 24,   label: 'Tiramisu individuel 0/+4 °C (décongélation comprise)', zone: 'positif' },
  choco_cup:            { h: 48,       label: 'Choco-cups 0/+4 °C',         zone: 'positif' },
  chocolat_fontaine:    { h: 24,       label: 'Chocolat de la fontaine (70 °C)', zone: 'ambiant' },
  matcha_poudre:        { h: 60 * 24,  label: 'Matcha en poudre ouvert',    zone: 'ambiant' },
  matcha_concentre:     { h: 48,       label: 'Concentré de matcha 0/+4 °C', zone: 'positif' },
  eau_minerale:         { h: 4 * 24,   label: 'Eau minérale ouverte',       zone: 'positif' },
  eau_carafe:           { h: 48,       label: 'Eau en carafe',              zone: 'positif' },
  defaut:               { h: 5 * 24,   label: 'Autre produit ouvert',       zone: 'ambiant' }
};

/* Seuils du frigo virtuel, en pourcentage de vie restante */
const DLC_SEUILS = {
  vert:   { min: 0.34, label: 'Conforme',      couleur: 'vert'   },
  orange: { min: 0.00, label: 'À vendre vite', couleur: 'orange' },
  rouge:  { min: -1,   label: 'Périmé',        couleur: 'rouge'  },
  /* La règle des 1/3 convient à un gelato de dix jours — 3,4 jours de préavis.
     Sur la chantilly, qui vit 48 h, elle ne prévient que 16 h à l'avance ; et
     comme la boutique ferme à 23 h pour rouvrir à 9 h 30, le préavis réel peut
     tomber à cinq heures. D'où un plancher, borné à la moitié de la durée de
     vie pour ne pas rendre orange un produit dès sa fabrication. */
  preavisMiniHeures: 24
};

/* Association produit → règle DLC. Le premier motif qui matche gagne. */
const DLC_MATCH = [
  { re: /chantilly|antilly/i,               regle: 'chantilly' },
  { re: /gaufre/i,                          regle: 'gaufre' },
  { re: /macaron.*(gelato|glac)/i,          regle: 'macaron_gelato' },
  { re: /macaron.*tradi|tradi.*macaron/i,   regle: 'macaron_traditionnel' },
  { re: /gianduiotto/i,                     regle: 'gianduiotto' },
  { re: /\blait\b/i,                        regle: 'lait' },
  { re: /matcha.*concentr|concentr.*matcha/i, regle: 'matcha_concentre' },
  { re: /matcha/i,                          regle: 'matcha_poudre' },
  { re: /fontaine.*choco|choco.*fontaine|chocolati[eè]re/i, regle: 'chocolat_fontaine' },
  { re: /choco.?cup/i,                      regle: 'choco_cup' },
  { re: /avoine|amande|soja|v[eé]g[eé]tal/i, regle: 'vegetal' },
  { re: /brioche/i,                         regle: 'brioche' },
  { re: /panettone/i,                       regle: 'panettone' },
  { re: /tiramis/i,                         regle: 'tiramisu' },
  { re: /amarena/i,                         regle: 'amarena' },
  { re: /cr(ê|e)pe/i,                       regle: 'crepe_negatif' },
  { re: /seau.*coulis|coulis.*seau/i,       regle: 'coulis_seau' },
  { re: /coulis/i,                          regle: 'coulis' },
  { re: /cake/i,                            regle: 'cake' },
  { re: /cookie/i,                          regle: 'cookie' },
  { re: /tarte|crostata|limone|nerina/i,    regle: 'tarte' },
  { re: /creaspearl|crispearl|billes? de choco/i, regle: 'creaspearl' },
  { re: /topping/i,                         regle: 'topping' },
  { re: /carafe/i,                          regle: 'eau_carafe' },
  { re: /\beau\b/i,                         regle: 'eau_minerale' }
];

/* Date limite d'un produit ouvert le jour « ouvIso » (AAAA-MM-JJ).
   Règle officielle : le jour de l'ouverture (ou de la sortie du −20) compte.
   « 10 jours » = sorti le 18/06, jeté le 27/06 au soir, donc J+9 à 23:59.
   Les durées en heures (48 h, 24 h) restent comptées depuis 8 h le jour J. */
function limiteDLC(ouvIso, heures) {
  if (heures >= 72 && heures % 24 === 0) {
    const d = new Date(ouvIso + 'T23:59:59');
    d.setDate(d.getDate() + heures / 24 - 1);
    return d;
  }
  return new Date(new Date(ouvIso + 'T08:00:00').getTime() + heures * 3600e3);
}

/* -----------------------------------------------------------------------------
   6. ENCEINTES FROIDES
   vert = plage cible. crit = au-delà, dépassement de limite critique.
   pas = incrément des boutons tactiles (pas de clavier en plein rush).
   -------------------------------------------------------------------------- */
/* Modifiable depuis Réglages → Back-office. ENCEINTES_DEF sert de valeur d'usine.
   Configuration réelle de la boutique Paccard : six unités, pas dix. */
const ENCEINTES_DEF = [
  { id: 'cf',  nom: 'Chambre froide',              cible: '−18 °C', lo: -24, hi: -12, pas: 1, vert: [-20, -17], crit: -15, zone: 'reserve' },
  { id: 'ar1', nom: 'Armoire froide',              cible: '−13 °C', lo: -18, hi: -8,  pas: 1, vert: [-15, -11], crit: -10, zone: 'reserve' },
  { id: 'vg',  nom: 'Vitrine',                     cible: '−13 °C', lo: -18, hi: -8,  pas: 1, vert: [-15, -11], crit: -10, zone: 'boutique' },
  { id: 'pc',  nom: 'Congélateur crêpes / gaufres', cible: '−18 °C', lo: -24, hi: -12, pas: 1, vert: [-20, -17], crit: -15, zone: 'boutique' },
  { id: 'fp1', nom: 'Frigo positif',               cible: '+3 °C',  lo: -2,  hi: 8,   pas: 1, vert: [0, 3],     crit: 5,   zone: 'boutique' },
  { id: 'ch',  nom: 'Machine à chantilly',         cible: '+4 °C',  lo: -2,  hi: 8,   pas: 1, vert: [0, 4],     crit: 6,   zone: 'boutique' }
];
let ENCEINTES = ENCEINTES_DEF.map(e => Object.assign({}, e));

const RELEVES = {
  moments: [
    { id: 'm', label: 'Matin', phase: 'ouverture', avant: '11:00' },
    { id: 's', label: 'Soir',  phase: 'fermeture', apres: '18:00' }
  ],
  actionCorrectiveObligatoire: true   // bloque la validation si un relevé est critique
};

/* -----------------------------------------------------------------------------
   7. NETTOYAGE — structuré par jour de semaine
   jours : 1 = lundi … 7 = dimanche.
   Une tâche sans clé "jours" est quotidienne.
   -------------------------------------------------------------------------- */
const JOURS_SEMAINE = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const NETTOYAGE = {
  zones: [
    {
      id: 'boutique', nom: 'Boutique', icone: '🏪',
      taches: [
        { id: 'b01', nom: 'Machine à chantilly',              phase: 'fermeture' },
        { id: 'b02', nom: 'Machine à frappé',                 phase: 'fermeture' },
        { id: 'b03', nom: 'Machine à café',                   phase: 'fermeture' },
        { id: 'b04', nom: 'Évier boutique',                   phase: 'fermeture' },
        { id: 'b05', nom: 'Plan de travail et comptoir',      phase: 'service' },
        { id: 'b06', nom: 'Vitrine gelato',                   phase: 'fermeture', jours: [1] },
        { id: 'b07', nom: 'Vitrine sorbet',                   phase: 'fermeture', jours: [1] },
        { id: 'b08', nom: 'Frigo sous comptoir 1',            phase: 'fermeture', jours: [2] },
        { id: 'b09', nom: 'Frigo sous comptoir 2',            phase: 'fermeture', jours: [3] },
        { id: 'b10', nom: 'Frigo sous comptoir 3',            phase: 'fermeture', jours: [4] },
        { id: 'b11', nom: 'Machine à chantilly, démontage complet', phase: 'fermeture', jours: [3] },
        { id: 'b12', nom: 'Machine à gaufres',                phase: 'fermeture', jours: [5] },
        { id: 'b13', nom: 'Crêpière',                         phase: 'fermeture', jours: [5] },
        { id: 'b14', nom: 'Bain-marie',                       phase: 'fermeture', jours: [2] },
        { id: 'b15', nom: 'Distributeurs cuillères et cornets', phase: 'ouverture', jours: [4] },
        { id: 'b16', nom: 'Affichage et ardoises',            phase: 'ouverture', jours: [6] },
        { id: 'b17', nom: 'Placards haut et bas',             phase: 'fermeture', jours: [7] },
        { id: 'b18', nom: 'Étagères et surfaces bois',        phase: 'fermeture', jours: [7] },
        { id: 'b19', nom: 'Meuble caisse',                    phase: 'fermeture', jours: [6] },
        { id: 'b20', nom: 'Vitrine exposition',               phase: 'ouverture', jours: [1] },
        { id: 'b21', nom: 'Tables et assises',                phase: 'service' },
        { id: 'b22', nom: 'Poubelles boutique',               phase: 'fermeture' },
        { id: 'b23', nom: 'Sol boutique',                     phase: 'fermeture' }
      ]
    },
    {
      id: 'arriere', nom: 'Arrière-boutique et réserve', icone: '📦',
      taches: [
        { id: 'a01', nom: 'Évier arrière',                    phase: 'fermeture' },
        { id: 'a02', nom: 'Plonge et égouttoir',              phase: 'fermeture' },
        { id: 'a03', nom: 'Murs et crédences',                phase: 'fermeture', jours: [3] },
        { id: 'a04', nom: 'Toilettes personnel',              phase: 'fermeture' },
        { id: 'a05', nom: 'Vestiaires',                       phase: 'fermeture', jours: [5] },
        { id: 'a06', nom: 'Poubelles et local déchets',       phase: 'fermeture' },
        { id: 'a07', nom: 'Étagères réserve',                 phase: 'fermeture', jours: [2] },
        { id: 'a08', nom: 'Armoire froide 1',                 phase: 'fermeture', mensuel: true },
        { id: 'a09', nom: 'Armoire froide 2',                 phase: 'fermeture', mensuel: true },
        { id: 'a10', nom: 'Armoire froide 3',                 phase: 'fermeture', mensuel: true },
        { id: 'a11', nom: 'Filtre clim et extracteur',        phase: 'fermeture', mensuel: true },
        { id: 'a12', nom: 'Chambre froide, décontamination', phase: 'fermeture', annuel: true },
        { id: 'a13', nom: 'Sol réserve',                      phase: 'fermeture' }
      ]
    },
    {
      id: 'exterieur', nom: 'Extérieur', icone: '🌤️',
      taches: [
        { id: 'x01', nom: 'Façade et porte vitrée',           phase: 'ouverture' },
        { id: 'x02', nom: 'Enseigne et lambrequin',           phase: 'ouverture', jours: [1] },
        { id: 'x03', nom: 'Stoppeur et affichage extérieur',  phase: 'ouverture' },
        { id: 'x04', nom: 'Terrasse, tables et chaises',     phase: 'ouverture' },
        { id: 'x05', nom: 'Poubelles extérieures',            phase: 'fermeture' }
      ]
    }
  ],

  /* Tâches asynchrones : leur récurrence ne suit pas le calendrier des zones */
  asynchrones: [
    {
      id: 'lavettes',
      nom: 'Lavettes, lavage et rotation',
      icone: '🧽',
      type: 'jours-fixes',
      jours: [2, 5, 7],                    // mardi, vendredi, dimanche
      phase: 'fermeture',
      modele: true,
      consigne: 'Machine à 60 °C, séchage complet avant remise en service. Lavettes rouges pour les sanitaires uniquement.',
      alerteSiRate: true
    },
    {
      id: 'biberons_topping',
      nom: 'Biberons topping, vidage et désinfection',
      icone: '🍯',
      type: 'intervalle',
      intervalleJours: 5,                  // tous les 5 jours, glissant
      phase: 'fermeture',
      modele: true,
      consigne: 'Vider, laver à l’eau chaude savonneuse, désinfecter au Bactalim 1 %, rincer, sécher tête en bas.',
      alerteSiRate: true
    },
    /* Modèles du plan de nettoyage officiel (formation), ajoutés le 12/12/2026.
       modele:true = proposé, rappelé dans Ma journée seulement une fois activé
       par le manager (Réglages › Tâches à rythme propre). */
    {
      id: 'lavettes_neuves',
      nom: 'Lavettes neuves rose, jaune et bleue',
      icone: '🧽',
      type: 'jours-fixes',
      jours: [1, 3, 6],                    // lundi, mercredi, samedi
      phase: 'ouverture',
      modele: true,
      sansPhoto: true,
      consigne: 'Une lavette neuve par couleur : rose pour les ustensiles, jaune pour les surfaces, bleue pour les vitres.'
    },
    {
      id: 'gaufrier_froid',
      nom: 'Gaufrier, nettoyage mensuel à froid',
      icone: '🧇',
      type: 'intervalle',
      intervalleJours: 30,
      phase: 'fermeture',
      modele: true,
      consigne: 'Appareil froid et débranché : démonter, fers 10 min dans l’eau, brosser, rincer, sécher.'
    },
    {
      id: 'compresseur',
      nom: 'Compresseurs des frigos, nettoyage annuel',
      icone: '🧊',
      type: 'intervalle',
      intervalleJours: 365,
      phase: 'fermeture',
      modele: true,
      consigne: 'Dépoussiérer les grilles et le condenseur des groupes froids.'
    }
  ],

  /* Validation en un clic : pas de saisie de prénom, la session fait foi */
  validationRapide: true,
  tracerAuteur: true
};
/* Référence d'usine des tâches à rythme propre : le manager n'enregistre que
   ses changements, par identifiant, appliqués par-dessus (Paramètres). */
const ASYNCHRONES_DEF = NETTOYAGE.asynchrones.map(a => Object.assign({}, a, { jours:(a.jours || []).slice() }));

/* -----------------------------------------------------------------------------
   8. RÉASSORT — sec et surgelé, groupés par section
   -------------------------------------------------------------------------- */
const REASSORT = [
  /* --- SEC : ce qui se recharge depuis la réserve.
     « ref » pointe vers INVENTAIRE_SEC : mêmes déclinaisons, même vocabulaire. */
  { id: 'r01', ref:'cornet',      cat: 'Sec', nom: 'Cornets',                unite: 'carton' },
  { id: 'r02', ref:'chococone',   cat: 'Sec', nom: 'Choco-cônes',            unite: 'carton' },
  { id: 'r03', ref:'cornetsg',    cat: 'Sec', nom: 'Cornets sans gluten',    unite: 'carton' },
  { id: 'r05', ref:'conepapier',  cat: 'Sec', nom: 'Cônes papier',           unite: 'carton' },
  { id: 'r06', ref:'pot',         cat: 'Sec', nom: 'Pots',                   unite: 'ramette' },
  { id: 'r07', ref:'couvercle',   cat: 'Sec', nom: 'Couvercles gobelet',     unite: 'carton' },
  { id: 'r08', ref:'couvert',     cat: 'Sec', nom: 'Couverts en bois',       unite: 'carton' },
  { id: 'r09', ref:'cuillere',    cat: 'Sec', nom: 'Cuillères à glace',      unite: 'carton' },
  { id: 'r10', ref:'serviette',   cat: 'Sec', nom: 'Serviettes',             unite: 'carton' },
  { id: 'r11', ref:'barquette',   cat: 'Sec', nom: 'Barquettes crêpes et gaufres', unite: 'carton' },
  { id: 'r13', ref:'gobelet',     cat: 'Sec', nom: 'Gobelets',               unite: 'pack' },
  { id: 'r14', ref:'bague',       cat: 'Sec', nom: 'Bagues de gobelet',      unite: 'pack' },
  { id: 'r15', ref:'gobeleteau',  cat: 'Sec', nom: 'Gobelets à eau',         unite: 'pack' },
  { id: 'r16', ref:'paille',      cat: 'Sec', nom: 'Pailles',                unite: 'carton' },
  { id: 'r17', ref:'creaspearl',  cat: 'Sec', nom: 'Creaspearls',            unite: 'pack' },
  /* « Wafers 5p 30 g » fusionné avec les mini wafers La Cialdina (CIALDI). */
  { id: 'r18', ref:'cialdi',      cat: 'Sec', nom: 'Mini wafers emballés (La Cialdina)', unite: 'carton' },
  { id: 'r19', ref:'sucrecristal',cat: 'Sec', nom: 'Sucre blond en bûchettes 4 g', unite: 'pack' },
  { id: 'r20', ref:'capsule',     cat: 'Sec', nom: 'Capsules à café',        unite: 'boîte' },
  { id: 'r21', ref:'chocochaud',  cat: 'Sec', nom: 'Chocolat chaud',         unite: 'boîte' },
  { id: 'r22', ref:'tablette',    cat: 'Sec', nom: 'Chocolat en poudre boisson 220 g', unite: 'carton' },
  { id: 'r23', ref:'the',         cat: 'Sec', nom: 'Thés',                   unite: 'boîte' },
  { id: 'r24', ref:'boisson',     cat: 'Sec', nom: 'Boissons',               unite: 'pack' },
  { id: 'r25', ref:'lait',        cat: 'Sec', nom: 'Lait',                   unite: 'brique' },
  { id: 'r26', ref:'creme',       cat: 'Sec', nom: 'Crème pour chantilly',   unite: 'brique' },
  { id: 'r27', ref:'coulis',      cat: 'Sec', nom: 'Coulis',                 unite: 'flacon' },
  { id: 'r28', ref:'topping',     cat: 'Sec', nom: 'Toppings sur glace',     unite: 'pot' },
  { id: 'r29', ref:'sackraft',    cat: 'Sec', nom: 'Sacs kraft',             unite: 'carton' },
  { id: 'r30', ref:'macaroncarton',cat: 'Sec', nom: 'Cartons macarons',      unite: 'carton' },
  { id: 'r31', ref:'isobox',      cat: 'Sec', nom: 'ISO box 12 macarons',    unite: 'carton' },
  { id: 'r32', ref:'isobac',      cat: 'Sec', nom: 'ISO bacs',               unite: 'carton' },
  { id: 'r33', ref:'papier',      cat: 'Sec', nom: 'Rouleaux',               unite: 'rouleau' },
  { id: 'r34', ref:'desinfectant',cat: 'Sec', nom: 'Désinfectants',          unite: 'flacon' },
  { id: 'r35', ref:'lavette',     cat: 'Sec', nom: 'Lavettes',               unite: 'pack' },
  { id: 'r36', ref:'guillere',    cat: 'Sec', nom: 'Guillère à glace',       unite: 'pack' },

  /* --- SURGELÉ : ce qui remonte de la chambre froide.
     Sans déclinaison ici : on remonte « des macarons », le détail des parfums
     est l'affaire de l'inventaire chambre froide. */
  { id: 'r40', cat: 'Surgelé', nom: 'Glaces pour la journée', unite: 'bac' },
  { id: 'r41', cat: 'Surgelé', nom: 'Macarons Classico',      unite: 'boîte' },
  { id: 'r42', cat: 'Surgelé', nom: 'Macarons Grandioso',     unite: 'boîte' },
  { id: 'r43', cat: 'Surgelé', nom: 'Gianduiotto',            unite: 'boîte' },
  { id: 'r44', cat: 'Surgelé', nom: 'Crêpes',                 unite: 'carton' },
  { id: 'r45', cat: 'Surgelé', nom: 'Gaufres',                unite: 'carton' },
  { id: 'r46', cat: 'Surgelé', nom: 'Cookies',                unite: 'carton' }
];

const REASSORT_CATS = [
  { id: 'Sec',     icone: '', couleur: 'sable'  },
  { id: 'Surgelé', icone: '', couleur: 'menthe' }
];

/* Comportement du signalement de rupture */
const RUPTURE = {
  demanderQuantiteRestante: true,
  unitesRapides: [0, 1, 2, 3, 5, 10],       // gros boutons, pas de clavier
  niveaux: [
    { max: 0,        id: 'rupture', label: 'Rupture totale', couleur: 'rouge'  },
    { max: 2,        id: 'critique', label: 'Critique',      couleur: 'rouge'  },
    { max: Infinity, id: 'bas',      label: 'Stock bas',     couleur: 'orange' }
  ],
  alerterManager: true,
  destinataire: 'e4'                        // Eve
};

/* -----------------------------------------------------------------------------
   9. PHASES DE LA JOURNÉE
   -------------------------------------------------------------------------- */
const PHASES = [
  { id: 'ouverture', label: 'Ouverture', icone: '☀️', de: '08:00', a: '11:30', couleur: 'sable',
    blocs: ['pointage', 'temp_matin', 'nettoyage_ouverture', 'reassort', 'releve_lecture'] },
  { id: 'service',   label: 'Service',   icone: '⚡', de: '11:30', a: '18:00', couleur: 'menthe',
    blocs: ['nettoyage_service', 'pertes', 'lots', 'rupture'] },
  { id: 'fermeture', label: 'Fermeture', icone: '🌙', de: '18:00', a: '23:30', couleur: 'nuit',
    blocs: ['temp_soir', 'nettoyage_fermeture', 'caisse', 'releve_ecriture', 'pointage_sortie'] }
];

/* Carnet de relève : passation entre les services */
const RELEVE = {
  actif: true,
  categories: [
    { id: 'stock',    label: 'Stock et produits',   icone: '📦', couleur: 'sable'  },
    { id: 'materiel', label: 'Matériel et panne',   icone: '🔧', couleur: 'rouge'  },
    { id: 'client',   label: 'Client et commande',  icone: '🙋', couleur: 'ciel'   },
    { id: 'info',     label: 'Information générale', icone: '💬', couleur: 'menthe' }
  ],
  exemples: ['Plus de Bactalim', 'Crêpière capricieuse depuis midi', 'Commande de 3 coffrets à retirer samedi'],
  epinglageMax: 5,
  archiveApresJours: 14,
  accuseLecture: true
};

/* -----------------------------------------------------------------------------
   10. FICHES TECHNIQUES / BIBLIOTHÈQUE
   -------------------------------------------------------------------------- */
const FICHES = [
  {
    id: 'f01', cat: 'Hygiène', titre: 'Bactalim, dilution à 1 %', icone: '🧴', duree: '2 min',
    resume: 'Désinfectant surfaces et matériel en contact alimentaire.',
    etapes: [
      'Remplir le seau ou le pulvérisateur avec 1 L d’eau froide.',
      'Ajouter 10 ml de Bactalim, soit un bouchon doseur rempli au premier trait.',
      'Mélanger sans faire mousser.',
      'Autres volumes : 5 ml pour 500 ml, 50 ml pour 5 L, 100 ml pour 10 L.',
      'Appliquer sur surface déjà dégraissée, laisser agir 5 minutes contre les bactéries, 15 minutes contre les moisissures (vitrine inox, kit allergène).',
      'Rincer à l’eau potable si contact alimentaire direct, puis sécher.'
    ],
    securite: 'Gants obligatoires. Ne jamais mélanger avec un produit acide ou javellisé.',
    validite: 'Solution à renouveler chaque jour.'
  },
  {
    id: 'f02', cat: 'Hygiène', titre: 'Désinfection des biberons topping', icone: '🍯', duree: '10 min',
    resume: 'À faire tous les 5 jours ou à chaque changement de parfum.',
    etapes: [
      'Vider le reste de topping, ne jamais recompléter un biberon entamé.',
      'Démonter le bouchon et le bec.',
      'Laver à l’eau chaude savonneuse avec le goupillon.',
      'Désinfecter au Bactalim 1 %, laisser agir 5 minutes.',
      'Rincer abondamment, sécher tête en bas sur grille.',
      'Réétiqueter avec le parfum et la date d’ouverture.'
    ],
    securite: 'Aucun résidu de savon ne doit rester dans le bec.',
    validite: 'Traçabilité dans le registre nettoyage.'
  },
  {
    /* Recette d'abord donnée par la boutique (19/11, pot de sucre glace à
       ras), remplacée le 12/12/2026 par la recette officielle. */
    id: 'f03', cat: 'Produit', titre: 'Chantilly : recette et conservation', icone: '🥛', duree: '5 min',
    /* 12/12/2026 : l'utilisateur choisit la recette officielle (formation
       interne) : 55 g de sucre glace par litre, au lieu du pot à ras. */
    resume: '1 litre de crème à 35 % pour 55 g de sucre glace. Durée de vie 48 h.',
    etapes: [
      'Prendre 1 L de crème liquide à 35 % de matière grasse, bien froide, sortie du frigo au dernier moment.',
      'Peser 55 g de sucre glace sur la balance.',
      'Verser la crème et le sucre glace dans un récipient propre, mélanger au fouet jusqu’à ce que le sucre soit dissous.',
      'Vérifier la température de la machine à chantilly, entre 0 et +4 °C, et la contrôler à la sonde au moins une fois par jour. L’audit tolère 7 °C au maximum ; l’application demande une action corrective dès 6 °C.',
      'Après un nettoyage, verser le mélange dans la cuve vide et propre. Si l’on complète la cuve sans avoir nettoyé la machine, la DLC reste celle du premier mélange après le dernier nettoyage.',
      'Noter la date et l’heure de préparation et la date du dernier nettoyage de la machine, et saisir dans l’application le numéro de lot et la DLC de la brique de crème.'
    ],
    securite: 'Au-delà de 48 h, jeter et enregistrer la perte. Allergène : lait.',
    validite: '48 heures'
  },
  {
    id: 'f04', cat: 'Produit', titre: 'Mise en vitrine d’un bac', icone: '🍦', duree: '3 min',
    resume: 'Le numéro de lot se saisit à l’ouverture, pas à la livraison.',
    etapes: [
      /* −20 °C est bien le bas de la cible de la chambre froide, qui vise
         −20 à −17. J'avais « corrigé » en −18 sur un souvenir : vérification
         faite dans ENCEINTES, la fiche avait raison. */
      /* Recalé le 11/12/2026 sur la formation officielle : passage par
         l'armoire −13 d'au moins 7 h, et 10 jours comptés depuis la sortie
         du −20 (le code les comptait déjà ainsi, la fiche non). */
      'Sortir le bac de la chambre froide −20 °C et le noter à l’armoire dans l’application.',
      'Reporter la date de sortie du −20 sur l’étiquette du bac.',
      'Laisser le bac au moins 7 h à l’armoire −13 °C : il remonte d’environ 1 °C par heure.',
      'Contrôler l’aspect, l’absence de cristaux et l’intégrité du film.',
      'Au passage en vitrine, scanner ou saisir le numéro de lot dans l’application.',
      'Placer en vitrine −13 °C, rosace montée, spatule dédiée.',
      'Placer le bac le plus ancien devant : premier entré, premier sorti. Remplacer un bac quand il arrive au dernier quart.'
    ],
    securite: 'Ne jamais recongeler un bac remonté en température. Aucune date de plus de 10 jours en vitrine : c’est un point lourd de l’audit.',
    validite: '10 jours depuis la sortie du −20, jour de sortie compté : sorti le 18, jeté le 27 au soir'
  },
  {
    id: 'f05', cat: 'Sécurité', titre: 'Rupture de la chaîne du froid', icone: '🚨', duree: 'immédiat',
    resume: 'Que faire si une enceinte dépasse sa limite critique.',
    etapes: [
      'Relever la température et l’heure exacte.',
      'Transférer les produits dans une enceinte conforme.',
      'Prévenir le manager immédiatement.',
      'Noter l’action corrective dans le registre température.',
      'Ne pas remettre en vente un produit dont on ignore la durée d’exposition.'
    ],
    securite: 'En cas de doute sur un produit, il se jette et se déclare en perte.',
    validite: 'Procédure permanente'
  },
  {
    /* Ajoutée le 11/12/2026 : le kit allergène complet et la procédure connue
       de l'équipe sont deux points CRITIQUES de l'audit. */
    id: 'f12', cat: 'Sécurité', titre: 'Kit allergène : servir un client allergique', icone: '🟢', duree: '2 min',
    resume: 'Avertir sans jamais refuser, puis servir avec le kit : spatule propre par parfum, au cœur du bac.',
    etapes: [
      'Avertir le client du risque de contamination croisée : on peut le déconseiller, jamais refuser de le servir.',
      'Vérifier dans la page Allergènes que les parfums choisis ne contiennent pas son allergène.',
      'Se laver les mains au savon antibactérien.',
      'Prendre le kit allergène : boîte hermétique étiquetée, au moins 5 spatules désinfectées au Bactalim 1 %, et une lavette verte à usage unique.',
      'Pour chaque parfum : retirer la première couche du bac, puis servir au cœur du bac avec une spatule propre. Une spatule par parfum.',
      'Le kit sert aussi pour un cornet sans gluten et pour tout client intolérant.',
      'Après usage : rincer les spatules, les tremper au Bactalim 1 %, frotter avec la lavette verte, laisser agir 15 min, rincer, sécher au papier, remettre dans la boîte.'
    ],
    securite: 'Le kit doit toujours être complet (au moins 5 spatules propres). Une lavette verte ne sert qu’aux allergènes, puis se jette.',
    validite: 'Procédure permanente'
  },
  {
    /* Fiches ajoutées le 11/12/2026 depuis la formation officielle et le
       guide d'audit 2026 (façonnage et poids : points CRITIQUES). */
    id: 'f13', cat: 'Hygiène', titre: 'Lavettes de couleur et méthode TACT', icone: '🧽', duree: '2 min',
    resume: 'Une couleur par usage, jamais d’éponge ni de grattoir.',
    etapes: [
      'Rose : surfaces en contact avec les aliments (plans, bacs, ustensiles).',
      'Jaune : extérieur des machines, plans hors aliments, inox.',
      'Bleue : zone client, tables, poubelles.',
      'Verte : allergènes uniquement, à usage unique (kit allergène).',
      'Nouvelles lavettes à l’ouverture le lundi, le mercredi et le samedi ; à la fermeture, bain de Bactalim par couleur, et jetées le dimanche, le mardi et le vendredi. La verte, elle, se jette après chaque usage.',
      'TACT, les quatre facteurs d’un bon nettoyage : Temps de contact, Action mécanique (frotter), Chimie (bon produit, bon dosage), Température de l’eau.'
    ],
    securite: 'Éponges et grattoirs interdits. Gants pour le Bactalim. Ne jamais passer une lavette bleue sur un plan alimentaire.',
    validite: 'Procédure permanente'
  },
  {
    id: 'f14', cat: 'Produit', titre: 'Poids et temps de service des cornets et pots', icone: '⚖️', duree: '1 min',
    resume: 'Tolérance ±5 g. Une spatule par parfum.',
    etapes: [
      'Cornet Bambino : 85 g, 2 spatules, 20 s maximum.',
      'Cornet Piccolo : 130 g, 4 spatules, 30 s maximum.',
      'Cornet Classico : 176 g, 5 spatules, 40 s maximum.',
      'Cornet Grande : 246 g, 6 spatules, 45 s maximum.',
      'Pots : 85 g (10 s), 137 g (20 s), 168 g (20 s), 226 g (20 s), 283 g (40 s). La glace dépasse le bord d’une phalange.'
    ],
    securite: 'À l’audit : au moins 2 pesées sur 3 dans les ±5 g ; un cornet à plus de 15 g d’écart est éliminatoire.',
    validite: 'Procédure permanente'
  },
  {
    id: 'f15', cat: 'Produit', titre: 'Décongélation et durées des pâtisseries', icone: '🍰', duree: '2 min',
    resume: 'La durée de vie démarre à la sortie du −20, jour de sortie compté.',
    etapes: [
      'Cookies : décongélation 2 h à 0/+4 °C, puis 7 jours sur présentoir (jour à l’ambiant, nuit au froid).',
      'Cakes : décongélation 3 h à 0/+4 °C, puis 6 jours au froid, 5 jours jour/nuit, 4 jours toujours à l’ambiant (moins de 20 °C).',
      'Tartes : décongélation 12 h à 0/+4 °C, puis 5 jours jour/nuit, 48 h à l’ambiant.',
      'Tiramisu individuels : décongélation 12 h à 0/+4 °C, 5 jours au total décongélation comprise.',
      'Au transfert : noter le numéro de lot, la date et l’heure de sortie dans l’application, et étiqueter chaque emballage avec sa DLC.',
      'À chaque fermeture : cookies, cakes, tartes et coulis retournent au frigo positif. Sans ce passage au froid la nuit, les durées tombent à celles de l’ambiant.'
    ],
    securite: 'Ne jamais recongeler un produit décongelé. Premier sorti, premier vendu.',
    validite: 'Procédure permanente'
  },
  {
    id: 'f06', cat: 'Caisse', titre: 'Clôture de caisse', icone: '💶', duree: '10 min',
    /* Alignée sur l'écran Caisse › Fermeture (modules.js, V.caisse) : cinq
       montants dans l'ordre du tiroir, puis deux contrôles automatiques
       (carte : caisse contre TPE ; espèces : fond du matin + recettes −
       retrait contre fond final). L'ancienne fiche parlait de « compter les
       espèces, fonds de caisse déduit », alors que l'écran demande le retrait
       et le fond laissé, et non un total d'espèces net. */
    resume: 'Cinq montants à saisir, dans l’ordre du tiroir.',
    etapes: [
      'Éditer le ticket Z de la caisse : il donne les recettes CB et les recettes espèces.',
      'Éditer le totalisateur du TPE.',
      'Dans Caisse, onglet Fermeture, saisir les recettes CB et espèces du ticket Z, puis le total du TPE.',
      'Retirer uniquement des billets, pour un montant rond (50, 55, 60 €…), et saisir ce retrait. La monnaie reste dans le tiroir.',
      'Compter ce qui reste dans le tiroir et le saisir en fond de caisse final.',
      /* Même seuil que l'écran (SEUILS.ecartFondEur, comparaison >=) : le
         rouge apparaît dès 5 €, pas au-delà. */
      'Un écart de 5 € ou plus s’affiche en rouge : l’expliquer dans le commentaire, puis valider le comptage de fermeture.'
    ],
    securite: 'Aucun retrait d’espèces sans le saisir. Une fois validé, seul le manager peut corriger le comptage.',
    validite: 'Chaque soir'
  },
  /* Cafétéria : dosages et volumes proposés par défaut, À VALIDER par la
     boutique (seule la recette du chocolat chaud a été donnée : 1 L de lait
     + un sachet de 220 g). Produits repris du catalogue du sec : capsules
     simple, double et déca, thés en sachet, chocolat en poudre 220 g. Le
     matcha n'y figure pas : il n'existe que comme ligne ajoutée par un
     manager (m_matcha_a17). Une fiche par boisson, pour qu'on la suive
     pas à pas au comptoir.
     13/12/2026 : volumes recalés sur la formation interne (espresso 40 ml,
     ristretto 22 ml, double 80 ml ; cappuccino et latte macchiato au
     ristretto double ; matcha en concentré) et fiche des cafés glacés. */
  {
    id: 'f07', cat: 'Cafétéria', titre: 'Expresso', icone: '☕', duree: '1 min',
    resume: 'Un expresso : 40 ml, capsule simple, gobelet expresso.',
    etapes: [
      'À l’ouverture, allumer la machine et faire couler un cycle à vide pour la chauffer.',
      'Poser le gobelet expresso sous la tête, insérer une capsule simple.',
      'Couler 40 ml.',
      'Éjecter la capsule, servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague. Vider le bac à capsules et l’égouttoir chaque soir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f21', cat: 'Cafétéria', titre: 'Ristretto', icone: '☕', duree: '1 min',
    resume: 'Un ristretto : 22 ml, capsule simple, gobelet expresso.',
    etapes: [
      'Poser le gobelet expresso sous la tête, insérer une capsule simple.',
      'Couler 22 ml seulement : plus court et plus serré qu’un expresso.',
      'Éjecter la capsule, servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f22', cat: 'Cafétéria', titre: 'Double ristretto', icone: '☕', duree: '1 min',
    resume: 'Un double ristretto : 44 ml. Base du cappuccino et du latte macchiato.',
    etapes: [
      'Couler 44 ml : deux ristrettos.',
      'Capsule et gobelet : à confirmer par le manager.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f23', cat: 'Cafétéria', titre: 'Doppio (double expresso)', icone: '☕', duree: '1 min',
    resume: 'Un doppio : 80 ml, capsule double, petit gobelet.',
    etapes: [
      'Poser le petit gobelet sous la tête, insérer une capsule double.',
      'Couler 80 ml.',
      'Éjecter la capsule, servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f24', cat: 'Cafétéria', titre: 'Déca', icone: '☕', duree: '1 min',
    resume: 'Un déca : capsule déca, gobelet expresso.',
    etapes: [
      'Poser le gobelet expresso sous la tête, insérer une capsule déca.',
      'Couler comme un expresso.',
      'Éjecter la capsule, servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f25', cat: 'Cafétéria', titre: 'Americano', icone: '☕', duree: '1 min',
    resume: 'L’eau chaude d’abord (8/10 du gobelet), puis un doppio dessus.',
    etapes: [
      'Remplir d’abord le petit gobelet d’eau chaude aux 8/10.',
      'Insérer une capsule double et couler un doppio (80 ml) sur l’eau.',
      'Éjecter la capsule, servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f09', cat: 'Cafétéria', titre: 'Cappuccino', icone: '☕', duree: '2 min',
    resume: 'Un double ristretto (44 ml) et du lait moussé.',
    etapes: [
      'Purger la buse vapeur, puis verser le lait froid dans le pichet propre.',
      'Faire mousser le lait buse en surface jusqu’à une mousse fine et brillante, sans le faire bouillir.',
      'Couler un double ristretto (44 ml) dans le gobelet moyen.',
      'Verser le lait sur le café en retenant la mousse, puis finir par la mousse sur le dessus.',
      'Saupoudrer de chocolat en poudre si le client le souhaite.',
      'Purger la buse vapeur avant et après, puis l’essuyer aussitôt.'
    ],
    securite: 'Allergène : lait. Ne jamais remousser un lait déjà chauffé. Lait d’avoine possible.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f10', cat: 'Cafétéria', titre: 'Latte macchiato', icone: '☕', duree: '2 min',
    resume: 'Lait chaud aux 8/10, 1 cm de mousse, puis un double ristretto coulé dessus.',
    etapes: [
      'Purger la buse vapeur, puis chauffer le lait froid dans le pichet propre, sans le faire bouillir.',
      'Verser le lait chaud jusqu’aux 8/10 du grand gobelet, puis 1 cm de mousse.',
      'Couler un double ristretto (44 ml) sur le lait : le café traverse la mousse.',
      'Purger la buse vapeur avant et après, puis l’essuyer aussitôt.'
    ],
    securite: 'Allergène : lait. Ne jamais remousser un lait déjà chauffé. Lait d’avoine possible.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f26', cat: 'Cafétéria', titre: 'Latte gourmand', icone: '☕', duree: '2 min',
    resume: '110 ml de lait, 10 g de coulis et 5 g de garniture.',
    etapes: [
      'Chauffer 110 ml de lait sans le faire bouillir.',
      'Ajouter 10 g de coulis et 5 g de garniture.',
      'Café : à confirmer par le manager (la formation ne le précise pas).',
      'Purger la buse vapeur avant et après, puis l’essuyer aussitôt.'
    ],
    securite: 'Allergène : lait. Ne jamais remousser un lait déjà chauffé. Lait d’avoine possible.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f11', cat: 'Cafétéria', titre: 'Thé', icone: '🍵', duree: '4 min',
    resume: 'Un sachet dans le petit gobelet, eau chaude non bouillante.',
    etapes: [
      'Poser 1 sachet dans le petit gobelet et verser l’eau chaude, non bouillante.',
      'Infuser 3 min pour le thé vert, 4 min pour les thés noirs et le rooibos, puis retirer le sachet.',
      'Servir avec une bûchette de sucre et une serviette.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f27', cat: 'Cafétéria', titre: 'Matcha latte', icone: '🍵', duree: '2 min',
    resume: 'Concentré de matcha : 17 ml en petit, 35 ml en moyen et grand, puis lait moussé.',
    etapes: [
      'Concentré : 20 g de poudre pour 200 ml d’eau dans le biberon (10 g pour 100 ml, 40 g pour 400 ml), bien mélanger, dater.',
      'Verser 17 ml de concentré dans le petit gobelet, 35 ml dans le moyen ou le grand.',
      'Compléter avec le lait chauffé et légèrement moussé.',
      'Purger la buse vapeur avant et après, puis l’essuyer aussitôt.'
    ],
    securite: 'Gobelet brûlant : le tenir par la bague. Allergène : lait. Ne jamais remousser un lait déjà chauffé. Lait d’avoine possible. Concentré au frigo 0/+4 °C, 48 h ; poudre ouverte, 2 mois.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f16', cat: 'Cafétéria', titre: 'Milkshake', icone: '🥤', duree: '2 min',
    resume: '150 ml de lait entier et 2 boules de 80 g, mixer 40 s.',
    etapes: [
      '150 ml de lait entier et 2 boules de 80 g dans le bol.',
      'Mixer 40 s.'
    ],
    securite: 'Allergènes : lait, ceux des parfums, le wafer (gluten, lait, œufs) et les croquants noisette (fruits à coque). Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f28', cat: 'Cafétéria', titre: 'Milkshake gourmand', icone: '🥤', duree: '2 min',
    resume: 'Un milkshake, plus chantilly, 15 g de coulis, croquants et wafer.',
    etapes: [
      'Préparer un milkshake : 150 ml de lait entier et 2 boules de 80 g, mixer 40 s.',
      'Ajouter la chantilly, 15 g de coulis, les croquants et un wafer.'
    ],
    securite: 'Allergènes : lait, ceux des parfums, le wafer (gluten, lait, œufs) et les croquants noisette (fruits à coque). Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f29', cat: 'Cafétéria', titre: 'Vegan shake', icone: '🥤', duree: '2 min',
    resume: 'Lait d’avoine et sorbets uniquement, sans wafer.',
    etapes: [
      'Lait d’avoine et sorbets uniquement dans le bol, puis mixer.',
      'Jamais de wafer : il contient lait et œufs.'
    ],
    securite: 'Sorbets seulement. Allergènes : ceux des parfums. Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f30', cat: 'Cafétéria', titre: 'Sorbet drink', icone: '🥤', duree: '2 min',
    resume: 'Un milkshake avec 150 ml d’eau à la place du lait.',
    etapes: [
      'Comme un milkshake, avec 150 ml d’eau à la place du lait : 2 boules de 80 g, mixer 40 s.'
    ],
    securite: 'Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f31', cat: 'Cafétéria', titre: 'Affogato caffè', icone: '🍨', duree: '1 min',
    resume: '80 g de glace dans le petit gobelet, un expresso de 40 ml.',
    etapes: [
      '80 g de glace dans le petit gobelet.',
      'Couler un expresso de 40 ml dessus.'
    ],
    securite: 'Allergènes : lait, ceux des parfums, le wafer (gluten, lait, œufs) et les croquants noisette (fruits à coque). Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f32', cat: 'Cafétéria', titre: 'Affogato cioccolato', icone: '🍨', duree: '1 min',
    resume: '80 g de glace et un chocolat chaud.',
    etapes: [
      '80 g de glace.',
      'Un chocolat chaud dessus.'
    ],
    securite: 'Allergènes : lait, ceux des parfums, le wafer (gluten, lait, œufs) et les croquants noisette (fruits à coque). Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f20', cat: 'Cafétéria', titre: 'Iced americano', icone: '🧊', duree: '1 min',
    resume: 'Un americano avec 70 g de glaçons.',
    etapes: [
      'La recette de l’americano, avec 70 g de glaçons.',
      'Le soir : machine à glaçons et pelle nettoyées au Bactalim.'
    ],
    securite: 'Glaçons pris à la pelle. Sacs de glaçons gardés au −20 °C jusqu’à leur date.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f33', cat: 'Cafétéria', titre: 'Iced latte macchiato', icone: '🧊', duree: '1 min',
    resume: 'Un latte macchiato avec 70 g de glaçons.',
    etapes: [
      'La recette du latte macchiato, avec 70 g de glaçons.',
      'Le soir : machine à glaçons et pelle nettoyées au Bactalim.'
    ],
    securite: 'Glaçons pris à la pelle. Sacs de glaçons gardés au −20 °C jusqu’à leur date. Allergène : lait.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f34', cat: 'Cafétéria', titre: 'Iced latte gourmand', icone: '🧊', duree: '1 min',
    resume: 'Un latte gourmand avec 70 g de glaçons.',
    etapes: [
      'La recette du latte gourmand, avec 70 g de glaçons.',
      'Le soir : machine à glaçons et pelle nettoyées au Bactalim.'
    ],
    securite: 'Glaçons pris à la pelle. Sacs de glaçons gardés au −20 °C jusqu’à leur date. Allergène : lait.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f35', cat: 'Cafétéria', titre: 'Espresso frappé', icone: '🧊', duree: '1 min',
    resume: '80 ml de café pour 200 g.',
    etapes: [
      '80 ml de café pour 200 g.',
      'Le soir : nettoyer la machine à frappé.'
    ],
    securite: 'Toujours vérifier la page Allergènes avant de servir.',
    validite: 'À la commande, jamais à l’avance.'
  },
  {
    id: 'f08', cat: 'Cafétéria', titre: 'Chocolat chaud à la chocolatière', icone: '🍫', duree: '30 min',
    resume: 'Un sachet de 220 g pour un litre de lait, maintien à 70 °C, DLC 24 h affichée.',
    etapes: [
      'Vérifier que la cuve est propre et sèche, couvercle et robinet en place.',
      'Verser 1 L de lait entier froid, puis 1 sachet de 220 g de chocolat en poudre (noir, lait ou noisette).',
      'Mettre en chauffe avec le malaxeur, couvercle fermé, environ 25 min, jusqu’à ce que le chocolat nappe la cuillère.',
      'Noter sur la cuve la date et l’heure de préparation et le parfum ; noter sur la fiche de traçabilité le numéro de lot du sachet, la date de préparation et la date du dernier nettoyage.',
      'Laisser en maintien à 70 °C pendant le service, malaxeur en marche. Un litre donne environ 5 chocolats.',
      'Servir au robinet dans le gobelet petit, moyen ou grand ; chantilly sur demande.',
      'Version vegan : lait d’avoine, parfums noisette, aztèque ou coco, sans wafer (il contient lait et œufs).',
      'Ne jamais compléter une cuve entamée : la terminer, ou la vider avant d’en refaire une.',
      'Cuve terminée, ou au plus tard 24 h après la préparation : vider, laver cuve et malaxeur à l’eau chaude savonneuse, désinfecter au Bactalim 1 %, rincer, sécher.'
    ],
    securite: 'Cuve et robinet brûlants : ne pas ouvrir le couvercle en chauffe. Allergènes : lait, et fruits à coque pour le chocolat noisette.',
    validite: '24 h après la préparation, date affichée sur la cuve. Au-delà, le reste se jette et se déclare en perte.'
  }
];

/* -----------------------------------------------------------------------------
   11. PRODUITS, PARFUMS, FOURNISSEUR
   -------------------------------------------------------------------------- */
const PARFUMS = [
  'Amarena','Banane','Café','Caramel au beurre salé','Chocolat noir','Chocolat équateur',
  'Chocolat bio (sorbet)','Citron bio','Citron vert basilic','Dulce de leche',
  'Fraise','Framboise',
  'Fruit de la passion','Inimitable','Mangue','Noisette','Noix de coco','Orange sanguine',
  'Pistache','Stracciatella','Tiramisu','Vanille','Yogurt',
  /* Achetés en 2026 (factures Chamonix), ajoutés à stock zéro. */
  /* La Fleur de lait seule n'existe qu'en Cremini 2,15 L : famille à part. */
  'Cheesecake myrtilles','Chocolat blanc pécan','Crema di caffè',
  'Fleur de lait exotique','Fruits rouges','Menthe chocolat'
];

/* Les étiquettes Amorino sont imprimées en anglais et en italien, jamais en
   français : « PASSION FRUIT / PASSIONE », « PISTACHIO MAWARDI ». Sans ces
   alias, la reconnaissance du parfum échouait sur la moitié des bacs. */
const PARFUMS_ALIAS = {
  'Amarena':                ['amarena', 'sour cherry', 'griotte', 'amarene'],
  'Banane':                 ['banana', 'banane'],
  'Café':                   ['coffee', 'caffe', 'espresso'],
  'Caramel au beurre salé': ['salted butter caramel', 'salted caramel', 'caramello salato', 'caramel'],
  'Chocolat noir':          ['dark chocolate', 'chocolate', 'cioccolato fondente', 'cioccolato'],
  'Chocolat équateur':      ['ecuador chocolate', 'chocolate ecuador', 'cioccolato ecuador', 'equateur'],
  /* « Chocolat bio » en alias : le nom au catalogue porte une parenthèse, et la
     cible devient « chocolat bio sorbet » après nettoyage — une expression de
     trois mots qui ne figure sur aucune étiquette. Sans cet alias, l'étiquette
     « CHOCOLAT BIO » était tracée en « Chocolat noir ». */
  'Chocolat bio (sorbet)':  ['organic chocolate', 'chocolate sorbet', 'cioccolato bio',
                             'chocolat bio', 'choco bio'],
  'Citron bio':             ['lemon', 'organic lemon', 'limone'],
  'Citron vert basilic':    ['lime basil', 'lime and basil', 'lime basilico'],
  /* Dulce de leche : lait concentré caramélisé, distinct du caramel au beurre
     salé. Les confondre reviendrait à tracer un produit sous un autre nom. */
  'Dulce de leche':         ['dulce de leche', 'dulce', 'doce de leite', 'caramel au lait'],
  'Fraise':                 ['strawberry', 'fragola'],
  'Framboise':              ['raspberry', 'lampone'],
  'Fruit de la passion':    ['passion fruit', 'passionfruit', 'passione', 'frutto della passione'],
  'Inimitable':             ['inimitable', 'inimitabile'],
  'Mangue':                 ['mango'],
  'Noisette':               ['hazelnut', 'nocciola'],
  'Noix de coco':           ['coconut', 'cocco'],
  'Orange sanguine':        ['blood orange', 'arancia rossa'],
  'Pistache':               ['pistachio', 'pistacchio', 'mawardi'],
  'Stracciatella':          ['stracciatella'],
  'Tiramisu':               ['tiramisu', 'tirami su'],
  'Vanille':                ['vanilla', 'vaniglia', 'bourbon vanilla'],
  'Yogurt':                 ['yogurt', 'yoghurt', 'yaourt', 'greek yogurt'],
  'Cheesecake myrtilles':   ['cheesecake', 'blueberry cheesecake', 'cheesecake mirtilli'],
  'Chocolat blanc pécan':   ['white chocolate pecan', 'cioccolato bianco', 'pecan'],
  /* « crema di caffe » et non « caffe » seul : ce mot appartient au Café. */
  'Crema di caffè':         ['crema di caffe', 'coffee cream', 'crema caffe'],
  'Fleur de lait exotique': ['fior di latte esotico', 'fior di latte exotic', 'exotic fior di latte'],
  'Fruits rouges':          ['red fruits', 'frutti rossi', 'frutti di bosco', 'mixed berries'],
  'Menthe chocolat':        ['mint chocolate', 'mint choc', 'menta cioccolato', 'menta']
};

/* Références fournisseur, format du bon de livraison Jetfreeze */
const FOURNISSEUR = {
  nom: 'Jetfreeze',
  prefixeReference: '$',
  formatReference: /^\$([A-Z]+)(\d{2})$/,     // $AMARENA25
  bacsParPalette: 176,
  /* Le 4 litres ne circule pas à Paccard : il encombrait l'inventaire d'une
     colonne toujours vide. Le 7 litres existe mais reste rare — il n'apparaît
     qu'à la demande, pour garder l'écran de comptage lisible. */
  taillesBac: [3, 5, 7],
  taillesCourantes: [3, 5],
  taillesRares: [7],
  tailleParDefaut: 5,
  /* Taille proposée au scan d'un bac quand l'étiquette ne la donne pas :
     la boutique ouvre surtout des 3 L. tailleParDefaut reste celle des
     calculs (bac sans taille connue). */
  tailleScan: 3,
  /* Poids d'un litre de glace : la valeur du classeur des écarts, choisie par
     le manager pour que l'appli et le fichier Excel donnent les mêmes kilos.
     (L'étiquette Amorino donne 2,525 kg pour 3 L, soit 0,84167 kg/L.) */
  poidsMoyenLitre: 0.846584074074074,
  poidsMoyenLitreClasseur: 0.8465840740740742,  // celle du classeur, pour les essais
  prixMoyenKg: 6.7
};

const TAILLES_BAC = FOURNISSEUR.taillesBac;

/* Le sec, par section. « unite » est ce qu'on compte ; « decimal » autorise
   les demi-cartons. Une référence avec « variantes » se déplie au clic. */
const INVENTAIRE_SEC = [
  /* ==================== CORNETS ET POTS ==================== */
  { id:'cornet',    sec:'Cornets et pots', nom:'Cornets',            unite:'carton', decimal:true,
    variantes:['Petit','Classique','Grand'] },
  { id:'chococone', sec:'Cornets et pots', nom:'Choco-cônes',        unite:'carton', decimal:true,
    variantes:['Petit','Classique','Grand'] },
  { id:'cornetsg',  sec:'Cornets et pots', nom:'Cornets sans gluten',unite:'carton', decimal:true },
  /* Papier protège-cornet et cônes papier sont le même produit. */
  { id:'conepapier',sec:'Cornets et pots', nom:'Cônes papier',       unite:'carton', decimal:true,
    variantes:['Petit','Grand'] },
  { id:'pot',       sec:'Cornets et pots', nom:'Pots',               unite:'ramette', decimal:false,
    variantes:['Petit','Classique','Grand','Géant','À partager','Waffle stick'] },
  { id:'couvercle', sec:'Cornets et pots', nom:'Couvercles gobelet', unite:'carton', decimal:true,
    variantes:['Petit','Grand'] },

  /* ==================== SERVICE ==================== */
  { id:'couvert',   sec:'Service', nom:'Couverts en bois',           unite:'carton', decimal:true,
    variantes:['Couteau','Cuillère','Fourchette'] },
  { id:'cuillere',  sec:'Service', nom:'Cuillères à glace',          unite:'carton', decimal:true },
  { id:'serviette', sec:'Service', nom:'Serviettes',                 unite:'carton', decimal:true },
  /* Barquettes à crêpe et plateaux gaufres-crêpes sont le même produit. */
  { id:'barquette', sec:'Service', nom:'Barquettes crêpes et gaufres',unite:'carton', decimal:true },
  { id:'gobelet',   sec:'Service', nom:'Gobelets',                   unite:'pack', decimal:true,
    variantes:['Expresso','Petit','Moyen','Grand'] },
  { id:'bague',     sec:'Service', nom:'Bagues de gobelet',          unite:'pack', decimal:true,
    variantes:['Petit','Moyen','Grand'] },
  { id:'gobeleteau',sec:'Service', nom:'Gobelets à eau',             unite:'pack', decimal:true },
  { id:'paille',    sec:'Service', nom:'Pailles',                    unite:'carton', decimal:true },
  { id:'creaspearl',sec:'Service', nom:'Creaspearls',                unite:'pack', decimal:true },
  /* « Wafers 5p 30 g » retiré : doublon des mini wafers La Cialdina (cialdi). */
  { id:'sucrecristal',sec:'Service', nom:'Sucre blond en bûchettes 4 g', unite:'pack', decimal:true },

  /* ==================== CAFÉ, CHOCOLAT, THÉ ==================== */
  { id:'capsule',   sec:'Café, chocolat, thé', nom:'Capsules à café', unite:'boîte', decimal:true,
    variantes:['Simple','Double','Déca'] },
  { id:'chocochaud',sec:'Café, chocolat, thé', nom:'Chocolat chaud',  unite:'boîte', decimal:true,
    variantes:['Noir','Lait','Noisette','Amande','Blanc','Caramel',
               'Aztèque','Orange cannelle','Gianduja','Coco','Panettone'] },
  { id:'tablette',  sec:'Café, chocolat, thé', nom:'Chocolat en poudre boisson 220 g', unite:'carton', decimal:true,
    variantes:['Noir','Lait','Noisette'] },
  { id:'the',       sec:'Café, chocolat, thé', nom:'Thés',            unite:'boîte', decimal:true,
    variantes:['Breakfast','Earl grey','Vert','Vert Yuanne','Rooibos',
               'Infusion pomme orange',
               /* Gamme officielle (formation 2026) : le manager retire ce
                  qu'il ne vend pas. */
               'Vert menthe','Rooibos fruits rouges','Verveine'] },

  /* ==================== BOISSONS ET FRAIS ==================== */
  { id:'boisson',   sec:'Boissons et frais', nom:'Boissons',          unite:'pack', decimal:true,
    variantes:['San Pellegrino','Evian 50 cl','Evian 1 L','Coca Cola','Coca zéro','Fusitea'] },
  /* Cafés glacés (formation 2026) : 70 g de glaçons par boisson, sacs gardés au −20. */
  { id:'glacons',   sec:'Boissons et frais', nom:'Sacs de glaçons',   unite:'sachet', decimal:true },
  { id:'lait',      sec:'Boissons et frais', nom:'Lait',              unite:'brique', decimal:false },
  { id:'creme',     sec:'Boissons et frais', nom:'Crème pour chantilly',unite:'brique', decimal:false },

  /* ==================== COULIS ET TOPPINGS ==================== */
  { id:'coulis',    sec:'Coulis et toppings', nom:'Coulis',           unite:'flacon', decimal:true,
    variantes:['Chocolat','Pistache','Caramel','Gianduja','Amarena'] },
  { id:'topping',   sec:'Coulis et toppings', nom:'Toppings sur glace',unite:'pot', decimal:true,
    variantes:['Pistache','Noisette','Caramel','Café'] },

  /* ==================== EMBALLAGES À EMPORTER ==================== */
  { id:'sackraft',  sec:'Emballages', nom:'Sacs kraft',               unite:'carton', decimal:true,
    variantes:['Petit','Grand'] },
  { id:'macaroncarton',sec:'Emballages', nom:'Cartons macarons',     unite:'carton', decimal:true,
    variantes:['Petit 2p','Moyen 4p'] },
  { id:'isobox',    sec:'Emballages', nom:'ISO box 12 macarons',      unite:'carton', decimal:true },
  { id:'isobac',    sec:'Emballages', nom:'ISO bacs',                 unite:'carton', decimal:true,
    variantes:['1100 ml','550 ml'] },
  { id:'papier',    sec:'Emballages', nom:'Rouleaux',                 unite:'rouleau', decimal:false,
    variantes:['Papier TPE','Papier caisse','Sopalin'] },

  /* ==================== ENTRETIEN ==================== */
  { id:'desinfectant',sec:'Entretien', nom:'Désinfectants',           unite:'flacon', decimal:true,
    variantes:['Bactalim','Moussana','Savon main','Produit sol','Produit à vitres'] },
  { id:'lavette',   sec:'Entretien', nom:'Lavettes',                  unite:'pack', decimal:true,
    variantes:['Rose','Jaune','Bleue','Verte'] },
  { id:'guillere',  sec:'Entretien', nom:'Guillère à glace',          unite:'pack', decimal:true },
  { id:'sacpoubelle',sec:'Entretien', nom:'Sacs poubelle',            unite:'rouleau', decimal:false },

  /* Achetés en 2026 (factures Chamonix) mais absents de la fiche : ajoutés à
     stock zéro, au conditionnement facturé. Un manager retire d'un « − » ce
     qu'il ne veut pas compter. */
  { id:'spatule',   sec:'Service', nom:'Spatules en bois 11 cm',     unite:'carton', decimal:true },
  { id:'cialdi',    sec:'Service', nom:'Mini wafers emballés (La Cialdina)', unite:'carton', decimal:true },
  /* Comptée à la boîte depuis le 17/11 (carton de 12 à 32 € : 2,67 € la boîte). */
  { id:'gaufrette', sec:'Service', nom:'Wafer al Gianduja (boîte de 50)', unite:'boîte', decimal:true },
  { id:'garniture', sec:'Coulis et toppings', nom:'Garnitures gaufres et crêpes', unite:'pot', decimal:true,
    /* « Sauce caramel 700 g » = le flacon « Coulis · Caramel » : comptée là. */
    variantes:['Sauce caramel 2 L','Chocolat de couverture 5 kg','Crème gianduja 5 kg',
               'Crème pistache 3 kg','Noisettes caramélisées 1 kg','Dulce de leche 1,2 kg'] },
  { id:'decor',     sec:'Coulis et toppings', nom:'Décors et crèmes glace', unite:'pot', decimal:true,
    variantes:['Cremino pistache 5,5 kg','Cremino noisette 5,5 kg','Amarena 3 kg',
               'Céréales chocolat 800 g','Chocolat en poudre 1 kg'] },
  { id:'filmiso',   sec:'Emballages', nom:'Films ISO bacs',             unite:'pack', decimal:true,
    variantes:['1100 ml','550 ml'] },
  { id:'bagueiso',  sec:'Emballages', nom:'Bagues ISO box',             unite:'pack', decimal:true },
  { id:'bouteille', sec:'Emballages', nom:'Bouteilles souples 473 ml',  unite:'unité', decimal:false },
  { id:'biscuit',   sec:'Biscuits', nom:'Biscuits italiens',            unite:'sachet', decimal:false,
    variantes:['Baci di Dama','Brutti e buoni'] },
  { id:'gaufrier',  sec:'Entretien', nom:'Entretien gaufrier et crêpière', unite:'unité', decimal:false,
    variantes:['Pierre abrasive crêpière','Brosse gaufrier'] }
];

/* Les produits surgelés — macarons, gianduiotti, crêpes, gaufres, cookies —
   sont en CHAMBRE FROIDE et se comptent dans l'onglet chambre froide, avec les
   glaces. Ils ne sont pas dans le catalogue du sec : les y mettre les faisait
   compter deux fois. Leurs déclinaisons vivent dans FAMILLES_PRODUIT. */

/* Sections dans l'ordre d'affichage, avec leur couleur. Le code couleur est
   celui de la fiche papier Amorino : les filles le connaissent déjà. */
const SEC_SECTIONS = [
  { id:'Cornets et pots',     couleur:'sable',   teinte:'#FDF3E3' },
  { id:'Service',             couleur:'rose',    teinte:'#FCE7F3' },
  { id:'Café, chocolat, thé', couleur:'corail',  teinte:'#FEE2E2' },
  { id:'Boissons et frais',   couleur:'ciel',    teinte:'#DBEAFE' },
  { id:'Coulis et toppings',  couleur:'lavande', teinte:'#EDE9FE' },
  { id:'Emballages',          couleur:'menthe',  teinte:'#D1FAE5' },
  { id:'Biscuits',            couleur:'sable',   teinte:'#FDF3E3' },
  { id:'Entretien',           couleur:'gris',    teinte:'#F1F5F9' }
];

/* Nombre de lignes réellement à compter, déclinaisons comprises. */
const SEC_LIGNES = INVENTAIRE_SEC.reduce(
  (n, r) => n + (r.variantes ? r.variantes.length : 1), 0);

/* Prix d'achat HT, par unité COMPTÉE, tirés des factures Amorino 2026
   (Chamonix). Clé = celle de l'inventaire : « sec|id|déclinaison » pour le sec,
   la famille pour la chambre froide, la taille en litres pour les bacs.
   Une référence absente n'a pas de prix : elle ne compte pas dans la valeur.
   Le manager les corrige dans Réglages › Catalogues (onglets Chambre froide et Sec). */
const PRIX_ACHAT = {
  glace: { 3: 22.52, 5: 36.44, 7: 51.01 },
  froid: {
    mac_classico: 5.77,   // carton 8×10 à 46,14 € → la boîte de 10
    mac_grandioso: 7.55,  // carton 4×6 à 30,20 € → la boîte de 6
    gianduiotto: 7.55,    // carton 15×12 à 113,22 € → la boîte de 12
    gaufre: 11.69,        // paquet de 24
    crepe: 3.26,          // carton 14×6 à 45,61 € → le paquet de 6
    cremini: 16.14,       // bac de 2,15 L
    mac_trad: 9.04,       // carton de 20 coffrets à 180,76 €
    cookie: 14.5,         // carton de 20
    cake: 53              // carton de 45 parts
  },
  sec: {
    'sec|cornet|Petit': 37.67, 'sec|cornet|Classique': 26.47, 'sec|cornet|Grand': 35.63,
    'sec|chococone|Petit': 29.73, 'sec|chococone|Classique': 34.07, 'sec|chococone|Grand': 28.16,
    'sec|cornetsg|': 15.75,
    'sec|conepapier|Petit': 55.35, 'sec|conepapier|Grand': 63.47,
    'sec|cuillere|': 70, 'sec|serviette|': 80.1, 'sec|barquette|': 63.48,
    'sec|gobelet|Expresso': 2.1, 'sec|gobelet|Petit': 2.83, 'sec|gobelet|Moyen': 3.85, 'sec|gobelet|Grand': 5.88,
    'sec|bague|Petit': 4.2, 'sec|bague|Moyen': 4.26, 'sec|bague|Grand': 4.26,
    'sec|paille|': 4.8,
    'sec|chocochaud|Noir': 12.5, 'sec|chocochaud|Lait': 12.5, 'sec|chocochaud|Noisette': 12.5,
    'sec|chocochaud|Amande': 12.5, 'sec|chocochaud|Blanc': 12.5, 'sec|chocochaud|Caramel': 12.5,
    'sec|chocochaud|Aztèque': 12.5, 'sec|chocochaud|Orange cannelle': 12.5, 'sec|chocochaud|Gianduja': 12.5,
    'sec|chocochaud|Coco': 12.5, 'sec|chocochaud|Panettone': 12.5,
    'sec|tablette|Noir': 106.7, 'sec|tablette|Lait': 106.7,
    'sec|the|Breakfast': 15, 'sec|the|Vert': 15, 'sec|the|Vert Yuanne': 15,
    'sec|topping|Pistache': 13.7, 'sec|topping|Caramel': 4.01, 'sec|topping|Café': 20,
    'sec|macaroncarton|Petit 2p': 20.1, 'sec|macaroncarton|Moyen 4p': 10.87,
    'sec|isobac|1100 ml': 69.6, 'sec|isobac|550 ml': 53,
    'sec|lavette|Rose': 7.05, 'sec|lavette|Jaune': 7.05, 'sec|lavette|Bleue': 7.05, 'sec|lavette|Verte': 8.65,
    'sec|topping|Noisette': 1.15,   // sachet de 150 g (carton 20 × 150 g à 23 €)
    'sec|spatule|': 3.89, 'sec|cialdi|': 14.5, 'sec|gaufrette|': 2.67,
    'sec|garniture|Sauce caramel 2 L': 17, 'sec|coulis|Caramel': 4.96,   // flacon 700 g (TOPCARAMS, 6 × 700 g à 29,75 €)
    'sec|garniture|Chocolat de couverture 5 kg': 38.75, 'sec|garniture|Crème gianduja 5 kg': 32,
    'sec|garniture|Crème pistache 3 kg': 38.1, 'sec|garniture|Noisettes caramélisées 1 kg': 13.15,
    'sec|garniture|Dulce de leche 1,2 kg': 8.9,
    'sec|decor|Cremino pistache 5,5 kg': 63.34, 'sec|decor|Cremino noisette 5,5 kg': 63.34,
    'sec|decor|Amarena 3 kg': 13.89, 'sec|decor|Céréales chocolat 800 g': 16.88,
    'sec|decor|Chocolat en poudre 1 kg': 16.36,
    'sec|filmiso|1100 ml': 3, 'sec|filmiso|550 ml': 2, 'sec|bagueiso|': 14, 'sec|bouteille|': 4.85,
    'sec|biscuit|Baci di Dama': 3.9, 'sec|biscuit|Brutti e buoni': 3.8,
    /* Pots : prix d'une RAMETTE, l'unité comptée. Petit et Classique :
       carton de 8 ramettes de 250 (98,96 € et 103,35 €). Grand : carton de
       1 400 = 7 ramettes de 200 (85,02 €). Géant (Grandissimo) : ramette de
       160 à 15,02 €. À partager : 17,26 € (prix vu en boutique le 16/11).
       Waffle stick : 150 coupes à 17,26 €. */
    'sec|pot|Petit': 12.37, 'sec|pot|Classique': 12.92, 'sec|pot|Grand': 12.15,
    'sec|pot|Géant': 15.02, 'sec|pot|À partager': 17.26, 'sec|pot|Waffle stick': 17.26,
    'sec|gaufrier|Pierre abrasive crêpière': 22.6, 'sec|gaufrier|Brosse gaufrier': 15
  }
};

/* Écart du sec : les produits où une vente en caisse consomme une pièce.
   « cles » : lignes de l'inventaire du sec, additionnées ; « pieces » : pièces
   dans une unité comptée (modifiable à l'écran) ; « caisse » : libellés de
   l'export de caisse (en majuscules, sans accent) qui consomment une pièce.
   Le reste du sec (serviettes, cuillères…) n'a pas d'écart : on n'en suit
   que la valeur. Ce calcul est À PART de l'écart glaces, qu'il ne touche pas. */
const ECART_SEC = [
  { id:'cornet_p',  nom:'Cornet petit',      cles:['sec|cornet|Petit'],        pieces:432,  caisse:'^CORNET (ENFANT|PETIT)' },
  { id:'cornet_c',  nom:'Cornet classique',  cles:['sec|cornet|Classique'],    pieces:275,  caisse:'^CORNET CLASSI' },
  { id:'cornet_g',  nom:'Cornet grand',      cles:['sec|cornet|Grand'],        pieces:256,  caisse:'^CORNET GRAND' },
  { id:'choco_p',   nom:'Choco-cône petit',  cles:['sec|chococone|Petit'],     pieces:225,  caisse:'^CHOCO ?CONE (ENFANT|PETIT)' },
  { id:'choco_c',   nom:'Choco-cône classique', cles:['sec|chococone|Classique'], pieces:175, caisse:'^CHOCO ?CONE CLASSI' },
  { id:'choco_g',   nom:'Choco-cône grand',  cles:['sec|chococone|Grand'],     pieces:128,  caisse:'^CHOCO ?CONE GRAND' },
  /* Pièces par ramette inconnues : à saisir à l'écran. */
  { id:'pot_p',     nom:'Pot petit',         cles:['sec|pot|Petit'],           pieces:null, caisse:'^POT (ENFANT|PETIT)' },
  { id:'pot_c',     nom:'Pot classique',     cles:['sec|pot|Classique'],       pieces:null, caisse:'^POT CLASSI' },
  { id:'pot_g',     nom:'Pot grand',         cles:['sec|pot|Grand'],           pieces:null, caisse:'^POT GRAND' },
  { id:'pot_x',     nom:'Pot géant',         cles:['sec|pot|Géant'],           pieces:null, caisse:'^POT GEANT' },
  { id:'pot_a',     nom:'Pot à partager',    cles:['sec|pot|À partager'],      pieces:null, caisse:'^POT (A )?PARTAG' },
  { id:'chocochaud',nom:'Chocolat chaud (sachets)',
    cles:['Noir','Lait','Noisette','Amande','Blanc','Caramel','Aztèque','Orange cannelle',
          'Gianduja','Coco','Panettone'].map(v => 'sec|chocochaud|' + v),
    pieces:15, caisse:'^CHOCO(LAT)? CHAUD' }
];

/* Ce que contient une unité comptée, lu sur les factures Amorino 2026 et
   en réserve. Affiché sous le nom pendant l'inventaire : « 1 carton =
   432 cornets ». Clé « sec|id|déclinaison », ou « sec|id| » pour toutes les
   déclinaisons. */
const CONTENU_SEC = {
  'sec|cornet|Petit': '1 carton = 432 cornets', 'sec|cornet|Classique': '1 carton = 275 cornets',
  'sec|cornet|Grand': '1 carton = 256 cornets',
  'sec|chococone|Petit': '1 carton = 225', 'sec|chococone|Classique': '1 carton = 175', 'sec|chococone|Grand': '1 carton = 128',
  'sec|cornetsg|': '1 carton = 25 cornets',
  'sec|conepapier|Petit': '1 carton = 3 000 cônes', 'sec|conepapier|Grand': '1 carton = 2 800 cônes',
  'sec|pot|Petit': '1 ramette = 250 pots · carton de 8 ramettes', 'sec|pot|Classique': '1 ramette = 250 pots · carton de 8 ramettes',
  'sec|pot|Grand': '1 ramette = 200 pots · carton de 7 ramettes', 'sec|pot|Géant': '1 ramette = 160 pots (Grandissimo)',
  'sec|pot|Waffle stick': '1 ramette = 150 coupes Waffle stick (le « waffle carré »)',
  'sec|cuillere|': '1 carton = 3 600 cuillères',
  'sec|serviette|': '24×24 : 6 000 · 25×25 : 3 600 · 30×30 : 3 200 par carton',
  'sec|barquette|': '1 carton = 330 barquettes (210 en kraft)',
  'sec|gobelet|': '1 pack = 50 gobelets', 'sec|bague|': '1 pack = 100 bagues',
  'sec|paille|': '1 carton = 250 pailles', 'sec|spatule|': '1 carton = 1 000 spatules',
  'sec|isobac|': '1 carton = 100 bacs', 'sec|filmiso|': '1 pack = 100 films', 'sec|bagueiso|': '1 pack = 100 bagues',
  'sec|macaroncarton|Petit 2p': '1 carton = 200 boîtes', 'sec|macaroncarton|Moyen 4p': '1 carton = 100 boîtes',
  'sec|sackraft|Grand': '1 carton = 200 sacs',
  'sec|lavette|': '1 pack = 25 lavettes',
  'sec|chocochaud|': '1 boîte = 15 sachets', 'sec|tablette|': '1 carton = 25 sachets de 220 g',
  'sec|cialdi|': '1 carton = 400 mini wafers', 'sec|gaufrette|': '1 boîte = 50 mini gaufrettes · carton de 12 boîtes',
  'sec|biscuit|Baci di Dama': 'carton de 20 sachets de 120 g', 'sec|biscuit|Brutti e buoni': 'carton de 8 sachets de 120 g',
  'sec|topping|Noisette': 'carton de 20 sachets de 150 g', 'sec|decor|Amarena 3 kg': 'carton de 6 boîtes de 3 kg',
  'sec|sucrecristal|': '1 pack = 1 000 bûchettes de 4 g'
};
const contenuSec = c => CONTENU_SEC[c] || CONTENU_SEC[String(c).split('|').slice(0, 2).join('|') + '|'] || '';

/* Références Amorino des bons de livraison → ligne du sec. Sert à la
   réception : une ligne « COP16BN 1 » entre directement au stock du sec,
   sans rien deviner. « cles » : la première qui existe dans le catalogue de
   la boutique (un manager a pu renommer une déclinaison). « par » : combien
   d'unités comptées fait une unité du bon (COP16BN = carton de 8 ramettes).
   Tarif « Articles publiés avec prix standard », novembre 2026. Une
   référence absente d'ici est demandée au manager à la confirmation, puis
   retenue pour les bons suivants. Les prix ne sont jamais touchés. */
const CODES_AMORINO = {
  CORNP: { cles:['sec|cornet|Petit'] }, CORNM1: { cles:['sec|cornet|Classique'] }, CORNG: { cles:['sec|cornet|Grand'] },
  CORNPCHOC: { cles:['sec|chococone|Petit'] }, CORNMCHOC: { cles:['sec|chococone|Classique'] }, CORNGCHOC: { cles:['sec|chococone|Grand'] },
  CORNMSG: { cles:['sec|cornetsg|'] }, CONE35: { cles:['sec|conepapier|Petit'] }, CONE44: { cles:['sec|conepapier|Grand'] },
  COP16BN: { cles:['sec|pot|Petit'], par:8 }, COP10MGN: { cles:['sec|pot|Grand'], par:7 },
  COPM2NB: { cles:['sec|pot|Géant'] }, COPM4NB: { cles:['sec|pot|Waffle stick'] },
  COUVP: { cles:['sec|m_couverclecoupe_a17|Petit'] }, COUVM: { cles:['sec|m_couverclecoupe_a17|Classique'] },
  COUVG: { cles:['sec|m_couverclecoupe_a17|Grand'] }, COUVGT: { cles:['sec|m_couverclecoupe_a17|Géant'] },
  COUVM4: { cles:['sec|m_couverclecoupe_a17|Waffle stick'] }, COUVASS_GAU: { cles:['sec|m_couvercleassiet_a17|'] },
  COUVC8OZV2: { cles:['sec|m_couverclesgobelet_3afy|Petit', 'sec|couvercle|Petit'] },
  'COUVC12/16OZV2': { cles:['sec|m_couverclesgobelet_3afy|Grand', 'sec|couvercle|Grand'] },
  COUVDOME90: { cles:['sec|m_couverclesgobelet_3afy|Dôme Ø 90 mm'] },
  KNIFE_BB: { cles:['sec|couvert|Couteau'] }, FORK_BB: { cles:['sec|couvert|Fourchette'] },
  CUILLEREGO_BB: { cles:['sec|couvert|Cuillère'] }, CUILLEREP_BOIS3: { cles:['sec|m_cuillereboisemb_a17|'] },
  SPOONI: { cles:['sec|cuillere|'] }, SERV24: { cles:['sec|serviette|'] }, ASSGAU: { cles:['sec|barquette|'] },
  GOBSP4: { cles:['sec|gobelet|Expresso'] }, GOBSP8: { cles:['sec|gobelet|Petit'] },
  GOBSP12: { cles:['sec|gobelet|Moyen'] }, GOBSP15: { cles:['sec|gobelet|Grand'] },
  BGOBBP: { cles:['sec|bague|Petit'] }, BGOBBG: { cles:['sec|bague|Grand'] },
  PAILLE: { cles:['sec|paille|'] }, PAILLE_E: { cles:['sec|m_pailleemballee_a17|'] },
  PORTE2GOB: { cles:['sec|m_porte2gobelets_a17|'] }, SPATB11: { cles:['sec|spatule|'] },
  SUCREBR: { cles:['sec|sucrecristal|'] }, SUCREB: { cles:['sec|m_sucreblanc_a17|'] }, SUGARG: { cles:['sec|m_sucreglace_a17|'] },
  CIALDI: { cles:['sec|cialdi|'] }, WAFERN: { cles:['sec|gaufrette|'], par:12 },
  CHOCOLATTE: { cles:['sec|tablette|Lait'] }, CHOCOLATF: { cles:['sec|tablette|Noir'] },
  CHOCFOND: { cles:['sec|chocochaud|Noir'] }, CHOCMILK: { cles:['sec|chocochaud|Lait'] },
  CHOCNOCC: { cles:['sec|chocochaud|Noisette'] }, CHOCMAND: { cles:['sec|chocochaud|Amande'] },
  CHOCBIANCA: { cles:['sec|chocochaud|Blanc'] }, CHOCCARAM: { cles:['sec|chocochaud|Caramel'] },
  CHOCXOCOATL: { cles:['sec|chocochaud|Aztèque'] }, CHOCARANC: { cles:['sec|chocochaud|Orange cannelle'] },
  CHOCGIAND: { cles:['sec|chocochaud|Gianduja'] }, CHOCCOCCO: { cles:['sec|chocochaud|Coco'] },
  CHOCPANET: { cles:['sec|chocochaud|Panettone'] },
  TEABREAKB50N: { cles:['sec|the|Breakfast'] }, TEAEARLB50N: { cles:['sec|the|Earl grey'] },
  TEAROOIBOSB50N: { cles:['sec|the|Rooibos'] }, TEAINFUB50N: { cles:['sec|the|Infusion pomme orange'] },
  TEAYUNB50N: { cles:['sec|the|Vert Yuanne'] }, THEMATCHAP3: { cles:['sec|m_matcha_a17|'] },
  TOPCARAM: { cles:['sec|coulis|Sauce caramel', 'sec|garniture|Sauce caramel 2 L'] },
  TOPCHOCG2: { cles:['sec|coulis|Chocolat de couverture', 'sec|garniture|Chocolat de couverture 5 kg'] },
  TOPNOCCIO: { cles:['sec|coulis|Crème gianduja', 'sec|garniture|Crème gianduja 5 kg'] },
  TOPPISTAC: { cles:['sec|coulis|Crème pistache', 'sec|garniture|Crème pistache 3 kg'] },
  TOPNOISC: { cles:['sec|coulis|Noisettes caramélisées', 'sec|garniture|Noisettes caramélisées 1 kg'] },
  TOPDULCE: { cles:['sec|coulis|Dulce de leche', 'sec|garniture|Dulce de leche 1,2 kg'] },
  TOPPISTA500: { cles:['sec|topping|Pistache'] }, CARAMP: { cles:['sec|topping|Caramel'] },
  TOPCAFE3: { cles:['sec|topping|Café'] },
  TOPCREMINOLP: { cles:['sec|decor|Cremino pistache 5,5 kg'] }, TOPCREMINOLV: { cles:['sec|decor|Cremino noisette 5,5 kg'] },
  TOPAMARENA: { cles:['sec|decor|Amarena 3 kg'], par:6 }, TOPCRUNCH: { cles:['sec|decor|Céréales chocolat 800 g'], par:4 },
  TOPTIRA: { cles:['sec|decor|Chocolat en poudre 1 kg'] },
  'BAG1-2': { cles:['sec|sackraft|Petit'] }, 'BAG2-2': { cles:['sec|sackraft|Grand'] },
  'BAGTA1-3': { cles:['sec|m_sacslivraison_a17|Petit'] }, 'BAGTA2-3': { cles:['sec|m_sacslivraison_a17|Grand'] },
  SACISO1: { cles:['sec|m_sacsisothermes_a17|Petit'] }, SACISO2: { cles:['sec|m_sacsisothermes_a17|Grand'] },
  ADHSAC_VL: { cles:['sec|m_adhesifsac_a17|'] }, GMACISO1: { cles:['sec|m_gaineisomac_a17|'] },
  SEPGIAND: { cles:['sec|m_separateurgian_a17|'] }, GLACIERE_AMO: { cles:['sec|m_glaciere_a17|'] },
  MACBOX2N: { cles:['sec|macaroncarton|Petit 2p'] }, MAC_ISO1: { cles:['sec|isobox|'] },
  UNIGEL1000N2: { cles:['sec|isobac|1100 ml'] }, UNIGEL500N: { cles:['sec|isobac|550 ml'] },
  FILM_1100: { cles:['sec|filmiso|1100 ml'] }, FILM_550: { cles:['sec|filmiso|550 ml'] }, GUNI: { cles:['sec|bagueiso|'] },
  'FFO-001': { cles:['sec|m_bouteillesautres_a17|355 ml'] }, 'FFO-002': { cles:['sec|bouteille|'] },
  'FFO-003': { cles:['sec|m_bouteillesautres_a17|592 ml'] },
  'FFO-011': { cles:['sec|m_membranes_a17|Small (verte)'] }, 'FFO-012': { cles:['sec|m_membranes_a17|Medium (jaune)'] },
  'FFO-013': { cles:['sec|m_membranes_a17|Large (bleue)'] },
  POCHETTE1: { cles:['sec|m_pochettekraft_a17|Petite 11×21'] }, POCHETTE2: { cles:['sec|m_pochettekraft_a17|Grande 15×27'] },
  P_PANET: { cles:['sec|m_papierpanettone_a17|'] }, FICELLE: { cles:['sec|m_ficellejute_a17|'] },
  '004285': { cles:['sec|lavette|Bleue'] }, '111063': { cles:['sec|lavette|Jaune'] },
  '111064': { cles:['sec|lavette|Rose'] }, '111065': { cles:['sec|lavette|Verte'] },
  R771127: { cles:['sec|desinfectant|Bactalim'] },
  BACI: { cles:['sec|biscuit|Baci di Dama'], par:20 }, B_BRUTTI: { cles:['sec|biscuit|Brutti e buoni'], par:8 },
  CANTUCCI: { cles:['sec|biscuit|Cantucci'], par:20 },
  APA1: { cles:['sec|gaufrier|Pierre abrasive crêpière'] }, BROSSE5: { cles:['sec|gaufrier|Brosse gaufrier'] },
  ATE1: { cles:['sec|gaufrier|Tampon Clean+'] }, ATE2: { cles:['sec|gaufrier|Recharges Clean+ (15)'] }
};
/* Référence lue sur le bon (« COP16BN », « cop16bn ») → entrée ci-dessus. */
function codeAmorino(ref) {
  const k = String(ref || '').toUpperCase().replace(/\s+/g, '');
  return CODES_AMORINO[k] || null;
}


/* Fiches produit du sec : le « ? » à côté d'une ligne de l'inventaire.
   Le nom du catalogue n'est pas celui de l'étiquette (« Crème gianduja 5 kg »
   est un seau marqué « Pasta Nocciolata ») : l'équipe ne trouvait pas la
   ligne. Photo prise en réserve, nom lu sur l'étiquette, code Amorino des
   factures, et comment compter. Clé = celle de l'inventaire. */
const INFO_PRODUITS = {
  'sec|sucrecristal|': { photo: 'produits/sucre-buchettes.jpg', etiquette: 'Sucre blond bio en bûchettes, 1000 × 4 g', code: 'SUCREBR',
    compter: 'Un carton entier = 1 pack. Un carton entamé à moitié = 0,5.' },
  'sec|topping|Caramel': { photo: 'produits/eclats-caramel.jpg', etiquette: 'Éclats de caramel (Caramel flakes), pot de 500 g', code: 'CARAMP',
    compter: 'Un pot = 1.' },
  'sec|topping|Pistache': { photo: 'produits/pistaches-500g.jpg', etiquette: 'Pistaches concassées (Chopped pistachio kernels), sachet de 500 g', code: 'TOPPISTA500',
    compter: 'Un sachet = 1.' },
  'sec|topping|Noisette': { photo: 'produits/noisettes-150g.jpg', etiquette: 'Noisettes torréfiées (Roasted hazelnuts), sachet de 150 g, carton de 20', code: 'TOPNOIS150',
    compter: 'Un sachet = 1. Un carton plein = 20.' },
  'sec|cialdi|': { photo: 'produits/cialdina.jpg', etiquette: 'La Cialdina, mini wafers emballés un par un, carton de 2 kg (400 pièces)', code: 'CIALDI',
    compter: 'Un carton = 1. Un sac à moitié plein = 0,5.' },
  'sec|gaufrette|': { photo: 'produits/wafer-gianduja.jpg', etiquette: 'Wafer al Gianduja, boîte de 50 mini gaufrettes, carton de 12 boîtes', code: 'WAFERN',
    compter: 'À la boîte depuis le 17/11 : une boîte = 1, un carton fermé = 12.' },
  'sec|garniture|Crème pistache 3 kg': { photo: 'produits/chococream-pistache.jpg', etiquette: 'Chococream Pistacchio 15 %, seau de 3 kg', code: 'TOPPISTAC',
    compter: 'Un seau = 1.' },
  'sec|coulis|Caramel': { etiquette: 'Sauce caramel beurre salé, flacon de 700 g (carton de 6)', code: 'TOPCARAMS (FTP074)',
    compter: 'Un flacon = 1. Ce n’est pas le bidon de 2,4 kg, compté dans Garnitures.' },
  'sec|garniture|Sauce caramel 2 L': { photo: 'produits/caramel-guerande.jpg', etiquette: 'Caramel au beurre salé de Guérande, bidon de 2,4 kg', code: 'TOPCARAM (CB76S)',
    compter: 'Un bidon = 1.' },
  'sec|garniture|Chocolat de couverture 5 kg': { photo: 'produits/crema-fondente.jpg', etiquette: 'Crema Fondente 18 (Irca), seau de 5 kg', code: 'TOPCHOCG2',
    compter: 'Un seau = 1.' },
  'sec|garniture|Crème gianduja 5 kg': { photo: 'produits/pasta-nocciolata.jpg', etiquette: 'Pasta Nocciolata (Irca), seau de 5 kg', code: 'TOPNOCCIO',
    compter: 'Un seau = 1.' },
  'sec|decor|Cremino pistache 5,5 kg': { photo: 'produits/cremino-pistache.jpg', etiquette: 'Cremino Pistachio « TOPCREMINOLP », seau de 5,5 kg', code: 'TOPCREMINOLP',
    compter: 'Un seau = 1.' },
  'sec|decor|Amarena 3 kg': { photo: 'produits/amarena.jpg', etiquette: 'Variegato Amarena « Amorino », boîte de 3 kg', code: 'TOPAMARENA',
    compter: 'Une boîte = 1.' },
  'sec|biscuit|Baci di Dama': { photo: 'produits/baci-di-dama.jpg', etiquette: 'Biscuits sablés fourrés chocolat et noisette (Baci di Dama)', code: 'BACI',
    compter: 'Une boîte ou un sachet = 1.' },
  'sec|biscuit|Brutti e buoni': { photo: 'produits/brutti-e-buoni.jpg', etiquette: 'Brutti e Buoni, sachet de 120 g', code: 'B_BRUTTI',
    compter: 'Un sachet = 1.' }
};

const MOTIFS_PERTE = [
  { id: 'perime',    label: 'Périmé',    icone: '📅', mots: ['périm','perim','dlc','date','dépassé'] },
  { id: 'casse',     label: 'Cassé',     icone: '💥', mots: ['cass','tomb','renvers','brisé'] },
  { id: 'erreur',    label: 'Erreur',    icone: '↩️', mots: ['erreur','trompé','trompe','mauvais'] },
  { id: 'formation', label: 'Formation', icone: '🎓', mots: ['formation','apprenti','essai','test'] }
];

/* Pertes d'une glace servie (pot, cornet, crêpe, dessert) : le cas le plus
   courant au comptoir. Grammages de glace du classeur des écarts, les mêmes
   que l'import de caisse (GRAMMAGES_NOMS, app.js) : une perte retire du stock
   exactement ce qu'une vente du même produit aurait retiré.
   « boules » : repère de l'équipe (taille 1 à 5), le grammage fait foi.
   grammes:null → grammage saisi (dessert : entremets, coupe, brioche…). */
const PERTES_SERVIES = [
  { id:'pot', label:'Pot', icone:'🥤', tailles:[
    { id:'enfant', label:'Enfant', boules:1, g:81 },  { id:'petit', label:'Petit', boules:2, g:133 },
    { id:'classique', label:'Classique', boules:3, g:163 }, { id:'grand', label:'Grand', boules:4, g:221 },
    { id:'geant', label:'Géant', boules:5, g:275 } ] },
  { id:'cornet', label:'Cornet', icone:'🍦', tailles:[
    { id:'enfant', label:'Enfant', boules:1, g:69 },  { id:'petit', label:'Petit', boules:2, g:114 },
    { id:'classique', label:'Classique', boules:3, g:153 }, { id:'grand', label:'Grand', boules:4, g:224 } ] },
  { id:'chococone', label:'Choco-cône', icone:'🍫', tailles:[
    { id:'enfant', label:'Enfant', boules:1, g:67 },  { id:'petit', label:'Petit', boules:2, g:112 },
    { id:'classique', label:'Classique', boules:3, g:149 }, { id:'grand', label:'Grand', boules:4, g:208 } ] },
  { id:'crepe', label:'Crêpe / gaufre', icone:'🥞', tailles:[
    { id:'trad', label:'Traditionnelle', boules:1, g:50 }, { id:'delicieuse', label:'Délicieuse', boules:2, g:100 },
    { id:'parfaite', label:'Parfaite', boules:3, g:150 } ] },
  { id:'dessert', label:'Dessert glacé', icone:'🍰', grammes:null, defautG:160 }
];

/* -----------------------------------------------------------------------------
   12. DICTÉE VOCALE
   -------------------------------------------------------------------------- */
const VOIX = {
  langue: 'fr-FR',
  resultatsIntermediaires: false,
  dureeMaxMs: 8000,
  exemples: [
    'J’ai jeté 2 bacs de vanille',
    'Trois bacs de pistache cinq litres périmés',
    'Un bidon de chantilly cassé'
  ],
  chiffres: {
    un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
    dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
    vingt: 20, trente: 30, quarante: 40, cinquante: 50
  },
  unites: [
    { re: /bacs?/i,        id: 'bac' },
    { re: /litres?|\bl\b/i, id: 'litre' },
    { re: /bidons?/i,      id: 'bidon' },
    { re: /pots?/i,        id: 'pot' },
    { re: /biberons?/i,    id: 'biberon' }
  ],
  confirmationObligatoire: true       // rien n'est enregistré sans relecture
};

/* -----------------------------------------------------------------------------
   13. SCANNER — simulation, en attendant l'OCR réel
   Tout résultat est marqué comme fictif et doit être confirmé à l'écran.
   -------------------------------------------------------------------------- */
const SCANNER = {
  simulation: true,
  banniere: 'Mode démonstration : valeurs fictives, vérifiez sur l’étiquette',
  delaiSimuleMs: 900,
  types: {
    etiquette: {
      titre: 'Scanner l’étiquette',
      champs: ['lot', 'date_ouverture'],
      confianceSimulee: 0.82
    },
    bl: {
      titre: 'Scanner le bon de livraison',
      champs: ['fournisseur', 'numero', 'date', 'lignes'],
      confianceSimulee: 0.76,
      exempleLignes: [
        { ref: '$AMARENA25',   parfum: 'Amarena',              bacs: 12, taille: 5 },
        { ref: '$PISTACHE25',  parfum: 'Pistache',             bacs: 18, taille: 5 },
        { ref: '$VANILLE25',   parfum: 'Vanille',              bacs: 24, taille: 5 },
        { ref: '$CHOCONOIR25', parfum: 'Chocolat noir',        bacs: 16, taille: 5 },
        { ref: '$FRAISE25',    parfum: 'Fraise',               bacs: 14, taille: 4 },
        { ref: '$CITRON25',    parfum: 'Citron bio',           bacs: 12, taille: 4 },
        { ref: '$STRACCIA25',  parfum: 'Stracciatella',        bacs: 20, taille: 5 },
        { ref: '$CARAMEL25',   parfum: 'Caramel au beurre salé', bacs: 15, taille: 5 },
        { ref: '$NOISETTE25',  parfum: 'Noisette',             bacs: 13, taille: 5 },
        { ref: '$MANGUE25',    parfum: 'Mangue',               bacs: 11, taille: 4 },
        { ref: '$TIRAMISU25',  parfum: 'Tiramisu',             bacs: 10, taille: 5 },
        { ref: '$YOGURT25',    parfum: 'Yogurt',               bacs: 11, taille: 5 }
      ],
      totalBacsAttendu: 176
    }
  }
};

/* -----------------------------------------------------------------------------
   14. PÉRIODES — clôture dynamique
   Le manager peut fermer une période avant son terme naturel et définir
   lui-même la fenêtre suivante. Tout le calcul d'écart suit cette fenêtre.
   -------------------------------------------------------------------------- */
const PERIODES = {
  types: [
    { id: 'semaine',      label: 'Semaine',      jours: 7 },
    { id: 'quinzaine',    label: 'Quinzaine',    jours: 14 },
    { id: 'mois',         label: 'Mois',         jours: null },
    { id: 'trimestre',    label: 'Trimestre',    jours: null },
    { id: 'personnalise', label: 'Dates personnalisées', jours: null }
  ],
  parDefaut: 'semaine',
  cloturAnticipeeAutorisee: true,
  /* Conditions avant clôture. Le manager peut forcer, avec motif. Celles
     marquées pourEcart ne servent qu'à l'écart : elles n'empêchent pas de
     terminer la période, le manager choisit à la clôture s'il calcule l'écart. */
  blocages: [
    { id: 'temp',      label: 'Relevés de température incomplets', forcable: true },
    { id: 'nettoyage', label: 'Journée sans aucun nettoyage validé', forcable: true },
    { id: 'caisse',    label: 'Feuille de caisse manquante',        forcable: true },
    { id: 'inv_glace', label: 'Inventaire glace non validé',        forcable: false, pourEcart: true },
    { id: 'inv_sec',   label: 'Inventaire sec non validé',          forcable: true },
    { id: 'achats',    label: 'Achats de la période non saisis',    forcable: false, pourEcart: true }
  ],
  forcageMotifObligatoire: true,
  /* La nouvelle période démarre le lendemain de la clôture, sans trou */
  enchainementSansTrou: true,
  inventaireObligatoireALaCloture: true
};

/* -----------------------------------------------------------------------------
   15. SEUILS ET ALERTES
   -------------------------------------------------------------------------- */
const SEUILS = {
  ecartGlacePct:       3,        // fourchette visée, en pourcentage
  ecartGlaceAlertePct: 6,
  caisseJourEur:       10,
  caisseCumulEur:      50,
  /* Écart entre le fond compté le matin et celui laissé la veille. En deçà,
     c'est une monnaie mal rendue ; à partir de là, ça se signale. */
  ecartFondEur:        5,
  joursSansNettoyage:  2,
  tempCritiquesTolerees: 0,
  stockBasUnites:      2
};

/* Détecteur de tendances — analyse locale, sans appel externe */
const FRAUDE = {
  actif: true,
  simulation: true,
  fenetreJours: 60,
  minOccurrences: 3,
  regles: [
    { id: 'jour_semaine',   label: 'Manques de caisse récurrents un même jour de semaine' },
    { id: 'meme_personne',  label: 'Écarts concentrés sur une même session' },
    { id: 'annulations',    label: 'Commandes annulées répétées sur un créneau' },
    { id: 'ecart_glace',    label: 'Écart de glace supérieur à la fourchette plusieurs périodes de suite' },
    { id: 'pertes_pics',    label: 'Pertes déclarées anormalement élevées en fin de période' }
  ],
  avertissement: 'Ces tendances sont des signaux statistiques, jamais une accusation. Elles se vérifient sur le terrain.'
};

/* -----------------------------------------------------------------------------
   16. MÉTÉO — widget préparé pour une API
   -------------------------------------------------------------------------- */
const METEO = {
  actif: true,
  ville: 'Chamonix-Mont-Blanc',
  lat: 45.9237,
  lon: 6.8694,
  fournisseur: 'open-meteo',
  endpoint: 'https://api.open-meteo.com/v1/forecast',
  parametres: { current: 'temperature_2m,weather_code', daily: 'temperature_2m_max,precipitation_probability_max', timezone: 'Europe/Paris' },
  rafraichissementMin: 30,
  /* Sans réseau, on affiche la dernière valeur connue */
  cacheHeures: 6,
  /* Corrélation utile : température extérieure et volume de vente */
  correlationVentes: true,
  codes: {
    0: { l: 'Ciel dégagé', i: '☀️' },  1: { l: 'Peu nuageux', i: '🌤️' },
    2: { l: 'Nuageux', i: '⛅' },       3: { l: 'Couvert', i: '☁️' },
    45:{ l: 'Brouillard', i: '🌫️' },   61:{ l: 'Pluie', i: '🌧️' },
    71:{ l: 'Neige', i: '🌨️' },        95:{ l: 'Orage', i: '⛈️' }
  }
};

/* -----------------------------------------------------------------------------
   17. NAVIGATION — barre du bas, pouce accessible
   Cinq entrées maximum par rôle : au-delà, la barre devient illisible en rush.
   -------------------------------------------------------------------------- */
/* Familles de produits pour la traçabilité : la liste des 22 parfums était
   trop longue à l'écran. On classe d'abord par famille, le parfum ne sert
   qu'aux glaces. */
/* L'unité compte autant que le libellé : sans elle, l'écran annonçait
   « Gaufre · 6 bacs ». Une gaufre n'est pas un bac, et mélanger les deux dans un
   total fausse la moyenne — on obtenait 2,9 litres par bac, soit moins que le
   plus petit format existant. */
const FAMILLES_PRODUIT = [
  { id:'glace',        libelle:'Glace',              parfums:true,  dlc:'gelato',
    unite:'bac',    unites:'bacs' },
  { id:'mac_classico', libelle:'Macarons Classico',  parfums:true,  dlc:'macaron_gelato',
    unite:'boîte',  unites:'boîtes',
    saveurs:['Cioccolato Amorino','Pistacchio','Vaniglia','Caramello','Lampone',
             'Tiramisù','Fior di latte & coulis exotique','Litchi framboise rose',
             'Cacahuète','Mangue','Noisette','Cheesecake myrtilles'] },
  { id:'mac_grandioso',libelle:'Macarons Grandioso', parfums:true,  dlc:'macaron_gelato',
    unite:'boîte',  unites:'boîtes',
    saveurs:['Cioccolato','Pistacchio','Vaniglia','Lampone'] },
  { id:'gianduiotto',  libelle:'Gianduiotto',        parfums:true,  dlc:'gianduiotto',
    unite:'boîte',  unites:'boîtes',
    saveurs:['Noir & chocolat','Lait & noisette','Blanc & pistache'] },
  { id:'gaufre',       libelle:'Gaufre',             parfums:false, dlc:'gaufre',
    unite:'paquet', unites:'paquets' },
  { id:'crepe',        libelle:'Crêpe',              parfums:false, dlc:'crepe_negatif',
    unite:'paquet', unites:'paquets' },
  /* Achetés en 2026 (factures Chamonix), ajoutés à stock zéro. */
  /* Cremini : bac spécial Amorino de 2,15 L. Famille à part, comptée en bacs
     sans litrage : elle ne change rien au calcul des écarts glaces, qui reste
     celui du classeur Excel (bacs de 3, 5 et 7 L). */
  { id:'cremini',      libelle:'Cremini 2,15 L',     parfums:true,  dlc:'gelato',
    unite:'bac',    unites:'bacs', saveurs:['Fleur de lait','Noisette'] },
  { id:'mac_trad',     libelle:'Coffrets 12 macarons traditionnels', parfums:false, dlc:'macaron_traditionnel',
    unite:'coffret', unites:'coffrets' },
  { id:'cookie',       libelle:'Cookies',            parfums:false, dlc:'cookie',
    unite:'carton', unites:'cartons' },
  { id:'cake',         libelle:'Cakes',              parfums:true,  dlc:'cake',
    unite:'carton', unites:'cartons', saveurs:['Amande citron','Chocolat','Noisette'] },
  /* Ajoutés le 12/12/2026 depuis la formation officielle : l'appli doit
     avoir toute la gamme, chaque manager retire ce qu'il ne vend pas
     (Réglages › Catalogues › Chambre froide). Pas de prix d'achat connu :
     le manager le saisit. */
  { id:'tarte',        libelle:'Tartes (10 parts)',  parfums:true,  dlc:'tarte',
    unite:'tarte',  unites:'tartes',
    saveurs:['Torta Nerina','Limone e Mandorle','Gianduja e Pere','Crostata alle Amarene'] },
  { id:'tiramisu',     libelle:'Tiramisu individuels', parfums:true, dlc:'tiramisu',
    unite:'pot',    unites:'pots', saveurs:['Traditionnel','Pistache','Gianduja'] },
  { id:'panettone',    libelle:'Panettone',          parfums:false, dlc:'panettone',
    unite:'panettone', unites:'panettones' },
  { id:'angelo',       libelle:'Angelo (gâteau glacé 8-10 personnes)', parfums:false, dlc:'angelo',
    unite:'gâteau', unites:'gâteaux' },
  { id:'dado',         libelle:'Dado al gelato',     parfums:false, dlc:'dado',
    unite:'boîte',  unites:'boîtes' },
  { id:'chantilly',    libelle:'Chantilly',          parfums:false, dlc:'chantilly',
    unite:'brique', unites:'briques', lieu:'sec', refSec:'creme' },
  /* Coulis et toppings sont au SEC : ils se comptent dans l'inventaire du sec,
     pas en chambre froide. Ils restent ici pour la traçabilité — une ouverture
     démarre une DLC — mais « lieu:'sec' » les écarte du comptage froid.
     Les saveurs sont celles de la fiche : plus de dulce de leche. */
  { id:'coulis',       libelle:'Coulis',             parfums:true,  dlc:'coulis',
    unite:'flacon', unites:'flacons', lieu:'sec',
    saveurs:['Chocolat','Pistache','Caramel','Gianduja','Amarena'] },
  { id:'topping',      libelle:'Topping',            parfums:true,  dlc:'topping',
    unite:'pot',    unites:'pots', lieu:'sec',
    saveurs:['Pistache','Noisette','Caramel','Café'] },
  /* Compté à la référence « creaspearl » du sec, tracé à l'ouverture. */
  { id:'creaspearl',   libelle:'Creaspearls',        parfums:false, dlc:'creaspearl',
    unite:'sachet', unites:'sachets', lieu:'sec' }
];

/* Anomalies constatées en boutique — nouveau module demandé par l'équipe */
const ANOMALIES = {
  categories: [
    { id:'materiel',  libelle:'Panne ou matériel cassé',     icone:'🔧' },
    { id:'froid',     libelle:'Problème de froid',           icone:'❄️' },
    { id:'produit',   libelle:'Produit non conforme',        icone:'📦' },
    { id:'proprete',  libelle:'Propreté ou hygiène',         icone:'🧽' },
    { id:'securite',  libelle:'Sécurité des personnes',       icone:'⚠️' },
    { id:'client',    libelle:'Incident client',             icone:'🙋' },
    { id:'autre',     libelle:'Autre',                       icone:'💬' }
  ],
  gravites: [
    { id:'bloquant', libelle:'Bloquant : la boutique ne peut pas fonctionner', couleur:'bad' },
    { id:'gene',     libelle:'Gênant : on travaille, mais mal',                couleur:'warn' },
    { id:'signale',  libelle:'À signaler, sans urgence',                     couleur:'ok' }
  ],
  photoConseillee: true
};

/* La barre du bas n'affiche plus d'emoji : un pictogramme coloré par onglet
   fait « bricolage ». Le libellé seul, avec l'onglet actif en encre, suffit —
   c'est ce que font les applications professionnelles de ce secteur. */
const TABS = {
  equipe: [
    { id: 'accueil',  label: 'Ma journée' },
    { id: 'clean',    label: 'Nettoyage' },
    { id: 'lots',     label: 'Traçabilité' },
    { id: 'reas',     label: 'Réassort' },
    { id: 'temp',     label: 'Frigos' },     // même mot que le titre de l'écran
    { id: 'anomalie', label: 'Anomalie' }
  ],
  manager: [
    { id: 'controle', label: 'Contrôle' },
    { id: 'ecarts',   label: 'Écarts' },
    { id: 'frigo',    label: 'Ouverts' },
    { id: 'periodes', label: 'Périodes' },
    { id: 'plus',     label: 'Plus' }
  ]
};

const MENU_PLUS = {
  equipe:  ['pertes', 'lots', 'inv', 'caisse', 'fiches', 'releve', 'pointage'],
  manager: ['pertes', 'lots', 'inv', 'caisse', 'fiches', 'releve', 'histo', 'equipe', 'reglages']
};

const PAGES = {
  accueil:  { titre: 'Ma journée',        sous: 'Ouverture, service et fermeture' },
  controle: { titre: 'Tour de contrôle',  sous: 'Ce qui se passe en boutique, en direct' },
  temp:     { titre: 'Frigos',            sous: 'Relevé matin et soir' },
  clean:    { titre: 'Nettoyage',         sous: 'Tâches du jour par zone' },
  reas:     { titre: 'Réassort',          sous: 'À vérifier avant le service' },
  pertes:   { titre: 'Pertes',            sous: 'Ce qui a été jeté et pourquoi' },
  lots:     { titre: 'Numéros de lot',    sous: 'Saisie à l’ouverture du produit' },
  inv:      { titre: 'Inventaires',       sous: 'Glace et sec' },
  caisse:   { titre: 'Caisse',            sous: 'Fonds, recettes et écarts' },
  fiches:   { titre: 'Bibliothèque',      sous: 'Protocoles et fiches techniques' },
  releve:   { titre: 'Messagerie',        sous: 'Messages entre les services' },
  ecarts:   { titre: 'Écarts glace',      sous: 'Rendement de la période' },
  frigo:    { titre: 'Produits ouverts',  sous: 'Du plus urgent au moins urgent' },
  periodes: { titre: 'Périodes',          sous: 'Clôture et fenêtre de calcul' },
  histo:    { titre: 'Historique',        sous: 'Registres et retours, jour par jour' },
  equipe:   { titre: 'Équipe',            sous: 'Heures et activité' },
  pointage: { titre: 'Pointeuse',         sous: 'Début et fin de service' },
  reglages: { titre: 'Réglages',          sous: 'Paramètres et catalogue' }
};

/* -----------------------------------------------------------------------------
   18. DESIGN — jetons consommés par style.css et app.js
   -------------------------------------------------------------------------- */
const UI = {
  rayonCarte: 16,
  rayonBouton: 14,
  cibleTactileMin: 56,        // px — utilisable avec des doigts gras et froids
  espacementBoutons: 12,      // px — évite les fausses manipulations
  dureeToastMs: 2600,
  vibration: { ok: 15, erreur: [40, 60, 40] },
  confirmationDestructive: true,
  palette: {
    encre:   '#0F2027',
    ardoise: '#41585F',
    brume:   '#8AA0A8',
    voile:   'rgba(255,255,255,0.72)',
    fond:    '#EEF3F5',
    menthe:  '#7FB8A4',
    mentheClair: '#E4F1EC',
    corail:  '#E8837C',
    corailClair: '#FBEAE9',
    ambre:   '#E0A85C',
    ambreClair: '#FBF1E1',
    ciel:    '#8FB4CE',
    cielClair: '#E9F1F7',
    sable:   '#D9C3A5',
    nuit:    '#2A3F4D'
  },
  flou: { carte: '18px', barre: '24px' }
};

/* -----------------------------------------------------------------------------
   19. EXPORT
   -------------------------------------------------------------------------- */


/* =============================================================================
   21. TÂCHES HEBDOMADAIRES
   Transcription du tableau affiché en boutique : « Tâches du nettoyage
   hebdomadaires ». À ne pas confondre avec le registre HACCP quotidien
   (NETTOYAGE ci-dessus), qui liste les postes 7/7 et 1/7.

   Ici chaque ligne est une ACTION précise, pas un poste : « Nettoyer le mobilier
   en bois (portes, bas de la vitrine) » et non « mobilier ». C'est ce niveau de
   détail qui permet à quelqu'un qui débute de savoir quoi faire.

   jour  : 1 = lundi … 7 = dimanche. Modifiable par le manager (Back-office).
   rang  : ordre d'affichage dans la journée.
   perso : true = tâche à attribuer nommément, marquée ainsi sur le tableau.
   ========================================================================== */
const TACHES_HEBDO_DEF = [
  /* --- Tableau affiché en boutique : « Tâches du nettoyage hebdomadaires » --- */
  { id:'h101', jours:[1], rang:1, libelle:'Nettoyer le mobilier en bois (portes, bas de la vitrine)' },
  { id:'h102', jours:[1], rang:2, libelle:'Nettoyer les placards bas et hauts en arrière-boutique' },
  { id:'h103', jours:[1], rang:3, libelle:'Nettoyer l’évier' },
  { id:'h104', jours:[1], rang:4, libelle:'Nettoyer la terrasse extérieure' },

  { id:'h201', jours:[2], rang:1, libelle:'Nettoyer les appareils à crêpes et gaufres', perso:true },
  { id:'h202', jours:[2], rang:2, libelle:'Nettoyer le stoppeur, les poteaux de file d’attente et l’affichage extérieur' },
  { id:'h203', jours:[2], rang:3, libelle:'Mettre en décongélation le frigo −20 °C (crêpes / gaufres)' },

  { id:'h301', jours:[3], rang:1, libelle:'Nettoyer les frigos positifs (lait, boissons, crème, frigo crêpe/gaufre)' },
  { id:'h302', jours:[3], rang:2, libelle:'Nettoyer les tables et chaises, à l’intérieur et à l’extérieur' },
  { id:'h303', jours:[3], rang:3, libelle:'Nettoyer les pieds des tables' },
  { id:'h304', jours:[3], rang:4, libelle:'Nettoyer la vitrine', perso:true },

  { id:'h401', jours:[4], rang:1, libelle:'Nettoyer les distributeurs à cornets et à cuillères' },
  { id:'h402', jours:[4], rang:2, libelle:'Nettoyer les murs de la boutique' },
  { id:'h403', jours:[4], rang:3, libelle:'Nettoyer le sous-sol et organiser le stockage des produits' },
  { id:'h404', jours:[4], rang:4, libelle:'Nettoyer les toilettes et le vestiaire au sous-sol' },

  { id:'h501', jours:[5], rang:1, libelle:'Nettoyer les machines à chantilly, à café et à milkshake' },
  { id:'h502', jours:[5], rang:2, libelle:'Nettoyer le comptoir, le meuble de caisse et le présentoir' },

  { id:'h601', jours:[6], rang:1, libelle:'Nettoyer les surfaces vitrées (baies, portes, fenêtres)' },

  { id:'h701', jours:[7], rang:1, libelle:'Nettoyer les poubelles intérieures et extérieures' },
  { id:'h702', jours:[7], rang:2, libelle:'Nettoyer la poussière sur les étagères hautes et dans les coins' },

  /* --- Registre HACCP Amorino : postes non placés au tableau -------------
     Le manager leur attribue des jours depuis le back-office. Ceux marqués
     « procedure » sont déjà faits chaque jour par la procédure d'ouverture ou
     de fermeture : ils restent au catalogue mais ne sont pas programmés, pour
     ne pas demander deux fois la même chose à l'équipe. */
  { id:'r01', jours:[], rang:1, libelle:'Nettoyer la machine à chantilly', procedure:'fermeture' },
  { id:'r02', jours:[], rang:2, libelle:'Nettoyer la machine à frappé', procedure:'fermeture' },
  { id:'r03', jours:[], rang:3, libelle:'Nettoyer la machine à café', procedure:'fermeture' },
  { id:'r04', jours:[], rang:4, libelle:'Nettoyer l’évier de la boutique', procedure:'fermeture' },
  { id:'r05', jours:[], rang:5, libelle:'Nettoyer les vitrines −13 °C', procedure:'ouverture' },
  { id:'r06', jours:[], rang:6, libelle:'Nettoyer les ustensiles dans le bac en inox', procedure:'ouverture' },
  { id:'r07', jours:[], rang:7, libelle:'Passer le balai et la serpillière', procedure:'ouverture' },
  { id:'r08', jours:[], rang:8, libelle:'Nettoyer les poubelles de la boutique', procedure:'fermeture' },

  { id:'r10', jours:[], rang:10, libelle:'Nettoyer la machine à chantilly (démontage complet)' },
  { id:'r11', jours:[], rang:11, libelle:'Nettoyer la crêpière' },
  { id:'r12', jours:[], rang:12, libelle:'Nettoyer le bain-marie' },
  { id:'r13', jours:[], rang:13, libelle:'Nettoyer la vitrine d’exposition' },
  { id:'r14', jours:[], rang:14, libelle:'Nettoyer l’affichage intérieur' },
  { id:'r15', jours:[], rang:15, libelle:'Nettoyer l’évier de l’arrière-boutique' },
  { id:'r16', jours:[], rang:16, libelle:'Nettoyer les murs de l’arrière-boutique' },
  { id:'r17', jours:[], rang:17, libelle:'Nettoyer les vestiaires' },
  { id:'r18', jours:[], rang:18, libelle:'Nettoyer les étagères de la réserve' },
  { id:'r19', jours:[], rang:19, libelle:'Nettoyer l’enseigne et le lambrequin' },
  { id:'r20', jours:[], rang:20, libelle:'Nettoyer les poubelles extérieures' },
  { id:'r21', jours:[], rang:21, libelle:'Nettoyer les armoires froides' },
  { id:'r22', jours:[], rang:22, libelle:'Nettoyer le filtre de la climatisation' },
  { id:'r23', jours:[], rang:23, libelle:'Nettoyer la chambre froide' }
];
/* Le plan effectif est chargé depuis la base au démarrage : le manager peut
   déplacer une tâche d'un jour à l'autre sans toucher au code. */
let TACHES_HEBDO = TACHES_HEBDO_DEF.map(t => Object.assign({}, t));

/* Responsabilités de la semaine, en bas du tableau affiché en boutique */
const RESPONSABLES = [
  { id:'r_linge',  libelle:'Responsable du linge, deux fois par semaine', icone:'🧺' },
  { id:'r_trace',  libelle:'Responsable du contrôle de la traçabilité',   icone:'📋' },
  { id:'r_fifo',   libelle:'Responsable du contrôle FIFO : alerter si un produit approche de sa DLC', icone:'🧊' },
  /* Ajoutés le 11/12/2026 : le guide d'audit 2026 demande cinq référents
     (traçabilité/DLC, enceintes froides, stock sec et FIFO, hygiène et
     maintenance, qualité). r_trace et r_fifo couvrent déjà la traçabilité
     et le FIFO ; restent ceux-ci. */
  { id:'r_froid',  libelle:'Référent enceintes froides : relevés, étalonnage des sondes, dégivrage', icone:'❄️' },
  { id:'r_hygiene',libelle:'Référent hygiène et maintenance : plan de nettoyage, kit allergène, trousse de secours', icone:'🧽' },
  { id:'r_qualite',libelle:'Référent qualité : poids des cornets et pots, recettes, vitrine', icone:'⭐' }
];
/* Référence d'usine des rôles : le manager renomme, retire ou ajoute des
   rôles (Paramètres) ; RESPONSABLES est reconstruit en place par-dessus. */
const RESPONSABLES_DEF = RESPONSABLES.map(r => Object.assign({}, r));

const HEBDO = {
  photosObligatoires: true,
  photosMax: 4,          // plusieurs vues d'une même tâche : avant, après, détail
  photosMin: 1
};

/* =============================================================================
   20. CHECK-LISTES OFFICIELLES
   Transcription des MOP Amorino : « CHECK-LIST D'OUVERTURE » et
   « MOP 04 112 CHECK-LISTE DE FERMETURE ». L'ordre et les durées sont ceux
   des documents. jours : restriction au jour de semaine (1 = lundi).
   ========================================================================== */
const CHECKLISTS = {
  ouverture: [
    { bloc: 'Ouverture de la boutique', taches: [
      /* option:true = ligne de la check-list officielle (formation 2025-2026)
         que le manager active ou non pour sa boutique (Réglages › Check-lists).
         Sans option : active par défaut, le manager peut la retirer, sauf les
         étapes obligatoires (relevé, bacs, caisse). */
      { id:'o13', t:'Déverrouiller l’alarme, allumer les lumières, la radio et la caisse', option:true },
      { id:'o01', t:'Se mettre en tenue et retirer tous les bijoux' },
      { id:'o14', t:'Se laver les mains', option:true },
      { id:'o03', t:'Relever les températures des unités froides', lien:'temp', obligatoire:true },
      { id:'o04', t:'Nettoyer les vitrines, puis les allumer', fiche:'f01' },
      { id:'o18', t:'Inox des vitrines au Bactalim : laisser agir 15 min, rincer et sécher', minuteur:900, option:true },
      { id:'o19', t:'Nettoyer les plexiglas des vitrines', option:true },
      { id:'o24', t:'Nettoyer et désinfecter les couvercles des bacs', option:true },
      { id:'o05', t:'Installer la terrasse' },
      { id:'o06', t:'Passer le balai et la serpillière dans la boutique' },
      { id:'o07', t:'Nettoyer les ustensiles dans le bac en inox' },
      { id:'o23', t:'Nettoyer le stoppeur, le store, les portes et les tablettes de livraison', option:true },
      { id:'o25', t:'Désinfecter le plan de travail au Bactalim (5 min)', minuteur:300, option:true },
      { id:'o20', t:'Rincer l’Aeroccino, la machine à frappé et leurs ustensiles', option:true },
      { id:'o08', t:'Allumer la crêpière et le gaufrier' },
      { id:'o21', t:'Contrôler la chantilly de la veille (DLC 2 jours)', option:true },
      { id:'o09', t:'Préparer la chantilly', fiche:'f03' },
      { id:'o15', t:'Sortir les coulis du frigo et vérifier leur DLC', option:true },
      { id:'o16', t:'Sortir les cakes, cookies et tartes et vérifier leur DLC', option:true },
      { id:'o22', t:'Mettre en premier les bacs entamés la veille, étiquette vers le fond', option:true },
      { id:'o10', t:'Mettre les glaces dans la vitrine' },
      /* Un bac jamais scanné est invisible pour les alertes de DLC (bacs.js). */
      { id:'o26', t:'Contrôler les bacs : vitrine et armoire −13', lien:'bacs', obligatoire:true },
      { id:'o11', t:'Compter le fond de caisse', lien:'caisse', obligatoire:true },
      /* Ajoutée le 11/12/2026 : kit allergène complet, point CRITIQUE de l'audit. */
      { id:'o12', t:'Vérifier le kit allergène : boîte complète, au moins 5 spatules propres', fiche:'f12' }
    ]}
  ],
  /* Le service n'avait aucune check-liste : l'écran restait vide entre
     l'ouverture et la fermeture, alors que c'est le moment où se prépare tout
     ce qui tiendra la journée. Relévé en boutique. */
  service: [
    { bloc: 'Pendant le service', taches: [
      { id:'s01', t:'Faire le réassort complet, sec et surgelé', lien:'reas' },
      { id:'s02', t:'Remonter les glaces pour la journée' },
      { id:'s03', t:'Remplir les biberons de coulis' },
      { id:'s04', t:'Remplir le sucre glace, le sucre cristal et le cacao' },
      { id:'s05', t:'Remplir les produits de nettoyage : vitres, Bactalim, savon' },
      { id:'s06', t:'Faire les tâches hebdomadaires du jour', lien:'clean' },
      { id:'s07', t:'Pré-assembler les sets de couverts : cuillère, fourchette et couteau' }
    ]}
  ],

  /* Un seul bloc : la distinction « avant » et « après la fermeture aux clients »
     ne correspondait pas au déroulé réel. Ordre relevé en boutique. */
  fermeture: [
    { bloc: 'Fermeture', taches: [
      { id:'f18', t:'Transférer des bacs du −20 °C si nécessaire', option:true },
      { id:'f01', t:'Ajouter les quarts de glace' },
      { id:'f02', t:'Nettoyer les bacs de glace' },
      { id:'f03', t:'Ranger les glaces et macarons dans l’armoire froide −13 °C' },
      { id:'f04', t:'Éteindre la vitrine et nettoyer les surfaces en inox' },
      { id:'f19', t:'Nettoyer vitres, cloches et vitrines (produit vitre, papier à usage unique)', option:true },
      { id:'f20', t:'Préparer les bains de Bactalim pour les ustensiles et les lavettes', option:true },
      { id:'f05', t:'Nettoyer la machine à chantilly' },
      { id:'f06', t:'Éteindre les appareils à crêpes et gaufres' },
      { id:'f07', t:'Mettre les ustensiles dans le grand bac en inox avec du Bactalim' },
      { id:'f08', t:'Nettoyer la machine à café' },
      { id:'f09', t:'Nettoyer la machine à milk-shake' },
      /* Actives d'office : les tâches hebdo r02 et r04 renvoient à la fermeture. */
      { id:'f23', t:'Nettoyer la machine à frappé et les gobelets inox' },
      { id:'f22', t:'Éteindre et nettoyer le lave-spatules', option:true },
      { id:'f24', t:'Nettoyer l’évier' },
      { id:'f26', t:'Mettre les lavettes en bain, par couleur', option:true },
      { id:'f10', t:'Ranger la terrasse et fermer le store' },
      { id:'f25', t:'Nettoyer les tables et les assises', option:true },
      { id:'f21', t:'Fermer les portes de la boutique', option:true },
      { id:'f11', t:'Vider les poubelles intérieures et extérieures' },
      { id:'f12', t:'Nettoyer les surfaces en marbre noir et l’inox des frigos : portes, joints, poignées' },
      { id:'f27', t:'Passer le balai ou l’aspirateur', option:true },
      { id:'f28', t:'Vérifier que les frigos sont bien fermés', option:true },
      /* Ces deux-là ne se cochent pas à la main : elles se constatent quand
         l'action a réellement eu lieu dans son écran. */
      { id:'f13', t:'Compter le fond de caisse et clôturer la journée', lien:'caisse', obligatoire:true },
      { id:'f14', t:'Relever les températures des frigos', lien:'temp', obligatoire:true },
      /* Ajoutée le 11/12/2026 : check-list officielle de fermeture. C'est ce
         passage au froid chaque nuit qui donne 5 j aux cakes (DLC_RULES). */
      { id:'f17', t:'Remettre cakes, cookies, tartes et coulis au frigo positif' },
      { id:'f15', t:'Éteindre la lumière' },
      { id:'f29', t:'Éteindre la climatisation, mettre l’alarme et fermer à clé', option:true },
      /* Saison froide seulement : la machine ne tourne pas l'été. */
      { id:'f16', t:'Nettoyer la machine à chocolat chaud', mois:[10,11,12,1,2,3] }
    ]}
  ]
};

/* Fiche f15 : temps de décongélation à 0/+4 °C. Minuteurs de Ma journée,
   activés ou non par le manager (Réglages). */
const DECONGELATION = [
  { id:'cookie',   nom:'Cookies',  h:2 },
  { id:'cake',     nom:'Cakes',    h:3 },
  { id:'tarte',    nom:'Tartes',   h:12 },
  { id:'tiramisu', nom:'Tiramisu', h:12 }
];

/* Familles gardées au congélateur −20 °C une fois entamées : pas de durée
   après ouverture, seule compte la DLC du fabricant. Réglable par boutique
   (Réglages, « catalogue:congeles » = { familles:[…] }) ; sans réglage, ces
   familles-là. */
const CONGELES_DEFAUT = ['crepe', 'mac_classico', 'mac_grandioso', 'mac_trad'];

/* Horaires — modifiables depuis le back-office */
const HORAIRES_DEF = {
  ouverture: '09:30', fermeture: '23:00',
  debutOuverture: '08:30', finOuverture: '11:30',
  debutFermeture: '21:30', finFermeture: '23:59',
  joursOuverture: [1,2,3,4,5,6,7]
};
let HORAIRES = Object.assign({}, HORAIRES_DEF);

/* Fermetures exceptionnelles (congés, travaux, fin de saison) : des plages
   { du:'AAAA-MM-JJ', au:'AAAA-MM-JJ', motif } rangées dans les horaires, donc
   partagées par toute l'équipe. Un jour fermé n'attend ni relevé, ni tâche,
   ni caisse : il ne compte pas comme manquant. Dates comparées en texte. */
function fermetureDu(jour) {
  const l = Array.isArray(HORAIRES.fermetures) ? HORAIRES.fermetures : [];
  return l.filter(f => f && f.du && f.au && f.du <= jour && jour <= f.au)[0] || null;
}
/* Jour où la boutique ouvre : jour d'ouverture de la semaine et hors fermeture. */
function jourOuvert(jour) {
  const p = String(jour).split('-');
  const js = new Date(+p[0], +p[1] - 1, +p[2]).getDay() || 7;
  const ouverts = HORAIRES.joursOuverture || [1, 2, 3, 4, 5, 6, 7];
  return ouverts.indexOf(js) >= 0 && !fermetureDu(jour);
}
/* Nom attendu par le calendrier des relevés (navJour). */
function jourFerme(jour) { return !jourOuvert(jour); }

/* Preuve photo d'une tâche */
/* Rappel sous les champs de texte libre (retours, passation, anomalies) :
   ces textes restent en base et sont lus par toute l'équipe. */
const CONSIGNE_TEXTE_LIBRE = 'Pas d’information de santé ni d’avis sur une personne.';

/* Durées de conservation appliquées par l'application. La base applique les
   mêmes chaque nuit (supabase-conservation.sql) ; sans ce rognage côté iPad,
   les listes réunies avec la copie locale faisaient revenir ce que la base
   venait d'effacer. */
const CONSERVATION = {
  listesJours: 365,               // retours, anomalies résolues, passation
  /* « ruptures » : une seule ligne en base, qui grossissait sans fin et
     n'était plus envoyée passé 900 Ko. Les ruptures non traitées restent. */
  listes: ['feedback', 'anomalies', 'releve', 'ruptures']
};

/* Codes PIN : la lecture accepte déjà les codes hachés. L'ÉCRITURE hachée
   (conversion de l'équipe, création d'équipe) ne s'active qu'une fois TOUS
   les iPads passés à cette version : un iPad resté sur l'ancien code ne sait
   pas lire un code haché et ne connecterait plus personne. Vérifier la
   version dans les retours (champ « version »), puis passer à true. */
const PIN_HACHAGE = false;

const PREUVE = {
  actif: true,
  cotePx: 640,           // suffisant pour constater, assez léger pour tenir en base
  qualite: 0.45,
  cibleCar: 55000,       // ≈ 40 Ko : au-delà, la photo est recompressée
  maxParJour: 12,        // au-delà, le quota du navigateur explose
  purgeJours: 90,        // trois mois, puis les photos sont effacées
  /* Toute tâche non quotidienne exige une photo : c'est justement celle qu'on
     ne peut pas vérifier de mémoire le lendemain. */
  hebdoObligatoire: true,
  tachesObligatoires: ['f04', 'f14', 'a12']   // Bactalim, chantilly, chambre froide
};

/* Réception de livraison — champs du contrôle réception de la fiche 2025 */
const RECEPTION = {
  conformites: [
    { id:'camion',    label:'Conformité du camion' },
    { id:'emballage', label:'Conformité de l’emballage' },
    { id:'estampille',label:'Estampille sanitaire présente' }
  ],
  tempMax: -15,          // au-delà, la livraison doit être refusée
  tempLo: -25, tempHi: -8,
  motifsRefus: ['Température non conforme', 'Emballage endommagé', 'DLC trop courte', 'Produit manquant', 'Erreur de référence']
};

/* Stock fermé / ouvert */
const STOCK = {
  alerteDlcJours: 7,     // « la DLC approche dans une semaine »
  alerteCritiqueJours: 2,
  unites: ['bac', 'carton', 'sachet', 'boîte', 'bouteille', 'unité']
};


const CONFIG = {
  CHECKLISTS, HORAIRES, HORAIRES_DEF, PREUVE, CONSIGNE_TEXTE_LIBRE, CONSERVATION, PIN_HACHAGE, RECEPTION, STOCK, ENCEINTES_DEF,
  TACHES_HEBDO, TACHES_HEBDO_DEF, RESPONSABLES, HEBDO,
  APP, SUPABASE, OFFLINE, PWA, ROLES, EQUIPE, POINTEUSE,
  DLC_RULES, DLC_SEUILS, DLC_MATCH, ENCEINTES, RELEVES,
  JOURS_SEMAINE, NETTOYAGE, REASSORT, REASSORT_CATS, RUPTURE,
  PHASES, RELEVE, FICHES, PARFUMS, PARFUMS_ALIAS, FAMILLES_PRODUIT, ANOMALIES,
  FOURNISSEUR, TAILLES_BAC,
  INVENTAIRE_SEC, PRIX_ACHAT, ECART_SEC, MOTIFS_PERTE, PERTES_SERVIES, VOIX, SCANNER, PERIODES,
  SEUILS, FRAUDE, METEO, TABS, MENU_PLUS, PAGES, UI
};

if (typeof module !== 'undefined' && module.exports) module.exports = CONFIG;
