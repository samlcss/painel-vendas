import { expect, type Page, test } from "@playwright/test";
import { generateSales, toCsv } from "../../tools/gerar_amostras.ts";

const csv = (content: string) => ({
  name: "vendas.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});
const drop = (page: Page, content: string) =>
  page.locator("#file-input").setInputFiles(csv(content));
const confirmMapping = (page: Page) =>
  page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
const card = (page: Page, title: string) =>
  page.locator(`#dashboard p:text-is("${title}") + p`);

// Números conferidos à mão:
//  05/12 #1 LOJA    faturado  100,00 + 50,00 (um pedido, dois itens)
//  06/12 #2 REVENDA faturado  250,00
//  07/12 #3 LOJA    cancelado 1.000,00
// Sem o cancelado: R$ 400,00, 2 pedidos, ticket R$ 200,00.
// Com o cancelado: R$ 1.400,00, 3 pedidos, ticket R$ 466,67.
const SMALL = [
  "data;pedido;canal;status;valor",
  "05/12/2026;1;LOJA;faturado;100,00",
  "05/12/2026;1;LOJA;faturado;50,00",
  "06/12/2026;2;REVENDA;faturado;250,00",
  "07/12/2026;3;LOJA;cancelado;1.000,00",
  "",
].join("\r\n");

// Pedido externo, erro no console (inclui violação da CSP) ou erro da página falha o teste.
let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("http://localhost:4173") && !url.startsWith("blob:")) {
      problems.push(`pedido externo: ${url}`);
    }
  });
  page.on(
    "console",
    (m) => m.type() === "error" && problems.push(`console: ${m.text()}`),
  );
  page.on("pageerror", (error) =>
    problems.push(`erro da página: ${error.message}`),
  );
  await page.goto("/");
});
test.afterEach(() => expect(problems).toEqual([]));

test("mostra cartões e gráficos, com o cancelado já marcado e fora das somas", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);

  await expect(
    page.getByRole("heading", { name: "Painel", exact: true }),
  ).toBeFocused();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s400,00$/);
  await expect(card(page, "Pedidos")).toHaveText("2");
  await expect(card(page, "Ticket médio")).toHaveText(/^R\$\s200,00$/);
  await expect(page.getByLabel("cancelado", { exact: true })).toBeChecked();
  await expect(page.getByLabel("faturado", { exact: true })).not.toBeChecked();
  await expect(page.locator("#dashboard canvas")).toHaveCount(2);

  // Passar o mouse no gráfico abre o tooltip sem violar a CSP (o afterEach confere).
  const box = await page
    .locator('[aria-label="Faturamento por dia"]')
    .boundingBox();
  if (!box) throw new Error("gráfico sem tamanho");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
});

test("desmarcar o status cancelado volta a somar essas linhas", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  await page.getByLabel("cancelado", { exact: true }).uncheck();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s1\.400,00$/);
  await expect(card(page, "Pedidos")).toHaveText("3");
  await expect(card(page, "Ticket médio")).toHaveText(/^R\$\s466,67$/);
});

test("a escolha dos status fica lembrada para o mesmo formato", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  await page.getByLabel("cancelado", { exact: true }).uncheck();

  await page.reload();
  await drop(page, SMALL); // mapeamento lembrado: abre direto no painel
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s1\.400,00$/);
  await expect(page.getByLabel("cancelado", { exact: true })).not.toBeChecked();
});

test("filtro de período: de/até", async ({ page }) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  await page.locator("#dashboard").getByLabel("De").fill("2026-12-06");
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s250,00$/);
  await expect(card(page, "Pedidos")).toHaveText("1");
  await page.locator("#dashboard").getByLabel("até").fill("2026-12-05");
  await expect(
    page.getByRole("alert").filter({ hasText: "inicial" }),
  ).toBeVisible();
  await page.locator("#dashboard").getByLabel("De").fill("");
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s150,00$/);
});

test("arquivo sem coluna de status: sem a caixa de cancelados", async ({
  page,
}) => {
  await drop(page, "data;canal;valor\r\n05/12/2026;LOJA;10,00\r\n");
  await confirmMapping(page);
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s10,00$/);
  await expect(
    page.getByText("Quais status contam como cancelado?"),
  ).toBeHidden();
});

test("refazer o mapeamento esconde o painel", async ({ page }) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  await page.getByRole("button", { name: "Refazer o mapeamento" }).click();
  await expect(page.locator("#dashboard")).toBeHidden();
});

test("nome de status com HTML aparece como texto", async ({ page }) => {
  await drop(
    page,
    "data;canal;status;valor\r\n05/12/2026;LOJA;<b>x</b>;10,00\r\n",
  );
  await confirmMapping(page);
  await expect(page.locator("#dashboard fieldset b")).toHaveCount(0);
  await expect(page.locator("#dashboard").getByText("<b>x</b>")).toBeVisible();
});

test("grande.csv: o painel aparece em menos de 3 s", async ({ page }) => {
  const content = toCsv(generateSales(100_000, 3));
  await drop(page, content);
  const started = Date.now();
  await confirmMapping(page);
  await expect(card(page, "Pedidos")).not.toHaveText("", { timeout: 15_000 });
  expect(Date.now() - started).toBeLessThan(3000);
});
