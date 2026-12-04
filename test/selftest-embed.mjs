/**
 * Samotest widgetu pro cizí weby (`R57`, `embed.html`).
 *
 * Spuštění:  npm run selftest:logic
 *
 * 🚨 Dvě věci jsou tu důležitější než vzhled:
 *   1. Widget říká TOTÉŽ co widget na ploše — bere hotový model
 *      z `/api/widget` (`widgetModel`), nic si nedopočítává.
 *   2. Stránka žije v cizím webu: žádné úložiště, cookies ani cizí domény.
 *      Správce tc-krestan.cz za ni ručí svým návštěvníkům.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  parametryVlozeni, adresaDat, obsahVlozeni, casVydani,
  EMBED_HODIN, MAX_DELKA_MISTA, OBNOVA_MS,
  barvyVlozeni, kontrast, MIN_KONTRAST, VYCHOZI_BARVY, zpravaVysky, TYP_VYSKY,
} from '../web/lib/embed.js';
import { widgetModel } from '../web/lib/widget.js';
import { METRIC } from '../web/lib/units.js';

const web = (f) => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8');

/** 4. 12. 2026 v 10:20 pražského času (+1 h). */
const TED = Date.UTC(2026, 11, 4, 9, 20);

/** Odpověď Open-Meteo na dva dny po hodinách (zkrácená kopie ze selftest-widget). */
function predpoved() {
  const H = {
    time: [], temperature_2m: [], apparent_temperature: [], relative_humidity_2m: [],
    precipitation_probability: [], precipitation: [], weather_code: [], cloud_cover: [],
    wind_speed_10m: [], wind_direction_10m: [], uv_index: [],
    cloud_cover_low: [], cloud_cover_mid: [], cloud_cover_high: [],
    direct_radiation: [], shortwave_radiation: [],
  };
  for (let i = 0; i < 48; i += 1) {
    const den = i < 24 ? '2026-12-04' : '2026-12-05';
    const z = {
      temperature_2m: -2 + (i % 24) / 6, apparent_temperature: -4 + (i % 24) / 6,
      relative_humidity_2m: 90, precipitation_probability: 5, precipitation: 0,
      weather_code: 3, cloud_cover: 100, wind_speed_10m: 8, wind_direction_10m: 240, uv_index: 0,
      cloud_cover_low: 100, cloud_cover_mid: 50, cloud_cover_high: 0,
      direct_radiation: 0, shortwave_radiation: 40,
    };
    H.time.push(`${den}T${String(i % 24).padStart(2, '0')}:00`);
    for (const k of Object.keys(z)) H[k].push(z[k]);
  }
  return {
    utc_offset_seconds: 3600, timezone: 'Europe/Prague', elevation: 470,
    current: {
      temperature_2m: 1.2, apparent_temperature: -1.1, weather_code: 3,
      cloud_cover_low: 100, cloud_cover_mid: 50, cloud_cover_high: 0,
      direct_radiation: 0, shortwave_radiation: 40,
    },
    hourly: H,
    daily: {
      time: ['2026-12-04', '2026-12-05'], weather_code: [3, 3],
      temperature_2m_max: [2, 3], temperature_2m_min: [-2, -1],
      precipitation_probability_max: [10, 20],
      sunrise: ['2026-12-04T07:45', '2026-12-05T07:46'],
      sunset: ['2026-12-04T16:02', '2026-12-05T16:02'],
    },
  };
}

const odpovedServeru = () => ({
  widget: widgetModel({ forecast: predpoved(), lang: 'cs', units: METRIC, nowMs: TED }),
});

// --- Adresa iframu ---

test('adresa Tachova z patičky tc-krestan.cz se přečte celá', () => {
  const p = parametryVlozeni('?lat=49.795&lon=12.633&lang=cs&misto=Tachov');
  assert.deepEqual(p, { lat: 49.795, lon: 12.633, lang: 'cs', misto: 'Tachov', ok: true });
});

test('NULOVÝ OSTROV: bez souřadnic widget nic nestahuje (R28)', () => {
  for (const q of ['', '?misto=Tachov', '?lat=&lon=', '?lat=0&lon=0', '?lat=abc&lon=12', '?lat=95&lon=12']) {
    assert.equal(parametryVlozeni(q).ok, false, q);
  }
});

test('neznámý nebo chybějící jazyk = čeština, angličtina projde', () => {
  assert.equal(parametryVlozeni('?lat=49.8&lon=12.6').lang, 'cs');
  assert.equal(parametryVlozeni('?lat=49.8&lon=12.6&lang=xx').lang, 'cs');
  assert.equal(parametryVlozeni('?lat=49.8&lon=12.6&lang=en').lang, 'en');
});

test('jméno místa: bez mezer navíc a nejvýš MAX_DELKA_MISTA znaků', () => {
  assert.equal(parametryVlozeni('?misto=%20%20Tachov%20%20u%20M%C3%BD%C5%A1e%20').misto, 'Tachov u Mýše');
  assert.equal(parametryVlozeni(`?misto=${'x'.repeat(100)}`).misto.length, MAX_DELKA_MISTA);
});

test('data jdou z VLASTNÍHO /api/widget, ne z cizí domény (R2)', () => {
  const a = adresaDat({ lat: 49.795, lon: 12.633, lang: 'cs' });
  assert.ok(a.startsWith('/api/widget?'), a);
  assert.equal(a, '/api/widget?lat=49.795&lon=12.633&lang=cs');
});

// --- Co se nakreslí ---

test('widget říká totéž co widget na ploše: teplota, ikona, slovo, max/min z widgetModel', () => {
  const s = odpovedServeru();
  const o = obsahVlozeni(s, { nowMs: TED, lang: 'cs', misto: 'Tachov', timeZone: 'Europe/Prague' });
  assert.equal(o.teplota, s.widget.teplota);
  assert.equal(o.ikona, s.widget.ikona);
  assert.equal(o.popis, s.widget.popis);
  assert.deepEqual(o.doplnky, [s.widget.pocitove, s.widget.maxMin]);
  assert.equal(o.veta, s.widget.veta);
  assert.equal(o.hodiny.length, EMBED_HODIN);
  assert.deepEqual(o.hodiny[0], { cas: s.widget.hodiny[0].cas, ikona: s.widget.hodiny[0].ikona, teplota: s.widget.hodiny[0].teplota });
  assert.equal(o.aktualizovano, 'Aktualizováno 10:20');
  assert.equal(o.popisek, 'Počasí pro Tachov');
});

test('bez odpovědi, s `widget: null` nebo bez teploty = není co ukázat', () => {
  assert.equal(obsahVlozeni(null, { nowMs: TED, lang: 'cs' }), null);
  assert.equal(obsahVlozeni({ widget: null }, { nowMs: TED, lang: 'cs' }), null);
  assert.equal(obsahVlozeni({ widget: { teplota: '' } }, { nowMs: TED, lang: 'cs' }), null);
});

test('🚨 věta po své platnosti zmizí (stránka otevřená od rána)', () => {
  const s = odpovedServeru();
  s.widget.veta = 'Od 15:00 déšť';
  s.widget.vetaDo = TED + 60_000;
  assert.equal(obsahVlozeni(s, { nowMs: TED, lang: 'cs' }).veta, 'Od 15:00 déšť');
  assert.equal(obsahVlozeni(s, { nowMs: TED + 120_000, lang: 'cs' }).veta, '');
});

test('uběhlé hodiny se po výpadku neukazují', () => {
  const s = odpovedServeru();
  const pozdeji = s.widget.hodiny[3].ms;
  const o = obsahVlozeni(s, { nowMs: pozdeji, lang: 'cs' });
  assert.equal(o.hodiny[0].cas, s.widget.hodiny[3].cas);
});

test('čas „Aktualizováno" česky i anglicky', () => {
  assert.equal(casVydani(TED, 'cs', 'Europe/Prague'), '10:20');
  assert.equal(casVydani(TED, 'en', 'Europe/Prague'), '10:20');
});

test('obnova nejdřív po 10 min — stejně dlouho drží /api/widget CDN', () => {
  assert.equal(OBNOVA_MS, 600_000);
});

// --- Stránka v cizím webu ---

test('🚨 stránka nic neukládá a nesahá na cookies', () => {
  for (const f of ['embed.js', 'lib/embed.js']) {
    const s = web(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    for (const zakazane of ['localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'serviceWorker', 'caches.']) {
      assert.ok(!s.includes(zakazane), `${f}: ${zakazane}`);
    }
  }
  assert.ok(web('embed.js').includes("credentials: 'omit'"));
});

test('🚨 CSP pustí jen vlastní doménu a stránka nic cizího nenačítá', () => {
  const h = web('embed.html');
  const csp = h.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
  assert.ok(csp.includes("default-src 'none'"), csp);
  for (const d of ['script-src', 'style-src', 'connect-src', 'img-src']) {
    assert.match(csp, new RegExp(`${d} 'self'(;|$)`), d);
  }
  // Jediná absolutní adresa je odkaz na meteotrace.com (klepnutí, ne načtení).
  const bezKomentaru = h.replace(/<!--[\s\S]*?-->/g, '');
  const adresy = bezKomentaru.match(/(src|href)="[^"]+"/g);
  for (const a of adresy) {
    assert.ok(!/https?:/.test(a) || a === 'href="https://meteotrace.com/"', a);
  }
  assert.match(bezKomentaru, /target="_blank" rel="noopener"/);
});

test('kontrast podle WCAG: černá na bílé 21, stejné barvy 1', () => {
  assert.equal(kontrast('#000000', '#ffffff'), 21);
  assert.equal(kontrast('#ffffff', '#000000'), 21);
  assert.equal(kontrast('#777777', '#777777'), 1);
  // Výchozí barvy samy musí projít, jinak by widget zahodil i vlastní motiv.
  assert.ok(kontrast(VYCHOZI_BARVY.text, VYCHOZI_BARVY.pozadi) >= MIN_KONTRAST);
  assert.ok(kontrast(VYCHOZI_BARVY.akcent, VYCHOZI_BARVY.pozadi) >= MIN_KONTRAST);
});

test('barvy vzhledu webu: hex s %23 i bez, krátký i dlouhý tvar', () => {
  const { barvy, zamitnuto } = barvyVlozeni('?lat=49.8&lon=12.6&pozadi=f5efe4&text=%233B2F22&akcent=8a4b16');
  assert.deepEqual(barvy, { pozadi: '#f5efe4', text: '#3b2f22', akcent: '#8a4b16' });
  assert.deepEqual(zamitnuto, []);
  assert.deepEqual(barvyVlozeni('?pozadi=000&text=fff').barvy, { pozadi: '#000000', text: '#ffffff' });
  assert.deepEqual(barvyVlozeni('?lat=49.8&lon=12.6').barvy, {}, 'bez parametrů zůstanou výchozí');
});

test('🚨 nečitelné barvy widget nepřevezme a ŘEKNE proč', () => {
  // Béžová na béžové: teplota by nešla přečíst.
  const a = barvyVlozeni('?pozadi=f5efe4&text=e8dcc8');
  assert.deepEqual(a.barvy, {});
  assert.match(a.zamitnuto.join(), /kontrast/);
  // Jen pozadí, tmavé: výchozí tmavý text by na něm zmizel.
  const b = barvyVlozeni('?pozadi=1b1b1b');
  assert.deepEqual(b.barvy, {});
  assert.equal(b.zamitnuto.length, 1);
  // Akcent se měří proti pozadí, které se OPRAVDU použije.
  const c = barvyVlozeni('?pozadi=1b1b1b&text=eeeeee&akcent=1a1a6e');
  assert.deepEqual(c.barvy, { pozadi: '#1b1b1b', text: '#eeeeee' });
  assert.match(c.zamitnuto.join(), /akcent/);
  // Nesmysl a pokus o vložení CSS.
  const d = barvyVlozeni('?pozadi=red&text=000;background:url(x)');
  assert.deepEqual(d.barvy, {});
  assert.equal(d.zamitnuto.length, 2);
});

test('zpráva o výšce: celé pixely nahoru, nesmysl se neposílá', () => {
  assert.deepEqual(zpravaVysky(205.2), { type: TYP_VYSKY, vyska: 206 });
  assert.equal(TYP_VYSKY, 'meteotrace:vyska', 'typ zprávy je v návodu na cizím webu, neměnit');
  for (const zle of [NaN, 0, 10, 5000, 'x', undefined]) assert.equal(zpravaVysky(zle), null, String(zle));
});

test('🚨 výška jde rodiči jen jako číslo, barvy jen přes CSSOM (CSP)', () => {
  const s = web('embed.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.match(s, /window\.parent\.postMessage\(zprava, '\*'\)/);
  assert.ok(!/postMessage\([^)]*(location|document|posledni)/.test(s), 'rodič nesmí dostat nic jiného než výšku');
  assert.match(s, /setProperty\('--pozadi'/);
  assert.ok(!s.includes('setAttribute(\'style\''), 'atribut style by CSP zakázala');
  const css = web('embed.css');
  assert.match(css, /\.meri \.vlozeni \{ min-height: 0; \}/, 'bez toho by se měřila výška iframu, ne obsahu');
  // Natvrdo zapsaná barva mimo proměnné by přebila barvy webu.
  const mimoKoren = css.replace(/:root \{[\s\S]*?\}/, '');
  assert.ok(!/#[0-9a-f]{3,6}\b/i.test(mimoKoren), 'barvy jen přes proměnné');
  assert.match(web('embed.html'), /meteotrace:vyska/, 'návod pro správce webu v komentáři');
});

test('jazykové texty widgetu existují v en i cs', async () => {
  const { t } = await import('../web/lib/i18n.js');
  for (const k of ['label', 'updated', 'unavailable', 'noPlace', 'source', 'sourceTitle']) {
    for (const l of ['en', 'cs']) assert.notEqual(t(`embed.${k}`, l), `embed.${k}`, `${l} ${k}`);
  }
});
