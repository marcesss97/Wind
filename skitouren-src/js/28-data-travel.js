/* ══════════════════════════ 28 · Datenquelle: Anreise (Auto, ÖV) ══════════════════════════
   Auto: OSRM-Tabelle (OpenStreetMap, öffentlicher Dienst), ein Start gegen viele Ziele in Paketen.
   ÖV: transport.opendata.ch, schnellste Verbindung bei Abfahrt ab CFG.travel.ptDepart am Zieltag, höchstens ptParallel gleichzeitig.
   Beide Antworten werden im Speicher gemerkt (CFG.travel.cacheH). */
const Travel = (() => {
  const T = CFG.travel;
  const ttl = T.cacheH * 3600e3;
  const carCache = new Map(), ptCache = new Map(); // Schlüssel → {at, v}

  const fresh = (cache, key) => { const e = cache.get(key); if (e && Date.now() - e.at < ttl) return e; cache.delete(key); return null; };
  const c5 = (v) => U.geo.round5(v);

  /* ── Auto ── */
  const carKey = (from, d) => `${from.lat.toFixed(3)},${from.lon.toFixed(3)}>${d.lat.toFixed(4)},${d.lon.toFixed(4)}`;

  async function carBatch(from, list) {
    const coords = [from, ...list].map((p) => `${c5(p.lon)},${c5(p.lat)}`).join(';');
    const j = await U.retry(() => U.fetchJSON(`${CFG.url.osrmTable}${coords}?sources=0&annotations=duration,distance`, { timeout: 30000 }));
    if (!j || j.code !== 'Ok' || !Array.isArray(j.durations) || !j.durations[0]) throw new Error('Fahrzeit-Dienst lieferte keine Antwort');
    const dur = j.durations[0], dist = (j.distances && j.distances[0]) || [];
    return list.map((d, i) => {
      const s = dur[i + 1], m = dist[i + 1];
      return Number.isFinite(s) ? { min: Math.round(s / 60), km: Number.isFinite(m) ? Math.round(m / 100) / 10 : null } : null;
    });
  }

  // from {lat, lon}, dests [{id, lat, lon}] → Promise<Map id → {min, km}|null>  (null = keine Strassenverbindung)
  async function car(from, dests) {
    const out = new Map(), todo = [];
    for (const d of dests) {
      const e = fresh(carCache, carKey(from, d));
      if (e) out.set(d.id, e.v); else todo.push(d);
    }
    for (let i = 0; i < todo.length; i += T.carBatch) {
      const part = todo.slice(i, i + T.carBatch);
      const res = await carBatch(from, part);
      part.forEach((d, k) => { carCache.set(carKey(from, d), { at: Date.now(), v: res[k] }); out.set(d.id, res[k]); });
    }
    return out;
  }

  /* ── ÖV: Warteschlange mit höchstens ptParallel gleichzeitigen Abfragen ── */
  let running = 0;
  const queue = [];
  function schedule(fn) {
    return new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); pump(); });
  }
  function pump() {
    while (running < T.ptParallel && queue.length) {
      const job = queue.shift();
      running++;
      job.fn().then(job.resolve, job.reject).finally(() => { running--; pump(); });
    }
  }
  // "00d07:25:00" → Minuten
  function parseDur(s) {
    const m = /^(\d+)d(\d+):(\d+):(\d+)$/.exec(String(s || ''));
    return m ? Math.round(((+m[1] * 24 + +m[2]) * 3600 + +m[3] * 60 + +m[4]) / 60) : null;
  }
  const ptKey = (from, d, day) => `${from.lat.toFixed(3)},${from.lon.toFixed(3)}>${d.lat.toFixed(4)},${d.lon.toFixed(4)}@${day}`;

  async function ptQuery(from, dest, date) {
    const url = `${CFG.url.ptConnections}?${new URLSearchParams({ from: `${c5(from.lat)},${c5(from.lon)}`, to: `${c5(dest.lat)},${c5(dest.lon)}`, date, time: T.ptDepart, limit: '4' })}`;
    let j;
    try { j = await U.fetchJSON(url, { timeout: 25000 }); }
    catch (e) {
      if (e.status === 429) throw new Error('ÖV-Fahrplan überlastet');
      j = await new Promise((r) => setTimeout(r, 1500)).then(() => U.fetchJSON(url, { timeout: 25000 })).catch((e2) => {
        if (e2.status === 429) throw new Error('ÖV-Fahrplan überlastet');
        throw e2;
      });
    }
    const best = ((j && j.connections) || []).map((c) => ({
      min: parseDur(c.duration), transfers: Number.isFinite(c.transfers) ? c.transfers : null,
      dep: c.from && c.from.departureTimestamp ? c.from.departureTimestamp * 1000 : null,
      arr: c.to && c.to.arrivalTimestamp ? c.to.arrivalTimestamp * 1000 : null,
    })).filter((c) => c.min != null).sort((a, b) => a.min - b.min)[0];
    return best || null;
  }

  // from, dest {lat, lon} → Promise<{min, transfers, dep (ms), arr (ms)}|null>  (null = keine Verbindung); day 0 heute, 1 morgen …
  function pt(from, dest, { day = 0 } = {}) {
    const date = U.zurichDay(day), key = ptKey(from, dest, date);
    const e = fresh(ptCache, key);
    if (e) return Promise.resolve(e.v);
    return schedule(async () => {
      const again = fresh(ptCache, key); // inzwischen von einer gleichen Abfrage gefüllt
      if (again) return again.v;
      const v = await ptQuery(from, dest, date);
      ptCache.set(key, { at: Date.now(), v });
      return v;
    });
  }

  return { car, pt };
})();
