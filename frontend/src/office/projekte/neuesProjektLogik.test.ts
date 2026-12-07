import { describe, expect, it } from "vitest";

import type { ProjektVorlageDetail } from "../../types";
import { vorlageBeschreibung, vorlageVorschau, wochenText } from "./neuesProjektLogik";

const VORLAGE: ProjektVorlageDetail = {
  id: "v1",
  name: "Sanierung Wohnanlage",
  beschreibung: null,
  anzahl_elemente: 4,
  dauer_tage: 77,
  anzahl_phasen: 2,
  anzahl_schritte: 1,
  anzahl_meilensteine: 1,
  boards: ["Gewerke-Koordination", "Mängel und Abnahme"],
  ordner: ["Pläne", "Verträge"],
  elemente: [
    { ref: "p1", typ: "phase", titel: "Planung", phase_ref: null, offset_tage: 0, dauer_tage: 14, reihenfolge: 0 },
    { ref: "p2", typ: "phase", titel: "Abnahme", phase_ref: null, offset_tage: 70, dauer_tage: 7, reihenfolge: 1 },
    { ref: "s3", typ: "schritt", titel: "Aufmaß", phase_ref: "p1", offset_tage: 0, dauer_tage: 14, reihenfolge: 0 },
    { ref: "m4", typ: "meilenstein", titel: "Übergabe", phase_ref: "p2", offset_tage: 76, dauer_tage: 1, reihenfolge: 0 },
  ],
  abhaengigkeiten: [],
};

describe("neuesProjektLogik", () => {
  it("beschreibt Zeitplan, Boards und Ordner der Vorlage in einer Zeile", () => {
    expect(vorlageBeschreibung(VORLAGE)).toBe(
      "2 Phasen, 1 Schritt, 1 Meilenstein · Boards „Gewerke-Koordination“ und „Mängel und Abnahme“ · Ordner Pläne, Verträge",
    );
    expect(vorlageBeschreibung({ ...VORLAGE, anzahl_phasen: 0, anzahl_schritte: 0, anzahl_meilensteine: 0, boards: null, ordner: null })).toBe("");
    expect(wochenText(77)).toBe("11 Wochen");
    expect(wochenText(3)).toBe("1 Woche");
  });

  it("legt die Phasen ab dem Start auf die Achse und warnt, wenn die Vorlage über das Ende reicht", () => {
    const v = vorlageVorschau(VORLAGE, "2027-01-11", null)!;
    expect(v.balken.map((b) => b.titel)).toEqual(["Planung", "Abnahme"]);
    expect(v.balken[0].links).toBe(0);
    expect(v.balken[1].links).toBeCloseTo((70 / 77) * 100, 1);
    expect(v.endeVorlage).toBe("2027-03-28");
    expect(v.ueberEnde).toBe(false);
    expect(v.monate.map((m) => m.label)).toEqual(["Jan", "Feb", "Mär"]);
    expect(vorlageVorschau(VORLAGE, "2027-01-11", "2027-03-26")!.ueberEnde).toBe(true);
    expect(vorlageVorschau({ ...VORLAGE, elemente: [] }, "2027-01-11", null)).toBeNull();
  });
});
