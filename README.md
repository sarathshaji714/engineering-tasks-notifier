# Engineering Tasks — Notifier

A tiny helper that sends **push notifications** for the Engineering Tasks app,
for **free**, every ~5 minutes. It contains **no app source code** — just a
sender script — so it lives in its own **public** repository to get GitHub's
unlimited free Actions minutes. Your main app repo stays private.

## What it does
Every 5 minutes, GitHub Actions runs `send.js`, which:
1. Looks in your Firestore for tasks that were just assigned
   (`notifiedAssignment == false`).
2. Sends each assignee a push notification via Firebase Cloud Messaging (free).
3. Marks the task as notified so it's only sent once.

## One-time setup (~5 minutes)

### 1. Publish this folder as a PUBLIC repo
Using **GitHub Desktop**: **File → Add local repository** → choose this
`engineering-tasks-notifier` folder → **Publish repository** → **un-tick**
"Keep this code private" → **Publish**.

> Public is safe here: there's no app code or password in these files. The only
> sensitive thing — your Firebase key — is added as an encrypted **secret** in
> the next step, and secrets are never exposed, even in public repos.

### 2. Get a Firebase service-account key
1. Firebase Console → **⚙️ → Project settings → Service accounts** tab.
2. **Generate new private key → Generate key.** A `.json` file downloads.
   (Treat it like a master password — never email it or commit it.)

### 3. Add the key as a secret in THIS repo
1. On GitHub, open this repo → **Settings** → **Secrets and variables →
   Actions** → **New repository secret**.
2. **Name:** `FIREBASE_SERVICE_ACCOUNT`
3. **Secret:** open the downloaded `.json` in Notepad, copy everything, paste it.
4. **Add secret.**

### 4. Test it
- This repo → **Actions** tab → **Send Task Notifications** → **Run workflow →
  Run workflow**. It should finish green.
- In the app, assign a task to another user → they get a push within ~5 minutes
  (or right after you press **Run workflow** again).

## Notes
- Works only for tasks created by the latest app version (which writes the
  `notifiedAssignment` flag). Reinstall the newest APK.
- Only new **assignments** are notified (not comments) in this version.
- 100% free: public-repo Actions minutes are unlimited, and Firebase Cloud
  Messaging is free.
