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

// Mostra o resumo da leitura (CLAUDE.md, seção 4.1, item 4) e as colunas escolhidas.
export function renderSummary(
  result: ReadResult,
  mapping: Mapping,
  onRedo: () => void,
): void {
  const period = dateRange(result.rows, mapping.date ?? 0);
  const reading = facts([
    ["Arquivo", result.fileName],
    ["Linhas lidas", number(result.rows.length)],
    ["Linhas ignoradas", number(result.ignoredCount)],
    [
      "Período",
      period
        ? `${period.from} a ${period.to}`
        : 'não encontrei datas na coluna escolhida (use "Refazer o mapeamento")',
    ],
    ["Colunas", result.header.join(", ")],
    ["Separador", DELIMITER_NAMES[result.delimiter] ?? result.delimiter],
    ["Codificação", result.encoding],
  ]);
  const used = facts(
    FIELDS.map(({ key, label }): [string, string] => {
      const col = mapping[key];
      return [
        label,
        col === null ? "não tem" : result.header[col] || `coluna ${col + 1}`,
      ];
    }),
  );

  const heading = el(
    "h2",
    "text-lg font-semibold text-primary",
    "Resumo da leitura",
  );
  const redo = el(
    "button",
    "rounded-xl border border-primary px-3 py-1.5 text-primary",
    "Refazer o mapeamento",
  );
  redo.type = "button";
  redo.addEventListener("click", onRedo);

  // O botão de refazer fica sempre à vista; o resto (que raramente interessa) fica recolhido.
  const root = byId("summary");
  const content = el(
    "div",
    "mt-3 rounded-2xl border border-border bg-surface p-5",
  );
  content.append(
    heading,
    reading,
    el("h3", "mt-4 font-semibold", "Colunas usadas"),
    used,
  );
  const details = el("details", "mt-4");
  details.append(
    el(
      "summary",
      "cursor-pointer font-medium text-primary",
      "Detalhes da leitura",
    ),
    content,
  );
  root.replaceChildren(redo, details);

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
  root.hidden = false;
}
