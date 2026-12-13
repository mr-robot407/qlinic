# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `README.md` first: it covers local dev, commands, the queue rules and the AWS
architecture. This file records only what the README does not, and what is easy to get
wrong.

## Commands

```bash
npm run dev:api                      # in-memory API, :8787, demo clinics
npm run dev:web                      # web app, :5173
npm test                             # API tests (vitest)
npm run typecheck                    # both workspaces
npm run build --workspace apps/web   # vite build to apps/web/dist

cd services/api && npx vitest run test/service.test.ts   # one test file
cd services/api && npx vitest run -t 'no-show'           # one test by name
```

Browser checks (need playwright, the dev API and the dev web server running):

```bash
python3 scripts/check-route-meta.py        # per-route canonical + noindex
python3 scripts/check-patient-signin.py    # phone OTP books a token
```

**Use port 5173 for any local build you point at the deployed API.** The API's CORS
allowlist contains `http://localhost:5173` and nothing else on localhost, so a preview on
another port fails with an opaque "Can't reach Qlinik".

## Hosting: what actually serves qlinik.in

The README's diagram says S3 + CloudFront. That stack exists in `infra/web.tf` and is
**not** what serves the site. Production is **AWS Amplify Hosting**, app `d1lv7k0b4k7hhu`
in `ap-south-1`. The Terraform CloudFront distribution is created but unused.

Consequences:

- **Deploy = `git push origin main`.** Amplify auto-builds the branch. `scripts/deploy.sh`
  targets the unused CloudFront stack; do not run it expecting the live site to change.
- **Build config comes from `amplify.yml`** in the repo. The app also stores a stale
  buildSpec in the console that cannot be cleared via the API (min length 1).
- **Custom response headers live in `customHttp.yml`**, not `amplify.yml`. Amplify silently
  ignores a `customHeaders` block in `amplify.yml`; AWS documents `customHttp.yml` as the
  supported location.
- **The SPA rewrite rule shadows static files by extension.** Its regex excludes a fixed
  list (css, js, png, txt, xml, json, webmanifest…) from rewriting. A new static file with
  an extension missing from that list is served `index.html` instead. Add the extension to
  the rule on the Amplify app when adding such a file.
- **Unknown paths return 200, not 404.** Amplify's `404` rule status redirects rather than
  serving a 404 body, which is worse, so the catch-all stays at 200 and
  `apps/web/src/components/RouteMeta.tsx` marks unknown paths `noindex` instead.

## Terraform

- **State is a local file** (`infra/terraform.tfstate`, gitignored) and holds the VAPID
  private key. There is no remote backend; the S3 backend in `versions.tf` is commented
  out. Lose the file and Terraform forgets it owns the stack.
- **`domain = ""` is deliberate.** Setting it makes Terraform manage Route 53 for
  `qlinik.in` — it would create a second hosted zone and its own apex A record, conflicting
  with Amplify and with the live mail records in zone `Z07745012B130PTYRQBC7` (GoDaddy
  Professional Email MX/SPF/DKIM/DMARC, plus Google Search Console verification). Import the
  existing zone before ever enabling it.
- `public_web_url` tells the API where the site really is (Amplify), so QR posters and push
  deep links do not point at the unused CloudFront domain.
- `ops_email` subscribes an address to the leads SNS topic. Empty disables the notification;
  the lead is still stored.

## Auth

Two identity systems, deliberately:

- **Patients: Firebase Phone Auth**, project `qliniik`. `ProdAuth.patient()` rejects any
  token whose `phone_number` claim is missing or not E.164 — the queue is keyed by phone, so
  no other Firebase provider can stand in for it. Phone sign-in and authorized domains are
  console-only; the CLI only ever *enables* providers and silently ignores `phone`.
- **Staff: Cognito** pool, email + password. The ID token must carry `custom:clinicId`;
  `staffAuth` rejects any sign-in challenge, so passwords must be set `Permanent: true`.
  Create staff with `services/api/scripts/create-clinic.ts`, never by hand.

A staff token scopes to exactly one clinic. There is no super-admin role.

## Demo data

`services/api/scripts/seed-demo.ts` writes invented clinics. Keep the three guards: the
`Demo ·` label in `area` (the directory renders it), the `demo-` slug prefix, and the
matching `noindex` rule in `RouteMeta.tsx`. Never seed invented doctors without them — the
site is public and indexable, and a fabricated practice must not read as real. Demo rows
also carry no address or phone, because a plausible one could belong to a real clinic.

## Brand

`brand/kit/` holds the logo system: navy `#1B2B4B`, saffron `#F5A524`, deep saffron
`#C27A00` on light, mist `#EEF1F6`. Sora for display, Inter for body, self-hosted. The
symbol is outlined SVG — never redraw, recolour the people, stretch or rotate it.
