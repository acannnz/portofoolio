export type Key = [time: number, ...values: number[]];

/** Smooth curve through keys. Tight: never overshoots a key (monotone cubic). Loose: carries its speed through, and swings a little past. */
export function curve(keys: Key[], time: number, loose = false): number[] {
    const last = keys.length - 1;
    if (time <= keys[0][0]) return keys[0].slice(1);
    if (time >= keys[last][0]) return keys[last].slice(1);
    let i = 0;
    while (time > keys[i + 1][0]) i++;
    return keys[i].slice(1).map((_, index) => between(keys, i, index + 1, time, loose));
}

/** One value of the curve, between key `i` and the next. */
export function between(keys: Key[], i: number, v: number, time: number, loose: boolean): number {
    const last = keys.length - 1;
    const [a, b] = [keys[i][v], keys[i + 1][v]];
    const span = keys[i + 1][0] - keys[i][0];
    const s = (time - keys[i][0]) / span;
    const slope = (k: number) => (k < 0 || k >= last ? 0 : (keys[k + 1][v] - keys[k][v]) / (keys[k + 1][0] - keys[k][0]));
    const tangent = (k: number) => {
        if (k <= 0 || k >= last) return 0;
        if (loose) return (keys[k + 1][v] - keys[k - 1][v]) / (keys[k + 1][0] - keys[k - 1][0]);
        const [before, after] = [slope(k - 1), slope(k)];
        return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
    };
    const [ta, tb] = [tangent(i) * span, tangent(i + 1) * span];
    const s2 = s * s;
    const s3 = s2 * s;
    return a * (2 * s3 - 3 * s2 + 1) + ta * (s3 - 2 * s2 + s) + b * (-2 * s3 + 3 * s2) + tb * (s3 - s2);
}
