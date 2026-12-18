import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "@/lib/analytics";

// Envoie un page_view à chaque changement de page (18/12/2026). La première
// page est envoyée par loadAnalytics, une fois le tag chargé. Au moment du
// changement, document.title est encore celui de l'ancienne page :
// trackPageView attend le nouveau (au pire 2,5 s, puis envoie le titre du moment).
export default function PageViewTracker() {
  const location = useLocation();
  const premier = useRef(true);
  useEffect(() => {
    if (premier.current) { premier.current = false; return; }
    trackPageView(document.title);
  }, [location.pathname, location.search]);
  return null;
}
