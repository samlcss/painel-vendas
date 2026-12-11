import "./estilo.css";
import { aplicarCores, nomes } from "./config.ts";

function elemento(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não existe no index.html`);
  return el;
}

aplicarCores(document.documentElement);
// textContent, nunca innerHTML (regra de segurança 3).
elemento("titulo").textContent = nomes.titulo;
elemento("subtitulo").textContent = nomes.subtitulo;
