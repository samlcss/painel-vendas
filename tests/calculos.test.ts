import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import {
  byChannel,
  byDay,
  distinctValues,
  matchingValues,
  prepareSales,
  totals,
} from "../src/calculos/vendas.ts";
import type { Mapping } from "../src/mapeamento/campos.ts";
import { generateSales, HEADER, toCsv } from "../tools/gerar_amostras.ts";

// Colunas: data, pedido, canal, tipo, status, valor
const mapping: Mapping = {
  date: 0,
  order: 1,
  channel: 2,
  type: 3,
  segment: null,
  status: 4,
  value: 5,
};
const options = { cancelledStatuses: ["cancelado"], rentalTypes: ["locacao"] };

// Conferido à mão:
//  05/12 #1 LOJA    venda   faturado  100,00
//  05/12 #1 LOJA    venda   faturado   50,50   (mesmo pedido, outro item)
//  05/12 #2 REVENDA venda   faturado 1.249,90
//  06/12 #3 LOJA    locacao ativo     340,00
//  06/12 #4 LOJA    venda   cancelado 999,00   (fora das somas)
//  07/12 #5 REVENDA venda   Cancelado  10,00   (maiúscula: também cancelado)
//  xx/12 #6 LOJA    venda   faturado   20,00   (data inválida)
//  08/12 #7 LOJA    venda   faturado   abc     (valor inválido)
const rows = [
  ["05/12/2026", "1", "LOJA", "venda", "faturado", "100,00"],
  ["05/12/2026", "1", "LOJA", "venda", "faturado", "50,50"],
  ["05/12/2026", "2", "REVENDA", "venda", "faturado", "1.249,90"],
  ["06/12/2026", "3", "LOJA", "locacao", "ativo", "340,00"],
  ["06/12/2026", "4", "LOJA", "venda", "cancelado", "999,00"],
  ["07/12/2026", "5", "REVENDA", "venda", "Cancelado", "10,00"],
  ["xx/12/2026", "6", "LOJA", "venda", "faturado", "20,00"],
  ["08/12/2026", "7", "LOJA", "venda", "faturado", "abc"],
];

describe("prepareSales", () => {
  const data = prepareSales(rows, mapping, options);

  it("tira os cancelados das somas e conta o que ficou de fora", () => {
    expect(data.sales).toHaveLength(4);
    expect(data.cancelled).toEqual({ lines: 2, value: 1009 });
  });

  it("separa linhas com data ou valor ilegível", () => {
    expect(data.invalidLines).toBe(2);
  });

  it("sem coluna de status ninguém é cancelado", () => {
    const noStatus = prepareSales(rows, { ...mapping, status: null }, options);
    expect(noStatus.sales).toHaveLength(6);
    expect(noStatus.cancelled.lines).toBe(0);
  });
});

describe("totals", () => {
  const { sales } = prepareSales(rows, mapping, options);

  it("soma valores, separa locações e conta pedidos distintos", () => {
    // 100 + 50,5 + 1249,9 = 1400,40 em vendas; 340 em locações
    expect(totals(sales)).toEqual({
      total: 1740.4,
      salesValue: 1400.4,
      rentalValue: 340,
      orders: 3,
      lines: 4,
      averageTicket: 580.13, // 1740,40 / 3 pedidos
    });
  });

  it("sem coluna de pedido, cada linha é um pedido", () => {
    const { sales: noOrder } = prepareSales(
      rows,
      { ...mapping, order: null },
      options,
    );
    expect(totals(noOrder).orders).toBe(4);
  });

  it("lista vazia dá zeros, sem dividir por zero", () => {
    expect(totals([])).toEqual({
      total: 0,
      salesValue: 0,
      rentalValue: 0,
      orders: 0,
      lines: 0,
      averageTicket: 0,
    });
  });

  it("não acumula erro de centavos", () => {
    const tenths = Array.from({ length: 10 }, () => [
      "05/12/2026",
      "",
      "LOJA",
      "venda",
      "faturado",
      "0,10",
    ]);
    expect(totals(prepareSales(tenths, mapping, options).sales).total).toBe(1);
  });
});

describe("byDay", () => {
  it("soma por dia, em ordem, sem contar o cancelado", () => {
    const { sales } = prepareSales(rows, mapping, options);
    expect(byDay(sales)).toEqual([
      { day: "2026-12-05", total: 1400.4, orders: 2 },
      { day: "2026-12-06", total: 340, orders: 1 },
    ]);
  });

  it("ignora a hora da data", () => {
    const withTime = [
      ["05/12/2026 23:59", "1", "LOJA", "venda", "faturado", "10,00"],
      ["05/12/2026 00:01", "2", "LOJA", "venda", "faturado", "5,00"],
    ];
    const { sales } = prepareSales(withTime, mapping, options);
    expect(byDay(sales)).toEqual([{ day: "2026-12-05", total: 15, orders: 2 }]);
  });
});

describe("byChannel", () => {
  it("soma por canal, do maior para o menor, com a fatia de cada um", () => {
    const { sales } = prepareSales(rows, mapping, options);
    // REVENDA 1249,90 | LOJA 100 + 50,5 + 340 = 490,50 | total 1740,40
    expect(byChannel(sales)).toEqual([
      { channel: "REVENDA", total: 1249.9, orders: 1, share: 0.718 },
      { channel: "LOJA", total: 490.5, orders: 2, share: 0.282 },
    ]);
  });

  it("canal vazio vira '(sem canal)'", () => {
    const blank = [["05/12/2026", "1", "  ", "venda", "faturado", "10,00"]];
    const { sales } = prepareSales(blank, mapping, options);
    expect(byChannel(sales)[0].channel).toBe("(sem canal)");
  });
});

describe("valores para a pessoa escolher", () => {
  it("lista os valores distintos de uma coluna", () => {
    expect(distinctValues(rows, 4)).toEqual([
      "ativo",
      "cancelado",
      "Cancelado",
      "faturado",
    ]);
  });

  it("sugere os que parecem cancelados e locações", () => {
    expect(
      matchingValues(
        ["ativo", "Cancelado", "estornado", "faturado"],
        "cancelled",
      ),
    ).toEqual(["Cancelado", "estornado"]);
    expect(matchingValues(["venda", "Locação", "locacao"], "rental")).toEqual([
      "Locação",
      "locacao",
    ]);
  });
});

describe("com o arquivo sintético (semente fixa)", () => {
  const generated = generateSales(1000, 42, { itemsPerOrder: 3 });
  const csvRows = Papa.parse<string[]>(toCsv(generated), {
    delimiter: ";",
    skipEmptyLines: true,
  }).data.slice(1);
  const index = (name: string) => HEADER.indexOf(name);
  const fileMapping: Mapping = {
    date: index("data"),
    order: index("pedido"),
    channel: index("canal"),
    type: index("tipo"),
    segment: index("segmento"),
    status: index("status"),
    value: index("valor_total"),
  };
  const { sales, cancelled } = prepareSales(csvRows, fileMapping, {
    cancelledStatuses: ["cancelado"],
    rentalTypes: ["locacao"],
  });

  it("bate com o gerador: centavos e pedidos distintos", () => {
    const kept = generated.filter((s) => s.status !== "cancelado");
    const cents = kept.reduce((sum, s) => sum + s.cents, 0);
    expect(totals(sales).total).toBe(cents / 100);
    expect(totals(sales).orders).toBe(new Set(kept.map((s) => s.order)).size);
    expect(cancelled.lines).toBe(generated.length - kept.length);
  });

  it("por dia e por canal somam o mesmo total", () => {
    const total = totals(sales).total;
    const sum = (list: { total: number }[]) =>
      Math.round(list.reduce((s, x) => s + x.total * 100, 0)) / 100;
    expect(sum(byDay(sales))).toBe(total);
    expect(sum(byChannel(sales))).toBe(total);
  });
});
