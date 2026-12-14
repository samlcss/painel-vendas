import { describe, expect, it } from "vitest";
import { loadTheme, parseTheme, saveTheme } from "../src/tema.ts";

const fakeStorage = (initial?: string) => {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set("painel-vendas:tema", initial);
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
};

describe("parseTheme", () => {
  it("aceita um tema válido", () => {
    expect(parseTheme({ palette: "pastel", mode: "escuro" }, false)).toEqual({
      palette: "pastel",
      mode: "escuro",
    });
  });

  it("sem escolha, segue o computador: claro ou escuro", () => {
    expect(parseTheme(undefined, false)).toEqual({
      palette: "padrao",
      mode: "claro",
    });
    expect(parseTheme(undefined, true)).toEqual({
      palette: "padrao",
      mode: "escuro",
    });
  });

  it("valor adulterado cai no padrão, campo por campo", () => {
    expect(parseTheme({ palette: "neon", mode: "escuro" }, false)).toEqual({
      palette: "padrao",
      mode: "escuro",
    });
    expect(parseTheme({ palette: "pastel", mode: 5 }, true)).toEqual({
      palette: "pastel",
      mode: "escuro",
    });
    expect(parseTheme("pastel", false)).toEqual({
      palette: "padrao",
      mode: "claro",
    });
    expect(parseTheme({ palette: "constructor" }, false).palette).toBe(
      "padrao",
    );
  });
});

describe("tema guardado", () => {
  it("guarda e devolve", () => {
    const storage = fakeStorage();
    saveTheme({ palette: "pastel", mode: "escuro" }, storage);
    expect(loadTheme(false, storage)).toEqual({
      palette: "pastel",
      mode: "escuro",
    });
  });

  it("sem nada guardado usa o padrão do computador", () => {
    expect(loadTheme(true, fakeStorage())).toEqual({
      palette: "padrao",
      mode: "escuro",
    });
  });

  it("ignora JSON quebrado e sem localStorage só não lembra", () => {
    expect(loadTheme(false, fakeStorage("{quebrado"))).toEqual({
      palette: "padrao",
      mode: "claro",
    });
    expect(() =>
      saveTheme({ palette: "padrao", mode: "claro" }, null),
    ).not.toThrow();
    expect(loadTheme(false, null)).toEqual({
      palette: "padrao",
      mode: "claro",
    });
  });
});
