import type { Progress, ReadResult } from "./ler.ts";
import { ReadError } from "./validar.ts";
import type { WorkerMessage, WorkerRequest } from "./worker.ts";

export const ACCEPT = ".csv,.xlsx";

const GENERIC_ERROR =
  "Não consegui ler o arquivo. Tente de novo ou use outro arquivo.";

// Lê o arquivo num Web Worker. Rejeita com ReadError (mensagem pronta para o usuário).
export function readFile(
  file: File,
  onProgress: Progress,
  sheet?: string,
): Promise<ReadResult> {
  return new Promise((resolve, reject) => {
    // O Vite empacota o worker como arquivo do próprio site (permitido pela CSP).
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === "progress") {
        onProgress(message.percent, message.label);
        return;
      }
      worker.terminate();
      if (message.type === "done") resolve(message.result);
      else reject(new ReadError(message.message));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new ReadError(GENERIC_ERROR));
    };
    worker.postMessage({ file, sheet } satisfies WorkerRequest);
  });
}
