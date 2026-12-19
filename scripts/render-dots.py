"""Blender 4.3 • Dots switch keyrings. Run from the root with
blender -b -t 4 -P scripts/render-dots.py -- <output dir> [jojo alfred todd felipe]
For the rotating collection, use instead
blender -b --python-exit-code 1 -P scripts/render-dots.py -- public/street/dots --viewer
"""
import math as m
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
viewer = '--viewer' in argv
if viewer:
    argv.remove('--viewer')
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(Path(__file__).parent))
    from dots_mesh import export_mesh
out = Path(argv[0]).resolve()
out.mkdir(parents=True, exist_ok=True)
pi, sin, cos = m.pi, m.sin, m.cos
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = int(os.getenv('SAMPLES', '112'))
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 16
scene.cycles.transmission_bounces = 12
scene.cycles.transparent_max_bounces = 24
scene.cycles.sample_clamp_indirect = 3
scene.render.resolution_x = scene.render.resolution_y = int(os.getenv('SIZE', '576'))
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Khronos PBR Neutral'
scene.world = bpy.data.worlds.new('Studio')
scene.world.use_nodes = True
world = scene.world.node_tree
env = world.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(next(light.path for light in bpy.context.preferences.studio_lights if light.name == 'studio.exr'))
world.links.new(env.outputs[0], world.nodes['Background'].inputs[0])
world.nodes['Background'].inputs[1].default_value = .72


def finish(name, rgb, rough=.4, metal=0, glass=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*rgb, 1)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Transmission Weight'].default_value = glass
    bs.inputs['IOR'].default_value = 1.49
    if glass:
        # Thin walls and a clear window keep the contacts legible at thumbnail scale.
        tree = mat.node_tree
        clear = tree.nodes.new('ShaderNodeBsdfTransparent')
        mix = tree.nodes.new('ShaderNodeMixShader')
        mix.inputs[0].default_value = .86
        tree.links.new(bs.outputs[0], mix.inputs[1])
        tree.links.new(clear.outputs[0], mix.inputs[2])
        tree.links.new(mix.outputs[0], tree.nodes['Material Output'].inputs[0])
    return mat


steel = finish('Polished nickel', (.78, .76, .71), .17, 1)
dark = finish('Spring steel', (.31, .30, .28), .2, .9)
gold = finish('Contacts', (.98, .50, .09), .22, .95)
glass = finish('Acrylic', (.89, .935, .98), .055, .1, .84)
white = finish('PBT', (.71, .735, .84), .38)
ivory = finish('Stem', (.87, .84, .76), .34)
ink = finish('Pad print', (.006, .006, .012), .62)
black = finish('Rubber', (.009, .008, .014), .48)
lens = finish('Shades', (.012, .012, .017), .47)
eye = finish('Eyes', (.004, .003, .006), .15)
pink = finish('Jojo', (.88, .045, .245), .58)
yellow = finish('Alfred', (.97, .56, .004), .49)
lime = finish('Todd', (.38, .78, .009), .51)
blue = finish('Felipe', (.005, .105, .95), .49)


def apply(mat, bevel=0, smooth=True):
    ob = bpy.context.object
    ob.data.materials.append(mat)
    if smooth:
        for face in ob.data.polygons:
            face.use_smooth = True
    if bevel:
        mod = ob.modifiers.new('Edge', 'BEVEL')
        mod.width, mod.segments, mod.harden_normals = bevel, 5, True
        if viewer:
            mod.segments = 2 if bevel > .03 else 1
        ob.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    return ob


def block(pos, size, mat, bevel=.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    ob = bpy.context.object
    ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return apply(mat, bevel)


def oval(pos, size, mat):
    segments, rings = 48, 28
    if viewer:
        radius = max(size)
        segments, rings = (12, 8) if radius < .13 else (20, 12) if radius < .25 else (28, 18)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, location=pos)
    ob = apply(mat)
    ob.scale = size
    return ob


def rod(pos, r, h, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=28 if viewer else 64, radius=r, depth=h, location=pos)
    return apply(mat, .012)


def wire(points, radius, mat, loop=False):
    curve = bpy.data.curves.new('Wire', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 1 if viewer else 4
    if viewer and len(points) > 42:
        points = points[::2] if loop else points[:-1:2] + [points[-1]]
    spline = curve.splines.new('POLY')
    spline.points.add(len(points)-1)
    for v, p in zip(spline.points, points):
        v.co = (*p, 1)
    spline.use_cyclic_u = loop
    curve.use_fill_caps = True
    ob = bpy.data.objects.new('Wire', curve)
    bpy.context.collection.objects.link(ob)
    curve.materials.append(mat)
    return ob


def loop(pos, rx, rz, tube, mat, tilt=0):
    x, y, z = pos
    wire([(x + rx*cos(a)*cos(tilt), y + rx*cos(a)*sin(tilt), z + rz*sin(a))
          for a in (2*pi*i/80 for i in range(80))], tube, mat, True)


def surface(rings, mat, subdiv=0, bevel=0):
    n = len(rings[0])
    faces = [list(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a, b = j*n+i, j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(list(range((len(rings)-1)*n, len(rings)*n)))
    mesh = bpy.data.meshes.new('Mould')
    mesh.from_pydata([v for ring in rings for v in ring], [], faces)
    mesh.update()
    ob = bpy.data.objects.new('Mould', mesh)
    bpy.context.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    apply(mat, bevel)
    if subdiv:
        mod = ob.modifiers.new('Soft profile', 'SUBSURF')
        mod.render_levels = subdiv
        if viewer:
            mod.levels = subdiv - 1


# Transparent MX housing with chamfered rails, gold contacts and a sprung stem.
block((0,0,.095), (1.42,1.4,.19), glass, .055)
for sign in (-1,1):
    block((sign*.64,0,.54), (.125,1.34,.98), glass, .035)
    block((0,sign*.63,.55), (1.22,.11,.95), glass, .024)
    block((sign*.53,-.57,.55), (.099,.075,.78), steel)
    block((sign*.68,-.646,.55), (.025,.025,.78), steel, .009)
    block((sign*.501,-.644,.675), (.08,.041,.53), dark, .014)
    block((sign*.49,-.68,.85), (.10,.04,.196), steel, .014)
    block((sign*.465,0,.86), (.12,.78,.45), white)
    block((sign*.45,.3,.55), (.05,.1,.74), gold)
    block((sign*.49,0,1.14), (.14,.91,.22), glass)
block((0,0,1.00), (1.46,1.44,.15), glass, .032)
block((0,0,1.11), (1.16,1.07,.17), glass, .045)
housing = set(scene.objects)
block((0,0,.87), (.882,.91,.305), ivory, .043)
block((0,0,1.19), (.48,.52,.32), ivory)
shaft = rod((0,0,.48), .146, .51, ivory)
before_contacts = set(scene.objects)
rod((0,0,.33), .434, .052, dark)
rod((0,0,.375), .421, .044, steel)
rod((0,0,.217), .39, .066, dark)
rod((0,0,.27), .44, .046, gold)
housing.update(set(scene.objects) - before_contacts)
spring = wire([(.33*cos(i*.1),.33*sin(i*.1),.393+i*.00189) for i in range(196)], .032, steel)


def travel(obj, p):
    # Weight along the local switch axis. The bottom seat stays on the contacts.
    if obj in housing:
        return 0
    if obj == spring:
        return max(0, min(1, (p.z - .393) / (.00189 * 195)))
    if obj == shaft:
        return float(p.z > .48)  # telescopes into the base
    return 1  # stem, skirt, print and clip

# Truncated and rounded key skirt. The top has a shallow cylindrical scoop.
def skirt(z, w, r, dish=0):
    ring = []
    for j in range(4):
        for i in range(8):
            a, b = j*pi/2+i*pi/14, j*pi/2+pi/4
            x = m.copysign(w-r,cos(b))+r*cos(a)
            y = m.copysign(w-r,sin(b))+r*sin(a)
            ring.append((x,y,z+dish*(x/.55)**2))
    return ring


surface([skirt(1.32,.715,.065), skirt(1.34,.725,.065), skirt(1.39,.72,.068),
         skirt(1.91,.602,.098), skirt(2.01,.564,.104,.025), skirt(2.035,.525,.105,.03),
         skirt(2.04,.475,.11,.032), skirt(2.04,.22,.06,.032), skirt(2.04,.06,.025,.032)], white, 2)


# Six interlocked strokes on the sloping front face.
def imprint():
    for n in range(6):
        a = pi/3*n
        arc = [(i*pi/180) for i in range(0,152,3)]
        pts = [(.063,-.037),(.063,.107)] + [(-.024+.087*cos(t),.107+.087*sin(t)) for t in arc]
        pts.append((-.136,.085))
        def project(x, y):
            v = x*sin(a)+y*cos(a)
            return (x*cos(a)-y*sin(a), -.666+.225*v, 1.66+v)
        wire([project(*p) for p in pts], .0125, ink)


imprint()
# The swivel, jump ring and spring clip fold behind the figure.
before_clip = set(scene.objects)
rod((-.4,.42,2.06), .068, .12, steel)
loop((-.4,.42,2.23), .143,.17,.034,steel,.8)
loop((-.63,.49,2.46), .241,.256,.037,steel,-.24)
loop((-.886,.54,2.70), .13,.16,.04,steel,1.11)
oval((-.97,.52,2.83), (.12,.097,.093),steel)
wire([(-.96,.52,2.87),(-1.14,.52,2.97),(-1.21,.52,3.22)] +
     [(-.99+.222*cos(t),.52,3.24+.228*sin(t)) for t in (pi-i*pi/28 for i in range(31))] +
     [(-.786,.52,3.119)], .054, steel)
wire([(-.958,.52,2.87),(-.794,.52,3.148)], .036,steel)
oval((-.914,.473,2.96),(.061,.03,.061),steel)
oval((-1.232,.516,2.995),(.09,.041,.04),steel)
if viewer:
    # Clear the back of all four mascots, including Todd's round body.
    for piece in set(scene.objects) - before_clip:
        piece.location += Vector((.04, .28, -.045))
    block((-.36, .635, 1.97), (.185, .256, .11), steel, .04)


# Profiles run clockwise, from the crown to the base. Several depth sections
# round the silhouette while leaving the face broad enough for the accessories.
def toy(outline, centre, depth, mat):
    surface([[(s*x,y*depth,centre+s*(z-centre)) for x,z in outline]
             for y,s in [(-1,.12),(-.99,.46),(-.88,.75),(-.58,.96),
                         (0,1.04),(.58,.96),(.88,.75),(.99,.46),(1,.12)]], mat, 3)


def glasses(z, spacing, r, y, filled=False):
    wire([(spacing*.45*t,y-.015,z+.059*(1-t*t)) for t in (i/12 for i in range(-12,13))],.029,black)
    for s in (-1,1):
        x = spacing*s
        loop((x,y,z), r, r*(1 if filled else 1.13), .024, black)
        if filled:
            oval((x,y,z), (r,.053,r), lens)
        else:
            wire([(x+s*r,y,z-.008), (x+s*(r+.064),y+.05,z), (x+s*(r+.077),y+.39,z-.04)],.021,black)
            wire([(x+t*.081,y-.017,z-.036+.043*t*t) for t in (i/12 for i in range(-12,13))],.021,black)


def character(name):
    if name == 'jojo':
        toy([(0,3.26),(.22,3.51),(.62,3.49),(.88,3.18),(.835,2.88),
             (.33,2.07),(.21,2),(-.21,2),(-.33,2.07),(-.835,2.88),
             (-.88,3.18),(-.62,3.49),(-.22,3.50)],2.77,.422,pink)
        glasses(2.84,.34,.201,-.40,True)
    elif name == 'alfred':
        toy([(0,3.48),(.215,3.45),(.74,2.73),(.87,2.34),(.698,2.019),
             (.36,2),(-.36,2),(-.698,2.019),(-.87,2.34),(-.74,2.73),(-.215,3.45)],2.63,.57,yellow)
        glasses(2.88,.227,.18,-.563)
        for s in (-1,1):
            wing = block((s*.165,-.468,2.195),(.32,.18,.234),black,.072)
            for v in wing.data.vertices:
                v.co.z *= 1 + s*v.co.x*2.1
        block((0,-.518,2.193),(.137,.15,.15),black,.046)
    elif name == 'todd':
        toy([(0,3.25),(.56,3.24),(.91,2.91),(.89,2.38),(.6,2.02),
             (0,1.97),(-.6,2.02),(-.89,2.38),(-.91,2.91),(-.56,3.24)],2.6,.60,lime)
        for s in (-1,1):
            oval((s*.336,-.082,3.178),(.279,.26,.283),lime)
            oval((s*.326,-.27,3.214),(.191,.154,.189),white)
            oval((s*.29,-.394,3.214),(.106,.087,.107),eye)
    elif name == 'felipe':
        toy([(0,3.29),(.32,3.4),(.69,3.27),(.723,3.01),(.95,2.81),(.90,2.46),(.65,2.36),
             (.52,1.95),(.21,1.96),(0,2.06),(-.23,1.97),(-.59,2.01),(-.66,2.34),
             (-.91,2.42),(-.97,2.76),(-.72,2.98),(-.65,3.27),(-.34,3.44)],2.68,.56,blue)
        for s in (-1,1):
            oval((s*.14,-.55,2.81),(.066,.055,.122),eye)
        hat = oval((.234,.015,3.322),(.596,.468,.21),black)
        hat.rotation_euler.y = .36
        oval((.357,.02,3.535),(.048,.048,.122),black).rotation_euler.y = .61
    else:
        raise ValueError(name)


def aim(ob, point=(0,0,1.8)):
    ob.rotation_euler = (Vector(point)-ob.location).to_track_quat('-Z','Y').to_euler()


for pos, power, size, color in [((-4,-4,6),310,4,(1,.93,.86)), ((3,-4,3),127,3,(.79,.88,1)),
                                 ((2,3,5),385,2,(1,.96,.91)), ((-4,.5,2),127,1,(.78,.87,1))]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    ob = bpy.context.object
    ob.data.energy, ob.data.size, ob.data.color = power, size, color
    aim(ob)
bpy.ops.object.camera_add()
camera = bpy.context.object
scene.camera = camera
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 3.96
common = set(scene.objects)
if viewer:
    export_mesh(out, 'switch-v2', common, travel)
for name in argv[1:] or ['jojo','alfred','todd','felipe']:
    character(name)
    if viewer:
        export_mesh(out, name, set(scene.objects) - common)
    else:
        for view, pos in [('front',(-.12,-12,2.52)), ('angle',(5.3,-12,5.86))]:
            camera.location = pos
            aim(camera,(-.12,0,1.78))
            scene.render.filepath = str(out / f'{name}-{view}.png')
            bpy.ops.render.render(write_still=True)
    for ob in set(scene.objects) - common:
        bpy.data.objects.remove(ob, do_unlink=True)
