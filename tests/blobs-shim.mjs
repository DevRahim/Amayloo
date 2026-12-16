// In-memory stand-in for @netlify/blobs, used only for local development and tests.
const stores = new Map();
const bucket = (name) => {
  if (!stores.has(name)) stores.set(name, new Map());
  return stores.get(name);
};

// Real Netlify Blobs needs this for Lambda-style functions; the test store needs nothing.
export function connectLambda() {}

export function getStore(opts) {
  const name = typeof opts === "string" ? opts : opts.name;
  const m = bucket(name);
  return {
    async get(key, { type } = {}) {
      const rec = m.get(key);
      if (!rec) return null;
      return type === "json" ? JSON.parse(rec.data) : rec.data;
    },
    async getWithMetadata(key) {
      const rec = m.get(key);
      return rec ? { data: rec.data, metadata: rec.metadata, etag: "x" } : null;
    },
    async getMetadata(key) {
      const rec = m.get(key);
      return rec ? { etag: "x", metadata: rec.metadata } : null;
    },
    async setJSON(key, value) {
      m.set(key, { data: JSON.stringify(value), metadata: {} });
    },
    async set(key, data, { metadata = {} } = {}) {
      m.set(key, { data, metadata });
    },
    async delete(key) {
      m.delete(key);
    },
    async list({ prefix = "" } = {}) {
      return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    },
  };
}
