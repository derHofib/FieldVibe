"""Budgetrechnung eines Projekts (Recht projekte.budget_sehen, Pruefung in der Route).

Je Auftrag: Auftragswert (angenommene Angebote, sonst Netto der Rechnungen), Plankosten (auftraege.kosten_plan),
Istkosten (Lohn aus Zeiterfassung x Kostensatz des Mandanten, Material aus Verwendungen x Einzelpreis, Eingangs-
rechnungen mit auftrag_id) und abgerechnete Rechnungen. Eingangsrechnungen nur mit projekt_id (ohne Auftrag) gehen
in die Projektsumme ein. Ampel: Plankosten gesetzt und Kostenverbrauch mehr als 15 Prozentpunkte ueber dem
Fortschritt der Einsaetze."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.zeit import in_lokal, montag_der_woche
from app.models.angebot import Angebot
from app.models.auftrag import Auftrag
from app.models.eingangsrechnung import Eingangsrechnung, EingangsrechnungPosition
from app.models.mandant import Mandant
from app.models.material import Material, MaterialVerwendung
from app.models.projekt import Projekt
from app.models.rechnung import Rechnung
from app.models.termin import Termin
from app.models.vorgang import Vorgang
from app.models.zeiterfassung import Zeiterfassung
from app.schemas.projekt_budget import (
    BudgetAuftrag,
    BudgetBetrag,
    BudgetKennzahlen,
    BudgetKostenarten,
    BudgetLohn,
    BudgetMaterial,
    BudgetRead,
    BudgetVerlaufPunkt,
)
from app.services import angebot_service
from app.services.eingangsrechnung_service import netto_betrag

_NULL = Decimal("0")
_CENT = Decimal("0.01")
AMPEL_TOLERANZ = 0.15
# Eingangsrechnungs-Kategorien, die als "sonstige" Kosten laufen; wareneinkauf = Material, alles andere
# (auch keine Kategorie) Fremdleistung.
_SONSTIGE_KATEGORIEN = ("betriebskosten", "miete", "personal", "fahrzeug", "versicherung", "sonstiges")
_ERLEDIGT = ("abgeschlossen", "abgerechnet")


def _s(wert: Decimal) -> str:
    return f"{wert.quantize(_CENT):.2f}"


def _prozent(zaehler: Decimal, nenner: Decimal) -> float | None:
    if nenner == 0:
        return None
    return round(float(zaehler / nenner * 100), 1)


class _Kosten:
    """Kosten je Auftrag, aufgeschluesselt nach Art; auftrag_id None = nur dem Projekt zugeordnet."""

    def __init__(self) -> None:
        self.lohn = _NULL
        self.minuten = 0
        self.material = _NULL
        self.material_anzahl = 0
        self.fremd = _NULL
        self.sonstiges = _NULL

    @property
    def summe(self) -> Decimal:
        return self.lohn + self.material + self.fremd + self.sonstiges


async def _auftraege(session: AsyncSession, projekt_id: UUID) -> list[Auftrag]:
    return list(
        (
            await session.execute(
                select(Auftrag)
                .where(Auftrag.projekt_id == projekt_id, Auftrag.geloescht_am.is_(None), Auftrag.status != "storniert")
                .order_by(Auftrag.auftragsnummer)
            )
        )
        .scalars()
        .all()
    )


async def _auftragswerte(session: AsyncSession, auftrag_ids: list[UUID]) -> dict[UUID, Decimal]:
    werte: dict[UUID, Decimal] = defaultdict(lambda: _NULL)
    if not auftrag_ids:
        return werte
    angenommen: set[UUID] = set()
    for a in (
        await session.execute(
            select(Angebot).where(
                Angebot.auftrag_id.in_(auftrag_ids), Angebot.geloescht_am.is_(None), Angebot.status == "angenommen"
            )
        )
    ).scalars():
        netto, _ = angebot_service.summen(await angebot_service.positionen_fuer(session, a.id), a.mwst_satz)
        werte[a.auftrag_id] += netto
        angenommen.add(a.auftrag_id)
    # Auftraege im Status "angebot" (z. B. Nachtraege): das Netto des offenen Angebots, je Auftrag nur eines
    # (neuestes versendetes, sonst neuester Entwurf), damit Varianten nicht doppelt zaehlen.
    im_angebot = set(
        (
            await session.execute(
                select(Auftrag.id).where(Auftrag.id.in_(auftrag_ids), Auftrag.status == "angebot")
            )
        ).scalars()
    ) - angenommen
    offen_je_auftrag: dict[UUID, Angebot] = {}
    if im_angebot:
        for a in (
            await session.execute(
                select(Angebot)
                .where(
                    Angebot.auftrag_id.in_(im_angebot),
                    Angebot.geloescht_am.is_(None),
                    Angebot.status.in_(("entwurf", "versendet")),
                )
                .order_by(Angebot.created_at.desc())
            )
        ).scalars():
            bisher = offen_je_auftrag.get(a.auftrag_id)
            if bisher is None or (a.status == "versendet" and bisher.status != "versendet"):
                offen_je_auftrag[a.auftrag_id] = a
        for aid, a in offen_je_auftrag.items():
            netto, _ = angebot_service.summen(await angebot_service.positionen_fuer(session, a.id), a.mwst_satz)
            werte[aid] += netto
    # Ohne angenommenes oder offenes Angebot zaehlt das Netto der (nicht stornierten) Rechnungen am Auftrag.
    ohne = [i for i in auftrag_ids if i not in angenommen and i not in offen_je_auftrag]
    if ohne:
        for aid, netto in await session.execute(
            select(Rechnung.auftrag_id, func.coalesce(func.sum(Rechnung.betrag_netto), 0))
            .where(
                Rechnung.auftrag_id.in_(ohne),
                Rechnung.geloescht_am.is_(None),
                Rechnung.status != "storniert",
                Rechnung.ist_storno.is_(False),
            )
            .group_by(Rechnung.auftrag_id)
        ):
            werte[aid] += Decimal(str(netto))
    return werte


async def _abgerechnet(session: AsyncSession, auftrag_ids: list[UUID]) -> dict[UUID, Decimal]:
    if not auftrag_ids:
        return {}
    zeilen = await session.execute(
        select(Rechnung.auftrag_id, func.coalesce(func.sum(Rechnung.betrag_netto), 0))
        .where(
            Rechnung.auftrag_id.in_(auftrag_ids),
            Rechnung.geloescht_am.is_(None),
            Rechnung.status.not_in(("entwurf", "storniert")),
            Rechnung.ist_storno.is_(False),
        )
        .group_by(Rechnung.auftrag_id)
    )
    return {aid: Decimal(str(n)) for aid, n in zeilen}


async def _fortschritt(session: AsyncSession, auftrag_ids: list[UUID]) -> dict[UUID, tuple[int, int]]:
    """(erledigte, gesamte) Einsaetze je Auftrag ohne stornierte."""
    if not auftrag_ids:
        return {}
    zeilen = await session.execute(
        select(
            Vorgang.auftrag_id,
            func.count(Vorgang.id),
            func.count(Vorgang.id).filter(Vorgang.status.in_(_ERLEDIGT)),
        )
        .where(Vorgang.auftrag_id.in_(auftrag_ids), Vorgang.geloescht_am.is_(None), Vorgang.status != "storniert")
        .group_by(Vorgang.auftrag_id)
    )
    return {aid: (erledigt, gesamt) for aid, gesamt, erledigt in zeilen}


async def kosten_je_auftrag(
    session: AsyncSession, projekt_id: UUID, auftrag_ids: list[UUID], kostensatz: Decimal | None
) -> tuple[dict[UUID | None, _Kosten], list[tuple[date, Decimal]]]:
    """Kosten je Auftrag (None = nur Projekt) und die Einzelposten (Datum, Betrag) fuer den Verlauf."""
    je_auftrag, je_projekt, posten = await _kosten(session, [projekt_id], auftrag_ids, kostensatz)
    kosten: dict[UUID | None, _Kosten] = defaultdict(_Kosten, je_auftrag)
    if projekt_id in je_projekt:
        kosten[None] = je_projekt[projekt_id]
    return kosten, posten


async def _kosten(
    session: AsyncSession, projekt_ids: list[UUID], auftrag_ids: list[UUID], kostensatz: Decimal | None
) -> tuple[dict[UUID, _Kosten], dict[UUID, _Kosten], list[tuple[date, Decimal]]]:
    """Kosten je Auftrag, Kosten nur am Projekt (Eingangsrechnungen ohne Auftrag des Projekts) und Einzelposten.
    Nimmt mehrere Projekte auf einmal, damit die Projektliste nicht je Projekt rechnen muss."""
    kosten: dict[UUID, _Kosten] = defaultdict(_Kosten)
    nur_projekt: dict[UUID, _Kosten] = defaultdict(_Kosten)
    posten: list[tuple[date, Decimal]] = []
    satz = kostensatz or _NULL
    if auftrag_ids:
        for aid, start, ende in await session.execute(
            select(Vorgang.auftrag_id, Zeiterfassung.start_at, Zeiterfassung.ende_at)
            .join(Vorgang, Vorgang.id == Zeiterfassung.vorgang_id)
            .where(
                Vorgang.auftrag_id.in_(auftrag_ids),
                Zeiterfassung.ende_at.is_not(None),
                Zeiterfassung.geloescht_am.is_(None),
                Zeiterfassung.kategorie.in_(("auftrag", "fahrzeit")),
            )
        ):
            minuten = int((ende - start).total_seconds() // 60)
            k = kosten[aid]
            k.minuten += minuten
            betrag = satz * minuten / 60
            k.lohn += betrag
            posten.append((in_lokal(start).date(), betrag))
        for aid, menge, preis, erstellt in await session.execute(
            select(Vorgang.auftrag_id, MaterialVerwendung.menge, Material.einzelpreis, MaterialVerwendung.created_at)
            .join(Vorgang, Vorgang.id == MaterialVerwendung.vorgang_id)
            .join(Material, Material.id == MaterialVerwendung.material_id)
            .where(Vorgang.auftrag_id.in_(auftrag_ids))
        ):
            k = kosten[aid]
            k.material_anzahl += 1
            betrag = menge * (preis or _NULL)
            k.material += betrag
            posten.append((in_lokal(erstellt).date(), betrag))

    # Eingangsrechnungen: am Auftrag oder nur am Projekt.
    bedingung = Eingangsrechnung.projekt_id.in_(projekt_ids)
    if auftrag_ids:
        bedingung = bedingung | Eingangsrechnung.auftrag_id.in_(auftrag_ids)
    rechnungen = (
        (
            await session.execute(
                select(Eingangsrechnung).where(
                    bedingung, Eingangsrechnung.geloescht_am.is_(None), Eingangsrechnung.status != "storniert"
                )
            )
        )
        .scalars()
        .all()
    )
    if rechnungen:
        positionen: dict[UUID, list[EingangsrechnungPosition]] = defaultdict(list)
        for p in (
            await session.execute(
                select(EingangsrechnungPosition).where(
                    EingangsrechnungPosition.eingangsrechnung_id.in_([r.id for r in rechnungen])
                )
            )
        ).scalars():
            positionen[p.eingangsrechnung_id].append(p)
        for r in rechnungen:
            netto = netto_betrag(r, positionen[r.id])
            k = kosten[r.auftrag_id] if r.auftrag_id in auftrag_ids else nur_projekt[r.projekt_id]
            if r.kategorie == "wareneinkauf":
                k.material += netto
                k.material_anzahl += 1
            elif r.kategorie in _SONSTIGE_KATEGORIEN:
                k.sonstiges += netto
            else:
                k.fremd += netto
            posten.append((r.rechnungsdatum, netto))
    return kosten, nur_projekt, posten


def _ampel(auftrag: Auftrag, plan: Decimal, ist: Decimal, fortschritt: float) -> str:
    if auftrag.status == "angebot":
        return "angebot"
    if auftrag.status in ("abgeschlossen", "abgerechnet"):
        return "fertig"
    if plan > 0 and float(ist / plan) > fortschritt + AMPEL_TOLERANZ:
        return "ueber_plan"
    if plan > 0:
        return "im_plan"
    return "offen"


async def _verlauf(
    session: AsyncSession,
    projekt: Projekt,
    auftrag_ids: list[UUID],
    kosten_plan: Decimal,
    posten: list[tuple[date, Decimal]],
) -> list[BudgetVerlaufPunkt]:
    start, ende = projekt.start_am, projekt.ende_am
    if start is None or ende is None:
        # Ohne Projektzeitraum: erster bis letzter Einsatz (Termine und Zeitbuchungen der Auftraege).
        tage: list[date] = []
        if auftrag_ids:
            for (t,) in await session.execute(
                select(Termin.start_at)
                .join(Vorgang, Vorgang.id == Termin.vorgang_id)
                .where(Vorgang.auftrag_id.in_(auftrag_ids), Termin.geloescht_am.is_(None))
            ):
                tage.append(in_lokal(t).date())
        tage += [d for d, _ in posten]
        if not tage:
            return []
        start, ende = start or min(tage), ende or max(tage)
    if ende < start:
        ende = start
    heute = in_lokal(datetime.now(timezone.utc)).date()
    letzte_woche = max(montag_der_woche(ende), montag_der_woche(max([d for d, _ in posten], default=ende)))
    punkte: list[BudgetVerlaufPunkt] = []
    woche = montag_der_woche(start)
    gesamt_tage = max((ende - start).days, 1)
    while woche <= letzte_woche and len(punkte) < 520:
        anteil = min(max((woche - start).days / gesamt_tage, 0), 1)
        plan = kosten_plan * Decimal(str(round(anteil, 6)))
        ist = None
        if woche <= montag_der_woche(heute):
            bis = woche + timedelta(days=6)
            ist = _s(sum((b for d, b in posten if d <= bis), _NULL))
        punkte.append(BudgetVerlaufPunkt(datum=woche, plan_kumuliert=_s(plan), ist_kumuliert=ist))
        woche += timedelta(days=7)
    return punkte


async def berechnen(session: AsyncSession, projekt: Projekt) -> BudgetRead:
    mandant = await session.get(Mandant, projekt.mandant_id)
    kostensatz = mandant.kostensatz_stunde if mandant is not None else None
    auftraege = await _auftraege(session, projekt.id)
    ids = [a.id for a in auftraege]
    werte = await _auftragswerte(session, ids)
    abgerechnet = await _abgerechnet(session, ids)
    fortschritt = await _fortschritt(session, ids)
    kosten, posten = await kosten_je_auftrag(session, projekt.id, ids, kostensatz)

    beauftragt = nachtrag_offen = nachtrag_beauftragt = _NULL
    plan_summe = _NULL
    zeilen: list[BudgetAuftrag] = []
    erledigt_gesamt = einsaetze_gesamt = 0
    for a in auftraege:
        wert = werte[a.id]
        k = kosten.get(a.id) or _Kosten()
        plan = a.kosten_plan or _NULL
        erledigt, gesamt = fortschritt.get(a.id, (0, 0))
        fort = (erledigt / gesamt) if gesamt else (1.0 if a.status in ("abgeschlossen", "abgerechnet") else 0.0)
        if a.status == "angebot":
            if a.ist_nachtrag:
                nachtrag_offen += wert
        else:
            if a.ist_nachtrag:
                nachtrag_beauftragt += wert
            else:
                beauftragt += wert
            erledigt_gesamt += erledigt
            einsaetze_gesamt += gesamt
        plan_summe += plan
        ampel = _ampel(a, plan, k.summe, fort)
        zeilen.append(
            BudgetAuftrag(
                auftrag_id=a.id,
                auftragsnummer=a.auftragsnummer,
                titel=a.titel,
                status=a.status,
                ist_nachtrag=a.ist_nachtrag,
                auftragswert=_s(wert),
                kosten_plan=_s(plan) if a.kosten_plan is not None else None,
                kosten_ist=_s(k.summe),
                abgerechnet=_s(abgerechnet.get(a.id, _NULL)),
                fortschritt=round(fort, 3),
                ampel=ampel,
                ergebnis_prozent=_prozent(wert - k.summe, wert) if wert and a.status != "angebot" else None,
            )
        )

    gesamt_kosten = _Kosten()
    for k in kosten.values():
        gesamt_kosten.lohn += k.lohn
        gesamt_kosten.minuten += k.minuten
        gesamt_kosten.material += k.material
        gesamt_kosten.material_anzahl += k.material_anzahl
        gesamt_kosten.fremd += k.fremd
        gesamt_kosten.sonstiges += k.sonstiges
    reserve = projekt.budget_reserve or _NULL
    kosten_plan = plan_summe + reserve
    erloes = beauftragt + nachtrag_beauftragt
    abgerechnet_summe = sum(abgerechnet.values(), _NULL)
    prognose = erloes - max(kosten_plan, gesamt_kosten.summe)
    return BudgetRead(
        kennzahlen=BudgetKennzahlen(
            beauftragt=_s(beauftragt),
            nachtrag_offen=_s(nachtrag_offen),
            nachtrag_beauftragt=_s(nachtrag_beauftragt),
            kosten_plan=_s(kosten_plan),
            kosten_ist=_s(gesamt_kosten.summe),
            abgerechnet=_s(abgerechnet_summe),
            offen=_s(erloes - abgerechnet_summe),
            ergebnis_prognose=_s(prognose),
            ergebnis_prozent=_prozent(prognose, erloes),
            plan_prozent=round(erledigt_gesamt / einsaetze_gesamt * 100, 1) if einsaetze_gesamt else None,
        ),
        auftraege=zeilen,
        kostenarten=BudgetKostenarten(
            lohn=BudgetLohn(betrag=_s(gesamt_kosten.lohn), stunden=round(gesamt_kosten.minuten / 60, 1)),
            material=BudgetMaterial(betrag=_s(gesamt_kosten.material), anzahl=gesamt_kosten.material_anzahl),
            fremdleistung=BudgetBetrag(betrag=_s(gesamt_kosten.fremd)),
            sonstiges=BudgetBetrag(betrag=_s(gesamt_kosten.sonstiges)),
        ),
        verlauf=await _verlauf(session, projekt, ids, kosten_plan, posten),
        kostensatz_stunde=_s(kostensatz) if kostensatz is not None else None,
        kostensatz_fehlt=kostensatz is None,
        budget_reserve=_s(reserve) if projekt.budget_reserve is not None else None,
    )


class ProjektSumme:
    """Budget-Eckwerte eines Projekts fuer die Projektliste (gleiche Regeln wie berechnen, ohne Verlauf)."""

    def __init__(self) -> None:
        self.kosten_plan = _NULL
        self.kosten_ist = _NULL
        self.auftragswert = _NULL
        self.abgerechnet = _NULL
        self.erledigt = 0
        self.einsaetze = 0
        self.auftraege_ueber_plan = 0

    @property
    def ueber_plan(self) -> bool:
        fortschritt = self.erledigt / self.einsaetze if self.einsaetze else 0.0
        return self.kosten_plan > 0 and float(self.kosten_ist / self.kosten_plan) > fortschritt + AMPEL_TOLERANZ


async def summen_je_projekt(session: AsyncSession, projekte: list[Projekt]) -> dict[UUID, ProjektSumme]:
    if not projekte:
        return {}
    ids = [p.id for p in projekte]
    mandant = await session.get(Mandant, projekte[0].mandant_id)
    kostensatz = mandant.kostensatz_stunde if mandant is not None else None
    auftraege = list(
        (
            await session.execute(
                select(Auftrag).where(
                    Auftrag.projekt_id.in_(ids), Auftrag.geloescht_am.is_(None), Auftrag.status != "storniert"
                )
            )
        )
        .scalars()
        .all()
    )
    aids = [a.id for a in auftraege]
    werte = await _auftragswerte(session, aids)
    abgerechnet = await _abgerechnet(session, aids)
    fortschritt = await _fortschritt(session, aids)
    kosten, nur_projekt, _ = await _kosten(session, ids, aids, kostensatz)

    summen = {p.id: ProjektSumme() for p in projekte}
    for p in projekte:
        summen[p.id].kosten_plan += p.budget_reserve or _NULL
        if p.id in nur_projekt:
            summen[p.id].kosten_ist += nur_projekt[p.id].summe
    for a in auftraege:
        s = summen[a.projekt_id]
        k = kosten.get(a.id) or _Kosten()
        plan = a.kosten_plan or _NULL
        erledigt, gesamt = fortschritt.get(a.id, (0, 0))
        s.kosten_plan += plan
        s.kosten_ist += k.summe
        s.abgerechnet += abgerechnet.get(a.id, _NULL)
        if a.status != "angebot":
            s.auftragswert += werte[a.id]
            s.erledigt += erledigt
            s.einsaetze += gesamt
        fort = (erledigt / gesamt) if gesamt else (1.0 if a.status in _ERLEDIGT else 0.0)
        if _ampel(a, plan, k.summe, fort) == "ueber_plan":
            s.auftraege_ueber_plan += 1
    return summen
