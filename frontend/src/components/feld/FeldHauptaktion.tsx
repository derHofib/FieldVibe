import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Feste Hauptaktion unten (Mockup `.cta`): 54 px, 18 px Radius, Aktionsfarbe.
 * `mitNav` hebt sie über die schwebende Navigation (Listen/Tabs), ohne Nav
 * (Formulare im Vollbild) sitzt sie tiefer. Der Platzhalter im Fluss hält
 * den letzten Inhalt frei. */
export function FeldHauptaktion({
  icon: Icon,
  children,
  onClick,
  disabled,
  type = "button",
  form,
  mitNav = false,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  /** Verknüpft den Knopf mit einem Formular außerhalb seines Vorfahren (HTML-Attribut `form`). */
  form?: string;
  mitNav?: boolean;
}) {
  return (
    <>
      <div aria-hidden="true" className="h-[70px]" />
      <button
        type={type}
        form={form}
        onClick={onClick}
        disabled={disabled}
        style={{ bottom: `calc(${mitNav ? 92 : 28}px + env(safe-area-inset-bottom))` }}
        className="fixed inset-x-4 z-30 mx-auto flex h-[54px] max-w-[calc(42rem-2rem)] items-center justify-center gap-2.5 rounded-[18px] bg-tint-solid text-[16.5px] font-[650] text-tint-on shadow-float disabled:opacity-50"
      >
        {Icon && <Icon size={20} strokeWidth={1.75} aria-hidden="true" />}
        {children}
      </button>
    </>
  );
}
