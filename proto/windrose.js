  /* ═══ Prototyp: Windrose-Navigation (erscheint beim Scrollen; tippen oder halten und ziehen) ═══
     Stil «Instrument»: Zifferblatt wie ein Schweizer Uhren- bzw. Flugkompass, zweitönige gefüllte Symbole,
     schlanker Zeiger, Live-Werte als ruhige Zeile unter dem Namen. Varianten: Graphit (dunkel) und Bund (hell). */
  (() => {
    // Symbole im Stil «modern futuristisch»: feine dunkle Kontur, flächige Farben leicht versetzt dahinter, kleine Funken
    const I = (d) => `<svg viewBox="0 0 32 32" aria-hidden="true">${d}</svg>`;
    const B = '#5ec2f2', Y = '#ffd34d', Rd = '#f0544f', Wh = '#ffffff', Lg = '#dfe9f2';
    const spark = (x, y) => `<path class="o" d="M${x} ${y - 1.6}v3.2M${x - 1.6} ${y}h3.2"/>`;
    const SYM = {
      wetter: I(`<circle cx="20.5" cy="10.5" r="5" fill="${Y}"/><circle class="o" cx="19.5" cy="9.5" r="5"/><path class="o" d="M19.5 1.8v1.6M26.4 4.6l-1.1 1.1M28.2 9.5h-1.6"/>
        <path d="M9.5 27.5h13a4.6 4.6 0 0 0 .6-9.2 6.4 6.4 0 0 0-12.3-1.1 5.2 5.2 0 0 0-1.3 10.3z" fill="${B}" transform="translate(1.2 1.2)"/><path class="o" fill="${Wh}" fill-opacity=".55" d="M9.5 27.5h13a4.6 4.6 0 0 0 .6-9.2 6.4 6.4 0 0 0-12.3-1.1 5.2 5.2 0 0 0-1.3 10.3z"/>${spark(5, 6)}<circle cx="9" cy="11" r=".9" fill="${B}"/>`),
      wind: I(`<path d="M8.5 6.5 14 7.3v8.5l-5.5.6z" fill="${Rd}"/><path d="M14 7.3l5.5.8v6.9l-5.5.8z" fill="${Wh}"/><path d="M19.5 8.1l5.5.8v5.3l-5.5.8z" fill="${Rd}"/>
        <path class="o" d="M8.5 6.5 25 8.9v5.3L8.5 16.4zM14 7.3v8.5M19.5 8.1v6.9"/><path class="o" d="M7 4v24M4 28h6"/><circle cx="7" cy="4" r="1.3" fill="${Y}" class="o"/>
        <path class="o" d="M13 21h9a2 2 0 1 0-2-2M15 25h6.5a1.6 1.6 0 1 1-1.6 1.6"/>${spark(27, 4)}`),
      karte: I(`<path d="M5 8.5 12 6v18l-7 2.5z" fill="${B}" transform="translate(1 1)"/><path d="M12 6l8 2.5v18L12 24z" fill="${Lg}"/><path d="M20 8.5 27 6v18l-7 2.5z" fill="${B}" transform="translate(1 1)"/>
        <path class="o" d="M5 8.5 12 6l8 2.5L27 6v18l-7 2.5L12 24l-7 2.5zM12 6v18M20 8.5v18"/><path class="o" d="M7.5 20.5c2.5-1 3.5-3.5 6-3.5s3.5 1.5 6 0" stroke-dasharray="1.4 1.4"/>
        <path d="M22.5 17.5c-2.6-3-3.6-4.6-3.6-6.2a3.6 3.6 0 0 1 7.2 0c0 1.6-1 3.2-3.6 6.2z" fill="${Rd}"/><path class="o" d="M22.5 17.5c-2.6-3-3.6-4.6-3.6-6.2a3.6 3.6 0 0 1 7.2 0c0 1.6-1 3.2-3.6 6.2z"/><circle cx="22.5" cy="11.3" r="1.2" fill="${Wh}" class="o"/>${spark(5, 4)}`),
      cams: I(`<rect x="5" y="9" width="18" height="13" rx="3" fill="${Lg}" transform="translate(1.2 1.2)"/><rect class="o" x="5" y="9" width="18" height="13" rx="3"/><circle cx="14" cy="15.5" r="4.4" fill="${B}"/><circle class="o" cx="14" cy="15.5" r="4.4"/><circle class="o" cx="14" cy="15.5" r="1.8"/>
        <path d="M23 12.5l5-2.6v11.2l-5-2.6z" fill="${Y}"/><path class="o" d="M23 12.5l5-2.6v11.2l-5-2.6z"/><circle cx="8.5" cy="12" r="1.1" fill="${Rd}"/><path class="o" d="M14 22v4M9.5 27.5h9"/>${spark(26, 5)}<circle cx="5" cy="5" r=".9" fill="${B}"/>`),
      lawine: I(`<path d="M3 27 13 9l4.5 7.5L20 13l9 14z" fill="${B}" transform="translate(1.2 1.2)"/><path class="o" d="M3 27 13 9l4.5 7.5L20 13l9 14z"/><path d="M13 9l2.7 4.6-2.9 1.4-2.3-2.7z" fill="${Wh}" class="o"/>
        <rect x="17.5" y="18.5" width="2.6" height="2" rx=".4" fill="${Wh}" class="o" transform="rotate(18 18.8 19.5)"/><rect x="21.5" y="21.5" width="2.2" height="1.8" rx=".4" fill="${Wh}" class="o" transform="rotate(30 22.6 22.4)"/>
        <path d="M6 27a3 3 0 0 1 5-2.6 3.6 3.6 0 0 1 6.6.4 2.6 2.6 0 0 1 4 2.2z" fill="${Wh}" class="o"/><path d="M26 4l2.4 4.2h-4.8z" fill="${Y}" class="o"/>${spark(5, 7)}`),
      tour: I(`<path d="M3 27 15 7l14 20z" fill="${Lg}" transform="translate(1.2 1.2)"/><path class="o" d="M3 27 15 7l14 20z"/><path d="M15 7l-3.4 5.6 2-.6 1.4 1.4 1.6-1.6 2 .8z" fill="${Wh}" class="o"/>
        <path d="M15 7V2.5l4.5 1.4L15 5.4" fill="${Rd}" class="o"/><path class="o" d="M8 25l6-2-4-2.5 6-2-3.5-2.4 3-1.6" stroke-dasharray="1.3 1.3"/>
        <path class="o" d="M19 25.5l9-5M20.5 27.5l9-5" stroke="${Y}" stroke-width="2.2"/><path class="o" d="M19 25.5l9-5M20.5 27.5l9-5"/>${spark(5, 6)}`),
      fliegen: I(`<path d="M3.5 12.5C7.5 4 24.5 4 28.5 12.5l-3 1.8C21 8.6 11 8.6 6.5 14.3z" fill="${Y}" transform="translate(1 1)"/><path class="o" d="M3.5 12.5C7.5 4 24.5 4 28.5 12.5l-3 1.8C21 8.6 11 8.6 6.5 14.3zM11 8.6l1.3 4M16 7.4V12M21 8.6l-1.3 4"/>
        <path class="o" d="M6.5 14.3 16 23.5M12.3 12.6 16 23.5M19.7 12.6 16 23.5M25.5 14.3 16 23.5" stroke-width=".9"/><circle cx="16" cy="23" r="1.8" fill="${Rd}" class="o"/><path d="M14 25h4l-.8 3.5h-2.4z" fill="${B}" class="o"/>${spark(27, 22)}<circle cx="5" cy="21" r=".9" fill="${B}"/>`),
      meld: I(`<path d="M16 4.5c.8 0 1.5.4 1.9 1.1l10.5 18.3c.8 1.4-.2 3.1-1.8 3.1H5.4c-1.6 0-2.6-1.7-1.8-3.1L14.1 5.6c.4-.7 1.1-1.1 1.9-1.1z" fill="${Y}" transform="translate(1.2 1.2)"/>
        <path class="o" d="M16 4.5c.8 0 1.5.4 1.9 1.1l10.5 18.3c.8 1.4-.2 3.1-1.8 3.1H5.4c-1.6 0-2.6-1.7-1.8-3.1L14.1 5.6c.4-.7 1.1-1.1 1.9-1.1z"/><path class="o" d="M16 12v6.5" stroke-width="2"/><circle cx="16" cy="22" r="1.3" fill="var(--ln)"/>
        <path class="o" d="M24 5.5a5 5 0 0 1 3.5 3.5M25.5 2.5a8.5 8.5 0 0 1 5 5" stroke="${Rd}"/>`),
      such: I(`<circle cx="14" cy="14" r="8" fill="${B}" transform="translate(1 1)"/><circle class="o" cx="14" cy="14" r="8"/><path class="o" d="M10 11a5 5 0 0 1 4-2.6"/><path d="M19.8 19.8l7 7" stroke="${Y}" stroke-width="4.2" stroke-linecap="round"/><path class="o" d="M19.8 19.8l7 7"/>`),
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
    const C = 185, R = 112;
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
