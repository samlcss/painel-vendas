import { unzipSync } from "fflate";
import readWorkbook from "read-excel-file/web-worker";
import { buildTable, type Progress, type ReadResult } from "./ler.ts";
import { MAX_ROWS, ReadError, validateXlsxBytes } from "./validar.ts";

// Um ZIP pequeno pode virar gigabytes. Uma planilha de 100 mil linhas e 14 colunas tem uns 70 MB aberta.
const MAX_UNZIPPED = 200 * 1024 * 1024;
const BROKEN =
  "Não consegui abrir esta planilha. Abra no Excel, salve de novo como .xlsx ou CSV e tente outra vez.";

type Cell = string | number | boolean | Date | null;

// Soma os tamanhos anotados no ZIP, sem descompactar nada.
function unzippedSize(bytes: Uint8Array): number {
  let total = 0;
  unzipSync(bytes, {
    filter: (file) => {
      total += file.originalSize;
      return false;
    },
  });
  return total;
}

// O resto do site lê texto (como num CSV). Número sai com vírgula decimal: "1.249" viraria 1249.
export function cellText(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "number") {
    const clean = Number(cell.toPrecision(15)); // 0.1 + 0.2 do Excel vira 0,3
    const text = String(clean);
    // Três casas ganham um zero: "1,249" num arquivo com ponto decimal seria lido como mil.
    return (text.includes("e") ? clean.toFixed(10) : text)
      .replace(".", ",")
      .replace(/,\d{3}$/, "$&0");
  }
  if (typeof cell === "boolean") return cell ? "Sim" : "Não";
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return "";
    const [day, time] = cell.toISOString().split("T");
    return time.startsWith("00:00:00") ? day : `${day} ${time.slice(0, 8)}`;
  }
  return cell;
}

const filledCells = (data: Cell[][]) =>
  data.reduce(
    (sum, row) => sum + row.filter((cell) => cell !== null).length,
    0,
  );

// Tira colunas vazias (tabela que não começa na coluna A) e deixa todas as linhas com a mesma largura.
function toRows(data: Cell[][]): string[][] {
  const used = new Set<number>();
  for (const row of data)
    row.forEach((cell, col) => {
      if (cell !== null && cell !== "") used.add(col);
    });
  const cols = [...used].sort((a, b) => a - b);
  return data.map((row) => cols.map((col) => cellText(row[col] ?? null)));
}

// Sem `sheet`, abre a aba com mais dados.
export async function readXlsx(
  fileName: string,
  bytes: Uint8Array<ArrayBuffer>,
  sheet?: string,
  onProgress: Progress = () => {},
): Promise<ReadResult> {
  validateXlsxBytes(bytes);
  onProgress(25, "Abrindo a planilha…");
  let workbook: { sheet: string; data: Cell[][] }[];
  let size: number;
  try {
    size = unzippedSize(bytes);
  } catch {
    throw new ReadError(BROKEN);
  }
  if (size > MAX_UNZIPPED) {
    throw new ReadError(
      "Esta planilha é grande demais para abrir no navegador. Separe em arquivos menores e tente de novo.",
    );
  }
  try {
    workbook = (await readWorkbook(bytes.buffer)) as typeof workbook;
  } catch (error) {
    console.warn(error);
    throw new ReadError(BROKEN);
  }
  const withData = workbook
    .map((item) => ({ ...item, filled: filledCells(item.data) }))
    .filter((item) => item.filled > 0);
  const chosen =
    withData.find((item) => item.sheet === sheet) ??
    withData.toSorted((a, b) => b.filled - a.filled)[0];
  if (!chosen) {
    throw new ReadError(
      "A planilha está vazia. Confira o arquivo e tente outra vez.",
    );
  }
  if (chosen.data.length > MAX_ROWS + 1000) {
    throw new ReadError(
      "A planilha tem mais de 500 mil linhas. Separe em arquivos menores e tente de novo.",
    );
  }
  onProgress(80, "Montando o resumo…");
  return {
    ...buildTable(fileName, toRows(chosen.data)),
    sheet: chosen.sheet,
    sheets: withData.map((item) => item.sheet),
  };
}
