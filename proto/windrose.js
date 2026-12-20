  /* ═══ Prototyp: Windrose-Navigation (erscheint beim Scrollen; tippen oder halten und ziehen) ═══
     Stil «Instrument»: Zifferblatt wie ein Schweizer Uhren- bzw. Flugkompass, zweitönige gefüllte Symbole,
     schlanker Zeiger, Live-Werte als ruhige Zeile unter dem Namen. Varianten: Graphit (dunkel) und Bund (hell). */
  (() => {
    // Symbole als Medaillons im Stil Schweizer Ortsvignetten: Kreisscheibe, feine Linienzeichnung, wenige ruhige Töne;
    // das Hauptmotiv ragt oben über den Kreis hinaus.
    let mdN = 0;
    const P = {
      blau: { d: '#8fbfe6', m: '#5d9bd3', l: '#d6e8f6', ln: '#1f5a94' },
      gruen: { d: '#9ec887', m: '#6fa557', l: '#cfe4c1', ln: '#36692a' },
      ocker: { d: '#c39252', m: '#a8763a', l: '#e6cfa6', ln: '#6a4720' },
      schiefer: { d: '#46506d', m: '#2f3750', l: '#c9cfdd', ln: '#1f2436' },
      rost: { d: '#c77a5c', m: '#a85a3f', l: '#ecc7b4', ln: '#6b2f1c' },
    };
    const CR = '#fbf6ec';
    const M = (p, scene, fg) => { const id = 'md' + (mdN++);
      return `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="${id}a"><circle cx="32" cy="35" r="27"/></clipPath>`
        + `<clipPath id="${id}b"><circle cx="32" cy="35" r="27"/><rect x="-12" y="-12" width="88" height="47"/></clipPath></defs>`
        + `<g stroke="${p.ln}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" fill="none">`
        + `<circle cx="32" cy="35" r="27" fill="${p.d}" stroke="none"/><g clip-path="url(#${id}a)">${scene}</g>`
        + `<circle cx="32" cy="35" r="27"/><g clip-path="url(#${id}b)">${fg}</g></g></svg>`; };
    const b = P.blau, g = P.gruen, o = P.ocker, s = P.schiefer, r = P.rost;
    const SYM = {
      // Sonne hinter Wolke über Voralpen
      wetter: M(b, `<path d="M0 50 12 41l7 4 11-9 10 8 8-5 16 9v20H0z" fill="${b.l}"/><path d="M0 56 18 51l14 3 14-4 18 5v13H0z" fill="${b.m}"/><path d="M22 47l4-2M36 41l3 3M49 46l3 2"/>`,
        `<circle cx="41" cy="16" r="8.5" fill="#f4d58a"/><path d="M41 2.5v3M50.5 6.5l-2.1 2.1M54.5 16h-3M31.5 6.5l2.1 2.1"/>`
        + `<path d="M15 34h27a6.5 6.5 0 0 0 .5-13 8.5 8.5 0 0 0-16-2.5 7.5 7.5 0 0 0-11.5 15.5z" fill="${CR}"/><path d="M27 21.5a6 6 0 0 1 5-3"/>`),
      // rot-weisser Windsack über Hügeln
      wind: M(g, `<path d="M0 44c12-6 22-6 34-2s22 3 30-1v24H0z" fill="${g.l}"/><path d="M0 52c14-5 26-4 36 0s20 3 28 0v12H0z" fill="${g.m}"/>`
        + `<path d="M8 50c1.5-3 4.5-3 6 0M44 55c1.5-3 4.5-3 6 0M50 47c1.2-2.4 3.6-2.4 4.8 0"/>`,
        `<path d="M21 62V5"/><circle cx="21" cy="4.5" r="1.4" fill="${CR}"/>`
        + `<path d="M22 7 30 8.3v10.4L22 20z" fill="#d9523c"/><path d="M30 8.3 38 9.6v7.8L30 18.7z" fill="${CR}"/><path d="M38 9.6 47 11v5l-9 1.4z" fill="#d9523c"/>`
        + `<path d="M36 26h14a3 3 0 1 0-3-3M40 31h12"/>`),
      // gefaltete Landeskarte mit Route und Stecknadel
      karte: M(o, `<path d="M-4 20c14 4 22 14 36 14s22-10 36-8M-4 30c14 4 22 14 36 14s22-10 36-8M-4 40c14 4 22 14 36 14s22-10 36-8" stroke="${o.l}" stroke-width="1.1"/>`,
        `<path d="M10 31 23 27v25l-13 4z" fill="${CR}"/><path d="M23 27l15 4v25l-15-4z" fill="${o.l}"/><path d="M38 31l14-4v25l-14 4z" fill="${CR}"/>`
        + `<path d="M12 46c3-3 7-3 9 0-2 3-6 3-9 0z" fill="#9cc6e6"/><path d="M26 33c4 2 7 5 9 9M41 36c4 0 7 3 9 6" stroke-width="1"/>`
        + `<path d="M14 38l6 3 7-4 7 6 8-3 7 3" stroke="#c0432c" stroke-dasharray="2 2.2"/>`
        + `<path d="M42 27c-5-6-7-9-7-12.5a7 7 0 0 1 14 0c0 3.5-2 6.5-7 12.5z" fill="#d9523c"/><circle cx="42" cy="14.5" r="2.6" fill="${CR}"/>`),
      // Panoramakamera auf Mast über dem Tal
      cams: M(o, `<path d="M0 46 10 37l6 4 10-12 9 9 7-5 9 8 13-5v28H0z" fill="${CR}"/><path d="M26 29l-3 9 5 3M35 38l2 6M42 33l2 5" />`
        + `<path d="M0 53c12-3 24-2 34 1s20 2 30-1v11H0z" fill="${o.m}"/>`,
        `<path d="M32 62V24"/><path d="M27 62h10"/><path d="M16 15a16 6 0 0 0 32 0" stroke-dasharray="2.2 2.4"/>`
        + `<rect x="23" y="6" width="18" height="16" rx="3" fill="${o.l}"/><path d="M23 11h18"/><circle cx="32" cy="15.5" r="4" fill="${CR}"/><circle cx="32" cy="15.5" r="1.6" fill="${o.ln}"/>`
        + `<circle cx="38" cy="8.5" r=".9" fill="#d9523c" stroke="none"/>`),
      // Gipfel mit abgehendem Schneebrett und Staubwolke
      lawine: M(s, `<path d="M0 64V56l64-2v10z" fill="${s.l}"/>`,
        `<path d="M-2 64 16 36l6 4L36 7l8 14 4-2 18 33v12z" fill="${CR}"/>`
        + `<path d="M36 7l8 14 4-2 18 33v12H40l-2-24z" fill="${s.l}"/>`
        + `<path d="M39 15l3 9M42 26l4 10M46 34l5 12M52 34l6 14M44 44l3 12M37 30l2 14M30 26l-6 12" stroke-width="1"/>`
        + `<path d="M15 44l3-2.2 2.4 1.6 3-3 2 1 3.4-4.2" stroke-width="1.8"/>`
        + `<path d="M19 48l3 1-1 3-3-1zM26 47l2.5 1-1 2.4-2.5-1z" fill="${s.l}"/>`
        + `<path d="M6 60a5 5 0 0 1 7-6 5.5 5.5 0 0 1 10 1 4.5 4.5 0 0 1 7 5z" fill="#e4e8f0"/>`),
      // Gipfelkreuz und Aufstiegsspur
      tour: M(s, ``,
        `<path d="M-2 64 12 44l8 4 10-30 12 18 6-3 18 26v5z" fill="${CR}"/><path d="M30 18l12 18 6-3 18 26v5H34l-2-30z" fill="${s.l}"/>`
        + `<path d="M34 26l2 8M41 38l3 8M50 40l4 9M38 46l2 10" stroke-width="1"/>`
        + `<path d="M30 18V5M26 9h8"/><path d="M22 60l10-5-8-5 8-5-6-5 6-6" stroke="#c0432c" stroke-dasharray="2 2"/>`),
      // Gleitschirm über dem See
      fliegen: M(b, `<path d="M0 46c10-4 20-3 30 0s22 3 34-1v19H0z" fill="${b.l}"/><path d="M0 54h64v10H0z" fill="${b.m}"/><path d="M8 58h10M30 60h14M48 57h8" stroke="${b.l}"/>`,
        `<path d="M9 20C16 6 48 6 55 20l-4 3C44 12 20 12 13 23z" fill="#f4d58a"/><path d="M17 12.5l3 4.6M25 9l1.6 5M32 8v5M39 9l-1.6 5M47 12.5l-3 4.6" stroke-width="1"/>`
        + `<path d="M13 23 31 40M20 15.5 31.5 40M44 15.5 32.5 40M51 23 33 40" stroke-width=".8"/><circle cx="32" cy="41.5" r="2.2" fill="${CR}"/><path d="M29.5 44h5l-1 4h-3z" fill="#d9523c"/>`),
      // Sirene auf dem Dach
      meld: M(r, `<path d="M0 64V46l8-6 8 6v-4h8v-6l8-6 8 6v8l6-4 8 5 10-2v21z" fill="${r.l}"/><path d="M6 50h3v4H6zM30 40h4v4h-4zM50 52h3v4h-3z"/>`,
        `<path d="M32 62V24"/><path d="M24 24h16l-3-7H27z" fill="${CR}"/><path d="M26.5 17h11l-2-6h-7z" fill="${r.l}"/><path d="M30 11V8h4v3"/>`
        + `<path d="M18 9a14 14 0 0 0 0 16M13 6a20 20 0 0 0 0 22M46 9a14 14 0 0 1 0 16M51 6a20 20 0 0 1 0 22"/>`),
      // Lupe über der Karte
      such: M(o, `<path d="M-4 24c14 4 22 14 36 14s22-10 36-8M-4 36c14 4 22 14 36 14s22-10 36-8M-4 48c14 4 22 14 36 14s22-10 36-8" stroke="${o.l}" stroke-width="1.1"/>`,
        `<path d="M38 38l14 14" stroke-width="5.5"/><path d="M38 38l14 14" stroke="${o.l}" stroke-width="2.5"/>`
        + `<circle cx="28" cy="28" r="14" fill="${CR}"/><path d="M17 33l6-6 4 3 6-8 7 9" /><path d="M20 22a9 9 0 0 1 6-4" stroke-width="1"/>`),
    };
    const ROSE = [
      { t: 'Wetter', nav: 'tag', ic: 'wetter', sub: 'MeteoSchweiz' },
      { t: 'Wind', nav: 'wind/live', ic: 'wind', sub: 'MeteoSchweiz' },
      { t: 'Karten', nav: 'karte', ic: 'karte', sub: 'swisstopo' },
      { t: 'Webcams', nav: 'cams/map', ic: 'cams', sub: 'Roundshot · Windy' },
      { t: 'Lawinen', nav: 'schnee/bulletin', ic: 'lawine', sub: 'SLF' },
      { t: 'Touren', nav: 'schnee/planer', ic: 'tour', sub: 'swisstopo · SLF' },
      { t: 'Fliegen', nav: 'xc', ic: 'fliegen', sub: 'DWD ICON' },
      { t: 'Meldungen', nav: 'meldungen/alert', ic: 'meld', sub: 'Alertswiss' },
    ];
    // Live-Werte aus den Daten der Startseite: ruhige Zeile unter dem Namen, Gefahrenstufe mit SLF-Farbe als kleines Quadrat
    const AV = ['', '#ccff66', '#ffff00', '#ff9900', '#ff0000', '#9c0000'];
    function live(r) {
      try {
        if (r.live === 'wind') { const m = /Böe\s+(\d+)/.exec(($('#tf-wind') || {}).textContent || ''); if (m) return `Böe ${m[1]} km/h`; }
        if (r.live === 'lawine' && typeof BULL !== 'undefined' && BULL.max) return `<i class="lv" style="background:${AV[BULL.max]}"></i>Stufe ${BULL.max}`;
        if (r.live === 'meld' && typeof MELD !== 'undefined' && MELD.al && MELD.al.list.length) return `${MELD.al.list.length} aktiv`;
      } catch { /* ohne Wert */ }
      return r.sub || '';
    }
    const C = 185, R = 118;
    const pol = (r, deg) => { const a = deg * Math.PI / 180; return [(C + r * Math.sin(a)).toFixed(2), (C - r * Math.cos(a)).toFixed(2)]; };
    // Lünette: Teilstriche je 2°, längere je 10°, Gradzahlen je 30°, Himmelsrichtungen
    let bezel = '';
    for (let d = 0; d < 360; d += 2) {
      const major = d % 10 === 0, card = d % 90 === 0;
      const [x1, y1] = pol(177, d), [x2, y2] = pol(card ? 165 : major ? 168 : 172, d);
      bezel += `<line class="${card ? 'tk3' : major ? 'tk2' : 'tk1'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    }
    ['N', 'O', 'S', 'W'].forEach((L, i) => { const [x, y] = pol(155, i * 90); bezel += `<text class="card${i ? '' : ' n'}" x="${x}" y="${y}">${L}</text>`; });
    // feine Höhenlinien als Hintergrund (Anklang an die Landeskarte)
    const contours = Array.from({ length: 9 }, (_, i) => { const r = 60 + i * 34, k = 1 + i * .02;
      return `<path d="M${200 - r} ${300 + i * 3}c${r * .3} ${-r * .55 * k} ${r * 1.1} ${-r * .62} ${r * 1.45} ${-r * .2}s${r * .7} ${r * .7} ${r * .45} ${r * .95}s${-r * 1.2} ${r * .55} ${-r * 1.6} ${r * .1}z"/>`; }).join('');
    const ov = document.createElement('div');
    ov.className = 'rose-ov';
    ov.innerHTML = `<svg class="rose-topo" viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke-width=".8">${contours}</g></svg>
      <div class="rose-hint"><b>Themen</b><span>Antippen, oder Knopf halten und hinziehen</span></div>
      <div class="rose"><svg class="rose-dial" viewBox="0 0 370 370" aria-hidden="true">
        <defs><radialGradient id="rdF" cx=".5" cy=".42" r=".62"><stop offset="0" class="f0"/><stop offset="1" class="f1"/></radialGradient></defs>
        <circle class="bez" cx="${C}" cy="${C}" r="182"/><circle class="face" cx="${C}" cy="${C}" r="170" fill="url(#rdF)"/><circle class="hair" cx="${C}" cy="${C}" r="74"/>${bezel}
        <path class="arc" d=""/></svg>
      <div class="rose-hand"><svg viewBox="0 0 24 200"><path class="nr" d="M12 6 19 100H5z"/><path class="nr2" d="M12 6 12 100H5z"/><path class="nb" d="M12 194 19 100H5z"/><path class="nb2" d="M12 194 12 100H5z"/><circle class="hp" cx="12" cy="100" r="4"/></svg></div>
      ${ROSE.map((r, i) => { const [x, y] = pol(R, i * 45); return `<button class="rose-it" data-i="${i}" style="left:${x}px;top:${y}px;transition-delay:${50 + i * 24}ms"><span class="ri">${SYM[r.ic]}</span><span class="rose-lb">${r.t}</span><span class="rose-v"></span></button>`; }).join('')}
      <button class="rose-c" data-c aria-label="Suche">${SYM.such}<span>Suche</span></button></div>
      <div class="rose-style" role="group" aria-label="Stil"><button data-st="bund">Hell</button><button data-st="graphit">Dunkel</button></div>`;
    document.body.appendChild(ov);
    // auf schmalen Telefonen verkleinern
    const fit = () => ov.style.setProperty('--k', Math.min(1, (innerWidth - 12) / 370).toFixed(3));
    fit(); addEventListener('resize', fit);
    const setStyle = (st) => { ov.classList.toggle('bund', st === 'bund'); fab.classList.toggle('bund', st === 'bund'); ov.querySelectorAll('[data-st]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === st))); try { localStorage.setItem('obudir.roseStyle3', st); } catch { /* egal */ } };
    const fab = document.createElement('button');
    fab.className = 'rose-fab';
    fab.setAttribute('aria-label', 'Navigation');
    fab.innerHTML = `<svg viewBox="0 0 64 64"><circle class="fr" cx="32" cy="32" r="31"/><circle class="ff" cx="32" cy="32" r="28.5"/>
      ${Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180, l = i % 9 ? 2 : 4; return `<line class="${i % 9 ? 'tk1' : 'tk3'}" x1="${(32 + 26 * Math.sin(a)).toFixed(2)}" y1="${(32 - 26 * Math.cos(a)).toFixed(2)}" x2="${(32 + (26 - l) * Math.sin(a)).toFixed(2)}" y2="${(32 - (26 - l) * Math.cos(a)).toFixed(2)}"/>`; }).join('')}
      <g class="fab-n"><path class="ht" d="M32 11.5 34.4 32h-4.8z"/><path class="hw" d="M32 52.5 34.4 32h-4.8z"/><circle class="hp" cx="32" cy="32" r="2.4"/></g></svg>`;
    document.body.appendChild(fab);
    setStyle((() => { try { return localStorage.getItem('obudir.roseStyle3') || 'bund'; } catch { return 'bund'; } })());
    const badge = document.createElement('div');
    badge.className = 'proto-badge'; badge.textContent = 'Prototyp';
    document.body.appendChild(badge);
    const hand = ov.querySelector('.rose-hand'), arc = ov.querySelector('.arc'), items = [...ov.querySelectorAll('.rose-it')];
    // markierter Bogen auf der Lünette für den gewählten Sektor (±20°)
    const arcPath = (deg) => { const [x1, y1] = pol(179.5, deg - 20), [x2, y2] = pol(179.5, deg + 20); return `M${x1} ${y1}A179.5 179.5 0 0 1 ${x2} ${y2}`; };
    let sel = -1, drag = null, rot = 0;
    const select = (i) => {
      if (i === sel) return;
      sel = i;
      items.forEach((b, j) => b.classList.toggle('sel', j === i));
      arc.setAttribute('d', i >= 0 ? arcPath(i * 45) : '');
      if (i >= 0) {
        const d = ((i * 45 - rot) % 360 + 540) % 360 - 180;
        rot += d; hand.style.transform = `rotate(${rot}deg)`;
        if (navigator.vibrate) navigator.vibrate(6);
      }
    };
    const open = () => {
      items.forEach((b, i) => { b.querySelector('.rose-v').textContent = ROSE[i].sub; });
      select(-1); ov.classList.add('on');
      rot = 0; hand.style.transition = 'none'; hand.style.transform = 'rotate(-160deg)';
      requestAnimationFrame(() => requestAnimationFrame(() => { hand.style.transition = ''; hand.style.transform = 'rotate(0deg)'; }));
    };
    const close = () => { ov.classList.remove('on'); select(-1); };
    const go = (i) => { close(); navigate(ROSE[i].nav); };
    fab.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = { x: e.clientX, y: e.clientY, moved: false }; open(); });
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) < 34) { select(-1); return; }
      drag.moved = true;
      select(Math.round(((Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360) / 45) % 8);
    });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved && sel >= 0) go(sel);
      else if (d.moved) close();
    });
    ov.addEventListener('click', (e) => {
      if (drag) return;
      const stb = e.target.closest('[data-st]'); if (stb) { setStyle(stb.dataset.st); return; }
      const it = e.target.closest('.rose-it');
      if (it) { select(+it.dataset.i); setTimeout(() => go(+it.dataset.i), 180); return; }
      if (e.target.closest('[data-c]')) { close(); openQuick(); setTimeout(() => { const q = $('#qj-q'); if (q) q.focus(); }, 60); return; }
      close();
    });
    // sichtbar, sobald der Himmel weitgehend aus dem Bild ist (nur Startseite); die Nadel des Knopfs schwingt beim Scrollen leicht
    const sc = $('#home-scroll'), fn = fab.querySelector('.fab-n');
    const sync = () => {
      fab.classList.toggle('on', !S.view && sc.scrollTop > $('#sky').offsetHeight * 0.5);
      fn.style.transform = `rotate(${(Math.sin(sc.scrollTop / 260) * 18).toFixed(1)}deg)`;
    };
    sc.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('hashchange', () => { close(); setTimeout(sync, 50); });
    sync();
    // Himmel nach unten ziehen → Suche
    const pull = document.createElement('div');
    pull.className = 'rose-pull'; pull.innerHTML = SYM.such;
    document.body.appendChild(pull);
    let y0 = null;
    sc.addEventListener('touchstart', (e) => { y0 = sc.scrollTop <= 0 && !S.view ? e.touches[0].clientY : null; }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const k = Math.max(0, Math.min(1, (e.touches[0].clientY - y0) / 110));
      pull.style.opacity = k; pull.style.transform = `translateY(${k * 30}px) scale(${0.5 + k * 0.5})`;
      pull.classList.toggle('go', k >= 1);
    }, { passive: true });
    sc.addEventListener('touchend', () => {
      if (y0 == null) return;
      const ok = pull.classList.contains('go');
      y0 = null; pull.style.opacity = 0; pull.style.transform = ''; pull.classList.remove('go');
      if (ok) { openQuick(); setTimeout(() => { const q = $('#qj-q'); if (q) q.focus(); }, 60); }
    }, { passive: true });
  })();
