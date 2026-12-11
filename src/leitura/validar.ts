// Validações do arquivo ANTES de ler o conteúdo (CLAUDE.md, seção 6).

export const MAX_BYTES = 30 * 1024 * 1024;
export const MAX_COLUMNS = 200;
export const MAX_ROWS = 500_000;

// Erro com mensagem pronta para mostrar ao usuário (em português).
export class ReadError extends Error {}

// Primeiros bytes de formatos que não são texto.
const BINARY_SIGNATURES: [string, number[]][] = [
  [
    "um arquivo ZIP ou uma planilha do Excel (.xlsx) renomeada",
    [0x50, 0x4b, 0x03, 0x04],
  ],
  ["uma planilha antiga do Excel (.xls) renomeada", [0xd0, 0xcf, 0x11, 0xe0]],
  ["um PDF", [0x25, 0x50, 0x44, 0x46]],
  ["um arquivo compactado (GZIP)", [0x1f, 0x8b]],
  ["uma imagem PNG", [0x89, 0x50, 0x4e, 0x47]],
  ["um programa executável", [0x7f, 0x45, 0x4c, 0x46]],
];

// Só olha o nome e o tamanho: roda antes de ler qualquer byte do arquivo.
export function validateFile(name: string, size: number): void {
  const lower = name.toLowerCase();
  if (/\.xls[xmb]?$/.test(lower)) {
    throw new ReadError(
      "Este arquivo é uma planilha do Excel. Salve a planilha como CSV e tente de novo.",
    );
  }
  if (!lower.endsWith(".csv")) {
    throw new ReadError(
      "Só aceito arquivos .csv. Salve o relatório como CSV e tente de novo.",
    );
  }
  if (size === 0) {
    throw new ReadError(
      "O arquivo está vazio. Exporte o relatório de novo e tente outra vez.",
    );
  }
  if (size > MAX_BYTES) {
    const mb = (size / 1024 / 1024).toFixed(1).replace(".", ",");
    throw new ReadError(
      `O arquivo tem ${mb} MB e o limite é 30 MB. Exporte um período menor e tente de novo.`,
    );
  }
}

// Confere o conteúdo real: a extensão sozinha não prova que é um CSV.
export function validateBytes(bytes: Uint8Array): void {
  for (const [description, signature] of BINARY_SIGNATURES) {
    if (signature.every((byte, i) => bytes[i] === byte)) {
      throw new ReadError(
        `Este arquivo não é um CSV de verdade: parece ser ${description}. Abra o arquivo original e salve como CSV.`,
      );
    }
  }
  if (bytes.includes(0)) {
    throw new ReadError(
      "Este arquivo não é um texto simples (tem bytes nulos). Salve como CSV (UTF-8 ou Windows-1252) e tente de novo.",
    );
  }
}
