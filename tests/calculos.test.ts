import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import {
  byChannel,
  byDay,
  distinctValues,
  filterByPeriod,
  limitChannels,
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

describe("filterByPeriod", () => {
  const { sales } = prepareSales(rows, mapping, options); // dias 05 e 06
  it("sem limites devolve tudo", () => {
    expect(filterByPeriod(sales, "", "")).toHaveLength(4);
  });
  it("de/até incluem o próprio dia", () => {
    expect(filterByPeriod(sales, "2026-12-06", "")).toHaveLength(1);
    expect(filterByPeriod(sales, "", "2026-12-05")).toHaveLength(3);
    expect(filterByPeriod(sales, "2026-12-05", "2026-12-05")).toHaveLength(3);
  });
  it("período sem vendas dá lista vazia", () => {
    expect(filterByPeriod(sales, "2027-01-01", "")).toEqual([]);
  });
});

describe("casos de borda", () => {
  const line = (
    day: string,
    order: string,
    value: string,
    extra: Partial<Record<"channel" | "type", string>> = {},
  ) => [
    day,
    order,
    extra.channel ?? "LOJA",
    extra.type ?? "venda",
    "faturado",
    value,
  ];

  it("byDay ordena mesmo com as linhas fora de ordem", () => {
    const { sales } = prepareSales(
      [
        line("09/12/2026", "1", "1,00"),
        line("02/12/2026", "2", "2,00"),
        line("05/12/2026", "3", "3,00"),
      ],
      mapping,
      options,
    );
    expect(byDay(sales).map((d) => d.day)).toEqual([
      "2026-12-02",
      "2026-12-05",
      "2026-12-09",
    ]);
  });

  it("valor negativo (estorno) subtrai do total", () => {
    const { sales, invalidLines } = prepareSales(
      [line("05/12/2026", "1", "100,00"), line("05/12/2026", "2", "-30,00")],
      mapping,
      options,
    );
    expect(invalidLines).toBe(0);
    expect(totals(sales).total).toBe(70);
    expect(byDay(sales)[0].total).toBe(70);
  });

  it("soma zero não vira -0", () => {
    const { sales } = prepareSales(
      [line("05/12/2026", "1", "10,00"), line("05/12/2026", "2", "-10,00")],
      mapping,
      options,
    );
    expect(Object.is(totals(sales).total, 0)).toBe(true);
    expect(Object.is(byDay(sales)[0].total, 0)).toBe(true);
  });

  it("sem coluna de tipo nada é locação", () => {
    const { sales } = prepareSales(
      [line("05/12/2026", "1", "10,00", { type: "locacao" })],
      { ...mapping, type: null },
      options,
    );
    expect(totals(sales).rentalValue).toBe(0);
    expect(totals(sales).salesValue).toBe(10);
  });

  it("pedido vazio com a coluna mapeada conta uma linha por pedido", () => {
    const { sales } = prepareSales(
      [line("05/12/2026", "", "1,00"), line("05/12/2026", " ", "2,00")],
      mapping,
      options,
    );
    expect(totals(sales).orders).toBe(2);
  });

  it("aceita número americano", () => {
    const { sales } = prepareSales(
      [line("05/12/2026", "1", "1249.90")],
      mapping,
      options,
    );
    expect(totals(sales).total).toBe(1249.9);
  });

  it("linha curta não quebra: vira linha ilegível", () => {
    const { sales, invalidLines } = prepareSales(
      [["05/12/2026"], line("05/12/2026", "1", "5,00")],
      mapping,
      options,
    );
    expect(invalidLines).toBe(1);
    expect(sales).toHaveLength(1);
  });

  it("sem coluna de data ou valor, tudo é ilegível (sem erro)", () => {
    const data = prepareSales(rows, { ...mapping, date: null }, options);
    expect(data.sales).toHaveLength(0);
    expect(data.invalidLines).toBe(rows.length);
  });

  it("sem coluna de canal, cai em '(sem canal)'", () => {
    const { sales } = prepareSales(
      [line("05/12/2026", "1", "5,00")],
      { ...mapping, channel: null },
      options,
    );
    expect(byChannel(sales)[0].channel).toBe("(sem canal)");
  });

  it("texto vazio nas opções não marca células em branco", () => {
    const blankStatus = [["05/12/2026", "1", "LOJA", "", "", "5,00"]];
    const { sales, cancelled } = prepareSales(blankStatus, mapping, {
      cancelledStatuses: ["", "---"],
      rentalTypes: [" "],
    });
    expect(cancelled.lines).toBe(0);
    expect(sales).toHaveLength(1);
    expect(sales[0].rental).toBe(false);
  });

  it("listas vazias dão resultado vazio", () => {
    expect(byChannel([])).toEqual([]);
    expect(byDay([])).toEqual([]);
  });

  it("distinctValues ignora vazios e espaços", () => {
    expect(distinctValues([[" a "], [""], ["  "], ["a"]], 0)).toEqual(["a"]);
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

describe("limitChannels (gráfico com poucos canais legíveis)", () => {
  const channels = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      channel: `C${i + 1}`,
      total: (n - i) * 10, // do maior para o menor
    }));

  it("até o limite, devolve tudo sem 'Outros'", () => {
    expect(limitChannels(channels(10), 10)).toEqual({
      items: channels(10),
      hidden: 0,
    });
    expect(limitChannels([], 10)).toEqual({ items: [], hidden: 0 });
  });

  it("acima do limite, junta o resto em 'Outros (N canais)' por último", () => {
    // 12 canais: 120,110,...,10. Os 10 maiores ficam; sobram 20 e 10 = 30.
    const { items, hidden } = limitChannels(channels(12), 10);
    expect(hidden).toBe(2);
    expect(items).toHaveLength(11);
    expect(items[9].channel).toBe("C10");
    expect(items[10]).toEqual({ channel: "Outros (2 canais)", total: 30 });
  });

  it("'Outros' fica por último mesmo quando é a maior barra", () => {
    const many = [
      { channel: "A", total: 5 },
      ...Array.from({ length: 20 }, (_, i) => ({ channel: `x${i}`, total: 1 })),
    ];
    const { items } = limitChannels(many, 1);
    expect(items.map((i) => i.channel)).toEqual(["A", "Outros (20 canais)"]);
    expect(items[1].total).toBe(20);
  });

  it("a soma das barras é igual ao total (não perde centavos)", () => {
    const list = Array.from({ length: 30 }, (_, i) => ({
      channel: `c${i}`,
      total: 0.1,
    }));
    const { items } = limitChannels(list, 10);
    const sum = items.reduce((s, i) => s + i.total * 100, 0);
    expect(Math.round(sum)).toBe(300);
  });
});

describe("ponto decimal no painel de vendas", () => {
  const simple: Mapping = {
    date: 0,
    channel: 1,
    value: 2,
    order: null,
    type: null,
    segment: null,
    status: null,
  };
  const none = { cancelledStatuses: [], rentalTypes: [] };
  const totalOf = (lines: string[][]) =>
    totals(prepareSales(lines, simple, none).sales).total;

  it("1.249 num arquivo com ponto decimal é 1,249, igual ao painel geral", () => {
    const lines = ["0.5", "10.25", "1.249"].map((v) => ["05/12/2026", "A", v]);
    expect(totalOf(lines)).toBe(12); // 0,50 + 10,25 + 1,25
  });

  it("na dúvida, outra coluna decide; sem pista nenhuma, 1.249 é milhar", () => {
    expect(totalOf([["05/12/2026", "A", "1.249", "0.5"]])).toBe(1.25);
    expect(totalOf([["05/12/2026", "A", "1.249"]])).toBe(1249);
  });
});
