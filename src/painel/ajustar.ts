import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { readingDetails } from "../leitura/resumo.ts";
import type { Column, Role } from "../perfil/perfil.ts";

const ROLE_LABELS: Record<Role, string> = {
  sum: "Número para somar",
  avg: "Número para tirar a média",
  category: "Grupo (vira gráfico)",
  date: "Data",
  text: "Só mostrar na tabela",
};

export interface AdjustActions {
  onRole: (column: number, role: Role) => void;
  onSheet: (sheet: string) => void;
  onSales: (() => void) | null; // null: a planilha não parece ser de vendas
  ai: HTMLElement; // "Montar com IA" (ia-tela.ts)
}

const FIELD = "rounded-lg border border-border bg-surface px-2 py-1.5";

// Tudo que dá para mexer fica aqui, recolhido: ninguém precisa abrir para entender o painel.
export function renderAdjust(
  result: ReadResult,
  columns: Column[],
  actions: AdjustActions,
  open: boolean,
): void {
  const box = el("details", "");
  box.open = open;
  box.append(
    el("summary", "cursor-pointer font-medium text-primary", "Ajustar"),
  );
  const content = el(
    "div",
    "mt-3 grid gap-6 rounded-2xl border border-border bg-surface p-5",
  );

  const sheets = result.sheets ?? [];
  if (sheets.length > 1) {
    const select = el("select", `${FIELD} mt-1 block`);
    for (const name of sheets) select.append(new Option(name, name));
    select.value = result.sheet ?? "";
    select.addEventListener("change", () => actions.onSheet(select.value));
    select.id = "sheet-select";
    const label = el("label", "font-medium", "Aba da planilha");
    label.htmlFor = select.id;
    const box = el("div", "");
    box.append(label, select);
    content.append(box);
  }

  if (actions.onSales) {
    const button = el(
      "button",
      "mt-2 rounded-xl border border-primary px-3 py-1.5 text-primary",
      "Abrir o painel de vendas",
    );
    button.type = "button";
    button.addEventListener("click", actions.onSales);
    const sales = el("div", "");
    sales.append(
      el(
        "p",
        "",
        "Esta planilha parece ser de vendas. O painel de vendas tem metas, cancelados e comparação entre dois arquivos.",
      ),
      button,
    );
    content.append(sales);
  }

  const fields = el("fieldset", "min-w-0");
  fields.append(
    el("legend", "font-medium", "Como usar cada coluna"),
    el(
      "p",
      "text-sm text-muted",
      "O site escolheu sozinho. Mude só se algum número parecer errado.",
    ),
  );
  const grid = el("div", "mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2");
  for (const column of columns) {
    const select = el("select", `${FIELD} mt-1 block w-full`);
    select.id = `role-${column.index}`;
    for (const [role, text] of Object.entries(ROLE_LABELS))
      select.append(new Option(text, role));
    select.value = column.role;
    select.addEventListener("change", () =>
      actions.onRole(column.index, select.value as Role),
    );
    const label = el("label", "break-words text-sm", column.name);
    label.htmlFor = select.id;
    const field = el("div", "min-w-0");
    field.append(label, select);
    grid.append(field);
  }
  fields.append(grid);
  content.append(fields, actions.ai, readingDetails(result).box);
  box.append(content);

  const root = byId("summary");
  root.replaceChildren(box);
  root.hidden = false;
}
