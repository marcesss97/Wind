/* ══════════════════════════ 60 · Panel «Lage» (Referenz für weitere Panels) ══════════════════════════
   Gewählter Punkt → Bulletin-Region, Gefahrenstufe, Lawinenprobleme, Texte, Messwerte, Wetter, Webcams, Unfälle.
   Gerüst für Panels: mount(el) einmal, show() bei jedem Aktivieren; gemeinsame Bausteine in Blocks (card, section, fill, …). */
const PanelLage = (() => {
  const { card, section, skel, empty, failure, meta, fill } = Blocks;
  const NEAR_KM = 25, STEP_H = 6, SPAN_H = 36;
  let root = null, point = null, seq = 0, dirty = true, visible = false;

  /* ── Bulletin ── */
  // Probleme mit gleicher Stufe, Expositionen und Höhenlage teilen sich eine Karte (wie im SLF-Bulletin)
  function groupProblems(problems) {
    const groups = new Map();
    for (const p of problems.filter((x) => x.type)) {
      const k = [p.level, p.sub, p.aspects.join(','), p.elevMin, p.elevMax].join('|');
      (groups.get(k) || groups.set(k, []).get(k)).push(p);
    }
    return [...groups.values()];
  }
  function problemCard(ps) {
    const p = ps[0], lv = p.level || 0, where = p.aspects.length || p.elevMin != null || p.elevMax != null;
    const texts = [...new Set(ps.map((x) => x.comment || x.coreText).filter(Boolean))];
    const icons = ps.map((x) => Icons.problem(x.type)).join('');
    return `<div class="problem-card lv-${lv}">
      <div class="pc-head">${U.esc(lv ? Icons.levelLabel(p.level, p.sub) : p.label)}</div>
      ${where ? `<div class="pc-where">${Icons.rose(p.aspects)}${Icons.elev(p.elevMin, p.elevMax)}<span class="val">${U.esc(U.fmt.elevRange(p.elevMin, p.elevMax))}</span></div>` : ''}
      <div class="pc-body"><div class="pc-icons">${icons}</div><div class="grow"><div class="pc-name">${U.esc(ps.map((x) => x.label).join(', '))}</div>${texts.map((t) => `<div class="pc-text prose">${Blocks.sanitize(t)}</div>`).join('')}</div></div>
    </div>`;
  }
  // Lawinenprobleme einer Region als Karten (für das Tourdetail)
  const problemsHtml = (region) => groupProblems(region.problems).map(problemCard).join('');
  function bulletinHtml(b, region) {
    if (!region) return card(empty('Für diesen Ort gibt es kein Lawinenbulletin. Der Punkt liegt ausserhalb der Bulletin-Regionen.'));
    const lv = region.level;
    let h = `<div class="danger-card lv-${lv}"><div class="danger-head">${Icons.danger(lv, region.sub)}<span class="danger-word">${U.esc(Icons.levelName(lv))}</span></div></div>`;
    h += problemsHtml(region);
    const t = region.texts;
    const text = (title, html) => (html ? section(title, card(`<div class="prose">${html}</div>`)) : '');
    const weather = [t.weather && Blocks.sanitize(t.weather), t.review && `<h4>Rückblick</h4>${Blocks.sanitize(t.review)}`].filter(Boolean).join('');
    return h + text('Schneedecke', Blocks.sanitize(t.snowpack)) + text('Tendenz', Blocks.sanitize(t.tendency)) + text('Wetter', weather);
  }
  // Gefahr am Punkt (Kernzone des Problems berücksichtigt)
  function pointLevel(region, terrain) {
    if (!region || !region.level || !terrain || terrain.elev == null) return '';
    const lv = Risk.levelAt(region, terrain.aspect, terrain.elev);
    if (lv.g == null) return '';
    const { level, sub } = Risk.split(lv.g);
    return `Gefahr am Punkt: <b>${U.esc(Icons.levelLabel(level, sub))}</b>${lv.inCore ? '' : ' (ausserhalb der Kernzone)'}`;
  }

  /* ── Messwerte in der Nähe ── */
  async function stationsHtml(p) {
    await Stations.load();
    const list = Stations.near(p.lat, p.lon, { n: 5, km: NEAR_KM });
    return list.length ? list.map(Blocks.stationCard).join('') : empty(`Keine Messstation im Umkreis von ${NEAR_KM} km.`);
  }

  /* ── Wetter am Punkt: nächste 36 h in 6-h-Blöcken ── */
  async function weatherHtml(p, ele) {
    const w = await Weather.forecast(p.lat, p.lon, ele);
    const h0 = Math.floor(Date.now() / 3600e3) * 3600e3, rows = [];
    for (let t = h0; t < h0 + SPAN_H * 3600e3; t += STEP_H * 3600e3) {
      const part = w.hours.filter((x) => x.t >= t && x.t < t + STEP_H * 3600e3);
      if (!part.length) continue;
      const avg = (k) => { const v = part.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const max = (k) => { const v = part.map((x) => x[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
      rows.push({ t, temp: avg('temp'), fzl: avg('fzl'), wind: avg('wind'), gust: max('gust'), snow: part.reduce((a, x) => a + (x.snow || 0), 0) });
    }
    if (!rows.length) return empty('Keine Prognosedaten für diesen Zeitraum.');
    let prevDay = '';
    const body = rows.map((r) => {
      const day = U.fmt.date(r.t), first = day !== prevDay;
      prevDay = day;
      return `<tr><td><b>${U.fmt.time(r.t)}</b>${first ? `<div class="muted t-xs">${U.esc(day)}</div>` : ''}</td>
        <td class="num">${Blocks.dot('temp', r.temp)}${U.fmt.num(r.temp, 1)} °C</td>
        <td class="num">${U.fmt.m(r.fzl)}</td>
        <td class="num">${Blocks.dot('wind', r.wind)}${U.fmt.num(r.wind)}</td>
        <td class="num">${U.fmt.num(r.gust)}</td>
        <td class="num">${r.snow >= 0.05 ? U.fmt.num(r.snow, 1) + ' cm' : '–'}</td></tr>`;
    }).join('');
    return `<div class="card-sub">Prognose für ${U.fmt.m(ele)} · ${U.esc(Weather.modelName(w.model))}, Stundenwerte über je ${STEP_H} h gemittelt</div>
      <table class="tbl tbl-spaced"><thead><tr><th>Zeit</th><th class="num">Temp.</th><th class="num">0°-Grenze</th><th class="num">Wind</th><th class="num">Böen</th><th class="num">Schnee</th></tr></thead><tbody>${body}</tbody></table>
      <div class="muted t-xs tbl-spaced">Wind und Böen in km/h, Neuschnee je Block.</div>`;
  }

  async function webcamsHtml(p) {
    return Blocks.webcams(await Webcams.near(p.lat, p.lon, { km: NEAR_KM, n: 6 }), 'entfernt', `Keine Webcam im Umkreis von ${NEAR_KM} km.`);
  }

  async function accidentsHtml(p) {
    const list = (await Accidents.load()).map((a) => ({ ...a, dist: U.geo.dist(p, a) })).filter((a) => a.dist <= NEAR_KM * 1000).sort((a, b) => b.date - a.date).slice(0, 6);
    return list.length
      ? `<ul class="list">${list.map((a) => `<li><span class="ic">${Icons.icon('warning')}</span><div class="li-main"><div class="li-title">${U.fmt.date(a.date)}${a.activity ? ' · ' + U.esc(a.activity) : ''}</div><div class="li-sub">${a.caught} erfasst · ${a.buried} verschüttet · ${a.dead} tot · ${U.fmt.km(a.dist)} entfernt${a.ele ? ' · ' + U.fmt.m(a.ele) : ''}</div></div></li>`).join('')}</ul>`
      : empty(`Keine gemeldeten Unfälle der Saison${Accidents.season ? ' ' + Accidents.season : ''} im Umkreis von ${NEAR_KM} km.`);
  }

  /* ── Aufbau ── */
  async function render() {
    if (!root) return;
    dirty = false;
    const my = ++seq, p = point;
    root.innerHTML = `<div class="stack-sm"><h2 class="panel-title" data-s="title">Wird geladen …</h2><div class="coord" data-s="coord">${U.fmt.num(p.lat, 3)}° N, ${U.fmt.num(p.lon, 3)}° O</div><div class="coord" data-s="here"></div></div>
      <div class="meta" data-s="meta"></div>
      <div class="stack" data-s="bulletin">${skel(4)}</div>
      <div data-s="stations"></div><div data-s="weather"></div><div data-s="webcams"></div><div data-s="accidents"></div>`;
    const q = (k) => U.$(`[data-s="${k}"]`, root);

    // Gelände (Höhe für das Wetter) und Bulletin parallel
    const terrainP = Terrain.at(p.lat, p.lon).catch(() => null);
    const bulP = Bulletin.load().then((b) => ({ b, region: Bulletin.regionAt(p.lat, p.lon) }));
    bulP.then(({ b, region }) => {
      if (my !== seq) return;
      q('title').textContent = region ? region.name : 'Ausserhalb des Bulletins';
      q('meta').innerHTML = meta('Gültig ab', U.fmt.dt(b.validFrom)) + meta('Gültig bis', U.fmt.dt(b.validTo)) + meta('Nächstes Update', U.fmt.dt(b.nextUpdate));
      q('bulletin').innerHTML = bulletinHtml(b, region);
    }).catch((e) => {
      if (my !== seq) return;
      q('title').textContent = 'Lawinenbulletin';
      q('bulletin').innerHTML = card(failure(e.message));
      Blocks.onRetry(q('bulletin'), render);
    });
    Promise.all([terrainP, bulP.catch(() => null)]).then(([t, r]) => {
      if (my !== seq) return;
      const bits = [];
      if (t && t.elev != null) { bits.push(U.fmt.m(t.elev)); if (t.slope != null) bits.push(`Hang ${U.fmt.deg(t.slope)}`); if (t.aspect != null) bits.push(U.fmt.aspect(t.aspect)); }
      q('coord').textContent = `${U.fmt.num(p.lat, 3)}° N, ${U.fmt.num(p.lon, 3)}° O` + (bits.length ? ' · ' + bits.join(' · ') : '');
      q('here').innerHTML = r ? pointLevel(r.region, t) : '';
    });
    const current = () => my === seq;
    fill(q('stations'), 'Messwerte in der Nähe', () => stationsHtml(p), current);
    fill(q('webcams'), 'Webcams', () => webcamsHtml(p), current);
    fill(q('accidents'), 'Lawinenunfälle der Saison in der Nähe', () => accidentsHtml(p), current);
    fill(q('weather'), 'Wetter am Punkt', async () => { const t = await terrainP; return weatherHtml(p, t && t.elev != null ? t.elev : NaN); }, current);
  }

  function setPoint(p) {
    point = { lat: p.lat, lon: p.lon };
    U.store.set('point', point);
    dirty = true;
    if (visible) render();
  }

  function mount(el) {
    root = el;
    const saved = U.store.get('point', null);
    if (saved && Number.isFinite(saved.lat)) point = saved;
    else { const c = MapView.map.getCenter(); point = { lat: c.lat, lon: c.lng }; }
    U.bus.on('point', setPoint);
  }
  function show() {
    visible = true;
    if (dirty && point) render();
  }
  const hide = () => { visible = false; };

  return { mount, show, hide, problemsHtml };
})();
