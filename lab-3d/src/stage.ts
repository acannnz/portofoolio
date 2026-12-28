import { BoxGeometry, Color, DataTexture, DirectionalLight, Euler, MathUtils, Mesh, MeshBasicMaterial, NoToneMapping, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import { flightAt, GREETING, grounded, palmsAt, poseAt, react, thrustAt, visorAt } from './acting';
import * as direct from './director';
import { Follow } from './follow';
import { MIDDLE, onRound, openingAt } from './opening';
import { CUT, LAND, LAUNCH, LIFT, POWER, STOP, TOUCH } from './script';
import type { Story } from './story';
import { buildCity } from './world/city';
import { buildDebris } from './world/debris';
import { Mirror } from './world/mirror';
import { buildMotes } from './world/motes';
import { loadPilot, PLATES } from './world/pilot';
import { createPost } from './world/post';
import { mixPose } from './world/rig';
import { loadRoof } from './world/roof';
import { buildScreens } from './world/screens';
import { shared, SUN } from './world/shared';
import { createSky } from './world/sky';
import { nightReflections } from './world/surface';
import { buildTitle } from './world/title';
import { buildTrail } from './world/trail';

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
    const debris = buildDebris(touch ? 110 : 260);
    const trail = buildTrail();
    title.mesh.position.set(-26, 16, -72);
    scene.add(sun, sun.target, createSky(), buildCity(), roof.mesh, pilot.group, title.mesh, motes, debris.points, trail.mesh, ...screens.map((screen) => screen.group));

    const camera = new PerspectiveCamera(45, 1, 0.08, 1200);
    const post = createPost(renderer, scene, camera, touch ? 0.35 : 0.5);
    const mirror = new Mirror();
    // Stands in while the mirror itself is drawn: a texture cannot be read and written at once
    const blank = new DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    roof.mirror.value = blank;

    let tier = touch ? 2 : 0;
    /** The puddles hold an image of this stay on the roof. */
    let reflected = false;
    let [width, height] = [0, 0];
    const resize = () => {
        [width, height] = [canvas.clientWidth, canvas.clientHeight];
        if (!width || !height) return;
        const ratio = Math.min(window.devicePixelRatio, TIERS[tier].ratio);
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        post.resize(width, height, ratio);
        mirror.resize(width * ratio * TIERS[tier].mirror, height * ratio * TIERS[tier].mirror);
        reflected = false;
        // The name spans the avenue on wide screens and the whole screen on phones
        const tall = width / height < 0.9;
        title.mesh.scale.setScalar(tall ? 8.4 : 16.5);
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

    // A click or tap on the pilot: a greeting on the roof, a roll in the air
    const body = new Vector3();
    const overPilot = (x: number, y: number) => {
        body.set(0, 1.0, 0).applyMatrix4(pilot.group.matrixWorld);
        const distance = body.distanceTo(camera.position);
        body.project(camera);
        const tallOnScreen = (height / 2) * (1 / Math.tan(MathUtils.degToRad(camera.fov / 2))) / distance;
        return body.z < 1 && Math.abs(((body.x + 1) / 2) * width - x) < 0.36 * tallOnScreen && Math.abs(((1 - body.y) / 2) * height - y) < 0.95 * tallOnScreen;
    };
    document.addEventListener('click', (event) => {
        if (!(event.target as Element).closest('a') && greet.age > 1.2 && overPilot(event.clientX, event.clientY)) greet.age = 0;
    });
    if (!touch) {
        document.addEventListener('pointermove', (event) => {
            document.documentElement.style.cursor = !(event.target as Element).closest?.('a') && overPilot(event.clientX, event.clientY) ? 'pointer' : '';
        });
    }

    let time = story.time(true);
    let clock = 0;
    let hurry = 0;
    let opening = 0;
    let beat = 0;
    let closeUp: number[] | null = null;
    let attention = 0;
    let gaze = 0;
    const greet = { age: 99 };
    const pointed = PLATES.map(() => 0);

    // The pilot: poses from acting.ts, plus breathing, the pointer, the scroll speed and a click
    const base = new Vector3();
    const inAir = new Vector3();
    const turned = new Quaternion();
    const heading = new Quaternion();
    const tip = new Euler();
    const follow = new Follow();
    const [spot, way] = [new Vector3(), new Vector3()];
    let pace3 = 0;
    let before = -1;
    let shake = 0;
    /** Everything his weight and his jets do to the roof. */
    const stir = (from: number, delta: number, life: number) => {
        shake *= Math.exp(-delta * 7);
        const { rig, group } = pilot;
        const crossed = (moment: number) => from < moment && time >= moment && time - from < 0.2;
        const force = life && Math.min(1, (time - from) * 40 + 0.4);
        if (crossed(TOUCH) || crossed(LAND)) {
            shake = force;
            for (const foot of [rig.bone.footL, rig.bone.footR]) {
                debris.sparks(foot.getWorldPosition(spot).setY(0.02), way.set(0, 0.8, time < 2 ? 2 : 0), 14 * force, 2.6);
                debris.dust(spot, way.set(0, 0.2, 0), 12 * force, 2.4);
            }
        }
        if (crossed(LIFT) || crossed(LAUNCH)) {
            shake = 0.5 * force;
            debris.dust(spot.copy(group.position).setY(0.05), way.set(0, 0.2, 0), 26 * force, 3.2);
        }
        const moved = Math.abs(time - from);
        if (life && time > TOUCH && time < STOP && moved > 0.0002) {
            // The hand and the front foot scrape over the concrete; what they tear off flies ahead of him
            const left = 1 - (time - TOUCH) / (STOP - TOUCH);
            const many = Math.min(16, moved * 3200) * (0.25 + 0.75 * left);
            const count = Math.floor(many + Math.random());
            debris.sparks(rig.bone.handR.getWorldPosition(spot).setY(0.02), way.set(-0.4, 0.9, 1.5 + 4 * left), count, 1.3);
            debris.sparks(rig.bone.footL.getWorldPosition(spot).setY(0.02), way.set(-0.2, 0.6, 2 + 4 * left), Math.ceil(count / 2), 1.0);
            if (Math.random() < many * 0.3) debris.dust(spot, way.set(0, 0.25, 0.8), 1, 0.8);
        }
        // Jets blow the dust off the floor while he hangs close above it
        const height = group.position.y;
        const blast = thrustAt(time) * Math.max(0, 1 - height / 2.6);
        if (life && blast > 0.15 && group.position.z > -3.2 && Math.random() < delta * 45 * blast) {
            const turn = Math.random() * Math.PI * 2;
            debris.dust(spot.set(group.position.x, 0.04, Math.max(-2.5, group.position.z)), way.set(Math.sin(turn) * 3, 0.15, Math.cos(turn) * 3), 1, 0.6);
        }
        debris.step(delta);
    };
    const act = (delta: number, life: number, night: number) => {
        const tall = width / height < 0.9;
        if (before < 0) before = time;
        const speed = delta > 0 ? MathUtils.clamp((time - before) / delta, -2, 2) : 0;
        const from = before;
        before = time;
        pace3 += (speed - pace3) * (1 - Math.exp(-delta * 7));
        greet.age += delta;
        const floor = grounded(time);
        const now = react(poseAt(time), time);
        const seated = 1 - MathUtils.smoothstep(time, 0.20, 0.34);
        const breath = Math.sin(clock * 1.55) * life;
        const drift = Math.sin(clock * 0.52) * life;
        now.spine[0] += breath * 0.010;
        now.chest[0] += breath * (0.018 + 0.012 * seated) - Math.abs(pace3) * 0.05 * life;
        now.hips[0] += drift * 0.010 * floor * (1 - seated);
        now.hips[1] -= Math.abs(drift) * 0.004 * floor * (1 - seated);
        // The leg over the edge swings
        now.legR.z += Math.sin(clock * 1.15) * 0.035 * seated * life;
        now.legR.point += Math.sin(clock * 1.15 - 0.6) * 0.10 * seated * life;
        now.pelvis[2] += drift * 0.014;
        now.chest[2] -= drift * 0.016;
        now.head[1] += Math.sin(clock * 0.37) * 0.05 * life;
        for (const arm of [now.armL, now.armR]) {
            arm.out += (breath * 0.012 + Math.abs(pace3) * 0.10) * life;
            arm.swing += (drift * 0.02 - pace3 * 0.10) * life;
        }
        // In the air nothing is ever quite still: he keeps correcting with arms and legs
        const loose = (1 - floor) * life;
        now.pelvis[2] += (Math.sin(clock * 1.7) * 0.030 + Math.sin(clock * 2.9 + 1) * 0.018) * loose;
        now.pelvis[0] += Math.sin(clock * 1.3 + 2) * 0.030 * loose;
        now.armL.out += (Math.sin(clock * 2.3) * 0.07 + Math.sin(clock * 5.1) * 0.02) * loose;
        now.armR.out += (Math.sin(clock * 2.0 + 1.9) * 0.07 + Math.sin(clock * 4.7) * 0.02) * loose;
        now.legL.z += Math.sin(clock * 1.9 + 0.4) * 0.035 * loose;
        now.legR.z += Math.sin(clock * 1.6 + 2.6) * 0.045 * loose;
        // The light in the visor first, then the head, then the shoulders follow the pointer
        const facing = time > STOP && (time < POWER || time > CUT) ? 1 : 0.35;
        attention += (facing - attention) * (1 - Math.exp(-delta * 4));
        gaze += ((touch ? Math.sin(clock * 0.45) * 0.7 : pointer.x) * life - gaze) * (1 - Math.exp(-delta * 9));
        pilot.gaze.value = gaze;
        now.head[1] += pointer.sx * 0.42 * attention * life;
        now.head[0] += pointer.sy * 0.20 * attention * life;
        now.chest[1] += pointer.sx * 0.13 * attention * life;
        now.spine[1] += pointer.sx * 0.06 * attention * life;
        if (greet.age < 2.2 && floor > 0.5) {
            const up = MathUtils.smoothstep(greet.age, 0, 0.35) * (1 - MathUtils.smoothstep(greet.age, 1.6, 2.2));
            now.armR = mixPose(now.armR, { ...now.armR, ...GREETING }, up);
            now.armR.out += Math.sin(greet.age * 11) * 0.16 * up * life;
            now.head[2] += 0.10 * up;
        }

        const { group, rig } = pilot;
        base.copy(direct.PILOT);
        turned.setFromEuler(tip.set(0, direct.yawAt(time), 0));
        if (time < STOP) openingAt(time, base, turned, tall ? 0.5 : 1);
        else if (floor < 1) {
            const flight = flightAt(time, tall);
            if (time > CUT) {
                // Comes down on the spot
                const fall = 1 - MathUtils.clamp((time - CUT) / (LAND - CUT), 0, 1);
                base.y += fall * fall * 9;
            } else {
                base.y += Math.max(0, time - LAUNCH) ** 1.6 * 160;
                inAir.set(flight.right + pointer.sx * 0.5, flight.up - pointer.sy * 0.35 + breath * 0.05, -flight.ahead).applyQuaternion(camera.quaternion).add(camera.position);
                // The body hangs around its middle, not its soles
                const roll = flight.roll + pointer.sx * 0.12 + (greet.age < 1.1 ? MathUtils.smootherstep(greet.age, 0, 1.1) * Math.PI * 2 : 0);
                camera.getWorldDirection(look);
                heading.setFromEuler(tip.set(flight.pitch, Math.atan2(look.x, look.z) + flight.yaw + pointer.sx * -0.15, roll, 'YXZ'));
                turned.slerp(heading, flight.joined);
                base.y += MIDDLE;
                base.lerp(inAir, flight.joined).sub(inAir.set(0, MIDDLE, 0).applyQuaternion(turned));
            }
        }
        group.position.copy(base);
        group.quaternion.copy(turned);
        rig.apply(follow.step(now, delta, !life));
        group.updateMatrixWorld(true);
        stir(from, delta, life);

        pilot.thrust.value = thrustAt(time) * (1 + 0.12 * Math.abs(pace3));
        pilot.palms.value = palmsAt(time);
        const back = Math.min(0.055, time - LIFT - 0.03);
        trail.draw((amount, out) => onRound(time - amount * back, out, tall ? 0.5 : 1), camera.position, back > 0 && time < TOUCH ? 1 - MathUtils.smoothstep(time, TOUCH - 0.03, TOUCH) : 0);
        const glow = greet.age < 1.4 ? Math.sin((greet.age / 1.4) * Math.PI) : 0;
        pilot.lines.value = 0.22 + 0.85 * night + 0.5 * Math.max(0, 1 - Math.abs(time - 1.35) * 1.6) + glow + 1.2 * Math.exp(-(((time - POWER) / 0.02) ** 2));
        pilot.visor.value = visorAt(time) * (0.8 + 0.45 * night) + glow * 0.8;
        pilot.key.value = 2.1 * MathUtils.smoothstep(time, 0.86, 1.08) * (time < CUT ? 1 - 0.35 * MathUtils.smoothstep(time, LAUNCH, 3.2) : 0.85);
        for (let i = 0; i < PLATES.length; i++) {
            pointed[i] += ((story.pointed() === i ? 1 : 0) - pointed[i]) * (1 - Math.exp(-delta * 6));
            const lift = direct.plateLift(i, time);
            pilot.setPlate(i, lift * (tall ? (i > 3 ? 0.4 : 0.55) : 1) * (1 + 0.16 * pointed[i]), clock * life, pointed[i] * lift * Math.sin(clock * 1.6) * 0.7);
        }
    };

    const draw = (delta: number) => {
        clock += delta;
        opening = Math.min(1, opening + delta / 2.4);
        const goal = story.time(calm.matches);
        // The page scrolls natively; only the camera takes a moment to follow
        if (calm.matches || Math.abs(goal - time) > 2.2) {
            time = goal;
            hurry = 0;
        } else {
            // Starts and stops softly, and never plays a move faster than a body could make it, unless it has a long way to catch up
            const top = Math.max(time > 0.18 && time < 0.55 ? 0.3 : 0.5, Math.abs(goal - time) * 1.5);
            for (let n = 0; n < 4; n++) {
                hurry += (81 * (goal - time) - 18 * hurry) * (delta / 4);
                hurry = MathUtils.clamp(hurry, -top, top);
                time += hurry * (delta / 4);
            }
        }
        story.show(time);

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
        if (closeUp) {
            camera.position.set(closeUp[0], closeUp[1], closeUp[2]);
            look.set(closeUp[3], closeUp[4], closeUp[5]);
            camera.fov = closeUp[6];
        }
        const jolt = shake * shake * (roofShown ? 0.05 : 0);
        look.y += Math.sin(clock * 71) * jolt * 1.6;
        camera.position.y += Math.sin(clock * 83) * jolt;
        camera.position.x += Math.sin(clock * 67 + 1) * jolt * 0.7;
        camera.lookAt(look);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        shared.uEye.value.copy(camera.position);

        sun.intensity = 7.5 * (1 - Math.min(1, Math.max(0, (night - 0.1) / 0.45)));
        scene.environmentIntensity = 1;
        post.exposure.value = 1.27 + 0.75 * night;
        post.veil.value = direct.veilAt(time);
        post.time.value = calm.matches ? 0 : clock;

        roof.mesh.visible = motes.visible = roofShown;
        act(delta, life, night);

        title.rise.value = calm.matches ? 1 : opening;
        title.leave.value = direct.titleLeave(time);
        title.mesh.visible = time < 0.95;
        const inCity = time > 2.7 && time < CUT;
        screens.forEach((screen, index) => {
            screen.raise(inCity ? direct.screenLift(index, time) : 0);
            screen.group.position.y += Math.sin(clock * 0.5 + index * 2) * 0.16 * life;
        });

        if (time > 2 && time < 3) {
            story.anchors(
                PLATES.map((_, index) => {
                    pilot.plateAt(index, anchor).project(camera);
                    return { x: ((anchor.x + 1) / 2) * width, y: ((1 - anchor.y) / 2) * height };
                }),
            );
        }

        renderer.info.reset();
        // The pilot is half of all triangles. While moving, his shadow and his reflection take turns so no frame
        // draws him three times; smaller devices leave him out of the puddles. Standing still he only breathes.
        const heavy = tier < 2;
        const every = Math.abs(goal - time) > 0.0005 ? (heavy ? 2 : 1) : 4;
        const shading = sun.intensity > 0 && roofShown && beat++ % every === 0;
        const reflecting = roofShown && TIERS[tier].mirror > 0;
        if (reflecting && (!shading || !heavy || !reflected)) {
            roof.hasMirror.value = 0;
            roof.mirror.value = blank;
            pilot.group.visible = heavy;
            mirror.render(renderer, scene, camera);
            pilot.group.visible = true;
            roof.mirror.value = mirror.target.texture;
        }
        reflected = reflecting;
        roof.hasMirror.value = reflecting ? 1 : 0;
        renderer.shadowMap.needsUpdate = shading;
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
                pilot,
                /** Camera override for looking closely: position, look-at, field of view. */
                view(...at: number[]) {
                    closeUp = at.length ? at : null;
                },
                /** Holds the story at one moment, for screenshots and checks. */
                freeze(at: number) {
                    running = false;
                    opening = 1;
                    story.seek(at);
                    // Plays the last moment up to it, so springs and sparks are where they would be
                    for (let i = 24; i >= 0; i--) {
                        time = Math.max(0, at - i * 0.0045);
                        hurry = 0;
                        story.time = () => time;
                        draw(0.016);
                    }
                    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, tier };
                },
                /** Plays a stretch at 60 frames per second, `pace` story time per second, and lets `probe` look at every frame. */
                async walk(from: number, to: number, pace: (at: number) => number, probe: (at: number) => unknown) {
                    this.freeze(from);
                    for (let at = from; to > from ? at < to : at > to; at += pace(at) / 60) {
                        time = at;
                        hurry = 0;
                        story.time = () => at;
                        draw(1 / 60);
                        await probe(at);
                    }
                },
                /** Contact sheet over the page: moments, each optionally with its own view(). No arguments takes it away. */
                sheet(...moments: (number | number[])[]) {
                    document.getElementById('sheet')?.remove();
                    if (!moments.length) return;
                    const across = moments.length > 4 ? 3 : 2;
                    const [w, h] = [720, Math.round((720 * canvas.height) / canvas.width)];
                    const page = Object.assign(document.createElement('canvas'), { id: 'sheet', width: across * w, height: Math.ceil(moments.length / across) * h });
                    page.style.cssText = 'position:fixed;inset:0;z-index:99;width:100%;height:100%;object-fit:contain;background:#000';
                    const c = page.getContext('2d')!;
                    c.font = '22px sans-serif';
                    c.fillStyle = '#fff';
                    moments.forEach((moment, i) => {
                        const [at, ...from] = [moment].flat();
                        this.view(...from);
                        this.freeze(at);
                        c.drawImage(canvas, (i % across) * w, Math.floor(i / across) * h, w, h);
                        c.fillText(String(at), (i % across) * w + 8, Math.floor(i / across) * h + 26);
                    });
                    this.view();
                    document.body.append(page);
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
