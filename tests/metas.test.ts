import { describe, expect, it } from "vitest";
import {
  byMonth,
  latestDay,
  progress,
  realizedIn,
  segmentsOf,
  topSegments,
} from "../src/calculos/metas.ts";
import { prepareSales } from "../src/calculos/vendas.ts";
import type { Mapping } from "../src/mapeamento/campos.ts";
import { loadGoals, parseGoal, saveGoals } from "../src/painel/metas.ts";

// Colunas: data, canal, segmento, valor
const mapping: Mapping = {
  date: 0,
  channel: 1,
  segment: 2,
  value: 3,
  order: null,
  type: null,
  status: null,
};
// Conferido à mão:
//  30/11 B2C 100,00 | 01/12 B2C 200,00 | 01/12 B2B 300,00 | 02/12 b2c 50,00 | 02/12 (sem segmento) 25,00
const rows = [
  ["30/11/2026", "LOJA", "B2C", "100,00"],
  ["01/12/2026", "LOJA", "B2C", "200,00"],
  ["01/12/2026", "LOJA", "B2B", "300,00"],
  ["02/12/2026", "LOJA", "b2c", "50,00"],
  ["02/12/2026", "LOJA", "", "25,00"],
];
const { sales } = prepareSales(rows, mapping, {
  cancelledStatuses: [],
  rentalTypes: [],
});

describe("byMonth", () => {
  it("soma por mês, em ordem", () => {
    expect(byMonth(sales)).toEqual([
      { month: "2026-11", total: 100 },
      { month: "2026-12", total: 575 },
    ]);
  });
  it("lista vazia", () => expect(byMonth([])).toEqual([]));
});

describe("segmentsOf", () => {
  it("junta B2C e b2c, ignora linha sem segmento, em ordem", () => {
    expect(segmentsOf(sales)).toEqual([
      { key: "b2b", label: "B2B" },
      { key: "b2c", label: "B2C" },
    ]);
  });
});

describe("realizedIn", () => {
  it("total do dia e do mês", () => {
    expect(realizedIn(sales, "2026-12-02", "")).toBe(75);
    expect(realizedIn(sales, "2026-12", "")).toBe(575);
  });
  it("por segmento (maiúsculas não importam)", () => {
    expect(realizedIn(sales, "2026-12", "b2c")).toBe(250);
    expect(realizedIn(sales, "2026-12", "b2b")).toBe(300);
    expect(realizedIn(sales, "2026-12-02", "b2c")).toBe(50);
  });
  it("não pega o mês errado", () => {
    expect(realizedIn(sales, "2026-11", "")).toBe(100);
    expect(realizedIn(sales, "2027-01", "")).toBe(0);
  });
});

describe("latestDay", () => {
  it("último dia com venda", () => expect(latestDay(sales)).toBe("2026-12-02"));
  it("sem vendas", () => expect(latestDay([])).toBeNull());
});

describe("progress", () => {
  it("percentual e quanto falta", () => {
    expect(progress(575, 1000)).toEqual({ percent: 58, remaining: 425 });
  });
  it("passou da meta: falta zero e percentual acima de 100", () => {
    expect(progress(1500, 1000)).toEqual({ percent: 150, remaining: 0 });
  });
  it("sem meta (vazia ou zero) não mostra progresso", () => {
    expect(progress(10, null)).toBeNull();
    expect(progress(10, 0)).toBeNull();
  });
  it("não acumula erro de centavos", () => {
    expect(progress(0.3, 1)).toEqual({ percent: 30, remaining: 0.7 });
  });
});

describe("parseGoal (o que a pessoa digita)", () => {
  it.each([
    ["", { value: null }],
    ["  ", { value: null }],
    ["1.500,00", { value: 1500 }],
    ["1500", { value: 1500 }],
    ["R$ 2.000,50", { value: 2000.5 }],
    ["0", { value: 0 }],
    // Menos de um centavo não existe: arredonda, para o que aparece ser o que é usado.
    ["0,001", { value: 0 }],
    ["10,005", { value: 10.01 }],
    ["1.500,456", { value: 1500.46 }],
    ["0,004", { value: 0 }],
  ])("aceita %j", (text, expected) => {
    expect(parseGoal(text)).toEqual(expected);
  });

  it.each(["abc", "-100", "12,3,4", "1e5"])("recusa %j", (text) => {
    expect(parseGoal(text)).toHaveProperty("error");
  });
});

describe("metas guardadas", () => {
  const fakeStorage = (initial?: string) => {
    const data = new Map<string, string>();
    if (initial !== undefined) data.set("painel-vendas:metas", initial);
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  };
  const goals = {
    "": { daily: 1000, monthly: 30000 },
    b2c: { daily: null, monthly: 12000.5 },
  };

  it("guarda e devolve pelo formato do arquivo", () => {
    const storage = fakeStorage();
    saveGoals("a|b", goals, storage);
    expect(loadGoals("a|b", storage)).toEqual(goals);
    expect(loadGoals("outro", storage)).toEqual({});
  });

  it("ignora o que foi alterado à mão no navegador", () => {
    for (const bad of [
      "não é json",
      "[]",
      '{"a|b": "x"}',
      '{"a|b": {"": {"daily": "1000", "monthly": null}}}',
      '{"a|b": {"": {"daily": -5, "monthly": null}}}',
      '{"a|b": {"": {"daily": 1}}}',
      '{"a|b": {"": null}}',
    ]) {
      expect(loadGoals("a|b", fakeStorage(bad))).toEqual({});
    }
    expect(loadGoals("constructor", fakeStorage('{"a":{}}'))).toEqual({});
  });

  it("sem localStorage só não lembra", () => {
    expect(() => saveGoals("a", goals, null)).not.toThrow();
    expect(loadGoals("a", null)).toEqual({});
  });
});

describe("topSegments (limite quando há segmentos demais)", () => {
  it("devolve os N de maior venda, juntando B2C e b2c", () => {
    // B2C = 100+200+50 = 350, B2B = 300, "" ignorado
    expect(topSegments(sales, 1)).toEqual([{ key: "b2c", label: "B2C" }]);
    expect(topSegments(sales, 5)).toEqual([
      { key: "b2c", label: "B2C" },
      { key: "b2b", label: "B2B" },
    ]);
  });
});
