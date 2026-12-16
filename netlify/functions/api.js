// Amayloo Play House — API (Netlify Function)
// Routes are reached through /api/* (see netlify.toml).
// Data lives in Netlify Blobs (built into Netlify, no extra account needed).

import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { SITE, PACKAGES, PRICE_NOTES } from "../lib/config.js";

const TZ = "Asia/Kolkata";
const SESSION_HOURS = 12;               // staff stays logged in for 12 hours
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB per photo after decoding
const IMAGE_TYPES = { jpeg: "image/jpeg", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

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
const sign = (data) => crypto.createHmac("sha256", process.env.SESSION_SECRET).update(data).digest("hex");

function makeToken() {
  const exp = String(Date.now() + SESSION_HOURS * 3600 * 1000);
  return `${exp}.${sign(exp)}`;
}

function checkToken(token) {
  if (!token || !process.env.SESSION_SECRET) return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig) return false;
  const good = sign(exp);
  if (sig.length !== good.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(exp) > Date.now();
}

const samePassword = (given, real) => {
  const a = Buffer.from(String(given ?? "")), b = Buffer.from(String(real ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const sessions = () => getStore({ name: "amayloo-data", consistency: "strong" });
const photos = () => getStore({ name: "amayloo-photos", consistency: "strong" });

// Fetch all sessions for a given day (YYYY-MM-DD)
async function sessionsForDay(day) {
  const store = sessions();
  const { blobs } = await store.list({ prefix: `sessions/${day}/` });
  return Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
}

// ---------- handler ----------
export const handler = async (event) => {
  try {
    const parts = event.path.split("/").filter(Boolean);
    const route = parts.slice(parts.indexOf("api") + 1).join("/");
    const method = event.httpMethod;
    const body = event.body ? JSON.parse(event.body) : {};
    const token = (event.headers.authorization || "").replace(/^Bearer\s+/i, "");

    // ----- public routes -----
    if (method === "GET" && route === "config") {
      return json(200, { site: SITE, packages: PACKAGES, priceNotes: PRICE_NOTES });
    }

    if (method === "GET" && route === "gallery") {
      const store = photos();
      const { blobs } = await store.list({ prefix: "photo/" });
      const found = await Promise.all(
        blobs.map(async (b) => {
          const meta = await store.getMetadata(b.key);
          return meta ? { id: b.key.slice(6), ...meta.metadata } : null; // skip photos deleted mid-request
        })
      );
      const items = found.filter(Boolean);
      items.sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0));
      return json(200, { photos: items });
    }

    if (method === "GET" && route.startsWith("photo/")) {
      const id = route.slice(6);
      if (!/^[a-z0-9]+$/i.test(id)) return json(400, { error: "Bad photo id" });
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
      const id = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      await sessions().setJSON(`enquiry/${id}`, {
        id, name, phone, message, reason: clean(body.reason, 40), createdAt: Date.now(),
      });
      return json(200, { ok: true });
    }

    // ----- staff login -----
    if (method === "POST" && route === "staff/login") {
      if (!process.env.STAFF_PASSWORD || !process.env.SESSION_SECRET) {
        return json(500, { error: "Server not configured: set STAFF_PASSWORD and SESSION_SECRET in Netlify." });
      }
      await new Promise((r) => setTimeout(r, 800)); // slows down password guessing
      if (!samePassword(body.password, process.env.STAFF_PASSWORD)) {
        return json(401, { error: "Wrong password" });
      }
      return json(200, { token: makeToken() });
    }

    // ----- everything below needs a logged-in staff member -----
    if (route.startsWith("staff/") && !checkToken(token)) {
      return json(401, { error: "Please log in again" });
    }

    if (method === "POST" && route === "staff/checkin") {
      const pkg = PACKAGES.find((p) => p.id === body.packageId);
      const childName = clean(body.childName, 60), guardianName = clean(body.guardianName, 60);
      const phone = clean(body.phone, 20);
      if (!pkg) return json(400, { error: "Choose a valid package" });
      if (!childName || !guardianName) return json(400, { error: "Child name and parent/guardian name are required" });
      if (phone.replace(/\D/g, "").length < 10) return json(400, { error: "Enter a valid phone number" });

      const now = Date.now();
      const day = dayKey(new Date(now));
      const id = newId(day);
      const record = {
        id,
        createdAt: now,
        startAt: now,
        endAt: now + pkg.minutes * 60000,
        packageId: pkg.id,
        packageName: pkg.name,
        minutes: pkg.minutes,
        amount: pkg.price,
        guardianRelation: clean(body.guardianRelation, 20) || "Parent",
        guardianName,
        phone,
        childName,
        childAge: clean(body.childAge, 10),
        notes: clean(body.notes, 200),
        checkedOutAt: null,
      };
      await sessions().setJSON(`sessions/${day}/${id}`, record);
      return json(201, { session: record });
    }

    if (method === "POST" && route === "staff/extend") {
      const day = String(body.id || "").split("_")[0];
      const key = `sessions/${day}/${body.id}`;
      const store = sessions();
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
      const day = String(body.id || "").split("_")[0];
      const key = `sessions/${day}/${body.id}`;
      const store = sessions();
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

    if (method === "POST" && route === "staff/photo/delete") {
      if (!/^[a-z0-9]+$/i.test(body.id || "")) return json(400, { error: "Bad id" });
      await photos().delete(`photo/${body.id}`);
      return json(200, { ok: true });
    }

    if (method === "GET" && route === "staff/enquiries") {
      const store = sessions();
      const { blobs } = await store.list({ prefix: "enquiry/" });
      const items = (await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })))).filter(Boolean);
      items.sort((a, b) => b.createdAt - a.createdAt);
      return json(200, { enquiries: items.slice(0, 100) });
    }

    return json(404, { error: "Not found" });
  } catch (err) {
    console.error(err);
    return json(500, { error: "Something went wrong. Please try again." });
  }
};
