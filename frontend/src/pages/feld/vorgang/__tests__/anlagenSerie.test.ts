import { describe, expect, it } from "vitest";

import type { AnlagenFeldDefinition } from "../../../../types";
import {
  bodyNeu,
  felderFuerTyp,
  leereWerte,
  naechsteBezeichnung,
  typVorschlaege,
  vorwerteText,
  werteFuerNaechste,
} from "../anlagenSerie";

const def = (
  anlagentyp: string,
  feld_name: string,
  reihenfolge = 0,
  feld_typ: AnlagenFeldDefinition["feld_typ"] = "text",
): AnlagenFeldDefinition => ({
  id: `${anlagentyp}-${feld_name}`,
  anlagentyp,
  feld_name,
  feld_typ,
  reihenfolge,
  created_at: "",
  updated_at: "",
});

describe("naechsteBezeichnung", () => {
  it("zählt eine endende Zahl hoch", () => {
    expect(naechsteBezeichnung("Wallbox Stellplatz 3")).toBe("Wallbox Stellplatz 4");
    expect(naechsteBezeichnung("Wallbox 9")).toBe("Wallbox 10");
  });
  it("erhält führende Nullen", () => {
    expect(naechsteBezeichnung("Box 009")).toBe("Box 010");
  });
  it("lässt Bezeichnungen ohne Endzahl unverändert", () => {
    expect(naechsteBezeichnung("Hauptverteilung")).toBe("Hauptverteilung");
    expect(naechsteBezeichnung("Pumpe 2 links")).toBe("Pumpe 2 links");
  });
});

describe("werteFuerNaechste", () => {
  const felder = [
    def("Ladestation", "Zählernummer", 0, "text"),
    def("Ladestation", "Ladeleistung", 1, "zahl"),
    def("Ladestation", "Eichfrist", 2, "datum"),
  ];
  const w = {
    ...leereWerte(),
    bezeichnung: "Wallbox 3",
    anlagentyp: "Ladestation",
    hersteller: "ABL",
    modell: "eMH1",
    seriennummer: "SN1",
    qr_code: "qr-1",
    notiz: "x",
    zusatz: { Zählernummer: "Z-77", Ladeleistung: "11", Eichfrist: "2027-03-05" },
  };

  it("behält Typ, Hersteller, Modell sowie Zahl- und Datum-Zusatzfelder, leert Seriennummer, QR und Text-Zusatzfelder", () => {
    const naechste = werteFuerNaechste(w, felder);
    expect(naechste).toMatchObject({
      bezeichnung: "Wallbox 4",
      anlagentyp: "Ladestation",
      hersteller: "ABL",
      modell: "eMH1",
      seriennummer: "",
      qr_code: "",
      notiz: "",
      zusatz: { Ladeleistung: "11", Eichfrist: "2027-03-05" },
    });
    expect(naechste.zusatz).not.toHaveProperty("Zählernummer");
  });

  it("vorwerteText liefert nur gefüllte Text-Zusatzfelder als Platzhalter-Vorwerte", () => {
    expect(vorwerteText(w, felder)).toEqual({ Zählernummer: "Z-77" });
    expect(vorwerteText({ ...w, zusatz: { Zählernummer: "  " } }, felder)).toEqual({});
  });
});

describe("typVorschlaege", () => {
  it("nennt zuerst Typen mit Feld-Definitionen, dann die übrigen genutzten", () => {
    const r = typVorschlaege(
      [def("Ladestation", "Ladeleistung"), def("Ladestation", "Zähler")],
      [{ anlagentyp: "Verteilung" }, { anlagentyp: "Ladestation" }, { anlagentyp: null }],
    );
    expect(r).toEqual(["Ladestation", "Verteilung"]);
  });
});

describe("Zusatzfelder", () => {
  it("felderFuerTyp filtert nach Typ und sortiert nach Reihenfolge", () => {
    const r = felderFuerTyp([def("A", "z", 2), def("A", "y", 1), def("B", "x", 0)], "A");
    expect(r.map((f) => f.feld_name)).toEqual(["y", "z"]);
  });
  it("bodyNeu lässt leere Zusatzwerte und Felder anderer Typen weg", () => {
    const felder = [def("Ladestation", "Ladeleistung")];
    const body = bodyNeu(
      { ...leereWerte(), bezeichnung: " Wallbox 1 ", zusatz: { Ladeleistung: "11", Alt: "x" } },
      felder,
      "uuid-1",
    );
    expect(body).toMatchObject({ id: "uuid-1", bezeichnung: "Wallbox 1", stammdaten: { Ladeleistung: "11" } });
    expect(body.seriennummer).toBeUndefined();
  });
});
