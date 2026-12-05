import { describe, expect, it } from "vitest";

import { NAV_SEITEN, effektiveNavGruppen } from "./navSeiten";

describe("Nav-Anpassungen mit entfernter Seite", () => {
  it("ein gespeicherter Schlüssel techniker_zuweisungen wird stillschweigend ignoriert", () => {
    expect(NAV_SEITEN.some((s) => s.key === "techniker_zuweisungen")).toBe(false);
    const kunden = NAV_SEITEN.filter((s) => s.key === "kunden");
    const gruppen = effektiveNavGruppen(kunden, {
      kategorien: [{ name: "Eigene", reihenfolge: 0 }],
      zuordnungen: { techniker_zuweisungen: "Eigene", kunden: "Eigene" },
    } as never);
    expect(gruppen).toHaveLength(1);
    expect(gruppen[0].seiten.map((s) => s.key)).toEqual(["kunden"]);
  });
});

describe("Aufträge statt Vorgänge", () => {
  it("kein Menüpunkt Vorgänge mehr, Aufträge steht als Erstes unter Arbeit", () => {
    expect(NAV_SEITEN.some((s) => s.key === "feed" || s.label === "Vorgänge")).toBe(false);
    const arbeit = NAV_SEITEN.filter((s) => s.kategorie === "Arbeit");
    expect(arbeit[0].key).toBe("auftraege");
    expect(arbeit[0].route).toBe("/auftraege");
  });

  it("Aufträge braucht vorgaenge.sehen", () => {
    const seite = NAV_SEITEN.find((s) => s.key === "auftraege")!;
    const ctx = (bereiche: string[]) => ({ currentUser: undefined, hatRecht: (b: string) => bereiche.includes(b) }) as never;
    expect(seite.sichtbar(ctx(["projekte"]))).toBe(false);
    expect(seite.sichtbar(ctx(["vorgaenge"]))).toBe(true);
  });
});
