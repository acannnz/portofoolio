import { BoxGeometry, BufferGeometry, CanvasTexture, Group, Mesh, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AVENUE } from './city';
import { shared, SKY } from './shared';
import { asset } from '../asset';

const WIDTH = 16;
const HEIGHT = 9;
const FIRST = -66;
const SPACING = 50;

export interface Screen {
    group: Group;
    /** Where the middle of the raised screen is, and which side of the avenue: -1 left, 1 right. */
    centre: Vector3;
    side: number;
    /** 0 deep in the fog, 1 in place. */
    raise(amount: number): void;
}

/** No client screenshots: the clinic system is shown as its module map. */
function clinicMap(): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const c = canvas.getContext('2d')!;
    const shade = c.createLinearGradient(0, 0, 1280, 720);
    shade.addColorStop(0, '#071a22');
    shade.addColorStop(1, '#04090f');
    c.fillStyle = shade;
    c.fillRect(0, 0, 1280, 720);
    c.strokeStyle = 'rgba(120,220,255,.07)';
    for (let x = 0; x <= 1280; x += 40) c.strokeRect(x, -1, 40, 722);
    const nodes: Record<string, [number, number, string]> = {
        REG: [170, 250, 'Registrasi'],
        POLI: [485, 250, 'Rawat jalan'],
        'E-RX': [800, 250, 'E-resep'],
        KASIR: [1110, 250, 'Kasir'],
        LOG: [640, 520, 'Logistik'],
        RPT: [1000, 520, 'Laporan'],
    };
    const wires = [['REG', 'POLI'], ['POLI', 'E-RX'], ['E-RX', 'KASIR'], ['E-RX', 'LOG'], ['LOG', 'RPT'], ['KASIR', 'RPT']];
    c.lineWidth = 5;
    for (const [a, b] of wires) {
        const [ax, ay] = nodes[a];
        const [bx, by] = nodes[b];
        c.strokeStyle = '#2fb7dd';
        c.beginPath();
        c.moveTo(ax, ay);
        c.bezierCurveTo((ax + bx) / 2, ay, (ax + bx) / 2, by, bx, by);
        c.stroke();
    }
    c.textAlign = 'center';
    for (const [code, [x, y, label]] of Object.entries(nodes)) {
        c.fillStyle = '#0b2733';
        c.strokeStyle = '#7fe6ff';
        c.lineWidth = 3;
        c.beginPath();
        c.roundRect(x - 115, y - 62, 230, 124, 14);
        c.fill();
        c.stroke();
        c.fillStyle = '#f2fcff';
        c.font = '800 56px "Big Shoulders Display", "Arial Narrow", sans-serif';
        c.fillText(code, x, y + 4);
        c.fillStyle = '#9fd4e4';
        c.font = '500 25px Barlow, system-ui, sans-serif';
        c.fillText(label, x, y + 38);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

/** Steel frame with light along the lower edge and a drone at every corner. */
function frameGeometry(): BufferGeometry {
    const parts: BufferGeometry[] = [];
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, glow = 0) => {
        const box = new BoxGeometry(w, h, d).translate(x, y, z);
        const count = box.attributes.position.count;
        // UVs carry the kind: 0 steel, 1 light
        for (let i = 0; i < count; i++) box.attributes.uv.setXY(i, glow, 0);
        parts.push(box);
    };
    const [hw, hh] = [WIDTH / 2, HEIGHT / 2];
    add(WIDTH + 0.7, 0.28, 0.5, 0, hh + 0.16, -0.2);
    add(WIDTH + 0.7, 0.28, 0.5, 0, -hh - 0.16, -0.2);
    add(0.28, HEIGHT + 0.6, 0.5, hw + 0.16, 0, -0.2);
    add(0.28, HEIGHT + 0.6, 0.5, -hw - 0.16, 0, -0.2);
    add(WIDTH, HEIGHT, 0.2, 0, 0, -0.35);
    add(WIDTH * 0.42, 0.07, 0.07, -hw * 0.56, -hh - 0.42, 0.05, 1);
    for (const x of [-1, 1]) {
        for (const y of [-1, 1]) {
            const [cx, cy] = [x * (hw + 1.1), y * (hh + 0.3)];
            add(1.5, 0.18, 0.18, x * (hw + 0.5), cy, -0.2);
            add(0.9, 0.42, 1.3, cx, cy, -0.2);
            add(2.0, 0.07, 0.5, cx, cy + 0.36, 0.35);
            add(2.0, 0.07, 0.5, cx, cy + 0.36, -0.75);
            add(0.62, 0.09, 0.05, cx, cy - 0.05, 0.47, 1);
        }
    }
    return mergeGeometries(parts)!;
}

const VERTEX = /* glsl */ `
    varying vec2 vUv;
    varying vec3 vPlace;
    varying vec3 vFacing;
    void main() {
        vUv = uv;
        vFacing = mat3(modelMatrix) * normal;
        vPlace = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
    }`;

/** Four projects, carried up out of the fog on alternating sides of the avenue. */
export async function buildScreens(): Promise<Screen[]> {
    const loader = new TextureLoader();
    const load = async (name: string) => {
        const texture = await loader.loadAsync(asset(`karya/${name}.webp`));
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
        return texture;
    };
    // The module map is drawn text; without the web fonts it falls back like the page does
    await Promise.race([Promise.all(['800 56px "Big Shoulders Display"', '500 25px Barlow'].map((font) => document.fonts.load(font))), new Promise((resolve) => setTimeout(resolve, 2500))]).catch(() => {});
    const images = await Promise.all([load('tokosendiri'), Promise.resolve(clinicMap()), load('angry-birds'), load('jasawebsitesendiri')]);
    const frame = frameGeometry();
    const face = new PlaneGeometry(WIDTH, HEIGHT);
    const steel = new ShaderMaterial({
        uniforms: shared,
        vertexShader: VERTEX,
        fragmentShader: /* glsl */ `
            varying vec2 vUv;
            varying vec3 vPlace;
            varying vec3 vFacing;
            ${SKY}
            void main() {
                vec3 n = normalize(vFacing);
                vec3 view = normalize(vPlace - uEye);
                float sun = max(dot(n, uSun), 0.0) * (1.0 - smoothstep(0.12, 0.55, uNight));
                vec3 colour = vec3(0.035) * (0.4 + 0.6 * n.y) * mix(1.0, 0.12, uNight) + vec3(0.12, 0.08, 0.045) * sun;
                colour += skyColour(reflect(view, n)) * (0.05 + 0.6 * pow(1.0 - max(dot(-view, n), 0.0), 4.0));
                colour = mix(colour, vec3(0.42, 2.7, 4.2), step(0.5, vUv.x));
                gl_FragColor = vec4(hazed(colour, vPlace), 1.0);
            }`,
    });

    return images.map((image, index) => {
        const side = index % 2 ? -1 : 1;
        const centre = new Vector3(AVENUE.x + side * 6.5, 8, FIRST - index * SPACING);
        const power = { value: 0 };
        const screen = new Mesh(
            face,
            new ShaderMaterial({
                uniforms: { ...shared, uImage: { value: image }, uPower: power },
                vertexShader: VERTEX,
                fragmentShader: /* glsl */ `
                    varying vec2 vUv;
                    varying vec3 vPlace;
                    uniform sampler2D uImage;
                    uniform float uPower;
                    ${SKY}
                    void main() {
                        // Switches on in blocks, from the middle outwards
                        vec2 block = floor(vUv * vec2(32.0, 18.0));
                        float wave = length((block / vec2(32.0, 18.0) - 0.5) * vec2(1.6, 0.9)) + hash(block) * 0.35;
                        float on = smoothstep(wave, wave + 0.08, uPower * 1.5);
                        // Dims as the camera sweeps past, so a white page never fills the view
                        float near = mix(0.16, 1.0, smoothstep(3.0, 13.0, distance(vPlace, uEye)));
                        vec3 image = texture2D(uImage, vUv).rgb;
                        vec3 colour = mix(vec3(0.006, 0.009, 0.013), image * mix(0.80, 0.74, uNight) * near, on);
                        colour += vec3(0.4, 1.8, 2.6) * smoothstep(0.09, 0.0, abs(uPower * 1.5 - wave)) * step(0.01, uPower) * step(uPower, 0.99) * 0.6;
                        gl_FragColor = vec4(mix(colour, skyColour(normalize(vPlace - uEye)), hazeAmount(vPlace) * mix(1.0, 0.35, on)), 1.0);
                    }`,
            }),
        );
        const group = new Group();
        group.add(new Mesh(frame, steel), screen);
        group.position.copy(centre);
        // Turned a little towards the visitor flying in
        group.rotation.y = -side * 0.22;
        return {
            group,
            centre,
            side,
            raise(amount) {
                const eased = 1 - (1 - amount) ** 3;
                group.visible = amount > 0.001;
                group.position.y = centre.y - (1 - eased) * 42;
                group.rotation.z = side * (1 - eased) * 0.12;
                power.value = Math.min(1, Math.max(0, (amount - 0.72) / 0.28));
            },
        };
    });
}
