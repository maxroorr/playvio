'use strict';
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const PLAY=$('#bar .pp').innerHTML,PAUSE='<svg class="i f" viewBox="0 0 24 24"><rect x="6" y="4.5" width="4.4" height="15" rx="1.4"/><rect x="13.6" y="4.5" width="4.4" height="15" rx="1.4"/></svg>';
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const tm=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const fillR=e=>e.style.setProperty('--p',(e.value-e.min)/(e.max-e.min)*100+'%');
const press=(box,list,on,f)=>{box.innerHTML=list.map(([v,n])=>`<button data-v="${v}" aria-pressed="${v==on}" class="${v==on?'on':''}">${n}</button>`).join('');const set=v=>{$$('button',box).forEach(b=>{const o=b.dataset.v==v;b.classList.toggle('on',o);b.setAttribute('aria-pressed',o)})};box.onclick=e=>{const b=e.target.closest('button');if(b){set(b.dataset.v);f(b.dataset.v)}};return set};

/* ---------- cover flow, a working copy of the app's home screen ---------- */
const F=[['northern','Northern Light'],['red','Red Planet'],['neon','Neon District'],['copper','Copper Sky'],['ocean','Ocean Drive'],['hunza','Family Trip To Hunza'],['forest','Deep Forest']];
const flow=$('#flow'),seek=$('#seek');let at=3,pos=3,playing=false,vid=null;
flow.innerHTML=F.map(([f,n],i)=>`<div class="card" data-i="${i}"><img src="/m/${f}.webp" alt="" width="1280" height="720" ${Math.abs(i-3)>1?'loading="lazy"':''}><span>${n}</span></div>`).join('');
const cards=$$('.card',flow),N=F.length,amb=$$('.amb i');let side=0,tinted='';
function tint(f){tinted=f;side^=1;amb[side].style.backgroundImage=`url(/m/${f}.webp)`;amb[side].classList.add('on');amb[side^1].classList.remove('on')}
function lay(){cards.forEach((c,i)=>{let d=i-pos;d=((d+N/2)%N+N)%N-N/2;const a=Math.abs(d),s=Math.sign(d),k=Math.min(1,a);
  c.style.transform=`translateX(${s*(k*58+Math.max(0,a-1)*34)}%) translateZ(${-k*210-Math.max(0,a-1)*90}px) rotateY(${-s*k*38}deg)`;c.style.zIndex=20-Math.round(a*4);c.style.setProperty('--sh',Math.min(.66,a*.3));c.style.opacity=a>3.2?0:1;c.classList.toggle('mid',a<.5)})}
function go(i){stop();at=((i%N)+N)%N;let d=at-((pos%N)+N)%N;if(d>N/2)d-=N;if(d<-N/2)d+=N;pos+=d;lay();$('#bn').textContent=F[at][1];$('#tm').textContent='0:24';seek.value=0;fillR(seek);tint(F[at][0])}
function stop(){playing=false;$('#bar .pp').innerHTML=PLAY;$('#bar .pp').setAttribute('aria-label','Play');if(vid){const v=vid;vid=null;v.pause();v.parentNode.classList.remove('play');setTimeout(()=>v.remove(),400)}}
function toggle(){if(!vid){vid=document.createElement('video');Object.assign(vid,{src:`/m/${F[at][0]}.mp4`,muted:true,loop:true,playsInline:true});const c=cards[at];c.append(vid);vid.onplaying=()=>c.classList.add('play');const me=vid;vid.ontimeupdate=()=>{if(me!==vid||!me.duration)return;if(!seek.matches(':active')){seek.value=me.currentTime/me.duration*1000;fillR(seek)}$('#tm').textContent=tm(me.duration-me.currentTime)}}
  playing=!playing;playing?vid.play().catch(()=>stop()):vid.pause();$('#bar .pp').innerHTML=playing?PAUSE:PLAY;$('#bar .pp').setAttribute('aria-label',playing?'Pause':'Play')}
seek.oninput=()=>{if(!vid)toggle();fillR(seek);if(vid.duration)vid.currentTime=seek.value/1000*vid.duration};
$('#bar').onclick=e=>{const a=e.target.closest('[data-a]')?.dataset.a;if(a==='pp')toggle();if(a==='prev')go(at-1);if(a==='next')go(at+1)};
let dx=null,p0=0,moved=0;
flow.onpointerdown=e=>{if(e.button)return;dx=e.clientX;p0=pos;moved=0};
addEventListener('pointermove',e=>{if(dx===null)return;moved=e.clientX-dx;if(Math.abs(moved)<7)return;if(vid)stop();flow.classList.add('drag');pos=p0-moved/(cards[0].offsetWidth*.62);lay()});
addEventListener('pointerup',e=>{if(dx===null)return;dx=null;flow.classList.remove('drag');if(Math.abs(moved)>=7)return go(Math.round(pos));const c=document.elementFromPoint(e.clientX,e.clientY)?.closest('.card');if(c)+c.dataset.i===at?toggle():go(+c.dataset.i)});
addEventListener('pointercancel',()=>{if(dx!==null){dx=null;flow.classList.remove('drag');go(Math.round(pos))}});
flow.ondragstart=()=>false;
flow.onkeydown=e=>{if(e.key==='ArrowLeft')go(at-1);else if(e.key==='ArrowRight')go(at+1);else if(e.key===' '||e.key==='Enter')toggle();else return;e.preventDefault();e.stopPropagation()};
go(3);

/* ---------- picture looks ---------- */
const LOOK={Natural:'none',Vivid:'saturate(1.35) contrast(1.12) brightness(1.02)',Cinema:'contrast(1.12) saturate(.92) brightness(.94)',Bright:'brightness(1.28) contrast(1.06)','Clear Detail':'contrast(1.14) saturate(1.05)','Night Comfort':'sepia(.38) brightness(.86) saturate(.95)','Silver Screen':'grayscale(1) contrast(1.12)'};
const pv=$('#pscreen video');let look='Natural',spd=1;const ptag=()=>$('#ptag').textContent=`${look}, ${spd}x`;
press($('#looks'),Object.keys(LOOK).map(k=>[k,k]),look,v=>{look=v;pv.style.filter=LOOK[v];pv.play().catch(()=>{});ptag()});
press($('#speeds'),[.5,1,1.5,2,4].map(x=>[x,x+'x']),1,v=>{spd=+v;pv.playbackRate=spd;pv.play().catch(()=>{});ptag()});
const seen=new IntersectionObserver(l=>l.forEach(e=>{const v=e.target;if(e.isIntersecting){if(!calm)v.play().then(()=>{v.playbackRate=v===pv?spd:1}).catch(()=>{})}else v.pause()}),{threshold:.3});seen.observe(pv);

/* ---------- equalizer, real sound ---------- */
const BAND=[31,62,125,250,500,1000,2000,4000,8000,16000],PRE={Flat:[0,0,0,0,0,0,0,0,0,0],Cinema:[5,4,2,0,-1,0,2,3,3,2],Music:[4,3,1,0,-1,0,1,3,4,4],'Deep Bass':[8,7,5,2,0,0,0,0,0,0],Speech:[-5,-3,0,2,4,5,4,2,0,-2],Headphones:[3,2,0,-1,0,1,2,1,2,3]};
let g=[...PRE.Flat],ctx,fl=[],an,au;
$('#eq').innerHTML=BAND.map((b,i)=>`<label><span class="v" data-i="${i}"><input type="range" min="-12" max="12" step="1" value="0" aria-label="${b} Hertz"><i></i></span>${b>=1000?b/1000+'k':b}</label>`).join('');
const bars=$$('.eq .v');
function band(i,v){g[i]=v;bars[i].style.setProperty('--h',(v+12)/24*100+'%');$('input',bars[i]).value=v;if(fl[i])fl[i].gain.setTargetAtTime(v,ctx.currentTime,.03)}
const preset=press($('#pres'),Object.keys(PRE).map(k=>[k,k]),'Flat',v=>PRE[v].forEach((x,i)=>band(i,x)));
g.forEach((v,i)=>band(i,v));
bars.forEach((b,i)=>{const mv=e=>{const r=b.getBoundingClientRect();band(i,Math.round(Math.max(-12,Math.min(12,(1-(e.clientY-r.top)/r.height)*24-12))));preset('')};b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);mv(e);b.onpointermove=mv};b.onpointerup=b.onpointercancel=()=>b.onpointermove=null;b.onclick=e=>e.preventDefault();$('input',b).oninput=e=>{band(i,+e.target.value);preset('')}});
const ap=$('#aplay'),cv=$('#viz'),c2=cv.getContext('2d');let raf;
function draw(){const w=cv.clientWidth,h=cv.clientHeight,r=Math.min(2,devicePixelRatio);if(cv.width!==Math.round(w*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}c2.setTransform(r,0,0,r,0,0);c2.clearRect(0,0,w,h);const n=Math.floor(w/11),d=an?new Uint8Array(an.frequencyBinCount):null;if(d)an.getByteFrequencyData(d);const gr=c2.createLinearGradient(0,0,w,0);gr.addColorStop(0,'#8a5bff');gr.addColorStop(.55,'#ff4f9a');gr.addColorStop(1,'#ff9a4a');c2.fillStyle=gr;
  for(let i=0;i<n;i++){const k=d?d[Math.min(d.length-1,Math.floor(Math.pow(i/n,2)*d.length*.62)+1)]/255:0,y=Math.max(5,k*h);c2.beginPath();c2.roundRect(i*11+2,(h-y)/2,7,y,4);c2.fill()}if(au&&!au.paused)raf=requestAnimationFrame(draw)}
draw();addEventListener('resize',()=>{if(!au||au.paused)draw()});
ap.onclick=()=>{if(!au){au=new Audio('/m/golden.mp3');au.loop=true;ctx=new(window.AudioContext||webkitAudioContext)();let n=ctx.createMediaElementSource(au);const pre=ctx.createGain();pre.gain.value=.7;n.connect(pre);n=pre;fl=BAND.map((f,i)=>{const b=ctx.createBiquadFilter();b.type='peaking';b.frequency.value=f;b.Q.value=1.1;b.gain.value=g[i];n.connect(b);n=b;return b});an=ctx.createAnalyser();an.fftSize=2048;an.smoothingTimeConstant=.82;const lim=ctx.createDynamicsCompressor();lim.threshold.value=-3;lim.ratio.value=16;n.connect(an);an.connect(lim);lim.connect(ctx.destination);
    au.onplay=()=>{ap.innerHTML=PAUSE;ap.setAttribute('aria-label','Pause Golden Hour');cancelAnimationFrame(raf);draw()};au.onpause=()=>{ap.innerHTML=PLAY;ap.setAttribute('aria-label','Play Golden Hour')}}
  ctx.resume();au.paused?au.play():au.pause()};

/* ---------- timeline ---------- */
const head=$('#head'),ev=$('.epv video'),EP=[[0,'Resume Where You Stopped','Open the episode again tomorrow and it starts at this moment.'],[6,'Skip The Intro','Mark the intro once. Every episode in the folder then gets this button.'],[20,'See Before You Seek','Point at the timeline on Windows and a small picture shows that moment.'],[32,'Add A Bookmark','Save a moment, then jump straight back to it.'],[37,'Step Frame By Frame','Find the exact frame and save it as a picture.'],[46,'Loop It Or Save It','Mark A and B to repeat a part, or save that part as a clip.'],[62,'Fall Asleep Safely','The sleep timer stops playback after 15, 30 or 60 minutes.'],[93,'Next Episode, Already In Order','Episodes are sorted into seasons and the next one starts by itself.']];
let ei=-1;function ep(){const p=head.value/10;fillR(head);let i=EP.findLastIndex(x=>p>=x[0]);if(i!==ei){ei=i;$('#epn h3').textContent=EP[i][1];$('#epn p').textContent=EP[i][2]}$('#skipin').classList.toggle('on',p>=6&&p<20);$('.intro').classList.toggle('on',p>=6&&p<20);$('.loop').classList.toggle('on',p>=46&&p<62);$('.seg.next').classList.toggle('on',p>=93);$('.pin').classList.toggle('on',p>=32&&p<37);if(ev.duration)ev.currentTime=p/100*ev.duration*.98}
head.oninput=ep;$('#skipin').onclick=()=>{head.value=205;ep()};ep();
new IntersectionObserver((l,o)=>{if(l[0].isIntersecting){ev.preload='auto';ev.load();ev.onloadeddata=ep;o.disconnect()}},{rootMargin:'400px'}).observe(ev);

/* ---------- screens ---------- */
const SH=[['home','Home','PLAYVIO home screen with films in a 3D cover flow'],['videos','Library','Video library with stills and lengths'],['eq','Equalizer','Player with the ten band equalizer open'],['pic','Picture','Player with picture looks and sliders open'],['tools','Tools','Player with speed, sleep timer and clip tools open'],['song','Music','Song screen with cover art'],['music','Songs','Song list']];
const im=$('#shot');press($('#shots'),SH.map(x=>[x[0],x[1]]),'home',v=>{im.classList.add('out');const n=new Image();n.onload=()=>setTimeout(()=>{im.src=n.src;im.alt=SH.find(x=>x[0]===v)[2];im.classList.remove('out')},160);n.src=`/m/shot-${v}.webp`});
if(!calm&&matchMedia('(hover:hover)').matches){const w=$('.win');w.onpointermove=e=>{const r=w.getBoundingClientRect();im.style.setProperty('--ry',((e.clientX-r.left)/r.width-.5)*7+'deg');im.style.setProperty('--rx',(.5-(e.clientY-r.top)/r.height)*6+'deg')};w.onpointerleave=()=>{im.style.setProperty('--ry','0deg');im.style.setProperty('--rx','0deg')}}

/* ---------- keyboard ---------- */
const K={f:'Full Screen',m:'Mute',n:'Next',p:'Previous',a:'Set A-B Loop',s:'Save Screenshot',v:'Subtitles On Or Off',g:'Subtitles Earlier',h:'Subtitles Later',b:'Add Bookmark',i:'File Details',q:'Queue',t:'Mini Window','[':'Slower',']':'Faster','=':'Normal Speed',',':'One Frame Back','.':'One Frame Forward',' ':'Play Or Pause'};for(let i=0;i<10;i++)K[i]=`Jump To ${i*10}%`;
$('#kb').innerHTML=['1234567890=','qwertyuiop[]','asdfghjkl','zxcvbnm,.',' '].map(r=>`<div>${[...r].map(c=>`<span data-k="${c}" class="${K[c]?'k':''}${c===' '?' w':''}">${c===' '?'Space':c.toUpperCase()}</span>`).join('')}</div>`).join('');
const hit=k=>{if(!K[k])return;$$('#kb .on').forEach(x=>x.classList.remove('on'));$$('#kb span').find(x=>x.dataset.k===k)?.classList.add('on');$('#kout').textContent=(k===' '?'Space':k.toUpperCase())+': '+K[k]};
$('#kb').onpointerover=e=>hit(e.target.dataset?.k);let kv=false;new IntersectionObserver(l=>kv=l[0].isIntersecting,{threshold:.4}).observe($('#kb'));
addEventListener('keydown',e=>{if(!kv||e.ctrlKey||e.metaKey||e.altKey||/INPUT|BUTTON|A|SUMMARY/.test(document.activeElement.tagName))return;const k=e.key.toLowerCase();if(K[k]){hit(k);if(k===' ')e.preventDefault()}});hit(' ');

/* ---------- chapters ---------- */
const S=$$('section[data-ch]'),dock=$('#dock'),dt=$('#dt');dt.innerHTML=S.map(s=>`<a href="#${s.id}" aria-label="${s.dataset.ch}" title="${s.dataset.ch}"></a>`).join('');const da=$$('a',dt),nav=$$('header nav a');let tick=0,curS=0;
function prog(){tick=0;const y=scrollY+innerHeight*.45;S.forEach((s,i)=>{const t=s.offsetTop,h=s.offsetHeight,f=Math.max(0,Math.min(1,(y-t)/h));da[i].style.setProperty('--f',f*100+'%');if(y>=t)curS=i});$('#dn').textContent=S[curS].dataset.ch;dock.hidden=scrollY<innerHeight*.8;$('header').classList.toggle('sc',scrollY>20);const tf=S[curS].dataset.f||F[at][0];if(tf!==tinted)tint(tf);nav.forEach(a=>a.classList.toggle('on',a.hash==='#'+S[curS].id))}
addEventListener('scroll',()=>{tick||=requestAnimationFrame(prog)},{passive:true});addEventListener('resize',prog);prog();
$('#dock .pp').onclick=()=>(S[curS+1]||S[0]).scrollIntoView();
