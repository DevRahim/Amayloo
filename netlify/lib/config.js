// =====================================================================
//  AMAYLOO PLAY HOUSE — MAIN SETTINGS FILE
//  Edit prices, timings, phone numbers and text here. Then redeploy (see README).
//  Values marked PLACEHOLDER must be replaced with real details.
// =====================================================================

export const SITE = {
  name: "Amayloo Play House",
  domain: "amayloo.com",
  tagline: "A safe, clean and joyful play area for little ones",
  phone: "+91 73580 89171",            // from the poster; confirm
  whatsapp: "917358089171",            // country code + number, no + or spaces
  address: "Shop no: D6, Society no: 123, Mhada, Malvani, Malad West, Mumbai 400095", // from the poster; confirm
  mapsLink: "https://maps.google.com/?q=Shop+no+D6+Society+no+123+Mhada+Malvani+Malad+West+400095", // replace with the exact Google Maps pin link if you have it
  hours: "Every day · 10:00 AM – 8:00 PM", // PLACEHOLDER
  currency: "₹",
  // Optional: paste your Google Photos shared-album link. Shown as a button on the Gallery page.
  googlePhotosAlbum: "",
};

// Each package: minutes = play time, price = amount in rupees.
// The server uses these values, so the price shown on the site and the
// price the staff sees always match.
export const PACKAGES = [
  {
    id: "30",
    name: "30 Minutes",
    minutes: 30,
    price: 150,                         // PLACEHOLDER
    description: "A quick play session for one child.",
  },
  {
    id: "60",
    name: "1 Hour",
    minutes: 60,
    price: 250,                         // PLACEHOLDER
    description: "Our most popular choice.",
    popular: true,
  },
  {
    id: "120",
    name: "2 Hours",
    minutes: 120,
    price: 400,                         // PLACEHOLDER
    description: "Extra time for longer fun.",
  },
  {
    id: "day",
    name: "Full Day Pass",
    minutes: 600,                       // 10 hours — PLACEHOLDER
    price: 700,                         // PLACEHOLDER
    description: "Stay all day until closing time.",
  },
];

// Notes shown on the Prices page.
export const PRICE_NOTES = [
  "Socks are mandatory for all children.",
  "Parents or guardians must stay on the premises.",
  "Extra time can be added at the counter at the regular hourly rate.",
  "Prices are inclusive of GST. (PLACEHOLDER: confirm)",
];
