# Style Tracker web app

Plain HTML, CSS and JavaScript. No build step. It talks to the Supabase project
`Salt-Style-Hub` with the public (publishable) key in `config.js`; every change goes
through a database function that checks the user's rights again, and Row Level
Security limits what each user can read.

## Open it

- **On a computer:** open `index.html` in Chrome or Edge (double-click). Signing in needs internet.
- **For the team:** upload the whole `web` folder to a static host (Netlify Drop,
  Cloudflare Pages or GitHub Pages) and share the link.

## Files

| File | What it does |
|---|---|
| `index.html` | the old tracker's page, as it was: sign-in, password change, the tabs (plus a Season picker and an Admin Settings tab) |
| `config.js` | project URL and publishable key (public by design) |
| `style.css` | the old Apps Script tracker's CSS, unchanged |
| `app.css` | only the Season picker and the Settings tab |
| `logo.png` | the official Ideas logo from the old tracker |
| `js/core.js` | connection to Supabase, shared lists and small helpers |
| `js/tracker.js` | the old tracker's own screen code, unchanged except that its server calls go to `bridge.js` |
| `js/bridge.js` | answers each old server call (`getBootstrap`, `updateStyle`, `savePayment`, ...) from Supabase, in the old shapes |
| `js/settings.js` | Admin Settings tab: seasons, process steps, approval rules, factories |
| `vendor/` | supabase-js 2.120.1, kept locally (the old tracker builds its own Excel files) |

## Not in yet

- Invoice scan upload and download (needs the Google Drive Apps Script link).
- AI Assistant and charts.
