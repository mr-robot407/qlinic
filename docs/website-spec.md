# qlinik.in website — specification

Phase B output. Branch `website-uplift`. Status: **awaiting approval before any code.**

---

## 1. Intent

Rebuild the public website so a patient in Srinagar understands the idea in five seconds
and a clinic owner sees a reason to call us. Pre-launch, building in public, no invented
proof. The app (`/c/<slug>`, `/console`, `/tv/<slug>`) keeps its behaviour; only brand
tokens change there.

### Goals
1. One sharp idea on `/`: wait at home, not on the bench.
2. Two paths, equally served: patient waitlist, clinic pilot.
3. The Q-token brand present on every surface.
4. LCP under 2.0s on a throttled mobile run; CLS under 0.05.
5. Honest: no counts, ratings, testimonials, partner logos or press.

### Non-goals
- Urdu translation (structure stays i18n-ready; no strings extracted yet).
- Redesigning `/console` or `/tv` layouts.
- A blog, pricing page or careers page.

### Anti-goals (failure even if it ships)
- Demo doctors on `/` reading as live clinics.
- A landing page that needs 200 KB of JavaScript to show a headline.
- Anything that looks like a template: gradient text, glass, emoji icons, icon-card grids,
  eyebrow labels on every heading, a "trusted by" strip.

---

## 2. Competitive finding (new, affects positioning)

A search for how people look for this in Kashmir returned **live competitors**:

| Who | Claim | Source |
|---|---|---|
| **ShifaLink** (shifalink.in) | "Kashmir's Smart Healthcare & Live OPD Queue" — check live OPD token status before leaving home | search result |
| **BookMyDoc** | "run a token queue… Made in Srinagar, for Kashmir" | Instagram |
| **J&K ABDM** (government) | QR-scanned OPD tickets, token valid 12 hours | Rising Kashmir |
| QureUp, BookMyCure, Queue Token | national token/queue products | search results |

I could not open shifalink.in (proxy error), so this rests on search snippets only.

**Consequence:** "live queue in Kashmir" is not an empty category, and the headline promise
is close to ShifaLink's. Two implications carried into this spec:

1. **Differentiate on the alert, not the queue.** Competitors show a live queue. Qlinik's
   distinct promise is the *push that tells you when to leave your house*, tuned to the
   clinic's real pace. The hero and section 3 lead on that.
2. **SEO targets avoid the head terms** these competitors and the government already hold.
   See `seo-plan.md`.

This is a finding, not a decision. If you would rather compete head-on, say so and the
positioning changes.

---

## 3. Approaches considered

### 3a. Hero direction (pick one)

**A — "The token."** Full-bleed navy. The Q-token logo reveal plays centre stage; headline
beneath; product shown further down.
*Trades:* strongest brand recall, slowest to communicate the product. A visitor who does not
wait out the animation learns nothing.

**B — "The bench."** Problem first: a quiet, wide typographic statement about waiting, with
the token card arriving as the answer.
*Trades:* most emotionally honest, highest risk of reading as an essay, and buries the
product below a paragraph.

**C — "Your place in line." (recommended)** Split hero. Left: headline, subline, two CTAs,
"Now starting in Srinagar". Right: the live token card — the real product UI — with the logo
reveal playing once as the page enters, then settling into the header mark.
*Trades:* least novel of the three, but it shows the product doing its job in the first
screen, which is what the audience needs and what the strongest startup sites do.

**Picked: C.** Reasons: the token card is already the best asset on the current site and
tested well visually; the token *is* the logo, so product and brand rhyme instead of
competing for the same screen; and B's problem statement is not lost — it becomes section 2,
where the brief wants it anyway. A is kept as the entrance moment inside C.

### 3b. Rendering architecture (my call — the brief handed me the how)

> **Revised after adversarial review.** My first design moved the SPA to `app.html` and put
> the marketing page at `index.html`. The reviewer showed that breaks four separate things.
> The entry points are now **inverted**, which dissolves most of them.

**Chosen: Vite multi-page build, SPA keeps `index.html`.**

- **`index.html` stays the SPA entry, unchanged.** The Amplify catch-all keeps resolving to
  it, so every app route, every trailing-slash variant and every unknown path behave exactly
  as they do today.
- **`home.html` is the new marketing page.** Authored in React/TSX, rendered to **static HTML
  at build time** with `react-dom/server`, shipping **no React at runtime**. Four small
  vanilla islands: mobile nav, FAQ disclosure, the two forms, and service-worker
  registration.
- **One new Amplify rule:** `/` → `/home.html` (200), placed **above** the catch-all.

**Why inverted beats the original:**

| Problem with `app.html` | Inverted |
|---|---|
| Rules and code deploy at different times, so app routes 404 or serve marketing during the window | Either order degrades only `/`. App routes never break |
| Catch-all would serve the no-React marketing page for unknown paths, so soft 404s lose `RouteMeta`'s `noindex` and `NotFound` becomes unreachable | Unknown paths still reach the SPA, `NotFound` and `noindex` keep working |
| `/console/`, `/tv/<slug>/` and other trailing-slash forms fall through to marketing | Catch-all handles them as today |
| Four hand-maintained console rules — the very thing §3b used to reject the alternative | One rule |

*Rejected:* prerendering the SPA in place (vite-prerender-plugin, Vike). A prerendered
`index.html` is served for every unknown path by the catch-all, so `/c/<slug>` would flash
marketing markup before React replaced it.

*Trade:* two entry points to keep in step, and `/` is the only route whose rule must be
right. In exchange the landing page's JS budget drops from ~200 KB to a few KB, which is what
actually buys the LCP target.

**Deploy sequence (no window where app routes break):**
1. Push code. `home.html` is built and reachable but unreferenced; `/` still serves the old
   SPA landing. Nothing changes for users.
2. Verify `https://qlinik.in/home.html` renders.
3. Add the `/` → `/home.html` rule **above** the catch-all. Amplify's console appends new
   rules at the end by default; appended below the catch-all it would be dead.
4. Verify `/`, then an app route, then an unknown path.

Rollback is deleting one rule.

### 3c. Consequences the review surfaced (all now in the plan)

- **`Brand` renders `<Link to="/">`** (`components/Icon.tsx:37`), used on `/console`,
  `/c/<slug>` and `NotFound`. With `/` outside the router that becomes a client-side
  navigation to nothing — the logo turns into a 404 button on every app screen. `Brand` and
  `NotFound`'s "Back to home" become `<a href="/">`.
- **`HomePage.tsx` is not just the landing page.** `ClinicsPage.tsx:5` imports `Features`,
  `Footer`, `Hero`, `Nav`, `Steps` and `useTop` from it, and those use `useLocation` and
  react-router `<Link>`, so `renderToStaticMarkup` throws on them. The marketing page gets
  its **own** components; `HomePage.tsx` stays where it is, serving `/clinics`, until that
  page is restyled separately.
- **AVIF is not in the Amplify rewrite whitelist**, so `/img/x.avif` is rewritten to HTML and
  silently fails to decode while passing every local check. `avif` must be added to the rule,
  or we ship WebP only.
- **The kit manifest is not a drop-in.** `brand/kit/web/site.webmanifest` has no `start_url`,
  `scope`, `short_name` or `description`. Replacing the current file wholesale gives a
  patient who installs from `/c/<slug>` an app scoped to `/c/`, so `/` and `/console` would
  open outside it. We **merge**: kit icons and colours into the existing manifest, keeping
  `start_url`, `scope`, `short_name`, `description` and the served filename
  `manifest.webmanifest`.
- **`Poster.tsx` hardcodes the old fonts in canvas strings** (`'Instrument Sans'`,
  `'Geist Mono'`, and a `document.fonts.load` call). Removing those families silently
  degrades the printed QR poster. The font swap includes this file.
- **`sw.js`'s empty `fetch` listener is not dead code.** It is a live listener in a
  registered production service worker and is the usual way to satisfy Chrome's
  installability criterion. It stays until installability is verified without it.
- **Long cache headers must not cover `/sw.js` or `public/fonts/`.** Neither is
  content-hashed, so `immutable` would pin a service worker and the font files
  indefinitely. Cache rules target `/assets/*` only.

---

## 4. Page structure (`/`)

Mobile-first. One focal point per section. 8px spacing rhythm.

### 4.1 Header
Lockup left (inline SVG, links to `/`). Links: How it works · For clinics · FAQ. One primary
button: **Join the waitlist**. Collapses to a disclosure button under 768px. 44px targets.

### 4.2 Hero
- **H1:** Wait at home, not on the clinic bench.
- **Sub:** Book your clinic token from your phone, watch the queue move live, and get an
  alert when it's time to leave.
- **CTAs:** `Join the waitlist` (primary) · `Bring Qlinik to your clinic` (secondary)
- **Plain line:** Now starting in Srinagar.
- **Visual:** the token card (now serving / ahead of you / expected / leave home by), with
  the logo reveal playing once on entry.
- No search input here. "Find your clinic" is a text link to `/clinics`.

### 4.3 The problem
- **H2:** A full day off, for ten minutes with the doctor.
- **Body:** You take the morning off work. You sit on a bench with twenty other people.
  Nobody can tell you whether your turn is in twenty minutes or two hours, so you cannot
  leave, cannot eat, cannot take the child home. The consultation takes ten minutes. The
  waiting took four hours.
- No statistics. This is observation, not data.

### 4.4 How it works — patients (3 steps)
1. **Book a token.** Scan the clinic's QR poster or open its link, verify your mobile
   number, and your token is ready in seconds.
2. **Watch the queue move.** Your token page updates live: who is with the doctor, how many
   are ahead of you, and roughly when you will be called.
3. **Leave when we tell you.** One alert a few patients before your turn, and another when
   it is time to walk in.

Each step shows **real UI from this repo** (token page, queue view, notification), captured
as screenshots, not drawn mockups.

### 4.5 For clinics
- **H2:** A calmer front desk, and a day that runs on time.
- Reception runs the line from one screen. Walk-ins, no-shows and pauses are one click.
- A waiting-room screen shows who is next, readable across the room.
- Patients arrive when it is nearly their turn, so the bench empties.
- **Visual:** real console screenshot.
- **CTA:** Request a pilot → form (name, clinic, mobile, area, notes). **TODO: WhatsApp
  number** if you want that route instead of or beside the form.

### 4.6 Built in public
- **H2:** Built in the open, in Srinagar.
- **Body:** We post a short build video every day on Instagram and Facebook — the product
  getting made, mistakes included. Tell us what your clinic actually needs and it goes into
  the next one.
- **TODO: Instagram and Facebook URLs.** No follower counts.

### 4.7 FAQ
Disclosure list, real questions only:
- **What does it cost?** Free for the first month for clinics. Pricing after that is not set
  yet, and we will publish it before we charge anyone.
- **Do I need to install an app?** No. Your token opens in your phone's browser. Your mobile
  number is your sign-in.
- **What if I miss my turn?** Tell the front desk — they can put your token back in the
  queue.
- **Which clinics are on Qlinik?** We are starting in Srinagar. The directory lists clinics
  that are live.
- **What happens to my data?** We keep your name, mobile number and token for the visit. No
  medical records. Waiting-room screens show token numbers only.
- **Which languages?** English today. Urdu is planned.

### 4.8 Final CTA + footer
Waitlist form (name, mobile) and clinic contact. Footer: lockup, `hello@qlinik.in`, Srinagar
Kashmir, social links (TODO), privacy link (**TODO: privacy page text**), © 2026 Qlinik.

---

## 5. Components and states

| Component | States |
|---|---|
| Button (primary/secondary) | rest, hover, focus-visible, active, disabled, busy |
| Waitlist form | empty, invalid per field, submitting, success, server error, offline |
| Pilot form | same |
| FAQ item | collapsed, expanded, keyboard focus |
| Nav | closed, open, focus trapped while open |
| Token card | static render; no fake live ticking |

Every error message says what to do next in plain words. Success is a visible confirmation,
not a toast that vanishes.

---

## 6. Waitlist and pilot backend (approved)

**Decision:** reuse `Lead` and `POST /public/leads`. Add `kind: 'clinic' | 'patient'` plus
optional `city` and `clinicName`. Keep the honeypot. Add rate limiting.

> **Revised after review.** I described this as "one field… notifications work on day one".
> That was wrong. It is four edits, because `submitLead` is not as generic as it looks.

| # | Edit | Why it is required |
|---|---|---|
| 1 | `kind`, `city`, `clinicName` on `Lead` and in `submitLead` | the decision |
| 2 | Make `clinic` conditional | `service.ts:136` requires `clinic` unconditionally (2–120 chars). The waitlist collects name + mobile only, so today it would 400 with "the clinic or doctor's name" shown to a patient |
| 3 | Branch the SNS subject | it is `` `Qlinik: ${lead.clinic} asked for a call` ``, which becomes "Qlinik: undefined asked for a call" for a patient |
| 4 | Move the honeypot check **before** validation | `service.ts:144` runs it after. A bot that trips the honeypot *and* sends a bad phone gets a 400 instead of the silent OK, which tells it which field validates. Pre-existing, cheap to fix while we are here |

**Rate limiting:** the endpoint moves from a quiet clinic page to a prerendered public
landing page with two forms. Per-IP throttle at the API Gateway route, plus a minimum
submit interval client-side. Rate limiting is a new contract line (G6).

**Ordering constraint:** these forms collect mobile numbers, so the privacy page must ship
in the same release, not after it. Collecting PII behind a dead privacy link is a real
exposure, not a tidiness problem.

---

## 7. Success criteria

1. Throttled Lighthouse mobile (Slow 4G, 4× CPU): **LCP < 2.0s, CLS < 0.05**, Performance,
   Accessibility, Best Practices and SEO all ≥ 95.
2. Raw HTML of `/` contains the `h1` and hero copy with JavaScript disabled.
3. Zero runtime requests to `fonts.googleapis.com` or `fonts.gstatic.com`.
4. Every item in `quality-contract.md` passes with evidence.
5. No demo clinic appears on `/`.
6. `title` and `og:title` identical; `og:image` is 1200×630; `twitter:card` is
   `summary_large_image`.
7. vitest passes for waitlist and pilot validation.
8. Keyboard-only walkthrough of `/` reaches every control with a visible focus ring.

---

## 8. Left to the builder

- Exact type scale and spacing values, derived from the brand kit in Phase C step 1.
- Section order below the fold may shift if the critique at each slice demands it.
- Screenshot framing for the "how it works" steps.
- Whether the logo reveal is CSS 3D or Lottie — decided after a timing spike; CSS first.

## 9. Decisions taken (2026-12-13)

1. **Waitlist backend:** reuse `Lead` / `/public/leads` with `kind`, optional `city` and
   `clinicName`. Honeypot kept, rate limiting added. See §6.
2. **Clinic pilot CTA:** form **and** WhatsApp, via a `wa.me` link prefilled with
   "Hi, I run [clinic] in Srinagar and want to try Qlinik."
3. **Positioning:** alert-led. Lead on "we tell you when to leave" plus the front-desk
   benefit. **Never name a competitor on the site.** SEO stays off the head terms they hold.
4. **Privacy page:** real text, drafted in `privacy-policy-draft.md`, flagged in the PR for
   review. No certification or compliance claims.
5. **Slice 3:** local proof first; live routing untouched before Phase E.
6. **Cross-model review:** skipped by instruction.

## 10. Still blocked — placeholders, not values

These arrived as literal placeholders and are **not** usable. Nothing invents them.

| Needed | Received | Blocks |
|---|---|---|
| WhatsApp number | `[+91 XXXXX XXXXX]` | the `wa.me` link, slice 6 |
| Instagram URL | `[URL]` | built-in-public, slice 8 |
| Facebook URL | `[URL]` | built-in-public, slice 8 |

Until they arrive, the pilot CTA ships as the form alone and the built-in-public section
ships with no outbound link rather than a broken one.

Two smaller confirmations for the privacy page: the registered legal entity name, if there
is one, and whether 30 days is the deletion turnaround you want to commit to.

## 11. Open question created by the review

**Patient-token data has no expiry.** `expiresAt` is set on WebSocket connection records
only (`repo/dynamo.ts:407`); tokens, sessions, phone locks and leads persist indefinitely.
The privacy page therefore has to say "kept until you ask us to delete it". Recommended: a
90-day TTL on token, session and phone-lock records, which is a backend change outside this
brief. Your call, tracked here so it is not lost.
