import { describe, expect, it } from "vitest";

import type { AuftragAbrechnung, AuftragBeleg, AuftragDetail, EinsatzAbrechnung, EinsatzKurz } from "../../types";
import {
  abrechnungsSchritte,
  abrechnungZaehler,
  auswahlSumme,
  euroKurz,
  mehraufwand,
  naechsterSchritt,
  rechnungsArten,
  reiterAusParam,
} from "./auftragAbrechnung";

const einsatz = (id: string, status: EinsatzKurz["status"], extra: Partial<EinsatzKurz> = {}): EinsatzKurz =>
  ({ id, vorgangsnummer: `V-${id}`, titel: `Einsatz ${id}`, status, naechster_termin_start: null, nur_kurz: false, ...extra }) as EinsatzKurz;

const auftrag = (einsaetze: EinsatzKurz[], extra: Partial<AuftragDetail> = {}): AuftragDetail =>
  ({ id: "a1", status: "in_arbeit", einsaetze, naechster_termin: null, ...extra }) as AuftragDetail;

const beleg = (art: AuftragBeleg["art"], id: string, status: string, extra: Partial<AuftragBeleg> = {}): AuftragBeleg => ({
  art, id, nummer: id.toUpperCase(), rechnungsart: art === "rechnung" ? "rechnung" : null, status, created_at: "2026-11-01T00:00:00Z",
  versendet_am: null, erledigt_am: null, netto: "100.00", brutto: "119.00", offen: null, ist_ueberfaellig: false, ist_storno: false, ...extra,
});

const abrechnungsEinsatz = (id: string, fertig: boolean, extra: Partial<EinsatzAbrechnung> = {}): EinsatzAbrechnung => ({
  vorgang_id: id, vorgangsnummer: `V-${id}`, titel: id, status: fertig ? "abgeschlossen" : "in_arbeit", fertig, naechster_termin_start: null,
  stunden_ohne_satz: "0", lohn_netto: "0", material_netto: "0", netto: "0", posten: [], ...extra,
});

const abrechnung = (extra: Partial<AuftragAbrechnung> = {}): AuftragAbrechnung => ({
  angebot_id: null, angebot_nummer: null, angebot_status: null, auftragswert_netto: null, abgerechnet_netto: "0", entwurf_netto: "0",
  bezahlt_netto: "0", offen_brutto: "0", noch_abzurechnen_netto: null, offene_posten_netto: "0", offene_stunden_ohne_satz: "0",
  belege: [], einsaetze: [], schluss_entwurf_id: null, ergebnis: null, ...extra,
});

describe("reiterAusParam", () => {
  it("leitet alte Reiter auf die neuen um", () => {
    expect(reiterAusParam("zeit")).toEqual({ reiter: "arbeit", umleiten: true });
    expect(reiterAusParam("einsaetze")).toEqual({ reiter: "arbeit", umleiten: true });
    expect(reiterAusParam("anlagen")).toEqual({ reiter: "arbeit", umleiten: true });
    expect(reiterAusParam("positionen")).toEqual({ reiter: "abrechnung", umleiten: true });
    expect(reiterAusParam("verlauf")).toEqual({ reiter: "verlauf", umleiten: false });
    expect(reiterAusParam(null)).toEqual({ reiter: "uebersicht", umleiten: false });
    expect(reiterAusParam("quatsch")).toEqual({ reiter: "uebersicht", umleiten: false });
  });
});

describe("abrechnungZaehler", () => {
  it("nennt zuerst den Rest zum Auftragswert, dann Abrechenbares", () => {
    expect(euroKurz("4920.40")).toBe("4.920 €");
    expect(abrechnungZaehler(abrechnung({ noch_abzurechnen_netto: "4920.00" }))).toBe("4.920 € offen");
    expect(abrechnungZaehler(abrechnung({ offene_posten_netto: "312.40" }))).toBe("312 € abrechenbar");
    expect(abrechnungZaehler(abrechnung())).toBeUndefined();
    expect(abrechnungZaehler(undefined)).toBeUndefined();
  });
});

describe("naechsterSchritt", () => {
  it("Angebotsphase: schreiben, fertigstellen, nachfassen", () => {
    const a = auftrag([einsatz("1", "neu")], { status: "angebot" });
    expect(naechsterSchritt(a, abrechnung())?.aktion).toEqual({ art: "angebot_anlegen" });
    const entwurf = abrechnung({ angebot_id: "an1", belege: [beleg("angebot", "an1", "entwurf")] });
    expect(naechsterSchritt(a, entwurf)?.titel).toMatch(/fertigstellen/);
    const versendet = abrechnung({ angebot_id: "an1", belege: [beleg("angebot", "an1", "versendet", { versendet_am: "2026-11-01T10:00:00Z" })] });
    const schritt = naechsterSchritt(a, versendet, new Date("2026-11-08T10:00:00Z"));
    expect(schritt?.titel).toMatch(/nachfassen/);
    expect(schritt?.text).toMatch(/seit 7 Tagen/);
  });

  it("Arbeit: Termin, dann Einsatz ohne Termin planen", () => {
    const termin = { start_at: "2026-12-11T07:00:00Z", ende_at: null, vorgang_id: "2", einsatz_titel: "Inbetriebnahme", user_name: "Ali Yildiz" };
    const mitTermin = auftrag([einsatz("1", "abgeschlossen"), einsatz("2", "geplant", { naechster_termin_start: termin.start_at })], { naechster_termin: termin });
    const s = naechsterSchritt(mitTermin, abrechnung({ noch_abzurechnen_netto: "4920" }));
    expect(s?.titel).toMatch(/Inbetriebnahme am .* mit Ali Yildiz/);
    expect(s?.text).toMatch(/Danach ist der Auftrag fertig und kann abgerechnet werden/);
    expect(naechsterSchritt(auftrag([einsatz("1", "neu")]), undefined)?.titel).toBe("Einsatz planen: V-1 Einsatz 1");
    expect(naechsterSchritt(auftrag([]), undefined)?.aktion).toEqual({ art: "einsatz_anlegen" });
  });

  it("Geld: Rechnung stellen, Entwurf öffnen, Zahlung prüfen, sonst nichts", () => {
    const fertig = auftrag([einsatz("1", "abgeschlossen")], { status: "abgeschlossen" });
    expect(naechsterSchritt(fertig, abrechnung({ offene_posten_netto: "312.40" }))?.aktion).toEqual({ art: "rechnung_erstellen" });
    expect(naechsterSchritt(fertig, abrechnung({ belege: [beleg("rechnung", "r1", "entwurf")] }))?.aktionLabel).toBe("Entwurf öffnen");
    const unbezahlt = abrechnung({ belege: [beleg("rechnung", "r1", "versendet", { offen: "119.00", ist_ueberfaellig: true })] });
    expect(naechsterSchritt(fertig, unbezahlt)?.text).toMatch(/überfällig/);
    expect(naechsterSchritt(fertig, abrechnung())).toBeNull();
    // Ohne Abrechnungsrecht kein Geld-Schritt.
    expect(naechsterSchritt(fertig, undefined)).toBeNull();
    expect(naechsterSchritt(auftrag([einsatz("1", "neu")], { status: "storniert" }), undefined)).toBeNull();
  });
});

describe("rechnungsArten", () => {
  it("sperrt Abschlag und Schluss ohne angenommenes Angebot mit Grund", () => {
    const arten = rechnungsArten(abrechnung({ einsaetze: [abrechnungsEinsatz("1", true, { posten: [{} as never] })] }));
    expect(arten.map((a) => [a.art, a.moeglich])).toEqual([["rechnung", true], ["abschlag", false], ["schluss", false]]);
    expect(arten[1].grund).toMatch(/angenommenes Angebot/);
  });

  it("Schlussrechnung erst, wenn alle Einsätze fertig sind und kein Abschlag im Entwurf liegt", () => {
    const basis = { angebot_id: "an1", angebot_status: "angenommen" as const };
    const halb = rechnungsArten(abrechnung({ ...basis, einsaetze: [abrechnungsEinsatz("1", true), abrechnungsEinsatz("2", false)] }));
    expect(halb[2]).toMatchObject({ moeglich: false, grund: "Möglich, sobald alle Einsätze fertig sind." });
    const fertig = abrechnung({ ...basis, einsaetze: [abrechnungsEinsatz("1", true)] });
    expect(rechnungsArten(fertig)[2].moeglich).toBe(true);
    const mitEntwurf = abrechnung({ ...basis, einsaetze: [abrechnungsEinsatz("1", true)], belege: [beleg("rechnung", "r1", "entwurf", { rechnungsart: "abschlag" })] });
    expect(rechnungsArten(mitEntwurf)[2].grund).toMatch(/Abschlag/);
  });
});

describe("auswahlSumme", () => {
  it("summiert nur gewählte Einsätze und bewertet Zeit ohne Satz mit dem Stundensatz", () => {
    const einsaetze = [
      abrechnungsEinsatz("1", true, {
        stunden_ohne_satz: "2", lohn_netto: "65", material_netto: "30",
        posten: [{ quelle: "zeit", menge: "2", einheit: "Std" }, { quelle: "leistung", menge: "1", einheit: "Std" }] as never,
      }),
      abrechnungsEinsatz("2", true, { material_netto: "999" }),
    ];
    expect(auswahlSumme(einsaetze, new Set(["1"]), 50)).toEqual({ einsaetze: 1, stunden: 3, lohn: 165, material: 30, netto: 195 });
    expect(auswahlSumme(einsaetze, new Set(), 50).netto).toBe(0);
  });
});

describe("abrechnungsSchritte und mehraufwand", () => {
  it("Angebot, Abschlag, Einsätze, Schlussrechnung", () => {
    const a = abrechnung({
      angebot_id: "an1",
      angebot_status: "angenommen",
      belege: [
        beleg("angebot", "an1", "angenommen", { erledigt_am: "2026-11-12T00:00:00Z" }),
        beleg("rechnung", "ar1", "bezahlt", { rechnungsart: "abschlag" }),
        beleg("rechnung", "sr1", "entwurf", { rechnungsart: "schluss" }),
      ],
      einsaetze: [abrechnungsEinsatz("1", true), abrechnungsEinsatz("2", false)],
    });
    expect(abrechnungsSchritte(a).map((s) => [s.text, s.erledigt])).toEqual([
      ["Angebot angenommen", true],
      ["Abschlag AR1 bezahlt", true],
      ["Alle Einsätze fertig", false],
      ["Schlussrechnung gesendet", false],
      ["Schlussrechnung bezahlt", false],
    ]);
    expect(abrechnungsSchritte(abrechnung()).map((s) => s.text)).toEqual(["Alle Einsätze fertig", "Rechnung gesendet", "Rechnung bezahlt"]);
  });

  it("Mehraufwand nur bei angenommenem Angebot und nur Posten außerhalb des Angebots", () => {
    const posten = [{ quelle: "material", im_angebot: false }, { quelle: "zeit", im_angebot: true }] as never;
    const e = abrechnungsEinsatz("1", true, { posten });
    expect(mehraufwand(abrechnung({ einsaetze: [e] }))).toEqual([]);
    expect(mehraufwand(abrechnung({ angebot_status: "angenommen", einsaetze: [e] })).map((m) => m.posten.quelle)).toEqual(["material"]);
  });
});
