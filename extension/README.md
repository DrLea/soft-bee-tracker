# Soft Bee Tracker extension

Chrome extension for Soft Bee Tracker. It signs in through the local site, keeps its own session, and shows a tracker button on every page. Start, stop, and continue are placeholders until tracker actions are added.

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

Rebuild and click **Reload** on the extension card after changing `.env` or the extension source. `yarn workspace soft-bee-tracker-extension dev` rebuilds while you work; load the same `dist` folder.

## Session

The site session stays in its own cookies. The extension copies the access and refresh tokens when `/extension/auth` loads, stores them in `chrome.storage.local`, and refreshes the access token before it expires.

**Log out** in the popup clears only the extension. It does not sign the website out. Signing out on the website is not picked up until the next visit to `/extension/auth`.

The extension and the site share one refresh token. A refresh on one side can invalidate the other until you open `/extension/auth` again.
