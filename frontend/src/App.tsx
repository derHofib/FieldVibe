import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { AccountTypenPage } from "./pages/AccountTypenPage";
import { FehlerberichtAnbindung } from "./components/FehlerberichtAnbindung";
import { MfaErzwingenSeite } from "./components/MfaErzwingenSeite";
import { FeldLayout } from "./components/FeldLayout";
import { RouteGuard } from "./components/RouteGuard";
import { Layout } from "./components/Layout";
import { useAuth } from "./context/AuthContext";
import { AuditLogPage } from "./pages/AuditLogPage";
import { BugfixDetailPage, BugfixesPage } from "./pages/BugfixesPage";
import { DsgvoPage } from "./pages/DsgvoPage";
import { EinstellungenPage } from "./pages/EinstellungenPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { KiVerbindenPage } from "./pages/KiVerbindenPage";
import { LoginPage } from "./pages/LoginPage";
import { MandantDetailPage } from "./pages/MandantDetailPage";
import { MandantenPage } from "./pages/MandantenPage";
import { BarrierefreiheitPage, DatenschutzPage, ImpressumPage } from "./pages/RechtlichesPage";
import { RegistrierenPage } from "./pages/RegistrierenPage";
import { ResetPasswordPage } from "./pages/ResetPasswordPage";
import { UebersichtPage } from "./pages/UebersichtPage";
import { UsersPage } from "./pages/UsersPage";
import { AnfragenPage } from "./pages/feld/AnfragenPage";
import { AuftraegeListePage } from "./pages/feld/auftrag/AuftraegeListePage";
import { AuftragDetailPage } from "./pages/feld/auftrag/AuftragDetailPage";
import { AngebotDetailPage } from "./pages/feld/AngebotDetailPage";
import { AnlagenFelderPage } from "./pages/feld/AnlagenFelderPage";
import { AnlageProfilePage } from "./pages/feld/AnlageProfilePage";
import { AuswertungPage } from "./pages/feld/AuswertungPage";
import { BestellungDetailPage } from "./pages/feld/BestellungDetailPage";
import { BoardMobilePage } from "./pages/feld/boards/BoardMobilePage";
import { BoardsUebersichtPage } from "./pages/feld/boards/BoardsUebersichtPage";
import { DauerauftragDetailPage } from "./pages/feld/DauerauftragDetailPage";
import { DauerauftragNeuPage } from "./pages/feld/DauerauftragNeuPage";
import { DauerauftraegePage } from "./pages/feld/DauerauftraegePage";
import { DispoBoardPage } from "./pages/feld/DispoBoardPage";
import { EingangsrechnungDetailPage } from "./pages/feld/EingangsrechnungDetailPage";
import { FeedPage } from "./pages/feld/FeedPage";
import { FormSchemaEditorPage } from "./pages/feld/FormSchemaEditorPage";
import { FormSchemasPage } from "./pages/feld/FormSchemasPage";
import { PlanSymbolePage } from "./pages/feld/PlanSymbolePage";
import { FormSubmissionAusfuellenPage } from "./pages/feld/FormSubmissionAusfuellenPage";
import { HighlightsPage } from "./pages/feld/HighlightsPage";
import { InsightsPage } from "./pages/feld/InsightsPage";
import { IntegrationenPage } from "./pages/feld/IntegrationenPage";
import { LeistungsverzeichnisDetailPage } from "./pages/feld/LeistungsverzeichnisDetailPage";
import { LeistungsverzeichnisPage } from "./pages/feld/LeistungsverzeichnisPage";
import { KundenPage } from "./pages/feld/KundenPage";
import { KundeProfilePage } from "./pages/feld/KundeProfilePage";
import { MaterialDetailPage } from "./pages/feld/MaterialDetailPage";
import { MaterialPage } from "./pages/feld/MaterialPage";
import { MeineAufgabenPage } from "./pages/feld/MeineAufgabenPage";
import { MehrPage } from "./pages/feld/MehrPage";
import { NewVorgangPage } from "./pages/feld/NewVorgangPage";
import { NotificationsPage } from "./pages/feld/NotificationsPage";
import { PapierkorbPage } from "./pages/feld/PapierkorbPage";
import { PartnerPage } from "./pages/feld/PartnerPage";
import { PartnerProfilePage } from "./pages/feld/PartnerProfilePage";
import { PostfachNachrichtPage } from "./pages/feld/PostfachNachrichtPage";
import { PostfachPage } from "./pages/feld/PostfachPage";
import { PruefmittelPage } from "./pages/feld/PruefmittelPage";
import { ProfilePage } from "./pages/feld/ProfilePage";
import { ProjektePageMobil } from "./pages/feld/ProjektePageMobil";
import { ProjektZeitplanMobilPage } from "./pages/feld/ProjektZeitplanMobilPage";
import { ProjektDetailMobilPage } from "./pages/feld/projekt/ProjektDetailMobilPage";
import { RechnungDetailPage } from "./pages/feld/RechnungDetailPage";
import { RechnungenPage } from "./pages/feld/RechnungenPage";
import { RechnungseingangPage } from "./pages/feld/RechnungseingangPage";
import { SearchPage } from "./pages/feld/SearchPage";
import { OfficeArbeitszeitEinstellungenPage } from "./office/zeit/OfficeArbeitszeitEinstellungenPage";
import { OfficeAbwesenheitenPage } from "./office/zeit/OfficeAbwesenheitenPage";
import { SettingsPage } from "./pages/feld/SettingsPage";
import { StandortDetailPage } from "./pages/feld/StandortDetailPage";
import { StatistikPage } from "./pages/feld/StatistikPage";
import { TeamZeitenPage } from "./pages/feld/TeamZeitenPage";
import { VorgangDetailPage } from "./pages/feld/VorgangDetailPage";
import { ZeitenBuchenPage } from "./pages/feld/ZeitenBuchenPage";
import { UpdatePage } from "./pages/UpdatePage";
import { KundenPortalApp } from "./portal/KundenPortalApp";
import { PartnerPortalApp } from "./partner/PartnerPortalApp";
import { NichtGefunden } from "./components/NichtGefunden";
import { holeLoginZiel, loescheLoginZiel, merkeLoginZiel } from "./utils/loginZiel";

// Nachgeladen statt fest importiert: Handy-Nutzer sollen den Desktop-Code nie
// herunterladen. Gleiches Muster wie das lazy MapboxFeedMap im Feed.
const OfficeAppLazy = lazy(() =>
  import("./office/OfficeApp").then((m) => ({ default: m.OfficeApp })),
);

function OfficeApp() {
  return (
    <Suspense fallback={<div className="p-6 text-label2">Lädt…</div>}>
      <OfficeAppLazy />
    </Suspense>
  );
}

// Merkt sich die angeforderte URL (inkl. Query), damit der Login dorthin zurueckfuehrt.
function ZuLogin() {
  const { pathname, search } = useLocation();
  const [ziel] = useState(() => `${pathname}${search}`);
  useEffect(() => merkeLoginZiel(ziel), [ziel]);
  return <Navigate to="/login" replace />;
}

function NachLogin() {
  const [ziel] = useState(() => holeLoginZiel() ?? "/");
  return <Navigate to={ziel} replace />;
}

export function App({ istOffice = false }: { istOffice?: boolean }) {
  const { currentUser, isAuthenticated, isImpersonating, isLoading } = useAuth();
  const { pathname } = useLocation();

  // Das gemerkte Login-Ziel gilt nur fuer den Weg Login -> Ziel; danach verfaellt es.
  useEffect(() => {
    if (isAuthenticated && pathname !== "/login") loescheLoginZiel();
  }, [isAuthenticated, pathname]);

  // Das Kundenportal ist unabhaengig vom Staff-Login erreichbar -- diese Route
  // muss vor der isAuthenticated-Verzweigung ausgewertet werden, sonst wuerde
  // ein nicht eingeloggter Mitarbeiter-Browser jeden /portal/*-Aufruf auf
  // /login statt /portal/login umleiten.
  if (isLoading) return <div className="p-6">Lädt…</div>;

  // Pflicht-MFA des Betriebs: bis zur Einrichtung nichts anderes anzeigen.
  if (currentUser?.mfa_einrichtung_erforderlich) return <MfaErzwingenSeite />;

  // Platform administration (Mandanten/Accounts/Audit-Log, no Social-UX) is
  // only for a genuine, non-impersonating super_admin. The moment that
  // person starts "Login als Mandant", they should see exactly what a real
  // mandant_admin or custom-Account-Typ in that tenant would see -- the
  // whole point of impersonation as a support tool -- so they get routed
  // into the Feld-App below instead, same as any real tenant user.
  const isPlatformAdmin = currentUser?.role === "super_admin" && !isImpersonating;

  // loesch_ansicht sieht ausschliesslich den Papierkorb (siehe
  // app/api/routes/papierkorb.py) -- /feed wuerde fuer diese Rolle mit 403
  // scheitern, also landet sie beim Login/bei jedem unbekannten Pfad direkt
  // dort statt im sonst ueblichen Feed.
  const standardStartseite = currentUser?.role === "loesch_ansicht" ? "/papierkorb" : "/feed";

  return (
    <FehlerberichtAnbindung>
    <Routes>
      <Route path="/portal/*" element={<KundenPortalApp />} />
      <Route path="/partnerportal/*" element={<PartnerPortalApp />} />

      {/* Oeffentlich fuer alle (angemeldet oder nicht, auch auf dem Office-
          Host): die Pflichtlinks muessen ueberall erreichbar sein. Spezifischer
          als der Office-Catch-all /* und der Login-Redirect *. */}
      <Route path="/impressum" element={<ImpressumPage />} />
      <Route path="/datenschutz" element={<DatenschutzPage />} />
      <Route path="/barrierefreiheit" element={<BarrierefreiheitPage />} />

      <Route
        path="/login"
        element={isAuthenticated ? <NachLogin /> : <LoginPage />}
      />
      <Route path="/registrieren" element={<RegistrierenPage />} />
      <Route path="/passwort-vergessen" element={<ForgotPasswordPage />} />
      <Route path="/passwort-zuruecksetzen" element={<ResetPasswordPage />} />

      {!isAuthenticated && <Route path="*" element={<ZuLogin />} />}

      {/* Desktop-Oberflaeche (office.-Subdomain). Bewusst NACH der
          Plattform-Admin-Weiche gedacht, aber vor der Feld-App: ein echter
          super_admin behaelt auch hier sein Plattform-Dashboard (Layout.tsx
          ist ohnehin schon eine Desktop-Sidebar), waehrend ein
          impersonierender super_admin wie jeder Mandanten-Nutzer in die
          Office-Shell faellt. */}
      {isAuthenticated && !isPlatformAdmin && istOffice && (
        <Route path="/*" element={<OfficeApp />} />
      )}

      {isAuthenticated && isPlatformAdmin && (
        <Route element={<Layout />}>
          <Route path="/uebersicht" element={<UebersichtPage />} />
          <Route path="/mandanten" element={<MandantenPage />} />
          <Route path="/mandanten/:id" element={<MandantDetailPage />} />
          <Route path="/accounts" element={<UsersPage />} />
          <Route path="/audit-log" element={<AuditLogPage />} />
          <Route path="/bugfixes" element={<BugfixesPage />} />
          <Route path="/bugfixes/:id" element={<BugfixDetailPage />} />
          <Route path="/dsgvo" element={<DsgvoPage />} />
          <Route path="/update" element={<UpdatePage />} />
          <Route path="/einstellungen" element={<EinstellungenPage />} />
          <Route path="/" element={<Navigate to="/uebersicht" replace />} />
          <Route path="*" element={<NichtGefunden startRoute="/uebersicht" startLabel="Zur Übersicht" />} />
        </Route>
      )}

      {isAuthenticated && !isPlatformAdmin && !istOffice && (
        <Route element={<FeldLayout />}>
          <Route element={<RouteGuard oberflaeche="feld" />}>
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/suche" element={<SearchPage />} />
            <Route path="/neu" element={<NewVorgangPage />} />
            <Route path="/benachrichtigungen" element={<NotificationsPage />} />
            <Route path="/profil" element={<ProfilePage />} />
            <Route path="/ki-verbinden" element={<KiVerbindenPage />} />
            <Route path="/auftraege" element={<AuftraegeListePage />} />
            <Route path="/auftraege/:id" element={<AuftragDetailPage />} />
            {/* Einsatz-Detail (Deep-Links aus Push/Mail bleiben auf /vorgaenge/:id); die Liste heißt jetzt Aufträge. */}
            <Route path="/vorgaenge" element={<Navigate to="/auftraege" replace />} />
            <Route path="/vorgaenge/:id" element={<VorgangDetailPage />} />
            <Route path="/vorgaenge/:id/zeit" element={<VorgangDetailPage ansicht="zeit" />} />
            <Route path="/vorgaenge/:id/verlauf" element={<VorgangDetailPage ansicht="verlauf" />} />
            <Route path="/vorgaenge/:id/positionen" element={<VorgangDetailPage ansicht="positionen" />} />
            <Route path="/kunden/:id" element={<KundeProfilePage />} />
            <Route path="/partner/:id" element={<PartnerProfilePage />} />
            <Route path="/anlagen/:id" element={<AnlageProfilePage />} />
            <Route path="/standorte/:id" element={<StandortDetailPage />} />
            <Route path="/anlagen-felder" element={<AnlagenFelderPage />} />
            <Route path="/form-submissions/:id" element={<FormSubmissionAusfuellenPage />} />
            <Route path="/form-schemas" element={<FormSchemasPage />} />
            <Route path="/form-schemas/:id" element={<FormSchemaEditorPage />} />
            <Route path="/plan-symbole" element={<PlanSymbolePage />} />
            <Route path="/dauerauftraege" element={<DauerauftraegePage />} />
            <Route path="/dauerauftraege/neu" element={<DauerauftragNeuPage />} />
            <Route path="/dauerauftraege/:id" element={<DauerauftragDetailPage />} />
            <Route path="/dispo" element={<DispoBoardPage />} />
            <Route path="/meine-aufgaben" element={<MeineAufgabenPage />} />
            <Route path="/mehr" element={<MehrPage />} />
            <Route path="/projekte" element={<ProjektePageMobil />} />
            <Route path="/projekte/:id/zeitplan" element={<ProjektZeitplanMobilPage />} />
            <Route path="/projekte/:nummerOderId" element={<ProjektDetailMobilPage />} />
            <Route path="/projekte/:nummerOderId/:reiter" element={<ProjektDetailMobilPage />} />
            <Route path="/boards" element={<BoardsUebersichtPage />} />
            <Route path="/boards/:id" element={<BoardMobilePage />} />
            <Route path="/pruefmittel" element={<PruefmittelPage />} />
            <Route path="/kunden" element={<KundenPage />} />
            <Route path="/partner" element={<PartnerPage />} />
            <Route path="/material" element={<MaterialPage />} />
            <Route path="/anfragen" element={<AnfragenPage />} />
            <Route path="/anfragen/:id" element={<AnfragenPage />} />
            <Route path="/angebote/:id" element={<AngebotDetailPage />} />
            <Route path="/rechnungen" element={<RechnungenPage />} />
            <Route path="/rechnungen/:id" element={<RechnungDetailPage />} />
            <Route path="/rechnungseingang" element={<RechnungseingangPage />} />
            <Route path="/rechnungseingang/:id" element={<EingangsrechnungDetailPage />} />
            <Route path="/auswertung" element={<AuswertungPage />} />
            <Route path="/bestellungen/:id" element={<BestellungDetailPage />} />
            <Route path="/material/:id" element={<MaterialDetailPage />} />
            <Route path="/highlights" element={<HighlightsPage />} />
            <Route path="/postfach" element={<PostfachPage />} />
            <Route path="/postfach/:id" element={<PostfachNachrichtPage />} />
            <Route path="/insights" element={<InsightsPage />} />
            {/* Feld-Leseansicht der Dashboards folgt in Etappe C; bis dahin die bisherige Seite. */}
            <Route path="/kennzahlen" element={<Navigate to="/insights" replace />} />
            <Route path="/integrationen" element={<IntegrationenPage />} />
            <Route path="/leistungsverzeichnis" element={<LeistungsverzeichnisPage />} />
            <Route path="/leistungsverzeichnis/:id" element={<LeistungsverzeichnisDetailPage />} />
            <Route path="/accounts" element={<UsersPage />} />
            <Route path="/account-typen" element={<AccountTypenPage />} />
            <Route path="/einstellungen" element={<SettingsPage />} />
            <Route path="/einstellungen/arbeitszeit" element={<OfficeArbeitszeitEinstellungenPage />} />
            <Route path="/abwesenheiten" element={<OfficeAbwesenheitenPage />} />
            <Route path="/techniker-zuweisungen" element={<Navigate to="/kunden" replace />} />
            <Route path="/statistik" element={<StatistikPage />} />
            <Route path="/team-zeiten" element={<TeamZeitenPage />} />
            <Route path="/zeiten-buchen" element={<ZeitenBuchenPage />} />
            <Route path="/papierkorb" element={<PapierkorbPage />} />
            <Route path="/" element={<Navigate to={standardStartseite} replace />} />
            <Route path="*" element={<NichtGefunden startRoute={standardStartseite} />} />
          </Route>
        </Route>
      )}
    </Routes>
    </FehlerberichtAnbindung>
  );
}
