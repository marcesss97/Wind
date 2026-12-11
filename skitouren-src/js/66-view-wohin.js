/* ══════════════════════════ 66 · Ansicht «Wohin?» (Sheet-Seite, voll) ══════════════════════════
   Suchfeld mit «Fertig», Segment «Umkreis um Ort | Ziel direkt», Trefferliste (Mein Standort, Orte und Gipfel aus Places.search,
   Bulletin-Regionen aus Places.regions), Umkreis-Regler mit Kreis auf der Karte, Tag, «N Touren anzeigen».
   Auswahl → 'search:set' {origin|goal:{label, lat, lon, kind}, km, day (0 heute, 1 morgen, 2 übermorgen), mode:'radius'|'goal'} und U.store 'search'. */
const ViewWohin = (() => {
  const VW = CFG.views.wohin;                              // kmMin/kmMax/kmStep, debounceMs, recentMax, minQ, maxPlaces, maxRegions, modes, days, kind
  const KM_MIN = VW.kmMin, KM_MAX = VW.kmMax, KM_STEP = VW.kmStep;
  const { debounceMs: DEBOUNCE_MS, recentMax: RECENT_MAX, minQ: MIN_Q, maxPlaces: MAX_PLACES, maxRegions: MAX_REGIONS, modes: MODES, days: DAYS, kind: KIND } = VW;
  const SC_STORE = CFG.search.store;

  let root, input, listEl, ctaEl, statusEl, kmWrap, kmVal, kmRange, modeSeg, daySeg;
  let sel = null, mode = 'radius', km = 30, day = 1, q = '', items = [], seq = 0, timer = 0, listOpen = false, update = null;

  const stored = () => U.store.get(SC_STORE.req, null) || {};
  const recents = () => U.store.get(SC_STORE.recent, []);
  const pt = (p) => ({ label: p.label, lat: p.lat, lon: p.lon, kind: p.kind || 'ort' });
  const same = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;

  /* ── Liste ── */
  function rowHtml(it, i) {
    if (it.kind === 'region') {
      const lv = it.level || 0;
      return `<button type="button" class="vrow tight" data-i="${i}"><span class="vic lvsq lv-${lv}" aria-hidden="true">${lv || '–'}</span><span class="vtext"><b>${U.esc(it.label)}</b><span>Region${lv ? ` · ${U.esc(Icons.levelName(lv))}` : ''}</span></span></button>`;
    }
    if (it.kind === 'standort') {
      return `<button type="button" class="vrow tight" data-i="${i}"><span class="vic acc">${Icons.ui('navigate', 16)}</span><span class="vtext"><b>Mein Standort</b><span>${U.esc(it.sub || 'Aktueller Standort')}</span></span></button>`;
    }
    const k = KIND[it.kind] || KIND.sonst, pl = Places.parseLabel(it.label);
    const sub = [k[0], pl.where, it.ele ? `${it.ele} m` : ''].filter(Boolean).join(' · ');
    return `<button type="button" class="vrow tight" data-i="${i}"><span class="vic">${Icons.ui(k[1], 16)}</span><span class="vtext"><b>${U.esc(pl.name)}</b><span>${U.esc(sub)}</span></span></button>`;
  }
  function renderList(message) {
    listEl.hidden = !listOpen;
    if (!listOpen) return;
    const rows = items.map(rowHtml).join('');
    listEl.innerHTML = rows ? `<div class="vgroup">${rows}</div>` : `<div class="vgroup"><div class="vnote">${U.esc(message || 'Keine Treffer')}</div></div>`;
    statusEl.textContent = items.length ? `${items.length} Treffer` : message || 'Keine Treffer';
  }
  function baseItems() {
    return [{ kind: 'standort' }, ...recents().map((r) => ({ ...r }))];
  }
  async function run() {
    const my = ++seq;
    const text = q.trim();
    if (text.length < MIN_Q) { items = baseItems(); renderList(); return; }
    renderList('Suche …');
    items = [];
    try {
      const [places, regions] = await Promise.all([
        Places.search(text),
        typeof Places.regions === 'function' ? Places.regions(text).catch(() => []) : [],
      ]);
      if (my !== seq) return;
      const named = places.filter((p) => p.kind !== 'sonst');           // Gebäude, Bahnen, Gewässer u. Ä. sind keine Tourenziele
      items = [{ kind: 'standort' }, ...(named.length ? named : places).slice(0, MAX_PLACES), ...regions.slice(0, MAX_REGIONS)];
      renderList('Keine Treffer');
    } catch (e) { if (my === seq) { items = []; renderList(e.message || 'Suche nicht verfügbar'); } }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(run, DEBOUNCE_MS); };

  /* ── Auswahl ── */
  function setSel(p) {
    sel = p;
    input.value = p ? p.label : '';
    q = input.value;
    preview(true);
    sync();
  }
  function pick(it) {
    if (it.kind !== 'standort' && it.kind !== 'region') it = { ...it, label: Places.parseLabel(it.label).name || it.label };
    if (it.kind === 'standort') {
      if (it.lat != null) { setSel(pt({ ...it, label: 'Mein Standort', kind: 'standort' })); close(); return; }
      MapView.locate((p) => { setSel(pt({ label: 'Mein Standort', lat: p.lat, lon: p.lon, kind: 'standort' })); close(); });
      return;
    }
    setSel(pt(it));
    close();
  }
  function close() { listOpen = false; input.blur(); renderList(); }
  function preview(fit) { if (sel) MapView.showSearch(sel, mode === 'radius' ? km : 0, { fit }); }

  /* ── Zustand der Bedienelemente ── */
  const count = () => (update && Array.isArray(update.results) ? update.results.filter((r) => !r.excluded).length : null);
  const matches = () => { const s = stored(); const cur = mode === 'goal' ? s.goal : s.origin; return !!(update && s.mode === mode && same(cur, sel) && (mode === 'goal' || s.km === km) && s.day === day); };
  function sync() {
    kmWrap.hidden = mode !== 'radius';
    kmVal.textContent = `${km} km`;
    const n = matches() ? count() : null;
    ctaEl.textContent = n != null ? `${n} ${n === 1 ? 'Tour' : 'Touren'} anzeigen` : 'Touren suchen';
    ctaEl.setAttribute('aria-disabled', String(!sel));
  }

  function commit() {
    if (!sel) { input.focus(); return; }
    const s = { mode, km, day, ...(mode === 'goal' ? { goal: sel } : { origin: sel }) };
    U.store.set(SC_STORE.req, s);
    const rec = [sel, ...recents().filter((r) => !same(r, sel))].filter((r) => r.kind !== 'standort').slice(0, RECENT_MAX);
    U.store.set(SC_STORE.recent, rec);
    U.bus.emit('search:set', mode === 'goal' ? { goal: sel, km, day, mode } : { origin: sel, km, day, mode });
    MapView.showSearch(sel, mode === 'radius' ? km : 0, { fit: true });
    Sheet.open('treffer', {}, { replace: true });
  }

  /* ── Seite ── */
  function mount(el) {
    root = el;
    el.innerHTML = `<div class="page-body wh-body"><div class="pg pg-wohin">
      <div class="wh-top">
        <label class="vsearch">${Icons.ui('search', 18)}<input type="search" enterkeyhint="search" inputmode="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Wohin? Ort, Gipfel, Region" aria-label="Wohin? Ort, Gipfel, Region"></label>
        <button type="button" class="vbare wh-done">Fertig</button>
      </div>
      <div class="wh-mode"></div>
      <div class="vlist" hidden></div>
      <div class="wh-radius"><div class="rh"><label>Umkreis</label><b class="wh-km" aria-live="polite"></b></div><div class="wh-range"></div><div class="rm"><span>${KM_MIN} km</span><span>${KM_MAX} km</span></div></div>
      <div class="wh-day"><span class="vlabel">Tag</span><div class="wh-dayseg"></div></div>
      <button type="button" class="vcta wh-cta" aria-disabled="true">Touren suchen</button>
      <div class="sr-only" role="status" aria-live="polite"></div>
    </div></div>`;
    input = U.$('input', el); listEl = U.$('.vlist', el); ctaEl = U.$('.wh-cta', el); statusEl = U.$('[role="status"]', el);
    kmWrap = U.$('.wh-radius', el); kmVal = U.$('.wh-km', el);

    modeSeg = Controls.segment({ label: 'Suchart', options: MODES, value: mode, cols: true, onChange: (v) => { mode = v; preview(false); sync(); } });
    U.$('.wh-mode', el).appendChild(modeSeg.el);
    kmRange = Controls.range({ min: KM_MIN, max: KM_MAX, step: KM_STEP, value: km, label: 'Umkreis in Kilometern', onInput: (v) => { km = v; kmVal.textContent = `${km} km`; preview(false); }, onChange: () => sync() });
    U.$('.wh-range', el).appendChild(kmRange.el);
    kmRange.input.id = Controls.id('km'); U.$('label', kmWrap).htmlFor = kmRange.input.id;
    daySeg = Controls.segment({ label: 'Tag', options: DAYS, value: day, cols: true, onChange: (v) => { day = v; sync(); } });
    U.$('.wh-dayseg', el).appendChild(daySeg.el);

    input.addEventListener('input', () => { q = input.value; if (sel && q !== sel.label) sel = null; listOpen = true; sync(); schedule(); });
    input.addEventListener('focus', () => { listOpen = true; if (!q.trim() || (sel && q === sel.label)) { items = baseItems(); } input.select(); renderList(); if (q.trim().length >= MIN_Q && !(sel && q === sel.label)) schedule(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); if (items.length && listOpen) pick(items[0]); else close(); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    });
    listEl.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b && items[+b.dataset.i]) pick(items[+b.dataset.i]); });
    U.$('.wh-done', el).addEventListener('click', () => { if (sel) commit(); else if (!Sheet.back()) input.focus(); });
    ctaEl.addEventListener('click', commit);
    U.bus.on('search:update', (u) => { update = u; sync(); });
  }

  function show(params = {}) {
    const s = stored();
    mode = s.mode === 'goal' ? 'goal' : 'radius';
    km = Number.isFinite(s.km) ? U.clamp(s.km, KM_MIN, KM_MAX) : CFG.finder.kmDefault;
    day = Number.isInteger(s.day) ? s.day : 1;
    sel = (mode === 'goal' ? s.goal : s.origin) || s.origin || s.goal || null;
    q = sel ? sel.label : '';
    input.value = q;
    modeSeg.set(mode); kmRange.set(km); daySeg.set(day);
    listOpen = false; items = baseItems(); renderList();
    sync();
    // Fokus nur nach einer Nutzergeste (Tippen auf das Suchfeld der Startseite übergibt focus: true)
    if (params.focus) input.focus({ preventScroll: true });
  }
  function hide() {
    clearTimeout(timer); seq++;
    input.blur();
    // Vorschau zurücknehmen: das gespeicherte Suchgebiet gilt wieder
    const s = stored();
    if (s.mode === 'goal' && s.goal) MapView.showSearch(s.goal, 0); else if (s.origin) MapView.showSearch(s.origin, s.km || 0); else MapView.showSearch(null);
  }

  return { mount, show, hide, detent: 'full' };
})();
