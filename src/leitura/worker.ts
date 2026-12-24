// Roda em segundo plano (Web Worker): a página não trava com arquivos grandes.
import { type Progress, type ReadResult, readCsv } from "./ler.ts";
import { isXlsx, ReadError, validateFile } from "./validar.ts";
import { readXlsx } from "./xlsx.ts";

export interface WorkerRequest {
  file: File;
  sheet?: string; // só .xlsx: qual aba abrir
}

export type WorkerMessage =
  | { type: "progress"; percent: number; label: string }
  | { type: "done"; result: ReadResult }
  | { type: "error"; message: string };

const send = (message: WorkerMessage) => self.postMessage(message);

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { file, sheet } = event.data;
  const progress: Progress = (percent, label) =>
    send({ type: "progress", percent, label });
  try {
    validateFile(file.name, file.size); // antes de ler qualquer byte
    progress(5, "Lendo o arquivo…");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = isXlsx(file.name)
      ? await readXlsx(file.name, bytes, sheet, progress)
      : readCsv(file.name, bytes, progress);
    send({ type: "done", result });
  } catch (error) {
    if (!(error instanceof ReadError)) console.error(error);
    send({
      type: "error",
      message:
        error instanceof ReadError
          ? error.message
          : "Não consegui ler o arquivo. Tente de novo ou use outro arquivo.",
    });
  }
};
