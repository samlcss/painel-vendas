export type Encoding = "UTF-8" | "Windows-1252";

// Tenta UTF-8 em modo estrito (erro se houver byte inválido); se falhar, é Windows-1252.
// O TextDecoder já tira o BOM do começo do arquivo.
export function decodeText(bytes: Uint8Array): {
  text: string;
  encoding: Encoding;
} {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { text, encoding: "UTF-8" };
  } catch {
    return {
      text: new TextDecoder("windows-1252").decode(bytes),
      encoding: "Windows-1252",
    };
  }
}
