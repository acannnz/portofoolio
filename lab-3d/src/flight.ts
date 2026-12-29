import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { curve, type Key } from './curve';
import { cameraAt, PILOT, yawAt } from './director';
import { CUT, LAND, LAUNCH, LIFT, PROJECTS, projectAt, STOP, TOUCH } from './script';
import { AVENUE } from './world/city';

/**
 * Where he flies. Only the path is drawn by hand; how he lies in the air follows from it, the way it would for a man held up by jets:
 * the jets push along his body, and that push has to carry him, speed him up and beat the wind. So he hangs upright, tips forwards to
 * gain speed, lies flat when fast, banks into curves and swings his feet ahead to stop.
 */

/** Where he sits and stands at the edge of the roof, and which way: into the sun. */
const EDGE = new Vector3(0.95, 0, -2.40);
const OUTWARDS = MathUtils.degToRad(203);
/** Height of the middle of the body, which it turns around in the air. */
const MIDDLE = 0.95;
const G = 9.8;
const UP = new Vector3(0, 1, 0);
const STEP = 0.002;

/** How he hangs in the air at one moment, for the pose and the jets. */
export interface Air {
    /** Place of his soles, and how he is turned. */
    place: Vector3;
    turn: Quaternion;
    /** 0 upright, 1 lying flat on the air. */
    flat: number;
    /** 1 leaning back against his own speed. */
    brake: number;
    /** Metres per second at an easy scroll, and the push of the jets in g. */
    speed: number;
    push: number;
}

interface Track {
    from: number;
    to: number;
    /** Time and the middle of his body in metres. */
    keys: Key[];
    /** Which way he faces while he is slow, in radians: 0 towards the visitor's side. */
    facing: (time: number) => number;
    /** Story time per second at an easy scroll. */
    pace: number;
    /** How far the corners of the path are rounded, in story time. */
    soft: number;
    /** Stands on the ground before the first and after the last of these moments. */
    ground: [leaves: number, meets: number];
}

function opening(tall: boolean): Track {
    // Pulled in sideways to stay inside a tall window
    const reach = tall ? 0.5 : 1;
    const round: Key[] = [
        [LIFT, 0.95, MIDDLE, -2.40],
        [0.575, 0.95, 1.85, -2.45],
        [0.612, 0.80, 2.80, -3.0],
        [0.647, -0.4, 3.6, -5.0],
        [0.680, -3.5, 4.4, -7.8],
        [0.710, -6.1, 4.9, -10.4],
        [0.740, -5.9, 4.9, -13.5],
        [0.768, -2.7, 4.6, -15.0],
        [0.795, 0.7, 4.0, -13.6],
        [0.822, 1.9, 3.1, -10.5],
        [0.850, 1.7, 2.1, -7.0],
        [0.876, 1.3, 1.30, -4.3],
        [TOUCH, 0.98, MIDDLE, -2.30],
        [0.930, 0.80, MIDDLE, -0.95],
        [0.965, 0.68, MIDDLE, -0.10],
        [STOP, PILOT.x, MIDDLE, PILOT.z],
    ];
    return {
        from: LIFT,
        to: STOP,
        keys: round.map(([time, x, y, z]) => [time, time < TOUCH ? EDGE.x + (x - EDGE.x) * reach : x, y, z]),
        facing: (time) => MathUtils.lerp(OUTWARDS, yawAt(TOUCH) + Math.PI * 2, MathUtils.smoothstep(time, 0.70, 0.82)),
        pace: 0.13,
        soft: 0.009,
        ground: [LIFT, TOUCH],
    };
}

/** From the roof to the first board, from board to board, and up above the city. */
function city(tall: boolean): Track {
    const side = (index: number) => (index % 2 ? -1 : 1);
    const board = (index: number) => -66 - index * 50;
    // In front of the lower inner corner of the board
    const waiting = (index: number): [number, number, number] =>
        tall ? [AVENUE.x + side(index) * 4.3, 4.3, board(index) + 26.5] : [AVENUE.x - side(index) * 1.5, 5.75, board(index) + 14];
    const keys: Key[] = [
        [LAUNCH, PILOT.x, MIDDLE, PILOT.z],
        [2.980, tall ? 0.35 : 0.60, 1.95, 0.25],
        [3.010, tall ? -0.55 : 0.40, 4.2, -0.8],
        [3.044, tall ? -2.0 : -1.0, 6.3, -8],
        [3.080, -3.4, 7.4, -22],
        [3.120, -5.2, 7.0, -36],
    ];
    for (let i = 0; i < PROJECTS; i++) {
        const [x, y, z] = waiting(i);
        const at = projectAt(i);
        keys.push([at - 0.050, x, y, z], [at + 0.026, x, y + 0.04, z - 0.1]);
        // Past the open side of the board
        keys.push([at + 0.098, AVENUE.x - side(i) * 4.6, 7.6, board(i) + (tall ? 1 : -4)]);
    }
    const beside = (time: number, ahead: number, right: number, up: number): Key => {
        const { eye, look } = cameraAt(time, tall);
        const way = look.sub(eye).normalize();
        const across = new Vector3().crossVectors(way, UP).normalize();
        const over = new Vector3().crossVectors(across, way);
        const [x, y, z] = eye.addScaledVector(way, ahead).addScaledVector(across, right).addScaledVector(over, up);
        return [time, x, y, z];
    };
    const [ahead, right, up] = tall ? [8.2, 0.7, 0.4] : [6.6, 2.0, -0.6];
    keys.push(beside(4.12, 17, 2, 1.5), beside(4.24, 13, 2.2, 1), beside(4.37, ahead, right, up), beside(4.56, ahead, right, up), beside(4.75, ahead, right, up), beside(4.83, 10, right, up), beside(4.91, 24, 1.5, -1));
    return {
        from: LAUNCH,
        to: CUT,
        keys,
        facing: (time) => {
            // Turns to the city while he rises
            if (time < 3.1) return MathUtils.lerp(yawAt(LAUNCH), Math.PI, MathUtils.smoothstep(time, LAUNCH + 0.010, 3.012));
            if (time > 4.05) return MathUtils.degToRad(222);
            // Side-on to the visitor, so the arm that shows the board can be read
            const index = MathUtils.clamp(Math.round((time - projectAt(0)) / (projectAt(1) - projectAt(0))), 0, PROJECTS - 1);
            return Math.PI - side(index) * 1.02;
        },
        pace: 0.12,
        soft: 0.012,
        ground: [LAUNCH, 99],
    };
}

/** Out of the fog and down onto the roof, feet first. */
const coming: Track = {
    from: CUT,
    to: LAND,
    keys: [
        [CUT, PILOT.x - 0.2, 9.5, -4.2],
        [4.98, PILOT.x - 0.1, 5.2, -2.3],
        [5.03, PILOT.x, 2.5, -0.7],
        [5.065, PILOT.x, 1.35, 0.15],
        [LAND, PILOT.x, MIDDLE, PILOT.z],
    ],
    facing: () => yawAt(LAND),
    pace: 0.11,
    soft: 0.009,
    ground: [0, LAND],
};

interface Table {
    track: Track;
    middle: Vector3[];
    turn: Quaternion[];
    numbers: [flat: number, brake: number, speed: number, push: number][];
}

/** Bell-shaped average over neighbours; ends are held. */
const bell = (sigma: number) => {
    const reach = Math.ceil((sigma * 2.6) / STEP);
    const weights = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-0.5 * (((i - reach) * STEP) / sigma) ** 2));
    const total = weights.reduce((sum, value) => sum + value, 0);
    return { reach, weights: weights.map((value) => value / total) };
};

function fly(track: Track): Table {
    const { from, to, keys, facing, pace, ground } = track;
    const count = Math.round((to - from) / STEP) + 1;
    const time = (i: number) => from + i * STEP;
    const raw = (i: number) => curve(keys, MathUtils.clamp(time(i), from, to));
    const soft = bell(track.soft);
    // Two samples more at both ends, for the differences
    const middle = Array.from({ length: count + 4 }, (_, n) => {
        const out = new Vector3();
        // The bell narrows towards the ends, so he leaves and arrives exactly where the path says
        const i = n - 2;
        const room = Math.min(soft.reach, Math.max(0, Math.min(i, count - 1 - i)));
        let total = 0;
        for (let k = -room; k <= room; k++) {
            const weight = soft.weights[k + soft.reach];
            const [x, y, z] = raw(i + k);
            out.x += x * weight;
            out.y += y * weight;
            out.z += z * weight;
            total += weight;
        }
        return out.divideScalar(total);
    });

    const [velocity, change, thrust, lift, heading, axis, left, front] = Array.from({ length: 8 }, () => new Vector3());
    const basis = new Matrix4();
    const axes: Vector3[] = [];
    const speeds: number[] = [];
    const pushes: number[] = [];
    const lifts: Vector3[] = [];
    const ways: Vector3[] = [];
    for (let i = 0; i < count; i++) {
        const [a, b, c] = [middle[i + 1], middle[i + 2], middle[i + 3]];
        velocity.copy(c).sub(a).multiplyScalar(pace / (2 * STEP));
        change.copy(c).add(a).addScaledVector(b, -2).multiplyScalar((pace / STEP) ** 2);
        const speed = velocity.length();
        const now = time(i);
        const onAir = MathUtils.smoothstep(now, ground[0], ground[0] + 0.025) * (1 - MathUtils.smoothstep(now, ground[1] - 0.035, ground[1]));
        // What a body can take; the scroll may ask for more
        if (change.length() > 3.2 * G) change.setLength(3.2 * G);
        thrust.copy(change).addScaledVector(UP, G).addScaledVector(velocity, 0.11 * speed);
        // He banks, but never onto his side
        lift.copy(change).setY(0);
        if (lift.length() > 1.1 * G) lift.setLength(1.1 * G);
        lift.y = G;
        heading.set(velocity.x, 0, velocity.z);
        const level = heading.length();
        const moving = MathUtils.smoothstep(level, 2.5, 9) * onAir;
        heading.normalize().multiplyScalar(moving);
        const face = facing(now);
        heading.add(front.set(Math.sin(face), 0, Math.cos(face)).multiplyScalar(1 - moving)).normalize();
        axis.copy(thrust).normalize();
        // Never head down, and never further back than a man can brake
        const back = -axis.dot(heading);
        if (back > 0.5) axis.addScaledVector(heading, back - 0.5);
        // Slow he stays upright whatever the path asks for; only a dive goes head first
        const lowest = MathUtils.lerp(MathUtils.lerp(0.86, 0.16, MathUtils.smoothstep(level, 3, 11)), -0.85, MathUtils.smoothstep(-velocity.y, 6, 13));
        axis.y = Math.max(axis.y, lowest);
        axis.lerp(UP, 1 - onAir).normalize();
        axes.push(axis.clone());
        lifts.push(lift.clone().normalize());
        ways.push(heading.clone());
        speeds.push(speed);
        pushes.push((thrust.length() / G) * onAir);
    }

    // A body has mass: it turns a little later and softer than the push asks for
    const heavy = bell(0.0075);
    const blur = (list: Vector3[], i: number, out: Vector3) => {
        out.set(0, 0, 0);
        for (let k = -heavy.reach; k <= heavy.reach; k++) out.addScaledVector(list[MathUtils.clamp(i + k, 0, count - 1)], heavy.weights[k + heavy.reach]);
        return out.normalize();
    };
    const turn: Quaternion[] = [];
    const numbers: Table['numbers'] = [];
    for (let i = 0; i < count; i++) {
        blur(axes, i, axis);
        blur(lifts, i, lift);
        blur(ways, i, heading);
        const flat = MathUtils.smoothstep(axis.dot(heading), 0.35, 0.92);
        // Upright his chest points where he looks; lying, it points away from what holds him up, which is what banks him into a curve
        front.copy(heading).multiplyScalar(1 - 0.9 * flat).addScaledVector(lift, -1.2 * flat);
        left.crossVectors(axis, front).normalize();
        front.crossVectors(left, axis);
        turn.push(new Quaternion().setFromRotationMatrix(basis.makeBasis(left, axis, front)));
        const fast = MathUtils.smoothstep(speeds[i], 2, 7);
        numbers.push([flat, MathUtils.smoothstep(-axis.dot(heading), 0.04, 0.42) * fast, speeds[i], pushes[i]]);
    }
    return { track, middle: middle.slice(2, count + 2), turn, numbers };
}

const tables = new Map<string, Table>();
const tableAt = (time: number, tall: boolean): Table => {
    const name = time < 2 ? 'opening' : time < CUT ? 'city' : 'coming';
    const key = name + (tall && name !== 'coming');
    if (!tables.has(key)) tables.set(key, fly(name === 'opening' ? opening(tall) : name === 'city' ? city(tall) : coming));
    return tables.get(key)!;
};

const spare = new Vector3();
/** The middle of his body, also for the light his jets leave behind. */
export function middleAt(time: number, tall: boolean, out: Vector3): Vector3 {
    const { track, middle } = tableAt(time, tall);
    const place = (MathUtils.clamp(time, track.from, track.to) - track.from) / STEP;
    const i = Math.min(middle.length - 2, Math.floor(place));
    return out.copy(middle[i]).lerp(middle[i + 1], place - i);
}

/** Computed once, then read: the same moment always looks the same, forwards, backwards and at rest. */
export function airAt(time: number, tall: boolean, out: Air): Air {
    const { track, turn, numbers } = tableAt(time, tall);
    const place = (MathUtils.clamp(time, track.from, track.to) - track.from) / STEP;
    const i = Math.min(turn.length - 2, Math.floor(place));
    out.turn.copy(turn[i]).slerp(turn[i + 1], place - i);
    [out.flat, out.brake, out.speed, out.push] = numbers[i].map((value, n) => MathUtils.lerp(value, numbers[i + 1][n], place - i));
    middleAt(time, tall, out.place).sub(spare.copy(UP).applyQuaternion(out.turn).multiplyScalar(MIDDLE));
    return out;
}

/** Before the first flight he is at the edge. */
export const EDGE_PLACE = EDGE;
export const EDGE_YAW = OUTWARDS;
