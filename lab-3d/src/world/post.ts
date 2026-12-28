import { HalfFloatType, ShaderChunk, Vector2, WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export interface Post {
    render(): void;
    resize(width: number, height: number, ratio: number): void;
    exposure: { value: number };
    /** 0 clear, 1 the picture is lost in fog; hides the cut back to the roof. */
    veil: { value: number };
    time: { value: number };
}

/** Bloom, then one last pass: AgX film curve, contrast, vignette and grain. */
export function createPost(renderer: WebGLRenderer, scene: Scene, camera: Camera, bloomScale: number): Post {
    const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.10, 0.6, 1.6);
    composer.addPass(bloom);
    const finish = new ShaderPass({
        uniforms: {
            tDiffuse: { value: null },
            toneMappingExposure: { value: 1 },
            uVeil: { value: 0 },
            uTime: { value: 0 },
            uAspect: { value: 1 },
        },
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
            varying vec2 vUv;
            uniform sampler2D tDiffuse;
            uniform float uVeil;
            uniform float uTime;
            uniform float uAspect;
            ${ShaderChunk.tonemapping_pars_fragment}
            float grain(vec2 p) {
                vec3 q = fract(vec3(p.xyx) * 0.1031);
                q += dot(q, q.yzx + 33.33);
                return fract((q.x + q.y) * q.z);
            }
            void main() {
                vec2 off = vUv - 0.5;
                float edge = dot(off, off);
                // A lens does not focus all colours alike towards its rim
                vec2 split = off * edge * 0.006;
                vec3 colour = vec3(texture2D(tDiffuse, vUv + split).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - split).b);
                colour = mix(colour, vec3(0.030, 0.040, 0.058), uVeil);
                colour = AgXToneMapping(max(colour, 0.0));
                colour = pow(max(colour, 0.0), vec3(1.0 / 2.2));
                // Same punch as Blender's "Medium High Contrast" look
                colour = mix(vec3(0.40), colour, 1.28);
                float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
                colour = mix(vec3(grey), colour, 1.16);
                colour *= 1.0 - 0.75 * edge * edge * 2.2 - 0.18 * edge;
                colour += (grain(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.028;
                gl_FragColor = vec4(clamp(colour, 0.0, 1.0), 1.0);
            }`,
    });
    composer.addPass(finish);
    const uniforms = finish.uniforms as Record<string, { value: number }>;
    return {
        render: () => composer.render(),
        resize(width, height, ratio) {
            composer.setPixelRatio(ratio);
            composer.setSize(width, height);
            bloom.setSize(width * ratio * bloomScale, height * ratio * bloomScale);
            uniforms.uAspect.value = width / height;
        },
        exposure: uniforms.toneMappingExposure,
        veil: uniforms.uVeil,
        time: uniforms.uTime,
    };
}
