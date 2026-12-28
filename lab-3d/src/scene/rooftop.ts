import { BufferGeometry, CylinderGeometry, Euler } from 'three';
import { block, createRandom, merge, split, type Random } from './shapes';

// The pilot stands at the origin on the landing pad, facing +z. The city lies beyond the parapet, towards -z.
const SEED = 20261228;
const ROOF = { left: -9, right: 9, front: 8, back: -3.6 };
const PARAPET = { height: 0.5, thickness: 0.4 };
const JOINT = 0.018;

/** Height of the landing pad the pilot stands on. */
export const PAD_TOP = 0.04;

function cylinder(radius: number, height: number, sides: number, x: number, top: number, z: number): BufferGeometry {
    const geometry = new CylinderGeometry(radius, radius, height, sides);
    geometry.deleteAttribute('uv');
    const faceted = geometry.toNonIndexed();
    faceted.computeVertexNormals();
    return faceted.translate(x, top - height / 2, z);
}

function buildDeck(random: Random): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    let z = ROOF.back;
    for (const depth of split(ROOF.front - ROOF.back, 1.5, 2.1, random)) {
        let x = ROOF.left;
        for (const width of split(ROOF.right - ROOF.left, 1.7, 2.8, random)) {
            parts.push(
                block({
                    x: x + width / 2,
                    top: random(-0.006, 0),
                    z: z + depth / 2,
                    width: width - JOINT,
                    height: 0.12,
                    depth: depth - JOINT,
                    chamfer: 0.012,
                }),
            );
            x += width;
        }
        z += depth;
    }
    // Closes the joints from below
    parts.push(block({ x: 0, top: -0.04, z: (ROOF.front + ROOF.back) / 2, width: 18, height: 0.3, depth: 11.6 }));
    return parts;
}

function buildParapet(random: Random): BufferGeometry[] {
    const parts: BufferGeometry[] = [];
    let x = ROOF.left;
    for (const width of split(ROOF.right - ROOF.left, 2.2, 3.4, random)) {
        const z = ROOF.back - PARAPET.thickness / 2;
        const top = PARAPET.height;
        parts.push(
            block({ x: x + width / 2, top, z, width: width - JOINT, height: 0.7, depth: PARAPET.thickness }),
            // Overhanging cap
            block({
                x: x + width / 2,
                top: top + 0.09,
                z,
                width: width - JOINT,
                height: 0.09,
                depth: PARAPET.thickness + 0.14,
                chamfer: 0.02,
            }),
        );
        x += width;
    }
    return parts;
}

/** Cooling unit with fins on the visible side and a round fan housing on top. */
function buildCoolingUnit(x: number, z: number, width: number): BufferGeometry[] {
    const height = 0.95;
    const depth = 0.9;
    const parts = [
        block({ x, top: 0.12, z, width: width - 0.2, height: 0.12, depth: depth - 0.2 }),
        block({ x, top: height, z, width, height: height - 0.12, depth, chamfer: 0.025 }),
        cylinder(0.32, 0.14, 16, x, height + 0.12, z),
    ];
    for (let i = 0; i < 6; i++) {
        parts.push(
            block({
                x,
                top: 0.34 + i * 0.1,
                z: z + depth / 2 + 0.01,
                width: width - 0.24,
                height: 0.035,
                depth: 0.06,
                chamfer: 0.006,
                tilt: new Euler(0.5, 0, 0),
            }),
        );
    }
    return parts;
}

function buildEquipment(): BufferGeometry[] {
    return [
        ...buildCoolingUnit(-3.3, -2.5, 1.5),
        ...buildCoolingUnit(-5.1, -2.5, 1.5),
        // Stair house on the right, with its door recess and a mast
        block({ x: 3.8, top: 2.1, z: -2.3, width: 2.4, height: 2.1, depth: 2, chamfer: 0.03 }),
        block({ x: 3.8, top: 2.2, z: -2.3, width: 2.65, height: 0.12, depth: 2.25, chamfer: 0.02 }),
        block({ x: 3.5, top: 1.75, z: -1.29, width: 0.85, height: 1.75, depth: 0.06 }),
        cylinder(0.035, 2.6, 8, 4.5, 4.8, -2.7),
        cylinder(0.018, 1.1, 6, 4.5, 5.8, -2.7),
        // Pipes along the parapet
        block({ x: 0.6, top: 0.2, z: -3.4, width: 6, height: 0.1, depth: 0.1, chamfer: 0.03 }),
        block({ x: 0.6, top: 0.34, z: -3.42, width: 6, height: 0.07, depth: 0.07, chamfer: 0.02 }),
    ];
}

/** Low landing pad that anchors the pilot to the roof. */
function buildPad(): BufferGeometry[] {
    return [cylinder(1.15, 0.05, 32, 0, 0.02, 0), cylinder(0.92, 0.05, 32, 0, PAD_TOP, 0)];
}

export function buildRooftop(): BufferGeometry {
    const random = createRandom(SEED);
    return merge([...buildDeck(random), ...buildParapet(random), ...buildEquipment(), ...buildPad()]);
}
