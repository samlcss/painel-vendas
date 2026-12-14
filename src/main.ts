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
import { hideDashboard, showDashboard } from "./painel/tela.ts";
import { applyTheme, loadTheme, mountThemeControls } from "./tema.ts";

const theme = loadTheme(matchMedia("(prefers-color-scheme: dark)").matches);
applyTheme(theme);
mountThemeControls(theme);
// textContent, nunca innerHTML (regra de segurança 3).
byId("title").textContent = labels.title;
byId("subtitle").textContent = labels.subtitle;

function showResult(result: ReadResult, mapping: Mapping): void {
  renderSummary(result, mapping, () => {
    byId("summary").hidden = true;
    hideDashboard();
    showMapping(result, mapping, (chosen) => showResult(result, chosen));
  });
  showDashboard(result, mapping, headerSignature(result.header)); // por último: leva o foco
}

// Formato já conhecido abre direto; formato novo pergunta (com a sugestão pronta).
mountDropZone((result) => {
  document.body.dataset.estado = "arquivo"; // esconde a apresentação inicial
  const saved = loadMapping(
    headerSignature(result.header),
    result.header.length,
  );
  if (saved) showResult(result, saved);
  else
    showMapping(result, suggestMapping(result.header), (chosen) =>
      showResult(result, chosen),
    );
});
