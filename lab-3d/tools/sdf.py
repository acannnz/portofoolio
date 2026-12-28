"""Small signed-distance-field toolkit: shapes are numpy fields, meshed with Blender's OpenVDB.

Fields are negative inside. All but the hair is symmetric, so only x >= 0 is evaluated and then mirrored.
Small parts get their own small, fine grid instead of one huge grid for the whole figure.
"""
import os
from concurrent.futures import ThreadPoolExecutor

import bpy
import numpy as np
import openvdb

WORKERS = max(2, min(8, (os.cpu_count() or 4) - 2))


class Space:
    """Sample grid covering x0..x1, y0..y1, z0..z1 (metres) with cubic cells."""

    def __init__(self, x, y, z, cell):
        self.cell = cell
        self.origin = np.array([x[0], y[0], z[0]])
        axis = lambda a, b: np.arange(a, b + cell, cell, dtype=np.float32)
        self._axes(axis(*x), axis(*y), axis(*z))

    def _axes(self, xs, ys, zs):
        self.xs, self.ys, self.zs = xs, ys, zs
        # Open grids: shapes broadcast, so profiles along one axis stay cheap
        self.X = xs[:, None, None]
        self.Y = ys[None, :, None]
        self.Z = zs[None, None, :]

    @property
    def shape(self):
        return len(self.xs), len(self.ys), len(self.zs)

    def fill(self, shape):
        """Evaluates shape(space) in horizontal slices on several threads. It may return a tuple of fields."""
        def work(zs):
            part = object.__new__(Space)
            part.cell, part.origin = self.cell, np.array([self.origin[0], self.origin[1], zs[0]])
            part._axes(self.xs, self.ys, zs)
            fields = shape(part)
            fields = fields if isinstance(fields, tuple) else (fields,)
            return [np.broadcast_to(f, part.shape).astype(np.float32) for f in fields]

        with ThreadPoolExecutor(WORKERS) as pool:
            parts = list(pool.map(work, np.array_split(self.zs, max(1, min(len(self.zs) // 8, WORKERS * 3)))))
        joined = tuple(np.concatenate(fields, axis=2) for fields in zip(*parts))
        return joined if len(joined) > 1 else joined[0]

    def both_sides(self):
        """The same grid with its x < 0 half added; pair with unfold()."""
        whole = object.__new__(Space)
        whole.cell, whole.origin = self.cell, self.origin - np.array([self.xs[-1], 0, 0])
        whole._axes(np.concatenate([-self.xs[:0:-1], self.xs]), self.ys, self.zs)
        return whole

    def mesh(self, field, name, triangles=None, density=None, smooth_steps=0, hidden=None):
        """Turns a field into a Blender object. Grids starting at x = 0 come out as one symmetric mesh.

        triangles: target count. density: target triangles per square centimetre instead.
        hidden: field of whatever covers this shape; faces more than 2 mm inside it are left out.
        """
        field = np.broadcast_to(field, self.shape)
        origin = self.origin.astype(np.float64)
        if self.origin[0] == 0:
            field = unfold(field)
            hidden = None if hidden is None else unfold(np.broadcast_to(hidden, self.shape))
            origin = origin - np.array([(len(self.xs) - 1) * self.cell, 0, 0])
        limit = self.cell * 4
        # Closed at the borders, so a shape touching the edge of its grid still gets a cap
        field = np.pad(np.clip(field, -limit, limit), 1, constant_values=limit)
        origin = origin - self.cell
        grid = openvdb.FloatGrid(limit)
        grid.copyFromArray(np.ascontiguousarray(field))
        points, tris, quads = grid.convertToPolygons(0.0, 0.0)
        surface = Sampler(field, origin, self.cell)
        points = surface.settle(points * self.cell + origin)
        if hidden is not None:
            buried = Sampler(hidden, origin + self.cell, self.cell).value(points) < -0.002
            tris, quads = (f[~buried[f].all(axis=1)] for f in (tris, quads))
            used = np.unique(np.concatenate([tris.ravel(), quads.ravel()]))
            order = np.zeros(len(points), np.int64)
            order[used] = np.arange(len(used))
            points, tris, quads = points[used], order[tris], order[quads]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points.tolist(), [], quads[:, ::-1].tolist() + tris[:, ::-1].tolist())
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if smooth_steps:
            smooth = obj.modifiers.new('smooth', 'SMOOTH')
            smooth.factor, smooth.iterations = 0.5, smooth_steps
        if density:
            triangles = max(int(sum(f.area for f in mesh.polygons) * 1e4 * density), 60)
        if triangles:
            count = len(quads) * 2 + len(tris)
            if count > triangles:
                decimate = obj.modifiers.new('decimate', 'DECIMATE')
                decimate.ratio = triangles / count
        bpy.context.view_layer.update()
        baked = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        obj.modifiers.clear()
        obj.data = baked
        baked.name = name
        baked.shade_smooth()
        # Shading comes from the exact shape, so few triangles still look smooth
        plain = read(baked.vertices, 'normal')
        exact = surface.normal(read(baked.vertices, 'co'))
        set_normals(obj, np.where((plain * exact).sum(1, keepdims=True) > 0.5, exact, plain))
        return obj


class Sampler:
    """Reads a field at arbitrary points."""

    def __init__(self, field, origin, cell):
        self.field, self.origin, self.cell = field, np.asarray(origin, np.float64), cell

    def value(self, points):
        at = (np.asarray(points, np.float64) - self.origin) / self.cell
        at = np.clip(at, 0, np.array(self.field.shape) - 1.001)
        low = at.astype(np.int64)
        t = at - low
        out = 0.0
        for corner in range(8):
            step = np.array([corner & 1, corner >> 1 & 1, corner >> 2])
            i = low + step
            out = out + np.prod(np.where(step, t, 1 - t), axis=1) * self.field[i[:, 0], i[:, 1], i[:, 2]]
        return out

    def gradient(self, points):
        h = self.cell * 0.8
        points = np.asarray(points, np.float64)
        return np.stack([(self.value(points + d) - self.value(points - d)) / (2 * h) for d in np.eye(3) * h], axis=1)

    def normal(self, points):
        g = self.gradient(points)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def settle(self, points, steps=2, reach=0.6):
        """Moves points onto the surface, at most `reach` cells per step."""
        for _ in range(steps):
            g = self.gradient(points)
            move = self.value(points)[:, None] * g / np.maximum((g * g).sum(1, keepdims=True), 0.05)
            points = points - np.clip(move, -reach * self.cell, reach * self.cell)
        return points


def unfold(field):
    """Adds the mirrored x < 0 half to a field sampled from x = 0."""
    return np.concatenate([field[:0:-1], field])


def read(items, name):
    out = np.empty(len(items) * 3, np.float32)
    items.foreach_get(name, out)
    return out.reshape(-1, 3)


NORMALS = {}


def set_normals(obj, normals):
    NORMALS[obj.data.name] = normals
    obj.data.normals_split_custom_set_from_vertices(normals.tolist())


def tint(obj, shade):
    """Stores a grey factor per vertex; shade maps an (n, 3) array of positions to n values."""
    values = np.clip(shade(read(obj.data.vertices, 'co')), 0, 1).astype(np.float32)
    layer = obj.data.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.stack([values, values, values, np.ones_like(values)], axis=1).ravel())


def mirrored(obj, name):
    """Copy of an object reflected to the other side."""
    from mathutils import Matrix
    copy = obj.copy()
    copy.data = obj.data.copy()
    copy.name = copy.data.name = name
    copy.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    copy.data.flip_normals()
    set_normals(copy, NORMALS[obj.data.name] * np.array([-1, 1, 1], np.float32))
    bpy.context.scene.collection.objects.link(copy)
    return copy


def union(a, b, k=0.0):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def intersect(a, b, k=0.0):
    return -union(-a, -b, k)


def carve(a, b, k=0.0):
    """Removes b from a."""
    return -union(-a, b, k)


def ellipsoid(s, centre, radii, tilt=(0, 0, 0)):
    """tilt: rotation of the shape around x, y, z in radians."""
    x, y, z = s.X - centre[0], s.Y - centre[1], s.Z - centre[2]
    for axis, angle in enumerate(tilt):
        if angle:
            c, n = np.cos(angle), np.sin(angle)
            if axis == 0:
                y, z = y * c + z * n, z * c - y * n
            elif axis == 1:
                z, x = z * c + x * n, x * c - z * n
            else:
                x, y = x * c + y * n, y * c - x * n
    a = (x / radii[0]) ** 2 + (y / radii[1]) ** 2 + (z / radii[2]) ** 2
    b = (x / radii[0] ** 2) ** 2 + (y / radii[1] ** 2) ** 2 + (z / radii[2] ** 2) ** 2
    k0, k1 = np.sqrt(a), np.sqrt(b)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cone(s, a, b, ra, rb, flat=1.0):
    """Capsule from a to b with its own radius at each end. flat < 1 squashes it front to back."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    d = b - a
    x, y, z = s.X - a[0], (s.Y - a[1]), s.Z - a[2]
    t = np.clip((x * d[0] + y * d[1] + z * d[2]) / float(d @ d), 0, 1)
    return np.sqrt((x - t * d[0]) ** 2 + ((y - t * d[1]) / flat) ** 2 + (z - t * d[2]) ** 2) - (ra + (rb - ra) * t)


def path(s, points, k=0.0, flat=1.0):
    """Joined cones through (x, y, z, radius) points."""
    field = None
    for p, q in zip(points, points[1:]):
        part = cone(s, p[:3], q[:3], p[3], q[3], flat)
        field = part if field is None else union(field, part, k)
    return field


def _curve(z, keys, column):
    """Smooth (monotone-ish Catmull-Rom) interpolation of a profile column over height."""
    ks = np.array([k[0] for k in keys], np.float64)
    vs = np.array([k[column] for k in keys], np.float64)
    m = np.gradient(vs, ks)
    i = np.clip(np.searchsorted(ks, z) - 1, 0, len(ks) - 2)
    h = ks[i + 1] - ks[i]
    t = np.clip((z - ks[i]) / h, 0, 1)
    out = (
        vs[i] * (2 * t**3 - 3 * t**2 + 1) + m[i] * h * (t**3 - 2 * t**2 + t)
        + vs[i + 1] * (3 * t**2 - 2 * t**3) + m[i + 1] * h * (t**3 - t**2)
    )
    return out.astype(np.float32)


def stack(s, keys, power=2.0):
    """Vertical body defined by (z, half width, front depth, back depth) sections."""
    z = s.zs.astype(np.float64)
    a, front, back = (np.maximum(_curve(z, keys, c), 1e-3)[None, None, :] for c in (1, 2, 3))
    depth = np.where(s.Y < 0, front, back)
    r = (np.abs(s.X / a) ** power + np.abs(s.Y / depth) ** power) ** (1 / power)
    # The scale eases from the front depth to the back depth, or the distance would jump at y = 0
    ease = np.clip(0.5 + s.Y / 0.05, 0, 1)
    side = (r - 1) * np.minimum(a, front + (back - front) * ease)
    low, high = keys[0][0], keys[-1][0]
    return np.maximum(side, np.maximum(low - s.Z, s.Z - high))


def polygon(u, v, points):
    """Signed distance to a 2D outline, evaluated on broadcastable coordinates u, v."""
    points = np.asarray(points, np.float32)
    u, v = np.broadcast_arrays(u, v)
    best = np.full(u.shape, 1e9, np.float32)
    inside = np.zeros(u.shape, bool)
    for a, b in zip(points, np.roll(points, 1, axis=0)):
        ex, ey = b - a
        wx, wy = u - a[0], v - a[1]
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        best = np.minimum(best, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        crosses = (a[1] > v) != (b[1] > v)
        if ey != 0:
            inside ^= crosses & (u < (v - a[1]) * ex / ey + a[0])
    return np.where(inside, -1, 1) * np.sqrt(best)


def front(s, points):
    """Outline drawn from the front, in (x, z)."""
    return polygon(s.X, s.Z, points)


def side(s, points):
    """Outline drawn from the side, in (y, z)."""
    return polygon(s.Y, s.Z, points)


def above(s, points):
    """Outline drawn from above, in (x, y)."""
    return polygon(s.X, s.Y, points)


def box(s, centre, half, radius=0.003, tilt=(0, 0, 0)):
    x, y, z = s.X - centre[0], s.Y - centre[1], s.Z - centre[2]
    for axis, angle in enumerate(tilt):
        if angle:
            c, n = np.cos(angle), np.sin(angle)
            if axis == 0:
                y, z = y * c + z * n, z * c - y * n
            elif axis == 1:
                z, x = z * c + x * n, x * c - z * n
            else:
                x, y = x * c + y * n, y * c - x * n
    qx, qy, qz = np.abs(x) - half[0] + radius, np.abs(y) - half[1] + radius, np.abs(z) - half[2] + radius
    outside = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
    return outside + np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0) - radius


def superellipsoid(s, centre, radii, power):
    r = sum((np.abs(axis - c) / a) ** power for axis, c, a in zip((s.X, s.Y, s.Z), centre, radii)) ** (1 / power)
    return (r - 1) * min(radii)


def stamp(field, s, points, k):
    """Unions joined (x, y, z, radius) cones into an evaluated field, touching only the cells around them."""
    for p, q in zip(points, points[1:]):
        margin = max(p[3], q[3]) + k + s.cell * 4
        cut = []
        for axis, line in enumerate((s.xs, s.ys, s.zs)):
            low, high = min(p[axis], q[axis]) - margin, max(p[axis], q[axis]) + margin
            cut.append(slice(*np.searchsorted(line, (low, high))))
        if any(c.start >= c.stop for c in cut):
            continue
        part = object.__new__(Space)
        part.cell, part.origin = s.cell, s.origin
        part._axes(s.xs[cut[0]], s.ys[cut[1]], s.zs[cut[2]])
        field[tuple(cut)] = union(field[tuple(cut)], cone(part, p[:3], q[:3], p[3], q[3]), k)

