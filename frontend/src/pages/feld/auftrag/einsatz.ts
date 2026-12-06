import type { AuftragDokument, AuftragDokumentArt, EinsatzKurz, FeedCard, VorgangStatus } from "../../../types";

const ERLEDIGT: VorgangStatus[] = ["abgeschlossen", "abgerechnet", "storniert"];

/** "Einsatz 2 von 4" bzw. "einziger Einsatz"; ohne Positionsangabe (älterer Server) null. */
export function einsatzPositionText(position?: number | null, gesamt?: number | null): string | null {
  if (!gesamt || gesamt < 1) return null;
  if (gesamt === 1) return "einziger Einsatz";
  if (!position || position < 1) return null;
  return `Einsatz ${position} von ${gesamt}`;
}

function uhrzeit(iso: string): string {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
}

/** Überzeile der Feed-Karte: "07:30–15:00 · Einsatz 2 von 4"; ohne Auftragsdaten der bisherige Stand. */
export function feedKartenMeta(card: FeedCard, leistungstypLabel: string): string {
  const einsatz = einsatzPositionText(card.einsatz_position, card.auftrag_einsaetze_gesamt);
  if (!einsatz) return `${card.vorgangsnummer} · ${leistungstypLabel}`;
  const zeit = card.termin_start
    ? card.termin_ende
      ? `${uhrzeit(card.termin_start)}–${uhrzeit(card.termin_ende)}`
      : uhrzeit(card.termin_start)
    : null;
  return [zeit, einsatz].filter(Boolean).join(" · ");
}

/** Unterzeile der Feed-Karte: "A-00051 Titel · Kunde"; beim einzigen Einsatz ohne Titel (wäre doppelt). */
export function feedAuftragZeile(card: FeedCard): string {
  if (!card.auftragsnummer) return card.kunde_name;
  const einzeln = card.auftrag_einsaetze_gesamt === 1;
  const auftrag = einzeln || !card.auftrag_titel ? card.auftragsnummer : `${card.auftragsnummer} ${card.auftrag_titel}`;
  return [auftrag, card.kunde_name].filter(Boolean).join(" · ");
}

/** Der Einsatz, den die Auftragsseite als "Dein Einsatz" zeigt: mir zugewiesen, offen, sichtbar;
 * ein laufender vor dem mit der kleinsten Position. */
export function meinEinsatz(einsaetze: EinsatzKurz[], userId: string | undefined): EinsatzKurz | null {
  if (!userId) return null;
  const meine = einsaetze
    .filter((e) => !e.nur_kurz && e.zugewiesener_user_id === userId && !ERLEDIGT.includes(e.status))
    .sort((a, b) => Number(b.laeuft) - Number(a.laeuft) || a.einsatz_position - b.einsatz_position);
  return meine[0] ?? null;
}

/** Ein-Einsatz-Aufträge werden flach gezeigt: die Auftragsseite leitet auf den Einsatz um. */
export function flacherEinsatz(einsaetze: EinsatzKurz[]): EinsatzKurz | null {
  return einsaetze.length === 1 && !einsaetze[0].nur_kurz ? einsaetze[0] : null;
}

export function alsUhr(sekunden: number): string {
  const s = Math.max(0, Math.floor(sekunden));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${z(Math.floor(s / 3600))}:${z(Math.floor((s % 3600) / 60))}:${z(s % 60)}`;
}

export const DOKUMENT_ART_LABEL: Record<AuftragDokumentArt, string> = {
  angebot: "Angebot",
  rechnung: "Rechnung",
  abschlag: "Abschlagsrechnung",
  formular: "Formular",
  foto: "Foto",
  datei: "Datei",
  mail: "E-Mail",
  telefonat: "Telefonat",
};

/** "Einsatz 1" bzw. "Auftrag" als Herkunft eines Dokuments. */
export function dokumentHerkunft(d: Pick<AuftragDokument, "vorgang_id" | "vorgangsnummer">, einsaetze: EinsatzKurz[]): string {
  if (!d.vorgang_id) return "Auftrag";
  const e = einsaetze.find((x) => x.id === d.vorgang_id);
  return e ? `Einsatz ${e.einsatz_position}` : (d.vorgangsnummer ?? "Einsatz");
}
