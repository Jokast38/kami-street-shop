// Google Analytics Kami Street (15/12/2026). Le tag était écrit en dur dans
// public/index.html avec %REACT_APP_GA_ID%, variable absente sur Vercel : le site
// en ligne chargeait « id=%REACT_APP_GA_ID% » et rien n'arrivait dans GA. Il se
// chargeait aussi avant le choix du bandeau cookies. Désormais : chargé seulement
// après « Accepter » (CookieConsent, clé ks_cookie_consent), avec l'ID de la
// propriété Kami Street en secours si la variable n'est pas définie au build.
export const GA_ID = (process.env.REACT_APP_GA_ID || "").startsWith("G-") ? process.env.REACT_APP_GA_ID : "G-KEXWXC5JRG";
export const CONSENT_KEY = "ks_cookie_consent";

const hasConsent = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === "accepted";
  } catch {
    return false;
  }
};

// Seul le vrai domaine est suivi (18/12/2026) : les adresses de test Vercel
// (*.vercel.app) et le poste local n'envoient plus rien à GA4.
const DOMAINES_SUIVIS = ["kamistreet.fr", "www.kamistreet.fr"];
const domaineSuivi = () => DOMAINES_SUIVIS.includes(window.location.hostname);

export function loadAnalytics() {
  if (typeof window === "undefined" || !hasConsent() || document.getElementById("ga4-tag")) return;
  if (!domaineSuivi()) return;
  const path = window.location.pathname;
  if (path.startsWith("/admin")) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  // Pages vues envoyées par trackPageView (titre de la page affichée), pas
  // automatiquement : sinon GA4 prenait le titre de la page précédente.
  window.gtag("config", GA_ID, { send_page_view: false });
  const s = document.createElement("script");
  s.id = "ga4-tag";
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
  trackPageView();
}

// Page vue d'un site React (18/12/2026) : au changement de page, le titre
// (react-helmet) n'est posé qu'après l'affichage, parfois après le
// chargement du produit ou de l'article. On attend donc le titre de la
// nouvelle page (2,5 s au plus) avant d'envoyer le page_view, avec son
// adresse et son titre exacts.
const TITRE_GENERIQUE = "Fatbikes Électriques à Épinay-sur-Seine | Kami Street";
let pageEnCours = null;
export function trackPageView(titreAvant) {
  if (typeof window === "undefined" || typeof window.gtag !== "function" || !hasConsent() || !domaineSuivi()) return;
  if (window.location.pathname.startsWith("/admin")) return;
  const page = window.location.pathname + window.location.search;
  pageEnCours = page;
  const debut = Date.now();
  const essai = () => {
    if (pageEnCours !== page) return; // on a déjà changé de page
    const titre = document.title;
    const pret = titre && titre !== titreAvant && (titre !== TITRE_GENERIQUE || window.location.pathname === "/");
    if (!pret && Date.now() - debut < 2500) { setTimeout(essai, 100); return; }
    gaEvent("page_view", { page_title: titre, page_location: window.location.href, page_path: page });
  };
  setTimeout(essai, 50);
}

export function gaEvent(name, params = {}) {
  if (typeof window.gtag !== "function" || !hasConsent()) return;
  try {
    window.gtag("event", name, params);
  } catch {
    // le suivi ne doit jamais bloquer le site
  }
}

// Conversion « appel » : clic sur un lien tel: n'importe où sur le site.
let callListener = false;
export function trackPhoneClicks() {
  if (callListener || typeof document === "undefined") return;
  callListener = true;
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a) gaEvent("appel", { phone_number: a.getAttribute("href").slice(4), page_path: window.location.pathname });
  }, true);
}
