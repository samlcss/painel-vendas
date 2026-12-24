import type { Palette } from "../config.ts";

export interface ExportData {
  title: string;
  period: string;
  stats: { label: string; value: string; big?: boolean }[];
  charts: { title: string; canvas: HTMLCanvasElement }[];
  extraLines?: string[]; // linhas de texto sob os números (ex.: comparação)
}

const WIDTH = 1200; // largura em pixels de tela; o arquivo sai com o dobro (nítido)
const SCALE = 2;
const PAD = 40;
const FONT = '"IBM Plex Sans Variable", system-ui, sans-serif';

const TEXT_FONT = `400 15px ${FONT}`;

// Quebra o texto em linhas que cabem na largura.
export function wrap(
  ctx: Pick<CanvasRenderingContext2D, "measureText">,
  text: string,
  width: number,
): string[] {
  const lines = [""];
  for (const word of text.split(" ")) {
    const line = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(line).width <= width) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

// Monta a imagem do painel num <canvas>: textos escritos com fillText (nunca HTML)
// e os gráficos copiados dos <canvas> do ECharts. Não depende de rede nem de imagens externas.
export function composeImage(
  data: ExportData,
  colors: Palette,
): HTMLCanvasElement {
  const inner = WIDTH - PAD * 2;
  // O primeiro gráfico ocupa a largura toda; os outros ficam em filas de dois (sem esticar demais).
  const GAP = 24;
  const LINE = 24; // altura de cada linha de texto extra
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("O navegador não deixou desenhar a imagem.");
  ctx.font = TEXT_FONT;
  const extra = (data.extraLines ?? []).flatMap((text) =>
    wrap(ctx, text, inner),
  );
  const [first, ...others] = data.charts;
  const rows: ExportData["charts"][] = [];
  for (let i = 0; i < others.length; i += 2) rows.push(others.slice(i, i + 2));
  const colWidth = (inner - GAP) / 2;
  const scaledHeight = (c: HTMLCanvasElement, width: number) =>
    c.width === 0 ? 0 : Math.round((c.height / c.width) * width);
  const firstHeight = first ? scaledHeight(first.canvas, inner) : 0;
  const rowHeights = rows.map((row) =>
    Math.max(0, ...row.map((c) => scaledHeight(c.canvas, colWidth))),
  );
  const statsHeight = 150 + (extra.length > 0 ? 12 + extra.length * LINE : 0);
  const height =
    PAD +
    70 + // título e período
    statsHeight +
    (first ? 44 + firstHeight + 24 : 0) +
    rowHeights.reduce((sum, h) => sum + 44 + h + 24, 0) +
    PAD / 2;

  canvas.width = WIDTH * SCALE; // mudar o tamanho limpa a fonte e o resto do desenho
  canvas.height = height * SCALE;
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = "top";

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, height);

  let y = PAD;
  ctx.fillStyle = colors.primary;
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(data.title, PAD, y);
  ctx.fillStyle = colors.muted;
  ctx.font = `400 16px ${FONT}`;
  ctx.fillText(data.period, PAD, y + 38);
  y += 70;

  // Números: o faturamento grande, os outros ao lado.
  let x = PAD;
  for (const stat of data.stats) {
    ctx.fillStyle = colors.muted;
    ctx.font = `400 15px ${FONT}`;
    ctx.fillText(stat.label, x, y);
    ctx.fillStyle = stat.big ? colors.primary : colors.foreground;
    ctx.font = `600 ${stat.big ? 44 : 28}px ${FONT}`;
    ctx.fillText(stat.value, x, y + 26);
    x += Math.max(ctx.measureText(stat.value).width, 140) + 56;
  }
  ctx.fillStyle = colors.foreground;
  ctx.font = TEXT_FONT;
  extra.forEach((text, i) => {
    ctx.fillText(text, PAD, y + 112 + i * LINE);
  });
  y += statsHeight;

  const drawChart = (
    chart: ExportData["charts"][number],
    x: number,
    width: number,
    chartHeight: number,
  ) => {
    ctx.fillStyle = colors.foreground;
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText(chart.title, x, y, width); // maxWidth: título comprido se ajusta à coluna
    ctx.fillStyle = colors.surface;
    ctx.fillRect(x, y + 44, width, chartHeight);
    ctx.drawImage(
      chart.canvas,
      x,
      y + 44,
      width,
      scaledHeight(chart.canvas, width),
    );
  };
  if (first) {
    drawChart(first, PAD, inner, firstHeight);
    y += 44 + firstHeight + 24;
  }
  rows.forEach((row, r) => {
    row.forEach((chart, i) => {
      drawChart(chart, PAD + i * (colWidth + GAP), colWidth, rowHeights[r]);
    });
    y += 44 + rowHeights[r] + 24;
  });
  return canvas;
}

// Baixa o canvas como PNG. O link usa um blob: do próprio navegador (nada vai para a rede).
export function downloadPng(canvas: HTMLCanvasElement, name: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }, "image/png");
}
