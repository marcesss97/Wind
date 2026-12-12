/* ══════════════════════════ 68 · Ansicht «Treffer» (Sheet-Seite, Detent half → full) ══════════════════════════
   Ergebnisliste der Tourensuche. Daten: U.bus 'search:update' (Zustand von Search.state(): req, home, status, errors, progress,
   results[], excluded, candidates, travelMode, regions[]).
   Sheet: Zusammenfassungsleiste (Ort · km · Tag → wohin, Filter N → filter), Kopf «N Touren» mit Sortierung (Pull-down-Menü),
   Fortschrittsbalken, Karten je Tour, Abschnitt «N ausgeschlossen» (zugeklappt), Hinweise (alles ausgeschlossen, Fehler).
   Karte: Regionsflächen (Gefahrenstufenfarbe), Tour-Marker mit Risikoindex R (Ampelfarbe; ausgeschlossene grau und klein), Suchgebiet.
   Karte der Liste: Kachel = Risikoindex mit Ampel, daneben Bedingungen 0–100 (zwei getrennte Werte); Sortierung «Empfehlung» = Finder.compare.
   Marker antippen: Liste scrollt zur Karte der Tour und hebt sie hervor; zweites Antippen öffnet das Detail. Konstanten: CFG.views.treffer. */
const ViewTreffer = (() => {
  const TC = CFG.views.treffer, DAYS = CFG.views.start.days, MODE = CFG.views.start.modeLabel;
  const esc = U.esc;
  const PIN = 'tr-pin-', HL = 'tr-hl';

  let root, topEl, listEl, sumEl, headEl, barEl, menuEl;
  let st = null, sortKey = U.store.get(TC.store, TC.sorts[0].k), openEx = false, selId = null, visible = false, menuOpen = false;
  let lastHtml = '', lastTop = '', pins = new Map(), regionsSig = '', bulletin = null, fitKey = '', snowCache = new Map();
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

  /* ── Karten ── */
  function tags(e) {
    const t = [];
    if (e.cond) t.push(`<span class="tr-snow t-${esc(e.cond.type)}" aria-label="${esc(e.cond.label)}, Bedingungen ${Math.round(e.total)} von 100">${esc(e.cond.label)}<b>${Math.round(e.total)}</b></span>`);
    if (sortKey === 'snow' && snowOf(e) != null) t.push(`<span class="tr-tag">${U.fmt.num(snowOf(e))} cm / ${TC.snowDays} T</span>`);
    const asp = aspectText(e.aspect);
    if (asp) t.push(`<span class="tr-tag">${esc(asp)}</span>`);
    if (Number.isFinite(e.travelMin)) t.push(`<span class="tr-tag">${Icons.ui(e.travelMode === 'pt' ? 'pt' : 'car', 13)}${esc(MODE[e.travelMode === 'pt' ? 'pt' : 'car'])} ${esc(U.fmt.dur(e.travelMin))}</span>`);
    if (Number.isFinite(e.ascM)) t.push(`<span class="tr-tag">${U.fmt.num(e.ascM)} Hm</span>`);
    if (Number.isFinite(e.upMin)) t.push(`<span class="tr-tag">${esc(U.fmt.dur(e.upMin))}</span>`);
    return t.join('');
  }
  // Anteil rotes Gelände als Marke (nur wenn vorhanden)
  function riskTag(e) {
    const red = e.share ? Math.round(e.share[2] * 100) : 0;
    return red >= 1 ? `<span class="tr-tag" title="Anteil der Strecke im roten Gelände"><i class="tr-rdot r2"></i>${red} % rot</span>` : '';
  }
  function card(e) {
    // zweite Zeile: Route (Ausgangsort, «Von Klosters Dorf über Schlappin») vor Region und Schwierigkeit – gleichnamige Touren bleiben so unterscheidbar
    const sub = [e.routeName, e.region, e.diff].filter(Boolean).join(' · ');
    const why = e.reasons && e.reasons.length ? `<span class="tr-why">${Icons.ui('warn', 14)}<span>${esc(e.reasons[0])}${e.reasons.length > 1 ? ` <em>+${e.reasons.length - 1}</em>` : ''}</span></span>` : '';
    const lv = e.level ? `<span class="tr-lv lv-${e.level}" role="img" aria-label="Gefahrenstufe ${e.level}">${e.level}</span>` : '';
    return `<button type="button" class="tr-card${e.id === selId ? ' hl' : ''}" data-id="${esc(e.id)}">
      <span class="tr-row">${Blocks.riskTile(e.R, e.cls)}
        <span class="tr-main"><b>${esc(e.name)}</b>${sub ? `<span class="tr-sub">${esc(sub)}</span>` : ''}</span>${lv}</span>
      <span class="tr-tags">${tags(e)}${riskTag(e)}</span>${why}</button>`;
  }
  function exRow(e) {
    return `<button type="button" class="tr-ex${e.id === selId ? ' hl' : ''}" data-id="${esc(e.id)}">${Blocks.riskTile(e.R, e.cls, 'ex')}
      <span class="tr-main"><b>${esc(e.name)}</b><span class="tr-bad">${esc((e.reasons && e.reasons[0]) || 'Ausserhalb der Grenzen')}</span></span>${Icons.ui('next', 16, 'chev')}</button>`;
  }
  const skeleton = () => `<div class="tr-card sk" aria-hidden="true"><span class="tr-row"><span class="rk skel"></span><span class="tr-main"><i class="skel"></i><i class="skel s"></i></span></span><span class="tr-tags"><i class="skel t"></i><i class="skel t"></i><i class="skel t"></i></span></div>`;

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

  /* ── Kopf ── */
  function whereText() {
    const r = st && st.req;
    if (!r) return 'Wohin? Ort, Gipfel, Region';
    const day = (DAYS[r.day] || DAYS[1]).chip;
    return r.mode === 'goal' && r.goal ? `${r.goal.label} · ${day}` : `${(r.origin && r.origin.label) || 'Ausgangsort'} · ${r.km} km · ${day}`;
  }
  function renderTop(count) {
    const n = Filter.activeCount(), sortLabel = TC.sorts.find((s) => s.k === sortKey).label;
    const running = isRunning(), pr = st.progress;
    const html = `<div class="tr-sum"><button type="button" class="tr-where" data-act="wohin" aria-label="Suche ändern: ${esc(whereText())}">${Icons.ui('navigate', 14)}<span>${esc(whereText())}</span></button>
      <button type="button" class="tr-filt${n ? ' on' : ''}" data-act="filter" aria-label="${n ? `Filter, ${n} aktiv` : 'Filter'}">${Icons.ui('filter', 18)}${n ? `<b>${n}</b>` : ''}</button></div>
      <div class="tr-head"><h2 aria-live="polite">${count} ${count === 1 ? 'Tour' : 'Touren'}</h2>
        <button type="button" class="tr-sort" data-act="sort" aria-haspopup="menu" aria-expanded="${menuOpen}" aria-label="Sortierung: ${esc(sortLabel)}">${esc(sortLabel)}${Icons.ui('down', 14)}</button></div>
      ${running ? `<div class="vbar" role="progressbar" aria-label="Touren werden ausgewertet" aria-valuemin="0" aria-valuemax="${pr.total}" aria-valuenow="${pr.done + pr.failed}"><i style="width:${pr.total ? Math.round(((pr.done + pr.failed) / pr.total) * 100) : 4}%"></i></div>` : ''}`;
    if (html !== lastTop) { topEl.innerHTML = html; lastTop = html; menuEl = null; if (menuOpen) buildMenu(); }
  }
  function buildMenu() {
    if (menuEl) menuEl.remove();
    menuEl = U.h(`<div class="tr-menu" role="menu" aria-label="Sortierung">${TC.sorts.map((s) => `<button type="button" role="menuitemradio" aria-checked="${s.k === sortKey}" data-sort="${s.k}"><span>${esc(s.label)}</span>${Icons.ui('check', 18)}</button>`).join('')}</div>`);
    topEl.appendChild(menuEl);
    const b = U.$('.tr-sort', topEl);
    if (b) menuEl.style.top = `${b.offsetTop + b.offsetHeight + 2}px`;
  }
  function setMenu(on) {
    menuOpen = on;
    const b = U.$('.tr-sort', topEl);
    if (b) b.setAttribute('aria-expanded', String(on));
    if (on) buildMenu(); else if (menuEl) { menuEl.remove(); menuEl = null; }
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
    const t = e.target.closest('[data-act], [data-id], [data-sort]');
    if (menuOpen && !(t && t.dataset.sort)) { if (!t || t.dataset.act !== 'sort') setMenu(false); }
    if (!t) return;
    if (t.dataset.sort) { sortKey = t.dataset.sort; U.store.set(TC.store, sortKey); setMenu(false); lastTop = ''; render(); return; }
    if (t.dataset.id) { open(t.dataset.id); return; }
    switch (t.dataset.act) {
      case 'wohin': Sheet.open('wohin', { focus: false }); break;
      case 'filter': Sheet.open('filter'); break;
      case 'sort': setMenu(!menuOpen); break;
      case 'ex': openEx = !openEx; render(); break;
      case 'retry': Search.retry(); break;
    }
  }

  function mount(el) {
    root = el;
    el.innerHTML = '<div class="tr-top sh-head"></div><div class="page-body tr-list"></div>';
    topEl = U.$('.tr-top', el); listEl = U.$('.tr-list', el);
    el.addEventListener('click', onClick);
    document.addEventListener('pointerdown', (e) => { if (menuOpen && !e.target.closest('.tr-menu, .tr-sort')) setMenu(false); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen) { e.stopPropagation(); setMenu(false); U.$('.tr-sort', topEl).focus(); } });
    U.bus.on('search:update', onUpdate);
    U.bus.on('filter:changed', () => { if (visible) { lastTop = ''; render(); } });
    st = Search.state();
  }
  function show() {
    visible = true;
    st = Search.state(); snowCache = new Map();
    setMenu(false);
    render(); drawMap();
  }
  function hide() { visible = false; setMenu(false); clearMap(); }

  return { mount, show, hide, detent: 'half', grabber: true };
})();
