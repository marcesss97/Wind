const U = (() => {
  const $ = (s, b = document) => b.querySelector(s);
  // el('p', { class: 'x', onclick: f }, 'Text', kind …): Texte immer als Text, nie als HTML
  const el = (tag, attr, ...kinder) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attr || {})) { if (k.startsWith('on')) e[k] = v; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); }
    e.append(...kinder.flat().filter((x) => x != null && x !== false)); return e;
  };
  const zahl = (n) => Math.round(n).toLocaleString('de-CH');
  const komma = (v) => v.toLocaleString('de-CH', { maximumFractionDigits: v < 1 ? 2 : 1 });
  const laden = (k, d) => { try { const v = localStorage.getItem(CFG.speicher + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const merken = (k, v) => { try { localStorage.setItem(CFG.speicher + k, JSON.stringify(v)); } catch (e) { /* privat oder voll: nur für diese Sitzung */ } };
  const klemm = (v, a, b) => Math.min(b, Math.max(a, v));
  let uhr; const melde = (t, ms = 4500) => { const m = $('#meldung'); m.textContent = t; m.hidden = false; clearTimeout(uhr); uhr = setTimeout(() => { m.hidden = true; }, ms); };
  const json = async (url, ms = 12000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  // Eigene Daten: frisch vom Server, ohne Netz aus dem Zwischenspeicher
  const eigen = async (name) => {
    const url = CFG.daten + name, c = 'caches' in window ? await caches.open(CFG.cache).catch(() => null) : null;
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error('HTTP ' + r.status); if (c) c.put(url, r.clone()).catch(() => {}); return r; }
    catch (e) { const h = c && await c.match(url); if (h) return h; throw e; }
  };
  // LV95 <-> WGS84, Näherungsformeln swisstopo (rund 1 m genau)
  const lv95 = ([lat, lon]) => { const p = (lat * 3600 - 169028.66) / 1e4, l = (lon * 3600 - 26782.5) / 1e4; return [2600072.37 + 211455.93 * l - 10938.51 * l * p - .36 * l * p * p - 44.54 * l ** 3, 1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3]; };
  const wgs = ([e, n]) => { const y = (e - 2600000) / 1e6, x = (n - 1200000) / 1e6; return [(16.9023892 + 3.238272 * x - .270978 * y * y - .002528 * x * x - .0447 * y * y * x - .0140 * x ** 3) * 100 / 36, (2.6779094 + 4.728982 * y + .791484 * y * x + .1306 * y * x * x - .0436 * y ** 3) * 100 / 36]; };
  // «2679746 1164834», «679 746 / 164 834» oder «46.63, 8.47»
  const koord = (t) => {
    const s = t.trim(); let m = s.match(/^(-?\d{1,2}\.\d+)\s*°?\s*[,;/ ]\s*(-?\d{1,2}\.\d+)\s*°?$/);
    if (m) { const a = +m[1], b = +m[2], p = a > b ? [a, b] : [b, a]; return p[0] > 45 && p[0] < 48.5 && p[1] > 5 && p[1] < 11.5 ? p : null; }
    if (/[^\d\s'’.,;/]/.test(s)) return null;
    const z = s.replace(/\.\d+/g, '').replace(/\D/g, ''); let e, n;
    if (z.length === 14) { e = +z.slice(0, 7); n = +z.slice(7); } else if (z.length === 12) { e = 2e6 + +z.slice(0, 6); n = 1e6 + +z.slice(6); } else return null;
    return e > 2450000 && e < 2850000 && n > 1050000 && n < 1320000 ? wgs([e, n]) : null;
  };
  const distanz = (a, b) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
  const richtung = (g) => CFG.himmel[Math.round(g / 22.5) % 16];
  return { $, el, zahl, komma, laden, merken, klemm, melde, json, eigen, lv95, wgs, koord, distanz, richtung };
})();
