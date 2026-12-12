// Quais valores da coluna Status contam como cancelado, lembrados pelo formato do arquivo
// (mesma "assinatura" do mapeamento). O que está no navegador pode ter sido alterado: confere ao ler.
const KEY = "painel-vendas:cancelados";

type Store = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAll(storage: Store): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? "{}");
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function loadCancelled(
  signature: string,
  storage: Store | null = browserStorage(),
): string[] | null {
  if (!storage) return null;
  const all = readAll(storage);
  const value = Object.hasOwn(all, signature) ? all[signature] : undefined;
  return Array.isArray(value) && value.every((v) => typeof v === "string")
    ? value
    : null;
}

export function saveCancelled(
  signature: string,
  values: string[],
  storage: Store | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      KEY,
      JSON.stringify({ ...readAll(storage), [signature]: values }),
    );
  } catch {
    // Sem espaço ou sem permissão: o painel funciona, só não lembra da escolha.
  }
}
