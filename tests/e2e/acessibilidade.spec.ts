import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { generateSales, toCsv } from "../../tools/gerar_amostras.ts";

// Regras WCAG 2.1 AA que o axe consegue conferir sozinho (contraste, nomes dos campos, foco, ARIA...).
// Não substitui testar com teclado e leitor de tela de verdade.
const violations = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze()
  ).violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );

const drop = (page: Page, content: string) =>
  page.locator("#file-input").setInputFiles({
    name: "vendas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });

for (const [device, size] of [
  ["computador", { width: 1200, height: 900 }],
  ["celular", { width: 375, height: 800 }],
] as const) {
  test(`sem violações de acessibilidade no ${device}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/");
    expect(await violations(page), "tela inicial").toEqual([]);

    await drop(page, "isto não é csv");
    await expect(page.locator("#error")).toBeVisible();
    expect(await violations(page), "mensagem de erro").toEqual([]);

    await drop(page, toCsv(generateSales(300, 1)));
    await page.getByText("Ajustar", { exact: true }).click();
    for (const table of await page
      .getByText(/^Ver (os dados|a planilha)/)
      .all())
      await table.click();
    expect(await violations(page), "painel geral").toEqual([]);
    await page
      .getByRole("button", { name: "Abrir o painel de vendas" })
      .click();
    await page
      .getByRole("heading", { name: "Quais colunas são quais?" })
      .waitFor();
    expect(await violations(page), "mapeamento").toEqual([]);

    await page
      .getByRole("button", { name: "Confirmar e ver o resumo" })
      .click();
    const dash = page.locator("#dashboard");
    const goal = dash.getByLabel("Meta mensal — Loja toda", { exact: true });
    await goal.fill("100000");
    await goal.press("Tab");
    await goal.fill("abc"); // mostra o aviso de erro da meta
    await goal.press("Tab");
    for (const summary of await dash.getByText("Ver os dados do gráfico").all())
      await summary.click(); // abre as tabelas
    expect(await violations(page), "painel").toEqual([]);
  });
}
