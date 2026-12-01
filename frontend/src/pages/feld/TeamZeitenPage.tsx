import { useQuery } from "@tanstack/react-query";
import { Clock, FileText } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useId, useState } from "react";

import { FehlerZustand } from "../../components/FehlerZustand";
import { FeldSeitenkopf } from "../../components/feld/FeldSeitenkopf";
import { SkeletonList } from "../../components/Skeleton";
import { EmptyState } from "../../components/EmptyState";
import { ZeiterfassungTagesliste } from "../../components/ZeiterfassungTagesliste";
import { usersApi, zeiterfassungApi } from "../../api/endpoints";
import { useAuth } from "../../context/AuthContext";
import { istModulAktiv } from "../../utils/module";
import { montagDerWoche, toDateInput } from "../../utils/zeiterfassung";
import { istOfficeHost } from "../../office/hostname";
import { SeitenKopf } from "../../office/OfficeUi";
import { Select } from "../../components/apple/Select";

export function TeamZeitenPage() {
  const uid = useId();
  const navigate = useNavigate();
  const { hatRecht, currentUser } = useAuth();
  const darf = hatRecht("mitarbeiterverwaltung", "bearbeiten") && istModulAktiv(currentUser, "zeiterfassung");
  const kannAuswerten = istModulAktiv(currentUser, "statistik");

  const [technikerId, setTechnikerId] = useState<string>("");
  const [wocheMontag, setWocheMontag] = useState(() => montagDerWoche(new Date()));

  const { data: users, error: usersFehler, refetch: usersNeu } = useQuery({ queryKey: ["users"], queryFn: usersApi.list, enabled: darf });
  const techniker = (users ?? []).filter((u) => u.nur_zugewiesene_kunden);

  const wocheEnde = new Date(wocheMontag);
  wocheEnde.setDate(wocheMontag.getDate() + 6);

  const { data: wochenEintraege, isLoading, error: ladeFehler, refetch: neuLaden } = useQuery({
    queryKey: ["zeiterfassung-woche-team", technikerId, toDateInput(wocheMontag)],
    queryFn: () =>
      zeiterfassungApi.listFuerZeitraum({
        techniker_id: technikerId,
        von: toDateInput(wocheMontag),
        bis: toDateInput(wocheEnde),
      }),
    enabled: darf && !!technikerId,
  });

  async function exportieren() {
    const blob = await zeiterfassungApi.wochenzettelPdf(toDateInput(wocheMontag), technikerId);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank");
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }

  const office = istOfficeHost();

  return (
    <div className="space-y-4">
      {office ? (
        <SeitenKopf titel="Team-Zeiten" untertitel="Wochenübersicht der erfassten Arbeitszeiten je Techniker.">
          {technikerId && kannAuswerten && (
            <button type="button" onClick={exportieren} className="btn-ap-primary">
              <FileText size={14} strokeWidth={1.75} aria-hidden="true" /> Als PDF exportieren
            </button>
          )}
        </SeitenKopf>
      ) : (
        <FeldSeitenkopf titel="Team-Zeiten" />
      )}

      {usersFehler && !users && (
        <FehlerZustand fehler={usersFehler} was="Die Techniker" onErneut={() => void usersNeu()} />
      )}

      <div className={office ? "max-w-xs" : ""}>
        <label htmlFor={`${uid}-0`} className="mb-1 block text-fliess font-medium text-label">
          Techniker
        </label>
        <Select id={`${uid}-0`}
          value={technikerId}
          onChange={(e) => setTechnikerId(e.target.value)}
        >
          <option value="">Bitte wählen…</option>
          {techniker.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </div>

      {technikerId && (
        <div className={office ? "card-ap p-4" : "card-ap p-3"}>
          <div className="mb-2 flex items-center justify-between">
            <button
              onClick={() => {
                const vorherigeWoche = new Date(wocheMontag);
                vorherigeWoche.setDate(wocheMontag.getDate() - 7);
                setWocheMontag(vorherigeWoche);
              }}
              className={office ? "btn-ap" : "btn-touch rounded-md bg-fill px-3 py-1.5 text-sekundaer text-label "}
            >
              ← Woche
            </button>
            <span className="text-fliess font-medium text-label">
              {wocheMontag.toLocaleDateString("de-DE")} – {wocheEnde.toLocaleDateString("de-DE")}
            </span>
            <button
              onClick={() => {
                const naechsteWoche = new Date(wocheMontag);
                naechsteWoche.setDate(wocheMontag.getDate() + 7);
                setWocheMontag(naechsteWoche);
              }}
              className={office ? "btn-ap" : "btn-touch rounded-md bg-fill px-3 py-1.5 text-sekundaer text-label "}
            >
              Woche →
            </button>
          </div>

          {isLoading ? (
            <SkeletonList count={3} />
          ) : ladeFehler && !wochenEintraege ? (
            <FehlerZustand fehler={ladeFehler} was="Die Arbeitszeiten" onErneut={() => void neuLaden()} />
          ) : (wochenEintraege ?? []).length === 0 ? (
            <EmptyState icon={Clock} text="Keine Arbeitszeiten in dieser Woche." />
          ) : (
            <ZeiterfassungTagesliste
              eintraege={wochenEintraege!}
              onEintragKlick={(vorgangId) => navigate(`/vorgaenge/${vorgangId}`)}
            />
          )}

          {kannAuswerten && !office && (
            <div className="mt-2 flex items-center justify-end border-t border-sep pt-2 ">
              <button
                onClick={exportieren}
                className="btn-touch btn-ap px-4"
              >
                <FileText size={15} strokeWidth={2} /> Als PDF exportieren
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
