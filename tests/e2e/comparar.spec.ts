import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { palettes } from "../../src/config.ts";
import { generateSales, toCsv } from "../../tools/gerar_amostras.ts";

// Atual (A): 05/12 LOJA 100,00 · 06/12 REVENDA 250,00 · 07/12 LOJA cancelado 1.000,00
// → faturamento 350,00, 2 pedidos, ticket médio 175,00 (o cancelado fica fora)
const CURRENT = [
  "data;pedido;canal;status;valor",
  "05/12/2026;1;LOJA;faturado;100,00",
  "06/12/2026;2;REVENDA;faturado;250,00",
  "07/12/2026;3;LOJA;cancelado;1.000,00",
  "",
].join("\r\n");
// Anterior (B): 03/11 LOJA 200,00 · 04/11 REVENDA 50,00 · 05/11 LOJA cancelado 900,00
// → faturamento 250,00, 2 pedidos, ticket médio 125,00
const PREVIOUS = [
  "data;pedido;canal;status;valor",
  "03/11/2026;1;LOJA;faturado;200,00",
  "04/11/2026;2;REVENDA;faturado;50,00",
  "05/11/2026;3;LOJA;cancelado;900,00",
  "",
].join("\r\n");

const file = (content: string, name = "vendas.csv") => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});

async function openPanel(page: Page, content = CURRENT) {
  await page.goto("/");
  await page.locator("#file-input").setInputFiles(file(content));
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
  await expect(page.locator("#dashboard canvas")).toHaveCount(3);
}
async function compareWith(page: Page, content = PREVIOUS) {
  await page
    .locator("#compare-input")
    .setInputFiles(file(content, "anterior.csv"));
}
const summary = (page: Page) =>
  page.getByRole("table", { name: "Números do período atual e do anterior" });
const row = (page: Page, name: string) =>
  summary(page).getByRole("row", { name });

test("números lado a lado, com a variação em % e em reais", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page);
  await expect(
    page.getByRole("heading", { name: "Comparação com o arquivo anterior" }),
  ).toBeFocused();
  const cells = (name: string) =>
    row(page, name).getByRole("cell").allTextContents();
  const money = (s: string) => s.replace(/\s/g, " ");
  expect((await cells("Faturamento")).map(money)).toEqual([
    "R$ 350,00",
    "R$ 250,00",
    "+40% (+R$ 100,00)",
  ]);
  expect(await cells("Pedidos")).toEqual(["2", "2", "0% (0)"]);
  expect((await cells("Ticket médio")).map(money)).toEqual([
    "R$ 175,00",
    "R$ 125,00",
    "+40% (+R$ 50,00)",
  ]);
  await expect(
    page.getByText(
      "Atual: 05/12/2026 a 06/12/2026 · Anterior: 03/11/2026 a 04/11/2026",
    ),
  ).toBeVisible();
  await expect(page.locator("#dashboard canvas")).toHaveCount(5);
});

test("queda aparece com sinal negativo", async ({ page }) => {
  await openPanel(page, PREVIOUS); // atual = 250 contra anterior = 350
  await compareWith(page, CURRENT);
  await expect(row(page, "Faturamento")).toContainText(
    /-28,6% \(-R\$\s100,00\)/,
  );
});

test("gráfico por dia alinha dia 1 com dia 1, mesmo com datas diferentes", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page);
  const card = page
    .locator("div", {
      has: page.getByRole("heading", { name: "Comparação por dia" }),
    })
    .last();
  await card.getByText("Ver os dados do gráfico em tabela").click();
  const table = card.getByRole("table", { name: "Comparação por dia" });
  await expect(table.getByRole("row")).toHaveCount(3); // espera a tabela abrir
  const rows = await table.getByRole("row").allTextContents();
  const clean = rows.map((r) => r.replace(/\s/g, " "));
  expect(clean).toEqual([
    "DiaAtualAnterior",
    "Dia 1R$ 100,00R$ 200,00",
    "Dia 2R$ 250,00R$ 50,00",
  ]);
});

test("dia 1 é o começo do período, mesmo quando o primeiro dia só tem venda cancelada", async ({
  page,
}) => {
  // atual: 05/12 só cancelado (fica fora das somas), 06/12 REVENDA 250,00
  await openPanel(
    page,
    [
      "data;pedido;canal;status;valor",
      "05/12/2026;1;LOJA;cancelado;1.000,00",
      "06/12/2026;2;REVENDA;faturado;250,00",
      "",
    ].join("\r\n"),
  );
  await compareWith(page);
  const card = page
    .locator("div", {
      has: page.getByRole("heading", { name: "Comparação por dia" }),
    })
    .last();
  await card.getByText("Ver os dados do gráfico em tabela").click();
  const table = card.getByRole("table", { name: "Comparação por dia" });
  await expect(table.getByRole("row")).toHaveCount(3);
  const rows = (await table.getByRole("row").allTextContents()).map((r) =>
    r.replace(/\s/g, " "),
  );
  // dia 1 (05/12) sem venda; dia 2 (06/12) = 250,00. Anterior: dia 1 = 200,00, dia 2 = 50,00
  expect(rows).toEqual([
    "DiaAtualAnterior",
    "Dia 1R$ 0,00R$ 200,00",
    "Dia 2R$ 250,00R$ 50,00",
  ]);
});

test("trocar o arquivo principal enquanto a comparação ainda lê não deixa gráficos soltos", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page, toCsv(generateSales(100_000, 3))); // leitura demorada
  // Sem esperar terminar: pede para refazer o mapeamento (o painel é descartado).
  await page.getByRole("button", { name: "Refazer o mapeamento" }).click();
  await expect(page.locator("#dashboard canvas")).toHaveCount(0);
  // A leitura antiga termina depois; ela não pode montar nada no painel descartado.
  await page.waitForTimeout(6000);
  await expect(page.locator("#dashboard canvas")).toHaveCount(0);
  await expect(page.locator("#dashboard")).toBeHidden();
});

test("gráfico por canal junta os canais dos dois arquivos", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(
    page,
    PREVIOUS.replace("REVENDA;faturado;50,00", "SITE;faturado;50,00"),
  );
  const card = page
    .locator("div", {
      has: page.getByRole("heading", { name: "Comparação por canal" }),
    })
    .last();
  await card.getByText("Ver os dados do gráfico em tabela").click();
  await expect(
    card.getByRole("table", { name: "Comparação por canal" }).getByRole("row"),
  ).toHaveCount(4); // espera a tabela abrir
  const rows = (
    await card
      .getByRole("table", { name: "Comparação por canal" })
      .getByRole("row")
      .allTextContents()
  ).map((r) => r.replace(/\s/g, " "));
  // LOJA 100 x 200 (maior lado 200), REVENDA 250 x 0 (250) → REVENDA primeiro; SITE 0 x 50
  expect(rows).toEqual([
    "CanalAtualAnteriorVariação",
    "REVENDAR$ 250,00R$ 0,00+R$ 250,00 (anterior zerado)",
    "LOJAR$ 100,00R$ 200,00-50% (-R$ 100,00)",
    "SITER$ 0,00R$ 50,00-100% (-R$ 50,00)",
  ]);
});

test("os mesmos status de cancelado valem para os dois arquivos", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page);
  await page.getByLabel("cancelado", { exact: true }).uncheck(); // os cancelados voltam às somas
  // atual: 350 + 1.000 = 1.350; anterior: 250 + 900 = 1.150
  await expect(row(page, "Faturamento")).toContainText(
    /R\$\s1\.350,00R\$\s1\.150,00/,
  );
});

test("o filtro de período vale só para o arquivo atual", async ({ page }) => {
  await openPanel(page);
  await compareWith(page);
  await page.getByLabel("De").fill("2026-12-06");
  // atual só com 06/12 = 250; anterior inteiro = 250
  await expect(row(page, "Faturamento")).toContainText(
    /R\$\s250,00R\$\s250,00\s*0% \(R\$\s0,00\)/,
  );
  await expect(
    page.getByText("O filtro de período vale só para o arquivo atual"),
  ).toBeVisible();
});

test("colunas com outros nomes: usa a sugestão quando ela serve", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(
    page,
    [
      "dt_emissao;num_pedido;canal;situacao;vlr_total",
      "03/11/2026;1;LOJA;faturado;200,00",
      "",
    ].join("\r\n"),
  );
  await expect(row(page, "Faturamento")).toContainText(
    /R\$\s350,00R\$\s200,00/,
  );
});

test("arquivo que não dá para entender: explica o que fazer e continua sem comparação", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page, "a;b;c\r\n1;2;3\r\n");
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "colunas desse arquivo são diferentes" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remover comparação" }),
  ).toHaveCount(0);
  await expect(page.locator("#dashboard canvas")).toHaveCount(3);
});

test("arquivo só com o cabeçalho: mensagem de arquivo sem dados", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page, "data;pedido;canal;status;valor\r\n");
  await expect(
    page.getByRole("alert").filter({ hasText: /sem dados/i }),
  ).toBeVisible();
});

test("ZIP renomeado para .csv é recusado também aqui", async ({ page }) => {
  await openPanel(page);
  await page.locator("#compare-input").setInputFiles({
    name: "falso.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]),
  });
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /csv|planilha|arquivo/i })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remover comparação" }),
  ).toHaveCount(0);
});

test("remover a comparação volta a mostrar a escolha do arquivo", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(page);
  await page.getByRole("button", { name: "Remover comparação" }).click();
  await expect(summary(page)).toHaveCount(0);
  await expect(page.locator("#dashboard canvas")).toHaveCount(3);
  await expect(page.getByText("Escolher arquivo")).toBeVisible();
  await compareWith(page); // dá para comparar de novo
  await expect(row(page, "Faturamento")).toBeVisible();
});

test("canal com HTML no arquivo anterior aparece como texto", async ({
  page,
}) => {
  await openPanel(page);
  await compareWith(
    page,
    "data;pedido;canal;status;valor\r\n03/11/2026;1;<b>x</b>;faturado;10,00\r\n",
  );
  const card = page
    .locator("div", {
      has: page.getByRole("heading", { name: "Comparação por canal" }),
    })
    .last();
  await card.getByText("Ver os dados do gráfico em tabela").click();
  const table = card.getByRole("table", { name: "Comparação por canal" });
  await expect(table).toContainText("<b>x</b>");
  await expect(table.locator("b")).toHaveCount(0);
});

test("a imagem exportada inclui a comparação", async ({ page }) => {
  await openPanel(page);
  await compareWith(page);
  await page.evaluate(() => {
    const log = { texts: [] as string[], images: 0 };
    (window as unknown as { exportLog: typeof log }).exportLog = log;
    const proto = CanvasRenderingContext2D.prototype;
    const fillText = proto.fillText;
    const drawImage = proto.drawImage;
    proto.fillText = function (this: CanvasRenderingContext2D, ...args) {
      if (this.canvas.width === 2400) log.texts.push(String(args[0]));
      return fillText.apply(this, args);
    } as typeof proto.fillText;
    proto.drawImage = function (this: CanvasRenderingContext2D, ...args) {
      if (this.canvas.width === 2400) log.images++;
      return drawImage.apply(this, args as never);
    } as typeof proto.drawImage;
  });
  await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar imagem (PNG)" }).click(),
  ]);
  const log = await page.evaluate(
    () =>
      (window as unknown as { exportLog: { texts: string[]; images: number } })
        .exportLog,
  );
  expect(log.images).toBe(5);
  const texts = log.texts.map((t) => t.replace(/\s/g, " "));
  expect(texts).toContain(
    "Comparação — atual: 05/12/2026 a 06/12/2026 · anterior: 03/11/2026 a 04/11/2026",
  );
  expect(texts).toContain(
    "Faturamento: R$ 350,00 (atual) · R$ 250,00 (anterior) · +40% (+R$ 100,00)",
  );
  expect(texts).toContain(
    "Comparação por dia — atual (cor forte) x anterior (cor suave)",
  );
  expect(texts).toContain(
    "Comparação por canal — atual (cor forte) x anterior (cor suave)",
  );
});

test("no celular a comparação não cria rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openPanel(page);
  await compareWith(page);
  await expect(row(page, "Faturamento")).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const [palette, dark] of [
  ["padrao", false],
  ["padrao", true],
  ["pastel", false],
  ["pastel", true],
] as const) {
  test(`sem violações de acessibilidade na comparação: ${palette} ${dark ? "escuro" : "claro"}`, async ({
    page,
  }) => {
    await openPanel(page);
    await page.getByLabel("Paleta").selectOption(palette);
    if (dark) await page.getByRole("button", { name: "Modo noturno" }).click();
    const check = async (where: string) =>
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations.map(
          (v) =>
            `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
        where,
      ).toEqual([]);
    // A caixa de soltar anima a troca de cor: espera terminar para o axe medir a cor final.
    const surface = palettes[palette][dark ? "escuro" : "claro"].surface;
    await expect(page.locator("#drop-zone")).toHaveCSS(
      "background-color",
      `rgb(${[1, 3, 5].map((i) => Number.parseInt(surface.slice(i, i + 2), 16)).join(", ")})`,
    );
    await check("escolha do arquivo");
    await compareWith(page);
    await expect(row(page, "Faturamento")).toBeVisible();
    for (const summaryText of await page
      .locator("#dashboard")
      .getByText("Ver os dados do gráfico")
      .all())
      await summaryText.click();
    await check("comparação aberta");
  });
}
