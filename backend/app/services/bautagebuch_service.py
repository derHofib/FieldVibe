"""Bautagebuch: Tageseintraege je Projekt, Vorbefuellung aus Zeiten/Einsaetzen/Fotos, Abschluss, Behinderungen.

Die Vorbefuellung ist ein Vorschlag fuer den Bauleiter (alles danach editierbar), kein Beleg; nach dem Abschluss
aendert sich ausser angehaengten Nachtraegen nichts mehr."""
from datetime import UTC, date, datetime, time
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AuthContext
from app.core.zeit import in_lokal, tagesbeginn_utc, tagesende_utc
from app.models.auftrag import Auftrag
from app.models.projekt import Projekt
from app.models.projekt_akte import ProjektDatei
from app.models.projekt_team import BautagebuchBehinderung, BautagebuchEintrag
from app.models.standort import Standort
from app.models.user import User
from app.models.vorgang import Vorgang
from app.models.vorgang_event import VorgangEvent
from app.models.zeiterfassung import Zeiterfassung
from app.schemas.bautagebuch import (
    BautagebuchListeEintrag,
    BautagebuchRead,
    BautagebuchAuftrag,
    BehinderungRead,
    FotoAnzeige,
)
from app.services import geocoding_service, storage_service, wetter_service

FOTO_ORDNER = "Fotos"


def _hhmm(zeitpunkt: datetime) -> str:
    return in_lokal(zeitpunkt).strftime("%H:%M")


def _zeit(text: str) -> time:
    stunde, minute = text.split(":")
    return time(int(stunde), int(minute))


async def _einsaetze_des_projekts(session: AsyncSession, projekt_id: UUID) -> dict[UUID, Vorgang]:
    """Einsaetze, die direkt am Projekt haengen oder in einem Auftrag des Projekts liegen."""
    auftrag_ids = select(Auftrag.id).where(Auftrag.projekt_id == projekt_id, Auftrag.geloescht_am.is_(None))
    zeilen = await session.execute(
        select(Vorgang).where(
            Vorgang.geloescht_am.is_(None),
            or_(Vorgang.projekt_id == projekt_id, Vorgang.auftrag_id.in_(auftrag_ids)),
        )
    )
    return {v.id: v for v in zeilen.scalars()}


async def wetter_fuer(session: AsyncSession, projekt: Projekt, tag: date) -> dict | None:
    """Koordinaten vom Standort des Projekts (sonst Geocoding der Standort-Adresse); ohne Koordinaten kein Wetter."""
    if projekt.standort_id is None:
        return None
    standort = await session.get(Standort, projekt.standort_id)
    if standort is None:
        return None
    lat, lng = standort.geo_lat, standort.geo_lng
    if lat is None or lng is None:
        treffer = await geocoding_service.geocode_falls_modul_aktiv(session, projekt.mandant_id, standort.adresse or {})
        if treffer is None:
            return None
        lat, lng = treffer
    return await wetter_service.tageswetter(lat, lng, tag)


async def vorschlag(session: AsyncSession, projekt: Projekt, tag: date) -> dict:
    """Vorbefuellung fuer einen Tag: personal, leistungen, beginn, ende, foto_refs (ohne Wetter -- das ist ein Netzaufruf)."""
    einsaetze = await _einsaetze_des_projekts(session, projekt.id)
    leer = {"personal": [], "leistungen": [], "beginn": None, "ende": None, "foto_refs": []}
    if not einsaetze:
        return leer
    von, bis = tagesbeginn_utc(tag), tagesende_utc(tag)
    # vorgang_events.created_at ist ohne Zeitzone gespeichert (UTC).
    von_naiv, bis_naiv = von.replace(tzinfo=None), bis.replace(tzinfo=None)

    zeiten = (
        await session.execute(
            select(Zeiterfassung, User.name)
            .join(User, User.id == Zeiterfassung.techniker_id)
            .where(
                Zeiterfassung.vorgang_id.in_(einsaetze),
                Zeiterfassung.geloescht_am.is_(None),
                Zeiterfassung.ende_at.is_not(None),
                Zeiterfassung.kategorie == "auftrag",
                Zeiterfassung.start_at >= von,
                Zeiterfassung.start_at < bis,
            )
            .order_by(Zeiterfassung.start_at)
        )
    ).all()

    je_user: dict[UUID, dict] = {}
    je_einsatz: dict[UUID, dict] = {}
    alle_starts: list[datetime] = []
    alle_enden: list[datetime] = []
    for z, name in zeiten:
        alle_starts.append(z.start_at)
        alle_enden.append(z.ende_at)
        eintrag = je_user.setdefault(
            z.techniker_id, {"art": "user", "user_id": str(z.techniker_id), "name": name, "start": z.start_at, "ende": z.ende_at}
        )
        eintrag["start"] = min(eintrag["start"], z.start_at)
        eintrag["ende"] = max(eintrag["ende"], z.ende_at)
        minuten = int((z.ende_at - z.start_at).total_seconds() // 60)
        e = je_einsatz.setdefault(z.vorgang_id, {"minuten": 0, "personen": [], "texte": []})
        e["minuten"] += minuten
        if name not in e["personen"]:
            e["personen"].append(name)
        if z.taetigkeit and z.taetigkeit.strip() and z.taetigkeit.strip() not in e["texte"]:
            e["texte"].append(z.taetigkeit.strip())

    # Kommentare des Tages an den Einsaetzen zaehlen als Aktivitaet, auch ohne gebuchte Zeit.
    events = (
        await session.execute(
            select(VorgangEvent).where(
                VorgangEvent.vorgang_id.in_(einsaetze),
                VorgangEvent.event_type.in_(("kommentar", "foto")),
                VorgangEvent.created_at >= von_naiv,
                VorgangEvent.created_at < bis_naiv,
            ).order_by(VorgangEvent.id)
        )
    ).scalars().all()
    foto_refs = []
    for ev in events:
        if ev.event_type == "foto":
            foto_refs.append({"quelle": "vorgang_event", "id": str(ev.id)})
            je_einsatz.setdefault(ev.vorgang_id, {"minuten": 0, "personen": [], "texte": []})
        elif ev.body and ev.body.strip():
            e = je_einsatz.setdefault(ev.vorgang_id, {"minuten": 0, "personen": [], "texte": []})
            if ev.body.strip() not in e["texte"]:
                e["texte"].append(ev.body.strip())

    leistungen = []
    for vorgang_id, e in sorted(je_einsatz.items(), key=lambda kv: einsaetze[kv[0]].vorgangsnummer):
        vorgang = einsaetze[vorgang_id]
        text = vorgang.titel + (f": {'; '.join(e['texte'])}" if e["texte"] else "")
        leistungen.append(
            {
                "vorgang_id": str(vorgang_id),
                "text": text[:2000],
                "person": ", ".join(e["personen"]) or None,
                "dauer_min": e["minuten"] or None,
            }
        )

    personal = [
        {"art": "user", "user_id": p["user_id"], "name": p["name"], "von": _hhmm(p["start"]), "bis": _hhmm(p["ende"])}
        for p in sorted(je_user.values(), key=lambda p: p["name"])
    ]
    return {
        "personal": personal,
        "leistungen": leistungen,
        "beginn": _zeit(_hhmm(min(alle_starts))) if alle_starts else None,
        "ende": _zeit(_hhmm(max(alle_enden))) if alle_enden else None,
        "foto_refs": foto_refs,
    }


async def _naechste_nummer(session: AsyncSession, projekt_id: UUID) -> int:
    return (
        await session.scalar(select(func.coalesce(func.max(BautagebuchEintrag.nummer), 0)).where(BautagebuchEintrag.projekt_id == projekt_id))
        or 0
    ) + 1


async def eintrag_anlegen(
    session: AsyncSession, auth: AuthContext, projekt: Projekt, tag: date, *, vorbefuellen: bool = True
) -> BautagebuchEintrag:
    if await session.scalar(
        select(BautagebuchEintrag.id).where(BautagebuchEintrag.projekt_id == projekt.id, BautagebuchEintrag.datum == tag)
    ):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Für dieses Datum gibt es schon einen Eintrag")
    daten = await vorschlag(session, projekt, tag) if vorbefuellen else {}
    eintrag = BautagebuchEintrag(
        mandant_id=auth.mandant_id,
        projekt_id=projekt.id,
        datum=tag,
        nummer=await _naechste_nummer(session, projekt.id),
        erstellt_von=auth.user_id,
        wetter=await wetter_fuer(session, projekt, tag) if vorbefuellen else None,
        **daten,
    )
    session.add(eintrag)
    try:
        async with session.begin_nested():
            await session.flush()
    except IntegrityError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Für dieses Datum gibt es schon einen Eintrag") from None
    await session.refresh(eintrag)
    return eintrag


async def erneut_vorbefuellen(session: AsyncSession, projekt: Projekt, eintrag: BautagebuchEintrag) -> BautagebuchEintrag:
    """Fuellt nur leere Felder; vom Nutzer Eingetragenes bleibt."""
    daten = await vorschlag(session, projekt, eintrag.datum)
    for feld in ("personal", "leistungen", "foto_refs"):
        if not getattr(eintrag, feld) and daten[feld]:
            setattr(eintrag, feld, daten[feld])
    for feld in ("beginn", "ende"):
        if getattr(eintrag, feld) is None and daten[feld] is not None:
            setattr(eintrag, feld, daten[feld])
    if eintrag.wetter is None:
        eintrag.wetter = await wetter_fuer(session, projekt, eintrag.datum)
    await session.flush()
    await session.refresh(eintrag)
    return eintrag


def require_entwurf(eintrag: BautagebuchEintrag) -> None:
    if eintrag.status != "entwurf":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Der Eintrag ist abgeschlossen und kann nur noch ergänzt werden"
        )


async def eintrag_laden(session: AsyncSession, projekt_id: UUID, eintrag_id: UUID) -> BautagebuchEintrag:
    eintrag = await session.get(BautagebuchEintrag, eintrag_id)
    if eintrag is None or eintrag.projekt_id != projekt_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Eintrag nicht gefunden")
    return eintrag


async def foto_refs_pruefen(session: AsyncSession, projekt_id: UUID, refs: list[dict]) -> None:
    """Fotos duerfen nur aus dem Projekt stammen (Einsatz-Events oder Projektdateien)."""
    event_ids = [int(r["id"]) for r in refs if r["quelle"] == "vorgang_event" and str(r["id"]).isdigit()]
    datei_ids: list[UUID] = []
    for r in refs:
        if r["quelle"] == "vorgang_event" and not str(r["id"]).isdigit():
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ungültige Foto-Referenz")
        if r["quelle"] == "projekt_datei":
            try:
                datei_ids.append(UUID(str(r["id"])))
            except ValueError:
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Ungültige Foto-Referenz") from None
    if event_ids:
        einsaetze = await _einsaetze_des_projekts(session, projekt_id)
        gefunden = set(
            (await session.execute(select(VorgangEvent.id).where(VorgangEvent.id.in_(event_ids), VorgangEvent.vorgang_id.in_(einsaetze)))).scalars()
        )
        if gefunden != set(event_ids):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Foto gehört nicht zu diesem Projekt")
    if datei_ids:
        gefunden = set(
            (
                await session.execute(
                    select(ProjektDatei.id).where(
                        ProjektDatei.id.in_(datei_ids), ProjektDatei.projekt_id == projekt_id, ProjektDatei.geloescht_am.is_(None)
                    )
                )
            ).scalars()
        )
        if gefunden != set(datei_ids):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Foto gehört nicht zu diesem Projekt")


async def offene_behinderungen_am(session: AsyncSession, projekt_id: UUID, tag: date) -> list[BautagebuchBehinderung]:
    return list(
        (
            await session.execute(
                select(BautagebuchBehinderung)
                .where(
                    BautagebuchBehinderung.projekt_id == projekt_id,
                    BautagebuchBehinderung.beginn <= tag,
                    or_(BautagebuchBehinderung.ende.is_(None), BautagebuchBehinderung.ende >= tag),
                )
                .order_by(BautagebuchBehinderung.beginn)
            )
        )
        .scalars()
        .all()
    )


async def auftraege_am(session: AsyncSession, projekt_id: UUID, tag: date) -> list[BautagebuchAuftrag]:
    """Auftraege des Projekts mit der Zahl ihrer Einsaetze, an denen an dem Tag etwas passiert ist (Zeit, Kommentar, Foto)."""
    einsaetze = await _einsaetze_des_projekts(session, projekt_id)
    if not einsaetze:
        return []
    von, bis = tagesbeginn_utc(tag), tagesende_utc(tag)
    mit_zeit = set(
        (
            await session.execute(
                select(Zeiterfassung.vorgang_id).where(
                    Zeiterfassung.vorgang_id.in_(einsaetze),
                    Zeiterfassung.geloescht_am.is_(None),
                    Zeiterfassung.ende_at.is_not(None),
                    Zeiterfassung.kategorie == "auftrag",
                    Zeiterfassung.start_at >= von,
                    Zeiterfassung.start_at < bis,
                )
            )
        ).scalars()
    )
    mit_event = set(
        (
            await session.execute(
                select(VorgangEvent.vorgang_id).where(
                    VorgangEvent.vorgang_id.in_(einsaetze),
                    VorgangEvent.event_type.in_(("kommentar", "foto")),
                    VorgangEvent.created_at >= von.replace(tzinfo=None),
                    VorgangEvent.created_at < bis.replace(tzinfo=None),
                )
            )
        ).scalars()
    )
    je_auftrag: dict[UUID, int] = {}
    for vorgang_id in mit_zeit | mit_event:
        auftrag_id = einsaetze[vorgang_id].auftrag_id
        if auftrag_id is not None:
            je_auftrag[auftrag_id] = je_auftrag.get(auftrag_id, 0) + 1
    if not je_auftrag:
        return []
    auftraege = (await session.execute(select(Auftrag).where(Auftrag.id.in_(je_auftrag)))).scalars().all()
    return [
        BautagebuchAuftrag(auftrag_id=a.id, auftragsnummer=a.auftragsnummer, titel=a.titel, einsaetze=je_auftrag[a.id])
        for a in sorted(auftraege, key=lambda a: a.auftragsnummer or "")
    ]


async def fotos_aufloesen(session: AsyncSession, refs: list[dict]) -> list[FotoAnzeige]:
    ergebnis: list[FotoAnzeige] = []
    event_ids = [int(r["id"]) for r in refs if r.get("quelle") == "vorgang_event" and str(r.get("id")).isdigit()]
    events = {}
    if event_ids:
        events = {e.id: e for e in (await session.execute(select(VorgangEvent).where(VorgangEvent.id.in_(event_ids)))).scalars()}
    datei_ids = []
    for r in refs:
        if r.get("quelle") == "projekt_datei":
            try:
                datei_ids.append(UUID(str(r["id"])))
            except ValueError:
                pass
    dateien = {}
    if datei_ids:
        dateien = {d.id: d for d in (await session.execute(select(ProjektDatei).where(ProjektDatei.id.in_(datei_ids), ProjektDatei.geloescht_am.is_(None)))).scalars()}
    for r in refs:
        if r.get("quelle") == "vorgang_event" and str(r.get("id")).isdigit() and int(r["id"]) in events:
            e = events[int(r["id"])]
            payload = e.payload or {}
            key, thumb = payload.get("key"), payload.get("thumbnail_key")
            ergebnis.append(
                FotoAnzeige(
                    quelle="vorgang_event", id=str(e.id), titel=e.body,
                    url=storage_service.presigned_get_url(key) if key else None,
                    vorschau_url=storage_service.presigned_get_url(thumb) if thumb else None,
                )
            )
        elif r.get("quelle") == "projekt_datei":
            try:
                d = dateien.get(UUID(str(r["id"])))
            except ValueError:
                d = None
            if d is not None:
                url = storage_service.presigned_get_url(d.object_key)
                ergebnis.append(FotoAnzeige(quelle="projekt_datei", id=str(d.id), titel=d.dateiname, url=url, vorschau_url=url))
    return ergebnis


async def lese_modell(session: AsyncSession, eintrag: BautagebuchEintrag) -> BautagebuchRead:
    lese = BautagebuchRead.model_validate(eintrag)
    lese.fotos = await fotos_aufloesen(session, eintrag.foto_refs)
    urls = {(f.quelle, f.id): f for f in lese.fotos}
    lese.foto_refs = [
        {**r, "url": f.url, "vorschau_url": f.vorschau_url} if (f := urls.get((r.get("quelle"), str(r.get("id"))))) else dict(r)
        for r in eintrag.foto_refs
    ]
    lese.behinderungen = [
        BehinderungRead.model_validate(b) for b in await offene_behinderungen_am(session, eintrag.projekt_id, eintrag.datum)
    ]
    lese.auftraege = await auftraege_am(session, eintrag.projekt_id, eintrag.datum)
    if eintrag.abgeschlossen_von:
        lese.abgeschlossen_von_name = await session.scalar(select(User.name).where(User.id == eintrag.abgeschlossen_von))
    return lese


async def liste(session: AsyncSession, projekt_id: UUID, *, von: date | None = None, bis: date | None = None) -> list[BautagebuchListeEintrag]:
    stmt = select(BautagebuchEintrag).where(BautagebuchEintrag.projekt_id == projekt_id)
    if von:
        stmt = stmt.where(BautagebuchEintrag.datum >= von)
    if bis:
        stmt = stmt.where(BautagebuchEintrag.datum <= bis)
    eintraege = (await session.execute(stmt.order_by(BautagebuchEintrag.datum.desc()))).scalars().all()
    behinderungen = (
        await session.execute(select(BautagebuchBehinderung).where(BautagebuchBehinderung.projekt_id == projekt_id))
    ).scalars().all()
    ergebnis = []
    for e in eintraege:
        personen = sum(int(p.get("anzahl") or 1) for p in e.personal)
        hat = any(b.beginn <= e.datum and (b.ende is None or b.ende >= e.datum) for b in behinderungen)
        ergebnis.append(
            BautagebuchListeEintrag(
                id=e.id, datum=e.datum, nummer=e.nummer, wetter=e.wetter, personen_anzahl=personen,
                hat_behinderung=hat, status=e.status,
            )
        )
    return ergebnis


def abschliessen(eintrag: BautagebuchEintrag, auth: AuthContext) -> None:
    require_entwurf(eintrag)
    eintrag.status = "abgeschlossen"
    eintrag.abgeschlossen_am = datetime.now(UTC)
    eintrag.abgeschlossen_von = auth.user_id
