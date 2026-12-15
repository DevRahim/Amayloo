// Local dev server: serves public/ and runs the Netlify function at /api/* in-process.
// Uses an in-memory Blobs shim (tests/blobs-shim.mjs), so data resets on restart.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(root, "public");
process.env.STAFF_PASSWORD ||= "amayloo-test";
process.env.SESSION_SECRET ||= "local-dev-secret";
const port = Number(process.env.PORT || 8888);

const { handler } = await import(pathToFileURL(path.join(root, "netlify/functions/api.js")).href);
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    let body = "";
    for await (const chunk of req) body += chunk;
    const event = {
      path: url.pathname,
      httpMethod: req.method,
      headers: req.headers,
      body: body || null,
      isBase64Encoded: false,
    };
    const out = await handler(event);
    res.writeHead(out.statusCode, out.headers || { "content-type": "application/json" });
    res.end(out.isBase64Encoded ? Buffer.from(out.body, "base64") : out.body);
    return;
  }
  // Pretty URLs like /prices -> prices.html (matches Netlify behaviour)
  let file = path.join(publicDir, decodeURIComponent(url.pathname));
  if (url.pathname.endsWith("/")) file = path.join(file, "index.html");
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (fs.existsSync(file + ".html")) file += ".html";
    else {
      res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
      res.end(fs.readFileSync(path.join(publicDir, "404.html")));
      return;
    }
  }
  res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

server.listen(port, () => console.log(`Amayloo dev server on http://localhost:${port}`));
