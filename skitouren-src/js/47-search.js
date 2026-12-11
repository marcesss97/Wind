/* ══════════════════════════ 47 · Suche (Ablaufsteuerung des Tourenfinders, ohne Oberfläche) ══════════════════════════
   Nimmt Suchaufträge entgegen (U.bus 'search:set' oder Search.set), lädt Regionen, Routen und Anreise, wertet die Routen aus
   (Finder.run), bewertet sie (Finder.evaluate + Filter) und meldet den Stand als 'search:update' (höchstens alle SC.emitMs).
   Kein DOM, keine Karte. Ein neuer Auftrag bricht den alten ab (Laufnummer `seq`; Ergebnisse alter Läufe werden verworfen).
   · mode 'radius': Routen im Umkreis km um req.origin. Ausgangsort der Anreise = origin.
   · mode 'goal': Routen, deren Linie höchstens CFG.search.goalM vom Ziel (Gipfel/Ort) entfernt ist; kind 'region' (Bulletin-Region mit id):
     Routen dieser Region (Box der Region, dann nach Regions-ID gefiltert). Anreise ab dem zuletzt gesetzten origin (U.store 'search.home').
   · filter:changed: nur neu bewerten (keine Neuanalyse); ändert sich der Anreisemodus, wird die Anreise neu geholt.
   Konstanten: CFG.search. */
const Search = (() => {
  const F = CFG.finder;
  const SC = CFG.search;                                         // goalM, homeDefault, emitMs, reevalMs, store

  let ctx = null, req = null, home = null, seq = 0, travelSeq = 0;
  let bulletin = null, assessed = new Map(), regions = [], lastPref = null;
  let allCands = [], cands = [], cap = F.maxRoutes;
  let status = { regions: 'idle', routes: 'idle', travel: 'idle' }, errors = { regions: '', routes: '', travel: '' };
  let evalMap = new Map();                 // Route-ID → Finder.evaluate
  let travel = new Map(), travelMode = null;
  let finalDone = false;                   // Abschluss der Auswertung (Anreise mit echten Startpunkten) schon behandelt
  let cache = null, emitTimer = 0, lastEmit = 0, reevalTimer = 0, inited = false;

  const day = () => (req ? req.day : 0);
  const routesOf = () => cands.map((c) => c.route);
  const msg = (e) => (e && e.message) || 'Fehler';
  const isPt = (m) => m === 'pt';
  function filterMode() { const t = Filter.get().params.travel; return t && t.v && t.v.mode ? t.v.mode : 'car'; }
  const evalOpts = (c) => ({ day: day(), travelMin: travel.has(c.route.id) ? travel.get(c.route.id) : null, filter: Filter.get(), pref: Filter.get().pref });

  /* ── Auftrag prüfen ── */
  const okPt = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon);
  function normalize(r) {
    if (!r || typeof r !== 'object') return null;
    const mode = r.mode === 'goal' ? 'goal' : 'radius';
    const out = { mode, km: Number.isFinite(+r.km) && +r.km > 0 ? +r.km : F.kmDefault, day: [0, 1, 2].includes(+r.day) ? +r.day : 0 };
    if (okPt(r.origin)) out.origin = { label: r.origin.label || '', lat: +r.origin.lat, lon: +r.origin.lon, kind: r.origin.kind };
    if (okPt(r.goal)) out.goal = { label: r.goal.label || '', lat: +r.goal.lat, lon: +r.goal.lon, kind: r.goal.kind, ...(r.goal.id != null ? { id: r.goal.id } : {}) };
    if (mode === 'radius' && !out.origin) return null;
    if (mode === 'goal' && !out.goal) return null;
    return out;
  }

  /* ── Zustand für die Oberfläche ── */
  const regionName = (id) => { const r = bulletin && bulletin.regions.find((x) => x.id === id); return r ? r.name : ''; };
  function entryOf(c) {
    const r = c.route, res = Finder.result(r.id), ev = evalMap.get(r.id);
    const name = r.target || r.name, p0 = r.line[0];
    if (!res || res.error || !res.a || !ev) {
      if (res && res.error) return { id: r.id, name, pending: false, failed: true, error: res.error, lat: p0.lat, lon: p0.lon };
      return { id: r.id, name, pending: true, lat: p0.lat, lon: p0.lon };
    }
    const a = res.a, f = ev.facts, top = a.summit || a.start;
    const reasons = [...ev.check.misses].sort((x, y) => Number(y.hard) - Number(x.hard) || y.degree - x.degree).map((m) => m.text);
    return {
      id: r.id, name, routeName: r.name || '', diff: r.diff || null,
      region: regionName(res.regionId), regionId: res.regionId, level: f.level,
      total: ev.total, base: ev.base, excluded: ev.excluded, reasons,
      cond: { type: ev.cond.type, label: ev.cond.label }, aspect: ev.cond.aspect,
      travelMin: travel.has(r.id) ? travel.get(r.id) : null, travelMode,
      ascM: f.asc, upMin: f.upMin, maxSteep: f.maxSteep, cls: a.assess.cls,
      lat: top.lat, lon: top.lon, start: { lat: a.start.lat, lon: a.start.lon }, line: a.line,
      goalDist: req && req.goal && req.mode === 'goal' ? Math.round(U.geo.dist(req.goal, top)) : null,
    };
  }
  const regionGoalId = () => (req && req.mode === 'goal' && req.goal.kind === 'region' && req.goal.id != null ? req.goal.id : null);
  function build() {
    const gid = regionGoalId();
    const all = cands.filter((c) => { if (gid == null) return true; const x = Finder.result(c.route.id); return !x || !x.a || x.regionId === gid; }).map(entryOf);
    const done = all.filter((e) => e.total != null).sort((a, b) => (a.excluded - b.excluded) || b.total - a.total || a.cls - b.cls || a.name.localeCompare(b.name));
    const pending = all.filter((e) => e.pending), failed = all.filter((e) => e.failed);
    const pr = Finder.progress(routesOf());
    return {
      req, home, status: { ...status }, errors: { ...errors },
      progress: { done: pr.done, total: pr.total, failed: pr.failed },
      results: [...done, ...pending, ...failed],
      excluded: done.filter((e) => e.excluded).length,
      candidates: allCands.length, travelMode,
      regions: regions.map((r) => ({ id: r.id, name: r.region.name, level: r.region.level, score: r.cond.score })),
    };
  }
  const state = () => cache || (cache = build());
  function emitNow() { emitTimer = 0; lastEmit = Date.now(); U.bus.emit('search:update', state()); }
  function touch() {
    cache = null;
    if (!emitTimer) emitTimer = setTimeout(emitNow, Math.max(0, SC.emitMs - (Date.now() - lastEmit)));
  }

  /* ── Bewertung ── */
  function evalOne(c) {
    const res = Finder.result(c.route.id);
    if (!res || !res.a || !ctx) return;
    if (!evalMap.has(c.route.id)) { const ev = Finder.evaluate(ctx, res.a, evalOpts(c)); if (ev) evalMap.set(c.route.id, ev); }
  }
  const evalNew = () => cands.forEach(evalOne);
  function reevalAll() { evalMap = new Map(); evalNew(); }
  function assessRegions() {
    if (!bulletin || !ctx) return;
    const pref = Filter.get().pref;
    lastPref = pref;
    assessed = Finder.assessRegions(ctx, bulletin, { day: day(), pref });
    const c = req.mode === 'goal' ? req.goal : req.origin || home;
    regions = Finder.nearRegions(assessed, c, req.km);
  }

  /* ── Anreise ── */
  // Beste Routen nach bisheriger Bewertung (für ÖV): nicht ausgeschlossene zuerst
  function topRoutes(n) {
    return cands.filter((c) => evalMap.has(c.route.id))
      .sort((a, b) => (evalMap.get(a.route.id).excluded - evalMap.get(b.route.id).excluded) || evalMap.get(b.route.id).total - evalMap.get(a.route.id).total)
      .slice(0, n);
  }
  async function loadTravel(my, { reset = false } = {}) {
    const mode = filterMode(), tk = ++travelSeq;
    if (reset || travelMode !== mode) { travel = new Map(); travelMode = mode; }
    const list = isPt(mode) ? topRoutes(CFG.travel.ptTop) : cands;
    if (!list.length) { status.travel = 'ok'; touch(); return; }
    status.travel = 'loading'; errors.travel = ''; touch();
    try {
      const m = await Finder.travelFor(home, list, mode, day());
      if (my !== seq || tk !== travelSeq) return;
      m.forEach((v, id) => travel.set(id, v));
      status.travel = 'ok';
    } catch (e) {
      if (my !== seq || tk !== travelSeq) return;
      status.travel = 'error'; errors.travel = msg(e);   // Anreise bleibt null, die Suche läuft weiter
    }
    reevalAll();
    touch();
  }

  /* ── Auswertung der Routen ── */
  function onProgress(my) {
    if (my !== seq) return;
    evalNew();
    const pr = Finder.progress(routesOf());
    if (!pr.open && cands.length && !finalDone) {
      finalDone = true;
      // Auswertung fertig: Anreise ab den echten Startpunkten (Auto) bzw. für die besten Routen (ÖV)
      loadTravel(my);
    }
    touch();
  }
  function startAnalysis(my) {
    Finder.stop();
    const gid = regionGoalId();
    // Region als Ziel: Routen, deren Anfang, Mitte oder Ende in der Region liegt (der Gipfel ist ein Endpunkt); angezeigt wird nach der Region des Gipfels (wie 61)
    if (gid != null) allCands = allCands.filter((c) => { const l = c.route.line; return [l[0], l[Math.floor(l.length / 2)], l[l.length - 1]].some((p) => { const r = Bulletin.regionAt(p.lat, p.lon); return r && r.id === gid; }); });
    Finder.order(allCands, assessed, req.km, gid);
    cands = allCands.slice(0, cap);
    evalMap = new Map(); finalDone = false;
    status.routes = 'ok';
    Finder.run(routesOf(), () => onProgress(my));
    evalNew();
    loadTravel(my, { reset: true });     // Auto: sofort mit Linienanfang; ÖV: noch nichts zu ranken
    onProgress(my);
    touch();
  }

  async function loadCands(my) {
    if (req.mode === 'radius') return Finder.routesNear(req.origin, req.km);
    const g = req.goal;
    if (g.kind === 'region' && g.id != null) {
      const b = await Bulletin.load(), reg = b.regions.find((r) => r.id === g.id);
      if (!reg || !reg.bbox) throw new Error('Region nicht gefunden');
      const list = await Routes.inBBox(reg.bbox), c = Conditions.regionCenter(reg);
      return list.map((route) => ({ route, dist: U.geo.dist(c, route.line[Math.floor(route.line.length / 2)]) }));
    }
    return Finder.routesNear(g, SC.goalM / 1000);
  }

  async function start(raw) {
    const r = normalize(raw);
    if (!r) return;
    const my = ++seq;
    Finder.stop(); travelSeq++;
    req = r;
    U.store.set(SC.store.req, req);
    if (req.origin) { home = { lat: req.origin.lat, lon: req.origin.lon, label: req.origin.label }; U.store.set(SC.store.home, home); }
    else home = okPt(U.store.get(SC.store.home, null)) ? U.store.get(SC.store.home, null) : { ...SC.homeDefault };
    status = { regions: 'loading', routes: 'loading', travel: 'idle' }; errors = { regions: '', routes: '', travel: '' };
    allCands = []; cands = []; cap = F.maxRoutes; evalMap = new Map(); travel = new Map(); travelMode = null; regions = []; assessed = new Map(); finalDone = false;
    touch();
    const regP = Promise.all([Bulletin.load(), ctx ? Promise.resolve(ctx) : Conditions.context()]).then(([b, c]) => {
      if (my !== seq) return;
      bulletin = b; ctx = c; status.regions = 'ok'; assessRegions(); touch();
    }, (e) => { if (my === seq) { status.regions = 'error'; errors.regions = msg(e); touch(); } });
    const routeP = loadCands(my).then((list) => { if (my === seq) allCands = list; },
      (e) => { if (my === seq) { status.routes = 'error'; errors.routes = msg(e); touch(); } });
    await Promise.all([regP, routeP]);
    if (my !== seq) return;
    if (status.routes === 'error' || status.regions === 'error') { touch(); return; }
    startAnalysis(my);
  }

  /* ── Filter ── */
  function onFilter() {
    if (!req || status.regions !== 'ok' || reevalTimer) return;
    reevalTimer = setTimeout(() => {
      reevalTimer = 0;
      if (!req || status.regions !== 'ok') return;
      const my = seq;
      if (Filter.get().pref !== lastPref) assessRegions();
      reevalAll();
      touch();
      if (filterMode() !== travelMode && cands.length) loadTravel(my);
    }, SC.reevalMs);
  }
  U.bus.on('filter:changed', onFilter);
  U.bus.on('search:set', (r) => start(r));

  /* ── Öffentlich ── */
  function init(c) {
    ctx = c || ctx;
    if (inited) return;
    inited = true;
    if (!req) { const last = U.store.get(SC.store.req, null); if (normalize(last)) start(last); }
  }
  const set = (r) => start(r);
  function stop() {
    seq++; travelSeq++;
    Finder.stop();
    if (status.regions === 'loading') status.regions = 'idle';
    if (status.routes === 'loading') status.routes = 'idle';
    if (status.travel === 'loading') status.travel = 'idle';
    touch();
  }
  function retry() {
    if (!req) return;
    if (status.regions === 'error' || status.routes === 'error') return start(req);
    const my = seq;
    Finder.forgetFailed(routesOf());
    finalDone = false;
    Finder.run(routesOf(), () => onProgress(my));
    onProgress(my);
    if (status.travel === 'error') loadTravel(my);
  }
  // Weitere Routen auswerten (CFG.finder.moreRoutes)
  function more() {
    if (!req || status.routes !== 'ok' || cands.length >= allCands.length) return;
    cap += F.moreRoutes;
    const my = seq;
    cands = allCands.slice(0, cap);
    finalDone = false;
    Finder.run(routesOf(), () => onProgress(my));
    onProgress(my);
  }
  // Volle Analyse und Bewertung einer Route für die Detailansicht → {id, route, a, regionId, evaluation, travelMin, entry}|null
  function result(id) {
    const res = Finder.result(id), c = cands.find((x) => x.route.id === id);
    if (!res || !res.a || !c) return null;
    return { id, route: c.route, a: res.a, regionId: res.regionId, evaluation: evalMap.get(id) || null, travelMin: travel.has(id) ? travel.get(id) : null, entry: entryOf(c) };
  }

  return { init, set, state, result, retry, stop, more };
})();
