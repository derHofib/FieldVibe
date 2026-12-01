import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, CalendarClock, Download, Euro, FileText, Trash2, Truck } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { bestellungenApi, lieferantenApi } from "../../api/endpoints";
import { EmailSection } from "../../components/EmailSection";
import { useAuth } from "../../context/AuthContext";
import { downloadBlob } from "../../utils/download";
import { openPdfBlob } from "../../utils/pdf";
import type { BestellungStatus } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { AktionsMenue } from "../../components/AktionsMenue";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { StatusPille } from "../../components/apple/StatusPille";
import { DetailKopf } from "../../office/DetailKopf";
import { istOfficeHost } from "../../office/hostname";

const STATUS_LABEL: Record<BestellungStatus, string> = {
  entwurf: "Entwurf",
  bestellt: "Bestellt",
  eingegangen: "Eingegangen",
};

export function BestellungDetailPage() {
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const kannLoeschen = currentUser?.role === "loesch_operativ";

  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: () => bestellungenApi.remove(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bestellungen"] });
      navigate("/material");
    },
  });

  const { data: bestellung, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["bestellung", id],
    queryFn: () => bestellungenApi.get(id!),
    enabled: !!id,
  });
  const { data: lieferanten } = useQuery({ queryKey: ["lieferanten"], queryFn: () => lieferantenApi.list() });

  // Preis-Korrektur beim Wareneingang: der bisherige einzelpreis war nur die
  // Planung zum Bestellzeitpunkt (siehe BestellungPosition-Docstring im
  // Backend) -- hier kann er auf den tatsaechlich bezahlten Preis
  // angepasst werden, bevor der Wareneingang gebucht wird.
  const [wareneingangOffen, setWareneingangOffen] = useState(false);
  const [preise, setPreise] = useState<Record<string, string>>({});

  const statusMutation = useMutation({
    meta: { erfolg: "Status geändert" },
    mutationFn: (vars: { status: BestellungStatus; positionen_preise?: Record<string, string> }) =>
      bestellungenApi.update(id!, vars),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bestellung", id] });
      queryClient.invalidateQueries({ queryKey: ["material"] });
      queryClient.invalidateQueries({ queryKey: ["material-bedarfe"] });
      setWareneingangOffen(false);
    },
  });

  // Liefertermin wirkt auf verknuepfte Zeitplan-Meilensteine (Lieferung).
  const lieferterminMutation = useMutation({
    mutationFn: (liefertermin: string | null) => bestellungenApi.update(id!, { liefertermin }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["bestellung", id] });
      queryClient.invalidateQueries({ queryKey: ["bestellungen"] });
      queryClient.invalidateQueries({ queryKey: ["projekt-zeitplan"] });
    },
  });

  const csvMutation = useMutation({
    mutationFn: () => bestellungenApi.csv(id!),
    onSuccess: (blob) => downloadBlob(blob, `${bestellung?.bestellnummer ?? "Bestellung"}.csv`),
  });

  const pdfMutation = useMutation({
    mutationFn: () => bestellungenApi.pdf(id!),
    onSuccess: openPdfBlob,
  });

  if (ladeFehler && !bestellung) return <FehlerZustand fehler={ladeFehler} was="Die Bestellung" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (!bestellung) return <DetailSkeleton />;


  const lieferant = lieferanten?.find((l) => l.id === bestellung.lieferant_id);
  const gesamtRichtwert = bestellung.positionen.reduce(
    (sum, p) => sum + Number(p.menge) * Number(p.einzelpreis),
    0,
  );

  const wareneingangOeffnen = () => {
    const initial: Record<string, string> = {};
    bestellung.positionen.forEach((p) => {
      initial[p.id] = p.einzelpreis;
    });
    setPreise(initial);
    setWareneingangOffen(true);
  };

  if (istOfficeHost()) {
    const statusToken = { entwurf: "geplant", bestellt: "arbeit", eingegangen: "erledigt" } as const;
    const wareneingangKarte = wareneingangOffen && (
      <Karte titel="Wareneingang: Preise prüfen" className="mt-3">
        <p className="mb-3 text-sekundaer text-label2">
          Der bisherige Preis war nur ein Richtwert zum Bestellzeitpunkt. Bei Abweichung hier den tatsächlich bezahlten Preis
          eintragen.
        </p>
        <div className="space-y-1.5">
          {bestellung.positionen.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 rounded-[var(--radius-ap-md)] bg-fill px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-fliess text-label">{p.beschreibung}</div>
                <div className="text-meta text-label2">
                  {p.menge} {p.einheit}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  aria-label={`Preis ${p.beschreibung}`}
                  value={preise[p.id] ?? p.einzelpreis}
                  onChange={(e) => setPreise((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  className="field-ap w-24 text-right"
                />
                <span className="text-sekundaer text-label2">EUR</span>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={() => setWareneingangOffen(false)} disabled={statusMutation.isPending} className="btn-ap disabled:opacity-50">
            Abbrechen
          </button>
          <button
            type="button"
            onClick={() => statusMutation.mutate({ status: "eingegangen", positionen_preise: preise })}
            disabled={statusMutation.isPending}
            className="btn-ap-primary disabled:opacity-50"
          >
            Wareneingang jetzt buchen
          </button>
        </div>
      </Karte>
    );
    return (
      <div className="@container">
        <DetailKopf
          zurueckLabel="Material"
          zurueckZiel="/material"
          pfadEnde={bestellung.bestellnummer}
          titel={lieferant?.name ?? "Kein Lieferant hinterlegt"}
          meta={<StatusPille status={statusToken[bestellung.status]} label={STATUS_LABEL[bestellung.status]} />}
          aktionen={
            <>
              <button type="button" onClick={() => csvMutation.mutate()} disabled={csvMutation.isPending} className="btn-ap disabled:opacity-50">
                <Download size={14} strokeWidth={1.75} aria-hidden="true" /> CSV
              </button>
              <button type="button" onClick={() => pdfMutation.mutate()} disabled={pdfMutation.isPending} className="btn-ap disabled:opacity-50">
                <FileText size={14} strokeWidth={1.75} aria-hidden="true" /> PDF
              </button>
              {!wareneingangOffen && bestellung.status === "entwurf" && (
                <button type="button" onClick={wareneingangOeffnen} disabled={statusMutation.isPending} className="btn-ap disabled:opacity-50">
                  Wareneingang buchen
                </button>
              )}
              {kannLoeschen && (
                <AktionsMenue
                  label="Weitere Aktionen"
                  eintraege={[
                    {
                      label: "Bestellung löschen",
                      icon: Trash2,
                      destruktiv: true,
                      disabled: deleteMutation.isPending,
                      onClick: async () => {
                        if (await bestaetigen({ titel: "Bestellung löschen?", text: "Sie wandert in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                          deleteMutation.mutate();
                        }
                      },
                    },
                  ]}
                />
              )}
              {!wareneingangOffen && bestellung.status === "entwurf" && (
                <button type="button" onClick={() => statusMutation.mutate({ status: "bestellt" })} disabled={statusMutation.isPending} className="btn-ap-primary disabled:opacity-50">
                  Als bestellt markieren
                </button>
              )}
              {!wareneingangOffen && bestellung.status === "bestellt" && (
                <button type="button" onClick={wareneingangOeffnen} disabled={statusMutation.isPending} className="btn-ap-primary disabled:opacity-50">
                  Wareneingang buchen
                </button>
              )}
            </>
          }
        />

        <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-4">
          <EckdatenKachel icon={Truck} label="Status" wert={STATUS_LABEL[bestellung.status]} zweiteZeile={bestellung.status === "eingegangen" ? "Bestand wurde erhöht" : "Wareneingang noch offen"} />
          <EckdatenKachel
            icon={CalendarClock}
            label="Liefertermin"
            wert={
              <input
                type="date"
                value={bestellung.liefertermin ?? ""}
                onChange={(e) => lieferterminMutation.mutate(e.target.value || null)}
                disabled={lieferterminMutation.isPending}
                aria-label="Liefertermin"
                className="-ml-1 rounded-[var(--radius-ap-sm)] bg-transparent px-1 text-karte font-semibold text-label disabled:opacity-50"
              />
            }
            zweiteZeile="wirkt auf Zeitplan-Meilensteine"
          />
          <EckdatenKachel icon={Boxes} label="Positionen" wert={String(bestellung.positionen.length)} zweiteZeile="Material in dieser Bestellung" />
          <EckdatenKachel icon={Euro} label="Richtwert gesamt" wert={`${gesamtRichtwert.toFixed(2)} EUR`} zweiteZeile="Planung zum Bestellzeitpunkt" />
        </div>

        {bestellung.notiz && <p className="mt-3 text-fliess text-label">{bestellung.notiz}</p>}

        <Karte titel="Positionen" innen={false} className="mt-3">
          <table className="w-full border-collapse text-fliess">
            <thead className="border-y border-sep text-meta text-label3">
              <tr>
                <th scope="col" className="px-4 py-2 text-left font-medium">Material</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Menge</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Einzelpreis (Richtwert)</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Summe</th>
              </tr>
            </thead>
            <tbody>
              {bestellung.positionen.map((p) => (
                <tr key={p.id} className="border-b border-sep last:border-b-0">
                  <td className="px-4 py-2.5 text-label">{p.beschreibung}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-label">{p.menge} {p.einheit}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-label2">{p.einzelpreis} EUR</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums text-label">{(Number(p.menge) * Number(p.einzelpreis)).toFixed(2)} EUR</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Karte>

        <div className="mt-3">
          <EmailSection
            queryKey={["bestellung-emails", id]}
            listEmails={() => bestellungenApi.emails(id!)}
            sendEmail={(body) => bestellungenApi.sendEmail(id!, body)}
            defaultEmpfaenger={lieferant?.email ?? undefined}
            betreffPflicht={false}
            hinweis="Die Bestellung wird als PDF-Anhang mitgesendet."
          />
        </div>

        {wareneingangKarte}
        {bestellung.status === "eingegangen" && (
          <p className="mt-3 text-center text-sekundaer text-label2">Wareneingang gebucht, der Bestand wurde entsprechend erhöht.</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="text-sekundaer text-label2">
          ← Zurück
        </button>
        {kannLoeschen && (
          <AktionsMenue
            label="Weitere Aktionen"
            touch
            eintraege={[
              {
                label: "Bestellung löschen",
                icon: Trash2,
                destruktiv: true,
                disabled: deleteMutation.isPending,
                onClick: async () => {
                  if (await bestaetigen({ titel: "Bestellung löschen?", text: "Sie wandert in den Papierkorb.", bestaetigenLabel: "Löschen" })) {
                    deleteMutation.mutate();
                  }
                },
              },
            ]}
          />
        )}
      </div>

      <div className="card-ap p-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-meta text-label2">{bestellung.bestellnummer}</div>
            <h1 className="text-titel-mobil font-bold text-label">
              {lieferant?.name ?? "Kein Lieferant hinterlegt"}
            </h1>
          </div>
          <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-1 text-sekundaer font-semibold text-label">
            {STATUS_LABEL[bestellung.status]}
          </span>
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 text-sekundaer text-label2">
          Liefertermin
          <input
            type="date"
            value={bestellung.liefertermin ?? ""}
            onChange={(e) => lieferterminMutation.mutate(e.target.value || null)}
            disabled={lieferterminMutation.isPending}
            aria-label="Liefertermin"
            className="rounded-[var(--radius-ap-input)] border border-sep bg-card px-2 py-1 text-zeile text-label disabled:opacity-50"
          />
        </label>
        {bestellung.notiz && (
          <p className="mt-2 text-fliess text-label">{bestellung.notiz}</p>
        )}
        <div className="mt-3 text-right text-sekundaer text-label2">
          Richtwert gesamt: {gesamtRichtwert.toFixed(2)} EUR
        </div>

        <div className="mt-3 flex gap-2">
          <button
            onClick={() => csvMutation.mutate()}
            disabled={csvMutation.isPending}
            className="btn-touch flex flex-1 items-center justify-center gap-1 rounded-md bg-fill px-3 py-1.5 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <Download size={14} strokeWidth={2} /> CSV
          </button>
          <button
            onClick={() => pdfMutation.mutate()}
            disabled={pdfMutation.isPending}
            className="btn-touch flex flex-1 items-center justify-center gap-1 rounded-md bg-fill px-3 py-1.5 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            <FileText size={14} strokeWidth={2} /> PDF
          </button>
        </div>
      </div>

      <div className="card-ap p-4">
        <h2 className="mb-2 text-fliess font-semibold text-label2">Positionen</h2>
        <div className="space-y-1.5">
          {bestellung.positionen.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between rounded-md bg-fill p-2 text-fliess"
            >
              <div>
                <div className="text-label">{p.beschreibung}</div>
                <div className="text-sekundaer text-label2">
                  {p.menge} {p.einheit} × {p.einzelpreis} EUR (Richtwert)
                </div>
              </div>
              <div className="font-medium text-label">
                {(Number(p.menge) * Number(p.einzelpreis)).toFixed(2)} EUR
              </div>
            </div>
          ))}
        </div>
      </div>

      <EmailSection
        queryKey={["bestellung-emails", id]}
        listEmails={() => bestellungenApi.emails(id!)}
        sendEmail={(body) => bestellungenApi.sendEmail(id!, body)}
        defaultEmpfaenger={lieferant?.email ?? undefined}
        betreffPflicht={false}
        hinweis="Die Bestellung wird als PDF-Anhang mitgesendet."
      />

      {wareneingangOffen && (
        <div className="card-ap p-4">
          <h2 className="mb-1 text-fliess font-semibold text-label2">
            Wareneingang – Preise prüfen
          </h2>
          <p className="mb-3 text-meta text-label2">
            Der bisherige Preis war nur ein Richtwert zum Bestellzeitpunkt. Bei Abweichung hier
            den tatsächlich bezahlten Preis eintragen.
          </p>
          <div className="space-y-1.5">
            {bestellung.positionen.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 border rounded-[var(--radius-ap-md)] border-sepstrong p-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-fliess text-label">{p.beschreibung}</div>
                  <div className="text-sekundaer text-label2">
                    {p.menge} {p.einheit}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    inputMode="decimal"
                    value={preise[p.id] ?? p.einzelpreis}
                    onChange={(e) => setPreise((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    className="field-ap w-20 px-2 py-1 text-right text-zeile"
                  />
                  <span className="text-sekundaer text-label2">EUR</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => setWareneingangOffen(false)}
              disabled={statusMutation.isPending}
              className="btn-touch flex-1 rounded-md bg-fill px-4 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
            >
              Abbrechen
            </button>
            <button
              onClick={() => statusMutation.mutate({ status: "eingegangen", positionen_preise: preise })}
              disabled={statusMutation.isPending}
              className="btn-touch flex-1 rounded-md bg-st-erledigt-dot px-4 py-2 text-sekundaer font-medium text-white disabled:opacity-50"
            >
              Wareneingang jetzt buchen
            </button>
          </div>
        </div>
      )}
      {!wareneingangOffen && bestellung.status === "entwurf" && (
        <div className="flex gap-2">
          <button
            onClick={() => statusMutation.mutate({ status: "bestellt" })}
            disabled={statusMutation.isPending}
            className="btn-touch flex-1 rounded-md btn-ap-primary px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
          >
            Als bestellt markieren
          </button>
          <button
            onClick={wareneingangOeffnen}
            disabled={statusMutation.isPending}
            className="btn-touch rounded-md bg-fill px-4 py-2 text-sekundaer font-medium text-label disabled:opacity-50 "
          >
            Wareneingang buchen
          </button>
        </div>
      )}
      {!wareneingangOffen && bestellung.status === "bestellt" && (
        <button
          onClick={wareneingangOeffnen}
          disabled={statusMutation.isPending}
          className="btn-touch w-full rounded-md bg-st-erledigt-dot px-4 py-2 text-sekundaer font-medium text-white disabled:opacity-50"
        >
          Wareneingang buchen
        </button>
      )}
      {bestellung.status === "eingegangen" && (
        <p className="text-center text-sekundaer text-label2">
          Wareneingang gebucht – Bestand wurde entsprechend erhöht.
        </p>
      )}
    </div>
  );
}
