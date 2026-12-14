import {
  browserStorage,
  readEntry,
  type Store,
  writeEntry,
} from "../armazenamento.ts";

// Quais valores da coluna Status contam como cancelado, lembrados pelo formato do arquivo
// (mesma "assinatura" do mapeamento).
const KEY = "painel-vendas:cancelados";

export function loadCancelled(
  signature: string,
  storage: Store | null = browserStorage(),
): string[] | null {
  const value = readEntry(storage, KEY, signature);
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? value
    : null;
}

export function saveCancelled(
  signature: string,
  values: string[],
  storage: Store | null = browserStorage(),
): void {
  writeEntry(storage, KEY, signature, values);
}
