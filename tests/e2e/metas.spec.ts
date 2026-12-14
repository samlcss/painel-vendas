import { expect, type Page, test } from "@playwright/test";

const drop = (page: Page, content: string) =>
  page.locator("#file-input").setInputFiles({
    name: "vendas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
const confirmMapping = (page: Page) =>
  page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();

// Conferido à mão (último dia: 02/12, mês: dezembro):
//  30/11 B2C 100 | 01/12 B2C 200 | 01/12 B2B 300 | 02/12 b2c 50
//  Dia 02/12: loja toda 50, B2C 50. Mês 12/2026: loja toda 550, B2C 250, B2B 300.
const FILE = [
  "data;canal;segmento;valor",
  "30/11/2026;LOJA;B2C;100,00",
  "01/12/2026;LOJA;B2C;200,00",
  "01/12/2026;LOJA;B2B;300,00",
  "02/12/2026;LOJA;b2c;50,00",
  "",
].join("\r\n");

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

const goal = (page: Page, name: string) =>
  page.locator("#dashboard").getByLabel(name, { exact: true });

test("sem meta digitada: avisa, e só existe a linha 'Loja toda' se não há segmento", async ({
  page,
}) => {
  await drop(page, "data;canal;valor\r\n05/12/2026;LOJA;10,00\r\n");
  await confirmMapping(page);
  await expect(page.locator("#dashboard")).toContainText(
    "Digite uma meta acima para ver o progresso.",
  );
  await expect(page.getByLabel(/^Meta diária/)).toHaveCount(1);
});

test("meta diária e mensal: mostra o realizado, quanto falta e a linha da meta", async ({
  page,
}) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta diária — Loja toda").fill("100");
  await goal(page, "Meta diária — Loja toda").press("Tab");
  await goal(page, "Meta mensal — Loja toda").fill("1.000,00");
  await goal(page, "Meta mensal — Loja toda").press("Tab");

  const dash = page.locator("#dashboard");
  await expect(dash).toContainText(
    /Dia 02\/12\/2026: R\$\s50,00 de R\$\s100,00 \(50%\), faltam R\$\s50,00/,
  );
  await expect(dash).toContainText(
    /Mês 12\/2026: R\$\s550,00 de R\$\s1\.000,00 \(55%\), faltam R\$\s450,00/,
  );
  await expect(goal(page, "Meta diária — Loja toda")).toHaveValue("100,00");
  await expect(dash).toContainText("Linha tracejada: meta mensal de");
  await expect(dash).toContainText("Linha tracejada: meta diária de");
});

test("meta por segmento (B2C e b2c juntos)", async ({ page }) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await expect(page.getByLabel(/^Meta mensal/)).toHaveCount(3); // Loja toda, B2B, B2C
  await goal(page, "Meta mensal — B2C").fill("500");
  await goal(page, "Meta mensal — B2C").press("Tab");
  await expect(page.locator("#dashboard")).toContainText(
    /Mês 12\/2026: R\$\s250,00 de R\$\s500,00 \(50%\)/,
  );
});

test("meta batida mostra 'meta batida' e a barra não passa de 100%", async ({
  page,
}) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta mensal — Loja toda").fill("100");
  await goal(page, "Meta mensal — Loja toda").press("Tab");
  await expect(page.locator("#dashboard")).toContainText(
    /\(550%\), meta batida/,
  );
  await expect(
    page.locator('progress[aria-label="Mês 12/2026: 550% da meta"]'),
  ).toHaveJSProperty("value", 100);
});

test("a meta digitada continua lá depois de recarregar a página", async ({
  page,
}) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta mensal — Loja toda").fill("1.000,00");
  await goal(page, "Meta mensal — Loja toda").press("Tab");

  await page.reload();
  await drop(page, FILE); // mapeamento lembrado: abre direto no painel
  await expect(goal(page, "Meta mensal — Loja toda")).toHaveValue("1.000,00");
  await expect(page.locator("#dashboard")).toContainText(
    /Mês 12\/2026: R\$\s550,00 de R\$\s1\.000,00/,
  );
});

test("valor inválido: avisa, não guarda e não muda o painel", async ({
  page,
}) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta mensal — Loja toda").fill("1.000,00");
  await goal(page, "Meta mensal — Loja toda").press("Tab");
  await goal(page, "Meta mensal — Loja toda").fill("abc");
  await goal(page, "Meta mensal — Loja toda").press("Tab");

  await expect(
    page.getByRole("alert").filter({ hasText: "Digite um valor em reais" }),
  ).toBeVisible();
  await expect(goal(page, "Meta mensal — Loja toda")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.locator("#dashboard")).toContainText(
    /de R\$\s1\.000,00 \(55%\)/,
  );
  await page.reload();
  await drop(page, FILE);
  await expect(goal(page, "Meta mensal — Loja toda")).toHaveValue("1.000,00");
});

test("apagar a meta tira o progresso", async ({ page }) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta mensal — Loja toda").fill("1000");
  await goal(page, "Meta mensal — Loja toda").press("Tab");
  await goal(page, "Meta mensal — Loja toda").fill("");
  await goal(page, "Meta mensal — Loja toda").press("Tab");
  await expect(page.locator("#dashboard")).toContainText(
    "Digite uma meta acima para ver o progresso.",
  );
});

test("o filtro de período muda o dia e o mês de referência", async ({
  page,
}) => {
  await drop(page, FILE);
  await confirmMapping(page);
  await goal(page, "Meta mensal — Loja toda").fill("1000");
  await goal(page, "Meta mensal — Loja toda").press("Tab");
  await page.locator("#dashboard").getByLabel("até").fill("2026-11-30");
  await expect(page.locator("#dashboard")).toContainText(
    /Mês 11\/2026: R\$\s100,00 de R\$\s1\.000,00 \(10%\)/,
  );
});

test("nome de segmento com HTML aparece como texto", async ({ page }) => {
  await drop(
    page,
    "data;canal;segmento;valor\r\n05/12/2026;LOJA;<b>x</b>;10,00\r\n",
  );
  await confirmMapping(page);
  await expect(
    page.getByLabel("Meta mensal — <b>x</b>", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("#dashboard b")).toHaveCount(0);
});
