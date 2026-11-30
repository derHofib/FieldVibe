import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ScrollText } from "lucide-react";
import { Link } from "react-router-dom";

import { auditLogApi, mandantenApi, systemApi, usersApi } from "../api/endpoints";
import { EmptyState } from "../components/EmptyState";
import { FehlerZustand } from "../components/FehlerZustand";
import { Skeleton, SkeletonList } from "../components/Skeleton";
import { Sparkline } from "../components/Sparkline";
import { useAuth } from "../context/AuthContext";
import { aktivitaetLabel } from "../utils/anzeigeNamen";

function SystemStatus() {
  const { data: health, isLoading, isError } = useQuery({
    queryKey: ["system-health"],
    queryFn: systemApi.healthz,
    // /healthz braucht kein Login, aber ein haengender Backend-Container
    // soll hier trotzdem sichtbar werden statt endlos zu laden.
    retry: 1,
  });

  if (isLoading) return <Skeleton className="h-12 w-full rounded-lg" />;

  const ok = !isError && health?.status === "ok";
  return (
    <div
      className={`flex items-center justify-between rounded-lg px-4 py-3 text-fliess ${
        ok
          ? "bg-st-erledigt-bg text-st-erledigt  "
          : "bg-st-fehlt-bg text-st-fehlt  "
      }`}
    >
      <span className="flex items-center gap-1.5 font-medium">
        {ok ? (
          <>
            <CheckCircle2 size={15} strokeWidth={2} /> Backend erreichbar
          </>
        ) : (
          <>
            <AlertTriangle size={15} strokeWidth={2} /> Backend nicht erreichbar
          </>
        )}
      </span>
      <span className="text-sekundaer">
        {health?.scheduler_letzter_lauf
          ? `Letzter Scheduler-Lauf: ${new Date(health.scheduler_letzter_lauf).toLocaleString("de-DE")}`
          : "Scheduler noch ohne erfolgreichen Lauf"}
      </span>
    </div>
  );
}

// Ampel-Schwellen fuer CPU/RAM/Speicher: <70% unauffaellig, 70-90% Warnung,
// >90% kritisch -- dieselbe Einteilung fuer alle drei Metriken, damit die
// Kacheln auf den ersten Blick vergleichbar sind.
function ampelFarbe(percent: number): { bar: string; text: string; spark: string } {
  if (percent >= 90) return { bar: "bg-st-fehlt-dot", text: "text-st-fehlt ", spark: "var(--st-fehlt-dot)" };
  if (percent >= 70) return { bar: "bg-st-arbeit-dot", text: "text-st-arbeit ", spark: "var(--st-arbeit-dot)" };
  return { bar: "bg-st-erledigt-dot", text: "text-st-erledigt ", spark: "var(--st-erledigt-dot)" };
}

function ResourceRow({
  label,
  percent,
  detail,
  verlauf,
}: {
  label: string;
  percent: number;
  detail: string;
  verlauf: number[];
}) {
  const farbe = ampelFarbe(percent);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="text-fliess font-medium text-label">{label}</span>
        <span className={`text-fliess font-bold ${farbe.text}`}>{Math.round(percent)}%</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-fill">
        <div
          className={`h-full rounded-full transition-all ${farbe.bar}`}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3">
        <span className="text-sekundaer text-label2">{detail}</span>
        <Sparkline values={verlauf} color={farbe.spark} />
      </div>
    </div>
  );
}

function ServerAuslastung() {
  // Alle 15s neu laden, passend zum Sample-Takt im Backend (siehe
  // app/services/system_resources_service.py) -- so hinkt die Anzeige nicht
  // unnoetig hinter frischen Werten her.
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["system-resources"],
    queryFn: systemApi.resources,
    refetchInterval: 15000,
  });

  if (isLoading) return <Skeleton className="h-32 w-full rounded-lg" />;
  if (!data) return <FehlerZustand fehler={error} was="Die Server-Auslastung" onErneut={() => void refetch()} />;
  const { aktuell, verlauf } = data;
  // Ringpuffer-Verlauf + aktueller Live-Wert als letzter Punkt, damit die
  // Sparkline nicht bis zum naechsten Poll hinter der Prozent-Zahl zurueckbleibt.
  const reihe = (feld: "cpu_percent" | "ram_percent" | "disk_percent") => [
    ...verlauf.map((s) => s[feld]),
    aktuell[feld],
  ];

  return (
    <section>
      <h2 className="mb-3 text-zeile font-bold text-label">Server-Auslastung</h2>
      <div className="card-ap grid grid-cols-1 gap-5 p-4 sm:grid-cols-3">
        <ResourceRow label="CPU" percent={aktuell.cpu_percent} detail="aktuelle Auslastung" verlauf={reihe("cpu_percent")} />
        <ResourceRow
          label="RAM"
          percent={aktuell.ram_percent}
          detail={`${(aktuell.ram_used_mb / 1024).toFixed(1)} / ${(aktuell.ram_total_mb / 1024).toFixed(1)} GB`}
          verlauf={reihe("ram_percent")}
        />
        <ResourceRow
          label="Speicher"
          percent={aktuell.disk_percent}
          detail={`${aktuell.disk_used_gb.toFixed(0)} / ${aktuell.disk_total_gb.toFixed(0)} GB`}
          verlauf={reihe("disk_percent")}
        />
      </div>
    </section>
  );
}

function StatKachel({ label, value, sub, laedt = false }: { label: string; value: string; sub?: string; laedt?: boolean }) {
  return (
    <div className="card-ap p-4">
      <div className="text-meta font-medium text-label2">
        {label}
      </div>
      {laedt ? (
        <Skeleton className="mt-2 h-6 w-12" />
      ) : (
        <div className="mt-1 text-titel-mobil font-bold text-label">{value}</div>
      )}
      {sub && <div className="mt-0.5 text-sekundaer text-label2">{sub}</div>}
    </div>
  );
}

export function UebersichtPage() {
  // mandanten/audit-log sind super_admin-only: siehe MandantenPage fuer den
  // Impersonation-Race, den dieses Disablen abfaengt.
  const { isImpersonating } = useAuth();
  const { data: mandanten, isLoading: mandantenLaedt, error: mandantenFehler, refetch: mandantenNeu } = useQuery({
    queryKey: ["mandanten"],
    queryFn: mandantenApi.list,
    enabled: !isImpersonating,
  });
  const { data: users, isLoading: usersLaedt, error: usersFehler, refetch: usersNeu } = useQuery({
    queryKey: ["users", "auswahl"],
    queryFn: usersApi.auswahl,
  });
  const { data: letzteEintraege, isLoading: eintraegeLaedt, error: eintraegeFehler, refetch: eintraegeNeu } = useQuery({
    queryKey: ["audit-log", { limit: 5 }],
    queryFn: () => auditLogApi.list({ limit: 5 }),
    enabled: !isImpersonating,
  });

  const mandantenAktiv = mandanten?.filter((m) => m.status === "aktiv").length ?? 0;
  const accountsAktiv = users?.filter((u) => u.aktiv).length ?? 0;

  return (
    <div className="space-y-8">
      <SystemStatus />

      {((mandantenFehler && !mandanten) || (usersFehler && !users)) && (
        <FehlerZustand
          fehler={mandantenFehler ?? usersFehler}
          was="Die Kennzahlen"
          onErneut={() => {
            void mandantenNeu();
            void usersNeu();
          }}
        />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatKachel
          label="Mandanten"
          value={mandanten ? String(mandantenAktiv) : "–"}
          laedt={mandantenLaedt}
          sub={mandanten ? `${mandantenAktiv} aktiv von ${mandanten.length} gesamt` : undefined}
        />
        <StatKachel
          label="Accounts"
          value={users ? String(accountsAktiv) : "–"}
          laedt={usersLaedt}
          sub={users ? `${accountsAktiv} aktiv von ${users.length} gesamt` : undefined}
        />
        <StatKachel
          label="Audit-Log"
          value={letzteEintraege ? String(letzteEintraege.length) : "–"}
          laedt={eintraegeLaedt}
          sub="letzte Einträge (siehe unten)"
        />
      </div>

      <ServerAuslastung />

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-zeile font-bold text-label">Letzte Aktivität</h2>
          <Link
            to="/audit-log"
            className="text-fliess font-medium text-tint-text hover:underline"
          >
            Gesamtes Audit-Log →
          </Link>
        </div>
        {eintraegeLaedt ? (
          <SkeletonList count={3} />
        ) : eintraegeFehler && !letzteEintraege ? (
          <FehlerZustand fehler={eintraegeFehler} was="Die letzte Aktivität" onErneut={() => void eintraegeNeu()} />
        ) : letzteEintraege && letzteEintraege.length > 0 ? (
          <ul className="card-ap divide-y divide-sep text-fliess">
            {letzteEintraege.map((e) => (
              <li key={e.id} className="flex items-center justify-between px-4 py-3">
                <span className="font-medium text-label">{aktivitaetLabel(e.aktion)}</span>
                <span className="text-label2">
                  {new Date(e.created_at).toLocaleString("de-DE", { timeZone: "Europe/Berlin" })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={ScrollText} text="Noch keine Aktivität. Anmeldungen als Mandant und andere Plattform-Aktionen erscheinen hier." />
        )}
      </section>
    </div>
  );
}
