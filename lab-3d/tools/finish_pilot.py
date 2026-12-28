"""Bakes ambient occlusion and worn edges into the pilot's vertices and writes public/pilot.glb.

blender -b --factory-startup -P lab-3d/tools/finish_pilot.py
Reads lab-3d/preview/pilot.blend, written by build_pilot.py --save.
"""
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_pilot import ANKLE, ELBOW, HIP, KNEE, SHOULDER, WRIST, arm_field, torso_field  # noqa: E402
from glb import read_mesh, write_glb  # noqa: E402

NECK = (0, 1.545, -0.010)  # turning point of the head, in glTF axes


# Order as in src/world/rig.ts. Arms and legs: left first (x > 0), then right
HIPS, SPINE, CHEST, UPPER_ARM, FOREARM, HAND, THIGH, SHIN, FOOT = 0, 1, 2, 3, 4, 5, 9, 10, 11
# Armour is stiff, so each piece hangs on one bone, or on two where it bridges a joint
STIFF = {
    'under_chest': CHEST, 'flank': ((SPINE, 0.5), (CHEST, 0.5)), 'belt': HIPS, 'collar': CHEST, 'throat': CHEST, 'clamp': CHEST, 'spine': None, 'blade': CHEST,
    'abdominals': None, 'biceps': UPPER_ARM, 'elbow': ((UPPER_ARM, 0.4), (FOREARM, 0.6)), 'cuff': FOREARM, 'glove': None, 'knuckles': HAND,
    'thigh_outer': THIGH, 'thigh_inner': THIGH, 'knee': ((THIGH, 0.5), (SHIN, 0.5)), 'shin': SHIN, 'calf': SHIN, 'boot': FOOT, 'boot_upper': None, 'suit': None,
}


class Points:
    """Lets the shapes of build_pilot.py be measured at loose points instead of a grid."""

    def __init__(self, p):
        self.X, self.Y, self.Z = (p[None, None, :, i] for i in range(3))
        self.zs = p[:, 2]


def ease(value, low, high):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def bend(p, above, joint, below, reach):
    """0 above a joint, 1 below it, easing over `reach` metres along the limb."""
    a, j, b = (np.asarray(v, np.float32) for v in (above, joint, below))
    way = (j - a) / np.linalg.norm(j - a) + (b - j) / np.linalg.norm(b - j)
    along = (p - j) @ (way / np.linalg.norm(way))
    return ease(along, -reach, reach)


def rig(name, corners):
    """Bone numbers and weights, four each, for (n, 3, 3) corners in glTF axes."""
    p = corners.reshape(-1, 3)
    p = np.stack([p[:, 0], -p[:, 2], p[:, 1]], axis=1).astype(np.float32)  # back to Blender's axes
    own = np.zeros((len(p), 15), np.float32)
    left, folded = p[:, 0] > 0, p * np.array([1, 1, 1], np.float32)
    folded[:, 0] = np.abs(folded[:, 0])
    fixed = STIFF[name.removesuffix('_L').removesuffix('_R')]

    def put(bone, amount):
        for right in (False, True):
            here = left != right
            own[here, bone + (3 if right and bone >= UPPER_ARM else 0)] += np.broadcast_to(amount, len(p))[here]

    if fixed is not None:
        for bone, amount in ((fixed, 1.0),) if isinstance(fixed, int) else fixed:
            put(bone, amount)
    else:
        z = folded[:, 2]
        place = Points(folded)
        torso, arm = torso_field(place).ravel(), arm_field(place).ravel()
        on_arm = ease(torso - arm, -0.030, 0.034) * ease(z, 0.70, 0.75) * ease(folded[:, 0], 0.115, 0.175)
        if name.startswith('glove'):
            on_arm = np.ones(len(p), np.float32)
        lower, hand = bend(folded, SHOULDER, ELBOW, WRIST, 0.040), bend(folded, ELBOW, WRIST, (0.31, -0.03, 0.83), 0.018)
        put(UPPER_ARM, on_arm * (1 - lower))
        put(FOREARM, on_arm * lower * (1 - hand))
        put(HAND, on_arm * lower * hand)
        rest = 1 - on_arm
        leg = ease(0.955 - z + 0.25 * (folded[:, 0] - 0.08), 0.0, 0.125) * ease(folded[:, 0], -0.02, 0.03)
        shin, foot = bend(folded, HIP, KNEE, ANKLE, 0.050), bend(folded, KNEE, (0.19, 0.025, 0.130), (0.19, 0.025, 0.0), 0.022)
        put(THIGH, rest * leg * (1 - shin))
        put(SHIN, rest * leg * shin * (1 - foot))
        put(FOOT, rest * leg * shin * foot)
        spine, chest = ease(z, 1.015, 1.115), ease(z, 1.150, 1.290)
        put(HIPS, rest * (1 - leg) * (1 - spine))
        put(SPINE, rest * (1 - leg) * spine * (1 - chest))
        put(CHEST, rest * (1 - leg) * spine * chest)
    bones = np.argsort(-own, axis=1)[:, :4]
    weights = np.take_along_axis(own, bones, axis=1)
    # Sixteenths are plenty for a bend and compress far better
    weights = np.round(weights / weights.sum(1, keepdims=True) * 15) / 15
    weights[:, 0] = 1 - weights[:, 1:].sum(1)
    bones[weights < 0.004] = 0
    return bones.reshape(-1, 3, 4), weights.reshape(-1, 3, 4)


def export_glb(parts, target):
    """Nodes: body, helmet and the plates that come off (plate_chest / plate_shoulder / plate_forearm, each _L and _R)."""
    nodes = {'body': ((0, 0, 0), {}), 'helmet': (NECK, {})}
    for slot, objects in parts.items():
        for obj in objects:
            corners = read_mesh(obj)
            if obj.name.startswith('helmet_'):
                nodes['helmet'][1].setdefault(slot, []).append(corners)
                continue
            if not obj.name.startswith('plate_'):
                nodes['body'][1].setdefault(slot, []).append((*corners, rig(obj.name.split('.')[0], corners[0])))
                continue
            # A plate built as one symmetric mesh is split down the middle; each half turns around its own centre
            middle = corners[0].mean(axis=1)[:, 0]
            for side, chosen in (('L', middle > 0), ('R', middle <= 0)):
                if chosen.any():
                    half = tuple(None if c is None else c[chosen] for c in corners)
                    centre = (half[0].reshape(-1, 3).min(0) + half[0].reshape(-1, 3).max(0)) / 2
                    nodes[f'{obj.name.removesuffix("_L").removesuffix("_R")}_{side}'] = (centre, {slot: [half]})
    write_glb(target, nodes, {slot: (0.2, 0.5) for slot in parts})
    print(f'[pilot] exported {len(nodes)} nodes, {os.path.getsize(target) / 1024:.0f} KB')


def point_layer(mesh, name, values=None):
    layer = mesh.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
    if values is not None:
        colours = np.ones((len(values), 4), np.float32)
        colours[:, :3] = values[:, None]
        layer.data.foreach_set('color', colours.ravel())
    return layer


def edges(mesh):
    """How strongly the surface bends outwards at each vertex: 0 flat or hollow, 1 a sharp ridge."""
    count = len(mesh.vertices)
    places, normals = np.empty(count * 3, np.float32), np.zeros((count, 3))
    mesh.vertices.foreach_get('co', places)
    places = places.reshape(-1, 3)
    corner, owner = np.empty(len(mesh.loops) * 3, np.float32), np.empty(len(mesh.loops), np.int32)
    mesh.corner_normals.foreach_get('vector', corner)
    mesh.loops.foreach_get('vertex_index', owner)
    np.add.at(normals, owner, corner.reshape(-1, 3))
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    pairs = np.empty(len(mesh.edges) * 2, np.int32)
    mesh.edges.foreach_get('vertices', pairs)
    a, b = pairs.reshape(-1, 2).T
    step = places[a] - places[b]
    length = np.maximum(np.linalg.norm(step, axis=1), 1e-6)
    bend = ((normals[a] - normals[b]) * step).sum(1) / length  # sine of the turn along this edge
    top = np.zeros(count)
    np.maximum.at(top, a, bend)
    np.maximum.at(top, b, bend)
    return np.clip((top - 0.12) / 0.5, 0, 1)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    with bpy.data.libraries.load(os.path.join(HERE, '..', 'preview', 'pilot.blend')) as (_, target):
        target.collections = ['Pilot']
    scene.collection.children.link(target.collections[0])
    scene.world = bpy.data.worlds.new('world')
    scene.world.light_settings.distance = 0.22
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 128
    scene.render.bake.target = 'VERTEX_COLORS'
    parts = {}
    everything = list(target.collections[0].objects)

    def bake(obj, name, seen):
        for other in everything:
            other.hide_render = not (other is obj or seen(other))
        obj.data.color_attributes.active_color = point_layer(obj.data, name)
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type='AO')

    loose = lambda other: other.name.startswith('plate_')
    for obj in everything:
        parts.setdefault(obj.material_slots[0].material.name.split('.')[0], []).append(obj)
        point_layer(obj.data, 'edge', edges(obj.data))
        bake(obj, 'ao', lambda other: True)
        # And once with the plates off: the suit below them sees the sky, a floating plate sees nothing but itself
        bake(obj, 'shade', lambda other: not loose(obj) and not loose(other))
    export_glb(parts, os.path.join(HERE, '..', 'public', 'pilot.glb'))


main()
