import { flat, PARTS, unflat, type Pose } from './world/rig';

/** Natural frequency (radians per second) and damping of each part: the trunk is heavy and firm, hands and head trail behind and settle late. */
const FEEL: Record<string, [frequency: number, damping: number]> = {
    hips: [30, 1], pelvis: [26, 1], spine: [22, 0.95], chest: [20, 0.92], head: [17, 0.90], upper: [16, 0.88], elbow: [14, 0.86], hand: [13, 0.84], leg: [15, 0.95],
};

/**
 * Follow-through: every joint hangs on a spring behind the pose it is told to take, so moves overlap and settle in real time without wobbling,
 * also when the visitor stops scrolling halfway or scrolls back. Planted hands and feet are exempt: they must not slip.
 */
export class Follow {
    private value: number[] = [];
    private speed: number[] = [];

    step(target: Pose, delta: number, firm: boolean): Pose {
        const goal = flat(target);
        if (firm || !this.value.length) {
            this.value = goal;
            this.speed = goal.map(() => 0);
            return target;
        }
        const steps = Math.max(1, Math.ceil(delta * 120));
        const dt = delta / steps;
        PARTS.forEach(({ feel, planted }, i) => {
            // A leg that stands is moved by its foot alone
            const hold = planted >= 0 ? goal[planted] : 0;
            if (!feel || hold > 0.98) {
                this.value[i] = goal[i];
                this.speed[i] = 0;
                return;
            }
            const [frequency, damping] = FEEL[feel];
            for (let n = 0; n < steps; n++) {
                this.speed[i] += (frequency * frequency * (goal[i] - this.value[i]) - 2 * damping * frequency * this.speed[i]) * dt;
                this.value[i] += this.speed[i] * dt;
            }
            this.value[i] += (goal[i] - this.value[i]) * hold ** 4;
        });
        return unflat(this.value);
    }
}
