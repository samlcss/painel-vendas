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
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.dataset.dragging = "";
  });
  zone.addEventListener("dragleave", () => delete zone.dataset.dragging);
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    delete zone.dataset.dragging;
    void handle(event.dataTransfer?.files ?? []);
  });
  // Soltar fora da caixa não pode fazer o navegador abrir o arquivo e sair da página.
  for (const type of ["dragover", "drop"]) {
    window.addEventListener(type, (event) => event.preventDefault());
  }
  return {
    openSheet: (sheet) => {
      if (lastFile) void handle([lastFile], sheet);
    },
  };
}
