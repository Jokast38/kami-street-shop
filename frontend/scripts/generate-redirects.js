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

// Redirections fixes et pages disparues (410) : seo-redirects.json.
const FIXES_JSON = path.join(__dirname, "..", "seo-redirects.json");
// Toute adresse finissant par / → la même sans / (301 en un saut). Les pages du site
// n'ont jamais de / final (canonical et sitemap) ; avant, /x/ répondait 200 avec la
// coquille du site (2026-12-23).
const SANS_SLASH = { source: "/:path+/", destination: "/:path+", statusCode: 301 };
const REECRITURE_410 = "/api/page?type=410";

function lireFixes() {
  try {
    const j = JSON.parse(fs.readFileSync(FIXES_JSON, "utf-8"));
    return { redirects: j.redirects || [], disparues: j.disparues || [] };
  } catch (err) {
    console.warn(`[redirects] seo-redirects.json illisible (${err.message})`);
    return { redirects: [], disparues: [] };
  }
}

// Chaque source avec et sans / final, pour que /x/ aille directement à la cible
// (sinon : /x/ → /x → cible, deux sauts).
const deuxFormes = (source, destination) => [
  { source, destination, statusCode: 301 },
  { source: `${source}/`, destination, statusCode: 301 },
];

function composer(config, articles) {
  const fixes = lireFixes();
  const www = (config.redirects || []).filter((r) => r.has);
  config.redirects = [
    ...www,
    ...fixes.redirects.flatMap((r) => deuxFormes(r.source, r.destination)),
    ...articles.flatMap((r) => deuxFormes(r.source, r.destination)),
    SANS_SLASH,
  ];
  const rewrites = (config.rewrites || []).filter((r) => r.destination !== REECRITURE_410);
  const fin = rewrites.findIndex((r) => r.source === "/:path*");
  const gone = fixes.disparues.map((source) => ({ source, destination: REECRITURE_410 }));
  rewrites.splice(fin < 0 ? rewrites.length : fin, 0, ...gone);
  config.rewrites = rewrites;
  return { nFixes: fixes.redirects.length, nGone: gone.length };
}

// Backend injoignable : on reprend les 301 d'articles déjà présentes dans vercel.json.
function articlesExistants(config) {
  const fixes = new Set(lireFixes().redirects.map((r) => r.source));
  return (config.redirects || []).filter(
    (r) => !r.has && r.source !== SANS_SLASH.source && !r.source.endsWith("/") && !fixes.has(r.source),
  );
}

async function main() {
  const config = readExistingVercelJson();
  let articles = null;
  if (!BACKEND_URL) {
    console.warn("[redirects] REACT_APP_BACKEND_URL non defini, 301 des articles reprises de vercel.json.");
  } else {
    try {
      const json = await fetchText(`${BACKEND_URL.replace(/\/api\/?$/, "")}/blog-redirects.json`);
      articles = JSON.parse(json);
    } catch (err) {
      console.warn(`[redirects] Echec recuperation backend (${err.message}), 301 des articles reprises de vercel.json.`);
    }
  }
  if (!articles) articles = articlesExistants(config);
  const { nFixes, nGone } = composer(config, articles);
  fs.writeFileSync(VERCEL_JSON, JSON.stringify(config, null, 2) + "\n", "utf-8");
  console.log(`[redirects] ${articles.length} article(s), ${nFixes} fixe(s), ${nGone} page(s) 410 ecrites dans vercel.json`);
}

main();
