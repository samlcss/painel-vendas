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
import { colors, labels } from "../config.ts";
import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { dateRange, isoDay } from "../leitura/periodo.ts";
import type { Mapping } from "../mapeamento/campos.ts";
import { normalizeName } from "../mapeamento/sugerir.ts";
import { type Expansion, openExpanded } from "./ampliar.ts";
import { createCompare } from "./comparar-tela.ts";
import { composeImage, downloadPng } from "./exportar.ts";
import {
  barChart,
  lineChart,
  money,
  monthChart,
  monthLabel,
} from "./graficos.ts";
import { createGoalsForm, renderProgress } from "./metas-tela.ts";
import { loadCancelled, saveCancelled } from "./opcoes.ts";
import { dataTable } from "./tabela.ts";

// Limites só da tela (os totais e as somas nunca são cortados).
const CHANNELS_SHOWN_LARGE = 30; // na janela "Ampliar" cabem mais nomes
const CHANNELS_SHOWN = 10; // mais que isso fica ilegível, principalmente no celular
const MAX_CHANNELS_OK = 50; // acima disso é provável que a coluna Canal esteja errada
const MAX_SEGMENTS = 50;
const SEGMENTS_SHOWN = 10;

let charts: { dispose(): void }[] = [];

// Descarta os gráficos (e seus observadores) e esconde o painel.
export function hideDashboard(): void {
  for (const chart of charts) chart.dispose();
  charts = [];
  byId("dashboard").hidden = true;
}

// Rótulo e valor, nesta ordem (os testes e leitores de tela leem "Pedidos" e depois o número).
function stat(
  title: string,
  valueClass: string,
): { box: HTMLElement; value: HTMLElement } {
  const value = el("p", valueClass);
  const box = el("div", "");
  box.append(el("p", "text-sm text-muted", title), value);
  return { box, value };
}

function chartBox(
  title: string,
  flat: boolean,
  onExpand: () => void,
): {
  box: HTMLElement;
  area: HTMLElement;
  caption: HTMLElement;
} {
  const caption = el("p", "text-sm text-muted");
  const area = el("div", "mt-2 h-72 w-full");
  area.setAttribute("role", "img");
  area.setAttribute("aria-label", title);
  const expand = el(
    "button",
    "no-print shrink-0 rounded-lg border border-border px-2.5 py-1 text-sm font-medium text-primary",
    "Ampliar",
  );
  expand.type = "button";
  expand.setAttribute("aria-label", `Ampliar o gráfico: ${title}`);
  expand.addEventListener("click", onExpand);
  const head = el("div", "flex items-start justify-between gap-3");
  head.append(el("h3", "text-lg font-semibold", title), expand);
  const box = el(
    "div",
    flat
      ? "min-w-0"
      : "min-w-0 rounded-2xl border border-border bg-surface p-5",
  );
  box.append(head, caption, area);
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
  const title = el("h2", "sr-only", "Painel"); // só para leitor de tela: o título visível é a faixa de números
  title.id = "dashboard-title";
  title.tabIndex = -1; // recebe o foco ao abrir o painel

  // --- Quais status contam como cancelado (só se o arquivo tem coluna de status) ---
  const statusBox = el("fieldset", "min-w-0");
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
    el("legend", "mb-1 font-medium", "Quais status contam como cancelado?"),
    el("p", "text-sm text-muted", "Os marcados ficam fora de todas as somas."),
  );
  const checks = statusValues.map((value) => {
    const input = el("input", "size-4 accent-primary");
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
  const checkList = el("div", "mt-2 flex flex-wrap gap-x-5 gap-y-1");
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

  // --- Comparar com outro arquivo (o período anterior) ---
  const compare = createCompare({
    signature,
    mapping,
    cancelled: () => [...cancelled],
  });

  // --- Período (de/até) ---
  const range = dateRange(result.rows, mapping.date ?? 0);
  const dateInput = "ml-2 rounded-lg border border-border bg-surface px-2 py-1";
  const from = el("input", dateInput);
  const to = el("input", dateInput);
  from.type = to.type = "date";
  if (range) {
    from.min = to.min = isoDay(range.from);
    from.max = to.max = isoDay(range.to);
  }
  const fromLabel = el("label", "", "De");
  fromLabel.append(from);
  const toLabel = el("label", "", "até");
  toLabel.append(to);
  const periodBox = el("fieldset", "flex flex-wrap items-center gap-4");
  periodBox.append(
    el("legend", "mb-1 w-full font-medium", "Período"),
    fromLabel,
    toLabel,
  );
  const periodError = el("p", "w-full text-danger");
  periodError.id = "period-error";
  periodError.setAttribute("role", "alert");
  periodError.hidden = true;

  // --- Faixa de números (o faturamento é o destaque da página) ---
  const revenue = stat(
    labels.cards.revenue,
    "mt-1 break-words text-3xl font-semibold tracking-tight text-primary sm:text-4xl",
  );
  const revenuePeriod = el("p", "mt-1 text-sm text-muted");
  revenue.box.append(revenuePeriod);
  const orders = stat(labels.cards.orders, "mt-1 text-2xl font-semibold");
  const ticket = stat(
    labels.cards.averageTicket,
    "mt-1 text-2xl font-semibold",
  );
  const smallStats = el("div", "mt-6 flex flex-wrap gap-x-8 gap-y-4");
  smallStats.append(orders.box, ticket.box);
  const note = el("p", "mt-6 text-sm text-muted");
  const headline = el("div", "min-w-0");
  headline.append(revenue.box, smallStats, note);

  // Dados da janela "Ampliar" de cada gráfico, refeitos a cada render.
  const expansions: Partial<Record<"day" | "channel" | "month", Expansion>> =
    {};
  const expander = (key: "day" | "channel" | "month") => () => {
    const data = expansions[key];
    if (data) openExpanded(data);
  };

  const dayBox = chartBox(labels.charts.byDay, true, expander("day"));
  const channelBox = chartBox(
    labels.charts.byChannel,
    false,
    expander("channel"),
  );
  const monthBox = chartBox(labels.charts.byMonth, false, expander("month"));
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

  const hero = el(
    "div",
    "grid gap-8 rounded-2xl border border-border bg-surface p-6 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]",
  );
  hero.append(headline, dayBox.box);

  // Filtros: uma faixa só, com o fundo suave do tema (sem caixa dentro de caixa).
  const filters = el(
    "div",
    "no-print mt-6 flex flex-wrap gap-x-10 gap-y-4 rounded-2xl bg-tint p-5",
  );
  filters.append(periodBox, statusBox, periodError);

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
    "rounded-2xl border border-border bg-surface p-5",
  );
  const left = el("div", "grid min-w-0 content-start gap-6");
  goalsForm.box.classList.add("no-print"); // campos de digitar não servem no papel
  left.append(progressBox, goalsForm.box);
  const right = el("div", "grid min-w-0 content-start gap-6");
  right.append(channelBox.box, monthBox.box);
  const lower = el("div", "mt-6 grid gap-6 lg:grid-cols-2");
  lower.append(left, right);

  // --- Exportar: imagem (PNG) e PDF (pela impressão do navegador) ---
  const exportBar = el("div", "no-print mt-6 flex flex-wrap gap-3");
  const buttonClass =
    "rounded-xl border border-primary px-3 py-1.5 text-primary";
  const pngButton = el("button", buttonClass, "Baixar imagem (PNG)");
  pngButton.type = "button";
  pngButton.addEventListener("click", () => {
    const extra = compare.exportInfo();
    const canvas = composeImage(
      {
        title: labels.title,
        period: revenuePeriod.textContent ?? "",
        stats: [
          {
            label: labels.cards.revenue,
            value: revenue.value.textContent ?? "",
            big: true,
          },
          {
            label: labels.cards.orders,
            value: orders.value.textContent ?? "",
          },
          {
            label: labels.cards.averageTicket,
            value: ticket.value.textContent ?? "",
          },
        ],
        charts: [
          { title: labels.charts.byDay, area: dayBox.area },
          { title: labels.charts.byChannel, area: channelBox.area },
          { title: labels.charts.byMonth, area: monthBox.area },
        ]
          .flatMap(({ title, area }) => {
            const canvas = area.querySelector("canvas");
            return canvas ? [{ title, canvas }] : [];
          })
          .concat(extra?.charts ?? []),
        extraLines: extra?.lines ?? [],
      },
      colors,
    );
    downloadPng(canvas, "painel-vendas.png");
  });
  const pdfButton = el("button", buttonClass, "Salvar em PDF");
  pdfButton.type = "button";
  pdfButton.title = 'Abre a impressão do navegador: escolha "Salvar como PDF".';
  pdfButton.addEventListener("click", () => window.print());
  exportBar.append(pngButton, pdfButton);

  root.replaceChildren(title, hero, compare.box, filters, lower, exportBar);
  root.hidden = false; // antes de criar os gráficos: eles medem o tamanho da caixa
  const dayChart = lineChart(dayBox.area);
  const channelChart = barChart(channelBox.area);
  const monthlyChart = monthChart(monthBox.area);
  charts = [dayChart, channelChart, monthlyChart, compare];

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
    // Dia 1 da comparação: o "De" do filtro ou, sem ele, a primeira data do arquivo (cancelados contam).
    compare.update(
      sales,
      from.value || (range ? isoDay(range.from) : undefined),
    );
    const sum = totals(sales);
    revenue.value.textContent = money(sum.total);

    orders.value.textContent = sum.orders.toLocaleString("pt-BR");
    ticket.value.textContent = money(sum.averageTicket);

    const totalGoal = goalsForm.goals()[""];
    const days = byDay(sales);
    const dayText = (iso: string) => iso.split("-").reverse().join("/");
    revenuePeriod.textContent =
      days.length === 0
        ? "sem vendas no período"
        : `${dayText(days[0].day)} a ${dayText(days[days.length - 1].day)}`;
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
    const dayRows = days.map((d) => [
      dayText(d.day),
      money(d.total),
      num(d.orders),
    ]);
    const channelRows = channels.map((c) => [
      c.channel,
      money(c.total),
      num(c.orders),
      `${(c.share * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`,
    ]);
    const monthRows = months.map((m) => [monthLabel(m.month), money(m.total)]);
    dayTable.update(dayRows);
    channelTable.update(channelRows);
    monthTable.update(monthRows);

    // "Ampliar": o gráfico maior mostra até 30 canais (o pequeno mostra 10).
    const bigChannels = limitChannels(channels, CHANNELS_SHOWN_LARGE);
    expansions.day = {
      title: labels.charts.byDay,
      kind: "line",
      categories: days.map((d) => d.day),
      values: days.map((d) => d.total),
      goal: totalGoal?.daily ?? null,
      caption: dayBox.caption.textContent ?? "",
      headers: ["Dia", "Faturamento", "Pedidos"],
      rows: dayRows,
    };
    expansions.channel = {
      title: labels.charts.byChannel,
      kind: "bar",
      categories: bigChannels.items.map((c) => c.channel),
      values: bigChannels.items.map((c) => c.total),
      goal: null,
      caption:
        bigChannels.hidden === 0
          ? ""
          : `Mostrando os ${CHANNELS_SHOWN_LARGE} maiores de ${channels.length.toLocaleString("pt-BR")} canais; o resto está em Outros.`,
      headers: ["Canal", "Faturamento", "Pedidos", "Fatia"],
      rows: channelRows,
    };
    expansions.month = {
      title: labels.charts.byMonth,
      kind: "month",
      categories: months.map((m) => m.month),
      values: months.map((m) => m.total),
      goal: totalGoal?.monthly ?? null,
      caption: monthBox.caption.textContent ?? "",
      headers: ["Mês", "Faturamento"],
      rows: monthRows,
    };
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
