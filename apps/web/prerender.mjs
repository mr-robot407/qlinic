#!/usr/bin/env node
/**
 * Render the static entries to HTML at build time so `/` paints without JavaScript.
 *
 * Runs after `vite build`. Uses Vite's own SSR loader so the TSX and its CSS import
 * resolve the same way they do in the app build, then strips the module script from the
 * output: the marketing pages ship no React runtime. The CSS <link> Vite injected stays.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));
const dist = resolve(root, 'dist');

const PAGES = [
  { html: 'home.html', module: '/src/landing/Landing.tsx', export: 'Landing' },
  { html: 'privacy.html', module: '/src/landing/Privacy.tsx', export: 'Privacy' },
];

const vite = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true },
  appType: 'custom',
});

try {
  for (const page of PAGES) {
    const mod = await vite.ssrLoadModule(page.module);
    const Component = mod[page.export];
    if (typeof Component !== 'function') throw new Error(`${page.module} has no ${page.export} export`);

    const markup = renderToStaticMarkup(Component());
    const file = resolve(dist, page.html);
    let html = readFileSync(file, 'utf8');

    const before = html.length;
    html = html.replace('<div id="root"></div>', `<div id="root">${markup}</div>`);
    if (!html.includes(markup)) throw new Error(`${page.html}: could not find the root div`);

    // No React at runtime on these pages.
    html = html.replace(/\s*<script type="module"[^>]*crossorigin[^>]*><\/script>/g, '');
    html = html.replace(/\s*<link rel="modulepreload"[^>]*>/g, '');
    if (/<script type="module"/.test(html)) throw new Error(`${page.html}: a module script survived`);

    writeFileSync(file, html);
    console.log(`  prerendered ${page.html}: ${before} -> ${html.length} bytes, no module script`);
  }
} finally {
  await vite.close();
}
