import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ExternalLink, FileText, Folder, FolderPlus, Layers, Trash2, Upload } from "lucide-react";
import { Fragment, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { projektAkteApi, projektDateiOeffnen, type ProjektDatei } from "../../../api/projektAkte";
import { AktionsMenue } from "../../../components/AktionsMenue";
import { FilterChip } from "../../../components/apple/FilterChip";
import { Karte } from "../../../components/apple/Karte";
import { SearchField } from "../../../components/apple/SearchField";
import { Sheet } from "../../../components/apple/Sheet";
import { Switch } from "../../../components/apple/Switch";
import { useBestaetigung } from "../../../components/ConfirmDialog";
import { EmptyState } from "../../../components/EmptyState";
import { SkeletonList } from "../../../components/Skeleton";
import { useToast } from "../../../components/Toast";
import { useAuth } from "../../../context/AuthContext";
import { useDebouncedValue } from "../../../hooks/useDebouncedValue";
import type { Projekt } from "../../../types";
import { datumLang, groesseText } from "./akteDarstellung";

type Auswahl = { typ: "alle" } | { typ: "ordner"; pfad: string } | { typ: "auftraege" } | { typ: "auftrag"; id: string };

function Staende({ projektId, datei, spalten }: { projektId: string; datei: ProjektDatei; spalten: number }) {
  const { data } = useQuery({ queryKey: ["projekt-dateien", projektId, "staende", datei.id], queryFn: () => projektAkteApi.dateiStaende(projektId, datei.id) });
  return (
    <>
      {(data ?? []).map((s) => (
        <tr key={s.id} className="border-b-[0.5px] border-sep bg-fill/50 text-sekundaer">
          <td className="py-1.5 pr-2 pl-12">
            <button type="button" onClick={() => void projektDateiOeffnen(projektId, s.id)} className="link-fein text-left text-label2">{s.dateiname}</button>
          </td>
          <td className="px-2 py-1.5 text-label2">{s.stand ?? "–"}</td>
          <td colSpan={spalten - 3} className="px-2 py-1.5 text-label3">{datumLang(s.created_at)} · {s.hochgeladen_von_name ?? ""}</td>
          <td />
        </tr>
      ))}
    </>
  );
}

function NeuerStandSheet({ datei, onClose, onHochladen, laeuft }: { datei: ProjektDatei; onClose: () => void; onHochladen: (f: File, stand: string) => void; laeuft: boolean }) {
  const uid = useId();
  const [stand, setStand] = useState("");
  const [file, setFile] = useState<File | null>(null);
  return (
    <Sheet
      offen
      onClose={onClose}
      titel="Neuer Stand"
      links={<button type="button" onClick={onClose} className="btn-ap-ghost">Abbrechen</button>}
      rechts={<button type="button" disabled={!file || laeuft} onClick={() => file && onHochladen(file, stand.trim())} className="btn-ap-primary">Hochladen</button>}
    >
      <div className="space-y-3 p-4">
        <p className="text-fliess text-label2">
          Ersetzt <span className="font-medium text-label">{datei.dateiname}</span> als aktuellen Stand. Ordner, Bezug und Sichtbarkeit werden übernommen, der alte Stand bleibt als „ältere“ erhalten.
        </p>
        <div>
          <label htmlFor={`${uid}-stand`} className="mb-1.5 block text-meta font-bold text-label3">Stand (z. B. C)</label>
          <input id={`${uid}-stand`} value={stand} onChange={(e) => setStand(e.target.value)} className="field-ap" />
        </div>
        <div>
          <label htmlFor={`${uid}-datei`} className="mb-1.5 block text-meta font-bold text-label3">Datei</label>
          <input id={`${uid}-datei`} type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-fliess text-label" />
        </div>
      </div>
    </Sheet>
  );
}

export function DateienReiter({ projekt }: { projekt: Projekt }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const bestaetigen = useBestaetigung();
  const { hatRecht } = useAuth();
  const darfBearbeiten = hatRecht("projekte", "bearbeiten");
  const [auswahl, setAuswahl] = useState<Auswahl>({ typ: "alle" });
  const [nurAktuell, setNurAktuell] = useState(true);
  const [suche, setSuche] = useState("");
  const sucheV = useDebouncedValue(suche, 300);
  const [offeneStaende, setOffeneStaende] = useState<Record<string, boolean>>({});
  const [neuerStand, setNeuerStand] = useState<ProjektDatei | null>(null);
  const [ordnerNeu, setOrdnerNeu] = useState<string | null>(null);
  const [ziehen, setZiehen] = useState(false);
  const dateiInput = useRef<HTMLInputElement>(null);

  const ordnerParam = auswahl.typ === "ordner" ? auswahl.pfad : undefined;
  const { data, isLoading } = useQuery({
    queryKey: ["projekt-dateien", projekt.id, { ordner: ordnerParam, nurAktuell, suche: sucheV }],
    queryFn: () => projektAkteApi.dateien(projekt.id, { ordner: ordnerParam, nur_aktuell: nurAktuell, suche: sucheV || undefined }),
    enabled: auswahl.typ !== "auftraege" && auswahl.typ !== "auftrag",
  });
  const { data: baum } = useQuery({
    queryKey: ["projekt-dateien", projekt.id, "baum"],
    queryFn: () => projektAkteApi.dateien(projekt.id, { nur_aktuell: true }),
  });
  const { data: ausAuftraegen } = useQuery({
    queryKey: ["projekt-dateien", projekt.id, "aus-auftraegen", auswahl.typ === "auftrag" ? auswahl.id : ""],
    queryFn: () => projektAkteApi.dateienAusAuftraegen(projekt.id, auswahl.typ === "auftrag" ? auswahl.id : undefined),
    enabled: auswahl.typ === "auftraege" || auswahl.typ === "auftrag",
  });

  const neuLaden = () => void queryClient.invalidateQueries({ queryKey: ["projekt-dateien", projekt.id] });
  const zielOrdner = auswahl.typ === "ordner" ? auswahl.pfad : "";

  const hochladen = useMutation({
    mutationFn: async (dateien: File[]) => {
      for (const datei of dateien) {
        await projektAkteApi.dateiHochladen(projekt.id, { datei, ordner: zielOrdner, ...(zielOrdner === "Pläne" ? { sichtbar_feld: true } : {}) });
      }
      return dateien.length;
    },
    onSuccess: (n) => {
      toast.erfolg(n === 1 ? "Datei hochgeladen" : `${n} Dateien hochgeladen`);
      neuLaden();
    },
  });
  const standHochladen = useMutation({
    mutationFn: (p: { datei: ProjektDatei; file: File; stand: string }) =>
      projektAkteApi.dateiHochladen(projekt.id, { datei: p.file, ordner: p.datei.ordner, ersetzt_id: p.datei.id, stand: p.stand || undefined }),
    onSuccess: () => {
      toast.erfolg("Neuer Stand hochgeladen");
      setNeuerStand(null);
      neuLaden();
    },
  });
  const aendern = useMutation({
    mutationFn: (p: { id: string; body: Parameters<typeof projektAkteApi.dateiAendern>[2] }) => projektAkteApi.dateiAendern(projekt.id, p.id, p.body),
    onSuccess: neuLaden,
  });
  const loeschen = useMutation({
    meta: { erfolg: "In den Papierkorb verschoben" },
    mutationFn: (id: string) => projektAkteApi.dateiLoeschen(projekt.id, id),
    onSuccess: neuLaden,
  });
  const ordnerAnlegen = useMutation({
    mutationFn: (pfad: string) => projektAkteApi.ordnerAnlegen(projekt.id, pfad),
    onSuccess: () => {
      setOrdnerNeu(null);
      neuLaden();
    },
  });
  const ordnerLoeschen = useMutation({
    mutationFn: (pfad: string) => projektAkteApi.ordnerLoeschen(projekt.id, pfad),
    onSuccess: () => {
      setAuswahl({ typ: "alle" });
      neuLaden();
    },
  });

  const dateien = data?.dateien ?? [];
  const gesamt = (baum?.ordner ?? []).reduce((s, o) => s + o.anzahl, 0);
  const spaltenAnzahl = 7;

  const baumKnopf = (aktiv: boolean, onClick: () => void, icon: typeof Folder, label: string, anzahl?: number, einzug = 0) => {
    const Icon = icon;
    return (
      <button
        type="button"
        aria-current={aktiv ? "true" : undefined}
        onClick={onClick}
        style={{ paddingLeft: 10 + einzug * 14 }}
        className={`flex w-full items-center gap-2 rounded-[10px] py-1.5 pr-2.5 text-left text-fliess ${aktiv ? "bg-acc-soft font-medium text-label" : "text-label2 hover:bg-fill"}`}
      >
        <Icon size={15} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {anzahl !== undefined && <span className="text-sekundaer tabular-nums text-label3">{anzahl}</span>}
      </button>
    );
  };

  const zeigeAuftragsDokumente = auswahl.typ === "auftraege" || auswahl.typ === "auftrag";

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
      <nav aria-label="Ordner" className="min-w-0 space-y-0.5">
        {baumKnopf(auswahl.typ === "alle", () => setAuswahl({ typ: "alle" }), FileText, "Alle Dateien", gesamt)}
        <h2 className="px-2.5 pt-3 pb-1 text-meta font-semibold text-label3">Projektablage</h2>
        {(baum?.ordner ?? []).map((o) => {
          const teile = o.pfad.split("/");
          return (
            <Fragment key={o.pfad}>
              {baumKnopf(auswahl.typ === "ordner" && auswahl.pfad === o.pfad, () => setAuswahl({ typ: "ordner", pfad: o.pfad }), Folder, teile[teile.length - 1], o.anzahl, teile.length - 1)}
            </Fragment>
          );
        })}
        {darfBearbeiten && (
          <button type="button" onClick={() => setOrdnerNeu("")} className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-fliess text-label2 hover:bg-fill">
            <FolderPlus size={15} strokeWidth={1.75} aria-hidden="true" /> Ordner anlegen
          </button>
        )}
        <h2 className="px-2.5 pt-3 pb-1 text-meta font-semibold text-label3">Aus den Aufträgen</h2>
        {baumKnopf(auswahl.typ === "auftraege", () => setAuswahl({ typ: "auftraege" }), Layers, "Alle Aufträge", (baum?.auftraege ?? []).reduce((s, a) => s + a.anzahl, 0))}
        {(baum?.auftraege ?? []).map((a) => (
          <Fragment key={a.auftrag_id}>
            {baumKnopf(auswahl.typ === "auftrag" && auswahl.id === a.auftrag_id, () => setAuswahl({ typ: "auftrag", id: a.auftrag_id }), Layers, `${a.auftragsnummer ?? ""} ${a.titel}`.trim(), a.anzahl, 1)}
          </Fragment>
        ))}
      </nav>

      <div
        className={`min-w-0 rounded-[14px] ${ziehen ? "outline-2 -outline-offset-2 outline-dashed outline-tint" : ""}`}
        onDragOver={(e) => {
          if (!darfBearbeiten || zeigeAuftragsDokumente) return;
          e.preventDefault();
          setZiehen(true);
        }}
        onDragLeave={() => setZiehen(false)}
        onDrop={(e) => {
          setZiehen(false);
          if (!darfBearbeiten || zeigeAuftragsDokumente) return;
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files);
          if (files.length > 0) hochladen.mutate(files);
        }}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchField value={suche} onChange={setSuche} placeholder="Dateien suchen…" ariaLabel="Dateien suchen" className="w-64" />
          {!zeigeAuftragsDokumente && <FilterChip label="Nur aktuelle Stände" aktiv={nurAktuell} onClick={() => setNurAktuell((v) => !v)} />}
          <div className="ml-auto flex items-center gap-2">
            {auswahl.typ === "ordner" && darfBearbeiten && (baum?.ordner.find((o) => o.pfad === auswahl.pfad)?.anzahl ?? 0) === 0 && (
              <button type="button" onClick={() => ordnerLoeschen.mutate(auswahl.pfad)} className="btn-ap">
                <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" /> Ordner löschen
              </button>
            )}
            {darfBearbeiten && !zeigeAuftragsDokumente && (
              <>
                <input ref={dateiInput} type="file" multiple className="hidden" aria-label="Dateien hochladen" onChange={(e) => { const f = Array.from(e.target.files ?? []); if (f.length) hochladen.mutate(f); e.target.value = ""; }} />
                <button type="button" disabled={hochladen.isPending} onClick={() => dateiInput.current?.click()} className="btn-ap-primary">
                  <Upload size={14} strokeWidth={2} aria-hidden="true" /> Hochladen
                </button>
              </>
            )}
          </div>
        </div>

        {zeigeAuftragsDokumente ? (
          <Karte innen={false} className="overflow-x-auto">
            {!ausAuftraegen ? (
              <div className="p-4"><SkeletonList count={3} /></div>
            ) : ausAuftraegen.length === 0 ? (
              <EmptyState icon={FileText} text="Keine Dokumente in den Aufträgen." />
            ) : (
              <table className="w-full border-collapse text-fliess">
                <thead>
                  <tr className="border-b-[0.5px] border-sep text-left text-meta font-medium text-label2">
                    <th scope="col" className="px-3 py-2">Dokument</th>
                    <th scope="col" className="px-2 py-2">Art</th>
                    <th scope="col" className="px-2 py-2">Auftrag</th>
                    <th scope="col" className="px-3 py-2">Datum</th>
                  </tr>
                </thead>
                <tbody>
                  {ausAuftraegen
                    .filter((d) => !sucheV || d.titel.toLowerCase().includes(sucheV.toLowerCase()))
                    .map((d) => (
                      <tr key={`${d.art}-${d.id}`} className="border-b-[0.5px] border-sep last:border-b-0 hover:bg-fill">
                        <td className="px-3 py-2">
                          {d.link || d.download_url || d.vorschau_url ? (
                            <button
                              type="button"
                              className="link-fein text-left font-medium text-label"
                              onClick={() => (d.link ? navigate(d.link) : window.open(d.vorschau_url ?? d.download_url!, "_blank", "noopener"))}
                            >
                              {d.titel}
                            </button>
                          ) : (
                            <span className="font-medium text-label">{d.titel}</span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-label2">{d.art}</td>
                        <td className="px-2 py-2 tabular-nums whitespace-nowrap text-label2">{d.auftragsnummer ?? d.vorgangsnummer ?? "–"}</td>
                        <td className="px-3 py-2 tabular-nums text-label2">{datumLang(d.datum)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Karte>
        ) : isLoading ? (
          <SkeletonList count={4} />
        ) : dateien.length === 0 ? (
          <Karte>
            <EmptyState icon={Upload} text={sucheV ? `Nichts gefunden für „${sucheV}“.` : "Noch keine Dateien hier. Ziehe Dateien in diesen Bereich oder nutze „Hochladen“."} />
          </Karte>
        ) : (
          <Karte innen={false} className="overflow-x-auto">
            <table className="w-full border-collapse text-fliess">
              <thead>
                <tr className="border-b-[0.5px] border-sep text-left text-meta font-medium text-label2">
                  <th scope="col" className="px-3 py-2">Name</th>
                  <th scope="col" className="px-2 py-2">Stand</th>
                  <th scope="col" className="px-2 py-2">Bezug</th>
                  <th scope="col" className="px-2 py-2">Geändert</th>
                  <th scope="col" className="px-2 py-2">Feld-App</th>
                  <th scope="col" className="px-2 py-2">Portal</th>
                  <th scope="col" className="w-10 px-3 py-2"><span className="sr-only">Aktionen</span></th>
                </tr>
              </thead>
              <tbody>
                {dateien.map((d) => {
                  const auf = !!offeneStaende[d.id];
                  return (
                    <Fragment key={d.id}>
                      <tr className="border-b-[0.5px] border-sep hover:bg-fill">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-fill text-label2"><FileText size={15} strokeWidth={1.75} aria-hidden="true" /></span>
                            <div className="min-w-0">
                              <button type="button" onClick={() => void projektDateiOeffnen(projekt.id, d.id)} className="link-fein block max-w-[320px] truncate text-left font-medium text-label">{d.dateiname}</button>
                              <span className="mt-0.5 block text-meta text-label3">{d.ordner || "Projektablage"}{" · "}<span className="whitespace-nowrap">{groesseText(d.groesse)}</span></span>
                              {d.aeltere_staende > 0 && (
                                <button type="button" aria-expanded={auf} onClick={() => setOffeneStaende((o) => ({ ...o, [d.id]: !auf }))} className="mt-0.5 inline-flex items-center gap-0.5 text-meta text-label2 hover:text-label">
                                  {auf ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                                  {d.aeltere_staende} ältere
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-label">{d.stand ?? "–"}</td>
                        <td className="px-2 py-2 tabular-nums whitespace-nowrap text-label2">{d.auftragsnummer ?? "–"}</td>
                        <td className="px-2 py-2 whitespace-nowrap text-label2"><span className="tabular-nums">{datumLang(d.created_at)}</span>{d.hochgeladen_von_name && <span className="block text-meta text-label3">{d.hochgeladen_von_name}</span>}</td>
                        <td className="px-2 py-2"><Switch ariaLabel={`${d.dateiname} in der Feld-App sichtbar`} checked={d.sichtbar_feld} disabled={!darfBearbeiten || aendern.isPending} onChange={(v) => aendern.mutate({ id: d.id, body: { sichtbar_feld: v } })} /></td>
                        <td className="px-2 py-2"><Switch ariaLabel={`${d.dateiname} im Kundenportal sichtbar`} checked={d.sichtbar_portal} disabled={!darfBearbeiten || aendern.isPending} onChange={(v) => aendern.mutate({ id: d.id, body: { sichtbar_portal: v } })} /></td>
                        <td className="px-3 py-2">
                          <AktionsMenue
                            label={`Aktionen für ${d.dateiname}`}
                            eintraege={[
                              { label: "Öffnen", icon: ExternalLink, onClick: () => void projektDateiOeffnen(projekt.id, d.id) },
                              { label: "Herunterladen", onClick: () => void projektDateiOeffnen(projekt.id, d.id, false) },
                              ...(darfBearbeiten
                                ? [
                                    { label: "Neuer Stand", icon: Upload, onClick: () => setNeuerStand(d) },
                                    "trenner" as const,
                                    {
                                      label: "Löschen",
                                      icon: Trash2,
                                      destruktiv: true,
                                      onClick: async () => {
                                        if (await bestaetigen({ titel: `„${d.dateiname}“ löschen?`, bestaetigenLabel: "Löschen" })) loeschen.mutate(d.id);
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                      {auf && <Staende projektId={projekt.id} datei={d} spalten={spaltenAnzahl} />}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </Karte>
        )}
      </div>

      {neuerStand && (
        <NeuerStandSheet datei={neuerStand} onClose={() => setNeuerStand(null)} laeuft={standHochladen.isPending} onHochladen={(file, stand) => standHochladen.mutate({ datei: neuerStand, file, stand })} />
      )}
      {ordnerNeu !== null && (
        <Sheet
          offen
          onClose={() => setOrdnerNeu(null)}
          titel="Ordner anlegen"
          links={<button type="button" onClick={() => setOrdnerNeu(null)} className="btn-ap-ghost">Abbrechen</button>}
          rechts={<button type="button" disabled={!ordnerNeu.trim() || ordnerAnlegen.isPending} onClick={() => ordnerAnlegen.mutate([zielOrdner, ordnerNeu.trim()].filter(Boolean).join("/"))} className="btn-ap-primary">Anlegen</button>}
        >
          <div className="p-4">
            <label htmlFor="ordner-name" className="mb-1.5 block text-meta font-bold text-label3">Name{zielOrdner ? ` (in ${zielOrdner})` : ""}</label>
            <input id="ordner-name" autoFocus value={ordnerNeu} onChange={(e) => setOrdnerNeu(e.target.value)} className="field-ap" />
          </div>
        </Sheet>
      )}
    </div>
  );
}
