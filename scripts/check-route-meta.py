"""Asserts RouteMeta gives every route its own canonical and keeps staff/unknown
routes noindex. Needs playwright in the environment:

    npm run build --workspace apps/web
    (cd apps/web && npx vite preview --port 4317) &
    python3 scripts/check-route-meta.py

Not wired into `npm test`: the web workspace has no test runner yet, and adding one
for this is more machinery than the check is worth.
"""

import sys
from playwright.sync_api import sync_playwright

ROUTES = ["/", "/clinics", "/c/dr-example", "/console", "/tv/demo-clinic", "/no-such-page"]
BASE = "http://localhost:4317"
# /c/demo-* is seeded demo data and RouteMeta marks it noindex on purpose, so the indexable
# example must be a non-demo slug.
EXPECT_INDEXABLE = {"/", "/clinics", "/c/dr-example"}

fails = []
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    for r in ROUTES:
        pg.goto(BASE + r, wait_until="networkidle")
        can = pg.eval_on_selector("link[rel=canonical]", "e => e.href")
        rob = pg.evaluate("document.querySelector('meta[name=robots]')?.content ?? null")
        desc = pg.evaluate("document.querySelector('meta[name=description]').content")
        ogt = pg.evaluate("document.querySelector('meta[property=\"og:title\"]').content")
        print(f"{r:18} canonical={can}")
        print(f"{'':18} robots={rob} | title={pg.title()[:42]!r}")
        print(f"{'':18} desc={desc[:62]!r}")
        print(f"{'':18} og:title={ogt[:42]!r}")
        want = BASE + ("/" if r == "/" else r)
        if can != want:
            fails.append(f"{r}: canonical {can} != {want}")
        if r in EXPECT_INDEXABLE and rob not in (None, "index, follow"):
            fails.append(f"{r}: expected indexable, got robots={rob}")
        if r not in EXPECT_INDEXABLE and rob != "noindex, follow":
            fails.append(f"{r}: expected noindex, got robots={rob}")
    b.close()

print()
if fails:
    print("FAIL"); [print(" -", f) for f in fails]; sys.exit(1)
print("PASS: every route has its own canonical; staff and unknown routes are noindex")
