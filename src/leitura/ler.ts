import Papa from "papaparse";
import { decodeText, type Encoding } from "./codificacao.ts";
import { detectDelimiter } from "./separador.ts";
import { MAX_COLUMNS, MAX_ROWS, ReadError, validateBytes } from "./validar.ts";
import { formatDateBR, parseDateBR } from "./valores.ts";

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
  encoding: Encoding;
  delimiter: string;
  header: string[];
  rows: string[][];
  ignoredCount: number;
  ignoredByReason: Record<string, number>;
  ignored: IgnoredRow[]; // só as primeiras MAX_LISTED, para o resumo não ficar enorme
  period: { from: string; to: string } | null;
}

export type Progress = (percent: number, label: string) => void;

const isBlank = (row: string[]) => row.every((cell) => cell.trim() === "");

// Linha de total: começa com "Total" e quase todo o resto está vazio.
// shortcut: com só 2 colunas (Total;valor) não dá para distinguir; a etapa 3 pode descartar linhas sem data válida.
// Um cliente chamado "Total Ltda" tem as outras células preenchidas, então não cai aqui.
const isTotalRow = (row: string[]) =>
  /^\s*total\b/i.test(row[0]) &&
  row.slice(1).filter((cell) => cell.trim() === "").length >=
    (row.length - 1) / 2;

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

// shortcut: acha a coluna de data pelo conteúdo (80% das 200 primeiras células preenchidas).
// A etapa 2 troca isso pela coluna escolhida no mapeamento.
function findPeriod(rows: string[][], width: number): ReadResult["period"] {
  const sample = rows.slice(0, 200);
  for (let col = 0; col < width; col++) {
    const filled = sample.filter((row) => row[col].trim() !== "");
    const dates = filled.filter((row) => parseDateBR(row[col]));
    if (filled.length === 0 || dates.length / filled.length < 0.8) continue;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      const date = parseDateBR(row[col]);
      if (date) {
        min = Math.min(min, date.getTime());
        max = Math.max(max, date.getTime());
      }
    }
    return {
      from: formatDateBR(new Date(min)),
      to: formatDateBR(new Date(max)),
    };
  }
  return null;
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
  const width = modalWidth(raw);
  if (width === 0) {
    throw new ReadError(
      "O arquivo está vazio. Exporte o relatório de novo e tente outra vez.",
    );
  }
  if (width < 2) {
    throw new ReadError(
      "Não consegui separar as colunas. Confira se o arquivo usa ponto e vírgula, vírgula ou tabulação.",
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
  for (let i = headerIndex + 1; i < raw.length; i++) {
    const row = raw[i];
    if (isBlank(row)) continue;
    if (row.length !== width) ignore(i, REASON.columns);
    else if (isTotalRow(row)) ignore(i, REASON.total);
    else rows.push(row);
  }

  if (rows.length === 0) {
    throw new ReadError(
      "Arquivo sem dados: só encontrei o cabeçalho. Exporte o relatório de novo e confira se ele tem vendas.",
    );
  }
  if (rows.length > MAX_ROWS) throw tooManyRows();

  return {
    fileName,
    encoding,
    delimiter,
    header: raw[headerIndex].map((cell) => cell.trim()),
    rows,
    ignoredCount,
    ignoredByReason,
    ignored,
    period: findPeriod(rows, width),
  };
}
