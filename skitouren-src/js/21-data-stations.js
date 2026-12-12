/* ══════════════════════════ 21 · Datenquelle: SLF-Stationen (IMIS + Beobachter) über den Datenspiegel ══════════════════════════ */
const Stations = (() => {
  const DEF_F = ['t', 'HS', 'TA', 'RH', 'TSS', 'VW', 'VWX', 'DW', 'RSWR'];
  const nn = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
  const ms = (t) => (nn(t) == null ? null : t > 1e12 ? +t : t * 1000); // Sekunden oder ms
  const pair = (a) => (Array.isArray(a) ? { t: ms(a[0]), HN: nn(a[1]) } : null);

  let list = null, info = { at: null, serAt: null };

  const loadAll = U.cached(async () => {
    const [j, ser] = await Promise.all([
      U.retry(() => U.fetchJSON(CFG.url.mirror('slf.json'), { timeout: 30000 })),
      // Zeitreihen sind eine Beigabe: ohne sie bleibt ser = null
      U.retry(() => U.fetchJSON(CFG.url.mirror('slf-ser.json'), { timeout: 30000 })).catch(() => null),
    ]);
    if (!j || !Array.isArray(j.st)) throw new Error('Stationsdaten nicht lesbar');
    const f = Array.isArray(j.f) ? j.f : DEF_F;
    const out = [];
    const seen = new Set();
    const add = (r, kind) => {
      const [code, name, lat, lon, ele, canton, type] = r;
      if (!code || seen.has(code) || !Number.isFinite(lat) || !Number.isFinite(lon)) return;
      seen.add(code);
      const o = {};
      const arr = j.last && j.last[code];
      if (Array.isArray(arr)) f.forEach((k, i) => { o[k] = k === 't' ? ms(arr[i]) : nn(arr[i]); });
      const spm = j.spm && j.spm[code];
      // Beobachterstationen: Tagesmessung (HS, HN) als «letzter Wert»
      if (Array.isArray(spm) && !Array.isArray(arr)) Object.assign(o, { t: ms(spm[0]), HS: nn(spm[1]) });
      const hn24 = pair(j.hn24 && j.hn24[code]), hnDay = pair(j.hn && j.hn[code]);
      const hn1 = hn24 && hn24.HN != null ? hn24 : hnDay && hnDay.HN != null ? hnDay : Array.isArray(spm) ? { t: ms(spm[0]), HN: nn(spm[2]) } : null;
      const s = ser && ser.s && ser.s[code];
      let serObj = null;
      if (Array.isArray(s) && ser.f) {
        serObj = { t0: ser.t0 * 1000, dt: ser.dt * 1000 };
        ser.f.forEach((k, i) => { serObj[k] = s[i] || []; });
      }
      out.push({
        code, name: name || code, lat, lon, ele: nn(ele), canton: canton || '', type: type || (kind === 'sp' ? 'OBSERVER' : ''),
        last: { t: o.t ?? null, HS: o.HS ?? null, TA: o.TA ?? null, TSS: o.TSS ?? null, VW: o.VW ?? null, VWX: o.VWX ?? null, DW: o.DW ?? null },
        hn1,
        daily: ((j.daily && j.daily[code]) || []).map((x) => [ms(x[0]), nn(x[1]), nn(x[2])]),
        ser: serObj,
        url: CFG.url.stationPage(code),
      });
    };
    for (const r of j.st) add(r, 'imis');
    for (const r of j.sp || []) add(r, 'sp');
    // Anzahl Tage mit Tageswerten (Spiegel: bis 15) – bestimmt, welche Neuschnee-Summen möglich sind
    const days = out.reduce((m, s) => Math.max(m, s.daily.length), 0);
    info = { at: Date.parse(j.at) || null, serAt: ser && ser.t0 ? ser.t0 * 1000 : null, days };
    list = out;
    return out;
  }, 5 * 60e3);

  // ser = {t0, dt (beide ms), HS:[], TA:[], VW:[], VWX:[], DW:[]}: Wert i gehört zu t0 + i·dt
  const load = () => loadAll();

  // Synchron, nach load(); vorher []. Ergebnis: Kopien der Station mit dist (m)
  // Nächste Stationen. IMIS- und Beobachterstation am selben Ort mit gleichem Namen erscheinen nur einmal:
  // behalten wird die mit Temperatur bzw. Zeitreihe.
  function near(lat, lon, { n = 6, km = 25 } = {}) {
    const p = { lat, lon }, score = (s) => (s.last && s.last.TA != null ? 1 : 0) + (s.ser ? 1 : 0), byName = new Map();
    for (const s of list || []) {
      const d = U.geo.dist(p, s);
      if (d > km * 1000) continue;
      const old = byName.get(s.name);
      if (!old || score(s) > score(old.s)) byName.set(s.name, { s, d });
    }
    return [...byName.values()].sort((a, b) => a.d - b.d).slice(0, n).map((x) => Object.assign({}, x.s, { dist: x.d }));
  }

  // Windgeschwindigkeit in km/h (Messwert VW in m/s), null ohne Messung
  const windKmh = (s) => (s.last.VW == null ? null : s.last.VW * CFG.msToKmh);

  // Neuschnee der letzten n Tage in cm, null ohne Daten. n = 1: Messung der letzten 24 h; n > 1: Summe der Tageswerte
  // (heute und die n − 1 Vortage; höchstens ein fehlender Tag). Die Stationsdaten reichen etwa 8 Tage zurück.
  function newSnow(s, n) {
    if (n <= 1) return s.hn1 && s.hn1.HN != null ? s.hn1.HN : null;
    const from = U.zurichDay(1 - n), v = s.daily.filter(([t, , hn]) => hn != null && U.zurichYmd(t) >= from);
    return v.length >= n - 1 ? v.reduce((sum, [, , hn]) => sum + hn, 0) : null;
  }

  return { load, near, windKmh, newSnow, get info() { return info; } };
})();
