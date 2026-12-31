// Inputs are CSS pixels. The 4em gap includes native cell padding and borders.
export function columnWidths(content: number[], available: number, em: number, inset: number) {
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const gap = Math.max(4 * em, inset);
  const ideal = content.map(width => width + gap);
  if (sum(ideal) <= available) return pixels(ideal);

  const reading = 10 * em;
  const minimum = reading + inset;
  const short = content.filter(width => width <= reading);
  const shortGap = Math.max(1.25 * em, inset, Math.min(gap,
    (available - sum(short) - minimum * (content.length - short.length)) / (short.length || 1)));
  const widths = content.map(width => width <= reading ? width + shortGap : 0);
  let remaining = available - sum(widths);
  const long = content.map((_, i) => i).filter(i => !widths[i]).sort((a, b) => content[a]! - content[b]!);

  while (long.length) {
    const smallest = ideal[long[0]!]!;
    const weights = long.map(i => Math.min(ideal[i]! / smallest, 1.5));
    // Interpolate back towards equal shares when the smallest would wrap too early.
    const average = Math.max(minimum, remaining / long.length);
    const base = average * long.length / sum(weights);
    // Columns that fit at their natural size no longer need a share.
    if (base >= smallest) {
      widths[long.shift()!] = smallest;
      remaining -= smallest;
      continue;
    }
    const scale = base < minimum ? (average - minimum) / (average - base) : 1;
    long.forEach((i, n) => { widths[i] = average + scale * (base * weights[n]! - average); });
    break;
  }
  return pixels(widths);
}

// Round boundaries so subpixel errors cannot accumulate across columns.
function pixels(widths: number[]) {
  let edge = 0;
  return widths.map(width => {
    const start = Math.round(edge);
    edge += width;
    return Math.round(edge) - start;
  });
}
