/* ══════════════════════════ 26 · Datenquelle: Wetterverlauf 14 Tage + Prognose 3 Tage ══════════════════════════
   Datenspiegel der Windsack-Aktion (wx14.json, alle 3 h): Tageswerte an den 79 Powder-Orten der Alpen auf deren Höhe,
   Modell MeteoSchweiz ICON über Open-Meteo. Tage im Format JJJJ-MM-TT (Schweizer Zeit), «today» = Index von heute. */
const Wx14 = (() => {
  const FIELDS = ['snow', 'tmax', 'tmin', 'wind', 'gust', 'sun', 'wdir']; // cm · °C · °C · km/h · km/h · h · ° (Herkunftsrichtung, dominant)

  const load = U.cached(async () => {
    const j = await U.retry(() => U.fetchJSON(CFG.url.mirror('wx14.json'), { timeout: 20000 }));
    if (!j || !Array.isArray(j.days) || !Array.isArray(j.pts) || !Array.isArray(j.d)) throw new Error('Wetterverlauf nicht lesbar');
    const f = Array.isArray(j.f) ? j.f : FIELDS;
    const pts = j.pts.map(([name, lat, lon, ele], i) => {
      const o = { name, lat, lon, ele };
      FIELDS.forEach((k) => { const a = (j.d[i] || [])[f.indexOf(k)]; o[k] = Array.isArray(a) ? a : []; });
      return o;
    });
    const today = Number.isInteger(j.today) && j.today >= 0 ? j.today : j.days.indexOf(U.zurichDay(0));
    return { at: Date.parse(j.at) || null, model: j.model || '', days: j.days, today, pts };
  }, 30 * 60e3);

  // Nächste Orte (Luftlinie) mit Distanz in m
  function near(data, lat, lon, n = 3) {
    return data.pts.map((p) => ({ p, d: U.geo.dist({ lat, lon }, p) })).sort((a, b) => a.d - b.d).slice(0, n);
  }

  return { load, near, FIELDS };
})();
