"""Lesende Zusammenstellungen der Projektakte: Team, Auftraege, Uebersicht und Aktivitaet."""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.core.zeit import in_lokal, montag_der_woche, tagesbeginn_utc
from app.models.auftrag import Auftrag
from app.models.partner import Partner
from app.models.projekt import Projekt, ProjektAufgabe
from app.models.projekt_akte import ProjektBoard, ProjektDatei, ProjektKommentar
from app.models.projekt_team import BautagebuchBehinderung, BautagebuchEintrag, ProjektMitglied
from app.models.user import User
from app.models.vorgang import Vorgang
from app.models.zeiterfassung import Zeiterfassung
from app.schemas.projekt_akte import (
    AktivitaetEintrag,
    BrauchtDichEintrag,
    ProjektAuftraegeRead,
    ProjektAuftragSummen,
    ProjektAuftragZeile,
    ProjektUebersichtRead,
    TeamEintrag,
    UebersichtAufgaben,
    UebersichtBudget,
    UebersichtEinsaetze,
    UebersichtMeilenstein,
    UebersichtMeilensteinZeile,
    UebersichtZaehler,
)
from app.services import auftrag_service, berechtigung_service, projekt_budget_service, projekt_service, vor_ort_kontakt_service
from app.services.vorgang_completion_service import VORGANG_STATUS_GESCHLOSSEN

_ERLEDIGT = ("abgeschlossen", "abgerechnet")
# Verlaufsereignisse, die in der Projekt-Aktivitaet nur Rauschen waeren.
_VERLAUF_AUSGEBLENDET = ("zeit_start", "zeit_stop", "system", "zuordnung_geaendert")
_VERLAUF_TITEL = {
    "kommentar": "Kommentar",
    "status_change": "Statuswechsel",
    "foto": "Foto",
    "dokument": "Dokument",
    "mangel": "Mangel",
    "angebot": "Angebot",
    "material": "Material",
    "termin": "Termin",
    "rechnung_status": "Rechnung",
    "unterschrift": "Unterschrift",
    "formular": "Formular",
    "leistung": "Leistung",
    "telefonat": "Telefonat",
}
ANGEBOT_OFFEN_TAGE = 5


def _jetzt() -> datetime:
    return datetime.now(timezone.utc)


def heute() -> date:
    return in_lokal(_jetzt()).date()


# --- Team -------------------------------------------------------------------------------------------------------


async def team_laden(session: AsyncSession, projekt: Projekt) -> list[TeamEintrag]:
    mitglieder = list(
        (
            await session.execute(
                select(ProjektMitglied).where(ProjektMitglied.projekt_id == projekt.id).order_by(ProjektMitglied.created_at)
            )
        )
        .scalars()
        .all()
    )
    user_ids = {m.user_id for m in mitglieder if m.user_id}
    if projekt.projektleiter_id:
        user_ids.add(projekt.projektleiter_id)
    namen = (
        {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))}
        if user_ids
        else {}
    )
    partner_ids = {m.partner_id for m in mitglieder if m.partner_id}
    partner_namen = (
        {z[0]: z[1] for z in await session.execute(select(Partner.id, Partner.name).where(Partner.id.in_(partner_ids)))}
        if partner_ids
        else {}
    )

    # Zeit dieser Woche (Betriebs-Zeitzone) in Einsaetzen der Auftraege des Projekts.
    montag = montag_der_woche(heute())
    stunden: dict[UUID, float] = {}
    zeilen = await session.execute(
        select(
            Zeiterfassung.techniker_id,
            func.sum(func.extract("epoch", Zeiterfassung.ende_at - Zeiterfassung.start_at)),
        )
        .join(Vorgang, Vorgang.id == Zeiterfassung.vorgang_id)
        .join(Auftrag, Auftrag.id == Vorgang.auftrag_id)
        .where(
            Auftrag.projekt_id == projekt.id,
            Auftrag.geloescht_am.is_(None),
            Zeiterfassung.ende_at.is_not(None),
            Zeiterfassung.geloescht_am.is_(None),
            Zeiterfassung.kategorie.in_(("auftrag", "fahrzeit")),
            Zeiterfassung.start_at >= tagesbeginn_utc(montag),
            Zeiterfassung.start_at < tagesbeginn_utc(montag + timedelta(days=7)),
        )
        .group_by(Zeiterfassung.techniker_id)
    )
    for uid, sekunden in zeilen:
        stunden[uid] = round(float(Decimal(str(sekunden or 0)) / 3600), 1)

    ergebnis: list[TeamEintrag] = []
    leiter_id = projekt.projektleiter_id
    leiter_mitglied = next((m for m in mitglieder if m.user_id and m.user_id == leiter_id), None)
    if leiter_id is not None:
        ergebnis.append(
            TeamEintrag(
                id=leiter_mitglied.id if leiter_mitglied else None,
                art="user",
                user_id=leiter_id,
                name=namen.get(leiter_id, "?"),
                rolle=(leiter_mitglied.rolle if leiter_mitglied and leiter_mitglied.rolle else "Projektleitung"),
                ist_projektleitung=True,
                stunden_woche=stunden.get(leiter_id, 0.0),
            )
        )
    for m in mitglieder:
        if m is leiter_mitglied:
            continue
        ergebnis.append(
            TeamEintrag(
                id=m.id,
                art="user" if m.user_id else "partner",
                user_id=m.user_id,
                partner_id=m.partner_id,
                name=namen.get(m.user_id, "?") if m.user_id else partner_namen.get(m.partner_id, "?"),
                rolle=m.rolle,
                stunden_woche=stunden.get(m.user_id, 0.0) if m.user_id else 0.0,
            )
        )
    for z in await vor_ort_kontakt_service.kontakte_fuer_ziel(session, projekt=projekt):
        k = z.kontakt
        ergebnis.append(
            TeamEintrag(
                id=k.id, art="kontakt", name=k.name or k.telefon or "?", rolle=k.rolle, telefon=k.telefon, email=k.email
            )
        )
    return ergebnis


# --- Auftraege ----------------------------------------------------------------------------------------------------


async def auftraege_des_projekts(session: AsyncSession, auth: AuthContext, projekt: Projekt) -> list[Auftrag]:
    stmt = auftrag_service.liste_stmt(
        status_liste=None,
        nur_offen=False,
        kunde_id=None,
        projekt_id=projekt.id,
        q=None,
        mir_zugewiesen_user_id=None,
        ueberfaellig=False,
    )
    klausel = await auftrag_service.sichtbarkeits_klausel(session, auth)
    if klausel is not None:
        stmt = stmt.where(klausel)
    return list((await session.execute(stmt)).scalars().all())


async def auftraege_liste(session: AsyncSession, auth: AuthContext, projekt: Projekt) -> ProjektAuftraegeRead:
    auftraege = await auftraege_des_projekts(session, auth, projekt)
    reads = await auftrag_service.anreichern(session, auth, auftraege)
    je_auftrag, sichtbar = await auftrag_service._einsaetze_laden(session, auth, [a.id for a in auftraege])
    summen = ProjektAuftragSummen()
    mit_betraegen = await berechtigung_service.hat_recht(session, auth, "abrechnung", "sehen")
    wert_summe = abgerechnet_summe = Decimal("0")
    zeilen: list[ProjektAuftragZeile] = []
    for auftrag, read in zip(auftraege, reads):
        vorgaenge = je_auftrag.get(auftrag.id, [])
        s = await auftrag_service._summen(session, auth, auftrag, vorgaenge, sichtbar)
        zeile = ProjektAuftragZeile(
            **read.model_dump(),
            auftragswert=s.angebot_netto,
            abgerechnet=s.abgerechnet_netto if mit_betraegen else None,
            zeit_minuten=s.zeit_minuten,
            einsaetze=await auftrag_service._einsaetze_kurz(session, auth, vorgaenge, sichtbar),
        )
        zeilen.append(zeile)
        summen.zeit_minuten += s.zeit_minuten
        summen.einsaetze_gesamt += read.einsaetze_gesamt
        summen.einsaetze_erledigt += read.einsaetze_erledigt
        if s.angebot_netto is not None:
            wert_summe += Decimal(s.angebot_netto)
        if mit_betraegen:
            abgerechnet_summe += Decimal(s.abgerechnet_netto)
    if mit_betraegen:
        summen.auftragswert = f"{wert_summe:.2f}"
        summen.abgerechnet = f"{abgerechnet_summe:.2f}"
    return ProjektAuftraegeRead(auftraege=zeilen, summen=summen)


# --- Uebersicht ---------------------------------------------------------------------------------------------------


def _link(projekt: Projekt, reiter: str) -> str:
    return f"/projekte/{projekt.projektnummer}/{reiter}"


async def uebersicht(session: AsyncSession, auth: AuthContext, projekt: Projekt) -> ProjektUebersichtRead:
    tag = heute()
    auftraege = await auftraege_des_projekts(session, auth, projekt)
    aktive = [a for a in auftraege if a.status != "storniert"]
    einsaetze = projekt_service.einsaetze_im_projekt([projekt.id])
    # Sichtbare Auftraege wie bisher; direkt am Projekt haengende Einsaetze ohne Auftrag zaehlen immer.
    einsaetze_gesamt, einsaetze_erledigt = (
        await session.execute(
            select(
                func.count(),
                func.count().filter(einsaetze.c.status.in_(sorted(VORGANG_STATUS_GESCHLOSSEN))),
            ).where(or_(einsaetze.c.auftrag_id.is_(None), einsaetze.c.auftrag_id.in_([a.id for a in auftraege])))
        )
    ).one()

    karten = ProjektAufgabe
    aktiv = (
        karten.projekt_id == projekt.id,
        karten.geloescht_am.is_(None),
        karten.typ == "aufgabe",
        karten.eltern_aufgabe_id.is_(None),
        karten.board_id.is_not(None),
    )
    offen = await session.scalar(select(func.count(karten.id)).where(*aktiv, karten.erledigt_am.is_(None))) or 0
    ueberfaellig = (
        await session.scalar(
            select(func.count(karten.id)).where(*aktiv, karten.erledigt_am.is_(None), karten.faelligkeit_am < tag)
        )
        or 0
    )
    boards = await session.scalar(select(func.count(ProjektBoard.id)).where(ProjektBoard.projekt_id == projekt.id)) or 0

    meilensteine = list(
        (
            await session.execute(
                select(karten)
                .where(
                    karten.projekt_id == projekt.id, karten.geloescht_am.is_(None), karten.typ == "meilenstein"
                )
                .order_by(karten.start_am.asc().nulls_last(), karten.plan_reihenfolge)
            )
        )
        .scalars()
        .all()
    )

    def erreicht(m: ProjektAufgabe) -> bool:
        return m.erledigt_am is not None or m.fortschritt >= 100

    zeilen: list[UebersichtMeilensteinZeile] = []
    laeuft_vergeben = False
    for m in meilensteine:
        if erreicht(m):
            status = "erreicht"
        elif m.start_am is not None and m.start_am < tag:
            status = "ueberfaellig"
        elif not laeuft_vergeben:
            status = "laeuft"
            laeuft_vergeben = True
        else:
            status = "offen"
        zeilen.append(UebersichtMeilensteinZeile(id=m.id, titel=m.titel, datum=m.start_am, status=status))
    # Naechster Meilenstein = fruehester noch nicht erreichter mit Datum ab heute.
    naechster = next(
        (m for m in meilensteine if not erreicht(m) and m.start_am is not None and m.start_am >= tag), None
    )

    budget = None
    darf_budget = await projekt_service.hat_budget_recht(session, auth)
    budget_daten = None
    if darf_budget:
        budget_daten = await projekt_budget_service.berechnen(session, projekt)
        kosten_plan = Decimal(budget_daten.kennzahlen.kosten_plan)
        ist = Decimal(budget_daten.kennzahlen.kosten_ist)
        budget = UebersichtBudget(
            kosten_ist=budget_daten.kennzahlen.kosten_ist,
            kosten_plan=budget_daten.kennzahlen.kosten_plan,
            prozent=round(float(ist / kosten_plan * 100), 1) if kosten_plan > 0 else None,
        )

    return ProjektUebersichtRead(
        auftraege=UebersichtZaehler(
            gesamt=len(aktive), fertig=sum(1 for a in aktive if a.status in _ERLEDIGT)
        ),
        einsaetze=UebersichtEinsaetze(gesamt=einsaetze_gesamt, erledigt=einsaetze_erledigt),
        budget=budget,
        naechster_meilenstein=(
            UebersichtMeilenstein(
                id=naechster.id,
                titel=naechster.titel,
                datum=naechster.start_am,
                tage_bis=(naechster.start_am - tag).days,
            )
            if naechster is not None
            else None
        ),
        aufgaben=UebersichtAufgaben(offen=offen, ueberfaellig=ueberfaellig, boards=boards),
        meilensteine=zeilen[:6],
        team=await team_laden(session, projekt),
        braucht_dich=await _braucht_dich(session, projekt, aktive, meilensteine, tag, budget_daten),
    )


async def _braucht_dich(
    session: AsyncSession,
    projekt: Projekt,
    auftraege: list[Auftrag],
    meilensteine: list[ProjektAufgabe],
    tag: date,
    budget,
) -> list[BrauchtDichEintrag]:
    eintraege: list[BrauchtDichEintrag] = []
    for b in (
        await session.execute(
            select(BautagebuchBehinderung)
            .where(BautagebuchBehinderung.projekt_id == projekt.id, BautagebuchBehinderung.ende.is_(None))
            .order_by(BautagebuchBehinderung.beginn)
        )
    ).scalars():
        eintraege.append(
            BrauchtDichEintrag(
                art="behinderung",
                titel=f"Behinderung: {b.ursache[:80]}",
                untertitel=f"seit {b.beginn:%d.%m.%Y}",
                farbe="fehlt",
                link=_link(projekt, "bautagebuch"),
            )
        )

    boards = (await session.execute(select(ProjektBoard).where(ProjektBoard.projekt_id == projekt.id))).scalars().all()
    fehlt: dict[str, tuple[str, str]] = {}
    for b in boards:
        for e in b.etiketten:
            if e.get("farbe") == "fehlt":
                fehlt[e["id"]] = (e["name"], b.name)
    if fehlt:
        karten = (
            await session.execute(
                select(ProjektAufgabe)
                .where(
                    ProjektAufgabe.projekt_id == projekt.id,
                    ProjektAufgabe.geloescht_am.is_(None),
                    ProjektAufgabe.typ == "aufgabe",
                    ProjektAufgabe.erledigt_am.is_(None),
                    ProjektAufgabe.etiketten.overlap(list(fehlt)),
                )
                .order_by(ProjektAufgabe.created_at)
            )
        ).scalars()
        for k in karten:
            name, board_name = fehlt[next(e for e in k.etiketten if e in fehlt)]
            eintraege.append(
                BrauchtDichEintrag(
                    art="etikett", titel=k.titel, untertitel=f"{name} · {board_name}", farbe="fehlt",
                    link=_link(projekt, "boards"),
                )
            )

    for m in meilensteine:
        if m.erledigt_am is None and m.fortschritt < 100 and m.start_am is not None and m.start_am < tag:
            eintraege.append(
                BrauchtDichEintrag(
                    art="meilenstein_ueberfaellig",
                    titel=m.titel,
                    untertitel=f"{(tag - m.start_am).days} Tage überfällig",
                    farbe="fehlt",
                    link=_link(projekt, "zeitplan"),
                )
            )

    grenze = _jetzt() - timedelta(days=ANGEBOT_OFFEN_TAGE)
    for a in auftraege:
        if a.status == "angebot" and a.created_at < grenze:
            eintraege.append(
                BrauchtDichEintrag(
                    art="angebot_offen",
                    titel=f"{a.auftragsnummer} {a.titel}",
                    untertitel=f"Angebot seit {(_jetzt() - a.created_at).days} Tagen offen",
                    farbe="wartet",
                    link=f"/auftraege/{a.id}",
                )
            )

    if budget is not None:
        for zeile in budget.auftraege:
            if zeile.ampel == "ueber_plan":
                eintraege.append(
                    BrauchtDichEintrag(
                        art="budget_ueberschritten",
                        titel=f"{zeile.auftragsnummer} {zeile.titel}",
                        untertitel="Kosten über Plan",
                        farbe="fehlt",
                        link=_link(projekt, "budget"),
                    )
                )
    return eintraege


# --- Aktivitaet ---------------------------------------------------------------------------------------------------


async def aktivitaet(
    session: AsyncSession, auth: AuthContext, projekt: Projekt, limit: int
) -> list[AktivitaetEintrag]:
    eintraege: list[AktivitaetEintrag] = []
    autoren: list[tuple[AktivitaetEintrag, UUID | None]] = []

    kommentare = (
        (
            await session.execute(
                select(ProjektKommentar)
                .where(ProjektKommentar.projekt_id == projekt.id, ProjektKommentar.geloescht_am.is_(None))
                .order_by(ProjektKommentar.created_at.desc())
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    for k in kommentare:
        eintrag = AktivitaetEintrag(
            art="kommentar", zeit=k.created_at, titel="Kommentar", text=k.text, id=k.id, autor_id=k.autor_id
        )
        eintraege.append(eintrag)
        autoren.append((eintrag, k.autor_id))

    # Verlauf: je Auftrag die neuesten Ereignisse (nur fuer die sichtbaren Auftraege).
    for auftrag in (await auftraege_des_projekts(session, auth, projekt))[:30]:
        for e in await auftrag_service.verlauf(
            session, auth, auftrag, vorgang_id=None, typen=None, limit=limit, vor_id=None
        ):
            if e.event_type in _VERLAUF_AUSGEBLENDET:
                continue
            eintraege.append(
                AktivitaetEintrag(
                    art="auftrag_verlauf",
                    zeit=e.created_at,
                    autor_name=e.autor_name,
                    titel=_VERLAUF_TITEL.get(e.event_type, e.event_type),
                    text=e.body,
                    auftragsnummer=auftrag.auftragsnummer,
                    link=f"/auftraege/{auftrag.id}",
                )
            )

    for d in (
        await session.execute(
            select(ProjektDatei)
            .where(ProjektDatei.projekt_id == projekt.id, ProjektDatei.geloescht_am.is_(None))
            .order_by(ProjektDatei.created_at.desc())
            .limit(limit)
        )
    ).scalars():
        eintrag = AktivitaetEintrag(
            art="datei",
            zeit=d.created_at,
            titel=d.dateiname,
            text=f"{d.ordner or 'Ablage'}" + (f" · Stand {d.stand}" if d.stand else ""),
            link=_link(projekt, "dateien"),
        )
        eintraege.append(eintrag)
        autoren.append((eintrag, d.hochgeladen_von))

    for k in (
        await session.execute(
            select(ProjektAufgabe)
            .where(
                ProjektAufgabe.projekt_id == projekt.id,
                ProjektAufgabe.geloescht_am.is_(None),
                ProjektAufgabe.typ == "aufgabe",
                ProjektAufgabe.erledigt_am.is_not(None),
            )
            .order_by(ProjektAufgabe.erledigt_am.desc())
            .limit(limit)
        )
    ).scalars():
        eintrag = AktivitaetEintrag(
            art="karte_erledigt", zeit=k.erledigt_am, titel=k.titel, text="Aufgabe erledigt", link=_link(projekt, "boards")
        )
        eintraege.append(eintrag)
        autoren.append((eintrag, k.zugewiesen_an))

    for b in (
        await session.execute(
            select(BautagebuchEintrag)
            .where(BautagebuchEintrag.projekt_id == projekt.id)
            .order_by(BautagebuchEintrag.created_at.desc())
            .limit(limit)
        )
    ).scalars():
        eintraege.append(
            AktivitaetEintrag(
                art="bautagebuch",
                zeit=b.created_at,
                titel=f"Bautagebuch Nr. {b.nummer} vom {b.datum:%d.%m.%Y}",
                text="abgeschlossen" if b.status == "abgeschlossen" else "Entwurf",
                link=_link(projekt, "bautagebuch"),
            )
        )

    ids = {uid for _, uid in autoren if uid}
    namen = (
        {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(ids)))} if ids else {}
    )
    for eintrag, uid in autoren:
        eintrag.autor_name = namen.get(uid) if uid else None
    for eintrag in eintraege:
        # vorgang_events.created_at ist ohne Zeitzone (UTC) gespeichert; ohne Angleichen scheitert der Vergleich.
        if eintrag.zeit.tzinfo is None:
            eintrag.zeit = eintrag.zeit.replace(tzinfo=timezone.utc)
    eintraege.sort(key=lambda e: e.zeit, reverse=True)
    return eintraege[:limit]
