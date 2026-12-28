"""Writes a compact .glb: 16-bit positions, 8-bit normals (KHR_mesh_quantization, read natively by three.js).

Blender's own exporter only writes 32-bit floats, which would triple the size of the pilot.
"""
import json
import struct

import numpy as np

FLOAT_TO = {'position': (5122, 32767, np.int16), 'normal': (5120, 127, np.int8), 'color': (5121, 255, np.uint8)}


def read_mesh(obj):
    """Triangle corners of an object: (n, 3, 3) positions, normals and vertex data, and (n, 3, 2) lightmap UVs.

    Vertex data comes from the point attributes `shade`, `ao` and `edge` (1, 1, 0 when absent) or from `data` as is.
    The last two are None when the object has none of them.
    """
    mesh = obj.data
    mesh.calc_loop_triangles()

    def fetch(items, name, width, kind=np.float32):
        out = np.empty(len(items) * width, kind)
        items.foreach_get(name, out)
        return out.reshape(-1, width)

    loops = fetch(mesh.loop_triangles, 'loops', 3, np.int32)
    verts = fetch(mesh.loop_triangles, 'vertices', 3, np.int32)
    layers = [mesh.color_attributes.get(name) for name in ('shade', 'ao', 'edge')]
    whole = mesh.color_attributes.get('data')
    uv = mesh.uv_layers.get('light')
    extra = None
    if whole:
        extra = fetch(whole.data, 'color', 4)[:, :3][verts]
    elif any(layers):
        extra = np.stack([fetch(l.data, 'color', 4)[:, 0][verts] if l else np.full(verts.shape, d, np.float32) for l, d in zip(layers, (1, 1, 0))], axis=-1)
    # Blender is Z up, glTF is Y up
    turn = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], axis=-1)
    return (
        turn(fetch(mesh.vertices, 'co', 3)[verts]),
        turn(fetch(mesh.corner_normals, 'vector', 3)[loops]),
        extra,
        fetch(uv.uv, 'vector', 2)[loops] if uv else None,
    )


def write_glb(path, nodes, materials):
    """nodes: {name: (pivot in glTF axes, {material name: [read_mesh() results]})}. A fifth item adds (n, 3, 4) bone numbers and (n, 3, 4) weights. materials: {name: (grey, roughness)}."""
    names = list(materials)
    doc = {
        'asset': {'version': '2.0', 'generator': 'lab-3d/tools/glb.py'},
        'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'buffers': [],
        'materials': [
            {'name': n, 'pbrMetallicRoughness': {'baseColorFactor': [g, g, g, 1], 'metallicFactor': 0, 'roughnessFactor': r}} for n, (g, r) in materials.items()
        ],
    }
    data = bytearray()

    def accessor(array, component, kind, target, stride=None, **extra):
        data.extend(b'\0' * (-len(data) % 4))
        view = {'buffer': 0, 'byteOffset': len(data), 'byteLength': array.nbytes, 'target': target}
        if stride:
            view['byteStride'] = stride
        doc['bufferViews'].append(view)
        data.extend(array.tobytes())
        doc['accessors'].append({'bufferView': len(doc['bufferViews']) - 1, 'componentType': component, 'count': len(array) if stride else array.size, 'type': kind, **extra})
        return len(doc['accessors']) - 1

    def quantised(values, kind):
        component, top, dtype = FLOAT_TO[kind]
        # Padded to four components, so every vertex stays aligned to four bytes
        fixed = np.zeros((len(values), 4), dtype)
        fixed[:, :3] = np.round(np.clip(values, -1, 1) * top)
        return component, fixed

    for name, (pivot, groups) in nodes.items():
        pivot = np.asarray(pivot, np.float64)
        scale = max(float(np.abs(p - pivot).max()) for parts in groups.values() for p, *_ in parts)
        # Digits finer than a tenth of a millimetre (a fifth on the body) only cost download size
        step = 2 ** max(0, int(np.log2((0.0002 if name == 'body' else 0.0001) / (scale / 32767))))
        primitives = []
        for material, parts in groups.items():
            columns = [
                quantised(np.round((np.concatenate([part[0] for part in parts]).reshape(-1, 3) - pivot) / scale * 32767 / step) * step / 32767, 'position'),
                quantised(np.concatenate([part[1] for part in parts]).reshape(-1, 3), 'normal'),
            ]
            keys = ['POSITION', 'NORMAL']
            if parts[0][2] is not None:
                columns.append(quantised(np.concatenate([part[2] for part in parts]).reshape(-1, 3), 'color'))
                keys.append('COLOR_0')
            if parts[0][3] is not None:
                flat = np.concatenate([part[3] for part in parts]).reshape(-1, 2)
                # glTF counts V from the top
                columns.append((5123, np.round(np.clip(np.stack([flat[:, 0], 1 - flat[:, 1]], axis=1), 0, 1) * 65535).astype(np.uint16)))
                keys.append('TEXCOORD_1')
            if len(parts[0]) > 4:
                columns.append((5121, np.concatenate([part[4][0] for part in parts]).reshape(-1, 4).astype(np.uint8)))
                columns.append((5121, np.round(np.concatenate([part[4][1] for part in parts]).reshape(-1, 4) * 255).astype(np.uint8)))
                keys += ['JOINTS_0', 'WEIGHTS_0']
            # Weld equal corners; vertices are numbered in order of first use, which compresses better
            rows = np.concatenate([fixed.astype(np.int32) for _, fixed in columns], axis=1)
            _, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
            order = np.argsort(first)
            rank = np.empty(len(order), np.int64)
            rank[order] = np.arange(len(order))
            index = rank[index.ravel()].reshape(-1, 3)
            index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
            attributes = {}
            for key, (component, fixed) in zip(keys, columns):
                fixed = fixed[first[order]]
                bounds = {'min': fixed[:, :3].min(0).tolist(), 'max': fixed[:, :3].max(0).tolist()} if key == 'POSITION' else {}
                attributes[key] = accessor(fixed, component, 'VEC2' if key == 'TEXCOORD_1' else 'VEC4' if key.endswith('S_0') else 'VEC3', 34962, fixed.itemsize * fixed.shape[1], normalized=key != 'JOINTS_0', **bounds)
            small = len(order) < 65535
            primitives.append({
                'attributes': attributes, 'material': names.index(material),
                'indices': accessor(index.astype(np.uint16 if small else np.uint32).ravel(), 5123 if small else 5125, 'SCALAR', 34963),
            })
        doc['meshes'].append({'name': name, 'primitives': primitives})
        doc['nodes'].append({'name': name, 'mesh': len(doc['meshes']) - 1, 'translation': pivot.tolist(), 'scale': [scale] * 3})

    data.extend(b'\0' * (-len(data) % 4))
    doc['buffers'].append({'byteLength': len(data)})
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as file:
        file.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data)))
        file.write(struct.pack('<I4s', len(text), b'JSON') + text)
        file.write(struct.pack('<I4s', len(data), b'BIN\0') + data)
