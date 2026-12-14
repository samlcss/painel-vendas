// Único lugar para nomes e cores. Os nomes dos cartões e a paleta azul e cinza foram escolhidos com o
// usuário (etapa 4); a paleta pastel e o modo noturno vieram na etapa 7.

export const labels = {
  title: "Painel de vendas",
  subtitle: "Solte o CSV de vendas da loja e veja o painel.",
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

// Papéis das cores (cada uma vira a variável CSS --app-<nome>, usada pelo Tailwind e lida pelo ECharts):
// background: fundo da página | surface: folhas (gráficos, formulários) | tint: fundo de destaque suave
// foreground: texto | muted: texto de apoio | primary: links, títulos e botões (texto: precisa de contraste)
// accent: preenchimento de barras e linhas (gráfico: contraste mínimo 3:1) | goal: linha da meta
// danger: erros | border: linhas finas
export interface Palette {
  background: string;
  surface: string;
  tint: string;
  foreground: string;
  muted: string;
  primary: string;
  accent: string;
  goal: string;
  danger: string;
  border: string;
}

export type Mode = "claro" | "escuro";
export type PaletteName = "padrao" | "pastel";

export const palettes: Record<
  PaletteName,
  { label: string; claro: Palette; escuro: Palette }
> = {
  padrao: {
    label: "Azul e cinza",
    claro: {
      background: "#f3f5f9",
      surface: "#ffffff",
      tint: "#e8eefc",
      foreground: "#14213d",
      muted: "#556377",
      primary: "#1f4fd8",
      accent: "#1f4fd8",
      goal: "#b45309",
      danger: "#b91c1c",
      border: "#d9dfe9",
    },
    escuro: {
      background: "#0d1424",
      surface: "#151e33",
      tint: "#1c2742",
      foreground: "#e6ebf5",
      muted: "#9aa8c0",
      primary: "#8aaaff",
      accent: "#7ea2ff",
      goal: "#f0b254",
      danger: "#ff8f8f",
      border: "#27324d",
    },
  },
  pastel: {
    label: "Pastel",
    claro: {
      background: "#f6f3fb",
      surface: "#ffffff",
      tint: "#e9f4ef",
      foreground: "#34304a",
      muted: "#6a6585",
      primary: "#5a55b0",
      accent: "#6a8fd6",
      goal: "#b8512f",
      danger: "#b4343f",
      border: "#ddd6ec",
    },
    escuro: {
      background: "#1c1a2b",
      surface: "#25223a",
      tint: "#2d2a45",
      foreground: "#ece9f7",
      muted: "#aaa5c6",
      primary: "#b9b3ff",
      accent: "#93abea",
      goal: "#ffb199",
      danger: "#ff9aa2",
      border: "#3a3659",
    },
  },
};

// Cores em uso agora (muda quando a pessoa troca de tema). O ECharts lê daqui.
export const colors: Palette = { ...palettes.padrao.claro };

export function applyColors(
  root: HTMLElement,
  palette: PaletteName,
  mode: Mode,
): void {
  Object.assign(colors, palettes[palette][mode]);
  for (const [name, value] of Object.entries(colors)) {
    root.style.setProperty(`--app-${name}`, value);
  }
  root.style.colorScheme = mode === "escuro" ? "dark" : "light";
}
