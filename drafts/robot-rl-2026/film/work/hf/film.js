// 31 storyboard frames as 30 moving scenes. b = beats since the scene began, t = seconds.
const full=[0,0,1000,563], paper=()=>R(0,0,1000,563,C.paper);
const hop=(e,b,a=5)=>-Math.abs(Math.sin(b*Math.PI))*a;

// 1-2 · first steps, fall, get up
SH('f01',10,()=>{paper();let blocks,drone,run,s1,s2,s3,bub,neg,plus,rub;
 const W=G(0,0,()=>{R(-300,372,2400,1,'#17131D18');
  drone=G(120,140,()=>S('drone',86,118,4.4));
  const bk=(x,y,w,h,c,at,r,o={})=>({at,r,x,g:G(x+w/2,y+h/2,()=>R(x,y,w,h,c,o))});
  blocks=[bk(120,288,84,84,C.lav,1.1,-80,{clipPath:'polygon(58% 0,100% 22%,80% 100%,26% 99%,0 42%)'}),bk(246,322,50,50,C.vio,-.5,40),bk(296,347,25,25,C.amb,-.1,-120),bk(246,272,50,50,C.lav,.35,30),bk(218,348,24,24,C.pink,.8,200),
   bk(543,340,32,32,C.deep,-.9,90),bk(640,306,66,66,C.vio,-.3,-60),bk(706,339,33,33,C.honey,.2,100),bk(905,322,50,50,C.lav,.5,60),bk(955,347,25,25,C.amb,.7,-90)];
  run=foot('run',0,372,5.4);run.style.transformOrigin='50% 100%';
  s1=foot('down',785,376,5.6);s2=foot('stand',921,372,5.6);s3=foot('cheer',1093,372,5.6);[s1,s2,s3].forEach(e=>e.style.transformOrigin='50% 100%');
  bub=G(585,226,()=>{S('bub',560,172,6);T(599,203,21,'oh no',{a:'c'})});
  neg=TILE(546,262,88,42,C.coral,'−1',27,'#fff');plus=TILE(1049,196,88,42,C.amb,'+1',27)});
 const tg=TAG(40,40,'TRY 1',C.ink,'#fff',17);
 cue(3,'tick',.8);cue(3.5,'pop',.7);cue(6,'thud',1);cue(6.35,'fail',.8);cue(7,'step',.6);cue(7.5,'step',.7);cue(8,'coin',1);cue(9.8,'whoosh',.8);[-.1,.3,.6].forEach((x,i)=>cue(.5+x+.4,'step',.35));for(let i=0;i<8;i++)cue(6.5+i*.18,'click',.25);
 return(b,t)=>{const pan=P(b,6.05,1.5),sh=kick(b,6,3.2),out=P(b,9.75,1.2,inQ);
  set(W,{x:-lp(0,333,pan)+Math.sin(b*40)*9*sh,y:Math.cos(b*47)*12*sh+out*900});
  blocks.forEach((k,i)=>{const p=cl((b-k.at+.9)/1.9),land=b>k.at+1;let y=-420*(1-bo(p)),r=k.r*(1-ex(p)),x=0;
   if(i==5&&b>3){const u=b-3;x=150*ex(cl(u/2));y=-Math.abs(Math.sin(cl(u/1.6)*Math.PI*2))*46*(1-cl(u/1.6));r=360*ex(cl(u/1.8))}
   if(b>6){const u=b-6;y-=Math.max(0,Math.sin(cl(u/.8)*Math.PI))*(16+i*4%23)}set(k.g,{x,y,r})});
  set(drone,{x:b*62-20,y:Math.sin(b*1.7)*12,r:Math.sin(b*1.7+1)*4});
  // rookie
  if(b<3){RUN(run,t);set(run,{x:lp(70,496,b/3),y:hop(run,b*2,7)})}
  else if(b<6){pose(run,'run');const f=P(b,5.35,.65,inQ),l=P(b,3,1.6);set(run,{x:lp(496,524,l)+f*21,y:-f*26,r:lp(0,21,l)+Math.sin(b*9)*1.6*(b<5.35)+f*69})}
  else{pose(run,'down');const u=b-6;set(run,{x:545,y:-26-Math.abs(Math.sin(cl(u/.7)*Math.PI))*18,r:90})}
  pop(bub,b,3.4);if(b>=5.6)vis(bub,0);pop(neg,b,6.1);if(b>6.1&&b>7.3)vis(neg,b<9.8);
  const st=(e,at,x0,r0,r1,o)=>{const p=P(b,at,.5);vis(e,b>=at);set(e,{x:lp(x0,0,p),y:-Math.sin(p*Math.PI)*24,r:lp(r0,r1,p)+(at==7.5?Math.sin(b*8)*3*kick(b,7.5,1):0),o:b>at+.5?o:1})};
  st(s1,7,-140,90,46,.32);st(s2,7.5,-136,46,-14,.55);st(s3,8,-172,-14,0,1);if(b>8.4)set(s3,{y:hop(s3,b,20)});
  pop(plus,b,8.05);if(b>8.4)set(plus,{y:hop(s3,b,20)});
  tg.t('TRY '+nf(b<6.4?1:lp(1,2048,P(b,6.4,1.6,x=>x**3))));pop(tg,b,.3);if(b>6.4&&b<8.3)set(tg,{y:(Math.floor(b*12)%2)*2});vis(tg,b<9.9&&b>=.3)}},.6);

// 3 · title row
SH('f03',6,()=>{const y=293,b0=252;let x=126;const it=[];
 const t=(s,at)=>{const e=TL(x,y,34,s,{b:400});it.push({e,x,w:e.W+14,at,k:0});x+=e.W+14};
 const g=(s,c,at,k=C.ink)=>{const n=x;const e=BX(x,b0,1,58,c,()=>T(n+16,y-1,26,s,{f:'m',c:k}));const w=e.r.W+32;it.push({e,x,w,at,k:1});x+=w;return w};
 t('Robots',.2);g('2026',C.amb,.8);const d=G(x+29,281,()=>Q(x+29,281,42,45,C.deep));it.push({e:d,x,w:70,at:1.15,k:2});x+=70;t('a year of',1.4);g('TRIAL',C.lav,2);g('+',C.pink,2.4);const ew=g('ERROR',C.vio,2.8,'#fff');MEM.err=[500-ew/2,b0,ew,58];
 const tot=x-126;[.8,2,2.4,2.8].forEach((a,i)=>cue(a,i==3?'pock':'tick',.8));cue(1.15,'pop',.6);for(let i=0;i<6;i++)cue(4.5+i*.16,'tick',.45);
 return b=>{const col=it.map((k,i)=>i<6?P(b,4.45+i*.16,.55,io):0);let w=0;it.forEach((k,i)=>w+=k.w*(1-col[i]));let X=500-w/2;
  it.forEach((k,i)=>{const c=1-col[i];if(k.k==0){drop(k.e,b,k.at);set(k.e,{x:X-k.x});k.e.style.clipPath=`inset(-60% ${(col[i]*100).toFixed(1)}% -60% -5%)`;vis(k.e,c>.02)}
   if(k.k==1)rect(k.e,[X,b0,k.w*c*P(b,k.at,.6),58]);
   if(k.k==2){const p=P(b,k.at,.8);vis(k.e,b>=k.at&&c>.05);set(k.e,{x:X-k.x,r:-180*(1-p)+col[i]*180,s:p*c})}X+=k.w*c});
  it[6].e.r.style.opacity=b>5.7?0:1}},0);

// 4 · try, score, adjust
SH('f04',3,()=>{paper();const sq=R(...MEM.err,C.vio),ln=[];[192,280,369].forEach(y=>ln.push([R(323,y,354,.7,'#ffffff40'),1]));[411,500,588].forEach(x=>ln.push([R(x,104,.7,354,'#ffffff40'),0]));
 const cs=[C.iris,C.ind,C.amb,C.iris,C.amb,C.ind];
 const LY=[[[323,104,177,88],[500,192,177,88],[323,280,88,89],[588,280,89,178],[411,369,89,89],[588,104,89,44]],[[411,104,266,44],[323,192,88,177],[500,192,88,44],[411,369,177,89],[588,280,89,44],[323,414,88,44]],[[323,104,88,44],[411,192,133,44],[544,236,89,44],[544,280,133,44],[456,369,132,45],[323,414,88,44]]];
 const r=cs.map((c,i)=>R(...LY[0][i],c)),DQ=[[[588,280],[411,192],[500,414]],[[323,192],[588,369],[411,280]],[[411,170],[500,325],[588,192]]];
 const q=[G(0,0,()=>Q(0,0,32,45,C.pink)),G(0,0,()=>Q(0,0,63,45,C.pink)),G(0,0,()=>Q(0,0,18,45,'#fff'))];
 const L=[['TRY',411,170],['SCORE',588,192],['ADJUST',500,325]].map(([t,x,y],i)=>{const X=[226,712,712][i],Y=[158,180,313][i];const l=i?R(x+20,y,X-x-20,1,C.ink):R(X+44,y,x-X-66,1,C.ink);l.style.transformOrigin=i?'0 50%':'100% 50%';return[l,TAG(X,Y,t,[C.ink,C.amb,C.lav][i],i?C.ink:'#fff',13)]});
 cue(0,'whoosh',.6);[.5,1.1,1.7].forEach(a=>cue(a,'pop',.7));[1,2].forEach(a=>cue(a,'tick',.6));
 return b=>{const T_=[323,104,354,354],p=P(b,0,1);rect(sq,LR(MEM.err,T_,p));ln.forEach(([e,h],i)=>set(e,{sx:h?P(b,.35+i*.06,.6):1,sy:h?1:P(b,.35+i*.06,.6)}));
  const m=(A,i)=>b<1?A[0][i]:b<2?LR(A[0][i],A[1][i],P(b,1,.7)):LR(A[1][i],A[2][i],P(b,2,.7));
  r.forEach((e,i)=>{rect(e,m(LY,i));const u=P(b,.3+i*.05,.5);vis(e,u>0);e.style.clipPath=`inset(0 ${100-u*100}% 0 0)`});
  q.forEach((e,i)=>{const[x,y]=m(DQ,i);set(e,{x,y,s:sp((b-.55-i*.08)*1.3),r:90*P(b,1,.7)+90*P(b,2,.7)})});
  L.forEach(([l,g],i)=>{const a=.5+i*.6;set(l,{sx:P(b,a,.5)});pop(g,b,a+.1);if(b>3)vis(g,0),vis(l,0)})}},.8);

// 5 · fail, score, try again
SH('f05',4,()=>{const v=BX(323,104,354,354,C.vio,()=>{});U=v.in;const i1=R(0,221,705,48,C.ind),i2=R(705,172,295,49,C.ind),d1=R(0,269,705,294,C.deep),d2=R(705,221,295,342,C.deep);U=v.parentNode;
 v.in.style.left='0px';v.in.style.top='0px';
 const h=TL(40,62,25,'Reinforcement learning',{c:'#fff'}),a=TL(960,394,124,'Fail. Score.',{c:'#fff',a:'r'}),c=TL(960,517,124,'Try again.',{c:'#fff',a:'r'});
 const tl=[['−1',C.coral,'#fff'],['−1',C.coral,'#fff'],['+1',C.amb,C.ink]].map(([t,b,c],i)=>TILE(934,i*54,66,54,b,t,28,c));
 cue(0,'whoosh',.9);cue(.75,'thud',.7);cue(1.5,'pock',.8);cue(2.25,'pock',.8);cue(.8,'fail',.45);cue(1.55,'fail',.45);cue(3,'coin',.8);
 return b=>{const p=P(b,0,.85);rect(v,LR([323,104,354,354],full,p));const e=(x,a)=>P(b,a,1.3);rect(d1,[0,lp(563,269,e(0,.05)),705,300]);rect(d2,[705,lp(563,221,e(0,.2)),295,345]);rect(i1,[lp(705,0,e(0,.25)),lp(563,221,e(0,.05)),705,48]);rect(i2,[lp(1000,705,e(0,.4)),lp(563,172,e(0,.2)),295,49]);
  drop(h,b,.3,{g:.02});drop(a,b,i=>i<6?.75+i*.05:1.5+(i-6)*.05,{h:.6});drop(c,b,2.25,{h:.6});tl.forEach((g,i)=>{const u=b-[.75,1.5,3][i];vis(g,u>=0);set(g,{x:90*(1-P(u,0,.5))})})}},.02);

// 6 · 200,000 worlds
SH('f06',5,()=>{const r=rnd(7),cs=[C.lav,C.honey,C.mist,'#fff',C.mist,'#fff'],ce=[];
 const W=G(525,281.6,()=>{R(-600,-400,2200,1400,C.haze);for(let j=-2;j<13;j++)for(let i=-3;i<23;i++){const x=i*50,y=j*51.2,me=i==10&&j==5;R(x+1,y+1,48,49.2,me?C.vio:cs[Math.floor(r()*6)]);const e=foot('stand',x+25,y+47,2.1);ce.push([e,me?6:Math.floor(r()*10),8+r()*3])}});
 const card=BX(200,156,600,256,C.paper,()=>[T(500,268,116,'1',{a:'c'}),T(500,318,30,'practice world',{a:'c'}),T(500,374,13,'FIGURE, HELIX 02 BODY CONTROLLER, JAN 2026',{f:'m',a:'c',c:C.g})]),h=HND(200,156,600,256);
 cue(0,'whoosh',.7);cue(1,'whoosh',.7);cue(1.5,'pop',.7);for(let i=0;i<7;i++)cue(1.7+i*.14,'click',.3);cue(2.75,'pock',.9);
 return(b,t)=>{const z=Math.exp(b<1?lp(Math.log(21.5),Math.log(5.5),P(b,0,1.1)):lp(Math.log(5.5),0,P(b,1,1.5)));set(W,{s:z*lp(1.1,1,P(b,1,3)),x:-25,y:0});
  ce.forEach(([e,k,hz],i)=>{const n=(Math.floor(t*hz)+k)%10,d=n>5&&n<8;pose(e,d?'down':n==8?'stand':n==9?'cheer':n%2?'run':'run2');set(e,d?{r:n==6?90:78,y:4}:{})});
  const p=P(b,1.5,.8);rect(card,[lp(500,200,p),lp(284,156,p),600*p,256*p]);card.style.boxShadow='0 0 0 1px '+C.ink;card.in.style.left=-lp(500,200,p)+'px';card.in.style.top=-lp(284,156,p)+'px';h.forEach((g,i)=>pop(g,b,2.2+i*.06));
  const n=Math.exp(lp(0,Math.log(200000),P(b,1.6,1.15,x=>x)));txt(card.r[0],b>=2.75?'200,000+':nf(n));txt(card.r[1],n<1.5?'practice world':'practice worlds, all at once')}},.02);

// 7 · faster worlds
SH('f07',6,()=>{paper();const mo=BX(40,123,206,316,'',()=>{MOS(40,123,206,316,34.4,MV,4);S('chip',87,196,8)});
 const mi=BX(246,123,470,316,C.mist,()=>{R(246,123,22,316,C.amb);T(263,423,15,'Newton 1.0',{f:'m',v:1});const h=TL(290,180,54,'Faster worlds');const a=T(290,322,122,'252×'),b=T(566,322,48,'475×',{c:C.vio});const c=T(290,352,16,'quicker walking sims'),d=T(566,352,16,'quicker hand sims',{c:C.vio});const n=['NVIDIA’S FIGURES: MUJOCO WARP VS MJX,','ONE RTX PRO 6000 GPU. MARCH 2026'].map((l,i)=>T(290,402+i*15,12,l,{f:'m',c:C.g}));return{h,a,b,c,d,n}});
 const rb=[];const ink=BX(716,123,244,316,C.ink,()=>{const g=rnd(3);return G(716,123,()=>{for(let j=0;j<11;j++)for(let i=0;i<6;i++){const q=g();const c=R(728+i*37.5,135+j*42,34,38,q<.2?C.vio:q<.3?C.amb:'#2a2434');const e=foot('stand',745+i*37.5,169+j*42,1.75);rb.push([e,c,Math.floor(g()*8),q])}})});
 const inn=ink.r;cue(0,'whoosh',.8);cue(.75,'whoosh',.6);cue(1.6,'pop',.5);cue(2,'pock',.9);cue(2.75,'pock',.8);
 return(b,t)=>{const p=P(b,0,1),q=P(b,.75,1.2),m=P(b,1.4,1.1),off=P(b,6,1.2)*1100;const x=lp(lp(0,378,p),716,q),w=lp(1000,244,p),y=lp(0,123,p),h=lp(563,316,p);rect(ink,[x+off,y,w,h]);set(inn,{s:w/244});
  const mx=lp(378,246,q),ox=lp(0,0,m);rect(mi,[mx+off,123,q>0?x-mx:0,316]);rect(mo,[lp(246,40,m),123,lp(0,206,m),316]);if(b>6)vis(mo,0);
  const v=mi.r;drop(v.h,b,1.35,{g:.04});const c=P(b,1.7,1.6);vis(v.a,b>1.7);txt(v.a,Math.round(lp(1,252,c))+'×');const c2=P(b,2.6,1.3);vis(v.b,b>2.6);txt(v.b,Math.round(lp(1,475,c2))+'×');wipeT(v.c,b,1.9);wipeT(v.d,b,2.8);wipes(v.n,b,2);
  rb.forEach(([e,c,k,qv],i)=>{const n=(Math.floor(t*11)+k)%8;pose(e,n>6?'cheer':n%2?'run':'run2')})}},1.2);

// 8 · Ace
SH('f08',6,()=>{let arm,pad,tb,opp,op2,ball,tr=[];const wall=G(0,0,()=>{});U=wall;
 const top=BX(40,123,206,316,'',()=>{MOS(31,-6,938,330,47,MV,11);tb=G(0,0,()=>table(390,228,1.3));arm=G(300,240,()=>{S('arm',236,100,10);pad=G(352,240,()=>S('paddle',338,196,4.6,{s:{transform:'rotate(24deg)'}}))});opp=G(856,316,()=>{foot('stand',856,316,8.6);op2=G(800,240,()=>S('paddle',774,196,4.2,{s:{transform:'rotate(-30deg)'}}))});for(let i=0;i<9;i++)tr.push(R(-5,-5,9,9,C.amb));ball=R(-8,-8,16,16,'#fff')});
 const l=BX(31,340,470,191,C.haze,()=>{return[TL(54,392,43,'Meet Ace.'),...['Sony AI’s table tennis robot','learned to play by practising.'].map((s,i)=>T(54,430+i*26,21,s)),src('NATURE, APRIL 2026',C.g,54,512)]});
 const n=BX(517,340,250,191,C.amb,()=>{S('book',540,364,11);return ls(690,392,17,20,['On the','cover of','Nature'])});const d=DT(783,340,62,['22','04','26']);const mo=BX(783,402,186,129,'',()=>MOS(783,402,186,129,31,MD,5));U=wall.parentNode;
 const H=[];for(let k=1.5;k<4;k++)H.push(k);for(let k=4;k<=6.6;k+=.5)H.push(k);H.forEach((k,i)=>k<6&&cue(k,i%2?'pong':'ping',.8));cue(.4,'whoosh',.5);[2,2.25,2.5].forEach(a=>cue(a,'tick',.6));
 const pos=b=>{let i=H.findIndex((k,j)=>b<(H[j+1]??99));if(b<H[0])return[lp(330,402,cl((b-1)/.5)),lp(150,205,cl((b-1)/.5)**2)-0];const u=cl((b-H[i])/(H[i+1]-H[i])),rt=i%2==0,x=rt?lp(402,774,u):lp(774,402,u);const y=u<.66?205+15*(u/.66)-4*62*(u/.66)*(1-u/.66):220-22*((u-.66)/.34)-4*14*((u-.66)/.34)*(1-(u-.66)/.34);return[x,y]};
 return(b,t)=>{const p=P(b,0,1);rect(top,LR([40,123,206,316],[31,-6,938,330],p));top.in.style.left=-lp(40,31,p)+'px';top.in.style.top=-lp(123,-6,p)+'px';set(wall,{x:-1080*P(b,6,1.1)});
  const e=P(b,.4,1);set(tb,{y:lp(260,0,e)});set(arm,{x:lp(-300,0,P(b,.5,1)),r:Math.sin(b*1.5)*1.5});set(opp,{x:lp(300,0,P(b,.7,1)),y:hop(0,b*2,3)});
  vis(ball,b>1);const c=pos(b);set(ball,{x:c[0],y:c[1]});tr.forEach((r,i)=>{const bb=b-(i+1)*.07,q=pos(bb);vis(r,bb>1.1);set(r,{x:q[0],y:q[1],s:1-i*.07,o:.9-i*.09})});
  let a=0,o=0;H.forEach((k,i)=>{const v=b>k-.12?Math.exp(-6*Math.abs(b-k)):0;i%2?o+=v:a+=v});set(pad,{r:-42*Math.min(1,a),x:12*Math.min(1,a)});set(op2,{r:42*Math.min(1,o),x:-14*Math.min(1,o)});
  const up=(e,r,a)=>rect(e,[r[0],lp(r[1]+250,r[1],P(b,a,1)),r[2],r[3]]);up(l,[31,340,470,191],.75);up(n,[517,340,250,191],1);up(mo,[783,402,186,129],1.25);
  drop(l.r[0],b,1.1);wipeT(l.r[1],b,1.6);wipeT(l.r[2],b,1.85);wipeT(l.r[3],b,2.3);drops(n.r,b,1.5,{g:.03,lg:.2});d.forEach((g,i)=>pop(g,b,2+i*.25))}},1.2);

// 9 · scorecard
SH('f09',8,()=>{const card=(x,w,b,c,k,big,l,d,sp_)=>BX(x,60,w,442,b,()=>{T(x+24,98,13,k,{f:'m',c});sp_();const n=T(x+20,268,150,big,{c});return{n,l:l.map((s,i)=>TL(x+24,330+i*31,27,s,{c})),d:T(x+24,478,12.5,d,{f:'m',c,s:{opacity:.8}})}});
 const a=card(31,300,C.mist,C.ink,'ELITE PLAYERS','3–2',['Three wins','in five matches'],'PUBLISHED IN NATURE, APR 2026',()=>S('paddle',256,70,5)),
 v=card(347,300,C.vio,'#fff','PROFESSIONALS','1st',['First win over','a pro player'],'SONY AI, DEC 2025',()=>S('trophy',580,72,3.6)),
 m=card(663,306,C.amb,C.ink,'PROFESSIONALS','3/3',['Beat each new pro','at least once'],'SONY AI, MAR 2026',()=>S('medal',902,72,4.6));
 [0,2.3,4.6].forEach(k=>{cue(k,'whoosh',.8);for(let i=0;i<7;i++)cue(k+.45+i*.13,'click',.4);cue(k+.45+.91,'slam',.75)});
 return b=>{const p1=P(b,0,1),p2=P(b,2.3,1),p3=P(b,4.6,1);const x1=lp(1040,31,p1),x3=lp(1040,663,p3),x2=lp(lp(1040,508,p2),347,p3),w1=lp(lp(938,461,p2),300,p3),w2=lp(461,300,p3);
  rect(a,[x1,60,w1,442]);rect(v,[x2,60,w2,442]);rect(m,[x3,60,306,442]);
  [[a,.45],[v,2.75],[m,5.05]].forEach(([e,k],i)=>{flap(e.r.n,b,k,['3–2','1st','3/3'][i]);drops(e.r.l,b,k+.5,{g:.025,lg:.25});wipeT(e.r.d,b,k+1)})}},.02);

// 10 · tennis with people
const pan3=[126,64,748,434];
SH('f10',5,()=>{const lv=R(663,60,306,442,C.amb);let ro,hu,r1,r2,ball,tr=[],h,s;const c=BX(...pan3,C.paper,()=>{R(126,408,748,90,C.vio);R(126,408,748,3,'#fff');R(498,318,4,92,C.ink);for(let i=0;i<9;i++)R(486,322+i*10,28,1,'#17131D55');
  ro=G(250,440,()=>{G(0,0,()=>{});r1=G(280,350,()=>S('racket',300,260,5.4,{s:{transform:'rotate(38deg)'}}))});ro.a=foot('run',250,440,7.4);hu=G(752,440,()=>{r2=G(720,350,()=>S('racket',648,268,5.4,{s:{transform:'rotate(-34deg)'}}));foot('human',752,440,7.6)});
  for(let i=0;i<9;i++)tr.push(R(-4,-4,8,8,C.amb));ball=R(-7,-7,14,14,C.amb,{boxShadow:'0 0 0 2px #17131D'});h=TL(150,112,36,'It rallies with people now.');s=T(150,142,16.5,'Learned from imperfect clips of human tennis moves.',{c:C.g})});
 const f=src('LATENT, TSINGHUA + PKU + GALBOT, MARCH 2026',C.ink,126,525);cue(0,'whoosh',.8);[1,2,3].forEach((k,i)=>cue(k,i%2?'pong':'ping',1));
 const pos=b=>{const k=Math.floor(b),u=b-k,rt=k%2==1;return[rt?lp(350,640,u):lp(640,350,u),lp(286,278,rt?u:1-u)-4*78*u*(1-u)]};
 return(b,t)=>{const p=P(b,0,.8);rect(lv,LR([663,60,306,442],full,p));lv.style.background=mix(C.amb,C.lav,p);const q=P(b,.3,.9);rect(c,[126,lp(563,64,q),748,434]);
  set(ro.a,{x:Math.sin(b*Math.PI)*16,y:hop(0,b*2,6)});RUN(ro.a,t,7);set(ro,{x:Math.sin(b*Math.PI)*16,y:hop(0,b*2,6)});set(hu,{x:-Math.cos(b*Math.PI)*12,y:hop(0,b*2+.5,7)});
  const sw=(o)=>{let v=0;[0,1,2,3,4,5].forEach(k=>{if(k%2==o)v+=Math.exp(-5*Math.abs(b-k))});return Math.min(1,v)};set(r1,{r:55*sw(1),x:14*sw(1)});set(r2,{r:-55*sw(0),x:-14*sw(0)});
  const c0=pos(b);set(ball,{x:c0[0],y:c0[1],r:b*400});tr.forEach((r,i)=>{const q=pos(Math.max(0,b-(i+1)*.06));vis(r,b>.5);set(r,{x:q[0],y:q[1],o:.85-i*.09})});
  drop(h,b,.6,{g:.03});wipeT(s,b,1.1);wipeT(f,b,.6)}},1.2);

// 11 · the wall
SH('f11',5,()=>{const mt=R(0,0,1000,563,C.mint);let rn,g1,g2,g3,h,s;const c=BX(...pan3,C.paper,()=>{R(126,440,748,58,C.ink);R(548,232,326,208,C.vio);R(548,232,326,12,C.lav);for(let i=0;i<4;i++)R(548+i*82,244,1,196,'#ffffff30');
  g1=foot('run',336,440,7.6);g2=foot('run',440,372,7.6);g3=foot('run',560,268,7.6);rn=foot('run',0,440,7.6);[g2,g3,rn].forEach(e=>e.style.transformOrigin='50% 60%');h=ls(150,122,40,40,['A wall 96% of','its own height']);s=T(150,190,16.5,'Climbed using only its own depth camera.',{c:C.g})});
 const dm=G(894,440,()=>{R(894,232,1.4,208,C.ink);R(886,232,18,1.4,C.ink);R(886,440,18,1.4,C.ink)}),dl=T(912,342,20,'1.25 m',{f:'m'}),f=src('PERCEPTIVE HUMANOID PARKOUR, PREPRINT, FEB 2026',C.ink,126,525);
 cue(0,'whoosh',.8);[.8,1.2,1.6].forEach(a=>cue(a,'step',.7));cue(1.75,'swish',.6);cue(2.3,'thud',.6);cue(3,'step',.8);cue(3.5,'coin',.6);
 return(b,t)=>{const p=P(b,0,.9);rect(mt,[0,lp(563,0,p),1000,563]);rect(c,[126,lp(640,64,p),748,434]);
  if(b<1.75){RUN(rn,t);set(rn,{x:lp(60,336,b/1.75),y:hop(0,b*2.5,7)})}else if(b<2.9){pose(rn,'run');const u=P(b,1.75,.6);set(rn,{x:lp(336,470,u),y:-lp(0,96,u)+Math.sin(b*14)*2*(b>2.3),r:lp(0,-14,u)})}else if(b<3.45){const u=P(b,2.9,.45);set(rn,{x:lp(470,575,u),y:-lp(96,180,u),r:lp(-14,26,u)})}else{pose(rn,b<3.9?'stand':'cheer');const u=P(b,3.45,.5);set(rn,{x:lp(575,655,u),y:-208-Math.sin(u*Math.PI)*26+(b>4?hop(0,b*2,8):0),r:lp(26,0,u)})}
  vis(g1,b>1.8);set(g1,{o:.28});vis(g2,b>2.95);set(g2,{r:-14,o:.4});vis(g3,b>3.5);set(g3,{r:24,o:.4});
  drops(h,b,.7,{g:.03,lg:.4});wipeT(s,b,1.3);wipeT(f,b,.7);set(dm,{sy:P(b,2.4,.9)});wipeT(dl,b,2.8)}},1.2);

// 12 · faster
SH('f12',2,()=>{const w=R(...pan3,C.paper);const e=T(500,372,262,'Faster',{a:'c',ls:-9});Object.assign(e.style,{backgroundImage:`linear-gradient(100deg,${C.ink} 0 36%,${C.vio} 43%,${C.lav} 50%,${C.amb} 57%,${C.ink} 64% 100%)`,backgroundSize:'320% 100%',webkitBackgroundClip:'text',color:'transparent',paddingBottom:'60px'});cue(0,'slam',.9);cue(.3,'riser',.8);
 return b=>{rect(w,LR(pan3,full,P(b,0,.5)));const p=P(b,0,.7);vis(e,b>=0);set(e,{x:lp(520,0,p)+lp(10,-10,b/2),k:lp(-28,0,P(b,0,.9))-6*P(b,1.5,.5,inQ),s:lp(1.05,1,p)});e.style.backgroundPosition=`${lp(100,0,cl(b/1.9))}% 0`}},.6);

// 13 · 50:26
const RN=[[130,428,5,320],[372,492,5.6,430],[640,428,5,360],[846,554,6.4,560],[-60,492,5.6,430]];
SH('f13',4,()=>{const st=[C.vio,C.lav,C.amb].map(c=>R(0,0,0,563,c));const tk=G(0,0,()=>track(372,191,3)),dg=DT(795,26,55,['19','04','26'],0,[C.ink,C.vio,C.paper]),h=TL(40,62,30,'Half marathon, Beijing'),n=T(500,326,300,'00:00',{a:'c',ls:-12});
 const rn=RN.map(([x,y,c])=>G(x,y,()=>{for(let k=1;k<4;k++)R(x-60-k*16,y-30-k*7,14,4,'#ffffff80')}));RN.forEach(([x,y,c],i)=>{rn[i].a=foot('run',x,y,c)});
 cue(0,'whoosh',1);for(let i=0;i<14;i++)cue(.5+i*.12,'click',.35);cue(2.25,'slam',.9);
 return(b,t)=>{st.forEach((e,i)=>rect(e,[0,0,1000*P(b,i*.13,.6),563]));set(tk,{y:lp(200,0,P(b,.2,1))});dg.forEach((g,i)=>pop(g,b,1+i*.2));drop(h,b,.5,{g:.025});
  const s=Math.round(lp(0,3026,P(b,.3,1.95,x=>1-(1-x)**2.2)));vis(n,b>.25);txt(n,String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'));n.style.transformOrigin='50% 60%';set(n,{s:1+.07*kick(b,2.25,4),y:lp(60,0,P(b,.25,.8))});
  RN.forEach(([x,y,c,v],i)=>{const X=((x+v*t+100)%1220)-100-x,q=P(b,.3,.8);[rn[i],rn[i].a].forEach(e=>{vis(e,b>.3);set(e,{x:X,y:lp(200,0,q)+(e==rn[i].a?hop(0,b*2.4+i*.3,5):0)})});RUN(rn[i].a,t+i*.05,11)})}},.02);

// 14 · one year of practice
SH('f14',6,()=>{paper();const u=4.7,x=40,H=TL(40,84,46,'One year of practice');
 const bar=(i,b,c,t,l,m)=>{const y=126+i*126,e=BX(x,y,m*u,84,b,()=>T(x+18,y+57,44,t,{c}));const L=T(x+m*u+(i?84:-18),y+(i?51:54),23,l,{a:i?'l':'r'});return{e,L,y,w:m*u}};
 const b0=bar(0,C.lav,C.ink,'2:40:42','Best robot, 2025',160.7),b1=bar(1,C.ink,'#fff','57:20','Human world record',57.33);const am=R(...full,C.amb),am_=T(58,435,44,'50:26',{ls:-1.76}),L2=T(x+50.43*u+84,429,23,'Best robot, 2026');
 const r0=foot('run',0,b0.y+84,4.4),r1=foot('run',0,b1.y+84,4.4),sh=foot('shoe',x+57.33*u+42,b1.y+84,4.2),r2=foot('run',x+50.43*u+42,462,4.4);
 const f=T(40,530,13,'21.1 KM. HONOR’S ROBOT RAN WITHOUT REMOTE CONTROL. ITS TEAM CREDITS RL FOR PACING.',{f:'m',c:C.g});
 const RT=250,cv=(w,full_,end)=>{if(w>=full_-.5)return end;const s=Math.round(w/u*60),h=Math.floor(s/3600);return(h?h+':'+String(Math.floor(s%3600/60)).padStart(2,'0'):Math.floor(s/60))+':'+String(s%60).padStart(2,'0')};
 cue(0,'whoosh',.8);cue(1+269/RT,'pock',.8);cue(1+755/RT,'thud',.7);for(let i=0;i<14;i++)cue(1.1+i*.25,'click',.25);
 return(b,t)=>{drop(H,b,.5,{g:.03});const p=P(b,0,1);rect(am,LR(full,[40,378,237,84],p));const k=lp(300/44,1,p);am_.style.transformOrigin='0 '+(.86*44)+'px';set(am_,{s:k,x:lp(500-am_.W*(300/44)/2-58,0,p),y:lp(326-435,0,p)});
  const w=cl((b-1)*RT,0,1e4);[[b0,r0],[b1,r1]].forEach(([k,r],i)=>{const ww=Math.min(k.w,w);rect(k.e,[x,k.y,ww,84]);txt(k.e.r,cv(ww,k.w,i?'57:20':'2:40:42'));const done=w>=k.w;vis(r,b>1&&(!done||!i));if(i&&done)vis(r,0);RUN(r,t,done?.001:10);set(r,{x:x+ww+34+(i?0:done?0:0),y:done?0:hop(0,b*2.4,5)});const at=1+k.w/RT;wipeT(k.L,b,at)});
  if(w>=b0.w){pose(r0,'down');set(r0,{x:x+b0.w+44,y:0,r:0})}pop(sh,b,1+269/RT);vis(r2,b>.7);RUN(r2,t,b<1.1?10:.001);if(b>1.1)pose(r2,'cheer');set(r2,{x:lp(-260,0,P(b,.7,.8)),y:b>1.1?hop(0,b,7):0});wipeT(L2,b,1.2);wipeT(f,b,.7)}},1.2);

// 15 · 8.64
SH('f15',4,()=>{const bgv=R(40,126,755,84,C.lav),tk=G(0,0,()=>track(330,233,4,C.deep)),h=TL(40,62,30,'100 metres, Beijing',{c:'#fff'}),dg=DT(795,26,55,['26','08','26'],0,[C.ink,C.lav,C.amb]),o=TL(40,214,92,'21.50',{c:C.lav}),ol=T(40,248,14,'2025 WINNER',{f:'m',c:C.lav}),sl=R(38,184,226,6,C.coral,{transformOrigin:'0 50%'}),n=T(300,276,236,'8.64',{c:'#fff',ls:-9}),se=T(764,276,64,'sec',{c:'#fff'});
 const gh=[];for(let i=0;i<7;i++)gh.push(foot('cover',0,548,8));const f=T(40,534,13,'BOLT RAN 9.58. ROBOT TIMES ARE NOT OFFICIAL RECORDS.',{f:'m',c:'#fff'});
 cue(0,'whoosh',.7);cue(.7,'swish',.6);cue(1.2,'slam',1);cue(1.15,'whoosh',.8);
 return(b,t)=>{const p=P(b,0,.8);rect(bgv,LR([40,126,755,84],full,p));bgv.style.background=mix(C.lav,C.vio,p);set(tk,{y:lp(260,0,P(b,.1,.9))});drop(h,b,.3,{g:.02});dg.forEach((g,i)=>pop(g,b,.5+i*.12));drop(o,b,.3,{g:.03});wipeT(ol,b,.4);set(sl,{sx:P(b,.75,.35)});
  const u=P(b,1.1,.3,inE);vis(n,b>1.1);n.style.transformOrigin='40% 60%';set(n,{s:b<1.4?lp(2.6,1,u):1+.05*kick(b,1.4,5),o:b<1.4?u:1});wipeT(se,b,1.55,.5);wipeT(f,b,.5);
  const X=b=>lp(-260,768,P(b,1,2.6));gh.forEach((e,i)=>{const l=(6-i)*.085;vis(e,b>1);pose(e,Math.floor((t-l*B)*12)%2&&b<3.6?'cover2':'cover');set(e,{x:X(b-l)-(6-i)*6*P(b,1,2)+0,y:0,o:[.06,.1,.15,.22,.32,.48,1][i]})})}},.02);

// 16 · nobody designed this
SH('f16',6,()=>{R(...full,C.mist);const pg=BX(150,84,330,394,C.paper,()=>R(150,84,330,394,GP('#17131D12',33))),rb=foot('cover',315,444,17);rb.style.transformOrigin='50% 100%';let H,s,tg,n;
 const rt=BX(480,84,370,394,C.paper,()=>{R(480,84,1,394,'#17131D18');H=ls(508,140,37,38,['Nobody designed','this running style.']);s=T(508,214,17,'It found it by itself, in simulation.',{c:C.g});tg=[['COOLER SHOULDERS',C.amb],['LESS ENERGY',C.lav],['LOOKS A BIT SILLY',C.pink]].map(([t,b],i)=>TAG(508,258+i*44,t,b,C.ink,14));n=['FIRST TWO: HAN GANG, TIANGONG TEAM,','AUG 2026. THE THIRD IS OURS.'].map((l,i)=>T(508,428+i*15,12,l,{f:'m',c:C.g}))});
 const h=HND(150,84,330,394),cu=S('cursor',0,0,3.6);cue(0,'freeze',.9);[1.1,1.2,1.3,1.4].forEach(a=>cue(a,'click',.6));cue(1.5,'swish',.5);[2.4,2.8,3.2].forEach((a,i)=>cue(a,'pop',.7));cue(3.3,'boing',.5);
 return b=>{const p=P(b,.12,1.1);set(rb,{x:lp(453,0,p),y:lp(104,0,p),s:lp(8/17,1,p),r:b>3.25?Math.sin((b-3.25)*16)*7*kick(b,3.25,1.4):0});const q=P(b,.4,.9);rect(pg,[150,lp(281,84,q),330,394*q]);pg.in.style.top=-lp(281,84,q)+'px';h.forEach((g,i)=>pop(g,b,1.1+i*.1));
  rect(rt,[480,84,370*P(b,1.5,.9),394]);drops(H,b,1.7,{g:.03,lg:.4});wipeT(s,b,2);tg.forEach((g,i)=>pop(g,b,2.4+i*.4));wipes(n,b,2.2);
  const K=[[.6,900,600],[1.05,476,474],[1.6,476,474],[2.5,700,300],[3.6,640,372],[4.2,430,330],[9,430,330]];let i=0;while(b>K[i+1]?.[0]&&i<K.length-2)i++;const u=b<K[0][0]?0:io(cl((b-K[i][0])/(K[i+1][0]-K[i][0])));set(cu,{x:lp(K[i][1],K[i+1][1],u),y:lp(K[i][2],K[i+1][2],u)})}},.02);

// 17 · then it had to stop (hard cut)
SH('f17',3,()=>{const all=G(500,281,()=>{R(-60,-60,1120,690,C.coral)});U=all;const bar=G(800,563,()=>{for(let i=-1;i<10;i++)R(720,i*63,400,63,i%2?C.ink:C.amb);R(700,-60,20,690,'#fff')});const rb=foot('down',650,440,15);rb.style.transformOrigin='50% 55%';
 const r=rnd(9),db=[];for(let i=0;i<46;i++){const s=8+Math.floor(r()*4)*7,x=330+r()*400,y=30+r()*490;db.push([R(-s/2,-s/2,s,s,[C.amb,C.honey,'#fff',C.vio,C.ink][i%5]),x,y,r()*400-200,r()])}
 const w=ls(40,214,92,88,['Then it','had to','stop.'],{c:'#fff'}),f=src('THE DAY BEFORE, AFTER AN 8.86 S RUN. AP, 25 AUG 2026','#fff');U=all.parentNode;cue(0,'crash',1);[.6,1.1,1.6].forEach(a=>cue(a,'pock',.6));
 return(b,t)=>{const k=kick(b,0,1.9);set(all,{x:Math.sin(t*95)*20*k,y:Math.cos(t*80)*16*k,s:1.02+.05*k,r:Math.sin(t*60)*1.2*k});set(bar,{x:26*Math.exp(-3*b)*Math.cos(b*7),r:3*Math.exp(-2.4*b)*Math.cos(b*7)});const p=P(b,0,2.2),d=cl((b-3)/1.1)**2*900;
  set(rb,{x:lp(46,0,p),y:lp(-30,0,p)+d,r:lp(8,38,p)+b*3,sx:1-.18*Math.exp(-6*b)});db.forEach(([e,x,y,ro,q])=>{const z=1-Math.exp(-4.5*(b+.12));set(e,{x:lp(700,x,z*1.04)-b*6*q,y:lp(300,y,z)+b*b*5*q+d*(.7+q*.6),r:ro*z+b*20*(q-.5)})});
  drops(w,b,.55,{g:.02,lg:.5,h:.4});wipeT(f,b,.3,.4);if(b>3)w.forEach(e=>vis(e,0))}},1);

// 18 · pick a reward
SH('f18',5,()=>{const hz=R(480,0,0,563,C.haze);let row=[],hl;const m=G(0,0,()=>{R(270,-20,460,640,'#fff',{boxShadow:'0 0 0 1px #17131D12'});hl=R(280,19,440,74,C.haze,{borderRadius:'12px'});
  [['Go faster','Worked. Maybe too well.','bolt'],['Stay upright','Mostly.','shoe'],['Save energy','Hands go on face, apparently.','heart'],['Stop at the line','Never mentioned until now.','star'],['Be gentle','For fridges, eggs and people.','box'],['Finish the dishes','See you in December.','dish']].forEach(([a,b,i],k)=>{const y=36+k*90,s=art(i);const g=G(316,y+14,()=>S(i,316-s.w*1.5,y+14-s.h*1.5,3));T(352,y+12,23,a,{f:'i'});const e=T(352,y+36,16,b,{f:'i',b:400,c:C.g});row.push([g,e])})});
 const cu=S('cursor',0,0,4),h=TL(40,60,25,'Pick a reward'),f=src('ILLUSTRATION',C.g);const K=[[0,0],[1.1,0],[1.45,1],[1.8,2],[2.15,4],[2.5,5],[3,3]];K.slice(1).forEach(k=>cue(k[0],'tick',.6));cue(3.6,'select',1);cue(0,'whoosh',.5);
 return b=>{const p=P(b,0,.8);rect(hz,[lp(500,0,p),0,1000*p,563]);set(m,{y:lp(640,0,P(b,.15,1.1))});let i=0;while(K[i+1]&&b>=K[i+1][0])i++;const v=i?lp(K[i-1][1],K[i][1],P(b,K[i][0],.35)):0;rect(hl,[280,19+v*90,440,74]);const c=P(b,3.6,.3);hl.style.background=mix(C.haze,C.amb,c);row.forEach(([g,e],j)=>set(g,{s:1+.25*Math.max(0,1-Math.abs(v-j)),r:j==3&&b>3.6?360*P(b,3.6,1.2):0}));row[3][1].style.color=mix(C.g,C.ink,c);
  set(cu,{x:lp(720,596,P(b,.5,1.2)),y:44+v*90+lp(200,20,P(b,.5,1.2)),s:1-.15*kick(b,3.6,6)*(b>3.6)});drop(h,b,.4,{g:.03});wipeT(f,b,.8)}},1);

// 19 · bear hug a fridge
SH('f19',5,()=>{const pw=R(0,0,0,563,C.paper);let bot,bot2,H,s1,s2,f;const mo=BX(280,289,440,74,C.amb,()=>{MOS(31,31,455,501,45.5,MA,21);bot=G(258,506,()=>{foot('stand',258,506,20);bot2=G(258,400,()=>{S('fridge',174,300,14);[[150,372],[318,372]].forEach(([x,y])=>{R(x,y,48,48,C.ink);R(x+12,y+12,24,24,C.lav)})})});R(31,506,455,26,C.ink)});
 H=TL(516,92,46,'Bear hug a fridge');s1=T(516,146,18,'Practised in simulation on',{c:C.g});const a=BX(516,166,212,92,C.lav,()=>T(532,229,47,'50–70 lb'));s2=T(516,316,18,'Then moved, for real',{c:C.g});const v=BX(516,336,424,132,C.vio,()=>T(534,436,104,'50 lb',{c:'#fff'}));f=src('ATLAS, BOSTON DYNAMICS, MAY 2026',C.g,516,528);
 cue(0,'whoosh',.8);cue(1.2,'pop',.6);cue(1.6,'step',.6);cue(2.4,'riser',.4);cue(2.9,'slam',.8);cue(3.9,'thud',.5);
 return b=>{rect(pw,[lp(1000,0,P(b,0,.7)),0,1000,563]);const p=P(b,0,1),g=[280,289,440,74],T_=[31,31,455,501];rect(mo,LR(g,T_,p));mo.in.style.left=-lp(280,31,p)+'px';mo.in.style.top=-lp(289,31,p)+'px';
  const L=b<1.5?0:b<2?Math.sin((b-1.5)*2*Math.PI)*9:lp(0,34,P(b,2.4,.9));set(bot,{y:lp(-560,0,bo(cl(b/1.1))),r:b>2.4?Math.sin(b*5)*1.6*Math.min(1,b-2.4):0});set(bot2,{y:-Math.max(0,L),x:b>1.5&&b<2.4?Math.sin(b*40)*1.5:0,r:b>2.4?Math.sin(b*5+1)*2:0});
  drop(H,b,.6,{g:.03});wipeT(s1,b,1);rect(a,[516,166,212*P(b,1.2,.9),92]);wipeT(s2,b,2.2);const q=sp((b-2.5)*1.1);rect(v,[516,336,424*q,132]);const n=lp(50,100,P(b,2.5,.9));txt(v.r,n>99?'100+ lb':Math.round(n)+' lb');wipeT(f,b,1.6)}},1.2);

// 20 · the snowman
SH('f20',5,()=>{const sk=R(0,-563,1000,563,C.sky);const cl1=S('cloud',300,66,9),cl2=S('cloud',690,120,6.5);let wv=[],sw=[];const wt=BX(516,336,424,132,C.vio,()=>{});U=wt.in;wt.in.style.left='0px';wt.in.style.top='0px';for(let i=-2;i<28;i++)wv.push(R(i*40,(i&1)*8,40,8,C.lav));for(let i=0;i<14;i++)sw.push(R(30+i*74,46+(i%3)*22,34,4,'#ffffff50'));U=wt.parentNode;
 const bt=G(706,440,()=>{foot('snow',700,410,12.5,{s:{transform:'rotate(6deg)'}});foot('boat',706,466,11)});wt.parentNode.append(wt);
 const H=ls(40,226,68,64,['A snowman','learned to walk.']),s=['Disney’s robotic Olaf now stars','in a boat show in Paris.'].map((l,i)=>T(40,334+i*26,20,l)),d=DT(40,36,46,['29','03','26']),f=src('WALT DISNEY IMAGINEERING','#fff');cue(0,'splash',.8);cue(.9,'pop',.5);cue(1.4,'pop',.5);
 return b=>{rect(sk,[0,lp(-563,0,P(b,0,.7)),1000,563]);const p=P(b,0,.9);rect(wt,LR([516,336,424,132],[0,430,1000,133],p));const q=P(b,.1,1);[cl1,cl2].forEach((e,i)=>set(e,{x:lp(i?300:-400,0,q)+b*(i?-7:9),y:0}));wv.forEach((e,i)=>set(e,{x:(b*22)%80-40}));sw.forEach((e,i)=>set(e,{x:-b*(14+i%3*6)}));
  const o=P(b,5,.4,inQ);set(bt,{x:lp(420,0,P(b,.3,1.5))-b*4+o*600,y:-22+Math.sin(b*2.4)*7,r:-3+Math.sin(b*2.4+1)*5});drops(H,b,.6,{g:.03,lg:.5});wipes(s,b,1.3);d.forEach((g,i)=>pop(g,b,.8+i*.15));wipeT(f,b,.9)}},1);

// 21 · fifteen minutes
SH('f21',7,()=>{const pw=R(0,563,1000,563,C.paper);const wv=[],K=[.3,.5,.9,.75,1,.7,.45,.6,.35,.8,.5,.9,.4,.65,.55,.3];let tm,pl,st;const br=BX(0,430,1000,133,C.vio,()=>{});U=br.in;br.in.style.left='0px';br.in.style.top='0px';for(let i=0;i<12;i++)wv.push(R(270+i*32,0,32.2,92,C.ind));const lb=T(28,42,21,'Practising…',{f:'i',c:'#fff',b:400});tm=T(28,70,18,'00:00',{f:'m',c:'#fff'});pl=S('plug',672-150+0,8,5.4);const sb=R(628,22,48,48,C.coral,{borderRadius:'8px'}),si=R(644,38,16,16,'#fff');U=br.parentNode;
 const res=BX(150,274,700,122,C.mist,()=>['Fifteen minutes of real practice. Then half its','cable plugs were faster than any human demo.'].map((l,i)=>T(178,316+i*33,27,l)),{borderRadius:'12px'}),f=src('RL TOKENS, PHYSICAL INTELLIGENCE, MARCH 2026',C.g,150,424);
 cue(0,'whoosh',.7);for(let i=0;i<9;i++)cue(.6+i*.2,'click',.3);cue(2.5,'select',.9);for(let i=0;i<14;i++)cue(2.95+i*.13,'type',.45);
 return b=>{rect(pw,[0,lp(563,0,P(b,0,.7)),1000,563]);const p=P(b,0,1);rect(br,LR([0,430,1000,133],[150,170,700,92],p));br.style.borderRadius=16*p+'px';const s=Math.round(900*P(b,.5,2,x=>x**1.8));txt(tm,String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0'));const go=b<2.5;
  wv.forEach((e,i)=>{const k=go?.2+.8*Math.abs(Math.sin(b*7+i*1.9)*Math.cos(b*3.1+i)):lp(K[i],.12,P(b,2.5,.8));Object.assign(e.style,{top:92*(1-k)+'px',height:92*k+'px',opacity:.3+.55*K[i]})});
  txt(lb,go?'Practising…':'Practised');set(pl,{x:go?Math.sin(b*9)*9:0,y:go?-Math.abs(Math.sin(b*7))*10:b<2.9?lp(-10,3,P(b,2.5,.3)):3-Math.max(0,Math.sin((b-2.9)*Math.PI*2))*11});sb.style.background=go?(Math.floor(b*2)%2?C.coral:'#d9443a'):C.mint;si.style.borderRadius=go?'0':'8px';
  const q=P(b,2.6,.7);rect(res,[150,274,700,122*q]);let n=Math.max(0,Math.floor((b-2.95)/1.9*92));res.r.forEach((e,i)=>{if(!e.full)e.full=e.v;txt(e,e.full.slice(0,Math.max(0,n)));n-=e.full.length});wipeT(f,b,2.9);if(b>7)vis(f,0)}},1.2);

// 22 · seven hours of juice
SH('f22',6,()=>{const am=R(0,563,1000,563,C.amb);let j=[],h,l1,l2,ln,pc,l3,og;const cd=BX(150,274,700,122,C.paper,()=>{const mi=BX(126,64,300,434,C.mist,()=>{for(let i=0;i<9;i++)j.push(G(262,474,()=>foot('juice',262,474,17)));foot('orange',378,474,6);foot('orange',164,474,6);R(126,474,300,24,C.ink)});h=T(452,214,148,'0 hrs');l1=TL(452,262,31,'serving juice in a mall');l2=TL(452,298,31,'without one failure');ln=R(452,336,396,1,'#17131D22',{transformOrigin:'0 0'});pc=T(452,392,40,'100%',{c:C.vio});l3=['success across eight','hands-on tasks in the lab'].map((l,i)=>T(562,376+i*21,17,l))});const f=src('RL-100, SCIENCE ROBOTICS, 2026',C.ink,126,525);
 cue(0,'whoosh',.8);for(let i=1;i<=7;i++)cue(.3+i*.36,'glass',.7,i);cue(2.85,'coin',.8);
 return b=>{rect(am,[0,lp(563,0,P(b,0,.8)),1000,563]);const p=P(b,0,1);rect(cd,LR([150,274,700,122],pan3,p));cd.in.style.left=-lp(150,126,p)+'px';cd.in.style.top=-lp(274,64,p)+'px';
  const n=cl(Math.floor((b-.3)/.36),0,7),u=P(b-.3-n*.36,0,.33);j.forEach((g,i)=>{const d=i-n;vis(g,d>-2&&d<2);const v=n&&b>.75?u:1;set(g,{x:(-d-1+(n?v:1))*300,r:d==0&&n?-6*(1-v):0})});const k=n;txt(h,k+(k==1?' hr':' hrs'));h.style.transformOrigin='0 80%';set(h,{s:1+.05*kick(b-.3-n*.36,0,7)*(n>0)});
  drop(l1,b,.9,{g:.025});drop(l2,b,2.5,{g:.025});set(ln,{sx:P(b,2.6,.8)});vis(pc,b>2.75);txt(pc,Math.round(100*P(b,2.75,.7))+'%');wipes(l3,b,2.75);wipeT(f,b,1)}},.6);

// 23 · one shared brain
const AT=i=>[40+(i%8)*115.4,236+(i/8|0)*134],AC=i=>[C.mist,C.lav,C.honey,C.mist,C.vio,C.mist,C.amb,C.lav][(i*3+(i/8|0))%8];
SH('f23',5,()=>{const pw=R(1000,0,1000,563,C.paper),a=[];for(let i=0;i<16;i++){const[x,y]=AT(i);let r,s;const g=G(x+55,y+65,()=>{r=R(x,y,111,130,AC(i));s=G(x+30,y+90,()=>S('arm',x+16,y+22,5))});a.push([g,r,s,AC(i)])}
 const n=T(40,122,110,'0%'),H=ls(300,72,36,40,['16 robots, 8 jobs,','one shared brain']),s=T(300,150,16.5,'Each robot’s practice improves them all.',{c:C.g}),q=T(960,60,13,'LEARNING WHILE DEPLOYING, MAY 2026',{f:'m',c:C.g,a:'r'}),l=T(40,156,17,'average success');
 cue(0,'whoosh',.8);cue(1.3,'tick',.7);cue(2,'ripple',.8);cue(3.2,'ripple',.8);cue(2.6,'pock',.7);
 return b=>{rect(pw,[lp(1000,0,P(b,0,.7)),0,1000,563]);a.forEach(([g,r,s,c],i)=>{set(g,{x:lp(1000+(i%8)*60,0,P(b,.05+(i%8)*.05+(i/8|0)*.12,1))});const d=Math.hypot(i%8,(i/8|0)*1.4),at=i?2+d*.11:1.3,at2=3.2+d*.11;const m=u=>u<0?0:Math.exp(-2.6*u)*Math.sin(u*8);set(s,{r:-16*(m(b-at)+m(b-at2)+(i?0:m(b-2)))});r.style.background=mix(c,C.coral,0);const k=Math.max(kick(b,at,3.2),kick(b,at2,3.2));r.style.background=k>.03?mix(c,i?C.amb:C.amb,Math.min(1,k*1.2)):c;if(b>5)vis(g,0)});
  vis(n,b>.7);txt(n,Math.round(95*P(b,.7,2.2))+'%');wipeT(l,b,1);drops(H,b,.6,{g:.025,lg:.35});wipeT(s,b,1.2);wipeT(q,b,.8)}},0);

// 24 · icon orbit
const TLS=[['paddle',500,281,92,C.lav],['fridge',500,176,74,C.amb],['juice',500,386,74,C.mist],['plug',395,281,74,C.pink],['snow',605,281,74,C.sky],['medal',404,186,58,C.vio],['shoe',596,186,58,C.honey],['dish',404,376,58,C.deep],['star',596,376,58,C.vio],['trophy',290,220,72,C.deep],['bolt',290,342,72,C.vio],['chip',710,220,72,C.honey],['book',710,342,72,C.mint],['racket',352,92,66,C.honey],['drone',500,62,72,C.vio],['clock',648,92,66,C.pink],['arm',352,470,66,C.sky],['orange',500,500,72,C.vio],['box',648,470,66,C.lav],['heart',186,281,64,C.mist],['boat',814,281,64,C.amb],['cheer',196,130,60,C.amb],['run',804,130,60,C.lav],['down',196,432,60,C.coral],['cover',804,432,60,C.mint]];
SH('f24',2,()=>{paper();const g=TLS.map(([n,x,y,s,b])=>G(0,0,()=>{R(-s/2,-s/2,s,s,b);const a=art(n),c=Math.max(1,s*.74/Math.max(a.w,a.h));S(n,-a.w*c/2,-a.h*c/2,c)}));cue(0,'swish',.8);cue(1.35,'pock',.9);
 return b=>{const p=P(b,0,.9),an=(1-P(b,.1,1.3,io))*-2.4,z=1+.12*kick(b,1.35,4);TLS.forEach(([n,x,y,s],i)=>{let X=x-500,Y=y-281;const c=Math.cos(an),q=Math.sin(an);[X,Y]=[X*c-Y*q,X*q*.8+Y*c];const[gx,gy]=i<16?AT(i):[1100+i*10,600];set(g[i],{x:lp(gx+55,500+X*z,p),y:lp(gy+65,281+Y*z,p),s:lp(i<16?1.6:.2,1,p),r:b<1.35?an*8:0})})}},.7);

// 25 · hours to minutes
SH('f25',4,()=>{const pk=R(615,59,66,66,C.pink);let o,k,m,s,tg;const c=BX(...pan3,C.paper,()=>{o=TL(160,212,128,'Hours',{c:'#cfc6e2'});k=R(152,168,o.W+16,10,C.coral,{transformOrigin:'0 50%'});m=TL(160,346,128,'Minutes');s=T(160,400,24,'to teach a humanoid to walk');tg=TAG(160,430,'OUTSTANDING PAPER, RSS 2026',C.amb,C.ink,14)});
 let h1,h2;const ck=G(750.5,199,()=>{S('face',690,122,11);h1=R(745,150,11,55,C.ink,{transformOrigin:'50% 100%'});h2=R(745,166,11,39,C.vio,{transformOrigin:'50% 100%'});R(742,196,17,17,C.ink)});const f=src('FLASHSAC, SYDNEY, JULY 2026',C.ink,126,525);
 cue(0,'whoosh',.8);cue(.8,'swish',.7);cue(1.05,'slam',.8);cue(1.5,'pop',.6);for(let i=0;i<6;i++)cue(1.1+i*.15,'click',.3);
 return b=>{rect(pk,LR([615,59,66,66],full,P(b,0,.8)));const q=P(b,.25,.9);rect(c,[126,lp(563,64,q),748,434]);const p=P(b,.1,1);set(ck,{x:lp(648-750.5,0,p),y:lp(92-199,0,p),s:lp(.42,1,p),r:Math.sin(b*20)*3*kick(b,1.25,1.5)});const w=P(b,1.2,1.5);h1.style.transform=`rotate(${Math.round(w*360*7/12)*12}deg)`;h2.style.transform=`rotate(${90+Math.round(w*210/6)*6}deg)`;
  drop(o,b,.5,{g:.05});set(k,{sx:P(b,.8,.35)});drop(m,b,1,{g:.03,h:.7});wipeT(s,b,.95);pop(tg,b,1.5);wipeT(f,b,.7)}},1);

// 26 · 100 million frames
SH('f26',4,()=>{const r=rnd(17),w=WAVE(C.deep,36,850,480,(e,x,y)=>{const q=r();const o=U;U=e;R(6,6,22,22,q<.08?C.amb:q<.3?C.iris:q<.55?C.ind:'#3A138F');U=o});let n,s,tg,rb,f;const c=BX(96,150,808,262,C.paper,()=>{n=T(126,262,100,'0');s=T(126,304,27,'frames of human movement, one robot body');let x=126;tg=[['700 HOURS OF MOTION CAPTURE',C.lav],['42M PARAMETERS',C.amb]].map(([t,b])=>{const g=TAG(x,326,t,b,C.ink,13);x+=g.w+10;return g});f=src('SONIC, SCIENCE ROBOTICS, 2026',C.g,126,390);rb=foot('run',841,397,5.6)});
 cue(0,'ripple',.9);cue(.6,'pop',.5);for(let i=0;i<10;i++)cue(.8+i*.12,'click',.3);cue(2,'slam',.8);cue(.9,'tick',.6);cue(1.15,'tick',.6);
 return(b,t)=>{w(P(b,0,1.1,lin));const p=P(b,.45,.8)*(1-P(b,4,.4,inQ));rect(c,[96,lp(281,150,p),808,262*p]);c.in.style.top=-lp(281,150,p)+'px';const k=P(b,.6,1.4,lin);txt(n,k>=1?'100,000,000+':nf(Math.exp(k*Math.log(1e8))));wipeT(s,b,.45);tg.forEach((g,i)=>pop(g,b,.9+i*.25));wipeT(f,b,.7);RUN(rb,t);set(rb,{y:hop(0,b*2.4,6),x:lp(200,0,P(b,.8,1))})}},1.1);

// 27 · seven-minute jobs
SH('f27',6,()=>{const w=WAVE(C.haze,50,0,563);const base=470,HH=330/413,D=[['8 s','LAST YEAR',8,C.lav],['39 s','APRIL',39,C.iris],['almost 7 min','DECEMBER',413,C.vio]];const bs=D.map(([t,l,s,c],i)=>{const x=40+i*312;const r=R(x,base,296,0,c);return{r,x,h:s*HH,t:T(x+(i==2?20:0),0,i==2?40:46,t,{c:i==2?'#fff':C.ink}),l:T(x,base+24,12,l,{f:'m',c:C.g})}});
 const rb=foot('cheer',910,470,8),ln=R(40,470,920,1.4,C.ink,{transformOrigin:'0 0'}),H=TL(40,86,46,'How long a job can it handle?'),f=src('PHYSICAL INTELLIGENCE, π0.5 TO π1. RL IS ONE PART OF THE RECIPE. MEASURED AT 50% TASK PROGRESS.',C.g,40,532);
 cue(.7,'tick',.6);cue(1.4,'pop',.6);cue(2.4,'riser',.8);cue(3.9,'slam',.7);
 return b=>{w(P(b,0,.9,lin));if(b>.9){}const z=lp(6,1,P(b,2.7,1.5,io));const g=[P(b,.7,.7),P(b,1.4,.8),P(b,2.4,1.5,x=>x*x*(3-2*x))];
  bs.forEach((k,i)=>{const h=k.h*z*g[i];rect(k.r,[k.x,base-h,296,h]);vis(k.t,g[i]>0&&(i<2||h>60&&b>3.4));k.t.style.top=px((i==2?Math.max(base-h,0)+50:base-h-14)-.86*k.t.p.size);wipeT(k.l,b,[.7,1.4,2.4][i])});set(ln,{sx:P(b,.4,.8)});drop(H,b,.5,{g:.02});wipeT(f,b,.9);vis(rb,b>4.1);set(rb,{y:lp(120,0,P(b,4.1,.5))+hop(0,b,12)*(b>4.6)});if(b<4.6)pose(rb,'stand');else pose(rb,'cheer')}},0);

// 28 · 400 robots (hard cut)
SH('f28',4,()=>{const r=rnd(5),a=[];const W=G(500,281,()=>{for(let j=0;j<16;j++)for(let i=0;i<25;i++){const q=r();const c=R(i*40+1,j*35.16+1,38,33.2,C.vio);a.push([c,foot('stand',i*40+20,j*35.16+33,1.62),q<.4?C.vio:q<.68?C.deep:'#2a2236',Math.floor(r()*24)])}});W.parentNode.style.background=C.ink;
 const c=BX(240,175,520,212,C.paper,()=>[T(500,290,136,'1',{a:'c'}),T(500,336,29,'robot washing dishes',{a:'c'}),T(500,368,13,'THE LOOP, FIGURE, 22 DEC 2026',{f:'m',a:'c',c:C.g})]);cue(0,'slam',1);for(let i=0;i<8;i++)cue(.9+i*.13,'click',.4);cue(2,'pock',.9);
 return(b,t)=>{set(W,{s:lp(1.9,1,P(b,0,1.6))});a.forEach(([c,e,k,n],i)=>{const m=(Math.floor(t*7)+n)%24;const w=m<2,x=m==9;c.style.background=w?C.amb:x?C.coral:k;pose(e,w?'cheer':x?'down':m%4<2?'stand':'stand');set(e,{y:(m%4<2?0:-1.6)})});const p=P(b,.8,.8);rect(c,[lp(500,240,p),175,520*p,212]);c.in.style.left=-lp(500,240,p)+'px';const n=Math.round(lp(1,400,P(b,.9,1.1)));txt(c.r[0],String(n));txt(c.r[1],n==1?'robot washing dishes':'robots washing dishes')}},.02);

// 29 · every five minutes
SH('f29',6,()=>{R(...full,C.haze);const H=TL(500,92,46,'Every five minutes, they compare notes',{a:'c'});const D=[[60,'dish',MV,'Wash',['400 robots try.','Some tries fail.'],2],[375,'box',MA,'Share',['Every success and every','failure goes in one pile.'],6],[690,'chip',MD,'Update',['An updated brain','goes back to all 400.'],8]];
 const ws=[[310,225,65,1.4],[625,225,65,1.4],[815,404,1.4,46],[185,450,631,1.4],[185,404,1.4,46]].map(([x,y,w,h])=>wire(x,y,w,h));const nd=[[310,225],[375,225],[625,225],[690,225],[815,404],[500,450],[185,404]].map(([x,y])=>G(x,y,()=>node(x,y)));
 const cd=D.map(([x,n,m,t,l,s],i)=>{const b=BX(x,150,250,150,m[0],()=>{const mg=G(x,150,()=>MOS(x,150,250,150,25,m,s));const ic=G(x+125,225,()=>{R(x+82,182,86,86,'#fff');const a=art(n),c=62/Math.max(a.w,a.h);S(n,x+125-a.w*c/2,225-a.h*c/2,c)});return{mg,ic}});const p=BX(x,300,250,104,C.paper,()=>[TL(x+18,334,20,t),...l.map((q,j)=>T(x+18,360+j*19,14.5,q,{c:C.g}))],{boxShadow:'inset 0 0 0 1px #17131D14'});return{b,p,x}});
 const pu=[0,1,2].map(i=>R(-6,-6,12,12,[C.amb,C.vio,C.pink][i])),tg=G(500,493,()=>{R(360,474,280,38,C.pink);T(500,499,15,'NO SCORES PUBLISHED YET',{f:'m',a:'c'})});
 cue(0,'whoosh',.8);[1,1.5,2].forEach(a=>cue(a,'tick',.7));cue(2.6,'ripple',.6);cue(3.8,'stamp',.9);
 const path=[[185,225],[500,225],[815,225],[815,450],[185,450],[185,225]],L=[0];for(let i=1;i<path.length;i++)L.push(L[i-1]+Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]));const at=u=>{u=(u%1)*L[5];let i=0;while(u>L[i+1])i++;return LR(path[i],path[i+1],(u-L[i])/(L[i+1]-L[i]))};
 cd.forEach(k=>k.b.parentNode.append(k.b,k.p));tg.parentNode.append(tg);
 return b=>{drop(H,b,.5,{g:.018});cd.forEach((k,i)=>{const p=P(b,i*.06,1),s=[i*333.4,0,333.4,563],e=[k.x,150,250,150],r=LR(s,e,p);rect(k.b,r);k.b.in.style.left=-lp(i*333.4,k.x,p)+'px';k.b.in.style.top=-lp(0,150,p)+'px';k.b.style.left=r[0]+'px';set(k.b.r.mg,{s:lp(3.8,1,p)});k.b.in.style.left=-k.x+'px';k.b.in.style.top='-150px';pop(k.b.r.ic,b,.7+i*.25);const q=P(b,1+i*.5,.7);rect(k.p,[k.x,300,250,104*q]);drop(k.p.r[0],b,1.1+i*.5,{g:.03});wipeT(k.p.r[1],b,1.3+i*.5);wipeT(k.p.r[2],b,1.5+i*.5)});
  const w=[1.6,2.1,2.4,2.6,2.9];ws.forEach((e,i)=>{const p=P(b,w[i],.4);e.style.transformOrigin=i==3?'100% 0':i==4?'0 100%':'0 0';set(e,{sx:i<2||i==3?p:p>0?1:0,sy:i<2||i==3?1:p})});nd.forEach((g,i)=>pop(g,b,1.6+i*.2));pu.forEach((e,i)=>{vis(e,b>2.9);const[x,y]=at((b-2.9)*.3+i/3);set(e,{x,y})});
  const u=b-3.8;vis(tg,u>=0);set(tg,{s:u<.25?lp(1.8,1,inQ(cl(u/.25))):1,r:-2.2*sp(u)})}},.9);

// 30 · the whole year at once
SH('f30',6,()=>{const bgm=R(0,0,1000,563,C.mist),g=[];const it=(x,y,w,h,fn)=>{const cx=x+w/2,cy=y+h/2;const e=G(cx,cy,fn);g.push([e,cx,cy])};let y26,arms=[];
 const W=G(500,281,()=>{y26=TL(500,316,104,'2026',{a:'c'});
  it(-10,40,190,156,()=>{MOS(-10,40,190,112,28,MV,31);S('paddle',62,62,5.6);R(-10,152,190,44,'#fff');T(12,181,17,'Beat the pros')});it(236,54,132,132,()=>{R(236,54,132,132,C.amb);S('fridge',266,68,8);handles(236,54,132,132)});it(430,-10,190,96,()=>{R(430,-10,190,96,C.ink);T(525,60,50,'8.64',{c:'#fff',a:'c'})});it(684,40,150,150,()=>{R(684,40,150,150,C.sky);S('snow',710,56,8)});it(880,96,140,92,()=>{R(880,96,140,92,C.vio);T(898,154,38,'95%',{c:'#fff'})});
  it(36,256,196,110,()=>{R(36,256,196,110,'#fff');S('juice',52,280,5);ML(124,300,17,21,['7 hours,','0 failures']);R(36,362,196,4,C.amb)});it(770,250,200,120,()=>{R(770,250,200,120,C.paper);R(770,250,200,4,C.vio);T(788,300,38,'50:26');S('run',900,284,3.6);T(788,338,14,'half marathon',{c:C.g})});
  it(-10,430,230,140,()=>{R(-10,430,230,140,C.deep);for(let i=0;i<24;i++)foot('stand',8+(i%8)*28,470+(i/8|0)*42,1.6)});it(272,412,150,110,()=>{R(272,412,150,110,C.lav);S('racket',318,422,6.8)});it(462,440,180,130,()=>{R(462,440,180,130,C.paper);S('plug',478,452,4);T(478,532,16,'15 minutes')});it(690,424,120,120,()=>{R(690,424,120,120,C.coral);foot('down',750,540,5.6,{s:{transform:'rotate(24deg)'}})});it(852,430,160,110,()=>{R(852,430,160,110,C.honey);S('arm',884,440,6)});
  it(258,258,54,54,()=>Q(284,284,34,45,C.pink));it(690,258,54,54,()=>Q(716,284,34,45,C.vio))});
 cue(0,'whoosh',1);for(let i=0;i<12;i++)cue(.35+i*.17,i%2?'pop':'tick',.5);cue(2.6,'slam',.8);cue(5.8,'fall',.8);
 return b=>{bgm.style.background=mix(C.mist,C.paper,P(b,5.8,1,lin));set(W,{s:lp(1.75,1,P(b,0,3.2))*lp(1,.97,cl(b/6))});drop(y26,b,.1,{h:.8,g:.12});g.forEach(([e,cx,cy],i)=>{const a=.25+((i*5)%14)*.15,p=P(b,a,1.1),d=cl((b-5.8-((i*3)%14)*.03)/.95)**2;vis(e,b>=a);set(e,{x:(cx-500)*1.3*(1-p),y:(cy-281)*1.6*(1-p)+d*900+Math.sin(b*1.3+i)*3,r:d*(i%2?40:-34)})});const d=cl((b-6.05)/.8)**2;set(y26,{y:d*700})}},1.3);

// 31 · it stopped
SH('f31',12,()=>{const gl=R(0,372,1000,1,'#17131D30',{transformOrigin:'0 0'});const fl=G(709,372,()=>{for(let j=0;j<8;j++)for(let i=0;i<3;i++)R(690+i*13,268+j*13,13,13,(i+j)%2?C.ink:'#fff');R(690,268,39,104,'transparent',{boxShadow:'0 0 0 1px #17131D'})});
 const rb=foot('run',0,372,6.6);rb.style.transformOrigin='50% 100%';const du=[0,1,2,3,4].map(i=>R(-5,-5,10,10,[C.lav,C.honey,C.lav,C.honey,C.lav][i])),pl=TILE(588,196,88,42,C.amb,'+1',27),H=TL(96,296,64,'It stopped.'),s=T(98,344,25,'More trial and error in 2027.',{c:C.g}),tg=TAG(40,40,'TRY 2,000,000',C.ink,'#fff',17);
 [1.4,1.9,2.4,2.9].forEach(a=>cue(a,'step',.5));cue(3.2,'skid',.9);cue(5.2,'coin',1);
 return(b,t)=>{set(gl,{sx:P(b,.9,.8)});set(fl,{sy:sp((b-1.1)*1.1)});vis(fl,b>1.1);pop(tg,b,1.1);
  vis(rb,b>1);if(b<3.2){RUN(rb,t,11);set(rb,{x:lp(-120,470,cl((b-1.05)/2.15)),y:hop(0,b*2.6,7)})}else{const p=P(b,3.2,1.6,x=>1-(1-x)**3),lean=b<4.4?lp(-17,0,0)*(1-P(b,4,.4)):0;const tip=b>=4.2?19*Math.sin(cl((b-4.2)/1)*Math.PI)*1:0;pose(rb,b<4.2?'run':b<5.2?'stand':'cheer');set(rb,{x:lp(470,632,p),y:b>5.2?hop(0,b*.99,18*Math.max(.25,1-(b-5.2)/6)):0,r:lean+tip})}
  du.forEach((e,i)=>{const u=b-3.25-i*.16;vis(e,u>0&&u<1.1);set(e,{x:lp(470,632,P(b,3.2,1.6,x=>1-(1-x)**3))-34-u*40-i*5,y:366-u*(26+i*7),s:1.9-u*1.4})});
  pop(pl,b,5.2);if(b>5.7)set(pl,{y:hop(0,b*.99,18*Math.max(.25,1-(b-5.2)/6))});drop(H,b,6,{g:.045});wipeT(s,b,6.7,.9)}},0);
