import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colors, palettes } from "../src/config.ts";

// Garante que as cores ficam num só lugar: toda cor usada no CSS existe no config.ts.
it("toda variável --app-* do CSS existe em config.ts", () => {
  const css = readFileSync("src/estilo.css", "utf8");
  const used = [...css.matchAll(/var\(--app-([\w-]+)\)/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(0);
  for (const name of used) expect(Object.keys(colors)).toContain(name);
});

// Contraste (WCAG AA): 4,5 para 1 em texto; 3 para 1 em gráficos. Vale para as 4 combinações de tema.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const themes = Object.entries(palettes).flatMap(([name, p]) =>
  (["claro", "escuro"] as const).map(
    (mode) => [`${name} ${mode}`, p[mode]] as const,
  ),
);

describe.each(themes)("tema %s", (_name, p) => {
  it.each([
    ["foreground", "background"],
    ["foreground", "surface"],
    ["foreground", "tint"],
    ["primary", "background"],
    ["primary", "surface"],
    ["primary", "tint"],
    ["muted", "background"],
    ["muted", "surface"],
    ["muted", "tint"],
    ["danger", "background"],
    ["danger", "surface"],
    ["surface", "primary"], // texto dos botões
  ] as const)("texto: %s sobre %s tem pelo menos 4,5", (text, base) => {
    expect(contrast(p[text], p[base])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["accent", "goal"] as const)(
    "gráfico: %s sobre a folha tem pelo menos 3",
    (name) => {
      expect(contrast(p[name], p.surface)).toBeGreaterThanOrEqual(3);
    },
  );

  it("todas as cores são #rrggbb", () => {
    for (const value of Object.values(p))
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
  });
});

it("as quatro paletas têm exatamente as mesmas cores (papéis)", () => {
  const keys = Object.keys(palettes.padrao.claro).sort();
  for (const [, p] of themes) expect(Object.keys(p).sort()).toEqual(keys);
});
