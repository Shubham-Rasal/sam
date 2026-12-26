import base64,io,html
from PIL import Image
D=55.76
ACTS=[
("Open","0.0","7.5","#FEC200",[
 ("f01","0.0–3.0","Pixel crowd","Blocks tumble in and land with bounce. The cyclist rides left to right, the plane drifts over, and the critter swaps identity every few frames.",""),
 ("f02","3.0–4.9","Logo lands","The critter resolves into the M. Letters drop in one at a time and overshoot, then delete from the right.",""),
 ("f03","4.9–7.5","Title line","Words and tags type on as a single row. The row then closes up from the left until only a colour bar remains.","")]),
("Shapes to stage","7.5","12.8","#FA500E",[
 ("f04","7.5–9.0","Shape studies","The bar grows into a square. Three compositions swap inside it, one every half second or so.",""),
 ("f05","9.0–10.2","Welcome / Willkommen","The square stretches to full frame. Letters land with a baseline wobble. Date tiles slide in from the right.",""),
 ("f06","10.2–12.0","Germany banner","Camera pulls back. New panels push in from the right and shove the first one off left.","")]),
("Brand wall","12.8","18.2","#C4001D",[
 ("f07","12.8–14.6","Wall builds up","A second row drops in above. Panels keep resizing to share the grid, so nothing sits still.","photo"),
 ("f08","14.6–16.0","Wall scrolls","Continuous scroll down through signage, interiors and wayfinding.","photo"),
 ("f09","16.0–17.3","Last row","The offsite card holds the centre, then its white panel swells to fill the frame.","photo"),
 ("f10","17.3–18.2","Sovereign","One word, edge to edge. An orange wave passes through the letters, left to right.","")]),
("Web and icons","18.2","24.0","#55B2FB",[
 ("f11","18.2–19.1","Website hero","The word shrinks into a web page on an orange stage. Blocks stack up in the page corners.",""),
 ("f12","19.1–20.6","Colour stages","Page changes and stage colour change together: mint, lilac, then sky blue.",""),
 ("f13","20.6–21.4","Cat","The footer M becomes a stretching cat, animated on a low frame rate.",""),
 ("f14","21.4–22.9","Icon orbit","The cat shrinks into a cloud of icons that orbits, then snaps to a symmetrical grid.",""),
 ("f15","22.9–24.0","Icon bursts","Three colour worlds, blue, yellow and orange, about 0.4 s each. The centre icon spins in 3D.","")]),
("Product","24.0","33.0","#FF8204",[
 ("f16","24.0–26.3","Avatar builder","Panel slides open. The cursor picks a colour and the avatar flips to blue.",""),
 ("f17","26.3–29.4","Voice agent","The avatar drops into a call bar. The chat builds, then the camera pulls back to the whole app.",""),
 ("f18","29.4–31.2","Console scroll","Cards rise in a stagger. The page scrolls and the transcribe card pushes forward.",""),
 ("f19","31.2–33.0","Transcription","The bar isolates on the ground colour. Text fills in line by line below it.","")]),
("Crash Dynamics","33.0","39.3","#B8D9FF",[
 ("f20","33.0–34.9","Impact","The pixel truck drives into the wall. Page flips from ivory to blue as the counter runs up to 146 ms.",""),
 ("f21","34.9–37.3","Real truck","The photoreal truck slides in and fills the panel. The camera orbits the wreck.","photo"),
 ("f22","37.3–39.3","Stress view","The panel docks right next to a prompt. The render flips to a stress map.","photo")]),
("Apps to launch","39.3","46.8","#EDA3F6",[
 ("f23","39.3–40.4","Filmstrip","Four apps on one strip. Each move slides a full panel and settles.",""),
 ("f24","40.4–42.4","Filmstrip end","Console, phone and document. The highlight draws across the first paragraph.","photo"),
 ("f25","42.4–43.4","Prompt bar","The document's input bar lifts out and scales up. The pixel cursor arrives.",""),
 ("f26","43.4–45.8","Model picker","The menu opens and the cursor picks Large 4 High. The choice returns to the bar as a chip.",""),
 ("f27","45.8–46.8","Le Chonk","Hard cut to the museum. The title words spread from the centre and the 4 tips over.","photo")]),
("Community and close","46.8","55.8","#232434",[
 ("f28","46.8–49.6","Social posts","Hard cut back. The photo sits inside a post, counters tick up and a second post joins.","photo"),
 ("f29","49.6–53.0","Everything at once","Camera pulls out. The post dissolves to the wordmark while the year's work gathers round it.","photo"),
 ("f30","53.0–55.8","End card","Everything clears. The M slides out from behind the wordmark and holds.","")]),
]
def b64(im,q=82):
    b=io.BytesIO();im.save(b,'WEBP',quality=q);return 'data:image/webp;base64,'+base64.b64encode(b.getvalue()).decode()
def spr(n,s=6):
    im=Image.open(f'assets/sprites/{n}.png');b=io.BytesIO();im.save(b,'PNG');return 'data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()
e=html.escape
bar=''.join(f'<a href="#a{i}" style="flex:{float(b)-float(a):.2f};background:{c};color:{"#fff" if c in("#C4001D","#232434") else "#171622"}"><b>{e(n)}</b><i>{float(a):.0f}s</i></a>' for i,(n,a,b,c,_) in enumerate(ACTS))
board='';k=0
for i,(n,a,b,c,sh) in enumerate(ACTS):
    board+=f'<section class="act" id="a{i}"><h3><span style="background:{c}"></span>{e(n)}<time>{a}–{b} s</time></h3><div class="grid">'
    for f,t,ti,d,ph in sh:
        k+=1;im=Image.open(f'frames/{f}.png').convert('RGB').resize((1280,720),Image.LANCZOS)
        board+=f'<figure><button aria-label="Enlarge shot {k}: {e(ti)}"><img src="{b64(im)}" alt="Rebuilt frame: {e(ti)}" loading="lazy" width="1280" height="720"></button><figcaption><p class="m"><span>{k:02d}</span><span>{t} s</span>{"<em>photo placeholder</em>" if ph else ""}</p><h4>{e(ti)}</h4><p>{e(d)}</p></figcaption></figure>'
    board+='</div></section>'
def sw(L):return ''.join(f'<li><span style="background:{h}"></span><b>{n}</b><code>{h}</code><small>{r}</small></li>' for n,h,r in L)
G=[("Ivory","#F5F2EF","Main ground"),("Stone","#EAE8E0","Second ground: avatar, posts, end card"),("Paper","#FAFAF6","Panels, white type"),("Ink","#171622","Type, sprites"),("Navy","#232434","Dark tiles")]
F=[("Amber","#FEAE02","M, row 1"),("Orange","#FF8204","M, row 2"),("Fire","#FA500E","M, row 3, lead colour"),("Red","#E41200","M, row 4"),("Crimson","#C4001D","M, row 5")]
A=[("Sky","#B8D9FF","Stage, light blue tiles"),("Blue","#55B2FB","Avatar, tiles"),("Azure","#0081E5","Accents, overlaps"),("Gold","#FEC200","2026 tag"),("Bubblegum","#FF92DD","IN tag"),("Dusk","#3D3C5C","Title diamond"),("Mint","#93EACA","Web stage 2"),("Lilac","#EEC8FA","Web stage 3"),("Stage orange","#FE7702","Web stage 1"),("Maroon","#421917","Wayfinding cards")]
icons=''.join(f'<img src="{spr(n)}" alt="{n}">' for n in ['cat','star','rocket','globe','crown','flame','croissant','mug','capitol','gear','trophy','cactus','puzzle','bridge','piggy','chat'])
free=''.join(f'<img src="{spr(n)}" alt="{a}">' for n,a in [('biker','cyclist'),('bubble','speech bubble'),('uplane','plane'),('truckblue','pickup'),('chonk','Le Chonk cat'),('robot','robot'),('cursor','cursor')])
page=f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rewind 2026: storyboard and style guide</title>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Inter:wght@400;500;600&family=Space+Mono&display=swap" rel="stylesheet">
<style>
:root{{--ground:#F5F2EF;--stone:#EAE8E0;--ink:#171622;--mute:#6a6772;--fire:#FA500E}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--ground);color:var(--ink);font:400 16px/1.5 Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}}
.w{{max-width:1360px;margin:auto;padding:0 clamp(18px,3.2vw,48px)}}h1,h2,h3,h4{{font-family:'Instrument Sans',sans-serif;font-weight:500;letter-spacing:-.025em;line-height:1.08;margin:0;text-wrap:balance}}
.m,code,time{{font-family:'Space Mono',monospace;letter-spacing:0}}
header.w{{padding-block:72px 40px}}h1{{font-size:clamp(38px,6vw,84px)}}header p{{max-width:62ch;font-size:18px;margin:22px 0 0}}
dl{{display:flex;flex-wrap:wrap;gap:12px 44px;margin:32px 0 0}}dt{{font-size:13px;color:var(--mute)}}dd{{margin:0;font-family:'Space Mono',monospace}}
.bar{{display:flex;height:76px;position:sticky;top:0;z-index:3}}.bar a{{min-width:0;padding:10px;text-decoration:none;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}}.bar b{{font:500 14px/1.1 'Instrument Sans';white-space:nowrap}}.bar i{{font:12px 'Space Mono'}}.bar a:focus-visible,button:focus-visible{{outline:3px solid #0081E5;outline-offset:2px}}
.act{{padding-top:56px;scroll-margin-top:60px}}h3{{font-size:30px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}}h3 span{{width:22px;height:22px}}h3 time{{font-size:14px;color:var(--mute)}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,380px),1fr));gap:32px 24px;margin-top:22px}}figure{{margin:0}}figure button{{all:unset;display:block;width:100%;cursor:zoom-in;outline:1px solid #17162218}}figure img{{display:block;width:100%;height:auto}}
figcaption p{{margin:4px 0 0;color:#3b3945;font-size:15px}}figcaption .m{{display:flex;gap:14px;font-size:13px;margin:12px 0 5px;color:var(--mute);align-items:center}}em{{font-style:normal;background:#FF92DD;color:var(--ink);padding:0 7px}}h4{{font-size:20px}}
.guide{{margin-top:96px;padding:72px 0 88px;background:#fff}}h2{{font-size:clamp(32px,4.4vw,58px)}}.guide h3{{margin:60px 0 18px;font-size:28px}}.guide p{{max-width:68ch}}
ul.sw{{list-style:none;margin:0 0 26px;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:18px 14px}}.sw span{{display:block;height:92px;box-shadow:inset 0 0 0 1px #17162214;margin-bottom:8px}}.sw b{{font-weight:500;display:block}}.sw code{{font-size:13px;display:block}}.sw small{{color:var(--mute);font-size:13px}}
.ty{{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:8px 40px;border-top:1px solid #1716221f;padding:22px 0;align-items:center}}.ty>div:first-child{{overflow-wrap:anywhere}}.ty p{{margin:0;font-size:15px}}
.s1{{font:500 clamp(48px,9vw,128px)/.95 'Instrument Sans';letter-spacing:-.045em}}.s2{{font:500 clamp(26px,3.4vw,46px)/.95 'Instrument Sans';letter-spacing:-.03em}}.tags{{display:flex;font:22px 'Space Mono'}}.tags span{{padding:9px 16px}}.s4{{font:500 21px/1.35 Inter}}.s4 small{{display:block;font:400 17px/1.4 Inter;color:#767470}}
.sp{{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}}.sp img{{width:84px;image-rendering:pixelated}}.sp.f{{margin-top:22px;gap:28px;background:var(--ground);padding:22px}}.sp.f img{{width:auto;height:78px}}
.two{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:26px 44px}}.two h4{{margin-bottom:6px}}.two p{{margin:0;font-size:15px}}
table{{border-collapse:collapse;width:100%;font-size:15px}}td,th{{text-align:left;padding:12px 18px 12px 0;border-top:1px solid #1716221f;vertical-align:top}}th{{font-weight:600}}.tw{{overflow-x:auto}}
dialog{{padding:0;border:0;max-width:min(96vw,1700px);width:96vw;background:none}}dialog img{{width:100%;display:block}}dialog::backdrop{{background:#171622d9}}
@media(max-width:760px){{.ty{{grid-template-columns:1fr}}.bar b{{display:none}}.bar{{height:44px}}.bar a{{justify-content:center;padding:4px}}.bar i{{font-size:11px}}header.w{{padding-top:44px}}}}
</style></head><body>
<header class="w"><h1>Rewind 2026: storyboard and style guide</h1><p>Every frame below is a new render built from scratch, not a screenshot of the reference. Text, interface and shapes are live layers and pixel art is resampled to its own grid, so all of it moves straight into the animation. Photos, and the sticker sheet in shot 29, are stand-ins cropped from the reference and tagged where they appear.</p>
<dl><div><dt>Length</dt><dd>55.76 s</dd></div><div><dt>Frame</dt><dd>1920 × 1080, 25 fps</dd></div><div><dt>Shots</dt><dd>30</dd></div><div><dt>Hard cuts</dt><dd>2 (45.84 s, 46.80 s)</dd></div><div><dt>Sound</dt><dd>Music, about 110 BPM, no voice</dd></div></dl></header>
<nav class="bar" aria-label="Timeline">{bar}</nav><main><div class="w">{board}</div>
<div class="guide"><div class="w"><h2>Style guide</h2>
<h3>Colour</h3><p>Sampled from the video's flat areas. The five fire colours always run light to dark, top to bottom, in the same order as the M.</p><ul class="sw">{sw(G)}</ul><ul class="sw">{sw(F)}</ul><ul class="sw">{sw(A)}</ul>
<h3>Type</h3>
<div class="ty"><div class="s1">Sovereign</div><p><b>Headline: Instrument Sans Medium.</b> Tracking −4.5% at full-frame size, −2 to −3% elsewhere. Line height 0.85 to 1. The reference uses what looks like a custom face. This is the closest free match of about 50 tested: square dots, flat terminals, similar width.</p></div>
<div class="ty"><div class="s2">Mistral in<br>Germany</div><p><b>Poster headline: same face, about 115 px.</b> Set tight, left aligned, with dates right aligned on the opposite corner.</p></div>
<div class="ty"><div class="tags"><span style="background:#FEC200">2026</span><span style="background:#FF92DD">IN</span><span style="background:#FA500E">DESIGN</span></div><p><b>Tags: Space Mono Regular, about 50 px.</b> A clear match to the reference. Capitals, always inside a solid colour block, square corners.</p></div>
<div class="ty"><div class="s4">Mistral Large 4 High<small>More reasoning, slower</small></div><p><b>Interface: Inter.</b> Medium for labels, Regular in grey for support text. Only used inside product screens.</p></div>
<h3>Layout</h3><div class="two"><div><h4>Square brand, soft product</h4><p>Brand shapes have no corner radius and no shadow. Rounded corners appear only on real interface parts.</p></div><div><h4>Wall grid</h4><p>60 px side margins, 27 px gutters. Panels share rows and keep exact edges while they resize.</p></div><div><h4>Stage</h4><p>Web pages sit at 75% of frame width, centred on one flat colour.</p></div><div><h4>Corner handles</h4><p>Small ink squares on the corners mark something as being designed: the avatar panel, the chart, the sticker sheet.</p></div></div>
<h3>Pixel art</h3><p>Sampled from the reference onto their own pixel grids, so they stay crisp at any size. Hard edges always, with no smoothing.</p><div class="sp">{icons}</div><div class="sp f">{free}</div>
<h3>Motion</h3><div class="two"><div><h4>One object becomes the next</h4><p>Tag row, bar, square, full frame, banner, wall. Each scene grows out of something already on screen.</p></div><div><h4>Letters drop, not fade</h4><p>Characters arrive one by one from slightly off the baseline and settle.</p></div><div><h4>Fast move, soft landing</h4><p>Pushes and pulls spend most of their travel early, then ease into a slow drift.</p></div><div><h4>Pixels tick</h4><p>Sprites animate in steps while the camera stays smooth.</p></div></div>
<h3>What I will do unless you say otherwise</h3><div class="tw"><table><tr><th>Photos</th><td>Replace the cropped stand-ins with newly generated images in the same framing: chip wafer, interiors, airport board, museum, cats, truck.</td></tr><tr><th>People</th><td>The tutorial portraits stay as neutral silhouettes, and the two speakers on the wall get replaced by a scene without real people.</td></tr><tr><th>Truck orbit</th><td>Shots 21 and 22 need a moving camera around a 3D truck. I will build a simpler model rather than match the reference render exactly.</td></tr><tr><th>Music</th><td>A new track at about 110 BPM with accents on the two hard cuts. The reference track is not reused.</td></tr><tr><th>Names and logo</th><td>Kept as Mistral, as in the reference. The text, colours and mark can be swapped for another brand in one place.</td></tr></table></div>
</div></div></main><dialog><img alt=""></dialog>
<script>const d=document.querySelector('dialog'),i=d.firstChild;document.querySelectorAll('figure button').forEach(b=>b.onclick=()=>{{i.src=b.firstChild.src;i.alt=b.firstChild.alt;d.showModal()}});d.onclick=()=>d.close()</script></body></html>'''
open('storyboard.html','w').write(page);print(k,'shots',len(page)//1024,'KB')
