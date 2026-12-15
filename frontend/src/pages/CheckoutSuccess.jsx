import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useCart } from "@/context/CartContext";
import { CheckCircle2 } from "lucide-react";
import { gaEvent } from "@/lib/analytics";

// Conversion GA4 « achat » (évènement standard purchase), une seule fois par
// commande payée même si la page est rechargée.
function trackPurchase(sid, status) {
  const key = `ks_ga_purchase_${sid}`;
  try {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, "1");
  } catch { /* stockage indisponible : on envoie quand même */ }
  gaEvent("purchase", { transaction_id: String(status.order_no || sid), currency: "EUR", value: Number(status.total || 0) });
}

export default function CheckoutSuccess() {
  const [sp] = useSearchParams();
  const [status, setStatus] = useState(null);
  const { clear } = useCart();

  useEffect(() => {
    const sid = sp.get("session_id");
    if (!sid) return;
    let tries = 0;
    const poll = () => {
      api.get(`/checkout/status/${sid}`).then(r => {
        setStatus(r.data);
        if (r.data.payment_status === "paid") { clear(); trackPurchase(sid, r.data); }
        else if (tries++ < 10) setTimeout(poll, 2000);
      }).catch(() => {});
    };
    poll();
  }, [sp, clear]);

  return (
    <div className="max-w-2xl mx-auto px-6 py-24 text-center">
      <CheckCircle2 className="w-16 h-16 text-accent mx-auto mb-6" />
      <h1 className="display text-3xl md:text-4xl font-black mb-4" data-testid="success-title">Merci pour votre commande</h1>
      {status && (
        <>
          <p className="text-muted-foreground mb-2">Commande #{status.order_no}</p>
          <p className="text-muted-foreground mb-6">Total : <span className="text-black dark:text-accent font-bold">{status.total?.toFixed(2)} €</span></p>
          <p className="text-sm text-muted-foreground mb-8">Statut : {status.payment_status === "paid" ? "Payé ✓" : "En attente..."}</p>
        </>
      )}
      <p className="mb-8 text-muted-foreground">Un email de confirmation vous a été envoyé.</p>
      <Link to="/shop" className="cta-primary px-6 py-3 inline-block">Continuer mes achats</Link>
    </div>
  );
}
