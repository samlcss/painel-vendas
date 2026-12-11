// Único lugar para nomes e cores. Valores PROVISÓRIOS e neutros:
// os definitivos serão escolhidos com o usuário na etapa 4.

export const nomes = {
  titulo: "Painel de vendas",
  subtitulo: "Solte o CSV de vendas da loja para ver o painel.",
};

// Cada cor vira a variável CSS --cor-<nome>, usada pelo Tailwind (bg-<nome>, text-<nome>)
// e lida direto daqui pelo ECharts.
export const cores = {
  fundo: "#f8fafc",
  texto: "#1f2937",
  primaria: "#475569",
};

export function aplicarCores(raiz: HTMLElement): void {
  for (const [nome, valor] of Object.entries(cores)) {
    raiz.style.setProperty(`--cor-${nome}`, valor);
  }
}
