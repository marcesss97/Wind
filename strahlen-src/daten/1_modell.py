# Eingaben und Reihenfolge: siehe README.md in diesem Ordner. Relativ zum Arbeitsordner aufrufen.
import os; [os.makedirs(d, exist_ok=True) for d in ("dl_dem", "model", "page")]
# Potenzialmodell Testgebiet, 25 m, LV95. Alle Gewichte = Startwerte (Expertenannahme), vor dem Vergleich mit Fundpunkten festgelegt.
import glob,os,math,io,re,numpy as np,pandas as pd,pyogrio,urllib.request,warnings
from PIL import Image
from rasterio.transform import from_origin
from rasterio.features import rasterize
from rasterio.warp import reproject,Resampling
from scipy import ndimage as nd
warnings.filterwarnings('ignore')
X0,X1,Y0,Y1,C=2655000,2690000,1146000,1170000,25
W,H=(X1-X0)//C,(Y1-Y0)//C; T=from_origin(X0,Y1,C,C)
# --- DEM (Mapterhorn, Terrarium, z12, 512 px)
from pyproj import Transformer
t=Transformer.from_crs(2056,3857,always_xy=True); R=20037508.342789244; z=12
xs,ys=zip(*[t.transform(x,y) for x in(X0,X1) for y in(Y0,Y1)]); s=2*R/2**z
x0,x1=[int((v+R)//s) for v in(min(xs),max(xs))]; y0,y1=[int((R-v)//s) for v in(max(ys),min(ys))]
M=np.zeros(((y1-y0+1)*512,(x1-x0+1)*512),'f4')
for ty in range(y0,y1+1):
  for tx in range(x0,x1+1):
    f=f'dl_dem/{z}_{tx}_{ty}.webp'
    if not os.path.exists(f): open(f,'wb').write(urllib.request.urlopen(urllib.request.Request(f'https://tiles.mapterhorn.com/{z}/{tx}/{ty}.webp',headers={'User-Agent':'Mozilla/5.0'})).read())
    a=np.asarray(Image.open(f).convert('RGB')).astype('f4'); M[(ty-y0)*512:(ty-y0+1)*512,(tx-x0)*512:(tx-x0+1)*512]=a[...,0]*256+a[...,1]+a[...,2]/256-32768
Z=np.zeros((H,W),'f4'); reproject(M,Z,src_transform=from_origin(x0*s-R,R-y0*s,s/512,s/512),src_crs=3857,dst_transform=T,dst_crs=2056,resampling=Resampling.average)
gy,gx=np.gradient(Z,C); slope=np.degrees(np.arctan(np.hypot(gx,gy)))
ras=lambda g,v=1,d=0,at=False: rasterize([(a,b) for a,b in zip(g,v if hasattr(v,'__len__') else [v]*len(g)) if a is not None and not a.is_empty],(H,W),fill=d,transform=T,all_touched=at,dtype='f4')
rd=lambda f,l: pyogrio.read_dataframe(f,layer=l)
fs=sorted(glob.glob('dl_geodaten/gc_*/GPKG/de/*.gpkg'))
B=pd.concat([rd(f,'Bedrock_PLG') for f in fs]); U=pd.concat([rd(f,'Unconsolidated_Deposits_PLG') for f in fs])
def cls(r):
  s=f"{r.LITSTRAT} {r.LITHO_MAIN}".lower(); 
  if r.LITHO_MAIN=='Gestein': return 'unbekannt'
  if any(k in s for k in['zentraler aare','südwestlicher aare','mittagflue','voralp','aplitische randfazies']): return 'aare-granit'
  if 'grimsel-granodiorit' in s: return 'grimsel-gd'
  if any(k in s for k in['rotondo','gamsboden','fibbia','tremola-granit','winterhorn','cacciola','prosa']): return 'gotthard-granit'
  if any(k in s for k in['aplit','gangartig','andesit']): return 'gang'
  if 'granit:' in s or s.endswith('granit'): return 'granit-uebrig'
  if 'amphibolit' in s or 'gabbro' in s or 'serpentin' in s: return 'amphibolit'
  if 'glimmer' in s or 'schiefer: chlorit' in s: return 'glimmerschiefer'
  if 'kalkig' in s and 'schiefer' in s: return 'buendnerschiefer'
  if 'gneis' in s or 'migmatit' in s: return 'orthogneis' if any(k in s for k in['streifengneis','augig','granitisch']) else 'gneis'
  if any(k in s for k in['kalkstein','dolomit','mergel','marmor','rauwacke']): return 'karbonat'
  return 'sediment'
B['c']=B.apply(cls,axis=1); N=sorted(B.c.unique()); code={c:i+1 for i,c in enumerate(N)}
Lc=ras(B.geometry,[code[c] for c in B.c]).astype(int)
#                 Quarz  Rosafluorit
WT={'aare-granit':(1,1),'grimsel-gd':(.95,.8),'gotthard-granit':(.85,.12),'granit-uebrig':(.8,.4),'gang':(.8,.5),'orthogneis':(.65,.15),'gneis':(.55,.12),'glimmerschiefer':(.5,.03),'buendnerschiefer':(.45,.03),'amphibolit':(.4,.05),'sediment':(.3,.05),'karbonat':(.2,.15),'unbekannt':(np.nan,np.nan)}
lut=lambda k: np.array([np.nan]+[WT[c][k] for c in N])[Lc]
hole=np.array([1]+[int(c=='unbekannt') for c in N])[Lc].astype(bool)
ix=nd.distance_transform_edt(hole,return_distances=False,return_indices=True)   # verdeckter Fels: nächstes kartiertes Gestein
fill=lambda a:a[ix[0],ix[1]]
LQ,LF=fill(lut(0)),fill(lut(1)); dh=nd.distance_transform_edt(hole)*C
ramp=lambda d,a,b: np.clip((b-d)/(b-a),0,1)
TB=pd.concat([rd(f,'Tectonic_Boundaries_L') for f in fs if 'Ulrichen' not in f]); fault=ras(TB[TB.KIND=='Bruch'].geometry,at=True)>0
F=ramp(nd.distance_transform_edt(~fault)*C,100,500)
yy=np.arange(H)[:,None]*np.ones(W); xx=np.arange(W)*np.ones((H,1)); no=(xx<W/2)&(yy>=H/2); F[no]=F[~no].mean()   # Blatt 1250 ohne Bruchdaten: neutral
grp={'aare-granit':1,'grimsel-gd':1,'gotthard-granit':1,'granit-uebrig':1,'gang':2,'orthogneis':3,'gneis':3,'glimmerschiefer':4,'buendnerschiefer':4,'amphibolit':5,'sediment':6,'karbonat':6,'unbekannt':0}
G=fill(np.array([0]+[grp[c] for c in N])[Lc]); ed=(nd.maximum_filter(G,3)!=nd.minimum_filter(G,3)); K=ramp(nd.distance_transform_edt(~ed)*C,50,300)
S=1-(1-F)*(1-K)   # Fuzzy-ODER; das Fuzzy-Gamma aus R5 wird 0, sobald F oder K = 0 ist
P={'quarz':LQ*(.3+.7*S),'fluorit':LF*(.3+.7*S)}; P['rauch']=P['quarz']*np.clip((Z-1800)/1100,0,1)
clip=lambda d:d[d.geometry.notna()&d.intersects(__import__('shapely').box(X0,Y0,X1,Y1))]
g={y:ras(clip(pyogrio.read_dataframe(p).to_crs(2056)).geometry)>0 for y,p in{1850:'dl_geodaten/sgi1850_r1992/SGI_1850.shp',1973:'dl_geodaten/sgi1973_r1976/SGI_1973.shp'}.items()}
g[2023]=ras(clip(pyogrio.read_dataframe('dl_geodaten/sgi2023/SGI_2023.gpkg',layer='SGI_2023_glaciers').to_crs(2056)).geometry)>0
soil=ras(U.geometry)>0; neu=hole&~soil&(g[1973]|g[1850])&~g[2023]   # eisfrei geworden, geologisch noch nicht kartiert: Gestein vom naechsten kartierten Fels
rock=~soil&~g[2023]&(~hole|neu)
Rk=rock*(.35+.65*np.clip((slope-15)/20,0,1)); E=np.where(g[1973]&~g[2023],1,np.where(g[1850]&~g[2023],.5,0))
V=Rk*(.75+.25*E)
np.savez_compressed('model/m.npz',Z=Z,slope=slope,L=Lc,LQ=LQ,LF=LF,F=F,K=K,S=S,rock=rock,E=E,V=V,g2023=g[2023],g1973=g[1973],g1850=g[1850],soil=soil,hole=hole,neu=neu,**{'P_'+k:v for k,v in P.items()})
print(N,'Z',Z.min(),Z.max(),'DEM-Test',Z[int((Y1-1164834)//C),int((2679746-X0)//C)])
a=W*H; print('Fels%',rock.mean()*100,'Locker%',soil.mean()*100,'verdeckt/unbek%',hole.mean()*100,'unbek davon unter Locker/Eis%',(hole&(soil|g[2023])).sum()/hole.sum()*100)
print('Gletscher km2',{k:round(v.sum()*C*C/1e6,1) for k,v in g.items()},'ausgeapert&Fels km2 seit1973',(g[1973]&rock).sum()*C*C/1e6)
