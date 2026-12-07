"""Seeds two example Mandanten with users, Kunden/Anlagen/Vertraege/Vorgaenge
in every Status, and the standard System-Tags.

Idempotent: safe to run multiple times, existing rows (matched by unique
email / slug / kundennummer / vorgangsnummer / label) are left untouched.
Run with:

    docker compose run --rm backend python -m app.seed
"""
import asyncio
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import system_session
from app.models.account_typ import AccountTyp, AccountTypRecht, aktionen_fuer_bereich
from app.models.anlage import Anlage
from app.models.kunde import Kunde
from app.models.kunde_zuweisung import KundeZuweisung
from app.models.mandant import Mandant
from app.models.telefonat import Telefonat
from app.models.projekt import ProjektVorlage, ProjektVorlageAbhaengigkeit, ProjektVorlageElement
from app.models.tag import Tag, TagAssignment
from app.models.user import User
from app.models.vertrag import Vertrag
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from app.services.organigramm_sync_service import (
    besetzung_pflegen,
    position_fuer_account_typ_anlegen,
    scope_fuer_neues_recht,
    wurzel_fuer_mandant_anlegen,
)

# Nur zur Veranschaulichung der Account-Typen-Rechte-Matrix im Seed-Datensatz
# gedacht -- der mandant_admin kann diese ueber die Account-Verwaltung
# (/api/account-typen) jederzeit frei anpassen oder weitere Typen anlegen.
SEED_ACCOUNT_TYPEN = {
    "Disponent": {
        "icon": "🧭",
        "nur_zugewiesene_kunden": False,
        "rechte": {
            "vorgaenge": {"sehen", "erstellen", "bearbeiten", "loeschen", "eigenstaendig_setzen"},
            "kunden": {"sehen", "erstellen", "bearbeiten", "loeschen"},
            "material": {"sehen", "erstellen", "bearbeiten", "loeschen"},
            "dispo": {"sehen", "erstellen", "bearbeiten", "loeschen"},
            "abrechnung": {"sehen", "erstellen", "bearbeiten", "loeschen"},
            "statistik": {"sehen"},
            "mitarbeiterverwaltung": {"sehen", "bearbeiten"},
            "projekte": {"sehen", "erstellen", "bearbeiten", "budget_sehen", "bautagebuch_abschliessen"},
        },
    },
    "Techniker": {
        "icon": "🔧",
        "nur_zugewiesene_kunden": True,
        "rechte": {
            "vorgaenge": {"sehen", "erstellen", "bearbeiten"},
            "kunden": {"sehen"},
            "material": {"sehen"},
            "dispo": {"sehen"},
            "abrechnung": {"sehen"},
            "statistik": {"sehen"},
            "mitarbeiterverwaltung": {"sehen"},
            "projekte": {"zeitplan_sehen", "zeitplan_beantragen"},
        },
    },
}

SUPER_ADMIN_EMAIL = os.environ.get("SEED_SUPER_ADMIN_EMAIL", "superadmin@fieldvibe.example.de")
SUPER_ADMIN_PASSWORD = os.environ.get("SEED_SUPER_ADMIN_PASSWORD", "SuperAdmin123!")
DEFAULT_PASSWORD = os.environ.get("SEED_USER_PASSWORD", "Handwerk123!")

SYSTEM_TAGS = ["wiederkehrend", "nachbestellen", "ueberfaellig", "gewaehrleistung"]

MANDANTEN = [
    {
        "name": "Elektro Müller GmbH",
        "slug": "mueller",
        "branche": "elektro",
        "users": [
            ("admin@mueller.example.de", "mandant_admin", "Sabine Müller"),
            ("dispo@mueller.example.de", "Disponent", "Jens Krause"),
            ("technik1@mueller.example.de", "Techniker", "Ali Yildiz"),
            ("technik2@mueller.example.de", "Techniker", "Petra Wagner"),
        ],
        "kunden": [
            {
                "kundennummer": "K-1001",
                "name": "Hausverwaltung Rheinblick GmbH",
                "typ": "hausverwaltung",
                "anlagen": [
                    {
                        "bezeichnung": "Hauptverteilung Wohnanlage Rheinblick",
                        "anlagentyp": "Niederspannung",
                        "qr_code": "QR-MUELLER-001",
                    },
                    {
                        "bezeichnung": "PV-Anlage Dach Block C",
                        "anlagentyp": "PV-Anlage",
                        "qr_code": "QR-MUELLER-002",
                    },
                ],
                "vertraege": [
                    {
                        "bezeichnung": "Wartungsvertrag Rheinblick",
                        "abrechnungsart": "wartungsvertrag",
                        "anlage_bezeichnung": "Hauptverteilung Wohnanlage Rheinblick",
                        "konditionen": {"stundensatz": 89.0, "anfahrtspauschale": 25.0},
                    },
                ],
            },
            {
                "kundennummer": "K-1002",
                "name": "Café Sonnenschein",
                "typ": "gewerbe",
                "anlagen": [
                    {"bezeichnung": "Hauptverteilung Café Sonnenschein", "anlagentyp": "Niederspannung"},
                ],
                "vertraege": [],
            },
            {
                "kundennummer": "K-1003",
                "name": "Familie Schneider",
                "typ": "privat",
                "anlagen": [
                    {"bezeichnung": "Zählerschrank EFH Schneider", "anlagentyp": "Niederspannung"},
                ],
                "vertraege": [],
            },
        ],
        # Ohne Zuweisung sehen Techniker (nur_zugewiesene_kunden) einen leeren Feed.
        "zuweisungen": {
            "technik1@mueller.example.de": ["K-1001", "K-1002"],
            "technik2@mueller.example.de": ["K-1003"],
        },
        "vorgaenge": [
            {
                "vorgangsnummer": "V-1001",
                "kundennummer": "K-1003",
                "titel": "Sicherung fällt ständig aus",
                "beschreibung": "Kunde berichtet wiederholten Ausfall im Obergeschoss.",
                "leistungstyp": "stoerung",
                "abrechnungsart": "aufwand",
                "status": "neu",
                "prioritaet": 2,
            },
            {
                "vorgangsnummer": "V-1002",
                "kundennummer": "K-1001",
                "anlage_bezeichnung": "Hauptverteilung Wohnanlage Rheinblick",
                "vertrag_bezeichnung": "Wartungsvertrag Rheinblick",
                "titel": "Jährliche DGUV V3 Prüfung",
                "leistungstyp": "pruefung",
                "abrechnungsart": "wartungsvertrag",
                "status": "geplant",
                "tags": ["wiederkehrend"],
            },
            {
                "vorgangsnummer": "V-1003",
                "kundennummer": "K-1002",
                "titel": "Neue Beleuchtung Gastraum",
                "leistungstyp": "installation",
                "abrechnungsart": "festpreis",
                "status": "in_arbeit",
                "kommentar": "Material geliefert, Montage läuft.",
            },
            {
                "vorgangsnummer": "V-1004",
                "kundennummer": "K-1003",
                "titel": "Angebot Wallbox erstellt",
                "beschreibung": "Rückmeldung des Kunden zum Angebot steht noch aus.",
                "leistungstyp": "beratung",
                "abrechnungsart": "aufwand",
                "status": "wartet_kunde",
            },
            {
                "vorgangsnummer": "V-1005",
                "kundennummer": "K-1001",
                "anlage_bezeichnung": "PV-Anlage Dach Block C",
                "titel": "PV-Wartung Frühjahr",
                "leistungstyp": "wartung",
                "abrechnungsart": "wartungsvertrag",
                "status": "abgeschlossen",
            },
            {
                "vorgangsnummer": "V-1006",
                "kundennummer": "K-1002",
                "titel": "E-Check Gastraum",
                "leistungstyp": "pruefung",
                "abrechnungsart": "pauschale",
                "status": "abgerechnet",
            },
            {
                "vorgangsnummer": "V-1007",
                "kundennummer": "K-1003",
                "titel": "Planung PV-Anlage",
                "beschreibung": "Kunde hat den Vorgang zurückgezogen.",
                "leistungstyp": "planung",
                "abrechnungsart": "aufwand",
                "status": "storniert",
            },
        ],
    },
    {
        "name": "Blitz Elektrotechnik e.K.",
        "slug": "blitz",
        "branche": "elektro",
        "users": [
            ("admin@blitz.example.de", "mandant_admin", "Markus Blitz"),
            ("dispo@blitz.example.de", "Disponent", "Nadine Roth"),
            ("technik1@blitz.example.de", "Techniker", "Tom Schuster"),
            ("technik2@blitz.example.de", "Techniker", "Lena Fischer"),
        ],
        "kunden": [
            {
                "kundennummer": "K-2001",
                "name": "Autohaus Nordlicht GmbH",
                "typ": "gewerbe",
                "anlagen": [
                    {
                        "bezeichnung": "Ladeinfrastruktur Kundenparkplatz",
                        "anlagentyp": "Ladeinfrastruktur",
                        "qr_code": "QR-BLITZ-001",
                    },
                ],
                "vertraege": [
                    {
                        "bezeichnung": "Wartungsvertrag Ladeinfrastruktur",
                        "abrechnungsart": "wartungsvertrag",
                        "anlage_bezeichnung": "Ladeinfrastruktur Kundenparkplatz",
                        "konditionen": {"stundensatz": 95.0, "anfahrtspauschale": 30.0},
                    },
                ],
            },
            {
                "kundennummer": "K-2002",
                "name": "Stadtverwaltung Musterhausen",
                "typ": "oeffentlich",
                "anlagen": [
                    {"bezeichnung": "BMA Rathaus", "anlagentyp": "Niederspannung"},
                ],
                "vertraege": [],
            },
            {
                "kundennummer": "K-2003",
                "name": "Herr und Frau Kaiser",
                "typ": "privat",
                "anlagen": [
                    {"bezeichnung": "Zählerschrank EFH Kaiser", "anlagentyp": "Niederspannung"},
                ],
                "vertraege": [],
            },
        ],
        "zuweisungen": {
            "technik1@blitz.example.de": ["K-2001", "K-2002"],
            "technik2@blitz.example.de": ["K-2003"],
        },
        "vorgaenge": [
            {
                "vorgangsnummer": "V-2001",
                "kundennummer": "K-2003",
                "titel": "FI-Schalter löst sporadisch aus",
                "leistungstyp": "stoerung",
                "abrechnungsart": "aufwand",
                "status": "neu",
                "prioritaet": 2,
            },
            {
                "vorgangsnummer": "V-2002",
                "kundennummer": "K-2001",
                "anlage_bezeichnung": "Ladeinfrastruktur Kundenparkplatz",
                "vertrag_bezeichnung": "Wartungsvertrag Ladeinfrastruktur",
                "titel": "Halbjährliche Wartung Ladesäulen",
                "leistungstyp": "wartung",
                "abrechnungsart": "wartungsvertrag",
                "status": "geplant",
                "tags": ["wiederkehrend"],
            },
            {
                "vorgangsnummer": "V-2003",
                "kundennummer": "K-2002",
                "anlage_bezeichnung": "BMA Rathaus",
                "titel": "Erweiterung Brandmeldeanlage 2. OG",
                "leistungstyp": "installation",
                "abrechnungsart": "festpreis",
                "status": "in_arbeit",
                "kommentar": "Kabelwege verlegt, Melder folgen morgen.",
            },
            {
                "vorgangsnummer": "V-2004",
                "kundennummer": "K-2003",
                "titel": "Angebot Wallbox erstellt",
                "beschreibung": "Rückmeldung des Kunden steht noch aus.",
                "leistungstyp": "beratung",
                "abrechnungsart": "aufwand",
                "status": "wartet_kunde",
            },
            {
                "vorgangsnummer": "V-2005",
                "kundennummer": "K-2001",
                "anlage_bezeichnung": "Ladeinfrastruktur Kundenparkplatz",
                "titel": "Wartung Ladesäulen Herbst",
                "leistungstyp": "wartung",
                "abrechnungsart": "wartungsvertrag",
                "status": "abgeschlossen",
            },
            {
                "vorgangsnummer": "V-2006",
                "kundennummer": "K-2002",
                "titel": "E-Check Rathaus",
                "leistungstyp": "pruefung",
                "abrechnungsart": "pauschale",
                "status": "abgerechnet",
            },
            {
                "vorgangsnummer": "V-2007",
                "kundennummer": "K-2003",
                "titel": "Planung PV-Anlage",
                "beschreibung": "Kunde hat den Vorgang zurückgezogen.",
                "leistungstyp": "planung",
                "abrechnungsart": "aufwand",
                "status": "storniert",
            },
        ],
    },
]


# Ansprechpartner mit Telefonnummern fuer den Demo-Mandanten Mueller (Telefonate-Seed unten). Feste IDs, damit
# der Seed idempotent bleibt und die Telefonate darauf verweisen koennen.
def _ap_id(schluessel: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"fieldvibe-seed/ansprechpartner/{schluessel}"))


SEED_ANSPRECHPARTNER = {
    "K-1001": [
        {"id": _ap_id("rheinblick-brandt"), "name": "Katrin Brandt", "position": "Objektverwalterin",
         "telefon": "+49 221 5550123", "operativ": True},
        {"id": _ap_id("rheinblick-vogel"), "name": "Dieter Vogel", "position": "Geschäftsführer",
         "telefon": "+49 221 5550100", "operativ": False, "eskalationsstufe": 3},
    ],
    "K-1002": [
        {"id": _ap_id("cafe-sonne"), "name": "Lena Sonnenberg", "position": "Inhaberin",
         "telefon": "+49 221 5550456", "operativ": True},
    ],
    "K-1003": [
        {"id": _ap_id("schneider-thomas"), "name": "Thomas Schneider", "position": None,
         "telefon": "+49 171 5550789", "operativ": True},
    ],
}

# (schluessel, kundennummer, vorgangsnummer | None, ansprechpartner-schluessel | None, name, nummer, richtung,
#  ergebnis, tage_zurueck, dauer_min, notiz, rueckruf_in_tagen)
SEED_TELEFONATE = [
    ("t1", "K-1001", "V-1002", "rheinblick-brandt", "Katrin Brandt", "+49 221 5550123", "ausgehend",
     "erreicht", 1, 12, "Termin für die DGUV-V3-Prüfung abgestimmt, Zutritt über den Hausmeister. "
     "Frau Brandt klärt die Schlüsselübergabe und meldet sich.", 2),
    ("t2", "K-1002", "V-1003", "cafe-sonne", "Lena Sonnenberg", "+49 221 5550456", "ausgehend",
     "mailbox", 0, None, "Mailbox besprochen: Rückruf wegen Musterleuchten erbeten.", None),
    ("t3", "K-1001", None, "rheinblick-vogel", "Dieter Vogel", "+49 221 5550100", "eingehend",
     "erreicht", 3, 25, "Rahmenvertrag Wartung besprochen: Verlängerung um zwei Jahre, Angebot folgt.", None),
    ("t4", "K-1003", "V-1004", "schneider-thomas", "Thomas Schneider", "+49 171 5550789", "ausgehend",
     "nicht_erreicht", 2, None, None, None),
]


async def _get_or_none(session, model, **filters):
    result = await session.execute(select(model).filter_by(**filters))
    return result.scalar_one_or_none()


async def _seed_users_and_mandant(session, mandant_data: dict) -> tuple[Mandant, User]:
    mandant = await _get_or_none(session, Mandant, slug=mandant_data["slug"])
    if mandant is None:
        mandant = Mandant(
            name=mandant_data["name"],
            slug=mandant_data["slug"],
            branche=mandant_data["branche"],
            status="aktiv",
        )
        session.add(mandant)
        await session.flush()
        await wurzel_fuer_mandant_anlegen(session, mandant.id)
        print(f"[seed] Mandant angelegt: {mandant.name} ({mandant.slug})")
    else:
        print(f"[seed] Mandant bereits vorhanden: {mandant.name}")

    account_typen_by_name: dict[str, AccountTyp] = {}

    async def _get_or_create_account_typ(name: str) -> AccountTyp:
        if name in account_typen_by_name:
            return account_typen_by_name[name]
        account_typ = await _get_or_none(session, AccountTyp, mandant_id=mandant.id, name=name)
        if account_typ is None:
            vorlage = SEED_ACCOUNT_TYPEN[name]
            account_typ = AccountTyp(
                mandant_id=mandant.id,
                name=name,
                icon=vorlage["icon"],
                nur_zugewiesene_kunden=vorlage["nur_zugewiesene_kunden"],
            )
            session.add(account_typ)
            await session.flush()
            for bereich, aktionen in vorlage["rechte"].items():
                for aktion in aktionen_fuer_bereich(bereich):
                    session.add(
                        AccountTypRecht(
                            mandant_id=mandant.id,
                            account_typ_id=account_typ.id,
                            bereich=bereich,
                            aktion=aktion,
                            erlaubt=aktion in aktionen,
                            scope=scope_fuer_neues_recht(account_typ, bereich),
                        )
                    )
            await session.flush()
            await position_fuer_account_typ_anlegen(session, account_typ)
            print(f"[seed]   Account-Typ angelegt: {name} ({mandant.name})")
        account_typen_by_name[name] = account_typ
        return account_typ

    admin_user: User | None = None
    for email, rolle_oder_typ, name in mandant_data["users"]:
        user = await _get_or_none(session, User, email=email)
        if user is None:
            if rolle_oder_typ == "mandant_admin":
                role, account_typ_id = "mandant_admin", None
            else:
                account_typ = await _get_or_create_account_typ(rolle_oder_typ)
                role, account_typ_id = "custom", account_typ.id
            user = User(
                mandant_id=mandant.id,
                email=email,
                password_hash=hash_password(DEFAULT_PASSWORD),
                role=role,
                account_typ_id=account_typ_id,
                name=name,
            )
            session.add(user)
            await session.flush()
            await besetzung_pflegen(session, user, neu=True)
            print(f"[seed]   User angelegt: {email} ({rolle_oder_typ})")
        else:
            print(f"[seed]   User bereits vorhanden: {email}")
        if rolle_oder_typ == "mandant_admin":
            admin_user = user

    return mandant, admin_user


async def _seed_system_tags(session, mandant: Mandant) -> None:
    for label in SYSTEM_TAGS:
        existing = await _get_or_none(session, Tag, mandant_id=mandant.id, label=label)
        if existing is None:
            session.add(Tag(mandant_id=mandant.id, label=label, system_tag=True))
    await session.flush()


async def _seed_kunden(session, mandant: Mandant, kunden_data: list[dict]) -> dict[str, Kunde]:
    kunden_by_nummer: dict[str, Kunde] = {}
    anlagen_by_bezeichnung: dict[str, Anlage] = {}

    for kunde_data in kunden_data:
        kunde = await _get_or_none(
            session, Kunde, mandant_id=mandant.id, kundennummer=kunde_data["kundennummer"]
        )
        if kunde is None:
            kunde = Kunde(
                mandant_id=mandant.id,
                kundennummer=kunde_data["kundennummer"],
                name=kunde_data["name"],
                typ=kunde_data["typ"],
                adresse={"strasse": "Musterstraße 1", "plz": "12345", "ort": "Musterstadt"},
                portal_slug=secrets.token_urlsafe(12),
            )
            session.add(kunde)
            await session.flush()
            print(f"[seed]   Kunde angelegt: {kunde.name} ({kunde.kundennummer})")
        if not kunde.ansprechpartner and kunde_data["kundennummer"] in SEED_ANSPRECHPARTNER:
            kunde.ansprechpartner = SEED_ANSPRECHPARTNER[kunde_data["kundennummer"]]
        kunden_by_nummer[kunde_data["kundennummer"]] = kunde

        for anlage_data in kunde_data["anlagen"]:
            existing_anlage = await _get_or_none(
                session, Anlage, mandant_id=mandant.id, bezeichnung=anlage_data["bezeichnung"]
            )
            if existing_anlage is None:
                existing_anlage = Anlage(
                    mandant_id=mandant.id,
                    kunde_id=kunde.id,
                    bezeichnung=anlage_data["bezeichnung"],
                    anlagentyp=anlage_data["anlagentyp"],
                    qr_code=anlage_data.get("qr_code"),
                    adresse={"strasse": "Musterstraße 1", "plz": "12345", "ort": "Musterstadt"},
                )
                session.add(existing_anlage)
                await session.flush()
                print(f"[seed]     Anlage angelegt: {existing_anlage.bezeichnung}")
            anlagen_by_bezeichnung[anlage_data["bezeichnung"]] = existing_anlage

        for vertrag_data in kunde_data["vertraege"]:
            existing_vertrag = await _get_or_none(
                session, Vertrag, mandant_id=mandant.id, bezeichnung=vertrag_data["bezeichnung"]
            )
            if existing_vertrag is None:
                anlage = anlagen_by_bezeichnung.get(vertrag_data.get("anlage_bezeichnung"))
                session.add(
                    Vertrag(
                        mandant_id=mandant.id,
                        kunde_id=kunde.id,
                        anlage_id=anlage.id if anlage else None,
                        bezeichnung=vertrag_data["bezeichnung"],
                        abrechnungsart=vertrag_data["abrechnungsart"],
                        konditionen=vertrag_data["konditionen"],
                    )
                )
                await session.flush()
                print(f"[seed]     Vertrag angelegt: {vertrag_data['bezeichnung']}")

    return kunden_by_nummer


async def _seed_zuweisungen(session, mandant: Mandant, zuweisungen: dict[str, list[str]]) -> None:
    for email, kundennummern in zuweisungen.items():
        user = await _get_or_none(session, User, email=email)
        if user is None:
            continue
        for kundennummer in kundennummern:
            kunde = await _get_or_none(session, Kunde, mandant_id=mandant.id, kundennummer=kundennummer)
            if kunde is None:
                continue
            if await _get_or_none(session, KundeZuweisung, kunde_id=kunde.id, user_id=user.id) is None:
                session.add(KundeZuweisung(mandant_id=mandant.id, kunde_id=kunde.id, user_id=user.id))
                print(f"[seed]   Zuweisung: {email} -> {kundennummer}")
    await session.flush()


async def _seed_vorgaenge(
    session, mandant: Mandant, vorgaenge_data: list[dict], admin_user: User | None
) -> None:
    result = await session.execute(select(Anlage).where(Anlage.mandant_id == mandant.id))
    anlagen_by_bezeichnung = {a.bezeichnung: a for a in result.scalars().all()}
    result = await session.execute(select(Vertrag).where(Vertrag.mandant_id == mandant.id))
    vertraege_by_bezeichnung = {v.bezeichnung: v for v in result.scalars().all()}
    result = await session.execute(select(Kunde).where(Kunde.mandant_id == mandant.id))
    kunden_by_nummer = {k.kundennummer: k for k in result.scalars().all()}
    result = await session.execute(select(Tag).where(Tag.mandant_id == mandant.id))
    tags_by_label = {t.label: t for t in result.scalars().all()}

    for vorgang_data in vorgaenge_data:
        existing = await _get_or_none(
            session, Vorgang, mandant_id=mandant.id, vorgangsnummer=vorgang_data["vorgangsnummer"]
        )
        if existing is not None:
            continue

        anlage = anlagen_by_bezeichnung.get(vorgang_data.get("anlage_bezeichnung"))
        vertrag = vertraege_by_bezeichnung.get(vorgang_data.get("vertrag_bezeichnung"))
        kunde = kunden_by_nummer[vorgang_data["kundennummer"]]
        status = vorgang_data["status"]

        vorgang = Vorgang(
            mandant_id=mandant.id,
            vorgangsnummer=vorgang_data["vorgangsnummer"],
            kunde_id=kunde.id,
            anlage_id=anlage.id if anlage else None,
            vertrag_id=vertrag.id if vertrag else None,
            titel=vorgang_data["titel"],
            beschreibung=vorgang_data.get("beschreibung"),
            leistungstyp=vorgang_data["leistungstyp"],
            abrechnungsart=vorgang_data["abrechnungsart"],
            status=status,
            prioritaet=vorgang_data.get("prioritaet", 3),
        )
        if status in ("abgeschlossen", "abgerechnet"):
            vorgang.abgeschlossen_am = datetime.now(timezone.utc) - timedelta(days=3)
            # created_at defaultet auf jetzt -- ohne Rückdatierung läge der Abschluss
            # vor der Anlage und jede Durchlaufzeit wäre negativ.
            vorgang.created_at = (vorgang.abgeschlossen_am - timedelta(days=5)).replace(tzinfo=None)
        session.add(vorgang)
        await session.flush()

        session.add(
            VorgangEvent(
                mandant_id=mandant.id,
                vorgang_id=vorgang.id,
                event_type="system",
                author_user_id=admin_user.id if admin_user else None,
                is_system=True,
                body="Einsatz angelegt",
                payload={"status": "neu"},
            )
        )
        if vorgang_data.get("kommentar"):
            session.add(
                VorgangEvent(
                    mandant_id=mandant.id,
                    vorgang_id=vorgang.id,
                    event_type="kommentar",
                    author_user_id=admin_user.id if admin_user else None,
                    body=vorgang_data["kommentar"],
                )
            )
        if status != "neu":
            session.add(
                VorgangEvent(
                    mandant_id=mandant.id,
                    vorgang_id=vorgang.id,
                    event_type="status_change",
                    author_user_id=admin_user.id if admin_user else None,
                    payload={"von": "neu", "nach": status},
                )
            )

        for label in vorgang_data.get("tags", []):
            tag = tags_by_label.get(label)
            if tag is not None:
                session.add(
                    TagAssignment(
                        tag_id=tag.id,
                        entity_type="vorgang",
                        entity_id=vorgang.id,
                        mandant_id=mandant.id,
                    )
                )

        print(f"[seed]   Vorgang angelegt: {vorgang.vorgangsnummer} – {vorgang.titel} [{status}]")

    await session.flush()


# (ref, typ, titel, phase_ref, offset_tage, dauer_tage); Abhaengigkeiten als
# (vorgaenger, nachfolger, art, versatz_tage).
SEED_PROJEKT_VORLAGEN = [
    {
        "name": "Wärmepumpe Einfamilienhaus",
        "beschreibung": "Luft-Wasser-Wärmepumpe inkl. Hydraulik, Elektroanschluss und Inbetriebnahme.",
        "elemente": [
            ("p1", "phase", "Planung & Beschaffung", None, 0, 21),
            ("s1", "schritt", "Heizlastberechnung und Auslegung", "p1", 0, 5),
            ("s2", "schritt", "Förderantrag vorbereiten", "p1", 3, 5),
            ("m1", "meilenstein", "Wärmepumpe geliefert", "p1", 20, 1),
            ("p2", "phase", "Installation", None, 21, 12),
            ("s3", "schritt", "Fundament und Aufstellung Außengerät", "p2", 21, 2),
            ("s4", "schritt", "Hydraulik und Pufferspeicher", "p2", 23, 5),
            ("s5", "schritt", "Elektroanschluss und Absicherung", "p2", 24, 3),
            ("p3", "phase", "Inbetriebnahme", None, 33, 4),
            ("s6", "schritt", "Befüllen, Spülen, Dichtheitsprüfung", "p3", 33, 2),
            ("s7", "schritt", "Inbetriebnahme und Einweisung", "p3", 35, 1),
            ("m2", "meilenstein", "Abnahme", "p3", 36, 1),
        ],
        "abhaengigkeiten": [
            ("s1", "s2", "anfang_anfang", 3),
            ("s1", "m1", "ende_anfang", 0),
            ("m1", "s3", "ende_anfang", 0),
            ("s3", "s4", "ende_anfang", 0),
            ("s3", "s5", "ende_anfang", 1),
            ("s4", "s6", "ende_anfang", 0),
            ("s5", "s6", "ende_anfang", 0),
            ("s6", "s7", "ende_anfang", 0),
            ("s7", "m2", "ende_anfang", 0),
        ],
    },
    {
        "name": "Elektro-Sanierung Wohnung",
        "beschreibung": "Komplette Erneuerung der Elektroinstallation in einer Etagenwohnung.",
        "elemente": [
            ("p1", "phase", "Vorbereitung", None, 0, 5),
            ("s1", "schritt", "Bestandsaufnahme und Planung", "p1", 0, 3),
            ("m1", "meilenstein", "Material geliefert", "p1", 4, 1),
            ("p2", "phase", "Rohinstallation", None, 5, 8),
            ("s2", "schritt", "Stemmarbeiten und Leerrohre", "p2", 5, 3),
            ("s3", "schritt", "Kabel einziehen", "p2", 8, 3),
            ("s4", "schritt", "Zählerschrank erneuern", "p2", 10, 3),
            ("p3", "phase", "Fertigstellung", None, 15, 6),
            ("s5", "schritt", "Schalter, Steckdosen, Verteiler", "p3", 15, 3),
            ("s6", "schritt", "Prüfung nach VDE und Protokoll", "p3", 18, 2),
            ("m2", "meilenstein", "Übergabe an Kunden", "p3", 20, 1),
        ],
        "abhaengigkeiten": [
            ("s1", "m1", "ende_anfang", 0),
            ("m1", "s2", "ende_anfang", 0),
            ("s2", "s3", "ende_anfang", 0),
            ("s3", "s4", "anfang_anfang", 2),
            ("s3", "s5", "ende_anfang", 0),
            ("s4", "s6", "ende_ende", 0),
            ("s5", "s6", "ende_anfang", 0),
            ("s6", "m2", "ende_anfang", 0),
        ],
    },
]


async def _seed_projekt_vorlagen(session, mandant: Mandant, admin_user: User) -> None:
    for daten in SEED_PROJEKT_VORLAGEN:
        if await _get_or_none(session, ProjektVorlage, mandant_id=mandant.id, name=daten["name"]):
            continue
        vorlage = ProjektVorlage(
            mandant_id=mandant.id, name=daten["name"], beschreibung=daten["beschreibung"], erstellt_von=admin_user.id
        )
        session.add(vorlage)
        await session.flush()
        for reihenfolge, (ref, typ, titel, phase_ref, offset, dauer) in enumerate(daten["elemente"]):
            session.add(
                ProjektVorlageElement(
                    mandant_id=mandant.id,
                    vorlage_id=vorlage.id,
                    ref=ref,
                    typ=typ,
                    titel=titel,
                    phase_ref=phase_ref,
                    offset_tage=offset,
                    dauer_tage=dauer,
                    reihenfolge=reihenfolge,
                )
            )
        for vorgaenger, nachfolger, art, versatz in daten["abhaengigkeiten"]:
            session.add(
                ProjektVorlageAbhaengigkeit(
                    mandant_id=mandant.id,
                    vorlage_id=vorlage.id,
                    vorgaenger_ref=vorgaenger,
                    nachfolger_ref=nachfolger,
                    art=art,
                    versatz_tage=versatz,
                )
            )
        print(f"[seed]   Projektvorlage angelegt: {daten['name']}")
    await session.flush()


async def _seed_telefonate(session, mandant: Mandant, erfasser: User | None) -> None:
    if erfasser is None:
        return
    kunden = {
        k.kundennummer: k
        for k in (await session.execute(select(Kunde).where(Kunde.mandant_id == mandant.id))).scalars()
    }
    vorgaenge = {
        v.vorgangsnummer: v
        for v in (await session.execute(select(Vorgang).where(Vorgang.mandant_id == mandant.id))).scalars()
    }
    jetzt = datetime.now(timezone.utc)
    for (schluessel, kundennr, vorgangsnr, ap, name, nummer, richtung, ergebnis, tage_zurueck, dauer_min, notiz,
         rueckruf_tage) in SEED_TELEFONATE:
        kunde = kunden.get(kundennr)
        vorgang = vorgaenge.get(vorgangsnr) if vorgangsnr else None
        if kunde is None or (vorgangsnr and vorgang is None):
            continue
        client_uuid = uuid.uuid5(uuid.NAMESPACE_URL, f"fieldvibe-seed/telefonat/{mandant.id}/{schluessel}")
        if await _get_or_none(session, Telefonat, client_uuid=client_uuid) is not None:
            continue
        beginn = (jetzt - timedelta(days=tage_zurueck)).replace(hour=9, minute=30, second=0, microsecond=0)
        rueckruf_am = (
            (jetzt + timedelta(days=rueckruf_tage)).replace(hour=9, minute=0, second=0, microsecond=0)
            if rueckruf_tage
            else None
        )
        t = Telefonat(
            mandant_id=mandant.id,
            kunde_id=kunde.id,
            vorgang_id=vorgang.id if vorgang else None,
            ansprechpartner_id=uuid.UUID(_ap_id(ap)) if ap else None,
            partner_name=name,
            partner_nummer=nummer,
            richtung=richtung,
            ergebnis=ergebnis,
            beginn=beginn,
            dauer_sekunden=dauer_min * 60 if dauer_min else None,
            notiz=notiz,
            rueckruf_am=rueckruf_am,
            erfasst_von=erfasser.id,
            client_uuid=client_uuid,
        )
        session.add(t)
        await session.flush()
        if vorgang is not None:
            session.add(
                VorgangEvent(
                    mandant_id=mandant.id,
                    vorgang_id=vorgang.id,
                    event_type="telefonat",
                    author_user_id=erfasser.id,
                    body=notiz,
                    payload={
                        "telefonat_id": str(t.id),
                        "richtung": richtung,
                        "ergebnis": ergebnis,
                        "beginn": beginn.isoformat(),
                        "dauer_sekunden": t.dauer_sekunden,
                        "partner_name": name,
                        "partner_nummer": nummer,
                        "rueckruf_am": rueckruf_am.isoformat() if rueckruf_am else None,
                        "rueckruf_erledigt_am": None,
                        "zeit_gebucht": False,
                        "erfasst_von_name": erfasser.name,
                    },
                    ref_entity_type="telefonat",
                    ref_entity_id=t.id,
                )
            )
        print(f"[seed]   Telefonat angelegt: {name} ({ergebnis}) bei {kundennr}")
    await session.flush()


async def seed() -> None:
    async with system_session(grund="seed: demo-daten anlegen") as session:
        super_admin = await _get_or_none(session, User, email=SUPER_ADMIN_EMAIL)
        if super_admin is None:
            session.add(
                User(
                    mandant_id=None,
                    email=SUPER_ADMIN_EMAIL,
                    password_hash=hash_password(SUPER_ADMIN_PASSWORD),
                    role="super_admin",
                    name="Plattform Administrator",
                )
            )
            print(f"[seed] super_admin angelegt: {SUPER_ADMIN_EMAIL}")
        else:
            print(f"[seed] super_admin bereits vorhanden: {SUPER_ADMIN_EMAIL}")
        await session.flush()

        for mandant_data in MANDANTEN:
            mandant, admin_user = await _seed_users_and_mandant(session, mandant_data)
            await _seed_system_tags(session, mandant)
            await _seed_kunden(session, mandant, mandant_data["kunden"])
            await _seed_zuweisungen(session, mandant, mandant_data.get("zuweisungen", {}))
            await _seed_vorgaenge(session, mandant, mandant_data["vorgaenge"], admin_user)
            if mandant_data["slug"] == "mueller":
                await _seed_telefonate(session, mandant, admin_user)
            await _seed_projekt_vorlagen(session, mandant, admin_user)

    print("\n[seed] Fertig.")
    print(f"[seed] super_admin Passwort: {SUPER_ADMIN_PASSWORD}")
    print(f"[seed] Standard-Passwort für Mandanten-User: {DEFAULT_PASSWORD}")


if __name__ == "__main__":
    asyncio.run(seed())
