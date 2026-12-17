/* =============================================================================
   Envoi d'un SMS d'alerte (fonction « alertes »).

   Deux fournisseurs, choisis par le secret SMS_FOURNISSEUR :
   - « ovh »  : API OVHcloud SMS (POST /sms/{compte}/jobs), payante au SMS.
                Secrets : OVH_APP_KEY, OVH_APP_SECRET, OVH_CONSUMER_KEY,
                OVH_SMS_COMPTE (sms-xx00000-1), OVH_SMS_EXPEDITEUR (facultatif,
                nom d'expéditeur validé chez OVH ; sinon numéro court).
   - « free » : option « Notifications par SMS » de Free Mobile. Gratuite,
                mais n'écrit qu'à la ligne de l'abonné qui l'a activée : le
                numéro choisi dans l'appli est alors ignoré.
                Secrets : FREE_SMS_USER, FREE_SMS_PASS.

   Rend { ok, temporaire } : temporaire = panne passagère (réseau, 5xx, 429),
   à retenter ; sinon un refus définitif (clés fausses, crédit épuisé…).
   ============================================================================= */

const env = (k) => Deno.env.get(k) ?? '';

export function fournisseur() {
  const f = env('SMS_FOURNISSEUR').toLowerCase();
  if (f === 'ovh' && env('OVH_APP_KEY') && env('OVH_APP_SECRET') && env('OVH_CONSUMER_KEY') && env('OVH_SMS_COMPTE')) return 'ovh';
  if (f === 'free' && env('FREE_SMS_USER') && env('FREE_SMS_PASS')) return 'free';
  return '';
}

/* « 07 62 … », « +33 7 62 … », « 0033… » → « +337… ». Null si ce n'est pas
   un numéro de mobile français ou un numéro international plausible. */
export function normaliserNumero(brut) {
  let n = String(brut ?? '').replace(/[\s.\-()]/g, '');
  if (/^00\d+$/.test(n)) n = '+' + n.slice(2);
  if (/^0[67]\d{8}$/.test(n)) n = '+33' + n.slice(1);
  if (/^\+33[67]\d{8}$/.test(n)) return n;
  if (/^\+(?!33)[1-9]\d{7,14}$/.test(n)) return n;
  return null;
}

/* Affichage sans tout révéler : « +33 7 •• •• •• 79 ». */
export function masquer(n) {
  const s = String(n ?? '');
  if (s.length < 6) return '';
  return (s.startsWith('+33') ? '+33 ' + s[3] : s.slice(0, 4)) + ' •• •• •• ' + s.slice(-2);
}

/* Un SMS court, sans emoji (un seul caractère hors GSM 7 bits divise par
   deux la place disponible et double le prix). */
const SANS_ACCENT = { ê: 'e', ë: 'e', â: 'a', î: 'i', ï: 'i', ô: 'o', û: 'u', ç: 'c',
  Ê: 'E', Ë: 'E', Â: 'A', Î: 'I', Ï: 'I', Ô: 'O', Û: 'U' };

export function texteSms(titre, texte) {
  /* Sans lien : un appareil de la boutique choisit le texte de l'alerte. */
  const brut = ('Pilot-Shop : ' + titre + (texte ? '. ' + texte : '')).replace(/(https?:\/\/|www\.)\S*/gi, '');
  return brut.replace(/[’‘]/g, "'").replace(/[“”«»]/g, '"').replace(/[–—−]/g, '-').replace(/[\u00A0\u202F]/g, ' ')
    .replace(/…/g, '...').replace(/·/g, '-')
    /* Hors alphabet GSM : « ê » ou « ç » feraient passer le SMS en Unicode. */
    .normalize('NFC').replace(/[êëâîïôûÊËÂÎÏÔÛç]/g, (c) => SANS_ACCENT[c])
    /* Restent les caractères GSM simples : un SMS = 160 caractères, une
       seule partie facturée (« € » compte double, d'où 150). */
    .replace(/[`\[\]{}\\^~|]/g, '').replace(/[^\x20-\x7E\n€éèàùìòÉÇÄÖÜäöüñÑ]/g, '').slice(0, 150);
}

async function sha1Hex(s) {
  const h = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function envoyerOvh(numero, message) {
  const url = 'https://eu.api.ovh.com/1.0/sms/' + encodeURIComponent(env('OVH_SMS_COMPTE')) + '/jobs';
  const exp = env('OVH_SMS_EXPEDITEUR');
  const corps = JSON.stringify({
    message, receivers: [numero], charset: 'UTF-8', coding: '7bit', priority: 'high',
    /* Alerte interne, pas de la publicité : pas de mention STOP. */
    noStopClause: true,
    ...(exp ? { sender: exp } : { senderForResponse: true }),
  });
  /* Heure du serveur OVH : une horloge décalée ferait refuser la signature. */
  let ts = Math.floor(Date.now() / 1000);
  try {
    const t = await fetch('https://eu.api.ovh.com/1.0/auth/time');
    if (t.ok) ts = +(await t.text()) || ts;
  } catch (_) { /* on garde l'heure locale */ }
  const sig = '$1$' + await sha1Hex([env('OVH_APP_SECRET'), env('OVH_CONSUMER_KEY'), 'POST', url, corps, ts].join('+'));
  const r = await fetch(url, {
    method: 'POST', body: corps,
    headers: {
      'Content-Type': 'application/json',
      'X-Ovh-Application': env('OVH_APP_KEY'),
      'X-Ovh-Consumer': env('OVH_CONSUMER_KEY'),
      'X-Ovh-Timestamp': String(ts),
      'X-Ovh-Signature': sig,
    },
  });
  if (r.ok) {
    const j = await r.json().catch(() => ({}));
    /* Numéro refusé par OVH (invalidReceivers) : rien n'est parti. */
    if (Array.isArray(j.invalidReceivers) && j.invalidReceivers.length) return { ok: false, temporaire: false };
    return { ok: true, temporaire: false };
  }
  return { ok: false, temporaire: r.status === 429 || r.status >= 500 };
}

async function envoyerFree(message) {
  const u = 'https://smsapi.free-mobile.fr/sendmsg?user=' + encodeURIComponent(env('FREE_SMS_USER')) +
    '&pass=' + encodeURIComponent(env('FREE_SMS_PASS')) + '&msg=' + encodeURIComponent(message);
  const r = await fetch(u);
  /* 200 envoyé ; 402 trop de SMS d'un coup ; 500 panne ; 400/403 refus. */
  return { ok: r.status === 200, temporaire: r.status === 402 || r.status >= 500 };
}

export async function envoyerSms(numero, message) {
  const f = fournisseur();
  try {
    if (f === 'ovh') return await envoyerOvh(numero, message);
    if (f === 'free') return await envoyerFree(message);
  } catch (_) { return { ok: false, temporaire: true }; }
  return { ok: false, temporaire: false };
}
