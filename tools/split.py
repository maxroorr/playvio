"""split.py OUT name=file=type=savename ... : writes 20 MB parts and list.json for the website downloads."""
import sys,os,json,hashlib
o=sys.argv[1];os.makedirs(o,exist_ok=True);L={}
for a in sys.argv[2:]:
    n,f,t,s=a.split('=');d=open(f,'rb').read();h=hashlib.sha256(d).hexdigest();P=[]
    for i in range(0,len(d),20<<20):
        k=f'{h[:10]}.{i//(20<<20):02d}.bin';open(f'{o}/{k}','wb').write(d[i:i+(20<<20)]);P.append({'name':k,'size':len(d[i:i+(20<<20)])})
    L[n]={'sha256':h,'type':t,'save':s,'parts':P}
json.dump(L,open(f'{o}/list.json','w'),indent=1)
