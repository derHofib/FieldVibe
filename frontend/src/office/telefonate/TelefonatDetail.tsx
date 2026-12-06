import { Bell, CalendarClock, Check, PhoneIncoming, PhoneOutgoing, Timer, User } from "lucide-react";

import { EckdatenKachel } from "../../components/apple/EckdatenKachel";
import { Karte } from "../../components/apple/Karte";
import { StatusPille } from "../../components/apple/StatusPille";
import { VerknuepfungsLink } from "../../components/apple/VerknuepfungsLink";
import type { Telefonat } from "../../types";
import {
  TELEFONAT_ERGEBNIS_LABEL,
  TELEFONAT_RICHTUNG_LABEL,
  formatDauer,
  istRueckrufOffen,
} from "../../utils/telefonat";
import { ergebnisToken, zeit } from "./telefonatDarstellung";

/** Detail eines Telefonats (rechte Spalte der Liste). Bearbeiten und "Rückruf erledigt" nur mit `darfBearbeiten`. */
export function TelefonatDetail({
  telefonat,
  darfBearbeiten,
  onBearbeiten,
  onRueckrufErledigt,
  rueckrufLaeuft,
}: {
  telefonat: Telefonat;
  darfBearbeiten: boolean;
  onBearbeiten: () => void;
  onRueckrufErledigt: () => void;
  rueckrufLaeuft: boolean;
}) {
  const t = telefonat;
  const RichtungIcon = t.richtung === "ausgehend" ? PhoneOutgoing : PhoneIncoming;
  const rueckrufOffen = istRueckrufOffen(t);
  const rueckrufUeberfaellig = rueckrufOffen && new Date(t.rueckruf_am as string).getTime() < Date.now();

  return (
    <section aria-label="Telefonat" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="ap-heading text-titel-mobil font-semibold text-label">{t.partner_name}</h2>
          {t.partner_nummer && <p className="mt-0.5 text-sekundaer tabular-nums text-label2">{t.partner_nummer}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <StatusPille status={ergebnisToken(t.ergebnis)} label={TELEFONAT_ERGEBNIS_LABEL[t.ergebnis]} />
            {rueckrufOffen && (
              <StatusPille status={rueckrufUeberfaellig ? "fehlt" : "wartet"} label={rueckrufUeberfaellig ? "Rückruf überfällig" : "Rückruf offen"} />
            )}
          </div>
        </div>
        {darfBearbeiten && (
          <div className="flex shrink-0 items-center gap-2">
            {rueckrufOffen && (
              <button type="button" onClick={onRueckrufErledigt} disabled={rueckrufLaeuft} className="btn-ap disabled:opacity-50">
                <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                Rückruf erledigt
              </button>
            )}
            <button type="button" onClick={onBearbeiten} className="btn-ap">
              Bearbeiten
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 @2xl:grid-cols-3">
        <EckdatenKachel icon={CalendarClock} label="Beginn" wert={zeit(t.beginn)} zweiteZeile={t.erstellt_via === "claude" ? "Per Claude erfasst" : undefined} />
        <EckdatenKachel icon={Timer} label="Dauer" wert={formatDauer(t.dauer_sekunden) ?? "–"} />
        <EckdatenKachel icon={RichtungIcon} label="Richtung" wert={TELEFONAT_RICHTUNG_LABEL[t.richtung]} />
        <EckdatenKachel
          icon={Bell}
          label="Rückruf"
          wert={t.rueckruf_am ? (t.rueckruf_erledigt_am ? "Erledigt" : zeit(t.rueckruf_am)) : "Keiner"}
          zweiteZeile={t.rueckruf_erledigt_am ? zeit(t.rueckruf_erledigt_am) : undefined}
          iconKlasse={rueckrufUeberfaellig ? "text-st-fehlt" : undefined}
        />
        <EckdatenKachel icon={User} label="Erfasst von" wert={t.erfasst_von_name ?? "–"} />
      </div>

      <Karte titel="Zuordnung">
        <dl className="space-y-1.5 text-fliess">
          <div className="flex gap-3">
            <dt className="w-24 shrink-0 text-label2">Kunde</dt>
            <dd className="min-w-0 text-label">
              {t.kunde_id ? <VerknuepfungsLink to={`/kunden/${t.kunde_id}`}>{t.kunde_name ?? "Kunde"}</VerknuepfungsLink> : "–"}
            </dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-24 shrink-0 text-label2">Einsatz</dt>
            <dd className="min-w-0 text-label">
              {t.vorgang_id ? (
                <VerknuepfungsLink to={`/vorgaenge/${t.vorgang_id}`} title={t.vorgang_titel ?? undefined}>
                  {t.vorgang_nummer ?? "Einsatz"}
                  {t.vorgang_titel ? ` · ${t.vorgang_titel}` : ""}
                </VerknuepfungsLink>
              ) : (
                <span className="text-label2">ohne Einsatz</span>
              )}
            </dd>
          </div>
        </dl>
      </Karte>

      <Karte titel="Notiz">
        {t.notiz ? <p className="whitespace-pre-wrap text-fliess text-label">{t.notiz}</p> : <p className="text-fliess text-label2">Keine Notiz.</p>}
      </Karte>
    </section>
  );
}
