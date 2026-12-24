import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { sampleSheets, toXlsx, type XlsxCell } from "../../tools/planilhas.ts";
import { openSales } from "./ajuda.ts";

const drop = (page: Page, content: string | Uint8Array, name: string) =>
  page.locator("#file-input").setInputFiles({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(content),
  });
const dropSheet = (page: Page, sheets: Record<string, XlsxCell[][]>) =>
  drop(page, toXlsx(sheets), "planilha.xlsx");
const card = (page: Page, title: string) =>
  page.locator(`#dashboard p:text-is("${title}") + p`);
const highlights = (page: Page) =>
  page.getByRole("list", { name: "Destaques" }).getByRole("listitem");
const adjust = (page: Page) => page.getByText("Ajustar", { exact: true });
const chartTitles = (page: Page) => page.locator("#dashboard h3");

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

// Conferido à mão: Recife 100 + 50 = 150; Natal 30. Nota média: (5 + 4 + 3) / 3 = 4.
const CITIES = [
  "data;cidade;valor;nota_cliente",
  "05/12/2026;Recife;100,00;5",
  "06/12/2026;RECIFE;50,00;4",
  "07/12/2026;Natal;30,00;3",
  "",
].join("\r\n");

test("soltou, abriu: números, destaques e gráficos, sem nenhuma pergunta", async ({
  page,
}) => {
  await drop(page, CITIES, "cidades.csv");
  await expect(
    page.getByRole("heading", { name: "Painel", exact: true }),
  ).toBeFocused();
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s180,00$/);
  await expect(card(page, "Média de nota cliente")).toHaveText("4");
  await expect(card(page, "Quantidade de linhas")).toHaveText("3");
  await expect(chartTitles(page)).toHaveText([
    "Valor total por dia",
    "Destaques",
    "Valor total por cidade",
  ]);
  await expect(highlights(page)).toHaveText([
    /^Dia com maior valor total05\/12\/2026R\$\s100,00 · \d+% do total$/,
    /^Cidade com maior valor totalRecifeR\$\s150,00 · \d+% do total$/,
  ]);
  await expect(page.locator("#dashboard canvas")).toHaveCount(2);
  await expect(page.locator("#mapping")).toBeHidden();
  await expect(page.getByLabel("Data", { exact: true })).toBeHidden(); // "Ajustar" fechado
});

test("período: filtra números, destaques e a planilha completa", async ({
  page,
}) => {
  await drop(page, CITIES, "cidades.csv");
  await page
    .getByRole("textbox", { name: "De", exact: true })
    .fill("2026-12-07");
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s30,00$/);
  await expect(highlights(page)).toHaveCount(0); // uma cidade só não é destaque
  await page.getByText("Ver a planilha completa").click();
  const table = page.getByRole("table", { name: "Planilha completa" });
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody td")).toHaveText([
    "07/12/2026",
    "Natal",
    "30,00",
    "3",
  ]);
  await page
    .getByRole("textbox", { name: "até", exact: true })
    .fill("2026-12-01");
  await expect(page.getByText("A data inicial é depois")).toBeVisible();
});

for (const [name, rows] of Object.entries(sampleSheets())) {
  test(`planilha .xlsx de ${name}: todos os gráficos aparecem`, async ({
    page,
  }, info) => {
    await dropSheet(page, { Dados: rows });
    const expected = { varejo: 8, estoque: 2, notas: 2, despesas: 3 }[name];
    await expect(page.locator("#dashboard canvas")).toHaveCount(expected ?? 0);
    await info.attach(name, {
      body: await page.screenshot({
        fullPage: true,
        path: info.outputPath(`${name}.png`),
      }),
      contentType: "image/png",
    });
  });
}

test("várias abas: abre a maior, e dá para trocar em Ajustar", async ({
  page,
}) => {
  await dropSheet(page, {
    Capa: [["Relatório", "2026"]],
    Itens: [
      ["item", "peso"],
      ["a", 1.249],
      ["b", 2],
      ["a", 1],
    ],
    Equipe: [
      ["nome", "horas"],
      ["Ana", 10],
      ["Bia", 5],
    ],
  });
  await expect(card(page, "Total de peso")).toHaveText("4,25");
  await adjust(page).click();
  await page.getByLabel("Aba da planilha").selectOption("Equipe");
  await expect(card(page, "Total de horas")).toHaveText("15");
});

test("corrigir uma coluna em Ajustar refaz o painel e mantém o foco", async ({
  page,
}) => {
  await drop(page, "setor;horas\r\nA;2\r\nA;4\r\nB;9\r\n", "horas.csv");
  await expect(card(page, "Total de horas")).toHaveText("15");
  await adjust(page).click();
  const select = page.getByLabel("Horas", { exact: true });
  await select.selectOption({ label: "Número para tirar a média" });
  await expect(card(page, "Média de horas")).toHaveText("5");
  await expect(page.getByLabel("Horas", { exact: true })).toBeFocused();
});

test("só textos: conta as linhas de cada grupo", async ({ page }) => {
  await drop(page, "nome;turma\r\nAna;A\r\nBia;A\r\nCaio;B\r\n", "a.csv");
  await expect(card(page, "Quantidade de linhas")).toHaveText("3");
  await expect(highlights(page).last()).toHaveText(
    /^Turma com maior quantidade de linhasA2 · \d+% do total$/,
  );
});

test("texto da planilha nunca vira HTML", async ({ page }) => {
  await dropSheet(page, {
    "<b>aba</b>": [
      ["<i>grupo</i> x", "valor"],
      ["<img src=x onerror=alert(1)>", 10],
      ["<u>b</u>", 5],
    ],
    outra: [["a", "b"]],
  });
  await expect(page.locator("#dashboard canvas")).toHaveCount(1);
  await adjust(page).click();
  await page.getByText("Ver a planilha completa").click();
  const area = page.locator('#dashboard [role="img"]');
  await area.scrollIntoViewIfNeeded();
  await area.hover();
  await expect(highlights(page)).toContainText([
    "<img src=x onerror=alert(1)>",
  ]);
  await expect(page.locator("main b, main i, main u, main img")).toHaveCount(0);
});

test("o painel de vendas só é oferecido para planilha de vendas, e dá para voltar", async ({
  page,
}) => {
  await drop(page, CITIES, "cidades.csv");
  await adjust(page).click();
  await expect(
    page.getByRole("button", { name: "Abrir o painel de vendas" }),
  ).toHaveCount(0);

  await drop(
    page,
    "data;valor;canal\r\n05/12/2026;10,00;LOJA\r\n06/12/2026;5,00;SITE\r\n",
    "vendas.csv",
  );
  await openSales(page);
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s15,00$/);
  await page.getByRole("button", { name: "Voltar ao painel geral" }).click();
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s15,00$/);
});

// À mão: 100 + 50 + 250 = 400. O cancelado (1.000) fica fora, como no painel de vendas.
test("vendas canceladas ficam fora também do painel geral, com aviso", async ({
  page,
}) => {
  const csv = [
    "data;pedido;canal;status;valor",
    "05/12/2026;1;LOJA;faturado;100,00",
    "05/12/2026;1;LOJA;faturado;50,00",
    "06/12/2026;2;REVENDA;faturado;250,00",
    "07/12/2026;3;LOJA;cancelado;1.000,00",
  ].join("\r\n");
  await drop(page, csv, "vendas.csv");
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s400,00$/);
  await expect(page.locator("#dashboard")).toContainText(
    /Linhas canceladas fora do painel: 1 \(R\$\s1\.000,00\)\./,
  );
  await openSales(page);
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s400,00$/);

  // Quem muda a escolha no painel de vendas vê o mesmo total ao voltar.
  await page.getByLabel("cancelado", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Voltar ao painel geral" }).click();
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s1\.400,00$/);
});

test("aviso de canceladas respeita o ponto decimal do arquivo", async ({
  page,
}) => {
  const csv = [
    "data,canal,status,valor",
    "2026-12-05,LOJA,ok,0.5",
    "2026-12-06,SITE,ok,10.25",
    "2026-12-07,LOJA,cancelado,1.249",
  ].join("\r\n");
  await drop(page, csv, "vendas.csv");
  await expect(page.locator("#dashboard")).toContainText(
    /fora do painel: 1 \(R\$\s1,25\)\./,
  );
});

test("coluna de status trocada no painel de vendas vale no geral", async ({
  page,
}) => {
  const csv = [
    "data;canal;status;valor",
    "05/12/2026;LOJA;ok;100,00",
    "06/12/2026;SITE;cancelado;50,00",
  ].join("\r\n");
  await drop(page, csv, "vendas.csv");
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s100,00$/);
  await openSales(page);
  await page.locator("#map-status").selectOption({ label: "(não tem)" });
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s150,00$/);
  await page.getByRole("button", { name: "Voltar ao painel geral" }).click();
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s150,00$/);
});

test("baixar imagem funciona no painel geral", async ({ page }) => {
  await dropSheet(page, { Dados: sampleSheets().varejo });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar imagem (PNG)" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("painel.png");
  const bytes = await readFile((await download.path()) as string);
  expect(bytes.readUInt32BE(16)).toBe(2400);
});

test("no celular não há rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await dropSheet(page, { Dados: sampleSheets().varejo });
  await expect(page.locator("#dashboard canvas")).toHaveCount(8);
  await adjust(page).click();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("100 mil linhas e 14 colunas: o painel abre em menos de 3 s em CSV", async ({
  page,
}) => {
  const [header, ...rows] = sampleSheets().varejo;
  const text = (cell: XlsxCell) =>
    cell instanceof Date
      ? cell.toISOString().slice(0, 10)
      : String(cell).replace(".", ",");
  const lines = rows.map((row) => row.map(text).join(";"));
  const body = Array.from({ length: 200 }, () => lines.join("\r\n"));
  const csv = [header.join(";"), ...body].join("\r\n");
  const started = Date.now();
  await drop(page, csv, "grande.csv");
  await expect(card(page, "Quantidade de linhas")).toHaveText("100.000", {
    timeout: 15_000,
  });
  const ms = Date.now() - started;
  console.log(`100 mil linhas em ${ms} ms`);
  expect(ms).toBeLessThan(3000);
});

test("depois de abrir, a caixa vira uma faixa com o nome do arquivo e um botão", async ({
  page,
}) => {
  await drop(page, "cidade;valor\r\nRecife;10\r\nNatal;5", "minha.csv");
  await expect(page.locator("#drop-zone")).toContainText("minha.csv");
  await expect(page.getByText("Trocar planilha")).toBeVisible();
  await expect(page.getByText("Arraste sua planilha até aqui")).toBeHidden();
});

// Novembro vai até o dia 28; dezembro para no 10. Só a planilha de vendas diz "Melhor mês".
for (const [who, heading] of [
  ["vendedor", "Melhor mês"],
  ["fornecedor", "Mês com maior valor total"],
])
  test(`mês incompleto tem aviso; com ${who}, o destaque diz "${heading}"`, async ({
    page,
  }) => {
    const csv = [
      `data;${who};valor`,
      "05/08/2026;Ana;10,00",
      "30/09/2026;Bia;20,00",
      "31/10/2026;Ana;90,00",
      "28/11/2026;Bia;30,00",
      "10/12/2026;Ana;5,00",
    ].join("\r\n");
    await drop(page, csv, "meses.csv");
    await expect(highlights(page).first()).toContainText(
      `${heading}outubro de 2026`,
    );
    const warning = page.getByText(
      "Atenção: dezembro de 2026 só tem dados até o dia 10.",
    );
    await expect(warning).toBeVisible();
    await page
      .getByRole("textbox", { name: "até", exact: true })
      .fill("2026-11-30");
    await expect(warning).toHaveCount(0);
  });

// À mão: Sul 10 + 20 + 30 = 60; Norte 1 + 2 + 3 = 6; total 66. Março é o maior: 33.
test("meses em colunas: soma tudo e mostra a evolução; a planilha completa fica como veio", async ({
  page,
}) => {
  await drop(
    page,
    "Loja;Jan;Fev;Mar\r\nSul;10;20;30\r\nNorte;1;2;3\r\n",
    "meses.csv",
  );
  await expect(card(page, "Total")).toHaveText("66");
  await expect(card(page, "Quantidade de linhas")).toHaveCount(0);
  await expect(chartTitles(page)).toHaveText([
    "Total por mês",
    "Destaques",
    "Total por loja",
  ]);
  await expect(highlights(page).first()).toHaveText(
    /^Mês com maior totalMar33 · 50% do total$/,
  );
  await page.getByText("Ver a planilha completa").click();
  const table = page.getByRole("table", { name: "Planilha completa" });
  await expect(table.locator("th")).toHaveText(["Loja", "Jan", "Fev", "Mar"]);
  await expect(table.locator("tbody tr")).toHaveCount(2);
  // Mudar uma coluna em "Ajustar" não desfaz a abertura dos meses.
  await adjust(page).click();
  await page
    .getByLabel("Total", { exact: true })
    .selectOption({ label: "Número para tirar a média" });
  await expect(card(page, "Média de total")).toHaveText("11");
});

// Simula o arquivo passando por cima da página, sem soltar.
const drag = (page: Page, type: "dragover" | "dragleave", kind = "file") =>
  page.evaluate(
    ([type, kind]) => {
      const data = new DataTransfer();
      if (kind === "file") data.items.add(new File(["a;b"], "a.csv"));
      else data.setData("text/plain", "oi");
      document.body.dispatchEvent(
        new DragEvent(type, {
          bubbles: true,
          cancelable: true,
          dataTransfer: data,
        }),
      );
    },
    [type, kind],
  );

test("arrastando um arquivo, o site avisa que pode soltar em qualquer lugar", async ({
  page,
}) => {
  const overlay = page.getByText("Pode soltar!");
  await expect(overlay).toBeHidden();
  await drag(page, "dragover", "text");
  await expect(overlay).toBeHidden(); // texto arrastado não é planilha
  await drag(page, "dragover");
  await expect(overlay).toBeVisible();
  await drag(page, "dragleave"); // saiu da janela sem soltar
  await expect(overlay).toBeHidden();

  // Fora da caixa também vale, inclusive para trocar a planilha.
  await drag(page, "dragover");
  await page.locator("header").drop({
    files: {
      name: "a.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("cidade;valor\r\nRecife;10\r\nNatal;5"),
    },
  });
  await expect(overlay).toBeHidden();
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s15,00$/);
  await page.locator("#dashboard").drop({
    files: {
      name: "b.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("cidade;valor\r\nRecife;1\r\nNatal;5"),
    },
  });
  await expect(card(page, "Valor total")).toHaveText(/^R\$\s6,00$/);
  await expect(page.locator("#file-name")).toHaveText("b.csv");
});

test("com a caixa da comparação à vista, soltar fora das caixas não troca a planilha", async ({
  page,
}) => {
  await drop(
    page,
    "data;valor;canal\r\n05/12/2026;10,00;LOJA\r\n06/12/2026;5,00;SITE\r\n",
    "vendas.csv",
  );
  await openSales(page);
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
  await drag(page, "dragover");
  await expect(page.locator("body")).toHaveAttribute("data-dragging", "");
  await expect(page.getByText("Pode soltar!")).toBeHidden();
  await page.locator("header").drop({
    files: {
      name: "outra.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("cidade;valor\r\nRecife;1"),
    },
  });
  await expect(page.locator("body")).not.toHaveAttribute("data-dragging");
  await expect(page.locator("#file-name")).toHaveText("vendas.csv");
  await expect(card(page, "Faturamento")).toHaveText(/^R\$\s15,00$/);
});
