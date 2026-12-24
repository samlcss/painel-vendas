import { expect, test } from "@playwright/test";
import { palettes } from "../../src/config.ts";

test("a página abre com título, cores do config.ts e CSP", async ({ page }) => {
  const externas: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost:4173")) externas.push(r.url());
  });
  const erros: string[] = [];
  page.on("console", (m) => m.type() === "error" && erros.push(m.text()));

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Painel da planilha" }),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    `rgb(${[1, 3, 5].map((i) => Number.parseInt(palettes.padrao.claro.background.slice(i, i + 2), 16)).join(", ")})`,
  );
  const csp = page.locator('meta[http-equiv="Content-Security-Policy"]');
  await expect(csp).toHaveAttribute("content", /default-src 'self'/);
  expect(externas).toEqual([]);
  expect(erros).toEqual([]);
});
