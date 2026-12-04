/**
 * Widget pro cizí weby (`R57`) — čistá logika, bez DOM.
 *
 * Stránka `embed.html` se vkládá do `<iframe>` na cizí web (první je patička
 * tc-krestan.cz, místo Tachov). Obsah NESKLÁDÁ sama: bere hotový model
 * z `/api/widget`, ten samý, který kreslí widget na ploše Androidu (`R29`,
 * `R53`). Widget na cizím webu tak říká totéž co widget na ploše i appka.
 *
 * 🚨 Žádné úložiště, žádné cookies, nic od třetích stran. Stránka se načítá
 * v cizím webu a jeho správce za ni ručí svým návštěvníkům (GDPR, lišta
 * souhlasu). Všechno jde z meteotrace.com; předpověď a radar si stahuje
 * server na své straně.
 */

'use strict';

import { t, tf, LANG_NAMES } from './i18n.js';
import { isUsablePoint } from './geo-query.js';

/** Kolik nejbližších hodin se ukáže. Víc se do 280 px nevejde čitelně. */
export const EMBED_HODIN = 6;

/** Jak často se data obnoví. Stejně dlouho je drží CDN, častěji to nemá smysl. */
export const OBNOVA_MS = 10 * 60 * 1000;

/** Delší jméno místa by v 280 px vytlačilo značku. */
export const MAX_DELKA_MISTA = 40;

/**
 * Přečte adresu iframu.
 *
 * 🚨 NULOVÝ OSTROV (viz `R28`): `Number(null)` je 0, takže adresa bez
 * souřadnic by bez kontroly ukazovala počasí z Guinejského zálivu. Radši
 * hláška pro správce webu.
 *
 * @param {URLSearchParams|string} search
 * @returns {{lat:number, lon:number, lang:string, misto:string, ok:boolean}}
 */
export function parametryVlozeni(search) {
  const p = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  const lat = Number(p.get('lat'));
  const lon = Number(p.get('lon'));
  // Neznámý jazyk → čeština: první vložení je český web a správce, který
  // jazyk nezadá, čeká jazyk svého webu, ne angličtinu.
  const lang = LANG_NAMES[p.get('lang')] ? p.get('lang') : 'cs';
  const misto = (p.get('misto') || '').replace(/\s+/g, ' ').trim().slice(0, MAX_DELKA_MISTA);
  return { lat, lon, lang, misto, ok: isUsablePoint({ lat, lon }) };
}

/** Adresa dat pro widget (vlastní `/api`, `R2`). */
export function adresaDat({ lat, lon, lang }) {
  const q = new URLSearchParams({ lat: String(lat), lon: String(lon), lang });
  return `/api/widget?${q}`;
}

/**
 * Čas „Aktualizováno" v hodinách NÁVŠTĚVNÍKA — ten se podle něj ptá, jak
 * staré to je.
 */
export function casVydani(ms, lang, timeZone) {
  return new Intl.DateTimeFormat(lang === 'cs' ? 'cs-CZ' : 'en-GB', {
    hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}),
  }).format(new Date(ms));
}

/**
 * Co se nakreslí, z odpovědi `/api/widget`.
 *
 * @param {object|null} odpoved  `{ widget }` z `/api/widget`
 * @param {object} a
 * @param {number} a.nowMs
 * @param {string} a.lang
 * @param {string} [a.misto]
 * @param {string} [a.timeZone]  jen pro testy; v prohlížeči jeho vlastní
 * @returns {object|null}  null = není co ukázat (stránka nechá poslední stav)
 */
export function obsahVlozeni(odpoved, { nowMs, lang, misto = '', timeZone } = {}) {
  const w = odpoved?.widget;
  if (!w || typeof w.teplota !== 'string' || !w.teplota) return null;

  // 🚨 Věta o srážkách má platnost. „Od 15:00 déšť" ze stránky, která
  // visí otevřená od rána, je večer už jen šum — schová se, stejně jako
  // na ploše.
  const veta = w.veta && !(Number.isFinite(w.vetaDo) && nowMs > w.vetaDo) ? w.veta : '';

  // Hodiny, které už uběhly, pryč: stránka bez sítě drží starý stav.
  const hodiny = (Array.isArray(w.hodiny) ? w.hodiny : [])
    .filter((h) => !Number.isFinite(h.ms) || h.ms > nowMs - 30 * 60 * 1000)
    .slice(0, EMBED_HODIN)
    .map((h) => ({ cas: h.cas, ikona: h.ikona, teplota: h.teplota }));

  // Po kusech: zalomit se smí jen MEZI nimi, ne uprostřed „↑2°  ↓-2°“.
  const doplnky = [w.pocitove, w.maxMin].filter(Boolean);

  return {
    misto,
    popisek: misto ? tf('embed.label', { place: misto }, lang) : t('embed.source', lang),
    teplota: w.teplota,
    ikona: w.ikona || '',
    popis: w.popis || '',
    doplnky,
    veta,
    hodiny,
    aktualizovano: Number.isFinite(w.vydano)
      ? tf('embed.updated', { time: casVydani(w.vydano, lang, timeZone) }, lang)
      : '',
  };
}
