import { describe, expect, it } from "vitest";

import type { ProjektDatei } from "../../../api/projektAkte";
import type { EinsatzKurz, ProjektAufgabe } from "../../../types";
import { eigeneKarten, einsaetzeHeute, istNeu, planUnterzeile, reiterAusSegment } from "./projektLogik";

const JETZT = new Date("2026-12-06T10:00:00Z").getTime();

const datei = (p: Partial<ProjektDatei>): ProjektDatei =>
  ({ id: "d", ordner: "Pläne", dateiname: "x.pdf", mime: "application/pdf", groesse: 1, stand: null, auftrag_id: null, auftragsnummer: null, sichtbar_feld: true, sichtbar_portal: false, hochgeladen_von_name: null, created_at: "2026-12-04T08:00:00Z", aeltere_staende: 0, ...p }) as ProjektDatei;

describe("Plan-Kennzeichen", () => {
  it("neu = jünger als sieben Tage", () => {
    expect(istNeu("2026-12-04T08:00:00Z", JETZT)).toBe(true);
    expect(istNeu("2026-11-28T08:00:00Z", JETZT)).toBe(false);
  });
  it("Unterzeile: Stand und neu seit, sonst Stand oder Datum", () => {
    expect(planUnterzeile(datei({ stand: "C" }), JETZT)).toBe("Stand C · neu seit 04.12.");
    expect(planUnterzeile(datei({ stand: "A", created_at: "2026-11-01T08:00:00Z" }), JETZT)).toBe("Stand A");
    expect(planUnterzeile(datei({ created_at: "2026-11-20T08:00:00Z" }), JETZT)).toBe("20.11.");
  });
});

describe("reiterAusSegment", () => {
  it("bildet Backend-/Office-Segmente auf Feld-Reiter ab", () => {
    expect(reiterAusSegment("bautagebuch")).toBe("tagebuch");
    expect(reiterAusSegment("dateien")).toBe("plaene");
    expect(reiterAusSegment("boards")).toBe("aufgaben");
    expect(reiterAusSegment(undefined)).toBe("uebersicht");
  });
});

const einsatz = (p: Partial<EinsatzKurz>): EinsatzKurz =>
  ({ id: "v1", vorgangsnummer: "V-1", titel: "Wallbox", status: "in_arbeit", einsatz_position: 2, zugewiesener_user_id: "me", zugewiesener_name: "Ich", partner_name: null, faelligkeit_am: null, prioritaet: 3, leistungstyp: "x", naechster_termin_start: "2026-12-06T06:30:00Z", zeit_minuten: 0, laeuft: false, nur_kurz: false, ...p }) as EinsatzKurz;

describe("einsaetzeHeute", () => {
  const auftrag = (einsaetze: EinsatzKurz[]) => [{ auftragsnummer: "A-0051", titel: "Ladeinfrastruktur", einsaetze_gesamt: 4, einsaetze }];
  it("nimmt eigene Einsätze mit Termin heute oder laufender Zeit", () => {
    const liste = einsaetzeHeute(auftrag([einsatz({}), einsatz({ id: "v2", zugewiesener_user_id: "x" }), einsatz({ id: "v3", naechster_termin_start: "2026-12-09T06:30:00Z" }), einsatz({ id: "v4", naechster_termin_start: null, laeuft: true }), einsatz({ id: "v5", status: "abgeschlossen" })]), "me", "2026-12-06");
    // Laufender Einsatz ohne Termin steht vor dem mit Termin.
    expect(liste.map((e) => e.einsatz.id)).toEqual(["v4", "v1"]);
    expect(liste.find((e) => e.einsatz.id === "v1")).toMatchObject({ auftragsnummer: "A-0051", position: 2, gesamt: 4 });
  });
});

describe("eigeneKarten", () => {
  const karte = (p: Partial<ProjektAufgabe>) => ({ id: "k", zugewiesen_an: "me", board_id: "b", erledigt_am: null, faelligkeit_am: null, ...p }) as ProjektAufgabe;
  it("nur eigene Board-Karten, offene zuerst nach Fälligkeit", () => {
    const liste = eigeneKarten([karte({ id: "a", erledigt_am: "2026-12-01T00:00:00Z" }), karte({ id: "b", faelligkeit_am: "2026-12-10" }), karte({ id: "c", faelligkeit_am: "2026-12-08" }), karte({ id: "d", zugewiesen_an: "x" }), karte({ id: "e", board_id: null })], "me");
    expect(liste.map((k) => k.id)).toEqual(["c", "b", "a"]);
  });
});
