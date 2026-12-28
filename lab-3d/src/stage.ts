import {
    BoxGeometry,
    Color,
    DirectionalLight,
    HemisphereLight,
    Mesh,
    MeshStandardMaterial,
    PerspectiveCamera,
    Scene,
    WebGLRenderer,
} from 'three';

const MAX_PIXEL_RATIO_TOUCH = 1.5;
const MAX_PIXEL_RATIO_DESKTOP = 2;

/** Renderer, camera and loop. Tahap 0 only shows a test cube; Tahap 1 replaces it. */
export function createStage(canvas: HTMLCanvasElement): void {
    const renderer = new WebGLRenderer({ canvas, antialias: true });
    const isTouch = matchMedia('(pointer: coarse)').matches;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const scene = new Scene();
    scene.background = new Color('#6b4550');

    const camera = new PerspectiveCamera(40, 1, 0.1, 50);
    camera.position.set(0, 1.2, 7);
    camera.lookAt(0, -0.6, 0);

    const sun = new DirectionalLight('#ffc98a', 4);
    sun.position.set(-3, 2.5, 3);
    scene.add(sun, new HemisphereLight('#c9a3b4', '#2a1d2b', 1.5));

    const cube = new Mesh(
        new BoxGeometry(1.5, 1.5, 1.5),
        new MeshStandardMaterial({ color: '#b8a898', roughness: 0.8 }),
    );
    cube.rotation.set(0.25, 0.6, 0);
    scene.add(cube);

    const render = () => renderer.render(scene, camera);

    const resize = () => {
        const { clientWidth: width, clientHeight: height } = canvas;
        if (width === 0 || height === 0) return;
        const limit = isTouch ? MAX_PIXEL_RATIO_TOUCH : MAX_PIXEL_RATIO_DESKTOP;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, limit));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        render();
    };

    resize();
    new ResizeObserver(resize).observe(canvas);

    if (!reducedMotion) {
        renderer.setAnimationLoop((time) => {
            cube.rotation.y = 0.6 + time * 0.0003;
            render();
        });
    }
}
