import { normalizeName } from "../mapeamento/sugerir.ts";
import { type Column, isBlank, timeOrder } from "./perfil.ts";

export interface Table {
  header: string[];
  rows: string[][];
}

const MIN_PERIODS = 3; // "Maio" sozinho pode ser outra coisa
const MAX_CELLS = 500_000; // acima disso, abrir as linhas pesaria demais: fica como veio

// "Jan", "março/2026", "2026-01-01" (mês digitado como data no Excel). null: não é um mês.
function monthLabel(name: string): string | null {
  const iso = /^(\d{4})-(\d{2})-01$/.exec(name);
  if (iso) return `${iso[2]}/${iso[1]}`;
  const br = /^01\/(\d{2})\/(\d{4})$/.exec(name);
  if (br) return `${br[1]}/${br[2]}`;
  return !/^\d+$/.test(name) && timeOrder(name) !== null ? name : null;
}
const yearLabel = (name: string) => (/^(19|20)\d{2}$/.test(name) ? name : null);

// Planilha com um mês (ou ano) por coluna vira uma linha por mês: assim dá para somar tudo e
// desenhar a evolução. null: a planilha não é desse tipo.
//   Loja | Jan | Fev        Loja | Mês | Total
//   Sul  | 10  | 20    →    Sul  | Jan | 10
//                           Sul  | Fev | 20
export function unpivotPeriods(
  { header, rows }: Table,
  columns: Column[],
): Table | null {
  for (const [title, labelOf] of [
    ["Mês", monthLabel],
    ["Ano", yearLabel],
  ] as const) {
    const periods = columns.flatMap(({ index, role, distinct }) => {
      const label = labelOf(header[index].trim());
      // Mês futuro ainda vazio (distinct 0) também conta como coluna de mês.
      return label !== null &&
        (role === "sum" || role === "avg" || distinct === 0)
        ? [{ index, label }]
        : [];
    });
    const labels = new Set(periods.map(({ label }) => normalizeName(label)));
    if (labels.size < MIN_PERIODS || labels.size < periods.length) continue;
    if (rows.length * periods.length > MAX_CELLS) return null;

    const inPeriods = new Set(periods.map(({ index }) => index));
    const isNumber = ({ role }: Column) => role === "sum" || role === "avg";
    const others = columns.filter(
      (column) =>
        !inPeriods.has(column.index) &&
        // A coluna "Total" já é a soma dos meses: contaria em dobro.
        !(
          isNumber(column) &&
          /^(total|soma|media|acumulado)(_|$)/.test(
            normalizeName(header[column.index]),
          )
        ),
    );
    const percent = periods.some(({ index }) => columns[index].percent);
    const opened: string[][] = [];
    for (const row of rows) {
      const filled = periods.filter(
        ({ index }) => !isBlank((row[index] ?? "").trim()),
      );
      (filled.length > 0 ? filled : periods.slice(0, 1)).forEach(
        ({ index, label }, i) => {
          opened.push([
            // Outro número da linha (ex.: meta do ano) entra uma vez só, senão se multiplica pelos meses.
            ...others.map((column) =>
              i > 0 && isNumber(column) ? "" : (row[column.index] ?? ""),
            ),
            label,
            row[index] ?? "",
          ]);
        },
      );
    }
    return {
      header: [
        ...others.map(({ index }) => header[index]),
        title,
        percent ? "Percentual" : "Total",
      ],
      rows: opened,
    };
  }
  return null;
}
