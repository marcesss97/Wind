/* ══════════════════════════ 69 · Ansicht «Detail» (Sheet-Seite, Detent half, full beim Hochziehen) ══════════════════════════
   Eine Tour im Detail. Parameter: {id} (Tour der Suche, Search.result) oder {line, name, source?, savedId?, note?, url?, diff?} (importierte,
   gezeichnete oder gespeicherte Linie; Analyse über Tour.analyze). Ereignis: 'plan:open' {line, name} (Übernehmen in der Routenansicht) öffnet das Detail.
   Karte: Route nach Risiko eingefärbt, Schlüsselstellen und Gipfel als Marker. Sheet: Kopf (Titel, Gebiet, Schliessen), Kennzahlen,
   «Route optimieren» (→ route) und «Vor Ort prüfen» (→ vorort mit Bezug zur Tour), Höhenprofil, Schlüsselstellen, Bulletin,
   Bedingungen, Filter-Prüfung, Zeitplan mit Wetter, Messwerte, Webcams, Unfälle, Speichern, GPX, Teilen. Konstanten: CFG.views.detail. */
const ViewDetail = (() => {
  const DC = CFG.views.detail, esc = U.esc;
  const M = { route: 'dt-route', crux: 'dt-crux', focus: 'dt-focus', hover: 'dt-hover', summit: 'dt-summit', start: 'dt-start' };
  const SAVED = 'plan.saved', PREFS = 'plan.prefs';
  const DASH = '–';

  let root, headEl, bodyEl, cruxN = 0;
  let cruxAll = false, D = null, seq = 0, loadKey = '', visible = false, cruxOn = -1, schedSeq = 0, ctxCache = null, prefs = null;

  const q = (k) => U.$(`[data-s="${k}"]`, bodyEl);
  const setS = (k, html) => { const el = q(k); if (el) el.innerHTML = html; };
  const dash = (v, f) => (v == null || !Number.isFinite(v) ? DASH : f(v));
  const toast = (m, error = false) => MapView.toast(m, { error });
  const round5 = (line) => line.map((p) => ({ lat: U.geo.round5(p.lat), lon: U.geo.round5(p.lon) }));
  const readPrefs = () => ({ start: DC.startDefault, ...(U.store.get(PREFS, null) || {}) });

  /* ── Daten ── */
  const searchDay = () => { const s = Search.state(), d = s && s.req ? s.req.day : (U.store.get(CFG.search.store.req, null) || {}).day; return Number.isInteger(d) ? d : CFG.views.start.defaultDay; };
  async function context() { return ctxCache || (ctxCache = Conditions.context().catch((e) => { ctxCache = null; throw e; })); }
  const evaluate = (ctx, a, day, travelMin) => Finder.evaluate(ctx, a, { day, travelMin: travelMin ?? null, filter: Filter.get(), pref: Filter.get().pref });
  const regionsOf = () => {
    const seen = new Map();
    D.a.samples.forEach((s) => { if (s.region && typeof s.region === 'object' && !seen.has(s.region.id)) seen.set(s.region.id, { region: s.region, at: s }); });
    return [...seen.values()];
  };
  // Stelle mit dem höchsten Risikowert im Abschnitt (liefert g, massgebende Neigung, Kernzone)
  const worst = (c) => D.a.samples.slice(c.i0, c.i1 + 1).reduce((b, s) => (s.r != null && (!b || s.r > b.r) ? s : b), null);
  const midOf = (c) => D.a.samples[Math.round((c.i0 + c.i1) / 2)];
  const coreText = (s) => (!s || !s.problem ? 'ohne Lawinenproblem im Bulletin' : s.inCore ? `im Kernbereich (${s.problem.label})` : `ausserhalb des Kernbereichs (${s.problem.label})`);

  /* ── Kopf ── */
  function headHtml() {
    const a = D.a, top = a && a.summit, sub = [];
    if (D.regionName) sub.push(D.regionName);
    if (top) sub.push(U.fmt.m(top.elev));
    if (a && a.start && a.start.elev != null) sub.push(`ab ${U.fmt.m(a.start.elev)}`);
    if (D.meta.diff) sub.push(D.meta.diff);
    return `<div class="dt-title"><h1>${esc(D.meta.name)}</h1><span>${esc(sub.length ? sub.join(' · ') : (D.loading ? 'Wird ausgewertet …' : ''))}</span></div>
      <button type="button" class="dt-close" data-act="close" aria-label="Schliessen">${Icons.ui('close', 14)}</button>`;
  }

  /* ── Kennzahlen, Knöpfe ── */
  function statsHtml() {
    const t = D.a.time, steep = D.ev ? D.ev.facts.maxSteep : null;
    const tile = (l, v) => `<span class="dt-tile"><span>${esc(l)}</span><b>${v}</b></span>`;
    return `<div class="dt-stats">${tile('Aufstieg', `${U.fmt.num(t.upM)}<small>Hm</small>`)}${tile('Zeit', esc(U.fmt.dur(t.upMin)))}${tile('Länge', esc(U.fmt.km(t.distM)))}${tile('Steilste', dash(steep, (v) => U.fmt.deg(v)))}</div>`;
  }
  const actionsHtml = () => `<div class="dt-actions"><button type="button" class="dt-btn pri" data-act="route">${Icons.ui('route', 16)}Route optimieren</button><button type="button" class="dt-btn soft" data-act="vorort">Vor Ort prüfen</button></div>`;

  /* ── Profil und Schlüsselstellen ── */
  function profileHtml() {
    return `<div class="dt-card"><div class="dt-ch"><b>Höhenprofil und Risiko</b><span>GRM · Hangneigung</span></div><div data-chart="profile"></div></div>`;
  }
  function renderProfile() {
    const a = D.a;
    Charts.profile(U.$('[data-chart="profile"]', bodyEl), a.samples, {
      marks: a.assess.cruxes.map((c) => ({ d0: c.d0, d1: c.d1 })), eta: a.time.eta,
      onHover: (s) => { if (s && !s.gap) MapView.marker(M.hover, s, '<div class="mk-dot"></div>', { size: [14, 14] }); else MapView.clear(M.hover); },
    });
  }
  function cruxesHtml() {
    const cx = D.a.assess.cruxes;
    const head = `<div class="vhead"><h2>Schlüsselstellen</h2>${cx.length ? `<span>${cx.length}</span>` : ''}</div>`;
    if (!cx.length) return `${head}<div class="vgroup"><div class="vnote">Keine Abschnitte über 30° Neigung im Spurbereich. Die Beurteilung vor Ort bleibt nötig.</div></div>`;
    const shown = cruxAll ? cx.length : DC.cruxList;
    const rows = cx.map((c, i) => {
      if (i >= shown && i !== cruxOn) return '';
      const s = worst(c), zone = c.zone == null ? 0 : c.zone;
      return `<button type="button" class="vrow tight dt-crux" data-crux="${i}" aria-pressed="${cruxOn === i}">
        <span class="dt-num r${zone}" aria-hidden="true">${i + 1}</span>
        <span class="vtext"><b>Schlüsselstelle ${i + 1}, km ${U.fmt.num(c.d0 / 1000, 1)}</b><span>${U.fmt.deg(c.maxSteep)} ${esc(U.fmt.aspect(c.aspect))} · ${esc(U.fmt.m(c.elev))} · ${esc(coreText(s))}</span></span>
        ${Icons.ui('next', 16, 'chev')}</button>`;
    }).join('');
    const more = cx.length > DC.cruxList ? `<button type="button" class="vrow tight dt-more" data-act="crux-all">${cruxAll ? 'Weniger anzeigen' : `Alle ${cx.length} anzeigen`}</button>` : '';
    return `${head}<div class="vgroup">${rows}${more}</div>`;
  }
  // Auf der Karte nur die gewichtigsten Stellen (Zone, dann Neigung), die Liste führt alle
  function pinned(cx) {
    return new Set(cx.map((c, i) => i).sort((x, y) => ((cx[y].zone || 0) - (cx[x].zone || 0)) || (cx[y].maxSteep - cx[x].maxSteep)).slice(0, DC.cruxPins));
  }
  function focusCrux(i) {
    cruxOn = cruxOn === i ? -1 : i;
    U.$$('[data-crux]', bodyEl).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.crux === cruxOn)));
    MapView.clear(M.focus);
    if (cruxOn < 0) return;
    if (!Sheet.wide && Sheet.detent === 'full') Sheet.setDetent('half');
    const c = D.a.assess.cruxes[i], part = D.a.samples.slice(c.i0, c.i1 + 1);
    MapView.drawRoute(M.focus, part, { weight: 8 });
    MapView.fit(part, { maxZoom: DC.cruxZoom });
  }

  /* ── Bulletin ── */
  function bulletinHtml() {
    const list = regionsOf();
    const head = '<div class="vhead"><h2>Bulletin</h2></div>';
    if (!list.length) return `${head}<div class="vgroup"><div class="vnote">Für diese Route liegt kein Lawinenbulletin vor.</div></div>`;
    const rows = list.map(({ region: r, at }, i) => {
      const lv = r.level || 0, probs = r.problems.filter((p) => p.type && p.level);
      const names = [...new Set(probs.map((p) => p.label))];
      const p0 = probs[0];
      const where = p0 ? [p0.aspects.length ? Filter.valueText('aspects', p0.aspects) : '', U.fmt.elevRange(p0.elevMin, p0.elevMax)].filter(Boolean).join(' ') : '';
      return `<div class="dt-reg"><button type="button" class="vrow tight" data-region="${i}" aria-expanded="false">
        <span class="vic lvsq lv-${lv}" aria-hidden="true">${lv ? `${lv}${Icons.subMark(r.sub)}` : DASH}</span>
        <span class="vtext"><b>${esc(lv ? Icons.levelLabel(lv, r.sub) : 'Keine Angabe')}${names.length ? ' · ' + esc(names.join(', ')) : ''}</b><span>${esc([where, r.name].filter(Boolean).join(' · '))}</span></span>
        ${Icons.ui('next', 16, 'chev dt-exp')}</button>
        <div class="dt-regbody" hidden><div class="stack-sm">${PanelLage.problemsHtml(r) || ''}<button type="button" class="dt-link" data-lage="${at.lat},${at.lon}">Ganzes Bulletin in der Lage öffnen</button></div></div></div>`;
    }).join('');
    return `${head}<div class="vgroup">${rows}</div>`;
  }

  /* ── Bedingungen ── */
  function condHtml() {
    const ev = D.ev, head = `<div class="vhead"><h2>Bedingungen</h2><span>${esc(DC.dayLabels[D.day] || '')}, Gipfelbereich</span></div>`;
    if (!ev) return `${head}<div class="vgroup"><div class="vnote">Für diese Linie liegen keine Höhendaten vor.</div></div>`;
    const m = ev.facts.m || {}, c = ev.cond;
    const tile = (l, v, cls = '') => `<span class="dt-tile${cls ? ' ' + cls : ''}"><span>${esc(l)}</span><b>${v}</b></span>`;
    const cm = (v) => dash(v, (x) => `${U.fmt.num(x)} cm`);
    const tmp = (v) => dash(v, (x) => `${String(U.fmt.num(x, 1)).replace('-', '−')} °C`);
    const wind = m.windAfter == null ? DASH : `${m.windDir != null ? U.fmt.aspect(m.windDir) + ' ' : ''}${U.fmt.num(m.windAfter)} km/h`;
    const src = c.src ? [c.src.stations && c.src.stations.length ? `Messstationen ${c.src.stations.join(', ')}` : '', c.src.model && c.src.model.length ? `Modell MeteoSchweiz ICON (${c.src.model.join(', ')})` : ''].filter(Boolean).join(' · ') : '';
    return `${head}<div class="dt-grid3">
      ${tile('Schnee', esc(c.label), `snow t-${esc(c.type)}`)}${tile('Qualität', `${U.fmt.num(c.score)} / 100`)}${tile('Exposition', ev.cond.aspect == null ? DASH : esc(U.fmt.aspect(ev.cond.aspect)))}
      ${tile('Neuschnee 1 T', cm(m.hn1))}${tile('Neuschnee 3 T', cm(m.hn3))}${tile('Neuschnee 7 T', cm(m.hn7))}
      ${tile('Temp. Schneefall', tmp(m.tSnow))}${tile('Temp. danach', tmp(m.tAfter))}${tile('Wind seit Schnee', esc(wind))}</div>
      ${c.reasons && c.reasons.length ? `<ul class="dt-reasons">${c.reasons.map((r) => `<li>${esc(r.t)}</li>`).join('')}</ul>` : ''}
      <p class="dt-fine">Schätzung aus ${esc(src || 'Messwerten und Modell')}. Planungshilfe, keine Garantie.</p>`;
  }

  /* ── Filter-Prüfung ── */
  const STATE_IC = { ok: Icons.ui('check', 14), warn: Icons.ui('alert', 14), err: Icons.ui('close', 12), na: '' };
  function checkHtml() {
    const ev = D.ev, st = Filter.get();
    const head = `<div class="vhead"><h2>Filter-Prüfung</h2>${ev ? `<span>${U.fmt.num(ev.total)} Punkte</span>` : ''}</div>`;
    if (!ev) return `${head}<div class="vgroup"><div class="vnote">Ohne Höhendaten nicht prüfbar.</div></div>`;
    const keys = Filter.keys.filter((k) => st.params[k] && st.params[k].v != null);
    const chk = ev.check;
    const rows = keys.map((k) => {
      const miss = chk.misses.find((x) => x.k === k), unk = chk.unknown.includes(k), p = st.params[k];
      const s = miss ? (miss.hard ? 'err' : 'warn') : unk ? 'na' : 'ok';
      const note = miss ? miss.text : unk ? 'Wert für diese Tour nicht verfügbar' : 'Erfüllt';
      return `<div class="vrow tight dt-chk ${s}"><span class="dt-st" aria-hidden="true">${STATE_IC[s]}</span>
        <span class="vtext"><b>${esc(Filter.label(k))}${Filter.label(k).toLowerCase().includes(String(Filter.valueText(k, p.v)).toLowerCase()) ? '' : ` · ${esc(Filter.valueText(k, p.v))}`}</b><span>${esc(note)}</span></span>
        <span class="pill ${p.hard ? 'hard' : 'soft'}">${p.hard ? 'Grenze' : 'Vorliebe'}</span></div>`;
    }).join('');
    const rf = Finder.riskFactor(D.a);
    const how = `Punkte = Schneequalität ${U.fmt.num(ev.cond.score)} × Risiko ${U.fmt.num(rf, 2)} × Filter ${U.fmt.num(chk.factor, 2)}`;
    return `${head}${ev.excluded ? `<div class="tr-note err dt-ex" role="status">${Icons.ui('warn', 18)}<span class="tr-nt">Diese Tour liegt ausserhalb deiner Grenzen.</span></div>` : ''}
      <div class="vgroup">${rows || '<div class="vnote">Keine Filter aktiv: alle Touren zählen.</div>'}</div>
      <div class="dt-foot"><span>${esc(how)}</span><button type="button" class="dt-link" data-act="filter">Grenzen anpassen</button></div>`;
  }

  /* ── Zeitplan ── */
  // Startzeiten in 24-h-Schreibweise (ein <select> statt <input type=time>: dessen Anzeige folgt der Gerätesprache, «07:00 AM»)
  function startOptions() {
    const T = DC.startTimes, mm = (s) => +s.slice(0, 2) * 60 + +s.slice(3), hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const list = [];
    for (let m = mm(T.from); m <= mm(T.to); m += T.stepMin) list.push(hhmm(m));
    const cur = /^\d{1,2}:\d{2}$/.test(prefs.start) ? hhmm(mm(prefs.start.padStart(5, '0'))) : DC.startDefault;
    if (!list.includes(cur)) { list.push(cur); list.sort(); }
    return list.map((t) => `<option value="${t}"${t === cur ? ' selected' : ''}>${t}</option>`).join('');
  }
  const startMs = () => U.zurichMs(U.zurichDay(D.day), /^\d{1,2}:\d{2}$/.test(prefs.start) ? prefs.start : DC.startDefault);
  const hourAt = (w, ms) => w.hours.find((h) => ms >= h.t && ms < h.t + 3600e3) || null;
  const note = (kind, text) => `<div class="tr-note ${kind}">${Icons.ui('warn', 18)}<span class="tr-nt">${esc(text)}</span></div>`;
  function schedFrame() {
    return `<div class="vhead"><h2>Zeitplan</h2></div><div class="dt-card dt-sched">
      <div class="dt-sched-top"><div class="dt-seg" data-s="day"></div><label class="dt-time"><span>Start</span><span class="dt-sel"><select data-s="start" aria-label="Startzeit">${startOptions()}</select>${Icons.ui('down', 14)}</span></label></div>
      <div data-s="times"></div><div data-s="weather"></div></div>`;
  }
  const tilesOf = (rows) => `<div class="dt-grid4">${rows.map(([l, v]) => `<span class="dt-tile"><span>${esc(l)}</span><b>${v}</b></span>`).join('')}</div>`;
  async function renderSchedule() {
    const my = ++schedSeq, a = D.a, t = a.time, sm = a.summit;
    if (!sm || !q('times')) return;
    const i = a.samples.indexOf(sm), start = startMs(), arrive = start + (t.eta[i] ?? t.upMin) * 60e3, back = start + t.totalMin * 60e3;
    const times = (sun) => tilesOf([['Start', U.fmt.time(start)], ['Gipfel', U.fmt.time(arrive)], ['Rückkehr', U.fmt.time(back)], ['Sonnenuntergang', sun]]);
    setS('times', times(DASH));
    setS('weather', Blocks.skel(2));
    try {
      const [w, b] = await Promise.all([Weather.forecast(sm.lat, sm.lon, sm.elev), Bulletin.load()]);
      if (my !== schedSeq) return;
      const day = w.days.find((d) => d.sunset && U.fmt.date(d.sunset) === U.fmt.date(start)), sun = day && day.sunset, h = hourAt(w, arrive), notes = [];
      setS('times', times(sun ? U.fmt.time(sun) : DASH));
      if (sun) {
        const reserve = (sun - back) / 60e3;
        if (reserve < 0) notes.push(note('err', `Die Rückkehr um ${U.fmt.time(back)} liegt nach Sonnenuntergang (${U.fmt.time(sun)}).`));
        else if (reserve < DC.sunsetWarnMin) notes.push(note('warn', `Zwischen Rückkehr (${U.fmt.time(back)}) und Sonnenuntergang (${U.fmt.time(sun)}) bleiben ${U.fmt.dur(reserve)}.`));
      }
      if (h && h.fzl != null && h.fzl > sm.elev && regionsOf().some(({ region }) => region.problems.some((p) => p.type === 'wet_snow'))) {
        notes.push(note('warn', `Nassschnee: Das Bulletin nennt ein Nassschnee-Problem, und die Nullgradgrenze liegt zur Ankunft um ${U.fmt.time(arrive)} mit ${U.fmt.m(h.fzl)} über dem Gipfel (${U.fmt.m(sm.elev)}). Früher starten oder die Route anpassen.`));
      }
      if (b.validTo && start > b.validTo) notes.push(note('info', `Der Zeitplan liegt nach dem Ende des aktuellen Bulletins (${U.fmt.date(b.validTo)}, ${U.fmt.time(b.validTo)}). Das Risiko mit dem neuen Bulletin erneut prüfen.`));
      const dot = (name, v) => (v == null ? '' : Blocks.dot(name, v));
      setS('weather', (h
        ? `<div class="dt-fine">Prognose am Gipfel (${esc(U.fmt.m(sm.elev))}) um ${U.fmt.time(arrive)} · ${esc(Weather.modelName(w.model))}</div>${tilesOf([['Temperatur', `${dot('temp', h.temp)}${U.fmt.num(h.temp, 1)} °C`], ['Nullgradgrenze', esc(U.fmt.m(h.fzl))], ['Wind', `${dot('wind', h.wind)}${U.fmt.num(h.wind)} km/h`], ['Böen', `${U.fmt.num(h.gust)} km/h`]])}`
        : `<div class="dt-fine">Für ${U.fmt.time(arrive)} liegt keine Prognose vor (Prognosezeitraum: 3 Tage).</div>`) + notes.join(''));
    } catch (e) {
      if (my !== schedSeq) return;
      setS('weather', Blocks.failure(Blocks.errText(e)));
      Blocks.onRetry(q('weather'), renderSchedule);
    }
  }
  function mountSchedule() {
    const seg = Controls.segment({ label: 'Tag', options: DC.dayLabels.map((label, v) => ({ v, label })), value: D.day, cols: true, onChange: (d) => { D.day = d; recompute(); } });
    q('day').appendChild(seg.el);
    U.$('[data-s="start"]', bodyEl).addEventListener('change', (e) => {
      if (!/^\d{1,2}:\d{2}$/.test(e.target.value)) return;
      prefs.start = e.target.value; U.store.set(PREFS, { ...(U.store.get(PREFS, null) || {}), start: prefs.start });
      renderSchedule();
    });
    renderSchedule();
  }
  // Tag geändert: Bewertung neu rechnen (Schnee, Filter), Zeitplan neu
  async function recompute() {
    const my = seq;
    try {
      const ctx = await context();
      if (my !== seq) return;
      D.ev = evaluate(ctx, D.a, D.day, D.travelMin);
      setS('cond', condHtml()); setS('check', checkHtml()); renderSchedule();
    } catch (e) { toast(Blocks.errText(e), true); }
  }

  /* ── Aufgeschobene Abschnitte (Messwerte, Webcams, Unfälle) ── */
  async function stationsHtml() {
    await Stations.load();
    const sm = D.a.summit, list = Stations.near(sm.lat, sm.lon, { n: DC.stations, km: DC.nearKm });
    return list.length ? Blocks.stationTable(list) : Blocks.empty(`Keine Messstation im Umkreis von ${DC.nearKm} km um den Gipfel.`);
  }
  async function webcamsHtml() {
    const sm = D.a.summit;
    return Blocks.webcams(await Webcams.near(sm.lat, sm.lon, { km: DC.nearKm, n: DC.webcams }), 'vom Gipfel', `Keine Webcam im Umkreis von ${DC.nearKm} km um den Gipfel.`);
  }
  async function accidentsHtml() {
    const sm = D.a.summit;
    const list = (await Accidents.load()).map((x) => ({ ...x, dist: U.geo.dist(sm, x) })).filter((x) => x.dist <= DC.nearKm * 1000).sort((x, y) => y.date - x.date).slice(0, DC.accidents);
    return list.length
      ? `<ul class="list">${list.map((x) => `<li><span class="ic">${Icons.icon('warning')}</span><div class="li-main"><div class="li-title">${U.fmt.date(x.date)}${x.activity ? ' · ' + esc(x.activity) : ''}</div><div class="li-sub">${x.caught} erfasst · ${x.buried} verschüttet · ${x.dead} tot · ${U.fmt.km(x.dist)} vom Gipfel</div></div></li>`).join('')}</ul>`
      : Blocks.empty(`Keine gemeldeten Unfälle der Saison${Accidents.season ? ' ' + Accidents.season : ''} im Umkreis von ${DC.nearKm} km.`);
  }
  function fillLater() {
    const my = seq, cur = () => my === seq;
    Blocks.fill(q('stations'), 'Messwerte in der Nähe', stationsHtml, cur);
    Blocks.fill(q('webcams'), 'Webcams in der Nähe', webcamsHtml, cur);
    Blocks.fill(q('accidents'), 'Lawinenunfälle der Saison in der Nähe', accidentsHtml, cur);
  }

  /* ── Aktionen: Speichern, GPX, Teilen ── */
  const saved = () => { const v = U.store.get(SAVED, []); return Array.isArray(v) ? v : []; };
  const isSaved = () => !!D.meta.savedId && saved().some((x) => x.id === D.meta.savedId);
  function actionRows() {
    const row = (act, icon, title, sub) => `<button type="button" class="vrow tight" data-act="${act}"><span class="vic${act === 'save' && isSaved() ? ' acc' : ''}">${icon}</span><span class="vtext"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>${Icons.ui('next', 16, 'chev')}</button>`;
    return `<div class="vhead"><h2>Aktionen</h2></div><div class="vgroup">
      ${row('save', Icons.ui('save', 16), isSaved() ? 'Gespeichert' : 'Tour speichern', isSaved() ? 'Antippen entfernt sie aus «Meine Touren»' : 'In «Meine Touren» ablegen')}
      ${row('gpx', Icons.ui('import', 16), 'GPX exportieren', 'Track für Uhr oder Navigations-App')}
      ${row('share', Icons.ui('share', 16), 'Teilen', 'Kennzahlen als Text senden')}
      ${D.meta.url ? `<a class="vrow tight" href="${esc(D.meta.url)}" target="_blank" rel="noopener"><span class="vic">${Icons.ui('link', 16)}</span><span class="vtext"><b>SAC-Beschreibung</b><span>Im Browser öffnen</span></span>${Icons.ui('next', 16, 'chev')}</a>` : ''}</div>
      <p class="dt-fine dt-disc">Planungshilfe. Sie ersetzt weder Ausbildung noch die Beurteilung vor Ort.</p>`;
  }
  function save() {
    const list = saved();
    if (isSaved()) {
      U.store.set(SAVED, list.filter((x) => x.id !== D.meta.savedId));
      toast('Aus «Meine Touren» entfernt');
    } else {
      D.meta.savedId = D.meta.savedId || D.meta.id || 'u' + Date.now().toString(36);
      const entry = { id: D.meta.savedId, name: D.meta.name, note: D.meta.note || '', source: D.meta.source, url: D.meta.url || null, diff: D.meta.diff || null, line: round5(D.a.line), distM: D.a.time.distM, upM: D.a.time.upM, at: Date.now() };
      U.store.set(SAVED, [entry, ...list.filter((x) => x.id !== entry.id)].slice(0, DC.maxSaved));
      toast('Tour gespeichert');
    }
    setS('actions', actionRows());
  }
  const exportGpx = () => U.gpx.save(D.meta.name, D.a.samples);
  async function share() {
    const t = D.a.time, text = `${D.meta.name}: ${U.fmt.num(t.upM)} Hm Aufstieg, ${U.fmt.dur(t.upMin)}, ${U.fmt.km(t.distM)}${D.ev ? `, ${U.fmt.num(D.ev.total)} Punkte (${D.ev.cond.label})` : ''}`;
    const url = D.meta.url || location.href.split('#')[0];
    if (navigator.share) {
      try { await navigator.share({ title: D.meta.name, text, url }); } catch (e) { if (e && e.name !== 'AbortError') toast('Teilen nicht möglich', true); }
      return;
    }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast(DC.shareFallback); } catch { toast('Kopieren nicht möglich', true); }
  }

  /* ── Weitere Seiten ── */
  function openRoute() {
    Sheet.open('route', { id: D.meta.id || null, line: D.a.line, name: D.meta.name });
  }
  function openVorOrt() {
    const cx = D.a.assess.cruxes, steep = cx.reduce((b, c, i) => (b < 0 || c.maxSteep > cx[b].maxSteep ? i : b), -1);
    const c = steep >= 0 ? cx[steep] : null, p = c ? midOf(c) : D.a.summit;
    const sub = c ? `Steilste Schlüsselstelle ${steep + 1}: ${U.fmt.deg(c.maxSteep)} ${U.fmt.aspect(c.aspect)}, ${U.fmt.m(c.elev)}. Punkt auf der Karte antippen, um einen anderen Hang zu prüfen.` : `Gipfel ${U.fmt.m(D.a.summit.elev)}. Punkt auf der Karte antippen, um einen anderen Hang zu prüfen.`;
    U.store.set('point', { lat: p.lat, lon: p.lon });
    Sheet.open('vorort');
    U.bus.emit('point', { lat: p.lat, lon: p.lon });
    U.bus.emit('vorort:context', { title: `Für «${D.meta.name}»`, sub });
  }
  function openLage(lat, lon) { U.store.set('point', { lat, lon }); Sheet.open('lage'); U.bus.emit('point', { lat, lon }); }

  /* ── Karte ── */
  function clearMap() {
    [M.route, M.focus, M.hover, M.summit, M.start].forEach(MapView.clear);
    for (let i = 0; i < cruxN; i++) MapView.clear(M.crux + i);
    cruxN = 0;
  }
  function drawMap(fit = true) {
    if (!visible || !D || !D.a) return;
    const a = D.a;
    clearMap();
    MapView.drawRoute(M.route, a.samples, { byRisk: true, weight: 5 });
    const pin = pinned(a.assess.cruxes);
    a.assess.cruxes.forEach((c, i) => {
      if (!pin.has(i) && i !== cruxOn) return;
      const s = midOf(c);
      MapView.marker(M.crux + i, s, `<div class="dt-pin r${c.zone == null ? 0 : c.zone}">${i + 1}</div>`, { size: [26, 26], onClick: () => { focusCrux(i); const b = U.$(`[data-crux="${i}"]`, bodyEl); if (b) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
    });
    cruxN = a.assess.cruxes.length;
    if (a.start) MapView.marker(M.start, a.start, '<div class="dt-start"></div>', { size: [14, 14] });
    if (a.summit) MapView.marker(M.summit, a.summit, `<div class="mk-icon dt-peak" title="Höchster Punkt">${Icons.icon('mountain', 16)}</div>`, { size: [28, 28] });
    if (fit) MapView.fit(a.samples.filter((s) => !s.gap), { maxZoom: DC.fitMax });
    if (cruxOn >= 0) { const c = a.assess.cruxes[cruxOn]; if (c) MapView.drawRoute(M.focus, a.samples.slice(c.i0, c.i1 + 1), { weight: 8 }); }
  }

  /* ── Aufbau ── */
  const SECTIONS = ['stats', 'actions-top', 'profile', 'cruxes', 'bulletin', 'cond', 'check', 'sched', 'stations', 'webcams', 'accidents', 'actions'];
  function skeletonBody() {
    return `<div class="dt-skel"><div class="dt-stats">${'<span class="dt-tile skel"></span>'.repeat(4)}</div><div class="skel" style="height:44px;border-radius:12px"></div><div class="skel" style="height:190px;border-radius:14px"></div><div class="skel" style="height:120px;border-radius:14px"></div></div>`;
  }
  function build() {
    bodyEl.innerHTML = SECTIONS.map((k) => `<div data-s="${k}"></div>`).join('') ;
    setS('stats', statsHtml()); setS('actions-top', actionsHtml());
    setS('profile', profileHtml()); renderProfile();
    setS('cruxes', cruxesHtml());
    setS('bulletin', bulletinHtml());
    setS('cond', condHtml()); setS('check', checkHtml());
    setS('sched', schedFrame()); mountSchedule();
    setS('actions', actionRows());
    fillLater();
  }
  function failure(msg, params) {
    headEl.innerHTML = headHtml();
    bodyEl.innerHTML = Blocks.failure(msg);
    Blocks.onRetry(bodyEl, () => { loadKey = ''; load(params); });
  }

  const keyOf = (p) => (p.id ? `id:${p.id}` : `line:${(p.line || []).length}:${p.name}:${p.line && p.line[0] ? p.line[0].lat : ''}`);
  async function load(params) {
    const my = ++seq, key = keyOf(params);
    cruxOn = -1; cruxAll = false; MapView.clear(M.focus);
    prefs = readPrefs();
    let meta, a = null, ev = null, travelMin = null, regionName = '';
    const day = searchDay();
    headEl.innerHTML = `<div class="dt-title"><h1>${esc(params.name || 'Tour')}</h1><span>Wird ausgewertet …</span></div>`;
    bodyEl.innerHTML = skeletonBody();
    if (params.id) {
      const r = Search.result(params.id);
      if (!r) { D = null; headEl.innerHTML = `<div class="dt-title"><h1>Tour</h1></div><button type="button" class="dt-close" data-act="close" aria-label="Schliessen">${Icons.ui('close', 14)}</button>`; bodyEl.innerHTML = Blocks.empty('Diese Tour ist nicht mehr in der Suche. Suche erneut starten.'); return; }
      const rt = r.route;
      meta = { id: rt.id, name: rt.target || rt.name || 'Tour', note: rt.name && rt.name !== rt.target ? rt.name : '', source: 'sac', url: rt.url || null, diff: rt.diff || null, savedId: rt.id };
      a = r.a; ev = r.evaluation; travelMin = r.travelMin; regionName = r.entry && r.entry.region ? r.entry.region : '';
      D = { key, meta, a, ev, travelMin, day, regionName, loading: false };
    } else {
      meta = { id: params.savedId || null, name: params.name || 'Eigene Tour', note: params.note || '', source: params.source || 'gpx', url: params.url || null, diff: params.diff || null, savedId: params.savedId || null };
      D = { key, meta, a: null, ev: null, travelMin: null, day, regionName: '', loading: true };
      headEl.innerHTML = headHtml();
      bodyEl.innerHTML = skeletonBody();
      loadKey = key;
      try {
        a = await Tour.analyze((params.line || []).map((p) => ({ lat: p.lat, lon: p.lon })), { orient: false, gaps: false });
        if (my !== seq) return;
        if (!a.summit) throw new Error('Für diese Linie liegen keine Höhendaten vor.');
        D.a = a; D.loading = false;
        const reg = Bulletin.regionAt(a.summit.lat, a.summit.lon);
        D.regionName = reg ? reg.name : '';
      } catch (e) { if (my === seq) failure(Blocks.errText(e), params); return; }
    }
    loadKey = key;
    try {
      const ctx = await context();
      if (my !== seq) return;
      D.ev = D.ev || evaluate(ctx, D.a, D.day, D.travelMin);
    } catch (e) { if (my !== seq) return; D.ev = null; toast(Blocks.errText(e), true); }
    headEl.innerHTML = headHtml();
    build();
    drawMap();
  }

  function onClick(e) {
    const t = e.target.closest('[data-act], [data-crux], [data-region], [data-lage]');
    if (!t) return;
    if (t.dataset.crux != null) { focusCrux(+t.dataset.crux); return; }
    if (t.dataset.region != null) {
      const open = t.getAttribute('aria-expanded') !== 'true', body = t.nextElementSibling;
      t.setAttribute('aria-expanded', String(open)); body.hidden = !open;
      return;
    }
    if (t.dataset.lage) { const [lat, lon] = t.dataset.lage.split(',').map(Number); openLage(lat, lon); return; }
    switch (t.dataset.act) {
      case 'close': Sheet.back(); break;
      case 'route': openRoute(); break;
      case 'vorort': openVorOrt(); break;
      case 'filter': Sheet.open('filter'); break;
      case 'crux-all': cruxAll = !cruxAll; setS('cruxes', cruxesHtml()); break;
      case 'save': save(); break;
      case 'gpx': exportGpx(); break;
      case 'share': share(); break;
    }
  }

  function mount(el) {
    root = el;
    el.innerHTML = '<div class="dt-head sh-head"></div><div class="page-body dt-body"></div>';
    headEl = U.$('.dt-head', el); bodyEl = U.$('.dt-body', el);
    el.addEventListener('click', onClick);
    // Filter geändert: Bewertung und Prüfung neu (die Suche rechnet ihre Liste selbst neu)
    U.bus.on('filter:changed', () => {
      if (!visible || !D || !D.a || D.loading) return;
      context().then((ctx) => { D.ev = evaluate(ctx, D.a, D.day, D.travelMin); setS('cond', condHtml()); setS('check', checkHtml()); }).catch(() => {});
    });
  }
  function show(params = {}) {
    visible = true;
    const key = keyOf(params);
    if (D && D.a && key === loadKey && !D.loading) { drawMap(); return; }     // zurück von Lage/Vor Ort: nur die Karte wieder aufbauen
    if (key === loadKey && D && D.loading) return;
    load(params);
  }
  function hide() { visible = false; clearMap(); }

  /* ── Ereignisse anderer Ansichten ── */
  U.bus.on('plan:open', (p) => { if (p && Array.isArray(p.line) && p.line.length > 1) Sheet.open('detail', { line: p.line, name: p.name, source: p.source, note: p.note, url: p.url, diff: p.diff }); });

  return { mount, show, hide, detent: 'half', grabber: true };
})();
