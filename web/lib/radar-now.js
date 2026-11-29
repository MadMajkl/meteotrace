/**
 * „Teď" na meteostanici podle radaru ČHMÚ.
 *
 * ⚠️ ČISTÝ MODUL. Bez DOM, bez sítě. Dostane kód počasí z modelu a odpověď
 * `/api/storm` pro místo a řekne, jestli radar model přebije.
 *
 * ────────────────────────────────────────────────────────────────────────
 * PROČ
 *
 * Miki 26. 11. 2026: *„všechny appky hlásí sněžení … meteotrace nereaguje"*.
 * Políčko „teď" bralo počasí jen z modelu (Open-Meteo), a ten pro Horšovský
 * Týn hlásil zataženo, zatímco tam sněžilo. Radar ČHMÚ to viděl. Hlídání
 * srážek ze stejných snímků už sníh umělo (`R49`, `R50`), jen meteostanice
 * se ho neptala.
 *
 * 🚨 RADAR SMÍ SRÁŽKY PŘIDAT, NE UBRAT. Když model hlásí déšť nebo sníh
 * a radar u místa nic nevidí, platí model:
 *   · mřížka deště má práh 24 dBZ, slabý déšť (10–24 dBZ) v ní není,
 *   · slabé sněžení pod paprskem radar nevidí vůbec (Týn 26. 11. po 13:00,
 *     „pořád něco malinko padá" při 0 dBZ).
 * „Sucho" z radaru tedy neznamená sucho a „Jasno" z něj nikdy nevznikne.
 *
 * ⚠️ A když model srážky už hlásí, nechá se jeho kód. Ten nese sílu
 * („Silný déšť") a mřížka radaru zná jen „padá / nepadá".
 *
 * ⚠️ Druh srážek (sníh / déšť) neurčuje radar, ale teplota v místě
 * (`druh: 'snih'` ze serveru, `R49`). Bez ní je to déšť, jako u upozornění.
 * ────────────────────────────────────────────────────────────────────────
 */

'use strict';

import { jeSrazka } from './probes.js';
import { BLIZKO_KM } from './storm-watch.js';

/** Kódy WMO, které radar dosadí. Slabé, protože mřížka sílu nezná. */
export const KOD_SNIH = 71;
export const KOD_DEST = 61;
export const KOD_BOURKA = 95;

/**
 * Co hlásí radar přímo nad místem — nebo `null`, když nic, neví, nebo je
 * místo mimo snímek.
 *
 * 🚨 `nevim` a `mimo` NEJSOU sucho, ale tady na tom nezáleží: radar se
 * uplatní jen tehdy, když srážky VIDÍ. Jinak mluví model jako dřív.
 *
 * @param {object|null} radar  odpověď `/api/storm` pro jedno místo
 * @returns {'bourka'|'snih'|'dest'|null}
 */
export function coHlasiRadar(radar) {
  if (!radar || typeof radar !== 'object') return null;
  // Bouřka TADY, ne „blíží se": jádro do 3 km a teď (`R37`). Bouřka za
  // dvacet minut je upozornění, ne počasí za oknem.
  const b = radar.bourka;
  if (radar.stav === 'bourka' && b && b.za === 0 && Number(b.km) <= BLIZKO_KM) return 'bourka';

  const d = radar.dest;
  if (!d) return null;
  // „Prší" a „právě začalo" (`R50`). ⚠️ `stav: 'dest'` se `za: 0` BEZ
  // `zacalo` je předpověď, která už měla dorazit — ne pozorování.
  const padaTed = d.stav === 'prsi' || (d.stav === 'dest' && d.zacalo === true);
  if (!padaTed) return null;
  return d.druh === 'snih' ? 'snih' : 'dest';
}

/**
 * Kód počasí pro „teď" po zohlednění radaru.
 *
 * @param {number} kodModelu   `weather_code` z Open-Meteo
 * @param {object|null} radar  odpověď `/api/storm` pro místo
 * @returns {{code: number, podleRadaru: boolean}}
 */
export function kodTed(kodModelu, radar) {
  const jev = coHlasiRadar(radar);
  const beze = { code: kodModelu, podleRadaru: false };
  if (!jev) return beze;

  if (jev === 'bourka') {
    // Bouřku (95) i bouřku s kroupami (96, 99) už model zná — nechat.
    if ([95, 96, 99].includes(Number(kodModelu))) return beze;
    return { code: KOD_BOURKA, podleRadaru: true };
  }
  // Srážky už hlásí model → jeho kód má sílu, radarová mřížka ne.
  if (jeSrazka({ weather_code: kodModelu })) return beze;
  return { code: jev === 'snih' ? KOD_SNIH : KOD_DEST, podleRadaru: true };
}
