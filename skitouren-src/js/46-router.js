/* ══════════════════════════ 46 · Router (günstigste Aufstiegsspur) ══════════════════════════
   A* über ein lokales Geländeraster (Höhe: Terrarium-DEM, Steilheit: Hangneigungskarte swisstopo, Risiko: GRM nach Bulletin).
   Kosten je Schritt in Minuten (Gehzeit DAV, Steilheit, Risiko); alle Parameter in CFG.router und CFG.time.
   Aufstiegsspur: Zustand = (Zelle, Richtung) mit 16 Richtungen; Spurneigung höchstens maxDeg (TRACK), Spitzkehren (feste Zusatzzeit) im Steilhang, Kehrpunkte bleiben beim Glätten fest.
   Rechnet vollständig im Browser; Kacheln über Terrain (gemeinsamer Cache). Planungshilfe, ersetzt die Beurteilung vor Ort nicht. */
const Router = (() => {
  const EARTH_R = 6371008.8;       // wie U.geo.dist
  const rad = U.geo.rad;
  const RC = CFG.router;            // blockM, maxSpanM, maxUnder30, flatDeg, footSamples, steepK, protectM (Rest über C())
  // 16 Richtungen: Nachbarn bis Abstand 2 («Springer»-Züge), nach Winkel sortiert (0 = Ost, gegen den Uhrzeigersinn); i + 8 = Gegenrichtung
  const DIRS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
  /* Aufstiegsspur (Vorschlag CFG.router.track, überschreibt diese Vorgaben):
     maxDeg        Grenzneigung der Spur entlang der Bewegungsrichtung = atan(Δh / horizontale Strecke). Faustregel der Skitourenpraxis: Spuranlage mit
                   etwa 10–15° (im Auftrag vorgegeben; lehrbuchübliche Richtwerte, hier nicht anhand einer Quelle im Einzelnen geprüft), 12° als Mittel.
     downFactor    Abwärts erlaubt bis Faktor × Grenzneigung (Gegengefälle, kein Abfahren in der Spur)
     softK         Ausnahmeschritt über der Grenzneigung (z. B. steile Stufe, Gipfelaufbau): Zeit × (1 + K·Überschreitung (als tan)), sehr teuer
     excMin        feste Zusatzzeit (Min.) je Ausnahmeschritt (klein genug, damit A* wirksam bleibt; gross genug, damit Ausnahmen selten sind)
     capDeg        Obergrenze: Schritte steiler als maxDeg + capDeg sind verboten
     kehreMin      feste Zusatzzeit einer Spitzkehre (Min.; 0.5 = 30 s)
     kehreDeg      Richtungswechsel über so viele Grad in derselben Zelle gilt als Spitzkehre …
     kehreSlope    … nur im Hang ab so viel Grad (wirksame Neigung der Zelle)
     turnMin       Zeit (Min.) für 90° Richtungsänderung im sanften Gelände, quadratisch in der Abweichung (kleine Wechsel fast gratis)
     turnSteepMin  dasselbe im Hang ≥ kehreSlope (weite Bögen dort teurer als die Kehre)
     minLegM       Mindestlänge der Spur nach einer Kehre (Kehrenabstand; Kehre und Folgestrecke bilden einen Schritt)
     kehreSpread   Zielrichtungen der Kehre: Gegenrichtung ± so viele Stufen (1 ≈ ±22°)
     gentleDeg     Zellen unter dieser wirksamen Neigung haben keinen Richtungszustand (jede Richtung, kein Richtungswechsel-Zuschlag): spart Rechenzeit
     hW            Gewicht der A*-Heuristik (1 = optimal, > 1 schneller, leicht über dem Optimum)
     maxTurnIdx    höchste Richtungsabweichung je Schritt in Richtungsstufen (2 ≈ 45°) */
  const TRACK = { maxDeg: 12, downFactor: 1.5, softK: 300, excMin: 10, capDeg: 30, kehreMin: 0.5, kehreDeg: 100, kehreSlope: 20, turnMin: 0.03, turnSteepMin: 0.5, maxTurnIdx: 2, minLegM: 40, kehreSpread: 1, gentleDeg: 12, hW: 1 };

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

  /* ── Binärer Heap über Zustände (Typed Arrays, mit Duplikaten: Verbesserung = neuer Eintrag, veraltete Einträge fällt der Aufrufer über `closed` aus) ── */
  function makeHeap(cap0) {
    let cap = Math.max(1024, cap0 >> 2), keys = new Float32Array(cap), vals = new Int32Array(cap), n = 0;
    return {
      get size() { return n; },
      push(v, k) {
        if (n === cap) {
          cap *= 2;
          const k2 = new Float32Array(cap), v2 = new Int32Array(cap);
          k2.set(keys); v2.set(vals); keys = k2; vals = v2;
        }
        let i = n++;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (keys[p] <= k) break;
          keys[i] = keys[p]; vals[i] = vals[p]; i = p;
        }
        keys[i] = k; vals[i] = v;
      },
      pop() {
        const top = vals[0];
        n--;
        if (n > 0) {
          const k = keys[n], v = vals[n];
          let i = 0;
          for (;;) {
            let c = 2 * i + 1;
            if (c >= n) break;
            if (c + 1 < n && keys[c + 1] < keys[c]) c++;
            if (keys[c] >= k) break;
            keys[i] = keys[c]; vals[i] = vals[c]; i = c;
          }
          keys[i] = k; vals[i] = v;
        }
        return top;
      },
    };
  }

  const C = () => CFG.router;
  const TK = () => Object.assign({}, TRACK, CFG.router.track);   // Spuranlage: CFG.router.track überschreibt die Vorgaben oben

  /* ── Suche eines Abschnitts: Zustand = Zelle × Richtung (16), Spur mit Grenzneigung und Spitzkehren ── */
  async function searchSegment(a, b, signal, onFrac, trackOpt) {
    const grid = await buildGrid(a, b, signal);
    onFrac(0.08);
    const risk = await riskLayer(grid, signal);
    onFrac(0.12);

    const { W, H, N, cellM, elev, slope } = grid;
    const cfg = C(), T = CFG.time, tk = TK();
    const maxDeg = trackOpt === false ? 89.9 : (trackOpt && trackOpt.maxDeg != null ? trackOpt.maxDeg : tk.maxDeg);
    const gUp = Math.tan(maxDeg * rad), gDown = gUp * tk.downFactor;
    const gCap = Math.tan(Math.min(maxDeg + tk.capDeg, 89.9) * rad), gCapDown = gCap * tk.downFactor;
    const rate = 60 / (1000 * T.flatKmH);       // min je m flach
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
    // Zuschläge je Zelle: Zeitfaktor (Steilheit) und Minuten je m (Steilheit, Risiko)
    const mulC = new Float32Array(N), addC = new Float32Array(N), steepC = new Uint8Array(N), gentle = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const ev = eff[k], r = risk[k];
      mulC[k] = ev > cfg.steepDeg ? (1 + RC.steepK * (ev - cfg.steepDeg) / 10) ** 2 : 1;
      addC[k] = ((ev > cfg.steepDeg ? cfg.steepMin : 0) + (r > cfg.riskFree ? cfg.riskMin * (r - cfg.riskFree) ** 2 : 0) + (r >= 2 ? cfg.redMin : 0)) / 100;
      steepC[k] = ev >= tk.kehreSlope ? 1 : 0;
      gentle[k] = ev < tk.gentleDeg ? 1 : 0;
    }
    // Richtungen: 16, nach Winkel sortiert (0 = Ost, gegen den Uhrzeigersinn), i + 8 = Gegenrichtung
    const ND = DIRS.length;
    const dOff = Int32Array.from(DIRS, ([dx, dy]) => dy * W + dx);
    const dLen = Float64Array.from(DIRS, ([dx, dy]) => Math.hypot(dx, dy) * cellM);
    const dDx = Int8Array.from(DIRS, (q) => q[0]), dDy = Int8Array.from(DIRS, (q) => q[1]);
    const dMid1 = new Int32Array(ND), dMid2 = new Int32Array(ND), dKnight = new Uint8Array(ND);
    // Mittelzellen der Springerzüge (Versatz in Zellen): (±2, dy): (±1, 0) und (±1, dy); (dx, ±2): (0, ±1) und (dx, ±1)
    for (let d = 0; d < ND; d++) {
      const [dx, dy] = DIRS[d];
      if (Math.abs(dx) === 2) { dMid1[d] = dx / 2; dMid2[d] = dx / 2 + dy * W; dKnight[d] = 1; }
      else if (Math.abs(dy) === 2) { dMid1[d] = (dy / 2) * W; dMid2[d] = dx + (dy / 2) * W; dKnight[d] = 1; }
    }
    const dAng = DIRS.map(([dx, dy]) => Math.atan2(dy, dx) / rad);
    const turnDeg = (d0, d1) => { let t = Math.abs(dAng[d0] - dAng[d1]) % 360; return t > 180 ? 360 - t : t; };
    const tFlat = new Float32Array(ND * ND), tSteep = new Float32Array(ND * ND);
    for (let d0 = 0; d0 < ND; d0++) for (let d1 = 0; d1 < ND; d1++) {
      const q = (turnDeg(d0, d1) / 90) ** 2;
      tFlat[d0 * ND + d1] = tk.turnMin * q; tSteep[d0 * ND + d1] = tk.turnSteepMin * q;
    }
    // Spitzkehre: Richtungswechsel von mehr als kehreDeg in derselben Zelle (nur im Hang ≥ kehreSlope), feste Zusatzzeit
    const kehreTo = [];
    for (let d0 = 0; d0 < ND; d0++) {
      const l = [];
      for (let d1 = 0; d1 < ND; d1++) if (turnDeg(d0, d1) > tk.kehreDeg && Math.min((d1 - d0 + ND) & 15, (d0 - d1 + ND) & 15) >= ND / 2 - tk.kehreSpread) l.push(d1);
      kehreTo.push(l);
    }
    const maxT = tk.maxTurnIdx, hW = tk.hW;

    let blocked = makeBlocked(true);
    const total0 = Math.hypot(gi - si, gj - sj) || 1;
    const NS = N * ND;
    const stepC = new Float32Array(NS), closed = new Uint8Array(NS), gc = new Float32Array(NS), parent = new Int32Array(NS), kflag = new Uint8Array(NS);
    const hc = new Float32Array(N);
    const eg = elev[goal];
    // Zeit eines Schritts von u in Richtung d1 (ohne Richtungswechsel); −1 = nicht möglich (Rand, gesperrt, zu steil)
    const stepT = (u, ui, uj, d1, eu) => {
      const vi = ui + dDx[d1], vj = uj + dDy[d1];
      if (vi < 0 || vj < 0 || vi >= W || vj >= H) return -1;
      const v = u + dOff[d1];
      if (curBl[v] && v !== goal) return -1;
      let mul, add;
      if (dKnight[d1]) {
        const m1 = u + dMid1[d1], m2 = u + dMid2[d1];
        if (curBl[m1] || curBl[m2]) return -1;
        mul = 0.5 * mulC[v] + 0.25 * (mulC[m1] + mulC[m2]);
        add = 0.5 * addC[v] + 0.25 * (addC[m1] + addC[m2]);
      } else { mul = mulC[v]; add = addC[v]; }
      const len = dLen[d1], dh = elev[v] - eu, grade = dh / len;
      let t;
      if (dh >= 0) { const tH = len * rate, tV = dh * vRate; t = Math.max(tH, tV) + Math.min(tH, tV) / 2; }
      else t = len * rate - dh * cfg.downMin;
      if (grade > gUp || -grade > gDown) {
        // über der Grenzneigung: nur als teurer Ausnahmeschritt (z. B. steile Stufe im Gipfelaufbau), über der Obergrenze verboten
        if (grade > gCap || -grade > gCapDown) return -1;
        t *= 1 + tk.softK * (grade > gUp ? grade - gUp : -grade - gDown);
        return t * mul + len * add + tk.excMin;
      }
      return t * mul + len * add;
    };
    const legSteps = DIRS.map((_, d) => Math.max(1, Math.ceil(tk.minLegM / dLen[d])));   // Schritte der Spur nach einer Kehre
    let curBl = blocked;
    let expanded = 0, minRem = total0, found = -1, heap, relaxed = false;
    for (let pass = 0; pass < 2 && found < 0; pass++) {
      relaxed = pass === 1;
      if (relaxed) blocked = makeBlocked(false);   // Rückfall: ohne Sperre (nur Zuschläge)
      curBl = blocked;
      gc.fill(Infinity); parent.fill(-1); kflag.fill(0); hc.fill(NaN);
      heap = makeHeap(NS);
      closed.fill(0); stepC.fill(NaN);   // stepC: Schrittzeit je (Zelle, Richtung), gilt für alle Zustände der Zelle
      // Heuristik (zulässig und konsistent): Zeit mit Mindest-Horizontallänge max(Luftlinie, Δh / Grenzneigung) und Mindest-Höhengewinn
      const hfn = (k) => {
        let v = hc[k];
        if (v === v) return v;
        const i = k % W, j = (k / W) | 0;
        const D = Math.hypot(i - gi, j - gj) * cellM;
        const dh = eg - elev[k];
        let L = D, tV = 0;
        if (dh > 0) { tV = dh * vRate; L = Math.max(D, dh / gUp); }
        const tH = L * rate;
        v = Math.max(tH, tV) + Math.min(tH, tV) / 2;
        hc[k] = v;
        return v;
      };
      for (let d = 0; d < (gentle[start] ? 1 : ND); d++) { const s = start * ND + d; gc[s] = 0; heap.push(s, hW * hfn(start)); }
      while (heap.size > 0) {
        const s = heap.pop();
        if (closed[s]) continue;
        closed[s] = 1;
        const u = s >> 4, d0 = s & 15;
        if (u === goal) { found = s; break; }
        expanded++;
        const ui = u % W, uj = (u / W) | 0;
        const rem = Math.hypot(ui - gi, uj - gj);
        if (rem < minRem) minRem = rem;
        if (expanded % (cfg.yieldEvery * 2) === 0) {
          onFrac(0.12 + 0.88 * (1 - minRem / total0));
          await pause(signal);
        }
        const gu = gc[s], eu = elev[u];
        if (gentle[u]) {
          // sanftes Gelände: alle 16 Richtungen, kein Richtungszustand
          for (let d1 = 0; d1 < ND; d1++) {
            const vi = ui + dDx[d1], vj = uj + dDy[d1];
            if (vi < 0 || vj < 0 || vi >= W || vj >= H) continue;
            const v = u + dOff[d1], s2 = gentle[v] ? v * ND : v * ND + d1;
            if (closed[s2]) continue;
            let t = stepC[u * ND + d1];
            if (t !== t) t = stepC[u * ND + d1] = stepT(u, ui, uj, d1, eu);
            if (t < 0) continue;
            const ng = gu + t;
            if (ng < gc[s2]) { gc[s2] = ng; parent[s2] = s; kflag[s2] = 0; heap.push(s2, ng + hW * hfn(v)); }
          }
          continue;
        }
        const turnTab = steepC[u] ? tSteep : tFlat;
        // Spitzkehre im Hang: Richtungswechsel um mehr als kehreDeg in der Zelle, danach mindestens minLegM Spur (Kehrenabstand): ein Sprung
        if (steepC[u]) {
          const kt = kehreTo[d0];
          for (let q = 0; q < kt.length; q++) {
            const d1 = kt[q];
            let t = stepT(u, ui, uj, d1, eu);
            if (t < 0) continue;
            let v = u + dOff[d1], vi = ui + dDx[d1], vj = uj + dDy[d1], ok = true;
            for (let m = 1; m < legSteps[d1]; m++) {
              const t2 = stepT(v, vi, vj, d1, elev[v]);
              if (t2 < 0) { ok = false; break; }
              t += t2; v += dOff[d1]; vi += dDx[d1]; vj += dDy[d1];
            }
            if (!ok) continue;
            const s2 = gentle[v] ? v * ND : v * ND + d1;
            if (closed[s2]) continue;
            const ng = gu + tk.kehreMin + t;
            if (ng < gc[s2]) { gc[s2] = ng; parent[s2] = s; kflag[s2] = 1; heap.push(s2, ng + hW * hfn(v)); }
          }
        }
        // Schritte mit höchstens maxT Richtungsstufen Abweichung
        for (let k = -maxT; k <= maxT; k++) {
          const d1 = (d0 + k + ND) & (ND - 1);
          const vi = ui + dDx[d1], vj = uj + dDy[d1];
          if (vi < 0 || vj < 0 || vi >= W || vj >= H) continue;
          const v = u + dOff[d1], s2 = gentle[v] ? v * ND : v * ND + d1;
          if (closed[s2]) continue;
          let t = stepC[u * ND + d1];
          if (t !== t) t = stepC[u * ND + d1] = stepT(u, ui, uj, d1, eu);
          if (t < 0) continue;
          const ng = gu + t + turnTab[d0 * ND + d1];
          if (ng < gc[s2]) { gc[s2] = ng; parent[s2] = s; kflag[s2] = 0; heap.push(s2, ng + hW * hfn(v)); }
        }
      }
    }
    if (found < 0) throw new Error('Kein Weg gefunden: Gelände zwischen Start und Ziel ist gesperrt oder zu steil.');
    onFrac(1);
    // Zustandspfad zurückverfolgen → Zellmitten; Richtungswechsel über kehreDeg zwischen zwei Zuständen = Spitzkehre in der Zelle davor
    const chain = [];
    for (let s = found; s >= 0; s = parent[s]) chain.push(s);
    chain.reverse();
    const cells = [], kehre = [];
    let prevIdx = -1;
    for (let i = 0; i < chain.length; i++) {
      const c = chain[i] >> 4;
      if (i > 0) {
        const pc = chain[i - 1] >> 4, di = (c % W) - (pc % W), dj = ((c / W) | 0) - ((pc / W) | 0);
        if (kflag[chain[i]]) {   // Kehre + Spur: Sprung über mehrere Zellen (nur Königsrichtungen), Zwischenzellen ergänzen
          const dd = DIRS[chain[i] & 15], n = Math.max(Math.abs(di), Math.abs(dj));
          if (dd[0] * dd[0] + dd[1] * dd[1] <= 2) for (let m = 1; m < n; m++) { cells.push(pc + m * (dd[0] + dd[1] * W)); kehre.push(0); }
        }
        if (kflag[chain[i]]) kehre[prevIdx] = 1;
      }
      cells.push(c); kehre.push(0); prevIdx = cells.length - 1;
    }
    let overSteps = 0;
    for (let i = 1; i < cells.length; i++) {
      const dd = Math.hypot(((cells[i] % W) - (cells[i - 1] % W)), (((cells[i] / W) | 0) - ((cells[i - 1] / W) | 0))) * cellM;
      if (dd > 0 && (elev[cells[i]] - elev[cells[i - 1]]) / dd > gUp * 1.001 + 1e-9) overSteps++;
    }
    const xy = cells.map((n) => [grid.xmin + ((n % W) + 0.5) * cellM, grid.ymin + (((n / W) | 0) + 0.5) * cellM]);
    const [ax, ay] = grid.toXY(a), [bx, by] = grid.toXY(b);
    xy[0] = [ax, ay]; xy[xy.length - 1] = [bx, by];
    kehre[0] = 0; kehre[kehre.length - 1] = 0;
    return { grid, xy, kehre, expanded, cost: gc[found], relaxed, overSteps };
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
  // Glätten je Spurstück zwischen zwei Spitzkehren: die Kehrpunkte bleiben feste Ecken (kein Wegglätten)
  function smoothTrack(xy, kehre, cellM) {
    const cuts = [0];
    for (let i = 1; i < xy.length - 1; i++) if (kehre[i]) cuts.push(i);
    cuts.push(xy.length - 1);
    const out = [], turnIdx = [];
    for (let c = 0; c + 1 < cuts.length; c++) {
      let piece = xy.slice(cuts[c], cuts[c + 1] + 1);
      piece = subdivide(chaikin(douglasPeucker(piece, C().simplifyM)), 2 * cellM);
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
    const sum = segLen.reduce((s, v) => s + v, 0);
    let before = 0, expanded = 0, cells = 0, cellM = 0, relaxed = false, overSteps = 0;
    const line = [], turns = [];
    const report = (f) => { if (typeof onProgress === 'function') onProgress(U.clamp(f, 0, 1)); };
    report(0);
    for (let s = 0; s < segLen.length; s++) {
      const a = points[s], b = points[s + 1], w = segLen[s] / sum, base = before;
      const res = await searchSegment(a, b, signal, (f) => report(base + w * f), track);
      before += w;
      expanded += res.expanded; cells += res.grid.N; cellM = Math.max(cellM, res.grid.cellM); relaxed = relaxed || res.relaxed; overSteps += res.overSteps;
      const sm = smoothTrack(res.xy, res.kehre, res.grid.cellM);
      const { lat0, lon0, kx, ky } = res.grid;
      const seg = sm.xy.map(([x, y]) => ({ lat: U.geo.round5(lat0 + y / ky), lon: U.geo.round5(lon0 + x / kx) }));
      seg[0] = { lat: a.lat, lon: a.lon };
      seg[seg.length - 1] = { lat: b.lat, lon: b.lon };
      const joined = line.length > 0, off = joined ? line.length - 1 : 0;
      if (joined) seg.shift();   // Verbindungspunkt nicht doppeln
      for (const i of sm.turnIdx) { const p = seg[i - (joined ? 1 : 0)]; turns.push({ lat: p.lat, lon: p.lon, i: off + i }); }
      line.push(...seg);
    }
    report(1);
    return { line, turns, relaxed, overSteps, cellM, cells, expanded, ms: Math.round(performance.now() - t0) };
  }

  return { route };
})();
