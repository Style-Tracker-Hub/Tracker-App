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
| `index.html` | the page: sign-in, password change, the tabs |
| `config.js` | project URL and publishable key (public by design) |
| `style.css` | the look of the old Apps Script tracker |
| `app.css` | small additions for the new screens |
| `logo.png` | the official Ideas logo from the old tracker |
| `js/core.js` | connection, lists, tables, Excel download, remarks, comments, bell |
| `js/main.js` | start-up, sign-in, password change, idle sign-out, live updates |
| `js/styles.js` | Styles tab: list, KPI tiles, add / edit, projects, bulk import |
| `js/payments.js` | Payments tab: entry, merchandiser, QC, DN No, bulk upload |
| `js/approvals.js` | Approvals tab: decide, withdraw, history |
| `js/messages.js` | Messages tab: Admin conversations, announcements, groups |
| `js/admin.js` | Users, Settings and Activity Log (Admin side) |
| `vendor/` | supabase-js 2.120.1 and SheetJS 0.18.5 (Excel export), kept locally |

## Not in yet

- Invoice scan upload and download (needs the Google Drive Apps Script link).
- AI Assistant and charts.
