import { describe, expect, it } from "vitest";

import type { EinsatzKurz, FeedCard } from "../../../types";
import { eigeneZuerst } from "./AuftraegeListePage";
import { dokumentHerkunft, einsatzPositionText, feedAuftragZeile, feedKartenMeta, flacherEinsatz, meinEinsatz } from "./einsatz";

const karte = (extra: Partial<FeedCard>) =>
  ({ vorgangsnummer: "V-1011", kunde_name: "Hausverwaltung Rheinblick", ...extra }) as FeedCard;

const einsatz = (extra: Partial<EinsatzKurz>): EinsatzKurz => ({
  id: "e1",
  vorgangsnummer: "V-1",
  titel: "Einsatz",
  status: "geplant",
  einsatz_position: 1,
  zugewiesener_user_id: null,
  zugewiesener_name: null,
  partner_name: null,
  faelligkeit_am: null,
  prioritaet: 3,
  leistungstyp: "installation",
  naechster_termin_start: null,
  zeit_minuten: 0,
  laeuft: false,
  nur_kurz: false,
  ...extra,
});

describe("Feed-Karten-Text", () => {
  it("zeigt Zeitfenster und Einsatz x von y", () => {
    const c = karte({ einsatz_position: 2, auftrag_einsaetze_gesamt: 4, termin_start: "2026-12-05T07:30:00", termin_ende: "2026-12-05T15:00:00" });
    expect(feedKartenMeta(c, "Installation")).toBe("07:30–15:00 · Einsatz 2 von 4");
  });

  it("nennt den einzigen Einsatz", () => {
    const c = karte({ einsatz_position: 1, auftrag_einsaetze_gesamt: 1, termin_start: "2026-12-05T15:30:00" });
    expect(feedKartenMeta(c, "Störung")).toBe("15:30 · einziger Einsatz");
  });

  it("fällt ohne Auftragsdaten (älterer Server) auf Nummer und Leistungstyp zurück", () => {
    expect(feedKartenMeta(karte({}), "Wartung")).toBe("V-1011 · Wartung");
  });

  it("Unterzeile: Auftragsnummer mit Titel und Kunde, beim einzigen Einsatz ohne Titel", () => {
    expect(feedAuftragZeile(karte({ auftragsnummer: "A-00051", auftrag_titel: "Ladeinfrastruktur", auftrag_einsaetze_gesamt: 4 }))).toBe(
      "A-00051 Ladeinfrastruktur · Hausverwaltung Rheinblick",
    );
    expect(feedAuftragZeile(karte({ auftragsnummer: "A-00063", auftrag_titel: "Sicherung", auftrag_einsaetze_gesamt: 1 }))).toBe(
      "A-00063 · Hausverwaltung Rheinblick",
    );
    expect(feedAuftragZeile(karte({}))).toBe("Hausverwaltung Rheinblick");
  });
});

describe("Auftragslogik Feld", () => {
  it("einsatzPositionText braucht die Gesamtzahl", () => {
    expect(einsatzPositionText(2, 4)).toBe("Einsatz 2 von 4");
    expect(einsatzPositionText(1, 1)).toBe("einziger Einsatz");
    expect(einsatzPositionText(2, undefined)).toBeNull();
  });

  it("Dein Einsatz: mir zugewiesen und offen, laufender zuerst, fremde und erledigte nie", () => {
    const liste = [
      einsatz({ id: "a", einsatz_position: 1, zugewiesener_user_id: "ich", status: "abgeschlossen" }),
      einsatz({ id: "b", einsatz_position: 2, zugewiesener_user_id: "ich", status: "geplant" }),
      einsatz({ id: "c", einsatz_position: 3, zugewiesener_user_id: "ich", status: "in_arbeit", laeuft: true }),
      einsatz({ id: "d", einsatz_position: 4, zugewiesener_user_id: "kollege", status: "in_arbeit" }),
    ];
    expect(meinEinsatz(liste, "ich")?.id).toBe("c");
    expect(meinEinsatz(liste, "niemand")).toBeNull();
    expect(meinEinsatz(liste, undefined)).toBeNull();
  });

  it("nur_kurz-Einsätze sind nie 'Dein Einsatz'", () => {
    expect(meinEinsatz([einsatz({ zugewiesener_user_id: "ich", nur_kurz: true })], "ich")).toBeNull();
  });

  it("flacherEinsatz: genau ein sichtbarer Einsatz", () => {
    expect(flacherEinsatz([einsatz({ id: "x" })])?.id).toBe("x");
    expect(flacherEinsatz([einsatz({}), einsatz({ id: "y" })])).toBeNull();
    expect(flacherEinsatz([einsatz({ nur_kurz: true })])).toBeNull();
  });

  it("Herkunft eines Dokuments: Einsatz-Position oder Auftrag", () => {
    const e = [einsatz({ id: "e1", einsatz_position: 2 })];
    expect(dokumentHerkunft({ vorgang_id: "e1", vorgangsnummer: "V-1" }, e)).toBe("Einsatz 2");
    expect(dokumentHerkunft({ vorgang_id: null, vorgangsnummer: null }, e)).toBe("Auftrag");
  });

  it("eigene Aufträge stehen in der Liste zuerst", () => {
    const a = (id: string, zust: string[]) => ({ id, zustaendige: zust.map((u) => ({ user_id: u, name: u })) }) as never;
    const r = eigeneZuerst([a("1", ["x"]), a("2", ["ich"]), a("3", [])], "ich");
    expect(r.map((x) => (x as { id: string }).id)).toEqual(["2", "1", "3"]);
  });
});
