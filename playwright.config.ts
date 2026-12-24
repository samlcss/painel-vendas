import { defineConfig, devices } from "@playwright/test";

const TIMED = /menos de 3 s|sem travar/;

// Testa o site já construído (com a CSP), não o servidor de desenvolvimento.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true, // cada teste abre a própria página: não dependem uns dos outros
  use: { baseURL: "http://localhost:4173" },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      grepInvert: TIMED,
    },
    // Testes de tempo: um de cada vez e depois dos outros, senão medem a disputa pelo processador.
    {
      name: "tempo",
      use: { ...devices["Desktop Chrome"] },
      grep: TIMED,
      workers: 1,
      dependencies: ["chromium"],
    },
  ],
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
