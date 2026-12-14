import { latestDay, progress, realizedIn } from "../calculos/metas.ts";
import type { SaleLine } from "../calculos/vendas.ts";
import { el } from "../dom.ts";
import { money, monthLabel } from "./graficos.ts";
import { type Goals, loadGoals, parseGoal, saveGoals } from "./metas.ts";

interface Group {
  key: string; // "" = loja toda; senão o segmento normalizado
  label: string;
}

const TOTAL_LABEL = "Loja toda";
const asText = (n: number | null) =>
  n === null
    ? ""
    : n.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

// Campos para digitar a meta diária e mensal (CLAUDE.md, seção 4.4), uma linha por grupo.
// As metas ficam no localStorage, pelo formato do arquivo. `onChange` roda a cada meta válida.
export function createGoalsForm(
  signature: string,
  segments: Group[],
  onChange: () => void,
  notice?: string,
): { box: HTMLElement; goals: () => Goals } {
  const goals = loadGoals(signature);
  const groups: Group[] = [{ key: "", label: TOTAL_LABEL }, ...segments];

  const box = el(
    "fieldset",
    "min-w-0 rounded-2xl border border-border bg-surface p-5",
  );
  box.append(
    el("legend", "px-1 font-medium", "Metas"),
    el(
      "p",
      "text-sm text-muted",
      "Digite em reais (por exemplo 1.500,00). Deixe em branco para não ter meta. Ficam guardadas neste navegador.",
    ),
  );
  if (notice) box.append(el("p", "mt-2 text-sm", notice));
  const error = el("p", "mt-2 text-danger");
  error.setAttribute("role", "alert");
  error.hidden = true;

  const grid = el(
    "div",
    "mt-2 grid grid-cols-[max-content_1fr_1fr] items-center gap-x-4 gap-y-2",
  );
  grid.append(
    el("span", ""),
    el("span", "text-sm text-muted", "Meta diária"),
    el("span", "text-sm text-muted", "Meta mensal"),
  );
  for (const group of groups) {
    grid.append(el("span", "font-medium", group.label)); // segmento vem do CSV: textContent
    for (const field of ["daily", "monthly"] as const) {
      const input = el(
        "input",
        "w-full rounded-lg border border-border bg-surface px-2 py-1",
      );
      input.type = "text";
      input.inputMode = "decimal";
      input.setAttribute(
        "aria-label",
        `${field === "daily" ? "Meta diária" : "Meta mensal"} — ${group.label}`,
      );
      input.value = asText(goals[group.key]?.[field] ?? null);
      input.addEventListener("change", () => {
        const parsed = parseGoal(input.value);
        if ("error" in parsed) {
          error.textContent = `${input.getAttribute("aria-label")}: ${parsed.error}`;
          error.hidden = false;
          input.setAttribute("aria-invalid", "true");
          return;
        }
        error.hidden = true;
        input.removeAttribute("aria-invalid");
        const current = goals[group.key] ?? { daily: null, monthly: null };
        goals[group.key] = { ...current, [field]: parsed.value };
        input.value = asText(parsed.value); // mostra do jeito normalizado
        saveGoals(signature, goals);
        onChange();
      });
      grid.append(input);
    }
  }
  box.append(grid, error);
  return { box, goals: () => goals };
}

const dayText = (day: string) => day.split("-").reverse().join("/");

function line(
  title: string,
  realized: number,
  goal: number | null | undefined,
): HTMLElement | null {
  const result = progress(realized, goal ?? null);
  if (!result || !goal) return null;
  const row = el("div", "mt-2");
  row.append(
    el(
      "p",
      "",
      `${title}: ${money(realized)} de ${money(goal)} (${result.percent}%)${
        result.remaining > 0
          ? `, faltam ${money(result.remaining)}`
          : ", meta batida"
      }`,
    ),
  );
  const bar = el("progress", "mt-1 w-full");
  bar.max = 100;
  bar.value = Math.min(result.percent, 100);
  bar.setAttribute("aria-label", `${title}: ${result.percent}% da meta`);
  row.append(bar);
  return row;
}

// Meta x realizado do dia e do mês mais recentes com venda (dentro do período escolhido).
export function renderProgress(
  target: HTMLElement,
  sales: SaleLine[],
  goals: Goals,
  segments: Group[],
): void {
  const day = latestDay(sales);
  const groups: Group[] = [{ key: "", label: TOTAL_LABEL }, ...segments];
  const children: HTMLElement[] = [];
  if (day !== null) {
    const month = day.slice(0, 7);
    for (const group of groups) {
      const goal = goals[group.key];
      const rows = [
        line(
          `Dia ${dayText(day)}`,
          realizedIn(sales, day, group.key),
          goal?.daily,
        ),
        line(
          `Mês ${monthLabel(month)}`,
          realizedIn(sales, month, group.key),
          goal?.monthly,
        ),
      ].filter((row): row is HTMLElement => row !== null);
      if (rows.length === 0) continue;
      children.push(el("h4", "mt-3 font-medium", group.label), ...rows);
    }
  }
  if (children.length === 0) {
    children.push(
      el(
        "p",
        "mt-2 text-sm text-muted",
        day === null
          ? "Sem vendas no período."
          : "Digite uma meta acima para ver o progresso.",
      ),
    );
  }
  target.replaceChildren(
    el("h3", "font-semibold", "Meta x realizado"),
    ...children,
  );
}
