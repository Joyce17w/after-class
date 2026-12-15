#!/bin/sh
# Copies the web app into www/, the folder the iPhone app is built from.
set -e
cd "$(dirname "$0")/.."
rm -rf www && mkdir -p www/icons
cp index.html app.js student.html student.js platform.js sheet.js sheetmd.js accent.js native.js manifest.webmanifest sw.js ui.css ui-motion.js www/
cp -R fonts www/
cp icons/*.png www/icons/
cp -R icons/a www/icons/
echo "Wrote www/"
cp -R vendor www/
