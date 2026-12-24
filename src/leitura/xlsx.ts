import { unzipSync } from "fflate";
import readWorkbook from "read-excel-file/web-worker";
import { buildTable, type Progress, type ReadResult } from "./ler.ts";
import { MAX_ROWS, ReadError, validateXlsxBytes } from "./validar.ts";

// Um ZIP pequeno pode virar gigabytes. Uma planilha de 100 mil linhas e 14 colunas tem uns 70 MB aberta.
const MAX_UNZIPPED = 200 * 1024 * 1024;
const BROKEN =
  "Não consegui abrir esta planilha. Abra no Excel, salve de novo como .xlsx ou CSV e tente outra vez.";

type Cell = string | number | boolean | Date | null;
interface FormattedCell {
  value: Cell;
  formatId?: number;
  format?: string;
}
const PERCENT_IDS = new Set([9, 10]); // formatos prontos do Excel: 0% e 0,00%

const isPercent = ({ formatId, format }: FormattedCell) =>
  PERCENT_IDS.has(formatId ?? -1) || format?.includes("%") === true;

const TIME_IDS = new Set([18, 19, 20, 21, 45, 46, 47]); // formatos prontos de hora
const isTime = ({ formatId, format = "" }: FormattedCell) =>
  TIME_IDS.has(formatId ?? -1) || (/h/i.test(format) && !/[dy]/i.test(format));

// Hora sem data: o Excel guarda como dias corridos (8h30 = 0,354). Pode passar de 24h.
// O dia zero muda em 01/03/1900, porque o Excel conta um 29/02/1900 que não existiu.
function timeText(value: Date): string {
  const zero = Date.UTC(
    1899,
    11,
    value.getTime() < Date.UTC(1900, 2, 1) ? 31 : 30,
  );
  const minutes = Math.round((value.getTime() - zero) / 60_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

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

// O Excel guarda 15% como 0,15 e R$ 10 como 10: o formato da célula é que diz o que o número é.
function formattedText(cell: FormattedCell | null | undefined): string {
  const value = cell?.value ?? null;
  if (cell && typeof value === "number") {
    if (isPercent(cell)) return `${cellText(value * 100)}%`;
    if (cell.format?.includes("R$"))
      return `${value < 0 ? "-" : ""}R$ ${cellText(Math.abs(value))}`;
  }
  if (cell && value instanceof Date && isTime(cell)) return timeText(value);
  return cellText(value);
}

const filledCells = (data: string[][]) =>
  data.reduce((sum, row) => sum + row.filter((cell) => cell !== "").length, 0);

// Tira colunas vazias (tabela que não começa na coluna A) e deixa todas as linhas com a mesma largura.
function toRows(data: string[][]): string[][] {
  const used = new Set<number>();
  for (const row of data)
    row.forEach((cell, col) => {
      if (cell !== "") used.add(col);
    });
  const cols = [...used].sort((a, b) => a - b);
  return data.map((row) => cols.map((col) => row[col] ?? ""));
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
  let workbook: { sheet: string; cells: FormattedCell[][] }[];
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
    workbook = (await readWorkbook(bytes.buffer, {
      detailed: true,
    })) as unknown as typeof workbook;
  } catch (error) {
    console.warn(error);
    throw new ReadError(BROKEN);
  }
  const withData = workbook
    .map(({ sheet, cells }) => {
      const data = cells.map((row) => Array.from(row, formattedText));
      return { sheet, data, filled: filledCells(data) };
    })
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
