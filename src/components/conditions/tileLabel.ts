/**
 * Long words in the small home tiles ("Niederschlag", "Precipitation") get
 * slightly smaller, tighter letters, so they stay whole on a narrow phone.
 * `maxLetters` is the longest word that fits the tile at the normal size.
 */
export function tileLabelStyle(label: string, maxLetters: number) {
  const longest = Math.max(...label.split(" ").map((word) => word.length));
  return longest > maxLetters ? { fontSize: 9.5, letterSpacing: 0 } : undefined;
}
