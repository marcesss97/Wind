/* ══════════════════════════ 53 · Sheet (Bottom-Sheet wie Apple Karten) ══════════════════════════
   Das Sheet liegt unten über der Karte und hat drei Einrastpunkte (Detents): peek, half, full.
   Ab Breite SH.wideMin wird es zum linken Seitenpanel (kein Ziehen, keine Detents).
   Inhalt = Stapel von Seiten (Sheet.register / open / back), Wechsel mit Schiebe-Animation, Browser-Zurück über history. */
const Sheet = (() => {
  const SH = CFG.sheet;            // Masse und Verhalten: peekH, halfRatio, topGap, wideMin, wideW, wideGap, dur, ease, dragStart, flick, project, rubber, wheelGap, detents, titles
  const ORDER = SH.detents;

  const pages = new Map();         // name → {def, el}
  const bars = new Map();          // name → feste Aktionsleiste der Seite
  let stack = [];                  // [{name, params, detent}]
  let app, sheet, stackEl, grab;
  let detent = 'peek', offset = 0, fullH = 0, viewH = 0, kb = 0, safeB = 0, wide = false, lock = null;
  let drag = null, dragged = false, anims = [], wheelAt = 0, suppressClick = false;
  const embedded = window.self !== window.top;
  const hostKb = () => { try { return Math.max(0, parseFloat(window.parent.document.documentElement.style.getPropertyValue('--kbd')) || 0); } catch { return 0; } };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const dur = () => (reduce.matches ? 0 : SH.dur);

  /* ── Masse ── */
  // kleines Sheet: mit Aktionsleiste (samt Home-Leiste) höher, damit Kopf und erste Zeile darüber frei bleiben
  const peekNow = () => { const b = bars.get(sheet.dataset.page); return Math.max(SH.peekH + safeB, b ? SH.peekBody + b.offsetHeight : 0); };
  const visible = (d) => (d === 'full' ? fullH : d === 'half' ? Math.min(fullH, Math.max(Math.round(viewH * SH.halfRatio), SH.peekH + safeB + SH.halfMinExtra)) : Math.min(fullH, peekNow()));
  const offsetOf = (d) => fullH - visible(d);
  const allowed = () => (lock ? [lock] : ORDER);

  function measure() {
    // Bildschirmtastatur: Nur sie verkleinert den sichtbaren Ausschnitt. Eingebettet meldet visualViewport im iframe den Ausschnitt der ganzen Seite
    // (auf dem iPhone-Home-Bildschirm um die Statusleiste kürzer als der iframe): daraus nie eine «Tastatur» ableiten, sondern den Wert der App (--kbd) nehmen.
    const vv = window.visualViewport;
    const raw = vv ? Math.round(innerHeight - vv.height - vv.offsetTop) : 0;
    kb = embedded ? hostKb() : raw > SH.kbMin ? raw : 0;
    viewH = innerHeight - kb;
    const cs = getComputedStyle(app);
    document.documentElement.classList.toggle('kb-open', kb > 0);
    safeB = parseFloat(document.documentElement.style.getPropertyValue('--host-sab')) || 0;   // eingebettet: unterer Rand der App (90-main)
    const safeT = parseFloat(cs.paddingTop) || 0;
    fullH = Math.round(viewH - SH.topGap - safeT);
    wide = matchMedia(`(min-width: ${SH.wideMin}px)`).matches;
    document.documentElement.classList.toggle('sheet-wide', wide);
    sheet.style.height = wide ? '' : fullH + 'px';
    sheet.style.bottom = wide ? '' : kb + 'px';
  }

  // Sichtbare Sheet-Höhe vom unteren Rand der Anzeige (für Karte und Attribution)
  const insetNow = (off) => (wide ? { bottom: 0, left: SH.wideW + SH.wideGap * 2 } : { bottom: Math.max(0, Math.round(fullH - off)) + kb, left: 0 });
  let inset = { bottom: 0, left: 0 }, emitQueued = false;
  function emitInset() {
    inset = { ...insetNow(offset), dragging: !!drag };
    if (!drag) { U.bus.emit('sheet:inset', inset); return; }
    if (emitQueued) return;                                   // beim Ziehen höchstens einmal je Bild
    emitQueued = true;
    requestAnimationFrame(() => { emitQueued = false; U.bus.emit('sheet:inset', inset); });
  }

  function place(off, animate) {
    offset = off;
    sheet.classList.toggle('settling', !!animate && dur() > 0);
    sheet.style.transform = wide ? '' : `translate3d(0, ${off}px, 0)`;
    emitInset();
  }

  function setDetent(d, { animate = true } = {}) {
    if (!ORDER.includes(d)) return detent;
    if (lock) d = lock;
    detent = d;
    sheet.dataset.detent = d;
    sheet.classList.toggle('is-full', d === 'full');
    // Unterhalb von full ist der Inhalt nicht scrollbar: nicht mitten im Text stehen bleiben
    if (d !== 'full' && !wide) U.$$('.sh-page .page-body', sheet).forEach((b) => { if (b.scrollTop) b.scrollTop = 0; });
    grab.setAttribute('aria-label', SH.titles[d]);
    place(offsetOf(d), animate);
    return detent;
  }

  /* ── Seiten ── */
  function register(name, def) { pages.set(name, { def, el: null }); }
  const has = (name) => pages.has(name);
  function ensure(name) {
    const p = pages.get(name);
    if (!p.el) {
      p.el = U.h(`<section class="sh-page off${p.def.grouped ? ' grouped' : ''}" data-page="${name}" aria-hidden="true" inert></section>`);
      stackEl.appendChild(p.el);
      if (p.def.mount) p.def.mount(p.el);
    }
    return p;
  }
  const defDetent = (def, params) => (typeof def.detent === 'function' ? def.detent(params) : def.detent) || 'half';
  const setOn = (el, on) => { el.classList.toggle('off', !on); el.toggleAttribute('inert', !on); el.setAttribute('aria-hidden', String(!on)); };

  function settleAnims() { anims.forEach((a) => { try { a.finish(); } catch { /* schon beendet */ } }); anims = []; }
  // kind: 'push' (neue Seite von rechts), 'pop' (zurück), 'fade' (ersetzen)
  function transition(from, to, kind) {
    settleAnims();
    setOn(to, true);
    to.style.zIndex = 2;
    if (from && from !== to) from.style.zIndex = 1;
    if (!from || from === to) return;
    const d = dur();
    const done = () => { setOn(from, false); from.style.zIndex = ''; to.style.zIndex = ''; from.style.opacity = ''; };
    if (!d) { done(); return; }
    const o = { duration: d, easing: SH.ease, fill: 'both' };
    const spec = {
      push: [[{ transform: 'translateX(100%)' }, { transform: 'none' }], [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-28%)', opacity: 0.4 }]],
      pop: [[{ transform: 'translateX(-28%)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], [{ transform: 'none' }, { transform: 'translateX(100%)' }]],
      fade: [[{ opacity: 0 }, { opacity: 1 }], [{ opacity: 1 }, { opacity: 0 }]],
    }[kind];
    const a = to.animate(spec[0], o), b = from.animate(spec[1], o);
    anims = [a, b];
    b.onfinish = () => { anims = anims.filter((x) => x !== a && x !== b); a.cancel(); b.cancel(); done(); };
  }

  /* Feste Aktionsleiste einer Seite: liegt am unteren Rand über dem Sheet und bleibt bei jeder Höhe sichtbar. → Element für die Knöpfe (.abtn) */
  function bar(name, label) {
    const el = U.h(`<div class="abar" role="toolbar" aria-label="${U.esc(label)}" hidden></div>`);
    app.appendChild(el);
    bars.set(name, el);
    return el;
  }

  function topPage() { const t = stack[stack.length - 1]; return t ? pages.get(t.name) : null; }
  function syncChrome(name) {
    const def = pages.get(name).def;
    lock = def.lock || null;
    sheet.classList.toggle('no-grab', def.grabber === false);
    sheet.classList.toggle('grouped', !!def.grouped);
    sheet.dataset.page = name;
    bars.forEach((b, k) => { b.hidden = k !== name; });
    document.documentElement.classList.toggle('has-bar', bars.has(name));
    U.bus.emit('sheet:page', name);
  }

  /* Seite öffnen. replace: oberste Seite ersetzen (Überblendung); silent: Verlauf (history) nicht ändern. */
  function open(name, params = {}, { replace = false, silent = false } = {}) {
    if (!pages.has(name)) return false;
    const top = stack[stack.length - 1];
    if (top && top.name === name && !replace) { top.params = params; const d = pages.get(name).def; if (d.show) d.show(params); return true; }
    const p = ensure(name), from = topPage();
    if (top) top.detent = detent;
    if (from && from.def.hide) from.def.hide();
    const entry = { name, params, detent: null };
    if (replace && top) stack[stack.length - 1] = entry; else stack.push(entry);
    if (!silent) {
      const st = { sh: stack.length - 1, name };
      try { if (replace || stack.length === 1) history.replaceState(st, '', '#' + name); else history.pushState(st, '', '#' + name); } catch { /* sandbox */ }
    }
    syncChrome(name);
    transition(from && from.el, p.el, !from ? 'none' : replace ? 'fade' : 'push');
    setDetent(defDetent(p.def, params), { animate: !!from });
    if (p.def.show) p.def.show(params);
    return true;
  }

  // Auf die Seite i des Stapels zurück (animiert); ohne Vorgängerseite: Startseite
  function popTo(i) {
    const top = stack[stack.length - 1], from = topPage();
    if (from && from.def.hide) from.def.hide();
    stack = stack.slice(0, i + 1);
    const entry = stack[stack.length - 1], p = ensure(entry.name);
    syncChrome(entry.name);
    transition(from && from.el, p.el, 'pop');
    setDetent(entry.detent || defDetent(p.def, entry.params), { animate: true });
    if (p.def.show) p.def.show(entry.params);
    return top;
  }
  function back() {
    if (stack.length > 1) {
      const st = history.state;
      if (st && st.sh === stack.length - 1) { history.back(); return true; }
      popTo(stack.length - 2);
      return true;
    }
    const top = stack[0];
    if (top && top.name !== 'start' && pages.has('start')) { open('start', {}, { replace: true }); return true; }
    return false;
  }
  const current = () => (stack.length ? stack[stack.length - 1].name : null);

  /* Gerüst einer Seite: Kopfzeile «‹ Zurück · Titel» (iOS) und scrollender Inhalt. → {head, body, title} */
  function scaffold(el, { title = '', back: withBack = true, right = '' } = {}) {
    el.innerHTML = `<header class="sh-head">${withBack ? `<button type="button" class="sh-back" aria-label="Zurück">${Icons.ui('back', 20)}<span>Zurück</span></button>` : '<span class="sh-side"></span>'}
      <h2 class="sh-title">${U.esc(title)}</h2><span class="sh-side sh-right">${right}</span></header><div class="page-body"></div>`;
    const head = U.$('.sh-head', el);
    if (withBack) U.$('.sh-back', el).addEventListener('click', back);
    return { head, body: U.$('.page-body', el), title: U.$('.sh-title', el) };
  }

  /* ── Ziehen (Pointer Events; Berührung im vollen Detent über touch-Ereignisse, weil der Browser das Scrollen übernimmt) ── */
  const NO_DRAG = 'input, textarea, select, [data-nodrag]';
  function bodyOf(t) { return t.closest ? t.closest('.page-body') : null; }
  function canStart(e) {
    if (wide || e.button > 0) return false;
    if (e.target.closest(NO_DRAG)) return false;
    if (e.target.closest('.sh-grab, .sh-head')) return true;
    const body = bodyOf(e.target);
    if (!body) return false;
    if (detent !== 'full') return true;
    return e.pointerType !== 'touch' && body.scrollTop <= 0;        // Maus im vollen Detent: nur oben, nach unten (siehe move)
  }
  function begin(y, id, el) { drag = { y0: y, off0: offset, id, el, pts: [{ y, t: performance.now() }], active: false, from: detent }; }
  function begun() {
    drag.active = true; dragged = true;
    document.documentElement.classList.add('sheet-dragging');
    sheet.classList.remove('settling');
  }
  function move(y) {
    if (!drag) return;
    const dy = y - drag.y0;
    if (!drag.active) {
      if (Math.abs(dy) < SH.dragStart) return;
      const body = drag.el && bodyOf(drag.el);
      if (drag.from === 'full' && body && (dy < 0 || body.scrollTop > 0)) { drag = null; return; }  // im vollen Detent: nur nach unten und nur oben
      begun();
      drag.y0 = y; drag.off0 = offset;
      return;
    }
    const min = offsetOf(allowed().includes('full') ? 'full' : lock), max = offsetOf(allowed().includes('peek') ? 'peek' : lock);
    let off = drag.off0 + (y - drag.y0);
    if (off < min) off = min + (off - min) * SH.rubber;
    if (off > max) off = max + Math.min(SH.rubberMax, (off - max) * SH.rubber);
    drag.pts.push({ y, t: performance.now() });
    if (drag.pts.length > 8) drag.pts.shift();
    place(off, false);
  }
  function end(cancelled) {
    if (!drag) return;
    const d = drag; drag = null;
    document.documentElement.classList.remove('sheet-dragging');
    if (!d.active) return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, SH.suppressMs);
    const last = d.pts[d.pts.length - 1];
    const ref = d.pts.find((p) => last.t - p.t <= SH.flickWindowMs) || d.pts[0];
    const v = last.t > ref.t ? (last.y - ref.y) / (last.t - ref.t) : 0;        // px/ms, positiv = nach unten
    const list = allowed();
    let target;
    if (cancelled) target = d.from;
    else {
      const proj = offset + v * SH.project;
      target = list.reduce((b, k) => (Math.abs(offsetOf(k) - proj) < Math.abs(offsetOf(b) - proj) ? k : b), list[0]);
      if (Math.abs(v) > SH.flick && target === d.from) {
        const i = ORDER.indexOf(d.from) + (v > 0 ? -1 : 1);
        if (ORDER[i] && list.includes(ORDER[i])) target = ORDER[i];
      }
    }
    setDetent(target, { animate: true });
  }

  function wire() {
    sheet.addEventListener('pointerdown', (e) => {
      dragged = false;
      if (!canStart(e)) return;
      begin(e.clientY, e.pointerId, e.target);
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag || (drag.id != null && e.pointerId !== drag.id)) return;
      move(e.clientY);
      if (drag && drag.active && !drag.captured) { try { sheet.setPointerCapture(e.pointerId); drag.captured = true; } catch { /* kein Capture */ } }
    });
    const up = (cancel) => (e) => { if (drag && drag.id != null && e.pointerId !== drag.id) return; end(cancel); };
    window.addEventListener('pointerup', up(false));
    window.addEventListener('pointercancel', up(true));
    // Nach dem Ziehen kein Klick auf das Element unter dem Finger
    sheet.addEventListener('click', (e) => { if (suppressClick) { e.stopPropagation(); e.preventDefault(); } }, true);

    // Berührung im vollen Detent: Seite ganz oben, nach unten ziehen → Sheet bewegt sich (sonst scrollt der Inhalt)
    let tb = null;
    sheet.addEventListener('touchstart', (e) => {
      if (wide || detent !== 'full' || e.touches.length !== 1) { tb = null; return; }
      const body = bodyOf(e.target);
      if (!body || e.target.closest(NO_DRAG) || e.target.closest('.sh-grab, .sh-head')) { tb = null; return; }
      const t = e.touches[0];
      tb = { x: t.clientX, y: t.clientY, body, active: false };
    }, { passive: true });
    sheet.addEventListener('touchmove', (e) => {
      if (!tb) return;
      const t = e.touches[0], dy = t.clientY - tb.y;
      if (!tb.active) {
        if (dy < -2 || tb.body.scrollTop > 0) { tb = null; return; }
        if (dy > SH.dragStart && dy > Math.abs(t.clientX - tb.x) && e.cancelable) { tb.active = true; begin(t.clientY, null, null); begun(); }
        else return;
      }
      if (e.cancelable) e.preventDefault();
      move(t.clientY);
    }, { passive: false });
    const tend = (c) => () => { if (tb && tb.active) end(c); tb = null; };
    sheet.addEventListener('touchend', tend(false));
    sheet.addEventListener('touchcancel', tend(true));

    // Mausrad (Computer, schmale Ansicht): in kleinen Detents nach oben scrollen = Sheet vergrössern
    sheet.addEventListener('wheel', (e) => {
      if (wide || detent === 'full' || lock || Math.abs(e.deltaY) < SH.wheelMin) return;
      const now = performance.now();
      if (now - wheelAt < SH.wheelGap) return;
      const i = ORDER.indexOf(detent) + (e.deltaY > 0 ? 1 : -1);
      if (ORDER[i]) { wheelAt = now; setDetent(ORDER[i]); }
    }, { passive: true });

    // Grabber: Tippen/Tastatur wechselt den Detent
    grab.addEventListener('click', () => {
      if (dragged || lock) return;
      setDetent(detent === 'full' ? 'half' : detent === 'half' ? 'full' : 'half');
    });

    const relayout = () => { measure(); if (!drag) place(wide ? 0 : offsetOf(detent), false); };
    addEventListener('resize', relayout);
    addEventListener('orientationchange', relayout);
    if (window.visualViewport) { visualViewport.addEventListener('resize', relayout); visualViewport.addEventListener('scroll', relayout); }
    // eingebettet: die App meldet die Tastatur über --kbd (nach ihrem eigenen Resize), dann neu bemessen
    try { if (embedded && window.parent.visualViewport) window.parent.visualViewport.addEventListener('resize', () => setTimeout(relayout, SH.kbSyncMs)); } catch { /* anderer Ursprung */ }
    // Browser-Zurück: auf die Seite des Verlaufseintrags (Stapel) bzw. die Seite aus #hash
    window.addEventListener('popstate', (e) => {
      const st = e.state, idx = st && Number.isInteger(st.sh) ? st.sh : null;
      if (idx != null && idx < stack.length - 1) { popTo(idx); return; }
      const name = (st && st.name) || location.hash.slice(1);
      if (name && pages.has(name) && name !== current()) open(name, {}, { silent: true });
    });
  }

  function init() {
    app = U.$('#app'); sheet = U.$('#sheet'); stackEl = U.$('#sheet-stack'); grab = U.$('#sheet-grab');
    measure();
    wire();
    place(offsetOf(detent), false);
  }

  return { init, register, has, open, back, setDetent, scaffold, bar, get current() { return current(); }, get previous() { return stack.length > 1 ? stack[stack.length - 2].name : null; }, get detent() { return detent; }, get inset() { return inset; }, get wide() { return wide; } };
})();
