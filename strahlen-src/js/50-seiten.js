// Seiten: Inhalt des Blatts (Ebenen, Eignung, Gletscher, Kluft finden, Stelle)
const Seiten = (() => {
  const { el, zahl } = U; const std = { grund: 'grau', art: 'eignung', op: .75, funde: true, ebenen: {}, mineral: 'quarz', beste: 20, h0: 600, h1: 3700, steil: 90, eis: 0 };
  const Z = { ...std, ...U.laden('zustand', {}) }; let skizze = { ...CFG.kluft.standard }, herkunft = 'Startwerte: typische Schieferung bei Göschenen.', bereit = false, alleGl = false;
  const sichern = () => U.merken('zustand', Z);
  const filter = () => ({ mineral: Z.mineral, beste: Z.beste, h0: Z.h0, h1: Z.h1, steil: Z.steil, eis: Z.eis });
  let takt; const male = () => { cancelAnimationFrame(takt); takt = requestAnimationFrame(() => { if (!bereit) return; Karte.setzeBild(Z.art === 'aus' ? null : Daten.malen(Z.art, filter()), Z.op); legende(); }); };
  const legende = () => { const l = U.$('#legende'); l.hidden = Z.art === 'aus'; if (Z.art === 'eis') l.replaceChildren('Eisfrei seit', ...CFG.eis.slice(1).map(([n, c]) => el('span', {}, el('i', { style: 'background:' + c }), n)), el('span', {}, el('i', { style: 'background:#78bee9' }), 'Eis 2023')); else l.replaceChildren(CFG.mineral.find((x) => x[0] === Z.mineral)[1] + ': geeignet', el('i', { class: 'lauf' }), 'am besten'); };
  const kopf = (t) => el('div', { class: 'kopf' }, el('h2', {}, t), el('button', { class: 'zu', type: 'button', 'aria-label': 'Schliessen', onclick: () => Blatt.zu() }, '×'));
  const wahl = (liste, wert, f, name) => { const b = el('div', { class: 'seg', role: 'group', 'aria-label': name }); const zeig = (w) => [...b.children].forEach((x) => x.setAttribute('aria-pressed', x.dataset.w === String(w))); b.append(...liste.map(([w, n]) => el('button', { type: 'button', 'data-w': w, onclick: () => { zeig(w); f(w); } }, n))); zeig(wert); return b; };
  const regler = (name, min, max, step, wert, fmt, f) => { const o = el('output', {}, fmt(wert)); return el('label', { class: 'regler' }, el('span', {}, name, o), el('input', { type: 'range', min, max, step, value: wert, oninput: (e) => { const v = +e.target.value; o.textContent = fmt(v); f(v); } })); };
  const art = () => wahl([['eignung', 'Eignung'], ['eis', 'Gletscher'], ['aus', 'Aus']], Z.art, (w) => { Z.art = w; sichern(); male(); }, 'Auswertung auf der Karte');
  const link = (href, t) => el('a', { href, target: '_blank', rel: 'noopener' }, t);

  const ebenen = () => {
    const teile = [kopf('Ebenen'), wahl(CFG.grund.map((g) => [g.id, g.name]), Z.grund, (w) => { Z.grund = w; sichern(); Karte.setzeGrund(w); }, 'Grundkarte'), el('h3', {}, 'Auswertung Grimsel–Gotthard'), art(),
      regler('Deckkraft', 20, 100, 5, Z.op * 100, (v) => v + ' %', (v) => { Z.op = v / 100; sichern(); Karte.setzeDeckkraft(Z.op); }),
      el('div', { class: 'ebene' }, el('label', {}, el('input', { type: 'checkbox', checked: Z.funde, onchange: (e) => { Z.funde = e.target.checked; sichern(); Karte.zeigeFunde(Z.funde); } }), 'Publizierte Fundgebiete'))];
    let g = '';
    for (const e of CFG.ebenen) {
      if (e.g !== g) teile.push(el('h3', {}, g = e.g));
      const z = el('div', { class: 'ebene' }), r = el('input', { type: 'range', min: 10, max: 100, step: 5, value: (Z.ebenen[e.id] ?? e.op) * 100, 'aria-label': 'Deckkraft ' + e.name, hidden: !(e.id in Z.ebenen), oninput: (x) => { Z.ebenen[e.id] = x.target.value / 100; sichern(); Karte.setzeEbene(e, true, Z.ebenen[e.id]); } });
      z.append(el('label', {}, el('input', { type: 'checkbox', checked: e.id in Z.ebenen, onchange: (x) => { if (x.target.checked) Z.ebenen[e.id] = r.value / 100; else delete Z.ebenen[e.id]; r.hidden = !x.target.checked; sichern(); Karte.setzeEbene(e, x.target.checked, Z.ebenen[e.id]); } }), e.name), link(`${CFG.api}/ech/MapServer/${e.id}/legend?lang=de`, 'Legende'), r); teile.push(z);
    }
    return teile;
  };
  const eignung = () => {
    if (Z.art !== 'eignung') { Z.art = 'eignung'; sichern(); male(); }
    const setz = (k) => (v) => { Z[k] = v; sichern(); male(); };
    return [kopf('Wo eignet sich der Fels?'), el('p', {}, 'Nur im gestrichelten Ausschnitt Grimsel–Gotthard. Die Farbe zeigt geologische Eignung, nicht wo Kristalle liegen.'),
      wahl(CFG.mineral, Z.mineral, setz('mineral'), 'Gesuchtes Mineral'), regler('Beste Felsflächen', 2, 60, 1, Z.beste, (v) => v + ' %', setz('beste')), ...gelaende(setz),
      el('button', { class: 'knopf voll', type: 'button', onclick: () => { for (const k of ['mineral', 'beste', 'h0', 'h1', 'steil', 'eis']) Z[k] = std[k]; sichern(); male(); Blatt.zeig('eignung'); } }, 'Zurücksetzen'),
      el('h3', {}, 'So rechnet die Karte'), el('p', { class: 'klein' }, 'Gestein × Steilheit des nackten Felses × Zuschlag für eisfrei gewordene Flächen, bei Rauchquarz zusätzlich nach Höhe. Die Gewichte sind eigene Startwerte. Im Test mit 22 Fundgebieten war nur das Gestein ein brauchbarer Hinweis, Brüche halfen nicht. Darum fehlen sie hier.')];
  };
  const gelaende = (setz) => [regler('Höhe ab', 600, 3600, 50, Z.h0, (v) => zahl(v) + ' m', setz('h0')), regler('Höhe bis', 600, 3700, 50, Z.h1, (v) => zahl(v) + ' m', setz('h1')), regler('Hangneigung höchstens', 14, 90, 2, Z.steil, (v) => v + '°', setz('steil')),
    el('label', { class: 'regler' }, el('span', {}, 'Eisfrei geworden'), el('select', { onchange: (e) => setz('eis')(+e.target.value) }, CFG.eisfrei.map(([v, n]) => el('option', { value: v, selected: Z.eis === v }, n))))];
  const meter = (v) => (v < 0 ? '−' : '+') + zahl(Math.abs(v)) + ' m';
  const zunge = (l) => l && `Zunge seit ${l[0]}: ${l[6] == null || Math.abs(l[2] - l[6]) < 20 ? meter(l[2]) : meter(Math.max(l[2], l[6])) + ' bis ' + meter(Math.min(l[2], l[6]))}`;
  const gletscher = () => {
    if (!bereit) return [kopf('Gletscher'), el('p', {}, 'Die Daten werden geladen.')];
    if (Z.art !== 'eis') { Z.art = 'eis'; sichern(); male(); }
    const A = Daten.d.gletscher.filter((g) => g.r73 > 0 && g.b).sort((a, b) => b.r10 - a.r10 || b.r73 - a.r73);
    return [kopf('Wo wurde Granitfels frei?'), el('p', {}, 'Sortiert nach Granitfels, der seit 2010 eisfrei wurde. Antippen zeigt den Gletscher.'),
      ...A.slice(0, alleGl ? 999 : 12).map((g) => el('button', { class: 'zeile', type: 'button', onclick: () => { if (!matchMedia('(min-width:800px)').matches) Blatt.zu(); Karte.rahmen(g.b); } }, el('b', {}, g.n + (g.teil ? ' *' : '')), el('span', {}, g.r10 + ' ha'), el('small', {}, `${U.komma(g.a[0])} km² im Jahr 1850, ${U.komma(g.a[5])} km² im Jahr 2023${g.l ? '. ' + zunge(g.l) : ''}`))),
      el('p', {}), el('button', { class: 'knopf voll', type: 'button', onclick: () => { alleGl = !alleGl; Blatt.zeig('gletscher'); } }, alleGl ? 'Weniger zeigen' : `Alle ${A.length} zeigen`),
      el('p', { class: 'klein', style: 'margin-top:12px' }, '* reicht über den Ausschnitt hinaus. Obergrenze: Seen, Schutt und Toteis sind auf noch nicht kartierten Flächen nicht abgezogen. Frisch eisfreie Hänge sind besonders instabil.')];
  };

  const SV = 'http://www.w3.org/2000/svg', RD = Math.PI / 180;
  const wandbild = (W) => {
    const s = document.createElementNS(SV, 'svg'), r = Kluft.rechne(W); s.setAttribute('viewBox', '0 0 400 220'); s.setAttribute('class', 'wand'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Wand von aussen. Ältere Klüfte ${Kluft.lage(r.alt.s)}. Jüngere Klüfte ${Kluft.lage(r.jung.s)}.`);
    const f = (t, a, x) => { const e = document.createElementNS(SV, t); for (const k in a) e.setAttribute(k, a[k]); if (x) e.textContent = x; s.append(e); };
    const linie = (x, y, a, l, rest) => { const c = Math.cos(a * RD) * l, q = Math.sin(a * RD) * l; f('line', { x1: x - c, y1: y + q, x2: x + c, y2: y - q, ...rest }); };
    if (r.schiefer != null) for (let i = -18; i < 19; i++) linie(200 + Math.sin(r.schiefer * RD) * i * 16, 110 + Math.cos(r.schiefer * RD) * i * 16, r.schiefer, 320, { stroke: 'var(--mut)', 'stroke-opacity': .45 });
    for (const [x, q, c] of [[108, r.alt.s, 'var(--acc)'], [292, r.jung.s, 'var(--blu)']]) {
      if (!q) continue; for (const v of [1, -1]) { const p = [`${x},110`]; for (let i = 0; i <= 12; i++) { const t = (q.von + (q.bis - q.von) * i / 12) * RD; p.push(`${(x + v * 88 * Math.cos(t)).toFixed(1)},${(110 - v * 88 * Math.sin(t)).toFixed(1)}`); } f('polygon', { points: p.join(' '), fill: c, 'fill-opacity': .22 }); } linie(x, 110, q.a, 88, { stroke: c, 'stroke-width': 7, 'stroke-linecap': 'round' });
    }
    f('text', { x: 10, y: 210 }, U.richtung((W.wa + 90) % 360)); f('text', { x: 390, y: 210, 'text-anchor': 'end' }, U.richtung((W.wa + 270) % 360));
    return [s, el('div', { class: 'schl' }, el('span', {}, el('i', { style: 'background:var(--acc)' }), 'ältere Klüfte'), el('span', {}, el('i', { style: 'background:var(--blu)' }), 'jüngere Klüfte'), el('span', {}, el('i', { style: 'background:var(--mut);height:2px;vertical-align:middle' }), 'Schieferung')),
      el('p', {}, el('b', {}, 'Ältere: '), `Die Kluft ${Kluft.text(r.alt.k)}. In dieser Wand ${Kluft.lage(r.alt.s)}.`), el('p', {}, el('b', {}, 'Jüngere: '), `Die Kluft ${Kluft.text(r.jung.k)}. In dieser Wand ${Kluft.lage(r.jung.s)}.`)];
  };
  const kluft = () => {
    const b = el('div', {}, wandbild(skizze)), h = el('p', { class: 'klein' }, herkunft), setz = (k) => (v) => { skizze[k] = v; h.textContent = herkunft = 'Eigene Werte.'; b.replaceChildren(...wandbild(skizze)); }, grad = (v) => v + '°', ri = (v) => `${U.richtung(v)} (${v}°)`;
    return [kopf('Kluft finden'), el('ol', {}, ...[['Von unten kommen: ', 'im Schutt nach weissen Quarzstücken und Splittern mit grünem Chlorit suchen.'], ['Aus der Ferne: ', 'im Granit auf waagrechte Stufen und helle Streifen achten.'], ['Band prüfen: ', 'Es muss quer zur Schieferung laufen. Parallele Bänder sind taub.'], ['Fels daneben: ', 'löchrig, gebleicht, ohne dunklen Glimmer. Das ist das sicherste Zeichen.'], ['Ganzes Band abgehen: ', 'Verdickungen, Mitte, unteres Ende, tiefster Punkt.'], ['Kluftriss gefunden: ', 'dranbleiben, ab hier fein arbeiten.'], ['Sofort weg, ', 'wenn von oben Steine rollen oder Stücke von selbst ausbrechen.']].map(([a, c]) => el('li', {}, el('b', {}, a), c))),
      el('p', { class: 'klein' }, 'Nach ', link('https://www.sac-cas.ch/de/die-alpen/krystallhoehlen-im-hochgebirge-8506/', 'Königsberger'), ' und ', link('https://portal-cdn.scnat.ch/asset/f79c8697-3f0e-5507-b090-e507df9b7e20/NGT_Sonderband_2019_Kristallsuche.pdf', 'Wellig 2019'), '.'),
      el('h3', {}, 'So müsste das Band in deiner Wand liegen'), el('p', { class: 'klein' }, 'Blick von aussen auf die Wand. Der helle Fächer zeigt 20° Abweichung.'), b, h,
      regler('Wand schaut nach', 0, 355, 5, skizze.wa, ri, setz('wa')), regler('Wand, Neigung', 25, 90, 5, skizze.wn, grad, setz('wn')), regler('Schieferung fällt nach', 0, 355, 5, skizze.fa, ri, setz('fa')), regler('Schieferung, Neigung', 0, 90, 5, skizze.fd, grad, setz('fd')),
      el('p', { class: 'klein' }, 'Grobe Hilfe: Im östlichen Aarmassiv wichen gemessene Adern im Mittel 2 bis 20° ab, im Urbachtal 30 bis 43° und am Zinggenstock rund 55°. Im Tessin und Wallis stehen die Klüfte meist senkrecht, dort gilt die flache Lage nicht.')];
  };

  // Stelle: sofort die eigenen Daten, dann Höhe, Geologie und Schutzgebiete vom Bund
  let lauf = 0;
  const stelle = (p, fund, name) => {
    const nr = ++lauf, [e, n] = U.lv95(p).map(Math.round), w = bereit ? Daten.an(p, Z.mineral) : null, dl = el('dl', {}), warn = el('div', {}), zeile = (k, v) => { const d = el('dd', {}, v); dl.append(el('dt', {}, k), d); return d; };
    const titel = el('h2', {}, fund ? fund.n : name || 'Stelle'), geo = zeile('Gestein', 'wird geladen'), hoch = zeile('Höhe', w ? `rund ${zahl(w.hoehe)} m` : 'wird geladen');
    if (w) {
      const steil = w.neigung >= CFG.kluft.minNeigung; zeile('Hang', `${w.neigung}° steil${w.neigung >= 5 ? ', schaut nach ' + U.richtung(w.richtung) : ''}`);
      zeile('Boden', w.eis === 6 ? 'unter Gletscher (2023)' : w.fels ? 'freiliegender Fels' + (w.neu ? ', geologisch noch nicht kartiert' : '') : w.locker ? 'Lockergestein' : 'kein freier Fels kartiert');
      if (w.eis && w.eis < 6) zeile('Eisfrei', 'geworden ' + CFG.eis[w.eis][0]); if (w.gletscher) zeile('Gletscher', `${w.gletscher.n}. ${w.gletscher.l ? zunge(w.gletscher.l) : 'Zunge nicht im Messnetz'}`);
      zeile('Eignung', w.prozent == null ? 'keine Bewertung' : `${CFG.mineral.find((x) => x[0] === Z.mineral)[1]}: besser als ${w.prozent} % der Felsflächen im Ausschnitt${w.neu ? `, bewertet wie ${CFG.gestein[w.gestein][0]}` : ''}`);
      if (steil && w.fels) {
        const s = Daten.schieferung(p);
        if (s) { const W = { fa: s.fa, fd: s.fd, wa: w.richtung, wn: Math.max(25, w.neigung) }, r = Kluft.rechne(W); zeile('Kluftband', [`Ältere: ${Kluft.lage(r.alt.s)}. Jüngere: ${Kluft.lage(r.jung.s)}. `, el('button', { class: 'knopf', type: 'button', style: 'display:block;margin-top:6px', onclick: () => { skizze = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, Math.round(v / 5) * 5 % (k[1] === 'a' ? 360 : 999)])); herkunft = `Von der Karte. Schieferung gemessen in ${zahl(Math.max(50, Math.round(s.m / 50) * 50))} m Entfernung. Einzelne Wandstufen sind oft steiler.`; Blatt.zeig('kluft'); U.$('.wand').scrollIntoView({ block: 'center' }); } }, 'Als Skizze zeigen')]); }
        else zeile('Kluftband', 'keine Schieferungsmessung im Umkreis von 2 km');
      }
    }
    const teile = [el('div', { class: 'kopf' }, titel, el('button', { class: 'zu', type: 'button', 'aria-label': 'Schliessen', onclick: () => Blatt.zu() }, '×'))];
    if (fund) { const schutz = /Geotop|nicht|Bewilligung/i.test(fund.s) && !/genannt|Sammelhinweis/.test(fund.s); teile.push(el('p', {}, fund.m.join(', ') + '. ', link(fund.q, 'Quelle')), el(schutz ? 'div' : 'p', { class: schutz ? 'warn' : 'klein' }, `${fund.s}. Lage nur auf rund ${zahl(fund.g)} m genau.`)); }
    teile.push(warn, dl, el('div', { class: 'links' }, link(`https://map.geo.admin.ch/#/map?lang=de&center=${e},${n}&z=9&bgLayer=ch.swisstopo.pixelkarte-farbe&layers=ch.swisstopo.geologie-geocover,,0.5`, 'map.geo.admin.ch'), link(`https://www.google.com/maps/dir/?api=1&destination=${p[0].toFixed(5)},${p[1].toFixed(5)}`, 'Anfahrt')), el('p', { class: 'klein' }, `${zahl(e)} / ${zahl(n)}`));
    const frage = (ids) => U.json(`${CFG.api}/ech/MapServer/identify?layers=all:${ids}&geometryType=esriGeometryPoint&geometry=${e},${n}&sr=2056&mapExtent=${e - 500},${n - 500},${e + 500},${n + 500}&imageDisplay=1000,1000,96&tolerance=0&returnGeometry=false&lang=de`).then((r) => r.results || []);
    const gilt = (f) => (x) => { if (nr === lauf) f(x); };
    U.json(`${CFG.api}/height?easting=${e}&northing=${n}&sr=2056`).then(gilt((r) => { hoch.textContent = zahl(+r.height) + ' m'; })).catch(gilt(() => { if (!w) hoch.textContent = 'nicht verfügbar'; }));
    frage(CFG.geologie).then(gilt((r) => {
      const a = r.map((x) => x.attributes).filter((x) => x.litho_de !== 'Gestein').sort((x, y) => (y.litstrat_link_de ? 1 : 0) - (x.litstrat_link_de ? 1 : 0)); if (!a.length) { geo.textContent = w && w.fels ? `nicht kartiert, nächster Fels: ${CFG.gestein[w.gestein][0]}` : 'nicht kartiert'; return; }
      if (!fund && !name) titel.textContent = [a[0].description_de, a[0].litho_de, 'Stelle'].find((t) => t && t !== '-'); geo.replaceChildren(...a.slice(0, 3).map((x) => el('div', {}, [x.description_de, x.litho_de, x.tecto_de].filter((t, i, l) => t && t !== '-' && l.indexOf(t) === i).join('. '), /^https:/.test(x.litstrat_link_de || '') ? [' ', link(x.litstrat_link_de, 'Lexikon')] : null)));
    })).catch(gilt(() => { geo.textContent = w && w.fels ? `${CFG.gestein[w.gestein][0]} (gespeicherte Karte)` : 'ohne Netz nicht verfügbar'; }));
    const S = CFG.ebenen.filter((x) => x.frag);
    frage(S.map((x) => x.id).join(',')).then(gilt((r) => {
      const t = [...new Set(r.map((x) => { const s = S.find((y) => y.id === x.layerBodId), a = x.attributes; return s && s.frag + (s.feld && a[s.feld] ? ': ' + a[s.feld] : '') + (a.best_de ? `. ${a.best_de}` : '') + (a.schutzzeit ? `, ${a.schutzzeit}` : ''); }).filter(Boolean))];
      if (t.length) warn.replaceChildren(el('div', { class: 'warn' }, t.map((x) => el('p', {}, x))));
    })).catch(gilt(() => { warn.replaceChildren(el('p', { class: 'klein' }, 'Schutzgebiete konnten nicht geprüft werden.')); }));
    return teile;
  };
  const start = () => { Karte.setzeGrund(Z.grund); for (const e of CFG.ebenen) if (e.id in Z.ebenen) Karte.setzeEbene(e, true, Z.ebenen[e.id]); };
  const geladen = () => { bereit = true; Karte.zeigeFunde(Z.funde); male(); };
  return { ebenen, eignung, gletscher, kluft, stelle, start, geladen };
})();
