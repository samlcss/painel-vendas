import "./estilo.css";
import { applyColors, labels } from "./config.ts";

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não existe no index.html`);
  return el;
}

applyColors(document.documentElement);
// textContent, nunca innerHTML (regra de segurança 3).
byId("title").textContent = labels.title;
byId("subtitle").textContent = labels.subtitle;
