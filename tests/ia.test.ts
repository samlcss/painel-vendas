import { describe, expect, it } from "vitest";
import { profileColumns } from "../src/perfil/perfil.ts";
import {
  askAi,
  columnSummary,
  headerLooksLikeData,
  planFromAi,
} from "../src/plano/ia.ts";
import { MAX_CARDS, MAX_CHARTS, type Metric } from "../src/plano/plano.ts";

// 0 id | 1 data | 2 entrega | 3 cidade | 4 país (um valor só) | 5 valor | 6 preço
const HEADER = [
  "id_venda",
  "data",
  "data_entrega",
  "cidade",
  "pais",
  "valor",
  "preco_unitario",
];
const ROWS = [
  ["1", "05/12/2026", "08/12/2026", "Recife", "Brasil", "100,00", "10,00"],
  ["2", "06/12/2026", "09/12/2026", "Natal", "Brasil", "50,00", "12,50"],
  ["3", "07/12/2026", "10/12/2026", "Recife", "Brasil", "30,00", "11,00"],
];
const columns = profileColumns(HEADER, ROWS);
const COUNT: Metric = { kind: "count", column: null };
const SUM: Metric = { kind: "sum", column: 5 };
const bar = (by: number, metric: Metric = SUM) => ({ kind: "bar", by, metric });
const line = (by: number, metric: Metric = SUM) => ({
  kind: "line",
  by,
  metric,
});

describe("resumo enviado à IA", () => {
  it("leva nome, papel e quantidades, e nenhum valor das células", () => {
    const summary = columnSummary(columns, ROWS.length);
    expect(summary.split("\n").slice(0, 3)).toEqual([
      "Linhas da planilha: 3",
      "Colunas:",
      '{"posicao":0,"nome":"ID venda","papel":"codigo","diferentes":3,"vazias":0}',
    ]);
    expect(summary).toContain(
      '{"posicao":5,"nome":"Valor","papel":"somar","diferentes":3,"vazias":0,"em_reais":true}',
    );
    // Datas e números também são procurados no formato em que a coluna os guarda.
    for (const value of [...ROWS.flat(), "2026-12-05", "12.5", "100"].filter(
      (v) => v.length > 1,
    ))
      expect(summary).not.toContain(value);
  });

  it("meses em colunas: não informa as linhas; nome enorme é cortado", () => {
    const [long] = profileColumns(["x".repeat(5000)], [["a"]]);
    const summary = columnSummary([long], null);
    expect(summary).not.toContain("Linhas da planilha");
    expect(summary.length).toBeLessThan(200);
  });
});

describe("planilha sem cabeçalho", () => {
  const looks = (name: string) =>
    headerLooksLikeData(profileColumns(["Cidade", name], [["a", "b"]]));
  it.each([
    "111.222.333-44",
    "11122233344",
    "12.345.678/0001-90",
    "98765-4321",
    "(81) 3333-4444",
    "maria_souza@exemplo.com",
    "05/12/2026",
    "2026-12-05",
    "1.500,00",
    "R$ 90,5",
    "1249.90",
  ])("%s é dado, não nome de coluna", (name) => {
    expect(looks(name)).toBe(true);
  });
  it.each([
    "valor_total",
    "2024",
    "2024-2025",
    "Safra 2024/2025",
    "jan/26",
    "03/2026",
    "202401",
    "Valor (R$)",
    "Desconto 10%",
    "nota_1",
    "",
  ])("%j pode ser nome de coluna", (name) => {
    expect(looks(name)).toBe(false);
  });
});

describe("resposta da IA", () => {
  it("vira um plano, com dia ou mês escolhido pelo site", () => {
    expect(
      planFromAi(
        { cards: [SUM, COUNT], charts: [line(1), bar(3)] },
        columns,
        true,
      ),
    ).toEqual({
      cards: [SUM, COUNT],
      charts: [{ ...line(1), step: "day" }, bar(3)],
    });
  });

  it("respeita dia ou mês quando a pessoa pediu", () => {
    const { charts } = planFromAi(
      { cards: [SUM], charts: [{ ...line(1), step: "month" }] },
      columns,
      true,
    );
    expect(charts).toEqual([{ ...line(1), step: "month" }]);
  });

  it("descarta o que daria número errado ou gráfico inútil", () => {
    const plan = planFromAi(
      {
        cards: [
          SUM,
          SUM,
          { kind: "sum", column: 6 }, // soma de preços
          { kind: "sum", column: 0 }, // soma de códigos
          { kind: "avg", column: 6 },
        ],
        charts: [
          line(1),
          line(2), // outra data: o filtro de período não valeria para ela
          line(1),
          bar(0), // código
          bar(4), // um valor só
          bar(99),
          line(3), // cidade não é data
          bar(3),
          bar(3),
          bar(3, { kind: "avg", column: 6 }),
          null,
          "x",
        ],
      },
      columns,
      true,
    );
    expect(plan.cards).toEqual([SUM, { kind: "avg", column: 6 }]);
    expect(plan.charts).toEqual([
      { ...line(1), step: "day" },
      bar(3),
      bar(3, { kind: "avg", column: 6 }),
    ]);
  });

  it("respeita os limites, e repetidos não tomam o lugar dos bons", () => {
    const plan = planFromAi(
      {
        cards: [...Array(20).fill(SUM), COUNT],
        charts: [...Array(20).fill(bar(3)), line(1)],
      },
      columns,
      true,
    );
    expect(plan.cards).toEqual([SUM, COUNT]);
    expect(plan.charts).toHaveLength(2);
    expect(plan.cards.length).toBeLessThanOrEqual(MAX_CARDS);
    expect(plan.charts.length).toBeLessThanOrEqual(MAX_CHARTS);
  });

  it("meses em colunas: nada de contar linhas", () => {
    expect(
      planFromAi(
        { cards: [COUNT, SUM], charts: [bar(3, COUNT), bar(3)] },
        columns,
        false,
      ),
    ).toEqual({ cards: [SUM], charts: [bar(3)] });
  });

  it.each([null, undefined, "oi", 3, [], {}, { cards: 1, charts: "x" }])(
    "resposta sem sentido (%j) vira plano vazio, sem quebrar",
    (reply) => {
      expect(planFromAi(reply, columns, true)).toEqual({
        cards: [],
        charts: [],
      });
    },
  );
});

it.each([
  ["google", ["", "sk-proj-123", "sk-ant-123", "chave com espaço", "çã"]],
  ["openai", ["", "AIzaabc", "sk-ant-123", "sk-çã"]],
  ["anthropic", ["", "abc", "sk-proj-123", "sk-ant-çã"]],
] as const)(
  "chave que não é da empresa escolhida (%s) é recusada antes de qualquer pedido",
  async (provider, keys) => {
    for (const key of keys)
      await expect(askAi(provider, key, "x")).rejects.toThrow(
        "Essa chave não parece ser",
      );
  },
);
