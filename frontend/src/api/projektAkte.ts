// API-Typen und -Funktionen der Projektakte (Etappen A-C): Übersicht, Aufträge, Boards, Dateien, Budget, Team,
// Bautagebuch. Vertrag: spec-projekte.md ("API (Backend)"). Geldbeträge kommen als String mit 2 Nachkommastellen.
import { apiFetch, apiFetchBlob, apiFetchForm } from "./client";
import type { AuftragDokument, AuftragStatus, EinsatzKurz, Projekt, ProjektAufgabe, ProjektSpalte } from "../types";

export type ProjektPhase = "planung" | "umsetzung" | "abnahme" | "abgeschlossen";
export const PROJEKT_PHASEN: { wert: ProjektPhase; label: string }[] = [
  { wert: "planung", label: "Planung" },
  { wert: "umsetzung", label: "Umsetzung" },
  { wert: "abnahme", label: "Abnahme" },
  { wert: "abgeschlossen", label: "Abgeschlossen" },
];

export type EtikettFarbe = "neu" | "geplant" | "arbeit" | "wartet" | "erledigt" | "fehlt";
export interface BoardEtikett {
  id: string;
  name: string;
  farbe: EtikettFarbe;
}

// --- Team -------------------------------------------------------------------------------------------------------
export interface ProjektMitglied {
  id: string | null;
  art: "user" | "partner" | "kontakt";
  user_id?: string | null;
  partner_id?: string | null;
  name: string;
  rolle: string | null;
  ist_projektleitung?: boolean;
  stunden_woche?: number | null;
}

// --- Übersicht --------------------------------------------------------------------------------------------------
export interface BrauchtDichEintrag {
  art: "behinderung" | "etikett" | "meilenstein_ueberfaellig" | "angebot_offen" | "budget_ueberschritten";
  titel: string;
  untertitel: string | null;
  farbe: EtikettFarbe;
  link: string | null;
}

export interface ProjektUebersicht {
  auftraege: { gesamt: number; fertig: number };
  einsaetze: { gesamt: number; erledigt: number };
  budget: { kosten_ist: string; kosten_plan: string; prozent: number | null } | null;
  naechster_meilenstein: { id: string; titel: string; datum: string; tage_bis: number } | null;
  aufgaben: { offen: number; ueberfaellig: number; boards: number };
  meilensteine: { id: string; titel: string; datum: string | null; status: "erreicht" | "laeuft" | "offen" | "ueberfaellig" }[];
  team: ProjektMitglied[];
  braucht_dich: BrauchtDichEintrag[];
}

export interface AktivitaetEintrag {
  art: "kommentar" | "auftrag_verlauf" | "datei" | "karte_erledigt" | "bautagebuch";
  zeit: string;
  autor_name: string | null;
  titel: string;
  text?: string | null;
  auftragsnummer?: string | null;
  link?: string | null;
  /** Nur bei art "kommentar": zum Löschen (eigener Kommentar oder projekte.bearbeiten). */
  id?: string | null;
  autor_id?: string | null;
}

export interface ProjektKommentar {
  id: string;
  text: string;
  autor_id: string;
  created_at: string;
}

// --- Projektliste (Steuerpult) und Reiter "Plan" -----------------------------------------------------------------
export interface BrauchtDichZaehler {
  gesamt: number;
  behinderungen: number;
  etiketten: number;
  meilensteine_ueberfaellig: number;
  angebote_offen: number;
  budget_ueberschritten: number;
}

/** GET /api/projekte/kennzahlen, je Projekt; `budget` nur mit Recht projekte.budget_sehen. */
export interface ProjektListenKennzahlen {
  projekt_id: string;
  naechster_meilenstein: { titel: string; datum: string; ueberfaellig: boolean } | null;
  braucht_dich: BrauchtDichZaehler;
  budget: { kosten_ist: string; kosten_plan: string; auftragswert: string; abgerechnet: string; ueber_plan: boolean } | null;
}

export interface AuslastungZelle {
  montag: string;
  stunden: number;
  /** Soll laut Arbeitszeitmodell abzüglich Abwesenheit; null = kein Arbeitszeitmodell hinterlegt. */
  soll_stunden: number | null;
  abwesend_tage: number;
}

export interface ProjektPlan {
  wochen: { montag: string; kw: number; feiertage: number }[];
  auslastung: { user_id: string; name: string; zellen: AuslastungZelle[] }[];
  nicht_eingeplant: {
    art: "einsatz" | "angebot";
    id: string;
    nummer: string | null;
    titel: string;
    auftrag_id: string | null;
    auftragsnummer: string | null;
    zugewiesener_name: string | null;
  }[];
  hinweise: { art: "ueberplant" | "meilenstein_ueberfaellig" | "meilensteine_ok"; text: string; ok: boolean }[];
}

// --- Aufträge ---------------------------------------------------------------------------------------------------
/** Einsatz im Auftrag, wie ihn GET /api/projekte/{id}/auftraege liefert (Backend-Schema EinsatzKurz). */
export type ProjektEinsatzKurz = EinsatzKurz;

export interface ProjektAuftrag {
  id: string;
  auftragsnummer: string | null;
  titel: string;
  status: AuftragStatus;
  kunde_name?: string | null;
  einsaetze_gesamt?: number;
  einsaetze_erledigt?: number;
  auftragswert: string | null;
  abgerechnet: string | null;
  zeit_minuten: number;
  naechster_termin: { start_at: string; einsatz_titel: string } | null;
  ist_nachtrag: boolean;
  einsaetze: ProjektEinsatzKurz[];
}

export interface ProjektAuftraegeAntwort {
  auftraege: ProjektAuftrag[];
  summen: { zeit_minuten: number; auftragswert: string; abgerechnet: string; einsaetze_gesamt: number; einsaetze_erledigt: number };
}

export interface ZuordenbarerAuftrag {
  id: string;
  auftragsnummer: string | null;
  titel: string;
  status: AuftragStatus;
  kunde_id?: string | null;
  kunde_name?: string | null;
}

// --- Boards -----------------------------------------------------------------------------------------------------
export type BoardVorlage = "gewerke" | "maengel" | "einkauf" | "offene_punkte" | "leer";
export const BOARD_VORLAGEN: { wert: BoardVorlage; label: string; beschreibung: string }[] = [
  { wert: "gewerke", label: "Gewerke", beschreibung: "Offen · Diese Woche · Wartet auf Dritte · Erledigt" },
  { wert: "maengel", label: "Mängel und Abnahme", beschreibung: "Festgestellt · Beauftragt · Behoben · Vom Kunden abgenommen" },
  { wert: "einkauf", label: "Einkauf und Bestellung", beschreibung: "Bedarf · Angefragt · Bestellt · Geliefert" },
  { wert: "offene_punkte", label: "Offene Punkte", beschreibung: "Offen · In Klärung · Entschieden" },
  { wert: "leer", label: "Leer", beschreibung: "Offen · In Arbeit · Erledigt" },
];

export interface KanbanBoardKurz {
  id: string;
  name: string;
  reihenfolge: number;
  etiketten: BoardEtikett[];
  karten_anzahl: number;
}
export interface WhiteboardKurz {
  id: string;
  name: string;
  board_typ: "frei" | "bauplanung" | "prozess";
  updated_at: string;
}
export interface ProjektBoards {
  kanban: KanbanBoardKurz[];
  whiteboards: WhiteboardKurz[];
}

// --- Dateien ----------------------------------------------------------------------------------------------------
export interface ProjektDatei {
  id: string;
  ordner: string;
  dateiname: string;
  mime: string | null;
  groesse: number;
  stand: string | null;
  auftrag_id: string | null;
  auftragsnummer: string | null;
  sichtbar_feld: boolean;
  sichtbar_portal: boolean;
  hochgeladen_von_name: string | null;
  created_at: string;
  aeltere_staende: number;
}
export interface ProjektDateienAntwort {
  ordner: { pfad: string; anzahl: number }[];
  auftraege: { auftrag_id: string; auftragsnummer: string | null; titel: string; anzahl: number }[];
  dateien: ProjektDatei[];
}
export type AuftragDokumentMitNummer = AuftragDokument & { auftragsnummer?: string | null };
export interface ProjektDateiUpload {
  datei: File;
  ordner: string;
  stand?: string;
  auftrag_id?: string | null;
  ersetzt_id?: string;
  sichtbar_feld?: boolean;
  sichtbar_portal?: boolean;
}

// --- Budget -----------------------------------------------------------------------------------------------------
export type BudgetAmpel = "im_plan" | "ueber_plan" | "fertig" | "angebot" | "offen";
export interface ProjektBudget {
  kennzahlen: {
    beauftragt: string;
    nachtrag_offen: string;
    nachtrag_beauftragt: string;
    kosten_plan: string;
    kosten_ist: string;
    abgerechnet: string;
    offen: string;
    ergebnis_prognose: string;
    ergebnis_prozent: number | null;
    plan_prozent: number | null;
  };
  auftraege: {
    auftrag_id: string;
    auftragsnummer: string | null;
    titel: string;
    status: AuftragStatus;
    ist_nachtrag: boolean;
    auftragswert: string | null;
    kosten_plan: string | null;
    kosten_ist: string | null;
    abgerechnet: string | null;
    fortschritt: number;
    ampel: BudgetAmpel;
    ergebnis_prozent?: number | null;
  }[];
  kostenarten: {
    lohn: { betrag: string; stunden: number };
    material: { betrag: string; anzahl: number };
    fremdleistung: { betrag: string };
    sonstiges: { betrag: string };
  };
  verlauf: { datum: string; plan_kumuliert: string; ist_kumuliert: string }[];
  kostensatz_stunde: string | null;
  kostensatz_fehlt: boolean;
}

// --- Bautagebuch ------------------------------------------------------------------------------------------------
export interface BautagebuchWetter {
  temperatur: number | null;
  lage: string | null;
  icon?: string | null;
  quelle: "auto" | "hand";
}
export interface BautagebuchPerson {
  art: "user" | "partner" | "frei";
  user_id?: string | null;
  partner_id?: string | null;
  name: string;
  rolle?: string | null;
  anzahl?: number | null;
  von?: string | null;
  bis?: string | null;
}
export interface BautagebuchLeistung {
  vorgang_id?: string | null;
  vorgangsnummer?: string | null;
  text: string;
  person?: string | null;
  dauer_min?: number | null;
}
export interface BautagebuchFotoRef {
  quelle: "vorgang_event" | "projekt_datei";
  id: string;
  /** Kurzlebig presigned; vorschau_url ist das Thumbnail, falls vorhanden. */
  url?: string | null;
  vorschau_url?: string | null;
}
export interface BautagebuchNachtrag {
  text: string;
  von: string;
  am: string;
}
export interface BautagebuchKurz {
  id: string;
  datum: string;
  nummer: number;
  wetter: BautagebuchWetter | null;
  personen_anzahl: number;
  hat_behinderung: boolean;
  status: "entwurf" | "abgeschlossen";
}
export interface BautagebuchEintrag {
  id: string;
  projekt_id: string;
  datum: string;
  nummer: number;
  wetter: BautagebuchWetter | null;
  beginn: string | null;
  ende: string | null;
  personal: BautagebuchPerson[];
  leistungen: BautagebuchLeistung[];
  anordnungen: string | null;
  foto_refs: BautagebuchFotoRef[];
  status: "entwurf" | "abgeschlossen";
  abgeschlossen_am: string | null;
  unterschrift: { name: string; bild_base64?: string; am: string } | null;
  nachtraege: BautagebuchNachtrag[];
  /** Behinderungen, die an dem Datum offen waren (Tageseintrag zeigt sie alle). */
  behinderungen?: Behinderung[];
  /** Aufträge des Projekts mit der Zahl der Einsätze, an denen an dem Tag etwas passiert ist. */
  auftraege?: { auftrag_id: string; auftragsnummer: string | null; titel: string; einsaetze: number }[];
}
export type BautagebuchUpdate = Partial<
  Pick<BautagebuchEintrag, "wetter" | "beginn" | "ende" | "personal" | "leistungen" | "anordnungen" | "foto_refs">
>;
export interface Behinderung {
  id: string;
  beginn: string;
  ende: string | null;
  ursache: string;
  folgen: string | null;
  angezeigt_an: string | null;
  angezeigt_am: string | null;
  mail_message_id: string | null;
  aufgabe_id: string | null;
}
export type BehinderungSchreiben = Partial<Omit<Behinderung, "id">>;

const basis = (projektId: string) => `/api/projekte/${projektId}`;
const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const projektAkteApi = {
  kennzahlen: () => apiFetch<ProjektListenKennzahlen[]>("/api/projekte/kennzahlen"),
  plan: (projektId: string, f: { von?: string; wochen?: number } = {}) => {
    const q = new URLSearchParams();
    if (f.von) q.set("von", f.von);
    if (f.wochen) q.set("wochen", String(f.wochen));
    return apiFetch<ProjektPlan>(`${basis(projektId)}/plan?${q}`);
  },
  byNummer: (nummer: string) => apiFetch<Projekt>(`/api/projekte/by-nummer/${encodeURIComponent(nummer)}`),
  uebersicht: (projektId: string) => apiFetch<ProjektUebersicht>(`${basis(projektId)}/uebersicht`),
  aktivitaet: (projektId: string, limit = 20) => apiFetch<AktivitaetEintrag[]>(`${basis(projektId)}/aktivitaet?limit=${limit}`),
  kommentarAnlegen: (projektId: string, text: string) =>
    apiFetch<ProjektKommentar>(`${basis(projektId)}/kommentare`, json("POST", { text })),
  kommentarLoeschen: (projektId: string, kid: string) => apiFetch<void>(`${basis(projektId)}/kommentare/${kid}`, { method: "DELETE" }),

  auftraege: (projektId: string) => apiFetch<ProjektAuftraegeAntwort>(`${basis(projektId)}/auftraege`),
  auftraegeZuordnen: (projektId: string, auftragIds: string[]) =>
    apiFetch<unknown>(`${basis(projektId)}/auftraege/zuordnen`, json("POST", { auftrag_ids: auftragIds })),
  zuordenbareAuftraege: (projektId: string) => apiFetch<ZuordenbarerAuftrag[]>(`${basis(projektId)}/auftraege/zuordenbar`),

  boards: (projektId: string) => apiFetch<ProjektBoards>(`${basis(projektId)}/boards`),
  boardAnlegen: (projektId: string, body: { name: string; art?: "kanban"; vorlage?: BoardVorlage }) =>
    apiFetch<KanbanBoardKurz>(`${basis(projektId)}/boards`, json("POST", { art: "kanban", ...body })),
  boardAendern: (projektId: string, boardId: string, body: { name?: string; reihenfolge?: number; etiketten?: BoardEtikett[] }) =>
    apiFetch<KanbanBoardKurz>(`${basis(projektId)}/boards/${boardId}`, json("PATCH", body)),
  boardLoeschen: (projektId: string, boardId: string) => apiFetch<void>(`${basis(projektId)}/boards/${boardId}`, { method: "DELETE" }),
  whiteboardAnlegen: (projektId: string, body: { name: string; board_typ: "frei" | "bauplanung" | "prozess" }) =>
    apiFetch<WhiteboardKurz>(`${basis(projektId)}/boards/whiteboard`, json("POST", body)),
  spalten: (projektId: string, boardId: string) =>
    apiFetch<ProjektSpalte[]>(`${basis(projektId)}/spalten?board_id=${encodeURIComponent(boardId)}`),
  spalteAnlegen: (projektId: string, boardId: string, name: string) =>
    apiFetch<ProjektSpalte>(`${basis(projektId)}/spalten`, json("POST", { name, board_id: boardId })),
  karten: (projektId: string, boardId: string) =>
    apiFetch<ProjektAufgabe[]>(`/api/projekt-aufgaben?projekt_id=${projektId}&board_id=${encodeURIComponent(boardId)}&erledigt=alle`),
  /** Verschieben: Spalte + Rang; die Spalte wird serverseitig neu sortiert. */
  kartenVerschieben: (aufgabeId: string, spalteId: string, position: number) =>
    apiFetch<ProjektAufgabe>(`/api/projekt-aufgaben/${aufgabeId}`, json("PATCH", { spalte_id: spalteId, position })),
  kartenEtiketten: (aufgabeId: string, etiketten: string[]) =>
    apiFetch<ProjektAufgabe>(`/api/projekt-aufgaben/${aufgabeId}`, json("PATCH", { etiketten })),

  dateien: (projektId: string, f: { ordner?: string; nur_aktuell?: boolean; suche?: string; art?: string } = {}) => {
    const q = new URLSearchParams();
    if (f.ordner !== undefined) q.set("ordner", f.ordner);
    if (f.nur_aktuell !== undefined) q.set("nur_aktuell", String(f.nur_aktuell));
    if (f.suche) q.set("suche", f.suche);
    if (f.art) q.set("art", f.art);
    return apiFetch<ProjektDateienAntwort>(`${basis(projektId)}/dateien?${q}`);
  },
  dateienAusAuftraegen: (projektId: string, auftragId?: string) =>
    apiFetch<AuftragDokumentMitNummer[]>(
      `${basis(projektId)}/dateien/aus-auftraegen${auftragId ? `?auftrag_id=${encodeURIComponent(auftragId)}` : ""}`,
    ),
  dateiHochladen: (projektId: string, u: ProjektDateiUpload) => {
    const fd = new FormData();
    fd.append("datei", u.datei, u.datei.name);
    fd.append("ordner", u.ordner);
    if (u.stand) fd.append("stand", u.stand);
    if (u.auftrag_id) fd.append("auftrag_id", u.auftrag_id);
    if (u.ersetzt_id) fd.append("ersetzt_id", u.ersetzt_id);
    if (u.sichtbar_feld !== undefined) fd.append("sichtbar_feld", String(u.sichtbar_feld));
    if (u.sichtbar_portal !== undefined) fd.append("sichtbar_portal", String(u.sichtbar_portal));
    return apiFetchForm<ProjektDatei>(`${basis(projektId)}/dateien`, fd, false, 120000);
  },
  dateiAendern: (
    projektId: string,
    did: string,
    body: Partial<Pick<ProjektDatei, "ordner" | "stand" | "auftrag_id" | "sichtbar_feld" | "sichtbar_portal" | "dateiname">>,
  ) => apiFetch<ProjektDatei>(`${basis(projektId)}/dateien/${did}`, json("PATCH", body)),
  dateiLoeschen: (projektId: string, did: string) => apiFetch<void>(`${basis(projektId)}/dateien/${did}`, { method: "DELETE" }),
  dateiUrl: (projektId: string, did: string) => apiFetch<{ url: string; vorschau_url: string | null }>(`${basis(projektId)}/dateien/${did}/url`),
  dateiStaende: (projektId: string, did: string) => apiFetch<ProjektDatei[]>(`${basis(projektId)}/dateien/${did}/staende`),
  ordnerAnlegen: (projektId: string, pfad: string) => apiFetch<{ pfad: string }>(`${basis(projektId)}/ordner`, json("POST", { pfad })),
  ordnerLoeschen: (projektId: string, pfad: string) =>
    apiFetch<void>(`${basis(projektId)}/ordner?pfad=${encodeURIComponent(pfad)}`, { method: "DELETE" }),

  budget: (projektId: string) => apiFetch<ProjektBudget>(`${basis(projektId)}/budget`),
  /** Plankosten je Auftrag; Recht budget_sehen. */
  auftragKostenPlan: (auftragId: string, kostenPlan: string | null) =>
    apiFetch<unknown>(`/api/auftraege/${auftragId}`, json("PATCH", { kosten_plan: kostenPlan })),

  team: (projektId: string) => apiFetch<ProjektMitglied[]>(`${basis(projektId)}/team`),
  teamHinzufuegen: (projektId: string, body: { user_id?: string; partner_id?: string; rolle?: string }) =>
    apiFetch<ProjektMitglied>(`${basis(projektId)}/team`, json("POST", body)),
  teamRolle: (projektId: string, mid: string, rolle: string) =>
    apiFetch<ProjektMitglied>(`${basis(projektId)}/team/${mid}`, json("PATCH", { rolle })),
  teamEntfernen: (projektId: string, mid: string) => apiFetch<void>(`${basis(projektId)}/team/${mid}`, { method: "DELETE" }),

  bautagebuch: (projektId: string) => apiFetch<BautagebuchKurz[]>(`${basis(projektId)}/bautagebuch`),
  bautagebuchAnlegen: (projektId: string, datum: string) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch`, json("POST", { datum })),
  bautagebuchEintrag: (projektId: string, eid: string) => apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}`),
  bautagebuchAendern: (projektId: string, eid: string, body: BautagebuchUpdate) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}`, json("PATCH", body)),
  bautagebuchVorbefuellen: (projektId: string, eid: string) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}/vorbefuellen`, { method: "POST" }),
  bautagebuchAbschliessen: (projektId: string, eid: string) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}/abschliessen`, { method: "POST" }),
  bautagebuchNachtrag: (projektId: string, eid: string, text: string) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}/nachtrag`, json("POST", { text })),
  bautagebuchUnterschrift: (projektId: string, eid: string, body: { name: string; bild_base64: string }) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/${eid}/unterschrift`, json("POST", body)),
  bautagebuchPdf: (projektId: string, eid: string) => apiFetchBlob(`${basis(projektId)}/bautagebuch/${eid}/pdf`),
  bautagebuchPdfZeitraum: (projektId: string, von: string, bis: string) =>
    apiFetchBlob(`${basis(projektId)}/bautagebuch/pdf?von=${von}&bis=${bis}`),

  /** Feld-App: Foto ins Bautagebuch von heute (multipart, Feld `datei`); legt den Eintrag bei Bedarf an. */
  heuteFoto: (projektId: string, form: FormData) =>
    apiFetchForm<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/heute/foto`, form),
  heuteNotiz: (projektId: string, body: { text: string; art?: "anordnung" | "leistung"; person?: string | null }) =>
    apiFetch<BautagebuchEintrag>(`${basis(projektId)}/bautagebuch/heute/notiz`, json("POST", body)),

  behinderungen: (projektId: string, offen?: boolean) =>
    apiFetch<Behinderung[]>(`${basis(projektId)}/behinderungen${offen !== undefined ? `?offen=${offen}` : ""}`),
  behinderungAnlegen: (projektId: string, body: BehinderungSchreiben) =>
    apiFetch<Behinderung>(`${basis(projektId)}/behinderungen`, json("POST", body)),
  behinderungAendern: (projektId: string, bid: string, body: BehinderungSchreiben) =>
    apiFetch<Behinderung>(`${basis(projektId)}/behinderungen/${bid}`, json("PATCH", body)),
  behinderungLoeschen: (projektId: string, bid: string) => apiFetch<void>(`${basis(projektId)}/behinderungen/${bid}`, { method: "DELETE" }),
};

/** Lädt die Datei über eine kurzlebige presigned URL (Vorschau im neuen Tab bzw. Download). */
export async function projektDateiOeffnen(projektId: string, did: string, vorschau = true): Promise<void> {
  const r = await projektAkteApi.dateiUrl(projektId, did);
  window.open((vorschau && r.vorschau_url) || r.url, "_blank", "noopener");
}
