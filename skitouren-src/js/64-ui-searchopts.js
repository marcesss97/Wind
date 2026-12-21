/* ══════════════════════════ 64 · Suchoptionen (Umkreis, Tag, Schnee) ══════════════════════════
   Drei Pull-down-Knöpfe für Start (65) und Treffer (68). Auf jedem Knopf liegt ein unsichtbares <select>: Das Handy zeigt sein eigenes Auswahlmenü.
   Änderungen gelten sofort: U.store 'search' und 'search:set' (Umkreis, Tag) bzw. Filter.setPref (Schnee).
   «Nur dieses Ziel» gibt es bei Gipfeln und Pässen (mode 'goal'); sonst gilt der Umkreis um den Ort (mode 'radius'). */
const SearchOpts = (() => {
  const VC = CFG.views.start, OC = CFG.views.opts, STORE = CFG.search.store.req;

  const stored = () => U.store.get(STORE, null) || {};
  const place = (s = stored()) => (s.mode === 'goal' ? s.goal : s.origin) || null;
  const isPeak = (p) => !!p && OC.goalKinds.includes(p.kind);
  const day = () => { const d = stored().day; return Number.isInteger(d) && VC.days[d] ? d : VC.defaultDay; };

  /* Suche starten: Ort mit Umkreis oder direkt das Ziel */
  function search(p, { mode, km, day: d } = {}) {
    const s = stored(), req = { mode: mode || s.mode || 'radius', km: km ?? (Number.isFinite(s.km) ? s.km : CFG.finder.kmDefault), day: d ?? day() };
    req[req.mode === 'goal' ? 'goal' : 'origin'] = p;
    U.store.set(STORE, req);
    U.bus.emit('search:set', req);
  }

  const chip = (key, label, aria, options) => `<label class="ochip"><span>${U.esc(label)}</span>${Icons.ui('down', 14)}<select data-opt="${key}" aria-label="${U.esc(aria)}">${options.map(([v, t, on]) => `<option value="${v}"${on ? ' selected' : ''}>${U.esc(t)}</option>`).join('')}</select></label>`;
  function html() {
    const s = stored(), p = place(s), goal = s.mode === 'goal', pref = Filter.get().pref;
    const kms = [...new Set([...OC.km, ...(goal || !Number.isFinite(s.km) ? [] : [s.km])])].sort((a, b) => a - b);
    const kmOpts = [...(isPeak(p) || goal ? [['goal', 'Nur dieses Ziel', goal]] : []), ...kms.map((k) => [k, `Umkreis ${k} km`, !goal && k === s.km])];
    return chip('km', goal ? 'Nur Ziel' : `${s.km ?? CFG.finder.kmDefault} km`, 'Umkreis', kmOpts)
      + chip('day', VC.days[day()].chip, 'Tag', VC.days.map((d) => [d.k, d.chip, d.k === day()]))
      + chip('pref', OC.pref[pref] || OC.pref.egal, 'Schnee', VC.prefs.map((k) => [k, VC.prefChip[k], k === pref]));
  }
  function change(key, v) {
    const p = place();
    if (key === 'pref') { Filter.setPref(v); return; }
    if (!p) return;
    if (key === 'day') search(p, { day: +v });
    else if (v === 'goal') search(p, { mode: 'goal' });
    else search(p, { mode: 'radius', km: +v });
  }
  // Nur bei Änderungen neu schreiben: ein offenes Auswahlmenü bliebe sonst nicht stehen, während die Suche läuft
  function put(el, h) { if (el.__html !== h) { el.innerHTML = h; el.__html = h; } }
  /* → {el, render}: Knopfreihe, die sich selbst bedient */
  function create() {
    const el = U.h('<div class="ochips" role="group" aria-label="Suchoptionen"></div>');
    const render = () => put(el, html());
    el.addEventListener('change', (e) => { const o = e.target.dataset.opt; if (o) { e.target.blur(); change(o, e.target.value); render(); } });
    U.bus.on('filter:changed', render);
    return { el, render };
  }

  return { create, put, search, stored, place, day, isPeak };
})();
