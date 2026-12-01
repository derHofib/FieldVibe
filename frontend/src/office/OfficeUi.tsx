import type { LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { Karte as KarteApple } from "../components/apple/Karte";
import { SeitenKopfSymbole } from "./SeitenKopfSymbole";

/** Kleine, geteilte Bausteine der Desktop-Oberflaeche (Abschnitt 5, Toolbar/
 * Werkzeugleiste). Bewusst hier gebuendelt statt in components/apple/: sie
 * setzen eine breite Flaeche voraus und waeren in der Handy-App fehl am
 * Platz. Farben/Toene kommen ausschliesslich aus den Apple-Design-Token
 * (siehe index.css), keine Tailwind-Palettenfarben mehr. */

export function SeitenKopf({
  titel,
  anzahl,
  untertitel,
  zusatz,
  children,
}: {
  titel: string;
  anzahl?: number;
  /** Kurzer Zusatz hinter dem Titel (z. B. "8 offen · 2 überfällig"), statt der reinen Zahl. */
  zusatz?: ReactNode;
  /** Ein erklärender Satz unter dem Titel (ohne Fachbegriffe). */
  untertitel?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="ap-heading text-titel-desktop font-semibold text-label">
          {titel}
          {anzahl !== undefined && anzahl > 0 && <span className="ml-2 text-sekundaer font-medium text-label3">{anzahl}</span>}
          {zusatz && <span className="ml-2 text-sekundaer font-medium text-label3">{zusatz}</span>}
        </h1>
        {untertitel && <p className="mt-1 max-w-[720px] text-sekundaer text-label2">{untertitel}</p>}
      </div>
      {/* Reihenfolge rechts: Umschalter und Sonstiges, Glocke, Hell/Dunkel, dann die
          eine gefuellte Hauptaktion (.btn-ap-primary) -- unabhaengig von der Kindreihenfolge. */}
      <div className="flex items-center gap-2 [&>.btn-ap-primary]:order-3">
        {children}
        <SeitenKopfSymbole />
      </div>
    </div>
  );
}

/** Umschalter fuer gleichrangige Ansichten (Liste/Kanban/Raster,
 * Rechnungen/Angebote, Uebersicht/Editor) -- optisch dasselbe Segmented-
 * Control-Muster wie components/apple/SegmentedControl.tsx, hier aber mit
 * Symbolen statt nur Text (die Ansichten sind sonst schwer auseinander-
 * zuhalten) und deshalb als eigene Variante statt geteilter Komponente. */
export function AnsichtUmschalter<T extends string>({
  wert,
  optionen,
  onWechsel,
}: {
  wert: T;
  optionen: { wert: T; label: string; icon: LucideIcon }[];
  onWechsel: (wert: T) => void;
}) {
  return (
    <div role="group" aria-label="Ansicht" className="inline-flex gap-0.5 rounded-[10px] bg-fill2 p-[3px] dark:bg-fill">
      {optionen.map((option) => {
        const Icon = option.icon;
        const aktiv = option.wert === wert;
        return (
          <button
            key={option.wert}
            type="button"
            onClick={() => onWechsel(option.wert)}
            aria-pressed={aktiv}
            title={option.label}
            className={`flex h-[26px] items-center gap-1.5 rounded-[7px] px-2.5 text-sekundaer transition-colors ${
              aktiv ? "bg-thumb font-semibold text-label shadow-card" : "font-medium text-label2 hover:text-label"
            }`}
          >
            <Icon size={13} strokeWidth={2} aria-hidden="true" />
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function Karte({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div className={`card-ap ${className}`} style={style}>
      {children}
    </div>
  );
}

/** Kennzahl-Kachel (Buchhaltung). `ton` faerbt nur den Zusatztext, nicht die
 * Flaeche -- kraeftige Farbflaechen sind laut Abschnitt 3 bewusst vermieden,
 * die Status-Token uebernehmen die Rolle der frueheren rose/emerald-Toene. */
export function KennzahlKarte({
  label,
  wert,
  zusatz,
  ton = "neutral",
  icon: Icon,
  wertKlasse = "text-label",
  onClick,
}: {
  label: string;
  wert: string;
  zusatz?: string;
  ton?: "neutral" | "warnung" | "gut";
  icon?: LucideIcon;
  wertKlasse?: string;
  /** Macht die Kachel zum Button (z. B. um einen Filter zu setzen). */
  onClick?: () => void;
}) {
  const zusatzKlasse =
    ton === "warnung"
      ? "text-st-fehlt font-semibold"
      : ton === "gut"
        ? "text-st-erledigt font-semibold"
        : "text-label2";

  const inhalt = (
    <>
      <p className="mb-2 flex items-center gap-1.5 text-sekundaer font-semibold text-label2">
        {Icon && <Icon size={13} strokeWidth={2} aria-hidden="true" />}
        {label}
      </p>
      <p className={`ap-heading text-titel-mobil font-semibold tabular-nums ${wertKlasse}`}>{wert}</p>
      {zusatz && <p className={`mt-1 text-sekundaer ${zusatzKlasse}`}>{zusatz}</p>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="card-ap block w-full p-4 text-left hover:bg-fill">
        {inhalt}
      </button>
    );
  }
  return <Karte className="p-4">{inhalt}</Karte>;
}

/** Waagerecht scrollbarer Rahmen fuer Tabellen -- ohne ihn schiebt eine breite
 * Tabelle die ganze Seite seitlich weg. */
export function TabellenRahmen({ children }: { children: ReactNode }) {
  return (
    <KarteApple innen={false} className="overflow-hidden">
      <div className="overflow-x-auto">{children}</div>
    </KarteApple>
  );
}
