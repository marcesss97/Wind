/* ══════════════════════════ 51 · Winter-Ebenen der Karte (Messwerte SLF, Neuschnee-Prognose) ══════════════════════════
   Eine schwebende Card (#winter) zeigt, welche Ebene aktiv ist: Messgrösse wählen (Icon-Tabs), Farbskala (CFG.scales),
   Zeitraum bzw. Tag als Chips. Marker: Kreis mit Wert in der Skalenfarbe, keine Daten = graues Quadrat (wie White Risk).
   Eingeschaltet wird nur über die Ebenen-Card der Karte (MapView), die set(modus) aufruft; es ist immer höchstens eine
   Winter-Ebene aktiv. Die Card ersetzt dann die Bulletin-Legende (MapView.syncLegend). */
const WinterLayers = (() => {
  const W = CFG.winter;
  const MODES = [
    { id: 'measure', name: 'Messwerte (SLF)', note: 'Schnee, Wind, Temperatur' },
    { id: 'powder', name: 'Neuschnee-Prognose', note: 'Modell, mehrere Tage voraus' },
  ];
  // Messgrössen der SLF-Stationen: Symbol, Farbskala (CFG.scales), Wert je Station, Nachkommastellen im Popup
  const VARS = [
    { id: 'snow', icon: 'hs', title: 'Schneehöhe', scale: 'snow', unit: 'cm', get: (s) => s.last.HS },
    { id: 'newSnow', icon: 'snowfall', title: 'Neuschnee', scale: 'newSnow', unit: 'cm', get: (s, st) => Stations.newSnow(s, st.days) },
    { id: 'wind', icon: 'wind', title: 'Windmittel', scale: 'wind', unit: 'km/h', get: (s) => Stations.windKmh(s) },
    { id: 'temp', icon: 'temp', title: 'Lufttemperatur', scale: 'temp', unit: '°C', get: (s) => s.last.TA, d: 1 },
    { id: 'tss', icon: 'tss', title: 'Oberflächentemperatur', scale: 'tss', unit: '°C', get: (s) => s.last.TSS, d: 1 },
  ];
  const daysLabel = (n) => (n === 1 ? '1 Tag' : `${n} Tage`);
  const dayText = (ymd) => U.fmt.date(U.zurichMs(ymd, '12:00'));   // «So., 29.11.»

  let map = null, group = null, mode = null, seq = 0, powder = null;
  const st = { variable: 'newSnow', days: 3, powderDay: null, ...(U.store.get('winter', null) || {}) };
  const save = () => U.store.set('winter', st);
  const variable = () => VARS.find((v) => v.id === st.variable) || VARS[0];
  const el = (id) => U.$('#' + id);

  /* ── Marker: Kreis mit Wert, ohne Wert graues Quadrat ── */
  // compact: kleiner Kreis ohne Zahl (viele Marker bei kleiner Zoomstufe); die wenigen Prognoseorte zeigen immer die Zahl
  function markerHtml(scaleName, v, { label = '', far = false, compact = map.getZoom() < W.zoomValues } = {}) {
    const sc = Charts.scale(scaleName, v), small = compact;
    const cls = v == null ? 'none' : `${sc.dark ? 'dark' : ''}${small ? ' sm' : ''}${far ? ' far' : ''}`;
    return `<div class="mk-station"><div class="mk-circle ${cls}" style="--c:${v == null ? CFG.scales.none : sc.color}">${v == null || small ? '' : U.fmt.num(v)}</div>${label}</div>`;
  }
  const labelHtml = (name, ele) => (map.getZoom() >= W.zoomLabels ? `<div class="mk-label">${U.esc(name)}<small>${U.fmt.m(ele)}</small></div>` : '');
  const addMarker = (p, html, title, popup, none) => L.marker([p.lat, p.lon], {
    icon: L.divIcon({ className: 'mk', iconSize: [0, 0], html }), title, keyboard: false, riseOnHover: true, zIndexOffset: none ? -1000 : 0,
  }).bindPopup(popup).addTo(group);

  const stationPopup = (s) => `<b>${U.esc(s.name)}</b><br>${U.fmt.m(s.ele)}<br>
    Schneehöhe ${U.fmt.num(s.last.HS)} cm · Neuschnee ${W.newSnowDays.map((n) => `${daysLabel(n)} ${U.fmt.num(Stations.newSnow(s, n))}`).join(' · ')} cm<br>
    Lufttemperatur ${U.fmt.num(s.last.TA, 1)} °C · Oberfläche ${U.fmt.num(s.last.TSS, 1)} °C<br>Wind ${U.fmt.num(Stations.windKmh(s))} km/h<br>
    <a href="${U.esc(s.url)}" target="_blank" rel="noopener">Zur Station</a>`;
  function drawMeasure(list) {
    const v = variable();
    group.clearLayers();
    for (const s of list) {
      const val = v.get(s, st);
      addMarker(s, markerHtml(v.scale, val, { label: labelHtml(s.name, s.ele) }), `${s.name}: ${val == null ? 'keine Daten' : `${U.fmt.num(val, v.d || 0)} ${v.unit}`}`, () => stationPopup(s), val == null);
    }
  }

  const powderPopup = (p) => `<b>${U.esc(p.name)}</b><br>${U.esc(p.region)} · ${U.fmt.m(p.ele)}<br>
    ${powder.days.map((d, i) => `${dayText(d)}${powder.far[i] ? ' (unsicher)' : ''}: ${U.fmt.num(p.cm[i])} cm`).join('<br>')}`;
  function drawPowder() {
    group.clearLayers();
    const i = powder.days.indexOf(st.powderDay), far = powder.far[i];
    for (const p of powder.places) {
      const v = p.cm[i];
      addMarker(p, markerHtml('newSnow', v, { label: labelHtml(p.name, p.ele), far, compact: false }), `${p.name}: ${v == null ? 'keine Daten' : `${U.fmt.num(v)} cm`}${far ? ' (unsicher)' : ''}`, () => powderPopup(p), v == null);
    }
  }

  /* ── Card ── */
  const chipHtml = (key, val, label, on, extra = '') => `<button class="chip${extra}" type="button" data-${key}="${val}" aria-pressed="${on}">${label}</button>`;
  function renderCard() {
    el('winter').hidden = !mode;
    if (!mode) return;
    const tabs = el('winter-tabs'), chips = el('winter-chips');
    if (mode === 'measure') {
      const v = variable();
      el('winter-title').textContent = v.id === 'newSnow' ? `${v.title} ${daysLabel(st.days)}` : v.title;
      el('winter-title').dataset.short = Stations.info.at ? U.fmt.time(Stations.info.at) : '';   // eingeklappt: «Titel · 18:47» in einer Zeile
      el('winter-sub').textContent = Stations.info.at ? `Messungen vom ${U.fmt.dt(Stations.info.at)}` : 'Messungen werden geladen …';
      tabs.hidden = false;
      tabs.innerHTML = VARS.map((x) => `<button type="button" class="wt-tab" data-var="${x.id}" aria-pressed="${x.id === v.id}" aria-label="${U.esc(x.title)}" title="${U.esc(x.title)}">${Icons.icon(x.icon, 20)}</button>`).join('');
      el('winter-scale').innerHTML = Charts.scaleLegend(v.scale);
      chips.hidden = v.id !== 'newSnow';
      chips.setAttribute('aria-label', 'Zeitraum');
      chips.innerHTML = W.newSnowDays.filter((n) => n <= 1 || Stations.info.days >= n - 1).map((n) => chipHtml('days', n, daysLabel(n), n === st.days)).join('');
      return;
    }
    el('winter-title').textContent = 'Neuschnee-Prognose';
    el('winter-title').dataset.short = powder && powder.days.includes(st.powderDay) ? dayText(st.powderDay) : '';
    tabs.hidden = true;
    el('winter-scale').innerHTML = Charts.scaleLegend('newSnow');
    chips.hidden = !powder;
    chips.setAttribute('aria-label', 'Tag');
    if (!powder) { el('winter-sub').textContent = 'Wird geladen …'; return; }
    const i = powder.days.indexOf(st.powderDay);
    el('winter-sub').textContent = `24 h bis ${dayText(st.powderDay)}, 8 Uhr${powder.far[i] ? ' · unsicher (Fernsicht)' : ''}`;
    chips.innerHTML = powder.days.map((d, k) => chipHtml('pday', d, dayText(d), d === st.powderDay, powder.far[k] ? ' far' : '')).join('');
    U.$$('.chip.far', chips).forEach((b) => b.setAttribute('aria-label', `${b.textContent}, unsicher (Fernsicht)`));
  }

  // Karte und Card neu aufbauen (Modus, Auswahl oder Zoomstufe geändert); veraltete Abrufe verwerfen
  async function draw() {
    const my = ++seq;
    renderCard();
    if (!mode) { group.clearLayers(); return; }
    try {
      if (mode === 'measure') {
        const list = await Stations.load();
        if (my !== seq) return;
        drawMeasure(list);
      } else {
        powder = powder || await Powder.load();
        if (my !== seq) return;
        if (!powder.days.includes(st.powderDay)) st.powderDay = powder.days[0];
        drawPowder();
      }
      renderCard();   // Messzeit bzw. Tage nach dem Laden nachführen
    } catch (e) {
      if (my !== seq) return;
      group.clearLayers();
      el('winter-sub').textContent = e.message || 'Daten nicht verfügbar';
    }
  }

  /* ── Öffentlich ── */
  function init(m) {
    map = m;
    group = L.layerGroup().addTo(map);
    const setCollapsed = U.collapsible(el('winter'), el('winter-toggle'), window.matchMedia('(max-width: 760px)').matches);
    // Auf Detail, Route und Check gehört die Karte der Route: die Messwerte-Karte klappt zur Zeile ein (wieder aufklappen bleibt möglich)
    U.bus.on('sheet:page', (name) => { if (W.collapseOn.includes(name)) setCollapsed(true); });
    U.$('.legend-text', el('winter')).addEventListener('click', () => { if (el('winter').classList.contains('collapsed')) setCollapsed(false); });   // eingeklappt ist die ganze Zeile ein Knopf
    el('winter').addEventListener('click', (e) => {
      const t = e.target.closest('[data-var],[data-days],[data-pday]');
      if (!t) return;
      if (t.dataset.var) st.variable = t.dataset.var;
      if (t.dataset.days) st.days = +t.dataset.days;
      if (t.dataset.pday) st.powderDay = t.dataset.pday;
      save(); draw();
    });
    map.on('zoomend', () => { if (mode) draw(); });   // Zoomstufe bestimmt Grösse, Wert und Beschriftung der Marker
  }
  function set(m) {
    mode = MODES.some((x) => x.id === m) ? m : null;
    draw();
  }

  return { init, set, modes: MODES };
})();
