const CFG = (() => {
  const wmts = (id, ext = 'png') => `https://wmts.geo.admin.ch/1.0.0/${id}/default/current/3857/{z}/{x}/{y}.${ext}`;
  const api = 'https://api3.geo.admin.ch/rest/services';
  return {
    wmts, api, daten: 'strahlen-daten/', cache: 'strahlen-daten-1', speicher: 'strahlen.', start: { p: [46.6, 8.42], z: 12 },
    grund: [
      { id: 'karte', name: 'Karte', url: wmts('ch.swisstopo.pixelkarte-farbe', 'jpeg'), n: 18 },
      { id: 'grau', name: 'Grau', url: wmts('ch.swisstopo.pixelkarte-grau', 'jpeg'), n: 18 },
      { id: 'bild', name: 'Luftbild', url: wmts('ch.swisstopo.swissimage', 'jpeg'), n: 20 },
    ],
    // n = feinste Kachelstufe des Dienstes, frag = wird beim Antippen einer Stelle abgefragt
    ebenen: [
      { g: 'Geologie', id: 'ch.swisstopo.geologie-geocover', name: 'Geologie (GeoCover)', n: 16, op: .6 },
      { g: 'Geologie', id: 'ch.swisstopo.geologie-geologischer_atlas', name: 'Geologischer Atlas, gedruckte Blätter', n: 18, op: .7 },
      { g: 'Geologie', id: 'ch.swisstopo.geologie-swissgeocover2d_tecto_lines', name: 'Brüche und Überschiebungen', n: 17, op: 1 },
      { g: 'Geologie', id: 'ch.swisstopo.geologie-swissgeocover2d_points', name: 'Geologische Punkte, auch Mineralfundstellen', n: 17, op: 1 },
      { g: 'Gelände und Zugang', id: 'ch.swisstopo.hangneigung-ueber_30', name: 'Hangneigung ab 30°', n: 17, op: .5 },
      { g: 'Gelände und Zugang', id: 'ch.swisstopo.swissalti3d-reliefschattierung', name: 'Relief ohne Wald und Häuser', n: 18, op: .7 },
      { g: 'Gelände und Zugang', id: 'ch.swisstopo.swisstlm3d-wanderwege', name: 'Wanderwege', n: 18, op: .9 },
      { g: 'Gelände und Zugang', id: 'ch.bav.haltestellen-oev', name: 'Haltestellen', n: 18, op: 1 },
      { g: 'Gefahr', id: 'ch.bafu.silvaprotect-sturz', name: 'Steinschlag und Felssturz (Modell)', n: 18, op: .6 },
      { g: 'Gefahr', id: 'ch.bafu.permafrost', name: 'Permafrost (Hinweis, Stand 2005)', n: 18, op: .6 },
      { g: 'Gefahr', id: 'ch.vbs.schiessanzeigen', name: 'Schiessgebiete der Armee', n: 18, op: .7, frag: 'Schiessgebiet: Sperrzeiten prüfen' },
      { g: 'Schutzgebiete', id: 'ch.bafu.bundesinventare-jagdbanngebiete', name: 'Jagdbanngebiete', n: 18, op: .6, frag: 'Jagdbanngebiet', feld: 'gebietsname' },
      { g: 'Schutzgebiete', id: 'ch.bafu.wrz-wildruhezonen_portal', name: 'Wildruhezonen', n: 18, op: .6, frag: 'Wildruhezone', feld: 'wrz_name' },
      { g: 'Schutzgebiete', id: 'ch.bafu.schutzgebiete-paerke_nationaler_bedeutung', name: 'Pärke und Nationalpark', n: 16, op: .5, frag: 'Park', feld: 'name' },
      { g: 'Schutzgebiete', id: 'ch.bafu.bundesinventare-flachmoore', name: 'Flachmoore', n: 18, op: .7, frag: 'Flachmoor von nationaler Bedeutung' },
      { g: 'Schutzgebiete', id: 'ch.bafu.bundesinventare-hochmoore', name: 'Hochmoore', n: 18, op: .7, frag: 'Hochmoor von nationaler Bedeutung' },
      { g: 'Schutzgebiete', id: 'ch.swisstopo.geologie-geotope', name: 'Geotope', n: 18, op: .7, frag: 'Geotop' },
      { g: 'Schutzgebiete', id: 'ch.pronatura.naturschutzgebiete', name: 'Pro-Natura-Gebiete', n: 19, op: .6, frag: 'Pro-Natura-Gebiet' },
    ],
    geologie: 'ch.swisstopo.geologie-geocover',
    // Gestein: Name, Gewicht Quarz, Gewicht Rosafluorit. Startwerte (eigene Annahme), Reihenfolge = Code in stelle.png
    gestein: [null, ['Aaregranit', 1, 1], ['Amphibolit', .4, .05], ['Bündnerschiefer', .45, .03], ['Ganggestein (Aplit u. a.)', .8, .5], ['Glimmerschiefer', .5, .03], ['Gneis', .55, .12], ['Gotthardgranite', .85, .12], ['Übriger Granit', .8, .4], ['Grimsel-Granodiorit', .95, .8], ['Kalk, Dolomit, Marmor', .2, .15], ['Orthogneis', .65, .15], ['Übrige Sedimente', .3, .05]],
    mineral: [['quarz', 'Quarz'], ['rauch', 'Rauchquarz'], ['fluorit', 'Rosafluorit']],
    rauch: [1800, 2900],            // Höhe, ab der Rauchquarz zunimmt, bis voll
    verlauf: [[246, 165, 193], [216, 30, 91], [92, 10, 46]],
    eis: [null, ['1850–1931', '#f3d9b1'], ['1931–1973', '#e3ab6b'], ['1973–2010', '#c97a35'], ['2010–2016', '#97491a'], ['2016–2023', '#5a2208']],
    eisfrei: [[0, 'Alle Flächen'], [1, 'Nur seit 1850 eisfrei'], [2, 'Nur seit 1931 eisfrei'], [3, 'Nur seit 1973 eisfrei'], [4, 'Nur seit 2010 eisfrei'], [5, 'Nur seit 2016 eisfrei']],
    himmel: ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'],
    kluft: { umkreisM: 2000, streuung: 20, minNeigung: 25, standard: { fa: 155, fd: 80, wa: 180, wn: 60 } },
    quellen: '© <a href="https://www.swisstopo.admin.ch">swisstopo</a>, Gletscher © <a href="https://doi.glamos.ch">GLAMOS</a> (CC BY 4.0), Höhen © <a href="https://mapterhorn.com/attribution">Mapterhorn</a>',
  };
})();
