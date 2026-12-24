import { describe, expect, it } from "vitest";
import {
  formatDateBR,
  parseDateBR,
  parseNumberBR,
} from "../src/leitura/valores.ts";

describe("parseNumberBR", () => {
  it.each([
    ["1.249,90", 1249.9],
    ["1249,90", 1249.9],
    ["1249.90", 1249.9],
    ["1,249.90", 1249.9],
    ["1.249.380,50", 1249380.5],
    ["380", 380],
    ["0,5", 0.5],
    ["1.249", 1249], // milhar brasileiro (limite documentado em valores.ts)
    ["-1.249,90", -1249.9],
    ["R$ 1.249,90", 1249.9],
    ["-R$ 5,00", -5],
    ["R$ -5,00", -5],
    ["(10,00)", -10],
    ["R$ (1.249,90)", -1249.9],
    [" 10,00 ", 10],
  ])("%s → %s", (text, expected) => {
    expect(parseNumberBR(text)).toBe(expected);
  });

  it.each([
    "",
    "abc",
    "1,2,3",
    "1.249,90,1",
    "--5",
    "-R$ -5",
    "(-5)",
    "(11) 98888-7777",
    "1e5",
    "10 reais",
    "cancelado",
  ])("%j não é número", (text) => {
    expect(parseNumberBR(text)).toBeNull();
  });
});

describe("parseDateBR", () => {
  it("lê dd/mm/aaaa (05/12 é 5 de dezembro, não 12 de maio)", () => {
    expect(parseDateBR("05/12/2026")?.toISOString()).toBe(
      "2026-12-05T00:00:00.000Z",
    );
  });

  it("lê dd/mm/aaaa hh:mm e com segundos", () => {
    expect(parseDateBR("05/12/2026 14:30")?.toISOString()).toBe(
      "2026-12-05T14:30:00.000Z",
    );
    expect(parseDateBR("05/12/2026 14:30:15")?.toISOString()).toBe(
      "2026-12-05T14:30:15.000Z",
    );
  });

  it("lê aaaa-mm-dd (ISO), com e sem hora", () => {
    expect(parseDateBR("2026-12-05")?.toISOString()).toBe(
      "2026-12-05T00:00:00.000Z",
    );
    expect(parseDateBR("2026-12-05 14:30")?.toISOString()).toBe(
      "2026-12-05T14:30:00.000Z",
    );
    expect(parseDateBR("2026-12-05T14:30:15")?.toISOString()).toBe(
      "2026-12-05T14:30:15.000Z",
    );
  });

  it("aceita dia e mês com um dígito", () => {
    expect(parseDateBR("5/1/2026")?.toISOString()).toBe(
      "2026-01-05T00:00:00.000Z",
    );
  });

  it.each([
    "12/13/2026", // mês 13: seria mm/dd
    "31/02/2026", // dia que não existe
    "29/02/2026", // 2026 não é bissexto
    "05/12/26", // ano com 2 dígitos
    "2026-02-30", // ISO com dia que não existe
    "2026-13-05", // ISO com mês 13
    "26-12-05", // ISO com ano de 2 dígitos
    "2026/12/05", // ano primeiro com barra: formato não aceito
    "2026-12-05 25:00",
    "05/12/2026 25:00",
    "05/12/2026 10:75",
    "",
    "abc",
  ])("%j é inválida", (text) => {
    expect(parseDateBR(text)).toBeNull();
  });

  it("aceita 29/02 em ano bissexto", () => {
    expect(parseDateBR("29/02/2028")).not.toBeNull();
  });

  it("formatDateBR devolve dd/mm/aaaa", () => {
    expect(formatDateBR(new Date(Date.UTC(2026, 11, 5)))).toBe("05/12/2026");
  });
});
