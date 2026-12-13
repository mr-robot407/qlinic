#!/usr/bin/env node
/**
 * Serve apps/web/dist the way Amplify Hosting will.
 *
 * `vite preview` does SPA history fallback to index.html, so with three entries it serves
 * the app for every path and can never prove the routing. This applies the real rule list
 * instead, in order, exactly as Amplify evaluates it.
 *
 *   node scripts/serve-amplify.mjs [--port 5173] [--rules docs/amplify-rules-planned.json]
 *
 * Port 5173 by default on purpose: the deployed API's CORS allowlist contains only
 * http://localhost:5173, so any other port makes every app page show
 * "Can't reach Qlinik" for a reason unrelated to routing.
 *
 * Rule semantics follow Amplify: a source wrapped in </.../> is a regex matched against the
 * path; <*> is a wildcard segment-and-beyond; anything else is an exact path match. Status
 * 200 rewrites (URL unchanged), 301/302 redirect. A request that matches a real file on
 * disk is served from disk first, which is what makes the extension whitelist matter.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : args[i + 1];
};

const ROOT = new URL('../apps/web/dist', import.meta.url).pathname;
const PORT = Number(opt('--port', '5173'));
const RULES = JSON.parse(readFileSync(opt('--rules', new URL('../docs/amplify-rules-planned.json', import.meta.url).pathname), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'text/xml',
  '.webp': 'image/webp', '.avif': 'image/avif', '.map': 'application/json',
};

function toMatcher(source) {
  if (source.startsWith('</') && source.endsWith('/>')) {
    return new RegExp(source.slice(2, -2));
  }
  if (source.includes('<*>')) {
    const escaped = source.split('<*>').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    return new RegExp(`^${escaped}$`);
  }
  const exact = source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${exact}$`);
}

const compiled = RULES.map((r) => ({ ...r, re: toMatcher(r.source) }));

function fileFor(pathname) {
  const p = normalize(join(ROOT, decodeURIComponent(pathname)));
  if (!p.startsWith(ROOT)) return null;
  if (existsSync(p) && statSync(p).isFile()) return p;
  return null;
}

const server = createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let pathname = url.pathname;

  // Static files win before any rule, which is why a missing extension in the rule's
  // whitelist silently turns an asset into HTML in production.
  let file = fileFor(pathname);
  let applied = null;

  if (!file) {
    for (const rule of compiled) {
      if (!rule.re.test(pathname)) continue;
      applied = rule;
      if (rule.status === '301' || rule.status === '302') {
        res.writeHead(Number(rule.status), { location: rule.target, 'x-amplify-rule': rule.source });
        res.end();
        return;
      }
      file = fileFor(rule.target);
      break;
    }
  }

  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('404');
    return;
  }

  const status = applied && applied.status !== '200' ? Number(applied.status) : 200;
  res.writeHead(status, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'x-amplify-rule': applied ? applied.source : 'static-file',
    'x-served-file': file.slice(ROOT.length),
  });
  createReadStream(file).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Amplify rule emulator on http://localhost:${PORT} serving ${ROOT}`);
  console.log(`${compiled.length} rule(s) in order:`);
  compiled.forEach((r, i) => console.log(`  ${i}. ${r.status} ${r.source} -> ${r.target}`));
});
