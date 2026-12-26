import base64,io,html,json,subprocess
from PIL import Image
e=html.escape
# (frame, seconds, title, motion note, hard cut?)
ACTS=[("Open","#B295FF",[
("f01",2.6,"First steps","Blocks tumble in and bounce. The rookie robot runs on, clips a block and tips over. The drone drifts past, unbothered."),
("f02",2.0,"Fall, score, get up","It lands on its face: minus one. The attempt counter spins up while it wobbles upright, then jumps: plus one."),
("f03",2.6,"Title line","Words and tags type on as one row. The row closes up from the left until only the violet ERROR block is left.")]),
("How it learns","#6B36F0",[
("f04",1.6,"Try, score, adjust","The block grows into a square. Shapes swap inside it on each beat while the three labels snap on."),
("f05",1.8,"Fail. Score. Try again.","The square stretches to full frame. Letters drop in with a wobble. Score tiles stack: minus, minus, plus."),
("f06",2.0,"200,000 worlds","Camera pulls back and back. One robot becomes twenty, then hundreds, all falling and getting up at different times."),
("f07",2.6,"Faster worlds","The grid shrinks into one panel of a banner. New panels push in from the right and the numbers count up.")]),
("Game on","#8E62FA",[
("f08",2.4,"Meet Ace","The banner becomes a card wall. The ball crosses the top panel on the beat while the lower cards slide in."),
("f09",3.0,"The scorecard","Three panels shove in one after another, one per result. Each number flips like a scoreboard."),
("f10",2.0,"Tennis with people","The ball flies out of the last panel into a tennis court. One full rally, left to right and back."),
("f11",2.0,"The wall","Stage colour flips to mint. The robot runs, plants, and hauls itself up in three stepped poses."),
("f12",1.0,"Faster","One word, edge to edge. A violet and amber wave runs through the letters.")]),
("Race day","#FFB121",[
("f13",1.8,"50:26","The clock spins up to 50:26 while robots stream along the track below."),
("f14",2.6,"One year of practice","The clock drops into a bar. The other two bars race out to scale, so the 2025 bar keeps going and going."),
("f15",2.0,"8.64 seconds","21.50 gets struck out. 8.64 slams in as the robot blurs across the lanes with its hands on its face."),
("f16",2.6,"Nobody designed this","Freeze on the pose. Design handles snap on, as if someone had drawn it. Then the reasons drop in."),
("f17",1.2,"Then it had to stop","Hard cut. Barrier, impact, pixels everywhere. The music drops out for a beat."),
("f18",2.4,"Pick a reward","The debris clears into a menu. The cursor scrolls past the obvious rewards and picks the one everybody forgot.")]),
("Real work","#F08C00",[
("f19",2.4,"Bear hug a fridge","The menu icon grows into a fridge. The small bar fills, then the big one bursts past it."),
("f20",2.0,"The snowman","The ground turns to water. The boat rocks and the snowman bobs along with it."),
("f21",2.8,"Fifteen minutes","The water flattens into a recording bar. The timer runs to 15:00, then the result types on below."),
("f22",2.4,"Seven hours of juice","The bar turns into a juice shop card. Glasses fill on repeat while the hour count climbs."),
("f23",2.0,"One shared brain","Sixteen arms in a filmstrip. One learns a move, then a ripple copies it to the rest.")]),
("The papers","#FF8FD0",[
("f24",1.2,"Icon orbit","The arms shrink into a cloud of icons that orbits, then snaps into a symmetrical grid."),
("f25",1.8,"Hours to minutes","Hours gets struck out. Minutes stamps in and the clock hand whips round."),
("f26",2.0,"100 million frames","Dots flood the screen, one block of motion data each, then part to show the robot running."),
("f27",2.4,"Seven-minute jobs","Bars grow to scale. The first two barely leave the ground. The third needs the camera to tilt up.")]),
("The fleet","#17131D",[
("f28",1.6,"400 robots","Hard cut. Exactly 400 robots, full frame. Lights flicker amber for a success and coral for a miss."),
("f29",2.8,"Every five minutes","The grid folds into three linked cards. A pulse runs round the loop. The pink tag lands last, and stays."),
("f30",2.4,"The whole year at once","Camera pulls out. Every scene gathers round 2026."),
("f31",2.8,"It stopped","Everything clears. The rookie from shot one runs on, brakes, and stops at the line. Plus one.")])]
CUTS={"f17","f28"}
P,V,Co,Pr=("Peer reviewed","#7FE3BE"),("Preprint","#7CC4FF"),("Company's own claim","#FFCF70"),("Reported by press","#FF8FD0")
SRC=[
("06","Figure trained its Helix 02 body controller in simulation “across more than 200,000 parallel environments”.",Co,[("Figure","https://www.figure.ai/news/helix-02")],""),
("07","Newton 1.0 launched at GTC in March. MuJoCo Warp runs 252× (locomotion) and 475× (manipulation) faster than MJX.",Co,[("NVIDIA","https://developer.nvidia.com/blog/newton-adds-contact-rich-manipulation-and-locomotion-capabilities-for-industrial-robotics/")],"Best case, on one RTX PRO 6000 GPU."),
("08–09","Ace learned with RL and won 3 of 5 matches against elite players. Published on the cover of Nature.",P,[("Nature","https://www.nature.com/articles/s41586-026-10338-5"),("Sony AI","https://ace.ai.sony/")],"Nature's site was down when I checked, so this rests on Sony AI's page and press coverage of the paper."),
("09","First win over a pro in December 2025. In March 2026 Ace beat all three new pros at least once.",Co,[("Robotics & Automation News","https://roboticsandautomationnews.com/2026/05/14/sony-achieves-major-breakthrough-with-tennis-playing-robot/101509/")],"These matches came after the Nature paper. In the paper itself, Ace lost both of its pro matches."),
("10","LATENT: a Unitree G1 sustains multi-shot tennis rallies with people, trained with RL on imperfect motion clips.",V,[("arXiv 2603.12686","https://arxiv.org/abs/2603.12686")],""),
("11","A G1 climbs obstacles up to 1.25 m, 96% of its height, using onboard depth sensing.",V,[("arXiv 2602.15827","https://arxiv.org/abs/2602.15827")],""),
("13–14","Honor's robot ran the Beijing half marathon in 50:26, under autonomous navigation. The human record is 57:20. The 2025 robot winner took 2:40:42.",Pr,[("Xinhua","https://english.news.cn/20260419/ecdd1f0b399e41749dd7adf03637fb30/c.html"),("Sina, RL quote","https://sports.sina.cn/2026-04-19/detail-inhuzsuz9235018.d.html?vt=4")],"The team says RL found the best way to spend energy on bends and slopes. It has not published its method."),
("15","Tiangong Ultra won the robot 100 m in 8.64 s on 26 August. The 2025 winner took 21.50 s.",Pr,[("ECNS","http://www.ecns.cn/cns-wire/2026-08-27/detail-ihfirzsm0918450.shtml"),("Red Star News","https://news.qq.com/rain/a/20260826A09PTR00")],"Bolt's 9.58 is context only. Rules differ and nobody certifies robot times."),
("16","The hands-on-face running style came out of RL in simulation. It keeps the shoulders cooler and uses less energy.",Pr,[("Cover News interview","https://www.sohu.com/a/1067807943_122014422")],"Said by the team's control engineer, Han Gang."),
("17","The robot that set the 8.86 s record on 25 August hit a padded barrier at the finish and fell, sparks flying.",Pr,[("AP","https://www.news4jax.com/business/2026/08/25/a-chinese-humanoid-robot-sets-a-new-100-meter-sprint-record-at-beijing-games/"),("TechDogs","https://www.techdogs.com/td-articles/trending-stories/everything-happened-at-world-humanoid-robot-games")],"That was the day before the 8.64 s run. TechDogs reports Tiangong Ultra also slammed into a barrier in one of its 100 m runs."),
("19","Atlas's fridge policy trained on 50–70 lb loads, then moved a loaded fridge of more than 100 lb.",Co,[("Boston Dynamics","https://bostondynamics.com/blog/training-a-humanoid-robot-for-hard-work/")],""),
("20","Disney's walking Olaf uses RL. It appears in the boat show at World of Frozen, open since 29 March.",P,[("arXiv 2512.16705","https://arxiv.org/abs/2512.16705"),("Disney","https://thewaltdisneycompany.com/news/disneyland-paris-adventure-world-opening/")],"The paper is a preprint from December 2025. Disney says a puppet may stand in on bad-weather days. The snowman drawn here is generic, not Olaf."),
("21","With 15 minutes of robot data, half of the final Ethernet runs were faster than any human-operated demo.",Co,[("Physical Intelligence","https://www.pi.website/research/rlt")],"Two hours in total, counting resets."),
("22","RL-100: 100% success on eight real tasks. Its juice robot served mall customers for about seven hours without failure.",P,[("Science Robotics","https://www.science.org/doi/10.1126/scirobotics.aed6267"),("arXiv 2510.14830","https://arxiv.org/abs/2510.14830")],""),
("23","16 two-armed robots, eight tasks, one policy improving with fleet experience: 95% average success.",V,[("arXiv 2605.00416","https://arxiv.org/abs/2605.00416")],""),
("25","FlashSAC cuts humanoid walking training from hours to minutes. Outstanding Paper at RSS 2026.",P,[("RSS awards","https://roboticsconference.org/2026/program/awards/"),("arXiv 2604.04539","https://arxiv.org/abs/2604.04539")],""),
("26","SONIC: over 100 million frames, 700 hours of motion capture, 42 million parameters, trained with RL.",P,[("Science Robotics","https://www.science.org/doi/10.1126/scirobotics.aed4592"),("Project page","https://nvlabs.github.io/GEAR-SONIC/")],""),
("27","Physical task horizon: 8 s for π0.5, 39 s for π0.7, just under 7 minutes for π1.",Co,[("Physical Intelligence","https://www.pi.website/blog/pi1")],"RL is one ingredient, not the whole reason. The horizon is where a model reaches 50% task progress."),
("28–29","The Loop: 400 robots wash dishes and share what they learn every five minutes.",Co,[("Figure","https://www.figure.ai/news/introducing-the-loop-real-world-reinforcement-learning-at-fleet-scale")],"Announced 22 December. No success rates published, and the video says so."),
]
SRC=[(a,b,(V if a=="20" else k),l,n) for a,b,k,l,n in SRC]
OUT=[("Badminton robot takes a game off Shi Yuqi, 21–4","Huge story from last week, but I found nothing saying it was trained with RL."),
("Unitree's kung fu robots at the Spring Festival Gala","Trained in simulation, by its founder's account. I found no first-hand source saying RL."),
("Drone race, human beats AI 5–4 in Abu Dhabi","The AI team's training method was not stated."),
("96 robots packing phones","Real fleet learning, but the paper does not use RL."),
("Atlas sorting parts at Hyundai","98% of sequences completed. RL is only mentioned in passing.")]
total=sum(s[1] for a in ACTS for s in a[2])
def b64(p):
    im=Image.open(p).convert('RGB').resize((1280,720),Image.LANCZOS);b=io.BytesIO();im.save(b,'WEBP',quality=84);return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
dark={"#6B36F0","#8E62FA","#17131D"}
t=0;k=0;bar='';board=''
for i,(n,c,sh) in enumerate(ACTS):
    a=t;body=''
    for f,d,ti,note in sh:
        k+=1;cut='<span class="cut">hard cut</span>' if f in CUTS else ''
        body+=f'<figure><button aria-label="Enlarge shot {k}: {e(ti)}"><img src="{b64(f"frames/{f}.png")}" alt="Frame: {e(ti)}" loading="lazy" width="1280" height="720"></button><figcaption><p class="m"><span>{k:02d}</span><span>{t:.1f}–{t+d:.1f} s</span>{cut}</p><h4>{e(ti)}</h4><p>{e(note)}</p></figcaption></figure>';t+=d
    bar+=f'<a href="#a{i}" style="flex:{t-a:.2f};background:{c};color:{"#fff" if c in dark else "#17131D"}"><b>{e(n)}</b><i>{a:.0f}s</i></a>'
    board+=f'<section class="act" id="a{i}"><h3><span style="background:{c}"></span>{e(n)}<time>{a:.1f}–{t:.1f} s</time></h3><div class="grid">{body}</div></section>'
sw=lambda L:'<ul class="sw">'+''.join(f'<li><span style="background:{h}"></span><b>{n}</b><code>{h}</code><small>{r}</small></li>' for n,h,r in L)+'</ul>'
G=[("Paper","#FAFAFC","Main ground, from your screenshot"),("Haze","#F4F0F8","Second ground, from your screenshot"),("Mist","#E8E0F6","New. Panels, closing scene"),("Ink","#17131D","Type and outlines, from your screenshot"),("Night","#241A3D","New. Dark tiles")]
VR=[("Lavender","#B295FF","From your screenshot"),("Iris","#8E62FA","New"),("Violet","#6B36F0","From your screenshot, lead colour"),("Indigo","#5422C6","New"),("Deep","#4318A3","From your screenshot"),("Plum","#260B66","New")]
AR=[("Cream","#FFE9BF","New"),("Honey","#FFCF70","New"),("Amber","#FFB121","From your screenshot"),("Marigold","#F08C00","New")]
X=[("Coral","#FF5A4F","Failure, impact"),("Pink","#FF8FD0","Side notes, paper stage"),("Sky","#7CC4FF","Outdoor stage"),("Mint","#7FE3BE","Climb stage")]
js="const fs=require('fs');const s=fs.readFileSync('art.js','utf8').split('const URL_')[0];console.log(JSON.stringify(eval(s+';({A,K})')))"
D=json.loads(subprocess.run(['node','-e',js],capture_output=True,text=True).stdout)
def spr(n):
    g=D['A'][n];im=Image.new('RGBA',(len(g[0]),len(g)));rgb=lambda h:tuple(int((h[1:] if len(h)==7 else ''.join(x*2 for x in h[1:]))[i:i+2],16) for i in(0,2,4))+(255,)
    for y,r in enumerate(g):
        for x,q in enumerate(r):
            if q in D['K']:im.putpixel((x,y),rgb(D['K'][q]))
    b=io.BytesIO();im.save(b,'PNG');return f'<img src="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}" alt="{n}" style="height:{im.height*5}px;width:auto">'
poses=''.join(map(spr,['stand','run','cover','cheer','down','human']));things=''.join(map(spr,['paddle','racket','fridge','snow','boat','plug','juice','orange','dish','arm','chip','drone','trophy','medal','clock','book','box','shoe','star','bolt','heart','cursor']))
rows=''.join(f'<tr><td>{a}</td><td>{e(b)}{f"<br><span class=why>{e(n)}</span>" if n else ""}</td><td><span class="k" style="background:{q[1]}">{e(q[0])}</span></td><td>{"<br>".join(f"<a href={chr(34)}{u}{chr(34)} target=_blank rel=noopener>{e(x)}</a>" for x,u in l)}</td></tr>' for a,b,q,l,n in SRC)
out=''.join(f'<tr><th>{e(a)}</th><td>{e(b)}</td></tr>' for a,b in OUT)
page=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Robots 2026, a year of trial and error: storyboard</title>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Inter:wght@400;500;600&family=Space+Mono&display=swap" rel="stylesheet"><style>{open("page.css").read()}</style></head><body>
<header class="w"><h1>Robots 2026: a year of trial and error</h1><p>A storyboard for a {total:.0f}-second film about reinforcement learning in robotics this year. A small robot falls over in the first shot. It takes the whole film, and the whole year, to learn to stop at the line.</p>
<dl><div><dt>Length</dt><dd>{total:.1f} s</dd></div><div><dt>Frame</dt><dd>1920 × 1080, 25 fps</dd></div><div><dt>Shots</dt><dd>{k}</dd></div><div><dt>Hard cuts</dt><dd>2 (34.6 s, 57.2 s)</dd></div><div><dt>Sound</dt><dd>Music and effects, no voice</dd></div></dl></header>
<nav class="bar" aria-label="Timeline">{bar}</nav><main><div class="w">{board}</div>
<div class="guide"><div class="w"><h2>Where every fact comes from</h2><p>Each number on screen, with its source. Coloured labels show how strong the evidence is.</p><div class="tw"><table class="src"><tr><th>Shot</th><th>Claim</th><th>Evidence</th><th>Source</th></tr>{rows}</table></div>
<h3>Left out on purpose</h3><div class="tw"><table>{out}</table></div><p class="why">The attempt counters, the “oh no”, the reward menu and the final stop are story, not claims.</p></div></div>
<div class="w" style="padding-top:72px;padding-bottom:88px"><h2>Style guide</h2><h3>Colour</h3><p>The violet and amber from your screenshot lead. I added in-between steps so tiles and pixel patterns have enough range, plus four accents for whole-screen changes.</p>{sw(G)}{sw(VR)}{sw(AR)}{sw(X)}
<p>Three colours carry meaning all the way through: violet is the robot, amber is a reward, coral is a failure.</p>
<h3>Type</h3><div class="ty"><div class="s1">Faster</div><p><b>Headlines: Instrument Sans Medium.</b> Tight tracking, short lines, sentence case.</p></div><div class="ty"><div class="tags"><span style="background:#B295FF">TRIAL</span><span style="background:#FF8FD0">+</span><span style="background:#6B36F0;color:#fff">ERROR</span></div><p><b>Tags and sources: Space Mono.</b> Capitals in solid square blocks. The same face credits the source on screen.</p></div><div class="ty"><div class="s4">Stop at the line<small>Never mentioned until now.</small></div><p><b>Interface: Inter.</b> Only inside menus and the recording bar.</p></div>
<h3>Pixel art</h3><p>All drawn new for this film. One ink outline, flat fills, no smoothing.</p><div class="sp f" style="background:#F4F0F8">{poses}</div><div class="sp f" style="background:#F4F0F8">{things}</div>
<h3>Motion</h3><div class="two"><div><h4>One object becomes the next</h4><p>Block, square, full frame, grid, banner, wall. Same chain of transformations as the reference.</p></div><div><h4>Letters drop, not fade</h4><p>Characters land slightly off the baseline and settle.</p></div><div><h4>Fast move, soft landing</h4><p>Pushes spend most of their travel early, then drift while you read.</p></div><div><h4>Pixels tick</h4><p>Sprites step between poses while the camera stays smooth.</p></div></div></div></main><dialog><img alt=""></dialog>
<script>const d=document.querySelector('dialog'),i=d.firstChild;document.querySelectorAll('figure button').forEach(b=>b.onclick=()=>{{i.src=b.firstChild.src;i.alt=b.firstChild.alt;d.showModal()}});d.onclick=()=>d.close()</script></body></html>'''
open('storyboard.html','w').write(page);print(k,'shots',round(total,1),'s',len(page)//1024,'KB')
t=0
for a in ACTS:
    for s in a[2]:
        if s[0] in CUTS:print('cut',round(t,1))
        t+=s[1]
