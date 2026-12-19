"""Bake the Blender keyrings for the mobile viewer in src/street/dots-viewer.ts."""
import gzip
import math
import struct

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def contact_shadows(vertices, triangles):
    # Bake soft contact shadows into the vertices. The acrylic doesn't occlude.
    tree = BVHTree.FromPolygons([p for p, *_ in vertices], triangles, all_triangles=True)
    rays = []
    for i in range(72):
        z = (i + .5) / 36 - 1
        r = math.sqrt(1 - z*z)
        a = i * 2.39996323
        rays.append(Vector((math.cos(a)*r, math.sin(a)*r, z)))
    for p, n, _, _, clear in vertices:
        shade = 0
        if not clear:
            start = p + n * .003
            for ray in rays:
                weight = n.dot(ray)
                if weight > 0:
                    d = tree.ray_cast(start, ray, .38)[3]
                    if d is not None:
                        shade += weight * (1 - d / .38)
        yield max(.23, 1 - shade / 18)


def export_mesh(folder, name, objects, travel=None):
    # Evaluate the same bevels, curves and subdivision as the still render.
    graph = bpy.context.evaluated_depsgraph_get()
    vertices, opaque, acrylic, occluders = [], [], [], []
    weights = bytearray()
    for obj in sorted(objects, key=lambda o: o.name):
        if obj.type not in ('MESH', 'CURVE'):
            continue
        props = obj.active_material.node_tree.nodes['Principled BSDF'].inputs
        color = tuple(round(math.sqrt(c)*255) for c in props['Base Color'].default_value[:3])
        finish = tuple(round(props[k].default_value*255) for k in ('Roughness', 'Metallic'))
        clear = props['Transmission Weight'].default_value > 0
        evaluated = obj.evaluated_get(graph)
        mesh = evaluated.to_mesh()
        mesh.transform(evaluated.matrix_world)
        mesh.calc_loop_triangles()
        normals = mesh.corner_normals
        # Preserve sharp edges where adjacent triangles have split normals.
        seen = {}
        for triangle in mesh.loop_triangles:
            indices = []
            for corner in triangle.loops:
                index = mesh.loops[corner].vertex_index
                n = normals[corner].vector
                key = (index, n.to_tuple(3))
                if key not in seen:
                    seen[key] = len(vertices)
                    point = mesh.vertices[index].co.copy()
                    vertices.append((point, n.copy(), color, finish, clear))
                    if travel:
                        weights.append(round(255 * travel(obj, point)))
                indices.append(seen[key])
            (acrylic if clear else opaque).append(indices)
            if not clear and obj.active_material.name != 'Pad print':
                occluders.append(indices)
        evaluated.to_mesh_clear()

    # Little-endian header, then contiguous GPU attribute arrays and uint16 indices.
    # Z-up in Blender becomes Y-up around the centre of the keyring.
    assert len(vertices) < 65536
    magic = b'DOT2' if travel else b'DOT1'
    data = bytearray(struct.pack('<4sIII', magic, len(vertices), len(opaque)*3, len(acrylic)*3))
    for p, *_ in vertices:
        data.extend(struct.pack('<3h', round(p.x*10000), round((p.z-1.78)*10000), round(-p.y*10000)))
    for _, n, *_ in vertices:
        data.extend(struct.pack('<3b', round(n.x*127), round(n.z*127), round(-n.y*127)))
    for _, _, rgb, *_ in vertices:
        data.extend(rgb)
    for row, light in zip(vertices, contact_shadows(vertices, occluders)):
        data.extend((*row[3], round(light*255)))
    data.extend(weights)
    if len(data) % 2:
        data.append(0)
    for tri in opaque + acrylic:
        data.extend(struct.pack('<3H', *tri))
    packed = gzip.compress(data, mtime=0)
    (folder / (name + '.mesh')).write_bytes(packed)
    print(name, len(vertices), 'vertices', len(opaque)+len(acrylic), 'triangles', len(packed), 'bytes')
