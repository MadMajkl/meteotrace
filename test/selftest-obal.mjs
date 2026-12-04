/**
 * Samotest obalu: appka nesmí spoléhat na to, že sedí v kořeni domény.
 *
 * 🚨 VZNIKLO Z VADY, KTEROU NAŠEL AŽ TELEFON. Michal 28. 8. 2026:
 * *„APK nezobrazuje mapu, píše, že se nepodařilo načíst."*
 *
 * Ve webu appka běží na `http://localhost:8099/`, takže `/fonts/…` je správně.
 * V obalu pro Android ale sedí na `https://appassets.androidplatform.net/
 * assets/www/index.html` — a tam `/fonts/…` míří MIMO ni, protože nativní
 * obsluha zná jen `/assets/`. Prohlížeč o tom nic neřekne, jen se nenačte
 * podklad a appka napíše, že se mapu nepodařilo načíst.
 *
 * ⚠️ Výjimka je jediná: `/api/…` musí zůstat od kořene. Nativní vrstva
 * poznává dotazy na data právě podle téhle cesty (`ApiPipe`), takže kdyby
 * byla relativní, přestala by appka v obalu vidět data.
 *
 * Spuštění:  npm run selftest:logic
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

import { buildStyle, fontsUrlFrom, PISMA_VYCHOZI } from '../web/lib/map-style.js';
import { tilesUrl, VYCHOZI_DLAZDICE } from '../web/lib/tiles-config.js';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');

/** Složky, které nejsou náš kód (cizí knihovny, data, obrázky). */
const NEPROCHAZET = ['vendor', 'fonts', 'icons', 'data'];

/**
 * Najde absolutní cesty v řetězcích zdrojáku — a jen v nich.
 *
 * ⚠️ Prostý `grep` tu nestačí: v komentářích se cesty zmiňují („`/fonts/…`")
 * a v adresách je `//` jako v `https://`. Proto se prochází znak po znaku
 * a hlídá se, jestli jsme v řetězci, nebo v komentáři.
 */
export function absolutniCesty(zdroj) {
  const nalezy = [];
  let i = 0;
  let radek = 1;
  const je = (s) => zdroj.startsWith(s, i);

  while (i < zdroj.length) {
    const z = zdroj[i];
    if (z === '\n') { radek++; i++; continue; }

    if (je('//')) { while (i < zdroj.length && zdroj[i] !== '\n') i++; continue; }
    if (je('/*')) {
      i += 2;
      while (i < zdroj.length && !je('*/')) { if (zdroj[i] === '\n') radek++; i++; }
      i += 2;
      continue;
    }

    if (z === '"' || z === "'" || z === '`') {
      const konec = z;
      const zacatek = i + 1;
      const zacatekRadku = radek;
      i++;
      while (i < zdroj.length && zdroj[i] !== konec) {
        if (zdroj[i] === '\\') i++;
        else if (zdroj[i] === '\n') radek++;
        i++;
      }
      const obsah = zdroj.slice(zacatek, i);
      i++;
      if (/^\/[a-zA-Z]/.test(obsah)) nalezy.push({ cesta: obsah, radek: zacatekRadku });
      continue;
    }

    i++;
  }
  return nalezy;
}

function zdrojaky(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!NEPROCHAZET.includes(e.name)) zdrojaky(join(dir, e.name), out);
    } else if (e.name.endsWith('.js')) {
      out.push(join(dir, e.name));
    }
  }
  return out;
}

test('🚨 ve webu nesmí být absolutní cesta jinam než na /api/', () => {
  const hrichy = [];
  for (const soubor of zdrojaky(WEB)) {
    const kratce = relative(WEB, soubor).split(sep).join('/');
    for (const n of absolutniCesty(readFileSync(soubor, 'utf8'))) {
      if (n.cesta.startsWith('/api/')) continue;
      hrichy.push(`${kratce}:${n.radek}  ${n.cesta}`);
    }
  }
  assert.deepEqual(hrichy, [], `Cesty od kořene by v obalu (…/assets/www/) minuly appku:\n${hrichy.join('\n')}`);
});

test('🚨 písma se hledají vedle appky, ne v kořeni', () => {
  const styl = buildStyle({ tilesUrl: 'https://x/cz.pmtiles' });
  assert.ok(!styl.glyphs.startsWith('/'), `glyphs: ${styl.glyphs}`);
  assert.match(styl.glyphs, /\{fontstack\}\/\{range\}\.pbf$/);
});

test('🚨 složené závorky se nesmí zakódovat', () => {
  // `new URL()` by z `{fontstack}` udělalo `%7Bfontstack%7D` a MapLibre by
  // v šabloně neměl co nahradit — mapa by zůstala bez popisků a bez chyby.
  const base = 'https://appassets.androidplatform.net/assets/www/index.html';
  const styl = buildStyle({ tilesUrl: 'https://x/cz.pmtiles', fontsUrl: fontsUrlFrom(base) });
  assert.ok(!styl.glyphs.includes('%7B'), styl.glyphs);
  assert.equal(
    styl.glyphs,
    'https://appassets.androidplatform.net/assets/www/fonts/{fontstack}/{range}.pbf',
  );
});

test('bez adresy stránky zůstane cesta relativní', () => {
  assert.equal(fontsUrlFrom(undefined), PISMA_VYCHOZI);
  assert.equal(PISMA_VYCHOZI.startsWith('/'), false);
});

test('🚨 výchozí adresa podkladu je taky relativní', () => {
  assert.equal(VYCHOZI_DLAZDICE.startsWith('/'), false);
  // A v prohlížeči se stejně dopočítá na úplnou — knihovna relativní nebere.
  assert.equal(
    tilesUrl('https://appassets.androidplatform.net/assets/www/index.html', { querySelector: () => null }),
    'https://appassets.androidplatform.net/assets/www/data/cz.pmtiles',
  );
});

test('hledač cest si nesplete komentář ani https://', () => {
  assert.deepEqual(absolutniCesty('// viz /fonts/x\nconst a = 1;'), []);
  assert.deepEqual(absolutniCesty('/* /fonts/x */ const a = 1;'), []);
  assert.deepEqual(absolutniCesty("const u = 'https://x/y';"), []);
  assert.deepEqual(
    absolutniCesty("const u = '/fonts/a.pbf';").map((n) => n.cesta),
    ['/fonts/a.pbf'],
  );
});

/* ============================================================
   ODKAZY VEN

   🚨 Dar a crosslinky jsou první cizí adresy v appce vůbec. Do 30. 8. 2026
   obal na cizí odkaz vracel jen `true` („postaráno") a NIC neotevřel —
   klepnutí by mlčky nic neudělalo. Test hlídá, že se o adresu opravdu
   někdo postará; kód obalu se jinak nespouští, tak se čte jako text.
   ============================================================ */

const OBAL = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src',
  'main', 'java', 'com', 'meteotrace', 'MainActivity.kt');

test('🚨 cizí odkaz obal předá systému, nespolkne ho', () => {
  const kt = readFileSync(OBAL, 'utf8');
  const telo = kt.slice(kt.indexOf('shouldOverrideUrlLoading'));
  assert.ok(telo.includes('Intent.ACTION_VIEW'),
    'cizí odkaz se musí otevřít v prohlížeči, ne jen vrátit true');
  assert.ok(telo.includes('ActivityNotFoundException'),
    'telefon bez prohlížeče nesmí shodit appku');
});

test('vlastní obsah zůstává uvnitř obalu', () => {
  const kt = readFileSync(OBAL, 'utf8');
  const telo = kt.slice(kt.indexOf('shouldOverrideUrlLoading'));
  assert.match(telo, /host == HOSTITEL\) return false/,
    'na vlastní adresu se WebView nesmí obcházet');
});

test('🚨 každý odkaz ven ve stránce má rel="noopener"', () => {
  // Bez něj dostane cizí stránka odkaz na naše okno (`window.opener`)
  // a může nás přesměrovat, kam chce. V appce zdarma to nikoho nenapadne
  // hledat — proto to hlídá stroj.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const odkazy = [...html.matchAll(/<a\b[^>]*href="https?:[^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.ok(odkazy.length > 0, 'žádný odkaz ven — test by nic nekontroloval');
  for (const a of odkazy) {
    assert.match(a, /rel="[^"]*noopener/, a);
    assert.match(a, /target="_blank"/, a);
  }
});

test('🚨 karta webnina: za mailniñem, ve všech jazycích řekne, že se platí', async () => {
  // Placená služba vedle MoBa „zdarma" (2. 12. 2026). Karta to musí říct
  // v každém jazyce a nic z níže zakázaného na ní stát nesmí.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const karta = /<a\b[^>]*href="https:\/\/webnino\.cz\/"[^>]*>[\s\S]*?<\/a>/.exec(html)?.[0];
  assert.ok(karta, 'karta webnina chybí');
  assert.doesNotMatch(karta, /\shidden[\s>]/, 'karta je pro všechny jazyky');
  assert.match(karta, /src="img\/webnino\.webp"/, 'obrázek u nás, ne z webnino.cz');
  assert.match(karta, /data-i18n="more\.webnino"/);
  assert.match(karta, /data-i18n-attr="alt:more\.webninoAlt"/);
  assert.ok(html.indexOf('href="https://mailnino.cz"') < html.indexOf('href="https://webnino.cz/"'), 'webnino patří hned za mailniño');
  const { t } = await import('../web/lib/i18n.js');
  for (const [lang, placena] of [['cs', /Placená služba\.$/], ['en', /Paid service\.$/]]) {
    const popis = t('more.webnino', lang);
    assert.match(popis, placena, `${lang}: popis musí říct, že se platí`);
    for (const zakazane of [/zdarma/i, /\bfree\b/i, /bez reklam/i, /no ads/i, /Kč|€|\$/, /mailni/i, /!/, /—/]) {
      assert.doesNotMatch(`${popis} ${t('more.webninoAlt', lang)}`, zakazane, `${lang}: ${zakazane}`);
    }
  }
});

/* ============================================================
   SYSTÉMOVÉ OKRAJE (safe area)

   🚨 VZNIKLO Z VADY, KTEROU PROHLÍŽEČ UKÁZAT NEMOHL. Michal 30. 8. 2026:
   *„v APK je stále horní lišta moc vysoká, hlavní panel by měl lícovat
   těsně pod kolečkem nastavení."*

   `.top` mělo `padding-bottom: calc(5px + env(safe-area-inset-bottom))` —
   výšku gesto-lišty nalepenou ZESPODU na HORNÍ lištu. Na webu je ten okraj
   nulový, takže tam bylo 5 px a všechno vypadalo správně. V appce běží
   `enableEdgeToEdge()` a `viewport-fit=cover`, takže je reálný: lišta
   narostla z 30 px na skoro 80 a mezi kolečkem a panelem zůstal pruh
   prázdna. **Layoutová kontrola to nemohla najít** — měří v prohlížeči,
   kde jsou všechny okraje nulové.
   ============================================================ */

/** Rozseká CSS na bloky `selektor { deklarace }`. Komentáře se vyhodí. */
export function cssBloky(zdroj) {
  const bez = zdroj.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...bez.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((m) => ({ selektor: m[1].trim(), telo: m[2] }));
}

test('🚨 horní lišta nesmí používat SPODNÍ systémový okraj', () => {
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');

  for (const { selektor, telo } of cssBloky(css)) {
    if (!telo.includes('safe-area-inset-bottom')) continue;
    // Prvek přilepený nahoře poznáš podle `top: 0` u sticky/fixed. Spodní
    // okraj tam nemá co dělat: přidá prázdno přesně tam, kde má být obsah.
    const nahore = /position:\s*(sticky|fixed)/.test(telo) && /(^|[;{\s])top:\s*0/.test(telo);
    assert.ok(!nahore,
      `„${selektor}" je přilepený nahoře a bere spodní systémový okraj — v prohlížeči to nepoznáš`);
  }
});

test('🚨 obsah musí spodní systémový okraj naopak respektovat', () => {
  // Opačná polovina téže vady: appka kreslí POD systémové lišty, takže bez
  // toho by poslední karta skončila pod gesto-lištou a nešla by přečíst.
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  const main = cssBloky(css).find((b) => b.selektor === 'main');
  assert.ok(main, 'blok `main` ve stylu chybí');
  assert.match(main.telo, /safe-area-inset-bottom/,
    'spodní odsazení obsahu musí počítat s gesto-lištou');
});

test('🚨 horní lišta naopak HORNÍ systémový okraj respektovat musí', () => {
  // Bez něj by značka a ozubené kolo skončily pod stavovým řádkem telefonu.
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  const top = cssBloky(css).find((b) => b.selektor === '.top');
  assert.ok(top, 'blok `.top` ve stylu chybí');
  assert.match(top.telo, /padding-top:\s*calc\([^)]*safe-area-inset-top/);
});

test('🚨 pruh hodin je kotva pro absolutně umístěné potomky', () => {
  // Směr větru pro čtečku (`.sr-only`) je `position: absolute`. Bez kotvy
  // na `.hours` se k němu počítal až `.hours-box` MIMO rolovací pruh, takže
  // ho pruh neořízl a stránka přetékala do strany o 2 217 px (24. 10. 2026).
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  const hours = cssBloky(css).find((b) => b.selektor === '.hours');
  assert.ok(hours, 'blok `.hours` ve stylu chybí');
  assert.match(hours.telo, /position:\s*relative/);
});

test('🚨 střelky v předpovědi míří po proudu jako růžice (+180°)', () => {
  // windDeg je meteorologicky „odkud", plná šipka se čte jako „kam".
  // Viz poznámka u růžice v app.js (Michal 30. 8. 2026).
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  assert.match(app, /kresliTvar\(windArrowShape\(\), 'sky-icon', w\.windDeg \+ 180\)/);
  assert.match(app, /vlozIkonu\('ico-wind', windRoseShape\(\), Number\.isFinite\(c\.windDeg\) \? c\.windDeg \+ 180/);
});

test('🚨 prudký náraz má štítek v každém stupni, světle i tmavě', async () => {
  // Miki 24. 10. 2026: „prudké nárazy v předpovědích barevně odlišit".
  // Stupeň bez pravidla v CSS by zůstal šedý a od slabého nárazu by se
  // nedal odlišit — funkce by vypadala jako chybějící.
  const { narazTon } = await import('../web/lib/tile-tone.js');
  const stupne = new Set();
  for (let naraz = 0; naraz <= 150; naraz++) {
    const ton = narazTon(0, naraz);
    if (ton) stupne.add(ton);
  }
  assert.deepEqual([...stupne], ['pozor', 'zle', 'krize']);

  const bloky = cssBloky(readFileSync(join(WEB, 'style.css'), 'utf8'));
  for (const s of stupne) {
    const svetle = bloky.find((b) => b.selektor.includes(`.hour .g[data-ton="${s}"]`)
      && b.selektor.includes(`.days .w .wg[data-ton="${s}"]`));
    assert.match(svetle?.telo || '', /background:/, `stupeň ${s}: chybí štítek ve světlém`);
    const tmave = bloky.filter((b) => b.selektor.includes(`[data-ton="${s}"]`)
      && /\.hour \.g/.test(b.selektor) && /background:/.test(b.telo));
    assert.ok(tmave.some((b) => b.selektor.includes(':root:not([data-theme])')),
      `stupeň ${s}: chybí štítek pro tmavý systém`);
    assert.ok(tmave.some((b) => b.selektor.includes('[data-theme="dark"]') && b.selektor.includes('[data-theme="pink-dark"]')),
      `stupeň ${s}: chybí štítek pro zvolený tmavý motiv`);
  }

  // A appka stupeň opravdu předá — po hodinách i po dnech.
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  assert.match(app, /narazPredpovedi\('div', 'g', h\.gustsValue, h\.gustsTone\)/);
  assert.match(app, /narazPredpovedi\('span', 'wg', d\.gusts, d\.gustsTone\)/);
  assert.match(app, /if \(ton\) naraz\.dataset\.ton = ton;/);
});

test('hledač bloků si nesplete komentář s pravidlem', () => {
  // Kdyby se komentáře nevyhazovaly, našel by se `safe-area-inset-bottom`
  // v poznámce nad pravidlem — a test by hlásil vadu tam, kde není.
  const bloky = cssBloky('/* .top { safe-area-inset-bottom } */\n.a { color: red; }');
  assert.equal(bloky.length, 1);
  assert.equal(bloky[0].selektor, '.a');
});

/* ============================================================
   RYCHLÝ START (28. 9. 2026) — moduly naráz, počasí s předstihem
   ============================================================ */

test('🚨 modulepreload v index.html sedí přesně na graf importů appky', async () => {
  // Nový modul bez řádku by přišel až v další vlně — appka by jela dál,
  // jen pomaleji, a nikdo by si toho nevšiml. Zbytečný řádek by stahoval
  // něco, co appka nepotřebuje.
  const { moduleGraph } = await import('../tools/module-graph.mjs');
  const graf = moduleGraph(['start.js', 'app.js']).filter((m) => m !== 'app.js' && m !== 'start.js');
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const vHtml = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.ok(graf.length > 20, 'graf je podezřele malý — hledač importů nejspíš nic nenašel');
  assert.deepEqual([...vHtml].sort(), [...graf].sort(),
    'seznam modulepreload neodpovídá importům — obnov ho: node tools/module-graph.mjs');
  // ⚠️ Relativně, ne od kořene: v obalu pro Android appka v kořeni nesedí.
  for (const h of vHtml) assert.ok(!h.startsWith('/'), h);
});

test('🚨 předstih se načítá async z hlavičky a těžké moduly za sebou netáhne', async () => {
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const hlavicka = html.slice(0, html.indexOf('</head>'));
  assert.match(hlavicka, /<script type="module" async src="start\.js"><\/script>/);
  // Knihovny mapy zpátky do stránky nesmí (27. 9. 2026: blokovaly start).
  assert.doesNotMatch(html, /<script[^>]+src="vendor\/maplibre-gl\.js"/);
  const { moduleGraph } = await import('../tools/module-graph.mjs');
  assert.deepEqual(moduleGraph(['start.js']).sort(),
    ['lib/api.js', 'lib/forecast-query.js', 'lib/geo-query.js', 'start.js']);
});

test('🚨 styly MapLibre jdou PŘED naše, jinak bublina v tmavém zbělá', () => {
  // Bublinu nad bodem trasy přebarvuje style.css stejně silným selektorem,
  // jaký má knihovna, a při shodě vyhrává pozdější. Na konci hlavičky
  // (27. 9. až 15. 10. 2026) vracely styly knihovny bílé pozadí pod písmo
  // z motivu: v tmavém bílé na bílém.
  const map = readFileSync(join(WEB, 'map.js'), 'utf8');
  assert.match(map, /pripoj\('link', \{ rel: 'stylesheet', href: 'vendor\/maplibre-gl\.css' \},\s*document\.head\.querySelector\('link\[rel="stylesheet"\]'\)\)/);
  assert.match(map, /document\.head\.insertBefore\(e, pred\)/);
  // První list v hlavičce musí být náš, ať je před čím se řadit.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const hlavicka = html.slice(0, html.indexOf('</head>'));
  assert.equal(/<link rel="stylesheet" href="([^"]+)">/.exec(hlavicka)?.[1], 'style.css');
  // Knihovna má pozadí napevno a přebarvení ho musí přebít barvami motivu.
  const knihovna = readFileSync(join(WEB, 'vendor', 'maplibre-gl.css'), 'utf8');
  assert.match(knihovna, /\.maplibregl-popup-content\{background:#fff/);
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  const blok = /\n\.maplibregl-popup-content \{[^}]*\}/.exec(css)?.[0] || '';
  assert.match(blok, /color: var\(--text\)/);
  assert.match(blok, /background: var\(--surface\)/);
});

test('🚨 pozvánka do Google Play jen na webu, ne v obalu ani na iPhonu', () => {
  // Značka je v APK zapečená: bez `hidden` by v obalu bliknula, než ji
  // skript schová. A odkaz do obchodu z appky, ve které člověk je, nedává smysl.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  assert.match(html, /<aside id="play-cta" class="play-cta" hidden>/);
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapniPozvanku\(\) \{([\s\S]*?)\n\}/.exec(app)?.[1] || '';
  assert.match(fn, /!window\.MeteoTraceObal/);
  assert.match(fn, /!jeIos\(\)/);
  assert.match(fn, /!state\.pozvankaZavrena/);
  assert.match(fn, /\$\('uvitani'\)\.hidden && \$\('uvitani-pruh'\)\.hidden/, 'přes uvítání ne, sedí dole taky');
  // Zavření se pamatuje napříč spuštěními.
  assert.match(/function save\(\) \{[\s\S]*?\n\}/.exec(app)?.[0] || '', /pozvankaZavrena: state\.pozvankaZavrena/);
  assert.match(app, /if \(saved\.pozvankaZavrena === true\) state\.pozvankaZavrena = true;/);
  // Instalace z webu musí jít v Play konzoli poznat.
  assert.match(app, /'utm_source=meteotrace\.com&utm_medium=web_cta&utm_campaign=web'/);
});

test('🚨 obrazovka statistik se načítá LÍNĚ, ne se startem appky (R35)', async () => {
  // Kreslení grafu a kartiček nepatří do startu: kdo statistiky neotevře,
  // nemá je proč stahovat. Statický import by je přidal do každého spuštění.
  const { moduleGraph } = await import('../tools/module-graph.mjs');
  assert.ok(!moduleGraph(['start.js', 'app.js']).includes('stats-screen.js'));
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  assert.match(app, /await import\('\.\/stats-screen\.js'\)/);
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  assert.match(html, /<main id="stats" hidden>/);
  // Obrazovka si sahá jen na prvky, které v HTML opravdu jsou.
  const obrazovka = readFileSync(join(WEB, 'stats-screen.js'), 'utf8');
  for (const [, id] of obrazovka.matchAll(/\$\('([a-z-]+)'\)/g)) {
    assert.ok(html.includes(`id="${id}"`), `stats-screen.js sahá na #${id}, které v index.html není`);
  }
});

test('🚨 statistiky jsou IKONA v liště mezi mincí a kolem, ne třetí záložka', () => {
  // Michal 1. 10. 2026. Třetí záložka rozhodila mřížku pod sebou: dvě
  // skupiny uložených věcí pod třemi záložkami — „Moje místa" už nestála
  // pod „Místem". Pořadí mince → statistiky → kolo je z Gulpky.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const tabs = html.slice(html.indexOf('<nav class="tabs"'), html.indexOf('</nav>', html.indexOf('<nav class="tabs"')));
  assert.equal([...tabs.matchAll(/<button [^>]*class="tab"/g)].length, 2, 'záložky jsou dvě: Místo a Trasa');
  assert.doesNotMatch(html, /id="tab-stats"/);
  const lista = html.slice(html.indexOf('<div class="brand">'), html.indexOf('<div id="top-menu"'));
  const poradi = ['btn-donate-top', 'btn-stats', 'btn-settings'].map((id) => lista.indexOf(`id="${id}"`));
  assert.ok(poradi.every((i) => i > 0), 'mince, statistiky i kolo patří do lišty se značkou');
  assert.deepEqual([...poradi].sort((a, b) => a - b), poradi, 'pořadí mince → statistiky → kolo');
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  assert.match(app, /\$\('btn-stats'\)\.addEventListener\('click', prepniStatistiky\)/);
  assert.match(app, /\$\('btn-stats'\)\.setAttribute\('aria-pressed', String\(kam === 'stats'\)\)/);
  // Ikona nesmí nafouknout lištu — záporné okraje jako mince a kolo.
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  assert.match(css, /\.icon-btn\.stats \{[^}]*height: 44px[^}]*margin: calc\(-1 \* var\(--presah-ikon\)\) 0;/);
});

test('🚨 graf statistik odpovídá na klepnutí a přepíná veličiny', () => {
  // Michal 6. 10. 2026: *„body při klepnutí na ne v telefonu nebo ve
  // webappce nic neukazují!"* a chyběl přepínač na ostatní údaje.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const obrazovka = readFileSync(join(WEB, 'stats-screen.js'), 'utf8');
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');

  // Přepínač nad grafem i nad body trasy; obrazovka je volá jménem v proměnné,
  // takže je kontrola `$('…')` výš nevidí.
  for (const id of ['stats-quantity', 'stats-route-quantity']) {
    assert.match(html, new RegExp(`class="stats-veliciny" id="${id}" role="group"`));
    assert.ok(obrazovka.includes(`'${id}'`), `stats-screen.js nekreslí #${id}`);
  }
  // Graf jde vybrat i z klávesnice.
  assert.match(html, /id="stats-chart" role="group" tabindex="0"/);

  // Klepnutí, tažení, myš i šipky — a prst rolující stránkou bublinu zavře.
  for (const udalost of ['pointerdown', 'pointermove', 'pointerleave', 'pointercancel', 'keydown']) {
    assert.match(obrazovka, new RegExp(`graf\\.addEventListener\\('${udalost}'`), `graf neposlouchá ${udalost}`);
  }
  // ⚠️ Bez `pan-y` by prohlížeč tažení do strany sebral (nebo by nešlo
  // rolovat přes graf) a bez `[hidden]` by prázdná bublina visela v grafu.
  assert.match(css, /\.stats-chart \{[^}]*position: relative[^}]*touch-action: pan-y/);
  assert.match(css, /\.stats-tip \{[^}]*position: absolute[^}]*pointer-events: none/);
  assert.match(css, /\.stats-tip\[hidden\] \{ display: none; \}/);
  // Řada přepínačů se posouvá do strany, nezalamuje — a skrytá je skrytá.
  assert.match(css, /\.stats-veliciny \{[^}]*overflow-x: auto/);
  assert.match(css, /\.stats-veliciny\[hidden\] \{ display: none; \}/);
});

test('🚨 ikony v liště jsou stejně vysoké a záložky pod nimi nechávají mezeru', () => {
  // Michal 3. 10. 2026: v appce ležely ikony dolní hranou na záložce Trasa
  // a kolo (49 px z odsazení kolem znaku) trčelo výš i níž než statistiky.
  // Výška je napevno a přesah i odstup záložek jdou z JEDNÉ proměnné —
  // kdo změní jedno, změní obojí. Skutečnou mezeru měří layoutová kontrola.
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  for (const trida of ['mince', 'stats', 'settings']) {
    const pravidla = [...css.matchAll(new RegExp(`\\.icon-btn\\.${trida} \\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join(';');
    assert.match(pravidla, /height: 44px/, `${trida}: výška napevno`);
    assert.match(pravidla, /margin: calc\(-1 \* var\(--presah-ikon\)\) 0/, `${trida}: přesah z proměnné`);
    assert.doesNotMatch(pravidla, /padding: 1\dpx 0/, `${trida}: výška z odsazení kolem znaku`);
  }
  assert.match(css, /\.top-menu \{ margin-top: calc\(var\(--presah-ikon\) \+ [\d.]+px\); \}/);
});

test('🚨 Moje místa a Moje trasy stojí VEDLE SEBE v obou pořadích záložek', () => {
  // Mřížka bez pevného řádku dala při „Místo vlevo" místa o řádek níž
  // (kurzor automatického umístění se nevrací). Layoutová kontrola to měří
  // v prohlížeči; tohle hlídá, že pravidlo, které to drží, nezmizí.
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  assert.match(css, /\.saved > \.saved-group \{ grid-row: 1; \}/);
});

/* ============================================================
   ZÁVORKY V CSS

   🚨 Osamocená `}` je TICHÁ vada: prohlížeč kvůli ní zahodí celé následující
   pravidlo a neřekne nic. Od konce srpna do 30. 9. 2026 takhle nežilo
   `.brand-kontext` — sbalený řádek hlavičky měl jiné písmo, nebyl vpravo
   a lámal se na dva řádky. Rozvržení přitom „sedělo" (nic nepřetékalo),
   takže si toho měsíc nikdo nevšiml.
   ============================================================ */

/** Kde v CSS nesedí závorky (čísla řádků), bez komentářů a řetězců. */
function nevyvazeneZavorky(css) {
  // Komentáře a řetězce se nahradí mezerami se zachováním konců řádků,
  // ať číslo řádku ve zprávě odpovídá souboru.
  const bez = css
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/"[^"\n]*"|'[^'\n]*'/g, (m) => ' '.repeat(m.length));
  const vady = [];
  let hloubka = 0;
  let radek = 1;
  for (const ch of bez) {
    if (ch === '\n') radek += 1;
    else if (ch === '{') hloubka += 1;
    else if (ch === '}') {
      hloubka -= 1;
      if (hloubka < 0) { vady.push(`řádek ${radek}: } navíc`); hloubka = 0; }
    }
  }
  if (hloubka > 0) vady.push(`na konci chybí ${hloubka}× }`);
  return vady;
}

test('🚨 závorky v style.css sedí — osamocená } tiše zahodí další pravidlo', () => {
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  assert.deepEqual(nevyvazeneZavorky(css), []);
  // A pravidlo, které kvůli tomu měsíc nežilo, v souboru opravdu je.
  assert.match(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\n\.brand-kontext \{[^}]*white-space: nowrap/);
});

test('hledač závorek najde navíc i chybějící a nesplete si komentář', () => {
  assert.deepEqual(nevyvazeneZavorky('.a { x: 1; }\n}\n.b { y: 2; }'), ['řádek 2: } navíc']);
  assert.deepEqual(nevyvazeneZavorky('@media x {\n.a { x: 1; }\n'), ['na konci chybí 1× }']);
  assert.deepEqual(nevyvazeneZavorky('/* } */ .a { content: "}"; }'), []);
});

/* ============================================================
   MOTIVY — seznam v app.js, barvy v CSS, jméno v překladu

   🚨 Tmavý SYSTÉM smí sahat jen na appku BEZ zvoleného motivu. Do 27. 9.
   2026 stálo v CSS `:not([data-theme="light"])`, takže při tmavém telefonu
   dostal zvolený růžový (a nově maskáčový) motiv tmavé odznaky pylů
   a výstrah. Ve světlém prohlížeči to nebylo vidět vůbec.
   ============================================================ */

test('🚨 tmavý systém platí jen bez zvoleného motivu', () => {
  const css = readFileSync(join(WEB, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /:not\(\[data-theme="light"\]\)/);
  const tmavySystem = [...css.matchAll(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?)\n\}/g)]
    .map((m) => m[1]).join('\n');
  assert.ok(tmavySystem.length, 'chybí blok pro tmavý systém — test by nic nekontroloval');
  for (const sel of tmavySystem.match(/^\s*[^\s{][^{]*\{/gm) || []) {
    assert.match(sel, /:root:not\(\[data-theme\]\)/, `pravidlo tmavého systému bez :not([data-theme]): ${sel.trim()}`);
  }
});

test('každý motiv z MOTIVY má barvy v CSS a jméno v obou jazycích', async () => {
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  const motivy = JSON.parse(app.match(/const MOTIVY = (\[[^\]]*\]);/)[1].replace(/'/g, '"'));
  assert.ok(motivy.includes('camo'));
  const { default: cs } = await import('../web/lib/lang/cs.js');
  const { default: en } = await import('../web/lib/lang/en.js');
  for (const m of motivy) {
    if (m !== 'light') assert.ok(css.includes(`:root[data-theme="${m}"] {`), `motiv ${m} nemá barvy v CSS`);
    const klic = 'theme' + m.split('-').map((c) => c[0].toUpperCase() + c.slice(1)).join('');
    assert.ok(cs.settings?.[klic] && en.settings?.[klic], `motiv ${m}: chybí settings.${klic}`);
    assert.ok(app.includes(`t('settings.${klic}'`), `motiv ${m} není v nabídce vzhledu`);
  }
});

test('maskáč: vzor se opakuje a leží vedle appky', () => {
  const css = readFileSync(join(WEB, 'style.css'), 'utf8');
  assert.match(css, /:root\[data-theme="camo"\] body\s*\{[^}]*url\("camo\.svg"\) repeat/);
  assert.ok(readFileSync(join(WEB, 'camo.svg'), 'utf8').includes('stitchTiles="stitch"'));
});

/* ============================================================
   ANIMACE A VYPNUTÝ POHYB

   ⚠️ Kdo si v systému vypne animace, má k tomu důvod — nevolnost z pohybu,
   epilepsie, nebo prostě klid na práci. `prefers-reduced-motion` je jediné,
   čím nám to řekne. Animací přibylo za jediný den 31. 8. 2026 hned několik
   (mince v hlavičce, mince na daru, výzva šipkou) a zapomenout na jednu
   z nich je tichá vada: pro většinu lidí se nic nezmění.
   ============================================================ */

test('🚨 každá animace má cestu ven přes prefers-reduced-motion', () => {
  const css = readFileSync(join(WEB, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  // Jména animací, které se někde opravdu používají.
  const pouzita = new Set(
    [...css.matchAll(/animation:\s*([A-Za-z][\w-]*)/g)].map((m) => m[1])
      .filter((n) => n !== 'none'),
  );
  assert.ok(pouzita.size > 0, 'žádná animace — test by nic nekontroloval');

  // Bloky uvnitř `@media (prefers-reduced-motion: reduce)`.
  const utlum = [...css.matchAll(/@media[^{]*prefers-reduced-motion[^{]*\{([\s\S]*?)\n\}/g)]
    .map((m) => m[1]).join('\n');
  assert.ok(utlum.length, 'chybí blok pro vypnuté animace');

  // ⚠️ Nestačí, že blok existuje — musí v něm být `animation: none`, jinak
  // by se tvářil, že pohyb tlumí, a přitom nedělal nic.
  assert.match(utlum, /animation:\s*none/, 'blok pro vypnuté animace nic nevypíná');

  // ⚠️ Bloky se hledají rozborem, ne jedním velkým regulárním výrazem:
  //    `@keyframes` má uvnitř další závorky a výraz se na nich zakousne.
  for (const jmeno of pouzita) {
    const zapina = cssBloky(css)
      .find((b) => new RegExp('animation:\\s*' + jmeno + '\\b').test(b.telo));
    assert.ok(zapina, `animace „${jmeno}" se nikde nezapíná`);
    // Poslední kus selektoru je ten prvek, který se hýbe — a právě ten
    // musí být zmíněný v útlumu.
    const selektor = zapina.selektor.trim().split(/\s+/).pop().replace(/^[.#]/, '');
    assert.ok(utlum.includes(selektor),
      `animace „${jmeno}" (${selektor}) nemá cestu ven přes prefers-reduced-motion`);
  }
});

/* ============================================================
   OBRAZOVKY A DAR V OBALU

   Dar byl v obalu do 1.0.0 schovaný (`R27`, značka DONATE-COMEBACK).
   Od 1.0.1 je zpátky — a hlídá se opak: že ho nic neschová. Chybějící
   dar se totiž pozná jen tím, že tam něco NENÍ.
   ============================================================ */

test('🚨 domovská obrazovka: výchozí je MÍSTO, vlastní volba se pozná zvlášť (R30)', () => {
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');

  // Výchozí hodnota. Do 23. 9. 2026 to byla trasa (`R8`).
  assert.match(app, /primary: 'station',/, 'výchozí domovská obrazovka má být místo');

  // 🚨 Kdyby se uložená hodnota brala bez `primaryManual`, změna výchozí
  // hodnoty by nikoho nepřesunula: každý má v datech „route" z dob, kdy to
  // bylo výchozí — a vypadalo by to, že oprava nic neudělala.
  assert.match(app, /state\.primaryManual = saved\.primaryManual === true;/,
    'vlastní volba se musí načítat zvlášť od výsledku');
  assert.match(app, /if \(state\.primaryManual && JE_OBRAZOVKA\.includes\(saved\.primary\)\)/,
    'uložená obrazovka smí platit jen jako VLASTNÍ volba');
  assert.match(app, /const JE_OBRAZOVKA = \['route', 'station', 'here'\];/,
    'seznam povolených domovských obrazovek se změnil');
  assert.match(app, /primaryManual: state\.primaryManual,/, 'volba se neukládá');

  // A změna v nastavení tu značku musí nastavit — jinak by vědomou volbu
  // přebila příští změna výchozí hodnoty.
  const rukou = /\$\('set-primary'\)\.addEventListener\([\s\S]*?\n {2}\}\);/.exec(app)?.[0] || '';
  assert.match(rukou, /state\.primaryManual = true;/,
    'vlastní volba se při přepnutí v ⚙ nezaznamenává');
});

test('🚨 obnovení stránky NEPŘEHODÍ obrazovku', () => {
  // Michal 24. 9. 2026: *„pokud potáhneš/refreshneš palcem na trase, nemělo
  // by ti tam skočit místo a pokud refreshneš na místě, neměla by ti tam
  // skočit trasa."* Do té doby `init()` poslal člověka vždycky na domovskou
  // obrazovku, protože neznal rozdíl mezi startem appky a obnovením stránky.
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');

  assert.match(app, /prepniObrazovku\(obrazovkaPoObnoveni\(\)\);/,
    'init() musí brát obrazovku z funkce, ne rovnou z nastavení');

  const zeSezeni = /function obrazovkaZeSezeni\(\)\s*\{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  const fn = /function obrazovkaPoObnoveni\(\)\s*\{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(zeSezeni, /sessionStorage\.getItem/, 'obrazovka sezení se nečte');
  assert.match(fn, /state\.primary === 'route'/, 'bez uložené obrazovky platí nastavení');

  // 🚨 „Tady" se při spuštění zjišťuje, po obnovení NE — jinak by refresh
  // přepsal místo, které si člověk mezitím vybral (`R31`).
  assert.match(app, /const pokracujeSezeni = !!obrazovkaZeSezeni\(\);/,
    'stav sezení se musí zjistit PŘED přepnutím obrazovky');
  assert.match(app, /if \(state\.primary === 'here' && !pokracujeSezeni\) ukazTady\(\);/,
    'domovská obrazovka „Tady" se nespouští, nebo se spouští i po refreshi');

  // 🚨 `sessionStorage`, ne `localStorage`: jinak by si appka záložku
  // pamatovala navždy a domovská obrazovka z nastavení by přestala platit.
  assert.ok(!/localStorage\.(get|set)Item\(\s*KLIC_OBRAZOVKY/.test(app),
    'obrazovka patří do sezení, ne do trvalého úložiště');

  // A zápis musí být tam, kde se obrazovka mění — ne u jednoho tlačítka.
  const prepni = /function prepniObrazovku\(kam\)\s*\{[\s\S]*?presunMapu\(\);/.exec(app)?.[0] || '';
  assert.match(prepni, /sessionStorage\.setItem\(KLIC_OBRAZOVKY, kam\)/,
    'přepnutí obrazovky se do sezení nezapisuje');

  // ⚠️ Čtení i zápis v `try`: v anonymním okně `sessionStorage` vyhodí
  // výjimku a appka by se kvůli zapamatování záložky nespustila vůbec.
  for (const kus of [zeSezeni, prepni]) {
    assert.match(kus, /try \{/, 'sáhnutí na sessionStorage musí být v try');
  }
});

test('🚨 „Tady" je akce, ne uložené místo (R31)', () => {
  // Michal 24. 9. 2026 v Plzni: *„proč mi appka hlásí výstrahy pro Horšovský
  // Týn?"* — protože obrazovka Místo ukazuje VYBRANÉ místo, ne to, kde je.
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');

  // Štítek je vždycky první a řádek se kvůli němu ukazuje i bez uložených míst.
  assert.match(app, /polozky: \[\{ kind: 'here', name: t\('places\.here'/,
    '„Tady" musí být první položkou řádku míst');
  assert.match(app, /\$\('saved'\)\.hidden = false;/,
    'řádek se musí ukázat i bez jediného uloženého místa');

  // 🚨 Klepnutí přepne na Místo. Nad trasou by jinak zjistilo polohu
  // a nechalo člověka koukat na cestu — tedy by se zdálo, že nic nedělá.
  const fn = /function ukazTady\(\)\s*\{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /prepniObrazovku\('station'\)/, '„Tady" musí přepnout na Místo');
  assert.match(fn, /locate\(\)/, '„Tady" musí zjistit polohu');

  // 🚨 A když prohlížeč polohu neumí, musí to ŘÍCT. Do 24. 9. 2026 se
  // `locate()` jen tiše vrátilo a od rozbitého tlačítka to nešlo odlišit.
  const loc = /function locate\(\)\s*\{[\s\S]*?notice\(t\('search\.searching'/.exec(app)?.[0] || '';
  assert.match(loc, /if \(!navigator\.geolocation\) \{ notice\(/,
    'bez lokalizační služby musí appka promluvit, ne mlčet');

  // Musí to jít i jako domovská obrazovka — a nesmí to rozbít pořadí záložek.
  assert.match(app, /value: 'here', text: t\('places\.hereHome'/, 'chybí volba v nastavení');
  assert.match(app, /data-primary', state\.primary === 'route' \? 'route' : 'station'/,
    'do značky pořadí záložek nesmí propadnout „here"');
});

test('🚨 potažení dolů obnovuje TU obrazovku, na které jsem', () => {
  // Druhá polovina téhož přání: samo gesto nesmí obrazovku měnit.
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  const fn = /function coObnovit\(\)\s*\{[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /state\.screen === 'route'/, 'gesto musí rozlišovat obrazovku');
  assert.match(fn, /loadRoute\(\)/, 'na trase se má načíst trasa');
  assert.match(fn, /loadStation\(\)/, 'na místě se má načíst místo');
  assert.ok(!/prepniObrazovku/.test(fn), 'obnovení nesmí přepínat obrazovku');
});

test('🚨 dar je v obalu ZPĚT — mince ani oddíl se nikde neschovávají (R27 skončil)', () => {
  // Miki 12. 10. 2026: *„zapomněls na základě dohody vrátit do appky
  // do AAB donate page."* 1.0.0 odešla do produkce bez daru.
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  assert.doesNotMatch(app, /schovejDarVObalu/, 'schovávání daru v obalu se vrátilo');

  // Ať už by se schovávalo jakkoli: řádek kódu, který sahá na minci nebo
  // oddíl daru, nesmí měnit viditelnost.
  for (const id of ['btn-donate-top', 'donate-section']) {
    for (const r of app.split('\n').filter((radek) => radek.includes(id))) {
      assert.doesNotMatch(r, /hidden|display|remove\(\)/, `${id} se schovává: ${r.trim()}`);
    }
  }
  assert.match(app, /\$\('btn-donate-top'\)\.addEventListener\('click', openDonate\)/, 'mince nic neotevírá');
  assert.match(app, /\$\('btn-donate'\)\.addEventListener\('click', openDonate\)/, 'tlačítko v nastavení nic neotevírá');

  // Ani šablona, ani CSS — to by platilo všude.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  assert.match(html, /<div id="donate-section">/, 'oddíl daru zmizel ze šablony');
  for (const id of ['btn-donate-top', 'donate-section']) {
    assert.doesNotMatch(html, new RegExp(`id="${id}"[^>]*\\shidden`), `${id} je schovaný rovnou v šabloně`);
  }
  const css = readFileSync(join(WEB, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /(#donate-section|\.mince)\s*\{[^}]*display:\s*none/, 'dar schovává CSS');
});

test('značka DONATE-COMEBACK zmizela ze všech souborů', () => {
  // Po návratu daru by visící značka lákala „dodělat" úklid, který už proběhl.
  for (const [jmeno, cesta] of [
    ['app.js', join(WEB, 'app.js')],
    ['index.html', join(WEB, 'index.html')],
    ['style.css', join(WEB, 'style.css')],
    ['layout.html', join(WEB, '..', 'test', 'layout.html')],
  ]) {
    assert.doesNotMatch(readFileSync(cesta, 'utf8'), /DONATE-COMEBACK/, `${jmeno} pořád nese značku DONATE-COMEBACK`);
  }
});

/* ============================================================
   RANNÍ A VEČERNÍ ZPRÁVA V OBALU (`R25`)

   🚨 Tyhle vady se poznají jen tím, že zpráva NEPŘIJDE — a chybějící
   upozornění nevypadá jako chyba. Proto se hlídají čtením zdrojáku.
   ============================================================ */

const ZPRAVY = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src',
  'main', 'java', 'com', 'meteotrace', 'Zpravy.kt');
const MANIFEST = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src',
  'main', 'AndroidManifest.xml');

test('🚨 obal o počasí NIC nerozhoduje — text zprávy skládá server', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  // Kdyby si obal skládal větu sám, musel by znát kódy počasí, jednotky
  // i jazyk. Tři tabulky, které se při první opravě rozejdou s appkou —
  // a poznalo by se to tím, že zpráva tvrdí něco jiného než obrazovka.
  for (const zakazane of ['weather_code', 'temperature_2m', '°C', 'Zataženo', 'Overcast']) {
    assert.ok(!kt.includes(zakazane), `obal si skládá počasí sám: ${zakazane}`);
  }
  assert.match(kt, /api\/brief/, 'obal se musí ptát serveru');
  assert.match(kt, /optString\("text"\)/, 'a brát hotový text');
});

test('🚨 prázdná zpráva se NEZVONÍ', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  // Server vrací `text: null`, když na ten den nic neví. Notifikace
  // s prázdným textem vypadá jako vada appky.
  assert.match(kt, /takeIf \{ it\.isNotEmpty\(\) && it != "null" \}/,
    'chybí kontrola prázdného textu (a řetězce "null", který JSONObject vrací)');
});

test('🚨 ráno a večer mají RŮZNÁ id — jinak jedno přepíše druhé', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  const rano = /ID_RANO\s*=\s*(\d+)/.exec(kt)?.[1];
  const vecer = /ID_VECER\s*=\s*(\d+)/.exec(kt)?.[1];
  assert.ok(rano && vecer, 'id upozornění nejsou pojmenovaná');
  assert.notEqual(rano, vecer);
  assert.notEqual(rano, '1', 'id 1 patří výstrahám (Vystrahy.notify)');
  assert.notEqual(vecer, '1', 'id 1 patří výstrahám (Vystrahy.notify)');
});

test('🚨 po zazvonění se hned plánuje další den', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  const prijemce = /class BudikZprav[\s\S]*?\n\}/.exec(kt)?.[0] || '';
  assert.match(prijemce, /vyzvedni\(/, 'příjemce budíku má spustit stažení');
  assert.match(prijemce, /naplanuj\(/,
    'bez přeplánování by zpráva přišla jednou a pak už nikdy — a nikdo by si toho nevšiml');
});

test('🚨 vlastní čas zprávy PŘEŽIJE start appky', () => {
  // 23. 9. 2026: v `load()` stálo `/^d{1,2}:d{2}$/` — bez zpětných lomítek.
  // Takový tvar hledá PÍSMENO „d", takže neprošel žádný čas a nastavení se
  // při každém spuštění tiše vrátilo na 6:30 a 20:00. Ověřeno na emulátoru:
  // zadáno 7:24, Android dostal budík na 6:30.
  //
  // ⚠️ Test tvar NEHLEDÁ, ale SPOUŠTÍ. Porovnání textu (`includes('\\d')`)
  // by prošlo i u jiné vady, tohle projde jen tehdy, když to vážně funguje.
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  const radky = app.split('\n').filter((r) => /saved\.zpravy\.(rano|vecer)/.test(r));
  assert.equal(radky.length, 2, 'načítání časů zpráv se přestěhovalo — uprav test');

  for (const radek of radky) {
    const zapis = /\/\^(.+?)\$\//.exec(radek);
    assert.ok(zapis, `čas se při načtení nekontroluje: ${radek.trim()}`);
    const tvar = new RegExp(`^${zapis[1]}$`);
    for (const cas of ['06:30', '7:05', '20:00', '23:59']) {
      assert.ok(tvar.test(cas), `platný čas ${cas} by se zahodil a vrátil na výchozí`);
    }
    for (const nesmysl of ['', 'ráno', '6:3', 'dd:dd']) {
      assert.ok(!tvar.test(nesmysl), `neplatný čas „${nesmysl}" projde jako platný`);
    }
  }
});

/**
 * Zdroják bez komentářů.
 *
 * 🚨 Bez tohohle test hlásil vadu kvůli VLASTNÍ poznámce: v komentáři
 * u budíku stojí „setAndAllowWhileIdle, ne setExactAndAllowWhileIdle" —
 * a hledání v holém textu tam ten zakázaný tvar našlo. Táž past jako
 * u CSS o kus výš.
 */
function bezKomentaru(kod) {
  return kod.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

test('🚨 budík nesmí chtít oprávnění na PŘESNÝ čas', () => {
  const kt = bezKomentaru(readFileSync(ZPRAVY, 'utf8'));
  // `setExactAndAllowWhileIdle` chce od Androidu 12 zvlášť oprávnění, které
  // Google dává jen budíkům a kalendářům. U ranní předpovědi je pár minut jedno.
  assert.ok(!kt.includes('setExactAndAllowWhileIdle'), 'přesný budík by chtěl SCHEDULE_EXACT_ALARM');
  assert.match(kt, /setAndAllowWhileIdle/, 'obyčejný `set` by v hlubokém spánku neprošel');
  const manifest = readFileSync(MANIFEST, 'utf8');
  assert.ok(!manifest.includes('SCHEDULE_EXACT_ALARM'), 'oprávnění na přesný budík se nežádá');
  assert.ok(!manifest.includes('ACCESS_BACKGROUND_LOCATION'),
    'poloha na pozadí se nežádá (R25) — je zvlášť posuzovaná a zdržela by vydání');
});

test('🚨 poloha jen HRUBÁ: přesná by chtěla deklaraci na Play (R59)', () => {
  // Komentář v manifestu FINE zmiňuje (proč ne) — počítá se jen skutečný kód.
  const manifest = readFileSync(MANIFEST, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  assert.match(manifest, /android\.permission\.ACCESS_COARSE_LOCATION/,
    'bez hrubé polohy by se systémový dialog neukázal a „Tady" by mlčky nefungovalo');
  assert.ok(!manifest.includes('ACCESS_FINE_LOCATION'),
    'přesná poloha chce od 2027 deklaraci v Play Console a appce nic nepřidá');
  const kt = bezKomentaru(readFileSync(join(dirname(ZPRAVY), 'MainActivity.kt'), 'utf8'));
  assert.ok(!kt.includes('ACCESS_FINE_LOCATION'),
    'obal nesmí o přesnou polohu žádat, když ji manifest nemá (žádost by tiše propadla)');
  assert.match(kt, /ACCESS_COARSE_LOCATION/);
});

test('🚨 zprávy mají vlastní kanál, aby šly vypnout bez výstrah', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  assert.match(kt, /KANAL = "zpravy"/);
  assert.match(kt, /IMPORTANCE_DEFAULT/, 'předpověď není výstraha a nemá právo vyrušit jako bouřka');
  const vystrahy = readFileSync(join(dirname(ZPRAVY), 'Vystrahy.kt'), 'utf8');
  assert.match(vystrahy, /KANAL = "vystrahy"/, 'výstrahy si musí nechat svůj kanál');
});

test('🚨 budíky se obnoví po restartu telefonu', () => {
  const kt = readFileSync(ZPRAVY, 'utf8');
  assert.match(kt, /class PoRestartu[\s\S]*ACTION_BOOT_COMPLETED[\s\S]*naplanuj/,
    'po restartu Android budíky zahodí — bez obnovy by zprávy tiše přestaly chodit');
  const manifest = readFileSync(MANIFEST, 'utf8');
  assert.match(manifest, /<receiver android:name="\.PoRestartu"[\s\S]*?BOOT_COMPLETED/,
    'příjemce restartu chybí v manifestu');
  assert.match(manifest, /<receiver android:name="\.BudikZprav" android:exported="false"/,
    'budík musí být neveřejný — otevřený by šel spustit cizí appkou');
});

/* ============================================================
   BOUŘKA Z RADARU A STAV NA POZADÍ (R37)
   ============================================================ */

const KT = (jmeno) => readFileSync(join(dirname(ZPRAVY), jmeno), 'utf8');

/** Obsah závorky od `od` (index za otevírací závorkou) po tu párovou. */
function vZavorce(text, od) {
  let hloubka = 1;
  let i = od;
  let retezec = null;
  for (; i < text.length && hloubka > 0; i++) {
    const c = text[i];
    if (retezec) { if (c === '\\') i++; else if (c === retezec) retezec = null; continue; }
    if (c === '\'' || c === '"' || c === '`') retezec = c;
    else if ('([{'.includes(c)) hloubka++;
    else if (')]}'.includes(c)) hloubka--;
  }
  return text.slice(od, i - 1);
}

/** Počet argumentů: čárky v nejvyšší úrovni (bez závorek a řetězců). */
function pocetArgumentu(obsah) {
  const s = obsah.replace(/\/\/[^\n]*/g, '').trim();
  if (!s) return 0;
  let n = 1; let hloubka = 0; let retezec = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (retezec) { if (c === '\\') i++; else if (c === retezec) retezec = null; continue; }
    if (c === '\'' || c === '"' || c === '`') retezec = c;
    else if ('([{'.includes(c)) hloubka++;
    else if (')]}'.includes(c)) hloubka--;
    else if (c === ',' && hloubka === 0) n++;
  }
  // Čárka za posledním argumentem (Kotlin i JS ji dovolí) argument nepřidává.
  return /,\s*$/.test(s) ? n - 1 : n;
}

test('🚨 každá metoda mostu se z webu volá se SPRÁVNÝM POČTEM argumentů', () => {
  // WebView hledá metodu podle jména I počtu argumentů. Jiný počet = „metoda
  // neexistuje", výjimka v JS — a hlídání výstrah se TIŠE nezapne. Do 10. 10.
  // 2026 se `hlidejVystrahy` rozšiřovala o bouřku (R37): bez tohohle testu
  // by stačilo zapomenout na jednu stranu.
  const most = KT('MostDoWebu.kt');
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const metody = [...most.matchAll(/@JavascriptInterface\s+fun (\w+)\(/g)];
  assert.ok(metody.length >= 10, 'most nemá metody? hledač se rozbil');
  let overeno = 0;
  for (const m of metody) {
    const jmeno = m[1];
    const parametry = pocetArgumentu(vZavorce(most, m.index + m[0].length));
    for (const v of app.matchAll(new RegExp(`\\.${jmeno}\\(`, 'g'))) {
      const argumenty = pocetArgumentu(vZavorce(app, v.index + v[0].length));
      assert.equal(argumenty, parametry, `${jmeno}: web posílá ${argumenty}, obal čeká ${parametry}`);
      overeno++;
    }
  }
  assert.ok(overeno >= 10, `ověřilo se jen ${overeno} volání — hledač volání se rozbil`);
});

test('počítadlo argumentů nepočítá čárky v závorkách, řetězcích ani tu poslední', () => {
  assert.equal(pocetArgumentu(''), 0);
  assert.equal(pocetArgumentu('a, tf(\'x\', { a: 1, b: 2 }), "c,d",'), 3);
  assert.equal(pocetArgumentu('\n  lat: Double,\n  lon: Double,\n'), 2);
});

test('🚨 každé hlídané místo má vlastní id upozornění — výstraha, bouřka a zprávy se nepřepíšou', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  const od = Number(/ID_MISTA_OD\s*=\s*(\d+)/.exec(kt)?.[1]);
  assert.ok(od >= 1000, 'pod tím leží zprávy (2, 3), budíky a staré id 1 a 4');
  // Id z KLÍČE místa, ne z pořadí: přidané místo nesmí posunout ostatní.
  const fn = /fun idUpozorneni[\s\S]*?\n {4}\}/.exec(kt)?.[0] || '';
  assert.match(fn, /klicMista\(m\)\.hashCode\(\)/);
  // Po trojicích (`R42`): výstraha, bouřka (+1), začátek deště (+2).
  assert.match(fn, /\* 3/, 'id po trojicích: výstraha, bouřka +1, déšť +2');
  assert.match(fn, /while \(id in pouzite\) id \+= 3/, 'srážka dvou míst se rozstrčí');
  assert.match(kt, /zpracujVystrahy\(ctx, m, id\[i\], it\)/);
  assert.match(kt, /zpracujBourku\(ctx, m, id\[i\] \+ 1, it, ted\)/);
  assert.match(kt, /zpracujDest\(ctx, m, id\[i\] \+ 2,/);
  // 🚨 Hlídané cesty (`R41`) mají id POD rozsahem míst — jinak by upozornění
  // cesty přepsalo výstrahu místa se stejným číslem.
  const cesty = bezKomentaru(KT('Cesty.kt'));
  const zaklad = Number(/ID_ZAKLAD\s*=\s*(\d+)/.exec(cesty)?.[1]);
  const max = Number(/MAX_CEST\s*=\s*(\d+)/.exec(cesty)?.[1]);
  assert.ok(zaklad > 4 && zaklad + max <= od, `id cest ${zaklad}…${zaklad + max} zasahují do míst od ${od}`);
  assert.ok(!/ID_VYSTRAHA|ID_BOURKA/.test(kt), 'společné id pro všechna místa by přepisovalo jedno místo druhým');
});

test('🚨 obal o bouřce NIC nerozhoduje — ptá se serveru a zvoní hotovou větou', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /api\/storm/);
  assert.match(kt, /optString\("text"\)/, 'věta chodí ze serveru');
  assert.match(kt, /optLong\("tichoMin"/, 'ticho po bouřce určuje server');
  for (const zakazane of ['dBZ', 'PRAH', 'souvisl', 'nowcast']) {
    assert.ok(!kt.includes(zakazane), `obal počítá radar sám: ${zakazane}`);
  }
});

test('🚨 kontrola jde budíkem i v hlubokém spánku, budík se hned nasadí znovu', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /setAndAllowWhileIdle/, 'periodická práce sama se v Doze odkládá o hodinu i víc');
  assert.ok(!kt.includes('setExactAndAllowWhileIdle'), 'přesný budík chce zvláštní oprávnění');
  const prijemce = /class BudikVystrah[\s\S]*?\n\}/.exec(kt)?.[0] || '';
  assert.match(prijemce, /zkontrolujHned\(/);
  assert.match(prijemce, /naplanujBudik\(/, 'bez přeplánování by budík zazvonil jednou');
  assert.match(KT('Zpravy.kt'), /class PoRestartu[\s\S]*Vystrahy\.naplanujBudik/,
    'po restartu telefonu by řetěz kontrol nenavázal');
  const manifest = readFileSync(MANIFEST, 'utf8');
  assert.match(manifest, /<receiver android:name="\.BudikVystrah" android:exported="false"/);
  // Play pouští REQUEST_IGNORE_BATTERY_OPTIMIZATIONS jen vybraným druhům
  // appek. Do nastavení baterie vede tlačítko, ne žádost.
  assert.ok(!manifest.includes('REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'));
});

test('🚨 „poslední kontrola" se zapíše jen tehdy, když došlo VŠECHNO hlídané', () => {
  // Jinak by nastavení hlásilo „před chvílí", zatímco by se bouřka nehlídala.
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  // Radar = bouřky NEBO začátek deště (`R42`) — chodí v téže odpovědi.
  assert.match(kt, /val radar = co\.bourky \|\| co\.dest/);
  assert.match(kt, /val vsechnoDoslo = vystrahy != null && \(!radar \|\| bourky != null\)/);
  assert.match(kt, /if \(vsechnoDoslo\) prefs\.edit\(\)\.putLong\(KLIC_KONTROLA/);
});

test('🚨 zpráva zapíše, PROČ nepřišla — budík, síť, prázdno, zákaz', () => {
  const kt = bezKomentaru(KT('Zpravy.kt'));
  const prijemce = /class BudikZprav[\s\S]*?\n\}/.exec(kt)?.[0] || '';
  assert.match(prijemce, /zapisBudik\(/, 'bez času budíku nejde poznat, jestli vůbec zazvonil');
  for (const v of ['"sit"', '"prazdne"', '"zakazano"', '"ok"']) assert.ok(kt.includes(v), v);
  // A web pro každý důvod umí větu.
  const cs = readFileSync(join(WEB, 'lib', 'lang', 'cs.js'), 'utf8');
  for (const v of ['zakazano', 'prazdne', 'sit']) assert.match(cs, new RegExp(`${v}: '`), `chybí věta pro ${v}`);
});

/* ============================================================
   WIDGET NA PLOŠE (R29)
   ============================================================ */

const WIDGET_KT = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src',
  'main', 'java', 'com', 'meteotrace', 'PocasiWidget.kt');
const RES = join(dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src', 'main', 'res');

test('🚨 widget o počasí NIC nerozhoduje — obsah i barvy skládá server', () => {
  const kt = bezKomentaru(readFileSync(WIDGET_KT, 'utf8'));
  for (const zakazane of ['weather_code', 'temperature_2m', '°C', 'Zataženo', 'Overcast', 'thunderstorm']) {
    assert.ok(!kt.includes(zakazane), `obal si skládá počasí sám: ${zakazane}`);
  }
  assert.match(kt, /api\/widget/, 'obal se musí ptát serveru');
  assert.match(kt, /optJSONObject\("pozadi"\)/, 'i barvy oblohy chodí ze serveru');
});

test('🚨 každý prvek, na který widget sahá, v rozvržení OPRAVDU JE', () => {
  // Nastavení textu na prvek, který v rozvržení chybí, shodí CELÝ widget —
  // launcher místo něj ukáže „Widget nelze načíst". A pozná se to až na
  // telefonu, protože kompilátor ani samotest webu to nevidí.
  // 🚨 Bez komentářů: vysvětlivka u varianty (a je jich tam potřeba) obsahuje
  // čárky a rozbila by hledání. 23. 9. 2026 to test nahlásil jako „našel jsem
  // jen 3 varianty" — tedy jako vadu v kódu, ne v sobě.
  const kt = bezKomentaru(readFileSync(WIDGET_KT, 'utf8'));
  const varianty = [...kt.matchAll(/Varianta\(\s*R\.layout\.(\w+),[^,]+,[^,]+,\s*setOf\(([^)]*)\)/g)];
  assert.ok(varianty.length >= 4, `našel jsem jen ${varianty.length} variant rozvržení`);
  for (const [, layout, ids] of varianty) {
    const xml = readFileSync(join(RES, 'layout', `${layout}.xml`), 'utf8');
    // Bez těchhle dvou widget nejde vůbec: pozadí se nastavuje vždycky
    // a klepnutí visí na kořeni.
    for (const id of ['w_pozadi']) {
      assert.ok(xml.includes(`"@+id/${id}"`), `${layout}: chybí ${id}`);
    }
    assert.match(xml, /android:id="@android:id\/background"/, `${layout}: kořen nemá @android:id/background`);
    for (const id of ids.match(/R\.id\.(\w+)/g).map((s) => s.slice(5))) {
      // ⚠️ `includes`, ne RegExp: `@\+id` v šabloně je snadné zkazit (heredoc
      // to 22. 9. 2026 udělal) a z „+" se pak stane „jeden nebo víc zavináčů".
      assert.ok(xml.includes(`"@+id/${id}"`), `${layout}: kód sahá na ${id}, v rozvržení není`);
    }
  }
});

test('🚨 staré číslo se nevydává za čerstvé — čas načtení je vidět a po 3 h varuje', () => {
  const kt = readFileSync(WIDGET_KT, 'utf8');
  assert.match(kt, /STARE_MS = 3 \* 60 \* 60 \* 1000L/);
  assert.match(kt, /"⚠ \$cas"/, 'stará data musí mít výstrahu u času');
  assert.match(kt, /h\.optLong\("ms"\) <= ted\) continue/, 'uplynulé hodiny se nesmí ukazovat');
  assert.match(kt, /optLong\("vetaDo"/, 'věta o srážkách se po své platnosti nesmí opakovat');
});

test('🚨 bez widgetu na ploše se nic nestahuje', () => {
  const kt = readFileSync(WIDGET_KT, 'utf8');
  const prace = /class ObnovaWidgetu[\s\S]*?override suspend fun doWork\(\): Result \{([\s\S]*?)\n        \}/.exec(kt)?.[1] || '';
  assert.match(prace.split('\n').slice(0, 4).join('\n'), /if \(!maWidgety\(ctx\)\) return Result\.success\(\)/,
    'kdo widget nemá, nesmí kvůli němu platit baterií ani daty');
  assert.match(kt, /override fun onDisabled[^\n]*Widget\.zrus/, 'po odebrání posledního widgetu se obnova ruší');
});

test('widget je v manifestu, neveřejný, a po restartu ho obnoví WorkManager', () => {
  const manifest = readFileSync(MANIFEST, 'utf8');
  assert.match(manifest, /<receiver android:name="\.PocasiWidget" android:exported="false">[\s\S]*?APPWIDGET_UPDATE[\s\S]*?@xml\/widget_pocasi_info/);
  const info = readFileSync(join(RES, 'xml', 'widget_pocasi_info.xml'), 'utf8');
  // Stohování se systémovým počasím (Samsung) chce tutéž mřížku: 4 × 2.
  assert.match(info, /targetCellWidth="4"/);
  assert.match(info, /targetCellHeight="2"/);
  assert.match(info, /resizeMode="horizontal\|vertical"/, 'bez změny velikosti nejde na 4 × 1');
  assert.match(info, /updatePeriodMillis="0"/, 'obnovu řídí WorkManager, ne systém');
});

test('🚨 anglické texty obalu drží krok s českými', () => {
  const jmena = (cesta) => [...readFileSync(cesta, 'utf8').matchAll(/<string name="(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(jmena(join(RES, 'values-en', 'strings.xml')), jmena(join(RES, 'values', 'strings.xml')));
});

test('🚨 web posílá widgetu POSLEDNÍ POLOHU i se jménem (R25)', () => {
  const app = readFileSync(join(WEB, 'app.js'), 'utf8');
  const fn = /function zapisWidget\(\) \{([\s\S]*?)\n\}/.exec(app)?.[1] || '';
  assert.match(fn, /isUsablePoint\(state\.fix\)\s*\?/, 'poloha telefonu má přednost před místem z meteostanice');
  assert.match(fn, /nastavWidget\(bod\.lat, bod\.lon, bod\.name/, 'bez jména by widget nepoznal, pro jaké místo je');
});

test('🚨 po startu se obalu připomene nastavení zpráv i widgetu', () => {
  // Značka DONATE-COMEBACK visela do 22. 9. 2026 omylem u `zapisZpravy()`:
  // při návratu daru by se podle ní smazal řádek, bez kterého ranní zprávy
  // po reinstalaci tiše přestanou chodit. Dar je zpátky — řádek musí zůstat.
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const start = /zapniHodnoceni\(\);[\s\S]*?\$\('btn-donate'\)/.exec(app)?.[0] || '';
  assert.match(start, /^\s*zapisZpravy\(\);$/m, 'start nepřipomíná obalu ranní a večerní zprávy');
  assert.match(start, /^\s*zapisWidget\(\);$/m, 'start nepřipomíná obalu widget');
});

/* ============================================================
   HLÍDANÁ MÍSTA (R38)
   ============================================================ */

test('🚨 obal se ptá na VŠECHNA místa jedním dotazem — ne dotazem za každé místo', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /"\/api\/warnings\?mista=\$\{mista\(co\)\}"/);
  assert.match(kt, /"\/api\/storm\?mista=\$\{mista\(co\)\}"/);
  assert.ok(!/lat=\$\{/.test(kt), 'dotaz za jedno místo zůstal');
  // Tvar bodu musí projít `mistaZDotazu` na serveru: tečka (Locale.ROOT), 4 desetinná.
  assert.match(kt, /String\.format\(Locale\.ROOT, "%\.4f,%\.4f", it\.lat, it\.lon\)/);
  assert.match(kt, /joinToString\(";"\)/);
});

test('🚨 odpověď s jiným počtem míst se nepáruje — jako by nedošla', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /optJSONArray\("mista"\)/);
  assert.match(kt, /takeIf \{ it\.length\(\) == pocet \}/);
});

test('🚨 strop hlídaných míst je v obalu, webu i na serveru TÝŽ', async () => {
  const { MAX_HLIDANYCH } = await import('../web/lib/watched-places.js');
  assert.equal(Number(/const val MAX_MIST = (\d+)/.exec(KT('Vystrahy.kt'))?.[1]), MAX_HLIDANYCH);
});

test('🚨 paměť ohlášeného je pro každé místo zvlášť — výstraha pro domov není ohlášená pro Plzeň', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /val pamet = PAMET_VYSTRAH \+ klicMista\(m\)/);
  assert.match(kt, /val pamet = PAMET_BOURKY \+ klicMista\(m\)/);
  assert.match(kt, /putStringSet\(pamet,/);
  // Staré společné klíče smí zůstat jen v převodu z 0.28.0.
  const mimoPrevod = kt.replace(/private fun prevedStare[\s\S]*?\n {4}\}/, '');
  assert.ok(!/"oznamene"|"bourkaVidenaMs"/.test(mimoPrevod), 'společná paměť pro všechna místa zůstala');
});

test('🚨 hlídání z 0.28.0 se po aktualizaci převede — nestojí, dokud člověk appku neotevře', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  const prevod = /private fun prevedStare[\s\S]*?\n {4}\}/.exec(kt)?.[0] || '';
  assert.match(prevod, /PAMET_VYSTRAH \+ klic/, 'paměť ohlášených výstrah se přenese k místu');
  assert.match(prevod, /PAMET_BOURKY \+ klic/);
  assert.match(prevod, /putString\(KLIC_HLIDANI/);
  // Převádí se při čtení i před zápisem nového zadání.
  assert.match(/private fun hlidane\([\s\S]*?\n {4}\}/.exec(kt)?.[0] || '', /prevedStare\(p\)/);
  assert.match(/fun hlidej\(ctx[\s\S]*?\n {4}\}/.exec(kt)?.[0] || '', /prevedStare\(prefs\)/);
});

test('🚨 nečitelné zadání hlídání VYPNE — staré by hlídalo místa, která web už nehlídá', () => {
  const most = bezKomentaru(KT('MostDoWebu.kt'));
  const fn = /fun hlidejMista\(zadani: String\)[\s\S]*?\n {4}\}/.exec(most)?.[0] || '';
  assert.match(fn, /if \(co == null\) Vystrahy\.nehlidej\(ctx\) else Vystrahy\.hlidej\(ctx, co\)/);
});

test('web posílá obalu hlídaná místa (zvonek) a obal je čte týmiž jmény', () => {
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapisHlidani\(\)[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /hlidanaMista\(state\.places, state\.hlidana, state\.place\)/);
  assert.match(fn, /most\.hlidejMista\(JSON\.stringify\(/);
  const kt = KT('Vystrahy.kt');
  for (const k of ['lat', 'lon', 'jmeno', 'nadpis', 'nadpisBourka', 'lang', 'prah', 'bourky', 'mista']) {
    assert.match(fn, new RegExp(`\\b${k}:`), `web neposílá ${k}`);
    assert.match(kt, new RegExp(`opt(String|Double|Boolean|JSONArray)\\("${k}"`), `obal nečte ${k}`);
  }
});

/* ============================================================
   SPRÁVA MÍST A TRAS — JEDNA PODOBA

   Miki 13. 10. 2026: *„každý pes jiná ves… u tras je ikona koše a u míst
   je odebrat tlačítko… má to být prostě stejné všude, konzistentní
   design!"* Dvě správy téhož „co mám uložené" se rozešly tiše: každá měla
   vlastní kód, takže změna v jedné druhou minula. Hlídá se proto, že obě
   stojí na TÝCHŽ stavebních kusech.
   ============================================================ */

test('🚨 místa i trasy se spravují týmž řádkem a týmž košem', () => {
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  for (const jmeno of ['renderManage', 'renderManageRoutes']) {
    const fn = new RegExp(`function ${jmeno}\\(\\)[\\s\\S]*?\\n\\}`).exec(app)?.[0] || '';
    assert.ok(fn, `${jmeno} nenalezena`);
    assert.match(fn, /radekSpravyPolozky\(\{/, `${jmeno} si staví řádek po svém`);
    assert.doesNotMatch(fn, /createElement\('button'\)|el\('button'/,
      `${jmeno} si staví vlastní tlačítko — koš má být společný`);
  }
  // Koš vzniká na JEDNOM místě a je to kresba, ne emoji.
  assert.equal(app.match(/'manage-remove'/g)?.length, 1, 'tlačítko koše vzniká víc než jednou');
  const radek = /function radekSpravyPolozky\([\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(radek, /tlacitkoKose\(/, 'řádek správy nemá koš');
  assert.ok(!app.includes('🗑'), 'koš z emoji si kreslí systém a do motivu se nepřebarví');
});

test('🚨 mazání se potvrzuje Ano / Ne — koš sám nemaže, u míst ani u tras', () => {
  // Miki 13. 10. 2026: *„smazání místa bych nechal odsouhlasit Ano/Ne, aby
  // nezmizelo jen po jediném stisku."* Druhé klepnutí na TOTÉŽ místo se
  // udělá i samo (dvojklepnutí) — proto ne „klepni ještě jednou".
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const kos = /function tlacitkoKose\([\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.ok(kos, 'tlacitkoKose nenalezena');

  // Koš jen otevře otázku; smaže teprve „Ano".
  const naKos = /btn\.addEventListener\('click', \(\) => \{[\s\S]*?\n {2}\}\);/.exec(kos)?.[0] || '';
  assert.ok(naKos, 'koš nemá obsluhu klepnutí');
  assert.doesNotMatch(naKos, /smaz\(/, 'koš maže sám, bez Ano / Ne');
  assert.match(kos, /ano\.addEventListener\('click', \(\) => smaz\(\)\)/, 'maže něco jiného než „Ano"');
  assert.equal(kos.match(/smaz\(/g)?.length, 1, 'smazat smí jen jedna cesta — „Ano"');

  // ⚠️ „Ne" je poslední, tedy vpravo na místě koše (měří `layout.html`).
  assert.match(kos, /el\('div', 'manage-potvrzeni', \[[\s\S]*?, ano, ne,?\s*\]\)/,
    'pořadí v otázce musí být Ano, pak Ne — Ne na místě koše');
  // Ohnisko na „Ne": Enter omylem nic nesmaže.
  assert.match(naKos, /ne\.focus\(\)/, 'ohnisko po otevření otázky není na „Ne"');
  // Otevřená otázka smí být jen jedna v celém dialogu.
  assert.match(naKos, /\(btn\.closest\('dialog'\) \|\| document\)\.querySelectorAll\('\.manage-potvrzeni:not\(\[hidden\]\)'\)/,
    'zavírají se otázky jen v části dialogu');
});

test('🚨 každý list se zavírá i klepnutím vedle a odpalcováním — ne jen křížkem', () => {
  // Miki 13. 10. 2026: *„klepnutí palcem vedle nastavení… by ho taky asi
  // mělo zavřít, ne? A odpalcování zprava doleva?"* — a stejně u všech
  // listů, jinak je to zase každý pes jiná ves.
  const html = readFileSync(join(WEB, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const dialogy = [...html.matchAll(/<dialog\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(dialogy.length >= 3, 'dialogy nenalezeny');
  for (const d of dialogy) {
    assert.match(d, /class="sheet"/, `${d} není list — zavírání by ho minulo`);
  }

  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapojZavirani\(\)[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /document\.querySelectorAll\('dialog\.sheet'\)/, 'zavírání nejde přes všechny listy');
  assert.match(fn, /createSwipe\(\)/, 'odpalcování nestojí na `lib/sheet-swipe.js`');
  // ⚠️ Vedle musí dotyk ZAČÍT i skončit — tah z pole na podklad nesmí zavřít.
  assert.match(fn, /if \(zacalVedle && e\.target === d && vedle\(e\)\) d\.close\(\);/,
    'klepnutí vedle se nehlídá od začátku dotyku');
  assert.match(app, /\n {2}zapojZavirani\(\);/, 'zavírání se při startu nezapojí');
});

test('záhlaví sloupců mají místa i trasy, se stejnými sloupci', () => {
  const html = readFileSync(join(WEB, 'index.html'), 'utf8');
  const sloupce = (id) => {
    const blok = new RegExp(`<div class="manage-hlavicka" id="${id}"[\\s\\S]*?</div>`).exec(html)?.[0] || '';
    return [...blok.matchAll(/<span( class="([^"]*)")?/g)].map((m) => m[2] || 'popisek');
  };
  assert.deepEqual(sloupce('places-hlavicka'), ['popisek', 'popisek', 'manage-hlavicka-hlidat', 'manage-hlavicka-kos']);
  assert.deepEqual(sloupce('routes-hlavicka'), sloupce('places-hlavicka'));
});

/* ============================================================
   HLÍDANÁ CESTA (R41)

   Web a obal si předávají jeden JSON. Rozejít se v jménu pole znamená, že
   obal cestu tiše zahodí — a upozornění prostě nepřijde.
   ============================================================ */

test('🚨 web posílá obalu hlídané cesty a obal je čte týmiž jmény', () => {
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapisCesty\(\)[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /most\.hlidejCesty\(JSON\.stringify\(/);
  const kt = KT('Cesty.kt');
  for (const k of ['klic', 'nadpis', 'cas', 'dny', 'jen', 'body']) {
    assert.match(fn, new RegExp(`\\b${k}[:,]`), `web neposílá ${k}`);
    assert.match(kt, new RegExp(`opt(String|Int|Boolean|JSONArray)\\("${k}"`), `obal nečte ${k}`);
  }
  for (const k of ['lang', 'units', 'cesty']) {
    assert.match(fn, new RegExp(`\\b${k}:`), `web neposílá ${k}`);
    assert.match(kt, new RegExp(`opt(String|JSONArray)\\("${k}"`), `obal nečte ${k}`);
  }
});

test('předstih upozornění je v obalu i na webu týž', async () => {
  const { PREDSTIH_MIN } = await import('../web/lib/route-watch.js');
  const kt = KT('Cesty.kt');
  assert.match(kt, new RegExp(`const val PREDSTIH_MIN = ${PREDSTIH_MIN}\\b`));
});

test('🚨 budík cesty je neveřejný a po restartu se obnoví', () => {
  const manifest = readFileSync(MANIFEST, 'utf8');
  assert.match(manifest, /<receiver android:name="\.BudikCesty" android:exported="false"/,
    'budík cesty chybí v manifestu, nebo je veřejný');
  const zpravy = bezKomentaru(readFileSync(ZPRAVY, 'utf8'));
  assert.match(/class PoRestartu[\s\S]*?\n\}/.exec(zpravy)?.[0] || '', /Cesty\.naplanuj\(ctx\)/,
    'po restartu by hlídané cesty tiše přestaly');
  const kt = bezKomentaru(KT('Cesty.kt'));
  assert.match(/class BudikCesty[\s\S]*?\n\}/.exec(kt)?.[0] || '', /Cesty\.naplanuj\(ctx\)/,
    'bez přeplánování by upozornění přišlo jednou a pak nikdy');
});

test('obal se ptá na tutéž službu, kterou server zná', async () => {
  const { UPSTREAMS } = await import('../web/lib/upstreams.js');
  const kt = KT('Cesty.kt');
  assert.match(kt, /"\/api\/cesta\?body=/);
  for (const p of ['body', 'odjezd', 'lang', 'units', 'jen', 'posun']) {
    assert.ok(UPSTREAMS.cesta.params.includes(p), `server nepřijímá ${p}`);
    assert.match(kt, new RegExp(`[?&]${p}=`), `obal neposílá ${p}`);
  }
});

/* ============================================================
   ZAČÁTEK DEŠTĚ (R42)
   ============================================================ */

test('🌧 web posílá obalu volbu deště a nadpis, obal je čte týmiž jmény', () => {
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapisHlidani\(\)[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /dest: state\.dest === true/);
  assert.match(fn, /nadpisDest: tf\('rain\.title'/);
  const kt = KT('Vystrahy.kt');
  assert.match(kt, /optBoolean\("dest"/);
  assert.match(kt, /optString\("nadpisDest"\)/);
});

test('❄ sníh má vlastní nadpis: web ho posílá, obal ho čte, ukládá a vybírá podle druhu ze serveru', () => {
  // Miki 30. 11. 2026: „nerozlišuje to srážky na déšť a sníh". Věta ze
  // serveru o sněhu mluvila od R49, nadpis ale pořád hlásil „Déšť".
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  const fn = /function zapisHlidani\(\)[\s\S]*?\n\}/.exec(app)?.[0] || '';
  assert.match(fn, /nadpisSnih: tf\('rain\.snowTitle'/);
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /nadpisSnih = m\.optString\("nadpisSnih"\)/, 'obal nadpis sněhu nečte');
  assert.match(kt, /\.put\("nadpisSnih", m\.nadpisSnih\)/, 'obal nadpis sněhu neuloží — po restartu telefonu by zmizel');
  const zvon = /private fun zpracujDest[\s\S]*?\n {8}\}/.exec(kt)?.[0] || '';
  assert.match(zvon, /if \(o\.optString\("druh"\) == "snih"\) m\.nadpisSnih\.ifBlank \{ m\.nadpisDest \} else m\.nadpisDest/);
  for (const soubor of ['values/strings.xml', 'values-en/strings.xml']) {
    const xml = readFileSync(join(RES, soubor), 'utf8');
    const jmeno = /name="kanal_dest">([^<]*)</.exec(xml)?.[1] || '';
    assert.match(jmeno, /sněž|snow/i, `${soubor}: kanál se jmenuje jen podle deště: „${jmeno}"`);
  }
});

test('🗺 offline mapa: protokol se dívá do telefonu DŘÍV než na síť, bez sítě vrátí uložený popis archivu', () => {
  const map = bezKomentaru(readFileSync(join(WEB, 'map.js'), 'utf8'));
  const proto = /maplibregl\.addProtocol\('pmtiles', async \(params, abort\) => \{[\s\S]*?\n {6}\}\);/.exec(map)?.[0] || '';
  assert.ok(proto, 'protokol pmtiles není obalený');
  const iUloz = proto.indexOf('offline.najdiDlazdici(');
  const iSit = proto.indexOf('zaklad.tilev4(');
  assert.ok(iUloz > 0 && iSit > iUloz, 'uložená dlaždice se musí hledat PŘED sítí');
  assert.match(proto, /catch \(e\) \{[\s\S]*?offline\.najdiTileJson\(u\.url\)/,
    'bez sítě nepřijde popis archivu — a bez něj ani dlaždice, které telefon má');
});

test('🗺 nepovedené nebo zrušené stahování po sobě uklidí — napůl stažená oblast se neuloží', () => {
  const st = bezKomentaru(readFileSync(join(WEB, 'offline-store.js'), 'utf8'));
  const fn = /export async function stahni\([\s\S]*?\n\}/.exec(st)?.[0] || '';
  // Oblast se zapíše až po posledním `zapis()`, a chyba vede na úklid.
  assert.ok(fn.lastIndexOf("tx('oblasti', 'readwrite'") > fn.lastIndexOf('await zapis();'),
    'oblast se nesmí zapsat dřív, než je staženo všechno');
  assert.match(fn, /catch \(e\) \{[\s\S]*?await uklid\(klice\.filter\(\(k\) => !jinde\.has\(k\)\)\)/,
    'chyba musí uklidit, co nepatří jiné oblasti');
  // Stahování se ptá Ano / Ne — „Ne" vpravo jako u mazání (`R39`).
  const app = bezKomentaru(readFileSync(join(WEB, 'app.js'), 'utf8'));
  assert.match(app, /volby\.replaceChildren\(ano, ne\)/);
});

test('🚨 změněné hlídání se zkontroluje HNED — stejné zadání kontrolu nespouští', () => {
  // Emulátor 13. 10. 2026: zapnutý déšť čekal na další budík (10–17 min)
  // a „začne pršet za 15 minut" by přišlo, až by pršelo.
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  const hlidej = /fun hlidej\(ctx: Context, co: Hlidane\)[\s\S]*?\n {4}\}/.exec(kt)?.[0] || '';
  assert.match(hlidej, /val zmena = nove != prefs\.getString\(KLIC_HLIDANI, null\)/);
  assert.match(hlidej, /if \(zmena\) zkontrolujHned\(ctx\)/);
  assert.ok(!/^\s*zkontrolujHned\(ctx\)\s*$/m.test(hlidej), 'kontrola bez podmínky by běžela při každém načtení stanice');
  // A čerstvá kontrola z doby PŘED změnou ji nezablokuje.
  assert.match(kt, /posledni >= zmena\) \{\s*return Result\.success\(\)/);
});

test('🌧 déšť má vlastní kanál s nižší důležitostí a mlčí, když u místa hlásí bouřku', () => {
  const kt = bezKomentaru(KT('Vystrahy.kt'));
  assert.match(kt, /KANAL_DEST = "dest"/);
  assert.match(kt, /KANAL_DEST,\s*ctx\.getString\(R\.string\.kanal_dest\),\s*NotificationManager\.IMPORTANCE_DEFAULT/);
  const fn = /private fun zpracujDest[\s\S]*?\n {8}\}/.exec(kt)?.[0] || '';
  assert.match(fn, /if \(stav != "dest" \|\| bourka \|\| ted - naposledy <= ticho\) return/,
    'déšť se hlásí jen jednou za ticho a ne vedle bouřky');
  // Paměť deště se počítá i z „prsi" — v přeháňkách by jinak zvonilo pořád.
  assert.match(fn, /if \(stav != "dest" && stav != "prsi"\) return/);
  // A zvoní OPRAVDU na kanál deště, ne na kanál výstrah s vysokou důležitostí.
  assert.match(fn, /zazvon\(ctx, id, nadpis\.ifBlank \{ m\.nadpis \}, text, KANAL_DEST\)/,
    'déšť zvoní kanálem výstrah — vyrušil by jako bouřka a nedal by se vypnout zvlášť');
  for (const soubor of ['values/strings.xml', 'values-en/strings.xml']) {
    const xml = readFileSync(join(RES, soubor), 'utf8');
    assert.match(xml, /name="kanal_dest"/, `${soubor}: chybí jméno kanálu deště`);
  }
});
