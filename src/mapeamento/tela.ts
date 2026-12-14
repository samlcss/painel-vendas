import { byId, el } from "../dom.ts";
import type { ReadResult } from "../leitura/ler.ts";
import { FIELDS, type Mapping } from "./campos.ts";
import { headerSignature, saveMapping } from "./memoria.ts";
import { validateMapping } from "./validar.ts";

// Tela "Quais colunas são quais?" (CLAUDE.md, seção 4.2). `initial` vem pré-escolhido.
export function showMapping(
  result: ReadResult,
  initial: Mapping,
  onConfirm: (mapping: Mapping) => void,
): void {
  const root = byId("mapping");
  const heading = el(
    "h2",
    "text-lg font-semibold text-primary",
    "Quais colunas são quais?",
  );
  heading.tabIndex = -1; // para receber o foco ao abrir a tela
  const intro = el(
    "p",
    "mt-1",
    "Escolhi pelo nome das colunas do arquivo. Confira e corrija o que precisar. Campos com * são obrigatórios.",
  );
  const form = el("form", "");
  const error = el(
    "p",
    "mt-4 rounded-xl border border-danger bg-surface p-3 text-danger",
  );
  error.setAttribute("role", "alert");
  error.hidden = true;

  const selects = FIELDS.map((field) => {
    const select = document.createElement("select");
    select.id = `map-${field.key}`;
    select.className =
      "mt-1 block w-full rounded-lg border border-border bg-surface p-2";
    select.append(
      new Option(field.required ? "Escolha a coluna…" : "(não tem)", ""),
    );
    result.header.forEach((name, col) => {
      select.append(
        new Option(name || `(coluna ${col + 1} sem nome)`, String(col)),
      );
    });
    const chosen = initial[field.key];
    select.value = chosen === null ? "" : String(chosen);

    const help = el("p", "text-sm text-muted", field.help);
    help.id = `map-${field.key}-help`;
    const example = el("p", "mt-1 text-sm text-muted");
    example.id = `map-${field.key}-example`;
    select.setAttribute("aria-describedby", `${help.id} ${example.id}`);
    const showExample = () => {
      const col = select.value === "" ? -1 : Number(select.value);
      const value =
        col < 0
          ? undefined
          : result.rows.find((row) => row[col].trim() !== "")?.[col];
      example.textContent = value === undefined ? "" : `Exemplo: ${value}`;
    };
    select.addEventListener("change", showExample);
    showExample();

    const label = el(
      "label",
      "font-medium",
      field.required ? `${field.label} *` : field.label,
    );
    label.htmlFor = select.id;
    const box = el("div", "mt-4");
    box.append(label, help, select, example);
    form.append(box);
    return { key: field.key, select };
  });

  const button = el(
    "button",
    "mt-6 rounded-xl bg-primary px-5 py-2.5 font-medium text-surface",
    "Confirmar e ver o resumo",
  );
  button.type = "submit";
  form.append(error, button);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const mapping = {} as Mapping;
    for (const { key, select } of selects)
      mapping[key] = select.value === "" ? null : Number(select.value);
    const problem = validateMapping(mapping, result.header, result.rows);
    if (problem) {
      error.textContent = problem;
      error.hidden = false;
      return;
    }
    saveMapping(headerSignature(result.header), mapping);
    root.hidden = true;
    onConfirm(mapping);
  });

  root.replaceChildren(heading, intro, form);
  root.hidden = false;
  heading.focus();
}
