import { describe, expect, it } from "vitest";
import { REASON, readCsv } from "../src/leitura/ler.ts";
import {
  MAX_COLUMNS,
  MAX_ROWS,
  ReadError,
  validateFile,
} from "../src/leitura/validar.ts";
import { parseNumberBR } from "../src/leitura/valores.ts";
import {
  generateAll,
  generateSales,
  HEADER,
  MAX_BYTES,
  OTHER_HEADER,
  toCsv,
} from "../tools/gerar_amostras.ts";

const samples = generateAll();
const bytesOf = (name: string): Uint8Array => {
  const content = samples[name];
  return typeof content === "string"
    ? new TextEncoder().encode(content)
    : content;
};
const read = (name: string) => readCsv(name, bytesOf(name));
const text = (csv: string) => new TextEncoder().encode(csv);

describe("arquivos da seção 7 do CLAUDE.md", () => {
  it("pequeno.csv: abre, com cabeçalho e 1.000 linhas", () => {
    const result = read("pequeno.csv");
    expect(result.header).toEqual(HEADER);
    expect(result.rows).toHaveLength(1000);
    expect(result.ignoredCount).toBe(0);
    expect(result.delimiter).toBe(";");
    expect(result.encoding).toBe("UTF-8");
  });

  it("grande.csv: lê as 100 mil linhas", () => {
    expect(read("grande.csv").rows).toHaveLength(100_000);
  });

  it("windows1252.csv: SERVIÇO aparece certo", () => {
    const result = read("windows1252.csv");
    expect(result.encoding).toBe("Windows-1252");
    const channel = HEADER.indexOf("canal");
    expect(result.rows.some((row) => row[channel] === "VENDA SERVIÇO")).toBe(
      true,
    );
    expect(
      result.rows.some((row) => row.some((cell) => cell.includes("\ufffd"))),
    ).toBe(false);
  });

  it("virgula.csv: lê igual ao pequeno.csv", () => {
    const comma = read("virgula.csv");
    const semicolon = read("pequeno.csv");
    expect(comma.delimiter).toBe(",");
    expect(comma.header).toEqual(semicolon.header);
    const value = HEADER.indexOf("valor_total");
    // 1.249,90 e 1249.90 têm de dar o mesmo número.
    const normalize = (row: string[]) =>
      row.map((c, i) => (i === value ? parseNumberBR(c) : c));
    expect(comma.rows.map(normalize)).toEqual(semicolon.rows.map(normalize));
  });

  it("com_lixo.csv: ignora títulos e Total, e lista no resumo", () => {
    const result = read("com_lixo.csv");
    expect(result.header).toEqual(HEADER);
    expect(result.rows).toHaveLength(200);
    expect(result.ignoredCount).toBe(3);
    expect(result.ignoredByReason).toEqual({
      [REASON.title]: 2,
      [REASON.total]: 1,
    });
    expect(result.ignored.map((row) => row.line)).toEqual([1, 2, 205]);
    expect(result.ignored[0].text).toBe("RELATÓRIO DE VENDAS - LOJA CENTRO");
  });

  it("por_item.csv: lê todas as linhas, com número de pedido repetido", () => {
    const result = read("por_item.csv");
    const order = HEADER.indexOf("pedido");
    expect(result.rows).toHaveLength(1000);
    expect(new Set(result.rows.map((row) => row[order])).size).toBeLessThan(
      1000,
    );
  });

  it("outros_nomes.csv: devolve os nomes do cabeçalho", () => {
    const result = read("outros_nomes.csv");
    expect(result.header).toEqual(OTHER_HEADER);
    expect(result.rows).toHaveLength(300);
  });

  it("vazio.csv: mensagem de arquivo sem dados", () => {
    expect(() => read("vazio.csv")).toThrow(/Arquivo sem dados/);
  });

  it("falso.csv (ZIP renomeado): recusado", () => {
    expect(() => read("falso.csv")).toThrow(/não é um CSV de verdade/);
  });

  it("grande_demais.csv: recusado só pelo tamanho, sem ler o conteúdo", () => {
    const size = Buffer.byteLength(samples["grande_demais.csv"] as string);
    expect(size).toBeGreaterThan(MAX_BYTES);
    expect(() => validateFile("grande_demais.csv", size)).toThrow(
      /limite é 30 MB/,
    );
  });
});

describe("outros casos de leitura", () => {
  it("ignora o BOM no começo do arquivo", () => {
    const withBom = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...bytesOf("pequeno.csv"),
    ]);
    expect(readCsv("a.csv", withBom).header[0]).toBe("data");
  });

  it("lê arquivo com tabulação e com quebra de linha só com \\n", () => {
    const result = readCsv(
      "a.csv",
      text("data\tvalor\n05/12/2026\t10,00\n06/12/2026\t20,00\n"),
    );
    expect(result.delimiter).toBe("\t");
    expect(result.rows).toHaveLength(2);
  });

  it("não perde campo com quebra de linha dentro de aspas", () => {
    const result = readCsv(
      "a.csv",
      text('nome;valor\r\n"Ana\r\nSouza";10,00\r\nBia;5,00\r\n'),
    );
    expect(result.rows).toEqual([
      ["Ana\r\nSouza", "10,00"],
      ["Bia", "5,00"],
    ]);
  });

  it("ignora linha com número de colunas diferente e diz o motivo", () => {
    const result = readCsv("a.csv", text("a;b;c\r\n1;2;3\r\n4;5\r\n6;7;8\r\n"));
    expect(result.rows).toHaveLength(2);
    expect(result.ignoredByReason).toEqual({ [REASON.columns]: 1 });
  });

  it("não confunde cliente 'Total Ltda' com linha de total", () => {
    const result = readCsv(
      "a.csv",
      text(
        "cliente;canal;qtd;valor\r\nTotal Ltda;LOJA;2;10,00\r\nTotal;;;10,00\r\n",
      ),
    );
    expect(result.rows.map((row) => row[0])).toEqual(["Total Ltda"]);
    expect(result.ignoredByReason).toEqual({ [REASON.total]: 1 });
  });

  it.each([
    [
      "subtotal no meio",
      "setor;v\r\nA;10\r\nSubtotal;10\r\nB;5\r\n",
      ["A", "B"],
    ],
    ["subtotal com tudo cheio", "s;a;b\r\nA;1;2\r\nSub-total A;1;2\r\n", ["A"]],
    ["subtotal na 2ª coluna", "s;i;v\r\nA;x;1\r\nA;Subtotal;1\r\n", ["A"]],
    ["subtotal do Excel", "uf;i;v\r\nSP;x;1\r\nSP Total;;1\r\n", ["SP"]],
    [
      "total e rodapé",
      "s;a;b\r\nA;1;2\r\nTotal;1;2\r\nEmitido hoje;;\r\n",
      ["A", "Emitido hoje"],
    ],
    [
      "nome que termina em Total",
      "s;i;v\r\nPosto Total;x;1\r\n",
      ["Posto Total"],
    ],
  ])("linhas de total não entram na soma: %s", (_, csv, kept) => {
    const { rows } = readCsv("a.csv", text(csv));
    expect(rows.map((row) => row[0])).toEqual(kept);
  });

  it("mantém < e > do CSV como texto puro", () => {
    const result = readCsv(
      "a.csv",
      text("nome;valor\r\n<script>alert(1)</script>;10,00\r\n"),
    );
    expect(result.rows[0][0]).toBe("<script>alert(1)</script>");
  });

  it("em arquivo minúsculo, título e dados empatam e vence o formato mais largo", () => {
    const result = readCsv(
      "a.csv",
      text("Título\r\nOutro título\r\nnome;valor\r\nAna;10,00\r\n"),
    );
    expect(result.header).toEqual(["nome", "valor"]);
    expect(result.rows).toEqual([["Ana", "10,00"]]);
    expect(result.ignoredByReason).toEqual({ [REASON.title]: 2 });
  });

  it("aceita cabeçalho com coluna sem nome (data;pedido;;valor)", () => {
    const result = readCsv(
      "a.csv",
      text(
        "data;pedido;;valor\r\n05/12/2026;1;x;10,00\r\n06/12/2026;2;y;20,00\r\n",
      ),
    );
    expect(result.header).toEqual(["data", "pedido", "", "valor"]);
    expect(result.rows).toHaveLength(2);
    expect(result.ignoredCount).toBe(0);
  });

  it("não toma por cabeçalho um título preenchido só com separadores", () => {
    const result = readCsv(
      "a.csv",
      text(
        "Relatório;;;\r\ndata;pedido;cliente;valor\r\n05/12/2026;1;x;10,00\r\n06/12/2026;2;y;20,00\r\n",
      ),
    );
    expect(result.header).toEqual(["data", "pedido", "cliente", "valor"]);
    expect(result.ignoredByReason).toEqual({ [REASON.title]: 1 });
  });

  it("recusa aspas sem fechar", () => {
    expect(() => readCsv("a.csv", text('a;b\r\n"abc;1\r\n'))).toThrow(
      /aspas sem fechar/,
    );
  });

  it("recusa arquivo que não dá para separar em colunas", () => {
    expect(() =>
      readCsv("a.csv", text("só um texto\r\nsem colunas\r\n")),
    ).toThrow(/separar as colunas/);
  });

  it("recusa arquivo só com linhas em branco", () => {
    expect(() => readCsv("a.csv", text("\r\n\r\n  \r\n"))).toThrow(/vazio/);
  });
});

describe("limites de colunas e linhas", () => {
  it("aceita 200 colunas e recusa 201", () => {
    const csv = (n: number) => {
      const names = Array.from({ length: n }, (_, i) => `c${i}`).join(";");
      const values = Array.from({ length: n }, () => "1").join(";");
      return text(`${names}\r\n${values}\r\n`);
    };
    expect(readCsv("a.csv", csv(MAX_COLUMNS)).header).toHaveLength(MAX_COLUMNS);
    expect(() => readCsv("a.csv", csv(MAX_COLUMNS + 1))).toThrow(/201 colunas/);
  });

  it("aceita 500 mil linhas e recusa 500.001", () => {
    const csv = (n: number) => text(`a;b\r\n${"1;2\r\n".repeat(n)}`);
    expect(readCsv("a.csv", csv(MAX_ROWS)).rows).toHaveLength(MAX_ROWS);
    expect(() => readCsv("a.csv", csv(MAX_ROWS + 1))).toThrow(
      /mais de 500 mil linhas/,
    );
  });

  it("recusa muito mais linhas que o limite sem ler tudo", () => {
    const csv = text(`a;b\r\n${"1;2\r\n".repeat(MAX_ROWS + 5000)}`);
    expect(() => readCsv("a.csv", csv)).toThrow(ReadError);
  });
});

it("a mesma semente dá o mesmo resultado de leitura", () => {
  const csv = text(toCsv(generateSales(100, 9)));
  expect(readCsv("a.csv", csv)).toEqual(readCsv("a.csv", csv));
});
