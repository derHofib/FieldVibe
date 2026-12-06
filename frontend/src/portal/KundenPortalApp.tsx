import { SkeletonList } from "../components/Skeleton";
import { Navigate, Route, Routes } from "react-router-dom";

import { PortalLayout } from "../components/PortalLayout";
import { KundenAuthProvider, useKundenAuth } from "../context/KundenAuthContext";
import { PortalAnfragenPage } from "../pages/portal/PortalAnfragenPage";
import { PortalAngebotDetailPage } from "../pages/portal/PortalAngebotDetailPage";
import { PortalAngebotWiderrufPage } from "../pages/portal/PortalAngebotWiderrufPage";
import { PortalAngebotePage } from "../pages/portal/PortalAngebotePage";
import { PortalForgotPasswordPage } from "../pages/portal/PortalForgotPasswordPage";
import { PortalLoginPage } from "../pages/portal/PortalLoginPage";
import { PortalRechnungenPage } from "../pages/portal/PortalRechnungenPage";
import { PortalDokumentePage } from "../pages/portal/PortalDokumentePage";
import { PortalRegistrierenPage } from "../pages/portal/PortalRegistrierenPage";
import { PortalResetPasswordPage } from "../pages/portal/PortalResetPasswordPage";
import { PortalAuftragDetailPage } from "../pages/portal/PortalAuftragDetailPage";
import { PortalVorgangDetailPage } from "../pages/portal/PortalVorgangDetailPage";
import { PortalUebersichtPage } from "../pages/portal/PortalUebersichtPage";
import { PortalVorgaengePage } from "../pages/portal/PortalVorgaengePage";
import { NichtGefunden } from "../components/NichtGefunden";

function KundenPortalRoutes() {
  const { isAuthenticated, isLoading } = useKundenAuth();

  if (isLoading) return (
      <div className="p-6" role="status" aria-label="Lädt">
        <SkeletonList count={3} />
      </div>
    );

  return (
    <Routes>
      <Route
        path="login"
        element={isAuthenticated ? <Navigate to="/portal/uebersicht" replace /> : <PortalLoginPage />}
      />
      <Route
        path="l/:slug"
        element={isAuthenticated ? <Navigate to="/portal/uebersicht" replace /> : <PortalLoginPage />}
      />
      <Route path="passwort-vergessen" element={<PortalForgotPasswordPage />} />
      <Route path="passwort-zuruecksetzen" element={<PortalResetPasswordPage />} />
      <Route path="registrieren" element={<PortalRegistrierenPage />} />

      {!isAuthenticated && <Route path="*" element={<Navigate to="/portal/login" replace />} />}

      {isAuthenticated && (
        <Route element={<PortalLayout />}>
          <Route path="uebersicht" element={<PortalUebersichtPage />} />
          <Route path="auftraege" element={<PortalVorgaengePage />} />
          <Route path="auftraege/:id" element={<PortalAuftragDetailPage />} />
          {/* Altlinks (Mails, Lesezeichen): die Liste heißt jetzt auftraege, Vorgang-Details bleiben erreichbar. */}
          <Route path="vorgaenge" element={<Navigate to="/portal/auftraege" replace />} />
          <Route path="vorgaenge/:id" element={<PortalVorgangDetailPage />} />
          <Route path="anfragen" element={<PortalAnfragenPage />} />
          <Route path="angebote" element={<PortalAngebotePage />} />
          <Route path="angebote/:id" element={<PortalAngebotDetailPage />} />
          <Route path="angebote/:id/widerruf" element={<PortalAngebotWiderrufPage />} />
          <Route path="rechnungen" element={<PortalRechnungenPage />} />
          <Route path="dokumente" element={<PortalDokumentePage />} />
          <Route index element={<Navigate to="/portal/uebersicht" replace />} />
          <Route path="*" element={<NichtGefunden startRoute="/portal/auftraege" alsH1 />} />
        </Route>
      )}
    </Routes>
  );
}

// Eigene Provider-Ebene statt Wiederverwendung des staff-seitigen AuthProvider:
// das Kundenportal ist eine strukturell getrennte Identitaet (siehe
// kundenAuthStore.ts) und braucht daher auch einen eigenen React-Context,
// unabhaengig davon, ob gerade ein Mitarbeiter im selben Browser eingeloggt ist.
export function KundenPortalApp() {
  return (
    <KundenAuthProvider>
      <KundenPortalRoutes />
    </KundenAuthProvider>
  );
}
