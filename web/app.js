/**
 * MeteoTrace — obrazovka meteostanice.
 *
 * ⚠️ Tenhle soubor je JEDINÝ, který sahá na DOM. Všechno, co se dá spočítat
 * bez stránky, leží ve `web/lib/` a je pokryté samotestem (viz §2.1 architektury).
 * Když sem přibývá výpočet, patří to nejspíš do `lib/`.
 */

'use strict';

import { t, tf, tp, detectLang, LANG_NAMES } from './lib/i18n.js';
import { defaultUnits, SYMBOL } from './lib/units.js';
import { apiGet, createRequestGroup } from './lib/api.js';
import {
  probePoints, routeProbes, nearestProbe, jeSrazka, jeJasno, probeDistanceM, reachKm,
  SIROKE_PRSTENCE_KM,
} from './lib/probes.js';
import { buildWarningsView, vystrahyProKartu } from './lib/warnings-view.js';
import { prahKarty } from './lib/severity.js';
import { pollenIcon } from './lib/pollen-icons.js';
import { kresliTvar } from './icon-draw.js';
import {
  sunriseShape, sunsetShape, elevationShape, pressureShape, windRoseShape, windArrowShape, moonShape,
  uvShape, moonTrendShape, noteShape,
} from './lib/sky-icons.js';
import { placeMeta, placeLabel, placeTitle, isUsablePoint } from './lib/geo-query.js';
import { searchQuery, stripDiacritics } from './lib/geo-query.js';
import { buildStationView, AIR_PARAMS } from './lib/station.js';
import { forecastQuery, placeFromSearch, STORE_KEY } from './lib/forecast-query.js';
import { recordVisit, cleanVisits, localToday } from './lib/stats.js';
import { locationView, normalizeAccess, isDeniedError } from './lib/location-access.js';
import { momentParts, clock, dayShift } from './lib/when.js';
import {
  resolveDeparture, clampPlanned, departureOffsets, forecastDaysFor, defaultPlanned,
  toInputValue, fromInputValue, inputBounds, MAX_AHEAD_DAYS,
} from './lib/departure.js';
import { sampleRoute, planRoute, departureOptions, distanceM } from './lib/eta.js';
import {
  fromOpenRouteService, toOrsCoord, toForecastParams, asLocationList, hoursToMs, spojUseky,
} from './lib/route-adapter.js';
import {
  buildRouteView, compareDepartures, routeMapData, departureAdvice, legRows, arrivalSentence,
  ROUTE_FORECAST_PARAMS,
} from './lib/route-view.js';
import { straightRoute } from './lib/great-circle.js';
import { fitCount } from './lib/fit-row.js';
import { createPull } from './lib/pull-refresh.js';
import { createSwipe } from './lib/sheet-swipe.js';
import {
  vzorkyCesty, bodyDoDotazu, cistaCesta, platneCesty, dnyText, DNY_VYCHOZI,
} from './lib/route-watch.js';
import { AKTIVITY, VYCHOZI, hodinyZPredpovedi, nejlepsiOkno, kvalita, textOkna } from './lib/best-window.js';
import { velikost } from './lib/offline-map.js';
import { noveVystrahy, textUpozorneni, vystrahySkoncily } from './lib/warn-notify.js';
import { hlidanaMista, prepniHlidani, jeHlidane, vycistiKlice, MAX_HLIDANYCH } from './lib/watched-places.js';
import { kamMiri, coRict } from './lib/drift.js';
import { windTon, uvTon, pressureTon, soumrakPodil } from './lib/tile-tone.js';
import { maSeSpustit, createOnboarding } from './lib/onboarding.js';
import { klepnutiDoMapy } from './lib/map-pick.js';
import { routeQuip, placeQuip, okoliQuip } from './lib/quips.js';
import { isHazard, jenZavoj, jeSlunecno } from './lib/weather-code.js';
import {
  DONATE, AMOUNTS, DEFAULT_AMOUNT, ibanPretty, normalizeAmount, spdString,
  revolutUrl, paypalUrl, paymentNote,
} from './lib/donate.js';
import { qrEncode, qrPath } from './lib/qr.js';
import { formatDistance, formatElevation } from './lib/units.js';
import {
  parseStore, serializeStore, emptyStore, savePlace, forgetPlace, touchPlace,
  saveRoute, forgetRoute, touchRoute, routeKey, renameRoute, savedShortcuts,
  findNearby, savedAs, renamePlace, placeAddress, routeAutoName, routeDescription,
  MAX_PLACES, MAX_NAME, MAX_ROUTES,
} from './lib/places.js';
// Mapa se natahuje líně — MapLibre je skoro megabajt a kdo radar neotevře,
// nemá ho proč platit. (Zvyk převzatý z Gulpky, kde se takhle načítá Tone.js.)
let mapModule = null;
/**
 * Obrazovka Statistiky (`R35`) — načítá se, až když ji člověk poprvé otevře.
 * Do startu appky nepatří, stejně jako mapa.
 */
let statsModule = null;

const $ = (id) => document.getElementById(id);
const requests = createRequestGroup();

/** ⚠️ Verze se bumpuje až úplně nakonec a na všech místech najednou. */
const VERZE = '1.5.14';

// Klíč úložiště je sdílený s předstihem při startu (`start.js`).

/**
 * Uložená místa mají VLASTNÍ klíč, oddělený od nastavení.
 *
 * 🚨 Nastavení se dá znovu naklikat za deset vteřin, seznam míst posbíraný
 * za rok ne. Kdyby ležely v jednom záznamu, pokažený zápis nastavení by
 * vzal s sebou i data, která appka neumí znovu získat.
 */
const PLACES_KEY = 'meteotrace.places.v1';

const state = {
  // 🚨 `null`, ne 'en'! Platná výchozí hodnota znamenala, že se odhad jazyka
  // podle zařízení NIKDY nespustil a appka mluvila anglicky i na českém
  // telefonu — s hotovým a otestovaným překladem v zádech.
  lang: null,
  langManual: '',      // co si uživatel vybral ručně; prázdné = podle zařízení
  theme: '',           // '' = podle zařízení · 'light' · 'dark'
  // Co je vlevo — a tím pádem i to, čím appka začíná.
  //
  // ♻️ Od 23. 9. 2026 je výchozí MÍSTO (`R30`). Do té doby byla trasa jako
  // odlišovač (`R8`), jenže appka pak startovala prázdným formulářem, kdežto
  // místo ukáže počasí hned. Michal: *„změň u appky defaultní zobrazení
  // z trasy na místo."* Komu to nesedí, přehodí si to v nastavení.
  primary: 'station',   // 'route' | 'station' | 'here' (R31)
  // 🚨 Vlastní volba se pamatuje ZVLÁŠŤ od výsledku — jinak by nešlo odlišit
  // „vybral jsem si trasu" od „tak to appka dřív měla". Bez toho by změna
  // výchozí hodnoty buď nikoho nepřesunula, nebo přebila i vědomou volbu.
  primaryManual: false,
  units: null,
  place: null,          // {name, country, lat, lon}
  fix: null,            // poloha ze zařízení; řazení nabídky (odkudSeDivam) a zprávy (R25)
  fixNazev: '',         // jméno té polohy, aby zpráva řekla, PRO KTERÉ místo je
  // Kde jsem byl (`R35`): den + místo pokaždé, když se zjistí poloha.
  // 🚨 Zůstává jen v telefonu — na server jde vždycky jen místo, na které
  // se člověk zrovna dívá. Viz `recordVisit()` v lib/stats.js.
  visits: [],
  // Ranní a večerní zpráva (R25). Posílá je obal, web jen říká kdy a kam.
  zpravy: { zapnuto: false, rano: '06:30', vecer: '20:00' },
  places: emptyStore(), // uložená místa a trasy
  banner: null,         // trvalé sdělení o stavu appky, viz notice()
  screen: 'station',    // 'station' | 'route'
  // Od jaké závažnosti upozorňovat na výstrahy. Prázdné = neupozorňovat.
  // ⚠️ Výchozí je VYPNUTO. Zapnout něco, co vyrušuje, si musí uživatel vybrat
  // sám; appka, která začne zvonit hned po instalaci, skončí s vypnutými
  // upozorněními — a pak nezvoní ani na bouřku.
  notify: '',
  // Upozorňovat i na bouřku podle radaru (`R37`)? Platí jen se zapnutými
  // upozorněními. ⚠️ Výchozí ANO: kdo upozornění zapne, chce vědět o bouřce —
  // přesně tohle 8. 10. 2026 chybělo, když ČHMÚ výstrahu nevydal.
  bourky: true,
  // Upozorňovat na začátek deště u hlídaných míst (`R42`)? ⚠️ Výchozí ANO:
  // zvonek u místa je vědomá volba „ozvi se mi" a déšť je přesně to, kvůli
  // čemu vznikl (pes na zahradě). Vypnout jde zvlášť od bouřek.
  dest: true,
  // Kdy ven (`R43`): vybraná aktivita — kolo, běh, procházka.
  aktivita: VYCHOZI,
  // Uložená místa, která obal hlídá (klíče, `R38`). Prázdné = hlídá se místo
  // otevřené na meteostanici, tak jako do 0.28.0.
  hlidana: [],
  // Hlídané cesty (`R41`): klíč uložené trasy → {cas, dny, jen, body}.
  // `body` jsou navzorkované body trasy s časem od odjezdu — spočítané
  // jednou při zapnutí, ať obal na pozadí nemusí na router.
  cesty: {},
  // O čem se už upozornilo, aby se o téže výstraze nezvonilo pořád dokola.
  oznameno: [],
  // Prošel už uvítáním? 🚨 Vlastní příznak, NE prázdnota seznamu míst —
  // kdo si místa smaže, nechce být vítán znovu jako nováček.
  onboardingHotovo: false,
  // Zavřel pozvánku do Google Play (jen web)? Podruhé se už nenabízí.
  pozvankaZavrena: false,
  // Trasa se zatím neukládá mezi spuštěními: rozdělaná cesta je něco jiného
  // než uložené místo a obnovovat ji po týdnu by nedávalo smysl.
  // `via` jsou mezibody v pořadí, jak se má jet. Prázdné pole = cesta z A do B.
  route: {
    from: null, to: null, via: [], profil: 'driving-car', rychlostKmh: 90,
    // Naplánovaný odjezd (epoch ms), `null` = teď. Viz `lib/departure.js` (R26).
    odjezdMs: null,
  },
};

/* ============================================================
   ULOŽENÉ NASTAVENÍ
   ============================================================ */

function load() {
  // localStorage může být zakázané (soukromé okno, přísné nastavení).
  // Appka pak jen zapomíná — spadnout kvůli tomu nesmí.
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved.place) state.place = saved.place;
    if (saved.units) state.units = saved.units;
    // 🚨 Starší zápis nemá `langManual`, a jeho `lang` NENÍ volba uživatele —
    // je to zabetonovaná angličtina z doby, kdy se odhad jazyka nikdy
    // nespustil. Kdyby se přečetla, opravená appka by dál mluvila anglicky
    // přesně těm lidem, kteří si toho už všimli. Takový zápis se zahazuje
    // a jazyk se odhadne znovu.
    // ⚠️ Neznámý motiv se zahazuje. Zápis z novější verze appky (nebo
    // překlep) by jinak zůstal v `data-theme` a appka by běžela bez
    // proměnných — tedy bíle na bílém.
    if (MOTIVY.includes(saved.theme)) state.theme = saved.theme;
    // 🚨 Uložená domovská obrazovka platí JEN tehdy, když si ji člověk vybral
    // sám. Do 23. 9. 2026 se ukládala i ta výchozí (tehdy trasa), takže by
    // změna výchozí hodnoty (`R30`) nikoho nepřesunula — každý by měl v datech
    // „trasu" a vypadalo by to, že se nic nezměnilo.
    state.primaryManual = saved.primaryManual === true;
    if (state.primaryManual && JE_OBRAZOVKA.includes(saved.primary)) {
      state.primary = saved.primary;
    }
    if (typeof saved.notify === 'string') state.notify = saved.notify;
    if (typeof saved.bourky === 'boolean') state.bourky = saved.bourky;
    if (typeof saved.dest === 'boolean') state.dest = saved.dest;
    if (AKTIVITY[saved.aktivita]) state.aktivita = saved.aktivita;
    // ⚠️ Klíče se tu jen převezmou; proti skladu míst se čistí až při
    // použití (`vycistiKlice`) — místa se načítají zvlášť a později.
    if (Array.isArray(saved.hlidana)) state.hlidana = saved.hlidana.filter((k) => typeof k === 'string');
    // ⚠️ Jako u hlídaných míst: tady se jen převezmou, proti skladu tras se
    // čistí až při použití (`platneCesty`) — trasy se načítají zvlášť.
    if (saved.cesty && typeof saved.cesty === 'object' && !Array.isArray(saved.cesty)) state.cesty = saved.cesty;
    // 🚨 Poloha se obnovuje, protože na ní stojí ranní a večerní zpráva:
    // bez ní by po restartu appky přestaly chodit, dokud by si člověk
    // znovu nesáhl na ⌖ — a nic by mu to neřeklo.
    if (isUsablePoint(saved.fix)) state.fix = { lat: saved.fix.lat, lon: saved.fix.lon };
    if (typeof saved.fixNazev === 'string') state.fixNazev = saved.fixNazev;
    state.visits = cleanVisits(saved.visits);
    if (saved.zpravy && typeof saved.zpravy === 'object') {
      state.zpravy = {
        zapnuto: saved.zpravy.zapnuto === true,
        // 🚨 Zpětná lomítka tu MUSÍ být: `/^d{1,2}:d{2}$/` (bez nich) hledá
        // písmeno „d", takže neprojde žádný čas a vlastní nastavení se při
        // každém spuštění tiše vrátilo na výchozí. Hlídá to samotest.
        rano: /^\d{1,2}:\d{2}$/.test(saved.zpravy.rano) ? saved.zpravy.rano : '06:30',
        vecer: /^\d{1,2}:\d{2}$/.test(saved.zpravy.vecer) ? saved.zpravy.vecer : '20:00',
      };
    }
    if (Array.isArray(saved.oznameno)) state.oznameno = saved.oznameno;
    if (saved.onboardingHotovo === true) state.onboardingHotovo = true;
    if (saved.pozvankaZavrena === true) state.pozvankaZavrena = true;
    if (typeof saved.langManual === 'string') {
      state.langManual = saved.langManual;
      if (saved.lang) state.lang = saved.lang;
    }
    // ⚠️ Body se berou jen tehdy, když jsou použitelné — poškozený zápis by
    // jinak vyrobil trasu do neznáma. Způsob dopravy se ověřuje proti
    // seznamu, ať se do stavu nedostane nesmysl z novější verze.
    if (saved.route && typeof saved.route === 'object') {
      if (isUsablePoint(saved.route.from)) state.route.from = saved.route.from;
      if (isUsablePoint(saved.route.to)) state.route.to = saved.route.to;
      if (Array.isArray(saved.route.via)) {
        state.route.via = saved.route.via.filter((m) => m === null || isUsablePoint(m));
      }
      if (ZPUSOBY.some((z) => z.profil === saved.route.profil)) state.route.profil = saved.route.profil;
      // ⚠️ Odjezd, který mezitím minul, se NEOBNOVÍ. Formulář by jinak
      // ukazoval včerejší datum jako platný plán. Přepnutí na „Teď" je
      // vidět hned na volbě, takže to nezmizí potichu.
      const plan = resolveDeparture(saved.route.odjezdMs, Date.now());
      if (plan.planned) state.route.odjezdMs = saved.route.odjezdMs;
    }
  } catch { /* jede se dál s výchozím */ }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      place: state.place, units: state.units,
      // Ruční volba se ukládá zvlášť od výsledku: prázdná znamená „ptej se
      // zařízení i příště", ne „ulož si, co zařízení řeklo dneska".
      lang: state.langManual || null, langManual: state.langManual,
      theme: state.theme, primary: state.primary, primaryManual: state.primaryManual,
      notify: state.notify, bourky: state.bourky, dest: state.dest, aktivita: state.aktivita, hlidana: state.hlidana, cesty: state.cesty, oznameno: state.oznameno,
      fix: state.fix, fixNazev: state.fixNazev, zpravy: state.zpravy,
      visits: state.visits,
      onboardingHotovo: state.onboardingHotovo,
      pozvankaZavrena: state.pozvankaZavrena,
      // 🚨 Rozepsaná trasa PŘEŽIJE OBNOVENÍ STRÁNKY. Do 31. 8. 2026 se
      // neukládala vůbec, takže refresh vyhodil zadaný start i cíl — a appka
      // pak neměla z čeho poznat, že se má otevřít na trase.
      // Michal: *„když dám refresh, hodí mě to zpět na místo, i když mám
      // zvolenou výchozí trasu."*
      // ⚠️ Ukládá se jen ZADÁNÍ, ne spočítaný výsledek: ten je za pár hodin
      // stejně neplatný a předpověď by tvrdila včerejšek.
      route: {
        from: state.route.from, to: state.route.to,
        via: state.route.via, profil: state.route.profil,
        odjezdMs: state.route.odjezdMs,
      },
    }));
  } catch { /* nevadí */ }
}

/* ============================================================
   ULOŽENÁ MÍSTA

   Rozhodování je v `lib/places.js` — tady zbývá jen sáhnout do úložiště
   a přemalovat řádek s odkazy.
   ============================================================ */

function loadPlaces() {
  try {
    state.places = parseStore(localStorage.getItem(PLACES_KEY));
  } catch {
    state.places = emptyStore();
  }
}

/**
 * Zapsat se nemusí povést dvakrát: úložiště může být zakázané, nebo plné.
 *
 * ⚠️ Zapisuje se CELÝ sklad najednou, ne po záznamech. Kdyby se ukládalo
 * po kouskách a zápis by uprostřed selhal, zbyl by v úložišti napůl
 * přepsaný seznam — a to je horší než neuložit nic.
 */
function persistPlaces() {
  // ⚠️ Ticho je tu schválně. Zápis se volá i při pouhém přepnutí místa
  // (`touchPlace`), což si uživatel nevyžádal — a hláška o tom, že se
  // nepovedlo něco, oč nežádal, je jen šum. Že se v režimu jen pro čtení
  // ukládat nedá, se říká jednou při startu (viz `init`).
  const text = serializeStore(state.places);
  if (text === null) return false;
  try {
    localStorage.setItem(PLACES_KEY, text);
    return true;
  } catch {
    return false;
  }
}

/** Hvězdička u jména místa: uložit / odebrat. */
function toggleSave() {
  if (!state.place) return;

  const existing = findNearby(state.places, state.place);
  if (existing) {
    state.places = forgetPlace(state.places, existing.key);
    persistPlaces();
    renderSaved();
    poZmeneHlidanych();
    return;
  }

  const res = savePlace(state.places, state.place, Date.now());
  state.places = res.store;
  if (res.full) notice(t('places.full', state.lang));
  persistPlaces();
  renderSaved();

  // 🚨 A HNED SE OTEVŘE SPRÁVA. Michal 30. 8. 2026: *„pokud vyhledám místo
  // a klepnu na uložit, hned bys měl otevřít spravování uložených míst."*
  //
  // Pojmenovat místo dává smysl právě teď, kdy člověk ví, proč si ho ukládá.
  // Za týden už bude v seznamu pět adres a nikdo se k přejmenování nevrátí —
  // uložení bez jména je totiž funkční, jen k ničemu.
  //
  // ⚠️ Jen při UKLÁDÁNÍ, ne při odebírání (viz `return` výš). Otevřít správu
  // po smazání by vypadalo, že se něco nepovedlo.
  if (!state.places.readOnly && !res.full) openPlaces();
}

function renderSaved() {
  const list = state.places.places;
  const current = state.place ? findNearby(state.places, state.place) : null;

  // Hvězdička dává smysl, jen když je co uložit.
  const btn = $('btn-save');
  btn.disabled = !state.place || state.places.readOnly;
  btn.querySelector('.star-icon').textContent = current ? '★' : '☆';
  btn.querySelector('.star-text').textContent = current
    ? t('places.savedShort', state.lang)
    : t('places.saveShort', state.lang);
  btn.setAttribute('aria-pressed', String(!!current));

  // 🚨 Když hvězdička odebírá NĚCO JINÉHO, než co je na obrazovce, musí to
  // být na ní vidět. Jinak klepnutí u „Karlína" smaže uloženou „Prahu"
  // o sto dvacet metrů dál a uživatel se nedozví ani co, ani proč.
  const other = state.place ? savedAs(state.places, state.place) : null;
  const label = current
    ? (other ? tf('places.removeNamed', { name: other.name }, state.lang)
             : t('places.remove', state.lang))
    : t('places.save', state.lang);
  btn.title = label;
  btn.setAttribute('aria-label', label);

  const hint = $('saved-as');
  hint.hidden = !other;
  hint.textContent = other ? tf('places.alreadySaved', { name: other.name }, state.lang) : '';

  // 🚨 DVĚ POJMENOVANÉ SKUPINY, ne jeden shluk. Michal 26. 8. 2026: vlevo
  // nadpis („Moje trasy"), který se dá rozklepnout na úplný seznam, a vedle
  // tolik posledních, kolik se doopravdy vejde.
  vykresliSkupinu({
    box: 'group-routes',
    radek: 'saved-routes-list',
    panel: 'routes-panel',
    polozky: state.places.routes.map((r) => ({ kind: 'route', item: r, name: r.name })),
    current: najdiUlozenouTrasu(),
    // ⚠️ U tras „Spravovat trasy", i když dialog je společný.
    // Popisek má říkat, na co se člověk zrovna dívá — ne kam ho to
    // technicky zavede.
    spravaKlic: 'routes.manage',
  });

  vykresliSkupinu({
    box: 'group-places',
    radek: 'saved-list',
    panel: 'places-panel',
    // 🚨 „Tady" je VŽDYCKY první a není to uložené místo (`R31`). Do 24. 9.
    // 2026 se k počasí pro aktuální polohu šlo jen přes ⌖ v hledání, takže
    // appka mluvila o vybraném místě, i když byl člověk stovky kilometrů
    // jinde. Michal v Plzni: *„proč mi appka hlásí výstrahy pro Horšovský
    // Týn?"* — protože měl vybraný domov.
    polozky: [{ kind: 'here', name: t('places.here', state.lang) },
      ...list.map((p) => ({ kind: 'place', item: p, name: p.name }))],
    current,
  });

  // ⚠️ Řádek se ukazuje i bez jediného uloženého místa — „Tady" v něm je
  // vždycky, a je to ta nejrychlejší cesta k počasí.
  $('saved').hidden = false;
}

/**
 * Jedna skupina uložených věcí: nadpis, řádek posledních a rozbalený seznam.
 *
 * ⚠️ Vykreslí se VŠECHNY položky a teprve pak se schovají ty, které se do
 * řádku nevešly. Změřit jde jen to, co v stránce opravdu je — odhadovat
 * šířku podle počtu písmen by u „Domov" a „Praha → Brno přes Jihlavu"
 * vyšlo pokaždé jinak.
 */
function vykresliSkupinu({ box, radek, panel, polozky, current, spravaKlic }) {
  $(box).hidden = polozky.length === 0;
  if (!polozky.length) return;

  fill($(radek), polozky, (p) => stitekPolozky(p, current));

  // V rozbaleném seznamu je navíc poslední řádek: správa.
  fill($(panel), [...polozky, { sprava: true }], (p) => (p.sprava
    ? radekSpravy(spravaKlic)
    : stitekPolozky(p, current)));

  // Měří se až po vykreslení, jinak nemá prohlížeč co měřit.
  requestAnimationFrame(() => srovnejRadek(radek));
}

/**
 * Poslední řádek rozbaleného seznamu: přejmenovat a smazat.
 *
 * ⚠️ Je to jiná věc než štítky nad ním, takže vypadá jinak — kdyby to byl
 * další štítek v řadě, klepl by na něj člověk omylem místo na místo.
 *
 * 🚨 Občas po něm přeběhne světelná vlna. Miki 13. 10. 2026: *„editace
 * uložených míst je strašně špatně vidět, musí se hledat… jako pulsuje
 * šipečka v liště, proběhla jednou za čas po písmenech taky světelná vlna."*
 * Text je proto ve vlastním `<span>`: přechod přes písmena (`background-clip:
 * text`) by na tlačítku samém ořízl i jeho pozadí.
 */
function radekSpravy(klic = 'places.manage') {
  const li = document.createElement('li');
  const btn = el('button', 'chip chip-sprava', [
    el('span', 'chip-sprava-text', `⋯ ${t(klic, state.lang)}`),
  ]);
  btn.type = 'button';
  btn.addEventListener('click', () => {
    // Vlna splnila úkol, stejně jako šipka u značky: kdo správu jednou
    // otevřel, ví, kde je. Značka se NEUKLÁDÁ — po příštím spuštění appky
    // vlna běží znovu.
    document.documentElement.dataset.spravaZnama = '1';
    zavriPanely();
    openPlaces();
  });
  li.append(btn);
  return li;
}

/** Štítek jedné uložené věci — místa i trasy. */
function stitekPolozky(polozka, current) {
  const li = document.createElement('li');
  const je = polozka.item;

  // „Tady" — počasí pro polohu, kde právě jsem (`R31`). Není to uložené
  // místo: nemá klíč, nedá se přejmenovat ani smazat, a pokaždé se poloha
  // zjišťuje znovu. Proto i jiný znak než ostatní štítky.
  if (polozka.kind === 'here') {
    const tlacitko = el('button', 'chip chip-tady', [
      el('span', 'chip-znak', '⌖'),
      el('span', 'chip-jmeno', polozka.name),
    ]);
    tlacitko.type = 'button';
    tlacitko.setAttribute('aria-label', polozka.name);
    tlacitko.addEventListener('click', () => { zavriPanely(); ukazTady(); });
    li.append(tlacitko);
    return li;
  }

  // ⚠️ Trasa musí být na první pohled poznat, jinak řádek vypadá jako
  // seznam míst, ve kterém se jedno chová divně.
  const chip = polozka.kind === 'route'
    ? el('button', 'chip chip-route', [
      el('span', 'chip-znak', '↝'),
      el('span', 'chip-jmeno', polozka.name),
    ])
    : el('button', 'chip', polozka.name);

  chip.type = 'button';
  chip.setAttribute('aria-label', polozka.kind === 'route'
    ? `${t('routes.mine', state.lang)}: ${polozka.name}`
    : polozka.name);
  if (current && current.key === je.key) chip.setAttribute('aria-current', 'true');

  chip.addEventListener('click', () => {
    zavriPanely();
    if (polozka.kind === 'route') { pouzijTrasu(je); return; }

    state.places = touchPlace(state.places, je.key, Date.now());
    persistPlaces();
    const misto = { name: je.name, country: je.country, lat: je.lat, lon: je.lon };
    // 🚨 HOTOVOU TRASU KLEPNUTÍ NA MÍSTO NEROZBÍJÍ. Michal 30. 8. 2026:
    // *„když máš vybranou trasu a koukáš na ni a jsi hotovej a klepneš na
    // uložené místo, mělo by tě to přenést do Místo — a ne, že ti to
    // rozpatlá aktuální trasu."*
    //
    // Vyplňování trasy z uloženého místa („jeď sem", 25. 8.) dává smysl,
    // dokud se trasa teprve skládá. Jakmile je spočítaná, je to hotová
    // práce — a klepnutí na něco pod nadpisem „Moje MÍSTA" znamená, že
    // chce vidět místo, ne měnit cestu.
    //
    // ⚠️ Pozná se to podle VÝSLEDKU, ne podle vyplněných polí. Start a cíl
    // můžou být zadané a trasa přitom ještě nespočítaná — v tu chvíli
    // vyplňování pořád pomáhá.
    const hotovaTrasa = state.screen === 'route' && !$('route-summary-card').hidden;

    if (state.screen === 'route' && !hotovaTrasa) {
      doplnDoTrasy(misto);
    } else {
      // Na obrazovce místa (nebo nad hotovou trasou) se místo prostě ukáže.
      selectPlace(misto);
      if (hotovaTrasa) prepniObrazovku('station');
    }
  });

  li.append(chip);
  return li;
}

/**
 * Schová ze řádku to, co se do něj nevejde.
 *
 * ⚠️ Nepočítá se s pevným počtem („tři poslední"): na širokém displeji by to
 * bylo plýtvání místem a na úzkém přetečení. Rozhodnutí dělá `fitCount()`
 * z naměřených šířek.
 */
function srovnejRadek(idRadku) {
  const radek = $(idRadku);
  if (!radek) return;

  const polozky = [...radek.children];
  for (const li of polozky) { li.hidden = false; delete li.dataset.jenZnak; }

  const sirky = polozky.map((li) => li.getBoundingClientRect().width);
  const mezera = parseFloat(getComputedStyle(radek).gap) || 8;
  const kolik = fitCount(sirky, radek.clientWidth, mezera);

  polozky.forEach((li, i) => { li.hidden = i >= kolik; });

  // 🚨 Když se nevejde ani ten jediný štítek, který se ukazuje vždycky,
  // a ze jména zbudou necelá tři písmena, zůstane jen znak (⌖, ↝). Na
  // 360 px je vedle nadpisu ~50 px a z „⌖ Tady" bylo „⌖ T." — useknuté
  // jméno neřekne nic, kdežto znak je v appce tentýž jako u hledání.
  // Celé jméno nese `aria-label`. ⚠️ Měří se zbytek JMÉNA, ne šířka
  // položky: ta je stažená na šířku řádku (`max-width`), takže by se
  // „nevešla" nikdy.
  const jmeno = polozky[0]?.querySelector('.chip-jmeno');
  if (jmeno && jmeno.scrollWidth > jmeno.clientWidth + 1
      && jmeno.clientWidth < 2 * parseFloat(getComputedStyle(jmeno).fontSize)) {
    polozky[0].dataset.jenZnak = '1';
  }
}

/** Zavře oba rozbalené seznamy. */
function zavriPanely() {
  for (const [tlacitko, panel] of [['routes-toggle', 'routes-panel'], ['places-toggle', 'places-panel']]) {
    $(panel).hidden = true;
    $(tlacitko).setAttribute('aria-expanded', 'false');
  }
}

/** Rozbalí nebo zavře jeden seznam. */
function prepniPanel(tlacitko, panel) {
  const otevrit = $(panel).hidden;
  zavriPanely();
  $(panel).hidden = !otevrit;
  $(tlacitko).setAttribute('aria-expanded', String(otevrit));
}

/* ============================================================
   ULOŽENÉ TRASY

   `R8` je má v jádru vedle uložených míst: *„bez uložených míst a tras je to
   jednorázová hračka."* Rozhodování (shoda, sloučení, přetečení) je hotové
   a otestované v `lib/places.js` — tady zbývá jen sáhnout do úložiště
   a přemalovat řádek.

   ⚠️ Uloží se START, CÍL A ZPŮSOB, ne spočítaná trasa. Předpověď stará týden
   je k ničemu; smysl má „tahle cesta znovu", a ta se přepočítá.
   ============================================================ */

/**
 * Kam patří uložené místo, na které jsem klepl na obrazovce trasy.
 *
 * 🚨 Michal 25. 8. 2026: *„zkusil jsem přidat mezibod a kliknul na druhé
 * uložené místo a neprošlo."* Klepnutí totiž vždycky nastavovalo CÍL — takže
 * čerstvě přidaný mezibod zůstal prázdný a místo něj se přepsalo něco jiného.
 * Vypadalo to, že se neděje nic.
 *
 * Pravidlo je teď takové, jaké člověk čeká: **vyplní se pole, které čeká.**
 *
 *  1. prázdný mezibod (ten, co jsem právě přidal),
 *  2. prázdný cíl,
 *  3. jinak „jeď sem" — cíl a start z polohy.
 *
 * ⚠️ Co se stalo, se vždycky napíše. Tichý zápis do jednoho ze tří polí by
 * znamenal hledat očima, co se změnilo.
 */
function doplnDoTrasy(misto) {
  const prazdnyMezibod = state.route.via.findIndex((m) => !m);
  if (prazdnyMezibod !== -1) {
    zapisMisto(prazdnyMezibod, misto);
    vykresliMezibody();
    skryjVysledekTrasy();
    poznamkaTrasy(tf('route.viaSet', { n: prazdnyMezibod + 1, name: misto.name }, state.lang));
    return;
  }

  if (!state.route.to) {
    state.route.to = misto;
    $('route-to').value = misto.name;
    skryjVysledekTrasy();
    poznamkaTrasy(tf('route.toSet', { name: misto.name }, state.lang));
    return;
  }

  trasaKMistu(misto);
}

/**
 * „Jeď sem" — jedno klepnutí na uložené místo na obrazovce trasy.
 *
 * Michal 25. 8. 2026: *„po klepnutí na jedno z uložených míst ti to rovnou
 * nastaví cíl a start aktuální polohu."* Je to nejčastější dotaz vůbec:
 * jaké je počasí cestou tam, odsud, teď.
 *
 * ⚠️ O polohu se smí říct právě tady, protože to je uživatelovo klepnutí.
 * Bez gesta by vyskočila žádost, kterou si nikdo nevyžádal (viz `tichaPoloha`).
 *
 * ⚠️ Když polohu nedostaneme, cíl se NASTAVÍ STEJNĚ a řekne se, že chybí
 * start. Zahodit půlku zadání kvůli tomu, co se nepovedlo, by znamenalo
 * začínat od nuly.
 */
async function trasaKMistu(misto) {
  state.route.to = misto;
  $('route-to').value = misto.name;

  // ⚠️ Starý start, který je zrovna tam, kam mířím, přestal být startem.
  // Kdyby zůstal viset v poli, appka by tvrdila „nevím, kde jsi" a přitom
  // by tam jedno místo bylo napsané — dvě sdělení, která si odporují.
  const puvodni = state.route.from;
  if (puvodni && distanceM([puvodni.lat, puvodni.lon], [misto.lat, misto.lon]) < STEJNE_MISTO_M) {
    state.route.from = null;
    $('route-from').value = '';
  }

  const odkud = await polohaProStart();
  if (odkud) {
    state.route.from = odkud;
    $('route-from').value = odkud.name;
  }
  skryjVysledekTrasy();
  renderRoutes();

  if (!odkud) {
    poznamkaTrasy(t('route.needStart', state.lang));
    return;
  }
  poznamkaTrasy(tf('route.fromHere', { to: misto.name }, state.lang));
  loadRoute();
}

/**
 * Odkud se vyráží: poloha ze zařízení, jinak právě prohlížené místo.
 *
 * ⚠️ Prohlížené místo je náhrada, ne rovnocenná volba — proto se použije až
 * tehdy, když poloha není. A pozná se to podle jména, které zůstane v poli.
 */
function polohaProStart() {
  /**
   * ⚠️ Prohlížené místo se smí použít jako start, JEN když není zároveň cílem.
   * Jinak by z „jeď sem" vyšla cesta z Klatov do Klatov — appka by ji spočítala
   * (0,0 km) a tvářila se, že je vše v pořádku.
   */
  const nahradniStart = () => {
    const m = state.place;
    if (!isUsablePoint(m)) return null;
    const cil = state.route.to;
    if (cil && distanceM([m.lat, m.lon], [cil.lat, cil.lon]) < STEJNE_MISTO_M) return null;
    return m;
  };

  return new Promise((hotovo) => {
    if (isUsablePoint(state.fix)) {
      hotovo({ ...state.fix, name: t('search.myLocation', state.lang) });
      return;
    }
    if (!navigator.geolocation) {
      hotovo(nahradniStart());
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const bod = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        if (!isUsablePoint(bod)) { hotovo(nahradniStart()); return; }
        zapamatujPolohu(bod);
        hotovo({ ...bod, name: t('search.myLocation', state.lang) });
      },
      () => hotovo(nahradniStart()),
      { timeout: 8000, maximumAge: 300000 },
    );
  });
}

/**
 * ⌖ u pole Odkud: dosadí do trasy polohu ze zařízení.
 *
 * 🚨 Do 31. 8. 2026 se poloha do trasy nedala zadat vůbec. `polohaProStart()`
 * si ji brala sama, ale JEN když se trasa spouštěla z jiného místa („jeď sem"
 * z karty místa) — kdo si formulář vyplňoval ručně, tu volbu neměl.
 * Michal: *„při zadávání trasy není možné použít mojí aktuální polohu."*
 *
 * ⚠️ Náhradní start se tady NEBERE. `polohaProStart()` umí při nezdaru
 * dosadit právě prohlížené místo — což je správné, když se trasa spouští
 * odjinud, ale tady by to bylo tiché podstrčení něčeho jiného, než na co
 * člověk klepl. Kdo mačká ⌖, chce polohu; když není, musí se to říct.
 */
function polohaDoTrasy() {
  const btn = $('route-from-locate');
  if (!navigator.geolocation) { notice(t('search.locationFailed', state.lang)); return; }

  const dosad = (bod) => {
    zapamatujPolohu(bod);
    const misto = { ...bod, name: t('search.myLocation', state.lang) };
    state.route.from = misto;
    $('route-from').value = misto.name;
    // Nabídka hledání pod polem by po dosazení ukazovala staré výsledky.
    const seznam = $('route-from-results');
    if (seznam) { seznam.hidden = true; seznam.innerHTML = ''; }
    skryjVysledekTrasy();
    notice(null);
  };

  if (isUsablePoint(state.fix)) { dosad({ ...state.fix }); return; }

  if (btn) btn.disabled = true;
  notice(t('search.searching', state.lang));
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      if (btn) btn.disabled = false;
      const bod = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      // 🚨 „0, 0" není poloha, ale „nevím" — trasa z Guinejského zálivu by
      // se spočítala a tvářila se, že je vše v pořádku.
      if (!isUsablePoint(bod)) { notice(t('search.locationFailed', state.lang)); return; }
      dosad(bod);
    },
    () => { if (btn) btn.disabled = false; notice(t('search.locationFailed', state.lang)); },
    { timeout: 10000, maximumAge: 300000 },
  );
}

/**
 * Odkryje řádek „Ohodnotit appku" — JEN v androidím obalu.
 *
 * ⚠️ Na webu se neukazuje schválně (vzor Gulpka `initRateRow`): návštěvník
 * appku nemá a odkaz by ho poslal hodnotit něco, co si neinstaloval.
 * Rozpoznává se to podle mostu `window.MeteoTraceObal`, ne podle `userAgent` —
 * ten se dá přepsat a v prohlížeči na Androidu by lhal.
 */
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.meteotrace';

function zapniHodnoceni() {
  if (!window.MeteoTraceObal) return;
  const sekce = $('rate-section');
  const odkaz = $('rate-link');
  if (!sekce || !odkaz) return;
  odkaz.href = PLAY_URL;
  sekce.hidden = false;
}

/*
 * Pozvánka do Google Play — JEN NA WEBU (vzor Gulpka `initPlayCta`).
 *
 * Web dosud na appku nikam nevedl: návštěvník o widgetu, upozorněních
 * a mapách offline neměl jak se dozvědět. Odkaz nese `referrer` s UTM,
 * takže Play konzole ukáže, kolik instalací přišlo z webu.
 *
 * 🚨 V obalu NIKDY (odkaz do obchodu z appky, ve které člověk je) a ani
 * na iPhonu: appka je jen na Google Play, tam by to byla čirá otrava.
 * iPadOS se hlásí jako Macintosh, pozná se podle dotykové obrazovky.
 * ⚠️ Ani přes uvítání: proužek uvítání sedí dole taky.
 */
const PLAY_URL_WEB = `${PLAY_URL}&referrer=${encodeURIComponent(
  'utm_source=meteotrace.com&utm_medium=web_cta&utm_campaign=web')}`;

function jeIos() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
}

function zapniPozvanku() {
  const pruh = $('play-cta');
  const smi = !window.MeteoTraceObal && !jeIos() && !state.pozvankaZavrena
    && $('uvitani').hidden && $('uvitani-pruh').hidden;
  pruh.hidden = !smi;
  document.body.classList.toggle('has-play-cta', smi);
  if (smi) $('play-cta-link').href = PLAY_URL_WEB;
}

function zavriPozvanku() {
  state.pozvankaZavrena = true;
  save();
  zapniPozvanku();
}

/*
 * Dar je od 1.0.1 ZPĚT i v androidím obalu (`R27` skončil — Google
 * 10. 10. 2026 udělil přístup k ostré verzi). Do té doby ho schovávala
 * `schovejDarVObalu()`; po vzoru Gulpky (v1.4.25) se vrací celý, jak je.
 *
 * Splňuje výjimku Play pro spropitné: 100 % jde tvůrci a NIC neodemyká.
 * 🚨 Dar NIKDY neprovázat s odemykáním čehokoli — z daru by se stala
 * platba za digitální obsah a ta smí jen přes Play Billing.
 */

/**
 * Srovná špendlíky v mapě se stavem: na trase start a cíl, na meteostanici
 * jeden špendlík místa.
 *
 * 🚨 Volá se při KAŽDÉ změně zadání, ne až po výpočtu. Kdo klepne do mapy na
 * cíl, musí ho tam hned vidět — čekat se špendlíkem na tlačítko „Ukázat
 * počasí" znamená, že klepnutí vypadá, jako by nic neudělalo. Přesně na to
 * si Michal 31. 8. 2026 stěžoval: *„u trasy je tam špendlík jen jeden, a to
 * startu, a žádný cíle!"*
 */
function srovnejSpendliky() {
  if (!mapModule?.showRoutePins) return;
  if (state.screen === 'route') {
    mapModule.showPlacePin?.(false);
    // ⚠️ Mezibody jen ty VYPLNĚNÉ. Klepnutí na „Přidat mezibod" založí prázdné
    // pole; dokud v něm není místo, není co do mapy píchat.
    const mezi = (state.route.via || []).filter(isUsablePoint);
    mapModule.showRoutePins(state.route.from, state.route.to, mezi, {
      start: t('route.start', state.lang),
      cil: t('route.finish', state.lang),
      mezi: t('route.via', state.lang),
    });
  } else {
    mapModule.hideRoutePins?.();
    mapModule.showPlacePin?.(true);
  }
}

/**
 * Rozbalí nebo sbalí legendu „Body na trase" pod mapou.
 *
 * ⚠️ Legenda, ne rozpis počasí. 31. 8. 2026 jsem to popletl a sbalil kartu
 * „Po cestě" — Michal: *„já říkal sbal BODY NA TRASE a tys místo toho sbalil
 * POČASÍ PO CESTĚ, úplně něco jiného."* Rozpis je hlavní obsah obrazovky
 * a zůstává rozbalený; legenda je nápověda k barvám, ta se přečte jednou.
 */
function rozklepLegendu(otevrit) {
  const tlacitko = $('route-legenda-toggle');
  const obsah = $('route-legenda-obsah');
  if (!tlacitko || !obsah) return;
  obsah.hidden = !otevrit;
  tlacitko.setAttribute('aria-expanded', String(!!otevrit));
}

/** Hvězdička u souhrnu trasy: uložit / odebrat. */
function toggleSaveRoute() {
  const { from, to, profil } = state.route;
  if (!from || !to) return;

  const existing = najdiUlozenouTrasu();
  if (existing) {
    state.places = forgetRoute(state.places, existing.key);
  } else {
    const res = saveRoute(state.places, {
      from, to, via: state.route.via.filter(Boolean), profile: profil,
    }, Date.now());
    state.places = res.store;
    if (res.full) notice(t('routes.full', state.lang));
  }
  persistPlaces();
  renderRoutes();
}

/** Je zrovna rozdělaná trasa mezi uloženými? */
function najdiUlozenouTrasu() {
  const { from, to, profil } = state.route;
  if (!from || !to) return null;
  const klic = routeKey({ from, to, via: state.route.via.filter(Boolean), profile: profil });
  return state.places.routes.find((r) => r.key === klic) || null;
}

function renderRoutes() {
  // ⚠️ Nápověda pod mapou se přepisuje TADY, ne jen při přepnutí obrazovky.
  // Její znění závisí na tom, co je zadané — a to se mění právě těmi akcemi,
  // po kterých se `renderRoutes()` volá (výběr z nabídky, ⌖, prohození,
  // načtení uložené trasy, vymazání).
  vypisNapoveduMapy();
  srovnejSpendliky();
  const current = najdiUlozenouTrasu();
  const btn = $('btn-save-route');
  // Hvězdička dává smysl, jen když je co uložit — tedy až je start i cíl.
  btn.disabled = !state.route.from || !state.route.to || state.places.readOnly;
  btn.querySelector('.star-icon').textContent = current ? '★' : '☆';
  btn.querySelector('.star-text').textContent = current
    ? t('routes.savedShort', state.lang)
    : t('routes.saveShort', state.lang);
  btn.setAttribute('aria-pressed', String(!!current));
  const popis = current ? t('routes.remove', state.lang) : t('routes.save', state.lang);
  btn.title = popis;
  btn.setAttribute('aria-label', popis);

  // Uložené trasy se vypisují ve společném řádku s místy — viz `renderSaved()`.
  renderSaved();
}

/**
 * Uložená trasa jedním klepnutím.
 *
 * ⚠️ Přepočítá se hned. Uložená cesta je otázka „jaké je počasí na téhle
 * cestě TEĎ" — ukázat k ní starý výsledek by byl přesně ten druh tichého
 * nesmyslu, kterému se tu vyhýbáme.
 */
function pouzijTrasu(r) {
  state.route.from = r.from;
  state.route.to = r.to;
  // ⚠️ I mezibody — uložená „cesta do práce přes školku" bez školky by byla
  // jiná cesta, a nic by na to neupozornilo.
  state.route.via = [...(r.via || [])];
  state.route.profil = r.profile;
  $('route-from').value = r.from.name;
  $('route-to').value = r.to.name;
  vykresliMezibody();
  state.places = touchRoute(state.places, r.key, Date.now());
  persistPlaces();
  vykresliZpusoby();
  renderRoutes();
  prepniObrazovku('route');
  loadRoute();
}

/**
 * Seznam tras pro správu v dialogu.
 *
 * 🚨 STEJNĚ JAKO MÍSTA (`radekSpravyPolozky`): cesta vlevo jako pevný text,
 * jméno vpravo, koš s potvrzením Ano / Ne. Do 13. 10. 2026 tu bylo jen pole se
 * jménem a koš z emoji, který mazal na jedno klepnutí.
 */
function renderManageRoutes() {
  const list = state.places.routes;
  const note = $('routes-note');

  // Tři různé stavy, které se nesmí splést — stejně jako u míst.
  if (state.places.readOnly) note.textContent = t('places.readOnly', state.lang);
  else if (!list.length) note.textContent = t('routes.empty', state.lang);
  else note.textContent = tf('routes.count', { count: list.length, max: MAX_ROUTES }, state.lang);
  note.hidden = false;
  $('routes-hlavicka').hidden = !list.length;

  // ⚠️ Sloupec zvonku i tady, jen prázdný: jména a koše tras pak stojí
  // přesně pod těmi u míst, jako jedna tabulka.
  const sHlidanim = spravaSHlidanim();
  $('routes-manage').classList.toggle('s-hlidanim', sHlidanim);
  $('routes-hlavicka').classList.toggle('s-hlidanim', sHlidanim);

  fill($('routes-manage'), list, (r) => {
    // Budík hlídané cesty (`R41`) ve sloupci, kde mají místa zvonek.
    const cesta = sHlidanim ? cestaVRadku(r) : null;
    const li = radekSpravyPolozky({
      // Trasa se jmenuje „Praha → Brno", ale lidsky je to „do práce".
      popis: routeDescription(r),
      jmeno: r.name,
      vychozi: routeAutoName(r),
      popisekPole: t('routes.nameLabel', state.lang),
      prejmenuj: (input) => commitRenameRoute(r, input),
      kosKlic: 'routes.removeOne',
      smaz: () => {
        state.places = forgetRoute(state.places, r.key);
        persistPlaces();
        renderManageRoutes();
        renderRoutes();
        // Smazaná trasa se přestane hlídat — upozornění odnikud by mátlo.
        poZmeneCest();
        notice(tf('routes.removed', { name: r.name }, state.lang));
      },
      sHlidanim,
      zvonek: cesta?.budik || null,
    });
    if (cesta) li.append(cesta.panel);
    return li;
  });
}


/* ============================================================
   SPRÁVA ULOŽENÝCH MÍST

   Řádek v hlavičce slouží k PŘEPNUTÍ jedním klepnutím. Přejmenování
   a mazání sem nepatří — proto zvlášť, v dialogu.
   ============================================================ */

/* ============================================================
   NASTAVENÍ — JAZYK A JEDNOTKY

   🚨 Appka do 25. 8. 2026 mluvila jen anglicky, ačkoli češtinu měla celou
   přeloženou a otestovanou. Odhad jazyka podle zařízení se totiž nikdy
   nespustil: výchozí hodnota ve stavu byla `'en'`, a podmínka
   `if (!state.lang || …)` je platný jazyk, takže odhad nepřipadal v úvahu.
   **Správně napsaná mrtvá větev** — testy i18n přitom byly zelené, protože
   měřily překlad, ne to, jestli se k němu appka vůbec dostane.

   Odtud dvě věci: `state.lang` začíná jako `null` (= zatím nevíme) a jazyk
   jde přepnout ručně, ať se nemusí hádat s prohlížečem.

   ⚠️ Jednotky jsou samostatná osa (`R10`), ne součást jazyka. Pilot chce
   vítr v m/s, i kdyby appka mluvila anglicky.
   ============================================================ */

/** Nabídky jednotek. Hodnota je klíč do `SYMBOL`, popisek je ten symbol. */
const JEDNOTKY = {
  temp: ['c', 'f'],
  wind: ['kmh', 'ms', 'mph'],
  precip: ['mm', 'in'],
  distance: ['km', 'mi'],
};

function openSettings() {
  const jazyk = $('set-lang');
  fillOptions(jazyk, [
    // „Podle zařízení" musí být volba, ne jen výchozí chování: kdo si jazyk
    // jednou přepne, nemá jak se vrátit k automatice.
    { value: '', text: t('settings.languageAuto', state.lang) },
    ...Object.entries(LANG_NAMES).map(([kod, jmeno]) => ({ value: kod, text: jmeno })),
  ], state.langManual || '');

  fillOptions($('set-primary'), [
    { value: 'route', text: t('nav.route', state.lang) },
    { value: 'station', text: t('nav.station', state.lang) },
    // „Tady" je obrazovka Místo, která si při spuštění rovnou zjistí polohu
    // (`R31`). Proto je ve výběru s vysvětlením, ne jako holé slovo.
    { value: 'here', text: t('places.hereHome', state.lang) },
  ], state.primary);

  fillOptions($('set-theme'), [
    { value: '', text: t('settings.themeAuto', state.lang) },
    { value: 'light', text: t('settings.themeLight', state.lang) },
    { value: 'dark', text: t('settings.themeDark', state.lang) },
    { value: 'pink', text: t('settings.themePink', state.lang) },
    { value: 'pink-dark', text: t('settings.themePinkDark', state.lang) },
    // „Expedice CZ": maskáče jako v Gulpce, s českou vlajkou na nášivce
    // (27. 9. 2026, přejmenováno 28. 9.). ⚠️ Hodnota zůstává `camo` — je
    // uložená v telefonech a po přejmenování by si ji appka nepoznala.
    { value: 'camo', text: t('settings.themeCamo', state.lang) },
  ], state.theme || '');

  for (const [osa, hodnoty] of Object.entries(JEDNOTKY)) {
    fillOptions($(`set-${osa}`), hodnoty.map((h) => ({ value: h, text: SYMBOL[h] })),
      state.units[osa]);
  }

  // Stupně jdou od nejmírnějšího po nejpřísnější, protože tak se čte otázka
  // „od čeho mě vyrušovat".
  fillOptions($('set-notify'), [
    { value: '', text: t('notify.off', state.lang) },
    ...['Minor', 'Moderate', 'Severe', 'Extreme'].map((s) => ({
      value: s, text: t(`warnings.severity.${s.toLowerCase()}`, state.lang),
    })),
  ], state.notify || '');
  fillOptions($('set-storm'), [
    { value: 'on', text: t('notify.stormOn', state.lang) },
    { value: 'off', text: t('notify.stormOff', state.lang) },
  ], state.bourky ? 'on' : 'off');
  fillOptions($('set-rain'), [
    { value: 'on', text: t('notify.stormOn', state.lang) },
    { value: 'off', text: t('notify.stormOff', state.lang) },
  ], state.dest ? 'on' : 'off');
  vypisStavUpozorneni();

  fillOptions($('set-briefs'), [
    { value: 'off', text: t('settings.briefsOff', state.lang) },
    { value: 'on', text: t('settings.briefsOn', state.lang) },
  ], state.zpravy?.zapnuto ? 'on' : 'off');
  $('set-brief-morning').value = state.zpravy?.rano || '06:30';
  $('set-brief-evening').value = state.zpravy?.vecer || '20:00';
  vypisStavZprav();
  // Co se děje na pozadí (`R37`) — kontrola výstrah, zprávy, baterie.
  vypisStavNaPozadi();
  // Poloha: stav a tlačítko podle toho, co teď platí (lib/location-access.js).
  vypisStavPolohy();

  $('about-version').textContent = tf('settings.version', { version: VERZE }, state.lang);
  vykresliMapyOffline();
  $('settings-dialog').showModal();
}

/* ============================================================
   MAPY OFFLINE (`R44`)

   Pod mapou „⬇ Mapa offline": stáhne to, co je v mapě vidět. V ⚙ seznam
   stažených oblastí s košem. Úložiště a stahování je `offline-store.js`,
   počty a plán `lib/offline-map.js`, protokol mapy `map.js`.
   ============================================================ */

/** Úložiště offline map — líně, ať appka bez mapy nic neplatí. */
async function offlineStore() {
  try {
    const s = await import('./offline-store.js');
    return s.umi() ? s : null;
  } catch {
    return null;
  }
}

/** Řádek pod mapou se ukáže, až mapa běží a úložiště jde. */
function nastavOfflineRadek() {
  const radek = $('offline-radek');
  if (!radek) return;
  radek.hidden = !mapModule?.offlineUloziste()?.umi();
}

/** Jak se stažená oblast jmenuje: trasa, místo, nebo datum. */
function nazevOblasti() {
  const { from, to } = state.route;
  if (state.screen === 'route' && from && to) return `${from.name} → ${to.name}`;
  if (state.place?.name) return state.place.name;
  return tf('offline.areaFallback', { date: new Date().toLocaleDateString(state.lang) }, state.lang);
}

let stahovani = null;

async function nabidniStazeni() {
  const stav = $('offline-stav');
  const volby = $('offline-volby');
  const tlacitko = $('btn-offline');
  if (stahovani) return;
  volby.hidden = true;
  stav.textContent = t('offline.measuring', state.lang);
  let o;
  try {
    o = await mapModule?.oblastProStazeni();
  } catch {
    o = undefined;
  }
  if (!o) { stav.textContent = o === null ? t('offline.noStorage', state.lang) : t('offline.failed', state.lang); return; }
  if (o.velka) { stav.textContent = t('offline.big', state.lang); return; }

  stav.textContent = tf('offline.ask', {
    n: o.dlazdic.toLocaleString(state.lang), size: velikost(o.odhadBajtu, state.lang),
  }, state.lang);
  // ⚠️ Ano / Ne jako u mazání (`R39`) — „Ne" vpravo, na místě, kam se klepe.
  const ano = el('button', 'manage-ano', t('places.yes', state.lang));
  const ne = el('button', 'manage-ne', t('places.no', state.lang));
  ano.type = 'button';
  ne.type = 'button';
  volby.replaceChildren(ano, ne);
  volby.hidden = false;
  ne.focus();
  ne.addEventListener('click', () => { volby.hidden = true; stav.textContent = ''; tlacitko.focus(); });
  ano.addEventListener('click', () => stahniOblast(o));
}

async function stahniOblast(o) {
  const stav = $('offline-stav');
  const volby = $('offline-volby');
  const tlacitko = $('btn-offline');
  const store = mapModule?.offlineUloziste();
  if (!store) return;
  const nazev = nazevOblasti();
  stahovani = new AbortController();
  tlacitko.disabled = true;
  const zrusit = el('button', 'manage-ne', t('offline.cancel', state.lang));
  zrusit.type = 'button';
  zrusit.addEventListener('click', () => stahovani?.abort());
  volby.replaceChildren(zrusit);
  volby.hidden = false;
  try {
    const hotova = await store.stahni({
      nazev, bbox: o.bbox, archivy: o.archivy, doZoomu: o.doZoomu, signal: stahovani.signal,
      prubeh: ({ hotovo, celkem, bajtu }) => {
        stav.textContent = tf('offline.working', {
          done: hotovo.toLocaleString(state.lang), total: celkem.toLocaleString(state.lang),
          size: velikost(bajtu, state.lang),
        }, state.lang);
      },
    });
    stav.textContent = tf('offline.done', { name: hotova.nazev, size: velikost(hotova.bajtu, state.lang) }, state.lang);
  } catch (e) {
    stav.textContent = e?.name === 'AbortError' ? t('offline.cancelled', state.lang) : t('offline.failed', state.lang);
  } finally {
    stahovani = null;
    tlacitko.disabled = false;
    volby.hidden = true;
  }
}

/** Seznam stažených oblastí v ⚙ — jméno, velikost, datum, koš. */
async function vykresliMapyOffline() {
  const sekce = $('offline-sprava');
  if (!sekce) return;
  const store = await offlineStore();
  sekce.hidden = !store;
  if (!store) return;
  const oblasti = await store.seznam().catch(() => []);
  const celkem = oblasti.reduce((s, o) => s + (o.bajtu || 0), 0);
  $('offline-souhrn').textContent = oblasti.length
    ? tf('offline.summary', { size: velikost(celkem, state.lang) }, state.lang)
    : t('offline.empty', state.lang);
  fill($('offline-seznam'), oblasti, (o) => {
    const li = document.createElement('li');
    li.className = 'manage-row offline-row';
    const jmeno = el('span', 'manage-adresa offline-jmeno', o.nazev);
    jmeno.title = o.nazev;
    const kolik = el('span', 'offline-velikost', tf('offline.row', {
      size: velikost(o.bajtu || 0, state.lang),
      date: new Date(o.kdy).toLocaleDateString(state.lang),
    }, state.lang));
    li.append(jmeno, kolik, ...tlacitkoKose(o.nazev, 'offline.removeOne', async () => {
      await store.smaz(o.id);
      notice(tf('offline.removed', { name: o.nazev }, state.lang));
      vykresliMapyOffline();
    }));
    return li;
  });
}

/**
 * Co se o chybě řekne uživateli.
 *
 * 🚨 Ochrana, o které se mlčí, se nedá odlišit od poruchy. Proxy od 30. 8. 2026
 * odmítá dotazy nad rámec kvóty (`lib/rate-limit.js`) a bez tohohle by z toho
 * v appce bylo obecné „Data se nepodařilo načíst" — tedy zpráva, po které
 * člověk mačká znovu a znovu, protože netuší, že má počkat.
 *
 * Rozlišují se dva stavy, které vypadají stejně a znamenají něco jiného:
 * **moc dotazů teď** (počkej minutu) a **vyčerpaný denní příděl** (počkej
 * do zítřka, ale zbytek appky jede dál).
 */
function textChyby(e, obecny) {
  if (e?.status === 429) {
    return t(e.kvota ? 'error.quota' : 'error.tooMany', state.lang);
  }
  return `${t(obecny, state.lang)} ${e?.message || ''}`.trim();
}

/* ============================================================
   DAR (R7)

   🚨 Dar NIC neodemyká a nikdy nesmí. Jinak z něj je platba za digitální
   obsah a spadne pod povinný Play Billing. Proto tady není jediný zápis
   do `state` — obrazovka jen ukáže údaje a odkazy ven.

   Kód QR kreslí vlastní `lib/qr.js`: obrázek nese číslo účtu a chybně
   zakódovaný kód pošle peníze jinam, aniž by to appka poznala.
   ============================================================ */

/** Vybraná částka pro QR. `null` = bez částky, banka se zeptá. */
let darCastka = DEFAULT_AMOUNT;

function openDonate() {
  // ⚠️ Nastavení se zavře. Dva zamčené dialogy nad sebou znamenají, že
  // Escape zavře ten horní a člověk zůstane v tom, ze kterého odešel.
  $('settings-dialog').close();

  vykresliCastky();
  $('donate-custom').value = '';
  vykresliDar();
  $('donate-dialog').showModal();
}

/** Tlačítka s nabídnutými částkami. Vlastní číslo se píše do pole pod nimi. */
function vykresliCastky() {
  const tlacitka = AMOUNTS.map((castka) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'donate-amount';
    b.textContent = `${castka} Kč`;
    b.dataset.amount = String(castka);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      darCastka = castka;
      $('donate-custom').value = '';   // ⚠️ jinak by svítily dvě částky naráz
      vykresliDar();
    });
    return b;
  });
  $('donate-amounts').replaceChildren(...tlacitka);
}

/**
 * Překreslí QR, číslo účtu a odkazy podle vybrané částky.
 *
 * ⚠️ Pod kódem je vždycky ČÍSLO ÚČTU a věta o tom, co v kódu je. Samotný
 * QR mlčí: z obrázku se nepozná, jestli v něm je stovka, nula, nebo
 * překlep — a přijít na to až v bankovní appce je pozdě.
 */
function vykresliDar() {
  for (const b of $('donate-amounts').children) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.amount) === darCastka));
  }

  $('donate-acc').textContent = tf('donate.account', { iban: ibanPretty(DONATE.iban) }, state.lang);
  $('donate-amount-note').textContent = darCastka === null
    ? t('donate.noAmount', state.lang)
    : tf('donate.withAmount', { amount: darCastka }, state.lang);

  $('donate-revolut').href = revolutUrl(darCastka);
  $('donate-paypal').href = paypalUrl(darCastka);
  $('donate-note').textContent = paymentNote();

  const box = $('donate-qr');
  try {
    const qr = qrEncode(spdString({ amount: darCastka }));
    const okraj = 4;
    const strana = qr.size + okraj * 2;
    // Jeden `<path>` místo tisíce obdélníků; `shape-rendering` vypne
    // vyhlazování, aby hrany modulů zůstaly ostré i po zvětšení.
    box.innerHTML = `<svg viewBox="0 0 ${strana} ${strana}" role="img" aria-label="${
      t('donate.qrTitle', state.lang)}" shape-rendering="crispEdges">`
      + `<rect width="${strana}" height="${strana}" fill="#fff"/>`
      + `<path d="${qrPath(qr, okraj)}" fill="#000"/></svg>`;
  } catch (e) {
    // Cesta k zaplacení musí zůstat i bez obrázku — číslo účtu je pod ním.
    box.textContent = t('donate.qrFailed', state.lang);
    console.warn('[MeteoTrace] QR se nepovedl:', e.message);
  }
}

/* ============================================================
   UPOZORNĚNÍ NA VÝSTRAHY

   Karta výstrah se od 29. 8. 2026 při klidu schovává, takže výstraha se
   dá přehlédnout. Michal: *„pokud jsou, musí i notifikovat."*

   ⚠️ Rozhodování (co je nové, od jaké závažnosti) je v `lib/warn-notify.js`
   a `lib/severity.js` — tady je jen zapojení.
   ============================================================ */

/**
 * Most do androidího obalu. `null` v prohlížeči.
 *
 * 🚨 Jen obal umí hlídat, když appka neběží. V prohlížeči by to znamenalo
 * push server a service worker s vlastní cache — a ten je v obalu schválně
 * vypnutý (servíruje se z balíčku). Prohlížeč proto upozorní jen tehdy,
 * když je appka otevřená, a **musí se to říct**: slíbené hlídání, které
 * nehlídá, je horší než žádné.
 */
function obal() {
  const m = window.MeteoTraceObal;
  return m && typeof m.umiUpozorneni === 'function' && m.umiUpozorneni() ? m : null;
}

/** Co se o hlídání napíše do nastavení. */
function vypisStavUpozorneni() {
  const p = $('notify-note');
  if (!p) return;

  const most = obal();
  let text = '';

  if (!state.notify) {
    text = '';                                   // vypnuto: není co vysvětlovat
  } else if (!most) {
    // 🚨 Prohlížeč umí upozornit, ale JEN když je appka otevřená — na pozadí
    // by k tomu potřeboval push server, který nemáme. Slíbit hlídání, které
    // nehlídá, je horší než přiznat mez.
    text = typeof Notification !== 'function'
      ? t('notify.unsupported', state.lang)
      : t('notify.browserOnly', state.lang);
  } else if (!most.majiPovoleni()) {
    text = t('notify.denied', state.lang);
  } else {
    const { mista, zOtevreneho } = hlidanaMista(state.places, state.hlidana, state.place);
    if (!mista.length) {
      text = t('notify.watchingNone', state.lang);
    } else {
      // 🚨 Musí říct, CO se hlídá (`R37`) a KDE (`R38`). Bez bouřek z radaru
      // to výslovně řekne, že na bouřku bez výstrahy ČHMÚ appka neupozorní.
      text = tf(state.bourky ? 'notify.watching' : 'notify.watchingNoStorm',
        { place: spojJmena(mista.map((m) => m.name)) }, state.lang);
      // ⚠️ Hlídá se otevřené místo → říct, že to jde jinak. Jinak člověk
      // neví, že si v práci tím, že otevře Plzeň, přestane hlídat domov.
      text += ` ${t(zOtevreneho ? 'notify.watchOpen' : 'notify.watchSaved', state.lang)}`;
    }
  }

  p.textContent = text;
  p.hidden = !text;
  // Volba bouřek jen tam, kde má smysl: v obalu a se zapnutými upozorněními.
  // V prohlížeči na pozadí nehlídá nic (`R17`), tak ať nic neslibuje.
  const radek = $('storm-row');
  if (radek) radek.hidden = !state.notify || !most;
  // Déšť (`R42`) jako bouřka: jen v obalu a se zapnutými upozorněními.
  const radekDeste = $('rain-row');
  if (radekDeste) radekDeste.hidden = !state.notify || !most;
}

/**
 * „Horšovský Týn, Plzeň a Klatovy" v jazyce appky.
 * ⚠️ `Intl.ListFormat` nemusí starší WebView znát — pak čárky.
 */
function spojJmena(jmena) {
  try {
    return new Intl.ListFormat(state.lang, { style: 'long', type: 'conjunction' }).format(jmena);
  } catch {
    return jmena.join(', ');
  }
}

/**
 * Řekne obalu, co má hlídat — nebo že nemá hlídat nic.
 *
 * Hlídají se uložená místa se zapnutým zvonkem (`R38`); bez nich to
 * otevřené na meteostanici (`hlidanaMista`).
 *
 * ⚠️ Volá se při KAŽDÉ změně místa, jazyka i prahu. Hlídání bodu, který si
 * uživatel dávno přepnul, je horší než žádné: upozornění by chodila na
 * cizí město a vypadalo by to jako vada.
 */
function zapisHlidani() {
  const most = obal();
  if (!most) return;

  const { mista } = hlidanaMista(state.places, state.hlidana, state.place);
  if (!state.notify || !mista.length) {
    most.nehlidejVystrahy();
    return;
  }

  // ⚠️ Nadpisy se skládají TADY, v jazyce appky. `strings.xml` v obalu se
  // řídí jazykem systému — kdo má appku česky a telefon anglicky, dostal by
  // českou appku a anglické upozornění.
  most.hlidejMista(JSON.stringify({
    lang: state.lang,
    prah: state.notify,
    bourky: state.bourky === true,
    dest: state.dest === true,
    mista: mista.map((m) => ({
      lat: m.lat,
      lon: m.lon,
      jmeno: m.name,
      nadpis: (textUpozorneni({ nove: [{ event: '' }], misto: m.name, lang: state.lang }) || { nadpis: '' }).nadpis,
      nadpisBourka: tf('storm.title', { place: m.name }, state.lang),
      nadpisDest: tf('rain.title', { place: m.name }, state.lang),
      // Sníh (`druh: 'snih'` v odpovědi radaru) má vlastní nadpis — obal
      // vybere podle odpovědi, sám o počasí nerozhoduje.
      nadpisSnih: tf('rain.snowTitle', { place: m.name }, state.lang),
    })),
  }));
}

/**
 * Po každé změně hlídaných míst: smazané místo vypadne, obal dostane nový
 * seznam a nastavení řekne, co se hlídá.
 */
function poZmeneHlidanych() {
  const ciste = vycistiKlice(state.places, state.hlidana);
  if (ciste.length !== state.hlidana.length) {
    state.hlidana = ciste;
    save();
  }
  zapisHlidani();
  vypisStavUpozorneni();
}

/* ============================================================
   RANNÍ A VEČERNÍ ZPRÁVA (`R25`)

   Michal 17. 9. 2026: *„večerní a ranní zprávy/předpovědi o počasí
   v aktuální lokaci místa telefonu."*

   🚨 „Aktuální lokace" znamená POSLEDNÍ, KTEROU APPKA ZNÁ. Zjišťovat
   polohu na pozadí by chtělo `ACCESS_BACKGROUND_LOCATION`, tedy zvlášť
   posuzované oprávnění na Play — a to by zdrželo vydání (`R25`). Proto
   souřadnice posílá web pokaždé, když je má, a obal si je pamatuje.
   ============================================================ */

/** Most do obalu pro zprávy. `null` v prohlížeči i ve starším obalu. */
function obalZpravy() {
  const m = window.MeteoTraceObal;
  return m && typeof m.umiZpravy === 'function' && m.umiZpravy() ? m : null;
}

/** „06:30" → 390. Neplatný tvar vrací výchozí hodnotu, ne NaN. */
function minutyZCasu(hhmm, vychozi) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return vychozi;
  const min = Number(m[1]) * 60 + Number(m[2]);
  return min >= 0 && min < 1440 ? min : vychozi;
}

/**
 * Jméno sady jednotek pro server.
 *
 * ⚠️ Posílá se JMÉNO, ne rozepsaná trojice: kdyby se posílaly jednotlivé
 * jednotky, měl by server druhou tabulku a rozešly by se (`R17`).
 */
function sadaJednotek() {
  if (state.units?.temp === 'f') return 'imperial';
  if (state.units?.wind === 'mph') return 'uk';
  return 'metric';
}

/**
 * Jediný trychtýř pro polohu ze zařízení.
 *
 * 🚨 Dřív se `state.fix` zapisoval na pěti místech zvlášť. Zprávy potřebují
 * tu polohu znát i po zavření appky, takže by stačilo zapomenout na jediné
 * z nich a zprávy by tiše chodily pro staré místo.
 *
 * ⚠️ Jméno se dotahuje až potom a nikoho nezdržuje — je zadarmo z vlastních
 * hranic ORP (`R15`). Do té doby se pošle poloha bez jména; zpráva by jinak
 * musela čekat na dotaz, který s ní nesouvisí.
 */
function zapamatujPolohu(bod) {
  if (!isUsablePoint(bod)) return;
  state.fix = { lat: bod.lat, lon: bod.lon };
  // Kde jsem byl (`R35`): den a místo do deníku. Jméno se doplní níž.
  const den = localToday(Date.now());
  state.visits = recordVisit(state.visits, state.fix, den);
  save();
  zapisZpravy();
  zapisWidget();
  vypisStavZprav();

  jmenoBodu(state.fix, 'fix-jmeno').then((nazev) => {
    if (!nazev || !isUsablePoint(state.fix)) return;
    state.fixNazev = nazev;
    state.visits = recordVisit(state.visits, state.fix, den, nazev);
    save();
    zapisZpravy();
    zapisWidget();
    vypisStavZprav();
  }).catch(() => { /* bez jména se pošle poloha tak jako tak */ });
}

/**
 * Řekne obalu, kdy a pro co posílat zprávy — nebo že nemá posílat nic.
 *
 * ⚠️ Nadpisy se skládají TADY, v jazyce appky, a nesou jméno místa. Zpráva
 * bez jména by se tvářila, že je „tady", i když je z minulého týdne.
 */
function zapisZpravy() {
  const most = obalZpravy();
  if (!most) return;

  if (!state.zpravy?.zapnuto || !isUsablePoint(state.fix)) {
    most.vypniZpravy();
    return;
  }

  const place = state.fixNazev || t('search.myLocation', state.lang);
  most.nastavZpravy(
    state.fix.lat, state.fix.lon,
    tf('brief.titleMorning', { place }, state.lang),
    tf('brief.titleEvening', { place }, state.lang),
    state.lang, sadaJednotek(),
    minutyZCasu(state.zpravy.rano, 6 * 60 + 30),
    minutyZCasu(state.zpravy.vecer, 20 * 60),
  );
}

/* ============================================================
   HLÍDANÁ CESTA (`R41`)

   Miki 13. 10. 2026 vybral z návrhů jako první: „Domov → Plzeň, ve všední
   dny v 7:15" a hodinu před odjezdem upozornění, co čeká po cestě a jestli
   vyrazit dřív nebo později. Větu skládá server (`server/route-watch.js`),
   obal jen zvoní (`Cesty.kt`). Web řekne, KTERÉ cesty, KDY a dá jim body.
   ============================================================ */

/** Most do obalu pro hlídané cesty. `null` v prohlížeči i ve starším obalu. */
function obalCesty() {
  const m = obal();
  return m && typeof m.hlidejCesty === 'function' ? m : null;
}

/**
 * Řekne obalu, které cesty hlídat. Volá se po každé změně — a po startu,
 * protože obal si zadání nepamatuje napříč přeinstalováním.
 *
 * ⚠️ Nadpis jde HOTOVÝ, v jazyce appky (`R17`): `strings.xml` v obalu se
 * řídí jazykem systému.
 */
function zapisCesty() {
  const most = obalCesty();
  if (!most) return;
  const cesty = platneCesty(state.places, state.cesty);
  const seznam = Object.entries(cesty).map(([klic, c]) => {
    const r = state.places.routes.find((x) => x.key === klic);
    return {
      klic,
      nadpis: tf('routeWatch.title', { name: r.name }, state.lang),
      cas: minutyZCasu(c.cas, 7 * 60),
      dny: c.dny,
      jen: c.jen,
      body: c.body,
    };
  });
  most.hlidejCesty(JSON.stringify({ lang: state.lang, units: sadaJednotek(), cesty: seznam }));
}

/** Po změně tras: smazaná trasa vypadne z hlídání a obal dostane nový seznam. */
function poZmeneCest() {
  const ciste = platneCesty(state.places, state.cesty);
  if (Object.keys(ciste).length !== Object.keys(state.cesty).length) {
    state.cesty = ciste;
    save();
  }
  zapisCesty();
}

/**
 * Trasa se zrovna spočítala na obrazovce — je-li to hlídaná cesta, obnoví
 * se jí body. Silnice se mění (objížďka, nová dálnice) a body z doby
 * zapnutí by časem hlídaly cestu, kterou už nikdo nejezdí.
 */
function obnovBodyHlidaneCesty(trasa) {
  const ulozena = najdiUlozenouTrasu();
  const c = ulozena && state.cesty[ulozena.key];
  if (!c) return;
  const body = bodyDoDotazu(vzorkyCesty(trasa));
  if (!body || body === c.body) return;
  state.cesty[ulozena.key] = { ...c, body };
  save();
  zapisCesty();
}

/** Ciferník s ručičkami — kresba, ne emoji (viz zvonek). */
const BUDIK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4.2l2.8 1.8"/>'
  + '<path d="M5 4.5 2.8 6.7M19 4.5l2.2 2.2"/></svg>';

/**
 * Budík u uložené trasy a pod řádkem jeho nastavení.
 *
 * 🚨 Ve SLOUPCI ZVONKU — tam, kde mají místa zvonek (`R38`). Trasa se
 * nehlídá „pořád", ale v čase odjezdu; jiný znak, stejné místo, stejný
 * význam: „ozvi se mi".
 *
 * Nastavení se rozbalí POD řádek, ne do druhého dialogu: dialog nad
 * dialogem se odklikává naslepo a Escape by zavřel ten spodní.
 *
 * @returns {{budik: HTMLButtonElement, panel: HTMLElement}}
 */
function cestaVRadku(r) {
  const budik = document.createElement('button');
  budik.type = 'button';
  budik.className = 'manage-zvonek manage-budik';
  budik.innerHTML = BUDIK_SVG;

  const panel = el('div', 'cesta-nastaveni');
  panel.hidden = true;
  const idPanelu = `cesta-${Math.abs(hashText(r.key))}`;
  panel.id = idPanelu;
  budik.setAttribute('aria-controls', idPanelu);
  budik.setAttribute('aria-expanded', 'false');

  const ulozena = () => cistaCesta(state.cesty[r.key]);
  const popis = () => {
    const c = ulozena();
    budik.setAttribute('aria-pressed', String(!!c));
    const text = c
      ? tf('routeWatch.on', { name: r.name, days: dnyText(c.dny, state.lang), time: c.cas }, state.lang)
      : tf('routeWatch.start', { name: r.name }, state.lang);
    budik.title = text;
    budik.setAttribute('aria-label', text);
  };
  popis();

  // ── obsah panelu ──
  const c0 = ulozena();
  const cas = document.createElement('input');
  cas.type = 'time';
  cas.step = 300;
  cas.className = 'cesta-cas';
  cas.value = c0?.cas || '07:00';
  const casLabel = el('label', 'cesta-pole', [el('span', '', t('routeWatch.departure', state.lang)), cas]);

  const vybraneDny = new Set(c0?.dny || DNY_VYCHOZI);
  const dny = el('div', 'cesta-dny');
  dny.setAttribute('role', 'group');
  dny.setAttribute('aria-label', t('routeWatch.days', state.lang));
  for (let d = 1; d <= 7; d++) {
    const b = el('button', 'cesta-den', t(`routeWatch.day${d}`, state.lang));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(vybraneDny.has(d)));
    b.addEventListener('click', () => {
      if (vybraneDny.has(d)) vybraneDny.delete(d); else vybraneDny.add(d);
      b.setAttribute('aria-pressed', String(vybraneDny.has(d)));
    });
    dny.append(b);
  }

  const jen = document.createElement('input');
  jen.type = 'checkbox';
  jen.checked = !!c0?.jen;
  const jenLabel = el('label', 'cesta-jen', [jen, el('span', '', t('routeWatch.onlyHazard', state.lang))]);

  const stav = el('p', 'cesta-stav');
  stav.setAttribute('role', 'status');
  stav.setAttribute('aria-live', 'polite');

  const ulozit = el('button', 'cesta-ulozit', t(c0 ? 'routeWatch.update' : 'routeWatch.save', state.lang));
  ulozit.type = 'button';
  const prestat = el('button', 'cesta-prestat', t('routeWatch.stop', state.lang));
  prestat.type = 'button';
  prestat.hidden = !c0;

  panel.append(
    el('div', 'cesta-radek', [casLabel, dny]),
    jenLabel,
    el('p', 'hint cesta-poznamka', t('routeWatch.note', state.lang)),
    stav,
    el('div', 'cesta-tlacitka', [prestat, ulozit]),
  );

  budik.addEventListener('click', () => {
    const otevrit = panel.hidden;
    // Otevřený smí být jen jeden — jinak se dialog roztáhne přes celou výšku.
    for (const jiny of $('places-dialog').querySelectorAll('.cesta-nastaveni:not([hidden])')) {
      if (jiny !== panel) jiny.dispatchEvent(new Event('cesta:zavrit'));
    }
    panel.hidden = !otevrit;
    budik.setAttribute('aria-expanded', String(otevrit));
    if (otevrit) cas.focus();
  });
  panel.addEventListener('cesta:zavrit', () => {
    panel.hidden = true;
    budik.setAttribute('aria-expanded', 'false');
  });

  ulozit.addEventListener('click', async () => {
    if (!cas.value) { stav.textContent = t('routeWatch.noTime', state.lang); return; }
    if (!vybraneDny.size) { stav.textContent = t('routeWatch.noDays', state.lang); return; }
    ulozit.disabled = true;
    stav.textContent = t('routeWatch.computing', state.lang);
    try {
      // 🚨 Body se počítají TEĎ, jednou. Na pozadí by obal musel na router
      // a kvóta openrouteservice je společná všem uživatelům.
      const spocitana = await spocitejTrasu({
        from: r.from, to: r.to, via: r.via, profil: r.profile, rychlostKmh: state.route.rychlostKmh || 90,
      }, 'cesta');
      const body = spocitana ? bodyDoDotazu(vzorkyCesty(spocitana.trasa)) : '';
      const nova = cistaCesta({ cas: cas.value, dny: [...vybraneDny], jen: jen.checked, body });
      if (!nova) { stav.textContent = t('routeWatch.failed', state.lang); return; }
      state.cesty = { ...state.cesty, [r.key]: nova };
      save();
      // Povolení se žádá AŽ TEĎ, při zapnutí — jako u výstrah (`R17`).
      const most = obalCesty();
      if (most && typeof most.majiPovoleni === 'function' && !most.majiPovoleni()) most.zadejOPovoleni();
      zapisCesty();
      notice(tf('routeWatch.started', { name: r.name, days: dnyText(nova.dny, state.lang), time: nova.cas }, state.lang));
      renderManageRoutes();
      vypisStavNaPozadi();
    } catch (e) {
      if (requests.isAbort(e)) return;
      stav.textContent = t('routeWatch.failed', state.lang);
    } finally {
      ulozit.disabled = false;
    }
  });

  prestat.addEventListener('click', () => {
    const { [r.key]: _pryc, ...zbytek } = state.cesty;
    state.cesty = zbytek;
    save();
    zapisCesty();
    notice(tf('routeWatch.stopped', { name: r.name }, state.lang));
    renderManageRoutes();
    vypisStavNaPozadi();
  });

  return { budik, panel };
}

/** Krátký otisk textu — na id panelu, ať se klíč trasy nedává do DOM celý. */
function hashText(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

/* ============================================================
   WIDGET NA PLOŠE (`R29`)

   Obsah skládá server (`/api/widget`), obal ho jen kreslí. Web mu řekne
   jediné: pro jaké místo.
   ============================================================ */

/** Most do obalu pro widget. `null` v prohlížeči i ve starším obalu. */
function obalWidget() {
  const m = window.MeteoTraceObal;
  return m && typeof m.umiWidget === 'function' && m.umiWidget() ? m : null;
}

/**
 * Řekne obalu, pro jaké místo má widget ukazovat počasí.
 *
 * 🚨 Stejně jako ranní zpráva (`R25`): POSLEDNÍ POLOHA, KTEROU APPKA ZNÁ.
 * Výchozí widget počasí na ploše ukazuje polohu telefonu — a MeteoTrace
 * se s ním má dát nastohovat, takže musí jít pro totéž místo. Kdo polohu
 * appce nikdy nedal, dostane místo z meteostanice; bez toho by widget
 * zůstal prázdný, i když appka nějaké místo zná.
 *
 * ⚠️ Volá se často (start, každá poloha, každé místo, jazyk); obal stahuje
 * jen při změně nebo u starých dat.
 */
function zapisWidget() {
  const most = obalWidget();
  if (!most) return;
  const bod = isUsablePoint(state.fix)
    ? { lat: state.fix.lat, lon: state.fix.lon, name: state.fixNazev || t('search.myLocation', state.lang) }
    : isUsablePoint(state.place) ? state.place : null;
  // Bez místa widget sám řekne, co udělat (`widget_pocasi_prazdny`).
  if (!bod) return;
  most.nastavWidget(bod.lat, bod.lon, bod.name || '', state.lang, sadaJednotek());
}

/**
 * Co se o zprávách napíše v nastavení.
 *
 * 🚨 Nic z toho nesmí mlčet (`R17`): zapnutý přepínač bez polohy by sliboval
 * zprávy, které nemají odkud chodit — a přišlo by se na to až tím, že ráno
 * nic nedorazí.
 */
function vypisStavZprav() {
  const vyber = $('set-briefs');
  const rano = $('brief-times');
  const vecer = $('brief-times-evening');
  const p = $('brief-note');
  if (!vyber || !p) return;

  const most = obalZpravy();
  const zapnuto = !!state.zpravy?.zapnuto;
  vyber.value = zapnuto ? 'on' : 'off';
  if (rano) rano.hidden = !zapnuto;
  if (vecer) vecer.hidden = !zapnuto;

  let text = '';
  if (!most) {
    // V prohlížeči zprávy chodit neumí — na pozadí by to chtělo push server.
    text = t('settings.briefsWeb', state.lang);
  } else if (!zapnuto) {
    text = '';
  } else if (!most.majiPovoleni()) {
    text = t('notify.denied', state.lang);
  } else if (!isUsablePoint(state.fix)) {
    text = t('settings.briefsNoPlace', state.lang);
  } else {
    text = tf('settings.briefsWhere', {
      place: state.fixNazev || t('search.myLocation', state.lang),
    }, state.lang);
  }

  p.textContent = text;
  p.hidden = !text;
}

/* ============================================================
   STAV NA POZADÍ (`R37`)

   🚨 Ranní a večerní zprávy Michalovi dvakrát (23. 9. a 9. 10. 2026)
   nechodily a nedalo se zjistit proč — řetěz na emulátoru jel, server
   odpovídal, a co dělal telefon, nebylo vidět. Tichá porucha se od tiché
   funkce nedá odlišit. Tady je odpověď na „funguje to?" v telefonu samotném.
   Obal dodá fakta (`StavNaPozadi.kt`), věty skládá web v jazyce appky.
   ============================================================ */

/** Most pro stav na pozadí. `null` v prohlížeči i ve starším obalu. */
function obalStav() {
  const m = window.MeteoTraceObal;
  return m && typeof m.umiStavNaPozadi === 'function' && m.umiStavNaPozadi() ? m : null;
}

/**
 * Kdy se poslední kontrola řekne nahlas jako pozdní. Interval je 15 minut
 * a Android ho smí o pár minut posunout; tři intervaly už nejsou náhoda.
 */
const KONTROLA_POZDE_MS = 45 * 60_000;

/** Skupina podle používání, od které Android appku na pozadí omezuje. */
const SKUPINA_OMEZENA = 45;

/**
 * Čas v pásmu TELEFONU: „10:42", „včera 20:05", „zítra 06:30", „8. 10. 06:30".
 * ⚠️ Ne v pásmu místa: budíky i kontroly běží podle hodin telefonu.
 */
function kdyNaTelefonu(ms, ted = Date.now()) {
  const pasmo = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const p = momentParts(ms, ted, pasmo, state.lang);
  if (!p) return '—';
  if (p.shift === 0) return p.time;
  if (p.shift === 1) return tf('when.tomorrow', { time: p.time }, state.lang);
  if (p.shift === -1) return tf('when.yesterday', { time: p.time }, state.lang);
  return tf('when.date', { date: p.date, time: p.time }, state.lang);
}

/**
 * Co se děje na pozadí — do nastavení.
 *
 * ⚠️ Ukazuje se jen v obalu a jen tehdy, když je co hlídat (upozornění nebo
 * zprávy). Každý řádek je věta; varování navíc zvýrazní barva, ale NIKDY
 * nenese údaj sama (`tile-tone.js`).
 */
function vypisStavNaPozadi() {
  const blok = $('bg-status');
  const seznam = $('bg-status-list');
  const tlacitko = $('bg-status-settings');
  if (!blok || !seznam) return;

  const most = obalStav();
  const zpravyZap = !!state.zpravy?.zapnuto;
  const maCesty = Object.keys(platneCesty(state.places, state.cesty)).length > 0;
  let s = null;
  if (most && (state.notify || zpravyZap || maCesty)) {
    try { s = JSON.parse(most.stavNaPozadi()); } catch { s = null; }
  }
  if (!s) { blok.hidden = true; return; }

  const ted = Date.now();
  const radky = [];   // [věta, je to varování?]
  const rekni = (text, varovani = false) => radky.push([text, varovani]);

  if (state.notify) {
    // Co telefon OPRAVDU hlídá (`R38`) — z obalu, ne z toho, co si myslí web.
    const jmena = (Array.isArray(s.mista) ? s.mista : []).filter((j) => typeof j === 'string' && j);
    if (jmena.length) rekni(tf('notify.phoneWatches', { places: spojJmena(jmena) }, state.lang));
    else if (!s.hlida && hlidanaMista(state.places, state.hlidana, state.place).mista.length) {
      rekni(t('notify.phoneWatchesNothing', state.lang), true);
    }
    if (!s.kontrolaMs) rekni(t('notify.noCheck', state.lang));
    else if (ted - s.kontrolaMs > KONTROLA_POZDE_MS) rekni(tf('notify.lateCheck', { when: kdyNaTelefonu(s.kontrolaMs, ted) }, state.lang), true);
    else rekni(tf('notify.lastCheck', { when: kdyNaTelefonu(s.kontrolaMs, ted) }, state.lang));
  }

  if (zpravyZap && s.zpravy) {
    const druhy = [['morning', 'notify.briefLastMorning'], ['evening', 'notify.briefLastEvening']];
    for (const [druh, klic] of druhy) {
      const z = s.zpravy[druh] || {};
      if (z.zprava) rekni(tf(klic, { when: kdyNaTelefonu(z.zprava, ted) }, state.lang));
      // 🚨 Budík zazvonil a zpráva nepřišla — tohle je přesně ta tichá porucha.
      if (z.budik > (z.zprava || 0) && z.vysledek && z.vysledek !== 'ok') {
        rekni(tf('notify.briefFailed', {
          when: kdyNaTelefonu(z.budik, ted), why: t(`notify.briefWhy.${z.vysledek}`, state.lang),
        }, state.lang), true);
      }
    }
    if (!druhy.some(([d]) => s.zpravy[d]?.zprava)) rekni(t('notify.briefNoneYet', state.lang));
    const dalsi = druhy.map(([d]) => s.zpravy[d]?.dalsi).filter((ms) => ms > ted).sort((a, b) => a - b)[0];
    if (dalsi) rekni(tf('notify.briefNext', { when: kdyNaTelefonu(dalsi, ted) }, state.lang));
    else if (s.zpravy.zapnuto) rekni(t('notify.briefNotPlanned', state.lang), true);
  }

  // Hlídané cesty (`R41`): co telefon OPRAVDU hlídá a kdy se příště ozve.
  if (maCesty) {
    const cesty = (Array.isArray(s.cesty) ? s.cesty : []).filter((c) => c && typeof c.nadpis === 'string');
    if (!cesty.length) rekni(t('routeWatch.statusNothing', state.lang), true);
    for (const c of cesty) {
      rekni(c.dalsi > ted
        ? tf('routeWatch.statusNext', { name: c.nadpis, when: kdyNaTelefonu(c.dalsi, ted) }, state.lang)
        : tf('routeWatch.statusNotPlanned', { name: c.nadpis }, state.lang), !(c.dalsi > ted));
      // 🚨 Budík zazvonil a upozornění nepřišlo — tichá porucha (`R37`).
      // ⚠️ „prazdne" u cesty NENÍ porucha: při „jen když něco hrozí" je klid.
      if (c.budik > (c.zprava || 0) && (c.vysledek === 'sit' || c.vysledek === 'zakazano')) {
        rekni(tf('routeWatch.statusFailed', {
          name: c.nadpis, when: kdyNaTelefonu(c.budik, ted), why: t(`notify.briefWhy.${c.vysledek}`, state.lang),
        }, state.lang), true);
      }
    }
  }

  for (const k of s.kanaly || []) {
    const tyka = (k.id === 'vystrahy' && state.notify) || (k.id === 'zpravy' && zpravyZap)
      || (k.id === 'cesty' && maCesty);
    if (tyka && !k.zapnuto) rekni(tf('notify.channelOff', { name: k.jmeno }, state.lang), true);
  }
  if (s.omezeno || s.skupina >= SKUPINA_OMEZENA) rekni(t('notify.batteryRestricted', state.lang), true);
  else if (s.setreni) rekni(t('notify.batteryOptimized', state.lang));
  else rekni(t('notify.batteryFree', state.lang));

  seznam.replaceChildren(...radky.map(([text, varovani]) => {
    const li = document.createElement('li');
    li.textContent = text;
    if (varovani) li.classList.add('bg-status-varovani');
    return li;
  }));
  // Tlačítko jen tam, kde je co v telefonu přepnout.
  if (tlacitko) tlacitko.hidden = !(s.setreni || radky.some(([, v]) => v));
  blok.hidden = false;
}

/**
 * Zapnutí a vypnutí upozornění z nastavení.
 *
 * 🚨 Povolení se žádá AŽ TEĎ, při zapnutí — ne při startu appky. Dialog,
 * o který si nikdo neřekl, se odklikne pryč a podruhé už Android nenabídne.
 */
function zmenUpozorneni(hodnota) {
  const karta = prahKarty(state.notify);
  state.notify = hodnota || '';
  save();
  // „Nízká" zapnutá nebo vypnutá → karta to ukáže hned, ne až po načtení (R54).
  if (posledniVystrahy !== undefined && prahKarty(state.notify) !== karta) {
    renderWarnings(posledniVystrahy);
  }

  const most = obal();
  if (state.notify) {
    if (most) {
      if (!most.majiPovoleni()) most.zadejOPovoleni();
    } else if (typeof Notification === 'function' && Notification.permission === 'default') {
      // V prohlížeči se ptá prohlížeč. ⚠️ Až teď, při zapnutí — dialog,
      // o který si nikdo neřekl, se odklikne pryč a podruhé se nenabídne.
      Notification.requestPermission().then(vypisStavUpozorneni).catch(() => {});
    }
  }

  zapisHlidani();
  // ⚠️ Android odpovídá na dialog až po chvíli a most výsledek nevrací —
  // stav se proto přečte znovu, ne odhadne.
  setTimeout(() => { vypisStavUpozorneni(); vypisStavNaPozadi(); }, 800);
  vypisStavUpozorneni();
  vypisStavNaPozadi();
}

/**
 * Upozorní na novou výstrahu, když je appka zrovna otevřená.
 *
 * ⚠️ Není to zdvojení s obalem, ale jeho doplněk: obal kontroluje jednou za
 * čtvrt hodiny, takže by se člověk s otevřenou appkou dozvěděl o bouřce
 * později než ten, kdo ji má zavřenou. Paměť (`state.oznameno`) je společná,
 * takže se to samo nepřekřikuje.
 *
 * ⚠️ Paměť se ukládá i tehdy, když se nezvoní. Jinak by první zapnutí
 * upozornění zazvonilo na všechno, co zrovna platí — tedy na věci, které
 * uživatel dávno zná.
 */
function upozorniPokudNove(payload, stav) {
  const { nove, klice } = noveVystrahy({
    warnings: payload?.warnings,
    jizOznameno: state.oznameno,
    nowMs: Date.now(),
    prah: state.notify || undefined,
  });

  const prvniPohled = !state.oznameno.length;
  // 🚨 Konec výstrah se pozná JEŠTĚ PŘED přepsáním paměti — potom už by
  // nebylo z čeho poznat, že tu nějaké byly.
  const konec = vystrahySkoncily({ stav, jizOznameno: state.oznameno });

  state.oznameno = klice;
  save();

  // Dobrá zpráva: „už je po nich". ⚠️ Řekne se JEDNOU — paměť se právě
  // vyprázdnila, takže se to příště nemá z čeho spustit znovu. Opakovaná
  // dobrá zpráva svoji cenu ztratí a začne otravovat stejně jako špatná.
  if (konec && state.notify && !obal()
      && typeof Notification === 'function' && Notification.permission === 'granted') {
    try {
      new Notification(t('notify.endedTitle', state.lang), {
        body: tf('notify.endedBody', { place: state.place?.name || '' }, state.lang),
        tag: 'meteotrace-vystrahy',
      });
    } catch { /* prohlížeč odmítl; karta to řekne tak jako tak */ }
  }

  if (!state.notify || !nove.length) return;
  // 🚨 Při prvním pohledu se MLČÍ. Zapnout upozornění a hned dostat pět
  // zpráv o tom, co platí od včerejška, je způsob, jak si je člověk vypne.
  if (prvniPohled) return;

  const text = textUpozorneni({ nove, misto: state.place?.name || '', lang: state.lang });
  if (!text) return;

  // V obalu zvoní systém, ne stránka — jinak by přišly dvě zprávy o téže věci.
  if (obal()) return;
  if (typeof Notification !== 'function' || Notification.permission !== 'granted') return;
  try {
    new Notification(text.nadpis, { body: text.telo, tag: 'meteotrace-vystrahy' });
  } catch { /* prohlížeč to odmítl; karta výstrah zůstává */ }
}

function fillOptions(select, items, selected) {
  select.innerHTML = '';
  for (const it of items) {
    const o = document.createElement('option');
    o.value = it.value;
    o.textContent = it.text;
    if (it.value === selected) o.selected = true;
    select.append(o);
  }
}

/**
 * Přepnutí jazyka.
 *
 * Prázdná hodnota znamená „podle zařízení" — uloží se jako prázdná, aby si
 * appka příště zase řekla o odhad, a ne aby zabetonovala dnešní výsledek.
 */
function zmenJazyk(kod) {
  state.langManual = kod || '';
  state.lang = kod || detectLang(navigator.languages || []);
  save();
  prekresliVse();
}

function zmenJednotku(osa, hodnota) {
  state.units = { ...state.units, [osa]: hodnota };
  save();
  prekresliVse();
}

/**
 * Překreslení po změně jazyka nebo jednotek.
 *
 * ⚠️ Nestačí přepsat texty se značkou `data-i18n`: čísla nesou jednotku
 * a hodiny nesou jazyk, takže se data musí složit znovu. Ven se kvůli tomu
 * nechodí — odpovědi drží klientská cache.
 */
function prekresliVse() {
  applyI18n();
  renderSaved();
  // 🚨 Zprávy nesou HOTOVÝ nadpis a jednotky — obal je neumí přeložit sám.
  // Bez tohohle by po přepnutí jazyka chodily dál česky (`R25`, `R17`).
  zapisZpravy();
  // Totéž widget: obsah skládá server v jazyce a jednotkách appky (`R29`).
  zapisWidget();
  // A hlídané cesty: nadpis i věta jsou v jazyce a jednotkách appky (`R41`).
  zapisCesty();
  vypisStavZprav();
  if (state.place) loadStation();
  if (state.route.from && state.route.to && !$('route-summary-card').hidden) loadRoute();
  // Statistika nese jednotky i jazyk v každém čísle — přepíše se celá.
  statsModule?.relabelStats();
  vypisStavPolohy();
}


function openPlaces() {
  renderManage();
  renderManageRoutes();
  $('places-dialog').showModal();
}

/**
 * Seznam pro správu.
 *
 * ⚠️ Překresluje se po každé změně, takže rozepsané jméno by se ztratilo.
 * Proto se překresluje jen při otevření, po přejmenování a po odebrání —
 * ne při psaní.
 */
function renderManage() {
  const list = state.places.places;
  const note = $('places-note');

  // Tři různé věci, které se nesmí splést: nemám nic uloženého · mám plno ·
  // nemůžu měnit. Prázdný dialog beze slova vypadá jako rozbitá appka.
  if (state.places.readOnly) note.textContent = t('places.readOnly', state.lang);
  else if (!list.length) note.textContent = t('places.empty', state.lang);
  else note.textContent = tf('places.count', { count: list.length, max: MAX_PLACES }, state.lang);
  note.hidden = false;
  // Záhlaví jen když je co popisovat.
  $('places-hlavicka').hidden = !list.length;

  const sHlidanim = spravaSHlidanim();
  $('places-manage').classList.toggle('s-hlidanim', sHlidanim);
  $('places-hlavicka').classList.toggle('s-hlidanim', sHlidanim);

  // 🚨 ADRESA VLEVO JAKO PEVNÝ TEXT, jméno vpravo jako pole. Michal
  // 30. 8. 2026: *„je divné přepisovat názvem adresu… levý sloupec adresa
  // (jako nepřepisovatelné pole) a pravý sloupec Název místa."*
  //
  // Do té doby se jméno psalo PŘES adresu, takže po přejmenování zbylo
  // v seznamu pět řádků „Domov, Práce, Babička" bez jediné stopy, kde
  // vlastně jsou. Adresa je od 30. 8. vlastní pole ve `places.js`
  // a přejmenování na ni nesahá.
  fill($('places-manage'), list, (p) => radekSpravyPolozky({
    popis: placeAddress(p),
    jmeno: p.name,
    vychozi: placeAddress(p),
    popisekPole: t('places.nameLabel', state.lang),
    prejmenuj: (input) => commitRename(p, input),
    kosKlic: 'places.removeOne',
    smaz: () => {
      state.places = forgetPlace(state.places, p.key);
      persistPlaces();
      notice(tf('places.removed', { name: p.name }, state.lang));
      renderManage();
      renderSaved();
      poZmeneHlidanych();
    },
    sHlidanim,
    // Zvonek jen se zapnutými upozorněními na výstrahy — bez nich není co
    // hlídat. Sloupec zůstává kvůli budíkům hlídaných cest (`R41`).
    zvonek: sHlidanim && state.notify ? zvonekMista(p) : null,
  }));
}

/**
 * Sloupec „Hlídat" jen tam, kde hlídání na pozadí opravdu běží: v obalu.
 * V prohlížeči by sliboval něco, co prohlížeč na pozadí neumí (`R17`).
 *
 * V něm zvonek u místa (`R38`, jen se zapnutými upozorněními na výstrahy)
 * a budík u trasy (`R41`, hlídaná cesta). ⚠️ Od 13. 10. 2026 sloupec NEZÁVISÍ
 * na upozorněních na výstrahy — hlídaná cesta je samostatná věc a kdo
 * nechce výstrahy, může chtít vědět, co ho čeká cestou do práce.
 */
function spravaSHlidanim() {
  return !!obal() && !state.places.readOnly;
}

/**
 * 🚨 ŘÁDEK SPRÁVY — JEDEN PRO MÍSTA I PRO TRASY.
 *
 * Miki 13. 10. 2026: *„každý pes jiná ves… u tras je ikona koše a u míst
 * je odebrat tlačítko… má to být prostě stejné všude, konzistentní
 * design!"* Do té doby měla místa adresu vlevo, jméno vpravo a textové
 * „Odebrat" na dvě klepnutí; trasy jen pole se jménem a koš z emoji, který
 * mazal na jedno klepnutí. Dvě správy téhož „co mám uložené" tak vypadaly
 * i chovaly se každá jinak.
 *
 * Teď je jeden řádek: pevný popis vlevo (adresa, nebo cesta) · jméno
 * vpravo · zvonek (jen místa, `R38`) · koš.
 */
function radekSpravyPolozky({ popis, jmeno, vychozi, popisekPole, prejmenuj, kosKlic, smaz, sHlidanim, zvonek }) {
  const li = document.createElement('li');
  li.className = 'manage-row';

  // Popis je TEXT, ne pole. ⚠️ Nesmí vypadat jako něco, do čeho se dá psát.
  const vlevo = el('span', 'manage-adresa', popis);
  vlevo.title = popis;

  // ⚠️ Pole je PRÁZDNÉ, dokud si člověk jméno nedal — a placeholder říká,
  // co se od něj čeká. Předvyplněná adresa vypadala jako hotová hodnota,
  // takže ji nikdo nepřepisoval; prázdné pole s „Zadej název" je výzva.
  const zobrazene = jmeno === vychozi ? '' : jmeno;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'manage-name';
  input.value = zobrazene;
  // Strop délky je vidět rovnou v poli — ořezat jméno až při ukládání
  // a nic neříct by vypadalo jako chyba.
  input.maxLength = MAX_NAME;
  input.disabled = state.places.readOnly;
  input.setAttribute('aria-label', popisekPole);
  input.placeholder = t('places.namePlaceholder', state.lang);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { input.value = zobrazene; input.blur(); }
  });
  input.addEventListener('blur', () => prejmenuj(input));

  li.append(vlevo, input);
  // Sloupec zvonku: u míst zvonek, u tras prázdná buňka téže šířky.
  if (sHlidanim) li.append(zvonek || el('span', 'manage-zvonek-misto'));
  li.append(...tlacitkoKose(jmeno, kosKlic, smaz));
  return li;
}

/** Koš — kresba, ne emoji: emoji si kreslí systém a motivu se nepodřídí. */
const KOS_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<path d="M4.5 6.5h15"/><path d="M9.5 6.5V4.5h5v2"/>'
  + '<path d="M6.6 6.5l.9 13h9l.9-13"/><path d="M10.2 10v6M13.8 10v6"/></svg>';

/**
 * Koš ve správě míst i tras — a k němu potvrzení Ano / Ne.
 *
 * 🚨 MAZÁNÍ SE POTVRZUJE ANO / NE, ne druhým klepnutím na koš. Miki
 * 13. 10. 2026: *„smazání místa bych nechal odsouhlasit Ano/Ne, aby
 * nezmizelo jako teď jen po jediném stisku."* Druhé klepnutí na TOTÉŽ místo
 * se udělá samo — dvojklepnutím nebo zakolísáním prstu — a místo zmizí,
 * aniž by si člověk přečetl, na co se ho appka ptá. Uložená místa appka
 * neumí znovu získat.
 *
 * Proto ⚠️ „Ne" stojí PŘESNĚ tam, kde byl koš, a „Ano" vlevo od něj:
 * dvojklepnutí na koš trefí „Ne" a nestane se nic. Hlídá `layout.html`.
 *
 * Otázka nastoupí do řádku místo jména, zvonku a koše; adresa (nebo cesta)
 * vlevo zůstane, aby bylo vidět, CO se maže. Ne samostatným dialogem —
 * nad dialogem správy by byl druhý a odklikával by se naslepo.
 *
 * Otevřené potvrzení smí být jen jedno v celém dialogu, místa i trasy
 * dohromady.
 *
 * @returns {HTMLElement[]} koš a schované potvrzení — obojí do řádku
 */
function tlacitkoKose(jmeno, popisKlic, smaz) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'manage-remove';
  btn.disabled = state.places.readOnly;
  btn.innerHTML = KOS_SVG;
  const popis = tf(popisKlic, { name: jmeno }, state.lang);
  btn.title = popis;
  btn.setAttribute('aria-label', popis);

  const ano = el('button', 'manage-ano', t('places.yes', state.lang));
  const ne = el('button', 'manage-ne', t('places.no', state.lang));
  ano.type = 'button';
  ne.type = 'button';
  // ⚠️ Pořadí: otázka, Ano, Ne — „Ne" je vpravo, na místě koše.
  const dotaz = el('div', 'manage-potvrzeni', [
    el('span', 'manage-potvrzeni-text', t('places.confirmRemove', state.lang)), ano, ne,
  ]);
  dotaz.setAttribute('role', 'group');
  dotaz.setAttribute('aria-label', tf('places.confirmRemoveNamed', { name: jmeno }, state.lang));
  dotaz.hidden = true;

  const zavri = (vratitOhnisko) => {
    dotaz.hidden = true;
    btn.closest('.manage-row')?.classList.remove('potvrzuje');
    if (vratitOhnisko) btn.focus();
  };
  dotaz.addEventListener('manage:zavrit', () => zavri(false));

  btn.addEventListener('click', () => {
    // V tomtéž dialogu (správa míst, nastavení s mapami offline).
    for (const jiny of (btn.closest('dialog') || document).querySelectorAll('.manage-potvrzeni:not([hidden])')) {
      jiny.dispatchEvent(new Event('manage:zavrit'));
    }
    btn.closest('.manage-row')?.classList.add('potvrzuje');
    dotaz.hidden = false;
    // Ohnisko na „Ne" — Enter omylem nic nesmaže.
    ne.focus();
  });
  ne.addEventListener('click', () => zavri(true));
  ano.addEventListener('click', () => smaz());

  return [btn, dotaz];
}

/** Obrys zvonku; zapnutý se vyplní (CSS). Kresba, ne emoji — viz domeček. */
const ZVONEK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
  + '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z"/><path d="M9.8 20.5a2.3 2.3 0 0 0 4.4 0"/></svg>';

/**
 * Zvonek u uloženého místa: hlídat ho na pozadí, i když není otevřené.
 *
 * 🚨 Michal 10. 10. 2026: pes doma v Horšovském Týně, on v práci v Plzni.
 * Hlídání do té doby šlo za otevřeným místem — otevřením Plzně přestal
 * hlídat domov.
 */
function zvonekMista(p) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'manage-zvonek';
  btn.innerHTML = ZVONEK_SVG;
  const popis = () => {
    const zap = jeHlidane(state.hlidana, p.key);
    btn.setAttribute('aria-pressed', String(zap));
    const text = tf(zap ? 'places.watchStop' : 'places.watchStart', { name: p.name }, state.lang);
    btn.title = text;
    btn.setAttribute('aria-label', text);
  };
  popis();
  btn.addEventListener('click', () => {
    const r = prepniHlidani(state.places, state.hlidana, p.key);
    // ⚠️ Plno se ŘEKNE. Zvonek, který po klepnutí jen zůstane zhasnutý,
    // vypadá jako rozbitý.
    if (r.plno) {
      notice(tf('places.watchFull', { max: MAX_HLIDANYCH }, state.lang));
      return;
    }
    state.hlidana = r.klice;
    save();
    popis();
    notice(tf(jeHlidane(state.hlidana, p.key) ? 'places.watchStarted' : 'places.watchStopped',
      { name: p.name }, state.lang));
    poZmeneHlidanych();
  });
  return btn;
}

function commitRename(place, input) {
  const nove = input.value.trim();
  const adresa = placeAddress(place);

  // ⚠️ PRÁZDNÉ POLE JE VÝCHOZÍ STAV, NE CHYBA. Od 30. 8. 2026 se do pole
  // nepředvyplňuje adresa (je vedle, ve vlastním sloupci), takže prázdno
  // znamená prostě „vlastní jméno jsem si nedal". Hlásit na to chybu by
  // znamenalo vytknout člověku, že neudělal nic — a to při každém zavření
  // dialogu.
  const cil = nove || adresa;
  if (cil === place.name) return;

  const pred = state.places;
  state.places = renamePlace(state.places, place.key, cil);

  // Sklad se nezměnil → ani adresa nebyla k dispozici. Musí se to říct,
  // jinak se pole jen samo od sebe vrátí a vypadá to jako chyba appky.
  if (state.places === pred) {
    input.value = place.name === adresa ? '' : place.name;
    notice(t('places.nameEmpty', state.lang));
    return;
  }
  persistPlaces();
  // ⚠️ `cil`, ne obsah pole: vyprázdněné pole vrací místu adresu a hláška
  // do 13. 10. 2026 oznamovala „Přejmenováno na „“".
  notice(tf('places.renamed', { name: cil }, state.lang));
  renderManage();
  renderSaved();
  // Nadpisy upozornění nesou jméno místa — obal musí dostat nové.
  poZmeneHlidanych();
}

/**
 * Přejmenování trasy — tatáž pravidla jako u místa (`commitRename`).
 *
 * ⚠️ Prázdné pole vrací trase složené jméno „Praha → Brno", stejně jako
 * místu adresu. Do 13. 10. 2026 se vyprázdněné pole vracelo s hláškou
 * „Jméno nemůže být prázdné" — u místa přitom totéž znamenalo „bez
 * vlastního jména". Jedno gesto, dva významy.
 */
function commitRenameRoute(route, input) {
  const cil = input.value.trim() || routeAutoName(route);
  if (cil === route.name) return;
  state.places = renameRoute(state.places, route.key, cil);
  persistPlaces();
  notice(tf('places.renamed', { name: cil }, state.lang));
  renderManageRoutes();
  renderRoutes();
  // Nadpis upozornění hlídané cesty nese jméno trasy — obal musí dostat nové.
  zapisCesty();
}

/* ============================================================
   PŘEKLADY DO STRÁNKY
   ============================================================ */

/**
 * Karusel u terče „Tady": tři slova, každé má v CSS vlastní dráhu zprava
 * doleva (`tady-slovo-1…3`). ⚠️ Keyframes počítají s TŘEMI slovy.
 */
function vyplnKarusel() {
  const slova = t('places.hereCarousel', state.lang).split('|');
  $('here-pas').replaceChildren(...slova.map((s) => el('span', '', s)));
}

function applyI18n() {
  document.documentElement.lang = state.lang;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n, state.lang);
  }
  // Několik atributů najednou se odděluje svislítkem: `title:x|aria-label:x`.
  // Popisek pro čtečku a bublina bývají tentýž text a psát to dvakrát do
  // dvou značek by znamenalo, že se jednou opraví jen jeden z nich.
  for (const el of document.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split('|')) {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr, t(key, state.lang));
    }
  }
  $('splash-text').textContent = t('search.placeholder', state.lang);
  vyplnKarusel();
  document.title = `${t('app.name', state.lang)} — ${t('app.tagline', state.lang)}`;
  // Sbalený řádek a bublina nad značkou se skládají v kódu, ne ze značek —
  // po přepnutí jazyka by jinak zůstaly v tom předchozím.
  $('btn-menu')?.setAttribute('title', t(nabidkaOtevrena() ? 'nav.menuHide' : 'nav.menu', state.lang));
  vypisKontext();
}

/* ============================================================
   HLEDÁNÍ MÍSTA
   ============================================================ */

let searchTimer = 0;

/**
 * Odkud se uživatel dívá. Posílá se k hledání, aby se tatáž ulice z desítky
 * měst seřadila od nejbližší.
 *
 * ⚠️ Když se ještě nikam nedíval, nic se neposílá — vymýšlet si střed
 * republiky by znamenalo tvrdit něco, co nevíme.
 */
/**
 * „Odkud se dívám" — bod, podle kterého se řadí nabídka hledání.
 *
 * 🚨 PROČ NA TOM ZÁLEŽÍ VÍC, NEŽ SE ZDÁ. Změřeno 25. 8. 2026 na dotazu
 * „Polní" (jedno z nejčastějších jmen ulic u nás):
 *
 *   bez polohy          → JM, Dolní Dunajovice, CK, EK, Hradec Králové…
 *                         **Horšovský Týn v prvních osmi vůbec není**
 *   z Horšovského Týna  → **Horšovský Týn**, Holýšov, Stod, Stříbro…
 *
 * Bez polohy tedy appka na běžné jméno ulice nenabídne to, co má člověk
 * pod nosem — a vypadá to, že tu ulici nezná. Michal na to narazil přesně
 * takhle.
 *
 * Pořadí zdrojů polohy:
 *  1. **vybrané místo** — nejsilnější signál, uživatel ho sám zvolil,
 *  2. **poloha ze zařízení**, ale JEN když už je povolená (viz `tichaPoloha`),
 *  3. nic — a to se musí říct nahlas, viz `showResults`.
 */
function odkudSeDivam() {
  for (const p of [state.place, state.fix]) {
    if (isUsablePoint(p)) return { lat: p.lat, lon: p.lon };
  }
  return {};
}

/** Ví appka, odkud se uživatel dívá? */
function znamePolohu() {
  return Number.isFinite(odkudSeDivam().lat);
}

/**
 * Poloha ze zařízení — POTICHU a jen když je povolená.
 *
 * ⚠️ Vyskočit s žádostí o polohu kvůli řazení nabídky by bylo drzé: uživatel
 * chtěl hledat, ne řešit oprávnění. Když už ale povolení jednou dal (tlačítko
 * ⌖), nemá důvod se ptát znovu — a hledání může být od té chvíle chytřejší.
 *
 * ⚠️ Neukládá se to jako vybrané místo. „Kde jsem" a „co si prohlížím" jsou
 * dvě různé věci; přepsat kvůli řazení obrazovku by bylo horší než neseřadit.
 */
async function tichaPoloha() {
  if (!navigator.geolocation || !navigator.permissions?.query) return;
  try {
    const stav = await navigator.permissions.query({ name: 'geolocation' });
    if (stav.state !== 'granted') return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const bod = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        // 🚨 Prohlížeč bez lokalizační služby vrací 0, 0 — a to není poloha,
        // to je „nevím". Viz `isUsablePoint()`.
        if (isUsablePoint(bod)) zapamatujPolohu(bod);
      },
      () => { /* nevyšlo to — hledání jen nebude řadit podle okolí */ },
      { maximumAge: 10 * 60 * 1000, timeout: 5000 },
    );
  } catch { /* prohlížeč Permissions API nemá; bez polohy se to jen neseřadí */ }
}

function onSearchInput(text) {
  clearTimeout(searchTimer);
  const q = text.trim();
  if (q.length < 2) { hideResults(); return; }
  // Psaní je rychlejší než síť. Bez prodlevy by se na každé písmeno poslal
  // dotaz a limit geokódování by se vyčerpal na jednom slově.
  searchTimer = setTimeout(() => search(q), 280);
}

async function search(q) {
  try {
    const { data, zeZalohy } = await requests.run('search', (signal) =>
      apiGet('geocode', { name: q, count: 8, language: state.lang, ...odkudSeDivam() }, { signal }));
    showResults(data?.results || [], zeZalohy);
  } catch (e) {
    if (!requests.isAbort(e)) showResults([]);
  }
}

function showResults(list, zeZalohy = false) {
  const ul = $('search-results');
  ul.innerHTML = '';

  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = t('search.noResults', state.lang);
    ul.append(li);
  } else {
    for (const r of list) {
      const li = document.createElement('li');
      li.tabIndex = 0;
      li.textContent = r.name;
      const where = placeMeta(r);
      if (where) {
        const span = document.createElement('span');
        span.className = 'muted';
        span.textContent = ` · ${where}`;
        li.append(span);
      }
      const choose = () => selectPlace({
        name: placeTitle(r), country: r.country, lat: r.latitude, lon: r.longitude,
      }, placeLabel(r));
      li.addEventListener('click', choose);
      li.addEventListener('keydown', (e) => { if (e.key === 'Enter') choose(); });
      ul.append(li);
    }

    // 🚨 Nabídka bez polohy vypadá úplně stejně jako nabídka s polohou — jen
    // v ní chybí to, co má člověk pod nosem. Bez tohohle řádku si to nemá jak
    // spojit s tím, že appka neví, kde je.
    if (!znamePolohu()) {
      const li = document.createElement('li');
      li.className = 'empty hint-row';
      li.textContent = t('search.noFocus', state.lang);
      ul.append(li);
    }
  }

  // 🚨 Náhradní zdroj se musí přiznat — i když něco našel. Záloha neumí
  // adresy s číslem popisným, takže „nic nenašel" u „Luční 208" NENÍ chyba
  // uživatele ani appky, ale důsledek přepnutí. Bez téhle věty to vypadá,
  // že hledání blbne — a přesně tak to Michal 31. 8. 2026 nahlásil.
  if (zeZalohy) {
    const li = document.createElement('li');
    li.className = 'empty hint-row';
    li.textContent = t('search.zeZalohy', state.lang);
    ul.append(li);
  }
  ul.hidden = false;
}

const hideResults = () => { $('search-results').hidden = true; };

/**
 * @param {object} place
 * @param {string} [textDoPole]  co má zůstat ve vyhledávacím poli.
 *   U výběru z nabídky je to **úplná adresa i s obcí** — prázdné pole
 *   nebo samotné „náměstí Republiky" nutí uživatele hádat, co si vybral.
 *   U uloženého místa a u polohy z GPS se pole čistí: tam se nic nehledalo.
 */
function selectPlace(place, textDoPole = '') {
  state.place = place;
  save();
  hideResults();
  $('search-input').value = textDoPole;
  $('search-input').blur();
  renderSaved();
  // Místo je vybrané → nabídka ustoupí počasí. Přesně o tohle jde: displej
  // má patřit tomu, co si člověk vyžádal.
  nabidka(false);
  loadStation();
  // Statistika se dívá na totéž místo jako zbytek appky (`R35`).
  if (state.screen === 'stats') ukazStatistiky();
}

/* ============================================================
   STATISTIKY (R35)
   ============================================================ */

/**
 * Ukáže statistiky pro právě vybrané místo nebo trasu.
 *
 * ⚠️ Modul se stahuje až teď. Appka, která statistiky nikdy neotevře,
 * je nemá proč platit při startu.
 *
 * @param {string} [odkud]  obrazovka, ze které se přišlo (`'route'` → režim trasy)
 */
async function ukazStatistiky(odkud) {
  try {
    const prvne = !statsModule;
    statsModule ??= await import('./stats-screen.js');
    statsModule.initStats({
      getState: () => ({
        lang: state.lang, units: state.units, place: state.place,
        route: state.route, visits: state.visits,
      }),
      // Stejná cesta jako výsledek hledání — o místo se postará i zbytek appky.
      selectPlace: (misto) => selectPlace(misto),
      onChange: vypisKontext,
    });
    if (prvne || odkud === 'route' || odkud === 'station') {
      await statsModule.setStatsMode(odkud === 'route' ? 'route' : 'place');
    } else {
      await statsModule.refreshStats();
    }
  } catch (e) {
    console.warn('[MeteoTrace] statistiky se nenačetly:', e.message);
    notice(t('stats.failed', state.lang));
  }
}

/* ============================================================
   POLOHA
   ============================================================ */

/**
 * „Tady": ukázat počasí tam, kde právě jsem (`R31`).
 *
 * 🚨 Přepne i obrazovku. Klepnutí na „Tady" nad trasou znamená „chci vidět
 * počasí", ne „doplň mi to do cesty" — stejně jako klepnutí na uložené místo
 * nad hotovou trasou (30. 8. 2026).
 */
function ukazTady() {
  prepniObrazovku('station');
  locate();
}

function locate() {
  // ⚠️ Mlčení tu nestačí: prohlížeč bez lokalizační služby by prostě nic
  // neudělal a od rozbitého tlačítka by se to nedalo odlišit.
  if (!navigator.geolocation) { notice(t('search.locationFailed', state.lang)); return; }
  notice(t('search.searching', state.lang));
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      // Poloha se pamatuje i pro řazení nabídky hledání. I když si uživatel
      // potom prohlédne něco jiného, pořád platí, KDE JE — a hledání ulice
      // pak nabídne to, co má pod nosem.
      const bod = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      // 🚨 „0, 0" není poloha, ale „nevím" — a mlčky ukázat počasí
      // v Guinejském zálivu je horší než přiznat, že to nevyšlo.
      // ⚠️ Poloha se nehlásí jako „data se nepodařilo načíst" — poloha nejsou
      // data a ta věta posílá hledat chybu v připojení místo v povolení.
      if (!isUsablePoint(bod)) { notice(t('search.locationFailed', state.lang)); return; }
      zapamatujPolohu(bod);
      selectPlace({
        name: t('search.myLocation', state.lang),
        lat: pos.coords.latitude, lon: pos.coords.longitude,
      });
    },
    // ⚠️ Zakázaná poloha není „nepodařilo se" — je to stav, který jde
    // napravit jedním klepnutím v nastavení, a věta to musí říct.
    async (err) => {
      // 🚨 Podle SKUTEČNÉHO STAVU, ne jen podle kódu chyby. WebView po
      // odebraném povolení hlásí „poloha nedostupná" nebo jen vyprší čas —
      // zákaz v tom není poznat, přitom právě ten jde napravit.
      const stav = await stavPolohy();
      const klic = stav === 'off' ? 'location.offNotice'
        : (isDeniedError(err) || stav === 'denied' || stav === 'prompt') ? 'location.deniedNotice'
          : 'search.locationFailed';
      notice(t(klic, state.lang));
      vypisStavPolohy();
    },
    { timeout: 10000, maximumAge: 300000 },
  );
}

/* ============================================================
   POVOLENÍ POLOHY V NASTAVENÍ
   ============================================================ */

/** Most obalu, když umí říct stav polohy a vyřídit povolení. */
function obalPoloha() {
  const m = window.MeteoTraceObal;
  return m && typeof m.umiPolohu === 'function' && m.umiPolohu() ? m : null;
}

/**
 * Jak je na tom povolení polohy — viz `lib/location-access.js`.
 *
 * V obalu to ví Android, v prohlížeči Permissions API. Prohlížeč, který
 * stav neprozradí, vrátí „nevíme" — a to se chová jako „zeptej se".
 */
async function stavPolohy() {
  const most = obalPoloha();
  if (most) return normalizeAccess(most.stavPolohy());
  if (!navigator.geolocation) return 'unsupported';
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    return normalizeAccess(p?.state);
  } catch {
    return 'unknown';
  }
}

/** Přepíše řádek Poloha v nastavení podle skutečného stavu. */
async function vypisStavPolohy() {
  const stavEl = $('location-status');
  if (!stavEl) return;
  const v = locationView(await stavPolohy(), !!obalPoloha());

  stavEl.textContent = t(v.status, state.lang);
  const tlacitko = $('btn-location');
  tlacitko.hidden = !v.button;
  tlacitko.textContent = v.button ? t(v.button, state.lang) : '';
  tlacitko.dataset.akce = v.action || '';

  // U povolené polohy se říká, KDE ji appka naposledy viděla — widget
  // a ranní zpráva jedou pro tohle místo, ne pro to, kde je telefon teď.
  let napoveda = '';
  if (v.hint === 'location.grantedHint') {
    napoveda = state.fixNazev ? tf(v.hint, { place: state.fixNazev }, state.lang) : '';
  } else if (v.hint) {
    napoveda = t(v.hint, state.lang);
  }
  const p = $('location-note');
  p.textContent = napoveda;
  p.hidden = !napoveda;
}

/** Člověk právě klepl na tlačítko a čeká se na výsledek (dialog, návrat z nastavení). */
let cekaSeNaPolohu = false;

/**
 * Zjistí polohu BEZ přepnutí místa — jen aby ji appka znala (řazení
 * hledání, widget, ranní zpráva, deník „Kde jsem byl").
 *
 * ⚠️ Na rozdíl od „Tady" nemění, na co se člověk dívá: v nastavení
 * povoloval polohu, ne vybíral místo.
 */
function zjistiPolohuTise() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      zapamatujPolohu({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      vypisStavPolohy();
    },
    () => vypisStavPolohy(),
    { timeout: 10000, maximumAge: 300000 },
  );
}

/** Klepnutí na tlačítko v řádku Poloha. */
function povolPolohuZNastaveni() {
  cekaSeNaPolohu = true;
  const most = obalPoloha();
  // V obalu rozhodne Android podle stavu (dialog / nastavení appky /
  // nastavení polohy) a výsledek přijde událostí `meteotrace:poloha`.
  if (most) { most.povolPolohu(); return; }
  // V prohlížeči se zeptá samotná žádost o polohu.
  zjistiPolohuTise();
}

/**
 * Obal hlásí, že se povolení mohlo změnit (výsledek dialogu, návrat
 * z nastavení telefonu). Stav se PŘEČTE znovu — událost sama nic netvrdí.
 */
async function poZmenePovoleniPolohy() {
  await vypisStavPolohy();
  // ⚠️ A ještě jednou za chvilku. Android propíše vypínač polohy se
  // zpožděním (změřeno na emulátoru 30. 9. 2026: návrat z nastavení do
  // vteřiny po přepnutí ještě četl starý stav) — řádek by pak tvrdil
  // „vypnutá" i po zapnutí, dokud by člověk nastavení neotevřel znovu.
  setTimeout(vypisStavPolohy, 1500);
  if ((await stavPolohy()) !== 'granted') return;
  // Povolení přibylo: zjistit polohu hned, ať má widget a ranní zpráva
  // pro co jet. Jindy se potichu nezjišťuje — návrat do appky není žádost.
  if (cekaSeNaPolohu || !isUsablePoint(state.fix)) zjistiPolohuTise();
  cekaSeNaPolohu = false;
}

/* ============================================================
   NAČTENÍ A VYKRESLENÍ
   ============================================================ */

/**
 * Jméno bodu — nejdřív z našeho, teprve pak z cizího.
 *
 * 🚨 Dvoustupňově, a to schválně:
 *
 * 1. **Vlastní hranice ORP** (`R15`) — zadarmo, bez klíče, bez kvóty. Pokrývají
 *    ale jen Česko.
 * 2. **Opačné hledání u Pelias** — jen když první stupeň neví, tedy prakticky
 *    jen v cizině. Stojí kvótu sdílenou s hledáním adres, takže se nesmí ptát
 *    zbytečně.
 *
 * ⚠️ Z cizí odpovědi se bere `locality`, ne `name`. Změřeno 27. 8. 2026:
 * `name` je adresa nebo podnik — u Drážďan „Wilsdruffer Straße 17", u Vratislavi
 * dokonce jméno hospody. `locality` vrací „Drážďany", „Vratislav", „Linec",
 * a rovnou česky. Když ani ta není, zbývá kraj.
 */
async function jmenoBodu(bod, klic) {
  try {
    const jm = await requests.run(klic, (signal) => apiGet('place', {
      lat: bod.lat, lon: bod.lon,
    }, { signal }));
    if (jm.data?.nazev) return jm.data.nazev;
  } catch { /* zkusí se cizina */ }

  try {
    const rev = await requests.run(`${klic}-cizina`, (signal) => apiGet('geocodeReverse', {
      lat: bod.lat, lon: bod.lon, language: state.lang,
    }, { signal }));
    // ⚠️ Bere se první výsledek, který ZNÁ OBEC — ne prostě první. Ten bývá
    // podnik nebo ulice bez vazby na sídlo. Když obec nezná žádný, zbývá kraj.
    const results = rev.data?.results || [];
    const sObci = results.find((r) => r.locality);
    return sObci?.locality || results[0]?.admin1 || '';
  } catch {
    return '';                        // bez jména věta pořád nese směr a dálku
  }
}

/**
 * Zeptá se sond a najde nejbližší, která vyhovuje.
 *
 * @param {Array} sondy
 * @param {'dest'|'slunce'} hledame
 * @param {string} klic  jméno v skupině dotazů (ruší se při novém zadání)
 */
async function zeptejSond(sondy, hledame, klic) {
  if (!sondy.length) return null;

  const odpoved = await requests.run(klic, (signal) => apiGet('forecast', {
    latitude: sondy.map((s) => s.lat).join(','),
    longitude: sondy.map((s) => s.lon).join(','),
    // ⚠️ Patra oblačnosti nejsou navíc: bez nich se slunce za vysokým
    // závojem počítá jako zataženo a appka posílá za sluncem někam,
    // kde ho člověk má nad hlavou.
    current: 'weather_code,precipitation,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,direct_radiation,shortwave_radiation,is_day',
    timezone: 'auto',
  }, { signal }));

  // 🚨 U seznamu souřadnic vrací Open-Meteo POLE odpovědí, u jedné souřadnice
  // objekt. Sjednotit, jinak by se sondy přiřadily naprázdno.
  const pole = Array.isArray(odpoved.data) ? odpoved.data : [odpoved.data];
  const stavy = pole.map((x) => x?.current || null);

  return nearestProbe(sondy, stavy, hledame === 'dest' ? jeSrazka : jeJasno);
}

/** Kolikáté zadání dovětku o okolí je u kterého prvku poslední. */
const kolaOkoli = new WeakMap();

/**
 * Společné jádro dovětku o okolí — pro místo i pro trasu.
 *
 * 🚨 Michal 27. 8. 2026: *„chybí ti tam to, co jsem chtěl hlavně — explicitně
 * místo, kde nejblíže prší."* Měl pravdu: appka uměla říct jen „do 120 km
 * nikde neprší", což je odpověď na jinou otázku. Když se v blízkém okolí nic
 * nenajde, jde se proto **na druhé, široké kolo** (200 / 320 / 500 km) — aby
 * se dalo odpovědět „nejbližší déšť, o kterém víme, je u Drážďan".
 *
 * ⚠️ Široké kolo se ptá JEN KDYŽ blízké nic nenašlo. Většinu dní tedy
 * nestojí nic.
 *
 * ⚠️ A mluví o sobě jinak. Osm směrů na pěti stech kilometrech jsou mezery
 * stovky kilometrů široké — „nejblíž prší" by tvrdilo přesnost, která tam
 * není. Odtud „nejbližší déšť, o kterém víme".
 *
 * @param {object} a
 * @param {HTMLElement} a.prvek         kam se to napíše
 * @param {'dest'|'slunce'} a.hledame
 * @param {Array} a.blizke              sondy prvního kola
 * @param {() => Array} a.siroke        sondy druhého kola (líně — ať se počítají jen když je třeba)
 * @param {boolean} [a.odTrasy]         měří se od trasy
 * @param {string} a.klic               jméno v skupině dotazů
 * @param {(nalez: object) => number} [a.vzdalenost]  jak daleko nález je (m)
 */
async function vypisOkoli(a) {
  const { prvek, hledame, blizke, klic, dlazdice } = a;
  // 🚨 Vyhrává POSLEDNÍ zadání, ne to, které doběhne poslední. Radar umí
  // „teď" opravit chvíli po prvním výpisu (`opravTedPodleRadaru`) — a starší
  // výpis, který už byl za sondami, by jinak větu nového přepsal.
  const kolo = (kolaOkoli.get(prvek) || 0) + 1;
  kolaOkoli.set(prvek, kolo);
  prvek.hidden = true;
  prvek.textContent = '';
  srovnejDlazdiciHlasek(dlazdice);

  if (state.lang !== 'cs') return;          // hlášky umí jen česky
  if (!blizke.length) return;

  try {
    let sondy = blizke;
    let nalez = await zeptejSond(sondy, hledame, klic);
    let siroko = false;

    if (!nalez) {
      const dalsi = a.siroke();
      if (dalsi.length) {
        siroko = true;
        sondy = dalsi;
        nalez = await zeptejSond(sondy, hledame, `${klic}-siroke`);
      }
    }

    const misto = nalez ? await jmenoBodu(nalez, `${klic}-jmeno`) : '';
    const metru = nalez ? (a.vzdalenost ? a.vzdalenost(nalez) : nalez.distanceM) : null;

    const veta = okoliQuip({
      hledame,
      km: Number.isFinite(metru) ? metru / 1000 : null,
      dirKey: nalez?.dirKey,
      misto,
      // 🚨 Kam se DOOPRAVDY dohlédlo, ne kam se dohlédnout mělo.
      dosahKm: reachKm(sondy),
      odTrasy: !!a.odTrasy,
      siroko,
      // Kdy to sem dorazí — jen u hledání deště a jen když to víme.
      dorazi: a.dorazi || '',
      // Kdy to tady přestane, a jestli tu vůbec prší.
      prestane: a.prestane || '',
      prsiTed: !!a.prsiTed,
      // 🚨 Jde to k nám, nebo od nás? Vzdálenost sama tuhle otázku
      // nezodpoví — „40 km na západ" je úplně jiná zpráva, když to sem
      // míří, než když to odchází. Rozhoduje `lib/drift.js`; PŘEDNOST MÁ
      // PŘEDPOVĚĎ, vítr se uplatní jen tam, kde model mlčí.
      pohyb: (() => {
        // U jednoho místa je vítr jeden; u trasy se bere z bodu nejbližšího
        // nálezu (viz `vitrUBodu`), protože jeden „vítr na trase" neexistuje.
        const v = a.vitrUBodu ? a.vitrUBodu(nalez) : { odkud: a.vitrOdkud, kmh: a.vitrKmh };
        return coRict({
          drift: kamMiri(nalez?.dirKey, v.odkud, v.kmh),
          predpovedPotvrzuje: !!a.dorazi,
        });
      })(),
    }, state.lang);

    if (!veta || kolaOkoli.get(prvek) !== kolo) return;
    prvek.textContent = veta;
    prvek.hidden = false;
    srovnejDlazdiciHlasek(dlazdice);
  } catch (e) {
    if (requests.isAbort(e)) return;
    // Dovětek, který se nepovedl, mlčí. Chybová hláška o tom, kde neprší,
    // by byla víc na obtíž než sama informace.
  }
}

/**
 * Kde nejblíž prší od jednoho MÍSTA — a když prší tady, kam za sluncem.
 *
 * ⚠️ NIKDY NESHODÍ STANICI. Je to dovětek: když se nepovede, prostě není.
 */
async function ukazOkoli(place, c, view) {
  const stred = [place.lat, place.lon];

  // 🚨 ROZHODUJE TO, CO ČLOVĚK VIDÍ Z OKNA, ne součet oblačnosti.
  //
  // Michal 27. 8. 2026: *„pokud já vidím slunce, ty mi nemůžeš radit, kam
  // za sluncem, ale naopak kde prší."* Měl pravdu dvakrát: byla to tatáž
  // chyba jako u popisu počasí, jen o patro výš. Celková oblačnost 100 %
  // z vysokého cirru shodila podmínku „zataženo" — a appka radila, kam za
  // sluncem, zatímco svítilo nad hlavou.
  const prsiTady = jeSrazka({ weather_code: c.code, precipitation: c.precipMm });
  // ⚠️ Rozhoduje `jeSlunecno()`: podíl přímého záření, a teprve když ho
  // neznáme, patra oblačnosti. Změřeno u Michala doma — v 18:45 svítilo
  // slunce přes závoj (36 % přímého), v 19:15 už ne (5 %).
  // Má se ještě smysl ptát „kde je slunce"? Pod padesáti watty celkového
  // záření je soumrak a odpověď by byla k ničemu.
  const stojiZaTo = !!c.isDay && Number(c.totalW) >= 50;

  const vidimSlunce = !prsiTady && jeSlunecno({
    code: c.code, low: c.cloudLow, mid: c.cloudMid, high: c.cloudHigh,
    direct: c.directW, total: c.totalW, isDay: c.isDay,
  });

  await vypisOkoli({
    prvek: $('now-around'),
    dlazdice: 'now-quips',
    // Vidím slunce → zajímá mě, kde prší. Nevidím → kde ho najdu.
    //
    // 🚨 ALE JEN DOKUD MÁ OTÁZKA SMYSL. Dvacet minut před západem Slunce
    // je rada „za sluncem se musí tři sta kilometrů na severozápad"
    // formálně pravdivá a prakticky k smíchu — než by tam člověk dojel,
    // je noc i tam. Za soumraku a v noci se proto ptáme na déšť, který
    // dává smysl v každou hodinu.
    hledame: (stojiZaTo && !vidimSlunce) ? 'slunce' : 'dest',
    // Vzdálenost sama neřekne, jestli se to blíží. Tohle ano.
    dorazi: view?.rainSoon?.time || '',
    // A protějšek: prší tady, a kdy to má povolit.
    prsiTed: !!view?.clearSoon?.prsiTed,
    prestane: view?.clearSoon?.time || '',
    // Vítr, ze kterého se pozná, kam se to hýbe. ⚠️ „Odkud fouká", jako
    // všude v appce — obrácené znaménko by tvrdilo přesný opak.
    vitrOdkud: view?.current?.windDeg ?? null,
    vitrKmh: view?.current?.windKmh ?? null,
    blizke: probePoints(stred),
    siroke: () => probePoints(stred, SIROKE_PRSTENCE_KM),
    klic: 'okoli',
    vzdalenost: (n) => probeDistanceM(stred, n) ?? n.distanceM,
  });
}

/**
 * Kde nejblíž prší od TRASY — a když prší na ní, kam za sluncem.
 *
 * 🚨 Michal 27. 8. 2026: *„tys to dal jen do místa, já to hledal tam, kde je
 * to nejdůležitější, U TRASY!"* U jednoho místa je to zajímavost; u cesty je
 * to otázka, jestli má smysl jet jinudy.
 *
 * ⚠️ Ptá se na TEĎ, ne na čas příjezdu. Body trasy mají počasí v čase, kdy tam
 * dorazíš — tohle je jiná otázka („kde zrovna prší") a věta ji drží v přítomném
 * čase. Předpověď pro osmačtyřicet sond na osmačtyřicet různých hodin by byla
 * o řád víc dat za odpověď, kterou nikdo nechtěl.
 *
 * ⚠️ NIKDY NESHODÍ TRASU.
 */
async function ukazOkoliTrasy(view, cara) {
  const body = (view?.points || [])
    .map((p) => p.point)
    .filter((b) => Array.isArray(b) && Number.isFinite(b[0]));
  const podklad = body.length ? body : (cara || []);

  await vypisOkoli({
    prvek: $('route-around'),
    dlazdice: 'route-quips',
    // Prší po trase → hledá se slunce. Neprší → hledá se déšť.
    hledame: view.summary.rainCount > 0 ? 'slunce' : 'dest',
    blizke: routeProbes(podklad),
    // ⚠️ U širokého kola stačí dvě kotvy a větší odstup: na pěti stech
    // kilometrech je jedno, od kterého konce trasy se měří.
    siroke: () => routeProbes(podklad, {
      prstence: SIROKE_PRSTENCE_KM, kotev: 2, odstupKm: 120,
    }),
    odTrasy: true,
    klic: 'okoli-trasa',
    // 🚨 Vítr se bere z BODU TRASY NEJBLIŽŠÍHO NÁLEZU, ne z průměru cesty.
    // Praha–Brno má na obou koncích jiné počasí; jeden „vítr na trase"
    // neexistuje a tvrdit podle něj, kam déšť míří, by byl výmysl.
    vitrUBodu: (nalez) => vitrNejblize(view, nalez),
  });
}

/**
 * Vítr v tom bodě trasy, který je nálezu nejblíž.
 *
 * ⚠️ Vrací prázdno, když body nemají směr větru — a to je správně: raději
 * o pohybu mlčet než ho odvodit z čísla, které tam není.
 */
function vitrNejblize(view, nalez) {
  if (!nalez) return {};
  let nej = null;
  let nejmensi = Infinity;
  for (const p of view?.points || []) {
    const b = p.point;
    if (!Array.isArray(b) || !Number.isFinite(b[0])) continue;
    const d = distanceM(b, [nalez.lat, nalez.lon]);
    if (d < nejmensi) { nejmensi = d; nej = p; }
  }
  return { odkud: nej?.windDeg ?? null, kmh: nej?.windKmh ?? null };
}

/** Pro jaké místo jsou na obrazovce data (výstrahy a pyly patří k němu). */
let vykreslenoPro = null;

/**
 * Načte a vykreslí meteostanici.
 *
 * 🚨 KRESLÍ SE V POŘADÍ, V JAKÉM TO ČLOVĚK VIDÍ, ne až dorazí všechno.
 * Michal 27. 9. 2026: *„čeká to, až se načte první něco pod úrovní main
 * view, co není vidět… pořadí by mělo být podle toho, co uživatel vidí:
 * horní dlaždice, pak mapa, pak výstrahy, pak předpověď 48 h a pak pyly."*
 * Do té doby čekaly všechny tři dotazy v jednom `Promise.all`, takže horní
 * dlaždice se ukázala až s tím NEJPOMALEJŠÍM z nich.
 *
 * Teď vyrazí všechny naráz (s předností na síti podle pořadí), ale každý
 * se kreslí, jakmile dorazí: předpověď → horní dlaždice, hned za ní se
 * začne zakládat mapa, 48 h (táž odpověď) → výstrahy → pyly.
 *
 * 🚨 Zrušený dotaz NESMÍ nic dokreslit. Pyly a výstrahy mají `catch`, aby
 * neshodily počasí — a do 27. 9. 2026 ten `catch` polykal i zrušení, takže
 * dotaz pro PŘEDCHOZÍ místo po přepnutí klidně doběhl a nakreslil se.
 */
/**
 * Načte meteostanici — totéž místo jen jednou naráz (`requests.once`,
 * viz `loadRoute`). Opakované potažení nebo návrat do appky během načítání
 * se připojí k rozběhnutému dotazu, místo aby poslaly další tři.
 *
 * ⚠️ Jazyk je součástí zadání: výstrahy chodí ze serveru už přeložené.
 */
function loadStation() {
  const place = state.place;
  if (!place) return Promise.resolve();
  return requests.once('misto', `${place.lat},${place.lon},${state.lang}`, nactiMisto);
}

async function nactiMisto() {
  const place = state.place;
  if (!place) return;

  notice(null);
  $('place-name').textContent = place.name;

  // Jiné místo než to, co je na obrazovce: výstrahy a pyly toho starého se
  // schovají hned. Ukazovat je pod jménem nového místa by byla nepravda —
  // a u výstrah ta nejdražší. (Obnovení téhož místa je nechá stát, ať nic
  // neblikne.)
  const jineMisto = !vykreslenoPro
    || vykreslenoPro.lat !== place.lat || vykreslenoPro.lon !== place.lon;
  if (jineMisto) {
    $('warnings-card').hidden = true;
    $('pollen-card').hidden = true;
  }

  try {
    await requests.run('station', async (signal) => {
      const common = { latitude: place.lat, longitude: place.lon };
      // Pyl ani výstrahy nesmí shodit počasí — proto `null` místo chyby.
      // U výstrah se ale neúspěch NEZAMLČÍ: `null` se propíše do stavu
      // „nepodařilo se načíst", což je něco jiného než „nic nehrozí".
      // ⚠️ Zrušení se ale propustit MUSÍ, viz výš.
      const doplnek = (p) => p.catch((e) => {
        if (requests.isAbort(e)) throw e;
        return null;
      });
      const predpoved = apiGet('forecast', forecastQuery(place), { signal, priority: 'high' });
      const vystrahy = doplnek(apiGet('warnings',
        { lat: place.lat, lon: place.lon, lang: state.lang, geo: 1 }, { signal }));
      const pyly = doplnek(apiGet('air', { ...common, ...AIR_PARAMS }, { signal, priority: 'low' }));
      // „Teď" podle radaru ČHMÚ (`radar-now.js`). Týž podklad, ze kterého
      // obal hlídá bouřky a začátek deště — leží v cache společný všem.
      const radar = doplnek(apiGet('storm',
        { lat: place.lat, lon: place.lon, lang: state.lang }, { signal, priority: 'low' }));
      // Když spadne předpověď, zbylé se dál nečtou — ať jejich zrušení
      // neskončí v konzoli jako neošetřená chyba.
      vystrahy.catch(() => {});
      pyly.catch(() => {});
      radar.catch(() => {});

      const fc = await predpoved;
      if (signal.aborted) return;
      if (!render(fc.data)) return;
      vykreslenoPro = { lat: place.lat, lon: place.lon };
      // ⚠️ Radar NEZDRŽUJE nic dalšího: horní dlaždice už stojí podle modelu
      // a radar ji jen opraví, až dorazí. Výpadek radaru = platí model,
      // jako dřív — nic se nehlásí, protože se nic nezměnilo.
      radar.then((r) => {
        if (signal.aborted || !r?.data) return;
        opravTedPodleRadaru(fc.data, r.data);
      }).catch(() => {});
      if (fc.stale) {
        notice(tf('error.stale', { age: humanAge(fc.ageS) }, state.lang));
      }

      const warn = await vystrahy;
      if (signal.aborted) return;
      renderWarnings(warn ? warn.data : null);

      const air = await pyly;
      if (signal.aborted) return;
      renderPollen(buildStationView({
        forecast: fc.data, air: air?.data, lang: state.lang, units: state.units, nowMs: Date.now(),
      }));
    });
  } catch (e) {
    if (requests.isAbort(e)) return;          // zrušený dotaz není chyba
    notice(textChyby(e, 'error.failed'));
  }
}

/**
 * Výstrahy.
 *
 * ⚠️ Karta se NESCHOVÁVÁ jen proto, že je seznam prázdný. „Žádné výstrahy
 * neplatí" a „výstrahy se nepodařilo načíst" vypadají bez věty úplně stejně —
 * a jedno z toho je klid, druhé je nevědomost.
 */
/** Poslední odpověď výstrah, ať jde karta překreslit po změně prahu v ⚙. */
let posledniVystrahy;

function renderWarnings(odpoved) {
  posledniVystrahy = odpoved;
  // 🚨 Nízká výstraha jen tomu, kdo si o ni řekl (R54, `vystrahyProKartu`).
  // Všechno níž — karta, obrys v mapě, „skončily", upozornění — pracuje
  // se zúženou odpovědí, ať si navzájem neodporují.
  const payload = vystrahyProKartu(odpoved, state.notify);
  const view = buildWarningsView({ payload, lang: state.lang, nowMs: Date.now() });

  // 🚨 Karta zmizí, JEN KDYŽ VÍME, ŽE NIC NEHROZÍ. Michal 29. 8. 2026:
  // *„když nejsou výstrahy… dlaždici zcela schovat!"* — a má pravdu, devět
  // dní z deseti je to prázdná dlaždice za devadesát pixelů.
  //
  // ⚠️ Nesmí zmizet, když se výstrahy NEPODAŘILO NAČÍST (`nedostupne`) ani
  // když tuhle oblast nesledujeme (`mimo`). Po schování vypadají oba stavy
  // úplně stejně jako klid — appka by mlčky tvrdila „nic nehrozí" o něčem,
  // o čem nic neví. A právě u výstrah je to ten nejdražší možný omyl.
  // 🚨 A JEDNOU se ukáže i konec výstrah. Michal 30. 8. 2026: *„když poprvé
  // zjistíš, že už žádné výstrahy nejsou, tak to jednou oznámíš v té
  // speciální dlaždici a to stačí."* Konec nebezpečí je zpráva, na kterou
  // člověk čeká — dosud appka jen mlčky přestala svítit.
  //
  // ⚠️ Rozhoduje STAV, ne prázdný seznam: „nepodařilo se načíst" i „oblast
  // nesledujeme" mají taky prázdno, a oznámit na ně „už je po všem" by byla
  // nepravda v tom nejhorším okamžiku. Viz `vystrahySkoncily()`.
  const konec = vystrahySkoncily({ stav: view.stav, jizOznameno: state.oznameno });
  const klid = view.stav === 'zadne' && !konec;
  // 🚨 Zpráva starší než 12 hodin = celá karta pryč, bez výstrah i bez věty
  // (Michal 25. 9. 2026: *„prostě ukazovat se musí jen aktuální výstrahy"*).
  $('warnings-card').hidden = klid || view.stav === 'zastaralé';

  const note = $('warnings-note');
  note.textContent = konec
    ? (view.misto
      ? tf('warnings.ended', { place: view.misto }, state.lang)
      : t('warnings.endedNoPlace', state.lang))
    : view.zprava;
  note.hidden = !note.textContent;

  // Obrys do mapy: kreslí se podle NEJZÁVAŽNĚJŠÍ výstrahy, protože pohled na
  // mapu má odpovídat tomu, co je nahoře na kartě. Mapa se zakládá později
  // a líně, takže se to jen odloží sem.
  state.warningArea = view.polozky.length && payload?.geometrie
    ? { geometrie: payload.geometrie, trida: view.polozky[0].trida }
    : null;

  // Co obal hlídá, se řídí právě prohlíženým místem — a to se mění.
  zapisHlidani();
  // Widget jde pro polohu telefonu; místo z meteostanice je jen záloha pro
  // toho, kdo polohu appce nedal (`R29`).
  zapisWidget();
  // A když appka zrovna běží, umí upozornit sama: obal by o nové výstraze
  // věděl až při příští kontrole, tedy klidně za čtvrt hodiny.
  upozorniPokudNove(payload, view.stav);

  const list = $('warnings-list');
  list.replaceChildren();
  for (const p of view.polozky) {
    const li = document.createElement('li');
    li.className = `warn warn-${p.trida}`;

    const badge = document.createElement('span');
    badge.className = 'warn-badge';
    badge.textContent = p.zavaznost;

    const head = document.createElement('strong');
    head.className = 'warn-title';
    head.textContent = p.obdobi ? `${p.nadpis} · ${p.obdobi}` : p.nadpis;

    li.append(badge, head);

    if (p.popis) {
      const kde = document.createElement('span');
      kde.className = p.nejiste ? 'warn-where warn-uncertain' : 'warn-where';
      kde.textContent = p.popis;
      li.append(kde);
    }
    // Jak je zpráva stará, stojí u každé výstrahy — vždycky.
    if (p.vydano) {
      const kdy = document.createElement('span');
      kdy.className = 'warn-where warn-vydano';
      kdy.textContent = p.vydano;
      li.append(kdy);
    }
    list.append(li);
  }
}

/* ============================================================
   KDY VEN (`R43`)

   Nejlepší okno na kolo, běh nebo procházku v příštích 48 hodinách.
   Počítá čistá `lib/best-window.js` z hodinové předpovědi meteostanice.
   ============================================================ */

/** Poslední předpověď meteostanice — přepnutí aktivity se nemusí ptát znovu. */
let posledniPredpoved = null;

function vykresliOkno() {
  const karta = $('window-card');
  if (!karta) return;
  const fc = posledniPredpoved;
  karta.hidden = !fc;
  if (!fc) return;

  const volby = $('window-acts');
  volby.replaceChildren(...Object.keys(AKTIVITY).map((a) => {
    const b = el('button', 'chip window-act', t(`bestWindow.${a}`, state.lang));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(a === state.aktivita));
    b.addEventListener('click', () => {
      if (a === state.aktivita) return;
      state.aktivita = a;
      save();
      vykresliOkno();
    });
    return b;
  }));

  const ted = Date.now();
  const okno = nejlepsiOkno(hodinyZPredpovedi(fc), state.aktivita, ted);
  const q = $('window-quality');
  // ⚠️ Kvalita slovem I tvarem (štítek), ne jen barvou (`tile-tone.js`).
  q.hidden = !!okno.nic;
  q.textContent = okno.nic ? '' : t(`bestWindow.quality.${kvalita(okno.skore)}`, state.lang);
  q.dataset.kvalita = okno.nic ? '' : kvalita(okno.skore);
  $('window-text').textContent = textOkna(okno, {
    lang: state.lang, units: state.units, timeZone: fc.timezone || 'UTC', nowMs: ted,
  });
}

/**
 * Ikona a slovo „teď" — to, co se podle radaru může změnit.
 *
 * ⚠️ Když kód dosadil radar, appka to ŘEKNE („Sněžení · podle radaru").
 * Dlaždice Srážky dál ukazuje model (klidně 0 mm) a bez téhle poznámky by
 * vedle sebe stály dvě věci, které si odporují, a vypadalo by to jako chyba.
 */
function vykresliTed(c) {
  $('now-icon').textContent = c.icon;
  const pole = $('now-cond');
  pole.textContent = c.condition;
  if (!c.podleRadaru) return;
  // ⚠️ Mezera jako samostatný uzel: jen na ní se smí řádek zlomit, a čtečka
  // bez ní přečte „Sněženíradar".
  pole.append(' ', el('span', 'now-zdroj', t('now.byRadar', state.lang)));
  $('now-updated').textContent = `${c.updated} · ${t('now.radarSource', state.lang)}`;
}

/** Hláška k místu. ⚠️ Bere čísla, ne naformátované texty — z „12,5 km/h" se rozhodovat nedá. */
function vypisHlaskuMista(c) {
  const hlaskaMista = placeQuip({
    hazard: isHazard(c.code),
    hazardWhat: c.condition,
    windKmh: c.windKmh,
    windDirKey: c.windDirKey,
    gustKmh: c.gustKmh,
    tempC: c.tempC,
    isDay: c.isDay,
  }, state.lang);
  const zertMista = $('now-quip');
  zertMista.hidden = !hlaskaMista;
  zertMista.textContent = hlaskaMista;
  srovnejDlazdiciHlasek('now-quips');
}

/**
 * Radar ČHMÚ dorazil: vidí-li u místa srážky, které model nehlásí, opraví
 * se „teď" — ikona, slovo, hláška i věta o okolí („kde nejblíž prší" by
 * vedle sněžení lhala). Jinak se nesahá na nic.
 *
 * 🚨 Miki 26. 11. 2026: všechny appky hlásily sněžení, MeteoTrace „zataženo".
 */
function opravTedPodleRadaru(forecast, radar) {
  const view = buildStationView({
    forecast, lang: state.lang, units: state.units, nowMs: Date.now(), radar,
  });
  if (!view?.current?.podleRadaru) return;
  const c = view.current;
  vykresliTed(c);
  vypisHlaskuMista(c);
  if (state.place) ukazOkoli(state.place, c, view);
}

/**
 * Horní dlaždice, mapa a předpověď po hodinách a dnech — všechno z jedné
 * odpovědi. Pyly se kreslí zvlášť, až dorazí (`loadStation`).
 *
 * @returns {boolean} jestli bylo co nakreslit
 */
function render(forecast) {
  const view = buildStationView({
    forecast, lang: state.lang, units: state.units, nowMs: Date.now(),
  });
  if (!view) { notice(t('error.failed', state.lang)); return false; }

  // 🚨 Odkrýt meteostanici smí jen tehdy, když na ní uživatel opravdu je.
  // Data se načítají i na pozadí (návrat do appky, přepnutí místa), a bez
  // téhle podmínky vyskočila stanice přes obrazovku trasy — záložka svítila
  // „Trasa", ale koukal jsi na počasí jednoho místa.
  $('splash').hidden = true;
  if (state.screen === 'station') $('station').hidden = false;

  const c = view.current;
  $('now-temp').textContent = c.temp;
  $('now-updated').textContent = c.updated;
  vykresliTed(c);
  $('now-feels').textContent = c.feelsLike;
  // 🚨 CELÝM SLOVEM, ne zkratkou. Michal 27. 8. 2026: *„to bys měl
  // překlápět automaticky na celá slova, to lidi neznaj."* Měl pravdu —
  // „VSV" je značka pro meteorologa, ne pro člověka, který se dívá, jestli
  // si vzít bundu. Bublina to nezachrání: na telefonu žádná není.
  //
  // ⚠️ Zkratka nezmizela úplně — zůstává tam, kde se měří na pixely
  // (řádky bodů trasy). Tady je místa dost, tak se to napíše pořádně.
  const vitr = $('d-wind');
  vitr.textContent = c.wind;
  if (c.windDirLong) {
    vitr.append(el('span', 'dir', c.windDirLong));
    vitr.setAttribute('aria-label', `${c.wind}, ${c.windDirLong}`);
  }
  $('d-gusts').textContent = c.gusts;
  $('d-humidity').textContent = c.humidity;
  $('d-precip').textContent = c.precip;
  $('d-cloud').textContent = c.cloudCover;
  // UV: pod číslo i slovo. 🚨 Číslo samo nic neříká — „5,4" je informace
  // jen pro toho, kdo stupnici zná zpaměti. Michal 31. 8. 2026: *„k tomu UV
  // indexu hoď i textově sílu zátěže."* Stupeň i slovo chodí z jedné funkce
  // (`uvTon`), takže se barva dlaždice a text nemůžou rozejít.
  const uvPole = $('d-uv');
  uvPole.textContent = c.uvIndex;
  const uvPopis = uvTon(c.uvIndexNum).popis;
  if (uvPopis) {
    const slovo = t(`now.uv${uvPopis[0].toUpperCase()}${uvPopis.slice(1)}`, state.lang);
    uvPole.append(el('span', 'dir', slovo));
    uvPole.setAttribute('aria-label', `${c.uvIndex}, ${slovo}`);
  } else {
    uvPole.removeAttribute('aria-label');
  }
  $('d-sunrise').textContent = view.sun.sunrise;
  $('d-sunset').textContent = view.sun.sunset;

  // Tlak: srovnatelný (QNH) velkým, skutečný tady menším pod ním.
  const tlak = $('d-pressure');
  tlak.textContent = c.pressure ?? '—';
  if (c.pressureLocal && c.pressureLocal !== c.pressure) {
    tlak.append(el('span', 'dir', tf('now.pressureLocal', { value: c.pressureLocal }, state.lang)));
  }

  // Piktogramy.
  //
  // 🚨 RŮŽICE UKAZUJE, KAM VÍTR FOUKÁ — ne odkud. Michal 30. 8. 2026:
  // *„máš převrácený smysl větrné růžice, vane od jihozápadu, ale ty
  // ukazuješ šipkou na jihozápad."* Měl pravdu, a příčina je poučná:
  // původně to byla KOROUHVIČKA (špička proti větru, proti ní prázdný ocas)
  // a hrot proti proudění tam dával smysl. 29. 8. se tvar změnil na JEDEN
  // PLNÝ HROT přes celý kruh — a tím se změnilo, jak ho lidi čtou. Plná
  // šipka znamená směr pohybu, korouhvičku v ní nikdo nevidí.
  // **Tvar si vynutil význam.**
  //
  // Je to zároveň to, co dělají mapy větru (Windy a spol.): šipka jede
  // po proudu. Slovo vedle („jihozápadní vítr") pořád říká, odkud —
  // obojí je pravda, jen z opačné strany.
  //
  // ⚠️ Proto +180°: windDeg je meteorologicky „odkud", šipka míří „kam".
  vlozIkonu('ico-sunrise', sunriseShape());
  vlozIkonu('ico-sunset', sunsetShape());
  vlozIkonu('ico-pressure', pressureShape());
  vlozIkonu('ico-wind', windRoseShape(), Number.isFinite(c.windDeg) ? c.windDeg + 180 : null);
  vlozIkonu('ico-uv', uvShape());
  vlozIkonu('ico-note-now', noteShape());
  vlozIkonu('ico-note-route', noteShape());
  obarviDlazdice(view, c);

  // Nadmořská výška patří k teplotě: vysvětluje ji.
  const radekVysky = $('now-elev-row');
  radekVysky.hidden = !view.elevation;
  if (view.elevation) {
    $('now-elev').textContent = tf('now.elevation', { value: view.elevation }, state.lang);
    vlozIkonu('ico-elev', elevationShape());
  }

  // Měsíc: kotouč kreslený ze skutečné fáze, vedle něj kolik svítí,
  // pod tím jméno fáze.
  //
  // 🚨 Kotouč se kreslí z TÉHOŽ čísla, které je vedle napsané. Emoji by
  // fázi zaokrouhlilo na osm stupňů a v každém systému by vypadalo jinak.
  const mesic = $('d-moon');
  mesic.textContent = '';
  if (!view.moon) {
    mesic.textContent = '—';
  } else {
    mesic.append(kresliTvar(moonShape(view.moon.osvetleni, view.moon.dorusta), 'moon-icon'));
    // Šipka „dorůstá / couvá". ⚠️ U úplňku a novu ŽÁDNÁ — v těch dvou
    // bodech Měsíc nedorůstá ani neubývá, je na obrátce, a šipka by
    // ukazovala směr, který v tu chvíli neplatí.
    const trend = moonTrendShape(view.moon.podil);
    if (trend) mesic.append(kresliTvar(trend, 'moon-trend'));
    mesic.append(document.createTextNode(` ${view.moon.lit}`));
    mesic.append(el('span', 'dir', view.moon.label));
    mesic.setAttribute('aria-label', `${view.moon.label}, ${view.moon.lit}`);
  }
  vypisHlaskuMista(c);

  // 🚨 Mapa hned po horní dlaždici, ne až na konci: je hned pod ní a její
  // knihovna se stahuje až teď (viz `nactiKnihovny` v map.js). Čím dřív se
  // začne, tím míň je vidět prázdná plocha.
  showRadar(view.timeZone);

  // Dovětek o okolí se dotahuje zvlášť a nikoho nezdržuje.
  if (state.place) ukazOkoli(state.place, c, view);

  hlidejRolovani();
  // Kdy ven (`R43`) z téže odpovědi — žádný dotaz navíc.
  posledniPredpoved = forecast;
  vykresliOkno();
  fill($('hours'), view.hourly, (h) => {
    const bunka = el('div', 'hour', [
      el('div', 't', h.time),
      el('span', 'i', h.icon),
      el('div', 'v', h.temp),
      el('div', 'p', h.precipProb === '0 %' ? '' : h.precipProb),
      // Vítr: střelka a rychlost, pod nimi náraz, když něco přidává.
      // ⚠️ Náraz jen číslem — „nárazy 27 km/h" se do dlaždice nevejde
      // a jednotka stojí o řádek výš.
      ...(h.wind ? [vitrPredpovedi(h, h.wind)] : []),
      ...(h.wind && h.gustsMatter ? [narazPredpovedi('div', 'g', h.gustsValue, h.gustsTone)] : []),
    ]);
    // Předěl dne. Bez něj je dvoudenní pruh bludiště — „v 8:00" se dá číst
    // jako dnes i zítra.
    if (h.dayLabel) {
      bunka.dataset.day = h.dayLabel;
      bunka.classList.add('hour-newday');
    }
    return bunka;
  });

  fill($('days'), view.daily, (d) => {
    const radek = el('li', '', [
      el('span', 'd', d.day),
      el('span', 'p', d.precipProb === '0 %' ? '' : d.precipProb),
      el('span', 'i', d.icon),
      el('span', 'r', [document.createTextNode(d.hi + ' '), el('span', 'lo', d.lo)]),
    ]);
    // 🚨 Vítr dne jde na VLASTNÍ ŘÁDEK pod den, přes celou šířku. Vedle jména
    // dne je na 360 px volných asi 60 px a „22 km/h jihozápadní, nárazy
    // 46 km/h" jich chce přes dvě stě; na 320 px a v angličtině („Tomorrow")
    // skoro nic. Vlastní řádek unese i celé slovo směru, které se do dlaždice
    // hodiny nevejde.
    if (d.wind) {
      const casti = [el('span', 'wv', d.wind)];
      if (d.windDirLong) casti.push(el('span', 'wd', d.windDirLong));
      if (d.gustsMatter) {
        // Čárka, ne tečka uprostřed: když se náraz na úzkém displeji zalomí,
        // zůstane na konci řádku, kam patří, a nový řádek nezačne „· nárazy".
        casti.at(-1).append(',');
        casti.push(narazPredpovedi('span', 'wg', d.gusts, d.gustsTone));
      }
      radek.append(vitrPredpovedi(d, casti));
    }
    return radek;
  });

  return true;
}

/**
 * Pyl.
 *
 * ⚠️ Karta se neschovává jen proto, že seznam je prázdný. „Dnes nic nelítá"
 * a „o tomhle místě data nemáme" jsou dvě různé zprávy a obě se musí říct —
 * schovaná karta neřekne ani jednu.
 */
function renderPollen(view) {
  const karta = $('pollen-card');
  const note = $('pollen-note');
  karta.hidden = false;

  const zprava = {
    nedostupne: t('pollen.none', state.lang),
    zadny: t('pollen.allClear', state.lang),
    data: t('pollen.measured', state.lang),
  }[view.pollenStatus] || '';
  note.textContent = zprava;
  note.hidden = !zprava;

  // Když data nejsou, nemá smysl vypisovat šest prázdných řádků.
  //
  // 🚨 A druhy, které NELÍTAJÍ, se schovávají. Michal 30. 8. 2026: *„pyly,
  // u kterých je výsledek žádný, dynamicky skrývej."* V srpnu je většina
  // seznamu na nule (bříza, olše, oliva) a šest řádků se stejným slovem
  // vypadá jako vymyšlená data — přesně na to narazil Michal už 23. 8.
  // Tehdy se to spravilo tím, že nula přestala být „nízká"; teď mizí úplně.
  //
  // ⚠️ Karta ale zůstává a mluví dál. Věta u ní rozlišuje tři stavy, které
  // se nesmí splést: „nic nelítá" · „nemáme data" · „tohle zrovna lítá".
  // Kdyby se schoval i ten popisek, byl by klid k nerozeznání od výpadku.
  const polozky = view.pollenStatus === 'nedostupne'
    ? []
    : view.pollen.filter((p) => p.level !== 'none');
  fill($('pollen'), polozky, (p) => {
    const level = el('span', 'lvl', p.levelText);
    level.dataset.level = p.level;            // barvu odznaku řídí CSS podle stupně

    const jmeno = el('span', 'pollen-name', [pollenSvg(p.species), el('span', '', p.name)]);
    const li = el('li', '', [jmeno, level]);
    li.dataset.level = p.level;               // stejnou barvou se obarví i lístek
    return li;
  });
}

/* ============================================================
   MAPA NA OBRAZOVCE TRASY

   ⚠️ Mapa je JEDNA a mezi obrazovkami se PŘESOUVÁ. Druhá instance MapLibre
   by znamenala druhý WebGL kontext, druhý megabajt v paměti a druhé stahování
   dlaždic — na telefonu daň, kterou nic neospravedlňuje (`R0`).

   Vedlejší zisk: na trase je tím pádem i radar. Vidět čáru trasy přes pole
   srážek je přesně to, kvůli čemu tahle appka vznikla.
   ============================================================ */

/**
 * Vzhled: světlý, tmavý, nebo podle zařízení.
 *
 * ⚠️ Zapisuje se JEDNA značka na kořenový prvek a zbytek dělá CSS. Kdyby se
 * barvy přepínaly v JS, musela by se každá nová barva pamatovat na dvou
 * místech — a jednou by se to zapomnělo.
 *
 * Prázdná hodnota značku smaže, takže platí `prefers-color-scheme` a appka
 * se přepne sama, když si telefon v noci přepne motiv.
 */
/**
 * Motivy, které appka zná. Prázdná hodnota = podle zařízení.
 *
 * ⚠️ JEDEN SEZNAM. Kdyby si ho každé místo drželo po svém (nastavení,
 * ukládání, mapa), přidání motivu by znamenalo najít všechna — a na jedno
 * by se zapomnělo. Pak by nový motiv šel vybrat, ale po zavření appky by
 * se ztratil.
 */
const MOTIVY = ['light', 'dark', 'pink', 'pink-dark', 'camo'];

/**
 * Je motiv tmavý?
 *
 * 🚨 Potřebuje to i MAPA (`map.js`, `jeTma()`), která má vlastní styl.
 * Kdyby znala jen `dark`, spadla by u tmavě růžového motivu na dotaz
 * systému a v tmavé appce by svítila světlá mapa. Proto se to rozhoduje
 * podle jména, ne podle výčtu na dvou místech.
 */
function jeTmavyMotiv(motiv) {
  return String(motiv || '').includes('dark');
}

function pouzijVzhled() {
  const k = document.documentElement;
  if (MOTIVY.includes(state.theme)) k.dataset.theme = state.theme;
  else delete k.dataset.theme;

  // ⚠️ Prohlížeč musí vědět taky — jinak zůstanou posuvníky a políčka
  // formulářů v opačném režimu než appka kolem nich.
  //
  // 🚨 A musí dostat SVOJE slovo, ne jméno našeho motivu. `color-scheme`
  // zná jen `light` a `dark`; `content="pink"` by prohlížeč zahodil jako
  // nesmysl a políčka by zůstala světlá uvnitř tmavě růžové appky — tedy
  // vada, která vypadá jako vada vykreslování, ne jako překlep v hodnotě.
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = state.theme ? (jeTmavyMotiv(state.theme) ? 'dark' : 'light') : 'light dark';

  // Mapa má vlastní styl a musí se přebarvit s appkou, ne až po znovunačtení.
  mapModule?.refreshTheme?.();
}

/**
 * Pořadí záložek. Pořadí v DOM se NEMĚNÍ — mění se jen `order` v CSS.
 *
 * ⚠️ Přehazovat prvky v DOM by znamenalo, že se čtečce obrazovky a klávesnici
 * změní pořadí procházení jinak než očima. Takhle je vizuální pořadí volba
 * vzhledu a strom zůstává stabilní.
 */
function pouzijPoradi() {
  // ⚠️ Značka jde na záložky I na uložené věci: skupiny sedí pod svými
  // záložkami, takže když se prohodí záložky, musí se prohodit i ony.
  for (const el of [document.querySelector('.tabs'), $('saved')]) {
    // ⚠️ Do značky patří JEN 'route' nebo 'station' — pořadí záložek zná
    // dvě, kdežto 'here' je obrazovka Místo se zjištěním polohy navíc.
    el?.setAttribute('data-primary', state.primary === 'route' ? 'route' : 'station');
  }
}

/** Je mapa vypnutá parametrem v adrese? Používá to layoutový test. */
function mapaVypnuta() {
  return new URLSearchParams(location.search).get('nomap') === '1';
}

/**
 * Napíše sdělení do plochy mapy, aniž by se kvůli tomu tahal celý MapLibre.
 *
 * ⚠️ Modul mapy váží skoro megabajt. Kvůli jedné větě ho stahovat nebudeme —
 * proto se sem píše přímo, stejnou značkou, jakou používá `map.js`.
 */
function zpravaMistoMapy(text) {
  const box = $('map');
  if (!box) return;
  let p = box.querySelector('.map-zprava');
  // 🚨 PRÁZDNÁ ZPRÁVA ZNAMENÁ ODSTRANIT, NE VYPRÁZDNIT. `.map-zprava` má
  // `position: absolute; inset: 0`, takže leží přes CELOU mapu a polyká
  // klepnutí. Do 31. 8. 2026 tahle funkce prvek jen vytvořila a přepisovala
  // mu text — nikdy ho neodebrala. Jakmile jednou vznikla (třeba u vypnuté
  // mapy), zůstala viset i potom, co se mapa vrátila: mapa byla vidět,
  // ale klepnutí do ní nedělalo nic.
  // ⚠️ Dvojče v `map.js` (`zpravaVMape`) to dělá správně — tahle kopie
  // se s ním rozešla. Proto se chovají stejně.
  if (!text) { p?.remove(); return; }
  if (!p) {
    p = document.createElement('p');
    p.className = 'map-zprava';
    box.append(p);
  }
  p.textContent = text;
}

/**
 * Legenda barev pod mapou trasy.
 *
 * 🚨 Barvy si bere z `ROUTE_COLORS` v `map.js`, ne z vlastní kopie. Dvě sady
 * odstínů by se rozešly při první úpravě a legenda by pak vysvětlovala barvy,
 * které v mapě nejsou — tedy horší stav než žádná legenda, protože by lhala.
 *
 * ⚠️ Modul mapy se natahuje LÍNĚ (skoro megabajt). Když ještě není, legenda
 * se prostě neukáže — vysvětlovat barvy mapy, která se nenačetla, nedává
 * smysl. Až mapa naskočí, `vykresliLegendu()` se zavolá znovu.
 */
function vykresliLegendu() {
  const box = $('route-legenda');
  const seznam = $('route-legenda-body');
  if (!box || !seznam) return;

  const barvy = mapModule?.ROUTE_COLORS;
  // Bez mapy (nebo s vypnutou mapou) není co vysvětlovat.
  if (!barvy || mapaVypnuta()) { box.hidden = true; return; }

  const polozky = [
    ['ok', 'route.legendOk'],
    ['rain', 'route.legendRain'],
    ['hazard', 'route.legendHazard'],
    ['unknown', 'route.legendUnknown'],
  ];

  seznam.replaceChildren();
  for (const [stav, klic] of polozky) {
    const li = document.createElement('li');
    const puntik = el('span', 'legenda-puntik');
    puntik.style.background = barvy[stav] || barvy.unknown;
    li.append(puntik, document.createTextNode(t(klic, state.lang)));
    seznam.append(li);
  }
  box.hidden = false;
}

/** Přesune kartu s mapou k obrazovce, která je zrovna vidět. */
function presunMapu() {
  const karta = document.querySelector('.map-card');
  if (!karta) return;                      // ?nomap=1 — kartu jsme odstranili
  const cil = state.screen === 'route' ? $('route-map-slot') : $('station-map-slot');
  if (karta.parentElement !== cil) cil.append(karta);

  // Klepnutí do mapy dělá na každé obrazovce něco jiného, takže to musí
  // říkat i nápověda pod ní. Tichá změna významu je horší než žádná.
  vypisNapoveduMapy();

  // 🚨 Než se trasa spočítá, není mapu z čeho postavit — a prázdný obdélník
  // vypadá jako rozbitá appka. Michal 25. 8. 2026: „mapa tam není žádná."
  // Řekne se tedy, na co se čeká.
  if (mapaVypnuta()) { zpravaMistoMapy(t('radar.disabled', state.lang)); return; }

  if (state.screen === 'route' && !mapModule) {
    import('./map.js')
      .then((m) => {
        if (state.screen === 'route' && !mapModule) m.mapMessage(t('route.mapWaiting', state.lang));
      })
      .catch(() => { /* mapa se nenačetla — na trase to nic nekazí */ });
  }

  // Po přesunu má karta jinou šířku; MapLibre si rozměr sám nehlídá.
  mapModule?.refreshMap?.();
}

/**
 * Nápověda pod mapou. Musí říkat, co klepnutí udělá **teď**.
 *
 * 🚨 Do 31. 8. 2026 tu stála jedna věta pro celou obrazovku trasy —
 * *„Klepnutím do mapy zadáš start, dalším cíl."* — a nad hotovou trasou to
 * byla **nepravda**: start je zadaný, takže klepnutí žádný start nepřidá,
 * nýbrž PŘEPÍŠE CÍL. Michal: *„je tam nesmysl, je tam nepravda… když koukám
 * na hotovou trasu."*
 *
 * ⚠️ Věty se řídí TÝMŽ výrazem, kterým se řídí `vyberZMapy()`. Kdyby si
 * nápověda počítala vlastní podmínku, rozešly by se — a to je horší než
 * mlčet, protože pak appka slibuje jedno a dělá druhé.
 */
function vypisNapoveduMapy() {
  const hint = $('map-hint');
  if (!hint) return;
  // 🚨 NA METEOSTANICI SE NETVRDÍ NIC. Stála tu věta *„Klepnutím do mapy
  // vybereš místo."* — Michal 31. 8. 2026: *„vyhoď ji, aspoň dokud to nebude
  // pravda; a teď není, pokud máš vybranou adresu, můžeš klepat, jak chceš."*
  //
  // ⚠️ Příčinu jsem NENAŠEL: mapa se v prohlížeči, který mám k dispozici,
  // nevykreslí, takže klepnutí nejde vyzkoušet, a čtením kódu cesta vypadá
  // v pořádku (`map.on('click')` → `placeFromMap` → `vyberZMapy` →
  // `selectPlace`). Dokud to není ověřené na skutečném zařízení, nesmí to
  // appka slibovat — nefunkční nápověda je horší než žádná.
  if (state.screen !== 'route') {
    hint.textContent = '';
    hint.hidden = true;
    return;
  }
  const klic = klepnutiDoMapy(state.route).klic;
  hint.textContent = klic ? t(klic, state.lang) : '';
  // ⚠️ Prázdný odstavec by po sobě nechal mezeru pod posuvníkem.
  hint.hidden = !klic;
}

/**
 * Výběr místa klepnutím do mapy. Co se s ním stane, závisí na obrazovce:
 * na meteostanici je to nové místo, na trase start nebo cíl.
 */
function vyberZMapy(misto) {
  if (state.screen !== 'route') { selectPlace(misto); return; }

  // ⚠️ TÝŽ VÝRAZ, jakým se řídí nápověda pod mapou (`klepnutiDoMapy`).
  // Dvě podmínky by se rozešly a appka by slibovala jedno a dělala druhé.
  const kam = klepnutiDoMapy(state.route).pole;

  // 🚨 PŘES `zapisMisto()`, NE PŘÍMO DO STAVU. Do 31. 8. 2026 tu stálo
  // `state.route[kam] = misto` — tím se obešel jediný trychtýř, kterým zápis
  // z polí chodí, a s ním všechno, co na něm visí: **překreslení špendlíků**,
  // nápověda pod mapou i uložení do úložiště.
  // Michal: *„při kliknutí cíle do mapy se tam špendlík nezapíchne, jen se
  // napíše cíl."* Přesně to: poznámka se vypsala, protože ta je tady, ale
  // špendlík ne, protože ten visí na trychtýři.
  zapisMisto(kam, misto);

  // ⚠️ `kam` může být i ČÍSLO — pořadí mezibodu. Pole mezibodů vznikají až za
  // běhu (`vykresliMezibody`), takže se hledá podle indexu.
  const poleId = typeof kam === 'number' ? `route-via-${kam}`
    : kam === 'from' ? 'route-from' : 'route-to';
  const pole = $(poleId);
  if (pole) pole.value = misto.name;

  const zprava = typeof kam === 'number' ? 'route.pickedVia'
    : kam === 'from' ? 'route.pickedFrom' : 'route.pickedTo';
  poznamkaTrasy(t(zprava, state.lang));
}

/**
 * Mapa pro obrazovku trasy.
 *
 * ⚠️ Když ještě není co ukázat, mapa se na trase VŮBEC neobjeví. Prázdná mapa
 * někde uprostřed republiky by tvrdila „tady jsi", což není pravda — a vymyslet
 * střed země je pořád vymýšlení (viz `odkudSeDivam()`).
 */
async function ukazMapuTrasy(trasaProMapu) {
  if (mapaVypnuta()) return;

  const stred = state.route.from || state.place || state.fix;
  if (!isUsablePoint(stred)) return;

  try {
    mapModule ??= await import('./map.js');
    await mapModule.showMap({
      lat: stred.lat, lon: stred.lon, lang: state.lang,
      timeZone: state.routeTimeZone || 'UTC',
      onPick: vyberZMapy,
      // Na trase se pohled nepřenastavuje na jeden bod — od toho je `fitBounds`
      // v `showRoute()`, který ukáže celou cestu.
      keepView: true,
    });
    presunMapu();
    mapModule.showRoute(trasaProMapu || null, { fit: !!trasaProMapu });
    // ⚠️ Až teď — legenda si barvy bere z modulu mapy, a ten se natahuje
    // líně. Při prvním výpočtu trasy tu ještě nebyl, takže by se legenda
    // bez tohohle volání ukázala až napodruhé.
    vykresliLegendu();
  } catch (e) {
    console.warn('[MeteoTrace] mapa trasy se nenačetla:', e.message);
  }
}

/**
 * Čas na trase — a k němu den, jakmile to není dnes.
 *
 * 🚨 Michal 30. 8. 2026: *„to je blbost, ne?"* Praha → Norimberk pěšky je
 * podle ORS 301 km a 60 hodin, tedy dva a půl dne — appka z toho napsala
 * „příjezd v 22:31" a vypadalo to jako dnes večer. **Vzdálenost i rychlost
 * byly správně, lhal jenom ciferník.** U bodů to bylo ještě hůř: šly
 * `16:09, 21:09, 02:09, 07:09…` a nedalo se poznat, kolikátý je to den.
 *
 * Den se píše, **jakmile není dnešní** — ne až od nějakého prahu. První
 * půlnoc se na kole potká po pár hodinách a na hranici mezi „dnes" a
 * „zítra" není nic, co by šlo prohlédnout.
 *
 * Rozhodování je v `lib/when.js`, slova v `lang/` — tady se to jen skládá.
 */
function kdy(ms, pasmo) {
  const p = momentParts(ms, Date.now(), pasmo, state.lang);
  if (!p) return '—';
  if (p.shift === 0) return p.time;
  // Zítřek slovem, dál datem. „Zítra" se čte líp než „13. 9."; u vzdálenějších
  // dnů je to naopak — ze zkratky dne v týdnu se nepozná, který týden to je.
  // ⚠️ A česky se zkratky dnů použít NEDÁ: „příjezd po 08:41" se přečte
  // jako „po osmé", ne jako pondělí.
  if (p.shift === 1) return tf('when.tomorrow', { time: p.time }, state.lang);
  return tf('when.date', { date: p.date, time: p.time }, state.lang);
}

/** Trasa pro mapu. Rozhodování je v `route-view.js`, tady zbývá formát času. */
function trasaProMapu(view, trasa, pasmo) {
  return routeMapData(view, trasa.points, (p) => [
    kdy(p.etaMs, pasmo), p.condition, p.temp,
  ].filter(Boolean).join(" · "));
}


/**
 * Hlídá, na kterou stranu ještě pruh hodin pokračuje.
 *
 * 🚨 Že se dá rolovat, musí být vidět. Pruh to uměl od začátku, ale
 * s neviditelným posuvníkem to nebylo poznat — Michal 27. 8. 2026: „nevejde
 * se celá". Stín na kraji je jediné, co o tom řekne bez klepnutí.
 *
 * ⚠️ Zapojí se JEDNOU. Překreslení hodin nemá zakládat další posluchače;
 * po pár přepnutích místa by jich byly desítky.
 */
let rolovaniZapojeno = false;

function hlidejRolovani() {
  const pruh = $('hours');
  const box = $('hours-box');
  if (!pruh || !box) return;

  const prepocitej = () => {
    // ⚠️ Pruh přesahuje přes kraj karty a má vnitřní okraj, takže `scrollLeft`
    // je na začátku 18, ne 0. Bez téhle opravy svítí levý stín hned po
    // otevření a tvrdí, že vlevo něco je — přitom je to začátek.
    const zleva = parseFloat(getComputedStyle(pruh).paddingLeft) || 0;
    const zbyva = pruh.scrollWidth - pruh.clientWidth - pruh.scrollLeft;
    box.dataset.vlevo = pruh.scrollLeft > zleva + 4 ? '1' : '0';
    box.dataset.vpravo = zbyva > 4 ? '1' : '0';
  };

  if (!rolovaniZapojeno) {
    pruh.addEventListener('scroll', prepocitej, { passive: true });
    kolecemDoBoku(pruh);
    new ResizeObserver(prepocitej).observe(pruh);
    rolovaniZapojeno = true;
  }
  requestAnimationFrame(prepocitej);
}

/**
 * Kolečkem myši do boku.
 *
 * 🚨 Na počítači se vodorovný pruh myší roluje mizerně: kolečko hýbe
 * stránkou, ne pruhem, a člověk musí táhnout posuvník. Michal 27. 8. 2026.
 * Na telefonu je to prstem samozřejmé — na webu samozřejmé není.
 *
 * ⚠️ NEKRADE SE STRÁNCE ROLOVÁNÍ. Když je pruh na konci (nebo na začátku)
 * a člověk točí dál, událost se nechá projít a roluje stránka. Jinak by se
 * kurzor nad hodinami choval jako past, ve které stránka „zamrzne".
 *
 * ⚠️ Trackpad, který posílá vodorovný pohyb sám, se nechává být — jinak by
 * se pohyb sečetl dvakrát a pruh by ujížděl.
 */
function kolecemDoBoku(pruh) {
  pruh.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;      // vodorovný trackpad

    // Kolečko hlásí posun v pixelech, řádcích nebo stránkách — sjednotit.
    const krok = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? pruh.clientWidth : 1);
    const posun = e.deltaY * krok;
    const zbyva = pruh.scrollWidth - pruh.clientWidth - pruh.scrollLeft;

    if (posun > 0 && zbyva <= 1) return;                      // konec → nech stránku
    if (posun < 0 && pruh.scrollLeft <= 0) return;            // začátek → nech stránku

    e.preventDefault();
    pruh.scrollLeft += posun;
  }, { passive: false });
}

/* ============================================================
   POTAŽENÍ DOLŮ = NAČÍST ZNOVU

   Michal 29. 8. 2026: *„aktualizovat by se to mělo normálně potažením palcem
   dolů na HP."* Rozhodování (odpor, práh, kdy se gesto chytá) je v čistém
   modulu `lib/pull-refresh.js` a má vlastní samotest; tady zbývá dotyk,
   posun pruhu a to, co se vlastně načte.
   ============================================================ */

/** Běží zrovna načítání z gesta? Druhé potažení do něj nemá co mluvit. */
let nacitamZGesta = false;

/**
 * Odkud pruh vyjíždí — spodní okraj hlavičky.
 *
 * 🚨 Měří se, nezapisuje natvrdo. Sbalená hlavička má 55 px, rozbalená 163 px
 * a na telefonu k tomu přibude „safe area". S pevným číslem se pruh schoval
 * za hlavičku a vykukovalo z něj sedm pixelů — gesto fungovalo a vypadalo
 * jako by nedělalo nic.
 */
let vrchPruhu = 0;

/**
 * Co se potažením obnoví — podle obrazovky, na kterou se člověk dívá.
 *
 * ⚠️ Vrací `null`, když není co obnovovat. Gesto se pak vůbec nechytí:
 * kolečko, po kterém se nic nezmění, vypadá jako zaseknutá appka.
 */
function coObnovit() {
  if (state.screen === 'route') {
    if (state.route.from && state.route.to) return () => loadRoute();
    return null;
  }
  if (state.screen === 'stats') return () => statsModule?.refreshStats();
  return state.place ? () => loadStation() : null;
}

/**
 * Smí dotyk začínající tady spustit gesto?
 *
 * 🚨 Mapa si tahání bere sama — potažení v ní znamená posun mapy, ne
 * načítání. Totéž otevřený dialog: pod ním appka nereaguje, tak ať se
 * netváří, že ano.
 */
function dotykPatriNekomuJinemu(cil) {
  if (document.querySelector('dialog[open]')) return true;
  return !!(cil?.closest?.('.map, .radar-scrub, .hours-box, .chips, .departures'));
}

/**
 * Pruh: kam se má posunout a co má říkat.
 *
 * 🚨 Každý stav má SVOJE SLOVO. Samotné kolečko neřekne, jestli se něco
 * načítá, nebo jestli appka zamrzla — a mlčící správné chování se od chyby
 * nedá odlišit.
 */
function vykresliPruh(posun, stav) {
  const pruh = $('pull');
  if (!pruh) return;
  const text = $('pull-text');

  pruh.dataset.stav = stav;
  // Během tažení se posun mění každý snímek — animace by za prstem
  // zaostávala. Plynule se jede jen návrat a spuštění.
  pruh.dataset.hladce = stav === 'drag' ? '0' : '1';

  if (stav === 'off') {
    pruh.style.transform = '';
    pruh.style.opacity = '';
    if (text) text.textContent = '';
    return;
  }

  // Pruh vyjíždí zpod hlavičky: −100 % je schovaný, posun ho vytahuje dolů.
  pruh.style.transform = `translateY(calc(-100% + ${Math.round(vrchPruhu + posun)}px))`;
  pruh.style.opacity = String(Math.min(1, posun / 32));
  if (text) {
    text.textContent = t(
      stav === 'working' ? 'refresh.working'
        : stav === 'done' ? 'refresh.done'
          : stav === 'release' ? 'refresh.release'
            : 'refresh.pull',
      state.lang,
    );
  }
}

/**
 * Načtení vyvolané gestem.
 *
 * ⚠️ „Hotovo" se ukáže na chvilku i tehdy, když se data nezměnila. Bez toho
 * by úspěšné načtení vypadalo přesně jako gesto, které se nechytlo —
 * a člověk by táhl znovu a znovu.
 */
async function obnovZGesta(akce) {
  if (nacitamZGesta) return;
  nacitamZGesta = true;
  vykresliPruh(48, 'working');
  try {
    await akce();
    // Radar má vlastní snímky a je nejstarší věc na obrazovce; když už se
    // sahá ven, patří k tomu. Chybí-li mapa, není co obnovovat.
    mapModule?.refreshRadar?.();
  } catch { /* hlášku o chybě si obstará samo načítání */ }
  vykresliPruh(48, 'done');
  setTimeout(() => {
    nacitamZGesta = false;
    vykresliPruh(0, 'off');
  }, 900);
}

/**
 * Zapojení gesta. Jednou při startu, na celý dokument.
 *
 * ⚠️ `touchmove` NENÍ pasivní: bez `preventDefault()` by se pod pruhem
 * rolovala stránka a appka by při tažení poskakovala.
 */
function zapojPotazeni() {
  const pull = createPull();
  let akce = null;

  document.addEventListener('touchstart', (e) => {
    if (nacitamZGesta) return;
    akce = coObnovit();
    // Hlavička je jednou sbalená a jednou rozbalená — změř ji teď, ne kdysi.
    vrchPruhu = document.querySelector('.top')?.getBoundingClientRect().bottom || 0;
    const lze = pull.start(e.touches[0]?.clientY, {
      scrollY: window.scrollY || document.documentElement.scrollTop || 0,
      prstu: e.touches.length,
      nelze: !akce || dotykPatriNekomuJinemu(e.target),
    });
    if (lze) vykresliPruh(0, 'drag');
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    const posun = pull.move(e.touches[0]?.clientY, { prstu: e.touches.length });
    if (posun === null) { vykresliPruh(0, 'off'); return; }
    // Až od pár pixelů: do té doby může jít pořád ještě o klepnutí a krást
    // stránce rolování kvůli dvěma pixelům by bylo znát.
    if (posun > 4 && e.cancelable) e.preventDefault();
    vykresliPruh(posun, pull.spusti ? 'release' : 'drag');
  }, { passive: false });

  const pust = () => {
    if (pull.end() && akce) obnovZGesta(akce);
    else if (!nacitamZGesta) vykresliPruh(0, 'off');
  };
  document.addEventListener('touchend', pust);
  // ⚠️ Systém umí dotyk zrušit (hovor, gesto zpět). Bez tohohle by pruh
  // zůstal viset uprostřed obrazovky a nikdo by ho nesundal.
  document.addEventListener('touchcancel', () => { pull.zrus(); if (!nacitamZGesta) vykresliPruh(0, 'off'); });
}

/* ============================================================
   ZAVÍRÁNÍ LISTŮ: KLEPNUTÍ VEDLE A ODPALCOVÁNÍ ZPRAVA DOLEVA

   Miki 13. 10. 2026: *„klepnutí palcem vedle nastavení (ne, jen do
   křížku) by ho taky asi mělo zavřít, ne? A odpalcování zprava doleva?"*
   Do té doby šly listy zavřít jen křížkem a Escapem.

   🚨 Pro VŠECHNY listy najednou (`dialog.sheet`): nastavení, správa míst
   i dar se zavírají stejně. Kdyby to dostalo jen nastavení, byl by to zase
   „každý pes jiná ves" (`R39`). Rozhodování gesta je v `lib/sheet-swipe.js`
   a má vlastní samotest; tady zbývá dotyk a DOM.
   ============================================================ */

function zapojZavirani() {
  const bezPohybu = matchMedia('(prefers-reduced-motion: reduce)');

  for (const d of document.querySelectorAll('dialog.sheet')) {
    // Klepnutí vedle = na ztmavený podklad. Událost patří samotnému dialogu
    // (`::backdrop` je jeho součást), poznat se dá jen podle souřadnic MIMO
    // jeho obdélník — klepnutí do okraje listu má týž cíl, ale je uvnitř.
    //
    // ⚠️ Mimo musí dotyk ZAČÍT i SKONČIT. Tah, který začne uvnitř (výběr
    // textu v poli) a skončí na podkladu, dá klik na dialog — a list by se
    // zavřel pod rukama i s rozepsaným jménem.
    const vedle = (e) => {
      const r = d.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let zacalVedle = false;
    d.addEventListener('pointerdown', (e) => { zacalVedle = e.target === d && vedle(e); });
    d.addEventListener('click', (e) => {
      if (zacalVedle && e.target === d && vedle(e)) d.close();
      zacalVedle = false;
    });

    // Odpalcování: list jede za prstem doleva; po puštění buď odjede
    // a zavře se, nebo se vrátí na místo.
    const g = createSwipe();
    const vrat = () => {
      d.classList.add('sheet-vraci');
      d.style.transform = '';
      d.style.opacity = '';
    };
    d.addEventListener('touchstart', (e) => {
      d.classList.remove('sheet-vraci');
      const p = e.touches[0];
      g.start(p?.clientX, p?.clientY, e.timeStamp, {
        sirka: d.getBoundingClientRect().width,
        prstu: e.touches.length,
        nelze: dotykSiBereSam(e.target, d),
      });
    }, { passive: true });
    // ⚠️ NENÍ pasivní: když list jede za prstem, nesmí se pod ním zároveň
    // rolovat jeho obsah.
    d.addEventListener('touchmove', (e) => {
      const p = e.touches[0];
      const posun = g.move(p?.clientX, p?.clientY, e.timeStamp, { prstu: e.touches.length });
      if (posun === null || !g.tahne) return;
      if (e.cancelable) e.preventDefault();
      d.style.transform = `translateX(${posun}px)`;
      d.style.opacity = String(1 - Math.min(0.6, -posun / (d.offsetWidth || 1)));
    }, { passive: false });
    d.addEventListener('touchend', () => {
      if (!g.end()) { vrat(); return; }
      if (bezPohybu.matches) { d.close(); return; }
      d.classList.add('sheet-odjizdi');
      d.style.transform = 'translateX(-110%)';
      d.style.opacity = '0';
      // ⚠️ Časovač, ne `transitionend`: ten nepřijde, když se přechod
      // nespustí (list už je venku), a list by zůstal viset neviditelný
      // a zamčený nad appkou.
      setTimeout(() => d.close(), 170);
    });
    // Systém umí dotyk zrušit (hovor, gesto zpět) — list se vrátí.
    d.addEventListener('touchcancel', () => { g.zrus(); vrat(); });
    // Zavřený list se uklidí: příště se musí otevřít na svém místě.
    d.addEventListener('close', () => {
      d.classList.remove('sheet-vraci', 'sheet-odjizdi');
      d.style.transform = '';
      d.style.opacity = '';
    });
  }
}

/**
 * Dotyk, který si vodorovný pohyb bere sám: pole (posun kurzoru, výběr
 * textu), výběr, posuvník a cokoli, co se roluje do strany.
 */
function dotykSiBereSam(cil, d) {
  if (cil?.closest?.('input, textarea, select, [contenteditable]')) return true;
  for (let el = cil; el && el !== d; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Mapa s radarem. Načte se až teď, ne při startu appky.
 * Selhání mapy nesmí shodit zbytek obrazovky — počasí je důležitější.
 */
async function showRadar(timeZone) {
  // ?nomap=1 mapu vynechá. Používá to test rozvržení: pět rámů, každý
  // s vlastním MapLibre a WebGL, by stránku přetížilo — a rozvržení se
  // na mapě stejně neměří, je to div s pevnou výškou.
  //
  // 🚨 A ŘEKNE SE TO. Dřív se karta mlčky odstranila, takže appka vypadala
  // úplně stejně jako appka s rozbitou mapou — a přesně na tom se Michal
  // 25. 8. 2026 chytil: dostal ode mě odkaz s `?nomap=1` a hlásil „mapa tam
  // není žádná". Vypnutá věc musí být poznat od vadné.
  if (mapaVypnuta()) {
    zpravaMistoMapy(t('radar.disabled', state.lang));
    return;
  }
  try {
    mapModule ??= await import('./map.js');
    await mapModule.showMap({
      lat: state.place.lat, lon: state.place.lon, lang: state.lang, timeZone,
      // Klepnutí do mapy vybere místo. Projde touž cestou jako výsledek
      // hledání, takže se o něj postará i hvězdička a uložená místa.
      onPick: vyberZMapy,
      keepView: state.place.fromMap === true,
    });
    // Offline mapa (`R44`): tlačítko pod mapou, až mapa a úložiště běží.
    nastavOfflineRadek();
    // I když výstraha není, musí se zavolat — jinak by po přepnutí místa
    // zůstal na mapě viset obrys toho předchozího.
    presunMapu();
    mapModule.showWarningArea(state.warningArea?.geometrie || null, state.warningArea?.trida);
    // Trasa na meteostanici nepatří — jinak by na mapě zůstala viset čára
    // k místu, které si uživatel právě přestal prohlížet.
    mapModule.showRoute(null);
  } catch (e) {
    console.warn('[MeteoTrace] mapa se nenačetla:', e.message);
  }
}

/**
 * Vloží piktogram do políčka. Prázdné místo je lepší než cizí tvar, takže
 * neznámý údaj (chybí směr větru) ikonu prostě nedostane.
 */
/**
 * Semafor dlaždic: vítr, UV, tlak a probíhající soumrak.
 *
 * Michal 29. 8. 2026 si vyžádal, aby dlaždice nesly barvu podle toho, jak
 * je na tom údaj. Prahy jsou v `lib/tile-tone.js` a mají samotest — je to
 * návrhové rozhodnutí, ne kosmetika.
 *
 * 🚨 BARVA NIKDY NENESE ÚDAJ SAMA. Vedle každé podbarvené buňky stojí popis
 * i hodnota, takže kdo odstíny nerozliší, nepřijde o nic. A z téhož důvodu
 * se ikony obarvují navíc, ne místo tvaru: východ od západu se pořád pozná
 * šipkou.
 */
function obarviDlazdice(view, c) {
  const ton = (id, stupen) => {
    const el = $(id);
    if (!el) return;
    // ⚠️ „Nevíme" a „je klid" se nebarví obojí stejně — nebarví se vůbec.
    // Zelené pozadí u chybějícího údaje by tvrdilo, že je naměřeno hezky.
    if (stupen === 'zadny' || stupen === 'klid') delete el.dataset.ton;
    else el.dataset.ton = stupen;
  };

  // ── vítr ──────────────────────────────────────────────────────────────
  // Střelka se plynule barví od zelené po červenou; celá dlaždice až při
  // vichřici. Nižší práh by ji barvil několikrát do měsíce a přestalo by
  // to být varování.
  const v = windTon(c.windKmh, c.gustKmh);
  const cell = $('cell-wind');
  if (cell) {
    // Táž stupnice jako u střelek v předpovědi (`barvaVetru()`).
    cell.style.setProperty('--vitr-barva', barvaVetru(c.windKmh, c.gustKmh));
    ton('cell-wind', v.vichrice ? 'krize' : 'zadny');
  }

  // ── UV ────────────────────────────────────────────────────────────────
  // Silueta i pozadí sílí spolu: pozadí říká „pozor", silueta „na tebe".
  const uv = uvTon(c.uvIndexNum);
  const bunkaUv = $('cell-uv');
  if (bunkaUv) {
    const odstinUv = Math.round(140 * (1 - Math.min(1, uv.podil * 1.6)));
    bunkaUv.style.setProperty('--uv-barva', uv.stupen === 'zadny'
      ? 'var(--accent)'
      : `hsl(${odstinUv} 74% 46%)`);
    ton('cell-uv', uv.stupen);
  }

  // ── tlak ──────────────────────────────────────────────────────────────
  // ⚠️ Z QNH, ne ze skutečného tlaku v místě: ten ve 400 m klesá ke 970 hPa
  // a appka by v Jeseníkách hlásila trvalou tlakovou níži.
  ton('cell-pressure', pressureTon(c.pressureHpa).stupen);

  // ── soumrak a svítání ─────────────────────────────────────────────────
  // ⚠️ Plynule, ne stupni: „jak moc zrovna zapadá" je spojitá věc. Dlaždice
  // se rozhoří, když se to děje, a zase vyhasne.
  const ted = Date.now();
  for (const [id, okamzik, druh] of [
    ['cell-sunrise', view.sun?.sunriseMs, 'vychod'],
    ['cell-sunset', view.sun?.sunsetMs, 'zapad'],
  ]) {
    const b = $(id);
    if (!b) continue;
    const zar = soumrakPodil(ted, okamzik);
    if (zar > 0) {
      b.dataset.soumrak = druh;
      b.style.setProperty('--zar', String(zar));
    } else {
      delete b.dataset.soumrak;
      b.style.removeProperty('--zar');
    }
  }
}

/**
 * Dlaždice hlášek se ukáže, jen když v ní něco je.
 *
 * ⚠️ Obě hlášky uvnitř přicházejí V JINOU CHVÍLI: jedna hned s počasím,
 * druhá až se doptají sondy na okolí. Proto se to nedá rozhodnout jednou —
 * volá se to po každé změně a dívá se na skutečný stav, ne na to, co se
 * zrovna zapisovalo.
 *
 * ⚠️ Prázdný rámeček s ikonou by vypadal, že se hláška nepovedla načíst.
 */
function srovnejDlazdiciHlasek(idDlazdice) {
  const box = $(idDlazdice);
  if (!box) return;
  const jeCo = [...box.querySelectorAll('.route-quip')].some((p) => !p.hidden && p.textContent.trim());
  box.hidden = !jeCo;
}

/**
 * Vítr v předpovědi po hodinách a po dnech: střelka a text vedle ní.
 *
 * 🚨 Střelka míří tam, KAM vítr fouká (+180°), stejně jako růžice v dlaždici
 * „Vítr". Barví se toutéž stupnicí. Barva ale nenese údaj sama: vedle stojí
 * rychlost a pro čtečku i celý popis.
 * Bez směru se střelka nekreslí — nenatočená by ukazovala na sever a lhala.
 *
 * @param {object} w      položka z `view.hourly` / `view.daily`
 * @param {string|Node[]} obsah  co stojí vedle střelky
 */
function vitrPredpovedi(w, obsah) {
  const popis = [
    t('now.wind', state.lang), w.wind, w.windDirLong,
  ].filter(Boolean).join(' ')
    + (w.gustsMatter && w.gusts ? `, ${tf('forecast.gusts', { w: w.gusts }, state.lang)}` : '');
  const box = el('div', 'w', [
    ...(Number.isFinite(w.windDeg) ? [kresliTvar(windArrowShape(), 'sky-icon', w.windDeg + 180)] : []),
    ...(Array.isArray(obsah) ? obsah : [el('span', 'wv', obsah)]),
    // Směr jen pro čtečku — střelka je pro ni výzdoba (`aria-hidden`).
    ...(Array.isArray(obsah) || !w.windDirLong ? [] : [el('span', 'sr-only', w.windDirLong)]),
  ]);
  box.title = popis;
  box.style.setProperty('--vitr-barva', barvaVetru(w.windKmh, w.gustKmh));
  return box;
}

/**
 * „Nárazy 46" v předpovědi. Prudký náraz (od 39 km/h, `narazTon()`) dostane
 * štítek v barvě svého stupně — Miki 24. 10. 2026: *„prudké nárazy
 * v předpovědích barevně odlišit"*. Číslo zůstává, barva jen zvýrazňuje.
 *
 * @param {string|null} ton  `pozor` / `zle` / `krize`, nebo `null` = šedý text
 */
function narazPredpovedi(tag, trida, hodnota, ton) {
  const naraz = el(tag, trida, tf('forecast.gusts', { w: hodnota }, state.lang));
  if (ton) naraz.dataset.ton = ton;
  return naraz;
}

/**
 * Odstín střelky podle síly větru: od zelené (140°) k červené (0°) přes
 * žlutou a oranžovou, tedy tou stranou kruhu, kterou lidé čtou jako semafor.
 */
function barvaVetru(kmh, gustKmh) {
  const v = windTon(kmh, gustKmh);
  return v.stupen === 'zadny' ? 'var(--accent)' : `hsl(${Math.round(140 * (1 - v.podil))} 72% 45%)`;
}

function vlozIkonu(id, tvar, otoceni = null) {
  const box = $(id);
  if (!box) return;
  box.textContent = '';
  if (otoceni != null && !Number.isFinite(otoceni)) return;
  box.append(kresliTvar(tvar, 'sky-icon', otoceni));
}


/**
 * Lístek alergenu. Kreslí se čárou, barvu si bere z okolí (`currentColor`),
 * takže drží semafor stejně jako odznak vedle.
 *
 * ⚠️ Pro odečítač obrazovky je to výzdoba — jméno druhu i stupeň jsou vedle
 * jako text. Piktogram, který by nesl informaci sám, by byl pro nevidomého
 * prázdné místo.
 */
function pollenSvg(species) {
  const tvar = pollenIcon(species);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'pollen-icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  if (!tvar) return svg;                       // neznámý druh: prázdné místo, ne cizí tvar

  if (tvar.plocha) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', tvar.plocha);
    p.setAttribute('fill', 'currentColor');
    p.setAttribute('opacity', '0.9');   // silueta NESE tvar, nemůže být přišeptaná
    svg.append(p);
  }
  if (tvar.cara) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', tvar.cara);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '1.5');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    svg.append(p);
  }
  if (tvar.kruh) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', tvar.kruh[0]);
    c.setAttribute('cy', tvar.kruh[1]);
    c.setAttribute('r', tvar.kruh[2]);
    c.setAttribute('fill', 'currentColor');
    c.setAttribute('opacity', '0.9');
    svg.append(c);
  }
  return svg;
}

/* ============================================================
   TRASA — DRUHÁ OBRAZOVKA

   Odlišovač celé appky (R8): počasí v bodech cesty V ČASE PŘÍJEZDU.
   Veškerý výpočet leží v otestovaných modulech (`eta.js`, `route-adapter.js`,
   `route-view.js`); tady se jen skládá obrazovka.
   ============================================================ */

/** Způsoby dopravy. Klíč je profil ORS, ten se posílá jako dovětek cesty. */
/**
 * Kresby způsobů dopravy.
 *
 * 🚨 PIKTOGRAM MÍSTO TEXTU. Michal 31. 8. 2026: *„ty texty autem, pěšky atd.
 * mají být jen piktogramy, a jen mouseover má ukázat text."* Čtyři popisky
 * vedle sebe braly na telefonu celý řádek a tlačítko „Ukázat počasí" se kvůli
 * nim zalamovalo pod ně.
 *
 * ⚠️ Text se NEZTRÁCÍ: jde do `title` (bublina na počítači) a do
 * `aria-label` (čtečka obrazovky). Ikona bez jména by byla hádanka —
 * a pro nevidomého prázdné tlačítko.
 *
 * ⚠️ Čárová kresba v témže duchu jako ostatní ikony appky: `currentColor`,
 * jedna tloušťka, kulaté konce. Barvu si tak vezme z motivu i ze stavu
 * „vybráno".
 */
const KRESBY = {
  'driving-car': [
    'M4.6 13.2l1.7-4.1a2.1 2.1 0 0 1 1.9-1.3h7.6a2.1 2.1 0 0 1 1.9 1.3l1.7 4.1',
    'M3.9 13.2h16.2v3.4a1 1 0 0 1-1 1H4.9a1 1 0 0 1-1-1z',
    'M7.6 17.6v1.2', 'M16.4 17.6v1.2',
    'M6.4 15.2h1.6', 'M16 15.2h1.6',
  ],
  'cycling-regular': [
    'M6.2 18.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z',
    'M17.8 18.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z',
    'M6.2 15h5.1l3.4-5.1h2.6', 'M11.3 15l3.4-5.1', 'M14.7 9.9l3.1 5.1',
    'M9.6 9.9h3',
  ],
  'foot-walking': [
    'M13.2 6.1a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4z',
    'M13.6 8.1l-2.9 3.1 2.4 2.4.8 5.8',
    'M10.7 11.2l-1.2 4.1-2.3 3.2',
    'M13.9 9.4l2.8 1.7 1.9-.6',
  ],
  // 🚨 VÍRNÍK, ne šipka. Michal 31. 8. 2026: *„u vzdušné čáry prosím
  // o piktogram vírníku."* Sedí to líp než šipka: vzdušná čára je let
  // napřímo, ne směr — a vírník je zrovna stroj, který letí, kam se ukáže.
  // Rotor nahoře, kabina, tlačná vrtule vzadu a ocas.
  straight: [
    'M3.4 5.4h17.2',            // rotor
    'M12 5.4v2.4',              // stožár k rotoru
    'M7.9 10.8a2.9 2.9 0 0 1 2.9-2.9h1.5a3.5 3.5 0 0 1 3.5 3.5v1.3H7.9z',  // kabina
    'M15.8 11.5h3',             // ocasní nosník
    'M18.8 9.1v4.8',            // tlačná vrtule
    'M9.7 12.7l-.9 2.6',        // podvozek
    'M13.7 12.7l.9 2.6',
    'M8.2 15.6h6.8',            // osa kol
  ],
};

const ZPUSOBY = [
  { profil: 'driving-car', klic: 'route.car' },
  { profil: 'cycling-regular', klic: 'route.bike' },
  { profil: 'foot-walking', klic: 'route.walk' },
  // ⚠️ Vzdušná čára NENÍ profil ORS. Trasa se počítá u nás a ven nejde ani
  // jeden dotaz na routing — proto `bezRouteru`. Jádro to nepozná: dostane
  // tentýž tvar dat jako od routeru (R4).
  { profil: 'straight', klic: 'route.straight', bezRouteru: true },
];

/**
 * Po kolika metrech se trasa vzorkuje.
 *
 * ⚠️ Kompromis, ne libovolné číslo: hustší vzorkování znamená víc bodů
 * v jednom dotazu na předpověď (delší odpověď na mobilní data) a jemnější
 * obrázek. 25 km je na autě zhruba čtvrthodina jízdy — kratší úsek by se
 * v hodinové předpovědi stejně neprojevil.
 */
const KROK_M = 25000;

/**
 * Blíž než tohle už to není cesta, ale tentýž bod.
 *
 * Stejný práh jako u shody uložených míst (`places.js`): co se vejde do
 * 150 metrů, je pro člověka „tady".
 */
const STEJNE_MISTO_M = 150;

/** Klíč sezení: kde appka byla, než se stránka načetla znovu. */
const KLIC_OBRAZOVKY = 'meteotrace.obrazovka';

/**
 * Co smí stát v nastavení jako domovská obrazovka.
 *
 * ⚠️ `here` NENÍ třetí záložka — je to obrazovka Místo, která si při spuštění
 * sama zjistí polohu (`R31`). Záložky zůstávají dvě.
 */
const JE_OBRAZOVKA = ['route', 'station', 'here'];

/**
 * Na které obrazovce začít.
 *
 * Při obnovení stránky tam, kde člověk byl; při novém spuštění appky na
 * domovské obrazovce z nastavení (`R24`, `R30`).
 *
 * ⚠️ Čtení i zápis v `try` — v anonymním okně a ve WebView bez úložiště
 * `sessionStorage` vyhodí výjimku a appka by se kvůli zapamatování záložky
 * vůbec nespustila.
 */
function obrazovkaZeSezeni() {
  try {
    const ulozena = sessionStorage.getItem(KLIC_OBRAZOVKY);
    return ulozena === 'route' || ulozena === 'station' || ulozena === 'stats' ? ulozena : null;
  } catch (e) {
    return null; /* bez úložiště se prostě začne domovskou obrazovkou */
  }
}

function obrazovkaPoObnoveni() {
  return obrazovkaZeSezeni() || (state.primary === 'route' ? 'route' : 'station');
}

/** Kam vrátí druhé klepnutí na ikonu statistik — tam, odkud se přišlo. */
let zeStatistikDo = null;

/**
 * Ikona statistik je přepínač: první klepnutí statistiky otevře, druhé
 * vrátí tam, odkud se přišlo. Záložky jsou ve sbalené nabídce schované,
 * takže „zapnutá" ikona, která by na klepnutí nedělala nic, by vypadala
 * rozbitě — a cesta zpátky by byla dvě klepnutí přes nabídku.
 */
function prepniStatistiky() {
  if (state.screen !== 'stats') { prepniObrazovku('stats'); return; }
  prepniObrazovku(zeStatistikDo === 'route' || zeStatistikDo === 'station'
    ? zeStatistikDo
    : (state.primary === 'route' ? 'route' : 'station'));
}

function prepniObrazovku(kam) {
  // Odkud se přišlo: statistika se otevře na tom, na co se člověk díval
  // (z trasy na trase, odjinud na místě).
  const odkud = state.screen;
  state.screen = kam;
  try {
    sessionStorage.setItem(KLIC_OBRAZOVKY, kam);
  } catch (e) { /* viz `obrazovkaPoObnoveni()` */ }
  $('station').hidden = kam !== 'station' || !state.place;
  $('route').hidden = kam !== 'route';
  $('stats').hidden = kam !== 'stats';
  $('splash').hidden = kam !== 'station' || !!state.place;
  for (const [id, jmeno] of [['tab-station', 'station'], ['tab-route', 'route']]) {
    $(id).setAttribute('aria-selected', String(kam === jmeno));
  }
  $('btn-stats').setAttribute('aria-pressed', String(kam === 'stats'));
  if (kam === 'stats' && odkud !== 'stats') zeStatistikDo = odkud;
  presunMapu();
  if (kam === 'stats') ukazStatistiky(odkud);

  // 🚨 Legenda sedí UVNITŘ mapy, a ta se mezi obrazovkami PŘESOUVÁ — takže by
  // si na meteostanici odnesla vysvětlivky k trase, která tam vůbec není.
  //
  // ⚠️ A při návratu se musí zase objevit. Napoprvé se tu jen skrývala —
  // jenže vykreslení trasy se přepnutím záložky nespouští, takže legenda
  // zůstala schovaná i nad hotovou trasou a vypadalo to jako vada.
  // Podmínkou je, že nějaká trasa opravdu je: rozhoduje to táž karta,
  // která nese výsledek.
  srovnejSpendliky();
  const legenda = $('route-legenda');
  if (legenda) {
    if (kam !== 'route') legenda.hidden = true;
    else if (!$('route-points-card').hidden) vykresliLegendu();
  }

  // 🚨 HLEDÁNÍ JEDNOHO MÍSTA PATŘÍ METEOSTANICI, NE TRASE. Na trase stálo
  // „Najít místo…" přímo nad poli Odkud a Kam — tři vstupní pole na jedné
  // obrazovce, a to horní nedělalo nic, co by se trasy týkalo. Michal
  // 29. 8. 2026: *„nemůže přece nahoře zůstávat tupá volba místa; tam má být
  // právě už switch na volbu trasy."* Když zmizí, sedí volba trasy hned pod
  // záložkami — tam, kde ji člověk hledá.
  const naTrase = kam === 'route';
  $('search-form').hidden = naTrase;
  if (naTrase) hideResults();   // rozepsaný seznam by zůstal viset bez pole

  // Přepnutí záložky je cesta k obsahu — takže nabídka ustoupí, je-li co
  // ukazovat. Na prázdné obrazovce zůstane, jinak by nebylo čím začít.
  sbalNabidkuKObsahu();
}

/* ============================================================
   NABÍDKA V HLAVIČCE

   Hledání, záložky a uložené věci se sbalí pod značku. Michal 29. 8. 2026:
   *„ten pás trasa a místa je moc vertikálně široký… tohle menu by mohlo
   vyvolat až klepnutí nahoře na MeteoTrace; pokud se zobrazí místo nebo
   mapa, mělo by se schovat."* Na telefonu je displej to nejcennější,
   co appka má.
   ============================================================ */

/**
 * Rozbalí nebo sbalí nabídku v hlavičce.
 *
 * 🚨 Sbalená nabídka schová i ZÁLOŽKY, takže sbalený řádek musí říct, na co
 * se člověk dívá — viz `kontextNabidky()`. Nabídka, která zmizí beze stopy,
 * se nedá odlišit od appky, které se cosi rozbilo.
 */
function nabidka(otevrit) {
  const menu = $('top-menu');
  const tlacitko = $('btn-menu');
  if (!menu || !tlacitko) return;

  menu.hidden = !otevrit;
  tlacitko.setAttribute('aria-expanded', String(!!otevrit));
  tlacitko.title = t(otevrit ? 'nav.menuHide' : 'nav.menu', state.lang);
  // ⚠️ Rozepsané hledání patří k nabídce. Kdyby zůstalo viset, svítil by
  // seznam výsledků pod sbalenou hlavičkou bez pole, do kterého se psalo.
  if (!otevrit) { hideResults(); zavriPanely(); }
  vypisKontext();
}

/** Je nabídka rozbalená? Pravda je v DOM, ať se nemusí držet dvakrát. */
function nabidkaOtevrena() {
  return $('btn-menu')?.getAttribute('aria-expanded') === 'true';
}

/**
 * Co je vidět dole — text do sbaleného řádku.
 *
 * Vždycky JMÉNO ZÁLOŽKY a k němu to konkrétní: „Místo · Praha",
 * „Trasa · Praha → Brno". Samotné „Praha" by neřeklo, jestli se appka dívá
 * na jedno místo, nebo na cestu, která tam vede — a záložky jsou schované.
 */
function kontextNabidky() {
  const zalozka = t({ route: 'nav.route', stats: 'nav.stats' }[state.screen] || 'nav.station', state.lang);
  let co = '';
  // Statistika mluví o místě, nebo o trase — podle toho, co je v ní zvolené.
  const oTrase = state.screen === 'route'
    || (state.screen === 'stats' && statsModule?.statsMode?.() === 'route');
  if (oTrase) {
    const { from, to } = state.route;
    if (from && to) co = `${placeLabel(from, state.lang)} → ${placeLabel(to, state.lang)}`;
  } else if (state.place) {
    co = state.place.name;
  }
  // ⚠️ Na statistikách bez předpony: že jsem v nich, říká rozsvícená ikona
  // vedle (od 1. 10. 2026). A ikona vzala řádku 52 px — „Statistiky ·
  // Praha → Brno" se na 360 px už nevešlo, „Praha → Brno" ano.
  if (state.screen === 'stats' && co) return co;
  return co ? `${zalozka} · ${co}` : zalozka;
}

function vypisKontext() {
  const box = $('brand-kontext');
  if (box) box.textContent = kontextNabidky();
}

/**
 * Sbalí nabídku, JEN KDYŽ je pod ní co ukazovat.
 *
 * ⚠️ Prázdná obrazovka se sbalenou nabídkou je slepá ulička: appka nic
 * neukazuje a jediný nástroj, jak něco zobrazit, je schovaný. Kdo teprve
 * hledá místo, musí mít pole na očích.
 */
function sbalNabidkuKObsahu() {
  const jeCo = state.screen === 'route'
    ? !$('route-summary-card')?.hidden       // spočítaná trasa
    // Statistika má co říct vždycky — i když jen to, co je potřeba vybrat.
    : state.screen === 'stats' || !!state.place;
  if (jeCo) nabidka(false);
  else { nabidka(true); }
}

/**
 * Výběr místa do pole na obrazovce trasy.
 *
 * Používá totéž hledání jako hlavní pole nahoře — jen si drží vlastní výsledky
 * a vlastní zrušení. Kdyby sdílelo `requests.run('search')` s hlavním polem,
 * psaní do jednoho pole by rušilo dotaz druhého.
 */
/**
 * Uložená místa do nabídky v polích trasy.
 *
 * ⚠️ Hledá se v JEDNOM jméně — tom, které místu dal uživatel. „Domov" nemá
 * s obcí nic společného a hledat ho podle původního názvu by znamenalo, že
 * si vlastní pojmenování nenajde.
 *
 * ⚠️ Bez diakritiky, ať „prace" najde „Práci" — psaní na telefonu bez háčků
 * je běžnější než s nimi.
 */
function ulozenaProNabidku(dotaz) {
  const q = stripDiacritics(String(dotaz || '').trim().toLowerCase());
  const vse = state.places.places;
  if (!q) return vse.slice(0, 5);
  return vse.filter((p) => stripDiacritics(p.name.toLowerCase()).includes(q)).slice(0, 5);
}

/**
 * Zápis místa do trasy. Cíl je `'from'`, `'to'`, nebo POŘADÍ mezibodu.
 *
 * ⚠️ Jedno místo zápisu schválně: bez něj by každá nová obsluha musela vědět,
 * že mezibody jsou pole a start s cílem klíče — a jednou by se to spletlo.
 */
function zapisMisto(kam, misto) {
  if (typeof kam === 'number') state.route.via[kam] = misto;
  else state.route[kam] = misto;
  // 🚨 Nápověda pod mapou závisí na tom, co je zadané — a tohle je jediná
  // cesta, kudy zápis z polí chodí. Kdyby se přepisovala jen při přepnutí
  // obrazovky, tvrdila by nad hotovou trasou, že klepnutí zadá start.
  vypisNapoveduMapy();
  srovnejSpendliky();
  // ⚠️ A rovnou se to uloží, jinak by zadání nepřežilo obnovení stránky.
  // Píše se i při mazání (psaní do pole zahazuje vybrané místo) — zápis je
  // pár set bajtů, takže je levnější než hlídat, kdy se to „vyplatí".
  save();
}

/**
 * Pole mezibodů.
 *
 * ⚠️ Pole se překresluje CELÉ při každé změně počtu, takže se rozepsaný text
 * bere ze stavu, ne z DOM. Rozdělaný mezibod se drží jako `null` — jméno
 * v poli by nestačilo, protože k trase je potřeba souřadnice.
 *
 * ⚠️ Řádky nemají stabilní `id`, ale nabídka výsledků ho potřebuje — dostanou
 * ho podle pořadí. Po odebrání se tedy překreslí všechny.
 */
function vykresliMezibody() {
  const box = $('route-via');
  box.innerHTML = '';

  state.route.via.forEach((misto, i) => {
    const radek = document.createElement('div');
    radek.className = 'route-via-row';

    const pole = document.createElement('label');
    pole.className = 'route-field';
    pole.append(el('span', '', `${t('route.via', state.lang)} ${i + 1}`));

    const input = document.createElement('input');
    input.type = 'search';
    input.id = `route-via-${i}`;
    input.autocomplete = 'off';
    input.placeholder = t('route.viaPlaceholder', state.lang);
    input.value = misto?.name || '';
    pole.append(input);

    const nabidka = document.createElement('ul');
    nabidka.id = `route-via-${i}-results`;
    nabidka.className = 'results inline';
    nabidka.hidden = true;
    pole.append(nabidka);

    const pryc = el('button', 'icon-btn', '✕');
    pryc.type = 'button';
    pryc.title = t('route.removeVia', state.lang);
    pryc.setAttribute('aria-label', t('route.removeVia', state.lang));
    pryc.addEventListener('click', () => {
      state.route.via.splice(i, 1);
      vykresliMezibody();
      // ⚠️ Uložit: od 31. 8. 2026 přežívá zadání trasy obnovení stránky,
      // takže odebraný mezibod se musí ztratit i v úložišti.
      save();
      skryjVysledekTrasy();
    });

    radek.append(pole, pryc);
    box.append(radek);

    pripojVyber(input.id, nabidka.id, i);
  });
}

function pripojVyber(inputId, resultsId, kam) {
  const input = $(inputId);
  const results = $(resultsId);
  let timer = 0;

  const skryj = () => { results.hidden = true; results.innerHTML = ''; };

  // 🚨 Uložená místa patří i sem. Kdo si uloží „Domov" a „Práci", nechce je
  // při každé trase znovu vypisovat — a hledat vlastní domov přes geokodér
  // je absurdní. Prázdné pole proto rovnou nabídne, co má člověk uložené.
  input.addEventListener('focus', () => {
    if (!input.value.trim()) {
      const ulozena = ulozenaProNabidku('');
      if (ulozena.length) ukazVysledky([], ulozena);
    }
  });

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    // Vybrané místo přestává platit ve chvíli, kdy uživatel začne psát něco
    // jiného. Jinak by tlačítko počítalo trasu do místa, které už není v poli.
    zapisMisto(kam, null);
    // Uložená místa se ukazují hned — nečeká se na síť ani na dvě písmena.
    const ulozena = ulozenaProNabidku(q);
    if (q.length < 2) {
      if (ulozena.length) ukazVysledky([], ulozena);
      else skryj();
      return;
    }
    ukazVysledky([], ulozena);
    timer = setTimeout(async () => {
      try {
        const { data, zeZalohy } = await requests.run(`search-${kam}`, (signal) =>
          apiGet('geocode', { name: q, count: 8, language: state.lang, ...odkudSeDivam() }, { signal }));
        ukazVysledky(data?.results || [], ulozenaProNabidku(q), zeZalohy);
      } catch (e) {
        if (!requests.isAbort(e)) ukazVysledky([], ulozenaProNabidku(q));
      }
    }, 280);
  });

  input.addEventListener('blur', () => setTimeout(skryj, 150));

  function ukazVysledky(list, ulozena = [], zeZalohy = false) {
    results.hidden = false;
    // Poslední řádek je sdělení, ne místo: buď „nic jsme nenašli", nebo
    // „nevím, kde jsi, tak to neumím seřadit". Obojí je stav, který by jinak
    // vypadal jako obyčejná nabídka. Viz `odkudSeDivam()`.
    // Uložená místa jdou první: jsou to jistoty, ne návrhy.
    const radky = ulozena.map((m) => ({ ulozene: m }));
    if (list.length) radky.push(...list);
    else if (!ulozena.length) radky.push({ zprava: t('search.noResults', state.lang) });
    if (list.length && !znamePolohu()) radky.push({ zprava: t('search.noFocus', state.lang) });
    // ⚠️ Až za výsledky: je to poznámka k nim, ne místo náhradou za ně.
    if (zeZalohy) radky.push({ zprava: t('search.zeZalohy', state.lang) });

    fill(results, radky, (r) => {
      const li = document.createElement('li');
      if (r.zprava) {
        li.className = 'empty';
        li.textContent = r.zprava;
        return li;
      }
      // Uložené místo se pozná hvězdičkou — ať je jasné, proč je nahoře
      // a proč u něj není adresa z geokodéru.
      const ulozene = r.ulozene;
      const btn = el('button', '', [
        el('span', 'r-name', ulozene ? `★ ${ulozene.name}` : r.name),
        el('span', 'r-meta', ulozene ? t('places.saved', state.lang) : placeMeta(r)),
      ]);
      btn.type = 'button';
      if (ulozene) {
        btn.addEventListener('click', () => {
          zapisMisto(kam, {
            name: ulozene.name, country: ulozene.country, lat: ulozene.lat, lon: ulozene.lon,
          });
          input.value = ulozene.name;
          skryj();
        });
        li.append(btn);
        return li;
      }
      btn.addEventListener('click', () => {
        // 🚨 V poli zůstává ÚPLNÁ adresa i s obcí — „náměstí Republiky" samo
        // o sobě nerozliší osm měst, ve kterých takové náměstí je.
        zapisMisto(kam, {
          name: placeTitle(r), country: r.country, lat: r.latitude, lon: r.longitude,
        });
        input.value = placeLabel(r);
        skryj();
      });
      li.append(btn);
      return li;
    });
  }
}

function vykresliZpusoby() {
  const NS = 'http://www.w3.org/2000/svg';
  fill($('route-modes'), ZPUSOBY, (z) => {
    const b = el('button', 'mode');
    b.type = 'button';
    const jmeno = t(z.klic, state.lang);
    // ⚠️ Jméno musí zůstat dosažitelné: bublina pro myš, popisek pro čtečku.
    b.title = jmeno;
    b.setAttribute('aria-label', jmeno);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mode-ikona');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const d of KRESBY[z.profil] || []) {
      const cesta = document.createElementNS(NS, 'path');
      cesta.setAttribute('d', d);
      svg.append(cesta);
    }
    b.append(svg);
    b.dataset.profil = z.profil;
    b.setAttribute('aria-pressed', String(state.route.profil === z.profil));
    b.addEventListener('click', () => {
      // ⚠️ Způsob dopravy je součást identity trasy (R8) — autem a na kole
      // je to jiná cesta i jiný čas. Přepnutí proto musí zahodit starý
      // výsledek, ne ho nechat viset pod novým tlačítkem.
      state.route.profil = z.profil;
      vykresliZpusoby();
      vykresliRychlost();
      // U vzdušné čáry se rovnou řekne, co umí a co ne — že se nevyhýbá
      // pevnině, se nesmí zjistit až podle divné trasy přes Dánsko.
      poznamkaTrasy(z.bezRouteru ? t('route.straightNote', state.lang) : null);
      skryjVysledekTrasy();
    });
    return b;
  });
}

/** Rychlost se ptá jen tam, kde ji nemá kdo spočítat. */
function vykresliRychlost() {
  const zpusob = ZPUSOBY.find((z) => z.profil === state.route.profil);
  $('route-speed-row').hidden = !zpusob?.bezRouteru;
}

function skryjVysledekTrasy() {
  // Zahození výsledku je taky změna stavu — a mění, co klepnutí do mapy udělá
  // i kde mají být špendlíky. Chodí sem prohození polí, ⌖ i změna způsobu
  // dopravy, tedy cesty, které do stavu zapisují mimo `zapisMisto()`.
  vypisNapoveduMapy();
  srovnejSpendliky();
  $('route-summary-card').hidden = true;
  $('route-points-card').hidden = true;
  // ⚠️ Nová trasa začíná se SBALENOU LEGENDOU (ne se sbaleným rozpisem —
  // ten je hlavní obsah a zůstává vidět).
  rozklepLegendu(false);
  // ⚠️ Bez výsledku nemá co sbalit: sbalený formulář nad prázdnou
  // obrazovkou by vypadal, že se appka kouše.
  sbalFormularTrasy(false);
  // Trasa přestala platit, takže ji sbalený řádek nesmí dál hlásit.
  vypisKontext();
}

/**
 * Sbalí (nebo rozbalí) formulář trasy.
 *
 * Michal 28. 8. 2026: *„po tom, co si ji vybereš a navolíš, by se měla
 * minimalizovat, schovat… aby se dostala mapa do hlavního view."*
 *
 * 🚨 Sbalený formulář MUSÍ říct, co je zadané. Nastavení, které zmizí
 * a nezanechá stopu, se nedá odlišit od nastavení, které se ztratilo —
 * proto řádek nese „odkud → kam · způsob" a chová se jako tlačítko.
 */
function sbalFormularTrasy(sbalit) {
  const telo = $('route-form-body');
  const pruh = $('route-collapsed');
  if (!telo || !pruh) return;

  const zpusob = ZPUSOBY.find((z) => z.profil === state.route.profil);
  const lze = sbalit && state.route.from && state.route.to;

  telo.hidden = !!lze;
  pruh.hidden = !lze;
  if (!lze) return;

  // ⚠️ Naplánovaný odjezd patří do sbaleného řádku taky — je to součást
  // zadání, a schovaný plán by vypadal, že se počítá od teď.
  const plan = state.routeResult?.odjezd?.planned ? state.routeResult.odjezd.ms : null;
  $('route-collapsed-text').textContent = tf(plan ? 'route.collapsedPlanned' : 'route.collapsed', {
    from: placeLabel(state.route.from, state.lang),
    to: placeLabel(state.route.to, state.lang),
    mode: zpusob ? t(zpusob.klic, state.lang) : '',
    departure: plan ? kdy(plan, state.routeResult.pasmo) : '',
  }, state.lang);
}

/**
 * Volba odjezdu ve formuláři: „Teď", nebo „Naplánovat" s datem a časem.
 *
 * ⚠️ Hodnota pole se přepisuje, JEN když se liší. Přepsat ji pokaždé by
 * na počítači skákalo kurzorem mezi dnem a hodinou, zatímco uživatel píše.
 */
function vykresliVolbuOdjezdu() {
  const plan = Number.isFinite(state.route.odjezdMs);
  $('route-dep-now').setAttribute('aria-pressed', String(!plan));
  $('route-dep-plan').setAttribute('aria-pressed', String(plan));
  const vstup = $('route-dep-at');
  vstup.hidden = !plan;
  if (!plan) return;
  const { min, max } = inputBounds(Date.now());
  vstup.min = min;
  vstup.max = max;
  const hodnota = toInputValue(state.route.odjezdMs);
  if (vstup.value !== hodnota) vstup.value = hodnota;
}

/**
 * Změna odjezdu zahodí výsledek — stejně jako změna způsobu dopravy.
 *
 * 🚨 Výsledek spočítaný pro jiný čas NESMÍ zůstat viset pod novou volbou.
 * Ukazoval by počasí pro „teď", zatímco formulář by tvrdil „zítra v osm".
 */
function zmenOdjezd(ms, poznamka) {
  state.route.odjezdMs = ms;
  vykresliVolbuOdjezdu();
  save();
  skryjVysledekTrasy();
  poznamkaTrasy(poznamka || null);
}

function poznamkaTrasy(text) {
  const p = $('route-note');
  p.textContent = text || '';
  p.hidden = !text;
}

/**
 * Spočítá trasu a počasí na ní.
 *
 * Tři dotazy ven, v tomhle pořadí a ne jinak:
 *   1. trasa (ORS) — bez ní není kudy,
 *   2. předpověď pro VŠECHNY body jedním dotazem,
 *   3. …a to je všechno. Srovnání časů odjezdu je zadarmo, počítá se
 *      z týchž dat, jen z jiných hodin (R8).
 */
/**
 * Spočítá trasu (geometrii a rychlostní profil) — bez předpovědi a bez
 * kreslení. Vrací `{trasa, useky}`, nebo `null`, když se nějaký úsek
 * nespočítal.
 *
 * ⚠️ `klic` odděluje dotazy: obrazovka trasy (`route`) a hlídaná cesta
 * (`cesta`) se nesmí navzájem rušit (`requests.run` ruší předchozí dotaz
 * se stejným klíčem).
 */
async function spocitejTrasu({ from, to, via = [], profil, rychlostKmh }, klic = 'route') {
  const zpusob = ZPUSOBY.find((z) => z.profil === profil);

  // 🚨 Trasa se skládá z ÚSEKŮ mezi sousedními body. Mezibody umí ORS jen
  // přes POST s tělem, a naše proxy propouští jen GET (`R2`) — což je
  // bezpečnostní rozhodnutí, ne nedodělek. Viz `spojUseky()`.
  const zastavky = [from, ...(via || []).filter(Boolean), to];
  const useky = [];

  for (let i = 0; i < zastavky.length - 1; i += 1) {
    const a = zastavky[i];
    const b = zastavky[i + 1];
    let usek;

    if (zpusob?.bezRouteru) {
      // Ani jeden dotaz ven: ortodroma se spočítá u nás ze dvou bodů
      // a rychlosti, kterou zadal uživatel. Jádru je jedno, odkud trasa je.
      usek = straightRoute([a.lat, a.lon], [b.lat, b.lon], rychlostKmh);
    } else {
      const geo = await requests.run(`${klic}-${i}`, (signal) =>
        apiGet('route', { start: toOrsCoord([a.lat, a.lon]), end: toOrsCoord([b.lat, b.lon]) },
          { signal, subPath: profil }));
      usek = fromOpenRouteService(geo.data);
    }

    // ⚠️ Chybějící úsek NELZE přeskočit. Trasa bez něj by vedla jinudy,
    // než uživatel zadal, a nic by na to neupozornilo.
    if (!usek) return null;
    // Popis úseku pro výpis: odkud kam a kolik to je. Bez toho by se dalo
    // ukázat jen „celkem 97 km", což u cesty přes zastávky nestačí.
    usek.from = a;
    usek.to = b;
    usek.distanceM = usek.totalDistanceM;
    usek.durationS = usek.totalDurationS;
    useky.push(usek);
  }

  const trasa = spojUseky(useky);
  return trasa ? { trasa, useky } : null;
}

/**
 * Spočítá trasu — ale totéž zadání jen jednou naráz (`requests.once`).
 *
 * 🚨 Miki 15. 10. 2026: *„při načítání trasy i místa jde mačkat pořád
 * refresh, ukaž počasí do zblbnutí a to se zahltí a hází to chyby."* Každé
 * klepnutí poslalo nové dotazy na ORS; zrušené jen u nás, server je
 * započítal do stropu a appka hlásila „Moc dotazů naráz".
 *
 * Tlačítko je po dobu výpočtu zamčené. Že se počítá, říká poznámka
 * „Počítám trasu…" — zamčené tlačítko bez věty by vypadalo rozbitě.
 * Jiné zadání (Jeď sem, uložená trasa, jiný odjezd) projde a to staré zruší.
 */
function loadRoute() {
  const { from, to, via, profil, rychlostKmh, odjezdMs } = state.route;
  const bod = (b) => (b ? [b.lat, b.lon] : null);
  const klic = JSON.stringify([
    bod(from), bod(to), (via || []).filter(Boolean).map(bod), profil, rychlostKmh, odjezdMs,
  ]);
  const tlacitko = $('route-go');
  tlacitko.disabled = true;
  tlacitko.setAttribute('aria-busy', 'true');
  const hotovo = requests.once('trasa', klic, nactiTrasu);
  // ⚠️ Odemyká se, až nic neběží: doběhnutí STARÉHO zadání by jinak
  // odemklo tlačítko, zatímco se nové pořád počítá.
  const uvolni = () => {
    if (requests.busy('trasa')) return;
    tlacitko.disabled = false;
    tlacitko.removeAttribute('aria-busy');
  };
  hotovo.then(uvolni, uvolni);
  return hotovo;
}

async function nactiTrasu() {
  const { from, to, profil } = state.route;
  if (!from || !to) { poznamkaTrasy(t('route.needBoth', state.lang)); return; }

  // 🚨 Trasa z místa do téhož místa NENÍ trasa. Appka ji ochotně spočítala
  // („0,0 km, příjezd v 18:46") a tvářila se, že je všechno v pořádku —
  // přitom to je zadání, které nedává smysl. Michal na to narazil 25. 8. 2026
  // přes „jeď sem", když se start nedal zjistit a spadl na prohlížené místo.
  if (distanceM([from.lat, from.lon], [to.lat, to.lon]) < STEJNE_MISTO_M) {
    poznamkaTrasy(t('route.sameSpot', state.lang));
    skryjVysledekTrasy();
    return;
  }

  poznamkaTrasy(t('route.computing', state.lang));
  skryjVysledekTrasy();

  try {
    const spocitana = await spocitejTrasu({
      from, to, via: state.route.via, profil, rychlostKmh: state.route.rychlostKmh,
    });
    if (!spocitana) { poznamkaTrasy(t('route.failed', state.lang)); return; }
    const { trasa, useky } = spocitana;
    obnovBodyHlidaneCesty(trasa);

    // Od kdy se počítá (R26). ⚠️ Rozhoduje se AŽ TEĎ, ne při zadání: mezi
    // vyplněním formuláře a výpočtem mohla uplynout hodina (appka otevřená
    // od rána) a plán mezitím propadnout.
    const ted = Date.now();
    const odjezd = resolveDeparture(state.route.odjezdMs, ted);
    if (odjezd.expired) {
      state.route.odjezdMs = null;
      save();
      vykresliVolbuOdjezdu();
    }
    const posuny = departureOffsets(odjezd, ted);

    const vzorky = sampleRoute(trasa.points, KROK_M);
    const fc = await requests.run('route-forecast', (signal) =>
      apiGet('forecast', {
        ...toForecastParams(vzorky), ...ROUTE_FORECAST_PARAMS,
        // 🚨 Délka pole podle toho, KDY se jede. Napevno tři dny by u cesty
        // za týden nechaly všechny body za koncem předpovědi.
        forecast_days: String(forecastDaysFor({
          departureMs: odjezd.ms, durationS: trasa.totalDurationS, offsetsMin: posuny, nowMs: ted,
        })),
      }, { signal }));

    const mista = asLocationList(fc.data);
    if (!mista.length) { poznamkaTrasy(t('route.noWeather', state.lang)); return; }

    const hourMs = hoursToMs(mista[0]);
    const plan = planRoute({ ...trasa, departureMs: odjezd.ms, hourMs, stepM: KROK_M });
    const view = buildRouteView({ plan, forecast: fc.data, lang: state.lang, units: state.units });
    if (!view) { poznamkaTrasy(t('route.noWeather', state.lang)); return; }

    // Srovnání odjezdů — bez jediného dotazu navíc.
    const varianty = departureOptions({
      ...trasa, baseDepartureMs: odjezd.ms, offsetsMin: posuny, hourMs, stepM: KROK_M,
    });
    const srovnani = compareDepartures({
      options: varianty, forecast: fc.data, lang: state.lang, units: state.units,
    });

    poznamkaTrasy(null);
    vykresliTrasu({
      // ⚠️ Čas odjezdu jde s pohledem. Bez něj rozpis úseků počítal od
      // `Date.now()` — u naplánované cesty by ukazoval dnešní časy.
      view: { ...view, departureMs: odjezd.ms, offsetMin: 0 },
      plan, trasa, srovnani, mista, useky, odjezd,
    });
  } catch (e) {
    if (requests.isAbort(e)) return;
    poznamkaTrasy(textChyby(e, 'route.failed'));
  }
}

/* ============================================================
   SROVNÁNÍ ČASŮ ODJEZDU (`R8`, bod 3)

   🚨 TAHLE FUNKCE JE ZADARMO — a je dost možná tím, co appku prodá líp než
   samotné trasy. Open-Meteo nevrací pro bod jedno číslo, ale CELÉ HODINOVÉ
   POLE. Po jednom volání máme v paměti počasí ve všech bodech ve všech
   hodinách, takže otázka „a co když vyjedu o dvě hodiny později?" je jen
   čtení jiného indexu v datech, která už jsou stažená.

   **Ani jeden dotaz navíc, žádné čekání.** Proto se varianty počítají rovnou
   při výpočtu trasy a přepínač je jen ukazuje.
   ============================================================ */


/**
 * Rozpis úseků pod souhrnem. Ukazuje se jen u trasy se zastávkami — u cesty
 * z A do B by jen zopakoval, co je o řádek výš.
 */
function vykresliUseky(useky, odjezdMs, pasmo) {
  const box = $('route-legs');
  const data = legRows(useky, odjezdMs);
  box.hidden = !data;
  if (!data) return;

  box.innerHTML = '';
  for (const r of data.rows) {
    box.append(el('li', 'leg', [
      el('span', 'leg-kam', `${r.from} → ${r.to}`),
      el('span', 'leg-km', formatDistance(r.distanceM, state.units, state.lang)),
      el('span', 'leg-cas', kdy(r.arrivalMs, pasmo)),
    ]));
  }

  // ⚠️ Součet se vypisuje i tady, přestože je v souhrnu nad tím: v rozpisu
  // jsou čísla pod sebou a oko je sečíst zkusí. Když to nesedí, člověk hledá
  // chybu — a když sedí, je to potvrzení.
  box.append(el('li', 'leg leg-soucet', [
    el('span', 'leg-kam', t('route.total', state.lang)),
    el('span', 'leg-km', formatDistance(data.totalDistanceM, state.units, state.lang)),
    el('span', 'leg-cas', kdy(data.arrivalMs, pasmo)),
  ]));
}

/**
 * Popisek varianty odjezdu.
 *
 * U „teď" posunem (Teď, +1 h, +2 h) — hodiny by se četly hůř než to, o kolik
 * počkat. U naplánovaného odjezdu naopak **hodinami**: „+1 h" od zítřejších
 * osmi nutí počítat, kdežto „09:00" se přečte rovnou.
 *
 * ⚠️ Den se připíše jen tehdy, když se liší od plánu. Čtyři tlačítka
 * „zítra 07:00, zítra 08:00…" by opakovala, co stojí v souhrnu, a nevešla by
 * se. Ale přes půlnoc den chybět nesmí — „23:30" by vypadalo jako večer téhož
 * dne (poučení z `when.js`: lhal ciferník).
 */
function popisVarianty(v, r) {
  if (!r?.odjezd?.planned) {
    return v.offsetMin === 0
      ? t('route.now', state.lang)
      : tf('route.later', { hours: Math.round(v.offsetMin / 60) }, state.lang);
  }
  return dayShift(v.departureMs, r.odjezd.ms, r.pasmo) === 0
    ? clock(v.departureMs, r.pasmo, state.lang)
    : kdy(v.departureMs, r.pasmo);
}

/** Krátký odznak k variantě: co na té cestě čeká. */
function odznakVarianty(summary) {
  if (summary.hazardCount) return tf('route.badgeHazard', { count: summary.hazardCount }, state.lang);
  if (summary.rainCount) return tf('route.badgeRain', { count: summary.rainCount }, state.lang);
  return t('route.badgeClear', state.lang);
}

function vykresliOdjezdy() {
  const r = state.routeResult;
  const varianty = r?.srovnani?.options || [];

  // Jedna varianta není srovnání. Přepínač o jednom tlačítku by jen zabíral
  // místo a předstíral volbu, která neexistuje.
  $('route-departures').hidden = varianty.length < 2;
  if (varianty.length < 2) return;

  fill($('route-departures'), varianty, (v) => {
    const b = el('button', 'departure', [
      el('span', 'dep-time', popisVarianty(v, r)),
      el('span', 'dep-badge', odznakVarianty(v.summary)),
    ]);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(v.offsetMin === r.posun));
    // Nejlepší varianta je označená i tehdy, když zrovna není vybraná —
    // jinak by rada nad přepínačem ukazovala někam, kde nic není vidět.
    if (r.srovnani.worthMoving && v.offsetMin === r.srovnani.best.offsetMin) {
      b.dataset.best = '1';
    }
    if (v.summary.hazardCount) b.dataset.hazard = '1';
    b.addEventListener('click', () => prepniOdjezd(v.offsetMin));
    return b;
  });
}

/**
 * Přepnutí odjezdu.
 *
 * ⚠️ Přepíná se CELÝ výsledek — souhrn, body i mapa. Kdyby se přepsal jen
 * seznam, ukazoval by souhrn nad ním čas příjezdu jiné varianty a nikdo by
 * si toho nevšiml.
 */
function prepniOdjezd(posun) {
  const r = state.routeResult;
  const varianta = r?.srovnani?.options.find((o) => o.offsetMin === posun);
  if (!varianta) return;

  vykresliTrasu({
    view: varianta,
    plan: varianta.plan || r.plan,
    trasa: r.trasa,
    srovnani: r.srovnani,
    mista: [{ timezone: r.pasmo }],
    useky: r.useky,
  });
}


function vykresliTrasu({ view, plan, trasa, srovnani, mista, useky, odjezd }) {
  const pasmo = mista[0]?.timezone || 'UTC';

  // Výsledek se drží celý, ať jde přepnout odjezd bez jediného dotazu ven.
  // Varianty jsou spočítané už teď — viz `vykresliOdjezdy()`.
  state.routeResult = {
    view, plan, trasa, srovnani, pasmo, useky: useky || state.routeResult?.useky,
    posun: view.offsetMin || 0,
    // ⚠️ Přepnutí varianty (`prepniOdjezd`) odjezd nepředává — plán se tím
    // nemění, mění se jen, kterou variantu z něj ukazujeme.
    odjezd: odjezd || state.routeResult?.odjezd,
  };
  const r = state.routeResult;
  vykresliOdjezdy();

  $('route-summary-card').hidden = false;
  // Trasa je spočítaná → formulář se sbalí a plochu dostane mapa. A s ním
  // i nabídka v hlavičce: kdo se dívá na cestu, hledání teď nepotřebuje.
  sbalFormularTrasy(true);
  nabidka(false);
  vykresliLegendu();
  renderRoutes();
  // 🚨 Kdy se jede, se píše, jakmile to není „teď" — naplánovaný odjezd
  // i vybraná varianta „+2 h". Bez toho by „příjezd zítra 09:12" nešlo
  // odlišit od cesty, která trvá přes noc.
  const neniTed = r.odjezd?.planned || (view.offsetMin || 0) !== 0;
  $('route-summary').textContent = neniTed
    ? tf('route.resultPlanned', {
      departure: kdy(view.departureMs, pasmo),
      distance: formatDistance(trasa.totalDistanceM, state.units, state.lang),
      arrival: kdy(plan.arrivalMs, pasmo),
    }, state.lang)
    : tf('route.result', {
      distance: formatDistance(trasa.totalDistanceM, state.units, state.lang),
      arrival: kdy(plan.arrivalMs, pasmo),
    }, state.lang);

  // ⚠️ Věty o nejistotě se PŘIDÁVAJÍ, nenahrazují souhrn. Odhadnutý čas
  // a část trasy za obzorem předpovědi jsou dvě různé věci a obojí musí být
  // vidět — mlčky vydávat odhad za jistotu je horší než ho neukázat.
  const dovetky = [];
  // 🚨 Propadlý plán se hlásí PRVNÍ. Formulář je v tu chvíli sbalený, takže
  // poznámka pod ním by zůstala neviděná — a appka by tiše počítala jiný čas,
  // než si uživatel zadal.
  if (r.odjezd?.expired) dovetky.push(t('route.departureExpired', state.lang));
  if (plan.estimated) dovetky.push(t('route.estimated', state.lang));
  if (plan.beyondForecast) dovetky.push(t('route.beyond', state.lang));
  if (view.summary.hazardCount) {
    dovetky.push(tp('route.hazards', view.summary.hazardCount, {}, state.lang));
  } else if (view.summary.rainCount) {
    dovetky.push(tp('route.rain', view.summary.rainCount, {}, state.lang));
  } else {
    dovetky.push(t('route.clear', state.lang));
  }
  $('route-summary').append(el('span', 'route-extra', dovetky.join(' ')));

  // 🚨 Co tam zastihneš, je celý smysl appky — souhrn to musí říct, ne jen
  // kolik je to kilometrů. Viz `arrivalSentence()`.
  const veta = arrivalSentence(view, kdy(plan.arrivalMs, pasmo), state.lang);
  const cil = $('route-arrival');
  cil.hidden = !veta;
  cil.textContent = veta;

  // Hláška k trase. ⚠️ Stojí POD údaji jako dovětek — kdyby zabrala místo
  // teploty nebo větru, byla by z appky legrace, ne nástroj. A u nebezpečí
  // mlčí, viz `quips.js`.
  const posledni = view.points[view.points.length - 1];
  const hlaska = routeQuip({
    hazard: view.summary.hazardCount > 0,
    // 🚨 Jev se musí pojmenovat — vtip, ze kterého se nedozvíš, co hrozí,
    // je jen vtip. Bere se ten nejzávažnější po trase.
    hazardWhat: view.summary.worst?.condition || '',
    rainCount: view.summary.rainCount,
    windKmh: Math.max(0, ...view.points.map((p) => p.windKmh || 0)),
    // ⚠️ Směr se bere od bodu, kde fouká nejvíc — o tom se mluví.
    windDirKey: view.points.reduce((a, p) => ((p.windKmh || 0) > (a?.windKmh || 0) ? p : a), null)?.windDirKey || "",
    tempC: posledni?.tempC ?? null,
    distanceM: trasa.totalDistanceM,
    arrivalHour: new Date(plan.arrivalMs).getHours(),
  }, state.lang);

  const zert = $('route-quip');
  zert.hidden = !hlaska;
  zert.textContent = hlaska;
  srovnejDlazdiciHlasek('route-quips');

  // Dovětek o okolí trasy se dotahuje zvlášť a nikoho nezdržuje.
  ukazOkoliTrasy(view, trasa.points);

  // Rada o posunu odjezdu se ukáže, JEN když má cenu (R8: `worthMoving`).
  // Rada bez užitku podkopává důvěru ve všechny ostatní.
  const rada = $('route-advice');
  // ♻️ `!== 0`, ne `> 0`: u naplánovaného odjezdu může vyjít líp i hodina dřív.
  const lepsi = srovnani.worthMoving && srovnani.best && srovnani.best.offsetMin !== 0;
  rada.hidden = !lepsi;
  if (lepsi) rada.textContent = departureAdvice(view.summary, srovnani.best.offsetMin, state.lang);

  vykresliUseky(useky, view.departureMs || Date.now(), pasmo);

  $('route-points-card').hidden = false;
  fill($('route-points'), view.points, (p) => {
    const li = document.createElement('li');
    li.className = 'route-point';
    if (p.hazard) li.dataset.hazard = '1';

    const cas = el('span', 'rp-time', kdy(p.etaMs, pasmo));
    // ⚠️ Nula je platná nadmořská výška (hladina moře), takže se testuje
    // konečnost, ne pravdivost. Jinak by pobřežní bod vypadal, jako by se
    // výška neznala.
    //
    // 🚨 Výška jde přes překlad a jednotky jako na meteostanici. Do 18. 9. 2026
    // tu bylo natvrdo „m n. m." — anglická appka tak psala česky a kdo měl
    // míle, dostal metry. Přišlo se na to až na snímcích do obchodu.
    const kmText = formatDistance(p.distanceM, state.units, state.lang);
    const km = el('span', 'rp-km', Number.isFinite(p.elevationM)
      ? `${kmText} · ${tf('now.elevation', { value: formatElevation(p.elevationM, state.units, state.lang) }, state.lang)}`
      : kmText);
    const ikona = el('span', 'rp-icon', p.icon);
    const popis = el('span', 'rp-cond', p.condition || '');
    const teplota = el('span', 'rp-temp', p.temp ?? '');

    // 🚨 Samotné srážky nestačí. Michal 26. 8. 2026: „mělo by to psát i vítr,
    // normální i pocitovou teplotu, protože třeba vítr fouká." Pro pilota je
    // náraz větru důležitější než déšť.
    //
    // ⚠️ Píše se jen to, co něco přidává: pocitovka když se liší od teploměru,
    // náraz když je citelně nad průměrem. Jinak by každý řádek nesl tatáž
    // čísla dvakrát a přestalo by se to číst.
    const detaily = [];
    let popisSmeru = '';
    if (p.known) {
      if (p.wind && p.wind !== '—') {
        // Celé slovo i tady. Řádek je delší, ale „12 km/h severovýchodní"
        // se dá přečíst; „12 km/h SV" se dá jen tušit.
        const smerem = p.windDirLong || (p.windDir !== '—' ? p.windDir : '');
        detaily.push(`${p.wind}${smerem ? ` ${smerem}` : ''}`);
        if (p.windDirLong) popisSmeru = p.windDirLong;
      }
      if (p.gustsMatter && p.gusts && p.gusts !== '—') {
        detaily.push(`${t('now.gusts', state.lang).toLowerCase()} ${p.gusts}`);
      }
      if (p.feelsDiffers && p.feels && p.feels !== '—') {
        detaily.push(`${t('now.feelsLike', state.lang).toLowerCase()} ${p.feels}`);
      }
      if (p.rain && p.precipProbText && p.precipProbText !== '—') {
        detaily.push(`${t('now.precipitation', state.lang).toLowerCase()} ${p.precipProbText}`);
      }
    }

    const text = [popis, km];
    if (detaily.length) {
      const radek = el('span', 'rp-detail', detaily.join(' · '));
      // Zkratka směru se vysvětlí i tady — bublinou a pro odečítač obrazovky.
      if (popisSmeru) radek.title = `${t('now.wind', state.lang)}: ${popisSmeru}`;
      text.push(radek);
    }
    if (p.gustsMatter) li.dataset.gusts = '1';

    li.append(cas, ikona, el('span', 'rp-text', text), teplota);
    return li;
  });

  // A totéž do mapy: čára trasy a body obarvené podle toho, co v nich čeká.
  state.routeTimeZone = pasmo;
  ukazMapuTrasy(trasaProMapu(view, trasa, pasmo));
}

/* ---------- drobné pomůcky nad DOM ---------- */

function el(tag, cls, content) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (Array.isArray(content)) node.append(...content);
  else if (content != null) node.textContent = content;
  return node;
}

function fill(parent, items, build) {
  parent.innerHTML = '';
  for (const item of items) parent.append(build(item));
}

/**
 * Pruh s upozorněním.
 *
 * ⚠️ `state.banner` je trvalé sdělení o stavu appky (třeba že se uložená
 * místa nedají měnit). Chvilkové hlášky ho smějí překrýt, ale `notice(null)`
 * ho vrátí — jinak by ho první načtení stanice smazalo a uživatel by se
 * o stavu appky dozvěděl jen na zlomek vteřiny při startu.
 */
function notice(text) {
  const n = $('notice');
  const msg = text || state.banner || '';
  n.textContent = msg;
  n.hidden = !msg;
}

function humanAge(seconds) {
  const min = Math.round(seconds / 60);
  return min < 60
    ? `${min} ${t('time.min', state.lang)}`
    : `${Math.round(min / 60)} ${t('time.hour', state.lang)}`;
}

/* ============================================================
   START
   ============================================================ */

/**
 * Místo zadané v odkazu: `?lat=50.08&lon=14.44&name=Praha`.
 *
 * Slouží ke sdílení („koukni, jaké je počasí tady") a zároveň se díky tomu
 * dá appka otevřít rovnou na konkrétním místě, aniž by se do ní muselo klikat.
 * Jazyk a jednotky jdou přebít stejně (`?lang=cs&units=imperial`).
 */
function placeFromUrl() {
  // Nesmysl se neukládá — mimo rozsah i nulový ostrov, viz `isUsablePoint()`.
  // ⚠️ Čte se sdílenou funkcí: předstih při startu (`start.js`) se musí
  // ptát na totéž místo, jinak by jeho odpověď appka nepřevzala.
  return placeFromSearch(location.search);
}

function init() {
  load();
  loadPlaces();

  const q = new URLSearchParams(location.search);
  const fromUrl = placeFromUrl();
  if (fromUrl) state.place = fromUrl;
  if (LANG_NAMES[q.get('lang')]) state.lang = q.get('lang');
  if (q.get('units') === 'imperial') state.units = defaultUnits('en-US');
  if (q.get('units') === 'metric') state.units = defaultUnits('cs-CZ');

  // ⚠️ `languages` I `language`. Množné číslo je seznam podle pořadí
  // preferencí, jednotné je hlavní volba — a nemusí v tom seznamu být:
  // některé prohlížeče `languages` nevyplní vůbec. Bez téhle zálohy by
  // appka spadla na angličtinu i tam, kde prohlížeč češtinu hlásí, jen
  // jiným polem. A jednotky se o řádek níž řídily `language` už dřív, takže
  // se to dvojí čtení mohlo i rozejít: mluvit anglicky a měřit metricky.
  if (!state.lang || !LANG_NAMES[state.lang]) {
    state.lang = detectLang([...(navigator.languages || []), navigator.language].filter(Boolean));
  }
  if (!state.units) state.units = defaultUnits(navigator.language || '');

  pouzijVzhled();
  pouzijPoradi();
  applyI18n();
  renderSaved();
  renderRoutes();

  // Poloha na pozadí — jen když už je povolená. Nikdo se kvůli řazení
  // nabídky neptá; viz `tichaPoloha()`.
  tichaPoloha();

  // 🚨 Řekni to hned, ne až při pokusu o zápis. Hvězdička je v tomhle režimu
  // vypnutá, takže žádné klepnutí nepřijde a hláška vázaná na zápis by se
  // nikdy nezobrazila. Stav je výjimečný, tak si pruh zaslouží.
  if (state.places.readOnly) {
    state.banner = t('places.readOnly', state.lang);
    notice(null);
  }

  $('search-input').addEventListener('input', (e) => onSearchInput(e.target.value));
  $('search-form').addEventListener('submit', (e) => e.preventDefault());
  $('btn-locate').addEventListener('click', locate);
  $('btn-save').addEventListener('click', toggleSave);
  $('btn-here').addEventListener('click', ukazTady);
  $('routes-toggle').addEventListener('click', () => prepniPanel('routes-toggle', 'routes-panel'));
  $('places-toggle').addEventListener('click', () => prepniPanel('places-toggle', 'places-panel'));

  // ⚠️ Rozbalený seznam se zavírá klepnutím vedle i Escapem. Panel, který
  // zůstane viset přes obsah, je horší než žádný.
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.saved-group')) zavriPanely();
  });
  // ⚠️ Escape zavírá po JEDNÉ vrstvě: nejdřív rozbalený seznam, teprve pak
  // celou nabídku. Kdyby zmizelo obojí naráz, přišel by člověk o víc, než
  // o co jedním klepnutím žádal.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.saved-panel:not([hidden])')) { zavriPanely(); return; }
    if (nabidkaOtevrena()) sbalNabidkuKObsahu();
  });

  // Po otočení telefonu nebo rozložení skládacího displeje se do řádku vejde
  // jiný počet štítků — musí se přepočítat, ne zůstat podle staré šířky.
  new ResizeObserver(() => {
    srovnejRadek('saved-routes-list');
    srovnejRadek('saved-list');
  }).observe($('saved'));
  $('btn-settings').addEventListener('click', openSettings);
  $('settings-close').addEventListener('click', () => $('settings-dialog').close());
  $('set-lang').addEventListener('change', (e) => zmenJazyk(e.target.value));
  $('set-theme').addEventListener('change', (e) => { state.theme = e.target.value; save(); pouzijVzhled(); });
  // ⚠️ Do stavu jen platná hodnota. Prázdná nabídka (nebo zápis z novější
  // verze) by jinak uložila `primary: ''` a domovská obrazovka by přestala
  // fungovat, aniž by se dalo poznat proč.
  $('set-primary').addEventListener('change', (e) => {
    state.primary = JE_OBRAZOVKA.includes(e.target.value) ? e.target.value : 'station';
    // Od téhle chvíle je to VLASTNÍ volba a přebije i budoucí změnu výchozí
    // hodnoty (`R30`).
    state.primaryManual = true;
    save();
    pouzijPoradi();
  });
  $('set-notify').addEventListener('change', (e) => zmenUpozorneni(e.target.value));
  $('set-storm').addEventListener('change', (e) => {
    state.bourky = e.target.value === 'on';
    save();
    zapisHlidani();
    vypisStavUpozorneni();
  });
  $('set-rain').addEventListener('change', (e) => {
    state.dest = e.target.value === 'on';
    save();
    zapisHlidani();
    vypisStavUpozorneni();
  });
  $('bg-status-settings').addEventListener('click', () => obalStav()?.otevriNastaveniAppky());

  // Ranní a večerní zpráva (R25).
  // 🚨 Povolení se žádá AŽ při zapnutí, stejně jako u výstrah: dialog,
  // o který si nikdo neřekl, se odklikne pryč a podruhé ho Android nenabídne.
  $('set-briefs').addEventListener('change', (e) => {
    const zapnuto = e.target.value === 'on';
    state.zpravy = { ...(state.zpravy || {}), zapnuto };
    if (zapnuto) {
      const most = obalZpravy();
      if (most && !most.majiPovoleni()) most.zadejOPovoleni();
    }
    save();
    zapisZpravy();
    vypisStavZprav();
    vypisStavNaPozadi();
  });
  for (const [id, klic, vychozi] of [
    ['set-brief-morning', 'rano', '06:30'],
    ['set-brief-evening', 'vecer', '20:00'],
  ]) {
    $(id).addEventListener('change', (e) => {
      // ⚠️ Prázdné pole se nebere: vymazaný čas by znamenal půlnoc, tedy
      // zprávu v době, kdy nikdo nic nečte. Vrátí se poslední platný.
      const hodnota = /^\d{1,2}:\d{2}$/.test(e.target.value) ? e.target.value : (state.zpravy?.[klic] || vychozi);
      e.target.value = hodnota;
      state.zpravy = { ...(state.zpravy || {}), [klic]: hodnota };
      save();
      zapisZpravy();
    });
  }
  for (const osa of Object.keys(JEDNOTKY)) {
    $(`set-${osa}`).addEventListener('change', (e) => zmenJednotku(osa, e.target.value));
  }
  $('tab-station').addEventListener('click', () => prepniObrazovku('station'));
  $('tab-route').addEventListener('click', () => prepniObrazovku('route'));
  $('btn-stats').addEventListener('click', prepniStatistiky);
  $('btn-location').addEventListener('click', povolPolohuZNastaveni);
  window.addEventListener('meteotrace:poloha', poZmenePovoleniPolohy);
  // ⚠️ Obal zvoní touhle událostí při KAŽDÉM návratu do appky — typicky
  // z nastavení telefonu, kde se právě přepnula baterie nebo upozornění.
  window.addEventListener('meteotrace:poloha', () => { vypisStavUpozorneni(); vypisStavNaPozadi(); });

  // Značka rozbaluje a sbaluje nabídku.
  $('btn-menu').addEventListener('click', () => {
    // Výzva šipkou splnila úkol — kdo na ni jednou klepl, ví, že je to
    // tlačítko. Značka se NEUKLÁDÁ: po příštím spuštění appky se šipka
    // ozve znovu (Michal 31. 8. 2026: „při spuštění appky a pak co třeba
    // 10 sekund").
    document.documentElement.dataset.nabidkaZnama = '1';
    nabidka(!nabidkaOtevrena());
  });
  // ⚠️ Klepnutí mimo hlavičku nabídku sbalí — je to nabídka, ne druhá půlka
  // obrazovky. Ale JEN když je pod ní co ukazovat: na prázdné obrazovce by
  // se sbalila a nezůstalo by nic, čím začít.
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.top') && nabidkaOtevrena()) sbalNabidkuKObsahu();
  });
  zapojPotazeni();
  zapojZavirani();
  $('route-go').addEventListener('click', loadRoute);
  // Klepnutí na sbalený řádek vrátí formulář. ⚠️ Zaostří se rovnou pole
  // startu — kdo formulář otvírá, chce něco změnit, ne se na něj dívat.
  $('route-collapsed').addEventListener('click', () => {
    sbalFormularTrasy(false);
    $('route-from').focus();
  });
  $('route-add-via').addEventListener('click', () => {
    // Nový mezibod je zatím prázdný — vyplní ho výběr z nabídky nebo
    // klepnutí do mapy.
    state.route.via.push(null);
    vykresliMezibody();
    // ⚠️ Přidáním prázdného pole se MĚNÍ, co udělá klepnutí do mapy (nově
    // vyplní mezibod, ne cíl). Nápověda pod mapou to musí říct hned —
    // jinak by se o té možnosti nikdo nedozvěděl.
    vypisNapoveduMapy();
    $(`route-via-${state.route.via.length - 1}`)?.focus();
  });
  $('btn-save-route').addEventListener('click', toggleSaveRoute);
  $('route-swap').addEventListener('click', () => {
    // Prohození musí přehodit i text v polích, ne jen data — jinak by pole
    // ukazovala něco jiného, než co se spočítá.
    const { from, to } = state.route;
    state.route.from = to;
    state.route.to = from;
    // ⚠️ Cesta zpátky vede přes tytéž zastávky, ale v opačném pořadí.
    state.route.via.reverse();
    vykresliMezibody();
    const a1 = $('route-from');
    const b1 = $('route-to');
    [a1.value, b1.value] = [b1.value, a1.value];
    skryjVysledekTrasy();
  });
  $('route-speed').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    // Nesmyslná rychlost se nedosazuje mlčky: pole si drží, co uživatel napsal,
    // a výpočet se prostě nespustí (straightRoute vrátí null → hláška).
    state.route.rychlostKmh = Number.isFinite(v) && v > 0 ? v : 0;
    skryjVysledekTrasy();
  });
  vykresliRychlost();
  $('route-dep-now').addEventListener('click', () => {
    if (state.route.odjezdMs !== null) zmenOdjezd(null);
  });
  $('route-dep-plan').addEventListener('click', () => {
    if (!Number.isFinite(state.route.odjezdMs)) zmenOdjezd(defaultPlanned(Date.now()));
    const vstup = $('route-dep-at');
    vstup.focus();
    // Rovnou otevřít kalendář, ať není potřeba druhé klepnutí. ⚠️ Ne každý
    // prohlížeč `showPicker` má a bez gesta uživatele vyhodí výjimku —
    // pole je pak aspoň zaostřené.
    try { vstup.showPicker?.(); } catch { /* zůstane zaostřené */ }
  });
  $('route-dep-at').addEventListener('change', (e) => {
    const ms = fromInputValue(e.target.value);
    // 🚨 Neúplná hodnota NENÍ „teď". Na počítači se datum píše po kouscích
    // a smazaná hodina dá na chvíli prázdné pole — kdyby to přepnulo na
    // „Teď", pole by zmizelo uživateli pod rukama. Zpátky na „Teď" se jde
    // tlačítkem; rozepsaná hodnota se při opuštění pole vrátí (`blur`).
    if (ms === null) return;
    const { ms: srovnany, reason } = clampPlanned(ms, Date.now());
    const proc = reason === 'past'
      ? t('route.departurePast', state.lang)
      : reason === 'tooFar'
        ? tf('route.departureTooFar', { days: MAX_AHEAD_DAYS }, state.lang)
        : null;
    if (srovnany === state.route.odjezdMs && !proc) return;
    zmenOdjezd(srovnany, proc);
  });
  $('route-dep-at').addEventListener('blur', vykresliVolbuOdjezdu);
  vykresliVolbuOdjezdu();
  $('route-legenda-toggle').addEventListener('click', () => {
    rozklepLegendu($('route-legenda-obsah').hidden);
  });
  $('route-from-locate').addEventListener('click', polohaDoTrasy);
  pripojVyber('route-from', 'route-from-results', 'from');
  pripojVyber('route-to', 'route-to-results', 'to');
  vykresliZpusoby();
  vykresliMezibody();
  zapniHodnoceni();
  // Obal si nastavení zpráv sám nepamatuje napříč přeinstalováním —
  // web mu ho po startu připomene (R25).
  zapisZpravy();
  zapisWidget();
  poZmeneCest();
  $('btn-donate').addEventListener('click', openDonate);
  $('play-cta-close').addEventListener('click', zavriPozvanku);
  $('btn-donate-top').addEventListener('click', openDonate);
  // 🚨 Zkopírování MUSÍ dát vědět, že se povedlo. Schránka je neviditelná:
  // tlačítko, které mlčí, se od nefunkčního nedá odlišit — a člověk pak
  // vloží do poznámky to, co měl ve schránce předtím.
  $('donate-note-copy').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(paymentNote());
      btn.textContent = t('donate.copied', state.lang);
    } catch {
      // Bez povolení ke schránce (starší WebView, odepřené právo) se text
      // aspoň označí, ať stačí jedno dlouhé stisknutí.
      btn.textContent = t('donate.copyFailed', state.lang);
      const r = document.createRange();
      r.selectNodeContents($('donate-note'));
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
    setTimeout(() => { btn.textContent = t('donate.copy', state.lang); }, 2500);
  });
  $('donate-close').addEventListener('click', () => $('donate-dialog').close());
  $('btn-offline').addEventListener('click', nabidniStazeni);
  // Vlastní částka: prázdné pole neznamená chybu, ale „bez částky" —
  // QR bez ní je platný a banka se zeptá sama.
  $('donate-custom').addEventListener('input', (e) => {
    darCastka = normalizeAmount(e.target.value);
    vykresliDar();
  });
  $('places-close').addEventListener('click', () => $('places-dialog').close());
  // Rozepsané jméno se má uložit i tehdy, když se dialog zavře klávesou Esc
  // nebo klepnutím vedle — jinak by práce zmizela bez varování.
  $('places-dialog').addEventListener('close', () => {
    const otevrene = document.activeElement;
    if (otevrene && otevrene.classList?.contains('manage-name')) otevrene.blur();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.top')) hideResults();
  });

  // Návrat do appky = data můžou být stará. Vyžádat čerstvá, ale jen když
  // je co ukazovat — jinak by se zbytečně střílelo do prázdna.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.place) loadStation();
  });

  if (state.place) loadStation();

  // Zadaná trasa se vrátí do polí — stav bez textu by vypadal prázdný,
  // i když se s ním počítá.
  if (state.route.from) $('route-from').value = state.route.from.name || '';
  if (state.route.to) $('route-to').value = state.route.to.name || '';
  vykresliMezibody();
  vykresliZpusoby();
  renderRoutes();

  // 🚨 NASTAVENÍ PLATÍ. Kdo si zvolil domovskou obrazovku „Trasa", dostane
  // trasu — tečka.
  //
  // ♻️ Nahrazuje pravidlo z 29. 8. 2026, které mělo výjimku: *„když se otevírá
  // trasa a není z čeho ji počítat, ale uložené místo existuje, ukáže se
  // rovnou počasí."* Vypadalo laskavě, ale tiše přebíjelo výslovnou volbu —
  // a protože se rozepsaná trasa navíc neukládala, spustilo se to po KAŽDÉM
  // obnovení stránky. Michal 31. 8. 2026: *„když dám refresh, hodí mě to zpět
  // na místo, i když mám zvolenou výchozí trasu."*
  //
  // ⚠️ Prázdný formulář na startu není chyba: je to obrazovka, o kterou si
  // člověk řekl v nastavení. A po téhle opravě bývá vyplněný, protože se
  // zadání pamatuje.
  //
  // 🚨 ALE OBNOVENÍ STRÁNKY NENÍ SPUŠTĚNÍ APPKY. Kdo potáhne dolů (nebo dá
  // refresh) nad trasou, má zůstat u trasy — a nad místem u místa. Do
  // 24. 9. 2026 ho to pokaždé přehodilo na domovskou obrazovku, protože
  // `init()` neznal rozdíl mezi „appka startuje" a „táž appka se načetla
  // znovu". Michal: *„pokud potáhneš/refreshneš palcem na trase, nemělo by
  // ti tam skočit místo."*
  //
  // ⚠️ Proto `sessionStorage`, ne `localStorage`: sezení skončí se zavřením
  // appky, takže PŘÍŠTÍ spuštění zase začne domovskou obrazovkou. Ta volba
  // z nastavení tím zůstává v platnosti (`R24`, `R30`).
  // 🚨 Zjistit PŘED přepnutím: `prepniObrazovku()` si obrazovku do sezení
  // rovnou zapíše, takže potom už nejde poznat, jestli appka startuje.
  const pokracujeSezeni = !!obrazovkaZeSezeni();
  prepniObrazovku(obrazovkaPoObnoveni());

  // Domovská obrazovka „Tady" (`R31`): při spuštění se rovnou zjistí poloha.
  // ⚠️ Jen při spuštění, ne po obnovení stránky — jinak by refresh přepsal
  // místo, které si člověk mezitím vybral.
  if (state.primary === 'here' && !pokracujeSezeni) ukazTady();

  // Uvítání až úplně nakonec, kdy je appka pod ním hotová. Kdyby se
  // spustilo dřív, ukázaly by poslední dva kroky rozestavěnou obrazovku.
  zapojUvitani();
  mozneUvitani();
  zapniPozvanku();
}

/* ============================================================
   UVÍTÁNÍ PŘI PRVNÍM SPUŠTĚNÍ

   Čtyři kroky: domov → oblíbený cíl → ukázka meteostanice → ukázka trasy.
   Po nich má appka uložený domov, cíl i trasu — není prázdná, a to je ten
   hlavní důvod, proč uvítání vůbec je.

   ⚠️ Rozhodování (komu se ukáže, kolik má kroků) je v `lib/onboarding.js`
   a má samotest. Tady je jen kreslení a dotazy.
   ============================================================ */

let uvitani = null;
let hlidacKroku = 0;
const uvitaniVyber = { domov: null, cil: null };

/** Spustí uvítání, pokud na něj tenhle člověk má nárok. */
function mozneUvitani() {
  // 🚨 `?onboarding=1` uvítání vynutí, ať se dá vyzkoušet bez mazání dat.
  // Michal 30. 8. 2026 smazal data v prohlížeči a uvítání stejně nenaskočilo:
  // příznak `onboardingHotovo` sice zmizel, ale ZŮSTALO ULOŽENÉ MÍSTO —
  // a `maSeSpustit()` se schválně dívá na obojí. Vyčistit obě položky
  // ručně je otrava, na kterou se přijde až po deseti minutách hledání.
  //
  // ⚠️ Vynucení NEMAŽE data. Kdo si to pustí s plnou appkou, jen si uvítání
  // prohlédne; vybraná místa se do uložených přidají, nic se neztratí.
  const vynuceno = new URLSearchParams(location.search).get('onboarding') === '1';

  if (!vynuceno
      && !maSeSpustit({ hotovo: state.onboardingHotovo, pocetMist: state.places.places.length })) {
    return false;
  }
  uvitani = createOnboarding({ maCil: false });
  vykresliUvitani();
  return true;
}

/**
 * Zavře uvítání a zapamatuje si to.
 *
 * 🚨 Příznak se ukládá VŽDYCKY, i při přeskočení. Kdo uvítání odmítl, ho
 * nechce dostat znovu při příštím spuštění — z pomůcky pro nováčky by se
 * stala otrava, která se nedá vypnout.
 */
function ukonciUvitani() {
  uvitani?.ukonci();
  $('uvitani').hidden = true;
  $('uvitani-pruh').hidden = true;
  state.onboardingHotovo = true;
  save();
  zapniPozvanku();
}

/** Vykreslí právě aktuální krok. */
function vykresliUvitani() {
  const krok = uvitani?.krok;
  if (!krok) { ukonciUvitani(); return; }

  // Poslední dva kroky se dívají na ŽIVOU APPKU, takže se překryv sundá
  // a zbude jen proužek dole.
  if (krok.zivaAppka) {
    $('uvitani').hidden = true;
    $('uvitani-pruh').hidden = false;
    ukazZivyKrok(krok);
    return;
  }

  $('uvitani-pruh').hidden = true;
  $('uvitani').hidden = false;

  // Značka jen na prvním kroku — je to jediné místo, kde se má appka
  // představit. Na dalších by jen ubírala místo textu.
  $('uvitani-znacka').hidden = krok.klic !== 'domov';

  const { kolikaty, celkem } = uvitani.poradi;
  $('uvitani-nadpis').textContent = t(`onboarding.${krok.text}Title`, state.lang);
  $('uvitani-text').textContent = t(`onboarding.${krok.text}Text`, state.lang);
  $('uvitani-popisek').textContent = t(`onboarding.${krok.text}Label`, state.lang);
  $('uvitani-input').placeholder = t(`onboarding.${krok.text}Label`, state.lang);
  $('uvitani-hledani').hidden = !krok.potrebujeVyber;
  $('uvitani-zpet').hidden = kolikaty === 1;

  // Tečky pořadí. ⚠️ Počet se mění za běhu: kdo přeskočí cíl, má o krok míň.
  const tecky = $('uvitani-tecky');
  tecky.replaceChildren();
  for (let i = 1; i <= celkem; i += 1) {
    const b = document.createElement('i');
    if (i === kolikaty) b.className = 'je';
    tecky.append(b);
  }

  // Vybrané místo tohohle kroku, ať je po návratu vidět, co už je hotové.
  const vybrano = krok.klic === 'domov' ? uvitaniVyber.domov : uvitaniVyber.cil;
  $('uvitani-vybrano').hidden = !vybrano;
  $('uvitani-vybrano').textContent = vybrano ? `★ ${vybrano.name}` : '';
  $('uvitani-input').value = '';

  // 🚨 Krok s cílem jde přeskočit ZVLÁŠŤ. Spousta lidí chce meteostanici pro
  // jedno místo a trasy je nezajímají; nutit je k výběru cíle by znamenalo,
  // že si vymyslí nesmysl, jen aby se dostali dál.
  const dal = $('uvitani-dal');
  dal.textContent = (krok.lzePreskocit && !vybrano)
    ? t('onboarding.goalSkip', state.lang)
    : t('onboarding.next', state.lang);
  // Bez domova nemá uvítání co ukázat — jediné místo, kde se nedá jít dál.
  dal.disabled = krok.klic === 'domov' && !vybrano;
}

/**
 * Kroky nad živou appkou.
 *
 * ⚠️ Nikdy se tu NEČEKÁ NA SÍŤ. Kdyby se proužek ukázal až po načtení
 * počasí, vypadalo by uvítání v metru jako zaseknuté — a je to první dojem,
 * který se neopakuje. Chybějící spojení hlásí `loadStation` vlastní hláškou;
 * uvítání jede dál.
 */
function ukazZivyKrok(krok) {
  $('uvitani-pruh-dal').textContent = uvitani.poradi.kolikaty === uvitani.poradi.celkem
    ? t('onboarding.done', state.lang)
    : t('onboarding.next', state.lang);

  if (krok.klic === 'misto') {
    $('uvitani-pruh-nadpis').textContent = t('onboarding.placeTitle', state.lang);
    $('uvitani-pruh-text').textContent = tf('onboarding.placeText',
      { place: uvitaniVyber.domov?.name || '' }, state.lang);
    prepniObrazovku('station');
    // Data se natáhla už při výběru domova. Když tam ale ještě nejsou —
    // pomalá síť, nebo se to nepovedlo —, zkusí se to znovu a proužek
    // mezitím řekne proč. 🚨 Prázdná obrazovka bez vysvětlení je ten
    // nejhorší možný první dojem: vypadá jako rozbitá appka.
    hlidejPrazdnyKrok();
    return;
  }

  $('uvitani-pruh-nadpis').textContent = t('onboarding.routeTitle', state.lang);
  $('uvitani-pruh-text').textContent = tf('onboarding.routeText', {
    from: uvitaniVyber.domov?.name || '',
    to: uvitaniVyber.cil?.name || '',
  }, state.lang);
  prepniObrazovku('route');
  // ⚠️ Trasa se počítá JEDNOU. Bez téhle podmínky by každý nový uživatel
  // spálil dva dotazy z kvóty ORS místo jednoho (`R4`).
  if (!state.routeResult) loadRoute();

  // 🚨 A TRASA SE ROVNOU ULOŽÍ. Michal 30. 8. 2026: *„při tom onboardingu
  // už mu tu první trasu ulož! nezobrazují se totiž vůbec po onboardingu
  // po rozklepnutí horní lišty — Moje trasy."*
  //
  // Byla to vada, ne opomenutí návrhu: uvítání ukládalo obě MÍSTA, ale
  // trasu z nich ne — takže appka po uvítání tvrdila, že žádnou trasu
  // nemám, přestože jsem si ji v něm právě prošel. Celý smysl uvítání je,
  // že po něm appka NENÍ prázdná.
  //
  // ⚠️ Přes `toggleSaveRoute` schválně: kdyby se ukládalo vlastní cestou,
  // rozešlo by se to s hvězdičkou u souhrnu — a jednou by trasa byla
  // uložená, ale hvězdička prázdná. `najdiUlozenouTrasu()` navíc hlídá,
  // aby se tatáž trasa neuložila dvakrát.
  if (!najdiUlozenouTrasu()) toggleSaveRoute();
}

/**
 * Hlídá, aby živý krok uvítání nezůstal prázdný.
 *
 * 🚨 Michal 29. 8. 2026: *„proč je 3. stránka onboardingu prázdná bez dat?
 * … nemůže to být prázdné."* Prvotní příčinou bylo chybějící `loadStation()`
 * (opraveno u výběru domova), ale i tak se to může stát — pomalá síť,
 * výpadek, metro. A prázdná obrazovka s proužkem „tohle je tvoje
 * meteostanice" je nejhorší možný první dojem: vypadá jako rozbitá appka.
 *
 * ⚠️ Dívá se na SKUTEČNÝ OBSAH, ne na to, jestli dotaz doběhl. Odpověď může
 * dorazit a stejně z ní nic nevykreslit (poškozená data); jediné, co se
 * počítá, je jestli na obrazovce něco je.
 *
 * ⚠️ Kontroluje se dvakrát s odstupem, ne jednou. Hned po přepnutí ještě
 * běží první dotaz a hlásit „není spojení" v tu chvíli by byla nepravda.
 */
function hlidejPrazdnyKrok() {
  clearTimeout(hlidacKroku);

  const prazdno = () => !$('now-temp')?.textContent?.trim();

  const zkontroluj = (posledni) => {
    if (!uvitani?.krok?.zivaAppka || !prazdno()) return;

    if (!posledni) {
      // Ještě jednou to zkusit — mezitím může doběhnout první dotaz.
      if (state.place) loadStation();
      hlidacKroku = setTimeout(() => zkontroluj(true), 4000);
      return;
    }

    // Pořád nic. Řekne se to nahlas a uvítání jede dál — appka je
    // nastavená tak jako tak, jen se do ní zatím nedostala data.
    $('uvitani-pruh-text').textContent = t('onboarding.offline', state.lang);

    // 🚨 A do dlaždic se dají POMLČKY. Michal: „nemůže to být prázdné."
    // Prázdná mřížka vypadá jako appka, která se nedopočítala; mřížka
    // s pomlčkami ukazuje, co všechno tu bude, a přiznává, že to teď nemá.
    //
    // ⚠️ Pomlčka, ne nula a ne vymyšlené číslo. Údaj, který si appka
    // vycucá, je horší než chybějící — tomu se aspoň nedá uvěřit.
    $('place-name').textContent = state.place?.name || '';
    for (const id of ['now-temp', 'now-cond', 'now-feels', 'd-wind', 'd-gusts',
      'd-humidity', 'd-precip', 'd-cloud', 'd-uv', 'd-sunrise', 'd-sunset',
      'd-moon', 'd-pressure']) {
      const e = $(id);
      if (e && !e.textContent.trim()) e.textContent = '—';
    }
    $('station').hidden = false;
    $('splash').hidden = true;
  };

  hlidacKroku = setTimeout(() => zkontroluj(false), 2500);
}

/** Zapíše vybrané místo do kroku a rovnou ho uloží mezi oblíbená. */
function uvitaniVyberMisto(misto) {
  const krok = uvitani?.krok;
  if (!krok || !misto) return;

  if (krok.klic === 'domov') {
    uvitaniVyber.domov = misto;
    state.place = misto;
    state.route.from = misto;
    $('route-from').value = misto.name;
    // 🚨 A HNED SE NAČTOU DATA. Bez tohohle volání jen zůstalo nastavené
    // místo a třetí krok odkryl PRÁZDNOU obrazovku — Michal 29. 8. 2026.
    // Nastavit `state.place` totiž neznamená mít co ukázat.
    //
    // ⚠️ Načítá se teď, ne až ve třetím kroku: mezitím si člověk vybírá
    // cíl, takže se to schová do času, který by stejně proseděl čekáním.
    loadStation();
  } else {
    uvitaniVyber.cil = misto;
    state.route.to = misto;
    $('route-to').value = misto.name;
    uvitani.nastavCil(true);
  }

  // 🚨 Ukládá se HNED, ne až na konci. Kdo uvítání opustí uprostřed, nesmí
  // přijít o to, co už zadal — jinak by ho příští spuštění vítalo s prázdnou
  // appkou a jeho práce by přišla vniveč.
  //
  // ⚠️ `savePlace` vrací OBÁLKU `{store, place, changed, full}`, ne rovnou
  // úložiště. Napoprvé jsem si do `state.places` přiřadil celou obálku —
  // seznam míst se tím rozbil („store.places is not iterable") a výběr
  // v uvítání tiše nefungoval: klik prošel, ale nic se nezapsalo.
  const ulozeno = savePlace(state.places, misto, Date.now());
  state.places = ulozeno.store;
  persistPlaces();
  renderSaved();
  save();

  vykresliUvitani();
}

/**
 * Hledání uvnitř uvítání.
 *
 * ⚠️ Vlastní pole, ne to z hlavičky. Hlavička je pod překryvem schovaná
 * a sdílet jedno pole mezi dvěma obrazovkami by znamenalo, že si vzájemně
 * mažou rozepsaný text.
 */
function zapojUvitaniHledani() {
  const input = $('uvitani-input');
  const results = $('uvitani-vysledky');
  let timer = 0;

  const skryj = () => { results.hidden = true; results.replaceChildren(); };

  const ukaz = (list) => {
    results.hidden = false;
    const radky = list.length ? list : [{ zprava: t('search.noResults', state.lang) }];
    fill(results, radky, (r) => {
      const li = document.createElement('li');
      if (r.zprava) { li.className = 'empty'; li.textContent = r.zprava; return li; }
      const btn = el('button', '', [
        el('span', 'r-name', r.name),
        el('span', 'r-meta', placeMeta(r)),
      ]);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        skryj();
        uvitaniVyberMisto({ name: r.name, country: r.country, lat: r.latitude, lon: r.longitude });
      });
      li.append(btn);
      return li;
    });
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) { skryj(); return; }
    timer = setTimeout(async () => {
      try {
        const { data } = await requests.run('uvitani-hledani', (signal) =>
          apiGet('geocode', { name: q, count: 6, language: state.lang, ...odkudSeDivam() }, { signal }));
        ukaz(data?.results || []);
      } catch (e) {
        // ⚠️ I neúspěch musí něco říct. Prázdná nabídka po napsání textu
        // vypadá jako „takové místo neexistuje", což je něco jiného než
        // „zrovna není spojení".
        if (!requests.isAbort(e)) ukaz([]);
      }
    }, 280);
  });

  input.addEventListener('blur', () => setTimeout(skryj, 150));
}

/** Obsluha tlačítek uvítání. Volá se jednou při startu. */
function zapojUvitani() {
  zapojUvitaniHledani();
  $('uvitani-skip').addEventListener('click', ukonciUvitani);
  $('uvitani-zpet').addEventListener('click', () => { uvitani?.zpet(); vykresliUvitani(); });
  $('uvitani-dal').addEventListener('click', () => { uvitani?.dalsi(); vykresliUvitani(); });
  $('uvitani-pruh-dal').addEventListener('click', () => { uvitani?.dalsi(); vykresliUvitani(); });

  // ⌖ Poloha jako DRUHÁ možnost. Používá tutéž cestu jako tlačítko
  // v hlavičce, takže se chová stejně — včetně toho, co dělá při odmítnutí.
  /**
   * 🚨 NEZDAR SE MUSÍ ŘÍCT. Do 31. 8. 2026 tenhle posluchač na všechny tři
   * způsoby nezdaru (chybějící geolokace, odepřené povolení, poloha „0, 0")
   * odpovídal MLČENÍM — klepnutí na ⌖ prostě neudělalo nic. Od rozbitého
   * tlačítka se to nedá odlišit, a je to zrovna první obrazovka appky.
   * ⚠️ `notice()` se sem nehodí: hlavička je pod překryvem uvítání. Hláška
   * jde do `#uvitani-poznamka` — prázdné místo, které pro ni v uvítání už
   * bylo připravené.
   */
  const uvitaniPoznamka = (text) => {
    const p = $('uvitani-poznamka');
    if (!p) return;
    p.textContent = text || '';
    p.hidden = !text;
  };

  $('uvitani-locate').addEventListener('click', () => {
    if (!navigator.geolocation) { uvitaniPoznamka(t('search.locationFailed', state.lang)); return; }
    uvitaniPoznamka(t('search.searching', state.lang));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const bod = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        // „0, 0" není poloha, ale „nevím" — domov v Guinejském zálivu by se
        // uložil natrvalo a příště by appka startovala tam.
        if (!isUsablePoint(bod)) { uvitaniPoznamka(t('search.locationFailed', state.lang)); return; }
        uvitaniPoznamka(null);
        zapamatujPolohu(bod);
        uvitaniVyberMisto({
          name: `${bod.lat.toFixed(2)}, ${bod.lon.toFixed(2)}`, ...bod,
        });
        // Jméno místa se doplní, až dorazí — čekat na něj by uvítání
        // zdrželo kvůli kosmetice.
        jmenoBodu(bod, 'uvitani-jmeno').then((jmeno) => {
          if (!jmeno || !uvitaniVyber.domov) return;
          uvitaniVyber.domov.name = jmeno;
          state.place = { ...uvitaniVyber.domov };
          $('uvitani-vybrano').textContent = `★ ${jmeno}`;
        }).catch(() => {});
      },
      () => uvitaniPoznamka(t('search.locationFailed', state.lang)),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
    );
  });
}


/**
 * Service worker — jen na webu.
 *
 * 🚨 V androidím obalu se NEREGISTRUJE. Assety tam servíruje
 * `WebViewAssetLoader` z balíčku appky a service worker s vlastní cache by
 * po aktualizaci APK pouštěl staré soubory. Poučení z Gulpky, kde to stálo
 * večer hledání (viz architektura, kap. 5).
 *
 * ⚠️ Registruje se až po `load`: dřív by soupeřil o síť s prvním počasím,
 * které uživatel doopravdy chce vidět.
 */
function zapojServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.hostname === 'appassets.androidplatform.net') return;   // WebView
  if (location.protocol === 'file:') return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => {
      // Nevadí — appka funguje dál, jen se nedá otevřít offline.
      console.warn('[MeteoTrace] service worker se nezaregistroval:', e.message);
    });
  });
}

zapojServiceWorker();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
