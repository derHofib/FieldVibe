import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CheckCheck, Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi } from "../../api/endpoints";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useAuth } from "../../context/AuthContext";
import { auftragLink } from "../../utils/verknuepfung";
import { AuftragStatusZeile, EinsaetzeKarte } from "./AuftragBausteine";
import { einsaetzeErledigt, einsaetzeGesamt, formatMinuten, formatTermin } from "./auftragDarstellung";

/** Informationsansicht des Auftrags rechts neben dem Feed: Kopf, Eckdaten und Einsätze; alles Weitere auf der Auftragsseite. */
export function AuftragInfoKompakt({ auftragId }: { auftragId: string }) {
  const navigate = useNavigate();
  const { hatRecht } = useAuth();
  const { data: auftrag, error, isLoading, refetch } = useQuery({
    queryKey: ["auftraege", auftragId],
    queryFn: () => auftraegeApi.get(auftragId),
  });

  if (isLoading) return <p className="py-10 text-center text-sekundaer text-label2">Lädt…</p>;
  if (error || !auftrag) return <FehlerZustand fehler={error} was="Der Auftrag" onErneut={() => void refetch()} />;

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-sekundaer font-medium tabular-nums text-label2">{auftrag.auftragsnummer}</span>
          <AuftragStatusZeile auftrag={auftrag} />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="ap-heading text-titel-mobil font-semibold text-label">{auftrag.titel}</h2>
          <button type="button" onClick={() => navigate(auftragLink(auftrag.id))} className="btn-ap-primary">
            Auftrag öffnen
          </button>
        </div>
        {auftrag.kunde_id && auftrag.kunde_name && (
          <div className="mt-1.5 text-fliess text-label2">
            <VerknuepfungsLink to={`/kunden/${auftrag.kunde_id}`}>{auftrag.kunde_name}</VerknuepfungsLink>
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        <EckdatenKachel
          icon={CheckCheck}
          label="Einsätze"
          wert={`${einsaetzeErledigt(auftrag)} / ${einsaetzeGesamt(auftrag)}`}
          zweiteZeile="erledigt"
        />
        <EckdatenKachel
          icon={CalendarClock}
          label="Nächster Termin"
          wert={auftrag.naechster_termin ? formatTermin(auftrag.naechster_termin.start_at) : "–"}
          zweiteZeile={auftrag.naechster_termin?.einsatz_titel ?? "kein Termin"}
        />
        <EckdatenKachel
          icon={Clock}
          label="Zeit"
          wert={auftrag.summen ? formatMinuten(auftrag.summen.zeit_minuten) : "–"}
          zweiteZeile="Std. erfasst"
        />
      </div>
      <EinsaetzeKarte auftragId={auftrag.id} einsaetze={auftrag.einsaetze ?? []} darfAnlegen={hatRecht("vorgaenge", "erstellen")} />
    </div>
  );
}
