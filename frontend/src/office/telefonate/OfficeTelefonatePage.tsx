import { Bell, Check, CircleDot, List, Phone, PhoneIncoming, PhoneOutgoing, Search, Table2, User } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "../../components/EmptyState";
import { FehlerZustand } from "../../components/FehlerZustand";
import { filterAnwenden, sucheAnwenden } from "../../components/filter/auswerten";
import { FilterLeiste } from "../../components/filter/FilterLeiste";
import type { FilterBedingung, FilterFeld } from "../../components/filter/typen";
import { useFilterZustand } from "../../components/filter/useFilterZustand";
import { SkeletonList } from "../../components/Skeleton";
import { StatusPille } from "../../components/apple/StatusPille";
import { useTelefonat } from "../../components/telefonat/TelefonatProvider";
import { useAuth } from "../../context/AuthContext";
import { useTelefonatAendern, useTelefonateListe } from "../../hooks/useTelefonate";
import type { Telefonat } from "../../types";
import { istAdminRolle } from "../../utils/rollen";
import {
  TELEFONAT_ERGEBNIS_LABEL,
  TELEFONAT_RICHTUNG_LABEL,
  formatDauer,
  istRueckrufOffen,
} from "../../utils/telefonat";
import { AnsichtUmschalter, SeitenKopf } from "../OfficeUi";
import { ListeDetailRahmen, ListenGruppenKopf, ListenZeile, faelligText } from "../ListenBausteine";
import { TelefonatDetail } from "./TelefonatDetail";
import { TELEFONAT_GRUPPEN_LABEL, ergebnisToken, gruppiereTelefonate, zeit } from "./telefonatDarstellung";
import { SortierbareTabelle, type Spalte } from "../SortierbareTabelle";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";

const LIMIT = 200;

/** Filterwert für die Spalte "Rückruf": offen (alle) schließt offen (von mir) ein. */
export function rueckrufFilterWerte(t: Telefonat, meineId: string | undefined): string[] {
  if (istRueckrufOffen(t)) return t.erfasst_von === meineId ? ["offen", "offen_mir"] : ["offen"];
  return t.rueckruf_erledigt_am ? ["erledigt"] : [];
}

type Ansicht = "liste" | "tabelle";
const UMSCHALTER = [
  { wert: "liste" as const, label: "Liste", icon: List },
  { wert: "tabelle" as const, label: "Tabelle", icon: Table2 },
];

/** Office-Liste aller Telefonate; Standardfilter "Rückruf ist Offen, von mir". Geladen werden die letzten
 * {LIMIT} Einträge, Filter und Suche laufen im Browser (wie bei den übrigen Office-Listen). */
export function OfficeTelefonatePage() {
  const { currentUser } = useAuth();
  const telefonat = useTelefonat();
  const { data, isLoading, isError, error, refetch } = useTelefonateListe({ limit: LIMIT });
  const erledigen = useTelefonatAendern();
  const meineId = currentUser?.id;
  const istAdmin = istAdminRolle(currentUser);
  const darfBearbeiten = (t: Telefonat) => t.erfasst_von === meineId || istAdmin;

  const erfasser = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of data ?? []) map.set(t.erfasst_von, t.erfasst_von_name ?? "Unbekannt");
    return [...map].map(([wert, label]) => ({ wert, label })).sort((a, b) => a.label.localeCompare(b.label, "de"));
  }, [data]);

  const felder = useMemo<FilterFeld<Telefonat>[]>(
    () => [
      {
        key: "rueckruf",
        label: "Rückruf",
        typ: "auswahl",
        icon: Bell,
        wert: (t) => rueckrufFilterWerte(t, meineId),
        optionen: [
          { wert: "offen_mir", label: "Offen, von mir" },
          { wert: "offen", label: "Offen, von allen" },
          { wert: "erledigt", label: "Erledigt" },
        ],
      },
      {
        key: "ergebnis",
        label: "Ergebnis",
        typ: "auswahl",
        icon: CircleDot,
        wert: (t) => t.ergebnis,
        optionen: Object.entries(TELEFONAT_ERGEBNIS_LABEL).map(([wert, label]) => ({ wert, label })),
      },
      {
        key: "richtung",
        label: "Richtung",
        typ: "auswahl",
        icon: PhoneOutgoing,
        wert: (t) => t.richtung,
        optionen: Object.entries(TELEFONAT_RICHTUNG_LABEL).map(([wert, label]) => ({ wert, label })),
      },
      { key: "erfasser", label: "Erfasst von", typ: "person", icon: User, wert: (t) => t.erfasst_von, optionen: erfasser },
      { key: "partner", label: "Gesprächspartner", typ: "text", icon: Phone, wert: (t) => t.partner_name },
      { key: "kunde", label: "Kunde", typ: "text", icon: User, wert: (t) => t.kunde_name },
      { key: "vorgang", label: "Einsatz", typ: "text", icon: Phone, wert: (t) => t.vorgang_nummer },
      { key: "datum", label: "Datum", typ: "datum", icon: Phone, wert: (t) => t.beginn.slice(0, 10) },
    ],
    [erfasser, meineId],
  );
  const zustand = useFilterZustand({ felder });
  const [ansicht, setAnsicht] = useState<Ansicht>("liste");
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [eingeklappt, setEingeklappt] = useState<ReadonlySet<string>>(new Set());

  // Standardfilter nur beim ersten Öffnen ohne eigene Filter/Suche in der URL; wer die Pille entfernt, bekommt sie nicht zurück.
  const standardGesetzt = useRef(false);
  useEffect(() => {
    if (standardGesetzt.current) return;
    standardGesetzt.current = true;
    if (zustand.bedingungen.length === 0 && !zustand.suche) {
      zustand.hinzufuegen({ feld: "rueckruf", op: "ist", wert: ["offen_mir"] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const gefiltert = sucheAnwenden(filterAnwenden(data ?? [], zustand.bedingungen, felder), zustand.sucheVerzoegert, (t) =>
    [t.partner_name, t.partner_nummer, t.kunde_name, t.vorgang_nummer, t.vorgang_titel, t.notiz, t.erfasst_von_name].join(" "),
  );

  const spalten: Spalte<Telefonat>[] = [
    { key: "datum", label: "Datum", haupt: true, render: (t) => zeit(t.beginn), sortWert: (t) => t.beginn },
    {
      key: "partner",
      label: "Gesprächspartner",
      render: (t) => (
        <span>
          {t.partner_name}
          {t.partner_nummer && <span className="text-label2"> · {t.partner_nummer}</span>}
        </span>
      ),
      sortWert: (t) => t.partner_name,
    },
    {
      key: "kunde",
      label: "Kunde",
      render: (t) =>
        t.kunde_id ? (
          <VerknuepfungsLink to={`/kunden/${t.kunde_id}`} onClick={(e) => e.stopPropagation()}>
            {t.kunde_name ?? "Kunde"}
          </VerknuepfungsLink>
        ) : (
          "–"
        ),
      sortWert: (t) => t.kunde_name ?? "",
    },
    {
      key: "vorgang",
      label: "Einsatz",
      render: (t) =>
        t.vorgang_id ? (
          <VerknuepfungsLink to={`/vorgaenge/${t.vorgang_id}`} onClick={(e) => e.stopPropagation()} title={t.vorgang_titel ?? undefined}>
            {t.vorgang_nummer ?? "Einsatz"}
          </VerknuepfungsLink>
        ) : (
          <span className="text-label2">ohne Einsatz</span>
        ),
      sortWert: (t) => t.vorgang_nummer ?? "",
    },
    {
      key: "richtung",
      label: "Richtung",
      render: (t) => (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          {t.richtung === "ausgehend" ? <PhoneOutgoing size={14} aria-hidden="true" /> : <PhoneIncoming size={14} aria-hidden="true" />}
          {TELEFONAT_RICHTUNG_LABEL[t.richtung]}
        </span>
      ),
      sortWert: (t) => t.richtung,
    },
    {
      key: "ergebnis",
      label: "Ergebnis",
      render: (t) => <StatusPille status={ergebnisToken(t.ergebnis)} label={TELEFONAT_ERGEBNIS_LABEL[t.ergebnis]} />,
      sortWert: (t) => TELEFONAT_ERGEBNIS_LABEL[t.ergebnis],
    },
    {
      key: "dauer",
      label: "Dauer",
      align: "rechts",
      render: (t) => formatDauer(t.dauer_sekunden) ?? "–",
      sortWert: (t) => t.dauer_sekunden ?? -1,
    },
    {
      key: "rueckruf",
      label: "Rückruf",
      render: (t) =>
        t.rueckruf_am ? (
          <StatusPille
            status={t.rueckruf_erledigt_am ? "erledigt" : "wartet"}
            label={t.rueckruf_erledigt_am ? "Erledigt" : zeit(t.rueckruf_am)}
          />
        ) : (
          "–"
        ),
      sortWert: (t) => (t.rueckruf_erledigt_am ? "" : (t.rueckruf_am ?? "")),
    },
    { key: "erfasser", label: "Erfasst von", render: (t) => t.erfasst_von_name ?? "–", sortWert: (t) => t.erfasst_von_name ?? "" },
  ];

  const leer = (data ?? []).length === 0;

  // Schnellfilter setzen genau eine Rückruf-Bedingung und ersetzen die vorherige.
  const rueckrufWahl = (wert: string): FilterBedingung => ({ feld: "rueckruf", op: "ist", wert: [wert] });
  const rueckrufAktiv = (wert: string) =>
    zustand.bedingungen.some((b) => b.feld === "rueckruf" && Array.isArray(b.wert) && b.wert.length === 1 && b.wert[0] === wert);
  const umschalten = (wert: string) => {
    const rest = zustand.bedingungen.filter((x) => x.feld !== "rueckruf");
    zustand.setBedingungen(rueckrufAktiv(wert) ? rest : [...rest, rueckrufWahl(wert)]);
  };
  const offenMir = (data ?? []).filter((t) => rueckrufFilterWerte(t, meineId).includes("offen_mir")).length;
  const schnellfilter = [
    { key: "alle", label: "Alle", aktiv: zustand.bedingungen.length === 0, onClick: () => zustand.setBedingungen([]) },
    { key: "mir", label: "Rückruf von mir", anzahl: offenMir, aktiv: rueckrufAktiv("offen_mir"), onClick: () => umschalten("offen_mir") },
    { key: "offen", label: "Rückruf offen", aktiv: rueckrufAktiv("offen"), onClick: () => umschalten("offen") },
  ];

  const gruppen = useMemo(() => gruppiereTelefonate(gefiltert), [gefiltert]);
  const aktivId = gewaehlt && gefiltert.some((t) => t.id === gewaehlt) ? gewaehlt : gruppen[0]?.eintraege[0]?.id;
  const aktiv = gefiltert.find((t) => t.id === aktivId);

  const liste = (
    <>
      {gruppen.map(({ gruppe, eintraege }) => {
        const offen = !eingeklappt.has(gruppe);
        return (
          <div key={gruppe}>
            <ListenGruppenKopf
              titel={TELEFONAT_GRUPPEN_LABEL[gruppe]}
              anzahl={eintraege.length}
              offen={offen}
              onUmschalten={() =>
                setEingeklappt((alt) => {
                  const neu = new Set(alt);
                  if (neu.has(gruppe)) neu.delete(gruppe);
                  else neu.add(gruppe);
                  return neu;
                })
              }
            />
            {offen &&
              eintraege.map((t) => {
                const rueckrufOffen = istRueckrufOffen(t);
                const ueber = rueckrufOffen && new Date(t.rueckruf_am as string).getTime() < Date.now();
                const tageUeber = ueber ? Math.max(1, Math.floor((Date.now() - new Date(t.rueckruf_am as string).getTime()) / 86_400_000)) : 0;
                return (
                  <ListenZeile
                    key={t.id}
                    gewaehlt={t.id === aktivId}
                    onKlick={() => setGewaehlt(t.id)}
                    kopf={`${t.richtung === "ausgehend" ? "Ausgehend" : "Eingehend"} · ${t.kunde_name ?? "ohne Kunde"}`}
                    datum={rueckrufOffen ? `Rückruf ${faelligText(t.rueckruf_am, ueber, tageUeber)}` : zeit(t.beginn)}
                    datumUeberfaellig={ueber}
                    titel={t.partner_name}
                    person={t.erfasst_von_name}
                    pillen={
                      <>
                        <StatusPille status={ergebnisToken(t.ergebnis)} label={TELEFONAT_ERGEBNIS_LABEL[t.ergebnis]} />
                        {rueckrufOffen && <StatusPille status={ueber ? "fehlt" : "wartet"} label={ueber ? "Fällig" : "Rückruf offen"} />}
                      </>
                    }
                  />
                );
              })}
          </div>
        );
      })}
    </>
  );

  return (
    <div>
      <SeitenKopf titel="Telefonate" anzahl={isLoading || isError ? undefined : gefiltert.length}>
        <AnsichtUmschalter wert={ansicht} optionen={UMSCHALTER} onWechsel={setAnsicht} />
        <button type="button" onClick={() => telefonat.erfassen({ kundeWaehlbar: true })} className="btn-ap-primary">
          + Telefonat erfassen
        </button>
      </SeitenKopf>

      <FilterLeiste
        felder={felder}
        zustand={zustand}
        variante="office"
        suchPlatzhalter="Telefonate suchen…"
        schnellfilter={schnellfilter}
        className="mb-3"
      />

      {isLoading ? (
        <SkeletonList count={6} />
      ) : isError ? (
        <FehlerZustand fehler={error} was="Die Telefonate" onErneut={() => void refetch()} />
      ) : leer ? (
        <EmptyState
          icon={Phone}
          text="Noch keine Telefonate erfasst."
          action={
            <button type="button" onClick={() => telefonat.erfassen({ kundeWaehlbar: true })} className="btn-ap px-4 py-2 text-sekundaer">
              Telefonat erfassen
            </button>
          }
        />
      ) : gefiltert.length === 0 ? (
        <EmptyState
          icon={Search}
          text={zustand.sucheVerzoegert && zustand.bedingungen.length === 0 ? `Nichts gefunden für „${zustand.sucheVerzoegert}“` : "Keine Treffer für diese Filter"}
          action={
            <button type="button" onClick={zustand.zuruecksetzen} className="btn-ap px-4 py-2 text-sekundaer">
              Filter zurücksetzen
            </button>
          }
        />
      ) : ansicht === "liste" ? (
        <ListeDetailRahmen
          liste={liste}
          detail={
            aktiv ? (
              <TelefonatDetail
                key={aktiv.id}
                telefonat={aktiv}
                darfBearbeiten={darfBearbeiten(aktiv)}
                onBearbeiten={() => telefonat.bearbeiten(aktiv)}
                onRueckrufErledigt={() => erledigen.mutate({ id: aktiv.id, body: { rueckruf_erledigt: true } })}
                rueckrufLaeuft={erledigen.isPending}
              />
            ) : (
              <p className="py-10 text-center text-sekundaer text-label2">Links ein Telefonat auswählen.</p>
            )
          }
        />
      ) : (
        <SortierbareTabelle
          zeilen={gefiltert}
          spalten={spalten}
          zeilenKey={(t) => t.id}
          onWaehlen={(t) => darfBearbeiten(t) && telefonat.bearbeiten(t)}
          startSortierung={{ key: "datum", absteigend: true }}
          hervorgehoben={zustand.bedingungen.map((b) => b.feld)}
          zeilenAktionen={(t) =>
            istRueckrufOffen(t) && darfBearbeiten(t) ? (
              <button
                type="button"
                onClick={() => erledigen.mutate({ id: t.id, body: { rueckruf_erledigt: true } })}
                disabled={erledigen.isPending}
                aria-label={`Rückruf erledigt: ${t.partner_name}`}
                title="Rückruf erledigt"
                className="btn-ap flex h-8 w-8 items-center justify-center p-0 disabled:opacity-50"
              >
                <Check size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>
            ) : null
          }
        />
      )}
    </div>
  );
}
