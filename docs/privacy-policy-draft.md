# Privacy policy — draft for review

**This is a draft. Read it before it ships.** It is written from what the code actually
does, checked against `services/api/src/service.ts`, `repo/dynamo.ts`, `notify.ts` and
`infra/`. It claims no certification, no compliance programme and no audit, because we have
none.

Two things to confirm before publishing:

1. **Legal entity.** The page says "Qlinik" throughout. If there is a registered company
   name, it belongs here and in the deletion contact.
2. **Deletion turnaround.** I have written "within 30 days". Change it if you want to
   promise something else; do not promise faster than you can do by hand.

---

## Privacy

**Last updated: 13 December 2026**

Qlinik is a token and queue service for clinics in Srinagar. This page says what we collect,
why, where it is kept, and how to have it deleted. It is short because we collect little.

### What we collect, and why

**If you book a token**

- Your **name**, so the clinic can call you.
- Your **mobile number**, because it is how you sign in and how we send your turn alert.
- Your **token number and visit date**, so the queue works.
- If you turn on alerts, a **browser push subscription** — an anonymous address your browser
  gives us so a notification can reach it. You can switch it off in your browser at any time.

**If you ask for early access or a clinic pilot**

- Your **name**, **mobile number**, and the **clinic or city** you tell us, so we can contact
  you about it. Anything you type in the notes field is kept with it.

We do not collect your email address to use the service, we do not ask for a date of birth,
and we do not use advertising or analytics trackers on this site.

### What we do not collect

**We do not store medical records.** No diagnosis, no prescription, no symptoms, no history.
Qlinik holds your place in a line; it is not a health record.

The prescription sheet a clinic can print from Qlinik is a blank form. The age typed on it is
used to print that page and is never saved.

### Who can see what

- **Waiting-room screens and any public queue view show token numbers only** — no names, no
  numbers.
- **Clinic staff** signed in to their own clinic see the names and the last four digits of
  the mobile number for that clinic's queue, and nothing from any other clinic.
- **We** can see what is in the database when we are fixing a problem.

### Where it is kept

Your data is stored in Amazon Web Services in the **Mumbai region (ap-south-1), in India**,
in an encrypted database.

Two other companies are involved, and both receive something:

- **Google (Firebase)** verifies your mobile number by sending the one-time code. Your mobile
  number is passed to Google for that, and Google processes it on its own servers under its
  own privacy policy.
- **Amazon Web Services** hosts everything else, including the email we send ourselves when
  you ask for early access.

Turn alerts are delivered through your browser maker's push service (Google, Apple, Mozilla
or Microsoft, depending on your browser). The alert text contains your token number and the
clinic name.

### We do not sell or share your data

We do not sell your data. We do not share it with advertisers, data brokers or insurers. We
do not share it with other clinics. The only sharing is with the clinic you booked at, and
with the two providers above that make the service run.

If a court or a lawful government request compels disclosure, we have to comply.

### How long we keep it

Your token, including your name and mobile number, is kept until you ask us to delete it.
Early-access and pilot enquiries are kept until you ask us to delete them, or until we stop
operating.

> **Flagged for you — this sentence describes a problem, not a policy.** I checked the code:
> a time-to-live is set on WebSocket connection records only
> (`services/api/src/repo/dynamo.ts:407`). Tokens, daily sessions, the one-token-per-phone
> locks and leads have **no expiry at all**, so a patient's name and mobile number stay in
> the table forever unless someone deletes them by hand. I will not write "we keep it for a
> short period" when the code keeps it indefinitely.
>
> **Recommendation:** add `expiresAt` to token, session and phone-lock records — 90 days is
> a reasonable default and lets a clinic review its own quarter — then this section can
> honestly say "90 days". That is a backend change outside the website scope, so it is a
> separate decision for you. Until it is made, the sentence above stands as written, because
> it is true.

### Deleting your data

Email **hello@qlinik.in** from the number or with the details you gave us, and say what you
want removed. We will delete it within 30 days and reply to confirm. You do not have to give
a reason.

You can also ask us what we hold about you, and we will tell you.

### Children

Qlinik is for the adult booking the appointment. A parent or guardian books on a child's
behalf, and the name on the token may be the child's. We do not knowingly collect anything
else about a child.

### Security

Data is encrypted in storage and in transit. Clinic staff accounts are protected by a
password, and patient sign-in is by one-time code to your mobile number.

We make no certification or compliance claim. We are a small pre-launch team, and we would
rather tell you that than imply an audit we have not had.

### Changes

If this page changes we will update the date at the top. If a change is significant we will
say so on the site.

### Contact

**hello@qlinik.in** · Qlinik, Srinagar, Kashmir
