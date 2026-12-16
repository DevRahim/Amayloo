// Amayloo Play House — staff portal (login, desk, prices & offers, gallery, messages)
import { esc, getConfig } from "./main.js";

const $ = (s) => document.querySelector(s);
const TOKEN_KEY = "amayloo_staff_token";
let site = null, allPackages = [], serverOffset = 0, refreshTimer = null;

const fmtTime = (ms) =>
  new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const rupees = (n) => `${site?.currency ?? "₹"}${n}`;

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
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.add("hidden"), 4500);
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
  loadSettings().catch((err) => { if (err.message !== "expired") console.error(err); });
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

// ---------- Tabs ----------
$(".tabs").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-tab]");
  if (!btn) return;
  document.querySelectorAll(".tab").forEach((t) => t.setAttribute("aria-pressed", String(t === btn)));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== `tab-${btn.dataset.tab}`));
});

// ---------- Desk: check-in ----------
function fillPackageSelect() {
  const active = allPackages.filter((p) => p.active !== false);
  $("#pkg").innerHTML = active
    .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} — ${esc(rupees(p.price))}</option>`)
    .join("");
}

// Live coupon preview before the desk confirms the check-in
$("#check-coupon").addEventListener("click", async () => {
  const f = Object.fromEntries(new FormData($("#checkin-form")));
  const preview = $("#coupon-preview");
  if (!f.couponCode?.trim()) { preview.textContent = "Type a code first."; return; }
  try {
    const r = await api("staff/coupon/check", { method: "POST", body: { code: f.couponCode, packageId: f.packageId } });
    preview.className = `preview ${r.valid ? "ok" : "err"}`;
    preview.textContent = r.valid
      ? `${f.couponCode.toUpperCase()} applies: ${rupees(r.price)} − ${rupees(r.discount)} = ${rupees(r.finalAmount)}`
      : r.error;
  } catch (err) {
    if (err.message !== "expired") preview.textContent = err.message;
  }
});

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
        couponCode: f.couponCode,
        notes: f.notes,
      },
    });
    e.target.reset();
    $("#coupon-preview").textContent = "";
    const off = session.discount ? ` (coupon ${session.couponCode} saved ${rupees(session.discount)})` : "";
    showMsg($("#checkin-msg"), `${session.childName} checked in for ${session.packageName}. Collect ${rupees(session.amount)}${off}.`, true);
    loadAll();
  } catch (err) {
    if (err.message !== "expired") showMsg($("#checkin-msg"), err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Desk: live play list ----------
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

// ---------- Desk: today's summary ----------
async function loadToday() {
  const { totals, sessions } = await api("staff/today");
  $("#t-visits").textContent = totals.visits;
  $("#t-revenue").textContent = rupees(totals.revenue);
  $("#t-discount").textContent = rupees(totals.discounts || 0);
  $("#today-body").innerHTML = sessions.length
    ? sessions
        .map(
          (s) => `<tr>
            <td>${fmtTime(s.startAt)}</td>
            <td>${esc(s.childName)}</td>
            <td>${esc(s.guardianName)} (${esc(s.phone)})</td>
            <td>${esc(s.packageName)}${s.couponCode ? `<br><span class="tag tag-ok">${esc(s.couponCode)} −${esc(rupees(s.discount))}</span>` : ""}</td>
            <td>${esc(rupees(s.amount))}</td>
            <td><span class="tag ${s.checkedOutAt ? "tag-done" : "tag-ok"}">${s.checkedOutAt ? "Left " + fmtTime(s.checkedOutAt) : "Playing"}</span></td>
          </tr>`
        )
        .join("")
    : `<tr><td colspan="6" class="empty">No visits yet today.</td></tr>`;
}

// ---------- Prices: packages ----------
function packageRow(p = {}, index = 0) {
  const id = p.id || "";
  return `<div class="pkg-row" data-id="${esc(id)}">
    <label>Name <input type="text" data-f="name" maxlength="40" value="${esc(p.name || "")}" required></label>
    <label>Minutes <input type="number" data-f="minutes" min="5" max="1440" step="1" value="${esc(p.minutes ?? 60)}" required></label>
    <label>Price (₹) <input type="number" data-f="price" min="0" max="100000" step="1" value="${esc(p.price ?? 0)}" required></label>
    <label class="wide">Description <input type="text" data-f="description" maxlength="140" value="${esc(p.description || "")}"></label>
    <div class="pkg-flags">
      <label class="check"><input type="checkbox" data-f="active" ${p.active !== false ? "checked" : ""}> On sale</label>
      <label class="check"><input type="radio" name="popular" value="${index}" ${p.popular ? "checked" : ""}> Most popular</label>
      <button class="btn btn-small btn-danger" type="button" data-remove>Remove</button>
    </div>
  </div>`;
}

function renderPackageRows(list) {
  $("#pkg-rows").innerHTML = list.map((p, i) => packageRow(p, i)).join("");
}

function readPackageRows() {
  return [...document.querySelectorAll("#pkg-rows .pkg-row")].map((row, i) => {
    const get = (f) => row.querySelector(`[data-f="${f}"]`);
    return {
      id: row.dataset.id || "",
      name: get("name").value.trim(),
      minutes: Number(get("minutes").value),
      price: Number(get("price").value),
      description: get("description").value.trim(),
      active: get("active").checked,
      popular: row.querySelector('input[name="popular"]').checked,
    };
  });
}

$("#add-pkg").addEventListener("click", () => {
  const rows = readPackageRows();
  rows.push({ name: "New package", minutes: 60, price: 200, description: "", active: true, popular: false });
  renderPackageRows(rows);
});

$("#pkg-rows").addEventListener("click", (e) => {
  if (!e.target.matches("[data-remove]")) return;
  const rows = readPackageRows();
  rows.splice([...document.querySelectorAll("#pkg-rows .pkg-row")].indexOf(e.target.closest(".pkg-row")), 1);
  renderPackageRows(rows);
});

$("#packages-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const { packages } = await api("staff/packages", { method: "POST", body: { packages: readPackageRows() } });
    allPackages = packages;
    renderPackageRows(packages);
    fillPackageSelect();
    showMsg($("#packages-msg"), "Packages saved. The website and the desk now use these prices.", true);
  } catch (err) {
    if (err.message !== "expired") showMsg($("#packages-msg"), err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Prices: promotion banner ----------
async function loadPromo(promo) {
  const f = $("#promo-form");
  f.enabled.checked = !!promo?.enabled;
  f.text.value = promo?.text || "";
}

$("#promo-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api("staff/promo", { method: "POST", body: { enabled: f.enabled.checked, text: f.text.value.trim() } });
    showMsg($("#promo-msg"), f.enabled.checked ? "Promotion is live on the website." : "Promotion turned off.", true);
  } catch (err) {
    if (err.message !== "expired") showMsg($("#promo-msg"), err.message);
  }
});

// ---------- Prices: coupons ----------
function couponStatus(c, today) {
  if (!c.active) return { cls: "tag-done", label: "Off" };
  if (c.expiresOn && today > c.expiresOn) return { cls: "tag-warn", label: "Expired" };
  if (c.maxUses && c.uses >= c.maxUses) return { cls: "tag-warn", label: "Used up" };
  return { cls: "tag-ok", label: "Active" };
}

function offerText(c) {
  return c.type === "percent" ? `${c.value}% off` : `${rupees(c.value)} off`;
}

async function loadCoupons() {
  const { coupons } = await api("staff/coupons");
  const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  $("#coupon-body").innerHTML = coupons.length
    ? coupons
        .map((c) => {
          const st = couponStatus(c, today);
          return `<tr>
            <td><b>${esc(c.code)}</b></td>
            <td>${esc(offerText(c))}</td>
            <td>${c.minAmount ? esc(rupees(c.minAmount)) : "—"}</td>
            <td>${c.uses}${c.maxUses ? ` / ${c.maxUses}` : ""}</td>
            <td>${c.expiresOn ? esc(c.expiresOn) : "—"}</td>
            <td><span class="tag ${st.cls}">${st.label}</span></td>
            <td><div class="row-actions">
              <button class="btn btn-small btn-ghost" data-coupon-toggle="${esc(c.code)}">${c.active ? "Turn off" : "Turn on"}</button>
              <button class="btn btn-small btn-danger" data-coupon-del="${esc(c.code)}">Delete</button>
            </div></td>
          </tr>`;
        })
        .join("")
    : `<tr><td colspan="7" class="empty">No coupon codes yet. Create one above.</td></tr>`;
  return coupons;
}

$("#coupon-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const btn = e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    await api("staff/coupon", {
      method: "POST",
      body: {
        code: f.code,
        type: f.type,
        value: Number(f.value),
        minAmount: Number(f.minAmount || 0),
        maxUses: Number(f.maxUses || 0),
        expiresOn: f.expiresOn || "",
        active: e.target.active.checked,
      },
    });
    e.target.reset();
    e.target.active.checked = true;
    e.target.minAmount.value = 0;
    e.target.maxUses.value = 0;
    showMsg($("#coupon-msg"), `Coupon ${f.code.toUpperCase()} saved.`, true);
    loadCoupons();
  } catch (err) {
    if (err.message !== "expired") showMsg($("#coupon-msg"), err.message);
  } finally {
    btn.disabled = false;
  }
});

$("#coupon-body").addEventListener("click", async (e) => {
  const toggle = e.target.closest("[data-coupon-toggle]");
  const del = e.target.closest("[data-coupon-del]");
  try {
    if (toggle) {
      const coupons = await api("staff/coupons");
      const c = coupons.coupons.find((x) => x.code === toggle.dataset.couponToggle);
      if (!c) return;
      await api("staff/coupon", { method: "POST", body: { ...c, active: !c.active } });
    } else if (del) {
      if (!confirm(`Delete code ${del.dataset.couponDel}? Past check-ins keep their saved discount.`)) return;
      await api("staff/coupon/delete", { method: "POST", body: { code: del.dataset.couponDel } });
    } else {
      return;
    }
    loadCoupons();
  } catch (err) {
    if (err.message !== "expired") alert(err.message);
  }
});

// ---------- Gallery admin ----------
async function loadPhotos() {
  const { photos } = await api("staff/photos");
  $("#photo-admin").innerHTML = photos.length
    ? photos
        .map(
          (p) => `<form class="photo-card ${p.hidden ? "is-hidden" : ""}" data-photo="${esc(p.id)}">
            <img src="/api/photo/${encodeURIComponent(p.id)}" alt="" loading="lazy">
            <label>Caption <input type="text" name="caption" maxlength="120" value="${esc(p.caption || "")}"></label>
            <label>Album <input type="text" name="album" maxlength="60" value="${esc(p.album || "General")}"></label>
            <label class="check"><input type="checkbox" name="hidden" ${p.hidden ? "checked" : ""}> Hide from website</label>
            <div class="row-actions">
              <button class="btn btn-small btn-alt" type="submit">Save</button>
              <button class="btn btn-small btn-danger" type="button" data-del="${esc(p.id)}">Delete</button>
            </div>
          </form>`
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

$("#photo-admin").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target.closest("form[data-photo]");
  if (!form) return;
  const f = Object.fromEntries(new FormData(form));
  try {
    await api("staff/photo/update", {
      method: "POST",
      body: { id: form.dataset.photo, caption: f.caption, album: f.album, hidden: form.hidden.checked },
    });
    loadPhotos();
  } catch (err) {
    if (err.message !== "expired") alert(err.message);
  }
});

$("#photo-admin").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-del]");
  if (!btn || !confirm("Delete this photo from the gallery? This cannot be undone.")) return;
  try {
    await api("staff/photo/delete", { method: "POST", body: { id: btn.dataset.del } });
    loadPhotos();
  } catch (err) {
    if (err.message !== "expired") alert(err.message);
  }
});

// ---------- Messages from the Contact page ----------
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

// ---------- Load everything ----------
async function loadSettings() {
  const { packages, promo } = await api("staff/settings");
  allPackages = packages;
  renderPackageRows(packages);
  fillPackageSelect();
  await loadPromo(promo);
}

// Packages and promotion are loaded once per login, so unsaved edits are never wiped by desk actions
async function loadAll() {
  try {
    await Promise.all([loadActive(), loadToday(), loadPhotos(), loadEnquiries(), loadCoupons()]);
  } catch (err) {
    if (err.message !== "expired") console.error(err);
  }
}

// ---------- Start ----------
(async function init() {
  try {
    const cfg = await getConfig();
    site = cfg.site;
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
