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

// --- Painel geral: abre sozinho, sem perguntas ---
function showPanel(
  result: ReadResult,
  overrides: ReadonlyMap<number, Role> = new Map(),
  changed?: number, // coluna que a pessoa acabou de mudar em "Ajustar"
): void {
  const columns = profileColumns(result.header, result.rows, overrides);
  const suggested = suggestMapping(result.header);
  const looksLikeSales =
    suggested.date !== null &&
    suggested.value !== null &&
    suggested.channel !== null;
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
  showGeneric(result, columns, plan, changed === undefined);
  if (changed !== undefined) byId(`role-${changed}`).focus();
}

const { openSheet } = mountDropZone((result) => {
  document.body.dataset.estado = "arquivo"; // esconde a apresentação inicial
  showPanel(result);
});
