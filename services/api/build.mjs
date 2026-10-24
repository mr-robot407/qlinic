// Bundles each Lambda into dist/<name>/index.mjs. Terraform zips these folders.
import { build } from 'esbuild';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

const handlers = { http: 'src/handlers/http.ts', ws: 'src/handlers/ws.ts' };

for (const [name, entry] of Object.entries(handlers)) {
  await build({
    entryPoints: [entry],
    outfile: `dist/${name}/index.mjs`,
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    minify: true,
    sourcemap: 'inline',
    // The Lambda runtime ships AWS SDK v3.
    external: ['@aws-sdk/*'],
    banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
    logLevel: 'info',
  });
}
