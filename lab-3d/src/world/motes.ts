import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { shared, SKY } from './shared';

/** Dust and embers drifting through the low sun over the roof. */
export function buildMotes(count: number): Points {
    const seeds = new Float32Array(count * 3).map(() => Math.random());
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(seeds, 3));
    const material = new ShaderMaterial({
        uniforms: shared,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        vertexShader: /* glsl */ `
            varying float vGlow;
            varying vec3 vPlace;
            uniform float uTime;
            void main() {
                vec3 seed = position;
                vec3 at = fract(seed + vec3(uTime * 0.006 * (seed.y + 0.3), uTime * 0.010 * (seed.x + 0.2), 0.0));
                vPlace = vec3((at.x - 0.5) * 11.0, at.y * 5.0, 2.8 - at.z * 9.0);
                vPlace.x += sin(uTime * 0.4 + seed.z * 40.0) * 0.12;
                vGlow = (0.4 + 0.6 * sin(uTime * (0.6 + seed.x) + seed.y * 60.0)) * smoothstep(0.0, 0.12, at.y) * smoothstep(1.0, 0.85, at.y);
                vec4 view = viewMatrix * vec4(vPlace, 1.0);
                gl_Position = projectionMatrix * view;
                gl_PointSize = clamp((6.0 + 10.0 * seed.z * seed.z) / -view.z, 1.0, 9.0);
            }`,
        fragmentShader: /* glsl */ `
            varying float vGlow;
            varying vec3 vPlace;
            ${SKY}
            void main() {
                float spot = smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5));
                float toSun = pow(max(dot(normalize(vPlace - uEye), uSun), 0.0), 3.0);
                vec3 colour = mix(vec3(1.3, 0.75, 0.38) * (0.25 + toSun * 1.6), vec3(0.5, 0.28, 0.14), uNight);
                gl_FragColor = vec4(colour * spot * max(vGlow, 0.0) * 0.5, 1.0);
            }`,
    });
    const motes = new Points(geometry, material);
    motes.frustumCulled = false;
    motes.renderOrder = 30;
    return motes;
}
