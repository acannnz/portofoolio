import { BoxGeometry, Color, Group, InstancedMesh, Material, Matrix4, Quaternion, Vector3 } from 'three';
import { createRandom } from './shapes';

// Far scenery, never lightmapped: every tower part and every sign is one instance of the same box.
const SEED = 7741;
const STREET_Y = -70;
const AVENUE_HALF_WIDTH = 7;
const ROWS = 11;
const COLUMNS = 6;

interface Box {
    x: number;
    bottom: number;
    z: number;
    width: number;
    height: number;
    depth: number;
    shade: number;
}

function instances(boxes: Box[], material: Material): InstancedMesh {
    const mesh = new InstancedMesh(new BoxGeometry(), material, boxes.length);
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const position = new Vector3();
    const scale = new Vector3();
    const color = new Color();
    boxes.forEach((box, index) => {
        position.set(box.x, box.bottom + box.height / 2, box.z);
        scale.set(box.width, box.height, box.depth);
        mesh.setMatrixAt(index, matrix.compose(position, rotation, scale));
        mesh.setColorAt(index, color.setScalar(box.shade));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
}

/** Towers on both sides of an avenue that runs away from the roof, tallest near the street. */
export function buildCity(towerMaterial: Material, signMaterial: Material): Group {
    const random = createRandom(SEED);
    const towers: Box[] = [];
    const signs: Box[] = [];

    for (let row = 0; row < ROWS; row++) {
        for (let column = 0; column < COLUMNS; column++) {
            for (const side of [-1, 1]) {
                const width = random(13, 19);
                const depth = random(14, 20);
                const x = side * (AVENUE_HALF_WIDTH + column * 23 + width / 2 + random(0, 3));
                const z = -38 - row * 27 - random(0, 6);
                // Roof heights relative to our own roof: a few landmarks, mostly mid-rise
                const landmark = random(0, 1) > 0.62;
                // The far end rises too, so the avenue closes on a skyline instead of an empty horizon
                const rise = row * 1.6;
                const top = (landmark ? random(12, 30) : random(-16, 6)) + rise;
                const shade = random(0.75, 1);
                const tower = { x, z, width, depth, shade };

                towers.push({ ...tower, bottom: STREET_Y, height: top - STREET_Y });
                if (landmark) {
                    const setback = random(6, 14);
                    const inner = random(0.55, 0.75);
                    towers.push(
                        { ...tower, bottom: top, height: setback, width: width * inner, depth: depth * inner },
                        { ...tower, bottom: top + setback, height: random(8, 16), width: 0.5, depth: 0.5 },
                    );
                } else {
                    const offset = random(-0.25, 0.25) * width;
                    towers.push({ ...tower, x: x + offset, bottom: top, height: random(1.5, 4), width: width * 0.35, depth: depth * 0.4 });
                }

                // Vertical signs stick out over the avenue, wide ones sit on the front face
                if (column < 2 && random(0, 1) > 0.35) {
                    const height = random(7, 17);
                    signs.push({
                        x: x - side * (width / 2 + 0.9),
                        bottom: top - height - random(1, 5),
                        z: z + depth / 2 - 1.5,
                        width: 1.8,
                        height,
                        depth: 0.5,
                        shade: 1,
                    });
                }
                if (random(0, 1) > 0.7) {
                    signs.push({
                        x: x + random(-0.15, 0.15) * width,
                        bottom: top - random(6, 9),
                        z: z + depth / 2 + 0.3,
                        width: width * random(0.4, 0.65),
                        height: random(2.5, 4.5),
                        depth: 0.4,
                        shade: 1,
                    });
                }
            }
        }
    }

    const city = new Group();
    city.add(instances(towers, towerMaterial), instances(signs, signMaterial));
    return city;
}
