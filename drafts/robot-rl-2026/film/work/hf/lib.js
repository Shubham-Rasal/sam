// Motion helpers. Everything is a pure function of time, so any frame can be reached by seeking.
const B=.48; // one beat at 125 BPM = 12 frames at 25 fps
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), lp=(a,b,p)=>a+(b-a)*p, LR=(a,b,p)=>a.map((v,i)=>lp(v,b[i],p));
const ex=x=>x>=1?1:(1-2**(-10*x))/(1-2**-10), inE=x=>x<=0?0:x>=1?1:2**(10*x-10), io=x=>x<.5?8*x**4:1-(-2*x+2)**4/2, lin=x=>x, inQ=x=>x*x;
const bo=x=>{const n=7.5625,d=2.75;return x<1/d?n*x*x:x<2/d?n*(x-=1.5/d)*x+.75:x<2.5/d?n*(x-=2.25/d)*x+.9375:n*(x-=2.625/d)*x+.984375};
const P=(b,a,d,e=ex)=>e(cl((b-a)/d)); // progress; all in beats
const sp=u=>u<=0?0:1-Math.exp(-6.5*u)*Math.cos(7.5*u); // spring, u in beats
const kick=(b,at,k=5)=>b<at?0:Math.exp(-k*(b-at));
const vis=(e,v)=>{e.style.visibility=v?'':'hidden'};
const set=(e,{x=0,y=0,s=1,sx=s,sy=s,r=0,k=0,o}={})=>{if(e._b===undefined)e._b=e.style.transform||'';e.style.transform=`translate(${x.toFixed(3)}px,${y.toFixed(3)}px) rotate(${r.toFixed(3)}deg) skewX(${k}deg) scale(${sx.toFixed(4)},${sy.toFixed(4)}) ${e._b}`;if(o!==undefined)e.style.opacity=o};
const rect=(e,[x,y,w,h])=>Object.assign(e.style,{left:x+'px',top:y+'px',width:Math.max(0,w)+'px',height:Math.max(0,h)+'px'});
const mix=(a,b,p)=>{const h=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));return `rgb(${LR(h(a),h(b),p).map(Math.round)})`};
// group with a pivot (stage coordinates)
const G=(ox,oy,fn)=>{const o=U,e=el('div',{left:0,top:0,width:0,height:0,transformOrigin:`${ox}px ${oy}px`});U=e;const r=fn&&fn(e);U=o;e.r=r;return e};
// clipped window: content stays glued to the window's left/top edge
const BX=(x,y,w,h,bgc,fn,s={})=>{const o=U,e=el('div',{left:px(x),top:px(y),width:px(w),height:px(h),overflow:'hidden',background:bgc||'transparent',...s});U=e;e.in=el('div',{left:px(-x),top:px(-y),width:0,height:0});U=e.in;e.r=fn&&fn(e);U=o;return e};
// remember how each text was placed so counters can change it
{const T0=T;T=(x,y,size,txt,o={})=>{const e=T0(x,y,size,txt,o);e.p={x,size,a:o.a,ls:parseFloat(e.style.letterSpacing)||0};e.v=txt;return e}}
const txt=(e,s)=>{if(e.v===s)return;e.v=s;e.textContent=s;const W=e.offsetWidth-e.p.ls;if(e.p.a=='r')e.style.left=px(e.p.x-W);if(e.p.a=='c')e.style.left=px(e.p.x-W/2);e.W=W};
const TL=(x,y,size,t,o={})=>T(x,y,size,t,{...o,st:[0]}); // split into letters
const ls=(x,y,size,lh,lines,o)=>lines.map((l,i)=>TL(x,y+i*lh,size,l,o));
// letters land off the baseline and settle. at: beat, or fn(i)
const drop=(e,b,at,o={})=>{const h=(o.h??.5)*e.p.size,g=o.g??.055;[...e.children].forEach((s,i)=>{const u=b-(typeof at=='function'?at(i):at+i*g);vis(s,u>=0);s.style.top=u<0?'0px':(-(o.d??1)*h*Math.exp(-5.2*u)*Math.cos(5.6*u)).toFixed(2)+'px'})};
const drops=(a,b,at,o={})=>a.forEach((e,i)=>drop(e,b,at+i*(o.lg??.35),o));
const wipeT=(e,b,at,d=.7)=>{const p=P(b,at,d);vis(e,p>0);e.style.clipPath=`inset(-40% ${((1-p)*100).toFixed(2)}% -40% -4%)`};
const wipes=(a,b,at,g=.25)=>a.forEach((e,i)=>wipeT(e,b,at+i*g));
const pop=(g,b,at,o={})=>{const u=b-at;vis(g,u>=0);set(g,{...o,s:(o.s??1)*(.55+.45*sp(u*1.3))})};
const pose=(e,n,tint)=>{const k=n+(tint||'');if(e._p!==k){e._p=k;e.src=art(n,tint).u}};
const RUN=(e,t,hz=9,a='run',c='run2')=>pose(e,Math.floor(t*hz)%2?c:a);
const TAG=(x,y,t,b,c,s)=>{let bx,tx;const g=G(x,y+s,()=>{const n=U.childNodes.length;tag(x,y,t,b,c,s);bx=U.childNodes[n];tx=U.childNodes[n+1]});g.t=v=>{txt(tx,v);bx.style.width=px(tx.W+s*1.5)};g.w=tx.W+s*1.5;return g};
const TILE=(x,y,w,h,b,t,size,c)=>G(x+w/2,y+h/2,()=>{R(x,y,w,h,b);const f=T(x+w/2,y+h*.7,size,t,{f:'m',a:'c',c});return f});
const DT=(x,y,s,d,v,p)=>d.map((t,i)=>{const X=x+(v?0:i*s),Y=y+(v?i*s:0);return G(X+s/2,Y+s/2,()=>{const b=(p||[C.ink,C.vio,C.amb])[i];R(X,Y,s,s,b);T(X+s/2,Y+s*.68,s*.52,t,{c:i==2||b==C.lav?C.ink:'#fff',a:'c'})})});
const HND=(x,y,w,h)=>[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([a,b])=>G(a,b,()=>R(a-4,b-4,8,8,C.ink)));
const nf=n=>Math.round(n).toLocaleString('en-US');
// pixel wipe: squares switch on in order of distance from a point
const WAVE=(c,s,ox,oy,fn)=>{const a=[],sol=R(0,0,1000,563,c);for(let y=0;y<563;y+=s)for(let x=0;x<1000;x+=s){const e=R(x,y,s+.8,s+.8,c);if(fn)fn(e,x,y);a.push([e,Math.hypot(x+s/2-ox,y+s/2-oy)/1100+((x*7+y*13)%17)/170])}return p=>{vis(sol,p>=1);a.forEach(([e,d])=>vis(e,p>=1&&!fn?0:d<p*1.15||p>=1))}};
const flap=(e,b,at,end,n=7,g=.13)=>{const k=Math.floor((b-at)/g);vis(e,k>=0);if(k<0)return;const D='0123456789';txt(e,k>=n?end:[...end].map((c,i)=>/\d/.test(c)?D[(k*7+i*3+2)%10]:c).join(''));const u=k>=n?b-at-n*g:(b-at)%g;e.style.transformOrigin='50% 60%';set(e,{sy:k>=n?.4+.6*sp(u*1.6):.55+.45*cl(u/g)})};
// shots
const SHOTS=[],CUES=[];let _s=0;
const SH=(id,beats,build,lap=1.3)=>{SHOTS.push({id,b:beats,build,lap,s:_s});_s+=beats};
let _c=0;const cue=(b,n,v=1,p=0)=>CUES.push({t:+((_c+b)*B).toFixed(3),n,v,p});
const MEM={};
function buildFilm(stage){for(const s of SHOTS){_c=s.s;const f=document.createElement('div');f.className='u';f.id=s.id;stage.append(f);U=f;s.el=f;s.up=s.build()}CUES.sort((a,b)=>a.t-b.t)}
function seekFilm(t){for(const s of SHOTS){const b=t/B-s.s,on=b>=-1e-6&&b<s.b+s.lap;s.el.style.display=on?'':'none';if(on)s.up(Math.max(0,b),Math.max(0,b)*B)}}
