'use strict';
/* PLAYVIO shared interface. `host` is supplied by the desktop preload or built here on Android. */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const tm=s=>{s=Math.max(0,Math.floor(s||0));const h=s/3600|0,m=(s/60|0)%60,x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`};
const mb=b=>!b?'':b>1073741824?(b/1073741824).toFixed(2)+' GB':b>1048576?Math.round(b/1048576)+' MB':Math.ceil(b/1024)+' KB';

const handlers={};const on=(k,f)=>{handlers[k]=f};
function emit(k,...a){const f=handlers[k];if(f)f(...a)}
let host=window.plxHost;
if(!host&&window.Android){
  let n=0;const wait={};
  window.__r=(id,ok,v)=>{const w=wait[id];delete wait[id];if(w)ok?w[0](v):w[1](new Error(v))};
  window.__e=(k,...a)=>emit(k,...a);
  host={call:(name,...args)=>new Promise((a,b)=>{const id=++n;wait[id]=[a,b];Android.post(id,name,JSON.stringify(args))})};
}
host.on&&host.on((k,...a)=>emit(k,...a));
const call=(n,...a)=>host.call(n,...a);
const cmd=(...a)=>call('cmd',a.map(x=>typeof x==='number'?String(x):x)).catch(()=>{});
const set=(p,v)=>call('set',p,v).catch(()=>{});

/* ---------- state ---------- */
const DEF={theme:'dusk',volume:100,step:10,resume:true,autonext:true,hw:true,hq:false,preview:true,priv:false,autoskip:false,bg:true,
  subSize:44,subPos:96,subColor:'#FFFFFF',subBack:false,subBold:false,alang:'',slang:'',sort:'new',eq:Array(10).fill(0),eqName:'Flat',eqOn:true,night:false,voice:false,bass:false,wide:false,repeat:'off',shuffle:false,visual:false};
let S={...DEF},H={},F=[],PL=[],ST=[],BM={},IN={},FOLD=[];
let env={platform:'windows',phone:false},LIB=[],byPath=new Map(),meta={};
let view='home',arg=null,limit=60,group='all',folderSel=null,showSel=null;
let screen='shell',drawer=null,locked=false,mini=false,winst={};
let cur=null,queue=[],qi=-1,P={},err=null,quietT,sleepAt=0,sleepEnd=false,sleepT,chan=null,ab={a:null,b:null},vs=null,looks='Natural',onRemote=null;
const P0=()=>({time:0,dur:0,pause:false,speed:1,vol:P.vol??S.volume,mute:false,tracks:[],chapters:[],cache:0,buffering:false,aid:'no',sid:'no',loaded:false});
P=P0();
const saveT={};
const save=(k,v)=>{clearTimeout(saveT[k]);saveT[k]=setTimeout(()=>call('save',k,v).catch(()=>{}),250)};
const saveS=()=>save('settings',S);

/* ---------- names ---------- */
const JUNK=/\b(2160p|1440p|1080p|720p|480p|4k|8k|uhd|hdr10?\+?|dv|bluray|blu-ray|bdrip|brrip|web-?dl|web-?rip|webrip|hdtv|dvdrip|x26[45]|h\.?26[45]|hevc|avc|aac|ac3|eac3|ddp?5\.1|dts(-hd)?|10bit|remux|proper|repack|esubs?|amzn|nf)\b/i;
const nice=new Map();
function nm(n){
  if(nice.has(n))return nice.get(n);
  let b=n.replace(/\.[a-z0-9]{2,5}$/i,''),r={title:b};
  const e=b.match(/^(.*?)[\s._-]*\bS(\d{1,2})[\s._-]?E(\d{1,3})\b/i)||b.match(/^(.*?)[\s._-]+(\d{1,2})x(\d{2,3})\b/);
  const cl=s=>s.replace(/[._]+/g,' ').replace(/\s*[\[(]\s*$/,'').replace(/\s{2,}/g,' ').replace(/[\s-]+$/,'').trim();
  if(e&&cl(e[1])){r.show=cl(e[1]);r.s=+e[2];r.e=+e[3];r.title=`${r.show} S${String(r.s).padStart(2,'0')} E${String(r.e).padStart(2,'0')}`}
  else{const j=b.search(JUNK);let y=b.match(/^(.+?)[\s._(\[]+((?:19|20)\d\d)(?=[\s._)\]]|$)/);
    if(y&&(j>0||!/\s/.test(b)&&/[._]/.test(b))&&!/^[-._]?\d\d[-._]\d\d/.test(b.slice(y[0].length)))r.title=`${cl(y[1])} (${y[2]})`;else if(j>3)r.title=cl(b.slice(0,j));else if(!/\s/.test(b))r.title=cl(b)||b}
  nice.set(n,r);return r}
const title=it=>it.title||(it.kind==='audio'&&meta[it.path]?.title)||nm(it.name||it.path.split(/[\\/]/).pop()).title;
const res=it=>{const m=meta[it.path]||it,w=m.w||0,h=m.h||0,x=Math.max(h,Math.round(w*9/16));return!x?'':x>=4300?'8K':x>=2100?'4K':x>=1400?'1440p':x>=1000?'1080p':x>=700?'720p':x+'p'};
const dur=it=>(meta[it.path]?.dur)||it.dur||H[it.path]?.d||0;
const sub=it=>it.kind==='audio'?[meta[it.path]?.artist||it.artist,meta[it.path]?.album||it.album].filter(Boolean).join(', ')||folder(it.dir):it.kind==='stream'?(it.group||'Stream'):[res(it),mb(it.size)].filter(Boolean).join(', ');
const folder=d=>(d||'').split(/[\\/]/).filter(Boolean).pop()||'';
const thumb=it=>it.logo||(it.kind==='stream'?'':env.thumb+encodeURIComponent(it.path)+'&m='+Math.round(it.mtime||0));
const nat=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
const sorted=a=>{a=[...a];return S.sort==='name'?a.sort((x,y)=>nat.compare(title(x),title(y))):S.sort==='size'?a.sort((x,y)=>(y.size||0)-(x.size||0)):S.sort==='long'?a.sort((x,y)=>dur(y)-dur(x)):a.sort((x,y)=>(y.mtime||0)-(x.mtime||0))};
let TT;const toast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(TT);TT=setTimeout(()=>t.classList.remove('on'),2400)};

/* ---------- library views ---------- */
const reg=new Map();let rid=0;const ref=it=>{const k='r'+(++rid);reg.set(k,it);return k};
const img=it=>{const u=thumb(it);return u?`<img loading="lazy" decoding="async" src="${esc(u)}" alt="">`:''};
const pct=it=>{const h=H[it.path];return h&&h.d?clamp(h.t/h.d*100,0,100):0};
const tile=(it,ctx='')=>`<div class="tile ${it.kind==='audio'?'sq':''}" tabindex="0" role="button" data-a="play" data-r="${ref(it)}" data-c="${ctx}"><div class="still">${ic(it.kind==='audio'?'music':it.kind==='stream'?'live':'video')}${img(it)}${dur(it)?`<span class="len">${tm(dur(it))}</span>`:''}${pct(it)>1?`<i class="prog" style="width:${pct(it)}%"></i>`:''}</div><button class="dots" data-a="more" aria-label="More Options" style="right:-4px">${ic('more')}</button><h3>${esc(title(it))}</h3><p>${esc(sub(it))}</p></div>`;
const row=(it,ctx='')=>`<div class="row ${cur&&cur.path===it.path?'on':''}" tabindex="0" role="button" data-a="play" data-r="${ref(it)}" data-c="${ctx}"><div class="still">${ic(it.kind==='audio'?'music':it.kind==='stream'?'live':'video')}${img(it)}</div><div><h3>${esc(title(it))}</h3><p>${esc(sub(it))}</p></div><time>${dur(it)?tm(dur(it)):''}</time><button class="dots" data-a="more" aria-label="More Options">${ic('more')}</button></div>`;
const none=(h,p,b='')=>`<div class="none"><h3>${h}</h3><p>${p}</p>${b}</div>`;
const addB=()=>env.phone?`<button class="b lamp" data-a="openfiles">${ic('open')}Open A File</button>`:`<button class="b lamp" data-a="addfolder">${ic('folder')}Add A Folder</button> <button class="b" data-a="openfiles">${ic('open')}Open A File</button>`;
const vids=()=>LIB.filter(i=>i.kind==='video'),auds=()=>LIB.filter(i=>i.kind==='audio');
const recent=()=>Object.entries(H).sort((a,b)=>b[1].at-a[1].at).map(([p,h])=>byPath.get(p)||(h.it?{...h.it,path:p}:null)).filter(Boolean);
let ctxLists={};
const list=(id,a)=>{ctxLists[id]=a;return a};

const V={
  home(){
    const r=recent(),cont=r.filter(i=>{const h=H[i.path];return i.kind!=='audio'&&h.d&&h.t>15&&h.t/h.d<.95});
    const seen=new Set(),fl=[...cont,...[...vids()].sort((a,b)=>b.mtime-a.mtime).filter(i=>i.size>3e5&&!meta[i.path]?.none),...(vids().length?[]:auds())].filter(i=>!seen.has(i.path)&&seen.add(i.path)).slice(0,11);
    flow=fl;fi=clamp(fi,0,Math.max(0,fl.length-1));
    const fresh=list('fresh',[...vids()].sort((a,b)=>b.mtime-a.mtime).slice(0,18)),mus=list('mus',[...auds()].sort((a,b)=>b.mtime-a.mtime).slice(0,14));
    let h=fl.length?`<section class="flow" aria-label="Pick Something To Play">${fl.map((i,n)=>`<div class="fc" data-n="${n}">${ic(i.kind==='audio'?'music':'video')}${img(i).replace('loading="lazy" ','')}<div class="cap">${esc(title(i))}<span>${esc([res(i),dur(i)?tm(dur(i)):''].filter(Boolean).join(', '))}</span></div></div>`).join('')}</section><div class="pick"></div>`
      :`<section class="hello"><div class="logo">${LOGO}</div><h1>Play Anything You Have</h1><p>${env.phone?'Open any video or song. It plays right away, without converting.':'Drop a video or song anywhere in this window, or add the folder where you keep them.'}</p><div class="bar">${addB()}</div></section>`;
    const c=list('cont',cont.slice(0,16));
    if(c.length>1)h+=`<h2>Continue Watching<button data-a="nav" data-v="history">See All</button></h2><div class="shelf">${c.map(i=>tile(i)).join('')}</div>`;
    if(fresh.length)h+=`<h2>New In Your Library<button data-a="nav" data-v="videos">See All</button></h2><div class="shelf">${fresh.map(i=>tile(i,'fresh')).join('')}</div>`;
    if(mus.length)h+=`<h2>Music<button data-a="nav" data-v="music">See All</button></h2><div class="shelf">${mus.map(i=>tile(i,'mus')).join('')}</div>`;
    return h},
  videos(){
    const all=vids();let a=all,head='Videos',back='';
    const shows={},dirs={};all.forEach(i=>{const n=nm(i.name);if(n.show)(shows[n.show]??=[]).push(i);(dirs[i.dir]??=[]).push(i)});
    if(!all.length)return`<h1>Videos</h1>`+none('No Videos Here Yet',env.phone?'Videos saved on this phone show up here once PLAYVIO is allowed to see them.':'Add a folder and PLAYVIO keeps it up to date from then on.',env.phone?`<button class="b lamp" data-a="perm">${ic('folder')}Allow Access</button>`:addB());
    if(group==='shows'&&showSel&&shows[showSel]){a=shows[showSel].sort((x,y)=>{const p=nm(x.name),q=nm(y.name);return p.s-q.s||p.e-q.e});head=esc(showSel);back='showback'}
    else if(group==='folders'&&folderSel&&dirs[folderSel]){a=dirs[folderSel].sort((x,y)=>nat.compare(x.name,y.name));head=esc(folder(folderSel));back='folderback'}
    else a=sorted(all);
    let h=`<h1>${head}</h1><div class="bar">${back?`<button class="b" data-a="${back}">${ic('left')}Back</button><button class="b lamp" data-a="playall" data-c="v">${ic('play','f')}Play All</button>`:[['all','All'],['shows','Shows'],['folders','Folders']].map(([k,n])=>`<button class="b ${group===k?'on':''}" data-a="group" data-v="${k}">${n}</button>`).join('')}<span class="sp"></span>${back?'':sortB()}${env.phone?'':`<button class="b" data-a="addfolder">${ic('plus')}Add Folder</button>`}</div>`;
    const cards=(o,k)=>Object.entries(o).sort((x,y)=>nat.compare(x[0],y[0])).map(([n,l])=>`<div class="tile" tabindex="0" role="button" data-a="${k}" data-v="${esc(n)}"><div class="still">${ic('folder')}${img(l[0])}<span class="len">${l.length}</span></div><h3>${esc(k==='openshow'?n:folder(n))}</h3><p>${l.length} ${k==='openshow'?'Episodes':'Videos'}</p></div>`).join('');
    if(group==='shows'&&!back)return h+(Object.keys(shows).length?`<div class="grid">${cards(shows,'openshow')}</div>`:none('No Shows Found','Files named like “Show S01E02” are collected here as a season, in order.'));
    if(group==='folders'&&!back)return h+`<div class="grid">${cards(dirs,'openfolder')}</div>`;
    list('v',a);return h+`<div class="grid">${a.slice(0,limit).map(i=>tile(i,'v')).join('')}</div>`},
  music(){
    const a=list('m',S.sort==='new'?sorted(auds()):sorted(auds()));
    if(!a.length)return`<h1>Music</h1>`+none('No Music Here Yet',env.phone?'Songs saved on this phone show up here once PLAYVIO is allowed to see them.':'Add your music folder to see every song with its cover.',env.phone?`<button class="b lamp" data-a="perm">${ic('folder')}Allow Access</button>`:addB());
    return`<h1>Music</h1><div class="bar"><button class="b lamp" data-a="playall" data-c="m">${ic('play','f')}Play All</button><button class="b" data-a="shufall" data-c="m">${ic('shuffle')}Shuffle</button><span class="sp"></span>${sortB()}</div><div class="rows">${a.slice(0,limit*2).map(i=>row(i,'m')).join('')}</div>`},
  streams(){
    if(chan){const q=(arg||'').toLowerCase(),a=list('ch',chan.items.filter(i=>!q||(i.title+' '+i.group).toLowerCase().includes(q)));
      return`<h1>${esc(chan.name)}</h1><div class="bar"><button class="b" data-a="chback">${ic('left')}Back</button><input class="t" id="chq" placeholder="Find A Channel" value="${esc(arg||'')}"><span class="sp"></span><span style="color:var(--dim)">${a.length} Channels</span></div><div class="rows">${a.slice(0,limit*2).map(i=>row(i,'ch')).join('')}</div>`}
    return`<h1>Streams</h1><div class="bar"><input class="t" id="url" style="flex:1 1 220px;max-width:560px" placeholder="Paste A Video, Radio Or M3U Playlist Link" inputmode="url"><button class="b lamp" data-a="openurl">${ic('play','f')}Play</button><button class="b" data-a="saveurl">${ic('plus')}Save</button><button class="b" data-a="m3ufile">${ic('open')}Open M3U File</button></div>`+(ST.length?`<div class="rows">${ST.map((s,i)=>`<div class="row" tabindex="0" role="button" data-a="stream" data-v="${i}"><div class="still">${ic(s.m3u?'list':'live')}</div><div><h3>${esc(s.name)}</h3><p>${esc(s.url)}</p></div><span></span><button class="dots" data-a="delstream" data-v="${i}" aria-label="Remove">${ic('trash')}</button></div>`).join('')}</div>`:none('Nothing Saved Yet','Direct links (MP4, MKV, M3U8, RTSP, radio) and IPTV playlists can be saved here for one-click playing.'))},
  lists(){
    if(arg!=null&&PL[arg]){const p=PL[arg],a=list('pl',p.items.map(x=>byPath.get(x.path)||x));return`<h1>${esc(p.name)}</h1><div class="bar"><button class="b" data-a="nav" data-v="lists">${ic('left')}Back</button><button class="b lamp" data-a="playall" data-c="pl">${ic('play','f')}Play All</button><button class="b" data-a="shufall" data-c="pl">${ic('shuffle')}Shuffle</button><span class="sp"></span><button class="b red" data-a="dellist">${ic('trash')}Delete Playlist</button></div>`+(a.length?`<div class="rows">${a.map(i=>row(i,'pl')).join('')}</div>`:none('This Playlist Is Empty','Use the dots on any video or song, then pick this playlist.'))}
    const f=list('fav',F.map(x=>byPath.get(x.path)||x));
    return`<h1>Playlists</h1><div class="bar"><button class="b lamp" data-a="newlist">${ic('plus')}New Playlist</button></div>`+(PL.length?`<div class="grid">${PL.map((p,i)=>`<div class="tile" tabindex="0" role="button" data-a="openlist" data-v="${i}"><div class="still">${ic('list')}${p.items[0]?img(p.items[0]):''}<span class="len">${p.items.length}</span></div><h3>${esc(p.name)}</h3><p>${p.items.length} Items</p></div>`).join('')}</div>`:'')+`<h2>Favourites</h2>`+(f.length?`<div class="rows">${f.map(i=>row(i,'fav')).join('')}</div>`:none('No Favourites Yet','Use the dots on any video or song and choose Add To Favourites.'))},
  history(){const a=list('hi',recent().slice(0,300));return`<h1>History</h1><div class="bar"><button class="b" data-a="nav" data-v="home">${ic('left')}Back</button><span class="sp"></span><button class="b red" data-a="clearhist">${ic('trash')}Clear History</button></div>`+(a.length?`<div class="rows">${a.map(i=>row(i,'')).join('')}</div>`:none('Nothing Played Yet','Everything you play is kept here, unless Private Session is on.'))},
  settings(){
    const sw=(k,t,d)=>`<div class="set"><div><b>${t}</b><span>${d}</span></div><button class="sw ${S[k]?'on':''}" role="switch" aria-checked="${!!S[k]}" aria-label="${t}" data-a="sw" data-v="${k}"></button></div>`;
    const sel=(k,t,d,o)=>`<div class="set"><div><b>${t}</b><span>${d}</span></div><select class="t" data-s="${k}" aria-label="${t}">${o.map(([v,n])=>`<option value="${v}" ${String(S[k])===String(v)?'selected':''}>${n}</option>`).join('')}</select></div>`;
    const L=[['','Automatic'],['eng,en','English'],['urd,ur','Urdu'],['hin,hi','Hindi'],['ara,ar','Arabic'],['pus,ps','Pashto'],['pan,pa','Punjabi'],['tur,tr','Turkish'],['kor,ko','Korean'],['jpn,ja','Japanese'],['spa,es','Spanish'],['fre,fra,fr','French']];
    return`<h1>Settings</h1><h2>Look</h2>${sel('theme','Theme','The player itself always stays dark.',[['dusk','Dusk (Dark Glass)'],['day','Day (Light Glass)'],['black','Midnight (Black)']])}
<h2>Playback</h2>${sw('resume','Resume Where You Stopped','Reopen a video at the same moment.')}${sw('autonext','Play The Next File','Go on to the next episode or song in the folder.')}${sw('autoskip','Skip Marked Intros Automatically','Jumps past intros you marked in Tools, for the whole folder.')}${sel('step','Skip Step','How far the arrow keys and buttons jump.',[[5,'5 Seconds'],[10,'10 Seconds'],[15,'15 Seconds'],[30,'30 Seconds']])}${sel('alang','Preferred Audio','Picked first when a file has several.',L)}${sel('slang','Preferred Subtitles','Picked first when a file has several.',L)}${env.phone?sw('bg','Keep Playing In The Background','Audio goes on when you leave the app or turn the screen off.'):sw('preview','Preview While Seeking','Shows the picture above the seek bar.')}
<h2>Picture Engine</h2>${sw('hw','Hardware Decoding','Uses the video chip, so 4K stays smooth and cool. Turn off only if a file looks broken.')}${sw('hq','High Quality Scaling','Sharper upscaling for small videos. Uses more graphics power.')}
<h2>Privacy</h2>${sw('priv','Private Session','Nothing you play is added to history while this is on.')}
${env.phone?'':`<h2>Library Folders<button data-a="addfolder">Add Folder</button></h2>${FOLD.map((f,i)=>`<div class="set"><div><b>${esc(folder(f))}</b><span>${esc(f)}</span></div><button class="ib" data-a="rmfolder" data-v="${i}" aria-label="Remove">${ic('trash')}</button></div>`).join('')}
<h2>Windows</h2><div class="set"><div><b>Make PLAYVIO The Default Player</b><span>Opens Windows Settings, where you choose it for each file type.</span></div><button class="b" data-a="defapp">Open</button></div><div class="set"><div><b>Phone Remote</b><span>Control this PC from any phone on the same Wi-Fi.</span></div><button class="b" data-a="remote">${ic('phone')}Show Code</button></div>
<h2>Keyboard</h2><div class="keys">${KEYS.map(([k,t])=>`<div>${t}<kbd>${k}</kbd></div>`).join('')}</div>`}
<h2>About</h2><div class="set"><div><b>PLAYVIO ${esc(env.version||'')}</b><span>By NEXORA LLC. Playback by mpv and FFmpeg (GPL). Typeface Outfit (OFL). Icons by Lucide (ISC).</span></div>${env.phone?'':`<button class="b" data-a="licences">Licences</button>`}</div><div class="set"><div><b>Privacy Policy</b><span>PLAYVIO collects nothing. Read the full policy on our website.</span></div><button class="b" data-a="policy">Open</button></div>`}
};
const KEYS=[['Space','Play Or Pause'],['← →','Skip Back Or Forward'],['Shift ← →','Skip One Minute'],['↑ ↓','Volume'],['M','Mute'],['F','Full Screen'],['N / P','Next Or Previous'],['[ ]','Slower Or Faster'],['=','Normal Speed'],['A','Set A-B Loop'],['S','Save Screenshot'],['V','Subtitles On Or Off'],['G / H','Subtitle Timing'],['B','Add Bookmark'],['I','File Details'],['Q','Queue'],['T','Mini Window'],[', .','Frame By Frame'],['0 to 9','Jump To 0% To 90%'],['Ctrl O','Open Files'],['Ctrl K','Search']];
const sortB=()=>`<select class="t" data-s="sort" aria-label="Sort">${[['new','Newest'],['name','Name'],['long','Longest'],['size','Largest']].map(([v,n])=>`<option value="${v}" ${S.sort===v?'selected':''}>${n}</option>`).join('')}</select>`;
const NAV=[['home','home','Home'],['videos','video','Videos'],['music','music','Music'],['streams','live','Streams'],['lists','list','Playlists']];
const wb=()=>env.phone?'':`<div class="wbtn"><button data-a="win" data-v="min" aria-label="Minimize">${ic('min')}</button><button data-a="win" data-v="max" aria-label="Maximize">${ic('max')}</button><button data-a="win" data-v="close" aria-label="Close">${ic('x')}</button></div>`;

function shell(){
  const a=$('#app');
  const gear=`<button class="ib" data-a="nav" data-v="settings" aria-label="Settings" title="Settings">${ic('gear')}</button>`;
  a.innerHTML=`<div class="shell"><div class="amb"></div><header class="top" data-drag>${LOGO}${env.phone?'':'<nav class="rail"></nav>'}<div class="tright"><button class="find" data-a="palette" aria-label="Search">${ic('search')}<span>Search</span><kbd>Ctrl K</kbd></button>${gear}${wb()}</div></header>${env.phone?'<nav class="rail"></nav>':''}<main tabindex="-1"></main><footer class="dock" hidden></footer></div><div class="pl" hidden></div>${env.phone?'':['n','s','e','w','ne','nw','se','sw'].map(d=>`<i class="rz z${d}" data-rz="${d}"></i>`).join('')}`;
  $('main').addEventListener('scroll',e=>{const m=e.target;if(m.scrollTop+m.clientHeight>m.scrollHeight-700){const n=view==='videos'?ctxLists.v?.length:view==='music'?(ctxLists.m?.length||0)/2:chan?(ctxLists.ch?.length||0)/2:0;if(limit<n){limit+=60;draw(true)}}},{passive:true});
}
function draw(keep){
  if(!$('main'))return;
  const m=$('main'),y=m.scrollTop;reg.clear();rid=0;
  $('.rail').innerHTML=NAV.map(([v,i,n])=>`<button class="${view===v||v==='home'&&view==='history'?'on':''}" data-a="nav" data-v="${v}" title="${n}">${ic(i)}<span>${n}</span></button>`).join('');
  m.innerHTML=V[view]();m.scrollTop=keep?y:0;cone();if(view!=='home'){const f=cur||recent()[0]||LIB[0];f&&amb(thumb(f))}dock()}
let drawT;const redraw=()=>{if(screen!=='shell'||$('main input:focus'))return;clearTimeout(drawT);drawT=setTimeout(()=>draw(true),350)};
let flow=[],fi=0,ambU='';
function amb(u){if(!u||u===ambU)return;ambU=u;const a=$('.amb');if(!a)return;const p=new Image;p.onload=()=>{if(ambU!==u)return;const n=document.createElement('i');n.style.backgroundImage=`url("${u.replace(/"/g,'%22')}")`;a.append(n);requestAnimationFrame(()=>requestAnimationFrame(()=>n.classList.add('on')));setTimeout(()=>{while(a.children.length>1)a.firstChild.remove()},900)};p.src=u}
/* posters turn around the middle one */
function cone(){const w=$('.flow');if(!w||!w.clientWidth||!flow.length)return;const cw=w.firstElementChild.offsetWidth;
  const N=flow.length;$$('.fc',w).forEach((c,n)=>{let d=n-fi;if(N>4){if(d>N/2)d-=N;if(d<-N/2)d+=N}const a=Math.abs(d),s=Math.sign(d);c.style.transform=`translateX(-50%) translateX(${d?s*(cw*.88+(a-1)*cw*.6):0}px) translateZ(${d?-120-a*70:0}px) rotateY(${d?-s*34:0}deg)`;c.style.zIndex=20-a;c.style.setProperty('--shade',Math.min(.6,a*.2));c.style.opacity=a>4?0:1;c.style.pointerEvents=a>4?'none':'';$('.cap',c).style.opacity=a?0:1});
  const i=flow[fi],t=pct(i)>1?H[i.path].t:0;$('.pick').innerHTML=`<button class="lens" data-a="play" data-r="${ref(i)}" data-c="" aria-label="Play">${ic('play','f')}</button><div class="go"><b>${esc(title(i))}</b>${t?`<div class="pg"><i style="width:${pct(i)}%"></i></div>`:`<span>${esc([sub(i),dur(i)?tm(dur(i)):''].filter(Boolean).join(', '))}</span>`}</div>${t?`<span>${tm(H[i.path].d-t)} Left</span>`:''}<button class="ib" data-a="turn" data-v="-1" aria-label="Previous">${ic('left')}</button><button class="ib" data-a="turn" data-v="1" aria-label="Next" style="transform:scaleX(-1)">${ic('left')}</button>`;amb(thumb(i))}
const turn=d=>{const N=flow.length,n=N>4?(fi+d+N)%N:clamp(fi+d,0,N-1);if(n!==fi){fi=n;cone()}};
(()=>{let x=null,y=0,moved=false,wt=0;document.addEventListener('pointerdown',e=>{if(e.target.closest('.flow')){x=e.clientX;y=e.clientY;moved=false}});
  document.addEventListener('pointermove',e=>{if(x==null)return;const d=e.clientX-x;if(Math.abs(d)>55&&Math.abs(d)>Math.abs(e.clientY-y)){turn(d<0?1:-1);x=e.clientX;moved=true}});
  for(const k of['pointerup','pointercancel'])document.addEventListener(k,()=>x=null);
  document.addEventListener('click',e=>{const c=e.target.closest('.fc');if(!c||moved)return;const n=+c.dataset.n;n===fi?play(flow[n]):(fi=n,cone())});
  document.addEventListener('wheel',e=>{if(!e.target.closest('.flow')||Math.abs(e.deltaX)<=Math.abs(e.deltaY)&&!e.shiftKey)return;const n=Date.now();if(n-wt>180){wt=n;turn((e.deltaX||e.deltaY)>0?1:-1)}},{passive:true})})();
addEventListener('resize',()=>{cone();if(screen==='player')tick()});
const nav=(v,a=null)=>{if(v!==view)limit=60;view=v;arg=a;if(v!=='streams')chan=null;if(screen!=='shell')show('shell');draw()};

function dock(){const d=$('.dock');if(!d)return;d.hidden=!cur;if(!cur)return;
  d.innerHTML=`<i class="prog" style="width:${P.dur?P.time/P.dur*100:0}%"></i><div class="still">${ic(cur.kind==='audio'?'music':'video')}${img(cur)}</div><div data-a="toplayer"><h3>${esc(title(cur))}</h3><p>${tm(P.time)}${P.dur?' / '+tm(P.dur):''}</p></div><div class="ctl">${env.phone?'':`<button class="ib" data-a="prev" aria-label="Previous">${ic('prev')}</button>`}<button class="ib" data-a="pp" aria-label="Play Or Pause">${ic(P.pause?'play':'pause','f')}</button><button class="ib" data-a="next" aria-label="Next">${ic('next')}</button><button class="ib" data-a="stop" aria-label="Stop">${ic('x')}</button></div>`;d.dataset.a='toplayer'}

/* ---------- playing ---------- */
async function playList(items,i=0,at){queue=items.slice();qi=i;if(S.shuffle&&items.length>1&&at===undefined){}await load(queue[qi],at)}
async function play(it,ctx){
  let l=ctx&&ctxLists[ctx]?.length?ctxLists[ctx]:null;
  if(!l&&it.kind!=='stream'&&it.dir){l=LIB.filter(x=>x.dir===it.dir&&x.kind===it.kind).sort((a,b)=>nat.compare(a.name,b.name));if(!l.some(x=>x.path===it.path)){l=await call('siblings',it.path).catch(()=>[]);l=l.filter(x=>x.kind===it.kind)}}
  if(!l||!l.length)l=[it];let i=l.findIndex(x=>x.path===it.path);if(i<0){l=[it];i=0}
  return playList(l,i)}
async function load(it,at){
  if(!it)return;keepPos();cur=it;err=null;const v=P.vol;P=P0();P.vol=v;ab={a:null,b:null};vs=null;S._warned=0;
  const h=H[it.path];let st=at??(S.resume&&it.kind!=='stream'&&h&&h.d&&h.t>10&&h.t/h.d<.95?h.t-2:0);
  show('player');
  set('ab-loop-a','no');set('ab-loop-b','no');set('speed',1);set('video-zoom',0);set('video-pan-x',0);set('video-pan-y',0);set('sub-delay',0);set('audio-delay',0);
  await set('lavfi-complex',it.kind==='audio'&&S.visual?VIZ:'');await set('aid','auto');await set('sid','auto');await set('vid','auto');
  await set('start',st>0?String(Math.floor(st)):'none');
  P.wanted=st;await cmd('loadfile',it.path,'replace');set('pause',false);
  if(it.kind!=='stream'&&S.preview&&!env.phone&&it.kind==='video')call('preload',it.path).catch(()=>{});
  np()}
function keepPos(){if(!cur||S.priv||cur.kind==='stream'&&!P.dur||!P.loaded)return;
  const{path,name,dir,size,mtime,kind,logo,group:g}=cur;H[path]={t:P.time,d:P.dur,at:Date.now(),it:{name,dir,size,mtime,kind,logo,group:g,title:cur.title}};
  const k=Object.keys(H);if(k.length>1200)k.sort((a,b)=>H[a].at-H[b].at).slice(0,200).forEach(x=>delete H[x]);save('history',H)}
let npT=0;const np=()=>{npT=Date.now();call('now',cur?{title:title(cur),sub:sub(cur),path:cur.path,audio:cur.kind==='audio',time:P.time,dur:P.dur,pause:P.pause,w:P.w||0,h:P.h||0}:null).catch(()=>{})};
function step(d,auto){
  if(!queue.length)return;
  if(auto&&S.repeat==='one'){cmd('seek',0,'absolute');set('pause',false);return}
  if(S.shuffle&&queue.length>2){let n;do n=Math.random()*queue.length|0;while(n===qi);qi=n}
  else{let n=qi+d;if(n>=queue.length){if(S.repeat==='all')n=0;else{if(!auto)toast('That Was The Last One');return}}if(n<0)n=0;qi=n}
  load(queue[qi],auto?undefined:undefined)}
function stop(){keepPos();cmd('stop');cur=null;queue=[];P=P0();np();if(winst.full)call('win','full');if(mini)call('win','mini');show('shell');draw(true)}
function ended(){
  const c=cur;if(!c)return;P.time=P.dur;if(!S.priv&&H[c.path]){H[c.path].t=0;H[c.path].at=Date.now();save('history',H)}
  if(sleepEnd){sleepEnd=false;toast('Sleep Timer Finished');return}
  if(S.repeat==='one'||S.autonext)step(1,true)}

on('prop',(k,v)=>{
  if(typeof v==='string'&&(k==='track-list'||k==='chapter-list'))try{v=JSON.parse(v)}catch{v=[]}
  switch(k){
    case'time-pos':if(v==null||!cur)return;P.time=v;tickS();break;
    case'duration':P.dur=v||0;tickS();np();break;
    case'pause':P.pause=!!v;icons();if(screen==='shell')dock();else poke();np();break;
    case'volume':P.vol=Math.round(v);const r=$('.vol');if(r&&!r.matches(':active'))rng(r,P.vol);break;
    case'mute':P.mute=!!v;icons();break;
    case'speed':P.speed=v;const s=$('.spd');if(s)s.textContent=+v.toFixed(2)+'x';break;
    case'track-list':P.tracks=v||[];if(drawer&&'sub audio'.includes(drawer.tab))body();break;
    case'chapter-list':P.chapters=v||[];marks();break;
    case'aid':P.aid=v;if(drawer?.tab==='audio')body();break;case'sid':P.sid=v;if(drawer?.tab==='sub')body();break;
    case'demuxer-cache-time':P.cache=v||0;break;
    case'paused-for-cache':P.buffering=!!v;spin();break;
    case'video-params/w':case'width':P.w=v;break;case'height':P.h=v;if(v)np();break;
    case'eof-reached':if(v===true&&P.loaded)ended();break;
  }});
on('loaded',()=>{P.loaded=true;if(err){err=null;if(screen==='player')player()}P.wanted=0;set('start','none');afx();spin();icons();marks();keepPos();np();if(screen==='player'&&!$('.pl .hud'))player()});
on('failed',m=>{if(!cur)return;err=m||'This file could not be opened.';P.loaded=false;if(screen==='player')player();else toast('Could Not Play '+title(cur))});
on('meta',(p,m)=>{meta[p]={...meta[p],...m};redraw()});
on('lib',l=>{setLib(l);redraw()});
on('open',l=>{if(l.length)openItems(l)});
on('win',w=>{const m=mini;winst=w;mini=!!w.mini;document.documentElement.classList.toggle('mini',mini);const b=$('[data-a=full]');if(b)b.innerHTML=ic(w.full?'exitfull':'full')});
on('cmd',(c,v)=>({pp:()=>pp(),play:()=>set('pause',false),pause:()=>set('pause',true),next:()=>step(1),prev:()=>prev(),stop,seek:()=>cmd('seek',v,'relative'),seekto:()=>cmd('seek',v,'absolute'),vol:()=>setVol(P.vol+v),mute:()=>set('mute',!P.mute),full:()=>call('win','full'),sub:()=>subToggle(),item:()=>{const l=onRemote||[];l[v]&&play(l[v])}}[c]||(()=>{}))());
on('remotestate',()=>{onRemote=[...recent().slice(0,10),...sorted(vids()).slice(0,40)];return call('remotestate',{title:cur?title(cur):'',time:P.time,dur:P.dur,pause:P.pause,vol:P.vol,list:onRemote.map(title)})});
on('pip',v=>{document.body.classList.toggle('pip',v);const p=$('.pl');if(p)$('.hud',p)&&($('.hud',p).hidden=v);if(v)closeDr()});
on('insets',(t,b,l,r)=>{const s=document.documentElement.style;s.setProperty('--st',t+'px');s.setProperty('--sb',b+'px');s.setProperty('--sl',l+'px');s.setProperty('--sr',r+'px');cone()});
on('back',()=>{if($('.ov'))return closeOv();if(locked)return toast('Screen Is Locked');if(drawer)return closeDr();if(screen==='player')return leave();if(chan){chan=null;arg=null;return draw()}if(folderSel||showSel){folderSel=showSel=null;return draw()}if(view!=='home')return nav('home');call('exit')});
on('toast',toast);
on('clip',(ok,p)=>toast(ok?'Clip Saved: '+folder(p):'The Clip Could Not Be Saved'));
on('granted',()=>call('library').then(l=>{setLib(l);draw()}));
on('granted2',()=>call('library').then(l=>{if(l.length!==LIB.length){setLib(l);redraw()}}).catch(()=>{}));
const setLib=l=>{LIB=l;byPath=new Map(l.map(i=>[i.path,i]))};
async function openItems(l){const subs=l.filter(i=>i.kind==='sub'),m3=l.filter(i=>i.kind==='m3u'),a=l.filter(i=>i.kind!=='sub'&&i.kind!=='m3u');
  if(a.length)await(a.length===1?play(a[0]):playList(a));
  if(subs.length&&cur)for(const s of subs)cmd('sub-add',s.path,'select'),toast('Subtitles Added');
  if(m3.length){const t=await call('readText',m3[0].path);openM3U(m3[0].name,t)}}

/* ---------- player screen ---------- */
function show(s){screen=s;$('.shell').hidden=s!=='shell';$('.pl').hidden=s!=='player';cone();call('screen',s).catch(()=>{});if(s==='player')player();else{drawer=null;locked=false}}
function leave(){if(winst.full)call('win','full');if(mini)call('win','mini');if(env.phone)call('orient','auto');show('shell');draw(true);if(err)stop()}
const lens=()=>`<button class="lens" data-a="pp" aria-label="Play Or Pause">${ic('pause','f')}</button>`;
function player(){
  if(!cur)return;const p=$('.pl'),au=cur.kind==='audio',T=env.phone;p.classList.remove('quiet');
  const B=(a,i,n,c='')=>`<button class="ib ${c}" data-a="${a}" aria-label="${n}" title="${n}">${ic(i)}</button>`,D=(t,i,n)=>`<button class="ib" data-a="tab" data-v="${t}" aria-label="${n}" title="${n}">${ic(i)}</button>`;
  p.innerHTML=(au&&!S.visual?`<div class="hear"><div class="bd" style="background-image:url('${esc(thumb(cur)).replace(/'/g,'%27')}')"></div><div class="art">${ic('music')}<img src="${esc(thumb(cur))}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:4px"></div><div class="wd"><h1>${esc(title(cur))}</h1><p>${esc(sub(cur))}</p></div></div>`:'')+
  `<div class="tap l">- ${S.step}s</div><div class="tap r">+ ${S.step}s</div><div class="load" hidden></div>${err?`<div class="err"><h3>This File Will Not Play</h3><p>${esc(err)}</p><div class="chips">${queue.length>1?`<button class="b lamp" data-a="next">Play Next</button>`:''}<button class="b" data-a="stop">Back To Library</button></div></div>`:''}
  <div class="hud"><div class="ptop" data-drag>${B('leave','left','Back To Library')}<div class="ti"><h3>${esc(title(cur))}</h3><p>${esc([queue.length>1?`${qi+1} Of ${queue.length}`:'',sub(cur)].filter(Boolean).join(', '))}</p></div>${T?(au?'':B('pip','mini','Pop-Up Player')+B('rot','rotate','Rotate Screen'))+D('queue','list','Queue'):wb()}</div>
  ${T?`<div class="big">${B('prev','prev','Previous')}${lens()}${B('next','next','Next')}</div>`:''}
  <div class="pbot" ${err?'hidden':''}><div class="seek"><i class="tr"></i><i class="bf"></i><i class="ab" hidden></i><i class="bm"></i><span class="mk"></span><i class="hd"></i><div class="hv" hidden></div></div>
  <div class="ctl">${T?`<div class="clock"></div><span class="sp"></span>${au?'':B('lock','lock','Lock Screen')}`:`${lens()}${B('prev','prev','Previous')}${B('next','next','Next')}${B('mute','vol','Mute','mt')}<input type="range" class="vol" min="0" max="130" aria-label="Volume"><div class="clock"></div><span class="sp"></span>`}<button class="ib spd" data-a="tab" data-v="tools" title="Speed And Tools">${+P.speed.toFixed(2)}x</button>${au?(T?'':B('visual','viz','Visualizer')):D('sub','sub','Subtitles')}${D('audio','audio','Sound')}${au?(T?B('visual','viz','Visualizer'):''):D('pic','pic','Picture')}${T?D('tools','more','More Tools'):D('queue','list','Queue')+D('tools','tools','Tools')+B('mini','mini','Mini Window')+`<button class="ib x" data-a="full" aria-label="Full Screen" title="Full Screen">${ic(winst.full?'exitfull':'full')}</button>`}</div></div></div>
  <div class="osd"></div>`;
  drawer=null;const v=$('.vol');if(v)rng(v,P.vol);icons();marks();tick();spin();poke();seekBind()}
function icons(){$$('.pl [data-a=pp]').forEach(b=>b.innerHTML=ic(P.pause?'play':'pause','f'));const m=$('.mt');if(m)m.innerHTML=ic(P.mute||!P.vol?'mute':'vol')}
const spin=()=>{const l=$('.load');if(l)l.hidden=!!err||!(P.buffering||!P.loaded)};
let tkT=0;function tickS(){const n=performance.now();if(n-tkT<90)return;tkT=n;tick()}
let lastKeep=0,dockT=0,drag=null;
function tick(){
  if(!cur)return;const n=Date.now();
  if(n-lastKeep>5000&&P.loaded&&!P.pause){lastKeep=n;keepPos()}if(n-npT>1000&&env.phone)np();
  intro();
  if(screen==='shell'){if(n-dockT>900){dockT=n;const d=$('.dock');if(d&&!d.hidden){$('.prog',d).style.width=(P.dur?P.time/P.dur*100:0)+'%';$('p',d).textContent=tm(P.time)+(P.dur?' / '+tm(P.dur):'')}}return}
  const bm=$('.bm');if(!bm)return;const f=P.dur?(drag??P.time)/P.dur*100:0;bm.style.width=f+'%';$('.hd').style.left=f+'%';
  $('.bf').style.width=(P.dur?clamp(P.cache/P.dur*100,0,100):0)+'%';$('.clock').innerHTML=P.dur?`${tm(drag??P.time)} <i>/ ${tm(P.dur)}</i>`:tm(P.time);
  if(sleepAt&&n>sleepAt){sleepAt=0;set('pause',true);toast('Sleep Timer Finished')}}
setInterval(()=>{if(sleepAt&&Date.now()>sleepAt){sleepAt=0;set('pause',true);toast('Sleep Timer Finished')}},1000);
function marks(){const m=$('.mk');if(!m)return;const d=P.dur;if(!d){m.innerHTML='';return setTimeout(()=>P.dur&&marks(),400)}
  m.innerHTML=P.chapters.filter(c=>c.time>1).map(c=>`<i class="ch" style="left:${c.time/d*100}%"></i>`).join('')+(BM[cur.path]||[]).map(b=>`<i class="bk" style="left:${b.t/d*100}%"></i>`).join('');
  const a=$('.ab');a.hidden=ab.a==null;if(ab.a!=null){a.style.left=ab.a/d*100+'%';a.style.width=((ab.b??ab.a)-ab.a)/d*100+'%'}}
function osd(t,p){const o=$('.osd');if(!o)return;o.innerHTML=esc(t)+(p==null?'':`<em style="--p:${p}%"></em>`);o.classList.add('on');clearTimeout(o._t);o._t=setTimeout(()=>o.classList.remove('on'),900)}
let lift=false;const raise=v=>{if(v===lift||cur?.kind==='audio')return;lift=v;set('sub-pos',v?Math.min(S.subPos,env.phone?72:78):S.subPos)};
function poke(){const p=$('.pl');if(!p)return;p.classList.remove('quiet');raise(true);clearTimeout(quietT);if(env.phone)call('bars',true).catch(()=>{});
  quietT=setTimeout(()=>{if(!P.pause&&!drawer&&drag==null&&!err&&!$('.ov')&&(cur?.kind!=='audio'||S.visual||winst.full)){p.classList.add('quiet');raise(false);if(env.phone)call('bars',false).catch(()=>{})}},2800)}
let pvN=0,pvBusy=false,pvNext=null;
async function pv(t,el){if(env.phone||!S.preview||cur.kind!=='video')return;if(pvBusy){pvNext=[t,el];return}pvBusy=true;try{const u=await call('preview',cur.path,t);if(u&&!el.hidden){let i=$('img',el);if(!i){i=new Image;el.prepend(i)}i.src=u}}catch{}pvBusy=false;if(pvNext){const x=pvNext;pvNext=null;pv(...x)}}
function seekBind(){const s=$('.seek'),hv=$('.hv',s);const at=e=>{const r=s.getBoundingClientRect();return clamp((e.clientX-r.left)/r.width,0,1)*P.dur};
  const hover=e=>{if(!P.dur)return;const t=at(e),r=s.getBoundingClientRect();hv.hidden=false;hv.style.left=clamp(e.clientX-r.left,S.preview&&!env.phone&&cur.kind==='video'?100:30,r.width-(S.preview&&!env.phone?100:30))+'px';let l=$('span',hv);if(!l){l=document.createElement('span');hv.append(l)}const c=P.chapters.filter(c=>c.time<=t).pop();l.textContent=tm(t)+(c&&c.title?'  '+c.title:'');pv(t,hv)};
  let lt=0;s.addEventListener('pointerdown',e=>{if(!P.dur)return;s.setPointerCapture(e.pointerId);drag=at(e);tick();hover(e);e.stopPropagation()});
  s.addEventListener('pointermove',e=>{hover(e);if(drag!=null){drag=at(e);tick();poke();const n=Date.now();if(n-lt>140){lt=n;cmd('seek',drag,'absolute+keyframes')}}});
  const up=e=>{if(drag!=null){cmd('seek',drag,'absolute+exact');P.time=drag;drag=null}if(env.phone)hv.hidden=true};s.addEventListener('pointerup',up);s.addEventListener('pointercancel',up);s.addEventListener('pointerleave',()=>{if(drag==null){hv.hidden=true;pvNext=null}})}

/* ---------- actions on playback ---------- */
const rng=(r,v)=>{r.value=v;r.style.setProperty('--p',(r.value-r.min)/(r.max-r.min)*100+'%')};
const pp=()=>{if(!cur)return;if(P.dur&&P.time>=P.dur-.3&&P.pause){cmd('seek',0,'absolute')}set('pause',!P.pause)};
const prev=()=>P.time>5||qi<1?cmd('seek',0,'absolute'):step(-1);
function setVol(v,q){v=clamp(Math.round(v),0,200);P.vol=v;if(P.mute)set('mute',false);set('volume',v);S.volume=Math.min(v,130);saveS();const r=$('.vol');if(r)rng(r,v);icons();if(!q)osd('Volume '+v+'%',v/2)}
const setSpeed=v=>{v=clamp(+v.toFixed(2),.25,4);set('speed',v);osd('Speed '+v+'x')};
const jump=d=>{cmd('seek',d,'relative+exact');osd((d>0?'+ ':'- ')+(Math.abs(d)>=60?Math.abs(d)/60+' Min':Math.abs(d)+' Sec'))};
const subToggle=()=>{const o=P.tracks.filter(t=>t.type==='sub');if(!o.length)return osd('No Subtitles In This File');const c=o.some(t=>t.selected);set('sid',c?'no':o[0].id);osd(c?'Subtitles Off':'Subtitles On')};
function abSet(){if(ab.a==null){ab.a=P.time;osd('Loop Starts At '+tm(ab.a))}else if(ab.b==null&&P.time>ab.a+.2){ab.b=P.time;set('ab-loop-a',ab.a);set('ab-loop-b',ab.b);osd('Looping '+tm(ab.a)+' To '+tm(ab.b))}else abClear();marks();if(drawer?.tab==='tools')body()}
function abClear(){ab={a:null,b:null};set('ab-loop-a','no');set('ab-loop-b','no');osd('Loop Off');marks();if(drawer?.tab==='tools')body()}
async function shot(){try{const p=await call('shot');osd('Screenshot Saved');toast('Saved To '+p)}catch{toast('No Picture To Save Yet')}}
function bookmark(){(BM[cur.path]??=[]).push({t:P.time});BM[cur.path].sort((a,b)=>a.t-b.t);save('bookmarks',BM);osd('Bookmark At '+tm(P.time));marks();if(drawer?.tab==='tools')body()}
const inKey=()=>cur?.dir||'';
function intro(){const n=IN[inKey()];const p=$('.pl');if(!p||screen!=='player')return;let b=$('.skip');const inn=n&&n.a!=null&&n.b>n.a&&P.time>=n.a&&P.time<n.b-1&&queue.length>0&&P.loaded;
  if(inn&&S.autoskip&&cur._sk!==P.seq){cur._sk=P.seq;P.seq=(P.seq||0)+1;cmd('seek',n.b,'absolute');osd('Intro Skipped');return}
  if(inn&&!b){b=document.createElement('button');b.className='b lamp skip';b.dataset.a='skipintro';b.innerHTML='Skip Intro'+ic('next');p.append(b)}else if(!inn&&b)b.remove()}
const BANDS=[31,62,125,250,500,1000,2000,4000,8000,16000],PRE={Flat:[0,0,0,0,0,0,0,0,0,0],Cinema:[5,4,2,0,-1,0,2,3,3,2],Music:[4,3,1,0,-1,0,1,2,3,4],'Deep Bass':[8,7,5,2,0,0,0,0,0,0],Speech:[-5,-4,-2,0,3,5,5,3,0,-2],Headphones:[3,4,2,-1,-1,1,2,3,4,4],Late:[-4,-3,0,1,2,2,2,1,0,-1]};
function afx(){const f=[];const g=S.eqOn?S.eq:[];const mx=Math.max(0,...g);if(g.some(x=>x)){if(mx>0)f.push(`volume=-${(mx*.6).toFixed(1)}dB`);g.forEach((x,i)=>x&&f.push(`equalizer=f=${BANDS[i]}:t=o:w=1:g=${x}`))}
  if(S.bass)f.push('bass=g=6:f=90');if(S.voice)f.push('highpass=f=90','equalizer=f=2600:t=o:w=1.6:g=5');if(S.wide)f.push('extrastereo=m=1.6:c=0');if(S.night)f.push('acompressor=threshold=0.06:ratio=5:attack=10:release=250:makeup=3','alimiter=limit=0.9');
  set('af',f.length?`lavfi=[${f.join(',')}]`:'')}
const LOOK={Natural:[0,0,0,0,[]],Vivid:[2,12,26,0,[]],Cinema:[-3,10,-6,-4,[]],Bright:[10,6,6,14,[]],'Clear Detail':[0,4,4,0,['sharp']],'Night Comfort':[-6,-2,-6,0,['warm']],'Silver Screen':[0,10,0,0,['mono']]};
let mirror=false,sharp=false,geo={aspect:'-1',fill:0,zoom:0,rot:0,deint:false};
let PV={brightness:0,contrast:0,saturation:0,gamma:0,hue:0};
function shaders(){const l=[...(LOOK[looks]?.[4]||[])];if(sharp&&!l.includes('sharp'))l.push('sharp');if(mirror)l.push('mirror');call('shaders',l).catch(()=>{})}
function look(n){looks=n;const[b,c,s,g]=LOOK[n];PV={brightness:b,contrast:c,saturation:s,gamma:g,hue:0};for(const k in PV)set(k,PV[k]);shaders();body()}
const VIZ="[aid1]asplit[ao][a];[a]showcqt=s=1280x720:fps=30:axis=0:bar_g=3:sono_g=4:bar_v=14:sono_h=180:cscheme=1|0.55|0.1|1|0.85|0.5[vo]";
function visual(v){S.visual=v;saveS();if(cur)load(cur,P.time)}
function setSleep(m){sleepEnd=m==='end';sleepAt=m==='end'||!m?0:Date.now()+m*6e4;toast(m==='end'?'Stops After This One':m?'Stops In '+m+' Minutes':'Sleep Timer Off');body()}
function subStyle(){set('sub-font-size',S.subSize);set('sub-pos',S.subPos);set('sub-color',S.subColor);set('sub-bold',S.subBold);set('sub-border-size',S.subBack?0:2.6);set('sub-back-color',S.subBack?'#B0041419':'#00000000');if(S.subBack)set('sub-border-style','background-box');else set('sub-border-style','outline-and-shadow')}

/* ---------- drawer ---------- */
const TABS=[['sub','sub','Subtitles'],['audio','audio','Sound'],['pic','pic','Picture'],['tools','tools','Tools'],['queue','list','Queue'],['info','info','Details']];
function openDr(tab){if(!cur)return;if(drawer?.tab===tab)return closeDr();drawer={tab};let d=$('.dr');if(!d){d=document.createElement('aside');d.className='dr';$('.pl').append(d)}
  d.innerHTML=`<div class="tabs">${TABS.filter(t=>cur.kind!=='audio'||!'sub pic'.includes(t[0])).map(([k,i,n])=>`<button class="ib ${k===tab?'on':''}" data-a="tab" data-v="${k}" aria-label="${n}" title="${n}">${ic(i)}</button>`).join('')}<button class="ib" data-a="closedr" aria-label="Close">${ic('x')}</button></div><div class="body"></div>`;body();poke()}
const closeDr=()=>{drawer=null;clearInterval(infoT);$('.dr')?.remove();poke()};
let infoT;
const sl=(k,n,v,a,b,st,u='')=>`<div class="sl"><span>${n}</span><output>${v}${u}</output><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${b}" step="${st}" value="${v}" style="--p:${(v-a)/(b-a)*100}%" aria-label="${n}"></div>`;
const tg=(a,n,o,d='')=>`<button class="opt" data-a="${a}"><span>${n}${d?`<br><em>${d}</em>`:''}</span><i class="sw ${o?'on':''}"></i></button>`;
const lang=t=>{let l=t.lang;try{l=l&&l!=='und'?new Intl.DisplayNames(['en'],{type:'language'}).of(l.length>3?l.slice(0,2):l):''}catch{}return[l,t.title].filter(Boolean).join(' - ')||(t.external?folder(t['external-filename']||'Added File'):'Track '+t.id)};
const chips=(a,o,c)=>`<div class="chips">${o.map(([v,n])=>`<button class="b ${String(v)===String(c)?'on':''}" data-a="${a}" data-v="${esc(v)}">${n}</button>`).join('')}</div>`;
function body(){const e=$('.dr .body');if(!e||!drawer)return;clearInterval(infoT);const y=e.scrollTop,t=drawer.tab,tr=k=>P.tracks.filter(x=>x.type===k);
  if(t==='sub'){const s=tr('sub');e.innerHTML=`<h4>Subtitles<button data-a="addsub">Add File</button></h4><button class="opt ${!s.some(x=>x.selected)?'on':''}" data-a="sid" data-v="no"><span>Off</span>${!s.some(x=>x.selected)?ic('check'):''}</button>${s.map(x=>`<button class="opt ${x.selected?'on':''}" data-a="sid" data-v="${x.id}"><span>${esc(lang(x))}</span>${x.selected?ic('check'):''}</button>`).join('')}
    ${s.length>1?`<h4>Second Subtitle On Top</h4>${chips('sid2',[['no','Off'],...s.map(x=>[x.id,esc(lang(x)).slice(0,22)])],drawer.sid2||'no')}`:''}
    <h4>Timing</h4>${sl('sub-delay','Delay',drawer.sd||0,-20,20,.1,'s')}<h4>Style</h4>${sl('subSize','Size',S.subSize,20,90,1)}${sl('subPos','Height On Screen',S.subPos,10,100,1,'%')}${chips('subcol',[['#FFFFFF','White'],['#FFD84A','Yellow'],['#8FF5E4','Mint'],['#FFB08F','Peach']],S.subColor)}${tg('subback','Dark Box Behind Text',S.subBack)}${tg('subbold','Bold Text',S.subBold)}`}
  else if(t==='audio'){const s=tr('audio');e.innerHTML=`${s.length>1?`<h4>Audio Track</h4>${s.map(x=>`<button class="opt ${x.selected?'on':''}" data-a="aid" data-v="${x.id}"><span>${esc(lang(x))} <em>${esc([x.codec,x['demux-channel-count']?x['demux-channel-count']+' Ch':''].filter(Boolean).join(' '))}</em></span>${x.selected?ic('check'):''}</button>`).join('')}`:''}
    <h4>Volume Boost</h4>${sl('boost','Up To 200%',P.vol,0,200,1,'%')}
    <h4>Equalizer<button data-a="eqon">${S.eqOn?'Turn Off':'Turn On'}</button></h4>${chips('eqp',Object.keys(PRE).map(k=>[k,k==='Late'?'Small Speaker':k]),S.eqName)}<div class="eq">${S.eq.map((v,i)=>`<label><input type="range" data-k="eq${i}" min="-12" max="12" step="1" value="${v}" style="--p:${(v+12)/24*100}%" aria-label="${BANDS[i]} Hz">${BANDS[i]>=1000?BANDS[i]/1000+'k':BANDS[i]}</label>`).join('')}</div>
    <h4>Sound Tools</h4>${tg('fx-night','Night Mode',S.night,'Quiet scenes louder, loud scenes softer')}${tg('fx-voice','Clear Dialogue',S.voice)}${tg('fx-bass','Extra Bass',S.bass)}${tg('fx-wide','Wide Stereo',S.wide)}<h4>Timing</h4>${sl('audio-delay','Audio Delay',drawer.ad||0,-5,5,.05,'s')}`}
  else if(t==='pic'){e.innerHTML=`<h4>Look</h4>${chips('look',Object.keys(LOOK).map(k=>[k,k]),looks)}<h4>Adjust<button data-a="picreset">Reset</button></h4>${[['brightness','Brightness'],['contrast','Contrast'],['saturation','Colour'],['gamma','Shadows'],['hue','Hue']].map(([k,n])=>sl(k,n,PV[k],-60,60,1)).join('')}
    <h4>Screen Shape</h4>${chips('aspect',[['-1','Original'],['16:9','16:9'],['4:3','4:3'],['21:9','21:9'],['1:1','1:1']],geo.aspect)}${tg('fill','Fill The Screen',geo.fill,'Crops the black bars')}${sl('zoom','Zoom',Math.round(2**geo.zoom*100),50,400,5,'%')}${chips('rotv',[[0,'0°'],[90,'90°'],[180,'180°'],[270,'270°']],geo.rot)}
    <h4>Picture Tools</h4>${tg('sharp','Clear Detail',sharp,'Sharpens on the graphics chip')}${tg('mirror','Mirror',mirror)}${tg('deint','Smooth Old TV Lines',geo.deint)}`}
  else if(t==='tools'){const n=IN[inKey()]||{},bm=BM[cur.path]||[];e.innerHTML=`<h4>Speed</h4>${sl('speed','Voice Pitch Stays Natural',P.speed,.25,4,.05,'x')}${chips('speedv',[.5,1,1.25,1.5,2,3].map(x=>[x,x+'x']),P.speed)}
    <h4>Sleep Timer</h4>${chips('sleep',[[0,'Off'],[15,'15 Min'],[30,'30 Min'],[60,'1 Hour'],['end','End Of This']],sleepEnd?'end':sleepAt?'':0)}${sleepAt?`<p style="color:var(--dim)">Stops In ${Math.ceil((sleepAt-Date.now())/6e4)} Min</p>`:''}
    <h4>A-B Loop And Clip</h4><div class="chips"><button class="b ${ab.a!=null?'on':''}" data-a="ab">${ab.a==null?'Set Start':ab.b==null?'Set End':'Clear'}</button>${ab.b!=null?`<button class="b lamp" data-a="clip" data-v="mp4">${ic('cut')}Save Clip</button>${env.phone?'':`<button class="b" data-a="clip" data-v="gif">Save GIF</button><button class="b" data-a="clip" data-v="mp3">Save MP3</button>`}`:''}</div><p style="color:var(--dim)">${ab.a==null?'Mark a start and an end to repeat that part or save it.':tm(ab.a)+' To '+(ab.b!=null?tm(ab.b):'...')}</p>
    ${cur.kind==='video'?`<h4>Skip Intro For This Folder</h4><div class="chips"><button class="b" data-a="ina">Intro Starts${n.a!=null?' '+tm(n.a):''}</button><button class="b" data-a="inb">Intro Ends${n.b!=null?' '+tm(n.b):''}</button>${n.a!=null||n.b!=null?`<button class="b red" data-a="inx">Clear</button>`:''}</div><p style="color:var(--dim)">Mark it once. Every episode in the folder gets a Skip Intro button.</p>`:''}
    <h4>Bookmarks<button data-a="bm">Add Here</button></h4>${bm.map((b,i)=>`<div class="opt"><span data-a="goto" data-v="${b.t}" style="cursor:pointer">${tm(b.t)}</span><button data-a="delbm" data-v="${i}" aria-label="Remove">${ic('trash')}</button></div>`).join('')||'<p style="color:var(--dim)">No bookmarks in this file.</p>'}
    ${P.chapters.length?`<h4>Chapters</h4>${P.chapters.map(c=>`<button class="opt" data-a="goto" data-v="${c.time}"><span>${esc(c.title||'Chapter')}</span><em>${tm(c.time)}</em></button>`).join('')}`:''}
    ${cur.kind==='video'?`<h4>Picture</h4><div class="chips"><button class="b" data-a="shot">${ic('cam')}Screenshot</button><button class="b" data-a="fb">Frame Back</button><button class="b" data-a="ff">Frame Forward</button></div>`:''}`}
  else if(t==='queue'){e.innerHTML=`<h4>Queue</h4><div class="chips"><button class="b ${S.shuffle?'on':''}" data-a="shuf">${ic('shuffle')}Shuffle</button><button class="b ${S.repeat!=='off'?'on':''}" data-a="rep">${ic('repeat')}${{off:'Repeat Off',all:'Repeat All',one:'Repeat One'}[S.repeat]}</button></div>${queue.slice(0,400).map((q,i)=>`<div class="opt ${i===qi?'on':''}" draggable="${!env.phone}" data-q="${i}"><span data-a="qgo" data-v="${i}" style="cursor:pointer;white-space:nowrap">${esc(title(q))}</span><em>${dur(q)?tm(dur(q)):''}</em>${i!==qi?`<button data-a="qrm" data-v="${i}" aria-label="Remove">${ic('x')}</button>`:''}</div>`).join('')}`}
  else if(t==='info'){const f=async()=>{const g=async k=>{try{return await call('get',k)}catch{return null}};const[vc,ac,w,h,fps,hw,vb,abr,dr,ch,sr,cf]=await Promise.all(['video-format','audio-codec-name','width','height','container-fps','hwdec-current','video-bitrate','audio-bitrate','frame-drop-count','audio-params/channel-count','audio-params/samplerate','file-format'].map(g));if(drawer?.tab!=='info')return;
      const kb=x=>x?(x>1e6?(x/1e6).toFixed(1)+' Mbps':Math.round(x/1e3)+' kbps'):'';const R=[['File',cur.name||cur.path],['Folder',cur.dir],['Size',mb(cur.size)],['Container',cf],['Video',vc&&String(vc).toUpperCase()],['Picture',w&&`${w} x ${h}`],['Frames',fps&&(+fps).toFixed(3).replace(/\.?0+$/,'')+' fps'],['Decoding',w&&(hw&&hw!=='no'?'Hardware ('+hw+')':'Software')],['Video Rate',kb(vb)],['Dropped Frames',w&&(dr||0)],['Audio',ac&&String(ac).toUpperCase()],['Channels',ch],['Sample Rate',sr&&sr+' Hz'],['Audio Rate',kb(abr)]].filter(x=>x[1]!==''&&x[1]!=null&&x[1]!==undefined&&x[1]!==false);
      e.innerHTML=`<h4>Details</h4><dl class="kv">${R.map(([a,b])=>`<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>`};f();infoT=setInterval(f,1500)}
  e.scrollTop=y}

/* ---------- sheets ---------- */
function sheet(h){closeOv();const o=document.createElement('div');o.className='ov';o.innerHTML=`<div class="box">${h}</div>`;$('#app').append(o);return o}
const closeOv=()=>{$('.ov')?.remove();if(screen==='player')poke()};
function ask(t,ph,val='',ok='Save'){return new Promise(r=>{const o=sheet(`<div class="pad"><h3>${t}</h3><br><input class="t" placeholder="${ph}" value="${esc(val)}"><div class="chips"><button class="b lamp ok">${ok}</button><button class="b" data-a="closeov">Cancel</button></div></div>`);const i=$('input',o);i.focus();i.select();const f=()=>{const v=i.value.trim();closeOv();r(v)};$('.ok',o).onclick=f;i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')f();if(e.key==='Escape')closeOv()}})}
let mi=null;
function more(it){mi=it;const f=F.some(x=>x.path===it.path),local=it.kind!=='stream';sheet(`<div class="pad"><h3>${esc(title(it))}</h3><p>${esc(it.path)}</p><div class="res" style="padding:0">${[['mplay','play','Play'],['mstart','prev','Play From The Start'],cur?['mnext','list','Play Next']:0,['mfav','heart',f?'Remove From Favourites':'Add To Favourites'],...PL.map((p,i)=>['mpl','plus','Add To '+p.name,i]),['mnew','plus','Add To A New Playlist'],H[it.path]?['mforget','eye','Remove From History']:0,local&&!env.phone?['mreveal','folder','Show In Folder']:0,local&&!env.phone?['mtrash','trash','Move To Recycle Bin']:0,local&&env.phone?['mshare','link','Share']:0].filter(Boolean).map(([a,i,n,v])=>`<button class="opt" data-a="${a}" data-v="${v??''}">${ic(i)}<span>${esc(n)}</span></button>`).join('')}</div></div>`)}
const keepIt=({path,name,dir,size,mtime,kind,title:t,logo,group:g,dur:d})=>({path,name,dir,size,mtime,kind,title:t,logo,group:g,dur:d});
function palette(){
  const C=[['Open Files','open',()=>act.openfiles()],...(env.phone?[]:[['Add A Folder','folder',()=>act.addfolder()],['Phone Remote','phone',()=>act.remote()]]),['Go To Videos','video',()=>nav('videos')],['Go To Music','music',()=>nav('music')],['Go To Streams','live',()=>nav('streams')],['Open Settings','gear',()=>nav('settings')],[S.priv?'End Private Session':'Start Private Session','eye',()=>{S.priv=!S.priv;saveS();toast(S.priv?'Private Session On':'Private Session Off')}],
    ...['dusk','day','black'].map(t=>['Theme: '+{dusk:'Dusk',day:'Day',black:'Midnight'}[t],'sun',()=>{S.theme=t;saveS();theme()}]),
    ...(cur?[['Save Screenshot','cam',shot],['Add Bookmark','book',bookmark],['Sleep In 30 Minutes','timer',()=>setSleep(30)],['Night Mode Sound','audio',()=>act['fx-night']()],['Normal Speed','speed',()=>setSpeed(1)],['Stop Playing','x',stop]]:[])];
  const o=sheet(`<input placeholder="Search Files Or Type A Command"><div class="res"></div>`),i=$('input',o),r=$('.res',o);let R=[],s=0;
  const d=()=>{const q=i.value.toLowerCase().trim().split(/\s+/).filter(Boolean),hit=t=>q.every(w=>t.toLowerCase().includes(w));
    const files=q.length?LIB.filter(x=>hit(title(x)+' '+x.name+' '+(x.artist||'')+' '+folder(x.dir))).slice(0,40):recent().slice(0,5);
    R=[...files.map(x=>[title(x),x.kind==='audio'?'music':'video',()=>play(x),dur(x)?tm(dur(x)):'']),...C.filter(c=>hit(c[0]))];if(/^(https?|rtsp|rtmp|mms):\/\//.test(i.value.trim()))R=[['Play This Link','live',()=>goUrl(i.value.trim())]];
    s=clamp(s,0,Math.max(0,R.length-1));r.innerHTML=R.map((x,n)=>`<button class="opt ${n===s?'sel':''}" data-n="${n}">${ic(x[1])}<span>${esc(x[0])}</span><em>${x[3]||''}</em></button>`).join('')||'<p style="padding:18px 0;color:var(--dim)">Nothing matches. Try fewer letters.</p>'};
  const go=n=>{const x=R[n];closeOv();x&&x[2]()};i.oninput=()=>{s=0;d()};r.onclick=e=>{const b=e.target.closest('[data-n]');b&&go(+b.dataset.n)};
  i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')go(s);else if(e.key==='Escape')closeOv();else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();s+=e.key==='ArrowDown'?1:-1;d();$('.sel',r)?.scrollIntoView({block:'nearest'})}};d();i.focus()}
function parseM3U(t){const out=[];let x=null;for(let l of t.split(/\r?\n/)){l=l.trim();if(l.startsWith('#EXTINF')){x={title:l.slice(l.lastIndexOf(',')+1).trim(),logo:(l.match(/tvg-logo="([^"]*)"/)||[])[1]||'',group:(l.match(/group-title="([^"]*)"/)||[])[1]||'Channel'}}else if(l&&!l.startsWith('#')){if(/^[a-z]+:\/\//i.test(l))out.push({path:l,name:x?.title||l,title:x?.title||l,logo:/^https?:/.test(x?.logo||'')?x.logo:'',group:x?.group||'Channel',kind:'stream',dir:''});x=null}}return out}
function openM3U(n,t){const i=parseM3U(t);if(!i.length)return toast('No Channels Found In That Playlist');chan={name:nm(n).title,items:i};limit=60;screen==='shell'||show('shell');view='streams';arg=null;draw()}
async function goUrl(u,name){if(!/^[a-z][a-z0-9+.-]*:\/\//i.test(u))u='https://'+u;const p=u.split('?')[0];
  if(/\.m3u$/i.test(p)||/type=m3u/i.test(u)){toast('Loading Playlist');try{const t=await call('fetchText',u);if(!/#EXT-X-/.test(t))return openM3U(name||p.split('/').pop(),t)}catch{return toast('That Playlist Could Not Be Reached')}}
  play({path:u,name:name||decodeURIComponent(p.split('/').pop()||u),title:name||'',kind:'stream',dir:''})}

/* ---------- actions ---------- */
const act={
  turn:v=>turn(+v),  nav:v=>{folderSel=showSel=null;nav(v)},group:v=>{group=v;folderSel=showSel=null;limit=60;draw()},openshow:v=>{showSel=v;draw()},openfolder:v=>{folderSel=v;draw()},showback(){showSel=null;draw()},folderback(){folderSel=null;draw()},
  play:(v,e)=>{const it=reg.get(e.dataset.r);it&&play(it,e.dataset.c)},more:(v,e)=>{const it=reg.get(e.closest('[data-r]').dataset.r);it&&more(it)},
  playall:(v,e)=>playList(ctxLists[e.dataset.c],0),shufall:(v,e)=>{const a=[...ctxLists[e.dataset.c]];for(let i=a.length;i>1;){const j=Math.random()*i--|0;[a[i],a[j]]=[a[j],a[i]]}playList(a,0)},
  async openfiles(){const l=await call('pick','media');l?.length&&openItems(l)},async addfolder(){const f=await call('addFolder');if(f){FOLD=f.folders;toast('Folder Added');draw(true)}},async rmfolder(v){const f=await call('rmFolder',+v);FOLD=f.folders;setLib(f.items);draw(true)},perm:()=>call('perm'),
  palette,win:v=>v==='close'?(keepPos(),call('save','history',H).finally(()=>call('win',v))):call('win',v),toplayer(){show('player')},leave,pp,next:()=>step(1),prev,stop,mute:()=>set('mute',!P.mute),tab:openDr,closedr:closeDr,closeov:closeOv,
  full:()=>call('win','full'),mini:()=>call('win','mini'),visual(){visual(!S.visual)},pip:()=>call('pip'),rot:()=>call('orient','toggle'),
  lock(){locked=true;closeDr();const p=$('.pl');p.classList.add('quiet');$('.hud').hidden=true;const b=document.createElement('button');b.className='b lamp lockb';b.dataset.a='unlock';b.innerHTML=ic('unlock')+'Tap To Unlock';p.append(b);setTimeout(()=>b.style.opacity=0,1800);b.style.transition='opacity .3s'},
  unlock(v,e){if(e.style.opacity==='0'){e.style.opacity=1;setTimeout(()=>{if(locked)e.style.opacity=0},2000);return}locked=false;e.remove();$('.hud').hidden=false;poke()},
  sid:v=>set('sid',v==='no'?'no':+v),aid:v=>set('aid',+v),sid2(v){drawer.sid2=v;set('secondary-sid',v==='no'?'no':+v);body()},async addsub(){const l=await call('pick','sub');l?.forEach(s=>cmd('sub-add',s.path,'select'));l?.length&&toast('Subtitles Added')},
  subcol(v){S.subColor=v;saveS();subStyle();body()},subback(){S.subBack=!S.subBack;saveS();subStyle();body()},subbold(){S.subBold=!S.subBold;saveS();subStyle();body()},
  eqon(){S.eqOn=!S.eqOn;saveS();afx();body()},eqp(v){S.eq=[...PRE[v]];S.eqName=v;S.eqOn=true;saveS();afx();body()},...Object.fromEntries(['night','voice','bass','wide'].map(k=>['fx-'+k,()=>{S[k]=!S[k];saveS();afx();osd({night:'Night Mode',voice:'Clear Dialogue',bass:'Extra Bass',wide:'Wide Stereo'}[k]+(S[k]?' On':' Off'));body()}])),
  look,picreset(){mirror=sharp=false;look('Natural')},aspect(v){geo.aspect=v;set('video-aspect-override',v);body()},fill(){geo.fill=geo.fill?0:1;set('panscan',geo.fill);body()},rotv(v){geo.rot=+v;set('video-rotate',+v);body()},sharp(){sharp=!sharp;shaders();body()},mirror(){mirror=!mirror;shaders();body()},deint(){geo.deint=!geo.deint;set('deinterlace',geo.deint);body()},
  speedv(v){setSpeed(+v);setTimeout(body,120)},sleep:v=>setSleep(v==='end'?v:+v),ab:abSet,clip(v){toast('Saving Clip...');call('clip',{path:cur.path,a:ab.a,b:ab.b,type:v,name:title(cur)}).catch(()=>toast('The Clip Could Not Be Saved'))},
  ina(){(IN[inKey()]??={}).a=P.time;save('intros',IN);osd('Intro Starts '+tm(P.time));body()},inb(){const n=IN[inKey()]??={};n.a??=0;n.b=P.time;if(n.b<=n.a)n.a=0;save('intros',IN);osd('Intro Ends '+tm(P.time));body()},inx(){delete IN[inKey()];save('intros',IN);body()},skipintro(){cmd('seek',IN[inKey()].b,'absolute')},
  bm:bookmark,goto:v=>cmd('seek',+v,'absolute+exact'),delbm(v){BM[cur.path].splice(+v,1);save('bookmarks',BM);marks();body()},shot,fb:()=>cmd('frame-back-step'),ff:()=>cmd('frame-step'),
  shuf(){S.shuffle=!S.shuffle;saveS();body()},rep(){S.repeat={off:'all',all:'one',one:'off'}[S.repeat];saveS();body()},qgo(v){qi=+v;load(queue[qi])},qrm(v){queue.splice(+v,1);if(+v<qi)qi--;body()},
  async openurl(){const u=$('#url').value.trim();u&&goUrl(u)},async saveurl(){const u=$('#url').value.trim();if(!u)return toast('Paste A Link First');const n=await ask('Name This Stream','My Stream');ST.push({name:n||u,url:u,m3u:/\.m3u$|type=m3u/i.test(u)});save('streams',ST);draw()},stream:v=>goUrl(ST[v].url,ST[v].name),delstream(v){ST.splice(+v,1);save('streams',ST);draw(true)},async m3ufile(){const l=await call('pick','m3u');l?.length&&openItems(l)},chback(){chan=null;arg=null;draw()},
  async newlist(){const n=await ask('Name The Playlist','Weekend Movies');if(n){PL.push({name:n,items:[]});save('playlists',PL);draw()}},openlist:v=>nav('lists',+v),dellist(){PL.splice(arg,1);save('playlists',PL);nav('lists')},clearhist(){H={};save('history',H);draw();toast('History Cleared')},
  sw(v){S[v]=!S[v];saveS();apply(v);draw(true)},defapp:()=>call('defapp'),licences:()=>call('licences'),policy:()=>call('policy'),
  async remote(){const r=await call('remote',true);const o=sheet(`<div class="pad"><h3>Phone Remote</h3><p>Scan this with a phone on the same Wi-Fi. It opens in the browser, no app needed. If Windows asks about the firewall, allow private networks.</p>${r.qr?`<img class="qr" src="${r.qr}" alt="Remote Code">`:''}<p style="text-align:center;user-select:text;-webkit-user-select:text">${esc(r.url)}</p><div class="chips" style="justify-content:center"><button class="b red" data-a="remoteoff">Turn Off</button><button class="b" data-a="closeov">Done</button></div></div>`)},remoteoff(){call('remote',false);closeOv();toast('Phone Remote Off')},
  mplay(){const i=mi;closeOv();play(i)},mstart(){const i=mi;closeOv();if(H[i.path])H[i.path].t=0;play(i)},mnext(){queue.splice(qi+1,0,mi);closeOv();toast('Added To Queue')},mfav(){const i=F.findIndex(x=>x.path===mi.path);i<0?F.unshift(keepIt(mi)):F.splice(i,1);save('favs',F);closeOv();toast(i<0?'Added To Favourites':'Removed From Favourites');draw(true)},mpl(v){PL[v].items.push(keepIt(mi));save('playlists',PL);closeOv();toast('Added To '+PL[v].name);draw(true)},async mnew(){const it=mi,n=await ask('Name The Playlist','Weekend Movies');if(n){PL.push({name:n,items:[keepIt(it)]});save('playlists',PL);toast('Added To '+n);draw(true)}},mforget(){delete H[mi.path];save('history',H);closeOv();draw(true)},mreveal(){call('reveal',mi.path);closeOv()},mshare(){call('share',mi.path,mi.kind);closeOv()},
  mtrash(){const it=mi;sheet(`<div class="pad"><h3>Move This To The Recycle Bin?</h3><p>${esc(it.path)}</p><div class="chips"><button class="b red" data-a="mtrash2">Move To Recycle Bin</button><button class="b" data-a="closeov">Keep It</button></div></div>`)},async mtrash2(){const p=mi.path;closeOv();try{await call('trash',p);setLib(LIB.filter(x=>x.path!==p));delete H[p];draw(true);toast('Moved To The Recycle Bin')}catch{toast('The File Is In Use Or Protected')}}
};
document.addEventListener('click',e=>{
  if(e.target.classList.contains('ov'))return closeOv();
  const b=e.target.closest('[data-a]');if(b&&act[b.dataset.a]){e.stopPropagation();act[b.dataset.a](b.dataset.v,b)}});
document.addEventListener('change',e=>{const k=e.target.dataset?.s;if(!k)return;S[k]=k==='step'?+e.target.value:e.target.value;saveS();apply(k);draw(true)});
document.addEventListener('input',e=>{const r=e.target;if(r.id==='chq'){arg=r.value;limit=60;draw();const i=$('#chq');i.focus();i.setSelectionRange(99,99);return}
  if(r.type!=='range')return;rng(r,r.value);const v=+r.value,k=r.dataset.k;if(r.classList.contains('vol'))return setVol(v,true);const o=r.parentElement.querySelector('output');if(o)o.textContent=v+(r.dataset.u||'');
  if(k in PV){PV[k]=v;set(k,v)}else if(k==='sub-delay'){drawer.sd=v;set(k,v)}else if(k==='audio-delay'){drawer.ad=v;set(k,v)}else if(k==='subSize'||k==='subPos'){S[k]=v;saveS();subStyle()}else if(k==='boost')setVol(v,true);else if(k==='speed')set('speed',v);else if(k==='zoom'){geo.zoom=Math.log2(v/100);set('video-zoom',geo.zoom)}
  else if(k?.startsWith('eq')){S.eq[+k.slice(2)]=v;S.eqName='';S.eqOn=true;saveS();clearTimeout(r._t);r._t=setTimeout(afx,90)}});
let qd=null;document.addEventListener('dragstart',e=>{const q=e.target.closest?.('[data-q]');if(q)qd=+q.dataset.q;else e.preventDefault()});

document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.remove()},true);
/* desktop pointer */
let dragN=0;
document.addEventListener('dragenter',e=>{e.preventDefault();if(qd==null&&!$('.drop')&&e.dataTransfer?.types.includes('Files')){const d=document.createElement('div');d.className='drop';d.textContent='Drop To Play';$('#app').append(d)}dragN++});
document.addEventListener('dragleave',()=>{if(--dragN<=0){dragN=0;$('.drop')?.remove()}});document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',async e=>{e.preventDefault();dragN=0;$('.drop')?.remove();if(qd!=null){const t=e.target.closest('[data-q]');if(t){const to=+t.dataset.q,c=queue[qi],[x]=queue.splice(qd,1);queue.splice(to,0,x);qi=queue.indexOf(c);body()}qd=null;return}
  const p=host.paths?host.paths(e.dataTransfer.files):[];if(p.length){const l=await call('items',p);openItems(l)}});document.addEventListener('dragend',()=>qd=null);
function desktopPointer(){
  const pl=()=>$('.pl');let ct;
  document.addEventListener('pointermove',()=>{if(screen==='player')poke()});
  document.addEventListener('pointerdown',e=>{if(e.button)return;const z=e.target.dataset?.rz;if(z)return call('win','resize',z);const d=e.target.closest('[data-drag]');if((d||mini&&e.target===pl())&&!e.target.closest('button,input')){let s=[e.screenX,e.screenY];const mv=x=>{if(Math.hypot(x.screenX-s[0],x.screenY-s[1])>4){off();call('win','drag')}},off=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',off)};addEventListener('pointermove',mv);addEventListener('pointerup',off)}});
  addEventListener('pointerup',()=>call('win','drop'));
  document.addEventListener('dblclick',e=>{if(e.target.closest('button,input,.dr,.ov,.seek'))return;if(e.target.closest('.shell .top'))return call('win','max');if(screen==='player'){clearTimeout(ct);call('win',mini?'mini':'full')}});
  document.addEventListener('click',e=>{if(screen!=='player'||e.detail>1)return;if(e.target===pl()||e.target.closest('.hear')||e.target.classList.contains('hud')){if(drawer)return closeDr();ct=setTimeout(pp,210)}});
  document.addEventListener('contextmenu',e=>{e.preventDefault();const t=e.target.closest('[data-r]');if(t)return more(reg.get(t.dataset.r));if(screen==='player')openDr('tools')});
  document.addEventListener('wheel',e=>{if(screen==='player'&&!e.target.closest('.dr,.ov'))setVol(P.vol+(e.deltaY<0?5:-5))},{passive:true});
  document.addEventListener('keydown',e=>{
    if(e.target.matches('input:not([type=range]),select'))return;const k=e.key,c=e.ctrlKey,l=k.toLowerCase();
    if(c&&l==='k'){e.preventDefault();return palette()}if(c&&l==='o'){e.preventDefault();return act.openfiles()}
    if(k==='Escape'){if($('.ov'))return closeOv();if(drawer)return closeDr();if(winst.full)return call('win','full');if(screen==='player')return leave();return}
    if($('.ov'))return;
    if(screen==='shell'&&view==='home'&&(k==='ArrowLeft'||k==='ArrowRight')){e.preventDefault();return turn(k==='ArrowLeft'?-1:1)}
    if(k==='Enter'&&e.target.dataset?.a){e.target.click();return}
    if(!cur||c||e.altKey)return;
    const sh=screen==='shell';if(sh&&!'mn '.includes(l))return;if(k===' '&&e.target.tagName==='BUTTON')e.target.blur();
    const m={' ':pp,k:pp,arrowleft:()=>jump(e.shiftKey?-60:-S.step),arrowright:()=>jump(e.shiftKey?60:S.step),j:()=>jump(-S.step),l:()=>jump(S.step),arrowup:()=>setVol(P.vol+5),arrowdown:()=>setVol(P.vol-5),m:()=>{set('mute',!P.mute);osd(P.mute?'Sound On':'Muted')},f:()=>call('win','full'),n:()=>step(1),p:prev,'[':()=>setSpeed(P.speed-.1),']':()=>setSpeed(P.speed+.1),'=':()=>setSpeed(1),a:abSet,s:shot,v:subToggle,g:()=>{sdl-=.1;sd()},h:()=>{sdl+=.1;sd()},b:bookmark,i:()=>openDr('info'),q:()=>openDr('queue'),t:()=>call('win','mini'),',':act.fb,'.':act.ff};
    const f=m[l]||(/^\d$/.test(k)?()=>cmd('seek',+k*10,'absolute-percent'):null);if(f){e.preventDefault();document.activeElement?.blur();f();poke()}});
  let sdl=0;const sd=()=>{sdl=+sdl.toFixed(1);set('sub-delay',sdl);osd('Subtitle Delay '+sdl+'s')}}

/* phone gestures: left edge brightness, right edge volume, sideways seek, double tap skip, hold for 2x, pinch zoom */
function touch(){
  const pts=new Map();let g=null,lt=0,lx=0,tapT,holdT,vol0=50,br0=50,z0=1,d0=0,acc=0;
  const area=e=>screen==='player'&&!locked&&!err&&!drawer&&(e.target.classList.contains('pl')||e.target.closest('.hear')||e.target.matches('.hud,.big,.ptop,.pbot,.ti,.ti *'));
  document.addEventListener('pointerdown',e=>{if(drawer&&screen==='player'&&!e.target.closest('.dr')&&!e.target.closest('button')){closeDr();return}if(locked&&screen==='player'&&!e.target.closest('button')){const b=$('.lockb');if(b){b.style.opacity=1;setTimeout(()=>{if(locked)b.style.opacity=0},2000)}return}
    if(!area(e))return;pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===2){clearTimeout(holdT);const[a,b]=[...pts.values()];d0=Math.hypot(a[0]-b[0],a[1]-b[1]);z0=2**geo.zoom;g={m:'pinch'};return}
    g={m:'',x:e.clientX,y:e.clientY,t:P.time,w:innerWidth,h:innerHeight};
    call('levels').then(l=>{vol0=l.vol;br0=l.br});holdT=setTimeout(()=>{if(g&&!g.m&&!P.pause){g.m='hold';g.sp=P.speed;set('speed',2);osd('2x While You Hold')}},480)});
  document.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId)||!g)return;pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(g.m==='pinch'&&pts.size===2){const[a,b]=[...pts.values()],z=clamp(z0*Math.hypot(a[0]-b[0],a[1]-b[1])/d0,.5,4);geo.zoom=Math.log2(z);set('video-zoom',geo.zoom);osd('Zoom '+Math.round(z*100)+'%');return}
    const dx=e.clientX-g.x,dy=e.clientY-g.y;if(!g.m){if(Math.hypot(dx,dy)<14)return;clearTimeout(holdT);if(g.y<44||g.y>g.h-30)return g.m='none';g.m=Math.abs(dx)>Math.abs(dy)?(P.dur?'seek':'none'):cur.kind==='audio'?'none':g.x<g.w/2?'br':'vol'}
    if(g.m==='seek'){const s=g.t+dx/g.w*Math.min(P.dur,Math.max(90,P.dur*.12));g.to=clamp(s,0,P.dur);osd(tm(g.to)+'  '+(g.to>=g.t?'+':'-')+tm(Math.abs(g.to-g.t)),g.to/P.dur*100)}
    else if(g.m==='br'){const v=clamp(br0-dy/g.h*130,1,100);call('bright',v);osd('Brightness '+Math.round(v)+'%',v)}
    else if(g.m==='vol'){const v=clamp(vol0-dy/g.h*130,0,100);call('sysvol',v);osd('Volume '+Math.round(v)+'%',v)}});
  const up=e=>{if(!pts.delete(e.pointerId)||!g)return;clearTimeout(holdT);const m=g.m;
    if(m==='seek'&&g.to!=null)cmd('seek',g.to,'absolute+exact');else if(m==='hold')set('speed',g.sp);
    else if(!m&&e.type==='pointerup'){const n=Date.now(),s=e.clientX<innerWidth*.35?-1:e.clientX>innerWidth*.65?1:0;
      if(n-lt<300&&Math.abs(e.clientX-lx)<90){clearTimeout(tapT);lt=s?n:0;if(s){jumpTap(s)}else pp()}
      else{lt=n;lx=e.clientX;tapT=setTimeout(()=>{const p=$('.pl');if(p.classList.contains('quiet'))poke();else if(cur?.kind!=='audio'){clearTimeout(quietT);p.classList.add('quiet');raise(false);call('bars',false)}},260)}}
    if(!pts.size)g=null};
  const jumpTap=s=>{cmd('seek',s*S.step,'relative+exact');const t=$(s<0?'.tap.l':'.tap.r');t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),420)};
  document.addEventListener('pointerup',up);document.addEventListener('pointercancel',up);
  let ht;document.addEventListener('contextmenu',e=>{e.preventDefault();const t=e.target.closest('[data-r]');if(t)more(reg.get(t.dataset.r))})}

/* ---------- start ---------- */
const theme=()=>{document.documentElement.dataset.theme=S.theme};
function apply(k){if(!k||k==='theme')theme();if(!k||k==='hw')set('hwdec',S.hw?env.hwdec:'no');if(!k||k==='alang')set('alang',S.alang);if(!k||k==='slang')set('slang',S.slang);
  if(!k||k==='hq'){set('scale',S.hq?'ewa_lanczossharp':'bilinear');set('cscale',S.hq?'spline36':'bilinear');set('dscale',S.hq?'mitchell':'bilinear');set('deband',!!S.hq)}if(env.phone&&(!k||k==='bg'))call('bg',S.bg).catch(()=>{})}
async function boot(){
  env=await call('boot');const d=env.db||{};S={...DEF,...(d.settings||{})};H=d.history||{};F=d.favs||[];PL=d.playlists||[];ST=d.streams||[];BM=d.bookmarks||{};IN=d.intros||{};meta=env.meta||{};FOLD=env.folders||[];
  document.documentElement.classList.toggle('phone',!!env.phone);theme();shell();setLib(env.items||[]);draw();env.phone?touch():desktopPointer();
  P.vol=S.volume;set('volume',S.volume);apply();subStyle();await call('ready');if(env.phone&&!CSS.supports('aspect-ratio:1'))setTimeout(()=>toast('Update Android System WebView In Play Store For The Best Look'),1500);
  call('library').then(l=>{if(l){setLib(l);redraw()}}).catch(()=>{})}
boot();
