// Gera os arquivos sintéticos da seção 7 do CLAUDE.md em amostras/.
// Uso: npm run amostras
// Os testes importam as funções daqui e geram os dados em memória, com semente fixa.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakerPT_BR as faker } from "@faker-js/faker";

export const CABECALHO = [
  "data",
  "pedido",
  "cliente",
  "canal",
  "tipo",
  "segmento",
  "quantidade",
  "valor_total",
  "status",
];
export const CABECALHO_OUTROS = [
  "dt_emissao",
  "num_pedido",
  "nome_cliente",
  "canal_venda",
  "tipo_operacao",
  "seg",
  "qtd",
  "vlr_total",
  "situacao",
];
export const CANAIS = ["VENDA NFE", "REVENDA", "LOJA", "VENDA SERVIÇO"];
export const LIMITE_BYTES = 30 * 1024 * 1024;

export interface Venda {
  data: Date;
  pedido: number;
  cliente: string;
  canal: string;
  tipo: "venda" | "locacao";
  segmento: "B2C" | "B2B";
  quantidade: number;
  centavos: number; // inteiro, para não ter erro de arredondamento
  status: "faturado" | "ativo" | "cancelado";
}

interface Opcoes {
  itensPorPedido?: number; // > 1 repete o número do pedido (uma linha por item)
}

export function gerarVendas(
  qtd: number,
  semente: number,
  opcoes: Opcoes = {},
): Venda[] {
  faker.seed(semente);
  const itens = opcoes.itensPorPedido ?? 1;
  const inicio = new Date(2026, 11, 1);
  const fim = new Date(2026, 11, 31);
  const vendas: Venda[] = [];
  let pedido = 10000;
  while (vendas.length < qtd) {
    pedido++;
    const segmento = faker.helpers.arrayElement(["B2C", "B2B"] as const);
    const cliente =
      segmento === "B2B" ? faker.company.name() : faker.person.fullName();
    const data = faker.date.between({ from: inicio, to: fim });
    const canal = faker.helpers.arrayElement(CANAIS);
    const tipo = faker.helpers.weightedArrayElement([
      { value: "venda" as const, weight: 9 },
      { value: "locacao" as const, weight: 1 },
    ]);
    const status = faker.helpers.weightedArrayElement([
      {
        value: tipo === "locacao" ? ("ativo" as const) : ("faturado" as const),
        weight: 9,
      },
      { value: "cancelado" as const, weight: 1 },
    ]);
    for (let i = 0; i < itens && vendas.length < qtd; i++) {
      vendas.push({
        data,
        pedido,
        cliente,
        canal,
        tipo,
        segmento,
        quantidade: faker.number.int({ min: 1, max: 20 }),
        centavos: faker.number.int({ min: 1000, max: 1_000_000 }),
        status,
      });
    }
  }
  return vendas;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

export function dataBR(d: Date, comHora = false): string {
  const dia = `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()}`;
  return comHora
    ? `${dia} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
    : dia;
}

const formatoBR = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const valorBR = (centavos: number) => formatoBR.format(centavos / 100); // 1.249,90
export const valorUS = (centavos: number) => (centavos / 100).toFixed(2); // 1249.90

// Aspas só quando preciso, como um ERP faria (ex.: "Silva, Souza e Associados").
function celula(valor: string, sep: string): string {
  return valor.includes(sep) || valor.includes('"') || valor.includes("\n")
    ? `"${valor.replaceAll('"', '""')}"`
    : valor;
}

interface Formato {
  sep?: string;
  cabecalho?: string[];
  valor?: (centavos: number) => string;
  comHora?: boolean;
}

export function paraCSV(vendas: Venda[], formato: Formato = {}): string {
  const sep = formato.sep ?? ";";
  const valor = formato.valor ?? valorBR;
  const linhas = [(formato.cabecalho ?? CABECALHO).join(sep)];
  for (const v of vendas) {
    const campos = [
      dataBR(v.data, formato.comHora),
      String(v.pedido),
      v.cliente,
      v.canal,
      v.tipo,
      v.segmento,
      String(v.quantidade),
      valor(v.centavos),
      v.status,
    ];
    linhas.push(campos.map((c) => celula(c, sep)).join(sep));
  }
  return `${linhas.join("\r\n")}\r\n`;
}

export function comLixo(csv: string, vendas: Venda[]): string {
  const total = vendas.reduce((soma, v) => soma + v.centavos, 0);
  return (
    "RELATÓRIO DE VENDAS - LOJA CENTRO\r\n" +
    "Período: 01/12/2026 a 31/12/2026\r\n" +
    "\r\n" +
    csv +
    `Total;;;;;;;${valorBR(total)};\r\n`
  );
}

// Início de um arquivo ZIP (assinatura PK\x03\x04), como um .xlsx renomeado para .csv.
export function zipFalso(): Uint8Array {
  const bytes = new Uint8Array(512);
  bytes.set([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);
  return bytes;
}

// Repete o conteúdo até passar de 30 MB (mais rápido que gerar linhas novas).
export function grandeDemais(csv: string): string {
  const [cabecalho, ...resto] = csv.split("\r\n");
  const corpo = `${resto.join("\r\n")}`;
  const vezes = Math.ceil((LIMITE_BYTES + 1) / Buffer.byteLength(corpo)) + 1;
  return `${cabecalho}\r\n${corpo.repeat(vezes)}`;
}

export function gerarTodas(): Record<string, string | Uint8Array> {
  const pequeno = gerarVendas(1000, 1);
  const csvPequeno = paraCSV(pequeno);
  const lixo = gerarVendas(200, 2);
  return {
    "pequeno.csv": csvPequeno,
    "grande.csv": paraCSV(gerarVendas(100_000, 3)),
    // latin1 do Node grava os acentos no mesmo byte que o Windows-1252 (Ç = 0xC7).
    "windows1252.csv": Buffer.from(paraCSV(gerarVendas(300, 4)), "latin1"),
    "virgula.csv": paraCSV(pequeno, { sep: ",", valor: valorUS }),
    "com_lixo.csv": comLixo(paraCSV(lixo), lixo),
    "por_item.csv": paraCSV(gerarVendas(1000, 5, { itensPorPedido: 3 })),
    "outros_nomes.csv": paraCSV(gerarVendas(300, 6), {
      cabecalho: CABECALHO_OUTROS,
      comHora: true,
    }),
    "vazio.csv": `${CABECALHO.join(";")}\r\n`,
    "falso.csv": zipFalso(),
    "grande_demais.csv": grandeDemais(csvPequeno),
  };
}

if (import.meta.main) {
  const pasta = join(import.meta.dirname, "..", "amostras");
  mkdirSync(pasta, { recursive: true });
  for (const [nome, conteudo] of Object.entries(gerarTodas())) {
    writeFileSync(join(pasta, nome), conteudo);
    console.log(`amostras/${nome}`);
  }
}
