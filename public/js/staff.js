// Amayloo Play House — staff portal (login, check-in, live play list, photos)
import { esc, getConfig } from "./main.js";

const $ = (s) => document.querySelector(s);
const TOKEN_KEY = "amayloo_staff_token";
let site = null, packages = [], serverOffset = 0, refreshTimer = null;

const fmtTime = (ms) =>
  new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

// Authenticated API call
async function api(path, { method = "GET", body } = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const r = await fetch(`/api/${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) {
    logout("Your session has ended. Please log in again.");
    throw new Error("expired");
  }
  if (!r.ok) throw new Error(data.error || "Request failed");
  return data;
}

function showMsg(el, text, ok = false) {
  el.className = `msg ${ok ? "ok" : "err"}`;
  el.textContent = text;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 4000);
}

// ---------- Login / logout ----------
function logout(note) {
  sessionStorage.removeItem(TOKEN_KEY);
  clearInterval(refreshTimer);
  $("#dashboard").classList.add("hidden");
  $("#login-box").classList.remove("hidden");
  if (note) showMsg($("#login-msg"), note);
}

function showDashboard() {
  $("#login-box").classList.add("hidden");
  $("#dashboard").classList.remove("hidden");
  loadAll();
  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => { loadActive(); }, 30000); // refresh play list every 30 s
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button");
  btn.disabled = true;
  try {
    const { password } = Object.fromEntries(new FormData(e.target));
    const r = await fetch("/api/staff/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Login failed");
    sessionStorage.setItem(TOKEN_KEY, data.token);
    e.target.reset();
    showDashboard();
  } catch (err) {
    showMsg($("#login-msg"), err.message);
  } finally {
    btn.disabled = false;
  }
});

$("#logout-btn").addEventListener("click", () => logout("Logged out."));

// ---------- Check-in form ----------
function fillPackages() {
  $("#pkg").innerHTML = packages
    .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} — ${esc(site.currency)}${esc(p.price)}</option>`)
    .join("");
}

$("#checkin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button[type=submit]");
  const f = Object.fromEntries(new FormData(e.target));
  btn.disabled = true;
  try {
    const { session } = await api("staff/checkin", {
      method: "POST",
      body: {
        guardianRelation: f.guardianRelation,
        guardianName: f.guardianName,
        phone: f.phone,
        childName: f.childName,
        childAge: f.childAge,
        packageId: f.packageId,
        notes: f.notes,
      },
    });
    e.target.reset();
    showMsg($("#checkin-msg"), `${session.childName} checked in for ${session.packageName}. Collect ${site.currency}${session.amount}.`, true);
    loadAll();
  } catch (err) {
    if (err.message !== "expired") showMsg($("#checkin-msg"), err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Live play list ----------
function statusTag(s, now) {
  const left = Math.round((s.endAt - now) / 60000);
  if (left < 0) return { cls: "over", label: `Over by ${-left} min`, row: "over" };
  if (left <= 5) return { cls: "warn", label: `${left} min left`, row: "warn" };
  return { cls: "ok", label: `${left} min left`, row: "" };
}

async function loadActive() {
  try {
    const { serverTime, active } = await api("staff/active");
    serverOffset = serverTime - Date.now();
    const now = Date.now() + serverOffset;
    $("#playing-count").textContent = active.length;
    const body = $("#active-body");
    body.innerHTML = active.length
      ? active
          .map((s) => {
            const t = statusTag(s, now);
            return `<tr class="${t.row}">
              <td><b>${esc(s.childName)}</b><br><span class="muted">${esc(s.childAge)}${s.childAge ? " yrs" : ""}</span></td>
              <td>${esc(s.guardianRelation)}: ${esc(s.guardianName)}<br><a href="tel:${esc(s.phone)}">${esc(s.phone)}</a></td>
              <td>${esc(s.packageName)}</td>
              <td>${fmtTime(s.startAt)} → ${fmtTime(s.endAt)}</td>
              <td><span class="tag tag-${t.cls}">${esc(t.label)}</span></td>
              <td><div class="row-actions">
                <button class="btn btn-small btn-alt" data-act="extend" data-id="${esc(s.id)}">+ Time</button>
                <button class="btn btn-small btn-danger" data-act="checkout" data-id="${esc(s.id)}">Check out</button>
              </div></td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="6" class="empty">No children are playing right now.</td></tr>`;
  } catch (err) {
    if (err.message !== "expired") console.error(err);
  }
}

$("#active-body").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    if (btn.dataset.act === "checkout") {
      if (!confirm("Check this child out now?")) return;
      await api("staff/checkout", { method: "POST", body: { id } });
    } else {
      const minutes = Number(prompt("Extra minutes to add? (e.g. 30, 60)", "30"));
      if (!minutes) return;
      const amount = Number(prompt(`Amount paid for extra time (${site.currency})?`, "0")) || 0;
      await api("staff/extend", { method: "POST", body: { id, minutes, amount } });
    }
    loadAll();
  } catch (err) {
    if (err.message !== "expired") alert(err.message);
  }
});

// ---------- Today's summary ----------
async function loadToday() {
  const { totals, sessions } = await api("staff/today");
  $("#t-visits").textContent = totals.visits;
  $("#t-revenue").textContent = `${site.currency}${totals.revenue}`;
  $("#t-playing").textContent = totals.stillPlaying;
  $("#today-body").innerHTML = sessions.length
    ? sessions
        .map(
          (s) => `<tr>
            <td>${fmtTime(s.startAt)}</td>
            <td>${esc(s.childName)}</td>
            <td>${esc(s.guardianName)} (${esc(s.phone)})</td>
            <td>${esc(s.packageName)}</td>
            <td>${esc(site.currency)}${esc(s.amount)}</td>
            <td><span class="tag ${s.checkedOutAt ? "tag-done" : "tag-ok"}">${s.checkedOutAt ? "Left " + fmtTime(s.checkedOutAt) : "Playing"}</span></td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="6" class="empty">No visits yet today.</td></tr>`;
}

// ---------- Gallery admin ----------
async function loadPhotos() {
  const r = await fetch("/api/gallery");
  const { photos } = await r.json();
  $("#photo-admin").innerHTML = photos.length
    ? photos
        .map(
          (p) => `<div>
            <img src="/api/photo/${encodeURIComponent(p.id)}" alt="" loading="lazy">
            <small>${esc(p.album)} · ${esc(p.caption)}</small>
            <button class="btn btn-small btn-danger" data-del="${esc(p.id)}">Delete</button>
          </div>`
        )
        .join("")
    : `<p class="empty">No photos uploaded yet.</p>`;
}

// Resize large phone photos in the browser before upload (faster + smaller)
function compressImage(file, maxSide = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", quality));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error(`Could not read ${file.name}`));
    img.src = URL.createObjectURL(file);
  });
}

$("#photo-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const files = [...form.photos.files];
  const { caption, album } = Object.fromEntries(new FormData(form));
  if (!files.length) return showMsg($("#photo-msg"), "Choose at least one photo.");
  const btn = form.querySelector("button");
  btn.disabled = true;
  let done = 0;
  try {
    for (const file of files) {
      btn.textContent = `Uploading ${done + 1} of ${files.length}…`;
      const dataUrl = await compressImage(file);
      await api("staff/photo", { method: "POST", body: { dataUrl, caption, album } });
      done++;
    }
    showMsg($("#photo-msg"), `${done} photo(s) uploaded.`, true);
    form.reset();
    loadPhotos();
  } catch (err) {
    if (err.message !== "expired") showMsg($("#photo-msg"), `${err.message} (${done} uploaded)`);
    if (done) loadPhotos();
  } finally {
    btn.disabled = false;
    btn.textContent = "Upload photos";
  }
});

$("#photo-admin").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-del]");
  if (!btn || !confirm("Delete this photo from the gallery?")) return;
  try {
    await api("staff/photo/delete", { method: "POST", body: { id: btn.dataset.del } });
    loadPhotos();
  } catch (err) {
    if (err.message !== "expired") alert(err.message);
  }
});

// ---------- Enquiries from the Contact page ----------
async function loadEnquiries() {
  const { enquiries } = await api("staff/enquiries");
  $("#enquiry-body").innerHTML = enquiries.length
    ? enquiries
        .map(
          (q) => `<tr>
            <td>${fmtTime(q.createdAt)}</td>
            <td>${esc(q.name)}<br><a href="tel:${esc(q.phone)}">${esc(q.phone)}</a></td>
            <td>${esc(q.reason)}</td>
            <td>${esc(q.message)}</td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="4" class="empty">No enquiries yet.</td></tr>`;
}

async function loadAll() {
  try {
    await Promise.all([loadActive(), loadToday(), loadPhotos(), loadEnquiries()]);
  } catch (err) {
    if (err.message !== "expired") console.error(err);
  }
}

// ---------- Start ----------
(async function init() {
  try {
    const cfg = await getConfig();
    site = cfg.site;
    packages = cfg.packages;
    fillPackages();
    document.title = `Staff — ${site.name}`;
  } catch {
    showMsg($("#login-msg"), "Could not load settings. Refresh the page.");
  }
  if (sessionStorage.getItem(TOKEN_KEY)) {
    // check the saved session is still valid
    try {
      await api("staff/active");
      showDashboard();
    } catch {
      logout();
    }
  }
})();
