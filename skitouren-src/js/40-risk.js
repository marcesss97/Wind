/* ══════════════════════════ 40 · Risiko (GRM) und Gehzeit ══════════════════════════
   Grundlage: Grafische Reduktionsmethode, Merkblatt «Achtung Lawinen!» (SLF/KAT 2022).
   Der Risikowert r (0–3) folgt der Skala von Skitourenguru: 0–1 gering, 1–2 erhöht, 2–3 hoch,
   mit r = 1 auf der Grenze grün/orange und r = 2 auf der Grenze orange/rot der GRM-Grafik. rx ist derselbe Wert ohne obere Grenze 3
   (nur durch CFG.grm.index.cap begrenzt); er unterscheidet auch bei Gefahrenstufe 4 steilere von weniger steilen Hängen.
   Für die Route gilt der Risikoindex R (assess.r, Formel bei CFG.grm.index): Ampel grün < 1, orange 1–2, rot > 2.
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
  // Index für die Anzeige: eine Nachkommastelle, ab 10 «10+»
  const rText = (r) => (r == null || !Number.isFinite(r) ? '–' : r >= 10 ? '10+' : U.fmt.num(r, 1));
  const zoneOf = (r) => (r == null ? null : r < CFG.risk[0].max ? 0 : r < CFG.risk[1].max ? 1 : 2);
  // → {zone 0|1|2, r (0–3, geklemmt: Karte, Router), rx (ohne Grenze 3: Index der Route)}
  function grm(steep, g) {
    if (g == null || steep == null) return { zone: null, r: null, rx: null };
    const { lo, hi } = limits(g), w = hi - lo;
    const raw = steep >= hi ? 2 + (steep - hi) / w : steep >= lo ? 1 + (steep - lo) / w : 1 - (lo - steep) / w;
    const rx = U.clamp(raw, 0, G.index.cap);
    return { zone: zoneOf(rx), r: Math.min(rx, 3), rx };
  }
  // Gefahrenwert g (Stufe ± ⅓) → {level, sub 'minus'|'neutral'|'plus'}
  const split = (g) => { const level = Math.round(g), d = g - level; return { level, sub: d < -0.1 ? 'minus' : d > 0.1 ? 'plus' : 'neutral' }; };

  /* ── Route bewerten ──
     samples: aus Terrain.sampleLine; regionAt: (lat, lon) → Region (Bulletin.regionAt) */
  function assess(samples, regionAt) {
    const out = samples.map((s) => {
      if (s.gap) return { ...s, region: null, g: null, inCore: false, problem: null, steepUsed: null, zone: null, r: null, rx: null };
      const region = regionAt(s.lat, s.lon);
      const lv = levelAt(region, s.aspect, s.elev);
      const used = lv.g == null ? null : steepFor(s, lv.g);
      const { zone, r, rx } = grm(used, lv.g);
      return { ...s, region, g: lv.g, inCore: lv.inCore, problem: lv.problem, steepUsed: used, zone, r, rx };
    });
    const step = out.length > 1 ? out[out.length - 1].d / (out.length - 1) : 1;
    // Längenanteile je Zone und Länge im roten Gelände (Strecke bis zum Sample, dem die Zone gehört)
    const share = [0, 0, 0];
    for (let i = 1; i < out.length; i++) { const z = out[i].zone; if (z != null) share[z] += out[i].d - out[i - 1].d; }
    const redM = share[2], tot = share[0] + share[1] + share[2] || 1;
    // Routenindex R = Spitze (Mittel der riskantesten routeWindowM m, nicht zusammenhängend) + Zuschlag je km rotes Gelände (Begründung bei CFG.grm.index)
    const rs = out.map((s) => s.rx).filter((r) => r != null).sort((a, b) => b - a);
    const k = Math.max(1, Math.min(rs.length, Math.round(G.routeWindowM / Math.max(step, 1))));
    const peak = rs.length ? rs.slice(0, k).reduce((a, b) => a + b, 0) / k : null;
    const r = peak == null ? null : peak + (G.index.redPerKm * redM) / 1000;
    return { samples: out, r, rPeak: peak, redM, cls: zoneOf(r), share: share.map((x) => x / tot), cruxes: cruxes(out, step), step };
  }

  /* ── Schlüsselstellen: zusammenhängende Abschnitte im Lawinengelände (steilste Stelle im Spurbereich ≥ 30°).
     Klasse nach Steilheit: 1 = 30–35°, 2 = 35–40°, 3 = ab 40°. Abschnitte < 50 m Abstand werden verbunden.
     Je Stelle: r (= grösster rx der Stelle, ungeklemmt), zone, Länge len (m), Höhe elev (höchster Punkt) und elevMin, steilste Stelle maxSteep,
     mittlere Exposition aspect, Gefahrenwert g (Stufe level/sub) und Lawinenproblem des massgebenden Samples, inCore (Kernbereich), Grenzen lo/hi der GRM dort. */
  function cruxes(samples, step = 25) {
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
      let maxSteep = 0, elev = null, elevMin = null, worst = null, sx = 0, sy = 0;
      for (const s of part) {
        const st = s.steep ? s.steep[r0] : s.slope;
        if (st > maxSteep) maxSteep = st;
        if (s.elev != null) { elev = Math.max(elev ?? -Infinity, s.elev); elevMin = Math.min(elevMin ?? Infinity, s.elev); }
        if (s.rx != null && (!worst || s.rx > worst.rx)) worst = s;
        if (s.aspect != null) { sx += Math.sin((s.aspect * Math.PI) / 180); sy += Math.cos((s.aspect * Math.PI) / 180); }
      }
      const aspect = sx || sy ? ((Math.atan2(sx, sy) * 180) / Math.PI + 360) % 360 : null;
      const cls = maxSteep >= 40 ? 3 : maxSteep >= 35 ? 2 : 1;
      const r = worst ? worst.rx : null, lim = worst && worst.g != null ? limits(worst.g) : null, lv = worst && worst.g != null ? split(worst.g) : null;
      return {
        i0, i1, d0: samples[i0].d, d1: samples[i1].d, len: samples[i1].d - samples[i0].d + step, maxSteep, aspect, elev, elevMin, r, zone: zoneOf(r), cls,
        region: worst && worst.region ? worst.region.name : null, g: worst ? worst.g : null, level: lv ? lv.level : null, sub: lv ? lv.sub : null,
        inCore: !!(worst && worst.inCore), problem: worst && worst.problem ? { type: worst.problem.type, label: worst.problem.label } : null, lo: lim ? lim.lo : null, hi: lim ? lim.hi : null,
      };
    });
  }

  /* Begründung und Empfehlung einer Schlüsselstelle aus ihren Daten (Wörter: CFG.grm.text, advice; keine Empfehlung bei grün).
     why: «38° NO im Kernbereich Triebschnee bei Stufe 3 – rot ab 36°»; short: «38° NO · Triebschnee, Kernbereich»; rec: «Verzicht empfohlen, sonst einzeln begehen». */
  function describe(c) {
    const T = G.text, asp = c.aspect != null ? ' ' + U.fmt.aspect(c.aspect) : '';
    const lvl = c.level ? ` ${T.level} ${c.level}${CFG.subLabel[c.sub] || ''}` : '';
    const prob = c.problem ? `${c.inCore ? T.core : T.outside} ${c.problem.label}${c.level ? ' bei' + lvl : ''}` : `${T.noProblem}${c.level ? ',' + lvl : ''}`;
    const lim = c.zone === 2 && c.hi != null ? ` – ${CFG.labels.zone[2]} ${T.from} ${U.fmt.deg(c.hi)}` : c.zone === 1 && c.lo != null ? ` – ${CFG.labels.zone[1]} ${T.from} ${U.fmt.deg(c.lo)}` : '';
    const adv = c.r == null ? null : G.advice.find((a) => c.r >= a.min);
    // short: eine Zeile (Handy): «38° NO · Triebschnee, Kernbereich» (Rest steht in why)
    const short = `${U.fmt.deg(c.maxSteep)}${asp} · ${c.problem ? `${c.problem.label}, ${c.inCore ? T.coreShort : T.outsideShort}` : T.noProblemShort}`;
    return { why: `${U.fmt.deg(c.maxSteep)}${asp} ${prob}${lim}`, short, rec: adv ? adv.text : '' };
  }

  /* Weicht die andere Linie dieser Schlüsselstelle aus? Nächster Punkt der anderen Linie zur Mitte der Stelle; liegt er mindestens CFG.grm.detourM
     entfernt und ist das Risiko dort (grösster rx ±100 m) um detourGain geringer → {dist, dir (Himmelsrichtung, CFG.labels.dir), rx}, sonst null. */
  function detour(c, samples, other) {
    const mid = samples[(c.i0 + c.i1) >> 1];
    let best = null, bd = Infinity;
    other.forEach((s, i) => { if (s.gap) return; const d = U.geo.dist(mid, s); if (d < bd) { bd = d; best = i; } });
    if (best == null || bd < G.detourM) return null;
    const near = other.slice(Math.max(0, best - 4), best + 5).filter((s) => s.rx != null);
    const rx = near.length ? Math.max(...near.map((s) => s.rx)) : null;
    if (rx == null || c.r == null || c.r - rx < G.detourGain) return null;
    return { dist: bd, dir: CFG.labels.dir[CFG.aspects8.indexOf(sector8(U.geo.bearing(mid, other[best])))], rx };
  }

  /* ── Abschnitte nach Zone: Linie in Läufe gleicher Zone, Läufe kürzer als minM mit dem Nachbarn (nächste Zone, sonst längerer) vereint.
     Lücken (gap) trennen und werden nie vereint. → [{zone|null, i0, i1 (Samples), d0, d1 (m; Grenzen in der Mitte zwischen zwei Samples)}] */
  function sections(samples, minM = 0) {
    const n = samples.length, runs = [];
    for (let i = 0; i < n; i++) {
      const z = samples[i].gap ? null : samples[i].zone ?? null, last = runs[runs.length - 1];
      if (last && last.zone === z) last.i1 = i; else runs.push({ zone: z, i0: i, i1: i });
    }
    const len = (r) => samples[r.i1].d - samples[r.i0].d + (samples[1] ? samples[1].d - samples[0].d : 0);
    for (let guard = 0; guard < n; guard++) {
      let k = -1, small = Infinity;
      runs.forEach((r, j) => { if (r.zone != null && !r.keep && len(r) < minM && runs.length > 1 && len(r) < small) { k = j; small = len(r); } });
      if (k < 0) break;
      const a = runs[k - 1] && runs[k - 1].zone != null ? runs[k - 1] : null, b = runs[k + 1] && runs[k + 1].zone != null ? runs[k + 1] : null, r = runs[k];
      if (!a && !b) { r.keep = true; continue; }   // einzeln zwischen Lücken: bleibt
      const pick = !b ? a : !a ? b : Math.abs(a.zone - r.zone) !== Math.abs(b.zone - r.zone) ? (Math.abs(a.zone - r.zone) < Math.abs(b.zone - r.zone) ? a : b) : len(a) >= len(b) ? a : b;
      pick.i0 = Math.min(pick.i0, r.i0); pick.i1 = Math.max(pick.i1, r.i1);
      runs.splice(k, 1);
      for (let j = 1; j < runs.length; j++) if (runs[j].zone === runs[j - 1].zone && runs[j].zone != null) { runs[j - 1].i1 = runs[j].i1; runs.splice(j, 1); j--; }
    }
    return runs.map((r, j) => ({ zone: r.zone, i0: r.i0, i1: r.i1, d0: j ? (samples[r.i0 - 1].d + samples[r.i0].d) / 2 : 0, d1: j < runs.length - 1 ? (samples[r.i1].d + samples[r.i1 + 1].d) / 2 : samples[n - 1].d }));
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
  return { levelAt, grm, limits, radiusFor, steepFor, assess, time, zoneOf, sector8, split, describe, detour, sections, rText };
})();
