# Implementation plan — qlinik.in website uplift

Ordered, thin slices. Each slice ends with: build passes, typecheck passes, screenshots at
390 and 1440, and a check against `quality-contract.md`. Nothing moves on until its slice is
green. Commit per slice.

Phase C unless marked otherwise.

---

## Slice 0 — Clear the ground (no visual change)

1. Delete `apps/web/src/components/QueueStory.tsx` and `TokenScene.tsx`.
2. Remove `three`, `@react-three/fiber`, `@types/three` from `apps/web/package.json`; `npm install`.
3. Delete the empty `fetch` listener in `public/sw.js`, keep the comment.
4. Add vitest to `apps/web` (config + script only, no tests yet).

**Done when:** typecheck and build pass, bundle unchanged in behaviour, `npm test` runs in
both workspaces. **Contract:** G1, G3.
**Risk:** none — all four are removals of unreferenced code.

## Slice 1 — Design tokens

1. `brand/tokens.css`: colour, type scale, spacing (8px), radii, motion durations/easings as
   CSS custom properties, sourced from the brand kit.
2. Self-host Sora 600/700 and Inter 400/500/600: subset WOFF2 into `apps/web/public/fonts/`,
   `@font-face` with `font-display: swap` and `size-adjust` fallbacks.
3. Remove the Google Fonts `<link>` and both `preconnect`s from `index.html`.
4. Point existing styles at the tokens; no layout change yet.

**Done when:** no network request to any Google font host; existing pages still render; CLS
unchanged. **Contract:** A1, A3, A4, A5, B2, B3, E3, E4.
**Risk:** the swap can shift layout — `size-adjust` is the mitigation and CLS is the check.

## Slice 2 — Brand surfaces everywhere

1. Copy `brand/kit/web/*` into `apps/web/public/`, replacing the old icons and manifest.
2. Paste `head-snippet.html` into `index.html`; update `theme-color` to navy.
3. Build the 1200×630 `og-image.png` from `qlinik-lockup-on-navy.svg` plus "Wait at home,
   not on the clinic bench"; wire `og:image` and `twitter:card: summary_large_image`.
4. Make `title` and `og:title` identical.
5. Replace the header mark on `/console` and `/tv` with the Q-token lockup. Layouts untouched.

**Done when:** installed icon, favicon and share preview all show the Q-token.
**Contract:** A7, A8, A9, F1, F2.

## Slice 3 — Split the entry points

1. Add `app.html` as the SPA entry; move the existing `main.tsx` mount to it.
2. `index.html` becomes the marketing entry with its own small `landing.ts`.
3. Vite `rollupOptions.input` for both entries; verify both build.
4. Update the Amplify custom rules: `/clinics`, `/c/<*>`, `/console`, `/tv/<*>` → `/app.html`
   (200); catch-all unchanged. **Prepare only — do not apply to the live app.**
5. Move the current landing (`HomePage.tsx`) out of the SPA router; `/` is no longer a React
   route.

**Done when:** `/` serves the marketing entry, every app route still works locally against
the dev API, and `check-route-meta.py` still passes for app routes.
**Contract:** G1.
**Risk — the highest in this plan.** Getting the rewrites wrong breaks live app routes. The
rules are prepared here and applied only in Phase E, after a local proof with both entries
built and served.

## Slice 4 — Prerender

1. Build script: render the marketing page with `react-dom/server` `renderToStaticMarkup`
   into `index.html` at build time.
2. Inline critical CSS and the hero logo SVG.
3. Confirm no React runtime ships on `/`.

**Done when:** `curl https://…/ | grep "<h1"` finds the headline; JS disabled still shows the
hero. **Contract:** E5, E6, F6.

## Slice 5 — Header, hero, logo reveal

1. Header: inline lockup, three links, primary button, mobile disclosure with focus trap.
2. Hero per spec §4.2: headline, subline, two CTAs, "Now starting in Srinagar", token card.
3. Logo reveal in CSS 3D/SVG, ~3.5s, plays once; `prefers-reduced-motion` shows the final
   mark with no movement.
4. "Find your clinic" as a text link to `/clinics`. No search input.

**Done when:** LCP element is the `h1` or the token card and paints without JS.
**Contract:** A10, B1, B6, B7, D2, D3, D7.

## Slice 6 — Problem, how it works, for clinics

1. Problem section, copy per spec §4.3.
2. Three steps with real screenshots captured from the running app (not drawn mockups),
   exported AVIF + WebP with explicit dimensions.
3. For-clinics section with a real console screenshot and the pilot CTA.

**Done when:** every image has dimensions and alt text; no layout shift on load.
**Contract:** B1, B4, C1, D5, E7.

## Slice 7 — Forms, waitlist and pilot

1. Pure validation module with vitest tests first (TDD): required fields, Indian mobile
   shape, honeypot, max lengths.
2. Waitlist and pilot forms with full state machine: idle, per-field errors, submitting,
   success, server error, offline.
3. Backend per spec §6 — **blocked on your decision**; until then the forms post to the
   existing `/public/leads` shape.
4. Server-side: keep the honeypot, keep validation, never echo raw server text to the user.

**Done when:** vitest green; a submitted form stores a lead and emails `hello@qlinik.in`.
**Contract:** D6, G2, G5.

## Slice 8 — Built in public, FAQ, footer

1. Built-in-public section. **Blocked on the Instagram and Facebook URLs** — ships with a
   `TODO` and no link rather than a fake one.
2. FAQ as a semantic disclosure list, keyboard operable.
3. Footer with the real email, Srinagar, socials (TODO), privacy link (TODO).

**Contract:** C4, D2, D4.

---

## Phase D — polish and harden

9. `unslop` pass, then `impeccable` audit and polish.
10. `seo-content` on the final copy; `seo-schema` JSON-LD; `seo-sitemap`; `seo-images`;
    `seo-agentic` for `llms.txt`; `seo-technical` re-run.
11. Performance work to hit E1–E9 on the throttled profile. Long cache headers for fonts and
    hashed assets in `customHttp.yml`.
12. Lighthouse fast **and** throttled; `drift_compare.py` against the Phase A baseline.

## Phase E — review and hand over

13. `simplify`, then `code-simplification` on anything still hard to read.
14. `code-review`, `code-review-and-quality`, `ponytail-review`, `security-review` on the
    full diff; act on findings via `receiving-code-review`.
15. `verification-before-completion`: prove every contract line with evidence.
16. One ADR for the real decisions: multi-page split, prerender approach, motion technique,
    form backend.
17. Launch checklist; prepare the Amplify rewrite change and the deploy. **Do not deploy.**
18. `finishing-a-development-branch`: present options and stop.

---

## Dependency order

```
0 → 1 → 2 → 3 → 4 → 5 → 6 → 8 → 9 → … → 18
                     └→ 7 (independent of 5/6; blocked on §6 decision)
```

Slice 7 can run in parallel with 5 and 6 once its backend question is answered.

## Blocked until you answer

| Slice | Blocked on |
|---|---|
| 7 | Waitlist backend: `kind` field on Lead, or a separate endpoint |
| 6 | Pilot CTA: form only, or form + WhatsApp (and the number) |
| 8 | Instagram and Facebook URLs |
| 8 | Privacy page: real text or a placeholder |
| — | Positioning: alert-led (recommended) or head-on with ShifaLink |

None of these block slices 0–5, so building starts the moment the spec is approved.
