import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Read from the source, because cameraTutorials.ts loads pictures that only the app can open. */
const source = readFileSync(
  join(import.meta.dirname, "../../src/constants/cameraTutorials.ts"),
  "utf8",
);

export const CAMERA_TUTORIAL_IDS = [...source.matchAll(/^ {4}id: "([\w-]+)",$/gm)].map(
  (match) => match[1],
);
