/* ══════════════════════════ 00 · Konfiguration ══════════════════════════
   Alle Adressen, Konstanten und Farben an einer Stelle. Sonst keine Literale im Code. */
const CFG = (() => {
  const DATA_REPO = 'marcesss97/Wind'; // Datenspiegel der Windsack-GitHub-Aktion (Zweig «data», mit CORS)
  // Lawinengelände des SLF (ATH: Anriss, Auslauf, Folgen · CAT: Anriss- und Auslaufzonen); Kachelordnung z/y/x
  const slfTiles = (id) => `https://map.slf.ch/public/mapcache/wmts/1.0.0/${id}/default/GoogleMapsCompatible/{z}/{y}/{x}.png`;
  const wmts = (layer, ext) => `https://wmts.geo.admin.ch/1.0.0/${layer}/default/current/3857/{z}/{x}/{y}.${ext}`;
  const CESIUM = '1.147.0';   // 3D-Ansicht (View3D): nachgeladene CesiumJS-Version
  const CES = `https://cdn.jsdelivr.net/npm/cesium@${CESIUM}/Build/Cesium/`;
  const ZONE_WORDS = ['grün', 'orange', 'rot'];   // Risikozonen als Farbwort (Reihenfolge risk)
  const PULVER_ASPECTS = ['NW', 'N', 'NE', 'E'];   // Expositionen des Presets «Pulver sicher» und Vorgabe beim Einschalten der Zeile
  return Object.freeze({
    version: '1.0',
    url: {
      bulletin: 'https://aws.slf.ch/api/bulletin/caaml/de/geojson',
      mirror: (f) => `https://raw.githubusercontent.com/${DATA_REPO}/data/${f}?t=${Math.floor(Date.now() / 3e5)}`,
      stationsDirect: 'https://measurement-api.slf.ch/public/api/imis/stations',
      stationPage: (code) => `https://whiterisk.ch/de/conditions/measurements/station/IMIS/${encodeURIComponent(code)}`,
      identify: 'https://api3.geo.admin.ch/rest/services/api/MapServer/identify',
      search: 'https://api3.geo.admin.ch/rest/services/api/SearchServer',
      profile: 'https://api3.geo.admin.ch/rest/services/profile.json',
      forecast: 'https://api.open-meteo.com/v1/forecast',
      slopeTile: (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.hangneigung-ueber_30/default/current/3857/${z}/${x}/${y}.png`,
      demTile: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
      slfBulletinPage: 'https://whiterisk.ch/de/conditions',
      osrmTable: 'https://router.project-osrm.org/table/v1/driving/',   // Autofahrzeit (OpenStreetMap, öffentlicher Dienst)
      ptConnections: 'https://transport.opendata.ch/v1/connections',       // ÖV-Reisezeit (Schweiz)
    },
    // Kartenebenen (swisstopo WMTS, Web-Mercator)
    base: [
      { id: 'winter', name: 'Winterkarte', url: wmts('ch.swisstopo.pixelkarte-farbe-winter', 'jpeg') },
      { id: 'lk', name: 'Landeskarte', url: wmts('ch.swisstopo.pixelkarte-farbe', 'jpeg') },
      { id: 'foto', name: 'Luftbild', url: wmts('ch.swisstopo.swissimage', 'jpeg') },
    ],
    overlays: [
      // Kartenebenen sind bei jeder Zoomstufe sichtbar. maxN: feinste Kachelstufe, die der Dienst liefert (darüber vergrössert
      // Leaflet die letzten Kacheln); minN: gröbste Stufe (darunter verkleinert). Stand 12.2026 mit Probeabrufen bestätigt:
      // swisstopo Hangneigung, Skitouren, Schneeschuh 17 · Wildruhezonen, Wildschutzgebiete 18 · SLF ATH/CAT 7–16.
      { id: 'slope', name: 'Hangneigung über 30°', url: wmts('ch.swisstopo.hangneigung-ueber_30', 'png'), opacity: 0.55, on: true, maxN: 17 },
      { id: 'ski', name: 'Skirouten (SAC/swisstopo)', url: wmts('ch.swisstopo-karto.skitouren', 'png'), opacity: 1, on: true, maxN: 17 },
      { id: 'shoe', name: 'Schneeschuhrouten', url: wmts('ch.swisstopo-karto.schneeschuhrouten', 'png'), opacity: 1, maxN: 17 },
      { id: 'wrz', name: 'Wildruhezonen', url: wmts('ch.bafu.wrz-wildruhezonen_portal', 'png'), opacity: 0.7, on: true, maxN: 18 },
      { id: 'ath', name: 'Lawinengelände ATH (SLF)', url: slfTiles('ch.slf.terrainclassification-hom'), opacity: 0.7, minN: 7, maxN: 16 },
      { id: 'cat', name: 'Lawinengelände CAT (SLF)', url: slfTiles('ch.slf.terrainclassification-hybr'), opacity: 0.7, minN: 7, maxN: 16 },
      { id: 'jbg', name: 'Wildschutzgebiete', url: wmts('ch.bafu.wrz-jagdbanngebiete_select', 'png'), opacity: 0.6, maxN: 18 },
    ],
    attribution: 'Karten © swisstopo · Bulletin, Messwerte © SLF (CC BY 4.0) · Wetter Open-Meteo/MeteoSchweiz · Höhenmodell Mapzen Terrarium · Lawinen-Icons © EAWS',
    view: { lat: 46.75, lon: 9.0, zoom: 8 },

    // Gefahrenstufen (EAWS-Farben, wie im SLF-Bulletin)
    levels: {
      0: { key: 'no_rating', name: 'Keine Angabe', color: '#c8c8c8' },
      1: { key: 'low', name: 'gering', color: '#ccff66' },
      2: { key: 'moderate', name: 'mässig', color: '#ffff00' },
      3: { key: 'considerable', name: 'erheblich', color: '#ff9900' },
      4: { key: 'high', name: 'gross', color: '#ff0000' },
      5: { key: 'very_high', name: 'sehr gross', color: '#640000' },
    },
    subLabel: { minus: '−', neutral: '=', plus: '+' },
    problems: {
      new_snow: 'Neuschnee',
      wind_slab: 'Triebschnee',
      persistent_weak_layers: 'Altschnee',
      wet_snow: 'Nassschnee',
      gliding_snow: 'Gleitschnee',
      no_distinct_avalanche_problem: 'Kein ausgeprägtes Lawinenproblem',
      favourable_situation: 'Günstige Situation',
    },
    // Lawinenprobleme, die die GRM nicht steuert (Gleitschnee hängt nicht an der Steilheit nach GRM)
    grmIgnore: ['gliding_snow'],

    // Hangneigungskarte swisstopo: Farbe → Klasse (Mitte in Grad)
    slopeClasses: [
      { rgb: [242, 229, 10], cls: 1, mid: 32.5, name: '30–35°' },
      { rgb: [244, 111, 36], cls: 2, mid: 37.5, name: '35–40°' },
      { rgb: [222, 5, 91], cls: 3, mid: 42.5, name: '40–45°' },
      { rgb: [200, 137, 187], cls: 4, mid: 47.5, name: '45–50°' },
      { rgb: [75, 75, 75], cls: 5, mid: 52.5, name: 'über 50°' },
    ],
    slopeZoom: 15,   // Zoomstufe für Neigungsklassen (≈ 3 m/Pixel)
    demZoom: 13,     // Zoomstufe für Höhe/Exposition (Terrarium)
    treeline: 2000,  // «Waldgrenze» im Bulletin → Meter

    /* Grafische Reduktionsmethode (GRM) nach Merkblatt «Achtung Lawinen!» (SLF/KAT 2022, S. 1).
       Die Grafik hat diagonale Übergänge; Grenzen aus der Grafik abgelesen (±0.5°), linear in g:
         grün → orange ab  orange.a − orange.b · g   (gering 39°, mässig 34°, erheblich 29°)
         orange → rot  ab  red.a − red.b · g         (mässig 41°, erheblich 36°, gross 31.5°)
       g = Gefahrenstufe ± ⅓ (Unterstufe −/+). Ausserhalb der Kernzone: eine Stufe tiefer (Merkblatt).
       Massgebende Neigung: steilste Stelle (ca. 20 × 20 m) im Hangbereich – gering/mässig: Bereich der Spur,
       erheblich: ganzer Hang, gross: ganzer Hang inkl. Auslauf. Umkreise unten sind eine Näherung dafür. */
    grm: {
      orange: { a: 43.8, b: 4.9 },
      red: { a: 50.3, b: 4.7 },
      outsideCore: 1,
      radiusM: [
        { gMax: 2.5, m: 10 },   // Bereich der Spur (Fenster auf der Spur, ±10 m Linienungenauigkeit)
        { gMax: 3.5, m: 40 },   // ganzer Hang (Näherung)
        { gMax: 9, m: 80 },    // ganzer Hang inkl. Auslauf (Näherung)
      ],
      windowM: 20,       // steilste Stelle ca. 20 × 20 m: Mittelwert der Neigung im Fenster (nicht Einzelpixel)
      routeWindowM: 250, // Spitzenwert der Route = Mittel über die riskantesten 250 m (Schmudlach & Köhler, ISSW 2016)
      /* Routen-Risikoindex R (eine Zahl, Ampel wie Skitourenguru: grün < 1, orange 1–2, rot > 2; CFG.risk[].max):
           R = Spitze + redPerKm · (Länge im roten Gelände in km)
         Spitze = Mittel des ungeklemmten Risikowerts rx über die riskantesten routeWindowM m. rx = Wert der GRM-Skala ohne obere Grenze
         (r klemmt bei 3 und unterscheidet bei Stufe 4 nichts mehr), nach oben nur durch cap begrenzt (Ausreisser im Hangbereich 80 m).
         Die Spitze sagt, wie schlimm die schlimmste Stelle ist; der Zuschlag, wie lange die Route im roten Gelände bleibt (Dauer der Exposition).
         redPerKm 0.5: ein Kilometer rotes Gelände wiegt so viel wie eine halbe Zone. So bewertet eine Route mit kürzerem Rot-Anteil besser,
         auch wenn beide dieselbe steilste Stelle haben. Bewertung (Gefahrenstufe, Gelände) und Bedingungen (Schnee) werden nie verrechnet. */
      index: { cap: 6, redPerKm: 0.5 },
      detourM: 60,       // Alternative zur Schlüsselstelle: die andere Linie liegt mindestens so weit weg …
      detourGain: 0.3,   // … und ist um so viel geringer im Risiko
      /* Hinweis zur Schlüsselstelle (Risk.describe): Wörter der Begründung und Empfehlung nach Risikowert rx (grösster passender min zuerst).
         Inhalt sinngemäss nach Merkblatt «Achtung Lawinen!»: orange = detaillierte Beurteilung, defensives Verhalten; rot = Verzicht empfohlen. */
      text: { core: 'im Kernbereich', outside: 'ausserhalb des Kernbereichs', noProblem: 'ohne Lawinenproblem im Bulletin', coreShort: 'Kernbereich', outsideShort: 'ausserhalb Kern', noProblemShort: 'ohne Problem', level: 'Stufe', from: 'ab' },
      advice: [
        { min: 3, text: 'Meiden oder umgehen' },
        { min: 2, text: 'Verzicht empfohlen, sonst einzeln begehen' },
        { min: 1, text: 'Hang beurteilen, defensiv, mit Entlastungsabständen' },
      ],
      source: 'GRM nach SLF/KAT-Merkblatt «Achtung Lawinen!» 2022 (Grenzen aus der Grafik abgelesen)',
    },
    /* Tourenlinie, Profil und Fahrplan (Timeline, MapView.tour, Charts.profile): Abschnitte nach Zone kürzer als minSectionM werden
       mit dem Nachbarn vereint; Fahrplan lässt Abschnitte unter minLegM weg; Zonenpunkte und Richtungspfeile (alle arrowEveryM m) ab Zoomstufe arrowZoom. */
    timeline: { minSectionM: 60, minLegM: 80, mergeGapM: 150, mergeAspectDeg: 45, arrowEveryM: 450, arrowZoom: 13, turnZoom: 14, turnPx: 3.5, lineW: 5, casingExtra: 4, haloExtra: 10, dotPx: 4, cruxPx: 24, arrowPx: 14, laneH: 20, cruxLaneGapPx: 20 },
    risk: [
      { max: 1, name: 'geringes Risiko', color: '#3aa35b' },
      { max: 2, name: 'erhöhtes Risiko', color: '#f08c00' },
      { max: 3, name: 'hohes Risiko', color: '#d42020' },
    ],
    aspects8: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    /* Bezeichnungen (eine Quelle): Himmelsrichtung ausgeschrieben (Reihenfolge aspects8; «Nordhang» = dir + 'hang') und Risikozone als Farbwort (Reihenfolge risk) */
    labels: { dir: ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'], zone: ZONE_WORDS },
    aspectDe: { N: 'N', NE: 'NO', E: 'O', SE: 'SO', S: 'S', SW: 'SW', W: 'W', NW: 'NW' },

    /* Gehzeit (im Tool einstellbar). Aufstieg: Zeit für Höhe und Zeit für Strecke, der grössere Wert plus
       die Hälfte des kleineren (DAV, Tourenplanung Winter). Abfahrt: etwa ein Drittel der Aufstiegszeit (DAV). */
    /* Verhältnisse (Schneequalität) – eigene Planungshilfe, Schwellen als Faustregeln:
       Neuschnee zählt mit Gewicht decay^Tage (ältere Tage weniger); ab freshEff cm «frisch».
       Wind auf dem Neuschnee (cond.wind): jeder Schneetag mit dem stärksten Wind an diesem Tag und danach → teils verblasen bzw. windgepresst.
       Wärme: Tage mit Höchsttemperatur über warmT °C → feucht/verharscht (Sonnenhänge zuerst).
       Firn: in 2 von 3 Tagen Nacht unter refreezeT, Tag über firnT °C und mind. firnSunH h Sonne.
       Nass: Nächte über noRefreezeT °C (kein Wiedergefrieren). Oberfläche gemessen über wetTss °C → feucht.
       Sonnenharsch: ab sunCrustH Stunden Sonne seit dem Schneefall an Sonnenhängen.
       Temperaturen des Modells auf die Zielhöhe umgerechnet mit lapse °C je 100 m. */
    cond: {
      days: 14, decay: 0.85, snowDay: 5, freshEff: 8,
      /* Wind auf dem Neuschnee: Stärke 0 ab gustFrom / windFrom, 1 ab gustFull / windFull km/h (Böe bzw. Mittel, auf Zielhöhe:
         + elevPer1000 je 1000 m über dem Modellort, höchstens × elevMax). Abzug maxPenalty × Anteil verblasenen Neuschnees;
         ab typeAt gilt der Schnee als «Windgepresst». */
      wind: { gustFrom: 40, gustFull: 90, windFrom: 25, windFull: 55, elevPer1000: 0.3, elevMax: 1.4, maxPenalty: 45, typeAt: 0.5 },
      warmT: 1, hotT: 4, refreezeT: -1, firnT: 2, firnSunH: 4, noRefreezeT: 0,
      wetTss: -0.5, coldTss: -5, thinHs: 30, sunCrustH: 8, powderEff: 25,
      lapse: 0.65, stationKm: 20, stationDz: 600, wxMaxKm: 40, regionElev: 2300,
      sunnyFrom: 90, sunnyTo: 270,
      types: { pulver: 'Pulverschnee', firn: 'Firn', wind: 'Windgepresst', feucht: 'Feucht / verharscht', nass: 'Nassschnee', alt: 'Altschnee', wenig: 'Wenig Schnee' },
      short: { pulver: 'Pulver', firn: 'Firn', wind: 'Wind', feucht: 'Feucht', nass: 'Nass', alt: 'Altschnee', wenig: 'Wenig Schnee' },   // Kurzform für enge Zeilen (Startliste)
      /* Bewertung einer Tour = zwei getrennte Werte, nie verrechnet:
           Risiko = Routen-Risikoindex R mit Ampel (CFG.grm.index, CFG.risk), Bedingungen = Schneequalität × Filterfaktor (0–100).
         «Empfehlung» sortiert zuerst nach Ampel (grün vor orange vor rot), innerhalb nach Bedingungen (Finder.compare).
         Reihenfolge der Auswertung (Warteschlange): Eignung der Region (0–100) minus distPenalty × (Distanz / Umkreis),
         d. h. zuerst Routen aus den besten Regionen, bei gleicher Eignung die nächsten. */
      rank: { distPenalty: 40 },
    },
    /* Tourensuche (Finder, Search): Standardumkreis, Anzahl Routen, Parallelität */
    finder: {
      kmDefault: 30,          // Umkreis, wenn der gespeicherte Auftrag keinen hat
      maxRoutes: 150,         // so viele Routen werden zuerst ausgewertet (aussichtsreichste zuerst)
      moreRoutes: 100,        // so viele kommen mit «Weitere auswerten» dazu
      parallel: 3,            // gleichzeitige Auswertungen (Tour.analyze)
      riskKeys: ['level', 'risk'],   // Filter, die das Risiko betreffen: Abzüge (Vorliebe) zählen nicht in die Bedingungen, das Risiko sortiert über die Ampel
    },
    /* Winter-Ebenen der Karte: Neuschnee-Summen (Tage; die Stationsdaten reichen 8 Tage zurück) und Zoomstufen der Marker */
    winter: { newSnowDays: [1, 3, 7, 14], zoomValues: 9, zoomLabels: 11, collapseOn: ['detail', 'route', 'check'] },   // collapseOn: Seiten, auf denen die Messwerte-Karte zur Zeile einklappt (die Karte gehört dort der Route)
    time: { upHmH: 400, flatKmH: 4, downFactor: 1 / 3 },

    /* Anreise (Modul Travel). Auto: eine Tabellenabfrage OSRM für viele Ziele (höchstens carBatch je Abruf).
       ÖV: Verbindung je Ziel, Abfahrt am gewählten Tag ab ptDepart, nur für die besten ptTop Treffer, ptParallel gleichzeitig. */
    travel: { carBatch: 90, ptTop: 15, ptParallel: 2, ptDepart: '06:00', cacheH: 12 },

    /* Parameter der Tourensuche (Modul Filter). Jeder Parameter ist «Grenze» (hard: Tour fällt weg) oder «Vorliebe»
       (Abzug penalty × Erfüllungsgrad an der Gesamtpunktzahl). null = Parameter aus.
       slope: Klasse nach steilster Stelle der Route (Spurbereich, Risk-Schlüsselstellen): flach < 30°, moderat 30–35°, steil ≥ 35°.
       Lee: Expositionen gegenüber der Windrichtung seit dem Schneefall (± 67.5°), zählt ab leeWind km/h. */
    filter: {
      slopeClasses: [{ k: 'flach', max: 30 }, { k: 'moderat', max: 35 }, { k: 'steil', max: 90 }],
      leeWind: 20, leeSpread: 67.5,
      penalty: { asc: 0.25, upTime: 0.2, travel: 0.3, aspects: 0.3, slope: 0.2, newSnow: 0.3, tSnow: 0.2, tAfter: 0.25, wind: 0.25, lee: 0.25, level: 0.5, risk: 0.5 },
      defaults: {
        asc: { v: [0, 2000], hard: false }, upTime: { v: null, hard: false }, travel: { v: { mode: 'car', maxMin: 150 }, hard: true },
        aspects: { v: null, hard: false }, lee: { v: true, hard: false }, slope: { v: null, hard: false },
        newSnow: { v: { days: 3, min: 0 }, hard: false }, tSnow: { v: null, hard: false }, tAfter: { v: null, hard: false },
        wind: { v: null, hard: false }, level: { v: 3, hard: true }, risk: { v: 1, hard: true }, pref: 'egal',
      },
      presets: {
        pulver: { label: 'Pulver sicher', pref: 'pulver', aspects: { v: PULVER_ASPECTS, hard: false }, newSnow: { v: { days: 3, min: 15 }, hard: false },
          tSnow: { v: -2, hard: false }, tAfter: { v: 1, hard: false }, wind: { v: 40, hard: false }, lee: { v: true, hard: false },
          slope: { v: 'moderat', hard: false }, level: { v: 3, hard: true }, risk: { v: 1, hard: true } },
        firn: { label: 'Firn', pref: 'firn', aspects: { v: ['E', 'SE', 'S', 'SW', 'W'], hard: false }, newSnow: { v: { days: 3, min: 0 }, hard: false },
          lee: { v: false, hard: false }, level: { v: 3, hard: true }, risk: { v: 1, hard: true } },
        kurz: { label: 'Kurz & nah', asc: { v: [300, 900], hard: true }, upTime: { v: 150, hard: true }, travel: { v: { mode: 'car', maxMin: 75 }, hard: true },
          level: { v: 3, hard: true }, risk: { v: 1, hard: true } },
      },
    },

    /* Routenoptimierung (Modul Router): günstigste Aufstiegsspur über ein Geländeraster (A*).
       Kosten je Schritt in Minuten: Gehzeit (DAV wie CFG.time) × Steilheitsfaktor der Spur + Risiko (GRM-Wert r am Zielfeld).
       Raster cellM m, Rand marginM um Start/Ziel, höchstens maxCells Felder. Spursteigung (Höhe/Strecke) über trackMax
       kostet Spitzkehren (Faktor 1 + kink × Überschuss²); Gelände über blockDeg ist gesperrt.
       Spuranlage (Stufe 2): track = {maxDeg Ziel-Spurneigung °, corridorM Korridor, minLegM Mindestlänge nach Kehre, kehreM Kehrenstrafe, redRunM, minPieceM}.
       Risiko (gleiche Bewertung wie Linie und GRM-Ebene: Terrain.field + Risk.radiusFor): Zuschlag riskMin × (min(r, riskCap) − riskFree)² Minuten
       je 100 m; rot (r ≥ 2) zusätzlich redMin je 100 m. Rot meiden: liegt Rot ausserhalb protectM um die Punkte, sucht der Router nochmals mit
       redMin aus redAvoidMin und nimmt die Linie, wenn Mehrzeit ≤ detourMax × vermiedener Anteil Rot; sonst Ergebnis forced (unvermeidbar). */
    router: { cellM: 20, marginM: 1200, maxCells: 260000, trackMax: 0.42, kink: 30, blockDeg: 45, steepDeg: 40, steepMin: 6,
      riskFree: 0.6, riskMin: 25, redMin: 150, redAvoidMin: [600, 300], riskCap: 2, downMin: 0.03, yieldEvery: 15000, yieldMs: 40, simplifyM: 6,
      track: { maxDeg: 12, corridorM: 60, minLegM: 30, kehreM: 30, redRunM: 30, minPieceM: 80 },   // Spuranlage mit Spitzkehren (Stufe 2, Router); weitere Vorgaben stehen im Router, hier überschreibbar
      blockM: 200,          // Kantenlänge der Blöcke, für die die Bulletin-Region einmal bestimmt wird (m)
      maxSpanM: 15000,      // grösster Abstand zweier aufeinanderfolgender Punkte (m)
      maxUnder30: 29.9,     // DEM-Neigung ohne Klasse der Hangneigungskarte (wie Terrain)
      flatDeg: 0.5,         // darunter ist die Exposition unbestimmt (wie Terrain)
      footSamples: 6,       // höchstens so viele Neigungspixel je Richtung im Fussabdruck einer Zelle
      steepK: 10,           // Steilheitszuschlag: Kosten × (1 + K·max(0, Neigung − steepDeg)/10)²
      protectM: 20,         // Umkreis um Start/Ziel/Wegpunkte, in dem gesperrte Zellen (≥ blockDeg bzw. rot) offen bleiben – nur wenn der Punkt selbst so liegt
      riskPadM: 0,          // Zuschlag (m) auf den GRM-Umkreis für die Zellen der Suche (null = halbe Zellbreite); 0: Zelle = Wert an der Zellmitte wie die Linie
      detourMax: 0.5,       // Rot meiden: Mehrzeit für weniger Rot höchstens detourMax × vermiedener Anteil Rot (ganz ohne Rot: +50 % Gehzeit des Abschnitts); sonst «unvermeidbar»
      /* Geländeform (Krümmung c, Router: Mittel der Steigung zu 8 Punkten im Abstand curvRadiusM; c > 0 Mulde/Rinne, c < 0 Rücken):
         Gehzeit × (1 + curvK · min(1, c/curvRef) · w) in Mulden, × (1 + curvBonus · max(−1, c/curvRef)) auf Rücken; w = 0 bei Neigung (grösste im
         3×3) bis curvSlopeLo, 1 ab curvSlopeHi. Begründung: Rinnen und Mulden sammeln Triebschnee, sind Lawinenbahnen und Geländefallen; Spuren
         werden in der Praxis auf Rücken und Kanten oder im flachen Talboden angelegt (Übersicht, abgeblasen, kleinere Verschüttungstiefe).
         Im flachen Talboden (w = 0) kostet die Mulde nichts. Klein gewählt: Gehzeit und Risiko bleiben massgebend. */
      curvRadiusM: 40, curvRef: 0.08, curvK: 0.35, curvBonus: 0.1, curvSlopeLo: 20, curvSlopeHi: 32 },

    /* WMTS-Kachel-URL von swisstopo (gemeinsam für Karte und 3D): CFG.wmts('ch.swisstopo.swissimage', 'jpeg') */
    wmts,

    /* 3D-Ansicht (View3D): CesiumJS wird erst beim Öffnen nachgeladen; Gelände swisstopo Terrain Service, Bilder swisstopo WMTS */
    view3d: {
      cesium: { css: `${CES}Widgets/widgets.css`, js: `${CES}Cesium.js`, base: CES },
      terrain: 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/',
      layers: {
        karte: { layer: 'ch.swisstopo.pixelkarte-farbe-winter', ext: 'jpeg', max: 18 },
        foto: { layer: 'ch.swisstopo.swissimage', ext: 'jpeg', max: 18 },
        slope: { layer: 'ch.swisstopo-karto.hangneigung', ext: 'png', max: 17, alpha: 0.6 },
      },
      bounds: { w: 5.8, s: 45.7, e: 10.7, n: 47.9 },   // Kartenabdeckung swisstopo (Schweiz mit Rand)
      /* Leistungsprofile: «mobil» bei grobem Zeiger (Finger) und kleinem Bildschirm oder wenig Gerätespeicher, sonst «desktop».
         dpr = höchstes wirksames Pixelverhältnis der Zeichenfläche (Cesium: Pixel = devicePixelRatio × resolutionScale, daher auf diesen Wert begrenzt),
         sse = maximumScreenSpaceError (CSS-Pixel, höher = weniger Kacheln), cache = tileCacheSize, msaa = Kantenglättung (1 = aus),
         flyFps = höchste Bildrate beim Abfliegen (0 = jedes Bild), normals = Normalen des Geländes laden (nur nötig mit Beleuchtung) */
      profile: {
        mobile: { dpr: 2, sse: 3, cache: 60, msaa: 1, flyFps: 30, normals: false },
        desktop: { dpr: 2, sse: 3, cache: 120, msaa: 2, flyFps: 0, normals: false },
        mobileMaxPx: 1024,   // kürzere Bildschirmseite (CSS-Pixel), bis zu der ein Gerät mit Fingerbedienung als «mobil» gilt
        lowMemGb: 4,         // navigator.deviceMemory bis zu diesem Wert gilt immer als «mobil»
      },
      simplifyM: 1.5,      // Linie im 3D vereinfachen: höchste seitliche Abweichung (m); weniger Stützpunkte der an das Gelände geklemmten Linie
      stepM: 25,           // Abstand der Profilpunkte, falls die Linie erst abgetastet werden muss
      liftM: 3,            // Erhöhung der Linie über dem Gelände (nur ohne Bodenklemmung)
      clamp: true,         // Linie an das Gelände klemmen (sonst Höhen aus den Profilpunkten + liftM)
      widthOut: 10, widthLine: 6,
      zoom: { min: 40, max: 60000 },
      overview: { pitch: -38, headingOff: -30, fill: 1.25 },
      fly: { speedMps: 90, speeds: [1, 2, 4], pitch: -26, range: 650, lookM: 140, smoothS: 0.7, liftM: 20, maxDt: 0.1 },
      tapMs: 320, tapPx: 24, moveSlop: 6,
      dblFactor: 0.45, camMs: 0.7,
      pin: { r: 11, border: 2.5, font: '700 13px', label: '600 13px', dot: 9 },
    },

    gpx: { creator: 'Skitourenplaner', minSpacingM: 10 },   // GPX-Export/-Import (U.gpx): Programmname, Punkte dichter als so viele m werden beim Lesen ausgelassen

    /* Ortsbezeichnungen der Ortssuche (Places.parseLabel): Kantonskürzel und Objektart am Anfang («Hauptgipfel Schwarzhorn (GR) - Davos»: wird entfernt) */
    places: {
      cantons: { AG: 'Aargau', AI: 'Appenzell I. Rh.', AR: 'Appenzell A. Rh.', BE: 'Bern', BL: 'Basel-Landschaft', BS: 'Basel-Stadt', FR: 'Freiburg', GE: 'Genf', GL: 'Glarus', GR: 'Graubünden',
        JU: 'Jura', LU: 'Luzern', NE: 'Neuenburg', NW: 'Nidwalden', OW: 'Obwalden', SG: 'St. Gallen', SH: 'Schaffhausen', SO: 'Solothurn', SZ: 'Schwyz', TG: 'Thurgau', TI: 'Tessin',
        UR: 'Uri', VD: 'Waadt', VS: 'Wallis', ZG: 'Zug', ZH: 'Zürich' },
      typeWords: ['Hauptgipfel', 'Alpiner Gipfel', 'Gipfel', 'Strassenpass', 'Pass', 'Ort', 'Gebiet', 'Berg'],
    },

    /* Ansicht «Route planen» (ViewRoute): Takte, Masse (px), Linienstärken, Schwellen der Erklärung */
    route: {
      solveDelayMs: 350,                 // Änderungen (Wegpunkt setzen/ziehen/entfernen) zusammenfassen, dann rechnen
      pressMs: 600, pressSlopPx: 8,      // langes Drücken auf einen Wegpunkt: Dauer, erlaubte Bewegung
      zTop: 1500,                        // Start/Ziel/Wegpunkte über den Schlüsselstellen
      undoMax: 30, hitPx: 44,                         // Berührfläche der Karten-Marker
      fitMaxZoom: 15, flyZoom: 15,
      lineW: { opt: 4.5, sac: 3.5, prov: 2.5 }, casingExtra: 4,   // Linienstärken (px), Farben in CSS
      maxFind: 5, findDelayMs: 250, findMin: 2,                    // Ortssuche: Treffer, Verzögerung, Mindestlänge
      eq: { distM: 50, upM: 10, min: 3, deg: 1, share: 0.01, r: 0.05 },   // Unterschiede darunter gelten als «gleich»
      warnLevel: 4,                      // ab dieser Gefahrenstufe Hinweis bei Rot-Anteil
      shareGain: 0.03,                   // so viel weniger Rot/Orange (Anteil) ist eine Erwähnung wert
      trackStore: 'route.track',          // «Spur mit Spitzkehren» (U.store), Standard an
      views: [{ v: 'opt', label: 'Optimiert' }, { v: 'sac', label: 'SAC' }, { v: 'both', label: 'Beide' }],
    },

    /* Suche (Modul Search): Ziel-Umkreis (nur Gipfel/Orte; Regionen suchen über ihre Fläche), Ausgangsort der Anreise, Takte, Speicherschlüssel */
    search: {
      goalM: 500,
      homeDefault: { lat: 47.5596, lon: 7.5886, label: 'Basel' },
      emitMs: 150,          // 'search:update' höchstens so oft
      reevalMs: 40,         // Filteränderungen zusammenfassen
      store: { req: 'search', home: 'search.home', recent: 'search.recent' },
    },

    /* Sheet (Modul Sheet): Masse und Verhalten des Bottom-Sheets; Seitenpanel ab wideMin */
    sheet: {
      peekH: 188, peekBody: 134, halfRatio: 0.5, halfMinExtra: 72, topGap: 12, wideMin: 900, wideW: 400, wideGap: 12,
      dur: 320, ease: 'cubic-bezier(.2,.8,.2,1)',
      dragStart: 6,         // px, ab denen eine Bewegung als Ziehen gilt
      flick: 0.5,           // px/ms: ab dieser Geschwindigkeit rastet das Sheet in Wischrichtung ein
      flickWindowMs: 100,   // Zeitfenster der Geschwindigkeitsmessung
      project: 180,         // ms: so weit wird die Bewegung beim Loslassen vorausgerechnet
      rubber: 0.25,         // Widerstand jenseits der Endpunkte
      rubberMax: 60,        // px, höchstens so weit jenseits des unteren Endpunkts
      suppressMs: 60,       // nach dem Ziehen kein Klick
      wheelGap: 450,        // ms zwischen zwei Mausrad-Schritten
      wheelMin: 4,          // Mausrad: kleinere Bewegungen zählen nicht
      kbMin: 80,            // px: erst ab dieser Differenz gilt der sichtbare Ausschnitt als von der Tastatur verkleinert (iOS meldet sonst die Statusleiste mit)
      kbSyncMs: 150,        // eingebettet: so lange nach dem Resize der App deren --kbd abwarten
      detents: ['peek', 'half', 'full'],
      titles: { peek: 'Ansicht vergrössern', half: 'Ansicht vergrössern', full: 'Ansicht verkleinern' },
    },

    /* Ansichten des Sheets */
    views: {
      start: {
        show: 3,                                                    // Touren in der Kurzliste
        days: [{ k: 0, chip: 'Heute', head: 'Für heute' }, { k: 1, chip: 'Morgen', head: 'Für morgen' }, { k: 2, chip: 'Übermorgen', head: 'Für übermorgen' }],
        defaultDay: 1,
        prefs: ['egal', 'pulver', 'firn'],
        prefChip: { egal: 'Schnee egal', pulver: 'Pulver', firn: 'Firn' },
        source: { draw: 'Gezeichnet', gpx: 'GPX-Import', sac: 'SAC-Route' },
        modeLabel: { car: 'Auto', pt: 'ÖV' },
      },
      opts: {                                                       // Suchoptionen (64): Umkreis-Stufen, Orte mit «Nur dieses Ziel», Kurzwort der Schneewahl
        km: [10, 20, 30, 50, 80, 120], goalKinds: ['gipfel', 'pass'], pref: { egal: 'Schnee', pulver: 'Pulver', firn: 'Firn' },
      },
      wohin: {
        debounceMs: 250, recentMax: 6, minQ: 2, maxPlaces: 4, maxRegions: 2,
        kind: { gipfel: ['Gipfel', 'peak'], ort: ['Ort', 'pin'], pass: ['Pass', 'peak'], sonst: ['Ziel', 'pin'], region: ['Region', null], standort: ['Standort', 'navigate'] },
      },
      filter: {
        range: { asc: [0, 2500, 50], upTime: [60, 480, 15], travel: [15, 300, 15], newSnow: [0, 60, 5], tSnow: [-20, 0, 1], tAfter: [-10, 10, 1], wind: [10, 100, 5] },   // [min, max, Schritt]
        // Wert, wenn eine Zeile eingeschaltet wird und CFG.filter.defaults keinen hat
        onDefault: { asc: [0, 2000], upTime: 240, travel: { mode: 'car', maxMin: 120 }, aspects: PULVER_ASPECTS, slope: 'moderat', newSnow: { days: 3, min: 20 }, tSnow: -3, tAfter: 2, wind: 40, level: 3, risk: 1 },
        groups: [
          { title: 'Tour und Anreise', keys: ['asc', 'upTime', 'travel'] },
          { title: 'Gelände', keys: ['aspects', 'slope'] },
          { title: 'Schnee und Wetter', keys: ['newSnow', 'tSnow', 'tAfter', 'wind'] },
          { title: 'Lawinen', keys: ['level', 'risk'] },
        ],
        levels: [1, 2, 3, 4],
        snowDays: [1, 3, 7],
        risks: [{ v: 0, label: ZONE_WORDS[0] }, { v: 1, label: ZONE_WORDS[1] }],
      },
      treffer: {
        sorts: [{ k: 'rec', label: 'Empfehlung' }, { k: 'travel', label: 'Anreise' }, { k: 'asc', label: 'Aufstieg' }, { k: 'snow', label: 'Neuschnee' }],
        store: 'treffer.sort',       // gewählte Sortierung (U.store)
        skeleton: 3,                 // Platzhalter-Karten, solange noch keine Tour bewertet ist
        snowDays: 3,                 // Zeitraum der Neuschnee-Marke auf der Karte (Tage, Schlüssel hn<N> der Metriken)
        fitMax: 13,                  // höchste Zoomstufe beim Anpassen des Kartenausschnitts
      },
      detail: {
        nearKm: 15,                  // Umkreis um den Gipfel für Webcams, Unfälle, Messstationen
        stations: 4, webcams: 4, accidents: 5,
        startDefault: '07:00',
        startTimes: { from: '04:00', to: '12:00', stepMin: 15 },   // Auswahl der Startzeit (24 Stunden, unabhängig von der Spracheinstellung des Geräts)
        dayLabels: ['Heute', 'Morgen', 'Übermorgen'],
        maxSaved: 50,
        sunsetWarnMin: 60,           // Reserve zwischen Rückkehr und Sonnenuntergang, darunter Warnung
        cruxZoom: 16,
        cruxList: 6,                // Schlüsselstellen in der Liste, bevor «Alle anzeigen» nötig ist
        cruxPins: 6,                // gewichtigste Schlüsselstellen als Marker auf der Karte
        fitMax: 15,
        shareFallback: 'In die Zwischenablage kopiert',
      },
    },

    /* Farbskalen der Messwerte (wie White Risk). Zuordnung: Anzahl Grenzen ≤ Wert = Farbindex;
       gibt es gleich viele Farben wie Grenzen, gilt «ab Grenze» (Index − 1, mindestens 0). */
    scales: {
      /* Eignung (Tourenfinder, 0–100): ruhige Blauabstufung aus den Tokens, bewusst nicht die Gefahrenstufen-/Risikofarben */
      fit: { unit: 'Punkte', stops: [0, 20, 40, 60, 80], colors: ['#e5e5e5', '#c4e1f3', '#91c9e8', '#4a93bd', '#1b5c85'] },
      snow: { unit: 'cm', stops: [0, 20, 50, 80, 120, 200, 300, 400], colors: ['#cdffcd', '#99f0b2', '#53bd9f', '#3296b4', '#0670b0', '#054f8c', '#610431', '#4d020f'] },
      newSnow: { unit: 'cm', stops: [1, 10, 20, 30, 40, 60, 80, 100], colors: ['#cdffcd', '#99f0b2', '#53bd9f', '#3296b4', '#0670b0', '#054f8c', '#610431', '#4d020f'] },
      wind: { unit: 'km/h', stops: [0, 20, 40, 60, 100], colors: ['#33cb33', '#fd8905', '#fb0003', '#8b008b', '#000000'] },
      temp: { unit: '°C', stops: [-20, -10, -5, -1, 1, 5, 10], colors: ['#222dd6', '#4967e0', '#70a1ea', '#b7d0ed', '#fffff0', '#ffccc4', '#ff9999', '#ea5d64'] },
      get tss() { return this.temp; }, // Oberflächentemperatur der Schneedecke: dieselbe Skala wie die Lufttemperatur
      none: '#777777',
    },
    /* Einzelhang-Check (Check 48, CheckUI 57, ViewCheck 73): Beurteilung der Schlüsselstellen nach Merkblatt «Achtung Lawinen!» (Einzelhang, RiskCheck).
       Der Vorschlag ist eine Planungshilfe und ersetzt die Beurteilung vor Ort nicht. RiskCheck wie im Merkblatt: zwei Achsen statt einer Summe.
       Gefahr (Wahrscheinlichkeit einer Auslösung, rc.g): Ausgangslage = Ampel der Stelle (GRM 0 tief, 1 mittel, 2 hoch; ohne Daten 1), verschoben durch
       Alarmzeichen, frischen Triebschnee, Spuren, Sicht und den Analyser der Lawinenprobleme (g, gUp, gDown, analyser).
       Konsequenzen (rc.k): das ungünstigste Kriterium entscheidet (kc: Hanggrösse, Geländefalle, Hangform, Gruppe).
       Ergebnis = Feld der Matrix rc.m[k][g]. Die Gründe (why) geben das Merkblatt sinngemäss wieder; die Massnahmen verweisen auf Merkblatt.measures. */
    check: {
      store: 'check', maxTours: 80,                    // U.store: {tours: {tourKey: {name, at, items: {«d0-d1»: Eintrag}}}}
      nearM: 150,                                      // Unterwegs: Hinweis, wenn die Schlüsselstelle näher liegt
      matchM: 80,                                      // eine gespeicherte Beurteilung gehört zur Stelle, wenn deren Mitte so nah liegt (Linie neu ausgerichtet/gerundet)
      gps: { maxAgeMs: 5000, timeoutMs: 20000 },       // Unterwegs: watchPosition
      profilePadM: 100,                                // Hangprofil der Stelle: so viel Strecke davor und danach
      // RiskCheck: Achsen und Matrix [Konsequenzen][Gefahr] (Merkblatt «RiskCheck Schlüsselstelle mit Daumen»)
      rc: {
        g: ['tief', 'mittel', 'hoch'], k: ['klein', 'mittel', 'gross'],
        m: [['go', 'go', 'measures'], ['go', 'measures', 'no'], ['measures', 'no', 'no']],
        kOpen: 1,                                      // Hanggrösse noch offen: als mittel angenommen
      },
      base: { unknown: 1, veryHigh: 2 },               // Gefahr ohne Zone (kein Bulletin) bzw. bei Gefahrenstufe 5
      // Hinweise aus den Daten (verschieben nichts, sie stecken schon in Bulletin und GRM; der Analyser fragt sie gezielt ab)
      facts: {
        weak: { type: 'persistent_weak_layers', why: 'Altschnee im Kernbereich: von aussen schwer erkennbar, Lawinen können gefährlich gross werden (Merkblatt Lawinenprobleme)' },
        newSnow: { cm: 20, why: 'Neuschnee 3 Tage ab 20 cm: kritische Neuschneemenge je nach Bedingungen (Merkblatt Lawinenprobleme)' },
      },
      /* Analyser für Lawinenprobleme (Merkblatt): je Problem drei Fragen, Antwort 0 nein … 3 ja (ungünstig). Ein Problem ist nur kritisch, wenn alle
         drei Bedingungen zutreffen: Wert je Problem = kleinste Antwort; massgebend ist das ungünstigste Problem. 0 → Gefahr −1, 3 → Gefahr +1. */
      analyser: {
        scale: ['nein', 'eher nein', 'eher ja', 'ja'],
        new_snow: [
          { q: 'Schwachschicht: Lässt sich ein Bruch initiieren?', h: 'Altschneeoberfläche hart und unregelmässig (nein) bis locker und regelmässig (ja); Brüche im unteren Teil des Neuschnees wahrscheinlich?' },
          { q: 'Schneebrett: Unterstützt es die Bruchausbreitung?', h: 'Neuschnee unter 10 cm (nein) bis über 40 cm (ja); unten dichter als oben (nein) bis oben dichter (ja); Wind, Temperatur' },
          { q: 'Ist die Schneedecke im Hang überall ähnlich?', h: 'Alte Spuren, Windeinfluss: unregelmässig (nein) bis regelmässig (ja)' },
        ],
        wind_slab: [
          { q: 'Schwachschicht: Lässt sich ein Bruch initiieren?', h: 'Schnee unter dem Triebschnee hart (nein) bis weich (ja); Triebschnee über 2 Tage alt und warm (nein) bis unter 24 h und kalt (ja); zäh (nein) bis sehr auslösefreudig (ja)' },
          { q: 'Schneebrett: Unterstützt es die Bruchausbreitung?', h: 'Triebschnee 5–10 cm (nein) bis über 40 cm (ja)' },
          { q: 'Ist die Schneedecke im Hang überall ähnlich?', h: 'Triebschnee nur fleckig (nein) bis flächig verbreitet (ja)' },
        ],
        persistent_weak_layers: [
          { q: 'Schwachschicht: Lässt sich ein Bruch initiieren?', h: 'Relativ fest, warm, über 2 Monate alt (nein) bis locker, kalt, unter 2 Wochen (ja); tiefer als 1 m (nein) bis höchstens 0,5 m (ja); Schnee darüber hart (nein) bis weich (ja)' },
          { q: 'Schneebrett: Unterstützt es die Bruchausbreitung?', h: 'Locker (nein) bis gebunden und verformbar (ja); unter 10 cm (nein) bis über 50 cm (ja); unten dichter (nein) bis oben dichter (ja)' },
          { q: 'Ist die Schneedecke im Hang überall ähnlich?', h: 'Schneedeckenaufbau stellenweise (nein) bis flächig verbreitet (ja)' },
        ],
        wet_snow: [
          { q: 'Dringt Wasser das erste Mal markant in die Schneedecke ein?', h: 'Nein bis ja' },
          { q: 'Wie tief dringt das Wasser ein?', h: 'Oberflächlich (nein) bis zu Schichtgrenzen (ja)' },
          { q: 'Deutliche Schichtübergänge oder alte Schwachschichten?', h: 'Nein bis ja; bei Lockerschnee: Einsinktiefe ohne Ski gering (nein) bis gross (ja)' },
        ],
      },
      modes: [{ v: 'plan', label: 'Planung' }, { v: 'site', label: 'Vor Ort' }],
      results: [
        { v: 'go', label: 'Begehbar', short: 'Begehbar', ico: 'check', hint: 'Hang kann begangen werden' },
        { v: 'measures', label: 'Mit Massnahmen', short: 'Massnahmen', ico: 'alert', hint: 'nur mit wirksamen Massnahmen' },
        { v: 'no', label: 'Verzichten', short: 'Verzicht', ico: 'close', hint: 'verzichten oder umgehen' },
      ],
      // Fragen in Gruppen (einklappbar). type: seg (Segment), yn (Nein/Ja), multi (mehrere Chips), alarm (Schalter je Alarmzeichen aus Merkblatt.alarm). Antworten: pts (Punkte), why (Grund im Vorschlag),
      // sum: [Kurztext bei Nein, bei Ja] für die Zusammenfassung der eingeklappten Gruppe, site: nur vor Ort beobachtbar (in der Planung nicht als «offen» gezählt), when: nur wenn die genannte Frage mit «ja» beantwortet ist, inverse: Punkte bei «nein»
      groups: [
        { id: 'alarm', title: 'Alarmzeichen', lead: 'Merkblatt: Wichtige Beobachtungen', items: [
          { k: 'alarm', type: 'alarm', label: 'Beobachtet', g: { slab: 'max', whumpf: 1, cracks: 1 }, why: 'Alarmzeichen: Die GRM reicht nicht mehr aus, defensiv entscheiden; bei Unsicherheit Verzicht (Merkblatt Beobachtungen)' },
        ] },
        { id: 'hang', title: 'Hang', lead: 'Form, Grösse, Triebschnee', items: [
          { k: 'form', type: 'seg', label: 'Hangform', cols: 2, why: 'Rücken sind meist günstiger als Mulden; in Rinnen und Gräben droht tiefe Verschüttung (Merkblatt Gelände)',
            opts: [{ v: 'konvex', label: 'Konvex', sub: 'Rücken' }, { v: 'eben', label: 'Eben', sub: 'gleichförmig' }, { v: 'konkav', label: 'Konkav', sub: 'Mulde', kc: 1 }, { v: 'rinne', label: 'Rinne', sub: 'Graben', kc: 2 }] },
          { k: 'size', type: 'seg', label: 'Hanggrösse über mir', why: 'Wie gross ist der Hang über mir? (unter 20 m oder über 100 m, Merkblatt RiskCheck)',
            opts: [{ v: 'klein', label: '< 20 m', kc: 0 }, { v: 'mittel', label: '20–100 m', kc: 1 }, { v: 'gross', label: '> 100 m', kc: 2 }] },
          { k: 'drift', type: 'yn', sum: ['Kein Triebschnee', 'Triebschnee'], label: 'Frischer Triebschnee', why: 'Frischer Triebschnee ist typisch für eine hohe Auslösewahrscheinlichkeit; oft ab 30° kritisch (Merkblatt Lawinenprobleme)', gUp: 1 },
        ] },
        { id: 'trap', title: 'Geländefallen', lead: 'Absturz, Verschüttungstiefe', items: [
          { k: 'trap', type: 'yn', sum: ['Keine Falle', 'Geländefalle'], label: 'Geländefalle oder Absturzgefahr', why: 'Absturzgefahr, Bäume, Felsen, Gräben vergrössern die Folgen (Merkblatt RiskCheck: Was ist unter mir?)', kc: 2 },
          { k: 'trapKind', type: 'multi', label: 'Art', when: 'trap', opts: [{ v: 'absturz', label: 'Absturz' }, { v: 'baeume', label: 'Bäume, Felsblöcke' }, { v: 'graben', label: 'Loch, Bachgraben' }, { v: 'eis', label: 'Gletscher, Wechte' }] },
        ] },
        { id: 'cond', title: 'Verhältnisse vor Ort', lead: 'Spuren, Sicht', items: [
          { k: 'tracks', type: 'seg', site: true, label: 'Spuren im Hang', note: 'Vorhandene Spuren lassen einen Hang stabil erscheinen (Wahrnehmungsfalle): kein Beweis.', why: 'Viele Spuren oder häufig befahren: Auslösewahrscheinlichkeit tiefer, ausser bei Alarmzeichen oder frischem Triebschnee (Merkblatt RiskCheck)', opts: [{ v: 'keine', label: 'Keine' }, { v: 'einzelne', label: 'Einzelne' }, { v: 'viele', label: 'Viele', gDown: 1 }] },
          { k: 'vis', type: 'seg', site: true, label: 'Sicht', why: 'Schlechte Sicht (Nebel) erschwert die Beurteilung stark (Merkblatt Beobachtungen)', opts: [{ v: 'gut', label: 'Gut' }, { v: 'mittel', label: 'Eingeschränkt' }, { v: 'schlecht', label: 'Schlecht', gUp: 1 }] },
        ] },
        { id: 'party', title: 'Gruppe und Verhalten', lead: 'Grösse, Ausrüstung', items: [
          { k: 'party', type: 'seg', label: 'Gruppengrösse', why: 'Grosse Gruppe ist eine Wahrnehmungsfalle; möglichst nur eine Person im gefährdeten Bereich (Merkblatt Faktor Mensch)', opts: [{ v: 's', label: '1–3' }, { v: 'm', label: '4–6' }, { v: 'l', label: '7 und mehr', kc: 1 }] },
          { k: 'gear', type: 'yn', sum: ['Ausrüstung unvollständig', 'Ausrüstung kontrolliert'], label: 'LVS, Sonde, Schaufel kontrolliert', ok: 'ja', why: 'LVS (auf Senden, kontrolliert), Sonde und Schaufel gehören zu jeder Tour (Merkblatt Verhalten)', hard: 'no', labels: ['Nein', 'Ja'], inverse: true },
        ] },
      ],
      // Massnahmen aus Merkblatt.measures: src = Liste, i = Index (Text wörtlich aus dem Merkblatt); text ohne src: Anweisung des Tools
      measures: [
        { id: 'einzeln', src: 'effective', i: 7, base: true },
        { id: 'inseln', src: 'effective', i: 6, base: true },
        { id: 'flach', src: 'effective', i: 0, base: true },
        { id: 'belastung', src: 'effective', i: 3, base: true },
        { id: 'lvs', src: 'general', i: 2, base: true },
        { id: 'ruecken', src: 'effective', i: 1, when: (a) => a.form === 'konkav' || a.form === 'rinne' },
        { id: 'spur', src: 'effective', i: 2, when: (a) => a.tracks === 'einzelne' || a.tracks === 'viele' },
        { id: 'trieb', src: 'effective', i: 4, when: (a) => a.drift === 'ja' },
        { id: 'falle', src: 'effective', i: 5, when: (a) => a.trap === 'ja' },
      ],
      detour: 'Umgehen: andere Route oder Variante wählen (Fahrplan zeigt «Alternative», Route optimieren)',
      disclaimer: 'Planungshilfe nach Merkblatt «Achtung Lawinen!». Der Vorschlag ersetzt die Beurteilung vor Ort nicht; bei Unsicherheit gilt: Verzicht.',
    },
    msToKmh: 3.6,    // SLF-Stationen liefern Wind in m/s (IMIS), die Oberfläche zeigt km/h
    bulletinFill: { over: 0.3, under: 0.12, region: 0.28 },   // Deckkraft: Bulletin-Flächen in der Übersicht bzw. nah herangezoomt (ab grmLayerMinZoom, auch unter Eignungsflächen); Eignungsflächen (Treffer) in der Übersicht
    grmLayerMinZoom: 12, // Kartenebene «Risiko nach GRM» erst ab dieser Zoomstufe
    grmCellM: [{ z: 16, m: 4 }, { z: 15, m: 7 }, { z: 14, m: 14 }, { z: 0, m: 60 }],   // Kartenebene GRM: Zellgrösse (m, höchstens) ab Zoomstufe z (Zellen in ganzen Bildpunkten)
    grmFineZoom: 14,     // ab dieser Zoomstufe rechnet die Ebene mit der Hangneigungskarte in slopeZoom (wie Linie und Router), darunter genähert mit …
    grmCoarseSlopeZoom: 13, // … der Hangneigungskarte in dieser Zoomstufe (Übersicht)
  });
})();
