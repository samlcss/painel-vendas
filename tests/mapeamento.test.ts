import { describe, expect, it } from "vitest";
import { dateRange } from "../src/leitura/periodo.ts";
import type { Mapping } from "../src/mapeamento/campos.ts";
import {
  headerSignature,
  loadMapping,
  saveMapping,
} from "../src/mapeamento/memoria.ts";
import { normalizeName, suggestMapping } from "../src/mapeamento/sugerir.ts";
import { validateMapping } from "../src/mapeamento/validar.ts";
import { HEADER, OTHER_HEADER } from "../tools/gerar_amostras.ts";

const none: Mapping = {
  date: null,
  value: null,
  channel: null,
  order: null,
  type: null,
  segment: null,
  status: null,
};

describe("suggestMapping", () => {
  it("prefere valor_bruto a qtd_total para Valor", () => {
    const m = suggestMapping(["data", "canal", "qtd_total", "valor_bruto"]);
    expect(m.value).toBe(3);
  });

  it("acerta o formato do pequeno.csv", () => {
    expect(suggestMapping(HEADER)).toEqual({
      date: 0,
      order: 1,
      channel: 3,
      type: 4,
      segment: 5,
      value: 7,
      status: 8,
    });
  });

  it("acerta os outros nomes do outros_nomes.csv (dt_emissao, vlr_total...)", () => {
    expect(suggestMapping(OTHER_HEADER)).toEqual({
      date: 0,
      order: 1,
      channel: 3,
      type: 4,
      segment: 5,
      value: 7,
      status: 8,
    });
  });

  it("ignora maiúsculas, acentos e espaços", () => {
    const header = [
      "Data Emissão",
      "Nº Pedido",
      "VALOR TOTAL",
      "Canal de Venda",
      "Situação",
    ];
    const mapping = suggestMapping(header);
    expect(mapping.date).toBe(0);
    expect(mapping.value).toBe(2);
    expect(mapping.channel).toBe(3);
    expect(mapping.status).toBe(4);
  });

  it("prefere valor_total a valor_unitario", () => {
    expect(
      suggestMapping(["valor_unitario", "valor_total", "data", "canal"]).value,
    ).toBe(1);
  });

  it("não usa a mesma coluna para dois campos", () => {
    const mapping = suggestMapping(["tipo_cliente", "data", "valor", "canal"]);
    expect(mapping.segment).toBe(0);
    expect(mapping.type).toBeNull();
  });

  it("deixa vazio o campo sem nome parecido", () => {
    expect(suggestMapping(["aaa", "bbb", "ccc"])).toEqual(none);
  });

  it("normalizeName", () => {
    expect(normalizeName("  Data/Emissão (dd) ")).toBe("data_emissao_dd");
  });
});

// localStorage de mentira, só na memória.
function fakeStorage(initial?: string) {
  let value = initial;
  return {
    getItem: () => value ?? null,
    setItem: (_key: string, next: string) => {
      value = next;
    },
  };
}

describe("memória do mapeamento", () => {
  const mapping: Mapping = { ...none, date: 0, value: 7, channel: 3 };
  const signature = headerSignature(HEADER);

  it("guarda e devolve pelo cabeçalho", () => {
    const storage = fakeStorage();
    saveMapping(signature, mapping, storage);
    expect(loadMapping(signature, HEADER.length, storage)).toEqual(mapping);
  });

  it("ignora um mapeamento adulterado com a mesma coluna em dois campos", () => {
    const storage = fakeStorage();
    saveMapping(signature, { ...none, date: 0, value: 0, channel: 3 }, storage);
    expect(loadMapping(signature, HEADER.length, storage)).toBeNull();
  });

  it("assinatura herdada do JavaScript não vira mapeamento", () => {
    const storage = fakeStorage();
    saveMapping(signature, mapping, storage);
    expect(loadMapping("constructor", HEADER.length, storage)).toBeNull();
  });

  it("formato diferente não reaproveita a escolha", () => {
    const storage = fakeStorage();
    saveMapping(signature, mapping, storage);
    expect(
      loadMapping(headerSignature(OTHER_HEADER), OTHER_HEADER.length, storage),
    ).toBeNull();
    expect(
      loadMapping(
        headerSignature([...HEADER, "extra"]),
        HEADER.length + 1,
        storage,
      ),
    ).toBeNull();
    expect(
      loadMapping(
        headerSignature([...HEADER].reverse()),
        HEADER.length,
        storage,
      ),
    ).toBeNull();
  });

  it("a assinatura ignora maiúsculas e acentos", () => {
    expect(headerSignature(["Data", "Situação"])).toBe(
      headerSignature(["data", "situacao"]),
    );
  });

  it("guarda vários formatos ao mesmo tempo", () => {
    const storage = fakeStorage();
    saveMapping(signature, mapping, storage);
    const other = { ...mapping, date: 1 };
    saveMapping(headerSignature(OTHER_HEADER), other, storage);
    expect(loadMapping(signature, HEADER.length, storage)).toEqual(mapping);
    expect(
      loadMapping(headerSignature(OTHER_HEADER), OTHER_HEADER.length, storage),
    ).toEqual(other);
  });

  it.each([
    ["JSON quebrado", "{não é json"],
    ["lista em vez de objeto", "[]"],
    ["mapeamento incompleto", JSON.stringify({ [signature]: { date: 0 } })],
    [
      "coluna fora do cabeçalho",
      JSON.stringify({
        [signature]: { ...none, date: 0, value: 99, channel: 3 },
      }),
    ],
    [
      "campo obrigatório vazio",
      JSON.stringify({ [signature]: { ...none, date: 0, value: 7 } }),
    ],
    [
      "índice que não é número",
      JSON.stringify({
        [signature]: { ...none, date: "0", value: 7, channel: 3 },
      }),
    ],
  ])(
    "ignora o que está no navegador quando é inválido: %s",
    (_name, stored) => {
      expect(
        loadMapping(signature, HEADER.length, fakeStorage(stored)),
      ).toBeNull();
    },
  );

  it("sem localStorage ou com erro ao gravar, não quebra", () => {
    expect(loadMapping(signature, HEADER.length, null)).toBeNull();
    expect(() => saveMapping(signature, mapping, null)).not.toThrow();
    const broken = {
      getItem: () => {
        throw new Error("negado");
      },
      setItem: () => {
        throw new Error("cheio");
      },
    };
    expect(loadMapping(signature, HEADER.length, broken)).toBeNull();
    expect(() => saveMapping(signature, mapping, broken)).not.toThrow();
  });
});

describe("validateMapping", () => {
  const header = ["data", "valor", "canal", "cliente"];
  const rows = [
    ["05/12/2026", "10,00", "LOJA", "Ana"],
    ["06/12/2026", "20,00", "REVENDA", "Bia"],
  ];
  const good: Mapping = { ...none, date: 0, value: 1, channel: 2 };

  it("aceita um mapeamento bom", () => {
    expect(validateMapping(good, header, rows)).toBeNull();
  });

  it.each([
    ["date", "Escolha a coluna de Data."],
    ["value", "Escolha a coluna de Valor."],
    ["channel", "Escolha a coluna de Canal."],
  ] as const)("exige %s", (key, message) => {
    expect(validateMapping({ ...good, [key]: null }, header, rows)).toBe(
      message,
    );
  });

  it("acha valores mesmo quando as primeiras 300 linhas estão vazias", () => {
    const empties = Array.from({ length: 300 }, () => ["", "", "LOJA", "x"]);
    const filled = [["05/12/2026", "10,00", "LOJA", "Ana"]];
    expect(validateMapping(good, header, [...empties, ...filled])).toBeNull();
  });

  it("recusa a mesma coluna em dois campos", () => {
    expect(validateMapping({ ...good, channel: 0 }, header, rows)).toBe(
      'A coluna "data" foi escolhida para Data e para Canal. Cada campo precisa de uma coluna diferente.',
    );
  });

  it("recusa coluna de data que não tem datas", () => {
    expect(validateMapping({ ...good, date: 3 }, header, rows)).toBe(
      'Na coluna "cliente" só 0% dos valores parecem datas (dd/mm/aaaa ou aaaa-mm-dd). Confira se é a coluna de Data.',
    );
  });

  it("recusa coluna de valor que não tem números", () => {
    expect(validateMapping({ ...good, value: 3 }, header, rows)).toContain(
      "só 0% dos valores parecem números",
    );
  });

  it("aceita coluna com algumas células vazias ou ruins (mais da metade boa)", () => {
    const messy = [
      ...rows,
      ["", "10,00", "LOJA", ""],
      ["xx", "10,00", "LOJA", ""],
      ["07/12/2026", "-", "LOJA", ""],
    ];
    expect(validateMapping(good, header, messy)).toBeNull();
  });

  it("recusa coluna toda vazia", () => {
    const empty = rows.map((row) => ["", row[1], row[2], row[3]]);
    expect(validateMapping(good, header, empty)).toContain("só 0%");
  });

  it("dá nome à coluna sem nome", () => {
    expect(
      validateMapping(
        { ...good, date: 3 },
        ["data", "valor", "canal", ""],
        rows,
      ),
    ).toContain('"coluna 4"');
  });
});

describe("dateRange", () => {
  it("acha a primeira e a última data, ignorando o que não é data", () => {
    const rows = [
      ["06/12/2026 14:30"],
      ["lixo"],
      ["01/12/2026"],
      [""],
      ["31/12/2026 23:59"],
    ];
    expect(dateRange(rows, 0)).toEqual({
      from: "01/12/2026",
      to: "31/12/2026",
    });
  });

  it("devolve null quando não há nenhuma data", () => {
    expect(dateRange([["a"], ["b"]], 0)).toBeNull();
  });

  it("usa a coluna pedida", () => {
    expect(dateRange([["x", "05/01/2026"]], 1)).toEqual({
      from: "05/01/2026",
      to: "05/01/2026",
    });
  });
});
