"""Цомын 3D загвар: 4 талын зургаас хэмжиж хийсэн. Ажиллуулах заавар README.md-д."""
import bpy, math, sys, os
from mathutils import Vector
HERE=os.path.dirname(os.path.abspath(__file__)); os.makedirs(HERE+'/out',exist_ok=True)
def arg(n,d): return type(d)(sys.argv[sys.argv.index('--'+n)+1]) if '--'+n in sys.argv else d
MODE=arg('mode','stage'); W=arg('w',300); SPP=arg('spp',64); FRAMES=arg('frames',4); START=arg('start',0); FILM=arg('film',480.0); WORLD=arg('world',1.0); STEP=arg('step',1); OUT=arg('out','turn_'); END=arg('end',0) or FRAMES
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
def smooth(a,b,x):
    t=max(0,min(1,(x-a)/(b-a))); return t*t*(3-2*t)
def curve(pts,x):
    # Catmull-Rom: хөшүүн өнцөггүй дүрс
    for i in range(len(pts)-1):
        if x<=pts[i+1][0] or i==len(pts)-2:
            p0=pts[max(i-1,0)];p1=pts[i];p2=pts[i+1];p3=pts[min(i+2,len(pts)-1)]
            t=(x-p1[0])/(p2[0]-p1[0]); m1=(p2[1]-p0[1])/(p2[0]-p0[0])*(p2[0]-p1[0]); m2=(p3[1]-p1[1])/(p3[0]-p1[0])*(p2[0]-p1[0])
            return (2*t**3-3*t*t+1)*p1[1]+(t**3-2*t*t+t)*m1+(-2*t**3+3*t*t)*p2[1]+(t**3-t*t)*m2
R=[(0,.108),(.12,.092),(.28,.071),(.42,.065),(.56,.080),(.72,.122),(.86,.156),(1.0,.178)]
BEND=[(0,.0),(.2,.012),(.42,.034),(.62,.026),(.8,.0),(1.0,-.022)]
TWIST=math.radians(72)
def outline(h):
    r=curve(R,h); star=smooth(.44,.70,h); inner=r*(.80*(1-star)+.47*star)
    a0=math.pi/2+TWIST*(1-smooth(.02,.80,h))
    cy=curve(BEND,h); pts=[]
    for k in range(5):
        a=a0+k*2*math.pi/5
        pts.append((r*math.cos(a),cy+r*math.sin(a)))
        b=a+math.pi/5
        pts.append((inner*math.cos(b),cy+inner*math.sin(b)))
    return pts
M=8;NZ=140
def pos(j,h):
    p=outline(h);k=j//M;t=(j%M)/M;a=p[k];b=p[(k+1)%10]
    return a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t
def top(y): return 1-.90*max(0,(.156-y))
PINK=(1,.42,.74);YEL=(1,.80,.20);BLUE=(.52,.76,1);CLR=(.96,.98,1)
# ирмэг, ховил бүрийн өнгө: зураг дээрх шар, ягаан, цэнхэр талуудын дараалал
KEY=[YEL,CLR,BLUE,PINK,PINK,YEL,YEL,BLUE,CLR,PINK]
verts=[];cols=[];n=10*M
for j in range(n):
    H=.95
    for _ in range(40): H=.5*H+.5*top(pos(j,H)[1])
    for i in range(NZ+1):
        h=H*i/NZ;x,y=pos(j,h);verts.append((x,y,h))
        k=j//M;t=(j%M)/M;a=KEY[k];b=KEY[(k+1)%10];cols.append(tuple(a[c]+(b[c]-a[c])*t for c in range(3))+(1,))
idx=lambda j,i:(j%n)*(NZ+1)+i
faces=[(idx(j,i),idx(j+1,i),idx(j+1,i+1),idx(j,i+1)) for j in range(n) for i in range(NZ)]
faces+=[tuple(idx(j,NZ) for j in range(n)),tuple(idx(j,0) for j in reversed(range(n)))]
me=bpy.data.meshes.new('crystal');me.from_pydata(verts,[],faces);me.update()
ca=me.color_attributes.new('Tint','FLOAT_COLOR','POINT')
for i,c in enumerate(cols): ca.data[i].color=c
for p in me.polygons: p.use_smooth=True
sharp=me.attributes.new('sharp_edge','BOOLEAN','EDGE')
for e in me.edges:
    a,b=e.vertices;ja,ia=divmod(a,NZ+1);jb,ib=divmod(b,NZ+1)
    sharp.data[e.index].value=(ja==jb and ja%M==0) or (ia==ib and ia in(0,NZ))
ob=bpy.data.objects.new('crystal',me);sc.collection.objects.link(ob)
bw=me.attributes.new('bevel_weight_edge','FLOAT','EDGE')
for i,e in enumerate(me.edges): bw.data[i].value=1.0 if sharp.data[i].value else 0
bv=ob.modifiers.new('b','BEVEL');bv.limit_method='WEIGHT';bv.width=.0028;bv.segments=2;bv.harden_normals=True
def mat(name):
    m=bpy.data.materials.new(name);m.use_nodes=True;return m,m.node_tree.nodes,m.node_tree.links,m.node_tree.nodes['Principled BSDF']
g,N,L,b=mat('glass')
at=N.new('ShaderNodeVertexColor');at.layer_name='Tint';L.new(at.outputs[0],b.inputs['Base Color'])
b.inputs['Transmission Weight'].default_value=1;b.inputs['Roughness'].default_value=.0;b.inputs['IOR'].default_value=1.5
b.inputs['Thin Film Thickness'].default_value=FILM;b.inputs['Thin Film IOR'].default_value=1.75
me.materials.append(g)
# суурь
bh=.215;bt=.140;bb=.176;by=.004
v=[(-bb,by-bb,-bh),(bb,by-bb,-bh),(bb,by+bb,-bh),(-bb,by+bb,-bh),(-bt,by-bt,0),(bt,by-bt,0),(bt,by+bt,0),(-bt,by+bt,0)]
bm=bpy.data.meshes.new('base');bm.from_pydata(v,[],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]);bm.update()
bo=bpy.data.objects.new('base',bm);sc.collection.objects.link(bo);bz=bo.modifiers.new('b','BEVEL');bz.width=.003;bz.segments=3
k,N,L,b=mat('black');b.inputs['Base Color'].default_value=(.004,.004,.005,1);b.inputs['Roughness'].default_value=.06;b.inputs['Coat Weight'].default_value=1;bm.materials.append(k)
# самбар: налуу урд тал дээр
e=.0012;m0=.012
def fp(u,w):
    s=bt+(bb-bt)*w;return (u*(s-m0),by-s-e,-bh*w)
pv=[fp(-1,.94),fp(1,.94),fp(1,.06),fp(-1,.06)]
pm=bpy.data.meshes.new('plaque');pm.from_pydata(pv,[],[(0,1,2,3)]);uv=pm.uv_layers.new()
for l,c in zip(uv.data,[(0,0),(1,0),(1,1),(0,1)]): l.uv=c
po=bpy.data.objects.new('plaque',pm);sc.collection.objects.link(po)
q,N,L,b=mat('plaque');im=N.new('ShaderNodeTexImage');im.image=bpy.data.images.load(HERE+'/plaque.png');L.new(im.outputs[0],b.inputs['Base Color']);L.new(im.outputs[0],b.inputs['Emission Color']);b.inputs['Emission Strength'].default_value=.25 if MODE=='stage' else 0
b.inputs['Roughness'].default_value=.25;pm.materials.append(q)
root=bpy.data.objects.new('root',None);sc.collection.objects.link(root)
for o in(ob,bo,po): o.parent=root
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);sc.collection.objects.link(co);sc.camera=co
co.location=(0,-3.6,1.05);tgt=Vector((0,0,.395));co.rotation_euler=(tgt-co.location).to_track_quat('-Z','Y').to_euler()
cam.sensor_fit='VERTICAL';cam.angle=2*math.atan(.675/ (tgt-co.location).length)
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;bg=w.node_tree.nodes['Background']
def light(loc,size,col,e,look=(0,0,.45)):
    l=bpy.data.lights.new('l','AREA');l.shape='RECTANGLE';l.size,l.size_y=size;l.color=col;l.energy=e
    o=bpy.data.objects.new('l',l);o.location=loc;o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler();sc.collection.objects.link(o)
if MODE=='compare':
    bg.inputs[0].default_value=(.62,.60,.57,1);light((-2.5,-1.5,1.6),(1.5,2.5),(1,1,1),60)
else:
    WL=w.node_tree.links;WN=w.node_tree.nodes
    tc=WN.new('ShaderNodeTexCoord');sp=WN.new('ShaderNodeSeparateXYZ');mr=WN.new('ShaderNodeMapRange');mr.inputs[1].default_value=-1;mr.inputs[2].default_value=1
    cr=WN.new('ShaderNodeValToRGB');e=cr.color_ramp.elements
    e[0].position=.20;e[0].color=(.010,.009,.012,1);e[1].position=.95;e[1].color=(.05,.045,.05,1)
    for p,c in((.36,(.13,.10,.09,1)),(.47,(.42,.35,.32,1)),(.60,(.50,.43,.40,1)),(.76,(.24,.21,.24,1))):
        x=e.new(p);x.color=c
    WL.new(tc.outputs['Generated'],sp.inputs[0]);WL.new(sp.outputs[2],mr.inputs[0]);WL.new(mr.outputs[0],cr.inputs[0]);WL.new(cr.outputs[0],bg.inputs[0]);bg.inputs[1].default_value=WORLD
    light((-2.2,-1.6,1.1),(.7,2.6),(1,.95,.88),26)
    light((2.3,-1.0,1.0),(.5,2.6),(.86,.92,1),20)
    light((-1.6,2.4,.8),(1.4,2.4),(1,.84,.58),26)
    light((1.7,2.4,.8),(1.2,2.4),(.95,.78,1),20)
r=sc.render;r.engine='CYCLES';cy=sc.cycles;cy.samples=SPP;cy.use_denoising=True;cy.denoiser='OPENIMAGEDENOISE';cy.max_bounces=16;cy.transmission_bounces=14;cy.glossy_bounces=6;cy.sample_clamp_indirect=6;cy.caustics_refractive=True
pr=bpy.context.preferences.addons['cycles'].preferences;pr.compute_device_type='METAL';pr.get_devices()
for d in pr.devices: d.use=d.type=='METAL'
cy.device='GPU';r.use_persistent_data=True
r.film_transparent=MODE!='compare';r.resolution_x=W;r.resolution_y=W*2;r.image_settings.file_format='PNG';r.image_settings.color_mode='RGBA'
sc.view_settings.view_transform='AgX' if MODE!='compare' else 'Standard'
if MODE!='compare': sc.view_settings.look='AgX - Medium High Contrast'
for f in range(START,END,STEP):
    root.rotation_euler[2]=-2*math.pi*f/FRAMES
    r.filepath=f'{HERE}/out/{OUT}{f:04d}.png';bpy.ops.render.render(write_still=True)
