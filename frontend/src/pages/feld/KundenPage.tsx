import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { kundeTypLabel } from "../../config/kundeDarstellung";
import { Building2, Hash, MapPin, Plus, Tag, User, Users } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { kundenApi } from "../../api/endpoints";
import { ERechnungFelder, zeigeERechnungFelder } from "../../components/kunde/ERechnungFelder";
import { useBetreuungFilterFelder } from "../../components/kunde/useBetreuungFilter";
import { betreuungSuchtext } from "../../utils/betreuung";
import { Nachweis13bFeld } from "../../components/kunde/Nachweis13b";
import { EmptyState } from "../../components/EmptyState";
import { SkeletonList } from "../../components/Skeleton";
import { useAuth } from "../../context/AuthContext";
import { type ERechnungFormat, leitwegIdFehler } from "../../utils/eRechnungVersand";
import { istModulAktiv } from "../../utils/module";
import { FehlerZustand } from "../../components/FehlerZustand";
import { AnlegenPanel } from "../../components/AnlegenPanel";
import { sucheAnwenden, filterAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import type { Kunde } from "../../types";
import { FilterChip } from "../../components/apple/FilterChip";
import { FeldAbschnitt, FeldKachel, FeldKartenListe, FeldZeile, initialenVon } from "../../components/feld/FeldListe";
import { PillenAuswahl } from "../../components/feld/PillenAuswahl";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";

const KUNDEN_FELDER: FilterFeld<Kunde>[] = [
  {
    key: "typ",
    label: "Typ",
    typ: "auswahl",
    icon: Tag,
    wert: (k) => k.typ,
    optionen: (["gewerbe", "privat", "oeffentlich", "hausverwaltung"] as const).map((t) => ({ wert: t, label: kundeTypLabel(t) })),
  },
  { key: "kundennummer", label: "Kundennr.", typ: "text", icon: Hash, wert: (k) => k.kundennummer },
  { key: "name", label: "Name", typ: "text", icon: Building2, wert: (k) => k.name },
  { key: "ort", label: "Ort", typ: "text", icon: MapPin, wert: (k) => k.adresse?.ort },
  {
    key: "ansprechpartner",
    label: "Ansprechpartner",
    typ: "text",
    icon: User,
    wert: (k) => k.ansprechpartner.map((a) => a.name).join(" "),
  },
];

function kundeSuchtext(k: Kunde): string {
  return [k.name, k.kundennummer, k.adresse?.ort, k.ansprechpartner.map((a) => a.name).join(" "), betreuungSuchtext(k.betreuung)].filter(Boolean).join(" ");
}

/** Eigenstaendige Kundenverwaltung -- vormals der "kunden"-Tab in der
 * inzwischen aufgeteilten GeschaeftPage (siehe Git-Historie). Rechnungen/
 * Angebote haben ihre eigenen Seiten (RechnungenPage/AngebotDetailPage-
 * Uebersicht), Material lebt jetzt in MaterialPage. */
export function KundenPage() {
  const uid = useId();
  const { currentUser, hatRecht } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const kannSehen = istModulAktiv(currentUser, "kundenverwaltung") && hatRecht("kunden", "sehen");

  const [showForm, setShowForm] = useState(false);
  const [nameFehler, setNameFehler] = useState<string | null>(null);
  const [kundeFehler, setKundeFehler] = useState<string | null>(null);
  const [neuerKunde, setNeuerKunde] = useState({
    name: "",
    kundennummer: "",
    typ: "",
    strasse: "",
    plz: "",
    ort: "",
    notiz: "",
    ustIdnr: "",
    ust13bBis: "",
    leitwegId: "",
    eRechnungFormat: "" as ERechnungFormat | "",
  });

  const { data: kunden, isLoading: kundenLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["kunden"],
    queryFn: () => kundenApi.list(),
    enabled: kannSehen,
  });
  const betreuungFelder = useBetreuungFilterFelder(kunden);
  const felder = useMemo(() => [...KUNDEN_FELDER, ...betreuungFelder], [betreuungFelder]);
  const zustand = useFilterZustand({ felder });
  const kundenGefiltert = sucheAnwenden(
    filterAnwenden(kunden ?? [], zustand.bedingungen, felder),
    zustand.sucheVerzoegert,
    kundeSuchtext,
  );

  const createKundeMutation = useMutation({
    meta: { erfolg: "Angelegt" },
    mutationFn: () => {
      const adresse =
        neuerKunde.strasse || neuerKunde.plz || neuerKunde.ort
          ? { strasse: neuerKunde.strasse || undefined, plz: neuerKunde.plz || undefined, ort: neuerKunde.ort || undefined }
          : undefined;
      return kundenApi.create({
        name: neuerKunde.name,
        kundennummer: neuerKunde.kundennummer || undefined,
        typ: neuerKunde.typ || undefined,
        adresse,
        notiz: neuerKunde.notiz || undefined,
        ust_idnr: neuerKunde.ustIdnr || undefined,
        ust_13b_nachweis_bis: neuerKunde.ust13bBis || undefined,
        leitweg_id: neuerKunde.leitwegId.trim() || undefined,
        e_rechnung_format: neuerKunde.eRechnungFormat || undefined,
      });
    },
    onSuccess: (kunde) => {
      queryClient.invalidateQueries({ queryKey: ["kunden"] });
      setShowForm(false);
      setKundeFehler(null);
      setNeuerKunde({
        name: "",
        kundennummer: "",
        typ: "",
        strasse: "",
        plz: "",
        ort: "",
        notiz: "",
        ustIdnr: "",
        ust13bBis: "",
        leitwegId: "",
        eRechnungFormat: "",
      });
      navigate(`/kunden/${kunde.id}`);
    },
    onError: (err) =>
      setKundeFehler(err instanceof ApiError ? err.message : "Kunde konnte nicht angelegt werden."),
  });

  const typAktiv = (t: string) => zustand.bedingungen.some((b) => b.feld === "typ" && JSON.stringify(b.wert).includes(`"${t}"`));
  // Ein Typ-Chip ersetzt einen bereits gesetzten Typ-Filter (Einfachauswahl), "Alle" entfernt ihn.
  const typWaehlen = (t: string | null) => {
    const rest = zustand.bedingungen.filter((b) => b.feld !== "typ");
    zustand.setBedingungen(t && !typAktiv(t) ? [...rest, { feld: "typ", op: "ist", wert: [t] }] : rest);
  };
  const typAnzahl = (t: string) => (kunden ?? []).filter((k) => k.typ === t).length;
  const sortiert = [...kundenGefiltert].sort((a, b) => a.name.localeCompare(b.name, "de"));
  const gruppen = new Map<string, Kunde[]>();
  for (const k of sortiert) {
    const buchstabe = k.name.trim().charAt(0).toLocaleUpperCase("de");
    const schluessel = /\p{L}/u.test(buchstabe) ? buchstabe : "#";
    gruppen.set(schluessel, [...(gruppen.get(schluessel) ?? []), k]);
  }

  return (
    <div className="space-y-3 px-1">
      <FeldSeitenkopf titel="Kunden" aktionen={<RundKnopf icon={Plus} label="Neuer Kunde" onClick={() => setShowForm(true)} primaer />} />

      <AnlegenPanel offen={showForm} titel="Neuer Kunde" onClose={() => setShowForm(false)}>
        <div className="space-y-3 p-4">
          <div>
            <label htmlFor={`${uid}-0`} className="mb-1 block text-sekundaer font-medium text-label2">
              Name <span aria-hidden="true" className="text-st-fehlt">*</span>
            </label>
            <input id={`${uid}-0`}
              autoFocus
              required
              aria-invalid={!!nameFehler}
              aria-describedby={nameFehler ? `${uid}-name-fehler` : undefined}
              value={neuerKunde.name}
              onChange={(e) => setNeuerKunde({ ...neuerKunde, name: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
            {nameFehler && (
              <p id={`${uid}-name-fehler`} role="alert" className="mt-1 text-sekundaer text-st-fehlt">
                {nameFehler}
              </p>
            )}
          </div>
          <div className="space-y-3">
            <div>
              <label htmlFor={`${uid}-1`} className="mb-1 block text-meta text-label2">
                Kundennummer (optional)
              </label>
              <input id={`${uid}-1`}
                value={neuerKunde.kundennummer}
                onChange={(e) => setNeuerKunde({ ...neuerKunde, kundennummer: e.target.value })}
                placeholder="wird sonst vergeben"
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div>
              <p className="mb-1 block text-sekundaer text-label2">Typ</p>
              <PillenAuswahl
                ariaLabel="Typ"
                abwaehlbar
                optionen={[
                  { value: "privat", label: "Privat" },
                  { value: "gewerbe", label: "Gewerbe" },
                  { value: "oeffentlich", label: "Öffentlich" },
                  { value: "hausverwaltung", label: "Hausverwaltung" },
                ]}
                wert={neuerKunde.typ}
                onChange={(typ) => setNeuerKunde({ ...neuerKunde, typ })}
              />
            </div>
          </div>
          {(neuerKunde.typ === "gewerbe" || neuerKunde.typ === "oeffentlich") && (
            <div>
              <label htmlFor={`${uid}-3`} className="mb-1 block text-sekundaer text-label2">USt-IdNr.</label>
              <input id={`${uid}-3`}
                value={neuerKunde.ustIdnr}
                onChange={(e) => setNeuerKunde({ ...neuerKunde, ustIdnr: e.target.value })}
                placeholder="DE123456789"
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
          )}
          {(neuerKunde.typ === "gewerbe" || neuerKunde.typ === "oeffentlich") && (
            <Nachweis13bFeld
              wert={neuerKunde.ust13bBis}
              onChange={(ust13bBis) => setNeuerKunde({ ...neuerKunde, ust13bBis })}
            />
          )}
          {zeigeERechnungFelder(neuerKunde.typ, neuerKunde.leitwegId, neuerKunde.eRechnungFormat) && (
            <ERechnungFelder
              leitwegId={neuerKunde.leitwegId}
              format={neuerKunde.eRechnungFormat}
              onChange={({ leitwegId, format }) =>
                setNeuerKunde({ ...neuerKunde, leitwegId, eRechnungFormat: format })
              }
            />
          )}
          <div>
            <label htmlFor={`${uid}-4`} className="mb-1 block text-sekundaer text-label2">Straße + Hausnr.</label>
            <input id={`${uid}-4`}
              value={neuerKunde.strasse}
              onChange={(e) => setNeuerKunde({ ...neuerKunde, strasse: e.target.value })}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${uid}-5`} className="mb-1 block text-sekundaer text-label2">PLZ</label>
              <input id={`${uid}-5`}
                value={neuerKunde.plz}
                onChange={(e) => setNeuerKunde({ ...neuerKunde, plz: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
            <div>
              <label htmlFor={`${uid}-6`} className="mb-1 block text-sekundaer text-label2">Ort</label>
              <input id={`${uid}-6`}
                value={neuerKunde.ort}
                onChange={(e) => setNeuerKunde({ ...neuerKunde, ort: e.target.value })}
                className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
              />
            </div>
          </div>
          <div>
            <label htmlFor={`${uid}-7`} className="mb-1 block text-sekundaer text-label2">Notiz</label>
            <textarea id={`${uid}-7`}
              value={neuerKunde.notiz}
              onChange={(e) => setNeuerKunde({ ...neuerKunde, notiz: e.target.value })}
              rows={2}
              className="w-full border rounded-[var(--radius-ap-input)] border-sep bg-transparent px-2 py-1.5 text-zeile text-label"
            />
          </div>
          <p className="text-sekundaer text-label2">
            Ansprechpartner können anschließend auf der Kunden-Detailseite angelegt werden.
          </p>
          {kundeFehler && <p className="text-fliess text-st-fehlt ">{kundeFehler}</p>}
          <button
            disabled={createKundeMutation.isPending}
            onClick={() => {
              const leitwegFehler = leitwegIdFehler(neuerKunde.leitwegId);
              setNameFehler(neuerKunde.name.trim() ? null : "Bitte einen Namen eingeben.");
              setKundeFehler(leitwegFehler);
              if (!neuerKunde.name.trim() || leitwegFehler !== null) return;
              createKundeMutation.mutate();
            }}
            className="btn-touch w-full rounded-md btn-ap-primary px-4 py-2 text-sekundaer font-medium disabled:opacity-50"
          >
            Anlegen
          </button>
        </div>
      </AnlegenPanel>

      <div className="space-y-3">
        {(kunden ?? []).length > 0 && (
          <FilterLeiste
            felder={felder}
            zustand={zustand}
            suchPlatzhalter="Name, Ort oder Nummer"
            ansichten="kunden"
            alteVorlageUmrechnen={() => []}
          />
        )}
        {(kunden ?? []).length > 0 && (
          <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5">
            <FilterChip groesse="feld" label="Alle" anzahl={(kunden ?? []).length} aktiv={!zustand.bedingungen.some((b) => b.feld === "typ")} onClick={() => typWaehlen(null)} />
            {(["gewerbe", "privat", "oeffentlich", "hausverwaltung"] as const)
              .filter((t) => typAnzahl(t) > 0)
              .map((t) => (
                <FilterChip key={t} groesse="feld" label={kundeTypLabel(t)} anzahl={typAnzahl(t)} aktiv={typAktiv(t)} onClick={() => typWaehlen(t)} />
              ))}
            {istModulAktiv(currentUser, "kundenportal") && (
              <button
                type="button"
                onClick={() => navigate("/anfragen")}
                className="inline-flex h-9 shrink-0 items-center rounded-full bg-card px-3.5 text-[14.5px] font-medium whitespace-nowrap text-label2 shadow-card"
              >
                Vorgangsanfragen
              </button>
            )}
          </div>
        )}
        {kundenLoading ? (
          <SkeletonList count={3} />
        ) : ladeFehler && !kunden ? (
          <FehlerZustand fehler={ladeFehler} was="Die Kunden" onErneut={() => void neuLaden()} />
        ) : (kunden ?? []).length === 0 ? (
          <EmptyState
            icon={Users}
            text="Keine Kunden vorhanden."
            action={
              hatRecht("kunden", "erstellen") ? (
                <button type="button" onClick={() => setShowForm(true)} className="btn-touch btn-ap px-4">
                  + Neuer Kunde
                </button>
              ) : undefined
            }
          />
        ) : kundenGefiltert.length === 0 ? (
          <EmptyState
            icon={Users}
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
        ) : (
          <div>
            {[...gruppen.entries()].map(([buchstabe, liste]) => (
              <div key={buchstabe}>
                <FeldAbschnitt titel={buchstabe} />
                <FeldKartenListe>
                  {liste.map((k, i) => (
                    <FeldZeile
                      key={k.id}
                      to={`/kunden/${k.id}`}
                      kachel={<FeldKachel initialen={initialenVon(k.name)} />}
                      titel={k.name}
                      unter={[k.typ ? kundeTypLabel(k.typ) : null, k.adresse?.ort, k.kundennummer].filter(Boolean).join(" · ")}
                      last={i === liste.length - 1}
                    />
                  ))}
                </FeldKartenListe>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
