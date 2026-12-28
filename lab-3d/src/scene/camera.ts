import { MathUtils, PerspectiveCamera } from 'three';

interface Framing {
    /** Eye position in metres. The camera always looks straight ahead, so towers stay vertical. */
    x: number;
    y: number;
    z: number;
    /** Vertical field of view in degrees; widened when the screen is too narrow for `minWidth`. */
    fov: number;
    /** Metres that must stay visible across the screen at the mecha. */
    minWidth: number;
    /** Lens shift as a fraction of the screen: positive moves the scene right / up. */
    right: number;
    up: number;
}

// The page text sits bottom left on wide screens and across the bottom third on phones,
// so each framing keeps the mecha clear of it. The low eye makes the mecha look tall.
const LANDSCAPE: Framing = { x: 0, y: 1.1, z: 5, fov: 35, minWidth: 3.4, right: 0.14, up: 0.07 };
const PORTRAIT: Framing = { x: 0, y: 1.15, z: 5.6, fov: 34, minWidth: 1.86, right: 0, up: 0.17 };

export function createCamera(): PerspectiveCamera {
    return new PerspectiveCamera(LANDSCAPE.fov, 1, 0.1, 500);
}

export function frameCamera(camera: PerspectiveCamera, width: number, height: number): void {
    const framing = width < height ? PORTRAIT : LANDSCAPE;
    const aspect = width / height;
    const fovForWidth = 2 * MathUtils.radToDeg(Math.atan(framing.minWidth / 2 / framing.z / aspect));

    camera.position.set(framing.x, framing.y, framing.z);
    camera.fov = Math.max(framing.fov, fovForWidth);
    camera.aspect = aspect;
    // Also updates the projection matrix
    camera.setViewOffset(width, height, -framing.right * width, framing.up * height, width, height);
}
