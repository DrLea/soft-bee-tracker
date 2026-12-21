# Soft Bee Tracker extension

Chrome extension for Soft Bee Tracker. It signs in through the local site, keeps its own session, and shows a tracker button on every page. From the floating button you can start, pause/resume, stop-and-save, or discard a live timer. Only one live timer can run at a time.

The background worker polls the active timer about once a minute and also refetches when the FAB opens or the tab gains focus, so stopping a timer on the site clears it in the extension. Mutations re-check the current DB state before applying.

## Load it locally

1. Run the app at `http://localhost:3000` and the local Supabase stack (`yarn sb:start`).
2. Copy `extension/.env.example` to `extension/.env`.
3. Set `VITE_SUPABASE_ANON_KEY` to the publishable key from `yarn sb:status`. Do not put the secret key here, and do not commit `.env`.
4. From the repo root:

```sh
yarn workspace soft-bee-tracker-extension build
```

5. Open `chrome://extensions`, turn on Developer mode, and choose **Load unpacked**.
6. Select the `extension/dist` folder.
7. Open the extension popup and choose **Log in**. Sign in on the site. The tab should land on `/extension/auth` and say the extension is connected.
8. Open any other page. The button sits at the bottom right. Click it to open the tracker strip.
9. Choose **Start**, pick a project, and optionally add a description. Use **Pause** / **Continue**, then **Stop** to review and save the entry.

### Shared-dev build (Vercel preview)

1. Copy `extension/.env.example` to `extension/.env.dev` (or edit the existing `.env.dev`).
2. Point `VITE_SUPABASE_URL` at shared-dev Supabase `https://rrldpryctmbukzetxtjm.supabase.co` and `VITE_APP_ORIGIN` at `https://soft-bee-tracker-git-dev-yuramols-projects.vercel.app`.
3. Set `VITE_SUPABASE_ANON_KEY` to that project's publishable key (Dashboard → Settings → API Keys). Never the secret key.
4. Build with:

```sh
yarn workspace soft-bee-tracker-extension build:dev
```

5. Load/reload `extension/dist` in Chrome. Log in via the Vercel preview site (`/extension/auth`).

Rebuild and click **Reload** on the extension card after changing `.env` / `.env.dev` or the extension source. `yarn workspace soft-bee-tracker-extension dev` rebuilds while you work; load the same `dist` folder.

## Session

The site keeps its refresh token in its own cookies. `/extension/auth` asks the server for a one-time sign-in hash, and the extension exchanges that for a separate session in `chrome.storage.local`. Each side refreshes its own token.

**Log out** in the popup revokes only the extension session. Signing out on the website does not sign the extension out, and the other way around.

An extension that previously stored the website refresh token deletes that copy on launch without refreshing it. Open `/extension/auth` once to connect again.
