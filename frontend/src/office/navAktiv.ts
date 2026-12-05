import { seiteInWorkspace, type NavSeite, type Workspace } from "../config/navSeiten";

/** localStorage-Schlüssel des gemerkten Workspaces (Seitenleiste und Startdashboard der Kennzahlen). */
export const WORKSPACE_STORAGE_KEY = "fieldvibe-office-workspace";

/** Das Office kennt nur "Aufträge" als Einstieg in die Arbeit (kein eigener Vorgänge-Eintrag mehr). */
export function fuerOffice(seiten: NavSeite[]): NavSeite[] {
  // "Meldungen" gibt es nur in der Feld-App (Tab-Bar); das Office hat weder Route noch Eintrag.
  return seiten.filter((seite) => seite.key !== "meldungen");
}

// Unterseiten, die zu einem Eintrag gehören, aber nicht unter dessen Route
// liegen (Angebote hängen an "Rechnungen", Neuanlage an "Aufträge" usw.).
const ROUTEN_ZUORDNUNG: [route: string, key: string][] = [
  ["/neu", "auftraege"],
  ["/form-submissions", "auftraege"],
  ["/dauerauftraege", "auftraege"],
  ["/angebote", "rechnungen"],
  ["/bestellungen", "material"],
  ["/standorte", "kunden"],
  ["/anlagen", "kunden"],
  ["/einstellungen", "profil"],
];

function liegtUnter(pfad: string, route: string): boolean {
  return pfad === route || pfad.startsWith(`${route}/`);
}

/** Bestimmt den markierten Eintrag allein aus dem Pfad -- so stimmt die
 * Markierung auch nach Reload und bei Deep-Links. null, wenn kein sichtbarer
 * Eintrag passt. */
export function aktiverNavKey(pfad: string, seiten: NavSeite[]): string | null {
  const direkt = seiten
    .filter((s) => liegtUnter(pfad, s.route))
    .sort((a, b) => b.route.length - a.route.length)[0];
  if (direkt) return direkt.key;
  const keys = new Set(seiten.map((s) => s.key));
  const zugeordnet = ROUTEN_ZUORDNUNG.find(([route, key]) => keys.has(key) && liegtUnter(pfad, route));
  return zugeordnet?.[1] ?? null;
}

/** Workspace folgt der Route: gehört die aktive Seite nicht zum gemerkten
 * Workspace, wird der erste passende gewählt (Deep-Link, Reload, Link aus
 * einer anderen Seite). Gemeinsame Seiten und Seiten ohne Eintrag lassen den
 * gemerkten Workspace unverändert. */
export function workspaceFuerRoute(
  aktiveSeite: NavSeite | undefined,
  workspaces: Workspace[],
  gemerkt: string | null,
): Workspace | undefined {
  const basis = workspaces.find((w) => w.key === gemerkt) ?? workspaces[0];
  if (!aktiveSeite || !basis || seiteInWorkspace(aktiveSeite, basis)) return basis;
  return workspaces.find((w) => seiteInWorkspace(aktiveSeite, w)) ?? basis;
}
