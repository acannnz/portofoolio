import { BoxGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { shared, SKY } from './shared';

const SEED = 4177;
const STREET = -80;
/** The avenue the camera flies along. */
export const AVENUE = { x: -6, halfWidth: 15 };
const ROWS = 18;
const COLUMNS = 5;

function randomizer(seed: number): (min: number, max: number) => number {
    let state = seed >>> 0;
    return (min, max) => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min);
    };
}

interface Box {
    centre: [number, number, number];
    size: [number, number, number];
    /** Random per tower; 2 and up marks an antenna. */
    seed: number;
}

function layOut(): Box[] {
    const random = randomizer(SEED);
    const boxes: Box[] = [];
    const add = (x: number, bottom: number, z: number, w: number, h: number, d: number, seed: number) =>
        boxes.push({ centre: [x, bottom + h / 2, z], size: [w, h, d], seed });

    for (let row = 0; row < ROWS; row++) {
        for (const side of [-1, 1]) {
            let edge = AVENUE.halfWidth + random(0, 4);
            for (let column = 0; column < COLUMNS; column++) {
                const width = random(13, 21);
                const depth = random(13, 21);
                const x = AVENUE.x + side * (edge + width / 2);
                const z = -90 - row * 27 - random(0, 8);
                edge += width + random(5, 11);
                const seed = random(0, 1);
                const tall = random(0, 1) > (column === 0 ? 0.5 : 0.62);
                const top = tall ? random(20, 54) + row * 0.8 : random(-24, 9) + row * 0.6;
                add(x, STREET, z, width, top - STREET, depth, seed);
                if (tall) {
                    const rise = random(7, 18);
                    const inner = random(0.55, 0.78);
                    add(x, top, z, width * inner, rise, depth * inner, seed);
                    add(x, top + rise, z, width * inner * 0.45, rise * 0.4, depth * inner * 0.45, seed);
                    add(x + random(-1, 1), top + rise * 1.4, z, 0.35, random(8, 17), 0.35, 2 + seed);
                    // Corner fins give the big faces a second scale
                    if (random(0, 1) > 0.4) {
                        for (const sx of [-1, 1]) add(x + sx * width * 0.5, STREET, z + depth * 0.5, 0.9, top - STREET + 1.6, 0.9, seed);
                    }
                } else {
                    // Plant rooms and tanks on the lower roofs
                    add(x + random(-0.25, 0.25) * width, top, z, width * random(0.25, 0.45), random(1.6, 4), depth * 0.4, seed);
                    add(x + random(-0.35, 0.35) * width, top, z + depth * 0.3, 2.2, random(0.8, 1.6), 2.2, seed);
                }
            }
        }
    }
    return boxes;
}

function instanced(boxes: Box[], material: ShaderMaterial): InstancedMesh {
    const mesh = new InstancedMesh(new BoxGeometry(), material, boxes.length);
    const matrix = new Matrix4();
    const level = new Quaternion();
    boxes.forEach(({ centre, size }, index) => mesh.setMatrixAt(index, matrix.compose(new Vector3(...centre), level, new Vector3(...size))));
    mesh.geometry.setAttribute('seed', new InstancedBufferAttribute(Float32Array.from(boxes, (box) => box.seed), 1));
    mesh.frustumCulled = false;
    return mesh;
}

function towers(): InstancedMesh {
    const material = new ShaderMaterial({
        uniforms: shared,
        vertexShader: /* glsl */ `
            attribute float seed;
            varying vec3 vPlace;
            varying vec3 vFacing;
            varying vec3 vInside;
            varying float vSeed;
            void main() {
                vec4 place = instanceMatrix * vec4(position, 1.0);
                vPlace = place.xyz;
                vFacing = normal;
                vInside = position;
                vSeed = seed;
                gl_Position = projectionMatrix * viewMatrix * place;
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vPlace;
            varying vec3 vFacing;
            varying vec3 vInside;
            varying float vSeed;
            ${SKY}
            // 1 inside |x| < edge, antialiased
            float within(float x, float edge, float soft) { return smoothstep(edge + soft, edge - soft, abs(x)); }

            void main() {
                float haze = hazeAmount(vPlace);
                vec3 view = normalize(vPlace - uEye);
                vec3 behind = skyColour(view);
                if (haze > 0.985) { gl_FragColor = vec4(behind, 1.0); return; }

                vec3 n = vFacing;
                float upright = step(abs(n.y), 0.5);
                bool sideways = abs(n.x) > 0.5;
                vec3 along = sideways ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
                vec2 wall = vec2(dot(vPlace, along), vPlace.y);
                float seed = fract(vSeed);
                vec2 cellSize = vec2(mix(1.25, 2.3, fract(seed * 7.13)), mix(2.7, 3.5, fract(seed * 3.77)));
                vec2 grid = wall / cellSize;
                vec2 cell = floor(grid);
                vec2 at = fract(grid) - 0.5;
                vec2 soft = clamp(fwidth(grid), 0.001, 1.0);
                float blur = smoothstep(0.35, 1.0, max(soft.x, soft.y));

                float slim = fract(seed * 11.7);
                vec2 opening = vec2(mix(0.30, 0.44, slim), mix(0.27, 0.38, fract(seed * 5.3)));
                float glass = within(at.x, opening.x, soft.x) * within(at.y, opening.y, soft.y) * upright;
                glass = mix(glass, opening.x * opening.y * 3.4 * upright, blur);
                // No windows on fins and antennas
                float narrow = step(2.0, vSeed);
                glass *= 1.0 - narrow;

                vec4 dirt = texture2D(uNoise, vec2(wall.x * 0.05, wall.y * 0.008) + seed);
                vec4 stain = texture2D(uNoise, wall * 0.045 + seed * 3.0);
                vec3 base = mix(vec3(0.085, 0.082, 0.080), vec3(0.24, 0.215, 0.19), fract(seed * 17.3));
                base *= mix(0.55, 1.25, dirt.g) * mix(0.75, 1.15, stain.r);
                // Floor lines and the shadow each window sits in
                float floorLine = within(abs(at.y) - 0.5, 0.035, soft.y) * (1.0 - blur) * upright;
                base *= 1.0 - 0.45 * floorLine;

                float sun = 1.0 - smoothstep(0.12, 0.55, uNight);
                float facing = max(dot(n, uSun), 0.0);
                float height = smoothstep(-60.0, 20.0, vPlace.y);
                vec3 ambient = mix(vec3(0.150, 0.165, 0.185), vec3(0.0055, 0.0095, 0.019), uNight) * mix(0.35, 1.0, height) * (n.y > 0.5 ? 1.4 : 0.85);
                // City light from the streets below
                ambient += mix(vec3(0.012, 0.007, 0.003), vec3(0.050, 0.026, 0.013), uNight) * smoothstep(26.0, -40.0, vPlace.y);
                vec3 light = ambient * 3.0 + vec3(2.39, 1.58, 0.91) * facing * sun * 3.0;
                vec3 colour = base * light * 0.42;

                if (glass > 0.001) {
                    // A room behind every pane: the ray is followed to its back wall, ceiling or side
                    vec3 ray = vec3(dot(view, along) / cellSize.x, view.y / cellSize.y, -dot(view, n) / 4.0);
                    vec3 from = vec3(at / (opening * 2.0) , 0.0);
                    vec3 reach = (sign(ray) * 0.5 - vec3(from.xy, -0.5)) / (ray + 1e-5);
                    float far = min(min(abs(reach.x), abs(reach.y)), 1.0 / max(ray.z, 1e-3));
                    vec3 spot = from + ray * far;
                    float corner = 0.55 + 0.45 * smoothstep(0.52, 0.25, max(abs(spot.x), abs(spot.y)));
                    float ceiling = smoothstep(0.1, 0.48, spot.y);

                    float pick = hash(cell + floor(seed * 91.0));
                    float story = hash(vec2(cell.y, floor(seed * 57.0)));
                    float share = mix(0.05, 0.34 + 0.34 * step(0.72, story), smoothstep(0.05, 0.75, uNight));
                    float lit = step(1.0 - share, pick);
                    vec3 warm = mix(vec3(1.0, 0.56, 0.23), vec3(0.72, 0.86, 1.0), step(0.74, hash(cell + 7.3)));
                    vec3 room = warm * (corner * 0.55 + ceiling * 0.9) * (0.35 + 1.1 * hash(cell + 3.1));
                    // Beyond what the eye resolves, the average of all rooms
                    room = mix(room * lit, vec3(0.92, 0.62, 0.36) * share * 0.55, blur);
                    vec3 mirrored = reflect(view, normalize(n + vec3((hash(cell) - 0.5) * 0.03, (hash(cell + 5.0) - 0.5) * 0.03, 0.0)));
                    float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(-view, n), 0.0), 5.0);
                    vec3 pane = skyColour(mirrored) * fresnel * 1.5 + room * mix(0.9, 1.25, uNight) + vec3(0.004, 0.006, 0.008);
                    colour = mix(colour, pane, glass);
                }
                if (narrow > 0.5) {
                    colour = vec3(0.01);
                    float blink = smoothstep(0.6, 1.0, sin(uTime * 1.8 + seed * 30.0));
                    colour += vec3(7.0, 0.35, 0.16) * smoothstep(0.455, 0.47, vInside.y) * (0.25 + blink) * (0.4 + 0.6 * uNight);
                }
                gl_FragColor = vec4(mix(colour, behind, haze), 1.0);
            }`,
    });
    return instanced(layOut(), material);
}

/** Lanes of flying traffic between the towers: tail lights one way, headlights the other. */
function traffic(count: number): InstancedMesh {
    const random = randomizer(77);
    const material = new ShaderMaterial({
        uniforms: shared,
        vertexShader: /* glsl */ `
            attribute vec4 lane;
            attribute vec4 trip;
            varying vec3 vPlace;
            varying vec3 vGlow;
            uniform float uTime;
            void main() {
                float run = fract(trip.x + uTime * trip.y) * 620.0;
                bool across = lane.w > 0.5;
                vec3 size = across ? vec3(2.8, 0.12, 0.24) : vec3(0.24, 0.12, 2.8);
                vec3 centre = across ? vec3(run - 310.0, lane.y, lane.z) : vec3(lane.x, lane.y, -30.0 - (trip.z > 0.5 ? run : 620.0 - run));
                vPlace = centre + position * size;
                vGlow = trip.z > 0.5 ? vec3(3.4, 0.30, 0.10) : vec3(3.0, 2.3, 1.5);
                gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vPlace;
            varying vec3 vGlow;
            ${SKY}
            void main() { gl_FragColor = vec4(hazed(vGlow * mix(0.55, 1.2, uNight), vPlace), 1.0); }`,
    });
    const mesh = new InstancedMesh(new BoxGeometry(), material, count);
    const lanes = new Float32Array(count * 4);
    const trips = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        const away = i % 2;
        const across = i % 4 === 3;
        const layer = Math.floor(random(0, 4));
        lanes.set([AVENUE.x + (away ? 1 : -1) * (3 + layer * 2.1), across ? 16 + layer * 6 : -17 + layer * 3.5, -66 - Math.floor(random(0, 9)) * 54 + 8, across ? 1 : 0], i * 4);
        trips.set([random(0, 1), random(0.010, 0.016), away, 0], i * 4);
        mesh.setMatrixAt(i, new Matrix4());
    }
    mesh.geometry.setAttribute('lane', new InstancedBufferAttribute(lanes, 4));
    mesh.geometry.setAttribute('trip', new InstancedBufferAttribute(trips, 4));
    mesh.frustumCulled = false;
    return mesh;
}

export function buildCity(): Group {
    const city = new Group();
    city.add(towers(), traffic(170));
    return city;
}
