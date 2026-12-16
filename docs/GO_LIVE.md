# Go-live checklist (amayloo.in)

Work through this top to bottom before announcing the site to parents.

## 1. Accounts and security
- [ ] Turn on two-factor login for the **Netlify** account, the **Hostinger** account and your **GitHub** account.
- [ ] Keep Netlify and Hostinger access limited to people you trust. Anyone with these logins can read all visitor records.
- [ ] Set `STAFF_PASSWORD` in Netlify to **16 or more random characters** (the server refuses anything under 12). Store it in a password manager and share it only with staff.
- [ ] Set `SESSION_SECRET` in Netlify to a long random value, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never reuse it from another project.
- [ ] If the staff password ever leaks: change `STAFF_PASSWORD`, change `SESSION_SECRET`, and redeploy. Changing `SESSION_SECRET` signs out every device immediately.

## 2. Domain and HTTPS
- [ ] `amayloo.in` is attached to the Netlify site, and the DNS records are set at Hostinger.
- [ ] Open `https://amayloo.in` and `https://www.amayloo.in`. Both should load over HTTPS, and `www` should redirect to the main address.
- [ ] Netlify's "Force HTTPS" option is on.

## 3. Deploy and check the live site
- [ ] Deploy the latest code (`npm run deploy` or push to the connected branch).
- [ ] Open `https://amayloo.in/api/config`. It should show the packages, slots and site details.
- [ ] Log in at `https://amayloo.in/staff` with the new password.
- [ ] Check every public page on a **phone** and a **laptop**: Home, Gallery, About, Prices, Contact.
- [ ] Send one contact message and confirm it appears under **Messages** in the staff portal.
- [ ] Confirm the WhatsApp booking link opens the WhatsApp app on a real phone.

## 4. Content that must be real before launch
- [ ] Search the site for `PLACEHOLDER` and replace every value (hours, address, prices, GST wording).
- [ ] Prices in **Prices & offers** match what the desk will actually charge.
- [ ] Time slots in **Prices & offers** match your real opening times.
- [ ] Gallery: upload real photos of the play area, and hide any photo that shows a child's face without parent permission.
- [ ] Remove the test photo and test records from the live site (see section 5).

## 5. Test data
- [ ] Do not run test check-ins on the live site. Use a Netlify **deploy preview** for testing, if you have one.
- [ ] If test records were created on the live site, note them. The portal has no delete for check-in records yet, so ask for a delete option before relying on the data.

## 6. Privacy and records
- [ ] Put a short privacy note on the site: what is recorded (child name and age, parent name and phone, health notes), why, who can see it, and how long it is kept.
- [ ] Decide how long to keep visitor records and tell staff.
- [ ] Health notes are personal data. Staff should only record what is needed for safety.

## 7. Backups and monitoring
- [ ] There is no export of records yet. Decide if you need a CSV download before launch; it can be added.
- [ ] Check the **usage meter** in Netlify once a month (see `docs/REQUIREMENTS.md` and the storage notes in the chat).
- [ ] Keep a copy of the environment variables (not in the code) somewhere safe.

## 8. After launch
- [ ] Watch the Messages tab daily for the first week.
- [ ] Check the usage meter after the first month.
- [ ] Renew the domain before it expires (Hostinger shows the date).
