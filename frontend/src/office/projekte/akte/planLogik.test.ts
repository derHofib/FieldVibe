import { describe, expect, it } from "vitest";

import { auslastungText, auslastungTitel, auslastungTon, startMontag, wochenVersatz } from "./planLogik";

const zelle = (stunden: number, soll: number | null, abwesend = 0) => ({ montag: "2026-12-07", stunden, soll_stunden: soll, abwesend_tage: abwesend });

describe("planLogik", () => {
  it("färbt überplant, voll, frei und abwesend", () => {
    expect(auslastungTon(zelle(44, 40))).toBe("ueber");
    expect(auslastungTon(zelle(38, 40))).toBe("voll");
    expect(auslastungTon(zelle(16, 40))).toBe("normal");
    expect(auslastungTon(zelle(0, 40))).toBe("frei");
    expect(auslastungTon(zelle(0, 0, 5))).toBe("abwesend");
    // Ohne Arbeitszeitmodell wird nichts als überplant markiert.
    expect(auslastungTon(zelle(60, null))).toBe("normal");
  });

  it("Text und Titel der Zelle", () => {
    expect(auslastungText(zelle(12.5, 40))).toBe("12,5");
    expect(auslastungText(zelle(0, 40))).toBe("frei");
    expect(auslastungText(zelle(0, 0, 5))).toBe("–");
    expect(auslastungTitel(zelle(8, 24, 2))).toBe("8 Std. geplant · Soll 24 Std. · 2 Tage abwesend");
    expect(auslastungTitel(zelle(8, null))).toBe("8 Std. geplant · kein Arbeitszeitmodell");
  });

  it("Wochen verschieben und Startmontag mit Rückblick", () => {
    expect(wochenVersatz("2026-12-07", -4)).toBe("2026-11-09");
    expect(startMontag(new Date(2026, 11, 6))).toBe("2026-11-16"); // Sonntag 06.12. -> Montag 30.11. - 2 Wochen
    expect(startMontag(new Date(2026, 11, 7), 0)).toBe("2026-12-07");
  });
});
