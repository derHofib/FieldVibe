import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Layers } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";

import { projektAkteApi } from "../../../api/projektAkte";
import { StatusPille } from "../../../components/apple/StatusPille";
import { VORGANG_STATUS_LABEL, vorgangStatusZuToken } from "../../../components/apple/status";
import { FeldAbschnitt, FeldKachel, FeldKartenListe, FeldZeile } from "../../../components/feld/FeldListe";
import { useAuth } from "../../../context/AuthContext";
import type { ProjektDatei } from "../../../api/projektAkte";
import { PlanZeile } from "./PlanZeile";
import { einsaetzeHeute, uhrzeit, type FeldReiter } from "./projektLogik";
import { TagebuchAktionen } from "./TagebuchAktionen";
import { usePlanOeffnen } from "./ProjektPlaeneMobil";
import type { usePlaene } from "./usePlaene";

const PLAENE_IN_UEBERSICHT = 3;

/** Übersicht der Feld-App: eigener Einsatz heute, Bautagebuch-Schnellaktionen und die aktuellen Pläne. */
export function ProjektUebersichtMobil({
  projektId,
  plaene,
  onReiter,
}: {
  projektId: string;
  plaene: ReturnType<typeof usePlaene>;
  onReiter: (r: FeldReiter) => void;
}) {
  const { currentUser } = useAuth();
  const oeffnen = usePlanOeffnen(projektId);
  const { data: auftraege } = useQuery({
    queryKey: ["projekt-auftraege", projektId],
    queryFn: () => projektAkteApi.auftraege(projektId),
  });
  const heute = useMemo(() => einsaetzeHeute(auftraege?.auftraege ?? [], currentUser?.id), [auftraege, currentUser?.id]);
  const aktuelle = plaene.dateien.slice(0, PLAENE_IN_UEBERSICHT);
  const offlineVorhanden = aktuelle.some((d: ProjektDatei) => plaene.offlineIds.has(d.id));

  return (
    <div>
      <FeldAbschnitt titel="Dein Einsatz heute" />
      {heute.length === 0 ? (
        <p className="card-ap card-feld px-4 py-4 text-fliess text-label2">Heute ist in diesem Projekt kein Einsatz für dich geplant.</p>
      ) : (
        <div className="space-y-2.5">
          {heute.map((h) => (
            <Link key={h.einsatz.id} to={`/vorgaenge/${h.einsatz.id}`} className="card-ap card-feld block px-4 py-3.5 active:bg-fill">
              <span className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-[14px] text-label3">
                  {[h.einsatz.naechster_termin_start ? uhrzeit(h.einsatz.naechster_termin_start) : null, h.auftragsnummer, `Einsatz ${h.position} von ${h.gesamt}`].filter(Boolean).join(" · ")}
                </span>
                <StatusPille groesse="feld" status={vorgangStatusZuToken(h.einsatz.status)} label={VORGANG_STATUS_LABEL[h.einsatz.status]} />
              </span>
              <span className="mt-1.5 block text-[18px] font-semibold leading-[24px] tracking-[-0.01em] text-label">{h.einsatz.titel}</span>
            </Link>
          ))}
        </div>
      )}

      <FeldAbschnitt titel="Bautagebuch heute" />
      <TagebuchAktionen projektId={projektId} />

      {aktuelle.length > 0 && (
        <>
          <FeldAbschnitt titel="Aktuelle Pläne" rechts={offlineVorhanden ? "offline verfügbar" : undefined} />
          <FeldKartenListe>
            {aktuelle.map((d, i) => (
              <PlanZeile key={d.id} datei={d} offline={plaene.offlineIds.has(d.id)} onOeffnen={() => oeffnen.mutate(d)} last={i === aktuelle.length - 1 && plaene.dateien.length <= PLAENE_IN_UEBERSICHT} />
            ))}
            {plaene.dateien.length > PLAENE_IN_UEBERSICHT && (
              <FeldZeile onClick={() => onReiter("plaene")} last titel={`Alle ${plaene.dateien.length} Pläne`} />
            )}
          </FeldKartenListe>
        </>
      )}

      <FeldAbschnitt titel="Mehr zum Projekt" />
      <FeldKartenListe>
        <FeldZeile to={`/projekte/${projektId}/zeitplan`} kachel={<FeldKachel icon={CalendarRange} />} titel="Zeitplan" unter="Phasen, Schritte und Meilensteine" />
        <FeldZeile to={`/feed?projekt_id=${projektId}`} kachel={<FeldKachel icon={Layers} />} titel="Einsätze im Feed" unter="Alle Einsätze dieses Projekts" last />
      </FeldKartenListe>
    </div>
  );
}
