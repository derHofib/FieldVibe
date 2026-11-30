import type { LucideIcon } from "lucide-react";
import { ChevronDown, PanelLeftClose } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Gemeinsamer Rahmen von Office und Super-Admin (Menue-Variante B): Schiene
 * links, daneben ein Inhaltsblatt mit Navigationsspalte und Hauptbereich.
 * Das Blatt scrollt mit dem Fenster (kein eigener Scrollbereich), damit
 * klebende Leisten der Seiten (sticky) weiter am Fenster haengen. */
export function Rahmen({
  schiene,
  spalte,
  children,
  hauptKlasse = "px-5 py-5",
}: {
  schiene: ReactNode;
  /** null = Spalte eingeklappt bzw. nicht vorhanden. */
  spalte: ReactNode;
  children: ReactNode;
  hauptKlasse?: string;
}) {
  return (
    <div className="flex items-start py-2.5 pr-2.5">
      {schiene}
      <div className="ap-sheet-surface flex min-h-[calc(100vh-1.25rem)] min-w-0 flex-1 rounded-[var(--radius-ap-blatt)] border-[0.5px] border-sepstrong bg-panel">
        {spalte}
        <main className={`min-w-0 flex-1 ${hauptKlasse}`}>{children}</main>
      </div>
    </div>
  );
}

export interface SchienenBereich {
  key: string;
  label: string;
  icon: LucideIcon;
  aktiv: boolean;
  onWaehlen: () => void;
}

export function Schiene({
  logo,
  bereiche,
  ariaLabel = "Arbeitsbereiche",
  oben,
  unten,
}: {
  logo: ReactNode;
  bereiche: SchienenBereich[];
  ariaLabel?: string;
  /** Zusatzknopf unter dem Logo (z. B. Spalte wieder ausklappen). */
  oben?: ReactNode;
  unten: ReactNode;
}) {
  return (
    <aside className="sticky top-0 flex h-screen w-[68px] shrink-0 flex-col items-center gap-1 pt-3.5 pb-3.5">
      <div className="mt-1 mb-3.5 flex h-7 items-center">{logo}</div>
      {oben}
      <nav aria-label={ariaLabel} className="flex flex-col items-center gap-1">
        {bereiche.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={b.onWaehlen}
            aria-current={b.aktiv ? "true" : undefined}
            className={`flex w-[60px] flex-col items-center gap-[3px] py-[3px] text-[10px] leading-tight font-semibold ${
              b.aktiv ? "text-label" : "text-label2 hover:text-label"
            }`}
          >
            <span
              className={`flex h-8 w-10 items-center justify-center rounded-[10px] ${
                b.aktiv ? "bg-tint-solid text-tint-on" : "text-label2 hover:bg-fill"
              }`}
            >
              <b.icon size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            {b.label}
          </button>
        ))}
      </nav>
      <div className="flex-1" />
      <div className="flex flex-col items-center gap-1">{unten}</div>
    </aside>
  );
}

/** Reiner Symbolknopf am Fuss der Schiene (Suche, Meldungen). */
export function SchienenKnopf({
  icon: Icon,
  label,
  titel,
  onClick,
  to,
  punkt = false,
}: {
  icon: LucideIcon;
  label: string;
  titel?: string;
  onClick?: () => void;
  to?: string;
  /** Roter Punkt: es gibt Ungelesenes. */
  punkt?: boolean;
}) {
  const klasse =
    "relative flex h-8 w-10 items-center justify-center rounded-[10px] text-label2 hover:bg-fill hover:text-label";
  const inhalt = (
    <>
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
      {punkt && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-2 h-[7px] w-[7px] rounded-full bg-st-fehlt-dot shadow-[0_0_0_2px_var(--gbg)]"
        />
      )}
    </>
  );
  if (to) {
    return (
      <Link to={to} aria-label={label} title={titel ?? label} className={klasse}>
        {inhalt}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={label} title={titel ?? label} className={klasse}>
      {inhalt}
    </button>
  );
}

/** Navigationsspalte (212 px) im Blatt. */
export function Spalte({
  titel,
  untertitel,
  onEinklappen,
  einklappLabel = "Seitenleiste einklappen",
  children,
  fuss,
}: {
  titel: string;
  untertitel?: string;
  onEinklappen?: () => void;
  einklappLabel?: string;
  children: ReactNode;
  fuss?: ReactNode;
}) {
  return (
    <aside className="sticky top-2.5 flex h-[calc(100vh-1.25rem)] w-[212px] shrink-0 flex-col self-start rounded-l-[var(--radius-ap-blatt)] border-r-[0.5px] border-sep bg-[color-mix(in_srgb,var(--fill)_45%,var(--panel))] p-2.5">
      <div className="flex items-start justify-between gap-2 px-2 pt-2 pb-1">
        <h2 className="truncate text-zeile font-semibold text-label">{titel}</h2>
        {onEinklappen && (
          <button
            type="button"
            onClick={onEinklappen}
            aria-label={einklappLabel}
            title="Einklappen"
            className="btn-ap-toolbar -mt-1 -mr-1.5 shrink-0"
          >
            <PanelLeftClose size={16} strokeWidth={2} />
          </button>
        )}
      </div>
      {untertitel && <p className="truncate px-2 pb-1.5 text-meta text-label3">{untertitel}</p>}
      <div className="-mx-2.5 flex-1 space-y-1 overflow-x-hidden overflow-y-auto px-2.5">{children}</div>
      {fuss}
    </aside>
  );
}

export function SpaltenGruppe({
  name,
  eingeklappt,
  onUmschalten,
  children,
}: {
  name: string;
  eingeklappt?: boolean;
  onUmschalten?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="pb-1">
      {onUmschalten ? (
        <button
          type="button"
          onClick={onUmschalten}
          aria-expanded={!eingeklappt}
          className="flex w-full items-center justify-between px-2 pt-3 pb-1.5 text-meta font-semibold text-label3 hover:text-label"
        >
          <span>{name}</span>
          <ChevronDown
            size={12}
            strokeWidth={2}
            aria-hidden="true"
            className={`transition-transform duration-150 ${eingeklappt ? "-rotate-90" : ""}`}
          />
        </button>
      ) : (
        <p className="px-2 pt-3 pb-1.5 text-meta font-semibold text-label3">{name}</p>
      )}
      {!eingeklappt && <div className="flex flex-col gap-px">{children}</div>}
    </div>
  );
}

export function SpaltenEintrag({
  icon: Icon,
  label,
  to,
  onClick,
  aktiv = false,
  zaehler,
  zaehlerLabel,
  warnung = false,
}: {
  icon: LucideIcon;
  label: string;
  to?: string;
  onClick?: () => void;
  aktiv?: boolean;
  /** Zahl oder Text rechts; mit `warnung` als roter Badge. */
  zaehler?: ReactNode;
  /** Ausgeschriebene Fassung des Zählers für Screenreader. */
  zaehlerLabel?: string;
  warnung?: boolean;
}) {
  const klasse = `relative flex h-[31px] w-full items-center gap-2.5 rounded-[8px] px-2 text-left text-fliess ${
    aktiv
      ? "bg-card font-semibold text-label shadow-[inset_0_0_0_0.5px_var(--sepstrong)] before:absolute before:top-2 before:bottom-2 before:-left-[9px] before:w-[3px] before:rounded-r-[3px] before:bg-acc-line dark:bg-fill2"
      : "font-medium text-label2 hover:bg-fill hover:text-label"
  }`;
  const inhalt = (
    <>
      <Icon size={16} strokeWidth={2} aria-hidden="true" className={`shrink-0 ${aktiv ? "text-label" : "text-label3"}`} />
      <span className="truncate">{label}</span>
      {zaehler !== undefined && zaehler !== null && (
        <span
          aria-label={zaehlerLabel}
          className={`ml-auto shrink-0 tabular-nums ${
            warnung
              ? "inline-flex h-[18px] items-center rounded-full bg-st-fehlt-bg px-[7px] text-[11px] font-semibold text-st-fehlt"
              : "text-meta font-medium text-label3"
          }`}
        >
          {zaehler}
        </span>
      )}
    </>
  );
  if (to) {
    return (
      <Link to={to} aria-current={aktiv ? "page" : undefined} className={klasse}>
        {inhalt}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} className={klasse}>
      {inhalt}
    </button>
  );
}
