import {
  Archive,
  CalendarClock,
  ClipboardList,
  Clock,
  type LucideIcon,
  Plug,
  Tags,
  TrendingUp,
  UserCog,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Karte } from "../../components/apple/Karte";
import { IconBadge, type IconTone } from "../../components/IconBadge";
import { useAuth } from "../../context/AuthContext";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { istModulAktiv } from "../../utils/module";
import { darfRechteVerwalten, istAdminRolle } from "../../utils/rollen";

function SettingsLink({
  icon,
  tone,
  label,
  beschreibung,
  onClick,
}: {
  icon: LucideIcon;
  tone: IconTone;
  label: string;
  beschreibung: string;
  onClick: () => void;
}) {
  if (istOfficeHost()) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex w-full items-center gap-3 border-t border-sep px-4 py-3 text-left first:border-t-0 hover:bg-fill"
      >
        <IconBadge icon={icon} tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block text-fliess font-medium text-label">{label}</span>
          <span className="block text-sekundaer text-label2">{beschreibung}</span>
        </span>
        <ChevronRight size={14} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button
      onClick={onClick}
      className="card-interactive btn-touch flex w-full items-center gap-3 card-ap p-4 text-left"
    >
      <IconBadge icon={icon} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-label">{label}</span>
        <span className="block text-sekundaer text-label2">{beschreibung}</span>
      </span>
      <span className="text-label2">›</span>
    </button>
  );
}

/** Themenblock: Office = Karte mit Zeilen, Feld = Überschrift plus einzelne Karten. */
function Block({ titel, children }: { titel: string; children: ReactNode }) {
  if (istOfficeHost()) {
    return (
      <Karte titel={titel} innen={false} className="overflow-hidden">
        <div className="pt-1">{children}</div>
      </Karte>
    );
  }
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-meta font-semibold text-label2">{titel}</h2>
      {children}
    </section>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { currentUser, hatRecht } = useAuth();
  const zeigeKennzahlen = istAdminRolle(currentUser) && istModulAktiv(currentUser, "statistik");
  const zeigeBetrieb = hatRecht("kunden", "sehen") || hatRecht("formulare", "sehen") || zeigeKennzahlen;

  return (
    <div className="space-y-6">
      {istOfficeHost() ? (
        <SeitenKopf titel="Einstellungen" untertitel={`Verwaltung für ${currentUser?.mandant_name ?? "diesen Mandanten"}.`} />
      ) : (
        <div>
          <h1 className="text-titel-mobil font-bold text-label">Einstellungen</h1>
          <p className="mt-1 text-sekundaer text-label2">
            Verwaltung für {currentUser?.mandant_name ?? "diesen Mandanten"}.
          </p>
        </div>
      )}
      <div className={istOfficeHost() ? "grid max-w-[1100px] items-start gap-4 lg:grid-cols-2" : "space-y-6"}>

      <Block titel="Team">
        {/* Custom-Rollen duerfen die Seite oeffnen, das Backend sperrt aber /api/users und
            die Integrationen fuer sie -- diese Links nur fuer Admin-Rollen. */}
        {istAdminRolle(currentUser) && (
          <SettingsLink
            icon={Users}
            tone="amber"
            label="Nutzer verwalten"
            beschreibung="Accounts anlegen, Account-Typ zuweisen, deaktivieren"
            onClick={() => navigate("/accounts")}
          />
        )}
        {darfRechteVerwalten(currentUser, hatRecht) && (
          <SettingsLink
            icon={UserCog}
            tone="violet"
            label="Account-Typen & Rechte"
            beschreibung="Eigene Account-Typen definieren und ihre Rechte-Matrix einstellen"
            onClick={() => navigate("/account-typen")}
          />
        )}
        {hatRecht("mitarbeiterverwaltung", "bearbeiten") && istModulAktiv(currentUser, "zeiterfassung") && (
          <SettingsLink
            icon={Clock}
            tone="cyan"
            label="Team-Zeiten"
            beschreibung="Arbeitszeiten je Mitarbeiter einsehen und als PDF exportieren"
            onClick={() => navigate("/team-zeiten")}
          />
        )}
        {currentUser?.darf_abwesenheiten_verwalten && istModulAktiv(currentUser, "zeiterfassung") && (
          <SettingsLink
            icon={CalendarClock}
            tone="cyan"
            label="Arbeitszeit"
            beschreibung="Soll-Zeit je Mitarbeiter, Feiertage und Bundesland"
            onClick={() => navigate("/einstellungen/arbeitszeit")}
          />
        )}
      </Block>

      {zeigeBetrieb && (
        <Block titel="Betrieb">
          {hatRecht("kunden", "sehen") && (
            <SettingsLink
              icon={Tags}
              tone="rose"
              label="Anlagen-Zusatzfelder"
              beschreibung="Eigene Felder je Anlagentyp definieren"
              onClick={() => navigate("/anlagen-felder")}
            />
          )}
          {hatRecht("formulare", "sehen") && (
            <SettingsLink
              icon={ClipboardList}
              tone="violet"
              label="Formulare"
              beschreibung="Checklisten & Protokolle für Leistungstypen erstellen"
              onClick={() => navigate("/form-schemas")}
            />
          )}
          {zeigeKennzahlen && (
            <SettingsLink
              icon={TrendingUp}
              tone="sky"
              label="Kennzahlen"
              beschreibung="Auslastung, Kennzahlen, Auswertungen"
              onClick={() => navigate("/insights")}
            />
          )}
        </Block>
      )}

      {istAdminRolle(currentUser) && (
        <Block titel="Unternehmen">
          {istAdminRolle(currentUser) && (
            <SettingsLink
              icon={Plug}
              tone="indigo"
              label="Firmendaten & Integrationen"
              beschreibung="Firmenlogo/-daten für Angebote, E-Mail-Versand, angebundene Dienste"
              onClick={() => navigate("/integrationen")}
            />
          )}
          {/* Breite Tabelle, nur am Desktop (office.) und nur fuer mandant_admin (Backend: dasselbe). */}
          {istOfficeHost() && currentUser?.role === "mandant_admin" && (
            <SettingsLink
              icon={Archive}
              tone="teal"
              label="Daten exportieren"
              beschreibung="Vollexport als ZIP und Z3-Export für die Finanzverwaltung"
              onClick={() => navigate("/einstellungen/export")}
            />
          )}
        </Block>
      )}
      </div>
    </div>
  );
}
