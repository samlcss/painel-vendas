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
import type { Mapping } from "./mapeamento/campos.ts";
import { headerSignature, loadMapping } from "./mapeamento/memoria.ts";
import { suggestMapping } from "./mapeamento/sugerir.ts";
import { showMapping } from "./mapeamento/tela.ts";
import { renderAdjust } from "./painel/ajustar.ts";
import { showGeneric } from "./painel/generico.ts";
import { money } from "./painel/graficos.ts";
import { loadCancelled } from "./painel/opcoes.ts";
import { hideDashboard } from "./painel/pecas.ts";
import { showDashboard } from "./painel/tela.ts";
import { profileColumns, type Role } from "./perfil/perfil.ts";
import { validatePlan } from "./plano/plano.ts";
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
function dropCancelled(
  result: ReadResult,
  { status, value }: Mapping,
): { rows: string[][]; warning: string } {
  if (status === null || value === null)
    return { rows: result.rows, warning: "" };
  const cancelled =
    loadCancelled(headerSignature(result.header)) ??
    matchingValues(distinctValues(result.rows, status), "cancelled");
  const { kept, removed } = withoutCancelled(result.rows, status, cancelled);
  if (removed.length === 0) return { rows: kept, warning: "" };
  // O perfil já sabe o separador decimal do arquivo: "1.249" pode ser 1,249.
  const { numbers } = profileColumns(result.header, result.rows)[value];
  const total = removed.reduce((sum, row) => sum + (numbers?.[row] ?? 0), 0);
  const lines = removed.length.toLocaleString("pt-BR");
  return {
    rows: kept,
    warning: `Linhas canceladas fora do painel: ${lines} (${money(total)}).`,
  };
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
  const { rows, warning } = looksLikeSales
    ? dropCancelled(result, suggested)
    : { rows: result.rows, warning: "" };
  const columns = profileColumns(result.header, rows, overrides);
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
  const plan = validatePlan(planByRules(columns), columns);
  showGeneric(
    { ...result, rows },
    columns,
    plan,
    warning,
    changed === undefined,
  );
  if (changed !== undefined) byId(`role-${changed}`).focus();
}

const { openSheet } = mountDropZone((result) => {
  document.body.dataset.estado = "arquivo"; // esconde a apresentação inicial
  showPanel(result);
});
