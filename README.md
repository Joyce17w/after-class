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
- `manifest.webmanifest`, `icons/` home-screen name and icon (`sh tools/icons.sh` redraws the PNGs from `icons/icon.svg`)

## Running it on a laptop

    python3 -m http.server 4174

Then open http://localhost:4174.
