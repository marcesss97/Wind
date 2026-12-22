# Eingaben und Reihenfolge: siehe README.md in diesem Ordner. Relativ zum Arbeitsordner aufrufen.
import numpy as np,pandas as pd,pyogrio,io,json,shapely,warnings;warnings.filterwarnings('ignore')
from rasterio.transform import from_origin
from rasterio.features import rasterize
from PIL import Image
X0,X1,Y0,Y1,C=2655000,2690000,1146000,1170000,25;H,W=960,1400;T=from_origin(X0,Y1,C,C);bx=shapely.box(X0,Y0,X1,Y1)
F={1850:'sgi1850_r1992/SGI_1850',1931:'sgi1931_r2022/SGI_1931',1973:'sgi1973_r1976/SGI_1973',2010:'sgi2010_r2010/SGI_2010',2016:'sgi2016_r2020/SGI_2016_glaciers',2023:'sgi2023_r2026/SGI_2023_glaciers'}
G={}
for y,p in F.items():
  d=pyogrio.read_dataframe(f'dl_geodaten/{p}.shp').to_crs(2056);d.geometry=shapely.make_valid(shapely.force_2d(d.geometry.values));G[y]=d;print(y,len(d),'CH km2',round(d.area.sum()/1e6))
L=np.zeros((H,W),'u1')
for i,y in enumerate(F): # spaeteste Aufnahme mit Eis: 1=1850 (bis 1931 frei) ... 5=2016 (bis 2023 frei) 6=2023 noch Eis
  a=G[y][G[y].intersects(bx)]; L[rasterize([(g,1) for g in a.geometry],(H,W),transform=T,dtype='u1')>0]=i+1
m=np.load('model/m.npz');rock=m['rock'];gran=m['LQ']>=.8;neu=m['neu']
U=G[1850];U=U[U.intersects(bx)].reset_index(drop=True)
nm=pd.concat([G[2023][['sgi-id','name','geometry']],G[2016][['sgi-id','name','geometry']]]).dropna(subset=['name'])
tree={y:G[y].sindex for y in F}; rows=[];ID=np.zeros((H,W),'u2')
t=open('dl_geodaten/lc26/lengthchange_2025_r2026.csv',encoding='utf-8').read().split('\n');k=[i for i,l in enumerate(t) if l.startswith('glacier name')][0]
lc=pd.read_csv(io.StringIO('\n'.join(t[k+3:])),header=None,names=['n','id','a','qa','b','qb','dl','h','o'],skip_blank_lines=True).dropna(subset=['dl']);lc['dl']=lc.dl.astype(float)
def summ(g):
  # Ueberlappende Messperioden: zeitlich laengste ueberlappungsfreie Kette (Toleranz 60 Tage)
  g=g.copy();g['A']=pd.to_datetime(g.a,errors='coerce');g['B']=pd.to_datetime(g.b,errors='coerce');g=g.dropna(subset=['A','B']).sort_values(['B','A']).reset_index(drop=True)
  A=g.A.values.astype('datetime64[D]').astype(int);B=g.B.values.astype('datetime64[D]').astype(int);n=len(g);best=[(0,0)]*(n+1);pr=[None]*(n+1)
  for i in range(1,n+1):
    j=int(np.searchsorted(B[:i-1],A[i-1]+60,side='right'));c=(best[j][0]+B[i-1]-A[i-1],best[j][1]+1)
    if c>best[i-1]: best[i]=c;pr[i]=j
    else: best[i]=best[i-1]
  k=[];i=n
  while i>0:
    if pr[i] is None:i-=1
    else:k.append(i-1);i=pr[i]
  weg=n-len(k);alt=round(g.dl.sum());rec=bool(set(range(n))-set(k)) and bool((g.B[list(set(range(n))-set(k))]>='2010').any());k=g.iloc[sorted(k)];r=k[k.a>='2010'];h=k.h.dropna()
  return pd.Series(dict(von=int(k.a.iloc[0][:4]),bis=int(k.b.iloc[-1][:4]),m=round(k.dl.sum()),m10=round(r.dl.sum()) if len(r) else None,v10=int(r.a.iloc[0][:4]) if len(r) else None,h=round(float(h.iloc[-1])) if len(h) else None,luecke=int(((k.A.values[1:]-k.B.values[:-1]).astype('timedelta64[D]').astype(int)>400).sum()),weg=weg,alt=alt,alt10=round(g[g.a>='2010'].dl.sum()) if len(r) else None))
S=lc.groupby(['n','id']).apply(summ).reset_index();print('Gletscher',len(S),'mit Luecken',(S.luecke>0).sum(),'bis>=2020',(S.bis>=2020).sum())
def ice(y,g):
  d=G[y].iloc[tree[y].query(g,predicate='intersects')];return shapely.area(shapely.intersection(d.geometry.values,g)).sum()/1e6
for i,u in U.iterrows():
  g=u.geometry
  if g.area<2e5: continue
  c=nm.iloc[nm.sindex.query(g,predicate='intersects')];a=shapely.area(shapely.intersection(c.geometry.values,g));
  n=c.name.iloc[a.argmax()] if len(a) and a.max()>5000 else None
  mk=rasterize([(g,1)],(H,W),transform=T,dtype='u1')>0;ID[mk]=len(rows)+1
  s=S[S.id==u.SGI];s=s.iloc[0] if len(s) else None
  ys,xs=np.where(mk); q=lambda lo:round((mk&rock&gran&(L>=lo)&(L<6)).sum()*C*C/1e4)
  rows.append(dict(n=n or f'ohne Namen ({u.SGI})',id=u.SGI,a=[round(ice(y,g),2) for y in F],r73=q(3),r10=q(4),neu10=round((mk&neu&gran&(L>=4)&(L<6)).sum()*C*C/1e4),alle73=round((mk&rock&(L>=3)&(L<6)).sum()*C*C/1e4),teil=bool(not g.within(bx)),b=[int(xs.min()//2),int(ys.min()//2),int(xs.max()//2),int(ys.max()//2)] if len(xs) else None,l=None if s is None else [s.von,s.bis,s.m,s.m10,s.v10,s.h,s.alt]))
print(len(rows),[(r['n'],r['a'],r['r73'],r['r10'],r['l']) for r in sorted(rows,key=lambda r:-r['r73'])[:16]])
Image.fromarray(np.dstack([L,(ID%256).astype('u1'),(ID//256).astype('u1')])).save('page/g.png',optimize=True)
clean=lambda o:{k:(None if v is None or (isinstance(v,float) and np.isnan(v)) else v.item() if hasattr(v,'item') else v) for k,v in o.items()}
R=[]
for r in rows: r['l']=r['l'] and [None if v is None or v!=v else int(v) for v in r['l']];R.append(r)
json.dump({'jahre':list(F),'G':R,'L':[clean(x) for x in S.to_dict('records')]},open('page/gletscher.json','w'),ensure_ascii=False)
print('Flaeche Ausschnitt km2 je Klasse',{i:round((L==i).sum()*C*C/1e6,1) for i in range(7)},'Granitfels frei seit 1973/2010 km2',[round((rock&gran&(L>=k)&(L<6)).sum()*C*C/1e6,1) for k in(3,4)])
print(S[S.bis>=2020].sort_values('m10').head(8).to_string());print(S.sort_values('m').head(6).to_string())
