/** Privacy page with the reviewed policy text. */
export function Privacy() {
  return (
    <main id="main" className="lp-main lp-prose">
      <h1>Privacy</h1>
      <p className="lp-updated">Last updated: 13 December 2026</p>

      <p>
        Qlinik is a token and queue service for clinics in Srinagar. This page says what we
        collect, why, where it is kept, and how to have it deleted. It is short because we
        collect little.
      </p>

      <h2>What we collect, and why</h2>

      <h3>If you book a token</h3>
      <ul>
        <li>Your <strong>name</strong>, so the clinic can call you.</li>
        <li>
          Your <strong>mobile number</strong>, because it is how you sign in and how we send
          your turn alert.
        </li>
        <li>Your <strong>token number and visit date</strong>, so the queue works.</li>
        <li>
          If you turn on alerts, a <strong>browser push subscription</strong> — an anonymous
          address your browser gives us so a notification can reach it. You can switch it off
          in your browser at any time.
        </li>
      </ul>

      <h3>If you ask for early access or a clinic pilot</h3>
      <ul>
        <li>
          Your <strong>name</strong>, <strong>mobile number</strong>, and the{' '}
          <strong>clinic or city</strong> you tell us, so we can contact you about it.
          Anything you type in the notes field is kept with it.
        </li>
      </ul>

      <p>
        We do not collect your email address to use the service, we do not ask for a date of
        birth, and we do not use advertising or analytics trackers on this site.
      </p>

      <h2>What we do not collect</h2>
      <p>
        <strong>We do not store medical records.</strong> No diagnosis, no prescription, no
        symptoms, no history. Qlinik holds your place in a line; it is not a health record.
      </p>
      <p>
        The prescription sheet a clinic can print from Qlinik is a blank form. The age typed
        on it is used to print that page and is never saved.
      </p>

      <h2>Who can see what</h2>
      <ul>
        <li>
          <strong>Waiting-room screens and any public queue view show token numbers only</strong>{' '}
          — no names, no mobile numbers.
        </li>
        <li>
          <strong>Clinic staff</strong> signed in to their own clinic see the names and the
          last four digits of the mobile number for that clinic's queue, and nothing from any
          other clinic.
        </li>
        <li>
          <strong>We</strong> can see what is in the database when we are fixing a problem.
        </li>
      </ul>

      <h2>Where it is kept</h2>
      <p>
        Your data is stored in Amazon Web Services in the <strong>Mumbai region (ap-south-1),
        in India</strong>, in an encrypted database.
      </p>
      <p>Two other companies are involved, and both receive something:</p>
      <ul>
        <li>
          <strong>Google (Firebase)</strong> verifies your mobile number by sending the
          one-time code. Your mobile number is passed to Google for that, and Google processes
          it on its own servers under its own privacy policy.
        </li>
        <li>
          <strong>Amazon Web Services</strong> hosts everything else, including the email we
          send ourselves when you ask for early access.
        </li>
      </ul>
      <p>
        Turn alerts are delivered through your browser maker's push service (Google, Apple,
        Mozilla or Microsoft, depending on your browser). The alert text contains your token
        number and the clinic name.
      </p>

      <h2>We do not sell or share your data</h2>
      <p>
        We do not sell your data. We do not share it with advertisers, data brokers or
        insurers. We do not share it with other clinics. The only sharing is with the clinic
        you booked at, and with the two providers above that make the service run.
      </p>
      <p>If a court or a lawful government request compels disclosure, we have to comply.</p>

      <h2>How long we keep it</h2>
      <p>
        Your token, including your name and mobile number, is kept until you ask us to delete
        it. Early-access and pilot enquiries are kept until you ask us to delete them, or
        until we stop operating.
      </p>

      <h2>Deleting your data</h2>
      <p>
        Email <a href="mailto:hello@qlinik.in">hello@qlinik.in</a> from the number or with
        the details you gave us, and say what you want removed. We will delete it within 30
        days and reply to confirm. You do not have to give a reason.
      </p>
      <p>You can also ask us what we hold about you, and we will tell you.</p>

      <h2>Children</h2>
      <p>
        Qlinik is for the adult booking the appointment. A parent or guardian books on a
        child's behalf, and the name on the token may be the child's. We do not knowingly
        collect anything else about a child.
      </p>

      <h2>Security</h2>
      <p>
        Data is encrypted in storage and in transit. Clinic staff accounts are protected by a
        password, and patient sign-in is by one-time code to your mobile number.
      </p>
      <p>
        We make no certification or compliance claim. We are a small pre-launch team, and we
        would rather tell you that than imply an audit we have not had.
      </p>

      <h2>Changes</h2>
      <p>
        If this page changes we will update the date at the top. If a change is significant
        we will say so on the site.
      </p>

      <h2>Contact</h2>
      <p>
        <a href="mailto:hello@qlinik.in">hello@qlinik.in</a> · Qlinik, Srinagar, Kashmir
      </p>

      <p className="lp-back">
        <a href="/">Back to Qlinik</a>
      </p>
    </main>
  );
}
