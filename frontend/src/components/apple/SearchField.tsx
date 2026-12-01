import { Mic, Search } from "lucide-react";

/** Suchfeld wie .find im Mockup: 9px Radius, Rand --sepstrong. Mobil-Variante
 * zusaetzlich mit Mikrofon-Symbol rechts. `feld`: 44 px, Karte mit Haarlinie
 * statt Rand (Mockup Feld-Listen). */
export function SearchField({
  value,
  onChange,
  placeholder = "Suchen",
  groesse = "desktop",
  onMikrofon,
  ariaLabel = "Suchen",
  autoFocus = false,
  className = "",
}: {
  value: string;
  onChange: (wert: string) => void;
  placeholder?: string;
  groesse?: "desktop" | "mobil" | "feld";
  onMikrofon?: () => void;
  ariaLabel?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const feld = groesse === "feld";
  const mobil = groesse === "mobil" || feld;
  return (
    <div className={`search-ap ${feld ? "search-ap-feld h-11 px-3.5" : mobil ? "h-10 px-3" : "h-8 pr-2 pl-2.5"} ${className}`}>
      <Search size={mobil ? 18 : 16} strokeWidth={1.75} className="shrink-0 text-label3" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        className={`search-ap-input ${mobil ? "text-zeile" : "text-sekundaer"}`}
      />
      {mobil && onMikrofon && (
        <button type="button" onClick={onMikrofon} aria-label="Spracheingabe" className="shrink-0 text-label2">
          <Mic size={17} strokeWidth={1.75} />
        </button>
      )}
    </div>
  );
}
