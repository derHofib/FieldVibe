import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OutboxItem } from "../db";

const speicher = new Map<string, OutboxItem>();
vi.mock("../db", () => ({
  getDb: async () => ({
    put: async (_s: string, item: OutboxItem) => void speicher.set(item.client_uuid, item),
    getAll: async () => [...speicher.values()],
    delete: async (_s: string, key: string) => void speicher.delete(key),
    count: async () => speicher.size,
  }),
}));

const apiFetch = vi.fn();
const apiFetchForm = vi.fn();
vi.mock("../../api/client", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiFetchForm: (...args: unknown[]) => apiFetchForm(...args),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

import { getProjektOutboxItems, queueBautagebuchFoto, queueBautagebuchNotiz, queueBehinderung, syncOutbox } from "../outbox";

const BYTES: Uint8Array<ArrayBuffer> = new Uint8Array([9, 8, 7]);
function foto(): File {
  const file = new File([BYTES], "riss.jpg", { type: "image/jpeg" });
  file.arrayBuffer = async () => BYTES.slice().buffer;
  return file;
}

beforeEach(() => {
  speicher.clear();
  apiFetch.mockReset();
  apiFetchForm.mockReset();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("Outbox: Projekt-Bautagebuch", () => {
  it("speichert das Foto als Bytes und sendet es an heute/foto", async () => {
    apiFetchForm.mockResolvedValue({});
    await queueBautagebuchFoto("p1", foto(), "riss.jpg");
    const [item] = await getProjektOutboxItems("p1");
    expect(item).toMatchObject({ kind: "bautagebuch_foto", vorgang_id: null, projektId: "p1", fotoTyp: "image/jpeg" });
    expect(new Uint8Array(item.fotoDaten!)).toEqual(BYTES);
    expect(item.fotoBlob).toBeUndefined();

    await syncOutbox();
    expect(apiFetchForm.mock.calls[0][0]).toBe("/api/projekte/p1/bautagebuch/heute/foto");
    const datei = (apiFetchForm.mock.calls[0][1] as FormData).get("datei") as File;
    expect(datei.size).toBe(BYTES.length);
    const form = apiFetchForm.mock.calls[0][1] as FormData;
    expect(form.get("datum")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(form.get("client_uuid")).toBe(item.client_uuid);
    expect(speicher.size).toBe(0);
  });

  it("sendet Notiz und Behinderung als JSON in Reihenfolge", async () => {
    apiFetch.mockResolvedValue({});
    await queueBautagebuchNotiz("p1", "Beton geliefert", "leistung");
    await queueBehinderung("p1", { beginn: "2026-12-06", ursache: "Zufahrt gesperrt", folgen: null });
    await syncOutbox();
    expect(apiFetch.mock.calls[0][0]).toBe("/api/projekte/p1/bautagebuch/heute/notiz");
    const notiz = JSON.parse(apiFetch.mock.calls[0][1].body);
    expect(notiz).toMatchObject({ text: "Beton geliefert", art: "leistung" });
    expect(notiz.datum).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(notiz.client_uuid).toEqual(expect.any(String));
    expect(apiFetch.mock.calls[1][0]).toBe("/api/projekte/p1/behinderungen");
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toMatchObject({ beginn: "2026-12-06", ursache: "Zufahrt gesperrt", client_uuid: expect.any(String) });
    expect(speicher.size).toBe(0);
  });

  it("abgelehnte Einträge (409, z. B. Eintrag schon abgeschlossen) bleiben als fehlgeschlagen stehen", async () => {
    const { ApiError } = await import("../../api/client");
    apiFetch.mockRejectedValue(new ApiError(409, "Eintrag ist abgeschlossen"));
    await queueBautagebuchNotiz("p1", "zu spät", "leistung");
    await syncOutbox();
    const [item] = await getProjektOutboxItems("p1");
    expect(item).toMatchObject({ failed: true, errorMessage: "Eintrag ist abgeschlossen" });
    expect(await getProjektOutboxItems("p2")).toEqual([]);
  });
});
