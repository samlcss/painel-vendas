# Painel para qualquer planilha

Solte uma planilha (`.xlsx` ou `.csv`) de qualquer assunto e veja um painel com números, destaques e gráficos.
Tudo roda no navegador: **os dados nunca saem do seu computador**.

> Etapas **0 a 9** concluídas (ver `CLAUDE.md`, seção 8). Em revisão: **10 — Qualquer planilha**. Falta a IA opcional.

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
| `npm run amostras` | Gera as planilhas sintéticas (CSV e `.xlsx`) em `amostras/` (fora do git). |

## O que o site faz hoje

Solte uma planilha na caixa (ou clique para escolher). O painel abre sozinho, **sem nenhuma pergunta**. A leitura roda num Web Worker, sem travar a página.

### Painel geral (etapa 10)

```
arquivo → leitura → perfil das colunas → plano → cálculos → tela
```

| Parte | Onde | O que faz |
|---|---|---|
| Leitura | `src/leitura/` | CSV e `.xlsx` viram a mesma tabela de texto. Com várias abas, abre a que tem mais dados. |
| Perfil | `src/perfil/` | Descobre o papel de cada coluna, pelo nome e pelo conteúdo: data, somar, tirar média, grupo ou só texto. Um código (`id_venda`, CEP) nunca é somado. |
| Plano | `src/plano/` | `regras.ts` decide os cartões e gráficos. `plano.ts` define o formato e descarta o que não dá para desenhar. |
| Cálculos | `src/calculos/generico.ts` | Soma, média e contagem por grupo, dia ou mês. Célula vazia não entra na média. "Outros" nunca soma médias. |
| Tela | `src/painel/generico.ts` | Desenha qualquer plano, com destaques em frases, filtro de período, planilha completa, PNG e PDF. |

- **Ajustar** (recolhido, no fim da página): trocar de aba, corrigir o papel de uma coluna, abrir o **painel de vendas** (se a planilha tiver data, valor e canal) e ver os detalhes da leitura.
- **Separador decimal:** `1.249` pode ser mil ou 1,249. O site olha os outros valores da coluna, e depois os do arquivo, para decidir. Sem nenhuma pista, vale o formato brasileiro (mil).

### Leitura

| Cuidado | Como é tratado |
|---|---|
| Tamanho | Máximo de 30 MB, conferido **antes** de ler o arquivo. |
| Tipo real | Os primeiros bytes são conferidos: um `.csv` precisa ser texto e um `.xlsx` precisa ser um ZIP. `.xls`, `.xlsm` e planilha com senha são recusados, com a orientação do que fazer. |
| Bomba ZIP | Um `.xlsx` que passa de 200 MB depois de aberto é recusado antes de descompactar. |
| Limites | Até 200 colunas e 500 mil linhas. |
| Codificação | UTF-8 em modo estrito; se falhar, Windows-1252. O BOM é removido. |
| Separador | `;`, `,`, tabulação ou `|`, detectado pelo conteúdo. Linhas de título não atrapalham. |
| Lixo | Linhas de título antes do cabeçalho, linha de "Total" e linhas com número de colunas errado são ignoradas e listadas. |
| Números e datas | `1.249,90` e `1249.90`; `dd/mm/aaaa` e `aaaa-mm-dd` (com ou sem hora). Nunca `mm/dd`. |
| Texto do CSV | Sempre entra na tela com `textContent`, nunca como HTML. |

O código fica em `src/leitura/`. As leituras de números e datas (`valores.ts`) servem ao mapeamento e aos cálculos da etapa 3.

### Mapeamento de colunas

Ao abrir o painel de vendas, o site pergunta **quais colunas são quais**: Data, Valor e Canal (obrigatórios); Pedido, Tipo, Segmento e Status (opcionais). Ele já sugere a resposta pelo nome das colunas (`data`, `dt_emissao`, `valor_total`, `vlr_total`, `canal_venda`...), sem diferença de maiúsculas ou acentos. Cada campo mostra um exemplo do conteúdo da coluna escolhida.

- **Confere a escolha:** não deixa confirmar sem as colunas obrigatórias, com a mesma coluna em dois campos, ou com uma coluna de data/valor que quase não tem datas/números (evita um painel com números errados).
- **Lembra a escolha:** fica no `localStorage` do navegador, pela "assinatura" do cabeçalho (a lista de colunas). Da segunda vez, o mesmo formato abre direto no resumo. Um formato diferente pergunta de novo.
- **Refazer:** o botão "Refazer o mapeamento" aparece sempre no resumo.
- Se o navegador bloquear o `localStorage` (modo privado, por exemplo), o site funciona e só não lembra da escolha.
- O período do resumo usa a coluna de data escolhida.

O código fica em `src/mapeamento/`.

### Cálculos

Funções puras em `src/calculos/vendas.ts` (sem tela). Os testes usam números conferidos à mão.

| Função | O que devolve |
|---|---|
| `prepareSales` | Lê as linhas com o mapeamento. Tira os **cancelados** das somas (e conta quantos e quanto valiam) e separa linhas com data ou valor ilegível. |
| `totals` | Total, vendas, **locações**, **pedidos distintos** (o mesmo número em várias linhas conta uma vez), linhas e ticket médio. |
| `byDay` | Total e pedidos por dia, em ordem. A hora da data é ignorada. |
| `byChannel` | Total, pedidos e fatia de cada canal, do maior para o menor. |
| `distinctValues`, `matchingValues` | Valores de uma coluna (Status, Tipo) para a pessoa marcar quais são "cancelado" e "locação", com palpite. A tela para isso vem na etapa 4. |

- Dinheiro é somado em **centavos** (inteiros): `0,10` dez vezes dá `1,00`, sem erro de arredondamento.
- Sem coluna de Pedido, cada linha é um pedido. Sem Status, nada é cancelado. Sem Tipo, nada é locação.
- Dias sem venda não aparecem em `byDay`; `Loja` e `LOJA` são canais diferentes.

### Painel de vendas

Depois do mapeamento, o site mostra o painel de vendas (`src/painel/`):

- **Cartões:** Faturamento, Pedidos (distintos) e Ticket médio.
- **Gráficos (Apache ECharts):** faturamento por dia (linha) e por canal (barras). Passe o mouse para ver o valor.
- **Período:** campos "De" e "até" filtram tudo (cartões e gráficos).
- **Cancelados:** se o arquivo tem coluna de Status, aparece uma lista com cada valor encontrado. Os que parecem cancelado (`cancel…`, `estorn…`) já vêm marcados; os marcados ficam fora de todas as somas. A escolha fica no `localStorage`, pelo formato do arquivo.
- Abaixo da lista, uma linha diz quantas linhas entraram nas somas, quantas canceladas ficaram de fora (e o valor delas) e quantas não tinham data ou valor legível.
- Nomes dos cartões e gráficos e as cores ficam em `src/config.ts` (azul e cinza sóbrio).
- O ECharts é importado só nas partes usadas (linha, barras, eixos, tooltip, canvas). Locações ainda não aparecem no painel (as funções existem em `src/calculos/`).

### Metas

Abaixo dos cartões, a caixa **Metas** tem campos para digitar a **meta diária** e a **meta mensal**: uma linha para a loja toda e, se o arquivo tem coluna de Segmento, uma linha por segmento (`B2C` e `b2c` contam como o mesmo).

- Digite em reais (`1.500,00` ou `1500`). Em branco = sem meta. Texto ou valor negativo é recusado com aviso, e a meta anterior é mantida.
- As metas ficam no `localStorage`, pelo formato do arquivo (a mesma "assinatura" das colunas). Recarregar a página não apaga.
- **Meta x realizado:** para o dia e o mês mais recentes com venda (dentro do período escolhido), mostra quanto foi vendido, a meta, a porcentagem, quanto falta (ou "meta batida") e uma barra.
- Os gráficos por dia e por mês mostram a meta como linha tracejada. O gráfico "Faturamento por mês" é novo.
- Os cálculos estão em `src/calculos/metas.ts` (funções puras, com testes) e a tela em `src/painel/metas-tela.ts`.

### Celular e acessibilidade

- **Celular:** o painel foi conferido em tela de 375 px: cartões e gráficos empilham, não há rolagem lateral (teste automático) e os nomes dos canais no gráfico de barras dividem o eixo sem ficar colados.
- **Teclado:** tudo funciona sem mouse (caixa de arquivo, mapeamento, status, período, metas). O foco aparece sempre com um contorno azul.
- **Leitor de tela e teclado nos gráficos:** o tooltip dos gráficos só abre com o mouse, então cada gráfico tem logo abaixo "Ver os dados do gráfico em tabela" (abre com Enter), com os mesmos números. Cada gráfico também tem um resumo em texto.
- **Contraste:** as cores de `src/config.ts` têm um teste que exige contraste mínimo 4,5 : 1 (WCAG AA) em cada par de texto e fundo usado.
- **Verificação automática:** o teste `tests/e2e/acessibilidade.spec.ts` roda o [axe](https://github.com/dequelabs/axe-core-npm) (regras WCAG 2.1 AA) na tela inicial, no erro, no mapeamento e no painel, no computador e no celular. Ele não substitui testar com leitor de tela de verdade.
- **Mensagens de erro:** todas dizem o que houve e o que fazer.
- **Coluna errada (valores demais):** se a coluna de Canal ou de Segmento tiver valores demais (por exemplo, clientes no lugar de canais), a tela não trava: o gráfico de canais mostra os 10 maiores e uma barra "Outros (N canais)", a tabela mostra no máximo 500 linhas, e a caixa de Metas mostra só os 10 segmentos de maior venda (se houver mais de 50). Sempre com um aviso para conferir a coluna. Os totais e as somas nunca são cortados.

### Visual (etapa 7)

- **Tela inicial:** título, frase de privacidade, três passos e um desenho (CSV vira painel) acima da caixa de soltar. Some depois que um arquivo é lido.
- **Painel:** o faturamento é o destaque (número grande com o período); Pedidos e Ticket médio ficam ao lado; o gráfico por dia ocupa o topo. Filtros numa faixa só. "Detalhes da leitura" fica recolhido no fim.
- **Modo noturno e paletas:** o botão "Modo noturno" e o seletor "Paleta" ficam no topo. Há duas paletas bem diferentes, "Azul e cinza" (grafite e azul) e "Pastel" (rosa e menta), cada uma com versão clara e escura. Sem escolha guardada, o site segue o modo do sistema. A escolha fica no `localStorage` (`painel-vendas:tema`). Todas as cores ficam em `src/config.ts` e têm teste de contraste (texto 4,5 : 1; barras e linhas 3 : 1).
- **Fonte:** IBM Plex Sans, empacotada do npm (`@fontsource-variable/ibm-plex-sans`, licença OFL). Nada vem de CDN.
- **Ampliar:** cada gráfico tem um botão "Ampliar" que abre uma janela grande com o gráfico e a tabela completa. Fecha com Esc ou "Fechar", e o foco volta ao botão.

### Exportar o painel (etapa 8)

- **Baixar imagem (PNG):** gera uma imagem com título, período, faturamento, pedidos, ticket médio e os três gráficos, nas cores do tema escolhido. Tudo é desenhado no próprio navegador e baixado direto: nada vai para a rede.
- **Salvar em PDF:** abre a impressão do navegador; escolha "Salvar como PDF". Na impressão o painel sai sempre no modo claro, sem botões, filtros, metas e caixa de soltar.
- Os gráficos agora são desenhados com pelo menos o dobro de pixels, para a imagem sair nítida.

### Comparar dois arquivos (etapa 9)

Com o painel aberto, o bloco **"Comparar com outro arquivo"** aceita a planilha do período anterior (por exemplo, o mês passado). O arquivo é lido no navegador, como o primeiro, com as mesmas validações de segurança. O primeiro é o **atual** e o segundo é o **anterior**.

- **Números lado a lado:** faturamento, pedidos e ticket médio dos dois, com a variação em % e em reais (queda em vermelho; o sinal + ou - vale mesmo sem enxergar a cor).
- **Gráfico por dia:** duas linhas, alinhadas pelo **dia do período** (dia 1 com dia 1, dia 2 com dia 2...), não pela data. O dia 1 é o começo real do período (a primeira data do arquivo, ou o "De" do filtro no arquivo atual), mesmo que as primeiras vendas tenham sido canceladas. Dia sem venda conta como zero.
- **Gráfico por canal:** barras duplas, com os canais dos dois arquivos juntos (10 maiores + "Outros"). A tabela abaixo traz todos.
- **Colunas do segundo arquivo:** se o cabeçalho for igual ao do primeiro, vale o mesmo mapeamento. Se for diferente, usa o mapeamento já salvo para ele ou a sugestão automática, quando ela serve. Se nada servir, o site explica: solte esse arquivo sozinho primeiro e confirme as colunas.
- **Cancelados:** os mesmos status marcados como cancelado valem para os dois arquivos.
- **Período:** o filtro de período vale só para o arquivo atual; o anterior entra inteiro.
- **Exportar:** a imagem (PNG) e o PDF incluem a comparação quando ela está aberta.
- "Remover comparação" volta à escolha do arquivo.

## Tecnologias

TypeScript + Vite, Tailwind CSS, Papa Parse, read-excel-file e fflate (`.xlsx`), Apache ECharts, Biome, Vitest, Playwright (com axe para acessibilidade).
Nomes e cores ficam só em `src/config.ts` (valores provisórios).

## Segurança

- A página tem CSP `default-src 'self'` e `connect-src 'none'`: não consegue enviar dados pela rede.
- Nenhum script, fonte ou CSS de fora. Tudo é empacotado pelo Vite.
- Nunca commite planilha real. A pasta `amostras/` está no `.gitignore`.

## Publicação (GitHub Pages)

A Action `.github/workflows/ci.yml` roda lint, tipos, testes e build em todo push, em qualquer branch (o que cobre os pull requests).
O deploy só acontece na `main` **e** com o repositório público.
Quando tornar o repositório público: em *Settings → Pages → Source*, escolha **GitHub Actions**.
Endereço: https://samlcss.github.io/painel-vendas/
Para publicar de novo sem merge: aba *Actions → CI → Run workflow*, na branch `main`.
