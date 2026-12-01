import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import { vorgaengeApi, zeiterfassungApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { istModulAktiv } from "../../utils/module";

function zweistellig(n: number): string {
  return String(n).padStart(2, "0");
}

function alsUhr(sekunden: number): string {
  const s = Math.max(0, sekunden);
  return `${zweistellig(Math.floor(s / 3600))}:${zweistellig(Math.floor((s % 3600) / 60))}:${zweistellig(s % 60)}`;
}

/** Karte "Läuft · V-1003" auf Heute (Mockup): nur sichtbar, solange die
 * eigene Zeiterfassung einen laufenden Eintrag kennt (`/api/zeiterfassung/
 * laufend`, gleicher Query-Key wie die Vorgang-Detailseite). Aktionsfarbe als
 * Fläche; der Knopf rechts beendet die Zeit. */
export function LaufendeZeitKarte() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const aktiv = istModulAktiv(currentUser, "zeiterfassung");
  const { data: laufend } = useQuery({
    queryKey: ["zeiterfassung-laufend"],
    queryFn: zeiterfassungApi.laufend,
    enabled: aktiv,
    retry: false,
  });
  const vorgangId = laufend?.vorgang_id ?? null;
  const { data: vorgang } = useQuery({
    queryKey: ["vorgang", vorgangId],
    queryFn: () => vorgaengeApi.get(vorgangId!),
    enabled: !!vorgangId,
    retry: false,
  });
  const stopMutation = useMutation({
    meta: { erfolg: "Zeit beendet" },
    mutationFn: () => zeiterfassungApi.stop(laufend!.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["zeiterfassung-laufend"] });
      void queryClient.invalidateQueries({ queryKey: ["zeiterfassung"] });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!laufend) return;
    setJetzt(Date.now());
    const t = setInterval(() => setJetzt(Date.now()), 1000);
    return () => clearInterval(t);
  }, [laufend]);

  if (!laufend) return null;
  const start = new Date(laufend.start_at);
  const sekunden = Math.floor((jetzt - start.getTime()) / 1000);
  const seit = start.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const unter = vorgang?.titel ?? laufend.taetigkeit ?? null;

  return (
    <section aria-label="Laufende Zeit" className="card-feld rounded-[18px] bg-tint-solid px-4 py-3.5 text-tint-on">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sekundaer font-semibold">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-acc ring-4 ring-acc/25 dark:bg-tint-on dark:ring-tint-on/20" />
          Läuft{laufend.vorgangsnummer ? ` · ${laufend.vorgangsnummer}` : ""}
        </span>
        <span className="text-sekundaer opacity-80">seit {seit}</span>
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        {/* Klick auf Zeit/Titel öffnet den Vorgang; der Knopf daneben beendet die Zeit. */}
        <button
          type="button"
          disabled={!vorgangId}
          onClick={() => vorgangId && navigate(`/vorgaenge/${vorgangId}`)}
          className="min-w-0 text-left"
        >
          <span className="block text-[34px] leading-10 font-semibold tracking-[-0.03em]" role="timer" aria-label={`Laufzeit ${alsUhr(sekunden)}`}>
            {alsUhr(sekunden)}
          </span>
          {unter && <span className="block truncate text-fliess opacity-85">{unter}</span>}
        </button>
        <button
          type="button"
          onClick={() => stopMutation.mutate()}
          disabled={stopMutation.isPending}
          aria-label="Zeit beenden"
          title="Zeit beenden"
          className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-tint-on text-tint-solid disabled:opacity-50"
        >
          <Square size={18} strokeWidth={0} fill="currentColor" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
