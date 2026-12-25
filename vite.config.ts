/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

// Só no build: em dev o Vite injeta scripts e estilos inline, que a CSP bloquearia.
// connect-src: a página só consegue enviar algo para os endereços da IA opcional.
export const CSP =
  "default-src 'self'; connect-src https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com; object-src 'none'; base-uri 'none'; form-action 'none'";

const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig({
  base: "./", // caminhos relativos: funciona no Pages (/painel-vendas/) e local
  plugins: [tailwindcss(), csp],
  // Fontes ficam como arquivos do site. Embutidas como data: a CSP (default-src 'self') as bloquearia.
  build: { assetsInlineLimit: 0 },
  // Só afeta o "npm run dev": sem isso o Vite descobre o papaparse na primeira leitura,
  // otimiza na hora e recarrega a página (a "piscada" ao soltar o primeiro arquivo).
  optimizeDeps: {
    include: [
      "@anthropic-ai/sdk",
      "papaparse",
      "fflate",
      "read-excel-file/web-worker",
      "echarts/core",
      "echarts/charts",
      "echarts/components",
      "echarts/renderers",
    ],
  },
  test: { include: ["tests/**/*.test.ts"] },
});
