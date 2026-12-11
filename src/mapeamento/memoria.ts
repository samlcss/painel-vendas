import { FIELDS, type Mapping } from "./campos.ts";
import { normalizeName } from "./sugerir.ts";

const KEY = "painel-vendas:mapeamentos";

type Store = Pick<Storage, "getItem" | "setItem">;

// O navegador pode negar o localStorage (modo privado, política da empresa): sem ele, só não há memória.
function browserStorage(): Store | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

// "Assinatura" do formato: a lista de colunas, sem diferença de maiúsculas, acentos ou espaços.
export const headerSignature = (header: string[]): string =>
  header.map(normalizeName).join("|");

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

// Só devolve um mapeamento que ainda faz sentido para este cabeçalho (o que está no navegador pode ter sido alterado).
function asMapping(value: unknown, columnCount: number): Mapping | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const mapping = {} as Mapping;
  const used = new Set<number>();
  for (const { key, required } of FIELDS) {
    const col = record[key];
    if (col === null && !required) mapping[key] = null;
    else if (
      Number.isInteger(col) &&
      (col as number) >= 0 &&
      (col as number) < columnCount
    ) {
      if (used.has(col as number)) return null; // dois campos na mesma coluna
      used.add(col as number);
      mapping[key] = col as number;
    } else return null;
  }
  return mapping;
}

export function loadMapping(
  signature: string,
  columnCount: number,
  storage: Store | null = browserStorage(),
): Mapping | null {
  if (!storage) return null;
  const all = readAll(storage);
  return asMapping(
    Object.hasOwn(all, signature) ? all[signature] : undefined,
    columnCount,
  );
}

export function saveMapping(
  signature: string,
  mapping: Mapping,
  storage: Store | null = browserStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      KEY,
      JSON.stringify({ ...readAll(storage), [signature]: mapping }),
    );
  } catch {
    // Sem espaço ou sem permissão: o painel funciona, só não lembra da escolha.
  }
}
