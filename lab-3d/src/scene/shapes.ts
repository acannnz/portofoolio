import { BufferGeometry, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Building blocks shared by the procedural parts of the scene. No DOM and no Math.random():
// Tahap 3 runs the same code outside the browser, and the result must be identical every time.

export type Random = (min: number, max: number) => number;

/** mulberry32: a tiny seeded generator, the same sequence on every device. */
export function createRandom(seed: number): Random {
    let state = seed;
    return (min, max) => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return min + (max - min) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
    };
}

/** Splits `length` into pieces of roughly min..max that add up to it exactly. */
export function split(length: number, min: number, max: number, random: Random): number[] {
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

export interface Block {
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

export function block({ x, top, z, width, height, depth, chamfer = 0.015, tilt = new Euler() }: Block): BufferGeometry {
    return chamferedBox(width, height, depth, chamfer).applyMatrix4(
        new Matrix4().compose(
            new Vector3(x, top - height / 2, z),
            new Quaternion().setFromEuler(tilt),
            new Vector3(1, 1, 1),
        ),
    );
}

/** Joins parts into one geometry (one draw call) and frees the originals. */
export function merge(parts: BufferGeometry[]): BufferGeometry {
    const merged = mergeGeometries(parts);
    if (!merged) throw new Error('Scene parts have incompatible attributes');
    for (const part of parts) part.dispose();
    return merged;
}
