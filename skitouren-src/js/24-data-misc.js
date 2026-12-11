/* ══════════════════════════ 24 · Datenquellen: Webcams, Lawinenunfälle, Ortssuche ══════════════════════════ */
const Webcams = (() => {
  const load = U.cached(async () => {
    const j = await U.retry(() => U.fetchJSON(CFG.url.mirror('roundshot.json'), { timeout: 30000 }));
    if (!j || !Array.isArray(j.cams)) throw new Error('Webcam-Liste nicht lesbar');
    return j.cams.filter((c) => Number.isFinite(c[1]) && Number.isFinite(c[2]))
      .map(([name, lat, lon, url, id]) => ({ name, lat, lon, url, id }));
  }, 6 * 3600e3);

  // → Promise<[{name, lat, lon, url, dist (m)}]> nach Distanz
  async function near(lat, lon, { km = 25, n = 8 } = {}) {
    const p = { lat, lon };
    return (await load())
      .map((c) => ({ name: c.name, lat: c.lat, lon: c.lon, url: c.url, dist: U.geo.dist(p, c) }))
      .filter((c) => c.dist <= km * 1000)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, n);
  }
  return { near };
})();

const Accidents = (() => {
  const nn = (v) => (v == null || !Number.isFinite(+v) ? null : +v);
  // → Promise<[{date (ms), lat, lon, ele, caught, buried, dead, activity}]>; Saison der Liste in info.season
  let season = null;
  const load = U.cached(async () => {
    const j = await U.retry(() => U.fetchJSON(CFG.url.mirror('lawinen.json'), { timeout: 30000 }));
    if (!j || !Array.isArray(j.items)) throw new Error('Unfallliste nicht lesbar');
    season = j.season || null;
    return j.items.filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon)).map((x) => ({
      date: Date.parse(x.d) || null, lat: x.lat, lon: x.lon, ele: nn(x.ele),
      caught: nn(x.caught) ?? 0, buried: nn(x.buried) ?? 0, dead: nn(x.dead) ?? 0, activity: x.act || '',
    }));
  }, 3600e3);
  return { load, get season() { return season; } };
})();

const Places = (() => {
  const strip = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  // Klasse aus den Attributen der Suche: Objektart steht in <i>…</i> des Labels («Hauptgipfel», «Alpiner Gipfel», «Pass»,
  // «Strassenpass», «Ort»); Gemeinden (gg25), PLZ und TLM_SIEDLUNGSNAME sind Orte. Eine Höhe liefert die Suche nicht.
  function kindOf(a) {
    const type = ((/<i>([^<]*)<\/i>/.exec(a.label || '') || [])[1] || '').toLowerCase();
    if (/gipfel/.test(type)) return 'gipfel';
    if (/pass/.test(type)) return 'pass';
    if (a.origin === 'gg25' || a.origin === 'zipcode' || a.objectclass === 'TLM_SIEDLUNGSNAME' || type === 'ort') return 'ort';
    return 'sonst';
  }
  const KIND_PRIO = { gipfel: 0, ort: 1, pass: 2, sonst: 3 };
  const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : Math.round(+v));
  // → Promise<[{label, lat, lon, kind: 'gipfel'|'ort'|'pass'|'sonst', ele (m|null)}]>; leere Eingabe → []
  // Gleiche Relevanz (API-Gewicht) → Gipfel vor Orten vor Pässen; sonst API-Reihenfolge.
  async function search(q) {
    q = String(q || '').trim();
    if (q.length < 2) return [];
    const url = `${CFG.url.search}?${new URLSearchParams({ searchText: q, type: 'locations', sr: '4326', limit: '20', origins: 'gazetteer,gg25,zipcode' })}`;
    const j = await U.retry(() => U.fetchJSON(url, { timeout: 15000 }));
    return ((j && j.results) || [])
      .filter((r) => r.attrs && Number.isFinite(r.attrs.lat) && Number.isFinite(r.attrs.lon))
      .map((r, i) => {
        const a = r.attrs;
        // Die Suche kennt kein Höhenattribut; nur falls eines vorkommt, wird es übernommen.
        return { label: strip(a.label), lat: a.lat, lon: a.lon, kind: kindOf(a), ele: num(a.height ?? a.elevation ?? a.ele), _w: r.weight ?? 0, _i: i };
      })
      .sort((x, y) => (y._w - x._w) || (KIND_PRIO[x.kind] - KIND_PRIO[y.kind]) || (x._i - y._i))
      .slice(0, 8)
      .map(({ label, lat, lon, kind, ele }) => ({ label, lat, lon, kind, ele }));
  }
  // Bulletin-Regionen, deren Name q enthält (ohne Gross/Klein, ohne Akzente); Mittelpunkt = Mitte der bbox
  // → Promise<[{label, kind: 'region', id, lat, lon, level}]>
  async function regions(q) {
    const n = norm(q).trim();
    if (n.length < 2) return [];
    const b = await Bulletin.load();
    return b.regions.filter((r) => r.name && r.bbox && Number.isFinite(r.bbox.s) && norm(r.name).includes(n))
      .map((r) => ({ label: r.name, kind: 'region', id: r.id, lat: (r.bbox.s + r.bbox.n) / 2, lon: (r.bbox.w + r.bbox.e) / 2, level: r.level }));
  }
  // Die Ortssuche liefert «Hauptgipfel Schwarzhorn (GR) - Davos»: Objektart vorn, Kanton und Gemeinde hinten → {name, where}
  // (where = «Graubünden · Davos»; Gemeinde entfällt, wenn sie den Namen wiederholt)
  const TYPE_WORDS = new RegExp(`^(${CFG.places.typeWords.join('|')})\\s+`);
  function parseLabel(label) {
    const m = /^(.+?)\s+\(([A-Z, ]*)\)(?:\s+-\s+(.*))?$/.exec(String(label || '').trim());
    const name = (m ? m[1] : String(label || '')).replace(TYPE_WORDS, '').split('|')[0].trim();
    const cantons = m && m[2] ? m[2].split(',').map((c) => CFG.places.cantons[c.trim()] || c.trim()).join(', ') : '';
    const muni = m && m[3] ? m[3].trim() : '';
    return { name, where: [cantons, muni && muni.toLowerCase() !== name.toLowerCase() ? muni : ''].filter(Boolean).join(' · ') };
  }
  return { search, regions, parseLabel };
})();
