"""Builds the armoured pilot: a man in a form-fitting suit, armour and a closed helmet.

Preview: blender -b --factory-startup -P lab-3d/tools/build_pilot.py -- --preview DIR [--draft] [--body | --helmet] [view names]
Open in Blender: same command with -- --save lab-3d/preview/pilot.blend
For the page: tools/finish_pilot.py turns the saved preview/pilot.blend into public/pilot.glb
Units are metres, Z is up, the pilot faces -Y.
"""
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sdf import (  # noqa: E402
    Space, above, box, carve, cone, ellipsoid, front, intersect, mirrored, path, side, stack, union,
)

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--draft' in ARGS
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
SAVE = ARGS[ARGS.index('--save') + 1] if '--save' in ARGS else None

EYE_LINE = 1.640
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


# Knuckles, index to little finger: x, y, z, finger radius
KNUCKLES = [(0.3170, -0.0700, 0.8300, 0.0112), (0.3185, -0.0490, 0.8270, 0.0116), (0.3180, -0.0280, 0.8290, 0.0110), (0.3150, -0.0085, 0.8345, 0.0098)]


def hand_field(s):
    # Relaxed open hand, back of the hand outwards: the fingers hang and curl a little, more towards the little finger
    hand = path(s, [(*WRIST, 0.0265), (0.304, -0.034, 0.892, 0.0245)], 0.01)
    hand = union(hand, box(s, (0.3085, -0.0395, 0.862), (0.0150, 0.0405, 0.0370), 0.013, (0, 0.10, 0)), 0.014)
    fingers = None
    for (x, y, z, r), length, curl in zip(KNUCKLES, (0.94, 1.04, 0.98, 0.80), (0.75, 0.95, 1.12, 1.30)):
        joints, angle, at = [(x - 0.004, y, z + 0.006, r)], 0.10 * curl, (x - 0.004, y, z)
        for step, bend, width in ((0.044, 0.42, 0.95), (0.027, 0.40, 0.86), (0.020, 0.0, 0.76)):
            at = (at[0] - math.sin(angle) * step * length, y + (y + 0.0390) * 0.10, at[2] - math.cos(angle) * step * length)
            joints.append((*at, r * width))
            angle += bend * curl
        finger = path(s, joints, 0.0020)
        fingers = finger if fingers is None else union(fingers, finger, 0.0008)
    hand = union(hand, fingers, 0.004)
    thumb = path(s, [(0.301, -0.062, 0.888, 0.0150), (0.290, -0.088, 0.858, 0.0126), (0.279, -0.098, 0.832, 0.0112), (0.270, -0.099, 0.812, 0.0092)], 0.004)
    return union(hand, thumb, 0.006)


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

        # Everything under a fixed plate can go; the plates that come off keep the suit below them, and so do joints, which open when they bend
        cover = np.full(part.shape, 1.0, np.float32)
        for name, base, (x, y, z), shape in plates:
            if name.startswith('plate_') or name in ('elbow', 'knee') or base not in fields or z[0] > part.zs[-1] or z[1] < part.zs[0]:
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
    glove = Space((0.225, 0.345), (-0.116, 0.014), (0.725, 0.932), fine)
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


# ---------------------------------------------------------------- helmet (origin on the eye line)
def helmet_shell(s):
    """Outside of the helmet: a crown and a jaw that narrows to the chin."""
    crown = ellipsoid(s, (0, 0.018, 0.022), (0.0985, 0.1230, 0.1120))
    jaw = stack(s, [
        (-0.128, 0.0420, 0.0930, 0.020), (-0.118, 0.0560, 0.1020, 0.045), (-0.100, 0.0690, 0.1080, 0.066), (-0.075, 0.0800, 0.1110, 0.082),
        (-0.040, 0.0890, 0.1120, 0.098), (0.000, 0.0930, 0.1090, 0.112), (0.030, 0.0900, 0.0950, 0.112), (0.050, 0.0750, 0.0700, 0.095),
    ], 2.35)
    return union(crown, jaw, 0.022)


# Seen from the front, x and z: the glass, wide at the temples and pointed over the nose
VISOR = [(-0.02, 0.0300), (0.012, 0.0300), (0.052, 0.0370), (0.086, 0.0300), (0.120, 0.0160), (0.120, 0.0010), (0.084, -0.0060), (0.048, -0.0190), (0.018, -0.0270), (0.008, -0.0370), (-0.02, -0.0370)]


def build_helmet():
    """Shell in two halves, the glass in the front one, and the ribbed neck that turns with it inside the collar."""
    s = Space((0, 0.118), (-0.122, 0.150), (-0.130, 0.145), 0.0018 if DRAFT else 0.0011)

    def shapes(part):
        outer = helmet_shell(part)
        glass = np.maximum(front(part, VISOR), part.Y - 0.004)
        # Raised crest, brow over the glass, cheek guards and discs over the ears
        crest = intersect(outer - 0.0055, np.maximum(np.abs(part.X) - 0.0135 + 0.05 * np.clip(-part.Y, 0, 0.1), 0.055 - part.Z), 0.003)
        brow = shell(outer, intersect(front(part, [(-0.02, 0.0325), (0.014, 0.0325), (0.054, 0.0400), (0.118, 0.0260), (0.118, 0.0480), (0.052, 0.0640), (-0.02, 0.0560)]), part.Y + 0.010), 0.0060)
        cheek = shell(outer, intersect(front(part, [(0.034, -0.0310), (0.060, -0.0225), (0.110, -0.0110), (0.110, -0.0640), (0.066, -0.1080), (0.046, -0.0980)]), part.Y - 0.006), 0.0050)
        chin = shell(outer, intersect(front(part, [(-0.02, -0.0790), (0.022, -0.0790), (0.034, -0.0960), (0.026, -0.1260), (-0.02, -0.1260)]), part.Y + 0.02), 0.0060)
        disc = intersect(np.hypot(part.Y - 0.022, part.Z + 0.006) - 0.0290, np.maximum(part.X - 0.1035, 0.080 - part.X), 0.003)
        disc = carve(disc, intersect(np.hypot(part.Y - 0.022, part.Z + 0.006) - 0.0185, 0.1000 - part.X), 0.002)
        disc = np.minimum(disc, intersect(np.hypot(part.Y - 0.022, part.Z + 0.006) - 0.0120, np.maximum(part.X - 0.1045, 0.080 - part.X), 0.002))
        solid = np.minimum(np.minimum(np.minimum(outer, crest), np.minimum(brow, cheek)), np.minimum(chin, disc))
        # Breathing slits beside the mouth and long seams over the skull
        for k in range(3):
            solid = carve(solid, box(part, (0.0130 + 0.0085 * k, -0.112, -0.0610), (0.0016, 0.016, 0.0095), 0.0014, (0, 0.20, 0)), 0.001)
        solid = carve(solid, np.maximum(np.abs(part.X - 0.040 - 0.10 * np.clip(0.10 - part.Z, 0, 1)) - 0.0010, np.maximum(-(outer + 0.0025), np.maximum(0.050 - part.Z, -part.Y - 0.045))), 0.0015)
        solid = carve(solid, np.maximum(np.abs(part.Z + 0.040 + 0.25 * part.Y) - 0.0010, np.maximum(-(outer + 0.0025), 0.050 - part.Y)), 0.0015)
        hollow = np.maximum(solid, -(outer + 0.0065))
        hollow = carve(hollow, glass, 0.0015)
        # The halves meet along a slanted line behind the temples
        meet = part.Y - (0.004 - 0.55 * np.clip(part.Z - 0.045, -0.02, 1))
        back, face = intersect(hollow, 0.0006 - meet, 0.0012), intersect(hollow, meet + 0.0006, 0.0012)
        pane = np.maximum(np.maximum(outer + 0.0022, -(outer + 0.0052)), np.maximum(glass - 0.0012, meet + 0.0006))
        return back, face, pane

    back, face, pane = s.fill(shapes)
    parts = {'armour': [s.mesh(back, 'helmet_back', triangles=2600), s.mesh(face, 'helmet_face', triangles=2800)], 'visor': [s.mesh(pane, 'helmet_glass', triangles=500)]}
    for group in parts.values():
        for obj in group:
            obj.data.transform(Matrix.Translation((0, HEAD_Y, EYE_LINE)))
    neck = Space((0, 0.075), (-0.060, 0.105), (1.490, 1.606), 0.0020 if DRAFT else 0.0012)
    ribs = neck.fill(lambda part: intersect(neck_field(part, 0.0022 + 0.0016 * np.cos(part.Z * 2 * np.pi / 0.0115)), np.maximum(part.Z - 1.600, 1.495 - part.Z), 0.002))
    parts['suit'] = [neck.mesh(ribs, 'helmet_neck', triangles=1100)]
    return parts


# ---------------------------------------------------------------- preview

GREYS = {'suit': (0.045, 0.62, 0.0), 'armour': (0.17, 0.38, 0.25), 'visor': (0.01, 0.08, 0.5)}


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
        'helmet': ((0, -1.9, 1.65), (0, 0, 1.625), 190, (900, 1000)),
        'helmet_turn': ((-1.15, -1.5, 1.67), (0, 0, 1.625), 190, (900, 1000)),
        'helmet_side': ((1.9, 0, 1.65), (0, 0.01, 1.625), 190, (900, 1000)),
        'helmet_back': ((-0.9, 1.7, 1.60), (0, 0.01, 1.600), 190, (900, 1000)),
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
    chosen = [b for flag, b in (('--body', suit_and_armour), ('--helmet', build_helmet)) if flag in ARGS]
    for builder in chosen or (suit_and_armour, build_helmet):
        for slot, objects in builder().items():
            parts.setdefault(slot, []).extend(objects)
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
        count = 0
        for obj in objects:
            obj.data.materials.clear()
            obj.data.materials.append(material)
            count += sum(len(p.vertices) - 2 for p in obj.data.polygons)
        material.diffuse_color = (value, value, value, 1)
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
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        render_previews(PREVIEW)
        print(f'[pilot] rendered {time.time() - clock:.0f}s')


if __name__ == '__main__':
    main()
