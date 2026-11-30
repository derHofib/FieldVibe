import { useQuery } from "@tanstack/react-query";
import { ClipboardList, Inbox, List, MessageSquarePlus, Search, Table2, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { kundenApi, vorgangAnfragenApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { IconBadge, type IconTone } from "../../components/IconBadge";
import { StatusPille } from "../../components/apple/StatusPille";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import {
  LEISTUNGSTYP_LABEL,
  eingangRelativ,
  nurDatum,
  useAnfragenFilterFelder,
} from "../../pages/feld/anfragen/anfragenGemeinsam";
import type { VorgangAnfrage } from "../../types";
import { ListeDetailRahmen, ListenGruppenKopf, ListenZeile } from "../ListenBausteine";
import { AnsichtUmschalter, Karte, SeitenKopf } from "../OfficeUi";
import { SortierbareTabelle, type Spalte } from "../SortierbareTabelle";
import { AnfragePanel } from "./AnfragePanel";
import { ANFRAGE_STATUS_PILLE } from "./statusPille";

const DREI_TAGE_MS = 3 * 86_400_000;
type Ansicht = "liste" | "tabelle";
const UMSCHALTER = [
  { wert: "liste" as const, label: "Liste", icon: List },
  { wert: "tabelle" as const, label: "Tabelle", icon: Table2 },
];

const GRUPPEN: { status: VorgangAnfrage["status"]; label: string }[] = [
  { status: "offen", label: "Offen" },
  { status: "angenommen", label: "Angenommen" },
  { status: "abgelehnt", label: "Abgelehnt" },
];

const ersteZeile = (text: string | null) => (text ?? "").split("\n").find((z) => z.trim() !== "") ?? "";
const standortAnlage = (a: VorgangAnfrage) => `${a.standort_bezeichnung ?? ""} ${a.anlage_bezeichnung ?? ""}`;

const SCHRITTE: { icon: typeof Inbox; tone: IconTone; titel: string; text: string }[] = [
  { icon: UserPlus, tone: "sky", titel: "Zugang anlegen", text: "Beim Kunden unter Kommunikation › Kundenportal einen Zugang einrichten." },
  { icon: MessageSquarePlus, tone: "amber", titel: "Kunde fragt an", text: "Der Kunde wählt Standort, Anlage und Art und beschreibt sein Anliegen." },
  { icon: ClipboardList, tone: "emerald", titel: "Annehmen", text: "Hier mit Abrechnungsart und Priorität annehmen, daraus wird ein Vorgang." },
];

function LeerFlaeche({ kundenLink }: { kundenLink: boolean }) {
  return (
    <Karte className="px-6 py-10">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-2 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-fill text-label2">
          <Inbox size={20} strokeWidth={2} aria-hidden="true" />
        </span>
        <h2 className="text-zeile font-semibold text-label">Noch keine Anfragen</h2>
        <p className="max-w-lg text-sekundaer text-label2">
          Kunden mit Portal-Zugang können im Kundenportal Anfragen stellen. Neue Anfragen erscheinen hier und als Mitteilung in der Glocke.
        </p>
        <ol className="mt-4 grid w-full gap-3 text-left sm:grid-cols-3">
          {SCHRITTE.map((s, i) => (
            <li key={s.titel} className="flex items-start gap-3 rounded-[var(--radius-ap-card)] bg-fill p-3">
              <IconBadge icon={s.icon} tone={s.tone} />
              <div>
                <p className="text-fliess font-semibold text-label">
                  {i + 1}. {s.titel}
                </p>
                <p className="mt-0.5 text-sekundaer text-label2">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
        {kundenLink && (
          <Link to="/kunden" className="btn-ap mt-4 px-4 py-2 text-sekundaer">
            Zu den Kunden
          </Link>
        )}
      </div>
    </Karte>
  );
}

/** Desktop-Fassung der Vorgangsanfragen: gruppierte Liste links, Detail rechts (Auswahl in
 * /anfragen/:id, ohne Auswahl die erste Anfrage); die Tabelle bleibt als zweite Ansicht. */
export function OfficeAnfragenPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { hatRecht } = useAuth();
  const [ansicht, setAnsicht] = useState<Ansicht>("liste");
  const [eingeklappt, setEingeklappt] = useState<ReadonlySet<string>>(new Set());
  const query = params.toString() ? `?${params.toString()}` : "";

  const { data: anfragen, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["vorgang-anfragen"],
    queryFn: () => vorgangAnfragenApi.list(),
  });
  const { data: kunden } = useQuery({
    queryKey: ["kunden"],
    queryFn: () => kundenApi.list(),
    enabled: hatRecht("kunden", "sehen"),
  });

  const felder = useAnfragenFilterFelder(kunden);
  const zustand = useFilterZustand({ felder });

  // Wie bisher: ohne gespeicherten Filterstand in der URL nur offene Anfragen zeigen.
  const startFilterGesetzt = useRef(false);
  useEffect(() => {
    if (startFilterGesetzt.current) return;
    startFilterGesetzt.current = true;
    if (!params.has("f")) zustand.setBedingungen([{ feld: "status", op: "ist", wert: ["offen"] }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sichtbar = sucheAnwenden(
    filterAnwenden(anfragen ?? [], zustand.bedingungen, felder),
    zustand.sucheVerzoegert,
    (a) => `${a.titel} ${a.beschreibung ?? ""} ${a.kunde_name ?? ""}`,
  );

  const alleSpalten: Spalte<VorgangAnfrage>[] = [
    {
      key: "eingegangen",
      label: "Eingegangen",
      render: (a) => {
        const ueberfaellig = a.status === "offen" && Date.now() - new Date(a.created_at).getTime() > DREI_TAGE_MS;
        return (
          <span className="block whitespace-nowrap font-normal">
            <span className="block text-label">{nurDatum(a.created_at)}</span>
            <span className={`block text-sekundaer ${ueberfaellig ? "font-semibold text-st-arbeit" : "text-label2"}`}>
              {eingangRelativ(a.created_at)}
            </span>
          </span>
        );
      },
      sortWert: (a) => a.created_at,
    },
    {
      key: "titel",
      label: "Anfrage",
      haupt: true,
      render: (a) => (
        <span className="block max-w-[18rem]">
          <span className="block truncate font-semibold" title={a.titel}>
            {a.titel}
          </span>
          <span className="block truncate text-sekundaer font-normal text-label2">{ersteZeile(a.beschreibung)}</span>
        </span>
      ),
      sortWert: (a) => a.titel,
    },
    {
      key: "kunde",
      label: "Kunde",
      render: (a) => (
        <span className="block max-w-[14rem] truncate" title={a.kunde_name ?? undefined}>
          {a.kunde_name ?? "–"}
        </span>
      ),
      sortWert: (a) => a.kunde_name ?? "" },
    {
      key: "standort",
      label: "Standort · Anlage",
      render: (a) =>
        a.standort_bezeichnung && a.anlage_bezeichnung ? (
          <span className="block">
            <span className="block">{a.standort_bezeichnung}</span>
            <span className="block text-sekundaer text-label2">{a.anlage_bezeichnung}</span>
          </span>
        ) : (
          <span className="block">{a.standort_bezeichnung || a.anlage_bezeichnung || "–"}</span>
        ),
      sortWert: standortAnlage,
    },
    {
      key: "leistungstyp",
      label: "Art",
      render: (a) => (
        <span className="inline-block whitespace-nowrap rounded-[var(--radius-ap-pill)] border border-sep px-2 py-0.5 text-meta text-label">
          {LEISTUNGSTYP_LABEL[a.leistungstyp]}
        </span>
      ),
      sortWert: (a) => LEISTUNGSTYP_LABEL[a.leistungstyp],
    },
    { key: "gestellt_von", label: "Gestellt von", render: (a) => a.gestellt_von_name ?? "–", sortWert: (a) => a.gestellt_von_name ?? "" },
    {
      key: "status",
      label: "Status",
      render: (a) => <StatusPille status={ANFRAGE_STATUS_PILLE[a.status].ton} label={ANFRAGE_STATUS_PILLE[a.status].label} />,
      sortWert: (a) => a.status,
    },
  ];
  const spalten = alleSpalten;

  const gruppen = GRUPPEN.map((g) => ({ ...g, eintraege: sichtbar.filter((a) => a.status === g.status) })).filter((g) => g.eintraege.length > 0);
  const aktivId = id && sichtbar.some((a) => a.id === id) ? id : id ? undefined : sichtbar[0]?.id;
  // Eine per URL gewählte Anfrage bleibt auch außerhalb des Filters erreichbar.
  const gewaehlt = (aktivId ?? id) ? anfragen?.find((a) => a.id === (aktivId ?? id)) : undefined;
  const detail = gewaehlt ? (
    <section aria-label="Anfrage">
      <AnfragePanel key={gewaehlt.id} anfrage={gewaehlt} alle={anfragen ?? []} />
    </section>
  ) : id && isLoading ? (
    <SkeletonList count={3} />
  ) : id ? (
    <FehlerZustand fehler={ladeFehler ?? new ApiError(404, "nicht gefunden")} was="Die Anfrage" onErneut={() => void neuLaden()} />
  ) : (
    <p className="py-10 text-center text-sekundaer text-label2">Links eine Anfrage auswählen.</p>
  );

  const liste = (
    <>
      {gruppen.map((g) => {
        const offen = !eingeklappt.has(g.status);
        return (
          <div key={g.status}>
            <ListenGruppenKopf
              titel={g.label}
              anzahl={g.eintraege.length}
              offen={offen}
              onUmschalten={() =>
                setEingeklappt((alt) => {
                  const neu = new Set(alt);
                  if (neu.has(g.status)) neu.delete(g.status);
                  else neu.add(g.status);
                  return neu;
                })
              }
            />
            {offen &&
              g.eintraege.map((a) => {
                const ueberfaellig = a.status === "offen" && Date.now() - new Date(a.created_at).getTime() > DREI_TAGE_MS;
                return (
                  <ListenZeile
                    key={a.id}
                    gewaehlt={a.id === gewaehlt?.id}
                    onKlick={() => navigate(`/anfragen/${a.id}${query}`)}
                    kopf={a.kunde_name ?? "–"}
                    datum={eingangRelativ(a.created_at)}
                    datumUeberfaellig={ueberfaellig}
                    titel={a.titel}
                    person={a.gestellt_von_name}
                    pillen={
                      <>
                        <StatusPille status={ANFRAGE_STATUS_PILLE[a.status].ton} label={ANFRAGE_STATUS_PILLE[a.status].label} />
                        <span className="whitespace-nowrap rounded-[var(--radius-ap-pill)] border border-sep px-2 py-0.5 text-meta text-label2">
                          {LEISTUNGSTYP_LABEL[a.leistungstyp]}
                        </span>
                      </>
                    }
                  >
                    {ersteZeile(a.beschreibung) && <span className="mt-0.5 block truncate text-sekundaer text-label2">{ersteZeile(a.beschreibung)}</span>}
                  </ListenZeile>
                );
              })}
          </div>
        );
      })}
    </>
  );

  const gesamtLeer = !!anfragen && anfragen.length === 0;

  return (
    <div>
      <SeitenKopf titel="Vorgangsanfragen" anzahl={isLoading || (ladeFehler && !anfragen) ? undefined : sichtbar.length}>
        {!gesamtLeer && <AnsichtUmschalter wert={ansicht} optionen={UMSCHALTER} onWechsel={setAnsicht} />}
      </SeitenKopf>

      {!gesamtLeer && <FilterLeiste felder={felder} zustand={zustand} variante="office" suchPlatzhalter="Anfragen durchsuchen…" className="mb-3" />}

      {isLoading ? (
        <SkeletonList count={6} />
      ) : ladeFehler && !anfragen ? (
        <FehlerZustand fehler={ladeFehler} was="Die Anfragen" onErneut={() => void neuLaden()} />
      ) : gesamtLeer || !anfragen ? (
        <LeerFlaeche kundenLink={hatRecht("kunden", "sehen")} />
      ) : sichtbar.length === 0 ? (
        <EmptyState
          icon={Search}
          text={
            zustand.sucheVerzoegert && zustand.bedingungen.length === 0
              ? `Nichts gefunden für „${zustand.sucheVerzoegert}“`
              : "Keine Treffer für diese Filter"
          }
          action={
            <button type="button" onClick={zustand.zuruecksetzen} className="btn-ap px-4 py-2 text-sekundaer">
              Filter zurücksetzen
            </button>
          }
        />
      ) : ansicht === "liste" ? (
        <ListeDetailRahmen liste={liste} detail={detail} />
      ) : (
        <SortierbareTabelle
          zeilen={sichtbar}
          spalten={spalten}
          zeilenKey={(a) => a.id}
          gewaehlt={id}
          onWaehlen={(a) => {
            setAnsicht("liste");
            navigate(`/anfragen/${a.id}${query}`);
          }}
          startSortierung={{ key: "eingegangen", absteigend: true }}
          hervorgehoben={zustand.bedingungen.map((b) => b.feld)}
        />
      )}
    </div>
  );
}
