"""Path-traced target image for the look of /lab/ (not used by the page).

blender -b --factory-startup -P lab-3d/tools/target.py -- OUT.png SCALE_PERCENT SAMPLES back|front
Needs lab-3d/preview/pilot.blend from build_pilot.py --save.
"""
import bpy, math, os, random, sys
from mathutils import Vector
A=sys.argv[sys.argv.index('--')+1:]; OUT,SCALE,SPP,FACING=A[0],int(A[1]),int(A[2]),A[3]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; random.seed(11)
SUN=Vector((-0.42,1,0.17)).normalized()

class N:
    def __init__(s,tree): s.t=tree
    def __call__(s,kind,_in=None,**kw):
        n=s.t.nodes.new('ShaderNode'+kind)
        for k,v in kw.items(): setattr(n,k,v)
        for k,v in (_in or {}).items():
            if hasattr(v,'links') or isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,n.inputs[k])
            else: n.inputs[k].default_value=v
        return n
    def m(s,op,a,b=0.0,c=None,clamp=False):
        d={0:a,1:b}
        if c is not None: d[2]=c
        return s('Math',d,operation=op,use_clamp=clamp).outputs[0]
    def mix(s,f,a,b):
        n=s.t.nodes.new('ShaderNodeMix'); n.data_type='RGBA'
        for i,v in ((0,f),(6,a),(7,b)):
            if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,n.inputs[i])
            else: n.inputs[i].default_value=v
        return n.outputs[2]
    def step(s,v,a,b,lo=0.0,hi=1.0):
        return s('MapRange',{0:v,1:a,2:b,3:lo,4:hi},interpolation_type='SMOOTHSTEP').outputs[0]
def rgb(h,k=1.0):
    c=[int(h[i:i+2],16)/255 for i in (1,3,5)]; return tuple(k*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in c)+(1,)

# Sky colour from a direction; haze uses the same, so far towers melt into the sky
g=bpy.data.node_groups.new('Sky','ShaderNodeTree')
g.interface.new_socket('Dir',in_out='INPUT',socket_type='NodeSocketVector'); g.interface.new_socket('Color',in_out='OUTPUT',socket_type='NodeSocketColor')
n=N(g); gi=g.nodes.new('NodeGroupInput'); go=g.nodes.new('NodeGroupOutput')
d=n('VectorMath',{0:gi.outputs[0]},operation='NORMALIZE').outputs[0]
z=n('SeparateXYZ',{0:d}).outputs[2]
dot=n('VectorMath',{0:d,1:tuple(SUN)},operation='DOT_PRODUCT').outputs['Value']; dot=n.m('MAXIMUM',dot,0)
sky=n.mix(n.step(z,-0.02,0.16),rgb('#9fb0bb',.50),rgb('#7c92a8',.45)); sky=n.mix(n.step(z,0.12,0.7),sky,rgb('#2f4a68',.40))
cl=n('TexNoise',{0:n('Mapping',{0:d,3:(1.6,1.6,9)}).outputs[0],2:2.2,3:6.0,4:.6}).outputs[0]
sky=n.mix(n.m('MULTIPLY',n.step(cl,.5,.72),n.step(z,0.03,0.3,0,.5)),sky,rgb('#e8c3a4',.7))
sky=n.mix(n.m('MULTIPLY',n.m('POWER',dot,9),.85),sky,rgb('#ffae68',1.3))
sky=n.mix(n.m('MULTIPLY',n.m('POWER',dot,160),.9),sky,rgb('#ffdca8',5))
g.links.new(sky,go.inputs[0])
w=bpy.data.worlds.new('W'); sc.world=w; w.use_nodes=True; n=N(w.node_tree); w.node_tree.nodes.clear()
sk=n('Group',node_tree=g); w.node_tree.links.new(n('TexCoord').outputs['Generated'],sk.inputs[0])
w.node_tree.links.new(n('Background',{0:sk.outputs[0],1:1.0}).outputs[0],n('OutputWorld').inputs[0])

def material(name,build,haze=True):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); n=N(t); bsdf=build(n)
    out=n('OutputMaterial')
    if haze:
        geo=n('NewGeometry'); cam=n('CameraData')
        h=n('SeparateXYZ',{0:geo.outputs['Position']}).outputs[2]
        dens=n.m('ADD',.0030,n.m('MULTIPLY',n.step(h,14,-34),.03))
        f=n.m('SUBTRACT',1,n.m('EXPONENT',n.m('MULTIPLY',n.m('MULTIPLY',cam.outputs['View Distance'],dens),-1)))
        sk=n('Group',node_tree=g); t.links.new(n('VectorMath',{0:geo.outputs['Incoming'],3:-1.0},operation='SCALE').outputs[0],sk.inputs[0])
        t.links.new(n('MixShader',{0:f,1:bsdf,2:n('Emission',{0:sk.outputs[0]}).outputs[0]}).outputs[0],out.inputs[0])
    else: t.links.new(bsdf,out.inputs[0])
    return m
def principled(n,col,rough,metal=0.0,normal=None,**k):
    d={'Base Color':col,'Roughness':rough,'Metallic':metal}; d.update(k)
    if normal is not None: d['Normal']=normal
    return n('BsdfPrincipled',d).outputs[0]

def concrete(base,wetness):
    def b(n):
        p=n('NewGeometry').outputs['Position']; rnd=n('ObjectInfo').outputs['Random']
        big=n('TexNoise',{0:p,2:.7,3:7.0,4:.62}).outputs[0]; mid=n('TexNoise',{0:p,2:5.0,3:8.0,4:.65}).outputs[0]; fine=n('TexNoise',{0:p,2:70.0,3:5.0,4:.7}).outputs[0]
        pits=n('TexVoronoi',{0:p,2:38.0}).outputs[0]; streak=n('TexNoise',{0:n('Mapping',{0:p,3:(7,7,.35)}).outputs[0],2:1.0,3:5.0}).outputs[0]
        up=n('SeparateXYZ',{0:n('NewGeometry').outputs['Normal']}).outputs[2]
        side=n.step(up,.7,.3)
        c=n.mix(n.step(mid,.3,.72),rgb(base,.55),rgb(base,1.25)); c=n.mix(n.step(big,.42,.66,0,.65),c,rgb('#2b2723',.9))
        c=n.mix(n.m('MULTIPLY',n.step(streak,.48,.62,0,.75),side),c,rgb('#1d1a18')); c=n.mix(n.step(n.m('ADD',big,n.m('MULTIPLY',mid,.4)),.78,.9,0,.5),c,rgb('#5d5030'))
        hsv=n('HueSaturation',{'Value':n('MapRange',{0:rnd,3:.72,4:1.2}).outputs[0],'Color':c}).outputs[0]
        ed=n('Bevel',{0:.03},samples=4).outputs[0]
        level=n('TexNoise',{0:p,2:.55,3:4.0,4:.5}).outputs[0]
        wet=n.m('MULTIPLY',n.step(n.m('ADD',level,n.m('MULTIPLY',n.m('SUBTRACT',mid,.5),.18)),.60-wetness,.68-wetness),n.step(up,.9,.98))
        damp=n.m('MULTIPLY',n.step(level,.45-wetness,.62-wetness),n.step(up,.9,.98))
        c=n.mix(n.m('MULTIPLY',damp,.6),hsv,n.mix(.75,hsv,(0,0,0,1)))
        r=n.m('ADD',n('MapRange',{0:mid,3:.62,4:.95}).outputs[0],n.m('MULTIPLY',damp,-.3)); r=n('MapRange',{0:wet,3:r,4:.03}).outputs[0]
        hgt=n.m('ADD',n.m('ADD',n.m('MULTIPLY',mid,.5),n.m('MULTIPLY',fine,.13)),n.step(pits,.12,.0,0,-.10))
        nb=n('Bump',{'Height':hgt,'Strength':n('MapRange',{0:wet,3:.55,4:.015}).outputs[0],'Distance':.03,'Normal':ed}).outputs[0]
        return principled(n,c,r,0,nb)
    return b
def steel(n):
    p=n('NewGeometry').outputs['Position']; a=n('TexNoise',{0:p,2:9.0,3:8.0,4:.65}).outputs[0]
    rust=n.step(a,.55,.66)
    return principled(n,n.mix(rust,rgb('#3a3d40'),rgb('#5b2f18')),n('MapRange',{0:rust,3:.38,4:.85}).outputs[0],n('MapRange',{0:rust,3:.9,4:.1}).outputs[0],n('Bump',{'Height':a,'Strength':.3,'Distance':.01,'Normal':n('Bevel',{0:.008},samples=4).outputs[0]}).outputs[0])
def tower(n):
    geo=n('NewGeometry'); p=geo.outputs['Position']; nx=n.m('ABSOLUTE',n('SeparateXYZ',{0:geo.outputs['Normal']}).outputs[0]); up=n('SeparateXYZ',{0:geo.outputs['Normal']}).outputs[2]
    s=n('SeparateXYZ',{0:p}); u=n('Mix',{0:n.step(nx,.4,.6),2:s.outputs[0],3:s.outputs[1]}).outputs[0]
    def cell(v,size,edge): 
        f=n.m('FRACT',n.m('DIVIDE',v,size)); return n.m('MULTIPLY',n.step(f,edge,edge+.03),n.step(f,1-edge,.97-edge))
    glass=n.m('MULTIPLY',n.m('MULTIPLY',cell(u,1.15,.16),cell(s.outputs[2],2.7,.2)),n.step(up,.5,.2))
    idc=n('CombineXYZ',{0:n.m('FLOOR',n.m('DIVIDE',u,1.15)),1:n.m('FLOOR',n.m('DIVIDE',s.outputs[2],2.7)),2:n('ObjectInfo').outputs['Random']}).outputs[0]
    r=n('TexWhiteNoise',{0:idc}).outputs[0]
    dirt=n('TexNoise',{0:n('Mapping',{0:p,3:(.5,.5,.05)}).outputs[0],2:1.0,3:6.0}).outputs[0]
    wall=n.mix(dirt,rgb('#4a4744'),rgb('#8c847a')); c=n.mix(glass,wall,rgb('#11161c'))
    lit=n.m('MULTIPLY',glass,n.step(r,.94,.95))
    return principled(n,c,n('MapRange',{0:glass,3:.85,4:n.m('MULTIPLY',r,.25)}).outputs[0],0,n('Bump',{'Height':glass,'Strength':1.0,'Distance':-.3}).outputs[0],**{'Emission Color':rgb('#ffb469'),'Emission Strength':n.m('MULTIPLY',lit,1.6)})
def glow(col,k): return lambda n:n('Emission',{0:rgb(col),1:k}).outputs[0]
M={'deck':material('deck',concrete('#7f7f7d',0.10),False),'wall':material('wall',concrete('#7b7772',-1)),'steel':material('steel',steel,False),'tower':material('tower',tower),'amber':material('amber',glow('#ff8a35',14),False),'cyan':material('cyan',glow('#4fd8ff',9),False)}

def box(mat,x,y,z0,w,d,h,rot=0,bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.scale=(w,d,h); bpy.ops.object.transform_apply(location=False,rotation=False)
    o.location=(x,y,z0+h/2); o.rotation_euler.z=rot; o.data.materials.append(M[mat])
    if bevel:
        b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=2
    return o
def tube(mat,a,b,r):
    a,b=Vector(a),Vector(b); bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=(b-a).length,vertices=20,location=(a+b)/2); o=bpy.context.object
    o.rotation_mode='QUATERNION'; o.rotation_quaternion=(b-a).to_track_quat('Z','Y'); o.data.materials.append(M[mat]); bpy.ops.object.shade_smooth_by_angle(); return o

# Launch deck: heavy slabs, broken line towards the edge
y=-7.5
while y<2.6:
    dep=random.choice((1.05,1.3,1.55)); x=-6.5
    while x<6.5:
        wd=random.uniform(1.2,2.3)
        if y+dep<2.9: box('deck',x+wd/2,y+dep/2,-.4+random.uniform(-.012,.008),wd-.03,dep-.03,.4,0,.02)
        x+=wd
    y+=dep
box('wall',0,-2.6,-1.6,13,10.2,1.15,0,.04)
box('wall',0,2.45,-3.2,13.4,.7,2.75,0,.05)
# Edge: steel lip with a running light
for x0,x1 in ((-6.6,-1.35),(1.35,6.6)):
    box('steel',(x0+x1)/2,2.62,-.02,x1-x0,.16,.10,0,.012); box('amber' if x0>0 else 'cyan',(x0+x1)/2,2.53,.012,x1-x0-.3,.02,.018)
# Left: broken wall, pipes, mast; right: gantry leaning over the void
box('wall',-4.6,1.1,0,2.6,.55,1.25,.04,.04); box('wall',-5.4,.2,0,.55,1.6,2.1,.02,.04); box('wall',-4.6,1.1,1.25,2.8,.75,.12,.04,.03)
for i in range(4): tube('steel',(-5.8,.72-i*.0,.28+i*.19),(-3.35,.80,.28+i*.19),.045)
tube('steel',(-3.9,1.75,0),(-3.9,1.75,5.4),.07); tube('steel',(-3.9,1.75,5.4),(-3.9,1.75,7.4),.03)
for zz in (1.2,2.4,3.6,4.8): tube('steel',(-4.25,1.75,zz),(-3.55,1.75,zz),.022)
# Service gantry: a lattice mast with an arm and work lamps
gx,gy=2.75,1.5
for sx in (0,.8):
    for sy in (0,.8): tube('steel',(gx+sx,gy+sy,0),(gx+sx,gy+sy,7.5),.05)
for i in range(9):
    z0=i*.85; f=i%2
    tube('steel',(gx+.8*f,gy,z0),(gx+.8*(1-f),gy,z0+.85),.022); tube('steel',(gx,gy+.8*f,z0),(gx,gy+.8*(1-f),z0+.85),.022)
    for a,b in (((0,0),(.8,0)),((0,0),(0,.8)),((.8,0),(.8,.8)),((0,.8),(.8,.8))): tube('steel',(gx+a[0],gy+a[1],z0+.85),(gx+b[0],gy+b[1],z0+.85),.026)
for zz in (2.35,2.75): box('steel',gx+.4,gy-.1,zz,.7,.12,.16,0,.02); box('amber',gx+.4,gy-.165,zz+.03,.58,.012,.09)
for i in range(3): tube('steel',(gx+.95+i*.09,gy+.1,0),(gx+.95+i*.09,gy+.1,7.5),.02)
box('steel',3.75,.35,0,1.5,1.0,.85,.05,.03); 
for i in range(6): box('steel',3.75,-.17,.14+i*.11,1.3,.04,.05,.05,.01)
for a,b in (((3.0,-7,.02),(3.5,.4,.02)),((3.1,-7,.02),(3.7,.3,.02))): tube('steel',a,b,.02)
# City rising from the fog
def city(x,y,w,d,top):
    box('tower',x,y,-90,w,d,90+top); 
    if top>8: box('tower',x+random.uniform(-1,1),y,top,w*.62,d*.62,top*.32); box('tower',x,y,top*1.32,w*.25,d*.25,top*.12); box('steel' if 0 else 'tower',x,y,top*1.44,.5,.5,top*.3)
for row in range(9):
    for col in range(-7,8):
        x=col*21+random.uniform(-5,5)+(row%2)*9; yy=78+row*30+random.uniform(-6,6)
        if abs(x+0.20*yy)<9+row*1.2: continue
        big=random.random()>.66
        city(x,yy,random.uniform(10,17),random.uniform(10,17),(random.uniform(16,46) if big else random.uniform(-22,7))+row*1.0)
# Sun
l=bpy.data.lights.new('sun','SUN'); l.energy=7.5; l.angle=math.radians(.9); l.color=(1,.66,.38); o=bpy.data.objects.new('sun',l); sc.collection.objects.link(o); o.rotation_euler=SUN.to_track_quat('Z','Y').to_euler()

def area(loc,at,col,power,size):
    l=bpy.data.lights.new('a','AREA'); l.energy=power; l.size=size; l.color=col; o=bpy.data.objects.new('a',l); sc.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(loc)-Vector(at)).to_track_quat('Z','Y').to_euler(); o.visible_camera=False
area((-3.2,-3.6,3.4),(.6,0,1.1),(.62,.8,1),230,2.2)
area((3.0,1.0,2.6),(.6,0,1.2),(1,.5,.2),130,.6)
# Pilot
with bpy.data.libraries.load(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','preview','pilot.blend')) as (f,t): t.collections=['Pilot']
sc.collection.children.link(t.collections[0]); root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
P={}
def armour(n):
    p=n('TexCoord').outputs['Object']; a=n('TexNoise',{0:p,2:16.0,3:8.0,4:.65}).outputs[0]; f=n('TexNoise',{0:p,2:240.0,3:3.0}).outputs[0]
    e=n('VectorMath',{0:n('Bevel',{0:.005},samples=8).outputs[0],1:n('NewGeometry').outputs['Normal']},operation='DOT_PRODUCT').outputs['Value']
    wear=n.m('MULTIPLY',n.step(e,.985,.90),n.step(a,.42,.6))
    scr=n('TexNoise',{0:n('Mapping',{0:p,2:(.3,.5,.2),3:(180,12,12)}).outputs[0],2:1.0,3:3.0}).outputs[0]
    c=n.mix(wear,n.mix(a,rgb('#14161a'),rgb('#24272c')),rgb('#8b8d90')); r=n.m('ADD',n('MapRange',{0:a,1:.3,2:.7,3:.28,4:.55}).outputs[0],n.step(scr,.62,.7,0,.12))
    return principled(n,c,r,n('MapRange',{0:wear,3:.55,4:1.0}).outputs[0],n('Bump',{'Height':n.m('ADD',f,n.m('MULTIPLY',scr,.4)),'Strength':.08,'Distance':.001}).outputs[0])
def suit(n):
    p=n('TexCoord').outputs['Object']; v=n('TexVoronoi',{0:p,2:260.0}).outputs[0]
    return principled(n,rgb('#0c0d0f'),.62,0,n('Bump',{'Height':v,'Strength':.35,'Distance':.0012}).outputs[0])
def skin(n):
    p=n('TexCoord').outputs['Object']; a=n('TexNoise',{0:p,2:40.0,3:6.0}).outputs[0]; v=n('TexNoise',{0:p,2:900.0,3:2.0}).outputs[0]
    return principled(n,n.mix(a,rgb('#9a623f'),rgb('#b87d56')),.5,0,n('Bump',{'Height':v,'Strength':.12,'Distance':.0006}).outputs[0],**{'Subsurface Weight':.25,'Subsurface Radius':(1,.35,.2),'Subsurface Scale':.008})
simple=lambda c,r:(lambda n:principled(n,rgb(c),r))
for k,b in dict(armour=armour,suit=suit,skin=skin,lips=simple('#8a4c42',.45),hair=simple('#0b0908',.45),lash=simple('#050505',.6),eye=simple('#cfc8c0',.12),iris=simple('#2a170d',.1),pupil=simple('#010101',.05),glint=simple('#ffffff',.1)).items(): P[k]=material('P_'+k,b,False)
pilot=list(t.collections[0].objects)
for o in pilot:
    for s in o.material_slots: s.material=P[s.material.name.split('.')[0]]
    o.parent=root
if FACING=='back':
    root.rotation_euler.z=math.radians(158); root.location=(.62,-.25,0)
    for o in pilot:
        if o.name.split('.')[0] in ('skin','hair','brows','lips','lashes') or o.name[:3] in('eye','iri','pup','gli'):
            pass
else: root.rotation_euler.z=math.radians(-16); root.location=(.62,-.65,0)

cd=bpy.data.cameras.new('c'); c=bpy.data.objects.new('c',cd); sc.collection.objects.link(c); sc.camera=c
cd.lens=26; c.location=(-.45,-4.0,1.95); c.rotation_euler=(math.radians(82),0,math.radians(1)); cd.dof.use_dof=True; cd.dof.focus_distance=3.95 if FACING=='back' else 3.5; cd.dof.aperture_fstop=4
r=sc.render; r.engine='CYCLES'; r.resolution_x,r.resolution_y=1600,1000; r.resolution_percentage=SCALE
pr=bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type='CUDA'; pr.get_devices()
for dv in pr.devices: dv.use=dv.type=='CUDA'
sc.cycles.device='GPU'; sc.cycles.samples=SPP; sc.cycles.use_denoising=True; sc.cycles.max_bounces=6
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.35
r.filepath=OUT; bpy.ops.render.render(write_still=True); print('DONE',OUT)
