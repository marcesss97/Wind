/* ══════════════════════════ 51 · Diagramme (SVG, ohne Bibliothek) ══════════════════════════ */
const Charts = (() => {
  const f1 = (v) => Math.round(v * 10) / 10;
  const observers = new WeakMap();

  // el neu zeichnen, wenn sich die Breite ändert
  function responsive(el, draw) {
    const old = observers.get(el);
    if (old) old.disconnect();
    let w = 0;
    draw(w = el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { const nw = el.clientWidth; if (nw && Math.abs(nw - w) > 1) draw((w = nw)); });
    ro.observe(el);
    observers.set(el, ro);
  }

  const niceStep = (range, n) => {
    const raw = range / n, pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  };
  const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  // Hangneigungsklasse (0 = unter 30°) nach Klassenmitte − 2.5°
  const slopeCls = (deg) => { let c = 0; CFG.slopeClasses.forEach((k) => { if (deg >= k.mid - 2.5) c = k.cls; }); return c; };
  const steepest = (s) => {
    if (s.gap) return null;
    const v = s.steep ? Object.values(s.steep).filter((x) => x != null) : [];
    const m = v.length ? Math.max(...v) : s.slope;
    return m == null ? null : m;
  };

  /* ── Messwert-Farbskalen (CFG.scales) → {color, dark} ── */
  function scale(name, v) {
    const sc = CFG.scales[name];
    if (v == null || !Number.isFinite(+v)) return { color: CFG.scales.none, dark: true, none: true };
    let i = sc.stops.filter((s) => v >= s).length;
    if (sc.colors.length === sc.stops.length) i -= 1;
    const color = sc.colors[U.clamp(i, 0, sc.colors.length - 1)];
    const [r, g, b] = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
    return { color, dark: 0.299 * r + 0.587 * g + 0.114 * b < 140 };
  }

  /* Farbskala als Legende (Balken mit Grenzwerten und Einheit). Gleich viele Farben wie Grenzen: «ab Grenze»
     (Grenze am linken Rand des Segments); eine Farbe mehr: Grenzen zwischen den Segmenten (siehe scale). */
  function scaleLegend(name) {
    const sc = CFG.scales[name], n = sc.colors.length, off = n - sc.stops.length;
    const ticks = sc.stops.map((v, i) => { const f = (i + off) / n; return `<span style="left:${(f * 100).toFixed(1)}%"${f === 0 ? ' class="first"' : ''}>${U.fmt.num(v)}</span>`; }).join('');
    return `<div class="sc-legend" role="img" aria-label="Farbskala in ${U.esc(sc.unit)}: ${sc.stops.map((v) => U.fmt.num(v)).join(', ')}">
      <div class="sc-bar">${sc.colors.map((c) => `<i style="--c:${c}"></i>`).join('')}</div><div class="sc-ticks">${ticks}<span class="unit">${U.esc(sc.unit)}</span></div></div>`;
  }

  /* ── Höhenprofil ──
     samples: Terrain/Risk-Samples {d, elev, slope, aspect, steep, zone, gap}
     opts.onHover(sample|null, index), opts.marks [{d0, d1}] hinterlegte Abschnitte, opts.eta [min je Sample] */
  function profile(el, samples, { onHover, marks = [], eta } = {}) {
    el.classList.add('chart');
    if (!samples || samples.length < 2) { el.innerHTML = ''; return; }
    const total = samples[samples.length - 1].d || 1;
    const els = samples.map((s) => s.elev).filter((v) => v != null);
    if (!els.length) { el.innerHTML = '<div class="state">Für diese Linie liegen keine Höhendaten vor.</div>'; return; }
    const step = niceStep(Math.max(...els) - Math.min(...els) || 100, 3);
    const lo = Math.floor(Math.min(...els) / step) * step, hi = Math.max(Math.ceil(Math.max(...els) / step) * step, lo + step);
    const hasZone = samples.some((s) => s.zone != null);

    responsive(el, (W) => {
      W = W || 360;
      const M = { l: 48, r: 8, t: 8 }, H = 132, BH = 10, BG = 3, pw = W - M.l - M.r;
      const bandsTop = M.t + H + 10;
      const nb = hasZone ? 2 : 1;
      const axisY = bandsTop + nb * (BH + BG) + 12;
      const SH = axisY + 8;
      const X = (d) => M.l + (d / total) * pw, Y = (e) => M.t + H - ((e - lo) / (hi - lo)) * H;
      // y-Gitter
      let grid = '';
      for (let e = lo; e <= hi + 0.1; e += step) grid += `<line class="ch-grid" x1="${M.l}" x2="${W - M.r}" y1="${f1(Y(e))}" y2="${f1(Y(e))}"/><text x="${M.l - 6}" y="${f1(Y(e))}" text-anchor="end" dominant-baseline="central">${U.fmt.num(e)}</text>`;
      // x-Achse (km)
      const xs = niceStep(total / 1000, Math.max(2, Math.floor(pw / 80))) * 1000;
      let xl = '';
      for (let d = 0; d <= total + 1; d += xs) xl += `<text x="${f1(X(d))}" y="${axisY}" text-anchor="${d === 0 ? 'start' : 'middle'}">${U.fmt.num(d / 1000, xs < 1000 ? 1 : 0)} km</text>`;
      // Fläche und Linie (Lücken/fehlende Höhen unterbrechen)
      let line = '', area = '', run = [];
      const flush = () => {
        if (run.length > 1) {
          const pts = run.map((s) => `${f1(X(s.d))} ${f1(Y(s.elev))}`);
          line += `M${pts.join('L')}`;
          area += `M${f1(X(run[0].d))} ${f1(Y(lo))}L${pts.join('L')}L${f1(X(run[run.length - 1].d))} ${f1(Y(lo))}Z`;
        }
        run = [];
      };
      samples.forEach((s) => { if (s.gap || s.elev == null) flush(); else run.push(s); });
      flush();
      const markRects = marks.map((m) => `<rect class="ch-mark" x="${f1(X(m.d0))}" y="${M.t}" width="${Math.max(2, f1(X(m.d1 ?? m.d0) - X(m.d0)))}" height="${H}"/>`).join('');
      // Bänder: je Sample ein Streifen von Mitte zu Mitte
      const half = (i) => ({ a: i ? (samples[i].d + samples[i - 1].d) / 2 : 0, b: i < samples.length - 1 ? (samples[i].d + samples[i + 1].d) / 2 : total });
      let zb = '', sb = '';
      samples.forEach((s, i) => {
        const { a, b } = half(i), x = f1(X(a)), w = Math.max(0.6, f1(X(b) - X(a)) + 0.4);
        const zc = s.zone != null ? Icons.zoneColor(s.zone) : 'var(--chart-none)';
        if (hasZone) zb += `<rect x="${x}" y="${bandsTop}" width="${w}" height="${BH}" fill="${zc}"/>`;
        const st = steepest(s), c = st == null ? 0 : slopeCls(st);
        sb += `<rect x="${x}" y="${bandsTop + (hasZone ? BH + BG : 0)}" width="${w}" height="${BH}" fill="${c ? rgb(CFG.slopeClasses[c - 1].rgb) : 'var(--chart-none)'}"/>`;
      });
      const lab = (i, t) => `<text x="0" y="${bandsTop + i * (BH + BG) + BH / 2}" dominant-baseline="central">${t}</text>`;
      el.innerHTML = `<svg viewBox="0 0 ${W} ${SH}" width="${W}" height="${SH}" role="img" aria-label="Höhenprofil">
        ${grid}${markRects}<path class="ch-area" d="${area}"/><path class="ch-line" d="${line}"/>
        ${hasZone ? lab(0, 'GRM') : ''}${lab(hasZone ? 1 : 0, 'Hang')}${zb}${sb}${xl}
        <line class="ch-cursor" y1="${M.t}" y2="${bandsTop + nb * (BH + BG) - BG}" style="display:none"/><circle class="ch-dot" r="4" style="display:none"/>
        <rect class="ch-hit" x="${M.l}" y="${M.t}" width="${pw}" height="${axisY - M.t}" fill="transparent"/></svg>
        <div class="ch-tip" hidden></div>
        <div class="ch-legend">${hasZone ? riskLegend() : ''}${CFG.slopeClasses.map((c) => `<span><i style="--c:${rgb(c.rgb)}"></i>${c.name}</span>`).join('')}</div>`;

      const svg = el.firstElementChild, cur = U.$('.ch-cursor', svg), dot = U.$('.ch-dot', svg), tip = U.$('.ch-tip', el), hit = U.$('.ch-hit', svg);
      const hide = () => { cur.style.display = dot.style.display = 'none'; tip.hidden = true; if (onHover) onHover(null, -1); };
      hit.addEventListener('pointerleave', hide);
      hit.addEventListener('pointermove', (ev) => {
        const r = svg.getBoundingClientRect(), k = W / r.width, d = ((ev.clientX - r.left) * k - M.l) / pw * total;
        let i = 0, best = Infinity;
        for (let j = 0; j < samples.length; j++) { const dd = Math.abs(samples[j].d - d); if (dd < best) { best = dd; i = j; } }
        const s = samples[i], x = X(s.d);
        cur.setAttribute('x1', f1(x)); cur.setAttribute('x2', f1(x)); cur.style.display = '';
        if (s.elev != null && !s.gap) { dot.setAttribute('cx', f1(x)); dot.setAttribute('cy', f1(Y(s.elev))); dot.style.display = ''; } else dot.style.display = 'none';
        const st = steepest(s), bits = [`Distanz ${U.fmt.km(s.d)}`];
        if (st != null) bits.push(`Neigung ${U.fmt.deg(st)}`);
        if (s.aspect != null) bits.push(`Exposition ${U.fmt.aspect(s.aspect)}`);
        if (eta && eta[i] != null) bits.push(`Zeit ${U.fmt.dur(eta[i])}`);
        if (s.r != null) bits.push(`Risiko ${U.fmt.num(s.r, 1)}`);
        tip.innerHTML = `<b>${s.elev != null ? U.fmt.m(s.elev) : '–'}</b>${bits.join('<br>')}`;
        tip.hidden = false;
        const px = x / k, tw = tip.offsetWidth;
        tip.style.left = Math.round(U.clamp(px - tw / 2, 0, r.width - tw)) + 'px';
        tip.style.top = '4px';
        if (onHover) onHover(s, i);
      });
    });
  }

  /* ── GRM-Grafik: Gefahrenstufe (x) gegen Neigung (y) ── */
  function grm(el, points = []) {
    el.classList.add('chart');
    const GMIN = 0.67, GMAX = 4.33, YMIN = 25, YMAX = 50, COLS = 60;
    responsive(el, (W) => {
      W = W || 360;
      const M = { l: 36, r: 8, t: 8, b: 28 }, H = Math.round(Math.min(280, Math.max(200, W * 0.62))), pw = W - M.l - M.r;
      const X = (g) => M.l + ((g - GMIN) / (GMAX - GMIN)) * pw, Y = (a) => M.t + ((YMAX - a) / (YMAX - YMIN)) * H;
      const E = 0.25; // Rand über den Ausschnitt hinaus (für den weichen Übergang)
      const cols = [];
      for (let i = 0; i <= COLS; i++) { const g = GMIN - E + ((GMAX - GMIN + 2 * E) * i) / COLS; cols.push({ g, ...Risk.limits(g) }); }
      const cl = (v) => U.clamp(v, YMIN - 6, YMAX + 6);
      const band = (a, b) => `M${cols.map((c) => `${f1(X(c.g))} ${f1(Y(cl(a(c))))}`).join('L')}L${[...cols].reverse().map((c) => `${f1(X(c.g))} ${f1(Y(cl(b(c))))}`).join('L')}Z`;
      const zones = [
        [0, band(() => YMIN - 6, (c) => c.lo)],
        [1, band((c) => c.lo, (c) => c.hi)],
        [2, band((c) => c.hi, () => YMAX + 6)],
      ].map(([z, d]) => `<path d="${d}" fill="${Icons.zoneColor(z)}"/>`).join('');
      let grid = '', xl = '';
      for (let a = YMIN; a <= YMAX; a += 5) grid += `<text x="${M.l - 6}" y="${f1(Y(a))}" text-anchor="end" dominant-baseline="central">${a}°</text>`;
      [30, 35, 40].forEach((a) => { grid += `<line class="ch-dash" x1="${M.l}" x2="${W - M.r}" y1="${f1(Y(a))}" y2="${f1(Y(a))}"/>`; });
      for (let g = 1; g <= 4; g++) {
        grid += `<line class="ch-grid" x1="${f1(X(g))}" x2="${f1(X(g))}" y1="${M.t}" y2="${M.t + H}"/>`;
        xl += `<text x="${f1(X(g))}" y="${M.t + H + 18}" text-anchor="middle">${Icons.levelName(g)}</text>`;
      }
      const pts = points.filter((p) => p.g != null && p.steep != null).map((p) => {
        const x = X(U.clamp(p.g, GMIN, GMAX)), y = Y(U.clamp(p.steep, YMIN, YMAX)), left = x > W - 80;
        return `<circle class="ch-pt" cx="${f1(x)}" cy="${f1(y)}" r="5"/>${p.label ? `<text class="ch-pt-label" x="${f1(x + (left ? -9 : 9))}" y="${f1(y)}" text-anchor="${left ? 'end' : 'start'}" dominant-baseline="central">${U.esc(p.label)}</text>` : ''}`;
      }).join('');
      const id = 'gc' + Math.random().toString(36).slice(2, 8);
      el.innerHTML = `<svg viewBox="0 0 ${W} ${H + M.t + M.b}" width="${W}" height="${H + M.t + M.b}" role="img" aria-label="Grafische Reduktionsmethode: Neigung gegen Gefahrenstufe">
        <defs><clipPath id="${id}"><rect x="${M.l}" y="${M.t}" width="${pw}" height="${H}"/></clipPath><filter id="${id}b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
        <g clip-path="url(#${id})"><g filter="url(#${id}b)" opacity=".6">${zones}</g></g>
        ${grid}${xl}${pts}</svg>
        <div class="ch-legend">${riskLegend()}</div>`;
    });
  }

  /* ── Mini-Linie als SVG-String; null-Werte unterbrechen ── */
  // Legende der Risikozonen (grün/orange/rot) als <span>-Reihe für .ch-legend
  const riskLegend = () => CFG.risk.map((r) => `<span><i style="--c:${r.color}"></i>${U.esc(r.name)}</span>`).join('');
  function spark(values, { w = 96, h = 28, cls = '' } = {}) {
    const v = (values || []).map((x) => (x == null || !Number.isFinite(+x) ? null : +x));
    const ok = v.filter((x) => x != null);
    if (ok.length < 2) return `<svg class="spark ${cls}" width="${w}" height="${h}" aria-hidden="true"></svg>`;
    const lo = Math.min(...ok), hi = Math.max(...ok), rg = hi - lo || 1, p = 2;
    const X = (i) => p + (i / (v.length - 1)) * (w - 2 * p), Y = (x) => (hi === lo ? h / 2 : h - p - ((x - lo) / rg) * (h - 2 * p));
    let d = '', run = false;
    v.forEach((x, i) => { if (x == null) run = false; else { d += `${run ? 'L' : 'M'}${f1(X(i))} ${f1(Y(x))}`; run = true; } });
    return `<svg class="spark ${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${d}"/></svg>`;
  }

  return { profile, grm, spark, scale, scaleLegend };
})();
