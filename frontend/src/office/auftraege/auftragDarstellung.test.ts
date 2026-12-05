import { describe, expect, it } from "vitest";

import type { Auftrag } from "../../types";
import { abgerechnetAnteil, formatMinuten, gruppiereAuftraege, statusSchritte } from "./auftragDarstellung";

const a = (id: string, extra: Partial<Auftrag>) => ({ id, status: "offen", kunde_name: null, projekt_name: null, faelligkeit_am: null, ...extra }) as Auftrag;

describe("auftragDarstellung", () => {
  it("gruppiert nach Fälligkeit, Status, Kunde und Projekt", () => {
    const liste = [
      a("1", { faelligkeit_am: "2000-01-01", kunde_name: "B", status: "in_arbeit" }),
      a("2", { kunde_name: "A", projekt_name: "P" }),
      a("3", { kunde_name: "A" }),
    ];
    expect(gruppiereAuftraege(liste, "faelligkeit").map((g) => g.titel)).toEqual(["Überfällig", "Ohne Frist"]);
    expect(gruppiereAuftraege(liste, "status").map((g) => g.titel)).toEqual(["Beauftragt", "In Arbeit"]);
    expect(gruppiereAuftraege(liste, "kunde").map((g) => [g.titel, g.auftraege.length])).toEqual([["A", 2], ["B", 1]]);
    expect(gruppiereAuftraege(liste, "projekt").map((g) => g.titel)).toEqual(["P", "Ohne Projekt"]);
    expect(gruppiereAuftraege(liste, "keine")).toHaveLength(1);
  });

  it("Statusschritte: ohne Angebot vier, storniert markiert nichts", () => {
    expect(statusSchritte("in_arbeit", true)).toEqual({ schritte: ["Angebot", "Beauftragt", "In Arbeit", "Fertig", "Abgerechnet"], aktuell: 2 });
    expect(statusSchritte("in_arbeit", false)).toEqual({ schritte: ["Beauftragt", "In Arbeit", "Fertig", "Abgerechnet"], aktuell: 1 });
    expect(statusSchritte("storniert", true).aktuell).toBe(-1);
  });

  it("formatiert Minuten und den Abgerechnet-Anteil", () => {
    expect(formatMinuten(715)).toBe("11:55");
    expect(abgerechnetAnteil({ abgerechnet_netto: "4920", angebot_netto: "9840" })).toBe(50);
    expect(abgerechnetAnteil({ abgerechnet_netto: "0", angebot_netto: null })).toBeNull();
  });
});
