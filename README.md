# Painel para qualquer planilha

Solte uma planilha (`.xlsx` ou `.csv`) de qualquer assunto e veja um painel com números, destaques e gráficos.
Tudo roda no navegador: **os dados nunca saem do seu computador**.

**Abrir o site:** https://samlcss.github.io/painel-vendas/

## Como usar

1. Arraste a planilha para qualquer lugar do site (ou clique na caixa para escolher). Um aviso grande mostra quando pode soltar.
2. O painel abre sozinho, sem perguntas.
3. Para ver outra, clique em **Trocar planilha**. Para guardar, use **Baixar imagem (PNG)** ou **Salvar em PDF**.

A planilha precisa ter uma linha com os nomes das colunas. O limite é de 30 MB. O `.xls` antigo não abre: salve como `.xlsx` ou CSV.

> Etapas **0 a 11** prontas (ver `CLAUDE.md`, seção 8).

## Como rodar no computador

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

São dois painéis: o **geral**, que abre sozinho com qualquer planilha, e o **de vendas**, que abre por "Ajustar". A leitura roda num Web Worker, sem travar a página.

### Painel geral

De cima para baixo, a tela mostra:

1. **Números principais.** O mais importante vem em destaque.
2. **Evolução no tempo**, por dia ou por mês, com filtro de período. Se o último mês parou no meio, um aviso diz até que dia há dados: a queda no fim do gráfico não é uma queda de verdade.
3. **Destaques**, em palavras: "Melhor mês: junho de 2026". O site só diz "melhor" em planilha de vendas. Nas outras, diz "Mês com maior valor", porque gastar mais não é melhor.
4. **Um gráfico por grupo** (categoria, cidade, vendedor...), com o maior em cor forte. Quando dois grupos dizem a mesma coisa (cada cidade com a sua UF), só o primeiro vira gráfico. O outro continua na planilha completa.
5. **Planilha completa**, exportação e **Ajustar**.

Em cada gráfico, o ícone de setas amplia e "Ver tabela" mostra os números exatos.

Por dentro:

```
arquivo → leitura → perfil das colunas → plano → cálculos → tela
```

| Parte | Onde | O que faz |
|---|---|---|
| Leitura | `src/leitura/` | CSV e `.xlsx` viram a mesma tabela de texto. Com várias abas, abre a que tem mais dados. |
| Perfil | `src/perfil/` | Descobre o papel de cada coluna, pelo nome e pelo conteúdo: data, somar, tirar média, grupo ou só texto. Um código (`id_venda`, CEP) nunca é somado. |
| Plano | `src/plano/` | `regras.ts` decide os cartões e gráficos, sem repetir gráfico igual. `plano.ts` define o formato e descarta o que não dá para desenhar. |
| Cálculos | `src/calculos/generico.ts` | Soma, média e contagem por grupo, dia ou mês. Célula vazia não entra na média. "Outros" nunca soma médias. |
| Tela | `src/painel/generico.ts` | Desenha qualquer plano, com destaques em frases, filtro de período, planilha completa, PNG e PDF. |

- **Ajustar** (recolhido, no fim da página): trocar de aba, corrigir o papel de uma coluna, abrir o **painel de vendas** (se a planilha tiver data, valor e canal) e ver os detalhes da leitura.
- **Meses em colunas** (Jan, Fev, Mar... ou 2024, 2025, 2026): o site soma tudo e mostra a evolução. A coluna "Total" não entra de novo na conta. A planilha completa aparece como veio.
- **Saldo de extrato:** com uma coluna de data, saldo vira média, porque somar o saldo de cada dia não faz sentido. Valor acumulado também.
- **Data de nascimento ou de admissão:** não vira gráfico de valor por mês. Serve só para contar pessoas.
- **Hora do dia:** as horas ficam em ordem e juntas por hora cheia (10h15 e 10h45 são 10h).
- **Separador decimal:** `1.249` pode ser mil ou 1,249. O site olha os outros valores da coluna, e depois os do arquivo, para decidir. Sem nenhuma pista, vale o formato brasileiro (mil).

### IA opcional

Em "Perguntar à IA (opcional)", logo acima do painel. A pessoa liga a IA uma vez, escreve o que quer ver, e o painel aparece. O painel automático funciona inteiro sem ela.

1. Escolha a IA: Google (Gemini), OpenAI (ChatGPT) ou Anthropic (Claude). Cole a sua chave dessa empresa e clique em "Ligar a IA".
2. Escreva o pedido no campo que aparece. Exemplo: "a média de salário por departamento, só do turno da noite". "Ver o que será enviado" mostra o texto exato.
3. O painel muda. Dá para perguntar de novo quantas vezes quiser, até com outra planilha. "Voltar ao painel automático" desfaz.

- **O que vai:** o pedido que a pessoa escreveu e, de cada coluna, nome, papel, quantidade de valores diferentes e de vazios, se é em reais, em %, de tempo ou de sim e não, e o número de linhas. **Nenhuma linha e nenhum valor da planilha.** OpenAI e Anthropic podem guardar o pedido por 30 dias.
- **Google grátis:** o Google pode usar o texto enviado para melhorar os produtos dele, e pessoas podem ler. No plano pago, não usa para isso. A tela avisa.
- **A chave** fica só na memória da página e some ao fechar, recarregar ou clicar em "Desligar a IA". O uso é cobrado na conta de quem é dono da chave.
- **A resposta** é uma lista de colunas e contas, em formato fixo. Passa pela mesma validação das regras e por outras (sem gráfico repetido, sem somar preço ou nota). O único texto da IA que aparece na tela é o aviso do que não deu para fazer. Nada que ela manda é executado.
- **Planilha sem cabeçalho:** a primeira linha de dados viraria nome de coluna. Se ela tem CPF, CNPJ, telefone, e-mail, data ou valor, a IA fica desligada. Uma linha só com nomes de pessoas não é percebida: confira o texto antes de enviar.
- **Chave recusada:** a tela volta para o campo da chave, com o motivo.
- **Se falhar** (chave errada, sem crédito, sem internet, demora de mais de 2 minutos), o painel continua como estava. O site nunca repete o pedido sozinho, porque cada um pode ser cobrado.
- **Filtros** ("só de Recife", "sem os cancelados"): a IA manda as palavras do pedido, e o site procura o valor na planilha, no próprio navegador. Se não achar, o painel não muda, e a tela mostra os valores que existem. O painel sempre diz qual filtro está valendo.
- **Limites:** faz soma, média, contagem, evolução no tempo, comparação e filtro por nome ou grupo. Não faz previsão, nem filtra por número. Para datas, use "De" e "até" no painel.
- Mudar o papel de uma coluna em "Ajustar" volta ao painel automático.
- **Testes:** os automáticos simulam as três empresas. Nenhum gasta dinheiro nem usa chave de verdade.

O código fica em `src/plano/ia.ts` (pedido e validação), `src/plano/filtro.ts` (filtros) e `src/painel/ia-tela.ts` (tela).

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

O código fica em `src/leitura/`. As leituras de números e datas ficam em `valores.ts`.

### Mapeamento de colunas

Ao abrir o painel de vendas, o site pergunta **quais colunas são quais**: Data, Valor e Canal (obrigatórios); Pedido, Tipo, Segmento e Status (opcionais). Ele já sugere a resposta pelo nome das colunas (`data`, `dt_emissao`, `valor_total`, `vlr_total`, `canal_venda`...), sem diferença de maiúsculas ou acentos. Cada campo mostra um exemplo do conteúdo da coluna escolhida.

- **Confere a escolha:** não deixa confirmar sem as colunas obrigatórias, com a mesma coluna em dois campos, ou com uma coluna de data/valor que quase não tem datas/números (evita um painel com números errados).
- **Lembra a escolha:** fica no `localStorage` do navegador, pela "assinatura" do cabeçalho (a lista de colunas). Da segunda vez, o mesmo formato abre direto no resumo. Um formato diferente pergunta de novo.
- **Refazer:** o botão "Refazer o mapeamento" aparece sempre no resumo.
- Se o navegador bloquear o `localStorage` (modo privado, por exemplo), o site funciona e só não lembra da escolha.
- O período do resumo usa a coluna de data escolhida.

O código fica em `src/mapeamento/`.

### Cálculos do painel de vendas

Funções puras em `src/calculos/vendas.ts` (sem tela). Os testes usam números conferidos à mão.

| Função | O que devolve |
|---|---|
| `prepareSales` | Lê as linhas com o mapeamento. Tira os **cancelados** das somas (e conta quantos e quanto valiam) e separa linhas com data ou valor ilegível. |
| `totals` | Total, vendas, **locações**, **pedidos distintos** (o mesmo número em várias linhas conta uma vez), linhas e ticket médio. |
| `byDay` | Total e pedidos por dia, em ordem. A hora da data é ignorada. |
| `byChannel` | Total, pedidos e fatia de cada canal, do maior para o menor. |
| `distinctValues`, `matchingValues` | Valores de uma coluna (Status, Tipo) para a pessoa marcar quais são "cancelado" e "locação", com palpite. |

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
- Os gráficos por dia e por mês mostram a meta como linha tracejada.
- Os cálculos estão em `src/calculos/metas.ts` (funções puras, com testes) e a tela em `src/painel/metas-tela.ts`.

### Celular e acessibilidade

- **Celular:** o painel foi conferido em tela de 375 px: cartões e gráficos empilham, não há rolagem lateral (teste automático) e os nomes dos canais no gráfico de barras dividem o eixo sem ficar colados.
- **Teclado:** tudo funciona sem mouse (caixa de arquivo, mapeamento, status, período, metas). O foco aparece sempre com um contorno azul.
- **Leitor de tela e teclado nos gráficos:** o tooltip dos gráficos só abre com o mouse, então cada gráfico tem logo abaixo "Ver tabela" (abre com Enter), com os mesmos números. Cada gráfico também tem um resumo em texto.
- **Contraste:** as cores de `src/config.ts` têm um teste que exige contraste mínimo 4,5 : 1 (WCAG AA) em cada par de texto e fundo usado.
- **Verificação automática:** o teste `tests/e2e/acessibilidade.spec.ts` roda o [axe](https://github.com/dequelabs/axe-core-npm) (regras WCAG 2.1 AA) na tela inicial, no erro, no mapeamento e no painel, no computador e no celular. Ele não substitui testar com leitor de tela de verdade.
- **Mensagens de erro:** todas dizem o que houve e o que fazer.
- **Coluna errada (valores demais):** se a coluna de Canal ou de Segmento tiver valores demais (por exemplo, clientes no lugar de canais), a tela não trava: o gráfico de canais mostra os 10 maiores e uma barra "Outros (N canais)", a tabela mostra no máximo 500 linhas, e a caixa de Metas mostra só os 10 segmentos de maior venda (se houver mais de 50). Sempre com um aviso para conferir a coluna. Os totais e as somas nunca são cortados.

### Visual

- **Tela inicial:** título, frase de privacidade, três passos e um desenho acima da caixa de soltar. Depois que um arquivo abre, tudo isso some e a caixa vira uma faixa com o nome do arquivo e o botão "Trocar planilha".
- **Painel de vendas:** o faturamento é o destaque (número grande com o período); Pedidos e Ticket médio ficam ao lado; o gráfico por dia ocupa o topo. Filtros numa faixa só. "Detalhes da leitura" fica recolhido no fim.
- **Modo noturno e paletas:** o botão "Modo noturno" e o seletor "Paleta" ficam no topo. Há duas paletas bem diferentes, "Azul e cinza" (grafite e azul) e "Pastel" (rosa e menta), cada uma com versão clara e escura. Sem escolha guardada, o site segue o modo do sistema. A escolha fica no `localStorage` (`painel-vendas:tema`). Todas as cores ficam em `src/config.ts` e têm teste de contraste (texto 4,5 : 1; barras e linhas 3 : 1).
- **Fonte:** IBM Plex Sans, empacotada do npm (`@fontsource-variable/ibm-plex-sans`, licença OFL). Nada vem de CDN.
- **Ampliar:** cada gráfico tem um botão com ícone de setas que abre uma janela grande com o gráfico e a tabela completa. Fecha com Esc ou "Fechar", e o foco volta ao botão.

### Exportar o painel

- **Baixar imagem (PNG):** gera uma imagem com título, período, números, destaques e gráficos, nas cores do tema escolhido. Tudo é desenhado no próprio navegador e baixado direto: nada vai para a rede.
- **Salvar em PDF:** abre a impressão do navegador; escolha "Salvar como PDF". Na impressão o painel sai sempre no modo claro, sem botões, filtros, metas e caixa de soltar.
- Os gráficos são desenhados com pelo menos o dobro de pixels, para a imagem sair nítida.

### Comparar dois arquivos

Com o painel de vendas aberto, o bloco **"Comparar com outro arquivo"** aceita a planilha do período anterior (por exemplo, o mês passado). O arquivo é lido no navegador, como o primeiro, com as mesmas validações de segurança. O primeiro é o **atual** e o segundo é o **anterior**.

- **Números lado a lado:** faturamento, pedidos e ticket médio dos dois, com a variação em % e em reais (queda em vermelho; o sinal + ou - vale mesmo sem enxergar a cor).
- **Gráfico por dia:** duas linhas, alinhadas pelo **dia do período** (dia 1 com dia 1, dia 2 com dia 2...), não pela data. O dia 1 é o começo real do período (a primeira data do arquivo, ou o "De" do filtro no arquivo atual), mesmo que as primeiras vendas tenham sido canceladas. Dia sem venda conta como zero.
- **Gráfico por canal:** barras duplas, com os canais dos dois arquivos juntos (10 maiores + "Outros"). A tabela abaixo traz todos.
- **Colunas do segundo arquivo:** se o cabeçalho for igual ao do primeiro, vale o mesmo mapeamento. Se for diferente, usa o mapeamento já salvo para ele ou a sugestão automática, quando ela serve. Se nada servir, o site explica: solte esse arquivo sozinho primeiro e confirme as colunas.
- **Cancelados:** os mesmos status marcados como cancelado valem para os dois arquivos.
- **Período:** o filtro de período vale só para o arquivo atual; o anterior entra inteiro.
- **Exportar:** a imagem (PNG) e o PDF incluem a comparação quando ela está aberta.
- "Remover comparação" volta à escolha do arquivo.

## Tecnologias

TypeScript + Vite, Tailwind CSS, Papa Parse, read-excel-file e fflate (`.xlsx`), Apache ECharts, SDK da Anthropic (IA opcional; Google e OpenAI usam `fetch`), Biome, Vitest, Playwright (com axe para acessibilidade).
Nomes e cores ficam só em `src/config.ts`.

## Segurança

- A página tem CSP `default-src 'self'`. Os únicos endereços externos liberados são os das três IAs (`generativelanguage.googleapis.com`, `api.openai.com` e `api.anthropic.com`), usados só quando a pessoa clica para enviar à IA.
- Nenhum script, fonte ou CSS de fora. Tudo é empacotado pelo Vite.
- Nunca commite planilha real. A pasta `amostras/` está no `.gitignore`.

## Publicação (GitHub Pages)

A Action `.github/workflows/ci.yml` roda lint, tipos, testes e build em todo push, em qualquer branch (o que cobre os pull requests).
O deploy só acontece na `main` **e** com o repositório público.
Em *Settings → Pages → Source*, a opção precisa ser **GitHub Actions**.
Para publicar de novo sem merge: aba *Actions → CI → Run workflow*, na branch `main`.
