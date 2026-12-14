import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { colors } from "../src/config.ts";

// Garante que as cores ficam num só lugar: toda cor usada no CSS existe no config.ts.
it("toda variável --app-* do CSS existe em config.ts", () => {
  const css = readFileSync("src/estilo.css", "utf8");
  const used = [...css.matchAll(/var\(--app-([\w-]+)\)/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(0);
  for (const name of used) expect(Object.keys(colors)).toContain(name);
});

// Contraste mínimo de texto (WCAG AA): 4,5 para 1. Confere os pares de cor realmente usados nas telas.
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

it.each([
  ["foreground", "background"],
  ["foreground", "surface"],
  ["primary", "background"],
  ["primary", "surface"],
  ["muted", "background"],
  ["muted", "surface"],
  ["danger", "background"],
  ["danger", "surface"],
  ["surface", "primary"], // texto dos botões
] as const)("contraste de %s sobre %s é pelo menos 4,5", (text, base) => {
  expect(contrast(colors[text], colors[base])).toBeGreaterThanOrEqual(4.5);
});
