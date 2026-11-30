import { useQuery } from "@tanstack/react-query";
import { LayoutDashboard, Building2, Users, ScrollText, ShieldCheck, ArrowUpCircle, Settings, Bug, LogOut } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

import { fehlerberichteApi } from "../api/endpoints";
import { useAuth } from "../context/AuthContext";
import { Logo } from "./brand/Logo";
import { AktionsMenue } from "./AktionsMenue";
import { Monogramm } from "./apple/Monogramm";
import { Rahmen, Schiene, Spalte, SpaltenEintrag, SpaltenGruppe } from "./rahmen/Rahmen";
import { rolleLabel } from "../utils/anzeigeNamen";
import { ThemeToggle } from "./ThemeToggle";
import { SeitenGrenze } from "./ErrorBoundary";

const NAV_ITEMS: { to: string; label: string; icon: typeof LayoutDashboard }[] = [
  { to: "/uebersicht", label: "Übersicht", icon: LayoutDashboard },
  { to: "/mandanten", label: "Mandanten", icon: Building2 },
  { to: "/accounts", label: "Accounts", icon: Users },
  { to: "/audit-log", label: "Audit-Log", icon: ScrollText },
  { to: "/bugfixes", label: "Bugs & Ideen", icon: Bug },
  { to: "/dsgvo", label: "DSGVO", icon: ShieldCheck },
  { to: "/update", label: "Update", icon: ArrowUpCircle },
  { to: "/einstellungen", label: "Einstellungen", icon: Settings },
];

function useSeitentitel(): string {
  const { pathname } = useLocation();
  if (pathname.startsWith("/mandanten/")) return "Mandant bearbeiten";
  if (pathname.startsWith("/bugfixes/")) return "Bericht";
  const treffer = NAV_ITEMS.find((item) => pathname.startsWith(item.to));
  return treffer?.label ?? "";
}

export function Layout() {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const seitentitel = useSeitentitel();
  // Gleiche Query-Keys wie die Zaehler-Kacheln der Bugfixes-Seite (ohne Mandantenfilter).
  const { data: fehlerZaehler } = useQuery({
    queryKey: ["fehlerberichte", "zaehler", "", "fehler"],
    queryFn: () => fehlerberichteApi.zaehler(undefined, "fehler"),
    refetchInterval: 60_000,
  });
  const { data: ideenZaehler } = useQuery({
    queryKey: ["fehlerberichte", "zaehler", "", "idee"],
    queryFn: () => fehlerberichteApi.zaehler(undefined, "idee"),
    refetchInterval: 60_000,
  });
  // Offene Fehler plus noch ungeprüfte Ideen; freigegebene Ideen warten nur auf Claude.
  const offeneBugfixes =
    (fehlerZaehler ? fehlerZaehler.neu + fehlerZaehler.gesichtet + fehlerZaehler.in_arbeit : 0) + (ideenZaehler?.neu ?? 0);

  return (
    <div className="office-flaechen min-h-screen bg-gbg text-label">
      <Rahmen
        schiene={
          <Schiene
            logo={<Logo variante="pin" hoehe={28} />}
            ariaLabel="Bereiche"
            bereiche={[
              { key: "plattform", label: "Plattform", icon: Building2, aktiv: true, onWaehlen: () => navigate("/uebersicht") },
            ]}
            unten={
              <AktionsMenue
                label="Benutzermenü"
                richtung="oben"
                eintraege={[{ label: "Abmelden", icon: LogOut, onClick: logout, destruktiv: true }]}
                ausloeser={({ offen }) => (
                  <span className={`flex items-center justify-center rounded-full p-0.5 hover:bg-fill ${offen ? "bg-fill" : ""}`}>
                    <Monogramm name={currentUser?.name ?? "?"} groesse={32} />
                  </span>
                )}
              />
            }
          />
        }
        spalte={
          <Spalte titel="Plattform" untertitel={`${currentUser?.name ?? ""} · ${rolleLabel(currentUser?.role)}`}>
            <nav aria-label="Hauptnavigation">
              <SpaltenGruppe name="Verwaltung">
                {NAV_ITEMS.map((item) => (
                  <SpaltenEintrag
                    key={item.to}
                    to={item.to}
                    icon={item.icon}
                    label={item.label}
                    aktiv={pathname.startsWith(item.to)}
                    zaehler={item.to === "/bugfixes" && offeneBugfixes > 0 ? offeneBugfixes : undefined}
                    zaehlerLabel={`${offeneBugfixes} offene Fehler und neue Ideen`}
                    warnung
                  />
                ))}
              </SpaltenGruppe>
            </nav>
          </Spalte>
        }
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="ap-heading truncate text-titel-desktop font-semibold text-label">{seitentitel}</h1>
          <ThemeToggle />
        </div>
        <SeitenGrenze />
      </Rahmen>
    </div>
  );
}
