import { useQuery } from "@tanstack/react-query";
import { Receipt, Wallet } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { auswertungApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { useAuth } from "../../context/AuthContext";
import type { OffenerPostenEintrag } from "../../types";
import { Karte } from "../../components/apple/Karte";
import { KpiKachel } from "../../components/apple/KpiKachel";
import { SeitenKopf } from "../OfficeUi";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonList } from "../../components/Skeleton";

function euro(betrag: string): string {
  const zahl = Number(betrag);
  if (Number.isNaN(zahl)) return betrag;
  return zahl.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
}

/** Typ 2: Kennzahl-Kacheln oben, die offenen Posten als Tabellen in je einer Karte --
 * Betraege und Faelligkeiten vergleicht man in Spalten deutlich schneller. */
export function OfficeBuchhaltungPage() {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const eingeschraenkt = currentUser?.nur_zugewiesene_kunden === true;
  const { data, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["auswertung", "offene-posten"],
    queryFn: () => auswertungApi.offenePosten(),
    enabled: !eingeschraenkt,
  });

  const ueberfaellig = (data?.debitoren ?? []).filter((d) => d.tage_ueberfaellig > 0);
  const summeUeberfaellig = ueberfaellig.reduce((s, d) => s + Number(d.offener_betrag || 0), 0);

  if (eingeschraenkt) {
    return (
      <div>
        <SeitenKopf titel="Buchhaltung" />
        <EmptyState
          icon={Receipt}
          text="Auswertungen sind für Nutzer mit Kundeneinschränkung nicht verfügbar."
        />
      </div>
    );
  }

  return (
    <div>
      <SeitenKopf titel="Buchhaltung" />

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !data ? (
        <FehlerZustand fehler={ladeFehler} was="Die Auswertung" onErneut={() => void neuLaden()} />
      ) : !data ? (
        <EmptyState icon={Receipt} text="Keine Auswertung verfügbar." />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiKachel
              label="Offene Forderungen"
              wert={euro(data.summe_debitoren)}
              trendText={`${data.debitoren.length} ${data.debitoren.length === 1 ? "Rechnung" : "Rechnungen"}`}
            />
            <KpiKachel
              label="Überfällig"
              wert={euro(String(summeUeberfaellig))}
              trend={
                ueberfaellig.length > 0
                  ? { text: `${ueberfaellig.length} mahnfällig`, richtung: "auf", gut: false }
                  : undefined
              }
              trendText={ueberfaellig.length > 0 ? undefined : "nichts überfällig"}
            />
            <KpiKachel
              label="Offene Verbindlichkeiten"
              wert={euro(data.summe_kreditoren)}
              trendText={`${data.kreditoren.length} ${data.kreditoren.length === 1 ? "Eingangsrechnung" : "Eingangsrechnungen"}`}
            />
            <KpiKachel
              label="Saldo"
              wert={euro(String(Number(data.summe_debitoren) - Number(data.summe_kreditoren)))}
              trendText="Forderungen minus Verbindlichkeiten"
            />
          </div>

          <PostenTabelle
            titel="Offene Posten – Debitoren"
            eintraege={data.debitoren}
            onOeffnen={(id) => navigate(`/rechnungen/${id}`)}
          />

          <div className="mt-4">
            <PostenTabelle
              titel="Offene Posten – Kreditoren"
              eintraege={data.kreditoren}
              onOeffnen={(id) => navigate(`/rechnungseingang/${id}`)}
            />
          </div>
        </>
      )}
    </div>
  );
}

function PostenTabelle({
  titel,
  eintraege,
  onOeffnen,
}: {
  titel: string;
  eintraege: OffenerPostenEintrag[];
  onOeffnen: (id: string) => void;
}) {
  return (
    <Karte titel={titel} innen={false} className="overflow-hidden">
      {eintraege.length === 0 ? (
        <EmptyState icon={Wallet} text="Nichts offen." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sekundaer">
            <thead>
              <tr className="border-y border-sep">
                <Th>Nummer</Th>
                <Th>Partner</Th>
                <Th rechts>Offener Betrag</Th>
                <Th>Fällig am</Th>
                <Th rechts>Überfällig</Th>
              </tr>
            </thead>
            <tbody>
              {eintraege.map((e) => (
                <tr
                  key={e.id}
                  onClick={() => onOeffnen(e.id)}
                  className="cursor-pointer border-b border-sep last:border-b-0 hover:bg-fill"
                >
                  <td className="px-3.5 py-2.5 font-semibold text-label">
                    {e.nummer}
                  </td>
                  <td className="px-3.5 py-2.5 text-label">
                    {e.partner_name}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-semibold tabular-nums text-label">
                    {euro(e.offener_betrag)}
                  </td>
                  <td className="px-3.5 py-2.5 tabular-nums text-label2">
                    {e.faellig_am ?? "–"}
                  </td>
                  <td className="px-3.5 py-2.5 text-right">
                    {e.tage_ueberfaellig > 0 ? (
                      <span className="rounded-full bg-st-fehlt-bg px-2 py-0.5 text-meta font-semibold text-st-fehlt">
                        {e.tage_ueberfaellig} Tage
                      </span>
                    ) : (
                      <span className="text-label2">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Karte>
  );
}

function Th({ children, rechts = false }: { children: React.ReactNode; rechts?: boolean }) {
  return (
    <th
      className={`px-3.5 py-2 text-meta font-semibold text-label3 ${
        rechts ? "text-right" : "text-left"
      }`}
    >
      {children}
    </th>
  );
}
