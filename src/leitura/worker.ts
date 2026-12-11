// Roda em segundo plano (Web Worker): a página não trava com arquivos grandes.
import { type Progress, type ReadResult, readCsv } from "./ler.ts";
import { ReadError, validateFile } from "./validar.ts";

export type WorkerMessage =
  | { type: "progress"; percent: number; label: string }
  | { type: "done"; result: ReadResult }
  | { type: "error"; message: string };

const send = (message: WorkerMessage) => self.postMessage(message);

self.onmessage = async (event: MessageEvent<File>) => {
  const file = event.data;
  const progress: Progress = (percent, label) =>
    send({ type: "progress", percent, label });
  try {
    validateFile(file.name, file.size); // antes de ler qualquer byte
    progress(5, "Lendo o arquivo…");
    const bytes = new Uint8Array(await file.arrayBuffer());
    send({ type: "done", result: readCsv(file.name, bytes, progress) });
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
