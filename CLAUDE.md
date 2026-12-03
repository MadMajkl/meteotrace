# MeteoTrace — pokyny pro Claude

Appka „počasí na trase": uživatel zadá start a cíl, appka ukáže počasí v bodech trasy
**v čase, kdy tam skutečně dorazí**. Plus meteostanice pro jedno místo.

## ⚠️ Nejdřív si přečti dokumentaci — je MIMO tohle repo

Leží v `..\dokumentace\` (tedy `C:\develop\meteotrace-pracovni\dokumentace\`):

| Soubor | Co v něm je |
|---|---|
| `02-rozhodnuti.md` | **Záznam rozhodnutí R0–R24 i s důvody. Čti jako první.** |
| `01-architektura.md` | Komponenty, hosting, náklady, proxy vrstva. **§4.2 = TOKY DAT: co se kam ptá a kdy** |
| `04-zadani.md` | Vstupní brief: co se staví, název, domény, zdroje dat |

**Bez přečtení `02-rozhodnuti.md` hrozí, že znovu otevřeš rozhodnutí, které už
padlo** — hlavně název (R9), PWA vs nativ (R1), proč ne Mapy.cz (R4) a proč se nestaví
vlastní předpověď (R5).

Nová rozhodnutí přidávej jako další záznam `R<n>`. **Stará nepřepisuj**, jen je označ jako
nahrazená (♻️) i s důvodem — historie úvah je cennější než čistý dokument.

## Řídící princip (R0)

Vždy technologicky špičkové řešení, které **co nejméně zastarává** a je **snadno
rozšiřitelné**. Co nejmenší závislost na třetích stranách — kde to jde, jít vlastní cestou
**i za cenu zvýšených nákladů**. **Nikdy quick win teď, který bude drahý v budoucnu.**

Sáhne-li se kvůli rychlosti startu po cizí službě, musí být **od začátku za abstrakcí
a vyměnitelná konfigurací**, ne přepisem.

## Architektura ve zkratce

- **Jádro = webová PWA**: vanilla JS/HTML/CSS, ES moduly, **žádný framework, žádný build krok**.
- **Android = tenký WebView obal.** Jeden zdroj pravdy jsou webové soubory v rootu repa;
  po každé změně sync do `android/app/src/main/assets/www/`.
  **Nikdy needituj kopie v `assets/www/` ani v `build/`.**
- **Klient nevolá cizí doménu pro DATA** — jen vlastní `/api/…` (R2). **Výjimkou jsou
  mapové dlaždice** (radar, podklad), které se stahují napřímo — viz R12. V appce to obsluhuje
  `WebViewAssetLoader` s vlastním `PathHandler`, na webu Netlify Function.
- Referenční jazyk je **`en`**, první překlad `cs`. Jednotky (°C/°F, km/h) jsou
  **samostatná osa, ne součást jazyka**.

## Pracovní pravidla

- **Editace přes Read/Edit (UTF-8)**, ne přes PowerShell `Get-Content`/`Set-Content` —
  rozbíjí to diakritiku.
- **🚨 Git: NIKDY NEPUSHOVAT, DOKUD MICHAL VÝSLOVNĚ NEŘEKNE.** Commit lokálně ano,
  průběžně. **Svolení k jednomu pushi neplatí pro další** — o každé odeslání ven
  si musí říct znovu (30. 8. 2026).
  **Proč: každý push spustí build na Netlify a ten žere kredity.** Není to jen
  otázka pracovní doby, je to peněžní strop. Sbírej změny a odešli je jedním
  pushem, až dá pokyn.
  U každé git operace vypiš přesné příkazy, které se pustí.
- **🕠 A i s pokynem platí okno: jen po 16:30 a jen ve všední dny**
  (pravidlo z 24. 8. 2026), pokud výslovně neřekne jinak.
- **Zprávu commitu piš do souboru** (`git commit -F <soubor>`, soubor přes Write) —
  heredoc v shellu žere zpětná lomítka a mrší diakritiku.
- **Verzi bumpovat až úplně nakonec**, na všech místech najednou.
- **Paritní test i18n je povinná brána** po každém zásahu do lokalizace.
- **Tón textů (Michal, 26. 8. 2026): živý, odlehčený, lehounce překvapivý** — ale
  **nikdy u výstrah, chyb a nebezpečí**. Věta musí vždy říct, co dělat; veselost se
  přidává k informaci, ne místo ní. Emoji jen výjimečně (dvě v celé appce).
- **Headless prohlížeč ani emulátor neodhalí chyby specifické pro WebView** ani skutečný
  výkon telefonu — na výkon se testuje na reálném zařízení (Samsung A53 = referenční
  střední třída, Z Fold 7 = vlajková loď a test skládacího displeje).

Vzorem procesu i architektury je Gulpka — `C:\develop\napij_se-pracovni\`, zejména
`napijse-poznamky\DOKUMENTACE-appka_b.md` a `skilly-claude-gulpka.md`.

## Aktuální stav (k 30. 8. 2026)

🌍 **Appka je venku na `https://meteotrace.com`** (Netlify, staví se samo z `main`).
APK pro terén: `npm run android -- --api=https://meteotrace.com`.

**Podrobný a průběžně vedený stav je v `..\dokumentace\03-vyvoj-progress.md` — čti ho,
tohle je jen shrnutí.**

| Hotovo | |
|---|---|
| Architektura (R1) | ověřená měřením: 60 FPS na Samsungu A53 |
| ETA jádro | `web/lib/eta.js` |
| Proxy vrstva | `server/proxy.js`, katalog zdrojů `web/lib/upstreams.js`, ověřená naživo |
| i18n, jednotky, kódy počasí | `web/lib/`, referenční jazyk **en** |
| Hodinová předpověď | 48 h, rolovací, s předělem dne |
| Meteostanice | `web/index.html` + `app.js`, ověřená naživo |
| Mapa se srážkovým radarem | `web/map.js`, ověřená naživo |
| **Počasí na trase — obrazovka** | `web/app.js` (záložka Trasa), logika v `route-adapter.js` + `route-view.js`; **klíč k ORS je v `.env`**, Praha → Brno vrací 205 km / 129 min |
| Trasa vzdušnou čarou | `web/lib/great-circle.js` — bez routeru, bez kvóty (lety, lodě, záchranná brzda) |
| Nadmořská výška bodů trasy | z odpovědi Open-Meteo, bez volání navíc |
| Hledání míst a **adres** (R14) | Pelias u HeiGIT + Open-Meteo jako záloha; řadí od nejbližšího podle vybraného místa nebo (je-li povolená) polohy ze zařízení |
| Ukládání míst | `web/lib/places.js` + správa v dialogu, ověřené naživo |
| Hranice ORP pro výstrahy | `web/lib/orp.js` + `web/data/orp-boundaries.js` (generuje `npm run orp`), viz R11 |
| Vlastní mapa (R3) | `web/data/cz.pmtiles` (2,2 GB, mimo git) + `map-style.js` + `web/fonts/`, vyrábí `npm run tiles` |
| Svět pod mapou (R32) | `web/data/svet-z8.pmtiles` (555 MB, celá planeta z0–8), vyrábí `npm run tiles -- --svet`. Ve stylu DVA zdroje: svět dole, Česko nad ním od z9. 🚨 Ne jeden slepený archiv — MapLibre zvětšuje jen nad maxzoom zdroje, chybějící dlaždici ne |
| Podrobné oblasti (R34) | vedle Česka **Sahara** do z14 (`sahara.pmtiles`, 889 MB). Seznam adres ve značce `meta[name=meteotrace:tiles-more]`, výřezy v `tools/tiles-oblasti.mjs`, vyrábí `npm run tiles -- --oblast=sahara`. Ve stylu vlastní zdroj s předponou ze jména souboru, **vždy od z9**. Popisky pro klepnutí se čtou ze stylu (`labelLayerIds`) |
| Písma mapy | 🚨 `web/fonts/` má **všech 256 rozsahů** u obou řezů. Chybějící rozsah = MapLibre zahodí CELOU dlaždici (do 26. 9. 2026 byla prázdná Káhira i půl světa). Hlídá `selftest-map-style.mjs` |
| Statistiky (R35) | **ikona v liště** mezi mincí a ⚙ (do 1. 10. 2026 třetí záložka; záložky jsou zase DVĚ, protože pod nimi stojí dvě skupiny uložených věcí). Ikona je přepínač — svítí (`aria-pressed`) a druhé klepnutí vrací zpět (`prepniStatistiky`). Jaké počasí BYLO, pro místo i trasu, 8 období (Gulpka + aktuální rok). Čísla `web/lib/stats.js` (čisté), server `server/history.js` → `/api/history` (dny ≤ 800) a `/api/climate` (roky od 1940 sečtené na serveru), obrazovka `web/stats-screen.js` se načítá LÍNĚ. 🚨 Archiv váží dotaz dny × veličiny a limit sdílí s předpovědí — veličiny určuje server. 🚨 „Sluneční svit" a denní kód počasí v archivu nesedí; jasné dny z průměrné oblačnosti. Deník „Kde jsem byl" (klepnutí na „Tady") zůstává jen v telefonu. **Přepínač veličin** (od 6. 10. 2026: teplota, pocitová, srážky, vítr, vlhkost, oblačnost, tlak — UV archiv nemá) nad grafem i nad body trasy, jedna řada posouvaná do strany; **klepnutí kamkoli do grafu** = zaměřovač + bublina s datem a hodnotami (nejbližší den vodorovně, tažení jede po dnech, `touch-action: pan-y`). Slučování dní podle významu je v čisté `chartSeries()`. 🚨 Archiv: 13 veličin, víc ne (hlídá samotest). **Posledních 48 hodin** (od 8. 10. 2026, první v nabídce): po hodinách až do běžící hodiny, služba `/api/recent` → `stavPoslednich`. 🚨 Zdroj je MODEL PŘEDPOVĚDI (`past_days=2`), ne archiv — ten dnešek nemá; nelepit, lišily se o 0,5–2,5 °C, a appka to říká (`stats.hourlyNote`). Výřez „do teď" v čase MÍSTA (`utc_offset_seconds`), ne serveru ani telefonu. Hodiny se vypisují přes `hourMoment` posunem a pásmem z odpovědi (od 1.5.3) — jinak by byly dva dny po přechodu času o hodinu vedle. Teplota po hodinách = jedna čára |
| Povolení polohy (R36) | řádek Poloha v ⚙: stav + tlačítko, které podle stavu vyvolá dialog, otevře nastavení appky v telefonu, nebo nastavení polohy. Tabulka stavů `web/lib/location-access.js` (čistá) je OPSANÁ v `MainActivity.stavPolohy()` — hlídá `selftest-location.mjs`. Most: `umiPolohu`, `stavPolohy`, `povolPolohu`; po návratu obal zvoní událostí `meteotrace:poloha`. 🚨 WebView souhlas NEDRŽÍ (`retain = false`), jinak po odebraném povolení „Tady" tiše selhává. 🚨 „Dialog se neukázal" se pozná přes `shouldShowRequestPermissionRationale`, ne podle času |
| Rychlý start | `start.js` pošle dotaz na počasí hned se stránkou (`prefetchApi`), `index.html` má `modulepreload` pro celý graf importů — seznam obnovuje `node tools/module-graph.mjs --write`, hlídá test |
| **Hosting mapy** | Cloudflare R2, bucket `meteotrace-maps`, nahrává `npm run tiles:upload`; adresa je konfigurace (`meta[name=meteotrace:tiles]`) |
| Výstrahy: zdroj (R20) | **ČHMÚ NAPŘÍMO** (`opendata.chmi.cz/…/alerts/cap/`), MeteoAlarm jako záloha. Čtení CAP je `web/lib/cap.js` (čisté), stahování `server/chmi-warnings.js`. 🚨 Nejnovější soubor se pozná podle ČASU ÚPRAVY — jména se po měsíci přepisují. 🚨 **Jen řada `alert_cap_50_`** (`RADA_VYSTRAH`): `alert_cap_70_` je bulletin hydrologů o SUCHU a 10. 11. 2026 vytlačil ledovku na zítřek (R46). Sucho do appky nepatří. Ořez řídí `normalize: 'warnings'` v katalogu, ne jméno služby |
| Stáří výstrah (R33, ♻️ R46) | 🚨 **VÝSTRAHA PLATÍ, DOKUD NEPROBĚHNE** (Miki 10. 11. 2026): s koncem (`expires`) jde ven do konce, i ze zprávy starší 12 h. Jinak by ranní výstraha na zítřek zmizela večer, ještě než začne. Ze zprávy starší 12 h se zahazuje jen výstraha BEZ konce; když nezbude nic, karta se schová CELÁ, bez věty. Rozhoduje server (`filterByPlace`, platí pro kartu, obal i upozornění) a znovu `buildWarningsView`. U KAŽDÉ výstrahy „Vydáno před 3 hodinami (10:38)". Chybějící `sent` = zastaralé. Čas výstrahy se dnem: „zítra 03:00–10:00" |
| Výstrahy na meteostanici | `web/lib/warnings-view.js` + výřez podle polohy v proxy, ověřené naživo |
| Obrys výstrahy v mapě | `showWarningArea()` v `map.js`, hranice se posílá jen na `geo=1` |
| Výběr místa klepnutím do mapy | `web/lib/map-pick.js`, jméno z vlastních dlaždic |
| Srovnání časů odjezdu (R8) | přepínač Teď / +1 / +2 / +3 h, bez jediného dotazu navíc |
| „Jeď sem" | na trase klepnutí na uložené místo nastaví cíl + start z polohy a rovnou počítá |
| Uložená místa v trase | pole Odkud/Kam nabízejí Domov, Práci… (bez diakritiky, první v pořadí) |
| Hlášky | `web/lib/quips.js` — na trase i na meteostanici, v duchu Mistra, JEN česky; u nebezpečí žertují, ale jev pojmenují |
| Kde nejblíž prší / kam za sluncem | `web/lib/probes.js` — **u místa i u trasy**, sondy jedním dotazem; jméno místa z vlastních hranic ORP (R15). 🚨 Strop na počet sond ořezává PO PRSTENCÍCH a `reachKm()` říká, kam se opravdu dohlédlo |
| Směr větru | v appce se píše **celým slovem** („severovýchodní"), ne zkratkou — bublina na telefonu neexistuje |
| Patra oblačnosti | 🚨 „zataženo" jen vysoko NENÍ zataženo — `jenZavoj()` ve `weather-code.js`; platí na stanici, na trase i u sond |
| Kdy to bude | `web/lib/when.js` — k času se připíše den, jakmile není dnešní (`zítra 02:16`, `1. 9. 03:17`). 🚨 Bez toho vypadala dvoudenní pěší cesta jako dnes večer. Zkratky dnů česky nejdou: „příjezd po 08:41" se čte jako „po osmé" |
| Fáze Měsíce | `web/lib/moon.js` — **počítá se, nestahuje**; je to astronomie, ne předpověď |
| Fáze Měsíce ve zprávě (R47 1.5.10, R48 1.5.11) | Miki 24. 11. 2026: *„hlavně ať tam svítí už dneska"*, večer *„i přesný čtvrt a půlměsíc"*. Přesný okamžik nov / první čtvrť / úplněk / poslední čtvrť: `moonEvents()` v `moon.js` (Meeus kap. 49, čtvrti s vlastní tabulkou a opravou W, ΔT 69 s; střední měsíc `moonPhase` by minul o hodiny). Klíče tytéž jako u `moonPhase`. Padne-li na DNEŠNÍ den MÍSTA, je to PRVNÍ řádek ranní i večerní zprávy (`mesicDnes` v `brief.js`): „🌓 První čtvrť dnes v 06:43". 🚨 Minuta na NEJBLIŽŠÍ (R48; „dolů" z R47 sedělo s NASA jen 29/50). Den předem a potom nic. Server → jde ven bez AAB; popisek „Hlásí i fáze Měsíce." pod přepínačem zpráv v ⚙ je v APK až s dalším AAB. Hlídá `selftest-moon.mjs` (Meeus 49.a + všech 50 fází 2026 z katalogu NASA do 45 s) a `selftest-brief.mjs` |
| Počasí po trase | vítr, nárazy a pocitovka u bodů + věta o tom, co je v cíli |
| Rozpis úseků | u trasy se zastávkami: km a čas příjezdu po úsecích + celkem |
| Mezibody trasy | libovolné zastávky mezi startem a cílem; skládá se z úseků, protože proxy je jen GET (R4) |
| Trasa v mapě | čára a body podle počasí; táž mapa se mezi obrazovkami PŘESOUVÁ (jedna instance MapLibre) |
| Pojmenování míst a tras | Domov, Práce, Babička — přepsáním jména v dialogu ⋯; u tras `renameRoute()` |
| Správa míst a tras (13. 10. 2026) | 🚨 **JEDNA PODOBA pro obojí** (Miki: *„každý pes jiná ves… má to být stejné všude"*): řádek `radekSpravyPolozky` = pevný popis vlevo (adresa / cesta `routeDescription`) · jméno vpravo, prázdné dokud není vlastní (`routeAutoName` u tras, adresa u míst) · zvonek (u tras prázdná buňka, ať koše stojí pod sebou) · kreslený koš `tlacitkoKose`, který sám NEMAŽE: v řádku se zeptá „Smazat? Ano / Ne" (Miki: *„aby nezmizelo jen po jediném stisku"*). 🚨 „Ne" stojí PŘESNĚ na místě koše, „Ano" vlevo — dvojklepnutí na koš trefí „Ne"; ohnisko jde na „Ne"; otevřená otázka jen jedna v dialogu. Hlídá `selftest-obal.mjs` (týž řádek a koš, maže jen „Ano", pořadí) + `layout.html` (`spravaMistATras`: štítek celý, dialog nepřetéká, koše a jména v jedné řadě, „Ne" na místě koše, „Ano" mimo něj, „Ne" nic nesmaže). Štítek „⋯ Spravovat místa/trasy" má světelnou vlnu po písmenech (`sprava-vlna`, opsaná od šipky) do prvního otevření správy (`data-sprava-znama`, neukládá se) |
| Moje trasy / Moje místa | dvě skupiny v hlavičce; vedle nadpisu tolik posledních, kolik se změřeně vejde (`fit-row.js`). 🚨 Sloupec I ŘÁDEK napevno (`grid-row: 1`) — jinak při „Místo vlevo" stály šikmo pod sebou. Nevejde-li se ani první štítek, zůstane z něj jen znak ⌖/↝ (`data-jen-znak`) |
| Uložené trasy (R8) | hvězdička u souhrnu; v hlavičce ve **společné liště s místy** (šipka ↝), mazání v dialogu |
| Start a cíl klepnutím do mapy | na trase zadá klepnutí start, další cíl |
| Množné číslo (i18n) | `tp()` nad `Intl.PluralRules`; tvary jsou vlastnost jazyka, hlídá `checkPlurals()` |
| Pořadí záložek | vlevo je výchozí **Trasa** (odlišovač, R8) a je to zároveň úvodní obrazovka; jde prohodit v ⚙ |
| Hledání místa | patří METEOSTANICI: na trase se schová (`prepniObrazovku`), aby nad poli Odkud a Kam nestála volba, která se trasy netýká |
| Uvítání při 1. spuštění (R17) | `web/lib/onboarding.js` + `#uvitani` v app.js; 4 kroky, po nich má appka domov, cíl I TRASU. `?onboarding=1` ho vynutí bez mazání dat |
| SEO a sdílení | Open Graph, Twitter card, canonical, `robots.txt`, `sitemap.xml`, ld+json. Náhled vyrábí `npm run og`. 🚨 Appka se kreslí JS, takže MIMO `<head>` je pro robota prázdná |
| Legenda bodů trasy | barvy si bere z `ROUTE_COLORS` v map.js, ne z vlastní kopie — jinak by vysvětlovala barvy, které v mapě nejsou |
| Sbalitelná hlavička | hledání, záložky a uložené věci sedí v `#top-menu` a rozbaluje je klepnutí na značku (`nabidka()`); sbalí se sama, jakmile je co ukazovat. 🚨 Sbalený řádek nese **jméno záložky a k němu to konkrétní** („Místo · Praha"), protože záložky jsou schované |
| Jde to k nám, nebo od nás? | `web/lib/drift.js` — z větru se pozná SMĚR (přichází/odchází/mine), nikdy ČAS: přízemní vítr není rychlost srážkového pásu. 🚨 PŘEDPOVĚĎ PŘEBÍJÍ VÍTR — „přichází" se proti mlčícímu modelu netvrdí. U trasy se vítr bere z bodu nejbližšího nálezu, ne z průměru cesty |
| Kdy přestane pršet | `clearSoon` ve `station.js`, protějšek `rainSoon`. 🚨 `prsiTed` rozlišuje „neprší" od „prší a nekončí to" — bez něj by se „nevíme" tvářilo jako „hned to přejde" |
| Karta výstrah | při klidu se schová celá. 🚨 JEN ve stavu „nic nehrozí" — při výpadku a mimo pokrytí zůstane, jinak by appka mlčky tvrdila klid o něčem, o čem nic neví. Že je klid, říká tichý řádek u „aktualizováno". 🚨 **`Minor` (Nízká) jen při „Nízká" v ⚙** (R54, `prahKarty` + `vystrahyProKartu`, zužuje se celá odpověď i pro „skončily"). 🚨 **Nevýstrahy („Žádná výstraha…", „Žádný výhled…") poznají pole CAP** `responseType` None + `certainty` Unlikely, text je jen pojistka (`isNonWarning`); 1. 12. 2026 nový „Žádný výhled" textový filtr minul |
| Výzva šipkou | `.brand-sipka` se každých 10 s dvakrát kývne dolů, aby bylo poznat, že značka je tlačítko. ⚠️ Bez časovače — prodleva je uvnitř animace; jen ve sbaleném stavu a jen do prvního použití (značka `data-nabidka-znama`, neukládá se) |
| Upozornění na výstrahy (R17) | hlídá androidí obal (`Vystrahy.kt`), web jen když běží. Rozhodování: server + `lib/severity.js` + `lib/warn-notify.js`; **obal jen porovnává řetězce**. Práh jde serveru jako `minSeverity`. Výchozí VYPNUTO, práh `Moderate`. 🚨 Kontrola jde ŘETĚZEM BUDÍKŮ `setAndAllowWhileIdle` po 10 min (Android okno posune až o 75 % → 10–17,5 min) + periodická práce 15 min jako pojistka; kontrola mladší 8 min se neopakuje. Periodická práce sama se v Doze odkládá o hodinu i víc |
| Bouřka z radaru (R37) | i když ČHMÚ výstrahu nevydá (8. 10. 2026 Horšovský Týn). Pozorování ČHMÚ (`maxz/png`) říká „je to bouřka" — souvislé jádro ≥ 48 dBZ do 50 km, viděné 2× po sobě; předpověď ČHMÚ (`fct_maxz/png`) říká „jde to sem" — ≥ 40 dBZ do 6 km do 60 min. Čisté `web/lib/storm-watch.js` + `png-index.js` (vlastní čtečka PNG), stavitel `server/chmi-storm.js` → `/api/storm`; podklad v cache je SPOLEČNÝ všem, místo a věta až za cache (`filterByPlace`). Obal zvoní hotovou větou, ticho 2 h od posledního hlášení posílá server (`tichoMin`). 🚨 Paleta se čte podle INDEXU (181–195), ne barvy — bílá je v ní dvakrát. Kalibrace (`tools/bourka-kalibrace.mjs`, měří produkční kód): 86 % bouřek ≥ 10 min předem, medián 38 min, v dešti bez bouřek 0 upozornění, 35 % upozornění bez jádra do 20 km. Přehrát minulost: `METEOTRACE_CAS=2026-10-08T13:27:00Z npm run dev` (jen dev server; ČHMÚ drží radar 7 dní). Skutečná bouřka je v `test/data/bourka-2026-10-08.json` |
| Mapy offline (R44) | pod mapou „⬇ Mapa offline": stáhne, co je v mapě vidět (svět z0–8, podrobné archivy od z9 do z14; přílišná oblast v menším detailu, nad limit 7 000 dlaždic „přibliž mapu"), předem se ZEPTÁ Ano / Ne s počtem a velikostí. Dlaždice + popis archivu (TileJSON) v IndexedDB (`web/offline-store.js`, plán a počty čistě v `web/lib/offline-map.js`). 🚨 Protokol `pmtiles://` v `map.js` je OBALENÝ: nejdřív uložená dlaždice, pak síť; bez sítě vrátí uložený popis archivu (bez něj by mapa nenačetla ani dlaždice, které telefon má). Service worker to umět nemůže — dlaždice chodí jako 206 Range. Napůl stažená oblast se neuloží, uklidí se. V ⚙ seznam oblastí s košem (Ano / Ne). Ověřeno naostro v Chromu (stažení 642 dlaždic/10 MB za 15 s, offline mapa vykreslena) a IndexedDB+R2 ve WebView obalu. ⚠️ Mapu samotnou emulátor nevykreslí |
| Kdy ven (R43) | karta pod hodinovou předpovědí: nejlepší okno na kolo / běh / procházku v příštích 48 h, za světla (východ/západ slunce místa), podle POCITOVÉ teploty, větru, nárazů a deště. Čisté `web/lib/best-window.js` z téže odpovědi stanice — žádný dotaz navíc (hourly má od 1.3.0 i `wind_gusts_10m`). Okno hodnotí NEJHORŠÍ hodina; při shodě vyhrává dřívější; od příští celé hodiny. Kvalita slovem (Skvělé/Dobré/Dá se) + věta s fakty; „nic" vždycky s důvodem. Rozsah teplot `formatTempRange` („5 °C" místo „5 až 5 °C", i v hlídané cestě). Hlídá `selftest-best-window.mjs` + `layout.html` (karta neprázdná, volby v jednom řádku) |
| Vítr v předpovědi (1.5.4) | Miki 24. 10. 2026: *„v předpovědi na víc dní a hodin není vůbec vítr zahrnutý a jeho směr"*. Dlaždice hodiny: střelka + „12 km/h", pod tím „nárazy 27" (jen číslem). Den: VLASTNÍ ŘÁDEK pod dnem přes celou šířku, „↗ 22 km/h jihozápadní, nárazy 46 km/h" (vedle jména dne je na 360 px volných ~60 px, potřeba přes 200). Data: denní `wind_speed_10m_max`, `wind_gusts_10m_max`, `wind_direction_10m_dominant` ve `FORECAST_PARAMS` (hodinová se stahovala vždy). Model `vitrPredpovedi()` ve `station.js`, vykreslení `vitrPredpovedi()` v app.js. 🚨 Střelka `windArrowShape()` = hrot růžice bez prstence a míří PO PROUDU (+180°) jako růžice. Barví se `barvaVetru()` (táž stupnice jako dlaždice Vítr). U dne směr slovem jen v OSMI stranách (přesný úhel nese střelka). Náraz se píše nad průměr + 15 km/h — práh `GUST_MARGIN_KMH` je od 1.5.4 v `tile-tone.js`, společný s trasou. Dlaždice hodiny má 70 px (dřív 66). Starší odpověď bez denního větru = vítr se nevypíše. **Prudký náraz (1.5.6, Miki: *„barevně odlišit"*):** od 39 km/h štítek `data-ton` pozor / zle / krize (`narazTon()` v `tile-tone.js` = stupně `windTon`, žádné vlastní prahy), barvy jako stupně pylu, světle i tmavě; slabší náraz zůstává šedý. 🚨 Dlaždice s předělem dne má odsazení a čáru UVNITŘ — je proto o 11 px širší (`--sirka-hodiny`), jinak měl obsah 51 px místo 62 a štítek z ní lezl. Hlídá `selftest-obal.mjs` (pravidla pro každý stupeň a světlo) + `layout.html` (`stitkyNarazu`, i v předělu dne) |
| Ranní a večerní zpráva (R45, 1.5.4, ranní 1.5.5) | Miki 24. 10. 2026: večerní = noc + další den, ranní = *„jen ten aktuální den"* (od 1.5.5, do té doby i noc), vítr i do zpráv. POSUVNÉ OKNO z HODINOVÉ předpovědi (`web/lib/brief.js`, `useky()`): večer noc od teď do 6:00 + den 6–20 h; ráno JEN dnešek od teď do 20:00 (ranní po 20 h se neřeší — „to je večer"). Řádek na úsek (`
`), sbalené upozornění ukáže první. Den „8 až 19 °C“, noc jen „nejníž 5 °C“. Jev = NEJHORŠÍ hodina (tak počítá i Open-Meteo kód dne, ověřeno na 42 dnech). Vítr VŽDY: max + směr zkratkou v 8 stranách (průměr vážený rychlostí), stálost < 0,4 = „proměnlivý“, < 2 km/h „bezvětří“, nárazy nad průměr + `GUST_MARGIN_KMH`. 🚨 Hranice v NAIVNÍM místním čase (Open-Meteo píše 24 h/den i při přechodu času), „teď“ z `utc_offset_seconds` téže odpovědi. 🚨 Neúplný úsek = `text: null`, nezvoní (půlka noci by lhala o minimu). Obal beze změny. Ověřeno na emulátoru (`cmd notification post -S bigtext`) |
| Začátek deště (R42) | „Asi za 15 min tu začne pršet" u míst se zvonkem, přepínač „Začátek deště podle radaru" v ⚙ (výchozí ANO). Z TÝCHŽ snímků ČHMÚ jako bouřka: stavitel `chmi-storm.js` přidá do podkladu mřížku po 2 km (`web/lib/rain-watch.js`: 0 = prší teď, 10–60 = minuta předpovědi, 255 = nic; zhuštěná po úsecích), `filterByPlace` přiloží k bouřce `dest` pro místo. Práh 24 dBZ, okruh 3 km. Obal: kanál `dest` (DEFAULT), id místa +2, ticho 90 min od posledního deště viděného u místa (i `prsi`), vedle bouřky mlčí. 🚨 Změněné zadání hlídání se kontroluje HNED (`KLIC_ZMENA`), stejné ne. Ověřeno na 8. 10.: ve 14:32 „za 18 min" → pršelo 14:47. 🚨 **SNÍH (R49, 1.5.12):** sníh má na radaru 4–20 dBZ, s prahem deště ho appka 26. 11. 2026 neviděla vůbec. Podklad nese i mřížku `snih` (12 dBZ); když u místa vlhká teplota ≤ 1 °C (Open-Meteo, jen u míst, kam se srážky blíží, `server/faze-srazek.js`, cache 30 min), čte se ona a věta zní „začne sněžit" (`druh: snih`). Bez teploty = déšť jako dřív. Obal beze změny. 🚨 **PRÁVĚ ZAČALO (R50, 1.5.12):** sníh nad Týnem 26. 11. NEPŘIŠEL, vznikl tam — předpověď ČHMÚ ho nehlásila při žádném prahu a appka skočila ze sucha na „sněží" a mlčela. Podklad proto nese i pozorování o 20 min starší (`driv`, `ZACALO_MIN`); kde teď padá a tehdy v okruhu nic, jde `dest` za 0 s `zacalo: true` a větou „Právě tu začalo sněžit / pršet". Obal beze změny, jedno zazvonění hlídá jeho ticho. Starší snímek chybí = „prší" jako dřív. Skutečný podklad v `test/data/snih-tyn-2026-11-26.json`. 🚨 **TEPLÁ VRSTVA (R56, 1.5.17):** 3. 12. 2026 appka v Plzni 3× hlásila „začne sněžit" a v Týně „Právě tu začalo sněžit", nespadlo nic (Mikulka 0 mm); pak v Týně zapršelo a appka tvrdila „sněží" a mlčela. U země kolem nuly, v 850 hPa +3 až +5 °C. Sníh proto JEN když mrzne i nahoře: `teplaVrstva()` (850 hPa > +1 °C, 925 hPa > +2 °C u míst do 600 m) přebíjí vlhkou teplotu u země. `faze-srazek.js` bere `temperature_925hPa`, `temperature_850hPa` a `elevation`; bez nich rozhoduje teplota u země jako dřív. ⚠️ Radar ve 2 km (`pseudocappi2km`) NEPOMŮŽE: nízký sníh 26. 11. v něm nebyl vůbec. Podklad v `test/data/tepla-vrstva-2026-12-03.json` |
| „Teď" podle radaru (R51, 1.5.13) | Miki 29. 11. 2026: *„napoj políčko ‚teď‘ na radar"* (26. 11. Týn sněžilo, appka „Zataženo"). Meteostanice se ptá i na `/api/storm` (`nactiMisto`), dlaždici nejdřív nakreslí z modelu a radar ji opraví, až dorazí (`opravTedPodleRadaru`). Pravidla čistě v `web/lib/radar-now.js`: radar vidí srážky TEĎ (`prsi` / `zacalo`) a model žádné → 71 sníh (`druh: snih`) / 61 déšť; bouřkové jádro do 3 km → 95. 🚨 Radar jen PŘIDÁVÁ: „sucho" z něj neznamená sucho (práh 24 dBZ, sníh pod paprskem). Srážky z modelu mají přednost (nesou sílu). Opravený kód jde přes `buildStationView({ radar })`, takže sedí ikona, slovo, hláška i okolí. Appka to ŘEKNE: značka „radar" za slovem + „· srážky teď podle radaru ČHMÚ" v řádku Aktualizováno (na 320 px se víc vedle „Tady" nevejde). Widget zatím jen z modelu. Hlídá `selftest-radar-now.mjs` (skutečný Týn 26. 11.) |
| Déšť × sníh v upozorněních (R52, 1.5.13) | Miki 30. 11. 2026: *„nerozlišuje to srážky na déšť a sníh"*. Začátek srážek: web posílá `nadpisSnih` („Sněžení — {místo}"), obal (`zpracujDest`) ho vybere, když `/api/storm` pošle `druh: "snih"`; o sněhu rozhoduje JEN server. Kanál „Začátek deště a sněžení", ⚙ „Déšť a sníh podle radaru". Hlídaná cesta: `padaSnih` (jev, bez jevu teplota ≤ `MRZNE_T`) → „sněžení / déšť / déšť nebo sníh na N z M míst". Hlídá `selftest-obal.mjs` a `selftest-route-watch.mjs` |
| Widget „teď" podle radaru (R53, 1.5.13) | Miki 30. 11. 2026 *„GO"*. `serveProxy` dá staviteli `radar(bod)` = vnitřní `/api/storm` celou cestou proxy (cache, teplota pro sníh, výřez), mimo omezovač (`interni`, nastavuje jen `vnitrniDotaz`). `stavWidget` ho stahuje souběžně s předpovědí, nejvýš `CEKANI_NA_RADAR_MS` (6 s), při výpadku model. `widgetModel({ radar })` → `buildStationView({ radar })`; věta „Sněží / Prší / Bouřka podle radaru ČHMÚ" (jev JMENUJE — 4×1 nemá slovo), platí `PLATNOST_RADARU_MS` (45 min). Hlídá `selftest-widget.mjs` (skutečný Týn 26. 11. přes proxy) |
| Stav na pozadí (R37) | blok v ⚙ pod zprávami: poslední kontrola, poslední ranní/večerní zpráva, a když budík zazvonil a zpráva nepřišla, PROČ (zákaz upozornění / server bez předpovědi / síť), kanály, šetření baterie + tlačítko do nastavení appky. Fakta dává `StavNaPozadi.kt` (most `stavNaPozadi`), věty skládá web (`vypisStavNaPozadi`). Jen v obalu |
| Hlídaná místa (R38) | zvonek u uloženého místa ve správě míst → obal ho hlídá (výstrahy i bouřky), ať je otevřené cokoli; nejvýš 5 (`MAX_HLIDANYCH` = `Vystrahy.MAX_MIST`, hlídá samotest). Bez zvonku se hlídá otevřené místo jako dřív. Logika `web/lib/watched-places.js`; obal dostane jeden JSON (`hlidejMista`) a ptá se JEDNÍM dotazem za všechna místa: `?mista=lat,lon;lat,lon` u `/api/warnings` i `/api/storm` → `{mista:[…]}` ve stejném pořadí. 🚨 Vadný seznam = 400 celý (vynechaný bod by posunul páry místo↔odpověď). Paměť ohlášeného a id upozornění (od 1000, z klíče místa, bouřka +1) jsou pro KAŽDÉ místo zvlášť. Starý formát (jedno místo) převádí `prevedStare` i s pamětí |
| Hlídaná cesta (R41) | budík u uložené trasy ve správě (sloupec „Hlídat", kde mají místa zvonek) → čas odjezdu, dny, „jen když něco hrozí". Hodinu před odjezdem upozornění: co čeká po cestě a kdy vyrazit líp (−30…+30 min). Čisté jádro `web/lib/route-watch.js`, stavitel `server/route-watch.js` → `/api/cesta`, obal `Cesty.kt` (most `hlidejCesty`, kanál `cesty`, budík `BudikCesty`, obnova v `PoRestartu`). 🚨 Body trasy (s časem od odjezdu) spočítá APPKA jednou při zapnutí a obnoví při každém výpočtu té trasy — na pozadí se na router NESAHÁ (kvóta ORS je společná). 🚨 Časy ve větě v pásmu TELEFONU (`posun` od obalu), ne místa. Sloupec „Hlídat" je od 1.1.0 v obalu vždy; zvonek míst jen se zapnutými výstrahami |
| Most do obalu | `MostDoWebu.kt` / `window.MeteoTraceObal`. ⚠️ Zůstane úzký — je to jediné okno z webu do telefonu |
| Widget na ploše (R29) | `/api/widget` = `web/lib/widget.js` nad `buildStationView()` (widget říká totéž co meteostanice) + `server/widget.js`; obal `PocasiWidget.kt` jen kreslí — i barvy oblohy chodí ze serveru. 4 rozvržení (4×2, 2×2, 4×1, 2×1) kvůli stohování se systémovým počasím. 🚨 Na prvek, který v rozvržení chybí, se nesmí nic nastavit — launcher pak ukáže „Widget nelze načíst"; hlídá `selftest-obal.mjs` nad `VARIANTY`. Náhled na emulátoru: `node tools/widget-vzorky.mjs` + `adb shell am start -n com.meteotrace/.NahledWidgetu --es vzorky 0,1` (jen ladicí sestavení) |
| Písmo widgetu se MĚŘÍ | `PocasiWidget.meritko`: rozvržení se nafoukne ve skutečné velikosti od launcheru (Android 12+ má přesné rozvržení pro každou velikost) a půlením se najde největší písmo, při kterém nic nevyleze, neusekne, nezlomí ani nedostane tři tečky; pak ještě dorovnání ostatních textů mimo teplotu, s pořadím velikostí z XML. XML velikosti jsou jen POMĚRY. 🚨 Měří se na vlákně `Widget.prekresli`, ne na hlavním, a výška podle nakresleného písma, ne řádku. Ladicí výpis: `adb logcat -s MeteoTraceWidget` |
| Potažení dolů = načíst znovu | logika v `web/lib/pull-refresh.js` (čistá, se samotestem), dotyk v `app.js` (`zapojPotazeni`). Obnovuje i osu radaru (`refreshRadar()` v `map.js`) |
| Zavírání listů (R40) | VŠECHNY `dialog.sheet` (nastavení, správa míst, dar) se zavírají i klepnutím na podklad vedle a odpalcováním zprava doleva — `zapojZavirani` v app.js, rozhodování gesta `web/lib/sheet-swipe.js` (čistá, se samotestem). 🚨 Klepnutí vedle zavře, jen když dotyk vedle ZAČAL i skončil (tah z pole na podklad nezavře). Svislý pohyb = rolování listu; pole, výběry a vodorovně rolované věci si dotyk nechávají (`dotykSiBereSam`). Nový dialog MUSÍ mít `class="sheet"` (hlídá `selftest-obal`); chování měří `layout.html` (`zaviraniListu`) skutečnými událostmi |
| Vzhled | světlý / tmavý / **růžový** / **tmavě růžový** / podle zařízení (⚙); jedna značka `data-theme` na kořeni, seznam je `MOTIVY` v app.js. 🚨 `color-scheme` zná JEN light/dark — jméno motivu se tam poslat nesmí; a mapa pozná tmu podle toho, jestli jméno obsahuje `dark` |
| Dlaždice hlášek | `.quips` u místa i na trase, piktogram `noteShape()`. 🚨 Schová se celá, když není co říct — a rozhoduje se po KAŽDÉ změně (`srovnejDlazdiciHlasek`), protože obě hlášky uvnitř přicházejí v jinou chvíli |
| Semafor dlaždic | `web/lib/tile-tone.js` — prahy pro vítr, UV, tlak a soumrak. 🚨 Barva NIKDY nenese údaj sama; „nevíme" a „je klid" se nebarví obojí stejně, nebarví se vůbec |
| Jazyk a jednotky | odhad podle zařízení + ruční přepnutí (⚙ v hlavičce); jednotky jsou samostatná osa (R10) |
| PWA (R1) | manifest, ikony z jednoho SVG (`npm run icons`), service worker JEN na webu |
| Ochrana proxy (R19) | `web/lib/rate-limit.js` — omezovač na tazatele, strop na instanci, povolené `Origin`. Třída se odvozuje z `needsKey`, ne z ručního seznamu. 🚨 Omezuje se AŽ ZA CACHE a strop na instanci NENÍ globální |
| Dar (R7, R18) | **zlatá mince se srdcem — TÁŽ JAKO V GULPCE**, v hlavičce vedle ⚙ (Michal 30. 8.: „přes to vlak nejede") + řádek v nastavení. Pulz 2,6 s, respektuje `prefers-reduced-motion`. `web/lib/donate.js` (SPD 1.0, kontrola IBANu) + **vlastní QR enkodér** `web/lib/qr.js`; obrazovka je dialog s velkou pulzující mincí, kartou QR a řádky Revolut/PayPal — struktura opsaná z Gulpky. 🚨 Variabilní symbol `X-VS` (102) odliší dar pro MeteoTrace od Gulpky — na týž účet chodí obojí a zprávu smí plátce přepsat. Revolut ani PayPal poznámku předvyplnit NEUMÍ, tak se ukáže ke zkopírování. 🚨 Dar NIC neodemyká a appka to i **napíše** — jinak by z něj byla platba za digitální obsah pod Play Billing |
| Crosslinky (R7) | v ⚙ Nastavení, ne na hlavní obrazovce. Odkaz ven otevře **prohlížeč**, ne WebView |
| Android obal (R1, R13) | `android/`, sestaví `npm run android`; nativní vrstva je jen potrubí na náš server. 🚨 Appka tam běží na `…/assets/www/`, takže **cesty od kořene (`/fonts/…`) minou** — jediná výjimka je `/api/…`, podle které pozná dotazy `ApiPipe`. Hlídá `selftest-obal.mjs`. Poloha chce povolení v manifestu **i** `WebChromeClient` |

**821 kontrol, všechny zelené.** Žádný modul ve `web/lib/` nemá nulové pokrytí (ověřeno 31. 8. 2026). Layoutová kontrola prochází na 5 šířkách × obou obrazovkách a měří i obsah dialogů.

### 🔑 Klíče

`.env` v `meteotrace/` (**mimo git**, ověřeno): `ORS_API_KEY` (routing i hledání),
`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`.
**Klíč nikdy nepatří do klienta ani do chatu** — server si ho bere z prostředí
(`needsKey` v katalogu zdrojů).

### Co zbývá do v1

**Rozsah `R8` je hotový.** Zbývají věci kolem vydání:

- 🟡 Podklad jede z vývojové adresy `r2.dev` (rate-limited) a CORS je `*` — před ostrým
  nasazením přepnout na vlastní doménu a zúžit. **Chce Michalovu ruku v Cloudflare.**
- ✅ **Nasazeno: `https://meteotrace.com` (Netlify).** Ověřeno naživo včetně ORS klíče
  a ochrany proti vylezení z cesty. APK pro terén: `npm run android -- --api=https://meteotrace.com`.
  ⚠️ `ORS_API_KEY` je v Netlify označený jako tajný — díky tomu se k němu nedostane
  nasazení z cizího forku (repo je VEŘEJNÉ). Zamčené rozsahy a kontexty jsou záměr, ne vada.
- 🟡 **Ostrá doména v `BuildConfig.API_BASE` — bez ní je APK použitelné jen doma.**
  V terénu appka nastartuje, ukáže podkladovou mapu (ta jde napřímo z R2) a u všeho
  ostatního napíše „Data se nepodařilo načíst" i s tou lokální adresou.
  Sestavení pro terén: `npm run android -- --api=https://…` (ověřeno, že se adresa
  zapéká do `classes3.dex`). **Chce Michalovu ruku:** nasadit `netlify/functions/api.js`
  a nastavit tam `ORS_API_KEY`. Funkce sama je hotová a ověřená lokálním spuštěním.
  🚨 Veřejná proxy je bez ochrany — kdo zná adresu, čerpá kvótu ORS (2 000/den).
- ✅ Verze je **jedna** a v `package.json`; `VERZE` ve webu se s ní mění jedním
  příkazem (`npm run verze -- patch|minor|major|X.Y.Z`), Android si ji čte
  z `android/version.properties` (píše `android-sync`, `versionCode` = počet
  commitů). 🚨 `pre-commit` nepustí změnu ve `web/`, `android/`, `server/` ani
  `netlify/` bez zvednuté verze — obcházet jen `SKIP_VERSION_CHECK=1`.
  **`1.0.0` = první ostré vydání na Play** (10. 10. 2026, versionCode 196,
  Alpha i produkce naráz).

### 🟢 Vývojový server — JEN JEDNA INSTANCE

**Pravidlo (Michal, 24. 8. 2026): běží právě jedna instance, spouští ji Claude
a nechává ji běžet.** Michal si do ní vleze, kdy chce.

- **Nikdy nespouštět druhou** na jiném portu.
- **Nikdy ji nevypínat** bez řečí — když se musí restartovat, hned to říct.
- **Když se změní port, oznámit to.** Michal jednou mluvil se starou instancí, která
  neměla klíč k ORS, a chyba vypadala jako vada appky.

Běží na výchozím portu **8099** (`package.json`).

### Příkazy

```bash
npm run selftest            # čistá logika: bez prohlížeče, bez sítě, ~1 s
npm run dev                 # appka + testy + proxy na jednom portu (8099)
npm run selftest:layout     # rozvržení na 5 šířkách × obě obrazovky: přetečení i překryv (server musí běžet)
npm run orp                 # znovu stáhne hranice ORP z ČÚZK (ruční krok, ne za běhu)
npm run tiles               # vyrobí vlastní podklad mapy (1,4 GB, potřebuje tools/bin/pmtiles.exe)
npm run tiles:upload        # nahraje podklad do Cloudflare R2 (klíče z .env)
npm run tiles:check <url>   # umí daný hosting sloužit podklad? (Range, CORS, odezva)
npm run android             # nasype web do obalu a sestaví APK (JDK z Android Studia)
npm run android -- --api=https://…   # APK pro TERÉN: bez toho míří na místní síť
npm run dev                 # (v něm i laboratoř ikon: /test/icon-lab.html)
npm run icons               # ikony z web/icons/icon.svg (jednorázově, kreslí Chrome)
npm run og                  # náhled pro sdílení 1200×630 (Open Graph), taky kreslí Chrome
npm run docx                # dokumentace do Wordu
```

### Na co narazit nechceš

Pasti, které už jednou stály čas, jsou popsané v `03-vyvoj-progress.md`. Nejdražší byly:

- **🚨 PRÁZDNÝ FEED VÝSTRAH SE NEDÁ ODLIŠIT OD KLIDU.** MeteoAlarm stál
  od 28. do 31. 8. 2026 (tři dny) a appka to vykreslovala jako „nic nehrozí" —
  kartu výstrah dokonce schovala. **Mrtvý zdroj vypadá přesně jako klid**,
  a to zrovna u bouřky. ✅ Vyřešeno v `R20`: bere se ČHMÚ napřímo a hlídá se
  `sent`. ⚠️ Kdo sáhne na výřez výstrah podle polohy, musí `sent` propustit
  **všemi** návratovými větvemi — stačí zapomenout na jednu a mlčení se zase
  začne vydávat za klid.
- **🚨 CAP OD ČHMÚ: JAZYKOVÉ VERZE SE PÁRUJÍ PODLE OBSAHU, NE PODLE POŘADÍ.**
  Bloky `<info>` chodí ve dvojicích (cs, en), ale to je vlastnost dnešního
  vydavatele, ne formátu. Páruje se podle závažnosti, časů a kódů území —
  jinak by se po prohození tiše spojil český text s cizím územím.
  A **nejnovější soubor se pozná podle času úpravy**: jména (`alert_cap_50_300811.xml`
  = „den 30, 08:11") se po měsíci přepisují, takže řazení podle jména vytáhne
  klidně soubor z března.
- **🚨 KAŽDÁ ANIMACE MUSÍ MÍT CESTU VEN PŘES `prefers-reduced-motion`.**
  Za jediný den jich přibyly tři a zapomenout na jednu je tichá vada — pro
  většinu lidí se nic nezmění. Hlídá to `selftest-obal.mjs` čtením CSS,
  včetně toho, že útlumový blok opravdu něco vypíná.
- **🚨 ZDROJ `image` V MAPLIBRE NEMÁ `attribution` — a odmítnutý zdroj MLČÍ.**
  Snímky ČHMÚ se kvůli jedné vlastnosti navíc **nevykreslovaly vůbec**, zatímco
  minulé (`raster`, bez popisky) jely dál. Data přitom chodila, osa měla
  budoucí část a posuvník do ní jel — jen se v mapě nic neobjevilo. V konzoli
  byla jen poznámka, protože `map.on('error')` chyby radarového zdroje
  **schválně přeskakuje**. Popis zdroje proto skládá čistá `radarSource()`
  v `lib/radar.js` a hlídá ji samotest. Licenční popiska patří do lišty
  radaru (`#radar-zdroj`), ne do zdroje.
- **🚨 `performance.getEntriesByType('resource')` MÁ STROP ~250 ZÁZNAMŮ.**
  Mapa stahuje stovky dlaždic, takže **chybějící záznam neznamená chybějící
  dotaz**. Málem jsem na tom postavil opravu. Na síť se ptej nástrojem, který
  sleduje od začátku, nebo si zavěs `fetch` — a než něco prohlásíš, ověř to
  přímým pokusem.
- **🚨 VZOR Z GULPKY SE OPISUJE, NEVYMÝŠLÍ.** `R7` říká „model přenesený
  z Gulpky jedna k jedné" — a to platí i na VZHLED, ne jen na mechaniku.
  Do donate tlačítka jsem nakreslil červený znak `♥`; Gulpka má zlatou minci
  se srdcem uvnitř a Michal to vrátil. **Sjednocená značka napříč jeho appkami
  je víc než jeden hezký znak.** Než něco kreslíš, jdi se podívat do
  `C:\develop\napij_se-pracovni\napij_se\` — barvy, poloměry i doby animací
  se dají opsat.
- **🚨 VÝMĚNA ZNAKU ZA OBRÁZEK NAFOUKNE ŘÁDEK.** Obrázek 22 px je vyšší než
  textový znak, takže `.brand` narostl z 20 na 27 px a lišta z 30 na 38 —
  přesně ta vada, kterou Michal reklamoval o dvě zprávy dřív. **Layoutová
  kontrola mlčela:** nic nepřeteklo, nic se nepřekrylo, kontext nebyl useknutý.
  **Výška lišty se zatím neměří ničím** — po každém zásahu do hlavičky ji
  změř ručně (`.top` má být ~30 px). Řešení: napevno `height` na tlačítku
  a záporné okraje, aby do řádku přispělo jen tolik co ozubené kolo.
- **🚨 PŘETEČENÍ A PŘEKRYV JSOU JEN DVĚ ZE TŘÍ VAD ROZVRŽENÍ. Třetí je
  USEKNUTÝ TEXT.** Srdíčko přidané do hlavičky ukouslo 52 px a ze sbaleného
  řádku „Místo · Praha" zbylo „Mí…" — z okna přitom nic nepřeteklo a nic se
  nepřekrylo, takže kontrola hlásila ✓. Ve sbalené hlavičce jsou záložky
  schované, takže ten řádek je jediná zpráva o tom, kde člověk je.
  Měří to `useknutyKontext()` v `test/layout.html` — **na obou obrazovkách**,
  protože na trase je kontext krátký („Trasa") a vejde se vždycky. Kontrola,
  která běží na špatné obrazovce, je zelená vždycky.
- **🚨 SYSTÉMOVÉ OKRAJE JSOU V PROHLÍŽEČI NULOVÉ, V APK NE.** `.top` mělo
  `padding-bottom: calc(5px + env(safe-area-inset-bottom))` — výšku gesto-lišty
  nalepenou zespodu na HORNÍ lištu. Na webu 5 px a vypadalo to správně; v appce
  (`enableEdgeToEdge()` + `viewport-fit=cover`) je inset reálný a lišta narostla
  z 30 px na 80. **Layoutová kontrola to najít nemohla** — měří v prohlížeči.
  Nahoru patří `inset-top`, dolů `inset-bottom` (ten je u `main`).
  Hlídá `selftest-obal.mjs` čtením CSS.
- **🚨 MOST HLEDÁ METODU PODLE JMÉNA I POČTU ARGUMENTŮ.** Volání z webu
  s jiným počtem, než má `@JavascriptInterface` v `MostDoWebu.kt`, skončí
  výjimkou „metoda neexistuje" — a hlídání výstrah se TIŠE nezapne. Hlídá
  `selftest-obal.mjs` u všech metod mostu (10. 10. 2026, `hlidejVystrahy`
  rostla z 5 na 7 parametrů).
- **🚨 Nepřesný budík Android posune o 75 % zbývající doby.** `setAndAllowWhileIdle`
  na +15 min měl v `dumpsys alarm` `window=+11m15s` — kontrola klidně po 26 min.
  Proto se budík výstrah plánuje na +10 min. Měř `dumpsys alarm`, nehádej.
- **🚨 `.sr-only` (nebo cokoli `position: absolute`) V ROLOVANÉM PRUHU POTŘEBUJE KOTVU.**
  Směr větru pro čtečku v dlaždici hodiny se počítal k `.hours-box` MIMO rolovací
  pruh, takže ho pruh neořízl a stránka přetékala do strany o 2 217 px. Na pohled
  nic, posouvala se jen celá stránka. Kotvou je `position: relative` na `.hours`.
  Hlídá `selftest-obal.mjs`; přetečení měří i layoutová kontrola.
- **🚨 `git stash` (i checkout) PŘEPÍŠE LF NA CRLF** (`core.autocrlf=true`). Pak
  padá test „app.js nemá jednotky natvrdo česky" na cizím řádku komentáře:
  odstraňovač komentářů s `\r` na konci řádku nepočítá. Konce řádků po stashi
  vrať (`git ls-files --eol`) — 24. 10. 2026 měly upravené soubory ve `web/` LF.
- **⚠️ `index.html` a `lib/lang/*.js` mají CRLF** (`style.css` už ne — ověřeno 10. 10. 2026). Hledaný
  řetězec s `
` se v nich nenajde a skript mlčky „nic nenahradí" — vypadá to,
  že chyba je jinde. Konce řádků si v nahrazovacím skriptu zjisti.
- **🚨 Trefa do CDN cache jde MIMO ochranu proxy.** Cizí `Origin` dostane na
  `/api/radar` v produkci **200**, protože odpověď leží v edge cache Netlify
  a funkce se vůbec nespustí. Není to vada — co nejde ven, nestojí kvótu nic —
  ale kdo to neví, hledá hodinu vadu, která tam není. Na čerstvé adrese je 403
  spolehlivě. `Vary: Origin` by to spravilo za cenu rozdrobené cache, tedy
  víc cest ven; nedělá se to. Viz `R19`.
- **🚨 Ochrana, která vypadá, že funguje, je horší než žádná.** U omezovače dotazů
  jsou tři místa, kde se dá udělat chyba neviditelná v testu i v prohlížeči:
  počítat i trefy do cache (appka „přestane fungovat po chvíli používání"),
  věřit hlavičce `x-forwarded-for` (kdokoli si ji napíše a obmění), a odmítat
  chybějící `Origin` (vlastní stránka ho neposílá, takže by se vypnula appka
  všem a prošly by jen skripty). Viz `R19`.
- **🚨 Správně spočítaný údaj umí sdělovat nepravdu.** Čas příjezdu se počítal
  na milisekundy přesně a všechny testy ETA byly zelené — jenže se vypisoval jako
  holé `HH:MM`, takže z pěší cesty na 60 hodin bylo „příjezd v 22:31", tedy zdánlivě
  dnes večer. **Ptej se nejen, jestli je číslo správné, ale co si z něj přečte člověk.**
  Viz `lib/when.js`.
- **🚨 `utc_offset_seconds` OD OPEN-METEO PLATÍ JEN TEĎ, NE PRO CELOU ODPOVĚĎ.**
  Celý týden přijde posunutý tím, co platí v okamžiku dotazu — i přes konec
  letního času. Okamžiky z toho vyjdou správně, ale den v týdnu odvozený
  z okamžiku ne: 22. 10. 2026 měla karta na sedm dní dvě neděle („půlnoc
  26. 10." podle +2 h je v Praze neděle 23:00). **Den karty se čte z data**
  (`formatDateWeekday`), **předěl v hodinovém pruhu z kalendáře místa**
  (`dayShift`), ne dělením posunutých milisekund. Hlídá `selftest-station.mjs`
  týdnem 22.–28. 10. 2026 i jarem 2027. Totéž platí pro ARCHIV: 23. 10. 2026
  vrátil i leden s +2 h. Hodiny statistik proto jdou přes `hourMoment`
  (posun + pásmo ze služby `recent`). Budíky v obalu (`Zpravy.kt`, `Cesty.kt`)
  počítají přes `Calendar` hodinu v kalendáři, ne +24 h — přechod přežijí.
- **🚨 Kód, který je sám se sebou v souladu, o své správnosti neříká nic.**
  QR enkodér skládal generující polynom **pozpátku**, takže korekční slova nebyla
  platná. „Ověření" přepočtem korekce přitom sedělo na bajt — enkodér i kontrola
  sdílely tutéž chybu, takže se shodly. Ukázalo to až dosazení kořenů (syndromy),
  tedy **jiná cesta k témuž výsledku**. U každého vlastního kodéru, formátu nebo
  kontrolního součtu si žádej ověření, které nevede přes tentýž kód. Viz `R18`.
- **🚨 `shouldOverrideUrlLoading` vrací `true` = „postaráno", ne „otevřeno".**
  WebView pak odkaz nenačte a nikdo jiný ho neotevře — klepnutí mlčky neudělá nic
  a od rozbitého tlačítka se to nedá odlišit. Cizí adresu musí převzít
  `Intent(ACTION_VIEW)`. Hlídá `selftest-obal.mjs` čtením zdrojáku obalu.
- **🚨 Dialog se v layoutové kontrole neměří sám.** Je užší než okno a
  vycentrovaný, takže obsah, který z něj vyleze, nemusí přetéct ze STRÁNKY —
  a kontrola přetečení ho neuvidí. Měří to `dialogPreteceni()` v `test/layout.html`.
  ⚠️ A když takovou kontrolu zkoušíš rozbít, sabotuj `min-width`, ne `width`:
  flexbox položku zmenší zpátky a bude to vypadat, že kontrola neměří.
- **🚨 Práh, pod kterým se mlčí, je návrhové rozhodnutí — a když je moc vysoko,
  vypadá hotová funkce jako chybějící.** Hlášky o větru začínaly až na 12 km/h,
  takže se většinu dní spadlo na obecnou větu a Michal usoudil, že vítr nikdo
  nekomentuje. **Test to nechytí:** ověřuje, že se při 15 km/h hláška objeví —
  ne že se při 6 km/h objevit měla. U každého prahu se ptej, jak často je pod ním.
- **🚨 Správné chování, o kterém se mlčí, se od chyby nedá odlišit.** Testy ověřují,
  co se stane, ne co se o tom uživatel dozví — a přesně tam se schovaly dvě vady
  v uložených místech: slučování podle vzdálenosti udělalo z hvězdičky past (mazala
  místo, jehož jméno nikde nepadlo) a hláška o režimu jen pro čtení byla nedosažitelná
  (vypnuté tlačítko klik nepošle), zato vyskakovala u akce, o kterou nikdo nežádal.
  **U každého ochranného opatření se ptej: co z toho uvidí uživatel, a dělá tlačítko
  přesně to, co říká jeho popisek?**
- **🚨 Geokód `CISORP` ve výstraze NENÍ rozsah, jen zástupce.** Týž kód nese pokaždé
  jinou sadu ORP; skutečný rozsah je jen v českém textu `areaDesc`. Přiřazení podle
  kódu by ukázalo výstrahu pro celý kraj jedinému městu. Viz R11.
- **🚨 Výřez odpovědi podle polohy patří AŽ ZA CACHE.** V cache leží odpověď společná
  všem; kdyby se ukládal výřez, dostal by druhý tazatel data prvního a nepoznal by to.
- **🚨 U dlaždic nestačí stav odpovědi.** RainViewer nad svým stropem (z7) vrací
  `200 image/png` s natištěným nápisem „Zoom Level Not Supported". Pozná se to jen
  velikostí a otiskem souboru. Strop je v `radar.js` jako `MAX_ZOOM` a MUSÍ být
  i v `maxzoom` rastrového zdroje. Pozor: u `tileSize: 256` si MapLibre říká
  o úroveň VYŠŠÍ, než je přiblížení mapy — proto jsou dlaždice 512px.
- **🚨 Vrstva přidaná do mapy navrch přebije všechno pod sebou** — a radar se zakládá
  znovu při KAŽDÉM snímku animace. Cokoli, co má být nad radarem, se mu musí předat
  jako `beforeId`, jinak to po vteřině zmizí samo.
- **🚨 OSAMOCENÁ `}` V CSS TIŠE ZAHODÍ DALŠÍ PRAVIDLO.** Od konce srpna do
  30. 9. 2026 takhle nežilo `.brand-kontext`: sbalený řádek hlavičky měl
  16 px místo 13, nebyl vpravo a lámal se na dva řádky (lišta 43 px místo 34).
  Žádná chyba v konzoli, nic nepřetékalo — a kontrola useknutého kontextu
  v layoutovém testu kvůli tomu měsíc **neměřila nic** (bez `overflow: hidden`
  není co useknout). Hlídá `selftest-obal.mjs`: závorky v `style.css` musí sedět.
- **🚨 OBYČEJNÝ `<script>` V `index.html` BLOKUJE CELOU APPKU.** MapLibre
  (939 kB) tam byl do 27. 9. 2026 a `app.js` čekal, až se stáhne knihovna
  mapy, která je pod horní dlaždicí. Knihovny mapy stahuje `map.js`
  (`nactiKnihovny`) až při zakládání. Nic těžkého do `index.html` nevracet.
- **🚨 `.catch(() => null)` POLYKÁ I ZRUŠENÍ DOTAZU.** Doplňkový dotaz (pyly,
  výstrahy) tak po přepnutí místa doběhl a nakreslil data PŘEDCHOZÍHO místa.
  Zrušení propouštět (`requests.isAbort(e)` → `throw`) a před kreslením
  kontrolovat `signal.aborted`. Viz `loadStation`.
- **🚨 ZRUŠENÝ DOTAZ ZRUŠÍME JEN U NÁS — SERVER HO ZPRACUJE A ZAPOČÍTÁ.**
  „Ukázat počasí" šlo do 1.4.1 mačkat do zblbnutí: každé klepnutí zrušilo
  rozběhnutý výpočet a poslalo nový, server ty zrušené počítal do stropu
  (`R19`, trasy 30/min) a appka hlásila „Moc dotazů naráz" (Miki 15. 10.
  2026). Totéž zadání proto běží jen jednou naráz: `requests.once(jméno,
  otisk, práce)` vrátí rozběhnutý slib, jiné zadání projde. Tlačítko je
  během výpočtu zamčené (`loadRoute`), místo se dedupuje i s jazykem
  (`loadStation`). Hlídá `selftest-api.mjs`.
- **🚨 STYLY MAPLIBRE PATŘÍ PŘED `style.css`, NE ZA NĚJ.** Knihovna se
  stahuje líně (`nactiKnihovny` v `map.js`), a co se připojí na konec
  hlavičky, vyhrává při stejně silném selektoru. Od 27. 9. do 15. 10. 2026
  tak `background:#fff` z knihovny přebil naši bublinu nad bodem trasy,
  písmo zůstalo z motivu a v tmavém vyšlo bílé na bílém (1,17 : 1). Miki:
  *„pořád špatně"*, tutéž chybu jsme opravovali už 31. 8. Ověřovat
  skutečným klepnutím do mapy, ne vyrobenou značkou: ta knihovní styly
  nemá. Hlídá `selftest-obal.mjs`.
- **🚨 CO PŘIJDE, ZATÍMCO SE MAPA ZAKLÁDÁ, SE NESMÍ ZTRATIT.** „Tady" během
  zakládání mapy skončilo na `!styleReady` a mapa doběhla na původním místě.
  `showMap` si drží poslední požadavek (`kamMapa`) a aplikuje ho po založení.
- **🚨 CHYBĚJÍCÍ GLYFY NESCHOVAJÍ POPISEK, ALE CELOU DLAŽDICI.** Měli jsme
  jen latinku a poznámku, že arabská jména se „jen nevykreslí". Ve skutečnosti
  MapLibre na 404 u rozsahu `1536-1791.pbf` zahodí dlaždici i s pevninou —
  Káhira na z8 byla jednolitá plocha, **bez jediné chyby v konzoli ani
  v `map.on('error')`**, a `areTilesLoaded()` hlásilo `true`. Poznalo se to
  až podle prázdných `buckets` v načtené dlaždici a podle samostatné mapy,
  ve které tatáž dlaždice šla. Ověřuj mapu i mimo Česko.
- **⚠️ Podklad mapy je vlastní `.pmtiles` a čte se po kouskách** — server MUSÍ umět
  `Range`. Pozor: `bytes=-500` znamená POSLEDNÍCH 500 bajtů, a rejstřík archivu je
  právě na konci.
- **🚨 `WebViewAssetLoader` ZAHAZUJE dotazovací část adresy.** Z `/api/forecast?latitude=…`
  by zbylo `/api/forecast` — nespadne to, jen přijde předpověď pro jiné místo. Proto se
  `/api/` obsluhuje v `shouldInterceptRequest`, ne přes AssetLoader. Viz R13.
- **🚨 Headless Chrome po sobě neuklidí sám.** `kill()` na Windows sundá jen rodiče
  a Chrome se rozpadá na desítky procesů — po dni ladění jich běželo 172. Úklid je
  v `zabijStrom()`: `taskkill /T /F` **synchronně** a doklid podle dočasného profilu.
  **Nikdy podle jména procesu** — Michal má v Chromu své věci.
- **Mapu netestuj na emulátoru** — na tomhle stroji spadne při vykreslování (dva pokusy,
  dva segfaulty). Referenční přístroj je **Samsung A53**.
- **Když nástroj tvrdí, že je appka rozbitá, ověř nejdřív, že měří to, co si myslí.**
  Večer ladění mapy byly nakonec čtyři chyby v `tools/browser.mjs`, ne v appce.
- **⚠️ Změna v `upstreams.js` (a v čemkoli na serveru) potřebuje RESTART dev serveru.**
  Proxy si katalog drží v paměti od spuštění — jinak měříš starý kód a nechápeš proč.
- **🚨 Dvakrát zapsaný oddíl v překladu je tichá ztráta.** Objekt v JS bere poslední
  zápis a první zahodí; `warnings` byl v obou jazycích dvakrát, takže půlka byla mrtvá.
  **Paritní test to nemohl chytit** — porovnává až načtené objekty. Hlídá to teď
  kontrola nad zdrojovým textem.
- **🚨 Když se něco „napůl" povede, hledej výjimku uprostřed.** `showRoute()` padalo
  na chybějící deklaraci hned po nakreslení čáry: čára byla vidět, přiblížení na trasu
  ne — a výjimku spolkl `catch`, který ji jen zapsal do konzole. Vypadalo to jako vada
  výpočtu výřezu.
- **🚨 Vrstva nad radarem musí být v `PREKRYVY`.** Radar se zakládá znovu při každém
  snímku a vkládá se pod nejnižší z nich; co v seznamu není, po vteřině zmizí samo.
- **🚨 Text notifikace NESMÍ být z `strings.xml`.** Ten se řídí jazykem SYSTÉMU,
  kdežto jazyk appky je volba uživatele (R10) — kdo má appku česky a telefon anglicky,
  dostal by českou appku a anglické upozornění. Nadpis skládá web a posílá ho mostem
  hotový. V `strings.xml` patří jen jméno notifikačního kanálu: to se ukazuje
  v nastavení Androidu, kam jazyk systému patří.
- **🚨 Klíč výstrahy se skládá z JEDNÉ jazykové verze, ne po kouskách.** MeteoAlarm
  dává každé verzi vlastní `area` i časy a neshodují se; klíč pak kolísá podle jazyka
  a při přepnutí by se zazvonilo na všechno, co dávno platí. A nikdy CAP `identifier` —
  mění se při každém vydání i beze změny obsahu.
- **🚨 Prohlížeč má vlastní potažení dolů a to naše přebije.** Chrome na Androidu
  na přetažení nahoře stránku CELOU ZNOVU NAČTE — a s ní zmizí i rozdělaná trasa.
  Vypíná to `overscroll-behavior-y: contain` na `html` **i** `body`; prohlížeče se
  liší v tom, který z nich se ptají.
- **🚨 Cokoli, co vyjíždí zpod hlavičky, musí její výšku MĚŘIT.** Hlavička je
  jednou sbalená (55 px) a jindy rozbalená (163 px), plus „safe area" na telefonu.
  Napevno zapsané číslo sedí vždycky nanejvýš v jednom stavu — pruh potažení se
  kvůli tomu schoval za hlavičku a vykukovalo z něj 7 px. Logika přitom byla
  v pořádku a samotest zelený; vidět z toho nebylo nic.
- **🚨 Přetečení z okna je jen POLOVINA vad rozvržení.** Ta druhá je překryv:
  pruh způsobů dopravy se nezalomil, ale smrskl (`flex: 1` = `1 1 0%` položku
  zmenší místo zalomení), a „Vzdušnou čarou" vylezlo POD tlačítko vedle. Z okna
  nepřeteklo nic, test hlásil ✓ — a volba nešla přečíst ani trefit. `layout.html`
  teď měří obojí, a **na obou obrazovkách**; do 29. 8. 2026 znal jen meteostanici.
  ⚠️ Překryv se hledá mezi OVLÁDACÍMI PRVKY, ne mezi dětmi pruhu: obálka má šířku
  od flexboxu a její obsah leze ven mimo ni, takže se sama s ničím nepřekryje.
- **⚠️ Kdo sbalí hlavičku, musí ji rozbalit v layoutovém testu.** Nejširší obsah
  appky je řádek uložených míst a tras — a ten je teď schovaný. `test/layout.html`
  ho proto před měřením rozbalí (`rozbalNabidku`), jinak by test mlčky přestal
  měřit to, kvůli čemu vznikl.
- **🚨 `display` v pravidle PŘEBÍJÍ atribut `hidden`.** Prvek pak zůstane ve stránce
  a layoutová kontrola hlásí přetečení u něčeho úplně jiného. Ke každému `display`
  u skrývaného prvku patří `[hidden] { display: none; }`.
- **🚨 NULOVÝ OSTROV: `0, 0` není poloha, ale „nevím".** Vrací ho prohlížeč bez
  lokalizační služby, rozbitý přijímač i prázdný formulář — a `Number.isFinite(0)`
  je `true`, takže projde jako platný bod. Hledání se pak řadilo podle vzdálenosti
  od rovníku a nabízelo jižní Čechy komukoli. Kontrola je v `isUsablePoint()`
  a zahazuje i okolí nuly (GPS nevrací přesnou nulu).
- **🚨 Platná výchozí hodnota umí udělat z odhadu mrtvou větev.** `state.lang = 'en'`
  znamenalo, že podmínka `if (!state.lang || !LANG_NAMES[state.lang])` nikdy neplatila
  a appka **nikdy nespustila odhad jazyka** — s hotovým a paritně otestovaným
  překladem v zádech. Výchozí hodnota pro „zatím nevíme" musí být `null`, ne platná
  odpověď. A **oprava sama nestačí**: komu se špatná hodnota stihla uložit, tomu se
  musí zahodit, jinak opravená appka chybuje dál právě u těch, kdo si toho všimli.
- **🚨 Heredoc v Bashi žere zpětná lomítka.** Třikrát za dva dny — naposledy při psaní
  téhle odrážky: `com\.android` se zapsalo jako `com.android` a regulární výraz
  `/^[\s,]+/` jako `/^[s,]+/` — ten by
  z „Statenice" udělal „tatenice". **Soubory s lomítky edituj přes Edit, ne přes heredoc**,
  a po zápisu si to přečti zpátky.
- **🚨 `curl` v tomhle prostředí mrší diakritiku.** Hledání kvůli tomu dvakrát vypadalo
  rozbitě, přestože bylo v pořádku. **Měř z Node**, ne z shellu.
- **Cizí služba si může vynutit typ odpovědi.** ORS vrací na naši hlavičku
  `Accept: application/json` rovnou **406** — a chyba se tváří jako výpadek cizí služby,
  ne jako naše hlavička. Proto je `accept` položkou katalogu zdrojů.
- **Co proxy propustí, to se vrátí jako cizí chyba.** Neplatný profil dopravy prošel ven
  a ORS odpověděl 404 „zdroj neodpověděl" — naše vada vypadala jako jejich výpadek.
  Katalog má proto `subPaths` jako allowlist.
- **`?nomap=1` mapu vypne — a NAPÍŠE to do plochy mapy.** Dřív kartu mlčky
  odstranil, takže vypnutá mapa vypadala jako rozbitá; Michal na to 25. 8. 2026
  naletěl, protože jsem mu ten odkaz sám poslal.
- **Layoutový test běží s `?nomap=1`** — pět rámů s vlastním MapLibre by stránku přetížilo.
