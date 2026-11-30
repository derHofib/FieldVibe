// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { Calendar } from "lucide-react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { EckdatenKachel } from "./EckdatenKachel";
import { Karte } from "./Karte";
import { KpiKachel } from "./KpiKachel";
import { StatusSchritte } from "./StatusSchritte";
import { VerknuepfungsLink } from "./VerknuepfungsLink";

afterEach(cleanup);

describe("Karte", () => {
  it("zeigt Titel als Überschrift und die rechte Aktion", () => {
    render(
      <Karte titel="Beschreibung" aktion={<button type="button">Bearbeiten</button>}>
        Inhalt
      </Karte>,
    );
    expect(screen.getByRole("heading", { name: "Beschreibung" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Beschreibung" })).toBeTruthy();
    expect(screen.getByText("Inhalt")).toBeTruthy();
  });

  it("ist ohne Titel eine reine Fläche ohne Kopfzeile", () => {
    render(<Karte>Nur Inhalt</Karte>);
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByText("Nur Inhalt")).toBeTruthy();
  });
});

describe("EckdatenKachel", () => {
  it("zeigt Label, Wert und zweite Zeile", () => {
    render(<EckdatenKachel icon={Calendar} label="Fällig" wert="Mi., 02.12.2026" zweiteZeile="morgen" />);
    expect(screen.getByText("Fällig")).toBeTruthy();
    expect(screen.getByText("Mi., 02.12.2026")).toBeTruthy();
    expect(screen.getByText("morgen")).toBeTruthy();
  });

  it("ersetzt die zweite Zeile durch extra", () => {
    render(<EckdatenKachel icon={Calendar} label="Zeit" wert="6:45" zweiteZeile="ignoriert" extra={<div>Balken</div>} />);
    expect(screen.getByText("Balken")).toBeTruthy();
    expect(screen.queryByText("ignoriert")).toBeNull();
  });
});

describe("StatusSchritte", () => {
  const schritte = ["Neu", "Geplant", "In Arbeit", "Abgeschlossen", "Abgerechnet"];

  it("markiert genau den aktuellen Schritt und benennt erledigte für Screenreader", () => {
    render(<StatusSchritte schritte={schritte} aktuell={2} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items.filter((li) => li.getAttribute("aria-current") === "step")).toHaveLength(1);
    expect(items[2].getAttribute("aria-current")).toBe("step");
    expect(items[0].textContent).toContain("(erledigt)");
    expect(items[2].textContent).toContain("(aktuell)");
    expect(items[4].textContent).not.toContain("(");
  });

  it("färbt erledigte Schritte in Aktionsfarbe und den aktuellen in Statusfarbe", () => {
    const { container } = render(<StatusSchritte schritte={schritte} aktuell={2} status="wartet" />);
    const balken = container.querySelectorAll("li > div[aria-hidden]");
    expect(balken[0].className).toContain("bg-tint-solid");
    expect(balken[2].className).toContain("bg-st-wartet-dot");
    expect(balken[4].className).toContain("bg-fill2");
  });
});

describe("KpiKachel", () => {
  it("zeigt Label, Wert, Trend und Erläuterung", () => {
    render(<KpiKachel label="Umsatz" wert="12.480 €" trend={{ text: "8 %", richtung: "auf" }} trendText="ggü. Vormonat" />);
    expect(screen.getByText("Umsatz")).toBeTruthy();
    expect(screen.getByText("12.480 €")).toBeTruthy();
    expect(screen.getByText("8 %").className).toContain("text-st-erledigt");
    expect(screen.getByText("ggü. Vormonat")).toBeTruthy();
  });

  it("färbt einen sinkenden, aber guten Trend grün", () => {
    render(<KpiKachel label="Überfällig" wert="3" trend={{ text: "2", richtung: "ab", gut: true }} />);
    expect(screen.getByText("2").className).toContain("text-st-erledigt");
  });

  it("zeichnet die Sparkline nur mit mindestens zwei Werten und dekorativ", () => {
    const { container, rerender } = render(<KpiKachel label="A" wert="1" sparkline={[1]} />);
    expect(container.querySelector("svg path")).toBeNull();
    rerender(<KpiKachel label="A" wert="1" sparkline={[1, 3, 2]} />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("svg path")).toBeTruthy();
  });
});

describe("VerknuepfungsLink", () => {
  it("ist ein Link mit feiner Unterstreichung statt Farbe", () => {
    render(
      <MemoryRouter>
        <VerknuepfungsLink to="/kunden/1">Café Sonnenschein</VerknuepfungsLink>
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Café Sonnenschein" });
    expect(link.className).toContain("link-fein");
    expect(link.getAttribute("href")).toBe("/kunden/1");
  });
});
