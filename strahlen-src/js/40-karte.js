// Karte: Leaflet, Grundkarten, Ebenen, eigene Rasterebene, Fundgebiete, Standort
const Karte = (() => {
  let m, grund, auswertung, bild, marke, funde, wach = null, ort = null, folgt = false; const an = {};
  const kachel = (url, n, z, op = 1, extra) => L.tileLayer(url, { maxNativeZoom: n, maxZoom: 20, minZoom: 7, zIndex: z, opacity: op, ...extra });
  // Kacheln aus dem Rasterbild (Weltpixel Zoom R.zoom) schneiden
  const Raster = L.GridLayer.extend({ createTile(c) {
    const R = Daten.d.raster, t = document.createElement('canvas'), q = Math.min(2, window.devicePixelRatio || 1), s = 256 * q; t.width = t.height = s;
    const f = 2 ** (R.zoom - c.z), b = 256 * f, x = c.x * b - R.x, y = c.y * b - R.y;
    if (bild && x < R.w && y < R.h && x + b > 0 && y + b > 0) { const g = t.getContext('2d'); g.imageSmoothingEnabled = f > .25; g.setTransform(s / b, 0, 0, s / b, -x * s / b, -y * s / b); g.drawImage(bild, 0, 0); } return t;
  } });
  const start = ({ klick, fund }) => {
    const v = U.laden('ansicht', CFG.start);
    m = L.map('karte', { zoomControl: false, center: v.p, zoom: v.z, minZoom: 7, maxZoom: 19, maxBounds: [[45.2, 5], [48.3, 11.5]] });
    m.attributionControl.setPrefix(false).addAttribution(CFG.quellen); if (matchMedia('(min-width:800px)').matches) L.control.zoom({ position: 'topright', zoomInTitle: 'Vergrössern', zoomOutTitle: 'Verkleinern' }).addTo(m);
    L.control.scale({ imperial: false, position: 'topright' }).addTo(m);
    m.on('click', (e) => klick([e.latlng.lat, e.latlng.lng])).on('moveend', () => { const c = m.getCenter(); U.merken('ansicht', { p: [c.lat, c.lng], z: m.getZoom() }); }).on('dragstart', () => { folgt = false; });
    funde = L.layerGroup(); start.fund = fund;
  };
  const setzeGrund = (id) => { const g = CFG.grund.find((x) => x.id === id) || CFG.grund[0]; if (grund) grund.remove(); grund = kachel(g.url, g.n, 1, 1, { detectRetina: true }).addTo(m); };
  const setzeEbene = (e, ein, op) => { if (!ein) { if (an[e.id]) { an[e.id].remove(); delete an[e.id]; } return; } if (an[e.id]) an[e.id].setOpacity(op); else an[e.id] = kachel(CFG.wmts(e.id), e.n, 20, op).addTo(m); };
  const setzeBild = (c, op) => { bild = c; if (!c) { if (auswertung) { auswertung.remove(); auswertung = null; } return; } if (auswertung) { auswertung.setOpacity(op); auswertung.redraw(); } else auswertung = new Raster({ zIndex: 10, opacity: op, maxZoom: 20, minZoom: 7 }).addTo(m); };
  const setzeDeckkraft = (op) => auswertung && auswertung.setOpacity(op);
  const daten = (d) => {
    L.polygon(d.rand, { fill: false, color: '#2c211b', weight: 2, dashArray: '6 6', interactive: false }).addTo(m);
    for (const f of d.funde) L.circleMarker(f.p, { radius: 7, color: '#241a15', weight: 2.5, fillColor: '#fff', fillOpacity: .75, bubblingMouseEvents: false }).on('click', () => start.fund(f)).addTo(funde);
  };
  const zeigeFunde = (ein) => (ein ? funde.addTo(m) : funde.remove());
  const markiere = (p) => { if (marke) marke.remove(); marke = p ? L.layerGroup([L.circleMarker(p, { radius: 11, color: '#fff', weight: 6, fill: false, interactive: false }), L.circleMarker(p, { radius: 11, color: '#c2185b', weight: 3, fill: false, interactive: false })]).addTo(m) : null; };
  // Sichtbarer Teil der Karte: Blatt links bzw. unten (volle Höhe, der Inhalt wächst nach) und Legende abziehen
  const rand = () => { const b = U.$('#blatt').getBoundingClientRect(); return matchMedia('(min-width:800px)').matches ? { paddingTopLeft: [b.width + 20, 70], paddingBottomRight: [20, 30] } : { paddingTopLeft: [16, 70], paddingBottomRight: [16, (U.$('#blatt').dataset.offen === 'ja' ? innerHeight * .62 : b.height) + 84] }; };
  const zu = (p, z) => m.fitBounds([p, p], { ...rand(), maxZoom: Math.max(z || 0, m.getZoom()) });
  const rahmen = (b) => m.fitBounds(b, { ...rand(), maxZoom: 15 });
  const sichtbar = (p) => { m.panInside(p, rand()); };
  const standort = (melden) => {
    if (wach != null) { navigator.geolocation.clearWatch(wach); wach = null; if (ort) ort.remove(); ort = null; melden(false); return; }
    if (!navigator.geolocation) { U.melde('Dieses Gerät gibt keinen Standort frei.'); return; }
    folgt = true; let erst = true; melden(true);
    wach = navigator.geolocation.watchPosition((g) => {
      const p = [g.coords.latitude, g.coords.longitude]; if (ort) ort.remove();
      ort = L.layerGroup([L.circle(p, { radius: g.coords.accuracy, color: '#1b6ca8', weight: 1, fillOpacity: .12, interactive: false }), L.marker(p, { icon: L.divIcon({ className: 'punkt', iconSize: [16, 16] }), interactive: false, keyboard: false })]).addTo(m);
      if (folgt) { if (erst) zu(p, 15); else sichtbar(p); } erst = false;
    }, (e) => { if (e.code === 1) { navigator.geolocation.clearWatch(wach); wach = null; melden(false); U.melde('Standort nicht freigegeben. Erlaube ihn in den Einstellungen des Browsers.'); } else if (erst) U.melde('Noch kein Standort. Unter freiem Himmel geht es schneller.'); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  };
  return { start, setzeGrund, setzeEbene, setzeBild, setzeDeckkraft, daten, zeigeFunde, markiere, zu, rahmen, sichtbar, standort };
})();
