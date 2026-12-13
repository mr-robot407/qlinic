# Implementation plan — qlinik.in website uplift

**Revision 2**, after adversarial review. Changes from revision 1 are marked **[rev2]**.

Ordered, thin slices. Each ends with: build passes, typecheck passes, screenshots at 390 and
1440, and a check against `quality-contract.md`. Commit per slice.

**[rev2] Do not `git push` this branch.** Code ships by push and Amplify auto-builds. The
branch must stay local until Phase E, when you decide. Contract item 8 depends on it.

---

## Slice 0 — Clear the ground (no visual change)

1. Delete `apps/web/src/components/QueueStory.tsx` and `TokenScene.tsx`.
2. **[rev2]** Delete `apps/web/src/assets/story/` too — 8 `.glb` files and a README,
   referenced only by `QueueStory.tsx`. Revision 1 missed them and still claimed G3.
3. Remove `three`, `@react-three/fiber`, `@types/three`; `npm install`.
4. **[rev2] Do _not_ delete the empty `fetch` listener in `sw.js`.** Revision 1 called it
   dead code with "Risk: none". It is a live listener in a registered production service
   worker and is the usual way to satisfy Chrome's installability criterion. It stays unless
   and until installability is verified without it, which is not this slice's job.
5. Add vitest to `apps/web`, **[rev2]** including a `test` script in `apps/web/package.json`
   and a root script that runs both workspaces — the root `test` currently runs
   `services/api` only, so revision 1's "npm test runs in both workspaces" was false.

**Done when:** typecheck passes; `npm test` runs both workspaces; no reference to the
deleted files remains. **Contract:** G1, G3.
**[rev2] Risk:** low, not none — the dependency removal changes the lockfile.

## Slice 1 — Design tokens and fonts

1. `brand/tokens.css`: colour, type scale, 8px spacing, radii, motion as custom properties.
2. Self-host Sora 600/700 and Inter 400/500/600 as WOFF2 in `apps/web/public/fonts/`,
   `font-display: swap`, `size-adjust` fallbacks.
   **[rev2] Subset must include** `’ · — ≥ ~ ×` and the rest of the punctuation the copy
   actually uses; a Latin-basic subset drops them to tofu or a fallback face mid-sentence.
   Verify by rendering a page of real copy, not by eye on a heading.
3. Remove the Google Fonts `<link>` and both `preconnect`s.
4. Point existing styles at the tokens.
5. **[rev2] Update `Poster.tsx`.** It hardcodes `'Instrument Sans'` and `'Geist Mono'` in
   canvas `font` strings and in `document.fonts.load` (lines 20, 56, 63, 69, 101). Removing
   those families silently degrades the printed QR poster — `document.fonts.load` resolves
   anyway and the canvas falls back to a system face with different metrics.
6. **[rev2] Re-check `ch`-based sizing.** `.serving .big`, `.shot-no` (`min-width: 2.2ch`
   with `overflow: hidden`) and `.tv-now` were tuned against a monospace face. `ch` changes
   with the font, and `.shot-no` can clip digits. Revision 1's "no layout change yet" was
   not true for these.

**Done when:** no request to any Google font host; a real-copy page shows no fallback glyphs;
CLS unchanged; the poster and the TV digits still render correctly.
**Contract:** A1, A3, A4, A5, A12, B2, B3, E3, E4.

## Slice 2 — Brand surfaces

1. Copy `brand/kit/web/*` icons into `apps/web/public/`.
2. **[rev2] Merge the manifest, do not replace it.** `brand/kit/web/site.webmanifest` has no
   `start_url`, `scope`, `short_name` or `description`. Replacing the current file would give
   a patient who installs from `/c/<slug>` — the documented iOS flow — an app scoped to
   `/c/`, so `/` and `/console` would open outside it. Keep the existing keys and the served
   path `/manifest.webmanifest`; take only icons and colours from the kit.
3. Paste `head-snippet.html`; `theme-color` to navy.
4. Build the 1200×630 `og-image.png` from the lockup on navy; `twitter:card:
   summary_large_image`.
5. `title` and `og:title` identical.
6. Q-token lockup on `/console` and `/tv`; layouts untouched.

**Done when:** installing from `/c/<slug>` still scopes to `/`. **Contract:** A7–A9, A11,
F1, F2.

## Slice 3 — **[rev2] Add the marketing entry (inverted)**

Revision 1 moved the SPA to `app.html`. The review showed that breaks four things. The SPA
keeps `index.html`; the marketing page is the new file.

1. `home.html` + `src/landing/` as a second Vite entry (`rollupOptions.input`).
2. **The SPA entry, the router and the catch-all rule are untouched**, so app routes,
   trailing slashes and unknown paths behave exactly as today, and `NotFound` plus
   `RouteMeta`'s `noindex` keep working.
3. **Own components.** The marketing page does **not** import from `HomePage.tsx`:
   `ClinicsPage.tsx:5` imports `Features, Footer, Hero, Nav, Steps, useTop` from it, and
   those call `useLocation` and render router `<Link>`s, which make `renderToStaticMarkup`
   throw. `HomePage.tsx` stays in place serving `/clinics`.
4. **Convert links to `/`.** `Brand` (`Icon.tsx:37`) renders `<Link to="/">` and is used on
   `/console`, `/c/<slug>` and `NotFound`; `NotFound.tsx:11` has another. With `/` outside
   the router these become client-side navigations to nothing — the logo becomes a 404
   button. Both become `<a href="/">`.
5. Prepare the single rule `/` → `/home.html` (200) **above the catch-all**. Amplify appends
   new rules last by default, where it would be dead. **Prepared only; not applied.**

**Done when:** both entries build; every app route works locally; `check-route-meta.py`
passes for **all** its routes including the unknown path.
**[rev2] Risk:** now low. The only route whose rule must be right is `/`, and rollback is
deleting one rule.

## Slice 3a — **[rev2] A rewrite emulator for local proof**

Revision 1 promised a "local proof" that its tooling cannot perform: `vite preview` does
history fallback to `index.html`, so a second entry is never served locally.

Write a ~30-line static server that applies the real Amplify rules in order, serve `dist`
through it, and run the route checks against that. Without it, slice 3 is unverifiable
before production.

**Done when:** `/` serves `home.html`, app routes serve `index.html`, an unknown path serves
`index.html` with `noindex`.

## Slice 4 — Prerender

1. **[rev2]** A build-time `renderToStaticMarkup` step needs a TypeScript runner, and
   `apps/web` has none (`build` is `tsc --noEmit && vite build`). Use a small Vite plugin in
   the existing config — no new dependency — rather than adding `tsx` right after slice 0
   removed three.
2. Inline critical CSS and the hero logo SVG.
3. No React runtime on `/`.

**[rev2] Done when:** locally — `dist/home.html` contains the `h1` and hero copy, and the
page renders with JS disabled. Revision 1's `curl https://…` gate assumed a deployment the
contract forbids, and ran before slice 5 had built the `h1`.
**Contract:** E5, E6, F6.

## Slice 5 — Header, hero, logo reveal

1. Header: inline lockup, three links, primary button, mobile disclosure with focus trap.
2. Hero per spec §4.2.
3. **[rev2] The logo reveal must not become the LCP element or a layout shift.** Make the
   `h1` the largest contentful element, reserve the header mark's box from the first frame,
   and animate transform and opacity only. Revision 1 allowed "LCP element is the h1 **or
   the token card**", which would have put LCP after a 3.5s entrance and missed E1 by design.
   Measure LCP on the throttled profile in this slice, not in Phase D.
4. **[rev2]** Keep the token card's `role="img"` and an `aria-label` beginning "Example
   token…". The current code does this; a prerendered "Now serving" row with a live dot and
   no such framing reads as real data (C1/C3).
5. "Find your clinic" as a text link to `/clinics`. No search input.

**Contract:** A10, B1, B6, B7, C1, C3, D2, D3, D7, E1, E2.

## Slice 5b — Recolour the app to the brand palette

Agreed after slice 2: the palette is proven on the marketing page first, then applied to the
app. **Tokens only — no layout changes.**

1. Re-point the semantic variables (`--bg`, `--fg`, `--surface`, `--surface-2`, `--line`,
   `--primary`, `--accent`) at the brand primitives in `styles/tokens.css`, on `/console`
   and `/tv`.
2. Keep the semantic status colours (`--ok`, `--warn`, `--bad`, `--tv-fg`) as the named
   exception in contract A1; declare them as tokens rather than literals.
3. Check contrast against A1 and D1 across both screens.
4. Before/after screenshots of `/console` and `/tv` at 390 and 1440.

**Done when:** no `#161513` or `#f7f4ee` remains, contrast holds, and the two screens differ
only in colour — a screenshot diff shows no geometry change.

## Slice 6 — Problem, how it works, for clinics

1. Problem section.
2. **[rev2] Screenshots must not contain demo doctors.** The only runnable app is the dev
   API, seeded with invented doctors, and none of the three demo guards survives
   rasterisation — the `Demo ·` label lives in the `area` field, exactly what framing crops.
   Capture against a purpose-made fixture using obviously non-personal names, and read every
   image by eye before it ships (C2).
3. **[rev2] AVIF only if `avif` is added to the Amplify rewrite whitelist first.** It is
   absent today, so `/img/x.avif` is rewritten to HTML and fails to decode in production
   while passing every local check. Otherwise ship WebP only. (G8)
4. For-clinics section, real console screenshot, pilot CTA.
5. **[rev2]** WhatsApp link blocked on the real number; ships as the form alone until then.

**Contract:** B1, B4, C1, C2, D5, E7, G8.

## Slice 7 — Forms

1. Pure validation module, vitest first.
2. **[rev2] Four API edits, not one** (spec §6): `kind`/`city`/`clinicName`; make `clinic`
   conditional; branch the SNS subject; move the honeypot check before validation.
3. Rate limiting per IP plus a client-side minimum submit interval (G6).
4. Full form state machine: idle, per-field error, submitting, success, server error, offline.

**[rev2] Done when:** vitest green and the four edits are covered by API tests. Revision 1's
"stores a lead and emails hello@qlinik.in" required POSTing to production from a branch that
must not touch it — that proof moves to Phase E, after you approve a deploy.
**Contract:** D6, G2, G5, G6, G10.

## Slice 8 — Built in public, FAQ, footer, privacy

1. Built-in-public section. **Blocked on the real Instagram and Facebook URLs**; ships with
   no outbound link rather than a fake one.
2. FAQ as a semantic disclosure list.
3. **[rev2] Privacy page ships in this slice**, from `privacy-policy-draft.md`, because the
   forms in slice 7 collect phone numbers and must not go live behind a dead link (G10).
4. Footer.

---

## Phase D — polish and harden

9. `unslop`; `impeccable` audit and polish.
10. `seo-content`; `seo-schema`; `seo-sitemap`; `seo-images`; `seo-agentic`; `seo-technical`.
    **[rev2]** `sitemap.xml` and `llms.txt` still describe `/` as "how a patient books and
    tracks a token" — both need rewriting for the new `/`.
11. Performance to E1–E9 on the throttled profile; cache headers scoped to `/assets/*` only.
12. Lighthouse fast **and** throttled; `drift_compare.py` against the Phase A baseline.

## Phase E — review and hand over

13. `simplify`, `code-simplification`.
14. `code-review`, `code-review-and-quality`, `ponytail-review`, `security-review`.
15. `verification-before-completion` against every contract line.
16. ADR: the inverted entry split, prerender approach, motion technique, form backend.
17. Launch checklist. Prepare the one Amplify rule and the deploy sequence from spec §3b.
    **Do not deploy.**
18. `finishing-a-development-branch`: present options and stop.

---

## Dependency order

```
0 → 1 → 2 → 3 → 3a → 4 → 5 → 6 → 8 → 9 … 18
                              └→ 7 (parallel with 5/6)
```

## Blocked on you

| Slice | Blocked on |
|---|---|
| 6 | real WhatsApp number |
| 8 | real Instagram and Facebook URLs |
| 8 | legal entity name; 30-day deletion turnaround |
| — | 90-day TTL on tokens (spec §11), a separate backend decision |

Slices 0–5 are unblocked.

---

## Verified against the live Amplify app (2026-12-13)

Pulled with `aws amplify get-app`, saved to `docs/amplify-rules-live.json`.

1. **The live rule set is exactly one catch-all**, matching `CLAUDE.md`. Its extension
   whitelist has **no `avif`** and **no `html`**, confirming review findings #5 and #3.
   Because there is only one rule, "place the new rule above the catch-all" means inserting
   at index 0 — the console appends, so the order must be set explicitly.
2. **`main` has `enableAutoBuild: true`** — a push to `main` deploys. Confirmed, not assumed.
3. **`website-uplift` is not a connected branch** (only `main` is), so pushing this branch
   would not trigger a deploy. The no-push guardrail still stands, but the blast radius of
   an accidental push is lower than feared.
