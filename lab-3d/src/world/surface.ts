import { ShaderChunk, type MeshStandardMaterial, type Texture } from 'three';
import { shared, SKY } from './shared';

/** Reflections at night; the dusk ones are the scene environment. */
export const nightReflections: { value: Texture | null } = { value: null };

const BLENDED_REFLECTIONS = ShaderChunk.envmap_physical_pars_fragment.replace(
    /textureLod\( envMap, ([^;]+) \);/g,
    'mix( textureLod( envMap, $1 ), textureLod( uNightReflections, $1 ), uNight );',
);

interface Extension {
    uniforms?: Record<string, { value: unknown }>;
    vertexHead?: string;
    vertexBody?: string;
    head?: string;
    /** Code placed after (or, with a leading '=', instead of) a three.js shader chunk. */
    chunks: Record<string, string>;
}

/** Puts a standard material into this world: shared sky haze, day to night reflections, and extra shader code. */
export function extend(material: MeshStandardMaterial, { uniforms = {}, vertexHead = '', vertexBody = '', head = '', chunks }: Extension): void {
    material.fog = false;
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, shared, { uNightReflections: nightReflections }, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\n${vertexHead}`)
            .replace('#include <project_vertex>', `#include <project_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${vertexBody}`);
        let fragment = shader.fragmentShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\nuniform samplerCube uNightReflections;\n${SKY}\n${head}`)
            .replace('#include <envmap_physical_pars_fragment>', BLENDED_REFLECTIONS);
        const all: Record<string, string> = { ...chunks, opaque_fragment: '=outgoingLight = hazed(outgoingLight, vPlace);\n#include <opaque_fragment>' };
        for (const [chunk, code] of Object.entries(all)) {
            const include = `#include <${chunk}>`;
            fragment = fragment.replace(include, () => (code.startsWith('=') ? code.slice(1) : `${include}\n${code}`));
        }
        shader.fragmentShader = fragment;
    };
    material.customProgramCacheKey = () => material.name;
}
