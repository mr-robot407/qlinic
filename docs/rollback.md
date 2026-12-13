# Rollback — website uplift

Two independent things can be rolled back, and they roll back separately. **Restore the
Amplify rules first**: they are the only change that can break app routes, and the rule
list is live config, not code.

---

## 1. Amplify rewrite rules

### Before-state

`docs/amplify-rules-live.json`, pulled from the live app on 2026-12-13. One rule:

```json
[
  {
    "source": "</^[^.]+$|\\.(?!(css|gif|ico|jpg|jpeg|js|png|txt|xml|svg|webp|woff|woff2|ttf|map|json|webmanifest|glb)$)([^.]+$)/>",
    "target": "/index.html",
    "status": "200"
  }
]
```

### Restore it

```bash
aws amplify update-app --app-id d1lv7k0b4k7hhu --region ap-south-1 \
  --custom-rules file://docs/amplify-rules-live.json
```

Verify, expecting the app shell for every path and the old SPA landing at `/`:

```bash
for p in / /privacy /clinics /c/demo-imran-qureshi /console /no-such-page; do
  printf '%-28s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "https://qlinik.in$p"
done
```

### What changes between the two lists

| | Live (before) | Planned (after) |
|---|---|---|
| Rules | 1 | 3 |
| `/` | catch-all → `index.html` (SPA landing) | → `home.html` (static) |
| `/privacy`, `/privacy/` | catch-all → `index.html` → 404 in-app | → `privacy.html` (static) |
| Extension whitelist | no `avif` | `avif` added |
| Everything else | → `index.html` | unchanged |

**Order matters.** The two new rules must sit at indexes 0 and 1, above the catch-all. The
Amplify console appends new rules to the end, where they would be unreachable and `/` would
keep serving the SPA. Always send the whole list with `--custom-rules`, never add rules in
the console one at a time.

### If only the rules are wrong

Restoring the one-rule list is sufficient and instant. The new code is harmless without the
rules: `home.html` and `privacy.html` simply sit unreferenced in the bucket, and `/` serves
the SPA landing as it does today.

---

## 2. Code

The branch is `website-uplift`, never pushed. `main` is untouched throughout.

| To undo | Command |
|---|---|
| Everything | nothing to do — `main` has none of it |
| A single slice, after merge | `git revert <slice commit>` |
| The entry split only | `git revert` the slice 3 commit; the SPA keeps `index.html` either way |

Slice commits, newest last:

```
e3769ee  Slice 0: delete dead 3D code, wire vitest
d2b3a28  Slice 1: design tokens and self-hosted Sora/Inter
a5c12b0  Slice 2: Q-token brand surfaces, merged manifest, share card
<slice 3> Slice 3: split the marketing entry from the app
```

---

## 3. Deploy order (so no window breaks app routes)

1. Merge and push code. `home.html` and `privacy.html` are built but unreferenced; `/` still
   serves the SPA landing. **Nothing changes for users.**
2. Check `https://qlinik.in/home.html` and `https://qlinik.in/privacy.html` render.
3. Apply the full three-rule list with `--custom-rules`.
4. Re-run the verification loop above.

Each step is independently reversible, and no step can break an app route: if the rules go
wrong, the damage is confined to `/` and `/privacy`.

## 4. Service worker

`apps/web/public/sw.js` uses **no Cache Storage** and never calls `respondWith` — its
`fetch` listener is an empty pass-through. Verified in the browser during the slice 3 gate:
`caches.keys()` returns `[]` with the worker active.

So the old service worker cannot serve a stale `index.html` for `/` after the split. There
is no cache name to bump. If caching is ever added, this section must be rewritten and the
rollout needs a cache-busting step.
