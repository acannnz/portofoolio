import { MathUtils } from 'three';
import { between, curve, type Key } from './curve';
import { CUT, LAND, LAUNCH, LIFT, PLATE_COUNT, plateAt, PLATES_BACK, POWER, PROJECTS, projectAt, RISE, STOP, TOUCH } from './script';
import { flat, mixPose, PARTS, pose, unflat, type Pose } from './world/rig';

/**
 * What the pilot does, moment by moment. Angles as in world/rig.ts: turns are [forwards, to his left, to his right],
 * arm and leg numbers count outwards on both sides.
 */
const smooth = (value: number, from: number, to: number) => MathUtils.smoothstep(value, from, to);
const bump = (value: number, centre: number, width: number) => Math.exp(-(((value - centre) / width) ** 2));

// On the edge of the roof, side-on: right leg over the city, left foot up, an arm resting on that knee
const SITTING = pose({
    hips: [-0.15, -0.80, -0.21], pelvis: [-0.10, 0.80, 0.09], spine: [0.24, -0.06, 0.02], chest: [0.16, -0.12, 0.03], head: [-0.14, -0.36, 0],
    armL: { swing: 0.95, out: 0.10, elbow: 0.9, wrist: -1.1, flex: -0.6, x: 0.29, y: 0.505, z: 0.03, plant: 1 },
    armR: { swing: -0.55, out: 0.32, elbow: 0.2, flex: 1.25, x: 0.31, y: 0.085, z: -0.33, plant: 1 },
    legL: { x: 0, z: 0, toe: 0.55 }, legR: { x: -0.07, y: -0.38, z: 0.30, toe: -0.35, point: 0.35 },
});
// Looks down past his boot, then up at the sky
const PEERING = mixPose(SITTING, pose({
    ...SITTING, pelvis: [-0.04, 0.72, 0], spine: [0.30, -0.12, 0.01], chest: [0.20, -0.20, 0.02], head: [0.22, -0.50, -0.06],
}), 1);
// Made up his mind: chest over the foot, the hanging leg comes up onto the edge, both hands push
const GATHERING = pose({
    hips: [-0.10, -0.66, -0.14], pelvis: [0.34, 0.46, -0.06], spine: [0.34, -0.08, 0], chest: [0.20, -0.12, 0], head: [-0.30, -0.20, 0],
    armL: { swing: 0.95, out: 0.16, elbow: 0.8, wrist: -1.0, flex: 0.2, x: 0.24, y: 0.53, z: 0.06, plant: 1 },
    armR: { swing: -0.55, out: 0.32, elbow: 0.35, flex: 1.25, x: 0.31, y: 0.085, z: -0.31, plant: 1 },
    legL: { x: 0, z: 0, toe: 0.42 }, legR: { x: 0.02, y: 0.10, z: 0.05, toe: 0.05, point: 0.5 },
});
// The heaviest moment: hips leave the ground, the head stays low
const PUSHING = pose({
    hips: [0.05, -0.42, -0.10], pelvis: [0.62, 0.20, -0.05], spine: [0.38, -0.04, 0], chest: [0.20, -0.06, 0], head: [-0.46, -0.10, 0],
    armL: { swing: 0.85, out: 0.14, elbow: 0.55, wrist: -1.0, flex: 0.4, x: 0.20, y: 0.56, z: 0.09, plant: 0.9 },
    armR: { swing: 0.35, out: 0.22, elbow: 0.5 },
    legL: { x: 0, z: 0, toe: 0.32 }, legR: { x: 0.03, y: 0, z: -0.02, toe: 0.22 },
});
const UNFOLDING = pose({
    hips: [0.03, -0.12, -0.02], pelvis: [0.22, 0.06, 0.02], spine: [0.20, 0, 0], chest: [0.12, 0, 0], head: [-0.06, 0, 0],
    armL: { swing: 0.22, out: 0.10, elbow: 0.5 }, armR: { swing: 0.10, out: 0.12, elbow: 0.4 },
    legL: { x: 0, z: 0, toe: 0.26 }, legR: { x: 0.03, z: -0.02, toe: 0.24 },
});
// Up: takes a breath, weight on one leg, chest open to the sun
const STANDING = pose({
    hips: [0.035, -0.014, 0], pelvis: [-0.02, 0.04, 0.055], spine: [-0.05, 0, -0.05], chest: [-0.12, -0.02, -0.03], head: [-0.10, 0.03, 0.02],
    armL: { swing: -0.04, out: 0.12, twist: -0.1, elbow: 0.26 }, armR: { swing: 0.02, out: 0.10, twist: -0.1, elbow: 0.32 },
    legL: { x: 0, z: 0, toe: 0.24 }, legR: { x: 0.03, z: -0.02, toe: 0.26 },
});
// Palms down, jets lit, knees soft
const IGNITING = pose({
    hips: [0, -0.13, -0.03], pelvis: [0.22, 0, 0], spine: [0.12, 0, 0], chest: [0.08, 0, 0], head: [-0.24, 0, 0],
    armL: { swing: 0.06, out: 0.46, elbow: 0.22, flex: 0.95 }, armR: { swing: 0.06, out: 0.46, elbow: 0.22, flex: 0.95 },
    legL: { x: 0, z: 0, toe: 0.22 }, legR: { x: 0.03, z: -0.02, toe: 0.24 },
});
// Balancing on his own jets, never quite even
const HOVERING = pose({
    pelvis: [0.06, 0, 0.03], spine: [-0.04, 0, -0.03], chest: [-0.06, 0.05, 0], head: [0.10, 0.06, 0],
    armL: { swing: 0.02, out: 0.62, elbow: 0.20, flex: 0.80 }, armR: { swing: 0.16, out: 0.50, elbow: 0.34, flex: 0.95 },
    legL: { x: -0.01, y: 0.03, z: 0.03, point: 0.5, plant: 0 }, legR: { x: 0.01, y: 0.13, z: -0.07, point: 0.6, plant: 0 },
});
// Brakes in the air: chest up, legs swing through, palms against the direction of travel
const BRAKING = pose({
    pelvis: [-0.20, 0, 0], spine: [0.06, 0, 0], chest: [0.02, 0, 0], head: [0.24, 0.30, 0],
    armL: { swing: 0.55, out: 0.62, elbow: 0.45, flex: 0.9 }, armR: { swing: 0.05, out: 0.85, elbow: 0.35, flex: 0.9 },
    legL: { x: 0.04, y: 0.08, z: 0.22, point: 0.0, plant: 0 }, legR: { x: 0.0, y: 0.24, z: 0.02, point: 0.3, plant: 0 },
});
// Skids in sideways: left leg stretched out ahead, low over the right one, right hand dragging on the concrete
const SKIDDING = pose({
    hips: [-0.13, -0.50, -0.04], pelvis: [0.42, 0.10, 0.20], spine: [0.20, 0.10, 0.06], chest: [0.14, 0.16, 0.05], head: [-0.36, 0.26, -0.10],
    armL: { swing: 0.35, out: 1.15, twist: 0.1, elbow: 0.40, flex: 0.4 },
    armR: { swing: 0.10, out: 0.45, elbow: 0.25, flex: 0.7, x: 0.62, y: 0.075, z: 0.02, plant: 1 },
    legL: { x: 0.36, z: 0.14, toe: 0.55 }, legR: { x: 0.02, y: 0.03, z: -0.10, toe: 0.25, point: 0.25 },
});
// The last of the speed throws him over the front foot
const HALTING = pose({
    hips: [0.03, -0.46, 0.02], pelvis: [0.60, 0.04, 0.04], spine: [0.34, 0.02, 0], chest: [0.20, 0.02, 0], head: [-0.42, 0.06, 0],
    armL: { swing: 0.62, out: 0.42, elbow: 0.75 },
    armR: { swing: 0.40, out: 0.30, elbow: 0.30, flex: 0.7, x: 0.44, y: 0.075, z: 0.22, plant: 1 },
    legL: { x: 0.14, z: 0.18, toe: 0.32 }, legR: { x: 0.02, y: 0.05, z: -0.24, toe: 0.12, point: 0.8 },
});
// Reads the panel on his left forearm, the other hand on it
const READING = pose({
    hips: [-0.040, -0.016, 0], pelvis: [0, 0.06, -0.070], spine: [0.05, 0.04, 0.05], chest: [0.07, 0.10, 0.03], head: [0.34, 0.24, 0.03],
    armL: { swing: 0.40, out: 0.06, twist: -0.85, elbow: 1.15 }, armR: { swing: 0.52, out: 0.06, twist: -0.95, elbow: 1.22, wrist: 0.2 },
    legL: { x: 0.06, z: 0.10, toe: 0.32 }, legR: { x: 0.0, toe: 0.16 },
});
// Looks up from it at the visitor
const MEETING = mixPose(READING, pose({
    hips: [-0.045, -0.014, 0], pelvis: [0, 0.05, -0.075], spine: [0, 0.02, 0.06], chest: [-0.02, 0.04, 0.04], head: [0.02, -0.10, -0.06],
    armL: { swing: 0.10, out: -0.04, twist: -0.60, elbow: 1.05 }, armR: { swing: -0.38, out: 0.56, twist: -1.05, elbow: 1.22, wrist: 0.3 },
    legL: { x: 0.06, z: 0.10, toe: 0.32 }, legR: { x: 0.0, toe: 0.16 },
}), 1);
// Arms open, the suit lets go
const OPEN = pose({
    hips: [0, -0.030, 0.015], pelvis: [-0.03, 0, 0], spine: [-0.05, 0, 0], chest: [-0.12, 0, 0], head: [0.02, 0, 0],
    armL: { swing: 0.12, out: 0.10, twist: 0.35, elbow: 0.55, wrist: 0.7 }, armR: { swing: 0.12, out: 0.10, twist: 0.35, elbow: 0.55, wrist: 0.7 },
    legL: { x: 0.05, z: 0.05, toe: 0.22 }, legR: { x: 0.05, z: -0.04, toe: 0.26 },
});
// The plates come home: fists close, everything tightens
const ARMING = pose({
    hips: [0, -0.060, 0], pelvis: [0.06, 0, 0], spine: [0.08, 0, 0], chest: [0.10, 0, 0], head: [0.12, 0, 0],
    armL: { swing: 0.34, out: 0.24, twist: -0.35, elbow: 1.35 }, armR: { swing: 0.34, out: 0.24, twist: -0.35, elbow: 1.35 },
    legL: { x: 0.07, z: 0.06, toe: 0.25 }, legR: { x: 0.07, z: -0.06, toe: 0.30 },
});
// Head up while the visor wakes
const RECEIVING = pose({
    hips: [0, -0.020, 0], spine: [-0.04, 0, 0], chest: [-0.10, 0, 0], head: [-0.24, 0, 0],
    armL: { swing: 0.05, out: 0.16, twist: 0.2, elbow: 0.45 }, armR: { swing: 0.05, out: 0.16, twist: 0.2, elbow: 0.45 },
    legL: { x: 0.06, z: 0.05, toe: 0.22 }, legR: { x: 0.06, z: -0.05, toe: 0.28 },
});
const CROUCH = pose({
    hips: [0, -0.32, -0.10], pelvis: [0.42, 0, 0], spine: [0.24, 0, 0], chest: [0.16, 0, 0], head: [-0.62, 0, 0],
    armL: { swing: -0.75, out: 0.30, elbow: 0.45 }, armR: { swing: -0.75, out: 0.30, elbow: 0.45 },
    legL: { x: 0.07, z: 0.08, toe: 0.25 }, legR: { x: 0.07, z: -0.08, toe: 0.30 },
});
// Free legs from here on
const RISING = pose({
    pelvis: [-0.05, 0, 0], spine: [-0.05, 0, 0], chest: [-0.10, 0, 0], head: [-0.30, 0, 0],
    armL: { swing: -0.15, out: 0.05, elbow: 0.15 }, armR: { swing: -0.15, out: 0.05, elbow: 0.15 },
    legL: { x: -0.05, y: 0.02, z: -0.04, point: 0.75, plant: 0 }, legR: { x: -0.05, y: 0.10, z: 0.05, point: 0.75, plant: 0 },
});
// Flat out between two boards: the group is tipped forwards, the head looks where he is going
const FLYING = pose({
    pelvis: [0, 0, 0], spine: [-0.10, 0, 0], chest: [-0.16, 0, 0], head: [-0.85, 0, 0],
    armL: { swing: -0.30, out: 0.20, twist: 0.4, elbow: 0.12, flex: 0.75 }, armR: { swing: -0.24, out: 0.24, twist: 0.4, elbow: 0.20, flex: 0.75 },
    legL: { x: -0.06, y: 0.02, z: -0.05, point: 0.8, plant: 0 }, legR: { x: -0.05, y: 0.12, z: -0.16, point: 0.8, plant: 0 },
});
// Hanging in front of a board, one hand out to it. This one points with his right; mirrored for the other side
const SHOWING = pose({
    pelvis: [0.10, 0, 0.03], spine: [-0.04, -0.06, 0], chest: [-0.10, -0.14, 0.02], head: [-0.12, -0.20, 0],
    armL: { swing: 0.16, out: 0.20, twist: 0.2, elbow: 0.75 }, armR: { swing: 1.42, out: 0.32, twist: 0.1, elbow: 0.28, wrist: -0.3 },
    legL: { x: -0.02, y: 0.06, z: 0.02, point: 0.6, plant: 0 }, legR: { x: -0.01, y: 0.24, z: 0.02, point: 0.7, plant: 0 },
});
// Above the night city, arms crossed
const WATCHING = pose({
    pelvis: [0.05, 0.05, 0.03], spine: [-0.03, 0, -0.02], chest: [-0.08, 0.05, 0], head: [0.16, 0.16, 0.03],
    armL: { swing: 0.55, out: -0.10, twist: -1.05, elbow: 1.62 }, armR: { swing: 0.48, out: -0.06, twist: -1.10, elbow: 1.78 },
    legL: { x: -0.03, y: 0.03, z: 0.02, point: 0.55, plant: 0 }, legR: { x: -0.02, y: 0.16, z: 0.05, point: 0.65, plant: 0 },
});
// One knee and one fist on the roof
const LANDED = pose({
    hips: [0.0, -0.47, -0.06], pelvis: [0.55, 0.16, 0], spine: [0.30, 0.05, 0], chest: [0.22, 0.05, 0], head: [-0.35, 0, 0],
    armL: { swing: 0.40, out: 0.05, elbow: 0.75 }, armR: { swing: 0.90, out: 0.05, elbow: 0.10 },
    legL: { x: 0.06, z: 0.30, toe: 0.12 }, legR: { x: 0.03, y: 0.05, z: -0.34, point: 0.95 },
});
// A hand held out to the visitor
const INVITING = pose({
    hips: [0.045, -0.016, 0], pelvis: [0, 0.04, 0.070], spine: [0, 0, -0.06], chest: [-0.04, 0.02, -0.03], head: [0.0, 0.10, 0.07],
    armL: { swing: -0.38, out: 0.56, twist: -1.05, elbow: 1.22, wrist: 0.3 }, armR: { swing: 0.62, out: 0.14, twist: 0.20, elbow: 0.80, wrist: 1.2 },
    legL: { x: 0.0, toe: 0.14 }, legR: { x: 0.06, z: 0.12, toe: 0.34 },
});
/** Added on a click: his right hand goes up in greeting. */
export const GREETING: Partial<Pose['armR']> = { swing: 0.45, out: 0.50, twist: 0.35, elbow: 2.05, wrist: -1.2, flex: 0, plant: 0 };

const flip = ([x, y, z]: [number, number, number]): [number, number, number] => [x, -y, -z];
const mirrored = (from: Pose): Pose => ({
    hips: [-from.hips[0], from.hips[1], from.hips[2]], pelvis: flip(from.pelvis), spine: flip(from.spine), chest: flip(from.chest), head: flip(from.head),
    armL: from.armR, armR: from.armL, legL: from.legR, legR: from.legL,
});

const hop = (projectAt(1) - projectAt(0)) / 2;
/** Moments and poses; between two moments one eases into the next. */
const SCORE: [time: number, pose: Pose][] = [
    [0, SITTING], [0.06, SITTING], [0.13, PEERING], [RISE, SITTING],
    [0.268, GATHERING], [0.332, PUSHING], [0.394, UNFOLDING], [0.455, STANDING], [0.498, STANDING],
    [LIFT - 0.012, IGNITING], [LIFT + 0.022, HOVERING], [0.600, mirrored(HOVERING)],
    [0.634, FLYING], [0.785, FLYING],
    [0.838, BRAKING], [TOUCH, SKIDDING], [0.955, SKIDDING],
    [STOP, HALTING], [1.075, UNFOLDING],
    [1.15, READING], [1.34, READING],
    [1.50, MEETING], [1.80, MEETING],
    [1.92, READING], [1.98, READING],
    [2.06, OPEN], [PLATES_BACK, OPEN],
    [PLATES_BACK + 0.075, ARMING],
    [POWER - 0.075, RECEIVING], [POWER, RECEIVING],
    [LAUNCH - 0.012, CROUCH], [LAUNCH, CROUCH],
    [LAUNCH + 0.03, RISING], [LAUNCH + 0.09, FLYING],
    ...Array.from({ length: PROJECTS }, (_, i): [number, Pose][] => {
        const show = i % 2 ? mirrored(SHOWING) : SHOWING;
        return [[projectAt(i) - hop * 0.42, show], [projectAt(i) + hop * 0.40, show], [projectAt(i) + hop, FLYING]];
    }).flat(),
    [4.18, FLYING], [4.36, WATCHING], [4.78, WATCHING],
    [4.90, FLYING], [CUT, RISING],
    [LAND, LANDED], [LAND + 0.06, LANDED],
    [LAND + 0.15, UNFOLDING], [LAND + 0.25, RECEIVING],
    [LAND + 0.42, INVITING],
];

/** The same as numbers. A hand that is let go or about to be planted aims for the same spot as in the planted pose next to it. */
const NOTES: Key[] = SCORE.map(([time, now], index) => {
    const near = [SCORE[index - 1]?.[1], SCORE[index + 1]?.[1]];
    const aimed = (side: 'armL' | 'armR') => {
        const spot = now[side].plant ? undefined : near.find((other) => other?.[side].plant)?.[side];
        return spot ? { ...now[side], x: spot.x, y: spot.y, z: spot.z } : now[side];
    };
    return [time, ...flat({ ...now, armL: aimed('armL'), armR: aimed('armR') })];
});
/** Story time between one joint and the next: the hips start a move, the hands finish it. */
const LATE = 0.0032;

export function poseAt(time: number): Pose {
    return unflat(
        PARTS.map(({ late, loose }, part) => {
            const own = Math.min(NOTES[NOTES.length - 1][0], Math.max(0, time - late * LATE));
            let i = 0;
            while (i < NOTES.length - 2 && own >= NOTES[i + 1][0]) i++;
            return between(NOTES, i, part + 1, own, loose);
        }),
    );
}

/** Moves on top of the poses: he follows every plate that leaves, feels it go, and takes the hits when they return. */
export function react(now: Pose, time: number): Pose {
    const out = mixPose(now, now, 0);
    if (time > 2 && time < POWER) {
        for (let i = 0; i < PLATE_COUNT; i++) {
            const side = i % 2 ? 1 : -1; // odd plates leave on his left
            const here = bump(time, plateAt(i) + 0.05, 0.045);
            const kick = bump(time, plateAt(i) + 0.012, 0.014);
            const low = i >= 4 ? 1 : i >= 2 ? 0.3 : 0;
            out.head[1] += side * 0.55 * here;
            out.head[0] += 0.25 * low * here;
            out.chest[1] += side * (0.20 * here - 0.14 * kick);
            out.spine[2] -= side * 0.05 * here;
            out.hips[0] += side * 0.022 * here;
            const arm = side > 0 ? out.armL : out.armR;
            arm.out += 0.20 * here + 0.12 * kick;
            arm.swing += 0.28 * here;
            arm.elbow -= 0.20 * here;
        }
        const hit = bump(time, PLATES_BACK + 0.085, 0.016);
        out.hips[1] -= 0.045 * hit;
        out.chest[0] += 0.12 * hit;
    }
    // The visor wakes, and he with it
    out.head[0] += 0.20 * bump(time, POWER, 0.010);
    return out;
}

const VISOR: Key[] = [[2.0, 1], [2.08, 0.03], [POWER - 0.034, 0.03], [POWER - 0.028, 0.8], [POWER - 0.021, 0.08], [POWER - 0.012, 1.9], [POWER + 0.03, 1]];
/** Light in the visor: it sleeps while the armour is apart, and stutters awake once every plate is home. */
export const visorAt = (time: number) => curve(VISOR, time)[0];

/** 1 standing on the roof, 0 flying. */
export const grounded = (time: number) => {
    if (time < LIFT || time > LAND) return 1;
    if (time < TOUCH) return 0;
    return time < CUT ? 1 - smooth(time, LAUNCH, LAUNCH + 0.02) : smooth(time, LAND - 0.02, LAND);
};
const THRUST: Key[] = [
    [LIFT - 0.030, 0], [LIFT, 1.25], [0.58, 0.8], [0.605, 0.85], [0.63, 1.7], [0.69, 1.1], [0.79, 0.9], [0.838, 1.4], [TOUCH - 0.004, 0.7], [TOUCH + 0.004, 0],
    [LAUNCH - 0.03, 0], [LAUNCH + 0.01, 1.25], [3.05, 1.25], [3.12, 0.92],
];
const PALMS: Key[] = [
    [LIFT - 0.045, 0], [LIFT - 0.015, 0.9], [0.600, 1.0], [0.64, 0.25], [0.79, 0.25], [0.835, 1.5], [TOUCH - 0.006, 0.8], [TOUCH, 0],
    [LAUNCH - 0.02, 0], [LAUNCH, 1.0], [3.03, 1.0], [3.10, 0.2], [CUT - 0.01, 0.2], [CUT, 1.0], [LAND - 0.03, 1.0], [LAND, 0],
];
export const thrustAt = (time: number) => {
    if (time > LAND) return 0;
    if (time > CUT) return 0.9 * (1 - smooth(time, LAND - 0.03, LAND));
    return time < 3.12 ? curve(THRUST, time)[0] : 0.42 + 0.5 * cruising(time);
};
export const palmsAt = (time: number) => curve(PALMS, time)[0];

/** 1 at full speed between two boards, 0 hanging in front of one. */
export function cruising(time: number): number {
    if (time > 4.3 && time < 4.8) return 0;
    if (time >= 4.8) return smooth(time, 4.8, 4.88);
    let hang = smooth(time, 4.2, 4.3);
    for (let i = 0; i < PROJECTS; i++) hang = Math.max(hang, smooth(time, projectAt(i) - hop * 0.85, projectAt(i) - hop * 0.40) * (1 - smooth(time, projectAt(i) + hop * 0.38, projectAt(i) + hop * 0.80)));
    return 1 - hang;
}

export interface Flight {
    /** Place in front of the camera in metres: right, up, ahead. */
    right: number;
    up: number;
    ahead: number;
    /** Heading against the camera's (0 flies away from the visitor), tip forwards, roll to the right. */
    yaw: number;
    pitch: number;
    roll: number;
    /** 0 still on his way up from the roof, 1 with the camera. */
    joined: number;
}

export function flightAt(time: number, tall: boolean): Flight {
    const speed = cruising(time);
    let right = 0;
    let turn = 0;
    for (let i = 0; i < PROJECTS; i++) {
        const side = i % 2 ? -1 : 1; // the board hangs on this side
        const here = bump(time, projectAt(i), hop * 0.95);
        right += side * here * (tall ? 0.75 : -0.35);
        turn += side * here;
    }
    const later = smooth(time, 4.14, 4.36);
    right = MathUtils.lerp(right, tall ? 0.7 : 2.0, later);
    // Between boards he swings across the avenue, so he leans into the curve
    const lean = Math.sin(((time - projectAt(0)) / (hop * 2)) * Math.PI) * (time < 4 ? 1 : 0);
    return {
        right,
        up: MathUtils.lerp(tall ? -0.55 : -1.62, tall ? 0.15 : -0.85, later) + 0.75 * speed * (1 - later),
        ahead: (tall ? 8.2 : 6.4) + 3.2 * speed,
        yaw: MathUtils.lerp(-turn * 0.55, 0.42, later),
        pitch: 1.15 * speed + 0.10,
        roll: speed * Math.cos(((time - projectAt(0)) / (hop * 2)) * Math.PI) * 0.75 * (time < 4 ? 1 : 0) + lean * 0.05,
        joined: smooth(time, LAUNCH + 0.02, 3.115),
    };
}
