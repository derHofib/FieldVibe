import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Euro, HandCoins, Receipt, TrendingUp } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { projektAkteApi, type ProjektBudget } from "../../../api/projektAkte";
import { EckdatenKachel } from "../../../components/apple/EckdatenKachel";
import { Karte } from "../../../components/apple/Karte";
import { STATUS_KREIS_KLASSE, STATUS_PILLE_KLASSE } from "../../../components/apple/status";
import { SkeletonList } from "../../../components/Skeleton";
import { useAuth } from "../../../context/AuthContext";
import type { Projekt } from "../../../types";
import { AMPEL_LABEL, AMPEL_TOKEN, geld, geldKurz } from "./akteDarstellung";
import { KostenKurve } from "./KostenKurve";

/** Plankosten je Auftrag, inline editierbar (Enter/Verlassen speichert, leer = kein Plan). */
function PlanZelle({ projektId, zeile, darf }: { projektId: string; zeile: ProjektBudget["auftraege"][number]; darf: boolean }) {
  const queryClient = useQueryClient();
  const [wert, setWert] = useState<string | null>(null);
  const speichern = useMutation({
    meta: { erfolg: "Plankosten gespeichert" },
    mutationFn: (neu: string | null) => projektAkteApi.auftragKostenPlan(zeile.auftrag_id, neu),
    onSettled: () => {
      setWert(null);
      for (const k of ["projekt-budget", "projekt-uebersicht", "projekt-auftraege"]) void queryClient.invalidateQueries({ queryKey: [k, projektId] });
    },
  });
  if (!darf) return <>{geldKurz(zeile.kosten_plan)}</>;
  const abschliessen = () => {
    if (wert === null) return;
    const roh = wert.trim().replace(/\./g, "").replace(",", ".");
    const alt = zeile.kosten_plan ?? "";
    if (roh === "" && alt === "") return setWert(null);
    if (roh !== "" && Number.isNaN(Number(roh))) return setWert(null);
    if (roh !== "" && Number(roh) === Number(alt)) return setWert(null);
    speichern.mutate(roh === "" ? null : Number(roh).toFixed(2));
  };
  return (
    <input
      aria-label={`Plankosten ${zeile.auftragsnummer ?? zeile.titel}`}
      inputMode="decimal"
      value={wert ?? (zeile.kosten_plan ? geldKurz(zeile.kosten_plan) : "")}
      placeholder="–"
      onFocus={() => setWert(zeile.kosten_plan ? String(Number(zeile.kosten_plan)).replace(".", ",") : "")}
      onChange={(e) => setWert(e.target.value)}
      onBlur={abschliessen}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setWert(null);
      }}
      className="field-ap h-7 w-[112px] min-w-[110px] text-right tabular-nums"
    />
  );
}

export function BudgetReiter({ projekt }: { projekt: Projekt }) {
  const navigate = useNavigate();
  const { hatRecht, currentUser } = useAuth();
  const { data: b, isLoading } = useQuery({ queryKey: ["projekt-budget", projekt.id], queryFn: () => projektAkteApi.budget(projekt.id) });
  if (isLoading || !b) return <SkeletonList count={4} />;

  const k = b.kennzahlen;
  const kostenAnteil = Number(k.kosten_plan) > 0 ? Math.min(100, (Number(k.kosten_ist) / Number(k.kosten_plan)) * 100) : 0;
  const ergebnis = Number(k.ergebnis_prognose);
  const nachtragOffen = Number(k.nachtrag_offen);
  const offeneNachtraege = b.auftraege.filter((a) => a.ist_nachtrag && a.ampel === "angebot").length;
  const anzahl = b.auftraege.filter((a) => !a.ist_nachtrag && a.ampel !== "angebot").length;
  const summe = (feld: "auftragswert" | "kosten_plan" | "kosten_ist" | "abgerechnet") => b.auftraege.reduce((s, a) => s + Number(a[feld] ?? 0), 0);
  const nachtragSumme = b.auftraege.filter((a) => a.ist_nachtrag || a.ampel === "angebot").reduce((s, a) => s + Number(a.auftragswert ?? 0), 0);
  const ka = b.kostenarten;
  const kostenZeilen = [
    { name: "Lohn", hinweis: `${ka.lohn.stunden.toLocaleString("de-DE", { maximumFractionDigits: 1 })} Std.`, betrag: Number(ka.lohn.betrag) },
    { name: "Material", hinweis: `aus ${ka.material.anzahl} Entnahmen`, betrag: Number(ka.material.betrag) },
    { name: "Fremdleistung", hinweis: "Eingangsrechnungen", betrag: Number(ka.fremdleistung.betrag) },
    { name: "Sonstiges", hinweis: "", betrag: Number(ka.sonstiges.betrag) },
  ];
  const kostenMax = Math.max(1, ...kostenZeilen.map((z) => z.betrag));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        <EckdatenKachel icon={HandCoins} label="Beauftragt" wert={geld(k.beauftragt)} zweiteZeile={`${anzahl} ${anzahl === 1 ? "Auftrag" : "Aufträge"}${nachtragOffen > 0 ? ` · + ${geld(k.nachtrag_offen)} Nachtrag offen${offeneNachtraege > 1 ? ` (${offeneNachtraege} Nachträge)` : ""}` : ""}`} />
        <EckdatenKachel
          icon={Euro}
          label="Kosten bisher"
          wert={<span>{geld(k.kosten_ist)} <span className="text-sekundaer font-normal text-label2">von {geld(k.kosten_plan)} Plan</span></span>}
          extra={<div aria-hidden="true" className="mt-2 h-[5px] overflow-hidden rounded-[9px] bg-fill2"><div className="h-full rounded-[9px] bg-tint-solid" style={{ width: `${kostenAnteil}%` }} /></div>}
        />
        <EckdatenKachel icon={Receipt} label="Abgerechnet" wert={<span>{geld(k.abgerechnet)} <span className="text-sekundaer font-normal text-label2">· {geld(k.offen)} offen</span></span>} zweiteZeile="Rechnungen ohne Entwurf und Storno" />
        <EckdatenKachel
          icon={TrendingUp}
          label="Ergebnis (Prognose)"
          wert={
            <span className={ergebnis < 0 ? "text-st-fehlt" : "text-st-erledigt"}>
              {ergebnis > 0 ? "+ " : ""}{geld(k.ergebnis_prognose)}
              {k.ergebnis_prozent != null && <span className="text-sekundaer font-normal"> {Math.round(k.ergebnis_prozent)} %</span>}
            </span>
          }
          zweiteZeile={k.plan_prozent != null ? `Plan ${Math.round(k.plan_prozent)} %` : undefined}
        />
      </div>

      {/* Seitenleiste erst ab 2xl neben der Tabelle: darunter braucht die Tabelle die ganze Breite (1280 px ohne Abschneiden). */}
      <div className="grid grid-cols-1 items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        {/* overflow-x-auto nur als Notnagel für sehr schmale Fenster */}
        <Karte innen={false} className="overflow-x-auto">
          <table className="w-full border-collapse whitespace-nowrap text-fliess">
            <thead>
              <tr className="border-b-[0.5px] border-sep text-left text-meta font-medium text-label2">
                <th scope="col" className="px-4 py-2.5">Auftrag</th>
                <th scope="col" className="px-2 py-2.5 text-right">Auftragswert</th>
                <th scope="col" className="px-2 py-2.5 text-right">Kosten Plan</th>
                <th scope="col" className="px-2 py-2.5 text-right">Kosten Ist</th>
                <th scope="col" className="px-2 py-2.5 text-right">Abgerechnet</th>
                <th scope="col" className="px-4 py-2.5 text-left">Stand</th>
              </tr>
            </thead>
            <tbody>
              {b.auftraege.map((a) => (
                <tr key={a.auftrag_id} className="border-b-[0.5px] border-sep">
                  <td className="px-4 py-2">
                    <button type="button" onClick={() => navigate(`/auftraege/${a.auftrag_id}`)} className="flex max-w-[220px] items-baseline gap-2 text-left">
                      <span className="shrink-0 tabular-nums text-label2">{a.auftragsnummer}</span>
                      <span className="truncate font-medium text-label">{a.titel}</span>
                    </button>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-label">{geldKurz(a.auftragswert)}{a.ist_nachtrag && <span className="block text-meta font-normal text-label2">Nachtrag</span>}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-label"><PlanZelle projektId={projekt.id} zeile={a} darf={hatRecht("projekte", "bearbeiten")} /></td>
                  <td className={`px-2 py-2 text-right tabular-nums ${a.ampel === "ueber_plan" ? "font-semibold text-st-fehlt" : "text-label"}`}>{geldKurz(a.kosten_ist)}</td>
                  <td className="px-2 py-2 text-right tabular-nums text-label">{geldKurz(a.abgerechnet)}</td>
                  <td className="px-4 py-2">
                    {/* Punkt + kurzer Text statt Pille: spart Breite, Farbe allein trägt den Stand nicht */}
                    <span className={`inline-flex items-center gap-1.5 text-meta font-[550] ${STATUS_PILLE_KLASSE[AMPEL_TOKEN[a.ampel]].replace(/\s?bg-\S+/, "")}`}>
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current ${STATUS_KREIS_KLASSE[AMPEL_TOKEN[a.ampel]]}`} aria-hidden="true" />
                      {a.ergebnis_prozent != null && a.ampel === "fertig" ? `${a.ergebnis_prozent > 0 ? "+ " : ""}${Math.round(a.ergebnis_prozent)} %` : AMPEL_LABEL[a.ampel]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="text-fliess font-semibold text-label">
                <td className="px-4 py-2.5">Projekt gesamt</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{geldKurz(summe("auftragswert") - nachtragSumme)}{nachtragSumme > 0 && <span className="block text-meta font-normal text-label2">+ {geldKurz(nachtragSumme)} Nachtrag</span>}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{geldKurz(k.kosten_plan)}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{geldKurz(summe("kosten_ist"))}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{geldKurz(summe("abgerechnet"))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
          <p className={`border-t-[0.5px] border-sep px-4 py-3 text-sekundaer ${b.kostensatz_fehlt ? "text-st-fehlt" : "text-label2"}`}>
            {b.kostensatz_fehlt
              ? "Es ist noch kein Kostensatz hinterlegt: Lohnkosten werden mit 0 € gerechnet. "
              : `Kosten Ist = Arbeitszeit × Kostensatz ${geld(b.kostensatz_stunde)}/Std. + Eingangsrechnungen + Material. `}
            {/* Die Mandanten-Einstellungen darf nur der Admin ändern. */}
            {currentUser?.role === "mandant_admin" && (
              <button type="button" onClick={() => navigate("/leistungsverzeichnis?kalkulation=1")} className="link-fein text-label">Kostensatz ändern</button>
            )}
          </p>
        </Karte>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-1">
          <Karte titel="Kosten kumuliert"><KostenKurve verlauf={b.verlauf} /></Karte>
          <Karte titel="Kosten nach Art">
            <ul className="space-y-3">
              {kostenZeilen.map((z) => (
                <li key={z.name}>
                  <div className="flex items-baseline justify-between gap-2 text-fliess">
                    <span><span className="font-medium text-label">{z.name}</span> <span className="text-sekundaer text-label2">{z.hinweis}</span></span>
                    <span className="tabular-nums text-label">{geld(z.betrag)}</span>
                  </div>
                  <div aria-hidden="true" className="mt-1 h-[5px] overflow-hidden rounded-[9px] bg-fill2"><div className="h-full rounded-[9px] bg-tint-solid" style={{ width: `${(z.betrag / kostenMax) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </Karte>
        </div>
      </div>
    </div>
  );
}
