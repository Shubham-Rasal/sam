// Draws what Excalidraw draws, on the same engine (rough.js) with the same numbers: 2 px lines, 1 px hatching every
// 8 px, corners of a quarter of the short side up to 32 px, 25 px arrowheads, one roughness, Excalifont at one weight.
// Units are Excalidraw's pixels. The whole board is enlarged by ZOOM, so never scale one part on its own.
const NS='http://www.w3.org/2000/svg', ZOOM=1.4, W=1920/ZOOM, H=1080/ZOOM;   // a page is 1371 x 771 units
const svg=document.getElementById('board');
svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
const slides=[]; let cur=null;
/** One page of the board. draw: seconds the drawing takes. hold: seconds the finished page stays. */
function slide(fn,{draw=12,hold=4}={}){const g=document.createElementNS(NS,'g');g.setAttribute('transform',`translate(${slides.length*W} 0)`);
  svg.appendChild(g);cur={g,x:slides.length*W,nodes:[],draw,hold};slides.push(cur);fn();}
const rc=rough.svg(svg), gen=rough.generator();
const INK='#1e1e1e', GRAY='#868e96', MUTE='#6c737a';   // MUTE is Excalidraw's gray, darkened until small words pass the contrast check
// [outline, fill]: Excalidraw's palette, shades 5 and 2
const C={red:['#e03131','#ffc9c9'],green:['#2f9e44','#b2f2bb'],blue:['#1971c2','#a5d8ff'],yellow:['#f08c00','#ffec99'],orange:['#e8590c','#ffd8a8'],
  violet:['#6741d9','#d0bfff'],pink:['#c2255c','#fcc2d7'],teal:['#099268','#96f2d7'],gray:['#343a40','#e9ecef'],black:[INK,'#e9ecef']};
const ink=c=>C[c]?C[c][0]:c||INK;
let seed=7; const S=()=>++seed;
const problem=m=>console.error(`sketch: slide ${slides.length}: ${m}`);
const add=n=>(cur.g.appendChild(n),cur.nodes.push(n),n);
const width=(s,size)=>[...s].reduce((w,c)=>w+(ADV[c]??600),0)*size/1000;
/** Excalidraw's stroke settings. Dashed lines are drawn once and half a pixel wider, as it does. */
const pen2=(color,o={})=>({stroke:color,strokeWidth:o.dash?2.5:2,roughness:o.rough??1,seed:S(),fillWeight:1,hachureGap:8,disableMultiStroke:!!o.dash,
  ...(o.dash?{strokeLineDash:[8,10]}:{})});
const calm=(w,h)=>Math.max(w,h)<50?.5:1;                       // short lines wobble less

function text(x,y,str,o={}){
  const {size=20,color=INK,anchor='start'}=o, lines=String(str).split('\n'), lh=size*1.25; let w=0;
  lines.forEach((l,i)=>{ if(!l) return; const t=document.createElementNS(NS,'text'), lw=width(l,size), top=y+(i-lines.length/2)*lh;
    const at={'font-family':'Excalifont','font-size':size,fill:ink(color),'text-anchor':anchor,x,y:top+size*.881};
    for(const k in at)t.setAttribute(k,at[k]); t.textContent=l; t._size=size;
    t._box={x:anchor==='middle'?x-lw/2:anchor==='end'?x-lw:x,y:top,width:lw,height:lh}; w=Math.max(w,lw); add(t);});
  const left=anchor==='middle'?x-w/2:anchor==='end'?x-w:x;
  if(left<20||left+w>W-20||y-lines.length*lh/2<10||y+lines.length*lh/2>H-10)problem(`"${lines[0]}" runs off the page`);
  return{x:left,y:y-lines.length*lh/2,w,h:lines.length*lh};
}
/** Words inside a shape: one size, one weight, centred, however many lines. */
function inside(cx,cy,words,maxW,maxH,o){ if(!words)return; const size=o.size||20, ls=words.split('\n'), w=Math.max(...ls.map(l=>width(l,size)));
  if(w>maxW||ls.length*size*1.25>maxH)problem(`"${ls[0]}" does not fit its shape (${Math.round(w)}x${ls.length*size*1.25} in ${Math.round(maxW)}x${Math.round(maxH)}); make the shape bigger or the words fewer`);
  text(cx,cy,words,{size,anchor:'middle',color:o.color}); }
const fillOf=(c,o)=>o.fill==='none'?{}:{fill:C[c][1],fillStyle:o.fill==='solid'?'solid':'hachure'};

function box(x,y,w,h,c,words,o={}){
  const s=Math.min(w,h), r=s<=128?s/4:32;
  add(rc.path(`M${x+r} ${y} L${x+w-r} ${y} Q${x+w} ${y}, ${x+w} ${y+r} L${x+w} ${y+h-r} Q${x+w} ${y+h}, ${x+w-r} ${y+h} L${x+r} ${y+h} Q${x} ${y+h}, ${x} ${y+h-r} L${x} ${y+r} Q${x} ${y}, ${x+r} ${y}`,
    {...pen2(C[c][0],o),...fillOf(c,o),preserveVertices:true}));
  inside(x+w/2,y+h/2,words,w-10,h-10,o); return{x,y,w,h};
}
function oval(cx,cy,w,h,c,words,o={}){
  add(rc.ellipse(cx,cy,w,h,{...pen2(C[c][0],o),...fillOf(c,o),curveFitting:1}));
  inside(cx,cy,words,w*.8,h*.72,o); return{x:cx-w/2,y:cy-h/2,w,h};
}
function diamond(cx,cy,w,h,c,words,o={}){
  const a=w/2,b=h/2,u=a/4,v=b/4,T=[cx,cy-b],R=[cx+a,cy],B=[cx,cy+b],L=[cx-a,cy];
  add(rc.path(`M${T[0]+u} ${T[1]+v} L${R[0]-u} ${R[1]-v} C${R} ${R} ${R[0]-u} ${R[1]+v} L${B[0]+u} ${B[1]-v} C${B} ${B} ${B[0]-u} ${B[1]-v} L${L[0]+u} ${L[1]+v} C${L} ${L} ${L[0]+u} ${L[1]-v} L${T[0]-u} ${T[1]+v} C${T} ${T} ${T[0]+u} ${T[1]+v}`.replace(/,/g,' '),
    {...pen2(C[c][0],o),...fillOf(c,o),preserveVertices:true}));
  inside(cx,cy,words,w*.68,h*.62,o); return{x:cx-a,y:cy-b,w,h};
}
function region(x,y,w,h,name){
  add(rc.path(`M${x+32} ${y} L${x+w-32} ${y} Q${x+w} ${y}, ${x+w} ${y+32} L${x+w} ${y+h-32} Q${x+w} ${y+h}, ${x+w-32} ${y+h} L${x+32} ${y+h} Q${x} ${y+h}, ${x} ${y+h-32} L${x} ${y+32} Q${x} ${y}, ${x+32} ${y}`,
    {...pen2(GRAY,{dash:true}),preserveVertices:true}));
  if(name)text(x+24,y+24,name,{color:MUTE}); return{x,y,w,h};
}
const GAP=6;                                                   // the space Excalidraw leaves between an arrow and a shape
function anchorAt(p){ if(!p||typeof p[0]!=='object')return p; const[s,side,t=.5]=p;
  return side==='left'?[s.x-GAP,s.y+s.h*t]:side==='right'?[s.x+s.w+GAP,s.y+s.h*t]:side==='top'?[s.x+s.w*t,s.y-GAP]:[s.x+s.w*t,s.y+s.h+GAP];}
/** A line through the points: straight for two, one loose curve for more. An end can be a point or [shape, side, 0..1 along it]. */
function arrow(points,o={}){
  const pts=points.map(anchorAt), color=ink(o.color), xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
  const opt=pen2(color,{dash:o.dash,rough:calm(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))});
  const d=gen.curve(pts,opt), g=add(rc.draw(d)), ops=d.sets[0].ops;
  if(o.head!==false){                                          // Excalidraw's getArrowheadPoints, for its "arrow" head
    const e=ops.at(-1).data, q=ops.at(-2).data.slice(-2), at=k=>.343*e[4+k]+.441*e[2+k]+.189*e[k]+.027*q[k], tip=[e[4],e[5]];
    const dx=tip[0]-at(0), dy=tip[1]-at(1), n=Math.hypot(dx,dy), last=pts.at(-2), size=Math.min(25,Math.hypot(pts.at(-1)[0]-last[0],pts.at(-1)[1]-last[1])/2);
    const ang=(20+10*Math.max(0,Math.min(1,(25-size)/15)))*Math.PI/180, back=[-dx/n*size,-dy/n*size];
    for(const a of[-ang,ang])add(rc.line(tip[0]+back[0]*Math.cos(a)-back[1]*Math.sin(a),tip[1]+back[0]*Math.sin(a)+back[1]*Math.cos(a),...tip,{...opt,strokeLineDash:undefined}));
  }
  if(o.label){                                                 // on the line, with the line cut around it
    const p=document.createElementNS(NS,'path');p.setAttribute('d',g.querySelector('path').getAttribute('d').split(/(?=M)/)[0]);
    const len=p.getTotalLength(), m=p.getPointAtLength(len*(o.at??.5)), ls=o.label.split('\n'), w=Math.max(...ls.map(l=>width(l,20)))+10, h=ls.length*25+4;
    const a=p.getPointAtLength(len*(o.at??.5)-2), b=p.getPointAtLength(len*(o.at??.5)+2), along=Math.abs(b.x-a.x)>Math.abs(b.y-a.y)?w:h;
    if(along>len*.72)problem(`the label "${ls[0]}" hides its arrow; make the arrow longer or the label shorter`);
    const id=`cut${S()}`, k=document.createElementNS(NS,'mask');k.id=id;
    for(const[n,v]of Object.entries({maskUnits:'userSpaceOnUse',x:-50,y:-50,width:W+100,height:H+100}))k.setAttribute(n,v);
    k.innerHTML=`<rect x="-50" y="-50" width="${W+100}" height="${H+100}" fill="#fff"/><rect x="${m.x-w/2}" y="${m.y-h/2}" width="${w}" height="${h}" fill="#000"/>`;
    cur.g.appendChild(k);g.setAttribute('mask',`url(#${id})`);
    text(m.x,m.y,o.label,{anchor:'middle',color});
  }
}
function line(a,b,o={}){const p=anchorAt(a),q=anchorAt(b);add(rc.line(...p,...q,pen2(ink(o.color),{dash:o.dash,rough:calm(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))})));}
function strike(t,color='red'){line([t.x-4,t.y+t.h*.56],[t.x+t.w+4,t.y+t.h*.52],{color});}
/** What the page says, as a big heading. */
function title(words,o={}){return text(o.x??60,o.y??64,words,{size:o.size||40});}
function person(cx,cy){
  add(rc.ellipse(cx,cy-52,44,44,{...pen2(INK),fill:C.yellow[1],fillStyle:'solid',curveFitting:1}));
  for(const l of[[0,-29,0,28],[0,-10,-30,12],[0,-10,30,12],[0,28,-23,68],[0,28,23,68]])add(rc.line(cx+l[0],cy+l[1],cx+l[2],cy+l[3],pen2(INK)));
  return{x:cx-34,y:cy-76,w:68,h:146};
}
