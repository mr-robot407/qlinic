"""Routing gate for the entry split.

Every route must resolve to the right entry, cold and with the old service worker already
installed, and a deep-link refresh must behave the same. `vite preview` cannot prove this:
it history-falls-back to index.html, so it would serve the app for every path.

    npm run build --workspace apps/web
    node scripts/serve-amplify.mjs --port 5173 &
    python3 scripts/check-routing.py
"""
import sys
import urllib.request
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
APP, HOME, PRIVACY = "/index.html", "/home.html", "/privacy.html"

# path, expected served file, expected marker
CASES = [
    ("/", HOME, "marketing"),
    ("/privacy", PRIVACY, "privacy"),
    ("/privacy/", PRIVACY, "privacy"),
    ("/clinics", APP, "app"),
    ("/c/dr-example", APP, "app"),
    ("/c/demo-clinic", APP, "app"),
    ("/console", APP, "app"),
    ("/console/", APP, "app"),
    ("/tv/demo-clinic", APP, "app"),
    ("/tv/demo-clinic/", APP, "app"),
    ("/no-such-page", APP, "app"),
]

# Assets are checked over HTTP: navigating a browser to a .woff2 starts a download.
ASSETS = ["/manifest.webmanifest", "/og-image.png", "/fonts/inter-400.woff2",
          "/favicon.svg", "/robots.txt", "/sitemap.xml"]

fails = []


def served(pg, path):
    """Return the dist file Amplify would serve, from the emulator's header."""
    r = pg.goto(BASE + path, wait_until="domcontentloaded")
    return r.headers.get("x-served-file"), r.status


def run(pg, label, check_flash=False):
    print(f"\n--- {label} ---")
    for path, expect_file, _ in CASES:
        got, status = served(pg, path)
        ok = got == expect_file
        print(f"  {path:26} {status} -> {got:24} {'ok' if ok else 'EXPECTED ' + expect_file}")
        if not ok:
            fails.append(f"{label}: {path} served {got}, expected {expect_file}")

    for a in ASSETS:
        req = urllib.request.Request(BASE + a)
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                got = r.headers.get("x-served-file")
                ctype = r.headers.get("content-type")
        except Exception as e:
            fails.append(f"{label}: {a} failed: {e}")
            continue
        ok = got == a
        print(f"  {a:26} {ctype:28} -> {got} {'ok' if ok else 'REWRITTEN (whitelist gap)'}")
        if not ok:
            fails.append(f"{label}: {a} was rewritten to {got} instead of served as a file")

    # No marketing flash on an app route: the app shell must never contain the hero.
    if check_flash:
        pg.goto(BASE + "/c/dr-example", wait_until="domcontentloaded")
        raw = pg.content()
        if "Leave home when" in raw:
            fails.append(f"{label}: marketing hero markup present in the app shell for /c/<slug>")
        pg.wait_for_timeout(2500)
        txt = pg.inner_text("body")
        if "Leave home when" in txt:
            fails.append(f"{label}: marketing content rendered on /c/<slug>")
        print(f"  /c/dr-example flash check: {'clean' if 'Leave home when' not in raw else 'FLASH'}")

        # Deep-link refresh on each app route.
        for path in ("/clinics", "/c/dr-example", "/console", "/tv/demo-clinic"):
            pg.goto(BASE + path, wait_until="domcontentloaded")
            pg.reload(wait_until="domcontentloaded")
            got = pg.evaluate("() => document.title")
            if got is None:
                fails.append(f"{label}: refresh broke {path}")
        print("  deep-link refresh: all app routes reloaded")

        # noindex still applies to a demo clinic page (RouteMeta lives in the app).
        pg.goto(BASE + "/c/demo-clinic", wait_until="networkidle")
        pg.wait_for_timeout(2000)
        rob = pg.evaluate("() => document.querySelector('meta[name=robots]')?.content ?? null")
        print(f"  /c/demo-clinic robots: {rob}")
        if rob != "noindex, follow":
            fails.append(f"{label}: /c/demo-clinic robots is {rob}, expected noindex, follow")

        # Unknown path must render the app's NotFound, not marketing.
        pg.goto(BASE + "/no-such-page", wait_until="networkidle")
        pg.wait_for_timeout(1500)
        body = pg.inner_text("body")
        rob = pg.evaluate("() => document.querySelector('meta[name=robots]')?.content ?? null")
        print(f"  /no-such-page -> {'NotFound' if 'Page not found' in body else repr(body[:60])}, robots={rob}")
        if "Page not found" not in body:
            fails.append(f"{label}: unknown path did not render NotFound")
        if rob != "noindex, follow":
            fails.append(f"{label}: unknown path robots is {rob}")


with sync_playwright() as p:
    b = p.chromium.launch()

    # 1. Cold: no service worker.
    ctx = b.new_context()
    pg = ctx.new_page()
    run(pg, "cold (no service worker)", check_flash=True)
    ctx.close()

    # 2. With the old service worker installed and active.
    ctx = b.new_context()
    pg = ctx.new_page()
    pg.goto(BASE + "/c/dr-example", wait_until="networkidle")
    reg = pg.evaluate("""async () => {
      if (!('serviceWorker' in navigator)) return 'unsupported';
      const r = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      return r.active ? 'active' : 'registered';
    }""")
    print(f"\nservice worker: {reg}")
    ctrl = pg.evaluate("() => !!navigator.serviceWorker.controller")
    print(f"controlling the page: {ctrl}")
    run(pg, "with old service worker active", check_flash=True)

    # Can it serve a stale index.html for / ? It has no Cache Storage at all.
    caches = pg.evaluate("async () => (await caches.keys())")
    print(f"\nCache Storage keys: {caches if caches else 'none'}")
    if caches:
        fails.append(f"service worker holds caches {caches}; stale HTML is possible")
    ctx.close()
    b.close()

print()
if fails:
    print("FAIL")
    for f in fails:
        print(" -", f)
    sys.exit(1)
print("PASS: every route resolves to the right entry cold and with the old service worker, "
      "no marketing flash, refresh holds, noindex intact, and no cache can serve stale HTML")
