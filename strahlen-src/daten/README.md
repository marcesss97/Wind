# Daten neu rechnen

In einem Arbeitsordner ausserhalb des Repositorys, Python mit numpy, pandas, scipy, rasterio, pyogrio, pyproj, shapely, Pillow. Der Ausschnitt steht oben in jedem Skript (LV95, 25 m).

1. Eingaben laden nach `dl_geodaten/`
   - GeoCover, Blätter 1230, 1231, 1250, 1251: `data.geo.admin.ch/ch.swisstopo.geologie-geocover/geologie-geocover_<Blatt>/geologie-geocover_<Blatt>_2056.gpkg.zip`, entpackt nach `gc_<Blatt>/`
   - Gletscherumrisse SGI 1850, 1931, 1973, 2010, 2016, 2023 und Längenänderung (Release 2026): `doi.glamos.ch`
2. `1_modell.py` → `model/m.npz` (lädt das Höhenmodell von Mapterhorn nach `dl_dem/`)
3. `2_gletscher.py` → `page/g.png`, `page/gletscher.json`
4. `3_raster.py <Repo>/strahlen-daten` → `stelle.png`, `eis.png`, `hang.png`, `daten.json`. Braucht dazu `r6_funde.geojson` (publizierte Fundgebiete, WGS84) und `model/fol.csv` (Schieferung aus GeoCover `Planar_Structures_PT`: x, y, AZIMUTH, DIP in LV95).

Kodierung der PNG: Kommentare in `3_raster.py`. Lizenzen: swisstopo (Quellenangabe), GLAMOS (CC BY 4.0), Mapterhorn (Quellenangabe).
