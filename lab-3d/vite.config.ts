import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Built next to the Laravel site, so /lab/ is served as plain static files from public/lab.
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: '/lab/',
    build: {
        outDir: fileURLToPath(new URL('../public/lab', import.meta.url)),
        emptyOutDir: true,
        // three.js is one lazy chunk of about this size; warn only if it grows past it
        chunkSizeWarningLimit: 800,
    },
    server: { port: 5174, strictPort: true },
});
