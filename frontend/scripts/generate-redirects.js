// Runs before `craco build` (see package.json "prebuild"), alongside generate-sitemap.js.
// The admin dashboard already tracks slug renames in the backend's blog_redirects
// collection, and BlogPost.jsx follows them client-side via <Navigate replace> — but
// that only runs once React has mounted and fetched the old slug, so crawlers and
// link-preview bots that read the raw HTML response never see it. This bakes the same
// redirects into vercel.json as real HTTP 301s, which Vercel serves before any JS runs.
const fs = require("fs");
const path = require("path");
const https = require("https");
const http = require("http");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL || "";
const VERCEL_JSON = path.join(__dirname, "..", "vercel.json");

function fetchText(url, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https") ? https : http;
    const req = client.get(url, { timeout: 10000 }, (res) => {
      if ([301, 302, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
        res.resume();
        return resolve(fetchText(new URL(res.headers.location, url).toString(), redirectsLeft - 1));
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
      }
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => resolve(data));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
  });
}

function readExistingVercelJson() {
  try {
    return JSON.parse(fs.readFileSync(VERCEL_JSON, "utf-8"));
  } catch {
    return {};
  }
}

async function main() {
  const config = readExistingVercelJson();
  if (!BACKEND_URL) {
    console.warn("[redirects] REACT_APP_BACKEND_URL non defini, vercel.json laisse tel quel.");
    fs.writeFileSync(VERCEL_JSON, JSON.stringify(config, null, 2) + "\n", "utf-8");
    return;
  }
  try {
    const json = await fetchText(`${BACKEND_URL.replace(/\/api\/?$/, "")}/blog-redirects.json`);
    const redirects = JSON.parse(json);
    // Les redirections fixes de vercel.json (www -> sans www, avec "has")
    // sont gardées en tête ; seules celles des articles sont régénérées.
    const fixes = (config.redirects || []).filter((r) => r.has);
    config.redirects = [
      ...fixes,
      ...redirects.map((r) => ({ source: r.source, destination: r.destination, permanent: true })),
    ];
    fs.writeFileSync(VERCEL_JSON, JSON.stringify(config, null, 2) + "\n", "utf-8");
    console.log(`[redirects] ${redirects.length} redirection(s) 301 ecrite(s) dans vercel.json`);
  } catch (err) {
    console.warn(`[redirects] Echec recuperation backend (${err.message}), vercel.json laisse tel quel.`);
    fs.writeFileSync(VERCEL_JSON, JSON.stringify(config, null, 2) + "\n", "utf-8");
  }
}

main();
