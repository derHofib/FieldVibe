"""Gemeinsame Helfer der Projekt-Akte-Tests (Etappen A-D)."""
import uuid

from app.core.security import hash_password
from app.db.session import system_session
from app.models.account_typ import AccountTyp, AccountTypRecht
from app.models.user import User
from app.services.organigramm_sync_service import besetzung_pflegen
from tests.conftest import auth_headers, login

PW = "pw-123456"


async def admin_kopf(client, make_mandant, make_user, **mandant_args):
    mandant = await make_mandant(**mandant_args)
    admin = await make_user(mandant=mandant, role="mandant_admin", password=PW)
    return mandant, admin, auth_headers(await login(client, admin.email, PW))


async def custom_kopf(client, mandant, rechte: dict[str, set[str]], *, name: str = "Custom-Nutzer"):
    """Nutzer mit frei gewaehlten Rechten (Bereich -> Aktionen), z. B. {"projekte": {"sehen"}}."""
    async with system_session(grund="test") as session:
        typ = AccountTyp(mandant_id=mandant.id, name=f"Rolle-{uuid.uuid4().hex[:6]}")
        session.add(typ)
        await session.flush()
        for bereich, aktionen in rechte.items():
            for aktion in aktionen:
                session.add(AccountTypRecht(account_typ_id=typ.id, bereich=bereich, aktion=aktion, erlaubt=True))
        user = User(
            mandant_id=mandant.id,
            email=f"{uuid.uuid4().hex[:10]}@example.de",
            password_hash=hash_password(PW),
            role="custom",
            account_typ_id=typ.id,
            name=name,
        )
        session.add(user)
        await session.flush()
        await besetzung_pflegen(session, user, neu=True)
        await session.refresh(user)
    return user, auth_headers(await login(client, user.email, PW))


async def projekt_anlegen(client, headers, name: str = "Projekt", **extra) -> dict:
    resp = await client.post("/api/projekte", headers=headers, json={"name": name, **extra})
    assert resp.status_code == 201, resp.text
    return resp.json()


async def boards(client, headers, projekt_id) -> dict:
    resp = await client.get(f"/api/projekte/{projekt_id}/boards", headers=headers)
    assert resp.status_code == 200, resp.text
    return resp.json()
