/** Story time: one unit per chapter. 0 name, 1 about, 2 skills, 3 projects, 4 journey, 5 contact. */
export const PROJECTS = 4;
export const PLATE_COUNT = 6;
/** When project `index` is in front of the camera. */
export const projectAt = (index: number) => 3.13 + 0.215 * (index + 0.5);
/** When plate `index` starts to come off. */
export const plateAt = (index: number) => 2.07 + 0.12 * index;
/** The cut from the city back to the roof, hidden by fog. */
export const CUT = 4.93;
/** For visitors who prefer no motion: from which scroll time on the scene holds which moment. */
export const RESTS: [from: number, at: number][] = [
    [0, 0],
    [0.98, 1.4],
    ...Array.from({ length: PLATE_COUNT }, (_, i): [number, number] => [i ? plateAt(i) + 0.03 : 1.99, plateAt(i) + 0.11]),
    ...Array.from({ length: PROJECTS }, (_, i): [number, number] => [i ? projectAt(i) - 0.067 : 3, projectAt(i)]),
    [4.26, 4.5],
    [5, 5.6],
];
