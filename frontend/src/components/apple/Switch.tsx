/** Schalter. Eigenes <button role="switch">, kein natives
 * <input type="checkbox"> -- so lassen sich Knopf-Position und Farbe frei
 * animieren, ohne die native Checkbox zu verstecken/nachzubauen. */
export function Switch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  checked: boolean;
  onChange: (wert: boolean) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-[16px] p-0.5 transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50"
      style={{ backgroundColor: checked ? "var(--switch-on)" : "var(--switch-off)" }}
    >
      <span
        className="h-[27px] w-[27px] rounded-full shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-transform duration-200"
        style={{
          // An: Knopf in Schriftfarbe der Aktionsflaeche (weiss auf Graphit,
          // dunkel auf Lime), sonst verschwände er auf Lime.
          backgroundColor: checked ? "var(--tint-on)" : "var(--switch-thumb)",
          transform: checked ? "translateX(20px)" : "translateX(0)",
        }}
      />
    </button>
  );
}
