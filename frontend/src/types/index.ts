import type { FehlerberichtKontext } from "../bugreport/typen";
import type { PartnerVorOrtKontakt, PortalVorOrtKontakt, PortalVorOrtKontaktEingabe, StandortKurz, VorOrtHauptkontaktKurz, VorOrtKontaktZugeordnet } from "./vorOrt";

export type MandantStatus = "aktiv" | "pausiert" | "gekuendigt";

// Antwort von GET /healthz (unauthentifiziert, fuer Infra-Monitoring UND
// die System-Status-Anzeige im Super-Admin-Bereich). scheduler_letzter_lauf
// ist null, solange der worker-Container noch keinen erfolgreichen
// stuendlichen Tick hatte (frisches Deployment).
export interface SystemHealth {
  status: string;
  scheduler_letzter_lauf: string | null;
}

// Antwort von GET /api/admin/system/resources -- super_admin-only, siehe
// app/services/system_resources_service.py. "verlauf" ist ein In-Memory-
// Ringpuffer (verliert Werte bei Backend-Neustart), fuer die Sparkline im
// Super-Admin-Dashboard.
export interface SystemResourceSample {
  timestamp: string;
  cpu_percent: number;
  ram_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  disk_percent: number;
  disk_used_gb: number;
  disk_total_gb: number;
}

export interface SystemResources {
  aktuell: SystemResourceSample;
  verlauf: SystemResourceSample[];
}

// Antwort von GET /api/admin/version -- rein informativ (aktuell
// deployter Commit vs. neuester Commit auf GitHub). Zeigt bewusst keinen
// Update-Button: das Backend fuehrt kein Update selbst aus, siehe
// app/services/version_service.py.
export interface VersionInfo {
  deployed_commit: string;
  branch: string;
  latest_commit_sha: string | null;
  latest_commit_message: string | null;
  latest_commit_date: string | null;
  latest_commit_url: string | null;
  update_available: boolean | null;
  fehler: string | null;
}

// Muss mit DSGVO_DOKUMENT_TYPEN in backend/app/models/dsgvo_dokument.py
// uebereinstimmen.
export type DsgvoDokumentTyp =
  | "avv_vorlage"
  | "datenschutzerklaerung"
  | "impressum"
  | "loeschkonzept"
  | "tom_dokument"
  | "meldeprozess"
  | "verzeichnis_verarbeitungstaetigkeiten";

export interface DsgvoDokument {
  id: string;
  typ: DsgvoDokumentTyp;
  dateiname: string;
  content_type: string;
  groesse_bytes: number;
  hochgeladen_von: string;
  created_at: string;
  updated_at: string;
}

// "custom" ersetzt die vormals fest verdrahteten disponent/techniker/
// controller/mitarbeiter -- ein mandant_admin definiert beliebig viele
// eigene Account-Typen (siehe AccountTyp weiter unten) mit je eigener
// Rechte-Matrix statt einer festen Rollen-Liste.
export type Role =
  | "super_admin"
  | "mandant_admin"
  | "custom"
  | "loesch_ansicht"
  | "loesch_operativ";

// Muss mit MANDANT_MODULE in backend/app/models/mandant.py uebereinstimmen.
// "vorgaenge" (Vorgang + Chat/Foto/Status/Unterschrift + Zeit start/stopp,
// Kunde per Dropdown waehlen oder inline anlegen) ist bewusst NICHT Teil
// dieser Liste -- das ist der nicht abschaltbare Boden.
export type MandantModul =
  | "kundenverwaltung"
  | "dispo"
  | "material"
  | "pruefzyklen"
  | "abrechnung"
  | "kundenportal"
  | "dauerauftrag"
  | "zeiterfassung"
  | "statistik"
  | "fahrzeuge"
  | "highlights"
  | "karten"
  | "ki_zugriff"
  | "nachunternehmer"
  | "postfach";

export interface Mandant {
  id: string;
  name: string;
  slug: string;
  branche: string | null;
  status: MandantStatus;
  branding: Record<string, unknown>;
  deaktivierte_module: MandantModul[];
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  mandant_id: string | null;
  email: string;
  role: Role;
  account_typ_id: string | null;
  account_typ_name: string | null;
  nur_zugewiesene_kunden: boolean;
  name: string;
  avatar_url: string | null;
  aktiv: boolean;
  mfa_aktiv: boolean;
  created_at: string;
  updated_at: string;
}

export type UserAuswahl = Pick<
  User,
  "id" | "name" | "avatar_url" | "role" | "account_typ_id" | "account_typ_name" | "nur_zugewiesene_kunden" | "aktiv"
>;

// Nur "mandant_admin"/"custom" -- fuer super_admin und die Papierkorb-Rollen
// gibt es keinen Einladungsweg (siehe app/schemas/einladung.py), die bleiben
// bei direkter Anlage mit Passwort.
export type EinladungRolle = "mandant_admin" | "custom";
export type EinladungStatus = "offen" | "angenommen" | "widerrufen";

export interface Einladung {
  id: string;
  email: string;
  art: "mitarbeiter" | "kunde" | "partner";
  rolle: EinladungRolle | null;
  account_typ_id: string | null;
  kunde_id: string | null;
  partner_id: string | null;
  status: EinladungStatus;
  abgelaufen: boolean;
  created_at: string;
  angenommen_am: string | null;
  // Immer gesetzt bei status "offen" (siehe schemas/einladung.py) --
  // erlaubt "Link kopieren" unabhaengig davon, ob die Einladungsmail
  // tatsaechlich verschickt wurde.
  registrierungslink: string | null;
}

// Muss mit ENTITY_REGISTRY in backend/app/services/papierkorb_service.py
// uebereinstimmen.
export type PapierkorbEntityTyp =
  | "kunde"
  | "anlage"
  | "vertrag"
  | "vorgang"
  | "standort"
  | "termin"
  | "pruefzyklus"
  | "pruefmittel"
  | "lieferant"
  | "material"
  | "material_bedarf"
  | "bestellung"
  | "dauerauftrag"
  | "dauerauftrag_ziel"
  | "mangel"
  | "angebot"
  | "rechnung"
  | "inventurzyklus"
  | "fahrzeug_zuweisung"
  | "tag"
  | "vorgang_anfrage"
  | "vor_ort_kontakt";

export interface PapierkorbEintrag {
  entity_typ: PapierkorbEntityTyp;
  id: string;
  titel: string | null;
  geloescht_am: string;
  geloescht_von: string | null;
  geloescht_von_name: string | null;
}

export interface AuditLogEntry {
  id: number;
  mandant_id: string | null;
  actor_user_id: string | null;
  aktion: string;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface BottomNavPraeferenz {
  links: string[] | null;
  rotunde: string[] | null;
}

export interface OfficeNavPraeferenz {
  items: string[] | null;
}

// Frei konfigurierbare Menue-Kategorien fuer die Office-Seitenleiste (siehe
// config/navSeiten.ts: NAV_KATEGORIE_REIHENFOLGE ist der Fallback, wenn
// kategorien hier leer ist -- der Mandant hat dann noch nie etwas
// angepasst).
export interface NavKategorieEintrag {
  name: string;
  reihenfolge: number;
}

export interface NavKategorienRead {
  kategorien: NavKategorieEintrag[];
  // nav_key -> Kategorie-Name
  zuordnungen: Record<string, string>;
}

export interface CurrentUser {
  id: string;
  mandant_id: string | null;
  mandant_name: string | null;
  role: Role;
  account_typ_id: string | null;
  account_typ_name: string | null;
  nur_zugewiesene_kunden: boolean;
  // Steuert den "Ticket übernehmen"-Button auf der Vorgang-Detailseite
  // (siehe app/services/rechte_service.py:darf_vorgang_selbst_uebernehmen).
  darf_vorgaenge_selbst_uebernehmen: boolean;
  // Steuert die Buchungs-Oberfläche in der Zeiterfassung (siehe
  // app/services/rechte_service.py:darf_zeiten_buchen) -- Auswahl/
  // Aktionsleiste im Zeit-Tab, Seite "Zeiten buchen", fremden Timer beenden.
  darf_zeiten_buchen: boolean;
  // Soll-Zeit, Feiertage, Bundesland pflegen und fremdes Soll/Saldo lesen
  // (app/services/rechte_service.py, Konzept ZEITERFASSUNG.md Abschnitt 12).
  darf_abwesenheiten_verwalten: boolean;
  name: string;
  email: string;
  impersonated_by: string | null;
  mfa_aktiv: boolean;
  // Mandant verlangt MFA (firmendaten.mfa_pflicht) -- dann nicht deaktivierbar.
  mfa_pflicht: boolean;
  // Pflicht ist an, MFA fehlt: das Token erlaubt nur den Einrichtungsweg.
  mfa_einrichtung_erforderlich: boolean;
  deaktivierte_module: MandantModul[];
  // Individualisierte Bottom-Nav (siehe frontend/src/config/navSeiten.ts) --
  // links: feste Zone (genau 2 Seiten), rotunde: wischbare Zone (beliebig
  // viele) -- null = jeweils Standardauswahl verwenden.
  bottom_nav_items: BottomNavPraeferenz | null;
  // Individualisierte Office-Seitenleiste (siehe office/OfficeLayout.tsx) --
  // null = alle sichtbaren Seiten zeigen (Standardverhalten).
  office_nav_items: OfficeNavPraeferenz | null;
  // Bereich -> Liste erlaubter Aktionen fuer diese Session (siehe
  // app/api/routes/auth.py:me) -- role != "custom" bekommt immer alle
  // Bereiche/Aktionen.
  rechte: Partial<Record<RechteBereich, RechteAktion[]>>;
  // Reichweite je Recht (Bereich -> Aktion -> Scope, siehe
  // backend/app/core/rechte_registry.py); noch ohne UI-Auswertung.
  rechte_scopes?: Partial<Record<RechteBereich, Partial<Record<RechteAktion, RechteScope>>>>;
}

export type RechteScope = "eigene" | "team" | "teilbaum" | "bereich" | "mandant";

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

// Mitarbeiter-Login: das Refresh-Token steckt im HttpOnly-Cookie, im Body ist
// es null (nur Altclients in der Uebergangsfrist bekommen es noch).
export interface UserTokenPair {
  access_token: string;
  refresh_token?: string | null;
  token_type: string;
}

// POST /api/auth/login: bei aktiver MFA nur der Zwischen-Token.
export interface LoginResponse {
  access_token: string | null;
  refresh_token: string | null;
  token_type: string;
  mfa_erforderlich: boolean;
  mfa_token: string | null;
}

export interface MfaStatus {
  aktiv: boolean;
  pflicht: boolean;
  einrichtung_erforderlich: boolean;
  wiederherstellungscodes_uebrig: number;
  aktiviert_am: string | null;
}

export interface MfaEinrichtung {
  secret: string;
  otpauth_uri: string;
  qr_svg_data_uri: string;
}

export interface MfaAktiviert extends UserTokenPair {
  wiederherstellungscodes: string[];
}

export interface ImpersonateResponse {
  access_token: string;
  token_type: string;
  mandant_id: string;
  expires_in_minutes: number;
}

// --- Fachlicher Kern (Phase 2) ------------------------------------------

export type KundeTyp = "privat" | "gewerbe" | "oeffentlich" | "hausverwaltung";

// 1 = Erstkontakt, 2 = Eskalation, 3 = Geschaeftsleitung/Notfall.
export type Eskalationsstufe = 1 | 2 | 3;

export interface Ansprechpartner {
  id: string;
  name: string;
  position: string | null;
  telefon: string | null;
  email: string | null;
  operativ: boolean;
  eskalationsstufe: Eskalationsstufe | null;
  notiz: string | null;
}

export interface Adresse {
  strasse?: string;
  plz?: string;
  ort?: string;
}

export interface Kunde {
  id: string;
  kundennummer: string;
  name: string;
  typ: KundeTyp | null;
  ansprechpartner: Ansprechpartner[];
  adresse: Adresse | null;
  notiz: string | null;
  ust_idnr: string | null;
  // Ablauf der Bescheinigung USt 1 TG (§ 13b Abs. 2 Nr. 4 UStG), ISO-Datum.
  ust_13b_nachweis_bis?: string | null;
  // Routing-Kennung öffentlicher Auftraggeber (BT-10 der XRechnung).
  leitweg_id?: string | null;
  // Profil der E-Rechnung; null = Automatik (mit Leitweg-ID XRechnung, sonst ZUGFeRD).
  e_rechnung_format?: "zugferd" | "xrechnung" | null;
  // DATEV-Personenkonto; wird beim ersten Export automatisch vergeben.
  debitorenkonto?: string | null;
  portal_slug: string;
  logo_object_key: string | null;
  /** Betreuer der Kundenliste, Hauptbetreuer zuerst. */
  betreuung?: KundeBetreuungKurz[];
  /** Hausverwaltung o. Ä., die diesen Kunden (z. B. eine WEG) verwaltet. */
  verwaltet_von_kunde_id?: string | null;
  verwaltet_von?: KundeRefKurz | null;
  created_at: string;
  updated_at: string;
}

export interface KundeRefKurz {
  id: string;
  name: string;
}

/** Empfänger von Auftrag/Projekt; `verwaltet_von_name` für "c/o <Verwalter>". */
export interface RechnungAnKurz extends KundeRefKurz {
  verwaltet_von_name?: string | null;
}

export interface KundeBetreuungKurz {
  user_id: string;
  name: string;
  hauptbetreuer: boolean;
}

export interface Betreuer {
  user_id: string;
  name: string;
  avatar_url: string | null;
  hauptbetreuer: boolean;
  aktiv: boolean;
  nur_betreute_kunden: boolean;
  account_typ_name: string | null;
}

/** Zeile aus GET /api/kunden/betreuer-auswahl (Recht kunden.bearbeiten). */
export interface BetreuerKandidat {
  user_id: string;
  name: string;
  avatar_url: string | null;
  aktiv: boolean;
  nur_betreute_kunden: boolean;
  account_typ_name: string | null;
  anzahl_kunden: number;
}

export type KundeBetreuungSammelAktion = "hinzufuegen" | "entfernen" | "hauptbetreuer";

export interface KundeBetreuungSammelBody {
  kunde_ids: string[];
  aktion: KundeBetreuungSammelAktion;
  user_id: string;
  auch_hauptbetreuer?: boolean;
}

export type AnlagenObjekttyp = "kundenanlage" | "fahrzeug" | "lager" | "baustelle";

export interface Anlage {
  id: string;
  kunde_id: string | null;
  standort_id: string | null;
  objekttyp: AnlagenObjekttyp;
  bezeichnung: string;
  adresse: Adresse;
  anlagentyp: string | null;
  qr_code: string | null;
  hersteller: string | null;
  modell: string | null;
  seriennummer: string | null;
  anschaffungsdatum: string | null;
  notiz: string | null;
  stammdaten: Record<string, unknown>;
  geo_lat: number | null;
  geo_lng: number | null;
  aktiv: boolean;
  erstellt_von_kundenportal_zugang_id: string | null;
  /** Vorgang, in dem die Anlage angelegt wurde (null bei Anlage am Kunden). */
  erstellt_in_vorgang_id?: string | null;
  created_at: string;
  updated_at: string;
}

/** Anlage eines Vorgangs (GET /api/vorgaenge/{id}/anlagen): Haupt-Anlage zuerst. */
export interface VorgangAnlage extends Anlage {
  ist_haupt: boolean;
  erstellt_in_vorgang: boolean;
}

/** Body für POST /api/vorgaenge/{id}/anlagen/neu; `id` ist die Client-ID (idempotent, auch für die Outbox). */
export interface VorgangAnlageNeu {
  id?: string;
  bezeichnung: string;
  anlagentyp?: string | null;
  hersteller?: string | null;
  modell?: string | null;
  seriennummer?: string | null;
  anschaffungsdatum?: string | null;
  notiz?: string | null;
  stammdaten?: Record<string, unknown>;
  qr_code?: string | null;
  standort_id?: string | null;
  standort_am_vorgang_setzen?: boolean;
}

/** Body für PATCH /api/vorgaenge/{id}/anlagen/{anlageId}: wie Neu, ohne id/Standort. */
export type VorgangAnlageAenderung = Partial<
  Omit<VorgangAnlageNeu, "id" | "standort_id" | "standort_am_vorgang_setzen">
>;

export interface AuftragAnlage extends Anlage {
  vorgaenge: { id: string; vorgangsnummer: string; titel: string }[];
}

export type AnlagenFeldTyp = "text" | "zahl" | "datum";

export interface AnlagenFeldDefinition {
  id: string;
  anlagentyp: string;
  feld_name: string;
  feld_typ: AnlagenFeldTyp;
  reihenfolge: number;
  created_at: string;
  updated_at: string;
}

export interface Standort {
  id: string;
  kunde_id: string;
  bezeichnung: string;
  adresse: Adresse;
  aktiv: boolean;
  geo_lat: number | null;
  geo_lng: number | null;
  erstellt_von_kundenportal_zugang_id: string | null;
  created_at: string;
  updated_at: string;
}

// Whitelist des Kundenportals (siehe StandortPortalRead im Backend).
export interface PortalStandort {
  id: string;
  bezeichnung: string;
  adresse: Adresse;
  aktiv: boolean;
  created_at: string;
}

export type VorgangStatus =
  | "neu"
  | "geplant"
  | "in_arbeit"
  | "wartet_kunde"
  | "abgeschlossen"
  | "abgerechnet"
  | "storniert";

export type VorgangAbrechnungsart =
  | "pauschale"
  | "aufwand"
  | "festpreis"
  | "wartungsvertrag"
  | "gewaehrleistung";

export type Leistungstyp = "installation" | "pruefung" | "wartung" | "stoerung" | "beratung" | "planung";

export interface TechnikerOffeneVorgaenge {
  techniker_id: string;
  techniker_name: string;
  anzahl_offen: number;
}

export interface VorgangKennzahlen {
  offene_vorgaenge_gesamt: number;
  // Offene Aufträge (Angebot/Offen/In Arbeit); fehlt bei älteren Servern.
  offene_auftraege_gesamt?: number;
  offene_vorgaenge_je_techniker: TechnikerOffeneVorgaenge[];
  durchschnittliche_durchlaufzeit_tage: number | null;
  abgeschlossene_vorgaenge_zeitraum: number;
}

export interface Vorgang {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  vorgangsnummer: string;
  kunde_id: string;
  anlage_id: string | null;
  standort_id: string | null;
  vertrag_id: string | null;
  parent_vorgang_id: string | null;
  projekt_id: string | null;
  auftrag_id: string | null;
  dauerauftrag_id: string | null;
  titel: string;
  beschreibung: string | null;
  abrechnungsart: VorgangAbrechnungsart;
  leistungstyp: Leistungstyp;
  status: VorgangStatus;
  prioritaet: number;
  faelligkeit_am: string | null;
  adresse: Adresse | null;
  zugewiesener_user_id: string | null;
  // Vom Backend server-seitig aufgeloest (siehe VorgangRead.zugewiesener_name).
  zugewiesener_name: string | null;
  last_activity_at: string;
  abgeschlossen_am: string | null;
  erstellt_von_kundenportal_zugang_id: string | null;
  erstellt_von: string | null;
  wiedervorlage_am: string | null;
  partner_id: string | null;
  partner_freigabe_status: PartnerFreigabeStatus | null;
  partner_ablehnung_grund: string | null;
  partner_honorar_netto: string | null;
  created_at: string;
  updated_at: string;
  // Transient vom Backend (Kette Projekt > Auftrag > Vorgang). Bei eigenstaendig
  // gefuehrten Vorgaengen liefert der Server ohne Recht projekt_id/auftrag_id/
  // Namen als null -- alle Felder defensiv lesen (aeltere Server-Staende).
  projekt_name?: string | null;
  auftrag_titel?: string | null;
  // Auftrag als zentrale Einheit: "Einsatz 2 von 4 · A-00051".
  auftragsnummer?: string | null;
  einsatz_position?: number;
  auftrag_einsaetze_gesamt?: number;
  verknuepfung_eigenstaendig?: boolean;
  verknuepfung_eigenstaendig_am?: string | null;
  verknuepfung_eigenstaendig_von_name?: string | null;
  darf_eigenstaendig_setzen?: boolean;
  // Kontakte vor Ort (Detail-Antwort: vollstaendige Liste inkl. geerbter; Listen/Feed: nur Hauptkontakt).
  einheit?: string | null;
  vor_ort_kontakte?: VorOrtKontaktZugeordnet[];
  auftraggeber_ansprechpartner?: Ansprechpartner | null;
  auftrag_kunden_referenz?: string | null;
  hauptkontakt_vor_ort?: VorOrtHauptkontaktKurz | null;
}

export type VorgangHerkunftArt =
  | "projekt_angelegt"
  | "auftrag_angelegt"
  | "vorgang_angelegt"
  | "folge_vorgang"
  | "zuordnung_geaendert"
  | "eigenstaendig_gesetzt"
  | "eigenstaendig_aufgehoben";

export interface VorgangHerkunftEintrag {
  art: VorgangHerkunftArt;
  text: string;
  ref_typ: "projekt" | "auftrag" | "vorgang" | null;
  ref_id: string | null;
  ref_label: string | null;
  datum: string;
  person_name: string | null;
  zusatz: string | null;
  /** true = der aktuell geoeffnete Vorgang. */
  aktuell: boolean;
}

export interface VorgangVerknuepfung {
  herkunft: VorgangHerkunftEintrag[];
  rueckmeldung: {
    arbeitszeit_sekunden: number;
    arbeitszeit_sekunden_auftrag: number | null;
    positionen_anzahl: number;
    positionen_netto: string | number | null;
    offene_maengel: number;
    status: VorgangStatus;
  };
  geschwister: {
    id: string;
    vorgangsnummer: string;
    titel: string;
    status: VorgangStatus;
    ist_aktuell: boolean;
  }[];
  projekt: { id: string; name: string } | null;
  auftrag: { id: string; titel: string; status: AuftragStatus } | null;
}

// --- Vorgangsanfragen (Kundenportal) ----------------------------------------

export type VorgangAnfrageStatus = "offen" | "angenommen" | "abgelehnt";

export interface VorgangAnfrage {
  id: string;
  kunde_id: string;
  kundenportal_zugang_id: string;
  standort_id: string | null;
  anlage_id: string | null;
  titel: string;
  beschreibung: string | null;
  leistungstyp: Leistungstyp;
  status: VorgangAnfrageStatus;
  ablehnungsgrund: string | null;
  // Vom Portal mitgegeben; Kontakte stehen bis zur Annahme hier, danach als VorOrtKontakt am Vorgang.
  einheit?: string | null;
  kunden_referenz?: string | null;
  vor_ort_kontakte?: PortalVorOrtKontaktEingabe[];
  vorgang_id: string | null;
  bearbeitet_von: string | null;
  bearbeitet_am: string | null;
  created_at: string;
  updated_at: string;
  // Reine Lesefelder, die die Liste per Join mitliefert.
  kunde_name?: string | null;
  standort_bezeichnung?: string | null;
  anlage_bezeichnung?: string | null;
  gestellt_von_name?: string | null;
  gestellt_von_email?: string | null;
  vorgang_nummer?: string | null;
  bearbeitet_von_name?: string | null;
}

export type VorgangEventType =
  | "kommentar"
  | "status_change"
  | "foto"
  | "dokument"
  | "mangel"
  | "angebot"
  | "material"
  | "zeit_start"
  | "zeit_stop"
  | "termin"
  | "rechnung_status"
  | "system"
  | "unterschrift"
  | "eingangsrechnung_status"
  | "formular"
  | "leistung"
  | "telefonat"
  | "anlage_angelegt";

export interface VorgangEvent {
  id: number;
  vorgang_id: string;
  event_type: VorgangEventType;
  author_user_id: string | null;
  is_system: boolean;
  kundensichtbar: boolean;
  partner_sichtbar?: boolean;
  body: string | null;
  payload: Record<string, unknown>;
  ref_entity_type: string | null;
  ref_entity_id: string | null;
  client_uuid: string | null;
  created_at: string;
  foto_url: string | null;
  foto_thumbnail_url: string | null;
  unterschrift_url: string | null;
  dokument_url: string | null;
  dokument_dateiname: string | null;
}

// Kundenportal-Sicht (Backend: VorgangPortalRead/VorgangEventPortalRead) --
// bewusst ohne Honorar-/Partner-/Nutzer-Felder.
export interface PortalVorgang {
  id: string;
  vorgangsnummer: string;
  titel: string;
  beschreibung: string | null;
  leistungstyp: Leistungstyp;
  status: VorgangStatus;
  faelligkeit_am: string | null;
  anlage_id: string | null;
  standort_id: string | null;
  abgeschlossen_am: string | null;
  last_activity_at: string;
  created_at: string;
  updated_at: string;
  vor_ort_kontakte?: PortalVorOrtKontakt[];
}

// Kundenportal-Sicht auf Angebote/Rechnungen/Anlagen/Anfragen (Backend:
// *PortalRead-Schemas) -- bewusst ohne interne Felder (Ersteller, Vorgang-
// Bezug, Mahn-/Zahlungs-Interna, Positions-Herkunft, Anlagen-Notizen).
export interface PortalAngebotPosition {
  id: string;
  position: number;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  gesamt: string;
  zeilentyp?: AngebotZeilentyp;
  ebene?: 1 | 2;
  ordnungszahl?: string | null;
  zwischensumme?: string | null;
}

export interface PortalAngebot {
  id: string;
  angebotsnummer: string;
  status: AngebotStatus;
  mwst_satz: string;
  gueltig_bis: string | null;
  versendet_am: string | null;
  angenommen_am: string | null;
  abgelehnt_am: string | null;
  created_at: string;
  positionen: PortalAngebotPosition[];
  gesamt_netto: string;
  gesamt_brutto: string;
  ist_abgelaufen: boolean;
  widerrufen_am: string | null;
  fassung_sha256: string;
  /** B2C-Ablauf (Button-Loesung, Widerruf) gilt fuer diesen Kunden. */
  verbraucherschutz: boolean;
  widerruf_moeglich: boolean;
  widerruf_frist_bis: string | null;
  widerruf_hinweis: string | null;
  nachweis_referenz: string | null;
}

export interface PortalVerbraucherschutz {
  verbraucherschutz: boolean;
  widerrufsfrist_tage: number;
  belehrung: { version: string; text: string; ist_platzhalter: boolean } | null;
  widerrufsformular_text: string | null;
}

export interface PortalRechnungPosition {
  id: string;
  position: number;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  gesamt: string;
}

/** Freigegebene Projektunterlage (GET /api/kundenportal/projektdateien), aktueller Stand. */
export interface PortalProjektDatei {
  id: string;
  projekt_id: string;
  projektnummer: string;
  projekt_name: string;
  ordner: string;
  dateiname: string;
  mime: string | null;
  groesse: number;
  stand: string | null;
  created_at: string;
}

export interface PortalRechnung {
  id: string;
  rechnungsnummer: string;
  status: RechnungStatus;
  betrag_netto: string;
  mwst_satz: string;
  betrag_brutto: string;
  bezahlter_betrag: string;
  offener_betrag: string;
  ist_ueberfaellig: boolean;
  faellig_am: string | null;
  leistungsdatum: string | null;
  versendet_am: string | null;
  bezahlt_am: string | null;
  ist_storno: boolean;
  created_at: string;
  positionen: PortalRechnungPosition[];
}

export interface PortalAnlage {
  id: string;
  standort_id: string | null;
  bezeichnung: string;
  adresse: Adresse;
  anlagentyp: string | null;
  hersteller: string | null;
  modell: string | null;
  seriennummer: string | null;
  aktiv: boolean;
  created_at: string;
}

export interface PortalVorgangAnfrage {
  id: string;
  standort_id: string | null;
  anlage_id: string | null;
  titel: string;
  beschreibung: string | null;
  leistungstyp: Leistungstyp;
  status: VorgangAnfrageStatus;
  ablehnungsgrund: string | null;
  created_at: string;
  updated_at: string;
}

export interface PortalVorgangEvent {
  id: number;
  vorgang_id: string;
  event_type: VorgangEventType;
  is_system: boolean;
  body: string | null;
  created_at: string;
  foto_url: string | null;
  foto_thumbnail_url: string | null;
  unterschrift_url: string | null;
  dokument_url: string | null;
  dokument_dateiname: string | null;
}

export interface Tag {
  id: string;
  label: string;
  farbe: string | null;
  system_tag: boolean;
  created_at: string;
  updated_at: string;
}

export type TagEntityType = "kunde" | "anlage" | "vorgang" | "material";

export interface TagAssignment {
  tag_id: string;
  entity_type: TagEntityType;
  entity_id: string;
  created_at: string;
}

// --- Social-UX (Phase 3) -------------------------------------------------

export interface FeedCard {
  erstellt_via?: string;
  id: string;
  vorgangsnummer: string;
  titel: string;
  kunde_name: string;
  anlage_kurzadresse: string | null;
  anlage_bezeichnung: string | null;
  standort_bezeichnung: string | null;
  ersteller_name: string | null;
  status: VorgangStatus;
  leistungstyp: Leistungstyp;
  abrechnungsart: VorgangAbrechnungsart;
  prioritaet: number;
  faelligkeit_am: string | null;
  last_activity_at: string;
  letztes_event_vorschau: string | null;
  tags: string[];
  timer_laeuft: boolean;
  dauerauftrag_id: string | null;
  geo_lat: number | null;
  geo_lng: number | null;
  zugewiesener_name: string | null;
  projekt_name?: string | null;
  auftrag_titel?: string | null;
  // Auftrag als zentrale Einheit: Bezug und Termin für "07:30–15:00 · Einsatz 2 von 4" (optional, ältere Server).
  auftrag_id?: string | null;
  auftragsnummer?: string | null;
  einsatz_position?: number;
  auftrag_einsaetze_gesamt?: number;
  termin_start?: string | null;
  termin_ende?: string | null;
  einheit?: string | null;
  hauptkontakt_vor_ort?: VorOrtHauptkontaktKurz | null;
}

export interface FeedResponse {
  items: FeedCard[];
  next_cursor: string | null;
}

export interface StoryItem {
  titel: string;
  subtitel: string | null;
  ampel: "gruen" | "gelb" | "rot" | null;
  ziel_typ: "vorgang" | "anlage" | "pruefmittel";
  ziel_id: string;
}

export interface StoriesResponse {
  heute: StoryItem[];
  fristen: StoryItem[];
  wartet_kunde: StoryItem[];
}

export type SearchKategorie =
  | "kunde"
  | "anlage"
  | "vorgang"
  | "rechnung"
  | "angebot"
  | "auftrag"
  | "projekt"
  | "telefonat"
  | "vor_ort_kontakt"
  | "tag";

export interface SearchHit {
  kategorie: SearchKategorie;
  id: string;
  // Nur bei Kontakten vor Ort: der Kunde, an dem sie hängen (Ziel der Navigation).
  kunde_id?: string | null;
  titel: string;
  subtitel: string | null;
  nummer?: string | null;
  status?: string | null;
  // Bei Einsätzen (Kategorie "vorgang"): Auftrag, in dem der Einsatz liegt (fehlt ohne Recht bei eigenständigen Einsätzen).
  auftrag_id?: string | null;
  auftragsnummer?: string | null;
  kunde_name?: string | null;
  // Decimal kommt als String
  betrag?: string | number | null;
  datum?: string | null;
  zusatz?: string | null;
}

export interface SearchResponse {
  treffer: SearchHit[];
  // Je Kategorie gedeckelt bei 100; Kategorien ohne Recht fehlen komplett.
  anzahl?: Partial<Record<SearchKategorie, number>>;
}

export type NotificationTyp = "mention" | "frist" | "zuweisung" | "angebot" | "anfrage" | "eingangsrechnung" | "partner_kommentar" | "zeitplan_antrag";

export interface NotificationEntry {
  id: number;
  typ: NotificationTyp;
  titel: string;
  ref_entity_type: string | null;
  ref_entity_id: string | null;
  gelesen_am: string | null;
  created_at: string;
}

export interface KundeProfil extends Kunde {
  anlagen: Anlage[];
  vorgaenge: Vorgang[];
  tags: Tag[];
  techniker: User[];
  betreuung: Betreuer[];
}

// --- Gespeicherte Filter-Vorlagen -----------------------------------------

export type GespeicherterFilterEntitaet =
  | "vorgaenge"
  | "anlagen"
  | "kunden"
  | "standorte"
  | "rechnungen"
  | "aufgaben";

export interface GespeicherterFilter {
  id: string;
  entitaet: GespeicherterFilterEntitaet;
  name: string;
  /** Altformat: flaches Record<string,string>; neu: `{ v: 2, bedingungen: FilterBedingung[] }` (components/filter). */
  filter_json: Record<string, unknown>;
  ist_standard: boolean;
  created_at: string;
  updated_at: string;
}

export interface AnlageProfil extends Anlage {
  kunde: Kunde | null;
  vorgaenge: Vorgang[];
  tags: Tag[];
  vorgaenge_nach_status: Record<string, number>;
  zeiterfassung_stunden_gesamt: string;
}

export interface StandortProfil extends Standort {
  kunde: Kunde | null;
  anlagen: Anlage[];
  vorgaenge: Vorgang[];
  vorgaenge_nach_status: Record<string, number>;
}

// --- Dauerauftraege (wiederkehrende Auftraege) ---------------------------

export type DauerauftragModus = "rollierend" | "fest";

export interface DauerauftragZiel {
  id: string;
  anlage_id: string | null;
  naechste_faelligkeit_am: string;
  offener_vorgang_id: string | null;
}

export interface Dauerauftrag {
  id: string;
  kunde_id: string;
  titel: string;
  beschreibung: string | null;
  abrechnungsart: VorgangAbrechnungsart;
  leistungstyp: Leistungstyp;
  intervall_tage: number;
  modus: DauerauftragModus;
  toleranz_frueh_tage: number | null;
  toleranz_spaet_tage: number | null;
  aktiv: boolean;
  created_at: string;
  updated_at: string;
  ziele: DauerauftragZiel[];
  anzahl_ziele: number;
  naechste_faelligkeit_am: string | null;
}

export interface DauerauftragMitVerlauf extends Dauerauftrag {
  vorgaenge: Vorgang[];
}

// --- Feld-Tauglichkeit (Phase 4) -----------------------------------------

// Muss mit ZEITERFASSUNG_KATEGORIEN in backend/app/models/zeiterfassung.py
// uebereinstimmen.
export type ZeiterfassungKategorie =
  | "auftrag"
  | "verwaltung"
  | "fahrzeit"
  | "schulung"
  | "pause"
  | "urlaub"
  | "krankheit"
  | "freizeitausgleich"
  | "sonstiges";

// Muss mit ZeiterfassungBuchungsstatus in backend/app/schemas/zeiterfassung.py
// uebereinstimmen (docs/konzepte/ZEITERFASSUNG.md, Abschnitt 6.1).
export type ZeiterfassungBuchungsstatus = "vermerkt" | "vorgemerkt" | "gebucht" | "abgerechnet";

export interface Zeiterfassung {
  id: string;
  vorgang_id: string | null;
  // Transient, vom Backend aufgeloest -- siehe _mit_vorgang_kontext in
  // backend/app/api/routes/zeiterfassung.py.
  vorgangsnummer: string | null;
  vorgang_kunde_id: string | null;
  vorgang_auftrag_id: string | null;
  vorgang_projekt_id: string | null;
  techniker_id: string;
  start_at: string;
  ende_at: string | null;
  taetigkeit: string | null;
  abrechenbar: boolean;
  kategorie: ZeiterfassungKategorie;
  lv_position_id: string | null;
  buchungsstatus: ZeiterfassungBuchungsstatus;
  vorgemerkt_von: string | null;
  vorgemerkt_am: string | null;
  gebucht_von: string | null;
  gebucht_am: string | null;
  // Fahrten mit km (Stufe 3, docs/konzepte/ZEITERFASSUNG.md Abschnitt 11) --
  // km/fahrzeug_id sind nur bei kategorie="fahrzeit" gesetzt, quelle wird
  // ausschliesslich vom Server vergeben.
  km: string | null;
  fahrzeug_id: string | null;
  quelle: "timer" | "manuell";
  // Gesetzt bei automatisch aus einem Abwesenheitsantrag erzeugten Eintraegen.
  abwesenheit_id?: string | null;
  // km-Anteil getrennt von den Stunden abgerechnet (Migration 0097) -- die
  // Stunden zeigt buchungsstatus "abgerechnet".
  km_abgerechnet_rechnung_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ZeiterfassungStatistik {
  wochenstunden: string;
  monatsstunden: string;
  jahresstunden: string;
}

export interface ZeiterfassungStatusSumme {
  arbeitszeit_stunden: string;
  fahrzeit_stunden: string;
  km: string;
}

// "Zeit"-Block im Auftrag-/Projekt-Panel (Stufe 4, docs/konzepte/
// ZEITERFASSUNG.md Abschnitt 7.4).
export interface ZeiterfassungSummenNachStatus {
  vermerkt: ZeiterfassungStatusSumme;
  vorgemerkt: ZeiterfassungStatusSumme;
  gebucht: ZeiterfassungStatusSumme;
  abgerechnet: ZeiterfassungStatusSumme;
}

export interface ZeiterfassungAenderung {
  id: string;
  aktion: string;
  feld: string | null;
  alter_wert: unknown;
  neuer_wert: unknown;
  grund: string | null;
  geaendert_von: string | null;
  geaendert_am: string;
}

// --- Steuerung (Phase 5) --------------------------------------------------

export type TerminStatus = "geplant" | "bestaetigt" | "abgeschlossen" | "abgesagt";

export interface Termin {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  vorgang_id: string;
  techniker_id: string;
  erstellt_von: string;
  titel: string;
  start_at: string;
  ende_at: string;
  status: TerminStatus;
  notiz: string | null;
  fahrzeit_minuten: number | null;
  pause_minuten: number | null;
  created_at: string;
  updated_at: string;
  // Nur in Liste/Detail befüllt (Dispo-Blöcke "A-00051 · Titel"); null bei eigenständigen Einsätzen ohne Recht.
  auftrag_id?: string | null;
  auftragsnummer?: string | null;
}

export interface TerminWarnung {
  typ: "ueberschneidung" | "fahrzeit";
  meldung: string;
  anderer_termin_id: string;
}

export interface TerminCreateResult {
  termin: Termin;
  warnungen: TerminWarnung[];
}

export type PruefzyklusEinheit = "tag" | "woche" | "monat" | "stunde";

export interface Pruefzyklus {
  id: string;
  anlage_id: string;
  bezeichnung: string;
  intervall_wert: number;
  intervall_einheit: PruefzyklusEinheit;
  letzte_pruefung_am: string | null;
  naechste_pruefung_am: string;
  aktiv: boolean;
  offener_vorgang_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventurZyklus {
  id: string;
  lager_id: string;
  intervall_tage: number;
  letzte_inventur_am: string | null;
  naechste_inventur_am: string;
  aktiv: boolean;
  created_at: string;
  updated_at: string;
}

export interface FahrzeugZuweisungUebersicht {
  techniker: User;
  fahrzeug: Anlage | null;
}

export type PruefmittelStatus = "aktiv" | "defekt" | "ausser_betrieb";

export interface Pruefmittel {
  id: string;
  bezeichnung: string;
  seriennummer: string | null;
  zugewiesen_an: string | null;
  kalibrierintervall_monate: number;
  letzte_kalibrierung_am: string | null;
  naechste_kalibrierung_am: string;
  status: PruefmittelStatus;
  created_at: string;
  updated_at: string;
}

// --- Geschäftsprozesse (Phase 6) ------------------------------------------

export type MangelSchweregrad = "kritisch" | "hoch" | "mittel" | "niedrig";
export type MangelStatus = "offen" | "in_angebot" | "in_bearbeitung" | "behoben" | "abgelehnt";

export interface Mangel {
  id: string;
  vorgang_id: string;
  anlage_id: string | null;
  beschreibung: string;
  schweregrad: MangelSchweregrad;
  status: MangelStatus;
  gemeldet_von: string;
  angebot_id: string | null;
  reparatur_vorgang_id: string | null;
  behoben_am: string | null;
  created_at: string;
  updated_at: string;
}

export type AngebotStatus = "entwurf" | "versendet" | "angenommen" | "abgelehnt" | "widerrufen";
export type AngebotPositionstyp = "material" | "arbeitszeit";
export type AngebotZeilentyp = "position" | "titel";

export interface AngebotPosition {
  id: string;
  position: number;
  artikelnummer: string | null;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  positionstyp: AngebotPositionstyp;
  gesamt: string;
  // Gliederung: Titel tragen weder Menge noch Preis; Ordnungszahl und
  // Zwischensumme berechnet das Backend.
  zeilentyp: AngebotZeilentyp;
  ebene: 1 | 2;
  lv_position_id: string | null;
  einzelpreis_lohn: string | null;
  einzelpreis_material: string | null;
  ordnungszahl: string | null;
  zwischensumme: string | null;
}

/** Letzter Portal-Nachweis (Annahme/Ablehnung/Widerruf) eines Angebots. */
export interface AngebotNachweis {
  id: string;
  aktion: "annahme" | "ablehnung" | "widerruf";
  zugang_email: string;
  zugang_name: string;
  ip: string;
  user_agent: string;
  fassung_sha256: string;
  b2c_flag: boolean;
  belehrung_version: string | null;
  created_at: string;
}

export interface Angebot {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  kunde_id: string;
  vorgang_id: string | null;
  auftrag_id?: string | null;
  angebotsnummer: string;
  status: AngebotStatus;
  mwst_satz: string;
  gueltig_bis: string | null;
  erstellt_von: string;
  versendet_am: string | null;
  angenommen_am: string | null;
  abgelehnt_am: string | null;
  // Vorgang aus der Annahme (neu angelegt oder der bereits verknuepfte); beim
  // Maengel-Pfad leer, dort haengt der Reparatur-Vorgang an den Maengeln.
  auftrag_vorgang_id: string | null;
  nachgefasst_am: string | null;
  // Nur ueber den Widerrufsbutton im Kundenportal (Verbraucher) gesetzt.
  widerrufen_am?: string | null;
  created_at: string;
  updated_at: string;
  positionen: AngebotPosition[];
  gesamt_netto: string;
  gesamt_brutto: string;
  summe_lohn?: string;
  summe_material?: string;
  // Berechnet im Backend (versendet und gueltig_bis vor dem heutigen Betriebstag).
  ist_abgelaufen: boolean;
  // Abrechnung (nicht stornierte Abschlagsrechnungen, Entwuerfe eingeschlossen).
  abschlaege?: AngebotAbschlag[];
  abgerechnet_netto?: string;
  rest_netto?: string;
  schlussrechnung_id?: string | null;
  // Rechnung ohne Abschlaege (aus dem Angebot erstellt).
  rechnung_id?: string | null;
  fassung_sha256?: string;
  letzter_nachweis?: AngebotNachweis | null;
  kunden_referenz?: string | null;
  leistungsort?: Leistungsort | null;
}

/** Leistungsort auf Rechnung/Angebot (Snapshot); Bezeichnung = Einheit, z. B. "Whg. 3, 2. OG links". */
export interface Leistungsort {
  bezeichnung?: string | null;
  strasse?: string | null;
  plz?: string | null;
  ort?: string | null;
  land?: string | null;
}

export interface AngebotAbschlag {
  rechnung_id: string;
  rechnungsnummer: string;
  status: string;
  netto: string;
}

export type AngebotMwstSatz = "19" | "7" | "0";

export interface AngebotPositionUpdate {
  artikelnummer?: string | null;
  beschreibung?: string;
  menge?: string;
  einheit?: string;
  einzelpreis?: string;
  positionstyp?: AngebotPositionstyp;
  ebene?: 1 | 2;
  // Entweder einzelpreis ODER die Anteile (Summe wird serverseitig gebildet).
  einzelpreis_lohn?: string | null;
  einzelpreis_material?: string | null;
}

export interface AngebotAusLvEintrag {
  lv_position_id: string;
  menge: string;
}

export type RechnungStatus = "entwurf" | "versendet" | "teilweise_bezahlt" | "bezahlt" | "storniert";
export type Rechnungsart = "rechnung" | "abschlag" | "schluss" | "gutschrift";
export type RechnungZahlungsart = "ueberweisung" | "bar" | "karte" | "lastschrift" | "sonstiges";

// Stufe 4 (docs/konzepte/ZEITERFASSUNG.md Abschnitt 8): woher eine Position
// stammt -- steuert beim Entfernen, ob/welche Zeiterfassung-Eintraege
// wieder auf "gebucht" zurueckgesetzt werden. undefined/null bei manuell
// eingetragenen Positionen.
export type RechnungPositionQuelle = "material" | "zeit" | "fahrzeit" | "fahrtkosten" | "leistung";

// Steuerkategorien nach EN 16931 (Steuer je Position, Migration 0104).
export type RechnungSteuerKategorie = "S" | "Z" | "E" | "AE";

// Steuergrund je Position (Migration 0105): Pflicht bei Z (pv_12_3), AE
// (reverse_charge_13b) und E (sonstige_befreiung + Text); Kleinunternehmer
// bekommen kleinunternehmer_19 serverseitig.
export type RechnungSteuerGrund =
  | "pv_12_3"
  | "reverse_charge_13b"
  | "kleinunternehmer_19"
  | "sonstige_befreiung";

// Steuerfelder einer Position wie sie Create/PATCH annehmen.
export interface RechnungSteuerFelder {
  steuer_kategorie: RechnungSteuerKategorie;
  steuer_satz: string;
  steuer_grund: RechnungSteuerGrund | null;
  steuer_grund_text: string | null;
}

export interface RechnungSteuerGruppe {
  kategorie: RechnungSteuerKategorie;
  satz: string;
  netto: string;
  steuer: string;
  hinweis?: string | null;
  hinweise?: string[];
}

export interface RechnungPosition {
  id: string;
  position: number;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  gesamt: string;
  quelle: RechnungPositionQuelle | null;
  vorgang_id: string | null;
  lv_position_id?: string | null;
  material_id?: string | null;
  steuer_kategorie?: RechnungSteuerKategorie;
  steuer_satz?: string;
  steuer_grund?: RechnungSteuerGrund | null;
  steuer_grund_text?: string | null;
  // Abzugsposition einer Schlussrechnung: die angerechnete Abschlagsrechnung.
  abschlag_rechnung_id?: string | null;
  // Gutschriftsposition: die Originalposition, die sie zuruecknimmt.
  bezug_position_id?: string | null;
  // Menge, die bereits durch Gutschriften zurueckgenommen ist.
  bereits_gutgeschrieben?: string;
  // Gliederung (Migration 0136): Titel tragen weder Menge noch Preis; Ordnungszahl
  // und Zwischensumme berechnet das Backend, Abzugszeilen haben die Ordnungszahl "".
  zeilentyp?: RechnungZeilentyp;
  ebene?: 1 | 2;
  ordnungszahl?: string | null;
  zwischensumme?: string | null;
}

export type RechnungZeilentyp = "position" | "titel";

/** Ein Punkt der Prüfliste vor dem Versand (GET /rechnungen/{id}/pruefung). */
export interface BelegPruefpunkt {
  schluessel: "empfaenger" | "positionen" | "leistungsdatum" | "steuer" | "abschlaege" | "e_rechnung" | "leitweg_id";
  titel: string;
  ok: boolean;
  // Nur Pflichtpunkte sperren den Versand.
  pflicht: boolean;
  meldungen: string[];
}

export interface RechnungPruefung {
  // Genau die Versandsperre aus PATCH status=versendet.
  bereit: boolean;
  punkte: BelegPruefpunkt[];
  sonstige: string[];
  e_rechnung_profil: "en16931" | "xrechnung" | null;
}

/** Treffer der Suche beim Tippen im Beleg-Editor (GET /rechnungen/positionssuche). */
export interface PositionsTreffer {
  art: "lv" | "material" | "zuletzt";
  bezeichnung: string;
  einheit: string;
  einzelpreis: string;
  kennung: string | null;
  lv_position_id: string | null;
  material_id: string | null;
  einzelpreis_lohn: string | null;
  einzelpreis_material: string | null;
  ist_stundensatz: boolean;
}

// Offene, noch nicht abgerechnete Stunden eines Vorgangs (Einzelposten-
// Rechnung) -- getrennt nach Stunden mit und ohne hinterlegten SVS.
export interface AbrechenbarerVorgang {
  vorgang_id: string;
  vorgangsnummer: string;
  titel: string;
  stunden_ohne_svs: string;
  stunden_mit_svs: string;
  // Anzahl offener Materialposten des Vorgangs.
  material_offen: number;
}

// Vom Backend bei jedem Aufruf frisch aus Material-Verwendungen und
// Zeiterfassung des verknuepften Vorgangs berechnet -- kein persistiertes
// Objekt, daher keine id.
export interface RechnungPositionVorschlag {
  quelle: RechnungPositionQuelle;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  lv_position_id?: string | null;
  material_id?: string | null;
}

export interface RechnungVorgangRef {
  id: string;
  vorgangsnummer: string;
  titel: string;
}

export interface RechnungZahlung {
  id: string;
  betrag: string;
  datum: string;
  zahlungsart: RechnungZahlungsart | null;
  notiz: string | null;
  storniert_zahlung_id: string | null;
  erstellt_von: string;
  created_at: string;
}

export interface RechnungZahlungCreate {
  betrag: string;
  datum?: string;
  zahlungsart?: RechnungZahlungsart;
  notiz?: string;
}

export interface AngerechneterAbschlag {
  rechnung_id: string;
  rechnungsnummer: string;
  datum: string;
  netto: string;
}

export interface GutschriftKurz {
  rechnung_id: string;
  rechnungsnummer: string;
  // Mit Vorzeichen wie auf dem Gutschriftsbeleg (negativ).
  brutto: string;
}

export interface Rechnung {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  kunde_id: string;
  vorgang_id: string | null;
  auftrag_id?: string | null;
  // Nur in der Liste gesetzt (Spalte Auftrag).
  auftragsnummer?: string | null;
  rechnungsnummer: string;
  betrag_netto: string;
  mwst_satz: string;
  status: RechnungStatus;
  faellig_am: string | null;
  leistungsdatum: string | null;
  ist_storno: boolean;
  storniert_rechnung_id: string | null;
  erstellt_von: string;
  versendet_am: string | null;
  bezahlt_am: string | null;
  mahnstufe: number;
  letzte_mahnung_am: string | null;
  created_at: string;
  updated_at: string;
  positionen: RechnungPosition[];
  vorgaenge: RechnungVorgangRef[];
  betrag_brutto: string;
  betrag_steuer?: string;
  steuergruppen?: RechnungSteuerGruppe[];
  ist_ueberfaellig: boolean;
  tage_ueberfaellig: number;
  zahlungen: RechnungZahlung[];
  bezahlter_betrag: string;
  offener_betrag: string;
  // Nur gesetzt, wenn beim Versand ein ZUGFeRD-Hybrid-PDF archiviert wurde.
  xml_object_key: string | null;
  // Beim Versand festgehalten: Profil der E-Rechnung und die darin enthaltene Leitweg-ID.
  e_rechnung_profil?: "en16931" | "xrechnung" | null;
  leitweg_id?: string | null;
  rechnungsart?: Rechnungsart;
  angebot_id?: string | null;
  // Nur Gutschriften: Ursprungsrechnung und Grund.
  bezug_rechnung_id?: string | null;
  gutschrift_grund?: string | null;
  // Nur Schlussrechnungen.
  angerechnete_abschlaege?: AngerechneterAbschlag[];
  // Am Original: nicht stornierte Gutschriften.
  gutschriften?: GutschriftKurz[];
  // Snapshot aus dem Auftrag; nur im Entwurf änderbar.
  kunden_referenz?: string | null;
  leistungsort?: Leistungsort | null;
}

export interface RechnungAusAngebotCreate {
  angebot_id: string;
  rechnungsart: "rechnung" | "abschlag" | "schluss";
  // Nur bei abschlag, genau eines von beiden.
  abschlag_prozent?: string;
  abschlag_netto?: string;
  faellig_am?: string;
  leistungsdatum?: string;
}

export interface RechnungGutschriftCreate {
  // Genau eines von positionen/alle.
  positionen?: { position_id: string; menge: string }[];
  alle?: boolean;
  grund: string;
}

export interface RechnungListe {
  eintraege: Rechnung[];
  gesamt_anzahl: number;
  summe_netto: string;
  summe_brutto: string;
  summe_offen: string;
}

export interface RechnungenFilter {
  kunde_id?: string;
  vorgang_id?: string;
  status?: RechnungStatus[];
  q?: string;
  von?: string;
  bis?: string;
  faellig_von?: string;
  faellig_bis?: string;
  betrag_von?: string;
  betrag_bis?: string;
  nur_offen?: boolean;
  nur_ueberfaellig?: boolean;
  rechnungsart?: Rechnungsart;
  bezahlt_von?: string;
  sort?: string;
  limit?: number;
  offset?: number;
}

export type EingangsrechnungStatus = "entwurf" | "offen" | "bezahlt" | "storniert";
export type EingangsrechnungKategorie =
  | "wareneinkauf"
  | "betriebskosten"
  | "miete"
  | "personal"
  | "fahrzeug"
  | "versicherung"
  | "sonstiges";

export interface EingangsrechnungPosition {
  id: string;
  position: number;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
  gesamt: string;
}

export interface EingangsrechnungZahlung {
  id: string;
  betrag: string;
  datum: string;
  erstellt_von: string;
  created_at: string;
}

export interface Eingangsrechnung {
  id: string;
  lieferant_id: string | null;
  lieferant_name: string;
  vorgang_id: string | null;
  rechnungsnummer_lieferant: string;
  rechnungsdatum: string;
  eingegangen_am: string;
  faellig_am: string | null;
  betrag_netto: string;
  mwst_satz: string;
  skonto_prozent: string | null;
  skonto_tage: number | null;
  skonto_frist: string | null;
  skonto_betrag: string | null;
  kategorie: EingangsrechnungKategorie | null;
  status: EingangsrechnungStatus;
  bezahlt_am: string | null;
  beleg_object_key: string | null;
  e_rechnung_syntax: "cii" | "ubl" | null;
  hat_xml: boolean;
  xml_sha256: string | null;
  import_hinweis: string | null;
  notiz: string | null;
  erstellt_von: string | null;
  email_absender: string | null;
  email_betreff: string | null;
  created_at: string;
  updated_at: string;
  zahlungen: EingangsrechnungZahlung[];
  bezahlter_betrag: string;
  offener_betrag: string;
  positionen: EingangsrechnungPosition[];
  betrag_brutto: string;
}

export interface EingangsrechnungBelegUrl {
  url: string | null;
}

// --- Ausbau (Phase 7) -----------------------------------------------------

export interface Highlight {
  id: string;
  vorgang_event_id: number;
  titel: string | null;
  erstellt_von: string;
  created_at: string;
  vorgang_id: string;
  vorgangsnummer: string;
  vorgang_titel: string;
  foto_url: string | null;
  foto_thumbnail_url: string | null;
}

export interface MaterialBestand {
  lager_id: string;
  lager_bezeichnung: string;
  menge: string;
}

export interface Material {
  id: string;
  bezeichnung: string;
  einheit: string;
  mindestbestand: string;
  einzelpreis: string | null;
  lieferant_id: string | null;
  artikelnummer: string | null;
  bestell_url: string | null;
  created_at: string;
  updated_at: string;
  bestand_gesamt: string;
  bestaende: MaterialBestand[];
  tag_ids: string[];
}

export interface MaterialVerwendung {
  id: string;
  material_id: string;
  lager_id: string;
  vorgang_id: string;
  menge: string;
  verwendet_von: string;
  created_at: string;
}

export interface MaterialVerwendungMitDetails extends MaterialVerwendung {
  material_bezeichnung: string;
  material_einheit: string;
}

// --- Leistungsverzeichnis (LV) ---------------------------------------------

export type LvKalkulationsmodus = "festpreis" | "berechnet";

export interface LvMaterialPosten {
  bezeichnung: string;
  menge: string;
  einzelpreis: string;
  material_id: string | null;
}

// Kopf-Entitaet: buendelt Positionen und traegt selbst die Kunden-Zuweisung.
export interface Leistungsverzeichnis {
  id: string;
  name: string;
  beschreibung: string | null;
  // Leer = gilt fuer alle Kunden. Ein LV kann keinem, einem oder mehreren
  // Kunden zugewiesen sein.
  kunden_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface LeistungsverzeichnisPosition {
  id: string;
  leistungsverzeichnis_id: string;
  // Gesetzt = Unterpunkt eines Hauptpunkts, eine Ebene tief.
  eltern_position_id: string | null;
  bezeichnung: string;
  einheit: string;
  // Im Modus "berechnet" oder mit Unterpunkten serverseitig ermittelt statt
  // frei editierbar -- siehe app/api/routes/leistungsverzeichnis.py.
  einzelpreis: string;
  ist_stundensatz: boolean;
  notiz: string | null;
  kalkulationsmodus: LvKalkulationsmodus;
  lohn_minuten: number | null;
  lohn_stundensatz: string | null;
  lohn_gemeinkosten_prozent: string;
  material_posten: LvMaterialPosten[];
  material_aufschlag_prozent: string;
  gewinn_wagnis_prozent: string;
  lohn_gesamt: string;
  material_gesamt: string;
  created_at: string;
  updated_at: string;
}

export interface LeistungsverzeichnisVerwendung {
  id: string;
  lv_position_id: string;
  vorgang_id: string;
  menge: string;
  verwendet_von: string;
  created_at: string;
}

export interface LeistungsverzeichnisVerwendungMitDetails extends LeistungsverzeichnisVerwendung {
  lv_bezeichnung: string;
  lv_einheit: string;
  lv_einzelpreis: string;
}

// --- Partner/Nachunternehmer -----------------------------------------------

export interface Partner {
  id: string;
  name: string;
  gewerk: string | null;
  ansprechpartner: Ansprechpartner[];
  telefon: string | null;
  email: string | null;
  adresse: Adresse | null;
  notiz: string | null;
  aktiv: boolean;
  created_at: string;
  updated_at: string;
}

export type PartnerNachweisTyp =
  | "freistellungsbescheinigung"
  | "haftpflichtversicherung"
  | "gewerbeanmeldung"
  | "handwerksrolle"
  | "avv_dsgvo"
  | "sonstiges";

export interface PartnerNachweis {
  id: string;
  partner_id: string;
  typ: PartnerNachweisTyp;
  gueltig_bis: string | null;
  dokument_s3_key: string | null;
  notiz: string | null;
  abgelaufen: boolean;
  created_at: string;
  updated_at: string;
}

export type PartnerFreigabeStatus = "vorgeschlagen" | "angenommen" | "abgelehnt";

export interface VorgangPartnerZuweisungResponse {
  vorgang_id: string;
  partner_id: string | null;
  partner_freigabe_status: PartnerFreigabeStatus | null;
  freistellungsbescheinigung_warnung: boolean;
}

export type MaterialBewegungTyp = "eingang" | "umlagerung" | "verwendung" | "korrektur";

export interface MaterialBewegung {
  id: string;
  material_id: string;
  typ: MaterialBewegungTyp;
  von_lager_id: string | null;
  nach_lager_id: string | null;
  menge: string;
  vorgang_id: string | null;
  erstellt_von: string;
  created_at: string;
}

export interface Lieferant {
  id: string;
  name: string;
  email: string | null;
  telefon: string | null;
  notiz: string | null;
  kreditorenkonto?: string | null;
  created_at: string;
  updated_at: string;
}

export type MaterialBedarfZweck = "bestellung" | "angebot";
export type MaterialBedarfStatus =
  | "offen"
  | "bestellt"
  | "in_angebot"
  | "erhalten"
  | "storniert"
  | "uebertragen";

export interface MaterialBedarf {
  id: string;
  material_id: string;
  vorgang_id: string;
  menge: string;
  notiz: string | null;
  zweck: MaterialBedarfZweck;
  status: MaterialBedarfStatus;
  bestellung_id: string | null;
  angebot_id: string | null;
  erstellt_von: string;
  uebernommen_von_id: string | null;
  created_at: string;
}

export interface MaterialBedarfMitDetails extends MaterialBedarf {
  material_bezeichnung: string;
  material_einheit: string;
  vorgang_titel: string;
  vorgang_vorgangsnummer: string;
  kunde_name: string;
}

export type BestellungStatus = "entwurf" | "bestellt" | "eingegangen";

export interface BestellungPosition {
  id: string;
  material_id: string;
  position: number;
  beschreibung: string;
  menge: string;
  einheit: string;
  einzelpreis: string;
}

export interface Bestellung {
  id: string;
  lieferant_id: string | null;
  bestellnummer: string;
  status: BestellungStatus;
  notiz: string | null;
  /** "YYYY-MM-DD"; wirkt auf Zeitplan-Meilensteine. */
  liefertermin: string | null;
  erstellt_von: string;
  created_at: string;
  updated_at: string;
  positionen: BestellungPosition[];
}

export interface Insights {
  vorgaenge_nach_status: Record<string, number>;
  offene_rechnungssumme: string;
  offene_verbindlichkeiten: string;
  angebote_versendet: number;
  angebote_angenommen: number;
  angebote_annahmequote: number | null;
  techniker_auslastung: { techniker_id: string; name: string; stunden_diese_woche: string }[];
}

// --- Kundenportal (Phase 7) ------------------------------------------------

export interface CurrentKunde {
  zugang_id: string;
  kunde_id: string;
  kunde_name: string;
  name: string;
  email: string;
  // Mandanten-Kontext fuer die Rechtstext-Links im angemeldeten Portal.
  portal_slug: string | null;
  // Kundentyp (z. B. "hausverwaltung"): steuert die Wortwahl (Liegenschaft statt Standort).
  kunde_typ?: string | null;
}

export interface KundenportalZugang {
  id: string;
  kunde_id: string;
  email: string;
  name: string;
  aktiv: boolean;
  created_at: string;
  updated_at: string;
}

export interface KundenportalLinkInfo {
  kunde_name: string;
  mandant_name: string;
  hat_logo: boolean;
}

export interface KundeLogoUrl {
  url: string | null;
}

// --- Account-Typen (frei vom mandant_admin definierbare Rollen) ------------

export type RechteBereich =
  | "vorgaenge"
  | "kunden"
  | "material"
  | "dispo"
  | "abrechnung"
  | "statistik"
  | "mitarbeiterverwaltung"
  | "formulare"
  | "partner"
  | "projekte"
  | "fehlerberichte"
  | "organigramm"
  | "ki_zugriff";
export type RechteAktion =
  | "sehen"
  | "erstellen"
  | "bearbeiten"
  | "loeschen"
  | "exportieren"
  // Nur in einzelnen Bereichen (siehe GET /api/rechte/registry).
  | "freigeben"
  | "rechte_verwalten"
  // Nur im Bereich "projekte": Zeitplan lesen bzw. Änderungen daran beantragen.
  | "zeitplan_sehen"
  | "zeitplan_beantragen"
  // Nur im Bereich "projekte": Budget/Kosten sehen, Bautagebuch abschließen und unterschreiben.
  | "budget_sehen"
  | "bautagebuch_abschliessen";

export interface RechteMatrixEintrag {
  bereich: RechteBereich;
  aktion: RechteAktion;
  erlaubt: boolean;
}

export interface AccountTyp {
  id: string;
  name: string;
  icon: string | null;
  farbe: string | null;
  nur_zugewiesene_kunden: boolean;
  darf_vorgaenge_selbst_uebernehmen: boolean;
  darf_zeiten_buchen: boolean;
  darf_abwesenheiten_verwalten: boolean;
  reihenfolge: number;
  anzahl_nutzer: number;
}

export interface AccountTypCreate {
  name: string;
  icon?: string | null;
  farbe?: string | null;
  nur_zugewiesene_kunden?: boolean;
  darf_vorgaenge_selbst_uebernehmen?: boolean;
  darf_zeiten_buchen?: boolean;
  darf_abwesenheiten_verwalten?: boolean;
}

export interface AccountTypUpdate {
  name?: string;
  icon?: string | null;
  farbe?: string | null;
  nur_zugewiesene_kunden?: boolean;
  darf_vorgaenge_selbst_uebernehmen?: boolean;
  darf_zeiten_buchen?: boolean;
  darf_abwesenheiten_verwalten?: boolean;
  reihenfolge?: number;
}

// --- Mandant-Einstellungen (Nacharbeit) -------------------------------------

export interface MandantFirmendaten {
  adresse?: { strasse?: string; plz?: string; ort?: string; land?: string };
  telefon?: string;
  email?: string;
  website?: string;
  bank_name?: string;
  iban?: string;
  bic?: string;
  handelsregister?: string;
  geschaeftsfuehrung?: string;
  ust_idnr?: string;
  steuernummer?: string;
  // Kleinunternehmer nach §19 UStG: Rechnungs-PDF weist dann keine USt.
  // aus und zeigt statt der Summenzeilen den gesetzlichen Hinweistext.
  ist_kleinunternehmer?: boolean;
  // Je Mahnstufe: automatischer E-Mail-Versand an den Kunden statt nur
  // interner Benachrichtigung. Standard (fehlender Key) ist "aus".
  mahnung_1_automatisch?: boolean;
  mahnung_2_automatisch?: boolean;
  mahnung_3_automatisch?: boolean;
  // ZUGFeRD-Hybrid-PDF beim Rechnungsversand erzeugen, sobald alle
  // EN16931-Pflichtangaben vorhanden sind -- sonst stiller Fallback auf ein
  // normales PDF (siehe e_invoice_service.pruefe_en16931_vollstaendigkeit).
  e_rechnung_aktiv?: boolean;
  // Wann Rechnungen als E-Rechnung versendet werden: nie / nur an gewerbliche Kunden / an alle.
  // Fehlt der Schlüssel, gilt e_rechnung_aktiv (true = alle). e_rechnung_aktiv wird vom Backend
  // aus dem Modus abgeleitet.
  e_rechnung_modus?: "aus" | "b2b" | "alle";
  // Hinweise für Privatkunden auf Rechnungen (Aufbewahrungspflicht, § 35a-Arbeitskosten);
  // fehlt der Schlüssel, sind sie an.
  privatkunden_hinweise?: boolean;
  // Alle Mitarbeiter des Betriebs müssen MFA einrichten (Standard: aus).
  mfa_pflicht?: boolean;
  // Optionale Rechtstext-URLs (http/https): haben auf Login-/Portalseiten
  // Vorrang vor den Platzhalter-Seiten /impressum und /datenschutz.
  impressum_url?: string;
  datenschutz_url?: string;
  // Erlöskonten je Steuerkategorie für den DATEV-Export; Schlüssel
  // "S:19.00" | "S:7.00" | "Z:0.00" | "E:0.00" | "AE:0.00".
  // DATEV-Stammdaten (Header des Buchungsstapels) liegen daneben; ohne
  // berater_nr/mandant_nr blockiert der Export.
  buchhaltung?: {
    erloeskonten?: Record<string, { konto: string; bu: string }>;
    berater_nr?: number;
    mandant_nr?: number;
    wirtschaftsjahr_beginn_monat?: number;
    kontenrahmen?: "SKR03" | "SKR04";
    sachkontenlaenge?: number;
  };
  // Kundenportal-Verbraucherschutz (B2C-Ablauf fuer Privatkunden). Fehlender
  // Key (Bestandsmandant) gilt als "aus".
  portal_verbraucherschutz?: "aus" | "nur_privatkunden";
  widerrufsbelehrung_text?: string;
  widerrufsbelehrung_version?: string;
  // Barrierefreiheitserklaerung (BFSG): Kontakt, Stand (JJJJ-MM-TT), optionale externe URL.
  barrierefreiheit_kontakt_email?: string;
  barrierefreiheit_stand?: string;
  barrierefreiheit_url?: string;
}

export interface MandantEinstellungen {
  scheduler_stunde_utc: number | null;
  effektive_scheduler_stunde_utc: number;
  wiedervorlage_standard_tage: number | null;
  effektive_wiedervorlage_standard_tage: number;
  firmendaten: MandantFirmendaten;
  logo_object_key: string | null;
  // Vorbelegung fuer NEU angelegte Leistungsverzeichnis-Positionen im Modus
  // "berechnet" -- wirkt nicht rueckwirkend auf bereits angelegte Positionen.
  standard_lohn_gemeinkosten_prozent: string;
  standard_gewinn_wagnis_prozent: string;
  // Fahrzeit-Abrechnung (Stufe 4, docs/konzepte/ZEITERFASSUNG.md Abschnitt
  // 5.3/8) -- km_satz_netto=null heisst "aus", auch wenn fahrzeit_abrechnung
  // km/zeit_und_km waehlt.
  km_satz_netto: string | null;
  // Eigener Stundensatz fuer "Fahrzeit"-Vorschlaege; null = Preis 0.
  fahrzeit_satz_netto: string | null;
  fahrzeit_abrechnung: FahrzeitAbrechnung;
  // Frist (Monate nach letztem Einsatz), nach der Kontakte vor Ort anonymisiert werden; 3-60, Standard 12.
  vor_ort_kontakte_anonymisieren_monate?: number;
  // Interner Kostensatz je Stunde fuer das Projektbudget; null = nicht gepflegt.
  kostensatz_stunde?: string | null;
}

export type FahrzeitAbrechnung = "keine" | "zeit" | "km" | "zeit_und_km";

// Oeffentliche Angaben fuer die Platzhalter-Seiten /impressum und
// /datenschutz (GET /api/public/rechtliches). anbieter=null: kein eindeutiger
// Mandant (mehrere Mandanten ohne portal_slug).
export interface RechtlichesAnbieter {
  name: string;
  strasse: string | null;
  plz: string | null;
  ort: string | null;
  land: string | null;
  telefon: string | null;
  email: string | null;
  website: string | null;
  geschaeftsfuehrung: string | null;
  handelsregister: string | null;
  ust_idnr: string | null;
}

export interface Rechtliches {
  impressum_url: string | null;
  datenschutz_url: string | null;
  barrierefreiheit_url?: string | null;
  barrierefreiheit_kontakt_email?: string | null;
  barrierefreiheit_stand?: string | null;
  anbieter: RechtlichesAnbieter | null;
}

export interface MandantLogoUrl {
  url: string | null;
}

// --- Mandant-Integrationen (Nacharbeit) -------------------------------------

export interface MandantIntegration {
  id: string;
  mandant_id: string;
  typ: string;
  config: Record<string, unknown>;
  aktiv: boolean;
  hat_secret: boolean;
  created_at: string;
  updated_at: string;
}

// --- Plattform-Integrationen (globaler Mailversand-Fallback) ---------------

export interface PlattformIntegration {
  id: string;
  typ: string;
  config: Record<string, unknown>;
  aktiv: boolean;
  hat_secret: boolean;
  created_at: string;
  updated_at: string;
}

// --- Dateispeicher (Plattform: lokal/MinIO oder externer S3) ----------------

export type DateispeicherAdressierung = "path" | "virtual";
export type DateispeicherVerschluesselung = "aes256" | "aus";
export type DateispeicherRechnungenSperre = "off" | "governance" | "compliance";

export interface DateispeicherVorlage {
  schluessel: string;
  name: string;
  endpoint_url: string;
  region: string;
  addressing_style: DateispeicherAdressierung;
  verschluesselung: DateispeicherVerschluesselung;
  hinweis: string | null;
}

export interface DateispeicherKonfig {
  vorlage: string;
  endpoint_url: string;
  public_url_base: string;
  region: string;
  bucket: string;
  access_key: string;
  hat_secret: boolean;
  addressing_style: DateispeicherAdressierung;
  verschluesselung: DateispeicherVerschluesselung;
  rechnungen_sperre: DateispeicherRechnungenSperre;
}

export interface DateispeicherKonfigSpeichern {
  vorlage: string;
  endpoint_url: string;
  public_url_base?: string | null;
  region: string;
  bucket: string;
  access_key: string;
  secret?: string | null;
  addressing_style: DateispeicherAdressierung;
  verschluesselung: DateispeicherVerschluesselung;
  rechnungen_sperre: DateispeicherRechnungenSperre;
}

export interface DateispeicherPruefSchritt {
  schluessel: string;
  titel: string;
  ok: boolean;
  warnung: boolean;
  meldung: string | null;
}

export interface DateispeicherPruefung {
  geprueft_am: string;
  ok: boolean;
  schritte: DateispeicherPruefSchritt[];
}

export type DateispeicherUmzugRichtung = "nach_extern" | "nach_lokal" | "lokal_loeschen";
export type DateispeicherUmzugPhase = "kopieren" | "kopiert" | "umschalten" | "fertig" | "abgebrochen" | "fehler";

export interface DateispeicherUmzug {
  id: string;
  richtung: DateispeicherUmzugRichtung;
  phase: DateispeicherUmzugPhase;
  dateien_gesamt: number | null;
  dateien_kopiert: number;
  bytes_gesamt: number | null;
  bytes_kopiert: number;
  fehler_anzahl: number;
  fehler_text: string | null;
  gestartet_am: string;
  aktualisiert_am: string;
  fertig_am: string | null;
}

export interface DateispeicherStatus {
  aktiv: "lokal" | "extern";
  nur_env: boolean;
  konfig: DateispeicherKonfig | null;
  pruefung: DateispeicherPruefung | null;
  umzug: DateispeicherUmzug | null;
  umgeschaltet_am: string | null;
  lokal_loeschbar_ab: string | null;
  lokal_geloescht_am: string | null;
  uploads_gesperrt: boolean;
  vorlagen: DateispeicherVorlage[];
}

// --- Postfach (persoenlicher IMAP/SMTP-Mailclient) --------------------------

export type MailVerschluesselung = "ssl" | "starttls" | "keine";

export interface MailAccount {
  id: string;
  name: string;
  email_adresse: string;
  imap_host: string;
  imap_port: number;
  imap_verschluesselung: MailVerschluesselung;
  imap_benutzername: string;
  smtp_host: string;
  smtp_port: number;
  smtp_verschluesselung: MailVerschluesselung;
  smtp_benutzername: string;
  signatur: string | null;
  aktiv: boolean;
  letzter_sync_am: string | null;
  letzter_sync_fehler: string | null;
  anbieter_id: string | null;
  server_angepasst: boolean;
  created_at: string;
  updated_at: string;
}

export interface MailAnbieter {
  id: string;
  name: string;
  kuerzel: string;
  farbe: string;
  beschreibung: string;
  domains: string[];
  imap_host: string;
  imap_port: number;
  imap_verschluesselung: MailVerschluesselung;
  smtp_host: string;
  smtp_port: number;
  smtp_verschluesselung: MailVerschluesselung;
  hinweis: string | null;
  unterstuetzt: boolean;
}

export interface MailAnbieterErkennung {
  anbieter: MailAnbieter | null;
  quelle: "domain" | "mx" | null;
}

export interface MailAccountVerbindungTest {
  imap_host: string;
  imap_port: number;
  imap_verschluesselung: MailVerschluesselung;
  imap_benutzername: string;
  smtp_host: string;
  smtp_port: number;
  smtp_verschluesselung: MailVerschluesselung;
  smtp_benutzername: string;
  passwort: string;
}

export interface MailFolder {
  id: string;
  imap_name: string;
  anzeigename: string;
  sortierung: number;
  letzter_sync_am: string | null;
  ungelesen: number;
}

export interface MailAttachment {
  id: string;
  dateiname: string;
  mimetype: string;
  groesse_bytes: number;
  eingebettet: boolean;
}

export interface MailMessageListItem {
  id: string;
  folder_id: string;
  von_name: string | null;
  von_adresse: string | null;
  betreff: string;
  ausschnitt: string;
  datum: string | null;
  gelesen: boolean;
  hat_anhang: boolean;
}

export interface MailMessageListResponse {
  items: MailMessageListItem[];
  next_cursor: string | null;
}

export interface MailMessageDetail {
  id: string;
  folder_id: string;
  von_name: string | null;
  von_adresse: string | null;
  an: string[];
  cc: string[];
  betreff: string;
  body_text: string | null;
  body_html: string | null;
  datum: string | null;
  gelesen: boolean;
  message_id_header: string | null;
  anhaenge: MailAttachment[];
}

// --- E-Mail-Versand ----------------------------------------------------------

export type EmailEntityTyp = "kunde" | "vorgang" | "angebot" | "rechnung" | "bestellung";
export type EmailStatus = "gesendet" | "fehler" | "ausstehend";

export interface EmailLog {
  id: string;
  entity_type: EmailEntityTyp;
  entity_id: string;
  empfaenger: string;
  betreff: string;
  inhalt: string;
  anhang_dateiname: string | null;
  status: EmailStatus;
  fehlermeldung: string | null;
  gesendet_von: string | null;
  created_at: string;
}

// --- Auswertung (USt-VA / DATEV) ---------------------------------------------

export interface UstVaSatzZeile {
  satz: string;
  netto: string;
  steuer: string;
}

// Umsaetze ohne Steuer (Z, AE, E ausser Kleinunternehmer); die Kennzahl ordnet
// der Steuerberater zu und ist daher leer.
export interface UstVaKategorieZeile {
  kategorie: RechnungSteuerKategorie;
  bezeichnung: string;
  netto: string;
  kennzahl: string | null;
}

export interface UstVaBericht {
  von: string;
  bis: string;
  umsatzsteuer_saetze: UstVaSatzZeile[];
  sonstige_umsaetze?: UstVaKategorieZeile[];
  vorsteuer_saetze: UstVaSatzZeile[];
  summe_umsatzsteuer: string;
  summe_vorsteuer: string;
  zahllast: string;
}

export interface OffenerPostenEintrag {
  id: string;
  nummer: string;
  partner_name: string;
  faellig_am: string | null;
  tage_ueberfaellig: number;
  offener_betrag: string;
}

export interface OffenePostenBucket {
  label: string;
  anzahl: number;
  summe: string;
}

export interface OffenePostenBericht {
  debitoren: OffenerPostenEintrag[];
  kreditoren: OffenerPostenEintrag[];
  summe_debitoren: string;
  summe_kreditoren: string;
  debitoren_buckets: OffenePostenBucket[];
  kreditoren_buckets: OffenePostenBucket[];
}

// --- Formular-Modul: geteiltes Vokabular ----------------------------------
// FormularfeldDatenquelle wird sowohl vom (entfernten) alten Modell als
// Referenz genannt als auch von FormField.datenquelle unten verwendet --
// eigenstaendiger Abschnitt statt Teil des alten Formular-Baukasten-Blocks.

export type FormularfeldDatenquelle =
  | "vorgang.vorgangsnummer"
  | "vorgang.titel"
  | "vorgang.beschreibung"
  | "vorgang.leistungstyp"
  | "vorgang.faelligkeit_am"
  | "vorgang.adresse"
  | "vorgang.zugewiesener_name"
  | "kunde.kundennummer"
  | "kunde.name"
  | "kunde.adresse"
  | "kunde.ansprechpartner"
  | "anlage.bezeichnung"
  | "anlage.adresse"
  | "anlage.hersteller"
  | "anlage.modell"
  | "anlage.seriennummer"
  | "anlage.anlagentyp"
  | "standort.bezeichnung"
  | "standort.adresse"
  | "system.jetzt";

// --- Formular-Modul v2 (Trennung Erfassung/Visualisierung) ----------------
// Siehe backend/app/schemas/form_modul.py -- key-basierte Referenzen statt
// UUIDs (form_fields.key/form_groups.key), damit Regeln/Layouts stabil
// bleiben.

export type FormFeldTyp =
  | "text"
  | "textarea"
  | "zahl"
  | "datum"
  | "dropdown"
  | "mehrfachauswahl"
  | "ja_nein"
  | "bewertung"
  | "foto"
  | "unterschrift"
  | "gps"
  | "qr_scan"
  | "datei"
  | "email"
  | "telefon"
  | "betrag"
  | "adresse"
  | "foto_plan";

export type FormSchemaStatus = "draft" | "published" | "archived";
export type FormViewTyp = "capture" | "print" | "summary" | "table" | "public";
export type FormPraesentationsTyp =
  | "heading"
  | "richtext"
  | "divider"
  | "spacer"
  | "callout"
  | "image"
  | "computed_text";
export type FormLogicEffekt = "show" | "hide" | "require" | "readonly" | "set_value";
export type FormSubmissionStatus = "offen" | "abgeschlossen";
// Herkunft: "ki" = ueber den MCP (Claude) angelegt, serverseitig aus dem
// signierten Token gesetzt -- nie per Request aenderbar.
export type FormErstelltVia = "app" | "ki";

export interface FormGroup {
  id: string;
  key: string;
  label: Record<string, string>;
  repeatable: boolean;
  min_items: number | null;
  max_items: number | null;
  reihenfolge: number;
  /** Eine Zeile je Anlage des Vorgangs (Felder mit Datenquelle anlage.* werden je Zeile vorbelegt). */
  je_anlage?: boolean;
}

export interface FormField {
  id: string;
  key: string;
  feld_typ: FormFeldTyp;
  label: Record<string, string>;
  hilfetext: string | null;
  pflichtfeld: boolean;
  validation: Record<string, unknown>;
  default_value: unknown;
  optionen: Record<string, unknown>;
  group_key: string | null;
  datenquelle: FormularfeldDatenquelle | null;
  reihenfolge: number;
}

export interface FormAuftragstypZuordnungV2 {
  id: string;
  leistungstyp: Leistungstyp;
  pflicht_vor_abschluss: boolean;
}

// Mandanten-eigene Symbol-Bibliothek fuer den Feldtyp "foto_plan" (Wallbox,
// Leitungsschutzschalter, Leitungsweg, ...), siehe api/routes/plan_symbole.py.
export interface PlanSymbol {
  id: string;
  name: string;
  content_type: string;
  url: string;
  erstellt_von: string | null;
  created_at: string;
  updated_at: string;
}

// Wert eines "foto_plan"-Feldes: das Hintergrundfoto bleibt unveraendert,
// jede Markierung liegt als eigener Eintrag mit RELATIVEN Koordinaten
// (0..1 von Bildbreite/-hoehe) vor -- unabhaengig von der tatsaechlichen
// Anzeigegroesse. Kein eigenes Backend-Datenmodell dafuer (siehe Migration
// 0081), lebt strukturiert im form_submissions.values-JSON wie "adresse"/
// "gps" auch.
export interface PlanMarkierungSymbol {
  art: "symbol";
  symbol_id: string;
  x: number;
  y: number;
  winkel: number;
}
export interface PlanMarkierungLinie {
  art: "linie";
  punkte: { x: number; y: number }[];
  farbe: string;
}
export type PlanMarkierung = PlanMarkierungSymbol | PlanMarkierungLinie;

export interface FotoPlanWert {
  foto: { key: string; url: string; content_type: string } | null;
  markierungen: PlanMarkierung[];
}

export interface FormSchema {
  id: string;
  name: string;
  beschreibung: string | null;
  version: number;
  status: FormSchemaStatus;
  vorgaenger_id: string | null;
  erstellt_von: string | null;
  erstellt_via: FormErstelltVia;
  erstellt_von_name: string | null;
  felder_anzahl: number;
  leistungstypen: { leistungstyp: Leistungstyp; pflicht_vor_abschluss: boolean }[];
  ausgefuellt_anzahl: number;
  /** Anlagen des Vorgangs als Tabelle an Schein/Zusammenfassung anhängen (Bestand: false). */
  anlagen_anhaengen?: boolean;
  /** Typ-Felder der Anlagen als eigene Spalten ausgeben. */
  anlagen_typfelder?: boolean;
  created_at: string;
  updated_at: string;
}

export interface FormSchemaDetail extends FormSchema {
  groups: FormGroup[];
  fields: FormField[];
  zuordnungen: FormAuftragstypZuordnungV2[];
}

export interface FormView {
  id: string;
  schema_id: string;
  type: FormViewTyp;
  name: string;
  konfiguration: Record<string, unknown>;
  erstellt_von: string | null;
  created_at: string;
  updated_at: string;
}

export interface FormViewFieldLayout {
  id: string;
  field_key: string;
  seite: number;
  x_mm: number;
  y_mm: number;
  breite_mm: number;
  hoehe_mm: number;
}

export interface FormPresentationElement {
  id: string;
  type: FormPraesentationsTyp;
  inhalt: Record<string, unknown>;
  reihenfolge: number;
  seite: number;
  x_mm: number | null;
  y_mm: number | null;
  breite_mm: number | null;
  hoehe_mm: number | null;
}

export interface FormLogicRule {
  id: string;
  view_id: string | null;
  target_key: string;
  effect: FormLogicEffekt;
  condition: unknown;
  value: unknown;
  reihenfolge: number;
}

export interface FormFieldState {
  visible: boolean;
  required: boolean;
  readonly: boolean;
}

export interface FormViewResolved {
  view: FormView;
  layouts: FormViewFieldLayout[];
  elements: FormPresentationElement[];
  states: Record<string, FormFieldState>;
}

export interface FormSchemaVerfuegbar {
  id: string;
  name: string;
  beschreibung: string | null;
  pflicht_vor_abschluss: boolean;
}

export interface FormSubmission {
  id: string;
  vorgang_id: string;
  schema_id: string;
  schema_name: string;
  schema_version: number;
  values: Record<string, unknown>;
  status: FormSubmissionStatus;
  ausgefuellt_von: string | null;
  kundensichtbar: boolean;
  erstellt_via: FormErstelltVia;
  abgeschlossen_am: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionAnlage {
  id: string;
  bezeichnung: string;
  anlagentyp: string | null;
  hersteller: string | null;
  modell: string | null;
  seriennummer: string | null;
  standort_bezeichnung: string | null;
  standort_adresse: string | null;
  typfelder: { label: string; wert: string | null }[];
  ausgeschlossen: boolean;
}

/** Anlagen eines Arbeitsscheins: offen live aus dem Vorgang, abgeschlossen aus dem Snapshot (festgeschrieben). */
export interface SubmissionAnlagen {
  festgeschrieben: boolean;
  stand: string | null;
  anlagen: SubmissionAnlage[];
}

export interface FormSubmissionUebersicht {
  id: string;
  schema_id: string;
  schema_name: string;
  schema_version: number;
  vorgang_id: string;
  vorgangsnummer: string;
  vorgang_titel: string;
  kunde_name: string | null;
  status: FormSubmissionStatus;
  erstellt_via: FormErstelltVia;
  ausgefuellt_von_name: string | null;
  kundensichtbar: boolean;
  created_at: string;
  abgeschlossen_am: string | null;
}

export interface FormSubmissionUebersichtParams {
  seite?: number;
  status?: FormSubmissionStatus;
  schema_id?: string;
  von?: string;
  bis?: string;
  suche?: string;
  techniker_id?: string;
}

// --- Boards (Miro-artiges Whiteboard, Office) -----------------------------

export type BoardTyp = "frei" | "bauplanung" | "prozess";

// inhalt_json ist bewusst lose typisiert (Record statt festem Schema): der
// tatsaechliche Node-/Edge-Aufbau folgt @xyflow/react's eigenen Node<T>/
// Edge<T>-Typen aus office/boards/, nicht diesem API-Typ -- hier zaehlt nur,
// dass es ein JSON-Objekt ist, das unveraendert durchgereicht wird.
export interface Board {
  id: string;
  name: string;
  board_typ: BoardTyp;
  inhalt_json: Record<string, unknown>;
  hintergrund_object_key: string | null;
  erstellt_von: string | null;
  created_at: string;
  updated_at: string;
}

export interface BoardListItem {
  id: string;
  projekt_id?: string | null;
  projekt_name?: string | null;
  name: string;
  board_typ: BoardTyp;
  erstellt_von: string | null;
  created_at: string;
  updated_at: string;
}

export interface BoardHintergrundUrl {
  url: string | null;
}

export interface BoardAnhangUpload {
  object_key: string;
  url: string;
  dateiname: string;
}

export interface BoardAnhangUrl {
  url: string;
}

// --- Projekte (Asana-artiges Kanban, Office-only) ---------------------------

export type ProjektAufgabePrioritaet = "niedrig" | "mittel" | "hoch";

export interface ChecklistenPunkt {
  text: string;
  erledigt: boolean;
}

export interface VorgangAbhaengigkeit {
  id: string;
  vorgang_id: string;
  blockiert_von_id: string;
  erstellt_von: string | null;
  created_at: string;
}

export interface VorgangAbhaengigkeitenListe {
  blockiert_von: VorgangAbhaengigkeit[];
  blockiert: VorgangAbhaengigkeit[];
}

export interface Projekt {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  name: string;
  beschreibung: string | null;
  archiviert: boolean;
  vertrag_id: string | null;
  erstellt_von: string;
  created_at: string;
  updated_at: string;
  // Transient vom Backend; optional, damit aeltere Server-Staende nicht crashen.
  anzahl_auftraege?: number;
  anzahl_vorgaenge?: number;
  anzahl_offen?: number;
  anzahl_ueberfaellig?: number;
  // Auftraggeber und Baustelle (optional); Kontakte vor Ort brauchen kunde_id.
  kunde_id?: string | null;
  standort_id?: string | null;
  kunde_name?: string | null;
  standort_bezeichnung?: string | null;
  rechnung_an_kunde_id?: string | null;
  rechnung_an?: RechnungAnKurz | null;
  // Projektakte (Etappe A/B); optional, damit ältere Server-Stände nicht crashen.
  projektnummer?: string | null;
  phase?: "planung" | "umsetzung" | "abnahme" | "abgeschlossen";
  projektleiter_id?: string | null;
  projektleiter_name?: string | null;
  start_am?: string | null;
  ende_am?: string | null;
  projektart?: string | null;
  budget_reserve?: string | null;
}

export type ZeitplanTyp = "phase" | "schritt" | "meilenstein";
export type ZeitplanVerschiebeModus = "bei_konflikt" | "immer";

export interface ZeitplanElement {
  id: string;
  typ: ZeitplanTyp;
  titel: string;
  phase_id: string | null;
  start_am: string | null;
  ende_am: string | null;
  fortschritt: number;
  plan_reihenfolge: number;
  zugewiesen_an: string | null;
  zugewiesen_name: string | null;
  erledigt: boolean;
  /** Nur Schritte: verknüpfter Vorgang (Server setzt bei abgeschlossen/abgerechnet erledigt + 100 %). */
  vorgang: ZeitplanVorgangRef | null;
  /** Dispo-Termine des verknüpften Vorgangs. */
  termine: ZeitplanTermin[];
  /** Nur Meilensteine: verknüpfte Bestellung (Lieferung). */
  bestellung: ZeitplanBestellungRef | null;
  /** true bei verknüpfter Bestellung: Datum kommt aus dem Liefertermin. */
  datum_gesperrt: boolean;
  /** Nur Schritte: Fremdgewerk / Nachunternehmer. */
  partner: { id: string; name: string } | null;
  /** Gesamtpuffer in Tagen (null: nicht berechenbar, z. B. ohne Datum). */
  puffer_tage: number | null;
  /** Liegt auf dem kritischen Pfad (jede Verzögerung verschiebt das Projektende). */
  kritisch: boolean;
  basis_start_am: string | null;
  basis_ende_am: string | null;
  /** Positiv = später als im Basisplan; null ohne Vergleich bzw. ohne Basisplan-Eintrag. */
  abweichung_tage: number | null;
  /** Anzahl offener Änderungsanträge (Techniker) zu diesem Element. */
  offene_antraege: number;
}

export interface ZeitplanVorgangRef {
  id: string;
  vorgangsnummer: string;
  titel: string;
  status: VorgangStatus;
}

export interface ZeitplanTermin {
  id: string;
  start: string;
  ende: string | null;
  techniker_name: string | null;
}

export interface ZeitplanBestellungRef {
  id: string;
  bestellnummer: string;
  status: BestellungStatus;
  liefertermin: string | null;
  lieferant_name: string | null;
}

export interface ZeitplanVorgangAuswahl extends ZeitplanVorgangRef {
  gehoert_zum_projekt: boolean;
}

export type ZeitplanAbhaengigkeitArt = "ende_anfang" | "anfang_anfang" | "ende_ende";

/** Eigener Zeitplan-Eintrag des Partnerportals (GET /api/partnerportal/zeitplan). */
export interface PartnerZeitplanEintrag {
  id: string;
  titel: string;
  projekt_name: string;
  phase_titel: string | null;
  start_am: string | null;
  ende_am: string | null;
  fortschritt: number;
  erledigt: boolean;
}

export interface ZeitplanAbhaengigkeit {
  id: string;
  vorgaenger_id: string;
  nachfolger_id: string;
  art: ZeitplanAbhaengigkeitArt;
  versatz_tage: number;
  kritisch: boolean;
}

export interface Zeitplan {
  projekt_id: string;
  verschiebe_modus: ZeitplanVerschiebeModus;
  elemente: ZeitplanElement[];
  abhaengigkeiten: ZeitplanAbhaengigkeit[];
}

export type ZeitplanAntragArt = "verschieben" | "dauer_aendern" | "problem";
export type ZeitplanAntragStatus = "offen" | "angenommen" | "abgelehnt" | "zurueckgezogen";

export interface ZeitplanAntrag {
  id: string;
  element_id: string;
  element_titel: string;
  art: ZeitplanAntragArt;
  gewuenschter_start_am: string | null;
  gewuenschtes_ende_am: string | null;
  aktueller_start_am: string | null;
  aktuelles_ende_am: string | null;
  begruendung: string;
  status: ZeitplanAntragStatus;
  antwort: string | null;
  erstellt_von: string;
  erstellt_von_name: string | null;
  erstellt_am: string;
  bearbeitet_von_name: string | null;
  bearbeitet_am: string | null;
}

export interface ZeitplanAntragCreate {
  element_id: string;
  art: ZeitplanAntragArt;
  gewuenschter_start_am?: string | null;
  gewuenschtes_ende_am?: string | null;
  begruendung: string;
}

/** Antwort von annehmen/ablehnen/zurückziehen: der Antrag mit neuem Status plus der komplette Zeitplan. */
export interface ZeitplanAntragEntscheidung {
  antrag: ZeitplanAntrag;
  zeitplan: Zeitplan;
}

export interface MeinZeitplan {
  id: string;
  name: string;
  naechster_schritt_titel: string | null;
  naechster_schritt_start: string | null;
}

export interface ZeitplanBasisplan {
  id: string;
  name: string;
  erstellt_am: string;
  erstellt_von_name: string | null;
  anzahl_elemente: number;
}

export interface ZeitplanStraffenAenderung {
  element_id: string;
  titel: string;
  alt_start_am: string;
  alt_ende_am: string;
  neu_start_am: string;
  neu_ende_am: string;
}

export interface ZeitplanStraffenAntwort {
  aenderungen: ZeitplanStraffenAenderung[];
  /** Nur bei vorschau=false. */
  zeitplan: Zeitplan | null;
}

export interface ProjektVorlage {
  id: string;
  name: string;
  beschreibung: string | null;
  anzahl_elemente: number;
  dauer_tage: number;
  anzahl_phasen?: number;
  anzahl_schritte?: number;
  anzahl_meilensteine?: number;
  /** Boardnamen bzw. Ordnerpfade für neue Projekte; null = Standard-Ausstattung. */
  boards?: string[] | null;
  ordner?: string[] | null;
}

export interface ProjektVorlageElement {
  ref: string;
  typ: ZeitplanTyp;
  titel: string;
  phase_ref: string | null;
  offset_tage: number;
  dauer_tage: number;
  reihenfolge: number;
}

export interface ProjektVorlageAbhaengigkeit {
  vorgaenger_ref: string;
  nachfolger_ref: string;
  art: ZeitplanAbhaengigkeitArt;
  versatz_tage: number;
}

export interface ProjektVorlageDetail extends ProjektVorlage {
  elemente: ProjektVorlageElement[];
  abhaengigkeiten: ProjektVorlageAbhaengigkeit[];
}

export interface ZeitplanElementCreate {
  typ: ZeitplanTyp;
  titel: string;
  phase_id?: string | null;
  start_am?: string | null;
  ende_am?: string | null;
  zugewiesen_an?: string | null;
  vorgang_id?: string | null;
  bestellung_id?: string | null;
  partner_id?: string | null;
}

export interface ZeitplanElementUpdate {
  titel?: string;
  start_am?: string | null;
  ende_am?: string | null;
  fortschritt?: number;
  phase_id?: string | null;
  plan_reihenfolge?: number;
  zugewiesen_an?: string | null;
  /** null = Verknüpfung lösen. */
  vorgang_id?: string | null;
  bestellung_id?: string | null;
  partner_id?: string | null;
}

// "offen" = Beauftragt; Status wird serverseitig aus den Einsätzen abgeleitet
// (docs/konzepte/AUFTRAG_ZENTRAL.md 1.3), angebot/storniert setzt der Mensch.
export type AuftragStatus = "angebot" | "offen" | "in_arbeit" | "abgeschlossen" | "abgerechnet" | "storniert";

export interface Auftrag {
  // Herkunft des Datensatzes ("app" | "ki" | ...); optional, damit ältere Antworten gültig bleiben.
  erstellt_via?: string;
  id: string;
  projekt_id: string | null;
  kunde_id: string | null;
  titel: string;
  beschreibung: string | null;
  status: AuftragStatus;
  erstellt_von: string;
  created_at: string;
  updated_at: string;
  // Transient vom Backend angereichert (siehe app/api/routes/auftraege.py).
  kunde_name: string | null;
  vorgaenge_gesamt: number;
  projekt_name?: string | null;
  vorgaenge_erledigt?: number;
  // Auftraggeber/Leistungsort; ansprechpartner_id verweist auf kunde.ansprechpartner (kein FK).
  standort_id?: string | null;
  einheit?: string | null;
  ansprechpartner_id?: string | null;
  kunden_referenz?: string | null;
  standort?: StandortKurz | null;
  ansprechpartner?: Ansprechpartner | null;
  rechnung_an_kunde_id?: string | null;
  rechnung_an?: RechnungAnKurz | null;
  // Auftrag als zentrale Einheit (docs/konzepte/AUFTRAG_ZENTRAL.md): optional, damit ältere Server-Stände gültig bleiben.
  auftragsnummer?: string;
  einsaetze_gesamt?: number;
  einsaetze_erledigt?: number;
  faelligkeit_am?: string | null;
  prioritaet?: number | null;
  leistungstyp?: string | null;
  abrechnungsart?: string | null;
  zustaendige?: { user_id: string; name: string }[];
  laeuft?: { user_id: string; name: string; start_at: string; vorgang_id: string } | null;
  naechster_termin?: {
    start_at: string;
    ende_at: string | null;
    vorgang_id: string;
    einsatz_titel: string;
    user_name: string | null;
  } | null;
  erster_einsatz_id?: string | null;
}

export interface EinsatzKurz {
  id: string;
  vorgangsnummer: string;
  titel: string;
  status: VorgangStatus;
  einsatz_position: number;
  zugewiesener_user_id: string | null;
  zugewiesener_name: string | null;
  partner_name: string | null;
  faelligkeit_am: string | null;
  prioritaet: number;
  leistungstyp: string;
  naechster_termin_start: string | null;
  termin_von?: string | null;
  termin_bis?: string | null;
  zeit_minuten: number;
  laeuft: boolean;
  // Einsatz ausserhalb der eigenen Sichtbarkeit: nur Kurzzeile, keine Details.
  nur_kurz: boolean;
}

export interface AuftragSummen {
  zeit_minuten: number;
  positionen_netto: string | null;
  angebot_netto: string | null;
  abgerechnet_netto: string;
  offene_maengel: number;
  anlagen: number;
  dokumente: number;
  verlauf: number;
}

export interface AuftragDetail extends Auftrag {
  einsaetze: EinsatzKurz[];
  summen: AuftragSummen;
}

/** Offener Posten eines Einsatzes (dieselben Vorschläge wie beim Übernehmen in eine Rechnung). */
export interface AbrechenbarerPosten extends RechnungPositionVorschlag {
  netto: string;
  // Gleiche LV-Position bzw. gleiches Material im angenommenen Angebot (Näherung, siehe Backend).
  im_angebot: boolean;
}

export interface EinsatzAbrechnung {
  vorgang_id: string;
  vorgangsnummer: string;
  titel: string;
  status: VorgangStatus;
  fertig: boolean;
  naechster_termin_start: string | null;
  stunden_ohne_satz: string;
  lohn_netto: string;
  material_netto: string;
  netto: string;
  posten: AbrechenbarerPosten[];
}

export interface AuftragBeleg {
  art: "angebot" | "rechnung";
  id: string;
  nummer: string;
  rechnungsart: Rechnungsart | null;
  status: string;
  created_at: string;
  versendet_am: string | null;
  // Angebot: angenommen am, Rechnung: bezahlt am.
  erledigt_am: string | null;
  netto: string;
  brutto: string;
  offen: string | null;
  ist_ueberfaellig: boolean;
  ist_storno: boolean;
}

export interface AuftragErgebnis {
  erloes_netto: string;
  material_kosten: string;
  lohn_kosten: string;
  lohn_minuten: number;
  deckungsbeitrag: string;
  prozent: number | null;
  kostensatz_fehlt: boolean;
}

export interface AuftragAbrechnung {
  angebot_id: string | null;
  angebot_nummer: string | null;
  angebot_status: AngebotStatus | null;
  auftragswert_netto: string | null;
  abgerechnet_netto: string;
  entwurf_netto: string;
  bezahlt_netto: string;
  offen_brutto: string;
  noch_abzurechnen_netto: string | null;
  offene_posten_netto: string;
  offene_stunden_ohne_satz: string;
  belege: AuftragBeleg[];
  einsaetze: EinsatzAbrechnung[];
  schluss_entwurf_id: string | null;
  // Nur mit Recht projekte.budget_sehen.
  ergebnis: AuftragErgebnis | null;
}

export interface RechnungAusAuftragCreate {
  auftrag_id: string;
  rechnungsart: "rechnung" | "abschlag" | "schluss";
  grundlage?: "aufwand" | "angebot";
  vorgang_ids?: string[];
  auswahl?: { vorgang_id: string; quelle: RechnungPositionQuelle; lv_position_id?: string | null; material_id?: string | null }[];
  stundensatz?: string;
  abschlag_prozent?: string;
  abschlag_netto?: string;
}

export interface AbrechenbarerAuftrag {
  auftrag_id: string;
  auftragsnummer: string;
  titel: string;
  kunde_id: string | null;
  kunde_name: string | null;
  einsaetze_fertig: number;
  netto: string;
  stunden_ohne_satz: string;
  fertig_seit: string | null;
  abrechnungsart: string | null;
  hat_angebot: boolean;
}

export interface BelegKennzahl {
  anzahl: number;
  betrag: string;
}

export interface RechnungKennzahlen {
  entwuerfe: BelegKennzahl;
  offen: BelegKennzahl;
  ueberfaellig: BelegKennzahl;
  ueberfaellig_aelteste_tage: number;
  bezahlt_monat: BelegKennzahl;
}

export interface AngebotKennzahlen {
  entwuerfe: { anzahl: number; netto: string };
  versendet: { anzahl: number; netto: string };
  ohne_antwort: { anzahl: number; netto: string };
  angenommen: { anzahl: number; netto: string };
}

export type AuftragDokumentArt = "angebot" | "rechnung" | "abschlag" | "formular" | "foto" | "datei" | "mail" | "telefonat";

export interface AuftragDokument {
  art: AuftragDokumentArt;
  id: string;
  titel: string;
  untertitel: string | null;
  datum: string;
  status: string | null;
  betrag_netto: string | null;
  vorgang_id: string | null;
  vorgangsnummer: string | null;
  // Frontend-Pfad (z. B. /rechnungen/…) bzw. Datei-URLs; null = nicht verlinkbar.
  link: string | null;
  download_url: string | null;
  vorschau_url: string | null;
}

/** Verlauf über den ganzen Auftrag: vorgang_id/vorgangsnummer null = Eintrag direkt am Auftrag. */
export interface AuftragVerlaufEintrag extends Omit<VorgangEvent, "vorgang_id"> {
  vorgang_id: string | null;
  vorgangsnummer: string | null;
  // Name des Autors; fehlt/null bei System- und Portal-Einträgen oder älteren Servern.
  autor_name?: string | null;
}

export interface PortalAuftrag {
  id: string;
  auftragsnummer: string;
  titel: string;
  status: AuftragStatus;
  naechster_termin: { start_at: string; einsatz_titel: string } | null;
  einsaetze: { id: string; titel: string; status: VorgangStatus; termin_start: string | null }[];
  dokumente: AuftragDokument[];
}

export interface ProjektSpalte {
  id: string;
  board_id?: string | null;
  projekt_id: string;
  name: string;
  reihenfolge: number;
}

export interface ProjektAufgabe {
  id: string;
  // NULL = private Aufgabe (kein Kanban-Board, nur fuer
  // zugewiesen_an/erstellt_von sichtbar) -- siehe app/models/projekt.py.
  projekt_id: string | null;
  spalte_id: string | null;
  // Gesetzt = Unteraufgabe; erscheint nicht als eigene Karte auf dem Board,
  // nur eine Ebene tief (keine Unteraufgaben von Unteraufgaben).
  eltern_aufgabe_id: string | null;
  titel: string;
  beschreibung: string | null;
  faelligkeit_am: string | null;
  prioritaet: ProjektAufgabePrioritaet;
  zugewiesen_an: string | null;
  erledigt_am: string | null;
  vorgang_id: string | null;
  // Nur ohne vorgang_id gesetzt (das Backend leert es, sobald ein Vorgang gewaehlt wird).
  auftrag_id: string | null;
  anlage_id: string | null;
  kunde_id: string | null;
  standort_id: string | null;
  checkliste: ChecklistenPunkt[];
  zusatzfelder: Record<string, string>;
  // Kanban-Board der Projektakte: Board, Rang in der Spalte, Etikett-IDs des Boards.
  board_id?: string | null;
  position?: number;
  etiketten?: string[];
  erstellt_von: string;
  created_at: string;
  updated_at: string;
  // Nur in der angereicherten Listenansicht befuellt (siehe
  // ProjektAufgabeMitDetails im Backend).
  zugewiesener_name?: string | null;
  vorgang_vorgangsnummer?: string | null;
  vorgang_kunde_name?: string | null;
  anlage_name?: string | null;
  kunde_name?: string | null;
  standort_name?: string | null;
  unteraufgaben_gesamt?: number;
  unteraufgaben_erledigt?: number;
  projekt_name?: string | null;
  spalte_name?: string | null;
  vorgang_titel?: string | null;
  vorgang_status?: VorgangStatus | null;
  auftrag_titel?: string | null;
  auftrag_status?: AuftragStatus | null;
  // Abgeleiteter Pfad "Projekt > Auftrag > Vorgang": der genaueste Bezug gewinnt (Konzept Meine Aufgaben, 3).
  pfad_auftrag_id?: string | null;
  pfad_projekt_id?: string | null;
  pfad_projekt_name?: string | null;
  // Gesetzt, wenn das Projekt des verknuepften Vorgangs vom Kanban-Projekt der Karte abweicht.
  pfad_abweichung_projekt_name?: string | null;
}

// --- Partnerportal (eigener Token-Typ, siehe api/partnerAuthStore.ts) -------

export interface CurrentPartner {
  zugang_id: string;
  partner_id: string;
  partner_name: string;
  name: string;
  email: string;
  mandant_name: string;
  mandant_logo_url: string | null;
}

/** Eintrag im Partnerportal-Verlauf (Backend: PartnerKommentarRead) -- nur
 * eigene und vom Betrieb ausdrücklich freigegebene Kommentare. */
export interface PartnerKommentar {
  id: number;
  text: string;
  erstellt_am: string;
  autor: "partner" | "betrieb";
  autor_name: string;
}

export interface PartnerZugang {
  id: string;
  partner_id: string;
  email: string;
  name: string;
  aktiv: boolean;
  created_at: string;
  updated_at: string;
}

/** Auftrag aus Sicht des Partners (PartnerVorgangRead) -- bewusst ohne
 * interne Felder; Honorar ist die netto vereinbarte Vergütung des Partners. */
export interface PartnerVorgang {
  id: string;
  vorgangsnummer: string;
  titel: string;
  beschreibung: string | null;
  leistungstyp: string;
  status: VorgangStatus;
  partner_freigabe_status: PartnerFreigabeStatus | null;
  partner_ablehnung_grund: string | null;
  partner_honorar_netto: string | null;
  kunde_name: string;
  anlage_bezeichnung: string | null;
  anlage_adresse: Adresse | null;
  // Nur bei angenommenem Auftrag gefüllt, sonst leer; ohne E-Mail.
  vor_ort_kontakte?: PartnerVorOrtKontakt[];
  last_activity_at: string;
  created_at: string;
}

export type PartnerStatusSetzbar = "in_arbeit" | "wartet_kunde" | "abgeschlossen";

export type FehlerberichtStatus = "neu" | "gesichtet" | "in_arbeit" | "behoben" | "abgelehnt" | "duplikat";
export type FehlerberichtArt = "fehler" | "idee";
export type FehlerberichtSchweregrad = "niedrig" | "mittel" | "hoch" | "blockierend";

export interface FehlerberichtListItem {
  id: string;
  art: FehlerberichtArt;
  mandant_id: string;
  mandant_name: string | null;
  melder_name: string | null;
  titel: string;
  schweregrad: FehlerberichtSchweregrad;
  status: FehlerberichtStatus;
  route: string | null;
  app_version: string | null;
  commit_sha: string | null;
  duplikat_von_id: string | null;
  hat_screenshot: boolean;
  erledigt_am: string | null;
  created_at: string;
  updated_at: string;
}

export interface FehlerberichtDetail extends FehlerberichtListItem {
  beschreibung: string;
  erwartet: string | null;
  schritte: string | null;
  // Jede Kategorie kann fehlen (Melder waehlt aus, was mitgeschickt wird).
  kontext: FehlerberichtKontext;
  screenshot_original_url: string | null;
  screenshot_annotiert_url: string | null;
  loesungsnotiz: string | null;
  fix_commit: string | null;
  fix_pr_url: string | null;
  // Zeitpunkt der Freigabe einer Idee (Status gesichtet); fehlt bei Fehlern.
  freigegeben_am?: string | null;
}

export interface FehlerberichtUpdate {
  status?: FehlerberichtStatus;
  loesungsnotiz?: string | null;
  fix_commit?: string | null;
  fix_pr_url?: string | null;
  duplikat_von_id?: string | null;
}

export interface FehlerberichtZaehler {
  neu: number;
  gesichtet: number;
  in_arbeit: number;
  behoben: number;
  abgelehnt: number;
  duplikat: number;
  gesamt: number;
}

export interface FehlerberichtListenFilter {
  art?: FehlerberichtArt;
  status?: FehlerberichtStatus;
  schweregrad?: FehlerberichtSchweregrad;
  seit?: string;
  q?: string;
  mandant_id?: string;
  limit?: number;
  offset?: number;
}

// --- Arbeitszeit: Soll, Feiertage, Saldo (Konzept ZEITERFASSUNG.md 12) -----

// Stunden kommen als Strings mit 2 Nachkommastellen (Decimal) vom Backend.
export type Bundesland =
  | "BW" | "BY" | "BE" | "BB" | "HB" | "HH" | "HE" | "MV"
  | "NI" | "NW" | "RP" | "SL" | "SN" | "ST" | "SH" | "TH";

export const SOLL_WOCHENTAG_FELDER = [
  "stunden_mo",
  "stunden_di",
  "stunden_mi",
  "stunden_do",
  "stunden_fr",
  "stunden_sa",
  "stunden_so",
] as const;
export type SollWochentagFeld = (typeof SOLL_WOCHENTAG_FELDER)[number];

export type ArbeitszeitSollSetzen = { gueltig_ab: string } & Record<SollWochentagFeld, string>;

export type ArbeitszeitSoll = ArbeitszeitSollSetzen & {
  id: string;
  user_id: string;
  created_at: string;
};

export interface Feiertag {
  id: string;
  datum: string;
  bezeichnung: string;
}

export interface FeiertageGenerierenErgebnis {
  angelegt: number;
  uebersprungen: number;
  feiertage: Feiertag[];
}

export type SaldoAbwesenheit = "urlaub" | "krankheit" | "freizeitausgleich";

export interface SaldoTag {
  datum: string;
  soll: string;
  ist: string;
  saldo: string;
  feiertag: boolean;
  abwesenheit: SaldoAbwesenheit | null;
}

export interface Saldo {
  soll_stunden: string;
  ist_stunden: string;
  saldo_stunden: string;
  tage: SaldoTag[];
}

// --- Abwesenheiten (docs/konzepte/ZEITERFASSUNG.md, Abschnitt 13) ---------
// Decimal-Felder kommen als String vom Backend.

export type AbwesenheitArt = "urlaub" | "krankheit" | "freizeitausgleich";
export type AbwesenheitStatus = "offen" | "genehmigt" | "abgelehnt" | "zurueckgezogen";

export interface Abwesenheit {
  id: string;
  user_id: string;
  user_name: string;
  art: AbwesenheitArt;
  von: string;
  bis: string;
  halber_tag_von: boolean;
  halber_tag_bis: boolean;
  tage: string;
  status: AbwesenheitStatus;
  notiz: string | null;
  antwort: string | null;
  erstellt_von: string;
  erstellt_am: string;
  bearbeitet_von: string | null;
  bearbeitet_am: string | null;
}

export interface AbwesenheitCreate {
  art: AbwesenheitArt;
  von: string;
  bis: string;
  halber_tag_von?: boolean;
  halber_tag_bis?: boolean;
  notiz?: string | null;
  user_id?: string;
}

export interface Urlaubskonto {
  user_id: string;
  jahr: number;
  anspruch: string;
  resturlaub: string;
  resturlaub_verfaellt_am: string | null;
  resturlaub_verfallen: string;
  genommen: string;
  beantragt: string;
  verbleibend: string;
}

export interface UrlaubsanspruchSetzen {
  tage: string;
  resturlaub_tage: string;
  resturlaub_verfaellt_am?: string | null;
}

export interface Urlaubsanspruch {
  user_id: string;
  jahr: number;
  tage: string;
  resturlaub_tage: string;
  resturlaub_verfaellt_am: string | null;
}

export interface AbwesenheitKalenderEintrag {
  id: string;
  user_id: string;
  user_name: string;
  art: AbwesenheitArt;
  von: string;
  bis: string;
  halber_tag_von: boolean;
  halber_tag_bis: boolean;
  tage: string;
}
export * from "./telefonat";
export * from "./vorOrt";
