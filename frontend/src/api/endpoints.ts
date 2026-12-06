import { LANGER_REQUEST_TIMEOUT_MS, apiFetch, apiFetchBlob, apiFetchForm } from "./client";
import type {
  ImportAnalyse,
  ImportEntitaet,
  ImportErgebnis,
  ImportKonfiguration,
  ImportLauf,
} from "../office/datenimport/typen";
import type { ExportDownload, MandantExport } from "../office/export/exportUtils";
import {
  filterQuery,
  type KettenPruefung,
  type ProtokollFilter,
  type ProtokollListe,
} from "../office/protokoll/protokollUtils";
import type { KiAktion, KiAktionenFilter, KiAktionenListe, KiAnfrage, KiRedirect, KiScope, KiVerbindung } from "../types/ki";
import type {
  DashboardLayout,
  KennzahlDaten,
  KennzahlDatenParams,
  KennzahlDef,
  KennzahlenDashboard,
} from "../types/kennzahlen";
import { kundenApiFetch, kundenApiFetchBlob } from "./kundenClient";
import { partnerApiFetch } from "./partnerClient";
import type {
  EffektivRead as OrgEffektivRead,
  BesetzungCreate as OrgBesetzungCreate,
  BesetzungErgebnis as OrgBesetzungErgebnis,
  OrgEinheit,
  Position as OrgPosition,
  PositionCreate as OrgPositionCreate,
  PositionDetail as OrgPositionDetail,
  PositionUpdate as OrgPositionUpdate,
  RechteRegistry,
  RechtOverride as OrgRechtOverride,
  RechtOverrideIn as OrgRechtOverrideIn,
} from "../types/organigramm";
import type {
  Abwesenheit,
  AbwesenheitCreate,
  AbwesenheitKalenderEintrag,
  AbwesenheitStatus,
  Urlaubsanspruch,
  UrlaubsanspruchSetzen,
  Urlaubskonto,
  AccountTyp,
  AccountTypCreate,
  AccountTypUpdate,
  Adresse,
  Angebot,
  AngebotMwstSatz,
  AngebotPosition,
  AngebotAusLvEintrag,
  AngebotPositionstyp,
  AngebotZeilentyp,
  AngebotPositionUpdate,
  Anlage,
  Betreuer,
  BetreuerKandidat,
  KundeBetreuungSammelBody,
  AnlagenFeldDefinition,
  AnlagenFeldTyp,
  AnlagenObjekttyp,
  AnlageProfil,
  VorgangAnlage,
  VorgangAnlageAenderung,
  VorgangAnlageNeu,
  Ansprechpartner,
  AuditLogEntry,
  Auftrag,
  AuftragStatus,
  Bestellung,
  Board,
  BoardAnhangUpload,
  BoardAnhangUrl,
  BoardHintergrundUrl,
  BoardListItem,
  BoardTyp,
  BottomNavPraeferenz,
  ChecklistenPunkt,
  CurrentKunde,
  CurrentUser,
  Dauerauftrag,
  DauerauftragMitVerlauf,
  DauerauftragModus,
  DsgvoDokument,
  DsgvoDokumentTyp,
  Einladung,
  Eingangsrechnung,
  EingangsrechnungBelegUrl,
  EingangsrechnungPosition,
  EmailLog,
  FahrzeugZuweisungUebersicht,
  FeedResponse,
  FehlerberichtArt,
  FehlerberichtDetail,
  FehlerberichtListenFilter,
  FehlerberichtListItem,
  FehlerberichtUpdate,
  FehlerberichtZaehler,
  FormAuftragstypZuordnungV2,
  FormField,
  FormFeldTyp,
  FormGroup,
  FormLogicEffekt,
  FormLogicRule,
  FormPraesentationsTyp,
  FormPresentationElement,
  FormSchema,
  FormSchemaDetail,
  FormSchemaStatus,
  FormSchemaVerfuegbar,
  FormSubmission,
  SubmissionAnlagen,
  AuftragAnlage,
  AuftragDetail,
  AuftragDokument,
  AuftragVerlaufEintrag,
  FormSubmissionUebersicht,
  FormSubmissionUebersichtParams,
  FormView,
  FormViewFieldLayout,
  FormViewResolved,
  FormViewTyp,
  FormularfeldDatenquelle,
  GespeicherterFilter,
  GespeicherterFilterEntitaet,
  Highlight,
  ImpersonateResponse,
  Insights,
  InventurZyklus,
  Kunde,
  KundeLogoUrl,
  KundeProfil,
  KundenportalLinkInfo,
  Rechtliches,
  KundenportalZugang,
  Leistungsverzeichnis,
  LeistungsverzeichnisPosition,
  LeistungsverzeichnisVerwendung,
  LeistungsverzeichnisVerwendungMitDetails,
  Leistungstyp,
  LvKalkulationsmodus,
  LvMaterialPosten,
  Lieferant,
  MailAccount,
  MailAccountVerbindungTest,
  MailAnbieter,
  MailAnbieterErkennung,
  MailFolder,
  MailMessageDetail,
  MailMessageListResponse,
  Mandant,
  FahrzeitAbrechnung,
  MandantEinstellungen,
  PortalProjektDatei,
  MandantFirmendaten,
  MandantIntegration,
  MandantLogoUrl,
  Mangel,
  Material,
  MaterialBedarf,
  MaterialBedarfMitDetails,
  MaterialBedarfZweck,
  MaterialBewegung,
  MaterialVerwendung,
  MaterialVerwendungMitDetails,
  NavKategorienRead,
  NotificationEntry,
  OffenePostenBericht,
  OfficeNavPraeferenz,
  PapierkorbEintrag,
  PapierkorbEntityTyp,
  Partner,
  PartnerKommentar,
  PartnerZugang,
  PartnerNachweis,
  PartnerNachweisTyp,
  PlanSymbol,
  PlattformIntegration,
  DateispeicherStatus,
  DateispeicherKonfigSpeichern,
  Projekt,
  ProjektAufgabe,
  ProjektSpalte,
  Pruefmittel,
  Pruefzyklus,
  PruefzyklusEinheit,
  Rechnung,
  RechnungAusAngebotCreate,
  RechnungenFilter,
  RechnungGutschriftCreate,
  RechnungListe,
  RechnungPosition,
  RechnungPositionQuelle,
  RechnungPositionVorschlag,
  RechnungSteuerFelder,
  RechnungZeilentyp,
  RechnungPruefung,
  PositionsTreffer,
  AbrechenbarerAuftrag,
  AbrechenbarerVorgang,
  AngebotKennzahlen,
  AuftragAbrechnung,
  RechnungAusAuftragCreate,
  RechnungKennzahlen,
  RechnungZahlungCreate,
  RechteMatrixEintrag,
  SearchKategorie,
  SearchResponse,
  Standort,
  StandortProfil,
  StoriesResponse,
  SystemHealth,
  SystemResources,
  Tag,
  TagAssignment,
  TagEntityType,
  Termin,
  TerminCreateResult,
  TokenPair,
  UstVaBericht,
  User,
  UserAuswahl,
  VersionInfo,
  PortalAngebot,
  PortalVerbraucherschutz,
  PortalAnlage,
  PortalRechnung,
  PortalStandort,
  PortalAuftrag,
  PortalVorgang,
  PortalVorgangAnfrage,
  PortalVorgangEvent,
  Vorgang,
  VorgangAbhaengigkeit,
  VorgangAbhaengigkeitenListe,
  VorgangVerknuepfung,
  VorgangAnfrage,
  VorgangEvent,
  VorgangEventType,
  VorgangKennzahlen,
  KontaktverlaufEintrag,
  Telefonat,
  TelefonatCreate,
  TelefonatFilter,
  TelefonatUpdate,
  VorgangPartnerZuweisungResponse,
  Zeiterfassung,
  ArbeitszeitSoll,
  ArbeitszeitSollSetzen,
  Bundesland,
  Feiertag,
  FeiertageGenerierenErgebnis,
  Saldo,
  ZeiterfassungAenderung,
  ZeiterfassungKategorie,
  ZeiterfassungStatistik,
  ZeiterfassungSummenNachStatus,
  Zeitplan,
  ZeitplanBasisplan,
  ZeitplanStraffenAntwort,
  ProjektVorlage,
  ProjektVorlageDetail,
  ZeitplanElementCreate,
  ZeitplanElementUpdate,
  ZeitplanAbhaengigkeitArt,
  ZeitplanBestellungRef,
  ZeitplanVerschiebeModus,
  ZeitplanVorgangAuswahl,
  PartnerZeitplanEintrag,
  CurrentPartner,
  PartnerStatusSetzbar,
  PartnerVorgang,
  MeinZeitplan,
  ZeitplanAntrag,
  ZeitplanAntragCreate,
  ZeitplanAntragEntscheidung,
  ZeitplanAntragStatus,
  KundeRefKurz,
  Leistungsort,
  PortalVorOrtKontaktEingabe,
  TelefonNummerZuordnung,
  VorOrtKontakt,
  VorOrtKontaktCreate,
  VorOrtKontaktFilter,
  VorOrtKontaktUpdate,
  VorOrtKontaktZugeordnet,
  VorOrtZiel,
  VorOrtZuordnungCreate,
} from "../types";

import type { UserTokenPair, LoginResponse, MfaAktiviert, MfaEinrichtung, MfaStatus } from "../types";

export const kiApi = {
  anfrage: (anfrage: string) => apiFetch<KiAnfrage>(`/api/ki/anfrage?anfrage=${encodeURIComponent(anfrage)}`),
  autorisieren: (anfrage: string, scopes: KiScope[]) =>
    apiFetch<KiRedirect>("/api/ki/autorisieren", { method: "POST", body: JSON.stringify({ anfrage, scopes }) }),
  ablehnen: (anfrage: string) =>
    apiFetch<KiRedirect>("/api/ki/ablehnen", { method: "POST", body: JSON.stringify({ anfrage }) }),
  verbindungen: (alle = false) => apiFetch<KiVerbindung[]>(`/api/ki/verbindungen?alle=${alle}`),
  trennen: (id: string) => apiFetch<void>(`/api/ki/verbindungen/${id}`, { method: "DELETE" }),
  aktionen: (filter: KiAktionenFilter, limit: number, offset: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filter)) if (v) p.set(k, v);
    p.set("limit", String(limit));
    p.set("offset", String(offset));
    return apiFetch<KiAktionenListe>(`/api/ki/aktionen?${p}`);
  },
  aktion: (id: string) => apiFetch<KiAktion>(`/api/ki/aktionen/${id}`),
  rueckgaengig: (id: string) => apiFetch<KiAktion>(`/api/ki/aktionen/${id}/rueckgaengig`, { method: "POST" }),
};

export const authApi = {
  login: (email: string, password: string) =>
    apiFetch<LoginResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  mfaVerifizieren: (mfaToken: string, code: string) =>
    apiFetch<UserTokenPair>("/api/auth/mfa/verifizieren", {
      method: "POST",
      body: JSON.stringify({ mfa_token: mfaToken, code }),
    }),
  me: () => apiFetch<CurrentUser>("/api/auth/me"),
  // Loescht das Refresh-Cookie dieses Browsers.
  abmelden: () => apiFetch<void>("/api/auth/abmelden", { method: "POST" }),
  ueberallAbmelden: () => apiFetch<void>("/api/auth/ueberall-abmelden", { method: "POST" }),
  registrieren: (token: string, name: string, password: string) =>
    apiFetch<UserTokenPair>("/api/auth/registrieren", {
      method: "POST",
      body: JSON.stringify({ token, name, password }),
    }),
  passwortVergessen: (email: string) =>
    apiFetch<void>("/api/auth/passwort-vergessen", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  passwortZuruecksetzen: (token: string, newPassword: string) =>
    apiFetch<void>("/api/auth/passwort-zuruecksetzen", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  // Liefert ein frisches Token-Paar: alle bisherigen Tokens werden serverseitig
  // widerrufen, die aufrufende Sitzung laeuft damit weiter.
  passwortAendern: (oldPassword: string, newPassword: string) =>
    apiFetch<UserTokenPair>("/api/auth/passwort-aendern", {
      method: "POST",
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
    }),
};

export const mfaApi = {
  status: () => apiFetch<MfaStatus>("/api/auth/mfa/status"),
  einrichten: () => apiFetch<MfaEinrichtung>("/api/auth/mfa/einrichten", { method: "POST" }),
  // Widerruft alle Tokens und liefert ein frisches Paar plus die Wiederherstellungscodes.
  bestaetigen: (code: string) =>
    apiFetch<MfaAktiviert>("/api/auth/mfa/bestaetigen", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  deaktivieren: (password: string, code: string) =>
    apiFetch<UserTokenPair>("/api/auth/mfa/deaktivieren", {
      method: "POST",
      body: JSON.stringify({ password, code }),
    }),
  neueCodes: (password: string, code: string) =>
    apiFetch<{ wiederherstellungscodes: string[] }>("/api/auth/mfa/wiederherstellungscodes", {
      method: "POST",
      body: JSON.stringify({ password, code }),
    }),
};

export const streamApi = {
  // Kurzlebiges Ticket statt Access-Token in der EventSource-URL (siehe
  // backend/app/api/routes/stream.py).
  ticket: () =>
    apiFetch<{ ticket: string; gueltig_bis: string }>("/api/stream/ticket", { method: "POST" }),
};

export const systemApi = {
  // /healthz liegt bewusst ausserhalb von /api und braucht kein Login (fuer
  // externes Infra-Monitoring per curl) -- dieselbe Antwort wird hier
  // wiederverwendet, um sie zusaetzlich im Super-Admin-Bereich anzuzeigen.
  healthz: () => apiFetch<SystemHealth>("/healthz"),
  // CPU/RAM/Speicher stecken bewusst hinter super_admin-Login (anders als
  // /healthz), da sie mehr ueber die Infrastruktur verraten.
  resources: () => apiFetch<SystemResources>("/api/admin/system/resources"),
};

export const versionApi = {
  get: () => apiFetch<VersionInfo>("/api/admin/version"),
};

export const mandantenApi = {
  list: () => apiFetch<Mandant[]>("/api/admin/mandanten"),
  get: (id: string) => apiFetch<Mandant>(`/api/admin/mandanten/${id}`),
  create: (body: { name: string; slug: string; branche?: string }) =>
    apiFetch<Mandant>("/api/admin/mandanten", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<Pick<Mandant, "name" | "branche" | "status" | "deaktivierte_module">>,
  ) =>
    apiFetch<Mandant>(`/api/admin/mandanten/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  impersonate: (id: string) =>
    apiFetch<ImpersonateResponse>(`/api/admin/mandanten/${id}/impersonate`, {
      method: "POST",
    }),
};

export const usersApi = {
  list: () => apiFetch<User[]>("/api/users"),
  // Schlanke, mandantenweite Liste fuer Zuweisungen/Erwaehnungen (ohne E-Mail); list ist scope-gefiltert.
  auswahl: () => apiFetch<UserAuswahl[]>("/api/users/auswahl"),
  // Eigene Funktion statt Parameter an list: die wird vielerorts direkt als queryFn uebergeben.
  listMitVersteckten: () => apiFetch<User[]>("/api/users?versteckte=1"),
  create: (body: {
    mandant_id: string | null;
    email: string;
    password: string;
    role: string;
    account_typ_id?: string | null;
    name: string;
  }) =>
    apiFetch<User>("/api/users", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<Pick<User, "name" | "role" | "account_typ_id" | "aktiv">>,
  ) =>
    apiFetch<User>(`/api/users/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/users/${id}`, { method: "DELETE" }),
  mfaZuruecksetzen: (id: string) =>
    apiFetch<void>(`/api/users/${id}/mfa-zuruecksetzen`, { method: "POST" }),
  abmeldenErzwingen: (id: string) =>
    apiFetch<void>(`/api/users/${id}/abmelden`, { method: "POST" }),
  updateOwnBottomNav: (praeferenz: BottomNavPraeferenz) =>
    apiFetch<BottomNavPraeferenz>("/api/users/me/bottom-nav", {
      method: "PATCH",
      body: JSON.stringify(praeferenz),
    }),
  updateOwnOfficeNav: (praeferenz: OfficeNavPraeferenz) =>
    apiFetch<OfficeNavPraeferenz>("/api/users/me/office-nav", {
      method: "PATCH",
      body: JSON.stringify(praeferenz),
    }),
  listEinladungen: () => apiFetch<Einladung[]>("/api/users/einladungen"),
  einladen: (body: {
    email: string;
    role: "mandant_admin" | "custom";
    account_typ_id?: string | null;
    mandant_id?: string | null;
  }) =>
    apiFetch<Einladung>("/api/users/einladungen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  einladungErneutSenden: (einladungId: string) =>
    apiFetch<Einladung>(`/api/users/einladungen/${einladungId}/erneut-senden`, {
      method: "POST",
    }),
  einladungWiderrufen: (einladungId: string) =>
    apiFetch<void>(`/api/users/einladungen/${einladungId}`, { method: "DELETE" }),
};

export const accountTypenApi = {
  list: () => apiFetch<AccountTyp[]>("/api/account-typen"),
  create: (body: AccountTypCreate) =>
    apiFetch<AccountTyp>("/api/account-typen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: string, body: AccountTypUpdate) =>
    apiFetch<AccountTyp>(`/api/account-typen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/account-typen/${id}`, { method: "DELETE" }),
  getRechte: (id: string) =>
    apiFetch<RechteMatrixEintrag[]>(`/api/account-typen/${id}/rechte`),
  // bereich/aktion als string: gueltige Werte kommen aus der Registry (GET /api/rechte/registry).
  setRecht: (id: string, bereich: string, aktion: string, erlaubt: boolean) =>
    apiFetch<RechteMatrixEintrag[]>(`/api/account-typen/${id}/rechte`, {
      method: "PUT",
      body: JSON.stringify({ bereich, aktion, erlaubt }),
    }),
};

export const organigrammApi = {
  positionen: (archivierte = false) =>
    apiFetch<OrgPosition[]>(`/api/organigramm/positionen${archivierte ? "?archivierte=true" : ""}`),
  position: (id: string) => apiFetch<OrgPositionDetail>(`/api/organigramm/positionen/${id}`),
  orgEinheiten: () => apiFetch<OrgEinheit[]>("/api/organigramm/org-einheiten"),
  createPosition: (body: OrgPositionCreate) =>
    apiFetch<OrgPosition>("/api/organigramm/positionen", { method: "POST", body: JSON.stringify(body) }),
  updatePosition: (id: string, body: OrgPositionUpdate) =>
    apiFetch<OrgPosition>(`/api/organigramm/positionen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  duplizieren: (id: string) =>
    apiFetch<OrgPosition>(`/api/organigramm/positionen/${id}/duplizieren`, { method: "POST" }),
  archivieren: (id: string) =>
    apiFetch<OrgPosition>(`/api/organigramm/positionen/${id}/archivieren`, { method: "POST" }),
  loeschen: (id: string) => apiFetch<void>(`/api/organigramm/positionen/${id}`, { method: "DELETE" }),
  besetzen: (positionId: string, body: OrgBesetzungCreate) =>
    apiFetch<OrgBesetzungErgebnis>(`/api/organigramm/positionen/${positionId}/besetzungen`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  // Ohne gueltig_bis endet die Besetzung "jetzt" (Freistellung).
  besetzungBeenden: (besetzungId: string, gueltigBis?: string | null) =>
    apiFetch<OrgBesetzungErgebnis>(`/api/organigramm/besetzungen/${besetzungId}`, {
      method: "PATCH",
      body: JSON.stringify(gueltigBis ? { gueltig_bis: gueltigBis } : {}),
    }),
  setPositionRechte: (positionId: string, overrides: OrgRechtOverrideIn[]) =>
    apiFetch<OrgRechtOverride[]>(`/api/organigramm/positionen/${positionId}/rechte`, {
      method: "PUT",
      body: JSON.stringify(overrides),
    }),
  effektiv: (ziel: { user_id: string } | { position_id: string }) =>
    apiFetch<OrgEffektivRead>(`/api/organigramm/effektiv?${new URLSearchParams(ziel).toString()}`),
};

export const rechteApi = {
  registry: () => apiFetch<RechteRegistry>("/api/rechte/registry"),
};

export const auditLogApi = {
  list: (params: { mandant_id?: string; aktion?: string; von?: string; bis?: string; limit?: number } = {}) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== "");
    const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
    return apiFetch<AuditLogEntry[]>(`/api/admin/audit-log${qs ? `?${qs}` : ""}`);
  },
};

export const protokollApi = {
  liste: (filter: ProtokollFilter, limit: number, offset: number) =>
    apiFetch<ProtokollListe>(`/api/audit?${filterQuery(filter, { limit, offset })}`),
  aktionen: () => apiFetch<string[]>("/api/audit/aktionen"),
  verifizieren: () => apiFetch<KettenPruefung>("/api/audit/verifizieren"),
  csv: (filter: ProtokollFilter) => apiFetchBlob(`/api/audit/export.csv?${filterQuery(filter)}`),
};

export const exporteApi = {
  liste: () => apiFetch<MandantExport[]>("/api/exporte"),
  vollexport: () => apiFetch<MandantExport>("/api/exporte/vollexport", { method: "POST" }),
  z3: (von: string, bis: string) =>
    apiFetch<MandantExport>("/api/exporte/z3", { method: "POST", body: JSON.stringify({ von, bis }) }),
  downloadUrl: (id: string) => apiFetch<ExportDownload>(`/api/exporte/${id}/download-url`),
};

export const fehlerberichteApi = {
  melden: (formData: FormData) =>
    apiFetchForm<{ id: string; duplikat_von_id: string | null }>("/api/fehlerberichte", formData),
  liste: (filter: FehlerberichtListenFilter = {}) => {
    const eintraege = Object.entries(filter).filter(([, v]) => v !== undefined && v !== "");
    const qs = new URLSearchParams(eintraege.map(([k, v]) => [k, String(v)])).toString();
    return apiFetch<FehlerberichtListItem[]>(`/api/fehlerberichte${qs ? `?${qs}` : ""}`);
  },
  // Das Backend nimmt hier nur mandant_id (kein Status-/Zeitfilter).
  zaehler: (mandantId?: string, art?: FehlerberichtArt) => {
    const qs = new URLSearchParams();
    if (mandantId) qs.set("mandant_id", mandantId);
    if (art) qs.set("art", art);
    const text = qs.toString();
    return apiFetch<FehlerberichtZaehler>(`/api/fehlerberichte/zaehler${text ? `?${text}` : ""}`);
  },
  detail: (id: string) => apiFetch<FehlerberichtDetail>(`/api/fehlerberichte/${id}`),
  aendern: (id: string, body: FehlerberichtUpdate) =>
    apiFetch<FehlerberichtDetail>(`/api/fehlerberichte/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  loeschen: (id: string) => apiFetch<void>(`/api/fehlerberichte/${id}`, { method: "DELETE" }),
  aiBundle: async (id: string) => (await apiFetchBlob(`/api/fehlerberichte/${id}/ai-bundle`)).text(),
};

export const dsgvoApi = {
  list: () => apiFetch<DsgvoDokument[]>("/api/admin/dsgvo-dokumente"),
  upload: (typ: DsgvoDokumentTyp, file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<DsgvoDokument>(`/api/admin/dsgvo-dokumente/${typ}`, formData);
  },
  downloadUrl: (typ: DsgvoDokumentTyp) =>
    apiFetch<{ url: string }>(`/api/admin/dsgvo-dokumente/${typ}/download-url`),
  remove: (typ: DsgvoDokumentTyp) =>
    apiFetch<void>(`/api/admin/dsgvo-dokumente/${typ}`, { method: "DELETE" }),
};

export const papierkorbApi = {
  list: (entityTyp?: PapierkorbEntityTyp) =>
    apiFetch<PapierkorbEintrag[]>(
      `/api/papierkorb${entityTyp ? `?entity_typ=${entityTyp}` : ""}`,
    ),
  wiederherstellen: (entityTyp: PapierkorbEntityTyp, id: string) =>
    apiFetch<void>(`/api/papierkorb/${entityTyp}/${id}/wiederherstellen`, { method: "POST" }),
  endgueltigLoeschen: (entityTyp: PapierkorbEntityTyp, id: string) =>
    apiFetch<void>(`/api/papierkorb/${entityTyp}/${id}`, { method: "DELETE" }),
};

export const feedApi = {
  get: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<FeedResponse>(`/api/feed${qs ? `?${qs}` : ""}`);
  },
};

export const storiesApi = {
  get: () => apiFetch<StoriesResponse>("/api/stories"),
};

export interface SearchOptionen {
  kategorie?: SearchKategorie;
  nurOffen?: boolean;
  /** YYYY-MM-DD: zuletzt geändert ab */
  seit?: string;
  mirZugewiesen?: boolean;
  limit?: number;
  offset?: number;
}

export const searchApi = {
  search: (q: string, optionen: SearchOptionen = {}) => {
    const params = new URLSearchParams({ q });
    if (optionen.kategorie) params.set("kategorie", optionen.kategorie);
    if (optionen.nurOffen) params.set("nur_offen", "true");
    if (optionen.seit) params.set("seit", optionen.seit);
    if (optionen.mirZugewiesen) params.set("mir_zugewiesen", "true");
    if (optionen.limit !== undefined) params.set("limit", String(optionen.limit));
    if (optionen.offset) params.set("offset", String(optionen.offset));
    return apiFetch<SearchResponse>(`/api/search?${params.toString()}`);
  },
};

export const notificationsApi = {
  list: (nurUngelesen = false) =>
    apiFetch<NotificationEntry[]>(`/api/notifications?nur_ungelesen=${nurUngelesen}`),
  markRead: (id: number) =>
    apiFetch<NotificationEntry>(`/api/notifications/${id}/gelesen`, { method: "POST" }),
  markAllRead: () => apiFetch<void>("/api/notifications/gelesen", { method: "POST" }),
};

export const kundenApi = {
  list: (q?: string) => apiFetch<Kunde[]>(`/api/kunden${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  verwaltete: (id: string) => apiFetch<KundeRefKurz[]>(`/api/kunden/${id}/verwaltete-kunden`),
  get: (id: string) => apiFetch<Kunde>(`/api/kunden/${id}`),
  profil: (id: string) => apiFetch<KundeProfil>(`/api/kunden/${id}/profil`),
  create: (body: {
    name: string;
    typ?: string;
    kundennummer?: string;
    adresse?: Adresse;
    notiz?: string;
    ust_idnr?: string;
    ust_13b_nachweis_bis?: string;
    leitweg_id?: string;
    e_rechnung_format?: "zugferd" | "xrechnung";
    verwaltet_von_kunde_id?: string | null;
  }) => apiFetch<Kunde>("/api/kunden",{ method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<{
      name: string;
      typ: string | null;
      adresse: Adresse | null;
      notiz: string | null;
      ust_idnr: string | null;
      ust_13b_nachweis_bis: string | null;
      leitweg_id: string | null;
      e_rechnung_format: "zugferd" | "xrechnung" | null;
      debitorenkonto: string | null;
      ansprechpartner: Ansprechpartner[];
      verwaltet_von_kunde_id: string | null;
    }>,
  ) => apiFetch<Kunde>(`/api/kunden/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/kunden/${id}`, { method: "DELETE" }),
  betreuerAuswahl: () => apiFetch<BetreuerKandidat[]>("/api/kunden/betreuer-auswahl"),
  betreuung: (id: string) => apiFetch<Betreuer[]>(`/api/kunden/${id}/betreuung`),
  betreuungSetzen: (id: string, body: { user_ids: string[]; hauptbetreuer_id: string | null }) =>
    apiFetch<Betreuer[]>(`/api/kunden/${id}/betreuung`, { method: "PUT", body: JSON.stringify(body) }),
  betreuungSammel: (body: KundeBetreuungSammelBody) =>
    apiFetch<{ geaendert: number }>("/api/kunden/betreuung/sammel", { method: "POST", body: JSON.stringify(body) }),
  logoUpload: (id: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<Kunde>(`/api/kunden/${id}/logo`, formData);
  },
  logoRemove: (id: string) => apiFetch<Kunde>(`/api/kunden/${id}/logo`, { method: "DELETE" }),
  logoUrl: (id: string) => apiFetch<KundeLogoUrl>(`/api/kunden/${id}/logo-url`),
  emails: (id: string) => apiFetch<EmailLog[]>(`/api/kunden/${id}/emails`),
  kontaktverlauf: (id: string, limit = 50) =>
    apiFetch<KontaktverlaufEintrag[]>(`/api/kunden/${id}/kontaktverlauf?limit=${limit}`),
  sendEmail: (id: string, body: { empfaenger: string; betreff: string; inhalt: string }) =>
    apiFetch<EmailLog>(`/api/kunden/${id}/emails`, { method: "POST", body: JSON.stringify(body) }),
  // Auskunftsersuchen/Datenuebertragbarkeit (Art. 15/20 DSGVO) -- liefert
  // JSON, wird aber wie ein Datei-Download behandelt statt getypt zu werden,
  // da der Inhalt nur zum Speichern gedacht ist.
  datenexport: (id: string) => apiFetchBlob(`/api/kunden/${id}/datenexport`),
};

export const partnerApi = {
  list: (q?: string) => apiFetch<Partner[]>(`/api/partner${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  get: (id: string) => apiFetch<Partner>(`/api/partner/${id}`),
  create: (body: {
    name: string;
    gewerk?: string;
    telefon?: string;
    email?: string;
    adresse?: Adresse;
    notiz?: string;
  }) => apiFetch<Partner>("/api/partner", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<{
      name: string;
      gewerk: string | null;
      ansprechpartner: Ansprechpartner[];
      telefon: string | null;
      email: string | null;
      adresse: Adresse | null;
      notiz: string | null;
      aktiv: boolean;
    }>,
  ) => apiFetch<Partner>(`/api/partner/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/partner/${id}`, { method: "DELETE" }),
  nachweise: (id: string) => apiFetch<PartnerNachweis[]>(`/api/partner/${id}/nachweise`),
  nachweisAnlegen: (id: string, body: { typ: PartnerNachweisTyp; gueltig_bis?: string; notiz?: string }) =>
    apiFetch<PartnerNachweis>(`/api/partner/${id}/nachweise`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  nachweisAktualisieren: (
    id: string,
    nachweisId: string,
    body: Partial<{ gueltig_bis: string | null; notiz: string | null }>,
  ) =>
    apiFetch<PartnerNachweis>(`/api/partner/${id}/nachweise/${nachweisId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  nachweisEntfernen: (id: string, nachweisId: string) =>
    apiFetch<void>(`/api/partner/${id}/nachweise/${nachweisId}`, { method: "DELETE" }),
  nachweisHochladen: (id: string, nachweisId: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<{ dokument_s3_key: string }>(
      `/api/partner/${id}/nachweise/${nachweisId}/upload`,
      formData,
    );
  },
  nachweisUrl: (id: string, nachweisId: string) =>
    apiFetch<{ url: string }>(`/api/partner/${id}/nachweise/${nachweisId}/url`),
  zugaenge: (id: string) => apiFetch<PartnerZugang[]>(`/api/partner/${id}/zugaenge`),
  zugangAktivSetzen: (id: string, zugangId: string, aktiv: boolean) =>
    apiFetch<PartnerZugang>(`/api/partner/${id}/zugaenge/${zugangId}`, {
      method: "PATCH",
      body: JSON.stringify({ aktiv }),
    }),
  einladungen: (id: string) => apiFetch<Einladung[]>(`/api/partner/${id}/einladungen`),
  einladen: (id: string, email: string) =>
    apiFetch<Einladung>(`/api/partner/${id}/einladungen`, {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  einladungErneutSenden: (id: string, einladungId: string) =>
    apiFetch<Einladung>(`/api/partner/${id}/einladungen/${einladungId}/erneut-senden`, { method: "POST" }),
  einladungWiderrufen: (id: string, einladungId: string) =>
    apiFetch<void>(`/api/partner/${id}/einladungen/${einladungId}`, { method: "DELETE" }),
};

export const anlagenApi = {
  list: (kundeId?: string, objekttyp?: AnlagenObjekttyp, aktiv?: boolean, standortId?: string) => {
    const params = new URLSearchParams();
    if (kundeId) params.set("kunde_id", kundeId);
    if (objekttyp) params.set("objekttyp", objekttyp);
    if (aktiv !== undefined) params.set("aktiv", String(aktiv));
    if (standortId) params.set("standort_id", standortId);
    const qs = params.toString();
    return apiFetch<Anlage[]>(`/api/anlagen${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Anlage>(`/api/anlagen/${id}`),
  profil: (id: string) => apiFetch<AnlageProfil>(`/api/anlagen/${id}/profil`),
  byQrCode: (qrCode: string) => apiFetch<Anlage>(`/api/anlagen/by-qr/${encodeURIComponent(qrCode)}`),
  create: (body: {
    kunde_id?: string;
    standort_id?: string | null;
    objekttyp?: AnlagenObjekttyp;
    bezeichnung: string;
    anlagentyp?: string;
    hersteller?: string;
    modell?: string;
    seriennummer?: string;
    anschaffungsdatum?: string;
    notiz?: string;
    stammdaten?: Record<string, unknown>;
  }) => apiFetch<Anlage>("/api/anlagen", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<{
      standort_id: string | null;
      bezeichnung: string;
      adresse: Adresse;
      anlagentyp: string | null;
      aktiv: boolean;
      hersteller: string | null;
      modell: string | null;
      seriennummer: string | null;
      anschaffungsdatum: string | null;
      notiz: string | null;
      stammdaten: Record<string, unknown>;
    }>,
  ) => apiFetch<Anlage>(`/api/anlagen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/anlagen/${id}`, { method: "DELETE" }),
};

export const anlagenFeldDefinitionenApi = {
  list: (anlagentyp?: string) =>
    apiFetch<AnlagenFeldDefinition[]>(
      `/api/anlagen-feld-definitionen${anlagentyp ? `?anlagentyp=${encodeURIComponent(anlagentyp)}` : ""}`,
    ),
  create: (body: { anlagentyp: string; feld_name: string; feld_typ: AnlagenFeldTyp; reihenfolge?: number }) =>
    apiFetch<AnlagenFeldDefinition>("/api/anlagen-feld-definitionen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<{ feld_name: string; feld_typ: AnlagenFeldTyp; reihenfolge: number }>) =>
    apiFetch<AnlagenFeldDefinition>(`/api/anlagen-feld-definitionen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/anlagen-feld-definitionen/${id}`, { method: "DELETE" }),
};

export const standorteApi = {
  list: (kundeId?: string, aktiv?: boolean) => {
    const params = new URLSearchParams();
    if (kundeId) params.set("kunde_id", kundeId);
    if (aktiv !== undefined) params.set("aktiv", String(aktiv));
    const qs = params.toString();
    return apiFetch<Standort[]>(`/api/standorte${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Standort>(`/api/standorte/${id}`),
  profil: (id: string) => apiFetch<StandortProfil>(`/api/standorte/${id}/profil`),
  create: (body: { kunde_id: string; bezeichnung: string; adresse?: Adresse }) =>
    apiFetch<Standort>("/api/standorte", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<{ bezeichnung: string; adresse: Adresse; aktiv: boolean }>) =>
    apiFetch<Standort>(`/api/standorte/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/standorte/${id}`, { method: "DELETE" }),
};

export const boardsApi = {
  list: () => apiFetch<BoardListItem[]>("/api/boards"),
  get: (id: string) => apiFetch<Board>(`/api/boards/${id}`),
  create: (body: { name: string; board_typ?: BoardTyp; inhalt_json?: Record<string, unknown> }) =>
    apiFetch<Board>("/api/boards", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<{ name: string; inhalt_json: Record<string, unknown> }>) =>
    apiFetch<Board>(`/api/boards/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/boards/${id}`, { method: "DELETE" }),
  hintergrundUpload: (id: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<Board>(`/api/boards/${id}/hintergrund`, formData);
  },
  hintergrundRemove: (id: string) => apiFetch<Board>(`/api/boards/${id}/hintergrund`, { method: "DELETE" }),
  hintergrundUrl: (id: string) => apiFetch<BoardHintergrundUrl>(`/api/boards/${id}/hintergrund-url`),
  anhangUpload: (id: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<BoardAnhangUpload>(`/api/boards/${id}/anhang`, formData);
  },
  anhangUrl: (id: string, key: string) =>
    apiFetch<BoardAnhangUrl>(`/api/boards/${id}/anhang-url?key=${encodeURIComponent(key)}`),
  anhangRemove: (id: string, key: string) =>
    apiFetch<void>(`/api/boards/${id}/anhang?key=${encodeURIComponent(key)}`, { method: "DELETE" }),
};

export const gespeicherteFilterApi = {
  list: (entitaet: GespeicherterFilterEntitaet) =>
    apiFetch<GespeicherterFilter[]>(`/api/gespeicherte-filter?entitaet=${entitaet}`),
  create: (body: {
    entitaet: GespeicherterFilterEntitaet;
    name: string;
    filter_json: Record<string, unknown>;
    ist_standard?: boolean;
  }) =>
    apiFetch<GespeicherterFilter>("/api/gespeicherte-filter", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<{ name: string; filter_json: Record<string, unknown>; ist_standard: boolean }>) =>
    apiFetch<GespeicherterFilter>(`/api/gespeicherte-filter/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/gespeicherte-filter/${id}`, { method: "DELETE" }),
};

export const dauerauftraegeApi = {
  list: (kundeId?: string) =>
    apiFetch<Dauerauftrag[]>(`/api/dauerauftraege${kundeId ? `?kunde_id=${kundeId}` : ""}`),
  get: (id: string) => apiFetch<DauerauftragMitVerlauf>(`/api/dauerauftraege/${id}`),
  create: (body: {
    kunde_id: string;
    anlage_ids?: string[];
    titel: string;
    beschreibung?: string;
    abrechnungsart: string;
    leistungstyp: string;
    intervall_tage: number;
    naechste_faelligkeit_am: string;
    modus?: DauerauftragModus;
    toleranz_frueh_tage?: number;
    toleranz_spaet_tage?: number;
  }) => apiFetch<Dauerauftrag>("/api/dauerauftraege", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<{
      titel: string;
      beschreibung: string;
      abrechnungsart: string;
      leistungstyp: string;
      intervall_tage: number;
      modus: DauerauftragModus;
      toleranz_frueh_tage: number | null;
      toleranz_spaet_tage: number | null;
      aktiv: boolean;
    }>
  ) => apiFetch<Dauerauftrag>(`/api/dauerauftraege/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  setAnlagen: (id: string, body: { anlage_ids: string[]; naechste_faelligkeit_am: string }) =>
    apiFetch<Dauerauftrag>(`/api/dauerauftraege/${id}/anlagen`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  delete: (id: string) => apiFetch<void>(`/api/dauerauftraege/${id}`, { method: "DELETE" }),
};

export const vorgaengeApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<Vorgang[]>(`/api/vorgaenge${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Vorgang>(`/api/vorgaenge/${id}`),
  create: (body: {
    kunde_id: string;
    anlage_id?: string | null;
    weitere_anlage_ids?: string[];
    standort_id?: string | null;
    einheit?: string | null;
    // Ordnet den Vorgang direkt beim Anlegen einem Projekt bzw. Auftrag zu
    // (siehe "+ Neuer Vorgang"-Einstiegspunkte in ProjektDetailPanel.tsx/
    // AuftragDetailPanel.tsx) -- beide unabhaengig voneinander nutzbar.
    projekt_id?: string | null;
    auftrag_id?: string | null;
    titel: string;
    beschreibung?: string;
    abrechnungsart: string;
    leistungstyp: string;
    prioritaet?: number;
    faelligkeit_am?: string | null;
    adresse?: Adresse | null;
    client_uuid?: string;
  }) => apiFetch<Vorgang>("/api/vorgaenge", { method: "POST", body: JSON.stringify(body) }),
  anlagen: (vorgangId: string) => apiFetch<VorgangAnlage[]>(`/api/vorgaenge/${vorgangId}/anlagen`),
  anlagenHinzufuegen: (vorgangId: string, anlageIds: string[]) =>
    apiFetch<VorgangAnlage[]>(`/api/vorgaenge/${vorgangId}/anlagen`, {
      method: "POST",
      body: JSON.stringify({ anlage_ids: anlageIds }),
    }),
  anlageEntfernen: (vorgangId: string, anlageId: string) =>
    apiFetch<void>(`/api/vorgaenge/${vorgangId}/anlagen/${anlageId}`, { method: "DELETE" }),
  anlageNeu: (vorgangId: string, body: VorgangAnlageNeu) =>
    apiFetch<VorgangAnlage>(`/api/vorgaenge/${vorgangId}/anlagen/neu`, { method: "POST", body: JSON.stringify(body) }),
  anlageAendern: (vorgangId: string, anlageId: string, body: VorgangAnlageAenderung) =>
    apiFetch<VorgangAnlage>(`/api/vorgaenge/${vorgangId}/anlagen/${anlageId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<
      Pick<
        Vorgang,
        | "status"
        | "titel"
        | "beschreibung"
        | "prioritaet"
        | "kunde_id"
        | "anlage_id"
        | "standort_id"
        | "einheit"
        | "projekt_id"
        | "auftrag_id"
        | "faelligkeit_am"
        | "adresse"
        | "zugewiesener_user_id"
      >
    > & {
      // Nur bei status="wartet_kunde" gueltig -- ueberschreibt die
      // Wiedervorlage-Frist (Tage ab jetzt), sonst greift der Mandanten-
      // bzw. globale Default.
      wiedervorlage_tage?: number;
    }
  ) => apiFetch<Vorgang>(`/api/vorgaenge/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  eigenstaendig: (id: string, eigenstaendig: boolean) =>
    apiFetch<Vorgang>(`/api/vorgaenge/${id}/eigenstaendig`, {
      method: "POST",
      body: JSON.stringify({ eigenstaendig }),
    }),
  verknuepfung: (id: string) => apiFetch<VorgangVerknuepfung>(`/api/vorgaenge/${id}/verknuepfung`),
  folgeAuftrag: (id: string, leistungstyp: Leistungstyp) =>
    apiFetch<Vorgang>(`/api/vorgaenge/${id}/folge-auftrag`, {
      method: "POST",
      body: JSON.stringify({ leistungstyp }),
    }),
  remove: (id: string) => apiFetch<void>(`/api/vorgaenge/${id}`, { method: "DELETE" }),
  uebernehmen: (id: string) =>
    apiFetch<Vorgang>(`/api/vorgaenge/${id}/uebernehmen`, { method: "POST" }),
  emails: (id: string) => apiFetch<EmailLog[]>(`/api/vorgaenge/${id}/emails`),
  sendEmail: (id: string, body: { empfaenger: string; betreff: string; inhalt: string }) =>
    apiFetch<EmailLog>(`/api/vorgaenge/${id}/emails`, { method: "POST", body: JSON.stringify(body) }),
  abhaengigkeiten: (id: string) =>
    apiFetch<VorgangAbhaengigkeitenListe>(`/api/vorgaenge/${id}/abhaengigkeiten`),
  abhaengigkeitHinzufuegen: (id: string, blockiertVonId: string) =>
    apiFetch<VorgangAbhaengigkeit>(`/api/vorgaenge/${id}/abhaengigkeiten`, {
      method: "POST",
      body: JSON.stringify({ blockiert_von_id: blockiertVonId }),
    }),
  abhaengigkeitEntfernen: (id: string, blockiertVonId: string) =>
    apiFetch<void>(`/api/vorgaenge/${id}/abhaengigkeiten/${blockiertVonId}`, { method: "DELETE" }),
  partnerZuweisen: (id: string, partnerId: string | null, honorarNetto?: string) =>
    apiFetch<VorgangPartnerZuweisungResponse>(`/api/vorgaenge/${id}/partner-zuweisung`, {
      method: "POST",
      body: JSON.stringify({ partner_id: partnerId, partner_honorar_netto: honorarNetto || undefined }),
    }),
};

export const vorgangAnfragenApi = {
  list: (status?: string) =>
    apiFetch<VorgangAnfrage[]>(`/api/vorgang-anfragen${status ? `?status=${status}` : ""}`),
  get: (id: string) => apiFetch<VorgangAnfrage>(`/api/vorgang-anfragen/${id}`),
  annehmen: (id: string, body: { abrechnungsart: string; prioritaet?: number }) =>
    apiFetch<VorgangAnfrage>(`/api/vorgang-anfragen/${id}/annehmen`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  ablehnen: (id: string, ablehnungsgrund?: string) =>
    apiFetch<VorgangAnfrage>(`/api/vorgang-anfragen/${id}/ablehnen`, {
      method: "POST",
      body: JSON.stringify({ ablehnungsgrund }),
    }),
};

export const vorgangEventsApi = {
  list: (vorgangId: string) => apiFetch<VorgangEvent[]>(`/api/vorgaenge/${vorgangId}/events`),
  create: (
    vorgangId: string,
    body: {
      event_type: VorgangEventType;
      body?: string;
      kundensichtbar?: boolean;
      partner_sichtbar?: boolean;
      client_uuid?: string;
    },
  ) =>
    apiFetch<VorgangEvent>(`/api/vorgaenge/${vorgangId}/events`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  uploadFoto: (
    vorgangId: string,
    file: Blob,
    filename: string,
    kundensichtbar: boolean,
    body?: string,
    clientUuid?: string,
  ) => {
    const formData = new FormData();
    formData.append("file", file, filename);
    formData.append("kundensichtbar", String(kundensichtbar));
    if (body) formData.append("body", body);
    if (clientUuid) formData.append("client_uuid", clientUuid);
    return apiFetchForm<VorgangEvent>(`/api/vorgaenge/${vorgangId}/events/foto`, formData);
  },
  uploadDokument: (
    vorgangId: string,
    file: Blob,
    filename: string,
    kundensichtbar: boolean,
    body?: string,
    clientUuid?: string,
  ) => {
    const formData = new FormData();
    formData.append("file", file, filename);
    formData.append("kundensichtbar", String(kundensichtbar));
    if (body) formData.append("body", body);
    if (clientUuid) formData.append("client_uuid", clientUuid);
    return apiFetchForm<VorgangEvent>(`/api/vorgaenge/${vorgangId}/events/dokument`, formData);
  },
  uploadUnterschrift: (
    vorgangId: string,
    file: Blob,
    unterzeichnerName: string,
    kundensichtbar: boolean = true,
  ) => {
    const formData = new FormData();
    formData.append("file", file, "unterschrift.png");
    formData.append("unterzeichner_name", unterzeichnerName);
    formData.append("kundensichtbar", String(kundensichtbar));
    return apiFetchForm<VorgangEvent>(`/api/vorgaenge/${vorgangId}/events/unterschrift`, formData);
  },
};

const VOR_ORT_ZIEL_PFAD: Record<VorOrtZiel, string> = { vorgang: "vorgaenge", auftrag: "auftraege", projekt: "projekte" };

export const vorOrtApi = {
  listeFuerKunde: (kundeId: string, filter: VorOrtKontaktFilter = {}) => {
    const qs = new URLSearchParams();
    if (filter.standort_id) qs.set("standort_id", filter.standort_id);
    if (filter.rolle) qs.set("rolle", filter.rolle);
    if (filter.q) qs.set("q", filter.q);
    if (filter.mit_anonymisierten !== undefined) qs.set("mit_anonymisierten", String(filter.mit_anonymisierten));
    const query = qs.toString();
    return apiFetch<VorOrtKontakt[]>(`/api/kunden/${kundeId}/vor-ort-kontakte${query ? `?${query}` : ""}`);
  },
  anlegen: (kundeId: string, body: VorOrtKontaktCreate) =>
    apiFetch<VorOrtKontakt>(`/api/kunden/${kundeId}/vor-ort-kontakte`, { method: "POST", body: JSON.stringify(body) }),
  aendern: (id: string, body: VorOrtKontaktUpdate) =>
    apiFetch<VorOrtKontakt>(`/api/vor-ort-kontakte/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  loeschen: (id: string) => apiFetch<void>(`/api/vor-ort-kontakte/${id}`, { method: "DELETE" }),
  anonymisieren: (id: string) =>
    apiFetch<VorOrtKontakt>(`/api/vor-ort-kontakte/${id}/anonymisieren`, { method: "POST" }),
  listeFuerZiel: (ziel: VorOrtZiel, zielId: string) =>
    apiFetch<VorOrtKontaktZugeordnet[]>(`/api/${VOR_ORT_ZIEL_PFAD[ziel]}/${zielId}/vor-ort-kontakte`),
  zuordnen: (ziel: VorOrtZiel, zielId: string, body: VorOrtZuordnungCreate) =>
    apiFetch<VorOrtKontaktZugeordnet>(`/api/${VOR_ORT_ZIEL_PFAD[ziel]}/${zielId}/vor-ort-kontakte`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  hauptkontaktSetzen: (zuordnungId: string, istHauptkontakt: boolean) =>
    apiFetch<VorOrtKontaktZugeordnet>(`/api/vor-ort-kontakt-zuordnungen/${zuordnungId}`, {
      method: "PATCH",
      body: JSON.stringify({ ist_hauptkontakt: istHauptkontakt }),
    }),
  zuordnungEntfernen: (zuordnungId: string) =>
    apiFetch<void>(`/api/vor-ort-kontakt-zuordnungen/${zuordnungId}`, { method: "DELETE" }),
};

export const telefonateApi = {
  list: (filter: TelefonatFilter = {}) => {
    const qs = new URLSearchParams();
    for (const [schluessel, wert] of Object.entries(filter)) {
      if (wert !== undefined) qs.set(schluessel, String(wert));
    }
    const query = qs.toString();
    return apiFetch<Telefonat[]>(`/api/telefonate${query ? `?${query}` : ""}`);
  },
  get: (id: string) => apiFetch<Telefonat>(`/api/telefonate/${id}`),
  create: (body: TelefonatCreate) =>
    apiFetch<Telefonat>("/api/telefonate", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: TelefonatUpdate) =>
    apiFetch<Telefonat>(`/api/telefonate/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/telefonate/${id}`, { method: "DELETE" }),
  anzahlOffeneRueckrufe: () => apiFetch<{ anzahl: number }>("/api/telefonate/anzahl-offene-rueckrufe"),
  /** Ordnet eine Rufnummer Kunde, Ansprechpartner bzw. Kontakt vor Ort und offenen Vorgängen zu; null = unbekannt. */
  nummerZuordnen: (nummer: string) =>
    apiFetch<TelefonNummerZuordnung | null>(`/api/telefonate/nummer-zuordnen?nummer=${encodeURIComponent(nummer)}`),
};

export const formModulApi = {
  listSchemas: (status?: FormSchemaStatus) =>
    apiFetch<FormSchema[]>(`/api/form-schemas${status ? `?status=${status}` : ""}`),
  getSchema: (id: string) => apiFetch<FormSchemaDetail>(`/api/form-schemas/${id}`),
  createSchema: (body: { name: string; beschreibung?: string }) =>
    apiFetch<FormSchema>("/api/form-schemas", { method: "POST", body: JSON.stringify(body) }),
  updateSchema: (id: string, body: Partial<{ name: string; beschreibung: string; status: FormSchemaStatus; anlagen_anhaengen: boolean; anlagen_typfelder: boolean }>) =>
    apiFetch<FormSchemaDetail>(`/api/form-schemas/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  // Druckvorschau als PDF; mit submission_id echte Werte, sonst Beispieldaten.
  vorschauPdf: (schemaId: string, viewId: string, submissionId?: string) =>
    apiFetchBlob(
      `/api/form-schemas/${schemaId}/views/${viewId}/vorschau-pdf${submissionId ? `?submission_id=${submissionId}` : ""}`,
    ),

  createGroup: (
    schemaId: string,
    body: { key: string; label?: Record<string, string>; repeatable?: boolean; min_items?: number | null; max_items?: number | null; reihenfolge?: number },
  ) => apiFetch<FormGroup>(`/api/form-schemas/${schemaId}/groups`, { method: "POST", body: JSON.stringify(body) }),
  updateGroup: (schemaId: string, groupId: string, body: Partial<FormGroup>) =>
    apiFetch<FormGroup>(`/api/form-schemas/${schemaId}/groups/${groupId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteGroup: (schemaId: string, groupId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/groups/${groupId}`, { method: "DELETE" }),

  createField: (
    schemaId: string,
    body: {
      key: string;
      feld_typ: FormFeldTyp;
      label?: Record<string, string>;
      hilfetext?: string;
      pflichtfeld?: boolean;
      validation?: Record<string, unknown>;
      default_value?: unknown;
      optionen?: Record<string, unknown>;
      group_key?: string | null;
      datenquelle?: FormularfeldDatenquelle | null;
      reihenfolge?: number;
    },
  ) => apiFetch<FormField>(`/api/form-schemas/${schemaId}/fields`, { method: "POST", body: JSON.stringify(body) }),
  updateField: (schemaId: string, fieldId: string, body: Partial<FormField>) =>
    apiFetch<FormField>(`/api/form-schemas/${schemaId}/fields/${fieldId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteField: (schemaId: string, fieldId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/fields/${fieldId}`, { method: "DELETE" }),

  listViews: (schemaId: string) => apiFetch<FormView[]>(`/api/form-schemas/${schemaId}/views`),
  createView: (schemaId: string, body: { type: FormViewTyp; name: string; konfiguration?: Record<string, unknown> }) =>
    apiFetch<FormView>(`/api/form-schemas/${schemaId}/views`, { method: "POST", body: JSON.stringify(body) }),
  getView: (schemaId: string, viewId: string, submissionId?: string) =>
    apiFetch<FormViewResolved>(
      `/api/form-schemas/${schemaId}/views/${viewId}${submissionId ? `?submission_id=${submissionId}` : ""}`,
    ),
  updateView: (schemaId: string, viewId: string, body: Partial<{ name: string; konfiguration: Record<string, unknown> }>) =>
    apiFetch<FormView>(`/api/form-schemas/${schemaId}/views/${viewId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteView: (schemaId: string, viewId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/views/${viewId}`, { method: "DELETE" }),
  replaceLayouts: (schemaId: string, viewId: string, layouts: FormViewFieldLayout[] | Omit<FormViewFieldLayout, "id">[]) =>
    apiFetch<FormViewFieldLayout[]>(`/api/form-schemas/${schemaId}/views/${viewId}/layouts`, {
      method: "PUT",
      body: JSON.stringify(layouts),
    }),

  createElement: (
    schemaId: string,
    viewId: string,
    body: {
      type: FormPraesentationsTyp;
      inhalt?: Record<string, unknown>;
      reihenfolge?: number;
      seite?: number;
      x_mm?: number | null;
      y_mm?: number | null;
      breite_mm?: number | null;
      hoehe_mm?: number | null;
    },
  ) =>
    apiFetch<FormPresentationElement>(`/api/form-schemas/${schemaId}/views/${viewId}/elements`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateElement: (schemaId: string, viewId: string, elementId: string, body: Partial<FormPresentationElement>) =>
    apiFetch<FormPresentationElement>(`/api/form-schemas/${schemaId}/views/${viewId}/elements/${elementId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteElement: (schemaId: string, viewId: string, elementId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/views/${viewId}/elements/${elementId}`, { method: "DELETE" }),

  listRules: (schemaId: string) => apiFetch<FormLogicRule[]>(`/api/form-schemas/${schemaId}/rules`),
  createRule: (
    schemaId: string,
    body: { view_id?: string | null; target_key: string; effect: FormLogicEffekt; condition: unknown; value?: unknown; reihenfolge?: number },
  ) => apiFetch<FormLogicRule>(`/api/form-schemas/${schemaId}/rules`, { method: "POST", body: JSON.stringify(body) }),
  updateRule: (schemaId: string, ruleId: string, body: Partial<FormLogicRule>) =>
    apiFetch<FormLogicRule>(`/api/form-schemas/${schemaId}/rules/${ruleId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteRule: (schemaId: string, ruleId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/rules/${ruleId}`, { method: "DELETE" }),

  createZuordnung: (schemaId: string, body: { leistungstyp: Leistungstyp; pflicht_vor_abschluss?: boolean }) =>
    apiFetch<FormAuftragstypZuordnungV2>(`/api/form-schemas/${schemaId}/zuordnungen`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateZuordnung: (schemaId: string, zuordnungId: string, pflichtVorAbschluss: boolean) =>
    apiFetch<FormAuftragstypZuordnungV2>(`/api/form-schemas/${schemaId}/zuordnungen/${zuordnungId}`, {
      method: "PATCH",
      body: JSON.stringify({ pflicht_vor_abschluss: pflichtVorAbschluss }),
    }),
  deleteZuordnung: (schemaId: string, zuordnungId: string) =>
    apiFetch<void>(`/api/form-schemas/${schemaId}/zuordnungen/${zuordnungId}`, { method: "DELETE" }),
};

// Mandanten-eigene Symbol-Bibliothek fuer den Feldtyp "foto_plan" (siehe
// PlanSymbolePage.tsx + FormBuilderCanvas.tsx-Inspector).
export const planSymboleApi = {
  list: () => apiFetch<PlanSymbol[]>("/api/plan-symbole"),
  upload: (file: Blob, name: string, filename = "symbol.png") => {
    const formData = new FormData();
    formData.append("file", file, filename);
    formData.append("name", name);
    return apiFetchForm<PlanSymbol>("/api/plan-symbole", formData);
  },
  rename: (symbolId: string, name: string) =>
    apiFetch<PlanSymbol>(`/api/plan-symbole/${symbolId}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  remove: (symbolId: string) => apiFetch<void>(`/api/plan-symbole/${symbolId}`, { method: "DELETE" }),
};

export const formSubmissionsApi = {
  verfuegbar: (vorgangId: string) =>
    apiFetch<FormSchemaVerfuegbar[]>(`/api/form-submissions/verfuegbar?vorgang_id=${vorgangId}`),
  list: (vorgangId: string) => apiFetch<FormSubmission[]>(`/api/form-submissions?vorgang_id=${vorgangId}`),
  // Alle Protokolle ueber alle (fuer den Nutzer sichtbaren) Vorgaenge, 100 je Seite.
  uebersicht: (params: FormSubmissionUebersichtParams = {}) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== "");
    const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
    return apiFetch<{ eintraege: FormSubmissionUebersicht[]; gesamt: number }>(
      `/api/form-submissions/uebersicht${qs ? `?${qs}` : ""}`,
    );
  },
  start: (vorgangId: string, schemaId: string) =>
    apiFetch<FormSubmission>(`/api/form-submissions?vorgang_id=${vorgangId}`, {
      method: "POST",
      body: JSON.stringify({ schema_id: schemaId }),
    }),
  get: (id: string) => apiFetch<FormSubmission>(`/api/form-submissions/${id}`),
  anlagen: (id: string) => apiFetch<SubmissionAnlagen>(`/api/form-submissions/${id}/anlagen`),
  updateValues: (id: string, values: Record<string, unknown>) =>
    apiFetch<FormSubmission>(`/api/form-submissions/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ values }),
    }),
  setKundensichtbar: (id: string, kundensichtbar: boolean) =>
    apiFetch<FormSubmission>(`/api/form-submissions/${id}/kundensichtbar`, {
      method: "PATCH",
      body: JSON.stringify({ kundensichtbar }),
    }),
  abschliessen: (id: string) => apiFetch<FormSubmission>(`/api/form-submissions/${id}/abschliessen`, { method: "POST" }),
  remove: (id: string) => apiFetch<void>(`/api/form-submissions/${id}`, { method: "DELETE" }),
  pdf: (id: string, viewId?: string) =>
    apiFetchBlob(`/api/form-submissions/${id}/pdf${viewId ? `?view_id=${viewId}` : ""}`),
  uploadDatei: (id: string, fieldKey: string, file: Blob, filename: string) => {
    const formData = new FormData();
    formData.append("file", file, filename);
    return apiFetchForm<{ field_key: string; key: string; content_type: string; size: number; url: string; filename: string | null }>(
      `/api/form-submissions/${id}/dateien?field_key=${encodeURIComponent(fieldKey)}`,
      formData,
    );
  },
};

export const statistikApi = {
  vorgangKennzahlen: (filter: { projekt_id?: string; von?: string; bis?: string } = {}) => {
    const entries = Object.entries(filter).filter(([, v]) => v);
    const qs = new URLSearchParams(entries as [string, string][]).toString();
    return apiFetch<VorgangKennzahlen>(`/api/statistik/vorgang-kennzahlen${qs ? `?${qs}` : ""}`);
  },
};

export const arbeitszeitApi = {
  soll: (userId?: string) =>
    apiFetch<ArbeitszeitSoll[]>(`/api/arbeitszeit/soll${userId ? `?user_id=${userId}` : ""}`),
  sollSetzen: (userId: string, body: ArbeitszeitSollSetzen) =>
    apiFetch<ArbeitszeitSoll>(`/api/arbeitszeit/soll/${userId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  feiertage: (jahr: number) => apiFetch<Feiertag[]>(`/api/arbeitszeit/feiertage?jahr=${jahr}`),
  feiertagAnlegen: (body: { datum: string; bezeichnung: string }) =>
    apiFetch<Feiertag>("/api/arbeitszeit/feiertage", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  feiertagLoeschen: (id: string) =>
    apiFetch<void>(`/api/arbeitszeit/feiertage/${id}`, { method: "DELETE" }),
  feiertageGenerieren: (jahr: number) =>
    apiFetch<FeiertageGenerierenErgebnis>("/api/arbeitszeit/feiertage/generieren", {
      method: "POST",
      body: JSON.stringify({ jahr }),
    }),
  bundesland: () => apiFetch<{ bundesland: Bundesland | null }>("/api/arbeitszeit/bundesland"),
  bundeslandSetzen: (bundesland: Bundesland | null) =>
    apiFetch<{ bundesland: Bundesland | null }>("/api/arbeitszeit/bundesland", {
      method: "PATCH",
      body: JSON.stringify({ bundesland }),
    }),
  saldo: (params: { von: string; bis: string; user_id?: string }) => {
    const qs = new URLSearchParams(params as Record<string, string>).toString();
    return apiFetch<Saldo>(`/api/arbeitszeit/saldo?${qs}`);
  },
};

export const zeiterfassungApi = {
  laufend: () => apiFetch<Zeiterfassung | null>("/api/zeiterfassung/laufend"),
  start: (vorgangId: string, taetigkeit?: string) =>
    apiFetch<Zeiterfassung>("/api/zeiterfassung/start", {
      method: "POST",
      body: JSON.stringify({ vorgang_id: vorgangId, taetigkeit }),
    }),
  // ende_at/grund nur wirksam beim Beenden EINES FREMDEN Timers (Recht
  // "Zeiten buchen" nötig) -- beim eigenen Timer werden beide ignoriert.
  stop: (id: string, body?: { ende_at?: string; grund?: string }) =>
    apiFetch<Zeiterfassung>(`/api/zeiterfassung/${id}/stop`, {
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    }),
  list: (vorgangId: string) =>
    apiFetch<Zeiterfassung[]>(`/api/zeiterfassung?vorgang_id=${vorgangId}`),
  listFuerZeitraum: (params: {
    techniker_id?: string;
    von?: string;
    bis?: string;
    buchungsstatus?: string;
    // Fuer die Seite "Zeiten buchen" (docs/konzepte/ZEITERFASSUNG.md
    // Abschnitt 7.3) -- siehe list_zeiterfassung in
    // backend/app/api/routes/zeiterfassung.py.
    kunde_id?: string;
    auftrag_id?: string;
    projekt_id?: string;
    laufend?: boolean;
    vermerkt_aelter_als_tage?: number;
  }) => {
    const entries = Object.entries(params).filter(([, v]) => v !== undefined) as [string, string | number | boolean][];
    const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
    return apiFetch<Zeiterfassung[]>(`/api/zeiterfassung${qs ? `?${qs}` : ""}`);
  },
  statistik: (technikerId?: string) =>
    apiFetch<ZeiterfassungStatistik>(
      `/api/zeiterfassung/statistik${technikerId ? `?techniker_id=${technikerId}` : ""}`
    ),
  // "Zeit"-Block im Auftrag-/Projekt-Panel (Stufe 4) -- genau eines der
  // beiden Felder angeben.
  summen: (filter: { auftrag_id: string } | { projekt_id: string }) =>
    apiFetch<ZeiterfassungSummenNachStatus>(
      `/api/zeiterfassung/summen?${new URLSearchParams(filter).toString()}`
    ),
  wochenzettelPdf: (wocheStart: string, technikerId?: string) =>
    apiFetchBlob(
      `/api/zeiterfassung/wochenzettel-pdf?woche_start=${wocheStart}${
        technikerId ? `&techniker_id=${technikerId}` : ""
      }`
    ),
  manuellErfassen: (body: {
    start_at: string;
    ende_at: string;
    kategorie: ZeiterfassungKategorie;
    vorgang_id?: string;
    taetigkeit?: string;
    abrechenbar?: boolean;
    lv_position_id?: string;
    // Nur mit dem Recht "Zeiten buchen" wirksam ("für andere nachtragen").
    techniker_id?: string;
    // Nur bei kategorie="fahrzeit" erlaubt (Stufe 3).
    km?: string;
    fahrzeug_id?: string;
  }) =>
    apiFetch<Zeiterfassung>("/api/zeiterfassung/manuell", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  aktualisieren: (
    id: string,
    body: Partial<{
      start_at: string;
      ende_at: string;
      kategorie: ZeiterfassungKategorie;
      vorgang_id: string | null;
      taetigkeit: string;
      abrechenbar: boolean;
      lv_position_id: string | null;
      km: string | null;
      fahrzeug_id: string | null;
      // Pflicht beim Bearbeiten eines fremden Eintrags (Recht "Zeiten buchen").
      grund: string;
    }>
  ) => apiFetch<Zeiterfassung>(`/api/zeiterfassung/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  loeschen: (id: string, grund?: string) =>
    apiFetch<void>(`/api/zeiterfassung/${id}${grund ? `?grund=${encodeURIComponent(grund)}` : ""}`, {
      method: "DELETE",
    }),
  // Buchungsablauf (docs/konzepte/ZEITERFASSUNG.md, Abschnitt 6.1) -- jeweils
  // alles oder nichts über die übergebene ID-Liste.
  vormerken: (ids: string[]) =>
    apiFetch<Zeiterfassung[]>("/api/zeiterfassung/vormerken", { method: "POST", body: JSON.stringify({ ids }) }),
  vormerkungZurueckziehen: (ids: string[]) =>
    apiFetch<Zeiterfassung[]>("/api/zeiterfassung/vormerkung-zurueckziehen", {
      method: "POST",
      body: JSON.stringify({ ids }),
    }),
  buchen: (ids: string[]) =>
    apiFetch<Zeiterfassung[]>("/api/zeiterfassung/buchen", { method: "POST", body: JSON.stringify({ ids }) }),
  buchungStornieren: (ids: string[], grund: string) =>
    apiFetch<Zeiterfassung[]>("/api/zeiterfassung/buchung-stornieren", {
      method: "POST",
      body: JSON.stringify({ ids, grund }),
    }),
  verlauf: (id: string) => apiFetch<ZeiterfassungAenderung[]>(`/api/zeiterfassung/${id}/verlauf`),
};

export const termineApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<Termin[]>(`/api/termine${qs ? `?${qs}` : ""}`);
  },
  create: (body: {
    vorgang_id: string;
    techniker_id: string;
    titel: string;
    start_at: string;
    ende_at: string;
    notiz?: string;
    fahrzeit_minuten?: number | null;
    pause_minuten?: number | null;
  }) => apiFetch<TerminCreateResult>("/api/termine", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<
      Pick<
        Termin,
        | "titel"
        | "techniker_id"
        | "start_at"
        | "ende_at"
        | "status"
        | "notiz"
        | "fahrzeit_minuten"
        | "pause_minuten"
      >
    >,
  ) =>
    apiFetch<TerminCreateResult>(`/api/termine/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/termine/${id}`, { method: "DELETE" }),
};

export const pruefzyklenApi = {
  list: (anlageId?: string) =>
    apiFetch<Pruefzyklus[]>(`/api/pruefzyklen${anlageId ? `?anlage_id=${anlageId}` : ""}`),
  create: (body: {
    anlage_id: string;
    bezeichnung: string;
    intervall_wert: number;
    intervall_einheit: PruefzyklusEinheit;
    letzte_pruefung_am?: string;
  }) => apiFetch<Pruefzyklus>("/api/pruefzyklen", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<
      Pick<Pruefzyklus, "bezeichnung" | "intervall_wert" | "intervall_einheit" | "letzte_pruefung_am" | "aktiv">
    >,
  ) =>
    apiFetch<Pruefzyklus>(`/api/pruefzyklen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/pruefzyklen/${id}`, { method: "DELETE" }),
};

export const inventurzyklenApi = {
  list: (lagerId?: string) =>
    apiFetch<InventurZyklus[]>(`/api/inventurzyklen${lagerId ? `?lager_id=${lagerId}` : ""}`),
  create: (body: { lager_id: string; intervall_tage: number; naechste_inventur_am?: string }) =>
    apiFetch<InventurZyklus>("/api/inventurzyklen", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<
      Pick<InventurZyklus, "intervall_tage" | "letzte_inventur_am" | "naechste_inventur_am" | "aktiv">
    >,
  ) =>
    apiFetch<InventurZyklus>(`/api/inventurzyklen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/inventurzyklen/${id}`, { method: "DELETE" }),
};

export const fahrzeugZuweisungenApi = {
  uebersicht: () =>
    apiFetch<FahrzeugZuweisungUebersicht[]>("/api/fahrzeug-zuweisungen"),
  mir: () => apiFetch<Anlage | null>("/api/fahrzeug-zuweisungen/mir"),
  setzen: (userId: string, anlageId: string | null) =>
    apiFetch<Anlage | null>(`/api/fahrzeug-zuweisungen/${userId}`, {
      method: "PUT",
      body: JSON.stringify({ anlage_id: anlageId }),
    }),
};

export const pruefmittelApi = {
  list: (zugewiesenAn?: string) =>
    apiFetch<Pruefmittel[]>(`/api/pruefmittel${zugewiesenAn ? `?zugewiesen_an=${zugewiesenAn}` : ""}`),
  create: (body: {
    bezeichnung: string;
    seriennummer?: string;
    zugewiesen_an?: string | null;
    kalibrierintervall_monate: number;
    letzte_kalibrierung_am?: string;
  }) => apiFetch<Pruefmittel>("/api/pruefmittel", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<
      Pick<
        Pruefmittel,
        "bezeichnung" | "seriennummer" | "zugewiesen_an" | "kalibrierintervall_monate" | "letzte_kalibrierung_am" | "status"
      >
    >,
  ) =>
    apiFetch<Pruefmittel>(`/api/pruefmittel/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/pruefmittel/${id}`, { method: "DELETE" }),
};

export const maengelApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<Mangel[]>(`/api/maengel${qs ? `?${qs}` : ""}`);
  },
  create: (body: { vorgang_id: string; anlage_id?: string | null; beschreibung: string; schweregrad?: string }) =>
    apiFetch<Mangel>("/api/maengel", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<Pick<Mangel, "beschreibung" | "schweregrad" | "status">>) =>
    apiFetch<Mangel>(`/api/maengel/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/maengel/${id}`, { method: "DELETE" }),
  protokollPdf: (vorgangId: string) => apiFetchBlob(`/api/maengel/protokoll/pdf?vorgang_id=${vorgangId}`),
};

export const angeboteApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<Angebot[]>(`/api/angebote${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Angebot>(`/api/angebote/${id}`),
  kennzahlen: () => apiFetch<AngebotKennzahlen>("/api/angebote/kennzahlen"),
  create: (body: {
    kunde_id: string;
    vorgang_id?: string | null;
    auftrag_id?: string | null;
    gueltig_bis?: string;
    mwst_satz?: AngebotMwstSatz;
  }) =>
    apiFetch<Angebot>("/api/angebote", { method: "POST", body: JSON.stringify(body) }),
  createFromMaengel: (mangelIds: string[], gueltigBis?: string) =>
    apiFetch<Angebot>("/api/angebote/from-maengel", {
      method: "POST",
      body: JSON.stringify({ mangel_ids: mangelIds, gueltig_bis: gueltigBis }),
    }),
  createFromMaterialBedarfe: (materialBedarfIds: string[], gueltigBis?: string) =>
    apiFetch<Angebot>("/api/angebote/from-material-bedarfe", {
      method: "POST",
      body: JSON.stringify({ material_bedarf_ids: materialBedarfIds, gueltig_bis: gueltigBis }),
    }),
  createFromVorgang: (vorgangId: string, gueltigBis?: string) =>
    apiFetch<Angebot>("/api/angebote/from-vorgang", {
      method: "POST",
      body: JSON.stringify({ vorgang_id: vorgangId, gueltig_bis: gueltigBis }),
    }),
  addPosition: (
    id: string,
    body: Pick<AngebotPosition, "beschreibung" | "menge" | "einheit" | "einzelpreis"> & {
      artikelnummer?: string;
      positionstyp?: AngebotPositionstyp;
      zeilentyp?: AngebotZeilentyp;
      ebene?: 1 | 2;
      einzelpreis_lohn?: string;
      einzelpreis_material?: string;
    },
  ) => apiFetch<Angebot>(`/api/angebote/${id}/positionen`, { method: "POST", body: JSON.stringify(body) }),
  positionenAusLv: (
    id: string,
    body: { lv_id: string; eintraege: AngebotAusLvEintrag[]; mit_gliederung: boolean },
  ) => apiFetch<Angebot>(`/api/angebote/${id}/positionen/aus-lv`, { method: "POST", body: JSON.stringify(body) }),
  updatePosition: (id: string, positionId: string, body: AngebotPositionUpdate) =>
    apiFetch<Angebot>(`/api/angebote/${id}/positionen/${positionId}`, { method: "PATCH", body: JSON.stringify(body) }),
  removePosition: (id: string, positionId: string) =>
    apiFetch<Angebot>(`/api/angebote/${id}/positionen/${positionId}`, { method: "DELETE" }),
  positionenNeuOrdnen: (id: string, positionIds: string[]) =>
    apiFetch<Angebot>(`/api/angebote/${id}/positionen/neu-ordnen`, {
      method: "POST",
      body: JSON.stringify({ position_ids: positionIds }),
    }),
  updateStatus: (id: string, status: string) =>
    apiFetch<Angebot>(`/api/angebote/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  update: (
    id: string,
    body: {
      gueltig_bis?: string;
      mwst_satz?: AngebotMwstSatz;
      kunden_referenz?: string | null;
      leistungsort?: Leistungsort | null;
    },
  ) =>
    apiFetch<Angebot>(`/api/angebote/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/angebote/${id}`, { method: "DELETE" }),
  pdf: (id: string) => apiFetchBlob(`/api/angebote/${id}/pdf`),
  emails: (id: string) => apiFetch<EmailLog[]>(`/api/angebote/${id}/emails`),
  sendEmail: (id: string, body: { empfaenger: string; betreff?: string; inhalt?: string }) =>
    apiFetch<EmailLog>(`/api/angebote/${id}/email`, { method: "POST", body: JSON.stringify(body) }),
};

// Baut einen Query-String aus dem RechnungenFilter -- status ist ein Array
// (wiederholbarer Query-Param, das Backend liest ihn per FastAPI list[str]),
// alle anderen Felder sind einfache Werte. undefined/leere Werte werden
// weggelassen statt als "undefined" mitgeschickt.
function rechnungenQueryString(filter: RechnungenFilter): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const v of value) qs.append(key, String(v));
    } else {
      qs.append(key, String(value));
    }
  }
  return qs.toString();
}

export const rechnungenApi = {
  list: (filter: RechnungenFilter = {}) => {
    const qs = rechnungenQueryString(filter);
    return apiFetch<RechnungListe>(`/api/rechnungen${qs ? `?${qs}` : ""}`);
  },
  exportCsv: (filter: RechnungenFilter = {}) => {
    const qs = rechnungenQueryString(filter);
    return apiFetchBlob(`/api/rechnungen/export/csv${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Rechnung>(`/api/rechnungen/${id}`),
  create: (body: {
    kunde_id: string;
    vorgang_id?: string | null;
    auftrag_id?: string | null;
    betrag_netto?: string;
    faellig_am?: string;
    leistungsdatum?: string;
    positionen?: Pick<RechnungPosition, "beschreibung" | "menge" | "einheit" | "einzelpreis">[];
    rechnungsart?: "rechnung" | "abschlag";
  }) => apiFetch<Rechnung>("/api/rechnungen", { method: "POST", body: JSON.stringify(body) }),
  ausAngebot: (body: RechnungAusAngebotCreate) =>
    apiFetch<Rechnung>("/api/rechnungen/aus-angebot", { method: "POST", body: JSON.stringify(body) }),
  abschlaegeAnrechnen: (id: string, abschlagRechnungIds?: string[]) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/abschlaege-anrechnen`, {
      method: "POST",
      body: JSON.stringify(abschlagRechnungIds ? { abschlag_rechnung_ids: abschlagRechnungIds } : {}),
    }),
  gutschrift: (id: string, body: RechnungGutschriftCreate) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/gutschrift`, { method: "POST", body: JSON.stringify(body) }),
  addPosition: (
    id: string,
    body: Pick<RechnungPosition, "beschreibung" | "menge" | "einheit" | "einzelpreis"> & {
      quelle?: RechnungPositionQuelle;
      lv_position_id?: string | null;
      material_id?: string | null;
      zeilentyp?: RechnungZeilentyp;
      ebene?: 1 | 2;
    } & Partial<RechnungSteuerFelder>,
  ) => apiFetch<Rechnung>(`/api/rechnungen/${id}/positionen`, { method: "POST", body: JSON.stringify(body) }),
  removePosition: (id: string, positionId: string) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/positionen/${positionId}`, { method: "DELETE" }),
  updatePosition: (
    id: string,
    positionId: string,
    // menge/einheit nur an freien Positionen (quelle null), ebene nur an Titeln.
    body: { beschreibung?: string; einzelpreis?: string; menge?: string; einheit?: string; ebene?: 1 | 2 } & Partial<RechnungSteuerFelder>,
  ) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/positionen/${positionId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  abrechenbareVorgaenge: (kundeId: string) =>
    apiFetch<AbrechenbarerVorgang[]>(`/api/rechnungen/abrechenbare-vorgaenge?kunde_id=${encodeURIComponent(kundeId)}`),
  abrechenbareVorgaengeImAuftrag: (auftragId: string) =>
    apiFetch<AbrechenbarerVorgang[]>(`/api/rechnungen/abrechenbare-vorgaenge?auftrag_id=${encodeURIComponent(auftragId)}`),
  ausAuftrag: (body: RechnungAusAuftragCreate) =>
    apiFetch<Rechnung>("/api/rechnungen/aus-auftrag", { method: "POST", body: JSON.stringify(body) }),
  abrechenbareAuftraege: () => apiFetch<AbrechenbarerAuftrag[]>("/api/rechnungen/abrechenbare-auftraege"),
  kennzahlen: () => apiFetch<RechnungKennzahlen>("/api/rechnungen/kennzahlen"),
  positionenNeuOrdnen: (id: string, positionIds: string[]) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/positionen/neu-ordnen`, {
      method: "POST",
      body: JSON.stringify({ position_ids: positionIds }),
    }),
  pruefung: (id: string) => apiFetch<RechnungPruefung>(`/api/rechnungen/${id}/pruefung`),
  positionssuche: (q: string, kundeId?: string) => {
    const qs = new URLSearchParams({ q });
    if (kundeId) qs.set("kunde_id", kundeId);
    return apiFetch<PositionsTreffer[]>(`/api/rechnungen/positionssuche?${qs.toString()}`);
  },
  updateStatus: (id: string, status: string) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  // Nur im Entwurf; null leert das Feld.
  updateKopf: (
    id: string,
    body: {
      kunden_referenz?: string | null;
      leistungsort?: Leistungsort | null;
      leistungsdatum?: string;
      faellig_am?: string;
    },
  ) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  storno: (id: string) => apiFetch<Rechnung>(`/api/rechnungen/${id}/storno`, { method: "POST" }),
  remove: (id: string) => apiFetch<void>(`/api/rechnungen/${id}`, { method: "DELETE" }),
  pdf: (id: string) => apiFetchBlob(`/api/rechnungen/${id}/pdf`),
  xml: (id: string) => apiFetchBlob(`/api/rechnungen/${id}/xml`),
  emails: (id: string) => apiFetch<EmailLog[]>(`/api/rechnungen/${id}/emails`),
  sendEmail: (id: string, body: { empfaenger: string; betreff?: string; inhalt?: string }) =>
    apiFetch<EmailLog>(`/api/rechnungen/${id}/email`, { method: "POST", body: JSON.stringify(body) }),
  addZahlung: (id: string, body: RechnungZahlungCreate) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/zahlungen`, { method: "POST", body: JSON.stringify(body) }),
  stornoZahlung: (id: string, zahlungId: string) =>
    apiFetch<Rechnung>(`/api/rechnungen/${id}/zahlungen/${zahlungId}/storno`, { method: "POST" }),
  vorgangVorschlaege: (id: string, vorgangId: string) =>
    apiFetch<RechnungPositionVorschlag[]>(`/api/rechnungen/${id}/vorgaenge/${vorgangId}/vorschlaege`),
  vorgangUebernehmen: (
    id: string,
    body: {
      vorgang_id: string;
      stundensatz: string;
      auswahl: { quelle: RechnungPositionQuelle; lv_position_id?: string | null; material_id?: string | null }[];
    },
  ) => apiFetch<Rechnung>(`/api/rechnungen/${id}/vorgaenge`, { method: "POST", body: JSON.stringify(body) }),
  positionsvorschlaege: (id: string) =>
    apiFetch<RechnungPositionVorschlag[]>(`/api/rechnungen/${id}/positionsvorschlaege`),
};

export const eingangsrechnungenApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<Eingangsrechnung[]>(`/api/eingangsrechnungen${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<Eingangsrechnung>(`/api/eingangsrechnungen/${id}`),
  create: (body: {
    lieferant_id?: string | null;
    lieferant_name?: string;
    vorgang_id?: string | null;
    rechnungsnummer_lieferant: string;
    rechnungsdatum: string;
    faellig_am?: string;
    betrag_netto?: string;
    skonto_prozent?: string;
    skonto_tage?: number;
    kategorie?: string;
    notiz?: string;
    positionen?: Pick<EingangsrechnungPosition, "beschreibung" | "menge" | "einheit" | "einzelpreis">[];
  }) => apiFetch<Eingangsrechnung>("/api/eingangsrechnungen", { method: "POST", body: JSON.stringify(body) }),
  addPosition: (
    id: string,
    body: Pick<EingangsrechnungPosition, "beschreibung" | "menge" | "einheit" | "einzelpreis">,
  ) =>
    apiFetch<Eingangsrechnung>(`/api/eingangsrechnungen/${id}/positionen`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  addZahlung: (id: string, body: { betrag: string; datum?: string }) =>
    apiFetch<Eingangsrechnung>(`/api/eingangsrechnungen/${id}/zahlungen`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: {
      status?: string;
      lieferant_id?: string | null;
      lieferant_name?: string;
      rechnungsnummer_lieferant?: string;
      rechnungsdatum?: string;
      betrag_netto?: string;
      faellig_am?: string;
      skonto_prozent?: string;
      skonto_tage?: number;
      kategorie?: string;
      notiz?: string;
    },
  ) => apiFetch<Eingangsrechnung>(`/api/eingangsrechnungen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/eingangsrechnungen/${id}`, { method: "DELETE" }),
  belegUpload: (id: string, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetchForm<Eingangsrechnung>(`/api/eingangsrechnungen/${id}/beleg`, formData);
  },
  belegUrl: (id: string) => apiFetch<EingangsrechnungBelegUrl>(`/api/eingangsrechnungen/${id}/beleg-url`),
  eRechnungImport: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetchForm<Eingangsrechnung>("/api/eingangsrechnungen/e-rechnung", formData);
  },
  xmlUrl: (id: string) => apiFetch<EingangsrechnungBelegUrl>(`/api/eingangsrechnungen/${id}/xml-url`),
  belegRemove: (id: string) =>
    apiFetch<Eingangsrechnung>(`/api/eingangsrechnungen/${id}/beleg`, { method: "DELETE" }),
};

export const tagsApi = {
  list: () => apiFetch<Tag[]>("/api/tags"),
  create: (label: string) =>
    apiFetch<Tag>("/api/tags", { method: "POST", body: JSON.stringify({ label }) }),
  assignments: (entityType: TagEntityType, entityId: string) =>
    apiFetch<TagAssignment[]>(
      `/api/tags/assignments?entity_type=${entityType}&entity_id=${entityId}`,
    ),
  assign: (tagId: string, entityType: TagEntityType, entityId: string) =>
    apiFetch<TagAssignment>(`/api/tags/${tagId}/assignments`, {
      method: "POST",
      body: JSON.stringify({ entity_type: entityType, entity_id: entityId }),
    }),
  unassign: (tagId: string, entityType: TagEntityType, entityId: string) =>
    apiFetch<void>(
      `/api/tags/${tagId}/assignments?entity_type=${entityType}&entity_id=${entityId}`,
      { method: "DELETE" },
    ),
};

export const highlightsApi = {
  list: () => apiFetch<Highlight[]>("/api/highlights"),
  create: (vorgangEventId: number, titel?: string) =>
    apiFetch<Highlight>("/api/highlights", {
      method: "POST",
      body: JSON.stringify({ vorgang_event_id: vorgangEventId, titel }),
    }),
  remove: (id: string) => apiFetch<void>(`/api/highlights/${id}`, { method: "DELETE" }),
};

export const materialApi = {
  list: (lagerId?: string) =>
    apiFetch<Material[]>(`/api/material${lagerId ? `?lager_id=${lagerId}` : ""}`),
  get: (id: string) => apiFetch<Material>(`/api/material/${id}`),
  create: (body: {
    bezeichnung: string;
    einheit?: string;
    mindestbestand?: string;
    einzelpreis?: string;
    lieferant_id?: string;
    artikelnummer?: string;
    bestell_url?: string;
    lager_id?: string;
    menge?: string;
  }) => apiFetch<Material>("/api/material", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: Partial<
      Pick<
        Material,
        "bezeichnung" | "einheit" | "mindestbestand" | "einzelpreis" | "lieferant_id" | "artikelnummer" | "bestell_url"
      >
    >,
  ) => apiFetch<Material>(`/api/material/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  bestandSetzen: (materialId: string, lagerId: string, menge: string) =>
    apiFetch<Material>(`/api/material/${materialId}/bestand/${lagerId}`, {
      method: "PUT",
      body: JSON.stringify({ menge }),
    }),
  umlagern: (materialId: string, vonLagerId: string, nachLagerId: string, menge: string) =>
    apiFetch<Material>(`/api/material/${materialId}/umlagern`, {
      method: "POST",
      body: JSON.stringify({ von_lager_id: vonLagerId, nach_lager_id: nachLagerId, menge }),
    }),
  bewegungen: (materialId: string) =>
    apiFetch<MaterialBewegung[]>(`/api/material/${materialId}/bewegungen`),
  verwendungen: (vorgangId: string) =>
    apiFetch<MaterialVerwendungMitDetails[]>(`/api/material/verwendungen?vorgang_id=${vorgangId}`),
  verwenden: (materialId: string, vorgangId: string, lagerId: string, menge: string) =>
    apiFetch<MaterialVerwendung>(`/api/material/${materialId}/verwendung`, {
      method: "POST",
      body: JSON.stringify({ vorgang_id: vorgangId, lager_id: lagerId, menge }),
    }),
  remove: (id: string) => apiFetch<void>(`/api/material/${id}`, { method: "DELETE" }),
};

interface LvSchreibbareFelder {
  name: string;
  beschreibung?: string | null;
  kunden_ids?: string[];
}

export const leistungsverzeichnisseApi = {
  list: () => apiFetch<Leistungsverzeichnis[]>("/api/leistungsverzeichnisse"),
  get: (id: string) => apiFetch<Leistungsverzeichnis>(`/api/leistungsverzeichnisse/${id}`),
  create: (body: LvSchreibbareFelder) =>
    apiFetch<Leistungsverzeichnis>("/api/leistungsverzeichnisse", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (id: string, body: Partial<LvSchreibbareFelder>) =>
    apiFetch<Leistungsverzeichnis>(`/api/leistungsverzeichnisse/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/leistungsverzeichnisse/${id}`, { method: "DELETE" }),
  duplizieren: (id: string) =>
    apiFetch<Leistungsverzeichnis>(`/api/leistungsverzeichnisse/${id}/duplizieren`, { method: "POST" }),
};

interface LvPositionSchreibbarePfelder {
  leistungsverzeichnis_id?: string;
  eltern_position_id?: string;
  bezeichnung: string;
  einheit?: string;
  einzelpreis?: string;
  ist_stundensatz?: boolean;
  notiz?: string;
  kalkulationsmodus?: LvKalkulationsmodus;
  lohn_minuten?: number | null;
  lohn_stundensatz?: string | null;
  lohn_gemeinkosten_prozent?: string;
  material_posten?: (Omit<LvMaterialPosten, "material_id"> & { material_id?: string | null })[];
  material_aufschlag_prozent?: string;
  gewinn_wagnis_prozent?: string;
}

export const leistungsverzeichnisApi = {
  // Ohne Filter: ALLE eigenstaendigen Positionen des Mandanten. Mit
  // leistungsverzeichnisId: nur die Hauptpunkte dieses einen LV
  // (Verwaltungsseite). Mit kundeId: nur die fuer diesen Kunden anwendbaren
  // (aus allgemeinen LVs + ihm zugewiesenen LVs) -- siehe
  // app/api/routes/leistungsverzeichnis.py.
  list: (kundeId?: string, nurStundensaetze = false, leistungsverzeichnisId?: string) => {
    const params = new URLSearchParams();
    if (leistungsverzeichnisId) params.set("leistungsverzeichnis_id", leistungsverzeichnisId);
    else if (kundeId) params.set("kunde_id", kundeId);
    if (nurStundensaetze) params.set("nur_stundensaetze", "true");
    return apiFetch<LeistungsverzeichnisPosition[]>(`/api/leistungsverzeichnis?${params}`);
  },
  unterpunkte: (elternPositionId: string) =>
    apiFetch<LeistungsverzeichnisPosition[]>(
      `/api/leistungsverzeichnis?eltern_position_id=${elternPositionId}`,
    ),
  create: (body: LvPositionSchreibbarePfelder) =>
    apiFetch<LeistungsverzeichnisPosition>("/api/leistungsverzeichnis", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: Partial<Omit<LvPositionSchreibbarePfelder, "eltern_position_id" | "leistungsverzeichnis_id">>,
  ) =>
    apiFetch<LeistungsverzeichnisPosition>(`/api/leistungsverzeichnis/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  remove: (id: string) => apiFetch<void>(`/api/leistungsverzeichnis/${id}`, { method: "DELETE" }),
  verwendungen: (vorgangId: string) =>
    apiFetch<LeistungsverzeichnisVerwendungMitDetails[]>(
      `/api/leistungsverzeichnis/verwendungen?vorgang_id=${vorgangId}`
    ),
  verwenden: (lvPositionId: string, vorgangId: string, menge: string) =>
    apiFetch<LeistungsverzeichnisVerwendung>(`/api/leistungsverzeichnis/${lvPositionId}/verwendung`, {
      method: "POST",
      body: JSON.stringify({ vorgang_id: vorgangId, menge }),
    }),
  verwendungEntfernen: (verwendungId: string) =>
    apiFetch<void>(`/api/leistungsverzeichnis/verwendungen/${verwendungId}`, { method: "DELETE" }),
};

export const lieferantenApi = {
  list: () => apiFetch<Lieferant[]>("/api/lieferanten"),
  create: (body: { name: string; email?: string; telefon?: string; notiz?: string; kreditorenkonto?: string }) =>
    apiFetch<Lieferant>("/api/lieferanten", { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: Partial<Pick<Lieferant, "name" | "email" | "telefon" | "notiz">> & { kreditorenkonto?: string | null }) =>
    apiFetch<Lieferant>(`/api/lieferanten/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/lieferanten/${id}`, { method: "DELETE" }),
};

export const materialBedarfeApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<MaterialBedarfMitDetails[]>(`/api/material-bedarfe${qs ? `?${qs}` : ""}`);
  },
  create: (body: { material_id: string; vorgang_id: string; menge: string; notiz?: string; zweck?: MaterialBedarfZweck }) =>
    apiFetch<MaterialBedarf>("/api/material-bedarfe", { method: "POST", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/material-bedarfe/${id}`, { method: "DELETE" }),
};

export const bestellungenApi = {
  list: () => apiFetch<Bestellung[]>("/api/bestellungen"),
  get: (id: string) => apiFetch<Bestellung>(`/api/bestellungen/${id}`),
  createFromBedarfe: (materialBedarfIds: string[], lieferantId?: string, notiz?: string, liefertermin?: string) =>
    apiFetch<Bestellung>("/api/bestellungen/from-bedarfe", {
      method: "POST",
      body: JSON.stringify({ material_bedarf_ids: materialBedarfIds, lieferant_id: lieferantId, notiz, liefertermin: liefertermin || undefined }),
    }),
  update: (
    id: string,
    body: {
      status?: string;
      lieferant_id?: string | null;
      notiz?: string;
      liefertermin?: string | null;
      positionen_preise?: Record<string, string>;
    },
  ) => apiFetch<Bestellung>(`/api/bestellungen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/bestellungen/${id}`, { method: "DELETE" }),
  csv: (id: string) => apiFetchBlob(`/api/bestellungen/${id}/csv`),
  pdf: (id: string) => apiFetchBlob(`/api/bestellungen/${id}/pdf`),
  emails: (id: string) => apiFetch<EmailLog[]>(`/api/bestellungen/${id}/emails`),
  sendEmail: (id: string, body: { empfaenger: string; betreff?: string; inhalt?: string }) =>
    apiFetch<EmailLog>(`/api/bestellungen/${id}/email`, { method: "POST", body: JSON.stringify(body) }),
};

export const insightsApi = {
  get: () => apiFetch<Insights>("/api/insights"),
};

export const kennzahlenApi = {
  katalog: () => apiFetch<KennzahlDef[]>("/api/kennzahlen/katalog"),
  daten: ({ kennzahl, gruppierung = "gesamt", von, bis, vergleich_von, vergleich_bis }: KennzahlDatenParams) => {
    const query = new URLSearchParams({ kennzahl, gruppierung });
    // Leere Zeitraumparameter weglassen: "Stand heute"-Kennzahlen kennen keinen Zeitraum.
    for (const [name, wert] of Object.entries({ von, bis, vergleich_von, vergleich_bis })) {
      if (wert) query.set(name, wert);
    }
    return apiFetch<KennzahlDaten>(`/api/kennzahlen/daten?${query}`);
  },
  dashboards: () => apiFetch<KennzahlenDashboard[]>("/api/kennzahlen/dashboards"),
  dashboardAnlegen: (body: { name: string; layout: DashboardLayout; vorlage?: string | null; fuer_alle?: boolean }) =>
    apiFetch<KennzahlenDashboard>("/api/kennzahlen/dashboards", { method: "POST", body: JSON.stringify(body) }),
  dashboardAendern: (id: string, body: { name?: string; layout?: DashboardLayout; fuer_alle?: boolean }) =>
    apiFetch<KennzahlenDashboard>(`/api/kennzahlen/dashboards/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  dashboardLoeschen: (id: string) => apiFetch<void>(`/api/kennzahlen/dashboards/${id}`, { method: "DELETE" }),
  reihenfolge: (ids: string[]) =>
    apiFetch<void>("/api/kennzahlen/dashboards/reihenfolge", { method: "PUT", body: JSON.stringify({ ids }) }),
};

export const exportApi = {
  vorgaengeCsv: () => apiFetchBlob("/api/vorgaenge/export/csv"),
  zeiterfassungCsv: () => apiFetchBlob("/api/zeiterfassung/export/csv"),
  materialCsv: () => apiFetchBlob("/api/material/export/csv"),
  eingangsrechnungenCsv: () => apiFetchBlob("/api/eingangsrechnungen/export/csv"),
};

export const auswertungApi = {
  ustVa: (von: string, bis: string) =>
    apiFetch<UstVaBericht>(`/api/auswertung/ust-va?von=${von}&bis=${bis}`),
  datevExportCsv: (von: string, bis: string) =>
    apiFetchBlob(`/api/auswertung/datev-export?von=${von}&bis=${bis}`),
  offenePosten: () => apiFetch<OffenePostenBericht>("/api/auswertung/offene-posten"),
};

export const kundenportalZugaengeApi = {
  list: (kundeId: string) => apiFetch<KundenportalZugang[]>(`/api/kunden/${kundeId}/portal-zugaenge`),
  create: (kundeId: string, body: { email: string; password: string; name: string }) =>
    apiFetch<KundenportalZugang>(`/api/kunden/${kundeId}/portal-zugaenge`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    kundeId: string,
    zugangId: string,
    body: { name?: string; aktiv?: boolean; password?: string },
  ) =>
    apiFetch<KundenportalZugang>(`/api/kunden/${kundeId}/portal-zugaenge/${zugangId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
};

export const kundenportalAuthApi = {
  login: (email: string, password: string) =>
    kundenApiFetch<TokenPair>("/api/kundenportal/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  linkInfo: (portalSlug: string) =>
    kundenApiFetch<KundenportalLinkInfo>(
      `/api/kundenportal/auth/link/${encodeURIComponent(portalSlug)}`,
    ),
  linkLogoUrl: (portalSlug: string) =>
    kundenApiFetch<KundeLogoUrl>(
      `/api/kundenportal/auth/link/${encodeURIComponent(portalSlug)}/logo-url`,
    ),
  me: () => kundenApiFetch<CurrentKunde>("/api/kundenportal/auth/me"),
  passwortVergessen: (email: string) =>
    kundenApiFetch<void>("/api/kundenportal/auth/passwort-vergessen", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  passwortZuruecksetzen: (token: string, newPassword: string) =>
    kundenApiFetch<void>("/api/kundenportal/auth/passwort-zuruecksetzen", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  registrieren: (token: string, name: string, password: string) =>
    kundenApiFetch<TokenPair>("/api/kundenportal/auth/registrieren", {
      method: "POST",
      body: JSON.stringify({ token, name, password }),
    }),
};

export const rechtlichesApi = {
  get: (portalSlug?: string | null) =>
    apiFetch<Rechtliches>(
      portalSlug
        ? `/api/public/rechtliches?portal_slug=${encodeURIComponent(portalSlug)}`
        : "/api/public/rechtliches",
    ),
};

export const mandantEinstellungenApi = {
  get: () => apiFetch<MandantEinstellungen>("/api/mandant/einstellungen"),
  update: (body: {
    scheduler_stunde_utc?: number | null;
    wiedervorlage_standard_tage?: number | null;
    standard_lohn_gemeinkosten_prozent?: string;
    standard_gewinn_wagnis_prozent?: string;
    km_satz_netto?: string | null;
    fahrzeit_satz_netto?: string | null;
    fahrzeit_abrechnung?: FahrzeitAbrechnung;
    vor_ort_kontakte_anonymisieren_monate?: number;
    kostensatz_stunde?: string | null;
  }) =>
    apiFetch<MandantEinstellungen>("/api/mandant/einstellungen", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  firmendatenSpeichern: (firmendaten: MandantFirmendaten) =>
    apiFetch<MandantEinstellungen>("/api/mandant/einstellungen", {
      method: "PATCH",
      body: JSON.stringify({ firmendaten }),
    }),
  logoUpload: (file: File) => {
    const formData = new FormData();
    formData.append("file", file, file.name);
    return apiFetchForm<MandantEinstellungen>("/api/mandant/einstellungen/logo", formData);
  },
  logoRemove: () =>
    apiFetch<MandantEinstellungen>("/api/mandant/einstellungen/logo", { method: "DELETE" }),
  logoUrl: () => apiFetch<MandantLogoUrl>("/api/mandant/einstellungen/logo-url"),
};

export const navKategorienApi = {
  get: () => apiFetch<NavKategorienRead>("/api/nav-kategorien"),
  set: (body: NavKategorienRead) =>
    apiFetch<NavKategorienRead>("/api/nav-kategorien", { method: "PUT", body: JSON.stringify(body) }),
};

export const projekteApi = {
  list: (filter?: { vertrag_id?: string }) => {
    const qs = filter?.vertrag_id ? `?vertrag_id=${filter.vertrag_id}` : "";
    return apiFetch<Projekt[]>(`/api/projekte${qs}`);
  },
  get: (id: string) => apiFetch<Projekt>(`/api/projekte/${id}`),
  create: (body: {
    name: string;
    beschreibung?: string;
    vertrag_id?: string;
    kunde_id?: string | null;
    standort_id?: string | null;
    phase?: string;
    projektleiter_id?: string | null;
    start_am?: string | null;
    ende_am?: string | null;
    projektart?: string | null;
    /** Zeitplan, Boards und Ordner aus der Vorlage (Zeitplan ab start_am, sonst ab heute). */
    vorlage_id?: string | null;
    /** Legt gleich einen Auftrag mit dem Projektnamen an (Recht vorgaenge.erstellen). */
    erster_auftrag?: boolean;
  }) => apiFetch<Projekt>("/api/projekte", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: {
      name?: string;
      beschreibung?: string;
      archiviert?: boolean;
      vertrag_id?: string | null;
      kunde_id?: string | null;
      standort_id?: string | null;
      rechnung_an_kunde_id?: string | null;
      phase?: string;
      projektleiter_id?: string | null;
      start_am?: string | null;
      ende_am?: string | null;
      projektart?: string | null;
      budget_reserve?: string | null;
    },
  ) => apiFetch<Projekt>(`/api/projekte/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/projekte/${id}`, { method: "DELETE" }),
  spalten: (projektId: string) =>
    apiFetch<ProjektSpalte[]>(`/api/projekte/${projektId}/spalten`),
  createSpalte: (projektId: string, name: string) =>
    apiFetch<ProjektSpalte>(`/api/projekte/${projektId}/spalten`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  updateSpalte: (projektId: string, spalteId: string, body: { name?: string; reihenfolge?: number }) =>
    apiFetch<ProjektSpalte>(`/api/projekte/${projektId}/spalten/${spalteId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  removeSpalte: (projektId: string, spalteId: string) =>
    apiFetch<void>(`/api/projekte/${projektId}/spalten/${spalteId}`, { method: "DELETE" }),
};

// Gantt-Zeitplan eines Projekts: jeder mutierende Aufruf liefert den kompletten
// Zeitplan zurueck (das Backend verschiebt abhaengige Elemente selbst).
export const zeitplanApi = {
  get: (projektId: string, basisplanId?: string | null) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan${basisplanId ? `?basisplan_id=${encodeURIComponent(basisplanId)}` : ""}`),
  basisplaene: (projektId: string) => apiFetch<ZeitplanBasisplan[]>(`/api/projekte/${projektId}/zeitplan/basisplaene`),
  createBasisplan: (projektId: string, name: string) =>
    apiFetch<ZeitplanBasisplan>(`/api/projekte/${projektId}/zeitplan/basisplaene`, { method: "POST", body: JSON.stringify({ name }) }),
  removeBasisplan: (projektId: string, basisplanId: string) =>
    apiFetch<void>(`/api/projekte/${projektId}/zeitplan/basisplaene/${basisplanId}`, { method: "DELETE" }),
  straffen: (projektId: string, body: { phase_id: string | null; vorschau: boolean }) =>
    apiFetch<ZeitplanStraffenAntwort>(`/api/projekte/${projektId}/zeitplan/straffen`, { method: "POST", body: JSON.stringify(body) }),
  vorlageAnwenden: (projektId: string, body: { vorlage_id: string; start_am: string }) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/vorlage-anwenden`, { method: "POST", body: JSON.stringify(body) }),
  pdf: (projektId: string, basisplanId: string | null, kritischerPfad: boolean) =>
    apiFetchBlob(
      `/api/projekte/${projektId}/zeitplan/pdf?kritischer_pfad=${kritischerPfad}${basisplanId ? `&basisplan_id=${encodeURIComponent(basisplanId)}` : ""}`,
    ),
  createElement: (projektId: string, body: ZeitplanElementCreate) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/elemente`, { method: "POST", body: JSON.stringify(body) }),
  updateElement: (projektId: string, elementId: string, body: ZeitplanElementUpdate) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/elemente/${elementId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  removeElement: (projektId: string, elementId: string) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/elemente/${elementId}`, { method: "DELETE" }),
  createAbhaengigkeit: (
    projektId: string,
    body: { vorgaenger_id: string; nachfolger_id: string; versatz_tage?: number; art?: ZeitplanAbhaengigkeitArt },
  ) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/abhaengigkeiten`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateAbhaengigkeit: (projektId: string, depId: string, body: { art?: ZeitplanAbhaengigkeitArt; versatz_tage?: number }) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/abhaengigkeiten/${depId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  removeAbhaengigkeit: (projektId: string, depId: string) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/abhaengigkeiten/${depId}`, { method: "DELETE" }),
  updateEinstellungen: (projektId: string, body: { verschiebe_modus: ZeitplanVerschiebeModus }) =>
    apiFetch<Zeitplan>(`/api/projekte/${projektId}/zeitplan/einstellungen`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  auswahlVorgaenge: (projektId: string, q: string, limit = 30) =>
    apiFetch<ZeitplanVorgangAuswahl[]>(
      `/api/projekte/${projektId}/zeitplan/auswahl/vorgaenge?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),
  auswahlBestellungen: (projektId: string, q: string, limit = 30) =>
    apiFetch<ZeitplanBestellungRef[]>(
      `/api/projekte/${projektId}/zeitplan/auswahl/bestellungen?q=${encodeURIComponent(q)}&limit=${limit}`,
    ),
  /** Projekte, in denen der Nutzer mitarbeitet (Feld-App-Einstieg für Nutzer ohne projekte.sehen). */
  meine: () => apiFetch<MeinZeitplan[]>("/api/projekte/meine-zeitplaene"),
  antraege: (projektId: string, status?: ZeitplanAntragStatus) =>
    apiFetch<ZeitplanAntrag[]>(`/api/projekte/${projektId}/zeitplan/antraege${status ? `?status=${status}` : ""}`),
  createAntrag: (projektId: string, body: ZeitplanAntragCreate) =>
    apiFetch<ZeitplanAntrag>(`/api/projekte/${projektId}/zeitplan/antraege`, { method: "POST", body: JSON.stringify(body) }),
  antragAnnehmen: (projektId: string, antragId: string, antwort?: string) =>
    apiFetch<ZeitplanAntragEntscheidung>(`/api/projekte/${projektId}/zeitplan/antraege/${antragId}/annehmen`, {
      method: "POST",
      body: JSON.stringify({ antwort: antwort || null }),
    }),
  antragAblehnen: (projektId: string, antragId: string, antwort: string) =>
    apiFetch<ZeitplanAntragEntscheidung>(`/api/projekte/${projektId}/zeitplan/antraege/${antragId}/ablehnen`, {
      method: "POST",
      body: JSON.stringify({ antwort }),
    }),
  antragZurueckziehen: (projektId: string, antragId: string) =>
    apiFetch<ZeitplanAntragEntscheidung>(`/api/projekte/${projektId}/zeitplan/antraege/${antragId}/zurueckziehen`, {
      method: "POST",
    }),
};

export const projektVorlagenApi = {
  list: () => apiFetch<ProjektVorlage[]>("/api/projekt-vorlagen"),
  get: (id: string) => apiFetch<ProjektVorlageDetail>(`/api/projekt-vorlagen/${id}`),
  ausProjekt: (projektId: string, body: { name: string; beschreibung?: string | null }) =>
    apiFetch<ProjektVorlage>(`/api/projekt-vorlagen/aus-projekt/${projektId}`, { method: "POST", body: JSON.stringify(body) }),
  update: (id: string, body: { name?: string; beschreibung?: string | null }) =>
    apiFetch<ProjektVorlage>(`/api/projekt-vorlagen/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/projekt-vorlagen/${id}`, { method: "DELETE" }),
};

// Partnerportal: eigener Token-Typ ("partner_access"), daher eigener Client
// (partnerClient.ts) -- nie apiFetch, sonst ginge der Mitarbeiter-Token raus.
export const partnerPortalAuthApi = {
  login: (email: string, password: string) =>
    partnerApiFetch<TokenPair>("/api/partnerportal/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => partnerApiFetch<CurrentPartner>("/api/partnerportal/auth/me"),
  passwortVergessen: (email: string) =>
    partnerApiFetch<void>("/api/partnerportal/auth/passwort-vergessen", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  passwortZuruecksetzen: (token: string, newPassword: string) =>
    partnerApiFetch<void>("/api/partnerportal/auth/passwort-zuruecksetzen", {
      method: "POST",
      body: JSON.stringify({ token, new_password: newPassword }),
    }),
  registrieren: (token: string, name: string, password: string) =>
    partnerApiFetch<TokenPair>("/api/partnerportal/auth/registrieren", {
      method: "POST",
      body: JSON.stringify({ token, name, password }),
    }),
};

export const partnerPortalApi = {
  zeitplan: () => partnerApiFetch<PartnerZeitplanEintrag[]>("/api/partnerportal/zeitplan"),
  auftraege: () => partnerApiFetch<PartnerVorgang[]>("/api/partnerportal/auftraege"),
  auftrag: (id: string) => partnerApiFetch<PartnerVorgang>(`/api/partnerportal/auftraege/${id}`),
  antworten: (id: string, status: "angenommen" | "abgelehnt", ablehnungGrund?: string) =>
    partnerApiFetch<PartnerVorgang>(`/api/partnerportal/auftraege/${id}/antwort`, {
      method: "PATCH",
      body: JSON.stringify({ status, ablehnung_grund: ablehnungGrund || null }),
    }),
  statusSetzen: (id: string, status: PartnerStatusSetzbar) =>
    partnerApiFetch<PartnerVorgang>(`/api/partnerportal/auftraege/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  kommentare: (id: string) =>
    partnerApiFetch<PartnerKommentar[]>(`/api/partnerportal/auftraege/${id}/kommentare`),
  kommentieren: (id: string, body: string) =>
    partnerApiFetch<VorgangEvent>(`/api/partnerportal/auftraege/${id}/kommentare`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
};

export interface AuftraegeFilter {
  projekt_id?: string;
  kunde_id?: string;
  status?: string;
  nur_offen?: boolean;
  q?: string;
  mir_zugewiesen?: boolean;
  ueberfaellig?: boolean;
  limit?: number;
  offset?: number;
}

export const auftraegeApi = {
  list: (filter?: AuftraegeFilter) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filter ?? {})) {
      if (v !== undefined && v !== null && v !== "" && v !== false) params.set(k, String(v));
    }
    const qs = params.toString();
    return apiFetch<Auftrag[]>(`/api/auftraege${qs ? `?${qs}` : ""}`);
  },
  get: (id: string) => apiFetch<AuftragDetail>(`/api/auftraege/${id}`),
  abrechnung: (id: string) => apiFetch<AuftragAbrechnung>(`/api/auftraege/${id}/abrechnung`),
  anlagen: (id: string) => apiFetch<AuftragAnlage[]>(`/api/auftraege/${id}/anlagen`),
  dokumente: (id: string, filter?: { art?: string; vorgang_id?: string }) => {
    const params = new URLSearchParams();
    if (filter?.art) params.set("art", filter.art);
    if (filter?.vorgang_id) params.set("vorgang_id", filter.vorgang_id);
    const qs = params.toString();
    return apiFetch<AuftragDokument[]>(`/api/auftraege/${id}/dokumente${qs ? `?${qs}` : ""}`);
  },
  verlauf: (id: string, filter?: { vorgang_id?: string; typ?: string; limit?: number; vor_id?: number }) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filter ?? {})) if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    const qs = params.toString();
    return apiFetch<AuftragVerlaufEintrag[]>(`/api/auftraege/${id}/verlauf${qs ? `?${qs}` : ""}`);
  },
  kommentar: (id: string, body: { body: string; kundensichtbar?: boolean }) =>
    apiFetch<AuftragVerlaufEintrag>(`/api/auftraege/${id}/kommentare`, { method: "POST", body: JSON.stringify(body) }),
  reihenfolge: (id: string, vorgangIds: string[]) =>
    apiFetch<AuftragDetail>(`/api/auftraege/${id}/einsaetze/reihenfolge`, {
      method: "PUT",
      body: JSON.stringify({ vorgang_ids: vorgangIds }),
    }),
  create: (body: {
    titel: string;
    beschreibung?: string;
    projekt_id?: string | null;
    kunde_id?: string | null;
    standort_id?: string | null;
    einheit?: string | null;
    ansprechpartner_id?: string | null;
    kunden_referenz?: string | null;
    rechnung_an_kunde_id?: string | null;
    erster_einsatz?: Record<string, unknown>;
  }) =>
    apiFetch<AuftragDetail>("/api/auftraege", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: {
      titel?: string;
      beschreibung?: string;
      projekt_id?: string | null;
      kunde_id?: string | null;
      status?: AuftragStatus;
      standort_id?: string | null;
      einheit?: string | null;
      ansprechpartner_id?: string | null;
      kunden_referenz?: string | null;
      rechnung_an_kunde_id?: string | null;
    },
  ) => apiFetch<Auftrag>(`/api/auftraege/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/auftraege/${id}`, { method: "DELETE" }),
};

export const projektAufgabenApi = {
  list: (filter: {
    projekt_id?: string;
    vorgang_id?: string;
    auftrag_id?: string;
    eltern_aufgabe_id?: string;
    mir_zugewiesen?: boolean;
    erledigt?: "offen" | "erledigt" | "alle";
    /** YYYY-MM-DD; wirkt auf erledigt_am. */
    erledigt_seit?: string;
  }) => {
    const params = new URLSearchParams();
    if (filter.projekt_id) params.set("projekt_id", filter.projekt_id);
    if (filter.vorgang_id) params.set("vorgang_id", filter.vorgang_id);
    if (filter.auftrag_id) params.set("auftrag_id", filter.auftrag_id);
    if (filter.erledigt) params.set("erledigt", filter.erledigt);
    if (filter.erledigt_seit) params.set("erledigt_seit", filter.erledigt_seit);
    if (filter.eltern_aufgabe_id) params.set("eltern_aufgabe_id", filter.eltern_aufgabe_id);
    if (filter.mir_zugewiesen) params.set("mir_zugewiesen", "true");
    return apiFetch<ProjektAufgabe[]>(`/api/projekt-aufgaben?${params}`);
  },
  get: (id: string) => apiFetch<ProjektAufgabe>(`/api/projekt-aufgaben/${id}`),
  create: (body: {
    // projekt_id fehlt/undefined -> private Aufgabe (kein Kanban-Board).
    projekt_id?: string;
    spalte_id?: string;
    eltern_aufgabe_id?: string;
    titel: string;
    beschreibung?: string;
    faelligkeit_am?: string | null;
    prioritaet?: string;
    zugewiesen_an?: string | null;
    vorgang_id?: string | null;
    auftrag_id?: string | null;
    anlage_id?: string | null;
    kunde_id?: string | null;
    standort_id?: string | null;
    checkliste?: ChecklistenPunkt[];
    zusatzfelder?: Record<string, string>;
    board_id?: string;
    etiketten?: string[];
  }) => apiFetch<ProjektAufgabe>("/api/projekt-aufgaben", { method: "POST", body: JSON.stringify(body) }),
  update: (
    id: string,
    body: {
      spalte_id?: string;
      eltern_aufgabe_id?: string;
      titel?: string;
      beschreibung?: string;
      faelligkeit_am?: string | null;
      prioritaet?: string;
      zugewiesen_an?: string | null;
      erledigt?: boolean;
      vorgang_id?: string | null;
      auftrag_id?: string | null;
      anlage_id?: string | null;
      kunde_id?: string | null;
      standort_id?: string | null;
      checkliste?: ChecklistenPunkt[];
      zusatzfelder?: Record<string, string>;
      position?: number;
      etiketten?: string[];
    },
  ) => apiFetch<ProjektAufgabe>(`/api/projekt-aufgaben/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  remove: (id: string) => apiFetch<void>(`/api/projekt-aufgaben/${id}`, { method: "DELETE" }),
};

export const integrationenApi = {
  list: () => apiFetch<MandantIntegration[]>("/api/integrationen"),
  create: (body: { typ: string; config?: Record<string, unknown>; secret?: string; aktiv?: boolean }) =>
    apiFetch<MandantIntegration>("/api/integrationen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: { config?: Record<string, unknown>; secret?: string | null; aktiv?: boolean },
  ) =>
    apiFetch<MandantIntegration>(`/api/integrationen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  delete: (id: string) => apiFetch<void>(`/api/integrationen/${id}`, { method: "DELETE" }),
};

export const plattformIntegrationenApi = {
  list: () => apiFetch<PlattformIntegration[]>("/api/plattform/integrationen"),
  create: (body: { typ: string; config?: Record<string, unknown>; secret?: string; aktiv?: boolean }) =>
    apiFetch<PlattformIntegration>("/api/plattform/integrationen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  update: (
    id: string,
    body: { config?: Record<string, unknown>; secret?: string | null; aktiv?: boolean },
  ) =>
    apiFetch<PlattformIntegration>(`/api/plattform/integrationen/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  delete: (id: string) => apiFetch<void>(`/api/plattform/integrationen/${id}`, { method: "DELETE" }),
};

export const dateispeicherApi = {
  status: () => apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher"),
  konfigSpeichern: (body: DateispeicherKonfigSpeichern) =>
    apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/konfig", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  pruefen: () => apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/pruefen", { method: "POST" }),
  umzugStarten: (richtung: "nach_extern" | "nach_lokal") =>
    apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/umzug", {
      method: "POST",
      body: JSON.stringify({ richtung }),
    }),
  umzugAbbrechen: () =>
    apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/umzug/abbrechen", { method: "POST" }),
  umschalten: () => apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/umschalten", { method: "POST" }),
  lokalLoeschen: () =>
    apiFetch<DateispeicherStatus>("/api/plattform/dateispeicher/lokal-loeschen", {
      method: "POST",
      body: JSON.stringify({ bestaetigung: "LÖSCHEN" }),
    }),
};

export const mailApi = {
  testVerbindung: (body: MailAccountVerbindungTest) =>
    apiFetch<void>("/api/mail-accounts/test-verbindung", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  anbieter: () => apiFetch<MailAnbieter[]>("/api/mail-accounts/anbieter"),
  anbieterErkennen: (emailAdresse: string) =>
    apiFetch<MailAnbieterErkennung>("/api/mail-accounts/anbieter-erkennen", {
      method: "POST",
      body: JSON.stringify({ email_adresse: emailAdresse }),
    }),
  accounts: {
    list: () => apiFetch<MailAccount[]>("/api/mail-accounts"),
    create: (body: MailAccountVerbindungTest & { name: string; email_adresse: string; signatur?: string | null }) =>
      apiFetch<MailAccount>("/api/mail-accounts", { method: "POST", body: JSON.stringify(body) }),
    update: (
      id: string,
      body: Partial<
        MailAccountVerbindungTest & { name: string; email_adresse: string; signatur: string | null; aktiv: boolean }
      >,
    ) => apiFetch<MailAccount>(`/api/mail-accounts/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
    delete: (id: string) => apiFetch<void>(`/api/mail-accounts/${id}`, { method: "DELETE" }),
  },
  folders: (accountId: string) => apiFetch<MailFolder[]>(`/api/mail-accounts/${accountId}/folders`),
  messages: (folderId: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return apiFetch<MailMessageListResponse>(`/api/mail-folders/${folderId}/messages${qs ? `?${qs}` : ""}`);
  },
  message: (id: string) => apiFetch<MailMessageDetail>(`/api/mail-messages/${id}`),
  setGelesen: (id: string, gelesen: boolean) =>
    apiFetch<MailMessageDetail>(`/api/mail-messages/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ gelesen }),
    }),
  attachmentUrl: (messageId: string, attachmentId: string) =>
    apiFetch<{ url: string }>(`/api/mail-messages/${messageId}/attachments/${attachmentId}/url`),
  senden: (accountId: string, body: { an: string[]; cc?: string[]; bcc?: string[]; betreff: string; text: string }) =>
    apiFetch<void>(`/api/mail-accounts/${accountId}/senden`, { method: "POST", body: JSON.stringify(body) }),
  antworten: (messageId: string, body: { an: string[]; cc?: string[]; text: string }) =>
    apiFetch<void>(`/api/mail-messages/${messageId}/antworten`, { method: "POST", body: JSON.stringify(body) }),
  weiterleiten: (messageId: string, body: { an: string[]; text?: string }) =>
    apiFetch<void>(`/api/mail-messages/${messageId}/weiterleiten`, { method: "POST", body: JSON.stringify(body) }),
};

export const kundenportalApi = {
  auftraege: () => kundenApiFetch<PortalAuftrag[]>("/api/kundenportal/auftraege"),
  auftrag: (id: string) => kundenApiFetch<PortalAuftrag>(`/api/kundenportal/auftraege/${id}`),
  vorgaenge: () => kundenApiFetch<PortalVorgang[]>("/api/kundenportal/vorgaenge"),
  vorgang: (id: string) => kundenApiFetch<PortalVorgang>(`/api/kundenportal/vorgaenge/${id}`),
  vorgangEvents: (id: string) => kundenApiFetch<PortalVorgangEvent[]>(`/api/kundenportal/vorgaenge/${id}/events`),
  angebote: () => kundenApiFetch<PortalAngebot[]>("/api/kundenportal/angebote"),
  angebot: (id: string) => kundenApiFetch<PortalAngebot>(`/api/kundenportal/angebote/${id}`),
  antwortAufAngebot: (
    id: string,
    status: "angenommen" | "abgelehnt",
    b2c?: { belehrung_version: string; fassung_sha256: string },
  ) =>
    kundenApiFetch<PortalAngebot>(`/api/kundenportal/angebote/${id}`, {
      method: "PATCH",
      body: JSON.stringify(
        b2c && status === "angenommen"
          ? { status, bestaetigung: true, belehrung_version: b2c.belehrung_version, fassung_sha256: b2c.fassung_sha256 }
          : { status },
      ),
    }),
  verbraucherschutz: () => kundenApiFetch<PortalVerbraucherschutz>("/api/kundenportal/verbraucherschutz"),
  widerrufAngebot: (id: string) =>
    kundenApiFetch<PortalAngebot>(`/api/kundenportal/angebote/${id}/widerruf`, {
      method: "POST",
      body: JSON.stringify({ bestaetigung: true }),
    }),
  angebotPdf: (id: string) => kundenApiFetchBlob(`/api/kundenportal/angebote/${id}/pdf`),
  rechnungen: () => kundenApiFetch<PortalRechnung[]>("/api/kundenportal/rechnungen"),
  rechnungPdf: (id: string) => kundenApiFetchBlob(`/api/kundenportal/rechnungen/${id}/pdf`),
  projektdateien: () => kundenApiFetch<PortalProjektDatei[]>("/api/kundenportal/projektdateien"),
  projektdateiUrl: (id: string) => kundenApiFetch<{ url: string }>(`/api/kundenportal/projektdateien/${id}/url`),
  standorte: () => kundenApiFetch<PortalStandort[]>("/api/kundenportal/standorte"),
  standortAnlegen: (body: { bezeichnung: string; adresse?: Adresse }) =>
    kundenApiFetch<PortalStandort>("/api/kundenportal/standorte", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  anlagen: () => kundenApiFetch<PortalAnlage[]>("/api/kundenportal/anlagen"),
  anlageAnlegen: (body: { standort_id?: string | null; bezeichnung: string; adresse?: Adresse; anlagentyp?: string }) =>
    kundenApiFetch<PortalAnlage>("/api/kundenportal/anlagen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  anfragen: () => kundenApiFetch<PortalVorgangAnfrage[]>("/api/kundenportal/anfragen"),
  anfrage: (id: string) => kundenApiFetch<PortalVorgangAnfrage>(`/api/kundenportal/anfragen/${id}`),
  anfrageAnlegen: (body: {
    titel: string;
    beschreibung?: string;
    leistungstyp: Leistungstyp;
    standort_id?: string | null;
    anlage_id?: string | null;
    einheit?: string | null;
    kunden_referenz?: string | null;
    vor_ort_kontakte?: PortalVorOrtKontaktEingabe[];
  }) =>
    kundenApiFetch<PortalVorgangAnfrage>("/api/kundenportal/anfragen", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};

export const abwesenheitenApi = {
  anlegen: (body: AbwesenheitCreate) =>
    apiFetch<Abwesenheit>("/api/abwesenheiten", { method: "POST", body: JSON.stringify(body) }),
  liste: (params: {
    user_id?: string;
    alle?: boolean;
    status?: AbwesenheitStatus;
    von?: string;
    bis?: string;
    nur_offene?: boolean;
  } = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== false) qs.set(k, String(v));
    return apiFetch<Abwesenheit[]>(`/api/abwesenheiten${qs.size ? `?${qs}` : ""}`);
  },
  genehmigen: (id: string) => apiFetch<Abwesenheit>(`/api/abwesenheiten/${id}/genehmigen`, { method: "POST" }),
  ablehnen: (id: string, antwort?: string | null) =>
    apiFetch<Abwesenheit>(`/api/abwesenheiten/${id}/ablehnen`, {
      method: "POST",
      body: JSON.stringify({ antwort: antwort || null }),
    }),
  zurueckziehen: (id: string) =>
    apiFetch<Abwesenheit>(`/api/abwesenheiten/${id}/zurueckziehen`, { method: "POST" }),
  konto: (params: { user_id?: string; jahr?: number } = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
    return apiFetch<Urlaubskonto>(`/api/abwesenheiten/konto${qs.size ? `?${qs}` : ""}`);
  },
  anspruchSetzen: (userId: string, jahr: number, body: UrlaubsanspruchSetzen) =>
    apiFetch<Urlaubsanspruch>(`/api/abwesenheiten/anspruch/${userId}/${jahr}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  kalender: (von: string, bis: string) =>
    apiFetch<AbwesenheitKalenderEintrag[]>(`/api/abwesenheiten/kalender?von=${von}&bis=${bis}`),
};

export const datenimportApi = {
  analyse: (datei: File, entitaet: ImportEntitaet, blatt?: string | null) => {
    const form = new FormData();
    form.append("datei", datei);
    form.append("entitaet", entitaet);
    if (blatt) form.append("blatt", blatt);
    return apiFetchForm<ImportAnalyse>("/api/import/analyse", form, false, LANGER_REQUEST_TIMEOUT_MS);
  },
  probelauf: (id: string, konfig: ImportKonfiguration) =>
    apiFetch<ImportErgebnis>(
      `/api/import/${id}/probelauf`,
      { method: "POST", body: JSON.stringify(konfig) },
      false,
      LANGER_REQUEST_TIMEOUT_MS,
    ),
  ausfuehren: (id: string, konfig: ImportKonfiguration) =>
    apiFetch<ImportErgebnis>(
      `/api/import/${id}/ausfuehren`,
      { method: "POST", body: JSON.stringify(konfig) },
      false,
      LANGER_REQUEST_TIMEOUT_MS,
    ),
  rueckgaengig: (id: string) =>
    apiFetch<ImportLauf>(`/api/import/${id}/rueckgaengig`, { method: "POST" }, false, LANGER_REQUEST_TIMEOUT_MS),
  verwerfen: (id: string) => apiFetch<void>(`/api/import/${id}`, { method: "DELETE" }),
  laeufe: () => apiFetch<ImportLauf[]>("/api/import"),
  fehlerbericht: (id: string, arten = "fehler") =>
    apiFetchBlob(`/api/import/${id}/fehlerbericht.csv?arten=${encodeURIComponent(arten)}`),
  vorlage: (entitaet: ImportEntitaet) => apiFetchBlob(`/api/import/vorlagen/${entitaet}.csv`),
};
