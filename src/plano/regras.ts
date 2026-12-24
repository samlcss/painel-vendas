import { normalizeName } from "../mapeamento/sugerir.ts";
import type { Column } from "../perfil/perfil.ts";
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

function monthsOrDays(days: string[]): "day" | "month" {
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

// Sem IA: decide o painel só com regras fixas, a partir do perfil das colunas.
export function planByRules(columns: Column[]): DashboardPlan {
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
  // Nascimento descreve a pessoa, não quando as coisas aconteceram.
  const date =
    dates.find((c) => !/nasc|aniversario/.test(normalizeName(c.name))) ??
    dates[0];
  if (date) {
    const step = monthsOrDays(date.days ?? []);
    charts.push({ kind: "line", by: date.index, step, metric });
  }

  // Uma categoria com um valor só não compara nada.
  const usable = columns.filter((c) => c.role === "category" && c.distinct > 1);
  // Meses e anos primeiro; depois as que cabem inteiras no gráfico; as enormes por último.
  const rank = (c: Column) => (c.ordered ? 0 : c.distinct <= 12 ? 1 : 2);
  usable.sort((a, b) => rank(a) - rank(b) || a.index - b.index);
  // Nenhuma categoria: usa um texto (ex.: nome do produto), que ainda mostra os maiores.
  if (usable.length === 0 && metric.kind !== "count") {
    const text = columns.find(
      (c) => c.role === "text" && !c.code && c.distinct > 1,
    );
    if (text) usable.push(text);
  }
  for (const { index } of usable)
    charts.push({ kind: "bar", by: index, metric });

  return {
    cards: [...numbers.map(metricOf).slice(0, MAX_CARDS - 1), COUNT],
    charts: charts.slice(0, MAX_CHARTS),
  };
}
