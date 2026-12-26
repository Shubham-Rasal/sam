let U;const FR={};
const el=(tag,s,par=U)=>{const e=document.createElement(tag);Object.assign(e.style,s);par.append(e);return e};
const px=v=>typeof v=='number'?v+'px':v;
function R(x,y,w,h,bg,o={}){return el('div',{left:px(x),top:px(y),width:px(w),height:px(h),background:bg,...o})}
function Q(cx,cy,s,rot,bg){return R(cx-s/2,cy-s/2,s,s,bg,{transform:`rotate(${rot}deg)`})}
const BL={d:.86,i:.8636,m:.8795};
function T(x,y,size,txt,o={}){const f=o.f||'d';const e=el('div',{left:px(x),top:px(y-BL[f]*size),fontSize:px(size),color:o.c||C.ink,fontWeight:o.b||'',...(o.s||{})});e.className='t '+f;
 if(o.st)[...txt].forEach((c,i)=>{const s=document.createElement('span');s.textContent=c;s.style.top=(o.st[i]||0)+'px';e.append(s)});else e.textContent=txt;
 if(f=='d')e.style.wordSpacing=.06*size+'px';const ls=o.ls??(f=='d'?(size>60?-.04:-.024)*size:f=='i'?-.006*size:0);e.style.letterSpacing=ls+'px';
 const W=e.offsetWidth-ls;if(o.a=='r')e.style.left=px(x-W);if(o.a=='c')e.style.left=px(x-W/2);if(o.v)Object.assign(e.style,{transformOrigin:`0 ${BL[f]*size}px`,transform:'rotate(-90deg)'});e.W=W;return e}
function ML(x,y,size,lh,lines,o={}){lines.forEach((l,i)=>T(x,y+i*lh,size,l,o))}
// pixel sprite: x,y top-left, c = size of one pixel
function S(n,x,y,c,o={}){const a=art(n,o.tint);const e=el('img',{left:px(x),top:px(y),width:px(a.w*c),height:px(a.h*c),...(o.s||{})});e.src=a.u;return e}
const foot=(n,cx,y,c,o={})=>{const a=art(n,o.tint);return S(n,cx-a.w*c/2,y-a.h*c,c,o)}; // stand centred on a ground line
const bg=c=>R(0,0,1000,563,c);
const rnd=s=>()=>((s=Math.imul(s^s>>>15,1|s)+0x6D2B79F5|0,(s^s>>>14)>>>0)/4294967296);
function MOS(x,y,w,h,c,cols,seed=1){const o=U,b=el('div',{left:px(x),top:px(y),width:px(w),height:px(h),overflow:'hidden',background:cols[0]});U=b;const r=rnd(seed);for(let j=0;j*c<h;j++)for(let i=0;i*c<w;i++){const q=r();if(q>.45)R(i*c,j*c,c+.2,c+.2,cols[1+Math.floor(r()*(cols.length-1))])}U=o;return b}
const MV=[C.vio,'#7A48F5','#5F2BE0','#6A34EE',C.ind],MA=[C.amb,C.honey,'#FFA80A','#FFBC45',C.mari],MD=[C.deep,'#3A138F','#4F20B8',C.plum];
const tag=(x,y,t,b,c=C.ink,s=11)=>{R(x,y,1,1,b);const box=U.lastChild,e=T(x+s*.75,y+s*1.42,s,t,{f:'m',c});box.style.width=px(e.W+s*1.5);box.style.height=px(s*2.05);return e.W+s*1.5};
const src=(t,c=C.g,x=40,y=535)=>T(x,y,13,t,{f:'m',c});
const dates=(x,y,s,d,v,p)=>d.forEach((t,i)=>{const b=(p||[C.ink,C.vio,C.amb])[i];v?R(x,y+i*s,s,s,b):R(x+i*s,y,s,s,b);T(x+(v?0:i*s)+s/2,y+(v?i*s:0)+s*.68,s*.52,t,{c:i==2||b==C.lav?C.ink:'#fff',a:'c'})});
const node=(x,y)=>R(x-3,y-3,6,6,C.ink), wire=(x,y,w,h)=>R(x,y,w||1.4,h||1.4,C.iris);
const handles=(x,y,w,h)=>[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].forEach(([a,b])=>R(a-4,b-4,8,8,C.ink));
const GP=(l='#17131D0d',n=26)=>`repeating-linear-gradient(0deg,${l} 0 1px,transparent 1px ${n}px),repeating-linear-gradient(90deg,${l} 0 1px,transparent 1px ${n}px)`;
const arc=(x0,y0,x1,y1,h,n,s,c)=>{for(let i=0;i<=n;i++){const t=i/n;R(x0+(x1-x0)*t-s/2,y0+(y1-y0)*t-4*h*t*(1-t)-s/2,s,s,c,{opacity:.25+.75*t})}};
const ST='#00000000';
const table=(x,y,s)=>{const o=U,e=el('div',{left:px(x),top:px(y),width:0,height:0,transform:`scale(${s})`,transformOrigin:'0 0'});U=e;R(0,0,300,9,'#fff');R(0,9,300,7,C.ink);R(148,-26,4,26,'#ffffffcc');R(20,16,7,60,C.ink);R(273,16,7,60,C.ink);U=o};
const track=(y,h,n,c=C.vio)=>{R(0,y,1000,h,c);for(let i=0;i<=n;i++)R(0,y+i*h/n-1,1000,2,'#ffffff70')};
