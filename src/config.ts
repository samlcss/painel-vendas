// Único lugar para nomes e cores. Valores PROVISÓRIOS e neutros:
// os definitivos serão escolhidos com o usuário na etapa 4.

export const labels = {
  title: "Painel de vendas",
  subtitle: "Solte o CSV de vendas da loja para ver o painel.",
};

// Cada cor vira a variável CSS --app-<nome>, usada pelo Tailwind (bg-<nome>, text-<nome>)
// e lida direto daqui pelo ECharts.
export const colors = {
  background: "#f8fafc",
  foreground: "#1f2937",
  primary: "#475569",
  surface: "#ffffff",
  muted: "#64748b",
  danger: "#b91c1c",
};

export function applyColors(root: HTMLElement): void {
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--app-${name}`, value);
  }
}
