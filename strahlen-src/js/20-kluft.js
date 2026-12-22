// Kluft: erwartete Lage eines Kluftbands in einer Wand, aus Schieferung (Einfallsrichtung/Neigung) und Wand. Kein DOM.
// Regel: Kluft senkrecht zur Lineation. Alt = Lineation in Fallrichtung (flache Kluft), jung = streichparallel (senkrechte Kluft).
const Kluft = (() => {
  const RD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vek = (az, ab) => [Math.sin(az * RD) * Math.cos(ab * RD), Math.cos(az * RD) * Math.cos(ab * RD), -Math.sin(ab * RD)];
  const pol = (az, n) => [Math.sin(az * RD) * Math.sin(n * RD), Math.cos(az * RD) * Math.sin(n * RD), Math.cos(n * RD)];
  const ebene = (n) => { if (n[2] < 0) n = n.map((v) => -v); const l = Math.hypot(...n); return { az: (Math.atan2(n[0], n[1]) / RD + 360) % 360, dip: Math.acos(Math.min(1, n[2] / l)) / RD, n: n.map((v) => v / l) }; };
  const alt = (fa, fd) => ebene(vek(fa, fd)), jung = (fa) => ebene(vek(fa - 90, 0));
  // Winkel der Spur in der Wand, Blick von aussen: + steigt nach rechts; null = fast parallel zur Wand
  const spur = (p, wa, wn) => {
    const w = pol(wa, wn), t = kreuz(p.n, w); if (Math.hypot(...t) < .09) return null;
    const r = vek(wa - 90, 0); let auf = kreuz(w, r); if (auf[2] < 0) auf = auf.map((v) => -v);
    let a = Math.atan2(dot(t, auf), dot(t, r)) / RD; if (a > 90) a -= 180; if (a <= -90) a += 180; return a;
  };
  // Spur mit Streubereich: Kluft um CFG.kluft.streuung in alle Richtungen gekippt; null = jede Richtung möglich
  const faecher = (p, wa, wn) => {
    const s = spur(p, wa, wn); if (s == null) return null;
    const n = p.n, u = ebene(kreuz(n, Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0])).n, v = kreuz(n, u), c = Math.cos(CFG.kluft.streuung * RD), q = Math.sin(CFG.kluft.streuung * RD); let lo = 0, hi = 0;
    for (let i = 0; i < 48; i++) { const t = i * 7.5 * RD, a = spur(ebene(n.map((x, k) => x * c + (u[k] * Math.cos(t) + v[k] * Math.sin(t)) * q)), wa, wn); if (a == null) return null; let d = a - s; while (d > 90) d -= 180; while (d <= -90) d += 180; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return hi - lo > 110 ? null : { a: s, von: s + lo, bis: s + hi };
  };
  const rechne = ({ fa, fd, wa, wn }) => ({ alt: { k: alt(fa, fd), s: faecher(alt(fa, fd), wa, wn) }, jung: { k: jung(fa), s: faecher(jung(fa), wa, wn) }, schiefer: spur({ n: pol(fa, fd) }, wa, wn) });
  const lage = (s) => { if (!s) return 'fast parallel zur Wand, kein klares Band zu erwarten'; const b = Math.abs(s.a); return b < 10 ? 'fast waagrecht' : b > 80 ? 'fast senkrecht' : `nach ${s.a > 0 ? 'rechts' : 'links'} ansteigend, etwa ${Math.round(b / 5) * 5}°`; };
  const text = (k) => (k.dip < 2.5 ? 'liegt waagrecht' : k.dip > 87.5 ? 'steht senkrecht, quer zur Schieferung' : `fällt mit ${Math.round(k.dip)}° nach ${U.richtung(k.az)}`);
  return { rechne, lage, text };
})();
