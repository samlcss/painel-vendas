import { applyColors, labels } from "./config.ts";
import { byId } from "./dom.ts";
import "./estilo.css";
import { mountDropZone } from "./leitura/caixa.ts";
import { renderSummary } from "./leitura/resumo.ts";

applyColors(document.documentElement);
// textContent, nunca innerHTML (regra de segurança 3).
byId("title").textContent = labels.title;
byId("subtitle").textContent = labels.subtitle;

mountDropZone(renderSummary);
