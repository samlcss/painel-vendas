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
