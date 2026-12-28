import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3 } from 'three';
import { shared, SKY } from './shared';

export interface Debris {
    points: Points;
    /** Hot grit torn off the concrete. */
    sparks(at: Vector3, way: Vector3, count: number, wild: number): void;
    /** Dust, thrown away from `at` along the ground. */
    dust(at: Vector3, way: Vector3, count: number, wild: number): void;
    step(delta: number): void;
}

/** Sparks and dust in one draw call. They live in real time, not story time: they fall and settle also when the visitor stops scrolling. */
export function buildDebris(count: number): Debris {
    const place = new Float32Array(count * 3);
    // Size, opacity, heat (0 is dust) and a random number
    const look = new Float32Array(count * 4);
    const speed = new Float32Array(count * 3);
    const age = new Float32Array(count).fill(1);
    const span = new Float32Array(count).fill(1);
    const geometry = new BufferGeometry();
    const [places, looks] = [new BufferAttribute(place, 3).setUsage(DynamicDrawUsage), new BufferAttribute(look, 4).setUsage(DynamicDrawUsage)];
    geometry.setAttribute('position', places);
    geometry.setAttribute('look', looks);
    const speeds = new BufferAttribute(speed, 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute('speed', speeds);
    const material = new ShaderMaterial({
        uniforms: shared,
        transparent: true,
        depthWrite: false,
        // Light adds up, dust covers
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        vertexShader: /* glsl */ `
            attribute vec4 look;
            attribute vec3 speed;
            varying vec4 vLook;
            varying vec3 vStreak;
            varying vec3 vPlace;
            void main() {
                vLook = look;
                vPlace = position;
                vec4 view = viewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * view;
                // A spark is drawn as the line it covers while the shutter is open
                vec2 run = (viewMatrix * vec4(speed, 0.0)).xy * 0.016;
                float reach = length(run);
                vStreak = vec3(run / max(reach, 1e-5), look.z > 0.01 ? 1.0 + reach / look.x : 1.0);
                gl_PointSize = vStreak.z * clamp(look.x * 700.0 / -view.z, 1.0, 260.0) * step(0.001, look.y);
            }`,
        fragmentShader: /* glsl */ `
            varying vec4 vLook;
            varying vec3 vPlace;
            varying vec3 vStreak;
            ${SKY}
            void main() {
                vec2 off = gl_PointCoord - 0.5;
                float spot = smoothstep(0.5, 0.0, length(off));
                if (vLook.z > 0.01) {
                    vec2 flipped = vec2(off.x, -off.y);
                    spot = smoothstep(0.5, 0.0, length(vec2(dot(flipped, vStreak.xy), dot(flipped, vec2(-vStreak.y, vStreak.x)) * vStreak.z)));
                    vec3 heat = mix(vec3(2.4, 0.34, 0.04), vec3(8.0, 2.9, 0.62), vLook.z);
                    gl_FragColor = vec4(heat * spot * spot * vLook.y, 0.0);
                    return;
                }
                float wisp = texture2D(uNoise, gl_PointCoord * 0.35 + vLook.w * 7.0).r;
                float alpha = spot * smoothstep(0.18, 0.75, wisp + spot * 0.35) * vLook.y;
                float toSun = pow(max(dot(normalize(vPlace - uEye), uSun), 0.0), 4.0);
                vec3 colour = mix(vec3(0.115, 0.095, 0.080) + vec3(1.1, 0.62, 0.30) * toSun, vec3(0.030, 0.034, 0.045), uNight);
                gl_FragColor = vec4(colour * alpha, alpha);
            }`,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 25;

    let next = 0;
    let alive = 0;
    const random = (size: number) => (Math.random() - 0.5) * 2 * size;
    const add = (at: Vector3, way: Vector3, wild: number, hot: boolean) => {
        const i = next;
        next = (next + 1) % count;
        place.set([at.x + random(0.03), Math.max(0.015, at.y), at.z + random(0.03)], i * 3);
        speed.set([way.x + random(wild), way.y + Math.random() * wild * (hot ? 0.9 : 0.25), way.z + random(wild)], i * 3);
        age[i] = 0;
        span[i] = hot ? 0.25 + Math.random() * 0.75 : 1.1 + Math.random() * 1.5;
        look[i * 4 + 2] = hot ? 1 : 0;
        look[i * 4 + 3] = Math.random();
        alive = 3;
    };
    return {
        points,
        sparks: (at, way, amount, wild) => {
            for (let n = 0; n < amount; n++) add(at, way, wild, true);
        },
        dust: (at, way, amount, wild) => {
            for (let n = 0; n < amount; n++) add(at, way, wild, false);
        },
        step(delta) {
            alive -= delta;
            points.visible = alive > 0;
            if (alive <= 0) return;
            for (let i = 0; i < count; i++) {
                age[i] += delta;
                const life = age[i] / span[i];
                const hot = look[i * 4 + 2] > 0;
                if (life >= 1) {
                    look[i * 4 + 1] = 0;
                    if (hot) look[i * 4 + 2] = 1;
                    continue;
                }
                const drag = Math.exp(-delta * (hot ? 0.9 : 3.2));
                for (let axis = 0; axis < 3; axis++) speed[i * 3 + axis] *= drag;
                speed[i * 3 + 1] += delta * (hot ? -9.8 : 0.10);
                for (let axis = 0; axis < 3; axis++) place[i * 3 + axis] += speed[i * 3 + axis] * delta;
                const overRoof = place[i * 3 + 2] > -2.62;
                if (hot && place[i * 3 + 1] < 0.012 && overRoof && speed[i * 3 + 1] < 0) {
                    place[i * 3 + 1] = 0.012;
                    speed[i * 3 + 1] *= -0.42;
                }
                look[i * 4] = hot ? 0.017 * (1 - 0.5 * life) : 0.16 + 0.75 * Math.sqrt(life);
                look[i * 4 + 1] = hot ? 1 - life * life : 0.24 * Math.min(1, life * 6) * (1 - life) ** 1.5;
                if (hot) look[i * 4 + 2] = Math.max(0.02, 1 - life);
            }
            places.needsUpdate = looks.needsUpdate = speeds.needsUpdate = true;
        },
    };
}
