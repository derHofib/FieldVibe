/** Lime markiert "läuft gerade" (laufende Zeiterfassung) und "aktiv".
 * Farbe trägt die Aussage nie allein -- Text "Läuft" und der pulsierende
 * Punkt sind Pflicht. Pulsieren nur ohne prefers-reduced-motion, sonst
 * bliebe der Punkt im Endzustand der Animation halbtransparent stehen. */
export function LaeuftPunkt({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="laeuft-punkt"
      className={`inline-block h-[7px] w-[7px] shrink-0 rounded-full bg-live shadow-[0_0_0_3px_color-mix(in_srgb,var(--live-dot)_25%,transparent)] motion-safe:animate-livepulse ${className}`}
    />
  );
}

export function LaeuftPille({
  label = "Läuft",
  className = "",
  groesse = "desktop",
}: {
  label?: string;
  className?: string;
  groesse?: "desktop" | "feld";
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--radius-ap-pill)] bg-live-bg pr-[9px] pl-2 font-semibold ${
        groesse === "feld" ? "h-6 text-[12.5px]" : "h-[22px] text-meta"
      } whitespace-nowrap text-live-text ${className}`}
    >
      <LaeuftPunkt />
      {label}
    </span>
  );
}
