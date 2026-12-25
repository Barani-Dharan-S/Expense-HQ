# Personal HQ cloud sync (free Firebase Spark plan)

Both React apps share one owner-only Firestore database. No Spring Boot server,
payment card or service-account key. Both dashboard types are separate documents.
The public GitHub Pages source contains fictional demo data and optional public
Firebase web configuration only. Real records are stored in your browser and,
when connected, your private Firebase project.

## One-time setup
1. Open https://console.firebase.google.com/ and create a project, e.g. Personal HQ.
   Stay on **Spark**, skip Analytics, and do not enable billing.
2. Open **Build → Authentication → Get started → Sign-in method**. Enable Google
   and choose your support email. Use the *same* Google account for sync on Mac
   and iPhone. The separate Gmail-read-only connection can use your banking or
   job-search mailbox as before.
3. Under Authentication → Settings → Authorized domains add
   `barani-dharan-s.github.io` and, if you test locally, `localhost`.
4. Open **Build → Firestore Database → Create database**, choose Standard edition,
   a suitable region, and production mode (not test mode). No billing upgrade.
5. Open Firestore **Rules**. Copy the included `firestore.rules`, replace
   `REPLACE_WITH_YOUR_GOOGLE_EMAIL` with the exact verified email you use to sign
   into cloud sync, and publish. All unauthorized access is denied. Never paste
   these rules with a different user's email or replace them with permissive rules.
6. In Project Overview → Add app → Web (</>), register one app. Do not enable Firebase
   Hosting. In Project settings → General → Your apps, copy the four Firebase
   web configuration values (apiKey, authDomain, projectId, appId). Convert to
   JSON with quoted keys, e.g.
   `{"apiKey":"…","authDomain":"your-project.firebaseapp.com","projectId":"your-project","appId":"…"}`.
   This is public browser configuration, not an OAuth secret.
7. Optional: Put this JSON in a GitHub Actions repository **Variable** named
   `VITE_FIREBASE_CONFIG` in both repositories (Settings → Secrets and variables
   → Actions → Variables). The workflow injects the public configuration into
   the build. For local builds use `.env.local` with
   `VITE_FIREBASE_CONFIG='{"apiKey":"…","authDomain":"…","projectId":"…","appId":"…"}'`.
   Alternatively, paste that JSON under Set up cloud sync on each browser.
8. Sign in through the new Cloud Sync panel. On the Mac that holds your real
   dashboard, import a private JSON backup if moving to a different origin, then
   sign into Firebase and let the first real dataset save. Open the dashboard on
   iPhone and sign in with the same account. The cloud copy will load. Gmail
   access is separate and must be authorized for refresh.

## GitHub Pages
Push only each project's source directory to its own public repository:
`Job-Hunt-HQ` and `Expense-HQ`. Do not push any bank/job JSON, CSV, bank alerts,
client secrets, private keys, .env files, or local backups. Enable Pages via
Settings → Pages → Build and deployment → Source → GitHub Actions. The workflow
runs tests, builds the relative-path Vite output, and publishes the dist artifact.

For Google Gmail OAuth, the authorized JavaScript origin is
`https://barani-dharan-s.github.io` (no repository path). The existing Gmail
OAuth client ID and consent setup remain separate from Firebase.

## Behavior and safety
- New edits save after a short debounce and other connected devices receive
  server snapshots. Firebase auth is persistent, but no unattended Gmail
  mailbox reading happens. Cloud sync saves approved dashboard data, not raw email.
- Initial local real records upload only when signed in and no cloud version
  exists. New devices with demo data adopt the cloud copy. If both have different
  real datasets, choose a version explicitly; a backup is downloaded before
  overwriting it. Do not use **Keep this device** to overwrite important cloud edits.
- Writes use a Firestore transaction with revision comparison. A concurrent
  device update stops automatic overwrite and shows a choice. Offline/error edits
  stay on this device. Retry cloud sync when connected; a later edit or refresh
  may resume synchronization. Do not close the page while the status says saving.
- Cloud snapshots are limited to 850 KB to stay below Firestore's document cap.
  Download a backup if you reach the limit; no local data is discarded. An
  unusually large tracker needs a per-record storage migration.
- Demo data and reset-to-demo are never uploaded. Existing local data remains
  after signing out; do not use on shared devices. Clear local browser site data
  only after verifying cloud sync and keeping a private backup.
- The free Spark plan includes 50,000 reads and 20,000 writes daily. The app
  debounces writes; personal usage should be comfortably below the limits.
- The auth configuration uses Firebase's official pinned modular CDN SDK,
  loaded only if you configure cloud sync. No raw mail, OAuth Gmail tokens,
  private keys or client secrets are stored in Firestore.

Official docs:
https://firebase.google.com/docs/firestore/pricing
https://firebase.google.com/docs/auth/web/google-signin
https://firebase.google.com/docs/firestore/security/rules-conditions
https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
