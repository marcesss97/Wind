/* ══════════════════════════ 54 · Bausteine für Panels (HTML-Strings) ══════════════════════════
   Gemeinsame Kleinteile aller Panels: Karte und Abschnitt, aufklappbare Karte, Aufzählung, Hinweisfeld,
   Lade-/Leer-/Fehlerzustand (fill), Kennzahlen, Messstationen, Webcams, Verhältnisse, Bulletin-Text. Texte werden hier escaped,
   `html`-Parameter nicht. */
const Blocks = (() => {
  const esc = U.esc;

  /* ── Rahmen ── */
  const card = (html, cls = '') => `<div class="card ${cls}">${html}</div>`;
  const section = (title, inner) => `<h3 class="section-title">${esc(title)}</h3>${inner}`;

  // Aufzählung; title optional (kleine Überschrift)
  const bullets = (items, { title = '', cls = '' } = {}) =>
    `<div class="prose ${cls}">${title ? `<h4>${esc(title)}</h4>` : ''}<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`;

  // Aufklappbare Karte (details/summary). sub = Zusatzzeile, aux = HTML rechts neben dem Titel (z. B. Badge)
  const fold = (title, inner, { open = false, sub = '', aux = '' } = {}) =>
    `<details class="card fold"${open ? ' open' : ''}><summary><span class="grow"><span class="fold-title">${esc(title)}</span>${sub ? `<span class="fold-sub">${esc(sub)}</span>` : ''}</span>${aux}<span class="ic">${Icons.icon('chevron')}</span></summary><div class="fold-body">${inner}</div></details>`;

  // Hinweisfeld: kind = '' | 'info' | 'warn' | 'err'
  const callout = (kind, title, html, icon = kind === 'info' ? 'info' : 'warning') =>
    `<div class="callout ${kind}" role="${kind === 'err' ? 'alert' : 'note'}"><span class="ic">${Icons.icon(icon)}</span><div class="grow">${title ? `<div class="callout-title">${esc(title)}</div>` : ''}${html}</div></div>`;

  /* ── Bewertung: zwei getrennte Werte (nie verrechnet) ──
     Risiko = Routenindex R mit Ampel (Klasse r0 grün, r1 orange, r2 rot; CFG.grm.index), Bedingungen = Schneequalität 0–100 */
  const riskTile = (R, cls, extra = '') => (CFG.risk[cls]
    ? `<span class="rk r${cls}${extra ? ' ' + extra : ''}" role="img" aria-label="Risiko ${Risk.rText(R)}, ${esc(CFG.risk[cls].name)}">${Risk.rText(R)}</span>`
    : `<span class="rk${extra ? ' ' + extra : ''}" role="img" aria-label="Risiko unbekannt">–</span>`);
  const condNum = (total, word = 'Bedingungen') => `<span class="cn" role="img" aria-label="Bedingungen ${Math.round(total)} von 100"><b>${Math.round(total)}</b><small>${esc(word || 'Bedingungen')}</small></span>`;

  // Kennzahl: Beschriftung (escaped) und Wert (html bzw. bei meta escaped)
  const stat = (label, valueHtml) => `<div class="meta-item"><div class="l">${esc(label)}</div><div class="v">${valueHtml}</div></div>`;
  const meta = (label, value) => stat(label, esc(value));

  /* ── Zustände ── */
  const skel = (n = 3) => `<div class="stack-sm" aria-busy="true" aria-label="Wird geladen">${Array.from({ length: n }, (_, i) => `<div class="skel" style="height:${i ? 16 : 24}px;width:${i === n - 1 ? 60 : 100}%"></div>`).join('')}</div>`;
  // Zustandsfeld mit Icon, optionalem Titel und Zusatz-HTML (z. B. Knopf)
  const state = (icon, title, text, extra = '', err = false) =>
    `<div class="state${err ? ' err' : ''}"><span class="ic">${Icons.icon(icon)}</span>${title ? `<div class="state-title">${esc(title)}</div>` : ''}<div>${esc(text)}</div>${extra}</div>`;
  const empty = (msg) => state('info', '', msg);
  const retryBtn = '<button class="btn btn-outlined btn-sm" type="button" data-act="retry">Erneut versuchen</button>';
  const failure = (msg, retry = true) => state('warning', 'Nicht verfügbar', msg, retry ? retryBtn : '', true);
  // Fehlertext einer Ausnahme (Wetterdienst-Limit verständlich)
  const errText = (e) => (/429/.test(e && e.message) ? 'Der Wetterdienst ist gerade überlastet (zu viele Anfragen). Bitte in einer Minute noch einmal versuchen.' : (e && e.message) || 'Unbekannter Fehler');
  // «Erneut versuchen» in box mit fn verdrahten
  const onRetry = (box, fn) => { const b = U.$('[data-act="retry"]', box); if (b) b.addEventListener('click', fn); };

  // Abschnitt füllen: Ladezustand → Inhalt (run() → html) oder Fehler mit «Erneut versuchen».
  // isCurrent() → false: Ergebnis veraltet, nichts mehr schreiben.
  async function fill(box, title, run, isCurrent = () => true) {
    box.innerHTML = section(title, card(skel()));
    try {
      const html = await run();
      if (isCurrent()) box.innerHTML = section(title, card(html));
    } catch (e) {
      if (!isCurrent()) return;
      box.innerHTML = section(title, card(failure(errText(e))));
      onRetry(box, () => fill(box, title, run, isCurrent));
    }
  }

  /* ── Messwerte, Stationen, Webcams ── */
  // Farbpunkt der Messwert-Skala (Charts.scale); name: snow newSnow wind temp
  const dot = (name, v) => `<span class="dot" style="--c:${Charts.scale(name, v).color}"></span>`;
  const dotted = (name, v, text) => (v == null ? '–' : dot(name, v) + text);

  // Station als Karte mit vier Werten und Schneehöhen-Verlauf (Lage)
  function stationCard(s) {
    const hn = s.hn1 && s.hn1.HN, wind = Stations.windKmh(s);
    const n = s.ser && s.ser.dt ? Math.round(24 * 3600e3 / s.ser.dt) : 0;
    const val = (l, name, v, text) => `<div class="st-val"><div class="l">${l}</div><div class="v">${dotted(name, v, text)}</div></div>`;
    return `<div class="st">
      <div class="st-head"><a class="li-title" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a><span class="muted t-xs">${U.fmt.m(s.ele)} · ${U.fmt.km(s.dist)}</span></div>
      <div class="st-grid">
        ${val('Schneehöhe', 'snow', s.last.HS, `${U.fmt.num(s.last.HS)} cm`)}
        ${val('Neuschnee 24 h', 'newSnow', hn, `${U.fmt.num(hn)} cm`)}
        ${val('Temperatur', 'temp', s.last.TA, `${U.fmt.num(s.last.TA, 1)} °C`)}
        ${val('Wind', 'wind', wind, `${U.fmt.num(wind)} km/h`)}
      </div>
      <div class="st-foot"><span class="muted t-xs">${s.last.t ? 'Messung ' + U.fmt.ago(s.last.t) : 'Keine aktuelle Messung'}</span>${n && s.ser.HS ? `<span class="row" title="Schneehöhe der letzten 24 Stunden"><span class="muted t-xs">HS 24 h</span>${Charts.spark(s.ser.HS.slice(-n), { w: 88, h: 24 })}</span>` : ''}</div>
    </div>`;
  }
  // Stationen als Tabelle (Planen)
  const stationTable = (list) => `<table class="tbl"><thead><tr><th>Station</th><th class="num">Schnee</th><th class="num">Temp.</th><th class="num">Wind</th></tr></thead><tbody>${list.map((s) => {
    const wind = Stations.windKmh(s);
    return `<tr><td><a class="tbl-link" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a><div class="muted t-xs">${U.fmt.m(s.ele)} · ${U.fmt.km(s.dist)}</div></td>
        <td class="num">${dotted('snow', s.last.HS, U.fmt.num(s.last.HS) + ' cm')}</td><td class="num">${dotted('temp', s.last.TA, U.fmt.num(s.last.TA, 1) + ' °C')}</td><td class="num">${dotted('wind', wind, U.fmt.num(wind) + ' km/h')}</td></tr>`;
  }).join('')}</tbody></table>`;

  // Webcam-Liste; distLabel: «entfernt», «vom Gipfel»; leer → Hinweis emptyMsg
  const webcams = (list, distLabel, emptyMsg) => (list.length
    ? `<ul class="list">${list.map((c) => `<li><span class="ic">${Icons.icon('camera')}</span><div class="li-main"><a class="li-title" href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a><div class="li-sub">${U.fmt.km(c.dist)} ${distLabel}</div></div></li>`).join('')}</ul>`
    : empty(emptyMsg));

  /* ── Bulletin-Text ── */
  // Text → nur p, ul, li, br; Überschriften werden h4; reiner Text wird in Absätze geteilt
  function sanitize(src) {
    if (!src) return '';
    if (!/<[a-z][\s\S]*>/i.test(src)) return src.split(/\n+/).map((t) => t.trim()).filter(Boolean).map((t) => `<p>${esc(t)}</p>`).join('');
    const walk = (node) => {
      let out = '';
      for (const n of node.childNodes) {
        if (n.nodeType === 3) { out += esc(n.textContent); continue; }
        if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName)) continue;
        const t = n.tagName, inner = walk(n);
        if (t === 'BR') out += '<br>';
        else if (/^H[1-3]$/.test(t)) out += `<h4>${inner}</h4>`;
        else if (t === 'P' || t === 'UL' || t === 'LI') out += `<${t.toLowerCase()}>${inner}</${t.toLowerCase()}>`;
        else out += inner;
      }
      return out;
    };
    return walk(new DOMParser().parseFromString(src, 'text/html').body);
  }

  return { card, section, bullets, fold, callout, riskTile, condNum, stat, meta, skel, state, empty, retryBtn, failure, errText, onRetry, fill, dot, dotted, stationCard, stationTable, webcams, sanitize };
})();
