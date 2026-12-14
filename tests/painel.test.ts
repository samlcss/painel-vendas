import { describe, expect, it } from "vitest";
import { loadCancelled, saveCancelled } from "../src/painel/opcoes.ts";

function fakeStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set("painel-vendas:cancelados", initial);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("status cancelados guardados", () => {
  it("guarda e devolve pelo formato do arquivo", () => {
    const storage = fakeStorage();
    saveCancelled("a|b", ["cancelado", "estornado"], storage);
    expect(loadCancelled("a|b", storage)).toEqual(["cancelado", "estornado"]);
    expect(loadCancelled("outro", storage)).toBeNull();
  });

  it("lista vazia também é uma escolha (nenhum cancelado)", () => {
    const storage = fakeStorage();
    saveCancelled("a|b", [], storage);
    expect(loadCancelled("a|b", storage)).toEqual([]);
  });

  it("ignora o que foi alterado à mão no navegador", () => {
    for (const bad of [
      "não é json",
      "[]",
      '{"a|b": "cancelado"}',
      '{"a|b": [1, 2]}',
      '{"constructor": ["x"]}',
    ]) {
      expect(loadCancelled("a|b", fakeStorage(bad))).toBeNull();
    }
    expect(loadCancelled("constructor", fakeStorage('{"a":["x"]}'))).toBeNull();
  });

  it("sem localStorage só não lembra", () => {
    expect(() => saveCancelled("a", ["x"], null)).not.toThrow();
    expect(loadCancelled("a", null)).toBeNull();
  });
});
