import { ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Abschnittskopf der Feld-Listen (Mockup `.fsec`): 13 px, halbfett, leise,
 * Zähler oder Hinweis rechts. */
export function FeldAbschnitt({ titel, rechts }: { titel: ReactNode; rechts?: ReactNode }) {
  return (
    <div className="mx-1 mt-[18px] mb-2 flex items-baseline justify-between text-sekundaer font-semibold text-label3">
      <h2>{titel}</h2>
      {rechts && <span className="font-medium">{rechts}</span>}
    </div>
  );
}

/** Karte um eine Gruppe von `FeldZeile`n. */
export function FeldKartenListe({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`card-ap card-feld overflow-hidden py-0.5 ${className}`}>{children}</div>;
}

/** Kachel links in einer Zeile: Initialen (Kunden, Personen) oder Symbol,
 * neutral wie `.ico`/`.av.sq` im Mockup. */
export function FeldKachel({ initialen, icon: Icon, groesse = 42 }: { initialen?: string; icon?: LucideIcon; groesse?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-[11px] bg-fill2 text-sekundaer font-[650] text-label2"
      style={{ width: groesse, height: groesse }}
    >
      {Icon ? <Icon size={20} strokeWidth={1.75} /> : initialen}
    </span>
  );
}

export function initialenVon(name: string): string {
  return name
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((t) => t[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Listenzeile (Mockup `.lr`): Kachel, Titel 16 px halbfett, Unterzeile
 * 13,5 px, optional Zusatz rechts (Pille, Zähler) und Pfeil. Haarlinie
 * beginnt am Text. Als Link, Knopf oder reine Zeile. */
export function FeldZeile({
  kachel,
  titel,
  unter,
  rechts,
  to,
  onClick,
  last = false,
  pfeil = true,
  titelZweizeilig = false,
}: {
  kachel?: ReactNode;
  titel: ReactNode;
  unter?: ReactNode;
  rechts?: ReactNode;
  to?: string;
  onClick?: () => void;
  last?: boolean;
  pfeil?: boolean;
  // Lange Titel neben breiter Pille (z. B. Einsätze im Auftrag) sonst nach wenigen Zeichen abgeschnitten.
  titelZweizeilig?: boolean;
}) {
  const inhalt = (
    <>
      {kachel}
      <span className="min-w-0 flex-1 text-left">
        <span className={`block ${titelZweizeilig ? "line-clamp-2" : "truncate"} text-[16px] font-semibold tracking-[-0.01em] text-label`}>{titel}</span>
        {unter && <span className="block truncate text-[13.5px] text-label3">{unter}</span>}
      </span>
      {rechts}
      {(to || onClick) && pfeil && <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />}
    </>
  );
  const klasse = "relative flex min-h-[60px] w-full items-center gap-3 px-4 py-[11px] active:bg-fill";
  const linie = !last && <span aria-hidden="true" className={`absolute right-0 bottom-0 h-px bg-sep ${kachel ? "left-[70px]" : "left-4"}`} />;
  if (to) {
    return (
      <Link to={to} className={klasse}>
        {inhalt}
        {linie}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={klasse}>
        {inhalt}
        {linie}
      </button>
    );
  }
  return (
    <div className={klasse}>
      {inhalt}
      {linie}
    </div>
  );
}

/** Zähler-Marke rechts in einer Zeile ("2 offen"). */
export function FeldZaehler({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-fill px-2.5 text-sekundaer font-semibold text-label">
      {children}
    </span>
  );
}
