// Turns the finished slides into a stroke schedule. draw(t) is a pure function of t, so any frame can be seeked.
const PAN=.9, LEAD=.5;                    // seconds: the move to the next page, the pause before the first stroke
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let uid=0;
function splitPath(p){                    // one <path> per pen stroke
  return p.getAttribute('d').split(/(?=M)/).filter(s=>s.trim()).map(d=>{const q=p.cloneNode();q.setAttribute('d',d);p.parentNode.insertBefore(q,p);
    const L=q.getTotalLength();return{el:q,L,a:q.getPointAtLength(0),b:q.getPointAtLength(L)};}).filter(s=>s.L>.5||(s.el.remove(),false));
}
function pair(ss,all){                    // rough.js goes over each line twice: draw both passes together
  const out=[];for(const s of ss){const g=out.at(-1);if(g&&(all||(dist(g[0].a,s.a)<6&&dist(g[0].b,s.b)<6)))g.push(s);else out.push([s]);}return out;
}
function strokesOf(n){
  if(n.tagName==='text'){const b=n._box,id='w'+(++uid),c=document.createElementNS(NS,'clipPath'),r=document.createElementNS(NS,'rect');
    c.id=id;r.setAttribute('x',b.x-6);r.setAttribute('y',b.y-6);r.setAttribute('height',b.height+12);r.setAttribute('width',0);c.appendChild(r);cur.g.appendChild(c);
    n.setAttribute('clip-path',`url(#${id})`);const len=n.textContent.length;
    return[{k:'text',el:n,r,b,len,size:n._size,dur:.046*len**.62*(n._size/19)**.6*(n._size>30?2.4:1),p0:{x:b.x,y:b.y+b.height*.6},p1:{x:b.x+b.width,y:b.y+b.height*.6}}];}
  const ps=[...n.querySelectorAll('path')], out=[], fills=[];
  for(const p of ps){
    if(p.getAttribute('stroke')==='none'){const b=p.getBBox();fills.push({k:'solid',el:p,dur:.12,p0:{x:b.x+b.width*.2,y:b.y+b.height*.7},p1:{x:b.x+b.width*.8,y:b.y+b.height*.4}});continue;}
    const hatch=ps.length>1&&p===ps[0], bb=p.getBBox(), dash=p.getAttribute('stroke-dasharray');
    const ss=splitPath(p);p.remove();const gs=pair(ss,!hatch&&ss.length===2);
    const tot=gs.reduce((s,g)=>s+g[0].L,0), dur=hatch?.0018*Math.sqrt(bb.width*bb.height):.014*Math.sqrt(tot);
    gs.forEach((g,i)=>{const rev=hatch&&i%2===1;(hatch?fills:out).push({k:'line',g,rev,dash:dash&&dash.split(/[ ,]+/).map(Number),dur:dur*g[0].L/tot,tight:i>0,
      p0:rev?g[0].b:g[0].a,p1:rev?g[0].a:g[0].b});});
  }
  return[...out,...fills];                // outline first, then colour it in
}
svg.setAttribute('width',slides.length*1920);svg.setAttribute('height',1080);svg.setAttribute('viewBox',`0 0 ${slides.length*W} ${H}`);
const ALL=[], BEATS=[]; let T=LEAD;
slides.forEach((s,i)=>{cur=s;let t=0,last=null;const list=[];
  for(const n of s.nodes)for(const k of strokesOf(n)){if(last&&!k.tight)t+=.045+dist(last,k.p0)*.00022;k.t0=t;k.t1=t+=k.dur;last=k.p1;k.x=s.x;list.push(k);}
  const f=s.draw/t;for(const k of list){k.t0=T+k.t0*f;k.t1=T+k.t1*f;ALL.push(k);}
  BEATS.push({start:T,end:T+s.draw});T+=s.draw+s.hold;
  if(i<slides.length-1){BEATS[i].pan=T;T+=PAN-.15;}});
const DURATION=Math.round(T*100)/100;
function setStroke(k,p){ if(k.p===p)return; k.p=p;
  if(k.k==='text'){k.el.style.visibility=p>0?'visible':'hidden';if(p>=1)k.el.removeAttribute('clip-path');else{k.el.setAttribute('clip-path',`url(#${k.r.parentNode.id})`);k.r.setAttribute('width',(k.b.width+14)*p);}return;}
  if(k.k==='solid'){k.el.style.opacity=p;return;}
  for(const s of k.g){const d=s.L*p;s.el.style.visibility=p>0?'visible':'hidden';
    if(k.dash){const[a,b]=k.dash,arr=[];for(let q=0;q<d;q+=a+b)arr.push(Math.min(a,d-q),q+a+b<d?b:s.L*2);s.el.setAttribute('stroke-dasharray',arr.length?arr.join(' '):`0 ${s.L*2}`);}
    else if(p>=1){s.el.removeAttribute('stroke-dasharray');s.el.removeAttribute('stroke-dashoffset');}
    else{s.el.setAttribute('stroke-dasharray',`${d} ${s.L*2}`);s.el.setAttribute('stroke-dashoffset',k.rev?-(s.L-d):0);}}
}
const pen=document.createElementNS(NS,'g');
pen.innerHTML='<g transform="rotate(38) scale(.72)"><path d="M0 0L-9 -24L9 -24Z" fill="#ffe8cc" stroke="#1e1e1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M0 0L-3.4 -9L3.4 -9Z" fill="#1e1e1e"/><path d="M-9 -24L-9 -92L9 -92L9 -24Z" fill="#ffd43b" stroke="#1e1e1e" stroke-width="2.4" stroke-linejoin="round"/><path d="M-3 -26L-3 -90" stroke="#f08c00" stroke-width="2"/><path d="M-9 -92L-9 -108Q0 -116 9 -108L9 -92Z" fill="#ffa8a8" stroke="#1e1e1e" stroke-width="2.4" stroke-linejoin="round"/></g>';
if(window.PENCIL!==false)svg.appendChild(pen);
function tip(k,p){
  if(k.k==='text')return{x:k.p0.x+k.b.width*p,y:k.p0.y+Math.sin(p*k.len*2.4)*k.size*.24};
  if(k.k==='solid')return{x:k.p0.x+(k.p1.x-k.p0.x)*p,y:k.p0.y+(k.p1.y-k.p0.y)*p};
  const s=k.g[0];return s.el.getPointAtLength(s.L*(k.rev?1-p:p));
}
function draw(t){
  let i=-1;ALL.forEach((k,j)=>{setStroke(k,Math.max(0,Math.min(1,(t-k.t0)/(k.t1-k.t0))));if(k.t0<=t)i=j;});
  const b=BEATS.find((b,j)=>t<(BEATS[j+1]?.start??1e9)-LEAD)||BEATS.at(-1);
  const o=Math.max(0,Math.min(1,(t-b.start+.3)/.2,(b.end+.35-t)/.25));pen.setAttribute('opacity',o);if(!o)return;
  let k=ALL[i],pt,x; if(!k||k.t1<b.start){k=ALL.find(q=>q.t0>=b.start-1e-6);pt=k.p0;x=k.x;}
  else if(t<=k.t1){pt=tip(k,(t-k.t0)/(k.t1-k.t0));x=k.x;}
  else{const n=ALL[i+1];x=k.x;if(n&&n.x===k.x){let e=(t-k.t1)/(n.t0-k.t1);e=e*e*(3-2*e);pt={x:k.p1.x+(n.p0.x-k.p1.x)*e,y:k.p1.y+(n.p0.y-k.p1.y)*e-Math.sin(e*Math.PI)*10};}
    else{const e=Math.min(1,(t-k.t1)/.35);pt={x:k.p1.x+60*e,y:k.p1.y-40*e};}}
  pen.setAttribute('transform',`translate(${x+pt.x} ${pt.y})`);
}
const clock={_t:-1,get t(){return this._t},set t(v){this._t=v;draw(v);}};
draw(0);clock._t=0;
const tl=gsap.timeline({paused:true});
tl.to(clock,{t:DURATION,duration:DURATION,ease:'none'},0);
BEATS.forEach((b,i)=>{if(b.pan)tl.to('#board',{x:-(i+1)*1920,duration:PAN,ease:'power3.inOut'},b.pan);});
window.__timelines=window.__timelines||{};window.__timelines['main']=tl;
const root=document.getElementById('root'),want=+root.dataset.duration;
if(Math.abs(want-DURATION)>.05)console.error(`sketch: set data-duration="${DURATION}" on #root in index.html (it says ${want})`);
