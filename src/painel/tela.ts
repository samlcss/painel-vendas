import { byMonth, segmentsOf, topSegments } from "../calculos/metas.ts";
import {
  byChannel,
  byDay,
  distinctValues,
  filterByPeriod,
  limitChannels,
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
import { normalizeName } from "../mapeamento/sugerir.ts";
import {
  barChart,
  type Chart,
  lineChart,
  money,
  monthChart,
  monthLabel,
} from "./graficos.ts";
import { createGoalsForm, renderProgress } from "./metas-tela.ts";
import { loadCancelled, saveCancelled } from "./opcoes.ts";
import { dataTable } from "./tabela.ts";

// Limites só da tela (os totais e as somas nunca são cortados).
const CHANNELS_SHOWN = 10; // mais que isso fica ilegível, principalmente no celular
const MAX_CHANNELS_OK = 50; // acima disso é provável que a coluna Canal esteja errada
const MAX_SEGMENTS = 50;
const SEGMENTS_SHOWN = 10;

let charts: Chart[] = [];

// Descarta os gráficos (e seus observadores) e esconde o painel.
export function hideDashboard(): void {
  for (const chart of charts) chart.dispose();
  charts = [];
  byId("dashboard").hidden = true;
}

const isoDay = (br: string) =>
  parseDateBR(br)?.toISOString().slice(0, 10) ?? "";

function card(title: string): { box: HTMLElement; value: HTMLElement } {
  const value = el("p", "mt-1 text-2xl font-semibold text-primary");
  const box = el("div", "rounded-lg border border-muted/30 bg-surface p-4");
  box.append(el("p", "text-sm text-muted", title), value);
  return { box, value };
}

function chartBox(title: string): {
  box: HTMLElement;
  area: HTMLElement;
  caption: HTMLElement;
} {
  const caption = el("p", "text-sm text-muted");
  const area = el("div", "mt-2 h-72 w-full");
  area.setAttribute("role", "img");
  area.setAttribute("aria-label", title);
  const box = el("div", "rounded-lg border border-muted/30 bg-surface p-4");
  box.append(el("h3", "font-semibold", title), caption, area);
  return { box, area, caption };
}

// Cartões e gráficos (CLAUDE.md, seção 4.3). Os números vêm de src/calculos/ (funções puras).
export function showDashboard(
  result: ReadResult,
  mapping: Mapping,
  signature: string,
): void {
  hideDashboard();

  const root = byId("dashboard");
  const title = el("h2", "text-lg font-semibold text-primary", "Painel");
  title.id = "dashboard-title";
  title.tabIndex = -1; // recebe o foco ao abrir o painel

  // --- Quais status contam como cancelado (só se o arquivo tem coluna de status) ---
  const statusBox = el(
    "fieldset",
    "mt-4 rounded-lg border border-muted/30 p-3",
  );
  // "cancelado" e "Cancelado" são o mesmo status para o cálculo: um checkbox só, pelo nome normalizado.
  const allValues =
    mapping.status === null ? [] : distinctValues(result.rows, mapping.status);
  const statusValues = allValues.filter(
    (value, i) =>
      normalizeName(value) !== "" &&
      allValues.findIndex((v) => normalizeName(v) === normalizeName(value)) ===
        i,
  );
  const cancelled = new Set(
    (loadCancelled(signature) ?? matchingValues(statusValues, "cancelled")).map(
      normalizeName,
    ),
  );
  statusBox.append(
    el("legend", "px-1 font-medium", "Quais status contam como cancelado?"),
    el("p", "text-sm text-muted", "Os marcados ficam fora de todas as somas."),
  );
  const checks = statusValues.map((value) => {
    const input = el("input", "size-4");
    input.type = "checkbox";
    input.checked = cancelled.has(normalizeName(value));
    const label = el("label", "flex items-center gap-2");
    label.append(input, el("span", "", value)); // texto do CSV: textContent
    input.addEventListener("change", () => {
      if (input.checked) cancelled.add(normalizeName(value));
      else cancelled.delete(normalizeName(value));
      saveCancelled(signature, [...cancelled]);
      prepared = prepare();
      render();
    });
    return label;
  });
  const checkList = el("div", "mt-2 flex flex-wrap gap-x-6 gap-y-1");
  checkList.append(...checks);
  statusBox.append(checkList);
  statusBox.hidden = statusValues.length === 0;

  // Ler as 100 mil linhas só quando muda a escolha de cancelados, não a cada mudança de data.
  let prepared = prepare();
  function prepare() {
    return prepareSales(result.rows, mapping, {
      cancelledStatuses: [...cancelled],
      rentalTypes: [],
    });
  }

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
  const periodBox = el("fieldset", "mt-4 flex flex-wrap items-center gap-4");
  periodBox.append(
    el("legend", "mb-1 font-medium", "Período"),
    fromLabel,
    toLabel,
  );
  const periodError = el("p", "mt-2 text-danger");
  periodError.id = "period-error";
  periodError.setAttribute("role", "alert");
  periodError.hidden = true;

  // --- Cartões e gráficos ---
  const revenue = card(labels.cards.revenue);
  const orders = card(labels.cards.orders);
  const ticket = card(labels.cards.averageTicket);
  const cards = el("div", "mt-4 grid gap-4 sm:grid-cols-3");
  cards.append(revenue.box, orders.box, ticket.box);
  const note = el("p", "mt-3 text-sm text-muted");

  const dayBox = chartBox(labels.charts.byDay);
  const channelBox = chartBox(labels.charts.byChannel);
  const monthBox = chartBox(labels.charts.byMonth);
  const dayTable = dataTable(labels.charts.byDay, [
    "Dia",
    "Faturamento",
    "Pedidos",
  ]);
  const channelTable = dataTable(labels.charts.byChannel, [
    "Canal",
    "Faturamento",
    "Pedidos",
    "Fatia",
  ]);
  const monthTable = dataTable(labels.charts.byMonth, ["Mês", "Faturamento"]);
  dayBox.box.append(dayTable.box);
  channelBox.box.append(channelTable.box);
  monthBox.box.append(monthTable.box);
  const chartsRow = el("div", "mt-4 grid gap-4 lg:grid-cols-2");
  chartsRow.append(dayBox.box, channelBox.box, monthBox.box);

  // --- Metas (digitadas; ficam no navegador) e meta x realizado ---
  const allSegments = segmentsOf(prepared.sales);
  // Segmentos demais quase sempre querem dizer coluna errada: mostra só os maiores e avisa.
  const tooMany = allSegments.length > MAX_SEGMENTS;
  const segments = tooMany
    ? topSegments(prepared.sales, SEGMENTS_SHOWN)
    : allSegments;
  const goalsForm = createGoalsForm(
    signature,
    segments,
    () => render(),
    tooMany
      ? `O arquivo tem ${allSegments.length.toLocaleString("pt-BR")} segmentos diferentes. Mostro só os ${SEGMENTS_SHOWN} de maior venda. Confira se a coluna Segmento está certa (use "Refazer o mapeamento").`
      : undefined,
  );
  const progressBox = el(
    "div",
    "mt-4 rounded-lg border border-muted/30 bg-surface p-4",
  );
  root.replaceChildren(
    title,
    statusBox,
    periodBox,
    periodError,
    cards,
    note,
    goalsForm.box,
    progressBox,
    chartsRow,
  );
  root.hidden = false; // antes de criar os gráficos: eles medem o tamanho da caixa
  const dayChart = lineChart(dayBox.area);
  const channelChart = barChart(channelBox.area);
  const monthlyChart = monthChart(monthBox.area);
  charts = [dayChart, channelChart, monthlyChart];

  function describe(title: string, parts: string[]): string {
    return [title, ...parts].join(". ");
  }

  function render(): void {
    const invalid =
      from.value !== "" && to.value !== "" && from.value > to.value;
    periodError.hidden = !invalid;
    periodError.textContent = invalid
      ? "A data inicial é depois da data final."
      : "";
    for (const input of [from, to]) {
      input.setAttribute("aria-invalid", String(invalid));
      if (invalid) input.setAttribute("aria-describedby", periodError.id);
      else input.removeAttribute("aria-describedby");
    }
    if (invalid) return;
    const sales = filterByPeriod(prepared.sales, from.value, to.value);
    const sum = totals(sales);
    revenue.value.textContent = money(sum.total);
    orders.value.textContent = sum.orders.toLocaleString("pt-BR");
    ticket.value.textContent = money(sum.averageTicket);

    const totalGoal = goalsForm.goals()[""];
    const days = byDay(sales);
    dayChart.setData(
      days.map((d) => d.day),
      days.map((d) => d.total),
      totalGoal?.daily ?? null,
    );
    const months = byMonth(sales);
    monthlyChart.setData(
      months.map((m) => m.month),
      months.map((m) => m.total),
      totalGoal?.monthly ?? null,
    );
    dayBox.caption.textContent = totalGoal?.daily
      ? `Linha tracejada: meta diária de ${money(totalGoal.daily)}.`
      : "";
    monthBox.caption.textContent = totalGoal?.monthly
      ? `Linha tracejada: meta mensal de ${money(totalGoal.monthly)}.`
      : "";
    renderProgress(progressBox, sales, goalsForm.goals(), segments);
    monthBox.area.setAttribute(
      "aria-label",
      describe(
        labels.charts.byMonth,
        months.length === 0
          ? ["sem vendas no período"]
          : [`${months.length} ${months.length === 1 ? "mês" : "meses"}`],
      ),
    );
    const channels = byChannel(sales);
    const shown = limitChannels(channels, CHANNELS_SHOWN);
    channelChart.setData(
      shown.items.map((c) => c.channel),
      shown.items.map((c) => c.total),
    );
    channelBox.caption.textContent =
      shown.hidden === 0
        ? ""
        : `Mostrando os ${CHANNELS_SHOWN} maiores de ${channels.length.toLocaleString("pt-BR")} canais; o resto está em Outros.${
            channels.length > MAX_CHANNELS_OK
              ? ' Confira se a coluna Canal está certa (use "Refazer o mapeamento").'
              : ""
          }`;
    // Texto para leitor de tela; os números completos estão nas tabelas abaixo de cada gráfico.
    const num = (n: number) => n.toLocaleString("pt-BR");
    dayTable.update(
      days.map((d) => [
        d.day.split("-").reverse().join("/"),
        money(d.total),
        num(d.orders),
      ]),
    );
    channelTable.update(
      channels.map((c) => [
        c.channel,
        money(c.total),
        num(c.orders),
        `${(c.share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`,
      ]),
    );
    monthTable.update(months.map((m) => [monthLabel(m.month), money(m.total)]));
    const bestDay = days.reduce((a, b) => (b.total > a.total ? b : a), days[0]);
    dayBox.area.setAttribute(
      "aria-label",
      describe(
        labels.charts.byDay,
        days.length === 0
          ? ["sem vendas no período"]
          : [
              `${days.length} dias`,
              `maior dia ${bestDay.day.split("-").reverse().join("/")}, ${money(bestDay.total)}`,
            ],
      ),
    );
    channelBox.area.setAttribute(
      "aria-label",
      describe(
        labels.charts.byChannel,
        channels.length === 0
          ? ["sem vendas no período"]
          : [
              `${channels.length} canais${shown.hidden > 0 ? ` (gráfico mostra os ${CHANNELS_SHOWN} maiores)` : ""}`,
              `maior canal ${channels[0].channel}, ${money(channels[0].total)}`,
            ],
      ),
    );

    const parts = [`${sales.length.toLocaleString("pt-BR")} linhas nas somas`];
    if (prepared.cancelled.lines > 0)
      parts.push(
        `${prepared.cancelled.lines.toLocaleString("pt-BR")} canceladas fora, no arquivo todo (${money(prepared.cancelled.value)})`,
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
