import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { shared, SKY } from './shared';

/** The dome is always centred on the camera and drawn behind everything. */
export function createSky(): Mesh {
    const material = new ShaderMaterial({
        uniforms: shared,
        side: BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `
            varying vec3 vDirection;
            void main() {
                vDirection = position;
                gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
            }`,
        fragmentShader: /* glsl */ `
            varying vec3 vDirection;
            ${SKY}
            void main() {
                vec3 d = normalize(vDirection);
                vec3 colour = skyColour(d);
                float toSun = max(dot(d, uSun), 0.0);
                // Two sheets of cloud, stretched along the horizon
                vec2 at = d.xz / (abs(d.y) + 0.22);
                float cloud = texture2D(uNoise, at * vec2(0.10, 0.32) + uTime * 0.0012).r * 0.65 + texture2D(uNoise, at * vec2(0.27, 0.9) - uTime * 0.0008).g * 0.35;
                float cover = smoothstep(0.46, 0.74, cloud) * smoothstep(0.03, 0.22, d.y);
                vec3 lit = mix(mix(vec3(0.30, 0.22, 0.18), vec3(1.3, 0.62, 0.28), pow(toSun, 3.0)), vec3(0.016, 0.022, 0.040) + vec3(0.12, 0.035, 0.02) * pow(toSun, 3.0), uNight);
                colour = mix(colour, lit, cover * 0.55);
                colour += vec3(4.6, 3.3, 1.9) * pow(toSun, 160.0) * 0.7 * (1.0 - smoothstep(0.0, 0.55, uNight));
                // Stars
                vec2 cell = floor(d.xz / (d.y + 0.35) * 160.0);
                float star = step(0.9965, hash(cell)) * hash(cell + 3.0);
                colour += vec3(0.7, 0.8, 1.0) * star * smoothstep(0.65, 1.0, uNight) * smoothstep(0.12, 0.45, d.y) * (1.0 - cover) * (0.35 + 0.25 * sin(uTime * 1.5 + hash(cell + 9.0) * 40.0));
                gl_FragColor = vec4(colour, 1.0);
            }`,
    });
    const dome = new Mesh(new SphereGeometry(1, 48, 24), material);
    dome.frustumCulled = false;
    // After the opaque scene, so only the open sky is shaded
    dome.renderOrder = 10;
    return dome;
}
