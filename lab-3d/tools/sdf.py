"""Small signed-distance-field toolkit: shapes are numpy fields, meshed with Blender's OpenVDB.

Fields are negative inside. Everything is symmetric, so only x >= 0 is evaluated and then mirrored.
Small parts get their own small, fine grid instead of one huge grid for the whole figure.
"""
import bpy
import numpy as np
import openvdb


class Space:
    """Sample grid covering x0..x1, y0..y1, z0..z1 (metres) with cubic cells."""

    def __init__(self, x, y, z, cell):
        self.cell = cell
        self.origin = np.array([x[0], y[0], z[0]])
        axis = lambda a, b: np.arange(a, b + cell, cell, dtype=np.float32)
        self.xs, self.ys, self.zs = axis(*x), axis(*y), axis(*z)
        # Open grids: shapes broadcast, so profiles along one axis stay cheap
        self.X = self.xs[:, None, None]
        self.Y = self.ys[None, :, None]
        self.Z = self.zs[None, None, :]

    def mesh(self, field, name, triangles=None, density=None, smooth_steps=0):
        """Turns a field into a Blender object. Grids starting at x = 0 come out as one symmetric mesh.

        triangles: target count. density: target triangles per square centimetre instead.
        """
        field = np.broadcast_to(field, (len(self.xs), len(self.ys), len(self.zs)))
        offset = 0
        if self.origin[0] == 0:
            field = np.concatenate([field[:0:-1], field])
            offset = len(self.xs) - 1
        limit = self.cell * 4
        # Closed at the borders, so a shape touching the edge of its grid still gets a cap
        field = np.pad(np.clip(field, -limit, limit), 1, constant_values=limit)
        grid = openvdb.FloatGrid(limit)
        grid.copyFromArray(np.ascontiguousarray(field))
        points, tris, quads = grid.convertToPolygons(0.0, 0.0)
        points = (points - np.array([offset + 1, 1, 1])) * self.cell + self.origin
        faces = [tuple(int(i) for i in f[::-1]) for f in quads] + [tuple(int(i) for i in f[::-1]) for f in tris]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points.tolist(), [], faces)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if smooth_steps:
            smooth = obj.modifiers.new('smooth', 'SMOOTH')
            smooth.factor, smooth.iterations = 0.5, smooth_steps
        if density:
            triangles = max(int(sum(f.area for f in mesh.polygons) * 1e4 * density), 60)
        if triangles:
            count = sum(len(f) - 2 for f in faces)
            if count > triangles:
                decimate = obj.modifiers.new('decimate', 'DECIMATE')
                decimate.ratio = triangles / count
        bpy.context.view_layer.update()
        baked = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        obj.modifiers.clear()
        obj.data = baked
        baked.shade_smooth()
        return obj


def mirrored(obj, name):
    """Copy of an object reflected to the other side."""
    from mathutils import Matrix
    copy = obj.copy()
    copy.data = obj.data.copy()
    copy.name = name
    copy.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
    copy.data.flip_normals()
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
    side = (r - 1) * np.minimum(a, depth)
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
