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

export function icon(path: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  for (const [k, v] of Object.entries({
    viewBox: "0 0 24 24",
    width: "18",
    height: "18",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  }))
    svg.setAttribute(k, v);
  const shape = document.createElementNS(ns, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

// Botão de modo noturno e seletor de paleta (ficam no topo da página, em #theme-controls).
export function mountThemeControls(initial: Theme): void {
  const theme = { ...initial };
  const box = byId("theme-controls");

  // Botão só com ícone: lua no modo claro (vai para o escuro), sol no modo escuro.
  // Fundo = cor do texto do tema: escuro no modo claro, claro no modo escuro.
  const toggle = el(
    "button",
    "grid size-9 place-items-center rounded-lg bg-foreground text-background",
  );
  toggle.type = "button";
  toggle.setAttribute("aria-label", "Modo noturno");
  const moon = icon("M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z");
  moon.dataset.icon = "lua";
  const sun = icon(
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  );
  sun.dataset.icon = "sol";
  toggle.append(moon, sun);
  const refreshToggle = () => {
    const dark = theme.mode === "escuro";
    toggle.setAttribute("aria-pressed", String(dark));
    moon.style.display = dark ? "none" : "";
    sun.style.display = dark ? "" : "none";
  };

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
  const label = el(
    "label",
    "sr-only text-sm text-muted sm:not-sr-only",
    "Paleta",
  );
  label.htmlFor = select.id;

  const change = () => {
    applyTheme(theme);
    saveTheme(theme);
    refreshToggle();
  };
  // Na impressão (PDF) o painel sai sempre no modo claro: economiza tinta e lê melhor no papel.
  window.addEventListener("beforeprint", () => {
    if (theme.mode === "escuro")
      applyTheme({ palette: theme.palette, mode: "claro" });
  });
  window.addEventListener("afterprint", () => applyTheme(theme));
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
