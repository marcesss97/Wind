/* ══════════════════════════ 90 · Start ══════════════════════════ */
(() => {
  const root = document.documentElement;
  // Eingebettet (z. B. in Obudir): Die umgebende App blendet ihre Kopfzeile aus, sobald der Planer bereit ist ('skitouren:ready')
  const embedded = window.self !== window.top;
  if (embedded) root.classList.add('embedded');

  /* ── Thema: eingebettet wie die umgebende App (data-theme auf deren <html>, gleicher Ursprung), sonst wie das Gerät ── */
  const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
  const parentTheme = () => { try { return embedded ? window.parent.document.documentElement.dataset.theme || null : null; } catch { return null; } };
  function applyTheme() {
    const p = parentTheme();
    const t = p === 'dark' || p === 'light' ? p : darkMq.matches ? 'dark' : 'light';
    if (root.dataset.theme !== t) root.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', getComputedStyle(root).getPropertyValue('--surface').trim());
  }
  applyTheme();
  if (darkMq.addEventListener) darkMq.addEventListener('change', applyTheme);
  try { if (embedded) new MutationObserver(applyTheme).observe(window.parent.document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch { /* anderer Ursprung: nur Gerätethema */ }

  /* ── Eingebettet: Sicherheitsränder (Statusleiste, Home-Leiste) von der App übernehmen; env() ist im iframe nicht überall belegt ── */
  const hostPx = (name) => { try { return parseFloat(window.parent.document.documentElement.style.getPropertyValue(name)) || 0; } catch { return 0; } };
  const syncSafe = () => { root.style.setProperty('--host-sab', hostPx('--sab-px') + 'px'); root.style.setProperty('--host-sat', hostPx('--sat-px') + 'px'); };
  if (embedded) { syncSafe(); window.addEventListener('resize', syncSafe); window.addEventListener('orientationchange', syncSafe); }

  // Farben aus CFG als CSS-Variablen (Gefahrenstufen, Risikozonen): styles.css enthält sie nicht doppelt
  const rootStyle = root.style;
  Object.keys(CFG.levels).forEach((l) => rootStyle.setProperty(l === '0' ? '--nolevel' : `--lv${l}`, CFG.levels[l].color));
  CFG.risk.forEach((r, i) => rootStyle.setProperty(`--risk${i}`, r.color));

  Icons.hydrate();
  MapView.init(U.$('#map'));
  Sheet.init();
  U.bus.on('sheet:inset', (i) => MapView.setInsets(i));
  MapView.setInsets(Sheet.inset);

  /* ── Seiten des Sheets ── */
  Sheet.register('start', ViewStart);
  Sheet.register('meine', ViewMeine);
  Sheet.register('wohin', ViewWohin);
  Sheet.register('filter', ViewFilter);
  Sheet.register('treffer', ViewTreffer);
  Sheet.register('detail', ViewDetail);
  Sheet.register('route', ViewRoute);
  Sheet.register('check', ViewCheck);
  CheckUI.Track.wire();

  // Bestehende Panels als Seiten mit Kopfzeile «‹ Zurück · Titel»; Lage zeigt den Punkt, Vor Ort und Wissen wachsen mit dem Inhalt
  const legacy = (name, title, mod, detent) => Sheet.register(name, {
    grouped: true, detent,
    mount(el) { const { body } = Sheet.scaffold(el, { title }); body.classList.add('legacy'); mod.mount(body); },
    show() { if (mod.show) mod.show(); },
    hide() { if (mod.hide) mod.hide(); },
  });
  legacy('lage', 'Lage', PanelLage, 'half');
  legacy('vorort', 'Vor Ort', PanelVorOrt, 'half');
  legacy('info', 'Wissen', PanelWissen, 'full');

  // Zuletzt gewählter Punkt wieder markieren (die Panels laden ihn selbst aus dem Speicher)
  const lastPoint = U.store.get('point', null);
  if (lastPoint && Number.isFinite(lastPoint.lat)) U.bus.emit('point', lastPoint);

  /* ── Runder Zurück-Knopf auf der Karte: ein Schritt zurück; auf der Startseite zurück in die App ── */
  const btnBack = U.$('#btn-back');
  U.bus.on('sheet:page', (name) => { btnBack.hidden = !embedded && name === 'start'; });
  btnBack.addEventListener('click', () => {
    if (root.classList.contains('fullmap')) U.$('#btn-full').click();
    else if (!Sheet.back() && embedded) window.parent.postMessage({ type: 'skitouren:back' }, '*');
  });

  U.$('#bulletin-chip').addEventListener('click', () => Sheet.open('lage'));
  // #hash der Startadresse (auch alte Reiternamen) → Seite
  const TAB = { lage: 'lage', vorort: 'vorort', wissen: 'info', info: 'info', touren: 'treffer', planen: 'route', start: 'start' };
  // Die umgebende App kann eine Seite anfordern: postMessage {type: 'skitouren:open', page}
  window.addEventListener('message', (e) => { if (e.source === window.parent && e.data && e.data.type === 'skitouren:open' && Sheet.has(e.data.page)) Sheet.open(e.data.page, e.data.params || {}); });

  // Startseite: #hash (Browser-Zurück läuft über Sheet), sonst Start
  const hash = location.hash.slice(1);
  const first = Sheet.has(TAB[hash] || hash) ? TAB[hash] || hash : 'start';
  Sheet.open(first, {}, { replace: true });
  document.title = 'Skitourenplaner';
  if (embedded) window.parent.postMessage({ type: 'skitouren:ready' }, '*');

  // Hintergrund: Messstationen und Wetterverlauf laden (Panels und Ebene nutzen den Cache); danach startet die Suche
  // den zuletzt gespeicherten Auftrag (Search.init), mit dem Kontext der Verhältnisse
  Conditions.context().then((ctx) => Search.init(ctx), (e) => { MapView.toast(e.message, { error: true }); Search.init(null); });
})();
