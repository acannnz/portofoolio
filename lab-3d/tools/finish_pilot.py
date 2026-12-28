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
from glb import read_mesh, write_glb  # noqa: E402

NECK = (0, 1.545, -0.010)  # turning point of the head, in glTF axes


def export_glb(parts, target):
    """Nodes: body, head and the plates that come off (plate_chest / plate_shoulder / plate_forearm, each _L and _R)."""
    nodes = {'body': ((0, 0, 0), {}), 'head': (NECK, {})}
    for slot, objects in parts.items():
        for obj in objects:
            corners = read_mesh(obj)
            if not obj.name.startswith('plate_'):
                nodes['body' if slot in ('suit', 'armour') else 'head'][1].setdefault(slot, []).append(corners)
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
    for obj in list(target.collections[0].objects):
        parts.setdefault(obj.material_slots[0].material.name.split('.')[0], []).append(obj)
        mesh = obj.data
        point_layer(mesh, 'edge', edges(mesh))
        mesh.color_attributes.active_color = point_layer(mesh, 'ao')
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.bake(type='AO')
    export_glb(parts, os.path.join(HERE, '..', 'public', 'pilot.glb'))


main()
