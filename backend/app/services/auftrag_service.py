"""Auftrag als zentrale Akte (docs/konzepte/AUFTRAG_ZENTRAL.md): Sichtbarkeit, Anreicherung der Liste ohne N+1,
Detail mit Einsaetzen und Summen, Dokumente und Verlauf ueber alle Einsaetze.

Sichtbar ist ein Auftrag, wenn der Nutzer einen Einsatz sehen darf oder der Kunde im Kunden-Scope liegt. Einsaetze,
die er nicht sehen darf, erscheinen nur als Kurzzeile (nur_kurz); eigenstaendig gefuehrte Einsaetze fehlen ohne das
Recht vorgaenge.eigenstaendig_setzen ganz."""
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.models.angebot import Angebot
from app.models.anlage import Anlage
from app.models.auftrag import Auftrag
from app.models.email_log import EmailLog
from app.models.form_modul import FormSchema, FormSubmission
from app.models.kunde import Kunde
from app.models.mangel import Mangel
from app.models.partner import Partner
from app.models.rechnung import Rechnung
from app.models.telefonat import Telefonat
from app.models.termin import Termin
from app.models.user import User
from app.models.vorgang import Vorgang
from app.models.vorgang_anlage import VorgangAnlage
from app.models.vorgang_event import VorgangEvent
from app.models.zeiterfassung import Zeiterfassung
from app.schemas.auftrag import (
    AuftragDetail,
    AuftragDokument,
    AuftragLaeuft,
    AuftragNaechsterTermin,
    AuftragPerson,
    AuftragRead,
    AuftragStandortKurz,
    AuftragSummen,
    AuftragVerlaufEintrag,
    EinsatzKurz,
)
from app.models.standort import Standort
from app.models.projekt import Projekt
from app.services import (
    angebot_service,
    berechtigung_service,
    leistungsort_service,
    projekt_datei_service,
    rechnung_service,
    storage_service,
    vor_ort_kontakt_service,
)
from app.services.rechnungsart_service import rechnungsart_label
from app.services.vorgang_completion_service import VORGANG_STATUS_GESCHLOSSEN
from app.services.vorgang_event_service import to_read_model
from app.services.vorgang_verknuepfung_service import hat_eigenstaendig_recht
from app.services.zuweisung_service import erlaubte_kunde_ids, vorgang_scope_filter

_GESCHLOSSEN = sorted(VORGANG_STATUS_GESCHLOSSEN)
# Auftragsstatus, die als "offen" gelten (Filter nur_offen).
OFFENE_AUFTRAG_STATUS = ("angebot", "offen", "in_arbeit")


def like_muster(suche: str) -> str:
    escaped = suche.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


# --- Sichtbarkeit ------------------------------------------------------------


async def einsatz_basis_bedingungen(session: AsyncSession, auth: AuthContext) -> list:
    """Nicht geloeschte Einsaetze; eigenstaendig gefuehrte nur mit dem Recht (sonst verriete der Auftrag die Zuordnung)."""
    bedingungen = [Vorgang.geloescht_am.is_(None)]
    if not await hat_eigenstaendig_recht(session, auth):
        bedingungen.append(Vorgang.verknuepfung_eigenstaendig.is_(False))
    return bedingungen


async def sichtbarkeits_klausel(session: AsyncSession, auth: AuthContext):
    """WHERE-Klausel fuer Auftrag-Abfragen (None = unbeschraenkt)."""
    scope = await vorgang_scope_filter(session, auth)
    if scope is None:
        # Vorgaenge-Scope "mandant" hebt den Kunden-Scope nicht auf (nur_zugewiesene_kunden); Auftraege ohne Kunde bleiben sichtbar.
        kunden = await erlaubte_kunde_ids(session, auth)
        return None if kunden is None else or_(Auftrag.kunde_id.is_(None), Auftrag.kunde_id.in_(kunden))
    sichtbare_einsaetze = select(Vorgang.auftrag_id).where(*await einsatz_basis_bedingungen(session, auth), scope)
    bedingungen = [Auftrag.id.in_(sichtbare_einsaetze)]
    kunden = await erlaubte_kunde_ids(session, auth)
    if kunden is not None:
        bedingungen.append(Auftrag.kunde_id.in_(kunden))
    return or_(*bedingungen)


async def require_auftrag(session: AsyncSession, auth: AuthContext, auftrag_id: UUID) -> Auftrag:
    auftrag = await session.get(Auftrag, auftrag_id)
    if auftrag is None or auftrag.geloescht_am is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auftrag nicht gefunden")
    klausel = await sichtbarkeits_klausel(session, auth)
    if klausel is not None:
        sichtbar = await session.scalar(select(Auftrag.id).where(Auftrag.id == auftrag_id, klausel))
        if sichtbar is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Auftrag nicht gefunden")
    return auftrag


async def _einsaetze_laden(
    session: AsyncSession, auth: AuthContext, auftrag_ids: list[UUID]
) -> tuple[dict[UUID, list[Vorgang]], set[UUID]]:
    """Alle (nicht ausgeblendeten) Einsaetze je Auftrag, sortiert nach Position, und die Ids der davon sichtbaren."""
    if not auftrag_ids:
        return {}, set()
    vorgaenge = (
        (
            await session.execute(
                select(Vorgang)
                .where(Vorgang.auftrag_id.in_(auftrag_ids), *await einsatz_basis_bedingungen(session, auth))
                .order_by(Vorgang.auftrag_id, Vorgang.einsatz_position, Vorgang.created_at, Vorgang.id)
            )
        )
        .scalars()
        .all()
    )
    je_auftrag: dict[UUID, list[Vorgang]] = {}
    for v in vorgaenge:
        je_auftrag.setdefault(v.auftrag_id, []).append(v)
    scope = await vorgang_scope_filter(session, auth)
    if scope is None:
        sichtbar = {v.id for v in vorgaenge}
    else:
        sichtbar = set(
            (await session.execute(select(Vorgang.id).where(Vorgang.id.in_([v.id for v in vorgaenge]), scope)))
            .scalars()
            .all()
        )
    return je_auftrag, sichtbar


# --- Anreicherung ------------------------------------------------------------


async def _zeit_minuten(session: AsyncSession, vorgang_ids: list[UUID]) -> dict[UUID, int]:
    if not vorgang_ids:
        return {}
    zeilen = await session.execute(
        select(
            Zeiterfassung.vorgang_id,
            func.sum(func.extract("epoch", Zeiterfassung.ende_at - Zeiterfassung.start_at)),
        )
        .where(
            Zeiterfassung.vorgang_id.in_(vorgang_ids),
            Zeiterfassung.ende_at.is_not(None),
            Zeiterfassung.geloescht_am.is_(None),
            Zeiterfassung.kategorie.in_(("auftrag", "fahrzeit")),
        )
        .group_by(Zeiterfassung.vorgang_id)
    )
    return {z[0]: int(Decimal(str(z[1] or 0)) // 60) for z in zeilen}


async def anreichern(session: AsyncSession, auth: AuthContext, auftraege: list[Auftrag]) -> list[AuftragRead]:
    """Auftraege -> AuftragRead mit Kunde/Projekt/Leistungsort und den aus den Einsaetzen abgeleiteten Feldern
    (je Datenart eine gruppierte Abfrage statt je Auftrag)."""
    if not auftraege:
        return []
    auftrag_ids = [a.id for a in auftraege]
    je_auftrag, sichtbar = await _einsaetze_laden(session, auth, auftrag_ids)
    alle_ids = [v.id for vs in je_auftrag.values() for v in vs]
    sichtbare_ids = [i for i in alle_ids if i in sichtbar]

    rechnung_an = await leistungsort_service.kunden_kurz(
        session, {a.rechnung_an_kunde_id for a in auftraege if a.rechnung_an_kunde_id is not None}
    )
    kunden_namen: dict[UUID, str] = {}
    kunden_ansprechpartner: dict[UUID, list] = {}
    kunde_ids = {a.kunde_id for a in auftraege if a.kunde_id is not None}
    if kunde_ids:
        zeilen = (
            await session.execute(select(Kunde.id, Kunde.name, Kunde.ansprechpartner).where(Kunde.id.in_(kunde_ids)))
        ).all()
        kunden_namen = {z.id: z.name for z in zeilen}
        kunden_ansprechpartner = {z.id: z.ansprechpartner or [] for z in zeilen}
    standorte: dict[UUID, Standort] = {}
    standort_ids = {a.standort_id for a in auftraege if a.standort_id is not None}
    if standort_ids:
        standorte = {
            s.id: s for s in (await session.execute(select(Standort).where(Standort.id.in_(standort_ids)))).scalars()
        }
    projekt_namen: dict[UUID, str] = {}
    projekt_ids = {a.projekt_id for a in auftraege if a.projekt_id is not None}
    if projekt_ids:
        projekt_namen = {
            z.id: z.name for z in await session.execute(select(Projekt.id, Projekt.name).where(Projekt.id.in_(projekt_ids)))
        }

    # Laufende Zeit und naechste Termine nur fuer sichtbare Einsaetze (sonst verriete der Auftrag fremde Zeiten).
    laufend: dict[UUID, Zeiterfassung] = {}
    termine: dict[UUID, Termin] = {}
    if sichtbare_ids:
        for z in (
            await session.execute(
                select(Zeiterfassung)
                .where(
                    Zeiterfassung.vorgang_id.in_(sichtbare_ids),
                    Zeiterfassung.ende_at.is_(None),
                    Zeiterfassung.geloescht_am.is_(None),
                )
                .order_by(Zeiterfassung.start_at)
            )
        ).scalars():
            laufend.setdefault(z.vorgang_id, z)
        for t in (
            await session.execute(
                select(Termin)
                .where(
                    Termin.vorgang_id.in_(sichtbare_ids),
                    Termin.geloescht_am.is_(None),
                    Termin.status.in_(("geplant", "bestaetigt")),
                    Termin.ende_at >= datetime.now(timezone.utc),
                )
                .order_by(Termin.start_at)
            )
        ).scalars():
            termine.setdefault(t.vorgang_id, t)

    user_ids = {v.zugewiesener_user_id for v in (vorgang for vs in je_auftrag.values() for vorgang in vs) if v.zugewiesener_user_id}
    user_ids |= {z.techniker_id for z in laufend.values()} | {t.techniker_id for t in termine.values()}
    user_namen: dict[UUID, str] = {}
    if user_ids:
        user_namen = {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))}

    gelesen = []
    for auftrag in auftraege:
        read = AuftragRead.model_validate(auftrag)
        vorgaenge = je_auftrag.get(auftrag.id, [])
        read.kunde_name = kunden_namen.get(auftrag.kunde_id) if auftrag.kunde_id else None
        read.projekt_name = projekt_namen.get(auftrag.projekt_id) if auftrag.projekt_id else None
        standort = standorte.get(auftrag.standort_id) if auftrag.standort_id else None
        if standort is not None:
            read.standort = AuftragStandortKurz(id=standort.id, bezeichnung=standort.bezeichnung, adresse=standort.adresse)
        if auftrag.kunde_id is not None:
            read.ansprechpartner = vor_ort_kontakt_service.ansprechpartner_aufloesen(
                kunden_ansprechpartner.get(auftrag.kunde_id), auftrag.ansprechpartner_id
            )
        if auftrag.rechnung_an_kunde_id is not None:
            read.rechnung_an = rechnung_an.get(auftrag.rechnung_an_kunde_id)

        read.vorgaenge_gesamt = read.einsaetze_gesamt = len(vorgaenge)
        read.vorgaenge_erledigt = read.einsaetze_erledigt = sum(1 for v in vorgaenge if v.status in VORGANG_STATUS_GESCHLOSSEN)

        meine = [v for v in vorgaenge if v.id in sichtbar]
        offene = [v for v in meine if v.status not in VORGANG_STATUS_GESCHLOSSEN]
        faellig = [v.faelligkeit_am for v in offene if v.faelligkeit_am is not None]
        read.faelligkeit_am = min(faellig) if faellig else None
        read.prioritaet = max((v.prioritaet for v in offene), default=None)
        if meine:
            read.leistungstyp = meine[0].leistungstyp
            read.abrechnungsart = meine[0].abrechnungsart
            read.erster_einsatz_id = meine[0].id
        gesehen: set[UUID] = set()
        for v in meine:
            if v.status != "storniert" and v.zugewiesener_user_id and v.zugewiesener_user_id not in gesehen:
                gesehen.add(v.zugewiesener_user_id)
                read.zustaendige.append(
                    AuftragPerson(user_id=v.zugewiesener_user_id, name=user_namen.get(v.zugewiesener_user_id, "?"))
                )
        zeiten = [(laufend[v.id], v) for v in meine if v.id in laufend]
        if zeiten:
            z, v = zeiten[0]
            read.laeuft = AuftragLaeuft(
                user_id=z.techniker_id, name=user_namen.get(z.techniker_id, "?"), start_at=z.start_at, vorgang_id=v.id
            )
        naechste = sorted(((termine[v.id], v) for v in meine if v.id in termine), key=lambda p: p[0].start_at)
        if naechste:
            t, v = naechste[0]
            read.naechster_termin = AuftragNaechsterTermin(
                start_at=t.start_at,
                ende_at=t.ende_at,
                vorgang_id=v.id,
                einsatz_titel=v.titel,
                user_name=user_namen.get(t.techniker_id),
            )
        gelesen.append(read)
    return gelesen


# --- Detail ------------------------------------------------------------------


async def _einsaetze_kurz(
    session: AsyncSession, auth: AuthContext, vorgaenge: list[Vorgang], sichtbar: set[UUID]
) -> list[EinsatzKurz]:
    meine_ids = [v.id for v in vorgaenge if v.id in sichtbar]
    zeit = await _zeit_minuten(session, meine_ids)
    laufende: set[UUID] = set()
    termine: dict[UUID, datetime] = {}
    spanne: dict[UUID, tuple[datetime, datetime]] = {}
    if meine_ids:
        laufende = set(
            (
                await session.execute(
                    select(Zeiterfassung.vorgang_id).where(
                        Zeiterfassung.vorgang_id.in_(meine_ids),
                        Zeiterfassung.ende_at.is_(None),
                        Zeiterfassung.geloescht_am.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        for t in (
            await session.execute(
                select(Termin.vorgang_id, Termin.start_at)
                .where(
                    Termin.vorgang_id.in_(meine_ids),
                    Termin.geloescht_am.is_(None),
                    Termin.status.in_(("geplant", "bestaetigt")),
                    Termin.ende_at >= datetime.now(timezone.utc),
                )
                .order_by(Termin.start_at)
            )
        ):
            termine.setdefault(t[0], t[1])
        for vid, von, bis in await session.execute(
            select(Termin.vorgang_id, func.min(Termin.start_at), func.max(Termin.start_at))
            .where(Termin.vorgang_id.in_(meine_ids), Termin.geloescht_am.is_(None), Termin.status != "abgesagt")
            .group_by(Termin.vorgang_id)
        ):
            spanne[vid] = (von, bis)
    user_ids = {v.zugewiesener_user_id for v in vorgaenge if v.zugewiesener_user_id and v.id in sichtbar}
    user_namen = (
        {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(user_ids)))}
        if user_ids
        else {}
    )
    partner_ids = {v.partner_id for v in vorgaenge if v.partner_id and v.id in sichtbar}
    partner_namen = (
        {z[0]: z[1] for z in await session.execute(select(Partner.id, Partner.name).where(Partner.id.in_(partner_ids)))}
        if partner_ids
        else {}
    )
    ergebnis = []
    for v in vorgaenge:
        ok = v.id in sichtbar
        ergebnis.append(
            EinsatzKurz(
                id=v.id,
                vorgangsnummer=v.vorgangsnummer,
                titel=v.titel,
                status=v.status,
                einsatz_position=v.einsatz_position,
                zugewiesener_user_id=v.zugewiesener_user_id if ok else None,
                zugewiesener_name=user_namen.get(v.zugewiesener_user_id) if ok and v.zugewiesener_user_id else None,
                partner_name=partner_namen.get(v.partner_id) if ok and v.partner_id else None,
                faelligkeit_am=v.faelligkeit_am if ok else None,
                prioritaet=v.prioritaet,
                leistungstyp=v.leistungstyp,
                naechster_termin_start=termine.get(v.id),
                termin_von=spanne.get(v.id, (None, None))[0],
                termin_bis=spanne.get(v.id, (None, None))[1],
                zeit_minuten=zeit.get(v.id, 0),
                laeuft=v.id in laufende,
                nur_kurz=not ok,
            )
        )
    return ergebnis


async def _anlagen_anzahl(session: AsyncSession, vorgaenge: list[Vorgang]) -> int:
    if not vorgaenge:
        return 0
    ids = {v.anlage_id for v in vorgaenge if v.anlage_id}
    ids |= set(
        (await session.execute(select(VorgangAnlage.anlage_id).where(VorgangAnlage.vorgang_id.in_([v.id for v in vorgaenge]))))
        .scalars()
        .all()
    )
    if not ids:
        return 0
    return await session.scalar(select(func.count(Anlage.id)).where(Anlage.id.in_(ids), Anlage.geloescht_am.is_(None))) or 0


def _dezimal(wert: Decimal) -> str:
    return f"{wert:.2f}"


async def _beleg_kundenklausel(session: AsyncSession, auth: AuthContext, spalte):
    erlaubt = await erlaubte_kunde_ids(session, auth)
    return None if erlaubt is None else spalte.in_(erlaubt)


async def _summen(
    session: AsyncSession, auth: AuthContext, auftrag: Auftrag, vorgaenge: list[Vorgang], sichtbar: set[UUID]
) -> AuftragSummen:
    summen = AuftragSummen()
    alle_ids = [v.id for v in vorgaenge]
    summen.zeit_minuten = sum((await _zeit_minuten(session, alle_ids)).values())
    if alle_ids:
        summen.offene_maengel = (
            await session.scalar(
                select(func.count(Mangel.id)).where(
                    Mangel.vorgang_id.in_(alle_ids),
                    Mangel.geloescht_am.is_(None),
                    Mangel.status.not_in(("behoben", "abgelehnt")),
                )
            )
            or 0
        )
    summen.anlagen = await _anlagen_anzahl(session, [v for v in vorgaenge if v.id in sichtbar])
    if await berechtigung_service.hat_recht(session, auth, "abrechnung", "sehen"):
        kundenklausel = await _beleg_kundenklausel(session, auth, Angebot.kunde_id)
        angebote = (
            (
                await session.execute(
                    select(Angebot)
                    .where(Angebot.auftrag_id == auftrag.id, Angebot.geloescht_am.is_(None))
                    .where(*([kundenklausel] if kundenklausel is not None else []))
                    .order_by(Angebot.created_at.desc())
                )
            )
            .scalars()
            .all()
        )
        gewaehlt = next((a for a in angebote if a.status == "angenommen"), angebote[0] if angebote else None)
        if gewaehlt is not None:
            netto, _ = angebot_service.summen(await angebot_service.positionen_fuer(session, gewaehlt.id), gewaehlt.mwst_satz)
            summen.angebot_netto = _dezimal(netto)
        rechnungen_klausel = await _beleg_kundenklausel(session, auth, Rechnung.kunde_id)
        rechnungen = (
            (
                await session.execute(
                    select(Rechnung).where(
                        Rechnung.auftrag_id == auftrag.id,
                        Rechnung.geloescht_am.is_(None),
                        Rechnung.status.not_in(("storniert", "entwurf")),
                        Rechnung.ist_storno.is_(False),
                        *([rechnungen_klausel] if rechnungen_klausel is not None else []),
                    )
                )
            )
            .scalars()
            .all()
        )
        # Wie im Reiter Abrechnung: Positionen sind die Quelle der Wahrheit (betrag_netto ist bei Positionsrechnungen 0),
        # Entwürfe zählen noch nicht als abgerechnet.
        positionen = await rechnung_service.positionen_fuer_mehrere(session, [r.id for r in rechnungen])
        abgerechnet = sum((rechnung_service.netto_betrag(r, positionen.get(r.id, [])) for r in rechnungen), Decimal("0"))
        summen.abgerechnet_netto = _dezimal(abgerechnet)
    return summen


async def detail(session: AsyncSession, auth: AuthContext, auftrag: Auftrag) -> AuftragDetail:
    [kopf] = await anreichern(session, auth, [auftrag])
    je_auftrag, sichtbar = await _einsaetze_laden(session, auth, [auftrag.id])
    vorgaenge = je_auftrag.get(auftrag.id, [])
    summen = await _summen(session, auth, auftrag, vorgaenge, sichtbar)
    summen.dokumente = len(await dokumente(session, auth, auftrag))
    summen.verlauf = await verlauf_anzahl(session, auth, auftrag)
    return AuftragDetail(
        **dict(kopf),
        einsaetze=await _einsaetze_kurz(session, auth, vorgaenge, sichtbar),
        summen=summen,
    )


# --- Dokumente ---------------------------------------------------------------


async def dokumente(
    session: AsyncSession,
    auth: AuthContext,
    auftrag: Auftrag,
    *,
    arten: set[str] | None = None,
    vorgang_id: UUID | None = None,
    ohne_projektdateien: bool = False,
) -> list[AuftragDokument]:
    je_auftrag, sichtbar = await _einsaetze_laden(session, auth, [auftrag.id])
    vorgaenge = {v.id: v for v in je_auftrag.get(auftrag.id, []) if v.id in sichtbar}
    ids = [i for i in vorgaenge if vorgang_id is None or i == vorgang_id]

    def nummer(vid: UUID | None) -> str | None:
        return vorgaenge[vid].vorgangsnummer if vid in vorgaenge else None

    def gewuenscht(art: str) -> bool:
        return arten is None or art in arten

    ergebnis: list[AuftragDokument] = []

    if await berechtigung_service.hat_recht(session, auth, "abrechnung", "sehen"):
        # Belege am Einsatz-Filter nur, wenn der Einsatz gemeint ist; ohne Filter alle des Auftrags.
        def beleg_bedingung(modell):
            bed = [modell.auftrag_id == auftrag.id, modell.geloescht_am.is_(None)]
            if vorgang_id is not None:
                bed.append(modell.vorgang_id == vorgang_id)
            return bed

        if gewuenscht("angebot"):
            klausel = await _beleg_kundenklausel(session, auth, Angebot.kunde_id)
            for a in (
                await session.execute(select(Angebot).where(*beleg_bedingung(Angebot), *([klausel] if klausel is not None else [])))
            ).scalars():
                netto, _ = angebot_service.summen(await angebot_service.positionen_fuer(session, a.id), a.mwst_satz)
                ergebnis.append(
                    AuftragDokument(
                        art="angebot", id=str(a.id), titel=a.angebotsnummer, untertitel="Angebot", datum=a.created_at,
                        status=a.status, betrag_netto=_dezimal(netto), vorgang_id=a.vorgang_id,
                        vorgangsnummer=nummer(a.vorgang_id), link=f"/angebote/{a.id}", download_url=f"/api/angebote/{a.id}/pdf",
                    )
                )
        if gewuenscht("rechnung") or gewuenscht("abschlag"):
            klausel = await _beleg_kundenklausel(session, auth, Rechnung.kunde_id)
            for r in (
                await session.execute(select(Rechnung).where(*beleg_bedingung(Rechnung), *([klausel] if klausel is not None else [])))
            ).scalars():
                art = "abschlag" if r.rechnungsart == "abschlag" else "rechnung"
                if not gewuenscht(art):
                    continue
                ergebnis.append(
                    AuftragDokument(
                        art=art, id=str(r.id), titel=r.rechnungsnummer, untertitel=rechnungsart_label(r), datum=r.created_at,
                        status=r.status, betrag_netto=_dezimal(r.betrag_netto), vorgang_id=r.vorgang_id,
                        vorgangsnummer=nummer(r.vorgang_id), link=f"/rechnungen/{r.id}", download_url=f"/api/rechnungen/{r.id}/pdf",
                    )
                )

    if ids and gewuenscht("formular"):
        zeilen = await session.execute(
            select(FormSubmission, FormSchema.name)
            .join(FormSchema, FormSchema.id == FormSubmission.schema_id)
            .where(FormSubmission.vorgang_id.in_(ids))
        )
        for sub, schema_name in zeilen:
            ergebnis.append(
                AuftragDokument(
                    art="formular", id=str(sub.id), titel=schema_name,
                    untertitel="abgeschlossen" if sub.abgeschlossen_am else "in Bearbeitung",
                    datum=sub.abgeschlossen_am or sub.created_at, status=sub.status,
                    vorgang_id=sub.vorgang_id, vorgangsnummer=nummer(sub.vorgang_id),
                )
            )

    if ids and (gewuenscht("foto") or gewuenscht("datei")):
        arten_events = [t for t, a in (("foto", "foto"), ("dokument", "datei")) if gewuenscht(a)]
        for e in (
            await session.execute(
                select(VorgangEvent).where(VorgangEvent.vorgang_id.in_(ids), VorgangEvent.event_type.in_(arten_events))
            )
        ).scalars():
            payload = e.payload or {}
            key, thumb = payload.get("key"), payload.get("thumbnail_key")
            ist_foto = e.event_type == "foto"
            ergebnis.append(
                AuftragDokument(
                    art="foto" if ist_foto else "datei",
                    id=str(e.id),
                    titel=(e.body or payload.get("dateiname") or ("Foto" if ist_foto else "Dokument")),
                    untertitel=payload.get("dateiname") if e.body else None,
                    datum=e.created_at,
                    vorgang_id=e.vorgang_id,
                    vorgangsnummer=nummer(e.vorgang_id),
                    download_url=storage_service.presigned_get_url(key) if key else None,
                    vorschau_url=storage_service.presigned_get_url(thumb) if thumb else None,
                )
            )

    if ids and gewuenscht("mail"):
        for m in (
            await session.execute(select(EmailLog).where(EmailLog.entity_type == "vorgang", EmailLog.entity_id.in_(ids)))
        ).scalars():
            ergebnis.append(
                AuftragDokument(
                    art="mail", id=str(m.id), titel=m.betreff, untertitel=m.empfaenger, datum=m.created_at,
                    status=m.status, vorgang_id=m.entity_id, vorgangsnummer=nummer(m.entity_id),
                )
            )

    if ids and gewuenscht("telefonat"):
        for t in (
            await session.execute(
                select(Telefonat).where(Telefonat.vorgang_id.in_(ids), Telefonat.geloescht_am.is_(None))
            )
        ).scalars():
            ergebnis.append(
                AuftragDokument(
                    art="telefonat", id=str(t.id), titel=t.partner_name,
                    untertitel=f"{'Eingehend' if t.richtung == 'eingehend' else 'Ausgehend'} · {t.ergebnis}",
                    datum=t.beginn, status=t.ergebnis, vorgang_id=t.vorgang_id, vorgangsnummer=nummer(t.vorgang_id),
                )
            )

    # Projektdateien mit Bezug auf diesen Auftrag (nur aktuelle Staende). ohne_projektdateien: die Projekt-Dateiliste
    # "aus Auftraegen" soll sie nicht doppelt zeigen.
    if not ohne_projektdateien and vorgang_id is None and auftrag.projekt_id and gewuenscht("datei"):
        sieht_alle = await berechtigung_service.hat_recht(session, auth, "projekte", "sehen")
        alle = await projekt_datei_service.alle_dateien(session, auftrag.projekt_id)
        for d in projekt_datei_service.aktuelle(alle):
            if d.auftrag_id != auftrag.id or not (sieht_alle or d.sichtbar_feld):
                continue
            ergebnis.append(
                AuftragDokument(
                    art="datei", id=str(d.id), titel=d.dateiname,
                    untertitel=f"Projektablage{' · ' + d.ordner if d.ordner else ''}", datum=d.created_at,
                    download_url=f"/api/projekte/{d.projekt_id}/dateien/{d.id}/url",
                )
            )

    ergebnis.sort(key=lambda d: d.datum, reverse=True)
    return ergebnis


# --- Verlauf -----------------------------------------------------------------


async def _verlauf_bedingungen(session: AsyncSession, auth: AuthContext, auftrag: Auftrag) -> list:
    """Ereignisse direkt am Auftrag plus die der Einsaetze, die der Nutzer sehen darf."""
    einsatz_bed = await einsatz_basis_bedingungen(session, auth)
    scope = await vorgang_scope_filter(session, auth)
    if scope is not None:
        einsatz_bed.append(scope)
    sichtbare = select(Vorgang.id).where(Vorgang.auftrag_id == auftrag.id, *einsatz_bed)
    bedingungen = [
        VorgangEvent.auftrag_id == auftrag.id,
        or_(VorgangEvent.vorgang_id.is_(None), VorgangEvent.vorgang_id.in_(sichtbare)),
    ]
    if not await hat_eigenstaendig_recht(session, auth):
        bedingungen.append(VorgangEvent.event_type.not_in(("eigenstaendig_gesetzt", "eigenstaendig_aufgehoben")))
    return bedingungen


async def verlauf_anzahl(session: AsyncSession, auth: AuthContext, auftrag: Auftrag) -> int:
    return (
        await session.scalar(select(func.count(VorgangEvent.id)).where(*await _verlauf_bedingungen(session, auth, auftrag)))
        or 0
    )


async def verlauf(
    session: AsyncSession,
    auth: AuthContext,
    auftrag: Auftrag,
    *,
    vorgang_id: UUID | None,
    typen: set[str] | None,
    limit: int,
    vor_id: int | None,
) -> list[AuftragVerlaufEintrag]:
    stmt = select(VorgangEvent).where(*await _verlauf_bedingungen(session, auth, auftrag))
    if vorgang_id is not None:
        stmt = stmt.where(VorgangEvent.vorgang_id == vorgang_id)
    if typen:
        stmt = stmt.where(VorgangEvent.event_type.in_(typen))
    if vor_id is not None:
        stmt = stmt.where(VorgangEvent.id < vor_id)
    events = (await session.execute(stmt.order_by(VorgangEvent.id.desc()).limit(limit))).scalars().all()
    nummern: dict[UUID, str] = {}
    vorgang_ids = {e.vorgang_id for e in events if e.vorgang_id}
    if vorgang_ids:
        nummern = {
            z[0]: z[1]
            for z in await session.execute(select(Vorgang.id, Vorgang.vorgangsnummer).where(Vorgang.id.in_(vorgang_ids)))
        }
    autoren: dict[UUID, str] = {}
    autor_ids = {e.author_user_id for e in events if e.author_user_id}
    if autor_ids:
        autoren = {z[0]: z[1] for z in await session.execute(select(User.id, User.name).where(User.id.in_(autor_ids)))}
    ergebnis = []
    for e in events:
        eintrag = to_read_model(e, AuftragVerlaufEintrag)
        eintrag.vorgangsnummer = nummern.get(e.vorgang_id) if e.vorgang_id else None
        eintrag.autor_name = autoren.get(e.author_user_id) if e.author_user_id else None
        ergebnis.append(eintrag)
    return ergebnis


# --- Liste -------------------------------------------------------------------


def liste_stmt(
    *,
    status_liste: list[str] | None,
    nur_offen: bool,
    kunde_id: UUID | None,
    projekt_id: UUID | None,
    q: str | None,
    mir_zugewiesen_user_id: UUID | None,
    ueberfaellig: bool,
):
    offener_einsatz = and_(Vorgang.auftrag_id == Auftrag.id, Vorgang.geloescht_am.is_(None), Vorgang.status.not_in(_GESCHLOSSEN))
    faellig_sq = (
        select(Vorgang.auftrag_id.label("auftrag_id"), func.min(Vorgang.faelligkeit_am).label("faellig"))
        .where(Vorgang.geloescht_am.is_(None), Vorgang.status.not_in(_GESCHLOSSEN))
        .group_by(Vorgang.auftrag_id)
        .subquery()
    )
    stmt = (
        select(Auftrag)
        .outerjoin(faellig_sq, faellig_sq.c.auftrag_id == Auftrag.id)
        .where(Auftrag.geloescht_am.is_(None))
        .order_by(faellig_sq.c.faellig.asc().nulls_last(), Auftrag.updated_at.desc(), Auftrag.id)
    )
    if status_liste:
        stmt = stmt.where(Auftrag.status.in_(status_liste))
    if nur_offen:
        # Ein Auftrag ohne Einsaetze behaelt seinen Status; "in Arbeit" ohne jeden Einsatz waere aber irrefuehrend
        # offen (Reste nach dem Umhaengen des letzten Einsatzes).
        hat_einsatz = exists().where(Vorgang.auftrag_id == Auftrag.id, Vorgang.geloescht_am.is_(None))
        stmt = stmt.where(Auftrag.status.in_(OFFENE_AUFTRAG_STATUS), or_(Auftrag.status != "in_arbeit", hat_einsatz))
    if kunde_id:
        stmt = stmt.where(Auftrag.kunde_id == kunde_id)
    if projekt_id:
        stmt = stmt.where(Auftrag.projekt_id == projekt_id)
    if q:
        muster = like_muster(q.strip())
        einsatz_treffer = exists().where(
            Vorgang.auftrag_id == Auftrag.id,
            Vorgang.geloescht_am.is_(None),
            or_(Vorgang.titel.ilike(muster), Vorgang.vorgangsnummer.ilike(muster)),
        )
        kunde_treffer = exists().where(Kunde.id == Auftrag.kunde_id, Kunde.name.ilike(muster))
        stmt = stmt.where(
            or_(Auftrag.auftragsnummer.ilike(muster), Auftrag.titel.ilike(muster), kunde_treffer, einsatz_treffer)
        )
    if mir_zugewiesen_user_id is not None:
        stmt = stmt.where(exists().where(offener_einsatz, Vorgang.zugewiesener_user_id == mir_zugewiesen_user_id))
    if ueberfaellig:
        stmt = stmt.where(exists().where(offener_einsatz, Vorgang.faelligkeit_am < func.now()))
    return stmt
