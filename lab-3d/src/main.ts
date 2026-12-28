import { createStory } from './story';

// Entry point: stays tiny. The page (text, links, poster) works without it;
// three.js is only fetched when WebGL 2 is available and the page has settled.

function hasWebGL2(): boolean {
    try {
        const gl = document.createElement('canvas').getContext('webgl2');
        // Free the probe context right away: browsers cap how many can be alive
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        return gl !== null;
    } catch {
        return false;
    }
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
// Laid out before anything is downloaded, so the page never jumps when the scene arrives
const story = canvas && hasWebGL2() ? createStory() : null;

async function start(): Promise<void> {
    if (!canvas || !story) return;
    try {
        const { createStage } = await import('./stage');
        await createStage(canvas, story);
        document.documentElement.classList.add('scene-ready');
    } catch (error) {
        // Back to the plain page over the poster, so a failed scene never blocks the content
        console.warn('3D scene unavailable, keeping the poster.', error);
        story.lost();
    }
}

function whenIdle(callback: () => void): void {
    // Safari has no requestIdleCallback
    if ('requestIdleCallback' in window) window.requestIdleCallback(callback, { timeout: 1500 });
    else setTimeout(callback, 200);
}

if (document.readyState === 'complete') whenIdle(start);
else window.addEventListener('load', () => whenIdle(start), { once: true });
