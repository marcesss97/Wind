const Blatt = (() => {
  const b = U.$('#blatt'), i = U.$('#inhalt'), r = [...document.querySelectorAll('#reiter button')]; let jetzt = null;
  const mass = () => document.documentElement.style.setProperty('--blatt', b.offsetHeight + 'px');
  const zeig = (s, teile) => { const oben = jetzt === s ? i.scrollTop : 0; i.replaceChildren(...(teile || Seiten[s]())); b.dataset.offen = 'ja'; jetzt = s; r.forEach((x) => x.setAttribute('aria-expanded', x.dataset.seite === s)); i.scrollTop = oben; };
  const zu = () => { if (jetzt === 'stelle') Karte.markiere(null); jetzt = null; b.dataset.offen = 'nein'; r.forEach((x) => x.setAttribute('aria-expanded', false)); };
  r.forEach((x) => { x.setAttribute('aria-expanded', false); x.onclick = () => (jetzt === x.dataset.seite ? zu() : zeig(x.dataset.seite)); });
  new ResizeObserver(mass).observe(b); addEventListener('keydown', (e) => { if (e.key === 'Escape' && jetzt) zu(); });
  return { zeig, zu };
})();
const oeffne = (p, fund, name) => { Karte.markiere(p); Blatt.zeig('stelle', Seiten.stelle(p, fund, name)); U.$('#inhalt').scrollTop = 0; Karte.sichtbar(p); };
Karte.start({ klick: (p) => oeffne(p), fund: (f) => oeffne(f.p, f) });
Seiten.start(); if (matchMedia('(min-width:800px)').matches) Blatt.zeig('ebenen');
Daten.start().then((d) => { Karte.daten(d); Seiten.geladen(); }).catch((e) => { console.error(e); U.melde('Eignung und Gletscher konnten nicht geladen werden. Die Karte geht trotzdem. Lade die Seite neu, wenn du wieder Netz hast.', 9000); });

// Suche: Koordinaten sofort, sonst Ortsnamen von swisstopo
(() => {
  const q = U.$('#q'), l = U.$('#treffer'); let uhr, nr = 0;
  const weg = () => { l.hidden = true; l.replaceChildren(); };
  const geh = (p, n, name) => { nr++; weg(); q.value = n; q.blur(); oeffne(p, null, name); Karte.zu(p, 14); };
  const sauber = (t) => new DOMParser().parseFromString(t, 'text/html').body.textContent.trim();
  const treffer = (x) => { const t = sauber(x.attrs.label); geh([x.attrs.lat, x.attrs.lon], t, sauber((x.attrs.label.match(/<b>(.*?)<\/b>/) || [0, t])[1])); };
  const such = async (erst) => {
    const t = q.value.trim(), k = U.koord(t), n = ++nr; if (k) { if (erst) geh(k, t); else { l.replaceChildren(U.el('li', {}, U.el('button', { type: 'button', onclick: () => geh(k, t) }, 'Zu diesen Koordinaten'))); l.hidden = false; } return; }
    if (t.length < 2) { weg(); return; }
    try {
      const r = (await U.json(`${CFG.api}/api/SearchServer?type=locations&origins=gazetteer,gg25,zipcode&limit=8&sr=4326&searchText=${encodeURIComponent(t)}`)).results || []; if (n !== nr) return;
      if (erst && r[0]) { treffer(r[0]); return; }
      l.replaceChildren(...(r.length ? r.map((x) => U.el('li', {}, U.el('button', { type: 'button', onclick: () => treffer(x) }, sauber(x.attrs.label)))) : [U.el('li', {}, U.el('span', {}, 'Nichts gefunden.'))])); l.hidden = false;
    } catch (e) { if (n === nr) { l.replaceChildren(U.el('li', {}, U.el('span', {}, 'Die Suche braucht Netz. Koordinaten gehen auch ohne.'))); l.hidden = false; } }
  };
  q.oninput = () => { clearTimeout(uhr); uhr = setTimeout(such, 250); }; U.$('#suche').onsubmit = (e) => { e.preventDefault(); clearTimeout(uhr); such(true); };
  addEventListener('pointerdown', (e) => { if (!e.target.closest('#suche')) weg(); }); q.onkeydown = (e) => { if (e.key === 'Escape') { weg(); e.stopPropagation(); } };
})();
U.$('#gps').onclick = () => Karte.standort((an) => U.$('#gps').setAttribute('aria-pressed', an));
// Gemeinsamer Hintergrunddienst der App-Seiten: die Seite startet danach auch ohne Netz
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
