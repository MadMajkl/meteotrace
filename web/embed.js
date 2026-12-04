/**
 * Widget pro cizí weby (`R57`) — kreslení. Logika je v `lib/embed.js`.
 *
 * 🚨 Nic neukládá (ani localStorage, ani cookies) a nic nestahuje z cizí
 * domény. Stránka žije v cizím webu a jeho správce za ni ručí.
 */

'use strict';

import { t } from './lib/i18n.js';
import {
  parametryVlozeni, adresaDat, obsahVlozeni, OBNOVA_MS, barvyVlozeni, zpravaVysky,
} from './lib/embed.js';

const $ = (id) => document.getElementById(id);
const par = parametryVlozeni(location.search);

document.documentElement.lang = par.lang;

// Barvy vzhledu cizího webu. Přes CSSOM, ne atributem `style` — ten by CSP
// (`style-src 'self'`) zakázala.
{
  const { barvy, zamitnuto } = barvyVlozeni(location.search);
  const koren = document.documentElement.style;
  if (barvy.pozadi) koren.setProperty('--pozadi', barvy.pozadi);
  if (barvy.text) koren.setProperty('--text', barvy.text);
  if (barvy.akcent) koren.setProperty('--akcent', barvy.akcent);
  // Správce webu se to musí dozvědět — jinak by to vypadalo, že parametr nefunguje.
  for (const z of zamitnuto) console.warn(`MeteoTrace widget: barvu nepoužiju (${z}).`);
}

/**
 * Přirozená výška obsahu. Za běžného stavu se widget natahuje na celou výšku
 * iframu (`min-height: 100vh`, „Aktualizováno“ dole); na chvíli měření se
 * to vypne třídou `meri` — bez vykreslení mezi tím, takže nic neblikne.
 */
function prirozenaVyska() {
  const html = document.documentElement;
  html.classList.add('meri');
  const h = $('vlozeni').getBoundingClientRect().height;
  html.classList.remove('meri');
  return h;
}

let poslanaVyska = 0;
/** Pošle rodiči výšku, jen když se změnila a jen když widget v iframu je. */
function hlasVysku() {
  if (window.parent === window) return;
  const zprava = zpravaVysky(prirozenaVyska());
  if (!zprava || zprava.vyska === poslanaVyska) return;
  poslanaVyska = zprava.vyska;
  window.parent.postMessage(zprava, '*');
}
// Změna šířky iframu (otočení telefonu, jiné rozvržení patičky) zalomí text jinak.
addEventListener('resize', hlasVysku);
$('zdroj').title = t('embed.sourceTitle', par.lang);
$('zdroj').textContent = t('embed.source', par.lang);

/** Poslední platná odpověď. Výpadek ji nepřepíše — jen se znovu nakreslí. */
let posledni = null;

function hlaska(text) {
  const h = $('hlaska');
  h.textContent = text;
  h.hidden = !text;
  hlasVysku();
}

function nakresli() {
  const o = obsahVlozeni(posledni, { nowMs: Date.now(), lang: par.lang, misto: par.misto });
  if (!o) return false;
  $('misto').textContent = o.misto;
  $('vlozeni').setAttribute('aria-label', o.popisek);
  $('ikona').textContent = o.ikona;
  $('teplota').textContent = o.teplota;
  $('popis').textContent = o.popis;
  // Oddělovač jako TEXT mezi kusy: jen tam se smí řádek zlomit.
  $('doplnek').replaceChildren(...o.doplnky.flatMap((d, i) => {
    const s = document.createElement('span');
    s.textContent = d;
    return i ? [' · ', s] : [s];
  }));
  $('veta').textContent = o.veta;
  $('veta').hidden = !o.veta;
  $('hodiny').replaceChildren(...o.hodiny.map((h) => {
    const li = document.createElement('li');
    const cas = document.createElement('span');
    cas.className = 'cas';
    cas.textContent = h.cas;
    const ik = document.createElement('span');
    ik.className = 'ik';
    ik.setAttribute('aria-hidden', 'true');
    ik.textContent = h.ikona;
    const tep = document.createElement('span');
    tep.className = 'tep';
    tep.textContent = h.teplota;
    li.append(cas, ik, tep);
    return li;
  }));
  $('aktualizovano').textContent = o.aktualizovano;
  $('obsah').hidden = false;
  hlasVysku();
  return true;
}

async function nacti() {
  try {
    const res = await fetch(adresaDat(par), { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    // `widget: null` = server teď nemá co ukázat; stará data zůstanou.
    if (data?.widget) posledni = data;
  } catch {
    // Výpadek: ukáže se, co bylo, a jinak věta. Další pokus přijde sám.
  }
  const ok = nakresli();
  hlaska(ok ? '' : t('embed.unavailable', par.lang));
}

if (!par.ok) {
  $('misto').textContent = par.misto;
  hlaska(t('embed.noPlace', par.lang));
} else {
  if (par.misto) $('misto').textContent = par.misto;
  nacti();
  setInterval(() => { if (!document.hidden) nacti(); }, OBNOVA_MS);
  // Karta schovaná přes noc: po návratu hned čerstvá data, ne ranní.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && posledni && Date.now() - posledni.widget.vydano > OBNOVA_MS) nacti();
  });
}
