import { FIELDS, type FieldKey, type Mapping } from "./campos.ts";

// Minúsculas, sem acento, só letras e números separados por "_": "Data Emissão" → "data_emissao".
export const normalizeName = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

// exact: nomes completos, os primeiros valem mais. tokens: palavra solta dentro do nome ("valor_liquido_total").
const NAMES: Record<FieldKey, { exact: string[]; tokens: string[] }> = {
  date: {
    exact: [
      "data",
      "dt_emissao",
      "data_emissao",
      "data_venda",
      "dt_venda",
      "data_pedido",
      "dt_pedido",
      "emissao",
    ],
    tokens: ["data", "dt", "emissao"],
  },
  value: {
    exact: [
      "valor_total",
      "vlr_total",
      "vl_total",
      "valor",
      "vlr",
      "total",
      "valor_venda",
      "vlr_venda",
      "valor_liquido",
      "vlr_liquido",
    ],
    tokens: ["valor", "vlr", "total"],
  },
  channel: {
    exact: ["canal", "canal_venda", "canal_de_venda", "origem"],
    tokens: ["canal", "origem"],
  },
  order: {
    exact: [
      "pedido",
      "num_pedido",
      "numero_pedido",
      "nro_pedido",
      "nr_pedido",
      "n_pedido",
      "cod_pedido",
      "id_pedido",
    ],
    tokens: ["pedido"],
  },
  type: {
    exact: [
      "tipo",
      "tipo_operacao",
      "tipo_venda",
      "tipo_pedido",
      "operacao",
      "tp_operacao",
    ],
    tokens: ["tipo", "operacao"],
  },
  segment: {
    exact: ["segmento", "seg", "segmento_cliente", "tipo_cliente"],
    tokens: ["segmento", "seg"],
  },
  status: {
    exact: ["status", "situacao", "status_pedido", "situacao_pedido", "sit"],
    tokens: ["status", "situacao"],
  },
};

const TOKEN_SCORE = 30;
// "total" também aparece em "qtd_total": pesa menos que "valor".
const WEAK_TOKENS = new Set(["total"]);
const WEAK_SCORE = 10;

function score(field: FieldKey, columnName: string): number {
  const name = normalizeName(columnName);
  const { exact, tokens } = NAMES[field];
  const position = exact.indexOf(name);
  if (position >= 0) return 100 - position;
  const found = name.split("_").filter((part) => tokens.includes(part));
  if (found.length === 0) return 0;
  return found.every((part) => WEAK_TOKENS.has(part))
    ? WEAK_SCORE
    : TOKEN_SCORE;
}

// Sugere uma coluna para cada campo. Cada coluna é sugerida no máximo uma vez:
// as melhores combinações escolhem primeiro. Sem nome parecido, o campo fica vazio.
export function suggestMapping(header: string[]): Mapping {
  const mapping: Mapping = {
    date: null,
    value: null,
    channel: null,
    order: null,
    type: null,
    segment: null,
    status: null,
  };
  const candidates: { field: FieldKey; col: number; score: number }[] = [];
  for (const { key } of FIELDS) {
    header.forEach((name, col) => {
      const s = score(key, name);
      if (s > 0) candidates.push({ field: key, col, score: s });
    });
  }
  candidates.sort((a, b) => b.score - a.score || a.col - b.col);
  const usedColumns = new Set<number>();
  for (const { field, col } of candidates) {
    if (mapping[field] !== null || usedColumns.has(col)) continue;
    mapping[field] = col;
    usedColumns.add(col);
  }
  return mapping;
}
