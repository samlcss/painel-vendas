import { describe, expect, it } from "vitest";
import {
  formatDateBR,
  formatValueBR,
  formatValueUS,
  generateAll,
  generateSales,
  HEADER,
  MAX_BYTES,
  OTHER_HEADER,
  toCsv,
} from "../tools/gerar_amostras.ts";

const samples = generateAll();
const text = (name: string) => samples[name] as string;
const lines = (name: string) => text(name).trimEnd().split("\r\n");

describe("gerador de amostras", () => {
  it("a mesma semente gera o mesmo arquivo", () => {
    expect(toCsv(generateSales(50, 7))).toBe(toCsv(generateSales(50, 7)));
  });

  it("formata valores e datas no padrão brasileiro e americano", () => {
    expect(formatValueBR(124990)).toBe("1.249,90");
    expect(formatValueUS(124990)).toBe("1249.90");
    expect(formatDateBR(new Date(2026, 11, 5, 9, 3), true)).toBe(
      "05/12/2026 09:03",
    );
  });

  it("pequeno.csv e grande.csv têm o cabeçalho e o número de linhas certos", () => {
    expect(lines("pequeno.csv")[0]).toBe(HEADER.join(";"));
    expect(lines("pequeno.csv")).toHaveLength(1001);
    expect(lines("grande.csv")).toHaveLength(100_001);
  });

  it("windows1252.csv grava Ç como um byte só (0xC7), não como UTF-8", () => {
    const bytes = Buffer.from(samples["windows1252.csv"] as Uint8Array);
    expect(bytes.includes(Buffer.from("VENDA SERVIÇO", "latin1"))).toBe(true);
    expect(bytes.includes(Buffer.from("Ç", "utf8"))).toBe(false);
  });

  it("virgula.csv usa vírgula e ponto decimal", () => {
    expect(lines("virgula.csv")[0]).toBe(HEADER.join(","));
    expect(lines("virgula.csv")).toHaveLength(1001);
    expect(lines("virgula.csv")[1]).toMatch(/,\d+\.\d{2},\w+$/);
  });

  it("põe aspas no campo com separador ou aspas, e dobra as aspas internas", () => {
    const [sale] = generateSales(1, 8);
    sale.customer = 'Silva, Souza "Filhos"';
    const row = toCsv([sale], { sep: "," }).split("\r\n")[1];
    expect(row).toContain(',"Silva, Souza ""Filhos""",');
    // Com ";" a vírgula não é separador, então não precisa de aspas.
    const rowSemicolon = toCsv([{ ...sale, customer: "Silva, Souza" }]).split(
      "\r\n",
    )[1];
    expect(rowSemicolon).toContain(";Silva, Souza;");
  });

  it("com_lixo.csv tem título no topo e linha de Total no fim", () => {
    const l = lines("com_lixo.csv");
    expect(l[0]).toMatch(/^RELATÓRIO/);
    expect(l[3]).toBe(HEADER.join(";"));
    expect(l.at(-1)).toMatch(/^Total;/);
  });

  it("por_item.csv repete o número do pedido", () => {
    const orders = lines("por_item.csv")
      .slice(1)
      .map((l) => l.split(";")[1]);
    expect(new Set(orders).size).toBeLessThan(orders.length);
  });

  it("outros_nomes.csv usa outros nomes de coluna e data com hora", () => {
    expect(lines("outros_nomes.csv")[0]).toBe(OTHER_HEADER.join(";"));
    expect(lines("outros_nomes.csv")[1]).toMatch(
      /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2};/,
    );
  });

  it("vazio.csv tem só o cabeçalho", () => {
    expect(lines("vazio.csv")).toEqual([HEADER.join(";")]);
  });

  it("falso.csv começa com a assinatura de ZIP e tem bytes nulos", () => {
    const bytes = samples["falso.csv"] as Uint8Array;
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(bytes.includes(0)).toBe(true);
  });

  it("grande_demais.csv passa de 30 MB", () => {
    expect(Buffer.byteLength(text("grande_demais.csv"))).toBeGreaterThan(
      MAX_BYTES,
    );
  });
});
