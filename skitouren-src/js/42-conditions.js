/* ══════════════════════════ 42 · Verhältnisse (Schneequalität) ══════════════════════════
   Eigene Planungshilfe, keine amtliche Methode: schätzt aus Neuschnee (bis 14 Tage), Wind, Luft- und
   Oberflächentemperatur, Sonne und Exposition, welche Schneeart an einem Ort am gewählten Tag zu erwarten ist.
   Quellen: SLF-Messstationen (gemessen) und Wetterverlauf/-prognose MeteoSchweiz ICON (Wx14). Alle Schwellen
   stehen in CFG.cond und sind dort erklärt. Das Lawinenrisiko bewertet Risk; hier geht es nur um die Schneeart. */
const Conditions = (() => {
  const C = CFG.cond;
  const day = 864e5;
  // Grund mit Art: k = snow · wind · warm · wet · firn · old · thin · aspect · sun · surface · hs; t = Text
  const R = (k, t) => ({ k, t });
  const isSunny = (aspect) => aspect != null && aspect >= C.sunnyFrom && aspect <= C.sunnyTo; // O über S bis W

  /* ── Tagesreihen am Ort: Index 0 = Zieltag, 1 = Vortag … (bis C.days) ──
     Neuschnee: gemessen (SLF, Stationen in der Nähe und ähnlicher Höhe) hat Vorrang vor dem Modell; Zukunft nur Modell.
     Temperaturen aus dem Modell, auf die Zielhöhe umgerechnet (−0.65 °C je 100 m). */
  function series(wx, p, dayOffset) {
    const n = C.days + 1, target = wx ? wx.today + dayOffset : null;
    const out = { snow: new Array(n).fill(null), snowSrc: new Array(n).fill(null), tmax: new Array(n).fill(null), tmin: new Array(n).fill(null),
      wind: new Array(n).fill(null), gust: new Array(n).fill(null), sun: new Array(n).fill(null), wdir: new Array(n).fill(null), wxPts: [], stations: [] };
    // Modell: inverse Distanz der nächsten 2 Orte (höchstens C.wxMaxKm)
    if (wx && target >= 0 && target < wx.days.length) {
      const nb = Wx14.near(wx, p.lat, p.lon, 2).filter((x) => x.d <= C.wxMaxKm * 1000);
      out.wxPts = nb.map((x) => x.p.name);
      { let e = 0, w = 0; for (const { p: q, d } of nb) if (q.ele != null) { const wt = 1 / Math.max(d, 500); e += wt * q.ele; w += wt; } out.wxEle = w ? e / w : null; }
      for (let k = 0; k < n; k++) {
        const i = target - k;
        if (i < 0) break;
        const mix = (key, lapse) => {
          let s = 0, w = 0;
          for (const { p: q, d } of nb) {
            const v = q[key][i];
            if (v == null) continue;
            const wt = 1 / Math.max(d, 500);
            s += wt * (lapse && p.elev != null && q.ele != null ? v - (C.lapse * (p.elev - q.ele)) / 100 : v); w += wt;
          }
          return w ? s / w : null;
        };
        out.snow[k] = mix('snow'); if (out.snow[k] != null) out.snowSrc[k] = 'modell';
        out.tmax[k] = mix('tmax', true); out.tmin[k] = mix('tmin', true);
        out.wind[k] = mix('wind'); out.gust[k] = mix('gust'); out.sun[k] = mix('sun');
        // Windrichtung: Vektormittel (Richtungen dürfen nicht arithmetisch gemittelt werden), gewichtet wie die übrigen Werte
        let vx = 0, vy = 0;
        for (const { p: q, d } of nb) {
          const a = (q.wdir || [])[i];
          if (a == null) continue;
          const wt = 1 / Math.max(d, 500);
          vx += wt * Math.sin(a * U.geo.rad); vy += wt * Math.cos(a * U.geo.rad);
        }
        out.wdir[k] = vx || vy ? Math.round(((Math.atan2(vx, vy) / U.geo.rad) + 360) % 360) % 360 : null;
      }
    }
    // Messung: Stationen im Umkreis und in ähnlicher Höhe; Tageswert = Mittel der Stationen
    const tgtYmd = U.zurichDay(dayOffset);
    const near = Stations.near(p.lat, p.lon, { n: 8, km: C.stationKm })
      .filter((s) => s.daily.length && (p.elev == null || s.ele == null || Math.abs(s.ele - p.elev) <= C.stationDz));
    out.stations = near.slice(0, 4);
    if (near.length) {
      const byDay = new Map();
      for (const s of out.stations) for (const [t, , hn] of s.daily) {
        if (hn == null) continue;
        const k = Math.round((Date.parse(tgtYmd) - Date.parse(U.zurichYmd(t))) / day);
        if (k < 0 || k > C.days) continue;
        const a = byDay.get(k) || byDay.set(k, []).get(k); a.push(hn);
      }
      for (const [k, a] of byDay) { out.snow[k] = a.reduce((x, y) => x + y, 0) / a.length; out.snowSrc[k] = 'messung'; }
    }
    return out;
  }

  // Jetzt gemessen an den nächsten Stationen: Schneehöhe, Luft- und Oberflächentemperatur, Wind (Mittel)
  function nowAt(stations) {
    const avg = (f) => { const v = stations.map(f).filter((x) => x != null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    return { hs: avg((s) => s.last.HS), ta: avg((s) => s.last.TA), tss: avg((s) => s.last.TSS), wind: avg((s) => Stations.windKmh(s)) };
  }

  /* ── Bewertung eines Orts ──
     p = {lat, lon, elev, aspect|null} · opts = {day: 0 heute | 1 morgen, pref: 'pulver'|'firn'|'egal'}
     → {type, label, quality 0–100, score 0–100 (nach Vorliebe), reasons:[{k, t}], data:{…}, src:{…}} */
  function assess(ctx, p, { day: dayOffset = 0, pref = 'egal' } = {}) {
    const s = series(ctx.wx, p, dayOffset);
    const now = dayOffset === 0 ? nowAt(s.stations) : { hs: nowAt(s.stations).hs, ta: null, tss: null, wind: null };
    // Neuschnee: Summen und gewichtete Summe (ältere Tage zählen weniger)
    let eff = 0, sum3 = 0, sum7 = 0, sum14 = 0, last = null;
    s.snow.forEach((v, k) => {
      if (v == null) return;
      eff += v * C.decay ** k;
      if (k < 3) sum3 += v; if (k < 7) sum7 += v; sum14 += v;
      if (last == null && v >= C.snowDay) last = k;
    });
    // Seit dem letzten Schneefall: Wärme, Sonne
    const since = last == null ? C.days : last;
    let warmDays = 0, thaw = 0, freezeThaw = 0, sunH = 0, sunSince = 0;
    for (let k = 0; k <= since; k++) {
      if (s.tmax[k] != null && s.tmax[k] > C.warmT) warmDays++;
      if (s.tmin[k] != null && s.tmin[k] > C.noRefreezeT) thaw++;
      if (k < since) sunSince += s.sun[k] ?? 0;
    }
    // Letzte drei Tage: Frost-Tau-Wechsel mit Sonne (Firn)
    for (let k = 0; k < 3; k++) {
      if (s.tmin[k] != null && s.tmax[k] != null && s.tmin[k] < C.refreezeT && s.tmax[k] > C.firnT && (s.sun[k] ?? 0) >= C.firnSunH) freezeThaw++;
      sunH += s.sun[k] ?? 0;
    }
    /* Wind auf dem Neuschnee: jeder Schneetag j zählt mit seinem Gewicht (Menge × decay^j) und dem stärksten Wind
       an diesem Tag und danach (k ≤ j) – Schnee, der vor oder während eines Sturms fiel, ist verblasen, auch wenn
       später noch etwas dazukam. Modellwind auf der Höhe des Modellorts, mit der Höhe verstärkt (Grate, Gipfel). */
    const W = C.wind;
    const up = p.elev != null && s.wxEle != null ? Math.max(0, p.elev - s.wxEle) : 0;
    const hf = Math.min(W.elevMax, 1 + W.elevPer1000 * up / 1000);
    let gustRun = null, windRun = null, wSum = 0, wHit = 0, gustMax = null, windMax = null, stormDay = null;
    for (let j = 0; j <= C.days; j++) {
      if (s.gust[j] != null && (gustRun == null || s.gust[j] * hf > gustRun)) { gustRun = s.gust[j] * hf; if (gustRun >= W.gustFrom) stormDay = j; }
      if (s.wind[j] != null) windRun = Math.max(windRun ?? 0, s.wind[j] * hf);
      const v = s.snow[j];
      if (v == null || v <= 0) continue;
      const wt = v * C.decay ** j;
      const sev = Math.max(U.clamp(((gustRun ?? 0) - W.gustFrom) / (W.gustFull - W.gustFrom), 0, 1),
        U.clamp(((windRun ?? 0) - W.windFrom) / (W.windFull - W.windFrom), 0, 1));
      wSum += wt; wHit += wt * sev;
      if (sev > 0) { gustMax = Math.max(gustMax ?? 0, gustRun ?? 0); windMax = Math.max(windMax ?? 0, windRun ?? 0); }
    }
    const windSev = wSum ? wHit / wSum : 0;   // 0 = Neuschnee ohne Wind, 1 = ganz verblasen
    const reasons = [];
    const sunny = isSunny(p.aspect), north = p.aspect != null && !sunny;
    const hs = now.hs;
    let type, q;
    if (hs != null && hs < C.thinHs) {
      type = 'wenig'; q = 10; reasons.push(R('thin', `Nur ${Math.round(hs)} cm Schnee an den Stationen`));
    } else if (eff >= C.freshEff) {
      reasons.push(R('snow', `${Math.round(sum3)} cm Neuschnee in 3 Tagen, ${Math.round(sum14)} cm in 14 Tagen`));
      const qFresh = 55 + 45 * (1 - Math.exp(-eff / C.powderEff));   // Pulver ohne Wind: gegen 100, ohne früh zu sättigen
      const when = stormDay === 0 ? 'heute' : stormDay === 1 ? 'gestern' : `vor ${stormDay} Tagen`;
      const gTxt = gustMax != null ? `Böen bis ${Math.round(gustMax / 5) * 5} km/h ${when}` : '';
      if (windSev >= W.typeAt) {
        type = 'wind'; q = qFresh - W.maxPenalty * windSev;
        reasons.push(R('wind', `Starker Wind auf dem Neuschnee (${gTxt}): verblasen, windgepresst, Triebschnee in Mulden und hinter Kreten`));
      } else if (warmDays && (sunny || p.aspect == null || (s.tmax[0] ?? -99) > C.hotT)) {
        type = 'feucht'; q = 35; reasons.push(R('warm', `Seit dem Schneefall ${warmDays} warme${warmDays > 1 ? '' : 'r'} Tag${warmDays > 1 ? 'e' : ''} (über ${C.warmT} °C)${sunny ? ' an sonnigen Hängen' : ''}: feucht oder verharscht`));
      } else {
        type = 'pulver'; q = qFresh;
        if (windSev > 0.05) { q -= W.maxPenalty * windSev; reasons.push(R('wind', `Wind auf dem Neuschnee (${gTxt}): teils verblasen`)); }
        if (north) reasons.push(R('aspect', 'Schattenhang: Pulver hält länger'));
        else if (sunny && sunSince >= C.sunCrustH) { q -= 20; reasons.push(R('sun', `${Math.round(sunSince)} h Sonne seit dem Schneefall: an Sonnenhängen Sonnenharsch möglich`)); }
      }
    } else if (thaw >= 2 || ((s.tmin[0] ?? -99) > C.noRefreezeT && (s.tmax[0] ?? -99) > C.hotT)) {
      type = 'nass'; q = 20; reasons.push(R('wet', 'Keine Abkühlung in der Nacht: Schnee bleibt nass, Nassschnee beachten'));
    } else if (freezeThaw >= 2 && (sunny || p.aspect == null)) {
      type = 'firn'; q = 75; reasons.push(R('firn', `Kalte Nächte und sonnige Tage (${Math.round(sunH)} h Sonne in 3 Tagen): Firn an Sonnenhängen – früh starten`));
    } else {
      type = 'alt'; q = 35; reasons.push(R('old', last == null ? 'Kein nennenswerter Neuschnee in 14 Tagen: Altschnee, oft hart oder Bruchharsch' : `Letzter Schneefall vor ${last} Tagen: Altschnee`));
    }
    // Oberfläche jetzt (gemessen): warm → aufgeweicht; sehr kalt → Pulver erhalten
    if (now.tss != null) {
      if (now.tss > C.wetTss) { if (type === 'pulver') { type = 'feucht'; q = 40; } reasons.push(R('surface', `Schneeoberfläche jetzt ${U.fmt.num(now.tss, 1)} °C: feucht`)); }
      else if (now.tss < C.coldTss && type === 'pulver') reasons.push(R('surface', `Schneeoberfläche ${U.fmt.num(now.tss, 1)} °C: kalt, Pulver bleibt`));
    }
    if (hs != null && hs >= C.thinHs) reasons.push(R('hs', `Schneehöhe ${Math.round(hs)} cm`));
    // Vorliebe: Pulver oder Firn bevorzugt
    const score = pref === 'pulver' ? (type === 'pulver' ? q : q * 0.6) : pref === 'firn' ? (type === 'firn' ? q + 15 : type === 'pulver' ? q * 0.8 : q * 0.6) : q;
    return {
      type, label: C.types[type], quality: Math.round(q), score: Math.round(U.clamp(score, 0, 100)), reasons,
      data: { eff, sum3, sum7, sum14, lastSnowDays: last, gustMax, windMax, windSev, warmDays, freezeThaw, sunH, sunSince, ...now, tmax: s.tmax[0], tmin: s.tmin[0] },
      src: { stations: s.stations.map((x) => x.name), model: s.wxPts, measured: s.snowSrc.some((v) => v === 'messung') },
    };
  }

  /* ── Kennzahlen für die Tourensuche (Parameter) ──
     p = {lat, lon, elev, aspect} · opts = {day} → {hn1, hn3, hn7 (cm), tSnow (°C), tAfter (°C), windAfter (km/h), windDir (°, Herkunft), lastSnow (Tage), src}
     Index 0 = Zieltag, 1 = Vortag …; ohne Daten null. */
  function metrics(ctx, p, { day: dayOffset = 0 } = {}) {
    const s = series(ctx.wx, p, dayOffset);
    const r1 = (v) => Math.round(v * 10) / 10;
    const sumN = (n) => { const v = s.snow.slice(0, n).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0)) : null; };
    let lastSnow = null;
    for (let k = 0; k < s.snow.length; k++) if (s.snow[k] != null && s.snow[k] >= C.snowDay) { lastSnow = k; break; }
    // Temperatur im Schneefall: Tagesmittel der Tage mit ≥ 2 cm (Index 0–6), gewichtet nach Schneemenge
    let tw = 0, tsum = 0;
    for (let k = 0; k < 7; k++) {
      if (s.snow[k] == null || s.snow[k] < 2 || s.tmax[k] == null || s.tmin[k] == null) continue;
      tw += s.snow[k]; tsum += s.snow[k] * (s.tmax[k] + s.tmin[k]) / 2;
    }
    let tAfter = null, windAfter = null, windDir = null;
    if (lastSnow != null) {
      for (let k = Math.max(lastSnow - 1, 0); k >= 0; k--) if (s.tmax[k] != null && (tAfter == null || s.tmax[k] > tAfter)) tAfter = s.tmax[k];
      for (let k = lastSnow; k >= 0; k--) if (s.wind[k] != null && (windAfter == null || s.wind[k] > windAfter)) { windAfter = s.wind[k]; windDir = s.wdir[k]; }
    }
    const kinds = new Set(s.snowSrc.filter(Boolean));
    return {
      hn1: sumN(1), hn3: sumN(3), hn7: sumN(7), lastSnow,
      tSnow: tw ? r1(tsum / tw) : null, tAfter: tAfter == null ? null : r1(tAfter),
      windAfter: windAfter == null ? null : Math.round(windAfter), windDir,
      src: { snow: kinds.size > 1 ? 'gemischt' : kinds.size ? [...kinds][0] : null, wx: s.wxPts },
    };
  }

  /* ── Daten laden (Stationen + Wetterverlauf); Wetterverlauf darf fehlen ── */
  async function context() {
    const [, wx] = await Promise.all([Stations.load(), Wx14.load().catch(() => null)]);
    return { wx };
  }

  // Region: Mittelpunkt auf typischer Tourenhöhe; Schatten- und Sonnenhang getrennt, das bessere zählt
  function forRegion(ctx, region, opts) {
    const c = regionCenter(region);
    const north = assess(ctx, { ...c, elev: C.regionElev, aspect: 0 }, opts), south = assess(ctx, { ...c, elev: C.regionElev, aspect: 180 }, opts);
    const best = north.score >= south.score ? { ...north, side: 'Schattenhänge' } : { ...south, side: 'Sonnenhänge' };
    return { ...best, center: c, other: north.score >= south.score ? south : north };
  }
  function regionCenter(region) {
    let sx = 0, sy = 0, n = 0;
    for (const poly of region.rings) for (const [lon, lat] of poly[0]) { sx += lon; sy += lat; n++; }
    return { lat: sy / n, lon: sx / n };
  }

  // Tour: Gipfelbereich (oberstes Drittel der Höhe) mit dessen Hauptexposition
  function forTour(ctx, analysis, opts) {
    const ss = analysis.samples.filter((x) => x.elev != null);
    if (!ss.length) return null;
    const lo = Math.min(...ss.map((x) => x.elev)), hi = Math.max(...ss.map((x) => x.elev)), cut = hi - (hi - lo) / 3;
    let sx = 0, sy = 0;
    for (const x of ss) if (x.elev >= cut && x.aspect != null && (x.slope ?? 0) >= 10) { sx += Math.sin(x.aspect * U.geo.rad); sy += Math.cos(x.aspect * U.geo.rad); }
    const aspect = sx || sy ? ((Math.atan2(sx, sy) / U.geo.rad) + 360) % 360 : null;
    const top = analysis.summit || ss[ss.length - 1];
    return { ...assess(ctx, { lat: top.lat, lon: top.lon, elev: (hi + cut) / 2, aspect }, opts), aspect };
  }

  return { context, assess, forRegion, forTour, regionCenter, metrics };
})();
