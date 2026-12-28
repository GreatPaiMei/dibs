# Dibs

Finds open class action settlements, alerts your phone when new ones match you, and speeds up the claim forms. Runs free on GitHub: no server, no subscription.

## Set up (about 10 minutes, once)

1. Create a **public** GitHub repository named `dibs` and upload everything in this folder, including the hidden `.github` folder. The default branch must be `main`. (Free GitHub plans only host public repositories. No personal details are in the code.)
2. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Open **Actions > Check settlements > Run workflow**. Leave "Send a test alert" unticked this time. After about two minutes the app is at `https://greatpaimei.github.io/dibs/`.
4. Open that address on your phone and add it to your Home Screen:
   - iPhone (iOS 16.4 or later): Safari, Share, **Add to Home Screen**
   - Android: Chrome, menu, **Add to Home screen**, then **Install**
5. Open Dibs from the Home Screen, go to **You**, pick your companies, and tap **Turn on alerts**. Follow the three steps shown there. They have you save one repository secret named `ALERT_KEY` and send a test.
6. Fill in your details on the same page and set up the autofill button.

## How it works

- `.github/workflows/dibs.yml` checks the feed four times a day and publishes the app. GitHub can run scheduled jobs late.
- `scripts/update.mjs` keeps open settlements and records which are new. The first run is a baseline and sends nothing. If the feed breaks, it stops and keeps the old data.
- `scripts/push.mjs` wakes your phone. `site/sw.js` decides there what to show, so your picks, details and claims never leave the phone.
- `site/autofill.js` is the autofill button. It types contact details only.

If a run fails, GitHub emails you. If it says the phone no longer accepts alerts, turn alerts on again in the app and update `ALERT_KEY`. For two phones, put one key per line.

Test with `npm ci && npm test`.

Settlement data: [SettleSignal](https://settlesignal.com/), free to use with attribution. Keep the credit in the app's footer. The font is Public Sans (SIL Open Font License).
