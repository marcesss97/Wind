/* ══════════════════════════ 57 · Einzelhang-Check: gemeinsame Oberfläche (Detail, Route, Karte, Unterwegs) ══════════════════════════
   Bausteine, die Detail (69), Route planen (70), die Karte und die Seite «check» (73) teilen. Logik und Speicher: Check (48).
   spec = {key (Check.tourKey), name, an (Tour.analyze), ev (Finder.evaluate | null), cruxes (Timeline.cruxes: [{n, c, zone, i, s}]), openRoute? (Umgehen: Route optimieren)}
   · sectionHtml(spec, {track}) → Abschnitt «Einzelhang-Check» mit Zähler («3 von 5 beurteilt»), Zeile je Stelle, Schalter «Unterwegs» (nur Detail)
   · bind(root, getSpec) verdrahtet [data-ck] (Stelle beurteilen) und den Schalter; open(spec, n, mode) öffnet die Seite «check»
   · pinPopup(spec, n) Fenster an der Nummer auf der Karte (Beurteilen / Ergebnis ändern)
   · ring(spec, x) Ergebnis einer Stelle für MapView.tour (Ring um die Nummer)
   · Track: «Unterwegs» (nur nach dem Einschalten im Detail, kein Dauer-GPS): MapView.watch; liegt eine Stelle näher als CFG.check.nearM, zeigt die Leiste
     #ck-hint «Du bist bei Schlüsselstelle 3 (120 m)»; Antippen öffnet den Check im Modus «vor Ort». Endet beim Ausschalten, mit der Leiste (✕) oder bei einer anderen Tour. */
const CheckUI = (() => {
  const C = CFG.check, esc = U.esc;
  const zoneCls = (z) => `z${z == null ? 0 : z}`;

  /* ── Abzeichen und Zeilen ── */
  const badge = (res, text) => `<span class="ck-badge ck-${res}">${Icons.ui(Check.RES[res].ico, 12)}<span>${esc(text || Check.label(res))}</span></span>`;
  const cruxLine = (x) => {
    const c = x.c;
    return [`${U.fmt.deg(c.maxSteep)}${c.aspect != null ? ' ' + U.fmt.aspect(c.aspect) : ''}`, c.elev != null ? U.fmt.m(c.elev) : '', `${U.fmt.num(Math.round(c.len / 10) * 10)} m`].filter(Boolean).join(' · ');
  };
  const ring = (spec, x) => (spec.key ? Check.result(spec.key, x) : null);
  const countText = (spec) => { const p = Check.progress(spec.key, spec.cruxes); return `${p.done} von ${p.total} ${p.total === 1 ? 'Schlüsselstelle' : 'Schlüsselstellen'} beurteilt`; };

  function rowHtml(spec, x) {
    const e = Check.get(spec.key, x), rec = Check.current(e), mode = e && e.site ? 'site' : 'plan';
    return `<button type="button" class="vrow tight ck-row" data-ck="${x.n}" aria-label="Schlüsselstelle ${x.n} ${rec ? 'ansehen' : 'beurteilen'}">
      <span class="ck-num ${zoneCls(x.zone)}" aria-hidden="true">${x.n}</span>
      <span class="vtext"><b>Schlüsselstelle ${x.n}</b><span>${esc(rec ? `${Check.modeLabel(mode)}, ${U.fmt.date(rec.at)} ${U.fmt.time(rec.at)}` : cruxLine(x))}</span></span>
      ${rec ? badge(rec.result, Check.RES[rec.result].short) : '<span class="ck-todo">Beurteilen</span>'}${Icons.ui('next', 16, 'chev')}</button>`;
  }
  function sectionHtml(spec, { track = false } = {}) {
    const rows = spec.cruxes.map((x) => rowHtml(spec, x)).join('');
    const head = `<div class="vhead"><h2>Einzelhang-Check</h2></div>${spec.cruxes.length ? `<p class="ck-count" data-ck-count>${esc(countText(spec))}</p>` : ''}`;
    if (!spec.cruxes.length) return `${head}<div class="vgroup"><div class="vnote">Diese Route hat keine orangen oder roten Schlüsselstellen. Grüne steile Stellen stehen im Fahrplan.</div></div>`;
    const on = Track.active && Track.key === spec.key;
    const tr = track ? `<div class="vrow tight ck-track"><span class="vic${on ? ' acc' : ''}">${Icons.ui('navigate', 16)}</span><span class="vtext"><b>Unterwegs</b><span>${on ? 'Standort an: Hinweis bei Schlüsselstellen unter ' + C.nearM + ' m' : 'Hinweis bei Schlüsselstellen in der Nähe (Standort nur solange eingeschaltet)'}</span></span>
      <button type="button" class="vswitch" role="switch" aria-checked="${on}" aria-label="Unterwegs-Hinweise" data-ck-track><i></i></button></div>` : '';
    return `${head}<div class="vgroup">${rows}${tr}</div><p class="dt-fine ck-fine">Planungshilfe nach Merkblatt «Achtung Lawinen!». Sie ersetzt die Beurteilung vor Ort nicht.</p>`;
  }

  /* ── Öffnen ── */
  function open(spec, n, mode) {
    const x = spec.cruxes.find((c) => c.n === n);
    if (!x) return;
    MapView.closePopup();
    Sheet.open('check', { spec, n, mode: mode || null });
  }
  // Klicks auf [data-ck] und den Unterwegs-Schalter in root; getSpec() liefert den aktuellen spec
  function bind(root, getSpec, { onTrack } = {}) {
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-ck], [data-ck-track]');
      if (!t || !root.contains(t)) return;
      const spec = getSpec();
      if (!spec) return;
      if (t.dataset.ck != null) { e.stopPropagation(); open(spec, +t.dataset.ck); return; }
      const on = t.getAttribute('aria-checked') !== 'true';
      if (on) Track.start(spec); else Track.end();
      if (onTrack) onTrack();
    });
  }

  /* ── Fenster an der Nummer auf der Karte ── */
  function pinPopup(spec, n) {
    const x = spec.cruxes.find((c) => c.n === n);
    if (!x || !spec.key) return;
    const rec = Check.current(Check.get(spec.key, x));
    const el = U.h(`<div class="ck-pp"><div class="ck-pph"><span class="ck-num ${zoneCls(x.zone)}">${x.n}</span><span><b>Schlüsselstelle ${x.n}</b><small>${esc(cruxLine(x))}</small></span></div>
      <button type="button" class="ck-ppb${rec ? ' has ck-' + rec.result : ''}">${rec ? `${badge(rec.result)}<span>Ändern</span>` : `${Icons.ui('target', 18)}<span>Beurteilen</span>`}</button></div>`);
    U.$('.ck-ppb', el).addEventListener('click', () => open(spec, n));
    MapView.popupAt(x.s, el);
  }

  /* ── GPX mit Ergebnissen als Wegpunkte ── */
  function exportGpx(spec, name, samples, fallback) {
    U.gpx.save(name, samples, fallback, { waypoints: spec && spec.key ? Check.waypoints(spec.key, spec.cruxes) : [] });
  }

  /* ── Unterwegs ── */
  const Track = (() => {
    let stop = null, spec = null, bar, main, near = null, fix = null;
    const els = () => { if (!bar) { bar = U.$('#ck-hint'); main = U.$('#ck-hint-main'); } return !!bar; };
    // Abstand (m) vom Standort zur Stelle: nächster Punkt der Linie innerhalb der Stelle
    const distTo = (p, x) => {
      const s = spec.an.samples; let best = Infinity;
      for (let i = x.c.i0; i <= x.c.i1; i++) best = Math.min(best, U.geo.dist(p, s[i]));
      return best;
    };
    // Die Leiste liegt über Karte und Sheet (fest an der Seite): bei vollem Sheet ganz oben, sonst unter den schwebenden Karten (Bulletin, Messwerte, Linienwahl)
    const place = () => {
      if (!bar) return;
      if (bar.parentNode !== document.body) document.body.appendChild(bar);
      const full = Sheet.detent === 'full' && !Sheet.wide, tl = U.$('.float-tl');
      bar.style.setProperty('--ck-top', full || !tl ? 'calc(8px + var(--sat))' : `${Math.round(tl.getBoundingClientRect().bottom) + 8}px`);
    };
    function paint() {
      if (!els()) return;
      const on = !!spec;
      bar.hidden = !on || Sheet.current === 'check';
      if (!on) return;
      place();
      bar.classList.toggle('near', !!near);
      const set = (n, t1, t2, go) => { U.$('.ck-hint-n', bar).textContent = n; U.$('.ck-hint-t b', bar).textContent = t1; U.$('.ck-hint-t span', bar).textContent = t2; U.$('.ck-hint-go', bar).textContent = go; };
      if (!fix) { set('', 'Unterwegs', 'Standort wird gesucht …', ''); U.$('.ck-hint-n', bar).hidden = true; return; }
      U.$('.ck-hint-n', bar).hidden = false;
      if (near) { const rec = Check.current(Check.get(spec.key, near.x)); set(String(near.x.n), `Du bist bei Schlüsselstelle ${near.x.n} (${U.fmt.num(Math.round(near.d / 10) * 10)} m)`, `${rec ? `Zuletzt: ${Check.label(rec.result)}` : 'Noch nicht beurteilt'} · Tippen: vor Ort beurteilen`, ''); return; }
      const nx = spec.cruxes.map((x) => ({ x, d: distTo(fix, x) })).sort((a, b) => a.d - b.d)[0];
      set('', 'Unterwegs', nx ? `Nächste Schlüsselstelle ${nx.x.n}: ${nx.d >= 1000 ? U.fmt.km(nx.d) : U.fmt.num(Math.round(nx.d / 10) * 10) + ' m'}` : 'Keine Schlüsselstelle', '');
      U.$('.ck-hint-n', bar).hidden = true;
    }
    function onFix(p) {
      fix = p;
      const all = spec.cruxes.map((x) => ({ x, d: distTo(p, x) })).sort((a, b) => a.d - b.d);
      near = all.length && all[0].d < C.nearM ? all[0] : null;
      paint();
    }
    function start(s) {
      end();
      spec = s; fix = null; near = null;
      stop = MapView.watch(onFix, (err) => { MapView.toast(err && err.code === 1 ? 'Der Zugriff auf den Standort wurde nicht erlaubt' : 'Standort ist gerade nicht verfügbar', { error: true }); end(); U.bus.emit('check:track'); });
      paint();
      U.bus.emit('check:track');
    }
    function end() {
      if (stop) stop();
      stop = null; spec = null; near = null; fix = null;
      if (els()) bar.hidden = true;
      U.bus.emit('check:track');
    }
    function wire() {
      if (!els()) return;
      main.addEventListener('click', () => { if (spec && near) open(spec, near.x.n, 'site'); });
      U.$('#ck-hint-x').addEventListener('click', end);
      U.bus.on('sheet:page', () => paint());
      U.bus.on('sheet:inset', () => { if (spec) place(); });
      window.addEventListener('resize', () => { if (spec) place(); });
      if (window.ResizeObserver && U.$('.float-tl')) new ResizeObserver(() => { if (spec) place(); }).observe(U.$('.float-tl'));
    }
    return { start, end, wire, paint, get active() { return !!spec; }, get key() { return spec ? spec.key : null; } };
  })();

  return { badge, cruxLine, ring, countText, sectionHtml, rowHtml, open, bind, pinPopup, exportGpx, Track };
})();
