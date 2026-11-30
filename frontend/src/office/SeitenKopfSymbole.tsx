import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";

import { notificationsApi } from "../api/endpoints";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../context/AuthContext";

/** Meldungen-Glocke im Seitenkopf; derselbe Query-Key wie die Schiene, daher
 * kostet sie keinen zweiten Abruf. */
function MeldungenGlocke() {
  const { currentUser } = useAuth();
  const sichtbar = currentUser?.role !== "loesch_ansicht";
  const { data } = useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => notificationsApi.list(true),
    enabled: sichtbar,
  });
  if (!sichtbar) return null;
  const anzahl = data?.length ?? 0;
  return (
    <Link
      to="/benachrichtigungen"
      aria-label={anzahl > 0 ? `Meldungen, ${anzahl} ungelesen` : "Meldungen"}
      title="Meldungen"
      className="btn-ap-toolbar relative"
    >
      <Bell size={16} strokeWidth={2} aria-hidden="true" />
      {anzahl > 0 && (
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-[7px] w-[7px] rounded-full bg-st-fehlt-dot" />
      )}
    </Link>
  );
}

/** Meldungen und Hell/Dunkel rechts im Seitenkopf; steht als eigene Datei,
 * damit Seitentests, die nur den Seiteninhalt prüfen, sie wegmocken können. */
export function SeitenKopfSymbole() {
  return (
    <div className="order-2 flex items-center">
      <MeldungenGlocke />
      <ThemeToggle />
    </div>
  );
}
