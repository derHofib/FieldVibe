// WYSIWYG-Editor fuer die Felder/Gruppen eines Formular-Schemas (Felder-Tab
// von FormSchemaEditorPage.tsx): Kategorien-Palette links (Feldtypen als
// Drag-Quelle), Canvas in der Mitte (Formular-Vorschau via
// FormFieldRenderer, Felder/Gruppen per Drag&Drop einfuegen/umsortieren),
// feste Eigenschaften-Spalte rechts fuer das ausgewaehlte Feld/die Gruppe.
// Das Regeln-SeitenPanel bleibt unveraendert ein Overlay (siehe
// FormSchemaEditorPage.tsx) -- dieser Canvas oeffnet es nur ueber
// onRegelnOeffnen.
//
// reihenfolge-Modell: Root-Felder (group_key=null) und Gruppen teilen sich
// EINEN gemeinsamen Nummernraum (siehe CaptureRenderer.tsx, das beide beim
// Rendern zusammen nach reihenfolge sortiert) -- Einfuegen/Verschieben im
// Root-Canvas nummeriert daher Felder UND Gruppen gemeinsam durch. Felder
// innerhalb einer Gruppe haben ihren eigenen, unabhaengigen Nummernraum.
// Beim Verschieben wird nur die ZIEL-Liste neu durchnummeriert (0..n-1);
// Luecken in der reihenfolge der Quelle sind unschaedlich, da nur die
// relative Sortierung zaehlt.
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, GripVertical, Layers, PenLine, Rows3, SlidersHorizontal, Trash2, type LucideIcon } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/client";
import { formModulApi, planSymboleApi } from "../../api/endpoints";
import { Switch } from "../apple/Switch";
import { SeitenPanel } from "../SeitenPanel";
import type { FormFeldTyp, FormField, FormGroup, FormSchemaDetail, PlanSymbol } from "../../types";
import { FELD_TYP_KATALOG, FELD_TYP_LABEL } from "../../utils/feldTypKatalog";
import { FormFieldRenderer } from "./FormFieldRenderer";

const inputClass = "btn-touch w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-fliess text-label";

type Auswahl = { art: "feld"; id: string } | { art: "gruppe"; id: string } | null;
type RootEintrag =
  | { art: "feld"; reihenfolge: number; feld: FormField }
  | { art: "gruppe"; reihenfolge: number; gruppe: FormGroup };

function rootEintragId(e: RootEintrag): string {
  return e.art === "feld" ? `field:${e.feld.id}` : `group:${e.gruppe.id}`;
}

// --- Palette (Drag-Quelle) --------------------------------------------

// Abschnitt/Unterformular sind hier bewusst KEIN Sonderweg (eigener Button +
// Mini-Formular), sondern Kaestchen in der Palette wie jeder Feldtyp auch --
// "eine Gruppe ist wie ein Feld, in das ich andere Felder einfuegen und fuer
// das ich Regeln bestimmen kann" (Nutzer-Feedback). Eigene Kategorie
// "Struktur", da sie anders wirken (kein feld_typ, sondern ein Container).
const STRUKTUR_KATALOG: { dragId: string; label: string; icon: LucideIcon }[] = [
  { dragId: "struktur:abschnitt", label: "Abschnitt", icon: Layers },
  { dragId: "struktur:unterformular", label: "Unterformular", icon: Rows3 },
];

function PaletteItem({ dragId, label, icon: Icon }: { dragId: string; label: string; icon: LucideIcon }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId,
    data: { kind: "palette" },
  });
  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      style={{ touchAction: "none" }}
      className={`flex flex-col items-center gap-1 border rounded-[var(--radius-ap-md)] border-sep p-2 text-center text-meta font-medium text-label hover:bg-fill ${
        isDragging ? "opacity-30" : ""
      }`}
    >
      <Icon size={18} strokeWidth={1.5} />
      {label}
    </button>
  );
}

// ohneStruktur: fuer die Palette IM Unterformular-Panel -- ein Unterformular
// kann keine weitere Gruppe enthalten (siehe Kommentar an gruppeEinfuegen),
// also macht "Abschnitt"/"Unterformular" dort als Drag-Quelle keinen Sinn.
function FeldTypPalette({ ohneStruktur = false }: { ohneStruktur?: boolean }) {
  const [offeneKategorien, setOffeneKategorien] = useState<Set<string>>(new Set(["Struktur", FELD_TYP_KATALOG[0].name]));

  function toggeln(name: string) {
    setOffeneKategorien((bisher) => {
      const neu = new Set(bisher);
      if (neu.has(name)) neu.delete(name);
      else neu.add(name);
      return neu;
    });
  }

  const kategorien = [
    ...(ohneStruktur ? [] : [{ name: "Struktur", typen: STRUKTUR_KATALOG }]),
    ...FELD_TYP_KATALOG.map((k) => ({ name: k.name, typen: k.typen.map((t) => ({ dragId: `palette:${t.typ}`, label: t.label, icon: t.icon })) })),
  ];

  return (
    <div className="w-64 shrink-0 space-y-1.5 border-r border-sep pr-4">
      <p className="text-meta font-bold text-label2">Feldtypen — ziehen &amp; ablegen</p>
      {kategorien.map((kat) => {
        const offen = offeneKategorien.has(kat.name);
        return (
          <div key={kat.name} className="border rounded-[var(--radius-ap-md)] border-sepstrong">
            <button
              onClick={() => toggeln(kat.name)}
              className="flex w-full items-center gap-2 p-2 text-left text-meta font-bold text-label2 hover:bg-fill"
            >
              {offen ? <ChevronDown size={14} strokeWidth={1.5} /> : <ChevronRight size={14} strokeWidth={1.5} />}
              {kat.name}
            </button>
            {offen && (
              <div className="grid grid-cols-2 gap-1.5 p-2 pt-0">
                {kat.typen.map(({ dragId, label, icon }) => (
                  <PaletteItem key={dragId} dragId={dragId} label={label} icon={icon} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// --- Canvas (Sortable) --------------------------------------------------

function FeldKarte({ field, ausgewaehlt, onSelect }: { field: FormField; ausgewaehlt: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `field:${field.id}`,
    data: { kind: "field" },
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: "none" }}
      onClick={onSelect}
      className={`relative flex cursor-pointer items-start gap-1.5 border rounded-[var(--radius-ap-md)] p-1 ${
        ausgewaehlt ? "border-tint bg-tintbg" : "border-transparent hover:border-sep"
      } ${isDragging ? "opacity-30" : ""}`}
    >
      <button
        {...attributes}
        {...listeners}
        type="button"
        onClick={(e) => e.stopPropagation()}
        aria-label="Feld verschieben"
        className="mt-3 shrink-0 cursor-grab text-label2 hover:text-label"
      >
        <GripVertical size={15} strokeWidth={1.5} />
      </button>
      <div className="min-w-0 flex-1">
        <FormFieldRenderer field={field} value={undefined} onChange={() => {}} readOnly required={field.pflichtfeld} />
      </div>
      <span className="absolute top-1.5 right-1.5 card-ap px-1.5 py-0.5 text-meta text-label2">
        {field.feld_typ}
      </span>
    </div>
  );
}

// Unterformulare (repeatable=true) sind in der Erfassung eine WIEDERHOLBARE
// Liste -- Felder direkt im Haupt-Canvas hineinzuziehen wuerde nur EINE
// Instanz zeigen und suggeriert faelschlich ein WYSIWYG des kompletten
// Formulars. Stattdessen: kollabierte Karte mit "Unterformular bearbeiten",
// das die Feld-Verwaltung in ein eigenes SeitenPanel auslagert (siehe
// UnterformularPanel weiter unten). Abschnitte (repeatable=false) bleiben
// dagegen inline bearbeitbar wie jedes andere Root-Element -- sie sind ja
// nur EIN Block, kein WYSIWYG-Bruch.
function GruppenKarte({
  gruppe,
  felder,
  ausgewaehlt,
  onSelect,
  ausgewaehltesFeldId,
  onFeldSelect,
  onUnterformularOeffnen,
}: {
  gruppe: FormGroup;
  felder: FormField[];
  ausgewaehlt: boolean;
  onSelect: () => void;
  ausgewaehltesFeldId: string | null;
  onFeldSelect: (id: string) => void;
  onUnterformularOeffnen: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `group:${gruppe.id}`,
    data: { kind: "group" },
  });
  const itemIds = felder.map((f) => `field:${f.id}`);

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: "none" }}
      className={`border rounded-[var(--radius-ap-md)] ${ausgewaehlt ? "border-tint" : "border-sepstrong"} ${isDragging ? "opacity-30" : ""}`}
    >
      <div onClick={onSelect} className="flex cursor-pointer items-center gap-2 border-b border-sep p-2">
        <button
          {...attributes}
          {...listeners}
          type="button"
          onClick={(e) => e.stopPropagation()}
          aria-label="Gruppe verschieben"
          className="shrink-0 cursor-grab text-label2 hover:text-label"
        >
          <GripVertical size={15} strokeWidth={1.5} />
        </button>
        <h3 className="min-w-0 flex-1 truncate text-fliess font-semibold text-label">{gruppe.label.de ?? gruppe.key}</h3>
        <span className="shrink-0 rounded-full bg-fill px-2 py-0.5 text-meta font-medium text-label">
          {gruppe.repeatable ? "Unterformular" : "Abschnitt"}
        </span>
      </div>
      {gruppe.repeatable ? (
        <div className="p-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onUnterformularOeffnen();
            }}
            className="flex w-full items-center justify-center gap-1.5 border rounded-[var(--radius-ap-md)] border-sep py-2.5 text-sekundaer font-medium text-label hover:bg-fill"
          >
            <PenLine size={15} strokeWidth={1.5} />
            Unterformular bearbeiten
            {felder.length > 0 && <span className="text-label2">({felder.length} Feld{felder.length === 1 ? "" : "er"})</span>}
          </button>
        </div>
      ) : (
        <GruppenKoerper gruppe={gruppe} felder={felder} itemIds={itemIds} ausgewaehltesFeldId={ausgewaehltesFeldId} onFeldSelect={onFeldSelect} />
      )}
    </div>
  );
}

// Ausgelagert, damit useDroppable (der Drop-Zielbereich fuer Felder) nur
// fuer Abschnitte aufgerufen wird -- ein Unterformular braucht diesen Hook
// gar nicht mehr (siehe GruppenKarte oben), Hooks lassen sich aber nicht
// bedingt in derselben Komponente aufrufen.
function GruppenKoerper({
  gruppe,
  felder,
  itemIds,
  ausgewaehltesFeldId,
  onFeldSelect,
}: {
  gruppe: FormGroup;
  felder: FormField[];
  itemIds: string[];
  ausgewaehltesFeldId: string | null;
  onFeldSelect: (id: string) => void;
}) {
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: `group-body:${gruppe.id}` });
  return (
    <div ref={setDropRef} className={`space-y-1 p-2 ${isOver ? "bg-tintbg" : ""}`}>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        {felder.map((f) => (
          <FeldKarte key={f.id} field={f} ausgewaehlt={ausgewaehltesFeldId === f.id} onSelect={() => onFeldSelect(f.id)} />
        ))}
      </SortableContext>
      {felder.length === 0 && (
        <div className="rounded-[var(--radius-ap-md)] border border-dashed border-sepstrong p-3 text-center text-sekundaer text-label2">Feld hierher ziehen</div>
      )}
    </div>
  );
}

function Canvas({
  rootEntries,
  rootItemIds,
  gruppenFelder,
  ausgewaehlt,
  onSelectFeld,
  onSelectGruppe,
  onUnterformularOeffnen,
}: {
  rootEntries: RootEintrag[];
  rootItemIds: string[];
  gruppenFelder: (gruppeKey: string) => FormField[];
  ausgewaehlt: Auswahl;
  onSelectFeld: (id: string) => void;
  onSelectGruppe: (id: string) => void;
  onUnterformularOeffnen: (gruppe: FormGroup) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "root" });
  return (
    <div ref={setNodeRef} className={`mx-auto min-h-full max-w-md space-y-2 px-1 ${isOver ? "bg-tintbg/30" : ""}`}>
      <SortableContext items={rootItemIds} strategy={verticalListSortingStrategy}>
        {rootEntries.map((e) =>
          e.art === "feld" ? (
            <FeldKarte
              key={e.feld.id}
              field={e.feld}
              ausgewaehlt={ausgewaehlt?.art === "feld" && ausgewaehlt.id === e.feld.id}
              onSelect={() => onSelectFeld(e.feld.id)}
            />
          ) : (
            <GruppenKarte
              key={e.gruppe.id}
              gruppe={e.gruppe}
              felder={gruppenFelder(e.gruppe.key)}
              ausgewaehlt={ausgewaehlt?.art === "gruppe" && ausgewaehlt.id === e.gruppe.id}
              onSelect={() => onSelectGruppe(e.gruppe.id)}
              ausgewaehltesFeldId={ausgewaehlt?.art === "feld" ? ausgewaehlt.id : null}
              onFeldSelect={onSelectFeld}
              onUnterformularOeffnen={() => onUnterformularOeffnen(e.gruppe)}
            />
          ),
        )}
      </SortableContext>
      {rootEntries.length === 0 && (
        <div className="rounded-[var(--radius-ap-md)] border border-dashed border-sepstrong p-10 text-center text-sekundaer text-label2">
          Feldtyp aus der Palette hierher ziehen
        </div>
      )}
    </div>
  );
}

// --- Eigenschaften-Spalte -------------------------------------------------

function InspectorLeer() {
  return <div className="p-4 text-sekundaer text-label2">Feld oder Gruppe im Formular auswählen, um Eigenschaften zu bearbeiten.</div>;
}

function InspectorFeld({
  feld,
  regelnAnzahl,
  onRegelnOeffnen,
  onLabelSpeichern,
  onPflichtfeldToggle,
  onLoeschen,
  planSymbole,
  onSymbolIdsSpeichern,
  onGrenzwerteSpeichern,
}: {
  feld: FormField;
  regelnAnzahl: number;
  onRegelnOeffnen: () => void;
  onLabelSpeichern: (label: string) => void;
  onPflichtfeldToggle: () => void;
  onLoeschen: () => void;
  planSymbole: PlanSymbol[];
  onSymbolIdsSpeichern: (ids: string[]) => void;
  onGrenzwerteSpeichern: (warnMin: number | null, warnMax: number | null) => void;
}) {
  const uid = useId();
  const [label, setLabel] = useState(feld.label.de ?? feld.key);
  const [warnMin, setWarnMin] = useState(typeof feld.validation.warn_min === "number" ? String(feld.validation.warn_min) : "");
  const [warnMax, setWarnMax] = useState(typeof feld.validation.warn_max === "number" ? String(feld.validation.warn_max) : "");

  function grenzwerteSpeichern() {
    const alt = [feld.validation.warn_min, feld.validation.warn_max];
    const neu = [warnMin.trim() === "" ? null : Number(warnMin.replace(",", ".")), warnMax.trim() === "" ? null : Number(warnMax.replace(",", "."))];
    if (neu.some((n) => n !== null && !Number.isFinite(n))) return;
    if (neu[0] === (alt[0] ?? null) && neu[1] === (alt[1] ?? null)) return;
    onGrenzwerteSpeichern(neu[0], neu[1]);
  }
  const ausgewaehlteSymbolIds = Array.isArray(feld.optionen.symbol_ids) ? (feld.optionen.symbol_ids as string[]) : [];

  function symbolUmschalten(symbolId: string) {
    const neu = ausgewaehlteSymbolIds.includes(symbolId)
      ? ausgewaehlteSymbolIds.filter((id) => id !== symbolId)
      : [...ausgewaehlteSymbolIds, symbolId];
    onSymbolIdsSpeichern(neu);
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="mb-1 text-meta font-bold text-label2">Ausgewähltes Feld</p>
        <p className="text-fliess font-semibold text-label">{FELD_TYP_LABEL[feld.feld_typ]}</p>
      </div>
      <div>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label">Bezeichnung</label>
        <input id={`${uid}-0`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => {
            const getrimmt = label.trim();
            if (getrimmt && getrimmt !== (feld.label.de ?? feld.key)) onLabelSpeichern(getrimmt);
          }}
          className={inputClass}
        />
      </div>
      <div>
        <label className="mb-1 block text-sekundaer font-medium text-label">Feldschlüssel</label>
        <p className="border rounded-[var(--radius-ap-md)] border-sep bg-fill px-2 py-1.5 text-sekundaer text-label2">{feld.key}</p>
      </div>
      <label className="flex items-center justify-between border-b border-sep py-2 text-fliess text-label">
        Pflichtfeld
        <input type="checkbox" checked={feld.pflichtfeld} onChange={onPflichtfeldToggle} className="h-4 w-4" />
      </label>
      {feld.feld_typ === "zahl" && (
        <fieldset>
          <legend className="mb-1 block text-sekundaer font-medium text-label">Grenzwert markieren</legend>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="mb-0.5 block text-meta text-label2">Unter</span><input
              aria-label="Markieren unter"
              inputMode="decimal"
              value={warnMin}
              onChange={(e) => setWarnMin(e.target.value)}
              onBlur={grenzwerteSpeichern}
              placeholder="unter …"
              className={inputClass}
            /></label>
            <label className="block"><span className="mb-0.5 block text-meta text-label2">Über</span><input
              aria-label="Markieren über"
              inputMode="decimal"
              value={warnMax}
              onChange={(e) => setWarnMax(e.target.value)}
              onBlur={grenzwerteSpeichern}
              placeholder="über …"
              className={inputClass}
            /></label>
          </div>
          <p className="mt-1 text-meta text-label2">Werte außerhalb erscheinen rot, beim Erfassen als Hinweis, nie als Sperre.</p>
        </fieldset>
      )}
      {feld.feld_typ === "foto_plan" && (
        <div>
          <label className="mb-1 block text-sekundaer font-medium text-label">Verfügbare Symbole</label>
          {planSymbole.length === 0 ? (
            <p className="text-sekundaer text-label2">
              Noch keine Plan-Symbole angelegt —{" "}
              <Link to="/plan-symbole" className="text-tint-text hover:underline">
                Symbol-Bibliothek öffnen
              </Link>
              .
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {planSymbole.map((s) => {
                const ausgewaehlt = ausgewaehlteSymbolIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    onClick={() => symbolUmschalten(s.id)}
                    className={`flex flex-col items-center gap-1 border rounded-[var(--radius-ap-md)] p-1.5 text-center text-meta ${
                      ausgewaehlt ? "border-tint bg-tintbg text-tint" : "border-sep text-label hover:bg-fill"
                    }`}
                  >
                    <img src={s.url} alt={s.name} className="h-8 w-8 object-contain" />
                    <span className="truncate w-full">{s.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      <div>
        <p className="mb-1 text-meta font-bold text-label2">Regeln &amp; Formel</p>
        <button
          onClick={onRegelnOeffnen}
          className="flex w-full items-center justify-between border rounded-[var(--radius-ap-md)] border-sep px-2 py-1.5 text-sekundaer text-label hover:bg-fill"
        >
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal size={13} strokeWidth={1.5} /> Regeln bearbeiten
          </span>
          {regelnAnzahl > 0 && <span className="text-label2">{regelnAnzahl}</span>}
        </button>
      </div>
      <button
        onClick={onLoeschen}
        className="flex w-full items-center justify-center gap-1.5 border rounded-[var(--radius-ap-md)] border-sep py-1.5 text-sekundaer text-label2 hover:border-st-fehlt hover:text-st-fehlt"
      >
        <Trash2 size={14} strokeWidth={1.5} /> Feld löschen
      </button>
    </div>
  );
}

function InspectorGruppe({
  gruppe,
  regelnAnzahl,
  onRegelnOeffnen,
  onLabelSpeichern,
  onMinMaxSpeichern,
  onJeAnlageSpeichern,
  onLoeschen,
}: {
  gruppe: FormGroup;
  regelnAnzahl: number;
  onRegelnOeffnen: () => void;
  onLabelSpeichern: (label: string) => void;
  onMinMaxSpeichern: (minItems: number | null, maxItems: number | null) => void;
  onJeAnlageSpeichern: (wert: boolean) => void;
  onLoeschen: () => void;
}) {
  const uid = useId();
  const [label, setLabel] = useState(gruppe.label.de ?? gruppe.key);
  const [minItems, setMinItems] = useState(gruppe.min_items?.toString() ?? "");
  const [maxItems, setMaxItems] = useState(gruppe.max_items?.toString() ?? "");

  function minMaxSpeichern() {
    onMinMaxSpeichern(minItems ? Number(minItems) : null, maxItems ? Number(maxItems) : null);
  }

  return (
    <div className="space-y-4 p-4">
      <div>
        <p className="mb-1 text-meta font-bold text-label2">Ausgewählte Gruppe</p>
        <p className="text-fliess font-semibold text-label">{gruppe.repeatable ? "Unterformular" : "Abschnitt"}</p>
      </div>
      <div>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label">Bezeichnung</label>
        <input id={`${uid}-0`}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => {
            const getrimmt = label.trim();
            if (getrimmt && getrimmt !== (gruppe.label.de ?? gruppe.key)) onLabelSpeichern(getrimmt);
          }}
          className={inputClass}
        />
      </div>
      <div>
        <label className="mb-1 block text-sekundaer font-medium text-label">Schlüssel</label>
        <p className="border rounded-[var(--radius-ap-md)] border-sep bg-fill px-2 py-1.5 text-sekundaer text-label2">{gruppe.key}</p>
      </div>
      {gruppe.repeatable && (
        <div>
          <label className="mb-1 block text-sekundaer font-medium text-label">Einträge (optional)</label>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={minItems}
              onChange={(e) => setMinItems(e.target.value)}
              onBlur={minMaxSpeichern}
              placeholder="Min."
              type="number"
              min={0}
              className={inputClass}
            />
            <input
              value={maxItems}
              onChange={(e) => setMaxItems(e.target.value)}
              onBlur={minMaxSpeichern}
              placeholder="Max."
              type="number"
              min={0}
              className={inputClass}
            />
          </div>
        </div>
      )}
      {gruppe.repeatable && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sekundaer font-medium text-label">Eine Zeile je Anlage</p>
            <p className="text-meta text-label2">
              Jede Anlage des Einsatzes bekommt eine Zeile. Felder mit Datenquelle anlage.* werden je Zeile aus der Anlage vorbelegt.
            </p>
          </div>
          <Switch checked={gruppe.je_anlage ?? false} onChange={onJeAnlageSpeichern} ariaLabel="Eine Zeile je Anlage" />
        </div>
      )}
      <div>
        <p className="mb-1 text-meta font-bold text-label2">Regeln</p>
        <button
          onClick={onRegelnOeffnen}
          className="flex w-full items-center justify-between border rounded-[var(--radius-ap-md)] border-sep px-2 py-1.5 text-sekundaer text-label hover:bg-fill"
        >
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal size={13} strokeWidth={1.5} /> Regeln bearbeiten
          </span>
          {regelnAnzahl > 0 && <span className="text-label2">{regelnAnzahl}</span>}
        </button>
      </div>
      <button
        onClick={onLoeschen}
        className="flex w-full items-center justify-center gap-1.5 border rounded-[var(--radius-ap-md)] border-sep py-1.5 text-sekundaer text-label2 hover:border-st-fehlt hover:text-st-fehlt"
      >
        <Trash2 size={14} strokeWidth={1.5} /> Gruppe löschen
      </button>
    </div>
  );
}

// --- Unterformular-Panel ---------------------------------------------------

// Eine Zeile im Unterformular-Panel: wie FeldKarte (Grip + WYSIWYG-Vorschau),
// aber mit direkt sichtbaren Regeln-/Loeschen-Knoepfen statt einer separaten
// Inspektor-Spalte -- fuer den schmaleren Panel-Kontext reicht das.
function UnterformularFeldZeile({
  field,
  regelnAnzahl,
  onRegelnOeffnen,
  onLoeschen,
}: {
  field: FormField;
  regelnAnzahl: number;
  onRegelnOeffnen: () => void;
  onLoeschen: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `field:${field.id}`,
    data: { kind: "field" },
  });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: "none" }}
      className={`flex items-start gap-1.5 border rounded-[var(--radius-ap-md)] border-transparent p-1 hover:border-sep ${isDragging ? "opacity-30" : ""}`}
    >
      <button
        {...attributes}
        {...listeners}
        type="button"
        aria-label="Feld verschieben"
        className="mt-3 shrink-0 cursor-grab text-label2 hover:text-label"
      >
        <GripVertical size={15} strokeWidth={1.5} />
      </button>
      <div className="min-w-0 flex-1">
        <FormFieldRenderer field={field} value={undefined} onChange={() => {}} readOnly required={field.pflichtfeld} />
      </div>
      <div className="mt-1 flex shrink-0 flex-col items-end gap-1">
        <span className="card-ap px-1.5 py-0.5 text-meta text-label2">{field.feld_typ}</span>
        <div className="flex gap-1">
          <button
            onClick={onRegelnOeffnen}
            aria-label="Regeln bearbeiten"
            title="Regeln bearbeiten"
            className="btn-ap-toolbar h-7 w-7"
          >
            <SlidersHorizontal size={13} strokeWidth={1.5} />
          </button>
          <button
            onClick={onLoeschen}
            aria-label="Feld löschen"
            title="Feld löschen"
            className="btn-ap-toolbar h-7 w-7 hover:border-st-fehlt hover:text-st-fehlt"
          >
            <Trash2 size={13} strokeWidth={1.5} />
          </button>
        </div>
        {regelnAnzahl > 0 && <span className="text-meta text-label2">{regelnAnzahl} Regel{regelnAnzahl === 1 ? "" : "n"}</span>}
      </div>
    </div>
  );
}

function UnterformularFeldListe({
  felder,
  itemIds,
  regelnAnzahl,
  onRegelnOeffnen,
  onLoeschen,
}: {
  felder: FormField[];
  itemIds: string[];
  regelnAnzahl: (key: string) => number;
  onRegelnOeffnen: (ziel: { key: string; label: string }) => void;
  onLoeschen: (fieldId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: "unterformular-body" });
  return (
    <div ref={setNodeRef} className={`min-h-[200px] flex-1 space-y-1.5 ${isOver ? "bg-tintbg/30" : ""}`}>
      <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
        {felder.map((f) => (
          <UnterformularFeldZeile
            key={f.id}
            field={f}
            regelnAnzahl={regelnAnzahl(f.key)}
            onRegelnOeffnen={() => onRegelnOeffnen({ key: f.key, label: f.label.de ?? f.key })}
            onLoeschen={() => onLoeschen(f.id)}
          />
        ))}
      </SortableContext>
      {felder.length === 0 && (
        <div className="rounded-[var(--radius-ap-md)] border border-dashed border-sepstrong p-8 text-center text-sekundaer text-label2">
          Feldtyp aus der Palette hierher ziehen
        </div>
      )}
    </div>
  );
}

// Eigenes, kleineres DndContext (statt das der Haupt-Canvas mitzubenutzen)
// -- hier gibt es nur EIN Ziel (die Felder dieses einen Unterformulars),
// das vereinfacht die Drop-Aufloesung stark gegenueber aufloesen() oben.
function UnterformularPanel({
  gruppe,
  felder,
  regelnAnzahl,
  onRegelnOeffnen,
  onClose,
  versatzRechtsPx,
  onFeldEinfuegen,
  onFeldVerschieben,
  onFeldLoeschen,
}: {
  gruppe: FormGroup;
  felder: FormField[];
  regelnAnzahl: (key: string) => number;
  onRegelnOeffnen: (ziel: { key: string; label: string }) => void;
  onClose: () => void;
  versatzRechtsPx: number;
  onFeldEinfuegen: (typ: FormFeldTyp, index: number) => void;
  onFeldVerschieben: (fieldId: string, index: number) => void;
  onFeldLoeschen: (fieldId: string) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [aktivId, setAktivId] = useState<string | null>(null);
  const itemIds = felder.map((f) => `field:${f.id}`);

  function handleDragEnd(event: DragEndEvent) {
    setAktivId(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    let index = felder.length;
    if (overId.startsWith("field:")) {
      const fid = overId.slice("field:".length);
      const idx = felder.findIndex((f) => f.id === fid);
      if (idx >= 0) index = idx;
    }

    if (activeId.startsWith("palette:")) {
      onFeldEinfuegen(activeId.slice("palette:".length) as FormFeldTyp, index);
    } else if (activeId.startsWith("field:")) {
      onFeldVerschieben(activeId.slice("field:".length), index);
    }
  }

  return (
    <SeitenPanel
      title={`Unterformular: ${gruppe.label.de ?? gruppe.key}`}
      onClose={onClose}
      breit
      versatzRechtsPx={versatzRechtsPx}
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => setAktivId(String(e.active.id))} onDragEnd={handleDragEnd}>
        <div className="flex gap-4">
          <FeldTypPalette ohneStruktur />
          <UnterformularFeldListe
            felder={felder}
            itemIds={itemIds}
            regelnAnzahl={regelnAnzahl}
            onRegelnOeffnen={onRegelnOeffnen}
            onLoeschen={onFeldLoeschen}
          />
        </div>
        <DragOverlay>
          {aktivId?.startsWith("palette:") && (
            <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-fliess text-label shadow-lg">
              {FELD_TYP_LABEL[aktivId.slice("palette:".length) as FormFeldTyp]}
            </div>
          )}
          {aktivId?.startsWith("field:") &&
            (() => {
              const f = felder.find((x) => x.id === aktivId.slice("field:".length));
              return f ? <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-fliess text-label shadow-lg">{f.label.de ?? f.key}</div> : null;
            })()}
        </DragOverlay>
      </DndContext>
    </SeitenPanel>
  );
}

// --- Hauptkomponente ------------------------------------------------------

interface FormBuilderCanvasProps {
  schemaId: string;
  schema: FormSchemaDetail;
  regelnAnzahl: (key: string) => number;
  onRegelnOeffnen: (ziel: { key: string; label: string }) => void;
  // Ob das (in FormSchemaEditorPage lebende) Regeln-SeitenPanel gerade
  // offen ist -- steuert, ob das Unterformular-Panel dafuer Platz macht
  // (siehe versatzRechtsPx an UnterformularPanel unten).
  regelnPanelOffen: boolean;
  invalidate: () => void;
  setFehler: (msg: string | null) => void;
  /** Office-Shell: der Builder füllt die Inhaltsfläche, statt über den Viewport auszubrechen. */
  imOffice?: boolean;
}

// Breite des (nicht-breiten) Regeln-SeitenPanels in px -- max-w-md, siehe
// SeitenPanel.tsx. Fix hinterlegt statt gemessen, da beide Panels dieselbe
// Tailwind-Klasse verwenden und sich so nicht verschieben koennen, ohne
// dass dieser Wert mitgepflegt wird.
const REGELN_PANEL_BREITE_PX = 448;

export function FormBuilderCanvas({ schemaId, schema, regelnAnzahl, onRegelnOeffnen, regelnPanelOffen, invalidate, setFehler, imOffice = false }: FormBuilderCanvasProps) {
  const [ausgewaehlt, setAusgewaehlt] = useState<Auswahl>(null);
  const [unterformularGruppeId, setUnterformularGruppeId] = useState<string | null>(null);
  const [aktivId, setAktivId] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  // Fuer den Inspector bei einem "foto_plan"-Feld (Symbol-Mehrfachauswahl,
  // siehe InspectorFeld) -- mandantenweite Bibliothek, unabhaengig vom
  // Schema, daher hier und nicht in FormSchemaEditorPage.tsx geladen.
  const { data: planSymbole } = useQuery({
    queryKey: ["plan-symbole"],
    queryFn: () => planSymboleApi.list(),
  });

  const rootEntries: RootEintrag[] = useMemo(() => {
    const felder: RootEintrag[] = schema.fields
      .filter((f) => f.group_key === null)
      .map((feld) => ({ art: "feld" as const, reihenfolge: feld.reihenfolge, feld }));
    const gruppen: RootEintrag[] = schema.groups.map((gruppe) => ({ art: "gruppe" as const, reihenfolge: gruppe.reihenfolge, gruppe }));
    return [...felder, ...gruppen].sort((a, b) => a.reihenfolge - b.reihenfolge);
  }, [schema]);
  const rootItemIds = useMemo(() => rootEntries.map(rootEintragId), [rootEntries]);

  function gruppenFelder(gruppeKey: string): FormField[] {
    return schema.fields.filter((f) => f.group_key === gruppeKey).sort((a, b) => a.reihenfolge - b.reihenfolge);
  }

  // --- Mutations ---
  const createFieldMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: (body: Parameters<typeof formModulApi.createField>[1]) => formModulApi.createField(schemaId, body),
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Feld konnte nicht angelegt werden"),
  });
  const updateFieldMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: ({ fieldId, body }: { fieldId: string; body: Partial<FormField> }) => formModulApi.updateField(schemaId, fieldId, body),
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Feld konnte nicht gespeichert werden"),
  });
  const deleteFieldMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (fieldId: string) => formModulApi.deleteField(schemaId, fieldId),
    onSuccess: () => {
      setAusgewaehlt(null);
      invalidate();
    },
  });
  const createGroupMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: (body: Parameters<typeof formModulApi.createGroup>[1]) => formModulApi.createGroup(schemaId, body),
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Gruppe konnte nicht angelegt werden"),
  });
  const updateGroupMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: ({ groupId, body }: { groupId: string; body: Partial<FormGroup> }) => formModulApi.updateGroup(schemaId, groupId, body),
    onError: (err) => setFehler(err instanceof ApiError ? err.message : "Gruppe konnte nicht gespeichert werden"),
  });
  const deleteGroupMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (groupId: string) => formModulApi.deleteGroup(schemaId, groupId),
    onSuccess: () => {
      setAusgewaehlt(null);
      invalidate();
    },
  });

  function generiereKey(praefix: string): string {
    const vorhandene = new Set([...schema.fields.map((f) => f.key), ...schema.groups.map((g) => g.key)]);
    let n = 1;
    let kandidat = `${praefix}_${n}`;
    while (vorhandene.has(kandidat)) {
      n += 1;
      kandidat = `${praefix}_${n}`;
    }
    return kandidat;
  }

  function aufloesen(overId: string): { containerId: string; index: number } {
    if (overId === "root") return { containerId: "root", index: rootEntries.length };
    if (overId.startsWith("group-body:")) {
      const groupId = overId.slice("group-body:".length);
      const gruppe = schema.groups.find((g) => g.id === groupId);
      return { containerId: overId, index: gruppe ? gruppenFelder(gruppe.key).length : 0 };
    }
    if (overId.startsWith("field:")) {
      const fieldId = overId.slice("field:".length);
      const feld = schema.fields.find((f) => f.id === fieldId);
      if (!feld) return { containerId: "root", index: rootEntries.length };
      if (feld.group_key) {
        const gruppe = schema.groups.find((g) => g.key === feld.group_key)!;
        const liste = gruppenFelder(gruppe.key);
        return { containerId: `group-body:${gruppe.id}`, index: Math.max(0, liste.findIndex((f) => f.id === fieldId)) };
      }
      return { containerId: "root", index: Math.max(0, rootItemIds.indexOf(`field:${fieldId}`)) };
    }
    if (overId.startsWith("group:")) {
      return { containerId: "root", index: Math.max(0, rootItemIds.indexOf(overId)) };
    }
    return { containerId: "root", index: rootEntries.length };
  }

  async function feldEinfuegen(typ: FormFeldTyp, containerId: string, index: number) {
    const gruppe = containerId === "root" ? null : schema.groups.find((g) => `group-body:${g.id}` === containerId) ?? null;
    if (containerId !== "root" && !gruppe) return;

    // Bestehende Eintraege AB der Einfuegeposition ruecken eins nach hinten
    // -- alles davor behaelt seine reihenfolge unveraendert.
    const nachfolgerIds: string[] =
      containerId === "root" ? rootItemIds.slice(index) : gruppenFelder(gruppe!.key).slice(index).map((f) => `field:${f.id}`);

    try {
      const neuesFeld = await createFieldMutation.mutateAsync({
        key: generiereKey(typ),
        feld_typ: typ,
        label: { de: FELD_TYP_LABEL[typ] },
        group_key: gruppe?.key ?? null,
        reihenfolge: index,
      });
      await Promise.all(
        nachfolgerIds.map((rid, i) => {
          const zielIndex = index + 1 + i;
          if (rid.startsWith("group:")) {
            const gid = rid.slice("group:".length);
            return updateGroupMutation.mutateAsync({ groupId: gid, body: { reihenfolge: zielIndex } });
          }
          const fid = rid.slice("field:".length);
          return updateFieldMutation.mutateAsync({ fieldId: fid, body: { reihenfolge: zielIndex } });
        }),
      );
      invalidate();
      setAusgewaehlt({ art: "feld", id: neuesFeld.id });
    } catch {
      // Fehler wurde bereits ueber die Mutation-onError-Handler gesetzt.
    }
  }

  // Abschnitt/Unterformular aus der Palette -- immer root-level (Gruppen
  // koennen nicht verschachtelt werden), sonst analog zu feldEinfuegen.
  async function gruppeEinfuegen(repeatable: boolean, index: number) {
    const nachfolgerIds = rootItemIds.slice(index);
    try {
      const neueGruppe = await createGroupMutation.mutateAsync({
        key: generiereKey(repeatable ? "unterformular" : "abschnitt"),
        label: { de: repeatable ? "Neues Unterformular" : "Neuer Abschnitt" },
        repeatable,
        reihenfolge: index,
      });
      await Promise.all(
        nachfolgerIds.map((rid, i) => {
          const zielIndex = index + 1 + i;
          if (rid.startsWith("group:")) {
            const gid = rid.slice("group:".length);
            return updateGroupMutation.mutateAsync({ groupId: gid, body: { reihenfolge: zielIndex } });
          }
          const fid = rid.slice("field:".length);
          return updateFieldMutation.mutateAsync({ fieldId: fid, body: { reihenfolge: zielIndex } });
        }),
      );
      invalidate();
      setAusgewaehlt({ art: "gruppe", id: neueGruppe.id });
    } catch {
      // Fehler wurde bereits ueber die Mutation-onError-Handler gesetzt.
    }
  }

  async function feldVerschieben(fieldId: string, zielContainerId: string, zielIndex: number) {
    const feld = schema.fields.find((f) => f.id === fieldId);
    if (!feld) return;
    const zielGruppe = zielContainerId === "root" ? null : schema.groups.find((g) => `group-body:${g.id}` === zielContainerId) ?? null;
    if (zielContainerId !== "root" && !zielGruppe) return;

    const zielIds: string[] =
      zielContainerId === "root"
        ? rootItemIds.filter((rid) => rid !== `field:${fieldId}`)
        : gruppenFelder(zielGruppe!.key)
            .filter((f) => f.id !== fieldId)
            .map((f) => `field:${f.id}`);
    zielIds.splice(Math.min(zielIndex, zielIds.length), 0, `field:${fieldId}`);

    try {
      await Promise.all(
        zielIds.map((rid, i) => {
          if (rid.startsWith("group:")) {
            const gid = rid.slice("group:".length);
            const aktuelle = schema.groups.find((g) => g.id === gid)!;
            return aktuelle.reihenfolge === i ? null : updateGroupMutation.mutateAsync({ groupId: gid, body: { reihenfolge: i } });
          }
          const fid = rid.slice("field:".length);
          const istVerschobenes = fid === fieldId;
          const aktuelles = istVerschobenes ? feld : schema.fields.find((f) => f.id === fid)!;
          const neueGruppeKey = zielGruppe?.key ?? null;
          const aendertSich = istVerschobenes ? aktuelles.group_key !== neueGruppeKey || aktuelles.reihenfolge !== i : aktuelles.reihenfolge !== i;
          if (!aendertSich) return null;
          return updateFieldMutation.mutateAsync({
            fieldId: fid,
            body: istVerschobenes ? { group_key: neueGruppeKey, reihenfolge: i } : { reihenfolge: i },
          });
        }),
      );
      invalidate();
    } catch {
      // Fehler wurde bereits ueber die Mutation-onError-Handler gesetzt.
    }
  }

  async function gruppeVerschieben(groupId: string, zielIndex: number) {
    const zielIds = rootItemIds.filter((rid) => rid !== `group:${groupId}`);
    zielIds.splice(Math.min(zielIndex, zielIds.length), 0, `group:${groupId}`);
    try {
      await Promise.all(
        zielIds.map((rid, i) => {
          if (rid.startsWith("group:")) {
            const gid = rid.slice("group:".length);
            const aktuelle = schema.groups.find((g) => g.id === gid)!;
            return aktuelle.reihenfolge === i ? null : updateGroupMutation.mutateAsync({ groupId: gid, body: { reihenfolge: i } });
          }
          const fid = rid.slice("field:".length);
          const aktuelles = schema.fields.find((f) => f.id === fid)!;
          return aktuelles.reihenfolge === i ? null : updateFieldMutation.mutateAsync({ fieldId: fid, body: { reihenfolge: i } });
        }),
      );
      invalidate();
    } catch {
      // Fehler wurde bereits ueber die Mutation-onError-Handler gesetzt.
    }
  }

  function handleDragStart(event: DragStartEvent) {
    setAktivId(String(event.active.id));
  }

  async function handleDragEnd(event: DragEndEvent) {
    setAktivId(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    if (activeId.startsWith("struktur:")) {
      const { containerId, index } = aufloesen(overId);
      // Abschnitt/Unterformular koennen nicht in einer anderen Gruppe
      // liegen -- landet man ueber einem Gruppen-Innenraum, faellt die
      // Position auf "Ende der Wurzel-Liste" zurueck statt den Drop zu
      // verwerfen (fuehlt sich beim Ziehen sonst wie ein Bug an).
      const zielIndex = containerId === "root" ? index : rootEntries.length;
      await gruppeEinfuegen(activeId === "struktur:unterformular", zielIndex);
      return;
    }
    if (activeId.startsWith("palette:")) {
      const typ = activeId.slice("palette:".length) as FormFeldTyp;
      const { containerId, index } = aufloesen(overId);
      await feldEinfuegen(typ, containerId, index);
      return;
    }
    if (activeId.startsWith("field:")) {
      const fieldId = activeId.slice("field:".length);
      const { containerId, index } = aufloesen(overId);
      await feldVerschieben(fieldId, containerId, index);
      return;
    }
    if (activeId.startsWith("group:")) {
      const { containerId, index } = aufloesen(overId);
      if (containerId !== "root") return; // Gruppen koennen nicht verschachtelt werden
      await gruppeVerschieben(activeId.slice("group:".length), index);
    }
  }

  const ausgewaehltesFeld = ausgewaehlt?.art === "feld" ? schema.fields.find((f) => f.id === ausgewaehlt.id) ?? null : null;
  const ausgewaehlteGruppe = ausgewaehlt?.art === "gruppe" ? schema.groups.find((g) => g.id === ausgewaehlt.id) ?? null : null;
  const unterformularGruppe = unterformularGruppeId ? schema.groups.find((g) => g.id === unterformularGruppeId) ?? null : null;

  return (
    // Durchbricht das mx-auto max-w-2xl der Feld-App-Shell (FeldLayout.tsx)
    // -- die ist auf schmale, mobile Listen-Seiten ausgelegt, der WYSIWYG-
    // Builder mit drei Spalten braucht dagegen die volle Breite. Betrifft
    // bewusst nur diesen Tab, nicht die restlichen Feld-App-Seiten. Ueber
    // negative Margins statt left-1/2 + transform: dnd-kit's DragOverlay
    // ist NICHT in einem Portal (position:fixed, inline im Baum) -- ein
    // transform auf einem Vorfahren macht diesen zum Containing-Block fuer
    // position:fixed und hat den Overlay weit vom Cursor weg gerissen.
    <div className={imOffice ? "space-y-2" : "mx-[calc(50%-50vw)] w-screen max-w-none space-y-2 px-3 sm:px-6"}>
      {!imOffice && <p className="mx-auto max-w-[1400px] text-meta font-bold text-label2">Formular</p>}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className={`flex gap-4 card-ap ${imOffice ? "" : "mx-auto max-w-[1400px]"}`} style={{ minHeight: 520 }}>
          <div className="p-3">
            <FeldTypPalette />
          </div>
          <div className="max-h-[70vh] flex-1 overflow-y-auto py-3">
            <Canvas
              rootEntries={rootEntries}
              rootItemIds={rootItemIds}
              gruppenFelder={gruppenFelder}
              ausgewaehlt={ausgewaehlt}
              onSelectFeld={(id) => setAusgewaehlt({ art: "feld", id })}
              onSelectGruppe={(id) => setAusgewaehlt({ art: "gruppe", id })}
              onUnterformularOeffnen={(gruppe) => setUnterformularGruppeId(gruppe.id)}
            />
          </div>
          <div className="w-72 shrink-0 border-l border-sep">
            {ausgewaehltesFeld ? (
              <InspectorFeld
                key={ausgewaehltesFeld.id}
                feld={ausgewaehltesFeld}
                regelnAnzahl={regelnAnzahl(ausgewaehltesFeld.key)}
                onRegelnOeffnen={() => onRegelnOeffnen({ key: ausgewaehltesFeld.key, label: ausgewaehltesFeld.label.de ?? ausgewaehltesFeld.key })}
                onLabelSpeichern={(label) => updateFieldMutation.mutate({ fieldId: ausgewaehltesFeld.id, body: { label: { de: label } } }, { onSuccess: invalidate })}
                onPflichtfeldToggle={() =>
                  updateFieldMutation.mutate(
                    { fieldId: ausgewaehltesFeld.id, body: { pflichtfeld: !ausgewaehltesFeld.pflichtfeld } },
                    { onSuccess: invalidate },
                  )
                }
                onLoeschen={() => deleteFieldMutation.mutate(ausgewaehltesFeld.id)}
                planSymbole={planSymbole ?? []}
                onSymbolIdsSpeichern={(ids) =>
                  updateFieldMutation.mutate(
                    { fieldId: ausgewaehltesFeld.id, body: { optionen: { ...ausgewaehltesFeld.optionen, symbol_ids: ids } } },
                    { onSuccess: invalidate },
                  )
                }
                onGrenzwerteSpeichern={(min, max) => {
                  // Leere Grenzen komplett entfernen statt null zu speichern, damit validation sauber bleibt.
                  const { warn_min: _a, warn_max: _b, ...rest } = ausgewaehltesFeld.validation;
                  updateFieldMutation.mutate(
                    {
                      fieldId: ausgewaehltesFeld.id,
                      body: { validation: { ...rest, ...(min !== null ? { warn_min: min } : {}), ...(max !== null ? { warn_max: max } : {}) } },
                    },
                    { onSuccess: invalidate },
                  );
                }}
              />
            ) : ausgewaehlteGruppe ? (
              <InspectorGruppe
                key={ausgewaehlteGruppe.id}
                gruppe={ausgewaehlteGruppe}
                regelnAnzahl={regelnAnzahl(ausgewaehlteGruppe.key)}
                onRegelnOeffnen={() => onRegelnOeffnen({ key: ausgewaehlteGruppe.key, label: ausgewaehlteGruppe.label.de ?? ausgewaehlteGruppe.key })}
                onLabelSpeichern={(label) =>
                  updateGroupMutation.mutate({ groupId: ausgewaehlteGruppe.id, body: { label: { de: label } } }, { onSuccess: invalidate })
                }
                onMinMaxSpeichern={(minItems, maxItems) =>
                  updateGroupMutation.mutate(
                    { groupId: ausgewaehlteGruppe.id, body: { min_items: minItems, max_items: maxItems } },
                    { onSuccess: invalidate },
                  )
                }
                onJeAnlageSpeichern={(wert) =>
                  updateGroupMutation.mutate({ groupId: ausgewaehlteGruppe.id, body: { je_anlage: wert } }, { onSuccess: invalidate })
                }
                onLoeschen={() => deleteGroupMutation.mutate(ausgewaehlteGruppe.id)}
              />
            ) : (
              <InspectorLeer />
            )}
          </div>
        </div>
        <DragOverlay>
          {aktivId?.startsWith("struktur:") && (
            <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-fliess text-label shadow-lg">
              {aktivId === "struktur:unterformular" ? "Unterformular" : "Abschnitt"}
            </div>
          )}
          {aktivId?.startsWith("palette:") && (
            <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-fliess text-label shadow-lg">
              {FELD_TYP_LABEL[aktivId.slice("palette:".length) as FormFeldTyp]}
            </div>
          )}
          {aktivId?.startsWith("field:") &&
            (() => {
              const f = schema.fields.find((x) => x.id === aktivId.slice("field:".length));
              return f ? <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-fliess text-label shadow-lg">{f.label.de ?? f.key}</div> : null;
            })()}
          {aktivId?.startsWith("group:") &&
            (() => {
              const g = schema.groups.find((x) => x.id === aktivId.slice("group:".length));
              return g ? (
                <div className="border rounded-[var(--radius-ap-md)] border-tint bg-card px-3 py-2 text-sekundaer font-semibold text-label shadow-lg">{g.label.de ?? g.key}</div>
              ) : null;
            })()}
        </DragOverlay>
      </DndContext>

      {unterformularGruppe && (
        <UnterformularPanel
          gruppe={unterformularGruppe}
          felder={gruppenFelder(unterformularGruppe.key)}
          regelnAnzahl={regelnAnzahl}
          onRegelnOeffnen={onRegelnOeffnen}
          onClose={() => setUnterformularGruppeId(null)}
          versatzRechtsPx={regelnPanelOffen ? REGELN_PANEL_BREITE_PX : 0}
          onFeldEinfuegen={(typ, index) => feldEinfuegen(typ, `group-body:${unterformularGruppe.id}`, index)}
          onFeldVerschieben={(fieldId, index) => feldVerschieben(fieldId, `group-body:${unterformularGruppe.id}`, index)}
          onFeldLoeschen={(fieldId) => deleteFieldMutation.mutate(fieldId)}
        />
      )}
    </div>
  );
}
