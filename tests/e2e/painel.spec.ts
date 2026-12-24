import { expect, type Page, test } from "@playwright/test";
import { generateSales, toCsv } from "../../tools/gerar_amostras.ts";
import { confirmMapping, openSales } from "./ajuda.ts";

const csv = (content: string) => ({
  name: "vendas.csv",
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});
const drop = (page: Page, content: string) =>
  page.locator("#file-input").setInputFiles(csv(content));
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
  await expect(page.locator("#dashboard canvas")).toHaveCount(3);

  // Passar o mouse no gráfico abre o tooltip, com o valor, sem violar a CSP (o afterEach confere).
  const area = page.locator('[aria-label^="Faturamento por dia"]');
  await area.scrollIntoViewIfNeeded(); // o mouse só alcança o que está na janela
  const box = await area.boundingBox();
  if (!box) throw new Error("gráfico sem tamanho");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(area.getByText(/^R\$\s[\d.]+,\d{2}$/)).toBeVisible();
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
  await drop(page, SMALL);
  await openSales(page); // mapeamento lembrado: não pergunta de novo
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

test("período sem vendas: zeros, nota e texto do gráfico acompanham", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  const dash = page.locator("#dashboard");
  await dash.getByLabel("De").fill("2026-12-07"); // só o cancelado, que está fora
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s0,00$/);
  await expect(card(page, "Pedidos")).toHaveText("0");
  await expect(dash).toContainText("0 linhas nas somas");
  await expect(
    page.locator('[aria-label^="Faturamento por dia"]'),
  ).toHaveAttribute("aria-label", /sem vendas no período/);
  await expect(dash.getByRole("group", { name: "Período" })).toBeVisible();
});

test("os gráficos têm um resumo em texto para leitor de tela", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  await expect(
    page.locator('[aria-label^="Faturamento por dia"]'),
  ).toHaveAttribute(
    "aria-label",
    /2 dias.*maior dia 06\/12\/2026, R\$\s250,00/,
  );
  await expect(
    page.locator('[aria-label^="Faturamento por canal"]'),
  ).toHaveAttribute("aria-label", /2 canais.*maior canal REVENDA, R\$\s250,00/);
});

test("status com a mesma grafia em maiúscula/minúscula é um checkbox só", async ({
  page,
}) => {
  await drop(
    page,
    "data;canal;status;valor\r\n05/12/2026;LOJA;cancelado;100,00\r\n05/12/2026;LOJA;Cancelado;200,00\r\n05/12/2026;LOJA;faturado;5,00\r\n",
  );
  await confirmMapping(page);
  await expect(page.getByRole("checkbox", { name: /cancelado/i })).toHaveCount(
    1,
  );
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s5,00$/);
  await page.getByRole("checkbox", { name: /cancelado/i }).uncheck();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s305,00$/);
});

test("nome de canal com HTML aparece como texto também no tooltip", async ({
  page,
}) => {
  await drop(page, "data;canal;valor\r\n05/12/2026;<b>x</b>;10,00\r\n");
  await confirmMapping(page);
  const area = page.locator('[aria-label^="Faturamento por canal"]');
  await area.scrollIntoViewIfNeeded();
  const box = await area.boundingBox();
  if (!box) throw new Error("gráfico sem tamanho");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // O tooltip é DOM do ECharts: o texto aparece literal e nenhuma tag <b> é criada.
  await expect(area.getByText("<b>x</b>")).toBeVisible();
  await expect(page.locator("#dashboard b")).toHaveCount(0);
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
  const ms = Date.now() - started;
  console.log(`painel de vendas, 100 mil linhas em ${ms} ms`);
  expect(ms).toBeLessThan(3000);
});

test.describe("tabelas de dados (alternativa em texto dos gráficos)", () => {
  test("abre só com o teclado e traz os mesmos números", async ({ page }) => {
    await drop(page, SMALL);
    await confirmMapping(page);
    const summary = page.getByText("Ver os dados do gráfico", {
      exact: false,
    });
    await expect(summary).toHaveCount(3);

    // Teclado: foco no resumo da tabela do gráfico por dia e Enter.
    await summary.first().focus();
    await page.keyboard.press("Enter");
    const table = page.getByRole("table", { name: "Faturamento por dia" });
    await expect(table).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(3); // cabeçalho + 05/12 e 06/12 (07/12 é cancelado)
    await expect(
      table.getByRole("row", { name: /05\/12\/2026/ }),
    ).toContainText(/R\$\s150,00/);
    await expect(
      table.getByRole("row", { name: /06\/12\/2026/ }),
    ).toContainText(/R\$\s250,00/);
  });

  test("acompanha o filtro de período e os cancelados", async ({ page }) => {
    await drop(page, SMALL);
    await confirmMapping(page);
    await page.getByText("Ver os dados do gráfico").first().click();
    const table = page.getByRole("table", { name: "Faturamento por dia" });
    await page.locator("#dashboard").getByLabel("De").fill("2026-12-06");
    await expect(table.getByRole("row")).toHaveCount(2);
    await page.getByLabel("cancelado", { exact: true }).uncheck();
    await expect(table.getByRole("row")).toHaveCount(3); // 06/12 e 07/12
  });

  test("canal com HTML aparece como texto na tabela", async ({ page }) => {
    await drop(page, "data;canal;valor\r\n05/12/2026;<b>x</b>;10,00\r\n");
    await confirmMapping(page);
    await page.getByText("Ver os dados do gráfico").nth(1).click();
    const table = page.getByRole("table", { name: "Faturamento por canal" });
    await expect(table).toContainText("<b>x</b>");
    await expect(page.locator("#dashboard b")).toHaveCount(0);
  });
});

test("no celular não aparece barra de rolagem horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
  await drop(page, SMALL);
  await openSales(page);
  await expect(
    page.getByRole("heading", { name: "Quais colunas são quais?" }),
  ).toBeVisible();
  expect(await overflow()).toBe(false);
  await confirmMapping(page);
  await expect(card(page, "Faturamento")).toBeVisible();
  expect(await overflow()).toBe(false);
});

test("dentro do painel dá para usar só o teclado (checkbox, datas, metas)", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  // O foco abre no título do painel; Tab passa pelo "Ampliar" do gráfico e chega ao primeiro checkbox.
  const cancelled = page.getByLabel("cancelado", { exact: true });
  for (
    let i = 0;
    i < 20 && !(await cancelled.evaluate((n) => n === document.activeElement));
    i++
  )
    await page.keyboard.press("Tab");
  await expect(cancelled).toBeFocused();
  await page.keyboard.press("Space"); // desmarca: o cancelado volta às somas
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s1\.400,00$/);
  // O foco tem contorno visível.
  const outline = await page
    .getByLabel("cancelado", { exact: true })
    .evaluate((node) => getComputedStyle(node).outlineStyle);
  expect(outline).not.toBe("none");
});

test.describe("coluna errada (canal ou segmento com valores demais)", () => {
  // 600 canais diferentes, 1 linha cada, R$ 10,00 por linha: total R$ 6.000,00
  const manyChannels = [
    "data;canal;valor",
    ...Array.from(
      { length: 600 },
      (_, i) => `05/12/2026;cliente ${i + 1};10,00`,
    ),
    "",
  ].join("\r\n");

  test("gráfico mostra os 10 maiores e avisa; a tabela tem no máximo 500 linhas; o total não muda", async ({
    page,
  }) => {
    await drop(page, manyChannels);
    await confirmMapping(page);
    await expect(card(page, "Faturamento")).toHaveText(/^R\$\s6\.000,00$/);
    await expect(
      page
        .locator("#dashboard")
        .getByText(/Mostrando os 10 maiores de 600 canais/),
    ).toBeVisible();
    await expect(
      page
        .locator("#dashboard")
        .getByText(/Confira se a coluna Canal está certa/),
    ).toBeVisible();

    await page.getByText("Ver os dados do gráfico").nth(1).click();
    const table = page.getByRole("table", { name: "Faturamento por canal" });
    await expect(table.getByRole("row")).toHaveCount(501); // cabeçalho + 500
    await expect(
      page.locator("#dashboard").getByText("Mostrando 500 de 600 linhas."),
    ).toBeVisible();
  });

  test("poucos canais além do limite: aviso sem o alerta de coluna errada", async ({
    page,
  }) => {
    const twelve = [
      "data;canal;valor",
      ...Array.from(
        { length: 12 },
        (_, i) => `05/12/2026;canal ${i + 1};10,00`,
      ),
      "",
    ].join("\r\n");
    await drop(page, twelve);
    await confirmMapping(page);
    await expect(
      page
        .locator("#dashboard")
        .getByText(/Mostrando os 10 maiores de 12 canais/),
    ).toBeVisible();
    await expect(
      page.locator("#dashboard").getByText(/Confira se a coluna Canal/),
    ).toHaveCount(0);
  });

  test("segmentos demais: só os 10 maiores nas metas, com aviso", async ({
    page,
  }) => {
    const rows = Array.from(
      { length: 60 },
      (_, i) => `05/12/2026;LOJA;seg ${i + 1};${i + 1},00`,
    );
    await drop(page, ["data;canal;segmento;valor", ...rows, ""].join("\r\n"));
    await confirmMapping(page);
    await expect(page.getByLabel(/^Meta mensal/)).toHaveCount(11); // loja toda + 10
    await expect(
      page.locator("#dashboard").getByText(/60 segmentos diferentes/),
    ).toBeVisible();
    await expect(
      page.getByLabel("Meta mensal — seg 60", { exact: true }),
    ).toBeVisible(); // o de maior venda está lá
    await expect(
      page.getByLabel("Meta mensal — seg 1", { exact: true }),
    ).toHaveCount(0);
  });

  test("100 mil canais diferentes: o painel abre sem travar", async ({
    page,
  }) => {
    const content = [
      "data;canal;valor",
      ...Array.from(
        { length: 100_000 },
        (_, i) => `05/12/2026;cliente ${i};1,00`,
      ),
      "",
    ].join("\r\n");
    await drop(page, content);
    const started = Date.now();
    await confirmMapping(page);
    await expect(card(page, "Faturamento")).toHaveText(/^R\$\s100\.000,00$/, {
      timeout: 15_000,
    });
    expect(Date.now() - started).toBeLessThan(10_000); // CI é mais lento que o computador
    // Ainda responde: abre a tabela (limitada) sem travar.
    await page.getByText("Ver os dados do gráfico").nth(1).click();
    await expect(
      page.getByText("Mostrando 500 de 100.000 linhas."),
    ).toBeVisible({ timeout: 3000 });
  });
});
