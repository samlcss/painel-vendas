const CANDIDATES = [";", ",", "\t", "|"];

// Escolhe o separador que aparece o mesmo número de vezes no maior número de linhas.
// Linhas de título (sem separador) não atrapalham. Empate: vence o que aparece mais vezes por linha.
// Não se importa com aspas: basta a maioria das linhas estar certa.
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r\n|\n|\r/, 200);
  let best = ";";
  let bestLines = 0;
  let bestCount = 0;
  for (const candidate of CANDIDATES) {
    const frequency = new Map<number, number>();
    for (const line of lines) {
      const count = line.split(candidate).length - 1;
      if (count > 0) frequency.set(count, (frequency.get(count) ?? 0) + 1);
    }
    for (const [count, lineCount] of frequency) {
      if (
        lineCount > bestLines ||
        (lineCount === bestLines && count > bestCount)
      ) {
        best = candidate;
        bestLines = lineCount;
        bestCount = count;
      }
    }
  }
  return best;
}
