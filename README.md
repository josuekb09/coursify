# Coursify

Live app: https://coursify-a1a0d.web.app

Coursify is a workspace for South African teachers. Teachers share the worksheets, slide decks, lesson plans and marking memos they already use, filed by subject and grade. They message each other, keep a profile that exports a CV, find colleagues in a directory, and plan meetups. Accounts and resources live in Firebase (Authentication, Firestore, Storage).

## Draft a quiz and its memorandum from a file you already have

A verified teacher opens one of their own resources, or picks a PPTX, DOCX or PDF from their device (up to 20 MB). The file is read in the browser: nothing is uploaded. The app shows the text page by page, with speaker notes and footnotes kept separate. All pages start ticked, while speaker notes and footnotes start unticked. The teacher unticks what should not be sent, can correct the text, and ticks a consent box. One request then goes to Gemini (gemini-3.5-flash-lite) through Firebase AI Logic, with App Check proving the call comes from this app. There is no server.

Every question must quote a line from the page that proves its answer. The app checks each quote against the text that was sent, and drops any question whose quote is not there. The draft screen lets the teacher edit, delete, copy or print the questions and the memorandum separately, and every memorandum answer carries its quote and page.

Set VITE_RECAPTCHA_ENTERPRISE_SITE_KEY in .env.local for the AI features, with an App Check key registered in the Firebase console.

The output is a draft. Check every answer before use.

## Limits

- The AI runs on Firebase's free tier and stops when the quota is reached.
- On the free tier Google may use the text sent to improve its products. The consent screen says what will be sent.
- Files over about 650 KB stay on the author's device unless a Storage bucket is configured.
- SACE verification is manual, done by the maintainer.
- No OCR: scanned files have no text to send.
- The quiz is for verified teachers only.

## Built for ForgeHacks December 2026

Coursify existed before the event; the GitHub repository was created on 1 September 2026, from a starter project committed on 30 August, and the sharing, messaging, profiles, meetups and verification parts were built in September and October. For ForgeHacks, the quiz feature above was added, with the supporting fixes and tests, in four commits on 26 December 2026. See the submission description for the full list.

---

A professional social network for educators. Accounts, follows, messages, and resources live in **Firebase** (Authentication, Firestore, and Storage), so a teacher can sign in on a phone or a laptop with the same work email.

The frontend is a static React/Vite app. Deploy it for free with **Firebase Hosting**.

This repo already includes production-ready Firebase files. You do **not** need `firebase init` unless you are starting from a blank folder:

- `firebase.json` — Hosting (`dist`), Firestore rules/indexes, Storage rules
- `.firebaserc` — default project id (replace with yours)
- `src/firebase.ts` — Auth, Firestore, and Storage client SDK

## 1. Firebase Console (once)

1. Open https://console.firebase.google.com and create a project (Spark / free plan is enough).
2. Build → **Authentication** → Sign-in method → enable **Email/Password**.
3. Build → **Firestore Database** → Create database → start in **production** mode (this repo deploys the rules).
4. Build → **Storage** → Get started. See **File storage** below: this step needs the Blaze plan.
5. Project settings → **Your apps** → add a **Web** app. Copy the config values into `.env.local`.

### File storage (uploads, chat attachments, voice notes)

Firebase now requires the **Blaze (pay-as-you-go)** plan to create a Cloud Storage bucket. That
includes the default `PROJECT_ID.firebasestorage.app` bucket. Blaze keeps a no-cost allowance for
default buckets in `us-central1`, `us-east1` and `us-west1` (5 GB stored, 100 GB/month downloaded
at the time of writing), so a small deployment usually pays nothing. **Set a budget alert** in Google
Cloud Billing when you upgrade.

Until the bucket exists, every Storage call fails. Coursify then keeps working in a degraded mode:

- Files under ~650 KB are saved inside the Firestore document, so they still work on every device.
- Larger files stay in the uploader's browser only. The app says so plainly and marks the resource
  "Saved on this device only".

After the bucket exists:

```powershell
firebase deploy --only storage
# Allow the app to read file bytes in the browser (downloads, Word/PowerPoint previews):
gcloud storage buckets update gs://YOUR_PROJECT_ID.firebasestorage.app --cors-file=cors.json
```

`cors.json` lists the Hosting domains and `localhost:8443`. Add any other domain you serve from.
Uploads don't depend on CORS. Downloads and in-app previews do.

## 2. Terminal commands (from the project folder)

PowerShell:

```powershell
cd "D:\My Projects\Coursify"

npm install
npm install -g firebase-tools

firebase login
firebase use --add
```

When `firebase use --add` asks:

- select the Firebase project you just created
- alias: `default`

Copy the example env file and paste your Web app keys:

```powershell
copy env.example .env.local
notepad .env.local
```

`.env.local` must contain:

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

`VITE_FIREBASE_PROJECT_ID` must match the project you selected with `firebase use --add`.

Build the static site, then deploy Hosting, Firestore rules, indexes, and Storage rules together:

```powershell
npm run build
firebase deploy
```

Equivalent one-liner after `.env.local` is filled in:

```powershell
npm run deploy
```

When deploy finishes, Firebase prints the free URLs:

- `https://YOUR_PROJECT_ID.web.app`
- `https://YOUR_PROJECT_ID.firebaseapp.com`

Sign in on a phone and a laptop with the same school email. Both devices use the same Firestore database.

## 3. Local development

```powershell
npm run dev
```

Open http://localhost:8443/

## Local development without the live database

Run the app against the Firebase emulators, with seeded South African teachers, messages and meetups:

```powershell
npx firebase emulators:start --only auth,firestore,storage --project demo-coursify
node scripts/seed-emulators.mjs
npm run dev:emulators
```

Open http://localhost:8444/ and sign in with the seeded account printed by the seed script.

## Security rules tests

```powershell
npm run test:rules
```

Runs every Firestore and Storage rule check in `scripts/rules.test.mjs` against the emulators.

## Optional: `firebase init`

Skip this if you cloned this repo. Only run it on an empty project.

If you run it anyway, choose **Hosting**, **Firestore**, and **Storage**, use existing `firebase.json` / rules files, set the public directory to `dist`, and answer **Yes** to configure as a single-page app.

## Render (optional extra URL)

You can still publish `dist` as a Render Static Site. Add the same `VITE_FIREBASE_*` values as **build-time** environment variables so Vite bakes them into the bundle.
