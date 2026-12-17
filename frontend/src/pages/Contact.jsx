import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MapPin, Phone, Mail, CheckCircle2 } from "lucide-react";
import SEO from "@/components/SEO";
import { api } from "@/lib/api";
import { gaEvent } from "@/lib/analytics";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

// Page Contact (2026-12-17) : formulaire court, envoyé à POST /api/contact
// (backend/server.py), qui le range dans la Messagerie du dashboard et
// prévient l'équipe. Évènement GA4 « contact » à l'envoi réussi.
const VIDE = { nom: "", telephone: "", email: "", modele: "", message: "", site_web: "" };

export default function Contact() {
  const [params] = useSearchParams();
  const [form, setForm] = React.useState({ ...VIDE, modele: params.get("modele") || "" });
  const [modeles, setModeles] = React.useState([]);
  const [envoi, setEnvoi] = React.useState(false);
  const [envoye, setEnvoye] = React.useState(false);
  const [erreur, setErreur] = React.useState("");

  React.useEffect(() => {
    api.get("/products", { params: { limit: 300 } })
      .then((r) => setModeles([...new Set((r.data || []).map((p) => p.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"))))
      .catch(() => {});
  }, []);

  const maj = (champ) => (e) => setForm({ ...form, [champ]: e.target.value });

  const envoyer = async (e) => {
    e.preventDefault();
    setErreur("");
    setEnvoi(true);
    try {
      await api.post("/contact", { ...form, modele: form.modele || null, page: "/contact" });
      gaEvent("contact", { form_name: "contact", modele: form.modele || undefined, page_path: "/contact" });
      setEnvoye(true);
      setForm({ ...VIDE });
    } catch (err) {
      const detail = err.response?.data?.detail;
      setErreur(typeof detail === "string" ? detail : "Vérifiez les champs (email, téléphone, message) puis réessayez.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-16" data-testid="contact-page">
      <SEO
        title="Contact"
        description="Contactez Kami Street à Épinay-sur-Seine : une question sur un fatbike, un scooter ou une trottinette électrique, un essai en magasin ? Réponse rapide."
        path="/contact"
      />
      <h1 className="display text-4xl md:text-5xl font-black mb-3">Contactez-nous</h1>
      <p className="text-muted-foreground max-w-2xl mb-10">
        Une question sur un modèle, un essai en magasin, une livraison ? Laissez-nous un message, on vous rappelle rapidement.
      </p>

      <div className="grid lg:grid-cols-3 gap-10">
        <div className="lg:col-span-2">
          {envoye ? (
            <div className="border border-border rounded-lg p-8 text-center" data-testid="contact-merci">
              <CheckCircle2 className="w-10 h-10 mx-auto mb-3 text-accent" />
              <p className="text-xl font-bold mb-2">Merci, votre message est bien envoyé.</p>
              <p className="text-muted-foreground mb-6">Nous revenons vers vous très vite, par téléphone ou par email.</p>
              <Button variant="outline" onClick={() => setEnvoye(false)}>Envoyer un autre message</Button>
            </div>
          ) : (
            <form onSubmit={envoyer} className="space-y-5" data-testid="contact-form" noValidate={false}>
              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <Label htmlFor="contact-nom">Nom *</Label>
                  <Input id="contact-nom" value={form.nom} onChange={maj("nom")} required minLength={2} maxLength={120} autoComplete="name" className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="contact-tel">Téléphone *</Label>
                  <Input id="contact-tel" type="tel" value={form.telephone} onChange={maj("telephone")} required minLength={6} maxLength={30} autoComplete="tel" placeholder="06 12 34 56 78" className="mt-1" />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-5">
                <div>
                  <Label htmlFor="contact-email">Email *</Label>
                  <Input id="contact-email" type="email" value={form.email} onChange={maj("email")} required autoComplete="email" className="mt-1" />
                </div>
                <div>
                  <Label htmlFor="contact-modele">Modèle qui vous intéresse <span className="text-muted-foreground">(facultatif)</span></Label>
                  <Input id="contact-modele" list="contact-modeles" value={form.modele} onChange={maj("modele")} maxLength={200} placeholder="Ex. un fatbike, une trottinette…" className="mt-1" />
                  <datalist id="contact-modeles">
                    {modeles.map((m) => <option key={m} value={m} />)}
                  </datalist>
                </div>
              </div>
              <div>
                <Label htmlFor="contact-message">Message *</Label>
                <Textarea id="contact-message" value={form.message} onChange={maj("message")} required minLength={5} maxLength={5000} rows={6} className="mt-1" />
              </div>
              {/* Piège à robots : invisible pour les visiteurs. */}
              <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
                <label htmlFor="contact-site-web">Site web</label>
                <input id="contact-site-web" tabIndex={-1} autoComplete="off" value={form.site_web} onChange={maj("site_web")} />
              </div>
              <p className="text-xs text-muted-foreground">
                Vos coordonnées servent uniquement à répondre à votre demande. Voir notre{" "}
                <Link to="/politique-confidentialite" className="underline">politique de confidentialité</Link>.
              </p>
              {erreur && <p className="text-sm text-red-600" role="alert">{erreur}</p>}
              <Button type="submit" disabled={envoi} className="uppercase tracking-widest" data-testid="contact-envoyer">
                {envoi ? "Envoi…" : "Envoyer"}
              </Button>
            </form>
          )}
        </div>

        <aside className="space-y-4 text-sm">
          <div className="border border-border rounded-lg p-6 space-y-4">
            <p className="font-bold uppercase tracking-widest">Kami Street</p>
            <p className="flex items-start gap-2"><MapPin className="w-4 h-4 shrink-0 mt-0.5" /> 59 Av. Joffre, 93800 Épinay-sur-Seine</p>
            <p className="flex items-center gap-2"><Phone className="w-4 h-4 shrink-0" /> <a href="tel:+33180907251" className="hover:text-accent">+33 1 80 90 72 51</a></p>
            <p className="flex items-center gap-2"><Mail className="w-4 h-4 shrink-0" /> <a href="mailto:contact@kamistreet.fr" className="hover:text-accent">contact@kamistreet.fr</a></p>
            <p className="text-muted-foreground">Essai des modèles en magasin, sur rendez-vous.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
