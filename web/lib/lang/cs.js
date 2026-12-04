/**
 * Čeština — první překlad.
 *
 * 🚨 Klíče musí 1:1 odpovídat `en.js`. Hlídá to `selftest:logic`; chybějící klíč
 *    test neprojde. Nové klíče se zakládají v angličtině, tady se jen překládají.
 *
 * ⚠️ Značka „MeteoTrace" se NESKLOŇUJE. Je to jméno produktu a v UI se objevuje
 *    jen v prvním pádě — kdyby bylo potřeba skloňovat, musely by pádové tvary
 *    vzniknout pro každý jazyk zvlášť (poučení z mailniña, kde se české tvary
 *    dosazovaly i do španělštiny).
 */

export default {
  app: {
    name: 'MeteoTrace',
    tagline: 'Počasí na trase',
  },

  nav: {
    station: 'Místo',
    route: 'Trasa',
    stats: 'Statistiky',
    sections: 'Části appky',
    settings: 'Nastavení',
    menu: 'Hledání, části appky a uložené věci',
    menuHide: 'Schovat nabídku',
  },

  /* První spuštění. Čtyři kroky, ve kterých si člověk vybere domov
     a oblíbený cíl — a appka mu pak na jeho vlastních datech ukáže, co umí.
     ⚠️ Nejdelší souvislý text v appce; o to víc ho drž zkrátka. Nikdo sem
     nepřišel číst. */
  onboarding: {
    skip: 'Přeskočit',
    next: 'Dál',
    back: 'Zpět',
    done: 'Jdeme na to',
    step: 'Krok {n} ze {total}',

    homeTitle: 'Vítej v MeteoTrace',
    homeText: 'Předpověď počasí nejen jako statická meteostanice pro místo, které určíš, ale i pro trasu - v každém bodě cesty v čase, kdy tam doopravdy dorazíš. Začneme tím, kde bydlíš.',
    homeLabel: 'Najdi svůj domov',
    homeLocate: 'Použít moji polohu',

    goalTitle: 'A kam jezdíš nejčastěji?',
    goalText: 'Práce, babička, kamarádi. Trasu tam ti hned vytvoříme a ukážeme na ní, jak appka funguje.',
    goalLabel: 'Najdi cíl cesty',
    goalSkip: 'Trasy nepotřebuju',

    placeTitle: 'Tohle je tvoje meteostanice',
    placeText: 'Jedno místo a všechno o něm - teď, po hodinách, radar i výstrahy. Takhle vypadá {place}.',

    routeTitle: 'A takhle vypadá trasa',
    routeText: 'Počasí v každém bodě cesty v čase, kdy tam dorazíš - ne v čase, kdy vyjíždíš. {from} → {to}.',

    /* ⚠️ Ukáže se, když se při prvním spuštění nepovede načíst předpověď.
       Bez toho by uvítání vypadalo rozbitě hned na první dojem — a ten
       se neopakuje. */
    offline: 'Zrovna není spojení, tak chybí počasí. Naskočí, jakmile bude signál - appka je nastavená tak jako tak.',
  },

  /* Upozornění na výstrahu.
     ⚠️ Tón je věcný. Hlášky si smějí rýpnout, upozornění na bouřku ne —
     platí pravidlo z 26. 8. 2026: u výstrah a nebezpečí se nežertuje. */
  notify: {
    title: 'Meteo výstraha',
    endedTitle: 'Je po výstrahách',
    endedBody: 'Pro {place} už žádná výstraha neplatí.',
    titleFor: 'Meteo výstraha - {place}',
    setting: 'Upozorňovat na výstrahy',
    off: 'Neupozorňovat',
    level: 'Od závažnosti',
    // ⚠️ Musí být poznat, KTERÁ místa se hlídají. Bez toho by člověk čekal
    // upozornění i tam, kam se zrovna chystá. {place} = „Týn a Plzeň" (R38).
    // 🚨 Musí říct, CO se hlídá. Do 10. 10. 2026 tu stálo jen „Hlídá se
    // {place}" a Michal to četl jako hlídání bouřky — přitom šlo jen
    // o výstrahy ČHMÚ, a ty 8. 10. pro Horšovský Týn nepřišly (R37).
    watching: 'Hlídá se {place}: výstrahy ČHMÚ a bouřky podle radaru. Upozornění chodí, i když je appka zavřená.',
    watchingNoStorm: 'Hlídá se {place}, ale jen výstrahy ČHMÚ. Na bouřku, ke které ČHMÚ výstrahu nevydá, appka neupozorní.',
    // R38: bez zapnutého zvonku se hlídá OTEVŘENÉ místo — a to se mění.
    // Michal 10. 10. 2026: pes doma v Týně, on v práci v Plzni.
    watchOpen: 'Je to místo, které máš právě otevřené. Stálá místa, třeba domov, zapneš zvonkem ve správě uložených míst.',
    watchSaved: 'Místa zapneš a vypneš zvonkem ve správě uložených míst.',
    phoneWatches: 'Telefon hlídá: {places}.',
    phoneWatchesNothing: 'Telefon zatím nic nehlídá, přestože jsou upozornění zapnutá. Zavři appku a otevři ji znovu.',
    storm: 'Bouřky podle radaru',
    // Začátek deště (R42) — u hlídaných míst, z téhož radaru.
    // „Déšť a sníh“ (30. 11. 2026): hlídání vidí od R49 i sníh a Miki
    // ohlásil, že upozornění srážky na déšť a sníh nerozlišují.
    rain: 'Déšť a sníh podle radaru',
    stormOn: 'Upozorňovat',
    stormOff: 'Neupozorňovat',
    // Stav na pozadí (R37). 🚨 Nic z toho nesmí mlčet: zprávy dvakrát
    // nechodily a nedalo se zjistit proč — tichá porucha vypadá jako klid.
    statusTitle: 'Stav na pozadí',
    lastCheck: 'Poslední kontrola výstrah a bouřek: {when}.',
    noCheck: 'Kontrola výstrah zatím neproběhla - první přijde do 15 minut.',
    lateCheck: 'Poslední kontrola výstrah a bouřek: {when}. To je dlouho - Android appku na pozadí brzdí.',
    briefLastMorning: 'Ranní zpráva naposledy: {when}.',
    briefLastEvening: 'Večerní zpráva naposledy: {when}.',
    briefNoneYet: 'Ranní ani večerní zpráva zatím nepřišla.',
    briefNext: 'Další zpráva: {when}.',
    briefFailed: 'Budík zazvonil {when}, ale zpráva nepřišla: {why}.',
    briefWhy: {
      zakazano: 'Android upozornění zakázal',
      prazdne: 'server na ten den neměl předpověď',
      sit: 'nebyla síť',
    },
    briefNotPlanned: 'Další zpráva není naplánovaná - Android budík zahodil. Otevři appku s povolenou polohou a naplánuje se znovu.',
    batteryFree: 'Šetření baterie: bez omezení.',
    batteryOptimized: 'Šetření baterie je zapnuté - Android smí upozornění i zprávy zdržet. Spolehlivější je v nastavení appky Baterie → Bez omezení.',
    batteryRestricted: 'Android appku na pozadí omezuje - upozornění ani zprávy nemusí přijít vůbec. V nastavení appky zvol Baterie → Bez omezení.',
    channelOff: 'V Androidu je vypnutý kanál „{name}" - z něj nic nepřijde.',
    openAppSettings: 'Nastavení appky v telefonu',
    watchingNone: 'Zatím není co hlídat - vyber si místo.',
    denied: 'Android upozornění zakázal. Povolit se dá v nastavení systému.',
    unsupported: 'Tenhle prohlížeč upozornění neumí. V appce z Play fungují.',
    browserOnly: 'V prohlížeči upozorníme, jen když je appka otevřená. Na pozadí to umí appka z Play.',
  },

  /* Bouřka podle radaru (R37). Větu skládá server pro obal, v jazyce appky.
     ⚠️ Věcně a s radou, co dělat — u nebezpečí se nežertuje (26. 8. 2026).
     ⚠️ Místo nejmenuje: to je v nadpisu, který skládá web. */
  storm: {
    title: 'Bouřka - {place}',
    coming: 'Od {from} se blíží bouřka, dorazí asi za {min} min.',
    soon: 'Od {from} se blíží bouřka, dorazí do 10 minut.',
    here: 'Bouřka už je tady.',
    strong: 'Silná, možné kroupy.',
    advice: 'Zvířata a věci z venku dovnitř.',
    source: 'Podle radaru ČHMÚ.',
    from: {
      n: 'severu', ne: 'severovýchodu', e: 'východu', se: 'jihovýchodu',
      s: 'jihu', sw: 'jihozápadu', w: 'západu', nw: 'severozápadu',
    },
  },

  // Offline mapa oblasti (R44).
  offline: {
    download: '⬇ Mapa offline',
    title: 'Mapy offline',
    measuring: 'Počítám, kolik toho je…',
    ask: 'Stáhnout mapu, která je vidět? {n} dlaždic, asi {size}.',
    big: 'Oblast je moc velká - přibliž mapu a zkus to znovu.',
    working: 'Stahuji {done} z {total} ({size})…',
    done: 'Hotovo: „{name}", {size}. Mapa tu půjde i bez signálu.',
    failed: 'Stahování se nepovedlo, nic se neuložilo. Zkus to znovu se signálem.',
    cancelled: 'Stahování zrušeno, nic se neuložilo.',
    cancel: 'Zrušit',
    noStorage: 'Tady se mapy ukládat nedají (soukromé okno nebo zakázané úložiště).',
    empty: 'Žádná oblast. Stáhneš ji tlačítkem „Mapa offline" pod mapou.',
    summary: 'Celkem {size} v telefonu.',
    row: '{size} · {date}',
    removeOne: 'Smazat mapu „{name}"',
    removed: 'Mapa „{name}" je smazaná.',
    areaFallback: 'Oblast z {date}',
  },

  // Nejlepší okno na kolo, běh, procházku (R43) — karta „Kdy ven".
  bestWindow: {
    title: 'Kdy ven',
    kolo: 'Kolo',
    beh: 'Běh',
    prochazka: 'Procházka',
    today: 'Dnes',
    tomorrow: 'Zítra',
    later: 'Pozítří',
    line: '{day} {from}-{to} · {what}',
    dry: 'sucho',
    rainChance: 'déšť {p} %',
    feels: 'pocitově {range}',
    wind: 'vítr do {w}',
    quality: { skvele: 'Skvělé', dobre: 'Dobré', snesitelne: 'Dá se' },
    // ⚠️ „Nic" vždycky s důvodem — prázdná karta vypadá jako rozbitá.
    none: {
      dest: 'Do pozítří suché okno nevychází - pořád prší nebo hrozí déšť.',
      jev: 'Do pozítří nic - bouřky, sníh nebo mlha.',
      zima: 'Do pozítří je na tohle venku moc zima.',
      horko: 'Do pozítří je na tohle venku moc horko.',
      vitr: 'Do pozítří na tohle moc fouká.',
      tma: 'Za světla se do pozítří okno nenajde.',
      data: 'Předpověď po hodinách chybí, okno nejde spočítat.',
    },
    note: 'Za světla v příštích 48 hodinách, podle pocitové teploty, větru a deště.',
  },

  // Rozsah teplot: „4 až 7 °C", ale „5 °C", když je to jedno číslo —
  // „5 až 5 °C" čte člověk jako chybu (Kdy ven, hlídaná cesta).
  tempRange: {
    range: '{min} až {max}',
  },

  // Začátek deště z radaru (R42). ⚠️ Déšť není nebezpečí — tón smí být
  // lehčí, ale věta říká, co dělat. Zdroj se přidává z `storm.source`.
  rain: {
    title: 'Déšť - {place}',
    // Nadpis, když server pošle `druh: 'snih'` — vedle věty o sněhu nesmí
    // stát „Déšť“ (Miki 30. 11. 2026: „nerozlišuje to srážky na déšť a sníh“).
    snowTitle: 'Sněžení - {place}',
    coming: 'Asi za {min} min tu začne pršet.',
    soon: 'Do 10 minut tu začne pršet.',
    advice: 'Prádlo a zvířata pod střechu.',
    // Sníh (R49): táž věta, když v místě mrzne. Nebezpečný sníh hlásí
    // výstrahy ČHMÚ — tohle je jen „za chvíli to začne".
    snowComing: 'Asi za {min} min tu začne sněžit.',
    snowSoon: 'Do 10 minut tu začne sněžit.',
    // „Právě začalo" (R50): srážky vznikly na místě, předpověď je minula.
    started: 'Právě tu začalo pršet.',
    snowStarted: 'Právě tu začalo sněžit.',
    snowAdvice: 'Auto pod střechu a na cestu víc času.',
  },

  /* Potažení dolů nahoře na stránce data natáhne znovu. Každý stav má svoje
     slovo — samotné kolečko neřekne, jestli se vůbec něco stalo. */
  refresh: {
    pull: 'Potáhni dolů a načte se znovu',
    release: 'Pusť a načte se znovu',
    working: 'Načítám…',
    done: 'Máš čerstvá data',
  },

  search: {
    placeholder: 'Najít místo…',
    myLocation: 'Moje poloha',
    noResults: 'Takové místo neznám. Zkus to napsat jinak.',
    searching: 'Hledám…',
    noFocus: 'Neřadí se podle polohy - ⌖ nabídne okolí.',
    // 🚨 Musí říct, CO Z TOHO PLYNE. „Náhradní zdroj" samo o sobě je
    // technická poznámka; člověk potřebuje vědět, že teď nemá cenu psát
    // ulici s číslem popisným, protože záloha adresy neumí.
    zeZalohy: 'Náhradní zdroj - adresu s číslem popisným teď nenajdu.',
    /* 🚨 Polohu NEHLÁSIT jako „data se nepodařilo načíst" (do 31. 8. 2026 se
       tak hlásila). Poloha nejsou data: kdo to čte, hledá chybu v připojení
       nebo v serveru, kdežto skoro vždycky jde o odepřené povolení — a to
       si spraví sám, když se mu to řekne. */
    locationFailed: 'Polohu se nepodařilo zjistit. Zkontroluj, že ji má appka povolenou.',
  },

  places: {
    saved: 'Uložená místa',
    savedAll: 'Uložená místa a trasy',
    mine: 'Moje místa',
    // ⚠️ „Tady", ne „Moje poloha": štítek je úzký a tohle je kratší i živější.
    // Delší jméno („Moje poloha") zůstává u výsledku, kde je na něj místo.
    here: 'Tady',
    hereHome: 'Tady (kde právě jsem)',
    hereAction: 'Počasí tam, kde právě jsem',
    // Karusel u terče v kartě Místa — slova oddělená svislítkem, VŽDY tři.
    hereCarousel: 'Jak|je|tady?',
    save: 'Uložit tohle místo',
    // ⚠️ Sloveso s předmětem, ne holé „Uložit" — symetricky s trasou.
    // Z pouhého slovesa nepoznáš, co se vlastně uloží.
    saveShort: 'Uložit místo',
    savedShort: 'Místo uloženo',
    remove: 'Odebrat z uložených',
    removeNamed: 'Odebrat „{name}“ z uložených',
    empty: 'Klepni na hvězdičku a místo se ti sem uloží ⭐',
    full: 'Seznam byl plný, tak vypadlo místo, které používáš nejmíň.',
    readOnly: 'Uložená místa pocházejí z novější verze appky, tady se měnit nedají. Po zavření a otevření appky by to mělo být v pořádku.',
    alreadySaved: 'Uložené už jako „{name}“.',
    // ⚠️ Krátce. „Spravovat uložená místa" se do štítku (190 px) nevešlo
    // a končilo „Spravovat uložená mí…" (Miki 13. 10. 2026: zkrátit).
    manage: 'Spravovat místa',
    manageTitle: 'Uložená místa',
    renameHint: 'Vlevo je adresa, vpravo si místo pojmenuj - Domov, Práce, Babička.',
    // ⚠️ Výzva, ne příklad. Pole je prázdné a musí být jasné, že se do něj
    // něco čeká — „Domov, Práce, Babička…" vypadalo jako už vyplněná nabídka.
    namePlaceholder: 'Zadej název',
    addressCol: 'Adresa',
    nameCol: 'Název místa',
    close: 'Zavřít',
    nameLabel: 'Jméno uloženého místa',
    // Koš ve správě — týž u míst i u tras. Popis pro čtečku a bublinu;
    // vidět je jen kresba. Po klepnutí se v řádku zeptá „Smazat? Ano / Ne".
    removeOne: 'Odebrat „{name}“',
    confirmRemove: 'Smazat?',
    confirmRemoveNamed: 'Opravdu odebrat „{name}“?',
    yes: 'Ano',
    no: 'Ne',
    // Hlídání uloženého místa (R38) — zvonek ve správě míst.
    watchCol: 'Hlídat',
    watchStart: 'Hlídat {name} - výstrahy a bouřky i se zavřenou appkou',
    watchStop: 'Přestat hlídat {name}',
    watchStarted: '{name} se teď hlídá.',
    watchStopped: '{name} se už nehlídá.',
    watchFull: 'Hlídat jde nejvýš {max} míst. Nejdřív u jiného místa zvonek vypni.',
    nameEmpty: 'Jméno nemůže být prázdné, původní zůstalo.',
    renamed: 'Přejmenováno na „{name}“.',
    removed: 'Místo „{name}“ je odebrané.',
    count: 'Využito {count} z {max} míst',
  },

  routes: {
    saved: 'Uložené trasy',
    mine: 'Moje trasy',
    save: 'Uložit tuhle trasu',
    // ⚠️ „Uložit TRASU", ne jen „Uložit". U místa je hvězdička jediné
    // tlačítko na kartě, na trase je vedle ní spousta dalších — a co se
    // vlastně uloží, z holého slovesa nepoznáš.
    saveShort: 'Uložit trasu',
    savedShort: 'Trasa uložena',
    remove: 'Odebrat tuhle trasu',
    empty: 'Zatím žádná trasa. Spočítej ji a hvězdička ji podrží.',
    // ⚠️ Správa tras mluví týmiž větami jako správa míst — viz `places`.
    count: 'Využito {count} z {max} tras',
    removed: 'Trasa „{name}“ je odebraná.',
    full: 'Seznam tras je plný - vypadla nejméně používaná.',
    manage: 'Spravovat trasy',
    title: 'Trasy',
    renameHint: 'Vlevo je cesta, vpravo si ji pojmenuj - Do práce, K babičce.',
    routeCol: 'Cesta',
    nameCol: 'Název trasy',
    nameLabel: 'Jméno uložené trasy',
    removeOne: 'Odebrat trasu „{name}“',
  },

  route: {
    title: 'Počasí na trase',
    from: 'Odkud',
    to: 'Kam',
    fromPlaceholder: 'Začátek cesty…',
    toPlaceholder: 'Cíl…',
    swap: 'Prohodit start a cíl',
    // ⚠️ Sloveso s předmětem, ne holé „Změnit" — na sbaleném řádku stojí
    //    vedle jména trasy a samo o sobě neřekne, co se vlastně změní.
    edit: 'Změnit trasu',
    collapsed: '{from} → {to} · {mode}',
    via: 'Mezibod',
    viaPlaceholder: 'Zastávka po cestě…',
    addVia: '+ Přidat mezibod',
    removeVia: 'Odebrat mezibod',
    mode: 'Jak jedeš',
    car: 'Autem',
    bike: 'Na kole',
    walk: 'Pěšky',
    straight: 'Vzdušnou čarou',
    speed: 'Rychlost',
    speedHint: 'km/h - kluzák, dron i trajekt se pohybují jinak, tohle za tebe neuhodneme.',
    straightNote: 'Přímá čára po kouli. Nevyhýbá se pevnině - pro let a volnou vodu dobrá, pro plavbu u břehu ne.',
    compute: 'Ukázat počasí',
    summary: 'Souhrn trasy',
    total: 'Celkem',
    alongTheWay: 'Po cestě',
    needBoth: 'Vyber start i cíl - jinak nemáme kam jet.',
    sameSpot: 'Start a cíl jsou totéž místo - vyber jiný cíl 😉',
    needStart: 'Cíl mám. Odkud vyrážíš? Polohu se mi zjistit nepodařilo.',
    viaSet: 'Mezibod {n}: {name}.',
    toSet: 'Cíl: {name}.',
    fromHere: 'Odsud do cíle {to} - počítám počasí po cestě.',
    computing: 'Počítám trasu…',
    failed: 'Trasu se spočítat nepovedlo. Zkusíme to ještě jednou?',
    noWeather: 'Trasu známe, počasí k ní se ale nepodařilo načíst.',
    // ⚠️ Popisek před číslem, ne holé „205 km, příjezd 18:12". Bez něj se
    // údaj dá číst jako cokoli — zbývající kilometry, ujetá vzdálenost, dojezd.
    result: 'Vzdálenost {distance}, příjezd {arrival}',
    arrival: 'Příjezd {time} - {what}.',
    estimated: 'Časy jsou odhadnuté: nemáme informace o překážkách na trati.',
    beyond: 'Konec trasy je mimo rozsah předpovědi.',
    hazards: {
      one: 'Nebezpečné počasí na {count} místě trasy.',
      few: 'Nebezpečné počasí na {count} místech trasy.',
      many: 'Nebezpečné počasí na {count} místa trasy.',
      other: 'Nebezpečné počasí na {count} místech trasy.',
    },
    rain: {
      one: 'Déšť na {count} místě trasy.',
      few: 'Déšť na {count} místech trasy.',
      many: 'Déšť na {count} místa trasy.',
      other: 'Déšť na {count} místech trasy.',
    },
    // ⚠️ Čtvrtý pád, dosazuje se do „vyraž o …": o hodinu, o dvě hodiny, o pět hodin.
    delayHours: {
      one: 'hodinu', few: '{count} hodiny', many: '{count} hodiny', other: '{count} hodin',
    },
    delayMinutes: {
      one: 'minutu', few: '{count} minuty', many: '{count} minuty', other: '{count} minut',
    },
    adviceRain: 'Pokud se chceš vyhnout dešti, vyraž o {delay} později - počasí vychází líp.',
    adviceHazard: 'Pokud se chceš vyhnout tomu nejhoršímu ({what}), vyraž o {delay} později - počasí vychází líp.',
    adviceRainEarlier: 'Pokud se chceš vyhnout dešti, vyraž o {delay} dřív - počasí vychází líp.',
    adviceHazardEarlier: 'Pokud se chceš vyhnout tomu nejhoršímu ({what}), vyraž o {delay} dřív - počasí vychází líp.',
    clear: 'Po cestě neočekáváme déšť.',
    adviceNow: 'Vyrazit teď je stejně dobré jako počkat. Rozhodni se ty.',
    departure: 'Odjezd',
    // Čas odjezdu (R26). „Teď" je výchozí; plán se zadává datem a časem.
    departurePlan: 'Naplánovat',
    departureAt: 'Datum a čas odjezdu',
    // ⚠️ Odjezd se píše na ZAČÁTEK souhrnu, jakmile není „teď". Bez něj by
    // „příjezd zítra 9:12" nešlo odlišit od cesty, která trvá celou noc.
    resultPlanned: 'Odjezd {departure}, vzdálenost {distance}, příjezd {arrival}',
    collapsedPlanned: '{from} → {to} · {mode} · {departure}',
    // 🚨 Nic z toho nesmí mlčet: plán, který tiše zmizí nebo se tiše změní,
    // se od vady nedá odlišit.
    departureExpired: 'Plánovaný odjezd už minul, počítám od teď.',
    departurePast: 'Odjezd nemůže být v minulosti - nastavil jsem nejbližší možný čas.',
    departureTooFar: 'Předpověď sahá jen {days} dní dopředu - nastavil jsem nejzazší možný čas.',
    later: '+{hours} h',
    badgeHazard: '{count}× nebezpečí',
    badgeRain: '{count}× déšť',
    badgeClear: 'beze srážek',
    now: 'Teď',
    // 🚨 TŘI VĚTY, PROTOŽE KLEPNUTÍ DĚLÁ TŘI RŮZNÉ VĚCI. Do 31. 8. 2026 se
    // psala jen ta první — i nad hotovou trasou, kde klepnutí start NEZADÁ,
    // ale PŘEPÍŠE CÍL. Michal: *„je tam nepravda, že klepnutím do mapy
    // přidáváš start a dalším cíl, když koukám na hotovou trasu."*
    pickHint: 'Klepnutím do mapy zadáš start, dalším cíl.',
    pickHintTo: 'Klepnutím do mapy zadáš cíl.',
    pickHintVia: 'Klepnutím do mapy zadáš mezibod.',
    pickedVia: 'Mezibod je z mapy.',
    mapWaiting: 'Mapa se ukáže, až se spočítá trasa.',
    pickedFrom: 'Start je z mapy. Teď klepni na cíl.',
    pickedTo: 'Cíl je z mapy.',
    start: 'Start',
    finish: 'Cíl',
    // Legenda barev pod mapou. ⚠️ Barva bodu je bez ní hádanka: mapa
    // ukazuje čtyři odstíny a nikde nestojí, co který znamená. Michal
    // 30. 8. 2026 chtěl vysvětlivky u bodů — tohle je ta levnější půlka,
    // která odpovídá na častější otázku („proč je červený?").
    legend: 'Co znamenají body na trase',
    legendOk: 'beze srážek',
    legendRain: 'déšť',
    legendHazard: 'nebezpečné počasí',
    legendUnknown: 'za obzorem předpovědi',
    // 🚨 Bublina po klepnutí na bod v mapě EXISTOVALA od začátku (čas
    // příjezdu, počasí, teplota) — jen o ní nikdo nevěděl. Michal
    // 30. 8. 2026 si vysvětlivky u bodů vyžádal jako novou funkci,
    // přestože hotová byla; mlčení z ní udělalo neexistující.
    // ⚠️ Na telefonu není kurzor, který by ručičkou napověděl, takže to
    // musí být napsané.
    legendTap: 'Klepni na bod v mapě a uvidíš, kdy tam budeš a co tam bude.',
  },

  now: {
    feelsLike: 'Pocitově',
    wind: 'Vítr',
    gusts: 'V nárazech',
    humidity: 'Vlhkost',
    precipitation: 'Srážky',
    pressure: 'Tlak',
    cloudCover: 'Oblačnost',
    uvIndex: 'UV index',
    // Slovní stupeň pod číslem UV. ⚠️ „zátěž" tam patří: samotné „nízká"
    // by u dlaždice nadepsané „UV index" nebylo poznat, čeho se týká.
    uvNizka: 'nízká zátěž',
    uvStredni: 'střední zátěž',
    uvVysoka: 'vysoká zátěž',
    uvVelmiVysoka: 'velmi vysoká zátěž',
    uvExtremni: 'extrémní zátěž',
    sunrise: 'Východ',
    sunset: 'Západ',
    moon: 'Měsíc',
    pressure: 'Tlak',
    pressureLocal: 'v místě {value}',
    elevation: '{value} n. m.',
    updated: 'Aktualizováno {time}',
    // Za slovem počasí, když ho dosadil radar ČHMÚ místo modelu (`radar-now.js`).
    // ⚠️ Jen značka: vedle teploty a „Tady" je na 320 px místo na ~140 px.
    // Celá věta (a citace ČHMÚ, CC BY 4.0) jde do řádku „Aktualizováno".
    byRadar: 'radar',
    radarSource: 'srážky teď podle radaru ČHMÚ',
  },

  forecast: {
    hourly: 'Dalších 48 h po hodinách',
    daily: '7 dní',
    today: 'Dnes',
    tomorrow: 'Zítra',
    high: 'Nejvýš',
    low: 'Nejníž',
    chanceOfRain: 'Pravděpodobnost deště',
    // Nárazy v předpovědi. V dlaždici hodiny jen číslo (jednotku nese
    // rychlost nad ním), u dne celé „nárazy 45 km/h".
    gusts: 'nárazy {w}',
  },

  weather: {
    clear: 'Jasno',
    mostlyClear: 'Skoro jasno',
    partlyCloudy: 'Polojasno',
    overcast: 'Zataženo',
    // 🚨 Zataženo JEN vysoko. Slunce je vidět, jen přes závoj — viz `jenZavoj()`.
    veiledSun: 'Slunce přes vysokou oblačnost',
    fog: 'Mlha',
    drizzle: 'Mrholení',
    freezingRain: 'Mrznoucí déšť',
    rain: 'Déšť',
    heavyRain: 'Vydatný déšť',
    snow: 'Sněžení',
    heavySnow: 'Vydatné sněžení',
    rainShowers: 'Dešťové přeháňky',
    snowShowers: 'Sněhové přeháňky',
    thunderstorm: 'Bouřka',
    hailstorm: 'Bouřka s krupobitím',
    unknown: 'Neznámé',
  },

  // ⚠️ Zkratka je to, co se vejde do řádku. Plný název je v `windDirLong`
  // a ukazuje se jako bublina — viz poznámka v `app.js`.
  windDir: {
    n: 'S', nne: 'SSV', ne: 'SV', ene: 'VSV',
    e: 'V', ese: 'VJV', se: 'JV', sse: 'JJV',
    s: 'J', ssw: 'JJZ', sw: 'JZ', wsw: 'ZJZ',
    w: 'Z', wnw: 'ZSZ', nw: 'SZ', nnw: 'SSZ',
  },

  /**
   * Odkud vítr fouká, celým jménem.
   *
   * Šestnáct směrů: čtyři hlavní (S, V, J, Z), čtyři mezi nimi (SV, JV, JZ,
   * SZ) a osm ještě jemnějších, kde se skládá hlavní směr s vedlejším —
   * „východo-severovýchod" je mezi východem a severovýchodem.
   */
  windDirLong: {
    n: 'severní', nne: 'severo-severovýchodní', ne: 'severovýchodní', ene: 'východo-severovýchodní',
    e: 'východní', ese: 'východo-jihovýchodní', se: 'jihovýchodní', sse: 'jiho-jihovýchodní',
    s: 'jižní', ssw: 'jiho-jihozápadní', sw: 'jihozápadní', wsw: 'západo-jihozápadní',
    w: 'západní', wnw: 'západo-severozápadní', nw: 'severozápadní', nnw: 'severo-severozápadní',
  },


  /**
   * Fáze Měsíce.
   *
   * ⚠️ Jediný údaj v appce, který není předpověď, ale astronomie — počítá
   * se doma, viz `lib/moon.js`.
   */
  moonPhase: {
    new: 'Nov',
    waxingCrescent: 'Dorůstající srpek',
    firstQuarter: 'První čtvrť',
    waxingGibbous: 'Dorůstající měsíc',
    full: 'Úplněk',
    waningGibbous: 'Ubývající měsíc',
    lastQuarter: 'Poslední čtvrť',
    waningCrescent: 'Ubývající srpek',
  },

  pollen: {
    title: 'Pyly',
    alder: 'Olše',
    birch: 'Bříza',
    grass: 'Trávy',
    mugwort: 'Pelyněk',
    olive: 'Oliva',
    ragweed: 'Ambrózie',
    level: {
      none: 'Žádný',
      low: 'Nízká',
      moderate: 'Střední',
      high: 'Vysoká',
      veryHigh: 'Velmi vysoká',
    },
    none: 'Pro tohle místo nejsou data o pylu.',
    allClear: 'Dnes se ve vzduchu nevznáší nic měřitelného. Alergici mohou vydechnout.',
    measured: 'Naměřeno teď, ve vzduchu.',
  },

  radar: {
    title: 'Srážkový radar',
    play: 'Přehrát',
    pause: 'Zastavit',
    observed: 'Naměřeno',
    scrub: 'Čas snímku',
    now: 'teď',
    ago: 'před {min} min',
    in: 'za {min} min',
    nowcast: 'Dopočet',
    nowcastChmi: 'Předpověď ČHMÚ',
    disabled: 'Mapa je vypnutá parametrem ?nomap=1 v adrese.',
    mapFailed: 'Mapu se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.',
    noWebgl: 'Tenhle prohlížeč mapu nevykreslí - nemá zapnuté 3D vykreslování (WebGL).',
  },

  // Hodnotit appku (vzor Gulpka). Ukazuje se JEN v androidím obalu.
  rate: {
    title: 'Hodnocení',
    open: 'Ohodnotit appku',
  },

  // Pozvánka do Google Play (vzor Gulpka). Ukazuje se JEN na webu.
  playCta: {
    title: 'Appka pro Android',
    sub: 'Widget a upozornění na déšť',
    go: 'Získat',
    close: 'Skrýt',
  },

  settings: {
    title: 'Nastavení',
    language: 'Jazyk',
    languageAuto: 'Podle zařízení',
    primary: 'Domovská obrazovka se zobrazí jako:',
    theme: 'Vzhled',
    themeAuto: 'Podle zařízení',
    themeLight: 'Světlý',
    themeDark: 'Tmavý',
    themePink: 'Růžový',
    themePinkDark: 'Tmavě růžový',
    themeCamo: 'Expedice CZ',
    units: 'Jednotky',
    unitsNote: 'Metrické nebo imperiální.',
    temperature: 'Teplota',
    wind: 'Rychlost větru',
    precipitation: 'Srážky',
    distance: 'Vzdálenost',
    about: 'O aplikaci',
    privacy: 'Zásady ochrany soukromí',
    briefs: 'Ranní a večerní zpráva',
    // Druhý řádek pod ním (Miki 24. 11. 2026). Fáze = čtyři hlavní okamžiky
    // (nov, čtvrti, úplněk) v den, kdy nastanou — viz `brief.moon`.
    briefsMoon: 'Hlásí i fáze Měsíce.',
    briefsOff: 'Vypnuto',
    briefsOn: 'Zapnuto',
    briefMorning: 'Ráno v',
    briefEvening: 'Večer v',
    // 🚨 Musí být vidět, PRO JAKÉ MÍSTO zpráva chodí — poloha je ta poslední,
    // kterou appka zná, a kdo odjel a appku neotevřel, dostane starou (R25).
    briefsWhere: 'Zprávy chodí pro {place} - poslední místo, kde appka zjistila polohu.',
    briefsNoPlace: 'Zatím není odkud: zprávy chodí pro poslední zjištěnou polohu, a tu appka ještě nemá. Klepni na ⌖ u hledání.',
    briefsWeb: 'V prohlížeči zprávy chodit neumí - potřebují appku z Google Play.',
    version: 'MeteoTrace {version}',
    sources: 'Předpověď a pyl: Open-Meteo. Radar: RainViewer, předpověď srážek ČHMÚ (CC BY 4.0). Výstrahy: ČHMÚ, záloha MeteoAlarm. Bouřky: radar ČHMÚ (CC BY 4.0). Mapa: vlastní dlaždice z dat OpenStreetMap (ODbL). Trasy a hledání: openrouteservice / HeiGIT. Hranice území: ČÚZK RÚIAN.',
  },

  /* Dary (R7).
     🚨 Dar nikdy nic neodemyká — a appka to říká nahlas. Nabídka platby
     v jinak bezplatné appce vypadá jako past, dokud se nedopoví, že za ní
     nic není. */
  donate: {
    open: 'Podpořit appku',
    title: 'Podpořit MeteoTrace',
    intro: 'Appka je zdarma, bez reklam a nic v ní není schované za platbu. Jestli tě někdy nechala dojet suchého, můžeš přihodit korunu.',
    nothing: 'Dar nic neodemyká - není co odemykat. Celá appka je zdarma a zůstane.',
    qrTitle: 'QR platba',
    qrNote: 'Naskenuj ji v bankovní appce - účet i částka se vyplní samy.',
    amount: 'Částka',
    customLabel: 'Nebo vlastní částka (Kč)',
    account: 'Účet: {iban}',
    noAmount: 'V kódu není částka - banka se zeptá.',
    withAmount: 'V kódu je {amount} Kč.',
    /* ⚠️ Když se kód nepovede nakreslit, musí zůstat cesta k zaplacení. */
    qrFailed: 'Kód se nepodařilo nakreslit. Číslo účtu nad ním funguje stejně dobře.',
    opensOut: 'Otevře se v prohlížeči',
    /* 🚨 Revolut ani PayPal poznámku předvyplnit neumí — jde do nich jen
       částka. Bez téhle věty by dar přes ně splynul s dary pro ostatní
       appky: chodí na týž účet a nenesou variabilní symbol. */
    noteLabel: 'Do poznámky napiš:',
    noteWhy: 'Revolut ani PayPal poznámku samy nevyplní. Podle ní se pozná, že dar mířil na MeteoTrace.',
    copy: 'Kopírovat',
    copied: 'Zkopírováno',
    copyFailed: 'Označeno - zkopíruj sám',
    thanks: 'Díky i za to, že jsi dočetl až sem.',
  },

  /* Crosslinky na vlastní projekty (R7). Do nastavení, nikdy na hlavní
     obrazovku — nabídka jiných produktů uprostřed předpovědi je reklama. */
  more: {
    title: 'Další od nás',
    note: 'Naše vlastní projekty, ne reklama třetí strany.',
    mob: 'Záloha celého počítače, ze které se opravdu vrátíš, a záchranné médium, které nastartuje i bez Windows. Pro Windows 10 a 11, zdarma.',
    mobAlt: 'Master of Backups (MoB) - záloha celého počítače a záchranné médium pro Windows',
    // Česky i slovensky mluvícím česká stránka MoBa, ostatním anglická.
    mobUrl: 'https://mobackup.cz/cs/',
    mobImg: 'img/mob-cs.webp',
    gulpka: 'Napij se - připomínač pitného režimu',
    vtcleaner: 'Bezpečný čistič Windows',
    itrady: 'Praktické rady a tipy ze světa IT',
    mailnino: 'E-mailový klient, který umí datovky',
    // Texty webnina dodal Marketing, Miki je schválil (2. 12. 2026). Placená
    // služba: „Placená služba." na konci musí zůstat, „zdarma" nikdy.
    webnino: 'Kompletní a komfortní e-mailový program v prohlížeči. Přidáš si schránky, které už máš, i datové schránky a pošta se třídí a odesílá, i když máš vypnutý počítač. Placená služba.',
    webninoAlt: 'webnino - e-mailový program v prohlížeči',
    madmajkl: 'Hudba Michala Foista - album, klipy, zpěvník',
    madmajklEshop: 'CD a merch MadMajkl',
  },

  /* Kdy to bude.
     🚨 Den se připisuje, jakmile není dnešní. Praha → Norimberk pěšky je
     60 hodin a bez data z toho bylo „příjezd v 22:31" — vypadalo to jako
     dnes večer. Viz `lib/when.js`. */
  when: {
    tomorrow: 'zítra {time}',
    yesterday: 'včera {time}',
    date: '{date} {time}',
  },

  /* Ranní a večerní zpráva (`R25`). Skládá je server, obal je jen zobrazí —
     proto tady, a ne v `strings.xml` obalu: ten se řídí jazykem SYSTÉMU,
     kdežto jazyk appky je volba uživatele (`R10`).
     ⚠️ Řádek musí být čitelný na zamčeném displeji, tedy krátký. Řádek je
     jeden na úsek (`R45`): ráno jen dnešek, večer noc a zítřek. */
  brief: {
    today: 'Dnes',
    tomorrow: 'Zítra',
    tonight: 'V noci',
    line: '{day} {temp} · {what}',
    // U noci jen minimum — rozhoduje o mrazu, ne o oblékání.
    low: 'nejníž {t}',
    // ⚠️ NE „déšť {p} %": jev už se jmenuje o řádek výš a vyšlo z toho
    // „Déšť, déšť 70 %". Pravděpodobnost je navíc to, co ta hodnota je.
    rain: 'pravděpodobnost {p} %',
    // Směr zkratkou: celé jméno („jihozápadní") by na zamčeném displeji
    // vytlačilo nárazy na další řádek.
    wind: 'vítr {dir} až {w}',
    windNoDir: 'vítr až {w}',
    variable: 'proměnlivý',
    calm: 'bezvětří',
    gusts: 'nárazy {g}',
    // Hlavní fáze Měsíce, která padne na dnešek (den místa) — první řádek.
    // Bez slovesa: ranní zpráva ji hlásí předem, večerní potom.
    moon: {
      new: '{icon} Nov dnes v {time}',
      firstQuarter: '{icon} První čtvrť dnes v {time}',
      full: '{icon} Úplněk dnes v {time}',
      lastQuarter: '{icon} Poslední čtvrť dnes v {time}',
    },
    titleMorning: 'Ráno · {place}',
    titleEvening: 'Večer · {place}',
  },

  // Hlídaná cesta (R41) — upozornění hodinu před odjezdem a jeho nastavení.
  // ⚠️ Věty do upozornění skládá SERVER (`lib/route-watch.js`), v jazyce
  // appky; obal je jen zobrazí.
  routeWatch: {
    title: 'Cesta „{name}“',
    calm: 'Odjezd v {time}: po celé cestě sucho, {range}.',
    rain: 'Odjezd v {time}: déšť na {n} z {total} míst po cestě, {range}.',
    // Totéž v mrazu. Smíšené: část bodů prší, část sněží.
    snow: 'Odjezd v {time}: sněžení na {n} z {total} míst po cestě, {range}.',
    mixed: 'Odjezd v {time}: déšť nebo sníh na {n} z {total} míst po cestě, {range}.',
    hazard: 'Odjezd v {time}: kolem {at} {what} ({temp}).',
    wind: 'Odjezd v {time}: silný vítr po cestě, až {wind}.',
    better: ' Vyjeď v {time} a mineš to.',
    betterPartly: ' Vyjeď v {time}, bude to lepší.',
    everyDay: 'každý den',
    day1: 'Po', day2: 'Út', day3: 'St', day4: 'Čt', day5: 'Pá', day6: 'So', day7: 'Ne',
    // Nastavení v řádku trasy ve správě.
    start: 'Hlídat cestu „{name}“',
    on: 'Cesta „{name}“ se hlídá: {days} v {time}',
    departure: 'Odjezd',
    days: 'Dny',
    onlyHazard: 'Jen když po cestě něco hrozí',
    note: 'Ozvu se hodinu před odjezdem - co čeká po cestě a jestli je lepší vyrazit dřív nebo později.',
    save: 'Hlídat',
    update: 'Uložit',
    stop: 'Přestat hlídat',
    computing: 'Počítám trasu…',
    failed: 'Trasu se nepodařilo spočítat, hlídání se nezapnulo. Zkus to za chvíli.',
    noDays: 'Vyber aspoň jeden den.',
    noTime: 'Zadej čas odjezdu.',
    started: 'Cesta „{name}“ se hlídá: {days} v {time}.',
    stopped: 'Cesta „{name}“ se už nehlídá.',
    // Stav na pozadí v nastavení.
    statusNext: '{name}: příští kontrola {when}.',
    statusNotPlanned: '{name}: další kontrola není naplánovaná - otevři správu tras a ulož hlídání znovu.',
    statusNothing: 'Telefon žádnou cestu nehlídá, ač appka nějakou hlídanou má - otevři správu tras a ulož hlídání znovu.',
    statusFailed: '{name}: budík zazvonil {when}, ale upozornění nepřišlo: {why}.',
  },

  // Widget na ploše (R29). Schválně krátce — widget 4×1 má jeden řádek.
  widget: {
    feels: 'Pocitově {temp}',
    hiLo: '↑{hi}  ↓{lo}',
    // ⚠️ „Od {when} déšť", ne „Kolem {when} začne pršet": `when` bývá
    // i „zítra 03:00" a „kolem zítra" se česky neřekne.
    rainAt: 'Od {when} déšť',
    snowAt: 'Od {when} sněžení',
    dryAt: 'Od {when} sucho',
    snowStops: 'Od {when} přestane sněžit',
    keepsRaining: 'Příštích 12 hodin bude pršet',
    keepsSnowing: 'Příštích 12 hodin bude sněžit',
    drizzleAt: 'Od {when} mrholení',
    keepsDrizzling: 'Příštích 12 hodin bude mrholit',
    // ⚠️ Ne „bez deště": v zimě by to byla polopravda — sníh je taky srážka.
    dry: 'Příštích 12 hodin nic nespadne',
    // „Teď" podle radaru (R51 i na ploše, R53). Věta zároveň cituje zdroj
    // (CC BY 4.0) a vysvětlí, proč widget hlásí sníh, který předpověď nevidí.
    // ⚠️ Kdy to přestane, radar neví — proto žádné „od" ani „do".
    // 🚨 Věta jev JMENUJE, i když velký widget má nad ní „Sněžení": úzký
    // 4×1 slovo nemá, jen větu, a „Teď podle radaru ČHMÚ" tam neřeklo, co
    // padá (náhled na emulátoru 30. 11. 2026).
    radarSnow: 'Sněží podle radaru ČHMÚ',
    radarRain: 'Prší podle radaru ČHMÚ',
    radarStorm: 'Bouřka podle radaru ČHMÚ',
  },

  // Widget pro cizí weby (R57, embed.html). Čte ho návštěvník cizího webu,
  // který o MeteoTrace nemusel nikdy slyšet.
  embed: {
    label: 'Počasí pro {place}',
    updated: 'Aktualizováno {time}',
    // Návštěvník s tím nic neudělá, proto jen to, že se to vrátí.
    unavailable: 'Počasí se teď nepodařilo načíst, za chvíli to zkusím znovu.',
    // Uvidí ho správce webu, když widget vkládá.
    noPlace: 'Widget potřebuje v adrese lat a lon.',
    source: 'MeteoTrace',
    sourceTitle: 'Počasí na trase - MeteoTrace',
  },

  warnings: {
    title: 'Výstrahy',
    none: 'Aktuálně nemáme žádné meteo výstrahy.',
    noneFor: 'Pro {place} aktuálně nemáme žádné meteo výstrahy.',
    // ⚠️ NE „výstrahy se nevydávají" — pro New York se vydávají, jen my
    // sledujeme evropský systém. Tvrdit uživateli klid, o kterém nic nevíme,
    // je horší než přiznat mezeru.
    outside: 'Výstrahy pro tuhle oblast neumíme - sledujeme evropský systém.',
    unsure: 'Nevím, kterých míst se týkají, tak ukazuju všechny.',
    unavailable: 'Výstrahy se nepodařilo načíst.',
    /* 🚨 Jak je zpráva stará, stojí u výstrah VŽDYCKY (Michal 25. 9. 2026).
       Starší než 12 hodin se neukazuje vůbec, takže víc než hodiny tu není. */
    issuedJustNow: 'Vydáno právě teď ({time})',
    issuedMinutes: { one: 'Vydáno před minutou ({time})', few: 'Vydáno před {count} minutami ({time})', many: 'Vydáno před {count} minutami ({time})', other: 'Vydáno před {count} minutami ({time})' },
    issuedHours: { one: 'Vydáno před hodinou ({time})', few: 'Vydáno před {count} hodinami ({time})', many: 'Vydáno před {count} hodinami ({time})', other: 'Vydáno před {count} hodinami ({time})' },
    unnamed: 'Výstraha',
    // ⚠️ Konec nebezpečí je zpráva, na kterou se čeká. Řekne se JEDNOU
    // a pak karta zmizí — opakovat dobrou zprávu znamená ji znehodnotit.
    ended: 'Výstrahy skončily. Pro {place} teď žádná neplatí.',
    endedNoPlace: 'Výstrahy skončily. Teď už žádná neplatí.',
    appliesTo: 'Platí pro {place}.',
    areaUncertain: 'Nepodařilo se přesně určit, kde platí.',
    from: 'od {time}',
    until: 'do {time}',
    fromUntil: '{from}-{until}',
    severity: {
      extreme: 'Extrémní',
      severe: 'Vysoká',
      moderate: 'Střední',
      minor: 'Nízká',
      unknown: 'Neznámá závažnost',
    },
  },

  /* Statistiky (R35): jaké počasí na místě nebo po trase DOOPRAVDY bylo.
     ⚠️ Věty o stavu (načítám, prázdno, nejde to) musí říct, CO DĚLAT —
     prázdná obrazovka bez vysvětlení se nedá odlišit od rozbité. */
  stats: {
    modeAria: 'Statistiky pro místo, nebo pro trasu',
    period: 'Období',
    periods: {
      h48: 'Posledních 48 hodin',
      7: '7 dní',
      month: 'Poslední měsíc',
      m3: 'Poslední 3 měsíce',
      year: 'Poslední rok',
      thisyear: 'Aktuální rok',
      lastyear: 'Minulý rok',
      all: 'Od začátku (1940)',
      custom: 'Vlastní…',
    },
    from: 'Od',
    to: 'Do',
    rangeYears: 'Roky {from}-{to}',
    loading: 'Načítám, jak tam bylo…',
    empty: 'Pro tohle období žádné údaje nemám.',
    pickRange: 'Vyber obě data - od kdy do kdy.',
    noPlace: 'Nejdřív vyber místo: najdi ho nahoře, nebo klepni na uložené.',
    noRoute: 'Nejdřív zadej trasu na záložce Trasa. Tady pak uvidíš, jak bylo na startu, zastávkách a v cíli.',
    failed: 'Historii počasí se nepodařilo načíst. Zkus to za chvíli znovu.',
    summary: 'Jak tam bylo',
    tempMean: 'Průměrná teplota',
    tempMax: 'Nejtepleji',
    tempMin: 'Nejchladněji',
    precip: 'Srážky',
    rainDays: { one: '{count} deštivý den', few: '{count} deštivé dny', many: '{count} deštivého dne', other: '{count} deštivých dní' },
    wettest: 'Nejvíc napršelo',
    dryStreak: 'Nejdéle bez deště',
    wetStreak: 'Nejdéle pršelo',
    days: { one: '{count} den', few: '{count} dny', many: '{count} dne', other: '{count} dní' },
    // ⚠️ Oblačnost, ne „sluneční svit": ten archiv nadsazuje skoro na
    // dvojnásobek (viz `JASNO_DO_PCT` v lib/stats.js).
    cloud: 'Oblačnost',
    clearDays: { one: '{count} jasný den', few: '{count} jasné dny', many: '{count} jasného dne', other: '{count} jasných dní' },
    gust: 'Nejsilnější náraz',
    wind: 'Převládající vítr',
    windShare: '{days} z {total} dní',
    tropical: 'Tropické dny',
    tropicalNote: '{temp} a víc',
    frost: 'Mrazové dny',
    frostNote: 'v noci pod nulou',
    snow: 'Dny se sněžením',
    /* Posledních 48 hodin po hodinách (8. 10. 2026). ⚠️ Jiný zdroj než dny —
       model předpovědi, ne archiv; `hourlyNote` to musí říct. */
    hours: { one: '{count} hodina', few: '{count} hodiny', many: '{count} hodiny', other: '{count} hodin' },
    rainHours: { one: '{count} hodina s deštěm', few: '{count} hodiny s deštěm', many: '{count} hodiny s deštěm', other: '{count} hodin s deštěm' },
    wettestHour: 'Nejvíc za hodinu',
    snowHours: 'Sněžilo',
    windShareHours: '{hours} z {total} hodin',
    pressureNow: 'Tlak teď',
    pressureChange: '{value} za {hours} h',
    nowValue: 'teď {value}',
    hourlyNote: 'Po hodinách bere appka údaje z modelu předpovědi, ne z archivu. Jsou čerstvé až do teď, ale od statistik po dnech se můžou lišit o stupeň nebo dva.',
    chart: 'Průběh',
    chartAria: 'Graf: {what} za zvolené období. Šipkami vybereš den.',
    chartAriaHour: 'Graf: {what} za posledních 48 hodin. Šipkami vybereš hodinu.',
    chartStep: { hour: 'Po hodinách.', day: 'Po dnech.', week: 'Po týdnech.', month: 'Po měsících.' },
    chartYears: 'Po rocích, jen celé roky.',
    chartTap: 'Klepni do grafu a uvidíš hodnoty s datem.',
    chartTapHour: 'Klepni do grafu a uvidíš hodnoty s datem a časem.',
    /* Přepínač veličin (6. 10. 2026): tytéž údaje, které appka ukazuje
       u předpovědi. ⚠️ UV index ne — archiv ho nemá. */
    quantityAria: 'Co graf ukazuje',
    q: {
      temp: 'Teplota',
      feels: 'Pocitová',
      precip: 'Srážky',
      wind: 'Vítr',
      humidity: 'Vlhkost',
      cloud: 'Oblačnost',
      pressure: 'Tlak',
    },
    // Co která veličina znamená — řekne se jednou pod grafem.
    qNote: {
      temp: 'Nejvyšší a nejnižší teplota vzduchu.',
      feels: 'Pocitová teplota započítává vítr, vlhkost a slunce.',
      precip: 'Déšť i sníh přepočtený na vodu.',
      wind: 'Nejsilnější vítr a nejsilnější nárazy.',
      humidity: 'Průměrná relativní vlhkost vzduchu.',
      cloud: 'Průměrná oblačnost během dne.',
      pressure: 'Průměrný tlak přepočtený na hladinu moře, jako u předpovědi.',
    },
    // Totéž po hodinách — hodina nemá „nejvyšší a nejnižší" ani „průměr dne".
    qNoteHour: {
      temp: 'Teplota vzduchu v každé hodině.',
      feels: 'Pocitová teplota započítává vítr, vlhkost a slunce.',
      precip: 'Srážky za každou hodinu, déšť i sníh přepočtený na vodu.',
      wind: 'Vítr a nejsilnější nárazy v každé hodině.',
      humidity: 'Relativní vlhkost vzduchu v každé hodině.',
      cloud: 'Oblačnost v každé hodině.',
      pressure: 'Tlak přepočtený na hladinu moře, jako u předpovědi.',
    },
    // Jména čar a sloupců v legendě a v bublině po klepnutí.
    series: {
      temp: 'Teplota',
      feels: 'Pocitová',
      max: 'Nejvýš',
      min: 'Nejníž',
      precip: 'Srážky',
      wind: 'Vítr',
      gust: 'Nárazy',
      dir: 'Směr',
      humidity: 'Vlhkost',
      cloud: 'Oblačnost',
      pressure: 'Tlak',
      yearMean: 'Průměr roku',
      yearPrecip: 'Úhrn za rok',
    },
    yearsOnly: 'Za víc než dva roky appka čte jen teplotu a srážky. Ostatní údaje ukáže pro kratší období.',
    meanValue: 'průměr {value}',
    perYear: '{value} za rok',
    wettestShort: 'nejvíc {year}',
    visited: 'Kde jsem byl',
    visitedHint: 'Místa, kde jsi klepl na „Tady“. Zůstávají jen v tomhle telefonu.',
    visitedUnnamed: 'Moje poloha',
    routeTitle: 'Jak bylo po trase',
    routeHint: 'Klepni na bod a uvidíš ho podrobně.',
    routeStart: 'Start',
    routeVia: 'Zastávka {n}',
    routeEnd: 'Cíl',
    years: 'Roky',
    yearsMean: 'Průměr {from}-{to}',
    change: 'Oteplení',
    changeNote: '{from}-{to} proti 1961-1990',
    warmestYear: 'Nejteplejší rok',
    coldestYear: 'Nejchladnější rok',
    wettestYear: 'Nejdeštivější rok',
    driestYear: 'Nejsušší rok',
    warmestShort: 'nejtepleji {year}',
    partialYear: 'Rok {year} není celý, do rekordů ani do grafu se nepočítá.',
    source: 'Údaje jsou z meteorologického modelu v síti asi 10-25 km, ne z jedné stanice. V horách a údolích se můžou lišit. Zdroj: Open-Meteo.',
  },

  /* Povolení polohy v nastavení (30. 9. 2026). Logika je v lib/location-access.js.
     ⚠️ Každá nápověda musí říct, CO UDĚLAT — „zakázaná" bez návodu je slepá ulička. */
  location: {
    setting: 'Poloha',
    granted: 'Povolená',
    notYet: 'Zatím nepovolená',
    denied: 'Zakázaná',
    off: 'V telefonu vypnutá',
    unsupported: 'Tohle zařízení polohu neumí.',
    allow: 'Povolit polohu',
    turnOn: 'Zapnout polohu',
    askHint: 'Bez ní nejede „Tady“, widget ani ranní zpráva.',
    grantedHint: 'Naposledy zjištěná: {place}.',
    deniedHintApp: 'Když se Android sám nezeptá, otevře se nastavení telefonu - zapni tam v Oprávnění Polohu.',
    deniedHintWeb: 'Prohlížeč má polohu pro tuhle stránku zakázanou. Povol ji u ikony zámku vedle adresy a načti stránku znovu.',
    offHint: 'Appka povolení má, ale poloha je v telefonu vypnutá.',
    deniedNotice: 'Poloha není povolená. Zapneš ji v nastavení (⚙) jedním klepnutím.',
    offNotice: 'Poloha je v telefonu vypnutá. Zapneš ji z nastavení (⚙) jedním klepnutím.',
  },

  time: {
    min: 'min',
    hour: 'h',
  },

  error: {
    offline: 'Jsi bez připojení - tohle jsou naposledy stažená data.',
    stale: 'Nepodařilo se obnovit - tahle data jsou {age} stará.',
    failed: 'Data se nepodařilo načíst.',
    retry: 'Zkusit znovu',
    beyondForecast: 'Tak daleko dopředu předpověď zatím nesahá.',
    /* 🚨 Ochrana, o které se mlčí, se nedá odlišit od poruchy. Obojí chodí
       jako 429 a znamená něco jiného: u prvního se čeká minutu, u druhého
       do zítřka. Věta proto musí říct, CO DĚLAT. */
    tooMany: 'Moc dotazů naráz. Dej tomu minutu a zkus to znovu.',
    quota: 'Denní příděl tras je vyčerpaný, zítra bude zas. Meteostanice a radar jedou dál.',
  },
};
