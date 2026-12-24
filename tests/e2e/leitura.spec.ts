import { expect, type Page, test } from "@playwright/test";
import {
  fakeZip,
  generateSales,
  MAX_BYTES,
  OTHER_HEADER,
  toCsv,
} from "../../tools/gerar_amostras.ts";
import { confirmMapping, openSales } from "./ajuda.ts";

const csv = (content: string | Uint8Array, name = "vendas.csv") => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(content),
});
const fact = (page: Page, label: string) =>
  page.locator(`#summary dt:text-is("${label}") + dd`);
const drop = (page: Page, content: string | Uint8Array, name?: string) =>
  page.locator("#file-input").setInputFiles(csv(content, name));

const standard = (n = 1000, seed = 1) => toCsv(generateSales(n, seed));
const otherNames = (n = 300) =>
  toCsv(generateSales(n, 6), { header: OTHER_HEADER, withTime: true });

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

test("painel de vendas: pergunta as colunas e depois mostra o resumo", async ({
  page,
}) => {
  await drop(page, standard());
  await openSales(page);
  await expect(
    page.getByRole("heading", { name: "Quais colunas são quais?" }),
  ).toBeFocused();
  await expect(page.locator("#summary")).toBeHidden();
  await confirmMapping(page);

  await expect(fact(page, "Linhas lidas")).toHaveText("1.000");
  await expect(fact(page, "Linhas ignoradas")).toHaveText("0");
  await expect(fact(page, "Período")).toHaveText(
    /\d{2}\/12\/2026 a \d{2}\/12\/2026/,
  );
  await expect(fact(page, "Separador")).toHaveText("ponto e vírgula (;)");
  await expect(fact(page, "Codificação")).toHaveText("UTF-8");
  await expect(page.locator("#error")).toBeHidden();
  await expect(page.locator("#mapping")).toBeHidden();

  // O resumo é uma grade de rótulo e valor, sem nome de classe aparecendo como texto.
  await expect(page.locator("#summary dl").first()).toHaveCSS(
    "display",
    "grid",
  );
  await expect(page.locator("#summary dl").first()).toHaveText(/^Arquivo/);
  await expect(page.locator("#summary")).not.toContainText("grid-cols");
});

test("soltando o arquivo na caixa: também mostra o resumo", async ({
  page,
}) => {
  await page.locator("#drop-zone").drop({ files: csv(standard(50, 2)) });
  await confirmMapping(page);
  await expect(fact(page, "Linhas lidas")).toHaveText("50");
});

test("Windows-1252 é reconhecido", async ({ page }) => {
  const latin1 = Buffer.from(toCsv(generateSales(30, 4)), "latin1");
  await drop(page, latin1);
  await confirmMapping(page);
  await expect(fact(page, "Codificação")).toHaveText("Windows-1252");
});

test("lista as linhas ignoradas, com o motivo", async ({ page }) => {
  await drop(
    page,
    "TÍTULO DO RELATÓRIO\r\n\r\ndata;valor;canal\r\n05/12/2026;10,00;LOJA\r\nTotal;10,00;\r\n",
  );
  await confirmMapping(page);
  await expect(fact(page, "Linhas lidas")).toHaveText("1");
  await expect(page.locator("#summary")).toContainText(
    "linha de título antes do cabeçalho",
  );
  await expect(page.locator("#summary")).toContainText(
    "Linha 1: TÍTULO DO RELATÓRIO",
  );
  await expect(page.locator("#summary")).toContainText("1 × linha de total");
});

test("texto do CSV nunca vira HTML", async ({ page }) => {
  await drop(
    page,
    "<script>window.__xss = 1</script>\r\nRelatório <b>negrito</b>\r\n<i>data</i>;valor;canal\r\n05/12/2026;10,00;<u>LOJA</u>\r\n",
  );
  await openSales(page);
  await expect(page.locator("#map-date")).toBeVisible();
  await expect(page.locator("#map-date option:checked")).toHaveText(
    "<i>data</i>",
  );
  await expect(page.locator("#map-date-example")).toHaveText(
    "Exemplo: 05/12/2026",
  );
  await expect(page.locator("#map-channel-example")).toHaveText(
    "Exemplo: <u>LOJA</u>",
  );
  await confirmMapping(page);

  await expect(fact(page, "Linhas lidas")).toHaveText("1");
  await expect(page.locator("#summary")).toContainText("<b>negrito</b>");
  await expect(fact(page, "Colunas")).toHaveText("<i>data</i>, valor, canal");
  await expect(fact(page, "Data")).toHaveText("<i>data</i>");
  await expect(page.locator("main b, main i, main u, main script")).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(() => (window as { __xss?: number }).__xss),
  ).toBeUndefined();
});

test("planilha .xls antiga: pede para salvar como .xlsx ou CSV", async ({
  page,
}) => {
  await drop(page, "x", "vendas.xls");
  await expect(page.getByRole("alert")).toHaveText(
    /Salve como \.xlsx ou CSV e tente de novo\./,
  );
  await expect(page.locator("#summary")).toBeHidden();
});

test("ZIP renomeado para .csv: recusado pelo conteúdo", async ({ page }) => {
  await drop(page, fakeZip(), "falso.csv");
  await expect(page.getByRole("alert")).toContainText(
    "não é um CSV de verdade",
  );
});

test("arquivo só com o cabeçalho: mensagem de arquivo sem dados", async ({
  page,
}) => {
  await drop(page, "data;valor\r\n");
  await expect(page.getByRole("alert")).toContainText("Arquivo sem dados");
});

test("arquivo acima de 30 MB: recusado antes de ler", async ({ page }) => {
  await drop(page, Buffer.alloc(MAX_BYTES + 1, "a"));
  await expect(page.getByRole("alert")).toContainText("limite é 30 MB");
});

test("dois arquivos de uma vez: pede um só", async ({ page }) => {
  await page.locator("#drop-zone").drop({
    files: [csv("a;b\r\n1;2\r\n"), csv("a;b\r\n1;2\r\n")],
  });
  await expect(page.getByRole("alert")).toContainText(
    "Solte um arquivo por vez",
  );
});

test("depois de um erro, um arquivo bom funciona e o erro some", async ({
  page,
}) => {
  await drop(page, "x", "vendas.xlsx");
  await expect(page.getByRole("alert")).toBeVisible();
  await drop(page, standard(20, 3));
  await confirmMapping(page);
  await expect(fact(page, "Linhas lidas")).toHaveText("20");
  await expect(page.getByRole("alert")).toBeHidden();
});

test("a página continua respondendo enquanto lê o grande.csv", async ({
  page,
}) => {
  await drop(page, standard(100_000, 3));
  // Um clique durante a leitura prova que a página não travou (a leitura roda no worker).
  await page.locator("#title").click({ timeout: 1000 });
  await confirmMapping(page);
  await expect(fact(page, "Linhas lidas")).toHaveText("100.000", {
    timeout: 15_000,
  });
});

// Prova de que algo NÃO aparece: espera a leitura antiga (cerca de 1 s) terminar e confere a tela.
const OLD_READ_DONE_MS = 3000;

test("trocar para um arquivo com erro no meio da leitura: o resultado antigo não aparece", async ({
  page,
}) => {
  await drop(page, standard(100_000, 3));
  await drop(page, "x", "vendas.xlsx");
  await expect(page.getByRole("alert")).toContainText(
    "não é um .xlsx de verdade",
  );

  await page.waitForTimeout(OLD_READ_DONE_MS);
  await expect(page.locator("#summary")).toBeHidden();
  await expect(page.locator("#mapping")).toBeHidden();
  await expect(page.getByRole("alert")).toBeVisible();
});

test("trocar para outro arquivo no meio da leitura: vale o último", async ({
  page,
}) => {
  await drop(page, standard(100_000, 3));
  await drop(page, standard(20, 5));
  await confirmMapping(page);
  await expect(fact(page, "Linhas lidas")).toHaveText("20");

  await page.waitForTimeout(OLD_READ_DONE_MS);
  await expect(fact(page, "Linhas lidas")).toHaveText("20");
  await expect(page.locator("#mapping")).toBeHidden();
});

test.describe("mapeamento de colunas", () => {
  test("outros_nomes.csv: sugere pelos nomes parecidos, e o resumo usa as colunas escolhidas", async ({
    page,
  }) => {
    await drop(page, otherNames());
    await openSales(page);
    const chosen = (field: string) =>
      page.locator(`#map-${field} option:checked`);
    await expect(chosen("date")).toHaveText("dt_emissao");
    await expect(chosen("value")).toHaveText("vlr_total");
    await expect(chosen("channel")).toHaveText("canal_venda");
    await expect(chosen("order")).toHaveText("num_pedido");
    await expect(chosen("type")).toHaveText("tipo_operacao");
    await expect(chosen("segment")).toHaveText("seg");
    await expect(chosen("status")).toHaveText("situacao");
    await expect(page.locator("#map-value-example")).toHaveText(/^Exemplo: \d/);

    await confirmMapping(page);
    await expect(fact(page, "Linhas lidas")).toHaveText("300");
    await expect(fact(page, "Período")).toHaveText(
      /\d{2}\/12\/2026 a \d{2}\/12\/2026/,
    );
    await expect(fact(page, "Data")).toHaveText("dt_emissao");
    await expect(fact(page, "Valor")).toHaveText("vlr_total");
    await expect(fact(page, "Canal")).toHaveText("canal_venda");
  });

  test("da segunda vez, o mesmo formato abre direto no resumo", async ({
    page,
  }) => {
    await drop(page, otherNames());
    await confirmMapping(page);
    await expect(fact(page, "Linhas lidas")).toHaveText("300");

    await page.reload(); // fecha e abre a página: só o localStorage lembra
    await drop(page, otherNames(120));
    await openSales(page);
    await expect(fact(page, "Linhas lidas")).toHaveText("120");
    await expect(fact(page, "Data")).toHaveText("dt_emissao");
    await expect(page.locator("#mapping")).toBeHidden();
  });

  test("outro formato de cabeçalho não reaproveita a escolha", async ({
    page,
  }) => {
    await drop(page, otherNames());
    await confirmMapping(page);
    await expect(fact(page, "Linhas lidas")).toHaveText("300");

    await drop(page, standard(50, 2));
    await openSales(page);
    await expect(page.locator("#map-date")).toBeVisible();
    await expect(page.locator("#summary")).toBeHidden();
  });

  test("refazer o mapeamento: a nova escolha vale e fica guardada", async ({
    page,
  }) => {
    await drop(page, standard(200, 2));
    await confirmMapping(page);
    await expect(fact(page, "Status")).toHaveText("status");

    await page.getByRole("button", { name: "Refazer o mapeamento" }).click();
    await expect(page.locator("#summary")).toBeHidden();
    await expect(page.locator("#map-status option:checked")).toHaveText(
      "status",
    );
    await page.locator("#map-status").selectOption({ label: "(não tem)" });
    await confirmMapping(page);
    await expect(fact(page, "Status")).toHaveText("não tem");

    await page.reload();
    await drop(page, standard(200, 2));
    await openSales(page);
    await expect(fact(page, "Status")).toHaveText("não tem");
  });

  test("não deixa confirmar sem as colunas obrigatórias", async ({ page }) => {
    await drop(page, standard(50, 2));
    await openSales(page);
    await page.locator("#map-date").selectOption("");
    await confirmMapping(page);
    await expect(page.getByRole("alert")).toHaveText(
      "Escolha a coluna de Data.",
    );
    await expect(page.locator("#summary")).toBeHidden();
  });

  test("não deixa usar a mesma coluna em dois campos", async ({ page }) => {
    await drop(page, standard(50, 2));
    await openSales(page);
    await page.locator("#map-value").selectOption({ label: "data" });
    await confirmMapping(page);
    await expect(page.getByRole("alert")).toContainText(
      'A coluna "data" foi escolhida para Data e para Valor',
    );
  });

  test("avisa quando a coluna escolhida para data não tem datas", async ({
    page,
  }) => {
    await drop(page, standard(50, 2));
    await openSales(page);
    await page.locator("#map-date").selectOption({ label: "cliente" });
    await confirmMapping(page);
    await expect(page.getByRole("alert")).toContainText(
      'Na coluna "cliente" só 0% dos valores parecem datas',
    );
    await expect(page.locator("#summary")).toBeHidden();

    // Corrigindo a escolha, segue em frente e o aviso some.
    await page.locator("#map-date").selectOption({ label: "data" });
    await confirmMapping(page);
    await expect(fact(page, "Linhas lidas")).toHaveText("50");
  });

  test("dá para escolher tudo só pelo teclado", async ({ page }) => {
    await drop(page, standard(30, 2));
    await openSales(page);
    await page.locator("#map-status").focus();
    await page.keyboard.press("Home"); // "(não tem)"
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter"); // botão Confirmar
    await expect(fact(page, "Status")).toHaveText("não tem");
  });
});
