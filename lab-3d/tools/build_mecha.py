"""Builds the mecha and exports it to public/mecha.glb.

Run: blender -b --factory-startup -P lab-3d/tools/build_mecha.py

Units are metres, Z is up and the mecha faces -Y (which becomes +Z in three.js).
Every group is its own node with its origin on the joint, so later stages can animate the head and
arms, and lift the armour plates off the body.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

OUTPUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'mecha.glb')
BEVEL = 0.004
MATERIALS = {'armor': 0.55, 'frame': 0.16, 'visor': 0.04, 'socket': 0.3}

# group -> origin of the node (x is given for the +x side)
PIVOTS = {
    'body': (0, 0, 0),
    'head': (0, 0, 1.74),
    'arm': (0.33, 0, 1.58),
    'plate_shoulder': (0.33, 0, 1.58),
    'plate_forearm': (0.445, -0.02, 1.1),
    'plate_chest': (0.15, -0.15, 1.53),
    'core_socket': (0, -0.17, 1.5),
}

pieces = {}  # (group, side) -> [(verts, faces, material)]


def add(group, material, shape, mirror=False):
    """Adds a shape to a group. With mirror, also adds its reflection to the opposite side."""
    verts, faces = shape
    paired = group not in ('body', 'head', 'core_socket')
    pieces.setdefault((group, 'L' if paired else ''), []).append((verts, faces, material))
    if mirror:
        flipped = [Vector((-v.x, v.y, v.z)) for v in verts]
        pieces.setdefault((group, 'R' if paired else ''), []).append((flipped, faces, material))


def loft(bottom, top, sections, forward=(0, -1, 0)):
    """Closed hull through eight-sided sections: (t, half width, front, back[, chamfer 0..1])."""
    bottom, top, forward = Vector(bottom), Vector(top), Vector(forward)
    axis = (top - bottom).normalized()
    front = (forward - axis * forward.dot(axis)).normalized()
    side = axis.cross(front)
    verts, faces = [], []
    for section in sections:
        t, half, ahead, behind = section[:4]
        chamfer = section[4] if len(section) > 4 else 0.4
        centre = bottom.lerp(top, t)
        cut = chamfer * half
        cut_front, cut_back = min(cut, ahead * 0.8), min(cut, behind * 0.8)
        for a, b in (
            (half, ahead - cut_front), (half - cut, ahead), (cut - half, ahead), (-half, ahead - cut_front),
            (-half, cut_back - behind), (cut - half, -behind), (half - cut, -behind), (half, cut_back - behind),
        ):
            verts.append(centre + side * a + front * b)
    for ring in range(len(sections) - 1):
        for i in range(8):
            j = (i + 1) % 8
            faces.append((ring * 8 + i, ring * 8 + j, ring * 8 + 8 + j, ring * 8 + 8 + i))
    faces.append(tuple(range(8)))
    faces.append(tuple(range(len(verts) - 8, len(verts))))
    return verts, faces


def plate(origin, normal, up, outline, thickness, taper=0.9):
    """Flat outline (x to the side, y up) pushed out along the normal, slightly smaller at the front."""
    origin, normal = Vector(origin), Vector(normal).normalized()
    up = Vector(up)
    up = (up - normal * up.dot(normal)).normalized()
    side = up.cross(normal)
    n = len(outline)
    cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    verts = [origin + side * x + up * y for x, y in outline]
    verts += [
        origin + normal * thickness + side * (cx + (x - cx) * taper) + up * (cy + (y - cy) * taper)
        for x, y in outline
    ]
    faces = [tuple(range(n)), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return verts, faces


def lathe(centre, axis, profile, segments=12):
    """Turns (radius, offset along axis) points around an axis. The profile must be closed by radius 0."""
    centre, axis = Vector(centre), Vector(axis).normalized()
    helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((0, 1, 0))
    a = axis.cross(helper).normalized()
    b = axis.cross(a)
    verts, faces = [], []
    for radius, offset in profile:
        for i in range(segments):
            angle = 2 * math.pi * (i + 0.5) / segments
            verts.append(centre + axis * offset + (a * math.cos(angle) + b * math.sin(angle)) * radius)
    for ring in range(len(profile) - 1):
        for i in range(segments):
            j = (i + 1) % segments
            faces.append((ring * segments + i, ring * segments + j, (ring + 1) * segments + j, (ring + 1) * segments + i))
    faces.append(tuple(range(segments)))
    faces.append(tuple(range(len(verts) - segments, len(verts))))
    return verts, faces


def disc(centre, axis, radius, depth, segments=12):
    return lathe(centre, axis, [(radius, -depth / 2), (radius, depth / 2)], segments)


def box(centre, size, angles=(0, 0, 0)):
    turn = Matrix.Rotation(angles[2], 3, 'Z') @ Matrix.Rotation(angles[1], 3, 'Y') @ Matrix.Rotation(angles[0], 3, 'X')
    x, y, z = (s / 2 for s in size)
    corners = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    verts = [Vector(centre) + turn @ Vector(c) for c in corners]
    return verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


X_AXIS, Y_AXIS, Z_AXIS = (1, 0, 0), (0, 1, 0), (0, 0, 1)


def build_legs():
    ankle, knee, hip = (0.235, 0.01, 0.13), (0.195, -0.015, 0.56), (0.135, 0, 0.97)
    # Foot: lofted from heel to toe, so "front" of each section is the top of the foot
    add('body', 'frame', loft((0.235, 0.12, 0.03), (0.25, -0.2, 0.03), [
        (0, 0.05, 0.06, 0.03), (0.35, 0.062, 0.1, 0.03), (0.8, 0.07, 0.05, 0.03), (1, 0.06, 0.03, 0.03),
    ], Z_AXIS), True)
    add('body', 'armor', loft((0.24, 0.0, 0.05), (0.255, -0.23, 0.035), [
        (0, 0.06, 0.1, 0.02), (0.45, 0.078, 0.065, 0.03), (0.85, 0.076, 0.035, 0.03), (1, 0.055, 0.015, 0.025),
    ], Z_AXIS), True)
    add('body', 'armor', loft((0.235, 0.14, 0.035), (0.235, 0.05, 0.05), [
        (0, 0.045, 0.06, 0.03), (1, 0.06, 0.08, 0.03),
    ], Z_AXIS), True)
    add('body', 'frame', disc(ankle, X_AXIS, 0.045, 0.12), True)

    # Shin: narrow frame, front-heavy guard, calf block
    add('body', 'frame', loft(ankle, knee, [(0, 0.045, 0.045, 0.045), (1, 0.055, 0.055, 0.055)]), True)
    add('body', 'armor', loft(ankle, knee, [
        (0.1, 0.06, 0.066, 0.02), (0.35, 0.074, 0.09, 0.025), (0.78, 0.082, 0.102, 0.025), (0.92, 0.062, 0.09, 0.02),
    ]), True)
    add('body', 'armor', loft((0.228, 0.05, 0.2), (0.2, 0.05, 0.52), [
        (0, 0.045, 0.02, 0.03), (0.6, 0.068, 0.03, 0.06), (1, 0.055, 0.03, 0.04),
    ]), True)
    # Knee
    add('body', 'frame', disc(knee, X_AXIS, 0.058, 0.15), True)
    add('body', 'armor', loft((0.2, -0.065, 0.485), (0.19, -0.055, 0.655), [
        (0, 0.03, 0.035, 0.02), (0.45, 0.056, 0.05, 0.02), (1, 0.034, 0.02, 0.02),
    ]), True)

    # Thigh
    add('body', 'frame', loft(knee, hip, [(0, 0.06, 0.06, 0.06), (0.6, 0.075, 0.08, 0.08), (1, 0.07, 0.075, 0.075)]), True)
    add('body', 'armor', loft((0.2, -0.02, 0.64), (0.155, -0.01, 0.94), [
        (0, 0.066, 0.075, 0.06), (0.25, 0.082, 0.098, 0.075), (0.75, 0.092, 0.108, 0.09), (1, 0.072, 0.085, 0.07),
    ]), True)
    add('body', 'armor', plate((0.265, 0.0, 0.79), (1, 0, 0.12), Z_AXIS, [
        (-0.05, -0.11), (0.03, -0.13), (0.065, -0.05), (0.06, 0.09), (0.02, 0.13), (-0.055, 0.1),
    ], 0.03), True)
    add('body', 'frame', disc(hip, X_AXIS, 0.078, 0.16), True)


def build_torso():
    # Pelvis, belt and hanging skirt plates
    add('body', 'frame', loft((0, 0, 0.9), (0, 0, 1.12), [
        (0, 0.055, 0.06, 0.07), (0.4, 0.1, 0.09, 0.1), (1, 0.145, 0.1, 0.1),
    ]))
    add('body', 'armor', loft((0, -0.04, 0.87), (0, -0.05, 1.08), [
        (0, 0.03, 0.05, 0.03), (0.5, 0.05, 0.075, 0.03), (1, 0.07, 0.07, 0.03),
    ]))
    add('body', 'armor', loft((0, 0, 1.075), (0, 0, 1.135), [
        (0, 0.165, 0.118, 0.115), (0.5, 0.176, 0.128, 0.122), (1, 0.165, 0.118, 0.115),
    ]))
    add('body', 'frame', loft((0, -0.12, 1.08), (0, -0.12, 1.13), [(0, 0.035, 0.022, 0.02), (1, 0.035, 0.022, 0.02)]))
    add('body', 'armor', plate((0.125, -0.112, 1.075), (0.22, -1, 0.22), Z_AXIS, [
        (-0.05, 0), (-0.045, -0.12), (-0.01, -0.17), (0.05, -0.13), (0.06, 0),
    ], 0.028), True)
    add('body', 'armor', plate((0.172, 0.0, 1.08), (1, 0, 0.35), Z_AXIS, [
        (-0.075, 0), (-0.065, -0.13), (0, -0.17), (0.065, -0.13), (0.075, 0),
    ], 0.028), True)

    # Abdomen: three bands over a dark core
    add('body', 'frame', loft((0, 0, 1.1), (0, 0, 1.36), [(0, 0.12, 0.092, 0.095), (1, 0.135, 0.105, 0.105)]))
    for z, half in ((1.145, 0.056), (1.207, 0.06), (1.269, 0.065)):
        add('body', 'armor', plate((0.066, -0.092, z + 0.026), (0.28, -1, 0), Z_AXIS, [
            (-0.056, -0.024), (half - 0.012, -0.024), (half, 0), (half - 0.008, 0.026), (-0.056, 0.026),
        ], 0.03), True)
    add('body', 'armor', plate((0.135, 0.01, 1.23), (1, -0.15, 0), Z_AXIS, [
        (-0.07, -0.07), (0.05, -0.085), (0.07, 0.05), (0.03, 0.09), (-0.075, 0.08),
    ], 0.022), True)

    # Rib cage, wide at the shoulders
    add('body', 'frame', loft((0, 0, 1.31), (0, 0, 1.71), [
        (0, 0.14, 0.108, 0.11), (0.3, 0.205, 0.138, 0.135), (0.68, 0.25, 0.142, 0.145), (1, 0.16, 0.08, 0.1),
    ]))
    add('body', 'armor', loft((0, 0, 1.325), (0, 0, 1.43), [
        (0, 0.146, 0.128, 0.115), (0.55, 0.2, 0.158, 0.135), (1, 0.225, 0.152, 0.142),
    ]))
    # Collar and trapezius
    add('body', 'armor', loft((0.05, 0.0, 1.7), (0.215, 0.0, 1.675), [
        (0, 0.085, 0.05, 0.02), (0.6, 0.092, 0.04, 0.03), (1, 0.075, 0.018, 0.03),
    ], Z_AXIS), True)
    add('body', 'armor', plate((0.05, -0.1, 1.675), (0.35, -1, 0.7), Z_AXIS, [
        (-0.04, -0.02), (0.05, -0.02), (0.075, 0.035), (0.0, 0.06), (-0.03, 0.05),
    ], 0.03), True)
    add('body', 'frame', lathe((0, 0.005, 1.68), Z_AXIS, [(0.062, 0), (0.05, 0.04), (0.05, 0.11)], 10))

    # Chest plates leave a round gap in the middle for the energy core
    add('plate_chest', 'armor', plate((0, -0.13, 1.53), (0.26, -1, 0.06), Z_AXIS, [
        (0.062, -0.075), (0.09, -0.105), (0.2, -0.1), (0.265, -0.03), (0.27, 0.085), (0.205, 0.14),
        (0.045, 0.14), (0.035, 0.085), (0.082, 0.045), (0.095, 0.0),
    ], 0.062, 0.92), True)
    add('plate_chest', 'armor', plate((0.165, -0.232, 1.565), (0.26, -1, 0.06), Z_AXIS, [
        (-0.045, -0.055), (0.05, -0.05), (0.075, 0.01), (0.05, 0.055), (-0.035, 0.05),
    ], 0.016, 0.88), True)

    # Socket the visitor drops the energy core into (Tahap 5)
    add('core_socket', 'socket', lathe((0, -0.115, 1.5), (0, -1, 0), [
        (0.075, 0), (0.078, 0.05), (0.068, 0.066), (0.052, 0.066), (0.046, 0.03),
    ], 16))

    # Backpack: thrusters below, two swept fins that frame the head
    add('body', 'frame', loft((0, 0.17, 1.32), (0, 0.17, 1.7), [
        (0, 0.1, 0.06, 0.05), (0.4, 0.145, 0.06, 0.085), (1, 0.11, 0.06, 0.05),
    ]))
    add('body', 'armor', lathe((0.105, 0.225, 1.42), (0.25, 0.3, -1), [
        (0.045, -0.05), (0.052, 0.03), (0.068, 0.12), (0.055, 0.12), (0.04, 0.06),
    ], 10), True)
    add('body', 'armor', plate((0.13, 0.2, 1.6), (0.25, 1, 0.1), (0.42, 0, 1), [
        (0.045, -0.12), (0.06, 0.12), (0.0, 0.44), (-0.03, 0.41), (-0.05, 0.1), (-0.04, -0.1),
    ], 0.028, 0.86), True)


def build_head():
    base = 1.785
    add('head', 'armor', loft((0, 0.005, base), (0, 0.005, base + 0.255), [
        (0, 0.055, 0.06, 0.06), (0.22, 0.082, 0.082, 0.098), (0.55, 0.096, 0.094, 0.118),
        (0.8, 0.084, 0.082, 0.108), (1, 0.042, 0.035, 0.062),
    ]))
    # Closed face: jaw guard, cheeks and one visor band, no human features
    add('head', 'armor', loft((0, -0.055, base - 0.012), (0, -0.06, base + 0.088), [
        (0, 0.03, 0.04, 0.03), (0.4, 0.046, 0.056, 0.03), (1, 0.052, 0.046, 0.03),
    ]))
    add('head', 'armor', plate((0.052, -0.075, base + 0.055), (0.75, -1, -0.1), Z_AXIS, [
        (-0.02, -0.045), (0.03, -0.015), (0.045, 0.045), (-0.02, 0.035),
    ], 0.026), True)
    add('head', 'visor', loft((0, -0.03, base + 0.092), (0, -0.03, base + 0.142), [
        (0, 0.078, 0.076, 0.02, 0.5), (0.5, 0.088, 0.082, 0.02, 0.5), (1, 0.088, 0.074, 0.02, 0.5),
    ]))
    add('head', 'armor', loft((0, -0.03, base + 0.14), (0, -0.02, base + 0.19), [
        (0, 0.093, 0.092, 0.03, 0.55), (0.45, 0.092, 0.086, 0.03, 0.55), (1, 0.076, 0.058, 0.03, 0.55),
    ]))
    # Low centre ridge running over the crown
    add('head', 'armor', loft((0, -0.112, base + 0.168), (0, 0.1, base + 0.225), [
        (0, 0.009, 0.012, 0.02), (0.45, 0.014, 0.062, 0.02), (1, 0.01, 0.02, 0.03),
    ], Z_AXIS))
    # Ear units with short swept blades
    add('head', 'frame', disc((0.098, 0.015, base + 0.115), X_AXIS, 0.036, 0.034, 10), True)
    add('head', 'armor', plate((0.108, 0.02, base + 0.12), (1, 0, 0.1), (0, 0.45, 1), [
        (-0.018, -0.045), (0.018, -0.045), (0.022, 0.03), (0.006, 0.135), (-0.012, 0.04),
    ], 0.014, 0.85), True)


def build_arms():
    shoulder, elbow, wrist = (0.355, 0, 1.56), (0.425, 0.01, 1.25), (0.462, -0.045, 0.97)
    add('arm', 'frame', disc((0.3, 0, 1.585), X_AXIS, 0.068, 0.14), True)
    add('arm', 'frame', loft(elbow, shoulder, [(0, 0.045, 0.045, 0.045), (1, 0.055, 0.06, 0.06)]), True)
    add('arm', 'armor', loft(elbow, shoulder, [
        (0.2, 0.052, 0.054, 0.054), (0.45, 0.064, 0.07, 0.068), (0.85, 0.064, 0.07, 0.068),
    ]), True)
    add('arm', 'frame', disc(elbow, X_AXIS, 0.05, 0.118), True)
    add('arm', 'frame', loft(wrist, elbow, [(0, 0.034, 0.036, 0.036), (1, 0.045, 0.045, 0.045)]), True)

    # Fist: palm block, four curled fingers, thumb across the front
    add('arm', 'frame', loft((0.47, -0.066, 0.845), wrist, [
        (0, 0.036, 0.06, 0.058), (0.6, 0.042, 0.062, 0.056), (1, 0.034, 0.038, 0.038),
    ]), True)
    add('arm', 'armor', plate((0.506, -0.064, 0.895), (1, 0, 0.1), Z_AXIS, [
        (-0.048, -0.048), (0.048, -0.048), (0.04, 0.044), (-0.04, 0.044),
    ], 0.018), True)
    for i in range(4):
        y = -0.066 + (i - 1.5) * 0.032
        add('arm', 'frame', box((0.478, y, 0.83), (0.05, 0.028, 0.058), (0, -0.2, 0)), True)
        add('arm', 'frame', box((0.44, y, 0.822), (0.042, 0.027, 0.05), (0, 0.25, 0)), True)
    add('arm', 'frame', box((0.432, -0.126, 0.872), (0.038, 0.034, 0.076), (0.35, 0.2, 0)), True)

    # Detachable armour: layered shoulder pad and forearm guard
    add('plate_shoulder', 'armor', loft((0.425, 0, 1.45), (0.34, 0, 1.765), [
        (0, 0.045, 0.09, 0.09), (0.3, 0.084, 0.13, 0.126), (0.72, 0.104, 0.14, 0.136), (1, 0.056, 0.09, 0.09),
    ]), True)
    add('plate_shoulder', 'armor', plate((0.476, 0, 1.61), (1, 0, 0.27), Z_AXIS, [
        (-0.085, -0.12), (0, -0.165), (0.085, -0.12), (0.1, 0.03), (0.06, 0.105), (-0.06, 0.105), (-0.1, 0.03),
    ], 0.034, 0.86), True)
    add('plate_forearm', 'armor', loft(wrist, elbow, [
        (0.06, 0.046, 0.05, 0.046), (0.3, 0.06, 0.068, 0.06), (0.72, 0.07, 0.078, 0.07), (0.88, 0.056, 0.062, 0.06),
    ]), True)
    add('plate_forearm', 'armor', plate((0.502, -0.022, 1.12), (1, 0, 0.13), (0.1, 0.18, 1), [
        (-0.034, -0.12), (0.022, -0.13), (0.046, 0.02), (0.02, 0.17), (-0.03, 0.09),
    ], 0.026, 0.85), True)


def create_objects():
    materials = {}
    for name, value in MATERIALS.items():
        material = bpy.data.materials.new(name)
        material.diffuse_color = (value, value, value, 1)
        materials[name] = material

    total = 0
    for (group, side), shapes in pieces.items():
        x, y, z = PIVOTS[group]
        pivot = Vector((-x if side == 'R' else x, y, z))
        used = sorted({material for _, _, material in shapes})
        mesh = bpy.data.meshes.new(group)
        bm = bmesh.new()
        for verts, faces, material in shapes:
            created = [bm.verts.new(v - pivot) for v in verts]
            for face in faces:
                bm.faces.new([created[i] for i in face]).material_index = used.index(material)
        # Each piece is a closed shell, so this points every face outwards
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for face in bm.faces:
            face.smooth = True
        bm.to_mesh(mesh)
        bm.free()
        for name in used:
            mesh.materials.append(materials[name])

        obj = bpy.data.objects.new(f'{group}_{side}' if side else group, mesh)
        obj.location = pivot
        bpy.context.scene.collection.objects.link(obj)
        bevel = obj.modifiers.new('bevel', 'BEVEL')
        bevel.width = BEVEL
        bevel.segments = 1
        bevel.limit_method = 'ANGLE'
        bevel.angle_limit = math.radians(20)
        bevel.harden_normals = True
        evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        evaluated.calc_loop_triangles()
        total += len(evaluated.loop_triangles)
    print(f'[mecha] {len(pieces)} nodes, {total} triangles')


for item in list(bpy.data.objects):
    bpy.data.objects.remove(item)
build_legs()
build_torso()
build_head()
build_arms()
create_objects()
bpy.ops.export_scene.gltf(
    filepath=OUTPUT,
    export_format='GLB',
    export_apply=True,
    export_texcoords=False,
    export_animations=False,
)
print(f'[mecha] {os.path.getsize(OUTPUT) / 1024:.0f} KB')
