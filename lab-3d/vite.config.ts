import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

const publicDir = fileURLToPath(new URL('./public', import.meta.url));
const outDir = fileURLToPath(new URL('../public/lab', import.meta.url));

// The server lets browsers keep .webp files for good, and files in public/ have no hash in their name
const hash = createHash('sha256');
for (const file of readdirSync(publicDir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort()) {
    hash.update(readFileSync(file));
}
const revision = hash.digest('hex').slice(0, 10);

const delivery = (): Plugin => ({
    name: 'lab-delivery',
    transformIndexHtml: { order: 'post', handler: (html) => html.replace(/(src|href)="([^"?]+\/poster\.webp)"/g, `$1="$2?v=${revision}"`) },
    // nginx does not compress .glb itself, but serves a .gz that lies next to the file (gzip_static)
    closeBundle() {
        for (const name of readdirSync(outDir).filter((file) => file.endsWith('.glb'))) {
            writeFileSync(join(outDir, `${name}.gz`), gzipSync(readFileSync(join(outDir, name)), { level: 9 }));
        }
    },
});

// Built next to the Laravel site: routes/web.php serves public/lab/index.html as the home page, nginx the rest as static files.
export default defineConfig(({ command }) => ({
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: '/lab/',
    define: { __REVISION__: JSON.stringify(revision) },
    plugins: command === 'build' ? [delivery()] : [],
    build: {
        outDir,
        emptyOutDir: true,
        // three.js is one lazy chunk of about this size; warn only if it grows past it
        chunkSizeWarningLimit: 800,
    },
    server: { port: 5174, strictPort: true },
}));
