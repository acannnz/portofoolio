import {
    BufferGeometry,
    Euler,
    Float32BufferAttribute,
    LatheGeometry,
    Matrix4,
    PlaneGeometry,
    Quaternion,
    Vector2,
    Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Shapes only: no DOM, no materials, no Math.random(). Tahap 3 runs this same file outside the
// browser to export the bake mesh, so the output must be identical on every run.
//
// Units are metres. The terrace top is y = 0, the pool lies towards -z, the visitor stands at +z.

const SEED = 20261228;

const TERRACE = { left: -9, right: 9, front: 10, back: -4 };
const JOINT = 0.025;
const SLAB_HEIGHT = 0.14;

const COPING_DEPTH = 0.55;
const POOL_EDGE = TERRACE.back - COPING_DEPTH;

// Shallow and deep on purpose: steeper steps would be hidden behind the terrace edge
const STAIR = { halfWidth: 1.45, steps: 4, rise: 0.11, run: 1 };

const PILLAR = { x: 2.2, z: -2.9, width: 0.72 };
const PEDESTAL = { x: 0, z: -1.7, height: 1.05 };

export const WATER_LEVEL = -0.4;

/** Where the lantern will rest once it is placed (Tahap 5). */
export const LANTERN_SEAT = new Vector3(PEDESTAL.x, PEDESTAL.height, PEDESTAL.z);

export interface SceneGeometry {
    /** Every static stone part, merged into one draw call. */
    stone: BufferGeometry;
    water: BufferGeometry;
}

type Random = (min: number, max: number) => number;

/** mulberry32: a tiny seeded generator, the same sequence on every device. */
function createRandom(seed: number): Random {
    let state = seed;
    return (min, max) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return min + (max - min) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
    };
}

/** Splits `length` into pieces of roughly min..max that add up to it exactly. */
function split(length: number, min: number, max: number, random: Random): number[] {
    const pieces: number[] = [];
    let total = 0;
    while (total < length - min / 2) {
        const piece = random(min, max);
        pieces.push(piece);
        total += piece;
    }
    return pieces.map((piece) => (piece * length) / total);
}

/** Box centred on the origin with all edges cut at 45 degrees, flat shaded (44 triangles). */
function chamferedBox(width: number, height: number, depth: number, chamfer: number): BufferGeometry {
    const half = [width / 2, height / 2, depth / 2];
    const triangles: Vector3[] = [];

    // Each corner of the box becomes three points, one on each face it touches
    const corner = (signs: number[], face: number) =>
        new Vector3().fromArray(signs.map((sign, axis) => sign * (axis === face ? half[axis] : half[axis] - chamfer)));

    // The box is convex around the origin, so any triangle facing inwards just needs flipping
    const addTriangle = (a: Vector3, b: Vector3, c: Vector3) => {
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        triangles.push(...(normal.dot(a) >= 0 ? [a, b, c] : [a, c, b]));
    };
    const addQuad = (a: Vector3, b: Vector3, c: Vector3, d: Vector3) => {
        addTriangle(a, b, c);
        addTriangle(a, c, d);
    };
    const signsFor = (entries: [axis: number, sign: number][]) => {
        const signs = [0, 0, 0];
        for (const [axis, sign] of entries) signs[axis] = sign;
        return signs;
    };

    for (let i = 0; i < 3; i++) {
        const j = (i + 1) % 3;
        const k = (i + 2) % 3;
        for (const si of [-1, 1]) {
            addQuad(
                corner(signsFor([[i, si], [j, -1], [k, -1]]), i),
                corner(signsFor([[i, si], [j, 1], [k, -1]]), i),
                corner(signsFor([[i, si], [j, 1], [k, 1]]), i),
                corner(signsFor([[i, si], [j, -1], [k, 1]]), i),
            );
            for (const sj of [-1, 1]) {
                const start = signsFor([[i, si], [j, sj], [k, -1]]);
                const end = signsFor([[i, si], [j, sj], [k, 1]]);
                addQuad(corner(start, i), corner(start, j), corner(end, j), corner(end, i));
            }
        }
    }
    for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
            for (const z of [-1, 1]) {
                addTriangle(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2));
            }
        }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute(
        'position',
        new Float32BufferAttribute(triangles.flatMap((point) => point.toArray()), 3),
    );
    geometry.computeVertexNormals();
    return geometry;
}

interface Block {
    /** Centre of the footprint and height of the top face. */
    x: number;
    top: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    chamfer?: number;
    tilt?: Euler;
}

function block({ x, top, z, width, height, depth, chamfer = 0.015, tilt = new Euler() }: Block): BufferGeometry {
    return chamferedBox(width, height, depth, chamfer).applyMatrix4(
        new Matrix4().compose(
            new Vector3(x, top - height / 2, z),
            new Quaternion().setFromEuler(tilt),
            new Vector3(1, 1, 1),
        ),
    );
}

function buildTerrace(random: Random): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    const width = TERRACE.right - TERRACE.left;
    const depth = TERRACE.front - TERRACE.back;

    let z = TERRACE.back;
    for (const rowDepth of split(depth, 0.95, 1.45, random)) {
        let x = TERRACE.left;
        for (const slabWidth of split(width, 1.1, 2.2, random)) {
            parts.push(
                block({
                    x: x + slabWidth / 2,
                    top: random(-0.012, 0.004),
                    z: z + rowDepth / 2,
                    width: slabWidth - JOINT,
                    height: SLAB_HEIGHT,
                    depth: rowDepth - JOINT,
                    tilt: new Euler(random(-0.004, 0.004), 0, random(-0.004, 0.004)),
                }),
            );
            x += slabWidth;
        }
        z += rowDepth;
    }

    // Bedding under the slabs: closes the joints and forms the wall standing in the pool
    parts.push(
        block({
            x: (TERRACE.left + TERRACE.right) / 2,
            top: -0.05,
            z: (TERRACE.front + TERRACE.back) / 2 - COPING_DEPTH / 2 + 0.05,
            width: width - 0.1,
            height: 1.2,
            depth: depth + COPING_DEPTH - 0.1,
        }),
    );
    return parts;
}

/** Heavier blocks along the pool, slightly proud of the slabs, left open where the stairs go down. */
function buildCoping(random: Random): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    const sides = [
        { start: TERRACE.left, end: -STAIR.halfWidth },
        { start: STAIR.halfWidth, end: TERRACE.right },
    ];
    for (const { start, end } of sides) {
        let x = start;
        for (const width of split(end - start, 1.5, 2.4, random)) {
            parts.push(
                block({
                    x: x + width / 2,
                    top: 0.05 + random(-0.006, 0.006),
                    z: TERRACE.back - COPING_DEPTH / 2,
                    width: width - JOINT,
                    height: 0.24,
                    depth: COPING_DEPTH,
                    chamfer: 0.03,
                }),
            );
            x += width;
        }
    }
    return parts;
}

/** Steps between the pillars; the last one sits under water. */
function buildStairs(random: Random): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    const width = STAIR.halfWidth * 2;
    parts.push(
        block({
            x: 0,
            top: 0,
            z: TERRACE.back - COPING_DEPTH / 2,
            width: width - JOINT,
            height: 0.24,
            depth: COPING_DEPTH,
            chamfer: 0.03,
        }),
    );
    for (let step = 1; step <= STAIR.steps; step++) {
        parts.push(
            block({
                x: random(-0.01, 0.01),
                top: -STAIR.rise * step,
                z: POOL_EDGE - STAIR.run * (step - 0.5),
                width,
                height: 0.9,
                depth: STAIR.run,
                chamfer: 0.025,
            }),
        );
    }
    return parts;
}

/** Plain square pillar: plinth, stacked shaft blocks, cap. */
function buildPillar(x: number, random: Random): BufferGeometry[] {
    const { z, width } = PILLAR;
    const base = (extra: number) => ({ x, z, width: width + extra, depth: width + extra });
    const parts = [
        block({ ...base(0.42), top: 0.2, height: 0.24, chamfer: 0.025 }),
        block({ ...base(0.2), top: 0.36, height: 0.16, chamfer: 0.04 }),
    ];

    let bottom = 0.36;
    for (const height of split(4.1, 0.85, 1.25, random)) {
        parts.push(
            block({
                ...base(random(-0.012, 0.004)),
                top: bottom + height,
                height,
                chamfer: 0.018,
                tilt: new Euler(0, random(-0.008, 0.008), 0),
            }),
        );
        bottom += height;
    }

    parts.push(
        block({ ...base(0.14), top: bottom + 0.12, height: 0.12, chamfer: 0.03 }),
        block({ ...base(0.36), top: bottom + 0.36, height: 0.24, chamfer: 0.035 }),
    );
    return parts;
}

/** Octagonal pedestal with a shallow dish on top that will hold the lantern. */
function buildPedestal(): BufferGeometry[] {
    const { x, z, height } = PEDESTAL;
    const profile = [
        [0.46, -0.02],
        [0.46, 0.14],
        [0.44, 0.16],
        [0.36, 0.16],
        [0.34, 0.18],
        [0.31, 0.86],
        [0.33, 0.88],
        [0.4, 0.92],
        [0.42, 0.94],
        [0.42, 1.06],
        [0.4, 1.08],
        [0.3, 1.08],
        [0.27, 1.05],
        [0.001, 1.05],
    ].map(([radius, y]) => new Vector2(radius, (y * height) / 1.05));

    const lathe = new LatheGeometry(profile, 8, Math.PI / 8);
    lathe.deleteAttribute('uv');
    const faceted = lathe.toNonIndexed();
    faceted.computeVertexNormals();
    return [faceted.translate(x, 0, z)];
}

function merge(parts: BufferGeometry[]): BufferGeometry {
    const merged = mergeGeometries(parts);
    if (!merged) throw new Error('Scene parts have incompatible attributes');
    for (const part of parts) part.dispose();
    return merged;
}

export function buildSceneGeometry(): SceneGeometry {
    const random = createRandom(SEED);
    return {
        stone: merge([
            ...buildTerrace(random),
            ...buildCoping(random),
            ...buildStairs(random),
            ...buildPillar(-PILLAR.x, random),
            ...buildPillar(PILLAR.x, random),
            ...buildPedestal(),
        ]),
        water: new PlaneGeometry(600, 300)
            .rotateX(-Math.PI / 2)
            .translate(0, WATER_LEVEL, POOL_EDGE + 0.2 - 150),
    };
}
