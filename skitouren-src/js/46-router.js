/* ══════════════════════════ 46 · Router (günstigste Aufstiegsspur) ══════════════════════════
   A* über ein lokales Geländeraster (Höhe: Terrarium-DEM, Steilheit: Hangneigungskarte swisstopo, Risiko: GRM nach Bulletin).
   Stufe 1 (Routenwahl): isotroper 8-Nachbar-A*, Kosten je Schritt in Minuten (Gehzeit DAV, Steilheit, Risiko); Parameter in CFG.router und CFG.time.
   Stufe 2 (Spuranlage): wo die Linie steiler als maxDeg steigt, wird der Abschnitt in einem Korridor um die Stufe-1-Linie durch Legs mit konstanter Spurneigung
   (Richtung aus der geglätteten Falllinie des DEM nachgeführt) und Spitzkehren ersetzt. Opts: track = false → nur Stufe 1; track = {maxDeg, corridorM}.
   Rechnet vollständig im Browser; Kacheln über Terrain (gemeinsamer Cache). Planungshilfe, ersetzt die Beurteilung vor Ort nicht. */
const Router = (() => {
  const EARTH_R = 6371008.8;       // wie U.geo.dist
  const rad = U.geo.rad;
  const RC = CFG.router;            // blockM, maxSpanM, maxUnder30, flatDeg, footSamples, steepK, protectM (Rest über C())
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
  /* Spuranlage (Vorschlag CFG.router.track, überschreibt diese Vorgaben).
     maxDeg      Spurneigung der Legs (Grad) = atan(Δh / horizontale Strecke). Faustregel der Skitourenpraxis: Spuranlage mit etwa 10–15°
                 (im Auftrag vorgegeben, hier nicht anhand einer Quelle im Einzelnen geprüft); 12° als Mittel.
     corridorM   Halbbreite des Korridors um die Stufe-1-Linie (m)
     stepM       Schrittweite der Spurpunkte (m)
     windowM     Fenster, in dem die Steigung der Stufe-1-Linie gemessen wird (m)
     minRunM     steile Abschnitte kürzer als so viele m bleiben unverändert (Kehre lohnt nicht); mergeM: Lücken kürzer als so viele m werden überbrückt
     minLegM     Mindestlänge eines Legs (m)
     riskMargin  Zellen mit höherem Risiko als das Maximum der Stufe-1-Linie im Umkreis riskSpanM (m) + so viel sind Hindernis
     shiftM      Kehre bis so viele m zurückverlegen, wenn dort das Gelände flacher ist
     simplifyM   Vereinfachung der Spur (m) */
  const TRACK = { maxDeg: 12, corridorM: 50, stepM: 5, windowM: 50, minRunM: 60, mergeM: 60, minLegM: 25, riskMargin: 0.1, riskSpanM: 5, shiftM: 15, simplifyM: 1.5 };

  const midOfClass = [0]; for (const s of CFG.slopeClasses) midOfClass[s.cls] = s.mid;
  const radiiM = [...new Set(CFG.grm.radiusM.map((r) => r.m))].sort((a, b) => a - b);

  const abortErr = () => new Error('Abgebrochen');
  const tick = () => new Promise((r) => setTimeout(r));
  async function pause(signal) {
    await tick();
    if (signal && signal.aborted) throw abortErr();
  }

  // Web-Mercator-Weltpixel (Bruchteil)
  const worldX = (lon, z) => ((lon + 180) / 360) * 2 ** z * 256;
  const worldY = (lat, z) => { const s = Math.sin(lat * rad); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z * 256; };

  /* ── Kacheln als Mosaik laden (nur Referenzen, kein Kopieren) ── */
  async function loadTiles(kind, z, x0, y0, x1, y1) {
    const map = new Map(), jobs = [];
    const get = kind === 'd' ? Terrain.demTileFor : Terrain.slopeTileFor;
    for (let ty = y0 >> 8; ty <= y1 >> 8; ty++) for (let tx = x0 >> 8; tx <= x1 >> 8; tx++) {
      jobs.push(get(z, tx, ty).then((img) => { map.set(ty * 1048576 + tx, img); }));
    }
    await Promise.all(jobs);
    return map;
  }

  // Kreisförmiger Maximum-Filter (Radius in Zellen)
  function maxFilter(src, W, H, rc) {
    if (rc <= 0) return src;
    const offs = [];
    for (let dy = -rc; dy <= rc; dy++) for (let dx = -rc; dx <= rc; dx++) if (dx * dx + dy * dy <= rc * rc) offs.push(dx, dy);
    const out = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let m = 0;
      for (let k = 0; k < offs.length; k += 2) {
        const ii = i + offs[k], jj = j + offs[k + 1];
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const v = src[jj * W + ii];
        if (v > m) m = v;
      }
      out[j * W + i] = m;
    }
    return out;
  }

  /* ── Raster eines Abschnitts ── */
  async function buildGrid(a, b, signal) {
    const lat0 = (a.lat + b.lat) / 2, lon0 = (a.lon + b.lon) / 2;
    const ky = EARTH_R * rad, kx = ky * Math.cos(lat0 * rad);
    const toXY = (p) => [(p.lon - lon0) * kx, (p.lat - lat0) * ky];
    const [ax, ay] = toXY(a), [bx, by] = toXY(b);
    const xmin = Math.min(ax, bx) - C().marginM, xmax = Math.max(ax, bx) + C().marginM;
    const ymin = Math.min(ay, by) - C().marginM, ymax = Math.max(ay, by) + C().marginM;
    const wM = xmax - xmin, hM = ymax - ymin;
    let cellM = Math.max(C().cellM, Math.ceil(Math.sqrt((wM * hM) / C().maxCells)));
    let W, H;
    for (;;) {
      W = Math.ceil(wM / cellM); H = Math.ceil(hM / cellM);
      if (W * H <= C().maxCells) break;
      cellM++;
    }
    const N = W * H;
    const colLon = new Float64Array(W), rowLat = new Float64Array(H);
    for (let i = 0; i < W; i++) colLon[i] = lon0 + (xmin + (i + 0.5) * cellM) / kx;
    for (let j = 0; j < H; j++) rowLat[j] = lat0 + (ymin + (j + 0.5) * cellM) / ky;
    const grid = { W, H, N, cellM, lat0, lon0, kx, ky, xmin, ymin, colLon, rowLat, toXY };

    /* Höhe: DEM bilinear */
    const dz = CFG.demZoom, sz = CFG.slopeZoom;
    const dxs = Array.from(colLon, (l) => worldX(l, dz)), dys = Array.from(rowLat, (l) => worldY(l, dz));
    const dxMin = Math.floor(Math.min(...[dxs[0], dxs[W - 1]])) - 3, dxMax = Math.ceil(Math.max(dxs[0], dxs[W - 1])) + 3;
    const dyMin = Math.floor(Math.min(dys[0], dys[H - 1])) - 3, dyMax = Math.ceil(Math.max(dys[0], dys[H - 1])) + 3;
    // Kacheln beider Arten parallel laden
    const sxs = Array.from(colLon, (l) => worldX(l, sz)), sys = Array.from(rowLat, (l) => worldY(l, sz));
    const mppS = U.geo.mPerPx(lat0, sz), hw = cellM / 2 / mppS;
    const sxMin = Math.floor(Math.min(sxs[0], sxs[W - 1]) - hw) - 2, sxMax = Math.ceil(Math.max(sxs[0], sxs[W - 1]) + hw) + 2;
    const syMin = Math.floor(Math.min(sys[0], sys[H - 1]) - hw) - 2, syMax = Math.ceil(Math.max(sys[0], sys[H - 1]) + hw) + 2;
    const [demTiles, slopeTiles] = await Promise.all([
      loadTiles('d', dz, dxMin, dyMin, dxMax, dyMax),
      loadTiles('s', sz, sxMin, syMin, sxMax, syMax),
    ]);
    if (signal && signal.aborted) throw abortErr();

    const elev = new Float32Array(N).fill(NaN);
    const elevArr = new Map();
    for (const [k, img] of demTiles) elevArr.set(k, img ? Terrain.elevOf(img) : null);
    const px = (ix, iy) => {          // Höhe an ganzem DEM-Pixel
      const arr = elevArr.get((iy >> 8) * 1048576 + (ix >> 8));
      return arr ? arr[((iy & 255) << 8) | (ix & 255)] : NaN;
    };
    let missing = 0;
    for (let j = 0; j < H; j++) {
      const gy = dys[j] - 0.5, iy = Math.floor(gy), fy = gy - iy;
      for (let i = 0; i < W; i++) {
        const gx = dxs[i] - 0.5, ix = Math.floor(gx), fx = gx - ix;
        const h00 = px(ix, iy), h10 = px(ix + 1, iy), h01 = px(ix, iy + 1), h11 = px(ix + 1, iy + 1);
        const v = (h00 * (1 - fx) + h10 * fx) * (1 - fy) + (h01 * (1 - fx) + h11 * fx) * fy;
        if (v === v) elev[j * W + i] = v; else missing++;
      }
      if ((j & 63) === 63) await pause(signal);
    }
    if (missing > N / 2) throw new Error('Kein Weg gefunden: Höhendaten nicht verfügbar.');

    /* Neigung und Exposition (Horn, 3×3 auf dem Zellraster) */
    const slope = new Float32Array(N), aspect = new Float32Array(N).fill(NaN);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const c = elev[j * W + i];
        if (c !== c) continue;
        const g = (ii, jj) => {
          const v = elev[Math.min(H - 1, Math.max(0, jj)) * W + Math.min(W - 1, Math.max(0, ii))];
          return v === v ? v : c;
        };
        // j wächst nach Norden: e = Anstieg nach Osten, n = Anstieg nach Norden
        const e = (g(i + 1, j - 1) + 2 * g(i + 1, j) + g(i + 1, j + 1) - g(i - 1, j - 1) - 2 * g(i - 1, j) - g(i - 1, j + 1)) / (8 * cellM);
        const n = (g(i - 1, j + 1) + 2 * g(i, j + 1) + g(i + 1, j + 1) - g(i - 1, j - 1) - 2 * g(i, j - 1) - g(i + 1, j - 1)) / (8 * cellM);
        const s = Math.atan(Math.hypot(e, n)) / rad;
        slope[j * W + i] = s;
        if (s >= RC.flatDeg) aspect[j * W + i] = (Math.atan2(-e, -n) / rad + 360) % 360;   // Abfallrichtung = −Gradient, 0 = N
      }
      if ((j & 63) === 63) await pause(signal);
    }

    /* Steilheit nach Hangneigungskarte: grösste Klassenmitte im Fussabdruck der Zelle */
    const steep = new Float32Array(N);
    const tileCls = (ix, iy) => {
      const img = slopeTiles.get((iy >> 8) * 1048576 + (ix >> 8));
      return img ? Terrain.slopeClassAt(img, ix & 255, iy & 255) : 0;
    };
    const stride = Math.max(1, Math.ceil((2 * hw) / RC.footSamples));
    for (let j = 0; j < H; j++) {
      const y0 = Math.floor(sys[j] - hw), y1 = Math.max(y0, Math.ceil(sys[j] + hw) - 1);
      for (let i = 0; i < W; i++) {
        const x0 = Math.floor(sxs[i] - hw), x1 = Math.max(x0, Math.ceil(sxs[i] + hw) - 1);
        let best = 0;
        for (let y = y0; y <= y1 && best < 5; y += stride) for (let x = x0; x <= x1; x += stride) {
          const c = tileCls(x, y);
          if (c > best) best = c;
        }
        const idx = j * W + i;
        steep[idx] = best > 0 ? midOfClass[best] : Math.min(slope[idx], RC.maxUnder30);
      }
      if ((j & 31) === 31) await pause(signal);
    }
    grid.elev = elev; grid.slope = slope; grid.aspect = aspect; grid.steep = steep;
    return grid;
  }

  /* ── Risiko je Zelle ── */
  async function riskLayer(grid, signal) {
    const { W, H, N, cellM, elev, aspect, steep } = grid;
    const steepR = new Map();   // Umkreis (m) → Maximum-Filter der Steilheit
    for (const m of radiiM) steepR.set(m, maxFilter(steep, W, H, Math.max(0, Math.round(m / cellM))));
    await pause(signal);
    let hasBulletin = true;
    try { await Bulletin.load(); } catch (e) { hasBulletin = false; }
    const risk = new Float32Array(N), gArr = new Float32Array(N).fill(NaN);
    if (!hasBulletin) return risk;
    const bs = Math.max(1, Math.round(RC.blockM / cellM)), bw = Math.ceil(W / bs), bh = Math.ceil(H / bs);
    const regions = new Array(bw * bh);
    for (let bj = 0; bj < bh; bj++) for (let bi = 0; bi < bw; bi++) {
      const ci = Math.min(W - 1, bi * bs + (bs >> 1)), cj = Math.min(H - 1, bj * bs + (bs >> 1));
      regions[bj * bw + bi] = Bulletin.regionAt(grid.rowLat[cj], grid.colLon[ci]);
    }
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const idx = j * W + i, region = regions[((j / bs) | 0) * bw + ((i / bs) | 0)];
        if (!region || elev[idx] !== elev[idx]) continue;
        const asp = aspect[idx];
        const g = Risk.levelAt(region, asp === asp ? asp : null, elev[idx]).g;
        if (g == null) continue;
        gArr[idx] = g;
        risk[idx] = Risk.grm(steepR.get(Risk.radiusFor(g))[idx], g).r ?? 0;
      }
      if ((j & 63) === 63) await pause(signal);
    }
    grid.g = gArr;
    return risk;
  }

  /* ── Binärer Heap (indiziert, Typed Arrays) ── */
  function makeHeap(N) {
    const h = new Int32Array(N), pos = new Int32Array(N).fill(-1), f = new Float64Array(N);
    let n = 0;
    const up = (i) => {
      const node = h[i], fv = f[node];
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[h[p]] <= fv) break;
        h[i] = h[p]; pos[h[i]] = i; i = p;
      }
      h[i] = node; pos[node] = i;
    };
    const down = (i) => {
      const node = h[i], fv = f[node];
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && f[h[c + 1]] < f[h[c]]) c++;
        if (f[h[c]] >= fv) break;
        h[i] = h[c]; pos[h[i]] = i; i = c;
      }
      h[i] = node; pos[node] = i;
    };
    return {
      get size() { return n; },
      set(node, fv) { f[node] = fv; if (pos[node] < 0) { h[n] = node; pos[node] = n; n++; } up(pos[node]); },
      pop() { const top = h[0]; pos[top] = -1; n--; if (n > 0) { h[0] = h[n]; pos[h[0]] = 0; down(0); } return top; },
    };
  }

  const C = () => CFG.router;

  /* ── Suche eines Abschnitts ── */
  async function searchSegment(a, b, signal, onFrac) {
    const grid = await buildGrid(a, b, signal);
    onFrac(0.08);
    const risk = await riskLayer(grid, signal);
    onFrac(0.12);
    const { W, H, N, cellM, elev, slope } = grid;
    const cfg = C(), T = CFG.time;
    const rate = 60 / (1000 * T.flatKmH);       // min je m flach (Heuristik und Gehzeit)
    const vRate = 60 / T.upHmH;                 // min je Hm
    const cellOf = (p) => {
      const [x, y] = grid.toXY(p);
      return [U.clamp(Math.floor((x - grid.xmin) / cellM), 0, W - 1), U.clamp(Math.floor((y - grid.ymin) / cellM), 0, H - 1)];
    };
    const [si, sj] = cellOf(a), [gi, gj] = cellOf(b);
    const start = sj * W + si, goal = gj * W + gi;
    // wirksame Neigung: höherer Wert aus Horn (Zellraster) und Hangneigungskarte (fein, maximalgefiltert im Fussabdruck)
    const eff = new Float32Array(N);
    for (let k = 0; k < N; k++) eff[k] = Math.max(slope[k], grid.steep[k]);
    const near = (k) => {
      const i = k % W, j = (k / W) | 0;
      return Math.min(Math.hypot(i - si, j - sj), Math.hypot(i - gi, j - gj)) * cellM <= RC.protectM;
    };
    const makeBlocked = (strict) => {
      const bl = new Uint8Array(N);
      for (let k = 0; k < N; k++) if (elev[k] !== elev[k] || (strict && eff[k] >= cfg.blockDeg && !near(k))) bl[k] = 1;
      return bl;
    };
    let blocked = makeBlocked(true);
    const dist = [cellM, cellM * Math.SQRT2];
    const total0 = Math.hypot(gi - si, gj - sj) || 1;

    const gc = new Float64Array(N), parent = new Int32Array(N), closed = new Uint8Array(N);
    const hfn = (i, j) => Math.hypot(i - gi, j - gj) * cellM * rate;
    let expanded = 0, minRem = total0, found = false, heap;
    for (let pass = 0; pass < 2 && !found; pass++) {
    if (pass === 1) blocked = makeBlocked(false);   // Rückfall: ohne Sperre, nur Zuschläge
    gc.fill(Infinity); parent.fill(-1); closed.fill(0);
    heap = makeHeap(N);
    gc[start] = 0; heap.set(start, hfn(si, sj)); found = start === goal;
    while (heap.size > 0 && !found) {
      const u = heap.pop();
      closed[u] = 1;
      if (u === goal) { found = true; break; }
      expanded++;
      const ui = u % W, uj = (u / W) | 0;
      const rem = Math.hypot(ui - gi, uj - gj);
      if (rem < minRem) minRem = rem;
      if (expanded % cfg.yieldEvery === 0) {
        onFrac(0.12 + 0.88 * (1 - minRem / total0));
        await pause(signal);
      }
      const gu = gc[u], eu = elev[u];
      for (let k = 0; k < DX.length; k++) {
        const vi = ui + DX[k], vj = uj + DY[k];
        if (vi < 0 || vj < 0 || vi >= W || vj >= H) continue;
        const v = vj * W + vi;
        if (closed[v] || (blocked[v] && v !== goal)) continue;
        const d = dist[k & 1 ? 1 : 0], dh = elev[v] - eu;
        const tH = d * rate;
        let t;
        if (dh >= 0) { const tV = dh * vRate; t = Math.max(tH, tV) + Math.min(tH, tV) / 2; }
        else t = tH - dh * cfg.downMin;
        const grade = Math.abs(dh) / d;
        if (grade > cfg.trackMax) t *= 1 + cfg.kink * (grade - cfg.trackMax) ** 2;
        const ev = eff[v];
        if (ev > cfg.steepDeg) { t *= (1 + RC.steepK * (ev - cfg.steepDeg) / 10) ** 2; t += cfg.steepMin * d / 100; }
        const r = risk[v];
        if (r > cfg.riskFree) t += cfg.riskMin * (r - cfg.riskFree) ** 2 * d / 100;
        if (r >= 2) t += cfg.redMin * d / 100;
        const ng = gu + t;
        if (ng < gc[v]) { gc[v] = ng; parent[v] = u; heap.set(v, ng + hfn(vi, vj)); }
      }
    }
    }
    if (!found) throw new Error('Kein Weg gefunden: Gelände zwischen Start und Ziel ist gesperrt oder zu steil.');
    onFrac(1);
    // Pfad zurückverfolgen → metrische Koordinaten (Zellmitten)
    const cells = [];
    for (let n = goal; n >= 0; n = parent[n]) { cells.push(n); if (n === start) break; }
    cells.reverse();
    const xy = cells.map((n) => [grid.xmin + ((n % W) + 0.5) * cellM, grid.ymin + (((n / W) | 0) + 0.5) * cellM]);
    const [ax, ay] = grid.toXY(a), [bx, by] = grid.toXY(b);
    xy[0] = [ax, ay]; xy[xy.length - 1] = [bx, by];
    return { grid, xy, eff, risk, expanded, cost: gc[goal] };
  }

  /* ── Linie: Douglas–Peucker, Chaikin, Unterteilung ── */
  function douglasPeucker(p, tol) {
    const n = p.length;
    if (n < 3) return p.slice();
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const [i0, i1] = stack.pop();
      const [x0, y0] = p[i0], [x1, y1] = p[i1], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
      let dm = -1, im = -1;
      for (let i = i0 + 1; i < i1; i++) {
        const d = L === 0 ? Math.hypot(p[i][0] - x0, p[i][1] - y0) : Math.abs(dy * (p[i][0] - x0) - dx * (p[i][1] - y0)) / L;
        if (d > dm) { dm = d; im = i; }
      }
      if (dm > tol) { keep[im] = 1; stack.push([i0, im], [im, i1]); }
    }
    return p.filter((_, i) => keep[i]);
  }
  function chaikin(p) {
    if (p.length < 3) return p;
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[i + 1];
      if (i > 0) out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1]);
      if (i < p.length - 2) out.push([0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
    }
    out.push(p[p.length - 1]);
    return out;
  }
  function subdivide(p, maxLen) {
    const out = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const [x0, y0] = p[i - 1], [x1, y1] = p[i], n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / maxLen);
      for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
    }
    return out;
  }

  /* ── Stufe 2: Spuranlage im Korridor um die Stufe-1-Linie ── */
  function layTrack(grid, eff, risk, base, maxDeg, tk, startP, goalP) {
    const { W, H, cellM, elev, xmin, ymin } = grid;
    const cfg = C(), lim = Math.tan(maxDeg * rad), step = tk.stepM, w2 = tk.corridorM * tk.corridorM;
    const zAt = (x, y) => {
      const fx = (x - xmin) / cellM - 0.5, fy = (y - ymin) / cellM - 0.5, i = Math.floor(fx), j = Math.floor(fy);
      if (i < 0 || j < 0 || i + 1 >= W || j + 1 >= H) return NaN;
      const tx = fx - i, ty = fy - j, k = j * W + i;
      return (elev[k] * (1 - tx) + elev[k + 1] * tx) * (1 - ty) + (elev[k + W] * (1 - tx) + elev[k + W + 1] * tx) * ty;
    };
    const cellAt = (x, y) => {
      const i = Math.floor((x - xmin) / cellM), j = Math.floor((y - ymin) / cellM);
      return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
    };
    const grad = (x, y) => [(zAt(x + cellM, y) - zAt(x - cellM, y)) / (2 * cellM), (zAt(x, y + cellM) - zAt(x, y - cellM)) / (2 * cellM)];   // über ~40 m geglättet
    const nearEnds = (x, y) => Math.hypot(x - startP[0], y - startP[1]) <= RC.protectM || Math.hypot(x - goalP[0], y - goalP[1]) <= RC.protectM;
    // Stufe-1-Linie in step-Abständen
    const X = [base[0][0]], Y = [base[0][1]];
    let carry = 0;
    for (let i = 1; i < base.length; i++) {
      const [x0, y0] = base[i - 1], [x1, y1] = base[i], L = Math.hypot(x1 - x0, y1 - y0);
      let s = step - carry;
      for (; s <= L; s += step) { X.push(x0 + ((x1 - x0) * s) / L); Y.push(y0 + ((y1 - y0) * s) / L); }
      carry = L - (s - step);
    }
    X.push(base[base.length - 1][0]); Y.push(base[base.length - 1][1]);
    const n = X.length, Z = X.map((x, i) => zAt(x, Y[i]));
    for (let i = 0; i < n; i++) if (Z[i] !== Z[i]) Z[i] = i ? Z[i - 1] : 0;
    // steile Abschnitte: Steigung im windowM-Fenster über der Grenze
    const hw = Math.max(1, Math.round(tk.windowM / step / 2)), steep = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - hw), i1 = Math.min(n - 1, i + hw);
      if (i1 > i0 && (Z[i1] - Z[i0]) / ((i1 - i0) * step) > lim) steep[i] = 1;
    }
    const runs = [];
    for (let i = 0; i < n; i++) if (steep[i]) {
      let j = i;
      while (j + 1 < n && steep[j + 1]) j++;
      if (runs.length && (i - runs[runs.length - 1][1]) * step < tk.mergeM) runs[runs.length - 1][1] = j; else runs.push([i, j]);
      i = j;
    }
    const long = runs.filter(([a, b]) => (b - a) * step >= tk.minRunM && Z[b] - Z[a] > 3);

    // ein Abschnitt a..b: Legs abwechselnd links/rechts der Falllinie; null = nicht möglich
    function zig(a, b) {
      const lo = Math.max(0, a - 10), hi = Math.min(n - 1, b + 10), Bx = X[b], By = Y[b], zB = Z[b];
      // Risikogrenze je Stelle: Maximum der Stufe-1-Linie im Umkreis von ±riskSpanM plus Rand
      const rs = Math.round(tk.riskSpanM / step), rloc = new Float32Array(n);
      for (let i = lo; i <= hi; i++) {
        let m = 0;
        for (let k = Math.max(0, i - rs); k <= Math.min(n - 1, i + rs); k++) { const c = cellAt(X[k], Y[k]); if (c >= 0 && risk[c] > m) m = risk[c]; }
        rloc[i] = m + tk.riskMargin;
      }
      let hint = a, hintNew = a;
      const ok = (x, y) => {
        const c = cellAt(x, y);
        if (c < 0 || elev[c] !== elev[c] || (eff[c] >= cfg.blockDeg && !nearEnds(x, y))) return false;
        let best = Infinity, bi = hint;
        for (let k = Math.max(lo, hint - 40); k <= Math.min(hi, hint + 40); k++) { const d = (X[k] - x) ** 2 + (Y[k] - y) ** 2; if (d < best) { best = d; bi = k; } }
        hintNew = bi;
        return best <= w2 && risk[c] <= rloc[bi];
      };
      const direct = (x, y) => {
        const D = Math.hypot(Bx - x, By - y), m = Math.ceil(D / step);
        for (let k = 1; k < m; k++) { const t = k / m, px = x + (Bx - x) * t, py = y + (By - y) * t; if (cellAt(px, py) < 0 || risk[cellAt(px, py)] > rloc[Math.min(hi, Math.max(lo, a + Math.round(t * (b - a))))] || (eff[cellAt(px, py)] >= cfg.blockDeg && !nearEnds(px, py))) return false; }
        return true;
      };
      // ein Leg ab (x, y), Seite sg = ±1; Spurpunkte folgen der lokalen Falllinie mit Winkel φ, cos φ = tan(maxDeg) / tan(Hang)
      function leg(x, y, sg) {
        const pts = [[x, y]];
        let bd = Infinity;
        for (let k = lo; k <= hi; k++) { const d = (X[k] - x) ** 2 + (Y[k] - y) ** 2; if (d < bd) { bd = d; hint = k; } }
        for (let it = 0; it < 600; it++) {
          const z = zAt(x, y), D = Math.hypot(Bx - x, By - y);
          if (D < step || ((zB - z) <= lim * D * 1.02 && direct(x, y))) return { pts, goal: true };
          const g = grad(x, y), tanS = Math.hypot(g[0], g[1]);
          if (!(tanS === tanS)) break;
          let hx, hy;
          if (tanS <= lim) { hx = (Bx - x) / D; hy = (By - y) / D; }
          else {
            const ph = sg * Math.acos(lim / tanS), c = Math.cos(ph), s = Math.sin(ph), ux = g[0] / tanS, uy = g[1] / tanS;
            hx = ux * c - uy * s; hy = ux * s + uy * c;
          }
          const nx = x + hx * step, ny = y + hy * step;
          if (!ok(nx, ny)) break;
          hint = hintNew; x = nx; y = ny; pts.push([x, y]);
        }
        return { pts, goal: false };
      }
      const out = [[X[a], Y[a]]], kh = [0];
      let x = X[a], y = Y[a], sg = 1, legs = 0, first = null, zNow = zAt(x, y);
      const Z_end = (r) => zAt(r.pts[r.pts.length - 1][0], r.pts[r.pts.length - 1][1]);
      const r1 = leg(x, y, 1), r2 = leg(x, y, -1);
      const sc = (r) => (r.goal ? 1e9 : r.pts.length);
      first = sc(r1) >= sc(r2) ? r1 : r2; sg = first === r1 ? 1 : -1;
      for (let it = 0; it < 400; it++) {
        const r = it === 0 ? first : leg(x, y, sg);
        const len = (r.pts.length - 1) * step;
        if (r.goal) {
          for (let k = 1; k < r.pts.length; k++) { out.push(r.pts[k]); kh.push(0); }
          out.push([Bx, By]); kh.push(0);
          return { pts: out, kehre: kh, end: b };
        }
        if (len < tk.minLegM) break;
        if (Z_end(r) < zNow + 1) break;
        zNow = Z_end(r);
        let cut = r.pts.length - 1, bestE = eff[cellAt(r.pts[cut][0], r.pts[cut][1])];
        for (let k = cut - 1; k >= cut - Math.round(tk.shiftM / step) && k * step >= tk.minLegM; k--) {
          const e = eff[cellAt(r.pts[k][0], r.pts[k][1])];
          if (e < bestE - 1) { bestE = e; cut = k; }
        }
        for (let k = 1; k <= cut; k++) { out.push(r.pts[k]); kh.push(0); }
        kh[kh.length - 1] = 1; legs++;
        [x, y] = r.pts[cut]; sg = -sg;
      }
      if (!legs) return null;
      // Rest nicht möglich: Anschluss an die Stufe-1-Linie ab hier (nächster Punkt hinter a)
      let j = a + 1, bd = Infinity;
      for (let k = a + 1; k <= b; k++) { const d = (X[k] - x) ** 2 + (Y[k] - y) ** 2; if (d < bd) { bd = d; j = k; } }
      kh[kh.length - 1] = 0; out.push([X[j], Y[j]]); kh.push(0);
      return { pts: out, kehre: kh, end: j };
    }

    const pts = [], kehre = [];
    let over = 0, ri = 0, i = 0;
    while (i < n) {
      while (ri < long.length && long[ri][1] < i) ri++;
      const run = ri < long.length && long[ri][0] <= i ? long[ri] : null;
      if (!run) { pts.push([X[i], Y[i]]); kehre.push(0); i++; continue; }
      const r = zig(i, run[1]);
      if (r && r.end > i) {
        for (let k = 0; k < r.pts.length; k++) { pts.push(r.pts[k]); kehre.push(r.kehre[k]); }
        i = r.end + 1;
      } else {   // nicht möglich: Stufe-1-Linie bleibt, Abschnitt zählt als Ausnahme
        for (let k = i; k <= run[1]; k++) { pts.push([X[k], Y[k]]); kehre.push(0); }
        over += run[1] - i;
        i = run[1] + 1;
      }
    }
    pts[0] = base[0].slice(); pts[pts.length - 1] = base[base.length - 1].slice();
    kehre[0] = 0; kehre[kehre.length - 1] = 0;
    return { pts, kehre, overM: over * step, sections: long.length };
  }

  // Glätten je Spurstück zwischen zwei Kehren: Kehrpunkte bleiben feste Ecken
  function finishTrack(xy, kehre, cellM, tol) {
    const cuts = [0];
    for (let i = 1; i < xy.length - 1; i++) if (kehre[i]) cuts.push(i);
    cuts.push(xy.length - 1);
    const out = [], turnIdx = [];
    for (let c = 0; c + 1 < cuts.length; c++) {
      let piece = subdivide(douglasPeucker(xy.slice(cuts[c], cuts[c + 1] + 1), tol), 2 * cellM);
      if (c > 0) piece.shift();
      out.push(...piece);
      if (c + 2 < cuts.length) turnIdx.push(out.length - 1);
    }
    return { xy: out, turnIdx };
  }

  /* ── Öffentliche Schnittstelle ── */
  async function route(points, { onProgress, signal, track } = {}) {
    const t0 = performance.now();
    if (!Array.isArray(points) || points.length < 2) throw new Error('Mindestens Start und Ziel nötig.');
    if (signal && signal.aborted) throw abortErr();
    const segLen = [];
    for (let i = 0; i + 1 < points.length; i++) {
      const d = U.geo.dist(points[i], points[i + 1]);
      if (d > RC.maxSpanM) throw new Error(`Gebiet zu gross: Abstand zwischen zwei Punkten über ${RC.maxSpanM / 1000} km.`);
      segLen.push(Math.max(d, 1));
    }
    const tk = Object.assign({}, TRACK, RC.track, track && typeof track === 'object' ? track : null);
    const sum = segLen.reduce((s, v) => s + v, 0);
    let before = 0, expanded = 0, cells = 0, cellM = 0, trackMs = 0, overM = 0;
    const line = [], base = [], turns = [];
    const report = (f) => { if (typeof onProgress === 'function') onProgress(U.clamp(f, 0, 1)); };
    report(0);
    const toLL = (res, xy, a, b) => {
      const { lat0, lon0, kx, ky } = res.grid;
      const seg = xy.map(([x, y]) => ({ lat: U.geo.round5(lat0 + y / ky), lon: U.geo.round5(lon0 + x / kx) }));
      seg[0] = { lat: a.lat, lon: a.lon };
      seg[seg.length - 1] = { lat: b.lat, lon: b.lon };
      return seg;
    };
    for (let s = 0; s < segLen.length; s++) {
      const a = points[s], b = points[s + 1], w = segLen[s] / sum, bs = before;
      const res = await searchSegment(a, b, signal, (f) => report(bs + w * f));
      before += w;
      expanded += res.expanded; cells += res.grid.N; cellM = Math.max(cellM, res.grid.cellM);
      const bxy = chaikin(douglasPeucker(res.xy, C().simplifyM));
      const bseg = toLL(res, subdivide(bxy, 2 * res.grid.cellM), a, b);
      let seg = bseg, tIdx = [];
      if (track !== false && bxy.length > 1) {
        const t1 = performance.now();
        const maxDeg = tk.maxDeg;
        const lt = layTrack(res.grid, res.eff, res.risk, bxy, maxDeg, tk, bxy[0], bxy[bxy.length - 1]);
        const fin = finishTrack(lt.pts, lt.kehre, res.grid.cellM, tk.simplifyM);
        seg = toLL(res, fin.xy, a, b); tIdx = fin.turnIdx; overM += lt.overM;
        trackMs += performance.now() - t1;
      }
      const joined = line.length > 0, off = joined ? line.length - 1 : 0;
      if (joined) { seg.shift(); bseg.shift(); }
      for (const i of tIdx) { const p = seg[i - (joined ? 1 : 0)]; turns.push({ lat: p.lat, lon: p.lon, i: off + i }); }
      line.push(...seg); base.push(...bseg);
    }
    report(1);
    return { line, turns, base, overSteps: Math.round(overM / cellM), cellM, cells, expanded, trackMs: Math.round(trackMs), ms: Math.round(performance.now() - t0) };
  }

  return { route };
})();
