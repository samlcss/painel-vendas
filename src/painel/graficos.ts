import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { colors } from "../config.ts";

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
          ? // Mostra o nome de todos os canais; os longos quebram em duas linhas.
            { color: colors.muted, interval: 0, width: 90, overflow: "break" }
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
          formatter: (params: unknown) => {
            const [point] = params as { dataIndex: number }[];
            return `${categoryName(categories[point.dataIndex])}\n${money(values[point.dataIndex])}`;
          },
        },
        xAxis: { data: categories.map(categoryName) },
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
