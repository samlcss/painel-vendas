import { byId, el } from "../dom.ts";
import { AiError, askAi } from "../plano/ia.ts";

// Só na memória da página: fechou ou recarregou, sumiu. Nunca vai para o localStorage.
let key = "";

const BUTTON =
  "rounded-xl border border-primary px-3 py-1.5 text-primary disabled:opacity-60";

// "Montar com IA", dentro de "Ajustar". Recolhido: o cliente final não precisa disto.
export function aiSection(
  summary: string | null, // o texto exato que será enviado; null: a planilha parece não ter cabeçalho
  onReply: (reply: unknown) => void, // lança AiError se não der para desenhar
  onRules: () => void,
): HTMLElement {
  const box = el("details", "min-w-0");
  box.append(
    el(
      "summary",
      "cursor-pointer font-medium text-primary",
      "Montar com IA (opcional)",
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
    summary,
  );
  preview.tabIndex = 0; // rola pelo teclado
  preview.setAttribute("role", "region");
  preview.setAttribute("aria-label", "O que será enviado");

  const input = el(
    "input",
    "mt-1 block w-full max-w-md rounded-lg border border-border bg-surface px-2 py-1.5",
  );
  input.id = "ai-key";
  input.type = "password";
  input.autocomplete = "off";
  input.value = key;
  input.addEventListener("input", () => {
    key = input.value.trim();
  });
  const label = el("label", "font-medium", "Sua chave da Anthropic");
  label.htmlFor = input.id;
  const field = el("div", "");
  field.append(
    label,
    input,
    el(
      "p",
      "mt-1 text-sm text-muted",
      "A chave some quando você fecha ou recarrega a página. O uso é cobrado na sua conta da Anthropic.",
    ),
  );

  const send = el("button", BUTTON, "Enviar e montar com IA");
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
    send.disabled = true;
    error.hidden = true;
    status.textContent = "A IA está pensando. Pode levar até dois minutos.";
    // Outro arquivo ou o painel de vendas foi aberto enquanto a IA pensava: a resposta não serve mais.
    const stale = () => !box.isConnected || byId("summary").hidden;
    try {
      const reply = await askAi(key, summary);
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
      "Só o texto abaixo e as instruções fixas do site. As linhas da planilha não vão. Confira se algum nome de coluna é sigiloso. A Anthropic pode guardar o pedido por 30 dias.",
    ),
    preview,
  );
  const content = el("div", "mt-3 grid gap-4");
  content.append(
    el(
      "p",
      "",
      "A IA (Claude, da Anthropic) escolhe os números e os gráficos. É opcional: o painel já funciona sem ela.",
    ),
    sent,
    field,
    buttons,
    status,
    error,
  );
  box.append(content);
  return box;
}
