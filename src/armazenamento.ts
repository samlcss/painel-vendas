// Memória do navegador (localStorage): um objeto { assinatura-do-arquivo: valor } por chave.
// O que está lá pode ter sido alterado à mão: quem lê confere o formato do valor.
export type Store = Pick<Storage, "getItem" | "setItem">;

// O navegador pode negar o localStorage (modo privado, política da empresa): sem ele, só não há memória.
export function browserStorage(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readAll(storage: Store, key: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(key) ?? "{}");
    return typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function readEntry(
  storage: Store | null,
  key: string,
  signature: string,
): unknown {
  if (!storage) return undefined;
  const all = readAll(storage, key);
  return Object.hasOwn(all, signature) ? all[signature] : undefined;
}

export function writeEntry(
  storage: Store | null,
  key: string,
  signature: string,
  value: unknown,
): void {
  if (!storage) return;
  try {
    storage.setItem(
      key,
      JSON.stringify({ ...readAll(storage, key), [signature]: value }),
    );
  } catch {
    // Sem espaço ou sem permissão: o painel funciona, só não lembra da escolha.
  }
}
