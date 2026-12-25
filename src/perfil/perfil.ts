import {
  type Decimal,
  detectDecimal,
  parseDateBR,
  parseNumberBR,
} from "../leitura/valores.ts";
import { normalizeName } from "../mapeamento/sugerir.ts";

// Descobre o que é cada coluna, pelo nome e pelo conteúdo. É a base de tudo que o painel decide.
// date: data | sum: número que se soma | avg: número que pede média (preço, nota)
// category: poucos valores que se repetem | text: o resto (nomes, códigos), só aparece na tabela
export const ROLES = ["date", "sum", "avg", "category", "text"] as const;
export type Role = (typeof ROLES)[number];

export interface Column {
  index: number; // posição no arquivo: nome pode faltar ou se repetir
  name: string; // já arrumado para a tela
  role: Role;
  money: boolean; // mostra em R$
  percent: boolean; // as células têm "%"
  decimal: Decimal | null; // separador decimal usado na leitura (null: em dúvida, vale o brasileiro)
  distinct: number;
  empty: number;
  unreadable: number; // células que não são data ou número numa coluna de data ou número
  ordered: boolean; // categoria com ordem própria (meses, anos)
  clock: boolean; // categoria de horas do dia ("10:30"): agrupa por hora cheia
  yesNo: boolean; // categoria só com respostas de sim ou não
  code: boolean; // número que identifica (id, CEP): não serve nem para agrupar
  numbers?: (number | null)[]; // sum e avg: valor de cada linha
  days?: string[]; // date: aaaa-mm-dd de cada linha ("" se não for data)
}

const MOSTLY = 0.9; // 9 em cada 10 células preenchidas precisam concordar com o tipo
const FEW = 30; // até aqui é categoria mesmo sem repetir (ex.: 12 meses)
const LONG_TEXT = 60;

// Traço e erros do Excel (#N/D, #DIV/0!) contam como célula vazia.
export const isBlank = (cell: string) =>
  cell === "" || /^(?:-|#N\/[AD]|#[A-Z]+(?:\/0)?[!?])$/i.test(cell);

const WORDS = {
  code: /^(id|cod|codigo|cpf|cnpj|cep|rg|telefone|fone|celular|whatsapp|pedido|matricula|ean|sku|nf|nfe|protocolo|chave|ddd|latitude|longitude|lat|lng)$/,
  codeStart:
    /^(os|num|numero|nro|ordem_(de_)?servico)$|^(num|numero|nro|nr|n|nota)_(d[aeo]_)?(fiscal|nota|pedido|nf|nfe|serie|documento|os|ordem|venda)(_|$)/,
  // "id" manda em qualquer lugar do nome; "pedido" só se nada antes disser que é um valor.
  strongCode: /^(id|cod|codigo)$/,
  amount:
    /^(valor|valores|vlr|vl|preco|receita|faturamento|custo|despesa|gasto|lucro|pagamento|comissao|total|subtotal|qtd|qtde|quantidade|desconto|frete|imposto|peso|taxa|margem|media)$/,
  average:
    /^(preco|unitario|unit|nota|notas|media|medio|taxa|pct|percentual|perc|percent|porcentagem|idade|temperatura|aliquota|margem|score|avaliacao|rating|satisfacao|nps|pressao|prazo|altura|frequencia|indice)$/,
  money:
    /^(valor|valores|vlr|vl|preco|receita|receitas|faturamento|custo|custos|despesa|despesas|gasto|gastos|salario|salarios|lucro|pagamento|mensalidade|comissao)$/,
  notMoney: /^(pct|percentual|perc|percent|porcentagem|taxa|qtd|quantidade)$/,
  // Saldo é uma fotografia do momento: somar os saldos de cada dia não significa nada.
  running: /(^|_)acumulad[oa](_|$)/,
  balance: /(^|_)saldo(_|$)/,
  date: /^(data|dt|dia)(_|$)/,
  duration: /extra|trabalhad|duracao|tempo/,
  // Só como primeira palavra e no singular: "dia" é um dia; "dias" é uma quantidade.
  period:
    /^(ano|semestre|trimestre|bimestre|mes|quinzena|semana|dia|hora)(?!_(extra|trabalhad))(_|$)/,
  // Número que dá nome a um grupo: loja 1, loja 2.
  group:
    /^(loja|filial|turma|setor|equipe|regiao|zona|departamento|sala|lote|parcela)(_|$)/,
};

const PRETTY: Record<string, string> = {
  qtd: "quantidade",
  qtde: "quantidade",
  vlr: "valor",
  vl: "valor",
  dt: "data",
  pct: "%",
  preco: "preço",
  unitario: "unitário",
  media: "média",
  medio: "médio",
  mes: "mês",
  codigo: "código",
  numero: "número",
  situacao: "situação",
  servico: "serviço",
  descricao: "descrição",
  comissao: "comissão",
  salario: "salário",
  ferias: "férias",
  nivel: "nível",
  distancia: "distância",
  historico: "histórico",
  endereco: "endereço",
  regiao: "região",
  municipio: "município",
  area: "área",
  genero: "gênero",
  horario: "horário",
  periodo: "período",
  funcionario: "funcionário",
  usuario: "usuário",
  veiculo: "veículo",
  responsavel: "responsável",
  orcamento: "orçamento",
  producao: "produção",
  avaliacao: "avaliação",
  observacao: "observação",
  observacoes: "observações",
  emissao: "emissão",
  admissao: "admissão",
  devolucao: "devolução",
  operacao: "operação",
  duracao: "duração",
  saida: "saída",
  inicio: "início",
  convenio: "convênio",
  medico: "médico",
  tecnico: "técnico",
  mecanico: "mecânico",
  liquido: "líquido",
  credito: "crédito",
  debito: "débito",
  uf: "UF",
  id: "ID",
  cpf: "CPF",
  cnpj: "CNPJ",
  cep: "CEP",
};

// "preco_unitario" → "Preço unitario". Nome já escrito por gente ("Preço Unitário") fica como está.
export function prettyName(raw: string, index: number): string {
  const name = raw.trim();
  if (name === "") return `Coluna ${index + 1}`;
  if (/\s/.test(name)) return name;
  const text = name
    .split("_")
    .filter(Boolean)
    .map((word) => {
      const known = PRETTY[word.toLowerCase()];
      if (known) return known;
      return name.includes("_") ? word.toLowerCase() : word;
    })
    .join(" ");
  return text === "" ? name : text[0].toUpperCase() + text.slice(1);
}

// "Loja", "LOJA" e " loja " são o mesmo grupo.
// toLowerCase e não toLocaleLowerCase: em português o resultado é igual, e em 100 mil linhas é bem mais rápido.
export const groupKey = (cell: string) =>
  cell.trim().replace(/\s+/g, " ").toLowerCase();

// "Sim", "S", "Não", "N", "Verdadeiro"... null: não é resposta de sim ou não.
export function yesOrNo(cell: string): boolean | null {
  const text = normalizeName(cell);
  if (/^(sim|s|verdadeiro|true|yes)$/.test(text)) return true;
  return /^(nao|n|falso|false|no)$/.test(text) ? false : null;
}

// Sozinho, "Sim" não diz nada na tela. Na coluna "Compareceu": "Sim" → "Compareceu", "Não" → "Não compareceu".
export function groupLabel({ name, yesNo }: Column, cell: string): string {
  const answer = yesNo ? yesOrNo(cell) : null;
  if (answer === null) return cell;
  const title = name.replace(/[\s?]+$/, "");
  if (answer) return title;
  if (/^(não|nao|sem|nunca)\s/i.test(title)) return `${title}: não`; // sem negar duas vezes
  // Sigla fica como está: "Não PCD".
  return `Não ${/^.\p{Lu}/u.test(title) ? title : title[0].toLowerCase() + title.slice(1)}`;
}

const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const MONTH_NAME =
  /^(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:eiro|ereiro|co|il|o|ho|sto|embro|ubro)?(?:_(?:de_)?(\d{4}|\d{2}))?$/;

const fullYear = (text = "0") =>
  text.length === 2 ? 2000 + Number(text) : Number(text);

// "10:30", "10:30:00", "8h" ou "8h30" → 10 ou 8. null: não é uma hora do dia.
const CLOCK = /^([01]?\d|2[0-3])(?::[0-5]\d(?::[0-5]\d)?|h(?:[0-5]\d)?)$/i;
export function clockHour(cell: string): number | null {
  const match = CLOCK.exec(cell.trim());
  return match ? Number(match[1]) : null;
}

// Posição no tempo de "março", "mar/26", "03/2026", "2026-03" ou de um número (ano, mês). null: não é.
export function timeOrder(value: string): number | null {
  const hour = clockHour(value);
  if (hour !== null) return hour;
  const text = normalizeName(value);
  const named = MONTH_NAME.exec(text);
  if (named) {
    return fullYear(named[2]) * 12 + MONTHS.indexOf(named[1]);
  }
  const numeric = /^(\d{1,2})_(\d{4})$/.exec(text);
  if (numeric) return Number(numeric[2]) * 12 + Number(numeric[1]) - 1;
  const iso = /^(\d{4})_(\d{1,2})$/.exec(text);
  if (iso) return Number(iso[1]) * 12 + Number(iso[2]) - 1;
  return /^\d{1,4}$/.test(text) ? Number(text) : null;
}

// Valores se repetem muito numa planilha: cada texto diferente é lido uma vez só.
function memo<T>(read: (cell: string) => T): (cell: string) => T {
  const known = new Map<string, T>();
  return (cell) => {
    let value = known.get(cell);
    if (value === undefined) {
      value = read(cell);
      known.set(cell, value);
    }
    return value;
  };
}

interface Scan {
  cells: string[]; // sem espaços nas pontas; vazias viram ""
  filled: string[];
  distinct: Set<string>;
  decimal: Decimal | null;
  day: (cell: string) => string; // aaaa-mm-dd, ou "" se não for data
  number: (cell: string) => number | null;
}

function scan(rows: string[][], index: number): Scan {
  const cells = rows.map((row) => {
    const cell = (row[index] ?? "").trim();
    return isBlank(cell) ? "" : cell;
  });
  const filled = cells.filter((cell) => cell !== "");
  const unique = new Set(filled);
  const scanned: Scan = {
    cells,
    filled,
    distinct: new Set([...unique].map(groupKey)),
    decimal: detectDecimal(unique),
    day: memo((cell) => parseDateBR(cell)?.toISOString().slice(0, 10) ?? ""),
    // Só é chamada depois que o separador decimal da coluna está decidido.
    number: memo((cell) =>
      parseNumberBR(cell.replace(/%\s*$/, ""), scanned.decimal),
    ),
  };
  return scanned;
}

const mostly = (cells: string[], test: (cell: string) => boolean) => {
  // Amostra espalhada antes: não vale ler 100 mil datas numa coluna de nomes.
  const step = Math.max(1, Math.floor(cells.length / 200));
  const sample = cells.filter((_, i) => i % step === 0);
  const share = (list: string[]) => list.filter(test).length / list.length;
  return (
    cells.length > 0 && share(sample) >= MOSTLY / 2 && share(cells) >= MOSTLY
  );
};

function isCode(tokens: string[], name: string, filled: string[]): boolean {
  // "valor_pedido" é dinheiro; "id_pagamento" e "pedido" são códigos.
  const known = tokens.find((t) => WORDS.code.test(t) || WORDS.amount.test(t));
  const named =
    WORDS.codeStart.test(name) ||
    tokens.some((t) => WORDS.strongCode.test(t)) ||
    (known !== undefined && WORDS.code.test(known));
  // "PED-001" tem número e não tem espaço. "status_pedido" com "pago" e "aberto" não é código.
  if (named && mostly(filled, (cell) => /^\S*\d\S*$/.test(cell))) return true;
  if (!mostly(filled, (cell) => /^[\d.,\-/() ]+$/.test(cell))) return false;
  if (named) return true;
  if (!filled.every((cell) => /^\d+$/.test(cell))) return false;
  if (filled.some((cell) => /^0\d+$/.test(cell))) return true; // 00123
  // "nota" de aluno vai até 100; acima disso é nota fiscal.
  if (tokens.includes("nota") && filled.some((cell) => Number(cell) > 100))
    return true;
  // 1, 2, 3, 4...: é só a contagem das linhas.
  return (
    filled.length > 2 &&
    filled.every((cell, i) => Number(cell) === Number(filled[0]) + i)
  );
}

const isClock = (name: string, filled: string[]) =>
  !WORDS.duration.test(name) &&
  mostly(filled, (cell) => clockHour(cell) !== null);

function guessRole(
  name: string,
  scanned: Scan,
  hasDate: boolean,
): Pick<Column, "role" | "code"> {
  const { filled, distinct } = scanned;
  const tokens = name.split("_");
  const as = (role: Role, code = false) => ({ role, code });
  if (filled.length === 0) return as("text");
  if (mostly(filled, (cell) => scanned.day(cell) !== "")) return as("date");
  const isPeriod = (cell: string) => {
    const n = Number(cell);
    return (
      Number.isInteger(n) && ((n >= 0 && n <= 53) || (n >= 1900 && n < 2101))
    );
  };
  if (WORDS.period.test(name) && filled.every(isPeriod)) return as("category");
  if (isClock(name, filled)) return as("category");
  const repeats = distinct.size <= FEW || distinct.size <= filled.length / 2;
  if (WORDS.group.test(name) && filled.every((cell) => /^\d+$/.test(cell)))
    return as(repeats ? "category" : "text", !repeats);
  if (isCode(tokens, name, filled)) return as("text", true);
  if (mostly(filled, (cell) => scanned.number(cell) !== null)) {
    // Com data, "saldo" é o de cada dia; sem data (estoque), é a quantidade de cada item.
    if (WORDS.running.test(name) || (hasDate && WORDS.balance.test(name)))
      return as("avg");
    const total = tokens.includes("total");
    const average =
      filled.some((cell) => cell.endsWith("%")) ||
      tokens.some((t) => WORDS.average.test(t));
    return as(average && !total ? "avg" : "sum");
  }
  const long =
    filled.reduce((sum, cell) => sum + cell.length, 0) / filled.length >
    LONG_TEXT;
  return as(repeats && !long ? "category" : "text");
}

// overrides: o que a pessoa corrigiu em "Ajustar" (posição da coluna → papel).
export function profileColumns(
  header: string[],
  rows: string[][],
  overrides: ReadonlyMap<number, Role> = new Map(),
): Column[] {
  const names = header.map(normalizeName);
  const hasPrice = names.some((name) =>
    name.split("_").some((t) => WORDS.money.test(t)),
  );
  const hasDate = names.some((name) => WORDS.date.test(name));
  const scans = header.map((_, index) => scan(rows, index));
  // Coluna em dúvida ("1.249") segue as outras do mesmo arquivo, se elas concordam entre si.
  const styles = new Set(scans.map((s) => s.decimal).filter(Boolean));
  const fileDecimal = styles.size === 1 ? [...styles][0] : null;

  return header.map((raw, index) => {
    const scanned = scans[index];
    scanned.decimal ??= fileDecimal;
    const { cells, filled, distinct } = scanned;
    const guess = guessRole(names[index], scanned, hasDate);
    const role = overrides.get(index) ?? guess.role;
    const tokens = names[index].split("_");
    const percent = filled.some((cell) => cell.endsWith("%"));
    const clock = role === "category" && isClock(names[index], filled);
    const column: Column = {
      index,
      name: prettyName(raw, index),
      role,
      percent,
      money:
        (role === "sum" || role === "avg") &&
        !percent &&
        !tokens.some((t) => WORDS.notMoney.test(t)) &&
        (tokens.some((t) => WORDS.money.test(t)) ||
          (names[index] === "total" && hasPrice) ||
          filled.some((cell) => /^[-(]?\s*R\$/i.test(cell))),
      decimal: scanned.decimal,
      distinct: distinct.size,
      empty: cells.length - filled.length,
      unreadable: 0,
      ordered:
        role === "category" &&
        distinct.size > 1 &&
        (clock ||
          [...distinct].every(
            (v) => timeOrder(v) !== null && !/^\d+$/.test(v),
          ) ||
          (WORDS.period.test(names[index]) &&
            [...distinct].every((v) => timeOrder(v) !== null))),
      clock,
      yesNo:
        role === "category" &&
        distinct.size > 0 &&
        [...distinct].every((value) => yesOrNo(value) !== null),
      code: guess.code,
    };
    if (role === "sum" || role === "avg") {
      column.numbers = cells.map(scanned.number);
      column.unreadable =
        filled.length - column.numbers.filter((n) => n !== null).length;
    } else if (role === "date") {
      column.days = cells.map(scanned.day);
      column.unreadable = filled.length - column.days.filter(Boolean).length;
    }
    return column;
  });
}
