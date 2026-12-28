import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/context/CartContext";
import { ShoppingBag, Minus, Plus } from "lucide-react";
import { motion } from "framer-motion";
import SEO, { SITE_URL } from "@/components/SEO";
import KlarnaBadge from "@/components/KlarnaBadge";
import NotFound from "@/pages/NotFound";

export default function ProductDetail() {
  const { slug } = useParams();
  const [p, setP] = useState(null);
  const [qty, setQty] = useState(1);
  const [selVarId, setSelVarId] = useState(null);
  const [selAttrs, setSelAttrs] = useState({});
  const [activeImg, setActiveImg] = useState(0);
  const [viewingGallery, setViewingGallery] = useState(false);
  const { addItem } = useCart();
  const [introuvable, setIntrouvable] = useState(false);

  useEffect(() => {
    setIntrouvable(false);
    api.get(`/products/${slug}`)
      .then(r => setP(r.data))
      .catch(e => { if (e?.response?.status === 404) setIntrouvable(true); });
  }, [slug]);

  useEffect(() => { setSelVarId(null); setSelAttrs({}); setQty(1); }, [slug]);

  if (introuvable) return <NotFound titre="Produit introuvable" />;
  if (!p) return <div className="p-12 text-center text-muted-foreground">Chargement...</div>;

  const variations = p.variations || [];
  // Ordre privilégié Couleur puis Taille (ordre d'achat naturel), puis tout autre attribut rencontré.
  const attrKeys = Array.from(new Set(variations.flatMap(v => Object.keys(v.attributes || {}))))
    .sort((a, b) => ["couleur", "taille"].indexOf(a.toLowerCase()) - ["couleur", "taille"].indexOf(b.toLowerCase()));
  const hasAttrs = attrKeys.length > 0;

  const selVar = hasAttrs
    ? (attrKeys.every(k => selAttrs[k]) ? variations.find(v => attrKeys.every(k => (v.attributes || {})[k] === selAttrs[k])) || null : null)
    : variations.find(v => v.id === selVarId) || null;

  const availableValues = (key) => Array.from(new Set(variations.map(v => (v.attributes || {})[key]).filter(Boolean)));
  const isValueAvailable = (key, value) => {
    const idx = attrKeys.indexOf(key);
    const priorKeys = attrKeys.slice(0, idx);
    return variations.some(v => {
      if ((v.attributes || {})[key] !== value) return false;
      if (!priorKeys.every(k => !selAttrs[k] || (v.attributes || {})[k] === selAttrs[k])) return false;
      return p.preorder || (v.stock ?? 0) > 0;
    });
  };
  const selectAttr = (key, value) => {
    setSelAttrs(prev => {
      const idx = attrKeys.indexOf(key);
      const next = { ...prev, [key]: value };
      attrKeys.slice(idx + 1).forEach(k => { delete next[k]; });
      return next;
    });
    setQty(1);
    setViewingGallery(false);
  };

  const currentPrice = selVar ? (selVar.sale_price || selVar.price) : (p.sale_price || p.price);
  const regularPrice = selVar ? (selVar.regular_price || selVar.price) : (p.regular_price || p.price);
  const isDiscounted = regularPrice > currentPrice;
  const images = p.images?.length ? p.images : ["https://images.unsplash.com/photo-1721637686340-de9f8cebda5a?w=800"];

  const shortDesc = p.short_description || (p.description || "").slice(0, 150);
  const metaDescription = `${p.name} au meilleur prix chez Kami Street : ${currentPrice.toFixed(2)} €. ${shortDesc}`.slice(0, 160);
  const availableStock = selVar ? selVar.stock : p.stock;
  const needsVariant = variations.length > 0 && !selVar;
  const outOfStock = !p.preorder && (selVar ? (selVar.stock ?? 0) <= 0 : (variations.length > 0 ? false : (p.stock ?? 0) <= 0));
  const mainImage = (!viewingGallery && selVar?.image) || images[activeImg];

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": p.name,
    "description": p.short_description || p.description || p.name,
    "image": images,
    "sku": p.id,
    "brand": { "@type": "Brand", "name": p.brands?.[0] || "Kami Street" },
    "category": p.categories?.[0],
    "offers": {
      "@type": "Offer",
      "url": `${SITE_URL}/product/${p.slug}`,
      "priceCurrency": "EUR",
      "price": currentPrice,
      "itemCondition": "https://schema.org/NewCondition",
      "availability": p.preorder
        ? "https://schema.org/PreOrder"
        : (p.stock || 0) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      "seller": { "@type": "Organization", "name": "Kami Street" },
    },
  };

  const handleAdd = () => {
    addItem({
      product_id: p.id,
      variation_id: selVar?.id || null,
      name: p.name + (selVar ? ` — ${selVar.name}` : ""),
      price: currentPrice,
      quantity: qty,
      image: selVar?.image || images[0],
      is_discounted: isDiscounted,
      bundle_enabled: !selVar && p.bundle_enabled,
      bundle_quantity: !selVar ? p.bundle_quantity : null,
      bundle_price: !selVar ? p.bundle_price : null,
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-12 grid md:grid-cols-2 gap-12">
      <SEO
        title={p.name}
        description={metaDescription}
        path={`/product/${p.slug}`}
        image={images[0]}
        type="product"
        jsonLd={productJsonLd}
      />
      <div>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="aspect-square bg-secondary overflow-hidden border border-border relative">
          {p.preorder && (
            <span className="absolute top-3 left-3 z-10 bg-black text-accent text-xs font-bold uppercase tracking-wider px-3 py-1.5">
              Précommande
            </span>
          )}
          {outOfStock && (
            <span className="absolute top-3 left-3 z-10 bg-destructive text-white text-xs font-bold uppercase tracking-wider px-3 py-1.5" data-testid="out-of-stock-badge">
              Rupture de stock
            </span>
          )}
          <img src={mainImage} alt={p.name} className={`w-full h-full object-cover ${outOfStock ? "grayscale opacity-60" : ""}`} data-testid="product-main-image" />
        </motion.div>
        {images.length > 1 && (
          <div className="flex flex-wrap gap-2 mt-3">
            {images.map((im, i) => (
              <button key={i} onClick={() => { setActiveImg(i); setViewingGallery(true); }} className={`w-16 h-16 sm:w-20 sm:h-20 shrink-0 border ${!selVar?.image && activeImg === i ? "border-accent" : "border-border"}`}>
                <img src={im} alt={`${p.name} — vue ${i + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="text-xs uppercase tracking-[0.3em] text-black dark:text-accent mb-2">{p.categories?.[0] || "Kami Street"}</div>
        <h1 className="display text-3xl md:text-4xl font-black mb-4" data-testid="product-title">{p.name}</h1>
        <div className="flex items-center gap-3 mb-6">
          {regularPrice > currentPrice && <span className="text-muted-foreground line-through">{regularPrice.toFixed(2)} €</span>}
          <span className={`display text-3xl font-black ${isDiscounted ? "text-red-600 dark:text-red-400" : "text-black dark:text-accent"}`} data-testid="product-price">{currentPrice.toFixed(2)} €</span>
        </div>
        {p.bundle_enabled && p.bundle_price > 0 && p.bundle_quantity > 1 && (
          <div className="border border-accent bg-accent/10 p-4 mb-6" data-testid="product-bundle-offer">
            <div className="text-xs uppercase tracking-widest font-bold text-black dark:text-accent">Offre spéciale</div>
            <div className="font-bold mt-1 text-red-600 dark:text-red-400">{p.bundle_quantity} achetés pour {p.bundle_price.toFixed(2)} €</div>
            <div className="text-sm text-muted-foreground mt-1">L'offre s'applique automatiquement dès que la quantité est atteinte.</div>
          </div>
        )}
        <div className="mb-6">
          <KlarnaBadge price={currentPrice} size="lg" />
        </div>
        {p.short_description && <p className="text-muted-foreground mb-6">{p.short_description}</p>}

        {variations.length > 0 && (
          <div className="mb-6 space-y-4">
            {hasAttrs ? attrKeys.map(key => (
              <div key={key}>
                <div className="text-sm uppercase tracking-widest font-bold mb-2">{key}</div>
                <div className="flex flex-wrap gap-2">
                  {availableValues(key).map(value => {
                    const available = isValueAvailable(key, value);
                    return (
                      <Badge
                        key={value}
                        data-testid={`variation-attr-${key}-${value}`}
                        onClick={() => available && selectAttr(key, value)}
                        className={`rounded-none px-4 py-2 ${selAttrs[key] === value ? "bg-accent text-black" : "bg-secondary text-foreground"} ${available ? "cursor-pointer" : "cursor-not-allowed opacity-40 line-through"}`}
                      >
                        {value}
                      </Badge>
                    );
                  })}
                </div>
              </div>
            )) : (
              <div>
                <div className="text-sm uppercase tracking-widest font-bold mb-2">Variantes</div>
                <div className="flex flex-wrap gap-2">
                  {variations.map(v => {
                    const available = p.preorder || (v.stock ?? 0) > 0;
                    return (
                      <Badge
                        key={v.id}
                        data-testid={`variation-${v.id}`}
                        onClick={() => { if (available) { setSelVarId(v.id); setViewingGallery(false); } }}
                        className={`rounded-none px-4 py-2 ${selVarId === v.id ? "bg-accent text-black" : "bg-secondary text-foreground"} ${available ? "cursor-pointer" : "cursor-not-allowed opacity-40 line-through"}`}
                      >
                        <span className={v.sale_price && v.sale_price < (v.regular_price || v.price) ? "text-red-600 dark:text-red-400" : ""}>{v.name} — {(v.sale_price || v.price).toFixed(2)} €</span>
                      </Badge>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-4 mb-6 flex-wrap">
          <div className="flex items-center border border-border shrink-0">
            <button onClick={() => setQty(Math.max(1, qty - 1))} className="p-3 hover:bg-secondary" disabled={outOfStock}><Minus className="w-4 h-4" /></button>
            <span className="px-6 font-bold" data-testid="product-qty">{qty}</span>
            <button
              onClick={() => setQty(q => (!p.preorder && availableStock != null && q >= availableStock) ? q : q + 1)}
              className="p-3 hover:bg-secondary disabled:opacity-40 disabled:cursor-not-allowed"
              disabled={outOfStock || (!p.preorder && availableStock != null && qty >= availableStock)}
            ><Plus className="w-4 h-4" /></button>
          </div>
          <Button
            className="cta-primary rounded-none flex-1 min-w-0 h-12 disabled:opacity-50 disabled:cursor-not-allowed"
            onClick={handleAdd}
            disabled={outOfStock || needsVariant}
            data-testid="add-to-cart-btn"
          >
            <ShoppingBag className="w-4 h-4 mr-2 shrink-0" />
            <span className="truncate">{outOfStock ? "Rupture de stock" : needsVariant ? "Choisissez une variante" : p.preorder ? "Précommander" : "Ajouter au panier"}</span>
          </Button>
        </div>
        {needsVariant && (
          <p className="text-xs text-red-600 dark:text-red-400 -mt-4 mb-6" data-testid="variant-required-hint">
            Merci de choisir une variante (couleur/taille) ci-dessus avant d'ajouter au panier.
          </p>
        )}

        {p.description && (
          <div className="mt-8 pt-8 border-t border-border">
            <div className="text-sm uppercase tracking-widest font-bold mb-3">Description</div>
            <p className="text-sm text-muted-foreground whitespace-pre-line">{p.description}</p>
          </div>
        )}
      </div>
    </div>
  );
}
