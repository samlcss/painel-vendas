import { parseDateBR, parseNumberBR } from "../leitura/valores.ts";
import { FIELDS, type Mapping } from "./campos.ts";

const SAMPLE = 200;
const MIN_VALID = 0.5;

const CHECKS = [
  { key: "date", parse: parseDateBR, what: "datas (dd/mm/aaaa ou aaaa-mm-dd)" },
  { key: "value", parse: parseNumberBR, what: "números" },
] as const;

// Devolve a mensagem para a pessoa, ou null se o mapeamento está bom.
// Pegar uma coluna errada aqui evita um painel com números errados depois.
export function validateMapping(
  mapping: Mapping,
  header: string[],
  rows: string[][],
): string | null {
  const nameOf = (col: number) => header[col] || `coluna ${col + 1}`;

  for (const { key, label, required } of FIELDS) {
    if (required && mapping[key] === null)
      return `Escolha a coluna de ${label}.`;
  }

  const usedBy = new Map<number, string>();
  for (const { key, label } of FIELDS) {
    const col = mapping[key];
    if (col === null) continue;
    const other = usedBy.get(col);
    if (other) {
      return `A coluna "${nameOf(col)}" foi escolhida para ${other} e para ${label}. Cada campo precisa de uma coluna diferente.`;
    }
    usedBy.set(col, label);
  }

  for (const { key, parse, what } of CHECKS) {
    const col = mapping[key] as number; // já conferido como obrigatório acima
    // Até SAMPLE células preenchidas, andando pelo arquivo: o começo pode estar vazio nesta coluna.
    const filled: string[] = [];
    for (const row of rows) {
      if (row[col].trim() !== "") filled.push(row[col]);
      if (filled.length >= SAMPLE) break;
    }
    const valid = filled.filter((cell) => parse(cell) !== null).length;
    if (filled.length === 0 || valid / filled.length < MIN_VALID) {
      const percent =
        filled.length === 0 ? 0 : Math.round((valid / filled.length) * 100);
      const label = FIELDS.find((field) => field.key === key)?.label;
      return `Na coluna "${nameOf(col)}" só ${percent}% dos valores parecem ${what}. Confira se é a coluna de ${label}.`;
    }
  }
  return null;
}
