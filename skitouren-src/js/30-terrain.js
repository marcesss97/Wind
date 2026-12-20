/* ══════════════════════════ 30 · Gelände ══════════════════════════
   Höhe, Neigung, Exposition (Terrarium-DEM) und steilste Stelle im Umkreis (Hangneigungskarte swisstopo). */
const Terrain = (() => {
  // MAX_TILES: höchstens so viele Kacheln im Speicher (je Kachel 256 KB Höhe bzw. 64 KB Neigungsklasse, siehe compact)
  const TILE = 256, MAX_TILES = 300, MAX_PARALLEL = 6;
  const MAX_CLASS_DIST = 70;   // max. RGB-Abstand (euklidisch) zu einer Kartenfarbe; Klassenfarben liegen ≥ 120 auseinander
  const MIN_ALPHA = 128;       // halbtransparente Kantenpixel ignorieren
  const FLAT_DEG = 0.5;        // darunter ist die Exposition unbestimmt (null)
  const MAX_UNDER_30 = 29.9;
  const rad = U.geo.rad;

  /* ── Kachel-Cache: Schlüssel «d|s/z/x/y» → Promise<Kachel|null>, LRU, begrenzte Parallelität ──
     Kachel = {width, height, elev: Float32Array} (DEM) bzw. {width, height, cls: Uint8Array} (Neigungsklassen). Die Bilddaten
     (RGBA) werden sofort umgerechnet und verworfen: Vorher hielt der Cache Bild + Höhe + Klassen (bis rund 230 MB bei
     400 Kacheln) – auf dem iPhone beendete iOS den Tourenplaner dann wegen Speichermangel («Absturz»). */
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
    p = slot(() => U.fetchBitmap(url)).then((img) => (img && img.width === TILE && img.height === TILE ? compact(k, img) : null));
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
  // Neigungskachel (RGBA) → Klasse je Pixel
  function classesFromImage(img) {
    const d = img.data, n = img.width * img.height, a = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (d[o + 3] >= MIN_ALPHA) a[i] = slopeClassColor([d[o], d[o + 1], d[o + 2], d[o + 3]]);
    }
    return a;
  }
  const classesOf = (t) => t.cls;
  // Klasse 0–5 am Pixel (px, py) einer Neigungskachel (0 ausserhalb / ohne Daten)
  function slopeClassAt(img, px, py) {
    if (!img || px < 0 || py < 0 || px >= img.width || py >= img.height) return 0;
    return classesOf(img)[py * img.width + px];
  }
  const midOfClass = [0]; for (const s of CFG.slopeClasses) midOfClass[s.cls] = s.mid;
  const radii = [...new Set(CFG.grm.radiusM.map((r) => r.m))].sort((a, b) => a - b);   // Umkreise (m) der GRM

  /* ── DEM ── */
  // Terrarium-Kachel (RGBA) → Höhe je Pixel (m)
  function elevFromImage(img) {
    const d = img.data, n = img.width * img.height, a = new Float32Array(n);
    for (let i = 0; i < n; i++) { const o = i * 4; a[i] = d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; }
    return a;
  }
  const elevOf = (t) => t.elev;
  // Bilddaten sofort in die kompakte Form bringen (die RGBA-Daten werden danach nicht mehr gebraucht)
  function compact(k, img) {
    return k === 'd' ? { width: img.width, height: img.height, elev: elevFromImage(img) } : { width: img.width, height: img.height, cls: classesFromImage(img) };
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
  // Höhe (bilinear), Neigung und Exposition (Horn, an den 4 Nachbarpixeln, bilinear interpoliert); ev(ix, iy) = Höhe am ganzen DEM-Pixel (NaN ohne Daten)
  const H16 = new Float64Array(16);
  function demAt(ev, z, lat, wx, wy) {   // wx, wy: Weltpixel (Bruchteil)
    const gx = wx - 0.5, gy = wy - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    for (let j = -1, k = 0; j <= 2; j++) for (let i = -1; i <= 2; i++, k++) {
      const v = ev(ix + i, iy + j);
      if (v !== v) return { elev: null, slope: null, aspect: null };
      H16[k] = v;
    }
    const H = (i, j) => H16[(j + 1) * 4 + i + 1];
    const elev = (H(0, 0) * (1 - fx) + H(1, 0) * fx) * (1 - fy) + (H(0, 1) * (1 - fx) + H(1, 1) * fx) * fy;
    const m8 = 8 * U.geo.mPerPx(lat, z);
    // Horn an (0,0) (1,0) (0,1) (1,1), bilinear: e = Anstieg nach Osten, s = nach Süden (y wächst nach Süden)
    const hE = (i, j) => (H(i + 1, j - 1) + 2 * H(i + 1, j) + H(i + 1, j + 1) - H(i - 1, j - 1) - 2 * H(i - 1, j) - H(i - 1, j + 1)) / m8;
    const hS = (i, j) => (H(i - 1, j + 1) + 2 * H(i, j + 1) + H(i + 1, j + 1) - H(i - 1, j - 1) - 2 * H(i, j - 1) - H(i + 1, j - 1)) / m8;
    const e = (hE(0, 0) * (1 - fx) + hE(1, 0) * fx) * (1 - fy) + (hE(0, 1) * (1 - fx) + hE(1, 1) * fx) * fy;
    const s = (hS(0, 0) * (1 - fx) + hS(1, 0) * fx) * (1 - fy) + (hS(0, 1) * (1 - fx) + hS(1, 1) * fx) * fy;
    const slope = Math.atan(Math.hypot(e, s)) / rad;
    // Abfallrichtung = −Gradient; Nordkomponente = +s
    const aspect = slope < FLAT_DEG ? null : (Math.atan2(-e, s) / rad + 360) % 360;
    return { elev, slope, aspect };
  }

  /* ── Gelände-Feld eines Gebiets: die eine Rechnung für Linie (Tour.analyze), Router und Kartenebene «Risiko nach GRM» ──
     Massgebende Steilheit je Umkreis m (CFG.grm.radiusM): grösstes Fenstermittel (Fenster ≈ CFG.grm.windowM, W×W Pixel der Hangneigungskarte)
     über alle Fenstermittelpunkte eines festen Gitters (Schritt ≈ 5 m, an Weltpixeln verankert, also für alle Nutzer dasselbe Gitter),
     deren Abstand zum Punkt höchstens m ist. Pixelwert = Klassenmitte (Klasse ≥ 1), sonst DEM-Neigung am Fenstermittelpunkt (höchstens 29.9);
     Fenster ganz ohne Klasse zählen nicht. Danach mindestens die DEM-Neigung am Punkt (höchstens 29.9). Weil Linie, Router und Ebene dieselben
     Fenstermittel und dieselbe Umkreisregel benutzen, ist «Linie rot» genau dann, wenn die Fläche an diesem Punkt rot ist.
     field(bbox {s, w, n, e}, {sz, extraM}) → {sample(lat, lon) → {lat, lon, elev, slope, aspect, steep: {m: Grad}},
       dem(lat, lon) → {elev, slope, aspect}, steepAt(lat, lon, m) → Grad (beliebiger Umkreis bis max. Radius + extraM, ohne DEM-Rückfall am Punkt), sz} */
  async function field(b, { sz = zS(), extraM = 0 } = {}) {
    const dz = Math.min(zD(), sz), sc = 2 ** (dz - sz);
    const latMid = (b.s + b.n) / 2, mppMid = U.geo.mPerPx(latMid, sz), mppMin = U.geo.mPerPx(Math.max(Math.abs(b.s), Math.abs(b.n)), sz);
    const W = Math.max(1, Math.round(CFG.grm.windowM / mppMid)), step = Math.max(1, Math.round(5 / mppMid)), h2 = W >> 1, W2 = W * W;
    const [ax, ay] = world(b.n, b.w, sz), [bx, by] = world(b.s, b.e, sz);
    const pad = Math.ceil((radii[radii.length - 1] + extraM) / mppMin) + W + 2 * step + 2;
    const X0 = Math.floor(ax) - pad, X1 = Math.ceil(bx) + pad, Y0 = Math.floor(ay) - pad, Y1 = Math.ceil(by) + pad;
    const PW = X1 - X0 + 1, PH = Y1 - Y0 + 1;
    const D0x = Math.floor(X0 * sc) - 3, D1x = Math.ceil((X1 + 1) * sc) + 3, D0y = Math.floor(Y0 * sc) - 3, D1y = Math.ceil((Y1 + 1) * sc) + 3;
    const DW = D1x - D0x + 1, DH = D1y - D0y + 1;
    const wanted = new Map();
    want(wanted, 's', sz, X0, Y0, X1, Y1);
    want(wanted, 'd', dz, D0x, D0y, D1x, D1y);
    const tiles = await gather(wanted);
    // Mosaike: Klasse je Neigungspixel (2 × Klassenmitte als ganze Zahl), Höhe je DEM-Pixel
    const cls2 = new Uint8Array(PW * PH), has = new Uint8Array(PW * PH);
    const mid2 = midOfClass.map((m) => Math.round(2 * m));
    const n2 = 2 ** sz;
    for (let ty = Y0 >> 8; ty <= Y1 >> 8; ty++) for (let tx = X0 >> 8; tx <= X1 >> 8; tx++) {
      const img = tiles.get(key('s', sz, ((tx % n2) + n2) % n2, ty));
      if (!img) continue;
      const a = classesOf(img);
      const y0 = Math.max(Y0, ty << 8), y1 = Math.min(Y1, (ty << 8) + 255), x0 = Math.max(X0, tx << 8), x1 = Math.min(X1, (tx << 8) + 255);
      for (let y = y0; y <= y1; y++) {
        const ro = (y & 255) << 8, o = (y - Y0) * PW - X0;
        for (let x = x0; x <= x1; x++) { cls2[o + x] = mid2[a[ro | (x & 255)]] || 0; has[o + x] = 1; }
      }
    }
    const dem = new Float32Array(DW * DH).fill(NaN), nd = 2 ** dz;
    for (let ty = D0y >> 8; ty <= D1y >> 8; ty++) for (let tx = D0x >> 8; tx <= D1x >> 8; tx++) {
      const img = tiles.get(key('d', dz, ((tx % nd) + nd) % nd, ty));
      if (!img) continue;
      const a = elevOf(img);
      const y0 = Math.max(D0y, ty << 8), y1 = Math.min(D1y, (ty << 8) + 255), x0 = Math.max(D0x, tx << 8), x1 = Math.min(D1x, (tx << 8) + 255);
      for (let y = y0; y <= y1; y++) {
        const ro = (y & 255) << 8, o = (y - D0y) * DW - D0x;
        for (let x = x0; x <= x1; x++) dem[o + x] = a[ro | (x & 255)];
      }
    }
    const ev = (ix, iy) => (ix < D0x || iy < D0y || ix > D1x || iy > D1y ? NaN : dem[(iy - D0y) * DW + ix - D0x]);
    // DEM-Neigung je DEM-Pixel (Horn; Pixelgrösse nach der Breite der Pixelzeile), gedeckelt auf 29.9; ohne Daten 0
    const hornM = new Float32Array(DW * DH).fill(NaN);
    const rowLat = (iy) => Math.atan(Math.sinh(Math.PI * (1 - (2 * (iy + 0.5)) / (nd * TILE)))) / rad;
    const hornFb = (ix, iy) => {
      const k = (iy - D0y) * DW + ix - D0x;
      let v = hornM[k];
      if (v !== v) {
        const h = [];
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) h.push(ev(ix + i, iy + j));
        if (h.some((x) => x !== x)) v = 0;
        else {
          const mpp = U.geo.mPerPx(rowLat(iy), dz);
          const e = (h[2] + 2 * h[5] + h[8] - h[0] - 2 * h[3] - h[6]) / (8 * mpp), s = (h[6] + 2 * h[7] + h[8] - h[0] - 2 * h[1] - h[2]) / (8 * mpp);
          v = Math.min(Math.atan(Math.hypot(e, s)) / rad, MAX_UNDER_30);
        }
        hornM[k] = v;
      }
      return v;
    };
    // Integralbilder (Anzahl Klassenpixel, Summe 2 × Klassenmitte; ganze Zahlen → exakt)
    const S = PW + 1, I0 = new Int32Array(S * (PH + 1)), I1 = new Int32Array(S * (PH + 1));
    for (let j = 0; j < PH; j++) {
      let c0 = 0, c1 = 0;
      const base = (j + 1) * S, prev = j * S, o = j * PW;
      for (let i = 0; i < PW; i++) {
        const c = cls2[o + i];
        if (c) { c0++; c1 += c; }
        I0[base + i + 1] = I0[prev + i + 1] + c0;
        I1[base + i + 1] = I1[prev + i + 1] + c1;
      }
    }
    // Fenstermittel je Gittermittelpunkt (cx = step·I, cy = step·J; Fenster [c − h2, c − h2 + W)), bei Bedarf gerechnet (−1 = noch offen, NaN = keine Klasse)
    const Ia = Math.ceil((X0 + h2) / step), Ib = Math.floor((X1 + h2 - W + 1) / step), Ja = Math.ceil((Y0 + h2) / step), Jb = Math.floor((Y1 + h2 - W + 1) / step);
    const LW = Ib - Ia + 1, LH = Jb - Ja + 1, means = new Float32Array(LW * LH).fill(-1);
    const meanAt = (I, J) => {
      const x = I * step - h2 - X0, y = J * step - h2 - Y0;
      const a = (y + W) * S + x + W, bb = y * S + x + W, c = (y + W) * S + x, d = y * S + x;
      const s0 = I0[a] - I0[bb] - I0[c] + I0[d];
      if (s0 === 0) return NaN;   // reines «unter 30°»-Fenster: nicht steiler als DEM-Rückfall
      const s1 = (I1[a] - I1[bb] - I1[c] + I1[d]) / 2;
      const fb = hornFb(Math.floor((I * step + 0.5) * sc), Math.floor((J * step + 0.5) * sc));
      return (s1 + (W2 - s0) * fb) / W2;
    };
    // grösstes Fenstermittel im Umkreis rM um den Punkt (Bezug: ganzes Neigungspixel des Punkts); null ohne Neigungskarte am Punkt
    function steepPx(gx, gy, lat, rM) {
      if (gx < X0 || gy < Y0 || gx > X1 || gy > Y1 || !has[(gy - Y0) * PW + gx - X0]) return null;
      const R = rM / U.geo.mPerPx(lat, sz), R2 = R * R;
      let best = 0;
      const ja = Math.max(Ja, Math.ceil((gy - R) / step)), jb = Math.min(Jb, Math.floor((gy + R) / step));
      for (let J = ja; J <= jb; J++) {
        const dy = J * step - gy, rem = R2 - dy * dy;
        if (rem < 0) continue;
        const w = Math.sqrt(rem), ia = Math.max(Ia, Math.ceil((gx - w) / step)), ib = Math.min(Ib, Math.floor((gx + w) / step)), row = (J - Ja) * LW - Ia;
        for (let I = ia; I <= ib; I++) {
          let v = means[row + I];
          if (v === -1) v = means[row + I] = meanAt(I, J);
          if (v > best) best = v;
        }
      }
      return best;
    }
    const demLL = (lat, lon) => demAt(ev, dz, lat, wpx(lon, dz), wpy(lat, dz));
    const steepAt = (lat, lon, rM) => steepPx(Math.floor(wpx(lon, sz)), Math.floor(wpy(lat, sz)), lat, rM);
    function sample(lat, lon) {
      const d = demLL(lat, lon), [sx, sy] = world(lat, lon, sz), gx = Math.floor(sx), gy = Math.floor(sy);
      const fb = d.slope == null ? null : Math.min(d.slope, MAX_UNDER_30);   // Rückfall: DEM am Punkt
      const steep = {};
      for (const m of radii) { const st = steepPx(gx, gy, lat, m); steep[m] = !st ? fb : fb == null ? st : Math.max(st, fb); }
      return { lat, lon, elev: d.elev, slope: d.slope, aspect: d.aspect, steep };
    }
    // grösste Klassenmitte (Grad) im Pixelrechteck [x0, x1] × [y0, y1] (Weltpixel der Neigungskarte, ganzzahlig, Schritt st); 0 = keine Klasse
    function maxClass(x0, y0, x1, y1, st = 1) {
      let best = 0;
      x0 = Math.max(x0, X0); y0 = Math.max(y0, Y0); x1 = Math.min(x1, X1); y1 = Math.min(y1, Y1);
      for (let y = y0; y <= y1; y += st) { const o = (y - Y0) * PW - X0; for (let x = x0; x <= x1; x += st) if (cls2[o + x] > best) best = cls2[o + x]; }
      return best / 2;
    }
    return { sample, dem: demLL, steepAt, maxClass, sz, dz };
  }
  // massgebende Steilheit aus steepAt und DEM-Neigung am Punkt (wie sample: höchstens 29.9 aus dem DEM)
  const combine = (st, slope) => { const fb = slope == null ? null : Math.min(slope, MAX_UNDER_30); return !st ? fb : fb == null ? st : Math.max(st, fb); };

  /* ── Zusammenbau: Punkte in Gruppen von höchstens CHUNK_M Ausdehnung, je Gruppe ein Feld ── */
  const zD = () => CFG.demZoom, zS = () => CFG.slopeZoom;
  // Weltpixel auf 1/256 px (wie Kachelindex bei z+16)
  const wpx = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** (z + 16)) / 256;
  const wpy = (lat, z) => { const s = Math.sin(lat * rad); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** (z + 16)) / 256; };
  const world = (lat, lon, z) => [wpx(lon, z), wpy(lat, z)];
  const CHUNK_M = 1200;
  async function compute(pts) {
    const out = [];
    for (let i = 0; i < pts.length;) {
      let j = i, b = { s: pts[i].lat, n: pts[i].lat, w: pts[i].lon, e: pts[i].lon };
      while (j + 1 < pts.length) {
        const p = pts[j + 1], nb = { s: Math.min(b.s, p.lat), n: Math.max(b.n, p.lat), w: Math.min(b.w, p.lon), e: Math.max(b.e, p.lon) };
        if ((nb.n - nb.s) * 111320 > CHUNK_M || (nb.e - nb.w) * 111320 * Math.cos(nb.s * rad) > CHUNK_M) break;
        b = nb; j++;
      }
      const f = await field(b);
      for (let k = i; k <= j; k++) out.push(f.sample(pts[k].lat, pts[k].lon));
      i = j + 1;
    }
    return out;
  }

  const at = async (lat, lon) => (await compute([{ lat, lon }]))[0];
  async function sampleLine(pts, stepM = 25) {
    const dense = U.geo.densify(pts, stepM);
    const out = await compute(dense);
    out.forEach((s, i) => { s.d = dense[i].d; });
    return out;
  }

  return { at, sampleLine, field, combine, radii, slopeClassColor, slopeClassAt, demTileFor, slopeTileFor, elevOf, hornAt };
})();
