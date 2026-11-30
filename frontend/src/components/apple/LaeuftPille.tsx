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

export function LaeuftPille({ label = "Läuft", className = "" }: { label?: string; className?: string }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center gap-1.5 rounded-[var(--radius-ap-pill)] bg-live-bg pr-[9px] pl-2 text-meta font-semibold whitespace-nowrap text-live-text ${className}`}
    >
      <LaeuftPunkt />
      {label}
    </span>
  );
}
