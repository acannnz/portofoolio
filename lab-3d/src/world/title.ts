import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, ShaderMaterial } from 'three';
import { shared, SKY } from './shared';

const LINES = ['CANDRA', 'PRATAMA'];
const FONT = '"Big Shoulders Display", "Arial Narrow", Impact, sans-serif';
const SIZE = 420;
/** Height of a letter's cell, distance between the lines, and the baseline inside the cell, in letter sizes. */
const [CELL, STEP, BASELINE] = [1.0, 0.89, 0.90];

/** The name as letters the size of buildings. Each letter is its own quad, so they can rise one by one. */
export async function buildTitle(): Promise<{ mesh: Mesh; rise: { value: number }; leave: { value: number } }> {
    const font = `800 ${SIZE}px ${FONT}`;
    // Without the web font (offline, blocked) the fallback is measured and drawn instead
    await Promise.race([document.fonts.load(font, LINES.join('')), new Promise((resolve) => setTimeout(resolve, 2500))]).catch(() => {});
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d')!;
    context.font = font;
    const spacing = SIZE * 0.012;
    const widths = LINES.map((line) => [...line].map((letter) => context.measureText(letter).width));
    const pad = 24;
    const cellHeight = SIZE * CELL;
    canvas.width = Math.ceil(Math.max(...widths.map((row) => row.reduce((sum, width) => sum + width + pad * 2, 0))));
    canvas.height = Math.ceil(cellHeight * LINES.length);
    context.font = font;
    context.fillStyle = '#fff';
    context.textBaseline = 'alphabetic';

    const position: number[] = [];
    const uv: number[] = [];
    const order: number[] = [];
    const index: number[] = [];
    let count = 0;
    LINES.forEach((line, row) => {
        const total = widths[row].reduce((sum, width) => sum + width + spacing, -spacing);
        let pen = -total / 2;
        let cell = 0;
        [...line].forEach((letter, column) => {
            const width = widths[row][column];
            const top = row * cellHeight;
            context.fillText(letter, cell + pad, top + SIZE * BASELINE);
            const [x0, x1] = [(pen - pad) / SIZE, (pen + width + pad) / SIZE];
            const y1 = (0.5 - row) * STEP + CELL / 2;
            const y0 = y1 - CELL;
            position.push(x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0);
            const [u0, u1] = [cell / canvas.width, (cell + width + pad * 2) / canvas.width];
            const [v0, v1] = [1 - (top + cellHeight) / canvas.height, 1 - top / canvas.height];
            uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
            order.push(...Array(4).fill(count));
            index.push(...[0, 1, 2, 0, 2, 3].map((i) => i + count * 4));
            pen += width + spacing;
            cell += width + pad * 2;
            count++;
        });
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    geometry.setAttribute('order', new BufferAttribute(new Float32Array(order), 1));
    geometry.setIndex(index);

    const texture = new CanvasTexture(canvas);
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.anisotropy = 8;
    const rise = { value: 0 };
    const leave = { value: 0 };
    const material = new ShaderMaterial({
        uniforms: { ...shared, uLetters: { value: texture }, uRise: rise, uLeave: leave },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
            attribute float order;
            uniform float uRise;
            uniform float uLeave;
            varying vec2 vUv;
            varying vec3 vPlace;
            varying float vShown;
            void main() {
                float up = smoothstep(0.0, 1.0, clamp(uRise * 2.2 - mod(order * 5.0, 13.0) * 0.09, 0.0, 1.0));
                float down = smoothstep(0.0, 1.0, clamp(uLeave * 1.9 - mod(order * 7.0, 13.0) * 0.07, 0.0, 1.0));
                vec3 at = position;
                at.y -= (1.0 - up) * 1.1 + down * 2.3;
                vShown = up * (1.0 - down);
                vUv = uv;
                vPlace = (modelMatrix * vec4(at, 1.0)).xyz;
                gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
            }`,
        fragmentShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vPlace;
            varying float vShown;
            uniform sampler2D uLetters;
            ${SKY}
            void main() {
                float ink = texture2D(uLetters, vUv).a;
                float alpha = ink * vShown;
                if (alpha < 0.004) discard;
                vec3 view = normalize(vPlace - uEye);
                // Lit from behind by the sun: hottest on its side, cooler away from it
                float glow = pow(max(dot(view, uSun), 0.0), 6.0);
                vec3 colour = mix(vec3(0.95, 0.93, 0.90), vec3(2.6, 1.9, 1.25), glow);
                colour *= mix(1.0, 0.35, uNight);
                // Its feet stand in the fog
                float haze = hazeAmount(vPlace) * 0.55 + 0.45 * smoothstep(9.0, -12.0, vPlace.y);
                gl_FragColor = vec4(mix(colour, skyColour(view), clamp(haze, 0.0, 0.94)), alpha);
            }`,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 20;
    return { mesh, rise, leave };
}
