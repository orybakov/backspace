export interface CodeRange { start: number; end: number }

export function isEscaped(value: string, index: number): boolean {
  let count = 0;
  while (index > 0 && value[--index] === '\\') count++;
  return count % 2 === 1;
}

/** Half-open ranges of fenced blocks and matched inline backtick runs. */
export function markdownCodeRanges(value: string): CodeRange[] {
  const ranges: CodeRange[] = [];
  const scanInline = (start: number, end: number) => {
    const runs = [...value.slice(start, end).matchAll(/`+/g)];
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i]!;
      const at = start + run.index;
      const escaped = Number(isEscaped(value, at));
      const length = run[0].length - escaped;
      if (!length) continue;
      // Inside code, backslashes do not escape the closing delimiter.
      const close = runs.findIndex((r, j) => j > i && r[0].length === length);
      if (close === -1) continue;
      ranges.push({ start: at + escaped, end: start + runs[close]!.index + length });
      i = close;
    }
  };
  const lines = [...value.matchAll(/^ {0,3}(`{3,}|~{3,})([^\n]*)/gm)];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line[1]!;
    if (fence[0] === '`' && line[2]!.includes('`')) continue;
    scanInline(start, line.index);
    const close = lines.findIndex((l, j) => j > i && l[1]![0] === fence[0] && l[1]!.length >= fence.length && !l[2]!.trim());
    const end = close === -1 ? value.length : lines[close]!.index + lines[close]![0].length;
    ranges.push({ start: line.index, end });
    start = end;
    if (close === -1) return ranges;
    i = close;
  }
  scanInline(start, value.length);
  return ranges;
}

export function isMarkdownCode(ranges: CodeRange[], index: number): boolean {
  return ranges.some(({ start, end }) => index >= start && index < end);
}
