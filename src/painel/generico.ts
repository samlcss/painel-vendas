import {
  BLANK,
  type Group,
  groupRows,
  limitGroups,
  measure,
  partialLastMonth,
  rowsInPeriod,
} from "../calculos/generico.ts";
import { colors, labels } from "../config.ts";
import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { normalizeName } from "../mapeamento/sugerir.ts";
import type { Table } from "../perfil/meses.ts";
import { type Column, prettyName } from "../perfil/perfil.ts";
import type { ChartSpec, DashboardPlan, Metric } from "../plano/plano.ts";
import { icon } from "../tema.ts";
import { type Expansion, openExpanded } from "./ampliar.ts";
import { composeImage, downloadPng } from "./exportar.ts";
import { barChart, horizontalBarChart, lineChart, money } from "./graficos.ts";
import { chartBox, hideDashboard, keepCharts, stat } from "./pecas.ts";
import { dataTable } from "./tabela.ts";

const SHOWN = 10;
const SHOWN_LARGE = 30; // na janela "Ampliar" cabem mais nomes
const HIGHLIGHTS = 3;

const COUNT = new Intl.NumberFormat("pt-BR");
const DECIMAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const count = (n: number) => COUNT.format(n);
const dayText = (iso: string) => iso.split("-").reverse().join("/");
// "2026-06" → "junho de 2026"
const monthText = (iso: string) =>
  new Date(`${iso.slice(0, 7)}-01`).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
// "Preço unitário" no meio da frase vira "preço unitário"; siglas (UF) ficam.
const inSentence = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name;

function metricLabel(metric: Metric, columns: Column[]): string {
  if (metric.column === null) return "Quantidade de linhas";
  const { name } = columns[metric.column];
  if (metric.kind === "avg")
    return /^média/i.test(name) ? name : `Média de ${inSentence(name)}`;
  if (/^(valor|quantidade)$/i.test(name)) return `${name} total`;
  if (/^valor\s/i.test(name)) return name; // "Valor cobrado" já se entende
  return /\btotal\b/i.test(name) ? name : `Total de ${inSentence(name)}`;
}

function formatter(metric: Metric, columns: Column[]): (n: number) => string {
  const column = metric.column === null ? null : columns[metric.column];
  if (column?.money) return money;
  const suffix = column?.percent ? "%" : "";
  return (n) => `${DECIMAL.format(n)}${suffix}`;
}

function chartTitle(spec: ChartSpec, columns: Column[]): string {
  const metric = metricLabel(spec.metric, columns);
  const by = inSentence(byName(spec, columns));
  if (columns[spec.by].yesNo)
    return `${metric}: ${by.replace(/[\s?]+$/, "")} ou não`;
  return `${metric} por ${by}`;
}

const byName = (spec: ChartSpec, columns: Column[]) =>
  spec.kind === "bar"
    ? columns[spec.by].name
    : spec.step === "month"
      ? "Mês"
      : "Dia";

// Vender mais é "melhor"; gastar mais, não. Só diz "melhor" quando a planilha é claramente de vendas.
function moreIsBetter(metric: Metric, columns: Column[]): boolean {
  const some = (words: RegExp) =>
    columns.some(({ name }) => words.test(normalizeName(name)));
  return (
    metric.kind === "sum" &&
    metric.column !== null &&
    columns[metric.column].money &&
    some(/venda|vendedor|receita|faturamento/) &&
    !some(
      /despesa|gasto|custo|compra|fornecedor|devol|cancel|multa|imposto|prejuizo/,
    )
  );
}

// Filas de três gráficos sem deixar buraco: a sobra vira filas de dois (7 = 3 + 2 + 2).
function chartSpan(i: number, total: number): string {
  if (total === 1) return "md:col-span-2 lg:col-span-6";
  const pairs = total % 3 === 0 ? 0 : total % 3 === 2 ? 2 : Math.min(4, total);
  const wide = i >= total - pairs ? "lg:col-span-3" : "lg:col-span-2";
  const lastAlone = i === total - 1 && total % 2 === 1;
  return lastAlone ? `md:max-lg:col-span-2 ${wide}` : wide;
}

// Painel de qualquer planilha: desenha o plano, sem saber quem o decidiu.
export function showGeneric(
  result: ReadResult,
  columns: Column[],
  plan: DashboardPlan,
  warning: string, // o que ficou fora das contas ("" se nada)
  focus: boolean, // ao abrir o arquivo; numa mudança em "Ajustar" o foco fica onde está
  original?: Table, // a planilha como veio, se os meses estavam em colunas
  filter = "", // que parte da planilha está no painel ("" se inteira)
): void {
  hideDashboard();
  const { rows } = result;
  const root = byId("dashboard");
  const title = el("h2", "sr-only", "Painel");
  title.id = "dashboard-title";
  title.tabIndex = -1;

  // --- Números principais e destaques em frases ---
  // Com os meses abertos em linhas, contar linhas daria 12 vezes o que a pessoa vê na planilha.
  const metrics = original
    ? plan.cards.filter(({ kind }) => kind !== "count")
    : plan.cards;
  const cards = metrics.map((metric, i) => {
    const label = metricLabel(metric, columns);
    const { box, value } = stat(
      label,
      i === 0
        ? "mt-1 break-words text-3xl font-semibold tracking-tight"
        : "mt-1 break-words text-2xl font-semibold",
    );
    // O número principal em destaque; os outros dividem o resto da fila.
    box.className =
      i === 0
        ? "min-w-0 grow-[2] basis-72 rounded-2xl bg-primary p-5 text-surface [print-color-adjust:exact]"
        : "flex min-w-0 grow basis-36 flex-col justify-between rounded-2xl border border-border bg-surface p-5";
    if (i === 0)
      box.children[0].classList.replace("text-muted", "text-surface");
    return { metric, label, box, value, format: formatter(metric, columns) };
  });
  const numbers = el("div", "flex flex-wrap gap-4 print:flex-nowrap");
  numbers.append(...cards.map((card) => card.box));
  const periodText = el("p", "text-sm text-muted");
  const note = el("p", "mt-3 text-sm text-muted");
  let sentences: string[] = []; // os destaques em frases, para a imagem exportada

  // --- Período: só quando o gráfico principal é por data ---
  const line = plan.charts.find((spec) => spec.kind === "line");
  const days = line && columns[line.by].days;
  const sortedDays = (days ?? []).filter(Boolean).sort();
  const dateInput = "ml-2 rounded-lg border border-border bg-surface px-2 py-1";
  const from = el("input", dateInput);
  const to = el("input", dateInput);
  from.type = to.type = "date";
  from.min = to.min = sortedDays[0] ?? "";
  from.max = to.max = sortedDays[sortedDays.length - 1] ?? "";
  const fromLabel = el("label", "", "De");
  fromLabel.append(from);
  const toLabel = el("label", "", "até");
  toLabel.append(to);
  const periodError = el("p", "w-full text-danger");
  periodError.id = "period-error";
  periodError.setAttribute("role", "alert");
  periodError.hidden = true;
  const period = el(
    "fieldset",
    "no-print flex flex-wrap items-center gap-x-3 gap-y-2 text-sm",
  );
  period.append(
    el("legend", "sr-only", "Período"),
    fromLabel,
    toLabel,
    periodError,
  );
  const periodRow = el(
    "div",
    "mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2",
  );
  periodRow.append(periodText, period);
  periodRow.hidden = !days;

  // --- Gráficos: o do tempo em cima, ao lado dos destaques; os outros embaixo ---
  const main = plan.charts.find(
    (spec) => spec.kind === "line" || columns[spec.by].ordered,
  );
  const charts = plan.charts.map((spec) => {
    const name = chartTitle(spec, columns);
    const expansion: { data: Expansion | null } = { data: null };
    const parts = chartBox(name, false, () => {
      if (expansion.data) openExpanded(expansion.data);
    });
    const label = metricLabel(spec.metric, columns);
    const headers = [
      byName(spec, columns),
      label,
      ...(spec.metric.kind === "count" || original ? [] : ["Linhas"]),
    ];
    const table = dataTable(name, headers);
    parts.box.append(table.box);
    parts.box.classList.add("flex", "flex-col");
    table.box.classList.add("mt-auto", "pt-3");
    if (spec !== main) parts.area.classList.replace("h-72", "h-64");
    return {
      spec,
      name,
      label,
      headers,
      table,
      expansion,
      ...parts,
      format: formatter(spec.metric, columns),
    };
  });
  const highlights = el(
    "ul",
    main
      ? "grid flex-1 content-around gap-4 sm:max-lg:grid-cols-3"
      : "grid gap-4 sm:grid-cols-3",
  );
  highlights.setAttribute("aria-label", "Destaques");
  const highlightsBox = el(
    "div",
    "flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-surface p-5",
  );
  highlightsBox.append(
    el("h3", "text-lg font-semibold", "Destaques"),
    highlights,
  );
  const mainBox = charts.find((chart) => chart.spec === main)?.box;
  const top = el("div", "mt-4 grid gap-4 lg:grid-cols-3");
  if (mainBox) top.append(mainBox);
  top.append(highlightsBox);
  const others = charts.filter((chart) => chart.spec !== main);
  others.forEach(({ box }, i) => {
    box.classList.add(...chartSpan(i, others.length).split(" "));
  });
  const grid = el(
    "div",
    "mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-6 max-md:print:grid-cols-2",
  );
  grid.append(...others.map((chart) => chart.box));

  // --- Tabela com todas as colunas: nada da planilha fica escondido ---
  const all = dataTable(
    "Planilha completa",
    original?.header.map(prettyName) ?? columns.map((column) => column.name),
    "Ver a planilha completa",
  );
  const allBox = el(
    "div",
    "no-print mt-4 rounded-2xl border border-border bg-surface px-5 pb-5 pt-2",
  );
  allBox.append(all.box);

  // --- Exportar ---
  const exportBar = el("div", "no-print mt-6 flex flex-wrap gap-3");
  const buttonClass =
    "rounded-xl border border-primary px-3 py-1.5 text-primary";
  const png = el("button", buttonClass, "Baixar imagem (PNG)");
  png.type = "button";
  png.addEventListener("click", () => {
    const image = composeImage(
      {
        title: labels.title,
        period: periodText.textContent || result.fileName,
        stats: cards.map(({ label, value }, i) => ({
          label,
          value: value.textContent ?? "",
          big: i === 0,
        })),
        charts: charts.flatMap(({ name, area }) => {
          const canvas = area.querySelector("canvas");
          return canvas ? [{ title: name, canvas }] : [];
        }),
        extraLines: filter === "" ? sentences : [filter, ...sentences],
      },
      colors,
    );
    downloadPng(image, "painel.png");
  });
  const pdf = el("button", buttonClass, "Salvar em PDF");
  pdf.type = "button";
  pdf.title = 'Abre a impressão do navegador: escolha "Salvar como PDF".';
  pdf.addEventListener("click", () => window.print());
  exportBar.append(png, pdf);

  root.replaceChildren(
    title,
    periodRow,
    numbers,
    note,
    top,
    grid,
    allBox,
    exportBar,
  );
  root.hidden = false; // antes de criar os gráficos: eles medem o tamanho da caixa
  const drawn = charts.map((chart) => {
    // Meses e anos ficam em pé, da esquerda para a direita; nomes ficam deitados, para caber.
    const kind: Expansion["kind"] =
      chart.spec.kind === "line"
        ? "line"
        : columns[chart.spec.by].ordered
          ? "bar"
          : "horizontal";
    const create = {
      line: lineChart,
      bar: barChart,
      horizontal: horizontalBarChart,
    }[kind];
    return { ...chart, kind, chart: create(chart.area) };
  });
  keepCharts(drawn.map((item) => item.chart));

  // Em frase (imagem e leitor de tela): "Cidade com maior total: Recife (R$ 10,00)".
  // No quadro: "Cidade com maior total", "Recife", "R$ 10,00 · 40% do total".
  function highlight(
    spec: ChartSpec,
    label: string,
    groups: Group[],
    format: (n: number) => string,
  ): { best: Group; sentence: string; item: HTMLElement } | null {
    const named = groups.filter((group) => group.label !== BLANK);
    if (named.length < 2) return null;
    const best = named.reduce((a, b) => (b.value > a.value ? b : a));
    if (named.every((group) => group.value === best.value)) return null;
    const heading =
      spec.kind === "line" && moreIsBetter(spec.metric, columns)
        ? `Melhor ${inSentence(byName(spec, columns))}`
        : columns[spec.by].yesNo
          ? `Maior ${inSentence(label)}` // o nome da coluna já está no grupo: "Compareceu"
          : `${byName(spec, columns)} com maior ${inSentence(label)}`;
    const where =
      spec.kind === "bar"
        ? best.label
        : spec.step === "month"
          ? monthText(best.label)
          : dayText(best.label);
    const total = groups.reduce((sum, group) => sum + group.value, 0);
    // Fatia do total só faz sentido em soma sem negativos.
    const share =
      spec.metric.kind !== "avg" && groups.every((group) => group.value >= 0)
        ? ` · ${Math.round((best.value / total) * 100)}% do total`
        : "";
    const item = el("li", "min-w-0");
    item.append(
      el("p", "text-sm text-muted", heading),
      el("p", "break-words text-xl font-semibold", where),
      el("p", "text-sm", `${format(best.value)}${share}`),
    );
    return {
      best,
      sentence: `${heading}: ${where} (${format(best.value)}).`,
      item,
    };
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

    const selected = rowsInPeriod(days, rows.length, from.value, to.value);
    for (const { metric, value, format } of cards) {
      const result = measure(metric, columns, selected);
      value.textContent = result === null ? "—" : format(result);
    }
    const inside = days
      ? sortedDays.filter(
          (day) =>
            (from.value === "" || day >= from.value) &&
            (to.value === "" || day <= to.value),
        )
      : [];
    periodText.hidden = !days;
    periodText.textContent = !days
      ? ""
      : inside.length === 0
        ? "Nenhuma linha neste período."
        : `${dayText(inside[0])} a ${dayText(inside[inside.length - 1])}`;

    const partial = line?.step === "month" ? partialLastMonth(inside) : null;
    const partialText = partial
      ? `Atenção: ${monthText(partial)} só tem dados até o dia ${Number(partial.slice(8))}.`
      : "";

    const found: NonNullable<ReturnType<typeof highlight>>[] = [];
    for (const item of drawn) {
      const { spec, name, label, format, area, caption, headers } = item;
      const { groups, cut } = groupRows(spec, columns, rows, selected);
      const isTime = spec.kind === "line" || columns[spec.by].ordered;
      const limit = (max: number) =>
        isTime
          ? { shown: groups, hidden: 0 }
          : limitGroups(groups, max, spec.metric);
      const captionFor = (max: number, hidden: number) => {
        if (cut > 0)
          return `Mostrando os ${count(groups.length)} mais recentes.`;
        if (spec.kind === "line") return partialText;
        if (hidden === 0) return "";
        const rest =
          spec.metric.kind === "avg"
            ? "a tabela traz todos"
            : "o resto está em Outros";
        return `Mostrando os ${max} maiores de ${count(groups.length)}; ${rest}.`;
      };
      const small = limit(SHOWN);
      const large = limit(SHOWN_LARGE);
      caption.textContent = captionFor(SHOWN, small.hidden);
      // Sem este aviso, a queda no fim da linha parece uma queda de verdade: não pode passar batido.
      const warn = spec.kind === "line" && partialText !== "";
      caption.className = warn
        ? "mt-2 flex items-center gap-2 rounded-lg border-2 border-goal bg-surface px-3 py-2 font-semibold text-foreground"
        : "text-sm text-muted";
      if (warn) {
        const sign = icon("M12 3 2 20h20L12 3ZM12 10v4M12 17v.01");
        sign.classList.add("shrink-0", "text-goal");
        caption.prepend(sign);
      }
      const best = highlight(spec, label, groups, format);
      if (best) found.push(best);
      // Os gráficos mostram o começo desta lista: a posição vale para os dois tamanhos.
      const strong =
        best && spec.kind === "bar" ? groups.indexOf(best.best) : null;
      item.chart.setData(
        small.shown.map((g) => g.label),
        small.shown.map((g) => g.value),
        null,
        format,
        strong,
      );
      const tableRows = groups.map((g) => [
        spec.kind === "line" ? dayText(g.label) : g.label,
        format(g.value),
        ...(spec.metric.kind === "count" || original ? [] : [count(g.count)]),
      ]);
      item.table.update(tableRows);
      item.expansion.data = {
        title: name,
        kind: item.kind,
        categories: large.shown.map((g) => g.label),
        values: large.shown.map((g) => g.value),
        goal: null,
        format,
        strong,
        caption: captionFor(SHOWN_LARGE, large.hidden),
        headers,
        rows: tableRows,
      };
      area.setAttribute(
        "aria-label",
        [
          name,
          best?.sentence ?? (groups.length === 0 ? "sem dados no período" : ""),
        ]
          .filter(Boolean)
          .join(". "),
      );
    }
    const top3 = found.slice(0, HIGHLIGHTS);
    sentences = top3.map(({ sentence }) => sentence);
    if (partialText) sentences.push(partialText);
    highlights.replaceChildren(...top3.map(({ item }) => item));
    highlightsBox.hidden = top3.length === 0;
    const alone = !mainBox || highlightsBox.hidden;
    highlightsBox.classList.toggle("lg:col-span-3", alone);
    mainBox?.classList.toggle("lg:col-span-3", alone);
    mainBox?.classList.toggle("lg:col-span-2", !alone);
    all.update(original?.rows ?? selected.map((row) => rows[row]));
  }

  const unreadable = columns.filter((column) => column.unreadable > 0);
  const notes = warning === "" ? [] : [warning];
  if (unreadable.length > 0)
    notes.push(
      `Não consegui ler algumas células, e elas ficaram fora das contas: ${unreadable
        .map((column) => `${column.name} (${count(column.unreadable)})`)
        .join(", ")}.`,
    );
  note.hidden = notes.length === 0 && filter === "";
  note.textContent = notes.join(" ");
  // Total de uma parte lido como total da planilha é um erro grave: precisa aparecer.
  if (filter !== "")
    note.prepend(
      el("strong", "block break-words text-base text-foreground", filter),
    );

  from.addEventListener("change", render);
  to.addEventListener("change", render);
  render();
  if (focus) title.focus();
}
