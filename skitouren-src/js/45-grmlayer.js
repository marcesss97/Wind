/* ══════════════════════════ 45 · Kartenebene «Risiko nach GRM» ══════════════════════════
   Je Pixel ≥ 30° (Hangneigungskarte): Gefahrenwert aus Bulletin-Region (16×16-Block), Exposition und Höhe (Terrarium-DEM)
   → Zone der GRM → grün/orange/rot. Kacheln kommen aus dem Cache von Terrain. */
const GrmLayer = (() => {
  const TILE = 256, BLOCK = 16, ALPHA = 150;
  const rad = U.geo.rad;
  const hex = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
  const COLORS = CFG.risk.map((r) => hex(r.color));
  const MID = [0, ...CFG.slopeClasses.map((c) => c.mid)]; // Klasse → Klassenmitte

  // Kachelmitte-Block → Breite/Länge (inverse Web-Mercator)
  const tileLat = (y, n) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) / rad);
  const tileLon = (x, n) => (x / n) * 360 - 180;

  async function paint(canvas, z, x, y) {
    const dz = Math.min(z, CFG.demZoom), sz = Math.min(z, CFG.slopeZoom), kd = z - dz, ks = z - sz;
    const [bul, dem, slope] = await Promise.all([
      Bulletin.load(), Terrain.demTileFor(dz, x >> kd, y >> kd), Terrain.slopeTileFor(sz, x >> ks, y >> ks),
    ]);
    if (!dem || !slope || !bul) return;
    const el = Terrain.elevOf(dem), n = 2 ** z, ctx = canvas.getContext('2d'), out = ctx.createImageData(TILE, TILE), o = out.data;
    const offDx = (x - ((x >> kd) << kd)) * TILE, offDy = (y - ((y >> kd) << kd)) * TILE;
    const offSx = (x - ((x >> ks) << ks)) * TILE, offSy = (y - ((y >> ks) << ks)) * TILE;
    const mpp = U.geo.mPerPx(tileLat(y + 0.5, n), dz);
    const regions = [];
    for (let by = 0; by < TILE / BLOCK; by++) for (let bx = 0; bx < TILE / BLOCK; bx++) {
      regions.push(Bulletin.regionAt(tileLat(y + (by + 0.5) / (TILE / BLOCK), n), tileLon(x + (bx + 0.5) / (TILE / BLOCK), n)));
    }
    const memo = new Map();
    for (let py = 0; py < TILE; py++) {
      const dy = (offDy + py) >> kd, sy = (offSy + py) >> ks, bRow = (py / BLOCK | 0) * (TILE / BLOCK);
      for (let px = 0; px < TILE; px++) {
        const cls = Terrain.slopeClassAt(slope, (offSx + px) >> ks, sy);
        if (!cls) continue;
        const bi = bRow + (px / BLOCK | 0), region = regions[bi];
        if (!region || !region.level) continue;
        const dx = (offDx + px) >> kd, asp = Terrain.hornAt(el, dx, dy, mpp).aspect, elev = el[dy * TILE + dx];
        const sector = asp == null ? -1 : Math.round(asp / 45) % 8;
        const key = ((bi * 9 + sector + 1) * 1000 + Math.round(elev / 10) + 300) * 6 + cls;
        let zone = memo.get(key);
        if (zone === undefined) {
          const g = Risk.levelAt(region, sector < 0 ? null : sector * 45, elev).g;
          zone = g == null ? -1 : Risk.grm(MID[cls], g).zone;
          memo.set(key, zone);
        }
        if (zone < 0) continue;
        const c = COLORS[zone], i = (py * TILE + px) * 4;
        o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = ALPHA;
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

  return { create };
})();
