/* ══════════════════════════ 52 · Karte (Leaflet) ══════════════════════════ */
const MapView = (() => {
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const BADGE_ZOOM = 9, CAM_ZOOM = 9, ACC_ZOOM = 8, MAX_MARKERS = 300;
  const TOP_PAD = 64, EDGE_PAD = 24;   // verdeckter Streifen oben (Bulletin-Chip, Knöpfe) und Rand für fit/flyTo, px
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const ll = (p) => [p.lat, p.lon];

  let map = null, base = null, baseId = null;
  const tileLayers = new Map();   // id → L.TileLayer (Ebenen aus CFG.overlays)
  const routes = new Map();       // id → L.LayerGroup
  const markers = new Map();      // id → L.Marker
  let clickMode = null;           // Klick-Modus (z. B. Zeichnen): übernimmt Kartenklicks statt Pin und 'point'
  const on = {};                  // Ebene → ein
  let inset = { bottom: 0, left: 0 }, pendingFit = null;   // vom Sheet verdeckter Bereich (px), anstehender Kartenausschnitt
  let accList = [], grmLayer = null, webcamSeq = 0, winterMode = null; // winterMode: 'measure' | 'powder' | null (WinterLayers.modes)

  /* ── Hinweis (Toast) ── */
  let toastTimer = 0;
  function toast(msg, { error = false } = {}) {
    const t = U.$('#toast');
    t.textContent = msg;
    t.className = 'toast' + (error ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
  }

  /* ── Zustand der Ebenen ── */
  const SPECIAL = [
    { id: 'bulletin', name: 'Lawinenbulletin', dflt: true },
    { id: 'webcams', name: 'Webcams' },
    { id: 'accidents', name: 'Lawinenunfälle' },
    { id: 'grm', name: 'Risiko nach GRM', note: `ab Zoomstufe ${CFG.grmLayerMinZoom}` },
  ];
  function loadState() {
    const s = U.store.get('layers', {}) || {};
    baseId = CFG.base.some((b) => b.id === s.base) ? s.base : CFG.base[0].id;
    CFG.overlays.forEach((o) => { on[o.id] = s.on && o.id in s.on ? !!s.on[o.id] : !!o.on; });
    SPECIAL.forEach((o) => { on[o.id] = s.on && o.id in s.on ? !!s.on[o.id] : !!o.dflt; });
    winterMode = WinterLayers.modes.some((m) => m.id === s.winter) ? s.winter : null;
  }
  const saveState = () => U.store.set('layers', { base: baseId, on, winter: winterMode });

  /* ── Grundkarte und Kachel-Ebenen ── */
  const tiles = (url, extra) => L.tileLayer(url, { errorTileUrl: BLANK, maxNativeZoom: 18, crossOrigin: true, ...extra });
  function setBase(id) {
    baseId = id;
    if (base) map.removeLayer(base);
    base = tiles(CFG.base.find((b) => b.id === id).url, { zIndex: 1 }).addTo(map);
    saveState();
  }

  /* ── Bulletin: Flächen + Zahl-Badges ── */
  let bulGroup = null, badgeGroup = null, fitGroup = null, bulletin = null, bulletinFailed = false, chipPoint = null, chipTimer = 0;
  const polys = [];
  const BULLETIN_FILL = CFG.bulletinFill.over, BULLETIN_FILL_UNDER = CFG.bulletinFill.under;
  // Ab der Zoomstufe der GRM-Ebene (Gelände ist dann lesbar) und unter den Eignungsflächen der Trefferliste treten die Bulletin-Flächen zurück:
  // sonst liegt bei Stufe 4 ein rotes Tuch über der ganzen Karte und deckt Linien und Marker zu
  const bulletinFill = () => (map.getZoom() >= CFG.grmLayerMinZoom || fitGroup ? BULLETIN_FILL_UNDER : BULLETIN_FILL);
  const regionOp = () => (map.getZoom() >= CFG.grmLayerMinZoom ? CFG.bulletinFill.under : CFG.bulletinFill.region);
  const syncFill = () => { polys.forEach((p) => p.setStyle({ fillOpacity: bulletinFill() })); if (fitGroup) fitGroup.eachLayer((l) => l.setStyle({ fillOpacity: regionOp() })); };
  function centroid(region) {
    let best = null;
    for (const poly of region.rings) {
      const ring = poly[0], pts = ring.length;
      let a = 0, cx = 0, cy = 0;
      for (let i = 0, j = pts - 1; i < pts; j = i++) { const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]; a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f; }
      if (!best || Math.abs(a) > Math.abs(best.a)) best = { a, c: a ? [cx / (3 * a), cy / (3 * a)] : ring[0], poly };
    }
    if (!best) return null;
    const [lon, lat] = best.c;
    if (U.geo.pointInRings(lat, lon, best.poly)) return { lat, lon };
    const r = best.poly[0], m = r.reduce((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
    return { lat: m[1], lon: m[0] };
  }
  async function buildBulletin() {
    const data = await Bulletin.load();
    bulGroup = L.layerGroup();
    badgeGroup = L.layerGroup();
    const border = cssVar('--map-ink');
    for (const r of data.regions) {
      const color = (CFG.levels[r.level] || CFG.levels[0]).color;
      polys.push(L.polygon(r.rings.map((poly) => poly.map((ring) => ring.map(([lon, lat]) => [lat, lon]))), {
        fillColor: color, fillOpacity: bulletinFill(), color: border, weight: 0.7, opacity: 0.55, interactive: false, smoothFactor: 1.5,
      }).addTo(bulGroup));
      const c = r.level ? centroid(r) : null;
      if (c) L.marker(ll(c), {
        interactive: false, keyboard: false,
        icon: L.divIcon({ className: 'mk', iconSize: [0, 0], html: `<div class="mk-badge lv-${r.level}">${r.level}${Icons.subMark(r.sub)}</div>` }),
      }).addTo(badgeGroup);
    }
  }
  const WEEKDAY = new Intl.DateTimeFormat('de-CH', { timeZone: U.TZ, weekday: 'short' });
  /* ── Bulletin-Chip (oben links): Gefahrenstufe am gewählten Punkt, sonst in der Kartenmitte; gültig bis … ── */
  function syncChip() {
    const chip = U.$('#bulletin-chip');
    if (!chip) return;
    if (!bulletin) {
      chip.hidden = !bulletinFailed;
      if (bulletinFailed) { chip.className = 'chip-bulletin lv-0'; U.$('.cb-lv', chip).textContent = '–'; U.$('.cb-name', chip).textContent = 'Bulletin'; U.$('.cb-sub', chip).textContent = 'nicht verfügbar'; }
      return;
    }
    const c = map.getCenter(), p = chipPoint || { lat: c.lat, lon: c.lng };
    const region = Bulletin.regionAt(p.lat, p.lon);
    const lv = region ? region.level : 0;
    chip.hidden = false;
    chip.className = `chip-bulletin lv-${lv}`;
    U.$('.cb-lv', chip).textContent = lv ? `${lv}${Icons.subMark(region.sub)}` : '–';
    U.$('.cb-name', chip).textContent = lv ? Icons.levelName(lv) : 'Kein Bulletin';
    U.$('.cb-sub', chip).textContent = lv ? `bis ${WEEKDAY.format(bulletin.validTo).replace('.', '')} ${U.fmt.time(bulletin.validTo)}` : 'hier keine Angabe';
    chip.setAttribute('aria-label', `Lawinenbulletin: ${lv ? Icons.levelLabel(lv, region.sub) : 'kein Bulletin'}. Lage öffnen`);
  }
  const syncChipSoon = () => { clearTimeout(chipTimer); chipTimer = setTimeout(syncChip, 250); };

  function syncBadges() {
    if (!bulGroup) return;
    const show = on.bulletin && map.getZoom() >= BADGE_ZOOM;
    if (show && !map.hasLayer(badgeGroup)) badgeGroup.addTo(map);
    if (!show && map.hasLayer(badgeGroup)) map.removeLayer(badgeGroup);
  }

  /* ── Marker-Ebenen (nur sichtbarer Ausschnitt) ── */
  const bounds = () => map.getBounds().pad(0.15);
  const inB = (b, p) => b.contains([p.lat, p.lon]);
  const icon = (cls, html, size = [28, 28]) => L.divIcon({ className: 'mk ' + cls, html, iconSize: size });

  const layers = {};
  const group = (id) => layers[id] || (layers[id] = L.layerGroup());

  function renderWebcams() {
    const g = group('webcams'), my = ++webcamSeq;
    if (!on.webcams || map.getZoom() < CAM_ZOOM) { g.clearLayers(); return; }
    const c = map.getCenter(), km = Math.min(200, U.geo.dist({ lat: c.lat, lon: c.lng }, { lat: map.getBounds().getNorth(), lon: map.getBounds().getEast() }) / 1000);
    Webcams.near(c.lat, c.lng, { km, n: MAX_MARKERS }).then((list) => {
      if (my !== webcamSeq || !on.webcams) return;
      g.clearLayers();
      list.forEach((w) => L.marker(ll(w), { icon: icon('mk-icon', Icons.icon('camera', 16)), title: w.name })
        .bindPopup(`<b>${U.esc(w.name)}</b><br><a href="${U.esc(w.url)}" target="_blank" rel="noopener">Webcam öffnen</a>`).addTo(g));
    }).catch((e) => { if (my === webcamSeq) toast(e.message, { error: true }); });
  }
    function renderAccidents() {
    const g = group('accidents');
    g.clearLayers();
    if (!on.accidents || map.getZoom() < ACC_ZOOM) return;
    const b = bounds();
    (accList).filter((a) => inB(b, a)).slice(0, MAX_MARKERS).forEach((a) => {
      L.marker(ll(a), { icon: icon(`mk-icon danger${a.dead ? ' dead' : ''}`, Icons.icon('warning', 16)), title: 'Lawinenunfall' })
        .bindPopup(`<b>Lawinenunfall ${U.fmt.date(a.date)}</b><br>${U.esc(a.activity)}${a.ele ? ' · ' + U.fmt.m(a.ele) : ''}<br>Erfasst ${a.caught} · Verschüttet ${a.buried} · Tote ${a.dead}`).addTo(g);
    });
  }
  const refreshMarkers = () => { renderAccidents(); renderWebcams(); syncBadges(); };

  /* ── Ebenen ein-/ausschalten ── */
  // Bulletin-Chip nur bei eingeschalteter Bulletin-Ebene; die Messwerte-Card (Winter-Ebene) steht darunter
  const addTo = (l) => { if (!map.hasLayer(l)) l.addTo(map); };
  async function apply(id) {
    try {
      if (id === 'bulletin') {
        if (on.bulletin) { if (!bulGroup) await buildBulletin(); if (on.bulletin) { addTo(bulGroup); syncBadges(); } }
        else { if (bulGroup) map.removeLayer(bulGroup); syncBadges(); }
      } else if (id === 'accidents') {
        if (on.accidents && !accList.length) accList = await Accidents.load();
        addTo(group('accidents')); renderAccidents();
      } else if (id === 'webcams') { addTo(group('webcams')); renderWebcams(); }
      else if (id === 'grm') {
        if (on.grm) { grmLayer = grmLayer || GrmLayer.create({ pane: 'grm' }); addTo(grmLayer); } else if (grmLayer) map.removeLayer(grmLayer);
        syncFill();
      } else {
        const o = CFG.overlays.find((x) => x.id === id);
        if (!o) return;
        let l = tileLayers.get(id);
        if (!l) { l = tiles(o.url, { opacity: o.opacity, zIndex: 10 + CFG.overlays.indexOf(o), maxNativeZoom: o.maxN ?? 17, minNativeZoom: o.minN ?? 0 }); tileLayers.set(id, l); }
        if (on[id]) addTo(l); else map.removeLayer(l);
      }
    } catch (e) {
      toast(e.message || 'Ebene konnte nicht geladen werden', { error: true });
    }
  }

  /* ── Ebenen-Card ── */
  function buildLayersCard() {
    // Zeile im iOS-Stil: natives Radio/Kontrollkästchen (unsichtbar, bedienbar) + Häkchen rechts bei Auswahl
    const row = (type, name, id, checked, note, group = id) => `<label class="ios-row"><input type="${type}" name="${group}" value="${id}"${checked ? ' checked' : ''}><span class="ios-t">${U.esc(name)}${note ? `<small>${U.esc(note)}</small>` : ''}</span><span class="ios-check">${Icons.ui('check', 18)}</span></label>`;
    U.$('#layers-base').innerHTML = CFG.base.map((b) => row('radio', b.name, b.id, b.id === baseId, '', 'base')).join('');
    U.$('#layers-winter').innerHTML = [{ id: '', name: 'Aus' }, ...WinterLayers.modes].map((m) => row('radio', m.name, m.id, (m.id || null) === winterMode, m.note, 'winter')).join('');
    U.$('#layers-over').innerHTML = [...CFG.overlays, ...SPECIAL].map((o) => row('checkbox', o.name, o.id, on[o.id], o.note)).join('');
    U.$('#layers-base').addEventListener('change', (e) => setBase(e.target.value));
    U.$('#layers-winter').addEventListener('change', (e) => { winterMode = e.target.value || null; saveState(); WinterLayers.set(winterMode); });
    U.$('#layers-over').addEventListener('change', (e) => { on[e.target.value] = e.target.checked; saveState(); apply(e.target.value); });
    const btn = U.$('#layers-btn'), card = U.$('#layers-card');
    const toggle = (open) => { card.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
    btn.addEventListener('click', () => toggle(card.hidden));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !card.hidden) { toggle(false); btn.focus(); } });
    document.addEventListener('pointerdown', (e) => { if (!card.hidden && !e.target.closest('#layers-card, #layers-btn')) toggle(false); });
  }

  /* ── Öffentliche Funktionen ── */
  // Karte so verschieben, dass der Punkt in der Mitte des nicht vom Sheet verdeckten Bereichs liegt
  function visibleCenter(lat, lon, zoom) {
    const pt = map.project([lat, lon], zoom);
    return map.unproject(pt.add([-inset.left / 2, inset.bottom / 2 - TOP_PAD / 2 + 0]), zoom);
  }
  function flyTo(lat, lon, zoom) {
    const z = zoom ?? Math.max(map.getZoom(), 12);
    map.flyTo(visibleCenter(lat, lon, z), z, { duration: 0.8 });
  }
  const fitPad = () => ({ paddingTopLeft: [EDGE_PAD + inset.left, TOP_PAD], paddingBottomRight: [EDGE_PAD, EDGE_PAD + inset.bottom] });

  /* Vom Sheet verdeckter Bereich {bottom, left} in px: Kontrollen, Attribution, fit und flyTo weichen aus */
  function setInsets({ bottom = 0, left = 0 } = {}) {
    inset = { bottom, left };
    const st = document.documentElement.style;
    st.setProperty('--inset-b', bottom + 'px');
    st.setProperty('--inset-l', left + 'px');
    if (pendingFit && map && bottom < map.getSize().y * 0.6) { const b = pendingFit; pendingFit = null; map.fitBounds(b, { ...fitPad(), maxZoom: 13, animate: true }); }
  }

  /* Suchgebiet: Mittelpunkt und Umkreis (km); null entfernt es. fit: Ausschnitt anpassen, sobald das Sheet Platz lässt. */
  function showSearch(p, km, { fit = false } = {}) {
    if (!p) { clear('search-radius'); clear('search-origin'); return; }
    if (km) circle('search-radius', p, km * 1000); else clear('search-radius');
    marker('search-origin', p, '<div class="mk-search"></div>', { size: [18, 18] });
    if (fit && km) {
      const dLat = km / 111.32, dLon = km / (111.32 * Math.cos(p.lat * U.geo.rad));   // Umkreis als Rechteck (der Kreis hängt evtl. noch nicht an der Karte)
      const b = L.latLngBounds([p.lat - dLat, p.lon - dLon], [p.lat + dLat, p.lon + dLon]);
      if (inset.bottom < map.getSize().y * 0.6) map.fitBounds(b, { ...fitPad(), maxZoom: 13, animate: true }); else pendingFit = b;
    }
  }

  // onFix({lat, lon}) (optional): zusätzlich zum Ereignis 'point' für Aufrufer, die den Standort nur für sich brauchen
  // Standort laufend verfolgen (Unterwegs, nur solange eingeschaltet): Marker 'gps' folgt, onFix({lat, lon}, genauigkeit m), onError(err); → stop()
  function watch(onFix, onError) {
    if (!navigator.geolocation) { toast('Standort wird von diesem Gerät nicht unterstützt', { error: true }); if (onError) onError({ code: 0 }); return () => {}; }
    const id = navigator.geolocation.watchPosition((pos) => {
      const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      marker('gps', p, '<div class="mk-gps"></div>', { size: [16, 16] });
      if (typeof onFix === 'function') onFix(p, pos.coords.accuracy);
    }, (err) => { if (onError) onError(err); else toast(err.code === 1 ? 'Der Zugriff auf den Standort wurde nicht erlaubt' : 'Standort ist gerade nicht verfügbar', { error: true }); },
    { enableHighAccuracy: true, maximumAge: CFG.check.gps.maxAgeMs, timeout: CFG.check.gps.timeoutMs });
    return () => { navigator.geolocation.clearWatch(id); clear('gps'); };
  }
  // Kleines Fenster an einem Punkt (el: DOM-Element, Inhalt); schliesst beim Antippen der Karte oder mit close()
  let popup = null;
  function popupAt(p, el) {
    if (popup) popup.remove();
    popup = L.popup({ className: 'ck-pop', closeButton: false, autoPan: false, offset: [0, -14], maxWidth: 260, minWidth: 180 }).setLatLng(ll(p)).setContent(el).openOn(map);
    return popup;
  }
  const closePopup = () => { if (popup) { popup.remove(); popup = null; } };

  function locate(onFix) {
    if (!navigator.geolocation) { toast('Standort wird von diesem Gerät nicht unterstützt', { error: true }); return; }
    navigator.geolocation.getCurrentPosition((pos) => {
      const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
      marker('gps', p, '<div class="mk-gps"></div>', { size: [16, 16] });
      flyTo(p.lat, p.lon, 13);
      U.bus.emit('point', p);
      if (typeof onFix === 'function') onFix(p);
    }, (err) => toast(err.code === 1 ? 'Der Zugriff auf den Standort wurde nicht erlaubt' : 'Standort ist gerade nicht verfügbar', { error: true }), { enableHighAccuracy: true, timeout: 15000 });
  }

  const lineStyle = () => ({ pane: 'routes', lineCap: 'round', lineJoin: 'round', interactive: false });
  // samples: [{lat, lon, zone?, gap?}] oder reine Punkte; byRisk färbt nach Zone (CFG.risk), sonst Primärfarbe; weight = Linienstärke (px)
  function drawRoute(id, pts, { byRisk = false, weight = 4 } = {}) {
    clear(id);
    const g = L.layerGroup().addTo(map);
    const runs = [];
    let cur = null;
    pts.forEach((p, i) => {
      if (p.gap) { cur = null; return; }
      const z = byRisk ? (p.zone ?? -1) : 0;
      if (!cur || (byRisk && cur.z !== z)) { cur = { z, pts: cur && i ? [ll(pts[i - 1])] : [] }; runs.push(cur); }
      cur.pts.push(ll(p));
    });
    const white = cssVar('--map-white'), primary = cssVar('--acc');
    const all = runs.filter((r) => r.pts.length > 1);
    all.forEach((r) => L.polyline(r.pts, { ...lineStyle(), color: white, weight: weight + 4, opacity: 1 }).addTo(g));
    all.forEach((r) => L.polyline(r.pts, { ...lineStyle(), color: byRisk && r.z >= 0 ? CFG.risk[r.z].color : byRisk ? cssVar('--nolevel') : primary, weight, opacity: 1 }).addTo(g));
    routes.set(id, g);
  }
  /* ── Tourenlinie nach Zone ──
     samples: [{lat, lon, zone, d, gap?}] (Tour.analyze). Abschnitte nach Zone (Risk.sections, CFG.timeline.minSectionM) mit weissem Rand, Farben über
     CSS-Klassen .tl-seg.z0/1/2 (Tokens --zone0…2); Zonenwechsel als kleine Punkte und Richtungspfeile ab CFG.timeline.arrowZoom,
     Schlüsselstellen als nummerierte Marker (cruxes [{n, zone, s (Sample)}], gleiche Nummern wie im Fahrplan; überdeckte Marker treten zurück).
     onCrux(n) beim Antippen. clear(id) entfernt alles. */
  function tour(id, samples, { cruxes = [], onCrux, weight = CFG.timeline.lineW, arrows = true, turns = [] } = {}) {
    clear(id);
    const TL = CFG.timeline, g = L.layerGroup().addTo(map), n = samples.length;
    const secs = Risk.sections(samples, TL.minSectionM).filter((r) => r.zone != null);
    const mid = (a, b) => ({ lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 });
    const pts = (r) => {
      const out = [];
      if (r.i0 > 0 && !samples[r.i0 - 1].gap) out.push(mid(samples[r.i0 - 1], samples[r.i0]));
      for (let i = r.i0; i <= r.i1; i++) out.push(samples[i]);
      if (r.i1 < n - 1 && !samples[r.i1 + 1].gap) out.push(mid(samples[r.i1], samples[r.i1 + 1]));
      return out.map(ll);
    };
    const o = { pane: 'routes', interactive: false, lineCap: 'round', lineJoin: 'round' };
    const runs = secs.map((r) => ({ r, p: pts(r) })).filter((x) => x.p.length > 1);
    runs.forEach(({ p }) => L.polyline(p, { ...o, weight: weight + TL.casingExtra, className: 'tl-casing' }).addTo(g));
    [0, 1, 2].forEach((z) => runs.filter((x) => x.r.zone === z).forEach(({ p }) => L.polyline(p, { ...o, weight, className: `tl-seg z${z}` }).addTo(g)));
    const dotGroup = L.layerGroup();
    for (let j = 1; j < secs.length; j++) {
      const a = secs[j - 1], b = secs[j];
      if (b.i0 !== a.i1 + 1) continue;
      const p = mid(samples[a.i1], samples[b.i0]);
      L.circleMarker(ll(p), { pane: 'routes', interactive: false, radius: TL.dotPx, className: `tl-dot z${b.zone}` }).addTo(dotGroup);
    }
    // Spitzkehren (Spuranlage des Routers): kleine Punkte ab turnZoom
    const turnGroup = L.layerGroup();
    turns.forEach((p) => L.circleMarker(ll(p), { pane: 'routes', interactive: false, radius: TL.turnPx, className: 'tl-turn' }).addTo(turnGroup));
    // Richtungspfeile
    const arrowGroup = L.layerGroup();
    if (arrows && n > 4) {
      for (let d = TL.arrowEveryM / 2, i = 1; d < samples[n - 1].d; d += TL.arrowEveryM) {
        while (i < n - 2 && samples[i].d < d) i++;
        const a = samples[Math.max(0, i - 2)], b = samples[Math.min(n - 1, i + 2)];
        if (samples[i].gap || a.gap || b.gap) continue;
        const rot = Math.round(U.geo.bearing(a, b));
        L.marker(ll(samples[i]), { icon: L.divIcon({ className: 'tl-arrow', html: `<svg viewBox="0 0 14 14" width="${TL.arrowPx}" height="${TL.arrowPx}" style="transform:rotate(${rot}deg)" aria-hidden="true"><path class="o" d="M3.5 9.5 7 4.5l3.5 5"/><path class="w" d="M3.5 9.5 7 4.5l3.5 5"/></svg>`, iconSize: [TL.arrowPx, TL.arrowPx] }), interactive: false, keyboard: false, zIndexOffset: -200 }).addTo(arrowGroup);
      }
    }
    // Schlüsselstellen: wichtigste zuerst (Zone, Risiko); nahe beieinander liegende verdecken sich nicht
    const pins = cruxes.map((x) => {
      const m = L.marker(ll(x.s), { icon: L.divIcon({ className: 'mk', html: `<div class="tl-pin z${x.zone}${x.ck ? ' ck-' + x.ck : ''}">${x.n}</div>`, iconSize: [TL.cruxPx, TL.cruxPx] }), keyboard: !!onCrux, interactive: !!onCrux, zIndexOffset: 300 + x.zone * 100 });
      if (onCrux) m.on('click', () => onCrux(x.n));
      return { m, x, p: null };
    });
    const sync = () => {
      if (!map.hasLayer(g)) return;
      const close = map.getZoom() >= TL.arrowZoom;
      [dotGroup, ...(arrows ? [arrowGroup] : [])].forEach((q) => (close ? g.addLayer(q) : g.removeLayer(q)));
      if (turns.length) (map.getZoom() >= TL.turnZoom ? g.addLayer(turnGroup) : g.removeLayer(turnGroup));
      const shown = [];
      [...pins].sort((a, b) => (b.x.zone - a.x.zone) || ((b.x.r || 0) - (a.x.r || 0)) || (a.x.n - b.x.n)).forEach((q) => {
        const p = map.latLngToContainerPoint(ll(q.x.s));
        const hide = shown.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < TL.cruxPx * 0.9);
        if (!hide) shown.push(p);
        if (hide) g.removeLayer(q.m); else g.addLayer(q.m);
      });
    };
    map.on('zoomend', sync);
    g.__off = () => map.off('zoomend', sync);
    routes.set(id, g);
    sync();
  }
  // Hervorhebung (z. B. gewählter Abschnitt im Fahrplan): breiter Schein unter der Linie
  function halo(id, pts) {
    clear(id);
    const run = pts.filter((p) => !p.gap).map(ll);
    if (run.length < 1) return;
    const w = CFG.timeline.lineW + CFG.timeline.haloExtra;
    routes.set(id, (run.length > 1 ? L.polyline(run, { pane: 'halo', interactive: false, lineCap: 'round', lineJoin: 'round', weight: w, className: 'tl-halo' }) : L.circleMarker(run[0], { pane: 'halo', interactive: false, radius: w, className: 'tl-halo' })).addTo(map));
  }
  function clear(id) {
    const g = routes.get(id);
    if (g) { if (g.__off) g.__off(); map.removeLayer(g); routes.delete(id); }
    const m = markers.get(id);
    if (m) { map.removeLayer(m); markers.delete(id); }
  }
  // Kreis (Umkreis) um p, Radius in m; wie Routen und Marker mit clear(id) entfernbar
  function circle(id, p, radiusM) {
    clear(id);
    routes.set(id, L.circle(ll(p), { pane: 'routes', radius: radiusM, color: cssVar('--acc'), weight: 1.5, dashArray: '5 5', fill: true, fillColor: cssVar('--acc'), fillOpacity: 0.06, interactive: false }).addTo(map));
  }
  /* Regionen einfärben (Eignung im Tourenfinder). items: [{id, region (Bulletin), color, label}], null/leer entfernt sie.
     Klick auf eine Fläche → onClick(id) (kein Pin, kein 'point'); selectedId wird hervorgehoben. */
  function regionFill(items, { onClick, selectedId } = {}) {
    if (fitGroup) { map.removeLayer(fitGroup); fitGroup = null; }
    if (items && items.length) {
      fitGroup = L.layerGroup().addTo(map);
      const border = cssVar('--map-ink');
      for (const it of items) {
        const sel = it.id === selectedId;
        const poly = L.polygon(it.region.rings.map((pl) => pl.map((ring) => ring.map(([lon, lat]) => [lat, lon]))), {
          pane: 'fit', fillColor: it.color, fillOpacity: regionOp(), color: border, weight: sel ? 3 : 1, opacity: sel ? 1 : 0.5, bubblingMouseEvents: false, smoothFactor: 1.5,
        }).bindTooltip(it.label, { sticky: true }).addTo(fitGroup);
        if (onClick) poly.on('click', () => onClick(it.id));
      }
    }
    syncFill();
  }
  function fit(pts, opts = {}) {
    if (!pts || !pts.length) return;
    const b = U.geo.bbox(pts);
    map.fitBounds([[b.s, b.w], [b.n, b.e]], { ...fitPad(), maxZoom: 15, ...opts });
  }
  // Eigenes HTML an einem Punkt (Mittelpunkt des Symbols = Punkt). draggable: ziehbar, onMove({lat, lon}, final) während (false) und nach dem Ziehen (true)
  function marker(id, p, html, { size = [28, 28], onClick, draggable = false, onMove } = {}) {
    clear(id);
    const m = L.marker(ll(p), { icon: L.divIcon({ className: 'mk', html, iconSize: size }), keyboard: !!onClick, interactive: !!onClick || draggable, draggable, zIndexOffset: 500 }).addTo(map);
    if (onClick) m.on('click', onClick);
    if (draggable && onMove) {
      const at = () => { const c = m.getLatLng(); return { lat: c.lat, lon: c.lng }; };
      m.on('drag', () => onMove(at(), false));
      m.on('dragend', () => onMove(at(), true));
    }
    markers.set(id, m);
    return m;
  }
  // Klick-Modus: fn({lat, lon}) erhält alle Kartenklicks; es gibt dann weder Pin noch 'point'. null beendet den Modus.
  function setClickMode(fn) {
    clickMode = fn || null;
    map.getContainer().classList.toggle('click-mode', !!clickMode);
  }

  /* ── Vollbild: nur die Karte (ohne Kopfzeile und Panel). Wo der Browser es kann, zusätzlich echtes Vollbild.
     Eingebettet (Windsack) meldet die Seite den Zustand der umgebenden App, die dann ihre Kopfzeile ausblendet. */
  const embedded = window.self !== window.top;
  let full = false;
  function setFull(on) {
    if (on === full) return;
    full = on;
    document.documentElement.classList.toggle('fullmap', on);
    const b = U.$('#btn-full');
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('aria-label', on ? 'Vollbild beenden' : 'Vollbild');
    b.innerHTML = Icons.ui(on ? 'collapse' : 'expand', 20);
    if (embedded) window.parent.postMessage({ type: 'skitouren:fullscreen', on }, '*');
    const de = document.documentElement;
    if (on && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen().catch(() => { /* z. B. iPhone: nur Kartenansicht */ });
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(() => map.invalidateSize());
  }

  function init(el) {
    loadState();
    const saved = U.store.get('view', null);
    const v = saved && Number.isFinite(saved.lat) ? saved : CFG.view;
    map = L.map(el, { zoomControl: false, attributionControl: false, center: [v.lat, v.lon], zoom: v.zoom, minZoom: 6, maxZoom: 18, zoomSnap: 1, worldCopyJump: false });
    map.createPane('grm').style.zIndex = 410;   // über den Bulletin-Flächen (400), unter Linien und Markern
    map.createPane('fit').style.zIndex = 405;    // Eignungsflächen des Tourenfinders: über den Bulletin-Flächen, unter GRM
    map.createPane('halo').style.zIndex = 440;   // Hervorhebung eines Abschnitts: unter der Tourenlinie
    map.createPane('routes').style.zIndex = 450; // Routen und Linien: über allen Flächen, unter den Markern (600)
    buildAttribution();
    setBase(baseId);
    buildLayersCard();
    U.$('#btn-zoom-in').addEventListener('click', () => map.zoomIn());
    U.$('#btn-zoom-out').addEventListener('click', () => map.zoomOut());
    U.$('#btn-locate').addEventListener('click', locate);
    U.$('#btn-full').addEventListener('click', () => setFull(!full));
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full) setFull(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && full) setFull(false); });
    // Die umgebende App kann das Vollbild beenden (z. B. beim Verlassen der Ansicht)
    window.addEventListener('message', (e) => { if (e.source === window.parent && e.data && e.data.type === 'skitouren:fullscreen' && !e.data.on) setFull(false); });
    WinterLayers.init(map);

    map.on('click', (e) => {
      const p = { lat: e.latlng.lat, lon: e.latlng.lng };
      if (clickMode) { clickMode(p); return; }
      marker('sel', p, '<div class="mk-pin"></div>', { size: [20, 20] });
      U.bus.emit('point', p);
    });
    map.on('moveend', () => { const c = map.getCenter(); U.store.set('view', { lat: c.lat, lon: c.lng, zoom: map.getZoom() }); refreshMarkers(); if (!chipPoint) syncChipSoon(); });
    map.on('dragstart', () => { chipPoint = null; });
    map.on('zoomend', () => { syncBadges(); syncFill(); });
    U.bus.on('point', (p) => { chipPoint = { lat: p.lat, lon: p.lon }; syncChip(); });
    U.bus.on('point', (p) => { if (!markers.has('sel') || markers.get('sel').getLatLng().distanceTo([p.lat, p.lon]) > 1) marker('sel', p, '<div class="mk-pin"></div>', { size: [20, 20] }); });

    Object.keys(on).forEach((id) => { if (on[id]) apply(id); });
    WinterLayers.set(winterMode);
    Bulletin.load().then((b) => { bulletin = b; syncChip(); }).catch(() => { bulletinFailed = true; syncChip(); });
    return map;
  }

  /* ── Attribution: eine kleine Zeile unten links (folgt dem Sheet über --inset-b), Tippen klappt den vollen Text auf ── */
  function buildAttribution() {
    const el = U.$('#attrib');
    if (!el) return;
    const parts = CFG.attribution.split(' · ');
    el.innerHTML = `<button type="button" class="attrib-btn" aria-expanded="false" aria-label="Quellenangaben der Karte"><span class="attrib-short">${U.esc(parts[0])} · …</span><span class="attrib-full">${U.esc(CFG.attribution)}</span></button>`;
    const btn = U.$('button', el);
    btn.addEventListener('click', () => { const open = btn.getAttribute('aria-expanded') !== 'true'; btn.setAttribute('aria-expanded', String(open)); });
    map.on('click', () => btn.setAttribute('aria-expanded', 'false'));
  }

  return { init, flyTo, locate, watch, popupAt, closePopup, setInsets, showSearch, drawRoute, tour, halo, clear, regionFill, fit, marker, setClickMode, toast, get map() { return map; } };
})();
