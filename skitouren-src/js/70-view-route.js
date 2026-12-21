/* ══════════════════════════ 70 · Ansicht «Route planen» (Sheet-Seite) ══════════════════════════
   Eigener Routenplaner: optimierte Route (Router, 46) gegen die SAC-Route (bzw. importierte/gespeicherte Linie) vergleichen.
   · show({id})      SAC-Route aus Search.result(id): Start = erster Punkt, Ziel = Gipfel (höchster Punkt); rechnet sofort Router.route.
   · show({mode:'draw'})   freier Planer: Start und Ziel auf der Karte antippen (oder Suche / Standort), dann optimieren.
   · show({mode:'import'}) Linie aus 'route:import' {name, line} (GPX der Startseite); show({saved}) gespeicherte Tour (U.store 'plan.saved').
   Aktionsleiste (Sheet.bar): Rückgängig (hist), Wegpunkt, 3D, Fertig. «Wegpunkt»: der nächste Kartenklick fügt ihn in den nächstliegenden Abschnitt ein; ziehbar, lange drücken/Rechtsklick
   (oder «Entfernen» in der Liste) löscht. Je Abschnitt (zwei aufeinanderfolgende Punkte) wird das Router-Ergebnis gemerkt; nach einer
   Änderung werden nur die betroffenen Abschnitte neu gerechnet (gedrosselt). Beide Linien werden mit Tour.analyze ausgewertet.
   Router.route liefert {line (Spur mit Spitzkehren), base (Linie ohne Spuranlage), turns:[{lat, lon, i}]}: die optimierte Linie ist die Spur, die Spitzkehren
   erscheinen als kleine Punkte (MapView.tour, ab CFG.timeline.turnZoom) und als Zeile «Spitzkehren» der Tabelle; Schalter «Spur mit Spitzkehren» (U.store
   CFG.route.trackStore) → aus: Router.route(…, {track: false}). «Fertig» übergibt die Spur → U.bus 'plan:open' {line, name}. Farben: styles-route.css (Karte: Klassen .rt-*); keine Farben im JS.
   Die gewählte Linie ist nach Zone gefärbt (MapView.tour) mit nummerierten Schlüsselstellen; die andere Linie liegt grau gestrichelt darunter.
   Unter dem Profil steht der Fahrplan der gewählten Linie (Timeline; bei der SAC-Linie mit «Alternative» der optimierten Route); «3D» → View3D.
   Konstanten: CFG.route, CFG.timeline; Wörter: CFG.labels. */
const ViewRoute = (() => {
  const RC = CFG.route;
  const { solveDelayMs: SOLVE_DELAY_MS, pressMs: PRESS_MS, pressSlopPx: PRESS_SLOP_PX, zTop: Z_TOP, hitPx: HIT_PX,
    fitMaxZoom: FIT_MAX_ZOOM, flyZoom: FLY_ZOOM, lineW: LINE_W, casingExtra: CASING_EXTRA, maxFind: MAX_FIND, findDelayMs: FIND_DELAY_MS,
    findMin: FIND_MIN, eq: EQ, warnLevel: WARN_LEVEL, shareGain: SHARE_GAIN, views: VIEWS } = RC;
  const ASPECT_WORD = CFG.labels.dir.map((d) => `${d}hang`), RISK_WORD = CFG.labels.zone;   // Reihenfolge CFG.aspects8 bzw. CFG.risk
  const MINUS = '−';
  const IDS = { start: 'rt-start', goal: 'rt-goal', via: 'rt-wp', tour: 'rt-tour', focus: 'rt-focus', hover: 'rt-hover' };

  let trackEl, btnTrack, warnEl, root, titleEl, subEl, paneEl, whyEl, moreEl, floatEl, seg, barEl, btnUndo, btnWp, btnOk;
  let mode = 'tour', key = '', session = 0, keepDraw = false;
  let refLabel = 'SAC', name = '', goalName = '';
  let refKey = null;                                // Schlüssel der Beurteilungen der Vergleichslinie (SAC-Tour bzw. gespeicherte Tour)
  let ref = null, opt = null;                      // {an} (Tour.analyze) der Vergleichslinie bzw. {an, turns} der optimierten Linie
  let track = U.store.get(RC.trackStore, true) !== false;   // Spur mit Spitzkehren (Stufe 2 des Routers)
  let startPt = null, goalPt = null, vias = [];    // [{lat, lon}]
  let editIdx = 0, armed = false;
  let errTitle = 'Keine Route', state = 'idle', prog = { f: 0, k: 0, m: 0 }, errMsg = '', errKind = '';
  let view = 'opt', active = false, loadSeq = 0;
  const cache = new Map();                         // Abschnitt (Schlüssel aus zwei Punkten und Spuranlage) → Linie [{lat, lon}]
  const cacheT = new Map();                        // dasselbe → Spitzkehren [{lat, lon, i}]
  const cacheF = new Map();                        // dasselbe → unvermeidbares Rot [{lenM, reason, pct, …}]
  const FORCED_MIN_M = 20;                         // kürzere unvermeidbare Stücke nicht nennen
  let seq = 0, ctrl = null, timer = 0, fitted = false;
  let lineGroup = null, drawn = [];                // Linien auf der Karte; ids der Marker
  let pendingImport = null, findSeq = 0, findTimer = 0;
  let hist = [];                                    // Rückgängig: Stände von Start, Ziel und Wegpunkten
  let tl = null, prof = null, selRow = -1;           // Fahrplan der gewählten Linie, Profil, gewählte Zeile

  // GPX der Startseite kommt vor dem Öffnen der Seite (mount läuft erst beim Öffnen): schon beim Laden zuhören
  U.bus.on('route:import', (d) => { pendingImport = d; });

  /* ── kleine Helfer ── */
  const ll = (p) => [p.lat, p.lon];
  const pt = (p) => ({ lat: p.lat, lon: p.lon });
  const q = (sel) => U.$(sel, root);
  const sgn = (d) => (d < 0 ? MINUS : '+');
  const pct = (v) => U.fmt.num(v * 100);
  const NB = '\u00a0';                          // geschütztes Leerzeichen vor «%»
  const segKey = (a, b) => `${track ? 't' : 'p'}|${a.lat.toFixed(5)},${a.lon.toFixed(5)}>${b.lat.toFixed(5)},${b.lon.toFixed(5)}`;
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
  function metrics(an, turns = null) {
    return {
      turns: turns ? turns.length : null,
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
    { label: 'Spitzkehren', val: (m) => (m.turns == null ? '–' : U.fmt.num(m.turns)), d: () => null },
    { label: 'Rot / Orange', val: (m) => `${pct(m.share[2])} / ${pct(m.share[1])} %`,
      d: (o, s) => { const d = o.share[1] + o.share[2] - s.share[1] - s.share[2]; return Math.abs(d) < EQ.share ? null : [d, `${sgn(d)}${U.fmt.num(Math.abs(d) * 100)} %`]; } },
    { label: 'Risiko', val: (m) => (m.cls == null ? '–' : `<i class="rdot r${m.cls}"></i>${Risk.rText(m.r)}<small>${RISK_WORD[m.cls]}</small>`),
      d: (o, s) => { if (o.r == null || s.r == null) return null; const d = o.r - s.r; return Math.abs(d) < EQ.r ? null : [d, `${sgn(d)}${Risk.rText(Math.abs(d))}`]; } },
  ];
  function tableHtml() {
    const O = metrics(opt.an, opt.turns), S = ref ? metrics(ref.an) : null;
    let h = `<div class="rt-tbl${S ? '' : ' one'}" role="table" aria-label="Vergleich der Routen"><span class="h" role="columnheader"></span><b class="h opt" role="columnheader">Optimiert</b>${S ? `<b class="h" role="columnheader">${U.esc(refLabel)}</b>` : ''}`;
    for (const r of ROWS) {
      const d = S ? r.d(O, S) : null;
      h += `<span class="l" role="rowheader">${r.label}</span><span class="c" role="cell">${r.val(O)}${d ? `<em class="d ${d[0] < 0 ? 'better' : 'worse'}">${d[1]}</em>` : ''}</span>${S ? `<span class="c" role="cell">${r.val(S)}</span>` : ''}`;
    }
    return h + '</div>';
  }

  // Kennzahlen der gewählten Linie: schon im kleinen Sheet lesbar
  function statsHtml() {
    const m = metrics(shown() || opt.an), tile = (l, v) => `<span class="dt-tile"><span>${l}</span><b>${v}</b></span>`;
    return `<div class="dt-stats">${tile('Aufstieg', `${U.fmt.num(m.upM)}<small>Hm</small>`)}${tile('Zeit', U.esc(U.fmt.dur(m.upMin)))}${tile('Länge', U.esc(U.fmt.km(m.distM)))}${tile('Risiko', m.cls == null ? '–' : `<i class="rdot r${m.cls}"></i> ${Risk.rText(m.r)}`)}</div>`;
  }

  /* Rot, das der Router nicht umgehen konnte (Router.route → forced, reason start|ziel|punkt|keine|umweg) */
  function forcedText(lead = false) {
    const f = (opt && opt.forced) || [];
    if (!f.length) return '';
    const items = f.map((x) => `${Math.round(x.lenM / 10) * 10}${NB}m (${(x.text || 'unvermeidbar').replace(/^./, (c) => c.toLowerCase())})`);
    const t = `Unvermeidbar rot: ${items.join(', ')}.`;
    return lead ? `${t} ` : ` ${t}`;
  }

  /* ── Erklärung aus den Zahlen ── */
  function explain() {
    const O = metrics(opt.an);
    const lv = maxLevel(opt.an), redShare = O.share[2];
    const warn = lv != null && lv >= WARN_LEVEL && redShare > EQ.share / 2
      ? `Bei Gefahrenstufe ${lv} quert auch die optimierte Route Lawinengelände (${pct(redShare)}${NB}% rot). Verzicht prüfen.` : '';
    if (!ref) {
      const t = forcedText(true) + `${U.fmt.km(O.distM)}, ${U.fmt.m(O.upM)} Aufstieg, rund ${U.fmt.dur(O.upMin)}. ${pct(O.share[1])}${NB}% im orangen und ${pct(O.share[2])}${NB}% im roten Gelände.`;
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
    return { text: text + forcedText(), warn };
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
  // Fahrplan der gewählten Linie (bei der SAC-Linie mit der optimierten als Alternative)
  function plan() {
    const an = state === 'ready' && opt ? shown() : null;
    tl = an ? Timeline.build(an, { startMs: Timeline.startMs(Timeline.day()), alt: primary() === 'sac' ? opt.an.samples : null, key: ckKey(an) }) : null;
    return tl;
  }
  // Einzelhang-Check (CheckUI 57): die SAC-/gespeicherte Linie behält ihren Schlüssel, optimierte und gezeichnete Linien den Hash ihrer Linie
  const ckKey = (an) => (an && an === (ref && ref.an) && refKey ? refKey : Check.tourKey({ line: an.line }));
  const ckSpec = () => { if (!tl || !tl.key) return null; const an = shown() || (opt && opt.an); return an ? { key: tl.key, name: goalName || 'Route', an, ev: null, cruxes: tl.cruxes, openRoute: null } : null; };
  function drawLines() {
    if (lineGroup) { map().removeLayer(lineGroup); lineGroup = null; }
    MapView.clear(IDS.tour);
    if (!active) return;
    lineGroup = L.layerGroup().addTo(map());
    const pts = allPts(), ready = state === 'ready' && !!opt;
    if (ready) {
      // Gewählte Linie nach Zone gefärbt; die andere grau gestrichelt darunter (blass, ausser bei «Beide»)
      const an = shown(), other = primary() === 'opt' ? ref && ref.an : opt.an;
      if (other && an) addLine(runsOf(other.samples), 'rt-sac', LINE_W.sac, view !== 'both', true);
      plan();
      if (an) { MapView.tour(IDS.tour, an.samples, { turns: primary() === 'opt' && opt.turns ? opt.turns : [], cruxes: tl.cruxes.map((x) => ({ n: x.n, zone: x.zone, s: x.s, r: x.c.r, ck: CheckUI.ring(ckSpec(), x) })), onCrux: (n) => { const k = Timeline.rowOf(tl, n); if (k >= 0) { if (selRow === k) selRow = -1; selectRow(k); } CheckUI.pinPopup(ckSpec(), n); } }); }
      return;
    }
    // Rechnen: Vergleichslinie grau; gerechnete Abschnitte aus dem Merker, noch fehlende gerade und gestrichelt (vorläufig)
    if (ref) addLine(runsOf(ref.an.samples), 'rt-sac', LINE_W.sac, false, true);
    const lines = [], prov = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = cache.get(segKey(pts[i], pts[i + 1]));
      if (l) lines.push(l.map(ll)); else prov.push([ll(pts[i]), ll(pts[i + 1])]);
    }
    addLine(lines, 'rt-opt', LINE_W.opt, false, true);
    addLine(prov, 'rt-prov', LINE_W.prov, false, false);
  }
  const dotHtml = (cls) => `<div class="rt-mk ${cls}"><i></i></div>`;
  const topHtml = '<div class="rt-mk rt-top"><svg viewBox="0 0 22 19" width="22" height="19" aria-hidden="true"><path d="M11 2 2 17h18z"/></svg></div>';
  /* ── Rückgängig ── */
  function remember() {
    hist.push({ start: startPt && pt(startPt), goal: goalPt && pt(goalPt), vias: vias.map(pt), goalName, editIdx });
    if (hist.length > RC.undoMax) hist.shift();
  }
  function undo() {
    const h = hist.pop();
    if (!h) return;
    startPt = h.start; goalPt = h.goal; vias = h.vias; goalName = h.goalName; editIdx = h.editIdx; armed = false;
    drawMarkers(); syncClick(); markDirty(0);
  }
  function removeVia(v) {
    if (!vias.includes(v)) return;
    remember();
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
    const size = [HIT_PX, HIT_PX], move = (p) => (c, final) => { if (final) { remember(); p.lat = c.lat; p.lon = c.lon; markDirty(); } };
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
  function clearMarkers() { drawn.forEach((id) => MapView.clear(id)); drawn = []; }
  function clearMap() {
    if (lineGroup && map()) { map().removeLayer(lineGroup); lineGroup = null; }
    clearMarkers();
    MapView.clear(IDS.tour); MapView.clear(IDS.focus); MapView.clear(IDS.hover);
    MapView.setClickMode(null);
  }
  function fitAll() {
    const pts = [...allPts(), ...(ref ? ref.an.samples : []), ...(opt ? opt.an.samples : [])];
    if (pts.length) { MapView.fit(pts, { maxZoom: FIT_MAX_ZOOM }); fitted = true; }
  }
  const shown = () => (primary() === 'sac' ? ref && ref.an : opt && opt.an);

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
    remember();
    vias.splice(best, 0, p);
    drawMarkers(); markDirty();
  }
  function setPoint(p, label) {
    remember();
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
    state = 'busy'; prog = { f: 0, k: 1, m: 1 }; opt = null; errMsg = ''; selRow = -1;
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
        const res = await Router.route([pts[i], pts[i + 1]], { signal: c.signal, track, onProgress: (f) => { if (my === seq) setProgress((done + f) / missing.length, done + 1, missing.length); } });
        if (my !== seq) return;
        cache.set(segKey(pts[i], pts[i + 1]), res.line); cacheT.set(segKey(pts[i], pts[i + 1]), track ? res.turns : []); cacheF.set(segKey(pts[i], pts[i + 1]), res.forced || []);
        done++;
        drawLines();
      }
      const line = [], turns = [], forced = [];
      for (let i = 0; i + 1 < pts.length; i++) { const k = segKey(pts[i], pts[i + 1]), l = cache.get(k); line.push(...(line.length ? l.slice(1) : l)); turns.push(...cacheT.get(k)); forced.push(...(cacheF.get(k) || [])); }
      const an = await Tour.analyze(line, { orient: false, gaps: false });
      if (my !== seq) return;
      if (!an.summit) throw new Error('Kein Weg gefunden: Für diese Route liegen keine Höhendaten vor.');
      opt = { an, turns: track ? turns : null, forced: forced.filter((f) => f.lenM >= FORCED_MIN_M) }; state = 'ready';
    } catch (e) {
      if (my !== seq) return;
      [errKind, errMsg] = classify(e); errTitle = 'Keine Route';
      state = errKind === 'cancel' ? 'cancelled' : 'error'; opt = null;
      if (Sheet.detent === 'peek') Sheet.setDetent('half');              // Meldung ganz zeigen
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
  // Start und Ziel wählen: Aufforderung (im kleinen Sheet sichtbar) mit Standort und Suche; darunter das Suchfeld
  function setupHtml() {
    const lab = editIdx === 0 ? 'Start' : 'Ziel';
    return `<div class="rt-ask"><span class="vic acc">${Icons.ui(editIdx ? 'peak' : 'pin', 16)}</span><span class="vtext"><b>${lab} auf der Karte antippen</b><span>${editIdx ? 'Danach wird die Route berechnet' : 'Oder Standort bzw. Ort wählen'}</span></span>
        <button type="button" class="rt-loc" data-act="locate" aria-label="Mein Standort als ${lab}">${Icons.ui('navigate', 18)}</button><button type="button" class="rt-loc" data-act="find" aria-label="${lab} suchen">${Icons.ui('search', 18)}</button></div>
      <div class="rt-find"><label class="vsearch">${Icons.ui('search', 18)}<input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${lab} suchen" aria-label="${lab} suchen"></label></div>
      <div class="vgroup rt-res" hidden></div>`;
  }
  const busyHtml = (title) => `<div class="rt-busy" role="status"><div class="rt-bh"><b>${title}</b><span class="rt-prog">${progText()}</span></div>
      <div class="rt-bar" role="progressbar" aria-label="Fortschritt" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(prog.f * 100)}"><i style="width:${Math.round(prog.f * 100)}%"></i></div>
      <button type="button" class="vbare rt-cancel" data-act="cancel">Abbrechen</button></div>`;

  function renderPane() {
    if (state === 'idle' && mode === 'draw') { paneEl.innerHTML = setupHtml(); return; }
    if (state === 'loading') { paneEl.innerHTML = `<div class="rt-busy" role="status"><div class="rt-bh"><b>Route wird ausgewertet …</b></div><div class="rt-bar"><i class="ind"></i></div></div>`; return; }
    if (state === 'busy') { paneEl.innerHTML = busyHtml('Route wird berechnet …'); return; }
    if (state === 'ready') { paneEl.innerHTML = statsHtml(); return; }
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
  function syncTrack() {
    btnTrack.setAttribute('aria-checked', String(track));
    trackEl.hidden = !planned();
  }
  function syncArm() {
    btnWp.setAttribute('aria-pressed', String(armed));
    U.$('span', btnWp).textContent = armed ? 'Antippen …' : 'Wegpunkt';
    btnUndo.disabled = !hist.length;
    btnWp.disabled = !planned();
  }
  function renderMore() {
    if (state !== 'ready' || !opt) { moreEl.innerHTML = ''; moreEl.hidden = true; prof = null; return; }
    const an = shown() || opt.an, isRef = an !== opt.an;
    if (!tl) plan();
    if (selRow >= tl.items.length) selRow = -1;
    moreEl.hidden = false;
    const viaRows = vias.map((v, i) => `<div class="vrow tight"><span class="vic"><span class="rt-wpn">${i + 1}</span></span><span class="vtext"><b>Wegpunkt ${i + 1}</b><span>${U.fmt.num(v.lat, 4)}, ${U.fmt.num(v.lon, 4)}</span></span><button type="button" class="vbare" data-act="rmvia" data-i="${i}" aria-label="Wegpunkt ${i + 1} entfernen">Entfernen</button></div>`).join('');
    const t0 = tl.items[0].t;
    moreEl.innerHTML = `
      <h3 class="vlabel">${ref ? 'Vergleich' : 'Details'}</h3>${tableHtml()}
      <h3 class="vlabel">Höhenprofil · ${isRef ? U.esc(refLabel) : 'Optimiert'}</h3><div class="rt-card"><div class="rt-prof"></div></div>
      <h3 class="vlabel">Fahrplan · Start ${U.fmt.time(t0)}</h3><div class="rt-card rt-plan">${Timeline.html(tl, selRow)}</div>
      <div class="rt-ck"></div>
      ${viaRows ? `<h3 class="vlabel">Wegpunkte</h3><div class="vgroup">${viaRows}</div>` : ''}
      <div class="vgroup"><button type="button" class="vrow tight link" data-act="gpx"><span>GPX der optimierten Route</span>${Icons.ui('import', 18)}</button></div>
      <p class="vnote">Planungshilfe auf Grundlage von Lawinenbulletin und Gelände. Die Beurteilung vor Ort ersetzt sie nicht.</p>`;
    renderCk();
    prof = Charts.profile(q('.rt-prof'), an.samples, {
      cruxes: tl.cruxes.map((x) => ({ n: x.n, d0: x.c.d0, d1: x.c.d1, zone: x.zone })), eta: an.time.eta,
      onHover: (s) => { if (s && !s.gap) MapView.marker(IDS.hover, s, '<div class="rt-hv"></div>', { size: [14, 14] }); else MapView.clear(IDS.hover); },
    });
  }
  function renderCk() { const el = q('.rt-ck'), sp = ckSpec(); if (el && sp) el.innerHTML = CheckUI.sectionHtml(sp); }
  // Zeile des Fahrplans: Abschnitt auf Karte und Profil hervorheben und hinfliegen (nochmals antippen hebt auf)
  function selectRow(k, scroll = false) {
    selRow = selRow === k ? -1 : k;
    U.$$('[data-fp]', moreEl).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.fp === selRow)));
    MapView.clear(IDS.focus);
    if (prof) { prof.focus(null); prof.cursor(null); }
    if (selRow < 0 || !tl) return;
    const it = tl.items[selRow], an = shown() || opt.an, sm = an.samples;
    if (!Sheet.wide && Sheet.detent === 'full') Sheet.setDetent('half');   // Karte sichtbar machen
    if (Timeline.isSpan(it)) {
      const part = sm.slice(it.a, it.e + 1);
      MapView.halo(IDS.focus, part);
      MapView.fit(part, { maxZoom: FLY_ZOOM });
      if (prof) prof.focus(sm[it.a].d, sm[it.e].d);
    } else {
      const p = sm[it.i];
      MapView.halo(IDS.focus, [p]); MapView.flyTo(p.lat, p.lon, FLY_ZOOM);
      if (prof) prof.cursor(p.d);
    }
    if (scroll) { const b = U.$(`[data-fp="${selRow}"]`, moreEl); if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  }
  function render() {
    if (!root) return;
    subEl.textContent = goalName || (mode === 'draw' ? 'Eigene Route' : '');
    subEl.hidden = !subEl.textContent;
    root.dataset.state = state;
    plan(); renderPane(); renderWhy(); renderMore();
    btnOk.disabled = state !== 'ready';
    const b3 = U.$('[data-act="3d"]', barEl); if (b3) b3.disabled = state !== 'ready';
    syncArm(); syncTrack();
    floatEl.hidden = !(active && ref);
    seg.set(view);
    if (active) drawLines();
  }

  /* ── Start der Seite ── */
  function reset() {
    abortRun(); seq++; clearTimeout(timer);
    cache.clear(); cacheT.clear(); cacheF.clear();
    hist = []; refKey = null; ref = opt = null; startPt = goalPt = null; vias = []; editIdx = 0; armed = false;
    state = 'idle'; errMsg = ''; view = 'opt'; fitted = false; goalName = ''; name = ''; refLabel = 'SAC'; tl = prof = null; selRow = -1;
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
        refLabel = 'SAC'; goalName = r.route.target || r.route.name || ''; refKey = Check.tourKey({ id: r.route.id, source: 'sac', line: r.a.line });
        if (!(await adopt(r.a, my))) return;
      } else {
        let src = null;
        if (params.saved != null) {
          const list = U.store.get('plan.saved', []), arr = Array.isArray(list) ? list : Object.values(list || {});
          src = arr.find((r) => r && r.id != null && String(r.id) === String(params.saved)) || arr[+params.saved] || null;
        } else if (pendingImport) { src = pendingImport; pendingImport = null; }
        if (!src || !Array.isArray(src.line) || src.line.length < 2) throw new Error('Keine Route zum Optimieren vorhanden.');
        refLabel = 'Original'; goalName = src.name || 'Importierte Route'; refKey = src.ck || null;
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
  function show(params = {}) {
    active = true;
    dim(true);
    if (params.mode === 'draw' && !keepDraw) session++;
    keepDraw = false;
    const imp = pendingImport;
    const k = params.mode === 'draw' ? `draw${session}` : params.id != null ? `id:${params.id}` : params.saved != null ? `saved:${params.saved}` : `import:${imp ? imp.name + imp.line.length : ''}`;
    floatEl.hidden = true;
    if (k === key && (ref || mode === 'draw')) {            // Rückkehr auf dieselbe Route: Zustand behalten
      render(); drawLines(); drawMarkers(); syncClick();     // drawLines: Ringe der Schlüsselstellen nach dem Check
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
    clearMap(); dim(false); MapView.closePopup();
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
    if (Sheet.detent === 'full' && !Sheet.wide) Sheet.setDetent('peek');
    if (!planned()) MapView.flyTo(p.lat, p.lon, FLY_ZOOM);
  }

  /* ── GPX ── */
  const exportGpx = () => { if (opt) CheckUI.exportGpx(ckSpec(), `${goalName || 'Route'} (optimiert)`, opt.an.samples, 'route'); };

  /* ── Aktionen ── */
  function adoptRoute() {
    if (!opt) return;
    keepDraw = mode === 'draw';
    U.bus.emit('plan:open', { line: opt.an.line, name: `${goalName || 'Eigene Route'} (optimiert)` });
  }
  function onClick(e) {
    const t = e.target.closest('[data-act], [data-fp]');
    if (!t) return;
    if (t.dataset.fp != null) { selectRow(+t.dataset.fp); return; }
    const i = +t.dataset.i;
    switch (t.dataset.act) {
      case 'track': track = !track; U.store.set(RC.trackStore, track); syncTrack(); if (planned()) markDirty(0); break;
      case 'undo': undo(); break;
      case 'wp': armed = !armed; syncArm(); syncClick(); if (armed && Sheet.detent === 'full' && !Sheet.wide) Sheet.setDetent('peek'); break;
      case 'find': Sheet.setDetent('full'); { const f = q('.rt-find input'); if (f) f.focus({ preventScroll: true }); } break;
      case 'ok': adoptRoute(); break;
      case 'cancel': clearTimeout(timer); abortRun(); seq++; state = 'cancelled'; opt = null; render(); break;
      case 'retry': markDirty(0); break;
      case 'locate': MapView.locate((p) => setPoint(pt(p))); break;
      case 'pick': { const box = q('.rt-res'); if (box && box._list && box._list[i]) pickPlace(box._list[i]); break; }
      case 'rmvia': removeVia(vias[i]); break;
      case 'gpx': exportGpx(); break;
      case '3d': if (opt) Timeline.open3d(shown() || opt.an, goalName || 'Route'); break;
    }
  }

  function mount(el) {
    root = el;
    const sc = Sheet.scaffold(el, { title: 'Route planen' });
    titleEl = sc.title; titleEl.classList.add('rt-title');
    titleEl.innerHTML = 'Route planen<small class="rt-sub" hidden></small>';
    subEl = U.$('.rt-sub', titleEl);
    sc.body.classList.add('rt-body');
    sc.body.innerHTML = `<div class="rt-pane"></div><p class="rt-why" hidden></p><p class="rt-warnp" role="note" hidden></p>
      <div class="vgroup rt-track" hidden><div class="vrow tight"><span class="vtext"><b>Spur mit Spitzkehren</b><span>Steile Hänge in Kehren statt gerade</span></span><button type="button" class="vswitch" role="switch" aria-checked="true" aria-label="Spur mit Spitzkehren" data-act="track"><i></i></button></div></div><div class="rt-more" hidden></div>`;
    paneEl = U.$('.rt-pane', sc.body); whyEl = U.$('.rt-why', sc.body); moreEl = U.$('.rt-more', sc.body); warnEl = U.$('.rt-warnp', sc.body);
    trackEl = U.$('.rt-track', sc.body); btnTrack = U.$('[data-act="track"]', sc.body);
    barEl = Sheet.bar('route', 'Route bearbeiten');
    const b = (act, icon, label, cls = '') => `<button type="button" class="abtn${cls}" data-act="${act}">${Icons.ui(icon, 22)}<span>${label}</span></button>`;
    barEl.innerHTML = b('undo', 'undo', 'Rückgängig') + b('wp', 'pin', 'Wegpunkt') + Timeline.button3d('abtn') + b('ok', 'check', 'Fertig', ' pri');
    btnUndo = U.$('[data-act="undo"]', barEl); btnWp = U.$('[data-act="wp"]', barEl); btnOk = U.$('[data-act="ok"]', barEl);
    el.addEventListener('click', onClick);
    barEl.addEventListener('click', onClick);
    CheckUI.bind(el, ckSpec);
    U.bus.on('check:changed', () => { if (active && tl) { renderMore(); drawLines(); } });
    el.addEventListener('input', (e) => { if (e.target.matches('.rt-find input')) { clearTimeout(findTimer); const v = e.target.value; findTimer = setTimeout(() => find(v), FIND_DELAY_MS); } });
    // Umschalter über der Karte (Entwurf: schwebend unter der Kopfzeile)
    seg = Controls.segment({ label: 'Linie auf der Karte', options: VIEWS, value: view, cls: 'rt-seg', onChange: (v) => { view = v; selRow = -1; render(); } });
    floatEl = U.h('<div class="rt-float" hidden></div>');
    floatEl.appendChild(seg.el);
    (U.$('.float-tl') || U.$('.stage') || document.body).appendChild(floatEl);
  }

  return { mount, show, hide, detent: (p) => (p && p.mode === 'draw' ? 'peek' : 'half') };
})();
