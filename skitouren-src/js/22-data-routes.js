/* ══════════════════════════ 22 · Datenquelle: Skirouten (swisstopo/SAC, identify) ══════════════════════════ */
const Routes = (() => {
  const LAYER = 'ch.swisstopo-karto.skitouren';
  const LIMIT = 200;      // Treffer je Abfrage (Obergrenze der Schnittstelle)
  const MAX_DEPTH = 2;    // Teilungsebenen
  const PARALLEL = 4;
  const NO_INFO = 'Keine Routeninfo verfügbar';

  const cache = new Map(); // Abfragebox → Promise<Feature[]>
  const key = (b) => [b.w, b.s, b.e, b.n].map(U.geo.round5).join(',');

  // Gleichzeitige Abfragen begrenzen
  let active = 0; const waiting = [];
  const slot = () => (active < PARALLEL ? (active++, Promise.resolve()) : new Promise((res) => waiting.push(res)));
  const release = () => { const n = waiting.shift(); if (n) n(); else active--; };

  async function query(b) {
    await slot();
    try {
      const q = new URLSearchParams({
        geometryType: 'esriGeometryEnvelope', geometry: [b.w, b.s, b.e, b.n].join(','), sr: '4326',
        layers: 'all:' + LAYER, tolerance: '0', geometryFormat: 'geojson', returnGeometry: 'true', limit: String(LIMIT), lang: 'de',
      });
      const j = await U.retry(() => U.fetchJSON(`${CFG.url.identify}?${q}`, { timeout: 30000 }));
      return (j && j.results) || [];
    } finally { release(); }
  }

  // Box abfragen; bei ≥ LIMIT Treffern in 4 Teilboxen zerlegen (max. MAX_DEPTH Ebenen)
  function fetchBox(b, depth = 0) {
    const k = key(b);
    if (cache.has(k)) return cache.get(k);
    const p = (async () => {
      const res = await query(b);
      if (res.length < LIMIT || depth >= MAX_DEPTH) return res;
      const mx = (b.w + b.e) / 2, my = (b.s + b.n) / 2;
      const parts = await Promise.all([
        { w: b.w, s: b.s, e: mx, n: my }, { w: mx, s: b.s, e: b.e, n: my },
        { w: b.w, s: my, e: mx, n: b.n }, { w: mx, s: my, e: b.e, n: b.n },
      ].map((q) => fetchBox(q, depth + 1)));
      return res.concat(...parts);
    })();
    cache.set(k, p);
    p.catch(() => cache.delete(k));
    return p;
  }

  /* ── Linien zusammenfügen ── */
  const toPts = (c) => c.map(([lon, lat]) => ({ lat, lon }));
  const lineLen = (pts) => { let d = 0; for (let i = 1; i < pts.length; i++) d += U.geo.dist(pts[i - 1], pts[i]); return d; };
  const parts = (geom) => (!geom ? [] : geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : []).filter((c) => c.length > 1).map(toPts);

  /* Teilstücke verketten: mit dem längsten beginnen, dann immer das Stück anhängen, dessen Ende am
     nächsten an einem Kettenende liegt (bei Bedarf umdrehen; vorn anhängen, wenn das Kettenanfang näher ist).
     Annahme zur Richtung (ohne Höhen): Der Start ist das Kettenende, das dem längsten Teilstück am nächsten
     liegt (dort beginnt meist der Aufstieg ab Parkplatz/Hütte, Seitenstücke sind Varianten/Abfahrten); der Gipfel
     ist das gegenüberliegende Ende. Bei einem einzelnen Stück bleibt die Digitalisierungsrichtung. Ein späterer
     Schritt (mit Höhen) richtet die Linie endgültig aus: Start = tiefster Punkt. */
  function chain(list) {
    if (!list.length) return [];
    const rest = list.slice().sort((a, b) => lineLen(b) - lineLen(a));
    const longest = rest[0];
    let line = rest.shift().slice();
    while (rest.length) {
      let best = null;
      for (let i = 0; i < rest.length; i++) {
        const p = rest[i], h = line[0], t = line[line.length - 1];
        for (const [end, atTail, rev] of [[p[0], true, false], [p[p.length - 1], true, true], [p[p.length - 1], false, false], [p[0], false, true]]) {
          const d = U.geo.dist(atTail ? t : h, end);
          if (!best || d < best.d) best = { d, i, atTail, rev };
        }
      }
      let p = rest.splice(best.i, 1)[0];
      if (best.rev) p = p.slice().reverse();
      line = best.atTail ? line.concat(p.slice(U.geo.dist(line[line.length - 1], p[0]) < 1 ? 1 : 0)) : p.concat(line.slice(U.geo.dist(p[p.length - 1], line[0]) < 1 ? 1 : 0));
    }
    // Start = Kettenende, das dem längsten Teilstück näher liegt (ausser bei einem Stück: unverändert)
    if (list.length > 1) {
      const mid = longest[Math.floor(longest.length / 2)];
      if (U.geo.dist(line[line.length - 1], mid) < U.geo.dist(line[0], mid)) line.reverse();
    }
    return line;
  }

  const hm = (v) => (v != null && Number.isFinite(+v) ? Math.round(+v) : null);
  const minutes = (s) => { const m = /^(\d+):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };

  function build(results) {
    const groups = new Map();
    for (const r of results) {
      const p = r.properties || {};
      if (!p.label || p.name === NO_INFO) continue;
      const k = p.url_sac_de || `${p.name}|${p.target_name}`;
      const g = groups.get(k) || groups.set(k, { p, ids: new Set(), lines: [] }).get(k);
      if (g.ids.has(r.featureId || r.id)) continue; // dasselbe Feature aus mehreren Teilboxen
      g.ids.add(r.featureId || r.id);
      g.lines.push(...parts(r.geometry));
      // Felder aus dem vollständigsten Eintrag
      if (p.ascent_time_label && !g.p.ascent_time_label) g.p = p;
    }
    const out = [];
    for (const [k, g] of groups) {
      const p = g.p, line = chain(g.lines);
      if (line.length < 2) continue;
      out.push({
        id: p.url_sac_de || [...g.ids][0], name: p.name, target: p.target_name || p.label, targetAlt: hm(p.target_altitude),
        diff: p.difficulty_de || null, ascentMin: minutes(p.ascent_time_label), ascentHm: hm(p.ascent_altitude), descentHm: hm(p.descent_altitude),
        url: p.url_sac_de || null, line,
      });
    }
    return out;
  }

  // b = {s, w, n, e} (WGS84)
  async function inBBox(b) {
    if (![b.s, b.w, b.n, b.e].every(Number.isFinite) || b.s >= b.n || b.w >= b.e) throw new Error('Ungültiger Kartenausschnitt');
    return build(await fetchBox(b));
  }

  return { inBBox };
})();
