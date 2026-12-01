import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

/** Runder Knopf oben rechts (Mockup `.rb`): weiße Fläche mit Haarlinie, als
 * `primaer` in Aktionsfarbe. 44 px Tippfläche statt der 40 px des Mockups
 * (Touch-Ziel, siehe `.btn-touch`). */
export function RundKnopf({
  icon: Icon,
  label,
  onClick,
  to,
  primaer = false,
}: {
  icon: LucideIcon;
  /** Zugänglicher Name, die Knöpfe haben keinen sichtbaren Text. */
  label: string;
  onClick?: () => void;
  to?: string;
  primaer?: boolean;
}) {
  const klasse = `inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
    primaer ? "bg-tint-solid text-tint-on" : "bg-card text-label shadow-card"
  }`;
  const icon = <Icon size={20} strokeWidth={1.75} aria-hidden="true" />;
  if (to) {
    return (
      <Link to={to} aria-label={label} title={label} className={klasse}>
        {icon}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={klasse}>
      {icon}
    </button>
  );
}
