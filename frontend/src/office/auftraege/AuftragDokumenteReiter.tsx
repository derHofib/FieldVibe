import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi, vorgangEventsApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { SearchField } from "../../components/apple/SearchField";
import { Select } from "../../components/apple/Select";
import { SymbolKachel } from "../../components/apple/SymbolKachel";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import type { AuftragDokument, AuftragDokumentArt, EinsatzKurz } from "../../types";
import { formatDatum, formatEuro } from "../../utils/format";
import { einsatzLink } from "../../utils/verknuepfung";
import { DOKUMENT_ART_ICON, DOKUMENT_ART_LABEL, dokumentOeffnen } from "./AuftragBausteine";

type Gruppe = "alle" | "abrechnung" | "protokolle" | "fotos" | "mails" | "telefonate" | "dateien";

const GRUPPEN: { wert: Gruppe; label: string; arten: AuftragDokumentArt[] }[] = [
  { wert: "alle", label: "Alle", arten: [] },
  { wert: "abrechnung", label: "Angebote und Rechnungen", arten: ["angebot", "rechnung", "abschlag"] },
  { wert: "protokolle", label: "Arbeitsscheine und Protokolle", arten: ["formular"] },
  { wert: "fotos", label: "Fotos", arten: ["foto"] },
  { wert: "mails", label: "E-Mails", arten: ["mail"] },
  { wert: "telefonate", label: "Telefonate", arten: ["telefonat"] },
  { wert: "dateien", label: "Dateien", arten: ["datei"] },
];

const KOPF = "px-3 py-2 text-left text-meta font-medium text-label2";

function EinsatzTag({ d }: { d: AuftragDokument }) {
  return <span className="rounded-[var(--radius-ap-sm)] bg-fill px-1.5 py-0.5 text-meta font-medium text-label2">{d.vorgangsnummer ?? "Auftrag"}</span>;
}

function AbrechnungTabelle({ liste }: { liste: AuftragDokument[] }) {
  const navigate = useNavigate();
  return (
    <table className="w-full border-collapse text-fliess">
      <thead>
        <tr className="border-b border-sepstrong">
          <th className={KOPF}>Dokument</th>
          <th className={KOPF}>Datum</th>
          <th className={KOPF}>Status</th>
          <th className={`${KOPF} text-right`}>Netto</th>
          <th className={KOPF}>Zuordnung</th>
        </tr>
      </thead>
      <tbody>
        {liste.map((d) => (
          <tr key={`${d.art}-${d.id}`} onClick={() => dokumentOeffnen(d, navigate)} className="cursor-pointer border-b border-sep last:border-b-0 hover:bg-fill">
            <td className="px-3 py-2">
              <span className="block font-semibold text-label">{d.titel}</span>
              <span className="block text-sekundaer text-label2">{DOKUMENT_ART_LABEL[d.art]}</span>
            </td>
            <td className="px-3 py-2 text-label2">{formatDatum(d.datum)}</td>
            <td className="px-3 py-2 text-label2">{d.status ?? "—"}</td>
            <td className="px-3 py-2 text-right tabular-nums text-label">{d.betrag_netto != null ? formatEuro(d.betrag_netto) : "—"}</td>
            <td className="px-3 py-2"><EinsatzTag d={d} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Liste({ liste }: { liste: AuftragDokument[] }) {
  const navigate = useNavigate();
  return (
    <ul>
      {liste.map((d) => {
        const Icon = DOKUMENT_ART_ICON[d.art];
        return (
          <li key={`${d.art}-${d.id}`} className="border-b-[0.5px] border-sep last:border-b-0">
            <button type="button" onClick={() => dokumentOeffnen(d, navigate)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-fill">
              <SymbolKachel icon={Icon} groesse={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-fliess font-semibold text-label">{d.titel}</span>
                <span className="block truncate text-sekundaer text-label2">{[d.untertitel, formatDatum(d.datum)].filter(Boolean).join(" · ")}</span>
              </span>
              <EinsatzTag d={d} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function FotoRaster({ liste }: { liste: AuftragDokument[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {liste.map((d) => (
        <li key={d.id} className="relative overflow-hidden rounded-[var(--radius-ap-md)] bg-fill">
          <a href={d.download_url ?? d.vorschau_url ?? "#"} target="_blank" rel="noopener noreferrer" className="block aspect-[4/3]">
            {d.vorschau_url ? (
              <img src={d.vorschau_url} alt={d.titel} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-sekundaer text-label2">{d.titel}</span>
            )}
          </a>
          <span className="absolute bottom-1.5 left-1.5">
            <EinsatzTag d={d} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Reiter "Dokumente": Arten links mit Zählern, rechts die Dokumente je Gruppe (Tabelle für Angebote/Rechnungen,
 * Raster für Fotos). Hochladen und Protokolle laufen über den Einsatz -- hier nur verdrahtet, was es heute gibt. */
export function AuftragDokumenteReiter({
  auftragId,
  einsaetze,
  darfBearbeiten,
}: {
  auftragId: string;
  einsaetze: EinsatzKurz[];
  darfBearbeiten: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const dateiRef = useRef<HTMLInputElement>(null);
  const [gruppe, setGruppe] = useState<Gruppe>("alle");
  const [suche, setSuche] = useState("");
  const [vorgangId, setVorgangId] = useState("");

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["auftraege", auftragId, "dokumente", { vorgangId }],
    queryFn: () => auftraegeApi.dokumente(auftragId, { vorgang_id: vorgangId || undefined }),
  });

  // Ziel für Upload und Protokoll: der gewählte Einsatz, bei genau einem Einsatz dieser.
  const zielEinsatz = vorgangId || (einsaetze.length === 1 ? einsaetze[0].id : "");

  const hochladen = useMutation({
    mutationFn: (datei: File) => vorgangEventsApi.uploadDokument(zielEinsatz, datei, datei.name, false),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["auftraege", auftragId] }),
  });

  const gefiltert = useMemo(() => {
    const such = suche.trim().toLowerCase();
    return (data ?? []).filter((d) => !such || [d.titel, d.untertitel, d.vorgangsnummer].join(" ").toLowerCase().includes(such));
  }, [data, suche]);

  const zaehler = (g: (typeof GRUPPEN)[number]) => (g.arten.length === 0 ? gefiltert.length : gefiltert.filter((d) => g.arten.includes(d.art)).length);
  const sichtbar = GRUPPEN.filter((g) => g.wert !== "alle" && (gruppe === "alle" || gruppe === g.wert))
    .map((g) => ({ g, liste: gefiltert.filter((d) => g.arten.includes(d.art)) }))
    .filter((x) => x.liste.length > 0);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Dokumentarten" className="flex flex-row flex-wrap gap-1 lg:flex-col">
        {GRUPPEN.map((g) => (
          <button
            key={g.wert}
            type="button"
            aria-pressed={gruppe === g.wert}
            onClick={() => setGruppe(g.wert)}
            className={`flex items-center justify-between gap-3 rounded-[var(--radius-ap-sm)] px-3 py-2 text-left text-fliess ${
              gruppe === g.wert ? "bg-fill font-semibold text-label" : "text-label2 hover:bg-fill"
            }`}
          >
            <span>{g.label}</span>
            <span className="text-meta tabular-nums text-label3">{zaehler(g)}</span>
          </button>
        ))}
      </nav>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[200px] flex-1">
            <SearchField value={suche} onChange={setSuche} placeholder="Dokumente suchen…" ariaLabel="Dokumente suchen" />
          </div>
          <label className="sr-only" htmlFor="dokumente-einsatz">
            Einsatz
          </label>
          <Select id="dokumente-einsatz" value={vorgangId} onChange={(e) => setVorgangId(e.target.value)} className="w-auto">
            <option value="">Alle Einsätze</option>
            {einsaetze.map((e) => (
              <option key={e.id} value={e.id}>
                {e.vorgangsnummer} · {e.titel}
              </option>
            ))}
          </Select>
          {darfBearbeiten && (
            <>
              <input
                ref={dateiRef}
                type="file"
                className="sr-only"
                aria-label="Datei auswählen"
                onChange={(e) => {
                  const datei = e.target.files?.[0];
                  if (datei && zielEinsatz) hochladen.mutate(datei);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                disabled={!zielEinsatz || hochladen.isPending}
                title={zielEinsatz ? undefined : "Zuerst einen Einsatz wählen"}
                onClick={() => dateiRef.current?.click()}
                className="btn-ap"
              >
                <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
                Datei hochladen
              </button>
              <button
                type="button"
                disabled={!zielEinsatz}
                title={zielEinsatz ? undefined : "Zuerst einen Einsatz wählen"}
                onClick={() => navigate(einsatzLink(auftragId, zielEinsatz))}
                className="btn-ap"
              >
                <ClipboardCheck size={14} strokeWidth={1.75} aria-hidden="true" />
                Protokoll ausfüllen
              </button>
            </>
          )}
        </div>
        {hochladen.isError && (
          <p role="alert" className="text-sekundaer text-st-fehlt">
            Die Datei konnte nicht hochgeladen werden.
          </p>
        )}

        {error && !data ? (
          <FehlerZustand fehler={error} was="Die Dokumente" onErneut={() => void refetch()} />
        ) : isLoading ? (
          <p className="text-fliess text-label2">Lädt…</p>
        ) : sichtbar.length === 0 ? (
          <EmptyState icon={ClipboardCheck} text="Keine Dokumente gefunden." />
        ) : (
          sichtbar.map(({ g, liste }) => (
            <Karte key={g.wert} titel={g.label} innen={g.wert !== "fotos" && g.wert !== "abrechnung"} aktion={<span className="text-meta text-label3">{liste.length}</span>}>
              {g.wert === "abrechnung" ? (
                <div className="overflow-x-auto">
                  <AbrechnungTabelle liste={liste} />
                </div>
              ) : g.wert === "fotos" ? (
                <div className="px-4 pb-4">
                  <FotoRaster liste={liste} />
                </div>
              ) : (
                <Liste liste={liste} />
              )}
            </Karte>
          ))
        )}
      </div>
    </div>
  );
}
