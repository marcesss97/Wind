/* ══════════════════════════ 46 · Router (günstigste Aufstiegsspur) ══════════════════════════
   A* über ein lokales Geländeraster (Höhe: Terrarium-DEM, Steilheit: Hangneigungskarte swisstopo, Risiko: GRM nach Bulletin).
   Stufe 1 (Routenwahl): isotroper 8-Nachbar-A*, Kosten je Schritt in Minuten (Gehzeit DAV, Steilheit, Risiko); Parameter in CFG.router und CFG.time.
   Risiko je Zelle wie Tour.analyze und GRM-Ebene (Terrain.field, Umkreis Risk.radiusFor(g), Wert an der Zellmitte). Geländeform: Krümmung des DEM
   (Mulde/Rinne teurer, Rücken etwas günstiger, CFG.router.curv*). Rot meiden: zweiter Durchgang mit höherem Rotgewicht (redAvoidMin), angenommen bei
   Mehrzeit ≤ detourMax × vermiedener Anteil Rot. Ergebnis: forced = verbleibende rote Stücke [{i0, i1, lenM, lat, lon, seg, reason, pct, text}]
   (reason start/ziel/punkt: am gesetzten Punkt; keine: keine Umgehung; umweg: Umgehung zu lang), avoided = [{seg, pct, redM0, redM}].
   Stufe 2 (Spuranlage): wo die Stufe-1-Linie im Fenster windowM steiler als maxDeg steigt, wird der Abschnitt (verlängert in die flacheren Stücke) durch
   einen lokalen Hybrid-A* im Korridor um die Stufe-1-Linie neu gelegt: Zustand = (Zelle cellM, Kurs aus headings), Lage stetig, Schritte stepTrackM;
   Kosten = Länge × Neigungsfaktor (Ziel: Spurneigung maxDeg) + Richtungswechsel + Spitzkehren (Strafe nach Steilheit, danach mindestens minLegM gerade)
   + Risiko über dem der Stufe-1-Linie. In GRM-Rot (Stufe-1-Linie ≥ redRunM) keine Kehren: dort bleibt die Stufe-1-Linie (Spur sonst länger im roten Hang).
   Steiler als maxDeg + overDeg Verbleibendes (Rot, Gipfelaufbau, nicht lösbar) meldet overSteps. Opts: track = false → nur Stufe 1; track = {maxDeg, …}.
   Rechnet vollständig im Browser; Kacheln über Terrain (gemeinsamer Cache). Planungshilfe, ersetzt die Beurteilung vor Ort nicht. */
const Router = (() => {
  const EARTH_R = 6371008.8;       // wie U.geo.dist
  const rad = U.geo.rad;
  const RC = CFG.router;            // blockM, maxSpanM, maxUnder30, flatDeg, footSamples, steepK, protectM (Rest über C())
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
  /* Spuranlage (Stufe 2); CFG.router.track und opts.track überschreiben diese Vorgaben.
     maxDeg      Ziel-Spurneigung der Legs (Grad) = atan(Δh / horizontale Strecke). Faustregel der Skitourenpraxis etwa 10–15° (im Auftrag
                 vorgegeben, hier nicht anhand einer Quelle im Einzelnen geprüft); 12° als Mittel.
     corridorM   Halbbreite des Korridors um die Stufe-1-Linie (m); cellM Zelle des feinen Rasters (m); headings Anzahl Kurse; stepTrackM Schrittlänge (m)
     windowM     Fenster, in dem die Steigung der Stufe-1-Linie gemessen wird (m); minRunM kürzere steile Stücke bleiben; mergeM Lücken darunter werden
                 überbrückt; extM Abschnitt so weit in die flacheren Stücke verlängern (Anschluss); goalM Ziel = Lage in diesem Umkreis um das Abschnittsende
     kLow        Zuschlag für Schritte flacher als maxDeg: Länge × (1 + kLow·((tan max − tan s)/tan max)²); kHigh dasselbe für steiler (weich: bis etwa
                 maxDeg + 2° wird eine Steigung eher gerade begangen als mit Kehren); downDeg stärker abwärts verboten; overDeg darüber zählt als overSteps
     bendSmallDeg/bendSmallM, bendMidDeg/bendMidM  Kursänderung je Schritt bis so viele Grad kostet bis so viele m; darüber bis kehreDeg verboten
     kehreDeg    ab diesem Richtungswechsel Spitzkehre; neuer Kurs = Spiegelbild an der Falllinie ± kehreAlt Kurse; Strafe kehreM (m) × (kehreFlat …
                 1 + kehreSteep, nach Steilheit der Zelle zwischen kehreLoDeg und kehreHiDeg); minLegM Mindestlänge nach einer Kehre (m)
     riskMargin  Zellen mit Risiko über dem der Stufe-1-Linie (Maximum im Umkreis riskSpanM) + riskMargin kosten riskK m je m und Risikoeinheit;
                 rote Zellen (Risiko wie die Linie, Umkreis + riskPadM) redAllK m je m und nur, wo die Stufe-1-Linie selbst rot ist (kein neues Rot); Ziel dort maxDeg + redDeg;
                 redRunM rote Stücke der Stufe-1-Linie ab dieser Länge bleiben unverändert (0 = aus)
     minPieceM   Teilstücke für Kehren (zwischen roten Stücken/Abschnittsgrenzen) kürzer als so viele m bleiben Stufe 1; ebenso Ergebnisse mit nur
                 1–2 Kehren und einem Leg unter minPieceLegM (m) oder mit Median der Legs unter minPieceLegM (kein Mini-Zickzack)
     simplifyM   Vereinfachung je Leg (m); outStepM Unterteilung der Spur (m); weight Gewicht der Heuristik (1 = optimal); maxStates Obergrenze der
                 Zustände je Abschnitt (sonst Stufe 1); yieldEvery Takt für Abbruch; searchShare Anteil der Stufe 1 am Fortschritt */
  const TRACK = { maxDeg: 12, corridorM: 60, cellM: 7.5, windowM: 50, minRunM: 40, mergeM: 60, extM: 30, goalM: 10,
    kLow: 1, kHigh: 20, downDeg: 3, overDeg: 2, headings: 64, stepTrackM: 10, bendSmallDeg: 12, bendSmallM: 0.5, bendMidDeg: 23, bendMidM: 6,
    kehreDeg: 90, kehreAlt: 2, kehreM: 30, kehreFlat: 0.6, kehreSteep: 0.5, kehreLoDeg: 20, kehreHiDeg: 40, minLegM: 30,
    riskMargin: 0.1, riskSpanM: 10, riskPadM: 4, riskK: 3, redAllK: 2, redDeg: 10, redRunM: 30, minPieceM: 80, minPieceLegM: 40, simplifyM: 2, outStepM: 10, weight: 1, maxStates: 600000, yieldEvery: 15000, searchShare: 0.85 };

  const midOfClass = [0]; for (const s of CFG.slopeClasses) midOfClass[s.cls] = s.mid;

  const abortErr = () => new Error('Abgebrochen');
  const tick = () => new Promise((r) => setTimeout(r));
  // Dem Browser Zeit geben (Bedienung, Abbruch), aber höchstens alle yieldMs: jedes setTimeout kostet ≥ 4 ms
  let lastYield = 0;
  async function pause(signal) {
    if (signal && signal.aborted) throw abortErr();
    const now = performance.now();
    if (now - lastYield < C().yieldMs) return;
    await tick();
    lastYield = performance.now();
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
    const sxs = Array.from(colLon, (l) => worldX(l, sz)), sys = Array.from(rowLat, (l) => worldY(l, sz));
    const mppS = U.geo.mPerPx(lat0, sz), hw = cellM / 2 / mppS;
    const demTiles = await loadTiles('d', dz, dxMin, dyMin, dxMax, dyMax);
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

    /* Neigung und Exposition (Horn, 3×3 auf dem Zellraster; Rand geklemmt, fehlende Höhe = Mitte) */
    const slope = new Float32Array(N), aspect = new Float32Array(N).fill(NaN);
    for (let j = 0; j < H; j++) {
      const jm = (j > 0 ? j - 1 : 0) * W, j0 = j * W, jp = (j < H - 1 ? j + 1 : H - 1) * W;
      for (let i = 0; i < W; i++) {
        const c = elev[j0 + i];
        if (c !== c) continue;
        const im = i > 0 ? i - 1 : 0, ip = i < W - 1 ? i + 1 : W - 1;
        let a1 = elev[jm + im], a2 = elev[jm + i], a3 = elev[jm + ip], b1 = elev[j0 + im], b3 = elev[j0 + ip], c1 = elev[jp + im], c2 = elev[jp + i], c3 = elev[jp + ip];
        if (a1 !== a1) a1 = c; if (a2 !== a2) a2 = c; if (a3 !== a3) a3 = c; if (b1 !== b1) b1 = c; if (b3 !== b3) b3 = c; if (c1 !== c1) c1 = c; if (c2 !== c2) c2 = c; if (c3 !== c3) c3 = c;
        // j wächst nach Norden (a = Zeile darunter, c = darüber): e = Anstieg nach Osten, n = Anstieg nach Norden
        const e = (a3 + 2 * b3 + c3 - a1 - 2 * b1 - c1) / (8 * cellM);
        const n = (c1 + 2 * c2 + c3 - a1 - 2 * a2 - a3) / (8 * cellM);
        const s = Math.atan(Math.hypot(e, n)) / rad;
        slope[j0 + i] = s;
        if (s >= RC.flatDeg) aspect[j0 + i] = (Math.atan2(-e, -n) / rad + 360) % 360;   // Abfallrichtung = −Gradient, 0 = N
      }
      if ((j & 63) === 63) await pause(signal);
    }

    /* Steilheit nach Hangneigungskarte: grösste Klassenmitte im Fussabdruck der Zelle (aus dem Gelände-Feld, das auch das Risiko rechnet) */
    const F = await Terrain.field({ s: rowLat[0], n: rowLat[H - 1], w: colLon[0], e: colLon[W - 1] }, { extraM: Math.max(C().riskPadM ?? cellM / 2, 10) });
    if (signal && signal.aborted) throw abortErr();
    grid.field = F;
    const steep = new Float32Array(N);
    const stride = Math.max(1, Math.ceil((2 * hw) / RC.footSamples));
    for (let j = 0; j < H; j++) {
      const y0 = Math.floor(sys[j] - hw), y1 = Math.max(y0, Math.ceil(sys[j] + hw) - 1);
      for (let i = 0; i < W; i++) {
        const x0 = Math.floor(sxs[i] - hw), x1 = Math.max(x0, Math.ceil(sxs[i] + hw) - 1);
        const best = F.maxClass(x0, y0, x1, y1, stride), idx = j * W + i;
        steep[idx] = best > 0 ? best : Math.min(slope[idx], RC.maxUnder30);
      }
      if ((j & 31) === 31) await pause(signal);
    }
    grid.elev = elev; grid.slope = slope; grid.aspect = aspect; grid.steep = steep;
    // Höhe an einem metrischen Punkt direkt aus dem DEM (bilinear, wie Terrain), für das feine Raster der Spuranlage
    grid.demZ = (x, y) => {
      const gx = worldX(lon0 + x / kx, dz) - 0.5, gy = worldY(lat0 + y / ky, dz) - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
      return (px(ix, iy) * (1 - fx) + px(ix + 1, iy) * fx) * (1 - fy) + (px(ix, iy + 1) * (1 - fx) + px(ix + 1, iy + 1) * fx) * fy;
    };
    return grid;
  }

  /* ── Risiko je Zelle: dieselbe Rechnung wie Risk.assess auf der Linie und die Kartenebene (Terrain.field) ──
     Gefahrenwert g aus Region, Exposition und Höhe am Punkt (DEM bilinear wie die Linie), Umkreis nach g (Risk.radiusFor), grösstes Fenstermittel
     im Umkreis. Für die Zellen der Suche wird der Umkreis um die halbe Zellbreite vergrössert (riskPadM): die Linie verläuft nicht genau durch die
     Zellmitte; so ist jede Stelle, die die Linie rot färben würde, auch für die Suche rot (Router eher vorsichtiger als die Anzeige).
     grid.riskAt(x, y, extraM) → {r, g} an einem metrischen Punkt (Spuranlage, Prüfung der fertigen Linie). */
  async function riskLayer(grid, signal) {
    const { W, H, N, cellM, elev, colLon, rowLat, kx, ky, lat0, lon0 } = grid;
    let hasBulletin = true;
    try { await Bulletin.load(); } catch (e) { hasBulletin = false; }
    const pad = C().riskPadM != null ? C().riskPadM : cellM / 2, F = grid.field;
    const risk = new Float32Array(N).fill(NaN), gArr = new Float32Array(N).fill(NaN);
    const regionOf = (lat, lon) => Bulletin.regionAt(lat, lon);
    // Gefahrenwert je (Region, Expositionssektor, ganzer Meter): Risk.levelAt hängt nur davon ab
    const lvMemo = new Map();
    const levelG = (region, asp, elev) => {
      let m = lvMemo.get(region);
      if (!m) { m = new Map(); lvMemo.set(region, m); }
      const k = (asp == null ? 8 : Math.round((((asp % 360) + 360) % 360) / 45) % 8) * 100000 + Math.floor(elev);
      let g = m.get(k);
      if (g === undefined) { g = Risk.levelAt(region, asp, elev).g; m.set(k, g); }
      return g;
    };
    const rate = (lat, lon, region, extra) => {
      if (!region) return null;
      const d = F.dem(lat, lon);
      if (d.elev == null) return null;
      const g = levelG(region, d.aspect, d.elev);
      if (g == null) return null;
      const st = Terrain.combine(F.steepAt(lat, lon, Risk.radiusFor(g) + extra), d.slope);
      return { g, r: Risk.grm(st, g).r ?? 0 };
    };
    // Bulletin-Region je Block (blockM), Mitte des Blocks; dieselben Blöcke für Zellen und riskAt
    const bs = Math.max(1, Math.round(RC.blockM / cellM)), bw = Math.ceil(W / bs), bh = Math.ceil(H / bs);
    const regions = new Array(bw * bh);
    const regionB = (bi, bj) => {
      bi = U.clamp(bi, 0, bw - 1); bj = U.clamp(bj, 0, bh - 1);
      const k = bj * bw + bi;
      if (regions[k] === undefined) {
        const ci = Math.min(W - 1, bi * bs + (bs >> 1)), cj = Math.min(H - 1, bj * bs + (bs >> 1));
        regions[k] = regionOf(rowLat[cj], colLon[ci]);
      }
      return regions[k];
    };
    grid.riskAt = (x, y, extra = 0) => {
      if (!hasBulletin) return null;
      const region = regionB(Math.floor((x - grid.xmin) / cellM / bs), Math.floor((y - grid.ymin) / cellM / bs));
      return rate(lat0 + y / ky, lon0 + x / kx, region, extra);
    };
    // Risiko je Zelle erst bei Bedarf (die Suche berührt nur einen Teil des Rasters); NaN = noch offen
    const rk = (idx) => {
      let v = risk[idx];
      if (v !== v) {
        v = 0;
        if (hasBulletin && elev[idx] === elev[idx]) {
          const i = idx % W, j = (idx / W) | 0, q = rate(rowLat[j], colLon[i], regionB((i / bs) | 0, (j / bs) | 0), pad);
          if (q) { v = q.r; gArr[idx] = q.g; }
        }
        risk[idx] = v;
      }
      return v;
    };
    grid.g = gArr;
    return rk;
  }

  /* ── Geländeform je Zelle (Krümmung): c = Mittel über 8 Punkte im Abstand curvRadiusM von (Höhe dort − Höhe hier) / Abstand.
     c > 0: Mulde/Rinne (konkav), c < 0: Rücken/Kuppe (konvex), ebener oder gleichmässig geneigter Hang ≈ 0. ── */
  function curvature(grid) {
    const { W, H, N, cellM, elev } = grid, k = Math.max(1, Math.round(C().curvRadiusM / cellM));
    const off = [[k, 0], [-k, 0], [0, k], [0, -k], [k, k], [k, -k], [-k, k], [-k, -k]];
    const cv = new Float32Array(N);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const z = elev[j * W + i];
      if (z !== z) continue;
      let s = 0, n = 0;
      for (const [di, dj] of off) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
        const v = elev[jj * W + ii];
        if (v !== v) continue;
        s += (v - z) / (Math.hypot(di, dj) * cellM); n++;
      }
      cv[j * W + i] = n >= 6 ? s / n : 0;
    }
    return cv;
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

  /* ── Suche eines Abschnitts ──
     Kosten je Schritt (Minuten): Gehzeit (DAV) × Spurfaktor × Steilheitsfaktor × Geländeform + Risiko (orange/rot nach r) .
     Durchgang 1: rot erlaubt (teuer). Enthält die Linie Rot ausserhalb der roten Stücke an Start/Ziel, sucht Durchgang 2 dieselbe Verbindung mit
     gesperrtem Rot (Suche begrenzt auf (1 + detourMax) × Kosten ohne Rot): gefunden und Gehzeit höchstens (1 + detourMax) × Gehzeit von Durchgang 1
     → Umgehung. Sonst bleibt Durchgang 1, das Rot gilt als unvermeidbar (Grund: keine Umgehung bzw. Umweg zu lang).
     Gesperrt ist Gelände ab blockDeg; um Start/Ziel nur dann nicht, wenn der Punkt selbst so steil ist, und nur im Umkreis protectM.
     Findet Durchgang 1 keinen Weg, rechnet er ohne Sperre (nur Zuschläge). */
  async function searchSegment(a, b, signal, onFrac) {
    const tm = { t: performance.now() }, lap = (k) => { const t = performance.now(); tm[k] = Math.round(t - tm.t); tm.t = t; };
    const grid = await buildGrid(a, b, signal);
    lap('grid'); onFrac(0.06);
    const risk = await riskLayer(grid, signal);
    lap('risk'); onFrac(0.12);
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
    // Geländeform → Faktor auf die Gehzeit: Mulde/Rinne in steilem Gelände teurer, Rücken günstiger (Begründung bei CFG.router.curvK)
    const cv = curvature(grid), form = new Float32Array(N);
    const sm = new Float32Array(N);   // grösste Neigung im 3×3 um die Zelle (Wände einer Rinne)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let m = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < W && jj < H && eff[jj * W + ii] > m) m = eff[jj * W + ii]; }
      sm[j * W + i] = m;
    }
    for (let k = 0; k < N; k++) {
      const c = U.clamp(cv[k] / cfg.curvRef, -1, 1);
      const w = U.clamp((sm[k] - cfg.curvSlopeLo) / (cfg.curvSlopeHi - cfg.curvSlopeLo), 0, 1);
      form[k] = c > 0 ? 1 + cfg.curvK * c * w : 1 + cfg.curvBonus * c;
    }
    const formMin = 1 - cfg.curvBonus;
    const nearIn = (k, ci, cj, m) => Math.hypot((k % W) - ci, ((k / W) | 0) - cj) * cellM <= m;
    const protect = (k, cond) => (cond(start) && nearIn(k, si, sj, RC.protectM)) || (cond(goal) && nearIn(k, gi, gj, RC.protectM));
    const steepBl = (k) => eff[k] >= cfg.blockDeg, isRed = (k) => risk(k) >= 2;
    const dist = [cellM, cellM * Math.SQRT2];
    const total0 = Math.hypot(gi - si, gj - sj) || 1;
    const gc = new Float64Array(N), parent = new Int32Array(N), closed = new Uint8Array(N);
    const hfn = (i, j) => Math.hypot(i - gi, j - gj) * cellM * rate * formMin;
    let expanded = 0;
    // Schritt u → v (Richtung k): [Kosten, Gehzeit DAV, Strecke in Rot (m)]; redW = Zuschlag Rot (min je 100 m) des laufenden Durchgangs
    let redW = cfg.redMin;
    const stepCost = (u, v, k, out) => {
      const d = dist[k & 1 ? 1 : 0], dh = elev[v] - elev[u];
      const tH = d * rate;
      let t, walk;
      if (dh >= 0) { const tV = dh * vRate; walk = t = Math.max(tH, tV) + Math.min(tH, tV) / 2; }
      else walk = t = tH - dh * cfg.downMin;
      const grade = Math.abs(dh) / d;
      if (grade > cfg.trackMax) t *= 1 + cfg.kink * (grade - cfg.trackMax) ** 2;
      const ev = eff[v];
      if (ev > cfg.steepDeg) { t *= (1 + RC.steepK * (ev - cfg.steepDeg) / 10) ** 2; t += cfg.steepMin * d / 100; }
      t *= form[v];
      const r = Math.min(risk(v), cfg.riskCap);
      let red = 0;
      if (r > cfg.riskFree) t += cfg.riskMin * (r - cfg.riskFree) ** 2 * d / 100;
      if (r >= 2) { red = d; t += redW * d / 100; }
      out[0] = t; out[1] = walk; out[2] = red;
    };
    const sc = [0, 0, 0];
    // A* mit Sperre blocked; bound: Knoten mit f über bound werden nicht weiter verfolgt (→ pruned)
    async function astar(blocked, bound, f0, f1, extra = null) {
      gc.fill(Infinity); parent.fill(-1); closed.fill(0);
      const heap = makeHeap(N);
      let minRem = total0, pruned = false, it = 0;
      gc[start] = 0; heap.set(start, hfn(si, sj));
      while (heap.size > 0) {
        const u = heap.pop();
        closed[u] = 1;
        if (u === goal) return { found: true, pruned };
        expanded++; it++;
        const ui = u % W, uj = (u / W) | 0;
        const rem = Math.hypot(ui - gi, uj - gj);
        if (rem < minRem) minRem = rem;
        if (it % cfg.yieldEvery === 0) { onFrac(f0 + (f1 - f0) * (1 - minRem / total0)); await pause(signal); }
        const gu = gc[u];
        for (let k = 0; k < DX.length; k++) {
          const vi = ui + DX[k], vj = uj + DY[k];
          if (vi < 0 || vj < 0 || vi >= W || vj >= H) continue;
          const v = vj * W + vi;
          if (closed[v] || (v !== goal && (blocked[v] || (extra && extra(v))))) continue;
          stepCost(u, v, k, sc);
          const ng = gu + sc[0], fv = ng + hfn(vi, vj);
          if (fv > bound) { pruned = true; continue; }
          if (ng < gc[v]) { gc[v] = ng; parent[v] = u; heap.set(v, fv); }
        }
      }
      return { found: false, pruned };
    }
    const trace = () => { const cells = []; for (let n = goal; n >= 0; n = parent[n]) { cells.push(n); if (n === start) break; } return cells.reverse(); };
    const sums = (cells) => {   // Kosten, Gehzeit, Strecke in Rot entlang des Pfads
      let c = 0, w = 0, r = 0;
      for (let q = 1; q < cells.length; q++) {
        const u = cells[q - 1], v = cells[q], di = (v % W) - (u % W), dj = ((v / W) | 0) - ((u / W) | 0);
        stepCost(u, v, di && dj ? 1 : 0, sc); c += sc[0]; w += sc[1]; r += sc[2];
      }
      return { c, w, r };
    };
    const base = new Uint8Array(N);
    for (let k = 0; k < N; k++) if (elev[k] !== elev[k] || (steepBl(k) && !protect(k, steepBl))) base[k] = 1;
    const share = cfg.detourMax;
    lap('prep');
    let res = await astar(base, Infinity, 0.12, 0.7), mode = 'block';
    if (!res.found) {   // Rückfall: ohne Sperre, nur Zuschläge
      const open = new Uint8Array(N);
      for (let k = 0; k < N; k++) if (elev[k] !== elev[k]) open[k] = 1;
      res = await astar(open, Infinity, 0.12, 0.7); mode = 'open';
    }
    if (!res.found) throw new Error('Kein Weg gefunden: Gelände zwischen Start und Ziel ist gesperrt oder zu steil.');
    let cells = trace();
    lap('search');
    // rote Stücke des Pfads: an Start/Ziel anliegende (unvermeidbar, sobald der Punkt rot ist) und übrige
    // Rot ausserhalb des Umkreises protectM + Zellbreite um Start/Ziel: lohnt eine Suche nach weniger Rot (auch ein langes rotes Stück vor dem Ziel)
    const endM = RC.protectM + cellM;
    const midRed = cells.some((k) => isRed(k) && !nearIn(k, si, sj, endM) && !nearIn(k, gi, gj, endM));
    /* Rot meiden: Durchgang 2 mit hohem Zuschlag für Rot (redAvoidMin) sucht die Linie mit möglichst wenig Rot. Sie gilt, wenn sie weniger Rot hat
       und die Mehrzeit (Gehzeit) höchstens detourMax × (vermiedener Anteil Rot) beträgt: ganz ohne Rot bis +detourMax (z. B. +50 %), halb so viel
       Rot bis +detourMax/2 usw. So wird Rot umgangen, wenn es mit vertretbarem Umweg geht, aber kein grosser Umweg für wenig weniger Rot gemacht. */
    let avoid = null;   // {reason: 'umgangen'|'umweg'|'keine', pct, redM0, redM}
    if (midRed) {
      const s1 = sums(cells), open = mode === 'block' ? base : Uint8Array.from(elev, (z) => (z !== z ? 1 : 0)), steps = cfg.redAvoidMin;
      avoid = { reason: 'keine', pct: null, redM0: Math.round(s1.r), redM: Math.round(s1.r) };
      for (let st = 0; st < steps.length; st++) {   // erst stark (möglichst wenig Rot), dann schwächer (Zwischenlösung)
        redW = steps[st];
        const b2 = sums(cells).c * (1 + 1e-9);   // Linie 1 ist ein zulässiger Weg: die beste liegt nicht darüber
        const r2 = await astar(open, b2, 0.7 + (0.25 * st) / steps.length, 0.7 + (0.25 * (st + 1)) / steps.length);
        redW = cfg.redMin;
        if (!r2.found) continue;
        const c2 = trace(), s2 = sums(c2), gain = (s1.r - s2.r) / s1.r, pct = Math.round((s2.w / s1.w - 1) * 100);
        if (gain <= 0.02) break;   // auch stark gewichtet kaum weniger Rot: unvermeidbar
        let q0 = 0, q1 = c2.length - 1;
        while (q0 <= q1 && isRed(c2[q0])) q0++;
        while (q1 >= q0 && isRed(c2[q1])) q1--;
        let mid2 = false;
        for (let q = q0; q <= q1 && !mid2; q++) mid2 = isRed(c2[q]);
        if (s2.w <= s1.w * (1 + share * gain)) { cells = c2; avoid = { reason: mid2 ? 'keine' : 'umgangen', pct, redM0: Math.round(s1.r), redM: Math.round(s2.r) }; break; }
        if (avoid.reason === 'keine') avoid = { reason: 'umweg', pct, redM0: Math.round(s1.r), redM: Math.round(s1.r) };
      }
    }
    lap('avoid'); delete tm.t;
    onFrac(1);
    // Pfad → metrische Koordinaten (Zellmitten)
    const xy = cells.map((n) => [grid.xmin + ((n % W) + 0.5) * cellM, grid.ymin + (((n / W) | 0) + 0.5) * cellM]);
    const [ax, ay] = grid.toXY(a), [bx, by] = grid.toXY(b);
    xy[0] = [ax, ay]; xy[xy.length - 1] = [bx, by];
    return { grid, xy, eff, risk, expanded, avoid, tm };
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
  async function layTrack(grid, eff, risk, base, tk, signal) {
    const { W, H, cellM, xmin, ymin, demZ } = grid;
    const cfg = C(), f = tk.cellM, R = tk.corridorM, lim = Math.tan(tk.maxDeg * rad);
    const tDown = -Math.tan(tk.downDeg * rad), tOver = Math.tan((tk.maxDeg + tk.overDeg) * rad);
    const coarse = (x, y) => {
      const i = Math.floor((x - xmin) / cellM), j = Math.floor((y - ymin) / cellM);
      return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
    };
    const P0 = base[0], P1 = base[base.length - 1];
    const nearEnds = (x, y) => Math.hypot(x - P0[0], y - P0[1]) <= RC.protectM || Math.hypot(x - P1[0], y - P1[1]) <= RC.protectM;

    // Stufe-1-Linie in Abständen f, Höhe aus dem DEM
    const X = [P0[0]], Y = [P0[1]];
    let carry = 0;
    for (let i = 1; i < base.length; i++) {
      const [x0, y0] = base[i - 1], [x1, y1] = base[i], L = Math.hypot(x1 - x0, y1 - y0);
      let s = f - carry;
      for (; s <= L; s += f) { X.push(x0 + ((x1 - x0) * s) / L); Y.push(y0 + ((y1 - y0) * s) / L); }
      carry = L - (s - f);
    }
    if (Math.hypot(X[X.length - 1] - P1[0], Y[Y.length - 1] - P1[1]) > 0.5) { X.push(P1[0]); Y.push(P1[1]); }
    const n = X.length, Z = new Float64Array(n);
    for (let i = 0; i < n; i++) { const z = demZ(X[i], Y[i]); Z[i] = z === z ? z : i ? Z[i - 1] : 0; }
    if (n < 3) return { pts: X.map((x, i) => [x, Y[i]]), kehre: new Array(n).fill(0), overM: 0, sections: 0, states: 0, its: 0 };
    // Risiko der Stufe-1-Linie je Stelle (Maximum im Umkreis riskSpanM)
    const rb = new Float32Array(n), rref = new Float32Array(n), rs = Math.max(0, Math.round(tk.riskSpanM / f));
    for (let i = 0; i < n; i++) { const v = grid.riskAt(X[i], Y[i]); rb[i] = v ? v.r : 0; }   // wie die Linie bewertet wird (ohne Zuschlag)
    for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.max(0, i - rs); k <= Math.min(n - 1, i + rs); k++) if (rb[k] > m) m = rb[k]; rref[i] = m; }

    // steile Abschnitte: Steigung im Fenster windowM über maxDeg; zusammenfassen, in die flacheren Stücke verlängern
    const hw = Math.max(1, Math.round(tk.windowM / f / 2)), steep = new Uint8Array(n), wg = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - hw), i1 = Math.min(n - 1, i + hw);
      wg[i] = i1 > i0 ? (Z[i1] - Z[i0]) / ((i1 - i0) * f) : 0;
      if (wg[i] > lim) steep[i] = 1;
    }
    let runs = [];
    for (let i = 0; i < n; i++) if (steep[i]) {
      let j = i;
      while (j + 1 < n && steep[j + 1]) j++;
      if (runs.length && (i - runs[runs.length - 1][1]) * f < tk.mergeM) runs[runs.length - 1][1] = j; else runs.push([i, j]);
      i = j;
    }
    runs = runs.filter(([a, b]) => (b - a) * f >= tk.minRunM && Z[b] - Z[a] > 3);
    const ext = Math.round(tk.extM / f), secs = [];
    for (const [a0, b0] of runs) {
      const a = Math.max(0, a0 - ext), b = Math.min(n - 1, b0 + ext);
      if (secs.length && a <= secs[secs.length - 1][1]) secs[secs.length - 1][1] = b; else secs.push([a, b]);
    }
    // In GRM-Rot (Stufe-1-Linie auf mindestens redRunM) keine Kehren: die Stufe-1-Linie bleibt, damit die Spur dort nicht länger liegt
    const keep = new Uint8Array(n);
    if (tk.redRunM > 0) for (let i = 0; i < n; i++) if (rb[i] >= 2) {
      let j = i;
      while (j + 1 < n && rb[j + 1] >= 2) j++;
      if ((j - i) * f >= tk.redRunM) keep.fill(1, i, j + 1);
      i = j;
    }
    const parts = [];
    let keptOverM = 0;
    for (const [a, b] of secs) {
      let s0 = a;
      for (let k = a; k <= b + 1; k++) {
        if (k <= b && !keep[k]) continue;
        const e0 = Math.min(k, b);
        if ((e0 - s0) * f >= tk.minPieceM && Z[e0] - Z[s0] > 3) parts.push([s0, e0]);
        else for (let q = s0; q < e0; q++) if (wg[q] > tOver) keptOverM += f;   // zu kurz für ruhige Kehren: Stufe 1
        while (k <= b && keep[k]) { if (wg[k] > tOver) keptOverM += f; k++; }
        s0 = k;
      }
    }

    // Kosten je m nach Spurneigung t = Δh / Strecke; hk = kleinster Wert von Kosten/Δh (zulässige Heuristik)
    const fcost = (t) => (t < tDown ? Infinity : t <= lim ? 1 + tk.kLow * ((lim - t) / lim) ** 2 : 1 + tk.kHigh * ((t - lim) / lim) ** 2);
    // in roten Zellen (GRM) steiler (Ziel maxDeg + redDeg), damit die Spur dort nicht länger als nötig liegt
    const limR = Math.tan((tk.maxDeg + tk.redDeg) * rad);
    const fcostR = (t) => (t < tDown ? Infinity : t <= limR ? 1 + tk.kLow * ((limR - t) / limR) ** 2 : 1 + tk.kHigh * ((t - limR) / limR) ** 2);
    let hk = Infinity;
    for (let t = lim / 50; t < 4; t += lim / 50) hk = Math.min(hk, fcost(t) / t, (fcostR(t) + tk.redAllK) / t);
    // Richtungen (NH Kurse) und Wechsel: ≥ 0 Kosten (m) je Unterschied in Kursschritten, −1 verboten, −2 Spitzkehre
    const NH = tk.headings, dA = 360 / NH, CS = new Float64Array(NH), SN = new Float64Array(NH);
    for (let h = 0; h < NH; h++) { CS[h] = Math.cos((h * 2 * Math.PI) / NH); SN[h] = Math.sin((h * 2 * Math.PI) / NH); }
    const bendBy = new Float32Array(NH / 2 + 1);
    for (let k = 0; k <= NH / 2; k++) {
      const da = k * dA;
      bendBy[k] = k === 0 ? 0 : da <= tk.bendSmallDeg ? tk.bendSmallM * (da / tk.bendSmallDeg) : da <= tk.bendMidDeg ? tk.bendMidM * (da / tk.bendMidDeg) : da >= tk.kehreDeg ? -2 : -1;
    }
    const kMin = Math.ceil(tk.kehreDeg / dA), kehreAlt = tk.kehreAlt;   // Kurs nach der Kehre: Spiegelbild an der Falllinie ± kehreAlt Kursschritte
    const nSmall = Math.floor(tk.bendMidDeg / dA), sl = tk.stepTrackM, nk = Math.max(1, Math.ceil(tk.minLegM / sl));
    const SX = CS.map((v) => v * sl), SY = SN.map((v) => v * sl);
    const tInv = 1000, nTab = Math.ceil((2 - tDown) * tInv), FN = new Float32Array(nTab), FR = new Float32Array(nTab);
    for (let i = 0; i < nTab; i++) { const t = tDown + i / tInv; FN[i] = fcost(t); FR[i] = fcostR(t); }

    // ein Abschnitt a..b → {pts, kehre, overM} oder null (nicht lösbar); Hybrid-A*: Zustand (Zelle, Kurs), Lage stetig
    async function solve(a, b) {
      await pause(signal);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = a; k <= b; k++) { x0 = Math.min(x0, X[k]); x1 = Math.max(x1, X[k]); y0 = Math.min(y0, Y[k]); y1 = Math.max(y1, Y[k]); }
      x0 -= R + 2 * f; y0 -= R + 2 * f; x1 += R + 2 * f; y1 += R + 2 * f;
      const W2 = Math.ceil((x1 - x0) / f), H2 = Math.ceil((y1 - y0) / f), N2 = W2 * H2;
      // Korridor: Zellen näher als R an der Stufe-1-Linie, deren nächste Stelle zum Abschnitt gehört
      const dmin = new Float32Array(N2).fill(Infinity), near = new Int32Array(N2).fill(-1), rc = Math.ceil(R / f) + 1, Rz = (R + 2 * f) ** 2;
      for (let k = 0; k < n; k++) {
        if (X[k] < x0 - R || X[k] > x1 + R || Y[k] < y0 - R || Y[k] > y1 + R) continue;
        const ci = Math.floor((X[k] - x0) / f), cj = Math.floor((Y[k] - y0) / f);
        for (let j = Math.max(0, cj - rc); j <= Math.min(H2 - 1, cj + rc); j++) {
          const dy = y0 + (j + 0.5) * f - Y[k];
          for (let i = Math.max(0, ci - rc); i <= Math.min(W2 - 1, ci + rc); i++) {
            const dx = x0 + (i + 0.5) * f - X[k], d2 = dx * dx + dy * dy, q = j * W2 + i;
            if (d2 < dmin[q]) { dmin[q] = d2; near[q] = k; }
          }
        }
      }
      const qOf = (x, y) => {
        const i = Math.floor((x - x0) / f), j = Math.floor((y - y0) / f);
        return i < 0 || j < 0 || i >= W2 || j >= H2 ? -1 : j * W2 + i;
      };
      const e2 = Math.round(R / f), R2 = R * R, q0 = qOf(X[a], Y[a]);
      const cid = new Int32Array(N2).fill(-1), zF = new Float32Array(N2).fill(NaN);
      const ex = new Float32Array(N2), red = new Int8Array(N2).fill(-1), kc = new Float32Array(N2);
      // Risiko einer Zelle erst bei Bedarf (wie die Linie bewertet, Umkreis + riskPadM): red 0 = nicht rot, 1 = rot (auch die Stufe-1-Linie dort),
      // 2 = rot, wo die Stufe-1-Linie nicht rot ist → gesperrt (kein neues Rot)
      const prep = (q) => {
        const cx = x0 + ((q % W2) + 0.5) * f, cy = y0 + (((q / W2) | 0) + 0.5) * f;
        const rv = grid.riskAt(cx, cy, tk.riskPadM), r = rv ? rv.r : 0, ref = rref[near[q]], over = r - ref - tk.riskMargin;
        ex[q] = (over > 0 ? tk.riskK * over : 0) + (r >= 2 ? tk.redAllK : 0);
        return (red[q] = r < 2 ? 0 : ref < 2 && q !== q0 ? 2 : 1);
      };
      let nC = 0;
      for (let q = 0; q < N2; q++) {
        if (dmin[q] > Rz) continue;
        const cx = x0 + ((q % W2) + 0.5) * f, cy = y0 + (((q / W2) | 0) + 0.5) * f, c = coarse(cx, cy);
        const z = demZ(cx, cy);
        zF[q] = z === z ? z : Z[near[q]];
        if (dmin[q] > R2 || near[q] < a - e2 || near[q] > b + e2 || c < 0) continue;
        if (eff[c] >= cfg.blockDeg && !nearEnds(cx, cy) && q !== q0) continue;
        cid[q] = nC++;
        const t = U.clamp((eff[c] - tk.kehreLoDeg) / (tk.kehreHiDeg - tk.kehreLoDeg), 0, 1);
        kc[q] = tk.kehreM * (tk.kehreFlat + (1 + tk.kehreSteep - tk.kehreFlat) * t);
      }
      const S = nC * NH;
      if (q0 < 0 || cid[q0] < 0 || S > tk.maxStates) return null;
      // Höhe an stetiger Lage (bilinear über die Zellmitten)
      const zAt = (x, y) => {
        const fx = (x - x0) / f - 0.5, fy = (y - y0) / f - 0.5, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, q = j * W2 + i;
        const v = (zF[q] * (1 - tx) + zF[q + 1] * tx) * (1 - ty) + (zF[q + W2] * (1 - tx) + zF[q + W2 + 1] * tx) * ty;
        return v === v ? v : zF[qOf(x, y)];
      };
      const Ex = X[b], Ey = Y[b], zE = Z[b], g2 = tk.goalM * tk.goalM;
      const hw8 = tk.weight, hf = (x, y, z) => { const dx = x - Ex, dy = y - Ey, d = Math.sqrt(dx * dx + dy * dy), v = (zE - z) * hk; return hw8 * (d > v ? d : v); };
      const g = new Float64Array(S).fill(Infinity), par = new Int32Array(S).fill(-1), kind = new Uint8Array(S), closed = new Uint8Array(S);
      const px = new Float32Array(S), py = new Float32Array(S), pz = new Float32Array(S);
      const heap = makeHeap(S), c0 = cid[q0], zS = zAt(X[a], Y[a]);
      for (let h = 0; h < NH; h++) { const s = c0 * NH + h; g[s] = 0; px[s] = X[a]; py[s] = Y[a]; pz[s] = zS; heap.set(s, hf(X[a], Y[a], zS)); }
      // Kosten je m nach Spurneigung als Tabelle (t in Schritten tStep ab tDown)
      // ein Schritt sl von (x, y, z) mit Kurs h → Kosten (m), neue Lage in nx/ny/nz/nq; −1 = nicht möglich
      let nx = 0, ny = 0, nz = 0, nq = -1;
      const step = (x, y, z, h) => {
        const xe = x + SX[h], ye = y + SY[h];
        let fx = (xe - x0) / f, fy = (ye - y0) / f;
        if (fx < 0 || fy < 0 || fx >= W2 || fy >= H2) return -1;
        const q = (fy | 0) * W2 + (fx | 0);
        if (cid[q] < 0) return -1;
        const rq = red[q] < 0 ? prep(q) : red[q];
        if (rq === 2) return -1;
        const qm = (((y + 0.5 * SY[h] - y0) / f) | 0) * W2 + (((x + 0.5 * SX[h] - x0) / f) | 0);
        if (cid[qm] < 0) return -1;
        fx -= 0.5; fy -= 0.5;
        const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, r = j * W2 + i;
        let ze = (zF[r] * (1 - tx) + zF[r + 1] * tx) * (1 - ty) + (zF[r + W2] * (1 - tx) + zF[r + W2 + 1] * tx) * ty;
        if (ze !== ze) ze = zF[q];
        const ti = Math.round(((ze - z) / sl - tDown) * tInv);
        if (ti < 0) return -1;
        const tab = rq ? FR : FN, fc = ti < nTab ? tab[ti] : tab[nTab - 1] + (ti - nTab + 1) * (tab[nTab - 1] - tab[nTab - 2]);
        nx = xe; ny = ye; nz = ze; nq = q;
        return sl * (fc + ex[q]);
      };
      // Bergwärts-Richtung je Zelle (für die Kehre), bei Bedarf berechnet
      const upA = new Float32Array(N2).fill(NaN);
      const upAt = (q) => {
        let v = upA[q];
        if (v !== v) {
          const x = x0 + ((q % W2) + 0.5) * f, y = y0 + (((q / W2) | 0) + 0.5) * f;
          v = upA[q] = Math.atan2(zAt(x, y + f) - zAt(x, y - f), zAt(x + f, y) - zAt(x - f, y));
        }
        return v;
      };
      let found = -1, it = 0;
      const relax = (s, ng, h, k) => {
        const v = cid[nq] * NH + h;
        if (closed[v] || ng >= g[v]) return;
        g[v] = ng; par[v] = s; kind[v] = k; px[v] = nx; py[v] = ny; pz[v] = nz;
        heap.set(v, ng + hf(nx, ny, nz));
      };
      while (heap.size > 0) {
        const s = heap.pop();
        closed[s] = 1;
        const h = s % NH, x = px[s], y = py[s], z = pz[s];
        const de2 = (x - Ex) * (x - Ex) + (y - Ey) * (y - Ey);
        if (de2 <= g2 && (de2 < 1 || zE - z <= lim * Math.sqrt(de2))) { found = s; break; }   // Ziel: nahe am Abschnittsende, Anschluss nicht steiler als maxDeg
        if (++it % tk.yieldEvery === 0) await pause(signal);
        const gs = g[s];
        for (let k = -nSmall; k <= nSmall; k++) {
          const e = (h + k + NH) % NH, c = step(x, y, z, e);
          if (c >= 0) relax(s, gs + bendBy[Math.abs(k)] + c, e, 0);
        }
        // Spitzkehre an (x, y): neuer Kurs ≈ Spiegelbild des alten an der Falllinie, danach mindestens minLegM geradeaus
        const kq = qOf(x, y), kcost = kc[kq];
        const hm = Math.round((2 * upAt(kq) * NH) / (2 * Math.PI)) - h;
        for (let k = -kehreAlt; k <= kehreAlt; k += 2) {
          const e = (((hm + k) % NH) + NH) % NH;
          let dd = Math.abs(e - h); if (dd > NH / 2) dd = NH - dd;
          if (dd < kMin) continue;
          let cx = x, cy = y, cz = z, cost = kcost, ok = true;
          for (let m = 0; m < nk; m++) { const c = step(cx, cy, cz, e); if (c < 0) { ok = false; break; } cost += c; cx = nx; cy = ny; cz = nz; }
          if (ok) relax(s, gs + cost, e, 1);
        }
      }
      if (found < 0) return null;
      const chain = [];
      for (let s = found; s >= 0; s = par[s]) chain.push(s);
      chain.reverse();
      const pts = [], kehre = [];
      let overM = 0;
      for (let k = 0; k < chain.length; k++) {
        const s = chain[k];
        if (kind[s] === 1 && k > 0) kehre[kehre.length - 1] = 1;
        pts.push([px[s], py[s]]); kehre.push(0);
        if (k > 0) {
          const p = chain[k - 1], L = Math.hypot(px[s] - px[p], py[s] - py[p]);
          if (L > 0 && (pz[s] - pz[p]) / L > tOver) overM += L;
        }
      }
      pts[0] = [X[a], Y[a]]; kehre[0] = 0;
      pts.push([Ex, Ey]); kehre.push(0);
      return { pts, kehre, overM, states: S, it };
    }

    const pts = [], kehre = [];
    let overM = keptOverM, i = 0, states = 0, its = 0;
    for (const [a, b] of parts) {
      for (; i < a; i++) { pts.push([X[i], Y[i]]); kehre.push(0); }
      let r = await solve(a, b);
      if (r) {   // nur 1–2 Kehren mit kurzen Legs oder überwiegend kurze Legs: unruhiges Mini-Zickzack, Stufe 1 bleibt
        const legs = [];
        let last = r.pts[0], len = 0;
        for (let k = 1; k < r.pts.length; k++) {
          len += Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1]);
          if (r.kehre[k] || k === r.pts.length - 1) { legs.push(len); len = 0; }
        }
        const nK = legs.length - 1, sorted = legs.slice().sort((p, q) => p - q);
        if (nK > 0 && ((nK <= 2 && sorted[0] < tk.minPieceLegM) || sorted[sorted.length >> 1] < tk.minPieceLegM)) r = null;
      }
      if (r) {
        pts.push(...r.pts); kehre.push(...r.kehre); overM += r.overM; states = Math.max(states, r.states); its += r.it;
      } else {   // nicht lösbar oder unruhig: Stufe-1-Linie bleibt, zu steile Stellen zählen als Ausnahme
        for (let k = a; k <= b; k++) { pts.push([X[k], Y[k]]); kehre.push(0); if (k < b && wg[k] > tOver) overM += f; }
      }
      i = b + 1;
    }
    for (; i < n; i++) { pts.push([X[i], Y[i]]); kehre.push(0); }
    kehre[0] = 0; kehre[kehre.length - 1] = 0;
    return { pts, kehre, overM, sections: parts.length, states, its };
  }

  // Glätten je Spurstück zwischen zwei Kehren (Kehrpunkte bleiben feste Ecken), Unterteilung ≤ outStepM
  function finishTrack(xy, kehre, tk) {
    const cuts = [0];
    for (let i = 1; i < xy.length - 1; i++) if (kehre[i]) cuts.push(i);
    cuts.push(xy.length - 1);
    const out = [], turnIdx = [];
    for (let c = 0; c + 1 < cuts.length; c++) {
      const piece = subdivide(douglasPeucker(xy.slice(cuts[c], cuts[c + 1] + 1), tk.simplifyM), tk.outStepM);
      if (c > 0) piece.shift();
      out.push(...piece);
      if (c + 2 < cuts.length) turnIdx.push(out.length - 1);
    }
    return { xy: out, turnIdx };
  }

  /* Rote Stücke einer fertigen Abschnittslinie: Risiko an jedem Punkt und alle ≤ 10 m dazwischen (riskAt ohne Zuschlag = Bewertung der Linie);
     Punkt i gilt als rot, wenn die Strecke i → i+1 eine rote Stelle hat. → [{i0, i1, d0, d1, dEnd}] (Indizes in seg, Strecke in m) */
  function redRuns(res, seg, a, b) {
    const { grid } = res, xy = seg.map((p) => grid.toXY(p)), n = xy.length, red = new Uint8Array(n), d = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (i) d[i] = d[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]);
      const j = Math.min(n - 1, i + 1), L = Math.hypot(xy[j][0] - xy[i][0], xy[j][1] - xy[i][1]), k = Math.max(1, Math.ceil(L / 10));
      for (let q = 0; q < (j > i ? k : 1) && !red[i]; q++) {
        const v = grid.riskAt(xy[i][0] + ((xy[j][0] - xy[i][0]) * q) / k, xy[i][1] + ((xy[j][1] - xy[i][1]) * q) / k);
        if (v && v.r >= 2) red[i] = 1;
      }
    }
    const runs = [];
    for (let i = 0; i < n; i++) if (red[i]) {
      let j = i;
      while (j + 1 < n && red[j + 1]) j++;
      runs.push({ i0: i, i1: Math.min(n - 1, j + 1), d0: d[i], d1: d[Math.min(n - 1, j + 1)], dEnd: d[n - 1] });
      i = j;
    }
    return runs;
  }
  // Begründung eines unvermeidbaren roten Stücks (Anzeige)
  const FORCED_TEXT = {
    start: () => 'Start liegt in rotem Gelände', ziel: () => 'Ziel liegt in rotem Gelände', punkt: () => 'Wegpunkt liegt in rotem Gelände',
    keine: () => 'Keine Umgehung ohne Rot gefunden',
    umweg: (pct) => `Umgehung ohne Rot über +${Math.round(C().detourMax * 100)} % Zeit${pct != null ? ` (+${pct} %)` : ''}`,
  };

  /* ── Öffentliche Schnittstelle ──
     route(points, {onProgress, signal, track}) → {line, turns, base, forced: [{i0, i1 (Indizes in line), lenM, lat, lon, seg, reason
     ('start'|'ziel'|'punkt'|'keine'|'umweg'), pct, text}], avoided: [{seg, pct}] (Abschnitte, in denen Rot umgangen wurde, Mehrzeit in %), …} */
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
    let before = 0, expanded = 0, cells = 0, cellM = 0, trackMs = 0, overM = 0, states = 0, its = 0;
    const parts = {};   // Rechenzeit je Schritt (ms, Summe der Abschnitte)
    const line = [], base = [], turns = [], forced = [], avoided = [];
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
      const fs = track !== false ? tk.searchShare : 1;   // Anteil der Stufe 1 am Fortschritt des Abschnitts
      const res = await searchSegment(a, b, signal, (f) => report(bs + w * fs * f));
      before += w;
      for (const k in res.tm) parts[k] = (parts[k] || 0) + res.tm[k];
      expanded += res.expanded; cells += res.grid.N; cellM = Math.max(cellM, res.grid.cellM);
      const bxy = chaikin(douglasPeucker(res.xy, C().simplifyM));
      const bseg = toLL(res, subdivide(bxy, 2 * res.grid.cellM), a, b);
      let seg = bseg, tIdx = [];
      if (track !== false && bxy.length > 1) {
        const t1 = performance.now();
        const lt = await layTrack(res.grid, res.eff, res.risk, bxy, tk, signal);
        const fin = finishTrack(lt.pts, lt.kehre, tk);
        seg = toLL(res, fin.xy, a, b); tIdx = fin.turnIdx; overM += lt.overM; states = Math.max(states, lt.states); its += lt.its;
        trackMs += performance.now() - t1;
        report(bs + w);
      }
      const joined = line.length > 0, off = joined ? line.length - 1 : 0;
      // rote Stücke der fertigen Linie (Risiko wie Tour.analyze, Prüfung alle ≤ 10 m) → forced mit Grund
      for (const run of redRuns(res, seg, a, b)) {
        const atStart = run.d0 <= RC.protectM + res.grid.cellM, atEnd = run.dEnd - run.d1 <= RC.protectM + res.grid.cellM;
        const reason = atStart ? (s === 0 ? 'start' : 'punkt') : atEnd ? (s === segLen.length - 1 ? 'ziel' : 'punkt') : res.avoid && res.avoid.reason === 'umweg' ? 'umweg' : 'keine';
        const pct = reason === 'umweg' && res.avoid ? res.avoid.pct : null;
        const i0 = off + run.i0, i1 = off + run.i1, m = seg[(run.i0 + run.i1) >> 1];
        forced.push({ i0, i1, lenM: Math.round(run.d1 - run.d0), lat: m.lat, lon: m.lon, seg: s, reason, pct, text: FORCED_TEXT[reason](pct) });
      }
      if (res.avoid && res.avoid.redM < res.avoid.redM0) avoided.push({ seg: s, pct: res.avoid.pct, redM0: res.avoid.redM0, redM: res.avoid.redM });
      if (joined) { seg.shift(); bseg.shift(); }
      for (const i of tIdx) { const p = seg[i - (joined ? 1 : 0)]; turns.push({ lat: p.lat, lon: p.lon, i: off + i }); }
      line.push(...seg); base.push(...bseg);
    }
    report(1);
    return { line, turns, base, forced, avoided, overSteps: Math.round(overM / cellM), cellM, cells, expanded, trackMs: Math.round(trackMs), trackStates: states, trackExpanded: its, parts, ms: Math.round(performance.now() - t0) };
  }

  return { route };
})();
