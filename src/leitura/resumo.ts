import { byId, el } from "../dom.ts";
import { FIELDS, type Mapping } from "../mapeamento/campos.ts";
import type { ReadResult } from "./ler.ts";
import { dateRange } from "./periodo.ts";

const DELIMITER_NAMES: Record<string, string> = {
  ";": "ponto e vírgula (;)",
  ",": "vírgula (,)",
  "\t": "tabulação",
  "|": "barra vertical (|)",
};
const MAX_SHOWN = 10;
const number = (n: number) => n.toLocaleString("pt-BR");

function facts(pairs: [string, string][]): HTMLDListElement {
  const list = el(
    "dl",
    "mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1",
  );
  for (const [label, value] of pairs) {
    list.append(el("dt", "font-medium", label), el("dd", "break-words", value));
  }
  return list;
}

// "Detalhes da leitura", recolhido: raramente interessa. Serve aos dois painéis.
export function readingDetails(
  result: ReadResult,
  extra: [string, string][] = [],
): { box: HTMLElement; content: HTMLElement } {
  const pairs: [string, string][] = [
    ["Arquivo", result.fileName],
    ["Linhas lidas", number(result.rows.length)],
    ["Linhas ignoradas", number(result.ignoredCount)],
    ...extra,
    ["Colunas", result.header.join(", ")],
  ];
  if (result.sheet !== undefined) pairs.push(["Aba", result.sheet]);
  if (result.delimiter !== undefined)
    pairs.push([
      "Separador",
      DELIMITER_NAMES[result.delimiter] ?? result.delimiter,
    ]);
  if (result.encoding !== undefined)
    pairs.push(["Codificação", result.encoding]);

  const content = el(
    "div",
    "mt-3 rounded-2xl border border-border bg-surface p-5",
  );
  content.append(
    el("h2", "text-lg font-semibold text-primary", "Resumo da leitura"),
    facts(pairs),
  );
  if (result.ignoredCount > 0) {
    const reasons = el("ul", "mt-2 list-disc pl-6");
    for (const [reason, count] of Object.entries(result.ignoredByReason)) {
      reasons.append(el("li", "", `${number(count)} × ${reason}`));
    }
    const examples = el("ul", "mt-2 list-disc pl-6 text-sm text-muted");
    for (const row of result.ignored.slice(0, MAX_SHOWN)) {
      examples.append(
        el("li", "break-words", `Linha ${row.line}: ${row.text}`),
      );
    }
    const hidden =
      result.ignoredCount - Math.min(result.ignored.length, MAX_SHOWN);
    content.append(
      el("h3", "mt-4 font-semibold", "Linhas ignoradas"),
      reasons,
      examples,
    );
    if (hidden > 0)
      content.append(
        el("p", "mt-1 text-sm text-muted", `…e mais ${number(hidden)}.`),
      );
  }
  const box = el("details", "mt-4");
  box.append(
    el(
      "summary",
      "cursor-pointer font-medium text-primary",
      "Detalhes da leitura",
    ),
    content,
  );
  return { box, content };
}

// Rodapé do painel de vendas (CLAUDE.md, seção 4.1, item 4): resumo, colunas escolhidas e botões.
export function renderSummary(
  result: ReadResult,
  mapping: Mapping,
  onRedo: () => void,
  onBack: () => void,
): void {
  const period = dateRange(result.rows, mapping.date ?? 0);
  const { box, content } = readingDetails(result, [
    [
      "Período",
      period
        ? `${period.from} a ${period.to}`
        : 'não encontrei datas na coluna escolhida (use "Refazer o mapeamento")',
    ],
  ]);
  content.append(
    el("h3", "mt-4 font-semibold", "Colunas usadas"),
    facts(
      FIELDS.map(({ key, label }): [string, string] => {
        const col = mapping[key];
        return [
          label,
          col === null ? "não tem" : result.header[col] || `coluna ${col + 1}`,
        ];
      }),
    ),
  );
  // Os botões ficam sempre à vista.
  const buttons = el("div", "flex flex-wrap gap-3");
  for (const [text, action] of [
    ["Refazer o mapeamento", onRedo],
    ["Voltar ao painel geral", onBack],
  ] as const) {
    const button = el(
      "button",
      "rounded-xl border border-primary px-3 py-1.5 text-primary",
      text,
    );
    button.type = "button";
    button.addEventListener("click", action);
    buttons.append(button);
  }
  const root = byId("summary");
  root.replaceChildren(buttons, box);
  root.hidden = false;
}
