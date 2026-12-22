// Daten: Raster und Punkte aus strahlen-daten/, Abfrage je Stelle, Bewertung der Eignung. Kein DOM ausser Canvas zum Lesen der PNG.
const Daten = (() => {
  let D, R, stelle, eis, hang, rang = {};
  const bild = async (n) => {
    const b = await createImageBitmap(await (await U.eigen(n)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, b.width, b.height).data;
  };
  const start = async () => { [D, stelle, eis, hang] = await Promise.all([U.eigen('daten.json').then((r) => r.json()), bild('stelle.png'), bild('eis.png'), bild('hang.png')]); R = D.raster; return D; };
  const pix = ([lat, lon]) => { const n = 256 * 2 ** R.zoom, s = Math.sin(lat * Math.PI / 180); return [(lon + 180) / 360 * n - R.x, (.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - R.y]; };
  const wert = (i) => { const f = stelle[i * 4]; return f ? { gestein: f & 15, fels: !!(f & 16), neu: !!(f & 32), locker: !!(f & 64), hoehe: 600 + stelle[i * 4 + 1] * 12.5, neigung: stelle[i * 4 + 2] * 2, eis: eis[i * 4] } : null; };
  // Eignung = Gestein × Steilheit (nackter Fels) × Zuschlag eisfrei; Rauchquarz zusätzlich nach Höhe. 0 = keine Bewertung
  const punkte = (i, mineral) => {
    const f = stelle[i * 4]; if (!(f & 16)) return 0;
    const g = CFG.gestein[f & 15], z = 600 + stelle[i * 4 + 1] * 12.5, n = stelle[i * 4 + 2] * 2, e = eis[i * 4];
    let v = g[mineral === 'fluorit' ? 2 : 1] * (.35 + .65 * U.klemm((n - 15) / 20, 0, 1)) * (.75 + .25 * (e >= 3 && e < 6 ? 1 : e ? .5 : 0));
    if (mineral === 'rauch') v *= U.klemm((z - CFG.rauch[0]) / (CFG.rauch[1] - CFG.rauch[0]), 0, 1); return v;
  };
  const bewertung = (mineral) => {
    if (rang[mineral]) return rang[mineral];
    const v = new Float32Array(R.w * R.h), alle = []; for (let i = 0; i < v.length; i++) { v[i] = punkte(i, mineral); if (v[i] > 0) alle.push(v[i]); }
    return (rang = { [mineral]: { v, rang: Float32Array.from(alle).sort() } })[mineral];
  };
  // Farbbild (Canvas in Rastergrösse) für die Kartenebene
  const malen = (art, f) => {
    const c = document.createElement('canvas'); c.width = R.w; c.height = R.h; const g = c.getContext('2d'), im = g.createImageData(R.w, R.h), o = im.data;
    const passt = (i) => { const z = 600 + stelle[i * 4 + 1] * 12.5; return z >= f.h0 && z <= f.h1 && stelle[i * 4 + 2] * 2 <= f.steil && (!f.eis || (eis[i * 4] >= f.eis && eis[i * 4] < 6)); };
    if (art === 'eis') {
      const F = CFG.eis.map((x) => x && [1, 3, 5].map((k) => parseInt(x[1].slice(k, k + 2), 16)));
      for (let i = 0; i < R.w * R.h; i++) { const e = eis[i * 4]; if (!e) continue; if (e === 6) { o.set([120, 190, 235, 110], i * 4); continue; } if (passt(i)) { o.set(F[e], i * 4); o[i * 4 + 3] = 225; } }
    } else {
      const { v, rang: r } = bewertung(f.mineral), lim = r[Math.floor(r.length * (1 - f.beste / 100))] ?? 9, max = r[Math.floor(r.length * .995)] ?? 1, A = CFG.verlauf;
      for (let i = 0; i < v.length; i++) { if (!v[i] || v[i] < lim || !passt(i)) continue; const t = U.klemm((v[i] - lim) / ((max - lim) || 1), 0, 1) * 2, a = t < 1 ? 0 : 1; for (let k = 0; k < 3; k++) o[i * 4 + k] = A[a][k] + (A[a + 1][k] - A[a][k]) * (t - a); o[i * 4 + 3] = 215; }
    }
    g.putImageData(im, 0, 0); return c;
  };
  const an = (p, mineral) => {
    const [x, y] = pix(p).map(Math.floor); if (x < 0 || y < 0 || x >= R.w || y >= R.h) return null;
    const i = y * R.w + x, w = wert(i); if (!w) return null;
    const { v, rang: r } = bewertung(mineral); let lo = 0, hi = r.length; while (lo < hi) { const m = (lo + hi) >> 1; if (r[m] < v[i]) lo = m + 1; else hi = m; }
    const hb = Math.ceil(R.w / 2), j = (y >> 1) * hb + (x >> 1);
    return { ...w, prozent: v[i] > 0 ? Math.round(lo / r.length * 100) : null, richtung: hang[j * 4] * 5, gletscher: D.gletscher[eis[i * 4 + 1] + eis[i * 4 + 2] * 256 - 1] || null };
  };
  const schieferung = (p) => { let b = null, d = CFG.kluft.umkreisM; for (const s of D.schieferung) { const m = U.distanz(p, s); if (m < d) { d = m; b = { fa: s[2], fd: s[3], m }; } } return b; };
  return { start, malen, an, schieferung, get d() { return D; } };
})();
