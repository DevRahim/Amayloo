# Amayloo Play House — Website & Staff Portal

Fast static website (Home, Gallery, About Us, Prices, Contact Us) hosted on **Netlify**. The staff portal is hidden from the menu and opens at `/staff`,
with a small backend (Netlify Functions + Netlify Blobs) for:

- Staff login (password protected)
- Child check-in: parent/guardian, child, package, phone, notes
- Live "who is playing now" list with remaining time, extend time, check out
- Today's visits and money collected
- Gallery photo upload, albums, captions, hide and delete
- Prices and packages, promotion banner, and coupon codes managed from the portal
- Messages from the Contact Us form

Nothing needs a paid service. Everything runs on Netlify's free tier for a small play area.

---

## 1. Project layout

```
netlify/lib/config.js      ← EDIT: business name, phone, address, prices, timings
netlify/functions/api.js   ← backend (login, check-in, gallery, contact)
public/                    ← website files (HTML, CSS, JS)
  index.html gallery.html about.html prices.html contact.html staff.html 404.html
  css/style.css  js/main.js (public site)  js/staff.js (staff portal)
netlify.toml               ← Netlify settings, redirects, security headers
deploy.sh                  ← one-command production deploy
```

## 2. Buy the domain `amayloo.com` (2–3 years)

You can buy from any registrar. Good options: **Cloudflare Registrar** (sells at cost, free WHOIS privacy),
Namecheap, GoDaddy, BigRock, Hostinger. Steps:

1. Search `amayloo.com` on the registrar and check it is available. (Our quick DNS check found no records,
   but that does not guarantee it is free. The registrar is the only reliable check.)
2. Choose registration period **2 years or 3 years**, and turn on auto-renew.
3. Pay and make sure the account email is one you control long term.
4. **You do not need an email plan.** Only the domain is bought. (Contact form messages are stored in the
   staff portal, so no email address is shown on the site.)

## 3. Create the Netlify site (free)

1. Create an account at https://app.netlify.com (free).
2. Install and log in from this folder:
   ```bash
   npm install
   npx netlify-cli login
   npx netlify-cli link        # choose "Create & configure a new site"
   ```
   (Or click **Add new site → Deploy manually** in the Netlify dashboard and drag the folder in.)
3. In the Netlify dashboard go to **Site configuration → Environment variables** and add:

   | Name | Value |
   |---|---|
   | `STAFF_PASSWORD` | A strong password for staff (share only with staff) |
   | `SESSION_SECRET` | A long random text, e.g. run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

4. Go to **Domain management → Add a domain** and add `amayloo.com`.
   Netlify shows the DNS records to add at your registrar (usually an `A` record and a `www` `CNAME`).
   Netlify then issues a free HTTPS certificate automatically. Also set `www.amayloo.com` to redirect to `amayloo.com`.

## 4. Deploy & edit the website

**Deploy to production** (run anytime after you change something):
```bash
./deploy.sh          # or: npm run deploy
```
Preview first without affecting the live site: `npm run deploy:preview`.

**Easiest long-term option:** push this folder to a GitHub repository and connect it in
Netlify (**Site configuration → Build & deploy → Link repository**). After that every `git push`
updates the site automatically.

**To change prices, timings, phone numbers:** edit `netlify/lib/config.js`, then deploy.
Prices on the website and the prices used at check-in come from this one file, so they always match.

**To change page text:** edit the files in `public/` (for example `public/about.html`), then deploy.
Search for `PLACEHOLDER` to find every value you still need to fill in.

## 5. Staff portal

- Open `https://amayloo.com/staff` and log in with `STAFF_PASSWORD`.
- **New check-in:** choose relation (Mother / Father / Parent / Guardian), parent's name and phone,
  child's name and age, and package. The timer starts immediately.
- **Who is playing:** shows each child, remaining minutes (yellow = 5 min or less, red = overtime),
  and buttons to add time (with the amount paid) or check out. Refreshes every 30 seconds.
- **Today's visits:** total visits, money collected and who is still playing.
- **Photos:** pick one or many photos from the phone or computer. They are resized in the browser,
  then uploaded. Give each an album (e.g. "Birthday parties") and an optional caption. Delete any photo.
- Staff stay logged in for 12 hours. Use **Log out** on shared devices.

## 6. Photo storage: what to use

**Google Photos cannot be used as a direct image source.** Google does not offer a free, public way for a
website to show images from a Google Photos album. Its share links open a Google web page, not image files,
and the Google Photos API no longer gives third-party apps access to existing albums.

So this project does the following:

- Photos are stored in **Netlify Blobs** (included with the free Netlify plan), and the staff upload them
  from the portal. This works well for a small gallery (up to a few hundred compressed photos).
- You can also add a **"View full album on Google Photos"** button: paste your Google Photos share link into
  `googlePhotosAlbum` in `netlify/lib/config.js`. Leave it empty to hide the button.

If the gallery becomes large (many hundreds of photos, or many visitors) you can move photo storage to
**Cloudinary** (free tier, has a generous image CDN). That is a small change in `api.js` and can be added later.

## 7. Speed and quality

- Plain HTML/CSS/JS, no frameworks, no external fonts or tracking scripts.
- Images load lazily, and staff photos are compressed to about 1600 px before upload.
- Long browser caching for CSS and JS, and security headers, are set in `netlify.toml`.
- The staff page is marked `noindex` so it does not appear in search results.
- Test speed after launch at https://pagespeed.web.dev using the live URL.

## 8. Data and privacy notes

- Visitor details (parent name, phone, child name and age) are personal data. Keep the staff password private,
  remove the staff access of anyone who leaves, and tell parents what you store.
- Visit records older than 2 days are not shown on the live list, but they are kept in the data store
  for records. Ask a developer if you want automatic deletion after a set period.
- Back up important records occasionally (for example, the daily totals from the "Today's visits" table).

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| Staff login says "Server not configured" | Set `STAFF_PASSWORD` and `SESSION_SECRET` in Netlify, then redeploy. |
| Prices or gallery do not show | Check the site is deployed with the `netlify/functions` folder; open `https://amayloo.com/api/config`. |
| "Image too large" on upload | The app resizes photos; very large files may still be rejected. Try a smaller photo. |
| Changes to the site are not visible | Run `./deploy.sh` again, then refresh with Ctrl+Shift+R. |

## 10. Run and test locally

```bash
npm install
npm run dev:local       # http://localhost:8888 (in-memory data, resets on restart)
npm run test:e2e        # in another terminal: 26 browser checks at phone size
```

- Local staff password: `amayloo-test` (override with `STAFF_PASSWORD=...`).
- `dev:local` uses an in-memory stand-in for Netlify Blobs (`tests/blobs-shim.mjs`). It is for testing only. Production uses real Netlify Blobs.
- `test:e2e` needs Playwright and a Chromium browser. Set `TEST_PHOTO` to any JPG/PNG to change the upload test image.
