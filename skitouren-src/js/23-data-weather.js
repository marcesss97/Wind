/* ══════════════════════════ 23 · Datenquelle: Wetterprognose (Open-Meteo, MeteoSchweiz ICON) ══════════════════════════ */
const Weather = (() => {
  const MODEL = 'meteoswiss_icon_seamless';
  const FALLBACK = 'Open-Meteo best match';
  const TTL = 30 * 60e3;
  const HOURLY = ['temperature_2m', 'freezing_level_height', 'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m', 'snowfall', 'precipitation', 'cloud_cover'];
  const cache = new Map();

  const utc = (s) => Date.parse(s.length === 16 ? s + ':00Z' : s.endsWith('Z') ? s : s + 'Z'); // «2026-11-28T10:00» (timezone=UTC)
  // Bei einem einzelnen Modell heissen die Felder wie angefragt; sonst mit Modellsuffix
  const col = (o, name) => o[name] || o[Object.keys(o).find((k) => k.startsWith(name + '_'))] || [];

  async function fetchOnce(lat, lon, ele, model) {
    const q = new URLSearchParams({
      latitude: lat.toFixed(4), longitude: lon.toFixed(4), hourly: HOURLY.join(','), daily: 'sunrise,sunset',
      timezone: 'UTC', forecast_days: '3',
    });
    if (Number.isFinite(ele)) q.set('elevation', String(Math.round(ele)));
    if (model) q.set('models', model);
    const j = await U.fetchJSON(`${CFG.url.forecast}?${q}`, { timeout: 20000 });
    if (!j || !j.hourly || !j.hourly.time) throw new Error('Wetterdaten nicht lesbar');
    return j;
  }

  async function get(lat, lon, ele) {
    let j, model = MODEL;
    try { j = await U.retry(() => fetchOnce(lat, lon, ele, MODEL)); }
    catch (e1) {
      try { j = await fetchOnce(lat, lon, ele, null); model = FALLBACK; }
      catch (e2) { throw new Error('Wetterprognose nicht verfügbar (' + (e2.message || e1.message) + ')'); }
    }
    const h = j.hourly, v = {};
    HOURLY.forEach((n) => { v[n] = col(h, n); });
    const hours = h.time.map((t, i) => ({
      t: utc(t), temp: v.temperature_2m[i] ?? null, fzl: v.freezing_level_height[i] ?? null,
      wind: v.wind_speed_10m[i] ?? null, gust: v.wind_gusts_10m[i] ?? null, dir: v.wind_direction_10m[i] ?? null,
      snow: v.snowfall[i] ?? null, precip: v.precipitation[i] ?? null, cloud: v.cloud_cover[i] ?? null,
    }));
    const d = j.daily || {};
    const days = (d.time || []).map((date, i) => ({
      date, sunrise: d.sunrise && d.sunrise[i] ? utc(d.sunrise[i]) : null, sunset: d.sunset && d.sunset[i] ? utc(d.sunset[i]) : null,
    }));
    return { model, hours, days };
  }

  // Einheiten: Temperatur °C (auf Höhe ele), Wind/Böen km/h, Richtung °, Nullgradgrenze m, snow cm/h, precip mm/h, cloud %
  function forecast(lat, lon, ele) {
    const k = `${lat.toFixed(2)},${lon.toFixed(2)},${Math.round(ele / 50)}`;
    const c = cache.get(k);
    if (c && Date.now() - c.at < TTL) return c.p;
    const p = get(lat, lon, ele);
    cache.set(k, { at: Date.now(), p });
    p.catch(() => cache.delete(k));
    return p;
  }

  // Anzeigename des Modells (w.model) für die Oberfläche
  const modelName = (model) => (/meteoswiss/i.test(model) ? 'MeteoSchweiz ICON' : model);

  return { forecast, modelName };
})();
