# REVISAO.md — Guia da revisão

> Use este guia na passada de revisão, depois de terminar o código da etapa. Leia como se outra pessoa tivesse escrito.
> O trabalho é **ler o diff da etapa e apontar problemas**. **Não** altere nenhum arquivo nesta passada.
> Leia o `CLAUDE.md` antes, para entender o projeto e as decisões já fechadas.

## Como revisar

1. Leia a etapa correspondente no `CLAUDE.md` (seção 8).
2. Confira se a etapa cumpre o critério de "pronto quando".
3. Revise o diff `main...etapa-N-...` com a lista abaixo.
4. Responda no formato da seção "Formato da resposta".

Não sugira trocar decisões fechadas (tudo no navegador, TypeScript + Vite, Tailwind, Biome, Papa Parse, read-excel-file, ECharts, GitHub Pages),
a menos que exista um problema grave. Nesse caso, explique o problema.

## O que verificar

### Privacidade e segurança (prioridade máxima)
- Nenhum dado do CSV sai do navegador: nenhum `fetch`, `XMLHttpRequest`, `sendBeacon` ou imagem externa com dados. Exceção: o resumo das colunas e o pedido que a pessoa escreveu, na IA opcional, depois do clique.
- Nenhum script, fonte ou CSS de CDN externa. Nada de analytics.
- Conteúdo do CSV nunca vai para `innerHTML`, `outerHTML`, `insertAdjacentHTML` ou atributos `on*`.
- Content-Security-Policy presente e sem `unsafe-eval`.
- Limite de 30 MB conferido **antes** de ler o arquivo.
- Tipo real conferido pelos primeiros bytes: `.csv` precisa ser texto e `.xlsx` precisa ser ZIP.
- Tamanho descompactado do `.xlsx` conferido antes de abrir (bomba ZIP).
- Limites de colunas e linhas aplicados.
- Nenhum CSV real commitado. `amostras/` no `.gitignore`.

### Correção
- Números brasileiros (`1.249,90`) e americanos (`1249.90`) lidos certo.
- Datas `dd/mm/aaaa` não viram `mm/dd` por engano.
- Windows-1252 e UTF-8 (com e sem BOM) lidos certo.
- Linhas de lixo (título, "Total") ignoradas e listadas no resumo.
- Pedidos contados de forma distinta. Cancelados fora das somas.
- Painel geral: códigos nunca são somados, preços e notas usam média, "Outros" não soma médias.
- Somas de dinheiro sem erro de arredondamento visível (ex.: somar em centavos inteiros).
- Erros chegam ao usuário em português e dizem o que fazer.

### Desempenho
- A leitura roda em Web Worker. A página não trava com `grande.csv`.
- Os cálculos não percorrem os dados mais vezes que o necessário.
- O gráfico não recebe 100 mil pontos crus: os dados chegam agregados.

### Testes
- Existem testes para cada validação, usando dados sintéticos com semente fixa.
- Os cálculos têm testes com números conferidos à mão.
- Os testes cobrem casos de erro, não só o caminho feliz.

### Manutenção
- Versões fixas das dependências (`package-lock.json` commitado).
- Nomes e cores só em `src/config.ts`.
- README atualizado com o que mudou na etapa.

## Formato da resposta

Agrupe por gravidade. Para cada item, diga: **arquivo e linha**, **o problema**, **o que pode acontecer** e **uma sugestão**.

```
## Grave (bloqueia o merge)
- src/leitura/ler.ts:42 — Lê o arquivo inteiro antes de conferir o tamanho.
  Risco: um arquivo de 2 GB trava a aba.
  Sugestão: conferir file.size antes de chamar file.text().

## Importante
- ...

## Pequeno
- ...

## Resumo
Uma ou duas frases: a etapa está pronta para merge ou não.
```

Se não encontrar problemas numa categoria, escreva "Nada encontrado". Não invente problemas para preencher a lista.
