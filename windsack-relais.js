// Obudir-Relais (früher Windsack-Relais) · Cloudflare Worker (kostenlos) · Version 3
//
// 1) /adsb – Live-Flugdaten (ADS-B) bei adsb.fi, adsb.lol oder airplanes.live für die App (diese Netze erlauben keinen
//    Abruf direkt aus einer Web-App). Speichert nichts, hält Antworten 5 Sekunden zwischen.
// 2) /push – Anmeldung für Mitteilungen ohne Secret-Kopieren: Die App meldet ihren Code (ws1.…) hier an; die GitHub-Aktion
//    holt die Liste mit einem geheimen Schlüssel ab. Gespeichert im KV-Speicher SUBS (Cloudflare), höchstens MAX_SUBS Geräte.
//      POST   /push            {code}        nur von der App-Adresse (APP); legt das Gerät an oder ersetzt es
//      DELETE /push?h=<hash>                 nur von der App-Adresse; Gerät abmelden
//      GET    /push/list       Authorization: Bearer <PUSH_TOKEN>  → {codes:[…]}   (GitHub-Aktion)
//      POST   /push/gone       Authorization: Bearer <PUSH_TOKEN>  {hashes:[…]}   abgelaufene Abos entfernen
// 3) /windy – Windy-Webcams für alle Nutzer mit einem zentralen Schlüssel (Secret WINDY_KEY), nur für die App-Adresse:
//      GET /windy/list?part=1|2  Webcams der Schweiz nach Kantonen in zwei Teilen (je 6 Stunden zwischengespeichert)
//      GET /windy/img?id=<id>    aktuelles Vorschaubild (Link 10 Minuten gültig, 5 Minuten zwischengespeichert)
//    Ohne WINDY_KEY: {off:true}.
//
// Einrichten (einmalig): siehe ANLEITUNG.txt, Abschnitt «Mitteilungen automatisch anmelden».

const APP = ['https://marcesss97.github.io'];

const QUELLEN = [
  ['adsb.fi', (la, lo, d) => `https://opendata.adsb.fi/api/v3/lat/${la}/lon/${lo}/dist/${d}`],
  ['adsb.lol', (la, lo, d) => `https://api.adsb.lol/v2/lat/${la}/lon/${lo}/dist/${d}`],
  ['airplanes.live', (la, lo, d) => `https://api.airplanes.live/v2/point/${la}/${lo}/${d}`],
];

function kopf(req) {
  const o = req.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': o && APP.includes(o) ? o : APP[0],
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Expose-Headers': 'X-Quelle',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
}
const antwort = (req, obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...kopf(req), 'Content-Type': 'application/json; charset=utf-8' } });

/* ───── Mitteilungen: Geräte-Codes ───── */
const MAX_SUBS = 25;
const b64uJson = (t) => { const b = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)))); };
// Gleiche Prüfung wie die GitHub-Aktion (parseSubs): Abo mit https-Adresse und Schlüsseln, VAPID-Schlüsselpaar
function pruefeCode(code) {
  const m = /^ws1\.([A-Za-z0-9_-]{100,6000})$/.exec(String(code || '').trim());
  if (!m) return null;
  try {
    const o = b64uJson(m[1]), s = o && o.sub;
    if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth) return null;
    if (!/^[A-Za-z0-9_-]{80,100}$/.test(o.pub || '') || !/^[A-Za-z0-9_-]{40,50}$/.test(o.priv || '')) return null;
    return { endpoint: s.endpoint, name: String(o.n || '').slice(0, 60) };
  } catch { return null; }
}
// Kurzname des Abos wie in der App und der GitHub-Aktion: SHA-256 der Push-Adresse, 12 Hex-Zeichen
async function hashVon(endpoint) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return [...h].slice(0, 6).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const vonApp = (req) => APP.includes(req.headers.get('Origin') || '');
const mitSchluessel = (req, env) => !!env.PUSH_TOKEN && req.headers.get('Authorization') === `Bearer ${env.PUSH_TOKEN}`;

async function push(req, env, url) {
  if (!env.SUBS) return antwort(req, { error: 'Speicher SUBS nicht eingerichtet' }, 503);
  if (url.pathname === '/push/list' && req.method === 'GET') {
    if (!mitSchluessel(req, env)) return antwort(req, { error: 'Nicht berechtigt' }, 401);
    const codes = [];
    let cursor;
    do {
      const l = await env.SUBS.list({ prefix: 's:', cursor });
      for (const k of l.keys) { const c = await env.SUBS.get(k.name); if (c) codes.push(c); }
      cursor = l.list_complete ? null : l.cursor;
    } while (cursor);
    return antwort(req, { codes });
  }
  if (url.pathname === '/push/gone' && req.method === 'POST') {
    if (!mitSchluessel(req, env)) return antwort(req, { error: 'Nicht berechtigt' }, 401);
    const j = await req.json().catch(() => null), hs = Array.isArray(j && j.hashes) ? j.hashes.filter((h) => /^[0-9a-f]{12}$/.test(h)).slice(0, 50) : [];
    for (const h of hs) await env.SUBS.delete('s:' + h);
    return antwort(req, { ok: true, removed: hs.length });
  }
  if (url.pathname !== '/push') return antwort(req, { error: 'Unbekannter Pfad' }, 404);
  if (!vonApp(req)) return antwort(req, { error: 'Nur aus der App' }, 403);
  if (req.method === 'POST') {
    const j = await req.json().catch(() => null), ok = pruefeCode(j && j.code);
    if (!ok) return antwort(req, { error: 'Ungültiger Code' }, 400);
    const h = await hashVon(ok.endpoint), key = 's:' + h;
    if (!(await env.SUBS.get(key))) {
      const l = await env.SUBS.list({ prefix: 's:', limit: MAX_SUBS });
      if (l.keys.length >= MAX_SUBS) return antwort(req, { error: `Höchstens ${MAX_SUBS} Geräte` }, 429);
    }
    await env.SUBS.put(key, String(j.code).trim(), { metadata: { n: ok.name, at: Date.now() } });
    return antwort(req, { ok: true, hash: h });
  }
  if (req.method === 'DELETE') {
    const h = url.searchParams.get('h') || '';
    if (!/^[0-9a-f]{12}$/.test(h)) return antwort(req, { error: 'Ungültig' }, 400);
    await env.SUBS.delete('s:' + h);
    return antwort(req, { ok: true });
  }
  return antwort(req, { error: 'Methode nicht erlaubt' }, 405);
}

/* ───── Windy-Webcams über einen zentralen Schlüssel ───── */
const WINDY = 'https://api.windy.com/webcams/api/v3/webcams';
const WINDY_TEILE = {
  1: ['BE', 'GR', 'AG', 'AI', 'AR', 'BL', 'BS', 'FR', 'GE', 'GL', 'JU', 'LU', 'NE'],
  2: ['VS', 'NW', 'OW', 'SG', 'SH', 'SO', 'SZ', 'TG', 'TI', 'UR', 'VD', 'ZG', 'ZH'],
};
async function zwischen(key, ttl, holen) {
  const cache = caches.default, k = new Request('https://obudir-relais.cache/' + key);
  const alt = await cache.match(k);
  if (alt) return alt.json();
  const daten = await holen();
  await cache.put(k, new Response(JSON.stringify(daten), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttl}` } }));
  return daten;
}
async function windy(req, env, url) {
  if (!vonApp(req)) return antwort(req, { error: 'Nur für die App' }, 403);
  if (!env.WINDY_KEY) return antwort(req, { off: true });
  const h = { 'x-windy-api-key': env.WINDY_KEY };
  try {
    if (url.pathname === '/windy/list') {
      // Windy liefert pro Abfrage höchstens rund 1000 Treffer → nach Kantonen in zwei Teilen (je ~22 Abrufe, unter der
      // Grenze von 50 Abrufen pro Aufruf). Ohne part: ganze Schweiz in einem Zug (ältere App-Versionen).
      const part = url.searchParams.get('part');
      const filt = WINDY_TEILE[part] ? WINDY_TEILE[part].map((k) => 'regions=CH.' + k) : ['countries=CH'];
      const cams = await zwischen('windy-list-v2-' + (WINDY_TEILE[part] ? part : 'ch'), 6 * 3600, async () => {
        const out = [];
        for (const f of filt) for (let off = 0; off < 1000; off += 50) {
          const r = await fetch(`${WINDY}?${f}&limit=50&offset=${off}&include=location,urls`, { headers: h });
          if (!r.ok) { if (!out.length) throw new Error(`Windy ${r.status}`); break; }
          const j = await r.json(), ws = (j && j.webcams) || [];
          for (const w of ws) {
            const loc = w.location || {}, u = w.urls || {};
            if (!Number.isFinite(+loc.latitude)) continue;
            out.push([+(+loc.latitude).toFixed(5), +(+loc.longitude).toFixed(5), String(w.title || 'Webcam').slice(0, 120), u.provider || '', u.detail || '', w.webcamId ?? w.id ?? null]);
          }
          if (ws.length < 50 || (j.total && off + 50 >= j.total)) break;
        }
        return out;
      });
      return antwort(req, { cams });
    }
    if (url.pathname === '/windy/img') {
      const id = url.searchParams.get('id') || '';
      if (!/^\d{1,15}$/.test(id)) return antwort(req, { error: 'Ungültige ID' }, 400);
      const bild = await zwischen('windy-img-' + id, 300, async () => {
        const r = await fetch(`${WINDY}/${id}?include=images`, { headers: h });
        if (!r.ok) throw new Error(`Windy ${r.status}`);
        const im = ((await r.json()).images || {}).current || {};
        return { src: im.preview || im.thumbnail || im.icon || '' };
      });
      return antwort(req, bild);
    }
  } catch (e) { return antwort(req, { error: (e && e.message) || 'Windy nicht erreichbar' }, 502); }
  return antwort(req, { error: 'Unbekannter Pfad' }, 404);
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: kopf(req) });
    const url = new URL(req.url);
    if (url.pathname === '/push' || url.pathname.startsWith('/push/')) return push(req, env, url);
    if (req.method !== 'GET') return antwort(req, { error: 'Nur GET' }, 405);
    if (url.pathname.startsWith('/windy/')) return windy(req, env, url);
    if (url.pathname === '/') return antwort(req, { app: 'obudir-relais', v: 3, quellen: QUELLEN.map((q) => q[0]), push: !!env.SUBS, windy: !!env.WINDY_KEY });
    if (url.pathname !== '/adsb') return antwort(req, { error: 'Unbekannter Pfad' }, 404);

    // Umkreis-Abfrage: Mittelpunkt (Grad) und Radius (Seemeilen, 1–250)
    const p = url.searchParams;
    const lat = Number(p.get('lat')), lon = Number(p.get('lon')), dist = Math.round(Number(p.get('dist')));
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && dist >= 1 && dist <= 250)) return antwort(req, { error: 'Ungültige Parameter' }, 400);
    const la = lat.toFixed(2), lo = lon.toFixed(2);

    // Bevorzugte Quelle zuerst, dann die anderen
    const erst = Math.max(0, QUELLEN.findIndex((q) => q[0] === p.get('src')));
    const fehler = [];
    for (let i = 0; i < QUELLEN.length; i++) {
      const [name, adresse] = QUELLEN[(erst + i) % QUELLEN.length];
      try {
        const r = await fetch(adresse(la, lo, dist), {
          headers: { Accept: 'application/json', 'User-Agent': 'windsack-relais/1 (privat)' },
          cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 5, '300-599': 0 } },
        });
        const typ = r.headers.get('Content-Type') || '';
        if (!r.ok || typ.includes('html')) {
          fehler.push(`${name}: ${r.status}`);
          try { await r.body?.cancel(); } catch { /* egal */ }
          continue;
        }
        return new Response(r.body, { status: 200, headers: { ...kopf(req), 'Content-Type': 'application/json; charset=utf-8', 'X-Quelle': name } });
      } catch (e) {
        fehler.push(`${name}: ${(e && e.message) || 'Netzwerkfehler'}`);
      }
    }
    return antwort(req, { error: 'Keine Quelle erreichbar', details: fehler }, 502);
  },
};
