import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Folder, Layers, MoreHorizontal, type LucideIcon } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { notificationsApi } from "../api/endpoints";
import { vorgaengeLink } from "../config/vorgaengeFilter";
import { useAuth } from "../context/AuthContext";
import type { FilterBedingung } from "./filter/typen";

interface Tab {
  key: string;
  label: string;
  icon: LucideIcon;
  route: string;
}

// Abschnitt 5.3 / Etappe E: schwebende Leiste mit genau 4 festen Tabs, aktiver Tab als Lime-Pille, kein wischbarer/individualisierbarer
// Zusatzbereich mehr und kein schwebender Plus-Button (das ist Material
// Design, nicht HIG -- "+" gehoert stattdessen in die Werkzeugleiste der
// jeweiligen Liste). Alles, was vorher ueber die frei waehlbare Rotunde
// erreichbar war, liegt jetzt vollstaendig unter "Mehr" (siehe MehrPage.tsx).
const HEUTE_BEDINGUNG: FilterBedingung = { feld: "faellig", op: "relativ", wert: { relativ: "heute" } };

const TABS: Tab[] = [
  { key: "heute", label: "Heute", icon: CalendarDays, route: vorgaengeLink("/feed", [HEUTE_BEDINGUNG]) },
  { key: "auftraege", label: "Aufträge", icon: Layers, route: "/auftraege" },
  { key: "projekte", label: "Projekte", icon: Folder, route: "/projekte" },
  { key: "mehr", label: "Mehr", icon: MoreHorizontal, route: "/mehr" },
];


export function BottomNav() {
  const location = useLocation();
  const { currentUser } = useAuth();
  // loesch_ansicht sieht ausschliesslich den Papierkorb (siehe
  // app/api/routes/papierkorb.py) -- Meldungen wuerden fuer diese Rolle nur
  // mit 403 scheitern, daher gar nicht erst laden.
  const nurPapierkorb = currentUser?.role === "loesch_ansicht";
  const { data: unread } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.list(true),
    enabled: !nurPapierkorb,
  });
  // "Meldungen" ist jetzt ein Eintrag im "Mehr"-Tab statt eines eigenen
  // fixen Slots -- der ungelesen-Zaehler wandert deshalb als Sammel-Badge
  // auf das "Mehr"-Symbol selbst (verbreitetes iOS-Muster fuer einen
  // "Mehr"-Tab, der mehrere Unterseiten buendelt).
  const unreadCount = unread?.length ?? 0;
  const aufFeed = location.pathname === "/feed";
  // Unterseiten ordnen sich dem Tab zu, unter dem man sie öffnet (Einsatz
  // unter "Aufträge", Kunden/Material/Arbeitszeit usw. unter "Mehr"); Seiten
  // ohne Zuordnung (z. B. /neu, /suche) lassen alle Tabs inaktiv.
  const pfad = location.pathname;
  const unter = (...praefixe: string[]) => praefixe.some((p) => pfad === p || pfad.startsWith(`${p}/`));
  const aktivByKey: Record<string, boolean> = {
    heute: aufFeed,
    auftraege: unter("/auftraege", "/vorgaenge"),
    projekte: unter("/projekte"),
    mehr: unter(
      "/mehr", "/kunden", "/partner", "/material", "/pruefmittel", "/meine-aufgaben", "/statistik", "/postfach",
      "/benachrichtigungen", "/profil", "/einstellungen", "/anfragen", "/rechnungen", "/dispo", "/formulare",
    ),
  };

  return (
    <>
      {/* Verlauf, damit Inhalt unter der schwebenden Leiste ausblendet statt hart abzureißen. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[120px] bg-gradient-to-t from-gbg from-40% to-transparent"
      />
      <nav
        aria-label="Hauptnavigation"
        className="fixed inset-x-3 z-40 mx-auto flex h-[66px] max-w-[calc(42rem-1.5rem)] items-center rounded-[24px] bg-[color-mix(in_srgb,var(--card)_88%,transparent)] px-1.5 shadow-float backdrop-blur-xl"
        style={{ bottom: "calc(14px + env(safe-area-inset-bottom))" }}
      >
        {TABS.map((tab) => {
          const isActive = aktivByKey[tab.key];
          return (
            <Link
              key={tab.key}
              to={tab.route}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-1 flex-col items-center justify-center gap-[3px] text-[10.5px] font-[550] ${
                isActive ? "text-label" : "text-label3"
              }`}
              style={{ minHeight: 56 }}
            >
              <span
                className={`relative flex h-[30px] w-[52px] items-center justify-center rounded-full ${
                  isActive ? "bg-acc text-acc-on" : ""
                }`}
              >
                <tab.icon size={22} strokeWidth={1.75} aria-hidden="true" />
                {tab.key === "mehr" && unreadCount > 0 && (
                  <span className="absolute top-0 right-0 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-st-fehlt-dot px-1 text-nav font-bold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </span>
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
