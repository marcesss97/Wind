/* ══════════════════════════ 50 · Icons (alle selbst gezeichnet, SVG-Strings) ══════════════════════════
   Farben kommen aus CSS-Klassen/Variablen (styles.css), nicht aus dem Code. */
const Icons = (() => {
  let uid = 0;
  const f1 = (v) => Math.round(v * 100) / 100;
  const rad = U.geo.rad;

  /* ── Gefahrenstufe: Zahl-Badge (Farben über .lv-N der umgebenden Karte) ── */
  const SUB_MARK = { minus: '-', neutral: '=', plus: '+' };
  const subMark = (sub) => SUB_MARK[sub] || '';   // Unterstufe → «-», «=», «+»
  function danger(level, sub) {
    const t = level ? level + subMark(sub) : '–';
    return `<svg class="ic-danger" viewBox="0 0 40 40" role="img" aria-label="Gefahrenstufe ${U.esc(t)}"><rect width="40" height="40" rx="8"/><text x="20" y="21" text-anchor="middle" dominant-baseline="central">${U.esc(t)}</text></svg>`;
  }
  // «Erheblich», «Sehr gross»
  const levelName = (level) => U.cap((CFG.levels[level] || CFG.levels[0]).name);
  // «Erheblich (3-)»
  const levelLabel = (level, sub) => (level ? `${levelName(level)} (${level}${subMark(sub)})` : levelName(0));

  /* ── Expositionsrose: 8 Sektoren, aussen leicht gerundete Spitzen ── */
  const pol = (a, r) => [64 + r * Math.sin(a * rad), 64 - r * Math.cos(a * rad)];
  const pt = (p) => `${f1(p[0])} ${f1(p[1])}`;
  function sectorPath(i) {
    const a = i * 45, c = [64, 64];
    const p1 = pol(a - 22.5, 50), p2 = pol(a + 22.5, 50), tip = pol(a, 64);
    // Kanten laufen geradlinig zur Spitze und enden kurz davor in einer Rundung (Q-Kurve durch die Spitze)
    const k = 0.1;
    const q1 = [p1[0] + (tip[0] - p1[0]) * (1 - k), p1[1] + (tip[1] - p1[1]) * (1 - k)];
    const q2 = [p2[0] + (tip[0] - p2[0]) * (1 - k), p2[1] + (tip[1] - p2[1]) * (1 - k)];
    return `M${pt(c)}L${pt(p1)}L${pt(q1)}Q${pt(tip)} ${pt(q2)}L${pt(p2)}Z`;
  }
  const ROSE_LABEL = { 0: 'N', 2: 'O', 4: 'S', 6: 'W' }; // Sektor-Index → deutsche Beschriftung
  function rose(aspects = [], size = 64) {
    const on = new Set(aspects);
    let sectors = '', labels = '';
    CFG.aspects8.forEach((k, i) => {
      const act = on.has(k);
      sectors += `<path class="rose-sector${act ? ' on' : ''}" vector-effect="non-scaling-stroke" d="${sectorPath(i)}"/>`;
      if (ROSE_LABEL[i]) { const [x, y] = pol(i * 45, 38); labels += `<text class="rose-label${act ? ' on' : ''}" x="${f1(x)}" y="${f1(y)}">${ROSE_LABEL[i]}</text>`; }
    });
    const txt = on.size ? 'Expositionen: ' + CFG.aspects8.filter((k) => on.has(k)).map((k) => CFG.aspectDe[k]).join(', ') : 'Alle Expositionen';
    return `<svg class="ic-rose" viewBox="0 0 128 128" width="${size}" height="${size}" role="img" aria-label="${U.esc(txt)}">${sectors}${labels}</svg>`;
  }

  /* ── Höhenpiktogramm: Berg mit Trennlinie, betroffener Teil gefüllt ──
     min = untere Grenze (Gefahr ab dort aufwärts), max = obere Grenze; beide null: ganz gefüllt. */
  function roundedPoly(pts, r) {
    let d = '';
    pts.forEach((p, i) => {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
      const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const ka = Math.min(r, la / 2) / la, kb = Math.min(r, lb / 2) / lb;
      const s = [p[0] + (a[0] - p[0]) * ka, p[1] + (a[1] - p[1]) * ka], e = [p[0] + (b[0] - p[0]) * kb, p[1] + (b[1] - p[1]) * kb];
      d += `${i ? 'L' : 'M'}${pt(s)}Q${pt(p)} ${pt(e)}`;
    });
    return d + 'Z';
  }
  const MOUNTAIN = roundedPoly([[2, 57], [21, 19], [29, 22], [41, 8], [62, 57]], 3.5);
  function elev(min, max, size = 64) {
    const id = 'ev' + ++uid, has = (v) => v != null;
    let y0 = 0, y1 = 64, lines = [];
    if (has(min) && has(max)) { y0 = 28; y1 = 44; lines = [28, 44]; }
    else if (has(min)) { y0 = 36; lines = [36]; }
    else if (has(max)) { y1 = 36; lines = [36]; }
    const txt = has(min) && has(max) ? `${U.fmt.m(min)} bis ${U.fmt.m(max)}` : has(min) ? `ab ${U.fmt.m(min)}` : has(max) ? `bis ${U.fmt.m(max)}` : 'alle Höhenlagen';
    return `<svg class="ic-elev" viewBox="-.6 -.6 65.2 65.2" width="${size}" height="${size}" role="img" aria-label="${U.esc(txt)}">
      <defs><clipPath id="${id}"><path d="${MOUNTAIN}"/></clipPath></defs>
      <rect class="elev-fill" x="0" y="${y0}" width="64" height="${y1 - y0}" clip-path="url(#${id})"/>
      ${lines.map((y) => `<line class="elev-line" x1="0" x2="64" y1="${y}" y2="${y}" clip-path="url(#${id})"/>`).join('')}
      <path class="elev-shape" d="${MOUNTAIN}"/></svg>`;
  }

  /* ── Lawinenproblem: Original-Icon der EAWS (49-eaws-icons.js); unbekannte Typen und «günstige Situation»
     zeigen «kein ausgeprägtes Lawinenproblem» ── */
  function problem(type) {
    const label = U.esc(CFG.problems[type] || type || '');
    const src = EAWS.problem[type] || EAWS.problem.no_distinct_avalanche_problem;
    return `<img class="ic-problem" src="${src}" width="48" height="48" alt="${label}" title="${label} (Icon © EAWS)">`;
  }
  // Zonenfarbe (0 grün, 1 orange, 2 rot) bzw. Risikowert → CSS-Farbe aus CFG
  const zoneColor = (z) => (z == null ? 'var(--nolevel)' : CFG.risk[Math.min(2, z)].color);

  /* ── Schlüsselstelle: 1–3 Ringe ── */
  function crux(cls) {
    const n = U.clamp(Math.round(cls) || 1, 1, 3);
    return `<svg class="ic-crux" viewBox="0 0 20 20" width="20" height="20" role="img" aria-label="Schlüsselstelle Klasse ${n}">${[9.25, 6, 2.75].slice(0, n).map((r) => `<circle class="cx" cx="10" cy="10" r="${r}"/>`).join('')}</svg>`;
  }

  /* ── Strich-Icons 16 px (24 → viewBox 16, Strich currentColor) ── */
  const I = {
    layers: '<path d="M8 2 14 5 8 8 2 5z"/><path d="m2 8 6 3 6-3M2 11l6 3 6-3"/>',
    hs: '<rect x="5" y="2" width="6" height="12" rx="1"/><path d="M5 5h2.5M5 8h2.5M5 11h2.5"/>',
    snowfall: '<path d="M4.5 9.5a2.5 2.5 0 0 1-.3-5A3.5 3.5 0 0 1 11 4.8a2.4 2.4 0 0 1 .5 4.7z"/><path d="M5.5 12v.01M8 13.5v.01M10.5 12v.01"/>',
    wind: '<path d="M2 6.5h7a2 2 0 1 0-2-2"/><path d="M2 9.5h9.5a2 2 0 1 1-2 2"/>',
    temp: '<path d="M6.5 9.3V3.5a1.5 1.5 0 0 1 3 0v5.8a3 3 0 1 1-3 0z"/><path d="M8 6v5"/>',
    tss: '<path d="M5.5 7V3.2a1.3 1.3 0 0 1 2.6 0V7a2.4 2.4 0 1 1-2.6 0z"/><path d="M10.5 6h3M10.5 9h3M10.5 12h3"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.5 3.5"/>',
    locate: '<path d="M14 2 2 7.3l5 1.7 1.7 5z"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    minus: '<path d="M3 8h10"/>',
    close: '<path d="m3.5 3.5 9 9M12.5 3.5l-9 9"/>',
    chevron: '<path d="m4 10 4-4 4 4"/>',
    info: '<circle cx="8" cy="8" r="6"/><path d="M8 7.5V11M8 5v.01"/>',
    route: '<circle cx="3.5" cy="12.5" r="1.5"/><circle cx="12.5" cy="3.5" r="1.5"/><path d="M5 12.5h5a2.5 2.5 0 0 0 0-5H6a2.5 2.5 0 0 1 0-4h4.5"/>',
    mountain: '<path d="m1.5 13 4.5-8 2.5 4 2-3 4 7z"/>',
    clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    'arrow-up': '<path d="M8 13V3M4 7l4-4 4 4"/>',
    'arrow-down': '<path d="M8 3v10M4 9l4 4 4-4"/>',
    camera: '<rect x="2" y="4.5" width="12" height="8.5" rx="1.5"/><circle cx="8" cy="8.7" r="2.2"/><path d="m5.5 4.5 1-2h3l1 2"/>',
    station: '<path d="M8 2v12M5 4.5h3M5 8h3M5 11.5h3M4 14h8"/>',
    warning: '<path d="M8 2 14.5 13.5h-13z"/><path d="M8 6.5v3M8 11.5v.01"/>',
    download: '<path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/>',
    upload: '<path d="M8 10V2M4.5 5 8 1.5 11.5 5M3 13.5h10"/>',
    trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9M7 7v4M9 7v4"/>',
    edit: '<path d="m2.5 13.5.7-3L11 2.7 13.3 5 5.5 12.8z"/><path d="m9.5 4.2 2.3 2.3"/>',
    expand: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
    collapse: '<path d="M6 2.5V6H2.5M13.5 6H10V2.5M10 13.5V10h3.5M2.5 10H6v3.5"/>',
    gps: '<circle cx="8" cy="8" r="3.2"/><path d="M8 1.5v2.3M8 12.2v2.3M1.5 8h2.3M12.2 8h2.3"/>',
  };
  /* ── Oberflächen-Icons 24 px (Sheet, Knöpfe, Listenzeilen; Mass und Strichstärke wie im Entwurf «Obudir»).
     [Pfade, Strichstärke, gefüllt?]; Farbe über currentColor, Klasse .ui-ic (styles-sheet.css) ── */
  const UI = {
    back: ['<path d="M15 5l-7 7 7 7"/>', 2.2],
    next: ['<path d="M9 5l7 7-7 7"/>', 2.2],
    info: ['<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', 2],
    layers: ['<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', 2],
    navigate: ['<path d="M21 3L3 10.5l7.5 3 3 7.5z"/>', 0, true],
    search: ['<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', 2.2],
    filter: ['<path d="M4 6h16M7 12h10M10 18h4"/>', 2.2],
    place: ['<path d="M3 20h18L12 5z"/>', 2],
    peak: ['<path d="M2 20l7-12 4 6 3-4 6 10z"/>', 0, true],
    pin: ['<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>', 2],
    undo: ['<path d="M8 4L3.5 8.5 8 13M4 8.5h10a6 6 0 0 1 0 12h-4"/>', 2],
    check: ['<path d="M5 12.5l4.5 4.5L19 7"/>', 2.4],
    expand: ['<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', 2],
    collapse: ['<path d="M9 4v5H4M15 4v5h5M20 15h-5v5M9 20v-5H4"/>', 2],
    plus: ['<path d="M12 5v14M5 12h14"/>', 2.2],
    minus: ['<path d="M5 12h14"/>', 2.2],
    close: ['<path d="M6 6l12 12M18 6L6 18"/>', 2.2],
    draw: ['<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>', 2],
    import: ['<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>', 2.2],
    mountain: ['<path d="M3 19l6-10 3.5 5.5L15 11l6 8z"/>', 2],
    book: ['<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>', 2],
    target: ['<circle cx="12" cy="12" r="3.5"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>', 2],
    save: ['<path d="M7 3h10a1 1 0 0 1 1 1v17l-6-4-6 4V4a1 1 0 0 1 1-1z"/>', 2],
    car: ['<path d="M4 17v-4.6l2.1-4.8A2 2 0 0 1 8 6.4h8a2 2 0 0 1 1.9 1.2l2.1 4.8V17"/><path d="M3 12.4h18M4 17h16"/><circle cx="7.5" cy="14.9" r=".7"/><circle cx="16.5" cy="14.9" r=".7"/>', 2],
    pt: ['<rect x="5.5" y="3.5" width="13" height="13" rx="3"/><path d="M5.5 11h13M8.5 20.5l2-4M15.5 20.5l-2-4"/><circle cx="9" cy="14" r=".7"/><circle cx="15" cy="14" r=".7"/>', 2],
    sort: ['<path d="M7 5l4 4M7 5L3 9M7 5v14M17 19l4-4M17 19l-4-4M17 19V5"/>', 2],
    down: ['<path d="M6 9l6 6 6-6"/>', 2],
    warn: ['<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.01"/>', 2],
    alert: ['<path d="M12 6.5v7M12 17.2v.01"/>', 2.6],
    route: ['<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h7a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h7"/>', 2.2],
    share: ['<path d="M12 3.5v11.5M8.5 7L12 3.5 15.5 7M7.5 10H6.5a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-1"/>', 2],
    cube: ['<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>', 2],
    compass: ['<circle cx="12" cy="12" r="9.5"/><path class="cp-n" d="M12 4.5l3.2 7.5H8.8z"/><path d="M8.8 12h6.4L12 19.5z"/>', 1.6],   // Kompassrose; Nordhälfte Klasse cp-n (Farbe über CSS)
    link: ['<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 2],
  };
  // Symbol als SVG-String: size in px; extra = zusätzliche Klasse
  function ui(name, size = 20, extra = '') {
    const [d, sw, fill] = UI[name] || ['', 2];
    return `<svg class="ui-ic${fill ? ' fill' : ''}${extra ? ' ' + extra : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" stroke-width="${sw}" aria-hidden="true" focusable="false">${d}</svg>`;
  }
  function icon(name, size) {
    const s = size ? ` width="${size}" height="${size}"` : '';
    return `<svg class="icon" viewBox="0 0 16 16"${s} aria-hidden="true" focusable="false">${I[name] || ''}</svg>`;
  }
  // Alle Elemente mit data-icon="name" in root füllen
  const hydrate = (root = document) => {
    U.$$('[data-icon]', root).forEach((el) => { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon); });
    U.$$('[data-ui]', root).forEach((el) => { if (!el.firstChild) el.innerHTML = ui(el.dataset.ui, +el.dataset.size || 20); });
  };

  return { danger, rose, elev, problem, crux, icon, ui, hydrate, levelName, levelLabel, subMark, zoneColor };
})();
