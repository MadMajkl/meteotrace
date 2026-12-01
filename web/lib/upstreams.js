/**
 * Katalog vzdálených zdrojů — jediné místo, kde je napsáno, kam proxy smí sáhnout.
 *
 * ⚠️ ČISTÝ MODUL BEZ ZÁVISLOSTÍ. Žádné DOM, žádná síť, žádné knihovny.
 * Nic tady nestahuje — jen to skládá adresy a hlídá pravidla. Díky tomu se
 * celá bezpečnostní logika proxy dá otestovat bez jediného síťového volání.
 *
 * ────────────────────────────────────────────────────────────────────────
 * PROČ JE TO SEZNAM A NE PARAMETR
 *
 * Proxy, které volající řekne, na kterou adresu má sáhnout, je otevřená
 * proxy — a ta je bezpečnostní díra (SSRF). Kdokoli by přes náš server
 * dosáhl na cokoli, včetně adres v našich vnitřních sítích. Proto klient
 * NIKDY neposílá URL, jen jméno služby z tohohle seznamu. Co tu není,
 * neexistuje.
 *
 * Ze stejného důvodu se propouštějí jen VYJMENOVANÉ parametry. Kdyby se
 * předával celý query string, dal by se cizí službě podstrčit parametr,
 * o kterém nevíme.
 *
 * Viz R2 (všechna data přes vlastní proxy).
 * ────────────────────────────────────────────────────────────────────────
 */

'use strict';

import { stripDiacritics, isUsablePoint } from './geo-query.js';
import { checkHistoryQuery, checkRecentQuery, roundCoord, KROK_ROKY } from './stats.js';
import { bodyZDotazu } from './route-watch.js';

const MINUTE = 60;
const HOUR = 3600;

/**
 * Seznam povolených služeb.
 *
 * `params`  — jména parametrů, která se propustí dál. Nic jiného neprojde.
 * `ttl`     — jak dlouho se odpověď smí považovat za čerstvou (sekundy).
 * `needsKey`— služba vyžaduje klíč; ten se bere z prostředí serveru a do
 *             klienta se nikdy nedostane (R2).
 */
export const UPSTREAMS = {
  /** Předpověď. Přijímá čárkou oddělený seznam souřadnic — celá trasa na jedno volání. */
  forecast: {
    base: 'https://api.open-meteo.com/v1/forecast',
    params: [
      'latitude', 'longitude', 'hourly', 'daily', 'current',
      'timezone', 'forecast_days', 'past_days', 'models',
      'temperature_unit', 'wind_speed_unit', 'precipitation_unit',
    ],
    ttl: 10 * MINUTE,
  },

  /** Kvalita ovzduší a pyl. */
  air: {
    base: 'https://air-quality-api.open-meteo.com/v1/air-quality',
    params: ['latitude', 'longitude', 'hourly', 'current', 'timezone', 'forecast_days'],
    ttl: 30 * MINUTE,
  },

  /** Hledání místa podle jména. */
  /**
   * Hledání místa — HLAVNÍ zdroj (Pelias u HeiGIT, tentýž klíč jako routing).
   *
   * ⚠️ Vyměněno 24. 8. 2026. Původní Open-Meteo **neumí adresy** a **rozbíjí se
   * na diakritice** („Plzeň" → 0 nálezů, „Plzen" → Plzeň). Pro českého
   * uživatele to znamenalo appku, která skoro nic nenajde. Ověřeno, že tenhle
   * zdroj najde „náměstí Republiky 1, Horšovský Týn" i „Karlovo náměstí 10".
   *
   * ⚠️ Za to platíme kvótou (3 000/den, 100/min) a tím, že routing i hledání
   * visí na jednom poskytovateli. Proto `fallback` — viz níže.
   *
   * ────────────────────────────────────────────────────────────────────────
   * 🚨 `/autocomplete`, NE `/search` (změněno 31. 8. 2026)
   *
   * Michal: *„zas blbne asi nějak vyhledávání, diakritika, luční 208… Hor to
   * ještě Horšovský Týn najde, ale Horš už Horšovský Týn schová a musím to
   * dopsat celé."*
   *
   * ⚠️ **Nebyla to diakritika ani řazení.** `/geocode/search` vracelo
   * **HTTP 403 „Quota exceeded"** — denní příděl toho endpointu byl vyčerpaný.
   * Proxy proto (správně) přepnula na zálohu `geocodeBasic` = Open-Meteo,
   * a to je přesně ten zdroj, kvůli kterému se 24. 8. měnil hlavní (`R14`):
   * **neumí adresy a rozbíjí se na diakritice**. Michalovy příznaky do jednoho
   * seděly na zálohu, ne na hlavní zdroj.
   *
   * 🚨 Poučení pro příště: než začneš ladit chování zdroje, ověř, ŽE SE HO
   * VŮBEC PTÁŠ. Napoprvé jsem měřil „rozdíl mezi /search a /autocomplete"
   * přes vlastní proxy — jenže /search se nevolalo vůbec a měřil jsem
   * Open-Meteo. Prozradil to až log proxy: *„hlavní zdroj je od nedávna mimo,
   * jdu rovnou na zálohu."*
   *
   * `/autocomplete` má **vlastní kvótu** (proto jede, když je /search na nule)
   * a navíc je to endpoint dělaný **na psaní po písmenech**: poslední slovo
   * bere jako předponu, kdežto /search bere text jako hotový dotaz. Pro pole,
   * do kterého se píše znak po znaku, je to ten správný z těch dvou.
   *
   * Změřeno po přepnutí (přes naši proxy, `focus.point` u Horšovského Týna):
   * `Hor` i `Horš` → **Horšovský Týn první**, `Klat` → **Klatovy první**,
   * `Luční 208` a `náměstí Republiky 1, Horšovský Týn` → **přesná adresa**.
   *
   * ⚠️ Parametry ani formát odpovědi se nemění (`normalize: 'pelias'` platí
   * dál), takže je to výměna jedné adresy — ne přepis.
   *
   * ────────────────────────────────────────────────────────────────────────
   * 🚨 A HLAVNÍ DŮVOD, PROČ KVÓTA DOŠLA: ZRUŠENÁ ADRESA
   *
   * `api.openrouteservice.org` je **od 28. 4. 2026 zrušená** ve prospěch
   * `api.heigit.org` a **od 27. 8. 2026 na ni HeiGIT pouští jen 10 % kvóty**.
   * Naše trasy se přestěhovaly už 24. 8., hledání ne — a tak mu 27. 8. spadl
   * příděl z 1 000 na 100 denně a do čtyř dnů byl pryč.
   *
   * 🚨 **28. 9. 2026 se stará adresa vypíná úplně.** Nebyla to tedy jen
   * dnešní nepříjemnost: hledání a zpětné hledání by za měsíc přestala
   * fungovat nadobro.
   *
   * Změřeno 31. 8. 2026 týmž klíčem:
   *
   * | adresa | limit | zbývalo |
   * |---|---|---|
   * | `api.openrouteservice.org/geocode/…` | **100** | 64 |
   * | `api.heigit.org/pelias/v1/…`         | **3 000** | 2 998 |
   *
   * ⚠️ Cesta se změnila jinak než u tras — **`/pelias/v1/…`**, ne
   * `/openrouteservice/…`. Zjištěno zkoušením, ne z dokumentace: čtyři jiné
   * tvary vrátily 404.
   * ────────────────────────────────────────────────────────────────────────
   */
  geocode: {
    base: 'https://api.heigit.org/pelias/v1/autocomplete',
    params: ['text', 'size', 'lang', 'focus.point.lat', 'focus.point.lon'],
    // Klient posílá pořád `name`/`count`; překlad na řeč služby patří sem,
    // ne do appky — jinak by výměna zdroje znamenala zásah do obrazovky.
    //
    // ⚠️ `lat`/`lon` jsou nepovinné a znamenají „odkud se uživatel dívá".
    // Tatáž ulice je v desítce měst; bez tohohle je pořadí náhodné a člověk
    // musí číst všechny řádky. S tím se nejbližší nabídne první.
    mapParams: ({ name, count, lat, lon, language }) => {
      const out = { text: String(name ?? ''), size: String(count || 8) };
      // 🚨 Bez jazyka vrací služba anglické názvy: „Prague, Czechia" místo
      // „Praha, Česko". Pro českého uživatele to vypadá, jako by appka mluvila
      // o cizím městě — a u „Vienna" vs „Vídeň" je to ještě horší.
      // Změřeno 26. 8. 2026: `lang=cs` vrátí „Praha, Česko".
      if (language) out.lang = String(language).slice(0, 5);
      if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
        out['focus.point.lat'] = String(lat);
        out['focus.point.lon'] = String(lon);
      }
      return out;
    },
    normalize: 'pelias',
    ttl: 24 * HOUR,          // města se nestěhují
    needsKey: true,
    // 🚨 Když tenhle zdroj selže NEBO nic nenajde, zkusí se záloha. Hledání,
    // které přestane fungovat v půlce měsíce (vyčerpaná kvóta), je horší
    // než hledání s horšími výsledky.
    fallback: 'geocodeBasic',
  },

  /**
   * Jméno místa ze souřadnic — BEZ CIZÍ SLUŽBY.
   *
   * 🚨 Nejdřív to zkusilo opačné hledání u Pelias/ORS. Změřeno 27. 8. 2026:
   * na venkovský bod vrátí „Jezerce 23" — tedy číslo popisné — a z územních
   * polí jen kraj („Plzeňský"). Ve větě „nejblíž prší asi 62 km na jihozápad"
   * je oboje k ničemu: jedno moc přesné a náhodné, druhé moc hrubé.
   *
   * Vlastní hranice ORP (R11) dají přesně tu správnou hrubost — jméno města,
   * pod které bod spadá. A navíc zadarmo: žádný klíč, žádná kvóta, žádná
   * třetí strana, funguje i při výpadku (R0).
   *
   * ⚠️ `localOnly` znamená, že se NIKAM nechodí. Odpověď skládá proxy sama
   * z dat, která už drží kvůli výstrahám.
   *
   * ⚠️ `lat`/`lon` jsou tu schválně mezi `params`, ne mezi `local`:
   * musí se dostat do klíče cache. Kdyby byly „místní" jako u výstrah, měly
   * by všechny body společný záznam a druhý tazatel by dostal jméno prvního.
   */
  /**
   * Jméno místa ze souřadnic — ZÁLOHA PRO CIZINU (Pelias u HeiGIT).
   *
   * 🚨 Volá se JEN TEHDY, když vlastní hranice ORP jméno neznají — tedy
   * prakticky jen za hranicemi. Kvótu sdílí s hledáním adres (3 000/den),
   * takže se nesmí ptát pro každý bod.
   *
   * ⚠️ Z odpovědi se bere `locality`, NE `name`. Změřeno 27. 8. 2026:
   * `name` je adresa nebo podnik — u Drážďan „Wilsdruffer Straße 17",
   * u Vratislavi jméno hospody. `locality` vrací „Drážďany", „Vratislav",
   * „Linec" — a s `lang=cs` rovnou česky.
   *
   * ⚠️ `layers` se NEPOSÍLÁ. Filtr na `locality` vrací u tohohle
   * poskytovatele prázdno (změřeno), takže by odřízl všechno.
   */
  geocodeReverse: {
    // ⚠️ Táž stěhovací poznámka jako u `geocode` výš: zrušená adresa má od
    // 27. 8. 2026 desetinu kvóty a 28. 9. 2026 se vypíná.
    base: 'https://api.heigit.org/pelias/v1/reverse',
    params: ['point.lat', 'point.lon', 'size', 'lang'],
    mapParams: ({ lat, lon, language }) => {
      const out = {
        'point.lat': String(lat ?? ''),
        'point.lon': String(lon ?? ''),
        // 🚨 Pět, ne jeden. Změřeno 27. 8. 2026: PRVNÍ výsledek často nemá
        // obec — je to podnik nebo ulice bez vazby („Tfl kereskedelmi Bt").
        // Teprve druhý či třetí nese „Dabas", „Budapešť", „Sárbogárd".
        // Vybírá se pak ten první, který obec má.
        size: '5',
      };
      if (language) out.lang = String(language).slice(0, 5);
      return out;
    },
    normalize: 'pelias',
    ttl: 24 * HOUR,          // vesnice se nestěhují
    needsKey: true,
  },

  place: {
    localOnly: true,
    params: ['lat', 'lon'],
    ttl: 24 * HOUR,          // města se nestěhují
  },

  /**
   * Hledání místa — ZÁLOHA (Open-Meteo, bez klíče a bez kvóty).
   *
   * Umí jen sídla, ne adresy. Zato se nemá jak vyčerpat.
   */
  geocodeBasic: {
    base: 'https://geocoding-api.open-meteo.com/v1/search',
    params: ['name', 'count', 'language', 'format'],
    // 🚨 Diakritika se sundá až TADY. Hlavní zdroj ji zvládá a sundávat ji
    // předem by mu zhoršilo výsledky; záloha ji naopak nezvládá vůbec.
    mapParams: (p) => ({ ...p, name: stripDiacritics(String(p.name ?? '')) }),
    ttl: 24 * HOUR,
  },

  /**
   * Trasa. Klíč je na serveru.
   *
   * ⚠️ Cache je tu DŮLEŽITĚJŠÍ než jinde: volný tarif ORS má 2 000 dotazů denně,
   * ale jen 40 ZA MINUTU — a ten minutový strop prorazí nárazová špička dřív než
   * denní. Shodná trasa se proto nesmí ptát dvakrát. (Viz R4.)
   */
  route: {
    // ⚠️ Přepnuto 24. 8. 2026: HeiGIT ruší `api.openrouteservice.org` ve prospěch
    // `api.heigit.org`. Stará adresa ještě odpovídá, ale nemá smysl čekat, až
    // přestane. Cesta se změnila taky — ověřeno dotazem, ne z dokumentace:
    // `/openrouteservice/v2/directions`, ne `/ors/v2/…` ani `/v2/…` (obojí 404).
    base: 'https://api.heigit.org/openrouteservice/v2/directions',
    params: ['start', 'end', 'profile'],
    ttl: 6 * HOUR,           // silnice se přes den nemění
    needsKey: true,
    // 🚨 Bez tohohle vrací ORS 406. Trasa chodí jako GeoJSON a služba na
    // `Accept: application/json` odmítne odpovědět — přitom je to týž dotaz,
    // který přes curl bez hlavičky projde. Chyba se pak tváří jako výpadek
    // cizí služby, ne jako naše hlavička.
    accept: 'application/geo+json',
    // 🚨 Dovětek cesty je u trasy PROFIL DOPRAVY a smí být jen z tohohle
    // seznamu. Bez něj propustila proxy cokoli — a když appka omylem poslala
    // `straight` (vzdušná čára, kterou počítáme sami), vrátila cizí služba
    // matoucí 404 „zdroj neodpověděl". Chyba na naší straně se tvářila jako
    // výpadek cizí. Co není na seznamu, neexistuje — stejně jako u služeb.
    subPaths: ['driving-car', 'driving-hgv', 'cycling-regular', 'cycling-road',
      'cycling-mountain', 'cycling-electric', 'foot-walking', 'foot-hiking', 'wheelchair'],
  },

  /** Seznam radarových snímků. Krátká platnost — radar se obnovuje po 5 minutách. */
  radar: {
    base: 'https://api.rainviewer.com/public/weather-maps.json',
    params: [],
    ttl: 4 * MINUTE,
  },

  /**
   * Výstrahy (oficiální ČHMÚ přes EUMETNET, viz R6).
   *
   * ⚠️ Odpověď má přes 1 MB. Na mobilní data je to moc, proto se filtruje
   * na serveru — klientovi jde jen to, co se ho týká.
   */
  /**
   * Výstrahy — PŘÍMO OD ČHMÚ (`R20`).
   *
   * 🚨 Do 31. 8. 2026 se braly přes MeteoAlarm. Ten je jen přeposílá,
   * jenže **jeho feed stál tři dny** (28.–31. 8.) a appka to vykreslovala
   * jako „nic nehrozí". Michal měl nad hlavou bouřku a nedozvěděl se nic.
   * ČHMÚ vydával celou dobu — mezičlánek byl to jediné, co stálo.
   *
   * ⚠️ Není to prostý průchod: ČHMÚ nemá adresu „poslední výstrahy",
   * má adresář s přepisovanými jmény. Proto `builder`.
   */
  warnings: {
    base: 'https://opendata.chmi.cz/meteorology/weather/alerts/cap/',
    params: [],
    builder: 'chmiWarnings',
    normalize: 'warnings',
    // Když ČHMÚ nebo rozbor výpisu selže, MeteoAlarm pořád stojí za pokus —
    // přeposílá tatáž data a horší zdroj je lepší než žádný.
    fallback: 'warningsAlarm',
    local: ['lang', 'lat', 'lon', 'geo', 'minSeverity', 'mista'],
    ttl: 5 * MINUTE,
  },

  /**
   * Záloha výstrah: MeteoAlarm (EUMETNET). Týž obsah, o mezičlánek dál.
   * ⚠️ Zůstává schválně — kdyby ČHMÚ změnil podobu adresáře, je odkud brát.
   */
  warningsAlarm: {
    base: 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-czechia',
    params: [],
    // Parametry, které se ven NEPOSÍLAJÍ — zpracují se u nás. Feed umí vydat
    // jen celou republiku, takže výběr podle polohy dělá proxy sama.
    //
    // ⚠️ Do klíče cache patřit NESMÍ: pod jedním klíčem se drží celý ořezaný
    // feed a teprve odpověď se z něj krájí podle polohy. Kdyby se cachoval už
    // výřez, dostal by druhý tazatel výstrahy prvního — a nepoznal by to.
    // `lang` vybírá jazykovou verzi z feedu (nese obě), `lat`/`lon` výřez podle místa.
    // `geo=1` navíc přiloží hranici území, aby ji mapa uměla vykreslit.
    //
    // ⚠️ `minSeverity` je tu kvůli upozorňování z androidího obalu. Filtr
    // patří SEM, ne do Kotlinu: tabulka stupňů závažnosti tak zůstává na
    // jednom místě a obal jen porovnává řetězce (viz `Vystrahy.kt`).
    normalize: 'warnings',
    local: ['lang', 'lat', 'lon', 'geo', 'minSeverity', 'mista'],
    ttl: 5 * MINUTE,
  },

  /**
   * Radarová PŘEDPOVĚĎ ČHMÚ (nowcast) — +10 až +60 minut po deseti.
   *
   * Michal 28. 8. 2026: *„nemá tu budoucnost nějaký meteoradar český
   * dostupný zdarma?"* Má. Data jsou pod **CC BY 4.0**, nový běh každých
   * 5 minut, jeden běh je `.tar` se šesti PNG (~200 kB).
   *
   * 🚨 **Přes proxy to musí jít, i kdyby se nechtělo.** Ověřeno 28. 8. 2026:
   * `opendata.chmi.cz` neposílá žádnou hlavičku CORS, takže z prohlížeče se
   * ten soubor stáhnout NEDÁ. Navíc se musí zkusit několik běhů zpět (ten
   * poslední ještě nemusí být nahraný) a archiv rozbalit — to není prostý
   * průchod, proto `builder`.
   *
   * ⚠️ Platnost 4 minuty: kratší než rozestup běhů, ať se nowcast nezasekne
   * o jednu generaci pozadu.
   */
  nowcast: {
    base: 'https://opendata.chmi.cz/meteorology/weather/radar/composite/fct_maxz/png/',
    params: [],
    builder: 'chmiNowcast',
    ttl: 4 * MINUTE,
  },

  /**
   * Bouřka z radaru ČHMÚ (`R37`) — pro upozornění z obalu.
   *
   * Stavitel stáhne pozorování (`maxz/png`) i předpověď (`fct_maxz/png`)
   * a vrátí podklad SPOLEČNÝ VŠEM: bouřková jádra a stopu předpovědi.
   * 🚨 Místo (`lat`, `lon`) a jazyk jsou proto v `local`, ne v `params` —
   * kdyby byly v klíči cache, četly by se snímky pro každý telefon zvlášť.
   * Výřez pro místo a věta se dělají až za cache (`filterByPlace`).
   * Totéž `mista` — všechna hlídaná místa jedním dotazem (`R38`); umí ho
   * i `warnings`.
   *
   * ⚠️ Platnost 4 minuty jako u `nowcast`: snímky chodí po pěti.
   */
  storm: {
    base: 'https://opendata.chmi.cz/meteorology/weather/radar/composite/',
    params: [],
    builder: 'chmiBourka',
    normalize: 'storm',
    local: ['lat', 'lon', 'lang', 'mista'],
    ttl: 4 * MINUTE,
  },

  /**
   * Ranní a večerní zpráva o počasí (`R25`).
   *
   * Vrací HOTOVÝ TEXT v jazyce appky (řádek na úsek, `R45`) — obal ho
   * jen zobrazí.
   * Skládá ji `web/lib/brief.js`, stahuje `server/brief.js`.
   *
   * ⚠️ Proto `builder`: z jedné odpovědi Open-Meteo se dělá text, ne průchod.
   *
   * 🚨 `lat`, `lon`, `kind`, `lang` a `units` jsou v `params`, NE v `local` —
   * musí se dostat do klíče cache. Kdyby byly „místní", měly by všechny
   * zprávy společný záznam a druhý tazatel by dostal větu prvního: cizí
   * místo, cizí jazyk, klidně i cizí den.
   *
   * ⚠️ Adresu si stavitel skládá sám (parametry zprávy jsou jiné než
   * parametry obrazovky), ale ZDROJ zůstává tady — katalog je jediné místo,
   * kde se ví o cizích službách (`R2`).
   */
  brief: {
    base: 'https://api.open-meteo.com/v1/forecast',
    params: ['lat', 'lon', 'kind', 'lang', 'units'],
    builder: 'meteoZprava',
    // Deset minut: víc než dost na to, aby se ranní zpráva pro tentýž bod
    // nestahovala dvakrát, a míň, než je rozestup mezi ránem a večerem.
    ttl: 10 * MINUTE,
  },

  /**
   * Hlídaná cesta (`R41`): věta do upozornění hodinu před odjezdem.
   *
   * Skládá ji `web/lib/route-watch.js`, stahuje `server/route-watch.js`.
   * Body cesty posílá obal — spočítala je appka, když se hlídání zapínalo,
   * takže se na router vůbec nesahá.
   *
   * 🚨 Všechno je v `params`, NE v `local` — musí se to dostat do klíče
   * cache, jinak by druhý tazatel dostal větu o cizí cestě.
   *
   * ⚠️ `mapParams` body OVĚŘÍ dřív, než z nich vznikne klíč: vadný seznam
   * skončí čistou chybou 400, ne „zdroj neodpověděl". A odjezd se zaokrouhlí
   * na minutu, ať dva dotazy na tutéž cestu sdílejí záznam.
   */
  cesta: {
    base: 'https://api.open-meteo.com/v1/forecast',
    params: ['body', 'odjezd', 'lang', 'units', 'jen', 'posun'],
    builder: 'meteoCesta',
    mapParams: (p) => {
      if (!bodyZDotazu(p.body)) throw new Error('Nepřípustný seznam bodů cesty.');
      const odjezd = Math.round(Number(p.odjezd) / 60000) * 60000;
      if (!Number.isFinite(odjezd)) throw new Error('Chybí čas odjezdu.');
      return { ...p, odjezd: String(odjezd) };
    },
    ttl: 5 * MINUTE,
  },

  /**
   * Widget na ploše (`R29`).
   *
   * Vrací HOTOVÝ OBSAH widgetu v jazyce appky — obal ho jen nakreslí.
   * Skládá ho `web/lib/widget.js` nad `buildStationView()`, stahuje
   * `server/widget.js`.
   *
   * 🚨 `lat`, `lon`, `lang` a `units` jsou v `params` — musí se dostat do
   * klíče cache, jinak by druhý tazatel dostal widget prvního (jako `brief`).
   *
   * ⚠️ Deset minut: widget se obnovuje po půlhodině, takže se ze sítě
   * stahuje nanejvýš jednou za obnovu — a obsah je při tom čerstvý dost.
   */
  widget: {
    base: 'https://api.open-meteo.com/v1/forecast',
    params: ['lat', 'lon', 'lang', 'units'],
    builder: 'meteoWidget',
    ttl: 10 * MINUTE,
  },

  /**
   * Historie: jaké počasí na místě DOOPRAVDY bylo, po dnech (`R35`).
   *
   * Archiv Open-Meteo, denní údaje od roku 1940 do včerejška. Klient posílá
   * jen místo a období; KTERÉ veličiny se čtou, určuje server
   * (`HISTORY_DAILY`) — jinak by si kdokoli mohl říct o všechno a vyčerpat
   * příděl, který sdílí i předpověď.
   *
   * ⚠️ `mapParams` dotaz OVĚŘÍ a souřadnice ZAOKROUHLÍ dřív, než z něj vznikne
   * klíč mezipaměti: vadné období skončí čistou chybou 400 (ne „zdroj
   * neodpověděl") a dva lidé ve stejné ulici sdílejí jednu odpověď.
   * Budoucnost se tu nehlídá (katalog nezná dnešek) — tu ořízne stavitel.
   */
  history: {
    base: 'https://archive-api.open-meteo.com/v1/archive',
    params: ['lat', 'lon', 'from', 'to'],
    builder: 'meteoHistorie',
    mapParams: (p) => {
      const q = checkHistoryQuery(p, '9999-12-30');
      return { lat: String(q.lat), lon: String(q.lon), from: q.from, to: q.to };
    },
    // Včerejšek v archivu přibývá jednou denně; tři hodiny stačí.
    ttl: 3 * HOUR,
  },

  /**
   * Roční přehled od roku 1940 — „Od začátku" (`R35`).
   *
   * 🚨 Těžký dotaz (31 000 dní). Proto jen dvě veličiny, sečtené na serveru,
   * souřadnice na síť archivu (0,25°) a platnost TÝDEN: minulost se nemění
   * a celé město je jedna položka. Viz `server/history.js`.
   */
  climate: {
    base: 'https://archive-api.open-meteo.com/v1/archive',
    params: ['lat', 'lon'],
    builder: 'meteoKlima',
    mapParams: (p) => {
      const bod = { lat: Number(p.lat), lon: Number(p.lon) };
      if (!isUsablePoint(bod)) throw new Error('Chybí platné souřadnice (lat, lon).');
      return { lat: String(roundCoord(bod.lat, KROK_ROKY)), lon: String(roundCoord(bod.lon, KROK_ROKY)) };
    },
    ttl: 7 * 24 * HOUR,
  },

  /**
   * Posledních 48 hodin po hodinách, až do teď (8. 10. 2026).
   *
   * 🚨 NE z archivu: ten končí včerejškem. Model předpovědi s uplynulými
   * dny (`past_days`) dá celých 48 hodin z jednoho zdroje — viz `HODIN`
   * v `lib/stats.js`. Veličiny určuje server (`RECENT_HOURLY`), klient
   * posílá jen místo; výřez „do teď" dělá stavitel.
   *
   * ⚠️ Platnost jako u předpovědi: každou hodinu přibude jedna a deset
   * minut zpoždění nikomu nevadí. Souřadnice zaokrouhlené jako u dnů.
   */
  recent: {
    base: 'https://api.open-meteo.com/v1/forecast',
    params: ['lat', 'lon'],
    builder: 'meteoPosledni',
    mapParams: (p) => {
      const q = checkRecentQuery(p);
      return { lat: String(q.lat), lon: String(q.lon) };
    },
    ttl: 10 * MINUTE,
  },
};

/**
 * Odpověď Pelias na tvar, jaký appka zná z Open-Meteo.
 *
 * ⚠️ Díky tomu **obrazovka o výměně zdroje vůbec neví**. Kdyby se tvar
 * propsal až do UI, byla by výměna geokodéru přepis appky — přesně to,
 * čemu se `R0` brání.
 *
 * 🚨 GeoJSON má souřadnice v pořadí [délka, šířka] — opačně, než používá
 * zbytek appky. Prohození se dělá tady, na jednom místě.
 */
export function fromPelias(body) {
  const features = Array.isArray(body?.features) ? body.features : [];
  const results = [];
  // 🚨 Služba vrací tutéž ulici i dvakrát (různé záznamy v OSM). Dva shodné
  // řádky v nabídce vypadají jako chyba a nutí člověka přemýšlet, v čem se
  // liší — přitom se neliší v ničem.
  const videne = new Set();
  for (const f of features) {
    const c = f?.geometry?.coordinates;
    const p = f?.properties || {};
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;

    const otisk = (p.label || p.name || '').toLowerCase();
    if (otisk && videne.has(otisk)) continue;
    videne.add(otisk);

    results.push({
      // U adresy je `name` jen „náměstí Republiky 1"; `label` nese i obec,
      // což je to, co uživatel potřebuje k rozlišení dvou stejných ulic.
      name: p.name || p.label || '',
      label: p.label || '',
      country: p.country || null,
      admin1: p.region || p.macroregion || null,
      // Obec. **Ta jediná rozliší dvě stejně pojmenované ulice** — kraj ne,
      // ten je u „náměstí Republiky" v Horšovském Týně stejný jako v Plzni.
      locality: p.locality || p.localadmin || null,
      // Vrstva říká, jestli je to adresa, ulice nebo sídlo — UI podle toho
      // může řadit nebo popisovat.
      layer: p.layer || null,
      latitude: c[1],
      longitude: c[0],
    });
  }
  return { results };
}

/** Je jméno služby v seznamu? */
export function isKnownService(name) {
  return Object.prototype.hasOwnProperty.call(UPSTREAMS, name);
}

/**
 * Propustí jen vyjmenované parametry.
 *
 * Vrací i seznam zahozených — ne proto, aby se na nich zastavilo, ale aby je
 * bylo vidět v logu. Tiché zahazování je nejhorší druh chyby: volající vidí
 * odpověď, jen jinou, než čekal.
 *
 * @param {string} service
 * @param {Record<string, string>|URLSearchParams} input
 * @returns {{allowed: Record<string, string>, dropped: string[]}}
 */
/**
 * Přeloží parametry klienta do řeči služby.
 *
 * Klient mluví pořád stejně (`name`, `count`) — překlad na to, čemu rozumí
 * konkrétní zdroj, patří do katalogu. Výměna zdroje je pak změna tady,
 * ne v obrazovce (`R0`).
 */
export function mapParams(service, input) {
  const spec = UPSTREAMS[service];
  if (!spec) throw new Error(`Neznámá služba: ${service}`);
  const obj = input instanceof URLSearchParams ? Object.fromEntries(input.entries()) : (input || {});
  return spec.mapParams ? spec.mapParams(obj) : obj;
}

export function filterParams(service, input) {
  const spec = UPSTREAMS[service];
  if (!spec) throw new Error(`Neznámá služba: ${service}`);

  const entries = input instanceof URLSearchParams
    ? [...input.entries()]
    : Object.entries(input || {});

  const local = spec.local || [];
  const allowed = {};
  const dropped = [];
  for (const [key, value] of entries) {
    if (spec.params.includes(key)) allowed[key] = String(value);
    // Místní parametr se ven neposílá, ale zahozený není — zpracuje se u nás.
    // Kdyby se hlásil jako zahozený, log by tvrdil, že se ztratil něco, co se
    // ve skutečnosti použilo.
    else if (!local.includes(key)) dropped.push(key);
  }
  return { allowed, dropped };
}

/**
 * Sestaví cílovou adresu.
 *
 * ⚠️ Klíč se do URL NEPŘIDÁVÁ. ORS ho chce v hlavičce `Authorization` a tam taky
 * patří — v URL by skončil v logách serverů, v historii prohlížeče a v refererech.
 * Hlavičky vrací `upstreamHeaders()`.
 *
 * @param {string} service
 * @param {Record<string, string>|URLSearchParams} params
 * @param {string} [subPath]  volitelný dovětek cesty (u ORS profil dopravy)
 * @returns {string}
 */
export function buildUrl(service, params, subPath = '') {
  const spec = UPSTREAMS[service];
  if (!spec) throw new Error(`Neznámá služba: ${service}`);

  // Dovětek cesty smí být jen jednoduché slovo — jinak by se přes ../ dalo
  // vylézt z domény služby jinam.
  if (subPath && !/^[a-z0-9-]+$/i.test(subPath)) {
    throw new Error(`Nepřípustný dovětek cesty: ${subPath}`);
  }
  // A když si služba drží seznam povolených dovětků, musí sedět i ten.
  if (subPath && spec.subPaths && !spec.subPaths.includes(subPath)) {
    throw new Error(`Neznámý profil dopravy: ${subPath}`);
  }

  const { allowed } = filterParams(service, params);
  const qs = new URLSearchParams(allowed).toString();
  const base = subPath ? `${spec.base}/${subPath}` : spec.base;
  return qs ? `${base}?${qs}` : base;
}

/**
 * Hlavičky pro dotaz na cizí službu.
 * @param {string} service
 * @param {Record<string, string>} env  proměnné prostředí serveru
 */
export function upstreamHeaders(service, env = {}) {
  const spec = UPSTREAMS[service];
  if (!spec) throw new Error(`Neznámá služba: ${service}`);

  const headers = { 'Accept': spec.accept || 'application/json' };
  if (spec.needsKey) {
    const key = env.ORS_API_KEY;
    if (!key) throw new Error(`Službě ${service} chybí klíč (ORS_API_KEY)`);
    headers['Authorization'] = key;
  }
  return headers;
}

/**
 * Klíč do cache. Shodný dotaz musí dát shodný klíč — jinak by cache neplnila
 * svůj účel a minutový limit ORS by se prorážel zbytečně.
 *
 * Parametry se řadí, aby na jejich pořadí nezáleželo: `?a=1&b=2` a `?b=2&a=1`
 * je tentýž dotaz.
 */
export function cacheKey(service, params, subPath = '') {
  const { allowed } = filterParams(service, params);
  const sorted = Object.keys(allowed).sort().map((k) => `${k}=${allowed[k]}`).join('&');
  return subPath ? `${service}/${subPath}?${sorted}` : `${service}?${sorted}`;
}

/** Platnost odpovědi v sekundách. */
/**
 * Skládá si odpověď proxy sama, bez cizí služby?
 *
 * Zatím jediný případ je `place` (jméno místa z vlastních hranic ORP).
 */
export function isLocalService(service) {
  return !!UPSTREAMS[service]?.localOnly;
}

export function ttlFor(service) {
  const spec = UPSTREAMS[service];
  if (!spec) throw new Error(`Neznámá služba: ${service}`);
  return spec.ttl;
}

/**
 * Ořeže výstrahy na to podstatné.
 *
 * Feed MeteoAlarm má přes 1 MB, protože nese obě jazykové verze všech záznamů
 * včetně těch, které oznamují, že žádná výstraha neplatí. Klientovi stačí zlomek.
 *
 * ⚠️ Záznamy „Žádná výstraha před…" se MUSÍ vyhodit. Jinak by appka hlásila
 * výstrahu na to, že nic nehrozí — feed je posílá jako plnohodnotné položky
 * se závažností `Minor`.
 *
 * @param {object} feed  rozparsovaná odpověď MeteoAlarmu
 * @param {string} lang  'cs' | 'en' …
 * @returns {Array<{id: string, event: string, severity: string, onset: string|null,
 *                  expires: string|null, areas: Array<{name: string, codes: string[]}>}>}
 */
export function trimWarnings(feed, lang = 'cs') {
  const out = [];
  for (const w of (feed && feed.warnings) || []) {
    const infos = (w.alert && w.alert.info) || [];
    // Preferuj žádaný jazyk; když ho feed nemá, vezmi první dostupný.
    const info = infos.find((i) => (i.language || '').startsWith(lang)) || infos[0];
    if (!info) continue;
    // 🚨 Ptá se KAŽDÉ jazykové verze, ne jen té vybrané: ČHMÚ píše česky
    // „Žádná výstraha před sněhem", ale anglicky „Minor Snow Warning" —
    // a obráceně u nového „Žádný výhled nebezpečných jevů" (1. 12. 2026).
    // ⚠️ Prázdný název vadí jen u vybrané verze; prázdná CIZÍ verze skutečnou
    // výstrahu shodit nesmí.
    if (!info.event || infos.some(isNonWarning)) continue;

    out.push({
      id: warningId(infos),
      event: info.event,
      severity: info.severity || 'Unknown',
      onset: info.onset || null,
      expires: info.expires || null,
      areas: (info.area || []).map((a) => ({
        name: a.areaDesc,
        codes: (a.geocode || []).map((g) => g.value),
      })),
    });
  }
  return out;
}

/**
 * Stabilní totožnost výstrahy — aby se o téže věci neupozorňovalo pořád dokola.
 *
 * 🚨 SKLÁDÁ SE JEN Z JAZYKOVĚ NEZÁVISLÝCH ČÁSTÍ. Kdyby v klíči byl přeložený
 * název jevu, přepnutí appky do angličtiny by ze všech platných výstrah
 * naráz udělalo „nové" a telefon by zazvonil na něco, co uživatel dávno zná.
 * Anglická verze se proto bere z feedu vždycky (je dvojjazyčný), bez ohledu
 * na to, v jakém jazyce appka zrovna mluví.
 *
 * ⚠️ Samotný název jevu nestačí ani jazykově: `severity` a časy rozlišují
 * dnešní bouřku od zítřejší. A `codes` proto, že tentýž jev na jiném území
 * je jiná výstraha.
 *
 * 🚨 CELÝ KLÍČ SE BERE Z JEDNÉ A TÉŽE JAZYKOVÉ VERZE, ne po kouskách.
 * Napoprvé jsem vzal název z anglické a časy s územím z té, kterou appka
 * zrovna chtěla — a chytil to vlastní test: **MeteoAlarm dává každé jazykové
 * verzi vlastní `area` i časy** a nezaručuje, že se shodují. Klíč pak kolísal
 * podle jazyka přesně tak, jak se to nemělo stát.
 *
 * ⚠️ Nepoužívá se CAP `identifier`. Ten se mění při KAŽDÉM vydání, i když se
 * obsah nezměnil — telefon by pak zvonil při každé aktualizaci téže výstrahy.
 * Klíč z obsahu naopak mlčí, dokud se obsah opravdu nezmění.
 */
function warningId(infos) {
  // Referenční verze: anglická, a když ta chybí, první v pořadí. Nezávisí
  // na tom, jaký jazyk si appka vyžádala — o to tu celou dobu jde.
  const ref = infos.find((i) => (i.language || '').toLowerCase().startsWith('en')) || infos[0] || {};
  const kody = (ref.area || [])
    .flatMap((a) => (a.geocode || []).map((g) => g.value))
    .sort()
    .join(',');
  return [
    (ref.event || '').trim().toLowerCase(),
    ref.severity || 'Unknown',
    ref.onset || '',
    ref.expires || '',
    kody,
  ].join('|');
}

/**
 * Pozná záznam typu „žádná výstraha neplatí" — jednu jazykovou verzi.
 *
 * Feed je posílá jako běžné položky se závažností `Minor`, takže bez
 * odfiltrování by appka ukazovala „nízkou výstrahu" na to, že nic nehrozí.
 *
 * 🚨 ROZHODUJÍ POLE CAP, NE TEXT (♻️ 1. 12. 2026). Do té doby se to
 * poznávalo jen podle začátku názvu („Žádná výstraha…", „No …") — a ČHMÚ
 * ten den přidal „Žádný výhled nebezpečných jevů". Český text vzor minul,
 * appka ho ukázala jako nízkou výstrahu pro celý Plzeňský kraj (Miki:
 * *„nemá být vidět nikdy"*). Nevýstraha má `responseType` jen `None`
 * („nic nedělej") a `certainty` `Unlikely`; skutečná výstraha má
 * `Execute` / `Monitor` a `Likely`. To je jazykově nezávislé a v CAP
 * normě to tak znamená, ne jen u dnešního vydavatele.
 *
 * Text zůstává jako druhá pojistka pro zdroj, který ta pole neposílá
 * (MeteoAlarm), a pozná teď i „žádný …" a „no outlook".
 */
function isNonWarning(info) {
  if (!info) return false;

  const odpoved = [].concat(info.responseType ?? []).map((r) => String(r).trim().toLowerCase());
  const jistota = String(info.certainty || '').trim().toLowerCase();
  if (odpoved.length && odpoved.every((r) => r === 'none') && jistota === 'unlikely') return true;

  const t = String(info.event || '').trim().toLowerCase();
  if (!t) return false;
  return t.startsWith('žádná ') || t.startsWith('žádný ') || t.startsWith('žádné ') ||
         t.startsWith('zadna ') || t.startsWith('zadny ') || t.startsWith('zadne ') ||
         t.startsWith('no ');
}
