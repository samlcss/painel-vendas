import { describe, expect, it } from "vitest";
import {
  CABECALHO,
  CABECALHO_OUTROS,
  dataBR,
  gerarTodas,
  gerarVendas,
  LIMITE_BYTES,
  paraCSV,
  valorBR,
  valorUS,
} from "../tools/gerar_amostras.ts";

const amostras = gerarTodas();
const texto = (nome: string) => amostras[nome] as string;
const linhas = (nome: string) => texto(nome).trimEnd().split("\r\n");

describe("gerador de amostras", () => {
  it("a mesma semente gera o mesmo arquivo", () => {
    expect(paraCSV(gerarVendas(50, 7))).toBe(paraCSV(gerarVendas(50, 7)));
  });

  it("formata valores e datas no padrão brasileiro e americano", () => {
    expect(valorBR(124990)).toBe("1.249,90");
    expect(valorUS(124990)).toBe("1249.90");
    expect(dataBR(new Date(2026, 11, 5, 9, 3), true)).toBe("05/12/2026 09:03");
  });

  it("pequeno.csv e grande.csv têm o cabeçalho e o número de linhas certos", () => {
    expect(linhas("pequeno.csv")[0]).toBe(CABECALHO.join(";"));
    expect(linhas("pequeno.csv")).toHaveLength(1001);
    expect(linhas("grande.csv")).toHaveLength(100_001);
  });

  it("windows1252.csv grava Ç como um byte só (0xC7), não como UTF-8", () => {
    const bytes = Buffer.from(amostras["windows1252.csv"] as Uint8Array);
    expect(bytes.includes(Buffer.from("VENDA SERVI\u00c7O", "latin1"))).toBe(
      true,
    );
    expect(bytes.includes(Buffer.from("Ç", "utf8"))).toBe(false);
  });

  it("virgula.csv usa vírgula, ponto decimal e aspas quando o campo tem vírgula", () => {
    expect(linhas("virgula.csv")[0]).toBe(CABECALHO.join(","));
    expect(linhas("virgula.csv")).toHaveLength(1001);
    expect(linhas("virgula.csv")[1]).toMatch(/,\d+\.\d{2},\w+$/);
  });

  it("com_lixo.csv tem título no topo e linha de Total no fim", () => {
    const l = linhas("com_lixo.csv");
    expect(l[0]).toMatch(/^RELATÓRIO/);
    expect(l[3]).toBe(CABECALHO.join(";"));
    expect(l.at(-1)).toMatch(/^Total;/);
  });

  it("por_item.csv repete o número do pedido", () => {
    const pedidos = linhas("por_item.csv")
      .slice(1)
      .map((l) => l.split(";")[1]);
    expect(new Set(pedidos).size).toBeLessThan(pedidos.length);
  });

  it("outros_nomes.csv usa outros nomes de coluna e data com hora", () => {
    expect(linhas("outros_nomes.csv")[0]).toBe(CABECALHO_OUTROS.join(";"));
    expect(linhas("outros_nomes.csv")[1]).toMatch(
      /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2};/,
    );
  });

  it("vazio.csv tem só o cabeçalho", () => {
    expect(linhas("vazio.csv")).toEqual([CABECALHO.join(";")]);
  });

  it("falso.csv começa com a assinatura de ZIP e tem bytes nulos", () => {
    const bytes = amostras["falso.csv"] as Uint8Array;
    expect([...bytes.slice(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(bytes.includes(0)).toBe(true);
  });

  it("grande_demais.csv passa de 30 MB", () => {
    expect(Buffer.byteLength(texto("grande_demais.csv"))).toBeGreaterThan(
      LIMITE_BYTES,
    );
  });
});
