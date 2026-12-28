import os
import asyncio
import logging
import re
import html
import smtplib
import imaplib
import ssl
from email import message_from_bytes
from email.header import decode_header, make_header
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication
from email.mime.image import MIMEImage
from email.utils import parsedate_to_datetime, parseaddr
from io import BytesIO
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Any, Dict

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Query, status, UploadFile, File
from fastapi.responses import RedirectResponse, StreamingResponse
from fastapi.security import OAuth2PasswordBearer
from urllib.parse import urlencode
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
import uuid
import time
import bcrypt
import jwt
import httpx
import stripe
import pandas as pd
from slugify import slugify
from pymongo import ReturnDocument
from invoicing import generate_invoice_pdf
import colissimo
from blog_links import corriger_liens

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# Config
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALG = os.environ.get("JWT_ALG", "HS256")
ADMIN_EMAIL = os.environ["ADMIN_EMAIL"]
ADMIN_INITIAL_PASSWORD = os.environ["ADMIN_INITIAL_PASSWORD"]

FRONTEND_URL = os.environ["FRONTEND_URL"]
# The frontend is a static Vercel build: new/edited blog content only reaches the live
# site's HTML (sitemap + prerendered article pages) after a fresh Vercel build runs.
# Set this to a Vercel Deploy Hook URL (Project Settings > Git > Deploy Hooks) so
# publishing an article triggers that rebuild automatically instead of staying
# invisible to crawlers until the next unrelated deploy.
VERCEL_DEPLOY_HOOK_URL = os.environ.get("VERCEL_DEPLOY_HOOK_URL", "")
STRIPE_SECRET_KEY = os.environ.get("STRIPE_SECRET_KEY") or "sk_test_emergent"
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
stripe.api_key = STRIPE_SECRET_KEY

BREVO_API_KEY = os.environ["BREVO_V3_API_KEY"]
BREVO_SENDER_EMAIL = os.environ["BREVO_SENDER_EMAIL"]
BREVO_SENDER_NAME = os.environ["BREVO_SENDER_NAME"]

SMTP_HOST = os.environ.get("MAIL_HOST", "")
SMTP_PORT = int(os.environ.get("MAIL_PORT", "465"))
SMTP_USER = os.environ.get("MAIL_USER", "")
SMTP_PASSWORD = os.environ.get("MAIL_PASSWORD", "")
SMTP_SENDER_NAME = os.environ.get("MAIL_SENDER_NAME", "Kami Street")
IMAP_HOST = os.environ.get("MAIL_IMAP_HOST", "imap.ionos.fr")
IMAP_PORT = int(os.environ.get("MAIL_IMAP_PORT", "993"))

WOO_KEY = os.environ["WOOCOMMERCE_KEY_K"]
WOO_SECRET = os.environ["WOOCOMMERCE_SECRET_K"]
WP_SITE = os.environ["WORDPRESS_SITE_K"]
WP_USER = os.environ["WORDPRESS_USER"]
WP_APP_PWD = os.environ["WORDPRESS_APP_PASSWORD_K"]

WP_BASE = f"https://{WP_SITE}" if not WP_SITE.startswith("http") else WP_SITE

WC_SYNC_INTERVAL_MINUTES = int(os.environ.get("WC_SYNC_INTERVAL_MINUTES", "30"))
# WooCommerce is no longer the source of truth for products/stock/prices (managed from this
# dashboard now) — sync is off by default. Set WOO_SYNC_ENABLED=true to turn it back on.
WOO_SYNC_ENABLED = os.environ.get("WOO_SYNC_ENABLED", "false").strip().lower() == "true"

OLLAMA_API_KEY = os.environ.get("OLLAMA_API_KEY", "")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "gemma3:27b")
OLLAMA_BASE_URL = os.environ.get("OLLAMA_BASE_URL", "https://ollama.com")

QONTO_CLIENT_ID = os.environ.get("QONTO_CLIENT_ID", "")
QONTO_CLIENT_SECRET = os.environ.get("QONTO_CLIENT_SECRET", "")
QONTO_ENV = os.environ.get("QONTO_ENV", "production")  # "production" | "sandbox"
QONTO_STAGING_TOKEN = os.environ.get("QONTO_STAGING_TOKEN", "")
QONTO_REDIRECT_URI = os.environ.get("QONTO_REDIRECT_URI") or f"{FRONTEND_URL}/api/qonto/oauth/callback"
QONTO_OAUTH_BASE = "https://oauth-sandbox.staging.qonto.co" if QONTO_ENV == "sandbox" else "https://oauth.qonto.com"
QONTO_API_BASE = "https://thirdparty.qonto.com"

MOLLIE_API_KEY = os.environ.get("MOLLIE_API_KEY", "")
MOLLIE_MODE = os.environ.get("MOLLIE_MODE", "test")  # "test" | "live"
MOLLIE_API_BASE = "https://api.mollie.com/v2"

ALMA_API_KEY = os.environ.get("ALMA_API_KEY", "").strip()
ALMA_MERCHANT_ID = os.environ.get("ID_ALMA_MERCHANT", "").strip()
ALMA_API_MODE = os.environ.get("ALMA_API_MODE", os.environ.get("ALMA_MODE", "test")).strip().lower()

# Cdiscount marketplace, via the Octopia seller API (https://developer.octopia-io.net).
# No sandbox is offered for this API: these credentials talk to production.
CDISCOUNT_CLIENT_ID = os.environ.get("CDISCOUNT_CLIENT_ID", "").strip()
CDISCOUNT_SECRET = os.environ.get("CDISCOUNT_SECRET", "").strip()
CDISCOUNT_SELLER_ID = os.environ.get("CDISCOUNT_SELLER_ID", "").strip()
CDISCOUNT_SALES_CHANNEL_ID = os.environ.get("CDISCOUNT_SALES_CHANNEL_ID", "CDISFR").strip()
CDISCOUNT_AUTH_URL = "https://auth.octopia-io.net/auth/realms/maas/protocol/openid-connect/token"
CDISCOUNT_API_BASE = "https://api.octopia-io.net/seller/v2"
CDISCOUNT_MARKUP = 1.20  # products are listed on Cdiscount at +20% of our own price
_cdiscount_token_cache = {"token": None, "expires_at": 0.0}

# Public backend base URL (used to build webhook URLs). Falls back to the Qonto redirect's
# host if not set explicitly, since that one is already known to be publicly reachable.
BACKEND_URL = os.environ.get("BACKEND_URL") or QONTO_REDIRECT_URI.split("/api/")[0]

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_ANON_KEY", "")

GOOGLE_PLACES_API_KEY = os.environ.get("GOOGLE_PLACES_API_KEY", "")
GOOGLE_PLACE_ID = os.environ.get("GOOGLE_PLACE_ID", "")

# Base de données. DB_BACKEND choisit le moteur :
#   - "mongo" (défaut) : MongoDB Atlas via Motor (MONGO_URL / DB_NAME) ;
#   - "supabase" : Postgres Supabase via pgdoc.py (SUPABASE_DATABASE_URL, adresse du
#     pooler : Render n'a pas d'IPv6), même interface que Motor, données dans le schéma
#     `kami` (copiées par scripts/migrate_to_supabase.py).
# Revenir en arrière = remettre DB_BACKEND=mongo.
DB_BACKEND = (os.environ.get("DB_BACKEND") or "mongo").strip().lower()
if DB_BACKEND == "supabase":
    from pgdoc import PgClient

    _pg_dsn = os.environ.get("SUPABASE_DATABASE_URL", "")
    if not _pg_dsn:
        raise RuntimeError("DB_BACKEND=supabase mais SUPABASE_DATABASE_URL est vide")
    client = PgClient(_pg_dsn, schema=os.environ.get("SUPABASE_DB_SCHEMA", "kami"),
                      max_size=int(os.environ.get("PGDOC_POOL_MAX") or 5))
elif DB_BACKEND == "mongo":
    client = AsyncIOMotorClient(
        MONGO_URL,
        serverSelectionTimeoutMS=int(os.environ.get("MONGO_SERVER_SELECTION_TIMEOUT_MS", "5000")),
        connectTimeoutMS=int(os.environ.get("MONGO_CONNECT_TIMEOUT_MS", "5000")),
        socketTimeoutMS=int(os.environ.get("MONGO_SOCKET_TIMEOUT_MS", "10000")),
    )
else:
    raise RuntimeError(f"DB_BACKEND inconnu : {DB_BACKEND!r} (attendu : mongo ou supabase)")
db = client[DB_NAME]

# App
app = FastAPI(title="Kami Street API")
api = APIRouter(prefix="/api")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


# ----------------------------- Utils -----------------------------
def strip_html(text: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", "", text or "")).strip()


def decode_html(text: str) -> str:
    return html.unescape(text or "").strip()


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def normalize_alma_api_base_url(base_url: Optional[str], mode: str) -> str:
    normalized_mode = (mode or "").strip().lower()
    default_base_url = "https://api.getalma.eu" if normalized_mode == "live" else "https://api.sandbox.getalma.eu"
    if not base_url:
        return default_base_url

    cleaned = base_url.strip().rstrip("/")
    if cleaned.endswith("/v1"):
        cleaned = cleaned[:-3]

    if cleaned in {"https://api.getalma.com", "https://api.getalma.com/"}:
        return "https://api.getalma.eu"
    if cleaned in {"https://api.sandbox.getalma.com", "https://api.sandbox.getalma.com/"}:
        return "https://api.sandbox.getalma.eu"
    if cleaned in {"https://api.getalma.eu", "https://api.sandbox.getalma.eu"}:
        return cleaned
    return cleaned


ALMA_API_BASE_URL = normalize_alma_api_base_url(os.environ.get("ALMA_API_BASE_URL"), ALMA_API_MODE)


def alma_auth_headers() -> Dict[str, str]:
    scheme = "Alma-Live-Key" if ALMA_API_MODE == "live" else "Alma-Sandbox-Key"
    return {"Authorization": f"{scheme} {ALMA_API_KEY}", "Accept": "application/json", "Content-Type": "application/json"}


def build_alma_redirect_urls(origin_url: str, order_no: str) -> Dict[str, str]:
    base_origin = (origin_url or FRONTEND_URL).rstrip("/")
    return {
        "success_url": f"{base_origin}/checkout/success?session_id={order_no}",
        "cancel_url": f"{base_origin}/checkout/cancel",
    }


def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_pw(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def make_token(email: str) -> str:
    payload = {
        "sub": email,
        "exp": datetime.now(timezone.utc) + timedelta(hours=12),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)


async def _current_user(token: Optional[str]) -> dict:
    if not token:
        raise HTTPException(401, "Missing token")
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        user = await db.users.find_one({"email": data["sub"]}, {"_id": 0})
    except Exception:
        raise HTTPException(401, "Invalid token")
    if not user:
        raise HTTPException(401, "Not authorized")
    return user


async def current_staff(token: Optional[str] = Depends(oauth2_scheme)) -> dict:
    """Accepts both admin and employee collaborators."""
    user = await _current_user(token)
    if user.get("role") not in ("admin", "employee"):
        raise HTTPException(401, "Not authorized")
    return user


async def current_admin(token: Optional[str] = Depends(oauth2_scheme)) -> dict:
    """Admin-only: used for payment settings and collaborator management."""
    user = await _current_user(token)
    if user.get("role") != "admin":
        raise HTTPException(403, "Réservé aux administrateurs")
    return user


def clean(doc: dict) -> dict:
    if not doc:
        return doc
    doc.pop("_id", None)
    return doc


# ----------------------------- Models -----------------------------
class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ProductVariation(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str = ""
    price: float
    sale_price: Optional[float] = None
    stock: int = 0
    attributes: Dict[str, str] = {}
    image: Optional[str] = None


class ProductIn(BaseModel):
    name: str
    slug: Optional[str] = None
    description: str = ""
    short_description: str = ""
    price: float
    sale_price: Optional[float] = None
    stock: int = 0
    categories: List[str] = []
    brands: List[str] = []
    images: List[str] = []
    variations: List[ProductVariation] = []
    featured: bool = False
    active: bool = True
    preorder: bool = False
    bundle_enabled: bool = False
    bundle_quantity: int = 2
    bundle_price: Optional[float] = None
    gtin: Optional[str] = None
    colissimo_eligible: bool = False


class PromoCodeIn(BaseModel):
    code: str
    discount_type: str = "percent"
    value: float
    min_order: float = 0.0
    expires_at: Optional[str] = None
    max_uses: Optional[int] = None
    active: bool = True


class FaqItem(BaseModel):
    question: str
    answer: str


class BlogIn(BaseModel):
    title: str
    slug: Optional[str] = None
    content: str
    excerpt: str = ""
    featured_image: Optional[str] = None
    featured_image_alt: Optional[str] = None
    categories: List[str] = []
    published: bool = True
    seo_keyword: Optional[str] = None
    faq: List[FaqItem] = []
    linked_product_slug: Optional[str] = None


class BannerIn(BaseModel):
    title: str
    subtitle: str = ""
    promo_label: str = ""
    image: str
    cta_text: str = "Shop Now"
    cta_link: str = "/shop"
    active: bool = True
    order: int = 0


class CampaignIn(BaseModel):
    name: str
    subject: str
    html: str


class BacklinkProspectUpdate(BaseModel):
    email: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None
    priority: Optional[str] = None


class BacklinkRequestIn(BaseModel):
    email: EmailStr
    keywords: List[str] = []
    price: float = 0
    currency: str = "EUR"
    target_url: str = "https://kamistreet.fr/shop"
    subject: str = ""
    message: str = ""


class BacklinkRequestStatusIn(BaseModel):
    status: str


class CartItem(BaseModel):
    product_id: str
    variation_id: Optional[str] = None
    name: str
    price: float
    quantity: int
    image: Optional[str] = None


class CheckoutIn(BaseModel):
    items: List[CartItem]
    customer_email: EmailStr
    customer_name: str
    shipping_address: Dict[str, str]
    origin_url: str
    promo_code: Optional[str] = None
    payment_provider: Optional[str] = None
    payment_option: Optional[str] = None


class PaymentSettingsIn(BaseModel):
    stripe_enabled: bool = True
    qonto_enabled: bool = False
    qonto_business_description: str = ""
    qonto_phone_number: str = ""
    qonto_website_url: str = ""
    qonto_bank_account_id: str = ""
    qonto_vat_rate: str = "20.0"
    mollie_enabled: bool = False
    klarna_enabled: bool = False
    alma_enabled: bool = False


class SiteThemeIn(BaseModel):
    christmas_enabled: bool = False


class InvoiceItemIn(BaseModel):
    ref: str = ""
    name: str
    quantity: int = 1
    unit_price: float = 0.0


class PosItemIn(BaseModel):
    product_id: Optional[str] = None
    ref: str = ""
    name: str
    quantity: int = 1
    unit_price: float = 0.0


class PosSaleIn(BaseModel):
    items: List[PosItemIn]
    customer_name: str = "Client comptoir"
    customer_email: Optional[EmailStr] = None
    payment_method: str = "Espèces"
    send_invoice_email: bool = False


class InvoiceIn(BaseModel):
    order_id: Optional[str] = None
    order_no: Optional[str] = None
    customer_name: str
    customer_email: EmailStr
    billing_address: Dict[str, str] = Field(default_factory=dict)
    items: List[InvoiceItemIn] = Field(default_factory=list)
    tax_rate: float = 20.0
    notes: str = ""
    payment_method: str = ""
    amount_paid: Optional[float] = None
    seller_name: str = "Vente en ligne"


# ----------------------------- Email (Hostinger SMTP, Brevo fallback) -----------------------------
EMAIL_ASSETS_DIR = Path(__file__).parent / "assets"
EMAIL_LOGO_PATH = EMAIL_ASSETS_DIR / "kami-street-black.png"
EMAIL_LOGO_CID = "kami-logo"


def _send_smtp_sync(to_email: str, to_name: str, subject: str, html_body: str, attachment: Optional[Dict[str, Any]] = None, category: str = "other"):
    msg = MIMEMultipart("mixed")
    msg["From"] = f"{SMTP_SENDER_NAME} <{SMTP_USER}>"
    msg["To"] = f"{to_name} <{to_email}>" if to_name else to_email
    msg["Subject"] = subject
    msg["Message-ID"] = f"<{uuid.uuid4()}@{SMTP_USER.split('@')[-1] or 'kamistreet.fr'}>"
    if category == "campaign":
        # Signal de désinscription en un clic : attendu par Gmail/Yahoo pour les envois en masse
        # et ça aide nettement le score de réputation de l'expéditeur, même sous leur seuil de volume.
        msg["List-Unsubscribe"] = f"<mailto:{SMTP_USER}?subject=Desinscription>"
        msg["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
        msg["Precedence"] = "bulk"

    related = MIMEMultipart("related")
    related.attach(MIMEText(html_body, "html"))
    if EMAIL_LOGO_PATH.exists() and f"cid:{EMAIL_LOGO_CID}" in html_body:
        with open(EMAIL_LOGO_PATH, "rb") as f:
            logo = MIMEImage(f.read())
        logo.add_header("Content-ID", f"<{EMAIL_LOGO_CID}>")
        logo.add_header("Content-Disposition", "inline", filename="logo-kami-street.png")
        related.attach(logo)
    msg.attach(related)

    if attachment:
        part = MIMEApplication(attachment["content"], Name=attachment["filename"])
        part["Content-Disposition"] = f'attachment; filename="{attachment["filename"]}"'
        msg.attach(part)

    context = ssl.create_default_context()
    with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, context=context, timeout=20) as server:
        server.login(SMTP_USER, SMTP_PASSWORD)
        server.sendmail(SMTP_USER, [to_email], msg.as_string())


async def _log_email(direction: str, to_email: str, to_name: str, subject: str, html_body: str, status: str, category: str = "other", error: str = ""):
    try:
        await db.emails.insert_one({
            "id": str(uuid.uuid4()),
            "direction": direction,  # "sent" | "received"
            "category": category,
            "from_email": SMTP_USER or BREVO_SENDER_EMAIL,
            "from_name": SMTP_SENDER_NAME,
            "to_email": to_email,
            "to_name": to_name,
            "subject": subject,
            "html": html_body,
            "status": status,  # "delivered" | "failed"
            "error": error[:500] if error else "",
            "read": True,
            "created_at": now_iso(),
        })
    except Exception as e:
        logging.error(f"Email log error: {e}")


async def send_email(to_email: str, to_name: str, subject: str, html: str, attachment: Optional[Dict[str, Any]] = None, category: str = "other"):
    if SMTP_HOST and SMTP_USER and SMTP_PASSWORD:
        try:
            await asyncio.to_thread(_send_smtp_sync, to_email, to_name, subject, html, attachment, category)
            await _log_email("sent", to_email, to_name, subject, html, "delivered", category)
            return 200, "ok"
        except Exception as e:
            logging.error(f"Hostinger SMTP error: {e}")
            await _log_email("sent", to_email, to_name, subject, html, "failed", category, str(e))
            return 500, str(e)

    # Fallback: Brevo (no attachment support here)
    payload = {
        "sender": {"name": BREVO_SENDER_NAME, "email": BREVO_SENDER_EMAIL},
        "to": [{"email": to_email, "name": to_name}],
        "subject": subject,
        "htmlContent": html,
    }
    headers = {
        "api-key": BREVO_API_KEY,
        "accept": "application/json",
        "content-type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post("https://api.brevo.com/v3/smtp/email", json=payload, headers=headers)
            ok = r.status_code < 400
            await _log_email("sent", to_email, to_name, subject, html, "delivered" if ok else "failed", category, "" if ok else r.text[:500])
            return r.status_code, r.text
    except Exception as e:
        logging.error(f"Brevo error: {e}")
        await _log_email("sent", to_email, to_name, subject, html, "failed", category, str(e))
        return 500, str(e)


COMPANY_LEGAL = {
    "name": "Kami Street",
    "legal_form": "Société par actions simplifiée",
    "address": "59 Avenue Joffre, 93800 Épinay-sur-Seine, France",
    "phone": "+33 1 80 90 72 51",
    "email": "contact@kamistreet.fr",
    "siren": "104 079 264",
    "siret": "104 079 264 00016",
    "vat": "FR42 104079264",
    "site": "kamistreet.fr",
}


def email_legal_footer_html() -> str:
    c = COMPANY_LEGAL
    return f"""
    <div style="margin-top:28px;padding-top:16px;border-top:1px solid #E4E4E7;font-size:11px;line-height:1.6;color:#6B6B70">
      <p style="margin:0 0 4px">
        <strong style="color:#0E0E10">{c['name']}</strong> · {c['legal_form']}<br>
        {c['address']}<br>
        Tél : {c['phone']} · Email : {c['email']} · {c['site']}
      </p>
      <p style="margin:8px 0 0">
        SIREN {c['siren']} · SIRET {c['siret']} · TVA intracommunautaire {c['vat']}
      </p>
      <p style="margin:8px 0 0">
        Cet email vous est adressé dans le cadre de votre relation commerciale avec {c['name']}.
        <a href="https://{c['site']}/mentions-legales" style="color:#6B6B70">Mentions légales</a>
      </p>
    </div>
    """


def email_template(title: str, body_html: str) -> str:
    """Branded wrapper (logo header + legal footer) used for every outbound email.
    Colors match the site's light-theme CSS tokens (--background/--foreground/--accent in index.css)."""
    return f"""
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#FAFAFA;color:#0E0E10;padding:24px">
      <img src="https://{COMPANY_LEGAL['site']}/logo/kami-street-black.png" alt="Kami Street" height="36" style="height:36px;width:auto;display:block;margin:0 0 16px">
      {f'<h2 style="margin:0 0 12px">{title}</h2>' if title else ''}
      {body_html}
      {email_legal_footer_html()}
    </div>
    """


def order_email_html(order: dict, admin: bool = False) -> str:
    items_html = "".join(
        f"<tr><td style='padding:8px;border-bottom:1px solid #eee'>{i['name']} × {i['quantity']}</td>"
        f"<td style='padding:8px;border-bottom:1px solid #eee;text-align:right'>{i['price']*i['quantity']:.2f} €</td></tr>"
        for i in order["items"]
    )
    title = "Nouvelle commande reçue" if admin else "Confirmation de commande"
    intro = (
        f"Nouvelle commande #{order['order_no']} de {order['customer_name']} ({order['customer_email']})"
        if admin
        else f"Merci pour votre commande #{order['order_no']} chez Kami Street !"
    )
    body = f"""
      <p>{intro}</p>
      <table style="width:100%;border-collapse:collapse;background:#F4F4F5;margin:16px 0">
        {items_html}
        <tr><td style="padding:8px;font-weight:bold">TOTAL</td>
        <td style="padding:8px;text-align:right;background:#0E0E10;color:#DAFF33;font-weight:bold">{order['total']:.2f} €</td></tr>
      </table>
      <p><strong>Adresse de livraison :</strong><br>{order['customer_name']}<br>{order['shipping_address'].get('line1','')}<br>{order['shipping_address'].get('postal_code','')} {order['shipping_address'].get('city','')}<br>{order['shipping_address'].get('country','')}</p>
    """
    return email_template(title, body)


async def _auto_sync_loop():
    """Periodically re-syncs WordPress posts and the staff inbox. WooCommerce product/order
    sync is intentionally excluded here — it's no longer used (see WOO_SYNC_ENABLED)."""
    while True:
        await asyncio.sleep(WC_SYNC_INTERVAL_MINUTES * 60)
        try:
            woo = {"imported": 0}
            orders = {"imported": 0}
            if WOO_SYNC_ENABLED:
                woo = await sync_woo(None)
                orders = await sync_woo_orders(None)
            wp = await sync_wp(None)
            try:
                await sync_inbox_emails()
            except Exception as mail_e:
                logging.error(f"Inbox auto-sync failed: {mail_e}")
            await db.settings.update_one(
                {"id": "sync_status"},
                {"$set": {
                    "id": "sync_status",
                    "last_sync_at": now_iso(),
                    "last_sync_ok": True,
                    "woocommerce_imported": woo.get("imported", 0),
                    "orders_imported": orders.get("imported", 0),
                    "wordpress_imported": wp.get("imported", 0),
                }},
                upsert=True,
            )
        except Exception as e:
            logging.error(f"Auto-sync failed: {e}")
            await db.settings.update_one(
                {"id": "sync_status"},
                {"$set": {"id": "sync_status", "last_sync_at": now_iso(), "last_sync_ok": False, "last_sync_error": str(e)}},
                upsert=True,
            )


# ----------------------------- Startup: seed admin -----------------------------
async def _initialize_database():
    while True:
        try:
            await db.command("ping")
            existing = await db.users.find_one({"email": ADMIN_EMAIL})
            if not existing:
                await db.users.insert_one(
                    {
                        "id": str(uuid.uuid4()),
                        "email": ADMIN_EMAIL,
                        "password_hash": hash_pw(ADMIN_INITIAL_PASSWORD),
                        "role": "admin",
                        "created_at": now_iso(),
                    }
                )
                logging.info(f"Seeded admin: {ADMIN_EMAIL}")
            await db.products.create_index("slug", unique=True, sparse=True)
            await db.blog.create_index("slug", unique=True, sparse=True)
            await db.orders.create_index("order_no", unique=True, sparse=True)
            logging.info("Database ready (%s)", DB_BACKEND)
            app.state.mongo_ready = True
            if os.environ.get("DISABLE_BACKGROUND_JOBS") != "1":
                app.state.sync_task = asyncio.create_task(_auto_sync_loop())
            return
        except Exception as exc:  # PyMongoError (Mongo) ou asyncpg/OSError (Supabase)
            app.state.mongo_ready = False
            logging.error("Database unavailable during startup; retrying in 15s: %s", exc)
            await asyncio.sleep(15)


@app.on_event("startup")
async def startup():
    app.state.mongo_ready = False
    app.state.mongo_task = asyncio.create_task(_initialize_database())


# ----------------------------- Auth routes -----------------------------
@api.post("/auth/login")
async def login(body: LoginIn):
    user = await db.users.find_one({"email": body.email, "role": {"$in": ["admin", "employee"]}})
    if not user or not verify_pw(body.password, user["password_hash"]):
        raise HTTPException(400, "Identifiants invalides")
    return {"access_token": make_token(user["email"]), "token_type": "bearer", "email": user["email"], "role": user["role"]}


@api.get("/auth/me")
async def me(user=Depends(current_staff)):
    return {"email": user["email"], "role": user["role"]}


# ----------------------------- Collaborators (admin-only) -----------------------------
class CollaboratorIn(BaseModel):
    email: EmailStr
    password: str
    role: str = "employee"


class CollaboratorRoleIn(BaseModel):
    role: str


@api.get("/admin/collaborators")
async def list_collaborators(user=Depends(current_admin)):
    docs = await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", 1).to_list(200)
    return docs


@api.post("/admin/collaborators")
async def create_collaborator(body: CollaboratorIn, user=Depends(current_admin)):
    if body.role not in ("admin", "employee"):
        raise HTTPException(400, "Rôle invalide")
    if len(body.password) < 8:
        raise HTTPException(400, "Le mot de passe doit contenir au moins 8 caractères")
    existing = await db.users.find_one({"email": body.email})
    if existing:
        raise HTTPException(400, "Un compte existe déjà avec cet email")
    doc = {
        "id": str(uuid.uuid4()),
        "email": body.email,
        "password_hash": hash_pw(body.password),
        "role": body.role,
        "created_at": now_iso(),
    }
    await db.users.insert_one(doc)

    role_label = "administrateur" if body.role == "admin" else "employé"
    login_url = f"{FRONTEND_URL.rstrip('/')}/admin/login"
    body_html = f"""
      <p>Bonjour,</p>
      <p>Un compte {role_label} vient d'être créé pour vous sur le dashboard Kami Street.</p>
      <table style="width:100%;border-collapse:collapse;background:#F4F4F5;margin:16px 0">
        <tr><td style="padding:8px;font-weight:bold">Email</td><td style="padding:8px">{html.escape(body.email)}</td></tr>
        <tr><td style="padding:8px;font-weight:bold">Mot de passe</td><td style="padding:8px">{html.escape(body.password)}</td></tr>
        <tr><td style="padding:8px;font-weight:bold">Rôle</td><td style="padding:8px">{role_label.capitalize()}</td></tr>
      </table>
      <p style="text-align:center;margin:24px 0">
        <a href="{login_url}" style="display:inline-block;background:#0E0E10;color:#DAFF33;font-weight:bold;text-decoration:none;padding:12px 28px;border-radius:4px">
          Se connecter au dashboard
        </a>
      </p>
      <p style="font-size:12px;color:#6B6B70">Nous vous recommandons de changer ce mot de passe après votre première connexion.</p>
    """
    html_body = email_template("Bienvenue sur le dashboard Kami Street", body_html)
    await send_email(body.email, "", "Vos accès au dashboard Kami Street", html_body, category="collaborator_welcome")

    return {"id": doc["id"], "email": doc["email"], "role": doc["role"], "created_at": doc["created_at"]}


@api.put("/admin/collaborators/{collaborator_id}")
async def update_collaborator_role(collaborator_id: str, body: CollaboratorRoleIn, user=Depends(current_admin)):
    if body.role not in ("admin", "employee"):
        raise HTTPException(400, "Rôle invalide")
    target = await db.users.find_one({"id": collaborator_id})
    if not target:
        raise HTTPException(404, "Collaborateur introuvable")
    if target["email"] == user["email"] and body.role != "admin":
        raise HTTPException(400, "Vous ne pouvez pas retirer vos propres droits admin")
    await db.users.update_one({"id": collaborator_id}, {"$set": {"role": body.role}})
    return {"ok": True}


@api.delete("/admin/collaborators/{collaborator_id}")
async def delete_collaborator(collaborator_id: str, user=Depends(current_admin)):
    target = await db.users.find_one({"id": collaborator_id})
    if not target:
        raise HTTPException(404, "Collaborateur introuvable")
    if target["email"] == user["email"]:
        raise HTTPException(400, "Vous ne pouvez pas supprimer votre propre compte")
    if target["role"] == "admin":
        remaining_admins = await db.users.count_documents({"role": "admin", "id": {"$ne": collaborator_id}})
        if remaining_admins == 0:
            raise HTTPException(400, "Impossible de supprimer le dernier administrateur")
    await db.users.delete_one({"id": collaborator_id})
    return {"ok": True}


# ----------------------------- Public catalog -----------------------------
@api.get("/products")
async def list_products(
    category: Optional[str] = None,
    brand: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    featured: Optional[bool] = None,
    search: Optional[str] = None,
    limit: int = 100,
):
    q: Dict[str, Any] = {"active": True}
    if category:
        children = await db.categories.find({"parent_slug": category}, {"_id": 0, "slug": 1}).to_list(100)
        slugs = [category] + [c["slug"] for c in children]
        q["categories"] = {"$in": slugs} if len(slugs) > 1 else category
    if brand:
        q["brands"] = brand
    if featured is not None:
        q["featured"] = featured
    if min_price is not None or max_price is not None:
        q["price"] = {}
        if min_price is not None:
            q["price"]["$gte"] = min_price
        if max_price is not None:
            q["price"]["$lte"] = max_price
    if search:
        q["name"] = {"$regex": re.escape(search), "$options": "i"}
    docs = await db.products.find(q, {"_id": 0}).limit(limit).to_list(limit)
    return docs


@api.get("/products/{slug}")
async def get_product(slug: str):
    p = await db.products.find_one({"slug": slug, "active": True}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Produit introuvable")
    return p


@api.get("/categories")
async def list_categories():
    docs = await db.categories.find({}, {"_id": 0}).to_list(500)
    return docs


@api.get("/categories/{slug}")
async def get_category(slug: str):
    doc = await db.categories.find_one({"slug": slug}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Catégorie introuvable")
    doc["subcategories"] = await db.categories.find({"parent_slug": slug}, {"_id": 0}).sort("name", 1).to_list(100)
    return doc


@api.get("/brands")
async def list_brands():
    docs = await db.brands.find({}, {"_id": 0}).sort("name", 1).to_list(500)
    return docs


@api.get("/brands/{slug}")
async def get_brand(slug: str):
    doc = await db.brands.find_one({"slug": slug}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Marque introuvable")
    return doc


@api.get("/blog")
async def list_blog(limit: int = 50):
    docs = (
        await db.blog.find({"published": True}, {"_id": 0}).sort("published_at", -1).limit(limit).to_list(limit)
    )
    return docs


@api.get("/blog/{slug}")
async def get_blog(slug: str):
    p = await db.blog.find_one({"slug": slug, "published": True}, {"_id": 0})
    if p:
        await db.blog.update_one({"slug": slug}, {"$inc": {"views": 1}})
        p["views"] = p.get("views", 0) + 1
        if p.get("linked_product_slug"):
            product = await db.products.find_one(
                {"slug": p["linked_product_slug"], "active": True},
                {"_id": 0, "name": 1, "slug": 1, "images": 1},
            )
            if product:
                p["linked_product"] = {
                    "name": product["name"],
                    "slug": product["slug"],
                    "image": (product.get("images") or [None])[0],
                }
        return p
    redirect = await db.blog_redirects.find_one({"old_slug": slug}, {"_id": 0})
    if redirect:
        return {"redirect": redirect["new_slug"]}
    raise HTTPException(404, "Article introuvable")


GOOGLE_REVIEWS_CACHE_ID = "google_reviews_cache"
GOOGLE_REVIEWS_CACHE_TTL_SECONDS = 6 * 3600  # Places Details is rate-limited/billed; refresh a few times a day.


@api.get("/google-reviews")
async def google_reviews():
    """Google's Place Details API caps this at ~5 "most relevant" reviews and never
    exposes photos attached to a review (only the reviewer's profile photo) — that's
    a hard API limitation, not something this endpoint can work around."""
    write_review_url = f"https://search.google.com/local/writereview?placeid={GOOGLE_PLACE_ID}" if GOOGLE_PLACE_ID else None

    cached = await db.settings.find_one({"id": GOOGLE_REVIEWS_CACHE_ID}, {"_id": 0})
    if cached and cached.get("fetched_at"):
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(cached["fetched_at"])).total_seconds()
        if age < GOOGLE_REVIEWS_CACHE_TTL_SECONDS:
            return {**cached["data"], "write_review_url": write_review_url}

    if not GOOGLE_PLACES_API_KEY or not GOOGLE_PLACE_ID:
        if cached:
            return {**cached["data"], "write_review_url": write_review_url}
        return {"rating": None, "user_ratings_total": 0, "reviews": [], "write_review_url": write_review_url}

    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(
                "https://maps.googleapis.com/maps/api/place/details/json",
                params={
                    "place_id": GOOGLE_PLACE_ID,
                    "fields": "name,rating,user_ratings_total,reviews,url",
                    "language": "fr",
                    "key": GOOGLE_PLACES_API_KEY,
                },
            )
            payload = r.json()
        result = payload.get("result", {})
        if payload.get("status") != "OK":
            raise RuntimeError(payload.get("status", "UNKNOWN_ERROR"))

        reviews = [
            {
                "author_name": rev.get("author_name"),
                "profile_photo_url": rev.get("profile_photo_url"),
                "rating": rev.get("rating"),
                "relative_time_description": rev.get("relative_time_description"),
                "text": rev.get("text"),
                "time": rev.get("time"),
            }
            for rev in result.get("reviews", [])
        ]
        data = {
            "rating": result.get("rating"),
            "user_ratings_total": result.get("user_ratings_total", 0),
            "reviews": reviews,
            "google_maps_url": result.get("url"),
        }
        await db.settings.update_one(
            {"id": GOOGLE_REVIEWS_CACHE_ID},
            {"$set": {"id": GOOGLE_REVIEWS_CACHE_ID, "data": data, "fetched_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )
        return {**data, "write_review_url": write_review_url}
    except Exception as e:
        logging.warning(f"google_reviews: fetch failed ({e}), serving cache/fallback")
        if cached:
            return {**cached["data"], "write_review_url": write_review_url}
        return {"rating": None, "user_ratings_total": 0, "reviews": [], "write_review_url": write_review_url}


@api.get("/banners")
async def list_banners():
    docs = await db.banners.find({"active": True}, {"_id": 0}).sort("order", 1).to_list(50)
    return docs


# ----------------------------- Payment settings & Qonto OAuth -----------------------------
DEFAULT_PAYMENT_SETTINGS = {
    "id": "payment_settings",
    "stripe_enabled": True,
    "qonto_enabled": False,
    "qonto_business_description": "",
    "qonto_phone_number": "",
    "qonto_website_url": "",
    "qonto_bank_account_id": "",
    "qonto_vat_rate": "20.0",
    "mollie_enabled": False,
    "klarna_enabled": False,
    "alma_enabled": False,
}


async def get_payment_settings() -> dict:
    doc = await db.settings.find_one({"id": "payment_settings"}, {"_id": 0})
    if not doc:
        doc = dict(DEFAULT_PAYMENT_SETTINGS)
        await db.settings.insert_one(dict(doc))
    return doc


def qonto_authorize_url(state: str) -> str:
    params = {
        "client_id": QONTO_CLIENT_ID,
        "redirect_uri": QONTO_REDIRECT_URI,
        "response_type": "code",
        "scope": "payment_link.write organization.read",
        "state": state,
    }
    return f"{QONTO_OAUTH_BASE}/oauth2/auth?{urlencode(params)}"


async def qonto_token_request(data: dict) -> dict:
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(
            f"{QONTO_OAUTH_BASE}/oauth2/token",
            data=data,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        r.raise_for_status()
        return r.json()


async def qonto_save_tokens(token_data: dict):
    expires_at = (
        datetime.now(timezone.utc) + timedelta(seconds=token_data.get("expires_in", 3600) - 60)
    ).isoformat()
    await db.qonto_tokens.update_one(
        {"id": "qonto_tokens"},
        {
            "$set": {
                "id": "qonto_tokens",
                "access_token": token_data["access_token"],
                "refresh_token": token_data.get("refresh_token"),
                "expires_at": expires_at,
            }
        },
        upsert=True,
    )


async def get_qonto_access_token() -> str:
    doc = await db.qonto_tokens.find_one({"id": "qonto_tokens"}, {"_id": 0})
    if not doc or not doc.get("access_token"):
        raise HTTPException(400, "Qonto non connecté. Connectez-le depuis le dashboard admin.")
    if datetime.now(timezone.utc) >= datetime.fromisoformat(doc["expires_at"]):
        if not doc.get("refresh_token"):
            raise HTTPException(400, "Session Qonto expirée. Reconnectez-la depuis le dashboard admin.")
        token_data = await qonto_token_request(
            {
                "grant_type": "refresh_token",
                "refresh_token": doc["refresh_token"],
                "client_id": QONTO_CLIENT_ID,
                "client_secret": QONTO_CLIENT_SECRET,
            }
        )
        await qonto_save_tokens(token_data)
        return token_data["access_token"]
    return doc["access_token"]


def qonto_headers(access_token: str) -> dict:
    headers = {"Authorization": f"Bearer {access_token}", "Content-Type": "application/json"}
    if QONTO_ENV == "sandbox" and QONTO_STAGING_TOKEN:
        headers["X-Qonto-Staging-Token"] = QONTO_STAGING_TOKEN
    return headers


@api.get("/admin/settings/payments")
async def admin_get_payment_settings(user=Depends(current_admin)):
    settings = await get_payment_settings()
    tokens = await db.qonto_tokens.find_one({"id": "qonto_tokens"}, {"_id": 0})
    settings["qonto_connected"] = bool(tokens and tokens.get("access_token"))
    return settings


@api.put("/admin/settings/payments")
async def admin_update_payment_settings(body: PaymentSettingsIn, user=Depends(current_admin)):
    await db.settings.update_one({"id": "payment_settings"}, {"$set": body.model_dump()}, upsert=True)
    return {"ok": True}


@api.get("/site-theme")
async def get_site_theme():
    """Public, unauthenticated: lets the storefront know whether to show the
    seasonal dressing (snow overlay, festive accents) without needing a login."""
    doc = await db.settings.find_one({"id": "site_theme"}, {"_id": 0})
    return {"christmas_enabled": bool(doc and doc.get("christmas_enabled"))}


@api.put("/admin/settings/theme")
async def admin_update_site_theme(body: SiteThemeIn, user=Depends(current_staff)):
    await db.settings.update_one({"id": "site_theme"}, {"$set": body.model_dump()}, upsert=True)
    return {"ok": True}


@api.get("/payment-methods")
async def public_payment_methods():
    settings = await get_payment_settings()
    tokens = await db.qonto_tokens.find_one({"id": "qonto_tokens"}, {"_id": 0})
    qonto_ready = bool(settings.get("qonto_enabled") and tokens and tokens.get("access_token"))
    mollie_ready = bool(settings.get("mollie_enabled") and MOLLIE_API_KEY)
    klarna_ready = bool(mollie_ready and settings.get("klarna_enabled"))
    alma_ready = bool(mollie_ready and settings.get("alma_enabled"))
    return {
        "stripe": bool(settings.get("stripe_enabled", True)),
        "qonto": qonto_ready,
        "mollie": mollie_ready,
        "klarna": klarna_ready,
        "alma": alma_ready,
    }


@api.get("/admin/qonto/authorize-url")
async def admin_qonto_authorize_url(user=Depends(current_admin)):
    if not QONTO_CLIENT_ID or not QONTO_CLIENT_SECRET:
        raise HTTPException(500, "QONTO_CLIENT_ID / QONTO_CLIENT_SECRET manquants dans la configuration")
    state = str(uuid.uuid4())
    await db.qonto_oauth_state.update_one({"id": "state"}, {"$set": {"id": "state", "value": state}}, upsert=True)
    return {"url": qonto_authorize_url(state)}


@api.get("/qonto/oauth/callback")
async def qonto_oauth_callback(code: Optional[str] = None, state: Optional[str] = None, error: Optional[str] = None):
    if error or not code:
        return RedirectResponse(f"{FRONTEND_URL}/admin?qonto_error={error or 'missing_code'}")

    try:
        token_data = await qonto_token_request(
            {
                "grant_type": "authorization_code",
                "code": code,
                "client_id": QONTO_CLIENT_ID,
                "client_secret": QONTO_CLIENT_SECRET,
                "redirect_uri": QONTO_REDIRECT_URI,
            }
        )
        await qonto_save_tokens(token_data)
    except Exception as e:
        logging.error(f"Qonto OAuth exchange error: {e}")
        return RedirectResponse(f"{FRONTEND_URL}/admin?qonto_error=oauth_failed")

    settings = await get_payment_settings()
    access_token = await get_qonto_access_token()

    # Auto-fill the bank account id (an internal Qonto UUID, not the IBAN) if not already set
    if not settings.get("qonto_bank_account_id"):
        try:
            async with httpx.AsyncClient(timeout=30) as c:
                r = await c.get(f"{QONTO_API_BASE}/v2/organization", headers=qonto_headers(access_token))
                r.raise_for_status()
                accounts = r.json().get("organization", {}).get("bank_accounts", [])
            main_account = next((a for a in accounts if a.get("main")), accounts[0] if accounts else None)
            if main_account:
                settings["qonto_bank_account_id"] = main_account["id"]
                await db.settings.update_one(
                    {"id": "payment_settings"},
                    {"$set": {"qonto_bank_account_id": main_account["id"]}},
                )
        except Exception as e:
            logging.error(f"Qonto bank account lookup error: {e}")

    # Kick off the payment-links provider connection (redirects the admin to Mollie to finish setup)
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.post(
                f"{QONTO_API_BASE}/v2/payment_links/connections",
                headers=qonto_headers(access_token),
                json={
                    "partner_callback_url": QONTO_REDIRECT_URI,
                    "user_bank_account_id": settings.get("qonto_bank_account_id", ""),
                    "user_phone_number": settings.get("qonto_phone_number", ""),
                    "user_website_url": settings.get("qonto_website_url", ""),
                    "business_description": settings.get("qonto_business_description", ""),
                },
            )
            r.raise_for_status()
            data = r.json()
        connection_location = data.get("connection_location")
        if connection_location:
            return RedirectResponse(connection_location)
    except Exception as e:
        logging.error(f"Qonto connection init error: {e}")
        return RedirectResponse(f"{FRONTEND_URL}/admin?qonto_error=connection_failed")

    return RedirectResponse(f"{FRONTEND_URL}/admin?qonto_connected=1")


@api.get("/admin/qonto/status")
async def admin_qonto_status(user=Depends(current_admin)):
    doc = await db.qonto_tokens.find_one({"id": "qonto_tokens"}, {"_id": 0})
    if not doc:
        return {"connected": False, "provider_status": "not_connected"}
    try:
        access_token = await get_qonto_access_token()
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.get(f"{QONTO_API_BASE}/v2/payment_links/connections", headers=qonto_headers(access_token))
            r.raise_for_status()
            data = r.json()
        return {"connected": True, "provider_status": data.get("status", "unknown")}
    except Exception as e:
        return {"connected": True, "provider_status": "error", "detail": str(e)}


# ----------------------------- Chatbot (Ollama Cloud) -----------------------------
async def build_catalog_context(limit: int = 200) -> str:
    """Catalogue live depuis Mongo : reflète toujours l'état courant de la boutique
    (ajout/modif/suppression produit, sync WooCommerce) sans étape de resynchro manuelle."""
    docs = await db.products.find({"active": True}, {"_id": 0}).limit(limit).to_list(limit)
    if not docs:
        return "Le catalogue est actuellement vide."

    lines = []
    for p in docs:
        price = p.get("sale_price") or p.get("price") or 0
        price_txt = f"{price:.2f} €"
        if p.get("sale_price"):
            price_txt += f" (prix normal {p.get('price', 0):.2f} €)"
        stock = "en stock" if (p.get("stock") or 0) > 0 else "en rupture de stock"
        cats = ", ".join(p.get("categories") or []) or "non catégorisé"
        short = (p.get("short_description") or p.get("description") or "").strip()
        if len(short) > 220:
            short = short[:220].rsplit(" ", 1)[0] + "…"
        lines.append(
            f"- slug: {p.get('slug')} | nom: {p.get('name')} | {price_txt} | {stock} | catégories: {cats} | {short}"
        )
    return "\n".join(lines)


CHAT_SYSTEM_PROMPT = """Tu es l'assistant virtuel de la boutique en ligne Kami Street.
Tu aides les visiteurs à trouver des produits, tu réponds à leurs questions sur le catalogue,
les prix, le stock, les catégories, et tu prends en charge les demandes de commande
en quantité (gros volumes, packs, réassort) ainsi que les demandes de rappel client.

Règles strictes :
- Ne recommande QUE des produits présents dans le catalogue fourni ci-dessous. N'invente jamais de produit, de prix ou de caractéristique.
- Si aucun produit du catalogue ne correspond à la demande, dis-le clairement et propose l'alternative la plus proche du catalogue.
- Sois concis et sympathique. Ne donne PAS de lien ni d'URL dans le texte : les fiches produits s'affichent automatiquement sous forme de cartes visuelles.
- Réponds dans la langue du client (français par défaut).
- Quand tu recommandes un ou plusieurs produits précis du catalogue, termine IMPÉRATIVEMENT ta réponse par une ligne unique au format exact :
  [[PRODUCTS: slug1, slug2]]
  en utilisant les "slug" exacts du catalogue (1 à 3 produits max, les plus pertinents). N'ajoute cette ligne que si tu recommandes des produits précis, jamais sinon.

Commandes en quantité précise (ex : "je veux 50 unités du produit X", "commande en gros") :
- Confirme le produit, la quantité demandée et vérifie mentalement que le stock annoncé au catalogue est suffisant (sans jamais promettre une disponibilité que le catalogue ne confirme pas).
- Si la quantité est importante (au-delà de ce qu'un client normal achèterait, ou si le stock semble insuffisant) ou si le client demande un tarif dégressif/pro, indique que la commande sera confirmée par un conseiller et propose de laisser ses coordonnées pour être rappelé.
- Ne finalise jamais un paiement ou une commande toi-même : ton rôle est d'informer et d'orienter vers le tunnel de commande du site ou vers un rappel humain.

Demande de rappel / "personne ne décroche" :
- Si le client dit qu'il a essayé d'appeler sans succès, qu'il veut être rappelé, ou que sa demande nécessite un humain (négociation, réclamation, cas non couvert par le catalogue), propose-lui de laisser : nom, numéro de téléphone, et créneau ou produit concerné.
- Une fois ces informations données par le client dans la conversation, termine ta réponse par une ligne unique au format exact :
  [[CALLBACK: nom=..., telephone=..., sujet=...]]
  Ne mets cette ligne que quand tu as bien obtenu au minimum un numéro de téléphone. N'invente jamais ces informations.

Catalogue actuel de la boutique :
{catalog}
"""

PRODUCTS_TAG_RE = re.compile(r"\[\[PRODUCTS:\s*([^\]]+)\]\]", re.IGNORECASE)
CALLBACK_TAG_RE = re.compile(r"\[\[CALLBACK:\s*([^\]]+)\]\]", re.IGNORECASE)


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatIn(BaseModel):
    message: str
    history: List[ChatMessage] = Field(default_factory=list)


@api.post("/chat")
async def chat(body: ChatIn):
    if not OLLAMA_API_KEY:
        raise HTTPException(500, "Chatbot non configuré (OLLAMA_API_KEY manquant)")

    catalog = await build_catalog_context()
    messages = [{"role": "system", "content": CHAT_SYSTEM_PROMPT.format(catalog=catalog)}]
    for m in body.history[-10:]:
        if m.role in ("user", "assistant"):
            messages.append({"role": m.role, "content": m.content})
    messages.append({"role": "user", "content": body.message})

    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.post(
                f"{OLLAMA_BASE_URL}/v1/chat/completions",
                headers={"Authorization": f"Bearer {OLLAMA_API_KEY}"},
                json={"model": OLLAMA_MODEL, "messages": messages, "stream": False},
            )
            r.raise_for_status()
            data = r.json()
    except httpx.HTTPStatusError as e:
        raise HTTPException(502, f"Erreur Ollama: {e.response.status_code} {e.response.text[:200]}")
    except httpx.RequestError as e:
        raise HTTPException(502, f"Erreur de connexion Ollama: {e}")

    reply = data["choices"][0]["message"]["content"]

    products = []
    match = PRODUCTS_TAG_RE.search(reply)
    if match:
        reply = PRODUCTS_TAG_RE.sub("", reply).strip()
        slugs = [s.strip() for s in match.group(1).split(",") if s.strip()][:3]
        if slugs:
            docs = await db.products.find(
                {"slug": {"$in": slugs}, "active": True},
                {"_id": 0, "name": 1, "slug": 1, "price": 1, "sale_price": 1, "images": 1, "categories": 1},
            ).to_list(len(slugs))
            by_slug = {d["slug"]: d for d in docs}
            products = [by_slug[s] for s in slugs if s in by_slug]

    callback_requested = False
    cb_match = CALLBACK_TAG_RE.search(reply)
    if cb_match:
        reply = CALLBACK_TAG_RE.sub("", reply).strip()
        fields = {}
        for part in cb_match.group(1).split(","):
            if "=" in part:
                k, v = part.split("=", 1)
                fields[k.strip().lower()] = v.strip()
        if fields.get("telephone"):
            await db.callback_requests.insert_one({
                "id": str(uuid.uuid4()),
                "name": fields.get("nom", ""),
                "phone": fields.get("telephone", ""),
                "subject": fields.get("sujet", ""),
                "source": "chat_widget",
                "status": "new",
                "created_at": now_iso(),
            })
            callback_requested = True

    return {"reply": reply, "products": products, "callback_requested": callback_requested}


# ----------------------------- Admin: Products CRUD -----------------------------
@api.post("/admin/products")
async def create_product(body: ProductIn, user=Depends(current_staff)):
    p = body.model_dump()
    p["slug"] = p.get("slug") or slugify(body.name)
    p["id"] = str(uuid.uuid4())
    p["created_at"] = now_iso()
    p["updated_at"] = now_iso()
    await db.products.insert_one(p)
    return clean(p)


@api.put("/admin/products/{pid}")
async def update_product(pid: str, body: ProductIn, user=Depends(current_staff)):
    upd = body.model_dump()
    upd["slug"] = upd.get("slug") or slugify(body.name)
    upd["updated_at"] = now_iso()
    r = await db.products.update_one({"id": pid}, {"$set": upd})
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@api.delete("/admin/products/{pid}")
async def delete_product(pid: str, user=Depends(current_staff)):
    await db.products.delete_one({"id": pid})
    return {"ok": True}


@api.get("/admin/products")
async def admin_products(user=Depends(current_staff)):
    return await db.products.find({}, {"_id": 0}).to_list(1000)


async def trigger_frontend_rebuild():
    """Best-effort: ping the Vercel Deploy Hook so a fresh build picks up this blog
    change (new sitemap entries, prerendered HTML) without waiting for an unrelated
    git push. Silently a no-op if VERCEL_DEPLOY_HOOK_URL isn't configured, and never
    raises — a slow/unreachable hook must not fail the admin's save/delete action."""
    if not VERCEL_DEPLOY_HOOK_URL:
        return
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            await c.post(VERCEL_DEPLOY_HOOK_URL)
    except Exception as e:
        logging.warning(f"trigger_frontend_rebuild: failed ({e})")


# ----------------------------- Admin: Blog CRUD -----------------------------
@api.post("/admin/blog")
async def create_blog(body: BlogIn, user=Depends(current_staff)):
    p = body.model_dump()
    p["slug"] = p.get("slug") or slugify(body.title)
    p["id"] = str(uuid.uuid4())
    p["published_at"] = now_iso()
    p["views"] = 0
    await db.blog.insert_one(p)
    await trigger_frontend_rebuild()
    return clean(p)


@api.put("/admin/blog/{bid}")
async def update_blog(bid: str, body: BlogIn, user=Depends(current_staff)):
    existing = await db.blog.find_one({"id": bid}, {"_id": 0, "slug": 1})
    upd = body.model_dump()
    upd["slug"] = upd.get("slug") or slugify(body.title)
    r = await db.blog.update_one({"id": bid}, {"$set": upd})
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")

    old_slug = (existing or {}).get("slug")
    new_slug = upd["slug"]
    if old_slug and old_slug != new_slug:
        # Repoint any redirect that used to target old_slug straight at new_slug, so
        # renaming a slug twice doesn't chain (A -> B -> C becomes A -> C, B -> C)
        # instead of requiring two hops to resolve.
        await db.blog_redirects.update_many({"new_slug": old_slug}, {"$set": {"new_slug": new_slug}})
        await db.blog_redirects.update_one(
            {"old_slug": old_slug},
            {"$set": {"old_slug": old_slug, "new_slug": new_slug, "created_at": now_iso()}},
            upsert=True,
        )
        await db.blog_redirects.delete_one({"old_slug": new_slug})  # avoid a self/cyclical redirect
    await trigger_frontend_rebuild()
    return {"ok": True}


@api.delete("/admin/blog/{bid}")
async def delete_blog(bid: str, user=Depends(current_staff)):
    await db.blog.delete_one({"id": bid})
    await trigger_frontend_rebuild()
    return {"ok": True}


@api.get("/admin/blog")
async def admin_blog(user=Depends(current_staff)):
    return await db.blog.find({}, {"_id": 0}).to_list(1000)


# ----------------------------- Admin: Banners CRUD -----------------------------
@api.post("/admin/banners")
async def create_banner(body: BannerIn, user=Depends(current_staff)):
    p = body.model_dump()
    p["id"] = str(uuid.uuid4())
    await db.banners.insert_one(p)
    return clean(p)


@api.put("/admin/banners/{bid}")
async def update_banner(bid: str, body: BannerIn, user=Depends(current_staff)):
    r = await db.banners.update_one({"id": bid}, {"$set": body.model_dump()})
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")
    return {"ok": True}


@api.delete("/admin/banners/{bid}")
async def delete_banner(bid: str, user=Depends(current_staff)):
    await db.banners.delete_one({"id": bid})
    return {"ok": True}


@api.get("/admin/banners")
async def admin_banners(user=Depends(current_staff)):
    return await db.banners.find({}, {"_id": 0}).sort("order", 1).to_list(500)


# ----------------------------- Admin: Orders -----------------------------
@api.get("/admin/orders")
async def admin_orders(user=Depends(current_staff)):
    return await db.orders.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api.put("/admin/orders/{oid}/status")
async def update_order_status(oid: str, body: Dict[str, str], user=Depends(current_staff)):
    new_status = body.get("status")
    if new_status not in {"pending", "paid", "shipped", "cancelled"}:
        raise HTTPException(400, "Invalid status")
    r = await db.orders.update_one({"id": oid}, {"$set": {"status": new_status, "updated_at": now_iso()}})
    if r.matched_count == 0:
        raise HTTPException(404, "Not found")
    if new_status == "paid":
        order = await db.orders.find_one({"id": oid}, {"_id": 0})
        if order:
            await ensure_invoice_for_order(order)
    return {"ok": True}


@api.get("/admin/orders/{oid}/colissimo/eligibility")
async def colissimo_order_eligibility(oid: str, user=Depends(current_staff)):
    """Indique si tous les articles de la commande sont éligibles à l'expédition
    Colissimo (petits colis / trottinettes électriques marqués colissimo_eligible)."""
    order = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Commande introuvable")
    product_ids = [it.get("product_id") for it in order.get("items", []) if it.get("product_id")]
    products = await db.products.find({"id": {"$in": product_ids}}, {"_id": 0, "id": 1, "name": 1, "colissimo_eligible": 1}).to_list(200)
    by_id = {p["id"]: p for p in products}
    ineligible = [by_id[pid]["name"] for pid in product_ids if pid in by_id and not by_id[pid].get("colissimo_eligible")]
    return {"eligible": len(ineligible) == 0 and len(product_ids) > 0, "ineligible_products": ineligible, "colissimo_ready": colissimo.is_configured()}


@api.post("/admin/orders/{oid}/colissimo/label")
async def colissimo_generate_label(oid: str, user=Depends(current_staff)):
    order = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Commande introuvable")
    try:
        result = await colissimo.create_shipping_label(order)
    except colissimo.ColissimoNotConfigured as e:
        raise HTTPException(400, str(e))
    except colissimo.ColissimoError as e:
        raise HTTPException(502, str(e))
    await db.orders.update_one({"id": oid}, {"$set": {
        "shipping_carrier": "colissimo",
        "tracking_number": result["tracking_number"],
        "shipping_label": result.get("label"),
        "shipping_status": "label_created",
        "updated_at": now_iso(),
    }})
    return {"ok": True, "tracking_number": result["tracking_number"]}


@api.get("/admin/orders/{oid}/colissimo/track")
async def colissimo_track_order(oid: str, user=Depends(current_staff)):
    order = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Commande introuvable")
    if not order.get("tracking_number"):
        raise HTTPException(400, "Aucune étiquette Colissimo générée pour cette commande")
    try:
        result = await colissimo.track_shipment(order["tracking_number"])
    except colissimo.ColissimoNotConfigured as e:
        raise HTTPException(400, str(e))
    except colissimo.ColissimoError as e:
        raise HTTPException(502, str(e))
    await db.orders.update_one({"id": oid}, {"$set": {"shipping_status": result["status"], "updated_at": now_iso()}})
    return result


# ----------------------------- Admin: Invoices -----------------------------
async def next_invoice_number() -> str:
    year = datetime.now(timezone.utc).year
    doc = await db.settings.find_one_and_update(
        {"id": f"invoice_counter_{year}"},
        {"$inc": {"value": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return f"FAC-{year}-{doc['value']:04d}"


PAYMENT_METHOD_LABELS = {
    "stripe": "Carte",
    "mollie": "Carte",
    "alma": "Paiement en plusieurs fois (Alma)",
    "qonto": "Virement bancaire",
    "woocommerce": "Carte",
}


async def ensure_invoice_for_order(order: dict) -> Optional[dict]:
    """Auto-creates an invoice the first time an order becomes paid. No-op if one already exists."""
    existing = await db.invoices.find_one({"order_id": order["id"]}, {"_id": 0})
    if existing:
        return existing
    invoice = {
        "id": str(uuid.uuid4()),
        "invoice_no": await next_invoice_number(),
        "order_id": order["id"],
        "order_no": order.get("order_no"),
        "customer_name": order.get("customer_name", ""),
        "customer_email": order.get("customer_email", ""),
        "billing_address": order.get("shipping_address", {}),
        "items": [
            {"ref": "", "name": i.get("name", ""), "quantity": i.get("quantity", 1), "unit_price": i.get("price", 0)}
            for i in order.get("items", [])
        ],
        "tax_rate": 20.0,
        "notes": "",
        "payment_method": PAYMENT_METHOD_LABELS.get(order.get("provider", ""), "Carte"),
        "amount_paid": order.get("total", 0),
        "seller_name": "Vente en ligne",
        "status": "issued",
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.invoices.insert_one(dict(invoice))
    return invoice


@api.get("/admin/invoices")
async def list_invoices(user=Depends(current_staff)):
    return await db.invoices.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)


@api.get("/admin/invoices/{iid}")
async def get_invoice(iid: str, user=Depends(current_staff)):
    doc = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Facture introuvable")
    return doc


@api.post("/admin/invoices")
async def create_invoice(body: InvoiceIn, user=Depends(current_staff)):
    invoice = body.model_dump()
    invoice["id"] = str(uuid.uuid4())
    invoice["invoice_no"] = await next_invoice_number()
    invoice["status"] = "issued"
    invoice["created_at"] = now_iso()
    invoice["updated_at"] = now_iso()
    await db.invoices.insert_one(dict(invoice))
    return clean(invoice)


@api.post("/admin/invoices/from-order/{order_id}")
async def create_invoice_from_order(order_id: str, user=Depends(current_staff)):
    order = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Commande introuvable")
    existing = await db.invoices.find_one({"order_id": order_id}, {"_id": 0})
    if existing:
        raise HTTPException(400, "Une facture existe déjà pour cette commande")
    invoice = await ensure_invoice_for_order(order)
    return invoice


@api.put("/admin/invoices/{iid}")
async def update_invoice(iid: str, body: InvoiceIn, user=Depends(current_staff)):
    upd = body.model_dump()
    upd["updated_at"] = now_iso()
    r = await db.invoices.update_one({"id": iid}, {"$set": upd})
    if r.matched_count == 0:
        raise HTTPException(404, "Facture introuvable")
    return {"ok": True}


@api.delete("/admin/invoices/{iid}")
async def delete_invoice(iid: str, user=Depends(current_staff)):
    await db.invoices.delete_one({"id": iid})
    return {"ok": True}


@api.get("/admin/promos")
async def admin_promos(user=Depends(current_staff)):
    return await db.promos.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


@api.post("/admin/promos")
async def create_promo(body: PromoCodeIn, user=Depends(current_staff)):
    code = body.code.strip().upper()
    if not code or body.value <= 0 or body.discount_type not in ("percent", "fixed"):
        raise HTTPException(400, "Code promo invalide")
    if body.discount_type == "percent" and body.value > 100:
        raise HTTPException(400, "La remise en pourcentage doit être comprise entre 0 et 100")
    if body.max_uses is not None and body.max_uses < 1:
        raise HTTPException(400, "Le nombre maximal d'utilisations doit être positif")
    if await db.promos.find_one({"code": code}):
        raise HTTPException(409, "Ce code promo existe déjà")
    promo = body.model_dump()
    promo.update({"code": code, "id": str(uuid.uuid4()), "uses": 0, "created_at": now_iso()})
    await db.promos.insert_one(promo)
    return clean(promo)


@api.put("/admin/promos/{promo_id}")
async def update_promo(promo_id: str, body: PromoCodeIn, user=Depends(current_staff)):
    code = body.code.strip().upper()
    if not code or body.value <= 0 or body.discount_type not in ("percent", "fixed"):
        raise HTTPException(400, "Code promo invalide")
    if body.discount_type == "percent" and body.value > 100:
        raise HTTPException(400, "La remise en pourcentage doit être comprise entre 0 et 100")
    duplicate = await db.promos.find_one({"code": code, "id": {"$ne": promo_id}})
    if duplicate:
        raise HTTPException(409, "Ce code promo existe déjà")
    result = await db.promos.update_one({"id": promo_id}, {"$set": {**body.model_dump(), "code": code}})
    if result.matched_count == 0:
        raise HTTPException(404, "Code promo introuvable")
    return {"ok": True}


@api.delete("/admin/promos/{promo_id}")
async def delete_promo(promo_id: str, user=Depends(current_staff)):
    await db.promos.delete_one({"id": promo_id})
    return {"ok": True}


@api.get("/admin/invoices/{iid}/pdf")
async def invoice_pdf(iid: str, user=Depends(current_staff)):
    invoice = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not invoice:
        raise HTTPException(404, "Facture introuvable")
    pdf_bytes = generate_invoice_pdf(invoice)
    return StreamingResponse(
        BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"inline; filename={invoice['invoice_no']}.pdf"},
    )


async def _send_invoice_by_email(invoice: dict):
    if not invoice.get("customer_email"):
        raise HTTPException(400, "Cette facture n'a pas d'email client")
    pdf_bytes = generate_invoice_pdf(invoice)
    items = invoice.get("items") or []
    items_html = "".join(
        f"<tr><td style='padding:8px;border-bottom:1px solid #eee'>{html.escape(i.get('name', ''))} × {i.get('quantity', 1)}</td>"
        f"<td style='padding:8px;border-bottom:1px solid #eee;text-align:right'>{float(i.get('unit_price', 0)) * int(i.get('quantity', 1)):.2f} €</td></tr>"
        for i in items
    )
    total_ttc = sum(float(i.get("unit_price", 0)) * int(i.get("quantity", 1)) for i in items)
    body = f"""
      <p>Bonjour {html.escape(invoice.get('customer_name', ''))},</p>
      <p>Veuillez trouver ci-joint votre facture <b>{invoice['invoice_no']}</b>{f" pour la commande {invoice.get('order_no')}" if invoice.get('order_no') else ''}.</p>
      <table style="width:100%;border-collapse:collapse;background:#F4F4F5;margin:16px 0">
        {items_html}
        <tr><td style="padding:8px;font-weight:bold">TOTAL TTC</td>
        <td style="padding:8px;text-align:right;background:#0E0E10;color:#DAFF33;font-weight:bold">{total_ttc:.2f} €</td></tr>
      </table>
      <p><strong>Mode de règlement :</strong> {html.escape(invoice.get('payment_method') or '—')}</p>
      <p><strong>Vendeur :</strong> {html.escape(invoice.get('seller_name') or 'Vente en ligne')}</p>
    """
    html_body = email_template("Votre facture", body)
    status_code, detail = await send_email(
        invoice["customer_email"],
        invoice.get("customer_name", ""),
        f"Votre facture {invoice['invoice_no']} — Kami Street",
        html_body,
        attachment={"filename": f"{invoice['invoice_no']}.pdf", "content": pdf_bytes},
        category="invoice",
    )
    if status_code >= 400:
        raise HTTPException(502, f"Échec de l'envoi de l'email: {detail[:200]}")


@api.post("/admin/invoices/{iid}/send")
async def send_invoice_email(iid: str, user=Depends(current_staff)):
    invoice = await db.invoices.find_one({"id": iid}, {"_id": 0})
    if not invoice:
        raise HTTPException(404, "Facture introuvable")
    await _send_invoice_by_email(invoice)
    return {"ok": True}


@api.post("/admin/pos/sale")
async def create_pos_sale(body: PosSaleIn, user=Depends(current_staff)):
    """Vente en boutique (comptoir) : encaisse une commande en direct (hors e-commerce),
    décrémente le stock, génère la facture et peut l'envoyer immédiatement par email."""
    if not body.items:
        raise HTTPException(400, "Aucun article dans la vente")
    items = [
        {"name": i.name, "ref": i.ref, "quantity": i.quantity, "price": i.unit_price, "product_id": i.product_id}
        for i in body.items
    ]
    total = round(sum(i["price"] * i["quantity"] for i in items), 2)
    order_no = f"KS-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order = {
        "id": str(uuid.uuid4()),
        "order_no": order_no,
        "items": [{k: v for k, v in i.items() if k != "product_id"} for i in items],
        "customer_email": body.customer_email or "",
        "customer_name": body.customer_name or "Client comptoir",
        "shipping_address": {},
        "subtotal": total,
        "discount": 0,
        "promo_code": None,
        "total": total,
        "status": "paid",
        "payment_status": "paid",
        "provider": "in_store",
        "payment_provider": "in_store",
        "payment_option": body.payment_method,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.orders.insert_one(dict(order))

    for i in items:
        if i.get("product_id"):
            await db.products.update_one({"id": i["product_id"]}, {"$inc": {"stock": -i["quantity"]}})
            await db.products.update_one({"id": i["product_id"], "stock": {"$lt": 0}}, {"$set": {"stock": 0}})

    invoice = await ensure_invoice_for_order(order)
    await db.invoices.update_one(
        {"id": invoice["id"]},
        {"$set": {"payment_method": body.payment_method, "seller_name": "Vente en boutique"}},
    )
    invoice["payment_method"] = body.payment_method
    invoice["seller_name"] = "Vente en boutique"

    if body.send_invoice_email:
        await _send_invoice_by_email(invoice)

    return {"order": clean(order), "invoice": clean(invoice)}


# ----------------------------- Mailbox (Hostinger IMAP, admin webmail) -----------------------------
def _decode_mime_header(value: Optional[str]) -> str:
    if not value:
        return ""
    try:
        return str(make_header(decode_header(value)))
    except Exception:
        return value


def _extract_email_body(msg) -> tuple[str, str]:
    """Returns (text_body, html_body)."""
    text_body, html_body = "", ""
    if msg.is_multipart():
        for part in msg.walk():
            content_type = part.get_content_type()
            disposition = str(part.get("Content-Disposition") or "")
            if "attachment" in disposition:
                continue
            try:
                payload = part.get_payload(decode=True)
                if payload is None:
                    continue
                charset = part.get_content_charset() or "utf-8"
                content = payload.decode(charset, errors="replace")
            except Exception:
                continue
            if content_type == "text/plain" and not text_body:
                text_body = content
            elif content_type == "text/html" and not html_body:
                html_body = content
    else:
        try:
            payload = msg.get_payload(decode=True)
            charset = msg.get_content_charset() or "utf-8"
            content = payload.decode(charset, errors="replace") if payload else ""
        except Exception:
            content = ""
        if msg.get_content_type() == "text/html":
            html_body = content
        else:
            text_body = content
    return text_body, html_body


def _fetch_imap_sync(limit: int = 50) -> List[Dict[str, Any]]:
    if not (IMAP_HOST and SMTP_USER and SMTP_PASSWORD):
        return []
    results = []
    with imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT, timeout=20) as M:
        M.login(SMTP_USER, SMTP_PASSWORD)
        M.select("INBOX", readonly=True)
        typ, data = M.search(None, "ALL")
        if typ != "OK":
            return []
        ids = data[0].split()[-limit:]
        for msg_id in reversed(ids):
            typ, msg_data = M.fetch(msg_id, "(RFC822)")
            if typ != "OK" or not msg_data or not msg_data[0]:
                continue
            raw = msg_data[0][1]
            msg = message_from_bytes(raw)
            message_id = (msg.get("Message-ID") or "").strip()
            from_name, from_email = parseaddr(_decode_mime_header(msg.get("From")))
            to_name, to_email = parseaddr(_decode_mime_header(msg.get("To")))
            subject = _decode_mime_header(msg.get("Subject"))
            try:
                created_at = parsedate_to_datetime(msg.get("Date")).isoformat()
            except Exception:
                created_at = now_iso()
            text_body, html_body = _extract_email_body(msg)
            results.append({
                "message_id": message_id or f"imap-{msg_id.decode()}",
                "direction": "received",
                "category": "inbox",
                "from_email": from_email,
                "from_name": from_name,
                "to_email": to_email,
                "to_name": to_name,
                "subject": subject,
                "html": html_body,
                "text": text_body,
                "status": "delivered",
                "error": "",
                "created_at": created_at,
            })
    return results


async def sync_inbox_emails() -> int:
    # Skip staff notifications on the very first sync, otherwise every pre-existing message
    # in the mailbox would trigger a notification flood.
    init_flag = await db.settings.find_one({"id": "mailbox_initial_sync_done"})
    is_first_sync = init_flag is None

    fetched = await asyncio.to_thread(_fetch_imap_sync, 100)
    inserted = 0
    new_items = []
    for item in fetched:
        existing = await db.emails.find_one({"message_id": item["message_id"]}, {"_id": 0, "id": 1})
        if existing:
            continue
        await db.emails.insert_one({"id": str(uuid.uuid4()), "read": False, **item})
        inserted += 1
        new_items.append(item)

    if is_first_sync:
        await db.settings.update_one({"id": "mailbox_initial_sync_done"}, {"$set": {"id": "mailbox_initial_sync_done", "at": now_iso()}}, upsert=True)
    elif new_items:
        staff = await db.users.find({"role": {"$in": ["admin", "employee"]}}, {"_id": 0, "email": 1}).to_list(200)
        recipients = {s["email"] for s in staff if s.get("email")} or {ADMIN_EMAIL}
        for item in new_items:
            body = f"""
              <p>Un nouvel email a été reçu sur <b>{SMTP_USER or 'contact@kamistreet.fr'}</b> :</p>
              <p><b>De :</b> {html.escape(item.get('from_name') or item.get('from_email') or '')} ({html.escape(item.get('from_email') or '')})<br>
              <b>Sujet :</b> {html.escape(item.get('subject') or '(sans objet)')}</p>
              <p>Consultez-le dans l'onglet Messagerie du dashboard admin.</p>
            """
            html_body = email_template("Nouveau message reçu", body)
            for staff_email in recipients:
                await send_email(staff_email, "Kami Street", f"Nouveau message: {item.get('subject') or '(sans objet)'}", html_body, category="mailbox_notification")

    return inserted


# ----------------------------- Formulaire de contact (2026-12-17) -----------------------------
# Page /contact du site : nom, téléphone, email, modèle (facultatif), message.
# Le message arrive dans la Messagerie du dashboard (db.emails, « received »,
# non lu) et chaque collaborateur est prévenu par email.
class ContactIn(BaseModel):
    nom: str = Field(..., min_length=2, max_length=120)
    telephone: str = Field(..., min_length=6, max_length=30)
    email: EmailStr
    modele: Optional[str] = Field(None, max_length=200)
    message: str = Field(..., min_length=5, max_length=5000)
    page: Optional[str] = Field(None, max_length=300)
    site_web: Optional[str] = None  # piège à robots : champ caché, doit rester vide


_CONTACT_ENVOIS: Dict[str, List[float]] = {}
CONTACT_MAX_PAR_HEURE = 5


def _contact_trop_frequent(ip: str) -> bool:
    maintenant = time.time()
    recents = [t for t in _CONTACT_ENVOIS.get(ip, []) if maintenant - t < 3600]
    if len(recents) >= CONTACT_MAX_PAR_HEURE:
        _CONTACT_ENVOIS[ip] = recents
        return True
    _CONTACT_ENVOIS[ip] = recents + [maintenant]
    return False


@api.post("/contact")
async def contact(body: ContactIn, request: Request):
    if body.site_web:  # robot : on répond comme si tout allait bien
        return {"ok": True}
    tel = re.sub(r"[^\d+]", "", body.telephone)
    if len(re.sub(r"\D", "", tel)) < 9:
        raise HTTPException(400, "Numéro de téléphone invalide")
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "") or "").split(",")[0].strip()
    if _contact_trop_frequent(ip or "inconnu"):
        raise HTTPException(429, "Trop de messages envoyés, réessayez dans une heure ou appelez-nous au 01 80 90 72 51.")
    nom = " ".join(body.nom.split())
    modele = " ".join((body.modele or "").split())
    e = html.escape
    sujet = f"Contact site : {nom}" + (f" ({modele})" if modele else "")
    corps = f"""
      <p><b>Nom :</b> {e(nom)}<br>
      <b>Téléphone :</b> <a href="tel:{e(tel)}">{e(body.telephone.strip())}</a><br>
      <b>Email :</b> <a href="mailto:{e(body.email)}">{e(body.email)}</a><br>
      <b>Modèle qui l'intéresse :</b> {e(modele) or "—"}</p>
      <p><b>Message :</b><br>{e(body.message.strip()).replace(chr(10), "<br>")}</p>
      <p style="color:#888;font-size:12px">Envoyé depuis {e(body.page or "/contact")} le {datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M")} (UTC).</p>
    """
    await db.emails.insert_one({
        "id": str(uuid.uuid4()), "direction": "received", "category": "contact_form",
        "from_email": body.email.lower(), "from_name": nom, "to_email": SMTP_USER or COMPANY_LEGAL["email"], "to_name": "Kami Street",
        "subject": sujet, "html": corps, "text": body.message.strip(),
        "telephone": tel, "modele": modele, "status": "received", "read": False, "created_at": now_iso(),
    })
    staff = await db.users.find({"role": {"$in": ["admin", "employee"]}}, {"_id": 0, "email": 1}).to_list(200)
    recipients = {s["email"] for s in staff if s.get("email")} or {ADMIN_EMAIL}
    html_body = email_template("Nouveau message du formulaire de contact", corps + "<p>Répondez depuis l'onglet Messagerie du dashboard ou rappelez la personne.</p>")
    for staff_email in recipients:
        await send_email(staff_email, "Kami Street", sujet, html_body, category="contact_notification")
    return {"ok": True}


@api.get("/admin/emails")
async def list_emails(direction: Optional[str] = None, search: Optional[str] = None, user=Depends(current_staff)):
    q: Dict[str, Any] = {}
    if direction:
        q["direction"] = direction
    if search:
        q["$or"] = [
            {"subject": {"$regex": re.escape(search), "$options": "i"}},
            {"from_email": {"$regex": re.escape(search), "$options": "i"}},
            {"to_email": {"$regex": re.escape(search), "$options": "i"}},
        ]
    docs = await db.emails.find(q, {"_id": 0, "html": 0, "text": 0}).sort("created_at", -1).to_list(500)
    return docs


@api.post("/admin/emails/sync")
async def sync_emails(user=Depends(current_staff)):
    inserted = await sync_inbox_emails()
    return {"ok": True, "new_messages": inserted}


@api.get("/admin/emails/{eid}")
async def get_email(eid: str, user=Depends(current_staff)):
    doc = await db.emails.find_one({"id": eid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Email introuvable")
    if not doc.get("read"):
        await db.emails.update_one({"id": eid}, {"$set": {"read": True}})
        doc["read"] = True
    return doc


@api.delete("/admin/emails/{eid}")
async def delete_email(eid: str, user=Depends(current_staff)):
    await db.emails.delete_one({"id": eid})
    return {"ok": True}


class ComposeEmailIn(BaseModel):
    to_email: EmailStr
    to_name: str = ""
    subject: str
    body: str


@api.post("/admin/emails/send")
async def compose_email(body: ComposeEmailIn, user=Depends(current_staff)):
    html_body = email_template(body.subject, f"<div>{body.body}</div>")
    status_code, detail = await send_email(body.to_email, body.to_name, body.subject, html_body, category="compose")
    if status_code >= 400:
        raise HTTPException(502, f"Échec de l'envoi: {detail[:200]}")
    return {"ok": True}


# ----------------------------- Admin: Email Campaigns -----------------------------
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _strip_accents(s: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def _pick_column(columns: List[str], keywords: List[str]) -> Optional[str]:
    for col in columns:
        low = _strip_accents(str(col).strip().lower())
        if any(k in low for k in keywords):
            return col
    return None


async def _campaign_with_counts(camp: dict) -> dict:
    cid = camp["id"]
    total = await db.campaign_leads.count_documents({"campaign_id": cid})
    sent = await db.campaign_leads.count_documents({"campaign_id": cid, "status": "sent"})
    failed = await db.campaign_leads.count_documents({"campaign_id": cid, "status": "failed"})
    pending = await db.campaign_leads.count_documents({"campaign_id": cid, "status": "pending"})
    lead_emails = await db.campaign_leads.distinct("email", {"campaign_id": cid})
    replied = await db.emails.count_documents({"direction": "received", "from_email": {"$in": lead_emails}}) if lead_emails else 0
    out = clean(camp)
    out.update(total=total, sent=sent, failed=failed, pending=pending, replied=replied)
    return out


@api.post("/admin/campaigns")
async def create_campaign(body: CampaignIn, user=Depends(current_staff)):
    p = body.model_dump()
    p["id"] = str(uuid.uuid4())
    p["status"] = "draft"
    p["created_at"] = now_iso()
    await db.campaigns.insert_one(p)
    return await _campaign_with_counts(p)


@api.get("/admin/campaigns")
async def list_campaigns(user=Depends(current_staff)):
    docs = await db.campaigns.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return [await _campaign_with_counts(d) for d in docs]


@api.get("/admin/campaigns/{cid}")
async def get_campaign(cid: str, user=Depends(current_staff)):
    doc = await db.campaigns.find_one({"id": cid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Campagne introuvable")
    return await _campaign_with_counts(doc)


@api.put("/admin/campaigns/{cid}")
async def update_campaign(cid: str, body: CampaignIn, user=Depends(current_staff)):
    camp = await db.campaigns.find_one({"id": cid})
    if not camp:
        raise HTTPException(404, "Campagne introuvable")
    if camp.get("status") != "draft":
        raise HTTPException(400, "Seule une campagne en brouillon peut être modifiée")
    await db.campaigns.update_one({"id": cid}, {"$set": body.model_dump()})
    return {"ok": True}


@api.delete("/admin/campaigns/{cid}")
async def delete_campaign(cid: str, user=Depends(current_staff)):
    await db.campaigns.delete_one({"id": cid})
    await db.campaign_leads.delete_many({"campaign_id": cid})
    return {"ok": True}


@api.post("/admin/campaigns/{cid}/import")
async def import_campaign_leads(cid: str, file: UploadFile = File(...), user=Depends(current_staff)):
    camp = await db.campaigns.find_one({"id": cid})
    if not camp:
        raise HTTPException(404, "Campagne introuvable")
    contents = await file.read()
    if not contents:
        raise HTTPException(400, "Fichier vide")
    filename = (file.filename or "").lower()
    try:
        if filename.endswith(".csv") or filename.endswith(".txt"):
            df = None
            last_err = None
            for enc in ("utf-8-sig", "cp1252", "latin-1"):
                try:
                    df = pd.read_csv(BytesIO(contents), dtype=str, keep_default_na=False, sep=None, engine="python", encoding=enc)
                    break
                except (UnicodeDecodeError, UnicodeError) as e:
                    last_err = e
            if df is None:
                raise last_err
        else:
            df = pd.read_excel(BytesIO(contents), dtype=str)
    except Exception as e:
        raise HTTPException(400, f"Fichier illisible ({file.filename}): {e}")

    if df.empty or len(df.columns) == 0:
        raise HTTPException(400, "Le fichier ne contient aucune donnée exploitable")

    columns = list(df.columns)
    email_col = _pick_column(columns, ["email", "mail", "courriel"])
    name_col = _pick_column(columns, ["nom", "name", "contact", "raison_sociale"])
    type_col = _pick_column(columns, ["type_structure", "type"])
    postal_col = _pick_column(columns, ["code_postal", "cp", "postal"])
    city_col = _pick_column(columns, ["ville", "city"])
    address_col = _pick_column(columns, ["adresse", "address"])
    website_col = _pick_column(columns, ["site_web", "website", "site internet", "web"])
    siret_col = _pick_column(columns, ["siret"])
    phone_col = _pick_column(columns, ["telephone", "téléphone", "tel", "phone"])
    if not email_col:
        raise HTTPException(400, "Aucune colonne email détectée dans le fichier")

    def val(row, col):
        return str(row.get(col, "")).strip() if col else ""

    existing = set(await db.campaign_leads.distinct("email", {"campaign_id": cid}))
    to_insert = []
    skipped = 0
    for _, row in df.iterrows():
        email = str(row.get(email_col, "")).strip().lower()
        if not email or not EMAIL_RE.match(email) or email in existing:
            skipped += 1
            continue
        existing.add(email)
        nom = val(row, name_col)
        to_insert.append({
            "id": str(uuid.uuid4()),
            "campaign_id": cid,
            "email": email,
            "name": nom,
            "association": nom,
            "type_structure": val(row, type_col),
            "postal_code": val(row, postal_col),
            "city": val(row, city_col),
            "address": val(row, address_col),
            "website": val(row, website_col),
            "siret": val(row, siret_col),
            "phone": val(row, phone_col),
            "status": "pending",
            "error": "",
            "sent_at": None,
        })

    if to_insert:
        await db.campaign_leads.insert_many(to_insert)
    return {"imported": len(to_insert), "skipped": skipped}


class CampaignLeadIn(BaseModel):
    email: EmailStr
    name: str = ""
    association: str = ""
    type_structure: str = ""
    postal_code: str = ""
    city: str = ""
    address: str = ""
    website: str = ""
    siret: str = ""
    phone: str = ""


@api.post("/admin/campaigns/{cid}/leads")
async def add_campaign_lead(cid: str, body: CampaignLeadIn, user=Depends(current_staff)):
    camp = await db.campaigns.find_one({"id": cid})
    if not camp:
        raise HTTPException(404, "Campagne introuvable")
    email = body.email.strip().lower()
    if await db.campaign_leads.find_one({"campaign_id": cid, "email": email}):
        raise HTTPException(400, "Ce contact existe déjà dans la campagne")
    lead = body.model_dump()
    lead["email"] = email
    lead["id"] = str(uuid.uuid4())
    lead["campaign_id"] = cid
    lead["status"] = "pending"
    lead["error"] = ""
    lead["sent_at"] = None
    await db.campaign_leads.insert_one(lead)
    return clean(lead)


@api.get("/admin/campaigns/{cid}/leads")
async def list_campaign_leads(cid: str, user=Depends(current_staff)):
    leads = await db.campaign_leads.find({"campaign_id": cid}, {"_id": 0}).sort("email", 1).to_list(10000)
    emails = [l["email"] for l in leads]
    replied_emails = set(await db.emails.distinct("from_email", {"direction": "received", "from_email": {"$in": emails}})) if emails else set()
    for l in leads:
        l["replied"] = l["email"] in replied_emails
    return leads


@api.delete("/admin/campaigns/{cid}/leads/{lead_id}")
async def delete_campaign_lead(cid: str, lead_id: str, user=Depends(current_staff)):
    await db.campaign_leads.delete_one({"id": lead_id, "campaign_id": cid})
    return {"ok": True}


async def _run_campaign_send(cid: str):
    camp = await db.campaigns.find_one({"id": cid})
    if not camp:
        return
    leads = await db.campaign_leads.find({"campaign_id": cid, "status": "pending"}).to_list(10000)
    for lead in leads:
        name = lead.get("name") or ""
        association = lead.get("association") or ""
        subject = camp["subject"].replace("{{name}}", name).replace("{{association}}", association)
        html_body = camp["html"].replace("{{name}}", name).replace("{{association}}", association)
        status_code, detail = await send_email(
            lead["email"], name, subject, html_body, category="campaign"
        )
        if status_code < 400:
            await db.campaign_leads.update_one({"id": lead["id"]}, {"$set": {"status": "sent", "sent_at": now_iso(), "error": ""}})
        else:
            await db.campaign_leads.update_one({"id": lead["id"]}, {"$set": {"status": "failed", "error": detail[:300]}})
        # Espacement volontairement large : un envoi en rafale depuis une boîte mail "classique"
        # (pas une plateforme d'emailing dédiée) est le signal n°1 qui fait chuter la réputation
        # d'un domaine auprès de Gmail/Outlook, bien plus que le contenu de l'email lui-même.
        await asyncio.sleep(12)
    await db.campaigns.update_one({"id": cid}, {"$set": {"status": "done"}})


@api.post("/admin/campaigns/{cid}/send")
async def send_campaign(cid: str, user=Depends(current_staff)):
    camp = await db.campaigns.find_one({"id": cid})
    if not camp:
        raise HTTPException(404, "Campagne introuvable")
    pending = await db.campaign_leads.count_documents({"campaign_id": cid, "status": "pending"})
    if pending == 0:
        raise HTTPException(400, "Aucun destinataire en attente d'envoi")
    await db.campaigns.update_one({"id": cid}, {"$set": {"status": "sending"}})
    asyncio.create_task(_run_campaign_send(cid))
    return {"ok": True, "queued": pending}


# ----------------------------- Admin: Netlinking (backlinks) -----------------------------
BACKLINK_PRIORITY_ORDER = {"haute": 0, "moyenne": 1, "basse": 2}


def _backlink_sort_key(doc: dict):
    return (BACKLINK_PRIORITY_ORDER.get(_strip_accents((doc.get("priority") or "").lower()), 9), doc.get("domain") or "")


@api.post("/admin/backlinks/import")
async def import_backlinks(file: UploadFile = File(None), user=Depends(current_staff)):
    """Imports (or re-syncs) the netlinking prospect list.
    - With a file: parses the uploaded CSV/Excel (any list of backlink prospects).
    - Without a file: re-pulls the default report (frontend/public/linking/fatbike_backlink.xlsx).
    Upserts by domain either way, so existing email/status/notes are preserved."""
    if file is not None:
        contents = await file.read()
        if not contents:
            raise HTTPException(400, "Fichier vide")
        filename = (file.filename or "").lower()
        try:
            if filename.endswith(".csv") or filename.endswith(".txt"):
                df = None
                last_err = None
                for enc in ("utf-8-sig", "cp1252", "latin-1"):
                    try:
                        df = pd.read_csv(BytesIO(contents), dtype=str, keep_default_na=False, sep=None, engine="python", encoding=enc)
                        break
                    except (UnicodeDecodeError, UnicodeError) as e:
                        last_err = e
                if df is None:
                    raise last_err
            else:
                df = pd.read_excel(BytesIO(contents), dtype=str)
        except Exception as e:
            raise HTTPException(400, f"Fichier illisible ({file.filename}): {e}")
    else:
        url = f"https://{COMPANY_LEGAL['site']}/linking/fatbike_backlink.xlsx"
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as c:
            r = await c.get(url)
            if r.status_code >= 400:
                raise HTTPException(502, f"Impossible de récupérer le fichier ({r.status_code})")
            contents = r.content
        try:
            df = pd.read_excel(BytesIO(contents), dtype=str)
        except Exception as e:
            raise HTTPException(400, f"Fichier illisible: {e}")

    columns = list(df.columns)
    priority_col = _pick_column(columns, ["priorite"])
    domain_col = _pick_column(columns, ["domaine", "domain"])
    url_col = _pick_column(columns, ["page", "url"])
    type_col = _pick_column(columns, ["type"])
    backlinks_col = _pick_column(columns, ["backlink"])
    traffic_col = _pick_column(columns, ["trafic", "traffic"])
    status_col = _pick_column(columns, ["statut", "status"])
    if not domain_col:
        raise HTTPException(400, "Aucune colonne domaine détectée dans le fichier")

    def val(row, col):
        return str(row.get(col, "")).strip() if col else ""

    imported, updated = 0, 0
    for _, row in df.iterrows():
        domain = val(row, domain_col).lower()
        if not domain:
            continue
        existing = await db.backlink_prospects.find_one({"domain": domain})
        data = {
            "domain": domain,
            "priority": val(row, priority_col) or "Moyenne",
            "page_url": val(row, url_col),
            "site_type": val(row, type_col),
            "backlinks": val(row, backlinks_col),
            "traffic": val(row, traffic_col),
            "source_status": val(row, status_col),
        }
        if existing:
            await db.backlink_prospects.update_one({"id": existing["id"]}, {"$set": data})
            updated += 1
        else:
            data.update({
                "id": str(uuid.uuid4()),
                "email": "",
                "status": "a_contacter",
                "notes": "",
                "created_at": now_iso(),
            })
            await db.backlink_prospects.insert_one(data)
            imported += 1

    return {"imported": imported, "updated": updated}


@api.get("/admin/backlinks")
async def list_backlinks(user=Depends(current_staff)):
    docs = await db.backlink_prospects.find({}, {"_id": 0}).to_list(1000)
    docs.sort(key=_backlink_sort_key)
    return docs


EMAIL_FINDER_REGEX = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
EMAIL_FINDER_PATHS = ["", "/contact", "/contact-us", "/nous-contacter", "/mentions-legales", "/about", "/about-us"]
EMAIL_FINDER_JUNK_SUBSTR = [
    "sentry", "wixpress", "godaddy", "cloudflare", "example.com", "yourdomain",
    "schema.org", "w3.org", "gstatic", "googleapis", "@2x", "@3x",
]
EMAIL_FINDER_JUNK_EXT = (".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp")
EMAIL_FINDER_PRIORITY_PREFIXES = ("contact", "info", "hello", "bonjour", "contact.fr", "redaction", "contact-fr")


def _extract_emails(html_text: str) -> List[str]:
    found = set()
    for m in EMAIL_FINDER_REGEX.findall(html_text):
        low = m.lower()
        if any(j in low for j in EMAIL_FINDER_JUNK_SUBSTR) or low.endswith(EMAIL_FINDER_JUNK_EXT):
            continue
        found.add(low)
    return list(found)


async def _find_domain_emails(domain: str) -> List[str]:
    candidates: List[str] = []
    seen = set()
    async with httpx.AsyncClient(timeout=8, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0 (KamiStreet-Outreach/1.0)"}) as c:
        for path in EMAIL_FINDER_PATHS:
            for scheme in ("https", "http"):
                try:
                    r = await c.get(f"{scheme}://{domain}{path}")
                    if r.status_code < 400 and r.text:
                        for e in _extract_emails(r.text):
                            if e not in seen:
                                seen.add(e)
                                candidates.append(e)
                    break  # scheme worked (or returned an error page) — don't retry http after https succeeded/failed cleanly
                except Exception:
                    continue
            if len(candidates) >= 5:
                break

    def rank(e: str) -> int:
        local = e.split("@")[0]
        return 0 if local.startswith(EMAIL_FINDER_PRIORITY_PREFIXES) else 1

    candidates.sort(key=rank)
    return candidates[:5]


@api.post("/admin/backlinks/{pid}/find-email")
async def find_backlink_email(pid: str, user=Depends(current_staff)):
    prospect = await db.backlink_prospects.find_one({"id": pid})
    if not prospect:
        raise HTTPException(404, "Prospect introuvable")
    candidates = await _find_domain_emails(prospect["domain"])
    if candidates:
        await db.backlink_prospects.update_one({"id": pid}, {"$set": {"email": candidates[0]}})
    return {"candidates": candidates}


@api.post("/admin/backlinks/find-emails")
async def find_backlink_emails_bulk(user=Depends(current_staff)):
    prospects = await db.backlink_prospects.find({"$or": [{"email": ""}, {"email": {"$exists": False}}]}).to_list(1000)
    sem = asyncio.Semaphore(5)

    async def process(p):
        async with sem:
            candidates = await _find_domain_emails(p["domain"])
            if candidates:
                await db.backlink_prospects.update_one({"id": p["id"]}, {"$set": {"email": candidates[0]}})
            return bool(candidates)

    results = await asyncio.gather(*[process(p) for p in prospects], return_exceptions=True)
    found = sum(1 for r in results if r is True)
    return {"checked": len(prospects), "found": found}


@api.put("/admin/backlinks/{pid}")
async def update_backlink(pid: str, body: BacklinkProspectUpdate, user=Depends(current_staff)):
    patch = {k: v for k, v in body.model_dump().items() if v is not None}
    if not patch:
        return {"ok": True}
    r = await db.backlink_prospects.update_one({"id": pid}, {"$set": patch})
    if r.matched_count == 0:
        raise HTTPException(404, "Prospect introuvable")
    return {"ok": True}


@api.delete("/admin/backlinks/{pid}")
async def delete_backlink(pid: str, user=Depends(current_staff)):
    await db.backlink_prospects.delete_one({"id": pid})
    return {"ok": True}


def _backlink_request_email(domain: str, keywords: List[str], price: float, currency: str, target_url: str) -> str:
    kw_html = "".join(f"<li>{k}</li>" for k in keywords) if keywords else "<li>à définir ensemble</li>"
    price_txt = f"{price:.0f} {currency}" if price else "à discuter"
    body = f"""
    <p>Bonjour,</p>
    <p>Je me permets de vous contacter au nom de <strong>KAMISTREET</strong>, spécialiste des fatbikes et vélos électriques (Épinay-sur-Seine, France — <a href="https://kamistreet.fr">kamistreet.fr</a>).</p>
    <p>Votre site <strong>{html.escape(domain)}</strong> correspond bien à notre thématique, et nous souhaiterions vous proposer un partenariat de netlinking : l'ajout d'un lien vers notre site depuis l'une de vos pages, avec l'un des ancrages suivants :</p>
    <ul>{kw_html}</ul>
    <p>Lien à intégrer : <a href="{html.escape(target_url)}">{html.escape(target_url)}</a></p>
    <p>Nous proposons une rémunération de <strong>{price_txt}</strong> pour cet emplacement. N'hésitez pas à nous indiquer si cette offre vous convient ou si vous avez d'autres conditions.</p>
    <p>Au plaisir d'échanger avec vous,<br>L'équipe KAMISTREET</p>
    """
    return body.strip()


@api.post("/admin/backlinks/{pid}/request")
async def send_backlink_request(pid: str, body: BacklinkRequestIn, user=Depends(current_staff)):
    prospect = await db.backlink_prospects.find_one({"id": pid})
    if not prospect:
        raise HTTPException(404, "Prospect introuvable")

    subject = body.subject or f"Proposition de partenariat backlink — KAMISTREET x {prospect['domain']}"
    body_html = body.message or _backlink_request_email(prospect["domain"], body.keywords, body.price, body.currency, body.target_url)
    html_body = email_template(subject, body_html)

    status_code, detail = await send_email(body.email, "", subject, html_body, category="backlink")

    req = {
        "id": str(uuid.uuid4()),
        "prospect_id": pid,
        "domain": prospect["domain"],
        "to_email": body.email,
        "keywords": body.keywords,
        "price": body.price,
        "currency": body.currency,
        "target_url": body.target_url,
        "subject": subject,
        "status": "sent" if status_code < 400 else "failed",
        "error": "" if status_code < 400 else detail[:300],
        "created_at": now_iso(),
    }
    await db.backlink_requests.insert_one(req)

    if status_code < 400:
        await db.backlink_prospects.update_one({"id": pid}, {"$set": {"email": body.email, "status": "contacte"}})
    else:
        raise HTTPException(502, f"Échec de l'envoi: {detail[:200]}")

    return clean(req)


@api.get("/admin/backlinks/requests")
async def list_backlink_requests(user=Depends(current_staff)):
    reqs = await db.backlink_requests.find({}, {"_id": 0}).sort("created_at", -1).to_list(1000)
    emails = [r["to_email"] for r in reqs]
    replied_emails = set(await db.emails.distinct("from_email", {"direction": "received", "from_email": {"$in": emails}})) if emails else set()
    for r in reqs:
        r["replied"] = r["to_email"] in replied_emails
    return reqs


@api.put("/admin/backlinks/requests/{rid}/status")
async def update_backlink_request_status(rid: str, body: BacklinkRequestStatusIn, user=Depends(current_staff)):
    r = await db.backlink_requests.update_one({"id": rid}, {"$set": {"status": body.status}})
    if r.matched_count == 0:
        raise HTTPException(404, "Demande introuvable")
    return {"ok": True}


@api.get("/admin/stats")
async def admin_stats(user=Depends(current_staff)):
    total_products = await db.products.count_documents({})
    total_orders = await db.orders.count_documents({})
    total_paid = await db.orders.count_documents({"status": "paid"})
    total_blog = await db.blog.count_documents({})
    revenue_docs = await db.orders.find({"status": {"$in": ["paid", "shipped"]}}, {"total": 1, "_id": 0}).to_list(10000)
    revenue = sum(d.get("total", 0) for d in revenue_docs)
    return {
        "total_products": total_products,
        "total_orders": total_orders,
        "paid_orders": total_paid,
        "total_blog": total_blog,
        "revenue": round(revenue, 2),
    }


async def calculate_checkout(body: CheckoutIn):
    if not body.items:
        raise HTTPException(400, "Panier vide")
    total = 0.0
    priced_items = []
    line_items = []
    for it in body.items:
        if it.quantity < 1 or it.quantity > 99:
            raise HTTPException(400, "Quantité invalide")
        prod = await db.products.find_one({"id": it.product_id, "active": True}, {"_id": 0})
        if not prod:
            raise HTTPException(400, f"Produit introuvable: {it.product_id}")
        if prod.get("variations") and not it.variation_id:
            raise HTTPException(400, f"Veuillez choisir une variante (couleur/taille) pour « {prod['name']} »")
        unit_price = prod.get("sale_price") or prod["price"]
        if it.variation_id:
            variation = next((v for v in prod.get("variations", []) if v["id"] == it.variation_id), None)
            if not variation:
                raise HTTPException(400, "Variante introuvable")
            if not prod.get("preorder") and (variation.get("stock") or 0) <= 0:
                raise HTTPException(400, f"Cette variante de « {prod['name']} » est en rupture de stock")
            unit_price = variation.get("sale_price") or variation["price"]
        quantity = it.quantity
        bundle_quantity = int(prod.get("bundle_quantity") or 2)
        bundle_price = prod.get("bundle_price")
        use_bundle = bool(prod.get("bundle_enabled") and bundle_price is not None and bundle_price > 0)
        bundles = quantity // bundle_quantity if use_bundle else 0
        remainder = quantity - (bundles * bundle_quantity)
        if use_bundle and bundles:
            charged = (bundles * bundle_price) + (remainder * unit_price)
        else:
            charged = quantity * unit_price
        total += charged
        priced_items.append({**it.model_dump(), "price": round(charged / quantity, 2), "regular_price": unit_price})
        if bundles:
            line_items.append({"name": f"{prod['name']} (lot de {bundle_quantity})", "price": bundle_price, "quantity": bundles})
        if remainder:
            line_items.append({"name": prod["name"], "price": unit_price, "quantity": remainder})
        if not bundles and not remainder:
            line_items.append({"name": prod["name"], "price": unit_price, "quantity": quantity})

    subtotal = round(total, 2)
    discount = 0.0
    promo = None
    if body.promo_code:
        promo = await db.promos.find_one({"code": body.promo_code.strip().upper(), "active": True}, {"_id": 0})
        if not promo:
            raise HTTPException(400, "Code promo invalide ou inactif")
        if promo.get("expires_at"):
            try:
                if datetime.fromisoformat(promo["expires_at"].replace("Z", "+00:00")) <= datetime.now(timezone.utc):
                    raise HTTPException(400, "Code promo expiré")
            except ValueError:
                raise HTTPException(400, "Code promo mal configuré")
        if promo.get("max_uses") is not None and promo.get("uses", 0) >= promo["max_uses"]:
            raise HTTPException(400, "Code promo épuisé")
        if subtotal < promo.get("min_order", 0):
            raise HTTPException(400, f"Minimum de commande : {promo['min_order']:.2f} €")
        discount = subtotal * promo["value"] / 100 if promo["discount_type"] == "percent" else promo["value"]
        discount = min(round(discount, 2), subtotal)
        if promo.get("max_uses") is not None:
            await db.promos.update_one({"id": promo["id"], "uses": {"$lt": promo["max_uses"]}}, {"$inc": {"uses": 1}})

    return {"subtotal": subtotal, "discount": discount, "total": round(subtotal - discount, 2), "promo": promo, "items": priced_items, "line_items": line_items}


# ----------------------------- Checkout (Stripe) -----------------------------
@api.post("/checkout/session")
async def create_checkout_session(body: CheckoutIn):
    settings = await get_payment_settings()
    if not settings.get("stripe_enabled", True):
        raise HTTPException(400, "Le paiement par carte (Stripe) n'est pas activé")
    pricing = await calculate_checkout(body)
    line_items = [{
        "price_data": {
            "currency": "eur",
            "product_data": {"name": item["name"]},
            "unit_amount": int(round(item["price"] * 100)),
        },
        "quantity": item["quantity"],
    } for item in pricing["line_items"]]

    order_no = f"KS-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order_id = str(uuid.uuid4())
    order = {
        "id": order_id,
        "order_no": order_no,
        "items": pricing["items"],
        "customer_email": body.customer_email,
        "customer_name": body.customer_name,
        "shipping_address": body.shipping_address,
        "subtotal": pricing["subtotal"],
        "discount": pricing["discount"],
        "promo_code": body.promo_code,
        "total": pricing["total"],
        "status": "pending",
        "payment_status": "pending",
        "payment_provider": body.payment_provider or "stripe",
        "payment_option": body.payment_option or "standard",
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    session_args = {
        "mode": "payment",
        "line_items": line_items,
        "customer_email": body.customer_email,
        "success_url": f"{body.origin_url}/checkout/success?session_id={{CHECKOUT_SESSION_ID}}",
        "cancel_url": f"{body.origin_url}/checkout/cancel",
        "metadata": {"order_id": order_id, "order_no": order_no},
    }
    if pricing["discount"]:
        coupon = stripe.Coupon.create(amount_off=int(round(pricing["discount"] * 100)), currency="eur", duration="once")
        session_args["discounts"] = [{"coupon": coupon.id}]
    session = stripe.checkout.Session.create(**session_args)
    order["session_id"] = session.id
    await db.orders.insert_one(order)
    return {"checkout_url": session.url, "session_id": session.id, "order_no": order_no}


async def _notify_staff_new_order(order: dict):
    """Notifies every collaborator (admin + employee) that a purchase order (bon de commande) came in."""
    staff = await db.users.find({"role": {"$in": ["admin", "employee"]}}, {"_id": 0, "email": 1}).to_list(200)
    recipients = {s["email"] for s in staff if s.get("email")} or {ADMIN_EMAIL}
    for staff_email in recipients:
        await send_email(
            staff_email, "Kami Street",
            f"Nouveau bon de commande #{order['order_no']}",
            order_email_html(order, admin=True),
            category="order_notification",
        )


async def _mark_order_paid(session_id_field: str, session_id_value: str):
    await db.orders.update_one(
        {session_id_field: session_id_value, "payment_status": {"$ne": "paid"}},
        {"$set": {"payment_status": "paid", "status": "paid", "updated_at": now_iso()}},
    )
    order = await db.orders.find_one({session_id_field: session_id_value}, {"_id": 0})
    await send_email(order["customer_email"], order["customer_name"], f"Confirmation commande #{order['order_no']}", order_email_html(order), category="order_confirmation")
    await _notify_staff_new_order(order)
    await ensure_invoice_for_order(order)
    return order


@api.get("/checkout/status/{session_id}")
async def checkout_status(session_id: str):
    order = await db.orders.find_one({"session_id": session_id}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Order not found")
    if order.get("payment_status") != "paid":
        provider = order.get("provider", "stripe")
        try:
            if provider == "qonto":
                access_token = await get_qonto_access_token()
                async with httpx.AsyncClient(timeout=30) as c:
                    r = await c.get(
                        f"{QONTO_API_BASE}/v2/payment_links/{session_id}/payments",
                        headers=qonto_headers(access_token),
                    )
                    r.raise_for_status()
                    payments = r.json().get("payments", [])
                if any(p.get("status") == "paid" for p in payments):
                    order = await _mark_order_paid("session_id", session_id)
            elif provider == "mollie":
                async with httpx.AsyncClient(timeout=30) as c:
                    r = await c.get(
                        f"{MOLLIE_API_BASE}/payments/{order['mollie_payment_id']}",
                        headers={"Authorization": f"Bearer {MOLLIE_API_KEY}"},
                    )
                    r.raise_for_status()
                    payment = r.json()
                if payment.get("status") == "paid":
                    order = await _mark_order_paid("session_id", session_id)
            elif provider == "alma" and order.get("alma_payment_id"):
                async with httpx.AsyncClient(timeout=30) as c:
                    r = await c.get(
                        f"{ALMA_API_BASE_URL}/v1/payments/{order['alma_payment_id']}",
                        headers=alma_auth_headers(),
                    )
                    r.raise_for_status()
                    payment = r.json()
                # Alma considers the order fulfillable once installments are confirmed ("in_progress" or "paid").
                if payment.get("state") in {"in_progress", "paid"}:
                    order = await _mark_order_paid("session_id", session_id)
            else:
                s = stripe.checkout.Session.retrieve(session_id)
                if s.payment_status == "paid" or s.status == "complete":
                    order = await _mark_order_paid("session_id", session_id)
        except Exception as e:
            logging.error(f"Payment status sync err ({order.get('provider', 'stripe')}): {e}")
    return {
        "order_no": order["order_no"],
        "status": order["status"],
        "payment_status": order["payment_status"],
        "total": order["total"],
    }


@api.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    payload = await request.body()
    sig = request.headers.get("stripe-signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
    except Exception:
        raise HTTPException(400, "Invalid signature")
    obj = event["data"]["object"]
    t = event["type"]
    if t == "checkout.session.completed":
        order = await db.orders.find_one({"session_id": obj["id"]}, {"_id": 0})
        if order and order.get("payment_status") != "paid":
            await _mark_order_paid("session_id", obj["id"])
    return {"ok": True}


@api.post("/alma/webhook")
async def alma_webhook(request: Request):
    try:
        body = await request.json()
    except Exception:
        body = {}
    payment_id = body.get("id") or body.get("payment_id")
    if not payment_id:
        return {"ok": True}

    order = await db.orders.find_one({"alma_payment_id": payment_id}, {"_id": 0})
    if not order or order.get("payment_status") == "paid":
        return {"ok": True}

    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.get(f"{ALMA_API_BASE_URL}/v1/payments/{payment_id}", headers=alma_auth_headers())
            r.raise_for_status()
            payment = r.json()
    except Exception as e:
        logging.error(f"Alma webhook sync err: {e}")
        return {"ok": True}

    if payment.get("state") in {"in_progress", "paid"}:
        await _mark_order_paid("session_id", order["session_id"])
    return {"ok": True}


# ----------------------------- Checkout (Alma) -----------------------------
async def _create_alma_payment(body: CheckoutIn, order_no: str, total_cents: int, installments: int):
    if not ALMA_API_KEY or not ALMA_MERCHANT_ID:
        raise HTTPException(400, "Les identifiants Alma ne sont pas configurés")

    redirect_urls = build_alma_redirect_urls(body.origin_url, order_no)
    success_url = redirect_urls["success_url"]
    cancel_url = redirect_urls["cancel_url"]

    payload_candidates = [
        {
            "merchant_id": ALMA_MERCHANT_ID,
            "amount": total_cents,
            "currency": "EUR",
            "installments_count": installments,
            "order_id": order_no,
            "return_url": success_url,
            "cancel_url": cancel_url,
            "customer_email": body.customer_email,
        },
        {
            "purchase_amount": total_cents,
            "currency": "EUR",
            "installments_count": installments,
            "merchant_order_id": order_no,
            "return_url": success_url,
            "cancel_url": cancel_url,
            "customer_email": body.customer_email,
        },
        {
            "amount": total_cents,
            "currency": "EUR",
            "merchant_id": ALMA_MERCHANT_ID,
            "transaction_id": order_no,
            "installments_count": installments,
            "return_url": success_url,
            "cancel_url": cancel_url,
        },
    ]
    alma_key_scheme = "Alma-Live-Key" if ALMA_API_MODE == "live" else "Alma-Sandbox-Key"
    header_candidates = [
        {"Authorization": f"{alma_key_scheme} {ALMA_API_KEY}", "Accept": "application/json", "Content-Type": "application/json"},
        {"Authorization": f"Bearer {ALMA_API_KEY}", "Accept": "application/json", "Content-Type": "application/json"},
        {"X-Api-Key": ALMA_API_KEY, "Accept": "application/json", "Content-Type": "application/json"},
        {"Authorization": f"AlmaApiKey {ALMA_API_KEY}", "Accept": "application/json", "Content-Type": "application/json"},
    ]
    endpoints = [
        f"{ALMA_API_BASE_URL}/v1/payments",
    ]

    last_error = None
    for endpoint in endpoints:
        for headers in header_candidates:
            for payload in payload_candidates:
                try:
                    async with httpx.AsyncClient(timeout=30) as c:
                        r = await c.post(endpoint, headers=headers, json=payload)
                        if r.status_code < 400:
                            try:
                                data = r.json()
                            except Exception:
                                data = {}
                            checkout_url = None
                            if isinstance(data, dict):
                                for key in ("checkout_url", "checkoutUrl", "url", "payment_url", "redirect_url", "href"):
                                    value = data.get(key)
                                    if isinstance(value, str) and value:
                                        checkout_url = value
                                        break
                                if not checkout_url:
                                    for nested_key in ("data", "payment", "checkout", "response", "transaction"):
                                        nested = data.get(nested_key)
                                        if isinstance(nested, dict):
                                            for key in ("checkout_url", "checkoutUrl", "url", "payment_url", "redirect_url", "href"):
                                                value = nested.get(key)
                                                if isinstance(value, str) and value:
                                                    checkout_url = value
                                                    break
                                        if checkout_url:
                                            break
                            if checkout_url:
                                payment_id = data.get("id") if isinstance(data, dict) else None
                                return checkout_url, payment_id
                        last_error = f"{endpoint} -> {r.status_code}: {r.text[:400]}"
                except Exception as exc:
                    last_error = f"{endpoint} -> {exc}"

    detail = last_error or "aucune URL de checkout retournée"
    logging.error("Alma checkout failed: %s", detail)
    raise HTTPException(
        502,
        f"Échec de création du paiement Alma. Vérifiez la clé API Alma, l’ID marchand et l’activation du compte dans le dashboard Alma. Détail: {detail}",
    )


@api.get("/admin/alma/diagnostic")
async def alma_diagnostic(user=Depends(current_admin)):
    def describe(value: str) -> Dict[str, Any]:
        return {
            "length": len(value),
            "prefix": value[:8] if value else "",
            "suffix": value[-4:] if value else "",
            "has_leading_or_trailing_whitespace": value != value.strip(),
        }
    return {
        "mode": ALMA_API_MODE,
        "base_url": ALMA_API_BASE_URL,
        "api_key": describe(os.environ.get("ALMA_API_KEY", "")),
        "merchant_id": describe(os.environ.get("ID_ALMA_MERCHANT", "")),
    }


@api.post("/checkout/alma-session")
async def create_alma_checkout(body: CheckoutIn):
    settings = await get_payment_settings()
    if not settings.get("alma_enabled"):
        raise HTTPException(400, "Le paiement en plusieurs fois Alma n'est pas activé")
    pricing = await calculate_checkout(body)
    if pricing["total"] < 300:
        raise HTTPException(400, "Le paiement en plusieurs fois Alma est disponible à partir de 300 €")

    payment_option = body.payment_option or "standard"
    installments = 3
    if payment_option != "standard":
        if not payment_option.startswith("alma-"):
            raise HTTPException(400, "Option de paiement Alma invalide")
        installments = int(payment_option.replace("alma-", "").replace("x", ""))
        if installments not in {3, 4, 6, 10, 12}:
            raise HTTPException(400, "Le nombre de mensualités Alma doit être compris entre 3 et 12")

    order_no = f"KS-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order_id = str(uuid.uuid4())
    order = {
        "id": order_id,
        "order_no": order_no,
        "items": pricing["items"],
        "customer_email": body.customer_email,
        "customer_name": body.customer_name,
        "shipping_address": body.shipping_address,
        "subtotal": pricing["subtotal"],
        "discount": pricing["discount"],
        "promo_code": body.promo_code,
        "total": pricing["total"],
        "status": "pending",
        "payment_status": "pending",
        "provider": "alma",
        "payment_provider": "alma",
        "payment_option": payment_option,
        "installments": installments,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    total_cents = int(round(pricing["total"] * 100))
    checkout_url, alma_payment_id = await _create_alma_payment(body, order_no, total_cents, installments)
    order["session_id"] = order_no
    order["alma_payment_id"] = alma_payment_id
    await db.orders.insert_one(order)
    return {"checkout_url": checkout_url, "session_id": order_no, "order_no": order_no}


@api.post("/checkout/qonto-session")
async def create_qonto_checkout(body: CheckoutIn):
    settings = await get_payment_settings()
    if not settings.get("qonto_enabled"):
        raise HTTPException(400, "Le paiement par carte (Qonto) n'est pas activé")
    pricing = await calculate_checkout(body)
    items = []
    for item in pricing["line_items"]:
        items.append(
            {
                "title": item["name"][:255],
                "type": "good",
                "quantity": item["quantity"],
                "unit_price": {"value": f"{item['price']:.2f}", "currency": "EUR"},
                "vat_rate": settings.get("qonto_vat_rate", "20.0"),
            }
        )
    if pricing["discount"]:
        items.append({"title": "Remise code promo", "type": "discount", "quantity": 1, "unit_price": {"value": f"{-pricing['discount']:.2f}", "currency": "EUR"}, "vat_rate": settings.get("qonto_vat_rate", "20.0")})

    order_no = f"KS-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order_id = str(uuid.uuid4())

    access_token = await get_qonto_access_token()
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(
            f"{QONTO_API_BASE}/v2/payment_links",
            headers=qonto_headers(access_token),
            json={"payment_link": {"items": items, "reusable": False, "potential_payment_methods": ["credit_card"]}},
        )
        if r.status_code >= 400:
            raise HTTPException(502, f"Erreur Qonto: {r.status_code} {r.text[:200]}")
        link = r.json()["payment_link"]

    order = {
        "id": order_id,
        "order_no": order_no,
        "items": pricing["items"],
        "customer_email": body.customer_email,
        "customer_name": body.customer_name,
        "shipping_address": body.shipping_address,
        "subtotal": pricing["subtotal"],
        "discount": pricing["discount"],
        "promo_code": body.promo_code,
        "total": pricing["total"],
        "status": "pending",
        "payment_status": "pending",
        "provider": "qonto",
        "session_id": link["id"],
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.orders.insert_one(order)
    return {"checkout_url": link["url"], "session_id": link["id"], "order_no": order_no}


@api.post("/qonto/webhook")
async def qonto_webhook(request: Request):
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(400, "Invalid payload")
    payment_link_id = (payload.get("data") or {}).get("payment_link_id")
    if not payment_link_id:
        return {"ok": True}
    order = await db.orders.find_one({"session_id": payment_link_id}, {"_id": 0})
    if not order or order.get("payment_status") == "paid":
        return {"ok": True}
    # Re-verify server-side against Qonto's API rather than trusting the webhook payload directly
    try:
        access_token = await get_qonto_access_token()
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.get(
                f"{QONTO_API_BASE}/v2/payment_links/{payment_link_id}/payments",
                headers=qonto_headers(access_token),
            )
            r.raise_for_status()
            payments = r.json().get("payments", [])
        if any(p.get("status") == "paid" for p in payments):
            await _mark_order_paid("session_id", payment_link_id)
    except Exception as e:
        logging.error(f"Qonto webhook sync err: {e}")
    return {"ok": True}


# ----------------------------- Checkout (Mollie, direct API key) -----------------------------
@api.post("/checkout/mollie-session")
async def create_mollie_checkout(body: CheckoutIn):
    settings = await get_payment_settings()
    if not settings.get("mollie_enabled") or not MOLLIE_API_KEY:
        raise HTTPException(400, "Le paiement par carte (Mollie) n'est pas activé")
    pricing = await calculate_checkout(body)

    order_no = f"KS-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order_id = str(uuid.uuid4())

    payment_payload = {
        "amount": {"currency": "EUR", "value": f"{pricing['total']:.2f}"},
        "description": f"Commande {order_no} — Kami Street",
        "redirectUrl": f"{body.origin_url}/checkout/success?session_id={order_id}",
        "metadata": {"order_id": order_id, "order_no": order_no},
    }
    if body.payment_option == "klarna":
        payment_payload["method"] = "klarna"
        payment_payload["billingAddress"] = {
            "streetAndNumber": body.shipping_address.get("line1", ""),
            "city": body.shipping_address.get("city", ""),
            "postalCode": body.shipping_address.get("postal_code", ""),
            "country": "FR",
            "email": body.customer_email,
            "givenName": (body.customer_name or "").split(" ")[0] or body.customer_name,
            "familyName": " ".join((body.customer_name or "").split(" ")[1:]) or body.customer_name,
        }
        vat_rate = 20.0
        discount_ratio = (pricing["discount"] / pricing["subtotal"]) if pricing["subtotal"] else 0.0
        lines = []
        lines_total = 0.0
        for item in pricing["line_items"]:
            gross = round(item["price"] * item["quantity"], 2)
            total_amount = round(gross * (1 - discount_ratio), 2)
            vat_amount = round(total_amount - (total_amount / (1 + vat_rate / 100)), 2)
            lines_total += total_amount
            lines.append({
                "description": item["name"],
                "quantity": item["quantity"],
                "unitPrice": {"currency": "EUR", "value": f"{item['price']:.2f}"},
                "totalAmount": {"currency": "EUR", "value": f"{total_amount:.2f}"},
                "vatRate": f"{vat_rate:.2f}",
                "vatAmount": {"currency": "EUR", "value": f"{vat_amount:.2f}"},
            })
        # Mollie requires the sum of line totals to exactly match the payment amount; push any rounding remainder onto the last line.
        rounding_remainder = round(pricing["total"] - lines_total, 2)
        if lines and rounding_remainder:
            last = lines[-1]
            adjusted = round(float(last["totalAmount"]["value"]) + rounding_remainder, 2)
            last["totalAmount"]["value"] = f"{adjusted:.2f}"
            last["vatAmount"]["value"] = f"{round(adjusted - (adjusted / (1 + vat_rate / 100)), 2):.2f}"
        payment_payload["lines"] = lines
    # Mollie rejects webhookUrl values it can't reach from the internet (e.g. localhost in dev).
    # /checkout/status already re-verifies against Mollie's API as a fallback, so this is safe to omit locally.
    if not re.search(r"localhost|127\.0\.0\.1", BACKEND_URL):
        payment_payload["webhookUrl"] = f"{BACKEND_URL}/api/mollie/webhook"

    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(
            f"{MOLLIE_API_BASE}/payments",
            headers={"Authorization": f"Bearer {MOLLIE_API_KEY}", "Content-Type": "application/json"},
            json=payment_payload,
        )
        if r.status_code >= 400:
            raise HTTPException(502, f"Erreur Mollie: {r.status_code} {r.text[:200]}")
        payment = r.json()

    order = {
        "id": order_id,
        "order_no": order_no,
        "items": pricing["items"],
        "customer_email": body.customer_email,
        "customer_name": body.customer_name,
        "shipping_address": body.shipping_address,
        "subtotal": pricing["subtotal"],
        "discount": pricing["discount"],
        "promo_code": body.promo_code,
        "total": pricing["total"],
        "status": "pending",
        "payment_status": "pending",
        "provider": "mollie",
        "payment_option": body.payment_option or "standard",
        "session_id": order_id,
        "mollie_payment_id": payment["id"],
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.orders.insert_one(order)
    return {"checkout_url": payment["_links"]["checkout"]["href"], "session_id": order_id, "order_no": order_no}


@api.post("/mollie/webhook")
async def mollie_webhook(request: Request):
    form = await request.form()
    payment_id = form.get("id")
    if not payment_id:
        return {"ok": True}
    order = await db.orders.find_one({"mollie_payment_id": payment_id}, {"_id": 0})
    if not order or order.get("payment_status") == "paid":
        return {"ok": True}
    # Re-verify server-side against Mollie's API rather than trusting the webhook call alone
    try:
        async with httpx.AsyncClient(timeout=30) as c:
            r = await c.get(
                f"{MOLLIE_API_BASE}/payments/{payment_id}",
                headers={"Authorization": f"Bearer {MOLLIE_API_KEY}"},
            )
            r.raise_for_status()
            payment = r.json()
        if payment.get("status") == "paid":
            await _mark_order_paid("session_id", order["session_id"])
    except Exception as e:
        logging.error(f"Mollie webhook sync err: {e}")
    return {"ok": True}


# ----------------------------- Migration (WooCommerce + WP) -----------------------------
async def _woo_get(path: str, params: dict = None):
    url = f"{WP_BASE}/wp-json/wc/v3/{path}"
    async with httpx.AsyncClient(timeout=60, auth=(WOO_KEY, WOO_SECRET), follow_redirects=True) as c:
        r = await c.get(url, params=params or {})
        r.raise_for_status()
        return r.json()


def _woo_money(value) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


async def _wp_get(path: str, params: dict = None, auth: bool = True):
    url = f"{WP_BASE}/wp-json/wp/v2/{path}"
    kwargs = {"timeout": 60, "follow_redirects": True}
    if auth:
        kwargs["auth"] = (WP_USER, WP_APP_PWD.replace(" ", ""))
    headers = {"User-Agent": "KamiStreet-Migration/1.0 (+https://kamistreet.fr)"}
    async with httpx.AsyncClient(**kwargs) as c:
        r = await c.get(url, params=params or {}, headers=headers)
        r.raise_for_status()
        return r.json()


ALLOWED_IMAGE_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
SUPABASE_STORAGE_BUCKET = "images"


async def upload_to_supabase_storage(contents: bytes, content_type: str, filename: str) -> str:
    """Uploads raw image bytes to the Supabase Storage "images" bucket and returns its
    public URL. Images used to go to MongoDB (GridFS), but that's a 512MB-quota shared
    cluster that also holds all application data — a batch of image uploads filled it
    and blocked every write on the site (orders included). Object storage is the right
    place for binary blobs; the database should hold references to them, not the bytes."""
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else content_type.split("/")[-1]).lower()
    path = f"{uuid.uuid4()}.{ext}"
    headers = {
        "Authorization": f"Bearer {SUPABASE_ANON_KEY}",
        "apikey": SUPABASE_ANON_KEY,
        "Content-Type": content_type,
    }
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{SUPABASE_URL}/storage/v1/object/{SUPABASE_STORAGE_BUCKET}/{path}", headers=headers, content=contents)
        if r.status_code >= 400:
            raise HTTPException(502, f"Erreur upload Supabase Storage: {r.status_code} {r.text[:200]}")
    return f"{SUPABASE_URL}/storage/v1/object/public/{SUPABASE_STORAGE_BUCKET}/{path}"


async def mirror_image_to_supabase(url: Optional[str]) -> Optional[str]:
    """Downloads a WordPress-hosted image and re-uploads it to Supabase Storage, caching
    the WP-URL -> Supabase-URL mapping in `image_mirror_cache` so it survives restarts.
    sync_woo/sync_wp run on an automatic loop (WC_SYNC_INTERVAL_MINUTES, default 30min)
    and used to write WooCommerce/WordPress's raw image src straight into our documents
    on every run — silently reverting any migrated-to-Supabase image back to the WP host
    a few minutes later. Routing every synced image through this closes that loop: once
    an image is mirrored, every future sync reuses the cached Supabase URL instead of
    writing the WP one back."""
    if not url or not url.startswith(WP_BASE):
        return url
    cached = await db.image_mirror_cache.find_one({"source_url": url}, {"_id": 0, "mirrored_url": 1})
    if cached:
        return cached["mirrored_url"]
    try:
        async with httpx.AsyncClient(timeout=30) as hc:
            r = await hc.get(url)
            r.raise_for_status()
            content_type = r.headers.get("content-type", "").split(";")[0].strip().lower()
            if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
                return url
            new_url = await upload_to_supabase_storage(r.content, content_type, url.rsplit("/", 1)[-1] or "image")
        await db.image_mirror_cache.update_one(
            {"source_url": url}, {"$set": {"source_url": url, "mirrored_url": new_url}}, upsert=True
        )
        return new_url
    except Exception as e:
        logging.warning(f"mirror_image_to_supabase failed for {url}: {e}")
        return url


async def mirror_content_images(content: Optional[str]) -> Optional[str]:
    """Same as mirror_image_to_supabase but for every <img src> inside a WP post's HTML
    content, and strips srcset/sizes (WP's responsive size variants) since those aren't
    mirrored and would otherwise still point the browser at the WP host for some widths."""
    if not content:
        return content
    urls = {m.group(1) for m in re.finditer(r'<img[^>]+src=["\']([^"\']+)["\']', content)}
    new_content = content
    for old_url in urls:
        if old_url.startswith(WP_BASE):
            new_url = await mirror_image_to_supabase(old_url)
            if new_url != old_url:
                new_content = new_content.replace(old_url, new_url)
    new_content = re.sub(r'\s+srcset=["\'][^"\']*["\']', '', new_content)
    new_content = re.sub(r'\s+sizes=["\'][^"\']*["\']', '', new_content)
    return new_content


@api.post("/admin/uploads/image")
async def upload_product_image(file: UploadFile = File(...), user=Depends(current_staff)):
    """Uploads the image to Supabase Storage and returns its public URL."""
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
        raise HTTPException(400, "Formats acceptés : JPG, PNG, WebP")
    contents = await file.read()
    if len(contents) > 8 * 1024 * 1024:
        raise HTTPException(400, "Image trop volumineuse (max 8 Mo)")
    if len(contents) == 0:
        raise HTTPException(400, "Fichier vide")

    url = await upload_to_supabase_storage(contents, content_type, file.filename or "image")
    return {"url": url}


@api.post("/admin/sync/woocommerce")
async def sync_woo(user=Depends(current_staff)):
    """Idempotent: uses woo_id as unique key, upserts."""
    if not WOO_SYNC_ENABLED:
        raise HTTPException(400, "La synchronisation WooCommerce est désactivée")
    imported = 0
    page = 1
    try:
        # Categories first
        cats = await _woo_get("products/categories", {"per_page": 100})
        cat_by_woo_id = {c["id"]: c for c in cats}
        for c in cats:
            parent_woo_id = c.get("parent") or 0
            parent_slug = cat_by_woo_id.get(parent_woo_id, {}).get("slug") if parent_woo_id else None
            await db.categories.update_one(
                {"woo_id": c["id"]},
                {"$set": {
                    "id": str(c["id"]),
                    "woo_id": c["id"],
                    "name": c["name"],
                    "slug": c["slug"],
                    "count": c.get("count", 0),
                    "image": await mirror_image_to_supabase((c.get("image") or {}).get("src")),
                    "description": c.get("description", ""),
                    "parent_woo_id": parent_woo_id,
                    "parent_slug": parent_slug,
                }},
                upsert=True,
            )

        # Brands
        try:
            brands = await _woo_get("products/brands", {"per_page": 100})
            for b in brands:
                await db.brands.update_one(
                    {"woo_id": b["id"]},
                    {"$set": {
                        "id": str(b["id"]),
                        "woo_id": b["id"],
                        "name": b["name"],
                        "slug": b["slug"],
                        "count": b.get("count", 0),
                        "image": await mirror_image_to_supabase((b.get("image") or {}).get("src")),
                        "description": b.get("description", ""),
                    }},
                    upsert=True,
                )
        except httpx.HTTPStatusError:
            pass  # brands taxonomy not available on this store

        # Products (paginated)
        while True:
            items = await _woo_get("products", {"per_page": 100, "page": page, "status": "any"})
            if not items:
                break
            for p in items:
                existing_product = await db.products.find_one({"woo_id": p["id"]}, {"_id": 0, "price": 1, "sale_price": 1, "featured": 1, "stock": 1, "preorder": 1})
                regular_price = _woo_money(p.get("regular_price"))
                current_price = _woo_money(p.get("price"))
                if regular_price is None:
                    regular_price = _woo_money((existing_product or {}).get("price")) or current_price or 0.0
                # sale_price is managed manually from the KamiStreet dashboard (promos) once a product
                # exists locally: never let WooCommerce's own sale_price overwrite it on sync.
                sale_price = (existing_product or {}).get("sale_price") if existing_product is not None else _woo_money(p.get("sale_price"))
                variations = []
                if p.get("type") == "variable" and p.get("variations"):
                    try:
                        vlist = await _woo_get(f"products/{p['id']}/variations", {"per_page": 100})
                        for v in vlist:
                            variation_regular_price = _woo_money(v.get("regular_price")) or _woo_money(v.get("price")) or 0.0
                            variations.append({
                                "id": str(v["id"]),
                                "name": " / ".join(a.get("option", "") for a in v.get("attributes", [])) or v.get("sku", ""),
                                "price": variation_regular_price,
                                "regular_price": variation_regular_price,
                                "sale_price": _woo_money(v.get("sale_price")),
                                "stock": v.get("stock_quantity") or 0,
                                "attributes": {a.get("name", ""): a.get("option", "") for a in v.get("attributes", [])},
                                "image": await mirror_image_to_supabase((v.get("image") or {}).get("src")),
                            })
                    except Exception as e:
                        logging.warning(f"variations err {p['id']}: {e}")

                meta = {m.get("key"): m.get("value") for m in p.get("meta_data", []) if m.get("key")}
                doc = {
                    "id": str(p["id"]),
                    "woo_id": p["id"],
                    "name": p["name"],
                    "slug": p["slug"] or slugify(p["name"]),
                    "description": strip_html(p.get("description", "")),
                    "short_description": strip_html(p.get("short_description", "")),
                    "price": regular_price,
                    "regular_price": regular_price,
                    "sale_price": sale_price,
                    "stock": (existing_product or {}).get("stock") if existing_product is not None else (p.get("stock_quantity") or 0),
                    "sku": p.get("sku") or "",
                    "categories": [c["slug"] for c in p.get("categories", [])],
                    "brands": [b["slug"] for b in p.get("brands", [])],
                    "images": [await mirror_image_to_supabase(img["src"]) for img in p.get("images", []) if img.get("src")],
                    "variations": variations,
                    "featured": (existing_product or {}).get("featured", p.get("featured", False)),
                    "preorder": (existing_product or {}).get("preorder") if existing_product is not None else bool(meta.get("_imooving_source_id")),
                    "active": p.get("status") == "publish",
                    "wc_status": p.get("status"),
                    "updated_at": now_iso(),
                }
                await db.products.update_one({"woo_id": p["id"]}, {"$set": doc}, upsert=True)
                imported += 1
            if len(items) < 100:
                break
            page += 1
        return {"imported": imported, "status": "ok"}
    except httpx.HTTPStatusError as e:
        raise HTTPException(500, f"Woo API error: {e.response.status_code} {e.response.text[:200]}")


WC_ORDER_STATUS_MAP = {
    "pending": "pending",
    "on-hold": "pending",
    "processing": "paid",
    "completed": "shipped",
    "cancelled": "cancelled",
    "refunded": "cancelled",
    "failed": "cancelled",
    "trash": "cancelled",
}


@api.post("/admin/sync/woocommerce-orders")
async def sync_woo_orders(user=Depends(current_staff)):
    """Imports existing WooCommerce orders (placed on the old site) so they show up
    alongside orders placed through this storefront. Idempotent: keyed by woo_order_id."""
    if not WOO_SYNC_ENABLED:
        raise HTTPException(400, "La synchronisation WooCommerce est désactivée")
    imported = 0
    page = 1
    try:
        while True:
            items = await _woo_get("orders", {"per_page": 100, "page": page, "orderby": "date", "order": "desc"})
            if not items:
                break
            for o in items:
                billing = o.get("billing") or {}
                shipping = o.get("shipping") or billing
                customer_name = " ".join(filter(None, [billing.get("first_name"), billing.get("last_name")])).strip() or "Client WooCommerce"
                doc = {
                    "id": f"wc-{o['id']}",
                    "woo_order_id": o["id"],
                    "order_no": o.get("number") and f"WC-{o['number']}" or f"WC-{o['id']}",
                    "items": [
                        {
                            "product_id": str(li.get("product_id", "")),
                            "variation_id": str(li["variation_id"]) if li.get("variation_id") else None,
                            "name": li.get("name", ""),
                            # WooCommerce's "price" is HT (excl. tax); the rest of the app treats item
                            # prices as TTC, so derive the TTC unit price from total + total_tax.
                            "price": round(
                                (float(li.get("total") or 0) + float(li.get("total_tax") or 0)) / (li.get("quantity") or 1),
                                2,
                            ),
                            "quantity": li.get("quantity", 1),
                            "image": await mirror_image_to_supabase((li.get("image") or {}).get("src")),
                        }
                        for li in o.get("line_items", [])
                    ],
                    "customer_email": billing.get("email") or "",
                    "customer_name": customer_name,
                    "shipping_address": {
                        "line1": shipping.get("address_1", ""),
                        "city": shipping.get("city", ""),
                        "postal_code": shipping.get("postcode", ""),
                        "country": shipping.get("country", ""),
                    },
                    "total": float(o.get("total") or 0),
                    "status": WC_ORDER_STATUS_MAP.get(o.get("status"), "pending"),
                    "payment_status": "paid" if o.get("status") in ("processing", "completed") else "pending",
                    "provider": "woocommerce",
                    "created_at": o.get("date_created") or now_iso(),
                    "updated_at": now_iso(),
                }
                await db.orders.update_one({"woo_order_id": o["id"]}, {"$set": doc}, upsert=True)
                imported += 1
                if doc["payment_status"] == "paid":
                    await ensure_invoice_for_order(doc)
            if len(items) < 100:
                break
            page += 1
        return {"imported": imported, "status": "ok"}
    except httpx.HTTPStatusError as e:
        raise HTTPException(500, f"Woo orders API error: {e.response.status_code} {e.response.text[:200]}")


@api.post("/admin/sync/wordpress")
async def sync_wp(user=Depends(current_staff)):
    imported = 0
    page = 1
    try:
        while True:
            posts = await _wp_get("posts", {"per_page": 50, "page": page, "_embed": 1})
            if not posts:
                break
            for p in posts:
                featured = None
                emb = (p.get("_embedded") or {}).get("wp:featuredmedia") or []
                if emb and emb[0].get("source_url"):
                    featured = await mirror_image_to_supabase(emb[0]["source_url"])
                doc = {
                    "id": str(p["id"]),
                    "wp_id": p["id"],
                    "title": decode_html((p.get("title") or {}).get("rendered", "")),
                    "slug": p.get("slug"),
                    "content": corriger_liens(await mirror_content_images((p.get("content") or {}).get("rendered", ""))),
                    "excerpt": strip_html((p.get("excerpt") or {}).get("rendered", "")),
                    "featured_image": featured,
                    "categories": [],
                    "published": p.get("status") == "publish",
                    "published_at": p.get("date"),
                }
                await db.blog.update_one({"wp_id": p["id"]}, {"$set": doc}, upsert=True)
                imported += 1
            if len(posts) < 50:
                break
            page += 1
        return {"imported": imported, "status": "ok"}
    except httpx.HTTPStatusError as e:
        raise HTTPException(500, f"WP API error: {e.response.status_code} {e.response.text[:200]}")


@api.post("/admin/sync/media")
async def sync_media(user=Depends(current_staff)):
    """Fetches media from WP and creates default banners if none exist."""
    try:
        media = await _wp_get("media", {"per_page": 20, "media_type": "image"})
        added = 0
        existing = await db.banners.count_documents({})
        if existing == 0:
            for i, m in enumerate(media[:3]):
                src = m.get("source_url")
                if not src:
                    continue
                default_titles = ["FATBIKES × ACCESSOIRES ÉLECTRIQUES", "KAMI STREET — NEW DROP", "RIDE THE CITY"]
                await db.banners.insert_one({
                    "id": str(uuid.uuid4()),
                    "wp_media_id": m["id"],
                    "title": default_titles[i % len(default_titles)],
                    "subtitle": "La collection Kami Street. Fatbikes, scooters, trottinettes & accessoires pour rouler électrique.",
                    "image": src,
                    "cta_text": "Explorer la collection",
                    "cta_link": "/shop",
                    "active": True,
                    "order": i,
                })
                added += 1
        return {"media_count": len(media), "banners_added": added}
    except httpx.HTTPStatusError as e:
        raise HTTPException(500, f"WP media err: {e.response.status_code}")


@api.post("/admin/sync/all")
async def sync_all(user=Depends(current_staff)):
    if WOO_SYNC_ENABLED:
        woo = await sync_woo(user)
        orders = await sync_woo_orders(user)
    else:
        woo = {"imported": 0, "status": "disabled"}
        orders = {"imported": 0, "status": "disabled"}
    wp = await sync_wp(user)
    media = await sync_media(user)
    await db.settings.update_one(
        {"id": "sync_status"},
        {"$set": {
            "id": "sync_status",
            "last_sync_at": now_iso(),
            "last_sync_ok": True,
            "woocommerce_imported": woo.get("imported", 0),
            "orders_imported": orders.get("imported", 0),
            "wordpress_imported": wp.get("imported", 0),
        }},
        upsert=True,
    )
    return {"woocommerce": woo, "orders": orders, "wordpress": wp, "media": media}


@api.post("/admin/migrate/image-domain")
async def migrate_image_domain(old_domain: str = "kamistreet.fr", user=Depends(current_staff)):
    """Rewrites stored image URLs that still point at an old domain to the current WORDPRESS_SITE_K host
    (e.g. after moving WooCommerce/WordPress to a new hosting domain)."""
    new_base = WP_BASE
    domain = old_domain.strip().rstrip("/")
    for prefix in ("https://", "http://"):
        if domain.startswith(prefix):
            domain = domain[len(prefix):]
            break
    old_pattern = re.compile(r"https?://" + re.escape(domain))

    updated = {"products": 0, "categories": 0, "brands": 0}

    async for p in db.products.find({}, {"_id": 0}):
        changed = False
        images = p.get("images") or []
        new_images = [old_pattern.sub(new_base, url) for url in images]
        if new_images != images:
            changed = True
        variations = p.get("variations") or []
        new_variations = []
        for v in variations:
            if v.get("image"):
                new_img = old_pattern.sub(new_base, v["image"])
                if new_img != v["image"]:
                    changed = True
                v = {**v, "image": new_img}
            new_variations.append(v)
        if changed:
            await db.products.update_one({"id": p["id"]}, {"$set": {"images": new_images, "variations": new_variations}})
            updated["products"] += 1

    for coll_name in ("categories", "brands"):
        coll = getattr(db, coll_name)
        async for doc in coll.find({}, {"_id": 0}):
            image = doc.get("image")
            if image:
                new_image = old_pattern.sub(new_base, image)
                if new_image != image:
                    await coll.update_one({"id": doc["id"]}, {"$set": {"image": new_image}})
                    updated[coll_name] += 1

    return {"ok": True, "new_base": new_base, "updated": updated}


async def _migrate_image_url(client: httpx.AsyncClient, url: str, cache: dict) -> str:
    """Downloads one externally-hosted image and re-uploads it to Supabase Storage,
    returning the new public URL (or the original URL unchanged on any failure, so a
    single broken/missing image never blocks the rest of the migration)."""
    if url in cache:
        return cache[url]
    if not url.startswith(WP_BASE):
        cache[url] = url
        return url
    try:
        r = await client.get(url, timeout=30)
        r.raise_for_status()
        content_type = r.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type not in ALLOWED_IMAGE_CONTENT_TYPES:
            cache[url] = url
            return url
        new_url = await upload_to_supabase_storage(r.content, content_type, url.rsplit("/", 1)[-1] or "image")
        cache[url] = new_url
        return new_url
    except Exception:
        cache[url] = url
        return url


@api.post("/admin/migrate/images-to-db")
async def migrate_images_to_db(user=Depends(current_staff)):
    """Downloads every image still hosted on the WordPress site (WP_BASE) and re-uploads
    it to Supabase Storage (the same bucket /admin/uploads/image now writes to),
    rewriting every reference so the site no longer depends on that external host
    staying up. Covers product images/variations, category/brand images, and blog
    featured images + any <img> tags inline in article content.
    Runs with limited concurrency (not asyncio.gather-all-at-once) — a prior version of
    this that fired every upload concurrently filled the (separate, MongoDB-side) image
    store fast enough to blow through a shared cluster's storage quota before the loop
    could even finish; Supabase Storage removes that specific risk, but there's no
    reason to hammer the WP host with unbounded concurrent downloads either."""
    cache: dict = {}
    updated = {"products": 0, "categories": 0, "brands": 0, "blog": 0}

    async with httpx.AsyncClient() as client:
        async for p in db.products.find({}, {"_id": 0}):
            changed = False
            images = p.get("images") or []
            new_images = [await _migrate_image_url(client, u, cache) for u in images]
            if new_images != images:
                changed = True
            variations = p.get("variations") or []
            new_variations = []
            for v in variations:
                if v.get("image"):
                    new_img = await _migrate_image_url(client, v["image"], cache)
                    if new_img != v["image"]:
                        changed = True
                    v = {**v, "image": new_img}
                new_variations.append(v)
            if changed:
                await db.products.update_one({"id": p["id"]}, {"$set": {"images": new_images, "variations": new_variations}})
                updated["products"] += 1

        for coll_name in ("categories", "brands"):
            coll = getattr(db, coll_name)
            async for doc in coll.find({}, {"_id": 0}):
                image = doc.get("image")
                if image:
                    new_image = await _migrate_image_url(client, image, cache)
                    if new_image != image:
                        await coll.update_one({"id": doc["id"]}, {"$set": {"image": new_image}})
                        updated[coll_name] += 1

        async for b in db.blog.find({}, {"_id": 0}):
            changed = False
            featured = b.get("featured_image")
            new_featured = featured
            if featured:
                new_featured = await _migrate_image_url(client, featured, cache)
                if new_featured != featured:
                    changed = True

            content = b.get("content") or ""
            content_urls = {m.group(1) for m in re.finditer(r'<img[^>]+src=["\']([^"\']+)["\']', content)}
            new_content = content
            for old_url in content_urls:
                new_url = await _migrate_image_url(client, old_url, cache)
                if new_url != old_url:
                    new_content = new_content.replace(old_url, new_url)
                    changed = True

            if changed:
                await db.blog.update_one({"id": b["id"]}, {"$set": {"featured_image": new_featured, "content": new_content}})
                updated["blog"] += 1

    return {"ok": True, "updated": updated, "images_processed": len(cache)}


@api.get("/admin/sync/status")
async def sync_status(user=Depends(current_staff)):
    doc = await db.settings.find_one({"id": "sync_status"}, {"_id": 0})
    return doc or {"last_sync_at": None, "last_sync_ok": None}


# ----------------------------- GS1 GTIN allocation -----------------------------
# A GTIN isn't fetched from a remote API: GS1 has no "create a GTIN" endpoint. It's a
# deterministic local computation from the company prefix GS1 assigned us (37018351) plus
# a sequential item reference we own and increment ourselves, plus a mod-10 check digit.
# GS1_PRIMARY_API_KEY / GS1_SECONDARY_API_KEY (CodeOnline) are for looking up/verifying
# products by GTIN, not for allocating new ones, so they aren't used here.
GS1_COMPANY_PREFIX = os.environ.get("GS1_COMPANY_PREFIX", "37018351")


def gtin13_check_digit(digits12: str) -> str:
    total = 0
    for i, d in enumerate(reversed(digits12)):
        weight = 3 if i % 2 == 0 else 1
        total += int(d) * weight
    return str((10 - (total % 10)) % 10)


async def allocate_gtin() -> str:
    item_ref_len = 12 - len(GS1_COMPANY_PREFIX)
    max_ref = 10 ** item_ref_len - 1
    doc = await db.settings.find_one_and_update(
        {"id": "gs1_counter"},
        {"$inc": {"next_item_ref": 1}},
        upsert=True,
        return_document=ReturnDocument.BEFORE,
    )
    item_ref = (doc or {}).get("next_item_ref", 0)
    if item_ref > max_ref:
        raise HTTPException(500, "Plus de reference disponible sur le prefixe GS1 (toutes les references sont utilisees)")
    base12 = f"{GS1_COMPANY_PREFIX}{item_ref:0{item_ref_len}d}"
    return base12 + gtin13_check_digit(base12)


class GtinGenerateBulkIn(BaseModel):
    product_ids: List[str]


@api.post("/admin/gs1/generate-gtin/{product_id}")
async def gs1_generate_gtin(product_id: str, user=Depends(current_staff)):
    product = await db.products.find_one({"id": product_id})
    if not product:
        raise HTTPException(404, "Produit introuvable")
    if product.get("gtin"):
        return {"product_id": product_id, "gtin": product["gtin"], "created": False}
    gtin = await allocate_gtin()
    await db.products.update_one({"id": product_id}, {"$set": {"gtin": gtin}})
    return {"product_id": product_id, "gtin": gtin, "created": True}


@api.post("/admin/gs1/generate-gtin-bulk")
async def gs1_generate_gtin_bulk(body: GtinGenerateBulkIn, user=Depends(current_staff)):
    results = []
    for pid in body.product_ids:
        product = await db.products.find_one({"id": pid})
        if not product:
            results.append({"product_id": pid, "ok": False, "error": "Produit introuvable"})
            continue
        if product.get("gtin"):
            results.append({"product_id": pid, "ok": True, "gtin": product["gtin"], "created": False})
            continue
        gtin = await allocate_gtin()
        await db.products.update_one({"id": pid}, {"$set": {"gtin": gtin}})
        results.append({"product_id": pid, "ok": True, "gtin": gtin, "created": True})
    return {"results": results}


class Gs1CategoryMapIn(BaseModel):
    category: str
    gs1_code: str


@api.get("/admin/gs1/category-map")
async def gs1_get_category_map(user=Depends(current_staff)):
    rows = await db.gs1_category_map.find({}, {"_id": 0}).to_list(500)
    return rows


@api.post("/admin/gs1/category-map")
async def gs1_set_category_map(body: Gs1CategoryMapIn, user=Depends(current_staff)):
    await db.gs1_category_map.update_one(
        {"category": body.category},
        {"$set": {"category": body.category, "gs1_code": body.gs1_code}},
        upsert=True,
    )
    return {"ok": True}


@api.delete("/admin/gs1/category-map/{category}")
async def gs1_delete_category_map(category: str, user=Depends(current_staff)):
    await db.gs1_category_map.delete_one({"category": category})
    return {"ok": True}


GS1_IMPORT_TEMPLATE_PATH = Path(__file__).parent / "assets" / "gs1_import_template.xlsx"
GS1_IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png")


@api.get("/admin/gs1/export-xlsx")
async def gs1_export_xlsx(exclude_imooving: bool = True, generate_missing: bool = True, user=Depends(current_staff)):
    """Fills GS1 France's official "Modele import GS1" template (assets/gs1_import_template.xlsx,
    provided by GS1) so it can be re-imported as-is into myGS1/CodeOnline to declare the GTINs —
    there's no public API for that step, only the member portal's own file import. Products scraped
    from iMooving carry a sku like "IMV-..." (see scripts/import_imooving_to_woocommerce.py); those
    are third-party accessories we resell, not products we should register a GTIN for.
    GTINs are filled in (not left blank) because the template's own instructions say the "importer
    vos GTIN" flow requires them, provided they aren't already declared on CodeOnline — true here
    since ours are freshly computed from our own GS1 company prefix, never submitted before."""
    import openpyxl
    from fastapi.responses import Response
    import io

    if not GS1_IMPORT_TEMPLATE_PATH.exists():
        raise HTTPException(500, "Modele GS1 introuvable sur le serveur (assets/gs1_import_template.xlsx)")

    query = {"sku": {"$not": {"$regex": "^IMV-"}}} if exclude_imooving else {}
    query["gs1_declared"] = {"$ne": True}
    products = await db.products.find(query, {"_id": 0}).sort("name", 1).to_list(5000)
    already_declared_count = await db.products.count_documents({"gs1_declared": True})

    if generate_missing:
        for p in products:
            if not p.get("gtin"):
                gtin = await allocate_gtin()
                await db.products.update_one({"id": p["id"]}, {"$set": {"gtin": gtin}})
                p["gtin"] = gtin

    cat_rows = await db.gs1_category_map.find({}, {"_id": 0}).to_list(500)
    cat_map = {r["category"]: r["gs1_code"] for r in cat_rows}

    # "Code de la categorie du produit" is marked Obligatoire in GS1's template: a row without
    # one isn't a valid import, so products whose category has no GS1 mapping yet are skipped
    # rather than exported with a blank required field.
    eligible, skipped_unmapped = [], []
    for p in products:
        category_code = next((cat_map[c] for c in p.get("categories", []) if c in cat_map), None)
        if category_code:
            eligible.append((p, category_code))
        else:
            skipped_unmapped.append(p)

    wb = openpyxl.load_workbook(GS1_IMPORT_TEMPLATE_PATH)
    ws = wb["Liste de produits"]

    row_idx = 3  # rows 1-2 are the header + GS1's own help text, per the template
    for p, category_code in eligible:
        images = [img for img in (p.get("images") or []) if img.lower().endswith(GS1_IMAGE_EXTENSIONS)][:3]
        description = re.sub(r"<[^>]+>", " ", p.get("short_description") or p.get("description") or "").strip()
        # GS1 counts the 2000-char limit in UTF-16 code units, not Python's code-point
        # length: an emoji or other astral character (U+10000+) is 1 Python char but 2
        # there, so a description that fits under len() can still be rejected as too
        # long. Drop those characters (they don't belong in a product description
        # anyway) and truncate with margin rather than cutting exactly at the limit.
        description = "".join(c for c in description if ord(c) <= 0xFFFF)[:1900]
        ws.cell(row=row_idx, column=1, value=p.get("gtin") or "")
        ws.cell(row=row_idx, column=2, value=category_code)
        ws.cell(row=row_idx, column=3, value=(p.get("name") or "")[:200])
        ws.cell(row=row_idx, column=4, value=(p.get("brands") or ["Kami Street"])[0][:70])
        ws.cell(row=row_idx, column=5, value="")
        for i, img in enumerate(images):
            ws.cell(row=row_idx, column=6 + i, value=img)
        ws.cell(row=row_idx, column=9, value=description)
        ws.cell(row=row_idx, column=10, value=f"{FRONTEND_URL}/product/{p.get('slug', '')}")
        ws.cell(row=row_idx, column=11, value=1)
        ws.cell(row=row_idx, column=12, value="PIECE")
        ws.cell(row=row_idx, column=13, value="")
        ws.cell(row=row_idx, column=14, value=p.get("sku") or p.get("id") or "")
        row_idx += 1

    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="kami-street-import-gs1.xlsx"',
            "X-Exported-Count": str(len(eligible)),
            "X-Skipped-Unmapped-Count": str(len(skipped_unmapped)),
            "X-Skipped-Declared-Count": str(already_declared_count),
            "Access-Control-Expose-Headers": "X-Exported-Count, X-Skipped-Unmapped-Count, X-Skipped-Declared-Count",
        },
    )


# ----------------------------- Cdiscount (Octopia seller API) -----------------------------
# Valid deliveryModes codes per Octopia's offer-management spec.
CDISCOUNT_DELIVERY_CODES = {"THD", "EHD", "SHD", "FDHD", "SRHD", "WSHD", "NTHD", "IVP", "SVP", "PPMR", "PPLP"}
CDISCOUNT_DEFAULT_DELIVERY = {"code": "SVP", "cost": 0.0, "additional_cost": 0.0}


class CdiscountCategoryMapIn(BaseModel):
    category: str
    cdiscount_code: str


class CdiscountDeliveryMapIn(BaseModel):
    category: str
    code: str
    cost: float = 0.0
    additional_cost: float = 0.0


class CdiscountPushIn(BaseModel):
    product_ids: List[str]


async def get_cdiscount_token() -> str:
    now = time.time()
    if _cdiscount_token_cache["token"] and _cdiscount_token_cache["expires_at"] > now + 30:
        return _cdiscount_token_cache["token"]
    if not (CDISCOUNT_CLIENT_ID and CDISCOUNT_SECRET):
        raise HTTPException(500, "Identifiants Cdiscount (CDISCOUNT_CLIENT_ID / CDISCOUNT_SECRET) manquants")
    async with httpx.AsyncClient(timeout=20) as client:
        r = await client.post(
            CDISCOUNT_AUTH_URL,
            data={"client_id": CDISCOUNT_CLIENT_ID, "client_secret": CDISCOUNT_SECRET, "grant_type": "client_credentials"},
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        if r.status_code >= 400:
            raise HTTPException(502, f"Auth Cdiscount echouee: {r.text[:300]}")
        data = r.json()
    _cdiscount_token_cache["token"] = data["access_token"]
    _cdiscount_token_cache["expires_at"] = now + data.get("expires_in", 7200)
    return _cdiscount_token_cache["token"]


async def cdiscount_client() -> httpx.AsyncClient:
    token = await get_cdiscount_token()
    return httpx.AsyncClient(
        base_url=CDISCOUNT_API_BASE,
        timeout=30,
        headers={
            "Authorization": f"Bearer {token}",
            "SellerId": CDISCOUNT_SELLER_ID,
            "SalesChannelId": CDISCOUNT_SALES_CHANNEL_ID,
            "Content-Type": "application/json",
            "Accept-Language": "fr-FR",
        },
    )


@api.get("/admin/cdiscount/categories/search")
async def cdiscount_search_categories(q: str = "", user=Depends(current_staff)):
    """Octopia's GET /categories has no text-search param, so we cache the full ~8000-row
    list locally (refreshed on demand) and filter it here. Only level-3 categories are
    returned since categoryCode on a product must be a level-3 (6-char) reference."""
    q = (q or "").strip()
    if len(q) < 2:
        return []
    count = await db.cdiscount_categories_cache.count_documents({})
    if count == 0:
        await cdiscount_refresh_categories_cache()
    rows = await db.cdiscount_categories_cache.find(
        {"level": 3, "label": {"$regex": re.escape(q), "$options": "i"}},
        {"_id": 0},
    ).to_list(50)
    return rows


@api.post("/admin/cdiscount/categories/refresh")
async def cdiscount_refresh_categories(user=Depends(current_staff)):
    count = await cdiscount_refresh_categories_cache()
    return {"ok": True, "count": count}


async def cdiscount_refresh_categories_cache() -> int:
    all_items = []
    async with await cdiscount_client() as client:
        page = 1
        while True:
            r = await client.get(
                "/categories",
                params={"pageIndex": page, "pageSize": 1000, "fields": "label,level,parentReference,isActive"},
            )
            if r.status_code >= 400:
                raise HTTPException(502, f"Erreur categories Cdiscount: {r.status_code} {r.text[:300]}")
            items = r.json().get("items", [])
            all_items.extend(items)
            if len(items) < 1000:
                break
            page += 1
            if page > 30:
                break
    if all_items:
        await db.cdiscount_categories_cache.delete_many({})
        await db.cdiscount_categories_cache.insert_many(all_items)
    return len(all_items)


@api.get("/admin/cdiscount/category-map")
async def cdiscount_get_category_map(user=Depends(current_staff)):
    rows = await db.cdiscount_category_map.find({}, {"_id": 0}).to_list(500)
    return rows


@api.post("/admin/cdiscount/category-map")
async def cdiscount_set_category_map(body: CdiscountCategoryMapIn, user=Depends(current_staff)):
    await db.cdiscount_category_map.update_one(
        {"category": body.category},
        {"$set": {"category": body.category, "cdiscount_code": body.cdiscount_code}},
        upsert=True,
    )
    return {"ok": True}


@api.delete("/admin/cdiscount/category-map/{category}")
async def cdiscount_delete_category_map(category: str, user=Depends(current_staff)):
    await db.cdiscount_category_map.delete_one({"category": category})
    return {"ok": True}


@api.get("/admin/cdiscount/delivery-map")
async def cdiscount_get_delivery_map(user=Depends(current_staff)):
    rows = await db.cdiscount_delivery_map.find({}, {"_id": 0}).to_list(500)
    return rows


@api.post("/admin/cdiscount/delivery-map")
async def cdiscount_set_delivery_map(body: CdiscountDeliveryMapIn, user=Depends(current_staff)):
    if body.code not in CDISCOUNT_DELIVERY_CODES:
        raise HTTPException(400, f"Code de livraison invalide. Valeurs possibles: {', '.join(sorted(CDISCOUNT_DELIVERY_CODES))}")
    await db.cdiscount_delivery_map.update_one(
        {"category": body.category},
        {"$set": {"category": body.category, "code": body.code, "cost": body.cost, "additional_cost": body.additional_cost}},
        upsert=True,
    )
    return {"ok": True}


@api.delete("/admin/cdiscount/delivery-map/{category}")
async def cdiscount_delete_delivery_map(category: str, user=Depends(current_staff)):
    await db.cdiscount_delivery_map.delete_one({"category": category})
    return {"ok": True}


@api.get("/admin/cdiscount/exports")
async def cdiscount_exports(user=Depends(current_staff)):
    rows = await db.cdiscount_exports.find({}, {"_id": 0}).sort("pushed_at", -1).to_list(500)
    return rows


@api.post("/admin/cdiscount/check-status")
async def cdiscount_check_status(user=Depends(current_staff)):
    """A 202 from POST /products-integration only means "queued for processing" — Octopia's
    own docs say the real outcome (Integrated vs Refused, with error detail) is only known via
    GET /products-integration-reports. We never checked that before, so cdiscount_exports could
    say "submitted" for a product Cdiscount actually refused. This polls the report for every
    product we've pushed (that has a gtin) and updates our stored status to match reality."""
    exports = await db.cdiscount_exports.find({"gtin": {"$exists": True, "$ne": None}}, {"_id": 0}).to_list(1000)
    if not exports:
        return {"checked": 0, "results": []}

    gtin_to_pid = {e["gtin"]: e["product_id"] for e in exports}
    gtins = list(gtin_to_pid.keys())

    reports_by_gtin = {}
    async with await cdiscount_client() as client:
        for i in range(0, len(gtins), 10):  # GET /products-integration-reports takes up to 10 gtins per call
            batch = gtins[i:i + 10]
            r = await client.get("/products-integration-reports", params={"gtin": ",".join(batch)})
            if r.status_code >= 400:
                continue
            for item in r.json().get("items", []):
                g = str(item.get("gtin"))
                # A gtin can have multiple report rows (re-submissions); keep the most recent.
                prev = reports_by_gtin.get(g)
                if not prev or item.get("submissionDate", "") > prev.get("submissionDate", ""):
                    reports_by_gtin[g] = item

    results = []
    for gtin, pid in gtin_to_pid.items():
        report = reports_by_gtin.get(gtin)
        if not report:
            results.append({"product_id": pid, "gtin": gtin, "status": "unknown", "detail": "Pas encore de rapport Cdiscount pour ce GTIN"})
            continue
        status = report.get("status")
        errors = [e.get("message", "") for e in report.get("errors", [])]
        await db.cdiscount_exports.update_one(
            {"product_id": pid},
            {"$set": {"status": "integrated" if status == "Integrated" else "refused" if status == "Refused" else status.lower(), "cdiscount_errors": errors}},
        )
        results.append({"product_id": pid, "gtin": gtin, "status": status, "errors": errors})

    return {"checked": len(results), "results": results}


async def cdiscount_post_with_retry(client: httpx.AsyncClient, path: str, json_body, max_retries: int = 5):
    """Octopia enforces a submission quota and answers 429 with a
    "Try again in N seconds" hint when it's hit. products-integration/offer-packages
    calls happen once per product in cdiscount_push's loop, which trips this quota
    fast when pushing more than a couple of products at once — retry with the
    server-given delay (or a growing backoff when it doesn't say) instead of failing."""
    for attempt in range(max_retries):
        r = await client.post(path, json=json_body)
        if r.status_code != 429:
            return r
        wait_s = 2.0 * (attempt + 1)
        try:
            m = re.search(r"in (\d+(?:\.\d+)?) seconds?", r.text)
            if m:
                wait_s = float(m.group(1)) + 0.5
        except Exception:
            pass
        await asyncio.sleep(wait_s)
    return r


@api.post("/admin/cdiscount/push")
async def cdiscount_push(body: CdiscountPushIn, user=Depends(current_staff)):
    """Publishes the selected products on Cdiscount: creates/updates the product sheet,
    then creates an offer priced at CDISCOUNT_MARKUP times our own price. Products are sent
    one at a time (not "all at once") so a bad category mapping or missing GTIN on one
    product doesn't block the rest of the selection. A short pause between products avoids
    tripping Octopia's submission-rate quota (see cdiscount_post_with_retry for the 429
    retry itself, needed since the quota can still be hit even with the pause)."""
    cat_rows = await db.cdiscount_category_map.find({}, {"_id": 0}).to_list(500)
    cat_map = {r["category"]: r["cdiscount_code"] for r in cat_rows}
    delivery_rows = await db.cdiscount_delivery_map.find({}, {"_id": 0}).to_list(500)
    delivery_map = {r["category"]: r for r in delivery_rows}

    results = []
    async with await cdiscount_client() as client:
        for idx, pid in enumerate(body.product_ids):
            if idx > 0:
                await asyncio.sleep(1.5)
            product = await db.products.find_one({"id": pid}, {"_id": 0})
            if not product:
                results.append({"product_id": pid, "ok": False, "error": "Produit introuvable"})
                continue

            name = product.get("name", pid)
            gtin = (product.get("gtin") or "").strip()
            category_code = next((cat_map[c] for c in product.get("categories", []) if c in cat_map), None)
            errors = []
            if not gtin:
                errors.append("GTIN manquant sur le produit")
            if not category_code:
                errors.append("Aucune categorie du produit n'est mappee vers un code Cdiscount")
            if not product.get("images"):
                errors.append("Le produit n'a aucune image")
            if errors:
                results.append({"product_id": pid, "name": name, "ok": False, "error": "; ".join(errors)})
                continue

            base_price = product.get("sale_price") or product.get("price") or 0
            cdiscount_price = round(base_price * CDISCOUNT_MARKUP, 2)
            # Reuse the real seller reference when this product already has a live Cdiscount
            # offer (e.g. the 3 pre-existing ones) — Cdiscount rejects an update submitted under
            # any other reference ("L'EAN/GTIN ... possede une autre reference vendeur").
            existing_export = await db.cdiscount_exports.find_one({"product_id": pid}, {"_id": 0})
            seller_ref = (existing_export or {}).get("seller_reference") or f"KS-{pid}"[:50]
            delivery = next((delivery_map[c] for c in product.get("categories", []) if c in delivery_map), CDISCOUNT_DEFAULT_DELIVERY)

            try:
                description = re.sub(r"<[^>]+>", " ", product.get("description") or name).strip()
                description = "".join(c for c in description if ord(c) <= 0xFFFF)[:1950] or name[:1950]
                product_payload = {"products": [{
                    # Octopia's own example shows an unquoted JSON number, not a string.
                    "gtin": int(gtin),
                    "title": name[:132],
                    "description": description,
                    "categoryCode": category_code,
                    "brand": (product.get("brands") or ["Kami Street"])[0],
                    "sellerProductReference": seller_ref,
                    # Spec caps sellerPictureUrls at 6 images (docs list 8 max elsewhere, but this
                    # endpoint's own table says "at least 1 and up to 6").
                    "sellerPictureUrls": [{"index": i + 1, "url": url} for i, url in enumerate(product.get("images", [])[:6])],
                }]}
                r1 = await cdiscount_post_with_retry(client, "/products-integration", product_payload)
                if r1.status_code >= 400:
                    raise RuntimeError(f"products-integration: {r1.status_code} {r1.text[:300]}")

                r2 = await cdiscount_post_with_retry(client, "/offer-packages", {"packageType": "Upsert"})
                if r2.status_code >= 400:
                    raise RuntimeError(f"offer-packages: {r2.status_code} {r2.text[:300]}")
                # POST /offer-packages returns 201 with an empty body: the id is only in the
                # Content-Location header (".../offer-packages/<id>"), not JSON.
                package_id = None
                if r2.text.strip():
                    package_id = r2.json().get("packageId") or r2.json().get("id")
                if not package_id:
                    location = r2.headers.get("content-location") or r2.headers.get("location") or ""
                    package_id = location.rstrip("/").rsplit("/", 1)[-1] or None
                if not package_id:
                    raise RuntimeError(f"offer-packages: impossible d'extraire le packageId ({r2.status_code}, headers={dict(r2.headers)})")

                offer_payload = [{
                    "sellerExternalReference": seller_ref,
                    "product": {"gtin": gtin, "reference": seller_ref},
                    "condition": "New",
                    # Cdiscount rejects the offer outright without DeaTax/EcoTax present, even
                    # when 0 applies (confirmed via GET .../offer-requests-results: "EcoTax/DeaTax:
                    # Champ obligatoire pour la creation d'une offre"). Defaulted to 0 here since we
                    # don't yet track real eco-participation amounts per product/category.
                    "price": {"price": cdiscount_price, "taxes": [
                        {"code": "VAT", "value": 20},
                        {"code": "EcoTax", "value": 0},
                        {"code": "DeaTax", "value": 0},
                    ]},
                    "deliveryModes": [{"code": delivery["code"], "cost": delivery.get("cost", 0), "additionalCost": delivery.get("additional_cost", 0)}],
                    "preparationTime": 2,
                    "quantity": max(0, int(product.get("stock", 0))),
                }]
                r3 = await cdiscount_post_with_retry(client, f"/offer-packages/{package_id}/offer-requests", offer_payload)
                if r3.status_code >= 400:
                    raise RuntimeError(f"offer-requests: {r3.status_code} {r3.text[:300]}")

                r4 = await client.patch(f"/offer-packages/{package_id}", json={"state": "Ready"})
                if r4.status_code >= 400:
                    raise RuntimeError(f"offer-packages submit: {r4.status_code} {r4.text[:300]}")

                await db.cdiscount_exports.update_one(
                    {"product_id": pid},
                    {"$set": {
                        "product_id": pid,
                        "name": name,
                        "seller_reference": seller_ref,
                        "package_id": package_id,
                        "gtin": gtin,
                        "base_price": base_price,
                        "price_sent": cdiscount_price,
                        "status": "submitted",
                        "pushed_at": datetime.now(timezone.utc).isoformat(),
                    }},
                    upsert=True,
                )
                results.append({"product_id": pid, "name": name, "ok": True, "price_sent": cdiscount_price, "package_id": package_id})
            except Exception as e:
                await db.cdiscount_exports.update_one(
                    {"product_id": pid},
                    {"$set": {
                        "product_id": pid,
                        "name": name,
                        "status": "error",
                        "error": str(e)[:500],
                        "pushed_at": datetime.now(timezone.utc).isoformat(),
                    }},
                    upsert=True,
                )
                results.append({"product_id": pid, "name": name, "ok": False, "error": str(e)[:500]})

    return {"results": results}


# ----------------------------- Health -----------------------------
@api.get("/")
async def root():
    return {"message": "Kami Street API", "status": "ok"}


# ----------------------------- Sitemap (dynamic) -----------------------------
# FRONTEND_URL is a dev/CORS-oriented setting (e.g. "http://localhost:3000" locally,
# or the bare Vercel preview domain in some environments) and isn't reliable as the
# public canonical host search engines should index — hardcode the real site instead.
SITEMAP_SITE_URL = "https://kamistreet.fr"


@app.get("/sitemap.xml")
async def sitemap():
    from fastapi.responses import Response

    urls = [f"{SITEMAP_SITE_URL}/", f"{SITEMAP_SITE_URL}/shop", f"{SITEMAP_SITE_URL}/blog", f"{SITEMAP_SITE_URL}/contact"]
    products = await db.products.find({"active": True}, {"slug": 1, "updated_at": 1, "_id": 0}).to_list(5000)
    for p in products:
        urls.append((f"{SITEMAP_SITE_URL}/product/{p['slug']}", p.get("updated_at")))
    categories = await db.categories.find({}, {"slug": 1, "_id": 0}).to_list(500)
    for c in categories:
        urls.append(f"{SITEMAP_SITE_URL}/product-category/{c['slug']}")
    posts = await db.blog.find({"published": True}, {"slug": 1, "published_at": 1, "_id": 0}).to_list(5000)
    for b in posts:
        urls.append((f"{SITEMAP_SITE_URL}/blog/{b['slug']}", b.get("published_at")))

    # De-dupe by loc (keeps the first occurrence, which carries the lastmod if any) so a
    # stray re-sync or re-seed that produced two DB rows for the same slug can't surface
    # as two identical <loc> entries in the published sitemap.
    seen_locs = set()
    entries = []
    for item in urls:
        if isinstance(item, tuple):
            loc, lastmod = item
        else:
            loc, lastmod = item, None
        if loc in seen_locs:
            continue
        seen_locs.add(loc)
        entry = f"  <url>\n    <loc>{loc}</loc>\n"
        if lastmod:
            entry += f"    <lastmod>{lastmod[:10]}</lastmod>\n"
        entry += "  </url>"
        entries.append(entry)

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(entries)
        + "\n</urlset>"
    )
    return Response(content=xml, media_type="application/xml")


@app.get("/blog-redirects.json")
async def blog_redirects_json():
    """Consumed at frontend build time (scripts/generate-redirects.js) to bake real
    HTTP 301s into vercel.json for renamed article slugs. The in-app <Navigate replace>
    in BlogPost.jsx only fires after React has already mounted and fetched the old
    slug, so crawlers/link-preview bots that don't execute JS see a dead end instead
    of following the redirect — this gives them a server-level 301 instead."""
    redirects = await db.blog_redirects.find({}, {"_id": 0, "old_slug": 1, "new_slug": 1}).to_list(5000)
    return [{"source": f"/blog/{r['old_slug']}", "destination": f"/blog/{r['new_slug']}"} for r in redirects]


# ----------------------------- Google Merchant Center feed -----------------------------
# RSS 2.0 + <g:*> namespace, per Google's product feed spec:
# https://support.google.com/merchants/answer/7052112
# Submit this URL as a "Scheduled fetch" content source in Merchant Center so products
# become eligible for free product listings / Shopping ads and Product rich results.
@app.get("/google-merchant-feed.xml")
async def google_merchant_feed():
    from fastapi.responses import Response
    from xml.sax.saxutils import escape

    products = await db.products.find({"active": True}, {"_id": 0}).to_list(5000)

    items = []
    for p in products:
        price = p.get("sale_price") or p.get("price") or 0
        regular_price = p.get("price") or price
        images = p.get("images") or []
        if not images:
            continue  # Merchant Center requires at least one image per item
        stock = p.get("stock") or 0
        brand = (p.get("brands") or ["Kami Street"])[0]
        category = (p.get("categories") or [""])[0]
        description = (p.get("short_description") or p.get("description") or p["name"])
        description = re.sub(r"<[^>]+>", " ", description).strip()[:5000]

        parts = [
            "  <item>",
            f"    <g:id>{escape(str(p['id']))}</g:id>",
            f"    <title>{escape(p['name'][:150])}</title>",
            f"    <description>{escape(description)}</description>",
            f"    <link>{escape(FRONTEND_URL)}/product/{escape(p['slug'])}</link>",
            f"    <g:image_link>{escape(images[0])}</g:image_link>",
        ]
        for extra_img in images[1:10]:
            parts.append(f"    <g:additional_image_link>{escape(extra_img)}</g:additional_image_link>")
        parts += [
            f"    <g:availability>{'in stock' if stock > 0 else 'out of stock'}</g:availability>",
            f"    <g:price>{regular_price:.2f} EUR</g:price>",
        ]
        if price < regular_price:
            parts.append(f"    <g:sale_price>{price:.2f} EUR</g:sale_price>")
        parts += [
            "    <g:condition>new</g:condition>",
            f"    <g:brand>{escape(brand)}</g:brand>",
            f"    <g:product_type>{escape(category)}</g:product_type>",
            "    <g:identifier_exists>false</g:identifier_exists>",
            "    <g:shipping>",
            "      <g:country>FR</g:country>",
            "      <g:price>0.00 EUR</g:price>",
            "    </g:shipping>",
            "  </item>",
        ]
        items.append("\n".join(parts))

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">\n'
        "<channel>\n"
        "  <title>Kami Street — Catalogue produits</title>\n"
        f"  <link>{FRONTEND_URL}</link>\n"
        "  <description>Flux produits Kami Street pour Google Merchant Center</description>\n"
        + "\n".join(items)
        + "\n</channel>\n</rss>"
    )
    return Response(content=xml, media_type="application/xml")


# ----------------------------- Include & CORS -----------------------------
app.include_router(api)
# allow_origins=["*"] combined with allow_credentials=True is a known Starlette
# footgun: the OPTIONS preflight correctly echoes back the specific request Origin,
# but Starlette's CORSMiddleware sends a literal "Access-Control-Allow-Origin: *" on
# the *actual* (non-preflight) response in that combination — which browsers reject
# outright whenever credentials are involved, surfacing as a generic CORS error even
# though the preflight itself looked fine. Default to the real site origins instead
# of "*" so a missing/blank CORS_ORIGINS env var can't silently reintroduce this.
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "https://kamistreet.fr,https://www.kamistreet.fr").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO)


@app.on_event("shutdown")
async def shutdown():
    task = getattr(app.state, "sync_task", None)
    if task:
        task.cancel()
    client.close()
