/**
 * Vrai 404 (2026-12-10). Avant, toute adresse (/page-xyz,
 * /product/nexiste-pas…) répondait 200 avec la coquille du site.
 *
 * Ordre sur Vercel : redirections (www, anciens articles) → fichiers du
 * build (pages pré-rendues par scripts/prerender.js) → réécritures de
 * vercel.json. Cette fonction ne reçoit donc que :
 * - un produit / une catégorie / un article PAS pré-rendu (ajouté après le
 *   dernier déploiement, ou pré-rendu raté) : on demande à l'API s'il
 *   existe → 200 avec le site, sinon 404 ;
 * - toute autre adresse inconnue (type=404) : 404.
 * Le 404 sert index.html avec noindex ; React affiche la page 404 utile
 * (recherche, catégories), voir src/pages/NotFound.jsx.
 */
const API = (process.env.SSR_API_URL || "https://kami-street-shop.onrender.com").replace(/\/+$/, "");
const CHEMINS = { product: "products", category: "categories", blog: "blog" };

let template = null;
let templateAt = 0;

async function getTemplate(host) {
  if (template && Date.now() - templateAt < 5 * 60 * 1000) return template;
  const r = await fetch(`https://${host}/index.html`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`index.html ${r.status}`);
  template = await r.text();
  templateAt = Date.now();
  return template;
}

async function existe(type, slug) {
  const chemin = CHEMINS[type];
  if (!chemin || !slug) return false;
  try {
    const r = await fetch(`${API}/api/${chemin}/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return false;
    return true; // 200, ou API en difficulté : on ne déclare pas 404 à tort
  } catch {
    return true;
  }
}

module.exports = async (req, res) => {
  const { type = "404", slug = "" } = req.query || {};
  let html;
  try {
    html = await getTemplate(req.headers.host);
  } catch (e) {
    res.status(503).setHeader("Retry-After", "5");
    res.end("Service momentanément indisponible");
    return;
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  if (type !== "404" && (await existe(type, slug))) {
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
    res.status(200).send(html);
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
  res.status(404).send(html.replace(/<\/head>/i, '<meta name="robots" content="noindex" />\n</head>'));
};
