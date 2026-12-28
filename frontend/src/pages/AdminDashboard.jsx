import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { LogOut, RefreshCw, Plus, Trash2, Edit, Package, ShoppingCart, FileText, Image, TrendingUp, CreditCard, CheckCircle2, XCircle, Download, Receipt, Users, Send, Mail, Inbox, ArrowUpRight, ArrowDownLeft, ChevronLeft, ChevronRight, Truck } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { Sun, Moon } from "lucide-react";

const stripHtml = (html) => (html || "").replace(/<[^>]+>/g, "").trim();
const slugify = (text) => (text || "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "");

export default function AdminDashboard() {
  const { email, role, logout, authAxios } = useAuth();
  const isAdmin = role === "admin";
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [stats, setStats] = useState({});
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [blog, setBlog] = useState([]);
  const [banners, setBanners] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [promos, setPromos] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);

  const loadAll = useCallback(() => {
    authAxios.get("/admin/stats").then(r => setStats(r.data)).catch(() => {});
    authAxios.get("/admin/products").then(r => setProducts(r.data)).catch(() => {});
    authAxios.get("/admin/orders").then(r => setOrders(r.data)).catch(() => {});
    authAxios.get("/admin/blog").then(r => setBlog(r.data)).catch(() => {});
    authAxios.get("/admin/banners").then(r => setBanners(r.data)).catch(() => {});
    authAxios.get("/admin/invoices").then(r => setInvoices(r.data)).catch(() => {});
    authAxios.get("/admin/promos").then(r => setPromos(r.data)).catch(() => {});
    authAxios.get("/admin/sync/status").then(r => setSyncStatus(r.data)).catch(() => {});
  }, [authAxios]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const doLogout = () => { logout(); nav("/admin/login"); };

  const syncAll = async () => {
    setSyncing(true);
    try {
      const { data } = await authAxios.post("/admin/sync/all");
      toast.success(`Sync OK: ${data.wordpress?.imported || 0} articles WordPress`);
      loadAll();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur de sync");
    } finally { setSyncing(false); }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border sticky top-0 bg-background/90 backdrop-blur-xl z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="display text-xl font-black shrink-0">KAMI<span className="text-accent">.</span>ADMIN</div>
            <span className="text-xs text-muted-foreground truncate hidden sm:inline">{email}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {syncStatus?.last_sync_at && (
              <span className="text-xs text-muted-foreground hidden md:inline" data-testid="last-sync-info">
                {syncStatus.last_sync_ok === false ? "⚠ Échec" : "Auto-sync"} · {new Date(syncStatus.last_sync_at).toLocaleString("fr-FR")}
              </span>
            )}
            <Button onClick={syncAll} disabled={syncing} variant="outline" className="rounded-none" data-testid="sync-all-btn">
              <RefreshCw className={`w-4 h-4 sm:mr-2 ${syncing ? "animate-spin" : ""}`} /> <span className="hidden sm:inline">Synchroniser WordPress</span><span className="sm:hidden">Sync</span>
            </Button>
            <Button onClick={toggle} variant="ghost" size="icon">{theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}</Button>
            <Button onClick={doLogout} variant="ghost" size="icon" data-testid="admin-logout-btn"><LogOut className="w-4 h-4" /></Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard icon={<Package />} label="Produits" value={stats.total_products} testId="stat-products" />
          <StatCard icon={<ShoppingCart />} label="Commandes" value={stats.total_orders} testId="stat-orders" />
          <StatCard icon={<TrendingUp />} label="Chiffre d'affaires" value={`${(stats.revenue || 0).toFixed(2)} €`} testId="stat-revenue" />
          <StatCard icon={<FileText />} label="Articles blog" value={stats.total_blog} testId="stat-blog" />
        </div>

        <Tabs defaultValue="products">
          <TabsList className="rounded-none w-full overflow-x-auto justify-start flex-nowrap">
            <TabsTrigger value="products" data-testid="tab-products" className="shrink-0">Produits</TabsTrigger>
            <TabsTrigger value="orders" data-testid="tab-orders" className="shrink-0">Commandes</TabsTrigger>
            <TabsTrigger value="pos" data-testid="tab-pos" className="shrink-0">Vente en boutique</TabsTrigger>
            <TabsTrigger value="blog" data-testid="tab-blog" className="shrink-0">Blog</TabsTrigger>
            <TabsTrigger value="banners" data-testid="tab-banners" className="shrink-0">Bannières</TabsTrigger>
            {isAdmin && <TabsTrigger value="payments" data-testid="tab-payments" className="shrink-0">Paiement</TabsTrigger>}
            <TabsTrigger value="invoices" data-testid="tab-invoices" className="shrink-0">Factures</TabsTrigger>
            <TabsTrigger value="promos" data-testid="tab-promos" className="shrink-0">Codes promo</TabsTrigger>
            <TabsTrigger value="mailbox" data-testid="tab-mailbox" className="shrink-0">Messagerie</TabsTrigger>
            <TabsTrigger value="campaigns" data-testid="tab-campaigns" className="shrink-0">Campagnes</TabsTrigger>
            <TabsTrigger value="marketing" data-testid="tab-marketing" className="shrink-0">Marketing</TabsTrigger>
            <TabsTrigger value="cdiscount" data-testid="tab-cdiscount" className="shrink-0">Cdiscount</TabsTrigger>
            {isAdmin && <TabsTrigger value="collaborators" data-testid="tab-collaborators" className="shrink-0">Collaborateurs</TabsTrigger>}
          </TabsList>

          <TabsContent value="products" className="mt-6">
            <ProductsPanel items={products} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="orders" className="mt-6">
            <OrdersPanel items={orders} products={products} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="pos" className="mt-6">
            <PosPanel products={products} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="blog" className="mt-6">
            <BlogPanel items={blog} products={products} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="banners" className="mt-6">
            <BannersPanel items={banners} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          {isAdmin && (
            <TabsContent value="payments" className="mt-6">
              <PaymentsPanel authAxios={authAxios} />
            </TabsContent>
          )}
          <TabsContent value="invoices" className="mt-6">
            <InvoicesPanel items={invoices} orders={orders} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="promos" className="mt-6">
            <PromosPanel items={promos} authAxios={authAxios} reload={loadAll} />
          </TabsContent>
          <TabsContent value="mailbox" className="mt-6">
            <MailboxPanel authAxios={authAxios} />
          </TabsContent>
          <TabsContent value="campaigns" className="mt-6">
            <CampaignsPanel authAxios={authAxios} />
          </TabsContent>
          <TabsContent value="marketing" className="mt-6">
            <MarketingPanel authAxios={authAxios} />
          </TabsContent>
          <TabsContent value="cdiscount" className="mt-6">
            <CdiscountPanel products={products} authAxios={authAxios} reloadProducts={loadAll} />
          </TabsContent>
          {isAdmin && (
            <TabsContent value="collaborators" className="mt-6">
              <CollaboratorsPanel authAxios={authAxios} currentEmail={email} />
            </TabsContent>
          )}
        </Tabs>
      </div>
    </div>
  );
}

const StatCard = ({ icon, label, value, testId }) => (
  <Card className="rounded-none border-border" data-testid={testId}>
    <CardContent className="p-4 flex items-center gap-3">
      <div className="text-accent">{icon}</div>
      <div>
        <div className="text-xs uppercase tracking-widest text-muted-foreground">{label}</div>
        <div className="display text-2xl font-black">{value ?? "-"}</div>
      </div>
    </CardContent>
  </Card>
);

const WC_STATUS_LABELS = {
  publish: "Publié",
  private: "Privé",
  draft: "Brouillon",
  pending: "En attente",
};

const PRODUCTS_PAGE_SIZE = 20;

function ProductsPanel({ items, authAxios, reload }) {
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [uploading, setUploading] = useState(false);
  const [newImageUrl, setNewImageUrl] = useState("");
  const [page, setPage] = useState(1);

  const emptyProd = { name: "", description: "", short_description: "", price: 0, sale_price: null, stock: 0, categories: "", brands: "", images: [], featured: false, active: true, preorder: false, bundle_enabled: false, bundle_quantity: 2, bundle_price: null, variations: [], gtin: "", colissimo_eligible: false };
  const [form, setForm] = useState(emptyProd);

  const filtered = statusFilter === "all" ? items : items.filter(p => (p.wc_status || (p.active ? "publish" : "draft")) === statusFilter);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PRODUCTS_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const paginated = filtered.slice((safePage - 1) * PRODUCTS_PAGE_SIZE, safePage * PRODUCTS_PAGE_SIZE);

  useEffect(() => { setPage(1); }, [statusFilter]);

  const attributesToText = (attrs) => Object.entries(attrs || {}).filter(([k]) => !["couleur", "taille"].includes(k.trim().toLowerCase())).map(([k, v]) => `${k}: ${v}`).join(", ");
  const textToAttributes = (text) => Object.fromEntries((text || "").split(",").map(s => s.trim()).filter(Boolean).map(pair => {
    const [k, ...rest] = pair.split(":");
    return [k.trim(), rest.join(":").trim()];
  }).filter(([k]) => k));
  const pickAttr = (attrs, key) => Object.entries(attrs || {}).find(([k]) => k.trim().toLowerCase() === key)?.[1] || "";

  const openNew = () => { setEditing(null); setForm(emptyProd); setNewImageUrl(""); setOpen(true); };
  const openEdit = (p) => {
    setEditing(p);
    setForm({
      ...p,
      categories: (p.categories || []).join(", "),
      brands: (p.brands || []).join(", "),
      images: p.images || [],
      variations: (p.variations || []).map(v => ({
        ...v,
        color: pickAttr(v.attributes, "couleur"),
        size: pickAttr(v.attributes, "taille"),
        attributesText: attributesToText(v.attributes),
      })),
    });
    setNewImageUrl("");
    setOpen(true);
  };

  const addVariation = () => setForm(f => ({ ...f, variations: [...(f.variations || []), { id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: "", price: "", sale_price: "", stock: 0, color: "", size: "", attributesText: "", image: "" }] }));
  const updateVariation = (idx, field, value) => setForm(f => ({ ...f, variations: f.variations.map((v, i) => i === idx ? { ...v, [field]: value } : v) }));
  const removeVariation = (idx) => setForm(f => ({ ...f, variations: f.variations.filter((_, i) => i !== idx) }));

  const addImageUrl = () => {
    const url = newImageUrl.trim();
    if (!url) return;
    setForm({ ...form, images: [...form.images, url] });
    setNewImageUrl("");
  };
  const removeImage = (idx) => setForm({ ...form, images: form.images.filter((_, i) => i !== idx) });

  const uploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post("/admin/uploads/image", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm(f => ({ ...f, images: [...f.images, data.url] }));
      toast.success("Image envoyée");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi de l'image");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const save = async () => {
    const body = {
      ...form,
      price: parseFloat(form.price) || 0,
      sale_price: form.sale_price ? parseFloat(form.sale_price) : null,
      stock: parseInt(form.stock) || 0,
      categories: (form.categories || "").split(",").map(s => s.trim()).filter(Boolean),
      brands: (form.brands || "").split(",").map(s => s.trim()).filter(Boolean),
      images: form.images || [],
      variations: (form.variations || []).map(v => ({
        id: v.id,
        name: v.name || [v.color, v.size].filter(Boolean).join(" / "),
        price: v.price ? parseFloat(v.price) : 0,
        sale_price: v.sale_price ? parseFloat(v.sale_price) : null,
        stock: parseInt(v.stock) || 0,
        attributes: {
          ...(v.color ? { Couleur: v.color } : {}),
          ...(v.size ? { Taille: v.size } : {}),
          ...textToAttributes(v.attributesText),
        },
        image: v.image || "",
      })),
    };
    try {
      if (editing) await authAxios.put(`/admin/products/${editing.id}`, body);
      else await authAxios.post(`/admin/products`, body);
      toast.success("Produit enregistré");
      setOpen(false); reload();
    } catch (e) { toast.error("Erreur"); }
  };

  const del = async (id) => {
    if (!confirm("Supprimer ce produit ?")) return;
    await authAxios.delete(`/admin/products/${id}`);
    toast.success("Supprimé"); reload();
  };

  // Applies a partial change (ex: juste le stock ou juste preorder) sans passer par le
  // formulaire complet, en renvoyant quand même le produit entier : le PUT remplace tout
  // le document ProductIn, donc omettre un champ reviendrait à l'effacer.
  const quickUpdate = async (p, overrides) => {
    const body = {
      name: p.name, slug: p.slug, description: p.description || "", short_description: p.short_description || "",
      price: p.price, sale_price: p.sale_price ?? null, stock: p.stock ?? 0,
      categories: p.categories || [], brands: p.brands || [], images: p.images || [],
      variations: p.variations || [], featured: !!p.featured, active: p.active !== false,
      preorder: !!p.preorder, bundle_enabled: !!p.bundle_enabled,
      bundle_quantity: p.bundle_quantity || 2, bundle_price: p.bundle_price ?? null, gtin: p.gtin || null,
      colissimo_eligible: !!p.colissimo_eligible,
      ...overrides,
    };
    try {
      await authAxios.put(`/admin/products/${p.id}`, body);
      toast.success("Produit mis à jour");
      reload();
    } catch { toast.error("Erreur"); }
  };

  const toggleStock = (p) => {
    const isOut = (p.stock ?? 0) <= 0;
    if (isOut) {
      const qty = window.prompt("Quantité à remettre en stock :", "10");
      if (qty === null) return;
      const n = parseInt(qty, 10);
      if (!Number.isFinite(n) || n <= 0) return;
      quickUpdate(p, { stock: n });
    } else {
      quickUpdate(p, { stock: 0 });
    }
  };

  const togglePreorder = (p) => quickUpdate(p, { preorder: !p.preorder });

  return (
    <div>
      <div className="flex justify-between mb-4 items-center flex-wrap gap-3">
        <h2 className="display text-xl font-bold">Produits ({filtered.length}/{items.length})</h2>
        <div className="flex items-center gap-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40 h-9 rounded-none text-xs" data-testid="product-status-filter"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les statuts</SelectItem>
              <SelectItem value="publish">Publié</SelectItem>
              <SelectItem value="private">Privé</SelectItem>
              <SelectItem value="draft">Brouillon</SelectItem>
              <SelectItem value="pending">En attente</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={openNew} className="cta-primary rounded-none" data-testid="new-product-btn"><Plus className="w-4 h-4 mr-2" />Nouveau</Button>
        </div>
      </div>
      <div className="space-y-3 md:hidden">
        {paginated.map(p => {
          const wcStatus = p.wc_status || (p.active ? "publish" : "draft");
          const hasVariations = (p.variations || []).length > 0;
          const variantStock = hasVariations ? p.variations.reduce((s, v) => s + (v.stock || 0), 0) : null;
          const effectiveStock = hasVariations ? variantStock : p.stock;
          return (
            <div key={p.id} className="border border-border p-3" data-testid={`admin-product-mobile-${p.id}`}>
              <div className="flex gap-3">
                <div className="relative w-16 h-16 shrink-0">
                  <img src={p.images?.[0]} alt={p.name} className="w-16 h-16 object-cover" />
                  {p.images?.length > 1 && (
                    <span className="absolute -top-1 -right-1 bg-accent text-black text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full">
                      {p.images.length}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{p.name}</div>
                  <div className="text-sm font-bold mt-0.5">{p.price?.toFixed(2)} €</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className={`px-2 py-0.5 text-[10px] uppercase ${wcStatus === "publish" ? "bg-accent text-black" : "bg-secondary"}`}>
                      {WC_STATUS_LABELS[wcStatus] || wcStatus}
                    </span>
                    <span className={`px-2 py-0.5 text-[10px] uppercase ${(effectiveStock ?? 0) <= 0 && !p.preorder ? "bg-destructive text-white" : p.preorder ? "bg-black text-accent" : "bg-emerald-100 text-emerald-700"}`}>
                      {(effectiveStock ?? 0) <= 0 && !p.preorder ? "Rupture" : p.preorder ? "Précommande" : "En stock"}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{p.active ? "Actif boutique" : "Inactif boutique"}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-border">
                <span className="text-xs text-muted-foreground">
                  Stock : {hasVariations ? `${variantStock} (variantes)` : p.stock}
                </span>
                <div className="flex gap-1 shrink-0">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(p)} data-testid={`edit-product-mobile-${p.id}`}><Edit className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => del(p.id)} data-testid={`delete-product-mobile-${p.id}`}><Trash2 className="w-4 h-4" /></Button>
                </div>
              </div>
              {!hasVariations && (
                <div className="flex gap-1 mt-2 flex-wrap">
                  <Button size="sm" variant="outline" className="rounded-none h-7 px-2 text-[11px] flex-1" onClick={() => toggleStock(p)} data-testid={`toggle-stock-mobile-${p.id}`}>
                    {(p.stock ?? 0) <= 0 ? "Remettre en stock" : "Marquer en rupture"}
                  </Button>
                  <Button size="sm" variant="outline" className="rounded-none h-7 px-2 text-[11px] flex-1" onClick={() => togglePreorder(p)} data-testid={`toggle-preorder-mobile-${p.id}`}>
                    {p.preorder ? "Retirer précommande" : "Précommande"}
                  </Button>
                </div>
              )}
              {hasVariations && <div className="text-[11px] text-muted-foreground mt-2">Stock géré par variante — modifier le produit</div>}
            </div>
          );
        })}
      </div>
      <div className="border border-border overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary"><tr>
            <th className="text-left p-3">Image</th><th className="text-left p-3">Nom</th>
            <th className="text-left p-3">Prix</th><th className="text-left p-3">Stock</th>
            <th className="text-left p-3">Disponibilité</th>
            <th className="text-left p-3">Statut WP</th><th className="text-left p-3">Actif (boutique)</th><th></th>
          </tr></thead>
          <tbody>
            {paginated.map(p => {
              const wcStatus = p.wc_status || (p.active ? "publish" : "draft");
              const hasVariations = (p.variations || []).length > 0;
              const variantStock = hasVariations ? p.variations.reduce((s, v) => s + (v.stock || 0), 0) : null;
              const effectiveStock = hasVariations ? variantStock : p.stock;
              return (
                <tr key={p.id} className="border-t border-border" data-testid={`admin-product-${p.id}`}>
                  <td className="p-3">
                    <div className="relative w-12 h-12">
                      <img src={p.images?.[0]} alt={p.name} className="w-12 h-12 object-cover" />
                      {p.images?.length > 1 && (
                        <span className="absolute -top-1 -right-1 bg-accent text-black text-[10px] font-bold w-5 h-5 flex items-center justify-center rounded-full">
                          {p.images.length}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="p-3 font-medium">{p.name}</td>
                  <td className="p-3">{p.price?.toFixed(2)} €</td>
                  <td className="p-3">
                    {hasVariations ? <span title="Somme du stock de toutes les variantes">{variantStock} (variantes)</span> : p.stock}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-col items-start gap-1">
                      <span className={`px-2 py-0.5 text-xs uppercase ${(effectiveStock ?? 0) <= 0 && !p.preorder ? "bg-destructive text-white" : p.preorder ? "bg-black text-accent" : "bg-emerald-100 text-emerald-700"}`}>
                        {(effectiveStock ?? 0) <= 0 && !p.preorder ? "Rupture de stock" : p.preorder ? "Précommande" : "En stock"}
                      </span>
                      {hasVariations ? (
                        <span className="text-[11px] text-muted-foreground">Stock géré par variante — modifier le produit</span>
                      ) : (
                        <div className="flex gap-1">
                          <Button
                            size="sm" variant="outline" className="rounded-none h-6 px-2 text-[11px]"
                            onClick={() => toggleStock(p)}
                            data-testid={`toggle-stock-${p.id}`}
                          >
                            {(p.stock ?? 0) <= 0 ? "Remettre en stock" : "Marquer en rupture"}
                          </Button>
                          <Button
                            size="sm" variant="outline" className="rounded-none h-6 px-2 text-[11px]"
                            onClick={() => togglePreorder(p)}
                            data-testid={`toggle-preorder-${p.id}`}
                          >
                            {p.preorder ? "Retirer précommande" : "Mettre en précommande"}
                          </Button>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="p-3">
                    <span className={`px-2 py-1 text-xs uppercase ${wcStatus === "publish" ? "bg-accent text-black" : "bg-secondary"}`}>
                      {WC_STATUS_LABELS[wcStatus] || wcStatus}
                    </span>
                  </td>
                  <td className="p-3">{p.active ? "Actif" : "Inactif"}</td>
                  <td className="p-3 text-right">
                    <Button size="icon" variant="ghost" onClick={() => openEdit(p)}><Edit className="w-4 h-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => del(p.id)}><Trash2 className="w-4 h-4" /></Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between mt-4 text-sm" data-testid="products-pagination">
          <span className="text-muted-foreground">
            Page {safePage} / {pageCount} · {filtered.length} produit{filtered.length > 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="rounded-none h-8 w-8"
              disabled={safePage <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              data-testid="products-page-prev"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="rounded-none h-8 w-8"
              disabled={safePage >= pageCount}
              onClick={() => setPage(p => Math.min(pageCount, p + 1))}
              data-testid="products-page-next"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Modifier produit" : "Nouveau produit"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Nom</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} data-testid="product-form-name" /></div>
            <div><Label>Résumé</Label><Textarea rows={2} value={form.short_description} onChange={e => setForm({ ...form, short_description: e.target.value })} /></div>
            <div><Label>Description</Label><Textarea rows={5} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div><Label>Prix (€)</Label><Input type="number" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })} /></div>
              <div><Label>Prix promo</Label><Input type="number" step="0.01" value={form.sale_price || ""} onChange={e => setForm({ ...form, sale_price: e.target.value })} /></div>
              <div><Label>Stock</Label><Input type="number" value={form.stock} onChange={e => setForm({ ...form, stock: e.target.value })} /></div>
            </div>
            <div className="border border-border p-4 space-y-3">
              <div className="flex items-center gap-2"><Switch checked={form.bundle_enabled} onCheckedChange={v => setForm({ ...form, bundle_enabled: v })} /><Label>Activer l'offre bundle</Label></div>
              {form.bundle_enabled && <div className="grid grid-cols-2 gap-3">
                <div><Label>Articles par lot</Label><Input type="number" min="2" value={form.bundle_quantity} onChange={e => setForm({ ...form, bundle_quantity: e.target.value })} /></div>
                <div><Label>Prix du lot (€)</Label><Input type="number" min="0" step="0.01" value={form.bundle_price || ""} onChange={e => setForm({ ...form, bundle_price: e.target.value })} /></div>
              </div>}
            </div>

            <div className="border border-border p-4 space-y-3">
              <div className="flex justify-between items-center">
                <Label>Variantes ({(form.variations || []).length})</Label>
                <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={addVariation} data-testid="add-variation-btn"><Plus className="w-4 h-4 mr-1" />Ajouter une variante</Button>
              </div>
              {(form.variations || []).map((v, idx) => (
                <div key={v.id || idx} className="border border-border p-3 space-y-2 relative" data-testid={`variation-row-${idx}`}>
                  <button
                    type="button"
                    onClick={() => removeVariation(idx)}
                    className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-white rounded-full flex items-center justify-center text-xs"
                    aria-label="Supprimer la variante"
                    data-testid={`remove-variation-${idx}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                  <div><Label className="text-xs">Nom de la variante (affiché si pas de couleur/taille)</Label><Input value={v.name} onChange={e => updateVariation(idx, "name", e.target.value)} placeholder="Ex: Rouge / M" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-xs">Couleur</Label><Input value={v.color || ""} onChange={e => updateVariation(idx, "color", e.target.value)} placeholder="Ex: Noir" data-testid={`variation-color-${idx}`} /></div>
                    <div><Label className="text-xs">Taille</Label><Input value={v.size || ""} onChange={e => updateVariation(idx, "size", e.target.value)} placeholder="Ex: M" data-testid={`variation-size-${idx}`} /></div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div><Label className="text-xs">Prix (€)</Label><Input type="number" step="0.01" value={v.price} onChange={e => updateVariation(idx, "price", e.target.value)} /></div>
                    <div><Label className="text-xs">Prix promo</Label><Input type="number" step="0.01" value={v.sale_price || ""} onChange={e => updateVariation(idx, "sale_price", e.target.value)} /></div>
                    <div><Label className="text-xs">Stock de cette couleur/taille</Label><Input type="number" value={v.stock} onChange={e => updateVariation(idx, "stock", e.target.value)} data-testid={`variation-stock-${idx}`} /></div>
                  </div>
                  <div><Label className="text-xs">Autres attributs (optionnel)</Label><Input value={v.attributesText} onChange={e => updateVariation(idx, "attributesText", e.target.value)} placeholder="Ex: Matière: Cuir" /></div>
                  <div><Label className="text-xs">Image (URL)</Label><Input value={v.image} onChange={e => updateVariation(idx, "image", e.target.value)} placeholder="https://..." /></div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div><Label>Catégories (séparées par virgule)</Label><Input value={form.categories} onChange={e => setForm({ ...form, categories: e.target.value })} /></div>
              <div><Label>Marques (séparées par virgule)</Label><Input value={form.brands} onChange={e => setForm({ ...form, brands: e.target.value })} /></div>
            </div>

            <div>
              <Label>GTIN / EAN (code-barres — requis pour l'export Cdiscount)</Label>
              <div className="flex gap-2">
                <Input value={form.gtin || ""} onChange={e => setForm({ ...form, gtin: e.target.value })} placeholder="Ex: 3701835100039" data-testid="product-gtin-input" />
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-none shrink-0"
                  disabled={!editing || !!form.gtin}
                  onClick={async () => {
                    try {
                      const { data } = await authAxios.post(`/admin/gs1/generate-gtin/${editing.id}`);
                      setForm(f => ({ ...f, gtin: data.gtin }));
                      toast.success("GTIN généré");
                    } catch (e) {
                      toast.error(e?.response?.data?.detail || "Erreur de génération GTIN");
                    }
                  }}
                  data-testid="generate-gtin-btn"
                >
                  Générer (GS1)
                </Button>
              </div>
              {!editing && <p className="text-xs text-muted-foreground mt-1">Enregistrez d'abord le produit pour pouvoir générer son GTIN.</p>}
            </div>

            <div className="flex items-center gap-2 border border-border p-3">
              <Switch checked={!!form.colissimo_eligible} onCheckedChange={v => setForm({ ...form, colissimo_eligible: v })} data-testid="colissimo-eligible-switch" />
              <Label className="cursor-pointer" onClick={() => setForm(f => ({ ...f, colissimo_eligible: !f.colissimo_eligible }))}>Expédiable via Colissimo (petits colis / trottinettes électriques)</Label>
            </div>

            <div>
              <Label>Images ({form.images.length})</Label>
              {form.images.length > 0 && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-2">
                  {form.images.map((img, idx) => (
                    <div key={idx} className="relative aspect-square border border-border bg-white group">
                      <img src={img} alt={`Image ${idx + 1}`} className="w-full h-full object-contain" />
                      <button
                        type="button"
                        onClick={() => removeImage(idx)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-destructive text-white rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-label="Retirer l'image"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2 mt-3">
                <Input placeholder="Coller une URL d'image..." value={newImageUrl} onChange={e => setNewImageUrl(e.target.value)} onKeyDown={e => e.key === "Enter" && (e.preventDefault(), addImageUrl())} />
                <Button type="button" variant="outline" className="rounded-none shrink-0" onClick={addImageUrl}>Ajouter</Button>
              </div>
              <div className="mt-2">
                <label className="inline-flex items-center gap-2 text-sm border border-dashed border-border px-4 py-2 cursor-pointer hover:border-accent transition-colors" data-testid="product-image-upload-label">
                  <Image className="w-4 h-4" />
                  {uploading ? "Envoi en cours..." : "Uploader une image"}
                  <input type="file" accept="image/*" className="hidden" onChange={uploadImage} disabled={uploading} data-testid="product-image-upload-input" />
                </label>
              </div>
            </div>

            <div className="flex items-center gap-2"><Switch checked={form.featured} onCheckedChange={v => setForm({ ...form, featured: v })} /> <Label>Produit phare</Label></div>
            <div className="flex items-center gap-2"><Switch checked={form.active} onCheckedChange={v => setForm({ ...form, active: v })} /> <Label>Actif</Label></div>
            <div className="flex items-center gap-2">
              <Switch checked={!!form.preorder} onCheckedChange={v => setForm({ ...form, preorder: v })} data-testid="product-preorder-switch" />
              <Label>Disponible en précommande (affiche un badge "Précommande" et reste achetable même à 0 en stock)</Label>
            </div>
            <Button onClick={save} className="cta-primary rounded-none w-full" data-testid="product-form-save">Enregistrer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PosPanel({ products, authAxios, reload }) {
  const [cart, setCart] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [qty, setQty] = useState(1);
  const [customerName, setCustomerName] = useState("Client comptoir");
  const [customerEmail, setCustomerEmail] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Espèces");
  const [sendEmail, setSendEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastSale, setLastSale] = useState(null);

  const total = cart.reduce((sum, i) => sum + i.quantity * i.unit_price, 0);

  const addProductToCart = () => {
    const p = products.find(p => p.id === selectedProductId);
    if (!p || !qty || Number(qty) <= 0) return;
    const unitPrice = p.sale_price || p.price || 0;
    setCart([...cart, { product_id: p.id, ref: p.sku || "", name: p.name, quantity: Number(qty), unit_price: unitPrice }]);
    setSelectedProductId(""); setQty(1);
  };

  const addFreeItem = () => {
    setCart([...cart, { product_id: null, ref: "", name: "", quantity: 1, unit_price: 0 }]);
  };

  const updateLine = (idx, patch) => setCart(cart.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const removeLine = (idx) => setCart(cart.filter((_, i) => i !== idx));

  const resetSale = () => {
    setCart([]); setCustomerName("Client comptoir"); setCustomerEmail("");
    setPaymentMethod("Espèces"); setSendEmail(false); setLastSale(null);
  };

  const submitSale = async () => {
    if (cart.length === 0) { toast.error("Ajoutez au moins un article"); return; }
    setSubmitting(true);
    try {
      const body = {
        items: cart.map(l => ({ product_id: l.product_id, ref: l.ref || "", name: l.name, quantity: Number(l.quantity) || 1, unit_price: Number(l.unit_price) || 0 })),
        customer_name: customerName || "Client comptoir",
        customer_email: customerEmail || null,
        payment_method: paymentMethod,
        send_invoice_email: sendEmail && !!customerEmail,
      };
      const { data } = await authAxios.post("/admin/pos/sale", body);
      setLastSale(data);
      toast.success(`Vente encaissée — facture ${data.invoice.invoice_no}${body.send_invoice_email ? " envoyée par email" : ""}`);
      reload();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur lors de l'encaissement");
    } finally { setSubmitting(false); }
  };

  const downloadLastInvoice = async () => {
    if (!lastSale) return;
    const res = await authAxios.get(`/admin/invoices/${lastSale.invoice.id}/pdf`, { responseType: "blob" });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
    window.open(url, "_blank");
  };

  return (
    <div>
      <h2 className="display text-xl font-bold mb-4">Vente en boutique (comptoir)</h2>

      {lastSale ? (
        <Card className="rounded-none border-border mb-6" data-testid="pos-last-sale">
          <CardContent className="p-5 space-y-3">
            <p className="font-bold">Vente encaissée — commande {lastSale.order.order_no}, facture {lastSale.invoice.invoice_no}</p>
            <p className="text-sm text-muted-foreground">Total : {lastSale.order.total.toFixed(2)} € — {paymentMethod}</p>
            <div className="flex gap-2 flex-wrap">
              <Button variant="outline" className="rounded-none" onClick={downloadLastInvoice}><Download className="w-4 h-4 mr-2" />Télécharger la facture</Button>
              <Button className="cta-primary rounded-none" onClick={resetSale} data-testid="pos-new-sale-btn">Nouvelle vente</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="rounded-none border-border">
            <CardContent className="p-5 space-y-4">
              <Label>Ajouter un produit du catalogue</Label>
              <div className="flex gap-2 flex-wrap items-end">
                <div className="flex-1 min-w-[220px]">
                  <Select value={selectedProductId} onValueChange={setSelectedProductId}>
                    <SelectTrigger className="rounded-none" data-testid="pos-product-select"><SelectValue placeholder="Choisir un produit..." /></SelectTrigger>
                    <SelectContent>
                      {products.map(p => (
                        <SelectItem key={p.id} value={p.id}>{p.name} — {(p.sale_price || p.price || 0).toFixed(2)} € (stock: {p.stock ?? 0})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-24"><Input type="number" min="1" value={qty} onChange={e => setQty(e.target.value)} placeholder="Qté" /></div>
                <Button variant="outline" className="rounded-none" onClick={addProductToCart} data-testid="pos-add-product-btn"><Plus className="w-4 h-4 mr-2" />Ajouter</Button>
                <Button variant="ghost" className="rounded-none" onClick={addFreeItem}>Article libre</Button>
              </div>

              {cart.length > 0 && (
                <div className="space-y-2 pt-2">
                  {cart.map((l, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_70px_90px_auto] gap-2 items-center" data-testid={`pos-cart-line-${idx}`}>
                      <Input placeholder="Désignation" value={l.name} onChange={e => updateLine(idx, { name: e.target.value })} />
                      <Input type="number" min="1" value={l.quantity} onChange={e => updateLine(idx, { quantity: e.target.value })} />
                      <Input type="number" step="0.01" value={l.unit_price} onChange={e => updateLine(idx, { unit_price: e.target.value })} />
                      <Button size="icon" variant="ghost" onClick={() => removeLine(idx)}><Trash2 className="w-4 h-4" /></Button>
                    </div>
                  ))}
                  <div className="text-right font-bold text-accent pt-2">Total : {total.toFixed(2)} €</div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-none border-border">
            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div><Label>Nom du client</Label><Input value={customerName} onChange={e => setCustomerName(e.target.value)} /></div>
                <div><Label>Email (optionnel)</Label><Input type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="client@exemple.fr" /></div>
              </div>
              <div>
                <Label>Mode de paiement</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger className="rounded-none" data-testid="pos-payment-method"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Espèces">Espèces</SelectItem>
                    <SelectItem value="Carte">Carte</SelectItem>
                    <SelectItem value="Chèque">Chèque</SelectItem>
                    <SelectItem value="Virement bancaire">Virement bancaire</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={sendEmail} onCheckedChange={setSendEmail} disabled={!customerEmail} />
                <Label>Envoyer la facture par email au client</Label>
              </div>
              <Button onClick={submitSale} disabled={submitting || cart.length === 0} className="cta-primary rounded-none w-full" data-testid="pos-submit-sale">
                {submitting ? "Encaissement..." : `Encaisser ${total.toFixed(2)} €`}
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function PromosPanel({ items, authAxios, reload }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { code: "", discount_type: "percent", value: 10, min_order: 0, expires_at: "", max_uses: "", active: true };
  const [form, setForm] = useState(empty);
  const save = async () => {
    const body = { ...form, code: form.code.toUpperCase(), value: Number(form.value), min_order: Number(form.min_order) || 0, max_uses: form.max_uses ? Number(form.max_uses) : null, expires_at: form.expires_at || null };
    try { editing ? await authAxios.put(`/admin/promos/${editing.id}`, body) : await authAxios.post("/admin/promos", body); toast.success("Code promo enregistré"); setOpen(false); reload(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };
  const del = async id => { if (!confirm("Supprimer ce code promo ?")) return; await authAxios.delete(`/admin/promos/${id}`); reload(); };
  return <div>
    <div className="flex justify-between mb-4 items-center"><h2 className="display text-xl font-bold">Codes promo ({items.length})</h2><Button className="cta-primary rounded-none" onClick={() => { setEditing(null); setForm(empty); setOpen(true); }}><Plus className="w-4 h-4 mr-2" />Nouveau</Button></div>
    <div className="space-y-3 md:hidden">
      {items.map(p => (
        <div key={p.id} className="border border-border p-3" data-testid={`promo-mobile-${p.id}`}>
          <div className="flex justify-between items-start gap-2">
            <div>
              <div className="font-mono font-bold text-lg">{p.code}</div>
              <div className="text-sm mt-0.5">{p.value}{p.discount_type === "percent" ? "%" : " €"} de remise</div>
            </div>
            <span className={`px-2 py-0.5 text-[10px] uppercase shrink-0 ${p.active ? "bg-accent text-black" : "bg-secondary"}`}>{p.active ? "Actif" : "Inactif"}</span>
          </div>
          <div className="text-xs text-muted-foreground mt-2">Utilisations : {p.uses || 0}{p.max_uses ? ` / ${p.max_uses}` : ""}</div>
          <div className="flex gap-1 mt-3 pt-3 border-t border-border justify-end">
            <Button size="icon" variant="ghost" onClick={() => { setEditing(p); setForm({ ...p, expires_at: p.expires_at ? p.expires_at.slice(0, 10) : "" }); setOpen(true); }}><Edit className="w-4 h-4" /></Button>
            <Button size="icon" variant="ghost" onClick={() => del(p.id)}><Trash2 className="w-4 h-4" /></Button>
          </div>
        </div>
      ))}
    </div>
    <div className="border border-border overflow-x-auto hidden md:block"><table className="w-full text-sm"><thead className="bg-secondary"><tr><th className="text-left p-3">Code</th><th className="text-left p-3">Remise</th><th className="text-left p-3">Utilisations</th><th className="text-left p-3">Statut</th><th></th></tr></thead><tbody>{items.map(p => <tr key={p.id} className="border-t border-border"><td className="p-3 font-mono font-bold">{p.code}</td><td className="p-3">{p.value}{p.discount_type === "percent" ? "%" : " €"}</td><td className="p-3">{p.uses || 0}{p.max_uses ? ` / ${p.max_uses}` : ""}</td><td className="p-3">{p.active ? "Actif" : "Inactif"}</td><td className="p-3 text-right"><Button size="icon" variant="ghost" onClick={() => { setEditing(p); setForm({ ...p, expires_at: p.expires_at ? p.expires_at.slice(0, 10) : "" }); setOpen(true); }}><Edit className="w-4 h-4" /></Button><Button size="icon" variant="ghost" onClick={() => del(p.id)}><Trash2 className="w-4 h-4" /></Button></td></tr>)}</tbody></table></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>{editing ? "Modifier le code promo" : "Nouveau code promo"}</DialogTitle></DialogHeader><div className="space-y-3"><div><Label>Code</Label><Input value={form.code} onChange={e => setForm({ ...form, code: e.target.value })} /></div><div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><Label>Type</Label><Select value={form.discount_type} onValueChange={v => setForm({ ...form, discount_type: v })}><SelectTrigger className="rounded-none"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="percent">Pourcentage</SelectItem><SelectItem value="fixed">Montant fixe</SelectItem></SelectContent></Select></div><div><Label>Valeur</Label><Input type="number" min="0" step="0.01" value={form.value} onChange={e => setForm({ ...form, value: e.target.value })} /></div></div><div className="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><Label>Minimum (€)</Label><Input type="number" min="0" step="0.01" value={form.min_order} onChange={e => setForm({ ...form, min_order: e.target.value })} /></div><div><Label>Expiration</Label><Input type="date" value={form.expires_at || ""} onChange={e => setForm({ ...form, expires_at: e.target.value })} /></div></div><div><Label>Nombre max. d'utilisations (optionnel)</Label><Input type="number" min="1" value={form.max_uses || ""} onChange={e => setForm({ ...form, max_uses: e.target.value })} /></div><div className="flex items-center gap-2"><Switch checked={form.active} onCheckedChange={v => setForm({ ...form, active: v })} /><Label>Actif</Label></div><Button onClick={save} className="cta-primary rounded-none w-full">Enregistrer</Button></div></DialogContent></Dialog>
  </div>;
}

function OrdersPanel({ items, products, authAxios, reload }) {
  const [detail, setDetail] = useState(null);
  const [colissimo, setColissimo] = useState(null);
  const [colissimoLoading, setColissimoLoading] = useState(false);
  const setStatus = async (id, status) => {
    await authAxios.put(`/admin/orders/${id}/status`, { status });
    toast.success("Statut mis à jour"); reload();
  };
  const PROVIDER_LABELS = { stripe: "Carte (Stripe)", mollie: "Carte (Mollie)", alma: "Alma (plusieurs fois)", qonto: "Virement (Qonto)", in_store: "Vente en boutique", woocommerce: "WooCommerce" };
  useEffect(() => {
    if (!detail) { setColissimo(null); return; }
    authAxios.get(`/admin/orders/${detail.id}/colissimo/eligibility`).then(r => setColissimo(r.data)).catch(() => setColissimo(null));
  }, [detail, authAxios]);
  const generateLabel = async () => {
    setColissimoLoading(true);
    try {
      const { data } = await authAxios.post(`/admin/orders/${detail.id}/colissimo/label`);
      toast.success(`Étiquette créée — suivi : ${data.tracking_number}`);
      setDetail(d => ({ ...d, tracking_number: data.tracking_number, shipping_carrier: "colissimo" }));
      reload();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur Colissimo"); }
    finally { setColissimoLoading(false); }
  };
  const refreshTracking = async () => {
    setColissimoLoading(true);
    try {
      const { data } = await authAxios.get(`/admin/orders/${detail.id}/colissimo/track`);
      toast.success(`Statut : ${data.status || "inconnu"}`);
      setDetail(d => ({ ...d, shipping_status: data.status }));
      reload();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur Colissimo"); }
    finally { setColissimoLoading(false); }
  };
  const variantLabel = (it) => {
    if (!it.variation_id) return null;
    const prod = (products || []).find(p => p.id === it.product_id);
    const v = prod?.variations?.find(v => v.id === it.variation_id);
    return v?.name || it.variation_id;
  };
  return (
    <div>
      <h2 className="display text-xl font-bold mb-4">Commandes ({items.length})</h2>
      <div className="space-y-3 md:hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground border border-border">Aucune commande</div>
        ) : items.map(o => (
          <div key={o.id} className="border border-border p-3" data-testid={`admin-order-mobile-${o.id}`}>
            <div className="flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="font-mono text-xs text-muted-foreground">{o.order_no}</div>
                <div className="font-medium truncate mt-0.5">{o.customer_name}</div>
                <div className="text-xs text-muted-foreground truncate">{o.customer_email}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="font-bold">{o.total?.toFixed(2)} €</div>
                <span className={`px-2 py-0.5 text-[10px] uppercase inline-block mt-1 ${o.status === "paid" ? "bg-accent text-black" : "bg-secondary"}`}>{o.status}</span>
              </div>
            </div>
            <div className="text-xs text-muted-foreground mt-2">{new Date(o.created_at).toLocaleString("fr-FR")}</div>
            <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border">
              <Select value={o.status} onValueChange={v => setStatus(o.id, v)}>
                <SelectTrigger className="h-9 rounded-none text-xs flex-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">En attente</SelectItem>
                  <SelectItem value="paid">Payée</SelectItem>
                  <SelectItem value="shipped">Expédiée</SelectItem>
                  <SelectItem value="cancelled">Annulée</SelectItem>
                </SelectContent>
              </Select>
              <Button size="icon" variant="outline" className="rounded-none shrink-0" onClick={() => setDetail(o)} data-testid={`order-detail-btn-mobile-${o.id}`} title="Voir le détail"><FileText className="w-4 h-4" /></Button>
            </div>
          </div>
        ))}
      </div>
      <div className="border border-border overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary"><tr>
            <th className="text-left p-3">N°</th><th className="text-left p-3">Client</th>
            <th className="text-left p-3">Total</th><th className="text-left p-3">Statut</th>
            <th className="text-left p-3">Date</th><th className="text-left p-3">Actions</th>
          </tr></thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Aucune commande</td></tr>
            ) : items.map(o => (
              <tr key={o.id} className="border-t border-border" data-testid={`admin-order-${o.id}`}>
                <td className="p-3 font-mono text-xs">{o.order_no}</td>
                <td className="p-3">{o.customer_name}<br /><span className="text-xs text-muted-foreground">{o.customer_email}</span></td>
                <td className="p-3 font-bold">{o.total?.toFixed(2)} €</td>
                <td className="p-3"><span className={`px-2 py-1 text-xs uppercase ${o.status === "paid" ? "bg-accent text-black" : "bg-secondary"}`}>{o.status}</span></td>
                <td className="p-3 text-xs">{new Date(o.created_at).toLocaleString("fr-FR")}</td>
                <td className="p-3 whitespace-nowrap">
                  <Button size="icon" variant="ghost" onClick={() => setDetail(o)} data-testid={`order-detail-btn-${o.id}`} title="Voir le détail"><FileText className="w-4 h-4" /></Button>
                  <Select value={o.status} onValueChange={v => setStatus(o.id, v)}>
                    <SelectTrigger className="w-32 h-8 rounded-none text-xs inline-flex"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">En attente</SelectItem>
                      <SelectItem value="paid">Payée</SelectItem>
                      <SelectItem value="shipped">Expédiée</SelectItem>
                      <SelectItem value="cancelled">Annulée</SelectItem>
                    </SelectContent>
                  </Select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader><DialogTitle>Commande {detail.order_no}</DialogTitle></DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Client</div>
                    <div className="font-bold">{detail.customer_name}</div>
                    <div className="text-muted-foreground">{detail.customer_email}</div>
                  </div>
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Paiement</div>
                    <div>{PROVIDER_LABELS[detail.provider || detail.payment_provider] || detail.provider || detail.payment_provider || "—"}</div>
                    <div className="text-muted-foreground">{detail.status}</div>
                  </div>
                </div>

                {detail.shipping_address && Object.values(detail.shipping_address).some(Boolean) && (
                  <div>
                    <div className="text-xs uppercase tracking-widest text-muted-foreground mb-1">Adresse de livraison</div>
                    <div>{detail.shipping_address.line1}</div>
                    <div>{detail.shipping_address.postal_code} {detail.shipping_address.city}</div>
                    <div>{detail.shipping_address.country}</div>
                  </div>
                )}

                <div>
                  <div className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Articles</div>
                  <div className="border border-border divide-y divide-border">
                    {(detail.items || []).map((it, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-3" data-testid={`order-detail-item-${idx}`}>
                        {it.image && <img src={it.image} alt="" className="w-12 h-12 object-cover border border-border shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate">{it.name}</div>
                          {it.variation_id && <div className="text-xs text-accent-foreground bg-accent/20 inline-block px-1.5 py-0.5 mt-1">Variante : {variantLabel(it)}</div>}
                          {!it.variation_id && it.product_id && (
                            <div className="text-xs text-muted-foreground mt-1">Réf. produit : {it.product_id}</div>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <div>× {it.quantity}</div>
                          <div className="font-bold">{(it.price * it.quantity).toFixed(2)} €</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between font-bold text-base border-t border-border pt-3">
                  <span>Total</span><span>{detail.total?.toFixed(2)} €</span>
                </div>

                <div className="border border-border p-3" data-testid="order-colissimo-section">
                  <div className="text-xs uppercase tracking-widest text-muted-foreground mb-2 flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" />Expédition Colissimo</div>
                  {detail.tracking_number ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <div>N° de suivi : <span className="font-mono font-bold">{detail.tracking_number}</span></div>
                        {detail.shipping_status && <div className="text-xs text-muted-foreground mt-0.5">Statut : {detail.shipping_status}</div>}
                      </div>
                      <Button size="sm" variant="outline" className="rounded-none" onClick={refreshTracking} disabled={colissimoLoading} data-testid="colissimo-refresh-tracking-btn">
                        <RefreshCw className={`w-4 h-4 mr-2 ${colissimoLoading ? "animate-spin" : ""}`} />Actualiser le suivi
                      </Button>
                    </div>
                  ) : !colissimo ? (
                    <div className="text-sm text-muted-foreground">Vérification de l'éligibilité...</div>
                  ) : !colissimo.colissimo_ready ? (
                    <div className="text-sm text-muted-foreground">Intégration Colissimo pas encore configurée (identifiants API à renseigner).</div>
                  ) : !colissimo.eligible ? (
                    <div className="text-sm text-muted-foreground">
                      Non éligible Colissimo{colissimo.ineligible_products?.length > 0 && <> : {colissimo.ineligible_products.join(", ")} n'{colissimo.ineligible_products.length > 1 ? "ont" : "a"} pas été marqué{colissimo.ineligible_products.length > 1 ? "s" : ""} « Expédiable via Colissimo » dans sa fiche produit</>}.
                    </div>
                  ) : (
                    <Button size="sm" className="cta-primary rounded-none" onClick={generateLabel} disabled={colissimoLoading} data-testid="colissimo-generate-label-btn">
                      {colissimoLoading ? "Génération..." : "Générer l'étiquette Colissimo"}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BlogPanel({ items, products, authAxios, reload }) {
  const [open, setOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { title: "", slug: "", content: "", excerpt: "", featured_image: "", published: true, seo_keyword: "", faq: [], linked_product_slug: "" };
  const [form, setForm] = useState(empty);
  const [uploadingFeatured, setUploadingFeatured] = useState(false);
  const [uploadingContent, setUploadingContent] = useState(false);
  const contentRef = React.useRef(null);

  const save = async () => {
    try {
      if (editing) await authAxios.put(`/admin/blog/${editing.id}`, form);
      else await authAxios.post(`/admin/blog`, form);
      toast.success("Article enregistré");
      setOpen(false); reload();
    } catch { toast.error("Erreur"); }
  };
  const del = async (id) => { if (confirm("Supprimer ?")) { await authAxios.delete(`/admin/blog/${id}`); toast.success("Supprimé"); reload(); } };

  const uploadFeaturedImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFeatured(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post("/admin/uploads/image", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm(f => ({ ...f, featured_image: data.url }));
      toast.success("Image envoyée");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi de l'image");
    } finally {
      setUploadingFeatured(false);
      e.target.value = "";
    }
  };

  // Uploads an image and inserts its <img> tag into the content HTML at the cursor
  // position, so the editor isn't limited to pasting in already-hosted image URLs.
  const uploadContentImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Capture the cursor position *before* the upload/await: opening the native file
    // picker moves focus off the textarea, and by the time the upload finishes
    // selectionStart can no longer be trusted to reflect where the admin actually
    // placed the cursor — it would silently fall back to 0 and drop the image at the
    // very start of the article instead of the intended paragraph.
    const el = contentRef.current;
    const pos = el ? el.selectionStart : form.content.length;
    setUploadingContent(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post("/admin/uploads/image", fd, { headers: { "Content-Type": "multipart/form-data" } });
      const before = form.content.slice(0, pos);
      const after = form.content.slice(pos);
      // Insert as its own block on its own line rather than glued mid-sentence, so the
      // image lands as a clean paragraph break at the chosen spot instead of splitting
      // surrounding text.
      const leadingBreak = before && !before.endsWith("\n") ? "\n\n" : "";
      const trailingBreak = after && !after.startsWith("\n") ? "\n\n" : "";
      const tag = `${leadingBreak}<img src="${data.url}" alt="" />${trailingBreak}`;
      const newContent = before + tag + after;
      setForm(f => ({ ...f, content: newContent }));
      const newCursorPos = pos + tag.length;
      requestAnimationFrame(() => {
        if (el) { el.focus(); el.setSelectionRange(newCursorPos, newCursorPos); }
      });
      toast.success("Image insérée dans le contenu");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi de l'image");
    } finally {
      setUploadingContent(false);
      e.target.value = "";
    }
  };

  // Lets the admin select a word/phrase in the content, click "Insérer un lien" and
  // give a URL — or, if the selection/cursor already sits inside an existing <a>,
  // offers to edit its href or remove the link (unwrap back to plain text) instead
  // of creating a nested/duplicate one.
  const insertOrEditLink = () => {
    const el = contentRef.current;
    if (!el) return;
    const content = form.content || "";
    const selStart = el.selectionStart;
    const selEnd = el.selectionEnd;

    const anchorMatches = [...content.matchAll(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)];
    const existing = anchorMatches.find(m => selStart >= m.index && selStart <= m.index + m[0].length);

    if (existing) {
      const currentHref = existing[1];
      const innerText = existing[2];
      const action = window.prompt(
        `Lien existant vers : ${currentHref}\nModifiez l'URL ci-dessous, ou effacez le champ puis validez pour supprimer le lien.`,
        currentHref,
      );
      if (action === null) return;
      const replacement = action.trim() === "" ? innerText : `<a href="${action.trim()}" target="_blank" rel="noopener">${innerText}</a>`;
      const newContent = content.slice(0, existing.index) + replacement + content.slice(existing.index + existing[0].length);
      setForm(f => ({ ...f, content: newContent }));
      return;
    }

    const selectedText = content.slice(selStart, selEnd);
    const linkText = selectedText || window.prompt("Texte du lien :", "") || "";
    if (!linkText) return;
    const url = window.prompt("URL de destination (interne, ex: /product/mon-produit, ou externe https://...) :", "https://");
    if (!url) return;
    const tag = `<a href="${url.trim()}" target="_blank" rel="noopener">${linkText}</a>`;
    const newContent = content.slice(0, selStart) + tag + content.slice(selEnd);
    setForm(f => ({ ...f, content: newContent }));
    const newCursorPos = selStart + tag.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(newCursorPos, newCursorPos);
    });
  };

  // "Lecture de lien images" — pulls out every <img> already present in the pasted/typed
  // content (with its src, current alt text, and position) so the admin can see at a
  // glance which images the article references and fill in alt text per image, without
  // having to hand-edit the raw HTML.
  const contentImages = [...(form.content || "").matchAll(/<img[^>]*>/gi)].map(m => {
    const tag = m[0];
    const srcMatch = tag.match(/src=["']([^"']*)["']/i);
    const altMatch = tag.match(/alt=["']([^"']*)["']/i);
    return { tag, src: srcMatch ? srcMatch[1] : "", alt: altMatch ? altMatch[1] : "", index: m.index };
  });

  const updateContentImageAlt = (idx, newAlt) => {
    const img = contentImages[idx];
    if (!img) return;
    const escaped = newAlt.replace(/"/g, "&quot;");
    const newTag = /alt=["'][^"']*["']/i.test(img.tag)
      ? img.tag.replace(/alt=["'][^"']*["']/i, `alt="${escaped}"`)
      : img.tag.replace(/<img/i, `<img alt="${escaped}"`);
    setForm(f => ({ ...f, content: f.content.slice(0, img.index) + newTag + f.content.slice(img.index + img.tag.length) }));
  };

  const addFaqItem = () => setForm(f => ({ ...f, faq: [...(f.faq || []), { question: "", answer: "" }] }));
  const updateFaqItem = (idx, field, value) => setForm(f => ({ ...f, faq: f.faq.map((item, i) => i === idx ? { ...item, [field]: value } : item) }));
  const removeFaqItem = (idx) => setForm(f => ({ ...f, faq: f.faq.filter((_, i) => i !== idx) }));

  // Checklist mirrors the on-page signals an editor actually controls — it's a guide
  // for the writer, not a real ranking predictor, so each check is a simple presence
  // test rather than anything that tries to score relevance or quality.
  const seoChecklist = (() => {
    const keyword = (form.seo_keyword || "").trim().toLowerCase();
    const plainTitle = stripHtml(form.title || "").toLowerCase();
    const plainExcerpt = (form.excerpt || "").toLowerCase();
    const plainContent = stripHtml(form.content || "");
    const plainContentLower = plainContent.toLowerCase();
    const slug = (form.slug || "").toLowerCase();
    const h2Matches = [...(form.content || "").matchAll(/<h2[^>]*>(.*?)<\/h2>/gis)].map(m => stripHtml(m[1]).toLowerCase());
    const introText = plainContent.slice(0, 300).toLowerCase();
    const altTexts = contentImages.map(img => (img.alt || "").toLowerCase());
    const wordCount = plainContent.split(/\s+/).filter(Boolean).length;
    const links = [...(form.content || "").matchAll(/<a[^>]+href=["']([^"']+)["']/gi)].map(m => m[1]);
    const internalLinks = links.filter(href => href.startsWith("/") || href.includes("kamistreet.fr"));
    const externalLinks = links.filter(href => !internalLinks.includes(href) && /^https?:\/\//i.test(href));

    const hasKeyword = keyword.length > 0;
    return [
      { label: "Mot-clé dans le titre", ok: hasKeyword && plainTitle.includes(keyword) },
      { label: "Mot-clé dans l'URL (slug)", ok: hasKeyword && slug.includes(keyword.replace(/\s+/g, "-")) },
      { label: "Mot-clé dans la meta description", ok: hasKeyword && plainExcerpt.includes(keyword) },
      { label: "Mot-clé dans l'introduction", ok: hasKeyword && introText.includes(keyword) },
      { label: "Mot-clé dans au moins un H2", ok: hasKeyword && h2Matches.some(h => h.includes(keyword)) },
      { label: "Mot-clé dans au moins un texte alternatif d'image", ok: hasKeyword && altTexts.some(a => a.includes(keyword)) },
      { label: "Contenu suffisamment long (300 mots min.)", ok: wordCount >= 300 },
      { label: "Au moins un lien interne", ok: internalLinks.length > 0 },
      { label: "Au moins un lien externe", ok: externalLinks.length > 0 },
    ];
  })();
  const seoScore = Math.round((seoChecklist.filter(c => c.ok).length / seoChecklist.length) * 100);

  return (
    <div>
      <div className="flex justify-between mb-4">
        <h2 className="display text-xl font-bold">Articles ({items.length})</h2>
        <Button onClick={() => { setEditing(null); setForm(empty); setOpen(true); }} className="cta-primary rounded-none"><Plus className="w-4 h-4 mr-2" />Nouveau</Button>
      </div>
      <div className="space-y-3 md:hidden">
        {[...items].sort((a, b) => (b.published_at || "").localeCompare(a.published_at || "")).map(b => (
          <div key={b.id} className="border border-border p-3" data-testid={`blog-mobile-${b.id}`}>
            <div className="font-bold" dangerouslySetInnerHTML={{ __html: b.title }} />
            <div className="text-xs text-muted-foreground">/blog/{b.slug}</div>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className={`text-xs px-2 py-0.5 rounded ${b.published ? "bg-emerald-100 text-emerald-700" : "bg-secondary text-muted-foreground"}`}>
                {b.published ? "Publié" : "Brouillon"}
              </span>
              <span className="text-xs text-muted-foreground">{(b.categories && b.categories[0]) || "—"}</span>
              <span className="text-xs text-muted-foreground">· {b.views || 0} vues</span>
            </div>
            <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
              <span className="text-xs text-muted-foreground">{b.published_at ? new Date(b.published_at).toLocaleDateString("fr-FR") : "—"}</span>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" onClick={() => { setEditing(b); setForm({ ...b, faq: b.faq || [] }); setOpen(true); }}><Edit className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => del(b.id)}><Trash2 className="w-4 h-4" /></Button>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="overflow-x-auto border border-border hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="p-3">Titre</th>
              <th className="p-3">Catégorie</th>
              <th className="p-3">Statut</th>
              <th className="p-3 text-right">Vues</th>
              <th className="p-3">Date</th>
              <th className="p-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {[...items].sort((a, b) => (b.published_at || "").localeCompare(a.published_at || "")).map(b => (
              <tr key={b.id} className="border-b border-border last:border-0">
                <td className="p-3">
                  <div className="font-bold" dangerouslySetInnerHTML={{ __html: b.title }} />
                  <div className="text-xs text-muted-foreground">/blog/{b.slug}</div>
                </td>
                <td className="p-3">{(b.categories && b.categories[0]) || "—"}</td>
                <td className="p-3">
                  <span className={`text-xs px-2 py-0.5 rounded ${b.published ? "bg-emerald-100 text-emerald-700" : "bg-secondary text-muted-foreground"}`}>
                    {b.published ? "Publié" : "Brouillon"}
                  </span>
                </td>
                <td className="p-3 text-right font-mono" data-testid="blog-views-count">{b.views || 0}</td>
                <td className="p-3 whitespace-nowrap">{b.published_at ? new Date(b.published_at).toLocaleDateString("fr-FR") : "—"}</td>
                <td className="p-3">
                  <div className="flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(b); setForm({ ...b, faq: b.faq || [] }); setOpen(true); }}><Edit className="w-3 h-3" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => del(b.id)}><Trash2 className="w-3 h-3" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "Modifier" : "Nouvel"} article</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <div className="flex justify-between items-baseline">
                <Label>Titre (titre SEO)</Label>
                <span className={`text-xs ${form.title.length > 60 ? "text-destructive" : "text-muted-foreground"}`}>{form.title.length} / 60</span>
              </div>
              <Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label>URL de l'article (slug)</Label>
              <div className="flex gap-2 items-center">
                <span className="text-xs text-muted-foreground shrink-0">/blog/</span>
                <Input
                  value={form.slug || ""}
                  onChange={e => setForm({ ...form, slug: slugify(e.target.value) })}
                  placeholder={slugify(stripHtml(form.title)) || "genere-automatiquement-si-vide"}
                  data-testid="blog-slug-input"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-none shrink-0"
                  onClick={() => setForm({ ...form, slug: slugify(stripHtml(form.title)) })}
                >
                  Régénérer depuis le titre
                </Button>
              </div>
              {editing && editing.slug && form.slug && form.slug !== editing.slug && (
                <p className="text-xs text-amber-600 mt-1">
                  L'URL changera de /blog/{editing.slug} vers /blog/{form.slug} — une redirection automatique sera créée.
                </p>
              )}
            </div>
            <div>
              <div className="flex justify-between items-baseline">
                <Label>Extrait (meta description)</Label>
                <span className={`text-xs ${form.excerpt.length > 160 ? "text-destructive" : "text-muted-foreground"}`}>{form.excerpt.length} / 160</span>
              </div>
              <Textarea rows={2} value={form.excerpt} onChange={e => setForm({ ...form, excerpt: e.target.value })} />
            </div>
            <div>
              <Label>Mot-clé principal (SEO)</Label>
              <Input value={form.seo_keyword || ""} onChange={e => setForm({ ...form, seo_keyword: e.target.value })} placeholder="Ex: fatbike électrique" data-testid="blog-seo-keyword-input" />
            </div>
            <div>
              <Label>Produit lié (bouton "Voir le produit" en bas de l'article)</Label>
              <Select
                value={form.linked_product_slug || "none"}
                onValueChange={v => setForm({ ...form, linked_product_slug: v === "none" ? "" : v })}
              >
                <SelectTrigger className="rounded-none" data-testid="blog-linked-product-select"><SelectValue placeholder="Aucun produit lié" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucun</SelectItem>
                  {(products || []).map(p => (
                    <SelectItem key={p.id} value={p.slug}>{stripHtml(p.name)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(form.title || form.excerpt) && (
              <div className="border border-border p-3 bg-secondary/40">
                <Label className="text-xs text-muted-foreground">Aperçu Google</Label>
                <div className="mt-1 font-sans">
                  <div className="text-xs text-muted-foreground">kamistreet.fr › blog › {(form.slug || "votre-article")}</div>
                  <div className="text-[#1a0dab] text-lg leading-tight truncate">{form.title || "Titre de l'article"}</div>
                  <div className="text-sm text-[#4d5156] line-clamp-2">{form.excerpt || "La meta description apparaîtra ici."}</div>
                </div>
              </div>
            )}
            <div>
              <Label>Image mise en avant</Label>
              <div className="flex gap-2 items-start mt-1">
                {form.featured_image && (
                  <img src={form.featured_image} alt="" className="w-16 h-16 object-cover border border-border shrink-0" />
                )}
                <div className="flex-1 space-y-2">
                  <Input value={form.featured_image || ""} onChange={e => setForm({ ...form, featured_image: e.target.value })} placeholder="URL de l'image, ou envoyez un fichier" />
                  <label className="inline-block">
                    <input type="file" accept="image/*" className="hidden" onChange={uploadFeaturedImage} disabled={uploadingFeatured} data-testid="blog-featured-image-upload-input" />
                    <span className="text-xs border border-border px-3 py-1.5 cursor-pointer inline-block hover:bg-secondary">
                      {uploadingFeatured ? "Envoi..." : "Choisir un fichier"}
                    </span>
                  </label>
                  <Input
                    value={form.featured_image_alt || ""}
                    onChange={e => setForm({ ...form, featured_image_alt: e.target.value })}
                    placeholder="Texte alternatif (alt) de l'image mise en avant"
                    data-testid="blog-featured-image-alt-input"
                  />
                </div>
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center flex-wrap gap-2">
                <Label>Contenu (HTML)</Label>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" className="rounded-none text-xs h-auto py-1.5" onClick={insertOrEditLink} data-testid="blog-insert-link-btn">
                    Insérer un lien
                  </Button>
                  <label className="inline-block">
                    <input type="file" accept="image/*" className="hidden" onChange={uploadContentImage} disabled={uploadingContent} data-testid="blog-content-image-upload-input" />
                    <span className="text-xs border border-border px-3 py-1.5 cursor-pointer inline-block hover:bg-secondary">
                      {uploadingContent ? "Envoi..." : "Insérer une image"}
                    </span>
                  </label>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mb-1">Sélectionnez du texte dans le champ ci-dessous puis cliquez sur "Insérer un lien". Cliquez de nouveau avec le curseur dans un lien existant pour le modifier ou le supprimer.</p>
              <Textarea ref={contentRef} rows={10} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} />
              {contentImages.length > 0 && (
                <div className="mt-2 space-y-2">
                  <Label className="text-xs text-muted-foreground">Images détectées dans le contenu ({contentImages.length}) — texte alternatif (alt)</Label>
                  {contentImages.map((img, i) => (
                    <div key={i} className="flex gap-2 items-center">
                      <img src={img.src} alt="" className="w-12 h-12 object-cover border border-border shrink-0" title={img.src} />
                      <Input
                        className="flex-1"
                        value={img.alt}
                        onChange={e => updateContentImageAlt(i, e.target.value)}
                        placeholder={`Texte alternatif de l'image ${i + 1}`}
                        data-testid={`blog-content-image-alt-input-${i}`}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <div className="flex justify-between items-center">
                <Label>FAQ de l'article (balisage schema FAQ)</Label>
                <Button type="button" size="sm" variant="outline" className="rounded-none" onClick={addFaqItem}><Plus className="w-3 h-3 mr-1" />Ajouter une question</Button>
              </div>
              {(form.faq || []).length === 0 && (
                <p className="text-xs text-muted-foreground mt-1">Aucune question pour l'instant.</p>
              )}
              <div className="space-y-3 mt-2">
                {(form.faq || []).map((item, i) => (
                  <div key={i} className="border border-border p-3 space-y-2 relative" data-testid={`blog-faq-item-${i}`}>
                    <button
                      type="button"
                      onClick={() => removeFaqItem(i)}
                      className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-white rounded-full flex items-center justify-center text-xs"
                      aria-label="Supprimer la question"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                    <div>
                      <Label className="text-xs">Question</Label>
                      <Input value={item.question} onChange={e => updateFaqItem(i, "question", e.target.value)} placeholder="Ex: Quelle autonomie pour un fatbike électrique ?" />
                    </div>
                    <div>
                      <Label className="text-xs">Réponse</Label>
                      <Textarea rows={2} value={item.answer} onChange={e => updateFaqItem(i, "answer", e.target.value)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="border border-border p-3" data-testid="blog-seo-score">
              <div className="flex justify-between items-center mb-2">
                <Label>Score SEO</Label>
                <span className={`font-bold ${seoScore >= 80 ? "text-green-600" : seoScore >= 50 ? "text-amber-600" : "text-destructive"}`}>{seoScore}%</span>
              </div>
              <ul className="space-y-1">
                {seoChecklist.map((item, i) => (
                  <li key={i} className={`text-xs flex items-center gap-2 ${item.ok ? "text-green-600" : "text-muted-foreground"}`}>
                    {item.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <XCircle className="w-3.5 h-3.5 shrink-0" />}
                    {item.label}
                  </li>
                ))}
              </ul>
              {!form.seo_keyword && (
                <p className="text-xs text-amber-600 mt-2">Renseignez un mot-clé principal pour activer les vérifications associées.</p>
              )}
            </div>
            <div className="flex items-center gap-2"><Switch checked={form.published} onCheckedChange={v => setForm({ ...form, published: v })} /> <Label>Publié</Label></div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="rounded-none flex-1" onClick={() => setPreviewOpen(true)} data-testid="blog-preview-btn">Aperçu</Button>
              <Button onClick={save} className="cta-primary rounded-none flex-1" data-testid="blog-save-btn">Enregistrer</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Aperçu — {stripHtml(form.title) || "Sans titre"}</DialogTitle></DialogHeader>
          <article className="px-1">
            <div className="text-xs uppercase tracking-[0.3em] text-muted-foreground mb-4">
              {new Date().toLocaleDateString("fr-FR")}
            </div>
            <h1 className="display text-3xl font-black mb-6" dangerouslySetInnerHTML={{ __html: form.title || "Sans titre" }} />
            {form.featured_image && (
              <img src={form.featured_image} alt={form.featured_image_alt || ""} className="w-full aspect-video object-cover mb-8" />
            )}
            <div className="prose-ks" dangerouslySetInnerHTML={{ __html: form.content || "<p class='text-muted-foreground'>Contenu vide.</p>" }} />
            {(form.faq || []).filter(f => f.question && f.answer).length > 0 && (
              <div className="mt-12 border-t border-border pt-8">
                <h2 className="display text-2xl font-bold mb-6">Questions fréquentes</h2>
                <div className="space-y-6">
                  {(form.faq || []).filter(f => f.question && f.answer).map((f, i) => (
                    <div key={i}>
                      <h3 className="font-bold mb-1" dangerouslySetInnerHTML={{ __html: f.question }} />
                      <p className="text-muted-foreground" dangerouslySetInnerHTML={{ __html: f.answer }} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BannersPanel({ items, authAxios, reload }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { title: "", subtitle: "", promo_label: "", image: "", cta_text: "Shop Now", cta_link: "/shop", active: true, order: 0 };
  const [form, setForm] = useState(empty);
  const [christmasEnabled, setChristmasEnabled] = useState(false);
  const [christmasSaving, setChristmasSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    authAxios.get("/site-theme").then(r => setChristmasEnabled(!!r.data?.christmas_enabled)).catch(() => {});
  }, [authAxios]);

  const uploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post("/admin/uploads/image", fd, { headers: { "Content-Type": "multipart/form-data" } });
      setForm(f => ({ ...f, image: data.url }));
      toast.success("Image envoyée");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur lors de l'envoi de l'image");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const toggleChristmas = async (next) => {
    setChristmasSaving(true);
    try {
      await authAxios.put("/admin/settings/theme", { christmas_enabled: next });
      setChristmasEnabled(next);
      toast.success(next ? "Habillage de Noël activé" : "Habillage de Noël désactivé");
    } catch { toast.error("Erreur"); } finally { setChristmasSaving(false); }
  };

  const save = async () => {
    try {
      if (editing) await authAxios.put(`/admin/banners/${editing.id}`, form);
      else await authAxios.post(`/admin/banners`, form);
      toast.success("Bannière enregistrée");
      setOpen(false); reload();
    } catch { toast.error("Erreur"); }
  };
  const del = async (id) => { if (confirm("Supprimer ?")) { await authAxios.delete(`/admin/banners/${id}`); toast.success("Supprimé"); reload(); } };

  return (
    <div>
      <div className="border border-border p-4 mb-6 flex items-center justify-between gap-4 flex-wrap" data-testid="christmas-theme-toggle">
        <div>
          <div className="font-bold">🎄 Habillage saisonnier — Noël</div>
          <div className="text-xs text-muted-foreground">Active une animation de neige sur tout le site pendant la période des fêtes.</div>
        </div>
        <Switch checked={christmasEnabled} onCheckedChange={toggleChristmas} disabled={christmasSaving} data-testid="christmas-theme-switch" />
      </div>
      <div className="flex justify-between mb-4">
        <h2 className="display text-xl font-bold">Bannières ({items.length})</h2>
        <Button onClick={() => { setEditing(null); setForm(empty); setOpen(true); }} className="cta-primary rounded-none"><Plus className="w-4 h-4 mr-2" />Nouvelle</Button>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {items.map(b => (
          <div key={b.id} className="border border-border overflow-hidden">
            {b.image && (
              <div className="relative">
                <img src={b.image} alt={b.title} className="w-full aspect-video object-cover" />
                {b.promo_label && (
                  <span className="absolute top-2 left-2 bg-red-600 text-white text-xs font-bold uppercase px-2 py-1 tracking-wide">
                    {b.promo_label}
                  </span>
                )}
              </div>
            )}
            <div className="p-4">
              <div className="font-bold">{b.title}</div>
              <div className="text-xs text-muted-foreground">{b.subtitle}</div>
              <div className="text-xs mt-1">CTA: {b.cta_text} → {b.cta_link}</div>
              <div className="flex gap-2 mt-3">
                <Button size="sm" variant="ghost" onClick={() => { setEditing(b); setForm(b); setOpen(true); }}><Edit className="w-3 h-3" /></Button>
                <Button size="sm" variant="ghost" onClick={() => del(b.id)}><Trash2 className="w-3 h-3" /></Button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? "Modifier" : "Nouvelle"} bannière</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Titre</Label><Input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></div>
            <div><Label>Sous-titre</Label><Input value={form.subtitle} onChange={e => setForm({ ...form, subtitle: e.target.value })} /></div>
            <div>
              <Label>Titre promo (badge rouge sur l'image, optionnel)</Label>
              <Input placeholder="Ex: -20% / SOLDES" value={form.promo_label} onChange={e => setForm({ ...form, promo_label: e.target.value })} />
            </div>
            <div>
              <Label>Image</Label>
              <Input value={form.image} onChange={e => setForm({ ...form, image: e.target.value })} placeholder="Coller une URL d'image..." />
              {form.image && <img src={form.image} alt="" className="w-full aspect-video object-cover mt-2 border border-border" />}
              <div className="mt-2">
                <label className="inline-flex items-center gap-2 text-sm border border-dashed border-border px-4 py-2 cursor-pointer hover:border-accent transition-colors" data-testid="banner-image-upload-label">
                  <Image className="w-4 h-4" />
                  {uploading ? "Envoi en cours..." : "Uploader une image"}
                  <input type="file" accept="image/*" className="hidden" onChange={uploadImage} disabled={uploading} data-testid="banner-image-upload-input" />
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Texte CTA</Label><Input value={form.cta_text} onChange={e => setForm({ ...form, cta_text: e.target.value })} /></div>
              <div><Label>Lien CTA</Label><Input value={form.cta_link} onChange={e => setForm({ ...form, cta_link: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Ordre</Label><Input type="number" value={form.order} onChange={e => setForm({ ...form, order: parseInt(e.target.value) || 0 })} /></div>
              <div className="flex items-center gap-2 mt-6"><Switch checked={form.active} onCheckedChange={v => setForm({ ...form, active: v })} /> <Label>Active</Label></div>
            </div>
            <Button onClick={save} className="cta-primary rounded-none w-full">Enregistrer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PaymentsPanel({ authAxios }) {
  const [settings, setSettings] = useState(null);
  const [qontoStatus, setQontoStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(() => {
    authAxios.get("/admin/settings/payments").then(r => setSettings(r.data)).catch(() => {});
    authAxios.get("/admin/qonto/status").then(r => setQontoStatus(r.data)).catch(() => {});
  }, [authAxios]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("qonto_connected")) {
      toast.success("Qonto connecté avec succès");
      window.history.replaceState({}, "", window.location.pathname);
      load();
    } else if (params.get("qonto_error")) {
      toast.error(`Erreur de connexion Qonto : ${params.get("qonto_error")}`);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [load]);

  if (!settings) return <div className="text-muted-foreground">Chargement...</div>;

  const update = (patch) => setSettings({ ...settings, ...patch });

  const save = async () => {
    setSaving(true);
    try {
      const { qonto_connected, ...body } = settings;
      await authAxios.put("/admin/settings/payments", body);
      toast.success("Réglages de paiement enregistrés");
      load();
    } catch {
      toast.error("Erreur lors de l'enregistrement");
    } finally { setSaving(false); }
  };

  const connectQonto = async () => {
    setConnecting(true);
    try {
      const { data } = await authAxios.get("/admin/qonto/authorize-url");
      window.location.href = data.url;
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Impossible de démarrer la connexion Qonto");
      setConnecting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h2 className="display text-xl font-bold mb-4">Moyens de paiement</h2>

        <div className="border border-border p-4 flex items-center justify-between mb-4">
          <div>
            <div className="font-semibold flex items-center gap-2"><CreditCard className="w-4 h-4" /> Stripe (carte bancaire)</div>
            <div className="text-xs text-muted-foreground mt-1">Encaissement via Stripe Checkout</div>
          </div>
          <Switch checked={settings.stripe_enabled} onCheckedChange={v => update({ stripe_enabled: v })} data-testid="stripe-enabled-switch" />
        </div>

        <div className="border border-border p-4 mb-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-semibold flex items-center gap-2"><CreditCard className="w-4 h-4" /> Qonto (carte bancaire)</div>
              <div className="text-xs text-muted-foreground mt-1">Encaissement via Qonto Payment Links</div>
            </div>
            <Switch checked={settings.qonto_enabled} onCheckedChange={v => update({ qonto_enabled: v })} data-testid="qonto-enabled-switch" />
          </div>

          <div className="mt-3 flex items-center gap-2 text-xs">
            {qontoStatus?.connected && qontoStatus?.provider_status === "enabled" ? (
              <span className="flex items-center gap-1 text-accent"><CheckCircle2 className="w-3.5 h-3.5" /> Connecté et actif</span>
            ) : qontoStatus?.connected ? (
              <span className="flex items-center gap-1 text-muted-foreground"><CheckCircle2 className="w-3.5 h-3.5" /> Connecté (statut : {qontoStatus.provider_status})</span>
            ) : (
              <span className="flex items-center gap-1 text-muted-foreground"><XCircle className="w-3.5 h-3.5" /> Non connecté</span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            <div><Label>Téléphone (E.164)</Label><Input placeholder="+33612345678" value={settings.qonto_phone_number} onChange={e => update({ qonto_phone_number: e.target.value })} /></div>
            <div><Label>Site web</Label><Input placeholder="https://kamistreet.fr" value={settings.qonto_website_url} onChange={e => update({ qonto_website_url: e.target.value })} /></div>
            <div><Label>ID compte bancaire Qonto</Label><Input value={settings.qonto_bank_account_id} onChange={e => update({ qonto_bank_account_id: e.target.value })} /></div>
            <div><Label>Taux de TVA (%)</Label><Input value={settings.qonto_vat_rate} onChange={e => update({ qonto_vat_rate: e.target.value })} /></div>
          </div>
          <div className="mt-3">
            <Label>Description de l'activité (min. 80 caractères, requis par Qonto)</Label>
            <Textarea rows={3} value={settings.qonto_business_description} onChange={e => update({ qonto_business_description: e.target.value })} />
          </div>

          <Button onClick={connectQonto} disabled={connecting} variant="outline" className="rounded-none mt-4" data-testid="qonto-connect-btn">
            {connecting ? "Redirection..." : qontoStatus?.connected ? "Reconnecter Qonto" : "Connecter Qonto"}
          </Button>
        </div>

        <div className="border border-border p-4 flex items-center justify-between mb-4">
          <div>
            <div className="font-semibold flex items-center gap-2"><CreditCard className="w-4 h-4" /> Mollie (carte bancaire)</div>
            <div className="text-xs text-muted-foreground mt-1">Encaissement direct via l'API Mollie (clé API, sans OAuth)</div>
          </div>
          <Switch checked={settings.mollie_enabled} onCheckedChange={v => update({ mollie_enabled: v })} data-testid="mollie-enabled-switch" />
        </div>

        <div className="border border-border p-4 flex items-center justify-between mb-4">
          <div>
            <div className="font-semibold flex items-center gap-2"><CreditCard className="w-4 h-4" /> Klarna (paiement en plusieurs fois)</div>
            <div className="text-xs text-muted-foreground mt-1">
              Affiche le badge "Payez en 3x avec Klarna" sur la boutique pour les paniers de 300 € minimum. Activez d'abord Klarna dans votre espace Mollie (Paiements → Moyens de paiement) avant d'activer ce switch.
            </div>
          </div>
          <Switch checked={settings.klarna_enabled} onCheckedChange={v => update({ klarna_enabled: v })} data-testid="klarna-enabled-switch" />
        </div>

        <div className="border border-border p-4 flex items-center justify-between mb-4">
          <div>
            <div className="font-semibold flex items-center gap-2"><CreditCard className="w-4 h-4" /> Alma (paiement en plusieurs fois)</div>
            <div className="text-xs text-muted-foreground mt-1">
              Affiche le badge "Payez en 3x avec Alma" sur la boutique pour les paniers de 300 € minimum.
            </div>
          </div>
          <Switch checked={settings.alma_enabled} onCheckedChange={v => update({ alma_enabled: v })} data-testid="alma-enabled-switch" />
        </div>

        <Button onClick={save} disabled={saving} className="cta-primary rounded-none w-full" data-testid="payment-settings-save">
          {saving ? "Enregistrement..." : "Enregistrer les réglages"}
        </Button>
      </div>
    </div>
  );
}

function computeInvoiceTotals(invoice) {
  // unit_price is already TTC (VAT included) — derive HT/VAT from it instead of adding VAT on top,
  // so the displayed TOTAL TTC always matches the actual product price.
  const totalTtc = (invoice.items || []).reduce((sum, i) => sum + (parseFloat(i.unit_price) || 0) * (parseInt(i.quantity) || 0), 0);
  const taxRate = (parseFloat(invoice.tax_rate) || 0) / 100;
  const subtotal = taxRate ? totalTtc / (1 + taxRate) : totalTtc;
  const tax = totalTtc - subtotal;
  return { subtotal, tax, total: totalTtc };
}

function InvoicesPanel({ items, orders, authAxios, reload }) {
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [sendingId, setSendingId] = useState(null);

  const emptyInvoice = {
    order_id: null, order_no: "", customer_name: "", customer_email: "",
    billing_address: { line1: "", city: "", postal_code: "", country: "France" },
    items: [{ ref: "", name: "", quantity: 1, unit_price: 0 }],
    tax_rate: 20.0, notes: "", payment_method: "Carte", seller_name: "Vente en ligne",
  };
  const [form, setForm] = useState(emptyInvoice);

  const paidOrdersWithoutInvoice = orders.filter(
    o => o.payment_status === "paid" && !items.some(inv => inv.order_id === o.id)
  );

  const openNew = () => { setEditing(null); setForm(emptyInvoice); setOpen(true); };
  const openEdit = (inv) => {
    setEditing(inv);
    setForm({
      ...inv,
      billing_address: inv.billing_address || { line1: "", city: "", postal_code: "", country: "France" },
      items: inv.items?.length ? inv.items : [{ ref: "", name: "", quantity: 1, unit_price: 0 }],
      payment_method: inv.payment_method || "Carte",
      seller_name: inv.seller_name || "Vente en ligne",
    });
    setOpen(true);
  };

  const updateItem = (idx, patch) => {
    const newItems = form.items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
    setForm({ ...form, items: newItems });
  };
  const addItem = () => setForm({ ...form, items: [...form.items, { ref: "", name: "", quantity: 1, unit_price: 0 }] });
  const removeItem = (idx) => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) });

  const save = async () => {
    const body = {
      ...form,
      items: form.items.map(i => ({ ref: i.ref || "", name: i.name, quantity: parseInt(i.quantity) || 1, unit_price: parseFloat(i.unit_price) || 0 })),
      tax_rate: parseFloat(form.tax_rate) || 0,
    };
    try {
      if (editing) await authAxios.put(`/admin/invoices/${editing.id}`, body);
      else await authAxios.post(`/admin/invoices`, body);
      toast.success("Facture enregistrée");
      setOpen(false); reload();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  const del = async (id) => {
    if (!confirm("Supprimer cette facture ?")) return;
    await authAxios.delete(`/admin/invoices/${id}`);
    toast.success("Supprimée"); reload();
  };

  const createFromOrder = async (orderId) => {
    try {
      await authAxios.post(`/admin/invoices/from-order/${orderId}`);
      toast.success("Facture générée depuis la commande");
      reload();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  const downloadPdf = async (inv) => {
    setDownloadingId(inv.id);
    try {
      const res = await authAxios.get(`/admin/invoices/${inv.id}/pdf`, { responseType: "blob" });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      window.open(url, "_blank");
    } catch (e) {
      toast.error("Erreur lors du téléchargement");
    } finally { setDownloadingId(null); }
  };

  const sendByEmail = async (inv) => {
    setSendingId(inv.id);
    try {
      await authAxios.post(`/admin/invoices/${inv.id}/send`);
      toast.success(`Facture envoyée à ${inv.customer_email}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur lors de l'envoi");
    } finally { setSendingId(null); }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
        <h2 className="display text-xl font-bold">Factures ({items.length})</h2>
        <div className="flex items-center gap-2 flex-wrap">
          {paidOrdersWithoutInvoice.length > 0 && (
            <Select onValueChange={createFromOrder}>
              <SelectTrigger className="w-56 h-9 rounded-none text-xs" data-testid="invoice-from-order-select">
                <SelectValue placeholder="Générer depuis une commande..." />
              </SelectTrigger>
              <SelectContent>
                {paidOrdersWithoutInvoice.map(o => (
                  <SelectItem key={o.id} value={o.id}>{o.order_no} — {o.customer_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button onClick={openNew} className="cta-primary rounded-none" data-testid="new-invoice-btn"><Plus className="w-4 h-4 mr-2" />Nouvelle</Button>
        </div>
      </div>

      <div className="space-y-3 md:hidden">
        {items.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground border border-border">Aucune facture</div>
        ) : items.map(inv => {
          const { total } = computeInvoiceTotals(inv);
          return (
            <div key={inv.id} className="border border-border p-3" data-testid={`admin-invoice-mobile-${inv.id}`}>
              <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                  <div className="font-mono text-xs text-muted-foreground">{inv.invoice_no}</div>
                  <div className="font-medium truncate mt-0.5">{inv.customer_name}</div>
                  <div className="text-xs text-muted-foreground truncate">{inv.customer_email}</div>
                </div>
                <div className="font-bold shrink-0">{total.toFixed(2)} €</div>
              </div>
              <div className="text-xs text-muted-foreground mt-2">
                Commande : {inv.order_no || "—"} · {inv.created_at ? new Date(inv.created_at).toLocaleDateString("fr-FR") : ""}
              </div>
              <div className="flex justify-end gap-1 mt-3 pt-3 border-t border-border">
                <Button size="icon" variant="ghost" onClick={() => downloadPdf(inv)} disabled={downloadingId === inv.id}><Download className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => sendByEmail(inv)} disabled={sendingId === inv.id || !inv.customer_email} title="Envoyer par email"><Send className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => openEdit(inv)}><Edit className="w-4 h-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => del(inv.id)}><Trash2 className="w-4 h-4" /></Button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="border border-border overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary"><tr>
            <th className="text-left p-3">N°</th><th className="text-left p-3">Client</th>
            <th className="text-left p-3">Commande</th><th className="text-left p-3">Total TTC</th>
            <th className="text-left p-3">Date</th><th></th>
          </tr></thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">Aucune facture</td></tr>
            ) : items.map(inv => {
              const { total } = computeInvoiceTotals(inv);
              return (
                <tr key={inv.id} className="border-t border-border" data-testid={`admin-invoice-${inv.id}`}>
                  <td className="p-3 font-mono text-xs">{inv.invoice_no}</td>
                  <td className="p-3">{inv.customer_name}<br /><span className="text-xs text-muted-foreground">{inv.customer_email}</span></td>
                  <td className="p-3 text-xs">{inv.order_no || "—"}</td>
                  <td className="p-3 font-bold">{total.toFixed(2)} €</td>
                  <td className="p-3 text-xs">{inv.created_at ? new Date(inv.created_at).toLocaleDateString("fr-FR") : ""}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" onClick={() => downloadPdf(inv)} disabled={downloadingId === inv.id} data-testid={`invoice-download-${inv.id}`}>
                      <Download className="w-4 h-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => sendByEmail(inv)} disabled={sendingId === inv.id || !inv.customer_email} data-testid={`invoice-send-${inv.id}`} title="Envoyer par email">
                      <Send className="w-4 h-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => openEdit(inv)}><Edit className="w-4 h-4" /></Button>
                    <Button size="icon" variant="ghost" onClick={() => del(inv.id)}><Trash2 className="w-4 h-4" /></Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? `Modifier ${editing.invoice_no}` : "Nouvelle facture"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Nom du client</Label><Input value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} /></div>
              <div><Label>Email</Label><Input type="email" value={form.customer_email} onChange={e => setForm({ ...form, customer_email: e.target.value })} /></div>
            </div>
            <div><Label>Adresse</Label><Input value={form.billing_address.line1} onChange={e => setForm({ ...form, billing_address: { ...form.billing_address, line1: e.target.value } })} /></div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div><Label>Code postal</Label><Input value={form.billing_address.postal_code} onChange={e => setForm({ ...form, billing_address: { ...form.billing_address, postal_code: e.target.value } })} /></div>
              <div><Label>Ville</Label><Input value={form.billing_address.city} onChange={e => setForm({ ...form, billing_address: { ...form.billing_address, city: e.target.value } })} /></div>
              <div><Label>Pays</Label><Input value={form.billing_address.country} onChange={e => setForm({ ...form, billing_address: { ...form.billing_address, country: e.target.value } })} /></div>
            </div>

            <div>
              <Label>Articles</Label>
              <div className="space-y-2 mt-2">
                {form.items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-[80px_1fr_60px_90px_auto] gap-2 items-center">
                    <Input placeholder="Réf." value={it.ref || ""} onChange={e => updateItem(idx, { ref: e.target.value })} />
                    <Input placeholder="Description" value={it.name} onChange={e => updateItem(idx, { name: e.target.value })} />
                    <Input type="number" placeholder="Qté" value={it.quantity} onChange={e => updateItem(idx, { quantity: e.target.value })} />
                    <Input type="number" step="0.01" placeholder="Prix unit." value={it.unit_price} onChange={e => updateItem(idx, { unit_price: e.target.value })} />
                    <Button size="icon" variant="ghost" onClick={() => removeItem(idx)}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                ))}
                <Button size="sm" variant="outline" className="rounded-none" onClick={addItem}><Plus className="w-3 h-3 mr-1" />Ligne</Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Taux de TVA (%)</Label><Input type="number" step="0.1" value={form.tax_rate} onChange={e => setForm({ ...form, tax_rate: e.target.value })} /></div>
              <div>
                <Label>Mode de règlement</Label>
                <Select value={form.payment_method || "Carte"} onValueChange={v => setForm({ ...form, payment_method: v })}>
                  <SelectTrigger className="rounded-none"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Carte">Carte</SelectItem>
                    <SelectItem value="Espèces">Espèces</SelectItem>
                    <SelectItem value="Virement bancaire">Virement bancaire</SelectItem>
                    <SelectItem value="Chèque">Chèque</SelectItem>
                    <SelectItem value="Paiement en plusieurs fois (Alma)">Paiement en plusieurs fois (Alma)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div><Label>Nom du vendeur</Label><Input value={form.seller_name || ""} onChange={e => setForm({ ...form, seller_name: e.target.value })} placeholder="Vente en ligne" /></div>
            <div className="text-sm text-muted-foreground">
              Total TTC : <span className="font-bold text-accent ml-1">{computeInvoiceTotals(form).total.toFixed(2)} €</span>
            </div>
            <div><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>

            <Button onClick={save} className="cta-primary rounded-none w-full" data-testid="invoice-form-save">Enregistrer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function CollaboratorsPanel({ authAxios, currentEmail }) {
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const empty = { email: "", password: "", role: "employee" };
  const [form, setForm] = useState(empty);

  const load = useCallback(() => authAxios.get("/admin/collaborators").then(r => setItems(r.data)).catch(() => {}), [authAxios]);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    try {
      await authAxios.post("/admin/collaborators", form);
      toast.success("Collaborateur ajouté");
      setOpen(false); setForm(empty); load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  const changeRole = async (id, role) => {
    try { await authAxios.put(`/admin/collaborators/${id}`, { role }); toast.success("Rôle mis à jour"); load(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  const del = async (id) => {
    if (!confirm("Supprimer ce collaborateur ?")) return;
    try { await authAxios.delete(`/admin/collaborators/${id}`); toast.success("Supprimé"); load(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };

  return (
    <div>
      <div className="flex justify-between mb-4 items-center">
        <h2 className="display text-xl font-bold flex items-center gap-2"><Users className="w-5 h-5" />Collaborateurs ({items.length})</h2>
        <Button className="cta-primary rounded-none" onClick={() => { setForm(empty); setOpen(true); }} data-testid="new-collaborator-btn">
          <Plus className="w-4 h-4 mr-2" />Nouveau
        </Button>
      </div>
      <div className="space-y-3 md:hidden">
        {items.map(u => (
          <div key={u.id} className="border border-border p-3" data-testid={`collaborator-mobile-${u.id}`}>
            <div className="flex justify-between items-start gap-2">
              <div className="min-w-0">
                <div className="font-medium truncate">{u.email}{u.email === currentEmail && <span className="text-xs text-muted-foreground ml-1">(vous)</span>}</div>
                <div className="text-xs text-muted-foreground mt-0.5">Ajouté le {u.created_at ? new Date(u.created_at).toLocaleDateString("fr-FR") : "—"}</div>
              </div>
              <Button size="icon" variant="ghost" onClick={() => del(u.id)} className="shrink-0"><Trash2 className="w-4 h-4" /></Button>
            </div>
            <div className="mt-3 pt-3 border-t border-border">
              <Select value={u.role} onValueChange={v => changeRole(u.id, v)}>
                <SelectTrigger className="h-9 rounded-none text-xs w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="employee">Employé</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        ))}
      </div>
      <div className="border border-border overflow-x-auto hidden md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary"><tr>
            <th className="text-left p-3">Email</th><th className="text-left p-3">Rôle</th>
            <th className="text-left p-3">Ajouté le</th><th></th>
          </tr></thead>
          <tbody>
            {items.map(u => (
              <tr key={u.id} className="border-t border-border" data-testid={`collaborator-row-${u.id}`}>
                <td className="p-3">{u.email}{u.email === currentEmail && <span className="text-xs text-muted-foreground ml-1">(vous)</span>}</td>
                <td className="p-3">
                  <Select value={u.role} onValueChange={v => changeRole(u.id, v)}>
                    <SelectTrigger className="w-36 h-8 rounded-none text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="employee">Employé</SelectItem>
                    </SelectContent>
                  </Select>
                </td>
                <td className="p-3 text-xs">{u.created_at ? new Date(u.created_at).toLocaleDateString("fr-FR") : "—"}</td>
                <td className="p-3 text-right">
                  <Button size="icon" variant="ghost" onClick={() => del(u.id)}><Trash2 className="w-4 h-4" /></Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau collaborateur</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Email</Label><Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label>Mot de passe</Label><Input type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></div>
            <div>
              <Label>Rôle</Label>
              <Select value={form.role} onValueChange={v => setForm({ ...form, role: v })}>
                <SelectTrigger className="rounded-none"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="employee">Employé</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={create} className="cta-primary rounded-none w-full">Créer</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MailboxPanel({ authAxios }) {
  const [tab, setTab] = useState("received"); // received | sent
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [selectedFull, setSelectedFull] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const emptyCompose = { to_email: "", to_name: "", subject: "", body: "" };
  const [compose, setCompose] = useState(emptyCompose);

  const load = useCallback(() => {
    authAxios.get("/admin/emails", { params: { direction: tab, search: search || undefined } })
      .then(r => setItems(r.data))
      .catch(() => {});
  }, [authAxios, tab, search]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSelected(null); setSelectedFull(null); }, [tab]);

  const openEmail = async (item) => {
    setSelected(item);
    try {
      const { data } = await authAxios.get(`/admin/emails/${item.id}`);
      setSelectedFull(data);
      if (!item.read) setItems(prev => prev.map(i => i.id === item.id ? { ...i, read: true } : i));
    } catch { toast.error("Erreur lors du chargement de l'email"); }
  };

  const del = async (id) => {
    if (!confirm("Supprimer cet email ?")) return;
    await authAxios.delete(`/admin/emails/${id}`);
    toast.success("Supprimé");
    setSelected(null); setSelectedFull(null);
    load();
  };

  const syncInbox = async () => {
    setSyncing(true);
    try {
      const { data } = await authAxios.post("/admin/emails/sync");
      toast.success(`${data.new_messages} nouveau(x) message(s)`);
      load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur de synchronisation"); }
    finally { setSyncing(false); }
  };

  const send = async () => {
    setSending(true);
    try {
      await authAxios.post("/admin/emails/send", compose);
      toast.success("Email envoyé");
      setComposeOpen(false); setCompose(emptyCompose);
      if (tab === "sent") load();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur d'envoi"); }
    finally { setSending(false); }
  };

  const replyTo = (item) => {
    setCompose({
      to_email: tab === "received" ? item.from_email : item.to_email,
      to_name: tab === "received" ? (item.from_name || "") : (item.to_name || ""),
      subject: item.subject?.startsWith("Re:") ? item.subject : `Re: ${item.subject || ""}`,
      body: "",
    });
    setComposeOpen(true);
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
        <h2 className="display text-xl font-bold flex items-center gap-2"><Mail className="w-5 h-5" />Messagerie</h2>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <Input placeholder="Rechercher..." value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && load()} className="rounded-none h-9 w-full sm:w-48" />
          <Button variant="outline" className="rounded-none" onClick={syncInbox} disabled={syncing} data-testid="mailbox-sync-btn">
            <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? "animate-spin" : ""}`} />Actualiser
          </Button>
          <Button className="cta-primary rounded-none" onClick={() => { setCompose(emptyCompose); setComposeOpen(true); }} data-testid="mailbox-compose-btn">
            <Plus className="w-4 h-4 mr-2" />Nouveau message
          </Button>
        </div>
      </div>

      <div className="flex gap-2 mb-4">
        <Button size="sm" variant={tab === "received" ? "default" : "outline"} className={`rounded-none ${tab === "received" ? "cta-primary" : ""}`} onClick={() => setTab("received")} data-testid="mailbox-tab-received">
          <Inbox className="w-4 h-4 mr-2" />Reçus
        </Button>
        <Button size="sm" variant={tab === "sent" ? "default" : "outline"} className={`rounded-none ${tab === "sent" ? "cta-primary" : ""}`} onClick={() => setTab("sent")} data-testid="mailbox-tab-sent">
          <Send className="w-4 h-4 mr-2" />Envoyés
        </Button>
      </div>

      <div className="grid md:grid-cols-[340px_1fr] gap-4 border border-border" style={{ minHeight: "480px" }}>
        <div className={`border-r border-border overflow-y-auto max-h-[600px] ${selectedFull ? "hidden md:block" : "block"}`}>
          {items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Aucun email</div>
          ) : items.map(item => (
            <button
              key={item.id}
              onClick={() => openEmail(item)}
              data-testid={`mailbox-item-${item.id}`}
              className={`w-full text-left p-3 border-b border-border transition-colors ${selected?.id === item.id ? "bg-accent/10" : "hover:bg-secondary"} ${!item.read ? "font-semibold" : ""}`}
            >
              <div className="flex justify-between items-center gap-2">
                <span className="text-sm truncate flex items-center gap-1.5">
                  {tab === "received" ? <ArrowDownLeft className="w-3 h-3 shrink-0 text-muted-foreground" /> : <ArrowUpRight className="w-3 h-3 shrink-0 text-muted-foreground" />}
                  {tab === "received" ? (item.from_name || item.from_email) : (item.to_name || item.to_email)}
                </span>
                <span className="text-[10px] text-muted-foreground shrink-0">{item.created_at ? new Date(item.created_at).toLocaleDateString("fr-FR") : ""}</span>
              </div>
              <div className="text-xs truncate mt-0.5">{item.subject || "(sans objet)"}</div>
              {item.status === "failed" && <span className="text-[10px] text-red-500">Échec d'envoi</span>}
            </button>
          ))}
        </div>

        <div className={`p-4 overflow-y-auto max-h-[600px] ${selectedFull ? "block" : "hidden md:block"}`}>
          {!selectedFull ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">Sélectionnez un email</div>
          ) : (
            <div>
              <Button size="sm" variant="outline" className="rounded-none mb-3 md:hidden" onClick={() => { setSelected(null); setSelectedFull(null); }}>
                ← Retour à la liste
              </Button>
              <div className="flex justify-between items-start mb-4 gap-3">
                <div>
                  <h3 className="font-bold text-lg">{selectedFull.subject || "(sans objet)"}</h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {tab === "received" ? "De" : "À"} : {tab === "received" ? (selectedFull.from_name || selectedFull.from_email) : (selectedFull.to_name || selectedFull.to_email)}
                    {" "}({tab === "received" ? selectedFull.from_email : selectedFull.to_email})
                  </p>
                  <p className="text-xs text-muted-foreground">{selectedFull.created_at ? new Date(selectedFull.created_at).toLocaleString("fr-FR") : ""}</p>
                </div>
                <div className="flex gap-1 shrink-0">
                  <Button size="icon" variant="ghost" onClick={() => replyTo(selectedFull)} title="Répondre"><Send className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => del(selectedFull.id)} title="Supprimer"><Trash2 className="w-4 h-4" /></Button>
                </div>
              </div>
              <div className="border-t border-border pt-4">
                {selectedFull.html ? (
                  <iframe
                    title="email-body"
                    srcDoc={`<html><head><meta charset="utf-8"><style>html,body{background:#fff;color:#000;margin:0;padding:0;}</style></head><body>${selectedFull.html}</body></html>`}
                    className="w-full border-0 bg-white"
                    style={{ minHeight: "400px" }}
                    sandbox=""
                  />
                ) : (
                  <pre className="whitespace-pre-wrap text-sm">{selectedFull.text || "(vide)"}</pre>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau message</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><Label>Destinataire (email)</Label><Input type="email" value={compose.to_email} onChange={e => setCompose({ ...compose, to_email: e.target.value })} /></div>
              <div><Label>Nom (optionnel)</Label><Input value={compose.to_name} onChange={e => setCompose({ ...compose, to_name: e.target.value })} /></div>
            </div>
            <div><Label>Sujet</Label><Input value={compose.subject} onChange={e => setCompose({ ...compose, subject: e.target.value })} /></div>
            <div><Label>Message</Label><Textarea rows={8} value={compose.body} onChange={e => setCompose({ ...compose, body: e.target.value })} /></div>
            <Button onClick={send} disabled={sending || !compose.to_email || !compose.subject} className="cta-primary rounded-none w-full">
              {sending ? "Envoi..." : "Envoyer"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Brand palette (matches --accent / --foreground in index.css): lime #D9FF33, near-black #0F0F10.
// Modèle réutilisable pour toutes les campagnes : seul le texte (headline + message) change,
// la mise en page (logo, bannière, atouts, témoignage, CTA, pied de page) reste identique pour
// garder une identité visuelle cohérente d'une campagne à l'autre, sans jamais coder de HTML.
const escapeHtmlForEmail = (s) => (s || "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const textToEmailParagraph = (text) => escapeHtmlForEmail(text).replace(/\n/g, "<br>");

const buildCampaignEmailHtml = ({
  kicker = "CENTRES SOCIAUX & ESPACES DE VIE SOCIALE",
  headline = "KAMISTREET vous propose\nune solution clé en main.",
  accentLine = "Faites bouger votre quartier",
  message = "",
} = {}) => `
<!doctype html>
<html lang="fr" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>KAMISTREET — Faites bouger votre quartier</title>
  <style>
    html,body{margin:0!important;padding:0!important;width:100%!important}
    table,td{border-collapse:collapse!important} img{border:0;display:block;outline:none}
    a{text-decoration:none} *{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
    @media screen and (max-width:700px){
      .email{width:100%!important}.px{padding-left:24px!important;padding-right:24px!important}
      .headline{font-size:42px!important;line-height:44px!important}.title{font-size:30px!important;line-height:34px!important}
      .stack,.stack>tbody,.stack>tbody>tr,.stack>tbody>tr>td{display:block!important;width:100%!important;box-sizing:border-box!important}
      .feature{border-right:0!important;border-bottom:1px solid #d9d7d0!important}.proof-img{width:100%!important;height:auto!important}
      .center-mobile{text-align:center!important}.cta{display:block!important;text-align:center!important}
    }
  </style>
</head>
<body style="margin:0;background:#ebe9e2;font-family:Arial,Helvetica,sans-serif;color:#111111">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">Un projet vélo et mobilité douce pensé pour vos publics, votre structure et vos financements.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ebe9e2">
    <tr><td align="center" style="padding:30px 10px">
      <table role="presentation" class="email" width="680" cellpadding="0" cellspacing="0" border="0" style="width:680px;max-width:680px;background:#f8f6f0;box-shadow:0 14px 42px rgba(20,20,15,.12)">
        <tr><td class="px" style="padding:27px 40px;background:#0b0c0b">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td><a href="https://kamistreet.fr" target="_blank"><img src="https://kamistreet.fr/logo/logo-kami-offwhite.png" width="150" alt="KAMISTREET" style="height:auto;"></a></td>
            <td align="right" style="font-size:10px;line-height:14px;font-weight:700;letter-spacing:1.8px;color:#c6f432">MOBILITÉ · PROJET · IMPACT</td>
          </tr></table>
        </td></tr>

        <tr><td><img src="https://kamistreet.fr/logo/ban-mail-asso.jpg" width="680" alt="Un moniteur KAMISTREET accompagne une famille lors d'une initiation au vélo électrique" style="width:100%;max-width:680px;height:auto"></td></tr>

        <tr><td class="px" style="padding:42px 48px 50px;background:#0b0c0b">
          <p style="margin:0 0 17px;color:#c6f432;font-size:11px;line-height:15px;font-weight:800;letter-spacing:2px">${escapeHtmlForEmail(kicker)}</p>
          <h1 class="headline" style="margin:0 0 10px;color:#fff;font-family:Georgia,'Times New Roman',serif;font-size:44px;line-height:47px;font-weight:400;letter-spacing:-1px">${textToEmailParagraph(headline)}</h1>
          <p style="margin:0 0 22px;color:#c6f432;font-size:14px;line-height:19px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase">${escapeHtmlForEmail(accentLine)}</p>
          <p style="margin:0;max-width:520px;color:#dddcd7;font-size:16px;line-height:26px">${textToEmailParagraph(message)}</p>
        </td></tr>

        <tr><td class="px" align="center" style="padding:48px 38px 30px;background:#f8f6f0">
          <p style="margin:0;color:#171717;font-size:12px;line-height:16px;font-weight:700;letter-spacing:3px">DEUX AXES DE PARTENARIAT</p>
          <div style="width:38px;height:2px;margin:18px auto 0;background:#c6f432"></div>
        </td></tr>
        <tr><td class="px" style="padding:0 38px 52px;background:#f8f6f0">
          <table role="presentation" class="stack" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td class="feature" width="33.33%" valign="top" align="center" style="padding:18px 20px 24px;border-right:1px solid #d9d7d0">
              <div style="font-family:Georgia,serif;font-size:30px;color:#90b500">01</div><h2 style="margin:13px 0 10px;font-size:16px;line-height:21px">Curbee</h2><p style="margin:0;color:#5d5b55;font-size:13px;line-height:21px">Véhicule électrique mobile aménageable pour l'accès aux droits, l'inclusion numérique, la parentalité et les animations de proximité.</p>
            </td>
            <td class="feature" width="33.33%" valign="top" align="center" style="padding:18px 20px 24px;border-right:1px solid #d9d7d0">
              <div style="font-family:Georgia,serif;font-size:30px;color:#90b500">02</div><h2 style="margin:13px 0 10px;font-size:16px;line-height:21px">Vélos à assistance électrique</h2><p style="margin:0;color:#5d5b55;font-size:13px;line-height:21px">Modèles individuels et familiaux, adaptés aux actions d'apprentissage du vélo et de mobilité douce auprès des familles.</p>
            </td>
            <td width="33.33%" valign="top" align="center" style="padding:18px 20px 24px">
              <div style="font-family:Georgia,serif;font-size:30px;color:#90b500;line-height:30px">03 <span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:#90b500;color:#0b0c0b;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:800;text-align:center;vertical-align:middle;margin-left:4px">&#10003;</span></div><h2 style="margin:13px 0 10px;font-size:16px;line-height:21px">Solution clé en main</h2><p style="margin:0;color:#5d5b55;font-size:13px;line-height:21px">Une fois vos besoins et financements étudiés, des équipements livrés prêts à l'emploi pour lancer votre projet sur le terrain.</p>
            </td>
          </tr></table>
        </td></tr>

        <tr><td style="background:#e5e1d8">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td align="center" style="padding:28px 28px 0"><img src="https://kamistreet.fr/parc-en-ciel.jpg" width="624" alt="Parc en ciel KAMISTREET — initiation au vélo en extérieur" style="width:100%;max-width:624px;height:auto"></td></tr>
            <tr><td class="px" align="center" style="padding:28px 42px 36px">
              <div style="color:#b4dc25;font-family:Georgia,serif;font-size:54px;line-height:30px">"</div>
              <p style="margin:16px 0 15px;color:#111;font-size:18px;line-height:22px;font-weight:900;letter-spacing:1.5px">ILS NOUS ONT FAIT CONFIANCE</p>
              <p style="margin:0 auto;max-width:460px;color:#222;font-family:Georgia,'Times New Roman',serif;font-size:20px;line-height:29px;font-style:italic">Nous avons accompagné un centre social de Nanterre dans la mise en place d'un projet d'initiation au vélo, avec l'acquisition de plusieurs équipements.</p>
            </td></tr>
          </table>
        </td></tr>

        <tr><td class="px" style="padding:26px 42px;background:#c6f432">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td width="58" style="font-family:Georgia,serif;font-size:39px;line-height:42px">€</td>
            <td style="padding-left:22px;border-left:1px solid #111;font-size:15px;line-height:23px"><strong>CAF · DÉPARTEMENT · CNAV · RÉGION</strong><br>Nous étudions avec vous les financements mobilisables auprès de vos partenaires institutionnels.</td>
          </tr></table>
        </td></tr>

        <tr><td class="px" align="center" style="padding:52px 48px 58px;background:#f8f6f0">
          <div style="width:38px;height:2px;margin:0 auto 18px;background:#c6f432"></div>
          <h2 class="title" style="margin:0 0 13px;font-family:Georgia,'Times New Roman',serif;font-size:38px;line-height:43px;font-weight:400">Un projet pour {{association}} ?</h2>
          <p style="margin:0 auto 27px;max-width:470px;color:#5d5b55;font-size:15px;line-height:24px">Nous serions heureux de vous rencontrer pour vous présenter nos équipements — Curbee et vélos à assistance électrique — et étudier ensemble les possibilités de partenariat avec votre structure.</p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0b0c0b">
            <a class="cta" href="mailto:contact@kamistreet.fr" target="_blank" style="display:inline-block;padding:17px 27px;color:#c6f432;font-size:13px;line-height:16px;font-weight:800;letter-spacing:1.2px">ÉTUDIER MON PROJET&nbsp;&nbsp; →</a>
          </td></tr></table>
          <p style="margin:22px 0 0;color:#5d5b55;font-size:13px;line-height:19px">Mr TCHAPI<br><strong style="color:#171717">Responsable des Ventes</strong><br>Tél. 07 53 71 98 11</p>
        </td></tr>

        <tr><td class="px" style="padding:28px 40px;background:#0b0c0b">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
            <td><a href="https://kamistreet.fr" target="_blank"><img src="https://kamistreet.fr/logo/logo-kami-offwhite.png" width="100" alt="KAMISTREET" style="height:auto;"></a></td>
            <td valign="middle"><a href="https://kamistreet.fr" target="_blank" style="color:#c6f432;font-size:11px;font-weight:700;letter-spacing:0.5px;text-decoration:underline">kamistreet.fr</a></td>
            <td align="right" style="color:#aaa;font-size:10px;line-height:17px">59 avenue Joffre<br>93800 Épinay-sur-Seine</td>
          </tr></table>
        </td></tr>
      </table>
      <p style="margin:15px 0 0;color:#76746f;font-size:10px;line-height:16px">Prise de contact professionnelle · <a href="mailto:contact@kamistreet.fr?subject=Désinscription" style="color:#555;text-decoration:underline">Se désinscrire</a></p>
    </td></tr>
  </table>
</body>
</html>`.trim();

const FLYER_MESSAGE_DEFAULT = `Bonjour {{name}},

KAMISTREET est fournisseur de solutions de mobilité adaptées aux projets portés par les centres sociaux. Nous accompagnons vos actions d'aller-vers et vos projets d'apprentissage du vélo, pour vos jeunes, vos familles et vos habitants.

Nous souhaitons proposer à {{association}} la mise en place d'un partenariat autour de deux axes : les projets d'« aller-vers », grâce au Curbee, un véhicule électrique mobile aménageable pour l'accès aux droits, l'inclusion numérique, la parentalité et les animations de proximité ; et les projets d'apprentissage du vélo et de mobilité douce, avec des vélos à assistance électrique individuels et familiaux, adaptés aux actions menées auprès des familles.

Au-delà de la fourniture des équipements, nous souhaitons vous accompagner dans la définition de vos besoins, la construction de vos projets et l'étude des financements mobilisables auprès de partenaires tels que la CAF, le Département, la CNAV ou la Région.`;

const FLYER_TEMPLATE = {
  subject: "KAMISTREET — Faites bouger votre quartier, {{association}}",
  headline: "KAMISTREET vous propose\nune solution clé en main.",
  message: FLYER_MESSAGE_DEFAULT,
};

function CampaignsPanel({ authAxios }) {
  const [campaigns, setCampaigns] = useState([]);
  const [open, setOpen] = useState(false);
  const emptyForm = { name: "", subject: "", headline: FLYER_TEMPLATE.headline, message: "" };
  const [form, setForm] = useState(emptyForm);
  const [selected, setSelected] = useState(null);
  const [leads, setLeads] = useState([]);
  const [importing, setImporting] = useState(false);
  const [sending, setSending] = useState(false);
  const emptyLead = { email: "", name: "", association: "", city: "", phone: "" };
  const [leadForm, setLeadForm] = useState(emptyLead);
  const [addingLead, setAddingLead] = useState(false);

  const load = useCallback(() => {
    authAxios.get("/admin/campaigns").then(r => setCampaigns(r.data)).catch(() => {});
  }, [authAxios]);

  useEffect(() => { load(); }, [load]);

  const loadLeads = useCallback((cid) => {
    authAxios.get(`/admin/campaigns/${cid}/leads`).then(r => setLeads(r.data)).catch(() => {});
  }, [authAxios]);

  const openCampaign = (c) => { setSelected(c); loadLeads(c.id); setLeadForm(emptyLead); };

  const useFlyerTemplate = () => setForm(f => ({ ...f, subject: FLYER_TEMPLATE.subject, headline: FLYER_TEMPLATE.headline, message: FLYER_TEMPLATE.message }));

  const addLead = async () => {
    if (!selected || !leadForm.email) return;
    setAddingLead(true);
    try {
      await authAxios.post(`/admin/campaigns/${selected.id}/leads`, leadForm);
      toast.success("Contact ajouté");
      setLeadForm(emptyLead);
      load(); loadLeads(selected.id);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur d'ajout");
    } finally { setAddingLead(false); }
  };

  const delLead = async (leadId) => {
    if (!selected) return;
    await authAxios.delete(`/admin/campaigns/${selected.id}/leads/${leadId}`);
    load(); loadLeads(selected.id);
  };

  useEffect(() => {
    if (!selected) return;
    if (selected.status !== "sending") return;
    const t = setInterval(() => {
      authAxios.get(`/admin/campaigns/${selected.id}`).then(r => {
        setSelected(r.data);
        setCampaigns(prev => prev.map(c => c.id === r.data.id ? r.data : c));
      }).catch(() => {});
      loadLeads(selected.id);
    }, 4000);
    return () => clearInterval(t);
  }, [selected, authAxios, loadLeads]);

  const create = async () => {
    try {
      const html = buildCampaignEmailHtml({ headline: form.headline, message: form.message });
      await authAxios.post("/admin/campaigns", { name: form.name, subject: form.subject, html });
      toast.success("Campagne créée");
      setOpen(false); setForm(emptyForm); load();
    } catch { toast.error("Erreur"); }
  };

  const del = async (id) => {
    if (!confirm("Supprimer cette campagne et ses destinataires ?")) return;
    await authAxios.delete(`/admin/campaigns/${id}`);
    if (selected?.id === id) setSelected(null);
    toast.success("Supprimé"); load();
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selected) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post(`/admin/campaigns/${selected.id}/import`, fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`${data.imported} contact(s) importé(s), ${data.skipped} ignoré(s)`);
      load(); loadLeads(selected.id);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur d'import");
    } finally { setImporting(false); e.target.value = ""; }
  };

  const launchSend = async () => {
    if (!selected) return;
    if (!confirm(`Envoyer cette campagne à ${selected.pending} destinataire(s) en attente ?`)) return;
    setSending(true);
    try {
      await authAxios.post(`/admin/campaigns/${selected.id}/send`);
      toast.success("Envoi lancé");
      const { data } = await authAxios.get(`/admin/campaigns/${selected.id}`);
      setSelected(data);
      setCampaigns(prev => prev.map(c => c.id === data.id ? data : c));
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Erreur au lancement");
    } finally { setSending(false); }
  };

  const STATUS_LABELS = { draft: "Brouillon", sending: "Envoi en cours", done: "Terminée" };

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h2 className="display text-xl font-bold">Campagnes email ({campaigns.length})</h2>
        <Button onClick={() => { setForm(emptyForm); setOpen(true); }} className="cta-primary rounded-none" data-testid="campaign-new-btn">
          <Plus className="w-4 h-4 mr-2" />Nouvelle campagne
        </Button>
      </div>

      <div className="grid md:grid-cols-[300px_1fr] gap-4">
        <div className={`border border-border overflow-y-auto max-h-[600px] ${selected ? "hidden md:block" : "block"}`}>
          {campaigns.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">Aucune campagne</div>
          ) : campaigns.map(c => (
            <button
              key={c.id}
              onClick={() => openCampaign(c)}
              data-testid={`campaign-item-${c.id}`}
              className={`w-full text-left p-3 border-b border-border transition-colors ${selected?.id === c.id ? "bg-accent/10" : "hover:bg-secondary"}`}
            >
              <div className="flex justify-between items-center gap-2">
                <span className="text-sm font-semibold truncate">{c.name}</span>
                <span className="text-[10px] uppercase text-muted-foreground shrink-0">{STATUS_LABELS[c.status] || c.status}</span>
              </div>
              <div className="text-xs text-muted-foreground truncate mt-0.5">{c.subject}</div>
              <div className="text-[10px] mt-1 text-muted-foreground">
                {c.sent}/{c.total} envoyés {c.failed > 0 && `· ${c.failed} échecs`} {c.replied > 0 && `· ${c.replied} réponses`}
              </div>
            </button>
          ))}
        </div>

        <div className={`p-4 border border-border ${selected ? "block" : "hidden md:block"}`}>
          {!selected ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">Sélectionnez une campagne</div>
          ) : (
            <div>
              <Button size="sm" variant="outline" className="rounded-none mb-3 md:hidden" onClick={() => setSelected(null)}>
                ← Retour aux campagnes
              </Button>
              <div className="flex justify-between items-start mb-4 gap-3 flex-wrap">
                <div>
                  <h3 className="font-bold text-lg">{selected.name}</h3>
                  <p className="text-xs text-muted-foreground">{selected.subject}</p>
                </div>
                <div className="flex gap-2 items-center flex-wrap">
                  <label>
                    <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={importFile} disabled={importing} data-testid="campaign-import-input" />
                    <span className={`inline-flex items-center gap-2 px-3 py-2 border border-border text-xs cursor-pointer hover:bg-secondary ${importing ? "opacity-50 pointer-events-none" : ""}`}>
                      <Users className="w-3 h-3" />{importing ? "Import..." : "Importer CSV / Excel"}
                    </span>
                  </label>
                  <Button
                    size="sm"
                    className="cta-primary rounded-none"
                    onClick={launchSend}
                    disabled={sending || selected.status === "sending" || (selected.pending || 0) === 0}
                    data-testid="campaign-send-btn"
                  >
                    <Send className="w-3 h-3 mr-2" />
                    {selected.status === "sending" ? "Envoi en cours..." : `Lancer l'envoi (${selected.pending || 0})`}
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => del(selected.id)} title="Supprimer"><Trash2 className="w-4 h-4" /></Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
                <div className="border border-border p-2 text-center">
                  <div className="text-lg font-black">{selected.total || 0}</div>
                  <div className="text-[10px] uppercase text-muted-foreground">Contacts</div>
                </div>
                <div className="border border-border p-2 text-center">
                  <div className="text-lg font-black text-accent">{selected.sent || 0}</div>
                  <div className="text-[10px] uppercase text-muted-foreground">Envoyés</div>
                </div>
                <div className="border border-border p-2 text-center">
                  <div className="text-lg font-black text-red-500">{selected.failed || 0}</div>
                  <div className="text-[10px] uppercase text-muted-foreground">Échecs</div>
                </div>
                <div className="border border-border p-2 text-center">
                  <div className="text-lg font-black text-green-600">{selected.replied || 0}</div>
                  <div className="text-[10px] uppercase text-muted-foreground">Réponses</div>
                </div>
              </div>

              <div className="flex flex-wrap items-end gap-2 mb-4 border border-border p-3">
                <div className="flex-1 min-w-[160px]">
                  <Label className="text-xs">Email</Label>
                  <Input type="email" value={leadForm.email} onChange={e => setLeadForm({ ...leadForm, email: e.target.value })} className="h-8" data-testid="campaign-lead-email-input" />
                </div>
                <div className="flex-1 min-w-[120px]">
                  <Label className="text-xs">Nom</Label>
                  <Input value={leadForm.name} onChange={e => setLeadForm({ ...leadForm, name: e.target.value })} className="h-8" />
                </div>
                <div className="flex-1 min-w-[140px]">
                  <Label className="text-xs">Nom association / structure</Label>
                  <Input value={leadForm.association} onChange={e => setLeadForm({ ...leadForm, association: e.target.value, name: e.target.value })} className="h-8" />
                </div>
                <div className="flex-1 min-w-[100px]">
                  <Label className="text-xs">Ville</Label>
                  <Input value={leadForm.city} onChange={e => setLeadForm({ ...leadForm, city: e.target.value })} className="h-8" />
                </div>
                <div className="flex-1 min-w-[110px]">
                  <Label className="text-xs">Téléphone</Label>
                  <Input value={leadForm.phone} onChange={e => setLeadForm({ ...leadForm, phone: e.target.value })} className="h-8" />
                </div>
                <Button size="sm" className="cta-primary rounded-none h-8" onClick={addLead} disabled={addingLead || !leadForm.email} data-testid="campaign-add-lead-btn">
                  <Plus className="w-3 h-3 mr-1" />Ajouter
                </Button>
              </div>

              <div className="space-y-2 md:hidden max-h-[420px] overflow-y-auto">
                {leads.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground text-xs border border-border">Aucun contact — importez un fichier ou ajoutez-en un manuellement ci-dessus</div>
                ) : leads.map(l => (
                  <div key={l.id} className="border border-border p-3" data-testid={`campaign-lead-mobile-${l.id}`}>
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{l.association || l.name || l.email}</div>
                        <div className="text-xs text-muted-foreground truncate">{l.email}</div>
                      </div>
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => delLead(l.id)} title="Retirer"><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-muted-foreground">
                      {l.type_structure && <span>{l.type_structure}</span>}
                      {l.city && <span>· {l.city}</span>}
                      {l.phone && <span>· {l.phone}</span>}
                    </div>
                    <div className="mt-2">
                      {l.replied ? (
                        <span className="text-[10px] uppercase text-green-600 font-semibold">Répondu</span>
                      ) : l.status === "sent" ? (
                        <span className="text-[10px] uppercase text-accent">Envoyé</span>
                      ) : l.status === "failed" ? (
                        <span className="text-[10px] uppercase text-red-500">Échec</span>
                      ) : (
                        <span className="text-[10px] uppercase text-muted-foreground">En attente</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <div className="border border-border overflow-y-auto max-h-[360px] hidden md:block">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-secondary">
                    <tr>
                      <th className="text-left p-2">Email</th>
                      <th className="text-left p-2">Association / Structure</th>
                      <th className="text-left p-2">Type</th>
                      <th className="text-left p-2">Ville</th>
                      <th className="text-left p-2">Téléphone</th>
                      <th className="text-left p-2">Statut</th>
                      <th className="text-left p-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.length === 0 ? (
                      <tr><td colSpan={7} className="p-4 text-center text-muted-foreground text-xs">Aucun contact — importez un fichier ou ajoutez-en un manuellement ci-dessus</td></tr>
                    ) : leads.map(l => (
                      <tr key={l.id} className="border-t border-border" data-testid={`campaign-lead-${l.id}`}>
                        <td className="p-2 truncate max-w-[180px]">{l.email}</td>
                        <td className="p-2 truncate max-w-[160px]">{l.association || l.name}</td>
                        <td className="p-2 truncate max-w-[100px]">{l.type_structure}</td>
                        <td className="p-2 truncate max-w-[100px]">{l.city}</td>
                        <td className="p-2 truncate max-w-[110px]">{l.phone}</td>
                        <td className="p-2">
                          {l.replied ? (
                            <span className="text-[10px] uppercase text-green-600 font-semibold">Répondu</span>
                          ) : l.status === "sent" ? (
                            <span className="text-[10px] uppercase text-accent">Envoyé</span>
                          ) : l.status === "failed" ? (
                            <span className="text-[10px] uppercase text-red-500">Échec</span>
                          ) : (
                            <span className="text-[10px] uppercase text-muted-foreground">En attente</span>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => delLead(l.id)} title="Retirer">
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nouvelle campagne</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Aucun code HTML à écrire : la mise en page (logo, bannière, atouts, témoignage, pied de page) reprend automatiquement celle de la campagne « Faites bouger votre quartier ». Il te suffit de remplir le texte ci-dessous.</p>
            <div><Label>Nom (interne)</Label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Associations - rentrée 2026" /></div>
            <Button type="button" variant="outline" size="sm" className="rounded-none" onClick={useFlyerTemplate} data-testid="campaign-use-flyer-template-btn">
              Reprendre le texte du flyer associations
            </Button>
            <div><Label>Objet de l'email</Label><Input value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="Ex: KAMISTREET — Faites bouger votre quartier, {{association}}" data-testid="campaign-subject-input" /></div>
            <div><Label>Titre principal (gros texte, sur fond noir)</Label><Textarea rows={2} value={form.headline} onChange={e => setForm({ ...form, headline: e.target.value })} data-testid="campaign-headline-input" /></div>
            <div>
              <Label>Message (texte brut — une ligne vide = un nouveau paragraphe. Variables {"{{name}}"} et {"{{association}}"} disponibles)</Label>
              <Textarea rows={10} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Bonjour {{name}}, ..." data-testid="campaign-message-input" />
            </div>
            <Button onClick={create} disabled={!form.name || !form.subject || !form.message} className="cta-primary rounded-none w-full">
              Créer la campagne
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const BACKLINK_STATUS_LABELS = {
  a_contacter: "À contacter",
  a_verifier: "À vérifier",
  contacte: "Contacté",
};
const BACKLINK_PRIORITY_COLORS = {
  Haute: "text-red-500",
  Moyenne: "text-accent",
  Basse: "text-muted-foreground",
};
const REQUEST_STATUS_LABELS = {
  sent: "Envoyée",
  failed: "Échec",
  accepted: "Acceptée",
  rejected: "Refusée",
  negotiating: "En négociation",
};

function MarketingPanel({ authAxios }) {
  const [view, setView] = useState("prospects");
  const [prospects, setProspects] = useState([]);
  const [requests, setRequests] = useState([]);
  const [importing, setImporting] = useState(false);
  const [requestDialog, setRequestDialog] = useState(null);
  const emptyReqForm = { email: "", keywords: "", price: 150, currency: "EUR", target_url: "https://kamistreet.fr/shop" };
  const [reqForm, setReqForm] = useState(emptyReqForm);
  const [sendingReq, setSendingReq] = useState(false);
  const [findingId, setFindingId] = useState(null);
  const [findingAll, setFindingAll] = useState(false);

  const loadProspects = useCallback(() => {
    authAxios.get("/admin/backlinks").then(r => setProspects(r.data)).catch(() => {});
  }, [authAxios]);
  const loadRequests = useCallback(() => {
    authAxios.get("/admin/backlinks/requests").then(r => setRequests(r.data)).catch(() => {});
  }, [authAxios]);

  useEffect(() => { loadProspects(); loadRequests(); }, [loadProspects, loadRequests]);

  const doRefresh = async () => {
    setImporting(true);
    try {
      const { data } = await authAxios.post("/admin/backlinks/import");
      toast.success(`${data.imported} nouveau(x), ${data.updated} mis à jour`);
      loadProspects();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur d'actualisation");
    } finally { setImporting(false); }
  };

  const doImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const { data } = await authAxios.post("/admin/backlinks/import", fd, { headers: { "Content-Type": "multipart/form-data" } });
      toast.success(`${data.imported} nouveau(x), ${data.updated} mis à jour`);
      loadProspects();
    } catch (e2) {
      toast.error(e2?.response?.data?.detail || "Erreur d'import");
    } finally { setImporting(false); e.target.value = ""; }
  };

  const updateProspect = async (p, patch) => {
    setProspects(prev => prev.map(x => x.id === p.id ? { ...x, ...patch } : x));
    try { await authAxios.put(`/admin/backlinks/${p.id}`, patch); } catch { toast.error("Erreur de mise à jour"); }
  };

  const findEmail = async (p) => {
    setFindingId(p.id);
    try {
      const { data } = await authAxios.post(`/admin/backlinks/${p.id}/find-email`);
      if (data.candidates?.length) {
        setProspects(prev => prev.map(x => x.id === p.id ? { ...x, email: data.candidates[0] } : x));
        toast.success(data.candidates.length > 1 ? `Email trouvé (+${data.candidates.length - 1} autre(s) possible(s))` : "Email trouvé");
      } else {
        toast.error("Aucun email trouvé sur ce site");
      }
    } catch {
      toast.error("Erreur de recherche");
    } finally { setFindingId(null); }
  };

  const delProspect = async (p) => {
    if (!confirm(`Supprimer ${p.domain} de la liste de prospects ?`)) return;
    setProspects(prev => prev.filter(x => x.id !== p.id));
    try { await authAxios.delete(`/admin/backlinks/${p.id}`); toast.success("Supprimé"); } catch { toast.error("Erreur de suppression"); loadProspects(); }
  };

  const findAllEmails = async () => {
    setFindingAll(true);
    try {
      const { data } = await authAxios.post("/admin/backlinks/find-emails");
      toast.success(`${data.found} email(s) trouvé(s) sur ${data.checked} vérifié(s)`);
      loadProspects();
    } catch {
      toast.error("Erreur de recherche");
    } finally { setFindingAll(false); }
  };

  const openRequestDialog = (p) => {
    setRequestDialog(p);
    setReqForm({ ...emptyReqForm, email: p.email || "" });
  };

  const sendRequest = async () => {
    if (!requestDialog || !reqForm.email) return;
    setSendingReq(true);
    try {
      const keywords = reqForm.keywords.split(",").map(k => k.trim()).filter(Boolean);
      await authAxios.post(`/admin/backlinks/${requestDialog.id}/request`, {
        email: reqForm.email,
        keywords,
        price: Number(reqForm.price) || 0,
        currency: reqForm.currency,
        target_url: reqForm.target_url,
      });
      toast.success("Demande envoyée");
      setRequestDialog(null);
      loadProspects(); loadRequests();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur d'envoi");
    } finally { setSendingReq(false); }
  };

  const updateRequestStatus = async (r, status) => {
    setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status } : x));
    try { await authAxios.put(`/admin/backlinks/requests/${r.id}/status`, { status }); } catch { toast.error("Erreur"); }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-4 flex-wrap gap-3">
        <h2 className="display text-xl font-bold">Netlinking (achat de backlinks)</h2>
        <div className="flex gap-2">
          <Button size="sm" variant={view === "prospects" ? "default" : "outline"} className={`rounded-none ${view === "prospects" ? "cta-primary" : ""}`} onClick={() => setView("prospects")}>
            Prospects ({prospects.length})
          </Button>
          <Button size="sm" variant={view === "requests" ? "default" : "outline"} className={`rounded-none ${view === "requests" ? "cta-primary" : ""}`} onClick={() => setView("requests")}>
            Demandes envoyées ({requests.length})
          </Button>
          {view === "prospects" && (
            <>
              <label>
                <input type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={doImportFile} disabled={importing} data-testid="backlinks-import-input" />
                <span className={`inline-flex items-center gap-2 px-3 py-2 border border-border text-xs cursor-pointer hover:bg-secondary ${importing ? "opacity-50 pointer-events-none" : ""}`}>
                  <Users className="w-3 h-3" />Importer un fichier
                </span>
              </label>
              <Button size="sm" variant="outline" className="rounded-none" onClick={doRefresh} disabled={importing} title="Recharge le fichier par défaut (fatbike_backlink.xlsx) pour mettre à jour les métriques" data-testid="backlinks-refresh-btn">
                <RefreshCw className={`w-3 h-3 mr-2 ${importing ? "animate-spin" : ""}`} />
                {importing ? "..." : "Actualiser"}
              </Button>
              <Button size="sm" variant="outline" className="rounded-none" onClick={findAllEmails} disabled={findingAll} title="Cherche automatiquement l'email de contact des prospects qui n'en ont pas" data-testid="backlinks-find-all-btn">
                {findingAll ? "Recherche..." : "Rechercher les emails manquants"}
              </Button>
            </>
          )}
        </div>
      </div>

      {view === "prospects" ? (
        <div className="border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary">
              <tr>
                <th className="text-left p-2">Priorité</th>
                <th className="text-left p-2">Domaine</th>
                <th className="text-left p-2">Type</th>
                <th className="text-left p-2">Backlinks</th>
                <th className="text-left p-2">Trafic</th>
                <th className="text-left p-2">Email contact</th>
                <th className="text-left p-2">Statut</th>
                <th className="text-left p-2"></th>
              </tr>
            </thead>
            <tbody>
              {prospects.length === 0 ? (
                <tr><td colSpan={8} className="p-6 text-center text-muted-foreground text-xs">Aucun prospect — importe un fichier ou clique sur "Actualiser" pour charger la liste par défaut</td></tr>
              ) : prospects.map(p => (
                <tr key={p.id} className="border-t border-border" data-testid={`backlink-item-${p.id}`}>
                  <td className={`p-2 font-semibold ${BACKLINK_PRIORITY_COLORS[p.priority] || ""}`}>{p.priority}</td>
                  <td className="p-2">
                    <a href={p.page_url} target="_blank" rel="noreferrer" className="hover:text-accent truncate block max-w-[160px]">{p.domain}</a>
                  </td>
                  <td className="p-2 truncate max-w-[140px]">{p.site_type}</td>
                  <td className="p-2">{p.backlinks}</td>
                  <td className="p-2">{p.traffic}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <Input
                        type="email"
                        value={p.email || ""}
                        onChange={e => setProspects(prev => prev.map(x => x.id === p.id ? { ...x, email: e.target.value } : x))}
                        onBlur={e => updateProspect(p, { email: e.target.value })}
                        className="h-7 w-36 text-xs"
                        placeholder="contact@..."
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0"
                        onClick={() => findEmail(p)}
                        disabled={findingId === p.id}
                        title="Rechercher l'email sur le site"
                        data-testid={`backlink-find-email-btn-${p.id}`}
                      >
                        <RefreshCw className={`w-3 h-3 ${findingId === p.id ? "animate-spin" : ""}`} />
                      </Button>
                    </div>
                  </td>
                  <td className="p-2 text-xs uppercase">{BACKLINK_STATUS_LABELS[p.status] || p.status}</td>
                  <td className="p-2">
                    <div className="flex items-center gap-1">
                      <Button size="sm" className="cta-primary rounded-none h-7 text-xs" onClick={() => openRequestDialog(p)} data-testid={`backlink-request-btn-${p.id}`}>
                        <Send className="w-3 h-3 mr-1" />Demande
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => delProspect(p)} title="Supprimer" data-testid={`backlink-delete-btn-${p.id}`}>
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary">
              <tr>
                <th className="text-left p-2">Domaine</th>
                <th className="text-left p-2">Email</th>
                <th className="text-left p-2">Mots-clés</th>
                <th className="text-left p-2">Prix proposé</th>
                <th className="text-left p-2">Date</th>
                <th className="text-left p-2">Statut</th>
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 ? (
                <tr><td colSpan={6} className="p-6 text-center text-muted-foreground text-xs">Aucune demande envoyée</td></tr>
              ) : requests.map(r => (
                <tr key={r.id} className="border-t border-border" data-testid={`backlink-request-${r.id}`}>
                  <td className="p-2 font-semibold">{r.domain}</td>
                  <td className="p-2 truncate max-w-[160px]">{r.to_email}</td>
                  <td className="p-2 truncate max-w-[160px]">{(r.keywords || []).join(", ")}</td>
                  <td className="p-2">{r.price} {r.currency}</td>
                  <td className="p-2 text-xs text-muted-foreground">{r.created_at ? new Date(r.created_at).toLocaleDateString("fr-FR") : ""}</td>
                  <td className="p-2">
                    {r.replied && <span className="text-[10px] uppercase text-green-600 font-semibold mr-2">Répondu</span>}
                    <select
                      value={r.status}
                      onChange={e => updateRequestStatus(r, e.target.value)}
                      className="text-xs border border-border bg-background rounded-none px-1 py-1"
                    >
                      {Object.entries(REQUEST_STATUS_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!requestDialog} onOpenChange={(v) => !v && setRequestDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Demande de backlink — {requestDialog?.domain}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Email de contact</Label><Input type="email" value={reqForm.email} onChange={e => setReqForm({ ...reqForm, email: e.target.value })} data-testid="backlink-request-email-input" /></div>
            <div>
              <Label>Mots-clés / ancrages proposés (séparés par des virgules)</Label>
              <Input value={reqForm.keywords} onChange={e => setReqForm({ ...reqForm, keywords: e.target.value })} placeholder="fatbike électrique, vélo cargo électrique" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Prix proposé</Label><Input type="number" value={reqForm.price} onChange={e => setReqForm({ ...reqForm, price: e.target.value })} /></div>
              <div><Label>Devise</Label><Input value={reqForm.currency} onChange={e => setReqForm({ ...reqForm, currency: e.target.value })} /></div>
            </div>
            <div><Label>Lien à insérer</Label><Input value={reqForm.target_url} onChange={e => setReqForm({ ...reqForm, target_url: e.target.value })} /></div>
            <Button onClick={sendRequest} disabled={sendingReq || !reqForm.email} className="cta-primary rounded-none w-full" data-testid="backlink-request-send-btn">
              {sendingReq ? "Envoi..." : "Envoyer la demande"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const CDISCOUNT_MARKUP = 1.20;
const CDISCOUNT_DELIVERY_CODES = [
  { code: "THD", label: "THD — Livraison suivie à domicile" },
  { code: "EHD", label: "EHD — Livraison express à domicile" },
  { code: "SHD", label: "SHD — Livraison à domicile avec signature" },
  { code: "FDHD", label: "FDHD — Livraison à domicile date fixe" },
  { code: "SVP", label: "SVP — Retrait en magasin (Vendor Pickup)" },
  { code: "IVP", label: "IVP — Retrait immédiat en magasin" },
  { code: "PPMR", label: "PPMR — Point relais Mondial Relay" },
  { code: "PPLP", label: "PPLP — Point relais La Poste" },
];

function CdiscountPanel({ products, authAxios, reloadProducts }) {
  const [categoryMap, setCategoryMap] = useState([]);
  const [deliveryMap, setDeliveryMap] = useState([]);
  const [exports, setExports] = useState([]);
  const [selected, setSelected] = useState({});
  const [categoryPick, setCategoryPick] = useState("");
  const [newMap, setNewMap] = useState({ category: "", cdiscount_code: "" });
  const [codeSearch, setCodeSearch] = useState("");
  const [codeResults, setCodeResults] = useState([]);
  const [codeSearching, setCodeSearching] = useState(false);
  const [newDelivery, setNewDelivery] = useState({ category: "", code: "SVP", cost: 0, additional_cost: 0 });
  const [pushing, setPushing] = useState(false);
  const [lastResults, setLastResults] = useState(null);

  const load = useCallback(() => {
    authAxios.get("/admin/cdiscount/category-map").then(r => setCategoryMap(r.data)).catch(() => {});
    authAxios.get("/admin/cdiscount/delivery-map").then(r => setDeliveryMap(r.data)).catch(() => {});
    authAxios.get("/admin/cdiscount/exports").then(r => setExports(r.data)).catch(() => {});
  }, [authAxios]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (codeSearch.trim().length < 2) { setCodeResults([]); return; }
    setCodeSearching(true);
    const t = setTimeout(() => {
      authAxios.get("/admin/cdiscount/categories/search", { params: { q: codeSearch.trim() } })
        .then(r => setCodeResults(r.data))
        .catch(() => setCodeResults([]))
        .finally(() => setCodeSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [codeSearch, authAxios]);

  const [gs1OnlyFilter, setGs1OnlyFilter] = useState(true);
  const visibleProducts = gs1OnlyFilter ? products.filter(p => p.gs1_declared) : products;

  const allCategories = [...new Set(visibleProducts.flatMap(p => p.categories || []))].sort();
  const mappedCategories = new Set(categoryMap.map(m => m.category));
  const exportByProduct = Object.fromEntries(exports.map(e => [e.product_id, e]));

  const selectedIds = Object.entries(selected).filter(([, v]) => v).map(([k]) => k);

  const toggle = (id) => setSelected(s => ({ ...s, [id]: !s[id] }));
  const selectByCategory = () => {
    if (!categoryPick) return;
    const ids = visibleProducts.filter(p => (p.categories || []).includes(categoryPick)).map(p => p.id);
    setSelected(s => {
      const next = { ...s };
      ids.forEach(id => { next[id] = true; });
      return next;
    });
  };
  const clearSelection = () => setSelected({});

  const saveMapping = async () => {
    if (!newMap.category || !newMap.cdiscount_code) return;
    try {
      await authAxios.post("/admin/cdiscount/category-map", newMap);
      toast.success("Mapping enregistré");
      setNewMap({ category: "", cdiscount_code: "" });
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur");
    }
  };
  const deleteMapping = async (category) => {
    await authAxios.delete(`/admin/cdiscount/category-map/${encodeURIComponent(category)}`);
    load();
  };

  const saveDelivery = async () => {
    if (!newDelivery.category || !newDelivery.code) return;
    try {
      await authAxios.post("/admin/cdiscount/delivery-map", {
        ...newDelivery,
        cost: parseFloat(newDelivery.cost) || 0,
        additional_cost: parseFloat(newDelivery.additional_cost) || 0,
      });
      toast.success("Mode de livraison enregistré");
      setNewDelivery({ category: "", code: "SVP", cost: 0, additional_cost: 0 });
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur");
    }
  };
  const deleteDelivery = async (category) => {
    await authAxios.delete(`/admin/cdiscount/delivery-map/${encodeURIComponent(category)}`);
    load();
  };

  const [gs1CategoryMap, setGs1CategoryMap] = useState([]);
  const [newGs1Map, setNewGs1Map] = useState({ category: "", gs1_code: "" });
  const loadGs1Map = useCallback(() => {
    authAxios.get("/admin/gs1/category-map").then(r => setGs1CategoryMap(r.data)).catch(() => {});
  }, [authAxios]);
  useEffect(() => { loadGs1Map(); }, [loadGs1Map]);
  const saveGs1Map = async () => {
    if (!newGs1Map.category || !newGs1Map.gs1_code) return;
    try {
      await authAxios.post("/admin/gs1/category-map", newGs1Map);
      toast.success("Mapping GS1 enregistré");
      setNewGs1Map({ category: "", gs1_code: "" });
      loadGs1Map();
    } catch (e) { toast.error(e?.response?.data?.detail || "Erreur"); }
  };
  const deleteGs1Map = async (category) => {
    await authAxios.delete(`/admin/gs1/category-map/${encodeURIComponent(category)}`);
    loadGs1Map();
  };

  const [exportingCsv, setExportingCsv] = useState(false);
  const doExportGs1Csv = async () => {
    setExportingCsv(true);
    try {
      const res = await authAxios.get("/admin/gs1/export-xlsx", { responseType: "blob" });
      const exported = parseInt(res.headers["x-exported-count"] || "0", 10);
      const skipped = parseInt(res.headers["x-skipped-unmapped-count"] || "0", 10);
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "kami-street-import-gs1.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      if (skipped > 0) {
        toast.warning(`${exported} produit(s) exporté(s), ${skipped} ignoré(s) car leur catégorie n'a pas de code GS1 mappé`);
      } else {
        toast.success(`${exported} produit(s) exporté(s) vers le modèle GS1`);
      }
      reloadProducts?.();
    } catch (e) {
      toast.error("Erreur lors de l'export GS1");
    } finally { setExportingCsv(false); }
  };

  const [generatingGtin, setGeneratingGtin] = useState(false);
  const doGenerateGtins = async () => {
    const missing = selectedIds.filter(id => !products.find(p => p.id === id)?.gtin);
    if (missing.length === 0) { toast.info("Tous les produits sélectionnés ont déjà un GTIN"); return; }
    setGeneratingGtin(true);
    try {
      const { data } = await authAxios.post("/admin/gs1/generate-gtin-bulk", { product_ids: missing });
      const okCount = data.results.filter(r => r.ok).length;
      toast.success(`${okCount}/${missing.length} GTIN générés`);
      reloadProducts?.();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur de génération GTIN");
    } finally { setGeneratingGtin(false); }
  };

  const doPush = async () => {
    if (selectedIds.length === 0) return;
    const alreadyListed = selectedIds.filter(id => exportByProduct[id]?.status === "already_listed");
    if (alreadyListed.length > 0) {
      const names = alreadyListed.map(id => products.find(p => p.id === id)?.name || id).join(", ");
      if (!confirm(`${names} — déjà publié manuellement sur Cdiscount avec une référence vendeur inconnue. Renvoyer risque de créer une offre en double plutôt que de la mettre à jour. Continuer quand même ?`)) return;
    }
    setPushing(true);
    setLastResults(null);
    try {
      const { data } = await authAxios.post("/admin/cdiscount/push", { product_ids: selectedIds });
      setLastResults(data.results);
      const okCount = data.results.filter(r => r.ok).length;
      if (okCount > 0) toast.success(`${okCount}/${data.results.length} produit(s) envoyé(s) vers Cdiscount`);
      if (okCount < data.results.length) toast.error(`${data.results.length - okCount} échec(s), voir le détail ci-dessous`);
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur lors de l'envoi vers Cdiscount");
    } finally { setPushing(false); }
  };

  const [checkingStatus, setCheckingStatus] = useState(false);
  const doCheckStatus = async () => {
    setCheckingStatus(true);
    try {
      const { data } = await authAxios.post("/admin/cdiscount/check-status");
      const integrated = data.results.filter(r => r.status === "Integrated").length;
      const refused = data.results.filter(r => r.status === "Refused").length;
      toast.success(`${data.checked} vérifiés — ${integrated} intégrés, ${refused} refusés`);
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Erreur lors de la vérification du statut");
    } finally { setCheckingStatus(false); }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="display text-xl font-bold mb-2">Mapping catégories → Cdiscount</h2>
        <p className="text-xs text-muted-foreground mb-4">
          Chaque catégorie envoyée sur Cdiscount doit correspondre à un code catégorie Cdiscount (niveau 3, 6 caractères).
          Trouvez ces codes via l'API <code>GET /categories</code> du <a className="underline" href="https://developer.octopia-io.net/api-reference/product-management/" target="_blank" rel="noreferrer">guide Octopia</a>.
        </p>
        <div className="border border-border overflow-x-auto mb-3">
          <table className="w-full text-sm">
            <thead className="bg-secondary"><tr><th className="text-left p-3">Catégorie (site)</th><th className="text-left p-3">Code Cdiscount</th><th></th></tr></thead>
            <tbody>
              {categoryMap.map(m => (
                <tr key={m.category} className="border-t border-border">
                  <td className="p-3">{m.category}</td>
                  <td className="p-3 font-mono">{m.cdiscount_code}</td>
                  <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => deleteMapping(m.category)}><Trash2 className="w-4 h-4" /></Button></td>
                </tr>
              ))}
              {categoryMap.length === 0 && (
                <tr><td colSpan={3} className="p-3 text-muted-foreground text-center">Aucun mapping — les produits de catégories non mappées ne peuvent pas être exportés.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <div>
            <Label className="text-xs">Catégorie du site</Label>
            <Select value={newMap.category} onValueChange={v => setNewMap({ ...newMap, category: v })}>
              <SelectTrigger className="w-56 h-9 rounded-none text-xs"><SelectValue placeholder="Choisir..." /></SelectTrigger>
              <SelectContent>
                {allCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="relative">
            <Label className="text-xs">Rechercher une catégorie Cdiscount</Label>
            <Input
              className="w-72 h-9 rounded-none text-xs"
              value={newMap.cdiscount_code ? `${newMap.cdiscount_code} — ${codeSearch}` : codeSearch}
              onChange={e => { setCodeSearch(e.target.value); setNewMap({ ...newMap, cdiscount_code: "" }); }}
              placeholder="Ex: velo electrique, trottinette..."
            />
            {codeSearch.trim().length >= 2 && !newMap.cdiscount_code && (
              <div className="absolute z-10 top-full left-0 w-96 max-h-64 overflow-y-auto border border-border bg-background shadow-lg">
                {codeSearching && <div className="p-2 text-xs text-muted-foreground">Recherche...</div>}
                {!codeSearching && codeResults.length === 0 && <div className="p-2 text-xs text-muted-foreground">Aucun résultat</div>}
                {codeResults.map(c => (
                  <button
                    type="button"
                    key={c.categoryReference}
                    className="block w-full text-left p-2 text-xs hover:bg-secondary border-b border-border"
                    onClick={() => { setNewMap({ ...newMap, cdiscount_code: c.categoryReference }); setCodeSearch(c.label); setCodeResults([]); }}
                  >
                    <span className="font-mono">{c.categoryReference}</span> — {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Button
            size="sm"
            className="cta-primary rounded-none"
            disabled={!newMap.category || !newMap.cdiscount_code}
            onClick={async () => { await saveMapping(); setCodeSearch(""); }}
          >
            Ajouter / mettre à jour
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Octopia ne propose pas de recherche texte native : cette liste vient d'un cache local de ~8000 catégories.
          <Button size="sm" variant="link" className="px-1 h-auto text-xs" onClick={async () => {
            try { const { data } = await authAxios.post("/admin/cdiscount/categories/refresh"); toast.success(`${data.count} catégories rechargées`); } catch (e) { toast.error("Erreur de rechargement"); }
          }}>Recharger la liste depuis Cdiscount</Button>
        </p>
      </div>

      <div>
        <h2 className="display text-xl font-bold mb-2">Mode de livraison par catégorie</h2>
        <p className="text-xs text-muted-foreground mb-4">
          Par défaut, tous les produits partent en livraison à domicile suivie (THD, 0€). Pour les catégories qui doivent être
          retirées en magasin (ex : Fatbike), associez-leur un mode de retrait — le client ne verra plus l'option livraison à domicile sur Cdiscount pour ces produits.
        </p>
        <div className="border border-border overflow-x-auto mb-3">
          <table className="w-full text-sm">
            <thead className="bg-secondary"><tr>
              <th className="text-left p-3">Catégorie</th><th className="text-left p-3">Mode</th>
              <th className="text-left p-3">Coût 1ère unité</th><th className="text-left p-3">Coût unité suppl.</th><th></th>
            </tr></thead>
            <tbody>
              {deliveryMap.map(d => (
                <tr key={d.category} className="border-t border-border">
                  <td className="p-3">{d.category}</td>
                  <td className="p-3 font-mono text-xs">{d.code}</td>
                  <td className="p-3">{Number(d.cost).toFixed(2)} €</td>
                  <td className="p-3">{Number(d.additional_cost).toFixed(2)} €</td>
                  <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => deleteDelivery(d.category)}><Trash2 className="w-4 h-4" /></Button></td>
                </tr>
              ))}
              {deliveryMap.length === 0 && (
                <tr><td colSpan={5} className="p-3 text-muted-foreground text-center">Aucune catégorie en retrait/livraison spécifique — tout part en THD par défaut.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <div>
            <Label className="text-xs">Catégorie du site</Label>
            <Select value={newDelivery.category} onValueChange={v => setNewDelivery({ ...newDelivery, category: v })}>
              <SelectTrigger className="w-56 h-9 rounded-none text-xs"><SelectValue placeholder="Choisir..." /></SelectTrigger>
              <SelectContent>
                {allCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Mode de livraison</Label>
            <Select value={newDelivery.code} onValueChange={v => setNewDelivery({ ...newDelivery, code: v })}>
              <SelectTrigger className="w-64 h-9 rounded-none text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {CDISCOUNT_DELIVERY_CODES.map(d => <SelectItem key={d.code} value={d.code}>{d.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Coût 1ère unité (€)</Label>
            <Input type="number" step="0.01" className="w-28 h-9 rounded-none text-xs" value={newDelivery.cost} onChange={e => setNewDelivery({ ...newDelivery, cost: e.target.value })} />
          </div>
          <div>
            <Label className="text-xs">Coût unité suppl. (€)</Label>
            <Input type="number" step="0.01" className="w-28 h-9 rounded-none text-xs" value={newDelivery.additional_cost} onChange={e => setNewDelivery({ ...newDelivery, additional_cost: e.target.value })} />
          </div>
          <Button size="sm" className="cta-primary rounded-none" onClick={saveDelivery}>Ajouter / mettre à jour</Button>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
          <h2 className="display text-xl font-bold mb-0">Export GTIN pour GS1</h2>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          Génère un GTIN pour chaque produit qui n'en a pas encore (hors accessoires revendus issus du scrape iMooving,
          repérés par leur SKU <code>IMV-*</code>), puis télécharge le modèle officiel GS1 (xlsx) rempli, prêt à importer tel quel
          dans votre espace membre GS1 (myGS1 / CodeOnline) pour les déclarer — l'API GS1 publique ne permet pas de le faire automatiquement.
        </p>

        <div className="border border-border overflow-x-auto mb-3">
          <table className="w-full text-sm">
            <thead className="bg-secondary"><tr><th className="text-left p-3">Catégorie (site)</th><th className="text-left p-3">Code catégorie GS1 (CodeOnline)</th><th></th></tr></thead>
            <tbody>
              {gs1CategoryMap.map(m => (
                <tr key={m.category} className="border-t border-border">
                  <td className="p-3">{m.category}</td>
                  <td className="p-3 font-mono">{m.gs1_code}</td>
                  <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => deleteGs1Map(m.category)}><Trash2 className="w-4 h-4" /></Button></td>
                </tr>
              ))}
              {gs1CategoryMap.length === 0 && (
                <tr><td colSpan={3} className="p-3 text-muted-foreground text-center">
                  Aucun mapping — la colonne "Code de la catégorie du produit" restera vide dans l'export (facultatif dans le modèle, mais recommandé).
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground mb-2">
          Les codes catégorie GS1 sont différents de ceux de Cdiscount. Trouvez-les sur{" "}
          <a className="underline" href="https://codeonline-gtin.gs1.fr/dashboard/product/categories" target="_blank" rel="noreferrer">
            codeonline-gtin.gs1.fr
          </a> (espace membre, connexion requise) puis reportez-les ici.
        </p>
        <div className="flex flex-wrap gap-2 items-end mb-8">
          <div>
            <Label className="text-xs">Catégorie du site</Label>
            <Select value={newGs1Map.category} onValueChange={v => setNewGs1Map({ ...newGs1Map, category: v })}>
              <SelectTrigger className="w-56 h-9 rounded-none text-xs"><SelectValue placeholder="Choisir..." /></SelectTrigger>
              <SelectContent>
                {allCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">Code catégorie GS1</Label>
            <Input className="w-40 h-9 rounded-none text-xs" value={newGs1Map.gs1_code} onChange={e => setNewGs1Map({ ...newGs1Map, gs1_code: e.target.value })} placeholder="Ex: 10003242" />
          </div>
          <Button size="sm" className="cta-primary rounded-none" onClick={saveGs1Map}>Ajouter / mettre à jour</Button>
        </div>

        <div>
          <Button onClick={doExportGs1Csv} disabled={exportingCsv} variant="outline" className="rounded-none" data-testid="gs1-export-csv-btn">
            {exportingCsv ? "Génération..." : "Générer les GTIN manquants et exporter le modèle GS1 (xlsx)"}
          </Button>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-3">
          <h2 className="display text-xl font-bold">Sélection des produits à envoyer ({visibleProducts.length} affiché{visibleProducts.length > 1 ? "s" : ""}, {selectedIds.length} sélectionné{selectedIds.length > 1 ? "s" : ""})</h2>
          <div className="flex flex-wrap gap-2 items-center">
            <label className="flex items-center gap-2 text-xs mr-2">
              <input type="checkbox" checked={gs1OnlyFilter} onChange={e => setGs1OnlyFilter(e.target.checked)} />
              Uniquement les produits déclarés GS1
            </label>
            <Select value={categoryPick} onValueChange={setCategoryPick}>
              <SelectTrigger className="w-56 h-9 rounded-none text-xs"><SelectValue placeholder="Sélectionner par catégorie" /></SelectTrigger>
              <SelectContent>
                {allCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" className="rounded-none" onClick={selectByCategory}>Ajouter cette catégorie</Button>
            <Button size="sm" variant="ghost" onClick={clearSelection}>Vider la sélection</Button>
          </div>
        </div>

        <div className="border border-border overflow-x-auto max-h-[480px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary sticky top-0"><tr>
              <th className="p-3"></th>
              <th className="text-left p-3">Nom</th>
              <th className="text-left p-3">Catégories</th>
              <th className="text-left p-3">Prix site</th>
              <th className="text-left p-3">Prix Cdiscount (+20%)</th>
              <th className="text-left p-3">GTIN</th>
              <th className="text-left p-3">Dernier envoi</th>
            </tr></thead>
            <tbody>
              {visibleProducts.map(p => {
                const basePrice = p.sale_price || p.price || 0;
                const exp = exportByProduct[p.id];
                const categoryOk = (p.categories || []).some(c => mappedCategories.has(c));
                return (
                  <tr key={p.id} className="border-t border-border">
                    <td className="p-3"><input type="checkbox" checked={!!selected[p.id]} onChange={() => toggle(p.id)} /></td>
                    <td className="p-3">{p.name}</td>
                    <td className="p-3 text-xs text-muted-foreground">{(p.categories || []).join(", ") || "—"}</td>
                    <td className="p-3">{basePrice.toFixed(2)} €</td>
                    <td className="p-3">{(basePrice * CDISCOUNT_MARKUP).toFixed(2)} €</td>
                    <td className="p-3 text-xs">{p.gtin ? <span className="font-mono">{p.gtin}</span> : <span className="text-destructive">manquant</span>}</td>
                    <td className="p-3 text-xs">
                      {exp ? (
                        <>
                          <span className={["error", "refused"].includes(exp.status) ? "text-destructive" : exp.status === "integrated" ? "text-green-600" : "text-amber-600"}>
                            {{
                              submitted: "Envoyé (statut réel non vérifié)",
                              integrated: "Intégré chez Cdiscount",
                              refused: "Refusé par Cdiscount",
                              already_listed: "Déjà publié (manuel)",
                            }[exp.status] || exp.status || "Échec"} · {new Date(exp.pushed_at).toLocaleString("fr-FR")}
                          </span>
                          {exp.cdiscount_errors?.length > 0 && (
                            <div className="text-destructive mt-1">{exp.cdiscount_errors.join(" / ")}</div>
                          )}
                        </>
                      ) : "—"}
                      {!categoryOk && <div className="text-destructive">catégorie non mappée</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={doGenerateGtins} disabled={generatingGtin || selectedIds.length === 0} variant="outline" className="rounded-none" data-testid="cdiscount-generate-gtin-btn">
            {generatingGtin ? "Génération..." : "Générer les GTIN manquants (sélection)"}
          </Button>
          <Button onClick={doPush} disabled={pushing || selectedIds.length === 0} className="cta-primary rounded-none" data-testid="cdiscount-push-btn">
            {pushing ? "Envoi en cours..." : `Envoyer ${selectedIds.length || ""} produit(s) vers Cdiscount`}
          </Button>
          <Button onClick={doCheckStatus} disabled={checkingStatus} variant="outline" className="rounded-none" data-testid="cdiscount-check-status-btn">
            {checkingStatus ? "Vérification..." : "Vérifier le statut réel chez Cdiscount"}
          </Button>
        </div>

        {lastResults && (
          <div className="border border-border mt-4 p-4 space-y-2">
            <h3 className="font-bold text-sm">Résultat du dernier envoi</h3>
            {lastResults.map(r => (
              <div key={r.product_id} className={`text-xs flex items-center gap-2 ${r.ok ? "text-green-600" : "text-destructive"}`}>
                {r.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                <span className="font-medium">{r.name || r.product_id}</span>
                {r.ok ? <span>— envoyé à {r.price_sent} €</span> : <span>— {r.error}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
