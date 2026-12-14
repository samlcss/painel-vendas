// Único lugar para nomes e cores (azul e cinza sóbrio, escolhido com o usuário na etapa 4).

export const labels = {
  title: "Painel de vendas",
  subtitle: "Solte o CSV de vendas da loja para ver o painel.",
  cards: {
    revenue: "Faturamento",
    orders: "Pedidos",
    averageTicket: "Ticket médio",
  },
  charts: {
    byDay: "Faturamento por dia",
    byChannel: "Faturamento por canal",
    byMonth: "Faturamento por mês",
  },
};

// Cada cor vira a variável CSS --app-<nome>, usada pelo Tailwind (bg-<nome>, text-<nome>)
// e lida direto daqui pelo ECharts.
export const colors = {
  background: "#f8fafc",
  foreground: "#0f172a",
  primary: "#1d4ed8",
  surface: "#ffffff",
  muted: "#64748b",
  danger: "#b91c1c",
};

export function applyColors(root: HTMLElement): void {
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--app-${name}`, value);
  }
}
