/** From this length on a word may not fit beside the temperature and would be broken in the middle. */
const LONG_WORD = 10;

/**
 * Splits a text with a long word into one or two lines of similar length, so that each can shrink until
 * it fits. Null when there is no long word and the text simply wraps.
 */
export function linesForLongWords(text: string): string[] | null {
  const words = text.trim().split(/\s+/);
  if (!words.some((word) => word.length >= LONG_WORD)) return null;
  if (words.length === 1) return words;
  const splits = words.slice(1).map((_, i) => [
    words.slice(0, i + 1).join(" "),
    words.slice(i + 1).join(" "),
  ]);
  const longest = (lines: string[]) => Math.max(...lines.map((line) => line.length));
  return splits.reduce((best, lines) => (longest(lines) < longest(best) ? lines : best));
}
