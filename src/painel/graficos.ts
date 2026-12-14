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
  setData(categories: string[], values: number[]): void;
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
          ? // Nomes longos de canal quebram em duas linhas.
            { color: colors.muted, width: 90, overflow: "break" }
          : { color: colors.muted },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: colors.muted, formatter: axisMoney },
    },
    series: [{ type: kind, color: colors.primary, symbol: "none" }],
  });
  return {
    setData(categories, values) {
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
            return box;
          },
        },
        xAxis: {
          data: categories.map(categoryName),
          // Mostra o nome de todos os canais se forem poucos; com muitos, o ECharts espaça sozinho.
          ...(kind === "bar" && {
            axisLabel: {
              interval: categories.length <= MAX_ALL_LABELS ? 0 : "auto",
            },
          }),
        },
        series: [{ data: values }],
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
export const barChart = (container: HTMLElement) =>
  create(container, "bar", (name) => name);
