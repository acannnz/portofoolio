import { CUT, PLATE_COUNT, plateAt, PLATES_BACK, projectAt, RESTS } from './script';

/** Story time during which each chapter's text is up. */
const SHOWN: [from: number, to: number][] = [[-1, 0.27], [1.12, 1.62], [1.99, 2.69], [3.10, 3.99], [4.26, 4.74], [5.14, 9]];

export interface Point {
    x: number;
    y: number;
}

export interface Story {
    /** Story time from the scroll position; `still` returns the nearest resting moment instead. */
    time: (still: boolean) => number;
    /** The scene plays a little behind the scroll; from the first call on, texts follow the scene. */
    show(time: number): void;
    /** Scrolls straight to a moment. */
    seek(time: number): void;
    /** Screen positions of the floating plates, for the lines to their labels. */
    anchors(points: Point[]): void;
    /** The skill whose label is under the pointer, or -1. */
    pointed(): number;
    /** The 3D context is gone: back to the plain page. */
    lost(): void;
}

/** Turns the page into the scroll film: measures chapters, shows their text, and tells the scene what time it is. */
export function createStory(): Story {
    const root = document.documentElement;
    const chapters = [...document.querySelectorAll<HTMLElement>('main > section')];
    const skills = [...document.querySelectorAll<HTMLElement>('#keahlian li')];
    const projects = [...document.querySelectorAll<HTMLElement>('#karya article')];
    const marks = [...document.querySelectorAll<HTMLAnchorElement>('.rail a')];
    const wires = document.querySelector<SVGSVGElement>('.wires')!;
    const lines = skills.map(() => {
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        line.setAttribute('pathLength', '1');
        dot.setAttribute('r', '3.5');
        wires.append(line, dot);
        return { line, dot };
    });

    root.classList.add('cinema');
    let tops: number[] = [];
    let spans: number[] = [];
    const measure = () => {
        tops = chapters.map((chapter) => chapter.offsetTop);
        spans = chapters.map((chapter, index) => chapter.offsetHeight - (index === chapters.length - 1 ? innerHeight : 0));
    };
    const now = () => {
        let index = tops.length - 1;
        while (index > 0 && scrollY < tops[index]) index--;
        return index + Math.min(1, Math.max(0, (scrollY - tops[index]) / Math.max(1, spans[index])));
    };
    const scrollFor = (time: number) => {
        const index = Math.min(chapters.length - 1, Math.floor(time));
        return tops[index] + (time - index) * spans[index];
    };

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const restAt = (time: number) => RESTS.findLast(([from]) => time >= from)?.[1] ?? 0;

    const on = (element: Element, state: boolean) => element.classList.toggle('on', state);
    let playing: number | null = null;
    const update = () => {
        const time = calm.matches ? restAt(now()) : (playing ?? now());
        chapters.forEach((chapter, index) => on(chapter, time >= SHOWN[index][0] && time < SHOWN[index][1]));
        const skill = Math.min(PLATE_COUNT - 1, Math.floor((time - plateAt(0) - 0.03) / (plateAt(1) - plateAt(0))));
        skills.forEach((item, index) => {
            on(item, index <= skill && time > 2);
            item.classList.toggle('now', index === skill);
            lines[index].line.classList.toggle('on', index <= skill && time > 2 && time < PLATES_BACK);
            lines[index].dot.classList.toggle('on', index <= skill && time > 2 && time < PLATES_BACK);
        });
        const half = (projectAt(1) - projectAt(0)) / 2;
        projects.forEach((item, index) => on(item, time > projectAt(index) - half * 0.62 && time < projectAt(index) + half * 0.72));
        const chapter = Math.floor(time < CUT && time >= 4.93 ? 4 : Math.min(5, time + 0.04));
        marks.forEach((mark, index) => (index === chapter ? mark.setAttribute('aria-current', 'true') : mark.removeAttribute('aria-current')));
        const project = projects.findIndex((item) => item.classList.contains('on'));
        root.dataset.shade = chapter === 3 ? (project < 0 ? 'none' : project % 2 ? 'right' : 'left') : ['none', 'left', 'both', '', 'low', 'left'][chapter];
        root.style.setProperty('--night', String(Math.min(1, Math.max(0, (time - 3.31) / 0.08))));
    };

    measure();
    update();
    addEventListener('scroll', update, { passive: true });
    new ResizeObserver(() => {
        measure();
        update();
    }).observe(document.querySelector('main')!);

    // Links to a chapter land where its text is up, not at the first pixel of the section
    const landing = [0, 1.4, plateAt(0) + 0.09, projectAt(0), 4.5, 5.6];
    // A long smooth scroll would race through every chapter in between, so jumps are cuts
    const go = (time: number) => scrollTo({ top: scrollFor(time), behavior: 'instant' });
    document.addEventListener('click', (event) => {
        const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
        const index = link ? chapters.findIndex((chapter) => `#${chapter.id}` === link.getAttribute('href')) : -1;
        if (index < 0) return;
        event.preventDefault();
        history.replaceState(null, '', link!.getAttribute('href'));
        go(landing[index]);
        chapters[index].querySelector<HTMLElement>('h1, h2')?.focus({ preventScroll: true });
    });
    // Tabbing to a link brings its moment up
    document.addEventListener('focusin', (event) => {
        const target = event.target as HTMLElement;
        if (!target.matches('main a')) return;
        const chapter = chapters.findIndex((element) => element.contains(target));
        const project = projects.findIndex((element) => element.contains(target));
        const shown = project >= 0 ? projects[project].classList.contains('on') : chapters[chapter].classList.contains('on');
        if (!shown) go(project >= 0 ? projectAt(project) : landing[chapter]);
    });
    if (location.hash) {
        const index = chapters.findIndex((chapter) => `#${chapter.id}` === location.hash);
        if (index > 0) {
            go(landing[index]);
            // The browser does its own jump to the section's first pixel while loading
            addEventListener('load', () => requestAnimationFrame(() => go(landing[index])), { once: true });
        }
    }

    let pointed = -1;
    skills.forEach((item, index) => {
        item.addEventListener('pointerenter', () => (pointed = index));
        item.addEventListener('pointerleave', () => (pointed = -1));
    });

    return {
        pointed: () => pointed,
        time(still) {
            return still ? restAt(now()) : now();
        },
        show(time) {
            if (playing !== null && Math.abs(playing - time) < 0.0002) return;
            playing = time;
            update();
        },
        seek: (time) => go(time),
        anchors(points) {
            points.forEach(({ x, y }, index) => {
                const box = skills[index].getBoundingClientRect();
                const { line, dot } = lines[index];
                const left = index % 2 === 0;
                const from = { x: left ? box.right + 14 : box.left - 14, y: box.top + 14 };
                const bend = left ? Math.max(from.x, x - Math.abs(y - from.y)) : Math.min(from.x, x + Math.abs(y - from.y));
                line.setAttribute('points', `${from.x},${from.y} ${bend},${from.y} ${x},${y}`);
                dot.setAttribute('cx', String(x));
                dot.setAttribute('cy', String(y));
            });
        },
        lost() {
            playing = null;
            root.classList.remove('cinema', 'scene-ready');
        },
    };
}

