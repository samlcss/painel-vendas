// Monta arquivos .xlsx em memória, para os testes e para as amostras (só dados sintéticos).
import { fakerPT_BR as faker } from "@faker-js/faker";
import { strToU8, zipSync } from "fflate";

// { n, as }: número com formato de porcentagem ou de reais, como o Excel guarda.
export type XlsxCell =
  | string
  | number
  | boolean
  | Date
  | null
  | { n: number; as: "percent" | "money" | "time" };

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006";
const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26));
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter;
}

function cellXml(value: XlsxCell, ref: string): string {
  if (value === null) return "";
  if (typeof value === "number") return `<c r="${ref}"><v>${value}</v></c>`;
  if (typeof value === "boolean")
    return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
  // Data no Excel é um número (dias desde 30/12/1899) com formato de data (estilo 1).
  if (value instanceof Date)
    return `<c r="${ref}" s="1"><v>${value.getTime() / 86_400_000 + 25569}</v></c>`;
  if (typeof value === "object")
    return `<c r="${ref}" s="${{ percent: 2, money: 3, time: 4 }[value.as]}"><v>${value.n}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
}

export function toXlsx(
  sheets: Record<string, XlsxCell[][]>,
): Uint8Array<ArrayBuffer> {
  const names = Object.keys(sheets);
  const each = (template: (n: number, name: string) => string) =>
    names.map((name, i) => template(i + 1, name)).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${each((n, name) => `<sheet name="${escapeXml(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${PKG}/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${REL}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/></numFmts><fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/><xf numFmtId="9" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="20" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  };
  names.forEach((name, i) => {
    const rows = sheets[name].map(
      (row, r) =>
        `<row r="${r + 1}">${row.map((value, c) => cellXml(value, `${columnName(c)}${r + 1}`)).join("")}</row>`,
    );
    files[`xl/worksheets/sheet${i + 1}.xml`] =
      `<worksheet xmlns="${MAIN}"><sheetData>${rows.join("")}</sheetData></worksheet>`;
  });
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, xml]) => [path, strToU8(XML + xml)]),
    ),
  ) as Uint8Array<ArrayBuffer>;
}

const utcDay = (year: number, dayOfYear: number) =>
  new Date(Date.UTC(year, 0, 1 + dayOfYear));

// Planilhas de assuntos diferentes, para conferir se o painel acerta sozinho. Mesma semente, mesmos dados.
// "varejo" tem as mesmas colunas de um CSV real que o painel antigo não entendia (os dados são inventados).
export function sampleSheets(): Record<string, XlsxCell[][]> {
  faker.seed(10);
  const pick = <T>(list: T[]) => faker.helpers.arrayElement(list);
  const int = (min: number, max: number) => faker.number.int({ min, max });
  const cents = (min: number, max: number) => int(min * 100, max * 100) / 100;

  const cities = [
    ["Recife", "PE"],
    ["São Paulo", "SP"],
    ["Curitiba", "PR"],
    ["Belo Horizonte", "MG"],
    ["Campinas", "SP"],
  ];
  const products = [
    ["Notebook", "Informática"],
    ["Mouse", "Informática"],
    ["Cadeira", "Móveis"],
    ["Mesa", "Móveis"],
    ["Fone", "Áudio"],
  ];
  const varejo: XlsxCell[][] = Array.from({ length: 500 }, (_, i) => {
    const [product, category] = pick(products);
    const [city, state] = pick(cities);
    const quantity = int(1, 8);
    const price = cents(20, 3000);
    const discount = pick([0, 5, 10, 15]);
    return [
      1001 + i,
      utcDay(2026, int(0, 300)),
      product,
      category,
      quantity,
      price,
      discount,
      Math.round(quantity * price * (100 - discount)) / 100,
      city,
      state,
      pick(["Ana", "Bruno", "Carla", "Diego"]),
      pick(["Pix", "Cartão", "Boleto"]),
      pick(["Loja", "Site", "WhatsApp"]),
      int(1, 5),
    ];
  });

  const estoque: XlsxCell[][] = Array.from({ length: 120 }, (_, i) => [
    `P-${String(i + 1).padStart(4, "0")}`,
    `${faker.commerce.product()} ${i + 1}`,
    pick(["Limpeza", "Bebidas", "Padaria", "Frios"]),
    pick(["Fornecedor A", "Fornecedor B", "Fornecedor C"]),
    int(0, 400),
    cents(1, 80),
  ]);

  const notas: XlsxCell[][] = Array.from({ length: 90 }, (_, i) => [
    20260001 + i,
    faker.person.fullName(),
    pick(["6º A", "6º B", "7º A"]),
    pick(["Matemática", "Português", "Ciências"]),
    int(0, 100) / 10,
    int(0, 20),
  ]);

  const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho"];
  const despesas: XlsxCell[][] = months.flatMap((month) =>
    ["Aluguel", "Luz", "Internet", "Mercado"].map((kind) => [
      month,
      kind,
      cents(80, 2500),
      pick(["Sim", "Não"]),
    ]),
  );

  return {
    varejo: [
      [
        "id_venda",
        "data",
        "produto",
        "categoria",
        "quantidade",
        "preco_unitario",
        "desconto_pct",
        "total",
        "cidade",
        "uf",
        "vendedor",
        "forma_pagamento",
        "canal",
        "nota_cliente",
      ],
      ...varejo,
    ],
    estoque: [
      [
        "Código",
        "Produto",
        "Categoria",
        "Fornecedor",
        "Quantidade",
        "Preço de custo",
      ],
      ...estoque,
    ],
    notas: [
      ["Matrícula", "Aluno", "Turma", "Disciplina", "Nota", "Faltas"],
      ...notas,
    ],
    despesas: [["Mês", "Categoria", "Valor", "Pago"], ...despesas],
  };
}
