/* ══════════════════════════ 10 · Hilfsfunktionen ══════════════════════════ */
const U = (() => {
  const TZ = 'Europe/Zurich';
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

  /* ── Netz ── */
  async function fetchRaw(url, timeout) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) { const e = new Error(`Abruf fehlgeschlagen (HTTP ${r.status})`); e.status = r.status; throw e; }
      return r;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Zeitüberschreitung beim Abruf');
      if (e instanceof TypeError) throw new Error('Keine Verbindung zur Datenquelle');
      throw e;
    } finally { clearTimeout(to); }
  }
  const fetchJSON = async (url, { timeout = 20000 } = {}) => (await fetchRaw(url, timeout)).json();
  // Bildkachel → ImageData (256×256). Fehlende Kachel (404) → null.
  async function fetchBitmap(url, { timeout = 15000 } = {}) {
    let r;
    try { r = await fetchRaw(url, timeout); } catch (e) { if (e.status === 404 || e.status === 400) return null; throw e; }
    const bmp = await createImageBitmap(await r.blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, bmp.width, bmp.height);
  }

  // Eine Wiederholung nach delayMs (Netz kann wackeln). fn: () => Promise. Ein Fehler der zweiten Runde wird weitergereicht.
  async function retry(fn, delayMs = 1500) {
    try { return await fn(); } catch { await new Promise((r) => setTimeout(r, delayMs)); return fn(); }
  }

  /* ── Speicher (nur Bequemlichkeit, darf fehlen) ── */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('skt.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('skt.' + k, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } },
  };

  /* ── Formatierung ── */
  const nf = (d) => new Intl.NumberFormat('de-CH', { minimumFractionDigits: d, maximumFractionDigits: d });
  const fTime = new Intl.DateTimeFormat('de-CH', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const fDate = new Intl.DateTimeFormat('de-CH', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
  const DIR16 = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const ok = (v) => v != null && Number.isFinite(+v);
  const fmt = {
    num: (v, d = 0) => (ok(v) ? nf(d).format(v) : '–'),
    m: (v) => (ok(v) ? nf(0).format(Math.round(v)) + ' m' : '–'),
    km: (m) => (ok(m) ? nf(m < 10000 ? 1 : 0).format(m / 1000) + ' km' : '–'),
    dur: (min) => { if (!ok(min)) return '–'; const t = Math.round(min / 5) * 5; return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')}`; },
    time: (ms) => (ok(ms) ? fTime.format(ms) : '–'),
    date: (ms) => (ok(ms) ? fDate.format(ms) : '–'),
    dt: (ms) => `${fmt.date(ms)}, ${fmt.time(ms)}`,   // «Sa., 28.11., 17:00»
    ago: (ms) => {
      if (!ok(ms)) return '';
      const m = Math.round((Date.now() - ms) / 60e3);
      if (m < 1) return 'gerade eben';
      if (m < 60) return `vor ${m} min`;
      if (m < 48 * 60) return `vor ${Math.round(m / 60)} h`;
      return `vor ${Math.round(m / 1440)} Tagen`;
    },
    aspect: (deg) => (ok(deg) ? DIR16[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16] : '–'),
    deg: (v) => (ok(v) ? Math.round(v) + '°' : '–'),
    // Höhenbereich: «2 400–2 800 m», «ab 2 400 m», «bis 2 800 m», «alle Höhenlagen» (null = offen)
    elevRange: (min, max) => (min != null && max != null ? `${fmt.num(min)}–${fmt.m(max)}` : min != null ? `ab ${fmt.m(min)}` : max != null ? `bis ${fmt.m(max)}` : 'alle Höhenlagen'),
  };

  /* ── Zürcher Ortszeit ── */
  const zoned = (ms) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(ms).filter((p) => p.type !== 'literal').map((p) => [p.type, +p.value]));
  // Datum 'YYYY-MM-DD' in Zürcher Zeit, dayOffset Tage nach heute
  const zurichDay = (dayOffset = 0) => { const n = zoned(Date.now()); return new Date(Date.UTC(n.year, n.month - 1, n.day + dayOffset)).toISOString().slice(0, 10); };
  // Zeitpunkt (ms) → Datum 'YYYY-MM-DD' in Zürcher Zeit
  const zurichYmd = (ms) => { const n = zoned(ms); return `${n.year}-${String(n.month).padStart(2, '0')}-${String(n.day).padStart(2, '0')}`; };
  // 'YYYY-MM-DD' + 'HH:MM' in Zürcher Ortszeit → ms seit Epoch
  function zurichMs(ymd, hhmm) {
    const [y, mo, d] = ymd.split('-').map(Number), [h, mi] = hhmm.split(':').map(Number);
    const guess = Date.UTC(y, mo - 1, d, h, mi), z = zoned(guess);
    return guess - (Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute) - guess); // Unterschied UTC ↔ Zürich abziehen
  }

  /* ── Geometrie ── */
  const R = 6371008.8, rad = Math.PI / 180;
  const geo = {
    rad,
    round5: (v) => Math.round(v * 1e5) / 1e5,   // ca. 1 m
    dist(a, b) {
      const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
      const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(s));
    },
    bearing(a, b) {
      const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
      const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
      return (Math.atan2(y, x) / rad + 360) % 360;
    },
    // Linie in gleichmässige Schritte teilen; jedes Ergebnis trägt d = kumulierte Distanz (m)
    densify(pts, stepM) {
      const out = [];
      if (!pts.length) return out;
      let d = 0;
      out.push({ lat: pts[0].lat, lon: pts[0].lon, d: 0 });
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], seg = geo.dist(a, b);
        const n = Math.max(1, Math.ceil(seg / stepM));
        for (let k = 1; k <= n; k++) {
          const f = k / n;
          out.push({ lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f, d: d + seg * f });
        }
        d += seg;
      }
      return out;
    },
    // Punkt in Polygon (GeoJSON-Ringe [[lon,lat],…]; erster Ring aussen, weitere Löcher)
    pointInRings(lat, lon, rings) {
      let inside = false;
      for (const ring of rings) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
        }
      }
      return inside;
    },
    bbox(pts) {
      const b = { s: Infinity, w: Infinity, n: -Infinity, e: -Infinity };
      for (const p of pts) { b.s = Math.min(b.s, p.lat); b.n = Math.max(b.n, p.lat); b.w = Math.min(b.w, p.lon); b.e = Math.max(b.e, p.lon); }
      return b;
    },
    inBBox: (b, lat, lon) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e,
    // Web-Mercator: Kachel und Pixel (0–255) eines Punkts
    tileXY(lat, lon, z) {
      const n = 2 ** z, s = Math.sin(lat * rad);
      const fx = ((lon + 180) / 360) * n;
      const fy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
      const x = Math.floor(fx), y = Math.floor(fy);
      return { x, y, px: Math.floor((fx - x) * 256), py: Math.floor((fy - y) * 256) };
    },
    // Meter pro Pixel einer Kachel auf Breite lat
    mPerPx: (lat, z) => (Math.cos(lat * rad) * 2 * Math.PI * 6378137) / (256 * 2 ** z),
  };

  /* ── Ereignisse ── */
  const handlers = new Map();
  const bus = {
    on(evt, fn) { (handlers.get(evt) || handlers.set(evt, []).get(evt)).push(fn); return () => bus.off(evt, fn); },
    off(evt, fn) { const a = handlers.get(evt); if (a) a.splice(a.indexOf(fn) >>> 0, 1); },
    emit(evt, data) { for (const fn of handlers.get(evt) || []) { try { fn(data); } catch (e) { console.error(evt, e); } } },
  };

  // Einmal-Promise mit Ablauf: Wiederholte Aufrufe teilen sich den laufenden Abruf
  function cached(fn, ttlMs) {
    let p = null, at = 0;
    return (force = false) => {
      if (!force && p && Date.now() - at < ttlMs) return p;
      at = Date.now();
      p = fn().catch((e) => { p = null; throw e; });
      return p;
    };
  }

  // Schwebende Karte (card) mit Knopf (btn) ein- und ausklappen: Klasse «collapsed» auf card, aria-expanded am Knopf → set(collapsed)
  function collapsible(card, btn, collapsed = false) {
    const set = (c) => { card.classList.toggle('collapsed', c); btn.setAttribute('aria-expanded', String(!c)); };
    btn.addEventListener('click', () => set(!card.classList.contains('collapsed')));
    set(collapsed);
    return set;   // set(true|false): von aussen ein- oder ausklappen
  }

  /* ── GPX: Track speichern (Samples aus Tour.analyze; Lücken `gap` teilen den Track) und lesen ── */
  const gpx = (() => {
    const fileName = (name, fallback) => (String(name).normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || fallback) + '.gpx';
    // → Dateiinhalt (GPX 1.1)
    // opts.waypoints: [{lat, lon, ele?, name, desc?}] als <wpt> vor dem Track (GPX 1.1: metadata, wpt, trk)
    function build(name, samples, { waypoints = [] } = {}) {
      const segs = [];
      let cur = null;
      samples.forEach((s) => {
        if (s.gap) { cur = null; return; }
        if (!cur) segs.push((cur = []));
        cur.push(`<trkpt lat="${s.lat.toFixed(6)}" lon="${s.lon.toFixed(6)}">${s.elev != null ? `<ele>${s.elev.toFixed(1)}</ele>` : ''}</trkpt>`);
      });
      const n = esc(name);
      const wpts = waypoints.map((w) => `<wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}">${Number.isFinite(w.ele) ? `<ele>${w.ele.toFixed(1)}</ele>` : ''}<name>${esc(w.name)}</name>${w.desc ? `<desc>${esc(w.desc)}</desc>` : ''}</wpt>\n`).join('');
      return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="${CFG.gpx.creator}" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${n}</name></metadata>\n${wpts}<trk><name>${n}</name>\n${segs.map((g) => `<trkseg>\n${g.join('\n')}\n</trkseg>`).join('\n')}\n</trk>\n</gpx>\n`;
    }
    function save(name, samples, fallback = 'tour', opts = {}) {
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([build(name, samples, opts)], { type: 'application/gpx+xml' })), download: fileName(name, fallback) });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    // Punkte (trk, sonst rte); Punkte dichter als CFG.gpx.minSpacingM werden ausgelassen → {name, line:[{lat, lon}]}; Fehler mit deutscher Meldung
    function parse(text, fallbackName = 'Importierte Route') {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('Die Datei ist keine gültige GPX-Datei');
      let els = $$('trkpt', doc);
      if (!els.length) els = $$('rtept', doc);
      const line = [];
      els.forEach((e) => {
        const p = { lat: parseFloat(e.getAttribute('lat')), lon: parseFloat(e.getAttribute('lon')) };
        if (Number.isFinite(p.lat) && Number.isFinite(p.lon) && (!line.length || geo.dist(line[line.length - 1], p) >= CFG.gpx.minSpacingM)) line.push(p);
      });
      if (line.length < 2) throw new Error('Die GPX-Datei enthält keinen Track mit mindestens zwei Punkten');
      const nm = doc.querySelector('trk > name, rte > name, metadata > name');
      return { name: (nm && nm.textContent.trim()) || fallbackName, line };
    }
    return { build, save, parse };
  })();

  return { TZ, $, $$, h, collapsible, esc, clamp, cap, fetchJSON, fetchBitmap, retry, store, fmt, zurichDay, zurichYmd, zurichMs, geo, gpx, bus, cached };
})();
