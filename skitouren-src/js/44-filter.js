/* ══════════════════════════ 44 · Filter (Parameter der Tourensuche) ══════════════════════════
   Grenzen (hard: Tour fällt weg) und Vorlieben (weich: Abzug penalty × Erfüllungsgrad an den Bedingungen; Risiko-Vorlieben sortieren nur über die Ampel, Finder.evaluate).
   Alle Zahlen stehen in CFG.filter (Standardwerte, Presets, Abzüge, Klassen). Das Modul hält den Zustand in
   U.store 'filter' = {preset, pref, params: {k: {v, hard}}}, prüft Tourfakten (check) und formuliert Texte.
   Keine Oberfläche, kein DOM. Ladereihenfolge: 44 steht nach 43 (Finder); Finder benutzt Filter nur zur Laufzeit. */
const Filter = (() => {
  const FC = CFG.filter, D = FC.defaults, A8 = CFG.aspects8;
  const KEYS = ['asc', 'upTime', 'travel', 'aspects', 'lee', 'slope', 'newSnow', 'tSnow', 'tAfter', 'wind', 'level', 'risk'];
  const LABELS = { asc: 'Aufstieg', upTime: 'Aufstiegszeit', travel: 'Anreise', aspects: 'Expositionen', lee: 'Leehänge meiden', slope: 'Hangneigung',
    newSnow: 'Neuschnee', tSnow: 'Temperatur im Schneefall', tAfter: 'Wärme seit dem Schneefall', wind: 'Wind seit dem Schneefall', level: 'Gefahrenstufe', risk: 'Risiko der Route' };
  const ZONES = CFG.labels.zone;
  const MODES = { car: 'Auto', pt: 'ÖV' };
  const copy = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const NAMES = Object.fromEntries(Object.keys(FC.penalty).map((k) => [k, true]));

  /* ── Zustand ── */
  const fresh = () => ({ preset: null, pref: D.pref, params: Object.fromEntries(KEYS.map((k) => [k, copy(D[k])])) });
  function normalize(raw) {
    const s = fresh();
    if (raw && typeof raw === 'object') {
      if (raw.preset && FC.presets[raw.preset]) s.preset = raw.preset;
      if (['egal', 'pulver', 'firn'].includes(raw.pref)) s.pref = raw.pref;
      for (const k of KEYS) { const p = raw.params && raw.params[k]; if (p && typeof p === 'object' && 'v' in p) s.params[k] = { v: copy(p.v), hard: !!p.hard }; }
    }
    return s;
  }
  let state = normalize(U.store.get('filter', null));
  function commit() { U.store.set('filter', state); const s = get(); U.bus.emit('filter:changed', s); return s; }
  const get = () => copy(state);

  function set(k, v) {
    if (!NAMES[k]) return get();
    state.params[k] = { v: copy(v), hard: state.params[k].hard };
    state.preset = null;
    return commit();
  }
  function setHard(k, hard) {
    if (!NAMES[k]) return get();
    state.params[k].hard = !!hard;
    state.preset = null;
    return commit();
  }
  // Standardwerte, darüber die Werte des Presets; pref aus dem Preset
  function preset(name) {
    const p = FC.presets[name];
    if (!p) return get();
    state = fresh();
    for (const k of KEYS) if (p[k]) state.params[k] = copy(p[k]);
    state.pref = p.pref || D.pref;
    state.preset = name;
    return commit();
  }
  function reset() { state = fresh(); return commit(); }
  const setPref = (pref) => { if (['egal', 'pulver', 'firn'].includes(pref)) { state.pref = pref; state.preset = null; commit(); } return get(); };

  const differs = (k, st = state) => !same(st.params[k], D[k]);
  const activeCount = () => KEYS.filter((k) => differs(k)).length;

  /* ── Hilfen ── */
  const label = (k) => LABELS[k] || k;
  const slopeIdx = (k) => FC.slopeClasses.findIndex((c) => c.k === k);
  // Hangneigungsklasse (steilste Stelle in °) → 'flach'|'moderat'|'steil'|null
  function slopeClass(maxSteep) {
    if (maxSteep == null || !Number.isFinite(maxSteep)) return null;
    return (FC.slopeClasses.find((c) => maxSteep < c.max) || FC.slopeClasses[FC.slopeClasses.length - 1]).k;
  }
  const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  // Lee: Expositionen gegenüber der Windrichtung (Herkunft) ± leeSpread
  function leeAspects(windDir) {
    if (windDir == null || !Number.isFinite(windDir)) return [];
    const c = (windDir + 180) % 360;
    return A8.filter((a, i) => angDiff(i * 45, c) <= FC.leeSpread);
  }
  const sector = (deg) => Risk.sector8(deg);
  const clamp01 = (x) => U.clamp(x, 0, 1);
  const hm = (v) => `${U.fmt.num(v)} Hm`;
  const dir = (a) => U.fmt.aspect(a);
  const aspectName = (a) => dir(A8.indexOf(a) * 45);
  // Expositionsmenge als Kurztext: Läufe ab 3 Sektoren «N–O», sonst Aufzählung
  function aspectsText(list) {
    if (!list || !list.length || list.length >= 8) return 'alle';
    const on = A8.map((a) => list.includes(a));
    let start = on.findIndex((x, i) => x && !on[(i + 7) % 8]);
    const runs = [];
    for (let n = 0, i = start; n < 8; n++, i = (i + 1) % 8) {
      if (on[i]) { if (n === 0 || !on[(i + 7) % 8]) runs.push([i, i]); else runs[runs.length - 1][1] = i; }
    }
    return runs.map(([a, b]) => { const len = ((b - a + 8) % 8) + 1; return len >= 3 ? `${aspectName(A8[a])}–${aspectName(A8[b])}` : Array.from({ length: len }, (_, j) => aspectName(A8[(a + j) % 8])).join(', '); }).join(', ');
  }
  const minus = (n) => String(n).replace('-', '−');

  // Wert eines Parameters als Text (Einstellungsliste)
  function valueText(k, v) {
    if (v == null) return 'aus';
    switch (k) {
      case 'asc': return v[0] > 0 && v[1] != null ? `${U.fmt.num(v[0])}–${hm(v[1])}` : v[0] > 0 ? `ab ${hm(v[0])}` : `bis ${hm(v[1])}`;
      case 'upTime': return `≤ ${U.fmt.dur(v)}`;
      case 'travel': return `${MODES[v.mode] || v.mode} ≤ ${U.fmt.dur(v.maxMin)}`;
      case 'aspects': return aspectsText(v);
      case 'lee': return v ? 'meiden' : 'egal';
      case 'slope': return v;
      case 'newSnow': return `≥ ${v.min} cm / ${v.days} T`;
      case 'tSnow': case 'tAfter': return `≤ ${minus(v)} °C`;
      case 'wind': return `≤ ${v} km/h`;
      case 'level': return `≤ Stufe ${v}`;
      case 'risk': return `≤ ${ZONES[v] || v}`;
      default: return String(v);
    }
  }
  /* ── Prüfung einer Tour ──
     t = {asc, upMin, travelMin|null, aspect|null, maxSteep|null, level|null, cls|null, m (Conditions.metrics)|null}
     → {ok, factor, misses:[{k, hard, degree, text}], unknown:[k]}. Fehlt ein Wert der Tour: kein Abzug, k in unknown. */
  function check(t, st = get()) {
    const misses = [], unknown = [];
    const m = t.m || null;
    for (const k of KEYS) {
      const p = st.params[k];
      if (!p || p.v == null) continue;
      const v = p.v;
      let d = null, text = '';          // d = Erfüllungsgrad (null = Wert der Tour fehlt)
      switch (k) {
        case 'asc': {
          if (t.asc == null) break;
          const lo = v[0], hi = v[1];
          const gap = hi != null && t.asc > hi ? t.asc - hi : lo != null && t.asc < lo ? lo - t.asc : 0;
          d = gap / 300;
          if (gap) text = t.asc > hi ? `Aufstieg ${hm(t.asc)} über ${U.fmt.num(hi)}` : `Aufstieg ${hm(t.asc)} unter ${U.fmt.num(lo)}`;
          break;
        }
        case 'upTime':
          if (t.upMin == null) break;
          d = (t.upMin - v) / 60;
          text = `Aufstieg ${U.fmt.dur(t.upMin)} statt höchstens ${U.fmt.dur(v)}`;
          break;
        case 'travel':
          if (t.travelMin == null) break;
          d = (t.travelMin - v.maxMin) / 45;
          text = `Anreise ${MODES[v.mode] || v.mode} ${U.fmt.dur(t.travelMin)} statt höchstens ${U.fmt.dur(v.maxMin)}`;
          break;
        case 'aspects': {
          if (t.aspect == null || !v.length) break;
          const i = A8.indexOf(sector(t.aspect));
          d = v.includes(A8[i]) ? 0 : v.includes(A8[(i + 1) % 8]) || v.includes(A8[(i + 7) % 8]) ? 0.5 : 1;
          if (d) text = `Exposition ${dir(t.aspect)} ausserhalb ${aspectsText(v)}`;
          break;
        }
        case 'slope': {
          if (t.maxSteep == null) break;
          const ct = slopeClass(t.maxSteep);
          d = Math.abs(slopeIdx(v) - slopeIdx(ct)) / 2;
          if (d) text = `Hang ${ct} (${U.fmt.deg(t.maxSteep)}) statt ${v}`;
          break;
        }
        case 'newSnow': {
          const hn = m && m[`hn${v.days}`];
          if (hn == null) break;
          d = (v.min - hn) / Math.max(v.min, 1);
          text = `Neuschnee ${hn} cm in ${v.days} T statt ≥ ${v.min}`;
          break;
        }
        case 'tSnow':
          if (!m || m.tSnow == null) break;
          d = (m.tSnow - v) / 3;
          text = `Schneefall bei ${minus(U.fmt.num(m.tSnow, 1))} °C (über ${minus(v)})`;
          break;
        case 'tAfter':
          if (!m || m.tAfter == null) break;
          d = (m.tAfter - v) / 3;
          text = `Seit Schneefall bis ${minus(U.fmt.num(m.tAfter, 1))} °C (über ${minus(v)})`;
          break;
        case 'wind':
          if (!m || m.windAfter == null) break;
          d = (m.windAfter - v) / 20;
          text = `Wind ${m.windAfter} km/h seit Schneefall (über ${v})`;
          break;
        case 'lee':
          if (!v) break;
          if (!m || m.windAfter == null || t.aspect == null || (m.windAfter >= FC.leeWind && m.windDir == null)) break;
          d = m.windAfter >= FC.leeWind && leeAspects(m.windDir).includes(sector(t.aspect)) ? 1 : 0;
          if (d) text = `Leehang bei ${dir(m.windDir)}-Wind ${m.windAfter} km/h`;
          break;
        case 'level':
          if (t.level == null) break;
          d = t.level > v ? 1 : 0;
          text = `Gefahrenstufe ${t.level} über ${v}`;
          break;
        case 'risk':
          if (t.cls == null) break;
          d = t.cls > v ? 1 : 0;
          text = `Risiko ${t.R != null ? U.fmt.num(t.R, 1) + ' ' : ''}(${ZONES[t.cls]}) über ${ZONES[v]}`;
          break;
      }
      if (d == null) { unknown.push(k); continue; }
      d = clamp01(d);
      if (d > 0) misses.push({ k, hard: !!p.hard, degree: d, text });
    }
    const ok = !misses.some((x) => x.hard);
    const factor = misses.filter((x) => !x.hard).reduce((f, x) => f * (1 - FC.penalty[x.k] * x.degree), 1);
    return { ok, factor, misses, unknown };
  }

  return { get, set, setHard, setPref, preset, reset, activeCount, label, valueText, check, keys: KEYS };
})();
