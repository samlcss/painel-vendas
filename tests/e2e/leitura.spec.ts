import { expect, type Page, test } from "@playwright/test";
import {
  fakeZip,
  generateSales,
  MAX_BYTES,
  toCsv,
} from "../../tools/gerar_amostras.ts";

const csv = (content: string | Uint8Array, name = "vendas.csv") => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});
const fact = (page: Page, label: string) =>
  page.locator(`#summary dt:text-is("${label}") + dd`);

// Qualquer pedido fora do próprio site, erro no console ou erro da página falha o teste.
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

test("escolhendo o arquivo: mostra o resumo da leitura", async ({ page }) => {
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(1000, 1))));

  await expect(fact(page, "Linhas lidas")).toHaveText("1.000");
  await expect(fact(page, "Linhas ignoradas")).toHaveText("0");
  await expect(fact(page, "Período")).toHaveText(
    /\d{2}\/12\/2026 a \d{2}\/12\/2026/,
  );
  await expect(fact(page, "Separador")).toHaveText("ponto e vírgula (;)");
  await expect(fact(page, "Codificação")).toHaveText("UTF-8");
  await expect(page.locator("#error")).toBeHidden();

  // O resumo é uma grade de rótulo e valor, sem nome de classe aparecendo como texto.
  await expect(page.locator("#summary dl")).toHaveCSS("display", "grid");
  await expect(page.locator("#summary dl")).toHaveText(/^Arquivo/);
  await expect(page.locator("#summary")).not.toContainText("grid-cols");
});

test("soltando o arquivo na caixa: também mostra o resumo", async ({
  page,
}) => {
  await page
    .locator("#drop-zone")
    .drop({ files: csv(toCsv(generateSales(50, 2))) });
  await expect(fact(page, "Linhas lidas")).toHaveText("50");
});

test("Windows-1252 é reconhecido", async ({ page }) => {
  const latin1 = Buffer.from(toCsv(generateSales(30, 4)), "latin1");
  await page.locator("#file-input").setInputFiles(csv(latin1));
  await expect(fact(page, "Codificação")).toHaveText("Windows-1252");
});

test("lista as linhas ignoradas, com o motivo", async ({ page }) => {
  const content = `TÍTULO DO RELATÓRIO\r\n\r\nano;valor\r\n05/12/2026;10,00\r\nTotal;10,00;\r\n`;
  await page.locator("#file-input").setInputFiles(csv(content));
  await expect(fact(page, "Linhas lidas")).toHaveText("1");
  await expect(page.locator("#summary")).toContainText(
    "linha de título antes do cabeçalho",
  );
  await expect(page.locator("#summary")).toContainText(
    "Linha 1: TÍTULO DO RELATÓRIO",
  );
});

test("texto do CSV nunca vira HTML", async ({ page }) => {
  const content = `<script>window.__xss = 1</script>\r\nRelatório <b>negrito</b>\r\n<i>nome</i>;valor\r\nAna;10,00\r\n`;
  await page.locator("#file-input").setInputFiles(csv(content));

  await expect(fact(page, "Linhas lidas")).toHaveText("1");
  await expect(page.locator("#summary")).toContainText("<b>negrito</b>");
  await expect(fact(page, "Colunas")).toHaveText("<i>nome</i>, valor");
  await expect(
    page.locator("#summary b, #summary i, #summary script"),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as { __xss?: number }).__xss),
  ).toBeUndefined();
});

test("planilha .xlsx: pede para salvar como CSV", async ({ page }) => {
  await page.locator("#file-input").setInputFiles(csv("x", "vendas.xlsx"));
  await expect(page.getByRole("alert")).toHaveText(
    /Salve a planilha como CSV e tente de novo\./,
  );
  await expect(page.locator("#summary")).toBeHidden();
});

test("ZIP renomeado para .csv: recusado pelo conteúdo", async ({ page }) => {
  await page.locator("#file-input").setInputFiles(csv(fakeZip(), "falso.csv"));
  await expect(page.getByRole("alert")).toContainText(
    "não é um CSV de verdade",
  );
});

test("arquivo só com o cabeçalho: mensagem de arquivo sem dados", async ({
  page,
}) => {
  await page.locator("#file-input").setInputFiles(csv("data;valor\r\n"));
  await expect(page.getByRole("alert")).toContainText("Arquivo sem dados");
});

test("arquivo acima de 30 MB: recusado antes de ler", async ({ page }) => {
  await page
    .locator("#file-input")
    .setInputFiles(csv(Buffer.alloc(MAX_BYTES + 1, "a")));
  await expect(page.getByRole("alert")).toContainText("limite é 30 MB");
});

test("dois arquivos de uma vez: pede um só", async ({ page }) => {
  await page
    .locator("#drop-zone")
    .drop({ files: [csv("a;b\r\n1;2\r\n"), csv("a;b\r\n1;2\r\n")] });
  await expect(page.getByRole("alert")).toContainText(
    "Solte um arquivo por vez",
  );
});

test("depois de um erro, um arquivo bom funciona e o erro some", async ({
  page,
}) => {
  await page.locator("#file-input").setInputFiles(csv("x", "vendas.xlsx"));
  await expect(page.getByRole("alert")).toBeVisible();
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(20, 3))));
  await expect(fact(page, "Linhas lidas")).toHaveText("20");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("a página continua respondendo enquanto lê o grande.csv", async ({
  page,
}) => {
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(100_000, 3))));
  // Um clique durante a leitura prova que a página não travou (a leitura roda no worker).
  await page.locator("#title").click({ timeout: 1000 });
  await expect(fact(page, "Linhas lidas")).toHaveText("100.000", {
    timeout: 15_000,
  });
});

// Prova de que algo NÃO aparece: espera a leitura antiga (cerca de 1 s) terminar e confere a tela.
const OLD_READ_DONE_MS = 3000;

test("trocar para um arquivo com erro no meio da leitura: o resumo antigo não aparece", async ({
  page,
}) => {
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(100_000, 3))));
  await page.locator("#file-input").setInputFiles(csv("x", "vendas.xlsx"));
  await expect(page.getByRole("alert")).toContainText(
    "Salve a planilha como CSV",
  );

  await page.waitForTimeout(OLD_READ_DONE_MS);
  await expect(page.locator("#summary")).toBeHidden();
  await expect(page.getByRole("alert")).toBeVisible();
});

test("trocar para outro arquivo no meio da leitura: vale o último", async ({
  page,
}) => {
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(100_000, 3))));
  await page
    .locator("#file-input")
    .setInputFiles(csv(toCsv(generateSales(20, 5))));
  await expect(fact(page, "Linhas lidas")).toHaveText("20");

  await page.waitForTimeout(OLD_READ_DONE_MS);
  await expect(fact(page, "Linhas lidas")).toHaveText("20");
});
