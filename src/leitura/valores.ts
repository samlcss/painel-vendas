// Números e datas no formato brasileiro (e o número americano, que também aparece).

export type Decimal = "." | ",";

const DOT_DECIMAL =
  /^0\.\d+$|^\d+\.(\d{1,2}|\d{4,})$|^\d{4,}\.\d+$|,\d{3}\.\d+$/;
const COMMA_DECIMAL =
  /^0,\d+$|^\d+,(\d{1,2}|\d{4,})$|^\d{4,},\d+$|\.\d{3},\d+$/;

// Contabilidade escreve negativo entre parênteses: "(10,00)" e "R$ (10,00)" viram "-10,00".
const signed = (raw: string) =>
  raw.replace(/\s/g, "").replace(/^(?:R\$)?\((?:R\$)?([\d.,]+)\)$/i, "-$1");

// "1.249" é 1249 ou 1,249? Um valor sem dúvida na mesma coluna ("0.5" ou "1.249,90") responde.
// null: nenhum valor resolve a dúvida, ou eles se contradizem.
export function detectDecimal(cells: Iterable<string>): Decimal | null {
  let dot = false;
  let comma = false;
  for (const cell of cells) {
    // Só vota quem é número de ponta a ponta: "Coca 1.5L" não diz nada sobre as quantidades.
    const digits = signed(cell)
      .replace(/%$/, "")
      .replace(/^[-+]?(R\$)?[-+]?/i, "");
    if (!/^[\d.,]+$/.test(digits)) continue;
    dot ||= DOT_DECIMAL.test(digits);
    comma ||= COMMA_DECIMAL.test(digits);
  }
  return dot === comma ? null : dot ? "." : ",";
}

// O separador de uma coluna, sem montar o perfil da planilha (que é lento). Em dúvida, as outras colunas decidem.
export function columnDecimal(rows: string[][], index: number): Decimal | null {
  const cellsOf = (col: number) => new Set(rows.map((row) => row[col] ?? ""));
  const cells = cellsOf(index);
  const own = detectDecimal(cells);
  if (own || ![...cells].some((cell) => /\d[.,]\d{3}(?!\d)/.test(cell)))
    return own;
  const styles = new Set(
    (rows[0] ?? []).map((_, col) => detectDecimal(cellsOf(col))),
  );
  styles.delete(null);
  return styles.size === 1 ? [...styles][0] : null;
}

const NUMBER = /^([-+])?(?:R\$)?([-+])?(\d[\d.,]*)$/i; // "-R$ 5" ou "R$ -5"

// "1.249,90" e "1249.90" viram 1249.9. Devolve null se não for número.
// shortcut: "1.249" vira 1249 (milhar BR), nunca 1,249. Dinheiro costuma ter 2 casas; revisar se aparecer coluna com 3 casas.
// decimal: quando se sabe qual é o separador decimal da coluna (ver detectDecimal), a dúvida some.
export function parseNumberBR(
  raw: string,
  decimal: Decimal | null = null,
): number | null {
  const match = NUMBER.exec(signed(raw));
  if (!match || (match[1] && match[2])) return null;
  const digits = match[3];
  const lastDot = digits.lastIndexOf(".");
  const lastComma = digits.lastIndexOf(",");
  let normalized: string;
  if (
    decimal === "." &&
    /^\d{1,3}(,\d{3})*(\.\d*)?$|^\d+(\.\d*)?$/.test(digits)
  ) {
    normalized = digits.replaceAll(",", "");
  } else if (lastDot >= 0 && lastComma >= 0) {
    // O último separador é o decimal; o outro é de milhar.
    const [decimal, thousands] = lastDot > lastComma ? [".", ","] : [",", "."];
    normalized = digits.replaceAll(thousands, "").replace(decimal, ".");
  } else if (lastComma >= 0) {
    normalized = digits.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(digits)) {
    normalized = digits.replaceAll(".", "");
  } else {
    normalized = digits;
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;
  return (match[1] ?? match[2]) === "-" ? -value : value;
}

const TIME = String.raw`(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?`;
const DATE_BR = new RegExp(String.raw`^(\d{1,2})\/(\d{1,2})\/(\d{4})${TIME}$`);
// Formato ISO, comum em sistemas e exportações: o ano vem primeiro, então não há confusão com mm/dd.
const DATE_ISO = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})${TIME}$`);

// "dd/mm/aaaa" (nunca mm/dd) ou "aaaa-mm-dd", com ou sem "hh:mm". Devolve a data em UTC, ou null se for inválida.
export function parseDateBR(raw: string): Date | null {
  const text = raw.trim();
  const br = DATE_BR.exec(text);
  const match = br ?? DATE_ISO.exec(text);
  if (!match) return null;
  const parts = match
    .slice(1)
    .map((part) => (part === undefined ? 0 : Number(part)));
  const [day, month, year] = br
    ? [parts[0], parts[1], parts[2]]
    : [parts[2], parts[1], parts[0]];
  const [hour, minute, second] = parts.slice(3);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  // O JavaScript "corrige" datas impossíveis (31/02 vira 03/03): aqui elas são recusadas.
  const valid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    hour < 24 &&
    minute < 60 &&
    second < 60;
  return valid ? date : null;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function formatDateBR(date: Date): string {
  return `${pad2(date.getUTCDate())}/${pad2(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
}
