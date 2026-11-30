import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { ApiError } from "../api/client";

type ToastArt = "erfolg" | "fehler" | "info";

interface ToastEintrag {
  id: number;
  art: ToastArt;
  text: string;
  aktion?: ToastAktion;
}

export interface ToastAktion {
  label: string;
  onClick: () => void;
}

interface ToastApi {
  /** Mit `aktion` (z. B. "Rückgängig") bleibt der Toast länger stehen, damit man sie erreichen kann. */
  erfolg: (text: string, aktion?: ToastAktion) => void;
  fehler: (text: string) => void;
  info: (text: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const KEIN_TOAST: ToastApi = { erfolg: () => {}, fehler: () => {}, info: () => {} };

// Fehler bleiben länger stehen: man muss sie lesen können, bevor sie verschwinden.
const DAUER_MS: Record<ToastArt, number> = { erfolg: 4000, info: 4000, fehler: 8000 };
const DAUER_MIT_AKTION_MS = 6000;

// Schwebende Leiste: Karte mit --float; nur der Fehler trägt Statusfarbe, Erfolg und Info bleiben neutral.
const STIL: Record<ToastArt, string> = {
  erfolg: "bg-card text-label",
  fehler: "bg-st-fehlt-bg text-st-fehlt",
  info: "bg-card text-label",
};

const ICON_STIL: Record<ToastArt, string> = {
  erfolg: "text-st-erledigt-dot",
  fehler: "",
  info: "text-label3",
};

const ICON = { erfolg: CheckCircle2, fehler: XCircle, info: Info };

/** Meldungstext aus einem Mutationsfehler; ApiError-Texte sind bereits deutsch. */
export function fehlerText(err: unknown, fallback: string): string {
  return err instanceof ApiError && err.message ? err.message : fallback;
}

// Der QueryClient entsteht vor dem React-Baum (main.tsx); sein MutationCache
// erreicht die Toasts deshalb über diese Brücke statt über einen Hook.
let globaleToasts: ToastApi | null = null;

/** Zentrale Rückmeldung für Mutationen: `meta.erfolg` zeigt einen Erfolgs-Toast, ein Fehler ohne eigenes onError einen Fehler-Toast (`meta.stumm` unterdrückt beides). */
export const mutationToasts = {
  erfolg(meta: Record<string, unknown> | undefined) {
    if (typeof meta?.erfolg === "string" && !meta.stumm) globaleToasts?.erfolg(meta.erfolg);
  },
  fehler(err: unknown, hatEigenesOnError: boolean, meta: Record<string, unknown> | undefined) {
    if (hatEigenesOnError || meta?.stumm) return;
    globaleToasts?.fehler(fehlerText(err, "Aktion fehlgeschlagen. Bitte erneut versuchen."));
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEintrag[]>([]);
  const naechsteId = useRef(1);

  const entfernen = useCallback((id: number) => {
    setToasts((alt) => alt.filter((t) => t.id !== id));
  }, []);

  const zeige = useCallback(
    (art: ToastArt, text: string, aktion?: ToastAktion) => {
      const id = naechsteId.current++;
      setToasts((alt) => [...alt.slice(-3), { id, art, text, aktion }]);
      window.setTimeout(() => entfernen(id), aktion ? DAUER_MIT_AKTION_MS : DAUER_MS[art]);
    },
    [entfernen],
  );

  const api = useMemo<ToastApi>(
    () => ({
      erfolg: (text, aktion) => zeige("erfolg", text, aktion),
      fehler: (text) => zeige("fehler", text),
      info: (text) => zeige("info", text),
    }),
    [zeige],
  );

  useEffect(() => {
    globaleToasts = api;
    return () => {
      globaleToasts = null;
    };
  }, [api]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* bottom-24: über der schwebenden Bottom-Nav der Feld-App */}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-3 md:bottom-6">
        {toasts.map((t) => {
          const Icon = ICON[t.art];
          return (
            <div
              key={t.id}
              // Fehler als assertive Ansage (alert), sonst höfliches status
              role={t.art === "fehler" ? "alert" : "status"}
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-[14px] px-3.5 py-3 text-fliess shadow-float ${STIL[t.art]}`}
            >
              <Icon size={18} className={`mt-0.5 shrink-0 ${ICON_STIL[t.art]}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">{t.text}</span>
              {t.aktion && (
                <button
                  type="button"
                  onClick={() => {
                    t.aktion!.onClick();
                    entfernen(t.id);
                  }}
                  className="shrink-0 rounded px-1 font-semibold underline underline-offset-2"
                >
                  {t.aktion.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => entfernen(t.id)}
                aria-label="Meldung schließen"
                className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  // Ohne Provider (isoliert gerenderte Komponente im Test) schweigen statt abstürzen
  return useContext(ToastContext) ?? KEIN_TOAST;
}
