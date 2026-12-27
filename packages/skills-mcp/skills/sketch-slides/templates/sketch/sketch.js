// Hand-drawn helpers on rough.js. Coordinates are pixels on a 1920x1080 page. What you call first is drawn first.
// The skill lists every helper; draw.js turns the calls into pencil strokes.
const NS='http://www.w3.org/2000/svg', W=1920, H=1080;
const svg=document.getElementById('board');
const slides=[]; let cur=null;
/** One 1920x1080 page of the board. draw: seconds the drawing takes. hold: seconds the finished page stays. */
function slide(fn,{draw=12,hold=4}={}){const g=document.createElementNS(NS,'g');g.setAttribute('transform',`translate(${slides.length*W} 0)`);
  svg.appendChild(g);cur={g,x:slides.length*W,nodes:[],draw,hold};slides.push(cur);fn();}
const rc=rough.svg(svg);
const FONT='"Chalkboard SE","Chalkboard","Comic Neue","Comic Sans MS",cursive';
const INK='#1e1e1e', MUTE='#5c5f66';
const C={blue:['#1971c2','#a5d8ff'],violet:['#6741d9','#d0bfff'],green:['#2f9e44','#b2f2bb'],
  amber:['#e67700','#ffec99'],red:['#e03131','#ffc9c9'],gray:['#495057','#e9ecef']};
let seed=7; const S=()=>++seed;
const add=n=>(cur.g.appendChild(n),cur.nodes.push(n),n);
function text(x,y,str,o={}){
  const {size=28,color=INK,anchor='middle',bold=false,halo=false}=o;
  const lines=String(str).split('\n'), lh=size*1.25; let first;
  lines.forEach((l,i)=>{ if(!l) return; const t=document.createElementNS(NS,'text');
    const at={'font-family':FONT,'font-size':size,'font-weight':bold?700:400,fill:color,'text-anchor':anchor,
      x,y:y+(i-(lines.length-1)/2)*lh+size*.35};
    if(halo)Object.assign(at,{stroke:'#fff','stroke-width':12,'stroke-linejoin':'round','paint-order':'stroke'});
    for(const k in at)t.setAttribute(k,at[k]); t.textContent=l; t._size=size; add(t); first=first||t;});
  return first;
}
const rr=(x,y,w,h,r)=>`M${x+r} ${y}L${x+w-r} ${y}Q${x+w} ${y} ${x+w} ${y+r}L${x+w} ${y+h-r}Q${x+w} ${y+h} ${x+w-r} ${y+h}L${x+r} ${y+h}Q${x} ${y+h} ${x} ${y+h-r}L${x} ${y+r}Q${x} ${y} ${x+r} ${y}Z`;
function shape(d,c,o={}){const [st,fi]=C[c];
  return add(rc.path(d,{stroke:st,strokeWidth:2.6,roughness:1.3,bowing:1,seed:S(),fill:o.nofill?undefined:fi,
    fillStyle:o.fill||'hachure',fillWeight:2.4,hachureGap:7,hachureAngle:-41,preserveVertices:true,...o.raw}));}
function label(cx,cy,title,sub,o={}){
  const ts=o.ts||34, ss=o.ss||28, tl=title.split('\n').length, sl=sub?sub.split('\n').length:0;
  const th=tl*ts*1.25, sh=sl*ss*1.25, gap=sub?4:0, top=cy-(th+gap+sh)/2;
  const n=cur.nodes.length; text(cx,top+th/2,title,{size:ts,bold:true}); if(sub) text(cx,top+th+gap+sh/2,sub,{size:ss});
  for(const t of cur.nodes.slice(n)){const b=t.getBBox();if(b.width>(o.fitW||1e9)-16||th+gap+sh>(o.fitH||1e9)-12)console.error(`sketch: "${t.textContent}" does not fit its shape on slide ${slides.length}; make the shape bigger or the words fewer`);}
}
function box(x,y,w,h,c,title,sub,o={}){shape(rr(x,y,w,h,o.r??18),c,o);if(title)label(x+w/2,y+h/2,title,sub,{fitW:w,fitH:h,...o});}
function oval(cx,cy,w,h,c,title,sub,o={}){const [st,fi]=C[c];
  add(rc.ellipse(cx,cy,w,h,{stroke:st,strokeWidth:2.6,roughness:1.1,seed:S(),fill:fi,fillStyle:'hachure',fillWeight:2.4,hachureGap:7}));if(title)label(cx,cy,title,sub,{fitW:w*.86,fitH:h*.86,...o});}
function diamond(cx,cy,w,h,c,title,o={}){shape(`M${cx} ${cy-h/2}L${cx+w/2} ${cy}L${cx} ${cy+h/2}L${cx-w/2} ${cy}Z`,c,o);if(title)label(cx,cy,title,null,{fitW:w*.72,fitH:h*.72,...o});}
function region(x,y,w,h,name){add(rc.path(rr(x,y,w,h,28),{stroke:'#868e96',strokeWidth:2.2,roughness:1,seed:S(),strokeLineDash:[12,10],disableMultiStroke:true}));
  if(name)text(x+28,y+32,name,{size:28,color:MUTE,anchor:'start'});}
function head(x,y,a,color){for(const d of[2.65,-2.65])add(rc.line(x,y,x+20*Math.cos(a+d),y+20*Math.sin(a+d),{stroke:color,strokeWidth:2.8,roughness:.7,seed:S()}));}
function arrow(pts,o={}){const color=o.color||INK;
  const raw={stroke:color,strokeWidth:2.8,roughness:.9,bowing:.8,seed:S(),...(o.dash?{strokeLineDash:[12,9],disableMultiStroke:true}:{})};
  let a;
  if(o.curve){const [p,c,q]=pts;add(rc.path(`M${p[0]} ${p[1]}Q${c[0]} ${c[1]} ${q[0]} ${q[1]}`,raw));a=Math.atan2(q[1]-c[1],q[0]-c[0]);head(q[0],q[1],a,color);}
  else{let d=`M${pts[0]}`;for(let i=1;i<pts.length;i++){const p=pts[i],n=pts[i+1];
      if(n){const q=pts[i-1],r=20,u=(m,k)=>{const L=Math.hypot(k[0]-m[0],k[1]-m[1]);return[m[0]+(k[0]-m[0])*r/L,m[1]+(k[1]-m[1])*r/L]};d+=`L${u(p,q)}Q${p} ${u(p,n)}`;}else d+=`L${p}`;}
    add(rc.path(d.replace(/,/g,' '),raw));const p=pts.at(-2),q=pts.at(-1);if(!o.nohead)head(q[0],q[1],Math.atan2(q[1]-p[1],q[0]-p[0]),color);}
  if(o.label)text(o.at[0],o.at[1],o.label,{size:o.size||28,color:o.color||INK,anchor:o.anchor||'middle',halo:true});
}
function line(a,b,o={}){add(rc.line(...a,...b,{stroke:o.color||INK,strokeWidth:o.width||2.8,roughness:.9,seed:S(),...(o.dash?{strokeLineDash:[12,9],disableMultiStroke:true}:{})}));}
/** The page's claim, written first. */
function title(s){const t=text(80,88,s,{size:56,bold:true,anchor:'start'});if(t.getBBox().width>1760)console.error(`sketch: the title of slide ${slides.length} is wider than the page`);}
function person(cx,cy){const k={stroke:INK,strokeWidth:3,roughness:1.1};
  add(rc.circle(cx,cy-75,64,{...k,seed:S(),fill:'#ffec99',fillStyle:'solid'}));
  for(const l of[[0,-42,0,40],[0,-15,-44,18],[0,-15,44,18],[0,40,-34,98],[0,40,34,98]])add(rc.line(cx+l[0],cy+l[1],cx+l[2],cy+l[3],{...k,seed:S()}));}
