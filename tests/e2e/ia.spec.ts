import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type Route, test } from "@playwright/test";

// As três empresas são simuladas: nenhum teste gasta dinheiro nem usa chave de verdade.
const API = "https://api.anthropic.com/**";
const KEY = "sk-ant-teste-falso";
const REQUEST = "a nota média por cidade";
const CSV = [
  "data;cidade;canal;valor;nota_cliente",
  "05/12/2026;Recife;LOJA;100,00;5",
  "06/12/2026;Recife;SITE;50,00;4",
  "07/12/2026;Natal;LOJA;30,00;3",
].join("\r\n");
const NOTE = { kind: "avg", column: 4 };
const PLAN = {
  filters: [] as unknown[],
  missing: "",
  cards: [NOTE, { kind: "sum", column: 3 }],
  charts: [{ kind: "bar", by: 1, metric: NOTE }],
};

const reply = (route: Route, status: number, body: unknown) =>
  route.fulfill({
    status,
    headers: { "access-control-allow-origin": "*", "x-should-retry": "false" },
    json: body,
  });
const message = (plan: unknown, stop_reason = "end_turn") => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-6",
  content: [
    { type: "thinking", thinking: "", signature: "x" },
    { type: "text", text: JSON.stringify(plan) },
  ],
  stop_reason,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const failure = (type: string, text: string) => ({
  type: "error",
  error: { type, message: text },
});

const drop = (page: Page, content = CSV, name = "vendas.csv") =>
  page.locator("#file-input").setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
const GOOGLE = {
  api: "https://generativelanguage.googleapis.com/**",
  option: "google",
  label: "Sua chave do Google",
  key: "AQ.teste-falso",
  header: ["x-goog-api-key", "AQ.teste-falso"],
  offline: "Confira a internet",
  sent: (body: Record<string, unknown>) => body.input,
  ok: (plan: unknown, status = "completed") => ({
    status,
    steps: [
      { type: "thought" },
      {
        type: "model_output",
        content: [{ type: "text", text: JSON.stringify(plan) }],
      },
    ],
  }),
};
const OPENAI = {
  api: "https://api.openai.com/**",
  option: "openai",
  label: "Sua chave da OpenAI",
  key: "sk-proj-teste-falso",
  header: ["authorization", "Bearer sk-proj-teste-falso"],
  offline: "Confira se a chave está certa e se a internet funciona",
  sent: (body: Record<string, unknown>) => body.input,
  ok: (plan: unknown, status = "completed") => ({
    status,
    output: [
      { type: "reasoning" },
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(plan) }],
      },
    ],
  }),
};
const send = (page: Page) =>
  page.getByRole("button", { name: "Perguntar", exact: true });
const titles = (page: Page) =>
  page.locator("#dashboard h3").filter({ hasNotText: "Destaques" });
const AUTOMATIC = "Valor total por dia";
async function openSetup(page: Page, key: string, option: string) {
  await page.getByText("Perguntar à IA (opcional)").click();
  await page.getByLabel("Qual IA usar").selectOption(option);
  await page.getByLabel(/^Sua chave d/).fill(key);
}
async function openAi(page: Page, key = KEY, option = "anthropic") {
  await openSetup(page, key, option);
  await page.getByRole("button", { name: "Ligar a IA" }).click();
  await wish(page).fill(REQUEST);
}
const wish = (page: Page) => page.getByLabel("O que você quer ver?");
async function sentText(page: Page) {
  await page.getByText("Ver o que será enviado").click();
  return page.getByRole("region", { name: "O que será enviado" }).textContent();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await drop(page);
});

test("só envia depois do clique, e só o texto que está na tela", async ({
  page,
}) => {
  const requests: { body: string; key?: string }[] = [];
  await page.route(API, async (route) => {
    const request = route.request();
    requests.push({
      body: request.postData() ?? "",
      key: request.headers().authorization,
    });
    await reply(route, 200, message(PLAN));
  });
  await openAi(page);
  const shown = await sentText(page);
  expect(shown).toMatch(/Pedido da pessoa: a nota média por cidade$/);
  expect(requests).toEqual([]);

  await send(page).click();
  await expect(titles(page).first()).toHaveText(
    "Média de nota cliente por cidade",
  );
  await expect(page.getByText("Painel montado pela IA.")).toBeVisible();
  // Conferido à mão: (5 + 4 + 3) / 3 = 4.
  await expect(
    page.locator('#dashboard p:text-is("Média de nota cliente") + p'),
  ).toHaveText("4");

  expect(requests).toHaveLength(1);
  expect(requests[0].key).toBe(`Bearer ${KEY}`);
  const body = JSON.parse(requests[0].body);
  expect(body.messages).toEqual([{ role: "user", content: shown }]);
  for (const value of ["Recife", "Natal", "LOJA", "SITE", "100", "05/12"])
    expect(requests[0].body).not.toContain(value);

  // A chave não fica guardada em lugar nenhum.
  expect(
    await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    ),
  ).not.toContain("sk-ant");

  await page
    .getByRole("button", { name: "Voltar ao painel automático" })
    .click();
  await expect(titles(page).first()).toHaveText(AUTOMATIC);
  await expect(page.getByText("Painel montado pela IA.")).toBeHidden();

  await page.reload();
  await drop(page);
  await page.getByText("Perguntar à IA (opcional)").click();
  await page.getByLabel("Qual IA usar").selectOption("anthropic");
  await expect(page.getByLabel("Sua chave da Anthropic")).toHaveValue("");
});

for (const [name, status, body, text] of [
  [
    "chave errada",
    401,
    failure("authentication_error", "invalid x-api-key"),
    "não aceitou essa chave",
  ],
  [
    "sem crédito",
    400,
    failure("invalid_request_error", "Your credit balance is too low"),
    "Your credit balance is too low",
  ],
  [
    "limite de uso",
    429,
    failure("rate_limit_error", "slow down"),
    "Espere um minuto",
  ],
  [
    "serviço fora do ar",
    529,
    failure("overloaded_error", "Overloaded"),
    "está com problema agora",
  ],
  [
    "resposta recusada",
    200,
    message(PLAN, "refusal"),
    "não conseguiu montar um painel",
  ],
  [
    "plano que não serve",
    200,
    message({ cards: [], charts: [] }),
    "não achou nesta planilha o que você pediu",
  ],
] as const)
  test(`${name}: explica e mantém o painel`, async ({ page }) => {
    await page.route(API, (route) => reply(route, status, body));
    await openAi(page);
    await send(page).click();
    await expect(page.getByRole("alert").filter({ hasText: text })).toHaveText(
      /O painel continua como estava\.$/,
    );
    await expect(titles(page).first()).toHaveText(AUTOMATIC);
    // Chave recusada: volta para o campo da chave, que é onde se resolve.
    if (status === 401)
      await expect(page.getByLabel(/^Sua chave d/)).toBeFocused();
    else await expect(send(page)).toBeEnabled();
  });

for (const ai of [GOOGLE, OPENAI]) {
  test(`${ai.option}: envia só o texto da tela e monta o painel`, async ({
    page,
  }) => {
    const requests: { body: string; key?: string }[] = [];
    await page.route(ai.api, async (route) => {
      const request = route.request();
      requests.push({
        body: request.postData() ?? "",
        key: request.headers()[ai.header[0]],
      });
      await reply(route, 200, ai.ok(PLAN));
    });
    await openAi(page, ai.key, ai.option);
    const shown = await sentText(page);
    await send(page).click();
    await expect(titles(page).first()).toHaveText(
      "Média de nota cliente por cidade",
    );
    expect(requests).toHaveLength(1);
    expect(requests[0].key).toBe(ai.header[1]);
    const body = JSON.parse(requests[0].body);
    expect(ai.sent(body)).toBe(shown);
    expect(body.store).toBe(false);
    for (const value of ["Recife", "Natal", "LOJA", "SITE", "100", "05/12"])
      expect(requests[0].body).not.toContain(value);
  });

  for (const [name, status, body, text] of [
    [
      "resposta cortada",
      200,
      ai.ok(PLAN, "incomplete"),
      "não conseguiu montar",
    ],
    ["resposta vazia", 200, null, "não conseguiu montar"],
    ["limite de uso", 429, failure("x", "slow down"), "Espere um minuto"],
    ["fora do ar", 503, failure("x", "busy"), "(erro 503): busy"],
    ["chave errada", 401, failure("x", "bad key"), "não aceitou essa chave"],
  ] as const)
    test(`${ai.option}, ${name}: explica e mantém o painel`, async ({
      page,
    }) => {
      await page.route(ai.api, (route) => reply(route, status, body));
      await openAi(page, ai.key, ai.option);
      await send(page).click();
      await expect(
        page.getByRole("alert").filter({ hasText: text }),
      ).toBeVisible();
      await expect(titles(page).first()).toHaveText(AUTOMATIC);
    });

  test(`${ai.option}: sem internet e demora têm mensagens diferentes`, async ({
    page,
  }) => {
    await page.clock.install();
    await page.route(ai.api, (route) => route.abort());
    await openAi(page, ai.key, ai.option);
    await send(page).click();
    await expect(
      page.getByRole("alert").filter({ hasText: ai.offline }),
    ).toBeVisible();

    await page.unroute(ai.api);
    // Na OpenAI pode ser a chave: a tela volta para ela, com o pedido guardado.
    if (ai === OPENAI) {
      await page.getByRole("button", { name: "Ligar a IA" }).click();
      await expect(wish(page)).toHaveValue(REQUEST);
    }
    let requests = 0;
    await page.route(ai.api, () => {
      requests++; // nunca responde
    });
    const asked = page.waitForRequest(ai.api);
    await send(page).click();
    await asked;
    await page.clock.runFor(121_000);
    await expect(
      page.getByRole("alert").filter({ hasText: "demorou demais" }),
    ).toBeVisible();
    expect(requests).toBe(1);
  });
}

// Formatos copiados de respostas reais: o Google manda uma lista e usa 400 para chave errada.
for (const [name, ai, status, body, text] of [
  [
    "Google com chave errada",
    GOOGLE,
    400,
    [
      {
        error: {
          message: "API key not valid.",
          details: [{ reason: "API_KEY_INVALID" }],
        },
      },
    ],
    "O Google não aceitou essa chave",
  ],
  [
    "Google recusa por outro motivo",
    GOOGLE,
    400,
    [{ error: { message: "Bad schema" } }],
    "O Google recusou o pedido (erro 400): Bad schema",
  ],
  [
    "OpenAI sem crédito",
    OPENAI,
    429,
    { error: { message: "No credit", code: "insufficient_quota" } },
    "A OpenAI recusou o pedido (erro 429): No credit",
  ],
] as const)
  test(`${name}: diz o motivo`, async ({ page }) => {
    await page.route(ai.api, (route) => reply(route, status, body));
    await openAi(page, ai.key, ai.option);
    await send(page).click();
    await expect(
      page.getByRole("alert").filter({ hasText: text }),
    ).toBeVisible();
  });

test("pedido com filtro: o site calcula, e o painel diz qual parte está valendo", async ({
  page,
}) => {
  const plan = {
    ...PLAN,
    cards: [NOTE],
    charts: [{ kind: "bar", by: 2, step: null, metric: NOTE }],
    filters: [{ column: 1, exclude: false, forms: ["recife"] }],
    missing: "<b>previsão</b> do mês que vem.",
  };
  await page.route(GOOGLE.api, (route) => reply(route, 200, GOOGLE.ok(plan)));
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(titles(page).first()).toHaveText(
    "Média de nota cliente por canal",
  );
  // Conferido à mão: só Recife, (5 + 4) / 2 = 4,5.
  await expect(
    page.locator('#dashboard p:text-is("Média de nota cliente") + p'),
  ).toHaveText("4,5");
  await expect(
    page.getByText(/^Só Cidade: Recife\. São \d+ de \d+ linhas\.$/),
  ).toBeVisible();
  // O texto da IA aparece como texto, nunca como HTML.
  await expect(
    page.getByText("Não deu para fazer tudo: <b>previsão</b> do mês que vem."),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Voltar ao painel automático" })
    .click();
  await expect(titles(page).first()).toHaveText(AUTOMATIC);
  await expect(page.getByText("Só Cidade: Recife.")).toHaveCount(0);
});

test("pedido que só precisa de um número: abre sem gráfico", async ({
  page,
}) => {
  await page.route(GOOGLE.api, (route) =>
    reply(route, 200, GOOGLE.ok({ ...PLAN, cards: [NOTE], charts: [] })),
  );
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(page.getByText("Painel montado pela IA.")).toBeVisible();
  await expect(titles(page)).toHaveCount(0);
});

test("pedido que só tem gráfico: abre sem cartão", async ({ page }) => {
  await page.route(GOOGLE.api, (route) =>
    reply(route, 200, GOOGLE.ok({ ...PLAN, cards: [] })),
  );
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(titles(page)).toHaveText(["Média de nota cliente por cidade"]);
});

test("cancelados fora do painel: pedir só eles explica, pedir sem eles funciona", async ({
  page,
}) => {
  await drop(
    page,
    "data;canal;valor;status\r\n05/12/2026;LOJA;100,00;faturado\r\n06/12/2026;SITE;50,00;faturado\r\n07/12/2026;LOJA;30,00;cancelado",
    "com_cancelado.csv",
  );
  await expect(page.locator("#file-name")).toHaveText("com_cancelado.csv");
  const total = { kind: "sum", column: 2 };
  let exclude = false;
  await page.route(GOOGLE.api, (route) =>
    reply(
      route,
      200,
      GOOGLE.ok({
        cards: [total],
        charts: [],
        missing: "",
        filters: [{ column: 3, exclude, forms: ["cancelado"] }],
      }),
    ),
  );
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "ficam fora deste painel" }),
  ).toBeVisible();
  exclude = true;
  await send(page).click();
  // Conferido à mão: 100 + 50, sem os 30 cancelados.
  await expect(
    page.locator('#dashboard p:text-is("Valor total") + p'),
  ).toHaveText("R$ 150,00");
  await expect(page.getByText("Painel montado pela IA.")).toBeVisible();
});

test("coluna de sim ou não: a tela diz Compareceu, e não Sim", async ({
  page,
}) => {
  await drop(
    page,
    "data;compareceu;valor\r\n05/12/2026;Sim;100,00\r\n06/12/2026;Não;50,00\r\n07/12/2026;Sim;30,00\r\n08/12/2026;Não;20,00",
    "consultas.csv",
  );
  await expect(page.locator("#file-name")).toHaveText("consultas.csv");
  const total = { kind: "sum", column: 2 };
  let filters: unknown[] = [];
  await page.route(GOOGLE.api, (route) =>
    reply(
      route,
      200,
      GOOGLE.ok({
        cards: [total],
        charts: [{ kind: "bar", by: 1, step: null, metric: total }],
        missing: "",
        filters,
      }),
    ),
  );
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(titles(page)).toHaveText(["Valor total: compareceu ou não"]);
  // Conferido à mão: 100 + 30 de quem veio.
  await expect(page.getByRole("list", { name: "Destaques" })).toContainText(
    /CompareceuR\$\s130,00/,
  );
  filters = [{ column: 1, exclude: false, forms: ["não"] }];
  await send(page).click();
  await expect(
    page.getByText('Só "Não compareceu". São 2 de 4 linhas.'),
  ).toBeVisible();
});

test("valor que não existe: mostra os que existem e mantém o painel", async ({
  page,
}) => {
  const filters = [{ column: 1, exclude: false, forms: ["Olinda"] }];
  await page.route(GOOGLE.api, (route) =>
    reply(route, 200, GOOGLE.ok({ ...PLAN, filters })),
  );
  await openAi(page, GOOGLE.key, "google");
  await send(page).click();
  await expect(
    page.getByRole("alert").filter({
      hasText: 'Não achei "Olinda" na coluna "Cidade". Ela tem: Recife, Natal.',
    }),
  ).toBeVisible();
  await expect(titles(page).first()).toHaveText(AUTOMATIC);
});

test("sem escrever o pedido, nada é enviado", async ({ page }) => {
  let requests = 0;
  await page.route(GOOGLE.api, (route) => {
    requests++;
    return route.abort();
  });
  await openAi(page, GOOGLE.key, "google");
  await wish(page).fill("  ");
  await send(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Escreva primeiro" }),
  ).toBeVisible();
  await expect(wish(page)).toBeFocused();
  expect(requests).toBe(0);
});

test("trocar de IA troca a chave e o aviso, sem misturar as empresas", async ({
  page,
}) => {
  await openSetup(page, GOOGLE.key, "google");
  await expect(page.getByText("No plano grátis, o Google")).toBeVisible();
  await page.getByLabel("Qual IA usar").selectOption("openai");
  await expect(page.getByLabel(OPENAI.label)).toHaveValue("");
  await expect(page.getByText("No plano grátis, o Google")).toBeHidden();
  await page.getByLabel("Qual IA usar").selectOption("google");
  await expect(page.getByLabel(GOOGLE.label)).toHaveValue(GOOGLE.key);
});

test("IA que não responde: um pedido só, e a mensagem não culpa a internet", async ({
  page,
}) => {
  await page.clock.install();
  let requests = 0;
  await page.route(API, () => {
    requests++; // nunca responde
  });
  await openAi(page);
  const asked = page.waitForRequest(API);
  await send(page).click();
  await asked;
  await page.clock.runFor(121_000);
  await expect(
    page.getByRole("alert").filter({ hasText: "demorou demais" }),
  ).toBeVisible();
  await page.clock.runFor(60_000);
  expect(requests).toBe(1);
  await expect(titles(page).first()).toHaveText(AUTOMATIC);
});

test("planilha sem cabeçalho: a IA fica desligada e explica", async ({
  page,
}) => {
  await drop(
    page,
    "Maria;111.222.333-44;1.500,00\r\nJoao;222.333.444-55;900,00\r\nAna;333.444.555-66;700,00",
    "sem_cabecalho.csv",
  );
  await expect(page.locator("#file-name")).toHaveText("sem_cabecalho.csv");
  await page.getByText("Perguntar à IA (opcional)").click();
  await expect(page.getByText("a IA fica desligada aqui")).toBeVisible();
  await expect(send(page)).toHaveCount(0);
  await expect(page.getByLabel(/^Sua chave d/)).toHaveCount(0);
});

test("sem internet: explica e mantém o painel", async ({ page }) => {
  await page.route(API, (route) => route.abort());
  await openAi(page);
  await send(page).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Confira a internet" }),
  ).toBeVisible();
  await expect(titles(page).first()).toHaveText(AUTOMATIC);
});

for (const [name, leave, check] of [
  [
    "outro arquivo",
    (page: Page) => drop(page, "produto;estoque\r\nA;1\r\nB;2", "outro.csv"),
    (page: Page) =>
      expect(titles(page).first()).toHaveText("Total de estoque por produto"),
  ],
  [
    "o painel de vendas",
    async (page: Page) => {
      await page.getByText("Ajustar", { exact: true }).click();
      await page
        .getByRole("button", { name: "Abrir o painel de vendas" })
        .click();
    },
    (page: Page) => expect(page.locator("#mapping")).toBeVisible(),
  ],
] as const)
  test(`resposta atrasada não troca ${name}`, async ({ page }) => {
    let release = () => {};
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    let done = false;
    await page.route(API, async (route) => {
      await wait;
      await reply(route, 200, message(PLAN));
      done = true;
    });
    await openAi(page);
    const asked = page.waitForRequest(API);
    await send(page).click();
    await asked;
    await leave(page);
    await check(page);
    release();
    await expect.poll(() => done).toBe(true);
    await page.waitForTimeout(300); // tempo para a resposta errada aparecer, se fosse aparecer
    await check(page);
    await expect(page.getByText("Painel montado pela IA.")).toHaveCount(0);
  });

test("mudar o papel de uma coluna mantém a IA ligada e atualiza o texto enviado", async ({
  page,
}) => {
  await openAi(page);
  await page.getByText("Ajustar", { exact: true }).click();
  await page.getByLabel("Nota cliente").selectOption("text");
  await expect(wish(page)).toHaveValue(REQUEST);
  expect(await sentText(page)).toContain(
    '"nome":"Nota cliente","papel":"texto"',
  );
});

test("enquanto espera: ícone girando e mensagem nova a cada 15 segundos", async ({
  page,
}) => {
  await page.clock.install();
  let release = () => {};
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route(API, async (route) => {
    requests++;
    await wait;
    await reply(route, 200, message(PLAN));
  });
  await openAi(page);
  const spinner = page.locator("#ai-spinner");
  await expect(spinner).toBeHidden();
  const asked = page.waitForRequest(API);
  await send(page).click();
  await asked;
  await expect(spinner).toBeVisible();
  await expect(spinner).not.toHaveCSS("animation-name", "none");
  const status = page.locator('#ai [role="status"]');
  await expect(status).toHaveText("Pedido enviado. A IA está pensando.");
  await page.clock.runFor(15_000);
  await expect(status).toHaveText(
    "Ainda esperando a resposta da IA: 15 segundos.",
  );
  await page.clock.runFor(60_000);
  await expect(status).toContainText("1 minuto e 15 segundos");
  const clock = page.locator("#ai-clock");
  await expect(clock).toHaveText("1min15s");
  await page.clock.runFor(2_000);
  await expect(clock).toHaveText("1min17s");
  await wish(page).press("Enter"); // já tem um pedido no ar: não manda outro
  release();
  await expect(status).toHaveText(
    "Pronto: o painel abaixo foi montado pela IA.",
  );
  await expect(spinner).toBeHidden();
  await page.clock.runFor(30_000);
  await expect(status).toContainText("Pronto");
  await expect(clock).toHaveText(/^1min1\ds$/); // parou no tempo final
  expect(requests).toBe(1);
});

test("ligada uma vez: várias perguntas, até com outra planilha, e dá para desligar", async ({
  page,
}) => {
  const asked: string[] = [];
  await page.route(API, async (route) => {
    asked.push(
      JSON.parse(route.request().postData() ?? "").messages[0].content,
    );
    await reply(route, 200, message(PLAN));
  });
  await openSetup(page, "sk-errada", "anthropic");
  await page.getByRole("button", { name: "Ligar a IA" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "não parece ser da Anthropic" }),
  ).toBeVisible();
  await page.getByLabel("Sua chave da Anthropic").fill(KEY);
  await page.getByRole("button", { name: "Ligar a IA" }).click();
  await expect(wish(page)).toBeFocused();
  expect(asked).toEqual([]); // ligar não gasta nada

  for (const text of ["primeira", "segunda"]) {
    await wish(page).fill(text);
    await wish(page).press("Enter");
    await expect
      .poll(() => asked.at(-1))
      .toContain(`Pedido da pessoa: ${text}`);
    await expect(page.getByText("Pronto: o painel abaixo")).toBeVisible();
    await expect(wish(page)).toBeFocused();
  }
  expect(asked).toHaveLength(2);

  await drop(page, CSV, "outra.csv");
  await expect(page.locator("#file-name")).toHaveText("outra.csv");
  await expect(wish(page)).toBeVisible();

  await page.getByRole("button", { name: "Desligar a IA" }).click();
  await expect(wish(page)).toHaveCount(0);
  await expect(page.getByLabel("Sua chave da Anthropic")).toHaveValue("");
});

test("acessível, e a CSP libera só as três IAs", async ({ page }) => {
  const check = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  };
  await openSetup(page, KEY, "anthropic");
  await check();
  await page.getByRole("button", { name: "Ligar a IA" }).click();
  await page.getByText("Ver o que será enviado").click();
  await check();
  await expect(
    page.locator('meta[http-equiv="Content-Security-Policy"]'),
  ).toHaveAttribute(
    "content",
    /connect-src https:\/\/generativelanguage\.googleapis\.com https:\/\/api\.openai\.com https:\/\/api\.anthropic\.com; object-src/,
  );
});
