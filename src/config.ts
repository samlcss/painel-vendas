// Único lugar para nomes e cores. Os nomes dos cartões e a paleta azul e cinza foram escolhidos com o
// usuário (etapa 4); a paleta pastel e o modo noturno vieram na etapa 7.

export const labels = {
  title: "Painel da planilha",
  salesTitle: "Painel de vendas",
  subtitle: "Solte sua planilha e veja o painel.",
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
      background: "#eceff3",
      surface: "#ffffff",
      tint: "#dce3ee",
      foreground: "#1a1d23",
      muted: "#555d6a",
      primary: "#1d4ed8",
      accent: "#1d4ed8",
      goal: "#b45309",
      danger: "#b91c1c",
      border: "#cdd4de",
    },
    escuro: {
      background: "#121316",
      surface: "#1b1d22",
      tint: "#262a31",
      foreground: "#eceef1",
      muted: "#a0a7b3",
      primary: "#7da2ff",
      accent: "#6b98ff",
      goal: "#f0b254",
      danger: "#ff8f8f",
      border: "#2f333b",
    },
  },
  pastel: {
    label: "Pastel",
    claro: {
      background: "#fdeff3",
      surface: "#ffffff",
      tint: "#ddf3e9",
      foreground: "#4a2c3a",
      muted: "#7a4f62",
      primary: "#a23b72",
      accent: "#d0598b",
      goal: "#1f7a6d",
      danger: "#b4232f",
      border: "#f1cfdb",
    },
    escuro: {
      background: "#261822",
      surface: "#33202d",
      tint: "#432a3a",
      foreground: "#fbe9f0",
      muted: "#d3aebe",
      primary: "#ffa6c9",
      accent: "#ff8fb8",
      goal: "#7fe0c8",
      danger: "#ff9aa2",
      border: "#5a3a4d",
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
