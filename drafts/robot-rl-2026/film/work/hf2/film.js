// Version 2: the same idea told once, slowly. A dog learns with treats, a robot learns with points,
// then three real results, one joke and one line to take home. b = beats since the act began.
const full=[0,0,1000,563];
const hop=(b,a=5)=>-Math.abs(Math.sin(b*Math.PI))*a;
// the one sentence on screen: always in the same place
const say=(a,z,lines,c=C.ink,o={})=>{const L=ls(o.x??60,o.y??98,o.s??48,o.lh??56,lines,{c});const f=b=>{const p=P(b,z-.4,.4,inQ);L.forEach((e,i)=>{drop(e,b,a+i*(o.lg??.5),{g:.022,h:.32});e.style.opacity=1-p;set(e,{y:-20*p})})};f.L=L;return f};
const note=(t,c=C.g,y=548)=>T(60,y,16,t,{f:'m',c});
const bubble=(x,y,w,h,lines,s,side)=>G(side=='r'?x+w:x,y+h,()=>{R(x,y,w,h,'#fff',{boxShadow:`0 0 0 4px ${C.ink}`});const k=side=='r'?x+w-34:x+18;R(k,y+h,16,4,'#fff');R(k-4,y+h,4,12,C.ink);R(k+16,y+h,4,12,C.ink);R(k,y+h+4,16,8,'#fff');R(k,y+h+12,16,4,C.ink);return lines.map((l,i)=>T(x+w/2,y+h/2+s*.34+(i-(lines.length-1)/2)*s*1.2,s,l,{a:'c'}))});
const flag=(x,y,h=120)=>G(x,y,()=>{for(let j=0;j<h/13;j++)for(let i=0;i<3;i++)R(x-19+i*13,y-h+j*13,13,13,(i+j)%2?C.ink:'#fff')});
const org=e=>{e.style.transformOrigin='50% 100%';return e};
const fly=(b,at,d,x0,y0,x1,y1,h)=>{const u=cl((b-at)/d);return{x:lp(x0,x1,u),y:lp(y0,y1,u)-4*h*u*(1-u),r:u*360}};
const inside=(e,from,to)=>{e.in.style.left=-to[0]+'px';e.in.style.top=-to[1]+'px'};
const box=(e,r)=>{rect(e,r);e.in.style.left=-r[0]+'px';e.in.style.top=-r[1]+'px'};

// ───────── 1 · the dog (44 beats)
SH('dog',44,()=>{R(...full,C.paper);R(0,452,1000,2,'#17131D22');
 const s=[say(-4,8,['How do you teach','a dog to sit?']),say(8.2,16,['You can’t explain it.']),say(16.2,24,['So you let it try things.']),say(24.2,32,['When it sits,','it gets a treat.']),say(32.2,99,['After enough tries,','it just sits.'])];
 const own=org(foot('owner',800,452,15)),d=org(foot('dog',430,452,9.4)),hb=S('bone',662,300,4.4);
 const b1=bubble(420,196,236,72,['Kindly bend your','back legs, please.'],21,'r'),b2=bubble(300,214,64,58,['?'],38,'r');
 const no=[0,1,2].map(()=>TILE(546,250,150,42,C.mist,'no treat',22,C.ink)),yes=TILE(546,222,150,46,C.amb,'treat!',26,C.ink),bone=G(0,0,()=>S('bone',-24,-15,4.4)),ht=[0,1,2].map(i=>G(0,0,()=>S('heart',-15,-14,2.6+i*.5)));
 const n=40,r=rnd(12),good=[...Array(n)].map((_,i)=>i==3||i>3&&r()<(i-5)/20),sq=good.map((g,i)=>G(50+i*23,510,()=>R(40+i*23,500,20,20,g?C.amb:'#CFC6E2')));
 const lab=T(40,491,16,'EVERY TRY',{f:'m',c:C.g}),tg=TAG(866,460,'TRY 1',C.ink,'#fff',16);
 const at=i=>i<3?18.4+i*2:i==3?26.9:33+(i-4)*.2;
 [.5,.9,1.3,1.7].forEach(k=>cue(k,'step',.5));cue(2.2,'boing',.4);cue(9,'pop',.7);for(let i=0;i<9;i++)cue(9.1+i*.16,'type',.4);cue(11.5,'pop',.8,2);
 [17.1,19.1,21.1].forEach(k=>cue(k,'swish',.5));[18.4,20.4,22.4].forEach(k=>cue(k,'pock',.55));
 cue(25,'thud',.4);cue(26,'swish',.5);cue(26.9,'coin',1);for(let i=4;i<n;i++)good[i]?cue(at(i),'pop',.35,i%5):cue(at(i),'click',.3);cue(41,'coin',.8);
 return(b,t)=>{s.forEach(f=>f(b));
  set(own,{x:0,y:b>40.8?hop(b,14*(b<43.5)):0});pose(own,'owner');set(hb,{x:0,r:0});vis(hb,!(b>26&&b<28.4)&&b<41);
  const wag=Math.floor(t*7)%2;let p=wag?'dog':'dog2',v={};
  if(b<2){p=Math.floor(t*9)%2?'dogr':'dog';v={x:lp(-300,0,1-(1-b/2)**1.6),y:hop(b*2.4,10)}}
  else if(b<8)v={r:b>2.2&&b<3.4?Math.sin((b-2.2)*9)*5*kick(b,2.2,2):0};
  else if(b<16)v={r:-7*P(b,11.4,.5)*(b<15.5)};
  else if(b>=17&&b<18.4){const u=(b-17)/1.4;v={y:-Math.sin(u*Math.PI)*120,r:-360*io(u)};p='dogr'}
  else if(b>=19&&b<20.4){const u=(b-19)/1.4;v={x:-90*Math.sin(u*Math.PI),r:-180*Math.sin(u*Math.PI)**.5,y:-150*Math.sin(u*Math.PI)**.6};p='dogr'}
  else if(b>=21&&b<22.6){v={sx:Math.cos((b-21)/1.6*Math.PI*4)};if(Math.abs(v.sx)<.12)v.sx=.12;v.sy=1;p='dogr'}
  else if(b>=25&&b<32){p=wag?'sit':'sit2';const u=b-25;v={sy:1-.16*Math.exp(-5*u)*Math.cos(9*u),sx:1,y:b>26.9&&b<29?hop(b-26.9,12):0}}
  else if(b>=32&&b<40.4){const i=Math.floor((b-33)/.2)+4,g=b<33?1:good[cl(i,0,n-1)];if(g)p=wag?'sit':'sit2';else{p='dogr';v={y:-34*(i%2),r:[-12,10,0][i%3]}}}
  else if(b>=40.4){p=wag?'sit':'sit2';if(b>41&&b<43.5)v={y:hop(b,9)}}
  pose(d,p);set(d,v);
  pop(b1,b,9);vis(b1,b>9&&b<15.7);pop(b2,b,11.5);vis(b2,b>11.5&&b<15.7);if(b>11.5)set(b2,{y:Math.sin(b*3)*3,s:.55+.45*sp((b-11.5)*1.3)});
  no.forEach((g,i)=>{const a=18.4+i*2;pop(g,b,a);vis(g,b>a&&b<a+1.5)});pop(yes,b,27);vis(yes,b>27&&b<31.6);
  vis(bone,b>26&&b<26.95);set(bone,fly(b,26,.9,680,315,520,345,46));ht.forEach((h,i)=>{const u=b-27-i*.35;vis(h,u>0&&u<3);set(h,{x:470+i*34+Math.sin(u*3+i)*6,y:270-u*22,s:sp(u*1.5),o:cl(3-u)})});
  sq.forEach((g,i)=>pop(g,b,at(i)));wipeT(lab,b,18.2);const k=good.findIndex((_,i)=>at(i)>b);tg.t('TRY '+(k<0?n:Math.max(1,k)));pop(tg,b,18.2)}},1.3);

// ───────── 2 · the robot (60 beats)
SH('bot',60,()=>{const cap=R(0,0,1000,190,C.paper),lf=BX(0,190,500,373,C.cream),bgd=R(500,190,500,373,C.lav),gl=R(0,452,1000,2,'#17131D33');
 U=lf.in;const d=org(foot('sit',250,470,8.6));U=lf.parentNode;const sky=R(1000,0,500,563,C.sky),cd=[S('cloud',560,196,6),S('cloud',800,236,4.5)],grass=R(1000,500,1000,63,C.mint);
 // many robots, each in its own square
 const N=40,cx=i=>104+(i%10)*88,cy=i=>258+(i/10|0)*82,r=rnd(4),rr=[...Array(N)].map(()=>[r(),[...Array(30)].map(()=>r())]);let mon,tiles=[],bots=[];
 const grid=G(0,0,()=>{mon=G(0,0,()=>{R(460,560,80,64,C.ink);R(350,620,300,16,C.ink);R(24,150,952,418,C.ink);R(44,170,912,378,C.lav)});for(let i=0;i<N;i++)tiles.push(R(cx(i)-41,cy(i)-64,82,76,C.mist));for(let i=0;i<N;i++){const e=foot('run',cx(i),cy(i)+4,3.2);e.style.transformOrigin='50% 60%';bots.push(e)}});
 const fg=flag(880,452,130),goal=TAG(818,284,'WALK HERE',C.ink,'#fff',16);
 const rb=org(foot('stand',0,0,9.4));
 const s=[say(.5,8,['Robots now learn','the same way.']),say(8.2,16,['This one is learning to walk.']),say(16.2,28,['A step earns a point.','A fall loses one.'],C.ink,{lg:6}),say(29,40,['Then it tries again.','Millions of times.'],C.ink,{lg:2}),say(40.4,52,['It practises in a video-game','world, so falling is free.']),say(52.3,99,['Then it walks out','into the real world.'])];
 const lb=[TAG(128,496,'DOG GETS A TREAT',C.ink,'#fff',17),TAG(620,496,'ROBOT GETS A POINT',C.ink,'#fff',17)];
 const bone=G(0,0,()=>S('bone',-30,-19,5.4)),pt=G(0,0,()=>{R(-40,-21,80,42,C.amb);T(0,10,28,'+1',{f:'m',a:'c'})});
 const X=[150,250,350,450,550],ST_=[17.2,18.4,19.6,20.8],pl=ST_.map((a,i)=>TILE(X[i+1]-36,226,72,42,C.amb,'+1',26)),mi=TILE(604,300,96,52,C.coral,'−1',34,'#fff'),sc=TAG(60,484,'POINTS 0',C.ink,'#fff',20),tr=TAG(640,58,'TRY 1',C.ink,'#fff',21);
 cue(0,'whoosh',.8);[3,5].forEach(a=>{cue(a,'coin',.8)});cue(8,'whoosh',.7);cue(9.4,'pop',.6);[11,12,13,14].forEach(a=>cue(a,'click',.4));ST_.forEach((a,i)=>{cue(a,'step',.8);cue(a+.15,'pop',.8,i)});cue(22.5,'fall',.6);cue(23.2,'thud',1);cue(23.5,'fail',.9);
 cue(28,'whoosh',.8);for(let i=0;i<26;i++)cue(29.5+i*.4,i%4==1&&i<16?'pock':'click',.32);cue(40,'whoosh',.8);cue(41,'select',.7);cue(52,'whoosh',.8);cue(53.4,'thud',.8);for(let i=0;i<8;i++)cue(54.4+i*.5,'step',.55);cue(58,'riser',.8);
 const S0=9.4/3.2,I0=16;
 return(b,t)=>{s.forEach(f=>f(b));
  // two halves, then the robot's half takes over
  const q=P(b,0,.9),z=P(b,8,1);vis(cap,b<9.2);rect(cap,[0,0,1000,190*1]);cap.style.clipPath=`inset(0 0 0 ${b<1?0:0}%)`;
  box(lf,[lp(-500,0,q)-560*z,190,500,373]);rect(bgd,[lp(lp(1000,500,q),0,z),lp(190,0,z),lp(500,1000,z),lp(373,563,z)]);bgd.style.background=b<40?C.lav:mix(C.lav,C.mist,P(b,40,1));
  pose(d,Math.floor(t*7)%2?'sit':'sit2');const drp=[3,5].filter(a=>b>=a-1&&b<a+.02)[0];const hp=b>3&&b<7.6?hop(b-3,16*Math.max(kick(b,3,1.1),b>5?kick(b,5,1.1):0)):0;set(d,{y:hp});
  [bone,pt].forEach((g,i)=>{vis(g,!!drp);if(drp){const u=b-drp+1;set(g,{x:lp(i?750:290,i?750:290,u),y:lp(228,i?310:330,u*u),r:i?0:u*300,s:1.1*sp(u*3.2)})}});lb.forEach((g,i)=>{pop(g,b,1.4+i*.3);vis(g,b>1.4+i*.3&&b<8)});
  vis(gl,b>8.6&&b<28);vis(fg,b>9.2&&b<28);set(fg,{sy:sp((b-9.2)*1.1)});pop(goal,b,9.6);vis(goal,b>9.6&&b<28);
  // the learner
  let x=750,y=470,p='stand',ro=0,k=1;
  if(b<8){y=470+hp}else if(b<9.4){const u=P(b,8,1.3);x=lp(750,X[0],u);y=lp(470,452,u)}
  else if(b<17){x=X[0];y=452;ro=b>10.6?Math.sin((b-10.6)*Math.PI)*8*(b<16.6):0;p=b>12.6&&b<14?'run2':b>14.6&&b<16?'run':'stand'}
  else if(b<22.4){x=X[0];y=452;ST_.forEach((a,i)=>{const u=cl((b-a+.35)/.5);x=lp(x,X[i+1],io(u));if(u>0&&u<1){y-=Math.sin(u*Math.PI)*22;ro=Math.sin(u*Math.PI)*9;p=i%2?'run':'run2'}});if(b>21.2)ro=Math.sin((b-21.2)*7)*6}
  else if(b<52){const u=P(b,22.4,.8,inQ);x=lp(550,600,u);ro=90*u;y=452-Math.sin(u*Math.PI)*20-26*u;p=b>23?'down':'run';if(b>23.2)y-=Math.abs(Math.sin(cl((b-23.2)/.7)*Math.PI))*14}
  if(b>=52){const u=cl((b-52.2)/1.2);p='run';y=lp(330,500,u)-Math.sin(u*Math.PI)*110;x=lp(330,560,u);k=lp(.25,1,u);if(b>54){x=560+(b-54)*52;y=500+hop((b-54)*2,8)}if(b>53.4&&b<54)k=1-.06*kick(b,53.4,6)}
  vis(rb,b<28||b>52.2);if(b>54){RUN(rb,t,8)}else pose(rb,p);set(rb,{x,y,r:ro,s:k});
  pl.forEach((g,i)=>{const a=ST_[i]+.15;pop(g,b,a);vis(g,b>a&&b<28)});pop(mi,b,23.3);vis(mi,b>23.3&&b<28);const got=ST_.filter(a=>b>a+.15).length-(b>23.4);sc.t('POINTS '+got);pop(sc,b,16.6);vis(sc,b>16.6&&b<28);
  // pull back to forty of them, then to the screen they live on
  vis(grid,b>=28);if(b>=28){const a=P(b,28,1.8,io),m=P(b,40,1.2),w=P(b,52,1.2);const k0=lp(S0,1,a),S=lp(k0,.62,m);let tx=lp(622-S0*cx(I0),0,a),ty=lp(430-S0*(cy(I0)-22),0,a);tx=lp(lp(tx,190,m),20,w);ty=lp(lp(ty,128,m),150,w);if(w>0){tx-=w*30}
   set(grid,{x:tx,y:ty,s:S});vis(mon,b>=40);mon.style.opacity=P(b,40,.3,lin);
   const bad=lp(.95,.04,cl((b-29.5)/8.5));bots.forEach((e,i)=>{const o=rr[i],v=(b-28)/1.5+o[0],n=Math.floor(v),u=v-n,first=i==I0&&b<29.6,f=first||(o[1][n%30]<bad&&u>.4&&b>29);
    if(f){pose(e,'down');set(e,{r:90,y:first?0:-Math.sin(cl((u-.4)/.25)*Math.PI)*8+6})}else{RUN(e,t+o[0],8);set(e,{x:Math.sin(v*3)*5,y:hop(b*2+o[0],3)})}
    tiles[i].style.background=f?C.coral:mix(C.mist,C.honey,cl((b-30-o[0]*5)/3));tiles[i].style.opacity=P(b,28.6,1)})}
  tr.t('TRY '+nf(Math.max(1,3e6*cl((b-29.4)/9.8)**4)));pop(tr,b,28.6);vis(tr,b>28.6&&b<39.8);
  const w=P(b,52,1);rect(sky,[lp(1000,520,w),0,480,563]);rect(grass,[lp(1000,520,w),500,480,63]);cd.forEach((e,i)=>{vis(e,b>52);set(e,{x:lp(500,0,w)-(b-52)*(4+i*3)})})}},1.3);

// ───────── 3 · it paid off (8)
SH('pay',8,()=>{const w=WAVE(C.vio,50,860,480),s=say(.5,99,['In 2026,','the practice paid off.'],'#fff',{s:84,lh:92,y:212}),am=R(48,132,0,96,C.amb);U.insertBefore(am,U.children[U.children.length-3]);
 const g=[...Array(6)].map((_,i)=>org(foot('run',0,520,7))),pl=g.map(()=>G(0,0,()=>{R(-28,-15,56,30,C.amb);T(0,7,20,'+1',{f:'m',a:'c'})}));cue(0,'slam',.9);for(let i=0;i<12;i++)cue(.8+i*.5,'step',.4);g.forEach((_,i)=>cue(2+i*.7,'pop',.5,i));
 return(b,t)=>{w(P(b,0,1.1,lin));s(b);s.L[0].style.color=C.ink;rect(am,[44,132,356*P(b,.35,.6),98]);g.forEach((e,i)=>{const x=-120-i*170+b*190;RUN(e,t+i*.05,10);set(e,{x,y:hop(b*2+i*.3,8)});const u=b-2-i*.7;vis(pl[i],u>0);set(pl[i],{x,y:384+hop(b*2+i*.3,8),s:sp(u*1.4)})})}},1.3);

// ───────── 4 · table tennis (12)
const panel=(c)=>BX(0,190,1000,373,c);
SH('pong',12,()=>{const top=R(0,-190,1000,190,C.paper),pn=panel(C.vio);let arm,pad,opp,op2,ball,tr=[];U=pn.in;MOS(0,190,1000,376,47,MV,11);
 const st=G(0,0,()=>{table(330,433,1.3);arm=G(240,445,()=>{S('arm',176,305,10);pad=G(292,445,()=>S('paddle',278,401,4.6,{s:{transform:'rotate(24deg)'}}))});opp=G(796,521,()=>{foot('human',800,535,10);op2=G(742,450,()=>S('paddle',714,401,4.4,{s:{transform:'rotate(-30deg)'}}))});for(let i=0;i<9;i++)tr.push(R(-6,-6,12,12,C.amb));ball=R(-10,-10,20,20,'#fff')});
 const pt=TILE(196,232,96,50,C.amb,'+1',32),lb=TAG(400,214,'BEAT EACH OF 3 PROS AT LEAST ONCE',C.ink,'#fff',16),so=note('ACE, BY SONY AI. MARCH 2026','#fff');U=pn.parentNode;
 const s=say(.6,99,['This robot beat professional','table tennis players.']);
 const H=[2.5,3.5,4.5,5.5,6.25,7,7.75,8.5];H.forEach((k,i)=>cue(k,i%2?'pong':'ping',.9));cue(8.5,'slam',.5);cue(9.2,'coin',1);cue(0,'whoosh',.8);
 const pos=b=>{if(b<H[0]){const u=cl((b-1.7)/.8);return[lp(250,342,u),lp(330,410,u*u)]}if(b>=8.5){const u=(b-8.5)/.8;return[lp(714,342,0)-lp(0,0,u),lp(425,360,u)]}let i=H.findIndex((k,j)=>b<(H[j+1]??99));const u=cl((b-H[i])/(H[i+1]-H[i])),rt=i%2==0,x=rt?lp(342,714,u):lp(714,342,u);return[x,u<.66?410+15*(u/.66)-4*62*(u/.66)*(1-u/.66):425-22*((u-.66)/.34)-4*14*((u-.66)/.34)*(1-(u-.66)/.34)]};
 // the last ball is the robot's: it goes past the player
 const P2=b=>{if(b<7.75)return pos(b);const u=(b-7.75)/.75;if(u<.45)return[lp(342,560,u/.45),lp(405,425,(u/.45)**2)];return[lp(560,1080,(u-.45)/.9),lp(425,300,(u-.45)/.9)]};
 return(b,t)=>{rect(top,[0,lp(-190,0,P(b,0,.8)),1000,190]);box(pn,[0,lp(563,190,P(b,.1,1)),1000,373]);pn.in.style.top=-190+'px';s(b);
  set(arm,{x:lp(-400,0,P(b,.6,1)),r:Math.sin(b*1.5)*1.5});vis(ball,b>1.7);const c=P2(b);set(ball,{x:c[0],y:c[1]});tr.forEach((r,i)=>{const bb=b-(i+1)*.06,q=P2(bb);vis(r,bb>1.8);set(r,{x:q[0],y:q[1],s:1-i*.07,o:.9-i*.09})});
  let a=0,o=0;[2.5,3.5,4.5,5.5,6.25,7,7.75].forEach((k,i)=>{const v=b>k-.12?Math.exp(-6*Math.abs(b-k)):0;i%2?o+=v:a+=v});o+=b>8.3?Math.exp(-3*Math.abs(b-8.5)):0;set(pad,{r:-42*Math.min(1,a),x:12*Math.min(1,a)});set(op2,{r:42*Math.min(1,o),x:-14*Math.min(1,o)});
  set(opp,{x:lp(400,0,P(b,.8,1)),y:b<8.5?hop(b*2,4):-Math.sin(cl((b-8.5)/.9)*Math.PI)*46,r:b>8.5?8*P(b,8.5,.5):0});pop(pt,b,9.2);if(b>9.6)set(pt,{y:hop(b,12)});pop(lb,b,3);wipeT(so,b,1.4)}},1.2);

// ───────── 5 · half marathon (12): the two runners move to scale
SH('race',12,()=>{const top=R(0,-190,1000,190,C.paper),am=R(1000,190,1000,373,C.amb),s=say(.6,99,['This one ran a half marathon','faster than any human ever has.']);
 const x0=336,x1=868,T0=2.5,D=5.6,DH_=D*57.333/50.433,lane=G(0,0,()=>{[[232,C.vio],[372,C.deep]].forEach(([y,c])=>{R(0,y,1000,128,c);R(0,y,1000,3,'#ffffff80');R(0,y+125,1000,3,'#ffffff80')});R(x0-4,232,4,268,'#ffffff90')});
 const fl=flag(900,500,268),L=[['Robot',232],['Human record',372]].map(([l,y])=>[T(60,y+44,24,l,{c:'#fff'}),T(60,y+100,54,'0:00',{c:'#fff',f:'m',ls:-3})]);
 const r1=org(foot('run',0,346,6)),r2=org(foot('human',0,486,6.4)),pt=TILE(690,250,84,46,C.amb,'+1',30),so=note('HONOR’S ROBOT, BEIJING HALF MARATHON (21.1 KM), APRIL 2026',C.ink,540);
 cue(0,'whoosh',.8);cue(T0,'pock',.8);for(let i=0;i<22;i++)cue(T0+.2+i*.25,'step',.28);cue(T0+D,'coin',1);cue(T0+DH_,'pock',.6);
 const ck=u=>{const s=Math.round(u);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
 return(b,t)=>{rect(top,[0,0,1000,190*P(b,0,.7)]);rect(am,[lp(1000,0,P(b,.05,.8)),190,1000,373]);s(b);set(lane,{x:lp(1000,0,P(b,.3,1))});set(fl,{sy:sp((b-1.1)*1.1)});vis(fl,b>1.1);
  [[r1,D,3026],[r2,DH_,3440]].forEach(([e,d,sec],i)=>{const u=cl((b-T0)/d),go=b>T0&&u<1;vis(e,b>.9);const x=lp(x0-50,x1-50,u)-lp(330,0,P(b,.9,1));if(!i){if(u>=1)pose(e,'cheer');else if(go||b<1.9)RUN(e,t,11);else pose(e,'stand')}set(e,{x,y:go?hop(b*2.6,7):u>=1&&!i?hop(b,14):0,r:go&&i?Math.sin(b*8)*4:0});wipeT(L[i][0],b,1.1+i*.2);vis(L[i][1],b>1.4);txt(L[i][1],ck(sec*u));const hit=T0+d;set(L[i][1],{s:1+.1*kick(b,hit,5)*(b>hit)});L[i][1].style.transformOrigin='0 60%'});
  pop(pt,b,T0+D);if(b>T0+D+.4)set(pt,{y:hop(b,10)});wipeT(so,b,1.5)}},1.2);

// ───────── 6 · juice (12)
SH('juice',12,()=>{const bgm=R(0,563,1000,563,C.mint),top=R(0,0,0,190,C.paper),s=say(.6,99,['This one served juice for about','7 hours without a mistake.']);
 const belt=G(0,0,()=>{R(0,480,1000,16,C.ink);R(0,496,1000,67,C.deep)}),dots=[...Array(24)].map((_,i)=>R(i*48,508,22,5,'#ffffff50')),gs=[...Array(12)].map((_,i)=>org(foot('juice',0,480,8.4))),arm=G(150,480,()=>S('arm',40,326,11)),dr=R(-6,0,12,60,C.amb,{transformOrigin:'50% 0'});
 const h=T(520,352,150,'0',{ls:-6}),hw=T(620,352,56,'hours'),mk=TAG(824,284,'0 MISTAKES',C.ink,'#fff',17),so=note('RL-100, SCIENCE ROBOTICS, 2026','#fff',548);
 cue(0,'whoosh',.8);for(let i=1;i<=7;i++)cue(1.5+i,'glass',.8,i);cue(9.2,'coin',.9);
 return b=>{rect(bgm,[0,lp(563,0,P(b,0,.9)),1000,563]);rect(top,[0,0,1000,190*P(b,.05,.8)]);s(b);set(belt,{y:lp(120,0,P(b,.3,1))});const v=Math.max(0,b-1.5),n=Math.floor(v),u=P(v-n,0,.45,io),sh=n+u;
  dots.forEach((e,i)=>{vis(e,b>.7);set(e,{x:((sh*120)%48)-48})});gs.forEach((e,i)=>{const x=250+(sh-i)*120;vis(e,b>1.2&&x>150&&x<1080);set(e,{x,s:i>sh-.02&&i>0&&x<260?Math.max(.01,sp((sh-i+1)*2)):1,r:-5*Math.sin(cl((v-n)/.45)*Math.PI)})});
  set(arm,{x:lp(-300,0,P(b,.5,1)),r:Math.sin(cl(v-n)*Math.PI)*4});vis(dr,0);const k=cl(n,0,7);txt(h,String(k));vis(h,b>1.2);vis(hw,b>1.2);h.style.transformOrigin='40% 80%';set(h,{s:1+.09*kick(b-1.5-k,0,6)*(k>0)});pop(mk,b,2);if(b>9.2)set(mk,{s:1+.18*kick(b,9.2,3)});wipeT(so,b,1.4)}},1.2);

// ───────── 7 · what the points are for (12)
SH('rule',12,()=>{const w=WAVE(C.night,50,1000,563),s=say(.6,99,['But a robot only learns','what you give it points for.'],'#fff');
 const row=[['bolt','Run fast'],['shoe','Stay on your feet'],['star','Stop at the end']].map(([i,l],k)=>{const y=206+k*104;return G(500,y+45,()=>{const bk=R(60,y,880,90,k==2?'#3B2F5C':C.paper),a=art(i),c=k==2?'#fff':C.ink;S(i,114-a.w*2,y+45-a.h*2,4);T(180,y+57,36,l,{c});return bk})});
 const pt=[0,1].map(k=>TILE(812,228+k*104,100,46,C.amb,'+1',32)),no=G(840,460,()=>{T(912,470,30,'no points',{a:'r',c:C.coral})}),hl=G(500,459,()=>{[[60,414,880,5],[60,499,880,5],[60,414,5,90],[935,414,5,90]].forEach(q=>R(...q,C.coral))});
 cue(0,'whoosh',.7);[1.8,2.2,2.6].forEach(a=>cue(a,'swish',.4));cue(4,'coin',.7);cue(5,'coin',.7);cue(6.6,'fail',.9);
 return b=>{w(P(b,0,1.1,lin));s(b);row.forEach((g,i)=>{vis(g,b>1.8+i*.4);set(g,{x:lp(1000,0,P(b,1.8+i*.4,1))})});pt.forEach((g,i)=>pop(g,b,4+i));pop(no,b,6.6);vis(hl,b>6.6&&(b>8||Math.floor(b*5)%2));set(hl,{s:1+.02*Math.sin(b*4)*(b>8)})}},.02);

// ───────── 8 · very fast (8)
SH('fast',8,()=>{const bk=R(...full,C.vio),tk=G(0,0,()=>track(340,223,3,C.deep)),ln=[...Array(26)].map((_,i)=>R(0,200+(i*53)%340,60+(i*37)%120,5,i%3?'#ffffff55':C.lav)),s=say(.4,99,['So this one ran','very, very fast.'],'#fff');
 const wall=G(0,0,()=>{for(let i=0;i<7;i++)R(0,180+i*55,90,55,i%2?C.ink:C.amb);R(-14,180,14,383,'#fff')}),gh=[...Array(6)].map(()=>foot('run',0,520,11)),tg=TAG(560,60,'100 METRES IN 8.86 SECONDS',C.amb,C.ink,17);
 cue(0,'whoosh',.9);for(let i=0;i<14;i++)cue(.5+i*.5,'step',.5);cue(3,'pop',.6);cue(6.4,'riser',1);
 return(b,t)=>{const v=b*b*30+b*260;ln.forEach((e,i)=>set(e,{x:1100-((v*(1.2+i%4*.25)+i*197)%1400),sx:.6+b*.14}));set(tk,{x:0});s(b);pop(tg,b,3);
  const x=lp(-250,400,P(b,.1,1.8))+Math.sin(b*1.7)*24+lp(0,120,P(b,6.6,1.4,inQ));gh.forEach((e,i)=>{const l=5-i;RUN(e,t-l*.03,13);set(e,{x:x-l*(8+b*4),y:hop(b*3-l*.1,10),r:6,o:[.08,.12,.18,.28,.42,1][i]})});vis(wall,b>6.7);set(wall,{x:lp(1040,690,P(b,6.7,1.3,lin))})}},.02);

// ───────── 9 · crash (8, hard cut)
SH('crash',8,()=>{const all=G(500,281,()=>{R(-60,-60,1120,690,C.coral);R(-60,506,1120,120,'#B8322B')});U=all;const bar=G(860,563,()=>{for(let i=-1;i<10;i++)R(790,i*63,330,63,i%2?C.ink:C.amb);R(770,-60,20,690,'#fff')});const rb=foot('down',650,500,13);rb.style.transformOrigin='50% 55%';
 const r=rnd(9),db=[];for(let i=0;i<46;i++){const z=8+Math.floor(r()*4)*7,x=330+r()*400,y=190+r()*290;db.push([R(-z/2,-z/2,z,z,[C.amb,C.honey,'#fff',C.vio,C.ink][i%5]),x,y,r()*400-200,r()])}
 U=all.parentNode;const s=say(1.1,99,['Nobody gave it points','for stopping.'],'#fff'),so=[T(60,530,16,'THE CRASH IS REAL: BEIJING, 25 AUGUST 2026 (AP).',{f:'m',c:'#fff'}),T(60,551,16,'THE BIT ABOUT POINTS IS OUR JOKE.',{f:'m',c:'#fff'})];cue(0,'crash',1);[.6,1.1,1.6].forEach(a=>cue(a,'pock',.5));cue(4.6,'boing',.5);
 return(b,t)=>{const k=kick(b,0,1.9);set(all,{x:Math.sin(t*95)*20*k,y:Math.cos(t*80)*16*k,s:1.02+.05*k,r:Math.sin(t*60)*1.2*k});set(bar,{x:26*Math.exp(-3*b)*Math.cos(b*7),r:3*Math.exp(-2.4*b)*Math.cos(b*7)});const p=P(b,0,2.2);
  set(rb,{x:lp(76,0,p),y:lp(-40,0,p),r:lp(8,34,p)+(b>4.6?Math.sin((b-4.6)*9)*5*kick(b,4.6,1.1):0),sx:1-.18*Math.exp(-6*b)});db.forEach(([e,x,y,ro,q])=>{const z=1-Math.exp(-4.5*(b+.12)),g=Math.max(0,y+b*b*9*(.5+q)),f=Math.min(g,490-q*8);set(e,{x:lp(740,x,z*1.04),y:lp(320,f,z),r:f<g?ro:ro*z+b*20*(q-.5)})});
  s(b);so.forEach((e,i)=>wipeT(e,b,2+i*.3,.6))}},1);

// ───────── 10 · the line to take home (12)
SH('end',12,()=>{const w=WAVE(C.paper,50,0,563),gl=R(0,452,1000,2,'#17131D30',{transformOrigin:'0 0'}),s=say(.8,99,['Robots got good this year','by failing millions of times.']);
 const rb=org(foot('down',640,452,10)),d=org(foot('dogr',380,452,9.4)),bone=G(0,0,()=>S('bone',-26,-17,4.8)),pt=TILE(590,202,100,50,C.amb,'+1',34),bn=G(420,226,()=>S('bone',386,206,6)),n=40,r=rnd(6),sq=[...Array(n)].map((_,i)=>G(50+i*23,510,()=>R(40+i*23,500,20,20,r()<(i-3)/24?C.amb:C.coral)));
 cue(0,'whoosh',.7);[1.2,1.6,2,2.4].forEach(a=>cue(a,'step',.5));cue(3.2,'swish',.6);sq.forEach((_,i)=>i%2||cue(2+i*.09,'click',.25));cue(6,'coin',.9);
 return(b,t)=>{w(P(b,0,1.1,lin));s(b);set(gl,{sx:P(b,.8,.9)});vis(d,b>1);const wag=Math.floor(t*7)%2;if(b<3){pose(d,Math.floor(t*9)%2?'dogr':'dog');set(d,{x:lp(-560,0,1-(1-cl((b-1)/2))**1.6),y:hop(b*2.4,10)})}else{pose(d,wag?'sit':'sit2');const u=b-3;set(d,{sy:1-.14*Math.exp(-5*u)*Math.cos(9*u),sx:1,y:b>6&&b<10?hop(b-6,12*(1-(b-6)/4)):0})}
  vis(rb,b>.9);if(b<3.2){pose(rb,'down');set(rb,{r:90,y:-34})}else{const p=P(b,3.2,.7);pose(rb,b<6?'stand':'cheer');set(rb,{r:lp(90,0,p),y:lp(-34,0,p)-Math.sin(p*Math.PI)*26+(b>6&&b<10?hop(b-6,20*(1-(b-6)/4)):0)})}
  sq.forEach((g,i)=>pop(g,b,2+i*.09));pop(pt,b,6);pop(bn,b,6);vis(bone,0);if(b>6.5)[pt,bn].forEach((g,i)=>set(g,{y:Math.sin(b*1.6+i)*5}))}},0);
