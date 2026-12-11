/* ══════════════════════════ 67 · Ansicht «Parameter» (Sheet-Seite, voll, Filter der Tourensuche) ══════════════════════════
   Kopf «Zurücksetzen · Parameter · Fertig», Preset-Chips (CFG.filter.presets + «Eigene»), vier Gruppen mit Zeilen
   (Bezeichnung, Wert, Pill «Grenze»/«Vorliebe»), Tippen auf eine Zeile klappt den Editor auf, unten «N Touren anzeigen».
   Logik ausschliesslich im Modul Filter (get, set, setHard, preset, reset, activeCount, label, valueText); Ereignis 'filter:changed'. */
const ViewFilter = (() => {
  const FC = CFG.filter, A8 = CFG.aspects8, rad = U.geo.rad;
  const VF = CFG.views.filter;                             // range, onDefault, groups, levels, snowDays, risks
  const RANGE = VF.range, ON_DEFAULT = VF.onDefault, GROUPS = VF.groups, DIR_NAME = CFG.labels.dir, LEVELS = VF.levels, SNOW_DAYS = VF.snowDays, RISKS = VF.risks;
  const SLOPES = FC.slopeClasses.map((c) => ({ v: c.k, label: c.k }));
  const minus = (n) => String(n).replace('-', '−');

  let root, bodyEl, chipsEl, ctaEl, resetEl;
  const rows = {};                 // k → {el, btn, fv, pill, ed, sw, sync}
  let openKey = null, update = null;

  const st = () => Filter.get();
  const val = (k) => st().params[k].v;
  const enableValue = (k) => (FC.defaults[k] && FC.defaults[k].v != null ? FC.defaults[k].v : ON_DEFAULT[k]);
  const setOn = (k, on) => Filter.set(k, on ? enableValue(k) : null);

  /* ── Wertetexte ── */
  const fvText = {
    asc: (v) => (v[0] > 0 && v[1] != null ? `${v[0]}–${v[1]} Hm` : v[0] > 0 ? `ab ${v[0]} Hm` : `bis ${v[1]} Hm`),
    upTime: (v) => Filter.valueText('upTime', v),
    travel: (v) => `≤ ${U.fmt.dur(v.maxMin)}`,
    newSnow: (v) => `≥ ${v.min} cm`,
    tSnow: (v) => Filter.valueText('tSnow', v),
    tAfter: (v) => Filter.valueText('tAfter', v),
    wind: (v) => Filter.valueText('wind', v),
    risk: (v) => Filter.valueText('risk', v),
  };

  /* ── Expositionsrose: klein (Zeile) und gross (Editor, 8 echte Buttons) ── */
  const pol = (cx, cy, r, deg) => [cx + r * Math.sin(deg * rad), cy - r * Math.cos(deg * rad)];
  const f2 = (n) => Math.round(n * 100) / 100;
  function miniRose(list) {
    const on = new Set(list || []);
    const wedges = A8.map((a, i) => {
      const [x0, y0] = pol(30, 30, 22, i * 45 - 22.5), [x1, y1] = pol(30, 30, 22, i * 45 + 22.5);
      return `<path class="w${on.has(a) ? ' on' : ''}" d="M30 30 L${f2(x0)} ${f2(y0)} A22 22 0 0 1 ${f2(x1)} ${f2(y1)} Z"/>`;
    }).join('');
    return `<svg class="mini-rose" width="50" height="50" viewBox="0 0 60 60" role="img" aria-label="Exposition: ${U.esc(list && list.length ? list.map((a) => CFG.aspectDe[a]).join(', ') : 'alle')}">${wedges}<text x="30" y="7">N</text></svg>`;
  }
  function bigRose(onToggle) {
    const wrap = U.h('<div class="rose-wrap" role="group" aria-label="Expositionen wählen"></div>');
    const R = 92, C = 100, buttons = [];
    A8.forEach((a, i) => {
      const [x0, y0] = pol(C, C, R, i * 45 - 22.5), [x1, y1] = pol(C, C, R, i * 45 + 22.5), [tx, ty] = pol(C, C, 64, i * 45);
      const arc = Array.from({ length: 9 }, (_, t) => { const [x, y] = pol(C, C, R, i * 45 - 22.5 + (45 * t) / 8); return `${f2(x / 2)}% ${f2(y / 2)}%`; }).join(', ');
      const b = U.h(`<button type="button" class="rb" role="checkbox" aria-checked="false" aria-label="${DIR_NAME[i]}" style="clip-path: polygon(50% 50%, ${arc})">
        <svg viewBox="0 0 200 200" aria-hidden="true"><path class="w" d="M${C} ${C} L${f2(x0)} ${f2(y0)} A${R} ${R} 0 0 1 ${f2(x1)} ${f2(y1)} Z"/><text class="t" x="${f2(tx)}" y="${f2(ty)}">${CFG.aspectDe[a]}</text></svg></button>`);
      b.addEventListener('click', () => onToggle(a));
      wrap.appendChild(b); buttons.push(b);
    });
    return { el: wrap, set(list) { const on = new Set(list || []); buttons.forEach((b, i) => b.setAttribute('aria-checked', String(on.has(A8[i])))); } };
  }

  /* ── Zeilen ── */
  const scale = (a, b) => `<div class="fed-sc"><span>${a}</span><span>${b}</span></div>`;
  function slider(k, label, wrap, fmtMin, fmtMax) {
    const [min, max, step] = RANGE[k];
    const cur = () => val(k);
    const r = Controls.range({ min, max, step, value: min, label, onInput: (v) => { const c = cur(); Filter.set(k, wrap(v, c)); } });
    const box = U.h('<div class="fed-sl"></div>');
    box.appendChild(r.el);
    box.insertAdjacentHTML('beforeend', scale(fmtMin, fmtMax));
    return { el: box, set: r.set };
  }

  // Spezifikation je Parameter: inline (Steuerung in der Zeile), editor (aufklappbar), sync(v, st)
  function spec(k) {
    switch (k) {
      case 'asc': {
        const r = Controls.range2({ min: RANGE.asc[0], max: RANGE.asc[1], step: RANGE.asc[2], value: [0, 2000], label: 'Aufstieg in Höhenmetern', onInput: ([lo, hi]) => Filter.set('asc', lo === RANGE.asc[0] && hi === RANGE.asc[1] ? null : [lo, hi === RANGE.asc[1] ? null : hi]) });
        const el = U.h('<div></div>'); el.appendChild(r.el); el.insertAdjacentHTML('beforeend', scale(`${RANGE.asc[0]} Hm`, `${RANGE.asc[1]} Hm und mehr`));
        return { editor: [el], sync: (v) => { if (v) r.set([v[0], v[1] == null ? RANGE.asc[1] : v[1]]); } };
      }
      case 'upTime': {
        const s = slider('upTime', 'Aufstiegszeit höchstens', (v) => v, '1 h', '8 h');
        return { editor: [s.el], sync: (v) => { if (v != null) s.set(v); } };
      }
      case 'travel': {
        const seg = Controls.segment({ label: 'Anreise mit', options: [{ v: 'car', label: 'Auto' }, { v: 'pt', label: 'ÖV' }], value: null, cls: 'sm', onChange: (m) => { const c = val('travel'); Filter.set('travel', { mode: m, maxMin: c ? c.maxMin : ON_DEFAULT.travel.maxMin }); } });
        const s = slider('travel', 'Anreise höchstens', (v, c) => ({ mode: c ? c.mode : ON_DEFAULT.travel.mode, maxMin: v }), '15 min', '5 h');
        return { inline: seg.el, tall: true, editor: [s.el], sync: (v) => { seg.set(v ? v.mode : null); if (v) s.set(v.maxMin); } };
      }
      case 'aspects': {
        const rose = bigRose((a) => {
          const cur = val('aspects') || [], next = cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a];
          Filter.set('aspects', next.length ? A8.filter((x) => next.includes(x)) : null);
        });
        const all = U.h('<button type="button" class="vchip">Alle Expositionen</button>');
        all.addEventListener('click', () => Filter.set('aspects', [...A8]));
        const lee = Controls.toggle({ label: 'Leehänge meiden', onChange: (on) => Filter.set('lee', on) });
        const leePill = U.h('<button type="button" class="pill soft"></button>');
        leePill.addEventListener('click', () => Filter.setHard('lee', !st().params.lee.hard));
        const leeLine = U.h('<div class="fed-line"><span>Leehänge meiden</span><span class="fed-ctl" style="display:flex;align-items:center;gap:14px"></span></div>');
        U.$('.fed-ctl', leeLine).append(leePill, lee.el);
        const allWrap = U.h('<div style="display:flex;justify-content:center"></div>'); allWrap.appendChild(all);
        const miniHost = U.h('<span style="display:contents"></span>');
        return {
          inline: miniHost, editor: [rose.el, allWrap, leeLine], tall: true, sub: true,
          sync: (v, s, r) => {
            miniHost.innerHTML = miniRose(v);
            rose.set(v);
            const lv = s.params.lee;
            lee.set(!!lv.v); leePill.hidden = !lv.v; leePill.textContent = lv.hard ? 'Grenze' : 'Vorliebe'; leePill.className = `pill ${lv.hard ? 'hard' : 'soft'}`;
            leePill.setAttribute('aria-label', `Leehänge meiden: ${lv.hard ? 'Grenze' : 'Vorliebe'}, umschalten`);
            r.setSub(v == null ? 'egal' : `${Filter.valueText('aspects', v)}${lv.v ? ' · Leehänge meiden' : ''}`);
          },
        };
      }
      case 'slope': {
        const seg = Controls.segment({ label: 'Hangneigung', options: SLOPES, value: null, cls: 'sm', onChange: (v) => Filter.set('slope', v) });
        return { inline: seg.el, tall: true, editor: [], sync: (v) => seg.set(v) };
      }
      case 'newSnow': {
        const seg = Controls.segment({ label: 'Zeitraum Neuschnee in Tagen', options: SNOW_DAYS.map((d) => ({ v: d, label: `${d} T` })), value: null, cls: 'sm', onChange: (d) => { const c = val('newSnow'); Filter.set('newSnow', { days: d, min: c ? c.min : ON_DEFAULT.newSnow.min }); } });
        const s = slider('newSnow', 'Neuschnee mindestens in Zentimetern', (v, c) => ({ days: c ? c.days : ON_DEFAULT.newSnow.days, min: v }), '0 cm', `${RANGE.newSnow[1]} cm`);
        return { inline: seg.el, tall: true, editor: [s.el], sync: (v) => { seg.set(v ? v.days : null); if (v) s.set(v.min); } };
      }
      case 'tSnow': {
        const s = slider('tSnow', 'Temperatur im Schneefall höchstens', (v) => v, minus(`${RANGE.tSnow[0]} °C`), '0 °C');
        return { editor: [s.el], sync: (v) => { if (v != null) s.set(v); } };
      }
      case 'tAfter': {
        const s = slider('tAfter', 'Wärme seit dem Schneefall höchstens', (v) => v, minus(`${RANGE.tAfter[0]} °C`), `+${RANGE.tAfter[1]} °C`);
        return { editor: [s.el], sync: (v) => { if (v != null) s.set(v); } };
      }
      case 'wind': {
        const s = slider('wind', 'Wind seit dem Schneefall höchstens', (v) => v, `${RANGE.wind[0]} km/h`, `${RANGE.wind[1]} km/h`);
        return { editor: [s.el], sync: (v) => { if (v != null) s.set(v); } };
      }
      case 'level': {
        const box = U.h('<div class="lvs" role="radiogroup" aria-label="Gefahrenstufe höchstens"></div>');
        const btns = LEVELS.map((l) => {
          const b = U.h(`<button type="button" class="lvbox lv-${l}" role="radio" aria-checked="false" aria-label="Stufe ${l}">${l}</button>`);
          b.addEventListener('click', () => Filter.set('level', l));
          box.appendChild(b); return b;
        });
        return { inline: box, tall: true, editor: [], sync: (v) => btns.forEach((b, i) => { const l = LEVELS[i]; b.classList.toggle('dim', v == null || l > v); b.classList.toggle('sel', l === v); b.setAttribute('aria-checked', String(l === v)); }) };
      }
      case 'risk': {
        const seg = Controls.segment({ label: 'Risiko der Route höchstens', options: RISKS, value: 1, cols: true, onChange: (v) => Filter.set('risk', v) });
        return { editor: [seg.el], sync: (v) => { if (v != null) seg.set(Math.min(v, 1)); } };
      }
    }
    return { editor: [], sync() {} };
  }

  function buildRow(k) {
    const sp = spec(k), id = Controls.id('fed');
    const el = U.h(`<div class="frow" data-k="${k}"><div class="frow-line${sp.tall ? ' tall' : ''}">
      <button type="button" class="frow-btn" aria-expanded="false" aria-controls="${id}"><span class="fl"></span><span class="fsub" hidden></span></button>
      <span class="fv"></span><button type="button" class="pill" hidden></button></div>
      <div class="fed" id="${id}" inert><div class="fed-in"><div class="fed-pad"></div></div></div></div>`);
    const line = U.$('.frow-line', el), btn = U.$('.frow-btn', el), fv = U.$('.fv', el), pill = U.$('.pill', el), ed = U.$('.fed', el), pad = U.$('.fed-pad', el), subEl = U.$('.fsub', el);
    U.$('.fl', el).textContent = Filter.label(k);
    if (sp.inline) line.insertBefore(sp.inline, fv);
    (sp.editor || []).forEach((x) => pad.appendChild(x));
    const sw = Controls.toggle({ label: `${Filter.label(k)} berücksichtigen`, onChange: (on) => setOn(k, on) });
    const swLine = U.h(`<div class="fed-line"><span>Berücksichtigen</span></div>`);
    swLine.appendChild(sw.el); pad.appendChild(swLine);
    const toggle = () => open(openKey === k ? null : k);
    btn.addEventListener('click', toggle);
    fv.addEventListener('click', toggle);
    pill.addEventListener('click', () => Filter.setHard(k, !st().params[k].hard));
    const r = { el, btn, ed, fv, pill, sw, setSub(t) { subEl.hidden = !t; subEl.textContent = t || ''; }, sync(s) {
      const p = s.params[k], v = p.v;
      fv.textContent = v == null ? 'egal' : fvText[k] ? fvText[k](v) : '';
      fv.classList.toggle('off', v == null);
      pill.hidden = v == null;
      pill.className = `pill ${p.hard ? 'hard' : 'soft'}`;
      pill.textContent = p.hard ? 'Grenze' : 'Vorliebe';
      pill.setAttribute('aria-label', `${Filter.label(k)}: ${p.hard ? 'Grenze' : 'Vorliebe'}, umschalten`);
      sw.set(v != null);
      if (sp.inline) sp.inline.style.opacity = v == null && k !== 'aspects' ? '.45' : '';
      sp.sync(v, s, r);
    } };
    rows[k] = r;
    return el;
  }
  function open(k) {
    openKey = k;
    Object.entries(rows).forEach(([key, r]) => { const on = key === k; r.ed.classList.toggle('open', on); r.ed.toggleAttribute('inert', !on); r.btn.setAttribute('aria-expanded', String(on)); });
    if (k) setTimeout(() => { const r = rows[k]; if (r && openKey === k) r.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 340);
  }

  /* ── Presets, Zähler ── */
  function renderChips(s) {
    const custom = !s.preset && Filter.activeCount() > 0;
    chipsEl.innerHTML = [...Object.entries(FC.presets).map(([key, p]) => [key, p.label, s.preset === key]), ['_custom', 'Eigene', custom]]
      .map(([key, label, on]) => `<button type="button" class="vchip big${on ? ' acc' : ''}" data-preset="${U.esc(key)}" aria-pressed="${on}">${U.esc(label)}</button>`).join('');
  }
  const count = () => (update && Array.isArray(update.results) ? update.results.filter((r) => !r.excluded).length : null);
  function sync() {
    const s = st();
    renderChips(s);
    Object.values(rows).forEach((r) => r.sync(s));
    resetEl.disabled = !s.preset && Filter.activeCount() === 0;
    const n = count();
    ctaEl.textContent = n != null ? `${n} ${n === 1 ? 'Tour' : 'Touren'} anzeigen` : 'Touren anzeigen';
  }
  function applyCustom(snap) {
    if (!snap || !snap.params) return;
    Object.entries(snap.params).forEach(([k, p]) => { Filter.set(k, p.v); Filter.setHard(k, p.hard); });
    if (Filter.setPref && snap.pref) Filter.setPref(snap.pref);
  }

  function mount(el) {
    root = el;
    el.innerHTML = `<header class="fl-head"><button type="button" class="fl-reset">Zurücksetzen</button><b>Parameter</b><button type="button" class="fl-done">Fertig</button></header>
      <div class="fl-chips" role="group" aria-label="Voreinstellungen"></div>
      <div class="page-body fl-body"></div>
      <div class="fl-foot"><button type="button" class="vcta">Touren anzeigen</button></div>`;
    chipsEl = U.$('.fl-chips', el); bodyEl = U.$('.fl-body', el); ctaEl = U.$('.vcta', el); resetEl = U.$('.fl-reset', el);
    GROUPS.forEach((g) => {
      bodyEl.insertAdjacentHTML('beforeend', `<div class="fl-sec">${U.esc(g.title)}</div>`);
      const grp = U.h('<div class="fl-grp"></div>');
      g.keys.forEach((k) => grp.appendChild(buildRow(k)));
      bodyEl.appendChild(grp);
    });
    resetEl.addEventListener('click', () => Filter.reset());
    U.$('.fl-done', el).addEventListener('click', () => Sheet.back());
    ctaEl.addEventListener('click', () => {
      if (Sheet.previous !== 'treffer') Sheet.open('treffer', {}, { replace: true }); else Sheet.back();
    });
    chipsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-preset]');
      if (!b) return;
      const key = b.dataset.preset, s = st();
      if (key === '_custom') { applyCustom(U.store.get('filter.custom', null)); return; }
      if (!s.preset && Filter.activeCount() > 0) U.store.set('filter.custom', s);   // eigene Einstellung merken, bevor ein Preset sie ersetzt
      Filter.preset(key);
    });
    U.bus.on('filter:changed', sync);
    U.bus.on('search:update', (u) => { update = u; sync(); });
    sync();
  }
  function show() { sync(); open(null); if (bodyEl) bodyEl.scrollTop = 0; }

  return { mount, show, hide() {}, detent: 'full', lock: 'full', grabber: false, grouped: true };
})();
