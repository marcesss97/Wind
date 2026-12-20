/* ══════════════════════════ 48 · Einzelhang-Check (Beurteilung der Schlüsselstellen) ══════════════════════════
   Logik ohne DOM. Eine Schlüsselstelle (nummerierte orange/rote Stelle, Timeline.cruxes) wird nach Merkblatt «Achtung Lawinen!» (Einzelhang, RiskCheck) beurteilt:
   Daten der Stelle (facts, nur gelesen), Angaben des Benutzers (answers), Vorschlag (suggest, regelbasiert, mit Gründen) und das gewählte Ergebnis (go | measures | no).
   Speicher (U.store CFG.check.store): {v, tours: {tourKey: {name, at, total, items: {«d0-d1»: {n, d0, d1, lat, lon, elev, plan?, site?}}}}}
   mit plan / site = {at (ms), result, suggest, score, ans, measures: [ids], note}. «Vor Ort» (site) gilt vor «Planung» (plan).
   tourKey: SAC-Route 'sac:<id>', sonst 'ln:<Hash der Linie>' (richtungsunabhängig, auf 5 Nachkommastellen gerundet). Eine Beurteilung gehört zur Stelle, deren Mitte
   höchstens CFG.check.matchM entfernt liegt (so bleibt sie bei neu ausgerichteter oder gerundeter Linie erhalten).
   Ereignis: U.bus 'check:changed' {key}. Konstanten, Fragen und Punkte: CFG.check; Texte der Massnahmen: Merkblatt.measures. */
const Check = (() => {
  const C = CFG.check, M = Merkblatt;
  const ITEMS = C.groups.flatMap((g) => g.items);
  const RES = Object.fromEntries(C.results.map((r) => [r.v, r]));
  const ORDER = C.results.map((r) => r.v);
  const ALARM = M.alarm;

  /* ── Schlüssel ── */
  function hashLine(line) {
    const a = line[0], b = line[line.length - 1];
    const pts = a && b && (a.lat > b.lat || (a.lat === b.lat && a.lon > b.lon)) ? [...line].reverse() : line;
    let h = 2166136261;
    for (const p of pts) {
      const t = `${U.geo.round5(p.lat)},${U.geo.round5(p.lon)};`;
      for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    }
    return `${h.toString(36)}-${line.length}`;
  }
  const tourKey = ({ id, source, line }) => (source === 'sac' && id != null ? `sac:${id}` : `ln:${hashLine(line || [])}`);
  const ckey = (c) => `${Math.round(c.d0)}-${Math.round(c.d1)}`;

  /* ── Speicher ── */
  const read = () => { const v = U.store.get(C.store, null); return v && v.tours && typeof v.tours === 'object' ? v : { v: 1, tours: {} }; };
  function write(db, key) {
    const keys = Object.keys(db.tours);
    if (keys.length > C.maxTours) keys.sort((a, b) => (db.tours[a].at || 0) - (db.tours[b].at || 0)).slice(0, keys.length - C.maxTours).forEach((k) => delete db.tours[k]);
    U.store.set(C.store, db);
    U.bus.emit('check:changed', { key });
  }
  // Schlüssel der gespeicherten Stelle, die zu x gehört (gleicher d0-d1 oder Mitte nah genug), sonst null
  function slot(tour, x) {
    if (!tour) return null;
    const k = ckey(x.c);
    if (tour.items[k]) return k;
    // Die Stellen verschieben sich mit Tag und Bulletin leicht: gleiche Stelle, wenn sich die Abschnitte entlang der Linie mindestens zur Hälfte überdecken
    // und die Mitten nah beieinander liegen (zwei benachbarte Stellen bleiben so getrennt)
    let best = null, bd = C.matchM;
    const len = x.c.d1 - x.c.d0;
    for (const [id, e] of Object.entries(tour.items)) {
      const ov = Math.min(x.c.d1, e.d1) - Math.max(x.c.d0, e.d0), sh = Math.min(len, e.d1 - e.d0);
      if (!(ov >= 0.5 * sh)) continue;
      const d = U.geo.dist(e, x.s);
      if (d <= bd) { bd = d; best = id; }
    }
    return best;
  }
  const entry = (key, x) => { const t = read().tours[key], k = slot(t, x); return k ? t.items[k] : null; };
  const current = (e) => (e ? e.site || e.plan || null : null);
  const result = (key, x) => { const r = current(entry(key, x)); return r ? r.result : null; };
  const label = (v) => (RES[v] ? RES[v].label : '');

  function save(key, name, x, mode, rec, total) {
    const db = read(), t = db.tours[key] || (db.tours[key] = { name, at: 0, total, items: {} });
    const k = slot(t, x) || ckey(x.c), e = t.items[k] || {};
    t.items[k] = { ...e, n: x.n, d0: x.c.d0, d1: x.c.d1, lat: x.s.lat, lon: x.s.lon, elev: x.s.elev ?? null, [mode]: { ...rec, at: Date.now() } };
    t.name = name; t.at = Date.now(); if (total != null) t.total = total;
    write(db, key);
    return t.items[k];
  }
  function remove(key, x, mode) {
    const db = read(), t = db.tours[key], k = slot(t, x);
    if (!k) return;
    delete t.items[k][mode];
    if (!t.items[k].plan && !t.items[k].site) delete t.items[k];
    if (!Object.keys(t.items).length) delete db.tours[key]; else t.at = Date.now();
    write(db, key);
  }
  // Wie viele der Stellen sind beurteilt? cruxes = Timeline.cruxes(an); ohne cruxes: Stand der Speicherung (Meine Touren)
  function progress(key, cruxes) {
    const t = read().tours[key];
    if (!cruxes) return t ? { done: Object.values(t.items).filter((e) => current(e)).length, total: t.total ?? null } : null;
    return { done: cruxes.filter((x) => result(key, x)).length, total: cruxes.length };
  }
  const items = (key) => { const t = read().tours[key]; return t ? t.items : {}; };

  /* ── Daten der Stelle (nur lesen): Gelände, Bulletin, Risiko, Verhältnisse ──
     an: Tour.analyze · x: Timeline.cruxes()[i] · ev: Finder.evaluate (für Neuschnee und Wind) oder null */
  function facts(an, x, ev) {
    const c = x.c, smp = an.samples[x.i] || {}, reg = smp.region && typeof smp.region === 'object' ? smp.region : null;
    const problems = reg ? (reg.problems || []).filter((p) => p.type && p.level && !CFG.grmIgnore.includes(p.type)).map((p) => ({
      type: p.type, label: p.label, level: p.level, sub: p.sub, aspects: p.aspects || [], elevMin: p.elevMin ?? null, elevMax: p.elevMax ?? null,
      core: Risk.levelAt({ ...reg, problems: [p] }, c.aspect, c.elev).inCore,
    })) : [];
    const m = (ev && ev.facts && ev.facts.m) || null;
    return {
      n: x.n, maxSteep: c.maxSteep, aspect: c.aspect, elev: c.elev, elevMin: c.elevMin, len: c.len, zone: c.zone, r: c.r, lo: c.lo, hi: c.hi,
      level: c.level, sub: c.sub, g: c.g, inCore: c.inCore, problem: c.problem, region: reg ? reg.name : c.region, regionLevel: reg ? reg.level : null, problems,
      hn1: m ? m.hn1 : null, hn3: m ? m.hn3 : null, hn7: m ? m.hn7 : null, wind: m ? m.windAfter : null, windDir: m ? m.windDir : null, tSnow: m ? m.tSnow : null,
      hasEv: !!m,
    };
  }
  // Hangneigung entlang der Stelle ±CFG.check.profilePadM → {pts:[{d, slope, elev, inside}], d0, d1} für das kleine Profil
  function profile(an, x) {
    const s = an.samples, c = x.c, pad = C.profilePadM, out = [];
    for (let i = 0; i < s.length; i++) {
      if (s[i].gap || s[i].d < c.d0 - pad || s[i].d > c.d1 + pad) continue;
      const v = s[i].steepUsed != null ? s[i].steepUsed : s[i].steep ? s[i].steep[CFG.grm.radiusM[0].m] : s[i].slope;
      out.push({ d: s[i].d, slope: v, elev: s[i].elev, inside: i >= c.i0 && i <= c.i1 });
    }
    return { pts: out, d0: c.d0, d1: c.d1 };
  }

  /* ── Angaben ── */
  const item = (k) => ITEMS.find((i) => i.k === k);
  const yn = (it) => it.labels || ['Nein', 'Ja'];
  const optOf = (it, v) => (it.type === 'seg' ? it.opts.find((x) => x.v === v) || null : null);
  const answered = (it, a) => (it.type === 'alarm' || it.type === 'multi' ? true : a[it.k] != null);

  /* ── Analyser der Lawinenprobleme: Probleme im Bulletin mit Fragen (CFG.check.analyser), Antworten a.an[type] = [0..3 | null] ── */
  const AN = C.analyser;
  const anProblems = (f) => f.problems.filter((p, i, arr) => AN[p.type] && arr.findIndex((x) => x.type === p.type) === i);
  // Wert je Problem: kleinste Antwort (alle drei Bedingungen nötig), null solange nicht alle beantwortet
  function anValue(a, type) {
    const v = (a.an && a.an[type]) || [];
    return AN[type].every((_, i) => Number.isInteger(v[i])) ? Math.min(...AN[type].map((_, i) => v[i])) : null;
  }

  /* ── Vorschlag nach RiskCheck: Gefahr (0–2) × Konsequenzen (0–2) → Feld der Matrix ──
     → {level, g, k, rows: [{id, kind: 'base'|'fact'|'ans', text, eff, why}], open, hard}
     eff: kurze Wirkung («Gefahr hoch», «Gefahr +1», «Konsequenzen gross», «Hinweis»). Jede Zeile nennt ihren Grund (Merkblatt). */
  function suggest(f, a = {}, mode = 'plan') {
    const rows = [], RC = C.rc, G = RC.g, K = RC.k;
    const veryHigh = f.level != null && f.level >= 5;
    let g = veryHigh ? C.base.veryHigh : f.zone == null ? C.base.unknown : f.zone;
    rows.push({
      id: 'base', kind: 'base', eff: `Gefahr ${G[g]}`,
      text: veryHigh ? `Gefahrenstufe ${f.level}: ${M.levels[5].title}` : f.zone == null ? 'Ausgangslage unbekannt (kein Bulletin oder keine Höhendaten): defensiv angesetzt' : `Ausgangslage Planung (GRM): ${CFG.risk[f.zone].name} (Risiko ${Risk.rText(f.r)})`,
      why: veryHigh ? M.levels[5].rec : f.zone == null ? 'Bei Unsicherheit defensiv entscheiden (Merkblatt)' : f.zone === 0 ? M.zones[0].lead : f.zone === 1 ? 'Erhöhte Gefahr: detaillierte Beurteilung, defensives Verhalten, risikomindernde Massnahmen (Merkblatt GRM)' : 'Hohe Gefahr: Verzicht empfohlen (Merkblatt GRM)',
    });
    const shift = (id, kind, text, d, why) => { const g0 = g; g = Math.max(0, Math.min(2, d === 'max' ? 2 : g + d)); rows.push({ id, kind, text, eff: g === g0 ? `Gefahr bleibt ${G[g]}` : `Gefahr ${d === 'max' ? '' : d > 0 ? '+1 → ' : '−1 → '}${G[g]}`, why }); };
    const F = C.facts;
    const weak = f.problems.find((p) => p.type === F.weak.type && p.core);
    if (weak) rows.push({ id: 'weak', kind: 'fact', text: 'Altschnee im Kernbereich', eff: 'Hinweis', why: F.weak.why });
    if (f.hn3 != null && f.hn3 >= F.newSnow.cm) rows.push({ id: 'newSnow', kind: 'fact', text: `Neuschnee 3 Tage: ${U.fmt.num(f.hn3)} cm`, eff: 'Hinweis', why: F.newSnow.why });
    // Analyser: ungünstigstes Problem
    const probs = anProblems(f), vals = probs.map((p) => ({ p, v: anValue(a, p.type) })).filter((x) => x.v != null);
    if (vals.length) {
      const w = vals.reduce((m, x) => (x.v > m.v ? x : m));
      const txt = `Analyser ${w.p.label}: ${AN.scale[w.v]}${vals.length > 1 ? ` (ungünstigstes von ${vals.length} Problemen)` : ''}`;
      if (w.v === 0) shift('an', 'ans', txt, -1, 'Mindestens eine Bedingung (Schwachschicht, Schneebrett, gleichmässiger Hang) fehlt deutlich: Auslösung unwahrscheinlicher (Merkblatt Analyser)');
      else if (w.v === 3) shift('an', 'ans', txt, 1, 'Schwachschicht, Schneebrett und gleichmässiger Hang treffen zu: Auslösung wahrscheinlich (Merkblatt Analyser)');
      else rows.push({ id: 'an', kind: 'ans', text: txt, eff: 'Gefahr bleibt', why: 'Bedingungen teilweise erfüllt: Einschätzung bestätigt (Merkblatt Analyser)' });
    }
    let alarmed = false;
    const k0 = { v: 0, src: null };
    let hard = null;
    for (const it of ITEMS) {
      if (it.type === 'alarm') {
        for (const al of ALARM) if ((a.alarm || []).includes(al.id)) { alarmed = true; shift(`alarm-${al.id}`, 'ans', al.text, it.g[al.id], it.why); }
        continue;
      }
      if (it.when && a[it.when] !== 'ja') continue;
      const v = a[it.k];
      if (v == null) continue;
      const o = optOf(it, v), hit = it.type === 'yn' ? (it.inverse ? v === 'nein' : v === 'ja') : !!o;
      const txt = it.type === 'yn' ? (it.inverse ? `${it.label}: Nein` : it.label) : o ? `${it.label}: ${o.label}` : it.label;
      if (!hit) continue;
      const src = it.type === 'yn' ? it : o;
      if (it.hard) { hard = it.hard; rows.push({ id: it.k, kind: 'ans', text: txt, eff: 'Verzichten', why: it.why }); continue; }
      if (src.gUp) shift(it.k, 'ans', txt, src.gUp, it.why);
      if (src.gDown) {
        if (mode === 'site' && !alarmed && !(a.alarm || []).length && a.drift !== 'ja') shift(it.k, 'ans', txt, -src.gDown, it.why);
        else rows.push({ id: it.k, kind: 'ans', text: txt, eff: 'Hinweis', why: mode === 'site' ? 'Bei Alarmzeichen oder frischem Triebschnee zählen Spuren nicht (Merkblatt Wahrnehmungsfallen)' : it.why });
      }
      if (src.kc != null && src.kc > 0) rows.push({ id: it.k, kind: 'ans', text: txt, eff: `Konsequenzen ${K[src.kc]}`, why: it.why, kc: src.kc });
      if (src.kc != null && src.kc > k0.v) { k0.v = src.kc; k0.src = txt; }
    }
    if (a.size == null && RC.kOpen > k0.v) { k0.v = RC.kOpen; rows.push({ id: 'kOpen', kind: 'fact', text: 'Hanggrösse noch offen: als mittel angenommen', eff: `Konsequenzen ${K[RC.kOpen]}`, why: 'Das ungünstigste Kriterium ergibt die Beurteilung (Merkblatt RiskCheck)' }); }
    const k = k0.v, level = hard || RC.m[k][g];
    const open = ITEMS.filter((it) => !it.when && !(it.site && mode === 'plan') && !answered(it, a)).map((it) => it.label);
    return { level, g, k, rows, open, hard, score: g * 3 + k };
  }

  /* ── Massnahmen (Texte aus dem Merkblatt) ── */
  const measureText = (m) => (m.src ? M.measures[m.src][m.i] : '');
  const measureList = () => C.measures.map((m) => ({ id: m.id, text: measureText(m) }));
  // vorgeschlagene Massnahmen: Grundsatz (base) und die, deren Bedingung auf die Angaben passt
  const measuresFor = (a) => C.measures.filter((m) => m.base || (m.when && m.when(a))).map((m) => m.id);
  const measureById = (id) => { const m = C.measures.find((x) => x.id === id); return m ? measureText(m) : ''; };

  /* ── Zusammenfassung und GPX ── */
  const modeLabel = (mode) => (C.modes.find((m) => m.v === mode) || {}).label || '';
  function describeRec(rec, mode) {
    if (!rec) return 'Noch nicht beurteilt';
    const when = `${modeLabel(mode)}, ${U.fmt.date(rec.at)} ${U.fmt.time(rec.at)}`;
    const ms = (rec.result === 'measures' ? rec.measures || [] : []).map(measureById).filter(Boolean);
    return `${label(rec.result)} (${when})${ms.length ? `. Massnahmen: ${ms.join('; ')}` : ''}${rec.note ? `. Notiz: ${rec.note}` : ''}`;
  }
  // Wegpunkte für U.gpx: jede nummerierte Stelle mit Daten und Ergebnis (oder «Noch nicht beurteilt») als Beschreibung
  function waypoints(key, cruxes) {
    const t = read().tours[key];
    return cruxes.map((x) => {
      const c = x.c, k = slot(t, x), e = k ? t.items[k] : null, mode = e && e.site ? 'site' : 'plan', rec = current(e);
      const data = `${U.fmt.deg(c.maxSteep)}${c.aspect != null ? ' ' + U.fmt.aspect(c.aspect) : ''}${c.elev != null ? ', ' + U.fmt.m(c.elev) : ''}, ${U.fmt.num(Math.round(c.len / 10) * 10)} m lang, Risiko ${Risk.rText(c.r)} (${CFG.risk[x.zone].name})`;
      return { lat: x.s.lat, lon: x.s.lon, ele: x.s.elev, name: `Schlüsselstelle ${x.n}${rec ? `: ${label(rec.result)}` : ''}`, desc: `${data}\nBeurteilung: ${describeRec(rec, mode)}\n${C.disclaimer}` };
    });
  }

  return { anProblems, anValue, tourKey, hashLine, get: entry, current, result, label, save, remove, progress, items, facts, profile, item, yn, suggest, measureList, measuresFor, measureById, measureText, describeRec, modeLabel, waypoints, ORDER, RES };
})();
