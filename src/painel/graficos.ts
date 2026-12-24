import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { colors } from "../config.ts";
import { el } from "../dom.ts";
import { THEME_EVENT } from "../tema.ts";

// Só o que o painel usa (o ECharts inteiro pesa muito mais).
echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
]);

// Um formatador só: toLocaleString cria outro a cada número, e uma tabela pode ter milhares.
const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
export const money = (n: number) => BRL.format(n);

const dayLabel = (iso: string) => iso.split("-").reverse().join("/"); // aaaa-mm-dd → dd/mm/aaaa
const MAX_ALL_LABELS = 10;
const FADED = 0.5; // barras que não são o destaque: o valor delas está escrito ou na tabela
const axisMoney = (n: number) => n.toLocaleString("pt-BR");

// Valor curto na ponta da barra: "R$ 112 mil". O valor exato fica no balão e na tabela.
function shortValue(n: number, format: (n: number) => string): string {
  if (Math.abs(n) < 1000) return format(n);
  return n.toLocaleString("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
    ...(format === money && { style: "currency", currency: "BRL" }),
  });
}

export interface Chart {
  // goal: linha tracejada da meta (valor igual em todo o eixo); null = sem meta.
  // format: como mostrar o valor (o padrão é em reais).
  // strong: posição da barra em destaque, com as outras mais claras; null = todas iguais.
  setData(
    categories: string[],
    values: number[],
    goal?: number | null,
    format?: (n: number) => string,
    strong?: number | null,
  ): void;
  dispose(): void;
}

// Gráfico da comparação: a série "atual" em destaque e a "anterior" em cinza.
export interface CompareChart {
  setCompare(categories: string[], current: number[], previous: number[]): void;
  dispose(): void;
}

const FONT = '"IBM Plex Sans Variable", system-ui, sans-serif';

// Barras deitadas: a categoria vai para o eixo da esquerda, onde nome comprido cabe inteiro.
const axes = <C, V>(horizontal: boolean, category: C, value: V) =>
  horizontal
    ? { xAxis: value, yAxis: category }
    : { xAxis: category, yAxis: value };

// Tudo que muda com o tema. Roda ao criar o gráfico e de novo quando a pessoa troca paleta ou modo.
function themeOption(
  kind: "line" | "bar",
  compare: boolean,
  horizontal: boolean,
) {
  const line = { type: "solid", color: colors.border };
  const category = {
    axisLine: { lineStyle: line },
    axisTick: { lineStyle: line },
    axisLabel: { color: colors.muted },
  };
  const value = {
    splitLine: { lineStyle: line },
    axisLabel: { color: colors.muted },
  };
  return {
    textStyle: { color: colors.foreground, fontFamily: FONT },
    tooltip: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      textStyle: { color: colors.foreground, fontFamily: FONT },
    },
    ...axes(horizontal, category, value),
    series: [
      kind === "bar"
        ? {
            itemStyle: {
              color: colors.accent,
              borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
            },
            label: { color: colors.foreground, fontFamily: FONT, opacity: 1 }, // o texto não clareia com a barra
          }
        : {
            itemStyle: { color: colors.accent },
            lineStyle: { color: colors.accent, width: 2.5 },
            areaStyle: { color: colors.accent, opacity: 0.12 },
          },
      compare
        ? kind === "bar"
          ? { itemStyle: { color: colors.muted, borderRadius: [4, 4, 0, 0] } }
          : {
              itemStyle: { color: colors.muted },
              lineStyle: { color: colors.muted, width: 2, type: "dashed" },
            }
        : {
            itemStyle: { color: colors.goal },
            lineStyle: { color: colors.goal },
          },
    ],
  };
}

function create(
  container: HTMLElement,
  kind: "line" | "bar",
  categoryName: (category: string) => string,
  compare = false,
  horizontal = false,
): Chart & CompareChart {
  // Pelo menos o dobro de pixels: a imagem exportada (PNG) copia este desenho e sai nítida.
  const chart = echarts.init(container, undefined, {
    devicePixelRatio: Math.max(2, window.devicePixelRatio),
  });
  const resize = new ResizeObserver(() => chart.resize());
  resize.observe(container);
  chart.setOption({
    animation: false,
    // Deitado: à direita fica o espaço para o valor escrito na ponta da maior barra.
    grid: horizontal
      ? { left: 0, right: 76, top: 4, bottom: 4, containLabel: true }
      : { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      confine: true, // no celular o balão não pode sair da tela
      axisPointer: { type: kind === "bar" ? "shadow" : "line" },
    },
    ...axes(
      horizontal,
      {
        type: "category",
        inverse: horizontal, // o maior em cima
        axisLabel:
          kind === "bar"
            ? // Nomes longos de canal quebram em duas linhas (a largura é refeita em setData).
              { width: 90, overflow: horizontal ? "truncate" : "break" }
            : {},
      },
      {
        type: "value",
        show: !horizontal, // o valor já está escrito em cada barra
        axisLabel: { formatter: axisMoney, hideOverlap: true },
      },
    ),
    series: [
      {
        type: kind,
        symbol: "none",
        ...(kind === "bar" && { barMaxWidth: horizontal ? 26 : 56 }),
        ...(horizontal && { label: { show: true, position: "right" } }),
      },
      compare
        ? { type: kind, symbol: "none" }
        : {
            type: "line",
            symbol: "none",
            lineStyle: { type: "dashed", width: 2 },
            silent: true,
            data: [],
          },
    ],
  });
  const restyle = () => chart.setOption(themeOption(kind, compare, horizontal));
  restyle();
  document.addEventListener(THEME_EVENT, restyle);
  // O gráfico é desenhado num canvas: quando a fonte termina de carregar, desenha de novo com ela.
  document.fonts.ready.then(() => !chart.isDisposed() && restyle());
  const categoryAxis = (categories: string[]) => ({
    data: categories.map(categoryName),
    ...(horizontal && {
      axisLabel: {
        interval: 0,
        width: Math.min(200, Math.floor(container.clientWidth * 0.4)),
      },
    }),
    // Mostra o nome de todos os canais se forem poucos; com muitos, o ECharts espaça sozinho.
    ...(kind === "bar" &&
      !horizontal && {
        axisLabel: {
          interval: categories.length <= MAX_ALL_LABELS ? 0 : "auto",
          // Em tela estreita cada nome ganha só a sua fatia do eixo; senão ficam colados.
          width: Math.max(
            40,
            Math.min(
              90,
              Math.floor(
                container.clientWidth / Math.max(categories.length, 1),
              ) - 8,
            ),
          ),
        },
      }),
  });
  return {
    setData(categories, values, goal = null, format = money, strong = null) {
      chart.setOption({
        tooltip: {
          // Elementos com textContent, nunca texto HTML: o nome do canal vem do CSV.
          formatter: (params: unknown) => {
            const [point] = params as { dataIndex: number }[];
            const category = categories[point?.dataIndex];
            if (category === undefined) return "";
            const box = el("div", "");
            box.append(
              el("div", "", categoryName(category)),
              el("div", "font-semibold", format(values[point.dataIndex])),
            );
            if (goal !== null)
              box.append(el("div", "text-sm", `Meta: ${format(goal)}`));
            return box;
          },
        },
        ...axes(horizontal, categoryAxis(categories), {}),
        series: [
          // Linha com um ponto só não aparece: nesse caso, mostra o ponto.
          {
            data: values.map((value, i) =>
              strong === null || i === strong
                ? value
                : { value, itemStyle: { opacity: FADED } },
            ),
            symbol: values.length === 1 ? "circle" : "none",
            ...(horizontal && {
              label: {
                formatter: ({ dataIndex }: { dataIndex: number }) =>
                  shortValue(values[dataIndex], format),
              },
            }),
          },
          { data: goal === null ? [] : categories.map(() => goal) },
        ],
      });
    },
    setCompare(categories, current, previous) {
      chart.setOption({
        tooltip: {
          formatter: (params: unknown) => {
            const [point] = params as { dataIndex: number }[];
            const category = categories[point?.dataIndex];
            if (category === undefined) return "";
            const box = el("div", "");
            box.append(
              el("div", "", categoryName(category)),
              el(
                "div",
                "font-semibold",
                `Atual: ${money(current[point.dataIndex])}`,
              ),
              el("div", "", `Anterior: ${money(previous[point.dataIndex])}`),
            );
            return box;
          },
        },
        xAxis: categoryAxis(categories),
        series: [{ data: current }, { data: previous }],
      });
    },
    dispose() {
      document.removeEventListener(THEME_EVENT, restyle);
      resize.disconnect();
      chart.dispose();
    },
  };
}

export const lineChart = (container: HTMLElement) =>
  create(container, "line", dayLabel);
export const monthLabel = (month: string) =>
  month.split("-").reverse().join("/"); // aaaa-mm → mm/aaaa
export const monthChart = (container: HTMLElement) =>
  create(container, "bar", monthLabel);
export const barChart = (container: HTMLElement) =>
  create(container, "bar", (name) => name);
export const horizontalBarChart = (container: HTMLElement) =>
  create(container, "bar", (name) => name, false, true);

// Comparação: dia 1, dia 2... de cada período (linha) e canais lado a lado (barras).
export const compareLineChart = (container: HTMLElement) =>
  create(container, "line", (day) => `Dia ${day}`, true);
export const compareBarChart = (container: HTMLElement) =>
  create(container, "bar", (name) => name, true);
