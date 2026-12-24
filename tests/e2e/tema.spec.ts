import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { palettes } from "../../src/config.ts";
import { generateSales, toCsv } from "../../tools/gerar_amostras.ts";
import { confirmMapping, openSales } from "./ajuda.ts";

const drop = (page: Page, content: string) =>
  page.locator("#file-input").setInputFiles({
    name: "vendas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
const SMALL = [
  "data;pedido;canal;status;valor",
  "05/12/2026;1;LOJA;faturado;100,00",
  "06/12/2026;2;REVENDA;faturado;250,00",
  "07/12/2026;3;LOJA;cancelado;1.000,00",
  "",
].join("\r\n");

let problems: string[] = [];
test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith("http://localhost:4173") && !url.startsWith("blob:"))
      problems.push(`pedido externo: ${url}`);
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

const toggle = (page: Page) =>
  page.getByRole("button", { name: "Modo noturno" });
const bg = (page: Page) => expect(page.locator("body"));

test("abre no modo claro e o botão liga e desliga o modo noturno", async ({
  page,
}) => {
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.padrao.claro.background),
  );
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.padrao.escuro.background),
  );
  await toggle(page).click();
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.padrao.claro.background),
  );
});

test("o botão mostra a lua no modo claro e o sol no escuro, com cores invertidas", async ({
  page,
}) => {
  const moon = toggle(page).locator('[data-icon="lua"]');
  const sun = toggle(page).locator('[data-icon="sol"]');
  await expect(moon).toBeVisible();
  await expect(sun).toBeHidden();
  // fundo escuro no modo claro (cor do texto do tema)
  await expect(toggle(page)).toHaveCSS(
    "background-color",
    rgb(palettes.padrao.claro.foreground),
  );
  await toggle(page).click();
  await expect(sun).toBeVisible();
  await expect(moon).toBeHidden();
  await expect(toggle(page)).toHaveCSS(
    "background-color",
    rgb(palettes.padrao.escuro.foreground),
  );
});

test("o select troca a paleta, nos dois modos", async ({ page }) => {
  await page.getByLabel("Paleta").selectOption("pastel");
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.pastel.claro.background),
  );
  await toggle(page).click();
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.pastel.escuro.background),
  );
});

test("a escolha de tema fica lembrada depois de recarregar", async ({
  page,
}) => {
  await page.getByLabel("Paleta").selectOption("pastel");
  await toggle(page).click();
  await page.reload();
  await expect(page.getByLabel("Paleta")).toHaveValue("pastel");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await bg(page).toHaveCSS(
    "background-color",
    rgb(palettes.pastel.escuro.background),
  );
});

test("sem escolha guardada, segue o modo escuro do computador", async ({
  browser,
}) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  await page.goto("http://localhost:4173/");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await context.close();
});

test("trocar o tema com o painel aberto muda os gráficos sem perder os dados", async ({
  page,
}) => {
  await drop(page, SMALL);
  await confirmMapping(page);
  const card = page.locator('#dashboard p:text-is("Faturamento") + p');
  await expect(card).toHaveText(/^R\$\s350,00$/);
  // Procura, no desenho (canvas) do gráfico de barras, algum ponto exatamente na cor das barras do tema.
  const hasBarColor = (hex: string) =>
    page
      .locator('[aria-label^="Faturamento por canal"] canvas')
      .evaluate((canvas: HTMLCanvasElement, color: string) => {
        const [r, g, b] = [1, 3, 5].map((i) =>
          Number.parseInt(color.slice(i, i + 2), 16),
        );
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        for (let i = 0; i < data.length; i += 4)
          if (data[i] === r && data[i + 1] === g && data[i + 2] === b)
            return true;
        return false;
      }, hex);
  expect(await hasBarColor(palettes.padrao.claro.accent)).toBe(true);
  await toggle(page).click();
  await expect(card).toHaveText(/^R\$\s350,00$/);
  await expect
    .poll(() => hasBarColor(palettes.padrao.escuro.accent))
    .toBe(true);
  expect(await hasBarColor(palettes.padrao.claro.accent)).toBe(false);
  expect(await card.evaluate((n) => getComputedStyle(n).color)).toBe(
    rgb(palettes.padrao.escuro.primary),
  );
});

for (const palette of ["padrao", "pastel"] as const) {
  for (const mode of ["claro", "escuro"] as const) {
    test(`sem violações de acessibilidade: ${palette} ${mode}`, async ({
      page,
    }) => {
      await page.getByLabel("Paleta").selectOption(palette);
      if (mode === "escuro") await toggle(page).click();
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
      await check("tela inicial");
      await drop(page, toCsv(generateSales(300, 1)));
      await page.locator("#dashboard canvas").first().waitFor();
      await check("painel geral");
      await openSales(page);
      await page
        .getByRole("heading", { name: "Quais colunas são quais?" })
        .waitFor();
      await check("mapeamento");
      await confirmMapping(page);
      const dash = page.locator("#dashboard");
      const goal = dash.getByLabel("Meta mensal — Loja toda", { exact: true });
      await goal.fill("100000");
      await goal.press("Tab");
      await goal.fill("abc");
      await goal.press("Tab");
      for (const summary of await dash
        .getByText("Ver os dados do gráfico")
        .all())
        await summary.click();
      await page.getByText("Detalhes da leitura").click();
      await check("painel");
    });
  }
}

test("a fonte IBM Plex Sans é carregada do próprio site", async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    document.fonts.check('16px "IBM Plex Sans Variable"'),
  );
  expect(loaded).toBe(true);
  const family = await page
    .locator("body")
    .evaluate((n) => getComputedStyle(n).fontFamily);
  expect(family).toContain("IBM Plex Sans Variable");
});

test("a apresentação inicial some quando um arquivo é lido", async ({
  page,
}) => {
  await expect(page.getByText("Solte o arquivo.")).toBeVisible();
  await expect(page.getByText("Espere um instante.")).toBeVisible();
  await drop(page, SMALL);
  await confirmMapping(page);
  await expect(page.getByText("Solte o arquivo.")).toBeHidden();
});

test.describe("botão Ampliar", () => {
  test("abre o gráfico grande com a tabela completa, fecha com Esc e devolve o foco", async ({
    page,
  }) => {
    await drop(page, SMALL);
    await confirmMapping(page);
    const open = page.getByRole("button", {
      name: "Ampliar o gráfico: Faturamento por dia",
    });
    await open.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Faturamento por dia" });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("canvas")).toHaveCount(1);
    const table = dialog.getByRole("table", { name: "Faturamento por dia" });
    await expect(table.getByRole("row")).toHaveCount(3); // cabeçalho + 05/12 e 06/12
    await expect(table).toContainText(/R\$\s250,00/);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
  });

  test("os três gráficos têm Ampliar, e o botão Fechar funciona", async ({
    page,
  }) => {
    await drop(page, SMALL);
    await confirmMapping(page);
    await expect(
      page.getByRole("button", { name: /^Ampliar o gráfico/ }),
    ).toHaveCount(3);
    await page
      .getByRole("button", { name: "Ampliar o gráfico: Faturamento por canal" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Faturamento por canal" });
    await expect(dialog).toContainText("LOJA");
    await dialog.getByRole("button", { name: "Fechar" }).click();
    await expect(dialog).toHaveCount(0);
  });

  test("canal com HTML aparece como texto na janela grande", async ({
    page,
  }) => {
    await drop(page, "data;canal;valor\r\n05/12/2026;<b>x</b>;10,00\r\n");
    await confirmMapping(page);
    await page
      .getByRole("button", { name: "Ampliar o gráfico: Faturamento por canal" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("table")).toContainText("<b>x</b>");
    await expect(dialog.locator("b")).toHaveCount(0);
  });
});
