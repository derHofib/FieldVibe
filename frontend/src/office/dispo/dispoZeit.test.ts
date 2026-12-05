import { describe, expect, it } from "vitest";

import type { AbwesenheitKalenderEintrag, ArbeitszeitSoll, Termin } from "../../types";
import {
  abwesenheitAmTag,
  geplanteStunden,
  isoKalenderwoche,
  terminBeschriftung,
  wochenBeginn,
  wochenSoll,
  zeitraumLabel,
} from "./dispoZeit";

const termin = (p: Partial<Termin>): Termin =>
  ({ id: "t", techniker_id: "u1", status: "geplant", start_at: "", ende_at: "", ...p }) as Termin;

describe("isoKalenderwoche", () => {
  it("Jahreswechsel", () => {
    expect(isoKalenderwoche(new Date(2026, 11, 29))).toBe(53);
    expect(isoKalenderwoche(new Date(2027, 0, 1))).toBe(53);
    expect(isoKalenderwoche(new Date(2027, 0, 4))).toBe(1);
    expect(isoKalenderwoche(new Date(2026, 11, 1))).toBe(49);
  });
});

describe("wochenBeginn", () => {
  it("liefert Montag, auch für Sonntag", () => {
    expect(wochenBeginn(new Date(2026, 11, 6)).getDate()).toBe(30);
    expect(wochenBeginn(new Date(2026, 11, 1)).getDate()).toBe(30);
  });
});

describe("geplanteStunden", () => {
  const von = new Date(2026, 10, 30);
  const bis = new Date(2026, 11, 7);
  it("summiert ohne abgesagte und nur den Techniker", () => {
    const ts = [
      termin({ start_at: new Date(2026, 11, 1, 8).toISOString(), ende_at: new Date(2026, 11, 1, 10).toISOString() }),
      termin({ status: "abgesagt", start_at: new Date(2026, 11, 1, 8).toISOString(), ende_at: new Date(2026, 11, 1, 12).toISOString() }),
      termin({ techniker_id: "u2", start_at: new Date(2026, 11, 1, 8).toISOString(), ende_at: new Date(2026, 11, 1, 12).toISOString() }),
    ];
    expect(geplanteStunden(ts, "u1", von, bis)).toBe(2);
  });
  it("Termin über Mitternacht zählt am Starttag", () => {
    const t = termin({ start_at: new Date(2026, 11, 6, 22).toISOString(), ende_at: new Date(2026, 11, 7, 2).toISOString() });
    expect(geplanteStunden([t], "u1", von, bis)).toBe(4);
    expect(geplanteStunden([t], "u1", bis, new Date(2026, 11, 14))).toBe(0);
  });
});

describe("wochenSoll", () => {
  const soll = (gueltig_ab: string, std: string) =>
    ({
      gueltig_ab, stunden_mo: std, stunden_di: std, stunden_mi: std, stunden_do: std, stunden_fr: std,
      stunden_sa: "0.00", stunden_so: "0.00",
    }) as ArbeitszeitSoll;
  it("nimmt den zum Wochenbeginn gültigen Eintrag", () => {
    const e = [soll("2026-01-01", "8.00"), soll("2026-12-01", "6.00"), soll("2027-01-01", "4.00")];
    expect(wochenSoll(e, new Date(2026, 10, 30))).toBe(40);
    expect(wochenSoll(e, new Date(2026, 11, 7))).toBe(30);
  });
  it("null ohne gültigen Eintrag", () => {
    expect(wochenSoll([soll("2027-01-01", "8.00")], new Date(2026, 10, 30))).toBeNull();
    expect(wochenSoll(undefined, new Date(2026, 10, 30))).toBeNull();
  });
});

describe("abwesenheitAmTag", () => {
  const e = { user_id: "u1", art: "urlaub", von: "2026-12-02", bis: "2026-12-03", halber_tag_von: true, halber_tag_bis: false } as AbwesenheitKalenderEintrag;
  it("erkennt halbe und ganze Tage", () => {
    expect(abwesenheitAmTag([e], "u1", new Date(2026, 11, 2))).toEqual({ art: "urlaub", halb: true });
    expect(abwesenheitAmTag([e], "u1", new Date(2026, 11, 3))?.halb).toBe(false);
    expect(abwesenheitAmTag([e], "u1", new Date(2026, 11, 4))).toBeNull();
    expect(abwesenheitAmTag([e], "u2", new Date(2026, 11, 2))).toBeNull();
  });
});

describe("zeitraumLabel", () => {
  it("Woche und Monat", () => {
    expect(zeitraumLabel("woche", new Date(2026, 11, 1))).toBe("KW 49 · 30.11.–04.12.");
    expect(zeitraumLabel("monat", new Date(2026, 11, 1))).toBe("Dezember 2026");
  });
});

describe("terminBeschriftung", () => {
  it("setzt die Auftragsnummer vor den Einsatztitel, wenn der Server sie liefert", () => {
    expect(terminBeschriftung({ titel: "Inbetriebnahme", auftragsnummer: "A-00051" })).toBe("A-00051 · Inbetriebnahme");
    expect(terminBeschriftung({ titel: "Inbetriebnahme", auftragsnummer: null })).toBe("Inbetriebnahme");
    expect(terminBeschriftung({ titel: "Inbetriebnahme" })).toBe("Inbetriebnahme");
  });
});
