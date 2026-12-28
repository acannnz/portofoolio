import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3 } from 'three';

const NOISE_SIZE = 256;

/** Tiling noise made at start-up. R and G: two fractal noises, B and A: the slope of R, for bumps. */
function noiseTexture(): DataTexture {
    let seed = 90210;
    const random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
    const n = NOISE_SIZE;
    const layer = () => {
        const out = new Float32Array(n * n);
        let weight = 0.5;
        for (let cells = 4; cells <= 128; cells *= 2, weight *= 0.58) {
            const grid = Float32Array.from({ length: cells * cells }, random);
            for (let y = 0; y < n; y++) {
                const gy = (y / n) * cells;
                const y0 = Math.floor(gy);
                let fy = gy - y0;
                fy = fy * fy * (3 - 2 * fy);
                for (let x = 0; x < n; x++) {
                    const gx = (x / n) * cells;
                    const x0 = Math.floor(gx);
                    let fx = gx - x0;
                    fx = fx * fx * (3 - 2 * fx);
                    const x1 = (x0 + 1) % cells;
                    const row = y0 * cells;
                    const next = ((y0 + 1) % cells) * cells;
                    const top = grid[row + x0] * (1 - fx) + grid[row + x1] * fx;
                    const low = grid[next + x0] * (1 - fx) + grid[next + x1] * fx;
                    out[y * n + x] += weight * (top * (1 - fy) + low * fy);
                }
            }
        }
        let min = Infinity;
        let max = -Infinity;
        for (const value of out) {
            min = Math.min(min, value);
            max = Math.max(max, value);
        }
        return out.map((value) => (value - min) / (max - min));
    };
    const a = layer();
    const b = layer();
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const i = y * n + x;
            const dx = a[y * n + ((x + 1) % n)] - a[y * n + ((x + n - 1) % n)];
            const dy = a[((y + 1) % n) * n + x] - a[((y + n - 1) % n) * n + x];
            data[i * 4] = a[i] * 255;
            data[i * 4 + 1] = b[i] * 255;
            data[i * 4 + 2] = Math.min(255, Math.max(0, 128 + dx * 640));
            data[i * 4 + 3] = Math.min(255, Math.max(0, 128 + dy * 640));
        }
    }
    const texture = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
}

/** Direction towards the sun. The lightmaps are baked with the same one (tools/bake_roof.py). */
export const SUN = new Vector3(-0.42, 0.17, -1).normalize();

/** Uniforms every material in the scene shares. */
export const shared = {
    /** 0 low sun, 1 night. */
    uNight: { value: 0 },
    uTime: { value: 0 },
    uSun: { value: SUN },
    uNoise: { value: noiseTexture() },
    uEye: { value: new Vector3() },
};

/**
 * Sky and haze. Haze takes the colour of the sky behind it, so distant towers melt into the horizon,
 * and it thickens downwards: the city stands in a sea of fog.
 */
export const SKY = /* glsl */ `
uniform float uNight;
uniform float uTime;
uniform vec3 uSun;
uniform vec3 uEye;
uniform sampler2D uNoise;

vec3 skyColour(vec3 d) {
    float z = d.y;
    float toSun = max(dot(d, uSun), 0.0);
    vec3 dusk = mix(vec3(0.174, 0.217, 0.248), vec3(0.090, 0.130, 0.176), smoothstep(-0.02, 0.16, z));
    dusk = mix(dusk, vec3(0.0115, 0.0276, 0.0558), smoothstep(0.12, 0.7, z));
    dusk = mix(dusk, vec3(1.3, 0.553, 0.180), pow(toSun, 9.0) * 0.85);
    // Night keeps an ember on the horizon where the sun went down
    vec3 night = mix(vec3(0.018, 0.034, 0.066), vec3(0.007, 0.015, 0.036), smoothstep(-0.02, 0.22, z));
    night = mix(night, vec3(0.0016, 0.004, 0.012), smoothstep(0.15, 0.8, z));
    float ember = pow(toSun, 5.0) * smoothstep(0.34, -0.02, z);
    night += vec3(0.20, 0.062, 0.030) * ember * 0.7 + vec3(0.03, 0.012, 0.05) * pow(max(dot(d, normalize(vec3(0.7, 0.03, -0.7))), 0.0), 6.0);
    return mix(dusk, night, uNight);
}

float hazeAmount(vec3 place) {
    float reach = distance(place, uEye);
    // Average of the density at both ends of the ray, close enough for thin layers
    float low = smoothstep(14.0, -34.0, place.y);
    float here = smoothstep(14.0, -34.0, uEye.y);
    float density = 0.0030 + 0.030 * mix(low, 0.5 * (low + here), 0.5);
    return 1.0 - exp(-reach * density);
}

vec3 hazed(vec3 colour, vec3 place) {
    return mix(colour, skyColour(normalize(place - uEye)), hazeAmount(place));
}

float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
`;
