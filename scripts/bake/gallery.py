"""시험: 사무동 갤러리 한 동의 조명을 블렌더(Cycles)로 굽는다.

    python scripts/bake/gallery.py <갤러리.json> <출력 폴더> [해상도=1024] [샘플=128]

- 입력: scripts/bake/export-gallery.mjs가 거리 장면(?bake=split)에서 뽑은 갤러리 메시(세계 좌표, three.js의 y-up)
- 굽는 것: 콘크리트·실내 나무 바닥·천장(라이트맵 한 장에 모음). 나머지(강철·청동·창 불빛·현수막·가로등 기둥·길바닥)는
  빛을 가리거나 되비치는 몫만 한다
- 빛: 거리에 있는 자리 그대로 옮겼다(하늘·달, 가로등 셋, 처마 다운라이트 일곱, 위층 벽 업라이트 여섯·기둥 업라이트 둘·
  현수막 그림 조명 둘, 계단 띠 조명 둘, 실내등과 실내 벽·위층 창의 빛). 빛 묶음마다 따로 구워 <출력>/groups/*.npy로 두고,
  세기 배분은 scripts/bake/combine.py에서 다시 굽지 않고 정한다
- 출력: <출력>/gallery.glb(위치·법선·원래 UV·라이트맵 UV), <출력>/groups/<묶음>.npy(조도/π, float32, 아래 줄부터)

블렌더를 파이썬 모듈로 쓴다(pip install bpy==5.3.0, Python 3.13).
"""
import json
import math
import os
import sys
import time

import bpy
import bmesh
import numpy as np
from bpy_extras import mesh_utils
from mathutils import Vector

src, out = sys.argv[1], sys.argv[2]
RES = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
SAMPLES = int(sys.argv[4]) if len(sys.argv) > 4 else 128
os.makedirs(os.path.join(out, 'groups'), exist_ok=True)


# ── 좌표: three.js(y-up) → 블렌더(z-up) ─────────────────────────
def bl(x, y, z):
    return Vector((x, -z, y))


def P(u, y, w):
    """갤러리 정면 좌표(u 오른쪽, y 위, w 바깥) → 세계(three.js의 Place({x:-5.3, z:11, nx:1, nz:0}))"""
    return bl(-5.3 + w, y, 11 - u)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.max_bounces = 6
sc.cycles.diffuse_bounces = 4
sc.cycles.glossy_bounces = 1
sc.cycles.transmission_bounces = 0
sc.cycles.use_denoising = False


# ── 재질 ─────────────────────────────────────────────────────
def diffuse(name, color, rough=1.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    return m


EMITTERS = {}  # 재질 → (묶음, 빛 색)


def emitter(name, color, group):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1)
    e.inputs['Strength'].default_value = 1.0
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(e.outputs[0], o.inputs[0])
    EMITTERS[m] = (group, e)
    return m


# 평균 반사율은 거리의 캔버스 재질에서 읽은 값(선형). 굽는 면 자신의 색은 라이트맵에 들어가지 않고(색 없는 확산광),
# 다른 면으로 되비치는 빛에만 쓰인다
MATS = {
    'concrete': diffuse('concrete', (0.453, 0.421, 0.372)),
    'wood': diffuse('wood', (0.244, 0.097, 0.034), 0.6),
    'ceiling': diffuse('ceiling', srgb('#5a4636')),
    'steel': diffuse('steel', (0.009, 0.009, 0.01), 0.42, 0.7),
    'bronze': diffuse('bronze', (0.392, 0.175, 0.048), 0.32, 1.0),
    'lamp': diffuse('lamp', (0.8, 0.8, 0.8)),  # 작은 등기구 몸통: 빛은 아래의 실제 등이 낸다
    # 거리에서는 빛을 받지 않고 제 색으로 보이는 면(MeshBasic) = 그 색만큼 스스로 빛나는 면
    'gallery': emitter('gallery', (0.373, 0.321, 0.252), 'interior'),
    'shelves': emitter('shelves', (0.447, 0.278, 0.136), 'interior'),
    'lobbySide': emitter('lobbySide', (0.226, 0.104, 0.043), 'interior'),
}
BAKE = ['concrete', 'wood', 'ceiling']
SKIP = {'glass', 'pool', 'wash', 'down'}  # 유리, 빛 무늬 판


# ── 메시: 같은 위치·법선·UV의 꼭짓점을 합쳐 면이 이어지게(라이트맵 섬이 면마다 갈라지지 않게) ──
def build(name, d, mat):
    pos, nrm, uv = d['pos'], d['nrm'], d['uv']
    n = len(pos) // 3
    key2i, verts, norms, uvs, tri = {}, [], [], [], []
    for i in range(n):
        k = tuple(round(v, 4) for v in pos[i * 3:i * 3 + 3]) + tuple(round(v, 3) for v in nrm[i * 3:i * 3 + 3]) + tuple(round(v, 4) for v in uv[i * 2:i * 2 + 2])
        j = key2i.get(k)
        if j is None:
            j = key2i[k] = len(verts)
            verts.append(bl(*pos[i * 3:i * 3 + 3]))
            norms.append(bl(*nrm[i * 3:i * 3 + 3]))
            uvs.append((uv[i * 2], 1 - uv[i * 2 + 1]))  # 내보낼 때 glTF가 v를 뒤집으므로 미리 뒤집어 둔다
        tri.append(j)
    faces = [tri[i:i + 3] for i in range(0, len(tri), 3)]
    faces = [f for f in faces if len(set(f)) == 3]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    uvl = me.uv_layers.new(name='UVMap')
    for loop in me.loops:
        uvl.data[loop.index].uv = uvs[loop.vertex_index]
    me.normals_split_custom_set_from_vertices(norms)
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    sc.collection.objects.link(ob)
    return ob


data = json.load(open(src))
targets = []
for d in data:
    kind = d['name'].split('/', 1)[1]
    if kind in SKIP:
        continue
    ob = build('gallery_' + kind, d, MATS[kind])
    if kind in BAKE:
        targets.append(ob)


# ── 둘레: 길바닥(젖은 돌), 가로등 기둥, 현수막 ─────────────────
def add_box(name, center, size, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = size
    ob.data.materials.append(mat)
    return ob


bpy.ops.mesh.primitive_plane_add(size=1, location=bl(-6, 0, 11))
ground = bpy.context.active_object
ground.name = 'ground'
ground.scale = (60, 60, 1)
ground.data.materials.append(diffuse('pavers', (0.142, 0.127, 0.120), 0.35))
LAMPS = [(-3.95, 24.2, 1), (3.3, 19.6, -1), (-3.95, 11.0, 1)]
for i, (x, z, arm) in enumerate(LAMPS):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.065, depth=5.2, location=bl(x, 2.6, z))
    bpy.context.active_object.data.materials.append(MATS['steel'])
    add_box(f'lamphead{i}', bl(x + arm * 0.95, 4.93, z), (0.62, 0.26, 0.11), MATS['steel'])
add_box('banner', P(-1.6, 9.25 - 2.1, 0.1), (0.02, 2.1, 4.2), diffuse('banner', (0.5, 0.45, 0.4)))
bpy.context.active_object.rotation_euler = (0, 0, 0)

# ── 빛 ───────────────────────────────────────────────────────
GROUPS = ['sky', 'street', 'down', 'wash', 'steps', 'interior']
LIGHTS = {g: [] for g in GROUPS}


def spot(group, at, target, cd, size, blend, color, radius=0.05):
    """three.js의 광도(cd)와 같게: 블렌더 점·스폿 전력 = 4π × 광도"""
    L = bpy.data.lights.new(f'{group}{len(LIGHTS[group])}', 'SPOT')
    L.energy = 4 * math.pi * cd
    L.spot_size = size
    L.spot_blend = blend
    L.color = color
    L.shadow_soft_size = radius
    ob = bpy.data.objects.new(L.name, L)
    ob.location = at
    ob.rotation_euler = (target - at).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(ob)
    LIGHTS[group].append(ob)


WARM, SOFT, AMBER = srgb('#ffc078'), srgb('#ffd9a8'), srgb('#ffa85a')
# 가로등(three.js의 그림자 등과 같은 값): 120cd, 반각 1.05, 반그림자 0.6
for x, z, arm in LAMPS:
    hx = x + arm * 0.95
    spot('street', bl(hx, 4.86, z), bl(hx, 0, z), 120, 2.1, 0.6, srgb('#ffd9a6'), 0.12)
# 처마 밑 다운라이트 일곱
for u in [-7.5, -5, -2.5, 0, 2.5, 5, 7.5]:
    spot('down', P(u, 3.98, -0.5), P(u, 0, -0.5), 40, 0.8, 0.45, SOFT, 0.04)
# 위층 벽을 올려 비추는 업라이트 여섯(벽에서 0.35m, 처마 바로 위부터 빛이 닿게), 1층 양 끝 기둥 업라이트 둘, 현수막 그림 조명 둘
for u in [-7.6, -4.4, -1.2, 2.0, 5.2, 8.0]:
    spot('wash', P(u, 4.34, 0.3), P(u, 10.2, 0.0), 45, 1.1, 0.4, WARM, 0.03)
for u in [-8.4, 8.4]:
    spot('wash', P(u, 0.5, 0.45), P(u, 4.3, 0.0), 80, 0.6, 0.7, WARM, 0.03)
for s in [-1, 1]:
    spot('wash', P(-1.6 + s * 0.6, 9.55, 0.48), P(-1.6 + s * 0.6, 6.5, 0.1), 50, 1.2, 0.6, SOFT, 0.03)
# 계단 디딤판 앞의 띠 조명 둘: 아래·바깥으로 비추는 가늘고 긴 면광원
for y, w in [(0.265, 0.575), (0.115, 1.015)]:
    A = bpy.data.lights.new(f'steps{len(LIGHTS["steps"])}', 'AREA')
    A.shape = 'RECTANGLE'
    A.size, A.size_y = 18.0, 0.03
    A.energy = 60
    A.color = AMBER
    ob = bpy.data.objects.new(A.name, A)
    at = P(0, y, w)
    ob.location = at
    # 긴 변(로컬 x)은 정면을 따라, 빛(로컬 -z)은 아래와 바깥 사이로
    along = (P(1, y, w) - at).normalized()
    aim = (P(0, y - 1.0, w + 0.45) - at).normalized()
    zaxis = -aim
    yaxis = zaxis.cross(along).normalized()
    from mathutils import Matrix
    ob.matrix_world = Matrix.Translation(at) @ Matrix((along, yaxis, zaxis)).transposed().to_4x4()
    sc.collection.objects.link(ob)
    LIGHTS['steps'].append(ob)
# 실내등(three.js와 같은 30cd)
L = bpy.data.lights.new('interior0', 'POINT')
L.energy = 4 * math.pi * 30
L.color = SOFT
L.shadow_soft_size = 0.2
ob = bpy.data.objects.new('interior0', L)
ob.location = P(0, 3.2, -3.2)
sc.collection.objects.link(ob)
LIGHTS['interior'].append(ob)
# 달: three.js의 방향광(0.35, #9db0ff)과 같은 조도
S = bpy.data.lights.new('moon', 'SUN')
S.energy = 0.35
S.color = srgb('#9db0ff')
S.angle = 0.01
ob = bpy.data.objects.new('moon', S)
ob.rotation_euler = (bl(0, 0, 0) - bl(-40, 70, 30)).to_track_quat('-Z', 'Y').to_euler()
sc.collection.objects.link(ob)
LIGHTS['sky'].append(ob)
# 하늘: 남빛(three.js 반구광의 하늘색 × 1.5와 환경 반사의 몫을 휘도로)
world = bpy.data.worlds.new('night')
world.use_nodes = True
sc.world = world
bg = world.node_tree.nodes['Background']
SKY = (0.05, 0.05, 0.095)
bg.inputs['Color'].default_value = (*SKY, 1)


# ── 라이트맵 UV: 굽는 세 메시를 한 장에 펼친다 ───────────────────
for ob in targets:
    ob.data.uv_layers.new(name='Lightmap')
    ob.data.uv_layers.active_index = 1
bpy.ops.object.select_all(action='DESELECT')
for ob in targets:
    ob.select_set(True)
bpy.context.view_layer.objects.active = targets[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')


def weight(ob, poly):
    """보이지 않는 면은 라이트맵 해상도를 낮춘다: 지붕 위, 땅에 닿은 밑면, 뒷면, 위층 상자의 가려진 앞면·밑면"""
    n, c = poly.normal, poly.center  # 블렌더 좌표(z 위). 갤러리 정면은 +x(세계 x = -5.3)
    if n.z > 0.9 and c.z > 9.9:
        return 0.25
    if n.z < -0.9 and c.z < 0.05:
        return 0.03
    if n.z < -0.9 and c.z > 4.25 and c.x < -6.4:
        return 0.03
    if n.x < -0.9 and c.x < -19.0:
        return 0.3
    if n.x > 0.9 and -6.25 < c.x < -6.15 and c.z > 4.3:
        return 0.03
    return 1.0


for ob in targets:
    me = ob.data
    uvl = me.uv_layers['Lightmap']
    for island in mesh_utils.mesh_linked_uv_islands(me):
        k = min(weight(ob, me.polygons[i]) for i in island)
        if k >= 1:
            continue
        loops = [li for i in island for li in me.polygons[i].loop_indices]
        cen = sum((uvl.data[li].uv for li in loops), Vector((0, 0))) / len(loops)
        for li in loops:
            uvl.data[li].uv = cen + (uvl.data[li].uv - cen) * k
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=8 / RES)
bpy.ops.object.mode_set(mode='OBJECT')
for ob in targets:
    ob.data.uv_layers.active_index = 1  # 굽기는 활성 UV(라이트맵)로

# ── 굽기 ─────────────────────────────────────────────────────
img = bpy.data.images.new('lightmap', RES, RES, float_buffer=True, alpha=False)
for ob in targets:
    ob.active_material.use_nodes = True
    nt = ob.active_material.node_tree
    n = nt.nodes.new('ShaderNodeTexImage')
    n.image = img
    nt.nodes.active = n
bk = sc.render.bake
bk.use_pass_color = False
bk.use_pass_direct = True
bk.use_pass_indirect = True
bk.margin = 8
bk.margin_type = 'EXTEND'
bk.use_clear = True


def set_group(g):
    for gg, obs in LIGHTS.items():
        for ob in obs:
            ob.hide_render = gg != g
    for grp, node in EMITTERS.values():
        node.inputs['Strength'].default_value = 1.0 if grp == g else 0.0
    bg.inputs['Strength'].default_value = 1.0 if g == 'sky' else 0.0


report = {'res': RES, 'samples': SAMPLES, 'groups': {}}
for g in GROUPS:
    set_group(g)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in targets:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    t = time.time()
    bpy.ops.object.bake(type='DIFFUSE')
    px = np.array(img.pixels[:], dtype=np.float32).reshape(RES, RES, 4)[:, :, :3]
    np.save(os.path.join(out, 'groups', g + '.npy'), px)
    report['groups'][g] = {'seconds': round(time.time() - t, 1), 'mean': float(px.mean()), 'p99': float(np.percentile(px, 99))}
    print('baked', g, report['groups'][g], flush=True)

# ── 내보내기: 굽는 세 메시(원래 UV + 라이트맵 UV) ─────────────────
for ob in targets:
    ob.data.uv_layers.active_index = 0
    ob.active_material = None
    ob.data.materials.clear()
bpy.ops.object.select_all(action='DESELECT')
for ob in targets:
    ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'gallery.glb'), use_selection=True, export_format='GLB', export_materials='NONE', export_texcoords=True, export_normals=True, export_yup=True)
json.dump(report, open(os.path.join(out, 'bake-report.json'), 'w'), indent=1)
print('done', json.dumps(report))
