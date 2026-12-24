import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { palettes } from "../../src/config.ts";
import { confirmMapping } from "./ajuda.ts";

const CSV = [
  "data;pedido;canal;status;valor",
  "05/12/2026;1;LOJA;faturado;100,00",
  "06/12/2026;2;REVENDA;faturado;250,00",
  "07/12/2026;3;LOJA;cancelado;1.000,00",
  "",
].join("\r\n");

async function openPanel(page: Page) {
  await page.goto("/");
  await page.locator("#file-input").setInputFiles({
    name: "vendas.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(CSV),
  });
  await confirmMapping(page);
  await expect(page.locator("#dashboard canvas")).toHaveCount(3);
}

test("Baixar imagem: gera um PNG grande, com os três gráficos desenhados", async ({
  page,
}) => {
  await openPanel(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar imagem (PNG)" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("painel-vendas.png");
  const bytes = await readFile((await download.path()) as string);
  // Assinatura de PNG e tamanho (largura 2400 = 1200 × 2) lidos do cabeçalho.
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(bytes.readUInt32BE(16)).toBe(2400);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(2000); // cabe os 3 gráficos: só o primeiro daria uns 1.300
  expect(bytes.length).toBeGreaterThan(20_000); // não é uma imagem vazia
});

test("a imagem desenha os textos do painel e copia os três gráficos", async ({
  page,
}) => {
  await openPanel(page);
  // Espia o canvas da imagem exportada (o único com 2400 px de largura): textos e gráficos desenhados.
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
  expect(log.images).toBe(3);
  expect(log.texts).toEqual([
    "Painel de vendas",
    "05/12/2026 a 06/12/2026",
    "Faturamento",
    expect.stringMatching(/^R\$\s350,00$/),
    "Pedidos",
    "2",
    "Ticket médio",
    expect.stringMatching(/^R\$\s175,00$/),
    "Faturamento por dia",
    "Faturamento por canal",
    "Faturamento por mês",
  ]);
});

test("a imagem usa as cores do tema escolhido", async ({ page, browser }) => {
  await openPanel(page);
  await page.getByRole("button", { name: "Modo noturno" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar imagem (PNG)" }).click(),
  ]);
  const png = await readFile((await download.path()) as string);
  // Escuro: o arquivo é bem menor/maior? Conferimos pelo próprio navegador, decodificando o PNG.
  // A página do painel tem CSP (e ainda bem): o PNG é decodificado numa página à parte.
  const decoder = await (
    await browser.newContext({ bypassCSP: true })
  ).newPage();
  const hex = await decoder.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    const ctx = c.getContext("2d");
    ctx?.drawImage(bitmap, 0, 0);
    const d = ctx?.getImageData(0, 0, 1, 1).data ?? [];
    return [...d.slice(0, 3)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("");
  }, png.toString("base64"));
  expect(`#${hex}`).toBe(palettes.padrao.escuro.background);
});

test("Salvar em PDF abre a impressão do navegador", async ({ page }) => {
  await openPanel(page);
  await page.evaluate(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed++;
    };
  });
  await page.getByRole("button", { name: "Salvar em PDF" }).click();
  expect(
    await page.evaluate(
      () => (window as unknown as { printed: number }).printed,
    ),
  ).toBe(1);
});

test("na impressão: só o painel, sem controles, e sempre no modo claro", async ({
  page,
}) => {
  await openPanel(page);
  await page.getByRole("button", { name: "Modo noturno" }).click(); // escuro na tela
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#theme-controls")).toBeHidden();
  await expect(page.locator("#drop-zone")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Baixar imagem (PNG)" }),
  ).toBeHidden();
  await expect(
    page.getByRole("button", { name: /^Ampliar o gráfico/ }).first(),
  ).toBeHidden();
  await expect(page.getByRole("group", { name: "Metas" })).toBeHidden();
  await expect(page.getByText("Ver os dados do gráfico").first()).toBeHidden();
  await expect(page.locator("#dashboard")).toBeVisible();
  // O navegador avisa antes de imprimir: o tema vira claro e depois volta.
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)", // @media print { body { background: white } } sobre o tema claro
  );
  const printed = await page.evaluate(() =>
    document.documentElement.style.getPropertyValue("--app-background"),
  );
  expect(printed).toBe(palettes.padrao.claro.background);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  expect(
    await page.evaluate(() =>
      document.documentElement.style.getPropertyValue("--app-background"),
    ),
  ).toBe(palettes.padrao.escuro.background);
});

test("PDF: nenhum gráfico vaza da caixa quando o papel é mais estreito que a tela", async ({
  page,
}) => {
  await page.goto("./");
  await page.locator("#file-input").setInputFiles({
    name: "a.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "data;cidade;loja;tipo;valor\r\n05/12/2026;Recife;A;x;10\r\n06/12/2026;Natal;B;y;5",
    ),
  });
  await expect(page.locator("#dashboard canvas").first()).toBeVisible();
  // Troca a mídia e a largura no mesmo instante, como a impressão: o ECharts não chega a redesenhar.
  await page.emulateMedia({ media: "print" });
  await page.locator("#dashboard").evaluate((root) => {
    root.style.width = "700px";
  });
  const overflow = await page.locator("#dashboard canvas").evaluateAll((list) =>
    list.map((canvas) => {
      const box = canvas.closest("[role=img]") as HTMLElement;
      return (
        canvas.getBoundingClientRect().right - box.getBoundingClientRect().right
      );
    }),
  );
  expect(overflow).toHaveLength(4);
  for (const extra of overflow) expect(extra).toBeLessThanOrEqual(1);
});
