/* ══════════════════════════ 69 · Ansicht «Detail» (Sheet-Seite, Detent half, full beim Hochziehen) ══════════════════════════
   Eine Tour im Detail. Parameter: {id} (Tour der Suche, Search.result) oder {line, name, source?, savedId?, note?, url?, diff?} (importierte,
   gezeichnete oder gespeicherte Linie; Analyse über Tour.analyze). Ereignis: 'plan:open' {line, name} (Übernehmen in der Routenansicht) öffnet das Detail.
   Karte: Linie nach Zone gefärbt (MapView.tour) mit nummerierten Schlüsselstellen, Start und Gipfel. Sheet: Kopf (Titel, Gebiet, Schliessen), Kennzahlen,
   Bewertung (Risikoindex mit Ampel und Bedingungen, getrennt), «Route optimieren» (→ route), «3D», «Vor Ort prüfen» (→ vorort mit Bezug zur Tour),
   Höhenprofil (Zonenband, Schlüsselstellen, Wischen = Punkt auf der Karte), Fahrplan (Timeline: Start → Abschnitte → Schlüsselstellen → Gipfel mit Uhrzeiten;
   Antippen hebt den Abschnitt auf Karte und Profil hervor), Bulletin, Bedingungen, Filter-Prüfung, Zeit und Wetter, Messwerte, Webcams, Unfälle,
   Speichern, GPX, Teilen. Konstanten: CFG.views.detail, CFG.timeline. */
const ViewDetail = (() => {
  const DC = CFG.views.detail, esc = U.esc;
  const M = { route: 'dt-route', focus: 'dt-focus', hover: 'dt-hover', summit: 'dt-summit', start: 'dt-start' };
  const SAVED = 'plan.saved', PREFS = 'plan.prefs';
  const DASH = '–';

  let root, headEl, bodyEl, barEl, prof = null;
  let D = null, seq = 0, loadKey = '', visible = false, selRow = -1, schedSeq = 0, ctxCache = null, prefs = null;

  const q = (k) => U.$(`[data-s="${k}"]`, bodyEl);
  const setS = (k, html) => { const el = q(k); if (el) el.innerHTML = html; };
  const dash = (v, f) => (v == null || !Number.isFinite(v) ? DASH : f(v));
  const toast = (m, error = false) => MapView.toast(m, { error });
  const round5 = (line) => line.map((p) => ({ lat: U.geo.round5(p.lat), lon: U.geo.round5(p.lon) }));
  const readPrefs = () => ({ start: DC.startDefault, ...(U.store.get(PREFS, null) || {}) });

  /* ── Daten ── */
  async function context() { return ctxCache || (ctxCache = Conditions.context().catch((e) => { ctxCache = null; throw e; })); }
  const evaluate = (ctx, a, day, travelMin) => Finder.evaluate(ctx, a, { day, travelMin: travelMin ?? null, filter: Filter.get(), pref: Filter.get().pref });
  const regionsOf = () => {
    const seen = new Map();
    D.a.samples.forEach((s) => { if (s.region && typeof s.region === 'object' && !seen.has(s.region.id)) seen.set(s.region.id, { region: s.region, at: s }); });
    return [...seen.values()];
  };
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
  /* Aktionsleiste unten (Sheet.bar): bei jeder Sheet-Höhe erreichbar */
  function renderBar() {
    const off = !D || !D.a || D.loading ? ' disabled' : '', on = !off && isSaved();
    const b = (act, icon, label, cls = '') => `<button type="button" class="abtn${cls}" data-act="${act}"${off}>${Icons.ui(icon, 22)}<span>${label}</span></button>`;
    barEl.innerHTML = b('route', 'route', 'Route') + Timeline.button3d('abtn') + b('save', 'save', on ? 'Gespeichert' : 'Speichern', on ? ' on' : '') + b('share', 'share', 'Teilen');
    const b3 = U.$('[data-act="3d"]', barEl); if (b3) b3.disabled = !!off;
  }

  /* ── Bewertung: Risikoindex (Ampel) und Bedingungen, getrennt ── */
  function riskHtml() {
    const as = D.a.assess, ev = D.ev, cls = as.cls, zone = CFG.risk[cls], sh = as.share.map((x) => Math.round(x * 100));
    const lv = ev && ev.facts.level, c = ev && ev.cond;
    const shares = CFG.labels.zone.map((w, z) => `${w}\u00a0${sh[z]}\u00a0%`).join(' · ');   // geschützte Leerzeichen: Zahl und % brechen nicht auseinander
    const bar = `<span class="rk-bar" role="img" aria-label="Anteile der Strecke: ${esc(shares)}">${sh.map((p, z) => (p ? `<i class="z${z}" style="flex:${p}"></i>` : '')).join('')}</span>`;
    const left = `<div class="rk-card${zone ? ' r' + cls : ''}"><span class="rk-l">Lawinenrisiko</span><span class="rk-big">${Risk.rText(as.r)}</span><span class="rk-w">${esc(zone ? zone.name : 'unbekannt')}</span>${bar}<span class="rk-s">${esc(shares)}${lv ? ` · Stufe\u00a0${lv}` : ''}</span></div>`;
    const right = `<div class="rk-card cond${c ? ' t-' + esc(c.type) : ''}"><span class="rk-l">Bedingungen</span><span class="rk-big">${ev ? U.fmt.num(ev.total) : DASH}<small>/ 100</small></span><span class="rk-w">${esc(c ? c.label : 'keine Höhendaten')}</span><span class="rk-s">${esc([c && c.aspect != null ? `Exposition ${U.fmt.aspect(c.aspect)}` : '', DC.dayLabels[D.day] || ''].filter(Boolean).join(' · '))}</span></div>`;
    const how = `Risikoindex = Spitze ${Risk.rText(as.rPeak)} (riskanteste ${CFG.grm.routeWindowM} m) + ${U.fmt.num(CFG.grm.index.redPerKm, 1)} × ${U.fmt.num(as.redM / 1000, 1)} km rotes Gelände. Ampel: grün unter ${CFG.risk[0].max}, orange bis ${CFG.risk[1].max}, rot darüber. Bedingungen (Schnee, Wetter) fliessen nicht ein.`;
    return `<div class="rk-pair">${left}${right}</div><p class="dt-fine">${esc(how)}</p>`;
  }

  /* ── Profil und Fahrplan ── */
  function profileHtml() {
    return `<div class="dt-card"><div class="dt-ch"><b>Höhenprofil und Risiko</b><span>Wischen: Punkt auf der Karte</span></div><div data-chart="profile"></div></div>`;
  }
  function renderProfile() {
    const a = D.a;
    prof = Charts.profile(U.$('[data-chart="profile"]', bodyEl), a.samples, {
      cruxes: D.tl.cruxes.map((x) => ({ n: x.n, d0: x.c.d0, d1: x.c.d1, zone: x.zone })), eta: a.time.eta,
      onHover: (s) => { if (s && !s.gap) MapView.marker(M.hover, s, '<div class="mk-dot"></div>', { size: [14, 14] }); else MapView.clear(M.hover); },
    });
  }
  const buildPlan = () => { D.tl = Timeline.build(D.a, { startMs: startMs(), key: D.ck }); };
  // Einzelhang-Check (CheckUI 57): Tour, Linie, Bewertung und Schlüsselstellen des Fahrplans
  const ckSpec = () => (D && D.a && D.tl ? { key: D.ck, name: D.meta.name, an: D.a, ev: D.ev, cruxes: D.tl.cruxes, openRoute } : null);
  const renderCk = () => { const sp = ckSpec(); if (sp) setS('ck', CheckUI.sectionHtml(sp, { track: true })); };
  function planFrame() {
    return `<div class="vhead"><h2>Fahrplan</h2><span>Aufstieg bis zum Gipfel</span></div><div class="dt-card dt-plan">
      <div class="dt-sched-top"><div class="dt-seg" data-s="day"></div><label class="dt-time"><span>Start</span><span class="dt-sel"><select data-s="start" aria-label="Startzeit">${startOptions()}</select>${Icons.ui('down', 14)}</span></label></div>
      <div data-s="fp"></div></div>`;
  }
  function renderPlan() { buildPlan(); setS('fp', Timeline.html(D.tl, selRow)); renderCk(); }
  // Zeile des Fahrplans antippen: Abschnitt auf Karte und Profil hervorheben, hinfliegen (nochmals antippen hebt die Auswahl auf)
  function selectRow(k, { scroll = false } = {}) {
    selRow = selRow === k ? -1 : k;
    U.$$('[data-fp]', bodyEl).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.fp === selRow)));
    MapView.clear(M.focus);
    if (prof) { prof.focus(null); prof.cursor(null); }
    if (selRow < 0) return;
    const it = D.tl.items[selRow], sm = D.a.samples;
    if (!Sheet.wide && Sheet.detent === 'full') Sheet.setDetent('half');
    if (Timeline.isSpan(it)) {
      const part = sm.slice(it.a, it.e + 1);
      MapView.halo(M.focus, part);
      MapView.fit(part, { maxZoom: it.kind !== 'leg' ? DC.cruxZoom : DC.fitMax });
      if (prof) prof.focus(sm[it.a].d, sm[it.e].d);
    } else {
      const p = sm[it.i];
      MapView.halo(M.focus, [p]);
      MapView.flyTo(p.lat, p.lon, DC.cruxZoom - 1);
      if (prof) prof.cursor(p.d);
    }
    if (scroll) { const b = U.$(`[data-fp="${selRow}"]`, bodyEl); if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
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
    const head = `<div class="vhead"><h2>Filter-Prüfung</h2>${ev ? `<span>Bedingungen ${U.fmt.num(ev.total)}</span>` : ''}</div>`;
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
    const how = `Bedingungen = Schneequalität ${U.fmt.num(ev.cond.score)} × Filter ${U.fmt.num(ev.total / Math.max(1, ev.cond.score), 2)}. Das Risiko steht getrennt in der Ampel.`;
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
  const startMs = () => Timeline.startMs(D.day, prefs.start);
  const hourAt = (w, ms) => w.hours.find((h) => ms >= h.t && ms < h.t + 3600e3) || null;
  const note = (kind, text) => `<div class="tr-note ${kind}">${Icons.ui('warn', 18)}<span class="tr-nt">${esc(text)}</span></div>`;
  function schedFrame() {
    return `<div class="vhead"><h2>Zeit und Wetter</h2></div><div class="dt-card dt-sched"><div data-s="times"></div><div data-s="weather"></div></div>`;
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
  function mountPlan() {
    const seg = Controls.segment({ label: 'Tag', options: DC.dayLabels.map((label, v) => ({ v, label })), value: D.day, cols: true, onChange: (d) => { D.day = d; recompute(); } });
    q('day').appendChild(seg.el);
    U.$('[data-s="start"]', bodyEl).addEventListener('change', (e) => {
      if (!/^\d{1,2}:\d{2}$/.test(e.target.value)) return;
      prefs.start = e.target.value; U.store.set(PREFS, { ...(U.store.get(PREFS, null) || {}), start: prefs.start });
      renderPlan(); renderSchedule();
    });
    renderPlan();
  }
  // Tag geändert: Bewertung neu rechnen (Schnee, Filter), Zeitplan neu
  async function recompute() {
    const my = seq;
    try {
      const ctx = await context();
      if (my !== seq) return;
      D.ev = evaluate(ctx, D.a, D.day, D.travelMin);
      setS('risk', riskHtml()); setS('cond', condHtml()); setS('check', checkHtml()); renderPlan(); renderSchedule();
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
    const row = (act, icon, title, sub) => `<button type="button" class="vrow tight" data-act="${act}"><span class="vic">${icon}</span><span class="vtext"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</span>${Icons.ui('next', 16, 'chev')}</button>`;
    return `<div class="vhead"><h2>Mehr</h2></div><div class="vgroup">
      ${row('vorort', Icons.ui('target', 16), 'Vor Ort prüfen', 'Steilsten Hang im Gelände beurteilen')}
      ${row('gpx', Icons.ui('import', 16), 'GPX exportieren', 'Track für Uhr oder Navigations-App')}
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
      const entry = { id: D.meta.savedId, name: D.meta.name, note: D.meta.note || '', source: D.meta.source, url: D.meta.url || null, diff: D.meta.diff || null, ck: D.ck, line: round5(D.a.line), distM: D.a.time.distM, upM: D.a.time.upM, at: Date.now() };
      U.store.set(SAVED, [entry, ...list.filter((x) => x.id !== entry.id)].slice(0, DC.maxSaved));
      toast('Tour gespeichert');
    }
    renderBar();
  }
  const exportGpx = () => CheckUI.exportGpx(ckSpec(), D.meta.name, D.a.samples);   // mit den Ergebnissen des Einzelhang-Checks als Wegpunkte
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
    const c = steep >= 0 ? cx[steep] : null, p = c ? D.a.samples[(c.i0 + c.i1) >> 1] : D.a.summit, nr = c ? D.tl.cruxes.find((x) => x.c === c) : null;
    const sub = c ? `Steilste Schlüsselstelle${nr ? ' ' + nr.n : ''}: ${U.fmt.deg(c.maxSteep)} ${U.fmt.aspect(c.aspect)}, ${U.fmt.m(c.elev)}. Punkt auf der Karte antippen, um einen anderen Hang zu prüfen.` : `Gipfel ${U.fmt.m(D.a.summit.elev)}. Punkt auf der Karte antippen, um einen anderen Hang zu prüfen.`;
    U.store.set('point', { lat: p.lat, lon: p.lon });
    Sheet.open('vorort');
    U.bus.emit('point', { lat: p.lat, lon: p.lon });
    U.bus.emit('vorort:context', { title: `Für «${D.meta.name}»`, sub });
  }
  function openLage(lat, lon) { U.store.set('point', { lat, lon }); Sheet.open('lage'); U.bus.emit('point', { lat, lon }); }

  /* ── Karte ── */
  function clearMap() { [M.route, M.focus, M.hover, M.summit, M.start].forEach(MapView.clear); }
  function drawMap(fit = true) {
    if (!visible || !D || !D.a) return;
    const a = D.a;
    clearMap();
    MapView.tour(M.route, a.samples, {
      cruxes: D.tl.cruxes.map((x) => ({ n: x.n, zone: x.zone, s: x.s, r: x.c.r, ck: CheckUI.ring(ckSpec(), x) })),
      onCrux: (n) => { const k = Timeline.rowOf(D.tl, n); if (k >= 0) { if (selRow === k) selRow = -1; selectRow(k); } CheckUI.pinPopup(ckSpec(), n); },   // Fenster «Beurteilen» an der Nummer; die Zeile scrollt nicht mit (das Sheet bliebe sonst nicht auf der Karte)
    });
    if (a.start) MapView.marker(M.start, a.start, '<div class="dt-start"></div>', { size: [14, 14] });
    if (a.summit) MapView.marker(M.summit, a.summit, `<div class="mk-icon dt-peak" title="Höchster Punkt">${Icons.icon('mountain', 16)}</div>`, { size: [28, 28] });
    if (fit) MapView.fit(a.samples.filter((s) => !s.gap), { maxZoom: DC.fitMax });
    if (selRow >= 0) { const it = D.tl.items[selRow]; if (it && Timeline.isSpan(it)) MapView.halo(M.focus, a.samples.slice(it.a, it.e + 1)); }
  }

  /* ── Aufbau ── */
  const SECTIONS = ['stats', 'risk', 'profile', 'plan', 'ck', 'bulletin', 'cond', 'check', 'sched', 'stations', 'webcams', 'accidents', 'actions'];
  function skeletonBody() {
    return `<div class="dt-skel"><div class="dt-stats">${'<span class="dt-tile skel"></span>'.repeat(4)}</div><div class="skel" style="height:44px;border-radius:12px"></div><div class="skel" style="height:190px;border-radius:14px"></div><div class="skel" style="height:120px;border-radius:14px"></div></div>`;
  }
  function build() {
    bodyEl.innerHTML = SECTIONS.map((k) => `<div data-s="${k}"></div>`).join('') ;
    D.ck = D.meta.ck || Check.tourKey({ id: D.meta.id, source: D.meta.source, line: D.a.line });   // Schlüssel der Beurteilungen
    buildPlan();
    setS('stats', statsHtml()); setS('risk', riskHtml());
    setS('profile', profileHtml()); renderProfile();
    setS('plan', planFrame()); mountPlan(); renderCk();
    setS('bulletin', bulletinHtml());
    setS('cond', condHtml()); setS('check', checkHtml());
    setS('sched', schedFrame()); renderSchedule();
    setS('actions', actionRows());
    renderBar();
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
    D = null; renderBar();
    selRow = -1; prof = null; MapView.clear(M.focus); MapView.closePopup();
    CheckUI.Track.end();                                                   // Unterwegs gilt für eine Tour: eine andere Tour beendet es
    prefs = readPrefs();
    let meta, a = null, ev = null, travelMin = null, regionName = '';
    const day = Timeline.day();
    headEl.innerHTML = `<div class="dt-title"><h1>${esc(params.name || 'Tour')}</h1><span>Wird ausgewertet …</span></div>`;
    bodyEl.innerHTML = skeletonBody();
    if (params.id) {
      const r = Search.result(params.id);
      if (!r) { D = null; headEl.innerHTML = `<div class="dt-title"><h1>Tour</h1></div><button type="button" class="dt-close" data-act="close" aria-label="Schliessen">${Icons.ui('close', 14)}</button>`; bodyEl.innerHTML = Blocks.empty('Diese Tour ist nicht mehr in der Suche. Suche erneut starten.'); return; }
      const rt = r.route;
      meta = { id: rt.id, name: rt.target || rt.name || 'Tour', note: rt.name && rt.name !== rt.target ? rt.name : '', source: 'sac', url: rt.url || null, diff: rt.diff || null, savedId: rt.id, ck: null };
      a = r.a; ev = r.evaluation; travelMin = r.travelMin; regionName = r.entry && r.entry.region ? r.entry.region : '';
      D = { key, meta, a, ev, travelMin, day, regionName, loading: false };
    } else {
      meta = { id: params.savedId || null, name: params.name || 'Eigene Tour', note: params.note || '', source: params.source || 'gpx', url: params.url || null, diff: params.diff || null, savedId: params.savedId || null, ck: params.ck || null };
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
    const t = e.target.closest('[data-act], [data-fp], [data-region], [data-lage]');
    if (!t) return;
    if (t.dataset.fp != null) { selectRow(+t.dataset.fp); return; }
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
      case '3d': Timeline.open3d(D.a, D.meta.name); break;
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
    barEl = Sheet.bar('detail', 'Tour');
    barEl.addEventListener('click', onClick);
    CheckUI.bind(el, ckSpec, { onTrack: renderCk });
    U.bus.on('check:track', () => { if (visible && D && D.tl) renderCk(); });
    // Filter geändert: Bewertung und Prüfung neu (die Suche rechnet ihre Liste selbst neu)
    U.bus.on('filter:changed', () => {
      if (!visible || !D || !D.a || D.loading) return;
      context().then((ctx) => { D.ev = evaluate(ctx, D.a, D.day, D.travelMin); setS('risk', riskHtml()); setS('cond', condHtml()); setS('check', checkHtml()); }).catch(() => {});
    });
  }
  function show(params = {}) {
    visible = true;
    const key = keyOf(params);
    if (D && D.a && key === loadKey && !D.loading) { if (D.tl) renderPlan(); drawMap(); return; }     // zurück von Lage/Vor Ort/Check: Fahrplan (Abzeichen) und Karte neu aufbauen
    if (key === loadKey && D && D.loading) return;
    load(params);
  }
  function hide() { visible = false; clearMap(); MapView.closePopup(); }

  /* ── Ereignisse anderer Ansichten ── */
  U.bus.on('plan:open', (p) => { if (p && Array.isArray(p.line) && p.line.length > 1) Sheet.open('detail', { line: p.line, name: p.name, source: p.source, note: p.note, url: p.url, diff: p.diff }); });

  return { mount, show, hide, detent: 'half', grabber: true };
})();
