import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, KeyRound, Mail, Maximize2, MessageSquare, Phone, Plus, Receipt } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { auftraegeApi } from "../../api/endpoints";
import { Karte } from "../../components/apple/Karte";
import { Monogramm } from "../../components/apple/Monogramm";
import { ReiterLeiste } from "../../components/apple/ReiterLeiste";
import { FehlerZustand } from "../../components/FehlerZustand";
import { LEISTUNGSTYP_LABEL } from "../../config/vorgangDarstellung";
import { useAuth } from "../../context/AuthContext";
import { useVorOrtKontakteFuerZiel } from "../../hooks/useVorOrt";
import { adresseAlsZeile } from "../../pages/feld/vorgang/konstanten";
import type { AuftragDetail } from "../../types";
import { VOR_ORT_ROLLE_LABEL } from "../../types";
import { istModulAktiv } from "../../utils/module";
import { auftragLink, istVorgangErledigt } from "../../utils/verknuepfung";
import { istAnonymisiert, kontaktAnzeigename, telHref } from "../../utils/vorOrt";
import { RechnungAusAuftragDialog } from "../rechnungen/RechnungAusAuftragDialog";
import { AuftragAbrechnungReiter } from "./AuftragAbrechnungReiter";
import { AuftragAnlagenKarte } from "./AuftragAnlagenKarte";
import { AuftragStatusZeile, DokumenteKarte, EinsaetzeKarte } from "./AuftragBausteine";
import { AuftragEckdaten, NaechsterSchrittStreifen, abrechnungsartText } from "./AuftragUebersicht";
import { AuftragZuletzt } from "./AuftragVerlauf";
import { type AssistentArt, type AuftragReiter, abrechnungZaehler, naechsterSchritt } from "./auftragAbrechnung";

const PILLE = "inline-flex h-[22px] items-center rounded-[var(--radius-ap-pill)] bg-fill px-2.5 text-meta font-medium text-label2";

/** ↑/↓, "x von n" und "Auftrag öffnen": im Feed über der Schnellansicht, in der Tabelle in der Kopfzeile des Panels. */
export function SchnellansichtNavigation({
  auftragId,
  index,
  anzahl,
  onBlaettern,
}: {
  auftragId: string;
  index: number;
  anzahl: number;
  onBlaettern: (richtung: -1 | 1) => void;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => onBlaettern(-1)}
        disabled={index <= 0}
        aria-label="Vorheriger Auftrag"
        className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label disabled:opacity-40"
      >
        <ChevronUp size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onBlaettern(1)}
        disabled={index >= anzahl - 1}
        aria-label="Nächster Auftrag"
        className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label disabled:opacity-40"
      >
        <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      {index >= 0 && (
        <span className="mr-1 text-sekundaer text-label2 tabular-nums">
          {index + 1} von {anzahl}
        </span>
      )}
      <button type="button" onClick={() => navigate(auftragLink(auftragId))} className="btn-ap">
        <Maximize2 size={14} strokeWidth={1.75} aria-hidden="true" />
        Auftrag öffnen
      </button>
    </div>
  );
}

function KontaktZeile({ name, unterzeile, telefon, email }: { name: string; unterzeile: string; telefon?: string | null; email?: string | null }) {
  return (
    <li className="flex items-center gap-3 py-2">
      <Monogramm name={name} groesse={30} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-fliess font-medium text-label">{name}</div>
        {unterzeile && <div className="truncate text-sekundaer text-label2">{unterzeile}</div>}
      </div>
      {telefon && (
        <a href={telHref(telefon)} aria-label={`${name} anrufen`} className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label">
          <Phone size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      )}
      {email && (
        <a href={`mailto:${email}`} aria-label={`${name} eine E-Mail schreiben`} className="btn-touch rounded-full p-1.5 text-label2 hover:bg-fill hover:text-label">
          <Mail size={16} strokeWidth={1.75} aria-hidden="true" />
        </a>
      )}
    </li>
  );
}

/** "Kunde und Ort" in der Schnellansicht: nur lesen und anrufen; Bearbeiten bleibt der Karte auf der Auftragsseite. */
function KundeUndOrtKarte({ auftrag }: { auftrag: AuftragDetail }) {
  const { data: kontakte } = useVorOrtKontakteFuerZiel("auftrag", auftrag.id);
  const ap = auftrag.ansprechpartner;
  const adresse = auftrag.standort?.adresse ? adresseAlsZeile(auftrag.standort.adresse) : null;
  const vorOrt = (kontakte ?? []).filter((z) => !istAnonymisiert(z.kontakt));
  const hinweise = vorOrt.map((z) => z.kontakt.hinweis?.trim()).filter((h): h is string => !!h);
  const leer = !ap && vorOrt.length === 0 && !adresse;
  return (
    <Karte titel="Kunde und Ort">
      {leer ? (
        <p className="text-fliess text-label2">Kein Ansprechpartner und kein Leistungsort hinterlegt.</p>
      ) : (
        <>
          {adresse && <p className="mb-1 text-fliess text-label2">{[auftrag.standort?.bezeichnung, adresse].filter(Boolean).join(" · ")}</p>}
          <ul className="divide-y-[0.5px] divide-sep">
            {ap && (
              <KontaktZeile name={ap.name} unterzeile={[ap.position, ap.telefon].filter(Boolean).join(" · ")} telefon={ap.telefon} email={ap.email} />
            )}
            {vorOrt.map(({ zuordnung_id, kontakt: k }) => (
              <KontaktZeile
                key={zuordnung_id}
                name={kontaktAnzeigename(k)}
                unterzeile={[VOR_ORT_ROLLE_LABEL[k.rolle], k.einheit, k.telefon].filter(Boolean).join(" · ")}
                telefon={k.telefon}
                email={k.email}
              />
            ))}
          </ul>
          {hinweise.map((h) => (
            <p key={h} className="mt-2 flex items-start gap-2 border-t-[0.5px] border-sep pt-2 text-fliess text-label2">
              <KeyRound size={15} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
              {h}
            </p>
          ))}
        </>
      )}
    </Karte>
  );
}

/** Schnellansicht eines Auftrags neben der Liste (Konzept 5.1): dieselben fünf Reiter wie die Auftragsseite in
 * kompakter Fassung, unten Schnellaktionen. `kopf` sitzt über Status und Titel (Nummer und Blättern im Feed). */
export function AuftragSchnellansicht({ auftragId, kopf }: { auftragId: string; kopf?: ReactNode }) {
  const navigate = useNavigate();
  const { currentUser, hatRecht } = useAuth();
  const [reiter, setReiter] = useState<AuftragReiter>("uebersicht");
  const [kommentarFokus, setKommentarFokus] = useState(false);
  const [assistent, setAssistent] = useState<AssistentArt | null>(null);

  const darfAnlegen = hatRecht("vorgaenge", "erstellen");
  const darfAbrechnungSehen = hatRecht("abrechnung", "sehen") && istModulAktiv(currentUser, "abrechnung");
  const darfAbrechnen = darfAbrechnungSehen && hatRecht("abrechnung", "erstellen");

  const { data: auftrag, error, isLoading, refetch } = useQuery({
    queryKey: ["auftraege", auftragId],
    queryFn: () => auftraegeApi.get(auftragId),
  });
  const abrechnung = useQuery({
    queryKey: ["auftraege", auftragId, "abrechnung"],
    queryFn: () => auftraegeApi.abrechnung(auftragId),
    enabled: darfAbrechnungSehen,
  });
  const { data: dokumente } = useQuery({
    queryKey: ["auftraege", auftragId, "dokumente", { vorgangId: "" }],
    queryFn: () => auftraegeApi.dokumente(auftragId),
    enabled: reiter === "dokumente",
  });

  if (isLoading) return <p className="py-10 text-center text-sekundaer text-label2">Lädt…</p>;
  if (error || !auftrag) return <FehlerZustand fehler={error} was="Der Auftrag" onErneut={() => void refetch()} />;

  const einsaetze = auftrag.einsaetze ?? [];
  const gesamt = auftrag.einsaetze_gesamt ?? einsaetze.length;
  const erledigt = auftrag.einsaetze_erledigt ?? einsaetze.filter((e) => istVorgangErledigt(e.status)).length;
  const schritt = naechsterSchritt(auftrag, abrechnung.data);
  const ort = auftrag.standort?.adresse?.ort;
  const darfRechnung = darfAbrechnen && !!auftrag.kunde_id;
  const waehle = (r: AuftragReiter) => {
    setKommentarFokus(false);
    setReiter(r);
  };

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {kopf}
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            <AuftragStatusZeile auftrag={auftrag} />
            {auftrag.leistungstyp && <span className={PILLE}>{LEISTUNGSTYP_LABEL[auftrag.leistungstyp] ?? auftrag.leistungstyp}</span>}
            {auftrag.abrechnungsart && <span className={PILLE}>{abrechnungsartText(auftrag.abrechnungsart)}</span>}
          </div>
          <h2 className="ap-heading text-titel-mobil font-semibold text-label">{auftrag.titel}</h2>
          <p className="mt-1 text-fliess text-label2">
            {[auftrag.kunde_name, ort, auftrag.kunden_referenz ? `Ihr Zeichen ${auftrag.kunden_referenz}` : null].filter(Boolean).join(" · ")}
          </p>
        </div>

        <ReiterLeiste
          ariaLabel="Auftrag kompakt"
          aktiv={reiter}
          onWaehle={waehle}
          reiter={[
            { wert: "uebersicht", label: "Überblick" },
            { wert: "arbeit", label: "Arbeit", zaehler: `${erledigt} / ${gesamt}` },
            ...(darfAbrechnungSehen ? [{ wert: "abrechnung" as const, label: "Abrechnung", zaehler: abrechnungZaehler(abrechnung.data) }] : []),
            { wert: "dokumente", label: "Dokumente", zaehler: auftrag.summen?.dokumente },
            { wert: "verlauf", label: "Verlauf", zaehler: auftrag.summen?.verlauf },
          ]}
        />

        {reiter === "uebersicht" && (
          <>
            <NaechsterSchrittStreifen schritt={schritt} onAktion={() => undefined} kompakt />
            <AuftragEckdaten auftrag={auftrag} kompakt />
            <EinsaetzeKarte auftragId={auftrag.id} einsaetze={einsaetze} darfAnlegen={darfAnlegen} kompakt />
            <KundeUndOrtKarte auftrag={auftrag} />
            <AuftragZuletzt auftragId={auftrag.id} anzahl={1} mitKommentar={false} />
          </>
        )}
        {reiter === "arbeit" && (
          <>
            <EinsaetzeKarte auftragId={auftrag.id} einsaetze={einsaetze} darfAnlegen={darfAnlegen} kompakt />
            <AuftragAnlagenKarte auftragId={auftrag.id} />
          </>
        )}
        {reiter === "abrechnung" && darfAbrechnungSehen && (
          <AuftragAbrechnungReiter
            auftrag={auftrag}
            abrechnung={abrechnung.data}
            fehler={abrechnung.error}
            onErneut={() => void abrechnung.refetch()}
            onAssistent={setAssistent}
            kompakt
          />
        )}
        {reiter === "dokumente" && (
          <DokumenteKarte
            dokumente={dokumente}
            gesamt={auftrag.summen?.dokumente ?? dokumente?.length ?? 0}
            onAlle={() => navigate(`${auftragLink(auftrag.id)}?reiter=dokumente`)}
          />
        )}
        {reiter === "verlauf" && <AuftragZuletzt auftragId={auftrag.id} anzahl={10} kommentarFokus={kommentarFokus} onAlle={() => navigate(`${auftragLink(auftrag.id)}?reiter=verlauf`)} />}
      </div>

      <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-2 border-t-[0.5px] border-sep bg-gbg py-3">
        {darfAnlegen && (
          <button type="button" onClick={() => navigate(`/neu?auftrag_id=${auftrag.id}`)} className="btn-ap">
            <Plus size={14} strokeWidth={2} aria-hidden="true" />
            Einsatz
          </button>
        )}
        {darfRechnung && (
          <button type="button" onClick={() => setAssistent("rechnung")} className="btn-ap">
            <Receipt size={14} strokeWidth={1.75} aria-hidden="true" />
            Rechnung
          </button>
        )}
        {hatRecht("vorgaenge", "bearbeiten") && (
          <button
            type="button"
            onClick={() => {
              setReiter("verlauf");
              setKommentarFokus(true);
            }}
            className="btn-ap"
          >
            <MessageSquare size={14} strokeWidth={1.75} aria-hidden="true" />
            Kommentar
          </button>
        )}
        <span className="ml-auto text-sekundaer text-label3" aria-hidden="true">
          ↑ ↓ blättern
        </span>
      </div>

      {assistent && <RechnungAusAuftragDialog auftragId={auftrag.id} vorwahl={assistent} onClose={() => setAssistent(null)} />}
    </div>
  );
}
