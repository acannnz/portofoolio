import {
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Color,
    Euler,
    Group,
    Material,
    Matrix4,
    Mesh,
    MeshStandardMaterial,
    Object3D,
    Quaternion,
    Raycaster,
    ShaderMaterial,
    Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { extend } from './surface';

/** Colour, roughness, metalness and shader branch per material slot of tools/build_pilot.py. */
const SLOTS: Record<string, [string, number, number, number]> = {
    armour: ['#17191c', 0.55, 0.35, 0],
    suit: ['#0b0c0e', 0.68, 0, 1],
    skin: ['#b67a52', 0.5, 0, 2],
    lips: ['#8a4a40', 0.42, 0, 3],
    hair: ['#6a4c3b', 0.5, 0, 4],
    lash: ['#060505', 0.6, 0, 3],
    eye: ['#b8b2aa', 0.14, 0, 3],
    iris: ['#2a170d', 0.1, 0, 3],
    pupil: ['#010101', 0.05, 0, 3],
    glint: ['#ffffff', 0.1, 0, 3],
};

/** The plates that come off, in the order the skills appear. `out` is where a plate floats to, `turn` how it tilts there. */
export const PLATES = [
    { name: 'plate_chest_R', out: new Vector3(-0.40, 0.15, 0.40), turn: new Euler(0.1, 0.5, 0.12) },
    { name: 'plate_chest_L', out: new Vector3(0.40, 0.15, 0.40), turn: new Euler(0.1, -0.5, -0.12) },
    { name: 'plate_shoulder_R', out: new Vector3(-0.33, -0.10, 0.20), turn: new Euler(0.2, 0.5, 0.35) },
    { name: 'plate_shoulder_L', out: new Vector3(0.33, -0.10, 0.20), turn: new Euler(0.2, -0.5, -0.35) },
    { name: 'plate_forearm_R', out: new Vector3(-0.28, -0.10, 0.28), turn: new Euler(0.3, 0.6, 0.2) },
    { name: 'plate_forearm_L', out: new Vector3(0.28, -0.10, 0.28), turn: new Euler(0.3, -0.6, -0.2) },
];

interface Plate {
    node: Object3D;
    home: Vector3;
    out: Vector3;
    turn: Quaternion;
}

export interface Pilot {
    group: Group;
    head: Object3D;
    /** Lifts plate `index` off the suit: 0 worn, 1 floating. */
    setPlate(index: number, amount: number, time: number): void;
    /** World position of a plate's centre. */
    plateAt(index: number, target: Vector3): Vector3;
    /** Brightness of the light lines on the armour. */
    lines: { value: number };
    /** Soft light from the visitor's left, for the chapters where the face is seen. */
    key: { value: number };
}

/** One geometry per node: slot looks become vertex data, so a node costs one draw call instead of one per slot. */
function flatten(node: Object3D, material: Material): Mesh {
    const pieces: BufferGeometry[] = [];
    node.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        const geometry = object.geometry as BufferGeometry;
        const [colour, roughness, metalness, branch] = SLOTS[(object.material as Material).name];
        const count = geometry.attributes.position.count;
        const tint = new Color(colour).toArray();
        const look = new Float32Array(count * 3);
        const dye = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            look.set([roughness, metalness, branch], i * 3);
            dye.set(tint, i * 3);
        }
        const piece = new BufferGeometry();
        piece.setIndex(geometry.index);
        for (const name of ['position', 'normal', 'color']) {
            const from = geometry.attributes[name];
            const plain = new BufferAttribute(new Float32Array(count * 3), 3);
            for (let i = 0; i < count; i++) plain.setXYZ(i, from.getX(i), from.getY(i), from.getZ(i));
            piece.setAttribute(name === 'color' ? 'worn' : name, plain);
        }
        piece.setAttribute('look', new BufferAttribute(look, 3));
        piece.setAttribute('dye', new BufferAttribute(dye, 3));
        pieces.push(piece);
    });
    const mesh = new Mesh(mergeGeometries(pieces), material);
    mesh.name = node.name;
    mesh.position.copy(node.position);
    mesh.scale.copy(node.scale);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
}

function armourMaterial(key: { value: number }): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ name: 'pilot', color: '#ffffff' });
    extend(material, {
        uniforms: { uKey: key },
        vertexHead: 'attribute vec3 worn;\nattribute vec3 look;\nattribute vec3 dye;\nvarying vec3 vWorn;\nvarying vec3 vLook;\nvarying vec3 vDye;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;',
        // Patterns follow the part, not the world, so they stay put while plates fly
        vertexBody: 'vWorn = worn;\nvLook = look;\nvDye = dye;\nvOwn = transformed * length(modelMatrix[0].xyz);\nvOwnNormal = normal;',
        head: 'uniform float uKey;\nvarying vec3 vWorn;\nvarying vec3 vLook;\nvarying vec3 vDye;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;',
        chunks: {
            color_fragment: /* glsl */ `
                float branch = floor(vLook.z + 0.5);
                float isArmour = step(branch, 0.5);
                float isSuit = step(0.5, branch) * step(branch, 1.5);
                float isSkin = step(1.5, branch) * step(branch, 2.5);
                float isHair = step(3.5, branch);
                vec3 facing = abs(vOwnNormal);
                vec2 own = facing.y > 0.7 ? vOwn.xz : facing.x > facing.z ? vOwn.zy : vOwn.xy;
                vec4 patches = texture2D(uNoise, own * 1.7);
                vec4 scratches = texture2D(uNoise, own * vec2(9.0, 1.1) + 0.37);
                vec4 grain = texture2D(uNoise, own * 13.0);
                float occlusion = vWorn.g;
                // Paint rubbed off along the ridges, down to the metal
                float bare = isArmour * smoothstep(0.45, 0.95, vWorn.b + (patches.r - 0.5) * 0.4 + (grain.g - 0.5) * 0.3);
                float nick = isArmour * smoothstep(0.70, 0.76, scratches.g) * smoothstep(0.45, 0.6, patches.g);
                diffuseColor.rgb = vDye;
                diffuseColor.rgb *= mix(1.0, mix(0.85, 1.18, patches.r), isArmour);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.205, 0.215), max(bare * 0.7, nick * 0.18));
                diffuseColor.rgb *= mix(1.0, vWorn.r, isHair);
                diffuseColor.rgb *= mix(1.0, mix(0.86, 1.12, grain.r), isSkin);
                // Weave of the suit; fades out before it can shimmer
                vec2 thread = own * 420.0;
                float near = 1.0 - smoothstep(0.35, 1.1, max(fwidth(thread.x), fwidth(thread.y)));
                float weave = sin(thread.x) * sin(thread.y) * near * isSuit;
                diffuseColor.rgb *= 1.0 + 0.35 * weave;`,
            roughnessmap_fragment: /* glsl */ `
                roughnessFactor = vLook.x + isArmour * ((patches.g - 0.5) * 0.12 + (grain.r - 0.5) * 0.10) - 0.10 * bare + 0.1 * weave;
                roughnessFactor = clamp(roughnessFactor, 0.05, 1.0);`,
            metalnessmap_fragment: 'metalnessFactor = mix(vLook.y, 0.9, max(bare, nick * 0.2));',
            normal_fragment_maps: /* glsl */ `
                vec2 dent = (grain.ba - 0.5) * (0.05 * isArmour + 0.07 * isSkin + 0.10 * isSuit) + (patches.ba - 0.5) * 0.05 * isArmour + (scratches.ba - 0.5) * 0.30 * isHair;
                normal = normalize(normal - (viewMatrix * vec4(dent.x, dent.y, dent.x, 0.0)).xyz);`,
            lights_fragment_maps: /* glsl */ `
                // Wrapped around the form like a large soft box
                float wrap = saturate(dot(geometryNormal, normalize((viewMatrix * vec4(-0.55, 0.45, 0.70, 0.0)).xyz)) * 0.72 + 0.28);
                irradiance += vec3(1.0, 0.93, 0.86) * wrap * wrap * uKey * mix(0.55, 1.0, isSkin);`,
            aomap_fragment: /* glsl */ `
                float shelter = mix(1.0, occlusion, 0.92);
                reflectedLight.indirectDiffuse *= shelter;
                reflectedLight.indirectSpecular *= smoothstep(0.12, 0.85, shelter);
                reflectedLight.directSpecular *= smoothstep(0.05, 0.5, shelter);
                // Light that enters skin leaves it redder, most where it falls at a shallow angle
                float graze = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
                reflectedLight.indirectDiffuse += isSkin * vec3(0.030, 0.008, 0.003) * graze * (1.0 - 0.8 * uNight);`,
        },
    });
    return material;
}

/** Thin light lines like the character on the current site: ribs, shoulder straps, belt. */
function addLines(body: Mesh, brightness: { value: number }): void {
    // x, y, length and tilt in the picture plane, in metres on the standing pilot; last: 1 chest, -1 back
    const lines: [number, number, number, number, number][] = [
        [0.118, 1.262, 0.05, 0.75, 1],
        [0.128, 1.232, 0.036, 0.75, 1],
        [0.104, 1.51, 0.03, 0, 1],
        [0, 1.062, 0.034, 0, 1],
        [0.115, 1.262, 0.055, 0.75, -1],
        [0.122, 1.232, 0.04, 0.75, -1],
        [0, 1.44, 0.07, Math.PI / 2, -1],
        [0, 1.062, 0.034, 0, -1],
    ];
    const pieces: BufferGeometry[] = [];
    body.updateMatrixWorld(true);
    for (const [x, y, length, tilt, front] of lines) {
        for (const side of x ? [-1, 1] : [1]) {
            const hit = new Raycaster(new Vector3(side * x, y, front * 2), new Vector3(0, 0, -front)).intersectObject(body)[0];
            if (!hit?.face) continue;
            const strip = new BoxGeometry(length, 0.0055, 0.008);
            const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, front), hit.face.normal);
            turn.multiply(new Quaternion().setFromEuler(new Euler(0, 0, side * tilt)));
            strip.applyMatrix4(new Matrix4().compose(hit.point, turn, new Vector3(1, 1, 1)));
            pieces.push(strip);
        }
    }
    if (!pieces.length) return;
    const material = new ShaderMaterial({
        uniforms: { uPower: brightness },
        vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform float uPower;\nvoid main() { gl_FragColor = vec4(vec3(0.42, 2.7, 4.2) * uPower + 0.004, 1.0); }',
    });
    const glow = new Mesh(mergeGeometries(pieces), material);
    glow.applyMatrix4(body.matrixWorld.clone().invert());
    body.add(glow);
}

/** Loads the armoured pilot from tools/finish_pilot.py. */
export async function loadPilot(): Promise<Pilot> {
    const { scene } = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}pilot.glb`);
    const key = { value: 0 };
    const material = armourMaterial(key);
    const group = new Group();
    for (const node of [...scene.children]) group.add(flatten(node, material));

    const find = (name: string) => {
        const node = group.getObjectByName(name);
        if (!node) throw new Error(`pilot.glb has no ${name}`);
        return node;
    };
    const lines = { value: 0 };
    addLines(find('body') as Mesh, lines);

    const plates: Plate[] = PLATES.map(({ name, out, turn }) => {
        const node = find(name);
        return { node, home: node.position.clone(), out, turn: new Quaternion().setFromEuler(turn) };
    });
    const rest = new Quaternion();
    return {
        group,
        head: find('head'),
        lines,
        key,
        setPlate(index, amount, time) {
            const { node, home, out, turn } = plates[index];
            node.position.copy(home).addScaledVector(out, amount);
            node.position.y += Math.sin(time * 0.9 + index * 1.7) * 0.012 * amount;
            node.quaternion.slerpQuaternions(rest, turn, amount);
        },
        plateAt: (index, target) => plates[index].node.getWorldPosition(target),
    };
}
