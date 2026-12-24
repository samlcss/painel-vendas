import type { Page } from "@playwright/test";

// O painel geral abre sozinho; o de vendas fica em "Ajustar".
export async function openSales(page: Page): Promise<void> {
  await page.locator("#summary summary", { hasText: "Ajustar" }).click();
  await page.getByRole("button", { name: "Abrir o painel de vendas" }).click();
}

// Vai até a pergunta das colunas (se ainda não estiver nela) e confirma a sugestão.
export async function confirmMapping(page: Page): Promise<void> {
  if (!(await page.locator("#mapping").isVisible())) await openSales(page);
  await page.getByRole("button", { name: "Confirmar e ver o resumo" }).click();
}
