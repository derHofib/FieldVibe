from app.mcp.anzeige import app_pfad


def test_projekt_pfade_zeigen_auf_die_projektseite():
    assert app_pfad("projekt", "p1") == "/projekte/p1"
    assert app_pfad("aufgabe", "a1", {"projekt_id": "p1"}) == "/projekte/p1/boards"
    assert app_pfad("aufgabe", "a1") == "/meine-aufgaben/a1"
    assert app_pfad("bautagebuch", "b1", {"projekt_id": "p1"}) == "/projekte/p1/bautagebuch"
    assert app_pfad("bautagebuch", "b1") == "/projekte"
