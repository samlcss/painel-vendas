import {
  distinctValues,
  matchingValues,
  withoutCancelled,
} from "./calculos/vendas.ts";
import { labels } from "./config.ts";
import { byId } from "./dom.ts";
import "./estilo.css";
import { mountDropZone } from "./leitura/caixa.ts";
import type { ReadResult } from "./leitura/ler.ts";
import { renderSummary } from "./leitura/resumo.ts";
import { parseNumberBR } from "./leitura/valores.ts";
import type { Mapping } from "./mapeamento/campos.ts";
import { headerSignature, loadMapping } from "./mapeamento/memoria.ts";
import { suggestMapping } from "./mapeamento/sugerir.ts";
import { showMapping } from "./mapeamento/tela.ts";
import { renderAdjust } from "./painel/ajustar.ts";
import { showGeneric } from "./painel/generico.ts";
import { money } from "./painel/graficos.ts";
import { aiSection } from "./painel/ia-tela.ts";
import { loadCancelled } from "./painel/opcoes.ts";
import { hideDashboard } from "./painel/pecas.ts";
import { showDashboard } from "./painel/tela.ts";
import { type Table, unpivotPeriods } from "./perfil/meses.ts";
import { type Column, profileColumns, type Role } from "./perfil/perfil.ts";
import { applyFilters } from "./plano/filtro.ts";
import {
  AiError,
  columnSummary,
  headerLooksLikeData,
  missingText,
  planFromAi,
} from "./plano/ia.ts";
import { type DashboardPlan, validatePlan } from "./plano/plano.ts";
import { planByRules } from "./plano/regras.ts";
import { applyTheme, loadTheme, mountThemeControls } from "./tema.ts";

const theme = loadTheme(matchMedia("(prefers-color-scheme: dark)").matches);
applyTheme(theme);
mountThemeControls(theme);
// textContent, nunca innerHTML (regra de segurança 3).
byId("title").textContent = labels.title;
byId("subtitle").textContent = labels.subtitle;

// --- Painel de vendas: só abre quando a pessoa pede, em "Ajustar" ---
function showSales(result: ReadResult, mapping: Mapping): void {
  byId("ai").replaceChildren(); // a IA é só do painel geral
  renderSummary(
    result,
    mapping,
    () => askMapping(result, mapping),
    () => showPanel(result),
  );
  showDashboard(result, mapping, headerSignature(result.header)); // por último: leva o foco
}

function askMapping(result: ReadResult, initial: Mapping): void {
  byId("summary").hidden = true;
  byId("ai").replaceChildren();
  hideDashboard();
  showMapping(result, initial, (chosen) => showSales(result, chosen));
}

// Formato já conhecido abre direto; formato novo pergunta (com a sugestão pronta).
function openSales(result: ReadResult, suggested: Mapping): void {
  const saved = loadMapping(
    headerSignature(result.header),
    result.header.length,
  );
  if (saved) showSales(result, saved);
  else askMapping(result, suggested);
}

// Venda cancelada não é venda: os dois painéis precisam mostrar o mesmo total.
function splitCancelled(result: ReadResult, status: number | null) {
  if (status === null) return { kept: result.rows, removed: [] };
  const cancelled =
    loadCancelled(headerSignature(result.header)) ??
    matchingValues(distinctValues(result.rows, status), "cancelled");
  return withoutCancelled(result.rows, status, cancelled);
}

function cancelledWarning(removed: string[][], value: Column): string {
  if (removed.length === 0) return "";
  const total = removed.reduce(
    (sum, row) =>
      sum + (parseNumberBR(row[value.index] ?? "", value.decimal) ?? 0),
    0,
  );
  return `Linhas canceladas fora do painel: ${removed.length.toLocaleString("pt-BR")} (${money(total)}).`;
}

// --- Painel geral: abre sozinho, sem perguntas ---
function showPanel(
  result: ReadResult,
  overrides: ReadonlyMap<number, Role> = new Map(),
  changed?: number, // coluna que a pessoa acabou de mudar em "Ajustar"
): void {
  // As colunas confirmadas no painel de vendas valem aqui também: os totais precisam bater.
  const suggested =
    loadMapping(headerSignature(result.header), result.header.length) ??
    suggestMapping(result.header);
  const looksLikeSales =
    suggested.date !== null &&
    suggested.value !== null &&
    suggested.channel !== null;
  const { kept: rows, removed } = splitCancelled(
    result,
    looksLikeSales ? suggested.status : null,
  );
  const original: Table = { header: result.header, rows };
  let table = original;
  let columns = profileColumns(table.header, rows, overrides);
  // Um mês por coluna: abre em linhas. A decisão não depende do que a pessoa mudou em "Ajustar".
  if (!looksLikeSales) {
    const months = unpivotPeriods(
      original,
      overrides.size > 0 ? profileColumns(result.header, rows) : columns,
    );
    if (months) {
      table = months;
      columns = profileColumns(table.header, table.rows, overrides);
    }
  }
  const warning =
    suggested.value === null
      ? ""
      : cancelledWarning(removed, columns[suggested.value]);
  const opened = table !== original; // meses em colunas viraram linhas
  const plan = validatePlan(planByRules(columns, table.rows), columns);
  const draw = (
    chosen: DashboardPlan,
    note: string,
    focus: boolean,
    part = { columns, rows: table.rows, text: "" },
  ) =>
    showGeneric(
      { ...result, ...table, rows: part.rows },
      part.columns,
      chosen,
      note,
      focus,
      opened ? original : undefined,
      part.text,
    );
  renderAdjust(
    result,
    columns,
    {
      onRole: (column, role) =>
        showPanel(result, new Map(overrides).set(column, role), column),
      onSheet: openSheet,
      onSales: looksLikeSales ? () => openSales(result, suggested) : null,
    },
    changed !== undefined,
  );
  byId("ai").replaceChildren(
    aiSection(
      headerLooksLikeData(columns)
        ? null
        : columnSummary(columns, opened ? null : rows.length),
      (reply) => {
        const { filters } = (reply ?? {}) as { filters?: unknown };
        const part = applyFilters(filters, columns, table.rows, removed);
        const chosen = planFromAi(reply, part.columns, !opened);
        const missing = missingText(reply, chosen);
        if (chosen.cards.length + chosen.charts.length === 0)
          throw new AiError(
            missing ||
              "A IA não achou nesta planilha o que você pediu. Escreva de outro jeito e tente de novo.",
          );
        const note = ["Painel montado pela IA.", missing, warning];
        // Com meses abertos em linhas, a contagem não seria a da planilha.
        if (part.text !== "" && !opened)
          part.text += ` São ${part.rows.length.toLocaleString("pt-BR")} de ${table.rows.length.toLocaleString("pt-BR")} linhas.`;
        // Sem mudar o foco: a pessoa pode querer fazer outra pergunta em seguida.
        draw(chosen, note.filter(Boolean).join(" "), false, part);
      },
      () => draw(plan, warning, true),
    ),
  );
  draw(plan, warning, changed === undefined);
  if (changed !== undefined) byId(`role-${changed}`).focus();
}

const { openSheet } = mountDropZone((result) => {
  document.body.dataset.estado = "arquivo"; // esconde a apresentação inicial
  showPanel(result);
});
