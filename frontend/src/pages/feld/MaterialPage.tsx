import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, Hash, Package, Plus, SearchX, Tag as TagIcon, Trash2, TriangleAlert, Truck } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { angeboteApi, anlagenApi, bestellungenApi, lieferantenApi, materialApi, materialBedarfeApi, tagsApi } from "../../api/endpoints";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { formatDatum } from "../../utils/format";
import { istModulAktiv } from "../../utils/module";
import { istUnterbestand } from "../../utils/geschaeft";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import type { Anlage, AnlagenObjekttyp, BestellungStatus, Material, MaterialBedarfZweck, Tag } from "../../types";
import { FehlerZustand } from "../../components/FehlerZustand";
import { useBestaetigung } from "../../components/ConfirmDialog";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { Feld, FELD_KLASSE, NEU_BUTTON_KLASSE } from "../../components/FormularFeld";
import { Select } from "../../components/apple/Select";
import { FilterChip } from "../../components/apple/FilterChip";
import { SegmentedControl } from "../../components/apple/SegmentedControl";
import { StatusPille } from "../../components/apple/StatusPille";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";
import { AktionsMenue } from "../../components/AktionsMenue";

type MaterialTab = "material" | "bestellwesen";

const BESTELLUNG_STATUS_LABEL: Record<BestellungStatus, string> = {
  entwurf: "Entwurf",
  bestellt: "Bestellt",
  eingegangen: "Eingegangen",
};

const OBJEKTTYP_LABEL: Record<AnlagenObjekttyp, string> = {
  kundenanlage: "Kundenanlage",
  fahrzeug: "Fahrzeug",
  lager: "Lager",
  baustelle: "Baustelle",
};

export function MaterialZeile({
  material,
  lagerorte,
  lieferantName,
  tags,
}: {
  material: Material;
  lagerorte: Anlage[];
  lieferantName?: string;
  tags: Tag[];
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editingLagerId, setEditingLagerId] = useState<string | null>(null);
  const [neueMenge, setNeueMenge] = useState("");
  const [zeigeUmlagern, setZeigeUmlagern] = useState(false);
  const [umlagernVon, setUmlagernVon] = useState("");
  const [umlagernNach, setUmlagernNach] = useState("");
  const [umlagernMenge, setUmlagernMenge] = useState("");

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["material"] });
    queryClient.invalidateQueries({ queryKey: ["stories"] });
  };

  const bestandSetzenMutation = useMutation({
    meta: { erfolg: "Gespeichert" },
    mutationFn: (lagerId: string) => materialApi.bestandSetzen(material.id, lagerId, neueMenge),
    onSuccess: () => {
      setEditingLagerId(null);
      invalidate();
    },
  });

  const umlagernMutation = useMutation({
    mutationFn: () => materialApi.umlagern(material.id, umlagernVon, umlagernNach, umlagernMenge),
    onSuccess: () => {
      setZeigeUmlagern(false);
      setUmlagernVon("");
      setUmlagernNach("");
      setUmlagernMenge("");
      invalidate();
    },
  });

  return (
    <div className="card-interactive card-ap p-3">
      <div className="flex items-center justify-between">
        <button
          onClick={() => navigate(`/material/${material.id}`)}
          className="btn-touch text-left"
        >
          <div className="text-fliess font-medium text-label underline-offset-2 hover:underline ">
            {material.bezeichnung}
          </div>
          <div
            className={`text-meta ${
              istUnterbestand(material)
                ? "font-semibold text-st-fehlt "
                : "text-label2"
            }`}
          >
            Gesamt: {material.bestand_gesamt} {material.einheit} (Mindestbestand {material.mindestbestand})
          </div>
          {material.artikelnummer && (
            <div className="text-meta text-label2">Art.-Nr. {material.artikelnummer}</div>
          )}
          {material.einzelpreis && (
            <div className="text-sekundaer text-label2">
              {material.einzelpreis} EUR/Einheit{lieferantName ? ` · ${lieferantName}` : ""}
            </div>
          )}
          {!material.einzelpreis && lieferantName && (
            <div className="text-sekundaer text-label2">{lieferantName}</div>
          )}
          {tags.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {tags.map((t) => (
                <span
                  key={t.id}
                  className="border rounded-[var(--radius-ap-pill)] border-sep px-1.5 py-0.5 text-meta text-label"
                >
                  #{t.label}
                </span>
              ))}
            </div>
          )}
        </button>
        {lagerorte.length > 1 && (
          <button
            onClick={() => setZeigeUmlagern((v) => !v)}
            className="btn-touch text-sekundaer font-medium text-tint "
          >
            {zeigeUmlagern ? "Abbrechen" : "Umlagern"}
          </button>
        )}
      </div>

      <div className="mt-2 space-y-1 border-t border-sep pt-2 ">
        {material.bestaende.map((b) => (
          <div key={b.lager_id} className="flex items-center justify-between text-sekundaer">
            <span className="text-label">{b.lager_bezeichnung}</span>
            {editingLagerId === b.lager_id ? (
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={neueMenge}
                  onChange={(e) => setNeueMenge(e.target.value)}
                  className="field-ap w-16 px-1 py-0.5"
                />
                <button
                  onClick={() => bestandSetzenMutation.mutate(b.lager_id)}
                  disabled={bestandSetzenMutation.isPending}
                  className="btn-touch rounded-xs btn-ap-primary px-2 py-0.5"
                >
                  ✓
                </button>
                <button
                  onClick={() => setEditingLagerId(null)}
                  className="btn-touch text-label2"
                >
                  ✕
                </button>
              </span>
            ) : (
              <button
                onClick={() => {
                  setEditingLagerId(b.lager_id);
                  setNeueMenge(b.menge);
                }}
                className="btn-touch font-medium text-label underline-offset-2 hover:underline "
              >
                {b.menge} {material.einheit}
              </button>
            )}
          </div>
        ))}
      </div>

      {zeigeUmlagern && (
        <div className="mt-2 space-y-2 border rounded-[var(--radius-ap-md)] border-sepstrong p-2">
          <div className="grid grid-cols-2 gap-2">
            <Select
              className="w-auto"
              value={umlagernVon}
              onChange={(e) => setUmlagernVon(e.target.value)}
              groesse="kompakt"
            >
              <option value="">Von…</option>
              {lagerorte.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.bezeichnung}
                </option>
              ))}
            </Select>
            <Select
              className="w-auto"
              value={umlagernNach}
              onChange={(e) => setUmlagernNach(e.target.value)}
              groesse="kompakt"
            >
              <option value="">Nach…</option>
              {lagerorte.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.bezeichnung}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex gap-2">
            <input
              type="number"
              step="0.01"
              placeholder="Menge"
              value={umlagernMenge}
              onChange={(e) => setUmlagernMenge(e.target.value)}
              className="flex-1 border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1 text-sekundaer text-label"
            />
            <button
              disabled={
                !umlagernVon || !umlagernNach || umlagernVon === umlagernNach || !umlagernMenge || umlagernMutation.isPending
              }
              onClick={() => umlagernMutation.mutate()}
              className="btn-touch shrink-0 rounded-md btn-ap-primary px-3 py-1 text-sekundaer font-medium disabled:opacity-50"
            >
              Umlagern
            </button>
          </div>
          {umlagernMutation.isError && (
            <p className="text-sekundaer text-st-fehlt ">
              {umlagernMutation.error instanceof ApiError
                ? umlagernMutation.error.message
                : "Verbindung fehlgeschlagen — bitte erneut versuchen."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function LagerorteVerwaltung({ lagerorte }: { lagerorte: Anlage[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [bezeichnung, setBezeichnung] = useState("");
  const [objekttyp, setObjekttyp] = useState<AnlagenObjekttyp>("fahrzeug");

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => anlagenApi.create({ bezeichnung, objekttyp }),
    onSuccess: () => {
      setShowForm(false);
      setBezeichnung("");
      queryClient.invalidateQueries({ queryKey: ["lagerorte"] });
    },
  });

  return (
    <div className="card-ap p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-fliess font-semibold text-label2">Fahrzeuge & Lagerorte</h2>
        <button
          onClick={() => setShowForm(true)}
          className="btn-touch text-sekundaer font-medium text-tint "
        >
          + Neuer Eintrag
        </button>
      </div>

      {lagerorte.length === 0 ? (
        <p className="mt-2 text-sekundaer text-label2">Noch keine weiteren Lagerorte.</p>
      ) : (
        <div className="mt-2 space-y-1">
          {lagerorte.map((l) => (
            <button
              key={l.id}
              onClick={() => navigate(`/anlagen/${l.id}`)}
              className="card-interactive btn-touch flex w-full items-center justify-between rounded-md bg-fill px-2 py-1.5 text-left text-sekundaer"
            >
              <span className="text-label">{l.bezeichnung}</span>
              <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                {OBJEKTTYP_LABEL[l.objekttyp]}
              </span>
            </button>
          ))}
        </div>
      )}

      <AnlegenPanel offen={showForm} titel="Neuer Lagerort" onClose={() => setShowForm(false)}>
        <div className="space-y-2 p-4">
          <input
            value={bezeichnung}
            onChange={(e) => setBezeichnung(e.target.value)}
            placeholder="Bezeichnung (z.B. Transporter VW)"
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
          <Select
            value={objekttyp}
            onChange={(e) => setObjekttyp(e.target.value as AnlagenObjekttyp)}
          >
            <option value="fahrzeug">Fahrzeug</option>
            <option value="lager">Lager</option>
            <option value="baustelle">Baustelle</option>
          </Select>
          <p className="text-sekundaer text-label2">
            Jedes Fahrzeug/Lager ist automatisch ein eigener Lagerort für Material – keine Kunde-
            Zuordnung nötig.
          </p>
          <button
            disabled={!bezeichnung || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
          >
            Anlegen
          </button>
        </div>
      </AnlegenPanel>
    </div>
  );
}

/** Eigenstaendige Material-/Lagerverwaltung -- vormals die Tabs "material"
 * und "bestellwesen" in der aufgeteilten GeschaeftPage. Kunden haben ihre
 * eigene Seite (KundenPage), Rechnungen/Angebote ihre bestehenden. */
const BESTELLUNG_STATUS_TOKEN = { entwurf: "geplant", bestellt: "arbeit", eingegangen: "erledigt" } as const;

/** `nurBestellwesen`: Office-Materialseite (office/material) zeigt die Liste
 * selbst und bettet hier nur den Bestellwesen-Tab ein. */
export function MaterialPage({ nurBestellwesen = false }: { nurBestellwesen?: boolean } = {}) {
  const uid = useId();
  const bestaetigen = useBestaetigung();
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const materialAktiv = istModulAktiv(currentUser, "material");

  const [tab, setTab] = useState<MaterialTab>(nurBestellwesen ? "bestellwesen" : "material");
  const [showForm, setShowForm] = useState(false);
  const [materialForm, setMaterialForm] = useState({
    bezeichnung: "",
    einheit: "Stk",
    menge: "0",
    lagerId: "",
    mindestbestand: "0",
    einzelpreis: "",
    lieferantId: "",
  });
  const [bedarfZweck, setBedarfZweck] = useState<MaterialBedarfZweck>("bestellung");
  const [ausgewaehlteBedarfe, setAusgewaehlteBedarfe] = useState<Set<string>>(new Set());
  const [bestellLieferantId, setBestellLieferantId] = useState("");
  const [bestellLiefertermin, setBestellLiefertermin] = useState("");
  const [showLieferantForm, setShowLieferantForm] = useState(false);
  const [lieferantName, setLieferantName] = useState("");
  const [lieferantNameFehler, setLieferantNameFehler] = useState<string | null>(null);
  const [lieferantEmail, setLieferantEmail] = useState("");

  const bestellwesenAktiv = tab === "bestellwesen" && materialAktiv;

  const { data: material, isLoading: materialLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["material"],
    queryFn: () => materialApi.list(),
    enabled: materialAktiv,
  });
  const { data: alleAnlagen } = useQuery({
    queryKey: ["lagerorte"],
    queryFn: () => anlagenApi.list(),
    enabled: tab === "material" && materialAktiv,
  });
  const lagerorte = (alleAnlagen ?? []).filter((a) => a.objekttyp !== "kundenanlage");
  const { data: materialTags } = useQuery({
    queryKey: ["tags"],
    queryFn: tagsApi.list,
    enabled: materialAktiv,
  });

  const { data: offeneBedarfe } = useQuery({
    queryKey: ["material-bedarfe", "offen", bedarfZweck],
    queryFn: () => materialBedarfeApi.list({ status: "offen", zweck: bedarfZweck }),
    enabled: bestellwesenAktiv,
  });
  const { data: bestellungen } = useQuery({
    queryKey: ["bestellungen"],
    queryFn: () => bestellungenApi.list(),
    enabled: bestellwesenAktiv,
  });
  const { data: lieferanten } = useQuery({
    queryKey: ["lieferanten"],
    queryFn: () => lieferantenApi.list(),
    enabled: bestellwesenAktiv || (tab === "material" && materialAktiv),
  });

  const materialFelder = useMemo<FilterFeld<Material>[]>(
    () => [
      { key: "bezeichnung", label: "Bezeichnung", typ: "text", icon: Package, wert: (m) => m.bezeichnung },
      { key: "artikelnummer", label: "Art.-Nr.", typ: "text", icon: Hash, wert: (m) => m.artikelnummer },
      {
        key: "lieferant",
        label: "Lieferant",
        typ: "verknuepfung",
        icon: Truck,
        wert: (m) => m.lieferant_id,
        optionen: (lieferanten ?? []).map((l) => ({ wert: l.id, label: l.name })),
      },
      {
        key: "tag",
        label: "Tag",
        typ: "liste",
        icon: TagIcon,
        wert: (m) => m.tag_ids,
        optionen: (materialTags ?? []).map((t) => ({ wert: t.id, label: `#${t.label}` })),
      },
      { key: "bestand", label: "Bestand", typ: "zahl", icon: Boxes, wert: (m) => Number(m.bestand_gesamt) },
      { key: "unterbestand", label: "Unterbestand", typ: "janein", icon: TriangleAlert, wert: (m) => istUnterbestand(m) },
    ],
    [lieferanten, materialTags],
  );
  const filterZustand = useFilterZustand({ felder: materialFelder });
  const materialGefiltert = sucheAnwenden(
    filterAnwenden(material ?? [], filterZustand.bedingungen, materialFelder),
    filterZustand.sucheVerzoegert,
    (m) => `${m.bezeichnung} ${m.artikelnummer ?? ""}`,
  );

  useEffect(() => {
    setAusgewaehlteBedarfe(new Set());
  }, [bedarfZweck]);

  const toggleBedarf = (id: string) =>
    setAusgewaehlteBedarfe((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const bestellungErstellenMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      bestellungenApi.createFromBedarfe(Array.from(ausgewaehlteBedarfe), bestellLieferantId || undefined, undefined, bestellLiefertermin || undefined),
    onSuccess: (bestellung) => {
      setAusgewaehlteBedarfe(new Set());
      setBestellLiefertermin("");
      queryClient.invalidateQueries({ queryKey: ["material-bedarfe", "offen", "bestellung"] });
      queryClient.invalidateQueries({ queryKey: ["bestellungen"] });
      queryClient.invalidateQueries({ queryKey: ["projekt-zeitplan"] });
      navigate(`/bestellungen/${bestellung.id}`);
    },
  });

  const angebotAusBedarfenMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => angeboteApi.createFromMaterialBedarfe(Array.from(ausgewaehlteBedarfe)),
    onSuccess: (angebot) => {
      setAusgewaehlteBedarfe(new Set());
      queryClient.invalidateQueries({ queryKey: ["material-bedarfe", "offen", "angebot"] });
      navigate(`/angebote/${angebot.id}`);
    },
  });

  const createLieferantMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => lieferantenApi.create({ name: lieferantName, email: lieferantEmail || undefined }),
    onSuccess: () => {
      setLieferantName("");
      setLieferantEmail("");
      setShowLieferantForm(false);
      queryClient.invalidateQueries({ queryKey: ["lieferanten"] });
    },
  });

  const deleteLieferantMutation = useMutation({
    meta: { erfolg: "Gelöscht" },
    mutationFn: (id: string) => lieferantenApi.remove(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lieferanten"] }),
  });

  const kannLieferantenLoeschen = currentUser?.role === "loesch_operativ";

  const createMaterialMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      materialApi.create({
        bezeichnung: materialForm.bezeichnung,
        einheit: materialForm.einheit,
        menge: materialForm.menge,
        lager_id: materialForm.lagerId || undefined,
        mindestbestand: materialForm.mindestbestand,
        einzelpreis: materialForm.einzelpreis || undefined,
        lieferant_id: materialForm.lieferantId || undefined,
      }),
    onSuccess: () => {
      setShowForm(false);
      setMaterialForm({
        bezeichnung: "",
        einheit: "Stk",
        menge: "0",
        lagerId: "",
        mindestbestand: "0",
        einzelpreis: "",
        lieferantId: "",
      });
      queryClient.invalidateQueries({ queryKey: ["material"] });
      queryClient.invalidateQueries({ queryKey: ["stories"] });
    },
  });

  return (
    // Mit nurBestellwesen (Office) bleibt der Rahmen wie er war; der Feld-Aufbau gilt nur für die ganze Seite.
    <div className={nurBestellwesen ? "space-y-4" : "space-y-4 px-1"}>
      {!nurBestellwesen && (
        <FeldSeitenkopf
          titel="Material"
          aktionen={tab === "material" ? <RundKnopf icon={Plus} label="Neues Material" onClick={() => setShowForm(true)} primaer /> : undefined}
        />
      )}

      {!nurBestellwesen && (
        <div role="group" aria-label="Bereich" className="flex gap-2">
          {(
            [
              { wert: "material", label: "Material" },
              { wert: "bestellwesen", label: "Bestellwesen" },
            ] as const
          ).map((o) => (
            <FilterChip
              key={o.wert}
              groesse="feld"
              label={o.label}
              aktiv={tab === o.wert}
              onClick={() => {
                setTab(o.wert);
                setShowForm(false);
              }}
            />
          ))}
        </div>
      )}

      <AnlegenPanel offen={showForm} titel="Neues Material" onClose={() => setShowForm(false)}>
        <div className="space-y-3 p-4">
          <input
            value={materialForm.bezeichnung}
            onChange={(e) => setMaterialForm({ ...materialForm, bezeichnung: e.target.value })}
            placeholder="Bezeichnung"
            className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer text-label2">Einheit</label>
              <input id={`${uid}-0`}
                value={materialForm.einheit}
                onChange={(e) => setMaterialForm({ ...materialForm, einheit: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-1`} className="mb-1 block text-sekundaer text-label2">
                Einzelpreis (EUR, optional)
              </label>
              <input id={`${uid}-1`}
                type="number"
                step="0.01"
                value={materialForm.einzelpreis}
                onChange={(e) => setMaterialForm({ ...materialForm, einzelpreis: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-2`} className="mb-1 block text-meta text-label2">Anfangsbestand</label>
              <input id={`${uid}-2`}
                type="number"
                step="0.01"
                value={materialForm.menge}
                onChange={(e) => setMaterialForm({ ...materialForm, menge: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-3`} className="mb-1 block text-meta text-label2">Mindestbestand</label>
              <input id={`${uid}-3`}
                type="number"
                step="0.01"
                value={materialForm.mindestbestand}
                onChange={(e) => setMaterialForm({ ...materialForm, mindestbestand: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor={`${uid}-4`} className="mb-1 block text-meta text-label2">
                Standard-Lieferant (optional)
              </label>
              <Select id={`${uid}-4`}
                value={materialForm.lieferantId}
                onChange={(e) => setMaterialForm({ ...materialForm, lieferantId: e.target.value })}
              >
                <option value="">Kein Lieferant hinterlegt</option>
                {(lieferanten ?? []).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="col-span-2">
              <label htmlFor={`${uid}-5`} className="mb-1 block text-meta text-label2">
                Lagerort für Anfangsbestand
              </label>
              <Select id={`${uid}-5`}
                value={materialForm.lagerId}
                onChange={(e) => setMaterialForm({ ...materialForm, lagerId: e.target.value })}
              >
                <option value="">Zentrallager (Standard)</option>
                {lagerorte
                  .filter((l) => l.objekttyp !== "kundenanlage")
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.bezeichnung}
                    </option>
                  ))}
              </Select>
            </div>
          </div>
          <button
            disabled={!materialForm.bezeichnung || createMaterialMutation.isPending}
            onClick={() => createMaterialMutation.mutate()}
            className="btn-touch w-full rounded-md btn-ap-primary px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
          >
            Anlegen
          </button>
        </div>
      </AnlegenPanel>

      {tab === "material" && (
        <div className="space-y-2">
          <LagerorteVerwaltung lagerorte={lagerorte.filter((l) => l.objekttyp !== "lager" || l.bezeichnung !== "Zentrallager")} />

          {(material ?? []).length > 0 && (
            <FilterLeiste
              felder={materialFelder}
              zustand={filterZustand}
              suchPlatzhalter="Suche nach Bezeichnung oder Artikelnummer…"
            />
          )}

          {materialLoading ? (
            <SkeletonList count={3} />
          ) : ladeFehler && !material ? (
            <FehlerZustand fehler={ladeFehler} was="Das Material" onErneut={() => void neuLaden()} />
          ) : (material ?? []).length === 0 ? (
            <EmptyState
              icon={Package}
              text="Noch kein Material erfasst. Lege Material an, um Bestände und Mindestmengen zu verfolgen."
              action={
                <button type="button" onClick={() => setShowForm(true)} className="btn-touch btn-ap px-4">
                  + Neues Material
                </button>
              }
            />
          ) : materialGefiltert.length === 0 ? (
            <EmptyState
              icon={SearchX}
              text={
                filterZustand.bedingungen.length > 0 || !filterZustand.sucheVerzoegert
                  ? "Keine Treffer für diese Filter"
                  : `Nichts gefunden für „${filterZustand.sucheVerzoegert}"`
              }
              action={
                <button type="button" onClick={filterZustand.zuruecksetzen} className="btn-touch btn-ap px-4">
                  Filter zurücksetzen
                </button>
              }
            />
          ) : (
            materialGefiltert.map((m) => (
              <MaterialZeile
                key={m.id}
                material={m}
                lagerorte={lagerorte}
                lieferantName={lieferanten?.find((l) => l.id === m.lieferant_id)?.name}
                tags={(materialTags ?? []).filter((t) => m.tag_ids.includes(t.id))}
              />
            ))
          )}
        </div>
      )}

      {tab === "bestellwesen" && (
        <div className="space-y-4">
          <div className="card-ap p-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className={nurBestellwesen ? "text-karte font-semibold text-label" : "text-fliess font-semibold text-label2"}>Lieferanten</h2>
              <button onClick={() => setShowLieferantForm(true)} className={nurBestellwesen ? "btn-ap" : NEU_BUTTON_KLASSE}>
                {nurBestellwesen ? "Neuer Lieferant" : "+ Neuer Lieferant"}
              </button>
            </div>
            <AnlegenPanel offen={showLieferantForm} titel="Neuer Lieferant" onClose={() => setShowLieferantForm(false)}>
              <form
                noValidate
                className="space-y-3 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!lieferantName.trim()) {
                    setLieferantNameFehler("Bitte einen Namen eingeben.");
                    return;
                  }
                  setLieferantNameFehler(null);
                  createLieferantMutation.mutate();
                }}
              >
                <Feld label="Name" pflicht fehler={lieferantNameFehler}>
                  {(p) => <input {...p} autoFocus value={lieferantName} onChange={(e) => setLieferantName(e.target.value)} className={FELD_KLASSE} />}
                </Feld>
                <Feld label="E-Mail (optional)">
                  {(p) => <input {...p} type="email" value={lieferantEmail} onChange={(e) => setLieferantEmail(e.target.value)} className={FELD_KLASSE} />}
                </Feld>
                <button type="submit" disabled={createLieferantMutation.isPending} className="btn-touch btn-ap-primary w-full rounded-md py-2 text-sekundaer font-medium">
                  Anlegen
                </button>
              </form>
            </AnlegenPanel>
            {(lieferanten ?? []).length === 0 ? (
              <p className="text-sekundaer text-label2">Noch keine Lieferanten angelegt.</p>
            ) : (
              <div className="space-y-1">
                {lieferanten!.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-md bg-fill px-2 py-1.5 text-fliess"
                  >
                    <div>
                      <span className="text-label">{l.name}</span>
                      {l.email && <span className="ml-2 text-sekundaer text-label2">{l.email}</span>}
                    </div>
                    {kannLieferantenLoeschen && (
                      <AktionsMenue
                        label={`Aktionen für ${l.name}`}
                        eintraege={[
                          {
                            label: "Löschen",
                            icon: Trash2,
                            destruktiv: true,
                            disabled: deleteLieferantMutation.isPending,
                            onClick: async () => {
                              if (await bestaetigen({ titel: `Lieferant "${l.name}" löschen?`, bestaetigenLabel: "Löschen" })) {
                                deleteLieferantMutation.mutate(l.id);
                              }
                            },
                          },
                        ]}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-ap p-3">
            <h2 className={`mb-2 ${nurBestellwesen ? "text-karte font-semibold text-label" : "text-fliess font-semibold text-label2"}`}>Offene Materialbedarfe</h2>
            <div className="mb-2">
              <SegmentedControl
                ariaLabel="Zweck der Materialbedarfe"
                groesse={nurBestellwesen ? undefined : "touch"}
                volleBreite={!nurBestellwesen}
                optionen={[
                  { wert: "bestellung", label: "Zur Bestellung" },
                  { wert: "angebot", label: "Für Angebot" },
                ]}
                wert={bedarfZweck}
                onChange={setBedarfZweck}
              />
            </div>

            {(offeneBedarfe ?? []).length === 0 ? (
              <p className="text-sekundaer text-label2">Keine offenen Materialbedarfe.</p>
            ) : (
              <div className="space-y-1">
                {offeneBedarfe!.map((b) => (
                  <label
                    key={b.id}
                    className="flex items-center gap-2 rounded-md bg-fill px-2 py-1.5 text-fliess"
                  >
                    <input
                      type="checkbox"
                      checked={ausgewaehlteBedarfe.has(b.id)}
                      onChange={() => toggleBedarf(b.id)}
                      className="h-4 w-4"
                    />
                    <span className="flex-1 text-label">
                      {b.menge} {b.material_einheit} {b.material_bezeichnung}
                      <span className="ml-1.5 text-meta text-label2">
                        {b.vorgang_vorgangsnummer} · {b.kunde_name}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}

            {ausgewaehlteBedarfe.size > 0 && bedarfZweck === "bestellung" && (
              <div className="mt-2 space-y-2 border-t border-sep pt-2 ">
                <Select
                  value={bestellLieferantId}
                  onChange={(e) => setBestellLieferantId(e.target.value)}
                >
                  <option value="">Kein Lieferant hinterlegt</option>
                  {(lieferanten ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </Select>
                <label className="flex items-center justify-between gap-2 text-sekundaer text-label2">
                  Liefertermin (optional)
                  <input
                    type="date"
                    value={bestellLiefertermin}
                    onChange={(e) => setBestellLiefertermin(e.target.value)}
                    className="rounded-[var(--radius-ap-input)] border border-sep bg-card px-2 py-1 text-zeile text-label"
                  />
                </label>
                <button
                  disabled={bestellungErstellenMutation.isPending}
                  onClick={() => bestellungErstellenMutation.mutate()}
                  className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                >
                  Bestellung aus {ausgewaehlteBedarfe.size} Position(en) erstellen
                </button>
              </div>
            )}
            {ausgewaehlteBedarfe.size > 0 && bedarfZweck === "angebot" && (
              <div className="mt-2 border-t border-sep pt-2 ">
                <button
                  disabled={angebotAusBedarfenMutation.isPending}
                  onClick={() => angebotAusBedarfenMutation.mutate()}
                  className="btn-touch w-full rounded-md btn-ap-primary px-3 py-1.5 text-sekundaer font-medium disabled:opacity-50"
                >
                  Angebot aus {ausgewaehlteBedarfe.size} Position(en) erstellen
                </button>
              </div>
            )}
          </div>

          <div className="card-ap p-3">
            <h2 className={`mb-2 ${nurBestellwesen ? "text-karte font-semibold text-label" : "text-fliess font-semibold text-label2"}`}>Bestellungen</h2>
            {(bestellungen ?? []).length === 0 ? (
              <p className="text-sekundaer text-label2">Noch keine Bestellungen vorhanden.</p>
            ) : (
              <div className="space-y-1">
                {bestellungen!.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => navigate(`/bestellungen/${b.id}`)}
                    className="card-interactive btn-touch flex w-full items-center justify-between rounded-md bg-fill px-2 py-1.5 text-left text-sekundaer"
                  >
                    <span className="min-w-0 text-label">
                      {b.bestellnummer}
                      {b.liefertermin && <span className="ml-1.5 text-meta text-label2">Lieferung {formatDatum(b.liefertermin)}</span>}
                    </span>
                    {nurBestellwesen ? (
                      <StatusPille status={BESTELLUNG_STATUS_TOKEN[b.status]} label={BESTELLUNG_STATUS_LABEL[b.status]} />
                    ) : (
                      <span className="border rounded-[var(--radius-ap-pill)] border-sep px-2 py-0.5 text-meta text-label">
                        {BESTELLUNG_STATUS_LABEL[b.status]}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
