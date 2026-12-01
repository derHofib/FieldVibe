import type { Anlage, AnlagenFeldDefinition, VorgangAnlageNeu } from "../../../types";

export interface AnlageFormWerte {
  bezeichnung: string;
  anlagentyp: string;
  hersteller: string;
  modell: string;
  seriennummer: string;
  anschaffungsdatum: string;
  notiz: string;
  qr_code: string;
  /** Zusatzfelder des Typs (Feldname -> Eingabe), wie in AnlageProfilePage als Text gehalten. */
  zusatz: Record<string, string>;
}

export function leereWerte(): AnlageFormWerte {
  return {
    bezeichnung: "",
    anlagentyp: "",
    hersteller: "",
    modell: "",
    seriennummer: "",
    anschaffungsdatum: "",
    notiz: "",
    qr_code: "",
    zusatz: {},
  };
}

export function werteAusAnlage(a: Anlage): AnlageFormWerte {
  return {
    bezeichnung: a.bezeichnung,
    anlagentyp: a.anlagentyp ?? "",
    hersteller: a.hersteller ?? "",
    modell: a.modell ?? "",
    seriennummer: a.seriennummer ?? "",
    anschaffungsdatum: a.anschaffungsdatum ?? "",
    notiz: a.notiz ?? "",
    qr_code: a.qr_code ?? "",
    zusatz: Object.fromEntries(Object.entries(a.stammdaten ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])),
  };
}

/** "Wallbox Stellplatz 3" -> "Wallbox Stellplatz 4"; führende Nullen bleiben ("Box 009" -> "Box 010").
 * Endet die Bezeichnung nicht auf eine Zahl, bleibt sie unverändert. */
export function naechsteBezeichnung(bezeichnung: string): string {
  const treffer = /^([\s\S]*?)(\d+)$/.exec(bezeichnung.trimEnd());
  if (!treffer) return bezeichnung;
  const [, vorne, zahl] = treffer;
  return vorne + String(Number(zahl) + 1).padStart(zahl.length, "0");
}

/** Serienerfassung: Typ, Hersteller, Modell und Zusatzfelder (Zahl, Datum) bleiben, Seriennummer und QR-Code
 * sind pro Gerät verschieden und werden geleert. Text-Zusatzfelder (oft gerätebezogen, z. B. Zählernummer)
 * werden ebenfalls geleert; ihr Vorwert steht über `vorwerteText` als Platzhalter bereit. */
export function werteFuerNaechste(w: AnlageFormWerte, felder: AnlagenFeldDefinition[] = []): AnlageFormWerte {
  const textFelder = new Set(felder.filter((f) => f.feld_typ === "text").map((f) => f.feld_name));
  return {
    ...leereWerte(),
    bezeichnung: naechsteBezeichnung(w.bezeichnung),
    anlagentyp: w.anlagentyp,
    hersteller: w.hersteller,
    modell: w.modell,
    zusatz: Object.fromEntries(Object.entries(w.zusatz).filter(([name]) => !textFelder.has(name))),
  };
}

/** Vorwerte der nicht übernommenen Text-Zusatzfelder, als Platzhalter "wie vorige: …" anzeigbar. */
export function vorwerteText(w: AnlageFormWerte, felder: AnlagenFeldDefinition[]): Record<string, string> {
  const ergebnis: Record<string, string> = {};
  for (const f of felder) {
    const wert = (w.zusatz[f.feld_name] ?? "").trim();
    if (f.feld_typ === "text" && wert) ergebnis[f.feld_name] = wert;
  }
  return ergebnis;
}

/** Typ-Vorschläge: zuerst Typen mit Zusatzfeld-Definitionen, dann bereits bei Anlagen des Kunden genutzte. */
export function typVorschlaege(definitionen: AnlagenFeldDefinition[], kundenAnlagen: Pick<Anlage, "anlagentyp">[]): string[] {
  const ergebnis = new Set<string>();
  [...definitionen]
    .sort((a, b) => a.anlagentyp.localeCompare(b.anlagentyp, "de"))
    .forEach((d) => ergebnis.add(d.anlagentyp));
  const genutzt = new Set<string>();
  kundenAnlagen.forEach((a) => a.anlagentyp && genutzt.add(a.anlagentyp));
  Array.from(genutzt)
    .sort((a, b) => a.localeCompare(b, "de"))
    .forEach((t) => ergebnis.add(t));
  return Array.from(ergebnis);
}

/** Zusatzfelder des gewählten Typs in der vom Admin festgelegten Reihenfolge. */
export function felderFuerTyp(definitionen: AnlagenFeldDefinition[], anlagentyp: string): AnlagenFeldDefinition[] {
  const typ = anlagentyp.trim();
  if (!typ) return [];
  return definitionen.filter((d) => d.anlagentyp === typ).sort((a, b) => a.reihenfolge - b.reihenfolge);
}

/** Leere Zusatzwerte und Werte zu Feldern anderer Typen fallen weg (Typ nach Eingabe gewechselt). */
export function stammdatenAusWerten(w: AnlageFormWerte, felder: AnlagenFeldDefinition[]): Record<string, string> {
  const ergebnis: Record<string, string> = {};
  for (const f of felder) {
    const wert = (w.zusatz[f.feld_name] ?? "").trim();
    if (wert) ergebnis[f.feld_name] = wert;
  }
  return ergebnis;
}

export function bodyNeu(
  w: AnlageFormWerte,
  felder: AnlagenFeldDefinition[],
  id: string,
  standort?: { standort_id: string; standort_am_vorgang_setzen: boolean },
): VorgangAnlageNeu {
  return {
    id,
    bezeichnung: w.bezeichnung.trim(),
    anlagentyp: w.anlagentyp.trim() || undefined,
    hersteller: w.hersteller.trim() || undefined,
    modell: w.modell.trim() || undefined,
    seriennummer: w.seriennummer.trim() || undefined,
    anschaffungsdatum: w.anschaffungsdatum || undefined,
    notiz: w.notiz.trim() || undefined,
    qr_code: w.qr_code.trim() || undefined,
    stammdaten: stammdatenAusWerten(w, felder),
    ...(standort ?? {}),
  };
}
