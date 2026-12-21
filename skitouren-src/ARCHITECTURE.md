# Skitourenplaner – Architektur und Schnittstellen (verbindlich)

Auslieferung: **eine** Datei `skitouren.html`, eingebettet als iframe in der App Obudir (`index.html`, Reiter «Schnee & Lawinen» → «Tourenplaner»).
Entwicklung: Teildateien in diesem Ordner, `node build.mjs [ziel]` setzt sie zusammen (Standard `/home/user/Wind/skitouren.html`).

```
shell.html          Gerüst: <head>, Karte (#map), schwebende Knöpfe, Ebenen-Card, Sheet (#sheet), Platzhalter /*@@CSS@@*/ und /*@@JS@@*/
styles.css          Design-Tokens (:root hell, :root[data-theme=dark]) + Komponenten + Karte; styles-*.css danach, alphabetisch:
                    styles-detail.css (Treffer, Detail), styles-route.css (Routenplaner), styles-sheet.css (Sheet, Zeilen, Bedienelemente, Ebenen-Card),
                    styles-check.css (Einzelhang-Check: Abzeichen, Ring, Hinweisleiste, Seite), styles-timeline.css (Bewertung: Risiko-/Bedingungen-Kacheln, Tourenlinie, Profilmarken, Fahrplan), styles-3d.css (3D-Ansicht),
                    styles-vorort.css (Vor Ort, Wissen), styles-winter.css (Winter-Ebenen der Karte)
js/00-config.js     CFG: alle URLs, Konstanten, Wortlisten, Farben der Gefahrenstufen/Risiken – sonst nirgends Literale
js/10-util.js       U: DOM, Formatierung, fetchJSON, Speicher, Geometrie, GPX, Event-Bus
js/20–28-data-*.js  Datenquellen (je Quelle ein Modul): Bulletin (20), Stations (21), Routes (22), Weather (23), Webcams/Accidents/Places (24),
                    Merkblatt (25, reine Texte), Wx14 (26), Powder (27), Travel (28)
js/30-terrain.js    Terrain: Höhe, Neigung, Exposition, Hangneigungsklasse aus Kacheln; Linien abtasten
js/40-risk.js       Risk: Gefahrenstufe am Ort, GRM-Zone, Risikoindex R der Route (Ampel), Schlüsselstellen, Abschnitte nach Zone, Gehzeit
js/41-tour.js       Tour: Auswertung einer Linie (einzige Stelle)
js/42-conditions.js Conditions: Schneequalität (einzige Bewertung)
js/43-finder.js     Finder: Logik der Tourensuche (Regionen, Routen im Umkreis, Warteschlange, Bewertung, Anreise)
js/44-filter.js     Filter: Parameter der Tourensuche (Grenzen/Vorlieben), Prüfung einer Tour
js/45-grmlayer.js   GrmLayer: Leaflet-Kartenebene «Risiko nach GRM» (pro Pixel)
js/46-router.js     Router: günstigste Aufstiegsspur, zweistufig (Stufe 1 Routenwahl A*, Stufe 2 Spuranlage mit Spitzkehren)
js/48-check.js      Check: Einzelhang-Check (Speicher, Datenpunkte der Stelle, regelbasierter Vorschlag), ohne DOM
js/47-search.js     Search: Ablaufsteuerung der Suche (Auftrag → Routen → Auswertung → Zustand), ohne Oberfläche
js/49-eaws-icons.js EAWS: Icons der Lawinenprobleme (Bilddaten)
js/50-ui-icons.js   Icons; js/51-ui-charts.js Charts; js/51-ui-winter-layers.js WinterLayers; js/56-ui-timeline.js Timeline (Fahrplan der Tour)
js/52-ui-map.js     MapView: Karte, Ebenen, Marker, Linien, Suchgebiet
js/57-ui-check.js   CheckUI: Abzeichen, Abschnitt «Einzelhang-Check» (Detail/Route), Karten-Fenster, GPX, Unterwegs-Hinweis
js/53-ui-sheet.js   Sheet: Bottom-Sheet (Detents peek/half/full), Seitenstapel, Router der Seiten
js/54-ui-blocks.js  Blocks: gemeinsame HTML-Bausteine; js/55-ui-controls.js Controls: Segment, Regler, Schalter
js/60,63,64-panel-*.js  Lage, Vor Ort, Wissen (ältere Panels, als Sheet-Seiten «lage», «vorort», «info» eingehängt)
js/64-ui-searchopts.js SearchOpts: Pull-down-Knöpfe Umkreis · Tag · Schnee (Start, Treffer), `SearchOpts.search(ort, {mode, km, day})` startet die Suche
js/65–70-view-*.js  Seiten des Sheets: Start (65), Wohin (66), Parameter (67), Treffer (68), Detail (69), Route planen (70)
js/73-view-check.js ViewCheck: Seite «check» (Einzelhang-Check einer Schlüsselstelle)
js/72-view-3d.js    View3D: 3D-Ansicht einer Tour (Vollbild-Overlay, CesiumJS wird beim ersten Öffnen nachgeladen)
js/90-main.js       Start: Thema, Einbettung, Seiten registrieren, erste Seite, Suche starten
```

## Regeln

- Ein `<script type="module">`; jedes Modul ist **ein** `const Name = (() => { … return { … }; })();`
  Nur das zurückgegebene Objekt ist öffentlich; was kein Aufrufer hat, steht nicht darin. Keine weiteren globalen Namen.
- Abhängigkeiten nur «nach unten»: UI → Search/Finder/Filter/Router → Risk/Terrain/Data → U → CFG. Daten-Module kennen kein DOM.
- Keine Redundanz: Formatierung nur über `U.fmt`, GPX nur über `U.gpx`, Ortsbezeichnungen nur über `Places.parseLabel`, Icons nur über `Icons.ui`/`Icons.icon`
  (keine lokalen SVG-Listen in den Seiten), Farben nur über `CFG`/CSS-Variablen, Wortlisten (Himmelsrichtung, Risikozone) nur aus `CFG.labels`,
  Fetch nur über `U.fetchJSON`, gemeinsame HTML-Bausteine nur über `Blocks`.
- Konstanten (Zeiten, Masse, Schwellen, Grenzen) stehen in `CFG` (Ansichten: `CFG.views.*`, Routenplaner: `CFG.route`), nicht oben in den Modulen.
- CSS: `styles.css` steht zuerst, die weiteren Dateien danach. Überschreibungen brauchen deshalb nur gleiche Spezifität (Klasse genügt).
  Farben nur als Token (`--…`), jedes Token in beiden Themen; Dunkel über `:root[data-theme="dark"]`. Sicherheitsränder nur über `--sat`/`--sab`, nie `env()` direkt.
- Koordinaten intern immer `{lat, lon}` (WGS84) oder Leaflet-`[lat, lon]` nur in der Karten-Schicht.
- Höhen in m, Distanzen in m, Winkel in Grad, Exposition 0 = N, im Uhrzeigersinn. Zeiten als ms seit Epoch.
- Jede Datenquelle: Cache im Modul, `load()` gibt dieselbe Promise zurück, solange gültig; Fehler werfen `Error` mit deutscher Meldung.
- Sprache der Oberfläche: Deutsch (Schweiz), «ss» statt «ß»; Zeiten in 24 Stunden (`<html lang="de-CH">`; Zeitwahl als `<select>`, nicht `<input type=time>`).

## Seiten, Datenfluss, Router

**Datenfluss einer Suche**

```
Wohin (66)  ──'search:set' {origin|goal, km, day, mode}──▶  Search (47)
  Search: Regionen (Bulletin + Conditions) · Routen im Umkreis (Finder.routesNear, Routes) · Auswertung (Finder.run → Tour.analyze)
          · Bewertung (Finder.evaluate + Filter.check) · Anreise (Travel via Finder.travelFor)
Search  ──'search:update' (Search.state(), höchstens alle CFG.search.emitMs)──▶  Start (65, beste 3) · Treffer (68, Liste + Karte) · Parameter (67, Zähler)
Treffer/Start  ──Sheet.open('detail', {id})──▶  Detail (69)  (Search.result(id) liefert Analyse, Bewertung, Anreise)
Detail  ──Sheet.open('route', {id | line, name})──▶  Route planen (70)  (Router.route je Abschnitt, Tour.analyze, Vergleich mit der SAC-Linie)
Route planen  ──'plan:open' {line, name} («Fertig»)──▶  Detail (69) der optimierten Linie
Parameter (67)  ──Filter.set …──▶  'filter:changed'  ──▶  Search bewertet neu (ohne neue Analyse; bei Wechsel Auto/ÖV neue Anreise)
Start (65)  GPX-Import ──'route:import' {name, line}──▶  Route planen (70, mode 'import');  «Route zeichnen» ──▶ Route planen (mode 'draw')
```

Der zuletzt gesendete Auftrag liegt in `U.store 'search'`; `Search.init(ctx)` (90-main, nach dem Laden von Stationen und Wetterverlauf) startet ihn wieder.

**Sheet (53)** – Bottom-Sheet wie Apple Karten: Detents `peek`, `half`, `full` (`CFG.sheet`), Ziehen am Griff und Inhalt, Tippen auf den Griff wechselt; ab `wideMin` Seitenpanel links ohne Detents.
Seiten: `Sheet.register(name, {mount(el), show(params), hide(), detent, grabber, lock, grouped})`; `mount` einmal, `show` bei jedem Öffnen.
`Sheet.open(name, params, {replace})`, `Sheet.back()`, `Sheet.setDetent(d)`, `Sheet.scaffold(el, {title})` → `{head, body, title}` (Kopf «‹ Zurück · Titel»), `Sheet.current`, `Sheet.previous`, `Sheet.inset` (`'sheet:inset'` → `MapView.setInsets`: Kontrollen, Attribution, `fit` und `flyTo` weichen dem Sheet aus).
`Sheet.bar(name, label)` legt eine feste Aktionsleiste (`.abar` mit `.abtn`) an, die bei jeder Sheet-Höhe unten sichtbar bleibt. Genau ein Zurück: unter `full` der runde Knopf auf der Karte, im vollen Sheet der Knopf im Seitenkopf.
Der Seitenstapel läuft über `history` (Browser-Zurück); ein #hash der Startadresse wählt die erste Seite (`lage`, `vorort`, `wissen`/`info`, `touren`→treffer, `planen`→route).
Die umgebende App kann per `postMessage {type: 'skitouren:open', page, params}` eine Seite anfordern.

| Seite | Modul | Inhalt | Detent |
|---|---|---|---|
| `start` | 65 | Suchfeld, Schnellaktionen (Route zeichnen, Meine Touren, GPX), Ort der letzten Suche mit Suchoptionen und den besten 3 Touren, Lage, Vor Ort, Wissen | peek/half |
| `meine` | 65 | gespeicherte Touren (`SavedTours`) | half |
| `wohin` | 66 | Suche (Orte, Gipfel, Regionen, zuletzt gesucht); Antippen sucht sofort (Gipfel/Pass als Ziel, sonst im Umkreis) | full |
| `filter` | 67 | Parameter: Presets, Gruppen mit Zeilen, Grenze/Vorliebe | full (fest) |
| `treffer` | 68 | Ort, Filter, Suchoptionen (64), Liste (Risiko, Name, Route, eine Zeile Fakten, Bedingungen), Sortierung, «N ausgeschlossen»; Karte mit Tourmarkern und Regionsflächen | half → full |
| `detail` | 69 | Kennzahlen, Bewertung (Kachel Lawinenrisiko mit Ampel, Kachel Bedingungen, getrennt), farbige Linie, Profil, Fahrplan (Timeline), Bulletin, Bedingungen, Filter-Prüfung, Zeitplan, Messwerte, Webcams, Unfälle, GPX; Aktionsleiste Route, 3D, Speichern, Teilen | half → full |
| `route` | 70 | Routenplaner: optimierte Spur (mit Spitzkehren, Schalter) gegen SAC-/Originallinie, Tabelle, Profil, Fahrplan, Zeichnen; Aktionsleiste Rückgängig, Wegpunkt, 3D, Fertig | half (Zeichnen: peek) |
| `lage`, `vorort`, `info` | 60, 63, 64 | Panels der Lage am Punkt, Vor-Ort-Check, Wissen (Merkblatt) | half/full |

**Einbettung in die App** (`index.html`): iframe `#skt-frame` füllt den ganzen Bildschirm: Mit `{type: 'skitouren:ready'}` meldet sich der Planer bereit, die App blendet dann ihre Kopfzeile aus (`skt-ready`); der runde Zurück-Knopf (`#btn-back`) geht im Sheet einen Schritt zurück, auf der Startseite per `{type: 'skitouren:back'}` in die App (Klasse `skt-on` auf der Ansicht blendet deren Teile-Leiste aus).
Thema: der Planer liest `window.parent.document.documentElement.dataset.theme` (und beobachtet es), sonst das Gerät. Sicherheitsränder: oben `max(env(safe-area-inset-top), var(--host-sat))` aus `--sat-px`,
unten `max(env(safe-area-inset-bottom), var(--host-sab))`; `--host-sab` liest 90-main aus `--sab-px` der App (`fitViewport`), weil `env()` im iframe nicht überall belegt ist.
Vollbild der Karte meldet der Planer per `postMessage {type: 'skitouren:fullscreen', on}`.

## Schnittstellen

### CFG (00-config.js)
`CFG.url.*`, `CFG.levels[1..5] = {key, name, color}`, `CFG.risk = [{max, name, color}]`, `CFG.labels = {dir[8] ('Nord'…), zone[3] ('grün', 'orange', 'rot')}` (eine Quelle; «Nordhang» = `dir + 'hang'`),
`CFG.scales` (Messwert-Farbskalen), `CFG.cond` (`rank`, `types`, `short`), `CFG.finder` (`kmDefault`, `maxRoutes`, `moreRoutes`, `parallel`), `CFG.filter`, `CFG.router`, `CFG.travel`, `CFG.search`, `CFG.sheet`,
`CFG.views.{start,wohin,filter,treffer,detail}`, `CFG.router` (Stufe 1 und `track` der Spuranlage), `CFG.timeline` (Linie, Fahrplan, Zusammenfassen), `CFG.grm.index` (Risikoindex), `CFG.wmts(layer, ext)` (swisstopo-WMTS-URL, Karte und 3D), `CFG.view3d` (3D-Ansicht), `CFG.route` (Routenplaner: Takte, Masse, Linienstärken, Schwellen der Erklärung, Umschalter), `CFG.places` (Kantone, Objektarten), `CFG.gpx`,
`CFG.winter`, `CFG.bulletinFill`, `CFG.msToKmh`, `CFG.grmLayerMinZoom`, `CFG.slopeClasses`, `CFG.grm`, `CFG.time`, `CFG.aspects8`, `CFG.aspectDe`.

### U (10-util.js)
- `U.$(sel, root)`, `U.$$(sel, root)`, `U.h(html) → Element`, `U.esc(s)`, `U.cap(s)` (erster Buchstabe gross), `U.clamp(v, a, b)`
- `U.fetchJSON(url, {timeout=20000}) → Promise<any>`; `U.fetchBitmap(url) → Promise<ImageData|null>` (404 → null)
- `U.retry(fn, delayMs=1500) → Promise` ruft `fn()` und bei Fehler genau einmal nach `delayMs` erneut (alle Datenquellen nutzen es)
- `U.collapsible(card, btn, collapsed=false)`: schwebende Karte mit Knopf ein-/ausklappen (Klasse `collapsed`, `aria-expanded`)
- `U.store.get(key, def)`, `U.store.set(key, val)` (localStorage, Präfix `skt.`, try/catch)
- `U.fmt.num(v, d=0)`, `U.fmt.m(v)` «2 345 m», `U.fmt.km(m)`, `U.fmt.dur(min)` «3 h 20», `U.fmt.time(ms)` «08:15», `U.fmt.date(ms)`, `U.fmt.ago(ms)`, `U.fmt.aspect(deg)` «NO», `U.fmt.deg(v)` «34°»,
  `U.fmt.dt(ms)` Datum und Zeit «Sa., 28.11., 17:00», `U.fmt.elevRange(min, max)` «2 400–2 800 m» / «ab 2 400 m» / «bis 2 800 m» / «alle Höhenlagen» (null = offen)
- Zürcher Ortszeit: `U.zurichDay(dayOffset=0) → 'YYYY-MM-DD'` (heute + Tage), `U.zurichMs('YYYY-MM-DD', 'HH:MM') → ms`
- `U.geo.rad` (π/180), `U.geo.round5(v)` (auf 5 Nachkommastellen, ca. 1 m), `U.geo.dist(a, b)` m, `U.geo.bearing(a, b)`, `U.geo.densify(pts, stepM) → pts mit d (kumuliert, m)`,
  `U.geo.pointInRings(lat, lon, rings)`, `U.geo.bbox(pts)`, `U.geo.tileXY(lat, lon, z) → {x, y, px, py}` (px/py Pixel 0–255)
- `U.gpx.build(name, samples) → GPX-Text`, `U.gpx.save(name, samples, fallback='tour')` (Datei speichern; `gap`-Samples teilen den Track), `U.gpx.parse(text, fallbackName) → {name, line:[{lat, lon}]}` (Punkte dichter als `CFG.gpx.minSpacingM` entfallen; Fehler mit deutscher Meldung)
- `U.bus.on(evt, fn)`, `U.bus.emit(evt, data)`

### Datenquellen (20-data-*.js)
- `Bulletin.load() → {issued, validFrom, validTo, nextUpdate, regions:[Region]}`
  `Region = {id, name, rings, bbox, level, sub, g, problems:[Problem], texts:{snowpack, tendency, weather, review}}`
  `level` 1–5 (0 = kein Bulletin), `sub` 'minus'|'neutral'|'plus'|null, `g` = level ±1/3 (Zahl)
  `Problem = {type, label, level, sub, g, aspects:[...8er-Kürzel], elevMin|null, elevMax|null, coreText, comment}`
  `Bulletin.regionAt(lat, lon) → Region|null` (nach load)
- `Stations.load() → [Station]`; `Stations.near(lat, lon, {n=6, km=25})` (je Name nur eine Station: die mit Temperatur bzw. Zeitreihe; nach Distanz sortiert, `dist` in m); `Stations.windKmh(s) → km/h|null`; `Stations.newSnow(s, n) → cm|null` (n = 1: Messung der letzten 24 h, n > 1: Summe der Tageswerte heute + n − 1 Vortage; `daily` reicht nur etwa 8 Tage zurück)
  `Station = {code, name, lat, lon, ele, type, last:{t, HS, TA, TSS, VW, VWX, DW}, hn1:{t,HN}, daily:[[t,HS,HN]], ser:{t0, dt, HS:[], TA:[], VW:[]}|null, url}`
- `Routes.inBBox({s,w,n,e}) → [Route]`
  `Route = {id, name, target, targetAlt, diff, ascentMin, ascentHm, descentHm, url, line:[{lat,lon}]}`
- `Weather.forecast(lat, lon, ele) → {model, hours:[{t, temp, fzl, wind, gust, dir, snow, precip, cloud}], days:[{date, sunrise, sunset}]}`; `Weather.modelName(model)` Anzeigename («MeteoSchweiz ICON»)
- `Webcams.near(lat, lon, {km=25, n=8}) → [{name, lat, lon, url, dist}]`
- `Accidents.load() → [{date, lat, lon, ele, caught, buried, dead, activity}]`
- `Places.search(q) → [{label, lat, lon, kind: 'gipfel'|'ort'|'pass'|'sonst', ele}]`, `Places.regions(q)` (Bulletin-Regionen nach Name), `Places.parseLabel(label) → {name, where}` («Hauptgipfel Schwarzhorn (GR) - Davos» → Name ohne Objektart, «Graubünden · Davos»; `CFG.places`)
- `Travel.car(from, [{id, lat, lon}]) → Map id → {min}`, `Travel.pt(from, to, {day}) → {min}|null` (Anreise: OSRM bzw. transport.opendata.ch, Cache `CFG.travel.cacheH`)
- `Powder.load() → {at, model, days:['YYYY-MM-DD'], far:[bool], places:[{name, region, lat, lon, ele, cm:[cm je Tag|null]}]}` (powder.json des Spiegels; ein Powdertag = 24 h bis 8 Uhr; `far` = Fernsicht, unsicher; die 79 Orte stehen im Modul)

### Terrain (30-terrain.js)
- `Terrain.at(lat, lon) → Promise<{lat, lon, elev, slope, aspect, steep}>`
  `slope` = DEM-Neigung am Punkt (°), `aspect` = Exposition (°, 0 = N), `elev` m,
  `steep` = Objekt je Umkreis aus `CFG.grm.radiusM` (z. B. `{10: 34.1, 40: 42.5, 80: 45.0}`): grösster Mittelwert der Neigung in einem Fenster von `CFG.grm.windowM` (20 × 20 m), dessen Mittelpunkt im Umkreis liegt («steilste Stelle ca. 20 × 20 m», GRM),
  aus der Hangneigungskarte swisstopo (Klassenmitte `CFG.slopeClasses[].mid`); liegt im Umkreis nichts ≥ 30°, gilt die DEM-Neigung (höchstens 29.9°).
- `Terrain.sampleLine(pts, stepM=25) → Promise<[{lat, lon, d, elev, slope, aspect, steep}]>` (d = kumulierte Distanz m; Kacheln werden gecacht und je Kachel nur einmal geladen)
- `Terrain.slopeClassColor(rgba) → Klasse 0–5` (rgba = `[r,g,b,a]`; alpha < 128 oder zu weit von allen Klassenfarben → 0)
- Für die Kartenebene (gleicher Kachel-Cache, keine zweite Kachellogik):
  `Terrain.slopeClassAt(imageData, px, py) → 0–5` (Klasse je Pixel, je Kachel einmal vorberechnet; ausserhalb/ohne Daten 0),
  `Terrain.demTileFor(z, x, y)` und `Terrain.slopeTileFor(z, x, y)` → `Promise<ImageData|null>` (gecacht, max. 400 Kacheln, max. 6 Abrufe parallel; null = keine Kachel).
- Ohne Daten (DEM-Kachel fehlt) sind `elev`, `slope`, `aspect`, `steep[r]` = `null`; bei Neigung < 0.5° ist `aspect` = `null` (Exposition unbestimmt).

### Risk (40-risk.js) – Logik von Opus, nicht ändern ohne Rücksprache
- `Risk.levelAt(region, aspectDeg, elev) → {g, inCore, problem|null}`
- `Risk.grm(steep, g) → {zone: 0|1|2, r: 0–3}`, `Risk.limits(g) → {lo, hi}` (Grenzen grün/orange, orange/rot in °), `Risk.radiusFor(g)`, `Risk.steepFor(sample, g)`, `Risk.sector8(deg)`, `Risk.split(g) → {level, sub}` (Gefahrenwert → Stufe + 'minus'|'neutral'|'plus')
- `Risk.assess(samples, regionAt) → {samples (mit g, zone, r, rx), r, rPeak, redM, cls 0|1|2, cruxes:[Crux], share:[g,o,r], step}`
  Sample: `zone` 0|1|2 (grün, orange, rot; null ohne Daten), `r` GRM-Wert 0–3 (geklemmt: Karte, Router), `rx` derselbe Wert bis `CFG.grm.index.cap` (Index).
  **Risikoindex R** (`r`) = Spitze (`rPeak`: Mittel der riskantesten `CFG.grm.routeWindowM` m) + `CFG.grm.index.redPerKm` × km im roten Gelände (`redM`); Ampel `cls` über `CFG.risk[].max` (grün < 1, orange 1–2, rot > 2), `Risk.zoneOf(r)`, Text `Risk.rText(r)`.
  Risiko (Gefahrenstufe und Gelände, Index mit Ampel) und Bedingungen (Schnee 0–100) werden nie verrechnet und getrennt gezeigt.
  `Crux = {i0, i1, d0, d1, len, maxSteep, aspect, elev, elevMin, r, zone, cls 1–3, region, g, level, sub, inCore, problem, lo, hi}` (zusammenhängende Stücke mit steilster Stelle ≥ 30°)
- `Risk.sections(samples, minM) → [{zone|null, i0, i1, d0, d1}]` (Läufe gleicher Zone; kürzere als `minM` gehen im Nachbarn auf; Linie, Profilband und Fahrplan nutzen dieselben)
- `Risk.describe(crux) → {why, short, rec}` (Begründung lang/kurz, Empfehlung; Wörter `CFG.grm.text`, `CFG.grm.advice`), `Risk.detour(crux, samples, other) → {dist, dir, rx}|null` (Alternative der anderen Linie)
- `Risk.time(samples, prefs = CFG.time, {roundTrip}) → {distM, upM, downM, upMin, downMin, totalMin, eta:[min je Sample]}`

### UI
Farben nie im JS: CSS-Klassen/-Variablen (styles.css). 90-main setzt `--lv1…5`, `--nolevel` (aus `CFG.levels`) und `--risk0…2` (aus `CFG.risk`); Karten stellen mit Klasse `lv-N` (0–5) `--lc` (Stufenfarbe), `--lt` (Textfarbe), `--lb` (Badge-Hintergrund) bereit.
- **Tokens** (`styles.css`, je hell und dunkel): Flächen `--bg --surface --group --fill --hair`, Text `--ink --ink-2 --muted`, Akzent `--acc --acc-ink --acc-soft --on-acc`, Hinweise `--ok-bg --warn-bg --err-bg --error --success --warning`,
  Risikoampel `--zone0…2` (Fläche, aus `--risk0…2`), `--zoneN-ink` (Text), `--zoneN-bg` (Hinweisfläche) – je Thema,
  Schneearten `--snow-*`, Punktzahl `--score-1…5`, Karte `--map-ink --map-white` (Karte bleibt in beiden Themen hell), Routenplaner `--rt-opt --rt-sac --rt-opt-ink --rt-soft-ink`,
  `--risk-op` (Deckkraft der GRM-Ebene; die Hangneigungsebene wird im Routenplaner mit demselben Faktor gedämpft), `--sat`/`--sab` (Sicherheitsränder), `--inset-b/-l` (vom Sheet verdeckter Bereich, setzt `MapView.setInsets`).
- Icons (alle liefern SVG-Strings): `danger(level, sub)` (Zahl-Badge, Farben über `.lv-N` der umgebenden Karte), `rose(aspects, size=64)`, `elev(min, max, size=64)` (min = «ab», max = «bis», beide null = ganz gefüllt), `problem(type)` (48×48), `crux(cls)` (1–3), `icon(name, size?)` (16-px-Strichicons der Panels: layers search locate plus minus close chevron info route mountain clock arrow-up arrow-down camera station warning download upload trash edit gps), `ui(name, size=20, extra='')` (24-px-Icons der Sheet-Seiten, Farbe `currentColor`: back next info layers navigate search filter place peak pin check expand collapse plus minus close draw import mountain book target save car pt sort down warn alert route share link; **hier und nirgends sonst** neue Icons anlegen), `hydrate(root)` (füllt `[data-icon]` und `[data-ui]`), `levelName(level)` «Erheblich», `levelLabel(level, sub)` «Erheblich (3-)», `subMark(sub)`, `zoneColor(zone)` (CFG.risk).
- Charts: `profile(el, samples, {onHover(sample, i), cruxes:[{n, d0, d1, zone}], eta:[min]})` → `{cursor(d), focus(d0, d1)}` (Zonenband und Hangneigungsklasse; Nummern nur für orange und rote Schlüsselstellen; responsiv), `grm(el, points:[{g, steep, label}])`, `spark(values, {w, h, cls}) → SVG-String`, `scale(name, v) → {color, dark}` (Farbskalen `CFG.scales`), `scaleLegend(name) → HTML`.
- MapView (52): `init(el)`, `map` (Leaflet), `flyTo(lat, lon, zoom?)`, `locate(onFix?)`, `setInsets({bottom, left})`, `showSearch(p, km, {fit})` (Suchgebiet: Mittelpunkt `search-origin` und gestrichelter Umkreis `search-radius`; `fit` passt den Ausschnitt an, sobald das Sheet Platz lässt; `p = null` entfernt es),
  `tour(id, samples, {cruxes:[{n, zone, s, r}], onCrux(n), turns:[{lat, lon}], arrows, weight})` (Tourenlinie nach Zone gefärbt mit weissem Rand, Zonenpunkte und Richtungspfeile ab `CFG.timeline.arrowZoom`, Spitzkehren ab `turnZoom`, nummerierte Schlüsselstellen), `halo(id, pts)` (Abschnitt hervorheben), `drawRoute(id, samples|pts, {byRisk, weight=4})` (Primärblau oder Zonenfarbe, weisse Umrandung; Lücken `gap` unterbrechen), `clear(id)` (Route oder Marker), `fit(pts, {maxZoom})`,
  `regionFill(items|null, {onClick(id), selectedId})` (Bulletin-Regionen einfärben: items `[{id, region, color, label}]`; eigener Pane `fit`),
  `marker(id, {lat, lon}, html, {size, onClick, draggable, onMove({lat, lon}, final)})`, `setClickMode(fn|null)` (Klick-Modus, z. B. Zeichnen: `fn({lat, lon})` erhält alle Kartenklicks, kein Pin, Klasse `click-mode`), `toast(msg, {error})`.
  Klick auf die Karte setzt den Pin `sel` und sendet `point`. Ebenen: Zustand in `U.store 'layers'` {base, on, winter}; die **Ebenen-Card ist die einzige Stelle zum Ein-/Ausschalten** (Grundkarte, «Schnee und Wetter» = `WinterLayers.modes`, Ebenen: Hangneigung, Skirouten, Wildruhezonen, ATH/CAT, Bulletin, Webcams, Lawinenunfälle, GRM).
  Bulletin-Flächen: Deckkraft `CFG.bulletinFill.over` (Eignungsflächen der Treffer: `.region`), ab `CFG.grmLayerMinZoom` und unter Eignungsflächen `.under` (sonst rotes Tuch bei Stufe 4). GRM-Pane: Deckkraft `--risk-op`.
- WinterLayers (51-ui-winter-layers.js): `init(map)`, `set('measure'|'powder'|null)`, `modes`. Messwerte (Schneehöhe, Neuschnee 1/3/7/14 Tage, Wind, Lufttemperatur, TSS), Neuschnee-Prognose; Auswahl in `U.store 'winter'`. Die Karte ist auf dem Handy standardmässig **eine Zeile** («Titel · Zeit» mit Knopf; Antippen klappt die Legende auf, `.winter-card.collapsed`) und klappt bei Detail, Route und Check von selbst ein (`CFG.winter.collapseOn`). Der Umschalter der Routenansicht (`.rt-float`, Optimiert/SAC/Beide) steht in `.float-tl` unter der Karte, nicht darüber.
- GrmLayer: `create({pane}) → L.GridLayer` (ab `CFG.grmLayerMinZoom`).
- Controls (55): `segment({label, options:[{v,label}], value, onChange, cols, cls}) → {el, set, get}`, `range`, `range2`, `toggle`.
- Ereignisse (U.bus): `point` {lat, lon} · `search:set` · `search:update` · `filter:changed` · `plan:open` {line, name} · `route:import` {name, line} · `vorort:context` {title, sub} · `sheet:inset`.
- CSS-Bausteine: `.card`, `.btn(-primary|-outlined|-link|-sm|-lg)`, `.btn-icon`, `.chip`, `.badge(.ok|.warn|.err|.info)`, `.meta/.meta-item`, `.danger-card`, `.problem-card`, `.list`, `.tbl`, `.field/.input/.select/.seg/.slider`, `.skel`, `.state(.err)`, `.toast`, `.section-title`, `.panel-title`, `.prose`; Sheet: `.vrow`, `.vgroup`, `.vhead`, `.vnote`, `.vchip`, `.vseg`, `.vrange`, `.ui-ic`.

### Tour (41-tour.js) – einzige Stelle, die eine Linie vollständig auswertet
- `Tour.analyze(line, {orient=true, gaps=true, roundTrip=true, prefs=CFG.time}) → Promise<{line, samples, assess, time, start, summit, gaps}>`
  `orient`: richtet die Linie aus (Start = tiefer Endpunkt). `gaps`: markiert Sprünge > 500 m als Lücke (`sample.gap`, ohne Risiko; `gaps` im Ergebnis = Anzahl); `gaps: false` für selbst gezeichnete oder importierte Routen, deren Punkte weit auseinander liegen dürfen: dann wird die ganze Linie bewertet (`gaps` = 0). Wertet mit Bulletin/Risk aus.

### Search (47-search.js) – ohne DOM
`init(ctx)`, `set(req)` (gleich wie `'search:set'`), `state() → {req, home, status:{regions, routes, travel}, errors, progress:{done, total, failed}, results:[Eintrag], excluded, candidates, travelMode, regions}`,
`result(id) → {id, route, a, regionId, evaluation, travelMin, entry}|null`, `retry()`, `stop()`, `more()` (weitere `CFG.finder.moreRoutes` Routen auswerten; noch ohne Bedienelement).
`req = {mode: 'radius'|'goal', km, day (0–2), origin|goal {label, lat, lon, kind, id?}}`. Eintrag: `{id, name (Ziel), routeName («Von Klosters Dorf über Schlappin»), diff, region, level, total, base, excluded, reasons, cond {type, label}, aspect, travelMin, travelMode, ascM, upMin, maxSteep, cls, lat, lon, start, line, goalDist}`; unfertige Einträge `pending`, fehlgeschlagene `failed`.
Ein neuer Auftrag bricht den alten ab; Filteränderungen bewerten nur neu.

### Finder (43-finder.js) – Logik der Tourensuche, kein DOM
`assessRegions(ctx, bulletin, {day, pref}) → Map id → {id, region, cond}`; `nearRegions(assessed, from, km)`; `routesNear(from, km) → Promise<[{route, dist}]>`; `order(cands, assessed, km, focusId?)` (Reihenfolge der Auswertung: Eignung der Region − `CFG.cond.rank.distPenalty` × Distanz/Umkreis);
Warteschlange `run(routes, onChange)`, `stop()`, `result(id)`, `progress(routes)`, `forgetFailed(routes)`; `riskFactor(analysis)`; `evaluate(ctx, analysis, {day, pref, travelMin, filter}) → {cond, base, total, facts, check, excluded}`; `travelFor(from, cands, mode, day) → Map id → min|null`.
**Gesamtpunktzahl = Schneequalität (`cond.score`) × Risikofaktor (`CFG.cond.rank.risk[cls]`: grün 1, orange 0.55, rot 0.15) × Filterfaktor (`Filter.check`).**

### Filter (44-filter.js) – Parameter der Tourensuche, kein DOM
Zustand `U.store 'filter'` = `{preset, pref ('egal'|'pulver'|'firn'), params: {k: {v, hard}}}`, Schlüssel `Filter.keys`: asc, upTime, travel, aspects, lee, slope, newSnow, tSnow, tAfter, wind, level, risk (Standardwerte, Presets, Abzüge: `CFG.filter`).
`get()`, `set(k, v)`, `setHard(k, bool)`, `setPref(p)`, `preset(name)`, `reset()`, `activeCount()`, `label(k)`, `valueText(k, v)`, `check(facts, state) → {ok, factor, misses:[{k, hard, degree, text}], unknown}` (harte Verfehlung → ausgeschlossen, weiche → Abzug); Ereignis `filter:changed`.
Standard: `level` ≤ 3 und `risk` ≤ orange sind **Grenzen**; bei Gefahrenstufe ≥ 4 ist deshalb jede Tour ausgeschlossen, bis die Grenzen gelockert werden.

### Router (46-router.js) – günstigste Aufstiegsspur, zweistufig
`Router.route(points:[{lat, lon}], {onProgress(f 0–1), signal, track}) → Promise<{line, base, turns:[{lat, lon, i}], overSteps, …}>`
- **Stufe 1 (Routenwahl)**: A* über Raster `CFG.router.cellM` (Kosten: Gehzeit, Steilheit, Risiko nach GRM; Abschnitte höchstens `maxSpanM`); Ergebnis `base` (Linie ohne Spuranlage).
- **Stufe 2 (Spuranlage)**: wo `base` steiler als `maxDeg` steigt, wird die Spur in einem Korridor um `base` als Zickzack mit Spitzkehren neu gelegt (Hybrid-A* mit Kurs; Kosten Länge × Neigungsfaktor, Richtungswechsel, Kehrenstrafe, Risiko; in rotem Gelände keine Kehren).
  Ergebnis `line` (die Spur) und `turns` (Lage der Spitzkehren; `i` = Index in `line`); `overSteps` = Stücke, die trotz Kehren steiler als `maxDeg + overDeg` bleiben.
  Vorgaben im Router (`TRACK`), überschreibbar über `CFG.router.track = {maxDeg, corridorM, minLegM, kehreM, redRunM, minPieceM}` und `opts.track`; `track: false` → nur Stufe 1 (`line` = `base`, `turns` leer).
- Abbruch über `signal`, Fehler «Abgebrochen», «Gebiet zu gross», «Kein Weg gefunden». ViewRoute rechnet je Abschnitt (zwei aufeinanderfolgende Punkte) und merkt das Ergebnis (Schlüssel enthält die Spuranlage); nach einer Änderung (Wegpunkt) nur die betroffenen Abschnitte, gedrosselt (`CFG.route.solveDelayMs`).
- ViewRoute zeigt die Spur als optimierte Linie, die Kehren als kleine Punkte (`MapView.tour(…, {turns})`, ab `CFG.timeline.turnZoom`), in der Tabelle die Zeile «Spitzkehren»; Schalter «Spur mit Spitzkehren» (`U.store 'route.track'`, Standard an) → aus: `track: false`. Zeit und Risiko stets aus `Tour.analyze` der gezeigten Linie.

### Timeline (56-ui-timeline.js) – Fahrplan der Tour, ohne Zustand
Eine Linie aus `Tour.analyze` als Fahrplan (Start → Abschnitte nach Zone → Schlüsselstellen → Gipfel, mit Uhrzeit ab Startzeit; er endet am Gipfel). Abschnitte, Linie (`MapView.tour`) und Zonenband des Profils sind dieselben (`Risk.sections`, `CFG.timeline.minSectionM`).
- `cruxes(an) → [{n, c, zone, i, s}]`: nur **orange und rote** Stellen bis zum Gipfel, nummeriert ab 1; diese Nummern stehen überall gleich (Fahrplan, Profil, Karte, 3D). Grüne steile Stellen (≥ 30°) haben keine Nummer und stehen nur im Fahrplan als Zeile «steile Stelle, grün».
- `build(an, {startMs, alt}) → {items, cruxes, top}`; Zeilen `kind` `start | leg | crux | steep | summit`. Benachbarte Stellen (Abstand < `CFG.timeline.mergeGapM`, gleiche Ampel, Exposition ± `mergeAspectDeg`) bilden **eine** Zeile (`crux`: `n … n1`, `count`, Länge gesamt, grösste Neigung); `alt` (Samples der anderen Linie) fügt «Alternative» hinzu.
- `html(tl, sel) → HTML` (Zeilen `<button data-fp="k">`; Begründung einzeilig, ganzer Text bei Antippen), `rowOf(tl, n)` (Zeile, die die Nummer n enthält), `isSpan(item)`, `startMs(day, start)`, `day()`, `topOf(an)`.
- `button3d(cls)`, `open3d(an, name)` → `View3D.open` mit den Schlüsselstellen `{n, zone, i, i0, i1, d0, d1, r, maxSteep, aspect, elev, lat, lon, why, short, rec}`.
Detail (69) und Route planen (70) rufen `build`/`html` auf und verdrahten das Antippen (Abschnitt auf Karte und Profil hervorheben) selbst.

### View3D (72-view-3d.js) – 3D-Ansicht einer Tour
`View3D.open({line, samples?, cruxes?, name?})`, `close()`, `isOpen()`. Vollbild-Overlay (`position: fixed`, im iframe der App über dem Inhalt unter der Kopfzeile) mit Schliessen-Kreuz, Kompass (`Icons.ui('compass')`), Ebenen (Karte, Luftbild, Hangneigung), Abflug (`Abfliegen`, 1×/2×/4×) und Profilstreifen (ziehen setzt die Position).
CesiumJS (`CFG.view3d.cesium`) wird erst beim ersten Öffnen nachgeladen (nicht Teil der Datei; Fehler → «Erneut versuchen»); Gelände swisstopo Terrain Service (Quantized Mesh), Bilder `CFG.wmts` – kein Token. Alle Konstanten in `CFG.view3d`. Ausserhalb der Schweiz und ohne WebGL: Hinweis statt Ansicht.
Nur ein `history`-Eintrag (Browser-Zurück schliesst). Schlüsselstellen mit `lat, lon, n, zone, maxSteep` als nummerierte Marker (Farbe nach Ampel).
**Leistung (Handy):** Profil `CFG.view3d.profile.mobile|desktop` – «mobil» bei `(pointer: coarse)` und kürzerer Bildschirmseite ≤ `mobileMaxPx` oder `navigator.deviceMemory` ≤ `lowMemGb` (kein User-Agent); Klasse `v3d-mobile|v3d-desktop` am Overlay.
Je Profil: `dpr` (wirksames Pixelverhältnis; Cesium rechnet `devicePixelRatio × resolutionScale`, daher `resolutionScale = min(dpr, prf.dpr) / dpr`), `sse`, `cache` (tileCacheSize), `msaa`, `flyFps` (Abflug gedrosselt), `normals` (Geländenormalen nur mit Beleuchtung nötig).
Gezeichnet wird nur auf Anforderung (`requestRenderMode`; jede Änderung ruft `render()`), FXAA aus, Linie mit `simplifyM` vereinfacht (an das Gelände geklemmt), ausgeblendete Ebenen werden entfernt statt verborgen, kein `backdrop-filter` über der Szene.
Schliessen: `freeViewer` zerstört den Viewer, gibt den WebGL-Kontext frei (`WEBGL_lose_context`, Zeichenfläche 1×1) und entfernt alle Listener; die WebGL-Prüfung läuft einmal und gibt ihren Prüfkontext frei.
`webglcontextlost` und `scene.renderError` → Meldung mit «Neu laden» (baut die Szene neu auf) statt Absturz; im Hintergrund (`visibilitychange`) hält der Abflug an.

### Check (48-check.js) – Einzelhang-Check einer Schlüsselstelle, ohne DOM
Planungshilfe nach Merkblatt «Achtung Lawinen!» (SLF/KAT 2022); sie ersetzt die Beurteilung vor Ort nicht. Alle Fragen, Punkte, Texte und Schwellen stehen in `CFG.check` (Gruppen `alarm, hang, trap, cond, party`; Massnahmen verweisen auf `Merkblatt.measures[src][i]`).
- **Speicher** `U.store 'check'` = `{v:1, tours:{<tourKey>:{name, at, total, items:{"<d0>-<d1>":{n, d0, d1, lat, lon, elev, plan?, site?}}}}}`; `plan` (Planung) und `site` (vor Ort) je `{at, result:'go'|'measures'|'no', suggest, score, ans:{…}, measures:[ids], note}`. `site` gilt vor `plan`. Höchstens `CFG.check.maxTours` Touren (älteste fallen weg). Ereignis `'check:changed' {key}`.
- **tourKey** `tourKey({id, source, line})`: SAC-Route `sac:<id>`, sonst `ln:<FNV-Hash der auf 5 Stellen gerundeten, richtungsunabhängigen Linie>-<Länge>`. Gespeicherte Touren tragen ihn als `ck` (und `plan.saved` zeigt «n von m beurteilt»).
- **Zuordnung** einer Beurteilung zur Stelle: gleicher `d0-d1`, sonst überdecken sich die Abschnitte zur Hälfte und die Mitten liegen ≤ `CFG.check.matchM` auseinander (Stellen verschieben sich mit Tag und Bulletin).
- `get/current/result/label/save/remove/progress/items`, `facts(an, x, ev)` (nur lesen: Neigung, Exposition, Höhe, Länge, Stufe, Probleme mit Kernbereich, Risiko, Wind/Neuschnee), `profile(an, x)`, `suggest(f, a, mode) → {level, score, rows, open}`, `measureList/measuresFor/measureText`, `waypoints(key, cruxes)` (GPX).
- **Vorschlag** nach RiskCheck (Merkblatt, Matrix «mit Daumen»): zwei Achsen statt Summe. Gefahr 0–2 = Ampel der Stelle (unbekannt 1, Stufe 5 = 2), verschoben durch Alarmzeichen (frische Lawinen → hoch, Wumm/Risse +1), frischen Triebschnee +1, schlechte Sicht +1, viele Spuren −1 (nur vor Ort, ohne Alarmzeichen und Triebschnee) und den Analyser (`CFG.check.analyser`: je Bulletin-Problem drei Fragen 0–3, Wert = kleinste Antwort, massgebend das ungünstigste Problem; 0 → −1, 3 → +1). Konsequenzen 0–2 = ungünstigstes Kriterium (Hanggrösse, Geländefalle → gross, Mulde/Rinne, Gruppe ab 7; Grösse offen = mittel). Ergebnis `CFG.check.rc.m[k][g]`; Ausrüstung nicht kontrolliert → verzichten. Altschnee im Kern und Neuschnee ≥ 20 cm sind Hinweise ohne Wirkung (stecken in Bulletin/GRM). Der Benutzer wählt das Ergebnis selbst.

### CheckUI (57-ui-check.js) und ViewCheck (73-view-check.js)
- `spec = {key, name, an, ev, cruxes (Timeline.cruxes), openRoute?}`; Detail (69) und Route (70) bauen ihn (Route: `ckSpec()`; die SAC-/gespeicherte Linie behält ihren Schlüssel, optimierte und gezeichnete Linien den Hash).
- `CheckUI.sectionHtml(spec, {track}) / bind(root, getSpec, {onTrack}) / open(spec, n, mode) / ring(spec, x) / pinPopup(spec, n) / exportGpx(spec, name, samples, fallback)`. `Timeline.build(an, {…, key})` zeigt bei gesetztem `key` je Stelle «Beurteilen» und das Abzeichen (✓ / ! / ✕); `MapView.tour` Einträge `cruxes[].ck` = Ergebnis → Ring der Kartennummer (`.tl-pin.ck-go|measures|no`).
- **Unterwegs** (`CheckUI.Track`, nur Detail): Schalter «Unterwegs» → `MapView.watch` (watchPosition, nur solange an); Leiste `#ck-hint` (`position: fixed` auf der Seite, unter den schwebenden Karten von `.float-tl`, bei vollem Sheet ganz oben darüber; `--ck-top`) «Du bist bei Schlüsselstelle n (xx m)» unter `CFG.check.nearM`; Tippen öffnet die Seite im Modus «vor Ort» (Alarmzeichen zuoberst). Wird die Tour gewechselt, endet es. Ereignis `'check:track'`.
- Seite `check` (Sheet, full, grouped): Parameter `{spec, n, mode}`; Gruppen einklappbar, Entwurf je Modus, Alarmzeichen aus `U.store 'vorort'` (heute) vorbelegt; Speichern/Löschen im Fuss (`.ck-foot`).
- GPX: `U.gpx.build/save(name, samples, fallback, {waypoints:[{lat, lon, ele, name, desc}]})` schreibt `<wpt>` vor `<trk>`; Beschreibung = Ergebnis der Stelle.
- Ereignis `'sheet:page' name` (Sheet 53): jede Seite gibt es beim Wechsel aus; WinterLayers klappt auf `CFG.winter.collapseOn` (detail, route, check) ein.

### Sheet und Sicherheitsrand unten
`.sheet` reicht bis zur Unterkante (kein `padding-bottom`); der Sicherheitsrand `--sab` steckt im Innenabstand der scrollenden Seite (`.page-body { --pb: calc(24px + var(--sab)) }`, `.fl-body`, `.legacy`), Fussleisten (`.ck-foot`) rechnen `--sab` selbst. `Sheet.measure()` leitet die Tastaturhöhe im iframe **nicht** aus `visualViewport` ab (dort meldet iOS bei der Home-Bildschirm-App die ganze Seite → Sheet wäre um die Statusleiste angehoben), sondern aus `--kbd` des Hosts (`hostKb()`); ab `CFG.sheet.kbMin` px gilt sie als Tastatur.

### Seiten (65–70) und Panels (60, 63, 64)
Jede Seite `{mount, show, hide, detent, …}` (siehe Sheet), eine eigene Kartenschicht (Marker-IDs mit festem Präfix: `tr-pin-`, `tr-hl`, `dt-*`, `rt-*`) und räumt sie in `hide()` ab.
Route planen (70): Parameter `{id}` (SAC-Route aus `Search.result`), `{saved}`, `{mode:'draw'}`, `{mode:'import'}`; «Übernehmen» übergibt die optimierte Spur (`line` mit Spitzkehren); Linien über Klassen `.rt-*` (Farben nur in CSS); Umschalter «Optimiert · SAC · Beide» schwebt über der Karte; Konstanten `CFG.route`.
Detail (69): Parameter `{id}` oder `{line, name, source?, savedId?, note?, url?, diff?}`; Zeitplan: Startzeit als `<select>` (`CFG.views.detail.startTimes`), gespeichert in `U.store 'plan.prefs'`; gespeicherte Touren in `U.store 'plan.saved'`.
Start (65): Anzeige nur aus `'search:update'` und `U.store 'search'`; Änderungen gehen als `'search:set'` hinaus.

### Merkblatt (25-data-merkblatt.js) – einzige Textquelle für «Vor Ort» und «Wissen»
Reine Daten (eingefroren), Quelle `Merkblatt.source` = «Merkblatt «Achtung Lawinen!» (SLF/KAT 2022)». Inhalte sinngemäss und gekürzt, nichts erfunden.
`levels{1..5}={title,desc,rec,freq}` · `zones[0..2]={name,lead,points}` (Reihenfolge wie `CFG.risk`) · `areas[0..2]={levels,text}` (Reihenfolge wie `CFG.grm.radiusM`) · `grm{intro,rules,gradient,note}` · `terrain` · `slab` · `problems{type}={action,duration,grm:{text,tone},what,signs,spread,hint,extra,merke}` (Schlüssel wie `CFG.problems`) · `favourable` · `snowpack` · `rules` · `alarm[{id,text}]` · `rises[{id,text}]` · `observe` · `filter{cols,rows[{name,goal,decision,ask?,cells[3][]}],reflection,merke}` · `planning` · `riskCheck` · `measures` · `accident` · `human`.
Was nicht im Merkblatt steht (Rechnung des Tools), steht nur in `PanelWissen` («So rechnet dieses Tool», als «Eigene Planungshilfe» gekennzeichnet) und liest seine Zahlen aus `CFG`/`Risk`.

### Blocks (54-ui-blocks.js) – alle HTML-Bausteine der Panels (Strings); Titel/Texte werden escaped, `html`-Parameter nicht
- Rahmen: `card(html, cls='')`, `section(title, inner)` (Zwischenüberschrift + Inhalt), `bullets(items, {title, cls})`, `fold(title, innerHtml, {open, sub, aux})` (details/summary im Card-Stil), `callout(kind '' | 'info' | 'warn' | 'err', title, html, icon?)`.
- Kennzahlen: `stat(label, valueHtml)`, `meta(label, text)` (`.meta-item`).
- Zustände: `skel(n)`, `state(icon, title, text, extraHtml='', err=false)`, `empty(msg)`, `failure(msg, retry=true)` (mit `retryBtn`, `data-act="retry"`), `errText(e)` (Meldung einer Ausnahme, HTTP 429 → Hinweis «Wetterdienst überlastet»), `onRetry(box, fn)` (verdrahtet den Knopf in `box`).
- `fill(box, title, run, isCurrent = () => true)`: Ladezustand (`skel`) → `section(title, card(await run()))` oder `failure` mit «Erneut versuchen» (ruft `fill` erneut auf); `isCurrent()` false → Ergebnis verwerfen.
- Messwerte: `dot(scaleName, v)` (Farbpunkt der `Charts.scale`), `dotted(scaleName, v, text)` (Punkt + Text, bei `null` «–»), `stationCard(s)` (Lage), `stationTable(list)` (Detail), `webcams(list, distLabel, emptyMsg)` (Liste mit «… km {distLabel}»).
- `sanitize(text)`: Bulletin-Text → nur p, ul, li, br (Überschriften h4), reiner Text → Absätze.

### PanelVorOrt (63-panel-vorort.js) – `{mount, show, hide}` (als Sheet-Seite «vorort», siehe 90-main `legacy`)
Hört auf `point` (lädt erst beim Anzeigen), lädt `Terrain.at` und `Bulletin.load/regionAt` parallel (Fehler je Quelle einzeln, Handeingabe bleibt möglich). «Mein Standort» ruft `MapView.locate()`.
Zustand: Karten-/Bulletinwerte plus Korrekturen `ov {slope, aspect, elev, lvl}`; `calc()` leitet daraus ab: Gefahrenwert (`Risk.levelAt`, bei Handwert Stufe ± ⅓), massgebende Neigung (`Risk.steepFor`), Zone (`Risk.grm`), Hangbereich (`Risk.radiusFor`), Grenzen (`Risk.limits`). Stufe 5 → Zone rot (Verzicht), ohne GRM.
Speicher: `U.store 'vorort'` = `{day:'YYYY-MM-DD', alarm:[ids], cells:{'r-c':{ok, note}}}` (nur der heutige Tag gilt; Alarmzeichen und 3×3 auf diesem Gerät).
Alarmzeichen/Anzeichen angekreuzt → Hinweisfeld im Ergebnis und in der Alarmzeichen-Karte: GRM reicht nicht mehr aus.

### PanelWissen (64-panel-wissen.js) – `{mount, show}`
Statisch, einmal gebaut; Abschnitte als `Blocks.fold`: Gefahrenstufen, Lawinenprobleme, Lawinenbildung und Gelände, GRM (mit `Charts.grm`, Grenzen aus `Risk.limits`), Planen und Entscheiden, So rechnet dieses Tool, Grenzen der Methode, Datenquellen (aus `CFG.attribution`). Haftungsausschluss immer sichtbar am Anfang.


### Wx14 (26-data-wx14.js) – Wetterverlauf 14 Tage + Prognose 3 Tage
- Datenspiegel `wx14.json` der Windsack-Aktion (alle 3 h): Tageswerte an den 79 Powder-Orten auf deren Höhe (MeteoSchweiz ICON über Open-Meteo).
- `Wx14.load(force) → {at, model, days:['YYYY-MM-DD'], today (Index), pts:[{name, lat, lon, ele, snow[], tmax[], tmin[], wind[], gust[], sun[]}]}` (cm, °C, km/h, h)
- `Wx14.near(data, lat, lon, n=3) → [{p, d}]`

### Conditions (42-conditions.js) – Verhältnisse / Schneequalität (Logik von Opus, Schwellen in `CFG.cond`)
- `Conditions.context() → Promise<{wx|null}>` (lädt Stationen und Wetterverlauf; Verlauf darf fehlen)
- `Conditions.assess(ctx, {lat, lon, elev, aspect|null}, {day: 0|1, pref: 'pulver'|'firn'|'egal'}) → {type, label, quality, score, reasons[], data, src}`
  `type`: pulver · firn · wind · feucht · nass · alt · wenig (Texte `CFG.cond.types`). Neuschnee: Messung (SLF, ±600 m, ≤ 20 km) vor Modell.
- `Conditions.forRegion(ctx, region, opts)` (Mittelpunkt, `CFG.cond.regionElev`, Schatten- und Sonnenhang, das bessere mit `side`)
- `Conditions.forTour(ctx, analysis, opts)` (oberstes Drittel der Route mit dessen Hauptexposition; + `aspect`)
- `Conditions.regionCenter(region) → {lat, lon}`
- Benutzt von Finder (Regionen, Touren) und Search; nirgends sonst Schneequalität berechnen. Kurzformen der Schneearten für enge Zeilen: `CFG.cond.short`.
- `U.zurichYmd(ms) → 'YYYY-MM-DD'` (Zürcher Datum)
