import { normalizeName } from "../mapeamento/sugerir.ts";
import { type Column, groupKey, isBlank } from "../perfil/perfil.ts";
import { AiError } from "./ia.ts";

// Filtros pedidos à IA ("só de Recife", "sem os cancelados"). Ela não vê os valores da planilha:
// manda as palavras do pedido, e a procura acontece aqui, no navegador.

const SHOWN = 8;
const key = (row: string[], { index }: Column) => groupKey(row[index] ?? "");

// Valores da coluna: chave do grupo → como está escrito na planilha.
function valuesOf(column: Column, rows: string[][]): Map<string, string> {
  const values = new Map<string, string>();
  for (const row of rows) {
    const cell = (row[column.index] ?? "").trim();
    if (!isBlank(cell) && !values.has(groupKey(cell)))
      values.set(groupKey(cell), cell);
  }
  return values;
}

// Primeiro o valor igual; sem ele, a palavra inteira dentro do valor ("Maria" acha "Maria Souza").
function find(values: Map<string, string>, forms: string[]): string[] {
  const equal = forms.map(groupKey).filter((form) => values.has(form));
  if (equal.length > 0) return equal;
  const words = forms.map(normalizeName).filter((form) => form.length > 2);
  return [...values.keys()].filter((value) =>
    words.some((word) => `_${normalizeName(value)}_`.includes(`_${word}_`)),
  );
}

// Lança AiError em vez de ignorar um filtro: um total sem o filtro pedido seria um número errado.
export function applyFilters(
  filters: unknown,
  columns: Column[],
  rows: string[][],
): { columns: Column[]; rows: string[][]; text: string } {
  if (!Array.isArray(filters) || filters.length === 0)
    return { columns, rows, text: "" };
  const groups = columns.filter(
    ({ role }) => role === "category" || role === "text",
  );
  const cache = new Map<Column, Map<string, string>>();
  const valuesIn = (column: Column) => {
    const values = cache.get(column) ?? valuesOf(column, rows);
    cache.set(column, values);
    return values;
  };

  const only = new Map<Column, Set<string>>();
  const except = new Map<Column, Set<string>>();
  for (const filter of filters) {
    const { column: index, exclude, forms } = filter ?? {};
    const words = (Array.isArray(forms) ? forms : []).filter(
      (form) => typeof form === "string" && form.trim() !== "",
    );
    const asked = columns[index];
    if (!asked || words.length === 0)
      throw new AiError(
        "A IA não entendeu o filtro do seu pedido. Escreva de outro jeito e tente de novo.",
      );
    let column = asked;
    let found = groups.includes(asked) ? find(valuesIn(asked), words) : [];
    if (found.length === 0) {
      // A IA escolhe a coluna só pelo nome e pode errar. Se uma única outra tem o valor, é ela.
      const others = groups
        .filter((other) => other !== asked)
        .map((other) => ({ other, found: find(valuesIn(other), words) }))
        .filter((match) => match.found.length > 0);
      if (others.length === 1) {
        column = others[0].other;
        found = others[0].found;
      }
    }
    if (found.length === 0) {
      if (!groups.includes(asked))
        throw new AiError(
          `Não consigo filtrar por "${asked.name}": só filtro por nomes e grupos.${
            asked.role === "date"
              ? ' Para escolher datas, use "De" e "até" no alto do painel.'
              : ""
          }`,
        );
      const values = [...valuesIn(asked).values()];
      throw new AiError(
        `Não achei "${words[0]}" na coluna "${asked.name}". Ela tem: ${values
          .slice(0, SHOWN)
          .join(", ")}${values.length > SHOWN ? " e outros" : ""}.`,
      );
    }
    const target = exclude === true ? except : only;
    target.set(column, new Set([...(target.get(column) ?? []), ...found]));
  }

  const kept: number[] = [];
  rows.forEach((row, i) => {
    if (
      [...only].every(([column, values]) => values.has(key(row, column))) &&
      ![...except].some(([column, values]) => values.has(key(row, column)))
    )
      kept.push(i);
  });
  if (kept.length === 0)
    throw new AiError("Nenhuma linha da planilha combina com o seu pedido.");

  const describe = (label: string, chosen: typeof only) =>
    [...chosen].map(([column, values]) => {
      const names = [...values].map((value) => valuesIn(column).get(value));
      const rest = names.length - SHOWN;
      return `${label} ${column.name}: ${names.slice(0, SHOWN).join(", ")}${rest > 0 ? ` e mais ${rest}` : ""}.`;
    });
  const keptRows = kept.map((i) => rows[i]);
  return {
    rows: keptRows,
    // Recorta o que já foi lido, em vez de ler de novo: com poucas linhas, "1.249" poderia mudar de sentido.
    columns: columns.map((column) => {
      const cells = keptRows.map((row) => (row[column.index] ?? "").trim());
      const filled = cells.filter((cell) => !isBlank(cell));
      const numbers =
        column.numbers && kept.map((i) => column.numbers?.[i] ?? null);
      const days = column.days && kept.map((i) => column.days?.[i] ?? "");
      const read =
        numbers?.filter((n) => n !== null).length ??
        days?.filter(Boolean).length ??
        filled.length;
      return {
        ...column,
        numbers,
        days,
        distinct: new Set(filled.map(groupKey)).size,
        empty: cells.length - filled.length,
        unreadable: filled.length - read,
      };
    }),
    text: [...describe("Só", only), ...describe("Sem", except)].join(" "),
  };
}
