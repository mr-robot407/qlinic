"""Asserts the patient sign-in form offers Google and email, keeps Enter out of the OTP
form, and still books a token by phone. Needs playwright, the dev API and the dev web
server:

    npm run dev:api &
    (cd apps/web && npx vite --port 5173) &
    python3 scripts/check-patient-signin.py

Uses dr-sameer-wani: its booking window is 00:00-23:59, so it is open whenever you run
this. A morning-only clinic correctly disables the button outside its hours.
"""

import sys
from playwright.sync_api import sync_playwright

fails = []
def report():
    print()
    if fails:
        print("FAIL"); [print(" -", f) for f in fails]; sys.exit(1)
    print("PASS: Google + email options render, Enter is contained, and the phone/OTP booking path still works")

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page()
    pg.on("pageerror", lambda e: fails.append(f"page error: {e}"))
    pg.goto("http://localhost:5173/c/dr-sameer-wani", wait_until="networkidle")
    pg.wait_for_timeout(1200)

    body = pg.inner_text("body")
    for needle in ["Continue with Google", "Use email instead", "Mobile number", "Patient name"]:
        if needle not in body:
            fails.append(f"missing on first render: {needle!r}")

    # email mode reveals the two fields
    pg.get_by_role("button", name="Use email instead").click()
    pg.wait_for_timeout(300)
    for sel in ["#email", "#password"]:
        if pg.locator(sel).count() != 1:
            fails.append(f"email mode did not render {sel}")
    if pg.locator("button", has_text="Create an account instead").count() == 0:
        fails.append("missing create-account toggle")

    # Enter inside the email field must not submit the outer OTP form
    pg.fill("#email", "someone@example.com")
    pg.fill("#password", "hunter2hunter2")
    pg.press("#password", "Enter")
    pg.wait_for_timeout(600)
    after = pg.inner_text("body")
    if "Enter the 6-digit code" in after:
        fails.append("Enter in the password field started the OTP flow")
    if "real Firebase project" not in after:
        fails.append(f"expected the dev-mode email error; got: {after[-220:]!r}")

    # the original phone + OTP path still books a token in dev mode
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(800)
    pg.fill("#name", "Test Patient")
    pg.fill("#phone", "9876543210")
    try:
        pg.get_by_role("button", name="Send OTP").click(timeout=8000)
    except Exception as e:
        fails.append(f"Send OTP not clickable: {str(e)[:120]}")
    pg.wait_for_timeout(900)
    if "Enter the 6-digit code" not in pg.inner_text("body"):
        fails.append("phone path did not reach the OTP step")
    else:
        pg.fill("#otp", "123456")
        pg.get_by_role("button", name="Verify and get token").click()
        pg.wait_for_timeout(1500)
        if "Your token" not in pg.inner_text("body"):
            fails.append(f"OTP verify did not produce a token; body: {pg.inner_text('body')[:220]!r}")
    try:
        pass
    finally:
        b.close()

report()
