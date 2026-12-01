// Rechtsseitiges Slide-over-Panel -- Industry-Standardmuster fuer
// Detail-/Bearbeiten-Ansichten, die zu viel Inhalt fuer ein zentriertes
// Modal haben (z.B. verschachtelte Unterlisten) oder bei denen der Kontext
// der dahinterliegenden Seite sichtbar bleiben soll. Ersetzt in diesen
// Faellen das aeltere "fixed inset-0 flex items-center justify-center"-
// Modal-Rezept. Schwebendes Blatt mit Scrim (Zielbild office-anlegen-panel),
// siehe fieldvibe-design-Skill.
import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

interface SeitenPanelProps {
  onClose: () => void;
  title: string;
  children: ReactNode;
  // Fuer Inhalte mit mehr Spalten (z.B. Formulare mit Nebeneinander-
  // Layouts) -- Default passt fuer die meisten Detail-/Formular-Panels.
  breit?: boolean;
  // Rueckt das Panel um so viele px vom rechten Rand ab -- fuer gestapelte
  // Panels (z.B. Unterformular-Editor + darueber das Regeln-Panel): das
  // hintere Panel bekommt die Breite des vorderen als Versatz, damit sein
  // rechter Rand sichtbar hinter dem neuen Panel hervorschaut statt
  // komplett verdeckt zu werden (siehe FormBuilderCanvas.tsx).
  versatzRechtsPx?: number;
  // Fußleiste mit Hauptaktionen: steht außerhalb des Scrollbereichs, damit
  // darunter nichts durchscheint (sticky im gepolsterten Scrollbereich ließ
  // einen Streifen Inhalt unter der Leiste sichtbar).
  fuss?: ReactNode;
}

export function SeitenPanel({ onClose, title, children, breit = false, versatzRechtsPx = 0, fuss }: SeitenPanelProps) {
  // Panel wird zunaechst ausserhalb des sichtbaren Bereichs gerendert und
  // erst im naechsten Frame eingeblendet, damit die CSS-Transition beim
  // OEFFNEN greift (ein sofort gesetztes translate-x-0 haette keinen
  // Ausgangszustand zum Uebergang).
  const [eingeblendet, setEingeblendet] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEingeblendet(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      className={`panel-scrim fixed inset-0 z-50 flex justify-end transition-opacity duration-200 ${
        eingeblendet ? "opacity-100" : "opacity-0"
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ marginRight: versatzRechtsPx }}
        className={`ap-sheet-surface office-flaechen m-2.5 flex h-[calc(100%-1.25rem)] w-full ${breit ? "max-w-2xl" : "max-w-[460px]"} flex-col rounded-[var(--radius-ap-blatt)] bg-gbg shadow-float transition-[transform,margin] duration-200 ease-out ${
          eingeblendet ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 className="ap-heading min-w-0 truncate text-zeile font-semibold text-label">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Schließen"
            className="btn-touch btn-ap-toolbar shrink-0"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {fuss && <div className="shrink-0 rounded-b-[var(--radius-ap-blatt)] border-t border-sep bg-gbg px-5 py-3.5">{fuss}</div>}
      </div>
    </div>
  );
}
