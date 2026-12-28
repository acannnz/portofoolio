import { Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, Scene, WebGLRenderer } from 'three';
import { createCamera, frameCamera } from './scene/camera';
import { buildSceneGeometry } from './scene/geometry';

const MAX_PIXEL_RATIO_TOUCH = 1.5;
const MAX_PIXEL_RATIO_DESKTOP = 2;

/** Renderer and scene. Tahap 1: plain grey blockout, real materials and sun come in Tahap 2. */
export function createStage(canvas: HTMLCanvasElement): void {
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    const isTouch = matchMedia('(pointer: coarse)').matches;

    const scene = new Scene();
    scene.background = new Color('#a3a3a3');

    const key = new DirectionalLight('#ffffff', 2.4);
    key.position.set(-6, 5, 4);
    scene.add(key, new HemisphereLight('#ffffff', '#6a6a6a', 1.3));

    const geometry = buildSceneGeometry();
    scene.add(
        new Mesh(geometry.stone, new MeshStandardMaterial({ color: '#8c8c8c', roughness: 0.9 })),
        new Mesh(geometry.water, new MeshStandardMaterial({ color: '#5c5c5c', roughness: 0.6 })),
    );

    const camera = createCamera();

    // Nothing moves yet, so draw only when the size changes
    const resize = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        const limit = isTouch ? MAX_PIXEL_RATIO_TOUCH : MAX_PIXEL_RATIO_DESKTOP;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, limit));
        renderer.setSize(width, height, false);
        frameCamera(camera, width, height);
        renderer.render(scene, camera);
        if (import.meta.env.DEV) {
            const { calls, triangles } = renderer.info.render;
            console.info(`[lab] ${calls} draw calls, ${triangles} triangles`);
        }
    };

    resize();
    new ResizeObserver(resize).observe(canvas);
}
