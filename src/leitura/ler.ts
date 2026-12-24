import Papa from "papaparse";
import { decodeText, type Encoding } from "./codificacao.ts";
import { detectDelimiter } from "./separador.ts";
import { MAX_COLUMNS, MAX_ROWS, ReadError, validateBytes } from "./validar.ts";

// Folga sobre MAX_ROWS para linhas de título e de total. Também limita a memória do Papa Parse.
const PARSE_LIMIT = MAX_ROWS + 1000;
const MAX_LISTED = 50;

export const REASON = {
  title: "linha de título antes do cabeçalho",
  columns: "número de colunas diferente do cabeçalho",
  total: "linha de total",
};

export interface IgnoredRow {
  line: number; // posição da linha no arquivo (aproximada se houver quebra de linha dentro de aspas)
  reason: string;
  text: string;
}

export interface ReadResult {
  fileName: string;
  encoding?: Encoding; // só CSV
  delimiter?: string; // só CSV
  sheet?: string; // só .xlsx: a aba aberta
  sheets?: string[]; // só .xlsx: as abas com dados
  header: string[];
  rows: string[][];
  ignoredCount: number;
  ignoredByReason: Record<string, number>;
  ignored: IgnoredRow[]; // só as primeiras MAX_LISTED, para o resumo não ficar enorme
}

export type Progress = (percent: number, label: string) => void;

const isBlank = (row: string[]) => row.every((cell) => cell.trim() === "");

const isEmpty = (cell: string) => cell.trim() === "";
const TOTAL = /^\s*(total( geral)?|totais)\s*:?\s*$/i;
const SUBTOTAL = /^\s*sub-?\s?total\b/i;
const firstFilled = (row: string[]) => row.find((cell) => !isEmpty(cell)) ?? "";

// Linha de total: tem "Total" na frente e quase todo o resto está vazio.
// Um cliente chamado "Total Ltda" tem as outras células preenchidas, então não cai aqui.
// "SP Total" é como o Excel nomeia os subtotais: aí, fora o nome, só pode haver números.
function isTotalRow(row: string[]): boolean {
  const first = firstFilled(row);
  if (
    SUBTOTAL.test(first) ||
    row.some((cell) => /^\s*sub-?\s?total\s*:?\s*$/i.test(cell))
  )
    return true;
  if (row.filter(isEmpty).length < (row.length - 1) / 2) return false;
  if (/^\s*total\b/i.test(row[0]) || TOTAL.test(first)) return true;
  return (
    /\stotal\s*$/i.test(first) &&
    row.every((cell) => cell === first || /^[-\d\s.,R$()%]*$/.test(cell))
  );
}

// Última linha chamada só "Total": é total mesmo com as outras células cheias (ex.: Total;100;200).
// Sem isto, a soma da planilha sairia em dobro.
const isFinalTotal = (row: string[]) => TOTAL.test(firstFilled(row));

// Número de colunas que mais se repete: é o das linhas de dados (e do cabeçalho).
// Empate: vence o mais largo, porque linhas de título são estreitas.
function modalWidth(raw: string[][]): number {
  const frequency = new Map<number, number>();
  for (const row of raw) {
    if (!isBlank(row))
      frequency.set(row.length, (frequency.get(row.length) ?? 0) + 1);
  }
  let width = 0;
  let best = 0;
  for (const [candidate, count] of frequency) {
    if (count > best || (count === best && candidate > width)) {
      width = candidate;
      best = count;
    }
  }
  return width;
}

const tooManyRows = () =>
  new ReadError(
    "O arquivo tem mais de 500 mil linhas. Exporte um período menor e tente de novo.",
  );

export function readCsv(
  fileName: string,
  bytes: Uint8Array,
  onProgress: Progress = () => {},
): ReadResult {
  validateBytes(bytes);

  onProgress(25, "Convertendo o texto…");
  const { text, encoding } = decodeText(bytes);
  const delimiter = detectDelimiter(text);

  onProgress(40, "Separando linhas e colunas…");
  const parsed = Papa.parse<string[]>(text, {
    delimiter,
    preview: PARSE_LIMIT,
  });
  const unclosed = parsed.errors.find(
    (error) => error.code === "MissingQuotes",
  );
  if (unclosed) {
    throw new ReadError(
      `Há aspas sem fechar perto da linha ${(unclosed.row ?? 0) + 1}. Confira o arquivo e tente de novo.`,
    );
  }
  const raw = parsed.data;
  if (raw.length >= PARSE_LIMIT) throw tooManyRows();

  onProgress(80, "Montando o resumo…");
  return { ...buildTable(fileName, raw), encoding, delimiter };
}

// Das linhas cruas (CSV ou .xlsx) para cabeçalho + dados, tirando o lixo.
export function buildTable(fileName: string, raw: string[][]): ReadResult {
  const width = modalWidth(raw);
  if (width === 0) {
    throw new ReadError(
      "O arquivo está vazio. Exporte o relatório de novo e tente outra vez.",
    );
  }
  if (width < 2) {
    throw new ReadError(
      "Não consegui separar as colunas. O arquivo precisa ter pelo menos duas. Se for um CSV, confira se ele usa ponto e vírgula, vírgula ou tabulação.",
    );
  }
  if (width > MAX_COLUMNS) {
    throw new ReadError(
      `O arquivo tem ${width} colunas e o limite é ${MAX_COLUMNS}. Confira se o arquivo é o relatório certo.`,
    );
  }

  // O cabeçalho é a primeira linha com a largura certa e mais da metade das células preenchidas:
  // pula título com separadores (Relatório;;;;) e aceita coluna sem nome (data;pedido;;valor).
  const mostlyFilled = (row: string[]) =>
    row.filter((cell) => cell.trim() !== "").length * 2 > row.length;
  const found = raw.findIndex(
    (row) => row.length === width && mostlyFilled(row),
  );
  const headerIndex =
    found >= 0 ? found : raw.findIndex((row) => row.length === width);

  const ignoredByReason: Record<string, number> = {};
  const ignored: IgnoredRow[] = [];
  let ignoredCount = 0;
  const ignore = (index: number, reason: string) => {
    ignoredCount++;
    ignoredByReason[reason] = (ignoredByReason[reason] ?? 0) + 1;
    if (ignored.length < MAX_LISTED) {
      const preview = raw[index]
        .filter((cell) => cell.trim() !== "")
        .join(" · ")
        .slice(0, 100);
      ignored.push({ line: index + 1, reason, text: preview });
    }
  };

  for (let i = 0; i < headerIndex; i++) {
    if (!isBlank(raw[i])) ignore(i, REASON.title);
  }
  const rows: string[][] = [];
  // Rodapé de uma célula só ("Emitido em...") não conta como última linha.
  const last = raw.findLastIndex(
    (row) => row.filter((cell) => !isEmpty(cell)).length > 1,
  );
  for (let i = headerIndex + 1; i < raw.length; i++) {
    const row = raw[i];
    if (isBlank(row)) continue;
    if (row.length !== width) ignore(i, REASON.columns);
    else if (isTotalRow(row) || (i === last && isFinalTotal(row)))
      ignore(i, REASON.total);
    else rows.push(row);
  }

  if (rows.length === 0) {
    throw new ReadError(
      "Arquivo sem dados: só encontrei o cabeçalho. Exporte o relatório de novo e confira se ele tem linhas preenchidas.",
    );
  }
  if (rows.length > MAX_ROWS) throw tooManyRows();

  return {
    fileName,
    header: raw[headerIndex].map((cell) => cell.trim()),
    rows,
    ignoredCount,
    ignoredByReason,
    ignored,
  };
}
