import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { REASON, readCsv } from "../src/leitura/ler.ts";
import {
  detectDecimal,
  parseDateBR,
  parseNumberBR,
} from "../src/leitura/valores.ts";
import { cellText, readXlsx } from "../src/leitura/xlsx.ts";
import { profileColumns } from "../src/perfil/perfil.ts";
import { toXlsx } from "../tools/planilhas.ts";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("readXlsx", () => {
  it("lê texto, número, data e verdadeiro/falso, sem perder casas decimais", async () => {
    const file = toXlsx({
      Dados: [
        ["data", "peso", "ok", "item"],
        [day("2026-12-05"), 1.249, true, "Pão & <b>"],
        [new Date("2026-12-06T14:30:00Z"), 1249, false, null],
      ],
    });
    const result = await readXlsx("a.xlsx", file);
    expect(result.header).toEqual(["data", "peso", "ok", "item"]);
    expect(result.rows).toEqual([
      ["2026-12-05", "1,2490", "Sim", "Pão & <b>"],
      ["2026-12-06 14:30:00", "1249", "Não", ""],
    ]);
    expect(result.rows.map((row) => parseNumberBR(row[1]))).toEqual([
      1.249, 1249,
    ]);
    expect(parseDateBR(result.rows[1][0])).not.toBeNull();
    expect(result.encoding).toBeUndefined();
  });

  it("hora sem data continua hora, mesmo acima de 24h", async () => {
    const file = toXlsx({
      A: [
        ["nome", "tempo"],
        ["a", { n: 8.5 / 24, as: "time" }],
        ["b", { n: 30.25 / 24, as: "time" }],
        ["c", { n: 72 / 24, as: "time" }],
        ["d", { n: 100, as: "time" }],
      ],
    });
    const { rows } = await readXlsx("a.xlsx", file);
    expect(rows.map((row) => row[1])).toEqual([
      "08:30",
      "30:15",
      "72:00",
      "2400:00",
    ]);
  });

  it("usa o formato da célula: porcentagem vira média e R$ vira dinheiro", async () => {
    const file = toXlsx({
      A: [
        ["item", "desconto", "parte"],
        ["a", { n: 0.07, as: "percent" }, { n: 1249.9, as: "money" }],
        ["b", { n: 0.15, as: "percent" }, { n: -5, as: "money" }],
      ],
    });
    const { header, rows } = await readXlsx("a.xlsx", file);
    expect(rows).toEqual([
      ["a", "7%", "R$ 1249,9"],
      ["b", "15%", "-R$ 5"],
    ]);
    const [, discount, money] = profileColumns(header, rows);
    expect(discount).toMatchObject({ role: "avg", percent: true });
    expect(discount.numbers).toEqual([7, 15]);
    expect(money).toMatchObject({ role: "sum", money: true });
    expect(money.numbers).toEqual([1249.9, -5]);
  });

  it("abre a aba com mais dados e lista as outras (sem as vazias)", async () => {
    const file = toXlsx({
      Capa: [["Relatório", "2026"]],
      Vazia: [],
      Itens: [
        ["item", "qtd"],
        ["a", 1],
        ["b", 2],
      ],
      Outra: [
        ["x", "y"],
        ["1", 5],
      ],
    });
    const result = await readXlsx("a.xlsx", file);
    expect(result.sheet).toBe("Itens");
    expect(result.sheets).toEqual(["Capa", "Itens", "Outra"]);
    expect((await readXlsx("a.xlsx", file, "Outra")).rows).toEqual([
      ["1", "5"],
    ]);
  });

  it("aceita tabela que não começa no canto, com título e total", async () => {
    const file = toXlsx({
      P: [
        [null, null, null, null],
        [null, "Despesas de 2026", null, null],
        [null, "categoria", "mês", "valor"],
        [null, "Luz", "jan", 10],
        [null, "Água", "jan", 20],
        [null, "Total", null, 30],
      ],
    });
    const result = await readXlsx("a.xlsx", file);
    expect(result.header).toEqual(["categoria", "mês", "valor"]);
    expect(result.rows).toHaveLength(2);
    expect(result.ignoredByReason).toEqual({
      [REASON.title]: 1,
      [REASON.total]: 1,
    });
  });

  it("recusa arquivo que não é .xlsx, com senha, quebrado, vazio e bomba ZIP", async () => {
    const read = (bytes: Uint8Array<ArrayBuffer>) => readXlsx("a.xlsx", bytes);
    await expect(read(new Uint8Array([0x61, 0x3b]))).rejects.toThrow(
      /não é um \.xlsx de verdade/,
    );
    await expect(
      read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])),
    ).rejects.toThrow(/senha/);
    await expect(
      read(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])),
    ).rejects.toThrow(/Não consegui abrir/);
    await expect(
      read(zipSync({ "a.txt": strToU8("oi") }) as Uint8Array<ArrayBuffer>),
    ).rejects.toThrow(/Não consegui abrir/);
    await expect(read(toXlsx({ A: [] }))).rejects.toThrow(/vazia/);
    const bomb = zipSync({
      "xl/worksheets/sheet1.xml": new Uint8Array(201 * 1024 * 1024),
    }) as Uint8Array<ArrayBuffer>;
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await expect(read(bomb)).rejects.toThrow(/grande demais/);
  });
});

it("cellText não usa notação científica nem mostra ruído do ponto flutuante", () => {
  expect(cellText(0.1 + 0.2)).toBe("0,3");
  expect(cellText(0.0000001)).toBe("0,0000001000");
  expect(cellText(-12.5)).toBe("-12,5");
});

describe("separador decimal da coluna", () => {
  it.each([
    [["0.125", "1.249"], "."],
    [["10.50", "1.249"], "."],
    [["1.249,90", "1.249"], ","],
    [["1.249", "2.500"], null],
    [["1,5", "1.5"], null],
    [["10", "abc"], null],
    [["Coca 1.5L", "1.249"], null], // texto não vota
    [["R$ 10.50", "-3.5%"], "."],
  ] as const)("%j → %s", (cells, expected) => {
    expect(detectDecimal(cells)).toBe(expected);
  });

  it("com ponto decimal conhecido, 1.249 é 1,249 e 1,249 é mil", () => {
    expect(parseNumberBR("1.249", ".")).toBe(1.249);
    expect(parseNumberBR("0.125", ".")).toBe(0.125);
    expect(parseNumberBR("1,249", ".")).toBe(1249);
    expect(parseNumberBR("-1,249.90", ".")).toBe(-1249.9);
    expect(parseNumberBR("1.249", ",")).toBe(1249);
  });
});

it("última linha chamada Total sai, mesmo com todas as células cheias", () => {
  const csv = "mes;receita\r\njan;100\r\nfev;200\r\nTotal;300\r\n";
  const result = readCsv("a.csv", new TextEncoder().encode(csv));
  expect(result.rows).toEqual([
    ["jan", "100"],
    ["fev", "200"],
  ]);
  expect(result.ignoredByReason).toEqual({ [REASON.total]: 1 });
});
