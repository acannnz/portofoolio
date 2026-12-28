import { Bone, Euler, MathUtils, Matrix4, Object3D, Quaternion, Skeleton, Vector3 } from 'three';

/** Joints of the standing pilot in metres, from tools/build_pilot.py: x to his left, y up, z forward. */
const JOINTS = {
    hips: [0, 0.94, 0],
    spine: [0, 1.06, 0],
    chest: [0, 1.22, 0],
    head: [0, 1.545, -0.01],
    shoulder: [0.188, 1.415, -0.008],
    elbow: [0.258, 1.145, -0.026],
    wrist: [0.296, 0.915, 0.022],
    hip: [0.088, 0.9, -0.005],
    knee: [0.152, 0.485, 0.012],
    ankle: [0.19, 0.095, -0.025],
} as const;

const at = (name: keyof typeof JOINTS, side = 1) => new Vector3(JOINTS[name][0] * side, JOINTS[name][1], JOINTS[name][2]);

/** Angles in radians. Sideways values count outwards for both sides, so the same numbers mirror the pose. */
export interface Arm {
    /** Upper arm: forwards and up, away from the body, and turned around its own length. */
    swing: number;
    out: number;
    twist: number;
    /** Bend of the elbow, turn of the hand inwards, and the hand bent back so the palm faces down. */
    elbow: number;
    wrist: number;
    flex: number;
    /** Where the wrist is held, from the pilot's origin: outwards, up, forwards. */
    x: number;
    y: number;
    z: number;
    /** 1 the wrist stays where it is told (on a knee, on the ground), 0 the arm hangs from the shoulder. */
    plant: number;
}

export interface Leg {
    /** Where the foot stands, relative to its place in the standing pose: outwards, up, forwards. */
    x: number;
    y: number;
    z: number;
    /** Toes outwards, and toes down. */
    toe: number;
    point: number;
    /** 1 the foot stays where it is told, 0 the leg hangs from the hips. */
    plant: number;
}

export interface Pose {
    /** Shift of the hips, and turns around x (forwards), y (to his left) and z (to his right). */
    hips: [x: number, y: number, z: number];
    pelvis: [number, number, number];
    spine: [number, number, number];
    chest: [number, number, number];
    head: [number, number, number];
    armL: Arm;
    armR: Arm;
    legL: Leg;
    legR: Leg;
}

type Loose<T> = { [K in keyof T]?: T[K] extends number[] ? T[K] : Partial<T[K]> };

const ARM: Arm = { swing: 0, out: 0, twist: 0, elbow: 0, wrist: 0, flex: 0, x: 0, y: 0, z: 0, plant: 0 };
const LEG: Leg = { x: 0, y: 0, z: 0, toe: 0, point: 0, plant: 1 };

export const pose = (parts: Loose<Pose>): Pose => ({
    hips: parts.hips ?? [0, 0, 0],
    pelvis: parts.pelvis ?? [0, 0, 0],
    spine: parts.spine ?? [0, 0, 0],
    chest: parts.chest ?? [0, 0, 0],
    head: parts.head ?? [0, 0, 0],
    armL: { ...ARM, ...parts.armL },
    armR: { ...ARM, ...parts.armR },
    legL: { ...LEG, ...parts.legL },
    legR: { ...LEG, ...parts.legR },
});

/** Every number of a pose on its way from a to b. */
export function mixPose<T>(a: T, b: T, amount: number): T {
    if (typeof a === 'number') return (a + ((b as number) - a) * amount) as T;
    if (Array.isArray(a)) return a.map((value, index) => mixPose(value, (b as unknown[])[index], amount)) as T;
    return Object.fromEntries(Object.entries(a as object).map(([key, value]) => [key, mixPose(value, (b as Record<string, unknown>)[key], amount)])) as T;
}

const ARM_KEYS = Object.keys(ARM) as (keyof Arm)[];
const LEG_KEYS = Object.keys(LEG) as (keyof Leg)[];

interface Part {
    /** How late this value follows the hips, in steps of a few hundredths of a second. */
    late: number;
    /** Name of the spring in follow.ts; none for places and plants. */
    feel?: string;
    /** May swing past its key. */
    loose: boolean;
    /** Index of the `plant` value that pins it, or -1. */
    planted: number;
}

/** What each number of a flattened pose is, in the order of flat(). */
export const PARTS: Part[] = [];
{
    const trunk: [string, number][] = [['hips', 0], ['pelvis', 0], ['spine', 1], ['chest', 2], ['head', 2.5]];
    for (const [feel, late] of trunk) for (let i = 0; i < 3; i++) PARTS.push({ late, feel, loose: feel !== 'hips', planted: -1 });
    for (let side = 0; side < 2; side++) {
        for (const key of ARM_KEYS) {
            const place = 'xyz'.includes(key) || key === 'plant';
            const [feel, late] = key === 'elbow' ? ['elbow', 4] : key === 'wrist' || key === 'flex' ? ['hand', 5.5] : ['upper', 3];
            PARTS.push(place ? { late: 0, loose: false, planted: -1 } : { late, feel, loose: true, planted: -1 });
        }
    }
    for (let side = 0; side < 2; side++) {
        const plant = PARTS.length + LEG_KEYS.indexOf('plant');
        for (const key of LEG_KEYS) PARTS.push({ late: 0, feel: key === 'plant' ? undefined : 'leg', loose: false, planted: plant });
    }
}

export const flat = (pose: Pose): number[] => [
    ...pose.hips, ...pose.pelvis, ...pose.spine, ...pose.chest, ...pose.head,
    ...ARM_KEYS.map((key) => pose.armL[key]), ...ARM_KEYS.map((key) => pose.armR[key]),
    ...LEG_KEYS.map((key) => pose.legL[key]), ...LEG_KEYS.map((key) => pose.legR[key]),
];

export function unflat(values: number[]): Pose {
    let i = 0;
    const three = () => [values[i++], values[i++], values[i++]] as [number, number, number];
    const limb = <T>(keys: (keyof T)[]) => Object.fromEntries(keys.map((key) => [key, values[i++]])) as T;
    return { hips: three(), pelvis: three(), spine: three(), chest: three(), head: three(), armL: limb(ARM_KEYS), armR: limb(ARM_KEYS), legL: limb(LEG_KEYS), legR: limb(LEG_KEYS) };
}

export interface Rig {
    root: Object3D;
    skeleton: Skeleton;
    bone: Record<'hips' | 'spine' | 'chest' | 'head' | 'upperL' | 'foreL' | 'handL' | 'upperR' | 'foreR' | 'handR' | 'footL' | 'footR', Bone>;
    apply(pose: Pose): void;
}

export function buildRig(): Rig {
    const places = new Map<Bone, Vector3>();
    const make = (place: Vector3, parent?: Bone) => {
        const bone = new Bone();
        places.set(bone, place);
        bone.position.copy(place);
        if (parent) {
            bone.position.sub(places.get(parent)!);
            parent.add(bone);
        }
        return bone;
    };
    const hips = make(at('hips'));
    const spine = make(at('spine'), hips);
    const chest = make(at('chest'), spine);
    const head = make(at('head'), chest);
    const arm = (side: number) => {
        const upper = make(at('shoulder', side), chest);
        const fore = make(at('elbow', side), upper);
        return { side, upper, fore, hand: make(at('wrist', side), fore) };
    };
    const leg = (side: number) => {
        const thigh = make(at('hip', side), hips);
        const shin = make(at('knee', side), thigh);
        return { side, thigh, shin, foot: make(at('ankle', side), shin) };
    };
    const [armL, armR, legL, legR] = [arm(1), arm(-1), leg(1), leg(-1)];
    const root = new Object3D();
    root.add(hips);
    root.updateMatrixWorld(true);
    // Order as in tools/finish_pilot.py
    const skeleton = new Skeleton([hips, spine, chest, armL.upper, armL.fore, armL.hand, armR.upper, armR.fore, armR.hand, legL.thigh, legL.shin, legL.foot, legR.thigh, legR.shin, legR.foot]);

    const euler = new Euler();
    const turn = (bone: Bone, [x, y, z]: number[]) => bone.quaternion.setFromEuler(euler.set(x, y, z, 'YXZ'));

    const goal = new Vector3();
    const hip = new Vector3();
    const line = new Vector3();
    const pole = new Vector3();
    const knee = new Vector3();
    const [x, y, z] = [new Vector3(), new Vector3(), new Vector3()];
    const basis = new Matrix4();
    const inverse = new Quaternion();
    const world = new Quaternion();
    const planted = new Quaternion();
    /** Turn that carries a limb's rest direction to `way` with its bend towards `front`. */
    const aim = (rest: Quaternion, way: Vector3, front: Vector3, out: Quaternion) => {
        y.copy(way).normalize();
        z.copy(front).addScaledVector(y, -front.dot(y)).normalize();
        x.crossVectors(y, z);
        return out.setFromRotationMatrix(basis.makeBasis(x, y, z)).multiply(rest);
    };
    const forward = new Vector3(0, 0, 1);
    const none = new Quaternion();
    const chestTurn = new Quaternion();
    const trunk = new Matrix4();
    const backward = new Vector3();
    /** Shoulder to wrist by angles; a planted hand then pulls the elbow along (its bend keeps the side the angles gave it). */
    const bendArm = ({ side, upper, fore, hand }: typeof armL, { swing, out, twist, elbow, wrist, flex, x: outwards, y: up, z: ahead, plant }: Arm) => {
        // Raised sideways first, then swung forwards, so big gestures stay where they are aimed
        upper.quaternion.setFromEuler(euler.set(-swing, side * twist, side * out, 'XZY'));
        fore.quaternion.setFromEuler(euler.set(-Math.max(0.03, elbow), 0, 0));
        hand.quaternion.setFromEuler(euler.set(0, side * wrist, side * flex, 'YZX'));
        if (plant < 0.001) return;
        const upperRest = fore.position;
        const lowerRest = hand.position;
        const [a, b] = [upperRest.length(), lowerRest.length()];
        const shoulder = upper.position.clone().applyMatrix4(trunk);
        const bent = upperRest.clone().applyQuaternion(upper.quaternion).applyQuaternion(chestTurn);
        goal.set(outwards * side, up, ahead);
        line.copy(goal).sub(shoulder);
        const reach = MathUtils.clamp(line.length(), 0.12, (a + b) * 0.9985);
        line.normalize();
        pole.copy(bent).addScaledVector(line, -bent.dot(line));
        if (pole.lengthSq() < 1e-6) pole.set(side * 0.3, 0, -1).addScaledVector(line, line.z);
        pole.normalize();
        const along = (a * a - b * b + reach * reach) / (2 * reach);
        knee.copy(shoulder).addScaledVector(line, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
        const end = shoulder.clone().addScaledVector(line, reach);
        // An elbow bends the other way than a knee
        backward.copy(pole).negate();
        const upperTurn = aim(aim(none, upperRest, forward, new Quaternion()).invert(), knee.clone().sub(shoulder), backward, new Quaternion());
        const foreTurn = aim(aim(none, lowerRest, forward, new Quaternion()).invert(), end.sub(knee), backward, new Quaternion());
        upper.quaternion.slerp(inverse.copy(chestTurn).invert().multiply(upperTurn), plant);
        fore.quaternion.slerp(inverse.copy(upperTurn).invert().multiply(foreTurn), plant);
    };

    const placeLeg = (limb: typeof legL, { x: outwards, y: up, z: ahead, toe, point, plant }: Leg) => {
        const { side, thigh, shin, foot } = limb;
        const [restHip, restKnee, restAnkle] = [at('hip', side), at('knee', side), at('ankle', side)];
        const upper = restKnee.clone().sub(restHip);
        const lower = restAnkle.clone().sub(restKnee);
        const [a, b] = [upper.length(), lower.length()];
        // A free leg hangs from the pelvis; a planted one keeps its foot on the ground whatever the hips do
        hip.copy(thigh.position).applyQuaternion(hips.quaternion).add(hips.position);
        goal.set(outwards * side, up, ahead).add(restAnkle);
        const loose = goal.clone().sub(at('hips')).applyQuaternion(hips.quaternion).add(hips.position);
        goal.lerp(loose, 1 - plant);
        line.copy(goal).sub(hip);
        const reach = MathUtils.clamp(line.length(), 0.25, (a + b) * 0.9995);
        line.normalize();
        planted.setFromEuler(euler.set(0, side * toe, 0));
        pole.set(side * 0.10, 0, 1).applyQuaternion(planted).applyQuaternion(world.copy(none).slerp(hips.quaternion, 1 - plant * 0.6));
        // Sitting or crouching with the foot out in front, the knee points up instead
        pole.y += 1.6 * MathUtils.smoothstep(line.dot(pole), 0.35, 0.8);
        pole.addScaledVector(line, -pole.dot(line)).normalize();
        const along = (a * a - b * b + reach * reach) / (2 * reach);
        knee.copy(hip).addScaledVector(line, along).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
        const end = hip.clone().addScaledVector(line, reach);

        const thighTurn = aim(aim(none, upper, forward, new Quaternion()).invert(), knee.clone().sub(hip), pole, new Quaternion());
        const shinTurn = aim(aim(none, lower, forward, new Quaternion()).invert(), end.sub(knee), pole, new Quaternion());
        thigh.quaternion.copy(inverse.copy(hips.quaternion).invert()).multiply(thighTurn);
        shin.quaternion.copy(inverse.copy(thighTurn).invert()).multiply(shinTurn);
        const footTurn = new Quaternion().setFromEuler(euler.set(point, side * toe, 0, 'YXZ'));
        // In the air the foot follows the shin
        footTurn.slerp(shinTurn.clone().multiply(new Quaternion().setFromEuler(euler.set(point, 0, 0))), 1 - plant);
        foot.quaternion.copy(inverse.copy(shinTurn).invert()).multiply(footTurn);
    };

    return {
        root,
        skeleton,
        bone: { hips, spine, chest, head, upperL: armL.upper, foreL: armL.fore, handL: armL.hand, upperR: armR.upper, foreR: armR.fore, handR: armR.hand, footL: legL.foot, footR: legR.foot },
        apply(now) {
            hips.position.copy(at('hips')).add(goal.set(...now.hips));
            turn(hips, now.pelvis);
            turn(spine, now.spine);
            turn(chest, now.chest);
            turn(head, now.head);
            for (const bone of [hips, spine, chest]) bone.updateMatrix();
            trunk.copy(hips.matrix).multiply(spine.matrix).multiply(chest.matrix);
            chestTurn.copy(hips.quaternion).multiply(spine.quaternion).multiply(chest.quaternion);
            bendArm(armL, now.armL);
            bendArm(armR, now.armR);
            placeLeg(legL, now.legL);
            placeLeg(legR, now.legR);
        },
    };
}
