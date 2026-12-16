# Amayloo Play House: Requirements and Status

Read this first in any new session. It lists what the client asked for, what is built, what is still pending, and how to run the project.

## 1. Business goal
- Amayloo Play House is a new play area for young children.
- The website must be fast and well tuned, with the usual pages a play area website has.
- Staff must be able to check in children, track time, and manage a photo gallery without technical help.
- The client edits the site themselves and deploys with a simple script.

## 2. Domain and hosting
- Domain: `amayloo.com`. Register for 2 or 3 years at any registrar (Cloudflare Registrar, Namecheap, GoDaddy, and others are fine). Auto-renew on.
- **No email hosting.** The client only needs the domain. Contact messages are stored in the staff portal, and no email address is shown on the site.
- Hosting: Netlify (free tier), with a static site plus Netlify Functions and Netlify Blobs for data.

## 3. Website pages (English only)
| Page | File | Purpose |
|---|---|---|
| Home | `public/index.html` | Hero, why parents love us, popular packages, gallery preview, visit CTAs |
| Gallery | `public/gallery.html` | Photos by album, lightbox, optional "View full album on Google Photos" button |
| About Us | `public/about.html` | Story (placeholder), promise, house rules |
| Prices | `public/prices.html` | Package cards from config, price notes |
| Contact Us | `public/contact.html` | Phone, WhatsApp, address, hours, contact form with honeypot |
| Staff portal (hidden) | `public/staff.html` at `/staff` | Not linked from the public site; staff type `/staff` in the browser (see section 4) |
| 404 | `public/404.html` | Not-found page |

- Mobile menu (hamburger) on small screens.
- Security headers and a Content Security Policy in `netlify.toml`. No inline scripts or styles.
- Google Photos cannot be used as a direct image source. Its share link is a web page, and the Google Photos API does not give third-party apps access to existing albums. The workaround is a button that opens the client's Google Photos album.

## 4. Staff portal (`/staff.html`)
Login uses one staff password (`STAFF_PASSWORD`). The session lasts 12 hours.

- **Check-in:** relation (Mother, Father, Parent, Guardian, Other), parent or guardian name, phone, child name, child age, package, notes. The timer starts at once.
- **Who is playing now:** each child, start and end time, minutes left (yellow at 5 minutes or less, red when over time), with buttons to add time (minutes plus amount paid) and to check out. Auto-refreshes every 30 seconds.
- **Today:** visits, money collected, and children still playing, with a log table.
- **Gallery admin:** upload one or many photos (resized in the browser to about 1600 px), edit caption and album, hide a photo from the website without deleting it, or delete it.
- **Prices & offers (staff-managed):** edit package names, minutes, prices, descriptions, on-sale flag and the "Most popular" badge. Saved prices are what the website shows and what the desk charges. Falls back to `netlify/lib/config.js` until staff save once.
- **Promotion banner:** a line of text shown across the top of the public site, turned on and off by staff.
- **Coupon codes:** percent or fixed-amount codes with a minimum package price, expiry date, max uses and an on/off switch. Staff check a code at the desk before check-in; the server re-checks it and counts each use. Past check-ins keep their saved discount.
- **Enquiries:** messages from the Contact page.
- Staff pages are marked `noindex`.

## 5. Packages and prices (PLACEHOLDER until the client confirms)
Defined in `netlify/lib/config.js`. The server uses the same values, so prices shown and prices charged match.

| Package | Minutes | Price (₹) |
|---|---|---|
| 30 Minutes | 30 | 150 |
| 1 Hour (most popular) | 60 | 250 |
| 2 Hours | 120 | 400 |
| Full Day Pass | 600 | 700 |

Price notes: socks mandatory, parents stay on premises, extra time at the counter, prices inclusive of GST (to confirm).

## 6. Language
- Initially the client asked for Hindi and English. Later the client asked for **English only**. Current state: English only. Hindi text and the language toggle were removed.

## 7. Architecture
```
netlify/lib/config.js      business details, packages, price notes (EDIT THIS)
netlify/functions/api.js   API: config, gallery, photo, contact, staff/*
public/                    static website (HTML, css/style.css, js/main.js, js/staff.js)
netlify.toml               build, /api redirect, headers, caching
deploy.sh                  production deploy script
scripts/dev-server.mjs     local server (static + API, in-memory data)
tests/blobs-shim.mjs       in-memory stand-in for Netlify Blobs (local only)
tests/e2e.mjs              browser end-to-end tests (Playwright, phone size)
README.md                  setup, deploy and client guide
```

### API routes
- Public: `GET /api/config`, `GET /api/gallery`, `GET /api/photo/:id`, `POST /api/contact`
- Staff (Bearer token): `POST /api/staff/login`, `GET /api/staff/settings`, `POST /api/staff/packages`, `POST /api/staff/promo`, `GET /api/staff/coupons`, `POST /api/staff/coupon`, `POST /api/staff/coupon/delete`, `POST /api/staff/coupon/check`, `POST /api/staff/checkin` (optional `couponCode`), `POST /api/staff/extend`, `POST /api/staff/checkout`, `GET /api/staff/active`, `GET /api/staff/today`, `GET /api/staff/photos`, `POST /api/staff/photo`, `POST /api/staff/photo/update`, `POST /api/staff/photo/delete`, `GET /api/staff/enquiries`

### Data
- Netlify Blobs stores: `amayloo-data` (sessions, enquiries) and `amayloo-photos` (photos with metadata).
- Session keys are day-based (`sessions/YYYY-MM-DD/<id>`), and the time zone is Asia/Kolkata.
- The live list shows today and yesterday only.

## 8. Environment variables (set in Netlify, never in git)
- `STAFF_PASSWORD`: staff password
- `SESSION_SECRET`: long random text used to sign tokens

Local development uses `amayloo-test` as the password, with a built-in fallback secret.

## 9. How to run and test
```bash
npm install
npm run dev:local        # http://localhost:8888, in-memory data, resets on restart
npm run test:e2e         # 27 browser checks at phone size (server must be running)
npm run deploy:preview   # Netlify preview link (needs netlify-cli login)
npm run deploy           # production deploy (./deploy.sh)
```
- Staff login locally: http://localhost:8888/staff.html with password `amayloo-test`.
- The Termux (Android) static preview only serves pages. Prices, gallery, and staff features need the backend, which needs the dev server or Netlify.

## 10. Status
**Done (in code, tested locally):**
- All pages, bilingual removed (English only), mobile menu
- Staff login, check-in, live list, extend time, check-out, today's log
- Gallery upload, album filter, lightbox, delete
- Contact form and enquiries in staff portal
- Local dev server, in-memory storage, 27 end-to-end checks passing
- README and deploy scripts

**Pending (needs the client):**
- Real phone number, WhatsApp number, address, Google Maps link, timings
- Real prices and package names (currently placeholders)
- About Us story
- Optional Google Photos album link
- Confirm GST wording on the prices page

**Pending (needs the owner / account action):**
- Buy `amayloo.com` at a registrar
- Netlify: create the site, set `STAFF_PASSWORD` and `SESSION_SECRET`, run deploy, add the custom domain, and optionally connect the GitHub repo for auto-deploy
- GitHub repo `DevRahim/Amayloo` is currently **public**. Change to private in Settings if the code should not be visible.
- The cloud session cannot see the owner's laptop folder `Amayloo` (Remote Control reports "not available for cloud sessions"). Work continues in `/home/user/amayloo` in the cloud, and the laptop gets changes with `git pull`.

**Known limitations:**
- Local dev data is in memory and resets when the server restarts.
- Photos are stored in Netlify Blobs. For a very large gallery, Cloudinary (free tier) is a later option.
- Visit records older than two days are kept but not shown on the live list.

## 11. Next steps (suggested order)
1. Client supplies real details. Fill the `PLACEHOLDER` values in `netlify/lib/config.js` and `about.html`.
2. Buy the domain, create the Netlify site, set environment variables, deploy, and attach `amayloo.com`.
3. Client does manual testing from the checklist in `README.md`.
4. Fix anything found, add more checks to `tests/e2e.mjs` for new features, and deploy again.

## 12. Working conventions
- Commits end with the Co-Authored-By and Claude-Session trailers.
- Keep English in the UI and in this file.
- Never commit secrets. `.env` is git-ignored.
