// Uebersicht der Formular-Modul-v2-Schemas, gegen /api/form-schemas.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Plus, Shapes } from "lucide-react";
import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { FeldKachel, FeldKartenListe, FeldZeile } from "../../components/feld/FeldListe";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { formModulApi } from "../../api/endpoints";
import { ClaudeMarke } from "../../components/formModul/ClaudeMarke";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { Feld, FELD_KLASSE, NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { SkeletonList } from "../../components/Skeleton";

const STATUS_LABEL: Record<string, string> = { draft: "Entwurf", published: "Veröffentlicht", archived: "Archiviert" };

export function FormSchemasPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [formOffen, setFormOffen] = useState(false);
  const [name, setName] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [fehler, setFehler] = useState<string | null>(null);

  const { data: schemas, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["form-schemas"],
    queryFn: () => formModulApi.listSchemas(),
  });

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => formModulApi.createSchema({ name: name.trim(), beschreibung: beschreibung.trim() || undefined }),
    onSuccess: (schema) => {
      queryClient.invalidateQueries({ queryKey: ["form-schemas"] });
      navigate(`/form-schemas/${schema.id}`);
    },
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Schema konnte nicht angelegt werden"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    setFehler(null);
    if (!name.trim()) {
      setFehler("Bitte einen Namen angeben");
      return;
    }
    createMutation.mutate();
  }

  return (
    <div className="space-y-4">
      <FeldDetailKopf
        titel="Formular-Schemas"
        aktionen={
          <>
            <RundKnopf icon={Shapes} label="Plan-Symbole" to="/plan-symbole" />
            <RundKnopf icon={Plus} label="Neues Schema" onClick={() => setFormOffen(true)} primaer />
          </>
        }
      />
      <p className="text-sekundaer text-label2">
        Datenerfassung getrennt von Ansicht: ein Schema kann mehrere Views (Erfassung, Zusammenfassung,
        Ausdruck) bedienen.
      </p>

      <AnlegenPanel offen={formOffen} titel="Neues Schema" onClose={() => setFormOffen(false)}>
        <form onSubmit={submit} noValidate className="space-y-3 p-4">
          <Feld label="Name" pflicht fehler={fehler}>
            {(p) => (
              <input
                {...p}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="z.B. Wartungsprotokoll Heizung"
                autoFocus
                className={FELD_KLASSE}
              />
            )}
          </Feld>
          <Feld label="Beschreibung (optional)">
            {(p) => (
              <input {...p} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} className={FELD_KLASSE} />
            )}
          </Feld>
          <button type="submit" disabled={createMutation.isPending} className={`${NEU_BUTTON_KLASSE} w-full`}>
            Anlegen & bearbeiten
          </button>
        </form>
      </AnlegenPanel>

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !schemas ? (
        <FehlerZustand fehler={ladeFehler} was="Die Formulare" onErneut={() => void neuLaden()} />
      ) : !schemas || schemas.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          text="Noch keine Formular-Schemas angelegt. Ein Schema legt fest, welche Daten ein Formular erfasst."
          action={
            <button type="button" onClick={() => setFormOffen(true)} className={NEU_BUTTON_KLASSE}>
              + Neues Schema
            </button>
          }
        />
      ) : (
        <FeldKartenListe>
          {schemas.map((s, i) => (
            <FeldZeile
              key={s.id}
              kachel={<FeldKachel icon={ClipboardList} />}
              titel={
                <span className="flex items-center gap-2">
                  {s.name}
                  {s.erstellt_via === "ki" && <ClaudeMarke klein />}
                </span>
              }
              unter={`Version ${s.version}`}
              rechts={<span className="rounded-[var(--radius-ap-pill)] border border-sep px-2 py-1 text-meta text-label">{STATUS_LABEL[s.status]}</span>}
              to={`/form-schemas/${s.id}`}
              last={i === schemas.length - 1}
            />
          ))}
        </FeldKartenListe>
      )}
    </div>
  );
}
