"""The faceted characters: body, clothes, hands, face, and the poses to move them."""
from nature import *

class Person:
    """A faceted figure 1.75 m tall at scale 1. It faces -y and stands on its root.

    Colours: skin cloth trim belt hair, and if given sash vest scarf band bag beard. Build: sh chest waist hips limb.
    Skirt: hemz (length), hemr (width). hairstyle: "swept", "long", "curls". age=1 greys the brows; young=1 makes a child's face
    (with scale about .64 and head about 1.55). curl = how closed the left and right hands are.
    Joints in s.j: hips spine neck head, and shoL elbL hanL hipL kneL ankL with their R twins.
    """
    A, B = .29, .27                               # upper arm, forearm
    def __init__(s,scale=1,skin="#9a5630",cloth="#f3e6cc",trim="#3f4f86",belt="#7d2a26",hair="#241319",sh=.215,chest=.215,waist=.142,hips=.165,limb=1.,hemz=-.50,hemr=.30,beard=None,sash=None,vest=None,scarf=None,band=None,bag=None,head=1.22,curl=(.35,.35),hairstyle="swept",age=0,young=0,knot=True):
        s.young=young
        s.sc=scale; s.root=empty("root"); s.root.scale=(scale,)*3; j=s.j={}; s.trimc=trim
        cc=lambda h:tuple(C(h)); sk=cc(skin); cl=cc(cloth); hr=cc(hair); tm=cc(trim); bl=cc(belt); O=lambda g,n,p,**k: g.obj(n,mat("toon"),p,**k)
        j["hips"]=empty("hips",s.root,(0,0,.93)); j["spine"]=empty("spine",j["hips"],(0,0,.06)); j["neck"]=empty("neck",j["spine"],(0,-.012,.475)); j["head"]=empty("head",j["neck"],(0,-.022,.05)); j["head"].scale=(head,head,head)
        for k,x in(("L",1),("R",-1)):
            j["sho"+k]=empty("sho"+k,j["spine"],(x*(sh-.02),0,.40)); j["elb"+k]=empty("elb"+k,j["sho"+k],(0,0,-s.A)); j["han"+k]=empty("han"+k,j["elb"+k],(0,0,-s.B)); j["hip"+k]=empty("hip"+k,j["hips"],(x*.09,0,-.02)); j["kne"+k]=empty("kne"+k,j["hip"+k],(0,0,-.43)); j["ank"+k]=empty("ank"+k,j["kne"+k],(0,0,-.41))
        prof=[(-.09,hips,hips*.80),(.02,waist,waist*.78),(.14,lerp(waist,chest,.55),lerp(waist,chest,.55)*.74),(.28,chest,chest*.70),(.385,sh*1.02,chest*.60),(.445,sh*.66,chest*.50),(.492,.078,.072)]; s.prof=prof
        O(Geo().loft([(*p,0,-.012 if 1<i<5 else 0) for i,p in enumerate(prof)],cl,10,.035,jit=.018),"torso",j["spine"])
        def surf(a,z,off=.012):
            for p,q in zip(prof,prof[1:]):
                if z<=q[0] or q is prof[-1]: t=clamp((z-p[0])/(q[0]-p[0])); rx,ry=lerp(p[1],q[1],t),lerp(p[2],q[2],t); break
            rx+=off; ry+=off; return V((rx*math.sin(a),-ry*math.cos(a)-.008,z))
        def bnd(pts,w,col,off=.014,nm="band",taper=0):
            g=Geo(); vs=[];n=len(pts)
            for i,(a,z) in enumerate(pts):
                a2,z2=pts[min(i+1,n-1)]; a1,z1=pts[max(i-1,0)]; d=(surf(a2,z2)-surf(a1,z1)).normalized(); c=surf(a,z,off); nn=V((c.x,c.y*1.5,0)).normalized(); u=d.cross(nn).normalized()*w*(1-taper*i/n); vs+=[c-u-nn*.012,c-u*.8+nn*.004,c+nn*.010*(1 if i%2 else .3),c+u*.8+nn*.004,c+u-nn*.012]
            fs=[]
            for i in range(n-1):
                for q in range(4): a=i*5+q; fs+=[(a,a+1,a+6),(a,a+6,a+5)] if (i+q)%2 else [(a,a+1,a+5),(a+1,a+6,a+5)]
            fs+=[f[::-1] for f in fs]; g.add(vs,fs,col,.05); O(g,nm,j["spine"])
        O(Geo().loft([(.485,.088,.080,0,-.004),(.455,.128,.098,0,-.006)],tm,10,.03,cap=False).loft([(.50,.083,.075,0,-.004),(.485,.088,.080,0,-.004)],cl,10,.03,cap=False),"collar",j["spine"])
        O(Geo().loft([(.055,waist*1.07+.006,waist*.84+.006),(-.005,waist*1.13+.008,waist*.89+.010)],bl,12,.10,jit=.012),"belt",j["spine"])
        g=Geo()
        for q,(dx,l) in enumerate(((.0,.24),(.035,.19)) if knot else ()): x0=waist*.55+dx; g.add([(x0-.018,-waist*.80,.03),(x0+.018,-waist*.78,.03),(x0+.03,-waist*1.05,-l),(x0-.012,-waist*1.10,-l+.02),(x0+.006,-waist*.98-.015,-l*.5)],[(0,4,1),(1,4,2),(2,4,3),(3,4,0),(1,4,0),(2,4,1),(3,4,2),(0,4,3)],bl,.12)
        (O(g,"knot",j["spine"]) if knot else 0)
        if vest: g=Geo(); vp=[(z,rx+.012,ry+.014,0,-.012) for z,rx,ry in prof[1:6]]; n0=len(g.v); g.loft(vp,cc(vest),12,.05,cap=False); kp=[(f,c) for f,c in zip(g.f,g.c) if not all(g.v[i][1]<0 and abs(g.v[i][0])<.062+.10*0 for i in f)]; g.f=[a for a,_ in kp]; g.c=[b for _,b in kp]; O(g,"vest",j["spine"])
        if sash: bnd([(math.pi+.75-.0,.10),(math.pi+.45,.26),(math.pi+.2,.40),(math.pi*.72,.452),(.95,.42),(.55,.34),(.15,.23),(-.35,.13),(-.80,.058)],.058,cc(sash),nm="sash")
        if bag:
            bnd([(math.pi+1.0,-.05),(math.pi+.72,.12),(math.pi+.45,.28),(math.pi*.95,.41),(math.pi*.70,.452),(1.05,.43),(.60,.34),(.05,.18),(-.55,.04),(-1.1,-.07)],.017,cc(bag),off=.022,nm="strap"); g=Geo(); g.loft([(-.30,.075,.035),(-.26,.095,.05),(-.10,.088,.048),(-.06,.07,.03)],cc(bag),8,.07,jit=.04); g.box((0,-.045,-.13),(.17,.03,.11),tuple(c*.72 for c in cc(bag)),.08,.006); b=O(g,"bag",j["spine"],loc=(-(waist+.085),-.01,0)); b.rotation_euler=(0,.10,1.35)
        # pleated skirt, bent by the thighs every frame
        n=28; rs=[(.05,waist*1.03,waist*.80,0),(-.06,hips*1.08,hips*.90,.02),(-.20,lerp(hips,hemr,.45),lerp(hips,hemr,.45)*.88,.06),(-.36,lerp(hips,hemr,.78),lerp(hips,hemr,.78)*.90,.085),(hemz+.045,hemr*.985,hemr*.90,.10),(hemz,hemr,hemr*.915,.105)]; g=Geo(); rr=random.Random(4); wob=[rr.uniform(.6,1.4) for _ in range(n)]; vs=[]
        for z,rx,ry,am in rs:
            for i in range(n): a=2*math.pi*i/n; k=1+am*(1 if i%2 else -1)*wob[i]; vs.append((rx*math.cos(a)*k,ry*math.sin(a)*k,z+(.012*math.sin(i*1.7) if z==hemz or z==hemz+.045 else 0)))
        for k in range(len(rs)-1):
            f=[]; 
            for i in range(n): a,b=k*n+i,k*n+(i+1)%n; f+=[(b,a,a+n),(b,a+n,b+n)] if i%2 else [(b,a,b+n),(a,a+n,b+n)]
            q=len(g.v); g.f+=f; c=tm if k==len(rs)-2 else cl; g.c+=[(*[u*(1+rr.uniform(-.04,.04)) for u in c],1) for _ in f]
        g.v=vs; s.skirt=O(g,"skirt",j["hips"]); s.sv=np.array(vs)
        O(Geo().loft([(-.05,.056,.060,0,.004),(.02,.050,.054),(.085,.050,.054,0,-.008)],sk,8,.03),"neckm",j["neck"])
        s._head(sk,hr,beard,scarf,band,hairstyle,cc,O,age)
        for i,(k,x) in enumerate((("L",1),("R",-1))):
            l=limb; O(Geo().loft([(.050,.004,.006,-x*.040,0),(.045,.034,.050,-x*.026,0),(.005,.060,.070,-x*.006,0),(-.07,.072,.078),(-.150,.083,.086,x*.004,0)],cl,8,.04,jit=.03,cap=False).loft([(-.150,.084,.087,x*.004,0),(-.178,.088,.090,x*.004,0)],tm,8,.04,cap=False).loft([(-.172,.084,.086),(-.10,.052,.056)],tuple(c*.45 for c in cl),8,.02,cap=False),"slv",j["sho"+k])
            O(Geo().loft([(.0,.036*l,.040*l),(-.045,.049*l,.053*l),(-.10,.052*l,.058*l,0,-.004),(-.20,.043*l,.046*l),(-s.A,.036*l,.038*l)],sk,8,.035),"ua",j["sho"+k]); O(Geo().loft([(.022,.034*l,.036*l,0,.006),(-.05,.044*l,.046*l),(-.12,.040*l,.041*l),(-s.B,.023*l,.027*l)],sk,8,.035),"fa",j["elb"+k])
            O(Geo().loft([(-s.B+.055,.029*l+.004,.033*l+.004),(-s.B+.012,.027*l+.005,.031*l+.005)],bl,8,.12),"cuff",j["elb"+k]); s._hand(j["han"+k],sk,x,curl[i],l,O)
            O(Geo().loft([(-.11,.066*l,.074*l),(-.18,.072*l,.080*l),(-.36,.050*l,.054*l),(-.43,.045*l,.050*l,0,-.006)],sk,8,.035),"th",j["hip"+k]); O(Geo().loft([(.02,.045*l,.050*l,0,-.006),(-.09,.050*l,.060*l,0,.012),(-.20,.044*l,.052*l,0,.014),(-.32,.028*l,.032*l,0,.006),(-.41,.027*l,.032*l)],sk,8,.035),"ca",j["kne"+k])
            f=Geo(); f.add([(-.036,.055,-.055),(.036,.055,-.055),(.050,-.09,-.06),(-.046,-.09,-.06),(-.028,.048,.022),(.028,.048,.022),(.030,-.045,.022),(-.030,-.045,.022),(.040,-.115,-.028),(-.036,-.115,-.028)],[(0,1,5,4),(4,5,6,7),(7,6,8,9),(1,2,8,6),(1,6,5),(0,7,3),(0,4,7),(3,7,9)],sk,.035)
            for q in range(5): u=(q-2)*.0195*x*-1; f.loft([(0,.0105-.0012*q,.013),(-.036-.004*(4-q)*.6,.0095-.0012*q,.010),(-.052-.004*(4-q)*.6,.005,.005)],sk,5,.04,Matrix.Translation((u,-.095,-.046))@Matrix.Rotation(-math.pi/2+math.pi,4,'X')@Matrix.Rotation(math.pi/2*0,4,'Z'))
            LE=cc("#4a2018"); f.box((0,-.045,-.069),(.108,.26,.018),LE,.1); f.box((0,-.085,-.027),(.106,.024,.066),LE,.1); f.box((0,-.03,.004),(.074,.024,.052),LE,.1); O(f,"ft",j["ank"+k]); st=Geo()
            for q in range(4): z=-.385+q*.052; r=1 if q<2 else 1.22+.2*(q-2); st.loft([(z,.031*l*r+.004,.036*l*r+.004,0,.006+.002*q),(z+.017,.032*l*r+.004,.037*l*r+.004,0,.006+.002*q)],LE,8,.1,cap=False)
            O(st,"strap",j["kne"+k])
        s.rest()
    def _hand(s,par,sk,x,curl,l,O):
        h=Geo(); k=.92+.10*l; h.loft([(.012,.020*k,.025*k),(-.03,.020*k,.036*k),(-.072,.017*k,.040*k),(-.086,.014*k,.036*k)],sk,7,.035)
        for i in range(4):
            y=(-.0285+i*.019)*k; L=(.040,.046,.043,.033)[i]*k; a=curl*(1.0+.12*i); P=V((0,y,-.078*k)); pts=[P]; an=a*.55
            for q in range(3): P=P+V((-x*math.sin(an),(i-1.5)*.05,-math.cos(an))).normalized()*L*(.95,.75,.6)[q]*.62; pts.append(P); an+=a*.75
            h.tube([tuple(p) for p in pts],[.0098*k,.0092*k,.0082*k,.0045*k],sk,6,.05)
        a=curl; h.tube([(0,-.022*k,-.018*k),(-x*.012,-.046*k,-.040*k),(-x*(.016+.02*a),-.056*k,-.066*k),(-x*(.02+.03*a),-.054*k,-.086*k)],[.012*k,.0115*k,.0098*k,.005*k],sk,6,.05); O(h,"hand",par)
    def _head(s,sk,hr,beard,scarf,band,style,cc,O,age):
        j=s.j; H=Geo(); H.loft([(-.028,.026,.020,0,-.070),(.004,.050,.050,0,-.042),(.045,.072,.083,0,-.018),(.085,.081,.098,0,-.004),(.118,.086,.104),(.150,.087,.104,0,.004),(.166,.090,.111,0,.0),(.20,.089,.108,0,.006),(.245,.074,.090,0,.012),(.280,.040,.050,0,.016)],sk,12,.022)
        # long wedge nose with bridge
        H.add([(-.010,-.103,.168),(.010,-.103,.168),(-.013,-.128,.128),(.013,-.128,.128),(-.025,-.094,.082),(.025,-.094,.082),(0,-.156,.088),(0,-.106,.070),(0,-.124,.150)],[(0,2,8),(0,8,1),(8,3,1),(8,2,6),(8,6,3),(2,4,6),(3,6,5),(4,7,6),(5,6,7),(0,4,2),(1,3,5)],tuple(c*1.03 for c in sk),.02)
        for x in(1,-1): H.loft([(.082,.008,.016,x*.088,.014),(.112,.014,.027,x*.095,.018),(.150,.012,.024,x*.094,.020),(.162,.005,.010,x*.090,.018)],sk,7,.03)
        for x in(1,-1): H.add([(x*.052,-.098,.098),(x*.078,-.062,.104),(x*.074,-.070,.066),(x*.046,-.100,.070),(x*.064,-.092,.090)],[(0,4,1),(1,4,2),(2,4,3),(3,4,0),(1,4,0),(2,4,1),(3,4,2),(0,4,3)],tuple(c*1.0 for c in sk),.02)
        yg=s.young; s.es=1+.42*yg; s.mz=.012*yg
        if yg:
            nb=set()
            for i,v in enumerate(H.v):
                x,y,z=v
                if y<-.1085 or (abs(x)<.026 and y<-.100 and .06<z<.17): x,y,z=x*.86,-.098+(y+.098)*.42,.104+(z-.104)*.62
                k=clamp((.13-z)/.10); z2=.082-(.082-z)*.72 if z<.082 else z; H.v[i]=(x*(1+.17*k),y*(1-.02*k),z2)
        O(H,"headm",j["head"]); s.eyes=[];s.lids=[];s.brows=[]; s.eyeg=[]
        for x in(1,-1):
            e=empty("eye",j["head"],(x*(.041+.001*yg),-.1055+.0065*yg,.1345-.004*yg)); e.rotation_euler=(0,0,x*(.38+.14*yg)); s.eyeg.append(e); w,h=.0235,.0088
            al=[(-w*x*-1,.003,-.001),(-w*.35*x*-1,-.002,h*.95),(w*.45*x*-1,-.001,h*.85),(w*x*-1,.005,.0035),(w*.4*x*-1,-.001,-h*.62),(-w*.4*x*-1,-.002,-h*.72)]; f=[(0,1,2,3,4,5),(5,4,3,2,1,0)]; g=Geo().add(al,f,(.93,.86,.70),0); g.obj("ew",mat("flatc"),e)
            p=empty("pup",e,(0,-.0035,.0008)); g=Geo(); n=9; r=.0084; ri=[(math.cos(6.283*i/n)*r,0,math.sin(6.283*i/n)*r) for i in range(n)]; g.add(ri,[tuple(range(n)),tuple(range(n))[::-1]],(.035,.012,.008),0); g.add([(math.cos(6.283*i/5)*.0022+.0025,-.0012,math.sin(6.283*i/5)*.0022+.003) for i in range(5)],[(0,1,2,3,4),(4,3,2,1,0)],(1,.95,.85),0); g.obj("pu",mat("flatc"),p); s.eyes.append(p)
            dk=tuple(c*.30 for c in sk); lu=[(al[0][0]*1.16,.002,-.0025),(al[1][0],-.0068,h*.80),(al[2][0],-.0060,h*.68),(al[3][0]*1.20,.002,.0030),(al[3][0]*1.12,.004,.0125),(al[2][0],-.0030,h*1.55),(al[1][0],-.0040,h*1.65),(al[0][0]*1.1,.004,.0065)]; ff=[(0,1,6,7),(1,2,5,6),(2,3,4,5)]; g=Geo().add(lu,ff+[q[::-1] for q in ff],dk,.0); l=empty("lid",e); g.obj("lidm",mat("toon"),l); s.lids.append(l)
            br=empty("brow",j["head"],(x*.043,-.112+.007*yg,.166)); br.scale=(1-.12*yg,1,1-.35*yg); q=[(-x*.030,-.004,-.006),(x*.006,-.003,.005),(x*.034,.022,-.003),(x*.032,.022,.003),(x*.004,-.001,.0165),(-x*.028,-.001,.007),(x*.004,-.010,.009)]; f=[(0,1,6),(1,2,6),(2,3,6),(3,4,6),(4,5,6),(5,0,6)]; O(Geo().add(q,f+[t[::-1] for t in f],tuple(c*(1 if age else .8) for c in hr),.05),"browm",br); s.brows.append((br,x))
        s.mouth=empty("mouth",j["head"],(0,-.0965,.038)); vs,fs=ico(1); Geo().add([V((v.x*.023,v.y*.006,v.z*.010)) for v in vs],fs,(.07,.012,.012),0).obj("mo",mat("flatc"),s.mouth)
        d=lambda k:tuple(c*q for c,q in zip(sk,k)); f=[(0,1,4),(1,3,4),(1,5,3),(1,2,5)]; s.lipU=O(Geo().add([(-.029,.011,.002),(0,-.005,.004),(.029,.011,.002),(0,-.001,.012),(-.012,-.005,.010),(.012,-.005,.010)],f+[t[::-1] for t in f],d((.62,.42,.40)),.02),"lipU",j["head"],loc=(0,-.0985,.039)); f=[(0,3,1),(1,3,2)]; s.lipL=O(Geo().add([(-.024,.011,0),(0,-.003,.0),(.024,.011,0),(0,.004,-.011)],f+[t[::-1] for t in f],d((.75,.52,.48)),.02),"lipL",j["head"],loc=(0,-.098,.037))
        def tuft(g,p,dr,l,r,c,bend=(0,0,0),n=5): p=V(p); dr=V(dr).normalized(); b=V(bend); g.tube([tuple(p-dr*r*.6),tuple(p+dr*l*.45+b*.25),tuple(p+dr*l+b)],[r,r*.86,r*.10],c,n,.13)
        rr=random.Random(8); g=Geo()
        cap=[(.115,.094,.080,0,.040),(.175,.101,.098,0,.024),(.225,.098,.106,0,.014),(.268,.076,.086,0,.014),(.300,.038,.046,0,.018)]
        if style=="swept":   # sharp locks swept back
            g.loft(cap,hr,11,.10,jit=.04)
            for i in range(26):
                a=rr.uniform(-2.5,2.5); z=rr.uniform(.15,.285); r0=.098*math.sqrt(max(.05,1-((z-.17)/.135)**2)) if z>.17 else .098; x=math.sin(a)*r0; y=.014-math.cos(a)*r0*1.02
                if abs(a)<1.0 and z<.215: continue
                tuft(g,(x,y,z),(x*4.5,.10+y*1.8,.05+(z-.2)*1.6),rr.uniform(.045,.085),rr.uniform(.020,.030),hr,(0,.02,-.008))
            for x in(-1,1): tuft(g,(x*.088,-.028,.150),(x*.04,.35,-1),.052,.016,hr)
        elif style=="long":
            g.loft(cap,hr,12,.07,jit=.03); g.loft([(-.02,.080,.045,0,.075),(.05,.092,.060,0,.060),(.12,.098,.080,0,.040),(.18,.100,.095,0,.026)],hr,11,.08,jit=.03)
            for i in range(30):
                a=(i/29*2-1)*2.45+math.pi; z=rr.uniform(.10,.27); r0=.099*math.sqrt(max(.05,1-((z-.17)/.135)**2)) if z>.17 else .097; x=math.sin(a)*r0; y=.018-math.cos(a)*r0*1.02
                if y<-.045 and z<.22: continue
                tuft(g,(x,y,z),(x*3,.35+y*2,-1.25),rr.uniform(.085,.14),rr.uniform(.017,.025),hr,(0,.018,.004))
            for i in range(9): x=(i-4)*.019; tuft(g,(x,-.062,.250),(x*5,1,.10),rr.uniform(.08,.11),.020,hr,(0,.01,-.01))
        elif style=="curls":  # bold angular curls
            g.loft(cap,hr,10,.10,jit=.05)
            for i in range(44):
                a=rr.uniform(-math.pi,math.pi); z=rr.uniform(.12,.30); r0=.100*math.sqrt(max(.06,1-((z-.17)/.140)**2)) if z>.17 else .099; x=math.sin(a)*r0; y=.016-math.cos(a)*r0*1.04
                if abs(a)<1.15 and z<.205: continue
                tuft(g,(x,y,z),(x*6+rr.uniform(-.3,.3),(y-.01)*6+rr.uniform(-.3,.3),(z-.17)*5+rr.uniform(0,.4)),rr.uniform(.026,.050),rr.uniform(.018,.027),hr,(rr.uniform(-.012,.012),0,.012),5)
        hh=O(g,"hair",j["head"]); hh.visible_shadow=False   # clean light on the face
        if band: O(Geo().loft([(.178,.104,.116,0,.006),(.205,.104,.115,0,.010)],cc(band),12,.08,cap=False).add([(.095,.07,.195),(.118,.10,.19),(.135,.125,.115),(.105,.115,.105)],[(0,1,2,3),(3,2,1,0)],cc(band),.05),"hb",j["head"])
        if beard:
            b=cc(beard); g=Geo(); g.loft([(.078,.088,.060,0,-.030),(.045,.084,.090,0,-.026),(.010,.070,.078,0,-.040),(-.035,.056,.056,0,-.056),(-.085,.034,.034,0,-.066),(-.128,.006,.006,0,-.070)],b,11,.09,jit=.05); 
            kp=[(f,c) for f,c in zip(g.f,g.c) if not (all(g.v[i][2]>.040 and abs(g.v[i][0])<.055 and g.v[i][1]<0 for i in f))]; g.f=[a for a,_ in kp]; g.c=[c for _,c in kp]
            for i in range(17): a=rr.uniform(-1.2,1.2); z=rr.uniform(-.06,.035); w=.074+z*.42; tuft(g,(math.sin(a)*w,-.040-math.cos(a)*w*.80,z),(math.sin(a)*.35,-.25*math.cos(a),-1),rr.uniform(.04,.075),rr.uniform(.014,.020),b)
            for x in(-1,1): g.add([(x*.002,-.112,.066),(x*.030,-.104,.061),(x*.054,-.080,.032),(x*.034,-.100,.044),(x*.004,-.114,.052),(x*.022,-.119,.056)],[(0,1,5),(1,2,5),(2,3,5),(3,4,5),(4,0,5),(5,1,0),(5,2,1),(5,3,2),(5,4,3),(5,0,4)],tuple(c*1.06 for c in b),.05)
            O(g,"beard",j["head"])
        if scarf:
            c=cc(scarf); g=Geo(); g.loft([(.168,.099,.112,0,.008),(.190,.112,.124,0,.010),(.222,.113,.124,0,.012),(.238,.104,.115,0,.014)],c,13,.10,jit=.03); g.loft([(.226,.108,.119,0,.012),(.252,.107,.117,0,.016),(.282,.088,.096,0,.02),(.306,.045,.05,0,.026)],c,12,.10,jit=.04); g.tube([(.03,.12,.20),(.05,.150,.14),(.045,.150,.05),(.05,.165,-.04)],[.018,.026,.028,.020],c,5,.12); O(g,"scarf",j["head"])
    def rest(s):
        """Standing, arms down. Start every frame here."""
        for o in s.j.values(): o.rotation_mode="XYZ"; o.rotation_euler=(0,0,0)
        s.j["hips"].location=(0,0,.93)
        s.r("shoL",0,-9,0); s.r("shoR",0,9,0); s.r("elbL",-10); s.r("elbR",-10); s.r("hipL",0,-2,6); s.r("hipR",0,2,-6); s.face()
    def r(s,k,x=0,y=0,z=0): s.j[k].rotation_mode="XYZ"; s.j[k].rotation_euler=(math.radians(x),math.radians(y),math.radians(z))   # turn joint k, degrees
    def at(s,x,y,z,yaw=0): s.root.location=(x,y,z); s.root.rotation_euler=(0,0,math.radians(yaw))   # yaw 90 faces +x, -90 faces -x
    def _limb(s,top,mid,a,b,target,pole):
        bpy.context.view_layer.update(); T=s.j[top]; par=T.parent.matrix_world; P=par@T.location; k=s.sc; a*=k;b*=k
        d=V(target)-P; L=clamp(d.length,abs(a-b)+.01,(a+b)*.998); d.normalize(); pole=V(pole); pole=(pole-d*pole.dot(d)); pole=pole.normalized() if pole.length>1e-4 else d.orthogonal().normalized()
        c=(a*a+L*L-b*b)/(2*a*L); e=P+d*(a*c)+pole*(a*math.sqrt(max(0,1-c*c))); w=P+d*L
        def fr(z,yref):
            z=z.normalized(); y=(yref-z*yref.dot(z)).normalized(); x=y.cross(z); return Matrix((x,y,z)).transposed()
        yr=pole if mid.startswith("elb") else -pole
        U=fr(P-e,yr); W=fr(e-w,yr); pr=par.to_3x3().normalized()
        T.rotation_mode="QUATERNION"; T.rotation_quaternion=(pr.inverted()@U).to_quaternion()
        M=s.j[mid]; M.rotation_mode="QUATERNION"; M.rotation_quaternion=(U.inverted()@W).to_quaternion()
    def reach_max(s): return (s.A+s.B+.05)*s.sc
    def gap(s,k,target):
        """Metres from shoulder k to a world point. Print it when a hand misses: it must be under reach_max()."""
        bpy.context.view_layer.update(); return (V(target)-s.j["sho"+k].matrix_world.translation).length
    def w(s,x,y,z): bpy.context.view_layer.update(); return s.root.matrix_world@V((x,y,z))   # the figure's own axes -> world
    def reach(s,k,target,pole=None):
        """Put hand k ("L"/"R") on a world point. Farther than reach_max() from the shoulder, the arm just points at it."""
        rt=s.root.rotation_euler.z; back=V((-math.sin(rt),math.cos(rt),-.6)) if pole is None else pole
        s._limb("sho"+k,"elb"+k,s.A,s.B+.05,target,back)
    def foot(s,k,target,pole=None):
        """Put the sole of foot k on a world point."""
        rt=s.root.rotation_euler.z; fwd=V((math.sin(rt),-math.cos(rt),.1)) if pole is None else pole
        s._limb("hip"+k,"kne"+k,.43,.41,V(target)+V((0,0,.075*s.sc)),fwd)
        s.j["ank"+k].rotation_mode="XYZ"
    def face(s,open=0,blink=0,look=(0,0),brow=0,sad=0,smile=0):
        """Each 0 to 1. look = (sideways, up), -1 to 1."""
        s.mouth.scale=(1-.2*open,1,.05+1.4*open); s.lipL.location.z=.037+s.mz-.016*open; s.lipU.location.z=.039+s.mz+.003*open; s.mouth.location.z=.038+s.mz-.005*open; s.lipU.scale=(1+.22*smile,1,1); s.lipL.scale=(1+.22*smile,1,1)
        me=s.lipU.data
        for i in(0,2): me.vertices[i].co.z=.002+.0095*smile-.004*sad
        for i in(0,2): s.lipL.data.vertices[i].co.z=.0+.0095*smile-.004*sad
        for p in s.eyes: p.location=(look[0]*.007,-.0035,.0008+look[1]*.0022)
        for e in s.eyeg: e.scale=(1+.16*s.young,1,s.es*lerp(1,.10,blink)*(1-.12*smile))
        for b,x in s.brows: b.location.z=.166+.004*s.young+.007*brow; b.rotation_euler=(0,math.radians(x*(2-14*sad)),0)
    def drape(s):
        """bend the skirt with the thighs"""
        v=s.sv; out=v.copy(); W=np.zeros(len(v)); D=np.zeros_like(v); f=np.clip((-v[:,2]-.02)/.16,0,1)
        for k,x in(("L",1),("R",-1)):
            o=s.j["hip"+k]; M=np.array(o.matrix_basis.to_3x3()); h=np.array(o.location); q=np.clip(.5+x*v[:,0]/.34,0,1); q=q*q*(3-2*q)*f; r=(v-h)*np.array([1,1,.90])@M.T+h; D+=q[:,None]*(r-v); W+=q
        n=28; Q=D.reshape(-1,n,3)
        for _ in range(5): Q=.5*Q+.25*np.roll(Q,1,1)+.25*np.roll(Q,-1,1)
        D=Q.reshape(-1,3); out+=D; me=s.skirt.data; me.vertices.foreach_set("co",out.astype(np.float32).ravel()); me.update()

    # ---- whole-body poses: call after rest() and at(), then add to them with r(), reach() and face()
    def kneel(s,k=1.,side="L"):
        """Down on one knee; foot `side` stays flat in front. k from 0 (a crouch) to 1."""
        o="R" if side=="L" else "L"; x=1 if side=="L" else -1
        s.j["hips"].location=(0,.13-.19*k,.93-.42*k); s.r("spine",30-12*k,3,0); s.foot(side,s.w(.15*x,-.36,0)); s.foot(o,s.w(-.15*x,.52,.03)); s.r("ank"+o,55)
    def sit(s,h=.42,out=.62):
        """Seated on something h metres high (in the figure's own scale), feet out in front."""
        s.j["hips"].location=(0,0,h+.10); s.r("spine",-4)
        for k,x in(("L",1),("R",-1)): s.foot(k,s.w(.13*x,-out,0))
    def walk(s,d,stride=.62,hf=None,arms=1.):
        """The step of someone who has walked d metres. Move the root yourself with at(); feet stay put on hf (the ground).
        To stop with both feet down, stop at a whole number of strides: d = n * stride * scale."""
        d=d/s.sc; c=d/(2*stride)
        for k,x,o in(("L",1,0),("R",-1,.5)):
            q=(c+o)%1; y,z=((q*2-.5)*stride,0) if q<.5 else ((1.5-q*2)*stride,.13*math.sin((q-.5)*2*math.pi)); p=s.w(.085*x,y,0)
            p.z=(hf(p.x,p.y) if hf else s.root.location.z)+z*s.sc; s.foot(k,p); s.r("ank"+k,-18*math.sin((q-.5)*2*math.pi) if q>.5 else 0)
        a=math.cos(2*math.pi*c)*arms; s.j["hips"].location=(0,0,.90+.018*math.cos(4*math.pi*c)); s.r("hips",0,0,6*a); s.r("spine",5,0,-9*a)
        s.r("shoL",30*a,-9,0); s.r("shoR",-30*a,9,0); s.r("elbL",-22-12*a); s.r("elbR",-22+12*a)
    def hide_far(s,cam):
        """In profile the far eye and brow stick out past the nose. Call it once the head is posed for the frame."""
        bpy.context.view_layer.update(); m=s.j["head"].matrix_world; v=m.inverted()@V(cam); a=math.degrees(math.atan2(v.x,-v.y))
        for i,far in enumerate((a<-62,a>62)):
            for o in(s.eyeg[i],s.brows[i][0]):
                for q in o.children_recursive: q.hide_render=far
