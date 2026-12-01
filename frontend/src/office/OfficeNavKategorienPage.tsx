import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { navKategorienApi } from "../api/endpoints";
import { ApiError } from "../api/client";
import { FehlerZustand } from "../components/FehlerZustand";
import { IconBadge } from "../components/IconBadge";
import { SkeletonList } from "../components/Skeleton";
import { NAV_KATEGORIE_REIHENFOLGE, NAV_SEITEN } from "../config/navSeiten";
import { Karte } from "../components/apple/Karte";
import { Select } from "../components/apple/Select";
import type { NavKategorienRead } from "../types";
import { SeitenKopf } from "./OfficeUi";

interface LokaleKategorie {
  localId: string;
  name: string;
}

const OHNE_KATEGORIE = "__ohne__";

export function OfficeNavKategorienPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["nav-kategorien"],
    queryFn: () => navKategorienApi.get(),
  });

  const [kategorien, setKategorien] = useState<LokaleKategorie[]>([]);
  const [zuordnungen, setZuordnungen] = useState<Record<string, string>>({});
  const [fehler, setFehler] = useState<string | null>(null);
  // Verhindert, dass ein spaeterer Refetch (z.B. nach dem Speichern) den
  // gerade bearbeiteten Zwischenstand ueberschreibt.
  const [initialisiert, setInitialisiert] = useState(false);

  useEffect(() => {
    if (!data || initialisiert) return;
    if (data.kategorien.length === 0) {
      // Noch nie angepasst -- mit den heutigen Standardkategorien vorbelegen,
      // damit die Seite nicht leer startet.
      const lokale = NAV_KATEGORIE_REIHENFOLGE.map((name) => ({
        localId: crypto.randomUUID(),
        name: name as string,
      }));
      setKategorien(lokale);
      const nameZuLocalId = new Map(lokale.map((k) => [k.name, k.localId]));
      const zu: Record<string, string> = {};
      for (const seite of NAV_SEITEN.filter((s) => !s.nurFeld)) {
        const localId = nameZuLocalId.get(seite.kategorie);
        if (localId) zu[seite.key] = localId;
      }
      setZuordnungen(zu);
    } else {
      const lokale = data.kategorien.map((k) => ({ localId: crypto.randomUUID(), name: k.name }));
      setKategorien(lokale);
      const nameZuLocalId = new Map(lokale.map((k) => [k.name, k.localId]));
      const zu: Record<string, string> = {};
      for (const [navKey, kategorieName] of Object.entries(data.zuordnungen)) {
        const localId = nameZuLocalId.get(kategorieName);
        if (localId) zu[navKey] = localId;
      }
      setZuordnungen(zu);
    }
    setInitialisiert(true);
  }, [data, initialisiert]);

  const speichernMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (body: NavKategorienRead) => navKategorienApi.set(body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["nav-kategorien"] });
      navigate(-1);
    },
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Fehler beim Speichern"),
  });

  function kategorieUmbenennen(localId: string, name: string) {
    setKategorien((bisher) => bisher.map((k) => (k.localId === localId ? { ...k, name } : k)));
  }

  function kategorieVerschieben(index: number, richtung: -1 | 1) {
    setKategorien((bisher) => {
      const ziel = index + richtung;
      if (ziel < 0 || ziel >= bisher.length) return bisher;
      const kopie = [...bisher];
      [kopie[index], kopie[ziel]] = [kopie[ziel], kopie[index]];
      return kopie;
    });
  }

  function kategorieLoeschen(localId: string) {
    setKategorien((bisher) => bisher.filter((k) => k.localId !== localId));
    // Zuvor zugeordnete Punkte werden nicht geloescht, sondern landen als
    // "Nicht zugeordnet" -- der Admin sieht sie unten und weist neu zu,
    // statt dass sie kommentarlos verschwinden.
    setZuordnungen((bisher) => {
      const naechste = { ...bisher };
      for (const key of Object.keys(naechste)) {
        if (naechste[key] === localId) delete naechste[key];
      }
      return naechste;
    });
  }

  function kategorieHinzufuegen() {
    setKategorien((bisher) => [...bisher, { localId: crypto.randomUUID(), name: "Neue Kategorie" }]);
  }

  function speichern() {
    setFehler(null);
    const namen = kategorien.map((k) => k.name.trim());
    if (namen.some((n) => n.length === 0)) {
      setFehler("Kategorie-Namen dürfen nicht leer sein.");
      return;
    }
    if (new Set(namen).size !== namen.length) {
      setFehler("Kategorie-Namen müssen eindeutig sein.");
      return;
    }
    const localIdZuName = new Map(kategorien.map((k) => [k.localId, k.name.trim()]));
    const zuordnungenPayload: Record<string, string> = {};
    for (const [navKey, localId] of Object.entries(zuordnungen)) {
      const name = localIdZuName.get(localId);
      if (name) zuordnungenPayload[navKey] = name;
    }
    speichernMutation.mutate({
      kategorien: kategorien.map((k, i) => ({ name: k.name.trim(), reihenfolge: i })),
      zuordnungen: zuordnungenPayload,
    });
  }

  if (error) {
    return (
      <div>
        <SeitenKopf titel="Menü-Kategorien" />
        <FehlerZustand fehler={error} was="Die Menü-Kategorien" onErneut={() => void refetch()} />
      </div>
    );
  }

  if (isLoading || !initialisiert) {
    return (
      <div>
        <SeitenKopf titel="Menü-Kategorien" />
        <SkeletonList count={4} />
      </div>
    );
  }

  return (
    <div>
      <SeitenKopf
        titel="Menü-Kategorien"
        untertitel="Bestimmt, wie die Office-Seitenleiste gruppiert. Gilt für alle Nutzer dieses Mandanten."
      >
        <button type="button" onClick={() => navigate(-1)} className="btn-ap px-3 text-sekundaer">
          Zurück
        </button>
      </SeitenKopf>

      <div className="max-w-[860px] space-y-4 pb-5">
        <Karte
          titel="Kategorien"
          innen={false}
          className="overflow-hidden"
          aktion={
            <button type="button" onClick={kategorieHinzufuegen} className="btn-ap-ghost px-2 text-sekundaer">
              <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Kategorie hinzufügen
            </button>
          }
        >
          <div className="pt-1">
            {kategorien.map((k, i) => (
              <div key={k.localId} className="flex items-center gap-2 border-t border-sep px-4 py-2.5 first:border-t-0">
                <input
                  value={k.name}
                  onChange={(e) => kategorieUmbenennen(k.localId, e.target.value)}
                  aria-label={`Name der Kategorie ${i + 1}`}
                  className="field-ap min-w-0 flex-1"
                />
                <button
                  type="button"
                  onClick={() => kategorieVerschieben(i, -1)}
                  disabled={i === 0}
                  aria-label="Nach oben"
                  className="btn-ap-toolbar disabled:opacity-30"
                >
                  <ArrowUp size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => kategorieVerschieben(i, 1)}
                  disabled={i === kategorien.length - 1}
                  aria-label="Nach unten"
                  className="btn-ap-toolbar disabled:opacity-30"
                >
                  <ArrowDown size={14} strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => kategorieLoeschen(k.localId)}
                  aria-label="Kategorie löschen"
                  className="btn-ap-toolbar text-st-fehlt"
                >
                  <Trash2 size={14} strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        </Karte>

        <Karte titel="Zuordnung" innen={false} className="overflow-hidden">
          <div className="pt-1">
            {NAV_SEITEN.filter((s) => !s.nurFeld).map((seite) => (
              <div key={seite.key} className="flex items-center gap-3 border-t border-sep px-4 py-2.5 first:border-t-0">
                <IconBadge icon={seite.icon} tone={seite.tone} size="sm" />
                <span className="min-w-0 flex-1 truncate text-fliess font-medium text-label">{seite.label}</span>
                <Select
                  className="w-auto"
                  groesse="kompakt"
                  aria-label={`Kategorie für ${seite.label}`}
                  value={zuordnungen[seite.key] ?? OHNE_KATEGORIE}
                  onChange={(e) =>
                    setZuordnungen((bisher) => {
                      const wert = e.target.value;
                      if (wert === OHNE_KATEGORIE) {
                        const { [seite.key]: _entfernt, ...rest } = bisher;
                        return rest;
                      }
                      return { ...bisher, [seite.key]: wert };
                    })
                  }
                >
                  <option value={OHNE_KATEGORIE}>Nicht zugeordnet</option>
                  {kategorien.map((k) => (
                    <option key={k.localId} value={k.localId}>
                      {k.name}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        </Karte>
      </div>

      <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-end gap-3 border-t border-sep bg-panel px-5 py-3">
        {fehler && <p className="mr-auto text-fliess text-st-fehlt">{fehler}</p>}
        <button
          type="button"
          onClick={speichern}
          disabled={speichernMutation.isPending}
          className="btn-ap-primary px-3 text-sekundaer disabled:opacity-50"
        >
          {speichernMutation.isPending ? "Speichern…" : "Speichern"}
        </button>
      </div>
    </div>
  );
}
