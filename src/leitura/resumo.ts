import { byId } from "../dom.ts";
import type { ReadResult } from "./ler.ts";

const DELIMITER_NAMES: Record<string, string> = {
  ";": "ponto e vírgula (;)",
  ",": "vírgula (,)",
  "\t": "tabulação",
  "|": "barra vertical (|)",
};
const MAX_SHOWN = 10;
const number = (n: number) => n.toLocaleString("pt-BR");

// Classes primeiro, texto depois (opcional): assim não dá para trocar um pelo outro sem querer.
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classes: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text; // textContent, nunca innerHTML: o texto vem do CSV
  node.className = classes;
  return node;
}

// Mostra o resumo da leitura (CLAUDE.md, seção 4.1, item 4).
export function renderSummary(result: ReadResult): void {
  const facts: [string, string][] = [
    ["Arquivo", result.fileName],
    ["Linhas lidas", number(result.rows.length)],
    ["Linhas ignoradas", number(result.ignoredCount)],
    [
      "Período",
      result.period
        ? `${result.period.from} a ${result.period.to}`
        : "não encontrei uma coluna de data",
    ],
    ["Colunas", result.header.join(", ")],
    ["Separador", DELIMITER_NAMES[result.delimiter] ?? result.delimiter],
    ["Codificação", result.encoding],
  ];
  const list = el(
    "dl",
    "mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1",
  );
  for (const [label, value] of facts) {
    list.append(el("dt", "font-medium", label), el("dd", "break-words", value));
  }

  const root = byId("summary");
  root.replaceChildren(
    el("h2", "text-lg font-semibold text-primary", "Resumo da leitura"),
    list,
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
    root.append(
      el("h3", "mt-4 font-semibold", "Linhas ignoradas"),
      reasons,
      examples,
    );
    if (hidden > 0)
      root.append(
        el("p", "mt-1 text-sm text-muted", `…e mais ${number(hidden)}.`),
      );
  }
  root.hidden = false;
}
