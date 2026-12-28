"""Builds the armoured pilot: a stylised man in a form-fitting suit, face visible.

Preview: blender -b --factory-startup -P lab-3d/tools/build_pilot.py -- --preview DIR [--draft] [--head | --body] [view names]
Open in Blender: same command with -- --save lab-3d/preview/pilot.blend
For the page: same command with -- --export lab-3d/public/pilot.glb
Units are metres, Z is up, the pilot faces -Y.
"""
import math
import os
import random
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import read_mesh, write_glb  # noqa: E402
from sdf import (  # noqa: E402
    Sampler, Space, above, box, carve, cone, ellipsoid, front, intersect, mirrored, path, side, stack, stamp, superellipsoid, tint,
    unfold, union,
)

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--draft' in ARGS
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
SAVE = ARGS[ARGS.index('--save') + 1] if '--save' in ARGS else None
EXPORT = ARGS[ARGS.index('--export') + 1] if '--export' in ARGS else None

EYE_LINE = 1.640  # height of the pupils
HEAD_Y = -0.008
SUIT_DENSITY, ARMOUR_DENSITY = 0.85, 1.33  # triangles per square centimetre of visible surface

SHOULDER, ELBOW, WRIST = (0.188, 0.008, 1.415), (0.258, 0.026, 1.145), (0.296, -0.022, 0.915)
HIP, KNEE, ANKLE = (0.088, 0.005, 0.90), (0.152, -0.012, 0.485), (0.19, 0.025, 0.095)


# ---------------------------------------------------------------- body

def torso_field(s):
    torso = stack(s, [
        (0.835, 0.060, 0.060, 0.070),
        (0.880, 0.128, 0.086, 0.100),
        (0.930, 0.158, 0.096, 0.108),
        (0.985, 0.158, 0.098, 0.102),
        (1.040, 0.146, 0.094, 0.092),
        (1.100, 0.134, 0.092, 0.080),
        (1.170, 0.138, 0.098, 0.082),
        (1.250, 0.154, 0.108, 0.096),
        (1.330, 0.172, 0.122, 0.112),
        (1.390, 0.170, 0.108, 0.112),
        (1.435, 0.140, 0.078, 0.098),
        (1.470, 0.085, 0.060, 0.074),
        (1.500, 0.050, 0.045, 0.055),
    ], 2.25)
    # Trapezius, chest, shoulder blades, buttocks
    torso = union(torso, cone(s, (0.030, 0.030, 1.462), (0.165, 0.014, 1.432), 0.036, 0.034), 0.03)
    torso = union(torso, ellipsoid(s, (0.080, -0.078, 1.345), (0.094, 0.036, 0.066), (0, 0.15, 0)), 0.05)
    torso = union(torso, ellipsoid(s, (0.080, 0.080, 1.350), (0.070, 0.040, 0.080)), 0.03)
    torso = union(torso, ellipsoid(s, (0.070, 0.064, 0.915), (0.070, 0.052, 0.072)), 0.035)
    # Sternum and spine
    torso = carve(torso, cone(s, (0, -0.136, 1.39), (0, -0.136, 1.27), 0.010, 0.008), 0.022)
    return carve(torso, cone(s, (0, 0.130, 1.42), (0, 0.108, 1.08), 0.012, 0.012), 0.03)


def arm_field(s):
    arm = path(s, [(*SHOULDER, 0.056), (*ELBOW, 0.042), (*WRIST, 0.0285)], 0.02)
    arm = union(arm, ellipsoid(s, (0.206, 0.004, 1.398), (0.058, 0.064, 0.074), (0, 0.25, 0)), 0.025)
    arm = union(arm, ellipsoid(s, (0.224, -0.018, 1.275), (0.041, 0.044, 0.082), (0, 0.25, 0)), 0.02)
    arm = union(arm, ellipsoid(s, (0.230, 0.040, 1.285), (0.039, 0.039, 0.085), (0, 0.25, 0)), 0.02)
    arm = union(arm, ellipsoid(s, (0.268, 0.006, 1.080), (0.045, 0.049, 0.082), (-0.15, 0.16, 0)), 0.02)
    return arm


# Knuckles of the closed fist, index to little finger: x, y, z, finger radius
KNUCKLES = [(0.3170, -0.0700, 0.8300, 0.0112), (0.3185, -0.0490, 0.8270, 0.0116), (0.3180, -0.0280, 0.8290, 0.0110), (0.3150, -0.0085, 0.8345, 0.0098)]


def hand_field(s):
    # Closed fist, back of the hand outwards: fingers fold inwards from the knuckles, thumb across them
    hand = path(s, [(*WRIST, 0.0265), (0.304, -0.034, 0.892, 0.0255)], 0.01)
    hand = union(hand, box(s, (0.3085, -0.0395, 0.862), (0.0165, 0.0405, 0.0370), 0.014, (0, 0.10, 0)), 0.014)
    fingers = None
    for x, y, z, r in KNUCKLES:
        finger = path(s, [(x - 0.004, y, z + 0.004, r), (x - 0.040, y, z - 0.004, r * 0.96), (x - 0.046, y, z + 0.021, r * 0.90), (x - 0.026, y, z + 0.027, r * 0.84)], 0.0025)
        fingers = finger if fingers is None else union(fingers, finger, 0.0010)
    hand = union(union(hand, fingers, 0.004), box(s, (0.290, -0.0385, 0.843), (0.022, 0.034, 0.013), 0.005), 0.003)
    thumb = path(s, [(0.302, -0.066, 0.886, 0.0150), (0.284, -0.086, 0.862, 0.0128), (0.263, -0.076, 0.848, 0.0116), (0.259, -0.055, 0.843, 0.0104)], 0.004)
    hand = union(hand, thumb, 0.0025)
    return union(hand, ellipsoid(s, (0.287, -0.064, 0.856), (0.018, 0.013, 0.018)), 0.004)


def boot_field(s):
    """Laced-up boot shape: a side profile crossed with a top outline, plus the shaft around the ankle."""
    profile = side(s, [
        (0.088, 0.010), (0.093, 0.045), (0.082, 0.085), (0.076, 0.130), (-0.018, 0.130), (-0.040, 0.104), (-0.078, 0.084), (-0.120, 0.071),
        (-0.160, 0.062), (-0.184, 0.044), (-0.188, 0.022), (-0.180, 0.010),
    ])
    outline = above(s, [
        (0.176, 0.092), (0.206, 0.092), (0.224, 0.076), (0.228, 0.030), (0.236, -0.030), (0.249, -0.085), (0.250, -0.125), (0.240, -0.160),
        (0.220, -0.184), (0.198, -0.186), (0.180, -0.166), (0.170, -0.125), (0.166, -0.080), (0.160, -0.020), (0.154, 0.040), (0.158, 0.076),
    ])
    foot = intersect(profile, outline, 0.030)
    foot = union(foot, cone(s, (0.190, 0.028, 0.170), (0.191, 0.030, 0.075), 0.0475, 0.0460), 0.020)
    return intersect(foot, 0.010 - s.Z, 0.003)


def leg_field(s):
    leg = path(s, [(*HIP, 0.088), (*KNEE, 0.053), (*ANKLE, 0.037)], 0.03)
    leg = union(leg, ellipsoid(s, (0.118, -0.034, 0.72), (0.066, 0.056, 0.160), (0, 0.15, 0)), 0.03)
    leg = union(leg, ellipsoid(s, (0.118, 0.038, 0.70), (0.058, 0.050, 0.150), (0, 0.15, 0)), 0.03)
    return union(leg, ellipsoid(s, (0.160, 0.040, 0.355), (0.050, 0.046, 0.105), (0.05, 0.1, 0)), 0.025)


def neck_field(s, extra=0.0):
    return cone(s, (0, 0.034, 1.44), (0, 0.016, 1.56), 0.058 + extra, 0.050 + extra)


# ---------------------------------------------------------------- suit and armour

def shell(base, outline, thickness, limit=None, rounding=0.0035):
    """Plate that follows `base`, cut to an outline, with softened edges."""
    plate = intersect(base - thickness, outline, rounding)
    if limit is not None:
        plate = intersect(plate, limit, rounding)
    return intersect(plate, -(base + 0.004))


def panels(base, outline, region, inner, outer, limit=None, gap=0.0016, rounding=0.0035):
    """Plate split in two along the edge of region, with a real gap: it stays crisp at low triangle counts.

    inner, outer: thickness inside and outside the region.
    """
    return np.minimum(
        shell(base, intersect(outline, region + gap, 0.003), inner, limit, rounding),
        shell(base, intersect(outline, gap - region, 0.003), outer, limit, rounding),
    )


def hips(s):
    return union(torso_field(s), leg_field(s), 0.022)


def ahead(s, y=0.0):
    return s.Y - y


def behind(s, y=0.0):
    return y - s.Y


def armour_plates():
    """name, base surface, grid (x, y, z ranges), shape(s, base). Grids starting at x = 0 are symmetric."""
    torso, arm, leg, hand, foot = torso_field, arm_field, leg_field, hand_field, boot_field
    front_y, whole_y = (-0.16, 0.03), (-0.17, 0.16)

    def under_chest(s, b):
        return shell(b, front(s, [
            (0.012, 1.262), (0.066, 1.248), (0.122, 1.264), (0.168, 1.306), (0.172, 1.255), (0.138, 1.206),
            (0.100, 1.184), (0.084, 1.226), (0.042, 1.238), (0.012, 1.246),
        ]), 0.008, ahead(s, 0.01))

    def flank(s, b):
        return panels(b, front(s, [
            (0.092, 1.170), (0.128, 1.194), (0.180, 1.246), (0.180, 1.150), (0.160, 1.090), (0.112, 1.058), (0.094, 1.105),
        ]), front(s, [(0.114, 1.30), (0.114, 1.132), (0.180, 1.100), (0.30, 1.30)]), 0.0085, 0.0065, ahead(s, 0.035))

    def abdominals(s, b):
        rows = None
        for low, high, outer in ((1.190, 1.234, 0.074), (1.136, 1.184, 0.080), (1.060, 1.130, 0.078)):
            row = shell(b, front(s, [
                (0.004, low), (outer - 0.014, low), (outer, low + 0.013), (outer + 0.002, high - 0.009), (outer - 0.012, high), (0.004, high),
            ]), 0.0095, ahead(s), 0.009)
            rows = row if rows is None else np.minimum(rows, row)
        return rows

    def belt(s, b):
        band = shell(b, np.abs(s.Z - 1.012) - 0.019, 0.011, s.X - 0.2)
        for part in (
            box(s, (0, -0.106, 1.010), (0.042, 0.014, 0.025), 0.006),
            box(s, (0, -0.119, 1.010), (0.024, 0.008, 0.012), 0.004),
            box(s, (0.110, -0.080, 1.008), (0.025, 0.020, 0.029), 0.007, (0, 0, 0.7)),
            box(s, (0.166, 0.0, 1.006), (0.016, 0.030, 0.034), 0.007),
        ):
            band = np.minimum(band, part)
        return band

    def collar(s, b):
        neck = neck_field(s)
        # Hugs the neck all round; the solid inside keeps it one clean plate
        ring = intersect(neck - 0.0125 - np.clip(s.Z - 1.46, 0, 1) * 0.05, -(neck - 0.0025), 0.002)
        # Barely higher at the back, cut to a V at the throat
        ring = intersect(ring, s.Z - (1.529 + np.clip(s.Y, -0.06, 0.09) * 0.14), 0.004)
        ring = intersect(ring, 1.445 - s.Z)
        gap = 0.008 + np.clip(s.Z - 1.462, 0, 1) * 0.30
        return intersect(ring, np.where(s.Y < 0.01, gap - s.X, -1.0), 0.003)

    def clamp(s, b):
        plate = shell(b, above(s, [(0.074, -0.090), (0.112, -0.096), (0.126, 0.020), (0.120, 0.085), (0.078, 0.075), (0.070, 0.0)]), 0.011, 1.392 - s.Z, 0.004)
        return np.minimum(plate, box(s, (0.097, -0.060, 1.452), (0.016, 0.018, 0.012), 0.004, (0.75, 0.2, 0)))

    def biceps(s, b):
        return shell(b, front(s, [(0.190, 1.290), (0.300, 1.330), (0.310, 1.215), (0.272, 1.186), (0.250, 1.238)]), 0.0075, ahead(s, 0.055))

    def elbow(s, b):
        return shell(b, side(s, [(0.018, 1.200), (0.100, 1.190), (0.100, 1.100), (0.025, 1.090), (0.004, 1.145)]), 0.011, None, 0.006)

    def cuff(s, b):
        return shell(b, np.abs(s.Z - 0.927) - 0.014, 0.010, 0.2 - s.X)

    def knuckles(s, b):
        back = shell(b, side(s, [(-0.078, 0.846), (-0.040, 0.841), (-0.004, 0.850), (-0.012, 0.892), (-0.066, 0.892)]), 0.0050, 0.308 - s.X, 0.003)
        for x, y, z, r in KNUCKLES:
            cap = box(s, (x - 0.004, y, z - 0.002), (0.016, r * 0.80, 0.0125), 0.004)
            back = np.minimum(back, shell(b, cap, 0.0036, None, 0.002))
        return back

    def thigh_outer(s, b):
        return panels(b, front(s, [
            (0.134, 0.900), (0.200, 0.935), (0.260, 0.800), (0.260, 0.640), (0.212, 0.572), (0.178, 0.600), (0.188, 0.700), (0.160, 0.800),
        ]), front(s, [(0.10, 0.742), (0.200, 0.712), (0.30, 0.760), (0.30, 1.1), (0.10, 1.1)]), 0.0100, 0.0075, ahead(s, 0.055))

    def thigh_inner(s, b):
        return shell(b, front(s, [(0.088, 0.800), (0.146, 0.782), (0.174, 0.692), (0.166, 0.588), (0.126, 0.562), (0.104, 0.640)]), 0.007, ahead(s, 0.0))

    def knee(s, b):
        return shell(b, front(s, [(0.106, 0.505), (0.126, 0.556), (0.178, 0.560), (0.204, 0.505), (0.182, 0.446), (0.130, 0.440)]), 0.015, ahead(s, -0.012), 0.007)

    def shin(s, b):
        return panels(b, front(s, [(0.112, 0.420), (0.206, 0.430), (0.216, 0.330), (0.222, 0.158), (0.158, 0.150), (0.134, 0.280)]), front(s, [
            (0.134, 0.500), (0.188, 0.500), (0.200, 0.300), (0.206, 0.100), (0.176, 0.100), (0.158, 0.280),
        ]), 0.0125, 0.0080, ahead(s, 0.004))

    def calf(s, b):
        return shell(b, front(s, [(0.090, 0.420), (0.250, 0.420), (0.250, 0.190), (0.110, 0.190)]), 0.007, behind(s, 0.022), 0.005)

    def boot(s, b):
        toe = shell(b, side(s, [(-0.220, 0.0), (-0.220, 0.080), (-0.140, 0.080), (-0.122, 0.030), (-0.130, 0.0)]), 0.0050)
        tongue = shell(b, side(s, [(-0.030, 0.150), (0.000, 0.150), (-0.052, 0.074), (-0.112, 0.056), (-0.112, 0.100)]), 0.0060)
        heel = shell(b, side(s, [(0.120, 0.0), (0.120, 0.074), (0.052, 0.090), (0.026, 0.040), (0.030, 0.0)]), 0.0050)
        ankle = shell(b, np.abs(s.Z - 0.146) - 0.013, 0.0080)
        # Thick sole with a separate heel block and a lifted toe
        sole = intersect(b - 0.0065, side(s, [
            (0.105, 0.0), (0.105, 0.029), (0.020, 0.026), (-0.060, 0.022), (-0.150, 0.023), (-0.205, 0.032), (-0.205, 0.016), (-0.165, 0.0),
            (-0.030, 0.0), (-0.022, 0.009), (0.022, 0.009), (0.030, 0.0),
        ]), 0.003)
        return np.minimum(np.minimum(np.minimum(toe, tongue), np.minimum(heel, ankle)), sole)

    def spine(s, b):
        return shell(b, front(s, [(-0.03, 1.43), (0.030, 1.43), (0.036, 1.30), (0.024, 1.08), (-0.03, 1.07)]), 0.012, behind(s, 0.04), 0.005)

    def blade(s, b):
        return shell(b, front(s, [(0.048, 1.415), (0.122, 1.395), (0.150, 1.33), (0.110, 1.24), (0.048, 1.21)]), 0.009, behind(s, 0.03), 0.005)

    # Detachable plates
    def chest(s, b):
        return panels(b, front(s, [
            (0.007, 1.432), (0.056, 1.446), (0.120, 1.432), (0.160, 1.398), (0.174, 1.335), (0.134, 1.288),
            (0.068, 1.268), (0.030, 1.278), (0.024, 1.312), (0.007, 1.345),
        ]), front(s, [(0.036, 1.52), (0.046, 1.380), (0.084, 1.306), (0.128, 1.306), (0.152, 1.350), (0.108, 1.400), (0.114, 1.52)]), 0.0130, 0.0105, ahead(s, 0.0), 0.0018, 0.0045)

    def shoulder(s, b):
        # Three overlapping layers, the top one thickest
        outline = front(s, [
            (0.142, 1.450), (0.176, 1.494), (0.262, 1.476), (0.310, 1.390), (0.300, 1.316), (0.256, 1.296), (0.214, 1.328), (0.174, 1.390),
        ])
        upper = front(s, [(0.10, 1.396), (0.208, 1.424), (0.33, 1.362), (0.33, 1.6), (0.10, 1.6)])
        middle = front(s, [(0.10, 1.350), (0.236, 1.374), (0.33, 1.318), (0.33, 1.6), (0.10, 1.6)])
        lower = panels(b, outline, middle, 0.0110, 0.0080)
        return np.minimum(intersect(lower, 0.0016 - upper, 0.003), shell(b, intersect(outline, upper + 0.0016, 0.003), 0.0145, None, 0.005))

    def forearm(s, b):
        return panels(b, front(s, [
            (0.195, 1.112), (0.300, 1.132), (0.345, 1.050), (0.345, 0.950), (0.230, 0.946), (0.200, 1.020),
        ]), front(s, [(0.1, 1.086), (0.270, 1.060), (0.288, 0.985), (0.36, 0.968), (0.36, 1.2), (0.1, 1.2)]), 0.0120, 0.0090)

    return [
        ('under_chest', torso, ((0, 0.19), front_y, (1.17, 1.32)), under_chest),
        ('flank', torso, ((0.08, 0.19), (-0.15, 0.06), (1.04, 1.26)), flank),
        ('abdominals', torso, ((0, 0.10), front_y, (1.045, 1.25)), abdominals),
        ('belt', hips, ((0, 0.20), (-0.15, 0.15), (0.96, 1.06)), belt),
        ('collar', torso, ((0, 0.10), (-0.08, 0.12), (1.44, 1.59)), collar),
        ('clamp', torso, ((0.055, 0.14), (-0.12, 0.11), (1.38, 1.51)), clamp),
        ('biceps', arm, ((0.17, 0.32), (-0.08, 0.10), (1.17, 1.35)), biceps),
        ('elbow', arm, ((0.19, 0.33), (-0.02, 0.10), (1.07, 1.22)), elbow),
        ('cuff', arm, ((0.24, 0.35), (-0.09, 0.04), (0.90, 0.95)), cuff),
        ('knuckles', hand, ((0.28, 0.35), (-0.10, 0.02), (0.80, 0.91)), knuckles),
        ('thigh_outer', leg, ((0.12, 0.27), (-0.12, 0.10), (0.55, 0.96)), thigh_outer),
        ('thigh_inner', leg, ((0.07, 0.20), (-0.12, 0.03), (0.54, 0.82)), thigh_inner),
        ('knee', leg, ((0.08, 0.23), (-0.11, 0.02), (0.42, 0.58)), knee),
        ('shin', leg, ((0.08, 0.26), (-0.10, 0.04), (0.12, 0.45)), shin),
        ('calf', leg, ((0.08, 0.26), (-0.01, 0.12), (0.17, 0.44)), calf),
        ('boot', foot, ((0.11, 0.28), (-0.22, 0.12), (-0.012, 0.17)), boot),
        ('spine', torso, ((0, 0.06), (0.02, 0.16), (1.05, 1.45)), spine),
        ('blade', torso, ((0.03, 0.17), (0.02, 0.16), (1.19, 1.43)), blade),
        ('plate_chest', torso, ((0, 0.19), front_y, (1.25, 1.46)), chest),
        ('plate_shoulder', arm, ((0.12, 0.33), (-0.10, 0.11), (1.27, 1.51)), shoulder),
        ('plate_forearm', arm, ((0.19, 0.36), (-0.09, 0.09), (0.93, 1.15)), forearm),
    ]


def suit_and_armour():
    plates = armour_plates()
    s = Space((0, 0.35), (-0.170, 0.165), (0.10, 1.545), 0.0040 if DRAFT else 0.0026)

    def body(part):
        fields = {f: f(part) for f in (torso_field, arm_field, leg_field)}
        fields[hips] = union(fields[torso_field], fields[leg_field], 0.022)
        arm = intersect(fields[arm_field], 0.916 - part.Z)
        suit = union(union(fields[torso_field], arm, 0.028), fields[leg_field], 0.022)
        suit = union(suit, intersect(neck_field(part, 0.002), part.Z - 1.500), 0.016)
        # Seams, pressed into the suit itself
        for outline in (
            [(0.036, 1.20), (0.036, 0.965), (0.085, 0.800), (-0.40, 0.700), (-0.40, 1.20)],
            [(0.070, 1.10), (0.124, 0.872), (0.40, 0.95), (0.40, 1.10)],
        ):
            suit = carve(suit, intersect(np.abs(front(part, outline)) - 0.0026, np.maximum(-(suit + 0.004), ahead(part))), 0.003)

        # Everything under a fixed plate can go; the plates that come off keep the suit below them
        cover = np.full(part.shape, 1.0, np.float32)
        for name, base, (x, y, z), shape in plates:
            if name.startswith('plate_') or base not in fields or z[0] > part.zs[-1] or z[1] < part.zs[0]:
                continue
            ranges = np.maximum(np.maximum(x[0] - part.X, part.X - x[1]), np.maximum(y[0] - part.Y, part.Y - y[1]))
            cover = np.minimum(cover, np.maximum(shape(part, fields[base]), np.maximum(ranges, np.maximum(z[0] - part.Z, part.Z - z[1]))))
        return suit, cover

    suit, cover = s.fill(body)
    objects = {'suit': [s.mesh(suit, 'suit', density=SUIT_DENSITY, hidden=cover)], 'armour': []}

    def add(slot, name, local, field, density, hidden=None):
        obj = local.mesh(field, name, density=density, hidden=hidden)
        objects[slot].append(obj)
        if local.origin[0] > 0:
            obj.name = name + '_L'
            objects[slot].append(mirrored(obj, name + '_R'))

    fine = 0.0020 if DRAFT else 0.0012
    # Ribbed throat inside the collar
    throat = Space((0, 0.075), (-0.060, 0.105), (1.455, 1.536), fine)
    ribs = lambda part: intersect(neck_field(part, 0.0050 + 0.0016 * np.cos(part.Z * 2 * np.pi / 0.0115)), part.Z - 1.521 - 0.10 * np.clip(part.Y, -0.05, 0.08), 0.004)
    add('suit', 'throat', throat, throat.fill(ribs), 5.0, throat.fill(lambda part: np.maximum(torso_field(part), 1.455 - part.Z) + 0.001))
    glove = Space((0.235, 0.345), (-0.108, 0.012), (0.80, 0.932), fine)
    add('suit', 'glove', glove, glove.fill(hand_field), 5.0)
    boot = Space((0.135, 0.265), (-0.200, 0.105), (0.0, 0.165), fine * 1.4)
    add('suit', 'boot_upper', boot, boot.fill(boot_field), 2.2, boot.fill(lambda part: plates[[p[0] for p in plates].index('boot')][3](part, boot_field(part))))
    for name, base, (x, y, z), shape in plates:
        local = Space(x, y, z, fine)

        def plate(part):
            surface = base(part)
            return shape(part, surface), surface + 0.0005

        field, surface = local.fill(plate)
        # The underside of a fixed plate lies inside the suit and never shows
        add('armour', name, local, field, ARMOUR_DENSITY, None if name.startswith('plate_') else surface)
    return objects


# ---------------------------------------------------------------- head (origin on the eye line)
# Proportions are measured from a front photo of Candra; depths are estimates, there is no side photo.

EYE = (0.0307, -0.0605, 0.0)
EYE_RADIUS = 0.0136
EYE_HALF = 0.0148
IRIS = 0.0058
SKULL = ((0, 0.020, 0.024), (0.0725, 0.094, 0.079))

BROW = [
    (0.0124, 0.0106), (0.0134, 0.0148), (0.0200, 0.0178), (0.0300, 0.0202), (0.0400, 0.0213), (0.0480, 0.0196), (0.0570, 0.0118),
    (0.0480, 0.0147), (0.0400, 0.0150), (0.0300, 0.0128), (0.0200, 0.0101), (0.0140, 0.0090),
]
LIPS = [
    (-0.0050, -0.0563), (0.0, -0.0580), (0.0050, -0.0563), (0.0090, -0.0566), (0.0150, -0.0585), (0.0215, -0.0612), (0.0272, -0.0634),
    (0.0225, -0.0674), (0.0170, -0.0717), (0.0110, -0.0745), (0.0050, -0.0757), (-0.0050, -0.0757),
]


def head_field(s):
    head = union(ellipsoid(s, *SKULL), stack(s, [
        (-0.1105, 0.0140, 0.0660, 0.002),
        (-0.1050, 0.0260, 0.0755, 0.006),
        (-0.0985, 0.0365, 0.0795, 0.012),
        (-0.0880, 0.0475, 0.0812, 0.022),
        (-0.0770, 0.0545, 0.0815, 0.032),
        (-0.0660, 0.0605, 0.0815, 0.041),
        (-0.0540, 0.0655, 0.0808, 0.048),
        (-0.0370, 0.0698, 0.0795, 0.055),
        (-0.0090, 0.0722, 0.0778, 0.062),
        (0.0150, 0.0722, 0.0772, 0.066),
        (0.0400, 0.0705, 0.0770, 0.070),
        (0.0620, 0.0635, 0.0710, 0.070),
        (0.0820, 0.0480, 0.0500, 0.060),
    ], 2.3), 0.016)
    # Chin, full cheeks, soft cheekbone
    head = union(head, ellipsoid(s, (0, -0.0700, -0.0960), (0.0200, 0.0145, 0.0125)), 0.014)
    head = union(head, ellipsoid(s, (0.0370, -0.0470, -0.0480), (0.0225, 0.0265, 0.0260)), 0.024)
    head = union(head, ellipsoid(s, (0.0430, -0.0480, -0.0200), (0.0200, 0.0200, 0.0150), (0, -0.25, 0)), 0.020)
    # Shallow eye sockets, low brow ridge
    head = carve(head, ellipsoid(s, (0.0290, -0.0860, 0.0010), (0.0200, 0.0110, 0.0100), (0, 0, 0.30)), 0.014)
    head = union(head, path(s, [(0.010, -0.0735, 0.0150, 0.0058), (0.034, -0.0692, 0.0190, 0.0062), (0.053, -0.0535, 0.0150, 0.0050)], 0.006), 0.012)
    # Mouth area pushes forward a little, dip above the chin
    head = union(head, ellipsoid(s, (0, -0.0675, -0.0650), (0.0310, 0.0150, 0.0190)), 0.028)
    head = carve(head, ellipsoid(s, (0, -0.0945, -0.0825), (0.0190, 0.0075, 0.0042)), 0.010)
    # Nose: low broad bridge, round tip, wide wings
    head = union(head, path(s, [(0, -0.0728, 0.0120, 0.0062), (0, -0.0775, -0.0120, 0.0080), (0, -0.0850, -0.0270, 0.0108)], 0.012), 0.012)
    nose = union(ellipsoid(s, (0, -0.0900, -0.0290), (0.0120, 0.0104, 0.0095)), ellipsoid(s, (0.0137, -0.0800, -0.0318), (0.0080, 0.0118, 0.0080), (0.2, 0, 0)), 0.0060)
    head = union(head, nose, 0.0050)
    head = carve(head, ellipsoid(s, (0.0090, -0.0878, -0.0405), (0.0046, 0.0060, 0.0024), (0.1, 0.25, 0)), 0.0022)
    head = carve(head, cone(s, (0, -0.0925, -0.0460), (0, -0.0925, -0.0540), 0.0014, 0.0028), 0.006)
    # Lips, with the parting line pressed in along their curve
    upper = path(s, [(0.0, -0.0842, -0.0608, 0.0042), (0.0060, -0.0846, -0.0600, 0.0046), (0.0160, -0.0800, -0.0614, 0.0032), (0.0262, -0.0728, -0.0632, 0.0010)], 0.003)
    lower = path(s, [(0.0, -0.0830, -0.0702, 0.0055), (0.0100, -0.0815, -0.0696, 0.0050), (0.0180, -0.0772, -0.0676, 0.0034), (0.0255, -0.0728, -0.0644, 0.0010)], 0.004)
    head = union(head, union(upper, lower, 0.0012), 0.0040)
    parting = np.abs(s.Z + 0.0654 - 0.0022 * (s.X / 0.027) ** 2 + 0.0008 * np.exp(-((s.X / 0.004) ** 2))) - 0.0004
    parting = np.maximum(parting, np.maximum(s.X - 0.0256, s.Y + 0.05))
    head = carve(head, np.maximum(parting, -(head + 0.0026)), 0.0014)
    # Ear: tilted dish with a rim and a lobe
    tilt = (0.20, 0.24, -0.62)
    ear = ellipsoid(s, (0.0765, 0.0120, -0.0170), (0.0058, 0.0170, 0.0265), tilt)
    ear = union(ear, ellipsoid(s, (0.0710, 0.0020, -0.0385), (0.0050, 0.0085, 0.0085), tilt), 0.014)
    ear = carve(ear, ellipsoid(s, (0.0818, 0.0060, -0.0130), (0.0052, 0.0110, 0.0180), tilt), 0.0035)
    ear = union(ear, ellipsoid(s, (0.0752, 0.0110, -0.0150), (0.0036, 0.0050, 0.0130), tilt), 0.003)
    head = union(head, ear, 0.006)
    head = union(head, cone(s, (0, 0.040, -0.17), (0, 0.022, -0.06), 0.050, 0.045), 0.026)

    # Eyelids wrap the eyeball, then the almond opening is cut and the fold pressed in above it
    lids = ellipsoid(s, EYE, (EYE_RADIUS + 0.0017,) * 3)
    head = union(head, intersect(lids, s.Y - (EYE[1] + 0.004)), 0.0060)
    u = (s.X - EYE[0]) / EYE_HALF
    lift = s.Z - EYE[2] + 0.0020 - 0.0007 * u
    arch = np.maximum(1 - np.abs(u) ** 2.2, -1)
    opening = np.maximum(lift - 0.0058 * arch * (1 - 0.10 * u), -lift - 0.0039 * arch * (1 + 0.12 * u)) * 0.88
    fold = np.maximum(np.abs(lift - 0.0058 * arch * (1 - 0.10 * u) - 0.0030) - 0.0003, np.maximum(np.abs(s.X - EYE[0] - 0.001) - 0.0150, s.Y + 0.03))
    head = carve(head, np.maximum(fold, -(head + 0.0009)), 0.0010)
    head = carve(head, np.maximum(opening, s.Y - EYE[1]), 0.0010)
    return head, opening


# Lowest height of the hair around the head: angle in degrees from the face (+ is his left, image right), height
HAIRLINE = [
    (-180, -0.074), (-150, -0.071), (-125, -0.058), (-106, -0.045), (-98, -0.024), (-93, -0.006), (-89, 0.0085), (-82, 0.0085), (-78.5, -0.009),
    (-71, -0.008), (-67, 0.016), (-60, 0.038), (-53, 0.057), (-43, 0.0715), (-30, 0.0755), (-15, 0.0740), (0, 0.0685), (10, 0.0635),
    (24, 0.0630), (40, 0.0605), (51, 0.0490), (60, 0.0360), (67, 0.0160), (71, -0.008), (78.5, -0.009), (82, 0.0085), (89, 0.0085), (93, -0.006),
    (98, -0.024), (106, -0.045), (125, -0.058), (150, -0.071), (180, -0.074),
]


def hairline(angle):
    return np.interp(angle, *zip(*HAIRLINE)).astype(np.float32)


def around(x, y):
    return np.degrees(np.arctan2(x / 0.0725, -(y - 0.020) / 0.094))


def hair_field(s, head, shared=False):
    """Short tapered sides, full top. Returns the smooth mass the strands are combed over.

    shared: only the part that both sides have in common, for hiding the symmetric skin below.
    """
    angle = around(s.X, s.Y)
    above_line = s.Z - (np.maximum(hairline(angle), hairline(-angle)) if shared else hairline(angle))
    top = superellipsoid(s, (0.0010, 0.021, 0.028), (0.0815, 0.1000, 0.0890), 2.5)
    in_front = np.clip((62 - np.abs(angle)) / 18, 0, 1)
    rise = np.clip(above_line, 0, 0.2)
    thickness = 0.0006 + rise * (0.14 + 1.0 * in_front) + np.clip(s.Z - 0.046, 0, 0.2) * 0.7
    # Never thinner than a few millimetres, or the forehead would poke through
    mass = union(intersect(top, head - thickness, 0.006), head - np.minimum(0.0006 + rise * 0.14, 0.0045), 0.003)
    return intersect(mass, -above_line * 0.6, 0.0015)


def comb_strands(field, s, k):
    """Presses rounded strands into the hair: loose waves swept to his left on top, short bristle on the sides."""
    rng = random.Random(7)
    jitter = lambda v: rng.uniform(-v, v)
    # start, flow at the root, flow at the tip, length, radius, lift, flick, wave, sink, phase
    strands = []

    def strand(start, root, tip, length, radius, lift, flick, wave, sink):
        strands.append((*start, *root, *tip, length, radius, lift, flick, wave, sink, rng.uniform(0, 6.28)))

    # Sides and back: short bristle that lies down and back
    for row in range(13):
        z = 0.092 - row * 0.0130
        for column in range(44):
            angle = -180 + (column + 0.5 * (row % 2)) * 360 / 44 + jitter(2.0)
            if abs(angle) < 58 or z < float(hairline(angle)) + 0.010:
                continue
            a, lean = math.radians(angle), 0.45 + jitter(0.35)
            strand(
                (0.074 * math.sin(a), 0.020 - 0.096 * math.cos(a), z + jitter(0.003)), (0, lean, -1), (0, lean, -1),
                rng.uniform(0.017, 0.022), 0.0022 + max(z - 0.045, 0) * 0.030 + jitter(0.0003), 0, 0, 0.15, 0.68 - max(z - 0.045, 0) * 6,
            )
    # Top: overlapping waves from the parting on his right, across and slightly forward
    for row in range(23):
        y = 0.110 - row * 0.0083
        for column in range(7):
            x = -0.070 + column * 0.0190 + 0.009 * (row % 2) + jitter(0.005)
            sideways = 0.55 * (y + 0.02) / 0.13 - 0.22 + jitter(0.25)
            strand(
                (x, y + jitter(0.004), 0.105), (1.0, sideways, -0.2), (1.0, sideways + 0.35, -0.2),
                rng.uniform(0.028, 0.044), rng.uniform(0.0030, 0.0046), rng.uniform(0.0005, 0.0040), rng.uniform(0.0005, 0.0040), 0.55, 0.30,
            )
    # Fringe: rolls down the front towards his left and ends unevenly around the hairline
    for layer, high in enumerate((0.108, 0.099, 0.088)):
        for i in range(19):
            x = -0.062 + i * 0.0068 + 0.0023 * layer + jitter(0.0015)
            across = max(min((x + 0.018) / 0.068, 0.78), -0.95)
            drop = float(hairline(math.degrees(math.asin(across))))
            lean = 0.85 + jitter(0.25)
            strand(
                (x, -0.078 + 7 * x * x, high), (lean, -0.2, -0.9), (lean - 0.35, -0.2, -0.9),
                (high - drop) * 1.35 + jitter(0.006), rng.uniform(0.0026, 0.0040), rng.uniform(0.0, 0.0050), rng.uniform(0.0005, 0.0045), 0.40, 0.20,
            )

    # All strands grow together, step by step along the surface
    surface = Sampler(field.copy(), s.origin, s.cell)
    table = np.array(strands)
    p, root, tip = table[:, 0:3], table[:, 3:6], table[:, 6:9]
    length, radius, lift, flick, wave, sink, phase = table[:, 9:].T[..., None]
    p = surface.settle(p, 6, 3.0)
    steps, rows = 7, []
    for i in range(steps):
        t = i / (steps - 1)
        n = surface.normal(p)
        r = np.maximum(radius * min(0.55 + 1.6 * t, 1) * (1 - max(t - 0.45, 0) / 0.55) ** 0.75, 0.0005)
        height = lift * math.sin(min(t * 1.4, 1) * math.pi / 2) + flick * max(t - 0.6, 0) ** 2 * 6 - radius * sink * (1 - 0.5 * t)
        rows.append(np.concatenate([p + n * height, r], axis=1))
        flow = root + (tip - root) * t
        flow = flow - n * (flow * n).sum(1, keepdims=True)
        flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
        flow += np.cross(n, flow) * wave * np.sin(phase + t * 5.0)
        p = surface.settle(p + flow * length / (steps - 1), 2, 3.0)
    for points in np.stack(rows, axis=1).tolist():
        stamp(field, s, points, k)


def build_hair():
    half = Space((0, 0.096), (-0.108, 0.136), (-0.092, 0.140), 0.0017 if DRAFT else 0.0011)
    head = unfold(half.fill(lambda part: head_field(part)[0]))
    s = half.both_sides()
    field = s.fill(lambda part: hair_field(part, head[:, :, np.searchsorted(s.zs, part.zs[0] - 1e-6):][:, :, :len(part.zs)]))
    comb_strands(field, s, 0.0007)
    hair = s.mesh(field, 'hair', triangles=6000 if DRAFT else 9000, hidden=head)

    def fade(p):
        # Clipped sides: skin shows through more the closer to the hairline
        line = hairline(around(p[:, 0], p[:, 1]))
        near = np.clip(1 - (p[:, 2] - line) / 0.026, 0, 1) * np.clip((np.abs(around(p[:, 0], p[:, 1])) - 50) / 12, 0, 1)
        return 0.018 + 0.17 * near ** 1.5

    tint(hair, fade)
    return hair


def build_eyes(parts):
    for sign in (-1, 1):
        centre = Vector((sign * EYE[0], EYE[1], EYE[2]))
        gaze = Vector((-sign * 0.02, -1, -0.01)).normalized()
        turn = gaze.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        for kind, radius, depth, cuts in (('eye', EYE_RADIUS, 0, 14), ('iris', IRIS, 0.0002, 8), ('pupil', 0.0028, 0.0004, 6), ('glint', 0.0009, 0.0006, 4)):
            # Square grid pressed into a round disc, then laid on the eyeball; the eyeball itself is a half sphere
            bpy.ops.mesh.primitive_grid_add(x_subdivisions=cuts, y_subdivisions=cuts, size=2)
            obj = bpy.context.object
            obj.name = obj.data.name = f'{kind}_{"R" if sign < 0 else "L"}'
            shift = Vector((0.0018, 0.0020, 0)) if kind == 'glint' else Vector()
            for v in obj.data.vertices:
                x, y = v.co.x, v.co.y
                x, y = x * math.sqrt(1 - y * y / 2), y * math.sqrt(1 - x * x / 2)
                if kind == 'eye':
                    r = min(math.hypot(x, y), 1)
                    k = math.sin(r * math.pi / 2) / max(r, 1e-6)
                    v.co = Vector((x * k, y * k, math.cos(r * math.pi / 2))) * EYE_RADIUS
                else:
                    v.co = Vector((x * radius, y * radius, 0)) + shift
                    v.co.z = math.sqrt(EYE_RADIUS**2 - v.co.x**2 - v.co.y**2) + depth
            obj.data.transform(Matrix.Translation(centre) @ turn)
            obj.data.shade_smooth()
            obj.location = (0, 0, 0)
            parts[kind].append(obj)


def build_head():
    s = Space((0, 0.096), (-0.108, 0.125), (-0.160, 0.112), 0.0013 if DRAFT else 0.0008)

    def shapes(part):
        head, opening = head_field(part)
        # Thin raised patches: brows and lips
        outline = front(part, BROW)
        brow = np.maximum(intersect(head - 0.0004 - 0.0007 * np.clip(-outline / 0.0020, 0, 1), outline, 0.0004), np.maximum(-(head + 0.0010), part.Y + 0.02))
        # Lash line along the upper edge of the opening
        lash = np.maximum(np.abs(opening) - 0.0008, np.maximum(EYE[2] - 0.0012 - part.Z, np.abs(part.X - EYE[0]) - EYE_HALF - 0.0005))
        lash = intersect(lash, np.abs(ellipsoid(part, EYE, (EYE_RADIUS + 0.0013,) * 3)) - 0.0010, 0.0006)
        lip_line = front(part, LIPS)
        lips = np.maximum(intersect(head - 0.0002 - 0.0004 * np.clip(-lip_line / 0.0015, 0, 1), lip_line, 0.0003), np.maximum(-(head + 0.0010), part.Y + 0.05))
        # Skin that never shows: under the hair, the lips and the brows
        cover = np.minimum(hair_field(part, head, shared=True) + 0.001, np.maximum(np.minimum(lip_line, front(part, BROW)), part.Y + 0.02))
        return head, brow, np.maximum(lash, part.Y - EYE[1]), lips, cover

    head, brow, lash, lips, cover = s.fill(shapes)
    skin = s.mesh(head, 'skin', triangles=7000 if DRAFT else 8600, hidden=cover)
    brows = s.mesh(brow, 'brows', triangles=700)
    tint(brows, lambda p: 0.06 + 0.16 * np.clip((np.abs(p[:, 0]) - 0.036) / 0.02, 0, 1) + 0.14 * np.clip((0.021 - np.abs(p[:, 0])) / 0.008, 0, 1))
    parts = {
        'skin': [skin], 'lips': [s.mesh(lips, 'lips', triangles=900)], 'hair': [build_hair(), brows],
        'lash': [s.mesh(lash, 'lashes', triangles=400)], 'eye': [], 'iris': [], 'pupil': [], 'glint': [],
    }
    build_eyes(parts)
    for group in parts.values():
        for obj in group:
            obj.data.transform(Matrix.Translation((0, HEAD_Y, EYE_LINE)) @ obj.matrix_world)
            obj.matrix_world = Matrix()
    return parts


# ---------------------------------------------------------------- preview

GREYS = {
    'suit': (0.045, 0.62, 0.0), 'armour': (0.17, 0.38, 0.25), 'skin': (0.50, 0.55, 0.0), 'lips': (0.36, 0.45, 0.0), 'hair': (1.0, 0.68, 0.0),
    'lash': (0.02, 0.6, 0.0), 'eye': (0.62, 0.25, 0.0), 'iris': (0.030, 0.2, 0.0), 'pupil': (0.004, 0.1, 0.0), 'glint': (1.0, 0.3, 0.0),
}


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
    write_glb(target, nodes, {slot: GREYS[slot][:2] for slot in parts})
    print(f'[pilot] exported {len(nodes)} nodes, {os.path.getsize(target) / 1024:.0f} KB')


def render_previews(folder):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    preferences = bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type = 'CUDA'
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == 'CUDA'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 48 if DRAFT else 160
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.20, 0.20, 0.20, 1)

    def light(location, target, size, power):
        data = bpy.data.lights.new('l', 'AREA')
        data.size, data.energy = size, power
        obj = bpy.data.objects.new('l', data)
        obj.location = location
        obj.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(obj)

    light((-1.6, -2.4, 2.6), (0, 0, 1.3), 1.2, 95)
    light((2.4, -1.6, 1.6), (0, 0, 1.2), 1.6, 28)
    light((1.6, 2.0, 2.4), (0, 0, 1.3), 0.8, 120)
    light((-1.8, 1.8, 1.6), (0, 0, 1.2), 0.8, 90)
    bpy.ops.mesh.primitive_plane_add(size=12)
    floor = bpy.data.materials.new('floor')
    floor.use_nodes = True
    floor.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.2, 0.2, 1)
    bpy.context.object.data.materials.append(floor)

    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    views = {
        'front': ((0, -6.2, 1.05), (0, 0, 0.90), 100, (760, 1240)),
        'side': ((6.2, -0.0, 1.05), (0, 0, 0.90), 100, (760, 1240)),
        'upper': ((-0.75, -3.0, 1.45), (0, 0, 1.28), 85, (900, 1000)),
        'fist': ((1.1, -1.3, 0.95), (0.29, -0.03, 0.88), 230, (800, 800)),
        'boots': ((1.2, -1.9, 0.75), (0.02, -0.03, 0.12), 130, (1000, 800)),
        'fist_inside': ((-0.9, 0.9, 1.0), (0.29, -0.03, 0.89), 230, (800, 800)),
        'back': ((-1.6, 2.6, 1.45), (0, 0, 1.28), 85, (900, 1000)),
        'face': ((0, -1.9, 1.65), (0, 0, 1.625), 190, (900, 1000)),
        'face_turn': ((-1.15, -1.5, 1.67), (0, 0, 1.625), 190, (900, 1000)),
        'face_side': ((1.9, 0, 1.65), (0, 0.01, 1.625), 190, (900, 1000)),
        # 0.25 mm per pixel at the face, for laying over the reference photo
        'match': ((0, -1.77, EYE_LINE), (0, 0, EYE_LINE), 244.8, (800, 1000)),
    }
    wanted = [a for a in ARGS if a in views] or list(views)
    for name in wanted:
        location, target, lens, size = views[name]
        camera.location = location
        camera.rotation_euler = (Vector(target) - Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        camera.data.lens = lens
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = os.path.join(folder, f'{name}.png')
        bpy.ops.render.render(write_still=True)


def main():
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj)
    clock = time.time()
    parts = {}
    for builder in ((build_head,) if '--head' in ARGS else (suit_and_armour,) if '--body' in ARGS else (suit_and_armour, build_head)):
        parts.update(builder())
        print(f'[pilot] {builder.__name__} {time.time() - clock:.0f}s')
    total = 0
    for slot, objects in parts.items():
        value, roughness, metallic = GREYS[slot]
        material = bpy.data.materials.new(slot)
        material.use_nodes = True
        shader = material.node_tree.nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = (value, value, value, 1)
        shader.inputs['Roughness'].default_value = roughness
        shader.inputs['Metallic'].default_value = metallic
        if slot == 'hair':
            shade = material.node_tree.nodes.new('ShaderNodeVertexColor')
            shade.layer_name = 'shade'
            material.node_tree.links.new(shade.outputs['Color'], shader.inputs['Base Color'])
        count = 0
        for obj in objects:
            obj.data.materials.clear()
            obj.data.materials.append(material)
            count += sum(len(p.vertices) - 2 for p in obj.data.polygons)
        shown = 0.04 if slot == 'hair' else value
        material.diffuse_color = (shown, shown, shown, 1)
        total += count
        print(f'[pilot] {slot}: {count} triangles')
    print(f'[pilot] total {total} triangles')
    if SAVE:
        os.makedirs(os.path.dirname(os.path.abspath(SAVE)), exist_ok=True)
        collection = bpy.data.collections.new('Pilot')
        for objects in parts.values():
            for obj in objects:
                collection.objects.link(obj)
        bpy.data.libraries.write(os.path.abspath(SAVE), {collection}, fake_user=True)
        print(f'[pilot] saved {SAVE}')
    if EXPORT:
        export_glb(parts, os.path.abspath(EXPORT))
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        render_previews(PREVIEW)
        print(f'[pilot] rendered {time.time() - clock:.0f}s')


main()
