import { byId } from "../dom.ts";
import { hideDashboard } from "../painel/pecas.ts";
import { ACCEPT, readFile } from "./cliente.ts";
import type { ReadResult } from "./ler.ts";
import { ReadError } from "./validar.ts";

// Liga a caixa de soltar (HTML em index.html) à leitura.
// Devolve openSheet: lê de novo o mesmo arquivo, em outra aba.
export function mountDropZone(onResult: (result: ReadResult) => void): {
  openSheet: (sheet: string) => void;
} {
  const zone = byId("drop-zone");
  const input = byId<HTMLInputElement>("file-input");
  input.accept = ACCEPT;
  const status = byId("status");
  const statusLabel = byId("status-label");
  const progress = byId<HTMLProgressElement>("progress");
  const error = byId("error");
  const summary = byId("summary");
  const mapping = byId("mapping");
  const fileName = byId("file-name");

  // Número da leitura mais recente: resultado, erro e progresso de uma leitura antiga são descartados.
  let current = 0;
  let lastFile: File | null = null; // só a referência; some ao fechar a página

  async function handle(files: ArrayLike<File>, sheet?: string): Promise<void> {
    const id = ++current;
    const isLatest = () => id === current;
    error.hidden = true;
    summary.hidden = true;
    byId("ai").replaceChildren(); // uma resposta que ainda viria é da planilha anterior
    hideDashboard();
    mapping.hidden = true;
    fileName.textContent = "";
    if (files.length !== 1) {
      status.hidden = true;
      error.textContent = "Solte um arquivo por vez.";
      error.hidden = false;
      return;
    }
    progress.value = 0;
    status.hidden = false;
    try {
      const result = await readFile(
        files[0],
        (percent, label) => {
          if (!isLatest()) return;
          progress.value = percent;
          statusLabel.textContent = label;
        },
        sheet,
      );
      if (isLatest()) {
        lastFile = files[0];
        const tab =
          (result.sheets ?? []).length > 1 ? ` · aba ${result.sheet}` : "";
        fileName.textContent = `${result.fileName}${tab}`;
        onResult(result);
      }
    } catch (e) {
      if (isLatest()) {
        error.textContent =
          e instanceof ReadError
            ? e.message
            : "Não consegui ler o arquivo. Tente de novo ou use outro arquivo.";
        error.hidden = false;
      }
    } finally {
      if (isLatest()) status.hidden = true;
      input.value = ""; // permite escolher o mesmo arquivo de novo
    }
  }

  input.addEventListener("change", () => void handle(input.files ?? []));

  // O site inteiro aceita o arquivo: enquanto a pessoa arrasta, um aviso cobre a tela.
  // Exceção: com a caixa da comparação à vista há dois destinos, e cada caixa aceita o seu.
  const overlay = byId("drop-overlay");
  const twoTargets = () =>
    (document.querySelector("[data-own-drop]")?.getClientRects().length ?? 0) >
    0;
  const stopDragging = () => {
    delete document.body.dataset.dragging;
    overlay.hidden = true;
  };
  window.addEventListener("dragover", (event) => {
    event.preventDefault(); // senão o navegador abriria o arquivo e sairia da página
    // Arrastar um texto ou uma imagem da própria página não é soltar planilha.
    if (!event.dataTransfer?.types.includes("Files")) return;
    document.body.dataset.dragging = "";
    overlay.hidden = twoTargets();
  });
  // Sem relatedTarget, o arquivo saiu da janela (ou a pessoa apertou Esc).
  window.addEventListener("dragleave", (event) => {
    if (event.relatedTarget === null) stopDragging();
  });
  window.addEventListener("drop", (event) => {
    event.preventDefault();
    stopDragging();
    if (!event.dataTransfer?.types.includes("Files")) return;
    if (twoTargets() && !zone.contains(event.target as Node)) return;
    document.querySelector("dialog")?.close(); // gráfico ampliado da planilha anterior
    void handle(event.dataTransfer.files);
  });
  return {
    openSheet: (sheet) => {
      if (lastFile) void handle([lastFile], sheet);
    },
  };
}
