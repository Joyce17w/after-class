# kewai on the App Store: listing draft

Everything App Store Connect asks for, in the order it asks. Text in code blocks is ready to paste.
Nothing here is submitted anywhere yet. 

## App information

| Field | Value | Limit |
|---|---|---|
| Name | `kewai 课外` | 30 |
| Subtitle | `Chinese class, between classes` | 30 (this is exactly 30) |
| Bundle ID | `app.kewai.ios` | |
| SKU | `kewai-ios-1` | |
| Primary language | English (U.S.) | |
| Primary category | Education | |
| Secondary category | Reference | |
| Price | Free, no in-app purchases | |
| Content rights | Does not use third-party content | |
| Age rating | 4+ (answer "None" to every content question; no web browsing, no chat between users, no ads) | |
| Kids category | No. Do not tick "Made for Kids"; it brings rules the app has no reason to take on. | |

Other subtitles that fit, if the first doesn't sit right:

- `Practice from your own classes` (30)
- `Review what you did in class` (28)

If "kewai 课外" is taken as a name, `kewai: after Chinese class` (26) keeps the same idea.

## Promotional text (170)

Shown above the description. Can be changed any time without a new review.

```
Your tutor's review sheet after every class, and a short daily practice made from the words you actually covered. You need a code from your tutor to sign in.
```

(157 characters)

## Description (4,000)

```
kewai is where a Mandarin tutor and her students keep what happens between classes.

After each class your tutor writes a review sheet: the words, the sentences, the grammar point, and what to practise before next time. It shows up on your page. From there, kewai builds a short practice session out of the words you have actually met, so you are never drilling a textbook list that has nothing to do with your lessons.

You need a code or a link from your tutor to sign in. There is nothing to sign up for and no email or password to give.

FOR STUDENTS

• Review sheets from every class, with pinyin and audio for each word and sentence
• Today's session: about twelve words, a few minutes, new ones introduced first and then quizzed
• Six kinds of practice: flashcards, pick the answer, listen, type the pinyin, match pairs, build the sentence
• Your own word list. Add words by hand or bring them in from Anki, Quizlet, Pleco or a spreadsheet
• Your next class, online or in person, with the link or the address, and a button to put it in your calendar
• Send your tutor a question or your homework answers whenever something comes up
• A reminder before class and a nudge to practise, if you want them
• Simplified or traditional characters, and as much or as little pinyin as you like
• Connect Duolingo by username and your streak shows up beside your class work

Everything is optional. Use the parts that help and hide the rest; the Home page is yours to rearrange.

FOR THE TUTOR

• Type or photograph your class notes and get a draft review sheet to edit in your own voice
• A plan for the next class that remembers what each student keeps getting wrong
• Today: who you are teaching, when, and where
• See what each student practised and what they asked, and reply from your phone
• A notification when a student sends you something

PRIVATE BY DESIGN

No ads, no tracking, and nothing is sold. A student's page holds a first name, their sheets and their practice, and only they and their tutor can see it. Details: kewai.app/privacy
```

## Keywords (100, commas, no spaces)

Words already in the name or subtitle ("Chinese", "class") are searched anyway, so they are left out here.

```
mandarin,tutor,pinyin,hanzi,flashcards,hsk,vocabulary,review,lesson,study,characters,learn,tones
```

## Addresses

| Field | Value |
|---|---|
| Support URL | `https://kewai.app/support` |
| Marketing URL | `https://kewai.app` |
| Privacy policy URL | `https://kewai.app/privacy` |

## Copyright and seller

- Copyright: `2026 Fusial LLC`
- The store page will show **Fusial LLC** as the developer, because that is the account it is published under. Students will see that name under "kewai".

Decided 2 Dec 2026: "Fusial LLC" as the seller name is fine.

## What's new (first version)

```
The first version of kewai for iPhone.
```

## App privacy answers ("nutrition label")

Tracking: **No.** Nothing is used to follow people across other companies' apps or sites.

Data collected, all for **App Functionality** only, all **linked to the user** (it is tied to that student's page), none used for tracking:

| Apple's data type | What it is in kewai |
|---|---|
| Contact Info > Name | The first name or nickname the tutor types for a student |
| User Content > Other User Content | Word lists, notes and homework answers sent to the tutor, review sheets |
| User Content > Photos or Videos | Only if someone adds one: a photo of class notes (tutor) or a Duolingo screenshot (student) |
| Usage Data > Product Interaction | Which words were practised and how well they are known |
| Identifiers > Device ID | The notification address Apple gives the phone, kept only if notifications are switched on |
| Sensitive Info | None |
| Location, Contacts, Health, Financial, Browsing, Search, Purchases, Diagnostics | Not collected |

The address typed for an in-person class is content the tutor writes, not the phone's location, so Location stays "not collected".

## Export compliance

Uses only the encryption built into iOS (HTTPS). `ITSAppUsesNonExemptEncryption` is already set to `false` in the app, so App Store Connect will not ask again.

## App Review information

Sign-in required: **Yes.**

| Field | Value |
|---|---|
| User name | `demo` (the app asks only for a password or a code; put this so the field is not empty) |
| Password | the demo tutor password: `DEMO_PASSWORD` in `.env.local` and in Vercel. Paste it at submission; do not write it in this file, the repository is public. |
| Contact | Joyce's name, phone and an email Apple can reach. Only Apple sees these. |

Notes for the reviewer (paste, then fill the two blanks):

```
kewai is used by a Mandarin tutor and her private students. There is no public sign-up: a student gets a code from the tutor, and the tutor has a password. We have set up a demo space with made-up people so you can see both sides. It resets itself to the same starting state every twelve hours.

TUTOR SIDE
On the first screen, type the password in the Password field above: ________
You will see a tutor called Li with two students, Ana and Ben, their class times, review sheets, and a question Ana has sent.

STUDENT SIDE
On the first screen, tap "Open the student side" and type this code: ________
You will see Ana's page: her review sheets, Today's session (practice), her next class, her own word list, and the note she sent her tutor with the reply.

NOTIFICATIONS
Reminders before class and a practice nudge are scheduled on the device (自学 On my own > Reminders on the student side, Settings > Classes on the tutor side). Push notifications are sent when a tutor shares a new sheet or replies, and when a student sends a note. To see one, sign in as the tutor on one device with notifications on, and send a note from the student side on another.

CAMERA AND PHOTOS
Used only when the tutor chooses "Add photo" to attach a photo of class notes, or a student chooses to attach a screenshot. Nothing is taken without that tap.

ACCOUNTS AND DELETION
Students do not create accounts in the app; the tutor sets up each page. A student can remove their own words, notes and connections on their page, and the tutor deletes a student's page and everything on it on request (kewai.app/privacy).

The interface content is loaded from kewai.app so that sheets and practice are the same on the phone and on the web. Reminders, push notifications and the home-screen widget are native.
```

The student code is fixed (it survives resets). To read it: sign in to the demo as the tutor, open Ana, and look at her link card.

## Screenshots

Apple needs one set for the 6.9-inch iPhone (1320 x 2868, portrait); it scales that set for smaller phones. One to ten images. The iPhone 16 Pro Max simulator on this Mac produces exactly that size.

Suggested six, all taken in the demo space so no real student appears:

1. Student Home: Today's session, Next class, My week
2. A review sheet ("Ordering drinks") with pinyin and the audio buttons
3. Practice in progress: pick the answer
4. Practice: build the sentence
5. Student's own words, with the import card
6. Tutor's Today page: next-class card and agenda

Decided 2 Dec 2026: iPhone only for now, so no iPad screenshots are needed. iPads can still install it; a proper iPad layout can come later.

## Risks at review, and what answers them

- **"This is a website in a wrapper" (guideline 4.2).** The pages do load from kewai.app. What makes it an app: on-device reminders, push notifications, the calendar button, and the home-screen widget. The widget should be in before the first submission for this reason.
- **"This is for a limited audience" (guideline 3.2).** Apple sometimes sends apps meant for one organisation's people to *unlisted distribution*: the app is still in the App Store and installs from a normal link, but does not show in search. If Apple raises this, unlisted is an acceptable outcome for "an app for my students" and takes one form to request. Opening kewai to other tutors later would settle the question the other way.
- **Demo sign-in must work on the day.** `DEMO_PASSWORD` has to stay set in Vercel for as long as the app is in review, including every later update.
- **Children.** Some students are minors. The app is not in the Kids category, collects no contact details from students, and has no ads or third-party analytics, which is what Apple checks for.

## Before upload

- [ ] macOS 15.6 or later on this Mac (it is on 15.5), then Xcode 26. Since 28 April 2026 Apple only accepts uploads built with Xcode 26; Xcode 16.4 can run the app on a phone but cannot submit it.
- [ ] `aps-environment` in `ios/App/App/App.entitlements` becomes `production` for the store build (Xcode does this on archive when signing is automatic; check it).
- [ ] Create the app record in App Store Connect under Fusial LLC with bundle ID `app.kewai.ios`
- [x] Home-screen and lock-screen widgets (done 3 Dec 2026)
- [x] Privacy declaration file (`PrivacyInfo.xcprivacy`) in the app and the widget (done 3 Dec 2026)
- [x] Store build compiles and signs: iPhone only, 1024 icon with no transparency, camera and photo wording present, encryption answer set (checked 3 Dec 2026 with Xcode 16.4; repeat with Xcode 26)
- [ ] Screenshots
- [ ] Paste the listing, privacy answers and review notes from this file
- [ ] TestFlight first (decided 3 Dec 2026): Joyce's phone, then students by invitation. Public or unlisted listing later, from the same app record.
