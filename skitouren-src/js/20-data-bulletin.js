/* ══════════════════════════ 20 · Datenquelle: Lawinenbulletin (SLF, CAAML-GeoJSON) ══════════════════════════ */
const Bulletin = (() => {
  const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, very_high: 5 };
  const SUBS = ['minus', 'neutral', 'plus'];
  const ASPECTS = new Set(CFG.aspects8);

  const sub = (o) => { const s = o && o.customData && o.customData.CH && o.customData.CH.subdivision; return SUBS.includes(s) ? s : null; };
  const grade = (level, s) => (level ? level + (s === 'minus' ? -1 / 3 : s === 'plus' ? 1 / 3 : 0) : 0);
  const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };
  // Höhengrenze: Zahl als String, «treeline» → CFG.treeline, sonst null
  const bound = (v) => (v === 'treeline' ? CFG.treeline : v != null && Number.isFinite(+v) ? +v : null);
  const text = (o) => (o && typeof o.comment === 'string' && o.comment.trim() ? o.comment : '');
  const joinTexts = (arr) => (Array.isArray(arr) ? arr.map(text).filter(Boolean).join('\n') : '');

  // Gefahr einer Region: bei mehreren Zeiträumen die höchste (nach g), alle in periods
  function danger(ratings) {
    const periods = (ratings || [])
      .map((r) => { const level = LEVEL[r.mainValue] || 0, s = level ? sub(r) : null; return { period: r.validTimePeriod || 'all_day', level, sub: s, g: grade(level, s) }; })
      .filter((p) => p.level);
    if (!periods.length) return { level: 0, sub: null, g: 0, periods: [] };
    const top = periods.reduce((a, b) => (b.g > a.g ? b : a));
    return { level: top.level, sub: top.sub, g: top.g, periods };
  }

  function problem(a) {
    const level = LEVEL[a.dangerRatingValue] || 0, s = level ? sub(a) : null;
    const el = a.elevation || {};
    const ch = (a.customData && a.customData.CH) || {};
    return {
      type: a.problemType,
      label: CFG.problems[a.problemType] || a.problemType || '',
      level, sub: s, g: grade(level, s),
      aspects: (a.aspects || []).filter((x) => ASPECTS.has(x)),
      elevMin: bound(el.lowerBound), elevMax: bound(el.upperBound),
      coreText: ch.coreZoneText || '',
      comment: text(a),
    };
  }

  const polys = (geom) => (!geom ? [] : geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []);
  function bboxOf(polygons) {
    const b = { s: Infinity, w: Infinity, n: -Infinity, e: -Infinity };
    for (const poly of polygons) for (const [lon, lat] of poly[0] || []) {
      if (lat < b.s) b.s = lat; if (lat > b.n) b.n = lat; if (lon < b.w) b.w = lon; if (lon > b.e) b.e = lon;
    }
    return b;
  }

  function region(f) {
    const p = f.properties || {};
    const reg = (p.regions && p.regions[0]) || {};
    const d = danger(p.dangerRatings);
    const rings = polys(f.geometry);
    return {
      id: reg.regionID || p.bulletinID || '', name: reg.name || '',
      rings, bbox: bboxOf(rings),
      level: d.level, sub: d.sub, g: d.g, periods: d.periods,
      problems: (p.avalancheProblems || []).map(problem),
      texts: {
        snowpack: text(p.snowpackStructure),
        tendency: joinTexts(p.tendency),
        weather: text(p.weatherForecast),
        review: text(p.weatherReview),
      },
    };
  }

  let data = null;

  const load = U.cached(async () => {
    const j = await U.retry(() => U.fetchJSON(CFG.url.bulletin, { timeout: 30000 }));
    const feats = (j && j.features) || [];
    if (!feats.length) throw new Error('Das Lawinenbulletin ist leer oder nicht lesbar');
    const regions = feats.map(region).filter((r) => r.rings.length);
    // Zeiten stammen vom ersten Feature mit Bulletin (alle teilen dieselbe Ausgabe)
    const p = (feats.find((f) => f.properties && f.properties.dangerRatings) || feats[0]).properties || {};
    const vt = p.validTime || {};
    data = { issued: ms(p.publicationTime), validFrom: ms(vt.startTime), validTo: ms(vt.endTime), nextUpdate: ms(p.nextUpdate), regions };
    return data;
  }, 10 * 60e3);

  // Region am Ort (nach load); Punkte in mehreren Polygonen: erste mit Bulletin bevorzugt
  function regionAt(lat, lon) {
    if (!data) return null;
    let hit = null;
    for (const r of data.regions) {
      const b = r.bbox;
      if (lat < b.s || lat > b.n || lon < b.w || lon > b.e) continue;
      if (r.rings.some((poly) => U.geo.pointInRings(lat, lon, poly))) { if (r.level) return r; hit = hit || r; }
    }
    return hit;
  }

  return { load, regionAt };
})();
