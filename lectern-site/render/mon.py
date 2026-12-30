import sys,os,math
S=os.environ['WORK']+'/'  # folder holding dm.ttf and mon/ (screen.png, logo.png); pip install bpy

import bpy,bmesh
from mathutils import Vector,Matrix
arg=sys.argv[1:]; OUT=arg[0]; ANG=[float(a) for a in arg[1].split(',')]; RX=int(arg[2]); SPP=int(arg[3]); SCENE=arg[4] if len(arg)>4 else 'studio'
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; col=sc.collection
def mat(n,c,r=.5,m=0,bump=None,coat=0,em=None):
    M=bpy.data.materials.new(n);M.use_nodes=True;N=M.node_tree;b=N.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r;b.inputs['Metallic'].default_value=m;b.inputs['Coat Weight'].default_value=coat
    if bump:
        t=N.nodes.new('ShaderNodeTexNoise');t.inputs['Scale'].default_value=bump[0];t.inputs['Detail'].default_value=3
        co=N.nodes.new('ShaderNodeTexCoord');N.links.new(co.outputs['Object'],t.inputs['Vector'])
        u=N.nodes.new('ShaderNodeBump');u.inputs['Strength'].default_value=bump[1];u.inputs['Distance'].default_value=.0008
        N.links.new(t.outputs[0],u.inputs['Height']);N.links.new(u.outputs[0],b.inputs['Normal'])
    return M
paint=mat('paint',(.0065,.0065,.0075),.5,0,(260,1)); steel=mat('steel',(.03,.03,.033),.38,.6); rubber=mat('rubber',(.012,.012,.012),.85)
steel2=mat('steel2',(.008,.008,.009),.42,0,(260,.35));lab=mat('lab',(.75,.75,.78),.6);chrome=mat('chrome',(.6,.6,.62),.22,1); blue=mat('blue',(.01,.08,.5),.4); hole=mat('hole',(.003,.003,.003),.8); bez=mat('bez',(.002,.002,.0025),.13)
paint.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.36
root=bpy.data.objects.new('root',None);col.objects.link(root)
def obj(n,me,m,bev=0,seg=3,parent=root):
    o=bpy.data.objects.new(n,me);col.objects.link(o);o.data.materials.append(m)
    if parent:o.parent=parent
    if bev:
        b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=seg;b.limit_method='ANGLE';b.angle_limit=.4;b.harden_normals=True
    for p in me.polygons:p.use_smooth=bool(bev)
    return o
def prism(n,prof,w,m,bev=0,seg=3,x0=None):
    x0=-w/2 if x0 is None else x0
    k=len(prof);v=[(x0,y,z) for y,z in prof]+[(x0+w,y,z) for y,z in prof]
    f=[tuple(range(k)),tuple(range(2*k-1,k-1,-1))]+[(i,i+k,(i+1)%k+k,(i+1)%k) for i in range(k)]
    me=bpy.data.meshes.new(n);me.from_pydata(v,[],f)
    bm=bmesh.new();bm.from_mesh(me);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(me);bm.free()
    return obj(n,me,m,bev,seg)
def box(n,sx,sy,sz,M,m,bev=0,seg=3):
    bm=bmesh.new();bmesh.ops.create_cube(bm,size=1);bmesh.ops.transform(bm,matrix=M@Matrix.Diagonal((sx,sy,sz,1)),verts=bm.verts)
    me=bpy.data.meshes.new(n);bm.to_mesh(me);bm.free();return obj(n,me,m,bev,seg)
def cyl(n,r,h,M,m,bev=0,seg=48):
    bm=bmesh.new();bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=r,radius2=r,depth=h);bmesh.ops.transform(bm,matrix=M,verts=bm.verts)
    me=bpy.data.meshes.new(n);bm.to_mesh(me);bm.free();return obj(n,me,m,bev or .0005,2)
def cut(o,c):
    b=o.modifiers.new('c','BOOLEAN');b.object=c;b.operation='DIFFERENCE';b.solver='EXACT';c.hide_render=True;c.hide_viewport=True
    i=len(o.modifiers)-1
    if i:o.modifiers.move(i,0)
W=.60;T=.024
A=Vector((0,-.25,.022));B=Vector((0,.115,.338))
U=(B-A).normalized();Nn=Vector((0,-U.z,U.y));L=(B-A).length;C=(A+B)/2
def face(x,u,d): return Matrix.Translation(C+U*u+Nn*d)@Matrix((( 1,0,0),(0,U.y,Nn.y),(0,U.z,Nn.z))).to_4x4()@Matrix.Translation((x,0,0))
# curved side cheeks
sag=.05;R=(L*L/4+sag*sag)/(2*sag);O=C-Nn*(R-sag);th=math.asin(L/2/R)
arc=[]
for i in range(41):
    t=-th+2*th*i/40;p=O+Nn*(R*math.cos(t))+U*(R*math.sin(t));arc.append((p.y,p.z))
prof=arc+[(.25,.245),(.25,.014),(-.243,.014)]
cy_=sum(p[0] for p in prof)/len(prof)+.045;cz_=sum(p[1] for p in prof)/len(prof)-.035
ins=[(cy_+(y-cy_)*.80,cz_+(z-cz_)*.76) for y,z in prof]
RY=Matrix.Rotation(math.pi/2,4,'Y')
for s in(-1,1):
    ck=prism('cheek',prof,T,paint,.005,4,x0=(W/2-T) if s>0 else -W/2)
    cut(ck,prism('pk',ins,.007,paint,0,3,x0=s*W/2-.0035))
    M=Matrix.Translation((s*W/2,.075,.165));h=box('ch',.036,.15,.062,M,hole,.018,6);cut(ck,h)
    box('cup',.003,.15,.062,Matrix.Translation((s*(W/2-T+.003),.075,.165)),hole)
    box('bar',.011,.14,.017,Matrix.Translation((s*(W/2-.0085),.075,.181)),rubber,.005,5)
# centre section, set in from the cheeks
IW=W-2*T
d0=A-Nn*.006;d1=B-Nn*.006
core=prism('core',[(d0.y,d0.z),(d1.y,d1.z),(.246,.243),(.246,.016),(-.235,.016)],IW,steel2,.0015,2)
SU=.028;sw=.531;sh=sw*9/16
GL=L-.03
box('glass',IW-.006,GL,.006,face(0,0,-.0035),bez,.002,3)
def quad(n,w,h,M,m):
    me=bpy.data.meshes.new(n);me.from_pydata([M@Vector(p) for p in((-w/2,-h/2,0),(w/2,-h/2,0),(w/2,h/2,0),(-w/2,h/2,0))],[],[(0,1,2,3)])
    uv=me.uv_layers.new();[setattr(uv.data[i],'uv',c) for i,c in enumerate(((0,0),(1,0),(1,1),(0,1)))]
    return obj(n,me,m)
def picmat(name,f,e):
    P=mat(name,(0,0,0),.12);n=P.node_tree;b=n.nodes['Principled BSDF'];t=n.nodes.new('ShaderNodeTexImage');t.image=bpy.data.images.load(S+'mon/'+f)
    n.links.new(t.outputs[0],b.inputs['Emission Color']);b.inputs['Emission Strength'].default_value=e
    return P
quad('pic',sw,sh,face(0,SU,-.0004),picmat('pic','screen.png',.95 if SCENE=='studio' else 1.5))
LM=picmat('logo','logo.png',.75)
quad('logo',.105,.105*100/297,face(0,-.178,-.0004),LM);n_=LM.node_tree;n_.links.new([x for x in n_.nodes if x.type=='TEX_IMAGE'][0].outputs['Alpha'],n_.nodes['Principled BSDF'].inputs['Alpha'])
# rear: connector panel and vents on the upright back face
def rear(x,u,d): return Matrix.Translation((0,.246+d,.13+u))@Matrix(((-1,0,0),(0,0,1),(0,1,0))).to_4x4()@Matrix.Translation((x,0,0))
box('plate',.30,.085,.003,rear(0,-.045,.0012),steel,.001)
for x in(-.14,.14):
    for u in(-.078,-.012):cyl('ps',.0035,.002,rear(x,u,.0034),chrome)
def dplate(x): box('d',.026,.031,.003,rear(x,-.045,.004),steel,.002)
for x in(-.09,-.03,.03,.09):dplate(x)
# powerCON TRUE1 style inlet: black ring, deep socket, three flat contacts and a key
cyl('r',.0125,.007,rear(-.09,-.045,.0065),rubber,.0008);cyl('h',.0102,.0074,rear(-.09,-.045,.0068),hole);cyl('core',.0074,.0078,rear(-.09,-.045,.0069),steel,.0005)
for i in range(3):a=math.pi/2+i*2.094;box('bl',.0034,.0012,.0082,rear(-.09+.0042*math.cos(a),-.045+.0042*math.sin(a),.0070)@Matrix.Rotation(a,4,'Z'),chrome)
box('key',.004,.0022,.0078,rear(-.09,-.0556,.0068),steel,.0003)
for x in(-.03,):  # SDI: BNC sockets
    cyl('nut',.0075,.003,rear(x,-.045,.0065),chrome,0,6);cyl('bnc',.0050,.014,rear(x,-.045,.0115),chrome);cyl('bi',.0039,.0142,rear(x,-.045,.0116),hole);cyl('pin',.0011,.0143,rear(x,-.045,.0117),mat('gold',(.8,.5,.12),.25,1))
    box('lug',.0128,.0018,.0018,rear(x,-.045,.0150),chrome,.0004)
box('hd',.0155,.0062,.0068,rear(.03,-.045,.0072),chrome,.0008);box('hi',.0135,.0042,.007,rear(.03,-.045,.0073),hole)
box('us',.0145,.0072,.0068,rear(.09,-.045,.0072),chrome,.0006);box('ui',.0128,.0055,.007,rear(.09,-.045,.0073),hole);box('ut',.0110,.0019,.0071,rear(.09,-.0436,.0074),blue)
# labels above each socket
for x,t in((-.09,'TRUE1'),(-.03,'SDI'),(.03,'HDMI'),(.09,'USB')):
    cu=bpy.data.curves.new('t','FONT');cu.body=t;cu.size=.0078;cu.align_x='CENTER';cu.font=bpy.data.fonts.load(S+'dm.ttf',check_existing=True);o=bpy.data.objects.new('t',cu);col.objects.link(o);o.parent=root;o.matrix_local=rear(x,-.024,.0029);cu.materials.append(chrome if 0 else lab)
for i in range(8):
    for x in(-.12,0,.12):box('v',.10,.0038,.002,rear(x,.03+i*.0078,.0002),hole,.0009)
for x in(-W/2+.05,W/2-.05):
    for y in(-.19,.20):cyl('ft',.019,.016,Matrix.Translation((x,y,.008)),rubber,.002)
# world, lights, camera
if SCENE=='close':pass
sc.world=bpy.data.worlds.new('w');sc.world.use_nodes=True;bg=sc.world.node_tree.nodes['Background']
def area(loc,to,sx,sy,p,c=(1,1,1)):
    l=bpy.data.lights.new('l','AREA');l.shape='RECTANGLE';l.size=sx;l.size_y=sy;l.energy=p;l.color=c
    o=bpy.data.objects.new('l',l);col.objects.link(o);o.location=loc;o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler();return o
if SCENE=='studio':
    bg.inputs[0].default_value=(1,1,1,1);bg.inputs[1].default_value=.2;sc.render.film_transparent=True
    fl=box('floor',12,12,.01,Matrix.Translation((0,0,-.005)),mat('fl',(.9,.9,.9),.6));fl.parent=None;fl.is_shadow_catcher=True
    area((-1.6,-.5,1.5),(0,0,.2),.5,1.6,27);area((1.7,.6,1.4),(0,0,.2),.4,1.6,25);area((0,1.3,1.9),(0,0,.2),1.8,.4,30)
    cl,ct,fov=(0,-2.35,.78),(0,0,.165),88
else:
    bg.inputs[0].default_value=(.05,.03,.12,1);bg.inputs[1].default_value=.08
    fl=box('floor',14,14,.01,Matrix.Translation((0,0,-.005)),mat('fl',(.008,.008,.01),.3,0,(60,.25)));fl.parent=None
    area((-1.8,1.2,1.6),(0,0,.2),.6,1.4,75,(.42,.12,1));area((1.9,1.0,1.3),(0,0,.2),.5,1.4,55,(.05,.85,1));area((-2.0,-1.3,1.0),(0,0,.2),.5,1.2,26);area((0,1.5,1.7),(0,0,.25),1.6,.25,30,(.8,.85,1))
    for x,c in((-2.2,(.45,.1,1)),(-.7,(.45,.1,1)),(.9,(.05,.6,1)),(2.4,(.05,.6,1))):
        e=mat('e',c,.5);q=e.node_tree.nodes['Principled BSDF'];q.inputs['Emission Color'].default_value=(*c,1);q.inputs['Emission Strength'].default_value=14
        z=cyl('lamp',.07,.02,Matrix.Translation((x,5,1.0+.25*(abs(x)>1)))@Matrix.Rotation(math.pi/2,4,'X'),e);z.parent=None
    cl,ct,fov=(0,-2.2,.5),(0,0,.19),66
if len(arg)>5:cl,ct,fov=(0,-1.25,.34),(0,0,.12),92
cam=bpy.data.cameras.new('c');cam.lens=fov;co=bpy.data.objects.new('c',cam);col.objects.link(co);co.location=cl;co.rotation_euler=(Vector(ct)-Vector(cl)).to_track_quat('-Z','Y').to_euler();sc.camera=co
cam.dof.use_dof=SCENE!='studio';cam.dof.focus_distance=2.0;cam.dof.aperture_fstop=5.6
sc.render.engine='CYCLES';cy=sc.cycles;cy.device='CPU';cy.samples=SPP;cy.use_adaptive_sampling=True;cy.use_denoising=True;cy.max_bounces=6
sc.render.resolution_x=RX;sc.render.resolution_y=RX*3//4 if SCENE=='studio' else RX*9//16
sc.view_settings.view_transform='Standard' if SCENE=='studio' else 'AgX';sc.render.image_settings.file_format='PNG'
sc.render.use_persistent_data=True
for a in ANG:
    root.rotation_euler=(0,0,math.radians(a));sc.render.filepath=f'{OUT}{int(a):03d}.png';bpy.ops.render.render(write_still=True)
