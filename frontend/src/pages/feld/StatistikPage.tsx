import { useQuery } from "@tanstack/react-query";
import { CalendarDays, CalendarRange, Car, ChevronLeft, ChevronRight, Clock, FileText, type LucideIcon, Plus, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState } from "react";

import { SkeletonList } from "../../components/Skeleton";
import { EmptyState } from "../../components/EmptyState";
import { ZeiterfassungManuellForm } from "../../components/ZeiterfassungManuellForm";
import { ZeiterfassungTagesliste } from "../../components/ZeiterfassungTagesliste";
import { projekteApi, statistikApi, zeiterfassungApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { formatStundenAlsHHMM } from "../../utils/duration";
import { istModulAktiv } from "../../utils/module";
import { ZEITERFASSUNG_KATEGORIEN_OHNE_ARBEITSZEIT, formatDauer, montagDerWoche, toDateInput } from "../../utils/zeiterfassung";
import { FehlerZustand } from "../../components/FehlerZustand";
import { LaeuftPille } from "../../components/apple/LaeuftPille";
import { Select } from "../../components/apple/Select";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { RundKnopf } from "../../components/feld/RundKnopf";
import type { Zeiterfassung } from "../../types";

/** "offene Vorgaenge je Techniker" als schlichte horizontale Balken statt
 * einer Chart-Bibliothek -- passend zum bisher chart-freien Frontend, ein
 * Balken ist hier ausreichend aussagekraeftig (eine Kennzahl pro Techniker,
 * keine Zeitreihe). */
function TechnikerBalken({ name, anzahl, max }: { name: string; anzahl: number; max: number }) {
  const breite = max > 0 ? Math.max(4, (anzahl / max) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <span className="w-28 shrink-0 truncate text-sekundaer text-label">{name}</span>
      <div className="h-4 flex-1 bg-fill">
        <div className="h-full bg-cyan-600 dark:bg-cyan-500" style={{ width: `${breite}%` }} />
      </div>
      <span className="w-6 shrink-0 text-right text-sekundaer font-semibold text-label">{anzahl}</span>
    </div>
  );
}

export function TeamKennzahlen() {
  const { hatRecht } = useAuth();
  const darfProjekte = hatRecht("projekte", "sehen");
  const [projektId, setProjektId] = useState("");
  const { data: projekte } = useQuery({ queryKey: ["projekte"], queryFn: () => projekteApi.list(), enabled: darfProjekte });
  const { data: kennzahlen, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["vorgang-kennzahlen", projektId],
    queryFn: () => statistikApi.vorgangKennzahlen(projektId ? { projekt_id: projektId } : {}),
  });

  const maxOffen = Math.max(1, ...(kennzahlen?.offene_vorgaenge_je_techniker.map((t) => t.anzahl_offen) ?? [1]));

  return (
    <div className="space-y-3 card-ap p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-fliess font-bold text-label">
          <Users size={15} strokeWidth={2} /> Team-Kennzahlen
        </h2>
        {darfProjekte && <Select className="w-auto"
          value={projektId}
          onChange={(e) => setProjektId(e.target.value)}
          groesse="kompakt"
        >
          <option value="">Alle Projekte</option>
          {(projekte ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>}
      </div>

      {ladeFehler && !kennzahlen ? (
        <FehlerZustand fehler={ladeFehler} was="Die Kennzahlen" onErneut={() => void neuLaden()} />
      ) : isLoading || !kennzahlen ? (
        <SkeletonList count={3} />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-[var(--radius-ap-card)] bg-fill p-3 text-center">
              <div className="text-titel-mobil font-bold text-label">{kennzahlen.offene_vorgaenge_gesamt}</div>
              <div className="text-sekundaer text-label2">Offene Vorgänge</div>
            </div>
            <div className="rounded-[var(--radius-ap-card)] bg-fill p-3 text-center">
              <div className="text-titel-mobil font-bold text-label">{kennzahlen.abgeschlossene_vorgaenge_zeitraum}</div>
              <div className="text-sekundaer text-label2">Abgeschlossen</div>
            </div>
            <div className="rounded-[var(--radius-ap-card)] bg-fill p-3 text-center">
              <div className="text-titel-mobil font-bold text-label">
                {kennzahlen.durchschnittliche_durchlaufzeit_tage !== null
                  ? `${kennzahlen.durchschnittliche_durchlaufzeit_tage} T.`
                  : "—"}
              </div>
              <div className="text-meta text-label2">Ø Durchlaufzeit</div>
            </div>
          </div>

          {kennzahlen.offene_vorgaenge_je_techniker.length > 0 && (
            <div className="space-y-1.5 border-t border-sep pt-2 ">
              <p className="text-meta font-bold text-label2">Offen je Techniker</p>
              {kennzahlen.offene_vorgaenge_je_techniker.map((t) => (
                <TechnikerBalken key={t.techniker_id} name={t.techniker_name} anzahl={t.anzahl_offen} max={maxOffen} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

const TAGE_KURZ = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

function isoKalenderwoche(datum: Date): number {
  const d = new Date(Date.UTC(datum.getFullYear(), datum.getMonth(), datum.getDate()));
  const tag = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - tag);
  const jahresanfang = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - jahresanfang.getTime()) / 86400000 + 1) / 7);
}

/** Arbeitsstunden je Wochentag (Mo = 0); Pause/Urlaub/Krankheit zählen wie in
 * der Tagesliste nicht mit, ein noch laufender Eintrag hat keine Dauer. */
function stundenJeTag(eintraege: Zeiterfassung[] | undefined, montag: Date): number[] {
  const tage = Array<number>(7).fill(0);
  for (const e of eintraege ?? []) {
    if (ZEITERFASSUNG_KATEGORIEN_OHNE_ARBEITSZEIT.includes(e.kategorie)) continue;
    const start = new Date(e.start_at);
    const index = Math.round((new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime() - montag.getTime()) / 86400000);
    if (index >= 0 && index < 7) tage[index] += formatDauer(e.start_at, e.ende_at);
  }
  return tage;
}

function WochenKachel({ icon: Icon, label, wert, einheit }: { icon: LucideIcon; label: string; wert: string; einheit?: string }) {
  return (
    <div className="card-ap card-feld px-4 py-3.5">
      <div className="flex items-center gap-1.5 text-[13.5px] font-medium text-label2">
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        {label}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="text-[26px] font-semibold tracking-[-0.025em] text-label">{wert}</span>
        {einheit && <span className="text-[13.5px] text-label3">{einheit}</span>}
      </div>
    </div>
  );
}

export function StatistikPage() {
  const navigate = useNavigate();
  const { currentUser, hatRecht } = useAuth();
  const [wocheMontag, setWocheMontag] = useState(() => montagDerWoche(new Date()));
  const [formularOffen, setFormularOffen] = useState(false);

  // Zwei unabhaengig schaltbare Mandanten-Module auf einer Seite: "Zeit
  // erfassen" (eigene Arbeitszeit tracken/einsehen) und "Auswertung &
  // Export" (Kennzahlen-Kacheln + PDF-Export) -- historisch beides an
  // "statistik" gekoppelt (siehe docs/BACKLOG.md), jetzt getrennt.
  const kannErfassen = istModulAktiv(currentUser, "zeiterfassung");
  const kannAuswerten = istModulAktiv(currentUser, "statistik");

  const { data: statistik, refetch: statistikNeuLaden } = useQuery({
    queryKey: ["zeiterfassung-statistik", currentUser?.id],
    queryFn: () => zeiterfassungApi.statistik(),
    enabled: kannAuswerten,
  });

  const wocheEnde = new Date(wocheMontag);
  wocheEnde.setDate(wocheMontag.getDate() + 6);
  const vorwocheMontag = new Date(wocheMontag);
  vorwocheMontag.setDate(wocheMontag.getDate() - 7);
  const vorwocheEnde = new Date(wocheMontag);
  vorwocheEnde.setDate(wocheMontag.getDate() - 1);

  const { data: wochenEintraege, refetch: wocheNeuLaden } = useQuery({
    queryKey: ["zeiterfassung-woche", currentUser?.id, toDateInput(wocheMontag)],
    queryFn: () =>
      zeiterfassungApi.listFuerZeitraum({
        techniker_id: currentUser!.id,
        von: toDateInput(wocheMontag),
        bis: toDateInput(wocheEnde),
      }),
    enabled: kannErfassen,
  });
  // Vorwoche als grauer Vergleich neben den Balken der gewählten Woche.
  const { data: vorwochenEintraege } = useQuery({
    queryKey: ["zeiterfassung-woche", currentUser?.id, toDateInput(vorwocheMontag)],
    queryFn: () =>
      zeiterfassungApi.listFuerZeitraum({
        techniker_id: currentUser!.id,
        von: toDateInput(vorwocheMontag),
        bis: toDateInput(vorwocheEnde),
      }),
    enabled: kannErfassen,
  });

  async function exportieren() {
    const blob = await zeiterfassungApi.wochenzettelPdf(toDateInput(wocheMontag));
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  if (!kannErfassen && !kannAuswerten) {
    return <EmptyState icon={Clock} text="Diese Funktion ist für deinen Account nicht freigeschaltet." />;
  }

  const tage = stundenJeTag(wochenEintraege, wocheMontag);
  const vorwoche = stundenJeTag(vorwochenEintraege, vorwocheMontag);
  const summe = tage.reduce((a, b) => a + b, 0);
  const skala = Math.max(1, ...tage, ...vorwoche);
  const jetzt = new Date();
  const heuteIndex = Math.round((new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()).getTime() - wocheMontag.getTime()) / 86400000);
  const laeuft = (wochenEintraege ?? []).some((e) => !e.ende_at);
  const km = (wochenEintraege ?? []).reduce((a, e) => a + (e.kategorie === "fahrzeit" && e.km ? Number(e.km) : 0), 0);
  const arbeitstage = tage.filter((h) => h > 0).length;

  return (
    <div className="space-y-3 px-1">
      <FeldSeitenkopf
        titel="Meine Woche"
        aktionen={kannErfassen ? <RundKnopf icon={Plus} label="Zeit erfassen" onClick={() => setFormularOffen(true)} primaer /> : undefined}
      />

      {formularOffen && (
        <ZeiterfassungManuellForm
          onClose={() => setFormularOffen(false)}
          onGespeichert={() => {
            setFormularOffen(false);
            void statistikNeuLaden();
            void wocheNeuLaden();
          }}
        />
      )}

      {kannErfassen && (
        <section aria-label="Arbeitszeit der Woche" className="card-ap card-feld p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] font-medium text-label2">Arbeitszeit · KW {isoKalenderwoche(wocheMontag)}</span>
            {laeuft && <LaeuftPille groesse="feld" />}
          </div>
          <div className="mt-1 text-[38px] leading-[44px] font-semibold tracking-[-0.03em] text-label">{formatStundenAlsHHMM(summe)}</div>
          <p className="text-sekundaer text-label3">
            {wocheMontag.toLocaleDateString("de-DE")} – {wocheEnde.toLocaleDateString("de-DE")}
          </p>

          <div
            className="mt-4 flex h-[120px] items-end gap-2.5 border-b border-sep"
            role="img"
            aria-label={`Stunden je Tag: ${TAGE_KURZ.map((t, i) => `${t} ${formatStundenAlsHHMM(tage[i])}`).join(", ")}`}
          >
            {tage.map((h, i) => (
              <div key={i} className="flex h-full flex-1 items-end gap-0.5">
                <div className="flex-1 rounded-t-[6px] bg-chart2" style={{ height: `${vorwoche[i] ? Math.max((vorwoche[i] / skala) * 100, 3) : 0}%` }} />
                <div
                  className={`flex-1 rounded-t-[6px] ${i === heuteIndex ? "bg-acc-line" : h > 0 ? "bg-chart" : "bg-fill2"}`}
                  style={{ height: `${Math.max((h / skala) * 100, 3)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="mt-1.5 flex gap-2.5" aria-hidden="true">
            {TAGE_KURZ.map((t, i) => (
              <div key={t} className={`flex-1 text-center text-meta ${i === heuteIndex ? "font-[650] text-label" : "font-medium text-label3"}`}>
                {t}
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-meta text-label2">
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[3px] bg-chart" aria-hidden="true" />
                Diese Woche
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[3px] bg-chart2" aria-hidden="true" />
                Vorwoche
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Vorherige Woche"
                onClick={() => setWocheMontag(vorwocheMontag)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-fill text-label"
              >
                <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Nächste Woche"
                onClick={() => {
                  const naechste = new Date(wocheMontag);
                  naechste.setDate(wocheMontag.getDate() + 7);
                  setWocheMontag(naechste);
                }}
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-fill text-label"
              >
                <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </span>
          </div>
        </section>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {kannAuswerten && statistik && (
          <>
            <WochenKachel icon={CalendarDays} label="Dieser Monat" wert={formatStundenAlsHHMM(Number(statistik.monatsstunden))} einheit="Std." />
            <WochenKachel icon={CalendarRange} label="Dieses Jahr" wert={formatStundenAlsHHMM(Number(statistik.jahresstunden))} einheit="Std." />
          </>
        )}
        {kannErfassen && (
          <>
            <WochenKachel icon={Clock} label="Arbeitstage" wert={String(arbeitstage)} einheit="diese Woche" />
            {km > 0 && <WochenKachel icon={Car} label="Fahrstrecke" wert={String(Math.round(km))} einheit="km" />}
          </>
        )}
      </div>

      {kannAuswerten && hatRecht("statistik", "sehen") && <TeamKennzahlen />}

      {kannErfassen && (
        <div className="card-ap card-feld p-3">
          {(wochenEintraege ?? []).length === 0 ? (
            <EmptyState icon={Clock} text="Keine Arbeitszeiten in dieser Woche." />
          ) : (
            <ZeiterfassungTagesliste
              eintraege={wochenEintraege!}
              onEintragKlick={(vorgangId) => navigate(`/vorgaenge/${vorgangId}`)}
            />
          )}

          {kannAuswerten && (
            <div className="mt-2 flex items-center justify-end border-t border-sep pt-2 ">
              <button onClick={exportieren} className="btn-touch btn-ap px-4">
                <FileText size={15} strokeWidth={2} /> Als PDF exportieren
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
