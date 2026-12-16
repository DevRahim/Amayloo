// End-to-end test of every feature, run in headless Chromium at phone size.
// Start the server first: npm run dev:local   (then: npm run test:e2e)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs";

const BASE = process.env.BASE_URL || "http://localhost:8888";
const PASSWORD = process.env.STAFF_PASSWORD || "amayloo-test";
const PHOTO = process.env.TEST_PHOTO || "/tmp/claude-0/s/525550925944/scratchpad/v2-home.png";
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const pageErrors = [];
page.on("pageerror", (e) => pageErrors.push(e.message));
// Expected 401s come from the deliberate wrong-password and bad-login tests; ignore only those
page.on("console", (m) => m.type() === "error" && !m.text().includes("401") && pageErrors.push(m.text()));

// Answer the browser prompts used by the "+ Time" button in order
let promptAnswers = [];
page.on("dialog", async (d) => {
  if (d.type() === "prompt") await d.accept(promptAnswers.shift() ?? "0");
  else if (d.type() === "confirm") await d.accept();
  else await d.accept();
});

// ---- Public pages ----
for (const [url, title] of [["/", "Amayloo"], ["/gallery.html", "Gallery"], ["/about.html", "About"], ["/prices.html", "Prices"], ["/contact.html", "Contact"]]) {
  const r = await page.goto(BASE + url, { waitUntil: "networkidle" });
  check(`page loads: ${url}`, r.status() === 200 && (await page.title()).includes(title));
}
await page.goto(BASE + "/prices.html", { waitUntil: "networkidle" });
const priceCards = await page.locator("#price-cards article").count();
check("prices show 4 packages from config", priceCards === 4, `found ${priceCards}`);

await page.goto(BASE + "/", { waitUntil: "networkidle" });
const navOk = await page.locator(".nav-links a").count();
check("nav has 5 links", navOk === 5, `found ${navOk}`);
check("staff login link is hidden from the public nav", (await page.locator('.nav-links a[href="/staff.html"]').count()) === 0);
check("promotion strip is absent when no promotion is set", (await page.locator(".promo-strip").count()) === 0);

// ---- Mobile menu opens and closes ----
await page.goto(BASE + "/", { waitUntil: "networkidle" });
const menuHiddenAtStart = !(await page.isVisible(".nav-links"));
await page.click(".nav-toggle");
const menuOpen = await page.isVisible(".nav-links");
check("mobile menu opens on hamburger tap", menuHiddenAtStart && menuOpen);

// ---- Contact form ----
await page.goto(BASE + "/contact.html", { waitUntil: "networkidle" });
const slotCount = await page.locator('#contact-form select[name=slot] option').count();
check("contact form lists staff time slots", slotCount > 1, `options=${slotCount}`);
// WhatsApp opens in the real app; in the test we only check the link is requested
await page.route("https://wa.me/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "ok" }));
const waRequest = page.waitForRequest((req) => req.url().startsWith("https://wa.me/"), { timeout: 8000 }).catch(() => null);
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
await page.fill('#contact-form input[name=name]', "Test Parent");
await page.fill('#contact-form input[name=phone]', "9876543210");
await page.fill('#contact-form input[name=kids]', "2");
await page.fill('#contact-form input[name=visitDate]', tomorrow);
await page.selectOption('#contact-form select[name=slot]', { index: 1 });
await page.fill('#contact-form textarea[name=message]', "Hi, what are your timings on Sunday?");
await page.click('#contact-form button[type=submit]');
await page.waitForSelector("#contact-msg:not(.hidden)");
check("contact form accepts valid message", (await page.textContent("#contact-msg")).includes("Thank you"));
const wa = await waRequest;
check("after sending, WhatsApp opens with the booking", !!wa && decodeURIComponent(wa.url()).includes("book a visit"), wa ? wa.url().slice(0, 60) : "no request");
check("WhatsApp link does not contain the parent's name or phone", !!wa && !wa.url().includes("Test+Parent") && !wa.url().includes("9876543210"));

await page.goto(BASE + "/contact.html", { waitUntil: "networkidle" });
await page.click('#contact-form button[type=submit]');
await page.waitForSelector("#contact-form .field-error", { timeout: 5000 });
const errCount = await page.locator("#contact-form .field-error").count();
check("contact form rejects empty fields with a message per field", errCount >= 3, `errors=${errCount}`);
check("required fields show an asterisk", (await page.locator("#contact-form .req").count()) >= 4);
await page.fill('#contact-form input[name=phone]', "12345");
await page.click('#contact-form button[type=submit]');
check("short phone number gets a clear message", (await page.textContent("#contact-form")).includes("valid phone number"));

// ---- Staff login ----
await page.goto(BASE + "/staff.html", { waitUntil: "networkidle" });
await page.fill('#login-form input[name=password]', "wrong-password");
await page.click('#login-form button[type=submit]');
await page.waitForSelector("#login-msg:not(.hidden)", { timeout: 8000 });
check("wrong password is rejected", (await page.textContent("#login-msg")).includes("Wrong password"));

await page.fill('#login-form input[name=password]', PASSWORD);
await page.click('#login-form button[type=submit]');
await page.waitForSelector("#dashboard:not(.hidden)", { timeout: 8000 });
check("correct password opens dashboard", true);

// Contact enquiry should show in staff portal
await page.waitForFunction(() => document.querySelector("#enquiry-body")?.textContent.includes("Test Parent"), null, { timeout: 8000 }).catch(() => {});
check("contact message appears in staff enquiries", (await page.textContent("#enquiry-body")).includes("Test Parent"));

// ---- Check-in ----
const toNum = (t) => Number(String(t).replace(/[^0-9]/g, "")) || 0;
const revenueBefore = toNum(await page.textContent("#t-revenue"));
await page.selectOption("#pkg", "60");
await page.selectOption('select[name=guardianRelation]', "Mother");
await page.fill('#checkin-form input[name=guardianName]', "Asha Sharma");
await page.fill('#checkin-form input[name=phone]', "9123456780");
await page.fill('#checkin-form input[name=childName]', "Aarav");
await page.fill('#checkin-form input[name=childAge]', "4");
await page.click('#checkin-form button[type=submit]');
await page.waitForSelector("#checkin-msg:not(.hidden)", { timeout: 8000 });
check("check-in succeeds", (await page.textContent("#checkin-msg")).includes("Aarav"));

await page.waitForFunction(() => document.querySelector("#active-body")?.textContent.includes("Aarav"), null, { timeout: 8000 });
const count1 = await page.textContent("#playing-count");
check("live list shows child with playing count 1", count1.trim() === "1" && (await page.textContent("#active-body")).includes("Aarav"), `count=${count1.trim()}`);
const remaining1 = await page.textContent("#active-body");
check("live list shows remaining minutes", /\d+ min left/.test(remaining1), (remaining1.match(/\d+ min left/) || ["-"])[0]);

// ---- Extend time (+ Time button: minutes then amount) ----
promptAnswers = ["30", "100"];
await page.click('#active-body button[data-act="extend"]');
await page.waitForTimeout(1200);
const remaining2 = (await page.textContent("#active-body")).match(/\d+ min left/)?.[0] || "";
const mins2 = parseInt(remaining2, 10);
check("+30 min extends remaining time (> 60 min)", mins2 > 60, remaining2);
const today1 = await page.textContent("#t-revenue");
const delta = toNum(today1) - revenueBefore;
check("collection rises by ₹250 package + ₹100 extra = ₹350", delta === 350, "delta=" + delta);

// ---- Coupon: create in Prices & offers, then use at check-in ----
await page.click('.tab[data-tab="pricing"]');
await page.fill('#coupon-form input[name=code]', "e2e10");
await page.fill('#coupon-form input[name=value]', "10");
await page.click('#coupon-form button[type=submit]');
await page.waitForSelector("#coupon-msg:not(.hidden)", { timeout: 8000 });
check("coupon saves", (await page.textContent("#coupon-msg")).includes("E2E10"));
await page.waitForFunction(() => document.querySelector("#coupon-body")?.textContent.includes("E2E10"), null, { timeout: 8000 }).catch(() => {});
check("coupon shows in the list", (await page.textContent("#coupon-body")).includes("E2E10"));

await page.click('.tab[data-tab="desk"]');
await page.selectOption("#pkg", "60");
await page.fill('#checkin-form input[name=couponCode]', "e2e10");
await page.click('#check-coupon');
await page.waitForFunction(() => document.querySelector("#coupon-preview")?.textContent.includes("applies"), null, { timeout: 8000 }).catch(() => {});
check("coupon preview shows the discounted price", (await page.textContent("#coupon-preview")).includes("₹225"), await page.textContent("#coupon-preview"));
await page.fill('#checkin-form input[name=guardianName]', "Coupon Parent");
await page.fill('#checkin-form input[name=phone]', "9000000001");
await page.fill('#checkin-form input[name=childName]', "Coupon Kid");
await page.click('#checkin-form button[type=submit]');
await page.waitForSelector("#checkin-msg:not(.hidden)", { timeout: 8000 });
check("check-in with coupon collects the discounted amount", (await page.textContent("#checkin-msg")).includes("₹225"), await page.textContent("#checkin-msg"));

// ---- Gallery upload ----
fs.existsSync(PHOTO) || (() => { throw new Error("test photo missing: " + PHOTO); })();
await page.click('.tab[data-tab="gallery"]');
await page.setInputFiles('#photo-input', PHOTO); // hidden picker, same as clicking the drop zone
await page.fill('#photo-form input[name=album]', "Test album");
await page.fill('#photo-form input[name=caption]', "E2E photo");
await page.click('#photo-form button[type=submit]');
await page.waitForSelector('#photo-msg:not(.hidden)', { timeout: 30000 });
check("photo upload succeeds", (await page.textContent("#photo-msg")).includes("uploaded"));
await page.waitForFunction(() => document.querySelectorAll("#photo-admin img").length >= 1, null, { timeout: 8000 }).catch(() => {});
check("uploaded photo appears in staff gallery admin", (await page.locator("#photo-admin img").count()) >= 1);

await page.goto(BASE + "/gallery.html", { waitUntil: "networkidle" });
const pubImgs = await page.locator("#gallery-grid img").count();
check("uploaded photo appears on public gallery", pubImgs >= 1, `images=${pubImgs}`);
const filters = await page.locator("#album-filters button").allTextContents();
check("album filter shows uploaded album", filters.includes("Test album"), filters.join(", "));

// ---- Check out ----
await page.goto(BASE + "/staff.html", { waitUntil: "networkidle" });
await page.waitForSelector("#dashboard:not(.hidden)", { timeout: 8000 }).catch(() => {});
// session survives reload (token in sessionStorage)
check("session persists after reload", await page.isVisible("#dashboard"));
await page.waitForFunction(() => document.querySelector("#active-body")?.textContent.includes("Aarav"), null, { timeout: 8000 });
for (let guard = 0; guard < 10 && (await page.locator('#active-body button[data-act="checkout"]').count()) > 0; guard++) {
  await page.locator('#active-body button[data-act="checkout"]').first().click();
  await page.waitForTimeout(800);
}
await page.waitForFunction(() => document.querySelector("#playing-count")?.textContent.trim() === "0", null, { timeout: 8000 });
check("check out removes child from playing list", (await page.textContent("#playing-count")).trim() === "0");
check("today's log shows the visit as left", (await page.textContent("#today-body")).includes("Left"));

// ---- Logout ----
await page.click("#logout-btn");
await page.waitForSelector("#login-box:not(.hidden)", { timeout: 5000 });
check("logout returns to login screen", true);

check("no JavaScript errors on pages", pageErrors.length === 0, pageErrors.length ? pageErrors.slice(0, 3).join(" | ") : "");

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
