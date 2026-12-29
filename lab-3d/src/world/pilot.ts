import {
    AdditiveBlending,
    BoxGeometry,
    BufferAttribute,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DoubleSide,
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
    Skeleton,
    SkinnedMesh,
    Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildRig, type Rig } from './rig';
import { shared } from './shared';
import { extend } from './surface';
import { asset } from '../asset';

/** Colour, roughness, metalness and shader branch per material slot of tools/build_pilot.py. */
const SLOTS: Record<string, [string, number, number, number]> = {
    armour: ['#17191c', 0.55, 0.35, 0],
    suit: ['#0b0c0e', 0.68, 0, 1],
    visor: ['#05070a', 0.07, 0.6, 2],
};

/** The plates that come off, in the order the skills appear. `out` is where a plate floats to, `turn` how it tilts there. */
export const PLATES = [
    { name: 'plate_chest_R', out: new Vector3(-0.40, 0.15, 0.40), turn: new Euler(0.1, 0.5, 0.12) },
    { name: 'plate_chest_L', out: new Vector3(0.40, 0.15, 0.40), turn: new Euler(0.1, -0.5, -0.12) },
    { name: 'plate_shoulder_R', out: new Vector3(-0.33, -0.10, 0.20), turn: new Euler(0.2, 0.5, 0.35) },
    { name: 'plate_shoulder_L', out: new Vector3(0.33, -0.10, 0.20), turn: new Euler(0.2, -0.5, -0.35) },
    { name: 'plate_forearm_R', out: new Vector3(-0.42, -0.17, 0.24), turn: new Euler(0.3, 0.6, 0.2) },
    { name: 'plate_forearm_L', out: new Vector3(0.42, -0.17, 0.24), turn: new Euler(0.3, -0.6, -0.2) },
];

interface Plate {
    node: Object3D;
    bone: Object3D;
    /** Where the plate sits on its bone. */
    home: Matrix4;
    out: Vector3;
    turn: Quaternion;
}

export interface Pilot {
    group: Group;
    rig: Rig;
    /** Lifts plate `index` off the suit: 0 worn, 1 floating. Call after the pose is applied. `spin` turns a floating plate. */
    setPlate(index: number, amount: number, time: number, spin: number): void;
    /** World position of a plate's centre. */
    plateAt(index: number, target: Vector3): Vector3;
    /** Brightness of the light lines on the armour. */
    lines: { value: number };
    /** Soft light from the visitor's left, for the chapters where he faces the visitor. */
    key: { value: number };
    /** Jets under the boots and on the back, 0 to 1, and the ones in his palms. */
    thrust: { value: number };
    palms: { value: number };
    /** Light in the visor: 0 off, 1 awake. */
    visor: { value: number };
    /** Where the bright spot on the visor sits, sideways, about -1..1. */
    gaze: { value: number };
}

const VARYINGS = 'varying vec3 vWorn;\nvarying vec3 vLook;\nvarying vec3 vDye;\nvarying vec3 vOwn;\nvarying vec3 vOwnNormal;';

/** One geometry per node: slot looks become vertex data, so a node costs one draw call instead of one per slot. */
function flatten(node: Object3D, material: Material, skinned = false): Mesh {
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
            const scale = name === 'position' ? node.scale.x : 1;
            for (let i = 0; i < count; i++) plain.setXYZ(i, from.getX(i) * scale, from.getY(i) * scale, from.getZ(i) * scale);
            piece.setAttribute(name === 'color' ? 'worn' : name, plain);
        }
        piece.setAttribute('look', new BufferAttribute(look, 3));
        piece.setAttribute('dye', new BufferAttribute(dye, 3));
        if (skinned) for (const name of ['skinIndex', 'skinWeight']) piece.setAttribute(name, geometry.attributes[name]);
        pieces.push(piece);
    });
    const mesh = skinned ? new SkinnedMesh(mergeGeometries(pieces), material) : new Mesh(mergeGeometries(pieces), material);
    mesh.name = node.name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
}

function armourMaterial(key: { value: number }, visor: { value: number }, gaze: { value: number }, bare: { value: number }): MeshStandardMaterial {
    const material = new MeshStandardMaterial({ name: 'pilot', color: '#ffffff' });
    extend(material, {
        uniforms: { uKey: key, uVisor: visor, uGaze: gaze, uBare: bare },
        vertexHead: `attribute vec3 worn;\nattribute vec3 look;\nattribute vec3 dye;\n${VARYINGS}`,
        // Patterns follow the part, not the world, so they stay put while plates fly
        vertexBody: 'vWorn = worn;\nvLook = look;\nvDye = dye;\nvOwn = position;\nvOwnNormal = normal;',
        head: `uniform float uKey;\nuniform float uVisor;\nuniform float uGaze;\nuniform float uBare;\n${VARYINGS}`,
        chunks: {
            color_fragment: /* glsl */ `
                float branch = floor(vLook.z + 0.5);
                float isArmour = step(branch, 0.5);
                float isSuit = step(0.5, branch) * step(branch, 1.5);
                float isGlass = step(1.5, branch);
                vec3 facing = abs(vOwnNormal);
                vec2 own = facing.y > 0.7 ? vOwn.xz : facing.x > facing.z ? vOwn.zy : vOwn.xy;
                vec4 patches = texture2D(uNoise, own * 1.7);
                vec4 scratches = texture2D(uNoise, own * vec2(9.0, 1.1) + 0.37);
                vec4 grain = texture2D(uNoise, own * 13.0);
                float occlusion = mix(vWorn.g, vWorn.r, uBare);
                // Paint rubbed off along the ridges, down to the metal
                float bare = isArmour * smoothstep(0.45, 0.95, vWorn.b + (patches.r - 0.5) * 0.4 + (grain.g - 0.5) * 0.3);
                float nick = isArmour * smoothstep(0.70, 0.76, scratches.g) * smoothstep(0.45, 0.6, patches.g);
                diffuseColor.rgb = vDye;
                diffuseColor.rgb *= mix(1.0, mix(0.85, 1.18, patches.r), isArmour);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.205, 0.215), max(bare * 0.7, nick * 0.18));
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
                vec2 dent = (grain.ba - 0.5) * (0.05 * isArmour + 0.10 * isSuit) + (patches.ba - 0.5) * 0.05 * isArmour;
                normal = normalize(normal - (viewMatrix * vec4(dent.x, dent.y, dent.x, 0.0)).xyz);`,
            lights_fragment_maps: /* glsl */ `
                // Wrapped around the form like a large soft box
                float wrap = saturate(dot(geometryNormal, normalize((viewMatrix * vec4(-0.55, 0.45, 0.70, 0.0)).xyz)) * 0.72 + 0.28);
                irradiance += vec3(1.0, 0.93, 0.86) * wrap * wrap * 0.55 * uKey;`,
            aomap_fragment: /* glsl */ `
                float shelter = mix(1.0, occlusion, 0.92);
                reflectedLight.indirectDiffuse *= shelter;
                reflectedLight.indirectSpecular *= smoothstep(0.12, 0.85, shelter);
                reflectedLight.directSpecular *= smoothstep(0.05, 0.5, shelter);
                // A line of light along the upper edge of the glass, brightest where he looks, fading into a scan pattern below
                float rim = vOwn.y - (0.1215 + 0.10 * abs(vOwn.x) - 0.75 * max(abs(vOwn.x) - 0.052, 0.0));
                float scan = 0.5 + 0.5 * sin(vOwn.y * 2600.0);
                float spot = exp(-pow((vOwn.x - uGaze * 0.055) / 0.017, 2.0));
                float glow = smoothstep(0.0030, 0.0008, abs(rim)) * (0.55 + 1.9 * spot) + (0.035 + 0.16 * spot) * scan * smoothstep(-0.035, 0.0, rim);
                totalEmissiveRadiance += isGlass * vec3(0.42, 2.7, 4.2) * uVisor * glow;`,
        },
    });
    return material;
}

/** Thin light lines like the character on the current site: ribs, shoulder straps, belt. */
function buildLines(body: SkinnedMesh, brightness: { value: number }): SkinnedMesh {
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
            pieces.push(onBone(strip, y > 1.15 ? CHEST : SPINE));
        }
    }
    const material = new ShaderMaterial({
        uniforms: { uPower: brightness },
        vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvoid main() {\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n#include <project_vertex>\n}`,
        fragmentShader: 'uniform float uPower;\nvoid main() { gl_FragColor = vec4(vec3(0.42, 2.7, 4.2) * uPower + 0.004, 1.0); }',
    });
    return attach(mergeGeometries(pieces), material, body.skeleton);
}

/** Hangs loose pieces on the pilot's bones. Every vertex already names its bone in `skinIndex`. */
function attach(geometry: BufferGeometry, material: Material, skeleton: Skeleton): SkinnedMesh {
    const count = geometry.attributes.position.count;
    const weight = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) weight[i * 4] = 1;
    geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4));
    const mesh = new SkinnedMesh(geometry, material);
    mesh.bind(skeleton, new Matrix4());
    mesh.frustumCulled = false;
    return mesh;
}

/** Names the bone of a whole piece. */
function onBone(geometry: BufferGeometry, bone: number): BufferGeometry {
    const index = new Uint16Array(geometry.attributes.position.count * 4);
    for (let i = 0; i < index.length; i += 4) index[i] = bone;
    return geometry.setAttribute('skinIndex', new BufferAttribute(index, 4));
}

const [SPINE, CHEST, HAND_L, HAND_R, FOOT_L, FOOT_R] = [1, 2, 5, 8, 11, 14];

/** Six jets: soles, shoulder blades and palms. They stretch with their power. */
function buildJets(skeleton: Skeleton, power: { value: number }, palms: { value: number }): SkinnedMesh {
    const down = new Vector3(0, -1, 0);
    const jet = (at: [number, number, number], way: Vector3, width: number, length: number, bone: number) => {
        const cone = new CylinderGeometry(width, width * 0.12, 1, 14, 6, true).translate(0, -0.5, 0);
        // The stretch along the jet is done in the shader, so the root and direction travel along
        const count = cone.attributes.position.count;
        const [root, along, palm] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count)];
        way.normalize();
        for (let i = 0; i < count; i++) {
            root.set(at, i * 3);
            along.set(way.toArray(), i * 3);
        }
        if (bone === HAND_L || bone === HAND_R) palm.fill(1);
        cone.scale(1, length, 1).applyQuaternion(new Quaternion().setFromUnitVectors(down, way)).translate(...at);
        cone.setAttribute('root', new BufferAttribute(root, 3));
        cone.setAttribute('along', new BufferAttribute(along, 3));
        cone.setAttribute('palm', new BufferAttribute(palm, 1));
        return onBone(cone, bone);
    };
    const material = new ShaderMaterial({
        uniforms: { uPower: power, uPalms: palms, uTime: shared.uTime },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        vertexShader: `#include <common>
#include <skinning_pars_vertex>
attribute vec3 root;
attribute vec3 along;
attribute float palm;
uniform float uPower;
uniform float uPalms;
varying vec2 vUv;
varying float vFace;
varying float vPower;
void main() {
    vUv = uv;
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <begin_vertex>
    vPower = mix(uPower, uPalms, palm);
    transformed += along * dot(transformed - root, along) * (vPower - 1.0);
#include <skinning_vertex>
#include <project_vertex>
    vFace = abs((normalMatrix * objectNormal).z) / max(length(normalMatrix * objectNormal), 1e-5);
}`,
        fragmentShader: `uniform float uTime;
varying vec2 vUv;
varying float vFace;
varying float vPower;
void main() {
    // Antialiased edges read a little past the end of the cone, and a power of less than nothing is a white-hot pixel
    float near = clamp(vUv.y, 0.0, 1.0);
    float face = clamp(vFace, 0.0, 1.0);
    float reach = 1.0 - near;
    float flicker = 0.85 + 0.15 * sin(uTime * 61.0 + reach * 9.0) * sin(uTime * 37.0);
    float heat = pow(near, 2.2) * face * face * flicker * min(1.0, vPower * 1.6);
    gl_FragColor = vec4(mix(vec3(0.10, 0.9, 1.9), vec3(1.6, 3.2, 4.2), pow(near, 6.0)) * heat, 1.0);
}`,
    });
    return attach(
        mergeGeometries([
            jet([0.19, 0, -0.05], new Vector3(0, -1, 0), 0.034, 0.75, FOOT_L),
            jet([-0.19, 0, -0.05], new Vector3(0, -1, 0), 0.034, 0.75, FOOT_R),
            jet([0.085, 1.30, -0.135], new Vector3(0, -0.94, -0.34), 0.026, 0.42, CHEST),
            jet([-0.085, 1.30, -0.135], new Vector3(0, -0.94, -0.34), 0.026, 0.42, CHEST),
            jet([0.292, 0.862, 0.040], new Vector3(-1, -0.15, 0), 0.021, 0.34, HAND_L),
            jet([-0.292, 0.862, 0.040], new Vector3(1, -0.15, 0), 0.021, 0.34, HAND_R),
        ]),
        material,
        skeleton,
    );
}

/** Loads the armoured pilot from tools/finish_pilot.py. */
export async function loadPilot(): Promise<Pilot> {
    const { scene } = await new GLTFLoader().loadAsync(asset('pilot.glb'));
    const [key, lines, thrust, palms, visor, gaze, bare] = [0, 0, 0, 0, 1, 0, 0].map((value) => ({ value }));
    const material = armourMaterial(key, visor, gaze, bare);
    const group = new Group();
    const rig = buildRig();
    group.add(rig.root);
    const node = (name: string) => {
        const found = scene.getObjectByName(name);
        if (!found) throw new Error(`pilot.glb has no ${name}`);
        return found;
    };

    const body = flatten(node('body'), material, true) as SkinnedMesh;
    body.bind(rig.skeleton, new Matrix4());
    body.frustumCulled = false;
    group.add(body, buildLines(body, lines));
    const jets = buildJets(rig.skeleton, thrust, palms);
    group.add(jets);

    // A slightly smaller head on a longer neck makes the figure taller
    const helmet = flatten(node('helmet'), material);
    helmet.scale.setScalar(0.96);
    helmet.position.y = 0.010;
    rig.bone.head.add(helmet);

    const bones: Record<string, Object3D> = { chest_L: rig.bone.chest, chest_R: rig.bone.chest, shoulder_L: rig.bone.upperL, shoulder_R: rig.bone.upperR, forearm_L: rig.bone.foreL, forearm_R: rig.bone.foreR };
    const plates: Plate[] = PLATES.map(({ name, out, turn }) => {
        const from = node(name);
        const mesh = flatten(from, material);
        group.add(mesh);
        const bone = bones[name.replace('plate_', '')];
        const home = bone.matrixWorld.clone().invert().multiply(new Matrix4().makeTranslation(from.position));
        return { node: mesh, bone, home, out: out.clone().add(from.position), turn: new Quaternion().setFromEuler(turn) };
    });

    const worn = new Matrix4();
    const [place, size, still] = [new Vector3(), new Vector3(), new Quaternion()];
    const twirl = new Quaternion();
    const axis = new Vector3(0, 1, 0);
    return {
        group,
        rig,
        lines,
        key,
        thrust,
        palms,
        visor,
        gaze,
        setPlate(index, amount, time, spin) {
            const { node: mesh, bone, home, out, turn } = plates[index];
            // Shadows baked with the plates on give way to the ones baked without
            bare.value = index ? Math.max(bare.value, amount) : amount;
            worn.copy(group.matrixWorld).invert().multiply(bone.matrixWorld).multiply(home).decompose(place, still, size);
            mesh.position.copy(place).lerp(out, amount);
            // Off the body in an arc, not along a straight line
            mesh.position.z += Math.sin(amount * Math.PI) * 0.10;
            mesh.position.y += Math.sin(time * 0.9 + index * 1.7) * 0.012 * amount;
            mesh.quaternion.copy(still).slerp(turn, amount);
            mesh.quaternion.premultiply(twirl.setFromAxisAngle(axis, spin + (1 - amount) * amount * 2.4));
        },
        plateAt: (index, target) => plates[index].node.getWorldPosition(target),
    };
}
