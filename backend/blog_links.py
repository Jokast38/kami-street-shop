"""Réécrit les liens des articles qui pointent encore vers l'ancien WordPress.

Appliqué à chaque synchro WordPress (sinon elle remettrait les anciens liens toutes les
30 minutes) et par scripts/corriger_liens_blog.py sur les articles déjà en base.
"""
import re
from typing import Optional

SITE = "https://kamistreet.fr"

_ANCIEN_DOMAINE = r"https?://(?:www\.)?lime-aardvark-343643\.hostingersite\.com"

# Chemin (sans / final) -> nouveau chemin sur kamistreet.fr, ou None = retirer le lien
# en gardant le texte (pas d'équivalent sur le site).
CORRESPONDANCES = {
    "/2026/06/23/quelle-autonomie-pour-un-velo-electrique": "/blog/quelle-autonomie-pour-un-velo-electrique",
    "/2018/02/13/entretenir-batterie-velo-electrique": "/blog/entretenir-batterie-velo-electrique",
    "/2026/06/23/quel-autonomie-pour-un-fatbike-electrique": None,
    "/blog/fatbike-cargo-guide-complet": "/blog/fatbike-cargo",
    "/blog/mini-fatbike-guide-complet": "/blog/mini-fatbike",
    "/blog/velo-fatbike-guide-complet": "/blog/velo-fatbike",
    "/blog/trottinette-electrique-adulte-guide-complet": "/blog/trottinette-electrique-adulte",
    "/blog/trottinette-electrique-pas-cher-guide": "/blog/trottinette-electrique-pas-cher",
    "/blog/trottinette-magasin": "/blog/trottinette-electrique-magasin",
    "/blog/entretien-fatbike": None,
    # Page Contact en ligne depuis le 2026-12-17 (avant : lien retiré).
    "/contact-kamistreet": "/contact",
}

# <a ... href="ANCIEN..." ...>texte</a>
_LIEN = re.compile(
    r"<a\b[^>]*?\bhref=([\"'])(" + _ANCIEN_DOMAINE + r"[^\"']*)\1[^>]*>(.*?)</a>",
    re.IGNORECASE | re.DOTALL,
)
_URL = re.compile(_ANCIEN_DOMAINE + r"(/[^\s\"'<>)]*)?", re.IGNORECASE)


def _nouvelle_url(chemin: Optional[str]) -> Optional[str]:
    """Nouvelle adresse pour un chemin de l'ancien site, None si le lien doit disparaître."""
    chemin = (chemin or "/").split("#")[0]
    base, _, query = chemin.partition("?")
    base = base.rstrip("/") or "/"
    if base in CORRESPONDANCES:
        cible = CORRESPONDANCES[base]
        if cible is None:
            return None
        base = cible
    url = SITE + ("/" if base == "/" else base)
    return url + ("?" + query if query else "")


def corriger_liens(content: Optional[str]) -> Optional[str]:
    if not content or "lime-aardvark-343643" not in content:
        return content

    def lien(m: re.Match) -> str:
        cible = _nouvelle_url(_URL.match(m.group(2)).group(1))
        if cible is None:
            return m.group(3)  # on garde le texte, sans lien
        return m.group(0).replace(m.group(2), cible, 1)

    content = _LIEN.sub(lien, content)
    # Adresses restantes hors balise <a> (texte brut, attributs) : simple changement de domaine.
    return _URL.sub(lambda m: _nouvelle_url(m.group(1)) or SITE + "/", content)
