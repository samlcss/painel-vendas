import type { Column } from "../perfil/perfil.ts";

// O contrato entre quem decide (regras.ts ou ia.ts) e quem desenha (painel/generico.ts).
// Colunas são citadas pela posição: o nome pode faltar ou se repetir.
export interface Metric {
  kind: "count" | "sum" | "avg"; // count: quantas linhas
  column: number | null; // null só em count
}
export interface ChartSpec {
  kind: "line" | "bar"; // line: por data | bar: por categoria
  by: number;
  step?: "day" | "month"; // só em line
  metric: Metric;
}
export interface DashboardPlan {
  cards: Metric[]; // o primeiro é o destaque
  charts: ChartSpec[];
}

export const MAX_CARDS = 4;
export const MAX_CHARTS = 8;

// Tira do plano o que não dá para desenhar. O plano pode vir de fora: não confia em nada.
export function validatePlan(
  plan: unknown,
  columns: Column[],
  limit?: number, // sem ele, valem MAX_CARDS e MAX_CHARTS
): DashboardPlan {
  const list = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value)
      ? value.filter((item) => typeof item === "object" && item !== null)
      : [];
  const roleOf = (index: unknown) =>
    typeof index === "number" ? columns[index]?.role : undefined;
  const validMetric = (value: unknown): value is Metric => {
    if (typeof value !== "object" || value === null) return false;
    const { kind, column } = value as Record<string, unknown>;
    if (kind === "count") return column === null;
    const role = roleOf(column);
    // Somar preços ou notas não significa nada; tirar a média de um valor, sim.
    return kind === "sum"
      ? role === "sum"
      : kind === "avg" && (role === "sum" || role === "avg");
  };
  const validChart = ({ kind, by, step, metric }: Record<string, unknown>) => {
    if (!validMetric(metric)) return false;
    const role = roleOf(by);
    return kind === "line"
      ? role === "date" && (step === "day" || step === "month")
      : kind === "bar" && (role === "category" || role === "text");
  };
  const { cards, charts } = (plan ?? {}) as Record<string, unknown>;
  return {
    cards: list(cards)
      .filter(validMetric)
      .slice(0, limit ?? MAX_CARDS) as unknown as Metric[],
    charts: list(charts)
      .filter(validChart)
      .slice(0, limit ?? MAX_CHARTS) as unknown as ChartSpec[],
  };
}
