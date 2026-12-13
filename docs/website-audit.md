# Website audit — qlinik.in (Phase A baseline)

Date: 2026-12-13 · Branch: `website-uplift` · Worktree: `.claude/worktrees/website-uplift`

Evidence in this folder: `shots/before/` (8 screenshots, 390×844 and 1440×900),
`lighthouse-before-home.json`. SEO drift baseline saved by `drift_baseline.py`.

---

## Headline

**The current site is in better shape than a redesign brief usually assumes.** Lighthouse
mobile scores Accessibility 100, Best Practices 100, SEO 100, Performance 92, with zero
layout shift. There are no correctness or security bugs in the front end. The copy is
specific and human, and the restraint is real: no gradients, no glassmorphism, no emoji
icons, no fake dashboards.

The gap is not quality. It is **brand, structure and story**:

1. The site carries none of the new Q-token identity — it is warm off-white and near-black.
2. The home page is a product surface, not a pitch: a 10-doctor demo directory takes roughly
   half of an 11,024px mobile page, and the brief's problem / built-in-public / FAQ /
   waitlist sections do not exist at all.
3. LCP is 3.0s against a 2.0s target, driven by runtime Google Fonts and JS-only rendering.

---

## Baseline numbers

### Lighthouse (mobile, home page) — both profiles

The Phase A run was **already throttled**: Lighthouse's mobile default is simulated Slow 4G
(150 ms RTT, 1.6 Mbps) with a **4× CPU slowdown**. So 3.0 s is the pessimistic number, not
the optimistic one. Both profiles are reported from here on.

| Metric | Fast (unthrottled) | **Throttled** (Slow 4G, 4× CPU) | Target | Status |
|---|---|---|---|---|
| Performance | 100 | **92** | ≥ 95 | miss |
| Largest Contentful Paint | 0.8 s | **3.0 s** | < 2.0 s | **miss** |
| First Contentful Paint | 0.6 s | 1.9 s | — | — |
| Total Blocking Time | 0 ms | 120 ms | — | — |
| Cumulative Layout Shift | 0 | 0 | < 0.05 | pass |
| Speed Index | — | 2.5 s | — | — |

Accessibility 100, Best Practices 100, SEO 100. No binary audit fails.

**Read the gap:** 0.8 s → 3.0 s is entirely network and CPU cost — the JavaScript bundle and
the runtime Google Fonts request. Nothing about the markup is slow. That is why the fix is
prerendering plus self-hosted fonts, not micro-optimisation.

### On-page (raw HTML, no JavaScript)

`page_checks.py` on the live URL fetches HTML as a non-rendering crawler sees it:

| Fact | Value |
|---|---|
| title | `Qlinik · Book your clinic token from home` (41 chars) |
| meta description | 123 chars |
| **h1 count** | **0** |
| **word count** | **0** |
| canonical | `https://qlinik.in/` (self) |
| JSON-LD blocks | 2 (Organization, WebSite) |
| images | 0 |
| findings | `missing-h1`, `thin-content` |

Both findings are the same root cause: every visible word arrives only after JavaScript runs.

### Page weight

Mobile home page is **11,024 px tall**. The demo directory accounts for roughly half.

---

## Findings

No **Must fix** group: nothing here is a bug, a security hole, or a data-loss risk.

### Should fix

**1. Two dead components, and the only three dependencies they need**
(`apps/web/src/components/QueueStory.tsx:1-606`, `TokenScene.tsx:1-206`)
- **What this is:** Two React components that draw 3D scenes with Three.js.
- **Problem:** Nothing imports either one. A grep of the whole tree for `QueueStory` and
  `TokenScene` returns zero references outside the files themselves. They are also the only
  importers of `three`, `@react-three/fiber` and `@types/three`.
- **Fix:** Delete both files and the three packages. 812 lines and 3 dependencies go.
- **If we skip it:** Every future reader and typecheck carries code that never runs, and
  `npm install` keeps pulling a ~600 KB 3D engine the site does not use.

**2. Fonts are fetched from Google at runtime**
(`apps/web/index.html:20-25`)
- **What this is:** The page asks `fonts.googleapis.com` for Instrument Sans and Geist Mono
  while it loads.
- **Problem:** That is a third-party, render-blocking request before text can paint — the
  main contributor to LCP 3.0s, and worst on the slow mobile connections most of the audience
  is on. The brief also requires Sora and Inter, self-hosted.
- **Fix:** Self-host Sora and Inter as subset woff2, `font-display: swap`, with a
  size-adjusted local fallback so swapping does not shift layout.
- **If we skip it:** LCP stays near 3s and the 2.0s target is unreachable.

**3. Nothing is visible without JavaScript**
- **What this is:** The app renders entirely in the browser.
- **Problem:** The raw HTML has no `h1` and no body text, which is why `page_checks` reports
  `missing-h1` and `thin-content`. It also sets the floor for LCP: nothing can paint until
  the main bundle parses and runs.
- **Fix:** Prerender the public routes at build time so the hero markup ships in the HTML.
  This is the single highest-leverage change for both LCP and search.
- **If we skip it:** LCP target missed, and non-rendering crawlers and link previewers keep
  seeing an empty page.

**4. The web app has no test runner at all**
- **What this is:** `apps/web` has no vitest/jest setup; `npm test` runs only the API suite.
- **Problem:** The lead form's `check()` validation and the queue helpers (`aheadOf`,
  `expectedCallTime`, `waitIfBookedNow`) have no test that fails when they break. The brief
  asks for tests on waitlist and pilot-request validation.
- **Fix:** Add vitest to `apps/web` and test the pure functions only — validation and queue
  maths, not components.
- **If we skip it:** Form validation regressions reach real clinics silently.

**5. The home page is a product surface, not a pitch**
- **What this is:** After the hero, the page lists all 10 demo doctors in full.
- **Problem:** On mobile that is about half of an 11,024px page, and every row reads "No wait
  right now", so the dominant impression is an empty directory. The brief's problem section,
  built-in-public section, FAQ, waitlist and clinic pilot CTA are absent entirely.
- **Fix:** Rebuild the page to the brief's structure. Move the full directory to its own
  route and keep at most a small live sample on the home page.
- **If we skip it:** A visitor meets demo inventory before they understand the idea.

**6. The same search control appears twice**
- **What this is:** "Doctor, specialty or area" renders in the hero and again in the
  directory section.
- **Problem:** Two identical inputs on one page, with no indication they do the same thing.
- **Fix:** One search, in one place.

**7. Every brand surface is still the old identity**
(`index.html:6-7`, `public/manifest.webmanifest`, `public/icon-*.png`)
- **What this is:** `theme-color` is `#161513` / `#f7f4ee`, the manifest background and theme
  are `#161513`, and the installed icons are the old mark.
- **Problem:** None of it matches navy `#1B2B4B` / saffron `#F5A524`, and the header logo is
  not the Q-token. `brand/kit/web/` already contains the correct favicons, icons, manifest
  and `head-snippet.html`.
- **Fix:** Replace icons and manifest from `brand/kit/web/`, update `theme-color`, paste the
  head snippet.

**8. Shared links preview as a small square icon**
(`index.html:14-15`)
- **What this is:** `og:image` points at `icon-512.png` and `twitter:card` is `summary`.
- **Problem:** No 1200×630 share image exists, so a shared link shows a cropped app icon.
- **Fix:** Build a 1200×630 card from `qlinik-lockup-on-navy.svg`; switch to
  `summary_large_image`.

**9. `title` and `og:title` tell different stories**
(`index.html:12` vs `index.html:26`)
- **What this is:** The tab/search title is "Book your clinic token from home"; the share
  title is "Wait at home, not on the clinic bench".
- **Problem:** The positioning line differs between search results and shared links.
- **Fix:** Pick one headline and use it in both.

### Nice to have

**10. The service worker registers an empty `fetch` handler**
(`apps/web/public/sw.js:40`)
- **What this is:** `self.addEventListener('fetch', () => {});` with an empty body.
- **Problem:** Having any fetch listener routes every navigation through the service worker
  for no benefit. The comment says caching is deliberately avoided — then the listener should
  not exist.
- **Fix:** Delete the line, keep the comment.

**11. One 587-line stylesheet with no design tokens**
(`apps/web/src/styles.css`)
- **What this is:** All styling in a single flat file; colours and spacing are literals.
- **Problem:** The redesign needs a token layer (colour, type scale, spacing, radii, motion)
  before components, and literals scattered across 587 lines make a palette change error-prone.
- **Fix:** Extract tokens to CSS custom properties first, then restyle against them.

---

## Design critique (impeccable)

**What already works and must survive the redesign**
- The token card mock in the hero is the best thing on the page: real product UI, a big
  numeral, and the three facts that matter (now serving, ahead of you, leave home by).
- Copy is concrete and local, with no jargon and no invented claims.
- The four-step "From QR poster to you're next" section is well written.
- Restraint: no gradient text, no glass, no emoji, no stock doctor photography.

**What fails the craft bar**
- **No brand presence.** The palette is a generic warm editorial theme. The header mark is a
  dark rounded square, not the Q-token. Nothing says Kashmir, and nothing says Qlinik.
- **Dead vertical space.** On desktop there is roughly 200px of empty space between the hero
  and the directory that is not doing compositional work — it reads as a gap, not as rhythm.
- **No single focal point per section.** The hero carries a headline, a subline, a search
  input, a primary button, a token card and an alert chip at once.
- **The problem is never stated.** The page asserts a solution to a problem it never names.
  The brief's "hours on a crowded bench, a full day off for one appointment" moment is the
  emotional anchor and it is missing.
- **Demo labels leak into the pitch.** "Demo ·" on every directory row is the honest choice
  for a public directory, but on a marketing home page it reads as unfinished.
- **Typography is not the brand.** Instrument Sans and Geist Mono, not Sora and Inter.
- **CTA hierarchy is single-track.** One "Find a doctor" button; the brief wants a patient
  path and a clinic path side by side.

---

## Not checked

- `/console` and `/tv/<slug>` beyond the sign-in screen (staff surfaces, out of the brief's
  public-website scope).
- Real-device performance; Lighthouse here is a simulated mobile profile on a desktop
  connection, so field LCP in Kashmir is likely worse than 3.0s.
- CrUX / PageSpeed field data: Google's keyless quota is exhausted and no API key is
  configured.
- The API and infrastructure, audited earlier in this project and unchanged by this work.

## Verdict

Healthy code, wrong clothes and wrong story. Nothing needs rescuing; the work is a brand and
narrative rebuild on a sound base, plus prerendering and self-hosted fonts to reach the
performance bar.

Lean: −812 lines, −3 dependencies available immediately.
