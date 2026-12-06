"""Anbieter-Vorlagen fuer die Karte "Dateispeicher". Das Backend ist die Quelle; das Frontend
fuellt die Felder nur vor."""
from app.schemas.dateispeicher import DateispeicherVorlage

_IONOS_HINWEIS = "Bucket in der IONOS-Konsole mit Object Lock anlegen (geht nur beim Anlegen)."
_HETZNER_HINWEIS = "Hetzner verschlüsselt Dateien nicht beim Anbieter (nur SSE-C, das Download-Links im Browser bricht)."


def _hetzner(ort: str, name: str) -> DateispeicherVorlage:
    return DateispeicherVorlage(
        schluessel=f"hetzner-{ort}",
        name=f"Hetzner {name}",
        endpoint_url=f"https://{ort}.your-objectstorage.com",
        region=ort,
        addressing_style="virtual",
        verschluesselung="aus",
        hinweis=_HETZNER_HINWEIS,
    )


VORLAGEN: list[DateispeicherVorlage] = [
    DateispeicherVorlage(
        schluessel="ionos-berlin",
        name="IONOS Berlin (empfohlen)",
        endpoint_url="https://s3.eu-central-3.ionoscloud.com",
        region="eu-central-3",
        addressing_style="path",
        verschluesselung="aes256",
        hinweis=_IONOS_HINWEIS,
    ),
    DateispeicherVorlage(
        schluessel="ionos-frankfurt",
        name="IONOS Frankfurt",
        endpoint_url="https://s3.eu-central-1.ionoscloud.com",
        region="de",
        addressing_style="path",
        verschluesselung="aes256",
        hinweis=_IONOS_HINWEIS,
    ),
    _hetzner("fsn1", "Falkenstein"),
    _hetzner("nbg1", "Nürnberg"),
    _hetzner("hel1", "Helsinki"),
    DateispeicherVorlage(
        schluessel="sonstiger",
        name="Anderer S3-Anbieter",
        endpoint_url="",
        region="",
        addressing_style="path",
        verschluesselung="aes256",
        hinweis="Host des Anbieters zusätzlich als S3_CSP_HOSTS in der .env eintragen, sonst blockiert der Browser Fotos und PDFs.",
    ),
]
