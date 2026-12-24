import {
  alignByPeriod,
  compareChannels,
  compareTotals,
  type Delta,
  delta,
} from "../calculos/comparar.ts";
import { prepareSales, type SaleLine } from "../calculos/vendas.ts";
import { el } from "../dom.ts";
import { ACCEPT, readFile } from "../leitura/cliente.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { dateRange, isoDay } from "../leitura/periodo.ts";
import { ReadError } from "../leitura/validar.ts";
import type { Mapping } from "../mapeamento/campos.ts";
import { headerSignature, loadMapping } from "../mapeamento/memoria.ts";
import { suggestMapping } from "../mapeamento/sugerir.ts";
import { validateMapping } from "../mapeamento/validar.ts";
import {
  type CompareChart,
  compareBarChart,
  compareLineChart,
  money,
} from "./graficos.ts";
import { dataTable } from "./tabela.ts";

const CHANNELS_SHOWN = 10;
const GENERIC_ERROR =
  "Não consegui ler o arquivo. Tente de novo ou use outro arquivo.";

export interface Compare {
  box: HTMLElement;
  // Chamado a cada vez que o painel recalcula (período, status cancelados).
  // currentStart: primeiro dia do período atual (aaaa-mm-dd), para alinhar o "dia 1".
  update(current: SaleLine[], currentStart?: string): void;
  // Texto e gráficos para a imagem exportada; null quando não há comparação.
  exportInfo(): {
    lines: string[];
    charts: { title: string; canvas: HTMLCanvasElement }[];
  } | null;
  dispose(): void;
}

const dayText = (iso: string) => iso.split("-").reverse().join("/");

function periodText(sales: SaleLine[]): string {
  if (sales.length === 0) return "sem vendas";
  let min = sales[0].day;
  let max = sales[0].day;
  for (const { day } of sales) {
    if (day < min) min = day;
    if (day > max) max = day;
  }
  return `${dayText(min)} a ${dayText(max)}`;
}

const sign = (n: number) => (n > 0 ? "+" : "");
const percent = (n: number) =>
  `${sign(n)}${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

// "+40% (+R$ 100,00)". Anterior zerado: só a diferença, sem porcentagem.
function variation(d: Delta, kind: "money" | "count"): string {
  const diff =
    kind === "money"
      ? `${sign(d.diff)}${money(d.diff)}`
      : `${sign(d.diff)}${d.diff.toLocaleString("pt-BR")}`;
  return d.pct === null
    ? `${diff} (anterior zerado)`
    : `${percent(d.pct)} (${diff})`;
}

export function createCompare(opts: {
  signature: string; // assinatura do cabeçalho do arquivo atual
  mapping: Mapping;
  cancelled: () => string[]; // status que contam como cancelado (os mesmos valem para os dois)
}): Compare {
  const box = el("section", "mt-6");
  box.setAttribute("aria-label", "Comparar com outro arquivo");

  // --- Escolher o segundo arquivo ---
  const chooser = el(
    "div",
    "no-print rounded-2xl border border-dashed border-border bg-surface p-5 in-data-dragging:border-primary in-data-dragging:bg-tint",
  );
  chooser.dataset.ownDrop = ""; // caixa.ts: arquivo solto aqui não troca a planilha aberta
  const input = el("input", "sr-only");
  input.type = "file";
  input.id = "compare-input";
  input.accept = ACCEPT;
  const pick = el(
    "label",
    "mt-3 inline-block cursor-pointer rounded-xl border border-primary px-3 py-1.5 text-primary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary",
    "Escolher arquivo",
  );
  pick.append(input);
  const status = el("div", "mt-3");
  status.setAttribute("role", "status");
  status.hidden = true;
  const statusLabel = el("p", "text-sm");
  const progress = el("progress", "mt-1 w-full");
  progress.max = 100;
  status.append(statusLabel, progress);
  const error = el("p", "mt-3 text-danger");
  error.setAttribute("role", "alert");
  error.hidden = true;
  chooser.append(
    el("h3", "text-lg font-semibold", "Comparar com outro arquivo"),
    el(
      "p",
      "text-sm text-muted",
      "Escolha a planilha do período anterior (por exemplo, o mês passado). Ele é lido aqui no navegador, como o primeiro, e usa os mesmos status de cancelado.",
    ),
    pick,
    status,
    error,
  );

  // --- Resultado da comparação ---
  const result = el("div", "grid gap-6");
  const resultTitle = el(
    "h3",
    "text-xl font-semibold",
    "Comparação com o arquivo anterior",
  );
  resultTitle.tabIndex = -1;
  const periods = el("p", "text-sm text-muted");
  const remove = el(
    "button",
    "no-print rounded-xl border border-primary px-3 py-1.5 text-primary",
    "Remover comparação",
  );
  remove.type = "button";
  const head = el("div", "flex flex-wrap items-start justify-between gap-3");
  const headText = el("div", "");
  headText.append(resultTitle, periods);
  head.append(headText, remove);

  const table = el("table", "w-full text-left");
  table.append(
    el("caption", "sr-only", "Números do período atual e do anterior"),
  );
  const thead = el("thead", "");
  const headRow = el("tr", "");
  for (const text of ["Indicador", "Atual", "Anterior", "Variação"]) {
    const th = el("th", "border-b border-border py-2 pr-4 font-medium", text);
    th.scope = "col";
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el("tbody", "");
  table.append(thead, tbody);
  const scroll = el(
    "div",
    "overflow-x-auto rounded-2xl border border-border bg-surface p-5",
  );
  scroll.append(table);
  const note = el("p", "text-sm text-muted");

  function chartCard(title: string, legend: HTMLElement) {
    const area = el("div", "mt-2 h-72 w-full");
    area.setAttribute("role", "img");
    area.setAttribute("aria-label", title);
    const card = el(
      "div",
      "min-w-0 rounded-2xl border border-border bg-surface p-5",
    );
    card.append(el("h3", "text-lg font-semibold", title), legend, area);
    return { card, area };
  }
  const swatch = (colorClass: string) =>
    el("span", `inline-block size-3 rounded-sm ${colorClass}`);
  const makeLegend = () => {
    const legend = el(
      "p",
      "mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm",
    );
    const now = el("span", "");
    const before = el("span", "");
    const a = el("span", "flex items-center gap-2");
    a.append(swatch("bg-accent"), now);
    const b = el("span", "flex items-center gap-2");
    b.append(swatch("bg-muted"), before);
    legend.append(a, b);
    return { legend, a: now, b: before };
  };
  const dayLegend = makeLegend();
  const channelLegend = makeLegend();
  const dayCard = chartCard("Comparação por dia", dayLegend.legend);
  const channelCard = chartCard("Comparação por canal", channelLegend.legend);
  const dayTable = dataTable("Comparação por dia", [
    "Dia",
    "Atual",
    "Anterior",
  ]);
  const channelTable = dataTable("Comparação por canal", [
    "Canal",
    "Atual",
    "Anterior",
    "Variação",
  ]);
  dayCard.card.append(dayTable.box);
  channelCard.card.append(channelTable.box);
  const channelNote = el("p", "text-sm text-muted");
  channelCard.card.insertBefore(channelNote, channelCard.area);
  const grid = el("div", "grid gap-6 lg:grid-cols-2");
  grid.append(dayCard.card, channelCard.card);
  result.append(head, scroll, note, grid);
  box.append(chooser); // o resultado só entra na página quando existe uma comparação

  // --- Estado ---
  let state: {
    result: ReadResult;
    mapping: Mapping;
    key: string;
    start: string | undefined; // primeiro dia do arquivo anterior (cancelados contam)
    sales: SaleLine[];
    invalidLines: number;
  } | null = null;
  let currentSales: SaleLine[] = [];
  let currentStart: string | undefined;
  let token = 0; // leitura mais recente: as antigas são descartadas
  let charts: CompareChart[] = [];
  let info: ReturnType<Compare["exportInfo"]> = null;

  function previousSales(): SaleLine[] {
    if (!state) return [];
    const names = opts.cancelled();
    const key = names.join("\u0000");
    if (state.key !== key || state.sales.length === 0) {
      const prepared = prepareSales(state.result.rows, state.mapping, {
        cancelledStatuses: names,
        rentalTypes: [],
      });
      state.key = key;
      state.sales = prepared.sales;
      state.invalidLines = prepared.invalidLines;
    }
    return state.sales;
  }

  function render(): void {
    if (!state) return;
    const previous = previousSales();
    const sum = compareTotals(currentSales, previous);
    const rows: [string, string, string, Delta, "money" | "count", string][] = [
      [
        "Faturamento",
        money(sum.total.current),
        money(sum.total.previous),
        sum.total,
        "money",
        "",
      ],
      [
        "Pedidos",
        sum.orders.current.toLocaleString("pt-BR"),
        sum.orders.previous.toLocaleString("pt-BR"),
        sum.orders,
        "count",
        "",
      ],
      [
        "Ticket médio",
        money(sum.averageTicket.current),
        money(sum.averageTicket.previous),
        sum.averageTicket,
        "money",
        "",
      ],
    ];
    const lines: string[] = [];
    tbody.replaceChildren(
      ...rows.map(([label, now, before, d, kind]) => {
        const tr = el("tr", "");
        const th = el(
          "th",
          "border-b border-border py-2 pr-4 font-medium",
          label,
        );
        th.scope = "row";
        const text = variation(d, kind);
        tr.append(
          th,
          el("td", "border-b border-border py-2 pr-4", now),
          el("td", "border-b border-border py-2 pr-4", before),
          // Queda em vermelho; o sinal (+ ou -) vale mesmo sem enxergar a cor.
          el(
            "td",
            `border-b border-border py-2 pr-4 font-medium${d.diff < 0 ? " text-danger" : ""}`,
            text,
          ),
        );
        lines.push(`${label}: ${now} (atual) · ${before} (anterior) · ${text}`);
        return tr;
      }),
    );
    const currentPeriod = periodText(currentSales);
    const previousPeriod = periodText(previous);
    periods.textContent = `Atual: ${currentPeriod} · Anterior: ${previousPeriod}`;
    note.textContent =
      state.invalidLines > 0
        ? `${state.invalidLines.toLocaleString("pt-BR")} linhas do arquivo anterior estão sem data ou valor legível e ficaram de fora.`
        : "O filtro de período vale só para o arquivo atual; o anterior entra inteiro.";
    for (const l of [dayLegend, channelLegend]) {
      l.a.textContent = `Atual (${currentPeriod})`;
      l.b.textContent = `Anterior (${previousPeriod})`;
    }

    const aligned = alignByPeriod(currentSales, previous, {
      current: currentStart,
      previous: state.start,
    });
    charts[0]?.setCompare(aligned.labels, aligned.current, aligned.previous);
    dayTable.update(
      aligned.labels.map((n, i) => [
        `Dia ${n}`,
        money(aligned.current[i]),
        money(aligned.previous[i]),
      ]),
    );
    dayCard.area.setAttribute(
      "aria-label",
      `Comparação por dia. ${aligned.labels.length} dias. Atual ${sum.total.current === 0 ? "sem vendas" : money(sum.total.current)}, anterior ${money(sum.total.previous)}.`,
    );

    const all = compareChannels(
      currentSales,
      previous,
      Number.MAX_SAFE_INTEGER,
    );
    const shown = compareChannels(currentSales, previous, CHANNELS_SHOWN);
    charts[1]?.setCompare(
      shown.rows.map((r) => r.channel),
      shown.rows.map((r) => r.current),
      shown.rows.map((r) => r.previous),
    );
    channelNote.textContent =
      shown.hidden === 0
        ? ""
        : `Mostrando os ${CHANNELS_SHOWN} maiores de ${all.rows.length.toLocaleString("pt-BR")} canais; o resto está em Outros.`;
    channelTable.update(
      all.rows.map((r) => [
        r.channel, // texto do CSV: textContent
        money(r.current),
        money(r.previous),
        variation(delta(r.current, r.previous), "money"),
      ]),
    );
    channelCard.area.setAttribute(
      "aria-label",
      `Comparação por canal. ${all.rows.length} canais${shown.hidden > 0 ? ` (gráfico mostra os ${CHANNELS_SHOWN} maiores)` : ""}.`,
    );

    const canvasOf = (area: HTMLElement) => area.querySelector("canvas");
    const exportCharts: { title: string; canvas: HTMLCanvasElement }[] = [];
    const dayCanvas = canvasOf(dayCard.area);
    const channelCanvas = canvasOf(channelCard.area);
    if (dayCanvas)
      exportCharts.push({
        title: "Comparação por dia — atual (cor forte) x anterior (cor suave)",
        canvas: dayCanvas,
      });
    if (channelCanvas)
      exportCharts.push({
        title:
          "Comparação por canal — atual (cor forte) x anterior (cor suave)",
        canvas: channelCanvas,
      });
    info = {
      lines: [
        `Comparação — atual: ${currentPeriod} · anterior: ${previousPeriod}`,
        ...lines,
      ],
      charts: exportCharts,
    };
  }

  function disposeCharts() {
    for (const chart of charts) chart.dispose();
    charts = [];
    info = null;
  }

  function show(): void {
    chooser.hidden = true;
    box.append(result); // antes de criar os gráficos: eles medem o tamanho da caixa
    disposeCharts();
    charts = [
      compareLineChart(dayCard.area),
      compareBarChart(channelCard.area),
    ];
    render();
    resultTitle.focus();
  }

  function mappingFor(read: ReadResult): Mapping | null {
    const signature = headerSignature(read.header);
    // Mesmo formato do arquivo atual: vale o mesmo mapeamento. Senão, o que já foi salvo ou a sugestão.
    const candidates =
      signature === opts.signature
        ? [opts.mapping]
        : [
            loadMapping(signature, read.header.length),
            suggestMapping(read.header),
          ];
    for (const candidate of candidates)
      if (
        candidate &&
        validateMapping(candidate, read.header, read.rows) === null
      )
        return candidate;
    return null;
  }

  async function load(files: ArrayLike<File>): Promise<void> {
    const id = ++token;
    error.hidden = true;
    if (files.length !== 1) {
      error.textContent = "Escolha um arquivo só: cada CSV é um período.";
      error.hidden = false;
      return;
    }
    progress.value = 0;
    statusLabel.textContent = "";
    status.hidden = false;
    try {
      const read = await readFile(files[0], (percent, label) => {
        if (id !== token) return;
        progress.value = percent;
        statusLabel.textContent = label;
      });
      if (id !== token) return;
      const mapping = mappingFor(read);
      if (!mapping) {
        error.textContent =
          "As colunas desse arquivo são diferentes e não consegui achar data, valor e canal sozinho. Solte esse arquivo sozinho primeiro, confirme as colunas e depois tente a comparação de novo.";
        error.hidden = false;
        return;
      }
      const range = dateRange(read.rows, mapping.date ?? 0);
      state = {
        result: read,
        mapping,
        key: "",
        start: range ? isoDay(range.from) : undefined,
        sales: [],
        invalidLines: 0,
      };
      show();
    } catch (e) {
      if (id === token) {
        error.textContent = e instanceof ReadError ? e.message : GENERIC_ERROR;
        error.hidden = false;
      }
    } finally {
      if (id === token) status.hidden = true;
      input.value = ""; // permite escolher o mesmo arquivo de novo
    }
  }

  input.addEventListener("change", () => void load(input.files ?? []));
  chooser.addEventListener("dragover", (event) => event.preventDefault());
  chooser.addEventListener("drop", (event) => {
    event.preventDefault();
    void load(event.dataTransfer?.files ?? []);
  });
  remove.addEventListener("click", () => {
    token++; // descarta leitura em andamento
    state = null;
    disposeCharts();
    result.remove();
    chooser.hidden = false;
    error.hidden = true;
    input.focus();
  });

  return {
    box,
    update(current, start) {
      currentSales = current;
      currentStart = start;
      render();
    },
    exportInfo: () => (state ? info : null),
    dispose() {
      token++; // uma leitura ainda em andamento não pode montar nada num painel já descartado
      state = null;
      disposeCharts();
    },
  };
}
