/* ══════════════════════════ 68 · Ansicht «Treffer» (Sheet-Seite, Detent half → full) ══════════════════════════
   Ergebnisliste der Tourensuche. Daten: U.bus 'search:update' (Zustand von Search.state(): req, home, status, errors, progress,
   results[], excluded, candidates, travelMode, regions[]).
   Sheet: Ort (→ wohin) und Filter, Suchoptionen Umkreis · Tag · Schnee (64), «N Touren» mit Sortierung (Auswahlmenü des Handys),
   Fortschrittsbalken, Karten je Tour, Abschnitt «N ausgeschlossen» (zugeklappt), Hinweise (alles ausgeschlossen, Fehler).
   Karte: Regionsflächen (Gefahrenstufenfarbe), Tour-Marker mit Risikoindex R (Ampelfarbe; ausgeschlossene grau und klein), Suchgebiet.
   Karte der Liste: Kachel = Risikoindex mit Ampel, daneben Bedingungen 0–100 (zwei getrennte Werte); Sortierung «Empfehlung» = Finder.compare.
   Marker antippen: Liste scrollt zur Karte der Tour und hebt sie hervor; zweites Antippen öffnet das Detail. Konstanten: CFG.views.treffer. */
const ViewTreffer = (() => {
  const TC = CFG.views.treffer, MODE = CFG.views.start.modeLabel;
  const esc = U.esc;
  const PIN = 'tr-pin-', HL = 'tr-hl';

  let root, listEl, sumEl, countEl, sortEl, barEl, opts;
  let st = null, sortKey = U.store.get(TC.store, TC.sorts[0].k), openEx = false, selId = null, visible = false;
  let lastHtml = '', pins = new Map(), regionsSig = '', bulletin = null, fitKey = '', snowCache = new Map();
  if (!TC.sorts.some((s) => s.k === sortKey)) sortKey = TC.sorts[0].k;

  const reqKey = () => (st && st.req ? JSON.stringify([st.req.mode, st.req.origin, st.req.goal, st.req.km, st.req.day]) : '');
  const aspectText = (a) => (typeof a === 'number' ? U.fmt.aspect(a) : a ? CFG.aspectDe[a] || String(a) : '');
  const isRunning = () => !!st && (st.status.routes === 'loading' || st.status.regions === 'loading' || st.progress.total > st.progress.done + st.progress.failed);

  /* ── Sortierung ── */
  // Neuschnee der letzten TC.snowDays Tage (cm) einer Tour; aus der Bewertung der Suche, je Stand zwischengemerkt
  function snowOf(e) {
    const k = e.id;
    if (snowCache.has(k)) return snowCache.get(k);
    const r = Search.result(k), m = r && r.evaluation && r.evaluation.facts.m, v = m ? m[`hn${TC.snowDays}`] : null;
    snowCache.set(k, v == null ? null : v);
    return snowCache.get(k);
  }
  const num = (v, dflt) => (v == null || !Number.isFinite(v) ? dflt : v);
  const SORTERS = {
    rec: Finder.compare,
    travel: (a, b) => num(a.travelMin, Infinity) - num(b.travelMin, Infinity),
    asc: (a, b) => num(a.ascM, Infinity) - num(b.ascM, Infinity),
    snow: (a, b) => num(snowOf(b), -1) - num(snowOf(a), -1),
  };
  const sortList = (list) => [...list].sort((a, b) => SORTERS[sortKey](a, b) || Finder.compare(a, b) || a.name.localeCompare(b.name, 'de'));

  /* ── Karten: Name, Route, eine Zeile Fakten; links Risiko, rechts Bedingungen ── */
  function facts(e) {
    const red = e.share ? Math.round(e.share[2] * 100) : 0;
    return [
      e.level ? `Stufe ${e.level}` : '',
      sortKey === 'snow' && snowOf(e) != null ? `${U.fmt.num(snowOf(e))} cm neu` : '',
      aspectText(e.aspect),
      Number.isFinite(e.ascM) ? `${U.fmt.num(e.ascM)} Hm` : '',
      Number.isFinite(e.upMin) ? `${U.fmt.dur(e.upMin)} Aufstieg` : '',
      Number.isFinite(e.travelMin) ? `${MODE[e.travelMode === 'pt' ? 'pt' : 'car']} ${U.fmt.dur(e.travelMin)}` : '',
      red >= 1 ? `${red} % rot` : '',
    ].filter(Boolean).map((t) => esc(t.replace(/ /g, '\u00a0'))).join(' · ');   // Umbruch nur zwischen den Angaben
  }
  function card(e) {
    // zweite Zeile: Route («Von Klosters Dorf über Schlappin»), sonst Region – gleichnamige Touren bleiben so unterscheidbar
    const sub = [e.routeName || e.region, e.diff].filter(Boolean).join(' · ');
    const why = e.reasons && e.reasons.length ? `<span class="tr-why">${Icons.ui('warn', 14)}<span>${esc(e.reasons[0])}${e.reasons.length > 1 ? ` <em>+${e.reasons.length - 1}</em>` : ''}</span></span>` : '';
    return `<button type="button" class="tr-card${e.id === selId ? ' hl' : ''}" data-id="${esc(e.id)}">
      <span class="tr-row">${Blocks.riskTile(e.R, e.cls)}
        <span class="tr-main"><b>${esc(e.name)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>${Blocks.condNum(e.total, e.cond && (CFG.cond.short[e.cond.type] || e.cond.label))}</span>
      <span class="tr-facts">${facts(e)}</span>${why}</button>`;
  }
  function exRow(e) {
    return `<button type="button" class="tr-ex${e.id === selId ? ' hl' : ''}" data-id="${esc(e.id)}">${Blocks.riskTile(e.R, e.cls, 'ex')}
      <span class="tr-main"><b>${esc(e.name)}</b><span class="tr-bad">${esc((e.reasons && e.reasons[0]) || 'Ausserhalb der Grenzen')}</span></span>${Icons.ui('next', 16, 'chev')}</button>`;
  }
  const skeleton = () => `<div class="tr-card sk" aria-hidden="true"><span class="tr-row"><span class="rk skel"></span><span class="tr-main"><i class="skel"></i><i class="skel s"></i></span></span><span class="tr-facts"><i class="skel"></i></span></div>`;

  /* ── Hinweise ── */
  function notes(done, fresh) {
    const out = [], er = st.errors, pr = st.progress;
    const note = (kind, text, act, label) => `<div class="tr-note ${kind}" role="${kind === 'err' ? 'alert' : 'status'}">${Icons.ui('warn', 18)}<span class="tr-nt">${esc(text)}</span>${act ? `<button type="button" class="tr-nbtn" data-act="${act}">${esc(label)}</button>` : ''}</div>`;
    if (er.routes || er.regions) out.push(note('err', `Die Suche ist fehlgeschlagen: ${er.routes || er.regions}`, 'retry', 'Erneut versuchen'));
    else if (!isRunning() && pr.failed) out.push(note('err', `${pr.failed} ${pr.failed === 1 ? 'Tour konnte' : 'Touren konnten'} nicht ausgewertet werden.`, 'retry', 'Erneut versuchen'));
    if (er.travel) out.push(note('warn', `Anreisezeit nicht verfügbar: ${er.travel}`, 'retry', 'Erneut versuchen'));
    if (!isRunning() && !er.routes && !er.regions && done.length && !fresh.length) {
      out.push(`<div class="tr-banner" role="status"><span class="tr-bt"><b>Alle ${done.length} ${done.length === 1 ? 'Tour ist' : 'Touren sind'} ausgeschlossen</b><span>Deine Grenzen lassen keine Tour zu. Lockere eine Grenze, um Touren zu sehen.</span></span><button type="button" class="tr-bbtn" data-act="filter">Grenzen anpassen</button></div>`);
    }
    return out.join('');
  }

  /* ── Kopf: Ort und Filter, Suchoptionen (64), Anzahl mit Sortierung, Fortschritt ── */
  function renderTop(count) {
    const n = Filter.activeCount(), running = isRunning(), pr = st.progress, pl = SearchOpts.place(), put = SearchOpts.put;
    const label = pl ? pl.label : 'Wohin? Ort, Gipfel, Region';
    put(sumEl, `<button type="button" class="sh-back tr-back" data-act="back" aria-label="Zurück">${Icons.ui('back', 20)}</button>
      <button type="button" class="tr-where" data-act="wohin" aria-label="Suche ändern: ${esc(label)}">${Icons.ui('search', 16)}<span>${esc(label)}</span></button>
      <button type="button" class="tr-filt${n ? ' on' : ''}" data-act="filter" aria-label="${n ? `Filter, ${n} aktiv` : 'Filter'}">${Icons.ui('filter', 18)}${n ? `<b>${n}</b>` : ''}</button>`);
    opts.el.hidden = !pl; opts.render();
    put(countEl, running && !count ? 'Suche …' : `${count} ${count === 1 ? 'Tour' : 'Touren'}`);
    put(sortEl, `<span>${esc(TC.sorts.find((s) => s.k === sortKey).label)}</span>${Icons.ui('down', 14)}<select aria-label="Sortierung">${TC.sorts.map((s) => `<option value="${s.k}"${s.k === sortKey ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select>`);
    put(barEl, running ? `<div class="vbar" role="progressbar" aria-label="Touren werden ausgewertet" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done + pr.failed}"><i style="width:${pr.total ? Math.round(((pr.done + pr.failed) / pr.total) * 100) : 4}%"></i></div>` : '');
  }

  /* ── Liste ── */
  function render() {
    if (!root || !st) return;
    const all = st.results, done = all.filter((e) => e.total != null), fresh = sortList(done.filter((e) => !e.excluded)), ex = sortList(done.filter((e) => e.excluded));
    const pending = all.filter((e) => e.pending).length, running = isRunning();
    let h = '';
    if (!st.req) {
      h = `<div class="vempty">${Icons.ui('mountain', 28)}<b>Noch keine Suche</b><span>Wähle ein Ziel, um Touren zu finden.</span><button type="button" class="vchip acc" data-act="wohin">${Icons.ui('search', 14)}Wohin?</button></div>`;
    } else {
      h += notes(done, fresh);
      h += fresh.map(card).join('');
      if (running && (pending || !done.length)) h += Array.from({ length: Math.min(TC.skeleton, Math.max(pending, 1)) }, skeleton).join('');
      if (!running && !done.length && !st.errors.routes && !st.errors.regions && !st.progress.failed) {
        h += `<div class="vempty"><b>Keine Touren gefunden</b><span>Vergrössere den Umkreis oder wähle einen anderen Ort.</span><button type="button" class="vchip acc" data-act="wohin">${Icons.ui('search', 14)}Suche ändern</button></div>`;
      }
      if (ex.length) {
        h += `<div class="tr-exsec"><button type="button" class="tr-exbtn" data-act="ex" aria-expanded="${openEx}"><span>${ex.length} ausgeschlossen</span>${Icons.ui('next', 16, 'chev')}</button>
          <div class="tr-exlist${openEx ? ' open' : ''}"${openEx ? '' : ' inert'}><div class="tr-exin"><div class="vgroup">${ex.map(exRow).join('')}</div></div></div></div>`;
      }
    }
    renderTop(fresh.length);
    if (h !== lastHtml) {
      const y = listEl.scrollTop;
      listEl.innerHTML = h; lastHtml = h;
      listEl.scrollTop = y;
    }
  }

  /* ── Auswahl ── */
  const entry = (id) => (st ? st.results.find((e) => e.id === id) : null);
  function scrollTo(id) {
    const el = U.$(`[data-id="${CSS.escape(id)}"]`, listEl);
    if (!el) return;
    const top = listEl.scrollTop + el.getBoundingClientRect().top - listEl.getBoundingClientRect().top - 4;
    listEl.scrollTo({ top: Math.max(0, top), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function select(id, { scroll = true } = {}) {
    selId = id;
    const e = entry(id);
    if (e && e.excluded) openEx = true;
    render();
    drawPins();
    MapView.clear(HL);
    if (e && e.line) MapView.drawRoute(HL, e.line, { weight: 4 });
    if (scroll) { if (Sheet.detent === 'peek') Sheet.setDetent('half'); requestAnimationFrame(() => scrollTo(id)); }
  }
  function open(id) { Sheet.open('detail', { id }); }
  function onPin(id) { if (selId === id) open(id); else select(id); }

  /* ── Karte ── */
  function pinHtml(e, hl) {
    return e.excluded ? `<div class="tr-pin ex${hl ? ' hl' : ''}"></div>` : `<div class="tr-pin r${e.cls}${hl ? ' hl' : ''}">${Risk.rText(e.R)}</div>`;
  }
  function drawPins() {
    if (!visible || !st) return;
    const want = new Map();
    st.results.filter((e) => e.total != null && Number.isFinite(e.lat)).forEach((e) => want.set(e.id, e));
    for (const id of [...pins.keys()]) if (!want.has(id)) { MapView.clear(PIN + id); pins.delete(id); }
    for (const [id, e] of want) {
      const hl = id === selId, sig = `${e.excluded}|${e.cls}|${Risk.rText(e.R)}|${hl}`;
      if (pins.get(id) === sig) continue;
      const size = e.excluded ? [16, 16] : [38, 26];
      const m = MapView.marker(PIN + id, { lat: e.lat, lon: e.lon }, pinHtml(e, hl), { size, onClick: () => onPin(id) });
      if (m && m.setZIndexOffset) m.setZIndexOffset(hl ? 2000 : e.excluded ? 0 : 500 + Math.round(e.total) - (e.cls || 0) * 100);
      pins.set(id, sig);
    }
  }
  function drawRegions() {
    if (!visible || !st) return;
    const sig = st.regions.map((r) => `${r.id}:${r.level}`).join(',');
    if (sig === regionsSig) return;
    if (!bulletin) { Bulletin.load().then((b) => { bulletin = b; regionsSig = ''; drawRegions(); }, () => {}); return; }
    regionsSig = sig;
    const items = st.regions.map((r) => ({ id: r.id, region: bulletin.regions.find((x) => x.id === r.id), color: (CFG.levels[r.level] || CFG.levels[0]).color, label: `${r.name} · ${Icons.levelName(r.level)}` })).filter((x) => x.region);
    MapView.regionFill(items.length ? items : null);
  }
  function drawArea() {
    const r = st && st.req;
    if (r && r.mode === 'goal' && r.goal) MapView.showSearch(r.goal, 0);
    else if (r && r.origin) MapView.showSearch(r.origin, r.km || 0);
    else MapView.showSearch(null);
  }
  function fitOnce() {
    const k = reqKey();
    if (!k || fitKey === k || !st) return;
    const pts = st.results.filter((e) => e.total != null && Number.isFinite(e.lat)).map((e) => ({ lat: e.lat, lon: e.lon }));
    if (!pts.length) return;
    const r = st.req;
    if (r.origin) pts.push(r.origin); else if (r.goal) pts.push(r.goal);
    fitKey = k;
    MapView.fit(pts, { maxZoom: TC.fitMax });
  }
  function drawMap() { drawArea(); drawRegions(); drawPins(); fitOnce(); }
  function clearMap() {
    for (const id of pins.keys()) MapView.clear(PIN + id);
    pins = new Map(); regionsSig = '';
    MapView.clear(HL);
    MapView.regionFill(null);
  }

  /* ── Ereignisse ── */
  function onUpdate(u) {
    if (reqKeyOf(u) !== reqKey()) { selId = null; openEx = false; }
    st = u; snowCache = new Map();
    if (!visible) return;
    render(); drawMap();
  }
  const reqKeyOf = (u) => (u && u.req ? JSON.stringify([u.req.mode, u.req.origin, u.req.goal, u.req.km, u.req.day]) : '');

  function onClick(e) {
    const t = e.target.closest('[data-act], [data-id]');
    if (!t) return;
    if (t.dataset.id) { open(t.dataset.id); return; }
    switch (t.dataset.act) {
      case 'wohin': Sheet.open('wohin', { focus: true }); break;
      case 'filter': Sheet.open('filter'); break;
      case 'back': Sheet.back(); break;
      case 'ex': openEx = !openEx; render(); break;
      case 'retry': Search.retry(); break;
    }
  }

  function mount(el) {
    root = el;
    el.innerHTML = '<div class="tr-top sh-head"><div class="tr-sum"></div><div class="tr-head"><h2 aria-live="polite"></h2><label class="tr-sort"></label></div><div class="tr-prog"></div></div><div class="page-body tr-list"></div>';
    sumEl = U.$('.tr-sum', el); countEl = U.$('h2', el); sortEl = U.$('.tr-sort', el); barEl = U.$('.tr-prog', el); listEl = U.$('.tr-list', el);
    opts = SearchOpts.create();
    sumEl.after(opts.el);
    sortEl.addEventListener('change', (e) => { sortKey = e.target.value; U.store.set(TC.store, sortKey); e.target.blur(); render(); });
    el.addEventListener('click', onClick);
    U.bus.on('search:update', onUpdate);
    U.bus.on('filter:changed', () => { if (visible) render(); });
    st = Search.state();
  }
  function show() {
    visible = true;
    st = Search.state(); snowCache = new Map();
    render(); drawMap();
  }
  function hide() { visible = false; clearMap(); }

  return { mount, show, hide, detent: 'half', grabber: true };
})();
