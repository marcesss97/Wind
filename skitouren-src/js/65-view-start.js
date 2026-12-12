/* ══════════════════════════ 65 · Ansicht «Start» (Sheet-Seite) ══════════════════════════
   Suchfeld, Chip-Reihe (Ausgangsort, Tag, Schnee, Filter), die besten Touren des Suchauftrags, «Meine Touren»,
   Route zeichnen / GPX importieren, Hilfsmittel (Lage, Vor Ort, Wissen).
   Zeile: Risikokachel (Index R mit Ampel) links, Bedingungen 0–100 rechts (zwei getrennte Werte); Reihenfolge = Finder.compare.
   Daten: U.bus 'search:update' {origin, goal, km, day, mode, results:[{id, name, total (Bedingungen), R, cls (Ampel), cond, aspect, travelMin, travelMode, ascM, level, excluded}], progress}
   und U.store 'search' {mode, origin|goal {label, lat, lon, kind}, km, day}. Änderungen gehen als 'search:set' hinaus. */
const ViewStart = (() => {
  const VC = CFG.views.start;                              // show, days, defaultDay, prefs, prefChip, source, modeLabel
  const SHOW = VC.show, DAYS = VC.days, DEFAULT_DAY = VC.defaultDay, PREFS = VC.prefs, PREF_CHIP = VC.prefChip, SOURCE = VC.source;
  const STORE = CFG.search.store.req;

  let root, chipsEl, listEl, update = null, searchState = null, autoHalfKey = null, fileInput;

  /* ── Zustand ── */
  const stored = () => U.store.get(STORE, null);
  const active = () => stored() || {};
  const dayOf = () => { const d = (stored() || {}).day ?? (update && update.day); const n = typeof d === 'string' ? { heute: 0, morgen: 1, uebermorgen: 2 }[d] : d; return Number.isInteger(n) ? n : DEFAULT_DAY; };
  const payload = (s, day) => (s.mode === 'goal' ? { goal: s.goal, km: s.km, day, mode: 'goal' } : { origin: s.origin, km: s.km, day, mode: 'radius' });
  const keyOf = (s) => JSON.stringify([s.mode, s.origin && [s.origin.lat, s.origin.lon], s.goal && [s.goal.lat, s.goal.lon], s.km, s.day]);

  /* ── Chip-Reihe ── */
  const chip = (cls, icon, text, act, aria) => `<button type="button" class="vchip${cls ? ' ' + cls : ''}" data-act="${act}"${aria ? ` aria-label="${U.esc(aria)}"` : ''}>${icon ? Icons.ui(icon, 14) : ''}${U.esc(text)}</button>`;
  function renderChips() {
    const s = stored() || {}, st = typeof Filter !== 'undefined' ? Filter.get() : { pref: 'egal' };
    const day = DAYS[dayOf()] || DAYS[DEFAULT_DAY];
    const goal = s.mode === 'goal' && s.goal;
    const place = goal ? s.goal.label : s.origin ? `${s.origin.label}${s.km ? ` · ${s.km} km` : ''}` : 'Ausgangsort wählen';
    const n = typeof Filter !== 'undefined' ? Filter.activeCount() : 0;
    const left = chipsEl.scrollLeft;
    chipsEl.innerHTML = chip('acc', 'navigate', place, 'origin', goal ? `Ziel: ${place}. Ändern` : `Ausgangsort: ${place}. Ändern`)
      + chip('', '', day.chip, 'day', `Tag: ${day.chip}. Wechseln`)
      + chip('', '', PREF_CHIP[st.pref] || PREF_CHIP.egal, 'pref', `Schneevorliebe: ${PREF_CHIP[st.pref] || PREF_CHIP.egal}. Wechseln`)
      + chip('', 'filter', n ? `Filter ${n}` : 'Filter', 'filter', n ? `Filter, ${n} aktiv` : 'Filter');
    chipsEl.scrollLeft = left;
  }

  /* ── Trefferliste (beste 3) ── */
  const aspectText = (a) => (typeof a === 'number' ? U.fmt.aspect(a) : a ? (CFG.aspectDe[a] || String(a)) : '');
  function sub(r) {
    const travel = Number.isFinite(r.travelMin) ? `${U.fmt.dur(r.travelMin)} ${VC.modeLabel[r.travelMode === 'pt' ? 'pt' : 'car']}` : '';
    const asc = Number.isFinite(r.ascM) ? `${U.fmt.num(r.ascM)} Hm` : '';
    return [r.cond && (CFG.cond.short[r.cond.type] || r.cond.label), aspectText(r.aspect), travel, asc].filter(Boolean).map((t) => t.replace(/ /g, '\u00a0')).join(' · ');   // Umbruch nur zwischen den Angaben
  }
  function tourRow(r) {
    return `<button type="button" class="vrow" data-tour="${U.esc(r.id)}">
      ${Blocks.riskTile(r.R, r.cls)}
      <span class="vtext"><b>${U.esc(r.name)}</b><span class="vsub2">${U.esc(sub(r))}</span></span>
      ${Blocks.condNum(r.total)}</button>`;
  }
  function renderList() {
    const s = stored() || {}, day = DAYS[dayOf()] || DAYS[DEFAULT_DAY];
    const hasSearch = !!(s.origin || s.goal);
    const all = update && Array.isArray(update.results) ? update.results.filter((r) => !r.excluded && r.total != null).sort(Finder.compare) : [];
    const pr = update && update.progress, running = pr && pr.total > pr.done + (pr.failed || 0);
    let h = '';
    if (!hasSearch) {
      h = `<div class="vhead"><h2>Touren</h2></div><div class="vgroup"><div class="vempty">${Icons.ui('mountain', 28)}<b>Wähle ein Ziel, um Touren zu finden</b><span>Ort, Gipfel oder Region – dazu Umkreis und Tag.</span><button type="button" class="vchip acc" data-act="origin">${Icons.ui('search', 14)}Ziel wählen</button></div></div>`;
    } else {
      const count = update ? `${all.length} ${all.length === 1 ? 'Tour' : 'Touren'}${running ? ` · ${pr.done}/${pr.total}` : ''}` : 'Wird gesucht …';
      h = `<div class="vhead"><h2>${U.esc(day.head)}</h2><span aria-live="polite">${U.esc(count)}</span></div>`;
      if (running) h += `<div class="vbar" role="progressbar" aria-label="Touren werden ausgewertet" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done}"><i style="width:${Math.round((pr.done / pr.total) * 100)}%"></i></div>`;
      if (all.length) {
        h += `<div class="vgroup">${all.slice(0, SHOW).map(tourRow).join('')}${all.length > SHOW ? `<button type="button" class="vrow link" data-act="all"><span>Alle ${all.length} Touren</span>${Icons.ui('next', 16, 'chev')}</button>` : ''}</div>`;
      } else if (update && !running) {
        h += `<div class="vgroup"><div class="vempty"><b>Keine Touren gefunden</b><span>Lockere die Parameter oder wähle einen grösseren Umkreis.</span></div></div>`;
      } else {
        h += `<div class="vgroup"><div class="vnote">Touren werden gesucht und ausgewertet …</div></div>`;
      }
    }
    listEl.innerHTML = h;
  }

  /* ── Meine Touren, Werkzeuge ── */
  function savedRoutes() {
    const v = U.store.get('plan.saved', []);
    return (Array.isArray(v) ? v : Object.values(v || {})).filter((r) => r && (r.name || r.line));
  }
  // «3 von 5 beurteilt» aus dem Einzelhang-Check (Beurteilungen bleiben bei der gespeicherten Tour)
  function ckText(r) {
    const p = r.ck ? Check.progress(r.ck) : null;
    return p && p.done ? `${p.done}${p.total != null ? ` von ${p.total}` : ''} beurteilt` : '';
  }
  function renderSaved() {
    const list = savedRoutes();
    const rows = list.map((r, i) => {
      const t = `<span class="vic">${Icons.ui('draw', 16)}</span><span class="vtext"><b>${U.esc(r.name || 'Route')}</b><span>${U.esc([SOURCE[r.source] || '', Array.isArray(r.line) ? `${r.line.length} Punkte` : '', ckText(r)].filter(Boolean).join(' · '))}</span></span>`;
      return `<button type="button" class="vrow tight" data-saved="${i}">${t}${Icons.ui('next', 16, 'chev')}</button>`;
    }).join('');
    return `<div class="vhead"><h2>Meine Touren</h2>${list.length ? `<span>${list.length}</span>` : ''}</div>
      <div class="vgroup">${rows || '<div class="vnote">Noch keine gespeicherten Touren. Zeichne eine Route oder importiere eine GPX-Datei.</div>'}</div>`;
  }
  const toolRow = (act, icon, title, subtitle, accent) => `<button type="button" class="vrow tight" data-act="${act}"><span class="vic${accent ? ' acc' : ''}">${Icons.ui(icon, 16)}</span><span class="vtext"><b>${U.esc(title)}</b><span>${U.esc(subtitle)}</span></span>${Icons.ui('next', 16, 'chev')}</button>`;

  /* ── Aktionen ── */
  function importGpx(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const { name, line } = U.gpx.parse(String(rd.result), file.name.replace(/\.gpx$/i, '') || 'Importierte Route');
        U.bus.emit('route:import', { name, line });
        Sheet.open('route', { mode: 'import' });
      } catch (e) { MapView.toast(e.message, { error: true }); }
    };
    rd.onerror = () => MapView.toast('Die Datei konnte nicht gelesen werden', { error: true });
    rd.readAsText(file);
  }

  function cycleDay() {
    const s = stored() || {}, next = (dayOf() + 1) % DAYS.length;
    const ns = { ...s, day: next };
    U.store.set(STORE, ns);
    renderChips(); renderList();
    if (ns.origin || ns.goal) U.bus.emit('search:set', payload(ns, next));
  }
  function cyclePref() {
    if (typeof Filter === 'undefined') return;
    const cur = Filter.get().pref, next = PREFS[(PREFS.indexOf(cur) + 1) % PREFS.length];
    Filter.setPref(next);
  }

  function onClick(e) {
    const t = e.target.closest('[data-tour], [data-act], [data-saved]');
    if (!t) return;
    if (t.dataset.tour) {
      Sheet.open('detail', { id: t.dataset.tour });
      return;
    }
    if (t.dataset.saved != null) { const r = savedRoutes()[+t.dataset.saved]; if (!r) return;
      if (Array.isArray(r.line) && r.line.length > 1) Sheet.open('detail', { line: r.line, name: r.name, source: r.source, savedId: r.id, note: r.note, url: r.url, diff: r.diff, ck: r.ck });
      else Sheet.open('route', { saved: r.id ?? +t.dataset.saved });
      return; }
    switch (t.dataset.act) {
      case 'origin': Sheet.open('wohin', { focus: false }); break;
      case 'search': Sheet.open('wohin', { focus: true }); break;
      case 'day': cycleDay(); break;
      case 'pref': cyclePref(); break;
      case 'filter': Sheet.open('filter'); break;
      case 'all': Sheet.open('treffer'); break;
      case 'draw': Sheet.open('route', { mode: 'draw' }); break;
      case 'gpx': fileInput.value = ''; fileInput.click(); break;
      case 'lage': Sheet.open('lage'); break;
      case 'vorort': Sheet.open('vorort'); break;
      case 'info': Sheet.open('info'); break;
    }
  }

  /* ── Suchgebiet auf der Karte ── */
  function drawArea() {
    const s = stored() || {};
    if (s.mode === 'goal' && s.goal) MapView.showSearch(s.goal, 0);
    else if (s.origin) MapView.showSearch(s.origin, s.km || 0);
    else MapView.showSearch(null);
  }

  /* ── Seite ── */
  function mount(el) {
    root = el;
    el.innerHTML = `<div class="page-body"><div class="pg">
      <h1 class="sr-only">Skitourenplaner</h1>
      <button type="button" class="vsearch" data-act="search" aria-label="Suchen: Wohin? Ort, Gipfel, Region">${Icons.ui('search', 18)}<span>Wohin? Ort, Gipfel, Region</span></button>
      <div class="vchips" role="group" aria-label="Suchoptionen"></div>
      <div class="vlistbox pg"></div>
      <div class="pg vsaved"></div>
      <div class="pg"><div class="vhead"><h2>Werkzeuge</h2></div><div class="vgroup">${toolRow('draw', 'draw', 'Route zeichnen', 'Eigene Linie auf der Karte setzen')}${toolRow('gpx', 'import', 'GPX importieren', 'Route aus einer Datei laden')}</div></div>
      <div class="pg"><div class="vhead"><h2>Mehr</h2></div><div class="vgroup">${toolRow('lage', 'layers', 'Lage und Bulletin', 'Gefahrenstufe und Lawinenprobleme am Punkt')}${toolRow('vorort', 'target', 'Vor Ort', 'Beurteilung im Gelände nach dem Merkblatt')}${toolRow('info', 'book', 'Wissen und Methode', 'So rechnet der Planer, Quellen')}</div></div>
    </div></div>`;
    chipsEl = U.$('.vchips', el); listEl = U.$('.vlistbox', el);
    fileInput = U.h('<input type="file" accept=".gpx,application/gpx+xml,.xml" hidden>');
    fileInput.addEventListener('change', () => { if (fileInput.files && fileInput.files[0]) importGpx(fileInput.files[0]); });
    el.appendChild(fileInput);
    el.addEventListener('click', onClick);
    U.bus.on('filter:changed', renderChips);
    U.bus.on('search:update', (u) => {
      update = u;
      if (u.origin || u.goal) { const s = { mode: u.mode, origin: u.origin, goal: u.goal, km: u.km, day: u.day }; U.store.set(STORE, { ...(stored() || {}), ...s }); }
      renderChips(); renderList();
      const k = keyOf(active());
      if (u.results && u.results.length && Sheet.current === 'start' && Sheet.detent === 'peek' && autoHalfKey !== k) { autoHalfKey = k; Sheet.setDetent('half'); }
      drawArea();
    });
    renderChips(); renderList(); U.$('.vsaved', el).innerHTML = renderSaved();
    drawArea();
  }
  function show() {
    renderChips(); renderList();
    U.$('.vsaved', root).innerHTML = renderSaved();
    drawArea();
  }
  const detent = () => (update && update.results && update.results.some((r) => !r.excluded) ? 'half' : 'peek');

  return { mount, show, detent, hide() {}, grabber: true };
})();
