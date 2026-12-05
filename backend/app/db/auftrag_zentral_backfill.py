"""Backfill der Migration 0131 (Auftrag als zentrale Einheit), als eigene Funktion, damit Tests ihn gegen
selbst aufgebaute Altdaten laufen lassen koennen. Der Aufrufer sorgt fuer RLS-Aufhebung
(rls_fuer_backfill_aufheben) und fuer Eigentuemer-Rechte (ALTER TABLE ... DISABLE TRIGGER)."""
from collections.abc import Callable
from typing import Any

# Tabellen, die der Backfill schreibt bzw. liest (FORCE RLS muss fuer sie aufgehoben sein).
BACKFILL_TABELLEN = ("auftraege", "vorgaenge", "vorgang_events", "angebote", "rechnungen", "beleg_zaehler")

# updated_at darf der Backfill nicht auf "jetzt" ziehen, sonst sortiert die Liste nach dem Deploy durcheinander.
_UPDATED_AT_TRIGGER = (
    ("auftraege", "trg_auftraege_updated_at"),
    ("vorgaenge", "trg_vorgaenge_updated_at"),
    ("angebote", "trg_angebote_updated_at"),
    ("rechnungen", "trg_rechnungen_updated_at"),
)

# Ketten: Wurzel = Vorgang ohne Eltern oder mit Eltern, die zu anderem Kunden/Projekt gehoeren (dann kein
# gemeinsamer Auftrag, sonst braeche die Regel "Projekt folgt Auftrag" aus 0118). Eltern ohne Wurzel (Zyklus)
# bilden je Vorgang eine eigene Kette.
_KETTEN = """
CREATE TEMP TABLE _bf_kette AS
WITH RECURSIVE k(id, wurzel_id) AS (
  SELECT v.id, v.id FROM vorgaenge v
  LEFT JOIN vorgaenge p ON p.id = v.parent_vorgang_id
  WHERE p.id IS NULL OR p.mandant_id <> v.mandant_id OR p.kunde_id <> v.kunde_id
     OR p.projekt_id IS DISTINCT FROM v.projekt_id
  UNION ALL
  SELECT v.id, k.wurzel_id FROM vorgaenge v
  JOIN k ON v.parent_vorgang_id = k.id
  JOIN vorgaenge w ON w.id = k.wurzel_id
  WHERE v.mandant_id = w.mandant_id AND v.kunde_id = w.kunde_id AND v.projekt_id IS NOT DISTINCT FROM w.projekt_id
)
SELECT id, wurzel_id FROM k
"""
_KETTEN_REST = "INSERT INTO _bf_kette SELECT id, id FROM vorgaenge WHERE id NOT IN (SELECT id FROM _bf_kette)"

_AUFTRAEGE_JE_KETTE = """
CREATE TEMP TABLE _bf_auftrag AS
SELECT k.wurzel_id,
       (array_agg(v.auftrag_id ORDER BY v.created_at, v.id) FILTER (WHERE v.auftrag_id IS NOT NULL))[1] AS vorhanden_id,
       count(*) AS glieder,
       bool_and(v.geloescht_am IS NOT NULL) AS alle_geloescht,
       max(v.last_activity_at) AS aktiv_am
FROM _bf_kette k JOIN vorgaenge v ON v.id = k.id
GROUP BY k.wurzel_id
HAVING count(*) FILTER (WHERE v.auftrag_id IS NULL) > 0
"""

_SCHRITTE: tuple[str, ...] = (
    "ALTER TABLE _bf_auftrag ADD COLUMN auftrag_id uuid",
    "UPDATE _bf_auftrag SET auftrag_id = COALESCE(vorhanden_id, gen_random_uuid())",
    # Anlagedatum und Stammdaten kommen vom Wurzel-Vorgang.
    """
    INSERT INTO auftraege (id, mandant_id, projekt_id, kunde_id, standort_id, einheit, titel, beschreibung, status,
                           erstellt_von, erstellt_via, geloescht_am, geloescht_von, created_at, updated_at)
    SELECT b.auftrag_id, w.mandant_id, w.projekt_id, w.kunde_id, w.standort_id, w.einheit, w.titel, w.beschreibung,
           'offen', w.erstellt_von, w.erstellt_via,
           CASE WHEN b.alle_geloescht THEN COALESCE(w.geloescht_am, now()) END,
           CASE WHEN b.alle_geloescht THEN w.geloescht_von END,
           w.created_at, b.aktiv_am
    FROM _bf_auftrag b JOIN vorgaenge w ON w.id = b.wurzel_id
    WHERE b.vorhanden_id IS NULL
    """,
    """
    UPDATE vorgaenge v SET auftrag_id = b.auftrag_id
    FROM _bf_kette k JOIN _bf_auftrag b ON b.wurzel_id = k.wurzel_id
    WHERE v.id = k.id AND v.auftrag_id IS NULL
    """,
    """
    UPDATE vorgaenge v SET einsatz_position = r.rn
    FROM (SELECT id, row_number() OVER (PARTITION BY auftrag_id ORDER BY created_at, id) AS rn FROM vorgaenge) r
    WHERE v.id = r.id AND v.einsatz_position IS DISTINCT FROM r.rn
    """,
    # Nummern fuer alle Auftraege (auch bestehende) nach Anlagedatum; der Zaehler setzt danach fort.
    """
    UPDATE auftraege a SET auftragsnummer = 'A-' || lpad(n.rn::text, 5, '0')
    FROM (SELECT id, row_number() OVER (PARTITION BY mandant_id ORDER BY created_at, id) AS rn
          FROM auftraege WHERE auftragsnummer IS NULL) n
    WHERE a.id = n.id
    """,
    """
    INSERT INTO beleg_zaehler (mandant_id, belegart, naechste_nummer)
    SELECT mandant_id, 'auftrag', count(*) + 1 FROM auftraege GROUP BY mandant_id
    ON CONFLICT (mandant_id, belegart) DO UPDATE
      SET naechste_nummer = GREATEST(beleg_zaehler.naechste_nummer, EXCLUDED.naechste_nummer)
    """,
    "UPDATE vorgang_events e SET auftrag_id = v.auftrag_id FROM vorgaenge v WHERE e.vorgang_id = v.id AND e.auftrag_id IS NULL",
    "UPDATE angebote a SET auftrag_id = v.auftrag_id FROM vorgaenge v WHERE a.vorgang_id = v.id AND a.auftrag_id IS NULL",
    "UPDATE rechnungen r SET auftrag_id = v.auftrag_id FROM vorgaenge v WHERE r.vorgang_id = v.id AND r.auftrag_id IS NULL",
    """
    UPDATE auftraege a SET status = s.neu
    FROM (SELECT id, auftrag_status_ableiten(id) AS neu FROM auftraege) s
    WHERE a.id = s.id AND a.status IS DISTINCT FROM s.neu
    """,
)


def backfill_ausfuehren(execute: Callable[[str], Any]) -> dict[str, int]:
    """Fuehrt den Backfill ueber `execute(sql)` aus (Rueckgabe: Objekt mit .rowcount/.scalar_one()).
    Liefert {"auftraege_angelegt", "ketten_zusammengefuehrt", "vorgaenge_zugeordnet"}."""
    for tabelle, trigger in _UPDATED_AT_TRIGGER:
        execute(f"ALTER TABLE {tabelle} DISABLE TRIGGER {trigger}")
    execute("DROP TABLE IF EXISTS _bf_kette")
    execute("DROP TABLE IF EXISTS _bf_auftrag")
    execute(_KETTEN)
    execute(_KETTEN_REST)
    execute(_AUFTRAEGE_JE_KETTE)
    angelegt = execute("SELECT count(*) FROM _bf_auftrag WHERE vorhanden_id IS NULL").scalar_one()
    # Zusammengefuehrt: Ketten mit mehreren Gliedern, in denen mindestens ein auftragsloser Vorgang landet.
    zusammengefuehrt = execute("SELECT count(*) FROM _bf_auftrag WHERE glieder > 1").scalar_one()
    zugeordnet = execute(
        "SELECT count(*) FROM vorgaenge WHERE auftrag_id IS NULL"
    ).scalar_one()
    for sql in _SCHRITTE:
        execute(sql)
    execute("DROP TABLE _bf_kette")
    execute("DROP TABLE _bf_auftrag")
    for tabelle, trigger in _UPDATED_AT_TRIGGER:
        execute(f"ALTER TABLE {tabelle} ENABLE TRIGGER {trigger}")
    return {
        "auftraege_angelegt": int(angelegt),
        "ketten_zusammengefuehrt": int(zusammengefuehrt),
        "vorgaenge_zugeordnet": int(zugeordnet),
    }
