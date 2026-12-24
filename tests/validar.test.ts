import { describe, expect, it } from "vitest";
import { decodeText } from "../src/leitura/codificacao.ts";
import { detectDelimiter } from "../src/leitura/separador.ts";
import {
  MAX_BYTES,
  ReadError,
  validateBytes,
  validateFile,
} from "../src/leitura/validar.ts";

describe("validateFile (antes de ler o arquivo)", () => {
  it("aceita .csv e .xlsx em qualquer caixa de letras", () => {
    expect(() => validateFile("vendas.csv", 1000)).not.toThrow();
    expect(() => validateFile("VENDAS.CSV", 1000)).not.toThrow();
    expect(() => validateFile("Vendas.XLSX", 1000)).not.toThrow();
  });

  it("aceita exatamente 30 MB e recusa 1 byte a mais", () => {
    expect(() => validateFile("a.csv", MAX_BYTES)).not.toThrow();
    expect(() => validateFile("a.csv", MAX_BYTES + 1)).toThrow(
      /limite é 30 MB/,
    );
  });

  it("recusa arquivo vazio", () => {
    expect(() => validateFile("a.csv", 0)).toThrow(/vazio/);
  });

  it.each(["a.xls", "A.XLS", "a.xlsm", "a.xlsb"])(
    "%s pede para salvar como .xlsx ou CSV",
    (name) => {
      expect(() => validateFile(name, 1000)).toThrow(
        "Salve como .xlsx ou CSV e tente de novo.",
      );
    },
  );

  it.each(["a.txt", "a.pdf", "a", "a.csv.exe"])("recusa %s", (name) => {
    expect(() => validateFile(name, 1000)).toThrow(ReadError);
  });
});

describe("validateBytes (tipo real do arquivo)", () => {
  const start = (...bytes: number[]) =>
    new Uint8Array([...bytes, 0x41, 0x41, 0x41]);

  it.each([
    ["ZIP / xlsx", start(0x50, 0x4b, 0x03, 0x04)],
    ["xls antigo", start(0xd0, 0xcf, 0x11, 0xe0)],
    ["PDF", start(0x25, 0x50, 0x44, 0x46)],
    ["GZIP", start(0x1f, 0x8b)],
    ["PNG", start(0x89, 0x50, 0x4e, 0x47)],
    ["executável (ELF)", start(0x7f, 0x45, 0x4c, 0x46)],
  ])(
    "recusa %s pelos primeiros bytes, mesmo sem bytes nulos",
    (_name, bytes) => {
      expect(() => validateBytes(bytes)).toThrow(/não é um CSV de verdade/);
    },
  );

  it("recusa byte nulo no meio do arquivo (ex.: UTF-16)", () => {
    const utf16 = new Uint8Array([0x61, 0x00, 0x62, 0x00]);
    expect(() => validateBytes(utf16)).toThrow(/bytes nulos/);
  });

  it("aceita texto comum, com ou sem BOM", () => {
    const text = new TextEncoder().encode("data;valor\r\n05/12/2026;10,00\r\n");
    expect(() => validateBytes(text)).not.toThrow();
    expect(() =>
      validateBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...text])),
    ).not.toThrow();
  });
});

describe("decodeText", () => {
  it("lê UTF-8 e tira o BOM", () => {
    const bytes = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...new TextEncoder().encode("SERVIÇO"),
    ]);
    expect(decodeText(bytes)).toEqual({ text: "SERVIÇO", encoding: "UTF-8" });
  });

  it("cai para Windows-1252 quando não é UTF-8 válido", () => {
    const bytes = Buffer.from("SERVIÇO é útil", "latin1");
    expect(decodeText(bytes)).toEqual({
      text: "SERVIÇO é útil",
      encoding: "Windows-1252",
    });
  });
});

describe("detectDelimiter", () => {
  it.each([
    ["ponto e vírgula", "a;b;c\r\n1;2;3\r\n4;5;6\r\n", ";"],
    ["vírgula", "a,b,c\r\n1,2,3\r\n4,5,6\r\n", ","],
    ["tabulação", "a\tb\tc\r\n1\t2\t3\r\n", "\t"],
    ["barra vertical", "a|b|c\r\n1|2|3\r\n", "|"],
  ])("detecta %s", (_name, text, expected) => {
    expect(detectDelimiter(text)).toBe(expected);
  });

  it("ignora linhas de título e vírgulas dos números brasileiros", () => {
    const text =
      "RELATÓRIO\r\nPeríodo: tal\r\na;b;c\r\n1;1.249,90;x\r\n2;380,00;y\r\n3;45,50;z\r\n";
    expect(detectDelimiter(text)).toBe(";");
  });

  it("não se confunde com vírgula dentro de nome entre aspas", () => {
    const text = 'a;b;c\r\n1;"Silva, Souza";x\r\n2;Ana;y\r\n3;Bia;z\r\n';
    expect(detectDelimiter(text)).toBe(";");
  });
});
