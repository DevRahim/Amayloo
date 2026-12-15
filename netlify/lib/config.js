// =====================================================================
//  AMAYLOO PLAY HOUSE — MAIN SETTINGS FILE
//  Edit prices, timings, phone numbers and text here. Then redeploy (see README).
//  Every text has an English version and a Hindi version (…Hi / hi).
//  Values marked PLACEHOLDER must be replaced with real details.
// =====================================================================

export const SITE = {
  name: "Amayloo Play House",
  domain: "amayloo.com",
  tagline: "A safe, clean and joyful play area for little ones",
  taglineHi: "बच्चों के लिए सुरक्षित, साफ़ और मज़ेदार खेल की जगह",
  phone: "+91 00000 00000",            // PLACEHOLDER
  whatsapp: "910000000000",            // PLACEHOLDER: country code + number, no + or spaces
  address: "PLACEHOLDER: full address, city, state, PIN",
  addressHi: "PLACEHOLDER: पूरा पता, शहर, राज्य, पिन कोड",
  mapsLink: "https://maps.google.com/?q=Amayloo+Play+House", // PLACEHOLDER: paste your real Google Maps link
  hours: "Every day · 10:00 AM – 8:00 PM", // PLACEHOLDER
  hoursHi: "हर दिन · सुबह 10:00 बजे – शाम 8:00 बजे", // PLACEHOLDER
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
    nameHi: "30 मिनट",
    minutes: 30,
    price: 150,                         // PLACEHOLDER
    description: "A quick play session for one child.",
    descriptionHi: "एक बच्चे के लिए छोटा खेल सत्र।",
  },
  {
    id: "60",
    name: "1 Hour",
    nameHi: "1 घंटा",
    minutes: 60,
    price: 250,                         // PLACEHOLDER
    description: "Our most popular choice.",
    descriptionHi: "हमारा सबसे लोकप्रिय विकल्प।",
    popular: true,
  },
  {
    id: "120",
    name: "2 Hours",
    nameHi: "2 घंटे",
    minutes: 120,
    price: 400,                         // PLACEHOLDER
    description: "Extra time for longer fun.",
    descriptionHi: "लंबे मज़े के लिए अतिरिक्त समय।",
  },
  {
    id: "day",
    name: "Full Day Pass",
    nameHi: "फुल डे पास",
    minutes: 600,                       // 10 hours — PLACEHOLDER
    price: 700,                         // PLACEHOLDER
    description: "Stay all day until closing time.",
    descriptionHi: "बंद होने के समय तक पूरे दिन रहें।",
  },
];

// Notes shown on the Prices page.
export const PRICE_NOTES = [
  {
    en: "Socks are mandatory for all children.",
    hi: "सभी बच्चों के लिए मोज़े अनिवार्य हैं।",
  },
  {
    en: "Parents or guardians must stay on the premises.",
    hi: "माता-पिता या अभिभावक परिसर में ही रहें।",
  },
  {
    en: "Extra time can be added at the counter at the regular hourly rate.",
    hi: "अतिरिक्त समय काउंटर पर नियमित घंटे की दर से जोड़ा जा सकता है।",
  },
  {
    en: "Prices are inclusive of GST. (PLACEHOLDER: confirm)",
    hi: "सभी कीमतें GST सहित हैं। (PLACEHOLDER: पुष्टि करें)",
  },
];
