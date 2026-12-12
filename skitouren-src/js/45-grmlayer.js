/* ══════════════════════════ 45 · Kartenebene «Risiko nach GRM» ══════════════════════════
   Dieselbe Bewertung wie die Tourenlinie (Risk.assess über Terrain) und der Router (46): je Zelle Gefahrenwert g aus Bulletin-Region,
   Exposition und Höhe (DEM bilinear), massgebende Steilheit = grösstes Fenstermittel im Umkreis nach g (Terrain.field, Risk.radiusFor)
   → Zone der GRM → grün/orange/rot. Eine Linie ist an einer Stelle genau dann rot, wenn die Fläche dort rot ist.
   Gezeigt wird Lawinengelände: massgebende Steilheit ab 30° oder Zone ab orange; flacheres Gelände bleibt frei.
   Auflösung nach Zoomstufe (CFG.grmCellM): fein bei hohem Zoom (Zellen in ganzen Bildpunkten, 2er-Potenz), unter CFG.grmFineZoom aus der
   gröberen Hangneigungskarte CFG.grmCoarseSlopeZoom gerechnet (Übersicht, genähert). Kacheln kommen aus dem Cache von Terrain. */
const GrmLayer = (() => {
  const TILE = 256, ALPHA = 150;
  const rad = U.geo.rad;
  const hex = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
  const COLORS = CFG.risk.map((r) => hex(r.color));

  // Weltpixel → Breite/Länge (inverse Web-Mercator) bei Zoom z
  const pxLat = (py, z) => Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / (TILE * 2 ** z)))) / rad;
  const pxLon = (px, z) => (px / (TILE * 2 ** z)) * 360 - 180;

  /* Zone an einem Punkt aus einem Terrain.field (wie Risk.assess an einem Sample) → {zone, steep, g} oder null (kein Bulletin/keine Höhe) */
  const lvMemo = new WeakMap();   // Region → (Expositionssektor, ganzer Meter) → g; Risk.levelAt hängt nur davon ab
  function levelG(region, asp, elev) {
    let m = lvMemo.get(region);
    if (!m) { m = new Map(); lvMemo.set(region, m); }
    const k = (asp == null ? 8 : Math.round((((asp % 360) + 360) % 360) / 45) % 8) * 100000 + Math.floor(elev);
    let g = m.get(k);
    if (g === undefined) { g = Risk.levelAt(region, asp, elev).g; m.set(k, g); }
    return g;
  }
  function rate(F, lat, lon, region) {
    if (!region || !region.level) return null;
    const d = F.dem(lat, lon);
    if (d.elev == null) return null;
    const g = levelG(region, d.aspect, d.elev);
    if (g == null) return null;
    const steep = Terrain.combine(F.steepAt(lat, lon, Risk.radiusFor(g)), d.slope);
    return { zone: Risk.grm(steep, g).zone, steep, g };
  }

  // Zellgrösse in Bildpunkten (2er-Potenz) für Zoomstufe z: grösste, die CFG.grmCellM nicht überschreitet (mindestens 1 px)
  function cellPx(z, lat) {
    const target = (CFG.grmCellM.find((c) => z >= c.z) || CFG.grmCellM[CFG.grmCellM.length - 1]).m;
    const mpp = U.geo.mPerPx(lat, z);
    let c = 1;
    while (c * 2 * mpp <= target && c < 64) c *= 2;
    return c;
  }

  async function paint(canvas, z, x, y) {
    const bul = await Bulletin.load();
    if (!bul) return;
    const lat0 = pxLat(y * TILE, z), lat1 = pxLat((y + 1) * TILE, z), lon0 = pxLon(x * TILE, z), lon1 = pxLon((x + 1) * TILE, z);
    const sz = z >= CFG.grmFineZoom ? CFG.slopeZoom : CFG.grmCoarseSlopeZoom;
    const F = await Terrain.field({ s: lat1, n: lat0, w: lon0, e: lon1 }, { sz });
    const cp = cellPx(z, (lat0 + lat1) / 2), nc = TILE / cp;
    const ctx = canvas.getContext('2d'), out = ctx.createImageData(TILE, TILE), o = out.data;
    // Bulletin-Region je Block von 16 px (Polygontest ist teuer)
    const RB = 16, regions = new Map();
    const regionAt = (px, py) => {
      const k = ((py / RB) | 0) * 64 + ((px / RB) | 0);
      let r = regions.get(k);
      if (r === undefined) { r = Bulletin.regionAt(pxLat(y * TILE + (((py / RB) | 0) + 0.5) * RB, z), pxLon(x * TILE + (((px / RB) | 0) + 0.5) * RB, z)); regions.set(k, r); }
      return r;
    };
    for (let cj = 0; cj < nc; cj++) {
      const py = cj * cp + cp / 2, lat = pxLat(y * TILE + py, z);
      for (let ci = 0; ci < nc; ci++) {
        const px = ci * cp + cp / 2, v = rate(F, lat, pxLon(x * TILE + px, z), regionAt(px, py));
        if (!v || v.zone == null || (v.zone === 0 && !(v.steep >= 30))) continue;
        const c = COLORS[v.zone];
        for (let j = cj * cp; j < (cj + 1) * cp; j++) for (let i = ci * cp; i < (ci + 1) * cp; i++) {
          const k = (j * TILE + i) * 4;
          o[k] = c[0]; o[k + 1] = c[1]; o[k + 2] = c[2]; o[k + 3] = ALPHA;
        }
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  // → Leaflet-GridLayer (erst ab CFG.grmLayerMinZoom; darunter leer); pane: Name einer vorhandenen Karten-Pane
  function create({ pane } = {}) {
    const Layer = L.GridLayer.extend({
      createTile(c, done) {
        const tile = document.createElement('canvas');
        tile.width = tile.height = TILE;
        if (c.z < CFG.grmLayerMinZoom) { setTimeout(() => done(null, tile)); return tile; }
        paint(tile, c.z, c.x, c.y).catch(() => { /* Kachel fehlt oder Netz: bleibt leer */ }).finally(() => done(null, tile));
        return tile;
      },
    });
    return new Layer({ minZoom: CFG.grmLayerMinZoom, tileSize: TILE, keepBuffer: 1, ...(pane ? { pane } : {}) });
  }

  return { create, paint, rate };
})();
