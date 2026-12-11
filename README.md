# Painel de vendas por CSV

Solte o CSV de vendas de uma loja e veja um painel com gráficos.
Tudo roda no navegador: **os dados nunca saem do seu computador**.

> Em construção. Etapa atual: **0 — Base** (ver `CLAUDE.md`, seção 8).

## Como rodar

Precisa do **Node 24** (a versão está no `.nvmrc`).

```bash
npm install
npm run dev        # abre o site em http://localhost:5173
```

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Site local, recarrega ao salvar. |
| `npm run build` | Gera o site final em `dist/` (com a Content-Security-Policy). |
| `npm run preview` | Abre o site de `dist/`. |
| `npm run lint` | Confere o código com o Biome. |
| `npm run format` | Corrige a formatação com o Biome. |
| `npm run typecheck` | Confere os tipos do TypeScript. |
| `npm test` | Testes de lógica (Vitest). |
| `npm run test:e2e` | Testes no navegador (Playwright). Na primeira vez: `npx playwright install chromium`. |
| `npm run amostras` | Gera os CSVs sintéticos em `amostras/` (fora do git). |

## Tecnologias

TypeScript + Vite, Tailwind CSS, Biome, Vitest, Playwright.
Nomes e cores ficam só em `src/config.ts` (valores provisórios).

## Segurança

- A página tem CSP `default-src 'self'` e `connect-src 'none'`: não consegue enviar dados pela rede.
- Nenhum script, fonte ou CSS de fora. Tudo é empacotado pelo Vite.
- Nunca commite CSV real. A pasta `amostras/` está no `.gitignore`.

## Publicação (GitHub Pages)

A Action `.github/workflows/ci.yml` roda lint, tipos, testes e build em todo push, em qualquer branch (o que cobre os pull requests).
O deploy só acontece na `main` **e** com o repositório público.
Quando tornar o repositório público: em *Settings → Pages → Source*, escolha **GitHub Actions**.
