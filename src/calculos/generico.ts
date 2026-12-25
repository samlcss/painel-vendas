import {
  type Column,
  clockHour,
  groupKey,
  groupLabel,
  isBlank,
  timeOrder,
} from "../perfil/perfil.ts";
import type { ChartSpec, Metric } from "../plano/plano.ts";

// Funções puras para qualquer planilha. O painel de vendas tem as suas em vendas.ts (com centavos,
// pedidos distintos e cancelados); aqui um número pode ser quilo, nota ou real, então não arredonda.

export interface Group {
  label: string;
  value: number;
  count: number; // linhas que entraram na conta
}

export const BLANK = "(em branco)";
const MAX_ORDERED = 36; // meses ou anos demais: ficam os mais recentes

// Tira só o ruído do ponto flutuante (0,1 + 0,2).
const clean = (n: number) => Number(n.toPrecision(15));

interface Bucket {
  label: string;
  sum: number;
  count: number;
}

function add(bucket: Bucket, metric: Metric, columns: Column[], row: number) {
  if (metric.column === null) {
    bucket.count++;
    return;
  }
  const value = columns[metric.column].numbers?.[row] ?? null;
  if (value === null) return; // célula vazia não entra nem na soma nem na média
  bucket.sum += value;
  bucket.count++;
}

// Média de nada não existe: null.
function bucketValue(bucket: Bucket, metric: Metric): number | null {
  if (metric.kind === "count") return bucket.count;
  if (metric.kind === "sum") return clean(bucket.sum);
  return bucket.count === 0 ? null : clean(bucket.sum / bucket.count);
}

// Linhas dentro do período (aaaa-mm-dd, inclusive). Sem limites, todas (até as sem data).
export function rowsInPeriod(
  days: string[] | undefined,
  total: number,
  from: string,
  to: string,
): number[] {
  const all = Array.from({ length: total }, (_, i) => i);
  if (!days || (from === "" && to === "")) return all;
  return all.filter(
    (i) =>
      days[i] !== "" &&
      (from === "" || days[i] >= from) &&
      (to === "" || days[i] <= to),
  );
}

// Último dia com dados, se o último mês parece ter parado no meio (senão a queda do gráfico engana).
// Só avisa se faltam 5 dias ou mais e os outros meses costumam ir mais longe:
// planilha com tudo no dia 1º de cada mês não está incompleta.
export function partialLastMonth(sortedDays: string[]): string | null {
  const lastDays = new Map<string, string>(); // mês → último dia com dados
  for (const day of sortedDays) lastDays.set(day.slice(0, 7), day);
  const last = [...lastDays.values()].pop();
  if (last === undefined || lastDays.size < 2) return null;
  const dayOf = (iso: string) => Number(iso.slice(8));
  const [year, month] = last.split("-").map(Number);
  const monthLength = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const others = [...lastDays.values()]
    .slice(0, -1)
    .map(dayOf)
    .sort((a, b) => a - b);
  const usual = others[Math.floor(others.length / 2)];
  return monthLength - dayOf(last) >= 5 && usual > dayOf(last) ? last : null;
}

export function measure(
  metric: Metric,
  columns: Column[],
  selected: number[],
): number | null {
  const bucket: Bucket = { label: "", sum: 0, count: 0 };
  for (const row of selected) add(bucket, metric, columns, row);
  return bucketValue(bucket, metric);
}

// Um valor por dia, mês ou categoria. Categorias vêm da maior para a menor; tempo, em ordem.
export function groupRows(
  spec: ChartSpec,
  columns: Column[],
  rows: string[][],
  selected: number[],
): { groups: Group[]; cut: number } {
  const { by, metric } = spec;
  const column = columns[by];
  const buckets = new Map<string, Bucket>();
  const keys = new Map<string, string>(); // cada grafia é normalizada uma vez só
  for (const row of selected) {
    let label: string;
    let key: string;
    if (spec.kind === "line") {
      label = (column.days?.[row] ?? "").slice(
        0,
        spec.step === "month" ? 7 : 10,
      );
      if (label === "") continue;
      key = label;
    } else {
      label = (rows[row][by] ?? "").trim();
      if (isBlank(label)) label = "";
      const hour = column.clock ? clockHour(label) : null;
      if (hour !== null) label = `${hour}h`; // 10:15 e 10:30 são o mesmo grupo
      label = groupLabel(column, label);
      const known = keys.get(label);
      key = known ?? groupKey(label);
      if (known === undefined) keys.set(label, key);
    }
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { label: label || BLANK, sum: 0, count: 0 };
      buckets.set(key, bucket);
    }
    add(bucket, metric, columns, row);
  }

  const groups: Group[] = [];
  for (const bucket of buckets.values()) {
    const value = bucketValue(bucket, metric);
    if (value !== null && bucket.count > 0)
      groups.push({ label: bucket.label, value, count: bucket.count });
  }
  if (spec.kind === "line") {
    groups.sort((a, b) => a.label.localeCompare(b.label));
    return { groups, cut: 0 };
  }
  if (column.ordered) {
    const position = (g: Group) =>
      timeOrder(g.label) ?? Number.POSITIVE_INFINITY;
    groups.sort((a, b) => position(a) - position(b));
    const cut = Math.max(0, groups.length - MAX_ORDERED);
    return { groups: groups.slice(cut), cut };
  }
  groups.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  return { groups, cut: 0 };
}

// Só para desenhar: os `max` maiores e o resto em "Outros".
// Média não se soma: nela o resto fica de fora do gráfico (e a tabela traz todos).
export function limitGroups(
  groups: Group[],
  max: number,
  metric: Metric,
): { shown: Group[]; hidden: number } {
  if (groups.length <= max) return { shown: groups, hidden: 0 };
  const rest = groups.slice(max);
  const shown = groups.slice(0, max);
  if (metric.kind !== "avg") {
    shown.push({
      label: `Outros (${rest.length.toLocaleString("pt-BR")})`,
      value: clean(rest.reduce((sum, g) => sum + g.value, 0)),
      count: rest.reduce((sum, g) => sum + g.count, 0),
    });
  }
  return { shown, hidden: rest.length };
}
