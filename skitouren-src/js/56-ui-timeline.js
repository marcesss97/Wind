/* ══════════════════════════ 56 · Fahrplan (Tourenverlauf wie ein ÖV-Fahrplan) ══════════════════════════
   Eine ausgewertete Linie (Tour.analyze) als senkrechte Zeile: Start → Abschnitte (Zonenfarbe, Länge, Hm, Dauer) → Schlüsselstellen (Ampel,
   Kerndaten, Begründung, Empfehlung) → Gipfel, mit Uhrzeiten ab der Startzeit des Zeitplans. Die Abschnitte sind dieselben wie in der farbigen
   Linie (MapView.tour) und im Zonenband des Profils (Charts.profile): Risk.sections mit CFG.timeline.minSectionM. Nummern der Schlüsselstellen
   überall gleich: cruxes(an) (nur orange und rote Stellen bis zum Gipfel, nummeriert ab 1; grüne steile Stellen ≥ 30° haben keine Nummer und stehen
   nur im Fahrplan als kurze Zeile). Im Fahrplan werden benachbarte Stellen (Abstand < CFG.timeline.mergeGapM, gleiche Ampel, Exposition ± mergeAspectDeg)
   zu einer Zeile «Schlüsselstellen 3–5» zusammengefasst; Karte und Profil zeigen weiter jede Nummer. Der Fahrplan endet am Gipfel (die Abfahrt steht im Zeitplan).
   Ohne Zustand: Detail (69) und Route planen (70) rufen build/html auf und verdrahten das Antippen selbst. Konstanten: CFG.timeline, CFG.views.detail. */
const Timeline = (() => {
  const TL = CFG.timeline, DC = CFG.views.detail, PREFS = 'plan.prefs', esc = U.esc;
  const ZONE = CFG.labels.zone;
  const zoneCls = (z) => (z == null ? 'zn' : `z${z}`);

  // Tag der Suche (0 heute …), sonst Standardtag der Ansicht «Start»
  const day = () => { const st = Search.state(), d = st && st.req ? st.req.day : (U.store.get(CFG.search.store.req, null) || {}).day; return Number.isInteger(d) ? d : CFG.views.start.defaultDay; };

  /* ── Startzeit des Zeitplans (gespeichert in U.store 'plan.prefs'); start 'HH:MM' optional → ms ── */
  const startMs = (day = 0, start) => {
    const p = start || (U.store.get(PREFS, null) || {}).start;
    return U.zurichMs(U.zurichDay(day), /^\d{1,2}:\d{2}$/.test(p || '') ? p.padStart(5, '0') : DC.startDefault);
  };

  /* ── Index des Gipfelsamples und Schlüsselstellen bis dorthin, nummeriert ab 1 ── */
  const topOf = (an) => { const i = an.summit ? an.samples.indexOf(an.summit) : -1; return i >= 0 ? i : an.samples.length - 1; };
  // alle Stellen bis zum Gipfel → [{n (nur orange/rot, sonst null), c (Crux), zone, i (mittleres Sample), s (dieses Sample)}]
  function allCruxes(an) {
    const top = topOf(an); let k = 0;
    return an.assess.cruxes.filter((c) => c.i0 <= top).map((c) => {
      const i = (c.i0 + c.i1) >> 1, zone = c.zone == null ? 0 : c.zone;
      return { n: zone >= 1 ? ++k : null, c, zone, i, s: an.samples[i] };
    });
  }
  // nummerierte Stellen (orange, rot): Profil, Karte, 3D
  const cruxes = (an) => allCruxes(an).filter((x) => x.n != null);

  const aspectNear = (a, b) => a == null || b == null || Math.abs(((a - b + 540) % 360) - 180) <= TL.mergeAspectDeg;
  // benachbarte Stellen mit gleicher Ampel und ähnlicher Exposition zusammenfassen → [[x, x, …], …]
  function groupOf(list) {
    const out = [];
    for (const x of list) {
      const g = out[out.length - 1], p = g && g[g.length - 1];
      if (g && p.zone === x.zone && x.c.d0 - p.c.d1 < TL.mergeGapM && aspectNear(p.c.aspect, x.c.aspect)) g.push(x); else out.push([x]);
    }
    return out;
  }
  // Zeile für eine Gruppe: zusammengesetzte Crux (Länge gesamt, steilste, höchste r), massgebendes Mitglied für den Text
  const fin = (v) => (Number.isFinite(v) ? v : null);
  function merged(g) {
    const rep = g.reduce((b, x) => ((x.c.r ?? -1) > (b.c.r ?? -1) || ((x.c.r ?? -1) === (b.c.r ?? -1) && x.c.maxSteep > b.c.maxSteep) ? x : b), g[0]);
    const cs = g.map((x) => x.c), mx = (k) => Math.max(...cs.map((c) => c[k] ?? -Infinity)), mn = (k) => Math.min(...cs.map((c) => c[k] ?? Infinity));
    const c = { ...rep.c, i0: mn('i0'), i1: mx('i1'), d0: mn('d0'), d1: mx('d1'), len: cs.reduce((a, b) => a + b.len, 0), maxSteep: mx('maxSteep'), elev: fin(mx('elev')), elevMin: fin(mn('elevMin')), r: rep.c.r };
    return { rep, c, n: g[0].n, n1: g[g.length - 1].n, count: g.length };
  }

  /* Hm (Summe der Anstiege, Hysterese 5 m wie Risk.time) zwischen zwei Samples */
  function climb(s, a, e) {
    let up = 0, ref = s[a].elev;
    for (let i = a + 1; i <= e; i++) {
      if (s[i].elev == null || ref == null) { ref = s[i].elev ?? ref; continue; }
      const dh = s[i].elev - ref;
      if (dh >= 5) { up += dh; ref = s[i].elev; } else if (dh <= -5) ref = s[i].elev;
    }
    return up;
  }

  /* ── Zeilen des Fahrplans ──
     opts: startMs, alt (Samples der anderen Linie, für «Alternative» bei Schlüsselstellen; sonst weglassen), key (Check.tourKey: dann Beurteilen-Knopf und Abzeichen je Schlüsselstelle)
     → {items:[{kind: 'start'|'leg'|'crux'|'steep'|'summit', i (Sample), a, e, t (ms), zone, …}], cruxes}
     crux: Gruppe nummerierter Stellen (n … n1, count), steep: grüne steile Stelle ohne Nummer.
     Abschnitte: Zonenlauf ausserhalb der Schlüsselstellen; kürzer als CFG.timeline.minLegM entfallen (die Zeiten laufen weiter). */
  function build(an, { startMs: t0, alt, key = null } = {}) {
    const s = an.samples, eta = an.time.eta, top = topOf(an), cx = cruxes(an), secs = Risk.sections(s, TL.minSectionM);
    const T = (i) => t0 + (eta[i] ?? 0) * 60e3;
    const items = [{ kind: 'start', i: 0, t: T(0), elev: s[0].elev, d: 0 }];
    const legs = (lo, hi) => {
      const out = [];
      for (const r of secs) {
        if (r.i1 < lo || r.i0 > hi) continue;
        const a = Math.max(r.i0, lo), e = Math.min(r.i1 + 1, hi);
        if (e <= a) continue;
        const last = out[out.length - 1];
        if (last && last.zone === r.zone) last.e = e; else out.push({ zone: r.zone, a, e });
      }
      return out.filter((l) => s[l.e].d - s[l.a].d >= TL.minLegM).map((l) => ({
        kind: 'leg', zone: l.zone, a: l.a, e: l.e, i: l.a, t: T(l.a), d0: s[l.a].d, d1: s[l.e].d, distM: s[l.e].d - s[l.a].d, upM: climb(s, l.a, l.e), min: (eta[l.e] ?? 0) - (eta[l.a] ?? 0),
      }));
    };
    let pos = 0;
    for (const g of groupOf(allCruxes(an))) {
      const m = merged(g), c = m.c, numbered = m.n != null;
      if (c.i0 > pos) items.push(...legs(pos, c.i0));
      const base = { c, zone: g[0].zone, a: c.i0, e: c.i1, i: m.rep.i, t: T(c.i0), d0: c.d0, d1: c.d1, min: (eta[c.i1] ?? 0) - (eta[c.i0] ?? 0), count: m.count };
      if (numbered) {
        const sec = alt ? Risk.detour(m.rep.c, s, alt) : null;
        items.push({ kind: 'crux', n: m.n, n1: m.n1, ...base, alt: sec, ...Risk.describe(m.rep.c) });
      } else items.push({ kind: 'steep', ...base });
      pos = Math.max(pos, c.i1);
    }
    if (top > pos) items.push(...legs(pos, top));
    items.push({ kind: 'summit', i: top, t: T(top), elev: s[top].elev, d: s[top].d });
    return { items, cruxes: cx, top, key };   // key: Schlüssel der Tour für die Beurteilungen (Check.tourKey), null = ohne Beurteilen-Knöpfe
  }

  /* ── Darstellung ── */
  const dur = (min) => (min < 1 ? '< 1 min' : min < 60 ? `${Math.round(min)} min` : U.fmt.dur(min));
  const dist = (m) => (m < 1000 ? `${U.fmt.num(Math.round(m / 10) * 10)} m` : U.fmt.km(m));
  const rText = Risk.rText;
  /* Einzelhang-Check in der Zeile: Abzeichen (✓ begehbar, ! mit Massnahmen, ✕ verzichten) und Knopf «Beurteilen» (data-ck = Nummer der Stelle); Antippen öffnet die Seite «check» */
  const mark = (res) => `<i class="ck-mark ck-${res}" aria-hidden="true">${Icons.ui(Check.RES[res].ico, 12)}</i>`;
  function ckRow(tl, it) {
    const xs = tl.cruxes.filter((x) => x.n >= it.n && x.n <= it.n1), z = zoneCls(it.zone);
    const btn = (x, single) => {
      const e = Check.get(tl.key, x), rec = Check.current(e), res = rec ? rec.result : null, mode = e && e.site ? 'site' : 'plan';
      if (single) {
        return `<button type="button" class="ck-btn${res ? ` has ck-${res}` : ''}" data-ck="${x.n}" aria-label="Schlüsselstelle ${x.n} ${res ? 'ansehen: ' + Check.label(res) : 'beurteilen'}">${res ? `${mark(res)}<span class="ck-bt"><b>${esc(Check.label(res))}</b><small>${esc(Check.modeLabel(mode))}, ${U.fmt.date(rec.at)}</small></span><span class="ck-edit">Ändern</span>` : `${Icons.ui('target', 18)}<span class="ck-bt"><b>Beurteilen</b></span>`}</button>`;
      }
      return `<button type="button" class="ck-chip${res ? ` has ck-${res}` : ''}" data-ck="${x.n}" aria-label="Schlüsselstelle ${x.n} ${res ? 'ansehen: ' + Check.label(res) : 'beurteilen'}">${res ? mark(res) : ''}<b>${x.n}</b></button>`;
    };
    return `<div class="fp-act ${z}"><span class="fp-t"></span><span class="fp-rail"></span><span class="fp-ck">${xs.length === 1 ? btn(xs[0], true) : `<span class="ck-lbl">Beurteilen</span>${xs.map((x) => btn(x, false)).join('')}`}</span></div>`;
  }
  function cruxRow(it, k, on, tl) {
    const c = it.c, z = zoneCls(it.zone), grp = it.n1 > it.n;
    const chips = [c.elev != null ? (c.elevMin != null && c.elev - c.elevMin >= 40 ? `${U.fmt.num(c.elevMin)}–${U.fmt.m(c.elev)}` : U.fmt.m(c.elev)) : '', grp ? `${dist(c.len)} gesamt` : `${dist(c.len)} lang`, grp ? `max. ${U.fmt.deg(c.maxSteep)}` : ''].filter(Boolean);
    const alt = it.alt ? `<span class="fp-alt">${Icons.ui('route', 14)}<span>Alternative: Die optimierte Route weicht rund ${U.fmt.num(Math.round(it.alt.dist / 10) * 10)} m Richtung ${esc(it.alt.dir)} aus (Risiko ${rText(it.alt.rx)}).</span></span>` : '';
    const label = grp ? `Schlüsselstellen ${it.n}–${it.n1}` : `Schlüsselstelle ${it.n}`;
    const first = tl && tl.key && !grp ? Check.result(tl.key, tl.cruxes.find((x) => x.n === it.n)) : null;
    const row = `<button type="button" class="fp-row fp-cx ${z}" data-fp="${k}" aria-pressed="${on}" aria-label="${label}, ${esc(CFG.risk[it.zone].name)}">
      <span class="fp-t">${U.fmt.time(it.t)}</span><span class="fp-rail"><b class="fp-num ${z}${grp ? ' grp' : ''}">${grp ? `${it.n}–${it.n1}` : it.n}</b></span>
      <span class="fp-c"><span class="fp-ch"><b>${label}${first ? mark(first) : ''}</b><span class="fp-risk ${z}">Risiko ${rText(c.r)}</span></span>
        <span class="fp-chips">${chips.map((x) => `<span>${esc(x)}</span>`).join('')}</span>
        <span class="fp-why">${esc(it.short)}</span><span class="fp-more">${esc(it.why)}</span>
        ${it.rec ? `<span class="fp-rec">${Icons.ui('alert', 14)}<span>${esc(it.rec)}</span></span>` : ''}${alt}</span></button>`;
    return tl && tl.key ? `<div class="fp-cxw">${row}${ckRow(tl, it)}</div>` : row;
  }
  // steile Stelle ≥ 30° im grünen Bereich: nur eine kurze Zeile, keine Nummer
  function steepRow(it, k, on) {
    const c = it.c, txt = [it.count > 1 ? 'steile Stellen, grün' : 'steile Stelle, grün', dist(c.len), `bis ${U.fmt.deg(c.maxSteep)}`].join(' · ');
    return `<button type="button" class="fp-row fp-st z0" data-fp="${k}" aria-pressed="${on}"><span class="fp-t">${U.fmt.time(it.t)}</span><span class="fp-rail"><i class="fp-tick"></i></span><span class="fp-c"><span class="fp-lt">${esc(txt)}</span></span></button>`;
  }
  function legRow(it, k, on) {
    const z = zoneCls(it.zone);
    const txt = [it.zone == null ? 'ohne Daten' : ZONE[it.zone], dist(it.distM), it.upM >= 5 ? `+${U.fmt.num(it.upM)} Hm` : '', dur(it.min)].filter(Boolean).join(' · ');
    return `<button type="button" class="fp-row fp-leg ${z}" data-fp="${k}" aria-pressed="${on}"><span class="fp-t">${U.fmt.time(it.t)}</span><span class="fp-rail"></span><span class="fp-c"><span class="fp-lt">${esc(txt)}</span></span></button>`;
  }
  const endRow = (it, k, on, kind, title, icon, zone) => `<button type="button" class="fp-row fp-${kind} ${zoneCls(zone)}" data-fp="${k}" aria-pressed="${on}"><span class="fp-t">${U.fmt.time(it.t)}</span><span class="fp-rail"><i class="fp-node">${icon}</i></span><span class="fp-c"><span class="fp-ch"><b>${title}</b><span class="fp-el">${it.elev != null ? U.fmt.m(it.elev) : ''}</span></span></span></button>`;

  /* Fahrplan als HTML; sel = Index der gewählten Zeile (data-fp). Zeilen: <button data-fp="k"> (k = Index in tl.items) */
  function html(tl, sel = -1) {
    const next = tl.items[1];
    return `<div class="fp" role="list">${tl.items.map((it, k) => {
      const on = k === sel;
      if (it.kind === 'crux') return cruxRow(it, k, on, tl);
      if (it.kind === 'leg') return legRow(it, k, on);
      if (it.kind === 'steep') return steepRow(it, k, on);
      if (it.kind === 'start') return endRow(it, k, on, 'start', 'Start', '', next && next.zone != null ? next.zone : 0);
      return endRow(it, k, on, 'summit', 'Gipfel', Icons.icon('mountain', 14), null);
    }).join('')}</div>`;
  }

  // Zeile des Fahrplans, die die Nummer n (Karte, Profil) enthält; -1 wenn keine
  const rowOf = (tl, n) => tl.items.findIndex((it) => it.kind === 'crux' && n >= it.n && n <= it.n1);
  // Zeile, die einen Abschnitt (a … e) hervorhebt (Abschnitt, Schlüsselstelle, steile Stelle); Start und Gipfel nur als Punkt
  const isSpan = (it) => it.kind === 'leg' || it.kind === 'crux' || it.kind === 'steep';

  /* ── 3D-Ansicht (View3D, Modul von Agent C): Knopf nur, wenn das Modul da ist; Schlüsselstellen mit den Nummern des Fahrplans ── */
  const has3d = () => typeof View3D !== 'undefined';
  const button3d = (cls) => (has3d() ? `<button type="button" class="${cls}" data-act="3d" aria-label="3D-Ansicht">${Icons.ui('cube', 18)}<span>3D</span></button>` : '');
  function open3d(an, name) {
    if (!has3d()) return;
    View3D.open({
      line: an.line, samples: an.samples, name,
      cruxes: cruxes(an).map((x) => ({ n: x.n, zone: x.zone, i: x.i, i0: x.c.i0, i1: x.c.i1, d0: x.c.d0, d1: x.c.d1, r: x.c.r, maxSteep: x.c.maxSteep, aspect: x.c.aspect, elev: x.c.elev, lat: x.s.lat, lon: x.s.lon, ...Risk.describe(x.c) })),
    });
  }

  return { day, startMs, topOf, cruxes, rowOf, isSpan, build, html, button3d, open3d };
})();
