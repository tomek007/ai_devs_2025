type Pos = { x: number, y: number }

function lastIndexOfAny(str: string, patterns: string[]): number {
    return patterns.map(p => str.lastIndexOf(p)).reduce((a, b) => Math.max(a, b), -1);
}

export function parseInstruction(instruction: string): Pos {
  let x = 0, y = 0;
  let lower = instruction.toLowerCase();

  // Obsłuż "zaczynamy od nowa", "reset"
  const resetPatterns = ["zaczynamy od nowa", "startujemy od nowa", "reset"];
  const resetIdx = lastIndexOfAny(lower, resetPatterns);
  if (resetIdx !== -1) {
    lower = lower.slice(resetIdx + 1); // Tylko tekst po "zaczynamy od nowa"
    x = 0;
    y = 0;
  }

  // na maksa w prawo / maksymalnie w prawo / do końca w prawo
  if (/(na\s+maksa|maksymalnie|do końca)\s+w prawo/.test(lower)) x = 3;
  // w prawo maksymalnie
  if (/w prawo maksymalnie/.test(lower)) x = 3;
  // w prawo
  const rightMatches = lower.match(/(\d+|jeden|dwa|trzy|cztery)?\s*(pole|pola)?\s*w prawo/g);
  if (rightMatches) {
    rightMatches.forEach(match => {
      let num = 1;
      const m = match.match(/(\d+|jeden|dwa|trzy|cztery)/);
      if (m) {
        if (!isNaN(Number(m[1]))) num = Number(m[1]);
        else if (m[1].includes("jeden")) num = 1;
        else if (m[1].includes("dwa")) num = 2;
        else if (m[1].includes("trzy")) num = 3;
        else if (m[1].includes("cztery")) num = 4;
      }
      x += num;
    });
  }

  // na sam dół / ile wlezie w dół
  if (/(na\s+sam\s+dół|ile wlezie w dół|ile tylko możemy w dół|do końca w dół)/.test(lower)) y = 3;
  // w dół maksymalnie
  if (/w dół maksymalnie/.test(lower)) y = 3;
  // w dół
  const downMatches = lower.match(/(\d+|jeden|dwa|trzy|cztery)?\s*(pole|pola)?\s*w dół/g);
  if (downMatches) {
    downMatches.forEach(match => {
      let num = 1;
      const m = match.match(/(\d+|jeden|dwa|trzy|cztery)/);
      if (m) {
        if (!isNaN(Number(m[1]))) num = Number(m[1]);
        else if (m[1].includes("jeden")) num = 1;
        else if (m[1].includes("dwa")) num = 2;
        else if (m[1].includes("trzy")) num = 3;
        else if (m[1].includes("cztery")) num = 4;
      }
      y += num;
    });
  }

  // "korekta o jedno pole do góry"
  if (/korekta.*?o jedno pole do góry/.test(lower)) y -= 1;

  // "w prawo" (bez liczby)
  if (/\bw prawo\b/.test(lower) && x === 0) x = 1;
  // "w dół" (bez liczby)
  if (/\bw dół\b/.test(lower) && y === 0) y = 1;

  // Clamp
  x = Math.max(0, Math.min(3, x));
  y = Math.max(0, Math.min(3, y));

  return { x, y };
}
