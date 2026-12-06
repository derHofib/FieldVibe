import { describe, expect, it } from "vitest";

import { NAV_SEITEN, WORKSPACES } from "../config/navSeiten";
import { aktiverNavKey, fuerOffice, workspaceFuerRoute } from "./navAktiv";

const seiten = fuerOffice(NAV_SEITEN);
const seite = (key: string) => seiten.find((s) => s.key === key);

describe("aktiverNavKey", () => {
  it("markiert die Auftragsliste und ihre Detailseiten", () => {
    expect(aktiverNavKey("/auftraege", seiten)).toBe("auftraege");
    expect(aktiverNavKey("/auftraege/abc/einsaetze/def", seiten)).toBe("auftraege");
    expect(aktiverNavKey("/neu", seiten)).toBe("auftraege");
  });

  it("markiert Unterseiten unter dem Eintrag, zu dem sie gehören", () => {
    expect(aktiverNavKey("/rechnungen/1", seiten)).toBe("rechnungen");
    expect(aktiverNavKey("/angebote/1", seiten)).toBe("angebote");
    expect(aktiverNavKey("/kunden/abc", seiten)).toBe("kunden");
    expect(aktiverNavKey("/standorte/1", seiten)).toBe("kunden");
    expect(aktiverNavKey("/bestellungen/1", seiten)).toBe("material");
  });

  it("verwechselt Präfixe nicht", () => {
    expect(aktiverNavKey("/rechnungseingang", seiten)).toBe("rechnungseingang");
    expect(aktiverNavKey("/rechnungseingang/abc/vollbild", seiten)).toBe("rechnungseingang");
  });

  it("gibt null zurück, wenn nichts passt", () => {
    expect(aktiverNavKey("/suche", seiten)).toBeNull();
  });
});

describe("fuerOffice", () => {
  it("blendet Meldungen im Office aus, die Feld-Navigation behält sie", () => {
    expect(seite("meldungen")).toBeUndefined();
    expect(NAV_SEITEN.some((s) => s.key === "meldungen")).toBe(true);
  });
});

describe("workspaceFuerRoute", () => {
  it("wählt den Workspace der Seite, auch wenn ein anderer gemerkt ist", () => {
    expect(workspaceFuerRoute(seite("rechnungen"), WORKSPACES, "operativ")?.key).toBe("finanzen");
    expect(workspaceFuerRoute(seite("kunden"), WORKSPACES, null)?.key).toBe("sales");
  });

  it("Angebote liegen in Finanzen und Sales", () => {
    expect(workspaceFuerRoute(seite("angebote"), WORKSPACES, "finanzen")?.key).toBe("finanzen");
    expect(workspaceFuerRoute(seite("angebote"), WORKSPACES, "sales")?.key).toBe("sales");
    expect(workspaceFuerRoute(seite("angebote"), WORKSPACES, "operativ")?.key).not.toBe("operativ");
  });

  it("behält den gemerkten Workspace bei Seiten, die in mehreren liegen", () => {
    expect(workspaceFuerRoute(seite("kennzahlen"), WORKSPACES, "finanzen")?.key).toBe("finanzen");
    expect(workspaceFuerRoute(seite("kennzahlen"), WORKSPACES, "sales")?.key).toBe("sales");
  });

  it("behält den gemerkten Workspace bei gemeinsamen Seiten und ohne Treffer", () => {
    expect(workspaceFuerRoute(seite("postfach"), WORKSPACES, "finanzen")?.key).toBe("finanzen");
    expect(workspaceFuerRoute(undefined, WORKSPACES, "sales")?.key).toBe("sales");
  });
});
