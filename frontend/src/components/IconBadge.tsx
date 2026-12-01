import type { LucideIcon } from "lucide-react";

// Kategorie-Icons sitzen in neutralen Kacheln (Fläche --fill, Icon --label2,
// wie .ico im Mockup): Farbe trägt nur Status. Der Bereichs-Ton bleibt als
// Prop erhalten, weil ihn viele Aufrufer setzen, und wird nicht mehr
// dargestellt -- StatusBadge nutzt ihn weiterhin, um Tonnamen mit
// Statusbedeutung (rose/emerald/amber) auf Statusfarben abzubilden.
export type IconTone =
  | "sky"
  | "violet"
  | "amber"
  | "rose"
  | "emerald"
  | "indigo"
  | "cyan"
  | "slate"
  | "teal";

const SIZE_BOX: Record<"sm" | "md", string> = {
  sm: "h-7 w-7 rounded-[var(--radius-ap-sm)]",
  md: "h-9 w-9 rounded-[var(--radius-ap-sm)]",
};

const SIZE_ICON: Record<"sm" | "md", number> = {
  sm: 15,
  md: 18,
};

export function IconBadge({
  icon: Icon,
  tone: _tone,
  size = "md",
  active = true,
}: {
  icon: LucideIcon;
  tone: IconTone;
  size?: "sm" | "md";
  /** Bei active=false erscheint das Icon leiser (--label3) -- fuer Zustaende,
   * in denen nur das gerade ausgewaehlte Element hervortreten soll (z.B. die
   * enge Bottom-Nav). */
  active?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-fill transition-colors duration-200 ${SIZE_BOX[size]} ${
        active ? "text-label2" : "text-label3"
      }`}
    >
      <Icon size={SIZE_ICON[size]} strokeWidth={1.75} />
    </span>
  );
}
