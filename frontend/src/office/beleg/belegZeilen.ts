import type { Angebot, AngebotPosition, Rechnung, RechnungPosition } from "../../types";
import { istAbzugsposition } from "../../utils/rechnungsart";
import { steuerKurzlabel } from "../../utils/steuer";

export type BelegArt = "rechnung" | "angebot";

/** Eine Zeile im Beleg-Editor, unabhängig davon, ob sie aus einer Rechnung oder
 * einem Angebot stammt. Die Tabelle kennt nur diese Form. */
export interface BelegZeile {
  id: string;
  typ: "titel" | "position" | "abzug";
  ebene: 1 | 2;
  ordnungszahl: string;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  gesamt: string;
  zwischensumme: string | null;
  ust: string;
  // Übernommene Rechnungspositionen hängen an Zeiterfassung/Material: Menge und
  // Einheit sind dort gesperrt (Backend antwortet 409).
  mengeAenderbar: boolean;
  preisAenderbar: boolean;
  rechnungPosition?: RechnungPosition;
  angebotPosition?: AngebotPosition;
}

function satzLabel(satz: string): string {
  return `${Number(satz).toLocaleString("de-DE")} %`;
}

export function zeilenAusRechnung(rechnung: Rechnung): BelegZeile[] {
  return rechnung.positionen.map((p, i) => {
    const typ: BelegZeile["typ"] = istAbzugsposition(p) ? "abzug" : p.zeilentyp === "titel" ? "titel" : "position";
    return {
      id: p.id,
      typ,
      ebene: p.ebene ?? 1,
      ordnungszahl: p.ordnungszahl ?? String(i + 1),
      beschreibung: p.beschreibung,
      menge: p.menge,
      einheit: p.einheit,
      einzelpreis: p.einzelpreis,
      gesamt: p.gesamt,
      zwischensumme: p.zwischensumme ?? null,
      ust: typ === "position" ? steuerKurzlabel(p) : "",
      mengeAenderbar: typ === "position" && p.quelle === null,
      preisAenderbar: typ === "position",
      rechnungPosition: p,
    };
  });
}

export function zeilenAusAngebot(angebot: Angebot): BelegZeile[] {
  return angebot.positionen.map((p, i) => ({
    id: p.id,
    typ: p.zeilentyp === "titel" ? "titel" : "position",
    ebene: p.ebene ?? 1,
    ordnungszahl: p.ordnungszahl ?? String(i + 1),
    beschreibung: p.beschreibung,
    menge: p.menge,
    einheit: p.einheit,
    einzelpreis: p.einzelpreis,
    gesamt: p.gesamt,
    zwischensumme: p.zwischensumme,
    ust: p.zeilentyp === "titel" ? "" : satzLabel(angebot.mwst_satz),
    mengeAenderbar: p.zeilentyp !== "titel",
    preisAenderbar: p.zeilentyp !== "titel",
    angebotPosition: p,
  }));
}

/** Zeilen unter eingeklappten Titeln ausblenden. Ein Titel verbirgt alles bis
 * zum nächsten Titel gleicher oder höherer Ebene (wie die Zwischensumme). */
export function sichtbareZeilen(zeilen: BelegZeile[], eingeklappt: ReadonlySet<string>): BelegZeile[] {
  const ergebnis: BelegZeile[] = [];
  let verbergenBisEbene: number | null = null;
  for (const z of zeilen) {
    if (verbergenBisEbene !== null) {
      if (z.typ === "titel" && z.ebene <= verbergenBisEbene) verbergenBisEbene = null;
      else if (z.typ !== "abzug") continue;
      else verbergenBisEbene = null;
    }
    ergebnis.push(z);
    if (z.typ === "titel" && eingeklappt.has(z.id)) verbergenBisEbene = z.ebene;
  }
  return ergebnis;
}

export function verschiebe<T>(liste: readonly T[], von: number, nach: number): T[] {
  const kopie = [...liste];
  if (von < 0 || von >= kopie.length || nach < 0 || nach >= kopie.length) return kopie;
  const [element] = kopie.splice(von, 1);
  kopie.splice(nach, 0, element);
  return kopie;
}

/** Deutsche wie technische Schreibweise: "1.190,50", "1190,5", "1190.50", "22".
 * Ein Punkt gilt nur dann als Tausendertrenner, wenn danach genau Dreiergruppen
 * folgen und kein Komma vorkommt ("1.190" = 1190, "1.5" = 1,5). Ergebnis mit
 * Punkt als Dezimaltrenner, höchstens zwei Nachkommastellen, null bei Unsinn. */
export function parseDeZahl(text: string): string | null {
  let t = text.trim().replace(/\s|€/g, "");
  if (t === "") return null;
  if (t.includes(",")) {
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, "");
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const zahl = Number(t);
  if (!Number.isFinite(zahl)) return null;
  return (Math.round(zahl * 100) / 100).toFixed(2);
}

export function formatPreis(wert: string | number): string {
  const zahl = typeof wert === "string" ? Number(wert) : wert;
  if (Number.isNaN(zahl)) return String(wert);
  return zahl.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Menge ohne überflüssige Nullen: "22", "2,5", "0,25". */
export function formatMenge(wert: string | number): string {
  const zahl = typeof wert === "string" ? Number(wert) : wert;
  if (Number.isNaN(zahl)) return String(wert);
  return zahl.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}

export function formatEuroBetrag(wert: string | number): string {
  return `${formatPreis(wert)} €`;
}

/** "Gespeichert 14:02" */
export function speicherZeit(datum: Date): string {
  return datum.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}
