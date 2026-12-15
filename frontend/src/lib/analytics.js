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

export function loadAnalytics() {
  if (typeof window === "undefined" || !hasConsent() || document.getElementById("ga4-tag")) return;
  const path = window.location.pathname;
  if (path.startsWith("/admin")) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", GA_ID);
  const s = document.createElement("script");
  s.id = "ga4-tag";
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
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
