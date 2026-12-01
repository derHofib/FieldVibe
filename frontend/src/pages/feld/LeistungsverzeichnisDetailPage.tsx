import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, ChevronDown, ChevronRight, ClipboardList, Copy, Plus, Trash2, Users, X } from "lucide-react";
import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { useId, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { leistungsverzeichnisApi, leistungsverzeichnisseApi, mandantEinstellungenApi, materialApi } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { SearchableSelect } from "../../components/SearchableSelect";
import { SeitenPanel } from "../../components/SeitenPanel";
import { useAuth } from "../../context/AuthContext";
import type { LeistungsverzeichnisPosition, LvKalkulationsmodus, LvMaterialPosten } from "../../types";
import { KundenZuweisung } from "./LeistungsverzeichnisPage";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { DetailSkeleton } from "../../components/Skeleton";
import { AktionsMenue } from "../../components/AktionsMenue";

function euro(wert: string | number): string {
  return `${Number(wert).toFixed(2)} €`;
}

/** Zeile im Materialblock des Kalkulationsformulars -- entweder frei
 * eingetragen oder aus dem Material-Katalog gewaehlt (dann bleiben Menge
 * und Einzelpreis trotzdem editierbar, falls der Preis fuer diese Position
 * abweicht). */
function MaterialPostenZeile({
  posten,
  onChange,
  onEntfernen,
}: {
  posten: LvMaterialPosten;
  onChange: (posten: LvMaterialPosten) => void;
  onEntfernen: () => void;
}) {
  const uid = useId();
  const { data: material } = useQuery({ queryKey: ["material-alle"], queryFn: () => materialApi.list() });

  return (
    <div className="flex flex-wrap items-end gap-2 border rounded-[var(--radius-ap-md)] border-sepstrong p-2">
      <div className="min-w-[160px] flex-1">
        <label htmlFor={`${uid}-0`} className="mb-1 block text-meta font-medium text-label2">
          Bezeichnung
        </label>
        <SearchableSelect id={`${uid}-0`}
          value=""
          onChange={(materialId) => {
            const gewaehlt = material?.find((m) => m.id === materialId);
            if (gewaehlt) {
              onChange({
                ...posten,
                bezeichnung: gewaehlt.bezeichnung,
                einzelpreis: gewaehlt.einzelpreis ?? posten.einzelpreis,
                material_id: gewaehlt.id,
              });
            }
          }}
          placeholder={posten.bezeichnung || "Aus Material-Katalog wählen…"}
          options={(material ?? []).map((m) => ({ value: m.id, label: m.bezeichnung }))}
        />
        {posten.bezeichnung && (
          <input
            value={posten.bezeichnung}
            onChange={(e) => onChange({ ...posten, bezeichnung: e.target.value, material_id: null })}
            className="mt-1 w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-sekundaer text-label"
          />
        )}
      </div>
      <div className="w-20">
        <label htmlFor={`${uid}-1`} className="mb-1 block text-meta font-medium text-label2">Menge</label>
        <input id={`${uid}-1`}
          type="number"
          step="0.01"
          value={posten.menge}
          onChange={(e) => onChange({ ...posten, menge: e.target.value })}
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-sekundaer text-label"
        />
      </div>
      <div className="w-24">
        <label htmlFor={`${uid}-2`} className="mb-1 block text-meta font-medium text-label2">
          Einzelpreis
        </label>
        <input id={`${uid}-2`}
          type="number"
          step="0.01"
          value={posten.einzelpreis}
          onChange={(e) => onChange({ ...posten, einzelpreis: e.target.value })}
          className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-sekundaer text-label"
        />
      </div>
      <button
        onClick={onEntfernen}
        className="mb-0.5 shrink-0 p-1.5 text-label2 hover:text-st-fehlt dark:hover:text-st-fehlt"
      >
        <X size={14} strokeWidth={1.5} />
      </button>
    </div>
  );
}

/** Kern-Baustein: alle Felder einer Position (Stammdaten, Kalkulation,
 * Notiz), rekursiv wiederverwendet fuer Haupt- UND Unterpunkte -- ein
 * Unterpunkt hat schlicht keine eigenen Unterpositionen, gesteuert ueber
 * istUnterpunkt (eine Ebene tief, wie serverseitig durchgesetzt). Wird
 * sowohl als Hauptinhalt eines SeitenPanel (Hauptpunkt) als auch inline
 * innerhalb einer aufklappbaren Unterpunkt-Zeile eingesetzt -- deshalb
 * ohne eigenes Rahmen-/Panel-Chrome, nur der reine Feld-/Aktions-Block.
 * Hat die Position bereits eigene Unterpunkte, ist ihr Preis rein
 * rechnerisch deren Summe -- die Kalkulationsfelder werden dann nur
 * schreibgeschuetzt als Summen-Rechnung am unteren Ende angezeigt. */
function LvPositionFelder({
  leistungsverzeichnisId,
  position,
  elternPositionId,
  onFertig,
}: {
  leistungsverzeichnisId: string;
  position: LeistungsverzeichnisPosition | null;
  elternPositionId?: string;
  onFertig: () => void;
}) {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const istNeu = position === null;
  const istUnterpunkt = !!(position?.eltern_position_id ?? elternPositionId);

  const { data: mandantEinstellungen } = useQuery({
    queryKey: ["mandant-einstellungen"],
    queryFn: mandantEinstellungenApi.get,
    enabled: istNeu && currentUser?.role === "mandant_admin",
  });

  // Unterpositionen nur fuer bereits bestehende Hauptpunkte relevant --
  // treibt sowohl die "Unterpositionen"-Liste als auch die Sperre der
  // eigenen Kalkulationsfelder (hatUnterpunkte).
  const { data: unterpunkte } = useQuery({
    queryKey: ["leistungsverzeichnis", "unterpunkte", position?.id],
    queryFn: () => leistungsverzeichnisApi.unterpunkte(position!.id),
    enabled: !istNeu && !istUnterpunkt,
  });
  const hatUnterpunkte = !istNeu && !istUnterpunkt && !!unterpunkte?.length;
  const [neuerUnterpunktOffen, setNeuerUnterpunktOffen] = useState(false);

  const [bezeichnung, setBezeichnung] = useState(position?.bezeichnung ?? "");
  const [einheit, setEinheit] = useState(position?.einheit ?? "Stk");
  const [istStundensatz, setIstStundensatz] = useState(position?.ist_stundensatz ?? false);
  const [notiz, setNotiz] = useState(position?.notiz ?? "");
  const [kalkulationsmodus, setKalkulationsmodus] = useState<LvKalkulationsmodus>(
    position?.kalkulationsmodus ?? "festpreis",
  );
  const [einzelpreis, setEinzelpreis] = useState(position?.einzelpreis ?? "0");
  const [lohnMinuten, setLohnMinuten] = useState(position?.lohn_minuten?.toString() ?? "");
  const [lohnStundensatz, setLohnStundensatz] = useState(position?.lohn_stundensatz ?? "");
  const [lohnGemeinkosten, setLohnGemeinkosten] = useState(
    position?.lohn_gemeinkosten_prozent ?? mandantEinstellungen?.standard_lohn_gemeinkosten_prozent ?? "0",
  );
  const [materialPosten, setMaterialPosten] = useState<LvMaterialPosten[]>(position?.material_posten ?? []);
  const [materialAufschlag, setMaterialAufschlag] = useState(position?.material_aufschlag_prozent ?? "0");
  const [gewinnWagnis, setGewinnWagnis] = useState(
    position?.gewinn_wagnis_prozent ?? mandantEinstellungen?.standard_gewinn_wagnis_prozent ?? "0",
  );
  const [error, setError] = useState<string | null>(null);

  const { data: stundensaetze } = useQuery({
    queryKey: ["leistungsverzeichnis", "stundensaetze"],
    queryFn: () => leistungsverzeichnisApi.list(undefined, true),
    enabled: kalkulationsmodus === "berechnet" && !hatUnterpunkte,
  });

  const lohnBasis =
    lohnMinuten && lohnStundensatz ? (Number(lohnMinuten) / 60) * Number(lohnStundensatz) : 0;
  const lohnGesamt = lohnBasis * (1 + Number(lohnGemeinkosten || 0) / 100);
  const materialBasis = materialPosten.reduce((summe, p) => summe + Number(p.menge || 0) * Number(p.einzelpreis || 0), 0);
  const materialGesamtVorGewinn = materialBasis * (1 + Number(materialAufschlag || 0) / 100);
  const zwischensumme = lohnGesamt + materialGesamtVorGewinn;
  const gewinnFaktor = 1 + Number(gewinnWagnis || 0) / 100;
  const gesamt = zwischensumme * gewinnFaktor;

  const invalidieren = () => queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnis"] });

  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () => {
      const body = {
        bezeichnung,
        einheit,
        ist_stundensatz: istUnterpunkt ? false : istStundensatz,
        notiz: notiz || undefined,
        kalkulationsmodus,
        einzelpreis: kalkulationsmodus === "festpreis" ? einzelpreis : undefined,
        lohn_minuten: kalkulationsmodus === "berechnet" ? Number(lohnMinuten) || null : null,
        lohn_stundensatz: kalkulationsmodus === "berechnet" ? lohnStundensatz || null : null,
        lohn_gemeinkosten_prozent: kalkulationsmodus === "berechnet" ? lohnGemeinkosten : "0",
        material_posten: kalkulationsmodus === "berechnet" ? materialPosten : [],
        material_aufschlag_prozent: kalkulationsmodus === "berechnet" ? materialAufschlag : "0",
        gewinn_wagnis_prozent: kalkulationsmodus === "berechnet" ? gewinnWagnis : "0",
      };
      return istNeu
        ? leistungsverzeichnisApi.create({
            leistungsverzeichnis_id: elternPositionId ? undefined : leistungsverzeichnisId,
            eltern_position_id: elternPositionId,
            ...body,
          })
        : leistungsverzeichnisApi.update(position!.id, body);
    },
    onSuccess: () => {
      invalidieren();
      onFertig();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Position konnte nicht gespeichert werden"),
  });

  const loeschen = useMutation({
    mutationFn: () => leistungsverzeichnisApi.remove(position!.id),
    onSuccess: () => {
      invalidieren();
      onFertig();
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2">
          <label htmlFor={`${uid}-0`} className="mb-1.5 block text-meta font-bold text-label2">
            Bezeichnung
          </label>
          <input id={`${uid}-0`}
            autoFocus
            value={bezeichnung}
            onChange={(e) => setBezeichnung(e.target.value)}
            placeholder={istUnterpunkt ? "z. B. Liefern und Montieren" : "z. B. Installation Wallbox"}
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>
        <div>
          <label htmlFor={`${uid}-1`} className="mb-1.5 block text-meta font-bold text-label2">
            Einheit
          </label>
          <input id={`${uid}-1`}
            value={einheit}
            onChange={(e) => setEinheit(e.target.value)}
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>
      </div>

      {!istUnterpunkt && (
        <label className="flex items-center gap-2 text-fliess text-label">
          <input
            type="checkbox"
            checked={istStundensatz}
            onChange={(e) => setIstStundensatz(e.target.checked)}
            className="h-4 w-4 border-sep"
          />
          Als Stundenverrechnungssatz in der Zeiterfassung wählbar
        </label>
      )}

      {hatUnterpunkte ? (
        <p className="border rounded-[var(--radius-ap-md)] border-sepstrong bg-fill/40 p-3 text-sekundaer text-label2">
          Diese Position hat Unterpositionen – ihr Preis ergibt sich automatisch aus deren Summe (siehe
          Summen-Rechnung unten). Um die Kalkulation zu ändern, bitte die Unterpositionen bearbeiten.
        </p>
      ) : (
        <>
          <div>
            <label className="mb-1.5 block text-meta font-bold text-label2">
              Preisermittlung
            </label>
            <div className="flex overflow-hidden rounded-[var(--radius-ap-sm)] border border-sep">
              {(["festpreis", "berechnet"] as LvKalkulationsmodus[]).map((modus) => (
                <button
                  key={modus}
                  onClick={() => setKalkulationsmodus(modus)}
                  className={`flex-1 px-3 py-1.5 text-sekundaer font-semibold ${
                    kalkulationsmodus === modus
                      ? "bg-tint-solid text-tint-on"
                      : "text-label hover:bg-fill"
                  }`}
                >
                  {modus === "festpreis" ? "Festpreis" : "Berechnet (Lohn + Material)"}
                </button>
              ))}
            </div>
          </div>

          {kalkulationsmodus === "festpreis" ? (
            <div>
              <label htmlFor={`${uid}-2`} className="mb-1.5 block text-meta font-bold text-label2">
                Einzelpreis (€)
              </label>
              <input id={`${uid}-2`}
                type="number"
                step="0.01"
                value={einzelpreis}
                onChange={(e) => setEinzelpreis(e.target.value)}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
                <p className="mb-2 text-sekundaer font-bold text-label">Lohn</p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor={`${uid}-3`} className="mb-1 block text-meta font-medium text-label2">
                      Zeit (Minuten)
                    </label>
                    <input id={`${uid}-3`}
                      type="number"
                      value={lohnMinuten}
                      onChange={(e) => setLohnMinuten(e.target.value)}
                      className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${uid}-4`} className="mb-1 block text-meta font-medium text-label2">
                      Stundensatz (€)
                    </label>
                    <input id={`${uid}-4`}
                      type="number"
                      step="0.01"
                      value={lohnStundensatz}
                      onChange={(e) => setLohnStundensatz(e.target.value)}
                      className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                    />
                  </div>
                </div>
                {!!stundensaetze?.length && (
                  <div className="mt-2">
                    <SearchableSelect
                      value=""
                      onChange={(id) => {
                        const gewaehlt = stundensaetze.find((s) => s.id === id);
                        if (gewaehlt) setLohnStundensatz(gewaehlt.einzelpreis);
                      }}
                      placeholder="Aus Stundensatz-Katalog übernehmen…"
                      options={stundensaetze.map((s) => ({
                        value: s.id,
                        label: `${s.bezeichnung} · ${euro(s.einzelpreis)}`,
                      }))}
                    />
                  </div>
                )}
                <div className="mt-2">
                  <label htmlFor={`${uid}-5`} className="mb-1 block text-meta font-medium text-label2">
                    Gemeinkosten (%)
                  </label>
                  <input id={`${uid}-5`}
                    type="number"
                    step="0.1"
                    value={lohnGemeinkosten}
                    onChange={(e) => setLohnGemeinkosten(e.target.value)}
                    className="w-28 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                  />
                </div>
              </div>

              <div className="border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
                <p className="mb-2 text-sekundaer font-bold text-label">Material</p>
                <div className="space-y-1.5">
                  {materialPosten.map((p, i) => (
                    <MaterialPostenZeile
                      key={i}
                      posten={p}
                      onChange={(neu) =>
                        setMaterialPosten((bisher) => bisher.map((x, xi) => (xi === i ? neu : x)))
                      }
                      onEntfernen={() => setMaterialPosten((bisher) => bisher.filter((_, xi) => xi !== i))}
                    />
                  ))}
                  <button
                    onClick={() =>
                      setMaterialPosten((bisher) => [
                        ...bisher,
                        { bezeichnung: "", menge: "1", einzelpreis: "0", material_id: null },
                      ])
                    }
                    className="flex items-center gap-1.5 px-2 py-1.5 text-sekundaer font-medium text-label2 hover:bg-fill"
                  >
                    <Plus size={13} strokeWidth={1.5} /> Materialposten hinzufügen
                  </button>
                </div>
                <div className="mt-2">
                  <label htmlFor={`${uid}-6`} className="mb-1 block text-meta font-medium text-label2">
                    Materialaufschlag (%)
                  </label>
                  <input id={`${uid}-6`}
                    type="number"
                    step="0.1"
                    value={materialAufschlag}
                    onChange={(e) => setMaterialAufschlag(e.target.value)}
                    className="w-28 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                  />
                </div>
              </div>

              <div className="border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
                <label htmlFor={`${uid}-7`} className="mb-1 block text-meta font-medium text-label2">
                  Gewinn/Wagnis (%)
                </label>
                <input id={`${uid}-7`}
                  type="number"
                  step="0.1"
                  value={gewinnWagnis}
                  onChange={(e) => setGewinnWagnis(e.target.value)}
                  className="w-28 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
                />
              </div>
            </div>
          )}
        </>
      )}

      <div>
        <label htmlFor={`${uid}-8`} className="mb-1.5 block text-meta font-bold text-label2">
          Notiz
        </label>
        <textarea id={`${uid}-8`}
          value={notiz}
          onChange={(e) => setNotiz(e.target.value)}
          rows={2}
          className="w-full resize-none border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
        />
      </div>

      {!istNeu && !istUnterpunkt && (
        <div className="space-y-2 border-t border-sep pt-4">
          <p className="text-meta font-bold text-label2">Unterpositionen</p>
          {(unterpunkte ?? []).map((u) => (
            <UnterpunktZeileAufklappbar
              key={u.id}
              leistungsverzeichnisId={leistungsverzeichnisId}
              elternPositionId={position!.id}
              position={u}
            />
          ))}
          {neuerUnterpunktOffen ? (
            <div className="border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
              <LvPositionFelder
                leistungsverzeichnisId={leistungsverzeichnisId}
                position={null}
                elternPositionId={position!.id}
                onFertig={() => setNeuerUnterpunktOffen(false)}
              />
            </div>
          ) : (
            <button
              onClick={() => setNeuerUnterpunktOffen(true)}
              className="flex w-full items-center gap-1.5 rounded-[var(--radius-ap-md)] bg-fill px-2 py-2 text-sekundaer font-medium text-label2 hover:bg-fill2"
            >
              <Plus size={13} strokeWidth={1.5} /> Unterpunkt hinzufügen
            </button>
          )}
        </div>
      )}

      {/* Summen-Rechnung: bei einer Position mit Unterpositionen die
       * Summe daraus, sonst -- im Modus "berechnet" -- die vollstaendige
       * Aufschluesselung. Bewusst als letzter Block vor den
       * Aktions-Buttons, siehe Komponenten-Docstring. */}
      {hatUnterpunkte ? (
        <div className="border-t border-sep pt-4">
          <p className="mb-1.5 text-meta font-bold text-label2">Summe</p>
          <div className="flex items-center justify-between border rounded-[var(--radius-ap-card)] border-sepstrong bg-fill/40 p-3 text-fliess font-bold text-label">
            <span>Gesamt (Summe der Unterpositionen)</span>
            <span>{euro(position!.einzelpreis)}</span>
          </div>
        </div>
      ) : (
        kalkulationsmodus === "berechnet" && (
          <div className="border-t border-sep pt-4">
            <p className="mb-1.5 text-meta font-bold text-label2">Summe</p>
            <div className="space-y-1 border rounded-[var(--radius-ap-card)] border-sepstrong p-3 text-sekundaer text-label2">
              <div className="flex justify-between">
                <span>Lohn-Basis</span>
                <span>{euro(lohnBasis)}</span>
              </div>
              <div className="flex justify-between">
                <span>+ Gemeinkosten ({lohnGemeinkosten || 0}%)</span>
                <span>{euro(lohnGesamt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Material-Basis</span>
                <span>{euro(materialBasis)}</span>
              </div>
              <div className="flex justify-between">
                <span>+ Aufschlag ({materialAufschlag || 0}%)</span>
                <span>{euro(materialGesamtVorGewinn)}</span>
              </div>
              <div className="flex justify-between border-t border-sepstrong pt-1 font-medium text-label">
                <span>Zwischensumme</span>
                <span>{euro(zwischensumme)}</span>
              </div>
              <div className="flex justify-between">
                <span>+ Gewinn/Wagnis ({gewinnWagnis || 0}%)</span>
                <span>{euro(gesamt)}</span>
              </div>
              <div className="flex justify-between border-t border-sepstrong pt-1.5 text-fliess font-bold text-label">
                <span>Gesamt</span>
                <span>{euro(gesamt)}</span>
              </div>
            </div>
          </div>
        )
      )}

      {error && <p className="text-fliess text-st-fehlt ">{error}</p>}

      <div className="flex items-center justify-between gap-3 border-t border-sep pt-4">
        {istNeu ? (
          <span />
        ) : (
          <AktionsMenue
            label="Weitere Aktionen"
            touch
            eintraege={[
              {
                label: "Position löschen",
                icon: Trash2,
                destruktiv: true,
                disabled: loeschen.isPending,
                onClick: async () => {
                  if (await bestaetigen({ titel: `"${position!.bezeichnung}" löschen?`, bestaetigenLabel: "Löschen" })) loeschen.mutate();
                },
              },
            ]}
          />
        )}
        <div className="flex gap-2">
          <button onClick={onFertig} className="btn-touch btn-ap px-4 py-2 text-sekundaer font-semibold">
            Abbrechen
          </button>
          <button
            onClick={() => speichern.mutate()}
            disabled={!bezeichnung.trim() || speichern.isPending}
            className="btn-touch btn-ap-primary px-4 py-2 text-sekundaer font-semibold disabled:opacity-50"
          >
            Speichern
          </button>
        </div>
      </div>
    </div>
  );
}

/** Eine Unterposition als aufklappbare Zeile -- Klick zeigt/versteckt das
 * Bearbeiten-Formular direkt inline (kein weiteres Panel), siehe
 * Komponenten-Docstring von LvPositionFelder. */
function UnterpunktZeileAufklappbar({
  leistungsverzeichnisId,
  elternPositionId,
  position,
}: {
  leistungsverzeichnisId: string;
  elternPositionId: string;
  position: LeistungsverzeichnisPosition;
}) {
  const [offen, setOffen] = useState(false);
  return (
    <div className="border rounded-[var(--radius-ap-md)] border-sepstrong">
      <button onClick={() => setOffen((v) => !v)} className="flex w-full items-center gap-2 p-2.5 text-left">
        {offen ? (
          <ChevronDown size={14} strokeWidth={1.5} className="shrink-0 text-label2" />
        ) : (
          <ChevronRight size={14} strokeWidth={1.5} className="shrink-0 text-label2" />
        )}
        <span className="min-w-0 flex-1 truncate text-sekundaer font-medium text-label">{position.bezeichnung}</span>
        <span className="shrink-0 text-fliess font-semibold text-label">{euro(position.einzelpreis)}</span>
      </button>
      {offen && (
        <div className="border-t border-sepstrong p-3">
          <LvPositionFelder
            leistungsverzeichnisId={leistungsverzeichnisId}
            position={position}
            elternPositionId={elternPositionId}
            onFertig={() => setOffen(false)}
          />
        </div>
      )}
    </div>
  );
}

/** Zeile in der Positionen-Liste -- oeffnet beim Klick das rechtsseitige
 * Detail-/Bearbeiten-Panel (SeitenPanel) statt eines zentrierten Modals;
 * Unterpositionen erscheinen darin, nicht mehr als eigenes Akkordeon in
 * der Liste. */
function LvHauptpunktZeile({
  leistungsverzeichnisId,
  position,
  layout,
}: {
  leistungsverzeichnisId: string;
  position: LeistungsverzeichnisPosition;
  layout: "kompakt" | "dicht";
}) {
  const [offen, setOffen] = useState(false);

  return (
    <>
      <button
        onClick={() => setOffen(true)}
        className="card-interactive flex w-full items-center gap-2 card-ap p-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate text-fliess font-semibold text-label">
            {position.bezeichnung}
            {position.ist_stundensatz && (
              <span className="ml-2 rounded-full bg-fill px-2 py-0.5 text-meta font-normal text-label2">
                SVS
              </span>
            )}
          </p>
          {position.kalkulationsmodus === "berechnet" && layout !== "dicht" && (
            <p className="text-meta text-label2">
              Lohn {euro(position.lohn_gesamt)} · Material {euro(position.material_gesamt)}
            </p>
          )}
        </div>
        {layout === "dicht" && position.kalkulationsmodus === "berechnet" && (
          <>
            <span className="w-32 shrink-0 text-right text-sekundaer text-label2 tabular-nums">
              Lohn {euro(position.lohn_gesamt)}
            </span>
            <span className="w-36 shrink-0 text-right text-sekundaer text-label2 tabular-nums">
              Material {euro(position.material_gesamt)}
            </span>
          </>
        )}
        <span className="shrink-0 text-fliess font-bold text-label tabular-nums">
          {euro(position.einzelpreis)} / {position.einheit}
        </span>
        <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-label2" />
      </button>

      {offen && (
        <SeitenPanel title={position.bezeichnung} onClose={() => setOffen(false)}>
          <LvPositionFelder
            leistungsverzeichnisId={leistungsverzeichnisId}
            position={position}
            onFertig={() => setOffen(false)}
          />
        </SeitenPanel>
      )}
    </>
  );
}

/** Detailseite eines Leistungsverzeichnisses: Kopfdaten inkl.
 * Kunden-Zuweisung (M:N, siehe KundenZuweisung), Positionen/Unterpunkte
 * (eine Ebene tief) und "Duplizieren" -- kopiert das LV samt Positionen mit
 * eigener, zunaechst leerer Kunden-Zuweisung. */
export function LeistungsverzeichnisDetailPage({ layout = "kompakt" }: { layout?: "kompakt" | "dicht" } = {}) {
  const bestaetigen = useBestaetigung();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const kannVerwalten = hatRecht("kunden", "bearbeiten");
  const [neuePosition, setNeuePosition] = useState(false);

  const { data: lv, isLoading: lvLaedt } = useQuery({
    queryKey: ["leistungsverzeichnisse", id],
    queryFn: () => leistungsverzeichnisseApi.get(id!),
  });
  const { data: positionen, isLoading: positionenLaden } = useQuery({
    queryKey: ["leistungsverzeichnis", "lv", id],
    queryFn: () => leistungsverzeichnisApi.list(undefined, false, id),
  });

  const kundenSpeichern = useMutation({
    mutationFn: (kundenIds: string[]) => leistungsverzeichnisseApi.update(id!, { kunden_ids: kundenIds }),
    onSuccess: (daten) => queryClient.setQueryData(["leistungsverzeichnisse", id], daten),
  });

  const duplizieren = useMutation({
    mutationFn: () => leistungsverzeichnisseApi.duplizieren(id!),
    onSuccess: (kopie) => {
      queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnisse"] });
      navigate(`/leistungsverzeichnis/${kopie.id}`);
    },
  });

  const loeschen = useMutation({
    mutationFn: () => leistungsverzeichnisseApi.remove(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnisse"] });
      navigate("/leistungsverzeichnis");
    },
  });

  if (lvLaedt) return <DetailSkeleton />;
  if (!lv) return <EmptyState icon={ClipboardList} text="Leistungsverzeichnis nicht gefunden." />;

  const dicht = layout === "dicht";

  return (
    <div className="space-y-4 @container">
      {!dicht && (
        <>
          <button onClick={() => navigate("/leistungsverzeichnis")} className="text-sekundaer text-label2">
            ← Zurück
          </button>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-titel-desktop font-semibold leading-[34px] tracking-[-0.025em] text-label">{lv.name}</h1>
              {lv.beschreibung && <p className="mt-0.5 text-fliess text-label2">{lv.beschreibung}</p>}
            </div>
            {kannVerwalten && (
              <AktionsMenue
                label="Weitere Aktionen"
                touch
                eintraege={[
                  {
                    label: "Duplizieren",
                    icon: Copy,
                    disabled: duplizieren.isPending,
                    onClick: () => duplizieren.mutate(),
                  },
                  {
                  label: "Leistungsverzeichnis löschen",
                  icon: Trash2,
                  destruktiv: true,
                  disabled: loeschen.isPending,
                  onClick: async () => {
                    if (await bestaetigen({ titel: `"${lv.name}" samt aller Positionen löschen?`, bestaetigenLabel: "Löschen" })) loeschen.mutate();
                  },
                },
                ]}
              />
            )}
          </div>
        </>
      )}
      {dicht && (
      <div className="flex items-center gap-2">
        <button
          onClick={() => navigate("/leistungsverzeichnis")}
          className="btn-touch btn-ap-toolbar"
        >
          <ArrowLeft size={16} strokeWidth={1.5} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className={dicht ? "ap-heading truncate text-titel-desktop font-semibold text-label" : "truncate text-titel-mobil font-bold text-label"}>
            {lv.name}
          </h1>
          {lv.beschreibung && <p className="truncate text-sekundaer text-label2">{lv.beschreibung}</p>}
        </div>
        {kannVerwalten && (
          <>
            <button
              onClick={() => duplizieren.mutate()}
              disabled={duplizieren.isPending}
              className="btn-touch flex items-center gap-1.5 btn-ap px-3 py-2 text-sekundaer font-semibold disabled:opacity-50"
            >
              <Copy size={13} strokeWidth={1.5} /> Duplizieren
            </button>
            <AktionsMenue
              label="Weitere Aktionen"
              touch
              eintraege={[
                {
                  label: "Leistungsverzeichnis löschen",
                  icon: Trash2,
                  destruktiv: true,
                  disabled: loeschen.isPending,
                  onClick: async () => {
                    if (await bestaetigen({ titel: `"${lv.name}" samt aller Positionen löschen?`, bestaetigenLabel: "Löschen" })) loeschen.mutate();
                  },
                },
              ]}
            />
          </>
        )}
      </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
        <EckdatenKachel icon={ClipboardList} label="Positionen" wert={String(positionen?.length ?? 0)} zweiteZeile="Haupt- und Unterpunkte" />
        <EckdatenKachel
          icon={Users}
          label="Gilt für"
          wert={lv.kunden_ids.length === 0 ? "Alle Kunden" : `${lv.kunden_ids.length} ${lv.kunden_ids.length === 1 ? "Kunde" : "Kunden"}`}
          zweiteZeile={lv.kunden_ids.length === 0 ? "ohne Einschränkung" : "per Zuweisung"}
        />
        <EckdatenKachel icon={CalendarDays} label="Zuletzt geändert" wert={new Date(lv.updated_at).toLocaleDateString("de-DE")} zweiteZeile={`Angelegt ${new Date(lv.created_at).toLocaleDateString("de-DE")}`} />
      </div>

      {/* Desktop: Zuweisung als schmale Seitenspalte, Positionen bekommen die
          restliche Breite. */}
      <div className={dicht ? "grid items-start gap-4 lg:grid-cols-[320px_minmax(0,1fr)]" : "space-y-4"}>
      {kannVerwalten ? (
        <div className="card-ap p-3">
          <KundenZuweisung kundenIds={lv.kunden_ids} onChange={(ids) => kundenSpeichern.mutate(ids)} />
        </div>
      ) : (
        lv.kunden_ids.length > 0 && (
          <p className="text-sekundaer text-label2">{lv.kunden_ids.length} Kunde(n) zugewiesen</p>
        )
      )}

      <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-fliess font-semibold text-label2">Positionen</h2>
        {kannVerwalten && (
          <button
            onClick={() => setNeuePosition(true)}
            className="btn-touch flex items-center gap-1.5 btn-ap-primary px-3 py-2 text-sekundaer font-semibold"
          >
            <Plus size={14} strokeWidth={1.5} />
            Neue Position
          </button>
        )}
      </div>

      {positionenLaden ? (
        <DetailSkeleton />
      ) : !positionen || positionen.length === 0 ? (
        <EmptyState icon={ClipboardList} text="Noch keine Positionen in diesem Leistungsverzeichnis." />
      ) : (
        <div className="space-y-2">
          {positionen.map((p) => (
            <LvHauptpunktZeile key={p.id} leistungsverzeichnisId={id!} position={p} layout={layout} />
          ))}
        </div>
      )}

      </div>
      </div>

      {neuePosition && (
        <SeitenPanel title="Neue Position" onClose={() => setNeuePosition(false)}>
          <LvPositionFelder leistungsverzeichnisId={id!} position={null} onFertig={() => setNeuePosition(false)} />
        </SeitenPanel>
      )}
    </div>
  );
}
