import { ChevronDown, UserPlus } from "lucide-react";
import type { ReactNode } from "react";

import { Monogramm } from "../components/apple/Monogramm";

/** Typ 1 (Liste mit Detail): Liste links, Detail rechts, beides bis an den Rand des Inhaltsblatts.
 * Negative Ränder heben das Padding von `<main>` auf; die Höhe richtet sich nach dem Fenster, damit Liste
 * und Detail getrennt scrollen und die Kopfzeile der Seite stehen bleibt. */
export function ListeDetailRahmen({
  liste,
  detail,
  listenbreite = 380,
  listeRef,
  onZiehenStart,
}: {
  liste: ReactNode;
  /** null = nur die Liste, volle Breite (Seiten ohne Detailspalte). */
  detail: ReactNode | null;
  listenbreite?: number;
  listeRef?: React.Ref<HTMLDivElement>;
  /** Ziehgriff zwischen Liste und Detail (Breite der Liste verstellbar). */
  onZiehenStart?: (e: React.MouseEvent) => void;
}) {
  return (
    <div className="-mx-5 -mb-5 flex h-[calc(100vh-8.75rem)] min-h-[420px] border-t border-sep">
      <div
        ref={listeRef}
        style={detail === null ? undefined : { width: listenbreite }}
        className={`overflow-y-auto ${detail === null ? "flex-1" : "shrink-0 border-r border-sep"}`}
      >
        {liste}
      </div>
      {detail !== null && onZiehenStart && (
        <div
          onMouseDown={onZiehenStart}
          role="separator"
          aria-orientation="vertical"
          aria-label="Listenbreite ändern"
          className="z-[2] -mx-[3px] w-[6px] shrink-0 cursor-col-resize hover:bg-tint/20"
        />
      )}
      {detail !== null && (
        // Unteres Padding innen statt am Scroll-Container: sonst klebt eine sticky Fußleiste im Detail um das
        // Padding zu hoch und Inhalt scrollt sichtbar darunter durch.
        <div className="min-w-0 flex-1 overflow-y-auto px-6 pt-5">
          <div className="flex min-h-full flex-col pb-5">{detail}</div>
        </div>
      )}
    </div>
  );
}

/** Einklappbarer Gruppenkopf (Mockup `.grp`): Pfeil, Name, Zahl. */
export function ListenGruppenKopf({
  titel,
  anzahl,
  offen,
  onUmschalten,
  warnung = false,
}: {
  titel: string;
  anzahl: number;
  offen: boolean;
  onUmschalten: () => void;
  /** Gruppe mit Handlungsbedarf (z. B. Überfällig): Titel in Fehlerfarbe. */
  warnung?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onUmschalten}
      aria-expanded={offen}
      className={`sticky top-0 z-[1] flex w-full items-center gap-2 border-b border-sep bg-[color-mix(in_srgb,var(--fill)_55%,var(--panel))] px-5 py-2.5 text-left text-sekundaer font-semibold ${warnung ? "text-st-fehlt" : "text-label2"}`}
    >
      <ChevronDown
        size={14}
        strokeWidth={2}
        aria-hidden="true"
        className={`shrink-0 transition-transform duration-150 ${offen ? "" : "-rotate-90"}`}
      />
      <span>{titel}</span>
      <span className="font-medium text-label3">{anzahl}</span>
    </button>
  );
}

/** Zeile einer Listenspalte (Mockup `.vrow`): Kopfzeile aus Nummer und Kunde mit Datum rechts, Titel,
 * Pillen mit Monogramm rechts unten. Gewählt = zarte Akzentfläche und Lime-Strich links. */
export function ListenZeile({
  kopf,
  datum,
  datumUeberfaellig = false,
  titel,
  titelKlasse = "",
  gewaehlt,
  onKlick,
  pillen,
  person,
  ohnePerson = false,
  ungelesen = false,
  children,
  zeilenRef,
  vorne,
}: {
  kopf: ReactNode;
  datum?: ReactNode;
  datumUeberfaellig?: boolean;
  titel: ReactNode;
  titelKlasse?: string;
  gewaehlt: boolean;
  onKlick: () => void;
  pillen?: ReactNode;
  /** Name der zugewiesenen Person (Monogramm rechts unten). */
  person?: string | null;
  /** true: Symbol "nicht zugewiesen" statt Monogramm. */
  ohnePerson?: boolean;
  ungelesen?: boolean;
  /** Zusatzzeilen zwischen Titel und Pillen (z. B. Textauszug). */
  children?: ReactNode;
  zeilenRef?: React.Ref<HTMLButtonElement>;
  /** Bedienelement links neben der Zeile (z. B. Abhak-Kreis); steht außerhalb des Zeilen-Buttons, weil Buttons sich nicht verschachteln lassen. */
  vorne?: ReactNode;
}) {
  const hatFuss = pillen || person || ohnePerson;
  const zeile = (
    <button
      ref={zeilenRef}
      type="button"
      onClick={onKlick}
      aria-current={gewaehlt ? "true" : undefined}
      className={`relative block w-full border-b border-sep py-3.5 pr-5 text-left ${vorne ? "pl-12" : "pl-5"} ${
        gewaehlt
          ? "bg-acc-soft before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-acc-line"
          : "hover:bg-fill"
      }`}
    >
      <span className="flex items-baseline justify-between gap-3 text-meta text-label3">
        <span className="flex min-w-0 items-center gap-1.5">
          {ungelesen && <span className="h-2 w-2 shrink-0 rounded-full bg-st-neu-dot" role="img" aria-label="Ungelesen" />}
          <span className="truncate">{kopf}</span>
        </span>
        {datum && (
          <span className={`shrink-0 whitespace-nowrap tabular-nums ${datumUeberfaellig ? "font-medium text-st-fehlt" : ""}`}>
            {datum}
          </span>
        )}
      </span>
      <span className={`mt-1 block truncate text-karte font-semibold text-label ${titelKlasse}`}>{titel}</span>
      {children}
      {hatFuss && (
        <span className="mt-2 flex min-h-[26px] items-center gap-1.5">
          {pillen}
          <span className="ml-auto shrink-0">
            {person ? (
              <Monogramm name={person} groesse={26} ringKlasse="ring-card" />
            ) : ohnePerson ? (
              <span
                title="Nicht zugewiesen"
                className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-dashed border-sepstrong text-label3"
              >
                <UserPlus size={13} strokeWidth={1.75} aria-hidden="true" />
                <span className="sr-only">Nicht zugewiesen</span>
              </span>
            ) : null}
          </span>
        </span>
      )}
    </button>
  );
  if (!vorne) return zeile;
  return (
    <div className="relative">
      <div className="absolute top-[15px] left-4 z-[2]">{vorne}</div>
      {zeile}
    </div>
  );
}

/** "seit 2 Tagen" / "seit gestern" bei Überfälligkeit, sonst "Mi., 02.12.". */
export function faelligText(iso: string | null, ueberfaellig: boolean, tageUeber: number): string | null {
  if (!iso) return null;
  if (ueberfaellig) return tageUeber <= 1 ? "seit gestern" : `seit ${tageUeber} Tagen`;
  const [j, m, t] = iso.slice(0, 10).split("-").map(Number);
  return new Date(j, m - 1, t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
}

/** Kennzahl-Kachel über einer Arbeitsliste, die zugleich Filter ist (Rechnungen, Angebote, Projekte): Klick setzt
 * bzw. löst den Filter, `punkt` ist die Statusfarbe vor dem Label. Ohne `onClick` ist sie reine Anzeige. */
export function FilterKachel({
  label,
  wert,
  text,
  punkt,
  aktiv = false,
  onClick,
}: {
  label: string;
  wert: string;
  text: string;
  punkt?: string;
  aktiv?: boolean;
  onClick?: () => void;
}) {
  const inhalt = (
    <>
      <span className="flex items-center gap-1.5 truncate text-sekundaer font-medium text-label2">
        {punkt && <span className={`h-2 w-2 shrink-0 rounded-full ${punkt}`} aria-hidden="true" />}
        {label}
      </span>
      <span className="mt-1 block truncate text-[24px] leading-8 font-semibold tracking-[-0.02em] tabular-nums text-label">{wert}</span>
      <span className="block truncate text-sekundaer text-label2" title={text}>
        {text}
      </span>
    </>
  );
  if (!onClick) return <div className="card-ap min-w-0 px-[18px] py-3.5">{inhalt}</div>;
  return (
    <button
      type="button"
      aria-pressed={aktiv}
      onClick={onClick}
      className={`card-ap min-w-0 px-[18px] py-3.5 text-left hover:bg-fill ${aktiv ? "outline-2 outline-acc" : ""}`}
    >
      {inhalt}
    </button>
  );
}
