  /* ═══ Prototyp: Windrose-Navigation (erscheint beim Scrollen; tippen oder halten und ziehen) ═══ */
  (() => {
    // Eigene Linien-Symbole (einheitlich 1.8 px), Farben je Bereich: Himmelblau, Cyan, swisstopo-Grün, Stahl,
    // SLF-Orange, Violett, Bernstein, Warnrot – im Ring als leuchtende Kontur, gewählt gefüllt
    const SV = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const RI = {
      wetter: SV('<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.5v1.2M3.7 4.4l.9.9M2.5 8.5h1.2M13.3 4.4l-.9.9"/><path d="M7.5 19.5h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.4A2.8 2.8 0 0 0 7.5 19.5z"/>'),
      wind: SV('<path d="M4 3v18"/><path d="M4 5h11l5 2.5-5 2.5H4"/><path d="M8 5v5M12 5v5"/><path d="M4 21h4"/>'),
      karte: SV('<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/><circle cx="17.8" cy="9.5" r="1.2"/>'),
      cams: SV('<circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2.4"/><path d="M8.5 15.5 7 21h10l-1.5-5.5"/>'),
      lawine: SV('<path d="M2.5 20.5h19L11 6z"/><path d="M11 6l2.2 4.2M14.5 9.5l1.4 2.3"/><circle cx="17.5" cy="15.5" r="1.1"/><circle cx="14.2" cy="17.3" r=".9"/><circle cx="19.3" cy="18.4" r=".8"/>'),
      tour: SV('<path d="M2.5 20.5h19"/><path d="M4.5 20.5 12 7l7.5 13.5"/><path d="M8 18.2l4.2-1.4-3-2.4 3.6-1.4" stroke-dasharray="2.2 1.8"/><path d="M12 7V2.8l3 1.2-3 1.3"/>'),
      fliegen: SV('<path d="M3 9.5C6 5 18 5 21 9.5"/><path d="M3 9.5 12 17l9-7.5"/><path d="M8.2 8.3 12 17l3.8-8.7"/><path d="M12 17v2.5"/><circle cx="12" cy="21" r=".9"/>'),
      meld: SV('<path d="M12 3.5 2.8 19.5h18.4z"/><path d="M12 10v4.2"/><circle cx="12" cy="16.9" r=".5" fill="currentColor"/>'),
      such: SV('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/>'),
    };
    const ROSE = [
      { t: 'Wetter', nav: 'tag', ic: 'wetter', c: '#4aa3ff' },
      { t: 'Wind', nav: 'wind/live', ic: 'wind', c: '#2fd0e6' },
      { t: 'Karten', nav: 'karte', ic: 'karte', c: '#3ccf8e' },
      { t: 'Webcams', nav: 'cams/map', ic: 'cams', c: '#a9c3d9' },
      { t: 'Lawinen', nav: 'schnee/bulletin', ic: 'lawine', c: '#ff9a2e' },
      { t: 'Touren', nav: 'schnee/planer', ic: 'tour', c: '#b58cff' },
      { t: 'Fliegen', nav: 'xc', ic: 'fliegen', c: '#ffd04a' },
      { t: 'Meldungen', nav: 'meldungen/alert', ic: 'meld', c: '#ff5a5f' },
    ];
    const R = 122, C = 165;
    const ticks = Array.from({ length: 72 }, (_, i) => { const a = i * 5 * Math.PI / 180, l = i % 18 === 0 ? 14 : i % 2 ? 4 : 8, r1 = 160, r2 = r1 - l;
      return `<line x1="${C + r1 * Math.sin(a)}" y1="${C - r1 * Math.cos(a)}" x2="${C + r2 * Math.sin(a)}" y2="${C - r2 * Math.cos(a)}" stroke="rgba(255,255,255,${i % 18 === 0 ? .9 : .35})" stroke-width="${i % 18 === 0 ? 2 : 1}"/>`; }).join('');
    const letters = ['N', 'E', 'S', 'W'].map((L, i) => { const a = i * Math.PI / 2, r = 176; return `<text x="${C + r * Math.sin(a)}" y="${C - r * Math.cos(a) + 4}" text-anchor="middle" fill="rgba(255,255,255,.75)" font-size="12" font-weight="700" font-family="-apple-system,sans-serif">${L}</text>`; }).join('');
    const ov = document.createElement('div');
    ov.className = 'rose-ov';
    ov.innerHTML = `<div class="rose-hint"><b>Wohin?</b>Antippen – oder Knopf halten und in die Richtung ziehen</div>
      <div class="rose"><svg class="rose-ring" viewBox="0 0 330 330"><circle cx="${C}" cy="${C}" r="160" fill="none" stroke="rgba(140,200,255,.35)"/><circle cx="${C}" cy="${C}" r="${R}" fill="rgba(255,255,255,.04)" stroke="rgba(255,255,255,.12)" stroke-dasharray="2 5"/>${ticks}${letters}</svg>
      <div class="rose-needle"><i></i></div>
      ${ROSE.map((r, i) => { const a = i * 45 * Math.PI / 180; return `<button class="rose-it" data-i="${i}" style="left:${C + R * Math.sin(a)}px;top:${C - R * Math.cos(a)}px;--rc:${r.c};transition-delay:${60 + i * 28}ms"><span class="ri">${RI[r.ic]}</span><span>${r.t}</span></button>`; }).join('')}
      <button class="rose-c" data-c><span>${RI.such}Suche</span></button></div>`;
    document.body.appendChild(ov);
    const fab = document.createElement('button');
    fab.className = 'rose-fab';
    fab.setAttribute('aria-label', 'Navigation');
    fab.innerHTML = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.2"/><path d="M16 4 19.2 16 16 14.6 12.8 16z" fill="#ff5a4f"/><path d="M16 28 12.8 16 16 17.4 19.2 16z" fill="#fff"/><circle cx="16" cy="16" r="1.6" fill="#0d1d38"/></svg>';
    document.body.appendChild(fab);
    const badge = document.createElement('div');
    badge.className = 'proto-badge'; badge.textContent = 'Prototyp';
    document.body.appendChild(badge);
    const needle = ov.querySelector('.rose-needle'), items = [...ov.querySelectorAll('.rose-it')];
    let sel = -1, drag = null;
    const select = (i) => {
      if (i === sel) return;
      sel = i;
      items.forEach((b, j) => b.classList.toggle('sel', j === i));
      needle.classList.toggle('on', i >= 0);
      if (i >= 0) { needle.style.transform = `rotate(${i * 45}deg)`; if (navigator.vibrate) navigator.vibrate(8); }
    };
    const open = () => { select(-1); ov.classList.add('on'); };
    const close = () => { ov.classList.remove('on'); select(-1); };
    const go = (i) => { close(); navigate(ROSE[i].nav); };
    fab.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = { x: e.clientX, y: e.clientY, moved: false }; open(); });
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, d = Math.hypot(dx, dy);
      if (d < 34) { select(-1); return; }
      drag.moved = true;
      const a = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
      select(Math.round(a / 45) % 8);
    });
    window.addEventListener('pointerup', () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved && sel >= 0) go(sel);
      else if (d.moved) close();
    });
    ov.addEventListener('click', (e) => {
      if (drag) return;
      const it = e.target.closest('.rose-it');
      if (it) { select(+it.dataset.i); setTimeout(() => go(+it.dataset.i), 140); return; }
      if (e.target.closest('[data-c]')) { close(); openQuick(); setTimeout(() => { const q = $('#qj-q'); if (q) q.focus(); }, 60); return; }
      close();
    });
    // sichtbar, sobald der Himmel weitgehend aus dem Bild ist (nur Startseite)
    const sc = $('#home-scroll');
    const sync = () => fab.classList.toggle('on', !S.view && sc.scrollTop > $('#sky').offsetHeight * 0.5);
    sc.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('hashchange', () => { close(); setTimeout(sync, 50); });
    sync();
    // Himmel nach unten ziehen → Suche
    const pull = document.createElement('div');
    pull.className = 'rose-pull'; pull.innerHTML = RI.such;
    document.body.appendChild(pull);
    let y0 = null, fired = false;
    sc.addEventListener('touchstart', (e) => { y0 = sc.scrollTop <= 0 && !S.view ? e.touches[0].clientY : null; fired = false; }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const dy = e.touches[0].clientY - y0, k = Math.max(0, Math.min(1, dy / 110));
      pull.style.opacity = k; pull.style.transform = `translateY(${k * 30}px) scale(${0.5 + k * 0.5})`;
      pull.classList.toggle('go', k >= 1);
    }, { passive: true });
    sc.addEventListener('touchend', () => {
      if (y0 == null) return;
      const go2 = pull.classList.contains('go');
      y0 = null; pull.style.opacity = 0; pull.style.transform = ''; pull.classList.remove('go');
      if (go2 && !fired) { fired = true; openQuick(); setTimeout(() => { const q = $('#qj-q'); if (q) q.focus(); }, 60); }
    }, { passive: true });
  })();
