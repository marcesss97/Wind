/* ══════════════════════════ 72 · View3D (3D-Ansicht einer Tour im swisstopo-Gelände) ══════════════════════════
   Vollbild-Overlay über dem Planer. CesiumJS wird erst beim ersten Öffnen nachgeladen (nicht Teil der Datei).
   Gelände: swisstopo Terrain Service (Quantized Mesh), Bilder: swisstopo WMTS. Kein Cesium-Ion, kein Token.
   API: View3D.open({line, samples?, cruxes?, name?}), View3D.close(), View3D.isOpen().
   Konstanten in CFG.view3d (K), Farben nur aus Tokens und CFG.risk.
   Leistung (Handy): Profil «mobil»/«desktop» (K.profile), Zeichnen nur auf Anforderung (requestRenderMode), Pixelverhältnis begrenzt,
   Abflug mit gedrosselter Bildrate, Linie vereinfacht, verborgene Ebenen entfernt, WebGL-Kontext beim Schliessen freigegeben,
   Kontextverlust → Meldung mit «Neu laden» statt Absturz. */
const View3D = (() => {
  const K = CFG.view3d;

  let S = null;        // Sitzung (null = geschlossen)
  let loadP = null;    // Promise des Skript-Nachladens
  let seq = 0;

  const tok = (el, n) => getComputedStyle(el).getPropertyValue(n).trim();
  // WebGL-Prüfung einmal; den Prüfkontext sofort freigeben (iOS erlaubt nur wenige gleichzeitige WebGL-Kontexte)
  let glOk = null;
  const webgl = () => {
    if (glOk != null) return glOk;
    try {
      const c = document.createElement('canvas'), g = c.getContext('webgl2') || c.getContext('webgl');
      glOk = !!g;
      if (g) { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    } catch { glOk = false; }
    return glOk;
  };
  // Leistungsprofil: «mobil» bei Fingerbedienung und kleinem Bildschirm oder wenig Gerätespeicher (nicht nach User-Agent)
  let prof = null;
  function profile() {
    if (prof) return prof;
    const P = K.profile, mq = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
    const short = Math.min(screen.width || innerWidth, screen.height || innerHeight);
    const mem = navigator.deviceMemory;
    const mobile = (mq('(pointer: coarse)') && short <= P.mobileMaxPx) || (mem != null && mem <= P.lowMemGb);
    prof = { ...(mobile ? P.mobile : P.desktop), key: mobile ? 'mobile' : 'desktop' };
    return prof;
  }
  const dprCap = () => Math.min(window.devicePixelRatio || 1, profile().dpr);
  const inCH = (p) => p.lat >= K.bounds.s && p.lat <= K.bounds.n && p.lon >= K.bounds.w && p.lon <= K.bounds.e;
  const angDiff = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };

  /* ── Cesium nachladen (einmal; Fehler setzen zurück, damit «Erneut versuchen» geht) ── */
  function loadCesium() {
    if (window.Cesium) return Promise.resolve(window.Cesium);
    if (loadP) return loadP;
    window.CESIUM_BASE_URL = K.cesium.base;
    loadP = new Promise((resolve, reject) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = K.cesium.css;
      document.head.appendChild(css);
      const sc = document.createElement('script');
      sc.src = K.cesium.js; sc.async = true;
      sc.onload = () => (window.Cesium ? resolve(window.Cesium) : reject(new Error('3D-Bibliothek unvollständig geladen')));
      sc.onerror = () => { sc.remove(); css.remove(); reject(new Error('3D-Bibliothek konnte nicht geladen werden (Netz?)')); };
      document.head.appendChild(sc);
    });
    loadP.catch(() => { loadP = null; });
    return loadP;
  }

  /* ── Daten der Tour aufbereiten: Punkte {lat, lon, elev, d, zone, gap} ── */
  async function prepare({ line, samples }) {
    let pts = samples && samples.length > 1 && samples.every((s) => s.lat != null) ? samples : null;
    if (!pts || pts.some((s) => s.elev == null)) {
      const sm = await Terrain.sampleLine(line || pts, K.stepM);
      pts = sm.map((s, i) => ({ ...(pts && pts.length === sm.length ? pts[i] : {}), ...s }));
    }
    let last = null;
    pts = pts.map((s) => { if (s.elev != null) last = s.elev; return { lat: s.lat, lon: s.lon, elev: s.elev != null ? s.elev : last, d: s.d, zone: s.zone == null ? null : s.zone, gap: !!s.gap, slope: s.slope }; });
    const first = pts.find((p) => p.elev != null);
    if (!first) throw new Error('Keine Höhendaten für diese Linie');
    pts.forEach((p) => { if (p.elev == null) p.elev = first.elev; });
    if (pts.some((p) => p.d == null)) { let d = 0; pts.forEach((p, i) => { if (i) d += U.geo.dist(pts[i - 1], p); p.d = d; }); }
    return pts;
  }

  function runs(pts) {
    const out = []; let cur = null, prev = null;
    for (const p of pts) {
      if (p.gap) { cur = null; prev = null; continue; }
      const z = p.zone == null ? -1 : p.zone;
      if (!cur || cur.zone !== z) { cur = { zone: z, pts: prev ? [prev] : [] }; out.push(cur); }
      cur.pts.push(p); prev = p;
    }
    return out.filter((r) => r.pts.length > 1);
  }

  // Linie vereinfachen (Douglas-Peucker, Abweichung ≤ tolM): an das Gelände geklemmte Linien kosten je Stützpunkt; Endpunkte bleiben
  function simplify(list, tolM) {
    if (!tolM || list.length < 3) return list;
    const lat0 = list[0].lat * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
    const xy = list.map((p) => [p.lon * kx, p.lat * ky]);
    const keep = new Uint8Array(list.length); keep[0] = keep[list.length - 1] = 1;
    const stack = [[0, list.length - 1]], t2 = tolM * tolM;
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = xy[a], dx = xy[b][0] - ax, dy = xy[b][1] - ay, L = dx * dx + dy * dy;
      let mi = -1, md = t2;
      for (let i = a + 1; i < b; i++) {
        const px = xy[i][0] - ax, py = xy[i][1] - ay;
        const f = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
        const ex = px - f * dx, ey = py - f * dy, d = ex * ex + ey * ey;
        if (d > md) { md = d; mi = i; }
      }
      if (mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    return list.filter((_, i) => keep[i]);
  }

  /* ── Marker als Canvas (Pixelverhältnis berücksichtigt) ── */
  function canvasFor(w, h) {
    const r = dprCap();
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * r); c.height = Math.ceil(h * r);
    const g = c.getContext('2d'); g.scale(r, r);
    return { c, g, r };
  }
  function roundRect(g, x, y, w, h, rad) {
    g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath();
  }
  const FONT = (el) => tok(el, '--font') || 'system-ui, sans-serif';
  function drawNumber(el, n, fill, textCol) {
    const R = K.pin.r, B = K.pin.border, s = (R + B) * 2;
    const { c, g, r } = canvasFor(s, s);
    g.beginPath(); g.arc(s / 2, s / 2, R + B / 2, 0, 7); g.fillStyle = tok(el, '--map-white'); g.fill();
    g.beginPath(); g.arc(s / 2, s / 2, R - B / 2 + 1, 0, 7); g.fillStyle = fill; g.fill();
    g.font = `${K.pin.font} ${FONT(el)}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = textCol;
    g.fillText(String(n), s / 2, s / 2 + 1);
    return { image: c, scale: 1 / r };
  }
  function drawCallout(el, text, accent) {
    const g0 = canvasFor(10, 10).g;
    g0.font = `${K.pin.label} ${FONT(el)}`;
    const tw = g0.measureText(text).width, h = 26, tail = 8, pad = 11, w = Math.ceil(tw + pad * 2), m = 2;
    const { c, g, r } = canvasFor(w + m * 2, h + tail + m * 2);
    roundRect(g, m, m, w, h, 9);
    g.fillStyle = tok(el, '--map-white'); g.fill(); g.lineWidth = 2; g.strokeStyle = accent; g.stroke();
    g.beginPath(); g.moveTo(m + w / 2 - 6, m + h - 1); g.lineTo(m + w / 2, m + h + tail); g.lineTo(m + w / 2 + 6, m + h - 1); g.closePath();
    g.fillStyle = tok(el, '--map-white'); g.fill(); g.stroke();
    g.fillStyle = tok(el, '--map-white'); g.fillRect(m + w / 2 - 5, m + h - 3, 10, 4);
    g.font = `${K.pin.label} ${FONT(el)}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = tok(el, '--map-ink');
    g.fillText(text, m + w / 2, m + h / 2 + 1);
    return { image: c, scale: 1 / r };
  }
  function drawDot(el) {
    const R = K.pin.dot, s = (R + 4) * 2;
    const { c, g, r } = canvasFor(s, s);
    g.beginPath(); g.arc(s / 2, s / 2, R + 3, 0, 7); g.fillStyle = tok(el, '--map-white'); g.fill();
    g.beginPath(); g.arc(s / 2, s / 2, R - 1, 0, 7); g.fillStyle = tok(el, '--acc'); g.fill();
    return { image: c, scale: 1 / r };
  }

  /* ── Oberfläche ── */
  function build(opts) {
    const el = U.h(`<div class="v3d" role="dialog" aria-modal="true" aria-label="3D-Ansicht">
      <div class="v3d-stage"></div>
      <div class="v3d-top">
        <button class="v3d-btn" type="button" data-act="close" aria-label="3D-Ansicht schliessen">${Icons.ui('close', 22)}</button>
        <div class="v3d-title"></div>
        <button class="v3d-btn v3d-compass" type="button" data-act="north" aria-label="Nach Norden ausrichten">${Icons.ui('compass', 28, 'v3d-needle')}</button>
      </div>
      <div class="v3d-layers"></div>
      <div class="v3d-bottom" hidden>
        <div class="v3d-info" hidden></div>
        <div class="v3d-ctl"><button class="btn btn-primary v3d-play" type="button" data-act="play">Abfliegen</button><div class="v3d-speed"></div></div>
        <div class="v3d-read"><span class="v3d-pos"></span><span class="v3d-attrib">© swisstopo</span></div>
        <div class="v3d-strip" aria-label="Höhenprofil, ziehen setzt die Position"><svg class="v3d-svg" aria-hidden="true"></svg><div class="v3d-mark"><i></i></div></div>
      </div>
      <div class="v3d-state" role="status"></div>
    </div>`);
    U.$('.v3d-title', el).textContent = opts.name || 'Tour in 3D';
    return el;
  }

  function showState(msg, { err = false, retry = false, reload = false, spinner = false } = {}) {
    const st = U.$('.v3d-state', S.el);
    if (!msg) { st.hidden = true; st.innerHTML = ''; return; }
    st.hidden = false; st.className = 'v3d-state' + (err ? ' err' : '');
    const btn = reload ? '<button class="btn btn-primary" type="button" data-act="retry">Neu laden</button>'
      : retry ? '<button class="btn btn-primary" type="button" data-act="retry">Erneut versuchen</button>' : '';
    st.innerHTML = `${spinner ? '<i class="v3d-spin" aria-hidden="true"></i>' : ''}<p>${U.esc(msg)}</p>${btn}`;
  }
  function note(msg) {
    const n = U.$('.v3d-info', S.el);
    if (!msg) { n.hidden = true; return; }
    n.hidden = false; n.textContent = msg;
  }

  /* ── Position auf der Spur ── */
  function at(d) {
    const P = S.pts, n = P.length;
    if (d <= P[0].d) return { ...P[0], i: 0 };
    if (d >= P[n - 1].d) return { ...P[n - 1], i: n - 1 };
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].d <= d) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], f = (d - a.d) / (b.d - a.d || 1);
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, elev: a.elev + (b.elev - a.elev) * f, d, zone: b.zone, slope: b.slope, i: lo };
  }

  function groundH(p) {
    const C = S.C;
    try { const h = S.viewer.scene.globe.getHeight(C.Cartographic.fromDegrees(p.lon, p.lat)); if (h != null && isFinite(h)) return h; } catch { /* Kachel noch nicht da */ }
    return p.elev;
  }

  function paintMarker() {
    const f = S.total ? S.d / S.total : 0;
    S.markEl.style.left = (f * 100) + '%';
    const p = at(S.d);
    const z = p.zone == null ? '' : ` · ${CFG.labels.zone[Math.min(2, p.zone)]}`;
    const txt = `${U.fmt.km(S.d)} von ${U.fmt.km(S.total)} · ${U.fmt.m(p.elev)}${z}`;
    if (txt !== S.posTxt) { S.posTxt = txt; S.posEl.textContent = txt; }   // nur bei Änderung (Abflug: jedes Bild)
    if (S.dotPos) S.dotPos.setValue(S.C.Cartesian3.fromDegrees(p.lon, p.lat, p.elev + K.liftM, undefined, S.dotXyz));
  }

  /* ── Kamera ── */
  function render() { if (S && S.viewer && !S.viewer.isDestroyed()) S.viewer.scene.requestRender(); }

  function overview() {
    const { C, viewer } = S, cam = viewer.camera;
    const P = S.pts, pos = P.map((p) => C.Cartesian3.fromDegrees(p.lon, p.lat, p.elev));
    const bs = C.BoundingSphere.fromPoints(pos);
    const top = P.reduce((m, p) => (p.elev > m.elev ? p : m), P[0]);
    const hdg = U.geo.bearing(P[0], top) + K.overview.headingOff;
    const w = viewer.canvas.clientWidth || 1, h = viewer.canvas.clientHeight || 1;
    const half = Math.atan(Math.tan(cam.frustum.fov / 2) * Math.min(1, w / h));
    const range = Math.max(bs.radius / Math.sin(half) * K.overview.fill, 900);
    cam.lookAt(bs.center, new C.HeadingPitchRange(C.Math.toRadians(hdg), C.Math.toRadians(K.overview.pitch), range));
    cam.lookAtTransform(C.Matrix4.IDENTITY);
    render();
  }

  // Kamera hinter dem Punkt bei Strecke d, Blick in Gehrichtung
  function frame(d, dt) {
    const { C, viewer } = S;
    const p = at(d), a = at(d - K.fly.lookM), b = at(d + K.fly.lookM);
    const want = C.Math.toRadians(U.geo.bearing(a, b));
    if (S.hdg == null || dt == null) S.hdg = want;
    else S.hdg += angDiff(S.hdg, want) * (1 - Math.exp(-dt / K.fly.smoothS));
    const target = C.Cartesian3.fromDegrees(p.lon, p.lat, groundH(p) + K.fly.liftM);
    viewer.camera.lookAt(target, new C.HeadingPitchRange(S.hdg, S.pitch, S.range));
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
    S.fixed = true;
  }

  function setPos(d, { follow = true, smooth = false, dt = null } = {}) {
    S.d = U.clamp(d, 0, S.total);
    paintMarker();
    if (follow) frame(S.d, smooth ? dt : null);
    render();
  }

  function play() {
    if (S.playing) return;
    if (S.d >= S.total - 1) S.d = 0;
    S.playing = true; S.last = null; S.hdg = null;
    U.$('.v3d-play', S.el).textContent = 'Pause';
    S.raf = requestAnimationFrame(tick);
  }
  function pause() {
    if (!S || !S.playing) return;
    S.playing = false; cancelAnimationFrame(S.raf);
    U.$('.v3d-play', S.el).textContent = S.d >= S.total - 1 ? 'Nochmals' : 'Abfliegen';
  }
  // Abflug: ein Schritt je Bild des Browsers, auf dem Handy höchstens prf.flyFps Bilder/s (jeder Schritt zeichnet die Szene neu)
  function tick(t) {
    if (!S || !S.playing) return;
    S.raf = requestAnimationFrame(tick);
    const fps = S.prf.flyFps;
    if (fps && S.last != null && t - S.last < 1000 / fps - 2) return;
    const dt = S.last == null ? 0 : Math.min((t - S.last) / 1000, K.fly.maxDt);
    S.last = t;
    setPos(S.d + K.fly.speedMps * S.speed * dt, { smooth: true, dt: S.hdg == null ? null : dt });
    if (S.d >= S.total) pause();
  }

  function north() {
    const { C, viewer } = S, cam = viewer.camera, cv = viewer.canvas;
    const ray = cam.getPickRay(new C.Cartesian2(cv.clientWidth / 2, cv.clientHeight / 2));
    const hit = ray && viewer.scene.globe.pick(ray, viewer.scene);
    if (!hit) { cam.flyTo({ destination: cam.position, orientation: { heading: 0, pitch: cam.pitch, roll: 0 }, duration: K.camMs }); return; }
    const range = C.Cartesian3.distance(cam.position, hit);
    pause();
    cam.flyToBoundingSphere(new C.BoundingSphere(hit, 0), { offset: new C.HeadingPitchRange(0, cam.pitch, range), duration: K.camMs });
  }

  function zoomAt(x, y) {
    const { C, viewer } = S, cam = viewer.camera;
    const ray = cam.getPickRay(new C.Cartesian2(x, y));
    const hit = ray && viewer.scene.globe.pick(ray, viewer.scene);
    if (!hit) return;
    const range = Math.max(C.Cartesian3.distance(cam.position, hit) * K.dblFactor, K.zoom.min * 2);
    pause();
    cam.flyToBoundingSphere(new C.BoundingSphere(hit, 0), { offset: new C.HeadingPitchRange(cam.heading, cam.pitch, range), duration: K.camMs });
  }

  /* ── Ebenen ── */
  // Ebenen werden beim Ausblenden entfernt (nicht nur verborgen): sonst bleiben ihre Bilder in allen zwischengespeicherten Kacheln im Grafikspeicher
  function dropLayer(k) { const l = S.layers[k]; if (!l) return; S.layers[k] = null; try { S.viewer.imageryLayers.remove(l, true); } catch { /* weg */ } }
  function imagery(key) {
    const { C, viewer } = S, L = K.layers[key];
    const prov = new C.UrlTemplateImageryProvider({
      url: CFG.wmts(L.layer, L.ext), maximumLevel: L.max, minimumLevel: 0,
      rectangle: C.Rectangle.fromDegrees(K.bounds.w, K.bounds.s, K.bounds.e, K.bounds.n), credit: '',
    });
    const layer = viewer.imageryLayers.addImageryProvider(prov);
    if (L.alpha != null) layer.alpha = L.alpha;
    return layer;
  }
  function setBase(key) {
    S.base = key;
    for (const k of ['karte', 'foto']) {
      if (k === key && !S.layers[k]) { S.layers[k] = imagery(k); S.viewer.imageryLayers.lowerToBottom(S.layers[k]); }
      if (k !== key) dropLayer(k);
    }
    U.store.set('view3d.base', key);
    render();
  }
  function setSlope(on) {
    S.slope = on;
    if (on && !S.layers.slope) S.layers.slope = imagery('slope');
    if (!on) dropLayer('slope');
    const b = U.$('[data-act="slope"]', S.el);
    b.setAttribute('aria-pressed', String(on));
    U.store.set('view3d.slope', on);
    render();
  }

  /* ── Höhenprofil-Streifen ── */
  function drawStrip() {
    const strip = U.$('.v3d-strip', S.el), svg = U.$('.v3d-svg', S.el);
    const W = strip.clientWidth, H = strip.clientHeight;
    if (!W || !H) return;
    const P = S.pts;
    let lo = Infinity, hi = -Infinity;
    for (const p of P) { if (p.elev < lo) lo = p.elev; if (p.elev > hi) hi = p.elev; }
    const x = (d) => (d / (S.total || 1)) * W, y = (e) => H - 5 - ((e - lo) / (hi - lo || 1)) * (H - 12);
    const area = `M0,${H} ` + P.map((p) => `L${x(p.d).toFixed(1)},${y(p.elev).toFixed(1)}`).join(' ') + ` L${W},${H} Z`;
    const col = runs(P).map((r) => `<polyline points="${r.pts.map((p) => `${x(p.d).toFixed(1)},${y(p.elev).toFixed(1)}`).join(' ')}" style="stroke:${r.zone < 0 ? 'var(--acc)' : Icons.zoneColor(r.zone)}"/>`).join('');
    // Lücken (Sprung > 500 m, keine Bewertung) bleiben im Profil sichtbar: gestrichelt in neutraler Farbe, damit die ganze Linie zu sehen ist
    const bridge = P.map((p, i) => (i && (p.gap || P[i - 1].gap) ? `<line class="v3d-gap" x1="${x(P[i - 1].d).toFixed(1)}" y1="${y(P[i - 1].elev).toFixed(1)}" x2="${x(p.d).toFixed(1)}" y2="${y(p.elev).toFixed(1)}"/>` : '')).join('');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<path class="v3d-area" d="${area}"/>${bridge}${col}`;
  }

  function wireStrip() {
    const strip = U.$('.v3d-strip', S.el);
    let on = false;
    const set = (e) => { const r = strip.getBoundingClientRect(); setPos(((e.clientX - r.left) / r.width) * S.total); };
    strip.addEventListener('pointerdown', (e) => { on = true; pause(); strip.setPointerCapture(e.pointerId); set(e); e.preventDefault(); });
    strip.addEventListener('pointermove', (e) => { if (on) set(e); });
    const end = () => { on = false; };
    strip.addEventListener('pointerup', end); strip.addEventListener('pointercancel', end);
    strip.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (step) { pause(); setPos(S.d + step * S.total / 50); e.preventDefault(); }
    });
    strip.tabIndex = 0;
  }

  /* ── Gesten auf der Karte: Berühren hält den Flug an, Doppeltipp zoomt ── */
  function wireStage() {
    const cv = S.viewer.canvas;
    let down = null, lastTap = null;
    cv.addEventListener('pointerdown', (e) => { pause(); down = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; }, true);
    cv.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > K.moveSlop) down.moved = true; }, true);
    cv.addEventListener('pointerup', (e) => {
      if (!down || e.pointerId !== down.id) { down = null; return; }
      const tap = !down.moved; down = null;
      if (!tap) { lastTap = null; return; }
      const now = performance.now();
      if (lastTap && now - lastTap.t < K.tapMs && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < K.tapPx) {
        lastTap = null;
        const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top);
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }, true);
    cv.addEventListener('pointercancel', () => { down = null; }, true);
    const { C, viewer } = S;
    viewer.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    viewer.screenSpaceEventHandler.setInputAction((m) => {
      const hit = viewer.scene.pick(m.position);
      const c = hit && hit.id && hit.id.v3dCrux;
      if (c) note(`Schlüsselstelle ${c.n} · steilste Stelle ${U.fmt.deg(c.maxSteep)}${c.zone != null ? ' · ' + CFG.labels.zone[Math.min(2, c.zone)] : ''}`);
      else note('');
    }, C.ScreenSpaceEventType.LEFT_CLICK);
  }

  /* ── WebGL-Kontext verloren: Ansicht anhalten, verständliche Meldung, «Neu laden» baut die Szene neu auf ── */
  function lost() {
    if (!S || S.lost) return;
    S.lost = true;
    pause();
    U.$('.v3d-bottom', S.el).hidden = true; U.$('.v3d-layers', S.el).hidden = true;
    showState('Die 3D-Ansicht wurde vom Gerät beendet, meist weil der Grafikspeicher knapp wurde. Andere Apps oder Tabs schliessen hilft.', { err: true, reload: true });
  }

  /* ── Szene aufbauen ── */
  async function buildScene(C) {
    const el = S.el, stage = U.$('.v3d-stage', el), prf = S.prf;
    const viewer = new C.Viewer(stage, {
      animation: false, baseLayerPicker: false, fullscreenButton: false, geocoder: false, homeButton: false, infoBox: false,
      sceneModePicker: false, selectionIndicator: false, timeline: false, navigationHelpButton: false, vrButton: false,
      baseLayer: false, skyBox: false, scene3DOnly: true, shouldAnimate: false,
      requestRenderMode: true, maximumRenderTimeChange: Infinity, msaaSamples: prf.msaa,
      creditContainer: U.h('<div hidden></div>'), useBrowserRecommendedResolution: false, showRenderLoopErrors: false,
    });
    S.viewer = viewer;
    // Cesium zeichnet mit devicePixelRatio × resolutionScale Pixeln: Skala so wählen, dass das Ergebnis höchstens prf.dpr ist
    // (vorher resolutionScale = 2 → iPhone 3 × 2 = 6-fache Pixeldichte, rund 9 Mio. Pixel je Bild)
    viewer.resolutionScale = dprCap() / (window.devicePixelRatio || 1);
    const scene = viewer.scene;
    // Kontextverlust (iOS/Android beenden WebGL bei knappem Grafikspeicher) und Zeichenfehler: Meldung statt Absturz
    const cv = viewer.canvas;
    S.onLost = (e) => { if (e && e.preventDefault) e.preventDefault(); lost(); };
    cv.addEventListener('webglcontextlost', S.onLost, false);
    scene.renderError.addEventListener(() => lost());
    scene.globe.maximumScreenSpaceError = prf.sse;
    scene.globe.tileCacheSize = prf.cache;
    scene.globe.preloadSiblings = false;
    scene.globe.depthTestAgainstTerrain = true;
    if (scene.postProcessStages && scene.postProcessStages.fxaa) scene.postProcessStages.fxaa.enabled = false;
    scene.globe.baseColor = C.Color.fromCssColorString(tok(el, '--fill') || '#eef1f3');
    scene.backgroundColor = C.Color.fromCssColorString(tok(el, '--bg') || '#10161c');
    scene.screenSpaceCameraController.minimumZoomDistance = K.zoom.min;
    scene.screenSpaceCameraController.maximumZoomDistance = K.zoom.max;
    scene.camera.percentageChanged = 0.01;
    S.pitch = C.Math.toRadians(K.fly.pitch); S.range = K.fly.range;

    // Gelände (Fehler: flach weiter, mit Hinweis)
    try { viewer.terrainProvider = await C.CesiumTerrainProvider.fromUrl(K.terrain, { requestVertexNormals: prf.normals }); }
    catch { note('Geländemodell nicht erreichbar – flache Darstellung.'); }
    if (!S || S.viewer !== viewer) return;

    S.layers = {};
    setBase(U.store.get('view3d.base', 'karte') === 'foto' ? 'foto' : 'karte');
    const segs = U.$('.v3d-layers', el);
    segs.innerHTML = ''; segs.hidden = false;   // «Neu laden» baut die Szene erneut auf
    S.baseSeg = Controls.segment({ label: 'Grundkarte', options: [{ v: 'karte', label: 'Karte' }, { v: 'foto', label: 'Luftbild' }], value: S.base, onChange: setBase, cls: 'v3d-seg' });
    segs.appendChild(S.baseSeg.el);
    segs.appendChild(U.h('<button type="button" class="v3d-chip" data-act="slope" aria-pressed="false">Hangneigung</button>'));
    if (U.store.get('view3d.slope', false)) setSlope(true);

    // Linie: weisser Rand darunter, Zonenabschnitte darüber, an das Gelände geklemmt
    const clamp = K.clamp && C.GroundPolylinePrimitive.isSupported(scene);
    const pos = (list) => simplify(list, K.simplifyM).map((p) => C.Cartesian3.fromDegrees(p.lon, p.lat, clamp ? 0 : p.elev + K.liftM));
    const white = C.Color.fromCssColorString(tok(el, '--map-white') || '#fff');
    const segsAll = []; let cur = [];
    for (const p of S.pts) { if (p.gap) { if (cur.length > 1) segsAll.push(cur); cur = []; } else cur.push(p); }
    if (cur.length > 1) segsAll.push(cur);
    const line = (list, color, width, z) => viewer.entities.add({ polyline: { positions: pos(list), width, material: color, clampToGround: clamp, zIndex: z } });
    segsAll.forEach((l) => line(l, white, K.widthOut, 1));
    const accent = C.Color.fromCssColorString(tok(el, '--acc'));
    runs(S.pts).forEach((r) => line(r.pts, r.zone < 0 ? accent : C.Color.fromCssColorString(Icons.zoneColor(r.zone)), K.widthLine, 2));

    // Start, Gipfel, Schlüsselstellen
    const bb = (p, art, extra) => viewer.entities.add({ position: C.Cartesian3.fromDegrees(p.lon, p.lat, clamp ? 0 : p.elev + K.liftM), billboard: { image: art.image, scale: art.scale, heightReference: clamp ? C.HeightReference.CLAMP_TO_GROUND : C.HeightReference.NONE, disableDepthTestDistance: Number.POSITIVE_INFINITY, ...extra } });
    const P = S.pts, top = P.reduce((m, p) => (p.elev > m.elev ? p : m), P[0]);
    const ink = tok(el, '--ink'), acc = tok(el, '--acc');
    bb(P[0], drawCallout(el, 'Start', acc), { verticalOrigin: C.VerticalOrigin.BOTTOM });
    bb(top, drawCallout(el, `Gipfel · ${U.fmt.m(top.elev)}`, ink), { verticalOrigin: C.VerticalOrigin.BOTTOM });
    for (const c of [...S.cruxes].sort((a, b) => (a.maxSteep || 0) - (b.maxSteep || 0))) {   // steilste zuoberst
      const z = c.zone == null ? 0 : Math.min(2, c.zone);
      const e = bb(c, drawNumber(el, c.n, Icons.zoneColor(z), z === 1 ? tok(el, '--map-ink') : tok(el, '--map-white')), { verticalOrigin: C.VerticalOrigin.CENTER });
      e.v3dCrux = c;
    }
    // Positionspunkt: eine Positionseigenschaft, die beim Abflug nur neu gesetzt wird (kein neues Objekt je Bild)
    S.dotXyz = new C.Cartesian3();
    S.dotPos = new C.ConstantPositionProperty(C.Cartesian3.fromDegrees(P[0].lon, P[0].lat, P[0].elev + K.liftM));
    const dot = drawDot(el);
    viewer.entities.add({ position: S.dotPos, billboard: { image: dot.image, scale: dot.scale, disableDepthTestDistance: Number.POSITIVE_INFINITY, heightReference: C.HeightReference.NONE } });

    // Kompass und Zustand der Kamera
    const needle = U.$('.v3d-needle', el);
    let lastH = null;
    S.off = scene.postRender.addEventListener(() => {
      const h = Math.round(C.Math.toDegrees(viewer.camera.heading) * 2) / 2;
      if (h !== lastH) { lastH = h; needle.style.transform = `rotate(${-h}deg)`; }
    });

    wireStage();
    U.$('.v3d-bottom', el).hidden = false;
    S.speedSeg = Controls.segment({ label: 'Geschwindigkeit', options: K.fly.speeds.map((v) => ({ v, label: v + '×' })), value: S.speed, onChange: (v) => { S.speed = +v; }, cls: 'v3d-seg' });
    U.$('.v3d-speed', el).replaceChildren(S.speedSeg.el);
    if (!S.stripWired) { S.stripWired = true; wireStrip(); }
    drawStrip(); paintMarker();
    overview();
  }

  /* ── Öffnen / Schliessen ── */
  async function open(opts = {}) {
    if (S) close({ silent: true });
    const id = ++seq;
    const el = build(opts);
    S = { id, el, pts: null, cruxes: [], d: 0, total: 0, speed: 1, playing: false, viewer: null, C: null, prf: profile(),
      markEl: U.$('.v3d-mark', el), posEl: U.$('.v3d-pos', el), posTxt: '' };
    el.classList.add('v3d-' + S.prf.key);
    document.body.appendChild(el);
    document.body.classList.add('v3d-on');
    try { history.pushState({ v3d: 1 }, '', location.href); S.pushed = true; } catch { /* Sandbox */ }
    S.onPop = () => { if (S) { S.pushed = false; close({ silent: true }); } };
    S.onKey = (e) => { if (e.key === 'Escape') close(); };
    S.onResize = () => { if (S && S.pts && S.viewer) { drawStrip(); paintMarker(); render(); } };
    S.onVis = () => { if (document.hidden) pause(); else render(); };   // im Hintergrund nicht weiterfliegen
    document.addEventListener('visibilitychange', S.onVis);
    window.addEventListener('popstate', S.onPop);
    document.addEventListener('keydown', S.onKey);
    window.addEventListener('resize', S.onResize);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') close();
      else if (a === 'north') north();
      else if (a === 'play') (S.playing ? pause : play)();
      else if (a === 'slope') setSlope(b.getAttribute('aria-pressed') !== 'true');
      else if (a === 'retry') { showState('3D-Ansicht wird geladen …', { spinner: true }); start(opts, id); }
    });
    start(opts, id);
  }

  async function start(opts, id) {
    const alive = () => S && S.id === id;
    try {
      showState('3D-Ansicht wird geladen …', { spinner: true });
      const line = opts.line && opts.line.length > 1 ? opts.line : opts.samples;
      if (!line || line.length < 2) throw new Error('Keine Linie für die 3D-Ansicht');
      if (!line.some(inCH)) { showState('Die 3D-Karte deckt nur die Schweiz ab. Diese Tour liegt ausserhalb.', { err: true }); return; }
      if (!webgl()) { showState('Dieses Gerät oder dieser Browser unterstützt WebGL nicht. Die 3D-Ansicht ist deshalb nicht verfügbar.', { err: true }); return; }
      S.pts = await prepare({ line: opts.line, samples: opts.samples });
      if (!alive()) return;
      S.total = S.pts[S.pts.length - 1].d || 1;
      S.cruxes = (opts.cruxes || []).map((c, i) => {
        let p = c;
        if (p.lat == null && c.i0 != null && opts.samples) p = opts.samples[Math.min(opts.samples.length - 1, (c.i0 + c.i1) >> 1)];
        return p && p.lat != null ? { lat: p.lat, lon: p.lon, n: c.n != null ? c.n : i + 1, zone: c.zone, maxSteep: c.maxSteep } : null;
      }).filter(Boolean);
      const C = await loadCesium();
      if (!alive()) return;
      S.C = C;
      if (S.viewer) { freeViewer(S); U.$('.v3d-stage', S.el).innerHTML = ''; }
      S.lost = false;
      await buildScene(C);
      if (!alive()) return;
      showState('');
    } catch (e) {
      if (!alive()) return;
      showState((e && e.message) || '3D-Ansicht nicht möglich', { err: true, retry: true });
    }
  }

  // Viewer zerstören und den WebGL-Kontext sofort freigeben (sonst wächst der Grafikspeicher mit jedem Öffnen; iOS beendet dann die Seite)
  function freeViewer(s) {
    const v = s.viewer; s.viewer = null;
    try { if (s.off) s.off(); } catch { /* weg */ }
    s.off = null; s.dotPos = null;
    if (!v) return;
    let cv = null, gl = null;
    try { cv = v.canvas; gl = v.scene && v.scene.context && v.scene.context._gl; } catch { /* weg */ }
    try { if (cv && s.onLost) cv.removeEventListener('webglcontextlost', s.onLost, false); } catch { /* weg */ }
    try { if (!v.isDestroyed()) v.destroy(); } catch { /* weg */ }
    try { if (gl && !gl.isContextLost()) { const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } catch { /* weg */ }
    try { if (cv) { cv.width = 1; cv.height = 1; } } catch { /* weg */ }   // Safari gibt den Zeichenpuffer so sofort frei
  }

  function close(o = {}) {
    if (!S) return;
    const s = S; S = null;
    cancelAnimationFrame(s.raf);
    window.removeEventListener('popstate', s.onPop);
    document.removeEventListener('keydown', s.onKey);
    window.removeEventListener('resize', s.onResize);
    document.removeEventListener('visibilitychange', s.onVis);
    freeViewer(s);
    s.el.remove();
    document.body.classList.remove('v3d-on');
    // Cesium/Fokus kann die Seite beim Öffnen verschieben: Scroll zurücksetzen
    try { const a = document.querySelector('#app'); if (a) a.scrollTop = 0; const se = document.scrollingElement; if (se) se.scrollTop = 0; } catch { /* weg */ }
    if (s.pushed && !o.silent) { try { history.back(); } catch { /* Sandbox */ } }
  }

  return { open, close, isOpen: () => !!S };
})();
