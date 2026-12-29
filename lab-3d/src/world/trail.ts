import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import { SKY, shared } from './shared';

const STEPS = 56;

export interface Trail {
    mesh: Mesh;
    /** `pointAt(0)` is where he is, `pointAt(1)` the end of the trail. */
    draw(pointAt: (back: number, out: Vector3) => void, eye: Vector3, power: number): void;
}

/** Light his jets leave in the air, as a ribbon that always faces the visitor. */
export function buildTrail(): Trail {
    const place = new BufferAttribute(new Float32Array(STEPS * 6), 3).setUsage(DynamicDrawUsage);
    const run = new Float32Array(STEPS * 4);
    const index: number[] = [];
    for (let i = 0; i < STEPS; i++) {
        run.set([i / (STEPS - 1), -1, i / (STEPS - 1), 1], i * 4);
        if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', place);
    geometry.setAttribute('run', new BufferAttribute(run, 2));
    geometry.setIndex(index);
    const power = { value: 0 };
    const mesh = new Mesh(
        geometry,
        new ShaderMaterial({
            uniforms: { ...shared, uPower: power },
            transparent: true,
            depthWrite: false,
            side: DoubleSide,
            blending: AdditiveBlending,
            vertexShader: 'attribute vec2 run;\nvarying vec2 vRun;\nvarying vec3 vPlace;\nvoid main() { vRun = run; vPlace = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
            fragmentShader: /* glsl */ `
                varying vec2 vRun;
                varying vec3 vPlace;
                uniform float uPower;
                ${SKY}
                void main() {
                    float core = clamp(1.0 - abs(vRun.y), 0.0, 1.0);
                    float back = clamp(vRun.x, 0.0, 1.0);
                    float fade = pow(1.0 - back, 2.2) * smoothstep(0.0, 0.03, back);
                    vec3 colour = mix(vec3(0.10, 0.75, 1.5), vec3(1.5, 3.2, 4.4), core * core * (1.0 - back));
                    gl_FragColor = vec4(colour * core * core * fade * uPower * (1.0 - 0.7 * hazeAmount(vPlace)), 1.0);
                }`,
        }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 24;
    const [here, last, along, wide] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    return {
        mesh,
        draw(pointAt, eye, amount) {
            mesh.visible = amount > 0.01;
            if (!mesh.visible) return;
            power.value = amount;
            pointAt(0, last);
            for (let i = 0; i < STEPS; i++) {
                pointAt(i / (STEPS - 1), here);
                if (i) along.copy(last).sub(here);
                else {
                    pointAt(1 / (STEPS - 1), wide);
                    along.copy(here).sub(wide);
                }
                // Never thinner than about two pixels in the distance
                const reach = here.distanceTo(eye);
                wide.copy(here).sub(eye).cross(along);
                if (wide.lengthSq() > 1e-9) wide.setLength(0.05 + reach * 0.0035);
                place.setXYZ(i * 2, here.x - wide.x, here.y - wide.y, here.z - wide.z);
                place.setXYZ(i * 2 + 1, here.x + wide.x, here.y + wide.y, here.z + wide.z);
                last.copy(here);
            }
            place.needsUpdate = true;
        },
    };
}
