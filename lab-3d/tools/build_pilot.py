"""Builds the armoured pilot: a stylised man in a form-fitting suit, face visible.

Preview: blender -b --factory-startup -P lab-3d/tools/build_pilot.py -- --preview DIR [--draft]
Open in Blender: same command with -- --save lab-3d/preview/pilot.blend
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
from sdf import Space, above, box, carve, cone, ellipsoid, front, intersect, mirrored, path, side, stack, union  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--draft' in ARGS
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
SAVE = ARGS[ARGS.index('--save') + 1] if '--save' in ARGS else None

EYE_LINE = 1.628  # height of the pupils
HEAD_Y = -0.008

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
    torso = union(torso, cone(s, (0.035, 0.028, 1.505), (0.165, 0.014, 1.432), 0.040, 0.034), 0.04)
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


def hand_field(s):
    # Relaxed fist, back of the hand outwards: knuckles low, fingers curled up into the palm
    x, y, z = 0.306, -0.040, 0.848
    hand = path(s, [(*WRIST, 0.026), (x, y + 0.006, z + 0.03, 0.026)], 0.01)
    hand = union(hand, box(s, (x + 0.002, y, z + 0.008), (0.021, 0.041, 0.036), 0.015, (0, 0.08, 0)), 0.014)
    fingers = None
    for i in range(4):
        fy = y - 0.032 + i * 0.0212
        drop = (0.0, -0.004, -0.002, 0.005)[i]
        finger = path(s, [
            (x + 0.015, fy, z - 0.022 + drop, 0.0125),
            (x - 0.020, fy, z - 0.034 + drop, 0.0118),
            (x - 0.030, fy, z - 0.006 + drop, 0.0110),
            (x - 0.012, fy, z + 0.002 + drop, 0.0100),
        ], 0.004)
        fingers = finger if fingers is None else union(fingers, finger, 0.0025)
    hand = union(hand, fingers, 0.006)
    thumb = path(s, [
        (x - 0.004, y - 0.030, z + 0.036, 0.0150),
        (x - 0.016, y - 0.050, z + 0.008, 0.0130),
        (x - 0.024, y - 0.042, z - 0.016, 0.0112),
    ], 0.006)
    return union(hand, thumb, 0.005)


def leg_field(s):
    leg = path(s, [(*HIP, 0.088), (*KNEE, 0.053), (*ANKLE, 0.037)], 0.03)
    leg = union(leg, ellipsoid(s, (0.118, -0.034, 0.72), (0.066, 0.056, 0.160), (0, 0.15, 0)), 0.03)
    leg = union(leg, ellipsoid(s, (0.118, 0.038, 0.70), (0.058, 0.050, 0.150), (0, 0.15, 0)), 0.03)
    leg = union(leg, ellipsoid(s, (0.160, 0.040, 0.355), (0.050, 0.046, 0.105), (0.05, 0.1, 0)), 0.025)
    # Boot
    foot = path(s, [(0.190, 0.052, 0.045, 0.043), (0.200, -0.060, 0.040, 0.044), (0.213, -0.150, 0.030, 0.036)], 0.03)
    foot = union(foot, cone(s, (0.190, 0.022, 0.13), (0.197, -0.03, 0.06), 0.046, 0.05), 0.04)
    return union(leg, intersect(foot, 0.0 - s.Z, 0.006), 0.02)


def neck_field(s, extra=0.0):
    return cone(s, (0, 0.034, 1.44), (0, 0.018, 1.56), 0.058 + extra, 0.050 + extra)


# ---------------------------------------------------------------- suit and armour

def shell(base, outline, thickness, limit=None, rounding=0.0035):
    """Plate that follows `base`, cut to an outline, with softened edges."""
    plate = intersect(base - thickness, outline, rounding)
    if limit is not None:
        plate = intersect(plate, limit, rounding)
    return intersect(plate, -(base + 0.004))


def groove(plate, base, outline, thickness, width=0.0016):
    """Presses the line of an outline into a plate of the given thickness."""
    return carve(plate, intersect(np.abs(outline) - width, -(base - thickness + 0.0028)), 0.0015)


def hips(s):
    return union(torso_field(s), leg_field(s), 0.022)


def wrist(s):
    return union(arm_field(s), hand_field(s), 0.008)


def ahead(s, y=0.0):
    return s.Y - y


def behind(s, y=0.0):
    return y - s.Y


def armour_plates():
    """name, base surface, grid (x, y, z ranges), shape(s, base). Grids starting at x = 0 are symmetric."""
    torso, arm, leg = torso_field, arm_field, leg_field
    front_y, whole_y = (-0.16, 0.03), (-0.17, 0.16)

    def under_chest(s, b):
        return shell(b, front(s, [
            (0.012, 1.262), (0.066, 1.248), (0.122, 1.264), (0.168, 1.306), (0.172, 1.255), (0.138, 1.206),
            (0.100, 1.184), (0.084, 1.226), (0.042, 1.238), (0.012, 1.246),
        ]), 0.008, ahead(s, 0.01))

    def flank(s, b):
        plate = shell(b, front(s, [
            (0.092, 1.170), (0.128, 1.194), (0.180, 1.246), (0.180, 1.150), (0.160, 1.090), (0.112, 1.058), (0.094, 1.105),
        ]), 0.0075, ahead(s, 0.035))
        return groove(plate, b, front(s, [(0.112, 1.30), (0.112, 1.130), (0.180, 1.100), (0.30, 1.30)]), 0.0075)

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
        offset = 0.010 + np.clip(s.Z - 1.46, 0, 1) * 0.10
        ring = np.abs(neck - offset) - 0.0042
        # Higher at the back, cut to a V at the throat
        ring = intersect(ring, s.Z - (1.540 + np.clip(s.Y, -0.06, 0.08) * 0.32), 0.003)
        ring = intersect(ring, 1.455 - s.Z)
        gap = 0.010 + np.clip(s.Z - 1.462, 0, 1) * 0.34
        return intersect(ring, np.where(s.Y < 0.01, gap - s.X, -1.0), 0.003)

    def clamp(s, b):
        plate = shell(b, above(s, [(0.074, -0.090), (0.112, -0.096), (0.126, 0.020), (0.120, 0.085), (0.078, 0.075), (0.070, 0.0)]), 0.011, 1.392 - s.Z, 0.004)
        return np.minimum(plate, box(s, (0.097, -0.060, 1.452), (0.016, 0.018, 0.012), 0.004, (0.75, 0.2, 0)))

    def biceps(s, b):
        return shell(b, front(s, [(0.190, 1.290), (0.300, 1.330), (0.310, 1.215), (0.272, 1.186), (0.250, 1.238)]), 0.0075, ahead(s, 0.055))

    def elbow(s, b):
        return shell(b, side(s, [(0.018, 1.200), (0.100, 1.190), (0.100, 1.100), (0.025, 1.090), (0.004, 1.145)]), 0.011, None, 0.006)

    def cuff(s, b):
        return shell(b, np.abs(s.Z - 0.925) - 0.012, 0.009, 0.2 - s.X)

    def knuckles(s, b):
        return shell(b, side(s, [(-0.080, 0.834), (-0.002, 0.838), (-0.010, 0.884), (-0.070, 0.884)]), 0.006, 0.312 - s.X)

    def thigh_outer(s, b):
        plate = shell(b, front(s, [
            (0.134, 0.900), (0.200, 0.935), (0.260, 0.800), (0.260, 0.640), (0.212, 0.572), (0.178, 0.600), (0.188, 0.700), (0.160, 0.800),
        ]), 0.009, ahead(s, 0.055))
        return groove(plate, b, front(s, [(0.10, 0.742), (0.200, 0.712), (0.30, 0.760), (0.30, 1.1), (0.10, 1.1)]), 0.009)

    def thigh_inner(s, b):
        return shell(b, front(s, [(0.088, 0.800), (0.146, 0.782), (0.174, 0.692), (0.166, 0.588), (0.126, 0.562), (0.104, 0.640)]), 0.007, ahead(s, 0.0))

    def knee(s, b):
        return shell(b, front(s, [(0.106, 0.505), (0.126, 0.556), (0.178, 0.560), (0.204, 0.505), (0.182, 0.446), (0.130, 0.440)]), 0.015, ahead(s, -0.012), 0.007)

    def shin(s, b):
        plate = shell(b, front(s, [(0.112, 0.420), (0.206, 0.430), (0.216, 0.330), (0.212, 0.150), (0.166, 0.138), (0.134, 0.280)]), 0.010, ahead(s, 0.004), 0.005)
        return groove(plate, b, front(s, [(0.166, 0.50), (0.176, 0.250), (0.186, 0.10), (0.40, 0.10), (0.40, 0.50)]), 0.010)

    def calf(s, b):
        return shell(b, front(s, [(0.090, 0.420), (0.250, 0.420), (0.250, 0.190), (0.110, 0.190)]), 0.007, behind(s, 0.022), 0.005)

    def boot(s, b):
        toe = shell(b, side(s, [(-0.220, -0.02), (-0.220, 0.060), (-0.118, 0.084), (-0.092, 0.03), (-0.100, -0.02)]), 0.006)
        ankle = shell(b, np.abs(s.Z - 0.120) - 0.014, 0.008)
        sole = intersect(b - 0.007, s.Z - 0.016, 0.003)
        return np.minimum(np.minimum(toe, ankle), sole)

    def spine(s, b):
        return shell(b, front(s, [(-0.03, 1.43), (0.030, 1.43), (0.036, 1.30), (0.024, 1.08), (-0.03, 1.07)]), 0.012, behind(s, 0.04), 0.005)

    def blade(s, b):
        return shell(b, front(s, [(0.048, 1.415), (0.122, 1.395), (0.150, 1.33), (0.110, 1.24), (0.048, 1.21)]), 0.009, behind(s, 0.03), 0.005)

    # Detachable plates
    def chest(s, b):
        plate = shell(b, front(s, [
            (0.007, 1.432), (0.056, 1.446), (0.120, 1.432), (0.160, 1.398), (0.174, 1.335), (0.134, 1.288),
            (0.068, 1.268), (0.030, 1.278), (0.024, 1.312), (0.007, 1.345),
        ]), 0.012, ahead(s, 0.0), 0.005)
        plate = groove(plate, b, front(s, [(0.036, 1.52), (0.046, 1.380), (0.086, 1.300), (0.20, 1.262), (0.30, 1.50)]), 0.012)
        return groove(plate, b, front(s, [(0.112, 1.50), (0.104, 1.402), (0.142, 1.352), (0.30, 1.330), (0.30, 1.50)]), 0.012)

    def shoulder(s, b):
        plate = shell(b, front(s, [
            (0.142, 1.450), (0.176, 1.494), (0.262, 1.476), (0.310, 1.390), (0.300, 1.316), (0.256, 1.296), (0.214, 1.328), (0.174, 1.390),
        ]), 0.014, None, 0.006)
        plate = groove(plate, b, front(s, [(0.10, 1.396), (0.208, 1.424), (0.33, 1.362), (0.33, 1.0), (0.10, 1.0)]), 0.014, 0.002)
        return groove(plate, b, front(s, [(0.10, 1.350), (0.236, 1.374), (0.33, 1.318), (0.33, 1.0), (0.10, 1.0)]), 0.014)

    def forearm(s, b):
        plate = shell(b, front(s, [
            (0.210, 1.116), (0.300, 1.132), (0.345, 1.050), (0.345, 0.950), (0.255, 0.946), (0.230, 1.020),
        ]), 0.011, None, 0.005)
        return groove(plate, b, front(s, [(0.2, 1.086), (0.270, 1.060), (0.288, 0.985), (0.36, 0.968), (0.36, 1.2), (0.2, 1.2)]), 0.011)

    return [
        ('under_chest', torso, ((0, 0.19), front_y, (1.17, 1.32)), under_chest),
        ('flank', torso, ((0.08, 0.19), (-0.15, 0.06), (1.04, 1.26)), flank),
        ('abdominals', torso, ((0, 0.10), front_y, (1.045, 1.25)), abdominals),
        ('belt', hips, ((0, 0.20), (-0.15, 0.15), (0.96, 1.06)), belt),
        ('collar', torso, ((0, 0.10), (-0.08, 0.12), (1.44, 1.59)), collar),
        ('clamp', torso, ((0.055, 0.14), (-0.12, 0.11), (1.38, 1.51)), clamp),
        ('biceps', arm, ((0.17, 0.32), (-0.08, 0.10), (1.17, 1.35)), biceps),
        ('elbow', arm, ((0.19, 0.33), (-0.02, 0.10), (1.07, 1.22)), elbow),
        ('cuff', wrist, ((0.24, 0.35), (-0.09, 0.04), (0.90, 0.95)), cuff),
        ('knuckles', wrist, ((0.29, 0.35), (-0.10, 0.02), (0.82, 0.90)), knuckles),
        ('thigh_outer', leg, ((0.12, 0.27), (-0.12, 0.10), (0.55, 0.96)), thigh_outer),
        ('thigh_inner', leg, ((0.07, 0.20), (-0.12, 0.03), (0.54, 0.82)), thigh_inner),
        ('knee', leg, ((0.08, 0.23), (-0.11, 0.02), (0.42, 0.58)), knee),
        ('shin', leg, ((0.08, 0.26), (-0.10, 0.04), (0.12, 0.45)), shin),
        ('calf', leg, ((0.08, 0.26), (-0.01, 0.12), (0.17, 0.44)), calf),
        ('boot', leg, ((0.11, 0.28), (-0.22, 0.12), (-0.012, 0.15)), boot),
        ('spine', torso, ((0, 0.06), (0.02, 0.16), (1.05, 1.45)), spine),
        ('blade', torso, ((0.03, 0.17), (0.02, 0.16), (1.19, 1.43)), blade),
        ('plate_chest', torso, ((0, 0.19), front_y, (1.25, 1.46)), chest),
        ('plate_shoulder', arm, ((0.12, 0.33), (-0.10, 0.11), (1.27, 1.51)), shoulder),
        ('plate_forearm', arm, ((0.19, 0.36), (-0.09, 0.09), (0.93, 1.15)), forearm),
    ]


def suit_and_armour():
    s = Space((0, 0.37), (-0.215, 0.165), (-0.01, 1.56), 0.0045 if DRAFT else 0.0028)
    body = union(union(torso_field(s), arm_field(s), 0.028), leg_field(s), 0.022)
    body = union(body, intersect(neck_field(s, 0.002), s.Z - 1.548), 0.02)
    body = union(body, hand_field(s), 0.008)
    # Seams and the ribbed throat, pressed into the suit itself
    for outline in (
        [(0.036, 1.20), (0.036, 0.965), (0.085, 0.800), (-0.40, 0.700), (-0.40, 1.20)],
        [(0.070, 1.10), (0.124, 0.872), (0.40, 0.95), (0.40, 1.10)],
    ):
        body = carve(body, intersect(np.abs(front(s, outline)) - 0.0024, np.maximum(-(body + 0.004), ahead(s))), 0.003)
    ribs = np.abs(np.mod(s.Z, 0.0140) - 0.0070) - 0.0022
    body = carve(body, intersect(ribs, np.maximum(1.470 - s.Z, -(body + 0.004))), 0.003)

    objects = {'suit': [s.mesh(body, 'suit', density=1.1 if DRAFT else 1.7, smooth_steps=1)], 'armour': []}
    for name, base, (x, y, z), shape in armour_plates():
        local = Space(x, y, z, 0.0024 if DRAFT else 0.0015)
        obj = local.mesh(shape(local, base(local)), name, density=1.6 if DRAFT else 2.6)
        objects['armour'].append(obj)
        if x[0] > 0:
            obj.name = name + '_L'
            objects['armour'].append(mirrored(obj, name + '_R'))
    return objects


# ---------------------------------------------------------------- head (origin on the eye line)

EYE = (0.0355, -0.0655, 0.0)
EYE_RADIUS = 0.0162


def head_field(s):
    skull = ellipsoid(s, (0, 0.020, 0.034), (0.0725, 0.094, 0.084))
    face = stack(s, [
        (-0.0960, 0.016, 0.070, 0.004),
        (-0.0880, 0.030, 0.0815, 0.012),
        (-0.0760, 0.0415, 0.0825, 0.024),
        (-0.0620, 0.0515, 0.0815, 0.036),
        (-0.0400, 0.0605, 0.0800, 0.050),
        (-0.0150, 0.0670, 0.0785, 0.060),
        (0.0100, 0.0690, 0.0775, 0.065),
        (0.0350, 0.0690, 0.0785, 0.070),
        (0.0600, 0.0660, 0.0740, 0.070),
        (0.0850, 0.0520, 0.0550, 0.060),
    ], 2.35)
    head = union(skull, face, 0.018)
    # Chin, jaw corner, cheekbone, cheek
    head = union(head, ellipsoid(s, (0, -0.0715, -0.0835), (0.021, 0.0135, 0.0125)), 0.014)
    head = union(head, ellipsoid(s, (0.0415, 0.000, -0.054), (0.012, 0.024, 0.016), (0.4, 0, 0)), 0.026)
    head = union(head, ellipsoid(s, (0.042, -0.050, -0.028), (0.021, 0.020, 0.016), (0, -0.25, 0)), 0.022)
    head = union(head, ellipsoid(s, (0.0350, -0.0480, -0.0520), (0.0220, 0.0260, 0.0220)), 0.026)
    # Eye sockets and brow ridge
    head = carve(head, ellipsoid(s, (0.034, -0.0900, 0.0005), (0.0210, 0.0125, 0.0105), (0, 0, 0.30)), 0.014)
    head = union(head, path(s, [(0.010, -0.0765, 0.0150, 0.0062), (0.036, -0.0730, 0.0205, 0.0068), (0.055, -0.0560, 0.0165, 0.0055)], 0.006), 0.012)
    # Nose
    nose = path(s, [(0, -0.0775, 0.0120, 0.0050), (0, -0.0875, -0.0140, 0.0062), (0, -0.0962, -0.0310, 0.0086)], 0.012)
    nose = union(nose, ellipsoid(s, (0, -0.0970, -0.0325), (0.0092, 0.0088, 0.0076)), 0.006)
    nose = union(nose, ellipsoid(s, (0.0098, -0.0872, -0.0355), (0.0066, 0.0100, 0.0066), (0.25, 0, 0)), 0.007)
    head = union(head, nose, 0.012)
    head = carve(head, ellipsoid(s, (0.0060, -0.0925, -0.0428), (0.0030, 0.0056, 0.0026), (0, 0.3, 0)), 0.0022)
    # Mouth: soft bulge, two lips, parting line, dip under the lower lip
    head = union(head, ellipsoid(s, (0, -0.0690, -0.0645), (0.030, 0.0145, 0.0200)), 0.030)
    head = carve(head, ellipsoid(s, (0, -0.0960, -0.0795), (0.018, 0.0070, 0.0042)), 0.010)
    upper = path(s, [(0.0, -0.0868, -0.0603, 0.0040), (0.0058, -0.0872, -0.0588, 0.0043), (0.0262, -0.0752, -0.0642, 0.0016)], 0.003)
    lower = path(s, [(0.0, -0.0862, -0.0697, 0.0054), (0.0100, -0.0842, -0.0690, 0.0048), (0.0235, -0.0765, -0.0658, 0.0016)], 0.004)
    head = union(head, union(upper, lower, 0.0010), 0.0028)
    head = carve(head, path(s, [(0.0, -0.0935, -0.0645, 0.0012), (0.0090, -0.0920, -0.0638, 0.0012), (0.0275, -0.0780, -0.0652, 0.0009)]), 0.0020)
    head = carve(head, cone(s, (0, -0.0925, -0.0475), (0, -0.0915, -0.0550), 0.0016, 0.0026), 0.005)
    # Ear
    ear = ellipsoid(s, (0.0765, 0.0100, -0.0080), (0.0062, 0.0185, 0.0300), (0.22, 0.16, -0.35))
    ear = union(ear, ellipsoid(s, (0.0700, -0.0010, -0.0310), (0.0060, 0.0085, 0.0100)), 0.006)
    ear = carve(ear, ellipsoid(s, (0.0840, 0.0045, -0.0050), (0.0070, 0.0105, 0.0190), (0.22, 0.16, -0.35)), 0.004)
    head = union(head, ear, 0.007)
    head = union(head, cone(s, (0, 0.044, -0.15), (0, 0.022, -0.06), 0.050, 0.046), 0.022)

    # Eyelids wrap the eyeball, then the almond opening is cut
    lids = ellipsoid(s, EYE, (EYE_RADIUS + 0.0021,) * 3)
    head = union(head, intersect(lids, s.Y - (EYE[1] + 0.006)), 0.0055)
    u = (s.X - EYE[0]) / 0.0162
    lift = s.Z - EYE[2] - 0.0010 * u
    arch = 1 - u * u
    opening = np.maximum(lift - 0.0070 * arch * (1 - 0.15 * u), -lift - 0.0058 * arch) * 0.85
    head = carve(head, np.maximum(opening, s.Y - EYE[1]), 0.0012)
    return head, opening


def add_lock(bm, points, widths, normals, thickness=0.42):
    """Sweeps a lens-shaped section along points; closes to a tip."""
    rings = []
    for i, (p, w, n) in enumerate(zip(points, widths, normals)):
        ahead = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        across = ahead.cross(n).normalized()
        up = across.cross(ahead).normalized()
        ring = []
        for a, b in ((1, 0), (0.55, 0.8), (0, 1.05), (-0.55, 0.8), (-1, 0), (0, -0.5)):
            ring.append(bm.verts.new(p + across * a * w + up * b * w * thickness))
        rings.append(ring)
    for r, q in zip(rings, rings[1:]):
        for i in range(6):
            j = (i + 1) % 6
            bm.faces.new((r[i], r[j], q[j], q[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])


def build_hair():
    """Short sides, longer top swept towards +x with tips that flick up."""
    import bmesh
    rng = random.Random(12)
    centre, radii = Vector((0, 0.020, 0.034)), Vector((0.0745, 0.096, 0.0865))
    bm = bmesh.new()

    def on_scalp(direction, height):
        d = Vector(direction).normalized()
        k = 1 / math.sqrt((d.x / radii.x) ** 2 + (d.y / radii.y) ** 2 + (d.z / radii.z) ** 2)
        p = d * k
        n = Vector((p.x / radii.x**2, p.y / radii.y**2, p.z / radii.z**2)).normalized()
        return centre + p + n * height, n

    def lock(root, flow, length, width, lift, flick, steps=9):
        """root: direction from the skull centre. flow(direction) -> desired travel direction."""
        d = Vector(root).normalized()
        points, normals, widths = [], [], []
        for i in range(steps):
            t = i / (steps - 1)
            height = lift * math.sin(min(t * 1.5, 1) * math.pi / 2) + flick * max(t - 0.55, 0) ** 2 * 5
            p, n = on_scalp(d, height)
            points.append(p)
            normals.append(n)
            widths.append(max(width * min(0.30 + t * 2.2, 1) * (1 - max(t - 0.45, 0) / 0.55) ** 0.8, 0.0004))
            step = Vector(flow(d, t))
            step -= n * step.dot(n)
            position = p - centre - n * height + step.normalized() * (length / (steps - 1))
            d = position.normalized()
        add_lock(bm, points, widths, normals)

    jitter = lambda v: rng.uniform(-v, v)
    # Undercoat: long flat locks from the side parting over the crown, so the cap never shows
    for row in range(8):
        y = -0.88 + row * 0.24
        for x in (-0.86, -0.50, -0.10, 0.30):
            lock(
                (x + jitter(0.14), y + jitter(0.10), 0.60 + 0.45 * (1 - abs(x)) + jitter(0.10)),
                lambda d, t: (1.0, 0.05, 0.1 - 0.3 * t), rng.uniform(0.050, 0.072), rng.uniform(0.0140, 0.0180), 0.0075, 0.002,
            )
    # Top: combed across with volume, tips flick up
    for row in range(10):
        y = -0.86 + row * 0.18
        for column in range(6):
            x = -0.70 + column * 0.24 + jitter(0.06)
            z = 0.70 + 0.38 * (1 - abs(x))
            forward = -0.45 if row < 2 else (0.05 if row < 6 else 0.6)
            crown = (1 - abs(x) * 0.7) * (1 if row < 7 else 0.6)
            lock(
                (x, y + jitter(0.07), z),
                lambda d, t, f=forward: (1.0, f + 0.35 * t, 0.25 - 0.25 * t),
                rng.uniform(0.050, 0.074), rng.uniform(0.0095, 0.0135),
                0.009 + 0.014 * crown, rng.uniform(0.004, 0.018),
            )
    # Fringe: rooted above the hairline, falls over it and sweeps to one side
    for x, length, sway in (
        (-0.84, 0.050, -0.15), (-0.70, 0.056, 0.05), (-0.56, 0.052, 0.20), (-0.42, 0.058, 0.35), (-0.28, 0.054, 0.50), (-0.14, 0.060, 0.65),
        (0.00, 0.058, 0.70), (0.14, 0.064, 0.70), (0.28, 0.062, 0.62), (0.42, 0.066, 0.50), (0.56, 0.062, 0.36), (0.70, 0.060, 0.22), (0.84, 0.054, 0.08),
    ):
        root_z = 1.10 - 0.30 * abs(x)
        lock((x + jitter(0.03), -0.80, root_z), lambda d, t, w=sway: (w, -0.5, -1.0), length + jitter(0.006), rng.uniform(0.0100, 0.0128), 0.0130, 0.0050)
        lock((x + 0.07, -0.62, root_z + 0.08), lambda d, t, w=sway: (w + 0.30, -0.7, -0.7), length, 0.0118, 0.0170, 0.0080)
    # Sides and back: short, thin and close to the head
    for sign in (-1, 1):
        for row in range(6):
            for column in range(11):
                angle = -0.86 + column * 0.245 + (row % 2) * 0.12 + jitter(0.05)
                z = 0.74 - row * 0.19 + jitter(0.04)
                # Leave the face, the ear and the nape free
                if (angle < -0.35 and z < 0.30) or (angle < 0.42 and z < 0.12) or z < -0.32:
                    continue
                lock(
                    (sign * math.cos(angle), math.sin(angle), z),
                    lambda d, t, g=jitter(0.3): (0, 0.40 + g, -1.0),
                    rng.uniform(0.034, 0.044), rng.uniform(0.0070, 0.0090), 0.0036 + 0.0050 * max(z, 0), rng.uniform(0.0, 0.0025), 6,
                )
    mesh = bpy.data.meshes.new('hair')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    obj = bpy.data.objects.new('hair', mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_head():
    s = Space((0, 0.096), (-0.116, 0.125), (-0.135, 0.128), 0.0016 if DRAFT else 0.0010)
    head, opening = head_field(s)
    skin = s.mesh(head, 'skin', triangles=9000 if DRAFT else 22000, smooth_steps=1)

    # Hair cap under the locks, so no scalp shows between them
    skull = ellipsoid(s, (0, 0.020, 0.034), (0.0725, 0.094, 0.084))
    hairline = side(s, [
        (-0.085, 0.096), (-0.062, 0.084), (-0.044, 0.062), (-0.026, 0.040), (-0.014, 0.014), (-0.008, 0.012), (0.004, 0.028),
        (0.030, 0.018), (0.046, -0.040), (0.13, -0.075), (0.13, 0.14), (-0.11, 0.14),
    ])
    cap = s.mesh(intersect(intersect(union(skull, head, 0.004) - 0.0032, hairline, 0.003), s.X - 0.0765, 0.002), 'hair_cap', triangles=2200)

    brow = intersect(head - 0.0015, front(s, [
        (0.0105, 0.0092), (0.0110, 0.0188), (0.0280, 0.0232), (0.0430, 0.0252), (0.0560, 0.0170), (0.0430, 0.0178), (0.0280, 0.0142),
    ]), 0.0016)
    brows = s.mesh(intersect(intersect(brow, -(head + 0.001)), s.Y + 0.03), 'brows', triangles=1200)
    # Lash line along the upper edge of the opening
    lash = intersect(np.abs(opening) - 0.0011, np.maximum(EYE[2] + 0.0008 - s.Z, np.abs(s.X - EYE[0]) - 0.0168))
    lash = intersect(lash, np.abs(ellipsoid(s, EYE, (EYE_RADIUS + 0.0018,) * 3)) - 0.0012, 0.0006)
    lashes = s.mesh(intersect(lash, s.Y - EYE[1]), 'lashes', triangles=900)

    lips = intersect(head - 0.0004, front(s, [
        (-0.0061, -0.0572), (0, -0.0586), (0.0061, -0.0572), (0.0130, -0.0588), (0.0205, -0.0622), (0.0272, -0.0650),
        (0.0205, -0.0692), (0.0130, -0.0726), (0.0060, -0.0742), (-0.0060, -0.0742),
    ]), 0.0008)
    lips = intersect(intersect(lips, -(head + 0.001)), s.Y + 0.05)
    lips = s.mesh(lips, 'lips', triangles=1400, smooth_steps=1)

    parts = {'skin': [skin], 'lips': [lips], 'hair': [cap, build_hair(), brows, lashes], 'eye': [], 'iris': [], 'pupil': [], 'glint': []}
    for sign in (-1, 1):
        centre = Vector((sign * EYE[0], EYE[1], EYE[2]))
        gaze = Vector((-sign * 0.03, -1, -0.02)).normalized()
        turn = gaze.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        for kind, radius, depth in (('eye', EYE_RADIUS, None), ('iris', 0.0094, 0.0002), ('pupil', 0.0046, 0.0004), ('glint', 0.0014, 0.0006)):
            if depth is None:
                bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=radius, location=centre)
            else:
                # Spherical cap lying on the eyeball
                bpy.ops.mesh.primitive_grid_add(x_subdivisions=8, y_subdivisions=8, size=2)
                mesh = bpy.context.object.data
                shift = Vector((0.0026, 0.0026, 0)) if kind == 'glint' else Vector()
                for v in mesh.vertices:
                    # Square grid pressed into a round disc
                    x, y = v.co.x, v.co.y
                    v.co.x, v.co.y = x * math.sqrt(1 - y * y / 2) * radius, y * math.sqrt(1 - x * x / 2) * radius
                    v.co += shift
                    v.co.z = math.sqrt(EYE_RADIUS**2 - v.co.x**2 - v.co.y**2) + depth
                mesh.transform(Matrix.Translation(centre) @ turn)
            bpy.context.object.data.shade_smooth()
            parts[kind].append(bpy.context.object)
    for group in parts.values():
        for obj in group:
            obj.data.transform(Matrix.Translation((0, HEAD_Y, EYE_LINE)) @ obj.matrix_world)
            obj.matrix_world = Matrix()
    return parts


# ---------------------------------------------------------------- preview

GREYS = {
    'suit': (0.045, 0.62, 0.0), 'armour': (0.17, 0.38, 0.25), 'skin': (0.50, 0.55, 0.0), 'lips': (0.33, 0.45, 0.0), 'hair': (0.03, 0.45, 0.0),
    'eye': (0.75, 0.2, 0.0), 'iris': (0.045, 0.2, 0.0), 'pupil': (0.004, 0.1, 0.0), 'glint': (1.0, 0.3, 0.0),
}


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
        'face': ((0, -1.9, 1.64), (0, 0, 1.635), 135, (900, 1000)),
        'face_turn': ((-1.15, -1.5, 1.66), (0, 0, 1.635), 135, (900, 1000)),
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
    for builder in ((build_head,) if '--head' in ARGS else (suit_and_armour, build_head)):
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


main()
