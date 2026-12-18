import re,json,hashlib,os,sys
H=os.path.dirname(os.path.abspath(__file__));O=os.path.join(os.path.dirname(H),'site');R=json.load(open(H+'/release.json'))
IC=json.load(open(H+'/icons.json'))
IC['win']='<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>';IC['android']=IC['phone']
def icon(m):
    k=m.group(1);return f'<svg class="i{" f" if k in("play",) else ""}" viewBox="0 0 24 24" aria-hidden="true">{IC[k]}</svg>'
for f in('index.html','privacy.html','404.html'):
    s=open(f'{H}/{f}').read();s=re.sub(r'@i:(\w+)@',icon,s)
    for k,v in R.items(): s=s.replace(f'@{k}@',v)
    assert not re.search(r'@[A-Z]+@',s),f;open(f'{O}/{f}','w').write(s)
