# Rechnet Modell, Gletscher, Fundgebiete und Schieferung (LV95, 25 m) auf das Web-Mercator-Raster der App um.
# Aufruf im Arbeitsordner nach 1_modell.py und 2_gletscher.py:  python 3_raster.py <Zielordner strahlen-daten>
import sys, json, csv, re, numpy as np
from PIL import Image
from pyproj import Transformer
from scipy.ndimage import map_coordinates
OUT = sys.argv[1]; Z = 12; R = 20037508.342789244; PX = 2 * R / 2**Z / 256      # Weltpixel Zoom 12, rund 26 m im Gelände
X0, X1, Y0, Y1, C = 2655000, 2690000, 1146000, 1170000, 25
m = np.load('model/m.npz'); H, W = m['Z'].shape
fw = Transformer.from_crs(2056, 3857, always_xy=True); bk = Transformer.from_crs(3857, 2056, always_xy=True)
ll = Transformer.from_crs(2056, 4326, always_xy=True)
rand = [fw.transform(x, y) for x in np.linspace(X0, X1, 30) for y in (Y0, Y1)] + [fw.transform(x, y) for y in np.linspace(Y0, Y1, 30) for x in (X0, X1)]
mx, my = np.array(rand).T
px0, px1 = int((mx.min() + R) // PX), int((mx.max() + R) // PX) + 1; py0, py1 = int((R - my.max()) // PX), int((R - my.min()) // PX) + 1
w, h = px1 - px0, py1 - py0
gx, gy = np.meshgrid((px0 + np.arange(w) + .5) * PX - R, R - (py0 + np.arange(h) + .5) * PX)
E, N = bk.transform(gx, gy); c = (E - X0) / C - .5; r = (Y1 - N) / C - .5
drin = (E >= X0) & (E < X1) & (N > Y0) & (N <= Y1)
nah = lambda a: np.asarray(a)[np.clip(np.rint(r), 0, H - 1).astype(int), np.clip(np.rint(c), 0, W - 1).astype(int)]
lin = lambda a: map_coordinates(a.astype('f4'), [r, c], order=1, mode='nearest')
u8 = lambda a: np.clip(np.rint(a), 0, 255).astype('u1')
# stelle.png  R: Gestein 1–12 (verdeckt: nächstes kartiertes) + 16 Fels frei + 32 geologisch nicht kartiert + 64 Lockergestein, 0 = ausserhalb; G: (Höhe − 600)/12.5; B: Neigung/2
from scipy.ndimage import distance_transform_edt
ix = distance_transform_edt(m['hole'], return_distances=False, return_indices=True); Lf = m['L'][ix[0], ix[1]]
flag = nah(Lf) + 16 * nah(m['rock']) + 32 * nah(m['neu']) + 64 * nah(m['soil'])
Image.fromarray(np.dstack([u8(flag * drin), u8((lin(m['Z']) - 600) / 12.5) * drin, u8(lin(m['slope']) / 2) * drin])).save(f'{OUT}/stelle.png', optimize=True)
# eis.png  R: Zeitraum (0 nie Eis, 1–5 eisfrei geworden, 6 Eis 2023); G + 256·B: Gletscher (1-basiert, gletscher.json)
g = np.asarray(Image.open('page/g.png')); Image.fromarray(np.dstack([nah(g[..., i]) * drin for i in range(3)]).astype('u1')).save(f'{OUT}/eis.png', optimize=True)
# hang.png  Hangrichtung/5 (0 = N, im Uhrzeigersinn), halbe Auflösung
z = m['Z'].reshape(H // 2, 2, W // 2, 2).mean((1, 3)); dy, dx = np.gradient(z, 50); az = (np.degrees(np.arctan2(-dx, dy)) + 360) % 360
a = np.rint(az / 5).astype(int) % 72
Image.fromarray((a[np.clip((r[::2, ::2] / 2).astype(int), 0, H // 2 - 1), np.clip((c[::2, ::2] / 2).astype(int), 0, W // 2 - 1)] * drin[::2, ::2]).astype('u1')).save(f'{OUT}/hang.png', optimize=True)
P = lambda x, y: [round(v, 6) for v in ll.transform(x, y)[::-1]]
geo = json.load(open('page/gletscher.json')); gl = []
for q in geo['G']:
    b = q['b']; gl.append({'n': q['n'], 'a': q['a'], 'r73': q['r73'], 'r10': q['r10'], 'neu10': q['neu10'], 'teil': q['teil'], 'l': q['l'],
      'b': b and [P(X0 + b[0] * 50, Y1 - (b[3] + 1) * 50), P(X0 + (b[2] + 1) * 50, Y1 - b[1] * 50)]})
fu = []
for f in json.load(open('r6_funde.geojson'))['features']:   # archäologische Fundstellen bewusst nicht in die öffentliche Karte
    p = f['properties']
    if 'ARCHÄOLOG' in p['status']: continue
    lo, la = f['geometry']['coordinates'][:2]
    fu.append({'n': re.sub(r'\s*\(.*?\)', '', p['name']).split(' / ')[0][:60], 'p': [round(la, 5), round(lo, 5)], 'm': p['mineralien'], 'g': p['genauigkeit_m'], 'q': p['quelle_url'], 's': p['status']})
fo = [P(float(q['x']), float(q['y'])) + [round(float(q['AZIMUTH'])) % 360, round(float(q['DIP']))] for q in csv.DictReader(open('model/fol.csv'))]
D = {'raster': {'zoom': Z, 'x': px0, 'y': py0, 'w': w, 'h': h}, 'rand': [P(*q) for q in ((X0, Y1), (X1, Y1), (X1, Y0), (X0, Y0))], 'gletscher': gl, 'funde': fu, 'schieferung': fo}
json.dump(D, open(f'{OUT}/daten.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(w, h, 'Fels', ((flag * drin) & 16 > 0).mean(), 'Gletscher', len(gl), 'Funde', len(fu), 'Schieferung', len(fo))
