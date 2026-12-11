# Painel de vendas por CSV

Solte o CSV de vendas de uma loja e veja um painel com gráficos.
Tudo roda no navegador: **os dados nunca saem do seu computador**.

> Em construção. Etapa atual: **1 — Leitura segura** (ver `CLAUDE.md`, seção 8).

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

## O que o site faz hoje

Solte um CSV na caixa (ou clique para escolher). O site lê o arquivo num Web Worker, sem travar a página, e mostra o **resumo da leitura**: linhas lidas, linhas ignoradas (com o motivo), período das datas, colunas, separador e codificação.

| Cuidado | Como é tratado |
|---|---|
| Tamanho | Máximo de 30 MB, conferido **antes** de ler o arquivo. |
| Tipo real | Os primeiros bytes são conferidos: ZIP, `.xlsx` renomeado, PDF, executável e arquivo com bytes nulos (ex.: UTF-16) são recusados. `.xlsx`/`.xls` pedem para salvar como CSV. |
| Limites | Até 200 colunas e 500 mil linhas. |
| Codificação | UTF-8 em modo estrito; se falhar, Windows-1252. O BOM é removido. |
| Separador | `;`, `,`, tabulação ou `|`, detectado pelo conteúdo. Linhas de título não atrapalham. |
| Lixo | Linhas de título antes do cabeçalho, linha de "Total" e linhas com número de colunas errado são ignoradas e listadas. |
| Números e datas | `1.249,90` e `1249.90`; `dd/mm/aaaa` (com ou sem hora). Nunca `mm/dd`. |
| Texto do CSV | Sempre entra na tela com `textContent`, nunca como HTML. |

O código fica em `src/leitura/`. As leituras de números e datas (`valores.ts`) ainda não são usadas na tela: servem às etapas 2 e 3.

## Tecnologias

TypeScript + Vite, Tailwind CSS, Papa Parse, Biome, Vitest, Playwright.
Nomes e cores ficam só em `src/config.ts` (valores provisórios).

## Segurança

- A página tem CSP `default-src 'self'` e `connect-src 'none'`: não consegue enviar dados pela rede.
- Nenhum script, fonte ou CSS de fora. Tudo é empacotado pelo Vite.
- Nunca commite CSV real. A pasta `amostras/` está no `.gitignore`.

## Publicação (GitHub Pages)

A Action `.github/workflows/ci.yml` roda lint, tipos, testes e build em todo push, em qualquer branch (o que cobre os pull requests).
O deploy só acontece na `main` **e** com o repositório público.
Quando tornar o repositório público: em *Settings → Pages → Source*, escolha **GitHub Actions**.
