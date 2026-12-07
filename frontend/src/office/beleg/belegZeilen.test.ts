import { describe, expect, it } from "vitest";

import type { Angebot, Kunde, Rechnung, RechnungPosition } from "../../types";
import { angebotPruefpunkte } from "./AngebotRandspalte";
import { parseDeZahl, sichtbareZeilen, verschiebe, zeilenAusAngebot, zeilenAusRechnung, type BelegZeile } from "./belegZeilen";
import { standardNachricht } from "./PruefenUndSendenDialog";

function rPos(teil: Partial<RechnungPosition> & { id: string }): RechnungPosition {
  return {
    beschreibung: teil.id,
    menge: "1.00",
    einheit: "Stk",
    einzelpreis: "10.00",
    gesamt: "10.00",
    quelle: null,
    abschlag_rechnung_id: null,
    steuer_kategorie: "S",
    steuer_satz: "19.00",
    zeilentyp: "position",
    ebene: 1,
    ...teil,
  } as unknown as RechnungPosition;
}

function zeile(id: string, typ: BelegZeile["typ"], ebene: 1 | 2 = 1): BelegZeile {
  return {
    id,
    typ,
    ebene,
    ordnungszahl: "",
    beschreibung: id,
    menge: "1",
    einheit: "Stk",
    einzelpreis: "0",
    gesamt: "0",
    zwischensumme: null,
    ust: "",
    mengeAenderbar: true,
    preisAenderbar: true,
  };
}

describe("parseDeZahl", () => {
  it.each([
    ["22", "22.00"],
    ["1.190,50", "1190.50"],
    ["1190,5", "1190.50"],
    ["1190.50", "1190.50"],
    ["1.190", "1190.00"],
    ["1.5", "1.50"],
    ["12,345", "12.35"],
    [" 85,00 € ", "85.00"],
  ])("%s -> %s", (eingabe, erwartet) => {
    expect(parseDeZahl(eingabe)).toBe(erwartet);
  });

  it.each(["", "abc", "1,2,3", "1.2.3,4,5"])("lehnt %j ab", (eingabe) => {
    expect(parseDeZahl(eingabe)).toBeNull();
  });
});

describe("verschiebe", () => {
  it("verschiebt ohne das Original zu verändern", () => {
    const liste = ["a", "b", "c", "d"];
    expect(verschiebe(liste, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(verschiebe(liste, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(liste).toEqual(["a", "b", "c", "d"]);
  });

  it("ignoriert Indizes außerhalb der Liste", () => {
    expect(verschiebe(["a", "b"], 0, 5)).toEqual(["a", "b"]);
    expect(verschiebe(["a", "b"], -1, 0)).toEqual(["a", "b"]);
  });
});

describe("sichtbareZeilen", () => {
  const zeilen = [
    zeile("t1", "titel"),
    zeile("p1", "position"),
    zeile("t1a", "titel", 2),
    zeile("p2", "position"),
    zeile("t2", "titel"),
    zeile("p3", "position"),
    zeile("abzug", "abzug"),
  ];

  it("ohne Einklappen sind alle Zeilen sichtbar", () => {
    expect(sichtbareZeilen(zeilen, new Set()).map((z) => z.id)).toEqual(zeilen.map((z) => z.id));
  });

  it("ein Haupttitel verbirgt auch seine Untertitel bis zum nächsten Haupttitel", () => {
    expect(sichtbareZeilen(zeilen, new Set(["t1"])).map((z) => z.id)).toEqual(["t1", "t2", "p3", "abzug"]);
  });

  it("ein Untertitel verbirgt nur bis zum nächsten Titel gleicher oder höherer Ebene", () => {
    expect(sichtbareZeilen(zeilen, new Set(["t1a"])).map((z) => z.id)).toEqual(["t1", "p1", "t1a", "t2", "p3", "abzug"]);
  });

  it("Abzugszeilen bleiben auch unter einem eingeklappten Titel sichtbar", () => {
    expect(sichtbareZeilen(zeilen, new Set(["t2"])).map((z) => z.id)).toEqual(["t1", "p1", "t1a", "p2", "t2", "abzug"]);
  });
});

describe("zeilenAusRechnung", () => {
  it("unterscheidet Titel, freie, übernommene und Abzugspositionen", () => {
    const rechnung = {
      positionen: [
        rPos({ id: "t", zeilentyp: "titel", menge: "0.00", einzelpreis: "0.00", gesamt: "0.00", ordnungszahl: "1", zwischensumme: "30.00" }),
        rPos({ id: "frei", ordnungszahl: "1.1" }),
        rPos({ id: "zeit", quelle: "zeiterfassung" as RechnungPosition["quelle"], ordnungszahl: "1.2" }),
        rPos({ id: "abzug", abschlag_rechnung_id: "r-1", einzelpreis: "-100.00", gesamt: "-100.00", ordnungszahl: "" }),
      ],
    } as unknown as Rechnung;
    const zeilen = zeilenAusRechnung(rechnung);
    expect(zeilen.map((z) => z.typ)).toEqual(["titel", "position", "position", "abzug"]);
    expect(zeilen[0].zwischensumme).toBe("30.00");
    expect(zeilen[0].ust).toBe("");
    expect(zeilen[1].mengeAenderbar).toBe(true);
    expect(zeilen[2].mengeAenderbar).toBe(false);
    expect(zeilen[2].preisAenderbar).toBe(true);
    expect(zeilen[3].preisAenderbar).toBe(false);
    expect(zeilen.map((z) => z.ordnungszahl)).toEqual(["1", "1.1", "1.2", ""]);
  });

  it("ältere Antworten ohne Ordnungszahl werden durchnummeriert", () => {
    const rechnung = { positionen: [rPos({ id: "a" }), rPos({ id: "b" })] } as unknown as Rechnung;
    expect(zeilenAusRechnung(rechnung).map((z) => z.ordnungszahl)).toEqual(["1", "2"]);
  });
});

describe("zeilenAusAngebot", () => {
  it("zeigt den Steuersatz des Angebots nur an Leistungspositionen", () => {
    const angebot = {
      mwst_satz: "19.00",
      positionen: [
        { id: "t", zeilentyp: "titel", ebene: 1, ordnungszahl: "1", beschreibung: "Bad", menge: "0", einheit: "", einzelpreis: "0", gesamt: "0", zwischensumme: "50.00" },
        { id: "p", zeilentyp: "position", ebene: 1, ordnungszahl: "1.1", beschreibung: "Fliesen", menge: "5", einheit: "m²", einzelpreis: "10", gesamt: "50", zwischensumme: null },
      ],
    } as unknown as Angebot;
    const zeilen = zeilenAusAngebot(angebot);
    expect(zeilen.map((z) => z.typ)).toEqual(["titel", "position"]);
    expect(zeilen[0].ust).toBe("");
    expect(zeilen[0].mengeAenderbar).toBe(false);
    expect(zeilen[1].ust).toBe("19 %");
  });
});

describe("angebotPruefpunkte", () => {
  const kunde = {
    adresse: { strasse: "Hauptstr. 1", plz: "12345", ort: "Musterstadt" },
    ansprechpartner: [{ name: "Frau Muster", email: "muster@example.org" }],
  } as unknown as Kunde;

  it("nur fehlende Leistungspositionen sperren den Versand", () => {
    const nurTitel = {
      gueltig_bis: null,
      positionen: [{ id: "t", zeilentyp: "titel" }],
    } as unknown as Angebot;
    const punkte = angebotPruefpunkte(nurTitel, undefined, "2026-12-06");
    const gesperrt = punkte.filter((p) => p.pflicht && !p.ok).map((p) => p.schluessel);
    expect(gesperrt).toEqual(["positionen"]);
    expect(punkte.find((p) => p.schluessel === "empfaenger")?.ok).toBe(false);
  });

  it("vollständiges Angebot mit gültiger Frist ist überall grün", () => {
    const angebot = {
      gueltig_bis: "2027-01-31",
      positionen: [{ id: "p", zeilentyp: "position" }],
    } as unknown as Angebot;
    expect(angebotPruefpunkte(angebot, kunde, "2026-12-06").every((p) => p.ok)).toBe(true);
  });

  it("abgelaufene Gültigkeit ist ein Hinweis, keine Sperre", () => {
    const angebot = { gueltig_bis: "2026-11-30", positionen: [{ id: "p" }] } as unknown as Angebot;
    const frist = angebotPruefpunkte(angebot, kunde, "2026-12-06").find((p) => p.schluessel === "leistungsdatum");
    expect(frist).toMatchObject({ ok: false, pflicht: false });
  });
});

describe("standardNachricht", () => {
  it("spricht den Ansprechpartner an und nennt den Auftrag", () => {
    const text = standardNachricht("rechnung", "Schlussrechnung", "Frau Muster", "A-2026-0012");
    expect(text).toContain("Guten Tag Frau Muster,");
    expect(text).toContain("unsere Schlussrechnung zum Auftrag A-2026-0012");
  });

  it("kommt ohne Ansprechpartner und Auftrag aus", () => {
    const text = standardNachricht("angebot", "Angebot", null, null);
    expect(text.startsWith("Guten Tag,")).toBe(true);
    expect(text).toContain("unser Angebot.");
  });
});
