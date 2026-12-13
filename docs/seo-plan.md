# SEO, local and AI-search plan — qlinik.in

Phase B output. Covers `seo-plan`, `seo-local`, `seo-geo` and the home-page content brief.

**No measured keyword data.** No Search Console, Ahrefs, DataForSEO or Keyword Planner is
connected, so this file contains **no search volumes, no difficulty scores and no rank
claims**. Everything below is reasoning from the product, the language competitors use, and
one web search. Validate it with Search Console once the page has impressions.

---

## 1. The competitive position

One search for how people look for this in Kashmir returned live competitors:

- **ShifaLink** — "Kashmir's Smart Healthcare & Live OPD Queue… check live OPD token status
  before leaving home."
- **BookMyDoc** — "run a token queue… Made in Srinagar, for Kashmir."
- **J&K ABDM** (government) — QR-scanned OPD tickets, token valid 12 hours.
- **QureUp, BookMyCure, Queue Token** — national token/queue products.

I could not open shifalink.in (proxy error); this rests on search snippets.

**What that means for targeting.** Head terms like "live OPD queue Kashmir" are contested by
an incumbent and a government scheme. A pre-launch site with two pages and no backlinks will
not take them soon, and chasing them produces a page that sounds like everyone else.

**Targeting principle:** win the *specific* phrasings around the differentiator — being told
when to leave home — and around individual clinics, which competitors cannot own because the
clinics are ours to list.

---

## 2. Target themes

No numbers, because none are measured. Priority is my judgement of fit × winnability.

| Theme | Example phrasing | Intent | Page | Priority | Why |
|---|---|---|---|---|---|
| Clinic token booking, Srinagar | clinic token booking Srinagar | transactional | `/` | 1 | Closest to the product; local modifier narrows the field |
| Doctor queue / waiting time, Srinagar | how long is the wait at … Srinagar | informational | `/` problem + FAQ | 1 | The question people actually ask; nobody answers it well |
| Named doctor + locality | `<doctor name>` Srinagar appointment | navigational | `/c/<slug>` | 1 | **Highest value and uncontested** — only we have these pages. Blocked until real clinics replace demo data |
| Queue system for clinics | queue management system for clinics India | commercial | `/clinics` (B2B) | 2 | Clinic-owner side; national competitors rank here |
| Token app, no app install | book doctor token without app | informational | FAQ | 2 | Matches a real objection and a real differentiator |
| Leave-home alert | get alert before doctor appointment turn | informational | `/` how it works | 3 | Thin demand, but it is the differentiator and worth owning |

**Deliberately not targeted:** "live OPD queue Kashmir" and close variants, while ShifaLink
and the ABDM scheme hold them. Revisit after the clinic pages are real and indexed.

---

## 3. Local signals (Srinagar)

The product is geographically bound, and nothing currently says so outside one meta
description.

1. **Name the place in content, not just metadata.** "Srinagar" belongs in an `h2` and in
   body copy, and localities (Lal Chowk, Rajbagh, Nishat, Karan Nagar) belong on clinic
   pages once those are real.
2. **Google Business Profile** — not created. For a software company with no walk-in
   premises this is optional and arguably inappropriate; a GBP with no visitable address
   risks suspension. **Recommendation: skip GBP for Qlinik itself.** Help each clinic keep
   its own GBP accurate instead — that is where patients search.
3. **NAP consistency** — one canonical form everywhere: Qlinik · Srinagar, Kashmir ·
   hello@qlinik.in. No invented street address or phone number.
4. **`MedicalBusiness` schema: do not use it for Qlinik.** Qlinik is software, not a medical
   practice; claiming otherwise is a false signal. Use `Organization` + `WebSite` for the
   brand, and `MedicalClinic` on individual clinic pages **only when the clinic is real and
   its address and hours are verified**.
5. **`areaServed: Srinagar`** on the Organization object is accurate and worth keeping.

---

## 4. Entity clarity for AI search (GEO)

Goal: an assistant asked "what is Qlinik?" should answer correctly without hedging.

1. **A single, literal definition sentence** near the top of `/`, repeated in `llms.txt` and
   in the Organization `description`: *"Qlinik is a digital token and live-queue service for
   clinics in Srinagar, Kashmir. Patients book a clinic token from their phone, follow the
   queue live, and get an alert when it is time to leave home."*
2. **Disambiguate the name.** "Qlinik" is one letter from "clinic" and from competitor
   "ShifaLink"-adjacent terms, and the domain spelling (`qlinik.in`) differs from the likely
   search spelling "qlinic". Decide the canonical spelling and keep it identical across the
   site, `llms.txt`, schema and social profiles. Consider registering the other spelling to
   redirect.
3. **Answer the FAQ questions in full sentences** that stand alone when quoted. Assistants
   cite passages, not pages.
4. **Keep the content in raw HTML.** Prerendering `/` is as much a GEO fix as a performance
   one: several AI fetchers do not run JavaScript, and today they see an empty page.
5. **`llms.txt`** already exists and must be updated to the new structure and definition.
6. **No assistant-visibility baseline was run**, so there is no "before" for AI citation.

---

## 5. Home page content brief

**Primary intent served:** a patient in Srinagar who is tired of waiting, deciding in five
seconds whether this helps them.
**Secondary:** a clinic owner judging whether to take a call.

| Section | Words | Must contain | Must not contain |
|---|---|---|---|
| Hero | 25–40 | "Wait at home, not on the clinic bench"; token, queue, alert; "Srinagar" | a search box, a badge row, any count |
| Problem | 60–90 | the bench, not knowing, the day lost | any statistic or percentage |
| How it works | 90–120 | three steps, real UI, the leave-home alert | "seamless", "AI-powered", "revolutionise" |
| For clinics | 70–100 | one screen, walk-ins, no-shows, waiting-room screen | invented time savings |
| Built in public | 40–60 | daily build videos, Srinagar, in the open | follower counts |
| FAQ | 150–220 | cost, app, missed turn, which clinics, data, language | promises about unset pricing |
| Final CTA | 20–30 | waitlist, clinic contact | urgency theatre ("limited spots") |

**Total target:** 500–700 words of real copy — enough to clear the `thin-content` finding
without padding.

**Tone:** warm, plain, local, confident. Short sentences. Write "you". No jargon.

**The definition sentence appears once, verbatim**, in the hero area or immediately under
it, so it can be quoted.

---

## 6. Measurement

- Re-run `drift_compare.py` against the Phase A baseline at the end of Phase D.
- Re-run Lighthouse fast **and** throttled; report both.
- Re-run `page_checks.py` on the live URL and confirm `missing-h1` and `thin-content` are
  gone from the raw HTML.
- Re-run `agentic_check.py`; the `server-rendered` P0 check must flip from fail to pass.
- After launch, connect Search Console and replace every judgement in section 2 with
  measured data.
