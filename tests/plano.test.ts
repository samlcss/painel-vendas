import { beforeAll, describe, expect, it } from "vitest";
import {
  BLANK,
  groupRows,
  limitGroups,
  measure,
  partialLastMonth,
  rowsInPeriod,
} from "../src/calculos/generico.ts";
import type { ReadResult } from "../src/leitura/ler.ts";
import { readXlsx } from "../src/leitura/xlsx.ts";
import { unpivotPeriods } from "../src/perfil/meses.ts";
import {
  type Column,
  prettyName,
  profileColumns,
  timeOrder,
} from "../src/perfil/perfil.ts";
import { MAX_CHARTS, type Metric, validatePlan } from "../src/plano/plano.ts";
import { planByRules } from "../src/plano/regras.ts";
import { sampleSheets, toXlsx } from "../tools/planilhas.ts";

const roles = (columns: Column[]) => columns.map((c) => c.role);
const one = (name: string, values: string[]) =>
  profileColumns(
    [name],
    values.map((value) => [value]),
  )[0];
// "sum:7" = soma da coluna 7.
const short = (m: Metric) =>
  m.column === null ? m.kind : `${m.kind}:${m.column}`;

describe("planilhas de assuntos variados: o painel acerta sozinho", () => {
  const files: Record<string, ReadResult> = {};
  beforeAll(async () => {
    for (const [name, rows] of Object.entries(sampleSheets()))
      files[name] = await readXlsx(`${name}.xlsx`, toXlsx({ Dados: rows }));
  });
  const planOf = (name: string) => {
    const { header, rows } = files[name];
    const columns = profileColumns(header, rows);
    const plan = planByRules(columns, rows);
    expect(validatePlan(plan, columns)).toEqual(plan); // as regras só geram planos válidos
    return {
      columns,
      cards: plan.cards.map(short),
      charts: plan.charts.map(
        (c) => `${c.kind} ${header[c.by]} ${short(c.metric)}`,
      ),
      steps: plan.charts.map((c) => c.step),
    };
  };

  it("varejo (vendas com muitas colunas)", () => {
    const { columns, cards, charts, steps } = planOf("varejo");
    expect(roles(columns)).toEqual([
      "text", // id_venda
      "date",
      "category", // produto
      "category", // categoria
      "sum", // quantidade
      "avg", // preco_unitario
      "avg", // desconto_pct
      "sum", // total
      "category", // cidade
      "category", // uf
      "category", // vendedor
      "category", // forma_pagamento
      "category", // canal
      "avg", // nota_cliente
    ]);
    expect(columns.filter((c) => c.money).map((c) => c.index)).toEqual([5, 7]);
    expect(cards).toEqual(["sum:7", "sum:4", "avg:13", "count"]);
    expect(charts).toEqual([
      "line data sum:7",
      "bar produto sum:7",
      "bar categoria sum:7",
      "bar cidade sum:7",
      "bar uf sum:7",
      "bar vendedor sum:7",
      "bar forma_pagamento sum:7",
      "bar canal sum:7",
    ]);
    expect(steps[0]).toBe("month"); // quase um ano de datas
  });

  it("estoque: soma a quantidade e tira a média do preço", () => {
    const { columns, cards, charts } = planOf("estoque");
    expect(roles(columns)).toEqual([
      "text",
      "text",
      "category",
      "category",
      "sum",
      "avg",
    ]);
    expect(cards).toEqual(["sum:4", "avg:5", "count"]);
    expect(charts).toEqual(["bar Categoria sum:4", "bar Fornecedor sum:4"]);
  });

  it("notas de alunos: matrícula é código, nota é média", () => {
    const { columns, cards, charts } = planOf("notas");
    expect(cards).toEqual(["avg:4", "sum:5", "count"]);
    expect(charts).toEqual(["bar Turma avg:4", "bar Disciplina avg:4"]);
    expect(roles(columns)).toEqual([
      "text",
      "text",
      "category",
      "category",
      "avg",
      "sum",
    ]);
  });

  it("despesas: os meses vêm primeiro e em ordem", () => {
    const { columns, cards, charts } = planOf("despesas");
    expect(columns[0].ordered).toBe(true);
    expect(cards).toEqual(["sum:2", "count"]);
    expect(charts).toEqual([
      "bar Mês sum:2",
      "bar Categoria sum:2",
      "bar Pago sum:2",
    ]);
    const { rows } = files.despesas;
    const plan = planByRules(columns, rows);
    const all = rowsInPeriod(undefined, rows.length, "", "");
    expect(
      groupRows(plan.charts[0], columns, rows, all).groups.map((g) => g.label),
    ).toEqual(["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho"]);
  });
});

describe("perfil de uma coluna", () => {
  it.each([
    ["pedido", ["PED-001", "PED-002", "PED-001"], "text"], // código com letras
    ["status_pedido", ["pago", "aberto", "pago"], "category"],
    ["CEP", ["50000", "50010", "50020"], "text"],
    ["referencia", ["001", "002", "001"], "text"], // zero à esquerda: código
    ["loja", ["001", "002", "001"], "category"],
    ["filial", ["1", "2", "3"], "category"],
    ["semana", ["1", "2", "53"], "category"],
    ["dia", ["5", "6", "31"], "category"],
    ["dias", ["5", "6", "31"], "sum"], // plural: é quantidade
    ["trimestre", ["1", "2"], "category"],
    ["hora_extra", ["2", "3"], "sum"],
    ["latitude", ["-8,05", "-9,1"], "text"],
    ["linha", ["1", "2", "3", "4"], "text"], // só conta as linhas
    ["nota fiscal", ["123", "456"], "text"],
    ["nota", ["10234", "10999"], "text"], // nota fiscal, não nota de prova
    ["nota", ["7,5", "9"], "avg"],
    ["pedidos", ["12", "30"], "sum"], // plural: é quantidade
    ["ano", ["2025", "2026", "2025"], "category"],
    ["mes", ["1", "2", "12"], "category"],
    ["margem", ["10%", "12,5%"], "avg"],
    ["valor_total", ["10,00", "-", "#N/D", "20,00"], "sum"],
    ["preco_total", ["10,00", "20,00"], "sum"],
    ["obs", ["x".repeat(80), "x".repeat(80)], "text"],
    ["vazia", ["", ""], "text"],
    ["data", ["05/12/2026", "2026-12-06"], "date"],
  ] as const)("%s %j → %s", (name, values, role) => {
    expect(one(name, [...values]).role).toBe(role);
  });

  it("maiúsculas e espaços não criam valores diferentes", () => {
    expect(one("canal", ["Loja", "LOJA", " loja ", "Site"]).distinct).toBe(2);
  });

  it("células que não são número são contadas, não somadas", () => {
    const values = [...Array(19).fill("10"), "dez"];
    const column = one("valor", values);
    expect(column.role).toBe("sum");
    expect(column.unreadable).toBe(1);
  });

  it("coluna em dúvida segue o separador decimal do arquivo", () => {
    const columns = profileColumns(
      ["preco", "peso"],
      [
        ["10.50", "1.249"],
        ["7.25", "2.500"],
      ],
    );
    expect(columns[1].numbers).toEqual([1.249, 2.5]);
  });

  it("texto com número (Coca 1.5L) não muda a leitura das outras colunas", () => {
    const csv = profileColumns(
      ["produto", "quantidade"],
      [
        ["Coca 1.5L", "1.249"],
        ["Suco", "2.500"],
      ],
    );
    expect(csv[1].numbers).toEqual([1249, 2500]);
  });

  it(".xlsx: peso com 3 casas não vira mil, mesmo com texto em ponto decimal", async () => {
    const file = toXlsx({
      A: [
        ["codigo_txt", "produto", "peso"],
        ["1.5", "Coca 1.5L", 1.249],
        ["2.5", "Suco", 2.375],
      ],
    });
    const { header, rows } = await readXlsx("a.xlsx", file);
    expect(profileColumns(header, rows)[2].numbers).toEqual([1.249, 2.375]);
  });

  it("a correção da pessoa vale mais que o palpite", () => {
    const [column] = profileColumns(
      ["quantidade"],
      [["1"], ["5"]],
      new Map([[0, "avg"]]),
    );
    expect(column.role).toBe("avg");
    expect(column.numbers).toEqual([1, 5]);
  });

  it("nomes para a tela", () => {
    expect(prettyName("preco_unitario", 0)).toBe("Preço unitário");
    expect(prettyName("desconto_pct", 0)).toBe("Desconto %");
    expect(prettyName("uf", 0)).toBe("UF");
    expect(prettyName("Preço de Custo", 0)).toBe("Preço de Custo");
    expect(prettyName(" ", 2)).toBe("Coluna 3");
  });

  it("ordem no tempo", () => {
    const sorted = ["jan/27", "dez/2026", "março de 2026", "02/2026"].sort(
      (a, b) => (timeOrder(a) ?? 0) - (timeOrder(b) ?? 0),
    );
    expect(sorted).toEqual(["02/2026", "março de 2026", "dez/2026", "jan/27"]);
    expect(timeOrder("Marcos")).toBeNull();
  });
});

// Conferido à mão:
//  A: 0,1 + 0,2 = 0,3 (média 0,15) | B: 5 (a célula vazia não conta) | em branco: 1
const HEADER = ["data", "grupo", "valor"];
const ROWS = [
  ["2026-01-10", "A", "0,1"],
  ["2026-01-20", " a", "0,2"],
  ["2026-02-10", "B", "5"],
  ["2026-02-11", "B", ""],
  ["", "", "1"],
];
describe("cálculos genéricos", () => {
  const columns = profileColumns(HEADER, ROWS, new Map([[1, "category"]]));
  const all = [0, 1, 2, 3, 4];
  const sum: Metric = { kind: "sum", column: 2 };
  const avg: Metric = { kind: "avg", column: 2 };

  it("soma, média e contagem", () => {
    expect(measure(sum, columns, all)).toBe(6.3);
    expect(measure(avg, columns, [2, 3])).toBe(5);
    expect(measure(avg, columns, [3])).toBeNull();
    expect(measure({ kind: "count", column: null }, columns, all)).toBe(5);
  });

  it("agrupa por categoria, juntando grafias iguais", () => {
    const { groups } = groupRows(
      { kind: "bar", by: 1, metric: sum },
      columns,
      ROWS,
      all,
    );
    expect(groups).toEqual([
      { label: "B", value: 5, count: 1 },
      { label: BLANK, value: 1, count: 1 },
      { label: "A", value: 0.3, count: 2 },
    ]);
  });

  it("traço e erro do Excel caem em (em branco)", () => {
    const rows = [["-"], ["#N/D"], [""], ["A"]];
    const cols = profileColumns(["grupo"], rows, new Map([[0, "category"]]));
    const count: Metric = { kind: "count", column: null };
    const spec = { kind: "bar", by: 0, metric: count } as const;
    expect(groupRows(spec, cols, rows, [0, 1, 2, 3]).groups).toEqual([
      { label: BLANK, value: 3, count: 3 },
      { label: "A", value: 1, count: 1 },
    ]);
  });

  it("sim ou não vira o nome da coluna, e as grafias se juntam", () => {
    const rows = [["Sim"], ["Não"], ["S"], [""], ["sim"]];
    const count: Metric = { kind: "count", column: null };
    const spec = { kind: "bar", by: 0, metric: count } as const;
    const groups = (name: string) =>
      groupRows(
        spec,
        profileColumns([name], rows, new Map([[0, "category"]])),
        rows,
        [0, 1, 2, 3, 4],
      ).groups.map((g) => [g.label, g.value]);
    expect(groups("Compareceu?")).toEqual([
      ["Compareceu", 3],
      [BLANK, 1],
      ["Não compareceu", 1],
    ]);
    expect(groups("PCD")[2][0]).toBe("Não PCD");
    expect(groups("Não pagou")[2][0]).toBe("Não pagou: não");
  });

  it("agrupa por mês e deixa de fora a linha sem data", () => {
    const { groups } = groupRows(
      { kind: "line", by: 0, step: "month", metric: sum },
      columns,
      ROWS,
      all,
    );
    expect(groups.map((g) => [g.label, g.value])).toEqual([
      ["2026-01", 0.3],
      ["2026-02", 5],
    ]);
  });

  it("período: inclui as pontas; sem limite, entram até as linhas sem data", () => {
    const { days } = columns[0];
    expect(rowsInPeriod(days, 5, "2026-01-20", "2026-02-10")).toEqual([1, 2]);
    expect(rowsInPeriod(days, 5, "", "")).toEqual(all);
  });

  it("Outros: soma o resto, mas nunca soma médias", () => {
    const groups = [9, 3, 2, 1].map((value, i) => ({
      label: `g${i}`,
      value,
      count: 1,
    }));
    expect(limitGroups(groups, 2, sum).shown[2]).toEqual({
      label: "Outros (2)",
      value: 3,
      count: 2,
    });
    expect(limitGroups(groups, 2, avg)).toEqual({
      shown: groups.slice(0, 2),
      hidden: 2,
    });
  });
});

describe("validatePlan descarta o que não dá para desenhar", () => {
  const columns = profileColumns(HEADER, ROWS, new Map([[1, "category"]]));
  const metric = { kind: "sum", column: 2 };

  it("coluna que não existe, conta inválida e tipo trocado", () => {
    const plan = {
      cards: [
        metric,
        { kind: "sum", column: 1 },
        { kind: "sum", column: 99 },
        { kind: "max", column: 2 },
        null,
      ],
      charts: [
        { kind: "bar", by: 1, metric },
        { kind: "bar", by: 0, metric },
        { kind: "line", by: 0, metric }, // sem step
        { kind: "line", by: 0, step: "day", metric },
        { kind: "bar", by: "__proto__", metric },
      ],
    };
    expect(validatePlan(plan, columns)).toEqual({
      cards: [metric],
      charts: [plan.charts[0], plan.charts[3]],
    });
  });

  it("aceita qualquer lixo sem quebrar e limita a quantidade", () => {
    for (const junk of [null, "x", 1, {}, { cards: 1, charts: "a" }])
      expect(validatePlan(junk, columns)).toEqual({ cards: [], charts: [] });
    const many = { charts: Array(50).fill({ kind: "bar", by: 1, metric }) };
    expect(validatePlan(many, columns).charts).toHaveLength(MAX_CHARTS);
  });
});

describe("nomes que enganam", () => {
  it.each([
    ["valor_pedido", "sum"],
    ["Valor do pedido", "sum"],
    ["valor_nf", "sum"],
    ["total_pedido", "sum"],
    ["numero_de_vendas", "sum"],
    ["Número de pedidos", "sum"],
    ["satisfacao", "avg"],
    ["id_pagamento", "text"],
    ["despesa_id", "text"],
    ["codigo_despesa", "text"],
    ["pedido", "text"],
    ["OS", "text"],
    ["Número", "text"],
    ["numero_da_venda", "text"],
  ])("%s → %s", (name, role) => {
    expect(one(name, ["1050", "9990", "700", "1050"]).role).toBe(role);
  });

  it("data de nascimento não é a data do gráfico se houver outra", () => {
    const rows = [
      ["01/01/1990", "05/12/2026", "10"],
      ["02/02/1980", "06/12/2026", "20"],
    ];
    const columns = profileColumns(
      ["data_nascimento", "data_compra", "valor"],
      rows,
    );
    expect(planByRules(columns, rows).charts[0].by).toBe(1);
  });
});

describe("gráfico repetido", () => {
  const bars = (rows: string[][]) =>
    planByRules(
      profileColumns(["cidade", "uf", "valor"], rows),
      rows,
    ).charts.map((chart) => chart.by);

  it("cada cidade com a sua UF: fica só o primeiro", () => {
    expect(
      bars([
        ["Recife", "PE", "10"],
        ["RECIFE", "pe", "20"],
        ["Natal", "RN", "30"],
      ]),
    ).toEqual([0]);
  });

  it("duas cidades na mesma UF, ou a mesma cidade em duas UFs: ficam os dois", () => {
    expect(
      bars([
        ["Recife", "PE", "10"],
        ["Olinda", "PE", "20"],
        ["Natal", "RN", "30"],
      ]),
    ).toEqual([0, 1]);
    // Mesma quantidade de valores nas duas colunas, mas os pares não batem.
    expect(
      bars([
        ["Recife", "PE", "10"],
        ["Natal", "PE", "20"],
        ["Natal", "RN", "30"],
      ]),
    ).toEqual([0, 1]);
  });

  it("nada se repete: não dá para saber, ficam os dois", () => {
    expect(
      bars([
        ["Recife", "PE", "10"],
        ["Natal", "RN", "30"],
      ]),
    ).toEqual([0, 1]);
  });
});

describe("último mês incompleto", () => {
  it.each([
    [
      "para no dia 16",
      ["2026-10-30", "2026-11-28", "2026-12-16"],
      "2026-12-16",
    ],
    ["fevereiro inteiro", ["2026-01-31", "2026-02-28"], null],
    ["só faltam 4 dias", ["2026-11-30", "2026-12-27"], null],
    ["faltam 5 dias", ["2026-11-30", "2026-12-26"], "2026-12-26"],
    ["tudo no dia 1º", ["2026-10-01", "2026-11-01", "2026-12-01"], null],
    ["um mês só", ["2026-12-01", "2026-12-10"], null],
    ["sem datas", [], null],
  ])("%s", (_, days, expected) => {
    expect(partialLastMonth(days)).toBe(expected);
  });
});

describe("situações que enganavam", () => {
  it("salário não vira gráfico por mês de admissão; contar pessoas, sim", () => {
    const staff = [
      ["10/01/2020", "Vendas", "2000"],
      ["10/05/2024", "Vendas", "3000"],
      ["10/09/2026", "RH", "2500"],
    ];
    const names = ["data_admissao", "setor", "salario"];
    const kinds = (n: number) => {
      const rows = staff.map((row) => row.slice(0, n));
      const columns = profileColumns(names.slice(0, n), rows);
      return planByRules(columns, rows).charts.map((c) => c.kind);
    };
    expect(kinds(3)).toEqual(["bar"]);
    expect(kinds(2)).toEqual(["line", "bar"]);
  });

  it("horas do dia: em ordem e juntas por hora cheia", () => {
    const rows = [
      ["17:30", "1"],
      ["9:15", "2"],
      ["10:00", "4"],
      ["10:45:00", "8"],
      ["8h30", "16"],
    ];
    const columns = profileColumns(["hora", "valor"], rows);
    expect(columns[0].clock).toBe(true);
    const spec = {
      kind: "bar",
      by: 0,
      metric: { kind: "sum", column: 1 },
    } as const;
    const { groups } = groupRows(spec, columns, rows, [0, 1, 2, 3, 4]);
    expect(groups.map((g) => [g.label, g.value])).toEqual([
      ["8h", 16],
      ["9h", 2],
      ["10h", 12],
      ["17h", 1],
    ]);
  });

  it("horas trabalhadas são duração, não hora do dia", () => {
    expect(one("horas_trabalhadas", ["08:00", "07:30", "08:00"]).clock).toBe(
      false,
    );
  });

  it("saldo: média no extrato (tem data), soma no estoque", () => {
    const rows = [
      ["05/12/2026", "100,00"],
      ["06/12/2026", "150,00"],
    ];
    expect(profileColumns(["data", "saldo"], rows)[1].role).toBe("avg");
    expect(profileColumns(["item", "saldo"], rows)[1].role).toBe("sum");
    expect(one("valor_acumulado", ["10,00", "30,00"]).role).toBe("avg");
  });

  it("nome sem acento ganha acento", () => {
    expect(prettyName("dias_ferias", 0)).toBe("Dias férias");
    expect(prettyName("nivel", 0)).toBe("Nível");
  });
});

describe("meses em colunas", () => {
  const open = (header: string[], rows: string[][]) =>
    unpivotPeriods({ header, rows }, profileColumns(header, rows));

  it("vira uma linha por mês, sem a coluna Total e sem repetir a meta", () => {
    expect(
      open(
        ["Loja", "Meta", "Jan", "Fev", "Mar", "Total"],
        [
          ["Sul", "100", "10", "20", "30", "60"],
          ["Norte", "200", "1", "", "3", "4"],
        ],
      ),
    ).toEqual({
      header: ["Loja", "Meta", "Mês", "Total"],
      rows: [
        ["Sul", "100", "Jan", "10"],
        ["Sul", "", "Fev", "20"],
        ["Sul", "", "Mar", "30"],
        ["Norte", "200", "Jan", "1"],
        ["Norte", "", "Mar", "3"],
      ],
    });
  });

  it("mês digitado como data, e anos", () => {
    const row = [["a", "5", "7", "9"]];
    expect(
      open(["x", "2026-01-01", "2026-02-01", "01/03/2026"], row)?.rows.map(
        (r) => r[1],
      ),
    ).toEqual(["01/2026", "02/2026", "03/2026"]);
    expect(open(["x", "2024", "2025", "2026"], row)?.header).toEqual([
      "x",
      "Ano",
      "Total",
    ]);
  });

  it("porcentagem vira média, não soma", () => {
    const table = open(["x", "Jan", "Fev", "Mar"], [["a", "5%", "7%", "9%"]]);
    if (!table) throw new Error("não abriu");
    expect(profileColumns(table.header, table.rows)[2].role).toBe("avg");
  });

  it("não mexe em planilha comum, em dois meses, em mês repetido nem em marcações", () => {
    const row = [["a", "1", "2", "3"]];
    expect(open(["x", "Peso", "Altura", "Idade"], row)).toBeNull();
    expect(open(["x", "Jan", "Fev", "Peso"], row)).toBeNull();
    expect(open(["x", "Jan", "Fev", "Jan"], row)).toBeNull();
    expect(open(["x", "Jan", "Fev", "Mar"], [["a", "x", "", "x"]])).toBeNull();
  });
});
