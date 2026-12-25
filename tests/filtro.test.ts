import { describe, expect, it } from "vitest";
import { measure } from "../src/calculos/generico.ts";
import { profileColumns } from "../src/perfil/perfil.ts";
import { applyFilters } from "../src/plano/filtro.ts";
import { missingText, withRequest } from "../src/plano/ia.ts";

// 0 data | 1 cidade | 2 vendedor | 3 turno | 4 valor
const HEADER = ["data", "cidade", "vendedor", "turno", "valor"];
const ROWS = [
  ["05/12/2026", "Recife", "Maria Souza", "Noite", "1.249"],
  ["06/12/2026", "RECIFE ", "João Lima", "Manhã", "50,00"],
  ["07/12/2026", "Natal", "Maria Souza", "Noite", "30,50"],
  ["08/12/2026", "São Paulo", "Ana Reis", "Manhã", "x"],
  ["09/12/2026", "Natal", "João Lima", "-", "10,00"],
];
const columns = profileColumns(
  HEADER,
  ROWS,
  new Map([
    [1, "category"],
    [2, "category"],
    [3, "category"],
    [4, "sum"],
  ]),
);
const only = (column: number, ...forms: string[]) => ({
  column,
  exclude: false,
  forms,
});
const without = (column: number, ...forms: string[]) => ({
  column,
  exclude: true,
  forms,
});
const apply = (...filters: unknown[]) => applyFilters(filters, columns, ROWS);
const total = (part: ReturnType<typeof applyFilters>) =>
  measure(
    { kind: "sum", column: 4 },
    part.columns,
    part.rows.map((_, i) => i),
  );

describe("filtros pedidos à IA", () => {
  it("sem filtro, nada muda", () => {
    for (const filters of [[], undefined, null, "x"])
      expect(applyFilters(filters, columns, ROWS)).toEqual({
        columns,
        rows: ROWS,
        text: "",
      });
  });

  it("maiúscula, espaço e acento não atrapalham; os números continuam os mesmos", () => {
    // Conferido à mão: 1249 + 50 = 1299. "1.249" é mil, porque o resto da coluna usa vírgula.
    const recife = apply(only(1, "recife"));
    expect(recife.rows).toEqual([ROWS[0], ROWS[1]]);
    expect(total(recife)).toBe(1299);
    expect(recife.text).toBe("Só Cidade: Recife.");
    expect(apply(only(1, "sao paulo")).rows).toEqual([ROWS[3]]);
  });

  it("vários valores da mesma coluna somam; colunas diferentes se combinam", () => {
    expect(apply(only(1, "Recife"), only(1, "Natal")).rows).toHaveLength(4);
    expect(apply(only(1, "Recife"), only(3, "noite")).rows).toEqual([ROWS[0]]);
  });

  it("tira um valor, e célula vazia continua", () => {
    const part = apply(without(3, "noite"));
    expect(part.rows).toEqual([ROWS[1], ROWS[3], ROWS[4]]);
    expect(part.text).toBe("Sem Turno: Noite.");
  });

  it("usa outra forma da palavra, ou uma palavra inteira do nome", () => {
    expect(apply(only(3, "noturno", "noite")).rows).toHaveLength(2);
    expect(apply(only(2, "maria")).text).toBe("Só Vendedor: Maria Souza.");
    expect(() => apply(only(2, "mar"))).toThrow('Não achei "mar"');
  });

  it('"pago" nunca acha "Não pago", nem para tirar', () => {
    const rows = [["Já pago"], ["Não pago"], ["Pago em atraso"]];
    const status = profileColumns(
      ["situacao"],
      rows,
      new Map([[0, "category"]]),
    );
    const kept = (...filters: unknown[]) =>
      applyFilters(filters, status, rows).rows.flat();
    expect(kept(only(0, "pago", "paga"))).toEqual([
      "Já pago",
      "Pago em atraso",
    ]);
    expect(kept(only(0, "não pago"))).toEqual(["Não pago"]);
    expect(kept(without(0, "pago"))).toEqual(["Não pago"]);
  });

  it("coluna de sim ou não", () => {
    const rows = [["Sim"], ["Não"], ["S"], [""], ["n"]];
    const came = profileColumns(
      ["compareceu"],
      rows,
      new Map([[0, "category"]]),
    );
    expect(came[0].yesNo).toBe(true);
    expect(columns[1].yesNo).toBe(false);
    const kept = (...filters: unknown[]) =>
      applyFilters(filters, came, rows).rows.flat();
    expect(kept(only(0, "sim"))).toEqual(["Sim", "S"]);
    expect(kept(only(0, "não", "nao"))).toEqual(["Não", "n"]);
    const text = (filter: unknown) => applyFilters([filter], came, rows).text;
    expect(text(only(0, "sim"))).toBe('Só "Compareceu".');
    expect(text(only(0, "não"))).toBe('Só "Não compareceu".');
    expect(text(without(0, "não"))).toBe('Sem "Não compareceu".');
    expect(() => kept(only(0, "sim", "não"))).toThrow("Não achei");
    expect(() => kept(only(0, "compareceu"))).toThrow(
      "Ela tem: Sim, Não, S, n",
    );
  });

  it("canceladas que o site já tirou: explica, e pedir sem elas funciona", () => {
    const cancelled = [["01/12/2026", "Olinda", "Ana Reis", "Noite", "9,00"]];
    const run = (filter: unknown) =>
      applyFilters([filter], columns, ROWS, cancelled);
    expect(() => run(only(1, "olinda"))).toThrow("ficam fora deste painel");
    expect(run(without(1, "olinda")).rows).toEqual(ROWS);
    expect(run(only(1, "Natal")).rows).toHaveLength(2);
  });

  it("coluna trocada pela IA: usa a única outra que tem o valor", () => {
    expect(apply(only(1, "Ana Reis")).text).toBe("Só Vendedor: Ana Reis.");
    expect(apply(only(0, "Natal")).text).toBe("Só Cidade: Natal.");
  });

  it("refaz as contagens da parte escolhida", () => {
    const part = apply(only(1, "São Paulo"));
    expect(part.columns[1].distinct).toBe(1);
    expect(part.columns[4].unreadable).toBe(1);
    expect(apply(only(1, "Recife")).columns[4].unreadable).toBe(0);
  });

  it("nunca ignora um filtro: explica e não monta nada", () => {
    expect(() => apply(only(1, "Olinda"))).toThrow(
      'Não achei "Olinda" na coluna "Cidade". Ela tem: Recife, Natal, São Paulo.',
    );
    expect(() => apply(only(0, "dezembro"))).toThrow('use "De" e "até"');
    expect(() => apply(only(4, "100"))).toThrow("só filtro por nomes e grupos");
    expect(() => apply(only(1, "Natal"), only(2, "Ana Reis"))).toThrow(
      "Nenhuma linha",
    );
    for (const bad of [null, "x", {}, only(99, "a"), only(1), only(1, " ")])
      expect(() => apply(bad)).toThrow("não entendeu o filtro");
  });
});

it("o pedido vai no fim do texto, com tamanho limitado", () => {
  expect(withRequest("Colunas:", "  só Recife ")).toBe(
    "Colunas:\n\nPedido da pessoa: só Recife",
  );
  expect(withRequest("", "x".repeat(9000)).length).toBeLessThan(600);
});

it("diz o que ficou de fora", () => {
  const count = { kind: "count", column: null } as const;
  const plan = { cards: [count], charts: [] };
  expect(missingText({ cards: [count], charts: [], missing: "" }, plan)).toBe(
    "",
  );
  expect(missingText({ missing: "previsão do mês que vem." }, plan)).toBe(
    "Não deu para fazer tudo: previsão do mês que vem.",
  );
  expect(
    missingText({ cards: [count], charts: [{}], missing: "" }, plan),
  ).toContain("ficou de fora");
  expect(missingText({ missing: "x".repeat(999) }, plan).length).toBeLessThan(
    250,
  );
  expect(missingText(null, plan)).toBe("");
});
