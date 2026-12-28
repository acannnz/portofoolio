"""Builds the roof the pilot stands on and bakes its light with Cycles.

blender -b --factory-startup -P lab-3d/tools/bake_roof.py [-- --draft]
Writes public/roof.glb and two lightmaps: roof-dusk.webp (sky and bounced sun; the direct sun is real time)
and roof-night.webp (work lamps and light strips). Texels hold sqrt(light / LIGHT_TOP).
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from glb import read_mesh, write_glb  # noqa: E402

DRAFT = '--draft' in sys.argv
PUBLIC = os.path.join(HERE, '..', 'public')
SIZE = 1024
LIGHT_TOP = {'dusk': 2.0, 'night': 4.0}
# Same direction as SUN in src/world/sky.ts, in Blender axes
SUN = Vector((-0.42, 1, 0.17)).normalized()
# Red channel of the vertex colour, times 255
KIND = {'deck': 0, 'wall': 51, 'steel': 102, 'amber': 153, 'cyan': 204}
ALBEDO = {'deck': 0.16, 'wall': 0.2, 'steel': 0.08, 'amber': 0.5, 'cyan': 0.5}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(11)
pieces = []


def finish(obj, kind, bevel=0.0, segments=2):
    if bevel:
        modifier = obj.modifiers.new('bevel', 'BEVEL')
        modifier.width, modifier.segments = bevel, segments
        modifier.harden_normals = True
        bpy.ops.object.modifier_apply(modifier='bevel')
    layer = obj.data.color_attributes.new('data', 'FLOAT_COLOR', 'POINT')
    value = (KIND[kind] / 255, random.random(), 0, 1)
    layer.data.foreach_set('color', np.tile(np.array(value, np.float32), len(obj.data.vertices)))
    obj['kind'] = kind
    pieces.append(obj)
    return obj


def box(kind, x, y, bottom, width, depth, height, turn=0, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.scale = (width, depth, height)
    bpy.ops.object.transform_apply(location=False, rotation=False)
    obj.location, obj.rotation_euler.z = (x, y, bottom + height / 2), turn
    return finish(obj, kind, bevel)


def tube(kind, start, end, radius):
    start, end = Vector(start), Vector(end)
    sides = 14 if radius > 0.04 else 8
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=(end - start).length, vertices=sides, location=(start + end) / 2)
    obj = bpy.context.object
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = (end - start).to_track_quat('Z', 'Y')
    bpy.ops.object.shade_smooth_by_angle()
    return finish(obj, kind)


def build():
    # Deck: heavy slabs with open joints
    y = -5.4
    while y < 2.6:
        depth, x = random.choice((1.05, 1.3, 1.55)), -7.5
        while x < 7.5:
            width = random.uniform(1.2, 2.3)
            if y + depth < 2.9:
                box('deck', x + width / 2, y + depth / 2, -0.4 + random.uniform(-0.012, 0.008), width - 0.03, depth - 0.03, 0.4, 0, 0.018)
            x += width
        y += depth
    box('wall', 0, -1.5, -1.6, 15.4, 8.0, 1.15)
    box('wall', 0, 2.45, -3.2, 15.4, 0.7, 2.75, 0, 0.05)
    # Steel lip with a light strip, open in the middle
    for x0, x1, colour in ((-7.6, -1.35, 'cyan'), (1.35, 7.6, 'amber')):
        box('steel', (x0 + x1) / 2, 2.62, -0.02, x1 - x0, 0.16, 0.10, 0, 0.012)
        box(colour, (x0 + x1) / 2, 2.53, 0.012, x1 - x0 - 0.3, 0.02, 0.018)
    # Left: wall with pipes and a mast
    box('wall', -4.6, 1.1, 0, 2.6, 0.55, 1.25, 0.04, 0.04)
    box('wall', -5.6, 0.1, 0, 0.55, 1.8, 2.1, 0.02, 0.04)
    box('wall', -4.6, 1.1, 1.25, 2.8, 0.75, 0.12, 0.04, 0.03)
    for i in range(4):
        tube('steel', (-5.8, 0.72, 0.28 + i * 0.19), (-3.35, 0.80, 0.28 + i * 0.19), 0.045)
        for x in (-4.9, -3.7):
            box('steel', x, 0.80, 0.25 + i * 0.19, 0.05, 0.14, 0.06)
    tube('steel', (-3.9, 1.75, 0), (-3.9, 1.75, 5.4), 0.07)
    tube('steel', (-3.9, 1.75, 5.4), (-3.9, 1.75, 7.4), 0.03)
    for z in (1.2, 2.4, 3.6, 4.8):
        tube('steel', (-4.25, 1.75, z), (-3.55, 1.75, z), 0.022)
    # Right: service mast with two work lamps
    gx, gy = 2.75, 1.5
    for sx in (0, 0.8):
        for sy in (0, 0.8):
            tube('steel', (gx + sx, gy + sy, 0), (gx + sx, gy + sy, 7.65), 0.05)
    for i in range(9):
        z, flip = i * 0.85, i % 2
        tube('steel', (gx + 0.8 * flip, gy, z), (gx + 0.8 * (1 - flip), gy, z + 0.85), 0.022)
        tube('steel', (gx, gy + 0.8 * flip, z), (gx, gy + 0.8 * (1 - flip), z + 0.85), 0.022)
        for a, b in (((0, 0), (0.8, 0)), ((0, 0), (0, 0.8)), ((0.8, 0), (0.8, 0.8)), ((0, 0.8), (0.8, 0.8))):
            tube('steel', (gx + a[0], gy + a[1], z + 0.85), (gx + b[0], gy + b[1], z + 0.85), 0.026)
    for z in (2.35, 2.75):
        box('steel', gx + 0.4, gy - 0.1, z, 0.7, 0.12, 0.16, 0, 0.02)
        box('amber', gx + 0.4, gy - 0.165, z + 0.03, 0.58, 0.012, 0.09)
    for i in range(3):
        tube('steel', (gx + 0.95 + i * 0.09, gy + 0.1, 0), (gx + 0.95 + i * 0.09, gy + 0.1, 7.6), 0.02)
    # Generator with fins, and cables running to the mast
    box('steel', 3.95, 0.35, 0, 1.5, 1.0, 0.85, 0.05, 0.03)
    for i in range(6):
        box('steel', 3.95, -0.17, 0.14 + i * 0.11, 1.3, 0.04, 0.05, 0.05)
    tube('steel', (3.0, -5.4, 0.02), (3.4, 0.4, 0.02), 0.02)
    tube('steel', (3.1, -5.4, 0.02), (3.6, 0.3, 0.02), 0.02)


def join():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in pieces:
        material = bpy.data.materials.get(obj['kind'])
        if not material:
            material = bpy.data.materials.new(obj['kind'])
            material.use_nodes = True
            shader = material.node_tree.nodes['Principled BSDF']
            shader.inputs['Base Color'].default_value = (*(ALBEDO[obj['kind']],) * 3, 1)
            shader.inputs['Roughness'].default_value = 0.8
        obj.data.materials.append(material)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    roof = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # Nothing ever looks at the underside or at the edges facing the visitor's back
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(roof.data)
    hidden = [f for f in mesh.faces if (f.normal.z < -0.9 and f.calc_center_median().z < 0.05) or f.calc_center_median().z < -1.7 and f.normal.y < 0.5]
    bmesh.ops.delete(mesh, geom=hidden, context='FACES')
    mesh.to_mesh(roof.data)
    mesh.free()
    roof.name = 'roof'
    for layer in list(roof.data.uv_layers):
        roof.data.uv_layers.remove(layer)
    roof.data.uv_layers.new(name='light')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0025, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return roof


def lamp(kind, location, target, power, colour, **size):
    light = bpy.data.lights.new('lamp', kind)
    light.energy, light.color = power, colour
    for key, value in size.items():
        setattr(light, key, value)
    obj = bpy.data.objects.new('lamp', light)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector(location) - Vector(target)).to_track_quat('Z', 'Y').to_euler()
    return obj


def dusk_world():
    """The same gradient as skyColour() in src/world/sky.ts at dusk, without the sun disc."""
    world = bpy.data.worlds.new('dusk')
    world.use_nodes = True
    size = (256, 128)
    v, u = np.meshgrid((np.arange(size[1]) + 0.5) / size[1], (np.arange(size[0]) + 0.5) / size[0], indexing='ij')
    lon, lat = (u - 0.5) * 2 * np.pi, (v - 0.5) * np.pi
    d = np.stack([np.cos(lat) * np.sin(lon), np.cos(lat) * np.cos(lon), np.sin(lat)], -1)
    step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))[..., None]
    hexed = lambda h, k: np.array([((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4)]) * k
    z = d[..., 2]
    c = hexed('9fb0bb', 0.5) + (hexed('7c92a8', 0.45) - hexed('9fb0bb', 0.5)) * step(z, -0.02, 0.16)
    c = c + (hexed('2f4a68', 0.40) - c) * step(z, 0.12, 0.7)
    glow = np.maximum((d * np.array(SUN)).sum(-1), 0)[..., None] ** 9
    c = c + (hexed('ffae68', 1.3) - c) * glow * 0.85
    image = bpy.data.images.new('dusk', *size, float_buffer=True, is_data=True)
    image.pixels.foreach_set(np.concatenate([c, np.ones((*c.shape[:2], 1))], -1).astype(np.float32).ravel())
    texture = world.node_tree.nodes.new('ShaderNodeTexEnvironment')
    texture.image = image
    # Blender looks towards +X in the middle of the map; ours has +Y there
    mapping = world.node_tree.nodes.new('ShaderNodeMapping')
    mapping.inputs['Rotation'].default_value = (0, 0, math.radians(-90))
    coordinates = world.node_tree.nodes.new('ShaderNodeTexCoord')
    links = world.node_tree.links
    links.new(coordinates.outputs['Generated'], mapping.inputs['Vector'])
    links.new(mapping.outputs['Vector'], texture.inputs['Vector'])
    links.new(texture.outputs['Color'], world.node_tree.nodes['Background'].inputs['Color'])
    return world


def bake(roof, passes, samples):
    image = bpy.data.images.new('bake', SIZE, SIZE, float_buffer=True, is_data=True)
    for slot in roof.material_slots:
        nodes = slot.material.node_tree.nodes
        node = nodes.get('bake') or nodes.new('ShaderNodeTexImage')
        node.name, node.image = 'bake', image
        nodes.active = node
    scene.cycles.samples = samples
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, margin=5, margin_type='EXTEND')
    out = np.empty(SIZE * SIZE * 4, np.float32)
    image.pixels.foreach_get(out)
    return out.reshape(SIZE, SIZE, 4)[..., :3]


def denoised(light):
    """Edge-aware enough for a lightmap: a 3x3 median removes fireflies, islands are far larger than that."""
    stack = np.stack([np.roll(light, (i, j), (0, 1)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    return np.where(light > 1.6 * np.median(stack, 0), np.median(stack, 0), light)


def save(light, name):
    coded = np.sqrt(np.clip(denoised(light) / LIGHT_TOP[name], 0, 1))
    image = bpy.data.images.new(name, SIZE, SIZE, is_data=True)
    image.pixels.foreach_set(np.concatenate([coded, np.ones((SIZE, SIZE, 1))], -1).astype(np.float32).ravel())
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.quality = 88
    image.file_format = 'WEBP'
    path = os.path.join(PUBLIC, f'roof-{name}.webp')
    image.save(filepath=path, quality=88)
    print(f'[roof] {name}: mean {light.mean():.3f}, p99 {np.percentile(light, 99):.3f}, {os.path.getsize(path) // 1024} KB')


def main():
    build()
    roof = join()
    triangles = sum(len(p.vertices) - 2 for p in roof.data.polygons)
    write_glb(os.path.join(PUBLIC, 'roof.glb'), {'roof': ((0, 0, 0), {'roof': [read_mesh(roof)]})}, {'roof': (0.2, 0.8)})
    print(f'[roof] {triangles} triangles, {os.path.getsize(os.path.join(PUBLIC, "roof.glb")) // 1024} KB')

    preferences = bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type = 'CUDA'
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == 'CUDA'
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'GPU'
    scene.cycles.max_bounces = 5
    many = 64 if DRAFT else 700

    scene.world = dusk_world()
    sky = bake(roof, {'DIRECT', 'INDIRECT'}, many)
    scene.world = bpy.data.worlds.new('black')
    sun = lamp('SUN', (0, 0, 0), (0, 0, 0), 7.5, (1, 0.66, 0.38), angle=math.radians(0.9))
    sun.rotation_euler = SUN.to_track_quat('Z', 'Y').to_euler()
    bounce = bake(roof, {'INDIRECT'}, many)
    save(sky + bounce, 'dusk')
    bpy.data.objects.remove(sun)

    warm, cool = (1, 0.42, 0.13), (0.2, 0.75, 1)
    for z in (2.42, 2.82):
        lamp('AREA', (3.15, 1.30, z), (1.2, -2.4, 0), 26, warm, shape='RECTANGLE', size=0.58, size_y=0.09)
    for x0, x1, colour in ((-7.45, -1.5, cool), (1.5, 7.45, warm)):
        lamp('AREA', ((x0 + x1) / 2, 2.50, 0.05), ((x0 + x1) / 2, 0, 0.0), 30, colour, shape='RECTANGLE', size=x1 - x0, size_y=0.03)
    save(bake(roof, {'DIRECT', 'INDIRECT'}, many), 'night')


main()
