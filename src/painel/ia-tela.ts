import { byId, el } from "../dom.ts";
import {
  AiError,
  askAi,
  checkKey,
  KeyError,
  MAX_REQUEST,
  PROVIDERS,
  type Provider,
  withRequest,
} from "../plano/ia.ts";

// Só na memória da página: fechou ou recarregou, sumiu. Nunca vai para o localStorage.
// Uma chave por empresa: trocar de IA não pode mandar a chave de uma para a outra.
const keys: Record<Provider, string> = {
  google: "",
  openai: "",
  anthropic: "",
};
let provider: Provider = "google";
let on = false; // ligada, continua ligada ao trocar de planilha
let request = "";

const BUTTON =
  "rounded-xl border border-primary px-3 py-1.5 text-primary aria-disabled:opacity-60";
const FIELD =
  "mt-1 block w-full max-w-md rounded-lg border border-border bg-surface px-2 py-1.5";
const STEP = 15; // segundos entre uma mensagem de espera e outra

function button(classes: string, text: string, onClick?: () => void) {
  const node = el("button", classes, text);
  node.type = "button";
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

// O texto muda para a pessoa ver que o site não travou.
function waitingText(seconds: number): string {
  if (seconds === 0) return "Pedido enviado. A IA está pensando.";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const time = [
    minutes > 0 ? `${minutes} ${minutes === 1 ? "minuto" : "minutos"}` : "",
    rest > 0 ? `${rest} segundos` : "",
  ]
    .filter(Boolean)
    .join(" e ");
  return seconds < 60
    ? `Ainda esperando a resposta da IA: ${time}.`
    : `Está demorando mais que o comum: ${time}. Se passar de 2 minutos, eu paro e aviso.`;
}

// 77 → "1min17s"
function clockText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes > 0 ? `${minutes}min` : ""}${seconds % 60}s`;
}

// O texto exato que sai do navegador.
function sentPreview() {
  const text = el(
    "pre",
    "mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 text-xs",
  );
  text.tabIndex = 0; // rola pelo teclado
  text.setAttribute("role", "region");
  text.setAttribute("aria-label", "O que será enviado");
  const privacy = el("p", "text-sm font-medium");
  const box = el("div", "min-w-0");
  box.append(
    el(
      "p",
      "text-sm text-muted",
      "Só o texto abaixo e as instruções fixas do site. As linhas da planilha não vão. Confira se há algo sigiloso nele.",
    ),
    privacy,
    text,
  );
  return { box, privacy, text };
}

// Perguntar à IA, acima do painel. Desligada, é só uma linha recolhida: ninguém precisa dela.
export function aiSection(
  summary: string | null, // o resumo das colunas; null: a planilha parece não ter cabeçalho
  onReply: (reply: unknown) => void, // lança AiError se não der para desenhar
  onRules: () => void,
): HTMLElement {
  const root = el(
    "div",
    "no-print rounded-2xl border border-border bg-surface px-5 py-4",
  );

  // --- Desligada: escolher a empresa e colar a chave ---
  function setup(open: boolean, problem = ""): HTMLElement {
    const box = el("details", "min-w-0");
    box.open = open;
    box.append(
      el(
        "summary",
        "cursor-pointer font-medium text-primary",
        "Perguntar à IA (opcional)",
      ),
    );
    if (summary === null) {
      box.append(
        el(
          "p",
          "mt-3",
          "A primeira linha desta planilha parece ter dados, e não os nomes das colunas. Para não enviar esses dados, a IA fica desligada aqui. Escreva o nome de cada coluna na primeira linha e solte a planilha de novo.",
        ),
      );
      return box;
    }

    const choice = el("select", FIELD);
    choice.id = "ai-provider";
    for (const [id, { label }] of Object.entries(PROVIDERS))
      choice.append(new Option(label, id));
    choice.value = provider;
    const choiceLabel = el("label", "font-medium", "Qual IA usar");
    choiceLabel.htmlFor = choice.id;
    const company = el("div", "");
    company.append(choiceLabel, choice);

    const input = el("input", FIELD);
    input.id = "ai-key";
    input.type = "password";
    input.autocomplete = "off";
    input.addEventListener("input", () => {
      keys[provider] = input.value.trim();
    });
    const label = el("label", "font-medium");
    label.htmlFor = input.id;
    const billing = el("p", "mt-1 text-sm text-muted");
    const field = el("div", "");
    field.append(label, input, billing);

    const sent = sentPreview();
    sent.text.textContent = withRequest(summary, "(o que você escrever)");
    sent.box.prepend(el("p", "font-medium", "O que será enviado"));

    const showProvider = () => {
      const { of, privacy } = PROVIDERS[provider];
      label.textContent = `Sua chave ${of}`;
      input.value = keys[provider];
      billing.textContent = `A chave some quando você fecha ou recarrega a página. O uso conta na sua conta ${of} e pode ser cobrado.`;
      sent.privacy.textContent = privacy;
    };
    showProvider();
    choice.addEventListener("change", () => {
      provider = choice.value as Provider;
      showProvider();
    });

    const error = el("p", "text-danger");
    error.setAttribute("role", "alert");
    error.textContent = problem;
    error.hidden = problem === "";
    const connect = el("button", `${BUTTON} justify-self-start`, "Ligar a IA");
    const form = el("form", "mt-3 grid gap-4");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        checkKey(provider, keys[provider]);
      } catch (e) {
        error.textContent = (e as AiError).message;
        error.hidden = false;
        input.focus();
        return;
      }
      on = true;
      root.replaceChildren(ask(summary as string));
      byId("ai-request").focus();
    });
    form.append(
      el(
        "p",
        "",
        "Ligue a IA uma vez, e aqui aparece um campo para escrever o que você quer ver. Quem faz as contas é o site. É opcional: o painel já funciona sem ela.",
      ),
      company,
      field,
      sent.box,
      error,
      connect,
    );
    box.append(form);
    return box;
  }

  // --- Ligada: um campo, quantas perguntas a pessoa quiser ---
  function ask(columns: string): HTMLElement {
    const { label: name, privacy } = PROVIDERS[provider];
    const sent = sentPreview();
    sent.privacy.textContent = privacy;
    const showRequest = () => {
      sent.text.textContent = withRequest(columns, request);
    };
    showRequest();

    const wish = el("input", `${FIELD} max-w-none`);
    wish.id = "ai-request";
    wish.autocomplete = "off";
    wish.maxLength = MAX_REQUEST;
    wish.value = request;
    wish.placeholder = "Exemplo: a média de salário por departamento";
    wish.addEventListener("input", () => {
      request = wish.value;
      showRequest();
    });
    const label = el("label", "min-w-0 grow basis-72 font-medium");
    label.append("O que você quer ver?", wish);
    const send = el(
      "button",
      "rounded-xl bg-primary px-4 py-2 font-semibold text-surface aria-disabled:opacity-60",
      "Perguntar",
    );
    const line = el("div", "flex flex-wrap items-end gap-3");
    line.append(label, send);

    const spinner = el(
      "span",
      "size-5 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none",
    );
    spinner.id = "ai-spinner";
    spinner.setAttribute("aria-hidden", "true");
    spinner.hidden = true;
    const status = el("p", "");
    status.setAttribute("role", "status");
    const progress = el("div", "flex items-center gap-2");
    // Fora do leitor de tela: ele já ouve a mensagem, e um número por segundo atrapalharia.
    const clock = el("span", "font-semibold");
    clock.id = "ai-clock";
    clock.setAttribute("aria-hidden", "true");
    progress.append(spinner, clock, status);
    const error = el("p", "text-danger");
    error.setAttribute("role", "alert");
    error.hidden = true;

    const back = button(BUTTON, "Voltar ao painel automático", () => {
      back.hidden = true;
      status.textContent = "";
      clock.textContent = "";
      onRules();
    });
    back.hidden = true;
    const off = button("text-primary underline", "Desligar a IA", () => {
      on = false;
      keys[provider] = "";
      root.replaceChildren(setup(true));
      byId("ai-key").focus();
    });
    const details = el("details", "min-w-0");
    details.append(
      el("summary", "cursor-pointer text-primary", "Ver o que será enviado"),
      sent.box,
    );
    const foot = el(
      "div",
      "flex flex-wrap items-start gap-x-4 gap-y-2 text-sm",
    );
    foot.append(el("p", "text-muted", `IA ligada: ${name}.`), off, details);

    const form = el("form", "grid gap-3");
    let busy = false;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      error.hidden = true;
      if (request.trim() === "") {
        error.textContent = "Escreva primeiro o que você quer ver.";
        error.hidden = false;
        wish.focus();
        return;
      }
      busy = true;
      // aria-disabled e não disabled: o botão desligado perderia o foco de quem usa o teclado.
      send.setAttribute("aria-disabled", "true");
      spinner.hidden = false;
      const start = performance.now();
      let told = 0; // a última espera avisada na mensagem
      status.textContent = waitingText(0);
      // Mede pelo relógio: com a aba escondida, o navegador atrasa o setInterval.
      const tick = () => {
        const seconds = Math.floor((performance.now() - start) / 1000);
        clock.textContent = clockText(seconds);
        const step = seconds - (seconds % STEP);
        if (step > told) {
          told = step;
          status.textContent = waitingText(step);
        }
      };
      tick();
      const timer = setInterval(tick, 1000);
      // Outra planilha, o painel de vendas ou a IA desligada enquanto ela pensava: a resposta não serve mais.
      const stale = () => !form.isConnected;
      try {
        const reply = await askAi(
          provider,
          keys[provider],
          withRequest(columns, request),
        ).finally(tick); // o tempo final fica na tela
        if (stale()) return;
        onReply(reply);
        back.hidden = false;
        status.textContent = "Pronto: o painel abaixo foi montado pela IA.";
      } catch (e) {
        if (stale()) return;
        status.textContent = "";
        const message = `${
          e instanceof AiError
            ? e.message
            : "A IA falhou por um motivo que não conheço. Tente de novo."
        } O painel continua como estava.`;
        if (e instanceof KeyError) {
          // Volta para o campo da chave: é lá que se resolve. O pedido escrito continua guardado.
          on = false;
          root.replaceChildren(setup(true, message));
          byId("ai-key").focus();
          return;
        }
        error.textContent = message;
        error.hidden = false;
      } finally {
        clearInterval(timer);
        busy = false;
        spinner.hidden = true;
        send.removeAttribute("aria-disabled");
      }
    });
    form.append(line, progress, error, back, foot);
    back.classList.add("justify-self-start");
    return form;
  }

  root.append(on && summary !== null ? ask(summary) : setup(on));
  return root;
}
