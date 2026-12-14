import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { colors } from "../config.ts";
import { el } from "../dom.ts";

// Só o que o painel usa (o ECharts inteiro pesa muito mais).
echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export const money = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dayLabel = (iso: string) => iso.split("-").reverse().join("/"); // aaaa-mm-dd → dd/mm/aaaa
const MAX_ALL_LABELS = 10;
const axisMoney = (n: number) => n.toLocaleString("pt-BR");

export interface Chart {
  // goal: linha tracejada da meta (valor igual em todo o eixo); null = sem meta.
  setData(categories: string[], values: number[], goal?: number | null): void;
  dispose(): void;
}

function create(
  container: HTMLElement,
  kind: "line" | "bar",
  categoryName: (category: string) => string,
): Chart {
  const chart = echarts.init(container);
  const resize = new ResizeObserver(() => chart.resize());
  resize.observe(container);
  chart.setOption({
    animation: false,
    textStyle: { color: colors.foreground },
    grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: kind === "bar" ? "shadow" : "line" },
    },
    xAxis: {
      type: "category",
      axisLabel:
        kind === "bar"
          ? // Nomes longos de canal quebram em duas linhas (a largura é refeita em setData).
            { color: colors.muted, width: 90, overflow: "break" }
          : { color: colors.muted },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: colors.muted, formatter: axisMoney },
    },
    series: [
      { type: kind, color: colors.primary, symbol: "none" },
      {
        type: "line",
        color: colors.foreground,
        symbol: "none",
        lineStyle: { type: "dashed", width: 2 },
        silent: true,
        data: [],
      },
    ],
  });
  return {
    setData(categories, values, goal = null) {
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
              el("div", "font-semibold", money(values[point.dataIndex])),
            );
            if (goal !== null)
              box.append(el("div", "text-sm", `Meta: ${money(goal)}`));
            return box;
          },
        },
        xAxis: {
          data: categories.map(categoryName),
          // Mostra o nome de todos os canais se forem poucos; com muitos, o ECharts espaça sozinho.
          ...(kind === "bar" && {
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
        },
        series: [
          { data: values },
          { data: goal === null ? [] : categories.map(() => goal) },
        ],
      });
    },
    dispose() {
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
