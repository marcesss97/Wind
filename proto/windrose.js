  /* ═══ Prototyp: Windrose-Navigation (erscheint beim Scrollen; tippen oder halten und ziehen) ═══
     Stil «Instrument»: Zifferblatt wie ein Schweizer Uhren- bzw. Flugkompass, zweitönige gefüllte Symbole,
     schlanker Zeiger, Live-Werte als ruhige Zeile unter dem Namen. Varianten: Graphit (dunkel) und Bund (hell). */
  (() => {
    const G = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
    const SYM = {
      wetter: G('<g class="s"><circle cx="15.2" cy="8.4" r="3.5"/><path d="M15.2 2.2v1.6M20.6 4.1l-1.1 1.1M21.8 8.4h-1.6M10.9 4.1 12 5.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></g><path d="M6.8 20.5h10.4a3.8 3.8 0 0 0 .5-7.56 5.3 5.3 0 0 0-10.1-.9A4.25 4.25 0 0 0 6.8 20.5z"/>'),
      wind: G('<rect x="3.1" y="2.6" width="1.7" height="18.6" rx=".85"/><rect x="1.6" y="20" width="4.7" height="1.6" rx=".8"/><path d="M4.8 4.4 8.6 5.1v7.1l-3.8.5z"/><path class="s" d="M8.6 5.1 12.4 5.8v6l-3.8.4z"/><path d="M12.4 5.8 16.2 6.5v4.9l-3.8.4z"/><path class="s" d="M16.2 6.5 20.4 7.3v3.6l-4.2.5z"/>'),
      karte: G('<path d="M2.8 6.1 8.4 4v14.1l-5.6 2.1z"/><path class="s" d="M8.4 4l7.2 2.1v14.1L8.4 18.1z"/><path d="M15.6 6.1 21.2 4v14.1l-5.6 2.1z"/>'),
      cams: G('<path fill-rule="evenodd" d="M5.5 6h10a2.5 2.5 0 0 1 2.5 2.5v6.2a2.5 2.5 0 0 1-2.5 2.5h-10A2.5 2.5 0 0 1 3 14.7V8.5A2.5 2.5 0 0 1 5.5 6zm5 2.4a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z"/><circle class="s" cx="10.5" cy="11.6" r="1.9"/><path class="s" d="M18 9.6 21.6 7.6v8L18 13.6z"/><rect x="9.6" y="17.2" width="1.8" height="2.6"/><rect x="6.6" y="19.4" width="7.8" height="1.6" rx=".8"/>'),
      lawine: G('<path d="M1.8 20.6 9.8 6.3l3.6 6.1 2-3.1 6.8 11.3z"/><path class="s" d="M9.8 6.3 12 10l-2.6 1.3-1.9-2.4z"/><g class="s"><rect x="13.1" y="13.2" width="2" height="1.6" rx=".3" transform="rotate(20 14 14)"/><rect x="15.8" y="15.6" width="1.7" height="1.4" rx=".3" transform="rotate(30 16.6 16.3)"/><circle cx="8.2" cy="19.1" r="2.3"/><circle cx="12.4" cy="18.6" r="2.7"/><circle cx="16.7" cy="19.4" r="2.1"/></g>'),
      tour: G('<path class="s" d="M1.8 20.6 11.6 5l10.6 15.6z"/><path d="M11.6 5V1.6l3.6 1.2-3.6 1.3" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.2 19.6l5.4-2.1-3.6-2 5-2-3.2-2 2.6-1.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1.6 1.4"/>'),
      fliegen: G('<path d="M2.3 9.6C5 3.8 19 3.8 21.7 9.6l-2.1 1.2C16.6 6.6 7.4 6.6 4.4 10.8z"/><path class="s" d="M4.4 10.8 12 18.2M8.1 8.2 12 18.2M15.9 8.2 12 18.2M19.6 10.8 12 18.2" fill="none" stroke="currentColor" stroke-width=".9"/><circle cx="12" cy="17.3" r="1.5"/><path d="M10.5 18.6h3l-.6 3h-1.8z"/>'),
      meld: G('<path fill-rule="evenodd" d="M12 2.9c.6 0 1.15.32 1.45.84l8.4 14.7c.62 1.1-.17 2.46-1.43 2.46H3.58c-1.26 0-2.05-1.36-1.43-2.46l8.4-14.7c.3-.52.85-.84 1.45-.84zM11 8.9h2l-.3 5.9h-1.4zm1 7.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 0 0 0-2.3z"/>'),
      such: G('<circle class="s" cx="10.3" cy="10.3" r="5.2"/><path fill-rule="evenodd" d="M10.3 3a7.3 7.3 0 1 1 0 14.6 7.3 7.3 0 0 1 0-14.6zm0 2.1a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4z"/><rect x="15.4" y="14.1" width="2.6" height="7.6" rx="1.3" transform="rotate(-45 16.7 17.9)"/>'),
    };
    const ROSE = [
      { t: 'Wetter', nav: 'tag', ic: 'wetter' },
      { t: 'Wind', nav: 'wind/live', ic: 'wind', live: 'wind' },
      { t: 'Karten', nav: 'karte', ic: 'karte', sub: 'swisstopo' },
      { t: 'Webcams', nav: 'cams/map', ic: 'cams' },
      { t: 'Lawinen', nav: 'schnee/bulletin', ic: 'lawine', live: 'lawine', sub: 'SLF' },
      { t: 'Touren', nav: 'schnee/planer', ic: 'tour' },
      { t: 'Fliegen', nav: 'xc', ic: 'fliegen', sub: 'Thermik' },
      { t: 'Meldungen', nav: 'meldungen/alert', ic: 'meld', live: 'meld' },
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
    for (let d = 30; d < 360; d += 30) { if (d % 90 === 0) continue; const [x, y] = pol(157, d); bezel += `<text class="deg" x="${x}" y="${y}" transform="rotate(${d} ${x} ${y})">${String(d).padStart(3, '0')}</text>`; }
    ['N', 'O', 'S', 'W'].forEach((L, i) => { const [x, y] = pol(155, i * 90); bezel += `<text class="card${i ? '' : ' n'}" x="${x}" y="${y}">${L}</text>`; });
    // feine Höhenlinien als Hintergrund (Anklang an die Landeskarte)
    const contours = Array.from({ length: 9 }, (_, i) => { const r = 60 + i * 34, k = 1 + i * .02;
      return `<path d="M${200 - r} ${300 + i * 3}c${r * .3} ${-r * .55 * k} ${r * 1.1} ${-r * .62} ${r * 1.45} ${-r * .2}s${r * .7} ${r * .7} ${r * .45} ${r * .95}s${-r * 1.2} ${r * .55} ${-r * 1.6} ${r * .1}z"/>`; }).join('');
    const ov = document.createElement('div');
    ov.className = 'rose-ov';
    ov.innerHTML = `<svg class="rose-topo" viewBox="0 0 400 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g fill="none" stroke-width=".8">${contours}</g></svg>
      <div class="rose-hint"><b>Navigation</b><span>Antippen, oder Knopf halten und in die Richtung ziehen</span></div>
      <div class="rose"><svg class="rose-dial" viewBox="0 0 370 370" aria-hidden="true">
        <defs><radialGradient id="rdF" cx=".5" cy=".42" r=".62"><stop offset="0" class="f0"/><stop offset="1" class="f1"/></radialGradient></defs>
        <circle class="bez" cx="${C}" cy="${C}" r="182"/><circle class="face" cx="${C}" cy="${C}" r="146" fill="url(#rdF)"/><circle class="hair" cx="${C}" cy="${C}" r="74"/>${bezel}
        <path class="arc" d=""/></svg>
      <div class="rose-hand"><svg viewBox="0 0 16 160"><path class="hw" d="M8 16 9.8 80 8 88 6.2 80z"/><path class="ht" d="M8 9 9.8 24H6.2z"/><path class="hc" d="M6.8 80h2.4l.8 20H6z"/><circle class="hp" cx="8" cy="80" r="3.8"/></svg></div>
      ${ROSE.map((r, i) => { const [x, y] = pol(R, i * 45); return `<button class="rose-it" data-i="${i}" style="left:${x}px;top:${y}px;transition-delay:${50 + i * 24}ms"><span class="ri">${SYM[r.ic]}</span><span class="rose-lb">${r.t}</span><span class="rose-v"></span></button>`; }).join('')}
      <button class="rose-c" data-c aria-label="Suche">${SYM.such}<span>Suche</span></button></div>
      <div class="rose-style" role="group" aria-label="Stil"><button data-st="graphit">Graphit</button><button data-st="bund">Bund</button></div>`;
    document.body.appendChild(ov);
    // auf schmalen Telefonen verkleinern
    const fit = () => ov.style.setProperty('--k', Math.min(1, (innerWidth - 12) / 370).toFixed(3));
    fit(); addEventListener('resize', fit);
    const setStyle = (st) => { ov.classList.toggle('bund', st === 'bund'); fab.classList.toggle('bund', st === 'bund'); ov.querySelectorAll('[data-st]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === st))); try { localStorage.setItem('obudir.roseStyle2', st); } catch { /* egal */ } };
    const fab = document.createElement('button');
    fab.className = 'rose-fab';
    fab.setAttribute('aria-label', 'Navigation');
    fab.innerHTML = `<svg viewBox="0 0 64 64"><circle class="fr" cx="32" cy="32" r="31"/><circle class="ff" cx="32" cy="32" r="28.5"/>
      ${Array.from({ length: 36 }, (_, i) => { const a = i * 10 * Math.PI / 180, l = i % 9 ? 2 : 4; return `<line class="${i % 9 ? 'tk1' : 'tk3'}" x1="${(32 + 26 * Math.sin(a)).toFixed(2)}" y1="${(32 - 26 * Math.cos(a)).toFixed(2)}" x2="${(32 + (26 - l) * Math.sin(a)).toFixed(2)}" y2="${(32 - (26 - l) * Math.cos(a)).toFixed(2)}"/>`; }).join('')}
      <g class="fab-n"><path class="ht" d="M32 11.5 34.4 32h-4.8z"/><path class="hw" d="M32 52.5 34.4 32h-4.8z"/><circle class="hp" cx="32" cy="32" r="2.4"/></g></svg>`;
    document.body.appendChild(fab);
    setStyle((() => { try { return localStorage.getItem('obudir.roseStyle2') || 'graphit'; } catch { return 'graphit'; } })());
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
      items.forEach((b, i) => { b.querySelector('.rose-v').innerHTML = live(ROSE[i]); });
      select(-1); ov.classList.add('on');
      rot = 0; hand.style.transition = 'none'; hand.style.transform = 'rotate(-90deg)';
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
