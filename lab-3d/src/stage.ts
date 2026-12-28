import { Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshStandardMaterial, Scene, WebGLRenderer } from 'three';
import { createCamera, frameCamera } from './scene/camera';
import { buildCity } from './scene/city';
import { loadMecha } from './scene/mecha';
import { buildRooftop } from './scene/rooftop';

const MAX_PIXEL_RATIO_TOUCH = 1.5;
const MAX_PIXEL_RATIO_DESKTOP = 2;

const grey = (value: number, roughness = 0.85) =>
    new MeshStandardMaterial({ color: new Color().setScalar(value), roughness });

/** Renderer and scene. Tahap 1: plain grey blockout, real materials and neon light come in Tahap 2. */
export async function createStage(canvas: HTMLCanvasElement): Promise<void> {
    // Fetched first: without the mecha there is nothing to show, and the poster stays
    const mecha = await loadMecha({ armor: grey(0.5, 0.6), frame: grey(0.12), visor: grey(0.02, 0.3), socket: grey(0.8) });

    const renderer = new WebGLRenderer({ canvas, antialias: true });
    const isTouch = matchMedia('(pointer: coarse)').matches;

    const scene = new Scene();
    const haze = new Color('#8c8c8c');
    scene.background = haze;
    // Only here so the towers separate by distance; the real haze is tuned in Tahap 2
    scene.fog = new Fog(haze, 25, 420);

    const key = new DirectionalLight('#ffffff', 2.6);
    key.position.set(-4, 5, 5);
    const rim = new DirectionalLight('#ffffff', 2.2);
    rim.position.set(5, 4, -5);
    scene.add(key, rim, new HemisphereLight('#ffffff', '#4a4a4a', 0.9));

    scene.add(mecha, new Mesh(buildRooftop(), grey(0.16)), buildCity(grey(0.09), grey(0.8)));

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
