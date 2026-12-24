import { formatDateBR, parseDateBR } from "./valores.ts";

// Primeira e última data da coluna escolhida (ignora células que não são data). null se não houver nenhuma.
export function dateRange(
  rows: string[][],
  col: number,
): { from: string; to: string } | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    const date = parseDateBR(row[col]);
    if (date) {
      min = Math.min(min, date.getTime());
      max = Math.max(max, date.getTime());
    }
  }
  if (!Number.isFinite(min)) return null;
  return { from: formatDateBR(new Date(min)), to: formatDateBR(new Date(max)) };
}

// dd/mm/aaaa (ou aaaa-mm-dd) → aaaa-mm-dd ("" se não for uma data).
export const isoDay = (br: string): string =>
  parseDateBR(br)?.toISOString().slice(0, 10) ?? "";
