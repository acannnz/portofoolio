import { MathUtils } from 'three';
import { between, curve, type Key } from './curve';
import type { Air } from './flight';
import { CUT, LAND, LAUNCH, LIFT, PLATES_BACK, POWER, PROJECTS, projectAt, RISE, STOP, TOUCH } from './script';
import { flat, mixPose, PARTS, pose, unflat, type Arm, type Pose } from './world/rig';

/**
 * What the pilot does, moment by moment. Angles as in world/rig.ts: turns are [forwards, to his left, to his right],
 * arm and leg numbers count outwards on both sides. Every move has a reason; between moves he holds still.
 * Check changes with preview/tembus.js: no hand may pass through the body.
 */
const smooth = (value: number, from: number, to: number) => MathUtils.smoothstep(value, from, to);

// On the edge of the roof, side-on: right leg over the city, left foot up, an arm resting on that knee
const SITTING = pose({
    hips: [-0.15, -0.80, -0.21], pelvis: [-0.10, 0.80, 0.09], spine: [0.24, -0.06, 0.02], chest: [0.16, -0.12, 0.03], head: [-0.14, -0.36, 0],
    armL: { swing: 0.95, out: 0.22, elbow: 0.9, wrist: -1.1, flex: -0.6, x: 0.315, y: 0.525, z: 0.035, plant: 1 },
    armR: { swing: -0.50, out: 0.46, elbow: 0.2, flex: 1.25, x: 0.44, y: 0.085, z: -0.24, plant: 1 },
    legL: { x: 0, z: 0, toe: 0.55 }, legR: { x: -0.07, y: -0.38, z: 0.30, toe: -0.35, point: 0.35 },
});
// Looks down past his boot, then up at the sky
const PEERING = mixPose(SITTING, pose({
    ...SITTING, pelvis: [-0.04, 0.72, 0], spine: [0.30, -0.12, 0.01], chest: [0.20, -0.20, 0.02], head: [0.22, -0.50, -0.06],
}), 1);
// Made up his mind: chest towards the foot, the hanging leg comes up onto the edge, a hand on the roof and a hand on the knee push
const GATHERING = pose({
    hips: [-0.10, -0.64, -0.17], pelvis: [0.22, 0.46, -0.04], spine: [0.24, -0.08, 0], chest: [0.14, -0.12, 0], head: [-0.20, -0.20, 0],
    armL: { swing: 0.80, out: 0.30, elbow: 0.8, wrist: -0.6, flex: 0.5, x: 0.31, y: 0.585, z: 0.07, plant: 1 },
    armR: { swing: -0.45, out: 0.46, elbow: 0.3, flex: 1.25, x: 0.43, y: 0.095, z: -0.22, plant: 1 },
    legL: { x: 0, z: 0, toe: 0.42 }, legR: { x: 0.02, y: 0.10, z: 0.05, toe: 0.05, point: 0.5 },
});
// The heaviest moment: hips leave the ground, his weight on the hand on his knee; the other arm just hangs
const PUSHING = pose({
    hips: [0.02, -0.38, -0.15], pelvis: [0.48, 0.20, -0.02], spine: [0.24, -0.04, 0], chest: [0.12, -0.06, 0], head: [-0.34, -0.10, 0],
    armL: { swing: 0.75, out: 0.34, elbow: 0.7, wrist: -0.3, flex: 0.9, x: 0.375, y: 0.545, z: 0.20, plant: 1 },
    armR: { swing: 0.55, out: 0.24, elbow: 0.30 },
    legL: { x: 0, z: 0, toe: 0.32 }, legR: { x: 0.03, y: 0, z: -0.02, toe: 0.22 },
});
const UNFOLDING = pose({
    hips: [0.02, -0.13, -0.05], pelvis: [0.22, 0.06, 0.01], spine: [0.12, 0, 0], chest: [0.05, 0, 0], head: [-0.10, 0, 0],
    armL: { swing: 0.24, out: 0.20, elbow: 0.34 }, armR: { swing: 0.20, out: 0.19, elbow: 0.34 },
    legL: { x: 0.01, z: 0.01, toe: 0.28 }, legR: { x: 0.03, z: -0.02, toe: 0.24 },
});
// Up: weight on both legs, chest open. How he stands whenever nothing asks for more
const STANDING = pose({
    hips: [0.012, -0.012, 0], pelvis: [-0.01, 0.02, 0.018], spine: [-0.02, 0, -0.014], chest: [-0.07, 0, -0.008], head: [0.02, 0, 0],
    armL: { swing: 0.02, out: 0.20, twist: -0.15, elbow: 0.30 }, armR: { swing: 0.04, out: 0.19, twist: -0.15, elbow: 0.34 },
    legL: { x: 0.035, z: 0.03, toe: 0.24 }, legR: { x: 0.035, z: -0.02, toe: 0.26 },
});
// Knees bend, palms down, jets lit: the push comes from the legs first
const IGNITING = pose({
    hips: [0, -0.17, -0.05], pelvis: [0.26, 0, 0], spine: [0.10, 0, 0], chest: [0.06, 0, 0], head: [-0.26, 0, 0],
    armL: { swing: -0.10, out: 0.42, elbow: 0.24, flex: 0.95 }, armR: { swing: -0.10, out: 0.42, elbow: 0.24, flex: 0.95 },
    legL: { x: 0.035, z: 0.03, toe: 0.22 }, legR: { x: 0.035, z: -0.02, toe: 0.24 },
});
// The front foot meets the roof first, the arm on that side out for balance, the other hand on its way down
const MEETING = pose({
    hips: [-0.06, -0.20, -0.05], pelvis: [0.12, 0.10, 0.10], spine: [0.10, 0.08, 0.04], chest: [0.08, 0.10, 0.04], head: [-0.10, 0.24, -0.06],
    armL: { swing: 0.45, out: 0.95, elbow: 0.40, flex: 0.6 }, armR: { swing: 0.25, out: 0.55, elbow: 0.35, flex: 0.7 },
    legL: { x: 0.30, z: 0.14, toe: 0.50 }, legR: { x: 0.02, y: 0.02, z: -0.08, toe: 0.25, point: 0.15 },
});
// Skids sideways: left leg stretched out ahead, low over the right one, right hand dragging on the concrete
const SKIDDING = pose({
    hips: [-0.13, -0.50, -0.04], pelvis: [0.42, 0.10, 0.20], spine: [0.20, 0.10, 0.06], chest: [0.14, 0.16, 0.05], head: [-0.36, 0.26, -0.10],
    armL: { swing: 0.35, out: 1.05, twist: 0.1, elbow: 0.40, flex: 0.4 },
    armR: { swing: 0.10, out: 0.45, elbow: 0.25, flex: 0.7, x: 0.62, y: 0.075, z: 0.02, plant: 1 },
    legL: { x: 0.36, z: 0.14, toe: 0.55 }, legR: { x: 0.02, y: 0.03, z: -0.10, toe: 0.25, point: 0.25 },
});
// The last of the speed goes into the front knee
const HALTING = pose({
    hips: [0.02, -0.46, 0.0], pelvis: [0.52, 0.04, 0.05], spine: [0.28, 0.02, 0], chest: [0.16, 0.02, 0], head: [-0.42, 0.06, 0],
    armL: { swing: 0.35, out: 0.62, elbow: 0.45 },
    armR: { swing: 0.30, out: 0.36, elbow: 0.30, flex: 0.7, x: 0.50, y: 0.075, z: 0.18, plant: 1 },
    legL: { x: 0.16, z: 0.18, toe: 0.34 }, legR: { x: 0.02, y: 0.05, z: -0.22, toe: 0.12, point: 0.7 },
});
const RISING = pose({
    hips: [0.02, -0.18, -0.04], pelvis: [0.30, 0.02, 0.02], spine: [0.18, 0, 0], chest: [0.10, 0, 0], head: [-0.20, 0, 0],
    armL: { swing: 0.10, out: 0.32, elbow: 0.42 }, armR: { swing: 0.12, out: 0.34, elbow: 0.42 },
    legL: { x: 0.08, z: 0.08, toe: 0.28 }, legR: { x: 0.03, z: -0.10, toe: 0.24 },
});
// Arms open, palms to the visitor, the suit lets go
const OPEN = pose({
    hips: [0, -0.016, 0], pelvis: [-0.02, 0, 0], spine: [-0.03, 0, 0], chest: [-0.10, 0, 0], head: [0.03, 0, 0],
    armL: { swing: 0.10, out: 0.40, twist: 0.35, elbow: 0.35, wrist: 0.7 }, armR: { swing: 0.10, out: 0.40, twist: 0.35, elbow: 0.35, wrist: 0.7 },
    legL: { x: 0.05, z: 0.03, toe: 0.24 }, legR: { x: 0.05, z: -0.02, toe: 0.26 },
});
// Down from the sky on his jets: the knees take what is left
const SETTLING = pose({
    hips: [0, -0.24, -0.08], pelvis: [0.34, 0, 0], spine: [0.16, 0, 0], chest: [0.08, 0, 0], head: [-0.34, 0, 0],
    armL: { swing: 0.02, out: 0.50, elbow: 0.32, flex: 0.7 }, armR: { swing: 0.02, out: 0.50, elbow: 0.32, flex: 0.7 },
    legL: { x: 0.06, z: 0.08, toe: 0.26 }, legR: { x: 0.05, z: -0.10, toe: 0.26 },
});

// In the air: upright on his jets, palms pushing down, one knee a little higher
const HANGING = pose({
    pelvis: [0.02, 0, 0], spine: [-0.02, 0, 0], chest: [-0.05, 0, 0], head: [0.06, 0, 0],
    armL: { swing: 0.04, out: 0.44, elbow: 0.26, flex: 0.95 }, armR: { swing: 0.04, out: 0.44, elbow: 0.26, flex: 0.95 },
    legL: { x: -0.03, y: 0.02, z: 0.02, point: 0.30, plant: 0 }, legR: { x: -0.03, y: 0.10, z: 0.04, point: 0.38, plant: 0 },
});
// Fast: one line from helmet to boots, arms back along the body, soles pointing where he came from
const DARTING = pose({
    spine: [-0.06, 0, 0], chest: [-0.12, 0, 0], head: [-0.78, 0, 0],
    armL: { swing: -0.16, out: 0.03, elbow: 0.06, flex: 0.30 }, armR: { swing: -0.16, out: 0.03, elbow: 0.06, flex: 0.30 },
    legL: { x: -0.10, y: 0.0, z: -0.02, point: 0.22, plant: 0 }, legR: { x: -0.10, y: 0.015, z: -0.05, point: 0.22, plant: 0 },
});
// Stopping: feet first, both palms against the air ahead
const BRAKING = pose({
    pelvis: [-0.06, 0, 0], spine: [0.12, 0, 0], chest: [0.08, 0, 0], head: [0.20, 0, 0],
    armL: { swing: 0.80, out: 0.42, elbow: 0.40, flex: 1.0 }, armR: { swing: 0.80, out: 0.42, elbow: 0.40, flex: 1.0 },
    legL: { x: -0.01, y: 0.05, z: 0.20, point: -0.05, plant: 0 }, legR: { x: -0.01, y: 0.16, z: 0.12, point: 0.05, plant: 0 },
});
/** The arm nearest to the visitor, held out to a board. */
const SHOWING: Partial<Arm> = { swing: 1.30, out: 0.16, twist: 0, elbow: 0.20, wrist: -0.9, flex: 0 };

/** Added on a click: his right hand goes up in greeting. */
export const GREETING: Partial<Pose['armR']> = { swing: 0.45, out: 0.50, twist: 0.35, elbow: 2.05, wrist: -1.2, flex: 0, plant: 0 };

/** Moments on the ground and poses; between two moments one eases into the next. What he does in the air follows from the flight. */
const SCORE: [time: number, pose: Pose][] = [
    [0, SITTING], [0.06, SITTING], [0.13, PEERING], [RISE, SITTING],
    [0.268, GATHERING], [0.332, PUSHING], [0.394, UNFOLDING], [0.455, STANDING], [0.495, STANDING],
    [LIFT - 0.010, IGNITING], [LIFT + 0.02, STANDING],
    [TOUCH - 0.012, MEETING], [TOUCH + 0.030, SKIDDING], [0.970, SKIDDING],
    [STOP, HALTING], [1.085, RISING], [1.170, STANDING], [1.98, STANDING],
    [2.055, OPEN], [PLATES_BACK + 0.10, OPEN],
    [POWER - 0.06, STANDING], [POWER, STANDING],
    [LAUNCH - 0.008, IGNITING], [LAUNCH + 0.02, STANDING],
    [LAND - 0.015, SETTLING], [LAND + 0.03, SETTLING], [LAND + 0.17, STANDING],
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

function onGround(time: number): Pose {
    return unflat(
        PARTS.map(({ late }, part) => {
            const own = Math.min(NOTES[NOTES.length - 1][0], Math.max(0, time - late * LATE));
            let i = 0;
            while (i < NOTES.length - 2 && own >= NOTES[i + 1][0]) i++;
            return between(NOTES, i, part + 1, own);
        }),
    );
}

/** 1 in the air, 0 with his weight on the roof. */
export const flying = (time: number) =>
    time < 2
        ? smooth(time, LIFT, LIFT + 0.030) * (1 - smooth(time, TOUCH - 0.056, TOUCH - 0.006))
        : time < CUT
          ? smooth(time, LAUNCH, LAUNCH + 0.025)
          : 1 - smooth(time, LAND - 0.035, LAND - 0.004);

/** How much he shows board `index`: while he waits in front of it. */
const showing = (time: number, index: number) => smooth(time, projectAt(index) - 0.050, projectAt(index) - 0.018) * (1 - smooth(time, projectAt(index) + 0.006, projectAt(index) + 0.034));

export function poseAt(time: number, air: Air): Pose {
    const aloft = flying(time);
    if (aloft <= 0) return onGround(time);
    let now = mixPose(mixPose(HANGING, DARTING, air.flat), BRAKING, air.brake * (1 - air.flat));
    for (let i = 0; i < PROJECTS; i++) {
        const here = time > 3 && time < 4.1 ? showing(time, i) : 0;
        if (!here) continue;
        // The board hangs to the right of the even ones
        const side = i % 2 ? 'armL' : 'armR';
        now[side] = mixPose(now[side], { ...now[side], ...SHOWING }, here);
        now.head[1] += (i % 2 ? 1 : -1) * 0.12 * here;
    }
    if (aloft < 1) now = mixPose(onGround(time), now, aloft);
    return now;
}

const VISOR: Key[] = [[2.0, 1], [2.08, 0.03], [POWER - 0.034, 0.03], [POWER - 0.028, 0.8], [POWER - 0.021, 0.08], [POWER - 0.012, 1.9], [POWER + 0.03, 1]];
/** Light in the visor: it sleeps while the armour is apart, and stutters awake once every plate is home. */
export const visorAt = (time: number) => curve(VISOR, time)[0];

/** 1 with his feet on the roof, 0 flying. */
export const grounded = (time: number) => (time < LIFT || time > LAND || (time > TOUCH && time < LAUNCH) ? 1 : 0);

/** The jets under his boots: lit just before he leaves the ground, as strong as the flight asks for. */
export const thrustAt = (time: number, air: Air) => {
    const lit = smooth(time, LIFT - 0.030, LIFT) * (1 - smooth(time, TOUCH - 0.012, TOUCH)) + smooth(time, LAUNCH - 0.030, LAUNCH) * (1 - smooth(time, LAND - 0.020, LAND));
    return lit * Math.min(1.7, 0.45 + 0.42 * Math.max(1, air.push));
};
/** The jets in his palms steer and stop him; flat out they only trail. */
export const palmsAt = (time: number, air: Air) => {
    const lit = smooth(time, LIFT - 0.045, LIFT - 0.010) * (1 - smooth(time, TOUCH - 0.012, TOUCH)) + smooth(time, LAUNCH - 0.035, LAUNCH - 0.005) * (1 - smooth(time, LAND - 0.020, LAND));
    return lit * (0.95 - 0.65 * air.flat + 0.7 * air.brake);
};
