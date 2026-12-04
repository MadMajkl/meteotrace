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

/**
 * Kontrast, pod kterým se barvy cizího webu NEPOUŽIJÍ (WCAG AA pro běžný
 * text). Widget nese čísla a slova o počasí, ne ozdobu: nečitelná teplota
 * je horší než bílý widget na béžové patičce.
 */
export const MIN_KONTRAST = 4.5;

/** `#abc`, `abc`, `#aabbcc`, `aabbcc` → `#aabbcc`; jinak null. */
function hex(v) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return `#${h.toLowerCase()}`;
}

/** Relativní jas podle WCAG 2.x. */
function jas(barva) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(barva.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Kontrastní poměr dvou barev `#rrggbb` (1–21). */
export function kontrast(a, b) {
  const [x, y] = [jas(a), jas(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** Výchozí barvy = světlý motiv appky (`embed.css`). */
export const VYCHOZI_BARVY = Object.freeze({ pozadi: '#ffffff', text: '#16202b', akcent: '#1877cc' });

/**
 * Barvy vzhledu cizího webu z adresy iframu: `pozadi`, `text`, `akcent`
 * (hex, s `#` zakódovaným jako `%23`, nebo bez něj — holé `#` v adrese je
 * kotva a prohlížeč by ho serveru vůbec neposlal).
 *
 * Pravidlo sítě (Publisher, 4. 12. 2026): dlaždice cizích věcí na webu nesou
 * barvy vzhledu webu. Web má 5 vzhledů a předává barvy aktivního.
 *
 * 🚨 Nečitelnou kombinaci widget NEPŘEVEZME a ŘEKNE to (`zamitnuto` →
 * varování v konzoli správci webu). Mlčky přijatá by vypadala jako vada
 * widgetu, mlčky zahozená jako nefunkční parametr.
 *
 * @param {URLSearchParams|string} search
 * @returns {{barvy: {pozadi?:string, text?:string, akcent?:string}, zamitnuto: string[]}}
 *   `barvy` jen ty, které se použijí; co chybí, zůstává výchozí.
 */
export function barvyVlozeni(search) {
  const p = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  const zamitnuto = [];
  const cti = (jmeno) => {
    if (!p.has(jmeno)) return null;
    const h = hex(p.get(jmeno));
    if (!h) zamitnuto.push(`${jmeno}: „${p.get(jmeno)}“ není barva (čekám hex, např. f5efe4)`);
    return h;
  };
  const zadane = { pozadi: cti('pozadi'), text: cti('text'), akcent: cti('akcent') };
  const pozadi = zadane.pozadi || VYCHOZI_BARVY.pozadi;
  const text = zadane.text || VYCHOZI_BARVY.text;
  const barvy = {};

  if (zadane.pozadi || zadane.text) {
    const k = kontrast(pozadi, text);
    if (k >= MIN_KONTRAST) {
      if (zadane.pozadi) barvy.pozadi = pozadi;
      if (zadane.text) barvy.text = text;
    } else {
      zamitnuto.push(`text ${text} na pozadí ${pozadi} má kontrast ${k.toFixed(2)}, potřeba aspoň ${MIN_KONTRAST}`);
    }
  }
  if (zadane.akcent) {
    const naPozadi = barvy.pozadi || VYCHOZI_BARVY.pozadi;
    const k = kontrast(zadane.akcent, naPozadi);
    if (k >= MIN_KONTRAST) barvy.akcent = zadane.akcent;
    else zamitnuto.push(`akcent ${zadane.akcent} na pozadí ${naPozadi} má kontrast ${k.toFixed(2)}, potřeba aspoň ${MIN_KONTRAST}`);
  }
  return { barvy, zamitnuto };
}

/**
 * Zpráva rodičovské stránce o přirozené výšce widgetu (`postMessage`).
 *
 * Výška iframu je na cizím webu pevná, obsah ne: na 340 px má widget kolem
 * 250 px, na 280 px víc (zalomená věta), při výpadku méně. Kdo si na svůj
 * web přidá posluchače z komentáře v `embed.html`, má výšku vždy přesnou;
 * kdo ne, nic se mu nemění.
 *
 * Zpráva nese JEN číslo, nic o návštěvníkovi — proto smí jít na `*`
 * (cizí web neznáme předem).
 */
export const TYP_VYSKY = 'meteotrace:vyska';

/** @returns {{type:string, vyska:number}|null} null = neposílat (nesmysl) */
export function zpravaVysky(px) {
  const vyska = Math.ceil(Number(px));
  if (!Number.isFinite(vyska) || vyska < 40 || vyska > 2000) return null;
  return { type: TYP_VYSKY, vyska };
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
