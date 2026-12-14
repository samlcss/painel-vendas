import {
  browserStorage,
  readEntry,
  type Store,
  writeEntry,
} from "./armazenamento.ts";
import {
  applyColors,
  type Mode,
  type PaletteName,
  palettes,
} from "./config.ts";
import { byId, el } from "./dom.ts";

export interface Theme {
  palette: PaletteName;
  mode: Mode;
}

const KEY = "painel-vendas:tema";
const SCOPE = "global"; // o tema vale para o site todo, não para um formato de arquivo

// O que está no navegador pode ter sido alterado: confere campo por campo.
export function parseTheme(value: unknown, systemDark: boolean): Theme {
  const record =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const palette =
    typeof record.palette === "string" &&
    Object.hasOwn(palettes, record.palette)
      ? (record.palette as PaletteName)
      : "padrao";
  const mode =
    record.mode === "claro" || record.mode === "escuro"
      ? record.mode
      : systemDark
        ? "escuro"
        : "claro";
  return { palette, mode };
}

export const loadTheme = (
  systemDark: boolean,
  storage: Store | null = browserStorage(),
): Theme => parseTheme(readEntry(storage, KEY, SCOPE), systemDark);

export const saveTheme = (
  theme: Theme,
  storage: Store | null = browserStorage(),
): void => writeEntry(storage, KEY, SCOPE, theme);

// Os gráficos escutam este evento para trocar as cores sem recarregar.
export const THEME_EVENT = "temamudou";

export function applyTheme(theme: Theme): void {
  applyColors(document.documentElement, theme.palette, theme.mode);
  document.dispatchEvent(new CustomEvent(THEME_EVENT));
}

// Botão de modo noturno e seletor de paleta (ficam no topo da página, em #theme-controls).
export function mountThemeControls(initial: Theme): void {
  const theme = { ...initial };
  const box = byId("theme-controls");

  const toggle = el(
    "button",
    "rounded-lg border border-border bg-surface px-3 py-1.5 text-sm font-medium",
    "Modo noturno",
  );
  toggle.type = "button";
  const refreshToggle = () =>
    toggle.setAttribute("aria-pressed", String(theme.mode === "escuro"));

  const select = el(
    "select",
    "rounded-lg border border-border bg-surface px-2 py-1.5 text-sm",
  );
  select.id = "palette-select";
  for (const [name, { label }] of Object.entries(palettes)) {
    const option = new Option(label, name);
    option.selected = name === theme.palette;
    select.append(option);
  }
  const label = el("label", "text-sm text-muted", "Paleta");
  label.htmlFor = select.id;

  const change = () => {
    applyTheme(theme);
    saveTheme(theme);
    refreshToggle();
  };
  toggle.addEventListener("click", () => {
    theme.mode = theme.mode === "escuro" ? "claro" : "escuro";
    change();
  });
  select.addEventListener("change", () => {
    theme.palette = select.value as PaletteName;
    change();
  });

  const field = el("div", "flex items-center gap-2");
  field.append(label, select);
  box.replaceChildren(field, toggle);
  refreshToggle();
}
