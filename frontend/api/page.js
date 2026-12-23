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
 * - toute autre adresse inconnue (type=404) : 404 ;
 * - une page de démo de l'ancien thème (type=410) : 410.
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

// Renvoie false (n'existe pas), true (existe, ou API en difficulté : on ne
// déclare pas 404 à tort) ou l'objet renvoyé par l'API.
async function existe(type, slug) {
  const chemin = CHEMINS[type];
  if (!chemin || !slug) return false;
  try {
    const r = await fetch(`${API}/api/${chemin}/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(8000) });
    if (r.status === 404) return false;
    if (!r.ok) return true;
    return (await r.json().catch(() => null)) || true;
  } catch {
    return true;
  }
}

const echapper = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Titre propre à la page (2026-12-17), comme src/components/SEO.jsx :
// « nom du produit / de la catégorie / titre de l'article | Kami Street ».
function avecTitre(html, data) {
  const brut = data && typeof data === "object" ? (data.name || data.title || "") : "";
  const nom = String(brut).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  if (!nom) return html;
  const titre = /kami street/i.test(nom) ? nom : `${nom} | Kami Street`;
  return html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title data-static>${echapper(titre)}</title>`);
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
  const trouve = type !== "404" && type !== "410" ? await existe(type, slug) : false;
  if (trouve) {
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
    res.status(200).send(avecTitre(html, trouve));
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=300");
  // 410 : pages de démo de l'ancien thème WordPress (seo-redirects.json « disparues »),
  // supprimées pour de bon — Google les retire plus vite qu'avec un 404.
  res.status(type === "410" ? 410 : 404).send(html.replace(/<\/head>/i, '<meta name="robots" content="noindex" />\n</head>'));
};
