// Gera os arquivos sintéticos da seção 7 do CLAUDE.md em amostras/.
// Uso: npm run amostras
// Os testes importam as funções daqui e geram os dados em memória, com semente fixa.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fakerPT_BR as faker } from "@faker-js/faker";
import { sampleSheets, toXlsx } from "./planilhas.ts";

export const HEADER = [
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
export const OTHER_HEADER = [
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
export const CHANNELS = ["VENDA NFE", "REVENDA", "LOJA", "VENDA SERVIÇO"];
export const MAX_BYTES = 30 * 1024 * 1024;

// Os valores (venda, locacao, faturado...) ficam em português: são dados do CSV.
export interface Sale {
  date: Date;
  order: number;
  customer: string;
  channel: string;
  type: "venda" | "locacao";
  segment: "B2C" | "B2B";
  quantity: number;
  cents: number; // inteiro, para não ter erro de arredondamento
  status: "faturado" | "ativo" | "cancelado";
}

interface SaleOptions {
  itemsPerOrder?: number; // > 1 repete o número do pedido (uma linha por item)
}

export function generateSales(
  count: number,
  seed: number,
  options: SaleOptions = {},
): Sale[] {
  faker.seed(seed);
  const items = options.itemsPerOrder ?? 1;
  const from = new Date(2026, 11, 1);
  const to = new Date(2026, 11, 31);
  const sales: Sale[] = [];
  let order = 10000;
  while (sales.length < count) {
    order++;
    const segment = faker.helpers.arrayElement(["B2C", "B2B"] as const);
    const customer =
      segment === "B2B" ? faker.company.name() : faker.person.fullName();
    const date = faker.date.between({ from, to });
    const channel = faker.helpers.arrayElement(CHANNELS);
    const type = faker.helpers.weightedArrayElement([
      { value: "venda" as const, weight: 9 },
      { value: "locacao" as const, weight: 1 },
    ]);
    const status = faker.helpers.weightedArrayElement([
      {
        value: type === "locacao" ? ("ativo" as const) : ("faturado" as const),
        weight: 9,
      },
      { value: "cancelado" as const, weight: 1 },
    ]);
    for (let i = 0; i < items && sales.length < count; i++) {
      sales.push({
        date,
        order,
        customer,
        channel,
        type,
        segment,
        quantity: faker.number.int({ min: 1, max: 20 }),
        cents: faker.number.int({ min: 1000, max: 1_000_000 }),
        status,
      });
    }
  }
  return sales;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

export function formatDateBR(d: Date, withTime = false): string {
  const day = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  return withTime
    ? `${day} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
    : day;
}

const brNumber = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const formatValueBR = (cents: number) => brNumber.format(cents / 100); // 1.249,90
export const formatValueUS = (cents: number) => (cents / 100).toFixed(2); // 1249.90

// Aspas só quando preciso, como um ERP faria (ex.: "Silva, Souza e Associados").
function cell(value: string, sep: string): string {
  return value.includes(sep) || value.includes('"') || value.includes("\n")
    ? `"${value.replaceAll('"', '""')}"`
    : value;
}

interface CsvFormat {
  sep?: string;
  header?: string[];
  formatValue?: (cents: number) => string;
  withTime?: boolean;
}

export function toCsv(sales: Sale[], format: CsvFormat = {}): string {
  const sep = format.sep ?? ";";
  const formatValue = format.formatValue ?? formatValueBR;
  const lines = [(format.header ?? HEADER).join(sep)];
  for (const s of sales) {
    const fields = [
      formatDateBR(s.date, format.withTime),
      String(s.order),
      s.customer,
      s.channel,
      s.type,
      s.segment,
      String(s.quantity),
      formatValue(s.cents),
      s.status,
    ];
    lines.push(fields.map((f) => cell(f, sep)).join(sep));
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function withJunk(csv: string, sales: Sale[]): string {
  const total = sales.reduce((sum, s) => sum + s.cents, 0);
  return (
    "RELATÓRIO DE VENDAS - LOJA CENTRO\r\n" +
    "Período: 01/12/2026 a 31/12/2026\r\n" +
    "\r\n" +
    csv +
    `Total;;;;;;;${formatValueBR(total)};\r\n`
  );
}

// Início de um arquivo ZIP (assinatura PK\x03\x04), como um .xlsx renomeado para .csv.
export function fakeZip(): Uint8Array {
  const bytes = new Uint8Array(512);
  bytes.set([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00]);
  return bytes;
}

// Repete o conteúdo até passar de 30 MB (mais rápido que gerar linhas novas).
export function tooLarge(csv: string): string {
  const [header, ...rest] = csv.split("\r\n");
  const body = rest.join("\r\n");
  const times = Math.ceil((MAX_BYTES + 1) / Buffer.byteLength(body)) + 1;
  return `${header}\r\n${body.repeat(times)}`;
}

export function generateAll(): Record<string, string | Uint8Array> {
  const small = generateSales(1000, 1);
  const smallCsv = toCsv(small);
  const junk = generateSales(200, 2);
  return {
    "pequeno.csv": smallCsv,
    "grande.csv": toCsv(generateSales(100_000, 3)),
    // latin1 do Node grava os acentos no mesmo byte que o Windows-1252 (Ç = 0xC7).
    "windows1252.csv": Buffer.from(toCsv(generateSales(300, 4)), "latin1"),
    "virgula.csv": toCsv(small, { sep: ",", formatValue: formatValueUS }),
    "com_lixo.csv": withJunk(toCsv(junk), junk),
    "por_item.csv": toCsv(generateSales(1000, 5, { itemsPerOrder: 3 })),
    "outros_nomes.csv": toCsv(generateSales(300, 6), {
      header: OTHER_HEADER,
      withTime: true,
    }),
    "vazio.csv": `${HEADER.join(";")}\r\n`,
    "falso.csv": fakeZip(),
    "grande_demais.csv": tooLarge(smallCsv),
    // Planilhas de outros assuntos: varejo.xlsx, estoque.xlsx, notas.xlsx e despesas.xlsx.
    ...Object.fromEntries(
      Object.entries(sampleSheets()).map(([name, rows]) => [
        `${name}.xlsx`,
        toXlsx({ Dados: rows }),
      ]),
    ),
  };
}

if (import.meta.main) {
  const dir = join(import.meta.dirname, "..", "amostras");
  mkdirSync(dir, { recursive: true });
  for (const [name, content] of Object.entries(generateAll())) {
    writeFileSync(join(dir, name), content);
    console.log(`amostras/${name}`);
  }
}
