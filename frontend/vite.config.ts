import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";
import { configDefaults } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __GIT_COMMIT__: JSON.stringify(process.env.GIT_COMMIT ?? "unknown"),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "favicon-16.png", "favicon-32.png", "apple-touch-icon.png"],
      // Precaches only the app shell (JS/CSS/HTML/icons) so the PWA can
      // launch offline. Domain data (Vorgaenge/Events for the next 7 Tage,
      // reduced-resolution Fotos) is deliberately NOT handled by generic
      // Workbox runtime caching -- that's the job of the IndexedDB
      // Offline-Outbox (src/offline/), which caches exactly what the spec
      // calls for instead of blanket-caching arbitrary API GETs.
      manifest: {
        name: "FieldVibe",
        short_name: "FieldVibe",
        description: "Auftragsmanagement für den Elektro-Handwerksbetrieb",
        theme_color: "#0E1520",
        background_color: "#0E1520",
        display: "standalone",
        start_url: "/feed",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      // Das Haupt-Bundle liegt knapp ueber dem Workbox-Standardlimit von 2 MiB;
      // ab vite-plugin-pwa 2 bricht der Build dann ab, statt die Datei still
      // aus dem Precache zu lassen. Ohne Precache startet die PWA offline nicht.
      workbox: { maximumFileSizeToCacheInBytes: 4 * 1024 * 1024 },
      devOptions: {
        enabled: true,
      },
    }),
  ],
  server: {
    port: 5173,
  },
  test: {
    // e2e/ enthaelt Playwright-Specs (playwright.config.ts), die vitest
    // sonst wegen des gleichen "*.spec.ts"-Musters faelschlich einsammelt.
    exclude: [...configDefaults.exclude, "e2e/**"],
    // Ein Worker je Testdatei: auf ausgelasteten CI-Runnern reisst selbst ein
    // billiger Test das 5-s-Standardlimit (bugreport "kuerzt zu grossen Debug-State").
    testTimeout: 15_000,
  },
});
