import { describe, expect, it } from "vitest";
import {
  alignByPeriod,
  compareChannels,
  compareTotals,
  delta,
} from "../src/calculos/comparar.ts";
import type { SaleLine } from "../src/calculos/vendas.ts";

const line = (
  day: string,
  cents: number,
  channel = "LOJA",
  order: string | null = null,
): SaleLine => ({
  day,
  cents,
  channel,
  segment: "",
  order,
  rental: false,
});

describe("delta (variação entre atual e anterior)", () => {
  // Conferido à mão: 350 contra 250 = +100,00 = +40%.
  it("calcula a diferença em reais e em porcentagem", () => {
    expect(delta(350, 250)).toEqual({
      current: 350,
      previous: 250,
      diff: 100,
      pct: 40,
    });
  });
  it("queda: diferença e porcentagem negativas", () => {
    // 200 contra 250 = -50,00 = -20%
    expect(delta(200, 250)).toMatchObject({ diff: -50, pct: -20 });
  });
  it("arredonda a porcentagem em uma casa", () => {
    // 100 contra 300 = -66,666...% → -66,7
    expect(delta(100, 300).pct).toBe(-66.7);
  });
  it("anterior zero: sem porcentagem (não dá para dividir por zero)", () => {
    expect(delta(50, 0)).toMatchObject({ diff: 50, pct: null });
    expect(delta(0, 0)).toMatchObject({ diff: 0, pct: null });
  });
  it("soma de centavos sem erro de ponto flutuante", () => {
    // 0,30 - 0,10 em número comum dá 0.19999999999999998
    expect(delta(0.3, 0.1).diff).toBe(0.2);
  });
  it("anterior negativo (estorno): a porcentagem usa o valor absoluto", () => {
    // de -100 para 50: subiu 150, sobre |-100| = +150%
    expect(delta(50, -100)).toMatchObject({ diff: 150, pct: 150 });
  });
});

describe("compareTotals", () => {
  // atual: pedido 1 (100,00 + 50,00) e pedido 2 (200,00) = 350,00 em 2 pedidos → ticket 175,00
  // anterior: pedido 9 (250,00) = 250,00 em 1 pedido → ticket 250,00
  const current = [
    line("2026-12-05", 10000, "LOJA", "1"),
    line("2026-12-05", 5000, "LOJA", "1"),
    line("2026-12-06", 20000, "REVENDA", "2"),
  ];
  const previous = [line("2026-11-03", 25000, "LOJA", "9")];
  it("faturamento, pedidos distintos e ticket médio dos dois lados", () => {
    const result = compareTotals(current, previous);
    expect(result.total).toMatchObject({
      current: 350,
      previous: 250,
      diff: 100,
      pct: 40,
    });
    expect(result.orders).toMatchObject({
      current: 2,
      previous: 1,
      diff: 1,
      pct: 100,
    });
    expect(result.averageTicket).toMatchObject({
      current: 175,
      previous: 250,
      diff: -75,
      pct: -30,
    });
  });
  it("lado vazio vira zero", () => {
    const result = compareTotals(current, []);
    expect(result.total).toMatchObject({ previous: 0, pct: null });
    expect(result.averageTicket.previous).toBe(0);
  });
});

describe("alignByPeriod (dia 1, dia 2... de cada período)", () => {
  it("alinha pelo começo de cada período, mesmo com datas diferentes", () => {
    // atual começa em 05/12: dia 1 = 05/12 (100), dia 2 = 06/12 (250)
    // anterior começa em 03/11: dia 1 = 03/11 (200), dia 2 = 04/11 (50)
    const result = alignByPeriod(
      [line("2026-12-05", 10000), line("2026-12-06", 25000)],
      [line("2026-11-03", 20000), line("2026-11-04", 5000)],
    );
    expect(result.labels).toEqual(["1", "2"]);
    expect(result.current).toEqual([100, 250]);
    expect(result.previous).toEqual([200, 50]);
  });
  it("dia sem venda no meio vira zero e vendas do mesmo dia se somam", () => {
    // atual: dia 1 (05/12) = 10,00 + 5,00; dia 3 (07/12) = 1,00; dia 2 sem venda
    const result = alignByPeriod(
      [
        line("2026-12-05", 1000),
        line("2026-12-05", 500),
        line("2026-12-07", 100),
      ],
      [line("2026-11-01", 700)],
    );
    expect(result.labels).toEqual(["1", "2", "3"]);
    expect(result.current).toEqual([15, 0, 1]);
    expect(result.previous).toEqual([7, 0, 0]);
  });
  it("períodos de tamanhos diferentes: o menor completa com zero", () => {
    const result = alignByPeriod(
      [line("2026-12-01", 100)],
      [line("2026-11-30", 100), line("2026-12-02", 300)], // vira dia 1 e dia 3 (cruza o mês)
    );
    expect(result.labels).toEqual(["1", "2", "3"]);
    expect(result.previous).toEqual([1, 0, 3]);
    expect(result.current).toEqual([1, 0, 0]);
  });
  it("sem nenhuma venda: listas vazias", () => {
    expect(alignByPeriod([], [])).toEqual({
      labels: [],
      current: [],
      previous: [],
    });
  });
  it("só um lado tem venda: o outro fica com zeros", () => {
    const result = alignByPeriod(
      [],
      [line("2026-11-03", 100), line("2026-11-04", 200)],
    );
    expect(result.current).toEqual([0, 0]);
    expect(result.previous).toEqual([1, 2]);
  });
});

describe("alignByPeriod: início real do período", () => {
  it("dia 1 é o início informado, mesmo que os primeiros dias não tenham venda (ex.: só cancelados)", () => {
    // período atual começa em 05/12, mas a única venda que sobrou é de 06/12 (250,00): dia 1 = 0, dia 2 = 250
    const result = alignByPeriod(
      [line("2026-12-06", 25000)],
      [line("2026-11-03", 20000)],
      { current: "2026-12-05", previous: "2026-11-03" },
    );
    expect(result.labels).toEqual(["1", "2"]);
    expect(result.current).toEqual([0, 250]);
    expect(result.previous).toEqual([200, 0]);
  });
  it("início informado depois da primeira venda não gera dia negativo", () => {
    const result = alignByPeriod([line("2026-12-05", 100)], [], {
      current: "2026-12-10",
    });
    expect(result.labels).toEqual(["1"]);
    expect(result.current).toEqual([1]);
  });
  it("sem início informado: começa na primeira venda (como antes)", () => {
    const result = alignByPeriod([line("2026-12-06", 100)], []);
    expect(result.current).toEqual([1]);
  });
  it("aguenta 300 mil linhas (o limite do arquivo é 500 mil)", () => {
    const many = Array.from({ length: 300_000 }, (_, i) =>
      line(`2026-12-${String((i % 28) + 1).padStart(2, "0")}`, 100),
    );
    const result = alignByPeriod(many, many);
    expect(result.labels).toHaveLength(28);
    expect(result.current[0]).toBe(Math.ceil(300_000 / 28) * 1);
  });
});

describe("compareChannels", () => {
  const current = [
    line("2026-12-05", 30000, "LOJA"),
    line("2026-12-05", 10000, "REVENDA"),
    line("2026-12-06", 5000, "SITE"),
  ];
  const previous = [
    line("2026-11-03", 20000, "LOJA"),
    line("2026-11-03", 40000, "REVENDA"),
    line("2026-11-04", 1000, "OUTLET"),
  ];
  it("junta os canais dos dois arquivos, do maior para o menor (pelo maior dos dois lados)", () => {
    const { rows, hidden } = compareChannels(current, previous, 10);
    // REVENDA: 100 x 400 → 400; LOJA: 300 x 200 → 300; SITE: 50 x 0 → 50; OUTLET: 0 x 10 → 10
    expect(rows.map((r) => r.channel)).toEqual([
      "REVENDA",
      "LOJA",
      "SITE",
      "OUTLET",
    ]);
    expect(rows[0]).toEqual({
      channel: "REVENDA",
      current: 100,
      previous: 400,
    });
    expect(rows[2]).toEqual({ channel: "SITE", current: 50, previous: 0 });
    expect(rows[3]).toEqual({ channel: "OUTLET", current: 0, previous: 10 });
    expect(hidden).toBe(0);
  });
  it("acima do limite: o resto soma em Outros, sem perder centavo", () => {
    const { rows, hidden } = compareChannels(current, previous, 2);
    expect(rows.map((r) => r.channel)).toEqual([
      "REVENDA",
      "LOJA",
      "Outros (2 canais)",
    ]);
    // SITE (50 x 0) + OUTLET (0 x 10)
    expect(rows[2]).toEqual({
      channel: "Outros (2 canais)",
      current: 50,
      previous: 10,
    });
    expect(hidden).toBe(2);
  });
  it("empate no valor: ordem alfabética (resultado sempre igual)", () => {
    const { rows } = compareChannels(
      [line("2026-12-01", 100, "B"), line("2026-12-01", 100, "A")],
      [],
      10,
    );
    expect(rows.map((r) => r.channel)).toEqual(["A", "B"]);
  });
});
