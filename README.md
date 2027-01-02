# My personal website

A personal site with an **About me** page, **Projects**, **Course** notes, a photo **Dump**, **Lifestyle** posts, a **Products** page with a 3D keychain designer, a **Calendar** and a private **Contact** chat, with a black liquid-glass design. It is plain HTML, CSS and JavaScript with no build step.

- **Only you can edit.** You sign in with Google to add, edit, delete and upload. Firebase security rules enforce this on the server, so hiding the buttons is not what keeps others out.
- **Visitors can comment** on any published project, course note, photo or lifestyle post.
- **Visitors can chat with you privately** from the Contact page (text, photos, stickers). You reply from your Inbox.
- **Drafts.** Turn off "Published" to keep something visible only to you.
- **Uploads.** A photo gallery called **Dump** (upload several photos at once), cover images, and images inside projects and course notes. Photos are compressed in the browser (up to 1600 px) and stored in the Firestore database, so everything runs on Firebase's free **Spark** plan. No Cloud Storage or payment card is needed.
- **Markdown** for writing, with a live preview.

## Try it locally (demo mode)

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Until Firebase is configured, the site runs in **demo mode**: everything is saved in your own browser only. Click **Owner sign in** at the bottom of the page to try the editor.

## Go live

### 1. Create a Firebase project
1. Go to <https://console.firebase.google.com> and create a project.
2. **Build → Authentication → Get started →** enable the **Google** sign-in provider.
3. **Build → Firestore Database → Create database** (production mode).
4. **Project settings → General → Your apps → Web (`</>`)**: register an app and copy the `firebaseConfig` values.

### 2. Connect the site
Paste the values into `FIREBASE_CONFIG` in [`assets/js/config.js`](assets/js/config.js).

### 3. Make yourself the owner
1. Open the site and click **Owner sign in**. Sign in with your Google account.
2. A yellow banner shows your **user ID**. Copy it.
3. In [`firestore.rules`](firestore.rules), replace `REPLACE_WITH_YOUR_UID` with your ID.
4. Publish the rules, either by pasting the file into **Firestore Database → Rules** in the Firebase console and tapping **Publish**, or with the CLI:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use --add          # pick your project
   firebase deploy --only firestore:rules
   ```
5. Reload the site. You now see **+** (add), **Inbox** and **Sign out** in the top bar.

> Until you replace `REPLACE_WITH_YOUR_UID`, nobody is the owner, so nobody can edit. That is the safe default.

### 4. Publish the website
**Netlify (current setup):** the site deploys automatically from this repo. Add your Netlify domain (for example `majestic-cranachan-c7a692.netlify.app`) under Firebase **Authentication → Settings → Authorized domains**.

**GitHub Pages (public repos only):** *Settings → Pages → Deploy from a branch*, pick your branch and `/ (root)`. Then add your Pages domain (for example `husniothman2304-ux.github.io`) under Firebase **Authentication → Settings → Authorized domains**, or Google sign-in will refuse it.

**Or Firebase Hosting:** `firebase deploy --only hosting`. Its domain is already authorised.

## Using the site
| You want to… | Do this |
| --- | --- |
| Add a project, course note or lifestyle post | **+** in the top bar, or **New …** on that section's page |
| Import a ready-made project | Put it in `content/projects/<id>/` (a `project.json` plus its photos) and list the id in `content/projects/index.json`. Signed in, open **Projects → Import project** |
| Post a photo dump | **Dump → Upload photos**: pick photos, add a title and description, then **Post dump** |
| Put an image inside a post | **Insert image** above the text box in the editor |
| Edit or delete something | Open it, then **Edit** / **Delete** |
| Hide something for now | Turn off **Published** in the editor (it becomes a draft) |
| Change your headline, name, bio or picture | **About me → Edit profile** |
| Add your own calendar event | **Calendar → New event** (turn off "Visible to visitors" to keep it private) |
| Change the university dates or tests | Edit `assets/js/calendar-data.js` |
| Read and reply to chats | **Inbox** icon in the top bar (the red badge counts unread ones) |
| Remove a comment | Trash icon next to the comment (only you see it) |

## Adding a project with the build-page layout
Every project page has the same layout: cover, status and progress ring, specs, the write-up, milestones, build photos and a dated build log (see the F-16 EDF jet).

- **From the site:** **Projects → New project**. The spec rows, starter milestones and write-up headings are filled in for you. Replace the text, delete what you don't need, and add photos under **Build photos**.
- **From the repo (bigger write-ups):**
  1. Copy `content/projects/_template/` to `content/projects/<new-id>/` (for example `content/projects/rc-car/`).
  2. Fill in `project.json` and put the photos (JPG, about 2000 px wide) next to it. Every `file` in `cover` and `photos` must exist.
  3. Add the id to `content/projects/index.json`, e.g. `["f16-gen2", "rc-car"]`. Leave `_template` out.
     Projects show newest first, and the import cards appear in this order, so put the one you want shown first **last**.
  4. Push. Next time you open the site signed in, it's added automatically (or tap **Projects → Import project**). Each id is imported only once. Add `"date": "YYYY-MM-DD"` to place it in time on the Projects page (newest first). Set `"published": false` to import it as a private draft.

## How it's organised
```
index.html                 page shell
assets/css/style.css       glass theme (light + dark)
assets/js/config.js        Firebase keys + default profile   ← edit this
assets/js/app.js           pages, editor, comments, inbox
assets/js/ui.js            helpers: modals, toasts, icons, image resizing
assets/js/backend-*.js     Firebase (live) and localStorage (demo) data layers
firestore.rules            who can read/write what           ← put your user ID here
```

## Spam
Comments and messages have a hidden "honeypot" field and a short per-browser cooldown, and the rules cap their length. If spam becomes a problem, turn on [Firebase App Check](https://firebase.google.com/docs/app-check) with reCAPTCHA.

## Push notifications (owner only)

New chat messages and calendar reminders (8 AM Malaysia time: tests and exams today
and tomorrow, your own events; plus 2 hours before each test or exam)
are sent by Netlify Functions in `netlify/functions/`. On iPad / iPhone they only
work in the Home Screen app. Turn them on with the **Notifications** button in
the Inbox (or **Reminders** on the Calendar).

Setup: one Netlify environment variable, `FIREBASE_SERVICE_ACCOUNT`, holding the
whole service-account JSON file (Firebase console → Project settings → Service
accounts → Generate new private key). Never commit that file. The Web Push keys
are created automatically and stored in Firestore under `push/`, which has no
rule in `firestore.rules`, so browsers can't read it.

## Social links
Instagram and TikTok names are set in **Edit profile** (About me). They show on About me, on Contact and at the bottom of every page.

## Traffic (owner only)
The chart button next to the Inbox opens `#/traffic`: visitors per day, new people, pages opened, where they came from, places, devices and taps on the social links.
Browsers report to `/api/visit`; `netlify/lib/traffic.mjs` keeps daily totals only, in Firestore under `traffic/{day}` (no rule in `firestore.rules`, so browsers can't read it).
No names, IP addresses, cookies or visitor IDs are stored. Devices the owner has signed in on are not counted. Add `?utm_source=name` to a link to see it as its own source.

## 3D Print (printing service)

`#/print` is where a customer ticks how they want their part printed: what it is for, strength (infill and walls), smoothness (layer height), material, colour and their model. They can download it as a PDF, or send it to you.

- **Change the options or wording:** the "EDIT ME" lists at the top of `assets/js/print-service.js`. Colours come from Shop settings on the Products page.
- **Requests** arrive in your Inbox as `PR-…` with a phone notification. Open one to see the slicer settings, then fill in the price and send it in the chat, or open it in WhatsApp.
- **Files:** customers paste a link (Google Drive and so on). The site itself stores one small picture, not STL files.
- **Pictures:** made by `tools/print-guide-pictures.py` in Blender, drawn line by line at the real sizes.

## Products (keychain designer)

Visitors type their words, pick font, colours, shape, size, thickness, surface and ring style, and turn the
result round in 3D. **Order** opens two steps: details (name, college, room, phone, terms), then payment: a QR code, the exact
total, and the receipt (photo, screenshot or PDF). Only when they confirm with a receipt is the order saved and you are notified.

- **Shop settings** (signed in, on Products): price, delivery per order, your payment QR and the open filament colours.
  Saved in Firestore `site/products` and `site/payment`. Until you change it there, the QR is `assets/img/payment-qr.jpg`.
- **Your side:** orders show in your **Inbox** under *Orders*. Open one for the **order sheet**: payment check with the
  receipt, 3D model, specification, delivery details, progress, and *Copy brief* / *Copy picture* for the Claude Code session
  that models the keychain in SolidCraft (the brief leaves out the customer's personal details).
- **Payment check:** a receipt picture can be faked. Look for the money in your own TNG history, then press *Payment received*.
- **Code:** `keychain-checkout.js` (order steps, settings, `COLLEGES` list), `keychain-order.js` (messages, order sheet).
  PDFs are read in the visitor's browser with `assets/vendor/pdfjs` (pdf.js 4.10.38, legacy build), loaded only when needed.
- **Colour list:** `COLOURS` in `assets/js/keychain.js`.
- **Terms:** `TERMS` in the same file.
- **Two lines, two fonts:** each line has its own font (`font`, `font2`; `f` and `g` in the link).
- **Special edition:** any line in the Johor lettering, `assets/fonts/keychain/johor.otf`, drawn by `tools/johor-font.mjs`.
- An order is a chat message whose id starts with `order-`, its receipt is `receipt-` with the same code; progress is kept in `orders` on the chat.
- **Fonts:** `FONTS` in the same file, plus a `.woff` in `assets/fonts/keychain/` and an `@font-face` at the end of
  `style.css`. All included fonts are open-licence (see `LICENSES.txt` there).
- **Sizes and surfaces:** `SHAPES` and `SURFACES` in `assets/js/keychain-shape.js`, in millimetres.
- `assets/vendor/keychain3d.js` is three.js + opentype.js, only loaded on this page. `tools/keychain-vendor.js` says how to rebuild it.

## Strava (Latest from Strava on Activities)

Netlify Functions (`netlify/functions/strava-*.mjs`) sync your Strava activities
every 30 minutes. Only activities set to "Everyone" on Strava are shown, as stats
only (no maps or coordinates).

Setup: create an API app at strava.com/settings/api (Authorization Callback
Domain: your Netlify domain), add `STRAVA_CLIENT_ID` and `STRAVA_CLIENT_SECRET`
as Netlify environment variables, then sign in on the site and press
**Connect Strava** on the Activities page. Tokens are stored in Firestore under
`strava/`, which browsers can't read.
