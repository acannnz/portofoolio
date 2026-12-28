import { Mesh, MeshStandardMaterial, NoColorSpace, TextureLoader, type Group, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { extend } from './surface';

export interface Roof {
    mesh: Mesh;
    /** Mirror image of the scene, seen in the puddles; null uses the sky instead. */
    mirror: { value: Texture | null };
    hasMirror: { value: number };
}

/** The roof from tools/bake_roof.py: baked light, wet concrete made from noise, steel and light strips. */
export async function loadRoof(): Promise<Roof> {
    const base = import.meta.env.BASE_URL;
    const textures = new TextureLoader();
    const lightmap = async (name: string) => {
        const texture = await textures.loadAsync(`${base}roof-${name}.webp`);
        texture.colorSpace = NoColorSpace;
        texture.flipY = false;
        return texture;
    };
    const [gltf, dusk, night] = await Promise.all([new GLTFLoader().loadAsync(`${base}roof.glb`), lightmap('dusk'), lightmap('night')]);

    let mesh: Mesh | undefined;
    (gltf.scene as Group).traverse((object) => {
        if (object instanceof Mesh) mesh = object;
    });
    if (!mesh) throw new Error('roof.glb is empty');

    const mirror: Roof['mirror'] = { value: null };
    const hasMirror = { value: 0 };
    const material = new MeshStandardMaterial({ name: 'roof', color: '#ffffff', roughness: 0.8 });
    extend(material, {
        uniforms: { uDusk: { value: dusk }, uLamps: { value: night }, uMirror: mirror, uHasMirror: hasMirror },
        vertexHead: 'attribute vec2 uv1;\nattribute vec3 color;\nvarying vec2 vLight;\nvarying vec2 vPiece;\nvarying vec3 vFlat;\nvarying vec4 vScreen;',
        vertexBody: 'vLight = uv1;\nvPiece = color.rg;\nvFlat = normal;\nvScreen = gl_Position;',
        head: /* glsl */ `
            varying vec2 vLight;
            varying vec2 vPiece;
            varying vec3 vFlat;
            varying vec4 vScreen;
            uniform sampler2D uDusk;
            uniform sampler2D uLamps;
            uniform sampler2D uMirror;
            uniform float uHasMirror;
            // Projects a pattern from the side the surface faces
            vec2 unrolled(vec3 p, vec3 n) {
                vec3 a = abs(n);
                return a.y > 0.6 ? p.xz : a.x > a.z ? p.zy : p.xy;
            }`,
        chunks: {
            color_fragment: /* glsl */ `
                float kind = floor(vPiece.x * 5.0 + 0.5);
                float isSteel = step(1.5, kind) * step(kind, 2.5);
                float isLight = step(2.5, kind);
                float isAmber = step(2.5, kind) * step(kind, 3.5);
                float up = smoothstep(0.85, 0.97, vFlat.y);
                float side = smoothstep(0.7, 0.3, abs(vFlat.y));
                vec2 at = unrolled(vPlace, vFlat) + vPiece.y * 3.7;
                vec4 broad = texture2D(uNoise, at * 0.11);
                vec4 middle = texture2D(uNoise, at * 0.53);
                vec4 fine = texture2D(uNoise, at * 3.1);
                vec4 grit = texture2D(uNoise, at * 11.0);
                float streak = texture2D(uNoise, vec2(at.x * 1.3, at.y * 0.07)).g;

                // Concrete: patches, stains, rain streaks and a little moss
                vec3 concrete = vec3(0.47, 0.44, 0.40) * mix(0.55, 1.35, smoothstep(0.25, 0.75, fine.r)) * mix(0.8, 1.15, grit.r);
                concrete = mix(concrete, vec3(0.026, 0.021, 0.017), smoothstep(0.45, 0.72, broad.g * 0.6 + middle.g * 0.4) * 0.55);
                concrete = mix(concrete, vec3(0.013, 0.011, 0.010), smoothstep(0.48, 0.66, streak) * 0.75 * side);
                concrete = mix(concrete, vec3(0.105, 0.078, 0.030), smoothstep(0.62, 0.80, middle.r) * 0.45);
                concrete *= 0.72 + 0.5 * vPiece.y;
                // Pits
                concrete *= 1.0 - 0.55 * smoothstep(0.30, 0.20, grit.g) * smoothstep(0.4, 0.55, middle.g);

                // Water stands in the hollows of the deck; its rim is damp
                float level = texture2D(uNoise, vPlace.xz * 0.062 + vec2(0.31, 0.12)).r * 0.75 + texture2D(uNoise, vPlace.xz * 0.21).g * 0.25;
                level += (middle.r - 0.5) * 0.10;
                float wet = smoothstep(0.545, 0.585, level) * up * (1.0 - isSteel);
                float damp = smoothstep(0.40, 0.56, level) * up * (1.0 - isSteel);
                concrete *= mix(1.0, 0.42, damp);

                float rust = smoothstep(0.55, 0.68, fine.g * 0.55 + middle.r * 0.45);
                vec3 steel = mix(vec3(0.045, 0.049, 0.054), vec3(0.115, 0.033, 0.010), rust) * mix(0.7, 1.3, grit.r);
                diffuseColor.rgb = mix(concrete, steel, isSteel);
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), isLight);`,
            roughnessmap_fragment: /* glsl */ `
                roughnessFactor = mix(0.60 + 0.28 * fine.r - 0.34 * damp, 0.05, wet);
                roughnessFactor = mix(roughnessFactor, mix(0.36, 0.85, rust) + 0.1 * grit.g, isSteel);`,
            metalnessmap_fragment: 'metalnessFactor = isSteel * (1.0 - rust) * 0.85;',
            normal_fragment_maps: /* glsl */ `
                vec2 slope = ((fine.ba - 0.5) * 0.75 + (grit.ba - 0.5) * 0.7 + (middle.ba - 0.5) * 0.35) * mix(1.0, 0.35, isSteel) * (1.0 - 0.97 * wet) * (1.0 - isLight);
                vec3 bend = abs(vFlat.y) > 0.6 ? vec3(slope.x, 0.0, slope.y) : abs(vFlat.x) > abs(vFlat.z) ? vec3(0.0, slope.y, slope.x) : vec3(slope.x, slope.y, 0.0);
                normal = normalize(normal - (viewMatrix * vec4(bend, 0.0)).xyz);`,
            lights_fragment_maps: /* glsl */ `=
                vec3 bakedDusk = texture2D(uDusk, vLight).rgb;
                vec3 bakedLamps = texture2D(uLamps, vLight).rgb;
                bakedDusk *= bakedDusk * 2.0;
                bakedLamps *= bakedLamps * 4.0;
                float lampPower = smoothstep(0.25, 0.8, uNight) * 1.5 + 0.12;
                vec3 baked = bakedDusk * mix(vec3(1.0), vec3(0.055, 0.085, 0.15), uNight) + bakedLamps * lampPower;
                irradiance += baked * PI;
                // A corner that gets no light from the sky does not mirror it either
                float open = clamp(dot(bakedDusk, vec3(2.4)), 0.0, 1.0);
                radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * open;
                if (wet > 0.0) {
                    vec3 bounce = reflect(normalize(vPlace - uEye), vec3(0.0, 1.0, 0.0));
                    vec2 shake = (texture2D(uNoise, vPlace.xz * 0.9 + uTime * 0.01).ba - 0.5) * 0.012;
                    vec3 image = uHasMirror > 0.5 ? texture2D(uMirror, vScreen.xy / vScreen.w * 0.5 + 0.5 + shake).rgb : skyColour(bounce);
                    radiance = mix(radiance, image * 1.7, wet);
                }`,
            emissivemap_fragment: /* glsl */ `
                float strips = mix(1.0, 1.35, uNight);
                totalEmissiveRadiance += isLight * mix(vec3(0.42, 2.9, 4.4), vec3(5.2, 1.55, 0.32), isAmber) * strips;`,
        },
    });
    mesh.material = material;
    mesh.castShadow = mesh.receiveShadow = true;
    return { mesh, mirror, hasMirror };
}
