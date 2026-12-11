import { byId } from "../dom.ts";
import { readFile } from "./cliente.ts";
import type { ReadResult } from "./ler.ts";
import { ReadError } from "./validar.ts";

// Liga a caixa de soltar (HTML em index.html) à leitura.
export function mountDropZone(onResult: (result: ReadResult) => void): void {
  const zone = byId("drop-zone");
  const input = byId<HTMLInputElement>("file-input");
  const status = byId("status");
  const statusLabel = byId("status-label");
  const progress = byId<HTMLProgressElement>("progress");
  const error = byId("error");
  const summary = byId("summary");

  async function handle(files: ArrayLike<File>): Promise<void> {
    error.hidden = true;
    summary.hidden = true;
    if (files.length !== 1) {
      error.textContent = "Solte um arquivo por vez: cada CSV é uma loja.";
      error.hidden = false;
      return;
    }
    progress.value = 0;
    status.hidden = false;
    try {
      onResult(
        await readFile(files[0], (percent, label) => {
          progress.value = percent;
          statusLabel.textContent = label;
        }),
      );
    } catch (e) {
      error.textContent =
        e instanceof ReadError ? e.message : "Não consegui ler o arquivo.";
      error.hidden = false;
    } finally {
      status.hidden = true;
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
}
