import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { curve, type Key } from './curve';
import { PILOT, yawAt } from './director';
import { LIFT, STOP, TOUCH } from './script';

/** Where he stands at the edge of the roof, and which way: into the sun. */
const EDGE = new Vector3(0.95, 0, -2.40);
const OUTWARDS = MathUtils.degToRad(203);
const TOUCHDOWN = new Vector3(0.98, 0, -2.30);
/** Height of the middle of the body, which it turns around in the air. */
export const MIDDLE = 0.95;

/** The round past the name: time and the middle of his body in metres. */
const ROUND: Key[] = [
    [LIFT, EDGE.x, MIDDLE, EDGE.z],
    [0.565, 0.93, 2.25, -2.58],
    [0.598, 0.80, 2.70, -2.95],
    [0.628, -0.7, 4.0, -6.4],
    [0.662, -5.2, 6.7, -13],
    [0.696, -9.4, 7.6, -17.5],
    [0.730, -7.0, 7.4, -21.5],
    [0.760, -0.6, 5.8, -20],
    [0.792, 3.1, 3.8, -13.6],
    [0.828, 2.6, 2.15, -7.6],
    [0.866, 1.6, 1.30, -4.2],
    [TOUCH, TOUCHDOWN.x, MIDDLE, TOUCHDOWN.z],
];
/** Metres per unit of story time, turned into metres per second at an easy scroll. */
const PACE = 0.28;
const UP = new Vector3(0, 1, 0);

/** `reach` pulls the round in sideways, so it stays inside a tall window. */
const at = (time: number, out: Vector3, reach: number) => {
    const [x, y, z] = curve(ROUND, time, true);
    return out.set(EDGE.x + (x - EDGE.x) * reach, y, z);
};

const [before, here, after] = [new Vector3(), new Vector3(), new Vector3()];
const [velocity, push, heading, axis, left, front] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const basis = new Matrix4();
const level = new Quaternion();

/** Until he stands in front of the visitor: where his feet are, and how he is turned. */
export function openingAt(time: number, place: Vector3, turn: Quaternion, reach: number): void {
    if (time <= LIFT) {
        place.copy(EDGE);
        turn.setFromAxisAngle(UP, OUTWARDS);
        return;
    }
    if (time >= TOUCH) {
        // Friction takes the speed off
        const gone = MathUtils.clamp((time - TOUCH) / (STOP - TOUCH), 0, 1);
        place.copy(TOUCHDOWN).lerp(PILOT, 1 - (1 - gone) ** 2.6);
        turn.setFromAxisAngle(UP, yawAt(time));
        return;
    }
    const step = 0.006;
    at(time - step, before, reach);
    at(time, here, reach);
    at(time + step, after, reach);
    velocity.copy(after).sub(before).multiplyScalar(PACE / (2 * step));
    push.copy(after).add(before).addScaledVector(here, -2).multiplyScalar((PACE / step) ** 2 / 9.8);
    // Slow, he stands on his jets; fast, he lies along his path; before the roof he sits up. He leans into every curve and against every stop
    const fast = MathUtils.smoothstep(velocity.length(), 2.5, 22) * (1 - 0.85 * MathUtils.smoothstep(time, 0.795, 0.872));
    const [start, end] = [MathUtils.smoothstep(time, LIFT, LIFT + 0.02), 1 - MathUtils.smoothstep(time, TOUCH - 0.040, TOUCH - 0.004)];
    push.multiplyScalar(0.55);
    if (push.length() > 0.8) push.setLength(0.8);
    axis.copy(UP).multiplyScalar(1 - 0.92 * fast).add(push).addScaledVector(velocity.clone().normalize(), fast * 1.1);
    axis.lerp(UP, 1 - start * end).normalize();
    const waiting = time < 0.66 ? OUTWARDS : yawAt(TOUCH);
    heading.set(velocity.x, 0, velocity.z).normalize().multiplyScalar(fast * end);
    heading.add(front.set(Math.sin(waiting), 0, Math.cos(waiting)).multiplyScalar(1 - fast * end)).normalize();
    left.crossVectors(UP, heading);
    left.addScaledVector(axis, -left.dot(axis)).normalize();
    front.crossVectors(left, axis);
    turn.setFromRotationMatrix(basis.makeBasis(left, axis, front));
    // Hands over to the ground without a jump
    if (end < 0.02) turn.slerp(level.setFromAxisAngle(UP, yawAt(TOUCH)), 1);
    place.copy(here).sub(axis.multiplyScalar(MIDDLE));
}

/** A point on the round, for the trail of light he leaves behind. */
export const onRound = (time: number, out: Vector3, reach: number) => at(MathUtils.clamp(time, LIFT, TOUCH), out, reach);
