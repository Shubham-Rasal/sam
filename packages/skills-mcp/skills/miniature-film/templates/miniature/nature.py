"""Things on the set, all made in code: ground, grass, plants, rocks, trees, fences, pots, hills, clouds.

Units are metres, +z is up, and the camera normally looks along +y, so x runs left to right in the picture.
A ground is a function hf(x, y) -> height. Pass the same hf to everything that grows or lies on it.
Colours are "#rrggbb"; C() turns one into the numbers Blender wants.
"""
import math, random
import numpy as np
import bpy
from mathutils import Vector as V, Matrix, Quaternion, noise

R = random.Random(7); G = np.random.default_rng(11)
def seed(n):
    """Same number, same set. The engine calls it with the shot's name before it builds the shot."""
    global R, G; R = random.Random(n); G = np.random.default_rng(n); _m.clear(); _ico.clear()

def rgb(h):
    c = [int(h.lstrip("#")[i:i+2], 16)/255 for i in (0, 2, 4)]; return tuple(x/12.92 if x <= .04045 else ((x + .055)/1.055)**2.4 for x in c)
def C(h): return np.array(rgb(h))
def lerp(a, b, t): return a + (b - a)*t
def clamp(x, a=0., b=1.): return max(a, min(b, x))
def ss(a, b, x):
    """0 before a, 1 after b, smooth between."""
    x = clamp((x - a)/(b - a)); return x*x*(3 - 2*x)

# ---------- meshes with a colour on every face or point
class Geo:
    """Collects faceted shapes, then obj() makes one object. Every face gets its own slightly different colour (j = how much)."""
    def __init__(s): s.v=[];s.f=[];s.c=[]
    def add(s,vs,fs,col,j=.1,M=None):
        k=len(s.v)
        s.v+= [tuple(M@V(p)) for p in vs] if M else [tuple(p) for p in vs]
        for f in fs:
            s.f.append(tuple(i+k for i in f)); g=1+R.uniform(-j,j); h=R.uniform(-j,j)*.25
            s.c.append((max(0,col[0]*(g+h)),max(0,col[1]*g),max(0,col[2]*(g-h)),1))
        return s
    def loft(s,rings,col,n=8,j=.09,M=None,jit=0,rot=0,cap=True):
        """A skin over rings [(z, rx, ry, cx, cy), ...]: limbs, heads, pots. n = sides."""
        vs=[];fs=[]
        for r in rings:
            z,rx,ry=r[:3]; cx,cy=(r[3],r[4]) if len(r)>3 else (0,0)
            for i in range(n):
                a=2*math.pi*(i+.5)/n+rot
                q=1+R.uniform(-jit,jit); vs.append((cx+rx*math.cos(a)*q,cy+ry*math.sin(a)*q,z))
        for k in range(len(rings)-1):
            up=rings[k+1][0]>rings[k][0]
            for i in range(n):
                a,b,c,d=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i
                if not up: a,b,c,d=d,c,b,a
                fs+= [(a,b,c),(a,c,d)] if (i+k)%2 else [(a,b,d),(b,c,d)]
        if cap:
            up=rings[-1][0]>rings[0][0]; lo=tuple(range(n)); hi=tuple(range((len(rings)-1)*n,len(rings)*n))
            fs+= [lo[::-1],hi] if up else [lo,hi[::-1]]
        return s.add(vs,fs,col,j,M)
    def tube(s,pts,rad,col,n=6,j=.1,jit=.0):
        """A bent tube through pts with a radius at each: branches, rope, staffs."""
        vs=[];fs=[]; pts=[V(p) for p in pts]
        for k,p in enumerate(pts):
            d=(pts[min(k+1,len(pts)-1)]-pts[max(k-1,0)]).normalized(); x=d.orthogonal().normalized() if k==0 else (x-d*x.dot(d)).normalized(); y=d.cross(x)
            for i in range(n):
                a=2*math.pi*i/n; q=rad[k]*(1+R.uniform(-jit,jit)); vs.append(p+x*math.cos(a)*q+y*math.sin(a)*q)
        for k in range(len(pts)-1):
            for i in range(n):
                a,b,c,d=k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i; fs+=[(a,b,c),(a,c,d)]
        fs+=[tuple(range(n))[::-1],tuple(range((len(pts)-1)*n,len(pts)*n))]
        return s.add(vs,fs,col,j)
    def rock(s,c,r,col,sub=1,amp=.28,sq=(1,1,1),j=.1,seed=None):
        vs,fs=ico(sub); o=V((R.uniform(-50,50),)*3) if seed is None else V((seed*3.7,seed*1.3,-seed)); out=[]
        for v in vs:
            d=1+amp*noise.noise(v*1.7+o)*1.6+R.uniform(-amp,amp)*.25
            p=V((v.x*sq[0],v.y*sq[1],v.z*sq[2]))*d*r
            out.append(V(c)+p)
        return s.add(out,fs,col,j)
    def box(s,c,d,col,j=.08,jit=.0,M=None):
        x,y,z=[a/2 for a in d]; vs=[V((c[0]+a*x+R.uniform(-jit,jit),c[1]+b*y+R.uniform(-jit,jit),c[2]+e*z+R.uniform(-jit,jit))) for a in(-1,1) for b in(-1,1) for e in(-1,1)]
        return s.add(vs,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],col,j,M)
    def obj(s,name="o",m="toon",parent=None,loc=None):
        me=bpy.data.meshes.new(name); me.from_pydata(s.v,[],s.f); me.update()
        ca=me.color_attributes.new("Col","FLOAT_COLOR","CORNER"); lt=np.empty(len(me.polygons),np.int32); me.polygons.foreach_get("loop_total",lt)
        ca.data.foreach_set("color",np.repeat(np.array(s.c,np.float32),lt,axis=0).ravel())
        o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
        me.materials.append(mat(m))
        if parent: o.parent=parent
        if loc is not None: o.location=loc
        return o
_ico={}
def ico(sub):
    if sub not in _ico:
        import bmesh; b=bmesh.new(); bmesh.ops.create_icosphere(b,subdivisions=sub,radius=1); b.verts.ensure_lookup_table()
        _ico[sub]=([v.co.copy() for v in b.verts],[tuple(v.index for v in f.verts) for f in b.faces]); b.free()
    return _ico[sub]
def empty(name,parent=None,loc=(0,0,0)):
    o=bpy.data.objects.new(name,None); bpy.context.scene.collection.objects.link(o); o.parent=parent; o.location=loc; o.rotation_mode="XYZ"; return o

def mesh(vs,fs,cols,name,m,parent=None,loc=None,smooth=False):
    """Triangles from arrays, one colour per point. Quick enough for a million blades."""
    vs=np.asarray(vs,np.float32); fs=np.asarray(fs,np.int32); me=bpy.data.meshes.new(name); me.vertices.add(len(vs)); me.vertices.foreach_set("co",vs.ravel()); me.loops.add(fs.size); me.loops.foreach_set("vertex_index",fs.ravel()); me.polygons.add(len(fs)); me.polygons.foreach_set("loop_start",np.arange(len(fs),dtype=np.int32)*3); me.update(calc_edges=True)
    ca=me.color_attributes.new("Col","FLOAT_COLOR","POINT"); c=np.ones((len(vs),4),np.float32); c[:,:3]=np.clip(cols,0,4); ca.data.foreach_set("color",c.ravel()); me.polygons.foreach_set("use_smooth",np.full(len(fs),smooth)); me.materials.append(mat(m))
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o)
    if parent: o.parent=parent
    if loc is not None: o.location=loc
    return o
def frames(up,yaw):
    """Rotations that stand a template up along each `up`, turned by `yaw`."""
    up=up/np.linalg.norm(up,axis=1,keepdims=True); a=np.stack([np.cos(yaw),np.sin(yaw),np.zeros_like(yaw)],1); a-=up*(a*up).sum(1,keepdims=True); a/=np.linalg.norm(a,axis=1,keepdims=True)+1e-9; b=np.cross(up,a); return np.stack([a,b,up],2)
def scatter(T,F,tone,P,Rm,S,col,name,m,smooth=False,parent=None):
    """copies of template T (tone = per-vertex brightness) at P with rotation Rm, scale S (N or N,3)"""
    S=np.asarray(S); S=S[:,None] if S.ndim==1 else S; n,k=len(P),len(T); v=np.einsum('nij,nkj->nki',Rm,T[None]*S[:,None,:])+P[:,None]; f=(F[None]+(np.arange(n)*k)[:,None,None]).reshape(-1,3); c=(col[:,None,:]*tone[None,:,None]).reshape(-1,3); return mesh(v.reshape(-1,3),f,c,name,m,parent,smooth=smooth)
def blade(bend=.45,w=.045,seg=3):
    T=[];F=[]
    for i in range(seg): q=i/seg; T+=[(-w*(1-q*.6),bend*q*q,q),(w*(1-q*.6),bend*q*q,q)]
    T.append((0,bend,1.0))
    for i in range(seg-1): a=2*i; F+=[(a,a+1,a+3),(a,a+3,a+2)]
    F.append((2*seg-2,2*seg-1,2*seg)); T=np.array(T); return T,np.array(F),.70+.36*T[:,2]
def leaf(w=.22,curl=.25,fold=.10,seg=5,tip=1.):
    T=[(0,0,0)];F=[]
    for i in range(1,seg): q=i/seg; ww=w*math.sin(math.pi*q**tip)**.8; z=q; T+=[(-ww,curl*q*q+fold*ww/w,z),(0,curl*q*q,z),(ww,curl*q*q+fold*ww/w,z)]
    T.append((0,curl,1)); F+=[(0,2,1),(0,3,2)]
    for i in range(seg-2): a=1+3*i; F+=[(a,a+1,a+4),(a,a+4,a+3),(a+1,a+2,a+5),(a+1,a+5,a+4)]
    a=1+3*(seg-2); F+=[(a,a+1,a+3),(a+1,a+2,a+3)]; T=np.array(T); return T,np.array(F),.72+.35*T[:,2]

# ---------- materials: toon (people), flatc (own colour, no light), soil, rock, wood, clayp, plant
_m={}
def nd(nt,t,**k):
    n=nt.nodes.new("ShaderNode"+t)
    for a,b in k.items(): setattr(n,a,b)
    return n
def mat(k):
    if not isinstance(k,str): return k
    if k in _m: return _m[k]
    m=bpy.data.materials.new(k); m.use_nodes=True; nt=m.node_tree; L=nt.links.new; p=nt.nodes["Principled BSDF"]; at=nd(nt,"Attribute",attribute_name="Col"); tc=nd(nt,"TexCoord"); p.inputs["Roughness"].default_value=.92; p.inputs["Specular IOR Level"].default_value=.12
    def tex(sc,det=6,vec=None,rough=.6): t=nd(nt,"TexNoise"); t.inputs["Scale"].default_value=sc; t.inputs["Detail"].default_value=det; t.inputs["Roughness"].default_value=rough; L(vec or tc.outputs["Object"],t.inputs["Vector"]); return t.outputs["Fac"]
    def rng(f,a,b,c,d): r=nd(nt,"MapRange"); r.inputs[1].default_value,r.inputs[2].default_value,r.inputs[3].default_value,r.inputs[4].default_value=a,b,c,d; L(f,r.inputs[0]); return r.outputs[0]
    def mul(a,b): x=nd(nt,"Math",operation="MULTIPLY"); L(a,x.inputs[0]); L(b,x.inputs[1]); return x.outputs[0]
    def add(a,b): x=nd(nt,"Math",operation="ADD"); L(a,x.inputs[0]); L(b,x.inputs[1]); return x.outputs[0]
    def tint(f): x=nd(nt,"VectorMath",operation="SCALE"); L(at.outputs["Color"],x.inputs[0]); L(f,x.inputs["Scale"]); return x.outputs[0]
    def bump(h,s,d): b=nd(nt,"Bump"); b.inputs["Strength"].default_value=s; b.inputs["Distance"].default_value=d; L(h,b.inputs["Height"]); L(b.outputs[0],p.inputs["Normal"])
    if k=="toon":
        # two-tone paint: crisp light / wine-dark shade, sunlit facet edges
        d=nd(nt,"BsdfDiffuse"); d.inputs[0].default_value=(1,1,1,1); s=nd(nt,"ShaderToRGB"); L(d.outputs[0],s.inputs[0]); bw=nd(nt,"RGBToBW"); L(s.outputs[0],bw.inputs[0]); lit=rng(bw.outputs[0],.40,.52,0,1); lvl=rng(bw.outputs[0],.52,1.75,.60,1.16)
        sh=nd(nt,"VectorMath",operation="MULTIPLY"); L(at.outputs["Color"],sh.inputs[0]); sh.inputs[1].default_value=(.33,.185,.235); form=rng(bw.outputs[0],.03,.40,.72,1.18); sh2=nd(nt,"VectorMath",operation="SCALE"); L(sh.outputs[0],sh2.inputs[0]); cb=nd(nt,"RGBToBW"); L(at.outputs["Color"],cb.inputs[0]); L(mul(form,rng(cb.outputs[0],.02,.80,1.38,.50)),sh2.inputs["Scale"])   # bright cloth falls further into shade than dark cloth
        li=nd(nt,"VectorMath",operation="MULTIPLY"); L(at.outputs["Color"],li.inputs[0]); li.inputs[1].default_value=(1.16,1.0,.80); li2=nd(nt,"VectorMath",operation="SCALE"); L(li.outputs[0],li2.inputs[0]); L(lvl,li2.inputs["Scale"])
        mx=nd(nt,"Mix",data_type="RGBA"); L(lit,mx.inputs[0]); L(sh2.outputs[0],mx.inputs[6]); L(li2.outputs[0],mx.inputs[7]); lw=nd(nt,"LayerWeight"); lw.inputs[0].default_value=.5; rim=mul(rng(lw.outputs["Facing"],.66,.90,0,.55),lit); rc=nd(nt,"VectorMath",operation="SCALE"); rc.inputs[0].default_value=(1,.72,.40); L(rim,rc.inputs["Scale"]); ad=nd(nt,"VectorMath",operation="ADD"); L(mx.outputs[2],ad.inputs[0]); L(rc.outputs[0],ad.inputs[1]); e=nd(nt,"Emission"); L(ad.outputs[0],e.inputs[0]); L(e.outputs[0],nt.nodes["Material Output"].inputs[0])
    elif k=="flatc": e=nd(nt,"Emission"); L(at.outputs["Color"],e.inputs[0]); L(e.outputs[0],nt.nodes["Material Output"].inputs[0])
    elif k=="soil":
        a=tex(9,8); b=tex(55,6,rough=.7); L(tint(mul(rng(a,.3,.7,.62,1.3),rng(b,.3,.7,.70,1.28))),p.inputs["Base Color"]); bump(add(mul(a,rng(a,0,1,.6,.6)),b),.95,.022)
    elif k=="rock":
        a=tex(3.2,9,rough=.68); b=tex(26,8,rough=.72); v=nd(nt,"TexVoronoi",feature="DISTANCE_TO_EDGE"); v.inputs["Scale"].default_value=2.1; wn=nd(nt,"TexNoise"); wn.inputs["Scale"].default_value=3.; wn.inputs["Detail"].default_value=8; L(tc.outputs["Object"],wn.inputs["Vector"]); va=nd(nt,"VectorMath",operation="MULTIPLY_ADD"); va.inputs[1].default_value=(1.1,1.1,1.1); L(wn.outputs["Color"],va.inputs[0]); L(tc.outputs["Object"],va.inputs[2]); L(va.outputs[0],v.inputs["Vector"]); cr=rng(v.outputs[0],0,.022,.62,1); L(tint(mul(mul(rng(a,.32,.68,.55,1.35),rng(b,.3,.7,.72,1.25)),cr)),p.inputs["Base Color"]); bump(add(add(a,b),cr),.85,.03)
    elif k=="wood":
        mp=nd(nt,"Mapping"); mp.inputs["Scale"].default_value=(1.2,16,16); L(tc.outputs["Object"],mp.inputs["Vector"]); a=tex(2.2,8,mp.outputs[0],.65); b=tex(9,6,mp.outputs[0],.7); L(tint(mul(rng(a,.32,.68,.48,1.35),rng(b,.3,.7,.75,1.22))),p.inputs["Base Color"]); bump(add(a,b),.9,.016)
    elif k=="clayp": a=tex(7,8); b=tex(70,5); L(tint(mul(rng(a,.3,.7,.7,1.22),rng(b,.3,.7,.86,1.12))),p.inputs["Base Color"]); bump(add(a,b),.5,.012)
    elif k=="plant": a=tex(12,4); L(tint(rng(a,.3,.7,.75,1.25)),p.inputs["Base Color"]); p.inputs["Roughness"].default_value=.6; p.inputs["Specular IOR Level"].default_value=.28
    _m[k]=m; return m

# ---------- nature
def fbm(x,y,s,o=4,z=0.): return noise.fractal(V((x*s,y*s,z)),.9,2.1,o)
def ground(hf,area,st,colf,name="ground",m="soil"):
    """Soil over area (x0, x1, y0, y1), a point every st metres, coloured by colf(x, y)."""
    x=np.arange(area[0],area[1],st); y=np.arange(area[2],area[3],st); nx,ny=len(x),len(y); vs=[(a,b,hf(a,b)) for b in y for a in x]; i=np.arange(nx*ny).reshape(ny,nx); a,b,c,d=i[:-1,:-1].ravel(),i[:-1,1:].ravel(),i[1:,1:].ravel(),i[1:,:-1].ravel(); return mesh(vs,np.vstack([np.stack([a,b,c],1),np.stack([a,c,d],1)]),np.array([colf(p[0],p[1]) for p in vs]),name,m,smooth=True)
def normals(hf,P,e=.08): return np.array([(-(hf(x+e,y)-hf(x-e,y))/(2*e),-(hf(x,y+e)-hf(x,y-e))/(2*e),1.) for x,y in P[:,:2]])
STRAW=[C(c) for c in("#ecc98a","#f5dcaa","#dcb274","#e6c07e","#d2a468")]
def pick(cols,n,j=.12): c=np.array(cols)[G.integers(0,len(cols),n)]; return c*(1+G.uniform(-j,j,(n,1)))
def turf(hf,n,area,keep,h=(.045,.13),cols=STRAW,name="turf"):
    """n tufts of seven blades. keep(x, y) from 0 to 1 is the chance that one grows there."""
    P=np.stack([G.uniform(area[0],area[1],n),G.uniform(area[2],area[3],n)],1); k=np.array([keep(x,y) for x,y in P]); P=P[G.random(n)<k]; n=len(P)
    # each seed is a little tuft of blades
    B=7; Q=np.repeat(P,B,0)+G.normal(0,.022,(n*B,2)); z=np.array([hf(x,y) for x,y in P]); Z=np.repeat(z,B)-.008; up=np.repeat(normals(hf,P),B,0)+G.normal(0,.33,(n*B,3))*np.array([1,1,.2]); T,F,t=blade(.5,.05,3); H=G.uniform(*h,n*B)*np.repeat(G.uniform(.6,1.35,n),B)
    return scatter(T,F,t,np.column_stack([Q,Z]),frames(up,G.uniform(0,6.28,n*B)),H,np.repeat(pick(cols,n),B,0),name,"plant")
def clump(hf,pts,h=.42,n=46,cols=STRAW,w=.022,spread=.42,bend=.55,name="clump"):
    """Tall tufts at pts [(x, y, scale), ...]."""
    P=[];U=[];H=[];K=[]
    for x,y,s in pts:
        a=G.uniform(0,6.28,n); r=G.uniform(0,.05,n)*s; P.append(np.column_stack([x+r*np.cos(a),y+r*np.sin(a),np.full(n,hf(x,y)-.02)])); U.append(np.column_stack([np.cos(a)*spread*G.uniform(.2,1.2,n),np.sin(a)*spread*G.uniform(.2,1.2,n),np.ones(n)])); H.append(G.uniform(.55,1.1,n)*h*s); K.append(pick(cols,n,.18))
    U=np.vstack(U); T,F,t=blade(bend,w,4); yaw=np.arctan2(U[:,1],U[:,0])-math.pi/2; return scatter(T,F,t,np.vstack(P),frames(U,yaw),np.concatenate(H),np.vstack(K),name,"plant")
def agave(x,y,z,s,col=("#5f6f4a","#7d8a5a","#8a5a4a"),n=26):
    """A rosette of pointed leaves."""
    a=np.arange(n)*2.4; e=np.linspace(.25,1.5,n); U=np.column_stack([np.cos(a)*e,np.sin(a)*e,np.ones(n)]); T,F,t=leaf(.085,.22,.35,6,.75); scatter(T,F,t,np.tile([x,y,z],(n,1)),frames(U,a-math.pi/2),s*G.uniform(.75,1.1,n),pick([C(c) for c in col],n),"agave","plant",True)
def shrub(x,y,z,s,cols,n=520,shape=(.10,.42,.30),size=(.07,.12),stems=9,wood="#5a3626",flower=None,flat=.8):
    """Branching stems with leaves along them. s = height in metres; flower = colours for a cap of blossom."""
    g=Geo(); P=[];U=[]; per=n//stems
    for i in range(stems):
        a=G.uniform(0,6.28); r=G.uniform(.25,.95)*s; tip=V((math.cos(a)*r,math.sin(a)*r,G.uniform(.55,1.1)*s*flat)); mid=tip*.5+V((0,0,.14*s)); g.tube([(0,0,-.04),tuple(mid*.55),tuple(mid),tuple(tip)],[.022*s,.016*s,.011*s,.004*s],rgb(wood),5,.2)
        q=G.uniform(.25,1.06,per); c=np.array([tuple(V((0,0,0)).lerp(mid,k*2) if k<.5 else mid.lerp(tip,k*2-1)) for k in q])+G.normal(0,.055*s,(per,3)); P.append(c); d=np.array(tip.normalized()); U.append(d*.6+G.normal(0,.75,(per,3))+[0,0,.35])
    P=np.vstack(P); o=g.obj("st",mat("wood"),None,(x,y,z)); T,F,t=leaf(shape[0]*2,shape[1],shape[2],5); kk=scatter(T,F,t,P+[x,y,z],frames(np.vstack(U),G.uniform(0,6.28,len(P))),s*G.uniform(*size,len(P))*1.4,pick([C(c) for c in cols],len(P),.25),"lv","plant",True)
    if flower:
        n=170; a=G.uniform(0,6.28,n); e=G.uniform(0,1,n)**.5; F0=np.column_stack([np.cos(a)*e*s*.62,np.sin(a)*e*s*.62,(1.02-e*e*.45)*s*flat]); T,F,t=leaf(.42,.2,.3,4); scatter(T,F,t,F0+[x,y,z],frames(G.normal(0,.5,(n,3))+[0,0,1],G.uniform(0,6.28,n)),s*.085*G.uniform(.7,1.2,n),pick([C(c) for c in flower],n),"fl","plant")
def rock(x,y,z,r,col="#b08f78",sq=(1.2,1,.75),sub=5,planes=15,seed=0,moss=0.):
    """A boulder cut by flat planes. Each seed is a different stone."""
    g=np.random.default_rng(seed+40); vs,fs=ico(sub); v=np.array([tuple(p) for p in vs]); N=g.normal(0,1,(planes,3)); N/=np.linalg.norm(N,axis=1,keepdims=True); D=g.uniform(.66,.98,planes); c=v@N.T; rr=np.where(c>.05,D/np.maximum(c,.05),9).min(1); rr=np.minimum(rr,1.12)
    o=V((seed*3.1,7,seed)); f=np.array([noise.fractal(V(p)*2.6+o,.9,2.1,6) for p in v]); w=v*(rr*(1+.045*f))[:,None]*np.array(sq)*r; k=C(col)*(1+.20*f)[:,None]; k=k*(.80+.28*np.clip(v[:,2:3],-1,1))
    if moss: mm=np.clip((v[:,2]-.35)*2+f*1.2,0,1)[:,None]*moss; k=k*(1-mm)+C("#8f8a45")*mm
    return mesh(w,np.array(fs),k,"rock","rock",loc=(x,y,z))
def stones(hf,n,area,keep,size=(.012,.055),name="stones"):
    """n pebbles; keep(x, y) as in turf."""
    vs,fs=ico(2); v=np.array([tuple(p) for p in vs]); L=[]
    for s in range(4):
        N=G.normal(0,1,(9,3)); N/=np.linalg.norm(N,axis=1,keepdims=True); c=v@N.T; T=v*np.where(c>.05,G.uniform(.7,1,9)/np.maximum(c,.05),9).min(1).clip(0,1.15)[:,None]*[1.2,1,.72]
        P=np.stack([G.uniform(area[0],area[1],n//4),G.uniform(area[2],area[3],n//4)],1); P=P[[G.random()<keep(a,b) for a,b in P]]; k=len(P); S=size[0]+(size[1]-size[0])*G.random(k)**3; z=np.array([hf(a,b) for a,b in P]); scatter(T,np.array(fs),.8+.25*v[:,2],np.column_stack([P,z+S*.25]),frames(np.tile([0.,0,1],(k,1))+G.normal(0,.2,(k,3)),G.uniform(0,6.28,k)),S,pick([C(c) for c in("#c9a387","#a07a66","#e0bf9d","#8a5b48","#b58f7c")],k),name,"rock")
def rail(a,b,r=.055,col="#c49a78",seed=0):
    """A rough-hewn pole from a to b: posts, fence rails, beams."""
    a,b=V(a),V(b); L=(b-a).length; n=26; vs=[];g=np.random.default_rng(seed)
    sh=[(-1,-.75),(-.2,-.95),(.95,-.7),(1.05,.35),(.35,.95),(-.85,.8)]
    for i in range(n+1):
        q=i/n; k=.86+.14*math.sin(q*3.1)+.05*noise.noise(V((q*9,seed,0)))
        for u,w in sh: vs.append((q*L,(u*r*k+.35*r*noise.noise(V((q*4,seed+u,1)))),(w*r*k+.4*r*noise.noise(V((q*5,seed+w,7))))))
    fs=[]; m=6
    for i in range(n):
        for j in range(m): p,s=i*m+j,i*m+(j+1)%m; fs+=[(p,p+m,s+m),(p,s+m,s)]
    for i0,sg in((0,1),(n*m,-1)): fs+=[(i0,i0+j,i0+j+1)[::sg] for j in range(1,m-1)]
    o=mesh(vs,fs,np.tile(C(col),(len(vs),1))*g.uniform(.82,1.12,(len(vs),1)),"rail","wood"); o.location=a; o.rotation_mode="QUATERNION"; o.rotation_quaternion=(b-a).to_track_quat("X","Z"); return o
def pot(x,y,z,s,col="#b4643c",tilt=0):
    """A clay jar, s metres to the shoulder."""
    pr=[(.0,.20),(.06,.28),(.2,.40),(.38,.45),(.55,.40),(.68,.26),(.74,.19),(.80,.19),(.85,.25),(.88,.25),(.87,.20),(.76,.15),(.6,.15)]; n=30; vs=[(math.cos(2*math.pi*i/n)*r*(1+.012*math.sin(i*3)),math.sin(2*math.pi*i/n)*r,h) for h,r in pr for i in range(n)]; fs=[]
    for k in range(len(pr)-1):
        for i in range(n): a,b=k*n+i,k*n+(i+1)%n; fs+=[(a,b,b+n),(a,b+n,a+n)]
    c=np.array([C(col)*(.72 if k in(3,) else .35 if k>10 else 1) for k in range(len(pr)) for i in range(n)]); o=mesh(np.array(vs)*s,fs,c,"pot","clayp",smooth=True,loc=(x,y,z)); o.rotation_euler=(0,tilt,0); return o
def tree(x,y,z,h=4.2,seed=3,cols=("#a9a03e","#c3b14c","#7f7f35","#8f9040","#d2bb5c")):
    """An umbrella tree with about 36,000 leaves, h metres tall. The trunk forks at 0.3 h; the crown spans about 1.3 h."""
    global G; keep=G; G=np.random.default_rng(seed); g=Geo(); B=rgb("#a06f50"); f1=V((-.05*h,0,.30*h)); g.tube([(0,0,-.2),(.04*h,0,.06*h),(-.01*h,.01*h,.18*h),tuple(f1)],[.085*h,.055*h,.046*h,.042*h],B,12,.12,.13)
    for a in range(6): q=a*1.05; g.tube([(.02*h*math.cos(q),.02*h*math.sin(q),.06*h),(.09*h*math.cos(q),.09*h*math.sin(q),.005*h),(.17*h*math.cos(q),.17*h*math.sin(q),-.05*h)],[.03*h,.02*h,.006*h],B,7,.15)
    pads=[(-.42,.05,.60,.24),(-.15,-.12,.74,.27),(.20,.05,.70,.28),(.47,-.02,.56,.22),(.02,.22,.84,.23),(-.30,.24,.68,.2),(.34,.26,.80,.2)]; P=[];U=[];S=[];K=[]; core=Geo()
    for px,py,pz,pr in pads:
        t=V((px,py,pz))*h; m=f1.lerp(t,.5)+V((0,0,-.035*h)); g.tube([tuple(f1),tuple(f1.lerp(m,.5)+V((.01*h,0,0))),tuple(m),tuple(t)],[.034*h,.026*h,.02*h,.009*h],B,8,.14,.1)
        for k in range(4): q=G.uniform(0,6.28); e=t+V((math.cos(q)*pr*h*.7,math.sin(q)*pr*h*.6,-.01*h)); g.tube([tuple(m.lerp(t,.6)),tuple(m.lerp(e,.75)),tuple(e)],[.012*h,.008*h,.003*h],B,5)
        for k in range(5): q=G.uniform(0,6.28); r0=G.uniform(0,.5)*pr*h; core.rock((t.x+math.cos(q)*r0,t.y+math.sin(q)*r0,t.z),pr*h*.42,tuple(C("#4d4a22")),2,.4,(1.2,1.2,.36))
        n=5200; d=G.normal(0,1,(n,3)); d/=np.linalg.norm(d,axis=1,keepdims=True); lump=1+.22*np.array([noise.noise(V(q)*3.1+V((px*9,py*9,0))) for q in d]); q=d*lump[:,None]*G.uniform(.78,1.03,(n,1))*np.array([1.1,1.0,.36])*pr*h; P.append(q+np.array(t)); U.append(d+G.normal(0,.6,(n,3))+[0,0,.4]); S.append(G.uniform(.016,.030,n)*h); K.append(pick([C(c) for c in cols],n,.2)*(.55+.55*np.clip(d[:,2:3]*.8+.5,0,1)))
    T,F,t=leaf(.30,.2,.2,3); r=np.array([x,y,z]); g.obj("tk",mat("wood"),None,(x,y,z)); core.obj("core",mat("plant"),None,(x,y,z)); scatter(T,F,t,np.vstack(P)+r,frames(np.vstack(U),G.uniform(0,6.28,sum(map(len,P)))),np.concatenate(S),np.vstack(K),"tl","plant"); G=keep
def hang(loc,s=1,n=9,cols=("#6d7a35","#93973f","#4d5a2a")):
    """Overhanging leaves for the blurred foreground."""
    g=Geo(); P=[];U=[]
    for i in range(n):
        a=V((G.uniform(-.25,.15),G.uniform(-.1,.1),0)); b=a+V((G.uniform(-.1,1.0),G.uniform(-.2,.2),G.uniform(-.75,-.15))); m=a.lerp(b,.5)+V((.05,0,.10)); g.tube([tuple(a),tuple(m),tuple(b)],[.014,.010,.003],rgb("#6a4029"),5)
        for k in np.linspace(.15,1.02,16): c=a.lerp(m,k*2) if k<.5 else m.lerp(b,k*2-1); P.append(tuple(c)); U.append(tuple((b-a).normalized()+V((G.normal(0,.6),G.normal(0,.6),G.normal(-.2,.5)))))
    e=empty("hang",None,loc); e.scale=(s,)*3; g.obj("hs",mat("wood"),e); T,F,t=leaf(.16,.25,.2,5); n=len(P); scatter(T,F,t,np.array(P),frames(np.array(U),G.uniform(0,6.28,n)),G.uniform(.16,.26,n),pick([C(c) for c in cols],n,.25),"hl","plant",True,e); return e
def hills(cz=0):
    """Two ranges of soft ochre hills, from y=9 to y=62. cz lowers them so that heads stand against the sky."""
    for (y0,y1,x0,x1,st,H,o,cs) in((9,30,-26,26,.5,1.55,3.,("#dfbb84","#c8bf88","#d2a06c")),(28,62,-55,55,1.2,4.2,11.,("#e9c497","#d9c797","#d6a67c"))):
        def h(x,y): q=ss(y0,y0+(y1-y0)*.55,y); e=.5+.8*noise.fractal(V((x*2.1/H/3,y/H/4,o)),.9,2,4); return cz-.6+H*q*max(.12,e)+.10*H*noise.fractal(V((x*.8/H*2,y*.8/H*2,o+4)),.9,2.1,5)*q
        a,b,c=C(cs[0]),C(cs[1]),C(cs[2])
        def col(x,y): e=.12; sl=abs(h(x+e,y)-h(x-e,y))/(2*e)+abs(h(x,y+e)-h(x,y-e))/(2*e); k=ss(.35,1.1,sl); g=clamp(.5+1.3*noise.noise(V((x*.25,y*.25,o)))); band=.95+.07*math.sin(h(x,y)*9); return (a*(1-g)+b*g)*(1-k)+c*band*k
        ground(h,(x0,x1,y0,y1),st,col,"hill",m="soil")
        n=110 if o<5 else 90; P=np.stack([G.uniform(x0,x1,n),G.uniform(y0+1,y1-3,n)],1); z=np.array([h(a,b) for a,b in P]); vs,fs=ico(2); v=np.array([tuple(p) for p in vs]); T=v*(1+.35*np.array([noise.noise(p*2.4) for p in vs]))[:,None]*[1.2,1.2,.8]; scatter(T,np.array(fs),.6+.5*np.clip(v[:,2],0,1),np.column_stack([P,z+.05]),frames(np.tile([0.,0,1],(n,1)),G.uniform(0,6.28,n)),G.uniform(.10,.42,n)*(1 if o<5 else 2),pick([C(c) for c in("#b5a860","#c6b26a","#a89a58","#d2bd7c")],n,.2),"hb","plant")

def sapling(x,y,z,h=.5,parent=None,cols=("#7f9a3a","#a4b84a","#c3cf62")):
    """A young plant with a dozen leaves. Returns an empty at its foot: turn or scale it to make the plant move or grow."""
    e=empty("sapling",parent,(x,y,z)); g=Geo(); g.tube([(0,0,-.05),(.012*h,0,.35*h),(-.01*h,.01*h,.7*h),(.01*h,0,h)],[.020*h,.016*h,.011*h,.005*h],rgb("#8a6a3c"),6,.12); n=13; a=np.arange(n)*2.4; q=np.linspace(.34,1,n)
    P=np.column_stack([.01*np.cos(a),.01*np.sin(a),q*h]); U=np.column_stack([np.cos(a),np.sin(a),.35+1.3*(q-.3)]); T,F,t=leaf(.24,.18,.22,5); g.obj("stem",mat("wood"),e); scatter(T,F,t,P,frames(U,a-math.pi/2),h*np.linspace(.46,.24,n),pick([C(c) for c in cols],n),"leaves","plant",True,e); return e
