import { BoxGeometry, Color, DataTexture, DirectionalLight, Mesh, MeshBasicMaterial, NoToneMapping, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import * as direct from './director';
import { CUT } from './script';
import type { Story } from './story';
import { buildCity } from './world/city';
import { Mirror } from './world/mirror';
import { buildMotes } from './world/motes';
import { loadPilot, PLATES } from './world/pilot';
import { createPost } from './world/post';
import { loadRoof } from './world/roof';
import { buildScreens } from './world/screens';
import { shared, SUN } from './world/shared';
import { createSky } from './world/sky';
import { nightReflections } from './world/surface';
import { buildTitle } from './world/title';

/** Steps the picture quality moves through when frames take too long: pixel ratio and puddle mirror. */
const TIERS = [
    { ratio: 1.75, mirror: 0.6 },
    { ratio: 1.35, mirror: 0.45 },
    { ratio: 1, mirror: 0.35 },
    { ratio: 0.8, mirror: 0 },
    { ratio: 0.62, mirror: 0 },
];

/** The sky, the city and a few soft panels, seen from the pilot and blurred for every roughness. */
function reflections(renderer: WebGLRenderer, night: number): Texture {
    const room = new Scene();
    const box = new BoxGeometry();
    const panel = (colour: string, power: number, at: [number, number, number], size: [number, number, number]) => {
        const mesh = new Mesh(box, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(power) }));
        mesh.position.set(...at);
        mesh.scale.set(...size);
        room.add(mesh);
    };
    const city = buildCity();
    room.add(createSky(), city);
    // Big and cool in front so black plates still read as shapes, narrow and hot at the sides for their edges
    const strength = 1 - 0.62 * night;
    panel('#a9c4ea', 2.3 * strength, [-9, 8, 11], [9, 6, 0.4]);
    panel('#8ba6cc', 0.9 * strength, [9, 4, 12], [6, 8, 0.4]);
    panel('#ff8a45', 5.5, [13, 4, -4], [0.4, 9, 2.2]);
    panel('#4fcfff', 1.2 + 3.4 * night, [-13, 3, -3], [0.4, 8, 1.8]);
    panel('#0b0c10', 1, [0, -3, 0], [60, 0.4, 60]);

    shared.uNight.value = night;
    shared.uEye.value.set(0, 1.4, 0);
    const generator = new PMREMGenerator(renderer);
    const { texture } = generator.fromScene(room, 0.01, 0.1, 1200, { position: new Vector3(0, 1.4, 0) });
    generator.dispose();
    return texture;
}

export async function createStage(canvas: HTMLCanvasElement, story: Story): Promise<void> {
    const [pilot, roof, screens, title] = await Promise.all([loadPilot(), loadRoof(), buildScreens(), buildTitle()]);

    const touch = matchMedia('(pointer: coarse)').matches;
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.toneMapping = NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.info.autoReset = false;

    const scene = new Scene();
    scene.environment = reflections(renderer, 0);
    nightReflections.value = reflections(renderer, 1);

    const sun = new DirectionalLight(new Color(1, 0.66, 0.38), 7.5);
    sun.position.copy(SUN).multiplyScalar(16).add(new Vector3(0, 1, 0));
    sun.target.position.set(0, 1, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(touch ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 6, bottom: -4, near: 1, far: 30 });
    sun.shadow.normalBias = 0.012;
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 2.2;

    const motes = buildMotes(touch ? 90 : 220);
    pilot.group.position.copy(direct.PILOT);
    title.mesh.position.set(-26, 16, -72);
    scene.add(sun, sun.target, createSky(), buildCity(), roof.mesh, pilot.group, title.mesh, motes, ...screens.map((screen) => screen.group));

    const camera = new PerspectiveCamera(45, 1, 0.08, 1200);
    const post = createPost(renderer, scene, camera, touch ? 0.35 : 0.5);
    const mirror = new Mirror();
    // Stands in while the mirror itself is drawn: a texture cannot be read and written at once
    const blank = new DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    roof.mirror.value = blank;

    let tier = touch ? 2 : 0;
    let [width, height] = [0, 0];
    const resize = () => {
        [width, height] = [canvas.clientWidth, canvas.clientHeight];
        if (!width || !height) return;
        const ratio = Math.min(window.devicePixelRatio, TIERS[tier].ratio);
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        post.resize(width, height, ratio);
        mirror.resize(width * ratio * TIERS[tier].mirror, height * ratio * TIERS[tier].mirror);
        // The name spans the avenue on wide screens and the whole screen on phones
        const tall = width / height < 0.9;
        title.mesh.scale.setScalar(tall ? 7 : 14.4);
        title.mesh.position.set(tall ? -2.7 : -22, tall ? 19 : 12.6, -72);
        title.mesh.rotation.y = tall ? 0 : 0.10;
    };

    const look = new Vector3();
    const anchor = new Vector3();
    const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    if (!touch) {
        window.addEventListener('pointermove', (event) => {
            pointer.x = (event.clientX / innerWidth) * 2 - 1;
            pointer.y = (event.clientY / innerHeight) * 2 - 1;
        });
    }

    let time = story.time(true);
    let clock = 0;
    let opening = 0;
    let beat = 0;

    const draw = (delta: number) => {
        clock += delta;
        opening = Math.min(1, opening + delta / 2.4);
        const goal = story.time(calm.matches);
        // The page scrolls natively; only the camera takes a moment to follow
        time = calm.matches || Math.abs(goal - time) > 2.2 ? goal : time + (goal - time) * (1 - Math.exp(-delta * 5.5));

        const life = calm.matches ? 0 : 1;
        const night = direct.nightAt(time);
        shared.uNight.value = night;
        shared.uTime.value = calm.matches ? 10 : clock;
        const roofShown = direct.onRoof(time);

        direct.pose(time, width / height, camera, look);
        pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-delta * 3));
        pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-delta * 3));
        const sway = life * (roofShown ? 0.09 : 0.8);
        const settle = (1 - opening) ** 3 * life;
        camera.position.x += (pointer.sx + Math.sin(clock * 0.31) * 0.18) * sway;
        camera.position.y += (-pointer.sy * 0.6 + Math.sin(clock * 0.43) * 0.12) * sway + settle * 0.7;
        camera.position.z += settle * 1.6;
        camera.lookAt(look);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        shared.uEye.value.copy(camera.position);

        sun.intensity = 7.5 * (1 - Math.min(1, Math.max(0, (night - 0.1) / 0.45)));
        scene.environmentIntensity = 1;
        post.exposure.value = 1.27 + 0.75 * night;
        post.veil.value = direct.veilAt(time);
        post.time.value = calm.matches ? 0 : clock;

        roof.mesh.visible = pilot.group.visible = motes.visible = roofShown;
        pilot.group.rotation.y = direct.yawAt(time) + Math.sin(clock * 0.5) * 0.008 * life;
        pilot.group.position.y = Math.sin(clock * 1.25) * 0.0022 * life;
        pilot.head.rotation.y = direct.headAt(time) + (time > 1 && time < 3 ? pointer.sx * 0.28 : 0) + Math.sin(clock * 0.37) * 0.03 * life;
        pilot.head.rotation.x = (time > 1 && time < 3 ? pointer.sy * 0.10 : 0) + Math.sin(clock * 0.6) * 0.012 * life;
        pilot.lines.value = 0.22 + 0.85 * night + 0.5 * Math.max(0, 1 - Math.abs(time - 1.35) * 1.6);
        pilot.key.value = 2.1 * Math.min(1, Math.max(0, (time - 0.6) / 0.5)) * (time < CUT ? 1 : 0.42);
        for (let i = 0; i < PLATES.length; i++) pilot.setPlate(i, direct.plateLift(i, time) * (width / height < 0.9 ? 0.55 : 1), clock * life);

        title.rise.value = calm.matches ? 1 : opening;
        title.leave.value = direct.titleLeave(time);
        title.mesh.visible = time < 1.05;
        const inCity = time > 2.7 && time < CUT;
        screens.forEach((screen, index) => {
            screen.raise(inCity ? direct.screenLift(index, time) : 0);
            screen.group.position.y += Math.sin(clock * 0.5 + index * 2) * 0.16 * life;
        });

        if (time > 2 && time < 3) {
            pilot.group.updateMatrixWorld(true);
            story.anchors(
                PLATES.map((_, index) => {
                    pilot.plateAt(index, anchor).project(camera);
                    return { x: ((anchor.x + 1) / 2) * width, y: ((1 - anchor.y) / 2) * height };
                }),
            );
        }

        renderer.info.reset();
        const reflecting = roofShown && TIERS[tier].mirror > 0;
        roof.hasMirror.value = 0;
        roof.mirror.value = blank;
        if (reflecting) {
            // Smaller devices leave the pilot, half of all triangles, out of the puddles
            pilot.group.visible = tier < 2;
            mirror.render(renderer, scene, camera);
            pilot.group.visible = true;
            roof.hasMirror.value = 1;
            roof.mirror.value = mirror.target.texture;
        }
        // Standing still, the pilot only breathes: every fourth frame will do for that shadow
        renderer.shadowMap.needsUpdate = sun.intensity > 0 && roofShown && (Math.abs(goal - time) > 0.0005 || beat++ % 4 === 0);
        post.render();
    };

    // Average frame time decides the tier; one slow frame does not
    let slow = 0;
    let quick = 0;
    let lowest = 0;
    let pace = 1 / 60;
    let settled = false;
    let trial: { tier: number; pace: number; left: number } | null = null;
    const judge = (delta: number) => {
        slow = delta > 1 / 38 ? slow + delta : Math.max(0, slow - delta * 1.5);
        quick = delta < 1 / 57 ? quick + delta : 0;
        pace += (delta - pace) * 0.05;
        if (trial && (trial.left -= delta) < 0) {
            // A lower tier that is no faster: the browser is holding the frame rate down, so quality goes back up for good
            if (pace > trial.pace * 0.88) {
                tier = trial.tier;
                settled = true;
                resize();
            }
            trial = null;
        }
        if (settled || trial) return;
        const next = slow > 0.9 ? Math.min(TIERS.length - 1, tier + 1) : quick > 9 ? Math.max(lowest, tier - 1) : tier;
        if (next === tier) return;
        // Never climb back to a tier that was too slow
        if (next > tier) {
            lowest = next;
            trial = { tier, pace, left: 1.6 };
        }
        tier = next;
        slow = quick = 0;
        resize();
    };

    let previous = 0;
    let running = false;
    const frame = (now: number) => {
        if (!running) return;
        const delta = Math.min(0.1, (now - previous) / 1000);
        previous = now;
        if (width && height) {
            judge(delta);
            draw(delta);
        }
        requestAnimationFrame(frame);
    };
    const start = () => {
        if (running || document.hidden) return;
        running = true;
        previous = performance.now();
        requestAnimationFrame(frame);
    };
    document.addEventListener('visibilitychange', () => (document.hidden ? (running = false) : start()));
    canvas.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        running = false;
        story.lost();
    });

    resize();
    new ResizeObserver(resize).observe(canvas);
    draw(0);
    if (import.meta.env.DEV) {
        Object.assign(window, {
            lab: {
                // tools: shrink the name before taking poster.webp
                title: title.mesh,
                /** Holds the story at one moment, for screenshots and checks. */
                freeze(at: number) {
                    running = false;
                    story.time = () => at;
                    opening = 1;
                    time = at;
                    story.seek(at);
                    for (let i = 0; i < 3; i++) draw(0.016);
                    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, tier };
                },
                /** Milliseconds per frame at a tier, waiting for the GPU each time. */
                measure(at: number, level: number, frames = 20) {
                    tier = level;
                    resize();
                    this.freeze(at);
                    const gl = renderer.getContext();
                    const pixel = new Uint8Array(4);
                    const begun = performance.now();
                    for (let i = 0; i < frames; i++) {
                        draw(0.016);
                        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                    }
                    return Math.round(((performance.now() - begun) / frames) * 10) / 10;
                },
                info: () => ({ tier, time, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
            },
        });
    }
    start();
}
