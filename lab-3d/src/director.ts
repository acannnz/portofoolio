import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { CUT, plateAt, PROJECTS, projectAt } from './script';
import { AVENUE } from './world/city';

export const PILOT = new Vector3(0.62, 0, 0.3);

type Key = [time: number, ...values: number[]];

/** Smooth curve through keys that never overshoots them (monotone cubic). */
function curve(keys: Key[], time: number): number[] {
    const last = keys.length - 1;
    if (time <= keys[0][0]) return keys[0].slice(1);
    if (time >= keys[last][0]) return keys[last].slice(1);
    let i = 0;
    while (time > keys[i + 1][0]) i++;
    const span = keys[i + 1][0] - keys[i][0];
    const s = (time - keys[i][0]) / span;
    const slope = (k: number, v: number) => (k < 0 || k >= last ? 0 : (keys[k + 1][v] - keys[k][v]) / (keys[k + 1][0] - keys[k][0]));
    const tangent = (k: number, v: number) => {
        const [before, after] = [slope(k - 1, v), slope(k, v)];
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    };
    return keys[i].slice(1).map((_, index) => {
        const v = index + 1;
        const [a, b] = [keys[i][v], keys[i + 1][v]];
        const [ta, tb] = [tangent(i, v) * span, tangent(i + 1, v) * span];
        const s2 = s * s;
        const s3 = s2 * s;
        return a * (2 * s3 - 3 * s2 + 1) + ta * (s3 - 2 * s2 + s) + b * (-2 * s3 + 3 * s2) + tb * (s3 - s2);
    });
}

const smooth = (time: number, from: number, to: number) => MathUtils.smoothstep(time, from, to);

// Camera: time, position, look-at, vertical field of view
function projectKeys(tall: boolean): Key[] {
    return Array.from({ length: PROJECTS }, (_, index): Key => {
        const side = index % 2 ? -1 : 1;
        const z = -66 - index * 50;
        return tall
            ? [projectAt(index), AVENUE.x + side * 6.5 - side * 3, 5.5, z + 36, AVENUE.x + side * 6.5, 3.4, z, 52]
            : [projectAt(index), AVENUE.x - side * 3.2, 7.2, z + 21, AVENUE.x + side * 0.7, 7.7, z, 44];
    });
}

const WIDE: Key[] = [
    [0, -0.50, 1.75, 4.75, -1.5, 1.42, -6, 47],
    [0.62, -0.30, 1.7, 3.9, -1.1, 1.5, -6, 45],
    [1.12, -0.42, 1.62, 2.25, 0.02, 1.38, 0, 38],
    [1.75, -0.30, 1.55, 2.0, 0.08, 1.38, 0, 37],
    [2.06, 0.62, 1.42, 3.0, 0.62, 1.22, 0, 38],
    [2.80, 0.62, 1.38, 2.8, 0.62, 1.22, 0, 38],
    [2.98, -0.9, 2.5, 1.9, -2.6, 2.5, -10, 46],
    [3.10, -3.6, 6.5, -14, -5, 7.4, -60, 50],
    ...projectKeys(false),
    [4.12, -8, 22, -236, -30, 24, -330, 46],
    [4.36, -10, 78, -262, -60, 58, -430, 46],
    [4.75, -15, 86, -285, -78, 62, -450, 44],
    [4.92, -15, 34, -296, -78, -20, -430, 44],
];
const TALL: Key[] = [
    [0, 0.05, 1.75, 4.9, -0.3, 1.95, -6, 50],
    [0.62, 0.15, 1.7, 4.3, -0.1, 1.9, -6, 50],
    [1.12, 0.35, 1.5, 3.0, 0.62, 1.05, 0, 45],
    [1.75, 0.45, 1.48, 2.75, 0.62, 1.02, 0, 45],
    [2.06, 0.62, 1.4, 3.5, 0.62, 1.0, 0, 45],
    [2.80, 0.62, 1.36, 3.3, 0.62, 1.0, 0, 45],
    [2.98, -0.6, 2.5, 2.2, -2.2, 2.4, -10, 50],
    [3.10, -2.6, 6, -8, -2, 6, -60, 52],
    ...projectKeys(true),
    [4.12, -8, 22, -236, -30, 20, -330, 54],
    [4.36, -10, 78, -262, -60, 44, -430, 54],
    [4.75, -15, 86, -285, -78, 48, -450, 54],
    [4.92, -15, 34, -296, -78, -30, -430, 54],
];
const WIDE_END: Key[] = [
    [4.93, -1.6, 2.6, 5.4, -1.2, 1.5, -6, 44],
    [5.25, -0.8, 1.22, 3.9, -0.9, 1.52, -6, 42],
    [6, -0.7, 1.12, 3.6, -0.8, 1.56, -6, 42],
];
const TALL_END: Key[] = [
    [4.93, -0.4, 2.6, 6, 0.1, 1.2, -6, 50],
    [5.25, 0.2, 1.3, 4.7, 0.35, 0.95, -6, 50],
    [6, 0.25, 1.2, 4.4, 0.4, 1.0, -6, 50],
];

/** 0 low sun, 1 night. */
const NIGHT: Key[] = [[0, 0], [0.9, 0.02], [2, 0.12], [2.85, 0.30], [3.24, 0.46], [3.67, 0.80], [4.1, 1], [6, 1]];
/** Turn of the pilot in degrees: 180 looks at the city, 0 at the visitor. */
const YAW: Key[] = [[0, 160], [0.45, 158], [1.08, -20], [1.8, -14], [2.1, 0], [2.95, 0]];

export function pose(time: number, aspect: number, camera: PerspectiveCamera, look: Vector3): void {
    const tall = aspect < 0.9;
    const keys = time < CUT ? (tall ? TALL : WIDE) : tall ? TALL_END : WIDE_END;
    const [x, y, z, lx, ly, lz, fov] = curve(keys, time);
    camera.position.set(x, y, z);
    look.set(lx, ly, lz);
    // The framings are composed for 16:10; narrower windows open up so nothing falls off the sides
    const base = tall ? 0.47 : 1.6;
    const reach = Math.tan(MathUtils.degToRad(fov / 2));
    camera.fov = MathUtils.radToDeg(2 * Math.atan(reach * Math.max(1, Math.min(1.7, base / aspect))));
    camera.aspect = aspect;
}

export const nightAt = (time: number) => curve(NIGHT, time)[0];
export const yawAt = (time: number) => MathUtils.degToRad(time < CUT ? curve(YAW, time)[0] : 163);
/** The head leads the turn, and looks over the shoulder at the end. */
export const headAt = (time: number) => (time < CUT ? 0.55 * (smooth(time, 0.38, 0.62) - smooth(time, 0.75, 1.1)) * -1 : -0.95 * smooth(time, 5.12, 5.5));
export const veilAt = (time: number) => Math.min(1, smooth(time, 4.80, 4.915) * (1 - smooth(time, 4.945, 5.08)));
export const plateLift = (index: number, time: number) => smooth(time, plateAt(index), plateAt(index) + 0.10) * (1 - smooth(time, 2.84, 2.95));
export const screenLift = (index: number, time: number) => smooth(time, projectAt(index) - 0.26, projectAt(index) - 0.055);
export const onRoof = (time: number) => time < 3.2 || time >= CUT;
export const titleLeave = (time: number) => smooth(time, 0.40, 0.95);
