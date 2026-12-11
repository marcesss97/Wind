/* ══════════════════════════ 30 · Gelände ══════════════════════════
   Höhe, Neigung, Exposition (Terrarium-DEM) und steilste Stelle im Umkreis (Hangneigungskarte swisstopo). */
const Terrain = (() => {
  const TILE = 256, MAX_TILES = 400, MAX_PARALLEL = 6;
  const MAX_CLASS_DIST = 70;   // max. RGB-Abstand (euklidisch) zu einer Kartenfarbe; Klassenfarben liegen ≥ 120 auseinander
  const MIN_ALPHA = 128;       // halbtransparente Kantenpixel ignorieren
  const FLAT_DEG = 0.5;        // darunter ist die Exposition unbestimmt (null)
  const MAX_UNDER_30 = 29.9;
  const rad = U.geo.rad;

  /* ── Kachel-Cache: Schlüssel «d|s/z/x/y» → Promise<ImageData|null>, LRU, begrenzte Parallelität ── */
  const cache = new Map();
  let active = 0;
  const queue = [];
  const slot = (fn) => new Promise((resolve, reject) => {
    const run = () => { active++; fn().then(resolve, reject).finally(() => { active--; const n = queue.shift(); if (n) n(); }); };
    active < MAX_PARALLEL ? run() : queue.push(run);
  });
  const key = (k, z, x, y) => `${k}/${z}/${x}/${y}`;
  function load(k, z, x, y) {
    const n = 2 ** z;
    if (y < 0 || y >= n) return Promise.resolve(null);
    x = ((x % n) + n) % n;
    const id = key(k, z, x, y);
    let p = cache.get(id);
    if (p) { cache.delete(id); cache.set(id, p); return p; }       // LRU: nach hinten
    const url = (k === 'd' ? CFG.url.demTile : CFG.url.slopeTile)(z, x, y);
    p = slot(() => U.fetchBitmap(url)).then((img) => (img && img.width === TILE && img.height === TILE ? img : null));
    p.catch(() => cache.delete(id));                                  // Fehler nicht merken
    cache.set(id, p);
    while (cache.size > MAX_TILES) cache.delete(cache.keys().next().value);
    return p;
  }
  const demTileFor = (z, x, y) => load('d', z, x, y);
  const slopeTileFor = (z, x, y) => load('s', z, x, y);

  // Kacheln (z, Bereich in Weltpixeln) laden → Map id → ImageData|null (lokal gehalten, unabhängig vom Verdrängen)
  async function gather(wanted) {
    const out = new Map();
    await Promise.all([...wanted.values()].map(async ([k, z, x, y]) => {
      const n = 2 ** z;
      out.set(key(k, z, ((x % n) + n) % n, y), await load(k, z, x, y));
    }));
    return out;
  }
  function want(set, k, z, x0, y0, x1, y1) {   // Weltpixel-Rechteck → Kacheln
    for (let ty = y0 >> 8; ty <= y1 >> 8; ty++) for (let tx = x0 >> 8; tx <= x1 >> 8; tx++) set.set(key(k, z, tx, ty), [k, z, tx, ty]);
  }

  /* ── Hangneigungskarte: Farbe → Klasse ── */
  const colorMemo = new Map();
  function slopeClassColor(rgba) {
    const [r, g, b, a = 255] = rgba;
    if (a < MIN_ALPHA) return 0;
    const k = (r << 16) | (g << 8) | b;
    let c = colorMemo.get(k);
    if (c === undefined) {
      let best = MAX_CLASS_DIST * MAX_CLASS_DIST;
      c = 0;
      for (const s of CFG.slopeClasses) {
        const d = (r - s.rgb[0]) ** 2 + (g - s.rgb[1]) ** 2 + (b - s.rgb[2]) ** 2;
        if (d < best) { best = d; c = s.cls; }
      }
      colorMemo.set(k, c);
    }
    return c;
  }
  const classCache = new WeakMap();   // ImageData → Uint8Array (Klasse je Pixel)
  function classesOf(img) {
    let a = classCache.get(img);
    if (a) return a;
    const d = img.data, n = img.width * img.height;
    a = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (d[o + 3] >= MIN_ALPHA) a[i] = slopeClassColor([d[o], d[o + 1], d[o + 2], d[o + 3]]);
    }
    classCache.set(img, a);
    return a;
  }
  // Klasse 0–5 am Pixel (px, py) einer Neigungskachel (0 ausserhalb / ohne Daten)
  function slopeClassAt(img, px, py) {
    if (!img || px < 0 || py < 0 || px >= img.width || py >= img.height) return 0;
    return classesOf(img)[py * img.width + px];
  }
  const midOfClass = [0]; for (const s of CFG.slopeClasses) midOfClass[s.cls] = s.mid;

  /* ── Fenstermittelpunkte je Umkreis (einmal je Pixelgrösse) ──
     Fenster ≈ CFG.grm.windowM (W Pixel), Mittelpunkte im Raster von ≈ 5 m, nach Abstand sortiert. */
  const radii = [...new Set(CFG.grm.radiusM.map((r) => r.m))].sort((a, b) => a - b);
  const offCache = new Map();
  function offsets(mpp) {
    const k = Math.round(mpp * 20);
    let o = offCache.get(k);
    if (o) return o;
    const W = Math.max(1, Math.round(CFG.grm.windowM / mpp)), step = Math.max(1, Math.round(5 / mpp));
    const R = radii[radii.length - 1] / mpp, ri = Math.floor(R / step), list = [];
    for (let j = -ri; j <= ri; j++) for (let i = -ri; i <= ri; i++) {
      const dx = i * step, dy = j * step, d2 = dx * dx + dy * dy;
      if (d2 <= R * R) list.push([d2, dx, dy]);
    }
    list.sort((a, b) => a[0] - b[0]);
    const n = list.length, dx = new Int16Array(n), dy = new Int16Array(n);
    list.forEach((e, i) => { dx[i] = e[1]; dy[i] = e[2]; });
    const cnt = radii.map((m) => { const r2 = (m / mpp) ** 2; let c = 0; while (c < n && list[c][0] <= r2) c++; return c; });
    const half = ri * step + (W >> 1) + 1;   // Halbbreite des Pixelbereichs um den Punkt
    o = { n, dx, dy, cnt, W, half };
    offCache.set(k, o);
    return o;
  }

  let I0 = new Int32Array(0), I1 = new Float64Array(0);   // Integralbilder (Anzahl / Summe der Klassenmitten)
  /* Steilste Stelle je Umkreis: Maximum der Fenstermittel. Pixelwert = Klassenmitte (Klasse ≥ 1), sonst DEM-Neigung
     (am Fenstermittelpunkt, höchstens 29.9; ohne DEM 0). demAtPx(cx, cy) liefert diese für ein Fenster (Weltpixel Neigungszoom). */
  function steepestInCircle(tiles, z, gx, gy, o, demAtPx) {
    const half = o.half, E = 2 * half + 1, S = E + 1, W = o.W, h2 = W >> 1;
    const tx0 = (gx - half) >> 8, tx1 = (gx + half) >> 8, ty0 = (gy - half) >> 8, ty1 = (gy + half) >> 8, gw = tx1 - tx0 + 1;
    const n2 = 2 ** z, grid = [];
    let any = false;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const img = tiles.get(key('s', z, ((tx % n2) + n2) % n2, ty));
      const a = img ? classesOf(img) : null;
      grid.push(a); if (a) any = true;
    }
    const res = new Array(radii.length).fill(null);
    if (!any) return res;
    if (I0.length < S * S) { I0 = new Int32Array(S * S); I1 = new Float64Array(S * S); }
    for (let i = 0; i < S; i++) { I0[i] = 0; I1[i] = 0; }
    for (let j = 0; j < E; j++) {
      const iy = gy - half + j, row = ((iy >> 8) - ty0) * gw, ro = (iy & 255) << 8;
      let c0 = 0, c1 = 0;
      const base = (j + 1) * S, prev = j * S;
      I0[base] = 0; I1[base] = 0;
      for (let i = 0; i < E; i++) {
        const ix = gx - half + i, a = grid[row + ((ix >> 8) - tx0)];
        const c = a ? a[ro | (ix & 255)] : 0;
        if (c) { c0++; c1 += midOfClass[c]; }
        I0[base + i + 1] = I0[prev + i + 1] + c0;
        I1[base + i + 1] = I1[prev + i + 1] + c1;
      }
    }
    const W2 = W * W, { n, dx, dy, cnt } = o;
    let best = 0, k = 0;
    for (let i = 0; i < n; i++) {
      while (k < radii.length && cnt[k] <= i) res[k++] = best;
      const x = half + dx[i] - h2, y = half + dy[i] - h2;
      const a = (y + W) * S + x + W, b = y * S + x + W, c = (y + W) * S + x, d = y * S + x;
      const s0 = I0[a] - I0[b] - I0[c] + I0[d];
      if (s0 === 0) continue;                       // reines «unter 30°»-Fenster: nicht steiler als DEM-Rückfall
      const s1 = I1[a] - I1[b] - I1[c] + I1[d];
      const dem = demAtPx(gx + dx[i], gy + dy[i]);
      const m = (s1 + (W2 - s0) * dem) / W2;
      if (m > best) best = m;
    }
    while (k < radii.length) res[k++] = best;
    return res;
  }

  /* ── DEM ── */
  const elevCache = new WeakMap();   // ImageData → Float32Array (m)
  function elevOf(img) {
    let a = elevCache.get(img);
    if (a) return a;
    const d = img.data, n = img.width * img.height;
    a = new Float32Array(n);
    for (let i = 0; i < n; i++) { const o = i * 4; a[i] = d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; }
    elevCache.set(img, a);
    return a;
  }
  // Neigung und Exposition (Horn) an einem Pixel eines Höhenrasters einer Kachel; Ränder geklemmt.
  // Für Nutzer ganzer Kacheln (Kartenebene). → {slope, aspect|null}
  function hornAt(el, ix, iy, mpp) {
    const g = (x, y) => el[U.clamp(y, 0, TILE - 1) * TILE + U.clamp(x, 0, TILE - 1)];
    const e = (g(ix + 1, iy - 1) + 2 * g(ix + 1, iy) + g(ix + 1, iy + 1) - g(ix - 1, iy - 1) - 2 * g(ix - 1, iy) - g(ix - 1, iy + 1)) / (8 * mpp);
    const s = (g(ix - 1, iy + 1) + 2 * g(ix, iy + 1) + g(ix + 1, iy + 1) - g(ix - 1, iy - 1) - 2 * g(ix, iy - 1) - g(ix + 1, iy - 1)) / (8 * mpp);
    const slope = Math.atan(Math.hypot(e, s)) / rad;
    return { slope, aspect: slope < FLAT_DEG ? null : (Math.atan2(-e, s) / rad + 360) % 360 };
  }
  function elevPx(tiles, z, ix, iy) {
    const n = 2 ** z;
    if (iy < 0 || iy >= n * TILE) return NaN;
    const img = tiles.get(key('d', z, ((ix >> 8) % n + n) % n, iy >> 8));
    return img ? elevOf(img)[((iy & 255) << 8) | (ix & 255)] : NaN;
  }
  // Höhe (bilinear), Neigung und Exposition (Horn, an den 4 Nachbarpixeln, bilinear interpoliert)
  function demAt(tiles, z, lat, wx, wy) {   // wx, wy: Weltpixel (Bruchteil)
    const gx = wx - 0.5, gy = wy - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const h = [];
    for (let j = -1; j <= 2; j++) for (let i = -1; i <= 2; i++) {
      const v = elevPx(tiles, z, ix + i, iy + j);
      if (v !== v) return { elev: null, slope: null, aspect: null };
      h.push(v);
    }
    const H = (i, j) => h[(j + 1) * 4 + i + 1];
    const elev = (H(0, 0) * (1 - fx) + H(1, 0) * fx) * (1 - fy) + (H(0, 1) * (1 - fx) + H(1, 1) * fx) * fy;
    const mpp = U.geo.mPerPx(lat, z);
    const gE = [], gS = [];   // Horn an (0,0) (1,0) (0,1) (1,1)
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      gE.push((H(i + 1, j - 1) + 2 * H(i + 1, j) + H(i + 1, j + 1) - H(i - 1, j - 1) - 2 * H(i - 1, j) - H(i - 1, j + 1)) / (8 * mpp));
      gS.push((H(i - 1, j + 1) + 2 * H(i, j + 1) + H(i + 1, j + 1) - H(i - 1, j - 1) - 2 * H(i, j - 1) - H(i + 1, j - 1)) / (8 * mpp));
    }
    const bil = (g) => (g[0] * (1 - fx) + g[1] * fx) * (1 - fy) + (g[2] * (1 - fx) + g[3] * fx) * fy;
    const e = bil(gE), s = bil(gS);               // Anstieg nach Osten bzw. nach Süden (y wächst nach Süden)
    const slope = Math.atan(Math.hypot(e, s)) / rad;
    // Abfallrichtung = −Gradient; Nordkomponente = +s
    const aspect = slope < FLAT_DEG ? null : (Math.atan2(-e, s) / rad + 360) % 360;
    return { elev, slope, aspect };
  }

  // Horn-Neigung (°) am ganzen DEM-Pixel; 0 ohne Daten
  function hornPx(tiles, z, ix, iy, mpp) {
    const h = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = elevPx(tiles, z, ix + i, iy + j); if (v !== v) return 0; h.push(v); }
    const e = (h[2] + 2 * h[5] + h[8] - h[0] - 2 * h[3] - h[6]) / (8 * mpp), s = (h[6] + 2 * h[7] + h[8] - h[0] - 2 * h[1] - h[2]) / (8 * mpp);
    return Math.atan(Math.hypot(e, s)) / rad;
  }

  /* ── Zusammenbau ── */
  const zD = () => CFG.demZoom, zS = () => CFG.slopeZoom;
  const world = (lat, lon, z) => { const t = U.geo.tileXY(lat, lon, z + 16); return [t.x / 256, t.y / 256]; };  // Weltpixel (Kachelindex bei z+16 = 1/256 px)

  async function compute(pts) {
    const dz = zD(), sz = zS(), wanted = new Map(), sc = 2 ** (dz - sz);
    const coords = pts.map((p) => {
      const [dx, dy] = world(p.lat, p.lon, dz), [sx, sy] = world(p.lat, p.lon, sz);
      const o = offsets(U.geo.mPerPx(p.lat, sz));
      const gx = Math.floor(sx), gy = Math.floor(sy), m = Math.ceil(o.half * sc) + 3;
      want(wanted, 'd', dz, Math.floor(dx) - m, Math.floor(dy) - m, Math.floor(dx) + m, Math.floor(dy) + m);
      want(wanted, 's', sz, gx - o.half, gy - o.half, gx + o.half, gy + o.half);
      return { dx, dy, gx, gy, o };
    });
    const tiles = await gather(wanted);
    const demMemo = new Map();   // DEM-Pixel → Neigung (gedeckelt auf 29.9, ohne Daten 0)
    return pts.map((p, i) => {
      const c = coords[i];
      const dem = demAt(tiles, dz, p.lat, c.dx, c.dy);
      const mppD = U.geo.mPerPx(p.lat, dz);
      const demAtPx = (cx, cy) => {
        const ix = Math.floor((cx + 0.5) * sc), iy = Math.floor((cy + 0.5) * sc), k = iy * 8388608 + ix;
        let v = demMemo.get(k);
        if (v === undefined) { v = Math.min(hornPx(tiles, dz, ix, iy, mppD), MAX_UNDER_30); demMemo.set(k, v); }
        return v;
      };
      const st = steepestInCircle(tiles, sz, c.gx, c.gy, c.o, demAtPx);
      const steep = {};
      radii.forEach((m, k) => {
        const fb = dem.slope == null ? null : Math.min(dem.slope, MAX_UNDER_30);   // Rückfall: DEM am Punkt
        steep[m] = !st[k] ? fb : fb == null ? st[k] : Math.max(st[k], fb);
      });
      return { lat: p.lat, lon: p.lon, elev: dem.elev, slope: dem.slope, aspect: dem.aspect, steep };
    });
  }

  const at = async (lat, lon) => (await compute([{ lat, lon }]))[0];
  async function sampleLine(pts, stepM = 25) {
    const dense = U.geo.densify(pts, stepM);
    const out = await compute(dense);
    out.forEach((s, i) => { s.d = dense[i].d; });
    return out;
  }

  return { at, sampleLine, slopeClassColor, slopeClassAt, demTileFor, slopeTileFor, elevOf, hornAt };
})();
