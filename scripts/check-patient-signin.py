"""Asserts a patient can book a token with phone OTP, the only sign-in the app offers.

    npm run dev:api &
    (cd apps/web && npx vite --port 5173) &
    python3 scripts/check-patient-signin.py

Uses dr-sameer-wani: its booking window is 00:00-23:59, so it is open whenever you run
this. A morning-only clinic correctly disables the button outside its hours.
"""

import sys
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
fails = []

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("pageerror", lambda e: fails.append(f"page error: {e}"))
    try:
        pg.goto(f"{BASE}/c/dr-sameer-wani", wait_until="networkidle")
        pg.wait_for_timeout(1200)

        body = pg.inner_text("body")
        for needle in ["Patient name", "Mobile number"]:
            if needle not in body:
                fails.append(f"missing from the booking form: {needle!r}")
        # Phone is the whole sign-in: nothing else should be offered.
        for absent in ["Continue with Google", "Use email instead", "Password"]:
            if absent in body:
                fails.append(f"unexpected sign-in option on the form: {absent!r}")

        pg.fill("#name", "Test Patient")
        pg.fill("#phone", "9876543210")
        pg.get_by_role("button", name="Send OTP").click(timeout=8000)
        pg.wait_for_timeout(900)
        if "Enter the 6-digit code" not in pg.inner_text("body"):
            fails.append("phone path did not reach the OTP step")
        else:
            pg.fill("#otp", "123456")
            pg.get_by_role("button", name="Verify and get token").click()
            pg.wait_for_timeout(1500)
            if "Your token" not in pg.inner_text("body"):
                fails.append(f"OTP verify produced no token; body: {pg.inner_text('body')[:200]!r}")
    except Exception as e:
        fails.append(f"{type(e).__name__}: {str(e)[:160]}")
    finally:
        b.close()

print()
if fails:
    print("FAIL")
    for f in fails:
        print(" -", f)
    sys.exit(1)
print("PASS: phone OTP is the only sign-in offered, and it books a token")
