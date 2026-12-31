#!/bin/sh
# Runs every test before a deploy:  sh tools/check.sh
# Starts the app on port 4199 against a scratch database (never the real one) and runs each suite in tools/tests.
# Needs tools/.env.test (not in the repository) with DATABASE_URL pointing at a local scratch database whose name
# contains "stress" or "test", plus SESSION_SECRET, TUTOR_PASSWORD and DEMO_PASSWORD made up for testing.
# To run a second copy alongside (another checkout), give it its own port and database:
#   KEWAI_TEST_PORT=4188 KEWAI_TEST_DATABASE_URL=postgres://localhost:5499/other_test sh tools/check.sh
# Some suites start their own server just below that port (1 to 9 below), so leave those free too.
cd "$(dirname "$0")/.." || exit 2
[ -f tools/.env.test ] || { echo "tools/.env.test is missing; see the top of tools/check.sh"; exit 2; }
set -a; . tools/.env.test; set +a
[ -n "$KEWAI_TEST_DATABASE_URL" ] && DATABASE_URL=$KEWAI_TEST_DATABASE_URL
KEWAI_TEST_PORT=${KEWAI_TEST_PORT:-4199}; export KEWAI_TEST_PORT
case "$KEWAI_TEST_PORT" in *[!0-9]*|"") echo "KEWAI_TEST_PORT must be a number"; exit 2;; esac
case "$DATABASE_URL" in *localhost*stress*|*localhost*test*|*127.0.0.1*stress*|*127.0.0.1*test*) ;; *) echo "Refusing: DATABASE_URL is not a local scratch database."; exit 2;; esac
for f in app.js student.js sheet.js sheetmd.js connect.js platform.js native.js fresh.js api/*.js; do node --check "$f" || exit 1; done
lsof -ti tcp:$KEWAI_TEST_PORT | xargs kill 2>/dev/null; sleep 1
LOG=$(mktemp)
FAKE_SHEET='{"student":{"name":"Rich"},"kind":"A sentence cut into labelled parts, each with its role.","title":"Away test sheet","note":"","vocab":[{"hanzi":"司机","pinyin":"sījī","meaning":"driver","note":""}],"sentences":[],"grammar":[],"practice":[],"homework":""}'
export DRAFT_FAKE="6|$FAKE_SHEET"
export ORDER_FAKE="VERDICT: OK NOTE: Both orders work here."   # no AI key on this Mac: a stand-in answer for the build-the-sentence check
MAIL_FAKE=1 MERCURY_FAKE=1 TIDY_FAKE=1 SAY_FAKE=1 AZURE_SPEECH_KEY=fake AZURE_SPEECH_REGION=fake PORT=$KEWAI_TEST_PORT node tools/dev.js > "$LOG" 2>&1 & SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 2; curl -sf -o /dev/null http://localhost:$KEWAI_TEST_PORT/ || { echo "The test server did not start:"; cat "$LOG"; exit 1; }
# On a brand-new database the tables appear on kewai's first database call. Make that call now, before any test seeds
# sample data straight into the tables (a wrong password is enough; it is cleared from login_fails before each test).
curl -s -o /dev/null -X POST -H "Content-Type: application/json" -H "Origin: http://localhost:$KEWAI_TEST_PORT" -d '{"password":"warm-up"}' http://localhost:$KEWAI_TEST_PORT/api/session
clear() { psql "$DATABASE_URL" -qc "delete from login_fails; delete from demo_login_fails" 2>/dev/null; }
bad=0
run() { name=$1; shift; clear; out=$("$@" 2>&1); code=$?; last=$(printf '%s\n' "$out" | grep -E "passed|checks over|problems|card gone" | tail -1)
  if [ $code -ne 0 ] || printf '%s' "$last" | grep -qE "[1-9][0-9]* failed|problems for [a-z]+: [1-9]|card gone: false" || [ -z "$last" ]; then bad=1; echo "FAIL  $name"; printf '%s\n' "$out" | tail -25; else echo "ok    $name: $last"; fi; }
run "what is written reaches every output" node tools/tests/fidelity.js
run "accounts, saving, billing"            node tools/tests/battery.js
run "the demo space"                       node tools/tests/demo-test.js
run "a student's sheets for their own AI"   node tools/tests/ai-test.js
run "saving and loading in the browser"    node tools/tests/ui-test.js
run "confirm steps and class times"        node tools/tests/new-test.js
run "the Sheets page"                      node tools/tests/sheets-test.js
run "the Money page"                       node tools/tests/money-test.js
run "the words of a payment email"         node tools/tests/words-test.js
run "Mercury, answered by a stand-in bank" node tools/tests/mercury-test.js
run "PayPal, answered by a stand-in PayPal" node tools/tests/paypal-test.js
run "PayPal requests on the Money page" node tools/tests/paypal-ui-test.js
run "Students who pay ahead, and PayPal payments coming in" node tools/tests/ahead-test.js
run "Messages, and the Write back page" node tools/tests/talk-test.js
run "No sheets or plans for a student" node tools/tests/nosheets-test.js
run "A practice sheet with no class or notes" node tools/tests/practice-test.js
run "a new version offers a reload"       node tools/tests/fresh-test.js
run "a student hears of a new sheet"     node tools/tests/tell-test.js
run "what was missed in class comes back" node tools/tests/missed-test.js
run "a page for new students"            node tools/tests/trial-test.js
run "classes: This week, class pages, plans per class" node tools/tests/class-test.js
run "classes: nothing a tutor could do before is lost" node tools/tests/class-fixes-test.js
run "Class notes are never lost" node tools/tests/notes-test.js
run "files on a phone"                     node tools/tests/share-test.js
run "leaving the app while a sheet is written" node tools/tests/away-test.js
run "tutor accounts kept apart"            node tools/tests/accounts-test.js
run "making an account in the browser"      node tools/tests/signup-test.js
run "class notes stay with their tutor"    node tools/tests/device-notes-test.js
run "what the AI costs, and the alerts"     node tools/tests/usage-test.js
run "accounts: limits and hard edges"      node tools/tests/security-test.js
run "AI cost set aside, slow email, notices" node tools/tests/security-server-test.js
for who in tutor md mc; do run "random tapping as $who" node tools/tests/monkey-run.js $who 600 71 72; done
[ $bad -eq 0 ] && echo "All clear." || echo "Something failed: do not deploy."
exit $bad
