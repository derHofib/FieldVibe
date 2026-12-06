import { describe, expect, it } from "vitest";

import type { ProjektListenKennzahlen } from "../../api/projektAkte";
import type { Projekt } from "../../types";
import { achsenAnteil, achsenText, brauchtDichDringend, fortschritt, kachelPasst, kachelWerte, projektZuParam, zeitachse } from "./projektListe";

const p = (x: Partial<Projekt>) => ({ id: "x", name: "P", archiviert: false, phase: "umsetzung", ...x }) as Projekt;
const bd = (x: Partial<ProjektListenKennzahlen["braucht_dich"]> = {}) => ({
  gesamt: 0, behinderungen: 0, etiketten: 0, meilensteine_ueberfaellig: 0, angebote_offen: 0, budget_ueberschritten: 0, ...x,
});
const kz = (id: string, x: Partial<ProjektListenKennzahlen> = {}): ProjektListenKennzahlen => ({
  projekt_id: id, naechster_meilenstein: null, braucht_dich: bd(), budget: null, ...x,
});

describe("projektListe", () => {
  it("Fortschritt aus Einsätzen, ohne Zähler null", () => {
    expect(fortschritt(p({ anzahl_vorgaenge: 18, anzahl_offen: 10 }))).toEqual({ erledigt: 8, gesamt: 18, prozent: 44 });
    expect(fortschritt(p({ anzahl_vorgaenge: 0, anzahl_offen: 0 }))?.prozent).toBe(0);
    expect(fortschritt(p({}))).toBeNull();
  });

  it("Zeitachse umfasst alle Zeiträume und heute", () => {
    const achse = zeitachse([p({ start_am: "2026-11-02", ende_am: "2027-01-29" }), p({ start_am: "2026-12-01" })], "2026-12-06")!;
    expect(achsenText(achse)).toBe("Nov – Jan");
    expect(achsenAnteil(Date.parse("2026-11-02T00:00:00Z"), achse)).toBe(0);
    expect(achsenAnteil(achse.heute, achse)).toBeGreaterThan(0.3);
    expect(zeitachse([p({})], "2026-12-06")).toBeNull();
  });

  it("Kacheln zählen nur laufende Projekte; Budget nur, wenn Kennzahlen es liefern", () => {
    const projekte = [
      p({ id: "a", phase: "planung" }),
      p({ id: "b", phase: "abnahme" }),
      p({ id: "c", phase: "abgeschlossen" }),
      p({ id: "d", archiviert: true }),
    ];
    const budget = (wert: string, ueber: boolean) => ({ kosten_ist: "0", kosten_plan: "0", auftragswert: wert, abgerechnet: "100.00", ueber_plan: ueber });
    const ohne = kachelWerte(projekte, new Map([["a", kz("a", { braucht_dich: bd({ gesamt: 3, behinderungen: 2, meilensteine_ueberfaellig: 1 }) })]]));
    expect(ohne).toMatchObject({ laufend: 2, planung: 1, abnahme: 1, brauchtDich: 3, behinderungen: 2, meilensteine: 1, auftragswert: null, ueberPlan: null });
    const mit = kachelWerte(
      projekte,
      new Map([
        ["a", kz("a", { budget: budget("1000.00", true) })],
        ["b", kz("b", { budget: budget("500.50", false) })],
        ["c", kz("c", { budget: budget("9999.00", true) })],
      ]),
    );
    expect(mit).toMatchObject({ auftragswert: 1500.5, abgerechnet: 200, ueberPlan: 1 });
  });

  it("Kachel-Filter und Dringlichkeit", () => {
    const k = kz("a", { braucht_dich: bd({ gesamt: 1, angebote_offen: 1 }), budget: { kosten_ist: "1", kosten_plan: "1", auftragswert: "1", abgerechnet: "0", ueber_plan: true } });
    expect(kachelPasst("laufend", p({ phase: "abgeschlossen" }), k)).toBe(false);
    expect(kachelPasst("braucht_dich", p({}), k)).toBe(true);
    expect(kachelPasst("ueber_plan", p({}), k)).toBe(true);
    expect(kachelPasst("braucht_dich", p({}), undefined)).toBe(false);
    expect(brauchtDichDringend(k.braucht_dich)).toBe(false);
    expect(brauchtDichDringend(bd({ gesamt: 2, angebote_offen: 1 }))).toBe(true);
  });

  it("findet das Projekt zur URL per Nummer oder UUID", () => {
    const liste = [p({ id: "uuid-1", projektnummer: "P-0012" })];
    expect(projektZuParam(liste, "p-0012")?.id).toBe("uuid-1");
    expect(projektZuParam(liste, "uuid-1")?.id).toBe("uuid-1");
    expect(projektZuParam(liste, null)).toBeUndefined();
  });
});
