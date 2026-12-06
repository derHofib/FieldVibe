import { useQuery } from "@tanstack/react-query";
import { Layers, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { auftraegeApi } from "../../../api/endpoints";
import { FilterChip } from "../../../components/apple/FilterChip";
import { SearchField } from "../../../components/apple/SearchField";
import { StatusPille } from "../../../components/apple/StatusPille";
import { EmptyState } from "../../../components/EmptyState";
import { FehlerZustand } from "../../../components/FehlerZustand";
import { FeldSeitenkopf } from "../../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../../components/feld/RundKnopf";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import type { Auftrag } from "../../../types";
import { AUFTRAG_STATUS_LABEL, auftragStatusZuToken } from "../../../utils/verknuepfung";

type Ansicht = "meine" | "alle" | "ueberfaellig";

/** Eigene Aufträge (ich bin bei einem Einsatz zuständig) zuerst, sonst Reihenfolge des Servers. */
export function eigeneZuerst(auftraege: Auftrag[], userId: string | undefined): Auftrag[] {
  if (!userId) return auftraege;
  const mein = (a: Auftrag) => !!a.zustaendige?.some((z) => z.user_id === userId);
  return [...auftraege.filter(mein), ...auftraege.filter((a) => !mein(a))];
}

function AuftragKarte({ auftrag }: { auftrag: Auftrag }) {
  const gesamt = auftrag.einsaetze_gesamt ?? auftrag.vorgaenge_gesamt;
  const erledigt = auftrag.einsaetze_erledigt ?? auftrag.vorgaenge_erledigt ?? 0;
  // Nur Zählung; "Einsatz x von y" gibt es erst am einzelnen Einsatz (x = dessen Position im Auftrag).
  const fortschritt = gesamt > 0 ? (gesamt === 1 ? "1 Einsatz" : `${erledigt} von ${gesamt} Einsätzen erledigt`) : null;
  return (
    <Link to={`/auftraege/${auftrag.id}`} className="card-ap card-feld block px-4 py-3.5 active:bg-fill">
      <div className="flex items-start justify-between gap-2">
        <span className="pt-0.5 text-sekundaer font-medium text-label3">{auftrag.auftragsnummer ?? ""}</span>
        <StatusPille groesse="feld" status={auftragStatusZuToken(auftrag.status)} label={AUFTRAG_STATUS_LABEL[auftrag.status]} />
      </div>
      <span className="mt-1.5 block text-zeile leading-[22px] font-[650] tracking-[-0.015em] text-label">{auftrag.titel}</span>
      {auftrag.kunde_name && <span className="block text-[14.5px] text-label2">{auftrag.kunde_name}</span>}
      {fortschritt && <span className="mt-1.5 block text-sekundaer text-label3">{fortschritt}</span>}
    </Link>
  );
}

/** Reiter "Aufträge" der Feld-App: der Auftrag ist die Akte, Einsätze öffnen darin. */
export function AuftraegeListePage() {
  const { currentUser, hatRecht } = useAuth();
  const [ansicht, setAnsicht] = useState<Ansicht>("alle");
  const [suche, setSuche] = useState("");
  const q = useDebouncedValue(suche.trim());

  const filter = useMemo(
    () => ({
      nur_offen: true,
      ...(q ? { q } : {}),
      ...(ansicht === "meine" ? { mir_zugewiesen: true } : {}),
      ...(ansicht === "ueberfaellig" ? { ueberfaellig: true } : {}),
    }),
    [ansicht, q],
  );
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["auftraege", "feld", filter],
    queryFn: () => auftraegeApi.list(filter),
  });
  const auftraege = useMemo(() => eigeneZuerst(data ?? [], currentUser?.id), [data, currentUser?.id]);

  return (
    <div className="space-y-4 px-1">
      <FeldSeitenkopf
        titel="Aufträge"
        aktionen={hatRecht("vorgaenge", "erstellen") ? <RundKnopf icon={Plus} label="Neuer Auftrag" to="/neu" primaer /> : undefined}
      />
      <SearchField groesse="feld" value={suche} onChange={setSuche} placeholder="Auftrag, Kunde, Nummer…" />
      <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
        <FilterChip groesse="feld" label="Meine" aktiv={ansicht === "meine"} onClick={() => setAnsicht(ansicht === "meine" ? "alle" : "meine")} />
        <FilterChip groesse="feld" label="Alle" aktiv={ansicht === "alle"} onClick={() => setAnsicht("alle")} />
        <FilterChip
          groesse="feld"
          label="Überfällig"
          aktiv={ansicht === "ueberfaellig"}
          onClick={() => setAnsicht(ansicht === "ueberfaellig" ? "alle" : "ueberfaellig")}
        />
      </div>

      {isLoading ? (
        <SkeletonList count={4} />
      ) : error && !data ? (
        <FehlerZustand fehler={error} was="Die Aufträge" onErneut={() => void refetch()} />
      ) : auftraege.length === 0 ? (
        <EmptyState icon={Layers} text={q ? `Nichts gefunden für ‚${q}‘` : "Keine offenen Aufträge."} />
      ) : (
        <div className="space-y-2.5">
          {auftraege.map((a) => (
            <AuftragKarte key={a.id} auftrag={a} />
          ))}
        </div>
      )}
    </div>
  );
}
