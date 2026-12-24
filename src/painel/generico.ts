import {
  BLANK,
  type Group,
  groupRows,
  limitGroups,
  measure,
  rowsInPeriod,
} from "../calculos/generico.ts";
import { colors, labels } from "../config.ts";
import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import type { Column } from "../perfil/perfil.ts";
import type { ChartSpec, DashboardPlan, Metric } from "../plano/plano.ts";
import { type Expansion, openExpanded } from "./ampliar.ts";
import { composeImage, downloadPng } from "./exportar.ts";
import { barChart, horizontalBarChart, lineChart, money } from "./graficos.ts";
import { chartBox, hideDashboard, keepCharts, stat } from "./pecas.ts";
import { dataTable } from "./tabela.ts";

const SHOWN = 10;
const SHOWN_LARGE = 30; // na janela "Ampliar" cabem mais nomes
const HIGHLIGHTS = 3;

const count = (n: number) => n.toLocaleString("pt-BR");
const dayText = (iso: string) => iso.split("-").reverse().join("/");
// "Preço unitário" no meio da frase vira "preço unitário"; siglas (UF) ficam.
const inSentence = (name: string) =>
  /^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name;

function metricLabel(metric: Metric, columns: Column[]): string {
  if (metric.column === null) return "Quantidade de linhas";
  const { name } = columns[metric.column];
  if (metric.kind === "avg")
    return /^média/i.test(name) ? name : `Média de ${inSentence(name)}`;
  if (/^(valor|quantidade)$/i.test(name)) return `${name} total`;
  return /\btotal\b/i.test(name) ? name : `Total de ${inSentence(name)}`;
}

function formatter(metric: Metric, columns: Column[]): (n: number) => string {
  const column = metric.column === null ? null : columns[metric.column];
  if (column?.money) return money;
  const suffix = column?.percent ? "%" : "";
  return (n) =>
    `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}${suffix}`;
}

function chartTitle(spec: ChartSpec, columns: Column[]): string {
  const by =
    spec.kind === "line"
      ? spec.step === "month"
        ? "mês"
        : "dia"
      : inSentence(columns[spec.by].name);
  return `${metricLabel(spec.metric, columns)} por ${by}`;
}

// Painel de qualquer planilha: desenha o plano, sem saber quem o decidiu.
export function showGeneric(
  result: ReadResult,
  columns: Column[],
  plan: DashboardPlan,
  warning: string, // o que ficou fora das contas ("" se nada)
  focus: boolean, // ao abrir o arquivo; numa mudança em "Ajustar" o foco fica onde está
): void {
  hideDashboard();
  const { rows } = result;
  const root = byId("dashboard");
  const title = el("h2", "sr-only", "Painel");
  title.id = "dashboard-title";
  title.tabIndex = -1;

  // --- Números principais e destaques em frases ---
  const cards = plan.cards.map((metric, i) => {
    const label = metricLabel(metric, columns);
    const { box, value } = stat(
      label,
      i === 0
        ? "mt-1 break-words text-3xl font-semibold tracking-tight text-primary sm:text-4xl"
        : "mt-1 break-words text-2xl font-semibold",
    );
    return { metric, label, box, value, format: formatter(metric, columns) };
  });
  const numbers = el("div", "flex flex-wrap items-end gap-x-10 gap-y-4");
  numbers.append(...cards.map((card) => card.box));
  const periodText = el("p", "mt-4 text-sm text-muted");
  const highlights = el("ul", "mt-4 grid gap-1");
  highlights.setAttribute("aria-label", "Destaques");
  const note = el("p", "mt-4 text-sm text-muted");
  const hero = el("div", "rounded-2xl border border-border bg-surface p-6");
  hero.append(numbers, periodText, highlights, note);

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
    "no-print mt-6 flex flex-wrap items-center gap-4 rounded-2xl bg-tint p-5",
  );
  period.append(
    el("legend", "sr-only", "Período"),
    fromLabel,
    toLabel,
    periodError,
  );
  period.hidden = !days;

  // --- Gráficos ---
  const charts = plan.charts.map((spec) => {
    const name = chartTitle(spec, columns);
    const expansion: { data: Expansion | null } = { data: null };
    const parts = chartBox(name, false, () => {
      if (expansion.data) openExpanded(expansion.data);
    });
    const label = metricLabel(spec.metric, columns);
    const headers = [
      spec.kind === "line"
        ? spec.step === "month"
          ? "Mês"
          : "Dia"
        : columns[spec.by].name,
      label,
      ...(spec.metric.kind === "count" ? [] : ["Linhas"]),
    ];
    const table = dataTable(name, headers);
    parts.box.append(table.box);
    if (spec.kind === "line") parts.box.classList.add("lg:col-span-2");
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
  const grid = el("div", "mt-6 grid gap-6 lg:grid-cols-2");
  grid.append(...charts.map((chart) => chart.box));

  // --- Tabela com todas as colunas: nada da planilha fica escondido ---
  const all = dataTable(
    "Planilha completa",
    columns.map((column) => column.name),
    "Ver a planilha completa",
  );
  const allBox = el(
    "div",
    "no-print mt-6 rounded-2xl border border-border bg-surface px-5 pb-5 pt-2",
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
        extraLines: [...highlights.children].map((li) => li.textContent ?? ""),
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

  root.replaceChildren(title, hero, period, grid, allBox, exportBar);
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

  // "Maior total por cidade: Recife (R$ 10,00)".
  function highlight(
    spec: ChartSpec,
    label: string,
    groups: Group[],
    format: (n: number) => string,
  ): string | null {
    const named = groups.filter((group) => group.label !== BLANK);
    if (named.length < 2) return null;
    const best = named.reduce((a, b) => (b.value > a.value ? b : a));
    if (named.every((group) => group.value === best.value)) return null;
    const by = chartTitle(spec, columns).slice(label.length);
    const where = spec.kind === "line" ? dayText(best.label) : best.label;
    const what = label[0].toLowerCase() + label.slice(1);
    return `Maior ${what}${by}: ${where} (${format(best.value)}).`;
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

    const sentences: string[] = [];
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
      item.chart.setData(
        small.shown.map((g) => g.label),
        small.shown.map((g) => g.value),
        null,
        format,
      );
      const tableRows = groups.map((g) => [
        spec.kind === "line" ? dayText(g.label) : g.label,
        format(g.value),
        ...(spec.metric.kind === "count" ? [] : [count(g.count)]),
      ]);
      item.table.update(tableRows);
      item.expansion.data = {
        title: name,
        kind: item.kind,
        categories: large.shown.map((g) => g.label),
        values: large.shown.map((g) => g.value),
        goal: null,
        format,
        caption: captionFor(SHOWN_LARGE, large.hidden),
        headers,
        rows: tableRows,
      };
      const sentence = highlight(spec, label, groups, format);
      if (sentence) sentences.push(sentence);
      area.setAttribute(
        "aria-label",
        [name, sentence ?? (groups.length === 0 ? "sem dados no período" : "")]
          .filter(Boolean)
          .join(". "),
      );
    }
    highlights.replaceChildren(
      ...sentences.slice(0, HIGHLIGHTS).map((text) => el("li", "", text)),
    );
    all.update(selected.map((row) => rows[row]));
  }

  const unreadable = columns.filter((column) => column.unreadable > 0);
  const notes = warning === "" ? [] : [warning];
  if (unreadable.length > 0)
    notes.push(
      `Não consegui ler algumas células, e elas ficaram fora das contas: ${unreadable
        .map((column) => `${column.name} (${count(column.unreadable)})`)
        .join(", ")}.`,
    );
  note.hidden = notes.length === 0;
  note.textContent = notes.join(" ");

  from.addEventListener("change", render);
  to.addEventListener("change", render);
  render();
  if (focus) title.focus();
}
