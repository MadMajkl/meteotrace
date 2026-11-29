/**
 * Samotest „teď" podle radaru (`web/lib/radar-now.js`).
 *
 * Miki 26. 11. 2026: všechny appky hlásily sněžení, MeteoTrace „zataženo".
 * Bez prohlížeče a bez sítě; skutečný den je v `test/data/snih-tyn-2026-11-26.json`.
 * Spuštění:  npm run selftest:logic
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { coHlasiRadar, kodTed, KOD_SNIH, KOD_DEST, KOD_BOURKA } from '../web/lib/radar-now.js';
import { buildStationView } from '../web/lib/station.js';
import { odpovedProMisto } from '../web/lib/storm-watch.js';
import { odpovedDeste } from '../web/lib/rain-watch.js';
import { METRIC } from '../web/lib/units.js';

/** Odpověď `/api/storm` pro místo tak, jak ji skládá `filterByPlace`. */
const odpoved = (dest, bourka = null) => ({
  stav: bourka ? 'bourka' : 'klid', bourka, tichoMin: 120, dest,
});

/* ============================================================
   CO RADAR HLÁSÍ
   ============================================================ */

test('radar: „prší" a „právě začalo" jsou srážky TEĎ, druh podle teploty', () => {
  assert.equal(coHlasiRadar(odpoved({ stav: 'prsi' })), 'dest');
  assert.equal(coHlasiRadar(odpoved({ stav: 'prsi', druh: 'snih' })), 'snih');
  assert.equal(coHlasiRadar(odpoved({ stav: 'dest', za: 0, zacalo: true, druh: 'snih' })), 'snih');
});

test('🚨 radar: srážky, které teprve přijdou, nejsou „teď"', () => {
  // „Za 15 min začne sněžit" je upozornění, ne počasí za oknem.
  assert.equal(coHlasiRadar(odpoved({ stav: 'dest', za: 15, druh: 'snih' })), null);
  // ⚠️ `za: 0` bez `zacalo` je předpověď, která měla dorazit — ne pozorování.
  assert.equal(coHlasiRadar(odpoved({ stav: 'dest', za: 0 })), null);
});

test('🚨 radar: sucho, nevím, mimo a výpadek neřeknou NIC', () => {
  for (const stav of ['sucho', 'nevim', 'mimo']) {
    assert.equal(coHlasiRadar(odpoved({ stav })), null, stav);
  }
  assert.equal(coHlasiRadar(null), null);
  assert.equal(coHlasiRadar({}), null);
  assert.equal(coHlasiRadar({ stav: 'nevim', bourka: null }), null);
});

test('radar: bouřka jen TADY a teď, ne bouřka, která se blíží', () => {
  const tady = { za: 0, km: 2, smer: 'Z', sila: 52, text: '' };
  assert.equal(coHlasiRadar(odpoved({ stav: 'sucho' }, tady)), 'bourka');
  assert.equal(coHlasiRadar(odpoved({ stav: 'sucho' }, { ...tady, za: 20, km: 30 })), null);
  // Předpověď, která „už měla dorazit" (za 0), s jádrem 30 km daleko: ne tady.
  assert.equal(coHlasiRadar(odpoved({ stav: 'sucho' }, { ...tady, km: 30 })), null);
});

/* ============================================================
   KÓD POČASÍ
   ============================================================ */

test('🚨 kód: model „zataženo", radar vidí sníh → sněžení podle radaru', () => {
  assert.deepEqual(kodTed(3, odpoved({ stav: 'prsi', druh: 'snih' })), { code: KOD_SNIH, podleRadaru: true });
  assert.deepEqual(kodTed(2, odpoved({ stav: 'prsi' })), { code: KOD_DEST, podleRadaru: true });
  assert.deepEqual(kodTed(0, odpoved({ stav: 'sucho' }, { za: 0, km: 1 })), { code: KOD_BOURKA, podleRadaru: true });
});

test('🚨 kód: radar srážky PŘIDÁ, nikdy neubere', () => {
  // Model hlásí déšť, radar sucho (slabý déšť je pod prahem 24 dBZ, slabé
  // sněžení pod paprskem) → platí model.
  assert.deepEqual(kodTed(61, odpoved({ stav: 'sucho' })), { code: 61, podleRadaru: false });
  assert.deepEqual(kodTed(71, odpoved({ stav: 'nevim' })), { code: 71, podleRadaru: false });
  // Bez radaru vůbec: model jako dřív.
  assert.deepEqual(kodTed(3, null), { code: 3, podleRadaru: false });
});

test('kód: když srážky hlásí už model, nechá se jeho kód (nese sílu)', () => {
  assert.deepEqual(kodTed(65, odpoved({ stav: 'prsi' })), { code: 65, podleRadaru: false });
  assert.deepEqual(kodTed(75, odpoved({ stav: 'prsi', druh: 'snih' })), { code: 75, podleRadaru: false });
  // Bouřku s kroupami radarová „bouřka" neshodí na obyčejnou.
  assert.deepEqual(kodTed(96, odpoved({ stav: 'prsi' }, { za: 0, km: 1 })), { code: 96, podleRadaru: false });
  // Ale déšť z modelu + bouřka nad hlavou z radaru = bouřka.
  assert.deepEqual(kodTed(61, odpoved({ stav: 'prsi' }, { za: 0, km: 1 })), { code: KOD_BOURKA, podleRadaru: true });
});

/* ============================================================
   METEOSTANICE
   ============================================================ */

const NOW = Date.parse('2026-11-26T10:30:00Z');   // 11:30 v Týně
const ZATAZENO = {
  latitude: 49.53, longitude: 13.03, timezone: 'Europe/Prague', utc_offset_seconds: 3600,
  current: {
    temperature_2m: 0.4, apparent_temperature: -3.5, relative_humidity_2m: 93,
    precipitation: 0, weather_code: 3, cloud_cover: 100,
    cloud_cover_low: 100, cloud_cover_mid: 80, cloud_cover_high: 40,
    wind_speed_10m: 12, wind_direction_10m: 300, wind_gusts_10m: 25,
    pressure_msl: 1012, surface_pressure: 965,
  },
  hourly: {
    time: ['2026-11-26T11:00', '2026-11-26T12:00'],
    temperature_2m: [0.4, 0.6], weather_code: [3, 3], precipitation: [0, 0],
    precipitation_probability: [20, 20],
  },
  daily: {
    time: ['2026-11-26'], sunrise: ['2026-11-26T07:31'], sunset: ['2026-11-26T16:11'],
    temperature_2m_max: [1], temperature_2m_min: [-2], weather_code: [3],
  },
};

test('🚨 meteostanice: Týn 26. 11. — model „Zataženo", radar „Sněžení" a řekne to', () => {
  const bez = buildStationView({ forecast: ZATAZENO, lang: 'cs', units: METRIC, nowMs: NOW });
  assert.equal(bez.current.condition, 'Zataženo');
  assert.equal(bez.current.podleRadaru, false);

  const s = buildStationView({
    forecast: ZATAZENO, lang: 'cs', units: METRIC, nowMs: NOW,
    radar: odpoved({ stav: 'dest', za: 0, zacalo: true, druh: 'snih' }),
  });
  assert.equal(s.current.condition, 'Sněžení');
  assert.equal(s.current.code, KOD_SNIH);
  assert.equal(s.current.podleRadaru, true);
  assert.equal(s.current.icon, '🌨️');
  // Množství dál z modelu — proto appka píše „podle radaru".
  assert.equal(s.current.precipMm, 0);
});

test('meteostanice: radar „sucho" na sněžení z modelu nesáhne', () => {
  const snih = { ...ZATAZENO, current: { ...ZATAZENO.current, weather_code: 71 } };
  const s = buildStationView({
    forecast: snih, lang: 'cs', units: METRIC, nowMs: NOW, radar: odpoved({ stav: 'sucho' }),
  });
  assert.equal(s.current.condition, 'Sněžení');
  assert.equal(s.current.podleRadaru, false);
});

/* ============================================================
   SKUTEČNÝ DEN: podklad ČHMÚ z 26. 11. 2026 nad Týnem
   ============================================================ */

const TYN = JSON.parse(readFileSync(new URL('./data/snih-tyn-2026-11-26.json', import.meta.url), 'utf8'));
const MRZNE = { t: 0.1, tw: -0.6 };
/** Odpověď `/api/storm` pro Týn — týmiž funkcemi, kterými ji skládá server. */
const zTynu = (k, faze = MRZNE) => {
  const params = { lat: String(TYN.misto.lat), lon: String(TYN.misto.lon), lang: 'cs' };
  const { podklad, nowMs } = TYN[k];
  return { ...odpovedProMisto(podklad, params, nowMs), dest: odpovedDeste(podklad, params, nowMs, faze) };
};

test('🚨 skutečný den, Týn: 11:20 zataženo, 11:30 i 12:00 sněžení podle radaru', () => {
  assert.equal(kodTed(3, zTynu('pred')).podleRadaru, false);
  assert.deepEqual(kodTed(3, zTynu('zacalo')), { code: KOD_SNIH, podleRadaru: true });
  assert.deepEqual(kodTed(3, zTynu('snezi')), { code: KOD_SNIH, podleRadaru: true });
  // Bez teploty v místě nevíme, že je to sníh — a déšť (24 dBZ) radar nevidí.
  assert.equal(kodTed(3, zTynu('snezi', null)).podleRadaru, false);
});
