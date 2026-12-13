/**
 * Privacy page. Slice 8 replaces this body with the reviewed text from
 * docs/privacy-policy-draft.md. It exists now only so slice 3 can prove that /privacy
 * resolves to the static entry rather than to the app.
 */
export function Privacy() {
  return (
    <main id="main" className="lp-main">
      <h1>Privacy</h1>
      <p>TODO (slice 8): the reviewed text from docs/privacy-policy-draft.md.</p>
      <p>
        <a href="/">Back to Qlinik</a>
      </p>
    </main>
  );
}
