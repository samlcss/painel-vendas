import { el } from "../dom.ts";
import {
  barChart,
  type Chart,
  horizontalBarChart,
  lineChart,
  monthChart,
} from "./graficos.ts";
import { dataTable } from "./tabela.ts";

export interface Expansion {
  title: string;
  kind: "line" | "bar" | "horizontal" | "month";
  categories: string[];
  values: number[];
  goal: number | null;
  format?: (n: number) => string; // o padrão é em reais
  strong?: number | null; // barra em destaque
  caption: string;
  headers: string[];
  rows: string[][];
}

const FACTORY = {
  line: lineChart,
  bar: barChart,
  horizontal: horizontalBarChart,
  month: monthChart,
};

// Janela grande com o gráfico e todos os números dele (a tabela já vem aberta).
// <dialog> nativo: o teclado fica preso dentro dela, Esc fecha e o foco volta ao botão que abriu.
export function openExpanded(data: Expansion): void {
  const dialog = el(
    "dialog",
    "m-auto w-[min(96vw,72rem)] max-h-[92vh] overflow-auto rounded-2xl border border-border bg-surface p-6 text-foreground backdrop:bg-black/50",
  );
  dialog.setAttribute("aria-labelledby", "expanded-title");

  const head = el("div", "flex items-start justify-between gap-4");
  const title = el("h2", "text-xl font-semibold", data.title);
  title.id = "expanded-title";
  const close = el(
    "button",
    "rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium",
    "Fechar",
  );
  close.type = "button";
  head.append(title, close);

  const area = el("div", "mt-4 h-[50vh] min-h-64 w-full");
  area.setAttribute("role", "img");
  area.setAttribute("aria-label", data.title);
  // 30 barras deitadas precisam de mais altura que a tela: a janela rola.
  if (data.kind === "horizontal")
    area.style.height = `max(50vh, ${data.categories.length * 1.75}rem)`;
  const table = dataTable(data.title, data.headers);
  table.box.open = true;
  dialog.append(
    head,
    el("p", "mt-1 text-sm text-muted", data.caption),
    area,
    table.box,
  );
  document.body.append(dialog);

  let chart: Chart | null = null;
  const closeAll = () => {
    chart?.dispose();
    dialog.remove();
  };
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", closeAll);
  dialog.showModal(); // antes de criar o gráfico: ele mede o tamanho da caixa
  chart = FACTORY[data.kind](area);
  chart.setData(
    data.categories,
    data.values,
    data.goal,
    data.format,
    data.strong,
  );
  table.update(data.rows);
  close.focus();
}
