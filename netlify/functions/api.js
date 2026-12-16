// Amayloo Play House — API (Netlify Function)
// Routes are reached through /api/* (see netlify.toml).
// Data lives in Netlify Blobs (built into Netlify, no extra account needed).
//
// Keys in the "amayloo-data" store:
//   settings/packages      packages shown and sold (overrides netlify/lib/config.js when saved by staff)
//   settings/promo         promotion banner on the public site
//   coupon/<CODE>          discount codes
//   gallery/<photoId>      caption / album / hidden overrides for a gallery photo
//   sessions/<day>/<id>    check-in records
//   enquiry/<id>           contact form messages

import { connectLambda, getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { SITE, PACKAGES, PRICE_NOTES } from "../lib/config.js";

const TZ = "Asia/Kolkata";
const SESSION_HOURS = 12;               // staff stays logged in for 12 hours
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB per photo after decoding
const IMAGE_TYPES = { jpeg: "image/jpeg", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------- helpers ----------
const json = (statusCode, body) => ({
  statusCode,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  body: JSON.stringify(body),
});

const dayKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date); // YYYY-MM-DD

const newId = (day) => `${day}_${crypto.randomBytes(5).toString("hex")}`;
const clean = (v, max = 100) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const whole = (v, min, max) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const sign = (data) => crypto.createHmac("sha256", process.env.SESSION_SECRET).update(data).digest("hex");

// Tokens carry a version number. Logging out (or changing it) makes every older token invalid at once.
const sessionVersion = async () => Number((await data().get("settings/sessionVersion", { type: "json" })) || 0);

async function makeToken() {
  const exp = String(Date.now() + SESSION_HOURS * 3600 * 1000);
  const ver = String(await sessionVersion());
  return `${exp}.${ver}.${sign(`${exp}.${ver}`)}`;
}

async function checkToken(token) {
  if (!token || !process.env.SESSION_SECRET) return false;
  const [exp, ver, sig] = token.split(".");
  if (!exp || !ver || !sig) return false;
  const good = sign(`${exp}.${ver}`);
  if (sig.length !== good.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  if (Number(exp) <= Date.now()) return false;
  return Number(ver) === (await sessionVersion());
}

// Simple counter-based rate limit. Keys hold a hash of the visitor's IP (never the raw IP).
async function allowRequest(scope, ip, max, windowMs) {
  const bucket = Math.floor(Date.now() / windowMs);
  const who = crypto.createHash("sha256").update(`${ip}|${process.env.SESSION_SECRET || ""}`).digest("hex").slice(0, 24);
  const key = `ratelimit/${scope}/${who}/${bucket}`;
  const store = data();
  const used = Number((await store.get(key, { type: "json" })) || 0);
  if (used >= max) return false;
  await store.setJSON(key, used + 1);
  return true;
}

const SESSION_ID_RE = /^\d{4}-\d{2}-\d{2}_[a-f0-9]{10}$/;

const samePassword = (given, real) => {
  const a = Buffer.from(String(given ?? "")), b = Buffer.from(String(real ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Default ("eventual") consistency: strong reads need an extra URL this function setup does not provide.
// Effect: a logout or price change can take up to about a minute to show on every page.
const data = () => getStore({ name: "amayloo-data" });
const photos = () => getStore({ name: "amayloo-photos" });

// Fetch all sessions for a given day (YYYY-MM-DD)
async function sessionsForDay(day) {
  const store = data();
  const { blobs } = await store.list({ prefix: `sessions/${day}/` });
  return Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
}

async function listJson(prefix) {
  const store = data();
  const { blobs } = await store.list({ prefix });
  return (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
}

// ---------- packages (staff-managed, with config as the starting point) ----------
async function getPackages() {
  const saved = await data().get("settings/packages", { type: "json" });
  return saved?.length ? saved : PACKAGES.map((p) => ({ active: true, ...p }));
}

function validatePackages(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 12) return { error: "Keep between 1 and 12 packages." };
  const out = [];
  for (const raw of list) {
    const name = clean(raw.name, 40);
    const minutes = whole(raw.minutes, 5, 1440);
    const price = whole(raw.price, 0, 100000);
    if (!name) return { error: "Every package needs a name." };
    if (minutes === null) return { error: `"${name}": minutes must be between 5 and 1440.` };
    if (price === null) return { error: `"${name}": price must be between 0 and 100000.` };
    out.push({
      id: clean(raw.id, 30).replace(/[^a-z0-9-]/gi, "") || `p${crypto.randomBytes(3).toString("hex")}`,
      name,
      minutes,
      price,
      description: clean(raw.description, 140),
      active: raw.active !== false,
      popular: false,
    });
  }
  // only one package can carry the "most popular" badge (the first one flagged)
  const popularIdx = list.findIndex((p) => p.popular);
  out.forEach((p, i) => { p.popular = i === popularIdx; });
  if (new Set(out.map((p) => p.id)).size !== out.length) return { error: "Package ids must be unique." };
  return { packages: out };
}

// ---------- About page text (staff-managed) ----------
const DEFAULT_ABOUT = {
  intro: "Run by a founder with more than 10 years of experience in children's play areas and parties.",
  story: "Amayloo Play House was created to give little children a safe, bright and joyful place to run, climb, jump and make new friends. Whether it is a free afternoon, a weekend outing or a birthday celebration, we want every visit to feel warm, easy and full of fun.",
  founder: "Our founder has spent more than 10 years running children's play areas and organising parties. That experience taught us what young children need to feel safe and happy, and what busy parents need from a visit. It shapes everything here, from how our play areas are set up to how our team looks after every child.",
  promise: "Our trained staff keep a close eye on every child at all times. We keep the play area clean, check the equipment every day, and ask parents to tell us about any allergies or health needs before play begins.",
};

async function getAbout() {
  const saved = await data().get("settings/about", { type: "json" });
  return saved && saved.story ? { ...DEFAULT_ABOUT, ...saved } : DEFAULT_ABOUT;
}

function validateAbout(input) {
  const out = {};
  for (const [key, max] of [["intro", 200], ["story", 600], ["founder", 600], ["promise", 400]]) {
    out[key] = clean(input?.[key], max);
  }
  if (!out.intro) return { error: "Write the short summary under the heading." };
  if (!out.story) return { error: "Write the story paragraph." };
  if (!out.founder) return { error: "Write the founder paragraph." };
  return { about: out };
}

// ---------- "Good to know" notes on the prices page (staff-managed) ----------
async function getNotes() {
  const saved = await data().get("settings/priceNotes", { type: "json" });
  return Array.isArray(saved) && saved.length ? saved : PRICE_NOTES;
}

function validateNotes(list) {
  if (!Array.isArray(list)) return { error: "Send the notes as a list." };
  const out = list.map((s) => clean(s, 200)).filter(Boolean);
  if (out.length < 1 || out.length > 12) return { error: "Keep between 1 and 12 notes." };
  return { notes: out };
}

// ---------- visit time slots (staff-managed, shown in the contact form dropdown) ----------
const DEFAULT_SLOTS = ["10:00 AM", "11:00 AM", "12:00 PM", "2:00 PM", "3:00 PM", "4:00 PM", "5:00 PM", "6:00 PM", "7:00 PM"];

async function getSlots() {
  const saved = await data().get("settings/slots", { type: "json" });
  return Array.isArray(saved) && saved.length ? saved : DEFAULT_SLOTS;
}

function validateSlots(list) {
  if (!Array.isArray(list)) return { error: "Send the slots as a list." };
  const out = [...new Set(list.map((s) => clean(s, 30)).filter(Boolean))];
  if (out.length < 1 || out.length > 30) return { error: "Keep between 1 and 30 time slots." };
  return { slots: out };
}

// ---------- coupons ----------
const normaliseCode = (code) => clean(code, 20).toUpperCase().replace(/\s+/g, "");

// Returns { discount, finalAmount } or { error }. Pure check, no writes.
function priceCoupon(coupon, price, today) {
  if (!coupon) return { error: "That code does not exist." };
  if (!coupon.active) return { error: "This code is not active." };
  if (coupon.expiresOn && today > coupon.expiresOn) return { error: "This code has expired." };
  if (coupon.maxUses && (coupon.uses || 0) >= coupon.maxUses) return { error: "This code has been fully used." };
  if (price < (coupon.minAmount || 0)) return { error: `Needs a package of at least ₹${coupon.minAmount}.` };
  const discount = coupon.type === "percent"
    ? Math.floor((price * coupon.value) / 100)
    : Math.min(coupon.value, price);
  return { discount, finalAmount: price - discount };
}

// ---------- gallery ----------
// Public gallery hides hidden photos; staff see all of them.
async function loadPhotos({ includeHidden }) {
  const store = photos();
  const { blobs } = await store.list({ prefix: "photo/" });
  const overrides = data();
  const found = await Promise.all(
    blobs.map(async (b) => {
      const meta = await store.getMetadata(b.key);
      if (!meta) return null; // photo deleted mid-request
      const id = b.key.slice(6);
      const edit = (await overrides.get(`gallery/${id}`, { type: "json" })) || {};
      if (edit.hidden && !includeHidden) return null; // hidden photos are not listed publicly
      return { id, ...meta.metadata, caption: edit.caption ?? meta.metadata.caption, album: edit.album ?? meta.metadata.album, hidden: !!edit.hidden };
    })
  );
  const items = found.filter(Boolean).filter((p) => includeHidden || !p.hidden);
  items.sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
  return items;
}

// ---------- handler ----------
export const handler = async (event) => {
  // Lambda-style functions must hand the Blobs settings over first, or every store call fails
  connectLambda(event);
  try {
    const parts = event.path.split("/").filter(Boolean);
    const route = parts.slice(parts.indexOf("api") + 1).join("/");
    const method = event.httpMethod;
    let body;
    try {
      body = event.body ? JSON.parse(event.body) : {};
    } catch {
      return json(400, { error: "Bad request: the data could not be read." });
    }
    const token = (event.headers.authorization || "").replace(/^Bearer\s+/i, "");
    const ip = event.headers["x-nf-client-connection-ip"] || event.headers["x-forwarded-for"] || "local";

    // ----- public routes -----
    if (method === "GET" && route === "config") {
      const packages = (await getPackages()).filter((p) => p.active !== false);
      const promo = (await data().get("settings/promo", { type: "json" })) || { enabled: false, text: "" };
      return json(200, {
        site: SITE,
        packages,
        priceNotes: await getNotes(),
        about: await getAbout(),
        slots: await getSlots(),
        promo: promo.enabled && promo.text ? { text: promo.text } : null,
      });
    }

    if (method === "GET" && route === "gallery") {
      return json(200, { photos: await loadPhotos({ includeHidden: false }) });
    }

    if (method === "GET" && route.startsWith("photo/")) {
      const id = route.slice(6);
      if (!/^[a-z0-9]+$/i.test(id)) return json(400, { error: "Bad photo id" });
      // A hidden photo is not published, even to someone who knows its link
      const edit = await data().get(`gallery/${id}`, { type: "json" });
      if (edit?.hidden) return json(404, { error: "Not found" });
      const result = await photos().getWithMetadata(`photo/${id}`, { type: "arrayBuffer" });
      if (!result) return json(404, { error: "Not found" });
      return {
        statusCode: 200,
        headers: {
          "content-type": result.metadata?.type || "image/jpeg",
          "cache-control": "public, max-age=31536000, immutable",
        },
        isBase64Encoded: true,
        body: Buffer.from(result.data).toString("base64"),
      };
    }

    if (method === "POST" && route === "contact") {
      if (body.website) return json(200, { ok: true }); // honeypot: bots fill this hidden field
      const name = clean(body.name, 80), phone = clean(body.phone, 20), message = clean(body.message, 1000);
      if (!name || phone.replace(/\D/g, "").length < 10 || !message) {
        return json(400, { error: "Please enter name, a valid phone number and a message." });
      }
      // At most 5 messages per IP per hour, so the form cannot be flooded
      if (!(await allowRequest("contact", ip, 5, 3600000))) {
        return json(429, { error: "Too many messages from you in the last hour. Please call us instead." });
      }
      // Optional visit booking: a date (today or later) and a slot from the staff-managed list
      const visitDate = String(body.visitDate || "");
      const slot = clean(body.slot, 30);
      const kids = whole(body.kids, 1, 20);
      if (visitDate || slot) {
        if (!DAY_RE.test(visitDate) || visitDate < dayKey()) return json(400, { error: "Choose a visit date from today onwards." });
        if (!(await getSlots()).includes(slot)) return json(400, { error: "Choose a time slot from the list." });
        if (kids === null) return json(400, { error: "Enter how many children (1 to 20)." });
      }
      const id = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      await data().setJSON(`enquiry/${id}`, {
        id, name, phone, message, reason: clean(body.reason, 40), createdAt: Date.now(),
        visitDate, slot, kids: kids ?? null,
      });
      return json(200, { ok: true });
    }

    // ----- staff login -----
    if (method === "POST" && route === "staff/login") {
      if (!process.env.STAFF_PASSWORD || !process.env.SESSION_SECRET) {
        return json(500, { error: "Server not configured: set STAFF_PASSWORD and SESSION_SECRET in Netlify." });
      }
      if (process.env.STAFF_PASSWORD.length < 12) {
        return json(500, { error: "Server not configured: STAFF_PASSWORD must be at least 12 characters." });
      }
      // At most 10 login attempts per IP every 15 minutes
      if (!(await allowRequest("login", ip, 10, 15 * 60000))) {
        return json(429, { error: "Too many attempts. Please wait 15 minutes and try again." });
      }
      await new Promise((r) => setTimeout(r, 800)); // slows down password guessing
      if (!samePassword(body.password, process.env.STAFF_PASSWORD)) {
        return json(401, { error: "Wrong password" });
      }
      return json(200, { token: await makeToken() });
    }

    // ----- everything below needs a logged-in staff member -----
    if (route.startsWith("staff/") && !(await checkToken(token))) {
      return json(401, { error: "Please log in again" });
    }

    if (method === "POST" && route === "staff/logout") {
      // Ending a session revokes every token issued before it
      const next = (await sessionVersion()) + 1;
      await data().setJSON("settings/sessionVersion", next);
      return json(200, { ok: true });
    }

    // Staff-only photo preview (the public photo link does not show hidden photos)
    if (method === "GET" && route.startsWith("staff/preview/")) {
      const id = route.slice("staff/preview/".length);
      if (!/^[a-z0-9]+$/i.test(id)) return json(400, { error: "Bad photo id" });
      const result = await photos().getWithMetadata(`photo/${id}`, { type: "arrayBuffer" });
      if (!result) return json(404, { error: "Not found" });
      return {
        statusCode: 200,
        headers: { "content-type": result.metadata?.type || "image/jpeg", "cache-control": "no-store" },
        isBase64Encoded: true,
        body: Buffer.from(result.data).toString("base64"),
      };
    }

    if (method === "GET" && route === "staff/settings") {
      const promo = (await data().get("settings/promo", { type: "json" })) || { enabled: false, text: "" };
      return json(200, { packages: await getPackages(), promo, slots: await getSlots(), priceNotes: await getNotes(), about: await getAbout() });
    }

    if (method === "POST" && route === "staff/about") {
      const v = validateAbout(body);
      if (v.error) return json(400, { error: v.error });
      await data().setJSON("settings/about", v.about);
      return json(200, { about: v.about });
    }

    if (method === "POST" && route === "staff/notes") {
      const v = validateNotes(body.notes);
      if (v.error) return json(400, { error: v.error });
      await data().setJSON("settings/priceNotes", v.notes);
      return json(200, { notes: v.notes });
    }

    if (method === "POST" && route === "staff/packages") {
      const v = validatePackages(body.packages);
      if (v.error) return json(400, { error: v.error });
      await data().setJSON("settings/packages", v.packages);
      return json(200, { packages: v.packages });
    }

    if (method === "POST" && route === "staff/slots") {
      const v = validateSlots(body.slots);
      if (v.error) return json(400, { error: v.error });
      await data().setJSON("settings/slots", v.slots);
      return json(200, { slots: v.slots });
    }

    if (method === "POST" && route === "staff/promo") {
      const promo = { enabled: !!body.enabled, text: clean(body.text, 140) };
      if (promo.enabled && !promo.text) return json(400, { error: "Write the promotion text before turning it on." });
      await data().setJSON("settings/promo", promo);
      return json(200, { promo });
    }

    if (method === "GET" && route === "staff/coupons") {
      const list = (await listJson("coupon/")).sort((a, b) => b.createdAt - a.createdAt);
      return json(200, { coupons: list });
    }

    if (method === "POST" && route === "staff/coupon") {
      const code = normaliseCode(body.code);
      if (!/^[A-Z0-9-]{3,20}$/.test(code)) return json(400, { error: "Code must be 3-20 letters, numbers or dashes." });
      const type = body.type === "flat" ? "flat" : "percent";
      const value = whole(body.value, 1, type === "percent" ? 100 : 100000);
      if (value === null) return json(400, { error: type === "percent" ? "Percent must be 1-100." : "Amount must be 1 or more." });
      const minAmount = whole(body.minAmount ?? 0, 0, 100000);
      const maxUses = whole(body.maxUses ?? 0, 0, 100000);
      if (minAmount === null || maxUses === null) return json(400, { error: "Check the minimum amount and max uses." });
      const expiresOn = String(body.expiresOn || "");
      if (expiresOn && !DAY_RE.test(expiresOn)) return json(400, { error: "Expiry must be a date." });

      const store = data();
      const existing = await store.get(`coupon/${code}`, { type: "json" });
      const coupon = {
        code, type, value, minAmount, maxUses, expiresOn,
        active: !!body.active,
        uses: existing?.uses || 0,
        createdAt: existing?.createdAt || Date.now(),
      };
      await store.setJSON(`coupon/${code}`, coupon);
      return json(200, { coupon });
    }

    if (method === "POST" && route === "staff/coupon/delete") {
      const code = normaliseCode(body.code);
      await data().delete(`coupon/${code}`);
      return json(200, { ok: true });
    }

    if (method === "POST" && route === "staff/coupon/check") {
      const pkg = (await getPackages()).find((p) => p.id === body.packageId);
      if (!pkg) return json(400, { error: "Choose a valid package" });
      const coupon = await data().get(`coupon/${normaliseCode(body.code)}`, { type: "json" });
      const r = priceCoupon(coupon, pkg.price, dayKey());
      if (r.error) return json(200, { valid: false, error: r.error, price: pkg.price });
      return json(200, { valid: true, price: pkg.price, discount: r.discount, finalAmount: r.finalAmount });
    }

    if (method === "POST" && route === "staff/checkin") {
      const pkg = (await getPackages()).find((p) => p.id === body.packageId && p.active !== false);
      const childName = clean(body.childName, 60), guardianName = clean(body.guardianName, 60);
      const phone = clean(body.phone, 20);
      if (!pkg) return json(400, { error: "Choose a valid package" });
      if (!childName || !guardianName) return json(400, { error: "Child name and parent/guardian name are required" });
      if (phone.replace(/\D/g, "").length < 10) return json(400, { error: "Enter a valid phone number" });

      const now = Date.now();
      const day = dayKey(new Date(now));

      // Optional coupon: validated here on the server, never trusted from the browser
      let couponCode = "", discount = 0;
      const code = normaliseCode(body.couponCode);
      if (code) {
        const store = data();
        const coupon = await store.get(`coupon/${code}`, { type: "json" });
        const r = priceCoupon(coupon, pkg.price, day);
        if (r.error) return json(400, { error: `Coupon ${code}: ${r.error}` });
        couponCode = code;
        discount = r.discount;
        await store.setJSON(`coupon/${code}`, { ...coupon, uses: (coupon.uses || 0) + 1 });
      }

      const id = newId(day);
      const record = {
        id,
        createdAt: now,
        startAt: now,
        endAt: now + pkg.minutes * 60000,
        packageId: pkg.id,
        packageName: pkg.name,
        minutes: pkg.minutes,
        listPrice: pkg.price,
        couponCode,
        discount,
        amount: pkg.price - discount,
        guardianRelation: clean(body.guardianRelation, 20) || "Parent",
        guardianName,
        phone,
        childName,
        childAge: clean(body.childAge, 10),
        notes: clean(body.notes, 200),
        checkedOutAt: null,
      };
      await data().setJSON(`sessions/${day}/${id}`, record);
      return json(201, { session: record });
    }

    if (method === "POST" && route === "staff/extend") {
      if (!SESSION_ID_RE.test(body.id || "")) return json(400, { error: "Bad session id" });
      const day = String(body.id || "").split("_")[0];
      const key = `sessions/${day}/${body.id}`;
      const store = data();
      const rec = await store.get(key, { type: "json" });
      if (!rec) return json(404, { error: "Session not found" });
      if (rec.checkedOutAt) return json(400, { error: "Already checked out" });
      const extra = Math.floor(Number(body.minutes));
      const amount = Math.max(0, Math.floor(Number(body.amount) || 0));
      if (!(extra > 0 && extra <= 600)) return json(400, { error: "Invalid minutes" });
      // extra time starts from the later of "now" or the current end time
      const base = Math.max(rec.endAt, Date.now());
      rec.endAt = base + extra * 60000;
      rec.minutes += extra;
      rec.amount += amount;
      await store.setJSON(key, rec);
      return json(200, { session: rec });
    }

    if (method === "POST" && route === "staff/checkout") {
      if (!SESSION_ID_RE.test(body.id || "")) return json(400, { error: "Bad session id" });
      const day = String(body.id || "").split("_")[0];
      const key = `sessions/${day}/${body.id}`;
      const store = data();
      const rec = await store.get(key, { type: "json" });
      if (!rec) return json(404, { error: "Session not found" });
      if (!rec.checkedOutAt) {
        rec.checkedOutAt = Date.now();
        await store.setJSON(key, rec);
      }
      return json(200, { session: rec });
    }

    if (method === "GET" && route === "staff/active") {
      const today = dayKey(), yesterday = dayKey(new Date(Date.now() - 86400000));
      // include yesterday so a session started late at night is still shown
      const all = [...(await sessionsForDay(yesterday)), ...(await sessionsForDay(today))];
      const active = all.filter((s) => s && !s.checkedOutAt).sort((a, b) => a.startAt - b.startAt);
      return json(200, { serverTime: Date.now(), active });
    }

    if (method === "GET" && route === "staff/today") {
      const all = (await sessionsForDay(dayKey())).filter(Boolean).sort((a, b) => b.startAt - a.startAt);
      const totals = {
        visits: all.length,
        revenue: all.reduce((sum, s) => sum + (s.amount || 0), 0),
        discounts: all.reduce((sum, s) => sum + (s.discount || 0), 0),
        stillPlaying: all.filter((s) => !s.checkedOutAt).length,
      };
      return json(200, { totals, sessions: all });
    }

    if (method === "POST" && route === "staff/photo") {
      const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/.exec(body.dataUrl || "");
      if (!m) return json(400, { error: "Upload a JPG, PNG or WebP image" });
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > MAX_IMAGE_BYTES) return json(413, { error: "Image too large (max 4 MB). Try a smaller photo." });
      const id = crypto.randomBytes(8).toString("hex");
      const type = IMAGE_TYPES[m[1]];
      await photos().set(`photo/${id}`, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), {
        metadata: {
          type,
          caption: clean(body.caption, 120),
          album: clean(body.album, 60) || "General",
          createdAt: Date.now(),
        },
      });
      return json(201, { id });
    }

    if (method === "GET" && route === "staff/photos") {
      return json(200, { photos: await loadPhotos({ includeHidden: true }) });
    }

    if (method === "POST" && route === "staff/photo/update") {
      if (!/^[a-z0-9]+$/i.test(body.id || "")) return json(400, { error: "Bad id" });
      const exists = await photos().getMetadata(`photo/${body.id}`);
      if (!exists) return json(404, { error: "Photo not found" });
      const edit = {
        caption: clean(body.caption, 120),
        album: clean(body.album, 60) || "General",
        hidden: !!body.hidden,
      };
      await data().setJSON(`gallery/${body.id}`, edit);
      return json(200, { photo: { id: body.id, ...edit } });
    }

    if (method === "POST" && route === "staff/photo/delete") {
      if (!/^[a-z0-9]+$/i.test(body.id || "")) return json(400, { error: "Bad id" });
      await photos().delete(`photo/${body.id}`);
      await data().delete(`gallery/${body.id}`);
      return json(200, { ok: true });
    }

    if (method === "GET" && route === "staff/enquiries") {
      const items = await listJson("enquiry/");
      items.sort((a, b) => b.createdAt - a.createdAt);
      return json(200, { enquiries: items.slice(0, 100) });
    }

    return json(404, { error: "Not found" });
  } catch (err) {
    console.error(err);
    return json(500, { error: "Something went wrong. Please try again." });
  }
};
