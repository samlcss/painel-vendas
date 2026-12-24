import { normalizeName } from "../mapeamento/sugerir.ts";
import { type Column, groupKey, isBlank } from "../perfil/perfil.ts";
import {
  type ChartSpec,
  type DashboardPlan,
  MAX_CARDS,
  MAX_CHARTS,
  type Metric,
} from "./plano.ts";

const COUNT: Metric = { kind: "count", column: null };
const DAYS_AS_DAYS = 92; // período maior que uns 3 meses: um ponto por mês

const metricOf = (column: Column): Metric => ({
  kind: column.role === "avg" ? "avg" : "sum",
  column: column.index,
});

// Quanto maior, mais a coluna parece ser "o número" da planilha.
function weight(column: Column): number {
  const name = normalizeName(column.name);
  const tokens = name.split("_");
  // "Nota" ou "Média final" é o assunto da planilha; "nota_cliente" é só mais um dado.
  const grade = /^(nota|media)(_final|_geral|_\d+)?$/.test(name);
  return (
    (grade ? 10 : 0) +
    // Nota de cliente diz mais que preço médio.
    (tokens.some((t) => ["nota", "avaliacao", "score"].includes(t)) ? 5 : 0) +
    (column.role === "sum" ? 8 : 0) +
    (column.money ? 4 : 0) +
    (tokens.some((t) => ["total", "final", "media", "liquido"].includes(t))
      ? 2
      : 0)
  );
}

export function monthsOrDays(days: string[]): "day" | "month" {
  let min = "9999";
  let max = "";
  for (const day of days) {
    if (day === "") continue;
    if (day < min) min = day;
    if (day > max) max = day;
  }
  return Date.parse(max) - Date.parse(min) > DAYS_AS_DAYS * 86_400_000
    ? "month"
    : "day";
}

// Cidade e UF, quando cada cidade tem a sua UF: os dois gráficos teriam as mesmas barras.
function sameGroups(a: Column, b: Column, rows: string[][]): boolean {
  // Sem repetição não há prova: numa lista curta, todo valor forma par com outro.
  if (a.distinct !== b.distinct || a.distinct >= rows.length - a.empty)
    return false;
  const key = (row: string[], { index }: Column) => {
    const cell = (row[index] ?? "").trim();
    return isBlank(cell) ? "" : groupKey(cell);
  };
  const forward = new Map<string, string>();
  const backward = new Map<string, string>();
  for (const row of rows) {
    const x = key(row, a);
    const y = key(row, b);
    if ((forward.get(x) ?? y) !== y || (backward.get(y) ?? x) !== x)
      return false;
    forward.set(x, y);
    backward.set(y, x);
  }
  return true;
}

// Sem IA: decide o painel só com regras fixas, a partir do perfil das colunas.
export function planByRules(
  columns: Column[],
  rows: string[][],
): DashboardPlan {
  const numbers = columns
    .filter(
      (c) =>
        (c.role === "sum" || c.role === "avg") &&
        c.numbers?.some((n) => n !== null),
    )
    .sort((a, b) => weight(b) - weight(a) || a.index - b.index);
  const metric = numbers.length > 0 ? metricOf(numbers[0]) : COUNT;
  const charts: ChartSpec[] = [];

  const dates = columns.filter((c) => c.role === "date" && c.distinct > 1);
  // Nascimento e admissão descrevem a pessoa, não quando o valor aconteceu: salário por mês de
  // admissão pareceria a folha de pagamento. Para contar pessoas, servem.
  const date =
    dates.find(
      (c) =>
        !/nasc|aniversario|admiss|contratacao|demiss|desligamento/.test(
          normalizeName(c.name),
        ),
    ) ?? (metric.kind === "count" ? dates[0] : undefined);
  if (date) {
    const step = monthsOrDays(date.days ?? []);
    charts.push({ kind: "line", by: date.index, step, metric });
  }

  // Uma categoria com um valor só não compara nada.
  const usable = columns.filter((c) => c.role === "category" && c.distinct > 1);
  // Meses e anos primeiro; depois as que cabem inteiras no gráfico; as enormes por último.
  // Hora do dia tem ordem, mas não conta a história da planilha: não passa na frente.
  const rank = (c: Column) =>
    c.ordered && !c.clock ? 0 : c.distinct <= 12 || c.clock ? 1 : 2;
  usable.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  // Nenhuma categoria: usa um texto (ex.: nome do produto), que ainda mostra os maiores.
  if (usable.length === 0 && metric.kind !== "count") {
    const text = columns.find(
      (c) => c.role === "text" && !c.code && c.distinct > 1,
    );
    if (text) usable.push(text);
  }
  const chosen: Column[] = [];
  for (const column of usable)
    if (!chosen.some((other) => sameGroups(other, column, rows)))
      chosen.push(column);
  for (const { index } of chosen)
    charts.push({ kind: "bar", by: index, metric });

  return {
    cards: [...numbers.map(metricOf).slice(0, MAX_CARDS - 1), COUNT],
    charts: charts.slice(0, MAX_CHARTS),
  };
}
