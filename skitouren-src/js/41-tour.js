/* ══════════════════════════ 41 · Tour (Gelände + Bulletin + Risiko + Gehzeit) ══════════════════════════
   Die einzige Stelle, die eine Linie vollständig auswertet. Tourenliste und Planer benutzen beide Tour.analyze. */
const Tour = (() => {
  const STEP = 25;        // Abstand der Auswertepunkte (m)
  const GAP_M = 500;      // längere Sprünge in einer Routenlinie sind Lücken (Varianten, getrennte Teile)

  // Samples innerhalb einer Lücke markieren (kein Gelände, kein Risiko)
  function markGaps(line, samples) {
    const gaps = [];
    let d = 0;
    for (let i = 1; i < line.length; i++) {
      const seg = U.geo.dist(line[i - 1], line[i]);
      if (seg > GAP_M) gaps.push([d, d + seg]);
      d += seg;
    }
    if (gaps.length) for (const s of samples) s.gap = gaps.some(([a, b]) => s.d > a + 1 && s.d < b - 1);
    return gaps.length;
  }

  /* line: [{lat, lon}] · opts: {orient: Start = tiefster Endpunkt, gaps: Sprünge > 500 m als Lücke markieren
     (false für selbst gezeichnete Routen, deren Punkte weit auseinander liegen dürfen), roundTrip: Abfahrt einrechnen, prefs}
     → {line, samples, assess, time, start, summit, gaps (Anzahl Lücken, bei gaps: false immer 0)} */
  async function analyze(line, { orient = true, gaps: markGapsOn = true, roundTrip = true, prefs = CFG.time } = {}) {
    if (!line || line.length < 2) throw new Error('Die Route braucht mindestens zwei Punkte');
    let samples = await Terrain.sampleLine(line, STEP);
    const e0 = samples[0].elev, e1 = samples[samples.length - 1].elev;
    if (orient && e0 != null && e1 != null && e0 > e1 + 30) {
      line = [...line].reverse();
      samples = await Terrain.sampleLine(line, STEP); // Kacheln sind im Cache
    }
    const gaps = markGapsOn ? markGaps(line, samples) : 0;
    await Bulletin.load();
    const assess = Risk.assess(samples, Bulletin.regionAt);
    const time = Risk.time(assess.samples, prefs, { roundTrip });
    const top = assess.samples.reduce((m, s) => (s.elev != null && (m == null || s.elev > m.elev) ? s : m), null);
    return { line, samples: assess.samples, assess, time, start: assess.samples[0], summit: top, gaps };
  }

  return { analyze, STEP };
})();
