import { parseDateBR, parseNumberBR } from "../leitura/valores.ts";
import type { Mapping } from "../mapeamento/campos.ts";
import { normalizeName } from "../mapeamento/sugerir.ts";

// Funções puras: recebem as linhas do CSV e o mapeamento, devolvem números. Nada de tela aqui.
// Dinheiro é somado em centavos (inteiros) e só vira reais no fim, para 0,10 + 0,20 dar 0,30.

export interface Options {
  cancelledStatuses: string[]; // valores da coluna Status que contam como cancelado
  rentalTypes: string[]; // valores da coluna Tipo que contam como locação
}

export interface SaleLine {
  day: string; // aaaa-mm-dd
  cents: number;
  channel: string;
  segment: string; // "" quando o arquivo não tem coluna de segmento (ou a célula está vazia)
  order: string | null; // null: sem coluna de pedido, cada linha é um pedido
  rental: boolean;
}

export interface Prepared {
  sales: SaleLine[]; // só o que entra nas somas (sem cancelados)
  cancelled: { lines: number; value: number };
  invalidLines: number; // data ou valor ilegível
}

const toReais = (cents: number) => Math.round(cents) / 100;
const NO_CHANNEL = "(sem canal)";
// Célula que não existe (linha curta, campo sem coluna) é tratada como vazia.
const cell = (row: string[], col: number | null) =>
  col === null ? "" : (row[col] ?? "");

export function prepareSales(
  rows: string[][],
  mapping: Mapping,
  options: Options,
): Prepared {
  // Texto vazio nas opções não pode casar com células em branco.
  const toSet = (list: string[]) =>
    new Set(list.map(normalizeName).filter(Boolean));
  const cancelledSet = toSet(options.cancelledStatuses);
  const rentalSet = toSet(options.rentalTypes);
  const { date, value, channel, order, type, status, segment } = mapping;
  const result: Prepared = {
    sales: [],
    cancelled: { lines: 0, value: 0 },
    invalidLines: 0,
  };
  let cancelledCents = 0;

  for (const row of rows) {
    const day = parseDateBR(cell(row, date));
    const amount = parseNumberBR(cell(row, value));
    if (!day || amount === null) {
      result.invalidLines++;
      continue;
    }
    const cents = Math.round(amount * 100);
    if (cancelledSet.has(normalizeName(cell(row, status)))) {
      result.cancelled.lines++;
      cancelledCents += cents;
      continue;
    }
    result.sales.push({
      day: day.toISOString().slice(0, 10),
      cents,
      channel: cell(row, channel).trim() || NO_CHANNEL,
      segment: cell(row, segment).trim(),
      order: order === null ? null : cell(row, order).trim() || null,
      rental: rentalSet.has(normalizeName(cell(row, type))),
    });
  }
  result.cancelled.value = toReais(cancelledCents);
  return result;
}

// Pedido distinto: o mesmo número em várias linhas (um por item) conta uma vez.
// Linha sem número de pedido conta como um pedido próprio.
function countOrders(lines: SaleLine[]): number {
  const seen = new Set<string>();
  let withoutNumber = 0;
  for (const line of lines) {
    if (line.order === null) withoutNumber++;
    else seen.add(line.order);
  }
  return seen.size + withoutNumber;
}

export function totals(lines: SaleLine[]) {
  let salesCents = 0;
  let rentalCents = 0;
  for (const line of lines) {
    if (line.rental) rentalCents += line.cents;
    else salesCents += line.cents;
  }
  const orders = countOrders(lines);
  return {
    total: toReais(salesCents + rentalCents),
    salesValue: toReais(salesCents),
    rentalValue: toReais(rentalCents),
    orders,
    lines: lines.length,
    averageTicket:
      orders === 0 ? 0 : toReais((salesCents + rentalCents) / orders),
  };
}

function groupBy(lines: SaleLine[], keyOf: (line: SaleLine) => string) {
  const groups = new Map<string, SaleLine[]>();
  for (const line of lines) {
    const key = keyOf(line);
    const group = groups.get(key);
    if (group) group.push(line);
    else groups.set(key, [line]);
  }
  return groups;
}

const sumCents = (lines: SaleLine[]) =>
  lines.reduce((sum, line) => sum + line.cents, 0);

// Dias sem venda não aparecem. shortcut: se o gráfico precisar do dia zerado, preencher na etapa 4.
export function byDay(lines: SaleLine[]) {
  return [...groupBy(lines, (line) => line.day)]
    .map(([day, group]) => ({
      day,
      total: toReais(sumCents(group)),
      orders: countOrders(group),
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

// Do maior para o menor. share = fatia do total (0 a 1, 3 casas). Com estornos (valores negativos) a fatia pode sair negativa ou acima de 1: é o que a conta dá.
// shortcut: "Loja" e "LOJA" são canais diferentes aqui; juntar só se o arquivo real misturar.
export function byChannel(lines: SaleLine[]) {
  const groups = [...groupBy(lines, (line) => line.channel)].map(
    ([channel, group]) => ({
      channel,
      cents: sumCents(group),
      orders: countOrders(group),
    }),
  );
  const all = groups.reduce((sum, group) => sum + group.cents, 0);
  return groups
    .map(({ channel, cents, orders }) => ({
      channel,
      total: toReais(cents),
      orders,
      share: all === 0 ? 0 : Math.round((cents / all) * 1000) / 1000,
    }))
    .sort((a, b) => b.total - a.total || a.channel.localeCompare(b.channel));
}

// Valores diferentes de uma coluna, para a pessoa marcar quais são "cancelado" ou "locação".
export function distinctValues(rows: string[][], col: number): string[] {
  const values = new Set<string>();
  for (const row of rows) {
    const text = cell(row, col).trim();
    if (text !== "") values.add(text);
  }
  return [...values].sort((a, b) => a.localeCompare(b));
}

const GUESS = { cancelled: /cancel|estorn/, rental: /locac|aluguel/ } as const;

// Palpite para já vir marcado: valores que parecem cancelado/estornado ou locação/aluguel.
export function matchingValues(
  values: string[],
  kind: keyof typeof GUESS,
): string[] {
  return values.filter((value) => GUESS[kind].test(normalizeName(value)));
}

// Para o painel geral: tira as linhas canceladas e diz quantas eram e quanto valiam.
export function withoutCancelled(
  rows: string[][],
  status: number,
  value: number,
  cancelled: string[],
): { rows: string[][]; lines: number; value: number } {
  const names = new Set(cancelled.map(normalizeName).filter(Boolean));
  let cents = 0;
  const kept = rows.filter((row) => {
    if (!names.has(normalizeName(cell(row, status)))) return true;
    cents += Math.round((parseNumberBR(cell(row, value)) ?? 0) * 100);
    return false;
  });
  return {
    rows: kept,
    lines: rows.length - kept.length,
    value: toReais(cents),
  };
}

// Só as linhas entre os dois dias (aaaa-mm-dd, inclusive). Texto vazio = sem limite.
export function filterByPeriod(
  lines: SaleLine[],
  from: string,
  to: string,
): SaleLine[] {
  return lines.filter(
    (line) =>
      (from === "" || line.day >= from) && (to === "" || line.day <= to),
  );
}

// Para o gráfico: os `max` maiores (a lista já vem do maior para o menor) e o resto somado numa
// barra "Outros (N canais)" sempre por último. Só afeta o que se desenha: os totais não mudam.
export function limitChannels<T extends { channel: string; total: number }>(
  list: T[],
  max: number,
): { items: { channel: string; total: number }[]; hidden: number } {
  if (list.length <= max) return { items: list, hidden: 0 };
  const rest = list.slice(max);
  const cents = rest.reduce(
    (sum, item) => sum + Math.round(item.total * 100),
    0,
  );
  return {
    items: [
      ...list.slice(0, max),
      { channel: `Outros (${rest.length} canais)`, total: toReais(cents) },
    ],
    hidden: rest.length,
  };
}
