# VIBE 2.0 — architecture, features, setup and deployment

VIBE is a realtime community platform (Spaces, channels, voice, DMs) for web, iOS, Android
and desktop, in Arabic (RTL) and English (LTR), with a black-and-orange design.

## Stack
| Layer | Tech | Where |
|---|---|---|
| UI | React 19 + TypeScript + Vite, own component kit | `src/components`, `src/app`, `src/pages` |
| State | Small observable stores + hooks over Firestore listeners | `src/lib/store.ts`, `src/data/hooks.ts` |
| Data / realtime | Firebase Auth + Cloud Firestore (onSnapshot) | `src/firebase.ts`, `src/data/api.ts` |
| Security | Firestore rules (validation, roles, permissions) | `firestore.rules`, `firestore.indexes.json` |
| Voice / video / screen | WebRTC mesh, Firestore signalling, optional TURN | `src/lib/call.ts` |
| Push, link previews, TURN, big uploads | Cloudflare Worker + R2 | `push/` |
| Mobile apps | Capacitor (iOS IPA / Android APK, built in CI) | `ios/`, `android/`, `.github/workflows/vexo-*.yml` |
| Desktop | Electron + NSIS installer (Windows), built-in remote control | `desktop/` |
| i18n | `src/lib/i18n.ts` (en + ar), `dir` switches RTL/LTR | |
| Themes | dark / light / midnight + accent + font prefs | `src/lib/prefs.ts`, User settings |

## Feature map (the 13 core features)
| # | Feature | Where |
|---|---|---|
| 1 | Auth (email, Google, Apple on iOS) and profiles | `pages/Auth.tsx`, `app/Profile*.tsx` |
| 2 | Spaces: create (templates wizard), join (invites, Discover), manage | `app/Overlays.tsx` CreateServer, `pages/Invite.tsx`, `app/ServerSettings.tsx` |
| 3 | Realtime text: replies, reactions, edits, pins, threads-style replies, mentions, typing, unread | `app/Chat.tsx`, `app/Message.tsx`, `app/Composer.tsx` |
| 4 | Voice channels / rooms, video, screen share, remote control | `app/Call.tsx`, `lib/call.ts`, `app/RemoteControl.tsx` |
| 5 | Public and private channels (per-room access: all / roles / admins) | `app/RoomSettings.tsx`, rules `canSee` |
| 6 | Roles and permissions (manageServer, manageChannels, kick, ban, …) | `app/ServerSettings.tsx`, rules `can()` |
| 7 | Friends, DMs, group DMs | `app/Friends.tsx`, `app/Inbox.tsx`, `data/api.ts` (`type: 'group'`) |
| 8 | Notifications (in-app + web/mobile push) and Activity feed | `app/Notifier.tsx`, `app/Activity.tsx`, `push/` |
| 9 | File and image sharing (images compressed client-side; big files to R2, 300MB / 1GB premium) | `lib/image.ts`, `lib/bigUpload.ts` |
| 10 | Moderation: slash commands, timeouts, kick/ban, slow mode, clear, reports | `app/Commands.tsx`, `app/RoomSettings.tsx`, `components/Report.tsx` |
| 11 | Admin dashboard: platform counts, reports queue, verification, cash-outs | `components/AdminDashboard.tsx` (`/channels/@me/admin`), `components/Report.tsx`, `components/Earnings.tsx` |
| 12 | Discovery and search (public Spaces, people, messages) | `app/Discover.tsx`, `app/Explore.tsx` |
| 13 | Themes and settings (theme, accent, font size, language, notifications, accessibility) | `app/SettingsPage.tsx`, `app/UserSettings.tsx` |

States: every list renders loading skeletons, an error toast with retry where it can fail, and an
empty state. Low-end phones: code-split routes, compressed images, limited listener windows,
reduced-motion support.

## Setup (local)
```bash
cd vexo
cp .env.example .env        # fill in what you use (all optional)
npm install
npm run dev:emu             # local Firebase emulators (needs Java): firebase emulators:start --only auth,firestore
npm run dev                 # or against the real Firebase project
npx tsc -b                  # type check
```
End-to-end tests (Playwright, against the emulators): `node tests/e2e/<name>.cjs`.

### Environment (`.env`)
| Name | Needed for |
|---|---|
| `VITE_PUSH_URL` | push notifications, link previews, TURN relay, big uploads (the Worker in `push/`) |
| `VITE_TENOR_KEY` | GIF search (optional) |
Firebase web config is public by design and lives in `src/firebase.ts`; change it there for your own project.

## Deployment (automatic)
Every push to `main` (or the working branch) runs GitHub Actions:
- **Vexo website, rules and push sender** — builds, deploys Firestore rules/indexes and Hosting
  (`https://vexo-3d60f.web.app`, `https://vibe-mujahid.web.app`), the Worker, and the self-host kit.
  Secrets: `FIREBASE_SERVICE_ACCOUNT`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
- **Android (APK)**, **iPhone (unsigned IPA)**, **VIBE for Windows (installer)** — artifacts/releases.
Worker secrets (Cloudflare dashboard → vexo-push → Settings): `FIREBASE_SERVICE_ACCOUNT`,
optional `TURN_KEY_ID` + `TURN_KEY_API_TOKEN` (needed for calls across different networks), R2 bucket for uploads.

Manual deploy:
```bash
npm run build
npx firebase-tools deploy --only firestore:rules,firestore:indexes,hosting --project vexo-3d60f
```

### First-time Firebase setup
1. Authentication → enable Email/Password (and Google).
2. Authentication → Settings → Authorized domains → add every address the site runs on.
3. Make yourself an app admin: run the **Make admin** workflow (or create `admins/{yourUid}` in Firestore).
