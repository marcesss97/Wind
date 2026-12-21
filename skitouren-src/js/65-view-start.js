/* ══════════════════════════ 65 · Ansicht «Start» (Sheet-Seite) ══════════════════════════
   Suchfeld, drei Schnellaktionen (Zeichnen, Meine Touren, GPX; schon im kleinen Sheet sichtbar), dann die besten Touren der letzten Suche
   mit den Suchoptionen (64) und zuletzt Lage, Vor Ort, Wissen. «Meine Touren» ist eine eigene Seite (ViewMeine, unten).
   Zeile: Risikokachel (Index R mit Ampel) links, Bedingungen 0–100 rechts (zwei getrennte Werte); Reihenfolge = Finder.compare.
   Daten: U.bus 'search:update' {origin, goal, km, day, mode, results:[…], progress} und U.store 'search'. */
const SavedTours = (() => {
  const all = () => { const v = U.store.get('plan.saved', []); return (Array.isArray(v) ? v : Object.values(v || {})).filter((r) => r && (r.name || r.line)); };
  function open(i) {
    const r = all()[i];
    if (!r) return;
    if (Array.isArray(r.line) && r.line.length > 1) Sheet.open('detail', { line: r.line, name: r.name, source: r.source, savedId: r.id, note: r.note, url: r.url, diff: r.diff, ck: r.ck });
    else Sheet.open('route', { saved: r.id ?? i });
  }
  return { all, open };
})();

const ViewStart = (() => {
  const VC = CFG.views.start, SHOW = VC.show, DAYS = VC.days;

  let root, headEl, listEl, quickEl, opts, update = null, autoHalfKey = null, fileInput;

  const keyOf = (s) => JSON.stringify([s.mode, s.origin && [s.origin.lat, s.origin.lon], s.goal && [s.goal.lat, s.goal.lon], s.km, s.day]);

  /* ── Schnellaktionen ── */
  const quick = (act, icon, label, badge) => `<button type="button" class="qk" data-act="${act}"><span class="qk-ic">${Icons.ui(icon, 22)}${badge ? `<i>${badge}</i>` : ''}</span><span>${U.esc(label)}</span></button>`;
  const renderQuick = () => SearchOpts.put(quickEl, quick('draw', 'draw', 'Route zeichnen') + quick('meine', 'save', 'Meine Touren', SavedTours.all().length) + quick('gpx', 'import', 'GPX öffnen'));

  /* ── Trefferliste (beste 3) ── */
  const aspectText = (a) => (typeof a === 'number' ? U.fmt.aspect(a) : a ? (CFG.aspectDe[a] || String(a)) : '');
  function sub(r) {
    const travel = Number.isFinite(r.travelMin) ? `${U.fmt.dur(r.travelMin)} ${VC.modeLabel[r.travelMode === 'pt' ? 'pt' : 'car']}` : '';
    const asc = Number.isFinite(r.ascM) ? `${U.fmt.num(r.ascM)} Hm` : '';
    return [r.cond && (CFG.cond.short[r.cond.type] || r.cond.label), aspectText(r.aspect), asc, travel].filter(Boolean).map((t) => t.replace(/ /g, '\u00a0')).join(' · ');   // Umbruch nur zwischen den Angaben
  }
  const tourRow = (r) => `<button type="button" class="vrow" data-tour="${U.esc(r.id)}">
      ${Blocks.riskTile(r.R, r.cls)}
      <span class="vtext"><b>${U.esc(r.name)}</b><span class="vsub2">${U.esc(sub(r))}</span></span>
      ${Blocks.condNum(r.total)}</button>`;
  function renderList() {
    const p = SearchOpts.place(), day = DAYS[SearchOpts.day()];
    opts.el.hidden = !p;
    if (!p) { SearchOpts.put(headEl, ''); SearchOpts.put(listEl, ''); return; }
    opts.render();
    const results = update && Array.isArray(update.results) ? update.results : [];
    const all = results.filter((r) => !r.excluded && r.total != null).sort(Finder.compare), ex = results.filter((r) => r.excluded).length;
    const pr = update && update.progress, running = pr && pr.total > pr.done + (pr.failed || 0);
    const count = update ? (running ? `${pr.done} von ${pr.total}` : `${all.length} ${all.length === 1 ? 'Tour' : 'Touren'}`) : 'Wird gesucht …';
    SearchOpts.put(headEl, `<button type="button" class="st-h" data-act="all" aria-label="${U.esc(p.label)}: alle Touren"><h2>${U.esc(p.label)}</h2>${Icons.ui('next', 18)}</button><span aria-live="polite">${U.esc(count)}</span>`);
    let h = '';
    if (running) h += `<div class="vbar" role="progressbar" aria-label="Touren werden ausgewertet" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done}"><i style="width:${Math.round((pr.done / pr.total) * 100)}%"></i></div>`;
    if (all.length) {
      h += `<div class="vgroup">${all.slice(0, SHOW).map(tourRow).join('')}<button type="button" class="vrow link" data-act="all"><span>${all.length > SHOW ? `Alle ${all.length} Touren` : 'Liste und Karte'}</span>${Icons.ui('next', 16, 'chev')}</button></div>`;
    } else if (update && !running && ex) {
      h += `<div class="vgroup"><div class="vempty"><b>${ex} ${ex === 1 ? 'Tour' : 'Touren'} ausserhalb deiner Grenzen</b><span>${U.esc(day.head)} passt keine Tour zu deinem Filter.</span><button type="button" class="vchip acc" data-act="all">Ansehen</button></div></div>`;
    } else if (update && !running) {
      h += '<div class="vgroup"><div class="vempty"><b>Keine Touren gefunden</b><span>Wähle einen grösseren Umkreis oder einen anderen Ort.</span></div></div>';
    } else h += '<div class="vgroup"><div class="vnote">Touren werden gesucht und ausgewertet …</div></div>';
    SearchOpts.put(listEl, h);
  }
  const toolRow = (act, icon, title, subtitle) => `<button type="button" class="vrow tight" data-act="${act}"><span class="vic">${Icons.ui(icon, 16)}</span><span class="vtext"><b>${U.esc(title)}</b><span>${U.esc(subtitle)}</span></span>${Icons.ui('next', 16, 'chev')}</button>`;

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
  function onClick(e) {
    const t = e.target.closest('[data-tour], [data-act]');
    if (!t) return;
    if (t.dataset.tour) { Sheet.open('detail', { id: t.dataset.tour }); return; }
    switch (t.dataset.act) {
      case 'search': Sheet.open('wohin', { focus: true }); break;
      case 'all': Sheet.open('treffer'); break;
      case 'draw': Sheet.open('route', { mode: 'draw' }); break;
      case 'gpx': fileInput.value = ''; fileInput.click(); break;
      default: Sheet.open(t.dataset.act);                       // meine, lage, vorort, info
    }
  }

  /* ── Suchgebiet auf der Karte ── */
  function drawArea() {
    const s = SearchOpts.stored(), p = SearchOpts.place(s);
    MapView.showSearch(p, p && s.mode !== 'goal' ? s.km || 0 : 0);
  }

  /* ── Seite ── */
  function mount(el) {
    root = el;
    el.innerHTML = `<div class="page-body"><div class="pg">
      <h1 class="sr-only">Skitourenplaner</h1>
      <button type="button" class="vsearch" data-act="search" aria-label="Suchen: Wohin? Ort, Gipfel, Region">${Icons.ui('search', 18)}<span>Wohin? Ort, Gipfel, Region</span></button>
      <div class="qks"></div>
      <div class="pg st-tours"><div class="vhead"></div><div class="pg st-list"></div></div>
      <div class="vgroup st-more">${toolRow('lage', 'layers', 'Lage und Bulletin', 'Gefahrenstufe und Lawinenprobleme')}${toolRow('vorort', 'target', 'Vor Ort', 'Hang im Gelände beurteilen')}${toolRow('info', 'book', 'Wissen und Methode', 'So rechnet der Planer, Quellen')}</div>
    </div></div>`;
    headEl = U.$('.st-tours .vhead', el); listEl = U.$('.st-list', el); quickEl = U.$('.qks', el);
    opts = SearchOpts.create();
    headEl.after(opts.el);
    fileInput = U.h('<input type="file" accept=".gpx,application/gpx+xml,.xml" hidden>');
    fileInput.addEventListener('change', () => { if (fileInput.files && fileInput.files[0]) importGpx(fileInput.files[0]); });
    el.appendChild(fileInput);
    el.addEventListener('click', onClick);
    U.bus.on('search:update', (u) => {
      update = u;
      renderList();
      const k = keyOf(SearchOpts.stored());
      if (Sheet.current !== 'start') return;
      if (u.results && u.results.length && Sheet.detent === 'peek' && autoHalfKey !== k) { autoHalfKey = k; Sheet.setDetent('half'); }
      drawArea();
    });
  }
  function show() { renderQuick(); renderList(); drawArea(); }
  const detent = () => (update && update.results && update.results.some((r) => !r.excluded) ? 'half' : 'peek');

  return { mount, show, detent, hide() {}, grabber: true };
})();

/* ── «Meine Touren»: gespeicherte Touren und Routen ── */
const ViewMeine = (() => {
  const SOURCE = CFG.views.start.source;
  let bodyEl;
  // «3 von 5 beurteilt» aus dem Einzelhang-Check (Beurteilungen bleiben bei der gespeicherten Tour)
  function ckText(r) {
    const p = r.ck ? Check.progress(r.ck) : null;
    return p && p.done ? `${p.done}${p.total != null ? ` von ${p.total}` : ''} beurteilt` : '';
  }
  const sub = (r) => [Number.isFinite(r.upM) ? `${U.fmt.num(r.upM)} Hm` : '', Number.isFinite(r.distM) ? U.fmt.km(r.distM) : '', SOURCE[r.source] || '', ckText(r)].filter(Boolean).join(' · ');
  function show() {
    const list = SavedTours.all();
    bodyEl.innerHTML = list.length
      ? `<div class="vgroup">${list.map((r, i) => `<button type="button" class="vrow tight" data-saved="${i}"><span class="vic">${Icons.ui(r.source === 'sac' ? 'peak' : 'route', 16)}</span><span class="vtext"><b>${U.esc(r.name || 'Route')}</b><span>${U.esc(sub(r))}</span></span>${Icons.ui('next', 16, 'chev')}</button>`).join('')}</div>`
      : `<div class="vempty">${Icons.ui('save', 28)}<b>Noch keine Touren</b><span>Tippe bei einer Tour auf «Speichern» oder zeichne eine eigene Route.</span><button type="button" class="vchip acc" data-draw>${Icons.ui('draw', 14)}Route zeichnen</button></div>`;
  }
  function mount(el) {
    bodyEl = Sheet.scaffold(el, { title: 'Meine Touren' }).body;
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-saved], [data-draw]');
      if (!t) return;
      if (t.dataset.saved != null) SavedTours.open(+t.dataset.saved); else Sheet.open('route', { mode: 'draw' });
    });
  }
  return { mount, show, hide() {}, detent: 'half', grabber: true };
})();
