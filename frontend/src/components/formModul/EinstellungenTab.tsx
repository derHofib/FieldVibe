// Einstellungen-Tab einer Vorlage: bisher nur die Anlagen-Ausgabe des Arbeitsscheins.
import { useMutation } from "@tanstack/react-query";
import { Cable } from "lucide-react";

import { ApiError } from "../../api/client";
import { formModulApi } from "../../api/endpoints";
import type { FormSchemaDetail } from "../../types";
import { Switch } from "../apple/Switch";
import { Karte } from "../apple/Karte";

export function EinstellungenTab({
  schema,
  onGeaendert,
  setFehler,
}: {
  schema: FormSchemaDetail;
  onGeaendert: () => void;
  setFehler: (msg: string | null) => void;
}) {
  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (body: { anlagen_anhaengen?: boolean; anlagen_typfelder?: boolean }) => formModulApi.updateSchema(schema.id, body),
    onSuccess: () => {
      setFehler(null);
      onGeaendert();
    },
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Einstellung konnte nicht gespeichert werden"),
  });
  const anhaengen = schema.anlagen_anhaengen ?? false;
  const typfelder = schema.anlagen_typfelder ?? true;

  return (
    <div className="space-y-2">
      <Karte innen={false} className="max-w-3xl">
        <div className="flex items-start gap-3 px-4 py-3.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-ap-md)] bg-fill text-label2" aria-hidden="true">
            <Cable size={16} strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-karte font-medium text-label">Anlagen des Einsatzes anhängen</p>
            <p className="text-sekundaer text-label2">
              Tabelle aller zugeordneten Anlagen mit Stammdaten am Ende des Scheins und in der Zusammenfassung.
            </p>
          </div>
          <Switch
            checked={anhaengen}
            onChange={(wert) => speichern.mutate({ anlagen_anhaengen: wert })}
            ariaLabel="Anlagen des Einsatzes anhängen"
            disabled={speichern.isPending}
          />
        </div>
        <div className="flex items-start gap-3 border-t-[0.5px] border-sep py-3.5 pl-[60px] pr-4">
          <div className="min-w-0 flex-1">
            <p className="text-karte font-medium text-label">Typ-Felder mit ausgeben</p>
            <p className="text-sekundaer text-label2">
              Zusatzfelder je Anlagentyp (Verwaltung › Anlagen-Zusatzfelder) als eigene Spalten.
            </p>
          </div>
          <Switch
            checked={typfelder}
            onChange={(wert) => speichern.mutate({ anlagen_typfelder: wert })}
            ariaLabel="Typ-Felder mit ausgeben"
            disabled={!anhaengen || speichern.isPending}
          />
        </div>
      </Karte>
      <p className="max-w-3xl text-sekundaer text-label2">
        Neue Vorlagen: an. Bestehende Vorlagen: aus, bis jemand es einschaltet (ändert keine schon abgeschlossenen Scheine).
      </p>
    </div>
  );
}
