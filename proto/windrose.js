  /* ═══ Prototyp: Windrose-Navigation (erscheint beim Scrollen; tippen oder halten und ziehen) ═══
     Illustrierte Medaillons (SVG mit Verläufen), gedämpfte Naturfarben, echte Kompassnadel, Live-Werte als Plaketten. */
  (() => {
    const M = (id, body, defs = '') => `<svg viewBox="0 0 64 64" aria-hidden="true"><defs><clipPath id="${id}c"><circle cx="32" cy="32" r="32"/></clipPath>${defs}</defs><g clip-path="url(#${id}c)">${body}</g></svg>`;
    const lg = (id, a, b, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
    const rg = (id, stops, cx = .5, cy = .5, r = .5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops.map(([o, c, op = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${op}"/>`).join('')}</radialGradient>`;
    // Wolke aus Kreisen mit Verlauf und weichem Schatten
    const cloud = (id, x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="2" cy="13" rx="20" ry="3" fill="#0b2340" opacity=".18"/>
      <g fill="url(#${id})"><circle cx="-9" cy="4" r="7.5"/><circle cx="2" cy="-1" r="10"/><circle cx="12" cy="5" r="6.5"/><rect x="-16" y="3" width="34" height="9" rx="4.5"/></g>
      <path d="M-14 6a7 7 0 0 1 6-8.5M-5-4a10 10 0 0 1 13-6" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" opacity=".9"/></g>`;
    // Windsack: Segmente rot/weiss, sich verjüngend und leicht hängend
    const sock = (() => {
      let p = '';
      const x0 = 20, x1 = 55, t0 = 15, b0 = 29, t1 = 24, b1 = 31;
      for (let i = 0; i < 5; i++) {
        const f = (k) => ({ x: x0 + (x1 - x0) * k, t: t0 + (t1 - t0) * k * k * .9 + k * 2, b: b0 + (b1 - b0) * k });
        const a = f(i / 5), c = f((i + 1) / 5);
        p += `<path d="M${a.x} ${a.t}L${c.x} ${c.t}L${c.x} ${c.b}L${a.x} ${a.b}z" fill="${i % 2 ? '#f3f1ec' : '#d8432f'}"/>`;
      }
      return p;
    })();
    const ICONS = {
      wetter: M('iw', `<rect width="64" height="64" fill="url(#iwS)"/><circle cx="41" cy="22" r="17" fill="url(#iwG)"/><circle cx="41" cy="22" r="9.5" fill="url(#iwU)"/>${cloud('iwC', 27, 38, 1.08)}`,
        lg('iwS', '#7fb4e0', '#3f78b5') + rg('iwG', [[0, '#ffe7a0', .9], [1, '#ffe7a0', 0]]) + rg('iwU', [[0, '#fff6cf'], [.55, '#ffd25e'], [1, '#f2a531']], .4, .38, .62) + lg('iwC', '#ffffff', '#cfdbe8')),
      wind: M('ik', `<rect width="64" height="64" fill="url(#ikS)"/><path d="M0 50 14 40l9 5 12-10 13 9 16-8v28H0z" fill="#8aa0ae"/><path d="M0 56 18 47l14 6 16-6 16 5v12H0z" fill="#6d8a74"/>
        <rect x="17.4" y="11" width="2.6" height="47" rx="1.3" fill="url(#ikP)"/><circle cx="18.7" cy="11" r="2" fill="#c9cfd6"/>${sock}<path d="M20 15 55 26v5L20 29z" fill="url(#ikH)"/>
        <path d="M24 37c6-1 10 1 15 0M30 42c5-.8 8 .6 12 0" stroke="#fff" stroke-width="1.3" stroke-linecap="round" fill="none" opacity=".75"/>`,
        lg('ikS', '#a9c9e3', '#6f9cc4') + lg('ikP', '#eef1f4', '#8f99a4', 1, 0) + lg('ikH', '#ffffff', '#000000') .replace('<stop offset="0" stop-color="#ffffff"/>', '<stop offset="0" stop-color="#ffffff" stop-opacity=".35"/>').replace('<stop offset="1" stop-color="#000000"/>', '<stop offset="1" stop-color="#000000" stop-opacity=".22"/>')),
      karte: M('im', `<rect width="64" height="64" fill="#53755e"/><g transform="rotate(-8 32 32)">
        <path d="M9 16 23 12v38l-14 4z" fill="url(#imA)"/><path d="M23 12l18 4v38l-18-4z" fill="url(#imB)"/><path d="M41 16l14-4v38l-14 4z" fill="url(#imA)"/>
        <path d="M27 25c4-3 9-2 10 2s-3 6-7 5-6-4-3-7z" fill="#8ec3e6"/><path d="M11 30c4-2 8-1 10 2M11 36c5-2 9 0 11 3M43 24c3-1 7 0 10 2M43 31c4-1 7 1 10 3" stroke="#b38f5c" stroke-width=".9" fill="none" opacity=".8"/>
        <path d="M14 44c6-4 12-2 17-6s10-3 16-8" stroke="#c8372d" stroke-width="1.6" stroke-dasharray="2.4 1.6" fill="none"/>
        <path d="M23 12v38M41 16v38" stroke="#000" stroke-opacity=".12"/></g>
        <g transform="translate(44 21)"><ellipse cx="0" cy="15" rx="4" ry="1.4" fill="#000" opacity=".25"/><path d="M0 14C-5 7-6.5 4-6.5 1a6.5 6.5 0 0 1 13 0c0 3-1.5 6-6.5 13z" fill="url(#imP)"/><circle cx="0" cy="1" r="2.4" fill="#fff"/></g>`,
        lg('imA', '#e9e4c9', '#cfe0b2', 1, 1) + lg('imB', '#d9d3b4', '#bcd19c', 1, 1) + lg('imP', '#ef5a4a', '#a8231a')),
      cams: M('ic', `<rect width="64" height="64" fill="url(#icS)"/><rect x="29" y="44" width="6" height="10" fill="#59616b"/><rect x="21" y="53" width="22" height="4" rx="2" fill="#3f464e"/>
        <rect x="12" y="15" width="40" height="30" rx="9" fill="url(#icB)"/><rect x="12" y="15" width="40" height="30" rx="9" fill="none" stroke="#fff" stroke-opacity=".5"/>
        <circle cx="32" cy="30" r="11.5" fill="#23272d"/><circle cx="32" cy="30" r="9" fill="url(#icL)"/><circle cx="32" cy="30" r="4" fill="#06101f"/>
        <path d="M26.5 25.5a7.5 7.5 0 0 1 6-3" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".85"/><circle cx="35.5" cy="33" r="1.2" fill="#fff" opacity=".5"/>
        <circle cx="46" cy="20.5" r="2" fill="#e04434"/><circle cx="46" cy="20.5" r="3.6" fill="#e04434" opacity=".25"/>`,
        lg('icS', '#55657a', '#2b3541') + lg('icB', '#f2f4f6', '#a8b1bb') + rg('icL', [[0, '#7fb0e6'], [.6, '#2b5a96'], [1, '#0b1a33']], .38, .35, .7)),
      lawine: M('il', `<rect width="64" height="64" fill="url(#ilS)"/><path d="M-2 64 24 14l14 20 8-9 20 39z" fill="url(#ilR)"/>
        <path d="M24 14l5 9-3 2 4 6-6 3 3 5-8 4z" fill="#eef3f8"/><path d="M24 14 13 35l6-1 2 4 6-3-3-5 6-3-4-6 3-2z" fill="#ffffff"/>
        <path d="M17 30l12-4 5 6" stroke="#5d6b7a" stroke-width="1.4" fill="none" stroke-linejoin="round"/>
        <g fill="#ffffff" stroke="#9fb3c8" stroke-width=".6"><path d="M30 36l5-1 1 4-5 1z"/><path d="M36 41l4-1 1 3-4 1z"/><path d="M27 42l4 0 0 3-4 0z"/></g>
        <g fill="url(#ilP)"><circle cx="30" cy="53" r="9"/><circle cx="41" cy="51" r="8"/><circle cx="21" cy="56" r="7"/><circle cx="50" cy="56" r="7"/></g>`,
        lg('ilS', '#b7cde3', '#e6eef6') + lg('ilR', '#9aa8b6', '#6c7a88', 1, 1) + rg('ilP', [[0, '#ffffff'], [1, '#dfe8f2', .7]])),
      tour: M('it', `<rect width="64" height="64" fill="url(#itS)"/><circle cx="14" cy="16" r="5" fill="#ffe2b8" opacity=".9"/>
        <path d="M-4 64 32 12l36 52z" fill="url(#itR)"/><path d="M32 12 23 25l4 2 3-3 3 4 4-2 4 3z" fill="#fbfcfe"/><path d="M32 12l9 15 4 6-6-2-4 3-2-5z" fill="#dce6f0"/>
        <path d="M12 58 26 50 18 46 32 38 24 34 33 28" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="1.8 1.6" fill="none" stroke-linecap="round"/>
        <path d="M32 12V5M29.5 7.5h5" stroke="#3b3f45" stroke-width="1.6" stroke-linecap="round"/>
        <g transform="translate(43 47) rotate(-18)"><rect x="-10" y="-1" width="22" height="2.2" rx="1.1" fill="#c8372d"/><rect x="-10" y="3" width="22" height="2.2" rx="1.1" fill="#c8372d"/></g>`,
        lg('itS', '#f2c9a4', '#8fb0d2') + lg('itR', '#8c96a3', '#5c6773', 1, 1)),
      fliegen: M('if', `<rect width="64" height="64" fill="url(#ifS)"/>${cloud('ifC', 46, 46, .6)}<path d="M8 22C16 10 48 10 56 22l-4 3C44 17 20 17 12 25z" fill="url(#ifW)"/>
        <path d="M14 21 12 25M21 17l-1.5 5M28 15.5l-.6 5M36 15.5l.6 5M43 17l1.5 5M50 21l2 4" stroke="#7a2a12" stroke-opacity=".35" stroke-width="1"/>
        <path d="M12 25 31 44M20 21.5 31.5 44M28 20.5 32 44M36 20.5 32 44M44 21.5 32.5 44M52 25 33 44" stroke="#3b3f45" stroke-opacity=".55" stroke-width=".6"/>
        <path d="M29 44h6l-1 5h-4z" fill="#2f3a46"/><circle cx="32" cy="42.5" r="2" fill="#f1c7a3"/><path d="M30 41.5a2.4 2.4 0 0 1 4 0" fill="#d23a2b"/>`,
        lg('ifS', '#9cc9ec', '#e0eef8') + `<linearGradient id="ifW" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8322a"/><stop offset=".35" stop-color="#e2672f"/><stop offset=".65" stop-color="#f0a33a"/><stop offset="1" stop-color="#e9c84a"/></linearGradient>` + lg('ifC', '#ffffff', '#dbe6f0')),
      meld: M('ia', `<rect width="64" height="64" fill="url(#iaS)"/><path d="M32 11c2 0 3.2 1 4.2 2.8l15.6 28c1.9 3.4-.4 7.2-4.3 7.2H16.5c-3.9 0-6.2-3.8-4.3-7.2l15.6-28C28.8 12 30 11 32 11z" fill="url(#iaT)" stroke="#fff" stroke-width="2"/>
        <path d="M30 21h4l-.8 14h-2.4z" fill="#2e2a24"/><circle cx="32" cy="40" r="2.3" fill="#2e2a24"/><path d="M22 41 32 21" stroke="#fff" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/>`,
        lg('iaS', '#6b5a49', '#3f342a') + lg('iaT', '#ffd36a', '#ec8c12')),
      such: `<svg viewBox="0 0 64 64" aria-hidden="true"><defs>${rg('isL', [[0, '#cfe6ff', .95], [.7, '#7aa7d6', .55], [1, '#3a6aa0', .6]], .38, .35, .7)}${lg('isR', '#f4f6f8', '#8d96a1')}${lg('isH', '#5b4636', '#2a1f17')}</defs>
        <path d="M38 40 52 54" stroke="url(#isH)" stroke-width="8" stroke-linecap="round"/><circle cx="27" cy="27" r="16" fill="url(#isL)"/><circle cx="27" cy="27" r="16" fill="none" stroke="url(#isR)" stroke-width="4.5"/>
        <path d="M17.5 22a11 11 0 0 1 9-7" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".9"/></svg>`,
    };
    const ROSE = [
      { t: 'Wetter', nav: 'tag', ic: 'wetter' },
      { t: 'Wind', nav: 'wind/live', ic: 'wind', live: 'wind' },
      { t: 'Karten', nav: 'karte', ic: 'karte' },
      { t: 'Webcams', nav: 'cams/map', ic: 'cams' },
      { t: 'Lawinen', nav: 'schnee/bulletin', ic: 'lawine', live: 'lawine' },
      { t: 'Touren', nav: 'schnee/planer', ic: 'tour' },
      { t: 'Fliegen', nav: 'xc', ic: 'fliegen' },
      { t: 'Meldungen', nav: 'meldungen/alert', ic: 'meld', live: 'meld' },
    ];
    // Live-Werte aus den Daten der Startseite (Plakette am Medaillon)
    const AV = ['', '#ccff66', '#ffff00', '#ff9900', '#ff0000', '#9c0000'];
    function live(k) {
      try {
        if (k === 'wind') { const m = /Böe\s+(\d+)/.exec(($('#tf-wind') || {}).textContent || ''); return m ? { t: m[1], s: 'km/h', bg: +m[1] >= 75 ? '#c0392b' : +m[1] >= 50 ? '#d98a1c' : '#3d6e99' } : null; }
        if (k === 'lawine' && typeof BULL !== 'undefined' && BULL.max) return { t: String(BULL.max), bg: AV[BULL.max] || '#999', fg: BULL.max >= 4 ? '#fff' : '#222' };
        if (k === 'meld' && typeof MELD !== 'undefined' && MELD.al && MELD.al.list.length) return { t: String(MELD.al.list.length), bg: '#c0392b' };
      } catch { /* ohne Wert */ }
      return null;
    }
    const R = 120, C = 165;
    const ticks = Array.from({ length: 72 }, (_, i) => { const a = i * 5 * Math.PI / 180, big = i % 18 === 0, l = big ? 12 : i % 2 ? 4 : 7, r1 = 158, r2 = r1 - l;
      return `<line x1="${(C + r1 * Math.sin(a)).toFixed(1)}" y1="${(C - r1 * Math.cos(a)).toFixed(1)}" x2="${(C + r2 * Math.sin(a)).toFixed(1)}" y2="${(C - r2 * Math.cos(a)).toFixed(1)}" stroke="#e8dcc0" stroke-opacity="${big ? .9 : .4}" stroke-width="${big ? 1.8 : .9}"/>`; }).join('');
    const letters = ['N', 'O', 'S', 'W'].map((L, i) => { const a = i * Math.PI / 2, r = 175; return `<text x="${C + r * Math.sin(a)}" y="${C - r * Math.cos(a) + 4.5}" text-anchor="middle" fill="${i ? '#e8dcc0' : '#e06a55'}" font-size="13" font-weight="700" font-family="Georgia, 'Times New Roman', serif">${L}</text>`; }).join('');
    const ov = document.createElement('div');
    ov.className = 'rose-ov';
    ov.innerHTML = `<svg class="rose-alps" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 120V78l40-22 28 14 46-40 30 22 34-30 40 34 26-14 44 36 30-18 42 26 20-8v42z" fill="#1d2b3d"/><path d="M0 120V96l60-18 40 12 60-24 50 20 70-26 50 22 70-14v52z" fill="#121d2b"/></svg>
      <div class="rose-hint"><b>Wohin?</b>Antippen – oder Knopf halten und in die Richtung ziehen</div>
      <div class="rose"><svg class="rose-ring" viewBox="0 0 330 330"><defs><radialGradient id="rsF" cx=".5" cy=".5" r=".5"><stop offset=".55" stop-color="#1b2a3e" stop-opacity="0"/><stop offset=".92" stop-color="#e8dcc0" stop-opacity=".06"/><stop offset="1" stop-color="#e8dcc0" stop-opacity=".14"/></radialGradient><linearGradient id="rsB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1e6c9"/><stop offset=".5" stop-color="#9a8a68"/><stop offset="1" stop-color="#e6d8b6"/></linearGradient></defs>
        <circle cx="${C}" cy="${C}" r="162" fill="url(#rsF)" stroke="url(#rsB)" stroke-width="2.2"/>${ticks}${letters}
        <g opacity=".22" fill="#e8dcc0"><path d="M${C} ${C - 92}l8 84-8 8-8-8z"/><path d="M${C} ${C + 92}l8-84-8-8-8 8z"/><path d="M${C - 92} ${C}l84-8 8 8-8 8z"/><path d="M${C + 92} ${C}l-84-8-8 8 8 8z"/></g></svg>
      <div class="rose-needle"><svg viewBox="0 0 24 200"><path d="M12 4 19 100H5z" fill="url(#rnR)"/><path d="M12 196 19 100H5z" fill="url(#rnW)"/><defs><linearGradient id="rnR" x1="0" x2="1"><stop offset="0" stop-color="#e2513f"/><stop offset=".5" stop-color="#b7301f"/><stop offset=".5" stop-color="#8f2416"/><stop offset="1" stop-color="#c2412f"/></linearGradient><linearGradient id="rnW" x1="0" x2="1"><stop offset="0" stop-color="#f4efe3"/><stop offset=".5" stop-color="#d9d0bb"/><stop offset=".5" stop-color="#b9ae96"/><stop offset="1" stop-color="#e5dcc8"/></linearGradient></defs></svg></div>
      ${ROSE.map((r, i) => { const a = i * 45 * Math.PI / 180; return `<button class="rose-it" data-i="${i}" style="left:${(C + R * Math.sin(a)).toFixed(1)}px;top:${(C - R * Math.cos(a)).toFixed(1)}px;transition-delay:${60 + i * 28}ms"><span class="ri">${ICONS[r.ic]}<em class="rb" hidden></em></span><span class="rose-lb">${r.t}</span></button>`; }).join('')}
      <button class="rose-c" data-c>${ICONS.such}<span>Suche</span></button></div>
      <div class="rose-style" role="group" aria-label="Stil"><button data-st="alpin">Alpin</button><button data-st="bund">Bund</button></div>`;
    document.body.appendChild(ov);
    // Stil-Varianten zum Vergleichen: «Alpin» (Abenddämmerung, Messing) und «Bund» (hell, Grau mit Schweizer Rot)
    const setStyle = (st) => { ov.classList.toggle('bund', st === 'bund'); ov.querySelectorAll('[data-st]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.st === st))); try { localStorage.setItem('obudir.roseStyle', st); } catch { /* egal */ } };
    setStyle((() => { try { return localStorage.getItem('obudir.roseStyle') || 'alpin'; } catch { return 'alpin'; } })());
    const fab = document.createElement('button');
    fab.className = 'rose-fab';
    fab.setAttribute('aria-label', 'Navigation');
    fab.innerHTML = `<svg viewBox="0 0 64 64"><defs>${lg('fbB', '#f3e7c8', '#8f7d58', 1, 1)}${rg('fbD', [[0, '#253a55'], [1, '#0f1b2c']], .4, .35, .75)}</defs>
      <circle cx="32" cy="32" r="31" fill="url(#fbB)"/><circle cx="32" cy="32" r="26.5" fill="url(#fbD)"/>
      ${Array.from({ length: 24 }, (_, i) => { const a = i * 15 * Math.PI / 180, l = i % 6 ? 2.2 : 4.5; return `<line x1="${32 + 25 * Math.sin(a)}" y1="${32 - 25 * Math.cos(a)}" x2="${32 + (25 - l) * Math.sin(a)}" y2="${32 - (25 - l) * Math.cos(a)}" stroke="#e8dcc0" stroke-opacity=".7" stroke-width="${i % 6 ? .7 : 1.3}"/>`; }).join('')}
      <g class="fab-n"><path d="M32 12 36 32H28z" fill="#d2402e"/><path d="M32 52 36 32H28z" fill="#efe6d2"/><circle cx="32" cy="32" r="2.6" fill="#c9b98f" stroke="#5b4e35" stroke-width=".8"/></g>
      <ellipse cx="25" cy="20" rx="12" ry="6" fill="#fff" opacity=".12" transform="rotate(-30 25 20)"/></svg>`;
    document.body.appendChild(fab);
    const badge = document.createElement('div');
    badge.className = 'proto-badge'; badge.textContent = 'Prototyp';
    document.body.appendChild(badge);
    const needle = ov.querySelector('.rose-needle'), items = [...ov.querySelectorAll('.rose-it')];
    let sel = -1, drag = null, rot = 0;
    const select = (i) => {
      if (i === sel) return;
      sel = i;
      items.forEach((b, j) => b.classList.toggle('sel', j === i));
      if (i >= 0) {
        // kürzester Weg für die Nadel (kein Umweg über 360°)
        const tgt = i * 45, d = ((tgt - rot) % 360 + 540) % 360 - 180;
        rot += d; needle.style.transform = `rotate(${rot}deg)`;
        if (navigator.vibrate) navigator.vibrate(8);
      }
    };
    const open = () => {
      items.forEach((b, i) => { const v = ROSE[i].live && live(ROSE[i].live), e = b.querySelector('.rb');
        e.hidden = !v; if (v) { e.innerHTML = `${v.t}${v.s ? `<small>${v.s}</small>` : ''}`; e.style.background = v.bg; e.style.color = v.fg || '#fff'; } });
      select(-1); ov.classList.add('on');
      // Nadel schwingt beim Öffnen kurz ein (wie ein echter Kompass)
      rot = 0; needle.style.transition = 'none'; needle.style.transform = 'rotate(-140deg)';
      requestAnimationFrame(() => requestAnimationFrame(() => { needle.style.transition = ''; needle.style.transform = 'rotate(0deg)'; }));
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
      const it = e.target.closest('.rose-it');
      if (it) { select(+it.dataset.i); setTimeout(() => go(+it.dataset.i), 160); return; }
      const stb = e.target.closest('[data-st]'); if (stb) { setStyle(stb.dataset.st); return; }
      if (e.target.closest('[data-c]')) { close(); openQuick(); setTimeout(() => { const q = $('#qj-q'); if (q) q.focus(); }, 60); return; }
      close();
    });
    // sichtbar, sobald der Himmel weitgehend aus dem Bild ist (nur Startseite); die Nadel des Knopfs zeigt beim Scrollen leicht mit
    const sc = $('#home-scroll'), fn = fab.querySelector('.fab-n');
    const sync = () => {
      fab.classList.toggle('on', !S.view && sc.scrollTop > $('#sky').offsetHeight * 0.5);
      fn.style.transform = `rotate(${Math.sin(sc.scrollTop / 260) * 25}deg)`;
    };
    sc.addEventListener('scroll', sync, { passive: true });
    window.addEventListener('hashchange', () => { close(); setTimeout(sync, 50); });
    sync();
    // Himmel nach unten ziehen → Suche
    const pull = document.createElement('div');
    pull.className = 'rose-pull'; pull.innerHTML = ICONS.such;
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
