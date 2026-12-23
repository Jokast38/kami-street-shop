import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { Search } from "lucide-react";
import { api } from "@/lib/api";

// Page 404 (2026-12-10). Le serveur (api/page.js) renvoie déjà le statut 404
// et noindex ; ici on aide le visiteur à retrouver son chemin : recherche
// produit et principales catégories.
export default function NotFound({ titre = "Page introuvable" }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    api.get("/categories")
      .then((r) => {
        const liste = (r.data || [])
          // « accueil » : ancienne catégorie WooCommerce, redirigée vers /shop (seo-redirects.json).
          .filter((c) => c.slug && c.name && c.slug !== "accueil" && !c.parent_slug && (c.count ?? 1) > 0)
          .sort((a, b) => (b.count || 0) - (a.count || 0))
          .slice(0, 8);
        setCategories(liste);
      })
      .catch(() => {});
  }, []);

  const chercher = (e) => {
    e.preventDefault();
    const terme = q.trim();
    navigate(terme ? `/shop?q=${encodeURIComponent(terme)}` : "/shop");
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-24 text-center" data-testid="page-404">
      <Helmet>
        <title>{titre} | Kami Street</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <p className="display text-7xl font-black mb-2">404</p>
      <h1 className="display text-3xl md:text-4xl font-black mb-4">{titre}</h1>
      <p className="text-muted-foreground mb-8">
        Cette page n'existe pas ou n'est plus disponible. Cherchez un produit ou parcourez nos catégories.
      </p>

      <form onSubmit={chercher} className="flex max-w-md mx-auto mb-10 border border-border">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Vélo, trottinette, casque..."
          aria-label="Rechercher un produit"
          className="flex-1 px-4 py-3 bg-transparent outline-none"
        />
        <button type="submit" className="cta-primary px-5 py-3 inline-flex items-center gap-2">
          <Search className="w-4 h-4" /> Rechercher
        </button>
      </form>

      {categories.length > 0 && (
        <div className="mb-10">
          <h2 className="font-bold mb-4">Nos catégories</h2>
          <div className="flex flex-wrap justify-center gap-2">
            {categories.map((c) => (
              <Link
                key={c.slug}
                to={`/product-category/${c.slug}`}
                className="border border-border px-4 py-2 hover:bg-muted transition-colors"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="cta-primary px-6 py-3 inline-block">Accueil</Link>
        <Link to="/shop" className="border border-border px-6 py-3 inline-block">Boutique</Link>
        <Link to="/blog" className="border border-border px-6 py-3 inline-block">Blog</Link>
      </div>
    </div>
  );
}
