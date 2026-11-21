# Qlinik

**Your turn, without the wait.** Patients book a clinic token from their phone, watch the queue live and get an alert when it's time to leave. The receptionist runs the queue from one screen, and a TV in the waiting room shows who's next.

| Screen | URL | Who |
|---|---|---|
| Patient booking + live token | `/c/<clinic-slug>` | Patients (from the QR poster) |
| Clinic console | `/console` | Receptionist / compounder |
| Waiting-room display | `/tv/<clinic-slug>` | TV or tablet in the clinic |
| Landing page | `/` | Everyone |

## Run it locally (no cloud account needed)

```bash
npm install
npm run dev:api     # in-memory API on http://localhost:8787 with a demo clinic
npm run dev:web     # web app on http://localhost:5173
```

- Patient: http://localhost:5173/c/dr-sameer-wani — any 10-digit number, OTP `123456`
- Console: http://localhost:5173/console — any email, password `demo-clinic`
- TV: http://localhost:5173/tv/dr-sameer-wani

Local mode uses an in-memory database (resets on restart) and dev sign-in. Screens refresh by polling every 15 seconds instead of WebSockets.

```bash
npm test            # API tests (queue rules, booking limits, alerts, auth)
npm run typecheck
```

## How it works

```
Patient phone ──┐                        ┌── Lambda: http  ──┐
Console       ──┼── HTTP API (Gateway) ──┤                   ├── DynamoDB (single table)
TV screen     ──┘                        │  Web Push ◄───────┤
      ▲                                  │                   │
      └──────── WebSocket API ◄──────────┴── broadcast ──────┘
                (live updates)              Lambda: ws (connect/disconnect)

Web app: S3 + CloudFront · Patients: Firebase Phone Auth · Staff: Cognito
```

- **Queue rules** live in `services/api/src/domain/queue.ts`: who's next, patients ahead, expected time (uses today's real pace after three timed consultations), and when to alert.
- **One token per phone per day**, enforced with a conditional write (`PHONE#` lock). Online bookings stop at the clinic's daily cap; walk-ins never do.
- **Call next / no-show** are a single DynamoDB transaction, so two receptionists clicking at once can't skip or double-call a patient.
- **Alerts**: when the queue moves, patients who turned on alerts get one "leave now" push (when `alertAhead` patients are ahead, default 3) and one "it's your turn" push.
- **Privacy**: public screens and WebSocket messages carry token numbers only. Staff see names and the last 4 digits of the phone. No medical data is stored.

```
apps/web/          React + Vite web app (patient, console, TV, landing)
services/api/      TypeScript Lambdas, queue engine, tests, local dev server
  scripts/         create-clinic.ts — adds a clinic and its receptionist login
infra/             Terraform for AWS
scripts/deploy.sh  Build, apply Terraform, upload the web app
```

## Deploy to AWS

### 1. One-time setup

**Firebase (patient OTP)**
1. Create a project at https://console.firebase.google.com (free Spark plan works to start; phone auth beyond the free SMS quota needs Blaze).
2. Authentication → Sign-in method → enable **Phone**.
3. Project settings → General → add a **Web app** and copy its config (apiKey, authDomain, projectId, appId).
4. After the first deploy, add the CloudFront domain under Authentication → Settings → **Authorized domains**.

**Web Push keys (turn alerts)**
```bash
npx web-push generate-vapid-keys --json
```

**Terraform variables**
```bash
cp infra/terraform.tfvars.example infra/terraform.tfvars   # fill in Firebase + VAPID values
```

### 2. Deploy

```bash
./scripts/deploy.sh
```

Needs Node 20+, Terraform 1.6+ and the AWS CLI signed in to the target account. Region defaults to `ap-south-1` (Mumbai).

### 3. Custom domain (qlinik.in)

The domain is registered at GoDaddy; DNS and certificates live in AWS.

1. Add `domain = "qlinik.in"` to `infra/terraform.tfvars`.
2. Create the DNS zone and print its nameservers:
   ```bash
   terraform -chdir=infra apply -target=aws_route53_zone.main
   terraform -chdir=infra output name_servers
   ```
3. GoDaddy → My Products → qlinik.in → DNS → **Nameservers** → Change → *I'll use my own nameservers* → paste all four.
4. Wait until `dig NS qlinik.in +short` shows the AWS nameservers (minutes to a few hours), then run `./scripts/deploy.sh`. Certificate validation waits for this step.
5. Firebase → Authentication → Settings → **Authorized domains** → add `qlinik.in` (OTP sign-in fails without it).

This gives `qlinik.in` (app, `www` redirects), `api.qlinik.in` (HTTP API) and `ws.qlinik.in` (live updates). Route 53 costs $0.50/month for the zone.

### 4. Add a clinic

```bash
cp services/api/scripts/clinic.example.json clinic.json   # fill in table, userPoolId (from terraform output), clinic + staff
cd services/api && npx tsx scripts/create-clinic.ts ../../clinic.json
```

The receptionist signs in at `/console` with that email and password. Print `/c/<slug>` as a QR poster for the clinic.

## Rough running cost

For the first 20–30 clinics everything here sits in AWS free tier or a few hundred rupees a month (Lambda, API Gateway, DynamoDB on-demand, CloudFront). The main variable cost is Firebase SMS for OTPs; patients stay signed in, so each phone usually verifies once.

## Next up

- QR poster generator in the console
- Daily summary for the doctor
- WhatsApp alerts once Meta business verification is done
- Native mobile app if the pilot works
