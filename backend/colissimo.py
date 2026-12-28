"""Intégration Colissimo (La Poste) — génération d'étiquettes et suivi de colis.

Statut : squelette prêt à brancher. Les URL/opérations exactes de l'API Colissimo
nécessitent un compte Colissimo Entreprise (contrat + identifiants) pour être
consultées dans leur documentation technique complète ; tant que
COLISSIMO_LABEL_URL / COLISSIMO_TRACKING_URL ne sont pas renseignées dans
l'environnement, toutes les fonctions lèvent une erreur explicite plutôt que
d'appeler une URL devinée. Une fois le contrat signé et la doc technique
(ReDoc / WSDL) consultée depuis le portail Colissimo Entreprise, il suffit de :
  1. renseigner les variables d'environnement ci-dessous ;
  2. ajuster le payload envoyé dans `create_shipping_label` et la lecture de
     la réponse dans `track_shipment` pour coller au format réel documenté.

Ce module ne doit être utilisé que pour les produits marqués
`colissimo_eligible: true` (petits colis + trottinettes électriques) — les
produits volumineux (vélos, etc.) continuent de passer par un autre
transporteur, géré ailleurs.
"""
import os
import logging
from typing import Optional, Dict, Any

import httpx

COLISSIMO_ENABLED = os.environ.get("COLISSIMO_ENABLED", "false").strip().lower() == "true"
COLISSIMO_CONTRACT_NUMBER = os.environ.get("COLISSIMO_CONTRACT_NUMBER", "")
COLISSIMO_PASSWORD = os.environ.get("COLISSIMO_PASSWORD", "")
COLISSIMO_API_KEY = os.environ.get("COLISSIMO_API_KEY", "")
# À renseigner une fois la doc technique officielle consultée (portail Colissimo Entreprise).
COLISSIMO_LABEL_URL = os.environ.get("COLISSIMO_LABEL_URL", "")
COLISSIMO_TRACKING_URL = os.environ.get("COLISSIMO_TRACKING_URL", "")

COLISSIMO_SENDER_NAME = os.environ.get("COLISSIMO_SENDER_NAME", "Kami Street")
COLISSIMO_SENDER_ADDRESS = os.environ.get("COLISSIMO_SENDER_ADDRESS", "")
COLISSIMO_SENDER_ZIP = os.environ.get("COLISSIMO_SENDER_ZIP", "")
COLISSIMO_SENDER_CITY = os.environ.get("COLISSIMO_SENDER_CITY", "")
COLISSIMO_SENDER_COUNTRY = os.environ.get("COLISSIMO_SENDER_COUNTRY", "FR")


class ColissimoNotConfigured(Exception):
    pass


class ColissimoError(Exception):
    pass


def is_configured() -> bool:
    return bool(COLISSIMO_ENABLED and COLISSIMO_LABEL_URL and (COLISSIMO_CONTRACT_NUMBER or COLISSIMO_API_KEY))


async def create_shipping_label(order: Dict[str, Any], weight_kg: float = 1.0) -> Dict[str, Any]:
    """Crée une étiquette d'expédition Colissimo pour une commande.

    Retourne un dict {tracking_number, label_url_or_base64, raw}.
    Lève ColissimoNotConfigured tant que les identifiants/URL réels n'ont pas
    été renseignés, ColissimoError si l'appel Colissimo échoue.
    """
    if not is_configured():
        raise ColissimoNotConfigured(
            "Intégration Colissimo non configurée : renseignez COLISSIMO_ENABLED, "
            "COLISSIMO_LABEL_URL et vos identifiants de contrat dans les variables d'environnement."
        )

    shipping = order.get("shipping_address") or {}
    payload = {
        "contractNumber": COLISSIMO_CONTRACT_NUMBER,
        "password": COLISSIMO_PASSWORD,
        "outputFormat": {"x": 0, "y": 0, "outputPrintingType": "PDF_A4_300dpi"},
        "letter": {
            "service": {
                "productCode": "DOM",  # Colissimo Domicile — à ajuster selon le produit réel souscrit
                "depositDate": None,
                "orderNumber": order.get("order_no") or order.get("id"),
            },
            "sender": {
                "address": {
                    "companyName": COLISSIMO_SENDER_NAME,
                    "line2": COLISSIMO_SENDER_ADDRESS,
                    "city": COLISSIMO_SENDER_CITY,
                    "zipCode": COLISSIMO_SENDER_ZIP,
                    "countryCode": COLISSIMO_SENDER_COUNTRY,
                },
            },
            "addressee": {
                "address": {
                    "firstName": order.get("customer_name", "").split(" ")[0] if order.get("customer_name") else "",
                    "lastName": " ".join((order.get("customer_name") or "").split(" ")[1:]),
                    "line2": shipping.get("address") or shipping.get("line1"),
                    "city": shipping.get("city"),
                    "zipCode": shipping.get("zip") or shipping.get("postal_code"),
                    "countryCode": shipping.get("country") or "FR",
                },
            },
            "parcel": {"weight": weight_kg},
        },
    }

    try:
        async with httpx.AsyncClient(timeout=30) as c:
            headers = {"Content-Type": "application/json"}
            if COLISSIMO_API_KEY:
                headers["Authorization"] = f"Bearer {COLISSIMO_API_KEY}"
            r = await c.post(COLISSIMO_LABEL_URL, json=payload, headers=headers)
            r.raise_for_status()
            data = r.json()
    except httpx.HTTPError as e:
        logging.error(f"Colissimo label generation failed: {e}")
        raise ColissimoError(f"Échec de la génération de l'étiquette Colissimo: {e}")

    # Le nom exact des champs de réponse (labelResponse.parcelNumber, .label, etc.)
    # est à confirmer avec la doc réelle du contrat — adapter ici une fois connu.
    tracking_number = data.get("labelResponse", {}).get("parcelNumber") or data.get("parcelNumber")
    label = data.get("labelResponse", {}).get("label") or data.get("label")
    if not tracking_number:
        raise ColissimoError(f"Réponse Colissimo inattendue (pas de numéro de suivi): {data}")

    return {"tracking_number": tracking_number, "label": label, "raw": data}


async def track_shipment(tracking_number: str) -> Dict[str, Any]:
    """Interroge le statut de suivi d'un colis Colissimo.

    Retourne un dict {status, events, raw}. Lève ColissimoNotConfigured /
    ColissimoError dans les mêmes conditions que create_shipping_label.
    """
    if not (COLISSIMO_ENABLED and COLISSIMO_TRACKING_URL):
        raise ColissimoNotConfigured(
            "Suivi Colissimo non configuré : renseignez COLISSIMO_ENABLED et COLISSIMO_TRACKING_URL."
        )

    try:
        async with httpx.AsyncClient(timeout=15) as c:
            headers = {}
            if COLISSIMO_API_KEY:
                headers["Authorization"] = f"Bearer {COLISSIMO_API_KEY}"
            r = await c.get(f"{COLISSIMO_TRACKING_URL}/{tracking_number}", headers=headers)
            r.raise_for_status()
            data = r.json()
    except httpx.HTTPError as e:
        logging.error(f"Colissimo tracking failed: {e}")
        raise ColissimoError(f"Échec du suivi Colissimo: {e}")

    return {"status": data.get("status") or data.get("shipmentStatus"), "events": data.get("events") or [], "raw": data}


def product_is_colissimo_eligible(product: Optional[Dict[str, Any]]) -> bool:
    """Un produit est éligible Colissimo s'il est explicitement marqué comme tel
    (petits colis et trottinettes électriques) — pas de déduction automatique
    par catégorie, pour éviter les faux positifs sur des produits volumineux."""
    return bool(product and product.get("colissimo_eligible"))
