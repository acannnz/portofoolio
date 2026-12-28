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

async function start(): Promise<void> {
    const canvas = document.querySelector<HTMLCanvasElement>('#scene');
    if (!canvas || !hasWebGL2()) return;

    try {
        const { createStage } = await import('./stage');
        await createStage(canvas);
        document.documentElement.classList.add('scene-ready');
    } catch (error) {
        // The poster stays visible, so a failed scene never blocks the page
        console.warn('3D scene unavailable, keeping the poster.', error);
    }
}

function whenIdle(callback: () => void): void {
    // Safari has no requestIdleCallback
    if ('requestIdleCallback' in window) window.requestIdleCallback(callback, { timeout: 1500 });
    else setTimeout(callback, 200);
}

if (document.readyState === 'complete') whenIdle(start);
else window.addEventListener('load', () => whenIdle(start), { once: true });
