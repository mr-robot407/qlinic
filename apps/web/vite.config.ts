import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Three entries, not one.
 *
 * index.html stays the SPA shell. The Amplify catch-all rewrite resolves every unmatched
 * path to it, so app routes, trailing-slash forms and unknown paths keep behaving exactly
 * as before, and RouteMeta still marks unknown paths noindex.
 *
 * home.html and privacy.html are the static marketing pages, reached by two explicit rules
 * placed above that catch-all. Keeping the SPA on index.html is what makes the rollout
 * safe: if the rules are missing or ordered wrong, the worst case is that `/` serves the
 * old SPA landing, never that an app route breaks.
 */
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        app: resolve(__dirname, 'index.html'),
        home: resolve(__dirname, 'home.html'),
        privacy: resolve(__dirname, 'privacy.html'),
      },
    },
  },
});
