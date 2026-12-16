// Amayloo Play House — public website script (small, no frameworks)

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Escape any text before putting it into HTML
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const STR = {
  en: {
    mostPopular: "Most popular", perMin: "min", fullDay: "full day", perLabel: "/",
    loadingPhotos: "Loading photos…", noPhotos: "No photos yet — check back soon!",
    galleryLoading: "Gallery is loading… please refresh in a moment.",
    all: "All", general: "General", photoAlt: "Play area photo",
    sending: "Sending…", send: "Send message", thanks: "Thank you! We will contact you shortly.",
    sendFail: "Something went wrong. Please call us instead.",
    needFields: "Please enter your name, a valid phone number and a message.",
  },
};
export const t = (key) => STR.en[key];

// Load business settings + packages once per page view
let configPromise;
export const getConfig = () =>
  (configPromise ??= fetch("/api/config").then((r) => {
    if (!r.ok) throw new Error("config failed");
    return r.json();
  }));

// ---------- Mobile menu & current page highlight ----------
function setupNav() {
  const toggle = $(".nav-toggle");
  const links = $(".nav-links");
  if (toggle && links) {
    toggle.addEventListener("click", () => {
      const open = links.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }
  const here = location.pathname.replace(/\.html$/, "").replace(/\/$/, "") || "/";
  $$(".nav-links a").forEach((a) => {
    const target = a.getAttribute("href").replace(/\/$/, "") || "/";
    if (target === here) a.setAttribute("aria-current", "page");
  });
}

// ---------- Fill business details everywhere (name, phone, address, links) ----------
function fillSiteDetails(site) {
  $$("[data-site]").forEach((el) => (el.textContent = site[el.dataset.site]));
  $$("[data-link]").forEach((el) => {
    const kind = el.dataset.link;
    if (kind === "tel") el.href = "tel:" + site.phone.replace(/[^\d+]/g, "");
    if (kind === "wa") el.href = `https://wa.me/${site.whatsapp}`;
    if (kind === "map") el.href = site.mapsLink;
    if (kind === "photos") {
      if (site.googlePhotosAlbum) el.href = site.googlePhotosAlbum;
      else el.classList.add("hidden");
    }
  });
}

// ---------- Package cards (Prices page + Home page) ----------
function renderPackages(packages, site, container, limit) {
  const list = limit ? packages.slice(0, limit) : packages;
  container.innerHTML = list
    .map((p) => {
      const unit = p.minutes >= 600 ? t("fullDay") : `${p.minutes} ${t("perMin")}`;
      return `
      <article class="card">
        ${p.popular ? `<span class="badge">${esc(t("mostPopular"))}</span>` : ""}
        <h3>${esc(p.name)}</h3>
        <div class="price">${esc(site.currency)}${esc(p.price)} <small>${esc(t("perLabel"))} ${esc(unit)}</small></div>
        <p class="muted">${esc(p.description)}</p>
      </article>`;
    })
    .join("");
}

// ---------- Gallery (public) ----------
const photoUrl = (id) => `/api/photo/${encodeURIComponent(id)}`;

async function loadGallery() {
  const r = await fetch("/api/gallery");
  if (!r.ok) throw new Error("gallery failed");
  return (await r.json()).photos || [];
}

function setupGalleryPage(photos) {
  const grid = $("#gallery-grid");
  const filters = $("#album-filters");
  const dialog = $("#lightbox");
  const albumOf = (p) => p.album || t("general");
  const albums = [t("all"), ...new Set(photos.map(albumOf))];

  filters.innerHTML = albums
    .map((a, i) => `<button class="chip" type="button" data-album="${esc(a)}" aria-pressed="${i === 0}">${esc(a)}</button>`)
    .join("");

  const draw = (album) => {
    const list = album === t("all") ? photos : photos.filter((p) => albumOf(p) === album);
    grid.innerHTML = list.length
      ? list
          .map(
            (p) => `
          <figure>
            <img src="${photoUrl(p.id)}" alt="${esc(p.caption || t("photoAlt"))}" loading="lazy" decoding="async" width="400" height="300" data-full="${photoUrl(p.id)}" data-caption="${esc(p.caption)}">
            <figcaption>${esc(p.caption || albumOf(p))}</figcaption>
          </figure>`
          )
          .join("")
      : `<p class="empty center">${esc(t("noPhotos"))}</p>`;
  };

  filters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-album]");
    if (!btn) return;
    $$(".chip", filters).forEach((c) => c.setAttribute("aria-pressed", String(c === btn)));
    draw(btn.dataset.album);
  });

  grid.addEventListener("click", (e) => {
    const img = e.target.closest("img");
    if (!img || !dialog) return;
    dialog.innerHTML = `<img src="${img.dataset.full}" alt=""><p>${esc(img.dataset.caption)}</p>`;
    dialog.showModal();
  });
  dialog?.addEventListener("click", () => dialog.close());

  draw(t("all"));
}

function setupGalleryPreview(photos) {
  const box = $("#gallery-preview");
  box.innerHTML = photos.length
    ? photos
        .slice(0, 6)
        .map((p) => `<figure><img src="${photoUrl(p.id)}" alt="${esc(p.caption || t("photoAlt"))}" loading="lazy" decoding="async" width="400" height="300"></figure>`)
        .join("")
    : `<p class="empty center">${esc(t("noPhotos"))}</p>`;
}

// ---------- Contact form ----------
// Visit slots come from staff settings; the list is filled from the public config
function fillSlots(form, slots) {
  const select = form.elements.slot;
  if (!select) return;
  select.innerHTML = `<option value="">Choose a time</option>` +
    (slots || []).map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
  // Dates cannot be in the past (Indian time)
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  form.elements.visitDate.min = today;
}

// WhatsApp message with the booking choice only: no name or phone goes into the link.
// The full enquiry is saved on our side, so staff see it in the portal too.
function whatsappLink(site, data) {
  const day = new Date(`${data.visitDate}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const kids = Number(data.kids) || 1;
  const text = `Hi! I would like to book a visit for ${kids} ${kids === 1 ? "child" : "children"} on ${day} at ${data.slot}. (${data.reason || "Visit / booking"})`;
  return `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(text)}`;
}

function setupContactForm(cfg) {
  const form = $("#contact-form");
  if (!form) return;
  const msg = $("#contact-msg");
  if (cfg) fillSlots(form, cfg.slots);
  markRequired(form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    msg.className = "msg hidden";
    if (!validateForm(form)) return;
    const data = Object.fromEntries(new FormData(form));
    btn.disabled = true;
    btn.textContent = t("sending");
    try {
      const r = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const res = await r.json();
      if (!r.ok) throw new Error(res.error || t("sendFail"));
      const link = cfg ? whatsappLink(cfg.site, data) : null;
      form.reset();
      if (cfg) fillSlots(form, cfg.slots);
      msg.className = "msg ok";
      msg.textContent = t("thanks");
      if (link) {
        // Open WhatsApp with the booking filled in; the link stays visible if the app does not open
        const a = document.createElement("a");
        a.href = link;
        a.className = "btn btn-alt";
        a.textContent = "Open WhatsApp";
        msg.append(" ", a);
        // Short pause so the thank-you message is seen before WhatsApp takes over
        setTimeout(() => { window.location.href = link; }, 1500);
      }
    } catch (err) {
      msg.className = "msg err";
      msg.textContent = err.message || t("sendFail");
    } finally {
      btn.disabled = false;
      btn.textContent = t("send");
      msg.classList.remove("hidden");
    }
  });
}

// ---------- Form validation: asterisks, clear messages, one shared set of rules ----------
// Used by the public contact form and by every staff form.
const hasDigits10 = (v) => v.replace(/\D/g, "").length >= 10;

// Marks required fields with a * next to their label (once per field)
export function markRequired(form) {
  if (!form) return;
  form.noValidate = true; // our messages are shown instead of the browser's pop-ups
  const required = form.querySelectorAll("[required]");
  if (!required.length) return;
  required.forEach((el) => {
    const label = el.closest("label");
    if (label && !label.querySelector(".req")) {
      const star = document.createElement("span");
      star.className = "req";
      star.setAttribute("aria-hidden", "true");
      star.textContent = " *";
      label.insertBefore(star, el);
    }
  });
  if (!form.dataset.validating) {
    form.dataset.validating = "1";
    // Clear a field's message as soon as the visitor changes it
    form.addEventListener("input", (e) => clearFieldError(e.target));
    form.addEventListener("change", (e) => clearFieldError(e.target));
  }
}

function clearFieldError(el) {
  el.removeAttribute("aria-invalid");
  el.closest("label")?.querySelector(".field-error")?.remove();
}

function showFieldError(el, message) {
  clearFieldError(el);
  el.setAttribute("aria-invalid", "true");
  const small = document.createElement("small");
  small.className = "field-error";
  small.textContent = message;
  (el.closest("label") || el.parentElement).append(small);
}

// Returns true when every field passes; shows the first problem and focuses it
export function validateForm(form) {
  form.querySelectorAll(".field-error").forEach((e) => e.remove());
  let firstBad = null;
  for (const el of form.querySelectorAll("input, select, textarea")) {
    if (!el.name || el.disabled || el.type === "hidden" || el.type === "file" || el.type === "checkbox" || el.type === "radio") continue;
    if (el.closest(".honeypot")) continue;
    const v = el.value.trim();
    let message = "";
    if (el.required && !v) {
      message = el.tagName === "SELECT" ? "Please choose one of the options." : "This field is required.";
    } else if (v && el.type === "tel" && !hasDigits10(v)) {
      message = "Enter a valid phone number with at least 10 digits.";
    } else if (v && el.type === "number") {
      const n = Number(v);
      if (Number.isNaN(n)) message = "Enter a number.";
      else if (el.min !== "" && n < Number(el.min)) message = `Enter ${el.min} or more.`;
      else if (el.max !== "" && n > Number(el.max)) message = `Enter ${el.max} or less.`;
      else if (el.step === "1" && !Number.isInteger(n)) message = "Enter a whole number.";
    } else if (v && el.type === "date") {
      if (el.min && v < el.min) message = "Pick today or a later date.";
    } else if (v && el.pattern && !new RegExp(`^(?:${el.pattern})$`).test(v)) {
      message = el.dataset.error || el.title || "Check this field.";
    }
    if (message) {
      showFieldError(el, message);
      firstBad ??= el;
    }
  }
  firstBad?.focus();
  return !firstBad;
}

// ---------- Start ----------
async function init() {
  setupNav();
  let publicConfig = null;
  try {
    const cfg = await getConfig();
    publicConfig = cfg;
    fillSiteDetails(cfg.site);
    if (cfg.promo?.text) {
      // Promotion set by staff: a bright strip above the page content
      const strip = document.createElement("div");
      strip.className = "promo-strip";
      strip.setAttribute("role", "status");
      strip.textContent = cfg.promo.text;
      document.querySelector("main")?.before(strip);
    }
    if ($("#packages")) renderPackages(cfg.packages, cfg.site, $("#packages"), 3);
    if ($("#price-cards")) renderPackages(cfg.packages, cfg.site, $("#price-cards"));
    if (cfg.about) {
      for (const key of ["intro", "story", "founder", "promise"]) {
        const el = $(`#about-${key}`);
        if (el) el.textContent = cfg.about[key] || "";
      }
    }
    if ($("#price-notes")) $("#price-notes").innerHTML = cfg.priceNotes.map((n) => `<li>${esc(n)}</li>`).join("");
  } catch {
    // Keep the rest of the page usable; say clearly what is missing
    const box = $("#price-cards");
    if (box) box.innerHTML = `<p class="empty center">Prices are not available right now. Please call us on ${esc("+91 73580 89171")}.</p>`;
  }

  if ($("#gallery-grid") || $("#gallery-preview")) {
    try {
      const photos = await loadGallery();
      if ($("#gallery-grid")) setupGalleryPage(photos);
      if ($("#gallery-preview")) setupGalleryPreview(photos);
    } catch {
      const box = $("#gallery-grid") || $("#gallery-preview");
      box.innerHTML = `<p class="empty center">${esc(t("galleryLoading"))}</p>`;
    }
  }
  setupContactForm(publicConfig);
}

init();
