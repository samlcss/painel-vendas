import { byChannel, type SaleLine, totals } from "./vendas.ts";

// Funções puras da comparação entre o arquivo atual e o anterior. Nada de tela aqui.
// Dinheiro em reais na entrada e na saída; as contas são feitas em centavos (inteiros).

const cents = (reais: number) => Math.round(reais * 100);

export interface Delta {
  current: number;
  previous: number;
  diff: number; // atual - anterior
  pct: number | null; // em %, 1 casa; null quando o anterior é zero (não dá para dividir)
}

export function delta(current: number, previous: number): Delta {
  const c = cents(current);
  const p = cents(previous);
  return {
    current,
    previous,
    diff: (c - p) / 100,
    pct: p === 0 ? null : Math.round(((c - p) / Math.abs(p)) * 1000) / 10,
  };
}

export function compareTotals(current: SaleLine[], previous: SaleLine[]) {
  const a = totals(current);
  const b = totals(previous);
  return {
    total: delta(a.total, b.total),
    orders: delta(a.orders, b.orders),
    averageTicket: delta(a.averageTicket, b.averageTicket),
  };
}

const MS_PER_DAY = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / MS_PER_DAY;

// Soma por "dia do período": o 1º dia de cada período é o dia 1 (compara 1º com 1º, 2º com 2º...).
// `start` é o início real do período (aaaa-mm-dd). Sem ele, vale a primeira venda que sobrou, o que
// desloca tudo quando os primeiros dias só tinham vendas canceladas.
// Dia sem venda vira zero, senão os dois arquivos sairiam deslocados.
function sumByPeriodDay(lines: SaleLine[], start?: string): number[] {
  if (lines.length === 0) return [];
  // Laço, não Math.min(...lista): com centenas de milhares de linhas o spread estoura a pilha.
  let first = Number.POSITIVE_INFINITY;
  for (const l of lines) first = Math.min(first, dayNumber(l.day));
  const origin =
    start === undefined ? first : Math.min(first, dayNumber(start));
  const sums: number[] = [];
  for (const l of lines) {
    const i = dayNumber(l.day) - origin;
    sums[i] = (sums[i] ?? 0) + l.cents;
  }
  return Array.from(sums, (n) => n ?? 0);
}

export function alignByPeriod(
  current: SaleLine[],
  previous: SaleLine[],
  starts: { current?: string; previous?: string } = {},
) {
  const a = sumByPeriodDay(current, starts.current);
  const b = sumByPeriodDay(previous, starts.previous);
  const length = Math.max(a.length, b.length);
  const at = (list: number[], i: number) => (list[i] ?? 0) / 100;
  return {
    labels: Array.from({ length }, (_, i) => String(i + 1)),
    current: Array.from({ length }, (_, i) => at(a, i)),
    previous: Array.from({ length }, (_, i) => at(b, i)),
  };
}

export interface ChannelPair {
  channel: string;
  current: number;
  previous: number;
}

// Canais dos dois arquivos juntos, do maior para o menor (pelo maior dos dois lados).
// Acima de `max`, o resto soma numa linha "Outros (N canais)" sempre por último.
export function compareChannels(
  current: SaleLine[],
  previous: SaleLine[],
  max: number,
): { rows: ChannelPair[]; hidden: number } {
  const map = new Map<string, ChannelPair>();
  const add = (lines: SaleLine[], side: "current" | "previous") => {
    for (const { channel, total } of byChannel(lines)) {
      const row = map.get(channel) ?? { channel, current: 0, previous: 0 };
      row[side] = total;
      map.set(channel, row);
    }
  };
  add(current, "current");
  add(previous, "previous");
  const rows = [...map.values()].sort(
    (x, y) =>
      Math.max(y.current, y.previous) - Math.max(x.current, x.previous) ||
      x.channel.localeCompare(y.channel),
  );
  if (rows.length <= max) return { rows, hidden: 0 };
  const rest = rows.slice(max);
  const sum = (side: "current" | "previous") =>
    rest.reduce((s, r) => s + cents(r[side]), 0) / 100;
  return {
    rows: [
      ...rows.slice(0, max),
      {
        channel: `Outros (${rest.length} canais)`,
        current: sum("current"),
        previous: sum("previous"),
      },
    ],
    hidden: rest.length,
  };
}
