export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não existe no index.html`);
  return el as T;
}

// Classes primeiro, texto depois (opcional): assim não dá para trocar um pelo outro sem querer.
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  classes: string,
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text; // textContent, nunca innerHTML: o texto pode vir do CSV
  node.className = classes;
  return node;
}
