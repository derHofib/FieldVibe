import { describe, expect, it } from "vitest";

import { fertigSeitText, kachelAusParam, kachelFilter, zeilenAktion } from "./rechnungListe";

const r = (extra: Partial<Parameters<typeof zeilenAktion>[0]> = {}) => ({
  status: "versendet" as const,
  ist_ueberfaellig: false,
  ist_storno: false,
  offener_betrag: "100.00",
  rechnungsart: "rechnung" as const,
  ...extra,
});

describe("kachelFilter", () => {
  it("bildet jede Kachel auf die Serverfilter der Kennzahl ab", () => {
    expect(kachelFilter("entwuerfe")).toEqual({ status: ["entwurf"] });
    expect(kachelFilter("offen")).toEqual({ status: ["versendet", "teilweise_bezahlt"], nur_offen: true });
    expect(kachelFilter("ueberfaellig")).toEqual({ nur_ueberfaellig: true });
    expect(kachelFilter("bezahlt", new Date(2026, 11, 6))).toEqual({ status: ["bezahlt"], bezahlt_von: "2026-12-01" });
    expect(kachelFilter("abrechenbar")).toEqual({});
    expect(kachelFilter(null)).toEqual({});
  });

  it("liest nur bekannte Kacheln aus der URL", () => {
    expect(kachelAusParam("offen")).toBe("offen");
    expect(kachelAusParam("quatsch")).toBeNull();
    expect(kachelAusParam(null)).toBeNull();
  });
});

describe("zeilenAktion", () => {
  it("passt zum Stand der Rechnung", () => {
    expect(zeilenAktion(r({ status: "entwurf" }))).toBe("bearbeiten");
    expect(zeilenAktion(r())).toBe("zahlung");
    expect(zeilenAktion(r({ status: "teilweise_bezahlt" }))).toBe("zahlung");
    expect(zeilenAktion(r({ ist_ueberfaellig: true }))).toBe("erinnern");
  });

  it("bietet bei Erledigtem, Storno und Gutschrift nichts an", () => {
    expect(zeilenAktion(r({ status: "bezahlt", offener_betrag: "0" }))).toBeNull();
    expect(zeilenAktion(r({ ist_storno: true }))).toBeNull();
    expect(zeilenAktion(r({ rechnungsart: "gutschrift" }))).toBeNull();
    expect(zeilenAktion(r({ offener_betrag: "0.00" }))).toBeNull();
  });
});

describe("fertigSeitText", () => {
  const heute = new Date(2026, 11, 6, 15, 0);
  it("zählt Tage seit dem Abschluss", () => {
    expect(fertigSeitText("2026-12-06T08:00:00Z", heute)).toBe("seit heute");
    expect(fertigSeitText("2026-12-05T08:00:00Z", heute)).toBe("seit gestern");
    expect(fertigSeitText("2026-11-27T08:00:00Z", heute)).toBe("seit 9 Tagen");
    expect(fertigSeitText(null, heute)).toBe("");
  });
});
