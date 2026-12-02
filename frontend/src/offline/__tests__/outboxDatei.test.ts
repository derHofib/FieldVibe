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

import { getOutboxItems, queueDokument, queueFoto, queueKommentar, syncOutbox } from "../outbox";

const BYTES: Uint8Array<ArrayBuffer> = new Uint8Array([1, 2, 3, 4, 5]);

// jsdom kennt Blob.arrayBuffer nicht zuverlaessig; Test-Polyfill statt Produktcode.
function blobMitBytes(bytes: Uint8Array<ArrayBuffer>, typ: string): Blob {
  const blob = new Blob([bytes], { type: typ });
  blob.arrayBuffer = async () => bytes.slice().buffer;
  return blob;
}

function dateiMitBytes(bytes: Uint8Array<ArrayBuffer>, name: string, typ: string): File {
  const file = new File([bytes], name, { type: typ });
  file.arrayBuffer = async () => bytes.slice().buffer;
  return file;
}

function unlesbarerBlob(): Blob {
  const blob = new Blob([BYTES], { type: "image/jpeg" });
  blob.arrayBuffer = () => Promise.reject(new Error("NotReadableError"));
  return blob;
}

beforeEach(() => {
  speicher.clear();
  apiFetch.mockReset();
  apiFetchForm.mockReset();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("Outbox: Foto/Dokument als Bytes", () => {
  it("queueFoto speichert fotoDaten statt fotoBlob", async () => {
    await queueFoto("v-1", dateiMitBytes(BYTES, "a.jpg", "image/jpeg"), "a.jpg", false);
    const [item] = await getOutboxItems("v-1");
    expect(new Uint8Array(item.fotoDaten!)).toEqual(BYTES);
    expect(item.fotoTyp).toBe("image/jpeg");
    expect(item.fotoBlob).toBeUndefined();
  });

  it("sendet das Foto als file-Teil und entfernt den Eintrag", async () => {
    apiFetchForm.mockResolvedValue({});
    const uuid = await queueFoto("v-1", dateiMitBytes(BYTES, "a.jpg", "image/jpeg"), "a.jpg", true);
    await syncOutbox();
    expect(apiFetchForm).toHaveBeenCalledTimes(1);
    expect(apiFetchForm.mock.calls[0][0]).toBe("/api/vorgaenge/v-1/events/foto");
    const fd = apiFetchForm.mock.calls[0][1] as FormData;
    const file = fd.get("file") as File;
    expect(file.size).toBe(BYTES.length);
    expect(file.name).toBe("a.jpg");
    expect(fd.get("client_uuid")).toBe(uuid);
    expect(speicher.size).toBe(0);
  });

  it("stellt einen mit 'file: Field required' abgelehnten Legacy-Eintrag mit lesbarem Blob wieder her und sendet ihn", async () => {
    apiFetchForm.mockResolvedValue({});
    speicher.set("alt-1", {
      client_uuid: "alt-1",
      vorgang_id: "v-1",
      kind: "foto",
      fotoBlob: blobMitBytes(BYTES, "image/jpeg"),
      fotoName: "alt.jpg",
      created_at: "2026-01-01T00:00:00Z",
      failed: true,
      errorMessage: "file: Field required",
    });
    await syncOutbox();
    expect(apiFetchForm).toHaveBeenCalledTimes(1);
    const fd = apiFetchForm.mock.calls[0][1] as FormData;
    expect((fd.get("file") as File).size).toBe(BYTES.length);
    expect(speicher.size).toBe(0);
  });

  it("markiert Legacy-Eintrag mit unlesbarem Blob lokal als verloren, ohne die Queue zu blockieren", async () => {
    speicher.set("alt-2", {
      client_uuid: "alt-2",
      vorgang_id: "v-1",
      kind: "foto",
      fotoBlob: unlesbarerBlob(),
      fotoName: "alt.jpg",
      created_at: "2026-01-01T00:00:00Z",
      failed: true,
      errorMessage: "file: Field required",
    });
    apiFetch.mockResolvedValue({});
    await queueKommentar("v-1", "Hallo", false);
    await syncOutbox();
    expect(apiFetchForm).not.toHaveBeenCalled();
    expect(apiFetch).toHaveBeenCalledTimes(1);
    const alt = speicher.get("alt-2")!;
    expect(alt.failed).toBe(true);
    expect(alt.fehlerLokal).toBe(true);
    expect(alt.errorMessage).toBe("Foto ist auf dem Gerät nicht mehr vorhanden, bitte neu aufnehmen");
    expect(speicher.size).toBe(1);
  });

  it("verlorene Datei in einem noch nicht fehlgeschlagenen Eintrag blockiert die Queue nicht", async () => {
    speicher.set("alt-3", {
      client_uuid: "alt-3",
      vorgang_id: "v-1",
      kind: "dokument",
      dokumentBlob: unlesbarerBlob(),
      dokumentName: "x.pdf",
      created_at: "2026-01-01T00:00:00Z",
    });
    apiFetch.mockResolvedValue({});
    await queueKommentar("v-1", "Hallo", false);
    await syncOutbox();
    expect(apiFetchForm).not.toHaveBeenCalled();
    expect(speicher.get("alt-3")).toMatchObject({
      failed: true,
      fehlerLokal: true,
      errorMessage: "Datei ist auf dem Gerät nicht mehr vorhanden, bitte neu anhängen",
    });
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });

  it("Dokument: speichert dokumentDaten und sendet es als file-Teil", async () => {
    apiFetchForm.mockResolvedValue({});
    const uuid = await queueDokument("v-1", dateiMitBytes(BYTES, "x.pdf", ""), "x.pdf", false);
    const [item] = await getOutboxItems("v-1");
    expect(new Uint8Array(item.dokumentDaten!)).toEqual(BYTES);
    expect(item.dokumentTyp).toBe("application/octet-stream");
    expect(item.dokumentBlob).toBeUndefined();
    await syncOutbox();
    expect(apiFetchForm.mock.calls[0][0]).toBe("/api/vorgaenge/v-1/events/dokument");
    const fd = apiFetchForm.mock.calls[0][1] as FormData;
    expect((fd.get("file") as File).size).toBe(BYTES.length);
    expect(fd.get("client_uuid")).toBe(uuid);
    expect(speicher.size).toBe(0);
  });
});
