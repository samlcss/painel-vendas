import {
  byChannel,
  byDay,
  distinctValues,
  filterByPeriod,
  matchingValues,
  prepareSales,
  totals,
} from "../calculos/vendas.ts";
import { labels } from "../config.ts";
import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { dateRange } from "../leitura/periodo.ts";
import { parseDateBR } from "../leitura/valores.ts";
import type { Mapping } from "../mapeamento/campos.ts";
import { barChart, type Chart, lineChart, money } from "./graficos.ts";
import { loadCancelled, saveCancelled } from "./opcoes.ts";

let charts: Chart[] = [];

const isoDay = (br: string) =>
  parseDateBR(br)?.toISOString().slice(0, 10) ?? "";

function card(title: string): { box: HTMLElement; value: HTMLElement } {
  const value = el("p", "mt-1 text-2xl font-semibold text-primary");
  const box = el("div", "rounded-lg border border-muted/30 bg-surface p-4");
  box.append(el("p", "text-sm text-muted", title), value);
  return { box, value };
}

function chartBox(title: string): { box: HTMLElement; area: HTMLElement } {
  const area = el("div", "mt-2 h-72 w-full");
  area.setAttribute("role", "img");
  area.setAttribute("aria-label", title);
  const box = el("div", "rounded-lg border border-muted/30 bg-surface p-4");
  box.append(el("h3", "font-semibold", title), area);
  return { box, area };
}

// Cartões e gráficos (CLAUDE.md, seção 4.3). Os números vêm de src/calculos/ (funções puras).
export function showDashboard(
  result: ReadResult,
  mapping: Mapping,
  signature: string,
): void {
  for (const chart of charts) chart.dispose();
  charts = [];

  const root = byId("dashboard");
  const title = el("h2", "text-lg font-semibold text-primary", "Painel");
  title.id = "dashboard-title";
  title.tabIndex = -1; // recebe o foco ao abrir o painel

  // --- Quais status contam como cancelado (só se o arquivo tem coluna de status) ---
  const statusBox = el(
    "fieldset",
    "mt-4 rounded-lg border border-muted/30 p-3",
  );
  const statusValues =
    mapping.status === null ? [] : distinctValues(result.rows, mapping.status);
  const cancelled = new Set(
    loadCancelled(signature) ?? matchingValues(statusValues, "cancelled"),
  );
  statusBox.append(
    el("legend", "px-1 font-medium", "Quais status contam como cancelado?"),
    el("p", "text-sm text-muted", "Os marcados ficam fora de todas as somas."),
  );
  const checks = statusValues.map((value) => {
    const input = el("input", "size-4");
    input.type = "checkbox";
    input.checked = cancelled.has(value);
    const label = el("label", "flex items-center gap-2");
    label.append(input, el("span", "", value)); // texto do CSV: textContent
    input.addEventListener("change", () => {
      if (input.checked) cancelled.add(value);
      else cancelled.delete(value);
      saveCancelled(signature, [...cancelled]);
      render();
    });
    return label;
  });
  const checkList = el("div", "mt-2 flex flex-wrap gap-x-6 gap-y-1");
  checkList.append(...checks);
  statusBox.append(checkList);
  statusBox.hidden = statusValues.length === 0;

  // --- Período (de/até) ---
  const range = dateRange(result.rows, mapping.date ?? 0);
  const from = el("input", "ml-2 rounded border border-muted bg-surface p-1");
  const to = el("input", "ml-2 rounded border border-muted bg-surface p-1");
  from.type = to.type = "date";
  if (range) {
    from.min = to.min = isoDay(range.from);
    from.max = to.max = isoDay(range.to);
  }
  const fromLabel = el("label", "", "De");
  fromLabel.append(from);
  const toLabel = el("label", "", "até");
  toLabel.append(to);
  const periodBox = el("div", "mt-4 flex flex-wrap items-center gap-4");
  periodBox.append(fromLabel, toLabel);
  const periodError = el("p", "mt-2 text-danger");
  periodError.setAttribute("role", "alert");

  // --- Cartões e gráficos ---
  const revenue = card(labels.cards.revenue);
  const orders = card(labels.cards.orders);
  const ticket = card(labels.cards.averageTicket);
  const cards = el("div", "mt-4 grid gap-4 sm:grid-cols-3");
  cards.append(revenue.box, orders.box, ticket.box);
  const note = el("p", "mt-3 text-sm text-muted");

  const dayBox = chartBox(labels.charts.byDay);
  const channelBox = chartBox(labels.charts.byChannel);
  const chartsRow = el("div", "mt-4 grid gap-4 lg:grid-cols-2");
  chartsRow.append(dayBox.box, channelBox.box);

  root.replaceChildren(
    title,
    statusBox,
    periodBox,
    periodError,
    cards,
    note,
    chartsRow,
  );
  root.hidden = false; // antes de criar os gráficos: eles medem o tamanho da caixa
  const dayChart = lineChart(dayBox.area);
  const channelChart = barChart(channelBox.area);
  charts = [dayChart, channelChart];

  function render(): void {
    if (from.value !== "" && to.value !== "" && from.value > to.value) {
      periodError.textContent = "A data inicial é depois da data final.";
      return;
    }
    periodError.textContent = "";
    const prepared = prepareSales(result.rows, mapping, {
      cancelledStatuses: [...cancelled],
      rentalTypes: [],
    });
    const sales = filterByPeriod(prepared.sales, from.value, to.value);
    const sum = totals(sales);
    revenue.value.textContent = money(sum.total);
    orders.value.textContent = sum.orders.toLocaleString("pt-BR");
    ticket.value.textContent = money(sum.averageTicket);

    const days = byDay(sales);
    dayChart.setData(
      days.map((d) => d.day),
      days.map((d) => d.total),
    );
    const channels = byChannel(sales);
    channelChart.setData(
      channels.map((c) => c.channel),
      channels.map((c) => c.total),
    );

    const parts = [`${sales.length.toLocaleString("pt-BR")} linhas nas somas`];
    if (prepared.cancelled.lines > 0)
      parts.push(
        `${prepared.cancelled.lines.toLocaleString("pt-BR")} canceladas fora (${money(prepared.cancelled.value)})`,
      );
    if (prepared.invalidLines > 0)
      parts.push(
        `${prepared.invalidLines.toLocaleString("pt-BR")} sem data ou valor legível`,
      );
    note.textContent = `${parts.join(" · ")}.`;
  }

  from.addEventListener("change", render);
  to.addEventListener("change", render);
  render();
  title.focus();
}
