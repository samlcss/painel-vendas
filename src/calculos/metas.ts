import { normalizeName } from "../mapeamento/sugerir.ts";
import type { SaleLine } from "./vendas.ts";

// Meta x realizado: funções puras, como o resto de src/calculos/. Dia = "aaaa-mm-dd", mês = "aaaa-mm".

const toReais = (cents: number) => Math.round(cents) / 100;

export function byMonth(lines: SaleLine[]): { month: string; total: number }[] {
  const cents = new Map<string, number>();
  for (const line of lines) {
    const month = line.day.slice(0, 7);
    cents.set(month, (cents.get(month) ?? 0) + line.cents);
  }
  return [...cents]
    .map(([month, sum]) => ({ month, total: toReais(sum) }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

// Segmentos existentes. "B2C" e "b2c" são o mesmo (key normalizada; label = primeira grafia vista).
// Linhas sem segmento ficam só na loja toda.
export function segmentsOf(
  lines: SaleLine[],
): { key: string; label: string }[] {
  const found = new Map<string, string>();
  for (const { segment } of lines) {
    const key = normalizeName(segment);
    if (key !== "" && !found.has(key)) found.set(key, segment);
  }
  return [...found]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

// Quanto foi vendido num dia ("2026-12-02") ou mês ("2026-12"). segmentKey "" = todos.
export function realizedIn(
  lines: SaleLine[],
  prefix: string,
  segmentKey: string,
): number {
  let cents = 0;
  for (const line of lines) {
    if (!line.day.startsWith(prefix)) continue;
    if (segmentKey !== "" && normalizeName(line.segment) !== segmentKey)
      continue;
    cents += line.cents;
  }
  return toReais(cents);
}

export function latestDay(lines: SaleLine[]): string | null {
  let latest: string | null = null;
  for (const { day } of lines)
    if (latest === null || day > latest) latest = day;
  return latest;
}

// Sem meta (vazia ou zero) não há progresso a mostrar.
export function progress(
  realized: number,
  goal: number | null,
): { percent: number; remaining: number } | null {
  if (goal === null || goal <= 0) return null;
  return {
    percent: Math.round((realized * 100) / goal), // *100 antes de dividir: 575/1000 dá 57,5 e não 57,4999…
    remaining: Math.max(0, toReais((goal - realized) * 100)),
  };
}

// Os `max` segmentos de maior venda. Serve quando há segmentos demais (coluna provavelmente errada).
export function topSegments(
  lines: SaleLine[],
  max: number,
): { key: string; label: string }[] {
  const found = new Map<string, { label: string; cents: number }>();
  for (const { segment, cents } of lines) {
    const key = normalizeName(segment);
    if (key === "") continue;
    const entry = found.get(key);
    if (entry) entry.cents += cents;
    else found.set(key, { label: segment, cents });
  }
  return [...found]
    .sort((a, b) => b[1].cents - a[1].cents)
    .slice(0, max)
    .map(([key, { label }]) => ({ key, label }));
}
