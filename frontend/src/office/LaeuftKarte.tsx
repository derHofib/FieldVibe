import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { zeiterfassungApi } from "../api/endpoints";
import { LaeuftPille } from "../components/apple/LaeuftPille";
import { useAuth } from "../context/AuthContext";
import { formatMinutenAlsHHMM } from "../utils/duration";
import { istModulAktiv } from "../utils/module";

/** Karte "Läuft" am Fuss der Navigationsspalte: die eigene laufende Zeit.
 * Es gibt nur dann etwas zu zeigen, wenn ein Timer läuft -- sonst entfällt sie. */
export function LaeuftKarte() {
  const { currentUser } = useAuth();
  const { data: laufend } = useQuery({
    queryKey: ["zeiterfassung-laufend"],
    queryFn: zeiterfassungApi.laufend,
    enabled: istModulAktiv(currentUser, "zeiterfassung"),
  });
  const [jetzt, setJetzt] = useState(() => Date.now());
  useEffect(() => {
    if (!laufend) return;
    const id = window.setInterval(() => setJetzt(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [laufend]);

  if (!laufend) return null;
  const minuten = Math.max(0, Math.floor((jetzt - new Date(laufend.start_at).getTime()) / 60_000));
  const ziel = laufend.vorgang_id ? `/vorgaenge/${laufend.vorgang_id}` : "/zeiten-buchen";

  return (
    <Link
      to={ziel}
      aria-label={`Zeit läuft seit ${formatMinutenAlsHHMM(minuten)} Stunden`}
      className="mt-2 block rounded-[var(--radius-ap-card)] border-[0.5px] border-sepstrong bg-card p-3 hover:bg-fill"
    >
      <span className="flex items-center gap-2 text-fliess font-semibold text-label">
        <LaeuftPille />
        <span className="tabular-nums">{formatMinutenAlsHHMM(minuten).padStart(5, "0")}</span>
      </span>
      <span className="mt-1 block truncate text-sekundaer text-label2">
        {currentUser?.name}
        {laufend.vorgangsnummer ? ` · ${laufend.vorgangsnummer}` : ""}
      </span>
    </Link>
  );
}
