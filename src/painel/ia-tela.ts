import { byId, el } from "../dom.ts";
import {
  AiError,
  askAi,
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
let request = "";

const BUTTON =
  "rounded-xl border border-primary px-3 py-1.5 text-primary disabled:opacity-60";

// "Pedir à IA", dentro de "Ajustar". Recolhido: o cliente final não precisa disto.
export function aiSection(
  summary: string | null, // o resumo das colunas; null: a planilha parece não ter cabeçalho
  onReply: (reply: unknown) => void, // lança AiError se não der para desenhar
  onRules: () => void,
): HTMLElement {
  const box = el("details", "min-w-0");
  box.append(
    el(
      "summary",
      "cursor-pointer font-medium text-primary",
      "Pedir à IA (opcional)",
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
  const preview = el(
    "pre",
    "mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 text-xs",
  );
  preview.tabIndex = 0; // rola pelo teclado
  preview.setAttribute("role", "region");
  preview.setAttribute("aria-label", "O que será enviado");

  const FIELD =
    "mt-1 block w-full max-w-md rounded-lg border border-border bg-surface px-2 py-1.5";
  const choice = el("select", FIELD);
  choice.id = "ai-provider";
  for (const [id, { label }] of Object.entries(PROVIDERS))
    choice.append(new Option(label, id));
  choice.value = provider;
  const choiceLabel = el("label", "font-medium", "Qual IA usar");
  choiceLabel.htmlFor = choice.id;
  const company = el("div", "");
  company.append(choiceLabel, choice);

  const wish = el("textarea", FIELD.replace("max-w-md", "max-w-2xl"));
  wish.id = "ai-request";
  wish.rows = 3;
  wish.maxLength = MAX_REQUEST;
  wish.value = request;
  const wishLabel = el("label", "font-medium", "O que você quer ver?");
  wishLabel.htmlFor = wish.id;
  const example = el(
    "p",
    "mt-1 text-sm text-muted",
    "Exemplo: a média de salário por departamento, só do turno da noite.",
  );
  example.id = "ai-example";
  wish.setAttribute("aria-describedby", example.id);
  const wishField = el("div", "");
  wishField.append(wishLabel, wish, example);
  const showRequest = () => {
    preview.textContent = withRequest(summary, request);
  };
  showRequest();
  wish.addEventListener("input", () => {
    request = wish.value;
    showRequest();
  });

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
  const privacy = el("p", "text-sm font-medium");

  const showProvider = () => {
    const { of, privacy: text } = PROVIDERS[provider];
    label.textContent = `Sua chave ${of}`;
    input.value = keys[provider];
    billing.textContent = `A chave some quando você fecha ou recarrega a página. O uso conta na sua conta ${of} e pode ser cobrado.`;
    privacy.textContent = text;
  };
  showProvider();
  choice.addEventListener("change", () => {
    provider = choice.value as Provider;
    showProvider();
  });

  const send = el("button", BUTTON, "Enviar pedido");
  send.type = "button";
  const back = el("button", BUTTON, "Voltar ao painel automático");
  back.type = "button";
  back.hidden = true;
  const status = el("p", "text-sm");
  status.setAttribute("role", "status");
  const error = el("p", "text-danger");
  error.setAttribute("role", "alert");
  error.hidden = true;

  send.addEventListener("click", async () => {
    if (request.trim() === "") {
      error.textContent = "Escreva primeiro o que você quer ver.";
      error.hidden = false;
      wish.focus();
      return;
    }
    send.disabled = true;
    choice.disabled = true;
    error.hidden = true;
    status.textContent = "A IA está pensando. Pode levar até dois minutos.";
    // Outro arquivo ou o painel de vendas foi aberto enquanto a IA pensava: a resposta não serve mais.
    const stale = () => !box.isConnected || byId("summary").hidden;
    try {
      const reply = await askAi(
        provider,
        keys[provider],
        withRequest(summary, request),
      );
      if (stale()) return;
      onReply(reply);
      back.hidden = false;
      status.textContent = "Pronto: o painel acima foi montado pela IA.";
    } catch (e) {
      if (stale()) return;
      status.textContent = "";
      error.textContent = `${
        e instanceof AiError
          ? e.message
          : "A IA falhou por um motivo que não conheço. Tente de novo."
      } O painel continua como estava.`;
      error.hidden = false;
    } finally {
      send.disabled = false;
      choice.disabled = false;
    }
  });
  back.addEventListener("click", () => {
    back.hidden = true;
    status.textContent = "";
    onRules();
  });

  const buttons = el("div", "flex flex-wrap gap-3");
  buttons.append(send, back);
  const sent = el("div", "min-w-0");
  sent.append(
    el("p", "font-medium", "O que será enviado"),
    el(
      "p",
      "text-sm text-muted",
      "Só o texto abaixo e as instruções fixas do site. As linhas da planilha não vão. Confira se há algo sigiloso nele.",
    ),
    privacy,
    preview,
  );
  const content = el("div", "mt-3 grid gap-4");
  content.append(
    el(
      "p",
      "",
      "Escreva o que você quer ver, e a IA monta o painel. Quem faz as contas é o site. É opcional: o painel já funciona sem ela.",
    ),
    wishField,
    company,
    field,
    sent,
    buttons,
    status,
    error,
  );
  box.append(content);
  return box;
}
