import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

/** Verknüpfung zu Kunde/Auftrag/Projekt/Vorgang: Text mit feiner
 * Unterstreichung und kleinem Pfeil statt Farbe (.link-fein in index.css). */
export function VerknuepfungsLink({
  children,
  className = "",
  ...rest
}: Omit<LinkProps, "children"> & { children: ReactNode }) {
  return (
    <Link {...rest} className={`link-fein ${className}`}>
      {children}
      <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />
    </Link>
  );
}
