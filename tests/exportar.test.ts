import { expect, it } from "vitest";
import { wrap } from "../src/painel/exportar.ts";

it("texto comprido quebra em linhas que cabem na imagem, sem perder nada", () => {
  // Cada letra mede 10 pontos.
  const ctx = {
    measureText: (text: string) => ({ width: text.length * 10 }) as TextMetrics,
  };
  const text = "Só Cliente: Ana Reis, Maria Souza, João Lima e mais 32.";
  const lines = wrap(ctx, text, 200);
  expect(lines.length).toBeGreaterThan(1);
  expect(lines.every((line) => line.length * 10 <= 200)).toBe(true);
  expect(lines.join(" ")).toBe(text);
  expect(wrap(ctx, "Só Turno: Noite.", 200)).toEqual(["Só Turno: Noite."]);
});
