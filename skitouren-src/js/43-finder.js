/* ══════════════════════════ 43 · Tourenfinder (Logik ohne Oberfläche) ══════════════════════════
   Verbindet Conditions (Schneequalität), Bulletin (Regionen), Routes (SAC-Routen) und Tour (Routenauswertung):
   · Eignung aller Bulletin-Regionen (Conditions.forRegion) und die Regionen im Umkreis,
   · Routen im Umkreis, nach Region und Distanz geordnet (CFG.cond.rank),
   · Warteschlange der Routenauswertung (Tour.analyze, CFG.finder.parallel gleichzeitig, Ergebnis je Route gemerkt),
   · Bewertung einer Tour = zwei getrennte Werte: Risiko (Routenindex R mit Ampel, Risk.assess) und Bedingungen (Schneequalität × Filterfaktor), nie verrechnet;
     Reihenfolge «Empfehlung» = compare (Ampel, dann Bedingungen),
   · Tourfakten (facts) und Anreise (travelFor) für den Filter.
   Hinweis zur Ladereihenfolge: 44-filter.js wird nach diesem Modul geladen; Finder benutzt Filter nur zur Laufzeit
   (innerhalb von Funktionen), nie beim Laden des Moduls. Das ist zulässig, weil alle Module in einem Script stehen.
   Eigene Bewertung der Schneequalität gibt es hier nicht: sie kommt nur aus Conditions. */
const Finder = (() => {
  const F = CFG.finder, RK = CFG.cond.rank;
  // Rechteck um einen Punkt, Halbkante km
  function box(from, km) {
    const dLat = km / 111.2, dLon = km / (111.2 * Math.cos(from.lat * U.geo.rad));
    return { s: from.lat - dLat, n: from.lat + dLat, w: from.lon - dLon, e: from.lon + dLon };
  }

  /* ── Regionen ── */
  // Eignung jeder Bulletin-Region → Map Region-ID → {id, region, cond (Conditions.forRegion)}; opts = {day, pref}
  function assessRegions(ctx, bulletin, opts) {
    const out = new Map();
    for (const region of bulletin.regions) out.set(region.id, { id: region.id, region, cond: Conditions.forRegion(ctx, region, opts) });
    return out;
  }
  // Regionen, deren Mittelpunkt im Umkreis liegt (und die Region am Ausgangsort selbst), beste zuerst; dist in m
  function nearRegions(assessed, from, km) {
    const here = Bulletin.regionAt(from.lat, from.lon);
    return [...assessed.values()]
      .map((a) => ({ ...a, dist: U.geo.dist(from, a.cond.center) }))
      .filter((a) => a.dist <= km * 1000 || (here && a.id === here.id))
      .sort((a, b) => b.cond.score - a.cond.score || a.dist - b.dist);
  }
  /* ── Routen im Umkreis ── */
  const minDist = (from, line) => line.reduce((m, p) => Math.min(m, U.geo.dist(from, p)), Infinity);
  // → [{route, dist (m, nächster Punkt der Route)}]
  async function routesNear(from, km) {
    const list = await Routes.inBBox(box(from, km));
    return list.map((route) => ({ route, dist: minDist(from, route.line) })).filter((c) => c.dist <= km * 1000);
  }
  // Reihenfolge der Auswertung: Eignung der Region minus Distanzabzug (CFG.cond.rank); setzt c.regionId, c.prio.
  // focusId: gewählte Region, ihre Routen kommen zuerst
  function order(cands, assessed, km, focusId = null) {
    for (const c of cands) {
      const mid = c.route.line[Math.floor(c.route.line.length / 2)], reg = Bulletin.regionAt(mid.lat, mid.lon), a = reg && assessed.get(reg.id);
      c.regionId = reg ? reg.id : null;
      c.prio = (a ? a.cond.score : 0) - RK.distPenalty * (c.dist / (km * 1000)) + (focusId && c.regionId === focusId ? 1000 : 0);
    }
    return cands.sort((x, y) => y.prio - x.prio);
  }

  /* ── Auswertung der Routen (Warteschlange) ── */
  const results = new Map();   // Route-ID → {a: Tour.analyze-Ergebnis, regionId} | {error}
  const inflight = new Set();
  let queue = [], onChange = () => {}, keep = new Set();
  /* Speicher begrenzen: Ein Ergebnis enthält alle Auswertepunkte der Linie (je 25 m). Früher blieben die Ergebnisse jeder Suche
     bis zum Neuladen liegen – nach einigen Suchen beendete iOS den Tourenplaner wegen Speichermangel. Jetzt höchstens
     MAX_RESULTS; die Routen der aktuellen Suche bleiben, die ältesten anderen fallen weg (werden bei Bedarf neu gerechnet). */
  const MAX_RESULTS = F.maxResults || 220;
  function prune() {
    if (results.size <= MAX_RESULTS) return;
    for (const id of results.keys()) {
      if (results.size <= MAX_RESULTS) break;
      if (!keep.has(id) && !inflight.has(id)) results.delete(id);
    }
  }
  function pump() {
    while (inflight.size < F.parallel && queue.length) {
      const r = queue.shift();
      inflight.add(r.id);
      Tour.analyze(r.line, { orient: true })
        .then((a) => { const reg = a.summit ? Bulletin.regionAt(a.summit.lat, a.summit.lon) : null; results.set(r.id, { a, regionId: reg ? reg.id : null }); prune(); },
          (e) => results.set(r.id, { error: e.message || 'Fehler' }))
        .finally(() => { inflight.delete(r.id); onChange(); pump(); });
    }
  }
  // Routen in dieser Reihenfolge auswerten (Ausgewertete werden übersprungen, eine frühere Warteschlange entfällt); cb nach jeder Auswertung
  function run(routes, cb) {
    onChange = cb;
    keep = new Set(routes.map((r) => r.id));
    prune();
    queue = routes.filter((r) => !results.has(r.id) && !inflight.has(r.id));
    pump();
  }
  const stop = () => { queue = []; };
  const result = (id) => results.get(id) || null;
  function progress(routes) {
    let done = 0, failed = 0;
    for (const r of routes) { const x = results.get(r.id); if (x) { if (x.error) failed++; else done++; } }
    return { total: routes.length, done, failed, open: routes.length - done - failed };
  }
  function forgetFailed(routes) { routes.forEach((r) => { const x = results.get(r.id); if (x && x.error) results.delete(r.id); }); }

  /* ── Bewertung einer ausgewerteten Tour ── */
  /* Empfehlung: ausgeschlossene zuletzt, dann Ampel (grün vor orange vor rot), innerhalb nach Bedingungen (höher zuerst), dann nach Index R.
     a, b: Einträge der Suche oder Ergebnisse von evaluate (Felder excluded, cls, total, R). */
  const num = (v, d) => (v == null || !Number.isFinite(v) ? d : v);
  const compare = (a, b) => (Number(!!a.excluded) - Number(!!b.excluded)) || (num(a.cls, 9) - num(b.cls, 9)) || (num(b.total, -1) - num(a.total, -1)) || (num(a.R, 99) - num(b.R, 99));

  /* Tourfakten für Filter.check aus einem Tour.analyze-Ergebnis a.
     opts = {day, cond (bereits berechnetes Conditions.forTour, spart die zweite Rechnung)}; travelMin setzt der Aufrufer.
     Metrik-Punkt wie Conditions.forTour: Gipfel, Höhe Mitte des obersten Drittels, Hauptexposition dieses Drittels. */
  function facts(ctx, a, { day = 0, cond = null } = {}) {
    const ss = a.samples.filter((x) => x.elev != null);
    const t = { asc: a.time.upM, upMin: a.time.upMin, travelMin: null, aspect: null, maxSteep: null, level: null, cls: a.assess.cls, R: a.assess.r, m: null };
    // grösste Steilheit: Schlüsselstellen, sonst steilste Stelle der Samples (ohne Schlüsselstelle < 30°)
    const cr = a.assess.cruxes || [];
    if (cr.length) t.maxSteep = Math.max(...cr.map((c) => c.maxSteep));
    else {
      const v = a.samples.map((x) => (x.steep && x.steep[10] != null ? x.steep[10] : x.slope)).filter((x) => x != null);
      if (v.length) t.maxSteep = Math.min(Math.max(...v), 29.9);
    }
    // höchste Gefahrenstufe: Region am Gipfel und Regionen der Schlüsselstellen
    const regs = [a.summit && Bulletin.regionAt(a.summit.lat, a.summit.lon), ...cr.map((c) => c.region)].filter((r) => r && typeof r === 'object');
    const lv = regs.map((r) => r.level).filter((x) => x > 0);
    t.level = lv.length ? Math.max(...lv) : null;
    if (!ss.length) return t;
    const c = cond || Conditions.forTour(ctx, a, { day });
    t.aspect = c ? c.aspect : null;
    const lo = Math.min(...ss.map((x) => x.elev)), hi = Math.max(...ss.map((x) => x.elev)), top = a.summit || ss[ss.length - 1];
    t.m = Conditions.metrics(ctx, { lat: top.lat, lon: top.lon, elev: (hi + (hi - (hi - lo) / 3)) / 2, aspect: t.aspect }, { day });
    return t;
  }

  /* → {cond (Conditions.forTour), total (Bedingungen 0–100), base (Schneequalität), R (Risikoindex), cls (Ampel 0–2), facts, check (Filter.check), excluded}
     opts = {day, pref (sonst Filter.get().pref), travelMin, filter (Zustand, sonst Filter.get())}
     Bedingungen = Schneequalität × Filterfaktor; Abzüge der Risiko-Filter (CFG.finder.riskKeys, als Vorliebe) zählen hier nicht (das Risiko sortiert über die Ampel).
     bei harter Verfehlung excluded (total bleibt). */
  function evaluate(ctx, a, opts = {}) {
    const st = opts.filter || Filter.get();
    const cond = Conditions.forTour(ctx, a, { ...opts, pref: opts.pref || st.pref });
    if (!cond) return null;
    const t = facts(ctx, a, { day: opts.day, cond });
    t.travelMin = opts.travelMin ?? null;
    const check = Filter.check(t, st);
    const factor = check.misses.filter((x) => !x.hard && !F.riskKeys.includes(x.k)).reduce((f, x) => f * (1 - CFG.filter.penalty[x.k] * x.degree), 1);
    return { cond, base: Math.round(cond.score), total: Math.round(cond.score * factor), R: a.assess.r, cls: a.assess.cls, facts: t, check, excluded: !check.ok };
  }

  /* Anreisezeit je Route: cands = [{route, …}] oder Routen; Start = a.start der ausgewerteten Route, sonst erster Punkt der Linie.
     Auto: ein Travel.car-Aufruf; ÖV: Travel.pt nur für die ersten CFG.travel.ptTop. → Map Route-ID → min|null (ÖV: übrige fehlen) */
  async function travelFor(from, cands, mode, day = 0) {
    const routes = cands.map((c) => c.route || c);
    const start = (r) => { const x = results.get(r.id), p = (x && x.a && x.a.start) || r.line[0]; return { lat: p.lat, lon: p.lon }; };
    const out = new Map();
    if (mode === 'pt') {
      await Promise.all(routes.slice(0, CFG.travel.ptTop).map((r) => Travel.pt(from, start(r), { day }).then((v) => out.set(r.id, v ? v.min : null), () => out.set(r.id, null))));
    } else {
      const res = await Travel.car(from, routes.map((r) => ({ id: r.id, ...start(r) })));
      for (const r of routes) { const v = res.get(r.id); out.set(r.id, v ? v.min : null); }
    }
    return out;
  }

  return { assessRegions, nearRegions, routesNear, order, run, stop, result, progress, forgetFailed, compare, evaluate, travelFor };
})();
