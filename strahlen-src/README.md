# Strahlerkarte

Eigene Seite `strahlen.html` neben der App. `node build.mjs [ziel]` setzt sie aus diesem Ordner zusammen (ohne Abhängigkeiten, Leaflet 1.9.4 liegt in `vendor/`).

```
js/00-config.js   CFG: Dienste, Ebenen, Gesteinsgewichte, Farben
js/10-util.js     U: DOM, Speicher, Abruf, Koordinaten LV95/WGS84
js/20-kluft.js    Kluft: erwartete Lage eines Kluftbands in einer Wand (reine Geometrie)
js/30-daten.js    Daten: Raster lesen, Eignung rechnen, Stelle abfragen
js/40-karte.js    Karte: Leaflet, Ebenen, eigene Rasterebene, Standort
js/50-seiten.js   Seiten: Ebenen, Eignung, Gletscher, Kluft finden, Stelle
js/90-main.js     Blatt, Suche, Start
daten/            Skripte, mit denen ../strahlen-daten entstanden ist
```

- Eine Karten-Ebene mehr = eine Zeile in `CFG.ebenen`.
- **Eigene Fundstellen gehören nie in dieses Repository**, es ist öffentlich. `strahlen-daten/daten.json` enthält nur publizierte Fundgebiete mit Quelle.
- Eigene Daten speichert die Seite zusätzlich im Cache `strahlen-daten-1`. Ohne Netz gehen damit Eignung, Gletscher und Kluft-Skizze, die Kartenkacheln noch nicht.
- Eignung = Gestein × Steilheit × Zuschlag eisfrei (Rauchquarz × Höhe). Die Gewichte sind Startwerte. Prüfung mit 22 Quarz-Fundgebieten im Ausschnitt: AUC 0.68 (Bereich 0.55–0.80), 0.5 wäre Zufall. Brüche und Gesteinskontakte halfen nicht (0.44 und 0.41).
