import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { curve, type Key } from './curve';
import { CUT, LAND, plateAt, PLATES_BACK, PROJECTS, projectAt, STOP, TOUCH } from './script';
import { AVENUE } from './world/city';

export const PILOT = new Vector3(0.62, 0, 0.3);

const smooth = (time: number, from: number, to: number) => MathUtils.smoothstep(time, from, to);

// Camera: time, position, look-at, vertical field of view. It lingers at every board, then swings past the open side of it
function projectKeys(tall: boolean): Key[] {
    return Array.from({ length: PROJECTS }, (_, index): Key[] => {
        const side = index % 2 ? -1 : 1;
        const z = -66 - index * 50;
        const at = projectAt(index);
        const past: Key = [at + 0.118, AVENUE.x - side * 5, 7.9, z, AVENUE.x - side * 3.4, 7.6, z - 34, tall ? 54 : 47];
        return tall
            ? [
                  [at - 0.040, AVENUE.x + side * 3.2, 5.5, z + 38.5, AVENUE.x + side * 6.5, 3.4, z, 52],
                  [at + 0.030, AVENUE.x + side * 3.6, 5.5, z + 34.5, AVENUE.x + side * 6.5, 3.4, z, 52],
                  past,
              ]
            : [
                  [at - 0.040, AVENUE.x - side * 3.1, 7.2, z + 23.5, AVENUE.x + side * 0.7, 7.7, z, 44],
                  [at + 0.030, AVENUE.x - side * 3.3, 7.2, z + 19.5, AVENUE.x + side * 0.7, 7.7, z, 44],
                  past,
              ];
    }).flat();
}

const WIDE: Key[] = [
    [0, 0.10, 1.05, 0.95, -0.9, 1.30, -6, 46],
    [0.27, 0.14, 1.02, 0.75, -0.85, 1.32, -6, 45],
    [0.47, -0.02, 1.30, 1.0, -0.8, 1.70, -6, 46],
    [0.54, -0.20, 1.35, 1.3, -0.5, 2.0, -6, 48],
    [0.60, -0.30, 1.20, 1.5, -0.3, 3.6, -6, 50],
    [0.685, -0.35, 1.20, 1.9, -2.6, 3.4, -6, 50],
    [0.755, -0.30, 1.10, 2.3, -0.3, 2.8, -6, 50],
    [0.84, -0.25, 0.75, 2.6, 0.5, 1.5, -4, 48],
    [0.92, -0.35, 0.62, 2.85, 0.75, 0.85, -2, 46],
    [1.02, -0.50, 0.80, 2.75, 0.35, 0.92, 0, 43],
    [1.16, -0.42, 1.62, 2.25, 0.02, 1.38, 0, 38],
    [1.75, -0.30, 1.55, 2.0, 0.08, 1.38, 0, 37],
    [2.06, 0.62, 1.42, 3.0, 0.62, 1.22, 0, 38],
    [2.68, 0.62, 1.38, 2.8, 0.62, 1.22, 0, 38],
    [2.80, 0.36, 1.48, 2.35, 0.60, 1.42, 0, 38],
    [2.90, 0.10, 1.30, 2.6, 0.56, 1.36, 0, 40],
    [2.96, -0.25, 1.05, 3.3, 0.50, 1.55, 0, 46],
    [3.00, -0.7, 2.4, 2.9, -0.6, 4.2, -8, 50],
    [3.10, -3.6, 6.5, -14, -5, 7.4, -60, 50],
    ...projectKeys(false),
    [4.12, -8, 22, -236, -30, 24, -330, 46],
    [4.36, -10, 78, -262, -60, 58, -430, 46],
    [4.75, -15, 86, -285, -78, 62, -450, 44],
    [4.92, -15, 34, -296, -78, -20, -430, 44],
];
const TALL: Key[] = [
    [0, 0.75, 1.35, 2.3, 0.35, 1.75, -6, 50],
    [0.27, 0.78, 1.30, 2.1, 0.40, 1.75, -6, 50],
    [0.47, 0.70, 1.55, 2.0, 0.35, 1.85, -6, 50],
    [0.54, 0.60, 1.40, 2.1, 0.40, 2.1, -6, 52],
    [0.60, 0.50, 1.25, 2.3, 0.40, 3.8, -6, 54],
    [0.685, 0.40, 1.20, 2.6, -1.1, 3.6, -6, 56],
    [0.755, 0.40, 1.10, 3.0, 0.1, 2.9, -6, 54],
    [0.84, 0.35, 0.80, 3.2, 0.7, 1.5, -4, 52],
    [0.92, 0.25, 0.70, 3.5, 0.75, 0.8, -2, 50],
    [1.02, 0.15, 0.85, 3.4, 0.62, 0.85, 0, 48],
    [1.16, 0.35, 1.5, 3.0, 0.62, 1.05, 0, 45],
    [1.75, 0.45, 1.48, 2.75, 0.62, 1.02, 0, 45],
    [2.06, 0.62, 1.4, 3.5, 0.62, 1.0, 0, 45],
    [2.68, 0.62, 1.36, 3.3, 0.62, 1.0, 0, 45],
    [2.80, 0.50, 1.48, 2.9, 0.62, 1.30, 0, 45],
    [2.90, 0.40, 1.30, 3.1, 0.62, 1.20, 0, 46],
    [2.96, 0.20, 1.05, 4.0, 0.62, 1.50, 0, 50],
    [3.00, -0.3, 2.4, 3.2, -0.4, 4.2, -8, 52],
    [3.10, -2.6, 6, -8, -2, 6, -60, 52],
    ...projectKeys(true),
    [4.12, -8, 22, -236, -30, 20, -330, 54],
    [4.36, -10, 78, -262, -60, 44, -430, 54],
    [4.75, -15, 86, -285, -78, 48, -450, 54],
    [4.92, -15, 34, -296, -78, -30, -430, 54],
];
const WIDE_END: Key[] = [
    [4.93, -1.6, 2.2, 5.6, -1.0, 1.0, -6, 46],
    [5.10, -1.1, 1.35, 4.7, -0.9, 0.95, -6, 44],
    [5.25, -0.8, 1.22, 3.9, -0.9, 1.52, -6, 42],
    [6, -0.7, 1.12, 3.6, -0.8, 1.56, -6, 42],
];
const TALL_END: Key[] = [
    [4.93, -0.4, 2.2, 6, 0.1, 0.9, -6, 50],
    [5.25, 0.2, 1.3, 4.7, 0.35, 0.95, -6, 50],
    [6, 0.25, 1.2, 4.4, 0.4, 1.0, -6, 50],
];

/** 0 low sun, 1 night. */
const NIGHT: Key[] = [[0, 0], [0.9, 0.02], [2, 0.12], [2.85, 0.30], [3.24, 0.46], [3.67, 0.80], [4.1, 1], [6, 1]];
/** Turn of the pilot in degrees: 180 looks at the city, 0 at the visitor. */
const YAW: Key[] = [[TOUCH, -48], [0.955, -52], [STOP + 0.03, -24], [1.14, -20], [1.8, -14], [2.1, 0], [2.95, 0]];

const keysAt = (time: number, tall: boolean) => (time < CUT ? (tall ? TALL : WIDE) : tall ? TALL_END : WIDE_END);
export function cameraAt(time: number, tall: boolean): { eye: Vector3; look: Vector3 } {
    const [x, y, z, lx, ly, lz] = curve(keysAt(time, tall), time);
    return { eye: new Vector3(x, y, z), look: new Vector3(lx, ly, lz) };
}

export function pose(time: number, aspect: number, camera: PerspectiveCamera, look: Vector3): void {
    const tall = aspect < 0.9;
    const [x, y, z, lx, ly, lz, fov] = curve(keysAt(time, tall), time);
    camera.position.set(x, y, z);
    look.set(lx, ly, lz);
    // The framings are composed for 16:10; narrower windows open up so nothing falls off the sides
    const base = tall ? 0.47 : 1.6;
    const reach = Math.tan(MathUtils.degToRad(fov / 2));
    camera.fov = MathUtils.radToDeg(2 * Math.atan(reach * Math.max(1, Math.min(1.7, base / aspect))));
    camera.aspect = aspect;
}

export const nightAt = (time: number) => curve(NIGHT, time)[0];
export const yawAt = (time: number) => MathUtils.degToRad(time < CUT ? curve(YAW, time)[0] : -30 + 16 * smooth(time, LAND + 0.06, LAND + 0.24));
export const veilAt = (time: number) => Math.min(1, smooth(time, 4.80, 4.915) * (1 - smooth(time, 4.945, 5.08)));
export const plateLift = (index: number, time: number) => smooth(time, plateAt(index), plateAt(index) + 0.085) * (1 - smooth(time, PLATES_BACK, PLATES_BACK + 0.09));
export const screenLift = (index: number, time: number) => smooth(time, projectAt(index) - 0.26, projectAt(index) - 0.055);
export const onRoof = (time: number) => time < 3.2 || time >= CUT;
export const titleLeave = (time: number) => smooth(time, 0.62, 0.90);
