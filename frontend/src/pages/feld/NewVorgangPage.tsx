import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, ScanLine } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";

import { hauptbetreuerVon } from "../../utils/betreuung";

import {
  anlagenApi,
  auftraegeApi,
  kundenApi,
  projekteApi,
  projektAufgabenApi,
  standorteApi,
  vorgaengeApi,
} from "../../api/endpoints";
import { ApiError } from "../../api/client";
import { Sheet } from "../../components/apple/Sheet";
import { QrScanner } from "../../components/QrScanner";
import { SearchableSelect } from "../../components/SearchableSelect";
import { queueVorgang } from "../../offline/outbox";
import type { Anlage, KundeTyp, Leistungstyp, VorgangAbrechnungsart } from "../../types";
import { useAuth } from "../../context/AuthContext";
import { Select } from "../../components/apple/Select";
import { PillenAuswahl } from "../../components/feld/PillenAuswahl";
import { istOfficeHost } from "../../office/hostname";

const KUNDE_TYPEN: { value: KundeTyp; label: string }[] = [
  { value: "privat", label: "Privat" },
  { value: "gewerbe", label: "Gewerbe" },
  { value: "oeffentlich", label: "Öffentliche Hand" },
  { value: "hausverwaltung", label: "Hausverwaltung" },
];

const LEISTUNGSTYPEN: { value: Leistungstyp; label: string }[] = [
  { value: "stoerung", label: "Störung" },
  { value: "installation", label: "Installation" },
  { value: "wartung", label: "Wartung" },
  { value: "pruefung", label: "Prüfung" },
  { value: "beratung", label: "Beratung" },
  { value: "planung", label: "Planung" },
];

const ABRECHNUNGSARTEN: { value: VorgangAbrechnungsart; label: string }[] = [
  { value: "aufwand", label: "Nach Aufwand" },
  { value: "pauschale", label: "Pauschale" },
  { value: "festpreis", label: "Festpreis" },
  { value: "wartungsvertrag", label: "Wartungsvertrag" },
  { value: "gewaehrleistung", label: "Gewährleistung" },
];

import { PRIORITAET_STUFEN, prioritaetText } from "../../config/vorgangDarstellung";

const PRIORITAET_OPTIONEN = PRIORITAET_STUFEN.map((value) => ({ value, label: prioritaetText(value) }));

// Sheet-DOM-Wurzel liegt ausserhalb des <form> (Sheet.tsx portalt die Kopf-
// zeile mit den Aktionen als Geschwister statt als Vorfahre des Inhalts) --
// das HTML-Attribut form="..." verknuepft den Kopfzeilen-Button trotzdem
// mit dem Formular, ganz ohne eigenen State fuer den Submit-Klick.
const FORM_ID = "neuer-vorgang-formular";

/** "Neuer Auftrag" bzw. mit gewaehltem Auftrag (?auftrag_id) "Neuer Einsatz": frueher eigene
 * Vollbild-Route, jetzt ein Sheet (mobil von unten, Desktop/Office als 540px-Dialog). Der Server legt
 * ohne auftrag_id den Auftrag automatisch an (ein Request, auch offline ein Outbox-Eintrag).
 * Abbrechen fuehrt zurueck zur aufrufenden Seite statt zu einer fest verdrahteten Route. */
export function NewVorgangPage() {
  const uid = useId();
  // Nur die Feld-App bekommt den Mockup-Aufbau (Pillen, feste Hauptaktion); im Office bleibt das Formular wie es war.
  const feld = !istOfficeHost();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // "+ Neuer Auftrag" aus ProjektDetailPanel.tsx bzw. "+ Neuer Einsatz" aus dem Auftrag
  // verlinkt hierher mit ?projekt_id=.../?auftrag_id=..., damit der neue
  // Einsatz direkt der richtigen Ebene zugeordnet ist -- beide Felder
  // bleiben trotzdem per SearchableSelect aenderbar (siehe dort unten).
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [infoOffen, setInfoOffen] = useState(false);
  const [kundeId, setKundeId] = useState(searchParams.get("kunde_id") ?? "");
  const [projektId, setProjektId] = useState(searchParams.get("projekt_id") ?? "");
  const [auftragId, setAuftragId] = useState(searchParams.get("auftrag_id") ?? "");
  const [anlage, setAnlage] = useState<Anlage | null>(null);
  const [standortId, setStandortId] = useState(searchParams.get("standort_id") ?? "");
  const [einheit, setEinheit] = useState(searchParams.get("einheit") ?? "");
  const [weitereAnlagenIds, setWeitereAnlagenIds] = useState<Set<string>>(new Set());
  const [titel, setTitel] = useState(searchParams.get("titel") ?? "");
  const [beschreibung, setBeschreibung] = useState(searchParams.get("beschreibung") ?? "");
  // "+ Neuen Vorgang aus dieser Aufgabe anlegen" aus
  // ProjektAufgabeDetailPanel.tsx verlinkt hierher mit ?aufgabe_id=... (plus
  // vorbelegtem kunde_id/anlage_id/standort_id/titel/beschreibung) -- nach
  // erfolgreichem Anlegen wird die Aufgabe unten auf den neuen Vorgang
  // verknuepft, damit sie nicht doppelt erfasst werden muss.
  const aufgabeId = searchParams.get("aufgabe_id") ?? "";
  const vorbelegteAnlageId = searchParams.get("anlage_id") ?? "";
  const [leistungstyp, setLeistungstyp] = useState<Leistungstyp>("stoerung");
  const [abrechnungsart, setAbrechnungsart] = useState<VorgangAbrechnungsart>("aufwand");
  const [prioritaet, setPrioritaet] = useState(3);
  const [showScanner, setShowScanner] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [showNewKunde, setShowNewKunde] = useState(false);
  const [newKundeName, setNewKundeName] = useState("");
  const [newKundeTyp, setNewKundeTyp] = useState<KundeTyp | "">("");
  const [newKundeError, setNewKundeError] = useState<string | null>(null);
  const [showNewAnlage, setShowNewAnlage] = useState(false);
  const [newAnlageBezeichnung, setNewAnlageBezeichnung] = useState("");
  const [newAnlageTyp, setNewAnlageTyp] = useState("");
  const [newAnlageError, setNewAnlageError] = useState<string | null>(null);
  const [adrStrasse, setAdrStrasse] = useState("");
  const [adrPlz, setAdrPlz] = useState("");
  const [adrOrt, setAdrOrt] = useState("");

  function schliessen() {
    navigate(-1);
  }

  const { hatRecht } = useAuth();
  // Backend: /api/projekte und /api/auftraege verlangen projekte.sehen.
  const darfProjekte = hatRecht("projekte", "sehen");
  const { data: kunden } = useQuery({ queryKey: ["kunden"], queryFn: () => kundenApi.list(), enabled: hatRecht("kunden", "sehen") });
  const hauptbetreuer = hauptbetreuerVon(kunden?.find((k) => k.id === kundeId)?.betreuung);
  const { data: projekte } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list(), enabled: darfProjekte });
  const { data: auftraege } = useQuery({ queryKey: ["auftraege"], queryFn: () => auftraegeApi.list(), enabled: darfProjekte });
  const { data: anlagenListe } = useQuery({
    queryKey: ["anlagen", kundeId, "aktiv"],
    queryFn: () => anlagenApi.list(kundeId, undefined, true),
    enabled: !!kundeId,
  });
  const { data: standorteListe } = useQuery({
    queryKey: ["standorte", kundeId, "aktiv"],
    queryFn: () => standorteApi.list(kundeId, true),
    enabled: !!kundeId,
  });
  const { data: standortAnlagen } = useQuery({
    queryKey: ["anlagen", "standort", standortId, "aktiv"],
    queryFn: () => anlagenApi.list(undefined, undefined, true, standortId),
    enabled: !!standortId,
  });

  // Beim Auswaehlen eines Standorts sind dessen Anlagen zunaechst alle
  // vorausgewaehlt -- einzelne lassen sich in der Checkliste abwaehlen.
  useEffect(() => {
    setWeitereAnlagenIds(new Set((standortAnlagen ?? []).map((a) => a.id)));
  }, [standortAnlagen]);

  // Aus der Aufgabe vorbelegte Anlage erst setzbar, sobald anlagenListe (nach
  // dem vorbelegten kundeId) geladen ist -- das <select> braucht das volle
  // Anlage-Objekt, nicht nur die ID (siehe QR-Scan-Handhabung oben).
  useEffect(() => {
    if (!vorbelegteAnlageId || anlage) return;
    const gefunden = anlagenListe?.find((a) => a.id === vorbelegteAnlageId);
    if (gefunden) setAnlage(gefunden);
  }, [anlagenListe, vorbelegteAnlageId, anlage]);

  const createAnlageMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      anlagenApi.create({
        kunde_id: kundeId,
        bezeichnung: newAnlageBezeichnung,
        anlagentyp: newAnlageTyp || undefined,
      }),
    onSuccess: (neueAnlage) => {
      queryClient.invalidateQueries({ queryKey: ["anlagen", kundeId] });
      setAnlage(neueAnlage);
      setShowNewAnlage(false);
      setNewAnlageBezeichnung("");
      setNewAnlageTyp("");
      setNewAnlageError(null);
    },
    onError: (err) =>
      setNewAnlageError(err instanceof ApiError ? err.message : "Anlage konnte nicht angelegt werden"),
  });

  function handleCreateAnlage(e: FormEvent) {
    e.preventDefault();
    setNewAnlageError(null);
    if (!newAnlageBezeichnung.trim()) {
      setNewAnlageError("Bitte eine Bezeichnung eingeben");
      return;
    }
    createAnlageMutation.mutate();
  }

  const createKundeMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () =>
      kundenApi.create({ name: newKundeName, typ: newKundeTyp || undefined }),
    onSuccess: (kunde) => {
      queryClient.invalidateQueries({ queryKey: ["kunden"] });
      setKundeId(kunde.id);
      setAnlage(null);
      setShowNewKunde(false);
      setNewKundeName("");
      setNewKundeTyp("");
      setNewKundeError(null);
    },
    onError: (err) =>
      setNewKundeError(err instanceof ApiError ? err.message : "Kunde konnte nicht angelegt werden"),
  });

  function handleCreateKunde(e: FormEvent) {
    e.preventDefault();
    setNewKundeError(null);
    if (!newKundeName.trim()) {
      setNewKundeError("Bitte einen Namen eingeben");
      return;
    }
    createKundeMutation.mutate();
  }

  const createMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: async () => {
      const payload = {
        kunde_id: kundeId,
        anlage_id: anlage?.id ?? null,
        weitere_anlage_ids: Array.from(weitereAnlagenIds),
        standort_id: standortId || null,
        // Ohne Angabe belegt der Server die Einheit aus dem Auftrag vor.
        einheit: einheit.trim() || undefined,
        projekt_id: projektId || null,
        auftrag_id: auftragId || null,
        titel,
        beschreibung,
        abrechnungsart,
        leistungstyp,
        prioritaet,
        adresse:
          adrStrasse || adrPlz || adrOrt
            ? { strasse: adrStrasse || undefined, plz: adrPlz || undefined, ort: adrOrt || undefined }
            : undefined,
      };
      try {
        return { online: true as const, vorgang: await vorgaengeApi.create(payload) };
      } catch (err) {
        if (err instanceof ApiError) throw err; // echte Ablehnung, nicht queuen
        await queueVorgang(payload); // Netzwerkfehler -> offline
        return { online: false as const };
      }
    },
    onSuccess: async (result) => {
      queryClient.invalidateQueries({ queryKey: ["feed"] });
      if (result.online && aufgabeId) {
        try {
          await projektAufgabenApi.update(aufgabeId, { vorgang_id: result.vorgang.id });
          queryClient.invalidateQueries({ queryKey: ["projekt-aufgaben"] });
        } catch {
          // Vorgang ist bereits angelegt -- die Rueckverknuepfung ist rein
          // referenziell und laesst sich bei Bedarf im Aufgaben-Panel
          // manuell nachtragen, ein Fehlschlag hier darf das Anlegen nicht
          // rueckgaengig machen.
        }
      }
      if (result.online) {
        // Neuer Auftrag (Server hat ihn angelegt): auf die Auftragsseite, die bei einem
        // Einsatz flach auf den Einsatz weiterleitet; ein neuer Einsatz in bestehendem Auftrag oeffnet direkt.
        const neuerAuftragId = result.vorgang.auftrag_id;
        navigate(feld && !auftragId && neuerAuftragId ? `/auftraege/${neuerAuftragId}` : `/vorgaenge/${result.vorgang.id}`);
      } else {
        navigate("/feed");
      }
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Verbindung fehlgeschlagen — bitte erneut versuchen."),
  });

  async function handleScan(code: string) {
    setShowScanner(false);
    setScanError(null);
    try {
      const found = await anlagenApi.byQrCode(code);
      setAnlage(found);
      setKundeId(found.kunde_id ?? "");
      if (!titel) setTitel(`Vor-Ort-Termin: ${found.bezeichnung}`);
    } catch {
      setScanError(`Keine Anlage mit dem Code "${code}" gefunden.`);
    }
  }

  const [feldFehler, setFeldFehler] = useState<{ kunde?: string; titel?: string }>({});

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const neu: { kunde?: string; titel?: string } = {};
    if (!kundeId) neu.kunde = "Bitte einen Kunden auswählen.";
    if (!titel.trim()) neu.titel = "Bitte einen Titel eingeben.";
    setFeldFehler(neu);
    if (neu.kunde || neu.titel) return;
    createMutation.mutate();
  }

  return (
    <Sheet
      offen
      vollbild
      onClose={schliessen}
      titel={auftragId ? "Neuer Einsatz" : "Neuer Auftrag"}
      links={
        <button type="button" onClick={schliessen} className="text-zeile text-tint">
          Abbrechen
        </button>
      }
      rechts={
        feld ? undefined : (
          <button
            type="submit"
            form={FORM_ID}
            disabled={createMutation.isPending}
            className="text-zeile font-semibold text-tint disabled:opacity-40"
          >
            {auftragId ? "Einsatz anlegen" : "Auftrag anlegen"}
          </button>
        )
      }
      aktion={
        <button type="submit" form={FORM_ID} disabled={createMutation.isPending} className="btn-ap-primary w-full disabled:opacity-50">
          {auftragId ? "Einsatz anlegen" : "Auftrag anlegen"}
        </button>
      }
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4 p-4">
        <button
          type="button"
          onClick={() => setShowScanner(true)}
          className="btn-ap-capsule btn-ap-capsule-secondary w-full"
        >
          <ScanLine size={16} strokeWidth={2} aria-hidden="true" /> QR-Code an Anlage scannen
        </button>
        {scanError && <p className="text-fliess text-st-fehlt">{scanError}</p>}
        {anlage && (
          <div className="flex items-center justify-between rounded-[var(--radius-ap-input)] bg-tintbg p-3 text-fliess text-tint">
            <span>
              Anlage erkannt: <strong>{anlage.bezeichnung}</strong>
            </span>
            <span className="flex gap-3">
              <button type="button" onClick={() => navigate(`/anlagen/${anlage.id}`)} className="text-sekundaer underline">
                ansehen
              </button>
              <button type="button" onClick={() => setAnlage(null)} className="text-sekundaer underline">
                entfernen
              </button>
            </span>
          </div>
        )}

        {showScanner && <QrScanner onScan={handleScan} onClose={() => setShowScanner(false)} />}

        <div>
          <button
            type="button"
            onClick={() => setInfoOffen((o) => !o)}
            aria-expanded={infoOffen}
            aria-controls={`${uid}-info`}
            aria-label="Hinweise zum Anlegen"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-label2 hover:bg-fill"
          >
            <Info size={18} aria-hidden="true" />
          </button>
          {infoOffen && (
            <p id={`${uid}-info`} className="mt-1 text-sekundaer text-label2">
              Zeiterfassung startest du direkt im Einsatz; Foto-Uploads laufen ebenfalls über den
              Einsatz-Chat. Ohne Netzverbindung wird der Auftrag zwischengespeichert und synchronisiert
              sich automatisch, sobald wieder eine Verbindung besteht.
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`${uid}-0`} className="mb-1 block text-fliess font-medium text-label">
            Kunde <span aria-hidden="true" className="text-st-fehlt">*</span>
          </label>
          <Select id={`${uid}-0`}
            required
            aria-invalid={!!feldFehler.kunde}
            aria-describedby={feldFehler.kunde ? `${uid}-kunde-fehler` : undefined}
            value={kundeId}
            onChange={(e) => {
              setKundeId(e.target.value);
              setAnlage(null);
              setStandortId("");
            }}
          >
            <option value="">Bitte wählen…</option>
            {kunden?.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name} ({k.kundennummer})
              </option>
            ))}
          </Select>
          {feldFehler.kunde && (
            <p id={`${uid}-kunde-fehler`} role="alert" className="mt-1 text-sekundaer text-st-fehlt">
              {feldFehler.kunde}
            </p>
          )}
          {hauptbetreuer && (
            <p className="mt-1 text-sekundaer text-label2">Wird {hauptbetreuer.name} zugewiesen (Hauptbetreuer)</p>
          )}
          {!showNewKunde && (
            <button type="button" onClick={() => setShowNewKunde(true)} className="mt-1 text-sekundaer font-medium text-tint">
              + Neuer Kunde
            </button>
          )}
        </div>

        {showNewKunde && (
          <div className="space-y-2 rounded-[var(--radius-ap-input)] bg-fill p-3">
            <div>
              <label htmlFor={`${uid}-1`} className="mb-1 block text-fliess font-medium text-label">Name</label>
              <input id={`${uid}-1`}
                autoFocus
                value={newKundeName}
                onChange={(e) => setNewKundeName(e.target.value)}
                className="field-ap"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-2`} className="mb-1 block text-fliess font-medium text-label">Typ (optional)</label>
              <Select id={`${uid}-2`}
                value={newKundeTyp}
                onChange={(e) => setNewKundeTyp(e.target.value as KundeTyp | "")}
              >
                <option value="">Keine Angabe</option>
                {KUNDE_TYPEN.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </div>
            {newKundeError && <p className="text-fliess text-st-fehlt">{newKundeError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCreateKunde}
                disabled={createKundeMutation.isPending}
                className="btn-ap-primary flex-1"
              >
                Kunde anlegen
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewKunde(false);
                  setNewKundeError(null);
                }}
                className="btn-ap flex-1"
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}

        {kundeId && standorteListe && standorteListe.length > 0 && (
          <div>
            <label htmlFor={`${uid}-3`} className="mb-1 block text-fliess font-medium text-label">Standort (optional)</label>
            <Select id={`${uid}-3`} value={standortId} onChange={(e) => setStandortId(e.target.value)}>
              <option value="">Kein Standort</option>
              {standorteListe.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.bezeichnung}
                </option>
              ))}
            </Select>
          </div>
        )}

        {(standortId || auftragId) && (
          <div>
            <label htmlFor={`${uid}-einheit`} className="mb-1 block text-fliess font-medium text-label">Einheit (optional)</label>
            <input
              id={`${uid}-einheit`}
              value={einheit}
              onChange={(e) => setEinheit(e.target.value)}
              placeholder="z. B. Whg. 3, 2. OG links"
              className="field-ap"
            />
          </div>
        )}

        {standortId && standortAnlagen && standortAnlagen.length > 0 && (
          <div>
            <label className="mb-1 block text-fliess font-medium text-label">Anlagen an diesem Standort</label>
            <div className="space-y-1 rounded-[var(--radius-ap-input)] bg-fill p-2">
              {standortAnlagen.map((a) => (
                <label key={a.id} className="flex items-center gap-2 text-fliess text-label">
                  <input
                    type="checkbox"
                    checked={weitereAnlagenIds.has(a.id)}
                    onChange={(e) =>
                      setWeitereAnlagenIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(a.id);
                        else next.delete(a.id);
                        return next;
                      })
                    }
                  />
                  {a.bezeichnung}
                </label>
              ))}
            </div>
            <p className="mt-1 text-sekundaer text-label2">
              Alle angehakten Anlagen werden mit in den Einsatz aufgenommen.
            </p>
          </div>
        )}

        {kundeId && (
          <div>
            <label htmlFor={`${uid}-4`} className="mb-1 block text-fliess font-medium text-label">Anlage (optional)</label>
            <Select id={`${uid}-4`}
              value={anlage?.id ?? ""}
              onChange={(e) => setAnlage(anlagenListe?.find((a) => a.id === e.target.value) ?? null)}
            >
              <option value="">Keine Anlage</option>
              {anlagenListe?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bezeichnung}
                </option>
              ))}
            </Select>
            {!showNewAnlage && (
              <button type="button" onClick={() => setShowNewAnlage(true)} className="mt-1 text-sekundaer font-medium text-tint">
                + Neue Anlage
              </button>
            )}
          </div>
        )}

        {showNewAnlage && (
          <div className="space-y-2 rounded-[var(--radius-ap-input)] bg-fill p-3">
            <div>
              <label htmlFor={`${uid}-5`} className="mb-1 block text-fliess font-medium text-label">Bezeichnung</label>
              <input id={`${uid}-5`}
                autoFocus
                value={newAnlageBezeichnung}
                onChange={(e) => setNewAnlageBezeichnung(e.target.value)}
                className="field-ap"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-6`} className="mb-1 block text-fliess font-medium text-label">Typ (optional)</label>
              <input id={`${uid}-6`}
                value={newAnlageTyp}
                onChange={(e) => setNewAnlageTyp(e.target.value)}
                placeholder="z.B. Hauptverteilung, PV-Anlage, Wallbox"
                className="field-ap"
              />
            </div>
            {newAnlageError && <p className="text-fliess text-st-fehlt">{newAnlageError}</p>}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleCreateAnlage}
                disabled={createAnlageMutation.isPending}
                className="btn-ap-primary flex-1"
              >
                Anlage anlegen
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewAnlage(false);
                  setNewAnlageError(null);
                }}
                className="btn-ap flex-1"
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}

        {darfProjekte && <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-7`} className="mb-1 block text-fliess font-medium text-label">Projekt (optional)</label>
            <SearchableSelect id={`${uid}-7`}
              value={projektId}
              onChange={setProjektId}
              placeholder="Kein Projekt"
              options={(projekte ?? []).map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>
          <div>
            <label htmlFor={`${uid}-8`} className="mb-1 block text-fliess font-medium text-label">Zu bestehendem Auftrag (optional)</label>
            <SearchableSelect id={`${uid}-8`}
              value={auftragId}
              onChange={setAuftragId}
              placeholder="Neuer Auftrag"
              options={(auftraege ?? []).map((a) => ({ value: a.id, label: a.auftragsnummer ? `${a.auftragsnummer} ${a.titel}` : a.titel }))}
            />
          </div>
        </div>}

        <div>
          <label htmlFor={`${uid}-9`} className="mb-1 block text-fliess font-medium text-label">
            Titel <span aria-hidden="true" className="text-st-fehlt">*</span>
          </label>
          <input
            id={`${uid}-9`}
            required
            aria-invalid={!!feldFehler.titel}
            aria-describedby={feldFehler.titel ? `${uid}-titel-fehler` : undefined}
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
            className="field-ap"
          />
          {feldFehler.titel && (
            <p id={`${uid}-titel-fehler`} role="alert" className="mt-1 text-sekundaer text-st-fehlt">
              {feldFehler.titel}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`${uid}-10`} className="mb-1 block text-fliess font-medium text-label">Beschreibung</label>
          <textarea id={`${uid}-10`} value={beschreibung} onChange={(e) => setBeschreibung(e.target.value)} rows={3} className="field-ap" />
        </div>

        <div>
          <label className="mb-1 block text-fliess font-medium text-label">Adresse (optional)</label>
          <p className="mb-1 text-meta text-label2">
            Nur nötig, wenn kein Standort ausgewählt ist – damit weiß der Ausführende, wo er hin muss.
          </p>
          <input
            value={adrStrasse}
            onChange={(e) => setAdrStrasse(e.target.value)}
            placeholder="Straße + Hausnr."
            className="field-ap mb-2"
          />
          <div className="grid grid-cols-2 gap-2">
            <input value={adrPlz} onChange={(e) => setAdrPlz(e.target.value)} placeholder="PLZ" className="field-ap" />
            <input value={adrOrt} onChange={(e) => setAdrOrt(e.target.value)} placeholder="Ort" className="field-ap" />
          </div>
        </div>

        {feld ? (
          <div className="space-y-4">
            <div>
              <p id={`${uid}-lt`} className="mb-1.5 block text-fliess font-medium text-label">Leistungstyp</p>
              <PillenAuswahl ariaLabel="Leistungstyp" optionen={LEISTUNGSTYPEN} wert={leistungstyp} onChange={(w) => w && setLeistungstyp(w)} />
            </div>
            <div>
              <p className="mb-1.5 block text-fliess font-medium text-label">Priorität</p>
              <PillenAuswahl ariaLabel="Priorität" optionen={PRIORITAET_OPTIONEN} wert={prioritaet} onChange={(w) => w && setPrioritaet(Number(w))} />
            </div>
            <div>
              <p className="mb-1.5 block text-fliess font-medium text-label">Abrechnungsart</p>
              <PillenAuswahl ariaLabel="Abrechnungsart" optionen={ABRECHNUNGSARTEN} wert={abrechnungsart} onChange={(w) => w && setAbrechnungsart(w)} />
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${uid}-11`} className="mb-1 block text-fliess font-medium text-label">Leistungstyp</label>
            <Select id={`${uid}-11`}
              value={leistungstyp}
              onChange={(e) => setLeistungstyp(e.target.value as Leistungstyp)}
            >
              {LEISTUNGSTYPEN.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${uid}-12`} className="mb-1 block text-fliess font-medium text-label">Abrechnungsart</label>
            <Select id={`${uid}-12`}
              value={abrechnungsart}
              onChange={(e) => setAbrechnungsart(e.target.value as VorgangAbrechnungsart)}
            >
              {ABRECHNUNGSARTEN.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor={`${uid}-13`} className="mb-1 block text-fliess font-medium text-label">Priorität</label>
            <Select id={`${uid}-13`} value={prioritaet} onChange={(e) => setPrioritaet(Number(e.target.value))}>
              {PRIORITAET_OPTIONEN.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        )}

        {error && <p className="text-fliess text-st-fehlt">{error}</p>}

      </form>
    </Sheet>
  );
}
