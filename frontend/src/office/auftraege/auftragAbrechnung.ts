import type { AuftragAbrechnung, AuftragDetail, EinsatzAbrechnung, EinsatzKurz } from "../../types";
import { formatDatum } from "../../utils/format";
import { formatTermin } from "./auftragDarstellung";

/** Die fünf Reiter der Auftragsseite (Konzept 5.0). */
export type AuftragReiter = "uebersicht" | "arbeit" | "abrechnung" | "dokumente" | "verlauf";

export const AUFTRAG_REITER: AuftragReiter[] = ["uebersicht", "arbeit", "abrechnung", "dokumente", "verlauf"];

// Reiter bis Etappe A; alte Links (Lesezeichen, Benachrichtigungen) landen im Reiter, der den Inhalt jetzt trägt.
const ALTE_REITER: Record<string, AuftragReiter> = {
  einsaetze: "arbeit",
  zeit: "arbeit",
  anlagen: "arbeit",
  positionen: "abrechnung",
};

/** Reiter aus dem Query-Parameter; `umleiten` sagt, ob die URL auf den neuen Namen umgeschrieben werden soll. */
export function reiterAusParam(param: string | null): { reiter: AuftragReiter; umleiten: boolean } {
  if (param && param in ALTE_REITER) return { reiter: ALTE_REITER[param], umleiten: true };
  const reiter = AUFTRAG_REITER.find((r) => r === param);
  return { reiter: reiter ?? "uebersicht", umleiten: false };
}

/** Euro ohne Cent für Zähler und Streifen ("4.920 €"). */
export function euroKurz(wert: string | number): string {
  const zahl = Number(wert);
  return `${new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(Number.isFinite(zahl) ? zahl : 0)} €`;
}

export function euroGenau(wert: string | number): string {
  const zahl = Number(wert);
  return `${new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(zahl) ? zahl : 0)} €`;
}

/** Zähler am Reiter "Abrechnung": was noch Geld bringt. */
export function abrechnungZaehler(a: AuftragAbrechnung | undefined): string | undefined {
  if (!a) return undefined;
  const rest = Number(a.noch_abzurechnen_netto ?? 0);
  if (rest > 0) return `${euroKurz(rest)} offen`;
  const posten = Number(a.offene_posten_netto);
  if (posten > 0) return `${euroKurz(posten)} abrechenbar`;
  if (Number(a.offen_brutto) > 0) return `${euroKurz(a.offen_brutto)} unbezahlt`;
  return undefined;
}

export type SchrittAktion =
  | { art: "angebot_anlegen" }
  | { art: "beleg_oeffnen"; pfad: string }
  | { art: "dispo" }
  | { art: "einsatz_anlegen" }
  | { art: "rechnung_erstellen" };

export interface NaechsterSchritt {
  titel: string;
  text?: string;
  aktion: SchrittAktion;
  aktionLabel: string;
}

const istOffenerEinsatz = (e: EinsatzKurz) => !["abgeschlossen", "abgerechnet", "storniert"].includes(e.status);

/** Abgeleiteter nächster Schritt (Konzept 5.2): Angebot schreiben › nachfassen › Einsatz planen › Rechnung
 * stellen › Zahlung prüfen. Ohne Abrechnungsdaten (fehlendes Recht) nur die Schritte der Arbeit. null = nichts zu tun. */
export function naechsterSchritt(
  auftrag: AuftragDetail,
  abrechnung: AuftragAbrechnung | undefined,
  heute: Date = new Date(),
): NaechsterSchritt | null {
  if (auftrag.status === "storniert") return null;
  const einsaetze = auftrag.einsaetze ?? [];
  const offen = einsaetze.filter(istOffenerEinsatz);
  const angebote = abrechnung?.belege.filter((b) => b.art === "angebot") ?? [];
  const angebot = abrechnung?.angebot_id ? angebote.find((b) => b.id === abrechnung.angebot_id) : undefined;

  if (abrechnung && auftrag.status === "angebot") {
    if (!angebot) {
      return { titel: "Angebot schreiben", text: "Für diesen Auftrag gibt es noch kein Angebot.", aktion: { art: "angebot_anlegen" }, aktionLabel: "Angebot anlegen" };
    }
    if (angebot.status === "entwurf") {
      return { titel: `Angebot ${angebot.nummer} fertigstellen und senden`, aktion: { art: "beleg_oeffnen", pfad: `/angebote/${angebot.id}` }, aktionLabel: "Angebot öffnen" };
    }
    if (angebot.status === "versendet") {
      const tage = angebot.versendet_am ? Math.floor((heute.getTime() - new Date(angebot.versendet_am).getTime()) / 86_400_000) : null;
      return {
        titel: `Angebot ${angebot.nummer} nachfassen`,
        text: tage != null ? `Versendet am ${formatDatum(angebot.versendet_am)}, seit ${tage} ${tage === 1 ? "Tag" : "Tagen"} ohne Antwort.` : undefined,
        aktion: { art: "beleg_oeffnen", pfad: `/angebote/${angebot.id}` },
        aktionLabel: "Angebot öffnen",
      };
    }
  }

  if (einsaetze.length === 0) {
    return { titel: "Ersten Einsatz anlegen", text: "Der Auftrag hat noch keinen Einsatz.", aktion: { art: "einsatz_anlegen" }, aktionLabel: "Einsatz anlegen" };
  }

  // Laufende Einsätze sind schon in Arbeit, die braucht niemand mehr einzuplanen.
  const ohneTermin = offen.filter((e) => !e.nur_kurz && !e.naechster_termin_start && !e.laeuft && e.status !== "in_arbeit");
  const termin = auftrag.naechster_termin;
  if (termin && offen.length > 0) {
    const danachFertig = offen.length === 1 && offen[0].id === termin.vorgang_id;
    const posten = Number(abrechnung?.offene_posten_netto ?? 0) + Number(abrechnung?.noch_abzurechnen_netto ?? 0);
    const text = danachFertig
      ? `Danach ist der Auftrag fertig${abrechnung && posten > 0 ? " und kann abgerechnet werden" : ""}.`
      : ohneTermin.length > 0
        ? `${ohneTermin.length} ${ohneTermin.length === 1 ? "Einsatz hat" : "Einsätze haben"} noch keinen Termin.`
        : undefined;
    return {
      titel: `Nächster Schritt: ${termin.einsatz_titel} am ${formatTermin(termin.start_at)}${termin.user_name ? ` mit ${termin.user_name}` : ""}`,
      text,
      aktion: { art: "dispo" },
      aktionLabel: "In Dispo öffnen",
    };
  }
  if (ohneTermin.length > 0) {
    const e = ohneTermin[0];
    return {
      titel: `Einsatz planen: ${e.vorgangsnummer} ${e.titel}`,
      text: ohneTermin.length > 1 ? `Noch ${ohneTermin.length} Einsätze ohne Termin.` : "Der Einsatz hat noch keinen Termin.",
      aktion: { art: "dispo" },
      aktionLabel: "In Dispo öffnen",
    };
  }
  if (offen.length > 0 || !abrechnung) return null;

  const entwurf = abrechnung.belege.find((b) => b.art === "rechnung" && b.status === "entwurf");
  const abrechenbar = Number(abrechnung.offene_posten_netto) > 0 || Number(abrechnung.noch_abzurechnen_netto ?? 0) > 0;
  if (entwurf) {
    return {
      titel: "Rechnung stellen",
      text: `Der Entwurf über ${euroGenau(entwurf.netto)} netto liegt bereit.`,
      aktion: { art: "beleg_oeffnen", pfad: `/rechnungen/${entwurf.id}` },
      aktionLabel: "Entwurf öffnen",
    };
  }
  if (abrechenbar) {
    const betrag = Number(abrechnung.noch_abzurechnen_netto ?? 0) || Number(abrechnung.offene_posten_netto);
    return {
      titel: "Rechnung stellen",
      text: betrag > 0 ? `Alle Einsätze sind fertig, ${euroGenau(betrag)} netto sind noch nicht abgerechnet.` : "Alle Einsätze sind fertig.",
      aktion: { art: "rechnung_erstellen" },
      aktionLabel: "Rechnung erstellen",
    };
  }
  const unbezahlt = abrechnung.belege
    .filter((b) => b.art === "rechnung" && !b.ist_storno && b.status !== "storniert" && Number(b.offen ?? 0) > 0 && b.status !== "entwurf")
    .sort((x, y) => Number(y.ist_ueberfaellig) - Number(x.ist_ueberfaellig));
  if (unbezahlt.length > 0) {
    const r = unbezahlt[0];
    return {
      titel: "Zahlung prüfen",
      text: `${r.nummer}: ${euroGenau(r.offen ?? 0)} ${r.ist_ueberfaellig ? "überfällig" : "offen"}.`,
      aktion: { art: "beleg_oeffnen", pfad: `/rechnungen/${r.id}` },
      aktionLabel: "Rechnung öffnen",
    };
  }
  return null;
}

export type AssistentArt = "rechnung" | "abschlag" | "schluss";

export interface ArtVerfuegbarkeit {
  art: AssistentArt;
  moeglich: boolean;
  grund?: string;
}

/** Welche Rechnungsart der Assistent anbietet; Gesperrtes bleibt sichtbar und nennt den Grund (Konzept 5.1). */
export function rechnungsArten(a: AuftragAbrechnung): ArtVerfuegbarkeit[] {
  const angenommen = a.angebot_status === "angenommen";
  const rechnungen = a.belege.filter((b) => b.art === "rechnung" && b.status !== "storniert" && !b.ist_storno);
  const vollrechnung = rechnungen.find((b) => b.rechnungsart === "rechnung" || b.rechnungsart === "schluss");
  const hatAbschlag = rechnungen.some((b) => b.rechnungsart === "abschlag");
  const abschlagEntwurf = rechnungen.some((b) => b.rechnungsart === "abschlag" && b.status === "entwurf");
  const alleFertig = a.einsaetze.length > 0 && a.einsaetze.every((e) => e.fertig);
  const mitPosten = a.einsaetze.some((e) => e.posten.length > 0);

  const teil: ArtVerfuegbarkeit = mitPosten || (angenommen && !vollrechnung && !hatAbschlag)
    ? { art: "rechnung", moeglich: true }
    : { art: "rechnung", moeglich: false, grund: "Nichts Abrechenbares erfasst." };
  const abschlag: ArtVerfuegbarkeit = !angenommen
    ? { art: "abschlag", moeglich: false, grund: "Braucht ein angenommenes Angebot." }
    : vollrechnung
      ? { art: "abschlag", moeglich: false, grund: "Es gibt schon eine Schlussrechnung." }
      : { art: "abschlag", moeglich: true };
  const schluss: ArtVerfuegbarkeit = !angenommen
    ? { art: "schluss", moeglich: false, grund: "Braucht ein angenommenes Angebot." }
    : vollrechnung
      ? { art: "schluss", moeglich: false, grund: `${vollrechnung.nummer} ist schon erstellt.` }
      : abschlagEntwurf
        ? { art: "schluss", moeglich: false, grund: "Ein Abschlag ist noch nicht versendet." }
        : !alleFertig
          ? { art: "schluss", moeglich: false, grund: "Möglich, sobald alle Einsätze fertig sind." }
          : { art: "schluss", moeglich: true };
  return [teil, abschlag, schluss];
}

export interface AuswahlSumme {
  einsaetze: number;
  stunden: number;
  lohn: number;
  material: number;
  netto: number;
}

/** Summe der gewählten Einsätze; Zeit ohne Satz wird mit dem eingegebenen Stundensatz bewertet. */
export function auswahlSumme(einsaetze: EinsatzAbrechnung[], gewaehlt: ReadonlySet<string>, stundensatz: number): AuswahlSumme {
  const satz = Number.isFinite(stundensatz) && stundensatz > 0 ? stundensatz : 0;
  let stunden = 0;
  let lohn = 0;
  let material = 0;
  let anzahl = 0;
  for (const e of einsaetze) {
    if (!gewaehlt.has(e.vorgang_id)) continue;
    anzahl += 1;
    const ohneSatz = Number(e.stunden_ohne_satz);
    stunden += e.posten.filter((p) => p.einheit === "Std").reduce((n, p) => n + Number(p.menge), 0);
    lohn += Number(e.lohn_netto) + ohneSatz * satz;
    material += Number(e.material_netto);
  }
  const runden = (x: number) => Math.round(x * 100) / 100;
  return { einsaetze: anzahl, stunden: runden(stunden), lohn: runden(lohn), material: runden(material), netto: runden(lohn + material) };
}

export interface AbrechnungsSchritt {
  text: string;
  erledigt: boolean;
  datum?: string | null;
}

/** "Abrechnung in Schritten": Angebot, Abschläge, Einsätze fertig, Rechnung gesendet und bezahlt. */
export function abrechnungsSchritte(a: AuftragAbrechnung): AbrechnungsSchritt[] {
  const schritte: AbrechnungsSchritt[] = [];
  const angebot = a.belege.find((b) => b.art === "angebot" && b.id === a.angebot_id);
  if (angebot) schritte.push({ text: "Angebot angenommen", erledigt: angebot.status === "angenommen", datum: angebot.erledigt_am });
  const rechnungen = a.belege.filter((b) => b.art === "rechnung" && b.status !== "storniert" && !b.ist_storno);
  for (const r of rechnungen.filter((b) => b.rechnungsart === "abschlag")) {
    schritte.push({ text: `Abschlag ${r.status === "entwurf" ? "(Entwurf)" : r.nummer} bezahlt`, erledigt: r.status === "bezahlt", datum: r.erledigt_am });
  }
  schritte.push({ text: "Alle Einsätze fertig", erledigt: a.einsaetze.length > 0 && a.einsaetze.every((e) => e.fertig) });
  const schluss = rechnungen.find((b) => b.rechnungsart === "schluss" || b.rechnungsart === "rechnung");
  const name = schluss?.rechnungsart === "rechnung" || (!schluss && !angebot) ? "Rechnung" : "Schlussrechnung";
  schritte.push({ text: `${name} gesendet`, erledigt: !!schluss && schluss.status !== "entwurf", datum: schluss?.versendet_am });
  schritte.push({ text: `${name} bezahlt`, erledigt: schluss?.status === "bezahlt", datum: schluss?.erledigt_am });
  return schritte;
}

/** Posten, die über das angenommene Angebot hinausgehen ("Erfasst, aber nicht im Angebot"). */
export function mehraufwand(a: AuftragAbrechnung): { einsatz: EinsatzAbrechnung; posten: EinsatzAbrechnung["posten"][number] }[] {
  if (a.angebot_status !== "angenommen") return [];
  return a.einsaetze.flatMap((einsatz) => einsatz.posten.filter((p) => !p.im_angebot).map((posten) => ({ einsatz, posten })));
}

export const postenSchluessel = (vorgangId: string, p: { quelle: string; lv_position_id?: string | null; material_id?: string | null }) =>
  `${vorgangId}|${p.quelle}|${p.lv_position_id ?? ""}|${p.material_id ?? ""}`;
