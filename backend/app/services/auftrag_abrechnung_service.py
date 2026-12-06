"""Abrechnung aus Sicht des Auftrags: Belege, Abrechnungsstand, offene Posten je Einsatz (Reiter "Abrechnung",
Assistent "Rechnung aus Auftrag") und die mandantenweite Arbeitsliste "Abrechenbar".

Offene Posten kommen aus derselben Quelle wie die Uebernahme in eine Rechnung (positionen_vorschlaege_fuer_vorgang),
damit Anzeige und Uebernahme nie auseinanderlaufen."""
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.models.angebot import Angebot, AngebotPosition
from app.models.auftrag import Auftrag
from app.models.kunde import Kunde
from app.models.mandant import Mandant
from app.models.material import Material, MaterialVerwendung
from app.models.rechnung import Rechnung
from app.models.termin import Termin
from app.models.vorgang import Vorgang
from app.models.zeiterfassung import Zeiterfassung
from app.schemas.auftrag_abrechnung import (
    AbrechenbarerAuftrag,
    AbrechenbarerPosten,
    AuftragAbrechnung,
    AuftragBeleg,
    AuftragErgebnis,
    EinsatzAbrechnung,
)
from app.schemas.rechnung import RechnungPositionVorschlag
from app.services import angebot_service, auftrag_service, berechtigung_service, projekt_budget_service
from app.services.rechnung_service import positionen_vorschlaege_fuer_vorgang, to_read_model_bulk
from app.services.steuer_service import runde_cent
from app.services.zuweisung_service import erlaubte_kunde_ids

_NULL = Decimal("0")
# Fertig im Sinne der Abrechnung; abgerechnete Einsaetze haben keine offenen Posten mehr.
FERTIG_STATUS = ("abgeschlossen", "abgerechnet")


async def sichtbare_einsaetze(session: AsyncSession, auth: AuthContext, auftrag: Auftrag) -> list[Vorgang]:
    je_auftrag, sichtbar = await auftrag_service._einsaetze_laden(session, auth, [auftrag.id])
    return [v for v in je_auftrag.get(auftrag.id, []) if v.id in sichtbar]


async def angebote_des_auftrags(session: AsyncSession, auth: AuthContext, auftrag_id: UUID) -> list[Angebot]:
    bedingungen = [Angebot.auftrag_id == auftrag_id, Angebot.geloescht_am.is_(None)]
    erlaubt = await erlaubte_kunde_ids(session, auth)
    if erlaubt is not None:
        bedingungen.append(Angebot.kunde_id.in_(erlaubt))
    return list(
        (await session.execute(select(Angebot).where(*bedingungen).order_by(Angebot.created_at.desc()))).scalars().all()
    )


def massgebliches_angebot(angebote: list[Angebot]) -> Angebot | None:
    """Das angenommene Angebot (juengstes), sonst das juengste -- dieselbe Wahl wie die Auftragssummen."""
    return next((a for a in angebote if a.status == "angenommen"), angebote[0] if angebote else None)


def _netto(v: RechnungPositionVorschlag) -> Decimal:
    return runde_cent(v.menge * v.einzelpreis)


async def _im_angebot_pruefer(session: AsyncSession, angebot: Angebot | None):
    """Liefert eine Funktion Vorschlag -> im Angebot enthalten. Angebotspositionen tragen nur die LV-Herkunft, kein
    Material; Material gilt daher ueber Artikelnummer oder gleiche Bezeichnung als angeboten, Arbeitszeit, sobald
    das Angebot eine Lohnposition hat. Das ist eine Naeherung fuer den Hinweis "nicht im Angebot", keine Pruefung."""
    if angebot is None or angebot.status != "angenommen":
        return lambda _v, _m=None: False
    positionen: list[AngebotPosition] = [
        p for p in await angebot_service.positionen_fuer(session, angebot.id) if p.zeilentyp != "titel"
    ]
    lv_ids = {p.lv_position_id for p in positionen if p.lv_position_id}
    texte = {p.beschreibung.strip().casefold() for p in positionen}
    artikel = {p.artikelnummer.strip().casefold() for p in positionen if p.artikelnummer}
    mit_lohn = any(p.positionstyp == "arbeitszeit" for p in positionen)

    def pruefen(v: RechnungPositionVorschlag, material: Material | None = None) -> bool:
        if v.quelle == "leistung":
            return v.lv_position_id in lv_ids or v.beschreibung.strip().casefold() in texte
        if v.quelle == "material":
            if material is not None and material.artikelnummer and material.artikelnummer.strip().casefold() in artikel:
                return True
            return v.beschreibung.strip().casefold() in texte
        return mit_lohn

    return pruefen


async def einsatz_abrechnung(
    session: AsyncSession,
    vorgaenge: list[Vorgang],
    mandant: Mandant,
    angebot: Angebot | None = None,
) -> list[EinsatzAbrechnung]:
    im_angebot = await _im_angebot_pruefer(session, angebot)
    ids = [v.id for v in vorgaenge]
    termine: dict[UUID, datetime] = {}
    if ids:
        for vid, start in await session.execute(
            select(Termin.vorgang_id, Termin.start_at)
            .where(
                Termin.vorgang_id.in_(ids),
                Termin.geloescht_am.is_(None),
                Termin.status.in_(("geplant", "bestaetigt")),
                Termin.ende_at >= datetime.now(timezone.utc),
            )
            .order_by(Termin.start_at)
        ):
            termine.setdefault(vid, start)
    ergebnis = []
    for v in vorgaenge:
        if v.status == "storniert":
            continue
        eintrag = EinsatzAbrechnung(
            vorgang_id=v.id,
            vorgangsnummer=v.vorgangsnummer,
            titel=v.titel,
            status=v.status,
            fertig=v.status in FERTIG_STATUS,
            naechster_termin_start=termine.get(v.id),
        )
        if v.status != "abgerechnet":
            vorschlaege = await positionen_vorschlaege_fuer_vorgang(session, v.id, mandant)
            materialien = {}
            mat_ids = [x.material_id for x in vorschlaege if x.material_id]
            if mat_ids:
                materialien = {
                    m.id: m for m in (await session.execute(select(Material).where(Material.id.in_(mat_ids)))).scalars()
                }
            for x in vorschlaege:
                netto = _netto(x)
                eintrag.posten.append(
                    AbrechenbarerPosten(
                        **x.model_dump(),
                        netto=netto,
                        im_angebot=im_angebot(x, materialien.get(x.material_id)),
                    )
                )
                if x.quelle == "material":
                    eintrag.material_netto += netto
                else:
                    eintrag.lohn_netto += netto
                if x.quelle == "zeit":
                    eintrag.stunden_ohne_satz += x.menge
            eintrag.netto = eintrag.lohn_netto + eintrag.material_netto
        ergebnis.append(eintrag)
    return ergebnis


async def abrechnung(session: AsyncSession, auth: AuthContext, auftrag: Auftrag) -> AuftragAbrechnung:
    mandant = await session.get(Mandant, auth.mandant_id)
    angebote = await angebote_des_auftrags(session, auth, auftrag.id)
    angebot = massgebliches_angebot(angebote)
    ergebnis = AuftragAbrechnung()
    belege: list[AuftragBeleg] = []
    for a in angebote:
        netto, brutto = angebot_service.summen(await angebot_service.positionen_fuer(session, a.id), a.mwst_satz)
        belege.append(
            AuftragBeleg(
                art="angebot", id=a.id, nummer=a.angebotsnummer, status=a.status, created_at=a.created_at,
                versendet_am=a.versendet_am, erledigt_am=a.angenommen_am, netto=netto, brutto=brutto,
            )
        )
        if a is angebot:
            ergebnis.angebot_id, ergebnis.angebot_nummer, ergebnis.angebot_status = a.id, a.angebotsnummer, a.status
            ergebnis.auftragswert_netto = netto

    bedingungen = [Rechnung.auftrag_id == auftrag.id, Rechnung.geloescht_am.is_(None)]
    erlaubt = await erlaubte_kunde_ids(session, auth)
    if erlaubt is not None:
        bedingungen.append(Rechnung.kunde_id.in_(erlaubt))
    rechnungen = list(
        (await session.execute(select(Rechnung).where(*bedingungen).order_by(Rechnung.created_at))).scalars().all()
    )
    for r in await to_read_model_bulk(session, rechnungen):
        netto, brutto = Decimal(str(r.betrag_netto)), Decimal(str(r.betrag_brutto))
        belege.append(
            AuftragBeleg(
                art="rechnung", id=r.id, nummer=r.rechnungsnummer, rechnungsart=r.rechnungsart, status=r.status,
                created_at=r.created_at, versendet_am=r.versendet_am, erledigt_am=r.bezahlt_am, netto=netto,
                brutto=brutto, offen=Decimal(str(r.offener_betrag)), ist_ueberfaellig=r.ist_ueberfaellig,
                ist_storno=r.ist_storno,
            )
        )
        if r.status == "storniert" or r.ist_storno:
            continue
        if r.status == "entwurf":
            ergebnis.entwurf_netto += netto
            if r.rechnungsart == "schluss" and ergebnis.schluss_entwurf_id is None:
                ergebnis.schluss_entwurf_id = r.id
            continue
        ergebnis.abgerechnet_netto += netto
        bezahlt = Decimal(str(r.bezahlter_betrag))
        if brutto > 0:
            # Bezahlt ist ein Bruttobetrag; anteilig auf Netto umgerechnet, damit der Balken nur Netto zeigt.
            ergebnis.bezahlt_netto += runde_cent(netto * min(Decimal("1"), bezahlt / brutto))
        ergebnis.offen_brutto += max(Decimal(str(r.offener_betrag)), _NULL)
    belege.sort(key=lambda b: b.created_at)
    ergebnis.belege = belege
    if ergebnis.auftragswert_netto is not None:
        ergebnis.noch_abzurechnen_netto = max(ergebnis.auftragswert_netto - ergebnis.abgerechnet_netto, _NULL)

    ergebnis.einsaetze = await einsatz_abrechnung(
        session, await sichtbare_einsaetze(session, auth, auftrag), mandant, angebot
    )
    ergebnis.offene_posten_netto = sum((e.netto for e in ergebnis.einsaetze), _NULL)
    ergebnis.offene_stunden_ohne_satz = sum((e.stunden_ohne_satz for e in ergebnis.einsaetze), _NULL)

    if await berechtigung_service.hat_recht(session, auth, "projekte", "budget_sehen"):
        kostensatz = mandant.kostensatz_stunde if mandant is not None else None
        # Ohne Projekt eine Id, die keine Eingangsrechnung traegt: sonst zoege projekt_id IS NULL alle
        # projektlosen Eingangsrechnungen des Mandanten in die Abfrage.
        kosten, _ = await projekt_budget_service.kosten_je_auftrag(
            session, auftrag.projekt_id or UUID(int=0), [auftrag.id], kostensatz
        )
        k = kosten[auftrag.id]
        erloes = ergebnis.auftragswert_netto if ergebnis.auftragswert_netto is not None else ergebnis.abgerechnet_netto
        material = runde_cent(k.material + k.fremd + k.sonstiges)
        lohn = runde_cent(k.lohn)
        db = erloes - material - lohn
        ergebnis.ergebnis = AuftragErgebnis(
            erloes_netto=erloes,
            material_kosten=material,
            lohn_kosten=lohn,
            lohn_minuten=k.minuten,
            deckungsbeitrag=db,
            prozent=round(float(db / erloes * 100), 1) if erloes > 0 else None,
            kostensatz_fehlt=kostensatz is None,
        )
    return ergebnis


async def abrechenbare_auftraege(session: AsyncSession, auth: AuthContext) -> list[AbrechenbarerAuftrag]:
    """Auftraege mit fertigen Einsaetzen, an denen noch abrechenbare Zeit oder offenes Material haengt. Vorauswahl per
    SQL (dieselben Kriterien wie /abrechenbare-vorgaenge), Betraege dann je Einsatz aus den Vorschlaegen."""
    bedingungen = [
        Vorgang.geloescht_am.is_(None),
        Vorgang.auftrag_id.is_not(None),
        Vorgang.status == "abgeschlossen",
    ]
    erlaubt = await erlaubte_kunde_ids(session, auth)
    if erlaubt is not None:
        bedingungen.append(Vorgang.kunde_id.in_(erlaubt))
    mit_zeit = select(Zeiterfassung.vorgang_id).where(
        Zeiterfassung.kategorie.in_(("auftrag", "fahrzeit")),
        Zeiterfassung.abrechenbar.is_(True),
        Zeiterfassung.ende_at.is_not(None),
        Zeiterfassung.buchungsstatus == "gebucht",
        Zeiterfassung.geloescht_am.is_(None),
    )
    mit_material = select(MaterialVerwendung.vorgang_id).where(MaterialVerwendung.abrechnungsstatus == "offen")
    vorgaenge = list(
        (
            await session.execute(
                select(Vorgang)
                .where(*bedingungen, Vorgang.id.in_(mit_zeit) | Vorgang.id.in_(mit_material))
                .order_by(Vorgang.auftrag_id, Vorgang.einsatz_position)
            )
        )
        .scalars()
        .all()
    )
    if not vorgaenge:
        return []
    mandant = await session.get(Mandant, auth.mandant_id)
    je_auftrag: dict[UUID, list[Vorgang]] = defaultdict(list)
    for v in vorgaenge:
        je_auftrag[v.auftrag_id].append(v)
    auftraege = {
        a.id: a
        for a in (
            await session.execute(
                select(Auftrag).where(Auftrag.id.in_(je_auftrag.keys()), Auftrag.geloescht_am.is_(None))
            )
        ).scalars()
    }
    kunden_ids = {a.kunde_id for a in auftraege.values() if a.kunde_id}
    kunden = (
        {k: n for k, n in await session.execute(select(Kunde.id, Kunde.name).where(Kunde.id.in_(kunden_ids)))}
        if kunden_ids
        else {}
    )
    mit_angebot = set(
        (
            await session.execute(
                select(Angebot.auftrag_id).where(
                    Angebot.auftrag_id.in_(auftraege.keys()),
                    Angebot.status == "angenommen",
                    Angebot.geloescht_am.is_(None),
                )
            )
        )
        .scalars()
        .all()
    )
    # Absteigend sortiert: der Einsatz mit der kleinsten Position schreibt zuletzt und gewinnt.
    erste_art = {
        aid: art
        for aid, art in await session.execute(
            select(Vorgang.auftrag_id, Vorgang.abrechnungsart)
            .where(Vorgang.auftrag_id.in_(auftraege.keys()), Vorgang.geloescht_am.is_(None))
            .order_by(Vorgang.auftrag_id, Vorgang.einsatz_position.desc())
        )
    }
    ergebnis = []
    for aid, liste in je_auftrag.items():
        auftrag = auftraege.get(aid)
        if auftrag is None:
            continue
        einsaetze = [e for e in await einsatz_abrechnung(session, liste, mandant) if e.posten]
        if not einsaetze:
            continue
        ergebnis.append(
            AbrechenbarerAuftrag(
                auftrag_id=aid,
                auftragsnummer=auftrag.auftragsnummer,
                titel=auftrag.titel,
                kunde_id=auftrag.kunde_id,
                kunde_name=kunden.get(auftrag.kunde_id),
                einsaetze_fertig=len(einsaetze),
                netto=sum((e.netto for e in einsaetze), _NULL),
                stunden_ohne_satz=sum((e.stunden_ohne_satz for e in einsaetze), _NULL),
                fertig_seit=max((v.abgeschlossen_am for v in liste if v.abgeschlossen_am), default=None),
                abrechnungsart=erste_art.get(aid),
                hat_angebot=aid in mit_angebot,
            )
        )
    ergebnis.sort(key=lambda a: (a.fertig_seit or datetime.min.replace(tzinfo=timezone.utc)))
    return ergebnis

