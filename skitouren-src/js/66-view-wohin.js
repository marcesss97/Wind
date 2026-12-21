/* ══════════════════════════ 66 · Ansicht «Wohin?» (Sheet-Seite, voll) ══════════════════════════
   Suchfeld mit «Abbrechen» und Liste (Mein Standort, zuletzt gesuchte Orte; beim Tippen Orte, Gipfel und Bulletin-Regionen).
   Antippen sucht sofort: Gipfel und Pässe als Ziel, alles andere im Umkreis. Umkreis und Tag bleiben und lassen sich in den Treffern ändern (64). */
const ViewWohin = (() => {
  const { debounceMs: DEBOUNCE_MS, recentMax: RECENT_MAX, minQ: MIN_Q, maxPlaces: MAX_PLACES, maxRegions: MAX_REGIONS, kind: KIND } = CFG.views.wohin;
  const RECENT = CFG.search.store.recent;

  let input, listEl, statusEl, items = [], seq = 0, timer = 0;

  const recents = () => U.store.get(RECENT, []);
  const pt = (p) => ({ label: p.label, lat: p.lat, lon: p.lon, kind: p.kind || 'ort' });
  const same = (a, b) => a && b && Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;

  /* ── Liste ── */
  function rowHtml(it, i) {
    const row = (icon, title, sub) => `<button type="button" class="vrow tight" data-i="${i}">${icon}<span class="vtext"><b>${U.esc(title)}</b><span>${U.esc(sub)}</span></span></button>`;
    if (it.kind === 'region') {
      const lv = it.level || 0;
      return row(`<span class="vic lvsq lv-${lv}" aria-hidden="true">${lv || '–'}</span>`, it.label, `Region${lv ? ` · ${Icons.levelName(lv)}` : ''}`);
    }
    if (it.kind === 'standort') return row(`<span class="vic acc">${Icons.ui('navigate', 16)}</span>`, 'Mein Standort', 'Touren in deiner Nähe');
    const k = KIND[it.kind] || KIND.sonst, pl = Places.parseLabel(it.label);
    return row(`<span class="vic">${Icons.ui(k[1], 16)}</span>`, pl.name, [k[0], pl.where, it.ele ? `${it.ele} m` : ''].filter(Boolean).join(' · '));
  }
  function render(message = '') {
    const rows = items.map(rowHtml), n = items.findIndex((x) => x.kind !== 'standort');
    const recent = input.value.trim().length < MIN_Q && n > 0;
    listEl.innerHTML = (recent ? `<div class="vgroup">${rows.slice(0, n).join('')}</div><span class="vlabel">Zuletzt gesucht</span><div class="vgroup">${rows.slice(n).join('')}</div>` : rows.length ? `<div class="vgroup">${rows.join('')}</div>` : '')
      + (message ? `<div class="vnote">${U.esc(message)}</div>` : '');
    statusEl.textContent = message || `${items.length} Vorschläge`;
  }
  async function run() {
    const my = ++seq, text = input.value.trim();
    if (text.length < MIN_Q) { items = [{ kind: 'standort' }, ...recents()]; render(); return; }
    if (!items.some((x) => x.kind !== 'standort')) render('Suche …');
    try {
      const [places, regions] = await Promise.all([Places.search(text), Places.regions(text).catch(() => [])]);
      if (my !== seq) return;
      const named = places.filter((p) => p.kind !== 'sonst');           // Gebäude, Bahnen, Gewässer u. Ä. sind keine Tourenziele
      items = [...(named.length ? named : places).slice(0, MAX_PLACES), ...regions.slice(0, MAX_REGIONS)];
      render(items.length ? '' : 'Keine Treffer');
    } catch (e) { if (my === seq) { items = []; render(e.message || 'Suche nicht verfügbar'); } }
  }

  /* ── Auswahl: sofort suchen ── */
  function pick(it) {
    if (it.kind === 'standort') { input.blur(); MapView.locate((p) => go({ label: 'Mein Standort', lat: p.lat, lon: p.lon, kind: 'standort' })); return; }
    go(pt(it.kind === 'region' ? it : { ...it, label: Places.parseLabel(it.label).name || it.label }));
  }
  function go(p) {
    input.blur();
    if (p.kind !== 'standort') U.store.set(RECENT, [p, ...recents().filter((r) => !same(r, p))].slice(0, RECENT_MAX));
    const mode = SearchOpts.isPeak(p) ? 'goal' : 'radius';
    SearchOpts.search(p, { mode });
    const s = SearchOpts.stored();
    MapView.showSearch(p, mode === 'radius' ? s.km : 0, { fit: true });
    if (Sheet.previous === 'treffer') Sheet.back(); else Sheet.open('treffer', {}, { replace: true });
  }

  /* ── Seite ── */
  function mount(el) {
    el.innerHTML = `<div class="page-body wh-body"><div class="pg pg-wohin">
      <div class="wh-top">
        <label class="vsearch">${Icons.ui('search', 18)}<input type="search" enterkeyhint="search" inputmode="search" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Wohin? Ort, Gipfel, Region" aria-label="Wohin? Ort, Gipfel, Region"></label>
        <button type="button" class="vbare wh-cancel">Abbrechen</button>
      </div>
      <div class="vlist pg"></div>
      <div class="sr-only" role="status" aria-live="polite"></div>
    </div></div>`;
    input = U.$('input', el); listEl = U.$('.vlist', el); statusEl = U.$('[role="status"]', el);
    input.addEventListener('input', () => { clearTimeout(timer); seq++; if (input.value.trim().length < MIN_Q) run(); else timer = setTimeout(run, DEBOUNCE_MS); });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const first = items.find((x) => x.kind !== 'standort');
      if (first && input.value.trim().length >= MIN_Q) pick(first); else input.blur();
    });
    listEl.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b && items[+b.dataset.i]) pick(items[+b.dataset.i]); });
    U.$('.wh-cancel', el).addEventListener('click', () => { input.blur(); Sheet.back(); });
  }
  function show(params = {}) {
    input.value = '';
    run();
    if (params.focus) input.focus({ preventScroll: true });              // nur nach einer Nutzergeste (iOS öffnet die Tastatur sonst nicht)
  }
  function hide() { clearTimeout(timer); seq++; input.blur(); }

  return { mount, show, hide, detent: 'full' };
})();
