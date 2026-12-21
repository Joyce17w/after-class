# 课后 After-Class

Turn the notes from a Mandarin class into a review sheet for that student.
A static web app: no build step, no server. Add it to a phone's home screen and it opens like any other app.

## Using it on a phone

1. Open the site in Safari (iPhone) or Chrome (Android).
2. Share, then **Add to Home Screen**.
3. Open **My style**, scroll to **This device**, and paste an Anthropic API key. Drafting uses it and is billed to that account.

Students and sheets are stored on the device they were made on. **My style > Backup** saves everything to one file and restores it on another device.

## Files

- `index.html` the whole app
- `platform.js` what the app needs outside Claude: drafting through the Anthropic API, saving and sharing files, the key and backup card
- `sw.js` lets the app open offline (drafting still needs a connection)
- `fresh.js` says when a newer version has gone live while a page stayed open, and offers a reload
- `manifest.webmanifest`, `icons/` home-screen name and icon (`sh tools/icons.sh` redraws the PNGs from `icons/icon.svg`)

## Running it on a laptop

    python3 -m http.server 4174

Then open http://localhost:4174.

## Listen buttons

Words and sentences are read by a neural voice from Azure Speech (Xiaoxiao for simplified, HsiaoChen for traditional), through `/api/say` (the code is `api/_say.js`, served by `api/student.js` because the plan allows twelve functions).
Each line is made once and kept in the database, so the free tier (half a million characters a month) goes a long way.
Set `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION` (for example `eastus`) on the host. Without them, or offline, the app reads with the phone's own voice, as before.
Exported sheets always use the phone's voice.
