import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProjektDatei } from "../../api/projektAkte";
import type { ProjektDateiCache } from "../db";

const speicher = new Map<string, ProjektDateiCache>();
vi.mock("../db", () => ({
  getDb: async () => ({
    put: async (_s: string, v: ProjektDateiCache) => void speicher.set(v.id, v),
    get: async (_s: string, id: string) => speicher.get(id),
    delete: async (_s: string, id: string) => void speicher.delete(id),
    getAllFromIndex: async (_s: string, _i: string, projektId: string) => [...speicher.values()].filter((v) => v.projekt_id === projektId),
  }),
}));

import { MAX_OFFLINE_BYTES, getCachedProjektDateien, projektDateiBlob, projektDateienAbgleichen, projektDateienLaden } from "../projektDateien";

const datei = (id: string, groesse = 1000): ProjektDatei =>
  ({ id, ordner: "Pläne", dateiname: `${id}.pdf`, mime: "application/pdf", groesse, stand: "A", auftrag_id: null, auftragsnummer: null, sichtbar_feld: true, sichtbar_portal: false, hochgeladen_von_name: null, created_at: "2026-12-04T00:00:00Z", aeltere_staende: 0 }) as ProjektDatei;

beforeEach(() => speicher.clear());

describe("Offline-Speicher der Projektpläne", () => {
  it("lädt Dateien bis 20 MB als Bytes und überspringt größere", async () => {
    const liste = [datei("a"), datei("gross", MAX_OFFLINE_BYTES + 1)];
    await projektDateienAbgleichen("p1", liste);
    const holen = vi.fn(async () => ({ daten: new Uint8Array([1, 2, 3]).buffer, typ: null }));
    await projektDateienLaden("p1", liste, holen);
    expect(holen).toHaveBeenCalledTimes(1);
    const gespeichert = await getCachedProjektDateien("p1");
    expect(gespeichert.map((g) => [g.id, !!g.daten])).toEqual([["a", true], ["gross", false]]);
    expect((await projektDateiBlob("a"))?.type).toBe("application/pdf");
    expect(await projektDateiBlob("gross")).toBeNull();
  });

  it("lädt eine bereits gespeicherte Datei nicht erneut und wirft verdrängte Stände raus", async () => {
    await projektDateienAbgleichen("p1", [datei("alt")]);
    await projektDateienLaden("p1", [datei("alt")], async () => ({ daten: new Uint8Array([1]).buffer, typ: null }));
    const holen = vi.fn(async () => ({ daten: new Uint8Array([2]).buffer, typ: null }));
    await projektDateienAbgleichen("p1", [datei("neu")]);
    await projektDateienLaden("p1", [datei("neu")], holen);
    expect((await getCachedProjektDateien("p1")).map((g) => g.id)).toEqual(["neu"]);
    // Erneuter Lauf mit derselben Liste: keine weiteren Downloads
    await projektDateienLaden("p1", [datei("neu")], holen);
    expect(holen).toHaveBeenCalledTimes(1);
  });

  it("ein fehlgeschlagener Download bricht die übrigen nicht ab", async () => {
    const liste = [datei("a"), datei("b")];
    await projektDateienAbgleichen("p1", liste);
    await projektDateienLaden("p1", liste, async (d) => {
      if (d.id === "a") throw new Error("Netz");
      return { daten: new Uint8Array([1]).buffer, typ: null };
    });
    const g = await getCachedProjektDateien("p1");
    expect(g.find((x) => x.id === "a")?.daten).toBeUndefined();
    expect(g.find((x) => x.id === "b")?.daten).toBeDefined();
  });
});
