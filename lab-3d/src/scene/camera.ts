import { MathUtils, PerspectiveCamera } from 'three';

interface Framing {
    /** Eye position in metres. The camera always looks straight ahead, so pillars stay vertical. */
    x: number;
    y: number;
    z: number;
    /** Vertical field of view in degrees; widened when the screen is too narrow for `minWidth`. */
    fov: number;
    /** Metres that must stay visible across the screen at the pillars. */
    minWidth: number;
    /** Lens shift as a fraction of the screen: positive moves the scene right / up. */
    right: number;
    up: number;
}

const PILLAR_Z = -2.9;

// The page text sits bottom left on wide screens and across the bottom third on phones,
// so each framing keeps the pillars and pedestal clear of it.
const LANDSCAPE: Framing = { x: 0, y: 2.6, z: 7.4, fov: 38, minWidth: 8.5, right: 0.13, up: 0.08 };
const PORTRAIT: Framing = { x: 0, y: 3, z: 8.6, fov: 50, minWidth: 6.5, right: 0, up: 0.18 };

export function createCamera(): PerspectiveCamera {
    return new PerspectiveCamera(LANDSCAPE.fov, 1, 0.1, 400);
}

export function frameCamera(camera: PerspectiveCamera, width: number, height: number): void {
    const framing = width < height ? PORTRAIT : LANDSCAPE;
    const aspect = width / height;
    const distance = framing.z - PILLAR_Z;
    const fovForWidth = 2 * MathUtils.radToDeg(Math.atan(framing.minWidth / 2 / distance / aspect));

    camera.position.set(framing.x, framing.y, framing.z);
    camera.fov = Math.max(framing.fov, fovForWidth);
    camera.aspect = aspect;
    // Also updates the projection matrix
    camera.setViewOffset(width, height, -framing.right * width, framing.up * height, width, height);
}
