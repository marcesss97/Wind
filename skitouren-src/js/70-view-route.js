/* ══════════════════════════ 70 · Ansicht «Route planen» (Sheet-Seite) ══════════════════════════
   Eigener Routenplaner: optimierte Route (Router, 46) gegen die SAC-Route (bzw. importierte/gespeicherte Linie) vergleichen.
   · show({id})      SAC-Route aus Search.result(id): Start = erster Punkt, Ziel = Gipfel (höchster Punkt); rechnet sofort Router.route.
   · show({mode:'draw'})   freier Planer: Start und Ziel auf der Karte antippen (oder Suche / Standort), dann optimieren.
   · show({mode:'import'}) Linie aus 'route:import' {name, line} (GPX der Startseite); show({saved}) gespeicherte Tour (U.store 'plan.saved').
   Wegpunkte: «Wegpunkt setzen», nächster Kartenklick fügt ihn in den nächstliegenden Abschnitt ein; ziehbar, lange drücken/Rechtsklick
   (oder «Entfernen» in der Liste) löscht. Je Abschnitt (zwei aufeinanderfolgende Punkte) wird das Router-Ergebnis gemerkt; nach einer
   Änderung werden nur die betroffenen Abschnitte neu gerechnet (gedrosselt). Beide Linien werden mit Tour.analyze ausgewertet.
   «Übernehmen» → U.bus 'plan:open' {line, name}. Farben: styles-route.css (Karte: Klassen .rt-*); keine Farben im JS.
   Konstanten: CFG.route; Wörter: CFG.labels. */
const ViewRoute = (() => {
  const RC = CFG.route;
  const { solveDelayMs: SOLVE_DELAY_MS, pressMs: PRESS_MS, pressSlopPx: PRESS_SLOP_PX, cruxPx: CRUX_PX, maxCruxMarkers: MAX_CRUX_MARKERS, zTop: Z_TOP, hitPx: HIT_PX,
    maxCrux: MAX_CRUX, cruxSpacingM: CRUX_SPACING_M, fitMaxZoom: FIT_MAX_ZOOM, flyZoom: FLY_ZOOM, lineW: LINE_W, casingExtra: CASING_EXTRA, maxFind: MAX_FIND, findDelayMs: FIND_DELAY_MS,
    findMin: FIND_MIN, eq: EQ, warnLevel: WARN_LEVEL, shareGain: SHARE_GAIN, views: VIEWS } = RC;
  const ASPECT_WORD = CFG.labels.dir.map((d) => `${d}hang`), RISK_WORD = CFG.labels.zone;   // Reihenfolge CFG.aspects8 bzw. CFG.risk
  const MINUS = '−';
  const IDS = { start: 'rt-start', goal: 'rt-goal', via: 'rt-wp', crux: 'rt-cx', hover: 'rt-hover' };

  let warnEl, root, titleEl, subEl, paneEl, whyEl, actEl, moreEl, floatEl, seg, btnWp, btnOk;
  let mode = 'tour', key = '', session = 0, keepDraw = false;
  let refLabel = 'SAC', name = '', goalName = '';
  let ref = null, opt = null;                      // {an} (Tour.analyze) der Vergleichslinie bzw. der optimierten Linie
  let startPt = null, goalPt = null, vias = [];    // [{lat, lon}]
  let editIdx = 0, armed = false;
  let errTitle = 'Keine Route', state = 'idle', prog = { f: 0, k: 0, m: 0 }, errMsg = '', errKind = '';
  let view = 'opt', active = false, loadSeq = 0;
  const cache = new Map();                         // Abschnitt (Schlüssel aus zwei Punkten) → Linie [{lat, lon}]
  let seq = 0, ctrl = null, timer = 0, fitted = false;
  let lineGroup = null, drawn = [];                // Linien auf der Karte; ids der Marker
  let pendingImport = null, findSeq = 0, findTimer = 0;

  // GPX der Startseite kommt vor dem Öffnen der Seite (mount läuft erst beim Öffnen): schon beim Laden zuhören
  U.bus.on('route:import', (d) => { pendingImport = d; });

  /* ── kleine Helfer ── */
  const ll = (p) => [p.lat, p.lon];
  const pt = (p) => ({ lat: p.lat, lon: p.lon });
  const q = (sel) => U.$(sel, root);
  const sgn = (d) => (d < 0 ? MINUS : '+');
  const pct = (v) => U.fmt.num(v * 100);
  const NB = '\u00a0';                          // geschütztes Leerzeichen vor «%»
  const segKey = (a, b) => `${a.lat.toFixed(5)},${a.lon.toFixed(5)}>${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;
  const allPts = () => (startPt && goalPt ? [startPt, ...vias, goalPt] : []);
  const planned = () => allPts().length >= 2;
  const dirWord = (deg) => (deg == null ? '' : ASPECT_WORD[CFG.aspects8.indexOf(Risk.sector8(deg))] || '');
  const placeName = (label) => Places.parseLabel(label).name;
  const minText = (m) => { const n = Math.round(Math.abs(m)); return n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')}`; };

  /* ── Kennzahlen einer ausgewerteten Linie ── */
  function steepest(an) {
    const r0 = CFG.grm.radiusM[0].m;
    let best = null;
    for (const s of an.samples) {
      if (s.gap) continue;
      const v = s.steep ? s.steep[r0] : s.slope;
      if (v != null && (!best || v > best.deg)) best = { deg: v, aspect: s.aspect };
    }
    return best;
  }
  function metrics(an) {
    return {
      distM: an.time.distM, upM: an.time.upM, upMin: an.time.upMin, steep: steepest(an), share: an.assess.share, r: an.assess.r, cls: an.assess.cls,
      reds: an.assess.cruxes.filter((c) => c.zone === 2),
    };
  }
  const maxLevel = (an) => { const g = an.samples.reduce((m, s) => (s.g != null && s.g > m ? s.g : m), -1); return g < 0 ? null : Risk.split(g).level; };

  /* ── Vergleichstabelle ── */
  const ROWS = [
    { label: 'Länge', val: (m) => U.fmt.km(m.distM), d: (o, s) => { const d = o.distM - s.distM; return Math.abs(d) < EQ.distM ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d) / 1000, 1)} km`]; } },
    { label: 'Aufstieg', val: (m) => U.fmt.m(m.upM), d: (o, s) => { const d = o.upM - s.upM; return Math.abs(d) < EQ.upM ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d))} m`]; } },
    { label: 'Zeit', val: (m) => U.fmt.dur(m.upMin), d: (o, s) => { const d = o.upMin - s.upMin; return Math.abs(d) < EQ.min ? null : [d, `${sgn(d)}${minText(d)}`]; } },
    { label: 'Steilste', val: (m) => (m.steep ? `${U.fmt.deg(m.steep.deg)}${m.steep.aspect != null ? ' ' + U.fmt.aspect(m.steep.aspect) : ''}` : '–'),
      d: (o, s) => { if (!o.steep || !s.steep) return null; const d = o.steep.deg - s.steep.deg; return Math.abs(d) < EQ.deg ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d))}°`]; } },
    { label: 'Rot / Orange', val: (m) => `${pct(m.share[2])} / ${pct(m.share[1])} %`,
      d: (o, s) => { const d = o.share[1] + o.share[2] - s.share[1] - s.share[2]; return Math.abs(d) < EQ.share ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d) * 100)} %`]; } },
    { label: 'Risiko', val: (m) => (m.cls == null ? '–' : `<i class="rdot r${m.cls}"></i>${RISK_WORD[m.cls]}<small>${U.fmt.num(m.r, 1)}</small>`),
      d: (o, s) => { if (o.r == null || s.r == null) return null; const d = o.r - s.r; return Math.abs(d) < EQ.r ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d), 1)}`]; } },
  ];
  function tableHtml() {
    const O = metrics(opt.an), S = ref ? metrics(ref.an) : null;
    let h = `<div class="rt-tbl${S ? '' : ' one'}" role="table" aria-label="Vergleich der Routen"><span class="h" role="columnheader"></span><b class="h opt" role="columnheader">Optimiert</b>${S ? `<b class="h" role="columnheader">${U.esc(refLabel)}</b>` : ''}`;
    for (const r of ROWS) {
      const d = S ? r.d(O, S) : null;
      h += `<span class="l" role="rowheader">${r.label}</span><span class="c" role="cell">${r.val(O)}${d ? `<em class="d ${d[0] < 0 ? 'better' : 'worse'}">${d[1]}</em>` : ''}</span>${S ? `<span class="c" role="cell">${r.val(S)}</span>` : ''}`;
    }
    return h + '</div>';
  }

  /* ── Erklärung aus den Zahlen ── */
  function explain() {
    const O = metrics(opt.an);
    const lv = maxLevel(opt.an), redShare = O.share[2];
    const warn = lv != null && lv >= WARN_LEVEL && redShare > EQ.share / 2
      ? `Bei Gefahrenstufe ${lv} quert auch die optimierte Route Lawinengelände (${pct(redShare)}${NB}% rot). Verzicht prüfen.` : '';
    if (!ref) {
      const t = `${U.fmt.km(O.distM)}, ${U.fmt.m(O.upM)} Aufstieg, rund ${U.fmt.dur(O.upMin)}. ${pct(O.share[1])}${NB}% im orangen und ${pct(O.share[2])}${NB}% im roten Gelände.`;
      return { text: t, warn };
    }
    const S = metrics(ref.an), parts = [];
    const avoided = Math.max(0, S.reds.length - O.reds.length);
    if (avoided > 0) {
      const top = [...S.reds].sort((a, b) => b.maxSteep - a.maxSteep).slice(0, avoided);
      const over = Math.max(30, Math.floor(Math.min(...top.map((c) => c.maxSteep)) / 5) * 5), dir = dirWord(top[0].aspect);
      parts.push(`Meidet ${avoided} ${avoided === 1 ? 'roten Hang' : 'rote Hänge'} über ${over}°${dir ? ` im ${dir}` : ''}`);
    } else if (S.share[2] - O.share[2] >= SHARE_GAIN) parts.push(`Weniger rotes Gelände (${pct(O.share[2])} statt ${pct(S.share[2])}${NB}%)`);
    else if (S.share[1] + S.share[2] - O.share[1] - O.share[2] >= SHARE_GAIN) parts.push(`Weniger Orange (${pct(O.share[1])} statt ${pct(S.share[1])}${NB}%)`);
    else parts.push(S.r != null && O.r != null && S.r - O.r > EQ.r ? 'Etwas geringeres Risiko' : `Kein Risikogewinn gegenüber der ${refLabel}-Route`);
    const dt = O.upMin - S.upMin;
    parts.push(Math.abs(dt) < EQ.min ? 'gleich lang' : `${sgn(dt)}${minText(dt)}`);
    let text = `${parts.join(', ')}.`;
    if (O.reds.length && redShare > EQ.share / 2) text += Math.abs(S.share[2] - redShare) < EQ.share ? ` Rot-Anteil unverändert ${pct(redShare)}${NB}%.` : ` Rot-Anteil ${pct(S.share[2])} → ${pct(redShare)}${NB}%.`;
    return { text, warn };
  }

  /* ── Karte ── */
  const map = () => MapView.map;
  function runsOf(samples) {
    const runs = [];
    let cur = null;
    samples.forEach((s) => { if (s.gap) { cur = null; return; } if (!cur) runs.push((cur = [])); cur.push(ll(s)); });
    return runs.filter((r) => r.length > 1);
  }
  function addLine(runs, cls, w, faint, casing) {
    const o = { pane: 'routes', interactive: false, lineCap: 'round', lineJoin: 'round' };
    const c = faint ? ' ref' : '';
    runs.forEach((r) => {
      if (casing) L.polyline(r, { ...o, weight: w + CASING_EXTRA, className: `rt-line rt-casing${cls === 'rt-sac' ? ' sacc' : ''}${c}` }).addTo(lineGroup);
      L.polyline(r, { ...o, weight: w, className: `rt-line ${cls}${c}` }).addTo(lineGroup);
    });
  }
  const primary = () => (view === 'sac' && ref ? 'sac' : 'opt');
  function drawLines() {
    if (lineGroup) { map().removeLayer(lineGroup); lineGroup = null; }
    if (!active) return;
    lineGroup = L.layerGroup().addTo(map());
    const pts = allPts(), ready = state === 'ready' && !!opt;
    // Vergleichslinie unten; die nicht gewählte Linie erscheint nur blass als Referenz
    if (ref) addLine(runsOf(ref.an.samples), 'rt-sac', LINE_W.sac, ready && view === 'opt', true);
    // optimierte Linie: gerechnete Abschnitte aus dem Merker, noch fehlende gerade und gestrichelt (vorläufig)
    const lines = [], prov = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = cache.get(segKey(pts[i], pts[i + 1]));
      if (l) lines.push(l.map(ll)); else prov.push([ll(pts[i]), ll(pts[i + 1])]);
    }
    addLine(lines, 'rt-opt', LINE_W.opt, !!ref && ready && view === 'sac', true);
    addLine(prov, 'rt-prov', LINE_W.prov, false, false);
  }
  const dotHtml = (cls) => `<div class="rt-mk ${cls}"><i></i></div>`;
  const topHtml = '<div class="rt-mk rt-top"><svg viewBox="0 0 22 19" width="22" height="19" aria-hidden="true"><path d="M11 2 2 17h18z"/></svg></div>';
  function removeVia(v) {
    if (!vias.includes(v)) return;
    vias = vias.filter((x) => x !== v);
    drawMarkers(); markDirty();
  }
  function pressRemove(m, v) {
    const el = m.getElement();
    if (!el) return;
    let t = 0, x0 = 0, y0 = 0;
    const stop = () => { clearTimeout(t); t = 0; };
    el.addEventListener('pointerdown', (e) => { stop(); x0 = e.clientX; y0 = e.clientY; t = setTimeout(() => { t = 0; removeVia(v); }, PRESS_MS); });
    el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > PRESS_SLOP_PX) stop(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => el.addEventListener(n, stop));
    m.on('dragstart', stop);
    m.on('contextmenu', (e) => { if (e.originalEvent) e.originalEvent.preventDefault(); stop(); removeVia(v); });
  }
  function drawMarkers() {
    clearMarkers();
    if (!active) return;
    const size = [HIT_PX, HIT_PX], move = (p) => (c, final) => { if (final) { p.lat = c.lat; p.lon = c.lon; markDirty(); } };
    if (startPt) { MapView.marker(IDS.start, startPt, dotHtml('rt-start'), { size, draggable: true, onMove: move(startPt) }).setZIndexOffset(Z_TOP); drawn.push(IDS.start); }
    if (goalPt) { MapView.marker(IDS.goal, goalPt, topHtml, { size, draggable: true, onMove: move(goalPt) }).setZIndexOffset(Z_TOP); drawn.push(IDS.goal); }
    vias.forEach((v, i) => {
      const id = IDS.via + i;
      const m = MapView.marker(id, v, dotHtml('rt-wp'), { size, draggable: true, onMove: move(v) });
      m.setZIndexOffset(Z_TOP);
      pressRemove(m, v);
      drawn.push(id);
    });
  }
  // Schlüsselstellen im orangen/roten Gelände: riskanteste zuerst, nahe beieinander liegende zusammengefasst → [{c, s}]
  function topCruxes(an) {
    const out = [];
    for (const c of an.assess.cruxes.filter((x) => x.zone >= 1).sort((a, b) => b.r - a.r)) {
      const s = an.samples[(c.i0 + c.i1) >> 1];
      const ends = allPts().length ? [startPt, goalPt] : [];
      if (out.length < MAX_CRUX && out.every((o) => U.geo.dist(o.s, s) >= CRUX_SPACING_M) && ends.every((e) => U.geo.dist(e, s) >= CRUX_SPACING_M / 2)) out.push({ c, s });
    }
    return out;
  }
  // Karte: alle Schlüsselstellen der gewählten Linie, nach Bildschirmabstand (CRUX_PX) zusammengefasst; Zahl im Marker bei mehreren
  function drawCruxes() {
    for (let i = 0; i < MAX_CRUX_MARKERS; i++) MapView.clear(IDS.crux + i);
    const an = shown();
    if (!active || !an) return;
    const ends = [startPt, goalPt].filter(Boolean), m = map(), cl = [];
    for (const c of an.assess.cruxes.filter((x) => x.zone >= 1).sort((a, b) => b.r - a.r)) {
      const s = an.samples[(c.i0 + c.i1) >> 1];
      if (ends.some((e) => U.geo.dist(e, s) < CRUX_SPACING_M / 2)) continue;
      const px = m.latLngToContainerPoint(ll(s)), hit = cl.find((o) => Math.hypot(o.px.x - px.x, o.px.y - px.y) < CRUX_PX);
      if (hit) hit.n++; else cl.push({ c, s, px, n: 1 });
    }
    cl.slice(0, MAX_CRUX_MARKERS).forEach(({ c, s, n }, i) => {
      MapView.marker(IDS.crux + i, s, `<div class="rt-mk"><b class="rt-cx z${c.zone}">${n > 1 ? n : '!'}</b></div>`, {
        size: [HIT_PX, HIT_PX], onClick: () => (n > 1 ? MapView.flyTo(s.lat, s.lon, Math.min(18, m.getZoom() + 2)) : MapView.toast(cruxText(c))),
      });
    });
  }
  function clearMarkers() { drawn.forEach((id) => MapView.clear(id)); drawn = []; }
  function clearMap() {
    if (lineGroup && map()) { map().removeLayer(lineGroup); lineGroup = null; }
    clearMarkers();
    for (let i = 0; i < MAX_CRUX_MARKERS; i++) MapView.clear(IDS.crux + i);
    MapView.clear(IDS.hover);
    MapView.setClickMode(null);
  }
  function fitAll() {
    const pts = [...allPts(), ...(ref ? ref.an.samples : []), ...(opt ? opt.an.samples : [])];
    if (pts.length) { MapView.fit(pts, { maxZoom: FIT_MAX_ZOOM }); fitted = true; }
  }
  const shown = () => (primary() === 'sac' ? ref && ref.an : opt && opt.an);
  const cruxText = (c) => `${RISK_WORD[c.zone]}: ${U.fmt.deg(c.maxSteep)}${c.aspect != null ? ' ' + U.fmt.aspect(c.aspect) : ''}${c.elev != null ? ' · ' + U.fmt.m(c.elev) : ''}`;

  /* ── Klick-Modus (Start/Ziel setzen, Wegpunkt) ── */
  const needsClick = () => active && ((mode === 'draw' && !(startPt && goalPt)) || armed);
  function syncClick() { MapView.setClickMode(needsClick() ? onMapClick : null); }
  function onMapClick(p) {
    if (mode === 'draw' && !(startPt && goalPt)) { setPoint(pt(p)); return; }
    if (armed) { insertVia(pt(p)); armed = false; syncArm(); syncClick(); }
  }
  // Wegpunkt in den nächstliegenden Abschnitt einfügen (Abstand zu den Punkten der Abschnittslinie, sonst zur Geraden)
  function insertVia(p) {
    const pts = allPts();
    if (pts.length < 2) return;
    const ky = 111320, kx = ky * Math.cos(p.lat * U.geo.rad);
    let best = 0, bd = Infinity;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = cache.get(segKey(pts[i], pts[i + 1])) || [pts[i], pts[i + 1]];
      for (const c of l) { const d = Math.hypot((c.lat - p.lat) * ky, (c.lon - p.lon) * kx); if (d < bd) { bd = d; best = i; } }
    }
    vias.splice(best, 0, p);
    drawMarkers(); markDirty();
  }
  function setPoint(p, label) {
    if (editIdx === 1) { goalPt = p; if (label) goalName = placeName(label); if (!startPt) editIdx = 0; }
    else { startPt = p; if (!goalPt) editIdx = 1; }
    drawMarkers(); syncClick();
    if (planned()) { fitted = false; fitAll(); markDirty(0); } else render();
  }

  /* ── Rechnen ── */
  function abortRun() { if (ctrl) { ctrl.abort(); ctrl = null; } }
  // Änderung am Verlauf: sofort zeigen, dass neu gerechnet wird, dann gedrosselt starten
  function markDirty(delay = SOLVE_DELAY_MS) {
    clearTimeout(timer);
    abortRun(); seq++;
    if (!planned()) { state = 'idle'; opt = null; render(); return; }
    state = 'busy'; prog = { f: 0, k: 1, m: 1 }; opt = null; errMsg = '';
    render();
    timer = setTimeout(solve, delay);
  }
  function classify(e) {
    const m = (e && e.message) || '';
    if (/Abgebrochen/.test(m)) return ['cancel', ''];
    if (/Gebiet zu gross/.test(m)) return ['err', 'Abschnitt über 15 km – Zwischenpunkt setzen'];
    if (/Kein Weg gefunden/.test(m)) return ['err', 'Kein Weg gefunden – Wegpunkt setzen oder Ziel verschieben'];
    return ['err', Blocks.errText(e)];
  }
  async function solve() {
    clearTimeout(timer);
    if (!active || !planned()) return;
    abortRun();
    const my = ++seq, c = (ctrl = new AbortController()), pts = allPts();
    const missing = [];
    for (let i = 0; i + 1 < pts.length; i++) if (!cache.has(segKey(pts[i], pts[i + 1]))) missing.push(i);
    state = 'busy'; prog = { f: 0, k: 1, m: Math.max(1, missing.length) }; errMsg = ''; errKind = '';
    render();
    try {
      let done = 0;
      for (const i of missing) {
        const res = await Router.route([pts[i], pts[i + 1]], { signal: c.signal, onProgress: (f) => { if (my === seq) setProgress((done + f) / missing.length, done + 1, missing.length); } });
        if (my !== seq) return;
        cache.set(segKey(pts[i], pts[i + 1]), res.line);
        done++;
        drawLines();
      }
      const line = [];
      for (let i = 0; i + 1 < pts.length; i++) { const l = cache.get(segKey(pts[i], pts[i + 1])); line.push(...(line.length ? l.slice(1) : l)); }
      const an = await Tour.analyze(line, { orient: false, gaps: false });
      if (my !== seq) return;
      if (!an.summit) throw new Error('Kein Weg gefunden: Für diese Route liegen keine Höhendaten vor.');
      opt = { an }; state = 'ready';
    } catch (e) {
      if (my !== seq) return;
      [errKind, errMsg] = classify(e); errTitle = 'Keine Route';
      state = errKind === 'cancel' ? 'cancelled' : 'error'; opt = null;
    }
    if (my === seq) { ctrl = null; render(); if (!fitted && state === 'ready') fitAll(); }
  }
  function setProgress(f, k, m) {
    prog = { f, k, m };
    const bar = q('.rt-bar i'), txt = q('.rt-prog');
    if (bar) { bar.style.width = `${Math.round(f * 100)}%`; bar.parentElement.setAttribute('aria-valuenow', String(Math.round(f * 100))); }
    if (txt) txt.textContent = progText();
  }
  const progText = () => `${prog.m > 1 ? `Abschnitt ${prog.k} von ${prog.m} · ` : ''}${Math.round(prog.f * 100)} %`;

  /* ── Darstellung ── */
  const rowsPts = () => [['Start', startPt, 0], ['Ziel', goalPt, 1]].map(([t, p, i]) =>
    `<button type="button" class="vrow tight rt-pt${editIdx === i && !(startPt && goalPt) ? ' on' : ''}" data-act="edit" data-i="${i}"><span class="vic${i ? '' : ' acc'}">${Icons.ui(i ? 'peak' : 'pin', 16)}</span><span class="vtext"><b>${t}</b><span>${p ? (i ? U.esc(goalName || 'Punkt auf der Karte') : 'Punkt auf der Karte') : 'Auf der Karte antippen'}</span></span></button>`).join('');
  function setupHtml() {
    const lab = editIdx === 0 ? 'Start' : 'Ziel';
    return `<div class="vgroup rt-pts">${rowsPts()}</div>
      <div class="rt-find"><label class="vsearch">${Icons.ui('search', 18)}<input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${lab} suchen" aria-label="${lab} suchen"></label>
        <button type="button" class="rt-loc" data-act="locate" aria-label="Mein Standort als ${lab}">${Icons.ui('navigate', 18)}</button></div>
      <div class="vgroup rt-res" hidden></div>`;
  }
  const busyHtml = (title) => `<div class="rt-busy" role="status"><div class="rt-bh"><b>${title}</b><span class="rt-prog">${progText()}</span></div>
      <div class="rt-bar" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(prog.f * 100)}"><i style="width:${Math.round(prog.f * 100)}%"></i></div>
      <button type="button" class="vbare rt-cancel" data-act="cancel">Abbrechen</button></div>`;

  function renderPane() {
    if (state === 'idle' && mode === 'draw') { paneEl.innerHTML = setupHtml(); return; }
    if (state === 'loading') { paneEl.innerHTML = `<div class="rt-busy" role="status"><div class="rt-bh"><b>Route wird ausgewertet …</b></div><div class="rt-bar"><i class="ind"></i></div></div>`; return; }
    if (state === 'busy') { paneEl.innerHTML = busyHtml('Route wird berechnet …'); return; }
    if (state === 'ready') { paneEl.innerHTML = tableHtml(); return; }
    if (state === 'cancelled') { paneEl.innerHTML = `${Blocks.callout('info', 'Berechnung abgebrochen', '<p>Die optimierte Route wurde nicht fertig berechnet.</p>')}<button type="button" class="vbare rt-retry" data-act="retry">Neu berechnen</button>`; return; }
    if (state === 'error') { paneEl.innerHTML = `${Blocks.callout('err', errTitle, `<p>${U.esc(errMsg)}</p>`)}${planned() && !/Zwischenpunkt|Wegpunkt setzen/.test(errMsg) ? '<button type="button" class="vbare rt-retry" data-act="retry">Erneut versuchen</button>' : ''}`; return; }
    paneEl.innerHTML = '';
  }
  function renderWhy() {
    if (state !== 'ready' || !opt) { whyEl.innerHTML = ''; whyEl.hidden = true; warnEl.hidden = true; return; }
    const { text, warn } = explain();
    whyEl.hidden = false; whyEl.innerHTML = U.esc(text);
    warnEl.hidden = !warn; warnEl.textContent = warn;
  }
  function syncArm() {
    btnWp.setAttribute('aria-pressed', String(armed));
    btnWp.textContent = armed ? 'Auf Karte tippen …' : 'Wegpunkt setzen';
    btnWp.disabled = !planned();
  }
  function renderMore() {
    if (state !== 'ready' || !opt) { moreEl.innerHTML = ''; moreEl.hidden = true; return; }
    const an = shown() || opt.an, isRef = an !== opt.an;
    moreEl.hidden = false;
    const cxRows = topCruxes(an).map(({ c }, i) => `<button type="button" class="vrow tight" data-act="crux" data-i="${i}"><span class="vic rt-cxic z${c.zone}">${Icons.crux(c.cls)}</span><span class="vtext"><b>${U.esc(cruxText(c))}</b><span>bei ${U.fmt.km(c.d0)}${c.region ? ' · ' + U.esc(c.region) : ''}</span></span></button>`).join('');
    const viaRows = vias.map((v, i) => `<div class="vrow tight"><span class="vic"><span class="rt-wpn">${i + 1}</span></span><span class="vtext"><b>Wegpunkt ${i + 1}</b><span>${U.fmt.num(v.lat, 4)}, ${U.fmt.num(v.lon, 4)}</span></span><button type="button" class="vbare" data-act="rmvia" data-i="${i}" aria-label="Wegpunkt ${i + 1} entfernen">Entfernen</button></div>`).join('');
    moreEl.innerHTML = `
      <h3 class="vlabel">Höhenprofil · ${isRef ? U.esc(refLabel) : 'Optimiert'}</h3><div class="rt-card"><div class="rt-prof"></div></div>
      ${cxRows ? `<h3 class="vlabel">Schlüsselstellen</h3><div class="vgroup rt-cx-list">${cxRows}</div>` : ''}
      ${viaRows ? `<h3 class="vlabel">Wegpunkte</h3><div class="vgroup">${viaRows}</div>` : ''}
      <div class="vgroup"><button type="button" class="vrow tight link" data-act="gpx"><span>GPX der optimierten Route</span>${Icons.ui('import', 18)}</button></div>
      <p class="vnote">Planungshilfe auf Grundlage von Lawinenbulletin und Gelände. Die Beurteilung vor Ort ersetzt sie nicht.</p>`;
    Charts.profile(q('.rt-prof'), an.samples, {
      marks: an.assess.cruxes.map((c) => ({ d0: c.d0, d1: c.d1 })), eta: an.time.eta,
      onHover: (s) => { if (s && !s.gap) MapView.marker(IDS.hover, s, '<div class="rt-hv"></div>', { size: [14, 14] }); else MapView.clear(IDS.hover); },
    });
  }
  function render() {
    if (!root) return;
    subEl.textContent = goalName || (mode === 'draw' ? 'Eigene Route' : '');
    subEl.hidden = !subEl.textContent;
    root.dataset.state = state;
    renderPane(); renderWhy(); renderMore();
    btnOk.disabled = state !== 'ready';
    syncArm();
    floatEl.hidden = !(active && ref);
    seg.set(view);
    if (active) { drawLines(); drawCruxes(); }
  }

  /* ── Start der Seite ── */
  function reset() {
    abortRun(); seq++; clearTimeout(timer);
    cache.clear();
    ref = opt = null; startPt = goalPt = null; vias = []; editIdx = 0; armed = false;
    state = 'idle'; errMsg = ''; view = 'opt'; fitted = false; goalName = ''; name = ''; refLabel = 'SAC';
    clearMap();
  }
  // Vergleichslinie bis zum Gipfel kürzen (falls die Linie darüber hinausläuft) und Start/Ziel ableiten
  async function adopt(an, my) {
    const top = an.samples.indexOf(an.summit);
    if (!an.summit) throw new Error('Für diese Route liegen keine Höhendaten vor.');
    if (top >= 0 && top < an.samples.length - 3) {
      an = await Tour.analyze(an.samples.slice(0, top + 1).map(pt), { orient: false, gaps: true });
      if (my !== loadSeq) return false;
    }
    ref = { an };
    startPt = pt(an.line[0]); goalPt = pt(an.summit);
    return true;
  }
  async function initTour(params, my) {
    state = 'loading'; render();
    try {
      if (params.id != null) {
        const r = Search.result(params.id);
        if (!r) throw new Error('Diese Tour ist in der Suche nicht mehr vorhanden. Bitte die Suche erneut öffnen.');
        refLabel = 'SAC'; goalName = r.route.target || r.route.name || '';
        if (!(await adopt(r.a, my))) return;
      } else {
        let src = null;
        if (params.saved != null) {
          const list = U.store.get('plan.saved', []), arr = Array.isArray(list) ? list : Object.values(list || {});
          src = arr.find((r) => r && r.id != null && String(r.id) === String(params.saved)) || arr[+params.saved] || null;
        } else if (pendingImport) { src = pendingImport; pendingImport = null; }
        if (!src || !Array.isArray(src.line) || src.line.length < 2) throw new Error('Keine Route zum Optimieren vorhanden.');
        refLabel = 'Original'; goalName = src.name || 'Importierte Route';
        const sac = src.source === 'sac';
        const an = await Tour.analyze(src.line.map(pt), { orient: true, gaps: sac });
        if (my !== loadSeq) return;
        if (!(await adopt(an, my))) return;
      }
    } catch (e) {
      if (my !== loadSeq) return;
      state = 'error'; errTitle = 'Nicht verfügbar'; errMsg = Blocks.errText(e); render(); return;
    }
    if (my !== loadSeq) return;
    seg.set(view);
    syncSegLabels();
    drawMarkers(); drawLines(); fitAll();
    markDirty(0);
  }
  function syncSegLabels() { U.$$('button', seg.el).forEach((b, i) => { if (i === 1) b.textContent = refLabel; }); }
  function initDraw() {
    mode = 'draw'; state = 'idle'; ref = null;
    render(); syncClick();
  }
  // Hangneigungsebene dämpfen, damit sich die Linien abheben (Bulletin-Flächen/Badges über CSS-Klasse route-view; GRM überall gedämpft)
  const slopeLayers = () => { const o = CFG.overlays.find((x) => x.id === 'slope'), out = []; if (o) map().eachLayer((l) => { if (l._url === o.url) out.push(l); }); return out; };
  const riskOp = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--risk-op')) || 1;   // Faktor wie die GRM-Ebene (styles.css)
  function dim(on) {
    document.documentElement.classList.toggle('route-view', on);
    slopeLayers().forEach((l) => {
      if (on && l.__rtOp == null) { l.__rtOp = l.options.opacity; l.setOpacity(l.__rtOp * riskOp()); }
      if (!on && l.__rtOp != null) { l.setOpacity(l.__rtOp); l.__rtOp = null; }
    });
  }
  const onZoom = () => { if (active) drawCruxes(); };
  function show(params = {}) {
    active = true;
    dim(true); map().off('zoomend', onZoom); map().on('zoomend', onZoom);
    if (params.mode === 'draw' && !keepDraw) session++;
    keepDraw = false;
    const imp = pendingImport;
    const k = params.mode === 'draw' ? `draw${session}` : params.id != null ? `id:${params.id}` : params.saved != null ? `saved:${params.saved}` : `import:${imp ? imp.name + imp.line.length : ''}`;
    floatEl.hidden = true;
    if (k === key && (ref || mode === 'draw')) {            // Rückkehr auf dieselbe Route: Zustand behalten
      render(); drawMarkers(); syncClick();
      if (planned() && state !== 'ready') markDirty(0);
      return;
    }
    reset();
    key = k;
    mode = params.mode === 'draw' ? 'draw' : 'tour';
    if (mode === 'draw') initDraw(); else initTour(params, ++loadSeq);
  }
  function hide() {
    active = false;
    loadSeq++; abortRun(); seq++; clearTimeout(timer); clearTimeout(findTimer);
    clearMap(); dim(false); map().off('zoomend', onZoom);
    if (floatEl) floatEl.hidden = true;
  }

  /* ── Ortssuche (Zeichnen) ── */
  async function find(text) {
    const my = ++findSeq, box = q('.rt-res');
    if (!box) return;
    if (text.trim().length < FIND_MIN) { box.hidden = true; return; }
    box.hidden = false; box.innerHTML = '<div class="vnote">Suche …</div>';
    try {
      const list = (await Places.search(text)).filter((p) => p.kind !== 'sonst').slice(0, MAX_FIND);
      if (my !== findSeq || !q('.rt-res')) return;
      box.innerHTML = list.length ? list.map((p, i) => `<button type="button" class="vrow tight" data-act="pick" data-i="${i}"><span class="vic">${Icons.ui(p.kind === 'gipfel' ? 'peak' : 'place', 16)}</span><span class="vtext"><b>${U.esc(placeName(p.label))}</b><span>${U.esc(p.kind === 'gipfel' ? 'Gipfel' : p.kind === 'pass' ? 'Pass' : 'Ort')}${p.ele ? ` · ${p.ele} m` : ''}</span></span></button>`).join('') : '<div class="vnote">Keine Treffer</div>';
      box._list = list;
    } catch (e) { if (my === findSeq && q('.rt-res')) box.innerHTML = `<div class="vnote">${U.esc(Blocks.errText(e))}</div>`; }
  }
  function pickPlace(p) {
    setPoint({ lat: p.lat, lon: p.lon }, p.label);
    if (!planned()) MapView.flyTo(p.lat, p.lon, FLY_ZOOM);
  }

  /* ── GPX ── */
  const exportGpx = () => { if (opt) U.gpx.save(`${goalName || 'Route'} (optimiert)`, opt.an.samples, 'route'); };

  /* ── Aktionen ── */
  function adoptRoute() {
    if (!opt) return;
    keepDraw = mode === 'draw';
    U.bus.emit('plan:open', { line: opt.an.line, name: `${goalName || 'Eigene Route'} (optimiert)` });
  }
  function onClick(e) {
    const t = e.target.closest('[data-act]');
    if (!t || !root.contains(t)) return;
    const i = +t.dataset.i;
    switch (t.dataset.act) {
      case 'wp': armed = !armed; syncArm(); syncClick(); break;
      case 'ok': adoptRoute(); break;
      case 'cancel': clearTimeout(timer); abortRun(); seq++; state = 'cancelled'; opt = null; render(); break;
      case 'retry': markDirty(0); break;
      case 'edit': editIdx = i; if (!(startPt && goalPt)) paneEl.innerHTML = setupHtml(); break;
      case 'locate': MapView.locate((p) => setPoint(pt(p))); break;
      case 'pick': { const box = q('.rt-res'); if (box && box._list && box._list[i]) pickPlace(box._list[i]); break; }
      case 'rmvia': removeVia(vias[i]); break;
      case 'gpx': exportGpx(); break;
      case 'crux': { const t = topCruxes(shown() || opt.an)[i]; if (t) MapView.flyTo(t.s.lat, t.s.lon, FLY_ZOOM); break; }
    }
  }

  function mount(el) {
    root = el;
    const sc = Sheet.scaffold(el, { title: 'Route planen' });
    titleEl = sc.title; titleEl.classList.add('rt-title');
    titleEl.innerHTML = 'Route planen<small class="rt-sub" hidden></small>';
    subEl = U.$('.rt-sub', titleEl);
    sc.body.classList.add('rt-body');
    sc.body.innerHTML = `<div class="rt-pane"></div><p class="rt-why" hidden></p>
      <div class="rt-actions"><button type="button" class="rt-btn soft" data-act="wp" aria-pressed="false">Wegpunkt setzen</button><button type="button" class="rt-btn pri" data-act="ok" disabled>Übernehmen</button></div>
      <p class="rt-warnp" role="note" hidden></p><div class="rt-more" hidden></div>`;
    paneEl = U.$('.rt-pane', sc.body); whyEl = U.$('.rt-why', sc.body); actEl = U.$('.rt-actions', sc.body); moreEl = U.$('.rt-more', sc.body); warnEl = U.$('.rt-warnp', sc.body);
    btnWp = U.$('[data-act="wp"]', sc.body); btnOk = U.$('[data-act="ok"]', sc.body);
    el.addEventListener('click', onClick);
    el.addEventListener('input', (e) => { if (e.target.matches('.rt-find input')) { clearTimeout(findTimer); const v = e.target.value; findTimer = setTimeout(() => find(v), FIND_DELAY_MS); } });
    // Umschalter über der Karte (Entwurf: schwebend unter der Kopfzeile)
    seg = Controls.segment({ label: 'Linie auf der Karte', options: VIEWS, value: view, cls: 'rt-seg', onChange: (v) => { view = v; render(); } });
    floatEl = U.h('<div class="rt-float" hidden></div>');
    floatEl.appendChild(seg.el);
    (U.$('.stage') || document.body).appendChild(floatEl);
  }

  return { mount, show, hide, detent: 'half' };
})();
