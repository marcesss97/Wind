/* ══════════════════════════ 55 · Bedienelemente (iOS-artig) ══════════════════════════
   Gemeinsame Bausteine der Sheet-Ansichten (Wohin, Parameter, …): Segment, Regler, Doppelregler, Schalter.
   Alle bauen echte <button>/<input>; Farben und Masse stehen in styles-sheet.css (.vseg, .vrange, .vrange2, .vswitch). */
const Controls = (() => {
  let uid = 0;
  const nextId = (p) => `${p}${++uid}`;
  const pct = (v, a, b) => (b > a ? ((U.clamp(v, a, b) - a) / (b - a)) * 100 : 0);

  /* ── Segment (role=radiogroup) ──
     options [{v, label}], value, onChange(v); cols (Spalten gleich breit, sonst nach Inhalt); cls (z. B. 'sm' für Zeilen).
     → {el, set(v), get()} */
  function segment({ label, options, value, onChange, cols = false, cls = '' }) {
    const el = U.h(`<div class="vseg ${cls}${cols ? ' cols' : ''}" role="radiogroup" aria-label="${U.esc(label)}"${cols ? ` style="--n:${options.length}"` : ''}></div>`);
    el.innerHTML = options.map((o) => `<button type="button" role="radio" aria-checked="false" tabindex="-1" data-v="${U.esc(String(o.v))}">${U.esc(o.label)}</button>`).join('');
    let cur = value;
    const btns = U.$$('button', el);
    const paint = () => btns.forEach((b, i) => {
      const on = String(options[i].v) === String(cur);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on || (cur == null && i === 0) ? 0 : -1;
    });
    const pick = (i) => { cur = options[i].v; paint(); if (onChange) onChange(cur); };
    btns.forEach((b, i) => b.addEventListener('click', () => pick(i)));
    el.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const i = btns.indexOf(document.activeElement);
      const n = (Math.max(i, 0) + d + btns.length) % btns.length;
      btns[n].focus(); pick(n);
    });
    paint();
    return { el, get: () => cur, set(v) { cur = v; paint(); } };
  }

  /* ── Regler (nativer <input type=range>, gefüllte Spur über --p) ──
     onInput(v) beim Ziehen, onChange(v) beim Loslassen. → {el, input, set(v), get()} */
  function range({ min, max, step = 1, value, label, onInput, onChange, cls = '' }) {
    const input = U.h(`<input type="range" class="vrange ${cls}" min="${min}" max="${max}" step="${step}" aria-label="${U.esc(label)}">`);
    const paint = () => input.style.setProperty('--p', pct(+input.value, min, max) + '%');
    input.value = value;
    paint();
    input.addEventListener('input', () => { paint(); if (onInput) onInput(+input.value); });
    input.addEventListener('change', () => { if (onChange) onChange(+input.value); });
    return { el: input, input, get: () => +input.value, set(v) { if (document.activeElement !== input || +input.value !== v) { input.value = v; paint(); } } };
  }

  /* ── Doppelregler (zwei Griffe auf einer Spur; der untere kann den oberen nicht überholen) ──
     value [lo, hi]; onInput([lo, hi]). → {el, set([lo, hi]), get()} */
  function range2({ min, max, step = 1, value, label, onInput, onChange }) {
    const el = U.h(`<div class="vrange2" role="group" aria-label="${U.esc(label)}"><div class="vr2-track"><i class="vr2-fill"></i></div>
      <input type="range" class="vr2-lo" min="${min}" max="${max}" step="${step}" aria-label="${U.esc(label)}, von">
      <input type="range" class="vr2-hi" min="${min}" max="${max}" step="${step}" aria-label="${U.esc(label)}, bis"></div>`);
    const lo = U.$('.vr2-lo', el), hi = U.$('.vr2-hi', el), fill = U.$('.vr2-fill', el);
    const paint = () => {
      const a = pct(+lo.value, min, max), b = pct(+hi.value, min, max);
      fill.style.left = a + '%'; fill.style.width = (b - a) + '%';
      lo.style.zIndex = +lo.value > min + (max - min) / 2 ? 3 : 1;  // der näher am Rand liegende Griff bleibt greifbar
    };
    const set = (v) => { lo.value = v[0]; hi.value = v[1]; paint(); };
    const get = () => [+lo.value, +hi.value];
    lo.addEventListener('input', () => { if (+lo.value > +hi.value) lo.value = hi.value; paint(); if (onInput) onInput(get()); });
    hi.addEventListener('input', () => { if (+hi.value < +lo.value) hi.value = lo.value; paint(); if (onInput) onInput(get()); });
    [lo, hi].forEach((i) => i.addEventListener('change', () => { if (onChange) onChange(get()); }));
    set(value);
    return { el, set, get };
  }

  /* ── Schalter (iOS) ── → {el, set(on), get()} */
  function toggle({ label, checked = false, onChange }) {
    const el = U.h(`<button type="button" class="vswitch" role="switch" aria-checked="${checked}" aria-label="${U.esc(label)}"><i></i></button>`);
    el.addEventListener('click', () => { const on = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', String(on)); if (onChange) onChange(on); });
    return { el, get: () => el.getAttribute('aria-checked') === 'true', set(on) { el.setAttribute('aria-checked', String(!!on)); } };
  }

  return { segment, range, range2, toggle, id: nextId };
})();
