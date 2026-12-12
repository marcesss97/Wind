/* ══════════════════════════ 73 · Ansicht «Einzelhang-Check» (Sheet-Seite «check», Detent full fest) ══════════════════════════
   Eine Schlüsselstelle beurteilen (Merkblatt «Achtung Lawinen!», Einzelhang). Parameter: {spec, n, mode?} (spec: siehe CheckUI 57; n: Nummer der Stelle; mode 'plan' | 'site').
   Aufbau: Modus (Planung | Vor Ort) · Ausgangslage aus den Daten (nur lesen: Gelände, Bulletin, Risiko, Verhältnisse, Hangprofil der Stelle) ·
   Gruppen mit Angaben (einklappbar, grosse Tippflächen; Vor Ort steht «Alarmzeichen» zuoberst) · Ergebnis: Vorschlag mit Gründen (Check.suggest), Ergebnis frei wählen,
   Massnahmen aus dem Merkblatt, Notiz · Speichern (Check.save, getrennt für Planung und Vor Ort). Fragen, Punkte und Texte: CFG.check; Logik: Check (48).
   Zustand S: Angaben a, Ergebnis, Massnahmen (null = Vorschlag), Notiz, offene Gruppen, Entwürfe je Modus. */
const ViewCheck = (() => {
  const C = CFG.check, M = Merkblatt, esc = U.esc;
  const ZONE_CLS = (z) => `z${z == null ? 0 : z}`;
  let root, bodyEl, subEl, S = null;
  const q = (sel) => U.$(sel, bodyEl);

  /* ── Zustand ── */
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const siteOnly = new Set(C.groups.flatMap((g) => g.items).filter((i) => i.site).map((i) => i.k));
  function todayAlarm() {   // Alarmzeichen von heute aus «Vor Ort» (nur lesen)
    const v = U.store.get('vorort', null);
    return v && v.day === U.zurichDay() && Array.isArray(v.alarm) ? v.alarm.filter((id) => M.alarm.some((x) => x.id === id)) : [];
  }
  function loadMode(mode) {
    const e = Check.get(S.spec.key, S.x), rec = e && e[mode], draft = S.drafts[mode];
    S.mode = mode; S.saved = rec || null; S.delArm = false; S.fromLog = false;
    if (draft) { Object.assign(S, clone(draft)); return; }
    if (rec) { S.a = clone(rec.ans); S.result = rec.result; S.measures = rec.measures && rec.measures.length ? [...rec.measures] : null; S.note = rec.note || ''; if (!S.a.alarm) S.a.alarm = []; return; }
    S.a = { alarm: [] }; S.result = null; S.measures = null; S.note = '';
    if (mode === 'site') {
      // aus der Planung übernehmen, was am Hang gleich bleibt (nicht die vor Ort beobachteten Angaben)
      if (e && e.plan) Object.entries(e.plan.ans || {}).forEach(([k, v]) => { if (k !== 'alarm' && !siteOnly.has(k)) S.a[k] = clone(v); });
      S.a.alarm = todayAlarm(); S.fromLog = S.a.alarm.length > 0;
    }
  }
  const stash = () => { S.drafts[S.mode] = clone({ a: S.a, result: S.result, measures: S.measures, note: S.note }); };
  const openFor = (mode) => ({ alarm: mode === 'site', hang: true });

  /* ── Ausgangslage (Daten, nur lesen) ── */
  const tile = (l, v, cls = '') => `<span class="ck-tile${cls ? ' ' + cls : ''}"><span>${esc(l)}</span><b>${v}</b></span>`;
  const DASH = '–';
  function profileSvg(pf) {
    const pts = pf.pts.filter((p) => p.slope != null);
    if (pts.length < 2) return '';
    const W = 320, H = 92, PL = 4, PR = 30, PT = 6, PB = 16;
    const d0 = pts[0].d, d1 = pts[pts.length - 1].d, span = Math.max(1, d1 - d0);
    const top = Math.max(45, Math.ceil((Math.max(...pts.map((p) => p.slope)) + 2) / 5) * 5);
    const X = (d) => PL + ((d - d0) / span) * (W - PL - PR), Y = (v) => PT + (1 - v / top) * (H - PT - PB);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)} ${Y(p.slope).toFixed(1)}`).join('');
    const area = `${line}L${X(d1).toFixed(1)} ${Y(0)}L${X(d0).toFixed(1)} ${Y(0)}Z`;
    const lim = [30, 35, 40].filter((v) => v < top);
    const hi = `<rect class="ck-pf-hi" x="${X(Math.max(d0, pf.d0)).toFixed(1)}" y="${PT}" width="${Math.max(2, X(Math.min(d1, pf.d1)) - X(Math.max(d0, pf.d0))).toFixed(1)}" height="${H - PT - PB}"/>`;
    const grid = lim.map((v) => `<line class="ck-pf-g${v === 30 ? ' m' : ''}" x1="${PL}" x2="${W - PR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ck-pf-t" x="${W - PR + 4}" y="${(Y(v) + 3.5).toFixed(1)}">${v}°</text>`).join('');
    const dist = (m) => (m >= 1000 ? U.fmt.km(m) : `${U.fmt.num(Math.round(m))} m`);
    return `<svg class="ck-pf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hangneigung entlang der Stelle, hervorgehoben die Schlüsselstelle">${hi}${grid}<path class="ck-pf-a" d="${area}"/><path class="ck-pf-l" d="${line}"/>
      <text class="ck-pf-t" x="${PL}" y="${H - 3}">${esc(dist(0))}</text><text class="ck-pf-t" text-anchor="end" x="${W - PR}" y="${H - 3}">${esc(dist(span))}</text></svg>`;
  }
  function dataHtml() {
    const f = S.f, z = f.zone, lvl = f.level ? Icons.levelLabel(f.level, f.sub) : 'Keine Gefahrenstufe';
    const prob = f.problem ? `${f.problem.label}, ${f.inCore ? 'im Kernbereich' : 'ausserhalb des Kernbereichs'}` : 'ohne Lawinenproblem im Bulletin';
    const head = `<div class="ck-dh"><span class="ck-ampel ${ZONE_CLS(z)}" aria-hidden="true">${z == null ? DASH : Risk.rText(f.r)}</span>
      <span class="ck-dt"><b>${z == null ? 'Risiko unbekannt' : `Risiko ${Risk.rText(f.r)} · ${esc(CFG.risk[z].name)}`}</b><span>${esc(lvl)} · ${esc(prob)}</span></span></div>`;
    const dir = f.aspect == null ? DASH : `${U.fmt.aspect(f.aspect)} <small>${esc(CFG.labels.dir[CFG.aspects8.indexOf(Risk.sector8(f.aspect))])}</small>`;
    const elev = f.elev == null ? DASH : f.elevMin != null && f.elev - f.elevMin >= 40 ? `${U.fmt.num(f.elevMin)}–${U.fmt.m(f.elev)}` : U.fmt.m(f.elev);
    const wait = f.hasEv ? DASH : '…';
    const cm = (v) => (v == null ? wait : `${U.fmt.num(v)} cm`);
    const wind = f.wind == null ? wait : `${f.windDir != null ? U.fmt.aspect(f.windDir) + ' ' : ''}${U.fmt.num(f.wind)} km/h`;
    const tiles = `<div class="ck-tiles">${tile('Neigung max.', U.fmt.deg(f.maxSteep))}${tile('Exposition', dir)}${tile('Höhe', esc(elev))}${tile('Länge', `${U.fmt.num(Math.round(f.len / 10) * 10)} m`)}
      ${tile('Gefahrenstufe', f.level ? `${f.level}${Icons.subMark(f.sub)}` : DASH)}${tile('Risiko', z == null ? DASH : `${Risk.rText(f.r)} <small>${esc(CFG.labels.zone[z])}</small>`)}
      ${tile('Wind seit Schnee', esc(wind))}${tile('Neuschnee 3 T', esc(cm(f.hn3)))}</div>`;
    const probs = f.problems.length ? `<ul class="ck-probs">${f.problems.map((p) => `<li>${Icons.problem(p.type)}<span><b>${esc(p.label)}</b><small>${esc([p.aspects.length ? Filter.valueText('aspects', p.aspects) : '', U.fmt.elevRange(p.elevMin, p.elevMax)].filter(Boolean).join(' · '))}</small><small class="${p.core ? 'core' : ''}">${p.core ? 'Hang liegt im Kernbereich' : 'Hang liegt ausserhalb des Kernbereichs'}</small></span></li>`).join('')}</ul>` : '<p class="ck-none">Das Bulletin nennt für diese Region kein Lawinenproblem mit Gelände-Bezug.</p>';
    return `${head}${tiles}<h4 class="ck-h">Lawinenprobleme im Bulletin${f.region ? ` · ${esc(f.region)}` : ''}</h4>${probs}
      <h4 class="ck-h">Hangneigung entlang der Stelle</h4>${profileSvg(Check.profile(S.spec.an, S.x))}
      <p class="ck-src">Quellen: Hangneigung swisstopo und Höhenmodell (steilste Stelle 20 × 20 m), Lawinenbulletin SLF${f.hasEv ? ', Messwerte SLF und Modell MeteoSchweiz ICON' : ''}. Nur lesen: Angaben unten sind deine.</p>`;
  }

  /* ── Gruppen mit Angaben ── */
  const btn = (k, v, text, sub, on) => `<button type="button" role="radio" aria-checked="${on}" data-q="${k}" data-v="${v}"><b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  function itemHtml(it) {
    const hintDrift = it.k === 'drift' && S.f.problems.some((p) => p.type === 'wind_slab') ? `<p class="ck-qh">Das Bulletin nennt ein Triebschnee-Problem.</p>` : '';
    if (it.type === 'alarm') {
      return `<div class="ck-q" data-item="alarm"><div class="vgroup ck-alarm">${M.alarm.map((al) => `<div class="vrow tight"><span class="vtext"><b>${esc(al.text)}</b></span><button type="button" class="vswitch" role="switch" aria-checked="false" aria-label="${esc(al.text)}" data-q="alarm" data-v="${al.id}"><i></i></button></div>`).join('')}</div>
        <p class="ck-qh" data-s="alarmnote"></p></div>`;
    }
    if (it.type === 'seg') {
      const n = it.opts.length, grid = it.cols || n;
      return `<div class="ck-q" data-item="${it.k}"><div class="ck-ql" id="ql-${it.k}">${esc(it.label)}</div><div class="vseg cols ck-seg${it.opts.some((o) => o.sub) ? ' sub' : ''}" role="radiogroup" aria-labelledby="ql-${it.k}" style="--n:${grid}">${it.opts.map((o) => btn(it.k, o.v, o.label, o.sub, false)).join('')}</div>${it.note ? `<p class="ck-qh">${esc(it.note)}</p>` : ''}</div>`;
    }
    if (it.type === 'yn') {
      const L = it.labels || ['Nein', 'Ja'];
      return `<div class="ck-q" data-item="${it.k}"><div class="ck-ql" id="ql-${it.k}">${esc(it.label)}</div><div class="vseg cols ck-seg" role="radiogroup" aria-labelledby="ql-${it.k}" style="--n:2">${btn(it.k, 'nein', L[0], '', false)}${btn(it.k, 'ja', L[1], '', false)}</div>${hintDrift}</div>`;
    }
    return `<div class="ck-q" data-item="${it.k}"${it.when ? ' data-when="' + it.when + '"' : ''}><div class="ck-ql" id="ql-${it.k}">${esc(it.label)}</div><div class="ck-chips" role="group" aria-labelledby="ql-${it.k}">${it.opts.map((o) => `<button type="button" class="ck-ch" aria-pressed="false" data-q="${it.k}" data-v="${o.v}">${esc(o.label)}</button>`).join('')}</div></div>`;
  }
  function groupHtml(g) {
    const lead = g.id === 'alarm' && S.mode === 'plan' ? 'Nur vor Ort zu beobachten' : g.lead;
    return `<section class="ck-grp" data-g="${g.id}"><button type="button" class="ck-gh" data-gh="${g.id}" aria-expanded="false"><span class="ck-gt"><b>${esc(g.title)}</b><small data-sum="${g.id}">${esc(lead)}</small></span>${Icons.ui('down', 18, 'ck-chev')}</button>
      <div class="ck-gb" hidden>${g.items.map(itemHtml).join('')}</div></section>`;
  }
  function summary(g) {
    const out = [];
    for (const it of g.items) {
      if (it.when && S.a[it.when] !== 'ja') continue;
      const v = S.a[it.k];
      if (it.type === 'alarm') { if (S.a.alarm.length) out.push(`${S.a.alarm.length} beobachtet`); else if (S.mode === 'site') out.push('keine beobachtet'); continue; }
      if (it.type === 'multi') { if (v && v.length) out.push(v.map((x) => it.opts.find((o) => o.v === x).label).join(', ')); continue; }
      if (v == null) continue;
      out.push(it.type === 'yn' ? (it.sum ? it.sum[v === 'ja' ? 1 : 0] : v) : it.opts.find((o) => o.v === v).label);
    }
    return out.join(' · ');
  }

  /* ── Ergebnis ── */
  const pts = (v) => `${v > 0 ? '+' : ''}${U.fmt.num(v, Number.isInteger(v) ? 0 : 1)}`;
  function resultHtml() {
    const sg = S.sg = Check.suggest(S.f, S.a, S.mode), R = Check.RES[sg.level];
    const rows = sg.rows.map((r) => `<tr><td><span>${esc(r.text)}</span><small>${esc(r.why)}</small></td><td class="num">${pts(r.pts)}</td></tr>`).join('');
    const tiles = C.results.map((r) => `<button type="button" class="ck-rt ck-${r.v}" role="radio" aria-checked="${S.result === r.v}" data-res="${r.v}">${Icons.ui(r.ico, 22)}<b>${esc(r.label)}</b><small>${esc(r.hint)}</small>${sg.level === r.v ? '<i class="ck-sugtag">Vorschlag</i>' : ''}</button>`).join('');
    const ms = Check.measureList(), cur = S.measures || Check.measuresFor(S.a), rec = new Set(Check.measuresFor(S.a));
    const measures = S.result === 'measures' ? `<h4 class="ck-h">Massnahmen festlegen</h4><div class="vgroup ck-ms">${ms.map((m) => `<button type="button" class="vrow tight ck-m" role="checkbox" aria-checked="${cur.includes(m.id)}" data-meas="${m.id}"><span class="ck-box">${Icons.ui('check', 14)}</span><span class="vtext"><b>${esc(m.text)}</b>${rec.has(m.id) ? '<span class="ck-rec">empfohlen</span>' : ''}</span></button>`).join('')}</div>
      <p class="ck-qh">Massnahmen kombinieren, um das Risiko zu senken (${esc(M.source)}).</p>` : '';
    const detour = S.result === 'no' ? `<div class="ck-detour">${Icons.ui('route', 18)}<span>${esc(C.detour)}</span>${S.spec.openRoute ? '<button type="button" class="vbare" data-act="route">Route optimieren</button>' : ''}</div>` : '';
    return `<section class="ck-card ck-res"><h3 class="ck-ch3">Ergebnis</h3>
      <div class="ck-sug ck-${sg.level}"><span class="ck-sugi">${Icons.ui(R.ico, 22)}</span><span><b>Vorschlag: ${esc(R.label)}</b><small>Summe ${U.fmt.num(sg.score, 1)} · ab ${C.limit.measures} mit Massnahmen, ab ${C.limit.no} verzichten</small></span></div>
      <details class="ck-why" open><summary>Warum dieser Vorschlag</summary><table class="ck-wt"><tbody>${rows}<tr class="sum"><td>Summe</td><td class="num">${U.fmt.num(sg.score, 1)}</td></tr></tbody></table>
        ${sg.open.length ? `<p class="ck-open">Noch offen, zählt nicht mit: ${esc(sg.open.join(', '))}.</p>` : ''}</details>
      <h4 class="ck-h">Dein Ergebnis</h4><div class="ck-pick" role="radiogroup" aria-label="Ergebnis">${tiles}</div>
      ${measures}${detour}
      <label class="ck-note"><span class="ck-ql">Notiz</span><textarea rows="2" maxlength="400" placeholder="z. B. Umgehung über den Rücken, Abstand 30 m" aria-label="Notiz">${esc(S.note)}</textarea></label>
      <p class="ck-disc">${Icons.ui('info', 16)}<span>${esc(C.disclaimer)}</span></p></section>`;
  }
  function footHtml() {
    const rec = S.saved, ok = !!S.result;
    const info = rec ? `Gespeichert: ${Check.modeLabel(S.mode)}, ${U.fmt.date(rec.at)} ${U.fmt.time(rec.at)} · ${Check.label(rec.result)}` : ok ? `${Check.modeLabel(S.mode)}: bereit zum Speichern` : 'Ergebnis wählen, dann speichern';
    return `<div class="ck-fi">${esc(info)}</div><div class="ck-fb"><button type="button" class="vcta" data-act="save" aria-disabled="${!ok}">${rec ? 'Beurteilung aktualisieren' : 'Beurteilung speichern'}</button>
      ${rec ? `<button type="button" class="ck-del${S.delArm ? ' arm' : ''}" data-act="del">${S.delArm ? 'Wirklich löschen?' : 'Löschen'}</button>` : ''}</div>`;
  }

  /* ── Anzeige aktualisieren (Zustand → Bedienelemente) ── */
  function paint() {
    if (!S) return;
    U.$$('[data-q]', bodyEl).forEach((b) => {
      const k = b.dataset.q, v = b.dataset.v, a = S.a[k];
      const on = k === 'alarm' ? S.a.alarm.includes(v) : Array.isArray(a) ? a.includes(v) : a === v;
      if (b.classList.contains('ck-ch')) b.setAttribute('aria-pressed', String(on)); else b.setAttribute('aria-checked', String(on));
    });
    U.$$('[data-when]', bodyEl).forEach((el) => { el.hidden = S.a[el.dataset.when] !== 'ja'; });
    C.groups.forEach((g) => { const el = q(`[data-sum="${g.id}"]`); if (el) { const t = summary(g); el.textContent = t || (g.id === 'alarm' && S.mode === 'plan' ? 'Nur vor Ort zu beobachten' : g.lead); el.classList.toggle('set', !!t); } });
    const n = q('[data-s="alarmnote"]');
    if (n) n.textContent = S.fromLog ? 'Aus «Vor Ort» von heute übernommen.' : '';
    q('[data-s="res"]').innerHTML = resultHtml();
    q('[data-s="foot"]').innerHTML = footHtml();
  }
  const setOpen = (gid, on) => {
    const sec = q(`[data-g="${gid}"]`); if (!sec) return;
    U.$('.ck-gh', sec).setAttribute('aria-expanded', String(on)); U.$('.ck-gb', sec).hidden = !on;
  };

  function build() {
    const site = S.mode === 'site', groups = C.groups, alarm = groups.find((g) => g.id === 'alarm');
    const modeSeg = Controls.segment({ label: 'Art der Beurteilung', options: C.modes, value: S.mode, cols: true, onChange: (m) => { if (m === S.mode) return; stash(); loadMode(m); build(); } });
    bodyEl.innerHTML = `<div class="ck-mode" data-s="mode"></div><p class="ck-lead">${site ? 'Vor Ort: zuerst Alarmzeichen, dann den Hang beurteilen.' : 'Planung: Angaben aus Karte und Bulletin, die du kennst. Vor Ort lässt sich der Check wiederholen.'}</p>
      ${site ? groupHtml(alarm) : ''}
      <section class="ck-card ck-data" data-s="data">${dataHtml()}</section>
      ${groups.filter((g) => g.id !== 'alarm').map(groupHtml).join('')}${site ? '' : groupHtml(alarm)}
      <div data-s="res"></div><div class="ck-foot" data-s="foot"></div>`;
    q('[data-s="mode"]').appendChild(modeSeg.el);
    const open = openFor(S.mode);
    C.groups.forEach((g) => setOpen(g.id, !!open[g.id] || !!S.open[g.id]));
    paint();
  }

  async function loadEv() {
    const my = S;
    try {
      const ctx = await Conditions.context();
      if (S !== my || my.f.hasEv) return;
      const ev = Finder.evaluate(ctx, my.spec.an, { day: Timeline.day(), travelMin: null, filter: Filter.get(), pref: Filter.get().pref });
      my.f = Check.facts(my.spec.an, my.x, ev);
      if (S === my) { q('[data-s="data"]').innerHTML = dataHtml(); paint(); }
    } catch { /* Verhältnisse fehlen: Kacheln bleiben leer, der Vorschlag rechnet ohne Neuschnee */ }
  }

  /* ── Ereignisse ── */
  function onClick(e) {
    if (!S) return;
    const gh = e.target.closest('[data-gh]');
    if (gh) { const open = gh.getAttribute('aria-expanded') !== 'true'; setOpen(gh.dataset.gh, open); S.open[gh.dataset.gh] = open; return; }
    const qb = e.target.closest('[data-q]');
    if (qb) {
      const k = qb.dataset.q, v = qb.dataset.v, it = Check.item(k);
      if (k === 'alarm') S.a.alarm = S.a.alarm.includes(v) ? S.a.alarm.filter((x) => x !== v) : [...S.a.alarm, v];
      else if (it.type === 'multi') { const cur = S.a[k] || []; S.a[k] = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]; }
      else S.a[k] = v;
      if (k === 'alarm') S.fromLog = false;
      if (S.measures && S.result === 'measures') S.measures = S.measures.filter((id) => C.measures.some((m) => m.id === id));
      paint();
      return;
    }
    const rs = e.target.closest('[data-res]');
    if (rs) { S.result = rs.dataset.res; paint(); return; }
    const ms = e.target.closest('[data-meas]');
    if (ms) { const cur = S.measures || Check.measuresFor(S.a), id = ms.dataset.meas; S.measures = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]; paint(); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'save') save();
    else if (act.dataset.act === 'del') {
      if (!S.delArm) { S.delArm = true; q('[data-s="foot"]').innerHTML = footHtml(); return; }
      Check.remove(S.spec.key, S.x, S.mode);
      MapView.toast('Beurteilung gelöscht');
      Sheet.back();
    } else if (act.dataset.act === 'route' && S.spec.openRoute) S.spec.openRoute();
  }
  function save() {
    if (!S.result) { MapView.toast('Zuerst ein Ergebnis wählen', { error: true }); return; }
    const sg = S.sg || Check.suggest(S.f, S.a, S.mode);
    const note = (U.$('.ck-note textarea', bodyEl) || { value: S.note }).value.trim();
    const rec = { result: S.result, suggest: sg.level, score: sg.score, ans: clone(S.a), measures: S.result === 'measures' ? [...(S.measures || Check.measuresFor(S.a))] : [], note };
    Check.save(S.spec.key, S.spec.name, S.x, S.mode, rec, S.spec.cruxes.length);
    MapView.toast(`Schlüsselstelle ${S.x.n}: ${Check.label(S.result)} gespeichert`);
    S = null;
    Sheet.back();
  }

  function mount(el) {
    root = el;
    const sc = Sheet.scaffold(el, { title: 'Einzelhang-Check' });
    sc.title.classList.add('ck-title');
    sc.title.innerHTML = 'Einzelhang-Check<small class="ck-sub"></small>';
    subEl = U.$('.ck-sub', sc.title);
    bodyEl = sc.body; bodyEl.classList.add('ck-body');
    bodyEl.addEventListener('click', onClick);
    bodyEl.addEventListener('input', (e) => { if (S && e.target.matches('.ck-note textarea')) S.note = e.target.value; });
  }
  function show(params = {}) {
    if (S && S.params === params) { paint(); return; }          // zurück von «Route optimieren»: Zustand behalten
    const spec = params.spec, x = spec && spec.cruxes.find((c) => c.n === params.n);
    if (!x) { bodyEl.innerHTML = Blocks.empty('Diese Schlüsselstelle ist nicht mehr vorhanden.'); S = null; return; }
    const e = Check.get(spec.key, x);
    S = { params, spec, x, f: Check.facts(spec.an, x, spec.ev), drafts: {}, open: {}, a: { alarm: [] }, result: null, measures: null, note: '', saved: null, delArm: false, fromLog: false, sg: null };
    loadMode(params.mode || (e && e.site ? 'site' : 'plan'));
    subEl.textContent = `Schlüsselstelle ${x.n} · ${spec.name}`;
    build();
    bodyEl.closest('.page-body').scrollTop = 0;
    if (!S.f.hasEv) loadEv();
  }
  function hide() { if (S) stash(); }

  return { mount, show, hide, detent: 'full', lock: 'full', grouped: true };
})();
