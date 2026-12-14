import { el } from "../dom.ts";

// Os mesmos números do gráfico, em tabela: serve a quem usa só o teclado ou um leitor de tela
// (o tooltip do gráfico só abre com o mouse). Só monta as linhas quando a pessoa abre.
const MAX_ROWS = 500; // abrir uma tabela com 100 mil linhas travaria a página

export function dataTable(
  title: string,
  headers: string[],
): { box: HTMLDetailsElement; update: (rows: string[][]) => void } {
  const box = el("details", "mt-3");
  const summary = el(
    "summary",
    "cursor-pointer text-sm font-medium text-primary",
    "Ver os dados do gráfico em tabela",
  );
  const table = el("table", "mt-2 w-full text-left text-sm");
  table.append(el("caption", "sr-only", title));
  const head = el("tr", "");
  for (const header of headers) {
    const th = el(
      "th",
      "border-b border-muted/30 py-1 pr-4 font-medium",
      header,
    );
    th.scope = "col";
    head.append(th);
  }
  const thead = el("thead", "");
  thead.append(head);
  const body = el("tbody", "");
  table.append(thead, body);
  const scroll = el("div", "max-h-64 overflow-auto"); // muitos dias: rola dentro da caixa
  scroll.tabIndex = 0; // quem usa teclado precisa conseguir rolar
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", `Tabela: ${title}`);
  scroll.append(table);
  const note = el("p", "mt-1 text-sm text-muted");
  note.hidden = true;
  box.append(summary, scroll, note);

  let latest: string[][] = [];
  const fill = () => {
    note.hidden = latest.length <= MAX_ROWS;
    note.textContent = `Mostrando ${MAX_ROWS} de ${latest.length.toLocaleString("pt-BR")} linhas.`;
    body.replaceChildren(
      ...latest.slice(0, MAX_ROWS).map((cells) => {
        const tr = el("tr", "");
        for (const cell of cells)
          tr.append(el("td", "border-b border-muted/10 py-1 pr-4", cell)); // textContent: pode vir do CSV
        return tr;
      }),
    );
  };
  box.addEventListener("toggle", () => box.open && fill());
  return {
    box,
    update(rows) {
      latest = rows;
      if (box.open) fill();
    },
  };
}
