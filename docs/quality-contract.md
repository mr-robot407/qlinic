# Quality contract — qlinik.in

Every slice in Phase C is checked against this before moving on. Phase E proves each line
with evidence (screenshot, score, test output, command output). An unchecked line is not
done, and "mostly" is not a pass.

How to read the Evidence column: it names the artefact that settles the line. If the
artefact cannot be produced, the line fails.

---

## A. Brand

| # | Must be true | Evidence |
|---|---|---|
| A1 | Brand surfaces use only: navy `#1B2B4B`, saffron `#F5A524`, deep saffron `#C27A00`, mist `#EEF1F6`, white `#FFFFFF`, deep ink `#0B2622`. No `#161513`, no `#f7f4ee`. **Named exception:** semantic status colours in the console and TV (`--ok`, `--tv-bg`, `--tv-fg`, paused/no-show) are out of scope per spec §1 and may stay, but must be declared as tokens, not literals. | grep of built CSS, exception list reviewed |
| A2 | Saffron is an accent only — never a background fill larger than a button or a rule. | visual review at both widths |
| A3 | Saffron on light surfaces is `#C27A00`; `#F5A524` appears only on dark. | contrast run |
| A4 | Display type is Sora 600/700; body is Inter 400/500/600. No Instrument Sans, no Geist Mono. | grep + computed styles |
| A5 | Letter-spacing never tighter than `-0.04em`. | grep of CSS |
| A6 | Body text is 16–18px; measure 65–75 characters at desktop. | computed styles + ruler check |
| A7 | Logo artwork is used unmodified from `brand/kit/` — not redrawn, recoloured, stretched or rotated. | diff against kit SVG |
| A8 | "Qlinik" in prose; lowercase "qlinik" only as artwork; never "QLINIK" outside tiny labels. | grep |
| A9 | `theme-color` and all icons come from `brand/kit/web/`, on `/`, `/console` and `/tv`. The manifest is **merged, not replaced**: kit icons and colours into the existing file, keeping `start_url`, `scope`, `short_name`, `description` and the served path `/manifest.webmanifest`. | file diff + rendered head |
| A10 | The signature queue graphic appears as hero anchor and as section dividers — not as wallpaper. | visual review |
| A11 | Installing from `/c/<slug>` yields an app whose scope still covers `/`, `/clinics` and `/console`. | install test on a phone or devtools manifest panel |
| A12 | The printed QR poster renders in Sora/Inter, not a system fallback. | `Poster.tsx` canvas strings + a rendered poster |

## B. Craft

| # | Must be true | Evidence |
|---|---|---|
| B1 | One focal point per section. | visual review |
| B2 | All spacing is a multiple of 8px. | grep of token usage; no stray px |
| B3 | One radius scale, derived from the token's corners. | token file |
| B4 | No gradient text, glassmorphism, emoji icons, icon+heading+text card grids, eyebrow labels above every heading, fake dashboards, or stock doctor photography. | unslop pass + visual review |
| B5 | One icon set (Lucide or equivalent), one stroke weight. | grep of icon imports |
| B6 | Motion: one authored moment (the logo reveal). Everything else subtle, exponential ease-out. No per-section fade-ins. | visual review |
| B7 | `prefers-reduced-motion: reduce` shows the final logo with no movement. | emulated media screenshot |

## C. Honesty

| # | Must be true | Evidence |
|---|---|---|
| C1 | No invented user counts, clinic counts, ratings, testimonials, partner logos or press mentions. | full-text read of `/` |
| C2 | No demo clinic appears anywhere on `/`, **including inside screenshots**. A grep cannot read rasterised text, so every image is also read by eye before it ships. | grep of rendered HTML for `demo-` **and** eyes-on review of each image |
| C3 | Any directory rows shown publicly are real, or labelled a preview. | visual review |
| C4 | Unknown facts are a `TODO` in code, never placeholder content that reads as real. | grep for TODO |
| C5 | Pricing says only what is decided: free first month; the rest not set. | copy read |

## D. Accessibility (WCAG AA)

| # | Must be true | Evidence |
|---|---|---|
| D1 | Body text contrast ≥ 4.5:1; large text and UI ≥ 3:1. | automated contrast run |
| D2 | Every control reachable and operable by keyboard, in a sensible order. | keyboard walkthrough notes |
| D3 | Visible focus ring on every focusable element; never `outline: none` without a replacement. | screenshots of focus states |
| D4 | Semantic landmarks (`header`, `nav`, `main`, `footer`) and one `h1`, headings in order with no skips. | axe/Lighthouse |
| D5 | Every image has alt text; decorative images have `alt=""`. | audit |
| D6 | Every input has a visible, associated `<label>`; errors use `aria-invalid` + `aria-describedby`. | markup review |
| D7 | Touch targets ≥ 44×44px. | measured at 390px |
| D8 | Lighthouse Accessibility ≥ 95 on `/`. | report |

## E. Performance (throttled: Slow 4G, 4× CPU)

| # | Must be true | Evidence |
|---|---|---|
| E1 | LCP < 2.0s. | throttled Lighthouse |
| E2 | CLS < 0.05. | throttled Lighthouse |
| E3 | Zero runtime requests to `fonts.googleapis.com` / `fonts.gstatic.com`. | network log |
| E4 | Fonts self-hosted WOFF2, subset, `font-display: swap`, size-adjusted fallback so swap causes no shift. | CSS + CLS number |
| E5 | `/` ships no React runtime; its JS budget is under 15 KB gzipped. | bundle report |
| E6 | Hero logo SVG is inline, not a network request. | HTML source |
| E7 | Raster images are AVIF or WebP with explicit `width`/`height`. | markup + file list |
| E8 | Long `immutable` cache headers apply to `/assets/*` (content-hashed) **only**. `/sw.js` and `/fonts/*` are not hashed and must not be `immutable` — pinning them makes a push fix or a re-subset undeployable. | header check per path |
| E9 | Both fast and throttled numbers reported, never fast alone. | report table |

## F. SEO and sharing

| # | Must be true | Evidence |
|---|---|---|
| F1 | `title` and `og:title` identical. | HTML source |
| F2 | `og:image` is 1200×630 built from the lockup on navy; `twitter:card` is `summary_large_image`. | file + source |
| F3 | Canonical URL present and self-referencing per route. | render check |
| F4 | `robots.txt` and a valid `sitemap.xml` reachable and parseable. | `sitemap_discovery.py` |
| F5 | JSON-LD: Organization and WebSite. MedicalBusiness only if every field is accurate. | Rich Results validation |
| F6 | `h1` and hero copy present in raw HTML with JS disabled. | `curl` + grep |
| F7 | `llms.txt` present and valid. | `agentic_check.py` |
| F8 | Lighthouse SEO ≥ 95. | report |

## G. Code

| # | Must be true | Evidence |
|---|---|---|
| G1 | `npm run typecheck` and `npm test` pass. | command output |
| G2 | vitest covers waitlist and pilot validation, including the honeypot. | test output |
| G3 | No dead files and no unused dependencies left behind. | grep + `package.json` |
| G4 | No secrets in client code; every `VITE_*` value is public by design. | grep |
| G5 | Forms validated client and server side; honeypot retained and checked **before** validation; errors never echo raw server text to the user. | code review |
| G6 | The leads endpoint is rate limited per IP, and the forms enforce a minimum submit interval. | throttle config + a burst test |
| G7 | Every in-app link to `/` is a real document link (`<a href="/">`), not a router `<Link>`, now that `/` is outside the SPA. | grep for `to="/"` |
| G8 | `avif` is in the Amplify rewrite whitelist before any `.avif` ships, or no `.avif` ships. | rule text + a live content-type check |
| G9 | `scripts/check-route-meta.py` passes for **every** route it lists, unknown paths included. | test output |
| G10 | The privacy page ships in the same release as any form that collects a phone number. | release contents |
