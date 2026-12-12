/* ══════════════════════════ 40 · Risiko (GRM) und Gehzeit ══════════════════════════
   Grundlage: Grafische Reduktionsmethode, Merkblatt «Achtung Lawinen!» (SLF/KAT 2022).
   Der Risikowert r (0–3) folgt der Skala von Skitourenguru: 0–1 gering, 1–2 erhöht, 2–3 hoch,
   mit r = 1 auf der Grenze grün/orange und r = 2 auf der Grenze orange/rot der GRM-Grafik.
   Das ist eine Planungshilfe. Die Beurteilung vor Ort und am Einzelhang ersetzt sie nicht. */
const Risk = (() => {
  const G = CFG.grm;
  const G_MIN = 1 - 1 / 3; // tiefster Wert («gering −»)

  /* ── Gefahrenwert am Ort ── */
  const sector8 = (deg) => CFG.aspects8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  function inCoreZone(p, aspectDeg, elev) {
    const aspOk = !p.aspects?.length || aspectDeg == null || p.aspects.includes(sector8(aspectDeg));
    const elevOk = elev == null || ((p.elevMin == null || elev >= p.elevMin) && (p.elevMax == null || elev <= p.elevMax));
    return aspOk && elevOk;
  }
  // → {g, inCore, problem}; g = null, wenn kein Bulletin gilt
  function levelAt(region, aspectDeg, elev) {
    if (!region || !region.level) return { g: null, inCore: false, problem: null };
    const relevant = (region.problems || []).filter((p) => !CFG.grmIgnore.includes(p.type) && p.level);
    if (!relevant.length) return { g: Math.max(G_MIN, region.g - G.outsideCore), inCore: false, problem: null };
    let best = null;
    for (const p of relevant) {
      const inCore = inCoreZone(p, aspectDeg, elev);
      const g = Math.max(G_MIN, inCore ? p.g : p.g - G.outsideCore);
      if (!best || g > best.g) best = { g, inCore, problem: p };
    }
    return best;
  }

  /* ── GRM ── */
  const limits = (g) => ({ lo: G.orange.a - G.orange.b * g, hi: G.red.a - G.red.b * g });
  // massgebender Umkreis je Gefahrenwert (Spur / ganzer Hang / inkl. Auslauf)
  const radiusFor = (g) => (G.radiusM.find((x) => g <= x.gMax) || G.radiusM[G.radiusM.length - 1]).m;
  const steepFor = (s, g) => (s.steep ? s.steep[radiusFor(g)] ?? s.steep[G.radiusM[0].m] : s.slope);
  function grm(steep, g) {
    if (g == null || steep == null) return { zone: null, r: null };
    const { lo, hi } = limits(g), w = hi - lo;
    const r = U.clamp(steep >= hi ? 2 + (steep - hi) / w : steep >= lo ? 1 + (steep - lo) / w : 1 - (lo - steep) / w, 0, 3);
    return { zone: r < 1 ? 0 : r < 2 ? 1 : 2, r };
  }
  // Gefahrenwert g (Stufe ± ⅓) → {level, sub 'minus'|'neutral'|'plus'}
  const split = (g) => { const level = Math.round(g), d = g - level; return { level, sub: d < -0.1 ? 'minus' : d > 0.1 ? 'plus' : 'neutral' }; };
  const zoneOf = (r) => (r == null ? null : r < 1 ? 0 : r < 2 ? 1 : 2);

  /* ── Route bewerten ──
     samples: aus Terrain.sampleLine; regionAt: (lat, lon) → Region (Bulletin.regionAt) */
  function assess(samples, regionAt) {
    const out = samples.map((s) => {
      if (s.gap) return { ...s, region: null, g: null, inCore: false, problem: null, steepUsed: null, zone: null, r: null };
      const region = regionAt(s.lat, s.lon);
      const lv = levelAt(region, s.aspect, s.elev);
      const used = lv.g == null ? null : steepFor(s, lv.g);
      const { zone, r } = grm(used, lv.g);
      return { ...s, region, g: lv.g, inCore: lv.inCore, problem: lv.problem, steepUsed: used, zone, r };
    });
    const step = out.length > 1 ? out[out.length - 1].d / (out.length - 1) : 1;
    // Routenwert: Mittel über die riskantesten 250 m (nicht zusammenhängend)
    const rs = out.map((s) => s.r).filter((r) => r != null).sort((a, b) => b - a);
    const k = Math.max(1, Math.min(rs.length, Math.round(G.routeWindowM / Math.max(step, 1))));
    const r = rs.length ? rs.slice(0, k).reduce((a, b) => a + b, 0) / k : null;
    // Längenanteile je Zone
    const share = [0, 0, 0];
    for (let i = 1; i < out.length; i++) { const z = out[i].zone; if (z != null) share[z] += out[i].d - out[i - 1].d; }
    const tot = share[0] + share[1] + share[2] || 1;
    return { samples: out, r, cls: zoneOf(r), share: share.map((x) => x / tot), cruxes: cruxes(out), step };
  }

  /* ── Schlüsselstellen: zusammenhängende Abschnitte im Lawinengelände (steilste Stelle im Spurbereich ≥ 30°).
     Klasse nach Steilheit: 1 = 30–35°, 2 = 35–40°, 3 = ab 40°. Abschnitte < 50 m Abstand werden verbunden. */
  function cruxes(samples) {
    const r0 = G.radiusM[0].m, gap = 50, list = [];
    let cur = null;
    samples.forEach((s, i) => {
      const st = s.gap ? null : s.steep ? s.steep[r0] : s.slope;
      if (st != null && st >= 30) {
        if (cur && s.d - samples[cur.i1].d <= gap) cur.i1 = i;
        else list.push((cur = { i0: i, i1: i }));
      }
    });
    return list.map(({ i0, i1 }) => {
      const part = samples.slice(i0, i1 + 1);
      let maxSteep = 0, elev = null, r = null, sx = 0, sy = 0, region = null;
      for (const s of part) {
        const st = s.steep ? s.steep[r0] : s.slope;
        if (st > maxSteep) maxSteep = st;
        if (s.elev != null) elev = Math.max(elev ?? -Infinity, s.elev);
        if (s.r != null && (r == null || s.r > r)) { r = s.r; region = s.region; }
        if (s.aspect != null) { sx += Math.sin((s.aspect * Math.PI) / 180); sy += Math.cos((s.aspect * Math.PI) / 180); }
      }
      const aspect = sx || sy ? ((Math.atan2(sx, sy) * 180) / Math.PI + 360) % 360 : null;
      const cls = maxSteep >= 40 ? 3 : maxSteep >= 35 ? 2 : 1;
      return { i0, i1, d0: samples[i0].d, d1: samples[i1].d, maxSteep, aspect, elev, r, zone: zoneOf(r), cls, region: region ? region.name : null };
    });
  }

  /* ── Gehzeit ──
     Aufstieg: Zeit für Höhenmeter und für Strecke; grösserer Wert + halber kleinerer (DAV).
     Höhenrauschen des Modells: Auf- und Abstieg erst ab 5 m Änderung zählen (Hysterese).
     eta je Sample: verteilt nach Leistungsaufwand (km + Hm/100). Abfahrt: Anteil der Aufstiegszeit. */
  function time(samples, prefs = CFG.time, { roundTrip = true } = {}) {
    const n = samples.length;
    if (!n) return null;
    let up = 0, down = 0, ref = samples[0].elev;
    const effort = [0];
    for (let i = 1; i < n; i++) {
      const s = samples[i], dd = s.d - samples[i - 1].d;
      let dUp = 0;
      if (s.elev != null && ref != null) {
        const dh = s.elev - ref;
        if (dh >= 5) { up += dh; dUp = dh; ref = s.elev; } else if (dh <= -5) { down -= dh; ref = s.elev; }
      } else if (ref == null) ref = s.elev;
      effort.push(effort[i - 1] + dd / 1000 + dUp / 100);
    }
    const distM = samples[n - 1].d;
    const tV = (up / prefs.upHmH) * 60, tH = (distM / 1000 / prefs.flatKmH) * 60;
    const upMin = Math.max(tV, tH) + Math.min(tV, tH) / 2;
    const downMin = roundTrip ? upMin * prefs.downFactor : 0;
    const E = effort[n - 1] || 1;
    return { distM, upM: up, downM: down, upMin, downMin, totalMin: upMin + downMin, eta: effort.map((e) => (e / E) * upMin) };
  }

  // Für Diagramme: Grenzlinien der GRM bei Gefahrenwert g
  return { levelAt, grm, limits, radiusFor, steepFor, assess, time, zoneOf, sector8, split };
})();
