import { expect, test } from "@playwright/test";

test("a página abre com título, cores do config.ts e CSP", async ({ page }) => {
  const externas: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost:4173")) externas.push(r.url());
  });
  const erros: string[] = [];
  page.on("console", (m) => m.type() === "error" && erros.push(m.text()));

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Painel de vendas" }),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(243, 245, 249)",
  );
  const csp = page.locator('meta[http-equiv="Content-Security-Policy"]');
  await expect(csp).toHaveAttribute("content", /default-src 'self'/);
  expect(externas).toEqual([]);
  expect(erros).toEqual([]);
});
