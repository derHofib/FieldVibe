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
vi.mock("../../api/client", () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiFetchForm: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

import { ApiError } from "../../api/client";
import { getOutboxItems, queueAnlageImVorgang, syncOutbox } from "../outbox";

beforeEach(() => {
  speicher.clear();
  apiFetch.mockReset();
  Object.defineProperty(navigator, "onLine", { value: true, configurable: true });
});

describe("Outbox: anlage_im_vorgang", () => {
  it("legt die Client-ID als id in den Body", async () => {
    const uuid = await queueAnlageImVorgang("v-1", { bezeichnung: "Wallbox 1" });
    const [item] = await getOutboxItems("v-1");
    expect(item.kind).toBe("anlage_im_vorgang");
    expect(item.client_uuid).toBe(uuid);
    expect(item.anlageNeu).toMatchObject({ id: uuid, bezeichnung: "Wallbox 1" });
  });

  it("übernimmt eine vorhandene Client-ID aus dem Body (idempotenter Wiederholversuch)", async () => {
    const uuid = await queueAnlageImVorgang("v-1", { id: "fest-1", bezeichnung: "Wallbox 1" });
    expect(uuid).toBe("fest-1");
  });

  it("sendet per POST .../anlagen/neu mit id und entfernt den Eintrag", async () => {
    apiFetch.mockResolvedValue({});
    const uuid = await queueAnlageImVorgang("v-1", { bezeichnung: "Wallbox 1", seriennummer: "123" });
    await syncOutbox();
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/vorgaenge/v-1/anlagen/neu",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(apiFetch.mock.calls[0][1].body as string);
    expect(body).toMatchObject({ id: uuid, bezeichnung: "Wallbox 1", seriennummer: "123" });
    expect(speicher.size).toBe(0);
  });

  it("markiert einen vom Server abgelehnten Eintrag als failed, statt ihn zu wiederholen", async () => {
    apiFetch.mockRejectedValue(new ApiError(409, "Vorgang ist abgeschlossen"));
    await queueAnlageImVorgang("v-1", { bezeichnung: "Wallbox 1" });
    await syncOutbox();
    const [item] = await getOutboxItems("v-1");
    expect(item.failed).toBe(true);
    expect(item.errorMessage).toBe("Vorgang ist abgeschlossen");
  });

  it("behält den Eintrag bei Netzfehler für den nächsten Sync", async () => {
    apiFetch.mockRejectedValue(new TypeError("Failed to fetch"));
    await queueAnlageImVorgang("v-1", { bezeichnung: "Wallbox 1" });
    await syncOutbox();
    const [item] = await getOutboxItems("v-1");
    expect(item.failed).toBeUndefined();
  });
});
