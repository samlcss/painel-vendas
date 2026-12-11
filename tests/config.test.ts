import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { cores } from "../src/config.ts";

// Garante que as cores ficam num só lugar: toda cor usada no CSS existe no config.ts.
it("toda variável --cor-* do CSS existe em config.ts", () => {
  const css = readFileSync("src/estilo.css", "utf8");
  const usadas = [...css.matchAll(/var\(--cor-([\w-]+)\)/g)].map((m) => m[1]);
  expect(usadas.length).toBeGreaterThan(0);
  for (const nome of usadas) expect(Object.keys(cores)).toContain(nome);
});
