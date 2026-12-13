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

**Chosen: Vite multi-page build.**

- `index.html` → the marketing page. Authored in React/TSX, rendered to **static HTML at
  build time** with `react-dom/server`, shipping **no React at runtime**. Three small vanilla
  islands: mobile nav toggle, FAQ disclosure, waitlist form.
- `app.html` → the existing SPA, unchanged, for `/clinics`, `/c/<slug>`, `/console`,
  `/tv/<slug>`.
- Amplify rewrites: app routes → `/app.html` (200); `/` serves the static landing.

*Rejected:* prerendering the SPA per-route (vite-prerender-plugin or Vike). The current
catch-all rewrite serves `index.html` for every unknown path, so a single prerendered
`index.html` would flash marketing markup on `/c/<slug>` before React replaced it, and
per-route rewrites would have to be hand-maintained on the Amplify app. Splitting the entry
points removes the conflict instead of managing it.

*Trade:* two entry points to keep in step, and shared components must stay framework-pure.
In exchange, the landing page's JavaScript budget drops from ~200 KB to a few KB, which is
what actually buys the LCP target.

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

## 6. Waitlist and pilot backend (needs your nod)

Patients joining a waitlist and clinics requesting a pilot are the same shape as the existing
lead: they already store to DynamoDB and email `hello@qlinik.in` over SNS.

**Proposed:** extend `Lead` with `kind: 'clinic' | 'patient'`, make `clinic` required only
when `kind === 'clinic'`, and reuse `POST /public/leads`, its honeypot, validation and SNS
notification. One field, no new endpoint, no new table, notifications work on day one.

*Alternative:* a separate `POST /public/waitlist`. Cleaner separation, duplicates validation
and notification for no benefit I can see.

This is a backend change, so I am not assuming it. Say which.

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

## 9. Open, needs you

1. Waitlist backend: the `kind` field, or a separate endpoint (§6).
2. Clinic pilot CTA: form only, or form + WhatsApp? If WhatsApp, the number.
3. Instagram and Facebook URLs for "built in public".
4. Privacy page: text, or a placeholder page for now.
5. Positioning: differentiate on the leave-home alert (my recommendation), or compete
   head-on with ShifaLink's live-queue framing (§2).
