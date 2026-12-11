/* ══════════════════════════ 63 · Panel «Vor Ort» ══════════════════════════
   Beurteilung im Gelände: Einzelhang nach GRM (Merkblatt «Achtung Lawinen!»), Alarmzeichen,
   3×3-Filter (pro Tag gespeichert), Verhalten und Massnahmen. Inhalte: Merkblatt; Rechnen: Risk; Gelände: Terrain.
   Das Panel ist ein Hilfsmittel für die eigene Beurteilung, es ersetzt sie nicht. */
const PanelVorOrt = (() => {
  const M = Merkblatt, esc = U.esc;
  const SUB_D = { minus: -1 / 3, neutral: 0, plus: 1 / 3 };
  const LEVELS = [1, 2, 3, 4];           // GRM kennt Stufen 1–4; Stufe 5 (sehr gross): Verzicht
  const SLOPE_MIN = 20, SLOPE_MAX = 55;
  const ROWS = M.filter.rows, COLS = M.filter.cols, N_CELLS = ROWS.length * COLS.length;

  let root = null, visible = false, dirty = true, seq = 0, raf = 0;
  /* st.ov = Korrekturen von Hand (fehlt ein Schlüssel, gilt der Wert aus Karte/Bulletin):
     slope (°), aspect (° in 45er-Schritten), elev (m), lvl {level, sub} */
  const st = { pt: null, terrain: null, region: null, busy: false, terrErr: '', bulErr: '', ov: {} };

  /* ── Tagesprotokoll (Alarmzeichen, 3×3): pro Tag, nur auf diesem Gerät ── */
  const freshLog = () => ({ day: U.zurichDay(), alarm: [], cells: {} });
  const readLog = () => { const s = U.store.get('vorort', null); return s && s.day === U.zurichDay() && Array.isArray(s.alarm) ? s : freshLog(); };
  let log = freshLog();
  const saveLog = () => U.store.set('vorort', log);

  /* ── Hilfen ── */
  const q = (k) => U.$(`[data-s="${k}"]`, root);
  const fmtSlope = (v) => `${U.fmt.num(v, Number.isInteger(v) ? 0 : 1)}°`;
  const aspectName = (deg) => CFG.aspectDe[Risk.sector8(deg)];
  const aspectIdx = (deg) => CFG.aspects8.indexOf(Risk.sector8(deg));

  /* ── Rechnen: aus Karte/Bulletin und Korrekturen den Hang bewerten ── */
  function calc() {
    const t = st.terrain, ov = st.ov;
    const aspect = ov.aspect ?? t?.aspect ?? null;
    const elev = ov.elev ?? t?.elev ?? null;
    const lv = ov.lvl ? { g: ov.lvl.level + SUB_D[ov.lvl.sub], inCore: null, problem: null } : Risk.levelAt(st.region, aspect, elev);
    const g = lv.g;
    const autoSlope = t ? (g == null ? t.slope : Risk.steepFor(t, g)) : null;
    const slope = ov.slope ?? autoSlope;
    const veryHigh = g != null && g > 4.5;
    let zone = null, r = null;
    if (g != null && slope != null) { if (veryHigh) { zone = 2; r = 3; } else ({ zone, r } = Risk.grm(slope, g)); }
    const area = g == null || veryHigh ? null : CFG.grm.radiusM.findIndex((x) => x.m === Risk.radiusFor(g));
    return { aspect, elev, lv, g, lvl: g == null ? null : Risk.split(g), autoSlope, slope, veryHigh, zone, r, area, limits: g == null || veryHigh ? null : Risk.limits(g) };
  }

  /* ── Hinweis bei Alarmzeichen / Anzeichen steigender Gefahr ── */
  function warnHtml() {
    const a = M.alarm.filter((x) => log.alarm.includes(x.id)), r = M.rises.filter((x) => log.alarm.includes(x.id));
    if (!a.length && !r.length) return '';
    const seen = `<p>Festgestellt: ${[...a, ...r].map((x) => esc(x.text)).join('; ')}.</p>`;
    if (a.length) {
      return Blocks.callout('err', 'Alarmzeichen: Die Beurteilung nach GRM reicht nicht mehr aus',
        `${seen}<p>Die GRM ist nur eine grobe Beurteilung der Auslösewahrscheinlichkeit. «Tiefe Gefahr» gilt nach Merkblatt nur, wenn keine speziellen Gefahrenzeichen vorliegen. Lokale Lawinengefahr jetzt detailliert beurteilen und defensiv entscheiden. Bei Unsicherheit: Verzicht.</p>`);
    }
    return Blocks.callout('warn', 'Anzeichen für steigende Lawinengefahr',
      `${seen}<p>Diese Beobachtungen weisen auf einen Anstieg der Lawinengefahr hin. Die Stufe aus dem Bulletin und damit die GRM reichen dann nicht mehr aus: laufend neu beurteilen (Wetter, Schnee, Gelände, Mensch, Zeitplan).</p>`);
  }

  /* ── Darstellung: Hang (Gelände, Bulletin) ── */
  function bulletinHtml(c) {
    const reg = st.region;
    if (st.bulErr) return Blocks.callout('warn', 'Bulletin nicht verfügbar', `<p>${esc(st.bulErr)} Gefahrenstufe unten von Hand wählen.</p>`);
    if (!reg) return Blocks.callout('info', 'Kein Bulletin', '<p>Für diesen Ort gibt es kein Lawinenbulletin. Gefahrenstufe unten von Hand wählen.</p>');
    if (!reg.level) return Blocks.callout('info', 'Keine Gefahrenstufe', `<p>Für die Region ${esc(reg.name)} ist keine Gefahrenstufe angegeben. Stufe unten von Hand wählen.</p>`);
    const lv = (level, sub) => `<span class="vo-lv lv-${level}">${Icons.danger(level, sub)}</span>`;
    let h = `<div class="vo-line">${lv(reg.level, reg.sub)}<div class="grow"><div class="b">Bulletin: ${esc(Icons.levelLabel(reg.level, reg.sub))}</div><div class="card-sub">${esc(reg.name)}</div></div></div>`;
    if (c.lvl && c.lvl.level >= 1 && c.lvl.level <= 5) {
      const manual = !!st.ov.lvl, p = c.lv.problem;
      let why;
      if (manual) why = 'Von Hand gewählt (siehe unten).';
      else if (!p) why = 'Das Bulletin nennt kein Lawinenproblem mit Kernzone, das die GRM beurteilt (Gleitschnee gehört nicht dazu). Dieses Tool setzt dann eine Stufe tiefer an.';
      else {
        const one = { ...reg, problems: [p] };
        const name = `«${esc(p.label)}»`;
        if (c.lv.inCore) why = `Der Hang liegt in der Kernzone des Problems ${name}: Die Stufe des Problems gilt.`;
        else {
          const parts = [];
          if (!Risk.levelAt(one, c.aspect, null).inCore) parts.push(`Exposition ${esc(aspectName(c.aspect))} liegt nicht in ${esc(p.aspects.map((k) => CFG.aspectDe[k]).join(', '))}`);
          if (!Risk.levelAt(one, null, c.elev).inCore) parts.push(`Höhe ${esc(U.fmt.m(c.elev))} liegt nicht ${esc(U.fmt.elevRange(p.elevMin, p.elevMax))}`);
          why = `Ausserhalb der Kernzone des Problems ${name} (${parts.join(', ')}): nächst tiefere Stufe (günstige Hanglage, Merkblatt).`;
        }
        if (c.aspect == null && p.aspects.length) why += ' Exposition unbestimmt: Kernzone vorsichtig angenommen.';
      }
      h += `<div class="vo-line">${lv(Math.min(5, c.lvl.level), c.lvl.sub)}<div class="grow"><div class="b">Am Hang: ${esc(Icons.levelLabel(c.lvl.level, c.lvl.sub))}</div><div class="card-sub">${why}</div></div></div>`;
      const g = c.lv.problem && M.problems[c.lv.problem.type];
      if (g && !manual) h += `<div class="row-wrap"><span class="badge ${g.grm.tone}">GRM bei ${esc(c.lv.problem.label)}: ${esc(g.grm.text)}</span></div>`;
    }
    return h;
  }
  function hangHtml(c) {
    if (st.busy) return Blocks.skel(4);
    const p = st.pt;
    if (!p) return Blocks.empty('Noch kein Hang gewählt. «Mein Standort» wählen oder einen Punkt auf der Karte setzen. Die Werte lassen sich unten auch von Hand eingeben.');
    const t = st.terrain;
    const meta = Blocks.meta;
    let h = `<div class="coord">${U.fmt.num(p.lat, 4)}° N, ${U.fmt.num(p.lon, 4)}° O</div>`;
    if (st.terrErr) h += Blocks.callout('warn', 'Geländedaten nicht verfügbar', `<p>${esc(st.terrErr)} Neigung, Exposition und Höhe unten von Hand eingeben.</p>${Blocks.retryBtn}`);
    else if (t) {
      const rad = c.g == null ? null : Risk.radiusFor(c.g);
      h += `<div class="meta">${meta('Höhe', U.fmt.m(t.elev))}${meta('Exposition', t.aspect == null ? 'unbestimmt' : `${aspectName(t.aspect)} (${U.fmt.deg(t.aspect)})`)}${meta('Neigung am Punkt', U.fmt.deg(t.slope))}${c.autoSlope != null && rad ? meta(`Steilste Stelle (${rad} m)`, fmtSlope(c.autoSlope)) : ''}</div>`;
    }
    return h + bulletinHtml(c);
  }

  /* ── Darstellung: Ergebnis ── */
  function resultHtml(c) {
    const missing = [c.g == null && 'Gefahrenstufe', c.slope == null && 'Neigung'].filter(Boolean);
    if (missing.length) {
      return `<div class="card">${Blocks.empty(`Für das Ergebnis fehlt noch: ${missing.join(' und ')}. ${c.g == null ? 'Die Gefahrenstufe kommt aus dem Bulletin oder wird unten gewählt.' : 'Die Neigung kommt aus der Karte oder wird unten eingestellt.'}`)}</div>`;
    }
    const warned = log.alarm.length > 0, zn = M.zones[c.zone];
    let lead = zn.lead;
    if (c.veryHigh) lead = M.levels[5].rec;
    else if (warned && c.zone === 0) lead = 'Gilt nur, wenn keine speziellen Gefahrenzeichen vorliegen. Hier wurden welche angekreuzt.';
    const row = (l, v) => `<tr><td class="muted">${l}</td><td class="num b">${v}</td></tr>`;
    let rows = row('Gefahrenstufe am Hang', esc(Icons.levelLabel(c.lvl.level, c.lvl.sub)) + (st.ov.lvl ? ' (von Hand)' : ''));
    rows += row('Massgebende Neigung', fmtSlope(c.slope));
    if (c.limits) rows += row('Grenzen bei dieser Stufe', `grün bis ${U.fmt.num(c.limits.lo, 1)}°, rot ab ${U.fmt.num(c.limits.hi, 1)}°`);
    if (c.area != null) rows += row('Massgebender Hangbereich', esc(M.areas[c.area].text));
    if (!c.veryHigh) rows += row('Risikowert (0–3)', U.fmt.num(c.r, 1));
    return `<div class="vo-result z-${c.zone}" role="status" aria-live="polite">
      <div class="vo-head"><div class="vo-kicker">Ergebnis nach GRM</div><div class="vo-zone">${esc(c.veryHigh ? 'Sehr gross: Verzicht' : zn.name)}</div></div>
      <div class="vo-body">
        ${warnHtml()}
        <div class="vo-lead">${esc(lead)}</div>
        ${zn.points.length && !c.veryHigh ? Blocks.bullets(zn.points) : ''}
        <table class="tbl vo-facts"><tbody>${rows}</tbody></table>
        <div class="card-sub">Die GRM beurteilt die Gefahr (Auslösewahrscheinlichkeit), nicht das Risiko. Konsequenzen (Hang über und unter mir, Geländefalle, mehrere Personen) gesondert beurteilen, siehe <a href="#wissen">Wissen</a>. Grenzen aus der Merkblatt-Grafik abgelesen (±0.5°).</div>
      </div></div>`;
  }

  function areasHtml(c) {
    const rows = M.areas.map((a, i) => `<tr${c.area === i ? ' class="on" aria-current="true"' : ''}><td>${esc(a.levels)}</td><td>${esc(a.text)}</td></tr>`).join('');
    return `<table class="tbl vo-areas"><thead><tr><th>Gefahrenstufe</th><th>Massgebender Hangbereich</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="card-sub">${esc(M.grm.rules[4])}</div>`;
  }
  function drawChart(c) {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => Charts.grm(q('chart'), c.g != null && c.slope != null ? [{ g: c.g, steep: c.slope, label: 'Hang' }] : []));
  }

  /* ── Eingabefelder (einmal gebaut, dann nur synchronisiert) ── */
  const setNote = (k, key, auto, edited) => { q(k).innerHTML = `${edited ? '<span class="badge info">korrigiert</span> ' : ''}${auto}${edited ? ` <button class="btn btn-link" type="button" data-reset="${key}">Zurücksetzen</button>` : ''}`; };
  function syncInputs(c) {
    const t = st.terrain, ov = st.ov;
    // Neigung
    const sl = U.$('#vo-slope', root);
    sl.value = c.slope == null ? 35 : U.clamp(Math.round(c.slope), SLOPE_MIN, SLOPE_MAX);
    q('slopeV').textContent = c.slope == null ? 'bitte einstellen' : fmtSlope(c.slope);
    const rad = c.g == null ? null : Risk.radiusFor(c.g);
    setNote('slopeNote', 'slope', c.autoSlope != null ? `Vorgabe aus Gelände: ${fmtSlope(c.autoSlope)} (steilste Stelle im Umkreis ${rad ?? '–'} m)` : 'Keine Geländedaten: von Hand einstellen.', ov.slope != null);
    // Exposition
    const idx = c.aspect == null ? -1 : aspectIdx(c.aspect);
    U.$$('.rose-sector', root).forEach((el, i) => { el.classList.toggle('on', i === idx); el.setAttribute('aria-checked', i === idx); el.tabIndex = i === (idx < 0 ? 0 : idx) ? 0 : -1; });
    U.$$('.rose-label', root).forEach((el, i) => el.classList.toggle('on', i * 2 === idx));
    q('aspV').textContent = idx < 0 ? 'unbestimmt' : `${aspectName(c.aspect)}`;
    setNote('aspNote', 'aspect', t?.aspect != null ? `Vorgabe aus Gelände: ${aspectName(t.aspect)}` : t ? 'Gelände flacher als 0.5°: Exposition unbestimmt, bitte wählen.' : 'Himmelsrichtung, in die der Hang abfällt.', ov.aspect != null);
    // Höhe
    const el = U.$('#vo-elev', root);
    if (document.activeElement !== el) el.value = c.elev == null ? '' : Math.round(c.elev);
    setNote('elevNote', 'elev', t?.elev != null ? `Vorgabe aus Höhenmodell: ${U.fmt.m(t.elev)}` : 'Höhe über Meer, für die Kernzone des Bulletins.', ov.elev != null);
    // Gefahrenstufe
    const l = c.lvl;
    U.$$('[data-lvl]', root).forEach((b) => b.setAttribute('aria-checked', !!l && +b.dataset.lvl === l.level));
    U.$$('[data-sub]', root).forEach((b) => { b.setAttribute('aria-checked', !!l && b.dataset.sub === l.sub); b.disabled = !l || l.level > 4; });
    const auto = !ov.lvl && c.g != null;
    setNote('lvlNote', 'lvl', ov.lvl ? 'Von Hand gewählt. Ausserhalb der im Bulletin genannten Expositionen und Höhenlagen gilt in der Regel die nächst tiefere Stufe (Merkblatt).' : auto ? 'Vorgabe aus Bulletin, Exposition und Höhe (Kernzone des Lawinenproblems).' : 'Ohne Bulletin: Stufe von Hand wählen.', !!ov.lvl);
  }

  /* ── Gesamtaktualisierung ── */
  function update() {
    const c = calc();
    q('hang').innerHTML = hangHtml(c);
    q('result').innerHTML = resultHtml(c);
    q('areas').innerHTML = areasHtml(c);
    q('alarmWarn').innerHTML = warnHtml();
    syncInputs(c);
    drawChart(c);
    Icons.hydrate(root);
  }

  async function load(keep = false) {
    dirty = false;
    const my = ++seq, p = st.pt;
    if (!keep) st.ov = {};
    st.terrain = null; st.region = null; st.terrErr = st.bulErr = '';
    if (!p) { st.busy = false; update(); return; }
    st.busy = true; update();
    const [t, b] = await Promise.allSettled([Terrain.at(p.lat, p.lon), Bulletin.load()]);
    if (my !== seq) return;
    st.busy = false;
    if (t.status === 'fulfilled' && t.value.elev != null) st.terrain = t.value;
    else st.terrErr = t.status === 'fulfilled' ? 'Für diesen Punkt liegen keine Höhendaten vor.' : t.reason?.message || 'Unbekannter Fehler.';
    if (b.status === 'fulfilled') st.region = Bulletin.regionAt(p.lat, p.lon); else st.bulErr = b.reason?.message || 'Unbekannter Fehler.';
    update();
  }

  /* ── 3×3-Filter ── */
  const cellKey = (r, c) => `${r}-${c}`;
  function filterHtml() {
    const row = (r, i) => {
      const cells = COLS.map((name, c) => `<div class="vo-cell">
        <label class="vo-opt"><input type="checkbox" data-cell="${cellKey(i, c)}"><span class="b">${esc(name)}</span></label>
        ${Blocks.bullets(r.cells[c], { cls: 'vo-q' })}
        <textarea class="input vo-note" rows="2" data-note="${cellKey(i, c)}" placeholder="Notiz" aria-label="Notiz: ${esc(name)}, ${esc(r.name)}"></textarea></div>`).join('');
      const ask = r.ask ? Blocks.bullets(r.ask, { cls: 'vo-q' }) : '';
      return Blocks.fold(`${i + 1} · ${r.name}`, `<div class="card-sub">${esc(r.goal)}</div>${ask}${cells}${Blocks.callout('info', 'Entscheid', `<p>${esc(r.decision)}</p>`, 'route')}`,
        { open: i === 1, sub: r.decision.replace(/ \(.*/, ''), aux: `<span class="badge" data-rowbadge="${i}">0/${COLS.length}</span>` });
    };
    return `<div class="card stack-sm">
        <div class="row"><b class="grow" data-s="prog" aria-live="polite">0 von ${N_CELLS} geklärt</b><button class="btn btn-link" type="button" data-act="reset-filter">Zurücksetzen</button></div>
        <div class="vo-bar" role="presentation"><i data-s="bar"></i></div>
        <div class="card-sub">Haken = Feld geklärt. Haken und Notizen bleiben für heute auf diesem Gerät gespeichert. ${esc(M.filter.merke)}</div>
      </div>${ROWS.map(row).join('')}<div class="card-sub">${esc(M.filter.reflection)}</div>`;
  }
  function syncLog() {
    U.$$('[data-cell]', root).forEach((i) => { i.checked = !!log.cells[i.dataset.cell]?.ok; });
    U.$$('[data-note]', root).forEach((i) => { if (document.activeElement !== i) i.value = log.cells[i.dataset.note]?.note || ''; });
    U.$$('[data-alarm]', root).forEach((i) => { i.checked = log.alarm.includes(i.dataset.alarm); });
    let n = 0;
    ROWS.forEach((r, ri) => {
      const k = COLS.filter((_, c) => log.cells[cellKey(ri, c)]?.ok).length;
      n += k;
      const b = U.$(`[data-rowbadge="${ri}"]`, root);
      b.textContent = `${k}/${COLS.length}`;
      b.className = 'badge' + (k === COLS.length ? ' ok' : '');
    });
    q('prog').textContent = `${n} von ${N_CELLS} geklärt`;
    q('bar').style.width = `${(n / N_CELLS) * 100}%`;
    const na = log.alarm.length;
    const ab = q('alarmCount');
    ab.textContent = na ? `${na} angekreuzt` : 'keines';
    ab.className = 'badge' + (log.alarm.some((id) => M.alarm.some((a) => a.id === id)) ? ' err' : na ? ' warn' : '');
  }
  const cell = (k) => (log.cells[k] = log.cells[k] || { ok: false, note: '' });

  /* ── Aufbau ── */
  const checks = (list, cls) => `<ul class="list">${list.map((a) => `<li><label class="vo-opt ${cls}"><input type="checkbox" data-alarm="${a.id}"><span>${esc(a.text)}</span></label></li>`).join('')}</ul>`;
  function layout() {
    const sub = (id, label, inner) => `<div class="field"><div class="field-label" id="${id}">${label}</div>${inner}</div>`;
    const lvlBtns = LEVELS.map((l) => `<button type="button" role="radio" aria-checked="false" data-lvl="${l}">${esc(CFG.levels[l].name)}</button>`).join('');
    const subBtns = Object.keys(SUB_D).map((k) => `<button type="button" role="radio" aria-checked="false" data-sub="${k}" aria-label="${{ minus: 'untere', neutral: 'mittlere', plus: 'obere' }[k]} Unterstufe">${CFG.subLabel[k]}</button>`).join('');
    const m = M.measures, ac = M.accident;
    return `
      <div class="stack-sm"><h2 class="panel-title">Vor Ort</h2><div class="coord">Beurteilung im Gelände nach dem Merkblatt «Achtung Lawinen!». Ersetzt die eigene Beurteilung nicht.</div></div>
      <div data-s="ctx" hidden></div>

      <h3 class="section-title">Einzelhang</h3>
      <div class="card stack">
        <div class="vo-pick"><button class="btn btn-primary btn-lg" type="button" data-act="locate"><span class="ic" data-icon="locate"></span>Mein Standort</button><div class="card-sub">oder Punkt auf der Karte antippen</div></div>
        <div class="stack-sm" data-s="hang"></div>
      </div>
      <div data-s="result"></div>

      <div class="card stack">
        <div><div class="card-title">Werte anpassen</div><div class="card-sub">Vorgaben stammen aus Karte und Bulletin. Korrigieren, wenn der Hang vor Ort anders aussieht.</div></div>
        <div class="field slider">
          <div class="slider-head"><label class="field-label" for="vo-slope">Neigung der steilsten Stelle (ca. 20 m × 20 m)</label><span class="v" data-s="slopeV"></span></div>
          <input type="range" id="vo-slope" min="${SLOPE_MIN}" max="${SLOPE_MAX}" step="1" value="35">
          <div class="vo-hint" data-s="slopeNote"></div>
        </div>
        ${sub('vo-asp', 'Exposition (Hang fällt ab nach …)', `<div class="vo-aspect"><div data-s="rose" class="vo-rose"></div><div class="grow"><div class="t-h3 b" data-s="aspV"></div><div class="vo-hint" data-s="aspNote"></div></div></div>`)}
        <div class="field"><label class="field-label" for="vo-elev">Höhe (m ü. M.)</label><input class="input" id="vo-elev" type="number" inputmode="numeric" min="0" max="5000" step="10"><div class="vo-hint" data-s="elevNote"></div></div>
        ${sub('vo-lvl', 'Gefahrenstufe am Hang', `<div class="seg vo-seg" role="radiogroup" aria-labelledby="vo-lvl">${lvlBtns}</div><div class="seg vo-seg" role="radiogroup" aria-label="Unterstufe">${subBtns}</div><div class="vo-hint" data-s="lvlNote"></div>`)}
      </div>

      <div class="card stack-sm">
        <div class="card-title">GRM-Grafik</div>
        <div class="card-sub">Der Hang als Punkt in der Grafischen Reduktionsmethode.</div>
        <div data-s="chart"></div>
        <div data-s="areas"></div>
      </div>

      <h3 class="section-title">Alarmzeichen</h3>
      <div class="card stack-sm">
        <div class="row"><div class="card-title grow">Alarmzeichen</div><span class="badge" data-s="alarmCount">keines</span></div>
        <div class="card-sub">Beobachtet? Ankreuzen. Sofort sichtbar in der Beurteilung.</div>
        ${checks(M.alarm, 'alarm')}
        <div class="card-title">Einfache Beobachtungen, die auf einen Anstieg der Lawinengefahr hinweisen</div>
        ${checks(M.rises, '')}
        <div data-s="alarmWarn"></div>
        ${Blocks.bullets(M.observe, { cls: 'vo-q' })}
        <button class="btn btn-outlined btn-sm" type="button" data-act="reset-alarm">Alle abwählen</button>
      </div>

      <h3 class="section-title">3×3-Filter</h3>
      ${filterHtml()}

      <h3 class="section-title">Verhalten und Massnahmen</h3>
      ${Blocks.fold('Generelle Massnahmen', Blocks.bullets(m.general) + Blocks.callout('info', '', `<p>${esc(m.danger)}</p>`), { open: true })}
      ${Blocks.fold('Wirkungsvolle Massnahmen', Blocks.bullets(m.effective) + `<div class="card-sub">${esc(m.effectiveNote)}</div>`)}
      ${Blocks.fold('Ausrüstung', Blocks.bullets(m.gear, { title: 'Notfallausrüstung' }) + `<div class="card-sub">${esc(m.gearNote)}</div>` + Blocks.bullets(m.gearMore, { title: 'Weitere wichtige Ausrüstung' }))}
      ${Blocks.fold('Lawinenunfall', Blocks.callout('err', 'Kameradenrettung hat höchste Priorität', `<p>${esc(ac.lead)}</p>`)
        + `<table class="tbl vo-facts"><tbody>${ac.alarm.map(([a, b]) => `<tr><td class="muted">${esc(a)}</td><td class="num b">${esc(b)}</td></tr>`).join('')}</tbody></table><div class="card-sub">${esc(ac.alarmNote)}</div>`
        + ac.groups.map((g) => Blocks.bullets(g.items, { title: g.name })).join('') + Blocks.bullets(ac.report, { title: 'Unfallmeldung (die 6 W)' }))}
      <div class="card-sub">Quelle: ${esc(M.source)}</div>`;
  }

  function wire() {
    // Expositionsrose: Sektoren des Icons anklickbar machen (Radiogruppe)
    const rose = q('rose');
    rose.innerHTML = Icons.rose([], 144);
    const svg = U.$('svg', rose), sectors = U.$$('.rose-sector', rose);
    svg.setAttribute('role', 'radiogroup'); svg.setAttribute('aria-labelledby', 'vo-asp'); svg.classList.add('rose-pick');
    sectors.forEach((s, i) => { s.setAttribute('role', 'radio'); s.setAttribute('aria-label', `Exposition ${CFG.aspectDe[CFG.aspects8[i]]}`); s.dataset.i = i; });
    const pick = (i) => { st.ov.aspect = ((i + 8) % 8) * 45; update(); const s = U.$$('.rose-sector', root)[(i + 8) % 8]; if (s) s.focus(); };
    rose.addEventListener('click', (e) => { const s = e.target.closest('.rose-sector'); if (s) pick(+s.dataset.i); });
    rose.addEventListener('keydown', (e) => {
      const s = e.target.closest('.rose-sector');
      if (!s) return;
      const i = +s.dataset.i, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) { e.preventDefault(); pick(i + d); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); }
    });

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !root.contains(b)) return;
      const d = b.dataset;
      if (d.act === 'locate') MapView.locate();
      else if (d.act === 'retry') load(true);
      else if (d.reset) { delete st.ov[d.reset]; update(); }
      else if (d.lvl) { st.ov.lvl = { level: +d.lvl, sub: calc().lvl?.sub || 'neutral' }; update(); }
      else if (d.sub) { const l = calc().lvl; if (l) { st.ov.lvl = { level: l.level, sub: d.sub }; update(); } }
      else if (d.act === 'reset-alarm') { log.alarm = []; saveLog(); syncLog(); update(); }
      else if (d.act === 'reset-filter') { if (window.confirm('Alle Haken und Notizen des 3×3-Filters von heute löschen?')) { log.cells = {}; saveLog(); syncLog(); } }
    });
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'vo-slope') { st.ov.slope = +t.value; update(); }
      else if (t.id === 'vo-elev') { if (t.value === '') delete st.ov.elev; else st.ov.elev = U.clamp(+t.value, 0, 5000); update(); }
      else if (t.dataset.note) { cell(t.dataset.note).note = t.value; saveLog(); }
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.cell) { cell(t.dataset.cell).ok = t.checked; saveLog(); syncLog(); }
      else if (t.dataset.alarm) { log.alarm = t.checked ? [...new Set([...log.alarm, t.dataset.alarm])] : log.alarm.filter((x) => x !== t.dataset.alarm); saveLog(); syncLog(); update(); }
    });
  }

  /* ── Bezug zu einer Tour (Hinweis oben) ── */
  function setContext(c) {
    if (!root) return;
    const box = q('ctx');
    box.hidden = !c;
    box.innerHTML = c ? Blocks.callout('info', c.title, `<p>${esc(c.sub)}</p>`) : '';
  }

  function mount(el) {
    root = el;
    const saved = U.store.get('point', null);
    if (saved && Number.isFinite(saved.lat)) st.pt = { lat: saved.lat, lon: saved.lon };
    log = readLog();
    root.innerHTML = layout();
    Icons.hydrate(root);
    wire();
    syncLog();
    U.bus.on('point', (p) => { st.pt = { lat: p.lat, lon: p.lon }; dirty = true; setContext(null); if (visible) load(); });
    // Tour-Kontext (aus dem Tourdetail): erst 'point' senden, dann 'vorort:context' {title, sub}; ein neuer Punkt von Hand hebt den Bezug auf
    U.bus.on('vorort:context', setContext);
  }
  function show() {
    visible = true;
    if (log.day !== U.zurichDay()) { log = freshLog(); syncLog(); }
    if (dirty) load(); else update();
  }
  const hide = () => { visible = false; };

  return { mount, show, hide };
})();
