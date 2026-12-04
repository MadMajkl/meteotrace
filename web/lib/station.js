/**
 * Meteostanice — převod odpovědi API na to, co se zobrazí.
 *
 * ⚠️ ČISTÝ MODUL. Bez DOM, bez sítě. Dostane syrová data, jazyk a jednotky
 * a vrátí hotové texty. UI je pak jen rozmístí — a všechno zajímavé se dá
 * otestovat bez prohlížeče.
 *
 * ────────────────────────────────────────────────────────────────────────
 * 🚨 ČAS SE UKAZUJE V MÍSTĚ, KTERÉ SE PROHLÍŽÍ, NE TAM, KDE STOJÍ TELEFON.
 *
 * Open-Meteo s `timezone=auto` vrací časy jako `"2026-08-21T14:00"` — BEZ
 * značky pásma. `Date.parse()` takový řetězec vyloží podle pásma ZAŘÍZENÍ,
 * takže Čech koukající na počasí v New Yorku by viděl časy posunuté o šest
 * hodin. Proto se k času vždy připočítá `utc_offset_seconds` z odpovědi
 * a formátuje se s `timeZone` toho místa.
 *
 * Uvnitř se pracuje s epoch ms (UTC), stejně jako v ETA jádru.
 * ────────────────────────────────────────────────────────────────────────
 */

'use strict';

import { t, tf } from './i18n.js';
import {
  formatTemp, formatWind, formatWindValue, formatPrecip, formatPressure, formatElevation, windDirKey,
} from './units.js';
import { jeNarazSilny, narazTon } from './tile-tone.js';
import { weatherKey, weatherIcon, weatherKeyWithClouds, weatherIconWithClouds, isPrecipitation } from './weather-code.js';
import { moonPhase } from './moon.js';
import { dayShift } from './when.js';
import { kodTed } from './radar-now.js';

/**
 * Naivní čas z Open-Meteo → epoch ms.
 *
 * @param {string} naive  např. '2026-08-21T14:00'
 * @param {number} utcOffsetSeconds  z pole `utc_offset_seconds` odpovědi
 * @returns {number|null}
 */
export function parseLocalTime(naive, utcOffsetSeconds = 0) {
  if (typeof naive !== 'string') return null;
  // Přidáním 'Z' se řetězec vyloží jako UTC — a odečtením posunu se z něj
  // stane skutečný okamžik. Bez toho by se použilo pásmo zařízení.
  const asUtc = Date.parse(naive.length === 16 ? `${naive}:00Z` : `${naive}Z`);
  if (!Number.isFinite(asUtc)) return null;
  return asUtc - utcOffsetSeconds * 1000;
}

/** Hodina a minuta v pásmu daného místa. */
export function formatClock(ms, timeZone, locale) {
  if (!Number.isFinite(ms)) return '-';
  return new Intl.DateTimeFormat(locale || 'en', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timeZone || 'UTC',
  }).format(new Date(ms));
}

/** Zkratka dne v týdnu v pásmu daného místa. */
export function formatWeekday(ms, timeZone, locale) {
  if (!Number.isFinite(ms)) return '-';
  return new Intl.DateTimeFormat(locale || 'en', {
    weekday: 'short', timeZone: timeZone || 'UTC',
  }).format(new Date(ms));
}

/**
 * Zkratka dne v týdnu pro KALENDÁŘNÍ datum z `daily.time` (`'2026-10-26'`).
 *
 * 🚨 Den se čte z data, ne z okamžiku. Open-Meteo posouvá celou odpověď
 * jedním `utc_offset_seconds` — tím, který platí TEĎ. Projde-li týdnem konec
 * letního času, je „půlnoc 26. 10." podle letního posunu v Praze 25. 10.
 * ve 23:00 a karta na sedm dní ukázala dvě neděle (Miki, 22. 10. 2026).
 */
export function formatDateWeekday(isoDate, locale) {
  const ms = typeof isoDate === 'string' ? Date.parse(`${isoDate.slice(0, 10)}T12:00:00Z`) : NaN;
  return formatWeekday(ms, 'UTC', locale);
}

/**
 * Je v daném místě den? Podle východu a západu slunce, ne podle hodin —
 * v červnu je v Norsku v jedenáct večer světlo.
 */
export function isDaylight(ms, sunriseMs, sunsetMs) {
  if (!Number.isFinite(sunriseMs) || !Number.isFinite(sunsetMs)) return true;
  return ms >= sunriseMs && ms < sunsetMs;
}

/* ============================================================
   PYL
   ============================================================ */

/**
 * Prahy koncentrace pylu (zrn/m³) pro čtyři stupně.
 * Liší se druh od druhu — bříza obtěžuje při desetkrát nižší koncentraci než trávy.
 */
const POLLEN_THRESHOLDS = {
  alder:   [10, 50, 150],
  birch:   [10, 50, 150],
  grass:   [20, 50, 200],
  mugwort: [10, 30, 100],
  olive:   [20, 80, 200],
  ragweed: [5, 20, 60],
};

export const POLLEN_SPECIES = Object.keys(POLLEN_THRESHOLDS);

/**
 * Koncentrace → klíč stupně, nebo null když data chybí.
 *
 * 🚨 NULA NENÍ „nízká", je to „žádný". Dřív dostaly všechny druhy stupeň
 * „nízká" bez ohledu na hodnotu, takže v srpnu hlásila appka nízkou olši,
 * břízu i olivu — druhy, které tou dobou nekvetou a v Česku (oliva) ani
 * nerostou. Šest řádků se stejným slovem vypadá jako vymyšlená data
 * a alergik z toho nepozná to jediné, co ho zajímá: co dnes lítá.
 */
export function pollenLevel(species, value) {
  if (value == null || !Number.isFinite(value)) return null;
  const th = POLLEN_THRESHOLDS[species];
  if (!th) return null;
  if (value <= 0) return 'none';
  if (value < th[0]) return 'low';
  if (value < th[1]) return 'moderate';
  if (value < th[2]) return 'high';
  return 'veryHigh';
}

/* ============================================================
   SESTAVENÍ POHLEDU
   ============================================================ */

/**
 * @param {object} a
 * @param {object} a.forecast   odpověď /api/forecast
 * @param {object} [a.air]      odpověď /api/air
 * @param {string} a.lang
 * @param {object} a.units
 * @param {number} a.nowMs
 * @param {number} [a.hours=24]
 * @param {object} [a.radar]    odpověď /api/storm pro místo — „teď" podle radaru
 */
export function buildStationView(a) {
  // 🚨 48 hodin, ne 24. Data na sedm dní se stahují tak jako tak (jedno
  // volání), takže delší pruh nestojí ani dotaz navíc — a pilotovi, který
  // v pátek plánuje sobotní let, je čtyřiadvacet hodin k ničemu.
  // Víc než dva dny už po hodinách nikdo nečte; od toho je sedmidenní výhled.
  const { forecast, air, lang, units, nowMs, hours = 48, radar = null } = a;
  if (!forecast || !forecast.hourly) return null;

  const tz = forecast.timezone || 'UTC';
  const off = forecast.utc_offset_seconds || 0;
  const H = forecast.hourly;
  const D = forecast.daily || {};

  const hourMs = (H.time || []).map((s) => parseLocalTime(s, off));
  const sunrise = (D.sunrise || []).map((s) => parseLocalTime(s, off));
  const sunset = (D.sunset || []).map((s) => parseLocalTime(s, off));

  // Aktuální hodina = ta nejbližší, ne první v poli. Odpověď může začínat
  // půlnocí, i když je odpoledne.
  const iNow = nearestIndex(hourMs, nowMs);
  const day = isDaylight(nowMs, sunrise[0], sunset[0]);

  // Hodinový pruh a u každé hodiny, kolikátý je to den od začátku pruhu.
  // 🚨 Den se láme podle KALENDÁŘE MÍSTA, jako se vypisují hodiny — ne podle
  // `utc_offset_seconds`. Ten platí jen teď; po konci letního času by předěl
  // dostala dlaždice „23:00" a nesla by jméno včerejška.
  const pruh = hourMs.slice(iNow, iNow + hours);
  const denPruhu = pruh.map((ms) => dayShift(ms, pruh[0], tz));

  const cur = forecast.current || {};
  // 🚨 „Teď" smí opravit radar ČHMÚ — když u místa vidí srážky, které model
  // nehlásí (Týn 26. 11. 2026: model „zataženo", venku sněžilo). Jen přidat,
  // nikdy ubrat; proč, viz `radar-now.js`. Všechno níž (ikona, slovo, hláška,
  // „kde nejblíž prší") se pak řídí opraveným kódem.
  const ted = kodTed(pick(cur.weather_code, H.weather_code?.[iNow]), radar);
  const code = ted.code;

  // Oblačnost po patrech. Nízká zakrývá, vysoká jen zastírá.
  const patra = {
    code,
    low: pick(cur.cloud_cover_low, H.cloud_cover_low?.[iNow]),
    mid: pick(cur.cloud_cover_mid, H.cloud_cover_mid?.[iNow]),
    high: pick(cur.cloud_cover_high, H.cloud_cover_high?.[iNow]),
    // 🚨 Záření rozhoduje o tom, jestli je slunce VIDĚT. Oblačnost je
    // jen zástupný ukazatel — sto procent cirru slunce propustí.
    direct: pick(cur.direct_radiation, H.direct_radiation?.[iNow]),
    total: pick(cur.shortwave_radiation, H.shortwave_radiation?.[iNow]),
    isDay: day,
  };

  return {
    timeZone: tz,

    /**
     * Nadmořská výška místa.
     *
     * ⚠️ Není to výška, kterou uživatel zadal — je to výška bodu
     * z výškového modelu, ze kterého počítá i předpověď. Proto patří
     * k teplotě: vysvětluje ji. Osmnáct stupňů ve 400 metrech je jiná
     * zpráva než osmnáct stupňů u moře.
     */
    elevation: Number.isFinite(forecast?.elevation)
      ? formatElevation(forecast.elevation, units, lang) : null,
    elevationM: Number.isFinite(forecast?.elevation) ? forecast.elevation : null,

    current: {
      // 🚨 Patra oblačnosti rozhodují o SLOVĚ, ne o číslech. Zataženo jen
      // vysoko není zataženo — viz `jenZavoj()` a Michalova stížnost
      // z 27. 8. 2026, kdy appka psala „Zataženo" do slunečného večera.
      icon: weatherIconWithClouds(patra, day),
      condition: t(`weather.${weatherKeyWithClouds(patra)}`, lang),
      temp: formatTemp(pick(cur.temperature_2m, H.temperature_2m?.[iNow]), units, lang),
      feelsLike: formatTemp(pick(cur.apparent_temperature, H.apparent_temperature?.[iNow]), units, lang),
      wind: formatWind(pick(cur.wind_speed_10m, H.wind_speed_10m?.[iNow]), units, lang),
      windDir: dirText(pick(cur.wind_direction_10m, H.wind_direction_10m?.[iNow]), lang),
      windDirLong: dirLong(pick(cur.wind_direction_10m, H.wind_direction_10m?.[iNow]), lang),
      gusts: formatWind(pick(cur.wind_gusts_10m, H.wind_gusts_10m?.[iNow]), units, lang),
      humidity: pct(pick(cur.relative_humidity_2m, H.relative_humidity_2m?.[iNow]), lang),
      precip: formatPrecip(pick(cur.precipitation, H.precipitation?.[iNow]), units, lang),
      cloudCover: pct(pick(cur.cloud_cover, H.cloud_cover?.[iNow]), lang),
      uvIndex: numOrDash(H.uv_index?.[iNow], lang),
      // ⚠️ A taky číslo, ne jen text. Podle něj se dlaždice podbarvuje —
      // z „4,1" se rozhodovat nedá a v angličtině je to navíc „4.1".
      uvIndexNum: Number.isFinite(H.uv_index?.[iNow]) ? H.uv_index[iNow] : null,
      // Tlak přepočtený na hladinu moře (letecky QNH). Jen tenhle se dá
      // srovnávat mezi místy — údaj naměřený ve 400 m n. m. je vždycky
      // nižší, aniž by to o počasí něco říkalo.
      pressure: formatPressure(pick(cur.pressure_msl, H.pressure_msl?.[iNow]), units, lang),
      // ⚠️ A vedle toho tlak, který je opravdu tady. Rozdíl je při 400 m
      // skoro 45 hPa, takže bez rozlišení by jedno z čísel muselo lhát.
      pressureLocal: formatPressure(pick(cur.surface_pressure, H.surface_pressure?.[iNow]), units, lang),
      pressureHpa: pick(cur.pressure_msl, H.pressure_msl?.[iNow]) ?? null,
      // Stupně, ne text — podle nich se natáčí větrná růžice.
      windDeg: pick(cur.wind_direction_10m, H.wind_direction_10m?.[iNow]) ?? null,
      updated: tf('now.updated', { time: formatClock(nowMs, tz, lang) }, lang),
      // ⚠️ Čísla, ne texty. Podle nich se rozhoduje (hlášky, prahy);
      // z „12,5 km/h" se počítat nedá.
      windKmh: pick(cur.wind_speed_10m, H.wind_speed_10m?.[iNow]) ?? null,
      windDirKey: windDirKey(pick(cur.wind_direction_10m, H.wind_direction_10m?.[iNow])) || '',
      gustKmh: pick(cur.wind_gusts_10m, H.wind_gusts_10m?.[iNow]) ?? null,
      tempC: pick(cur.temperature_2m, H.temperature_2m?.[iNow]) ?? null,
      // Pocitovka jako číslo — widget ji píše zkráceně („12°"), z „12 °C" to nejde.
      feelsC: pick(cur.apparent_temperature, H.apparent_temperature?.[iNow]) ?? null,
      cloudPct: pick(cur.cloud_cover, H.cloud_cover?.[iNow]) ?? null,
      // Patra zvlášť: podle nich se pozná, jestli je slunce vidět.
      cloudLow: patra.low ?? null,
      cloudMid: patra.mid ?? null,
      cloudHigh: patra.high ?? null,
      directW: patra.direct ?? null,
      totalW: patra.total ?? null,
      precipMm: pick(cur.precipitation, H.precipitation?.[iNow]) ?? null,
      code,
      // Kód dosadil radar, ne model. Appka to musí ŘÍCT — jinak „Sněžení"
      // vedle „Srážky 0 mm" (z modelu) vypadá jako chyba.
      podleRadaru: ted.podleRadaru,
      isDay: day,
    },

    // Fáze Měsíce se POČÍTÁ, nestahuje — je to astronomie, ne předpověď.
    // Nemá výpadky, nemá kvótu a nepotřebuje k tomu nikoho dalšího.
    moon: (() => {
      const f = moonPhase(nowMs);
      if (!f) return null;
      return {
        icon: f.ikona,
        label: t(`moonPhase.${f.klic}`, lang),
        // Čísla pro kreslený kotouč: kolik svítí a jestli dorůstá.
        // ⚠️ `podil` je poloha v cyklu (0 nov, 0,5 úplněk), `osvetleni`
        // je osvětlená část kotouče. Splést je znamená nakreslit úplněk
        // v novu — proto se sem předává obojí pojmenovaně.
        osvetleni: f.osvetleni,
        dorusta: f.podil < 0.5,
        // ⚠️ Poloha v cyklu se posílá i syrová: podle ní se kreslí šipka
        // „dorůstá / couvá", která u úplňku a novu ZÁMĚRNĚ chybí. Ze
        // samotného `dorusta` by to nešlo — je to `true` i v novu.
        podil: f.podil,
        // Osvětlení se zaokrouhluje na celá procenta — desetiny by
        // předstíraly přesnost, kterou střední synodický měsíc nemá.
        lit: pct(Math.round(f.osvetleni * 100), lang),
      };
    })(),

    /**
     * Kdy sem podle předpovědi dorazí déšť.
     *
     * 🚨 Michal 27. 8. 2026: *„pokud já vidím slunce, ty mi nemůžeš radit,
     * kam za sluncem, ale naopak kde prší… například blížící se frontu."*
     * Přesně tak. A na tuhle otázku nepotřebujeme ani jeden dotaz navíc —
     * hodinovou předpověď pro tohle místo už máme, jen se z ní dosud
     * nečetlo nic než pruh čísel.
     *
     * ⚠️ Dívá se jen dvanáct hodin dopředu. „Zaprší pozítří" není
     * blížící se fronta, to je jiná informace a patří do denního přehledu.
     */
    rainSoon: (() => {
      const DOHLED_HODIN = 12;
      const PRAH_PROCENT = 40;      // tentýž práh jako na trase
      for (let k = 0; k < DOHLED_HODIN; k += 1) {
        const i = iNow + k;
        if (i >= hourMs.length) break;
        const pst = H.precipitation_probability?.[i];
        const mm = H.precipitation?.[i];
        // 🚨 I kód hodiny: mrholení s 0 mm je pořád mrholení (`isPrecipitation`).
        const prsi = (Number.isFinite(pst) && pst >= PRAH_PROCENT)
          || (Number.isFinite(mm) && mm > 0.2)
          || isPrecipitation(H.weather_code?.[i]);
        if (!prsi) continue;
        // Nula hodin = prší teď; o tom se nemluví jako o příchodu.
        if (k === 0) return null;
        return { hours: k, time: formatClock(hourMs[i], tz, lang) };
      }
      return null;
    })(),

    /**
     * Kdy podle předpovědi přestane pršet.
     *
     * 🚨 Protějšek `rainSoon`, a chyběl. Michal 29. 8. 2026: *„to samé
     * o pěkném počasí, pokud prší, jestli už je slunce v dohlednu a jestli
     * jde k nám nebo nás mine a bude dál ošklivě."* Kdo stojí v dešti,
     * nepotřebuje vědět, kde je sucho — potřebuje vědět, jestli to přejde.
     *
     * ⚠️ Vrací `null` VE DVOU RŮZNÝCH PŘÍPADECH a volající je musí umět
     * rozlišit: buď teď neprší (není co končit), nebo prší a dvanáct hodin
     * dopředu to nekončí. Od toho je `prsiTed` — bez něj by „nevíme"
     * vypadalo jako „hned to přejde".
     */
    clearSoon: (() => {
      const DOHLED_HODIN = 12;
      const PRAH_PROCENT = 40;      // tentýž práh jako u příchodu deště
      const prsiVHodine = (i) => {
        const pst = H.precipitation_probability?.[i];
        const mm = H.precipitation?.[i];
        return (Number.isFinite(pst) && pst >= PRAH_PROCENT)
          || (Number.isFinite(mm) && mm > 0.2)
          || isPrecipitation(H.weather_code?.[i]);
      };

      if (!prsiVHodine(iNow)) return { prsiTed: false, hours: null, time: '' };

      for (let k = 1; k < DOHLED_HODIN; k += 1) {
        const i = iNow + k;
        if (i >= hourMs.length) break;
        if (prsiVHodine(i)) continue;
        return { prsiTed: true, hours: k, time: formatClock(hourMs[i], tz, lang) };
      }
      // Prší a v dohledu to nekončí. To je odpověď, ne mezera.
      return { prsiTed: true, hours: null, time: '' };
    })(),

    sun: {
      sunrise: formatClock(sunrise[0], tz, lang),
      sunset: formatClock(sunset[0], tz, lang),
      // ⚠️ A taky jako OKAMŽIKY, ne jen jako text. Podle nich se dlaždice
      // rozhoří, když východ nebo západ zrovna probíhá (`soumrakPodil`).
      // Z „06:12" se počítat nedá a odečítat místní časy se nesmí:
      // poslední březnová neděle má 23 hodin. Epoch ms, jako v `eta.js`.
      sunriseMs: sunrise[0] ?? null,
      sunsetMs: sunset[0] ?? null,
    },

    hourly: pruh.map((ms, k) => {
      const i = iNow + k;
      const c = H.weather_code?.[i];
      // ⚠️ U dvoudenního pruhu musí být poznat, kde končí dnešek. Osmačtyřicet
      // stejných dlaždic s časy 0–23 a znovu 0–23 je bludiště: „v 8:00" se
      // pak dá číst jako dnes i zítra. Proto se první hodina nového dne
      // označí jménem dne.
      const denZacina = k > 0 && denPruhu[k] !== denPruhu[k - 1];
      return {
        timeMs: ms,
        time: formatClock(ms, tz, lang),
        // Zítřek se řekne slovem, další dny zkratkou — „Zítra" se čte líp než „Pá".
        dayLabel: denZacina
          ? (denPruhu[k] === 1 ? t('forecast.tomorrow', lang) : formatWeekday(ms, tz, lang))
          : '',
        icon: weatherIcon(c, isDaylight(ms, sunrise[0], sunset[0])),
        // Kód jako číslo: widget podle něj pozná, jestli padá déšť, nebo sníh.
        code: Number.isInteger(c) ? c : null,
        temp: formatTemp(H.temperature_2m?.[i], units, lang),
        tempC: Number.isFinite(H.temperature_2m?.[i]) ? H.temperature_2m[i] : null,
        precipProb: pct(H.precipitation_probability?.[i], lang),
        precip: formatPrecip(H.precipitation?.[i], units, lang),
        ...vitrPredpovedi(H.wind_speed_10m?.[i], H.wind_gusts_10m?.[i], H.wind_direction_10m?.[i], units, lang),
      };
    }),

    daily: (D.time || []).map((s, i) => {
      const ms = parseLocalTime(s, off);
      return {
        timeMs: ms,
        // První dva dny se pojmenují slovem — „Dnes" se čte líp než „Pá".
        day: i === 0 ? t('forecast.today', lang)
           : i === 1 ? t('forecast.tomorrow', lang)
           : formatDateWeekday(s, lang),
        icon: weatherIcon(D.weather_code?.[i], true),
        hi: formatTemp(D.temperature_2m_max?.[i], units, lang),
        lo: formatTemp(D.temperature_2m_min?.[i], units, lang),
        precipProb: pct(D.precipitation_probability_max?.[i], lang),
        // Nejsilnější vítr dne a převládající směr. ⚠️ Starší odpověď
        // v mezipaměti tahle pole nemá — pak se vítr prostě neukáže.
        ...vitrPredpovedi(D.wind_speed_10m_max?.[i], D.wind_gusts_10m_max?.[i], D.wind_direction_10m_dominant?.[i], units, lang, { osmSmeru: true }),
      };
    }),

    pollen: buildPollen(air, lang),
    // Tři různé stavy, které se nesmí splést: něco lítá · nelítá nic ·
    // data nemáme. Bez toho by se karta v posledních dvou případech prostě
    // schovala a uživatel by nepoznal klid od výpadku.
    pollenStatus: pollenStatus(air),
  };
}

/**
 * @returns {'data'|'zadny'|'nedostupne'}
 */
function pollenStatus(air) {
  const cur = air?.current;
  if (!cur) return 'nedostupne';
  const hodnoty = POLLEN_SPECIES
    .map((s) => cur[`${s}_pollen`])
    .filter((v) => Number.isFinite(v));
  if (!hodnoty.length) return 'nedostupne';
  return hodnoty.some((v) => v > 0) ? 'data' : 'zadny';
}

function buildPollen(air, lang) {
  const cur = air?.current || {};
  const out = [];
  for (const species of POLLEN_SPECIES) {
    const value = cur[`${species}_pollen`];
    const level = pollenLevel(species, value);
    if (level === null) continue;                 // druh, který se tu neměří
    out.push({
      species,
      name: t(`pollen.${species}`, lang),
      level,
      levelText: t(`pollen.level.${level}`, lang),
      value,
    });
  }
  // Nejsilnější nahoru — kdo má alergii, chce to vidět hned. Nulové druhy
  // spadnou naspod: patří do výpisu (mlčet o nich by znamenalo, že uživatel
  // neví, jestli se neměří, nebo nelítají), ale nemají co překážet nahoře.
  const order = { veryHigh: 0, high: 1, moderate: 2, low: 3, none: 4 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}

/* ---------- drobné pomůcky ---------- */

/** První hodnota, která není null/undefined. Nula je platná hodnota! */
function pick(...values) {
  return values.find((v) => v != null && Number.isFinite(v)) ?? null;
}

function nearestIndex(list, target) {
  let best = 0, bestDiff = Infinity;
  for (let i = 0; i < list.length; i++) {
    const d = Math.abs(list[i] - target);
    if (d < bestDiff) { bestDiff = d; best = i; }
  }
  return best;
}

function pct(value, lang) {
  if (value == null || !Number.isFinite(value)) return '-';
  return `${new Intl.NumberFormat(lang, { maximumFractionDigits: 0 }).format(value)} %`;
}

function numOrDash(value, lang) {
  if (value == null || !Number.isFinite(value)) return '-';
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value);
}

/**
 * Vítr pro hodinu nebo den předpovědi (Miki 24. 10. 2026: *„v předpovědi na
 * víc dní a hodin není vůbec vítr zahrnutý a jeho směr"*).
 *
 * Čísla vedle textů: podle `windKmh` a `gustKmh` se barví střelka,
 * podle `windDeg` se natáčí. Bez rychlosti není co ukázat — prázdný
 * `wind` znamená „vítr nevíme", ne „bezvětří".
 */
function vitrPredpovedi(kmh, gustKmh, deg, units, lang, { osmSmeru = false } = {}) {
  const jeVitr = Number.isFinite(kmh);
  const jeNaraz = Number.isFinite(gustKmh);
  const jeSmer = Number.isFinite(deg);
  return {
    windKmh: jeVitr ? kmh : null,
    gustKmh: jeNaraz ? gustKmh : null,
    windDeg: jeSmer ? deg : null,
    wind: jeVitr ? formatWind(kmh, units, lang) : '',
    // ⚠️ U dne jen OSM směrů slovem („severozápadní", ne „severo-severozápadní").
    // Převládající směr za celý den je odhad a šestnáctinové jméno by na
    // 360 px odsunulo nárazy na další řádek. Přesný úhel nese střelka.
    windDirLong: dirLong(osmSmeru && jeSmer ? (Math.round(deg / 45) * 45) % 360 : deg, lang),
    gusts: jeNaraz ? formatWind(gustKmh, units, lang) : '',
    gustsValue: jeNaraz ? formatWindValue(gustKmh, units, lang) : '',
    // Náraz se píše, jen když něco přidává — stejný práh jako u bodu trasy.
    gustsMatter: jeNarazSilny(kmh, gustKmh),
    // Prudký náraz dostane barevný štítek (`pozor` / `zle` / `krize`).
    gustsTone: narazTon(kmh, gustKmh),
  };
}

/** Plné jméno směru — do bubliny nad zkratkou. */
function dirLong(degrees, lang) {
  const key = windDirKey(degrees);
  return key ? t(`windDirLong.${key}`, lang) : "";
}

function dirText(degrees, lang) {
  const key = windDirKey(degrees);
  return key ? t(`windDir.${key}`, lang) : '-';
}

/** Dotaz na předpověď — jediný zdroj je `forecast-query.js` (sdílí ho předstih při startu). */
export { FORECAST_PARAMS } from './forecast-query.js';

/** Parametry pro dotaz na pyl. */
export const AIR_PARAMS = {
  current: POLLEN_SPECIES.map((s) => `${s}_pollen`).join(','),
  timezone: 'auto',
};
