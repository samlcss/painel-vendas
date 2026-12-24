# CLAUDE.md — Painel de vendas por CSV (drop-in)

> Este arquivo guia o agente que programa o projeto. Leia tudo antes de começar uma etapa.
> Escreva em português simples: frases curtas, voz ativa, um assunto por frase.
> Se existir, leia também o `docs/status.md`: onde paramos e próximos passos. Atualize-o no fim de cada sessão.
> A pasta `docs/` é só local (está no `.gitignore`), porque o repositório é público. Nunca a envie ao GitHub.

---

## 1. O que é o projeto

Um site onde a pessoa **arrasta e solta** **qualquer planilha** (`.csv` ou `.xlsx`).
O site descobre o tipo de cada coluna, decide o que mostrar e monta um **painel** com gráficos e cartões.
**O cliente final não entende de interface: ele solta o arquivo e já entende o painel.** Sem perguntas no caminho e com o mínimo de botões.
O painel de vendas (canal, metas, comparação) continua como um modo próprio.
As etapas 10 e 11 da seção 8 descrevem a mudança.

- Tudo roda **no navegador**. Não existe backend, banco nem servidor.
- O site fica no **GitHub Pages**.
- **As linhas da planilha nunca saem do computador da pessoa.**
- **Única exceção de rede:** a IA opcional. Vem desligada. Envia só o resumo das colunas e o pedido que a pessoa escreveu, e ela vê o que será enviado antes.
- Os arquivos **não são guardados**. Fechou a página, os dados somem.
- O site é **grátis** e funciona inteiro sem IA. Quem liga a IA usa a própria chave e paga o próprio uso.
- **Nunca** coloque uma chave de API no código, nos testes ou no repositório.

---

## 2. Decisões fechadas

| Tema | Decisão |
|---|---|
| Arquitetura | Site estático, 100% no navegador. Sem backend. |
| Linguagem | **TypeScript** + **Vite**. Sem framework de interface (HTML + TS puro), a menos que o usuário peça. |
| Leitura do CSV | **Papa Parse** (detecta separador, trata aspas, roda em Web Worker). |
| Leitura do `.xlsx` | **read-excel-file** (roda no nosso Web Worker). **fflate** confere o tamanho descompactado antes de abrir. |
| IA opcional | A pessoa escolhe **Google, OpenAI ou Anthropic**. Google e OpenAI por `fetch`; Anthropic pelo SDK oficial **@anthropic-ai/sdk**, baixado só por quem usa. Modelos em `src/plano/ia.ts`. |
| Gráficos | **Apache ECharts** (grátis, linha, barras, rosca, responsivo). |
| Estilo | **Tailwind CSS**, empacotado pelo Vite (nada de CDN). As cores ficam num só lugar e servem ao Tailwind e ao ECharts. |
| Lint e formatação | **Biome** (uma ferramenta só, no lugar de ESLint + Prettier). |
| Node | Versão **LTS** fixada no `.nvmrc`, igual no computador e na Action. |
| Testes | **Vitest** (lógica) e **Playwright** (fluxo de soltar o arquivo e ver o painel). |
| Formato aceito | **`.csv`** e **`.xlsx`**. O `.xls` antigo é recusado: "Salve como .xlsx ou CSV e tente de novo." |
| Um arquivo | No modo vendas, um arquivo = **uma loja**. |
| Metas | **Não vêm no CSV.** A pessoa digita na tela. O navegador guarda (`localStorage`). |
| Nomes e cores | Ficam num só lugar: `src/config.ts`. Os nomes dos cartões e as cores **ainda serão definidos** com o usuário. Use valores provisórios e neutros. |
| Volume | Até **~100 mil linhas** e **30 MB** por arquivo. |
| Arquivos de teste | **Só sintéticos**, gerados por script. Nunca use dados reais. |

---

## 3. O CSV esperado (palpite inicial)

O usuário **ainda não tem** um arquivo real. A estrutura abaixo é um palpite.
Por isso o sistema **não pode depender dos nomes das colunas**: existe a tela de
mapeamento (seção 4.2).

```csv
data;pedido;cliente;canal;tipo;segmento;quantidade;valor_total;status
05/12/2026;10231;Mariana Souza;VENDA NFE;venda;B2C;2;1.249,90;faturado
05/12/2026;10232;Construtora Alfa Ltda;REVENDA;venda;B2B;10;4.380,00;faturado
06/12/2026;10234;Ana Ribeiro;LOJA;locacao;B2C;1;340,00;ativo
07/12/2026;10236;Carla Mendes;VENDA SERVIÇO;venda;B2C;1;205,00;cancelado
```

### Campos que o painel precisa

| Campo | Obrigatório | Uso |
|---|---|---|
| Data | Sim | Evolução por dia |
| Valor | Sim | Todas as somas |
| Canal | Sim | Vendas por canal |
| Pedido | Não | Contar pedidos (sem ele, conta linhas) |
| Tipo (venda/locação) | Não | Separar locações |
| Segmento (B2C/B2B) | Não | Meta x realizado por segmento |
| Status | Não | Tirar cancelados das somas |

### O que um CSV brasileiro de ERP costuma ter (o leitor precisa aceitar tudo)

- Separador `;` ou `,` (detectar sozinho).
- Números no formato brasileiro: `1.249,90`. Também aceite `1249.90`.
- Datas `dd/mm/aaaa` (também `dd/mm/aaaa hh:mm`) e `aaaa-mm-dd` (ISO, comum em exportações de sistemas).
- Codificação **UTF-8** ou **Windows-1252**. Tente UTF-8 em modo estrito (`TextDecoder('utf-8', { fatal: true })`). Se falhar, use `windows-1252`.
- BOM no começo do arquivo.
- Linhas de título antes do cabeçalho e linha de "Total" no fim: ignore.
- Uma linha por **item** em vez de por pedido: o mesmo número de pedido se repete. Conte pedidos **distintos**.
- Pedidos cancelados: fora das somas (o usuário escolhe quais status contam como cancelado).

---

## 4. Fluxos

### 4.1 Soltar o arquivo
1. A pessoa solta o arquivo na caixa (ou clica para escolher).
2. O site **valida** (seção 6). Se falhar, mostra o erro em português e diz o que fazer.
3. O site lê o arquivo num **Web Worker**, para a página não travar. Mostre o progresso.
4. O site mostra um **resumo da leitura**: linhas lidas, linhas ignoradas e o motivo, período das datas.

### 4.2 Mapear as colunas (só no painel de vendas)
O painel geral abre sozinho, sem perguntas. O painel de vendas abre por "Ajustar".

1. Na primeira vez, o site mostra o cabeçalho e pergunta: "Qual coluna é a data? O valor? O canal?..."
2. O site já sugere a resposta pelos nomes parecidos (`data`, `dt_emissao`, `valor`, `vlr_total`...).
3. A escolha fica salva no `localStorage`, pela "assinatura" do cabeçalho (lista de colunas).
   Na próxima vez, o mesmo formato abre direto no painel.
4. Sempre existe um botão para refazer o mapeamento.

### 4.3 Ver o painel
- Cartões e gráficos montados a partir dos dados calculados.
- Filtro de período (de/até).
- Os cálculos são **funções puras** em `src/calculos/`, separadas da tela. É aí que ficam os testes.

### 4.4 Metas
- Tela simples para digitar a meta diária e mensal (por segmento, se existir).
- Guardadas no `localStorage`. Nada de servidor.

---

## 5. Estrutura sugerida

```
src/
  leitura/      # validação, codificação, Papa Parse, worker
  mapeamento/   # painel de vendas: sugestão e memória do mapeamento de colunas
  perfil/       # papel de cada coluna: data, soma, média, grupo ou texto
  plano/        # decide o que mostrar (regras) e valida o plano
  calculos/     # agregações puras (por dia, por canal, meta x realizado)
  painel/       # cartões e gráficos (ECharts)
  config.ts     # nomes dos cartões e cores (provisórios)
tools/gerar_amostras.ts
tests/          # Vitest e Playwright
```

---

## 6. Segurança (obrigatório desde a etapa 1)

O arquivo vem de fora. Trate como perigoso, mesmo sendo só texto.

1. **Tamanho**: máximo 30 MB. Confira antes de ler.
2. **Tipo real**: confira os primeiros bytes. Um CSV é texto: recuse binários e bytes nulos. Um `.xlsx` precisa ser ZIP: recuse se passar de 200 MB descompactado, antes de abrir.
3. **Nunca use `innerHTML`** com conteúdo do CSV. Use `textContent`. Um nome de cliente pode conter `<script>`.
4. **Nenhum dado sai do navegador**, fora o resumo das colunas na IA opcional (seção 1). Nada de analytics, fontes ou scripts de CDN externa. Tudo vem empacotado pelo Vite.
5. **Content-Security-Policy** na página: `default-src 'self'`, sem `unsafe-eval`. O `connect-src` libera só os endereços das três IAs opcionais (Google, OpenAI e Anthropic).
6. **Limites de leitura**: máximo de 200 colunas e 500 mil linhas. Acima disso, recuse com mensagem clara.
7. **Se o sistema um dia gerar CSV** (exportar): escape células que começam com `=`, `+`, `-` ou `@` (injeção de fórmula).
8. **Repositório público**: nunca commite CSV real. A pasta `amostras/` fica no `.gitignore`.

---

## 7. Arquivos sintéticos de teste

Script: `tools/gerar_amostras.ts` (Node + `@faker-js/faker` com `pt_BR`). Gera em `amostras/`:

| Arquivo | Conteúdo | Esperado |
|---|---|---|
| `pequeno.csv` | ~1.000 linhas, formato da seção 3 | Painel abre |
| `grande.csv` | ~100.000 linhas | Painel abre em menos de 3 s |
| `windows1252.csv` | Acentos em Windows-1252 | "SERVIÇO" aparece certo |
| `virgula.csv` | Separador `,` e números `1249.90` | Lê igual ao `pequeno.csv` |
| `com_lixo.csv` | Linhas de título no topo e "Total" no fim | Lixo ignorado e listado no resumo |
| `por_item.csv` | Pedidos repetidos (uma linha por item) | Conta pedidos distintos |
| `outros_nomes.csv` | Colunas com outros nomes (`dt_emissao`, `vlr_total`) | Mapeamento sugere certo |
| `vazio.csv` | Só o cabeçalho | Mensagem "arquivo sem dados" |
| `falso.csv` | ZIP renomeado para `.csv` | Recusado |
| `grande_demais.csv` | Acima de 30 MB | Recusado antes de ler |

Para os testes automáticos, gere os dados **dentro do teste** com semente fixa, para o resultado ser sempre igual.

---

## 8. Etapas

Cada etapa termina com: **testes passando + README atualizado + pull request**.

| # | Etapa | Pronto quando |
|---|---|---|
| 0 | **Base**: Vite + TS, Vitest, Playwright, lint, `config.ts`, gerador de amostras, deploy no GitHub Pages por GitHub Action. | Os testes e o build rodam na Action. O deploy no Pages funciona (ver nota abaixo). |
| 1 | **Leitura segura**: caixa de soltar, validações, codificação, separador, números e datas BR, linhas de lixo, Web Worker, resumo da leitura. | Todos os arquivos da seção 7 dão o resultado esperado em testes automáticos. |
| 2 | **Mapeamento de colunas**: tela, sugestão automática, memória no `localStorage`. | `outros_nomes.csv` abre certo depois de mapear, e da segunda vez abre direto. |
| 3 | **Cálculos**: funções puras de agregação (por dia, por canal, locações, cancelados fora, pedidos distintos). | Testes com números conferidos à mão. |
| 4 | **Painel**: cartões e gráficos com ECharts, filtro de período. Nomes e cores definidos com o usuário. | `grande.csv` mostra o painel em menos de 3 s. |
| 5 | **Metas**: tela de metas e gráficos de meta x realizado. | Meta digitada continua lá depois de recarregar a página. |
| 6 | **Acabamento**: celular, acessibilidade (teclado, contraste), mensagens de erro revisadas. | Usuário aprova usando no computador e no celular. |
| 7 | **Visual**: tela inicial, painel reorganizado, modo noturno, seletor de paletas (azul e cinza, pastel), fonte IBM Plex Sans empacotada, botão Ampliar nos gráficos. | Usuário aprova o visual nas 4 combinações de tema, no computador e no celular. |
| 8 | **Exportar o painel**: imagem (PNG) e PDF (pela impressão do navegador), sem biblioteca nova e sem rede. | Usuário baixa a imagem e salva o PDF e aprova o resultado. |
| 9 | **Comparar dois arquivos**: segundo CSV (período anterior) dentro do painel, números com variação %, gráfico por dia alinhado pelo dia do período e canais lado a lado; entra na imagem e no PDF. | Usuário compara dois arquivos e aprova o resultado. |
| 10 | **Qualquer planilha**: leitura de `.xlsx`, perfil das colunas, plano por regras e painel geral que abre sozinho. | Usuário solta planilhas de assuntos diferentes e entende o painel sem mexer em nada. |
| 11 | **IA opcional** (Google, OpenAI ou Anthropic): em "Perguntar à IA", acima do painel, com a chave da própria pessoa, só na memória da página. Envia só o resumo das colunas e o pedido que a pessoa escreveu ("o que você quer ver?"), e recebe um plano, que passa pela mesma validação das regras. Os filtros são procurados na planilha pelo site, no navegador. | Usuário testa com a própria chave. |

> **Nota sobre o Pages:** o repositório é **público** e o Pages está ligado. Tudo que for enviado ao GitHub fica visível para qualquer pessoa.

---

## 9. Fluxo de trabalho (Claude Code + PR)

- Uma **branch por etapa**: `etapa-0-base`, `etapa-1-leitura` etc.
- No Orca, cada agente trabalha na sua própria cópia (worktree), criada **a partir da `main` atualizada**.
- Papéis:
  - **Construtor**: Claude Code. Use **Sonnet** no geral. Use **Opus** na etapa 11 (IA) e quando travar (mesma correção tentada 2 ou 3 vezes sem resolver).
  - **Revisor**: o próprio Claude Code, numa passada separada, depois de terminar o código. Segue o `REVISAO.md`. Não use Antigravity (agy).
- Faça **uma etapa por vez**. Nunca comece a próxima sem o pedido do usuário.
- Ordem de cada etapa:
  1. O construtor termina a etapa (testes passando + README atualizado) e faz push da branch. **Ainda não abre o pull request.**
  2. O construtor relê o diff `main...etapa-N-...` inteiro, com o `REVISAO.md` na mão, e responde no formato dele.
     Nesta passada ele **não altera nenhum arquivo**. Cada problema precisa de prova: um teste ou um exemplo que falha.
  3. O construtor **analisa cada ponto da revisão** e mostra ao usuário uma tabela: ponto, **concordo / não concordo**, e o motivo em uma frase. Depois **para** e espera.
  4. O usuário confirma o que aceitar. O construtor corrige só isso e roda os testes de novo.
  5. O construtor abre o pull request com `gh`. A descrição traz só: o que a etapa faz e como testar. A análise da revisão (concordo / não concordo) fica só no chat, no passo 3, e não vai para o pull request.
  6. O usuário aprova e faz o merge (pelo GitHub mobile). O construtor **nunca** faz merge.
- **Uma revisão por etapa**, não por arquivo.
- **Versões**: padrão 1.0.0 no `package.json` e no `CHANGELOG.md`. Funcionalidade nova aumenta o número do meio; correção, o último. Depois do merge, marque a versão com uma tag (`v1.1.0`).

---

## 10. Regras para o agente

- Passos pequenos. Rode os testes depois de cada mudança.
- Escreva testes para cada validação e cada cálculo.
- Antes de apagar arquivos, branches ou dados, **pergunte ao usuário**.
- Não adicione dependência sem dizer por quê. Fixe as versões.
- Mensagens para o usuário: em português, claras, dizendo o que fazer.
- Código, nomes de variáveis e commits: em inglês. Documentação e comentários: em português.
- Quando algo falhar, explique em linguagem simples: o que aconteceu, por que, e o próximo passo.
- Não invente detalhes de API de biblioteca. Confira na documentação da versão usada.
- Não invente nomes de cartões nem cores definitivas: pergunte ao usuário na etapa 4.

---

## 11. Funcionalidades futuras

| Prioridade | Funcionalidade | Observação |
|---|---|---|
| Alta | **Ajustar ao CSV real** | Quando o usuário tiver o cabeçalho do arquivo real, revisar a seção 3 e as amostras. |
| Baixa | Guardar histórico | Exigiria backend e banco. Só se o usuário pedir. |
