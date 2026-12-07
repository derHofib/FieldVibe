import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlignLeft, ChevronRight, ClipboardList, Copy, FileText, Plus, SearchX, Settings2, Users, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { kundenApi, leistungsverzeichnisseApi, mandantEinstellungenApi } from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { EmptyState } from "../../components/EmptyState";
import { NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { SearchableSelect } from "../../components/SearchableSelect";
import { useAuth } from "../../context/AuthContext";
import { SeitenKopf, TabellenRahmen } from "../../office/OfficeUi";
import type { Leistungsverzeichnis } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { SkeletonList } from "../../components/Skeleton";
import { FeldKachel } from "../../components/feld/FeldListe";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";

/** Mehrfachauswahl von Kunden -- SearchableSelect kennt nur Einzelauswahl,
 * deshalb hier: gewaehlte Kunden als entfernbare Chips, darunter dieselbe
 * SearchableSelect zum Hinzufuegen eines weiteren. Leer = gilt fuer alle
 * Kunden. Auch von LeistungsverzeichnisDetailPage.tsx verwendet. */
export function KundenZuweisung({
  kundenIds,
  onChange,
  ohneTitel = false,
}: {
  kundenIds: string[];
  onChange: (ids: string[]) => void;
  /** Wenn der Titel schon in einer umgebenden Karte steht. */
  ohneTitel?: boolean;
}) {
  const { data: kunden } = useQuery({ queryKey: ["kunden-alle"], queryFn: () => kundenApi.list() });

  return (
    <div>
      {!ohneTitel && (
        <label className="mb-1.5 block text-meta font-bold text-label2">
          Kunden-Zuweisung
        </label>
      )}
      <p className="mb-1.5 text-sekundaer text-label2">Leer = gilt für alle Kunden</p>
      {kundenIds.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {kundenIds.map((id) => (
            <span
              key={id}
              className="flex items-center gap-1 rounded-full bg-fill py-0.5 pr-1 pl-2.5 text-meta font-medium text-label2"
            >
              {kunden?.find((k) => k.id === id)?.name ?? "…"}
              <button
                onClick={() => onChange(kundenIds.filter((x) => x !== id))}
                className="rounded-full p-0.5 hover:bg-fill2"
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            </span>
          ))}
        </div>
      )}
      <SearchableSelect
        value=""
        onChange={(id) => {
          if (!kundenIds.includes(id)) onChange([...kundenIds, id]);
        }}
        placeholder="Kunde hinzufügen…"
        options={(kunden ?? [])
          .filter((k) => !kundenIds.includes(k.id))
          .map((k) => ({ value: k.id, label: k.name }))}
      />
    </div>
  );
}

function LvFormular({ onClose }: { onClose: () => void }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [beschreibung, setBeschreibung] = useState("");
  const [kundenIds, setKundenIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const erstellen = useMutation({
    mutationFn: () =>
      leistungsverzeichnisseApi.create({ name, beschreibung: beschreibung || undefined, kunden_ids: kundenIds }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnisse"] });
      onClose();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "Leistungsverzeichnis konnte nicht angelegt werden"),
  });

  return (
    <AnlegenPanel offen titel="Neues Leistungsverzeichnis" onClose={onClose}>
      <div className="space-y-4 p-4">
        <div>
          <label htmlFor={`${uid}-0`} className="mb-1.5 block text-meta font-bold text-label2">
            Name
          </label>
          <input id={`${uid}-0`}
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="z. B. Wartungsvertraege, Standardleistungen"
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>
        <div>
          <label htmlFor={`${uid}-1`} className="mb-1.5 block text-meta font-bold text-label2">
            Beschreibung
          </label>
          <textarea id={`${uid}-1`}
            value={beschreibung}
            onChange={(e) => setBeschreibung(e.target.value)}
            rows={2}
            className="w-full resize-none border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
        </div>
        <KundenZuweisung kundenIds={kundenIds} onChange={setKundenIds} />
        {error && <p className="text-fliess text-st-fehlt">{error}</p>}
        <button
          onClick={() => erstellen.mutate()}
          disabled={!name.trim() || erstellen.isPending}
          className="btn-touch btn-ap-primary w-full px-4 py-2 text-sekundaer disabled:opacity-50"
        >
          Anlegen
        </button>
      </div>
    </AnlegenPanel>
  );
}

function useLvKundenBadge(lv: Leistungsverzeichnis): string {
  const { data: kunden } = useQuery({
    queryKey: ["kunden-alle"],
    queryFn: () => kundenApi.list(),
    enabled: lv.kunden_ids.length > 0,
  });
  return lv.kunden_ids.length === 0
    ? "Alle Kunden"
    : lv.kunden_ids.length === 1
      ? (kunden?.find((k) => k.id === lv.kunden_ids[0])?.name ?? "1 Kunde")
      : `${lv.kunden_ids.length} Kunden`;
}

function useLvDuplizieren(lv: Leistungsverzeichnis) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => leistungsverzeichnisseApi.duplizieren(lv.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["leistungsverzeichnisse"] }),
  });
}

function LvTabellenZeile({ lv, kannVerwalten }: { lv: Leistungsverzeichnis; kannVerwalten: boolean }) {
  const navigate = useNavigate();
  const kundenBadge = useLvKundenBadge(lv);
  const duplizieren = useLvDuplizieren(lv);

  return (
    <tr
      onClick={() => navigate(`/leistungsverzeichnis/${lv.id}`)}
      className="cursor-pointer border-b border-sep last:border-b-0 hover:bg-fill"
    >
      <td className="px-3 py-2 font-semibold text-label">{lv.name}</td>
      <td className="max-w-md truncate px-3 py-2 text-label2">{lv.beschreibung ?? "–"}</td>
      <td
        className={`px-3 py-2 ${
          lv.kunden_ids.length === 0 ? "text-label2" : "font-medium text-tint-text"
        }`}
      >
        {kundenBadge}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center justify-end gap-1">
          {kannVerwalten && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                duplizieren.mutate();
              }}
              disabled={duplizieren.isPending}
              title="Duplizieren"
              className="btn-touch flex h-8 w-8 items-center justify-center rounded-md text-label2 hover:bg-fill disabled:opacity-50"
            >
              <Copy size={15} strokeWidth={2} />
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/leistungsverzeichnis/${lv.id}`);
            }}
            title="Öffnen"
            className="btn-touch flex h-8 w-8 items-center justify-center rounded-md text-label2 hover:bg-fill"
          >
            <ChevronRight size={16} strokeWidth={2} />
          </button>
        </div>
      </td>
    </tr>
  );
}

function LvZeile({ lv, kannVerwalten }: { lv: Leistungsverzeichnis; kannVerwalten: boolean }) {
  const navigate = useNavigate();
  const kundenBadge = useLvKundenBadge(lv);
  const duplizieren = useLvDuplizieren(lv);

  return (
    <div className="card-ap card-feld flex items-center gap-3 p-3">
      <FeldKachel icon={ClipboardList} />
      <button onClick={() => navigate(`/leistungsverzeichnis/${lv.id}`)} className="min-w-0 flex-1 text-left">
        <p className="truncate text-[16px] font-semibold tracking-[-0.01em] text-label">{lv.name}</p>
        <p className="truncate text-[13.5px] text-label3">
          {lv.beschreibung && <span>{lv.beschreibung} · </span>}
          <span>{kundenBadge}</span>
        </p>
      </button>
      {kannVerwalten && (
        <button
          onClick={() => duplizieren.mutate()}
          disabled={duplizieren.isPending}
          title="Duplizieren"
          aria-label="Duplizieren"
          className="btn-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-label2 hover:bg-fill disabled:opacity-50"
        >
          <Copy size={16} strokeWidth={1.75} />
        </button>
      )}
      <button
        onClick={() => navigate(`/leistungsverzeichnis/${lv.id}`)}
        aria-label="Öffnen"
        className="btn-touch flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-label3"
      >
        <ChevronRight size={18} strokeWidth={1.75} />
      </button>
    </div>
  );
}

function StandardKalkulation({ layout }: { layout: "kompakt" | "dicht" }) {
  const uid = useId();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const { data: einstellungen } = useQuery({
    queryKey: ["mandant-einstellungen"],
    queryFn: mandantEinstellungenApi.get,
    // Backend: /api/mandant-einstellungen nur mandant_admin.
    enabled: currentUser?.role === "mandant_admin",
  });
  // ?kalkulation=1: Einsprung aus dem Projektbudget ("Kostensatz ändern") mit aufgeklapptem Abschnitt.
  const [suchParameter] = useSearchParams();
  const [offen, setOffen] = useState(suchParameter.get("kalkulation") === "1");
  const [gemeinkosten, setGemeinkosten] = useState(einstellungen?.standard_lohn_gemeinkosten_prozent ?? "0");
  const [gewinnWagnis, setGewinnWagnis] = useState(einstellungen?.standard_gewinn_wagnis_prozent ?? "0");
  const [kostensatz, setKostensatz] = useState(einstellungen?.kostensatz_stunde ?? "");

  const speichern = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: () =>
      mandantEinstellungenApi.update({
        standard_lohn_gemeinkosten_prozent: gemeinkosten,
        standard_gewinn_wagnis_prozent: gewinnWagnis,
        kostensatz_stunde: kostensatz.trim() === "" ? null : kostensatz.trim(),
      }),
    onSuccess: (daten) => {
      queryClient.setQueryData(["mandant-einstellungen"], daten);
      setOffen(false);
    },
  });

  if (!einstellungen) return null;

  return (
    <div className={layout === "dicht" ? "card-ap" : "card-ap card-feld"}>
      <button
        onClick={() => {
          setGemeinkosten(einstellungen.standard_lohn_gemeinkosten_prozent);
          setGewinnWagnis(einstellungen.standard_gewinn_wagnis_prozent);
          setKostensatz(einstellungen.kostensatz_stunde ?? "");
          setOffen((v) => !v);
        }}
        className={`btn-touch flex w-full items-center gap-2 px-3 py-2.5 text-left ${layout === "dicht" ? "" : "flex-wrap"}`}
      >
        <Settings2 size={15} strokeWidth={2} className="shrink-0 text-label2" />
        <span className="flex-1 text-sekundaer font-semibold text-label">
          Standard-Kalkulation für neue Positionen
        </span>
        <span className={layout === "dicht" ? "text-meta text-label2" : "basis-full pl-[23px] text-meta text-label3"}>
          Gemeinkosten {einstellungen.standard_lohn_gemeinkosten_prozent}% · Gewinn/Wagnis{" "}
          {einstellungen.standard_gewinn_wagnis_prozent}%
        </span>
      </button>
      {offen && (
        <div className="space-y-3 border-t border-sep px-3 py-3">
          <p className="text-sekundaer text-label2">
            Vorbelegung für neu angelegte Positionen im Modus "Berechnet". Gilt nicht rückwirkend für bereits
            angelegte Positionen. Der Kostensatz je Stunde dient nur der internen Lohnkostenrechnung im Projektbudget.
          </p>
          <div className={layout === "dicht" ? "flex flex-wrap items-end gap-3" : "grid grid-cols-2 gap-2"}>
            <div className={layout === "dicht" ? "w-48" : undefined}>
              <label htmlFor={`${uid}-0`} className="mb-1 block text-meta font-medium text-label2">
                Lohn-Gemeinkosten (%)
              </label>
              <input id={`${uid}-0`}
                type="number"
                step="0.1"
                value={gemeinkosten}
                onChange={(e) => setGemeinkosten(e.target.value)}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div className={layout === "dicht" ? "w-48" : undefined}>
              <label htmlFor={`${uid}-1`} className="mb-1 block text-meta font-medium text-label2">Gewinn/Wagnis (%)</label>
              <input id={`${uid}-1`}
                type="number"
                step="0.1"
                value={gewinnWagnis}
                onChange={(e) => setGewinnWagnis(e.target.value)}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div className={layout === "dicht" ? "w-64" : "col-span-2"}>
              <label htmlFor={`${uid}-2`} className="mb-1 block text-meta font-medium text-label2">
                Kostensatz je Stunde (intern, für Projektbudget)
              </label>
              <input id={`${uid}-2`}
                type="number"
                step="0.01"
                min="0"
                value={kostensatz}
                onChange={(e) => setKostensatz(e.target.value)}
                placeholder="z. B. 55,00"
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
          </div>
          <button
            onClick={() => speichern.mutate()}
            disabled={speichern.isPending}
            className="btn-touch btn-ap-primary px-4 py-1.5 text-sekundaer"
          >
            Speichern
          </button>
        </div>
      )}
    </div>
  );
}

/** Uebersichtsseite: Liste aller Leistungsverzeichnisse eines Mandanten.
 * Ein LV buendelt Positionen/Unterpunkte (siehe
 * LeistungsverzeichnisDetailPage.tsx) und traegt selbst die
 * Kunden-Zuweisung -- eine Position kennt ihren Kunden nur noch indirekt
 * ueber ihr LV (siehe app/models/leistungsverzeichnis.py). */
export function LeistungsverzeichnisPage({ layout = "kompakt" }: { layout?: "kompakt" | "dicht" } = {}) {
  const { hatRecht } = useAuth();
  const kannVerwalten = hatRecht("kunden", "bearbeiten");
  const [neuesLv, setNeuesLv] = useState(false);

  const { data: kunden } = useQuery({
    queryKey: ["kunden-alle"],
    queryFn: () => kundenApi.list(),
    enabled: hatRecht("kunden", "sehen"),
  });
  const felder = useMemo<FilterFeld<Leistungsverzeichnis>[]>(
    () => [
      { key: "name", label: "Name", typ: "text", icon: FileText, wert: (lv) => lv.name },
      { key: "beschreibung", label: "Beschreibung", typ: "text", icon: AlignLeft, wert: (lv) => lv.beschreibung },
      ...(kunden
        ? [
            {
              key: "kunde",
              label: "Kunden-Zuweisung",
              typ: "verknuepfung" as const,
              icon: Users,
              wert: (lv: Leistungsverzeichnis) => lv.kunden_ids,
              optionen: kunden.map((k) => ({ wert: k.id, label: k.name })),
            },
          ]
        : []),
    ],
    [kunden],
  );
  const zustand = useFilterZustand({ felder });

  const { data: lvs, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["leistungsverzeichnisse"],
    queryFn: () => leistungsverzeichnisseApi.list(),
  });

  const neuKnopf = kannVerwalten && (
    <button
      onClick={() => setNeuesLv(true)}
      className={`${layout === "dicht" ? "btn-ap-primary px-3 py-1.5 text-sekundaer font-semibold" : NEU_BUTTON_KLASSE} flex items-center gap-1.5`}
    >
      <Plus size={14} strokeWidth={2.5} />
      Neues Leistungsverzeichnis
    </button>
  );

  const sichtbar = sucheAnwenden(
    filterAnwenden(lvs ?? [], zustand.bedingungen, felder),
    zustand.sucheVerzoegert,
    (lv) => `${lv.name} ${lv.beschreibung ?? ""}`,
  );
  const wirkt = (key: string) => zustand.bedingungen.some((b) => b.feld === key);

  return (
    <div className="space-y-4">
      {layout === "dicht" ? (
        <SeitenKopf titel="Leistungsverzeichnisse" anzahl={lvs ? sichtbar.length : undefined}>
          {neuKnopf}
        </SeitenKopf>
      ) : (
        <FeldSeitenkopf
          titel="Leistungsverzeichnisse"
          aktionen={kannVerwalten ? <RundKnopf icon={Plus} label="Neues Leistungsverzeichnis" onClick={() => setNeuesLv(true)} primaer /> : undefined}
        />
      )}

      {kannVerwalten && <StandardKalkulation layout={layout} />}

      {(lvs ?? []).length > 0 && (
        <FilterLeiste
          felder={felder}
          zustand={zustand}
          suchPlatzhalter="Leistungsverzeichnis suchen…"
          variante={layout === "dicht" ? "office" : undefined}
        />
      )}

      {isLoading ? (
        <SkeletonList count={4} />
      ) : ladeFehler && !lvs ? (
        <FehlerZustand fehler={ladeFehler} was="Das Leistungsverzeichnis" onErneut={() => void neuLaden()} />
      ) : !lvs || lvs.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          text="Noch keine Leistungsverzeichnisse angelegt. Ein Leistungsverzeichnis bündelt Positionen und Kunden-Zuweisung."
          action={
            kannVerwalten ? (
              <button type="button" onClick={() => setNeuesLv(true)} className="btn-touch btn-ap px-4">
                + Neues Leistungsverzeichnis
              </button>
            ) : undefined
          }
        />
      ) : sichtbar.length === 0 ? (
        <EmptyState
          icon={SearchX}
          text={
            zustand.bedingungen.length > 0 || !zustand.sucheVerzoegert
              ? "Keine Treffer für diese Filter"
              : `Nichts gefunden für „${zustand.sucheVerzoegert}"`
          }
          action={
            <button type="button" onClick={zustand.zuruecksetzen} className="btn-touch btn-ap px-4">
              Filter zurücksetzen
            </button>
          }
        />
      ) : layout === "dicht" ? (
        <TabellenRahmen>
          <table className="w-full border-collapse text-fliess">
            <thead>
              <tr className="border-b border-sepstrong">
                {(
                  [
                    ["name", "Name"],
                    ["beschreibung", "Beschreibung"],
                    ["kunde", "Kunden-Zuweisung"],
                  ] as const
                ).map(([key, k]) => (
                  <th
                    key={k}
                    className={`px-3 py-2 text-left text-meta font-medium ${wirkt(key) ? "text-tint-text" : "text-label2"}`}
                  >
                    {k}
                  </th>
                ))}
                <th className="px-3 py-2 text-right text-meta font-medium text-label2">
                  Aktionen
                </th>
              </tr>
            </thead>
            <tbody>
              {sichtbar.map((lv) => (
                <LvTabellenZeile key={lv.id} lv={lv} kannVerwalten={kannVerwalten} />
              ))}
            </tbody>
          </table>
        </TabellenRahmen>
      ) : (
        <div className="space-y-2">
          {sichtbar.map((lv) => (
            <LvZeile key={lv.id} lv={lv} kannVerwalten={kannVerwalten} />
          ))}
        </div>
      )}

      {neuesLv && <LvFormular onClose={() => setNeuesLv(false)} />}
    </div>
  );
}
