/**
 * Vyrobí ikony appky z jedné vektorové předlohy.
 *
 * ⚠️ JEDNORÁZOVÝ KROK, ne součást běhu: `npm run icons`. Výsledné PNG se
 * commitují, protože prohlížeč je potřebuje hned při instalaci na plochu
 * a Safari na iPhonu **SVG jako ikonu nepřijme**.
 *
 * ⚠️ Žádná knihovna na obrázky (`R0`). Kreslí se Chromem, který v systému
 * stejně je — týž most jako u screenshotů a měření mapy.
 *
 * ────────────────────────────────────────────────────────────────────────
 * 🚨 MASKOVATELNÁ IKONA NENÍ TÁŽ IKONA JEN VĚTŠÍ.
 *
 * Android si ikonu ořízne do tvaru, který si uživatel zvolil (kruh, čtverec
 * se zaoblením, kapka). Bezpečná je jen vnitřní kružnice o průměru 80 %
 * plochy — co je za ní, může zmizet. Kresba se proto u `maskable` zmenší,
 * aby se do bezpečné zóny vešla celá.
 *
 * Kdyby se použila táž ikona, přišla by kapka na kruhové masce o špičku
 * a nikdo by nevěděl proč.
 *
 * ♻️ **Od 23. 9. 2026 se nezmenšuje, ale OŘEZÁVÁ** (viz `vyrez` níž).
 * Zmenšování nechávalo kolem kresby lem barvy pozadí stránky — u ploché
 * modré to nebylo poznat, u přechodu oblohy z toho byl šev. Ořez přes
 * `viewBox` navíc dělá přesně to, co dělá launcher, takže ikona na webu
 * vypadá jako ta na ploše telefonu. Hlídá `test/selftest-ikona.mjs`.
 * ────────────────────────────────────────────────────────────────────────
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { withPage, smazSlozku } from './browser.mjs';

const KOREN = resolve(import.meta.dirname, '..');
const PREDLOHA = join(KOREN, 'web', 'icons', 'icon.svg');
const CIL = join(KOREN, 'web', 'icons');

/**
 * Co se vyrábí.
 *
 * ════════════════════════════════════════════════════════════════════════
 * 🚨 `vyrez` = KOLIK ZE 108 JE VIDĚT. A není to jen tak nějaké číslo.
 *
 * Předloha je kreslená jako **androidí adaptivní ikona**: plátno má 108,
 * ale launcher z něj ukazuje jen vnitřních **72** — zbytek je nájezd pro
 * masku a paralaxu. Kresba proto sedí v kruhu o poloměru 33, což na ploše
 * telefonu vyplní kolečko skoro celé.
 *
 * Kdo tutéž předlohu vykreslí přes CELÝCH 108, dostane týž motiv o třetinu
 * menší, obklopený okrajem, který na telefonu nikdo nevidí. Michal
 * 23. 9. 2026: *„hlavní motiv v obrovské ikoně je děsně malinký."*
 *
 * · běžné ikony (web, iPhone) → `vyrez: 72`, tedy TOTÉŽ, co ukazuje launcher
 * · maskovatelná ikona        → `vyrez: 108`; ta se bude ořezávat znovu
 *   a bezpečný je u ní kruh o průměru 80 % plochy
 * ════════════════════════════════════════════════════════════════════════
 */
const IKONY = [
  { soubor: 'icon-192.png', px: 192, vyrez: 92 },
  { soubor: 'icon-512.png', px: 512, vyrez: 92 },
  { soubor: 'icon-maskable-512.png', px: 512, vyrez: 108 },
  // iPhone: Safari chce PNG a nemá rád průhlednost — pozadí je plné.
  { soubor: 'apple-touch-icon.png', px: 180, vyrez: 92 },
];

/** Stránka, ze které se fotí: jedna ikona přes celé okno, nic víc. */
function stranka(svg, px, vyrez) {
  // ⚠️ Výřez se dělá přes `viewBox`, ne zvětšením kresby: přechod oblohy je
  // v souřadnicích plátna (`userSpaceOnUse`), takže se ořízne stejně jako
  // na telefonu — a ikona na webu vypadá jako ta na ploše.
  const okraj = (108 - vyrez) / 2;
  const orez = svg.replace('viewBox="0 0 108 108"', `viewBox="${okraj} ${okraj} ${vyrez} ${vyrez}"`);
  return `<!doctype html><meta charset="utf-8">
<style>
  /* Horní barva oblohy z předlohy — vidět není, kresba plochu pokryje celou. */
  html, body { margin: 0; padding: 0; background: #0E5490; }
  .ram { width: ${px}px; height: ${px}px; display: grid; place-items: center; }
  svg { width: ${px}px; height: ${px}px; display: block; }
</style>
<div class="ram">${orez}</div>`;
}

async function main() {
  const svg = readFileSync(PREDLOHA, 'utf8').replace(/<!--[\s\S]*?-->/g, '').trim();
  mkdirSync(CIL, { recursive: true });
  const docasny = mkdtempSync(join(tmpdir(), 'mt-icons-'));

  try {
    for (const ikona of IKONY) {
      const html = join(docasny, `${ikona.soubor}.html`);
      writeFileSync(html, stranka(svg, ikona.px, ikona.vyrez), 'utf8');

      const data = await withPage(pathToFileURL(html).href, async (s) => {
        await s.send('Page.enable');
        // 🚨 Velikost okna NENÍ velikost plátna. `--window-size` je vnější
        // rozměr okna, takže skutečné plátno vyšlo nižší — a dole zbýval pruh
        // holého pozadí stránky. U ploché modré to nebylo poznat; jakmile
        // 23. 9. 2026 přibyl přechod oblohy, byl z toho viditelný šev.
        await s.send('Emulation.setDeviceMetricsOverride', {
          width: ikona.px, height: ikona.px, deviceScaleFactor: 1, mobile: false,
        });
        // ⚠️ `captureBeyondViewport: false` — jinak Chrome přifoukne obrázek
        // podle výšky dokumentu a ikona vyjde obdélníková.
        const { data: base64 } = await s.send('Page.captureScreenshot', {
          format: 'png',
          clip: { x: 0, y: 0, width: ikona.px, height: ikona.px, scale: 1 },
          captureBeyondViewport: false,
        });
        return base64;
      }, { width: ikona.px, height: ikona.px, webgl: false, timeoutMs: 30000 });

      if (!data) throw new Error(`Prohlížeč nevrátil ${ikona.soubor}`);
      const bajty = Buffer.from(data, 'base64');
      writeFileSync(join(CIL, ikona.soubor), bajty);
      console.log(`  ✓ ${ikona.soubor.padEnd(24)} ${ikona.px}×${ikona.px} px, ${(bajty.length / 1024).toFixed(1)} kB`);
    }
  } finally {
    // Uklidit i tehdy, když se ikona nepovede — jinak složka zůstane v Tempu.
    await smazSlozku(docasny);
  }
  console.log('\nHotovo — ikony jsou ve web/icons/.');
}

main().catch((e) => {
  console.error('Ikony se nepovedly:', e.message);
  process.exitCode = 1;
});
