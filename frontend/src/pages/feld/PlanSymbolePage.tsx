// Verwaltung der mandanteneigenen Plan-Symbol-Bibliothek (Wallbox,
// Leitungsschutzschalter, Zaehler, ...) fuer den Feldtyp "foto_plan" --
// erreichbar von FormSchemasPage.tsx aus, siehe dortigen "Plan-Symbole"-
// Knopf. Die Symbole selbst werden im Editor eines "foto_plan"-Feldes je
// Feld einzeln ausgewaehlt (FormBuilderCanvas.tsx-Inspector), hier nur
// Hochladen/Umbenennen/Loeschen der Bibliothek als Ganzes.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Shapes, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { planSymboleApi } from "../../api/endpoints";
import { AktionsMenue } from "../../components/AktionsMenue";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { SkeletonList } from "../../components/Skeleton";
import { EmptyState } from "../../components/EmptyState";
import type { PlanSymbol } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { Karte } from "../../components/apple/Karte";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";

const inputClass = "field-ap";

function SymbolKarte({
  symbol,
  onUmbenennen,
  onLoeschen,
  umbenennenPending,
}: {
  symbol: PlanSymbol;
  onUmbenennen: (name: string) => void;
  onLoeschen: () => void;
  umbenennenPending: boolean;
}) {
  const bestaetigen = useBestaetigung();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [name, setName] = useState(symbol.name);

  return (
    <div className="relative flex flex-col items-center gap-2 card-ap p-3">
      <div className="absolute right-1 top-1">
        <AktionsMenue
          label={`Aktionen für ${symbol.name}`}
          eintraege={[
            { label: "Umbenennen", onClick: () => setBearbeiten(true) },
            {
              label: "Löschen",
              destruktiv: true,
              onClick: async () => {
                if (
                  await bestaetigen({
                    titel: `Symbol „${symbol.name}“ löschen?`,
                    bestaetigenLabel: "Löschen",
                  })
                )
                  onLoeschen();
              },
            },
          ]}
        />
      </div>
      <div className="flex h-16 w-16 items-center justify-center border rounded-[var(--radius-ap-md)] border-sepstrong bg-fill">
        <img src={symbol.url} alt={symbol.name} className="max-h-12 max-w-12 object-contain" />
      </div>
      {bearbeiten ? (
        <div className="flex w-full items-center gap-1">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            className="field-ap min-w-0 flex-1"
          />
          <button
            onClick={() => {
              if (name.trim() && name.trim() !== symbol.name) onUmbenennen(name.trim());
              setBearbeiten(false);
            }}
            disabled={umbenennenPending}
            aria-label="Speichern"
            className="shrink-0 text-tint"
          >
            <Pencil size={13} strokeWidth={1.5} />
          </button>
          <button onClick={() => setBearbeiten(false)} aria-label="Abbrechen" className="shrink-0 text-label2">
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
      ) : (
        <button onClick={() => setBearbeiten(true)} className="w-full truncate text-center text-sekundaer font-medium text-label hover:text-tint">
          {symbol.name}
        </button>
      )}
    </div>
  );
}

export function PlanSymbolePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [neuerName, setNeuerName] = useState("");
  const [ausgewaehlteDatei, setAusgewaehlteDatei] = useState<File | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  const { data: symbole, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["plan-symbole"],
    queryFn: () => planSymboleApi.list(),
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["plan-symbole"] });
  }

  const uploadMutation = useMutation({
    meta: { erfolg: "Hochgeladen" },
    mutationFn: () => planSymboleApi.upload(ausgewaehlteDatei!, neuerName.trim(), ausgewaehlteDatei!.name),
    onSuccess: () => {
      setNeuerName("");
      setAusgewaehlteDatei(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      invalidate();
    },
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Symbol konnte nicht hochgeladen werden"),
  });
  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => planSymboleApi.rename(id, name),
    onSuccess: invalidate,
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Symbol konnte nicht umbenannt werden"),
  });
  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (id: string) => planSymboleApi.remove(id),
    onSuccess: invalidate,
  });

  return (
    <div className="space-y-4">
      {istOfficeHost() ? (
        <SeitenKopf
          titel="Plan-Symbole"
          anzahl={symbole?.length}
          untertitel="Eigene Symbol-Bibliothek für den Feldtyp „Foto (Plan)“ – z. B. Wallbox, Leitungsschutzschalter, Zähler. Beim Anlegen eines solchen Feldes wählt man aus, welche dieser Symbole dort zur Verfügung stehen."
        >
          <button type="button" onClick={() => navigate("/form-schemas")} className="btn-ap px-3 text-sekundaer">
            Zurück zu Formularen
          </button>
        </SeitenKopf>
      ) : (
        <>
          <button onClick={() => navigate("/form-schemas")} className="text-sekundaer text-label2">
            ← Zurück
          </button>

          <div>
            <h1 className="text-titel-mobil font-bold text-label">Plan-Symbole</h1>
            <p className="mt-1 text-sekundaer text-label2">
              Eigene Symbol-Bibliothek für den Feldtyp „Foto (Plan)" — z. B. Wallbox, Leitungsschutzschalter, Zähler.
              Beim Anlegen eines solchen Feldes wählt man aus, welche dieser Symbole dort zur Verfügung stehen.
            </p>
          </div>
        </>
      )}

      <Karte titel="Neues Symbol" className={istOfficeHost() ? "max-w-[860px]" : ""}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="btn-touch flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-ap-input)] border border-dashed border-sepstrong px-3 py-2 text-sekundaer text-label hover:bg-fill">
            <Upload size={15} strokeWidth={1.5} />
            {ausgewaehlteDatei ? ausgewaehlteDatei.name : "Bild wählen (PNG/JPEG/WebP/SVG)"}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                const datei = e.target.files?.[0] ?? null;
                setAusgewaehlteDatei(datei);
                if (datei && !neuerName.trim()) setNeuerName(datei.name.replace(/\.[^.]+$/, ""));
              }}
            />
          </label>
          <div className="sm:w-56">
            <input
              value={neuerName}
              onChange={(e) => setNeuerName(e.target.value)}
              placeholder="Name (z. B. Wallbox)"
              aria-label="Name des Symbols"
              className={inputClass}
            />
          </div>
          <button
            onClick={() => uploadMutation.mutate()}
            disabled={!ausgewaehlteDatei || !neuerName.trim() || uploadMutation.isPending}
            className="btn-touch flex shrink-0 items-center justify-center gap-1.5 btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            <Plus size={15} strokeWidth={1.5} /> Hochladen
          </button>
        </div>
        {fehler && <p className="mt-2 text-sekundaer text-st-fehlt">{fehler}</p>}
      </Karte>

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !symbole ? (
        <FehlerZustand fehler={ladeFehler} was="Die Plansymbole" onErneut={() => void neuLaden()} />
      ) : !symbole || symbole.length === 0 ? (
        <EmptyState icon={Shapes} text="Noch keine Plan-Symbole angelegt." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {symbole.map((s) => (
            <SymbolKarte
              key={s.id}
              symbol={s}
              umbenennenPending={renameMutation.isPending}
              onUmbenennen={(name) => renameMutation.mutate({ id: s.id, name })}
              onLoeschen={() => deleteMutation.mutate(s.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
