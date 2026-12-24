import { byId, el } from "../dom.ts";

// Peças comuns ao painel geral (generico.ts) e ao de vendas (tela.ts).

let charts: { dispose(): void }[] = [];

// Descarta os gráficos (e seus observadores) e esconde o painel.
export function hideDashboard(): void {
  for (const chart of charts) chart.dispose();
  charts = [];
  byId("dashboard").hidden = true;
}

// Guarda os gráficos do painel aberto, para hideDashboard descartar depois.
export function keepCharts(list: { dispose(): void }[]): void {
  charts = list;
}

// Rótulo e valor, nesta ordem (os testes e leitores de tela leem "Pedidos" e depois o número).
export function stat(
  title: string,
  valueClass: string,
): { box: HTMLElement; value: HTMLElement } {
  const value = el("p", valueClass);
  const box = el("div", "");
  box.append(el("p", "text-sm text-muted", title), value);
  return { box, value };
}

export function chartBox(
  title: string,
  flat: boolean,
  onExpand: () => void,
): {
  box: HTMLElement;
  area: HTMLElement;
  caption: HTMLElement;
} {
  const caption = el("p", "text-sm text-muted");
  const area = el("div", "mt-2 h-72 w-full");
  area.setAttribute("role", "img");
  area.setAttribute("aria-label", title);
  const expand = el(
    "button",
    "no-print shrink-0 rounded-lg border border-border px-2.5 py-1 text-sm font-medium text-primary",
    "Ampliar",
  );
  expand.type = "button";
  expand.setAttribute("aria-label", `Ampliar o gráfico: ${title}`);
  expand.addEventListener("click", onExpand);
  const head = el("div", "flex items-start justify-between gap-3");
  head.append(el("h3", "text-lg font-semibold", title), expand);
  const box = el(
    "div",
    flat
      ? "min-w-0"
      : "min-w-0 rounded-2xl border border-border bg-surface p-5",
  );
  box.append(head, caption, area);
  return { box, area, caption };
}
