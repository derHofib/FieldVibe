import type { ReactNode } from "react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { istOfficeHost } from "../../office/hostname";

/** Sheet (Abschnitt 4.1/5.3): auf Mobil ein iOS-Sheet von unten mit Griff,
 * auf Desktop/Tablet (>=768px) derselbe Inhalt als zentrierter Dialog
 * (540px) -- eine Komponente statt zweier Implementierungen, Umschaltung
 * rein per CSS-Breakpoint. `links`/`rechts` sind die Leisten-Aktionen
 * (z. B. "Abbrechen"/"Weiter"). Traegt .ap-sheet-surface fuer die im
 * Dunkelmodus abweichenden Flaechenfarben (siehe index.css). */
export function Sheet({
  offen,
  onClose,
  titel,
  links,
  rechts,
  vollbild = false,
  aktion,
  children,
}: {
  offen: boolean;
  onClose: () => void;
  titel: string;
  links?: ReactNode;
  rechts?: ReactNode;
  /** Mobil bildschirmfuellend statt 92vh-Sheet -- fuer lange Formulare, bei
   * denen der freie Streifen oben nur Platz kostet. Desktop unveraendert. */
  vollbild?: boolean;
  /** Feste Hauptaktion unten (Feld-App, Mockup `.cta`): ein Knopf, den der
   * Aufrufer selbst baut (`FeldHauptaktion`-Optik per `.btn-ap-primary`).
   * Im Office ignoriert, dort bleibt die Aktion im Inhalt bzw. in der Kopfzeile. */
  aktion?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!offen) return;
    function aufTaste(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", aufTaste);
    return () => document.removeEventListener("keydown", aufTaste);
  }, [offen, onClose]);

  if (!offen) return null;
  // Feld-Look (große Felder, feste Hauptaktion) nur in der Feld-App; die
  // Office-Shell nutzt dasselbe Sheet als zentrierten Dialog und bleibt unberührt.
  const feld = !istOfficeHost();

  // Office: derselbe Inhalt als schwebendes Seitenpanel mit Scrim (Zielbild office-anlegen-panel);
  // die Leistenaktionen wandern in die Fußleiste, damit Hauptaktion und Abbrechen unten rechts liegen.
  if (istOfficeHost()) {
    const hatFuss = !!(links || rechts);
    return createPortal(
      <div className="panel-scrim fixed inset-0 z-50 flex justify-end" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={titel}
          onClick={(e) => e.stopPropagation()}
          className="ap-sheet-surface office-flaechen m-2.5 flex h-[calc(100%-1.25rem)] w-[460px] max-w-[calc(100%-1.25rem)] flex-col rounded-[var(--radius-ap-blatt)] bg-gbg shadow-float"
        >
          <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
            <h2 className="ap-heading min-w-0 truncate text-[18px] font-semibold text-label">{titel}</h2>
            <button type="button" onClick={onClose} aria-label="Schließen" className="btn-ap-toolbar shrink-0">
              <X size={16} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
          {hatFuss && (
            <div className="flex items-center justify-end gap-2 border-t border-sep px-5 py-3.5">
              <div className="[&_button]:inline-flex [&_button]:h-8 [&_button]:items-center [&_button]:rounded-[var(--radius-ap-sm)] [&_button]:px-3.5 [&_button]:text-sekundaer [&_button]:font-medium [&_button]:text-label [&_button]:shadow-[inset_0_0_0_1px_var(--sepstrong)]">
                {links}
              </div>
              <div className="[&_button]:inline-flex [&_button]:h-8 [&_button]:items-center [&_button]:rounded-[var(--radius-ap-sm)] [&_button]:bg-tint-solid [&_button]:px-3.5 [&_button]:text-sekundaer [&_button]:font-medium [&_button]:text-tint-on">
                {rechts}
              </div>
            </div>
          )}
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titel}
        onClick={(e) => e.stopPropagation()}
        className={`ap-sheet-surface ${feld ? "sheet-feld" : ""} flex w-full flex-col bg-gbg md:max-h-[85vh] md:w-[540px] md:rounded-[12px] ${
          vollbild
            ? "h-[100dvh] pt-[env(safe-area-inset-top)] md:h-auto md:pt-0"
            : `max-h-[92vh] ${feld ? "rounded-t-[22px]" : "rounded-t-[12px]"}`
        }`}
      >
        {!vollbild && (
          <div className="flex justify-center pt-2 md:hidden">
            <span className="h-[5px] w-9 rounded-full bg-label3" aria-hidden="true" />
          </div>
        )}
        <div className={`flex items-center px-4 py-3 ${feld ? "" : "border-b-[0.5px] border-sep"}`}>
          <div className="flex min-w-16 flex-1 justify-start">{links}</div>
          <h2 className={`shrink-0 px-2 text-zeile text-label ${feld ? "font-[650]" : "font-semibold"}`}>{titel}</h2>
          <div className="flex min-w-16 flex-1 justify-end">{rechts}</div>
        </div>
        <div className={`flex-1 overflow-y-auto ${feld ? "sheet-feld-inhalt" : ""}`}>{children}</div>
        {feld && aktion && (
          <div className="px-4 pt-2 pb-[calc(16px+env(safe-area-inset-bottom))] [&>*]:min-h-[54px] [&>*]:w-full [&>*]:rounded-[18px] [&>*]:text-[16.5px] [&>*]:font-[650]">
            {aktion}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
