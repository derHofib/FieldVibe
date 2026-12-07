import { Link, NavLink, useLocation } from "react-router-dom";

import { useKundenAuth } from "../context/KundenAuthContext";
import { useRechtliches } from "../hooks/useRechtliches";
import { initialenAus } from "./apple/Monogramm";
import { ThemeToggle } from "./ThemeToggle";
import { RechtlicheLinks } from "./RechtlicheLinks";
import { SeitenGrenze } from "./ErrorBoundary";

const NAV_ITEMS = [
  { to: "/portal/uebersicht", label: "Übersicht" },
  { to: "/portal/auftraege", label: "Aufträge" },
  { to: "/portal/anfragen", label: "Anfragen" },
  { to: "/portal/angebote", label: "Angebote" },
  { to: "/portal/rechnungen", label: "Rechnungen" },
  { to: "/portal/dokumente", label: "Dokumente" },
];

export function PortalLayout() {
  const { currentKunde, logout } = useKundenAuth();
  const { data: rechtliches } = useRechtliches(currentKunde?.portal_slug ?? undefined);
  const { pathname } = useLocation();
  const betrieb = rechtliches?.anbieter?.name ?? null;
  const breit = pathname === "/portal/uebersicht";

  return (
    <div className="min-h-screen bg-gbg pb-16 md:pb-0">
      <a
        href="#portal-inhalt"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:text-fliess focus:text-label"
      >
        Zum Inhalt springen
      </a>
      <header className="sticky top-0 z-30 border-b border-sep bg-card">
        <div className="mx-auto flex h-[60px] max-w-[1040px] items-center gap-3 px-4">
          <Link to="/portal/uebersicht" className="btn-touch flex min-w-0 items-center gap-3">
            {betrieb && (
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-ap-sm)] bg-tint-solid text-meta font-[650] text-tint-on"
              >
                {initialenAus(betrieb)}
              </span>
            )}
            <b className="truncate text-fliess font-[650] text-label">{betrieb ?? "Kundenportal"}</b>
            {betrieb && <span className="hidden shrink-0 text-meta text-label3 sm:inline">Kundenportal</span>}
          </Link>
          <nav aria-label="Portal-Navigation" className="ml-auto hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `rounded-[var(--radius-ap-sm)] px-2.5 py-1.5 text-[14px] ${isActive ? "font-[650] text-label" : "font-medium text-label2 hover:bg-fill"}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 md:ml-3">
            <span className="hidden text-sekundaer text-label2 lg:inline">{currentKunde?.name}</span>
            <ThemeToggle />
            <button onClick={logout} className="btn-ap px-2.5 text-sekundaer">
              Abmelden
            </button>
          </div>
        </div>
      </header>
      <main id="portal-inhalt" tabIndex={-1} className={`mx-auto px-4 py-6 outline-none ${breit ? "max-w-[1040px] md:py-8" : "max-w-2xl"}`}>
        <SeitenGrenze />
      </main>
      <footer>
        <RechtlicheLinks className="px-3 pb-4" portalSlug={currentKunde?.portal_slug ?? undefined} barrierefreiheit />
      </footer>
      <nav aria-label="Portal-Navigation (mobil)" className="fixed bottom-0 left-0 right-0 z-30 flex border-t border-sep bg-card md:hidden">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `btn-touch flex-1 py-3 text-center text-sekundaer font-medium ${isActive ? "font-semibold text-label" : "text-label2"}`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
