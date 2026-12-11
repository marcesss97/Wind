/* ══════════════════════════ 64 · Panel «Wissen» ══════════════════════════
   Kompaktes Lernmaterial: Inhalte aus dem Merkblatt «Achtung Lawinen!» (Merkblatt-Modul), Zahlen der Methode
   aus CFG/Risk (nie doppelt geschrieben). Abschnitte, die nicht aus dem Merkblatt stammen, sind als
   «Eigene Planungshilfe» gekennzeichnet. */
const PanelWissen = (() => {
  const M = Merkblatt, esc = U.esc, p = (t) => `<p>${esc(t)}</p>`;
  const G = CFG.grm;
  let root = null;

  /* ── Gefahrenstufen ── */
  function levelsHtml() {
    return [1, 2, 3, 4, 5].map((l) => {
      const d = M.levels[l];
      return `<div class="danger-card lv-${l}">
        <div class="danger-head">${Icons.danger(l)}<div class="grow"><div class="danger-word">${esc(Icons.levelName(l))}</div><div class="vo-dsub">${esc(d.title)}</div></div></div>
        <div class="vo-dbody"><div class="prose">${p(d.desc)}</div>
          <div><div class="field-label">Empfehlung</div><div class="prose">${p(d.rec)}</div></div>
          <div class="card-sub">${esc(d.freq)}</div></div></div>`;
    }).join('') + `<div class="card-sub">Empfehlungen für Personen ausserhalb gesicherter Gebiete. ${esc(M.grm.gradient)}</div>`;
  }

  /* ── Lawinenprobleme ── */
  function problemHtml(type) {
    const d = M.problems[type];
    const how = [d.action && ['Vorgehen', d.action], d.duration && ['Dauer', d.duration]].filter(Boolean).map(([l, v]) => Blocks.meta(l, v)).join('');
    const more = [d.spread && Blocks.bullets(d.spread, { title: 'Typische Verbreitung' }), d.extra && Blocks.bullets(d.extra, { title: 'Wichtig zu wissen' }), d.merke && Blocks.callout('info', '', p(d.merke))].filter(Boolean).join('');
    return `<div class="problem-card">
      <div class="pc-body">${Icons.problem(type)}<div class="grow"><div class="pc-name">${esc(CFG.problems[type])}</div><div class="row-wrap vo-gap"><span class="badge ${d.grm.tone}">GRM: ${esc(d.grm.text)}</span></div></div></div>
      <div class="vo-pbody">
        ${how ? `<div class="meta">${how}</div>` : ''}
        <div class="prose">${p(d.what)}</div>
        ${Blocks.bullets(d.signs, { title: 'Typische Anzeichen' })}
        ${Blocks.bullets(d.hint, { title: 'Hinweis' })}
        <details class="more"><summary>Mehr</summary><div class="stack-sm">${more}</div></details>
      </div></div>`;
  }
  const problemsHtml = () => ['new_snow', 'wind_slab', 'persistent_weak_layers', 'wet_snow', 'gliding_snow'].map(problemHtml).join('')
    + `<div class="problem-card"><div class="pc-body">${Icons.problem('favourable_situation')}<div class="grow"><div class="pc-name">Günstige Situation</div></div></div>
      <div class="vo-pbody"><div class="prose">${p(M.favourable.ask)}</div>${Blocks.bullets(M.favourable.cases)}${Blocks.callout('info', '', p(M.favourable.merke))}</div></div>`
    + `<div class="card-sub">GRM-Spalte: ${esc(M.source)}. «Typische Lawinenprobleme».</div>`;

  /* ── Lawinenbildung und Gelände ── */
  const terrainHtml = () => {
    const t = M.terrain;
    return `<div class="prose">${p(M.slab.lead)}</div>${Blocks.bullets(M.slab.needs, { title: 'Notwendige Bedingungen für Schneebrettlawinen' })}${Blocks.bullets(M.slab.other, { title: 'Weitere Lawinenarten' })}
      ${Blocks.bullets(t.slope, { title: 'Hangneigung' })}${Blocks.bullets(t.classes, { title: 'Hangneigungsklassen' })}${Blocks.bullets(t.estimate, { title: 'Schätzhilfen zur Steilheit' })}
      ${Blocks.bullets(t.aspect, { title: 'Hanglage und Geländeform' })}${Blocks.bullets(t.size, { title: 'Hanggrösse, Geländefallen' })}${Blocks.callout('info', '', p(t.typical))}
      ${Blocks.bullets(M.snowpack, { title: 'Beurteilung des Schneedeckenaufbaus' })}${Blocks.bullets(M.rules, { title: 'Einfache Faustregeln' })}`;
  };

  /* ── GRM erklärt ── */
  function grmHtml() {
    const zone = (z, i) => `<div class="vo-zoneitem"><span class="dot" style="--c:${CFG.risk[i].color}"></span><div class="grow"><div class="b">${esc(z.name)}: ${esc(z.lead)}</div>${z.points.length ? Blocks.bullets(z.points) : ''}</div></div>`;
    const lim = [1, 2, 3, 4].map((l) => { const x = Risk.limits(l); return `<tr><td>${esc(Icons.levelName(l))}</td><td class="num">${U.fmt.num(x.lo, 1)}°</td><td class="num">${U.fmt.num(x.hi, 1)}°</td></tr>`; }).join('');
    const areas = M.areas.map((a) => `<tr><td>${esc(a.levels)}</td><td>${esc(a.text)}</td></tr>`).join('');
    return `<div class="prose">${p(M.grm.intro)}</div>
      <div data-s="chart"></div>
      <div class="stack-sm">${M.zones.map(zone).join('')}</div>
      ${Blocks.bullets(M.grm.rules, { title: 'Regeln' })}
      <table class="tbl"><thead><tr><th>Gefahrenstufe</th><th>Massgebender Hangbereich</th></tr></thead><tbody>${areas}</tbody></table>
      <div><div class="field-label">Grenzen in der Grafik (Neigung der steilsten Stelle)</div>
      <table class="tbl tbl-spaced"><thead><tr><th>Stufe (=)</th><th class="num">grün bis</th><th class="num">rot ab</th></tr></thead><tbody>${lim}</tbody></table>
      <div class="card-sub tbl-spaced">Aus der Merkblatt-Grafik abgelesen, Genauigkeit ca. ±0.5°. Unterstufen (−/+) verschieben die Grenzen linear um ein Drittel Stufe. Orange dazwischen.</div></div>
      <div class="card-sub">${esc(M.grm.note)}</div>`;
  }

  /* ── Entscheiden: Planung, RiskCheck, Faktor Mensch ── */
  function decideHtml() {
    const r = M.riskCheck, h = M.human, pl = M.planning;
    return `${p(pl.goal)}${Blocks.bullets(pl.points, { title: 'Wichtige Punkte der Tourenplanung' })}${Blocks.callout('info', '', p(pl.merke))}
      <div class="prose"><h4>RiskCheck Schlüsselstelle</h4>${p(r.flow)}</div>
      ${Blocks.bullets(r.hazard, { title: 'Gefahr erkennen und beurteilen' })}${Blocks.bullets(r.consequences, { title: 'Konsequenzen abschätzen' })}
      <div class="prose"><h4>Risiko bewerten</h4>${r.risk.map((x) => `<p><b>${esc(x.name)}:</b> ${esc(x.text)}</p>`).join('')}</div>
      ${Blocks.bullets(r.uncertainty, { title: 'Wichtige Fragen' })}
      ${Blocks.bullets(h.traps, { title: 'Wahrnehmungsfallen' })}${Blocks.bullets(h.illusions, { title: 'Sinnestäuschungen' })}${Blocks.bullets(h.strategies, { title: 'Entscheidungsstrategien' })}${Blocks.callout('info', '', p(h.groups))}`;
  }

  /* ── So rechnet dieses Tool ── */
  function methodHtml() {
    const T = CFG.time, rad = G.radiusM.map((x) => x.m);
    const hm = (x) => U.fmt.num(x);
    return `${Blocks.callout('', 'Eigene Planungshilfe', p('Dieser Abschnitt beschreibt die Rechnung des Tools. Er steht so nicht im Merkblatt.'), 'info')}
      ${Blocks.bullets([
        'Gefahrenwert am Ort: Das Bulletin der Region am Ort liefert Stufe und Lawinenprobleme. Der höchste Wert aller Probleme am Hang gilt. Innerhalb der Kernzone (Exposition und Höhenlage laut Bulletin) gilt die Stufe des Problems, ausserhalb eine Stufe tiefer (Merkblatt: günstige Hanglage). Die Unterstufe zählt als ±⅓ Stufe.',
        'Gleitschnee wird nicht über die GRM beurteilt (Merkblatt: GRM nicht anwendbar).',
        `Massgebende Neigung: Mittelwert der Neigung in einem Fenster von ${G.windowM} m × ${G.windowM} m (steilste Stelle). Gesucht wird im Umkreis ${rad[0]} m (Bereich der Spur, entspricht der Linienungenauigkeit), ${rad[1]} m (ganzer Hang, Näherung) bzw. ${rad[2]} m (ganzer Hang inkl. Auslaufbereich, Näherung).`,
        'Risikowert 0–3: 1 liegt auf der Grenze grün/orange, 2 auf der Grenze orange/rot der GRM-Grafik, dazwischen linear. 0–1 gering, 1–2 erhöht, 2–3 hoch (Skala wie Skitourenguru).',
        `Routenwert: Mittel der riskantesten ${G.routeWindowM} m der Route (auch nicht zusammenhängend), nach Schmudlach & Köhler, «Automated avalanche risk rating of backcountry ski routes», ISSW 2016.`,
        'Schlüsselstellen: zusammenhängende Abschnitte, deren steilste Stelle im Bereich der Spur mindestens 30° misst (ab 30° potentielles Lawinengelände, Merkblatt). Klasse 1: 30–35°, Klasse 2: 35–40°, Klasse 3: ab 40°. Abschnitte näher als 50 m werden verbunden.',
      ], { title: 'Gefahr und Risiko' })}
      ${Blocks.bullets([
        `Aufstieg: Zeit für die Höhe (Höhenmeter ÷ ${hm(T.upHmH)} m/h) und Zeit für die Strecke (Strecke ÷ ${hm(T.flatKmH)} km/h). Der grössere Wert plus die Hälfte des kleineren (DAV, Tourenplanung Winter).`,
        'Abfahrt: etwa ein Drittel der Aufstiegszeit (DAV).',
        'Höhenrauschen des Modells: Auf- und Abstieg zählen erst ab 5 m Änderung.',
        'Die Werte sind Standardwerte und sind im Tool einstellbar.',
      ], { title: 'Gehzeit' })}`;
  }
  function limitsHtml() {
    const m = (z) => U.fmt.num(U.geo.mPerPx(46.8, z));
    return Blocks.bullets([
      'Die GRM ist eine grobe Beurteilung der Auslösewahrscheinlichkeit (Gefahr). Konsequenzen und Faktor Mensch kommen hinzu (Merkblatt).',
      'Das Bulletin beschreibt eine Region, nicht den Einzelhang; die Übergänge sind fliessend (Merkblatt). Es erscheint um 17 und 8 Uhr (Merkblatt) und kann bei Wetteränderungen überholt sein.',
      `Kartendaten: Die Hangneigungskarte von swisstopo unterscheidet Klassen von 5° (verwendet wird die Klassenmitte, Abweichung bis ±2.5°), Pixel ca. ${m(CFG.slopeZoom)} m. Das Höhenmodell ist grob (ca. ${m(CFG.demZoom)} m pro Pixel): Höhe und Exposition am Punkt können abweichen.`,
      `Linien: SAC-Routen sind als Linie gezeichnet und ungenau. Das Tool toleriert ±${G.radiusM[0].m} m im Bereich der Spur. Eigene Spur und Hang vor Ort können abweichen.`,
      'Wald wird nicht berücksichtigt. Lichter Wald schützt nicht vor Lawinen (Merkblatt).',
      'Zeitlicher Verlauf wird nicht berücksichtigt, z. B. der Tagesgang im Frühling (Merkblatt). Schlechte Sicht erschwert die Beurteilung stark (Merkblatt).',
      'Nicht bewertet: Absturzgefahr, Gletscher, Wechten und andere Gefahren; Gleitschnee.',
    ]);
  }

  /* ── Datenquellen und Haftung ── */
  const sourcesHtml = () => Blocks.bullets([...CFG.attribution.split(' · '), `Skirouten: SAC/swisstopo (Kartenebene)`, `Methode: ${CFG.grm.source}`, `Lerninhalte: ${M.source}, Herausgeber Kern-Ausbildungsteam «Lawinenprävention Schneesport» (www.slf.ch/kat)`])
    + `<div class="card-sub">Amtliche Lawinenbulletins: <a href="${esc(CFG.url.slfBulletinPage)}" target="_blank" rel="noopener">whiterisk.ch</a>.</div>`;

  function build() {
    root.innerHTML = `<div class="stack-sm"><h2 class="panel-title">Wissen</h2><div class="coord">Kompaktes Lernmaterial nach dem Merkblatt «Achtung Lawinen!» (SLF/KAT 2022).</div></div>
      ${Blocks.callout('err', 'Planungshilfe, keine Beurteilung', `<p>Der Skitourenplaner ist eine Planungshilfe. Er ersetzt weder Ausbildung noch die eigene Beurteilung vor Ort. Karten, Bulletin und Höhenmodell können Fehler enthalten oder veraltet sein. Für Richtigkeit und Vollständigkeit gibt es keine Gewähr; die Verantwortung für jeden Entscheid liegt bei den Tourengängerinnen und Tourengängern. Das Merkblatt dient der Lawinenausbildung und ist nicht vollständig selbsterklärend.</p>`)}
      ${Blocks.fold('Gefahrenstufen', levelsHtml(), { open: true, sub: 'Lawinengefahrenskala (Kurzfassung)' })}
      ${Blocks.fold('Lawinenprobleme', problemsHtml(), { sub: 'Anzeichen, Verhalten, GRM-Nützlichkeit' })}
      ${Blocks.fold('Lawinenbildung und Gelände', terrainHtml(), { sub: 'Schneebrett, Hangneigung, Hanglage' })}
      ${Blocks.fold('Grafische Reduktionsmethode (GRM)', grmHtml(), { sub: 'Gefahrenstufe, Neigung, Hanglage' })}
      ${Blocks.fold('Planen und Entscheiden', decideHtml(), { sub: 'Tourenplanung, RiskCheck, Faktor Mensch' })}
      ${Blocks.fold('So rechnet dieses Tool', methodHtml(), { sub: 'Risikowert, Routenwert, Gehzeit' })}
      ${Blocks.fold('Grenzen der Methode', limitsHtml(), { sub: 'Was das Tool nicht weiss' })}
      ${Blocks.fold('Datenquellen und Lizenzen', sourcesHtml())}`;
    Icons.hydrate(root);
    Charts.grm(U.$('[data-s="chart"]', root), []);
  }

  const mount = (el) => { root = el; build(); };
  const show = () => {};
  return { mount, show };
})();
