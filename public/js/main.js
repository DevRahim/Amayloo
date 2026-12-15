// Amayloo Play House — public website script (small, no frameworks)

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Escape any text before putting it into HTML
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- Language (English default, Hindi optional) ----------
export const LANG = "en";
document.documentElement.dataset.lang = LANG;

// Pick the Hindi or English value of a config object, e.g. pick(pkg, "name") -> pkg.nameHi when Hindi
export const pick = (obj, key) => (LANG === "hi" && obj[key + "Hi"]) || obj[key] || "";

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
  $$("[data-site]").forEach((el) => (el.textContent = pick(site, el.dataset.site)));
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
        <h3>${esc(pick(p, "name"))}</h3>
        <div class="price">${esc(site.currency)}${esc(p.price)} <small>${esc(t("perLabel"))} ${esc(unit)}</small></div>
        <p class="muted">${esc(pick(p, "description"))}</p>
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
function setupContactForm() {
  const form = $("#contact-form");
  if (!form) return;
  const msg = $("#contact-msg");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button[type=submit]");
    const data = Object.fromEntries(new FormData(form));
    if (!data.name?.trim() || !data.phone?.trim() || !data.message?.trim()) {
      msg.className = "msg err";
      msg.textContent = t("needFields");
      return;
    }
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
      form.reset();
      msg.className = "msg ok";
      msg.textContent = t("thanks");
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

// ---------- Start ----------
async function init() {
  setupNav();
  try {
    const cfg = await getConfig();
    fillSiteDetails(cfg.site);
    if ($("#packages")) renderPackages(cfg.packages, cfg.site, $("#packages"), 3);
    if ($("#price-cards")) renderPackages(cfg.packages, cfg.site, $("#price-cards"));
    if ($("#price-notes")) $("#price-notes").innerHTML = cfg.priceNotes.map((n) => `<li>${esc(LANG === "hi" ? n.hi : n.en)}</li>`).join("");
  } catch {
    // Site still shows the static text if the API is temporarily unavailable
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
  setupContactForm();
}

init();
