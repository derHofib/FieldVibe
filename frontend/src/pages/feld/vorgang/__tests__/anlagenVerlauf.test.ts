import { describe, expect, it } from "vitest";

import type { VorgangEvent } from "../../../../types";
import { anlageAngelegtPayload, buendleAnlageEvents } from "../anlagenVerlauf";

function event(id: number, minute: number, extra: Partial<VorgangEvent> = {}): VorgangEvent {
  return {
    id,
    vorgang_id: "v",
    event_type: "anlage_angelegt",
    author_user_id: "u1",
    is_system: false,
    kundensichtbar: false,
    body: null,
    payload: { anlage_id: `a${id}`, bezeichnung: `Wallbox ${id}`, anlagentyp: "Ladestation" },
    ref_entity_type: null,
    ref_entity_id: null,
    client_uuid: null,
    created_at: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString(),
    foto_url: null,
    foto_thumbnail_url: null,
    unterschrift_url: null,
    dokument_url: null,
    dokument_dateiname: null,
    ...extra,
  };
}

describe("buendleAnlageEvents", () => {
  it("bündelt drei Events derselben Person innerhalb von 2 Minuten (Liste neueste zuerst)", () => {
    const r = buendleAnlageEvents([event(3, 2), event(2, 1), event(1, 0)]);
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe(3);
    expect(anlageAngelegtPayload(r[0])).toEqual({
      anzahl: 3,
      bezeichnungen: ["Wallbox 1", "Wallbox 2", "Wallbox 3"],
      anlagentypen: ["Ladestation"],
    });
  });

  it("trennt bei größerem Abstand, anderer Person oder dazwischenliegendem Event", () => {
    expect(buendleAnlageEvents([event(2, 10), event(1, 0)])).toHaveLength(2);
    expect(buendleAnlageEvents([event(2, 1, { author_user_id: "u2" }), event(1, 0)])).toHaveLength(2);
    const dazwischen = event(2, 1, { event_type: "kommentar" });
    expect(buendleAnlageEvents([event(3, 2), dazwischen, event(1, 0)])).toHaveLength(3);
  });

  it("kettet nicht ohne Obergrenze: das Fenster läuft ab dem ersten Event der Gruppe", () => {
    // Minuten 0, 1,5, 3, 4,5: jeder Abstand < 2 min, aber ab Gruppenbeginn nur 0 und 1,5 im Fenster
    const mitSekunden = (id: number, sek: number) => {
      const e = event(id, 0);
      return { ...e, created_at: new Date(Date.UTC(2026, 11, 1, 10, 0, sek)).toISOString() };
    };
    const r = buendleAnlageEvents([mitSekunden(4, 270), mitSekunden(3, 180), mitSekunden(2, 90), mitSekunden(1, 0)]);
    expect(r.map((e) => e.id)).toEqual([4, 2]);
    expect(anlageAngelegtPayload(r[1]).bezeichnungen).toEqual(["Wallbox 1", "Wallbox 2"]);
    expect(anlageAngelegtPayload(r[0]).bezeichnungen).toEqual(["Wallbox 3", "Wallbox 4"]);
  });

  it("lässt ein einzelnes Event unverändert und liefert anzahl 1", () => {
    const e = event(1, 0);
    const r = buendleAnlageEvents([e]);
    expect(r[0]).toBe(e);
    expect(anlageAngelegtPayload(e).anzahl).toBe(1);
  });
});
