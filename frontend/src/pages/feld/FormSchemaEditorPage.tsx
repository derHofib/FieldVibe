// Editor fuer ein Formular-Modul-v2-Schema: Felder/Gruppen, Views, Regeln
// und Leistungstyp-Zuordnungen verwalten. Der Felder-Tab ist ein visueller
// WYSIWYG-Drag&Drop-Builder (siehe FormBuilderCanvas.tsx) -- Kategorien-
// Palette links, Formular-Vorschau in der Mitte, feste Eigenschaften-Spalte
// rechts. Positionierung je VIEW (Druck/PDF) passiert im Tab Visualisierung
// (VisualisierungTab.tsx) ueber "Layout aus Feldern" und Zahlenfelder in mm,
// nicht per Maus -- freies Ziehen ist ein eigenes Thema (Seiten-Layout fuer
// den Druck) und unabhaengig von der Feld-Reihenfolge im Canvas.
//
// Bewusst in drei Tabs aufgeteilt (Felder / Visualisierung / Zuordnungen)
// statt einer langen Seite mit allem untereinander -- das Anlegen eines
// Formulars soll sich auf jeweils EIN Thema konzentrieren koennen. Regeln
// sind dabei kein eigener Tab mehr, sondern haengen direkt am jeweiligen
// Feld/an der jeweiligen Gruppe (Button "Regeln" oeffnet ein SeitenPanel,
// vorbefuellt mit diesem Ziel) -- eine globale Regel-Liste ohne Bezug zum
// gerade bearbeiteten Feld war unuebersichtlich, sobald ein Schema mehr als
// eine Handvoll Regeln hatte.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { formModulApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { ClaudeMarke } from "../../components/formModul/ClaudeMarke";
import { FormBuilderCanvas } from "../../components/formModul/FormBuilderCanvas";
import { EinstellungenTab } from "../../components/formModul/EinstellungenTab";
import { VisualisierungTab } from "../../components/formModul/VisualisierungTab";
import { FieldValueInput, RuleConditionBuilder } from "../../components/formModul/RuleConditionBuilder";
import { FormulaBuilder } from "../../components/formModul/FormulaBuilder";
import { SeitenPanel } from "../../components/SeitenPanel";
import type { FormLogicEffekt, FormLogicRule, FormSchemaDetail, FormView, Leistungstyp } from "../../types";
import { StatusPille } from "../../components/apple/StatusPille";
import { FeldDetailKopf } from "../../components/feld/FeldDetailKopf";
import { AusgefuelltTab } from "../../office/formulare/AusgefuelltTab";
import { SeitenKopf } from "../../office/OfficeUi";
import { Reiter, reiterId } from "../../office/Reiter";
import { FORM_SCHEMA_STATUS_LABEL, FORM_SCHEMA_STATUS_TOKEN, FORM_VIEW_TYP_LABEL, LEISTUNGSTYP_LABEL } from "../../utils/formular";
import { describeCondition } from "../../utils/ruleConditionBuilder";
import { FehlerZustand } from "../../components/FehlerZustand";
import { DetailSkeleton } from "../../components/Skeleton";
import { Select } from "../../components/apple/Select";

const LEISTUNGSTYPEN = Object.keys(LEISTUNGSTYP_LABEL) as Leistungstyp[];

const sectionClass = "space-y-3 card-ap p-4";

const EFFEKT_LABEL: Record<FormLogicEffekt, string> = {
  show: "Anzeigen, wenn",
  hide: "Ausblenden, wenn",
  require: "Pflicht, wenn",
  readonly: "Schreibgeschützt, wenn",
  set_value: "Wert setzen, wenn",
};

interface RegelFormPayload {
  target_key: string;
  effect: FormLogicEffekt;
  condition: unknown;
  value?: unknown;
  view_id: string | null;
  reihenfolge: number;
}

/** Formular fuer eine einzelne Regel -- gemeinsam fuer "neue Regel
 * anlegen" und "bestehende Regel bearbeiten" (initial=null bzw. die zu
 * bearbeitende Regel), damit der visuelle Bedingungs-Baukasten
 * (RuleConditionBuilder) nur einmal gepflegt werden muss. festesZiel wird
 * aus dem Feld/der Gruppe uebernommen, ueber die dieses Formular geoeffnet
 * wurde -- kein Ziel-Dropdown mehr noetig, das Formular sitzt bereits im
 * Regeln-Panel genau dieses Ziels. */
function RegelForm({
  schema,
  views,
  initial,
  festesZiel,
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  schema: FormSchemaDetail;
  views: FormView[];
  initial: FormLogicRule | null;
  festesZiel: string;
  onSubmit: (payload: RegelFormPayload) => void;
  onCancel?: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const uid = useId();
  const [effect, setEffect] = useState<FormLogicEffekt>(initial?.effect ?? "show");
  const [condition, setCondition] = useState<unknown>(initial?.condition ?? true);
  const [value, setValue] = useState<unknown>(initial?.value ?? "");
  const [viewId, setViewId] = useState(initial?.view_id ?? "");
  // Formel-Werte sind immer Objekte ({var:...} oder {"+": [...]} etc.) --
  // ein "fester Wert" ist dagegen immer ein primitives Literal (String/
  // Zahl/Bool). Reicht als Heuristik, um beim Bearbeiten einer bestehenden
  // Regel den richtigen Reiter vorzuwaehlen.
  const [wertModus, setWertModus] = useState<"fest" | "formel">(() =>
    typeof initial?.value === "object" && initial.value !== null ? "formel" : "fest",
  );

  const zielFeld = schema.fields.find((f) => f.key === festesZiel);
  const istZielNumerisch = zielFeld?.feld_typ === "zahl" || zielFeld?.feld_typ === "betrag";

  return (
    <div className="space-y-2 border rounded-[var(--radius-ap-card)] border-sepstrong p-3">
      <Select value={effect} onChange={(e) => setEffect(e.target.value as FormLogicEffekt)}>
        {(Object.keys(EFFEKT_LABEL) as FormLogicEffekt[]).map((e) => (
          <option key={e} value={e}>
            {EFFEKT_LABEL[e]}
          </option>
        ))}
      </Select>

      <RuleConditionBuilder fields={schema.fields} condition={condition} onChange={setCondition} />

      {effect === "set_value" && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="block text-sekundaer font-medium text-label">Zu setzender Wert</label>
            {istZielNumerisch && (
              <div className="flex border rounded-[var(--radius-ap-md)] border-sep text-meta font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setWertModus("fest");
                    setValue("");
                  }}
                  className={`px-2 py-0.5 ${wertModus === "fest" ? "bg-tint-solid text-tint-on" : "text-label2 hover:bg-fill"}`}
                >
                  Fester Wert
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWertModus("formel");
                    setValue(null);
                  }}
                  className={`px-2 py-0.5 ${wertModus === "formel" ? "bg-tint-solid text-tint-on" : "text-label2 hover:bg-fill"}`}
                >
                  Formel
                </button>
              </div>
            )}
          </div>
          {wertModus === "formel" && istZielNumerisch ? (
            <FormulaBuilder fields={schema.fields} value={value} onChange={setValue} />
          ) : (
            <FieldValueInput feld={zielFeld} value={value} onChange={setValue} />
          )}
        </div>
      )}

      <div>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label">Gültig in</label>
        <Select id={`${uid}-0`} value={viewId ?? ""} onChange={(e) => setViewId(e.target.value)}>
          <option value="">Global (alle Views)</option>
          {views.map((v) => (
            <option key={v.id} value={v.id}>
              {FORM_VIEW_TYP_LABEL[v.type]}
            </option>
          ))}
        </Select>
      </div>

      {error && <p className="text-sekundaer text-st-fehlt ">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn-touch btn-ap px-3 py-1.5 text-sekundaer">
            Abbrechen
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            onSubmit({
              target_key: festesZiel,
              effect,
              condition,
              value: effect === "set_value" ? value : undefined,
              view_id: viewId || null,
              reihenfolge: initial?.reihenfolge ?? 0,
            })
          }
          disabled={submitting}
          className="btn-touch flex items-center gap-1.5 btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
        >
          <Plus size={15} /> {initial ? "Speichern" : "Regel hinzufügen"}
        </button>
      </div>
    </div>
  );
}

/** Inhalt des Regeln-SeitenPanels: alle Regeln, deren target_key auf das
 * geoeffnete Feld/die Gruppe zeigt -- Regeln anderer Ziele werden hier
 * bewusst nicht angezeigt, das Panel soll sich nur auf dieses eine Ziel
 * konzentrieren. */
function RegelnPanelInhalt({
  schema,
  views,
  targetKey,
  rules,
  createRuleMutation,
  updateRuleMutation,
  deleteRuleMutation,
  regelFehler,
  setRegelFehler,
}: {
  schema: FormSchemaDetail;
  views: FormView[];
  targetKey: string;
  rules: FormLogicRule[] | undefined;
  createRuleMutation: ReturnType<typeof useCreateRuleMutation>;
  updateRuleMutation: ReturnType<typeof useUpdateRuleMutation>;
  deleteRuleMutation: ReturnType<typeof useDeleteRuleMutation>;
  regelFehler: string | null;
  setRegelFehler: (msg: string | null) => void;
}) {
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const zielRegeln = (rules ?? []).filter((r) => r.target_key === targetKey);

  return (
    <div className="space-y-3">
      {zielRegeln.length === 0 && (
        <p className="text-sekundaer text-label2">Noch keine Regeln für dieses Ziel.</p>
      )}
      {zielRegeln.map((r) =>
        editingRuleId === r.id ? (
          <RegelForm
            key={r.id}
            schema={schema}
            views={views}
            initial={r}
            festesZiel={targetKey}
            submitting={updateRuleMutation.isPending}
            error={regelFehler}
            onCancel={() => {
              setEditingRuleId(null);
              setRegelFehler(null);
            }}
            onSubmit={(payload) =>
              updateRuleMutation.mutate(
                { ruleId: r.id, payload },
                { onSuccess: () => setEditingRuleId(null) },
              )
            }
          />
        ) : (
          <div key={r.id} className="flex items-center justify-between gap-2 border-b border-sep py-1.5 text-fliess">
            <span className="min-w-0 text-label">
              {EFFEKT_LABEL[r.effect]}{" "}
              <span className="text-label2">
                {describeCondition(r.condition, (k) => schema.fields.find((f) => f.key === k)?.label.de ?? k)}
              </span>
              {r.effect === "set_value" && <span className="text-label2"> = {JSON.stringify(r.value)}</span>}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              <button onClick={() => setEditingRuleId(r.id)} className="text-sekundaer text-label underline">
                Bearbeiten
              </button>
              <button onClick={() => deleteRuleMutation.mutate(r.id)} className="text-label2 hover:text-st-fehlt">
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        ),
      )}
      {editingRuleId === null && (
        <RegelForm
          key="neu"
          schema={schema}
          views={views}
          initial={null}
          festesZiel={targetKey}
          submitting={createRuleMutation.isPending}
          error={regelFehler}
          onSubmit={(payload) => createRuleMutation.mutate(payload)}
        />
      )}
    </div>
  );
}

// Kleine Typ-Helfer, nur damit RegelnPanelInhalt die Mutation-Objekte
// typisieren kann, ohne sie zusaetzlich zu duplizieren.
function useCreateRuleMutation(id: string, invalidate: () => void, setRegelFehler: (m: string | null) => void) {
  return useMutation({
    mutationFn: (payload: Parameters<typeof formModulApi.createRule>[1]) => formModulApi.createRule(id, payload),
    onSuccess: () => {
      setRegelFehler(null);
      invalidate();
    },
    onError: (err) => setRegelFehler(err instanceof ApiError ? err.message : "Regel konnte nicht angelegt werden"),
  });
}
function useUpdateRuleMutation(id: string, invalidate: () => void, setRegelFehler: (m: string | null) => void) {
  return useMutation({
    mutationFn: ({ ruleId, payload }: { ruleId: string; payload: Parameters<typeof formModulApi.updateRule>[2] }) =>
      formModulApi.updateRule(id, ruleId, payload),
    onSuccess: () => {
      setRegelFehler(null);
      invalidate();
    },
    onError: (err) => setRegelFehler(err instanceof ApiError ? err.message : "Regel konnte nicht gespeichert werden"),
  });
}
function useDeleteRuleMutation(id: string, invalidate: () => void) {
  return useMutation({
    mutationFn: (ruleId: string) => formModulApi.deleteRule(id, ruleId),
    onSuccess: invalidate,
  });
}

export type EditorTab = "felder" | "visualisierung" | "zuordnungen" | "einstellungen" | "ausgefuellt";
const TAB_LABEL: Record<EditorTab, string> = {
  felder: "Felder",
  visualisierung: "Visualisierung",
  zuordnungen: "Zuordnungen",
  einstellungen: "Einstellungen",
  ausgefuellt: "Ausgefüllt",
};

/** layout="office": Breite Seite mit Ausgefüllt-Tab (Route in OfficeApp); die Feld-App
 * behält dieselben Tabs ohne die Tabelle der ausgefüllten Protokolle. */
export function FormSchemaEditorPage({ layout = "feld" }: { layout?: "feld" | "office" }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [fehler, setFehler] = useState<string | null>(null);
  // ?tab=einstellungen: Sprung aus der Vorlagenliste (Hinweis "Anlagen nicht angehängt").
  const [suchParameter] = useSearchParams();
  const [tab, setTab] = useState<EditorTab>(() => (suchParameter.get("tab") === "einstellungen" ? "einstellungen" : "felder"));

  const { data: schema, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["form-schema", id],
    queryFn: () => formModulApi.getSchema(id!),
    enabled: !!id,
  });
  const { data: views } = useQuery({
    queryKey: ["form-views", id],
    queryFn: () => formModulApi.listViews(id!),
    enabled: !!id,
  });
  const { data: rules } = useQuery({
    queryKey: ["form-rules", id],
    queryFn: () => formModulApi.listRules(id!),
    enabled: !!id,
  });

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["form-schema", id] });
    queryClient.invalidateQueries({ queryKey: ["form-views", id] });
    queryClient.invalidateQueries({ queryKey: ["form-rules", id] });
  }

  const publishMutation = useMutation({
    mutationFn: () => formModulApi.updateSchema(id!, { status: "published" }),
    onSuccess: invalidate,
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Konnte nicht veröffentlicht werden"),
  });

  // --- Regeln (im Seitenpanel je Feld/Gruppe, siehe RegelnPanelInhalt) ---
  const [regelFehler, setRegelFehler] = useState<string | null>(null);
  const [regelnZiel, setRegelnZiel] = useState<{ key: string; label: string } | null>(null);
  const createRuleMutation = useCreateRuleMutation(id!, invalidate, setRegelFehler);
  const updateRuleMutation = useUpdateRuleMutation(id!, invalidate, setRegelFehler);
  const deleteRuleMutation = useDeleteRuleMutation(id!, invalidate);

  function regelnAnzahl(key: string): number {
    return (rules ?? []).filter((r) => r.target_key === key).length;
  }

  // --- Zuordnungen ---
  const [zuLeistungstyp, setZuLeistungstyp] = useState<Leistungstyp>("wartung");
  const [zuPflicht, setZuPflicht] = useState(false);

  const createZuordnungMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => formModulApi.createZuordnung(id!, { leistungstyp: zuLeistungstyp, pflicht_vor_abschluss: zuPflicht }),
    onSuccess: invalidate,
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Zuordnung konnte nicht angelegt werden"),
  });
  const deleteZuordnungMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (zuordnungId: string) => formModulApi.deleteZuordnung(id!, zuordnungId),
    onSuccess: invalidate,
  });

  if (ladeFehler && !schema) return <FehlerZustand fehler={ladeFehler} was="Das Formular" zurueck onErneut={() => void neuLaden()} className="py-6" />;
  if (isLoading) return <DetailSkeleton />;
  if (!schema) return <EmptyState icon={FileText} text="Schema nicht gefunden." />;

  const tabs: EditorTab[] = layout === "office" ? ["felder", "visualisierung", "zuordnungen", "einstellungen", "ausgefuellt"] : ["felder", "visualisierung", "zuordnungen", "einstellungen"];
  const zaehler: Partial<Record<EditorTab, number>> = {
    felder: schema.fields.length,
    zuordnungen: schema.zuordnungen.length,
    ausgefuellt: schema.ausgefuellt_anzahl,
  };

  return (
    <div className="space-y-4 pb-8">
      {layout === "office" ? (
        <>
          <SeitenKopf titel={schema.name}>
            <button type="button" onClick={() => navigate("/form-schemas")} className="btn-ap px-3 text-sekundaer">
              Zurück zu Formularen
            </button>
            {schema.status === "draft" && (
              <button type="button" onClick={() => publishMutation.mutate()} disabled={publishMutation.isPending} className="btn-ap-primary px-3 text-sekundaer disabled:opacity-50">
                Veröffentlichen
              </button>
            )}
          </SeitenKopf>
          <p className="-mt-2 mb-4 flex flex-wrap items-center gap-2 text-sekundaer text-label2">
            <StatusPille status={FORM_SCHEMA_STATUS_TOKEN[schema.status]} label={FORM_SCHEMA_STATUS_LABEL[schema.status]} />
            <span>Version {schema.version}</span>
            {schema.erstellt_via === "ki" && <ClaudeMarke label="von Claude entworfen" klein />}
          </p>
          {fehler && <p role="alert" className="text-fliess text-st-fehlt">{fehler}</p>}
          <Reiter
            ariaLabel="Bereiche der Vorlage"
            aktiv={tab}
            onWechsel={setTab}
            reiter={tabs.map((t) => ({ key: t, label: TAB_LABEL[t], zaehler: zaehler[t] }))}
          />
        </>
      ) : (
        <>
      <FeldDetailKopf
        titel={schema.name}
        onZurueck={() => navigate("/form-schemas")}
        ueber={
          <span className="inline-flex flex-wrap items-center gap-2">
            <StatusPille status={FORM_SCHEMA_STATUS_TOKEN[schema.status]} label={FORM_SCHEMA_STATUS_LABEL[schema.status]} />
            <span>Version {schema.version}</span>
            {schema.erstellt_via === "ki" && <ClaudeMarke label="von Claude entworfen" klein />}
          </span>
        }
        aktionen={
          schema.status === "draft" ? (
            <button onClick={() => publishMutation.mutate()} disabled={publishMutation.isPending} className="btn-touch btn-ap-primary px-4 disabled:opacity-50">
              Veröffentlichen
            </button>
          ) : undefined
        }
      />
      {fehler && <p role="alert" className="text-fliess text-st-fehlt ">{fehler}</p>}

      <div role="tablist" aria-label="Bereiche der Vorlage" className="flex gap-5 border-b-[0.5px] border-sepstrong overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t}
            role="tab"
            id={`tab-${t}`}
            aria-selected={tab === t}
            aria-controls="tab-inhalt"
            onClick={() => setTab(t)}
            className={`-mb-[0.5px] whitespace-nowrap border-b-2 px-0.5 pb-2 text-fliess font-semibold ${
              tab === t ? "border-tint text-tint-text" : "border-transparent text-label2 hover:text-label"
            }`}
          >
            {TAB_LABEL[t]}
            {zaehler[t] !== undefined && <span className="ml-1.5 font-medium tabular-nums text-label2">{zaehler[t]}</span>}
          </button>
        ))}
      </div>

        </>
      )}

      <div role="tabpanel" id="tab-inhalt" aria-labelledby={layout === "office" ? reiterId(tab) : `tab-${tab}`} className="space-y-4">
      {tab === "felder" && (
        <FormBuilderCanvas
          schemaId={id!}
          schema={schema}
          regelnAnzahl={regelnAnzahl}
          onRegelnOeffnen={setRegelnZiel}
          regelnPanelOffen={regelnZiel !== null}
          invalidate={invalidate}
          setFehler={setFehler}
          imOffice={layout === "office"}
        />
      )}

      {tab === "visualisierung" && <VisualisierungTab schemaId={id!} schema={schema} onGeaendert={invalidate} setFehler={setFehler} />}

      {tab === "einstellungen" && <EinstellungenTab schema={schema} onGeaendert={invalidate} setFehler={setFehler} />}

      {tab === "ausgefuellt" && layout === "office" && <AusgefuelltTab schemaId={id!} />}

      {tab === "zuordnungen" && (
        <div className={sectionClass}>
          <h2 className="text-fliess font-semibold text-label">Leistungstyp-Zuordnungen</h2>
          {schema.zuordnungen.map((z) => (
            <div key={z.id} className="flex items-center justify-between border-b border-sep py-1.5 text-fliess">
              <span className="text-label">
                {LEISTUNGSTYP_LABEL[z.leistungstyp]} {z.pflicht_vor_abschluss && <span className="text-label2">(Pflicht vor Abschluss)</span>}
              </span>
              <button onClick={() => deleteZuordnungMutation.mutate(z.id)} className="text-label2 hover:text-st-fehlt">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Select value={zuLeistungstyp} onChange={(e) => setZuLeistungstyp(e.target.value as Leistungstyp)}>
              {LEISTUNGSTYPEN.map((lt) => (
                <option key={lt} value={lt}>
                  {LEISTUNGSTYP_LABEL[lt]}
                </option>
              ))}
            </Select>
            <label className="flex shrink-0 items-center gap-1.5 text-sekundaer text-label">
              <input type="checkbox" checked={zuPflicht} onChange={(e) => setZuPflicht(e.target.checked)} /> Pflicht
            </label>
            <button onClick={() => createZuordnungMutation.mutate()} className="btn-touch shrink-0 btn-ap px-3">
              <Plus size={16} />
            </button>
          </div>
        </div>
      )}

      </div>

      {regelnZiel && (
        <SeitenPanel
          title={`Regeln: ${regelnZiel.label}`}
          onClose={() => {
            setRegelnZiel(null);
            setRegelFehler(null);
          }}
        >
          <RegelnPanelInhalt
            schema={schema}
            views={views ?? []}
            targetKey={regelnZiel.key}
            rules={rules}
            createRuleMutation={createRuleMutation}
            updateRuleMutation={updateRuleMutation}
            deleteRuleMutation={deleteRuleMutation}
            regelFehler={regelFehler}
            setRegelFehler={setRegelFehler}
          />
        </SeitenPanel>
      )}
    </div>
  );
}
