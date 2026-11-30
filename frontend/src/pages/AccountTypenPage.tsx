import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, LayoutTemplate, Plus, Trash2, UserCog } from "lucide-react";
import { Link } from "react-router-dom";

import { accountTypenApi, organigrammApi, rechteApi } from "../api/endpoints";
import { ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { aktionLabel, verstaendlicherFehler } from "../office/organigramm/darstellung";
import { aktionsSpalten, bereichKennt } from "../office/organigramm/rechteMatrix";
import type { AccountTyp } from "../types";
import type { RechteRegistry } from "../types/organigramm";
import { AccountTypVorlageSheet } from "./AccountTypVorlageSheet";
import { AktionsMenue } from "../components/AktionsMenue";
import { AnlegenPanel } from "../components/AnlegenPanel";
import { EmptyState } from "../components/EmptyState";
import { useBestaetigung } from "../components/ConfirmDialog";
import { FehlerZustand } from "../components/FehlerZustand";
import { SkeletonList } from "../components/Skeleton";
import { NEU_BUTTON_KLASSE } from "../components/FormularFeld";
import { istOfficeHost } from "../office/hostname";
import { SeitenKopf } from "../office/OfficeUi";

// Hinweise zu Aktionen, die nicht selbsterklaerend sind (Spaltenkopf-Tooltip).
const AKTION_HINWEIS: Record<string, string> = {
  zeitplan_sehen: "Lesender Zugriff auf Projekt-Zeitpläne, auch ohne „Projekte: Sehen“.",
  zeitplan_beantragen: "Verschiebungen, Dauer-Änderungen und Probleme melden; das Büro entscheidet.",
  rechte_verwalten: "Rechte und Account-Typen vergeben (Eskalationsschutz: nur, was man selbst hat).",
  freigeben: "Freigabe-Schritte ausführen (z. B. Angebote, Zeitplan-Anträge).",
  exportieren: "Daten exportieren.",
  eigenstaendig_setzen: "Vorgang unabhängig vom Auftrag führen (Verknüpfung lösen und eigenständig setzen).",
};

function RechteMatrixEditor({ accountTypId, registry }: { accountTypId: string; registry: RechteRegistry }) {
  const queryClient = useQueryClient();
  const [fehler, setFehler] = useState<string | null>(null);
  const { data: rechte, isLoading, error: rechteFehler, refetch: rechteNeu } = useQuery({
    queryKey: ["account-typ-rechte", accountTypId],
    queryFn: () => accountTypenApi.getRechte(accountTypId),
  });

  const setMutation = useMutation({
    mutationFn: ({ bereich, aktion, erlaubt }: { bereich: string; aktion: string; erlaubt: boolean }) =>
      accountTypenApi.setRecht(accountTypId, bereich, aktion, erlaubt),
    onSuccess: (data) => {
      setFehler(null);
      queryClient.setQueryData(["account-typ-rechte", accountTypId], data);
      queryClient.invalidateQueries({ queryKey: ["org-positionen"] });
      queryClient.invalidateQueries({ queryKey: ["org-position"] });
    },
    onError: (err) => setFehler(verstaendlicherFehler(err, "Recht konnte nicht gespeichert werden")),
  });

  const spalten = useMemo(() => aktionsSpalten(registry), [registry]);

  function istErlaubt(bereich: string, aktion: string): boolean {
    return rechte?.find((e) => e.bereich === bereich && e.aktion === aktion)?.erlaubt ?? false;
  }

  if (isLoading) return <SkeletonList count={4} />;
  if (rechteFehler && !rechte) return <FehlerZustand fehler={rechteFehler} was="Die Rechte" onErneut={() => void rechteNeu()} />;

  return (
    <div className="border-t border-sep">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-fliess">
          <caption className="sr-only">Rechte-Matrix des Account-Typs je Bereich und Aktion</caption>
          <thead className="text-meta text-label3">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">
                Bereich
              </th>
              {spalten.map((aktion) => (
                <th key={aktion} scope="col" title={AKTION_HINWEIS[aktion]} className="px-2 py-2 text-center font-medium">
                  {aktionLabel(aktion)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-sep">
            {registry.bereiche.map((bereich) => (
              <tr key={bereich.key}>
                <th scope="row" className="px-4 py-2.5 text-left font-medium text-label">
                  {bereich.label}
                </th>
                {spalten.map((aktion) => (
                  <td key={aktion} className="px-2 py-2 text-center">
                    {bereichKennt(registry, bereich.key, aktion) ? (
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-tint"
                        aria-label={`${bereich.label}: ${aktionLabel(aktion)}`}
                        checked={istErlaubt(bereich.key, aktion)}
                        disabled={setMutation.isPending}
                        onChange={(e) => setMutation.mutate({ bereich: bereich.key, aktion, erlaubt: e.target.checked })}
                      />
                    ) : (
                      <span className="text-label3" aria-label="Nicht verfügbar">
                        –
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {fehler && (
        <p role="alert" className="border-t border-sep px-4 py-2 text-fliess text-st-fehlt">
          {fehler}
        </p>
      )}
      <p className="border-t border-sep px-4 py-3 text-sekundaer text-label2">
        Die Reichweite (Scope) neuer Rechte setzt das Backend automatisch: „Eigene“ bei „Sieht nur zugewiesene Kunden“ (sofern der Bereich das kennt),
        sonst „Mandant“. Feinere Reichweiten je Position vergeben Sie im Organigramm (Reiter „Rechte“).
      </p>
    </div>
  );
}

function FlagZeile({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 border-t border-sep px-4 py-3 text-fliess text-label">
      <input type="checkbox" className="h-4 w-4 accent-tint" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

export function AccountTypenPage() {
  const bestaetigen = useBestaetigung();
  const queryClient = useQueryClient();
  const { hatRecht } = useAuth();
  const { data: typen, isLoading, error: typenFehler, refetch: typenNeu } = useQuery({
    queryKey: ["account-typen"],
    queryFn: accountTypenApi.list,
  });
  const { data: registry } = useQuery({ queryKey: ["rechte-registry"], queryFn: rechteApi.registry, staleTime: 5 * 60 * 1000 });
  // Verwendung: wie viele Positionen im Organigramm den Typ als Vorlage nutzen (nur mit Organigramm-Recht abrufbar).
  const { data: positionen } = useQuery({
    queryKey: ["org-positionen"],
    queryFn: () => organigrammApi.positionen(),
    enabled: hatRecht("organigramm", "sehen"),
  });
  const positionenJeTyp = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of positionen ?? []) if (p.account_typ) m.set(p.account_typ.id, (m.get(p.account_typ.id) ?? 0) + 1);
    return m;
  }, [positionen]);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [zeigeVorlage, setZeigeVorlage] = useState(false);
  const [zeigeNeu, setZeigeNeu] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const [nurZugewieseneKunden, setNurZugewieseneKunden] = useState(false);
  const [darfSelbstUebernehmen, setDarfSelbstUebernehmen] = useState(false);
  const [darfZeitenBuchen, setDarfZeitenBuchen] = useState(false);
  const [darfAbwesenheiten, setDarfAbwesenheiten] = useState(false);

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: accountTypenApi.create,
    onSuccess: (typ: AccountTyp) => {
      queryClient.invalidateQueries({ queryKey: ["account-typen"] });
      queryClient.invalidateQueries({ queryKey: ["org-positionen"] });
      setName("");
      setIcon("");
      setNurZugewieseneKunden(false);
      setDarfSelbstUebernehmen(false);
      setDarfZeitenBuchen(false);
      setDarfAbwesenheiten(false);
      setExpandedId(typ.id);
      setZeigeNeu(false);
    },
    onError: (err) => setFormError(err instanceof ApiError ? verstaendlicherFehler(err) : "Fehler"),
  });

  const [updateError, setUpdateError] = useState<string | null>(null);
  const updateMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      nur_zugewiesene_kunden?: boolean;
      darf_vorgaenge_selbst_uebernehmen?: boolean;
      darf_zeiten_buchen?: boolean;
      darf_abwesenheiten_verwalten?: boolean;
    }) => accountTypenApi.update(id, body),
    onSuccess: () => {
      setUpdateError(null);
      queryClient.invalidateQueries({ queryKey: ["account-typen"] });
      queryClient.invalidateQueries({ queryKey: ["account-typ-rechte"] });
    },
    onError: (err) => setUpdateError(verstaendlicherFehler(err, "Änderung fehlgeschlagen")),
  });

  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: accountTypenApi.remove,
    onSuccess: () => {
      setDeleteError(null);
      queryClient.invalidateQueries({ queryKey: ["account-typen"] });
      queryClient.invalidateQueries({ queryKey: ["org-positionen"] });
    },
    onError: (err) => setDeleteError(verstaendlicherFehler(err, "Löschen fehlgeschlagen")),
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    createMutation.mutate({
      name,
      icon: icon.trim() || null,
      nur_zugewiesene_kunden: nurZugewieseneKunden,
      darf_vorgaenge_selbst_uebernehmen: darfSelbstUebernehmen,
      darf_zeiten_buchen: darfZeitenBuchen,
      darf_abwesenheiten_verwalten: darfAbwesenheiten,
    });
  }

  return (
    <div className="space-y-6">
      {istOfficeHost() ? (
        <SeitenKopf titel="Account-Typen & Rechte">
          <button type="button" className="btn-ap flex items-center gap-1.5" onClick={() => setZeigeVorlage(true)}>
            <LayoutTemplate size={14} strokeWidth={2} aria-hidden="true" />
            Aus Vorlage
          </button>
          <button type="button" className="btn-ap-primary flex items-center gap-1.5" onClick={() => setZeigeNeu(true)}>
            <Plus size={14} strokeWidth={2.5} aria-hidden="true" />
            Neuer Account-Typ
          </button>
        </SeitenKopf>
      ) : (
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <Link to="/einstellungen" className="text-fliess font-medium text-tint-text hover:underline">
            ← Zurück zu Einstellungen
          </Link>
          <h1 className="mt-2 text-titel-desktop font-bold text-label">Account-Typen & Rechte</h1>
          <p className="mt-1 text-sekundaer text-label2">
            Ein Account-Typ ist die Rechte-Vorlage für Positionen im Organigramm: Er legt je Bereich fest, was sehen, erstellen, bearbeiten, löschen,
            exportieren oder freigeben darf. Einzelne Positionen und Nutzer können davon abweichen. Mandanten-Administratoren sind von dieser Matrix nicht betroffen
            und haben immer vollen Zugriff.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={NEU_BUTTON_KLASSE} onClick={() => setZeigeNeu(true)}>
            + Neuer Account-Typ
          </button>
          <button type="button" className="btn-touch btn-ap px-4 py-2 text-sekundaer font-medium" onClick={() => setZeigeVorlage(true)}>
            <LayoutTemplate size={14} strokeWidth={2} aria-hidden="true" />
            Aus Vorlage
          </button>
        </div>
      </div>
      )}

      {istOfficeHost() && (
        <p className="-mt-3 max-w-3xl text-sekundaer text-label2">
          Ein Account-Typ ist die Rechte-Vorlage für Positionen im Organigramm. Einzelne Positionen und Nutzer können davon abweichen;
          Mandanten-Administratoren haben immer vollen Zugriff.
        </p>
      )}

      <AnlegenPanel offen={zeigeNeu} titel="Neuer Account-Typ" onClose={() => setZeigeNeu(false)}>
        <form onSubmit={handleCreate} className="space-y-3 p-4">
          <div>
            <label htmlFor="at-name" className="mb-1 block text-fliess font-medium text-label">
              Name <span aria-hidden="true" className="text-st-fehlt">*</span>
            </label>
            <input id="at-name" required autoFocus placeholder="z.B. Techniker" value={name} onChange={(e) => setName(e.target.value)} className="field-ap" />
          </div>
          <div>
            <label htmlFor="at-icon" className="mb-1 block text-fliess font-medium text-label">
              Icon (optional)
            </label>
            <input id="at-icon" placeholder="🔧" value={icon} onChange={(e) => setIcon(e.target.value)} className="field-ap" />
          </div>
          <label className="flex items-center gap-2 text-fliess text-label">
            <input type="checkbox" className="h-4 w-4 accent-tint" checked={nurZugewieseneKunden} onChange={(e) => setNurZugewieseneKunden(e.target.checked)} />
            Sieht nur zugewiesene Kunden
          </label>
          <label className="flex items-center gap-2 text-fliess text-label">
            <input type="checkbox" className="h-4 w-4 accent-tint" checked={darfSelbstUebernehmen} onChange={(e) => setDarfSelbstUebernehmen(e.target.checked)} />
            Darf Vorgänge selbst übernehmen
          </label>
          <label className="flex items-center gap-2 text-fliess text-label">
            <input type="checkbox" className="h-4 w-4 accent-tint" checked={darfZeitenBuchen} onChange={(e) => setDarfZeitenBuchen(e.target.checked)} />
            Darf Zeiten buchen
          </label>
          <label className="flex items-center gap-2 text-fliess text-label">
            <input type="checkbox" className="h-4 w-4 accent-tint" checked={darfAbwesenheiten} onChange={(e) => setDarfAbwesenheiten(e.target.checked)} />
            Abwesenheiten verwalten
          </label>
          <button type="submit" disabled={createMutation.isPending} className="btn-touch btn-ap-primary w-full">
            Anlegen
          </button>
        </form>
        {formError && (
          <p role="alert" className="mx-4 mb-4 text-fliess text-st-fehlt">
            {formError}
          </p>
        )}
      </AnlegenPanel>

      <section className="space-y-3">
        {deleteError && (
          <p role="alert" className="text-fliess text-st-fehlt">
            {deleteError}
          </p>
        )}
        {updateError && (
          <p role="alert" className="text-fliess text-st-fehlt">
            {updateError}
          </p>
        )}
        {isLoading ? (
          <SkeletonList count={4} />
        ) : typenFehler && !typen ? (
          <FehlerZustand fehler={typenFehler} was="Die Account-Typen" onErneut={() => void typenNeu()} />
        ) : typen && typen.length > 0 ? (
          typen.map((typ) => {
            const offen = expandedId === typ.id;
            const anzahlPositionen = positionenJeTyp.get(typ.id) ?? 0;
            return (
              <div key={typ.id} className="card-ap">
                <div className="flex items-center gap-3 p-4">
                  <button
                    type="button"
                    onClick={() => setExpandedId(offen ? null : typ.id)}
                    aria-expanded={offen}
                    aria-controls={`typ-${typ.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    {typ.icon ? (
                      <span className="text-titel-mobil" aria-hidden="true">
                        {typ.icon}
                      </span>
                    ) : (
                      <UserCog size={20} strokeWidth={1.75} className="shrink-0 text-label2" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-label">{typ.name}</span>
                      <span className="block text-sekundaer text-label2">
                        {typ.anzahl_nutzer} Nutzer
                        {positionen && ` · von ${anzahlPositionen} ${anzahlPositionen === 1 ? "Position" : "Positionen"} genutzt`}
                        {typ.nur_zugewiesene_kunden && " · nur zugewiesene Kunden"}
                        {typ.darf_vorgaenge_selbst_uebernehmen && " · darf Vorgänge selbst übernehmen"}
                        {typ.darf_zeiten_buchen && " · darf Zeiten buchen"}
                        {typ.darf_abwesenheiten_verwalten && " · verwaltet Abwesenheiten"}
                      </span>
                    </span>
                    {offen ? <ChevronUp size={16} className="shrink-0 text-label2" aria-hidden="true" /> : <ChevronDown size={16} className="shrink-0 text-label2" aria-hidden="true" />}
                  </button>
                  <AktionsMenue
                    label={`Aktionen für ${typ.name}`}
                    eintraege={[
                      {
                        label: typ.anzahl_nutzer > 0 ? "Löschen (noch Nutzer zugeordnet)" : "Löschen",
                        icon: Trash2,
                        destruktiv: true,
                        disabled: typ.anzahl_nutzer > 0,
                        onClick: async () => {
                          if (await bestaetigen({ titel: `Account-Typ "${typ.name}" löschen?`, text: `Das kann nicht rückgängig gemacht werden.`, bestaetigenLabel: "Löschen" })) {
                            setDeleteError(null);
                            deleteMutation.mutate(typ.id);
                          }
                        },
                      },
                    ]}
                  />
                </div>
                {offen && (
                  <div id={`typ-${typ.id}`}>
                    <FlagZeile
                      checked={typ.nur_zugewiesene_kunden}
                      onChange={(v) => updateMutation.mutate({ id: typ.id, nur_zugewiesene_kunden: v })}
                    >
                      Sieht nur zugewiesene Kunden (Reichweite „Eigene“ statt „Mandant“)
                    </FlagZeile>
                    <FlagZeile
                      checked={typ.darf_vorgaenge_selbst_uebernehmen}
                      onChange={(v) => updateMutation.mutate({ id: typ.id, darf_vorgaenge_selbst_uebernehmen: v })}
                    >
                      Darf Vorgänge selbst übernehmen ("Vorgang übernehmen"-Button)
                    </FlagZeile>
                    <FlagZeile checked={typ.darf_zeiten_buchen} onChange={(v) => updateMutation.mutate({ id: typ.id, darf_zeiten_buchen: v })}>
                      Darf Zeiten buchen (Vormerken/Buchen im Zeit-Tab, unabhängig von Rolle/Gerät)
                    </FlagZeile>
                    <FlagZeile
                      checked={typ.darf_abwesenheiten_verwalten}
                      onChange={(v) => updateMutation.mutate({ id: typ.id, darf_abwesenheiten_verwalten: v })}
                    >
                      Abwesenheiten verwalten (Soll-Zeit, Feiertage und Bundesland pflegen, Saldo anderer einsehen)
                    </FlagZeile>
                    {registry ? <RechteMatrixEditor accountTypId={typ.id} registry={registry} /> : <p className="border-t border-sep p-4 text-sekundaer text-label2">Rechte-Registry lädt…</p>}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState
            icon={UserCog}
            text="Noch keine Account-Typen angelegt. Ein Account-Typ bündelt Rechte, die du Positionen und Nutzern zuweist."
            action={
              <button type="button" className={NEU_BUTTON_KLASSE} onClick={() => setZeigeNeu(true)}>
                + Neuer Account-Typ
              </button>
            }
          />
        )}
      </section>

      {zeigeVorlage && (
        <AccountTypVorlageSheet
          registry={registry}
          onClose={() => setZeigeVorlage(false)}
          onAngelegt={(typ) => {
            setZeigeVorlage(false);
            setExpandedId(typ.id);
          }}
        />
      )}
    </div>
  );
}
