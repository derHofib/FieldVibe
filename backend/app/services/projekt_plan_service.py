"""Kennzahlen der Projektliste (Steuerpult) und die Planungssicht des Reiters "Plan".

Kennzahlen kommen fuer alle Projekte der Liste in festen Gruppen-Abfragen (kein N+1). "Braucht dich" zaehlt nach
denselben Regeln wie projekt_akte_service._braucht_dich; aendert sich dort eine Regel, muss sie hier mitziehen."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.core.zeit import montag_der_woche, tagesbeginn_utc
from app.models.abwesenheit import Abwesenheitsantrag
from app.models.auftrag import Auftrag
from app.models.projekt import Projekt, ProjektAufgabe
from app.models.projekt_akte import ProjektBoard
from app.models.projekt_team import BautagebuchBehinderung, ProjektMitglied
from app.models.termin import Termin
from app.models.user import User
from app.models.vorgang import Vorgang
from app.schemas.projekt_plan import (
    AuslastungPerson,
    AuslastungZelle,
    BrauchtDichZaehler,
    ListenBudget,
    ListenMeilenstein,
    NichtEingeplant,
    PlanHinweis,
    PlanWoche,
    ProjektListenKennzahlen,
    ProjektPlanRead,
)
from app.services import abwesenheit_service, projekt_budget_service, projekt_service
from app.services.arbeitszeit_service import soll_fuer_tag
from app.services.projekt_akte_service import ANGEBOT_OFFEN_TAGE, _jetzt, heute
from app.services.vorgang_completion_service import VORGANG_STATUS_GESCHLOSSEN


def _geld(wert: Decimal) -> str:
    return f"{wert:.2f}"


# --- Projektliste -------------------------------------------------------------------------------------------------


async def listen_kennzahlen(
    session: AsyncSession, auth: AuthContext, projekte: list[Projekt]
) -> list[ProjektListenKennzahlen]:
    if not projekte:
        return []
    ids = [p.id for p in projekte]
    tag = heute()
    zaehler = {pid: BrauchtDichZaehler() for pid in ids}

    for pid, anzahl in await session.execute(
        select(BautagebuchBehinderung.projekt_id, func.count())
        .where(BautagebuchBehinderung.projekt_id.in_(ids), BautagebuchBehinderung.ende.is_(None))
        .group_by(BautagebuchBehinderung.projekt_id)
    ):
        zaehler[pid].behinderungen = anzahl

    fehlt: dict[UUID, set[str]] = defaultdict(set)
    for b in (await session.execute(select(ProjektBoard).where(ProjektBoard.projekt_id.in_(ids)))).scalars():
        fehlt[b.projekt_id].update(e["id"] for e in b.etiketten if e.get("farbe") == "fehlt")
    alle_fehlt = sorted(set().union(*fehlt.values())) if fehlt else []
    if alle_fehlt:
        for pid, etiketten in await session.execute(
            select(ProjektAufgabe.projekt_id, ProjektAufgabe.etiketten).where(
                ProjektAufgabe.projekt_id.in_(ids),
                ProjektAufgabe.geloescht_am.is_(None),
                ProjektAufgabe.typ == "aufgabe",
                ProjektAufgabe.erledigt_am.is_(None),
                ProjektAufgabe.etiketten.overlap(alle_fehlt),
            )
        ):
            if fehlt[pid] & set(etiketten):
                zaehler[pid].etiketten += 1

    naechster: dict[UUID, ListenMeilenstein] = {}
    for pid, titel, datum, erledigt_am, fortschritt in await session.execute(
        select(
            ProjektAufgabe.projekt_id,
            ProjektAufgabe.titel,
            ProjektAufgabe.start_am,
            ProjektAufgabe.erledigt_am,
            ProjektAufgabe.fortschritt,
        )
        .where(
            ProjektAufgabe.projekt_id.in_(ids),
            ProjektAufgabe.geloescht_am.is_(None),
            ProjektAufgabe.typ == "meilenstein",
            ProjektAufgabe.start_am.is_not(None),
        )
        .order_by(ProjektAufgabe.start_am, ProjektAufgabe.plan_reihenfolge)
    ):
        if erledigt_am is not None or fortschritt >= 100:
            continue
        if datum < tag:
            zaehler[pid].meilensteine_ueberfaellig += 1
        # Ein ueberfaelliger Meilenstein bleibt der "naechste", bis er erreicht ist -- sonst verschwindet er aus der Liste.
        naechster.setdefault(pid, ListenMeilenstein(titel=titel, datum=datum, ueberfaellig=datum < tag))

    grenze = _jetzt() - timedelta(days=ANGEBOT_OFFEN_TAGE)
    for pid, anzahl in await session.execute(
        select(Auftrag.projekt_id, func.count())
        .where(
            Auftrag.projekt_id.in_(ids),
            Auftrag.geloescht_am.is_(None),
            Auftrag.status == "angebot",
            Auftrag.created_at < grenze.replace(tzinfo=None),
        )
        .group_by(Auftrag.projekt_id)
    ):
        zaehler[pid].angebote_offen = anzahl

    summen = None
    if await projekt_service.hat_budget_recht(session, auth):
        summen = await projekt_budget_service.summen_je_projekt(session, projekte)

    ergebnis: list[ProjektListenKennzahlen] = []
    for p in projekte:
        z = zaehler[p.id]
        budget = None
        if summen is not None:
            s = summen[p.id]
            z.budget_ueberschritten = s.auftraege_ueber_plan
            budget = ListenBudget(
                kosten_ist=_geld(s.kosten_ist),
                kosten_plan=_geld(s.kosten_plan),
                auftragswert=_geld(s.auftragswert),
                abgerechnet=_geld(s.abgerechnet),
                ueber_plan=s.ueber_plan,
            )
        z.gesamt = z.behinderungen + z.etiketten + z.meilensteine_ueberfaellig + z.angebote_offen + z.budget_ueberschritten
        ergebnis.append(
            ProjektListenKennzahlen(
                projekt_id=p.id, naechster_meilenstein=naechster.get(p.id), braucht_dich=z, budget=budget
            )
        )
    return ergebnis


# --- Reiter "Plan" ------------------------------------------------------------------------------------------------

_TERMIN_NICHT_GEPLANT = ("abgesagt",)


def _stunden_im_fenster(start: datetime, ende: datetime, von: datetime, bis: datetime) -> float:
    anfang, schluss = max(start, von), min(ende, bis)
    return max((schluss - anfang).total_seconds(), 0) / 3600


async def _personen(session: AsyncSession, projekt: Projekt, einsatz_ids: list[UUID]) -> list[tuple[UUID, str]]:
    """Projektleitung, eingetragenes Team und alle, die einen Einsatz im Projekt haben oder dafuer eingeplant sind."""
    ids: set[UUID] = set()
    if projekt.projektleiter_id:
        ids.add(projekt.projektleiter_id)
    ids.update(
        (
            await session.execute(
                select(ProjektMitglied.user_id).where(
                    ProjektMitglied.projekt_id == projekt.id, ProjektMitglied.user_id.is_not(None)
                )
            )
        ).scalars()
    )
    if einsatz_ids:
        ids.update(
            (
                await session.execute(
                    select(Vorgang.zugewiesener_user_id).where(
                        Vorgang.id.in_(einsatz_ids), Vorgang.zugewiesener_user_id.is_not(None)
                    )
                )
            ).scalars()
        )
        ids.update(
            (
                await session.execute(
                    select(Termin.techniker_id).where(Termin.vorgang_id.in_(einsatz_ids), Termin.geloescht_am.is_(None))
                )
            ).scalars()
        )
    if not ids:
        return []
    return [
        (uid, name)
        for uid, name in await session.execute(select(User.id, User.name).where(User.id.in_(ids)).order_by(User.name))
    ]


async def plan(session: AsyncSession, projekt: Projekt, von: date, wochen: int) -> ProjektPlanRead:
    tag = heute()
    erster = montag_der_woche(von)
    montage = [erster + timedelta(days=7 * i) for i in range(wochen)]
    letzter_tag = montage[-1] + timedelta(days=6)

    einsaetze = projekt_service.einsaetze_im_projekt([projekt.id])
    einsatz_zeilen = (await session.execute(select(einsaetze.c.id, einsaetze.c.status))).all()
    einsatz_ids = [z.id for z in einsatz_zeilen]
    personen = await _personen(session, projekt, einsatz_ids)
    user_ids = {uid for uid, _ in personen}

    soll, feiertage = await abwesenheit_service.soll_und_feiertage_laden(session, user_ids, erster, letzter_tag)
    abwesend: dict[UUID, list[Abwesenheitsantrag]] = defaultdict(list)
    stunden: dict[tuple[UUID, date], float] = defaultdict(float)
    if user_ids:
        for a in (
            await session.execute(
                select(Abwesenheitsantrag).where(
                    Abwesenheitsantrag.user_id.in_(user_ids),
                    Abwesenheitsantrag.status == "genehmigt",
                    Abwesenheitsantrag.von <= letzter_tag,
                    Abwesenheitsantrag.bis >= erster,
                )
            )
        ).scalars():
            abwesend[a.user_id].append(a)
        fenster = [(m, tagesbeginn_utc(m), tagesbeginn_utc(m + timedelta(days=7))) for m in montage]
        for techniker, start, ende in await session.execute(
            select(Termin.techniker_id, Termin.start_at, Termin.ende_at).where(
                Termin.techniker_id.in_(user_ids),
                Termin.geloescht_am.is_(None),
                Termin.status.not_in(_TERMIN_NICHT_GEPLANT),
                Termin.ende_at > fenster[0][1],
                Termin.start_at < fenster[-1][2],
            )
        ):
            for montag, w_von, w_bis in fenster:
                anteil = _stunden_im_fenster(start, ende, w_von, w_bis)
                if anteil:
                    stunden[(techniker, montag)] += anteil

    def abwesenheit_am(uid: UUID, t: date) -> float:
        anteil = 0.0
        for a in abwesend[uid]:
            if a.von <= t <= a.bis:
                halb = (t == a.von and a.halber_tag_von) or (t == a.bis and a.halber_tag_bis)
                anteil = max(anteil, 0.5 if halb else 1.0)
        return anteil

    auslastung: list[AuslastungPerson] = []
    hinweise: list[PlanHinweis] = []
    for uid, name in personen:
        zellen: list[AuslastungZelle] = []
        for montag in montage:
            tage = [montag + timedelta(days=i) for i in range(7)]
            soll_summe: float | None = None
            frei = 0.0
            for t in tage:
                anteil = abwesenheit_am(uid, t)
                tag_soll = float(soll_fuer_tag(t, soll[uid], feiertage)) if soll[uid] else None
                if tag_soll is not None:
                    soll_summe = (soll_summe or 0.0) + tag_soll * (1 - anteil)
                if anteil and (tag_soll is None or tag_soll > 0):
                    frei += anteil
            geplant = round(stunden.get((uid, montag), 0.0), 1)
            zelle = AuslastungZelle(
                montag=montag,
                stunden=geplant,
                soll_stunden=round(soll_summe, 1) if soll_summe is not None else None,
                abwesend_tage=frei,
            )
            zellen.append(zelle)
            if montag >= montag_der_woche(tag) and zelle.soll_stunden is not None and geplant > zelle.soll_stunden:
                hinweise.append(
                    PlanHinweis(
                        art="ueberplant",
                        text=f"{name} ist in KW {montag.isocalendar().week} mit {geplant:g} Std. überplant "
                        f"(Soll {zelle.soll_stunden:g})",
                    )
                )
        auslastung.append(AuslastungPerson(user_id=uid, name=name, zellen=zellen))

    ueberfaellig = (
        await session.execute(
            select(ProjektAufgabe.titel, ProjektAufgabe.start_am)
            .where(
                ProjektAufgabe.projekt_id == projekt.id,
                ProjektAufgabe.geloescht_am.is_(None),
                ProjektAufgabe.typ == "meilenstein",
                ProjektAufgabe.erledigt_am.is_(None),
                ProjektAufgabe.fortschritt < 100,
                ProjektAufgabe.start_am < tag,
            )
            .order_by(ProjektAufgabe.start_am)
        )
    ).all()
    for titel, datum in ueberfaellig:
        hinweise.append(
            PlanHinweis(art="meilenstein_ueberfaellig", text=f"Meilenstein „{titel}“ ist seit {datum:%d.%m.} überfällig")
        )
    if not ueberfaellig:
        hinweise.append(PlanHinweis(art="meilensteine_ok", text="Kein Meilenstein überfällig", ok=True))

    return ProjektPlanRead(
        wochen=[
            PlanWoche(
                montag=m,
                kw=m.isocalendar().week,
                feiertage=sum(1 for i in range(5) if m + timedelta(days=i) in feiertage),
            )
            for m in montage
        ],
        auslastung=auslastung,
        nicht_eingeplant=await _nicht_eingeplant(session, projekt, einsatz_zeilen),
        hinweise=hinweise,
    )


async def _nicht_eingeplant(session: AsyncSession, projekt: Projekt, einsatz_zeilen) -> list[NichtEingeplant]:
    offene = [z.id for z in einsatz_zeilen if z.status not in VORGANG_STATUS_GESCHLOSSEN]
    eintraege: list[NichtEingeplant] = []
    if offene:
        mit_termin = select(Termin.vorgang_id).where(
            Termin.geloescht_am.is_(None), Termin.status.not_in(_TERMIN_NICHT_GEPLANT)
        )
        zeilen = await session.execute(
            select(Vorgang.id, Vorgang.vorgangsnummer, Vorgang.titel, Vorgang.auftrag_id, Auftrag.auftragsnummer, User.name)
            .outerjoin(Auftrag, Auftrag.id == Vorgang.auftrag_id)
            .outerjoin(User, User.id == Vorgang.zugewiesener_user_id)
            .where(Vorgang.id.in_(offene), Vorgang.id.not_in(mit_termin))
            .order_by(Vorgang.vorgangsnummer)
            .limit(50)
        )
        eintraege += [
            NichtEingeplant(
                art="einsatz", id=vid, nummer=nr, titel=titel, auftrag_id=aid, auftragsnummer=anr, zugewiesener_name=name
            )
            for vid, nr, titel, aid, anr, name in zeilen
        ]
    for a in (
        await session.execute(
            select(Auftrag)
            .where(Auftrag.projekt_id == projekt.id, Auftrag.geloescht_am.is_(None), Auftrag.status == "angebot")
            .order_by(Auftrag.auftragsnummer)
        )
    ).scalars():
        eintraege.append(
            NichtEingeplant(art="angebot", id=a.id, nummer=a.auftragsnummer, titel=a.titel, auftrag_id=a.id)
        )
    return eintraege
