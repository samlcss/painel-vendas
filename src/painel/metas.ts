import {
  browserStorage,
  readEntry,
  type Store,
  writeEntry,
} from "../armazenamento.ts";
import { parseNumberBR } from "../leitura/valores.ts";

// Metas digitadas na tela (CLAUDE.md, seção 4.4). Chave "" = loja toda; as outras = segmento (nome normalizado).
export interface Goal {
  daily: number | null;
  monthly: number | null;
}
export type Goals = Record<string, Goal>;

const KEY = "painel-vendas:metas";

// Texto digitado → número. Vazio = sem meta. Aceita 1.500,00 e 1500; recusa texto e negativo.
export function parseGoal(
  text: string,
): { value: number | null } | { error: string } {
  if (text.trim() === "") return { value: null };
  const value = parseNumberBR(text);
  if (value === null || value < 0)
    return { error: "Digite um valor em reais, como 1.500,00." };
  // Centavos inteiros: o que a tela mostra (2 casas) é o que entra nas contas.
  // toPrecision evita 10,005 virar 10,00 por causa do ponto flutuante.
  return { value: Math.round(Number((value * 100).toPrecision(12))) / 100 };
}

const isMoney = (v: unknown): v is number | null =>
  v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);

export function loadGoals(
  signature: string,
  storage: Store | null = browserStorage(),
): Goals {
  const value = readEntry(storage, KEY, signature);
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return {};
  const goals: Goals = {};
  for (const [group, goal] of Object.entries(value)) {
    if (typeof goal !== "object" || goal === null) return {};
    const { daily, monthly } = goal as Record<string, unknown>;
    if (!isMoney(daily) || !isMoney(monthly)) return {};
    goals[group] = { daily, monthly };
  }
  return goals;
}

export function saveGoals(
  signature: string,
  goals: Goals,
  storage: Store | null = browserStorage(),
): void {
  writeEntry(storage, KEY, signature, goals);
}
